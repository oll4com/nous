package expo.modules.nousliveaudio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.LinkedBlockingQueue
import kotlin.math.sqrt

// Nous Live's realtime voice (nous_msg:7f739948): the microphone and the voice of a Gemini Live session. The call audio mode with the
// echo canceller lets the operator talk over the voice (barge-in) without the voice hearing itself; JS carries the audio to and from
// the session. RECORD_AUDIO is asked by JS before startCapture.
class NousLiveAudioModule : Module() {
  private val inRate = 16_000
  private val outRate = 24_000
  private val chunkBytes = inRate * 2 / 10
  private var record: AudioRecord? = null
  private var effects: List<android.media.audiofx.AudioEffect> = emptyList()
  private var reader: Thread? = null
  @Volatile private var capturing = false
  private var track: AudioTrack? = null
  private var writer: Thread? = null
  private val queue = LinkedBlockingQueue<ByteArray>()
  private var savedMode: Int? = null

  private val audio get() = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as AudioManager?

  override fun definition() = ModuleDefinition {
    Name("NousLiveAudio")
    Events("onAudio")

    Function("startCapture") { startCapture() }
    Function("stopCapture") { stopCapture() }
    Function("play") { base64: String -> play(Base64.decode(base64, Base64.DEFAULT)) }
    Function("flush") { flush() }
    Function("end") { end() }
    OnDestroy { end() }
  }

  @Suppress("DEPRECATION")
  @Synchronized private fun callAudio() {
    val manager = audio ?: return
    if (savedMode != null) return
    savedMode = manager.mode
    manager.mode = AudioManager.MODE_IN_COMMUNICATION
    // A headset when one is on, else the loudspeaker (the call mode alone would use the earpiece).
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val order = listOf(AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_WIRED_HEADSET,
        AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER)
      val devices = manager.availableCommunicationDevices
      order.firstNotNullOfOrNull { type -> devices.firstOrNull { it.type == type } }?.let { manager.setCommunicationDevice(it) }
    } else {
      manager.isSpeakerphoneOn = !manager.isWiredHeadsetOn && !manager.isBluetoothScoOn
    }
  }

  @Synchronized private fun startCapture() {
    if (capturing) return
    callAudio()
    val min = AudioRecord.getMinBufferSize(inRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val recorder = try {
      AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, inRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, chunkBytes * 4))
    } catch (error: SecurityException) { throw IllegalStateException("The microphone is not allowed.") }
    if (recorder.state != AudioRecord.STATE_INITIALIZED) { recorder.release(); throw IllegalStateException("The microphone could not open.") }
    effects = listOfNotNull(
      if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(recorder.audioSessionId) else null,
      if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(recorder.audioSessionId) else null,
    ).onEach { it.enabled = true }
    record = recorder
    capturing = true
    recorder.startRecording()
    reader = Thread {
      val buffer = ByteArray(chunkBytes)
      while (capturing) {
        var filled = 0
        while (capturing && filled < chunkBytes) {
          val read = recorder.read(buffer, filled, chunkBytes - filled)
          if (read <= 0) break
          filled += read
        }
        if (!capturing || filled == 0) break
        var sum = 0.0
        for (i in 0 until filled / 2) {
          val sample = ((buffer[2 * i + 1].toInt() shl 8) or (buffer[2 * i].toInt() and 0xff)).toShort().toDouble()
          sum += sample * sample
        }
        val level = sqrt(sum / maxOf(1, filled / 2)) / 32768.0
        sendEvent("onAudio", mapOf("data" to Base64.encodeToString(buffer, 0, filled, Base64.NO_WRAP), "level" to level))
      }
    }.apply { name = "NousLiveCapture"; start() }
  }

  @Synchronized private fun stopCapture() {
    capturing = false
    reader?.join(500)
    reader = null
    effects.forEach { it.release() }
    effects = emptyList()
    record?.let { runCatching { it.stop() }; it.release() }
    record = null
  }

  @Synchronized private fun play(bytes: ByteArray) {
    if (track == null) {
      callAudio()
      val min = AudioTrack.getMinBufferSize(outRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
      val player = AudioTrack.Builder()
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        .setAudioFormat(AudioFormat.Builder().setSampleRate(outRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
        .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(min * 4).build()
      player.play()
      track = player
      writer = Thread {
        try { while (true) { val next = queue.take(); if (next.isEmpty()) break; player.write(next, 0, next.size) } } catch (_: InterruptedException) {}
      }.apply { name = "NousLiveVoice"; start() }
    }
    queue.offer(bytes)
  }

  @Synchronized private fun flush() {
    queue.clear()
    track?.let { runCatching { it.pause(); it.flush(); it.play() } }
  }

  @Suppress("DEPRECATION")
  @Synchronized private fun end() {
    stopCapture()
    queue.clear()
    writer?.let { queue.offer(ByteArray(0)); it.interrupt(); it.join(500) }
    writer = null
    track?.let { runCatching { it.stop() }; it.release() }
    track = null
    val manager = audio
    savedMode?.let { mode ->
      if (manager != null) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) manager.clearCommunicationDevice()
        else manager.isSpeakerphoneOn = false
        manager.mode = mode
      }
    }
    savedMode = null
  }
}
