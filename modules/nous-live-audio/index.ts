import { requireOptionalNativeModule, type NativeModule } from 'expo';

declare class NousLiveAudioModule extends NativeModule<{ onAudio(event: { data: string; level: number }): void }> {
  /** Opens the call audio (echo cancelled, so the operator can talk over the voice) and the microphone: 16 kHz mono PCM, 100 ms per `onAudio`. */
  startCapture(): void;
  /** Closes the microphone; the voice keeps playing. */
  stopCapture(): void;
  /** Queues 24 kHz mono 16-bit PCM (base64) on the voice. */
  play(base64: string): void;
  /** Drops what is still queued: the operator talked over the voice. */
  flush(): void;
  /** Closes the microphone and the voice and gives the phone's audio back. */
  end(): void;
}

/** Null where there is no native module (the web preview, a build before 0.6.1): Live then speaks with the device voice. */
export const NousLiveAudio = requireOptionalNativeModule<NousLiveAudioModule>('NousLiveAudio');
