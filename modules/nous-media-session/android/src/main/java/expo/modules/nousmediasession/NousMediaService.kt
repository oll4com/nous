package expo.modules.nousmediasession

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.net.URL
import kotlin.concurrent.thread

// While something plays, a mediaPlayback foreground service keeps the process (and so the WebView and the radio) out of the
// cached-app freezer; paused, the notification stays (dismissable) and nothing runs; dismissed or stopped, everything is released.
class NousMediaService : Service() {
  data class State(val title: String, val artist: String, val artwork: String?, val playing: Boolean, val canPrevious: Boolean, val canNext: Boolean)

  companion object {
    private const val CHANNEL = "nous-media"
    private const val NOTIFICATION_ID = 7071
    private const val ACTION_PLAY = "nous.media.play"
    private const val ACTION_PAUSE = "nous.media.pause"
    private const val ACTION_NEXT = "nous.media.next"
    private const val ACTION_PREVIOUS = "nous.media.previous"
    private const val ACTION_DISMISS = "nous.media.dismiss"
    // Only YouTube's thumbnail host: the artwork URL comes from page data, so nothing else is fetched.
    private const val ARTWORK_ORIGIN = "https://i.ytimg.com/"

    var onCommand: ((String) -> Unit)? = null
    private val main = Handler(Looper.getMainLooper())
    private var instance: NousMediaService? = null
    private var state: State? = null
    private var starting = false

    fun update(context: Context, next: State) = main.post {
      state = next
      val running = instance
      if (running != null) running.render()
      else if (next.playing && !starting) {
        starting = true
        try {
          ContextCompat.startForegroundService(context.applicationContext, Intent(context.applicationContext, NousMediaService::class.java))
        } catch (e: Exception) {
          starting = false // Android 12+ refuses a start from the background; the next update from the foreground tries again.
        }
      }
    }

    fun stop(context: Context) = main.post {
      state = null
      instance?.finish()
    }
  }

  private lateinit var session: MediaSessionCompat
  private var foreground = false
  private var artworkUrl: String? = null
  private var artwork: Bitmap? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    session = MediaSessionCompat(this, "NousMedia").apply {
      setCallback(object : MediaSessionCompat.Callback() {
        override fun onPlay() = send("play")
        override fun onPause() = send("pause")
        override fun onStop() = send("pause")
        override fun onSkipToNext() = send("next")
        override fun onSkipToPrevious() = send("previous")
      })
      isActive = true
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL, "Media", NotificationManager.IMPORTANCE_LOW).apply {
          setShowBadge(false)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
      )
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_PLAY -> send("play")
      ACTION_PAUSE -> send("pause")
      ACTION_NEXT -> send("next")
      ACTION_PREVIOUS -> send("previous")
      ACTION_DISMISS -> { finish(); return START_NOT_STICKY }
      null -> {
        // Started by startForegroundService: Android requires startForeground even if playback stopped meanwhile.
        starting = false
        render(force = true)
      }
    }
    if (state == null) finish()
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Closing the app from Recents ends the playback; only leaving it keeps the sound on.
    send("pause")
    finish()
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    session.isActive = false
    session.release()
    super.onDestroy()
  }

  private fun send(command: String) {
    onCommand?.invoke(command)
  }

  private fun finish() {
    stopForegroundCompat(remove = true)
    getSystemService(NotificationManager::class.java)?.cancel(NOTIFICATION_ID)
    stopSelf()
  }

  fun render(force: Boolean = false) {
    val now = state ?: State("", "", null, false, false, false)
    loadArtwork(now.artwork)
    var actions = PlaybackStateCompat.ACTION_PLAY or PlaybackStateCompat.ACTION_PAUSE or PlaybackStateCompat.ACTION_PLAY_PAUSE or PlaybackStateCompat.ACTION_STOP
    if (now.canPrevious) actions = actions or PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
    if (now.canNext) actions = actions or PlaybackStateCompat.ACTION_SKIP_TO_NEXT
    session.setPlaybackState(
      PlaybackStateCompat.Builder()
        .setActions(actions)
        .setState(if (now.playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED, PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN, if (now.playing) 1f else 0f)
        .build()
    )
    session.setMetadata(
      MediaMetadataCompat.Builder()
        .putString(MediaMetadataCompat.METADATA_KEY_TITLE, now.title)
        .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, now.artist)
        .putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, if (artworkUrl == now.artwork) artwork else null)
        .build()
    )
    val notification = notification(now)
    if (now.playing || force) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        else startForeground(NOTIFICATION_ID, notification)
        foreground = true
      } catch (e: Exception) {
        // Android 12+ may refuse from the background; the notification still shows and the controls still work.
        getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, notification)
      }
    }
    if (!now.playing) {
      stopForegroundCompat(remove = false)
      getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, notification)
    }
  }

  private fun stopForegroundCompat(remove: Boolean) {
    if (!foreground) return
    foreground = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(if (remove) STOP_FOREGROUND_REMOVE else STOP_FOREGROUND_DETACH)
    else @Suppress("DEPRECATION") stopForeground(remove)
  }

  private fun loadArtwork(url: String?) {
    if (url == artworkUrl) return
    artworkUrl = url
    artwork = null
    if (url == null || !url.startsWith(ARTWORK_ORIGIN)) return
    thread(isDaemon = true) {
      val bitmap = try {
        URL(url).openStream().use { BitmapFactory.decodeStream(it) }
      } catch (e: Exception) {
        null
      }
      main.post {
        if (artworkUrl == url && bitmap != null && instance === this) {
          artwork = bitmap
          render()
        }
      }
    }
  }

  private fun pending(action: String, code: Int) = PendingIntent.getService(
    this, code, Intent(this, NousMediaService::class.java).setAction(action),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
  )

  private fun notification(now: State): Notification {
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName).takeIf { it != 0 } ?: applicationInfo.icon
    val launch = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val builder = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(icon)
      .setContentTitle(now.title)
      .setContentText(now.artist)
      .setLargeIcon(if (artworkUrl == now.artwork) artwork else null)
      .setContentIntent(launch)
      .setDeleteIntent(pending(ACTION_DISMISS, 5))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setOngoing(now.playing)
    val compact = mutableListOf<Int>()
    if (now.canPrevious) {
      builder.addAction(android.R.drawable.ic_media_previous, "Previous", pending(ACTION_PREVIOUS, 1))
      compact.add(compact.size)
    }
    if (now.playing) builder.addAction(android.R.drawable.ic_media_pause, "Pause", pending(ACTION_PAUSE, 2))
    else builder.addAction(android.R.drawable.ic_media_play, "Play", pending(ACTION_PLAY, 3))
    compact.add(compact.size)
    if (now.canNext) {
      builder.addAction(android.R.drawable.ic_media_next, "Next", pending(ACTION_NEXT, 4))
      compact.add(compact.size)
    }
    builder.setStyle(
      androidx.media.app.NotificationCompat.MediaStyle()
        .setMediaSession(session.sessionToken)
        .setShowActionsInCompactView(*compact.toIntArray())
    )
    return builder.build()
  }
}
