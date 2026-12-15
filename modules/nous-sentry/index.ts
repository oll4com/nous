import { requireOptionalNativeModule } from 'expo';

interface NousSentryModule {
  /** Starts Sentry's Android SDK with the native scrubber already set, so a crash, an ANR or a stored NDK report never passes unscrubbed. */
  start(dsn: string, environment: string, service: string): Promise<void>;
}

/** Null where there is no native module (the web preview): nothing reports. */
export const NousSentry = requireOptionalNativeModule<NousSentryModule>('NousSentry');
