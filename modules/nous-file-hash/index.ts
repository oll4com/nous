import { requireOptionalNativeModule } from 'expo';

interface NousFileHashModule {
  /** The SHA-256 of a local file (file://) as lowercase hex, read in 64 KB pieces: an APK of 70 MB never sits in memory at once. */
  sha256(fileUri: string): Promise<string>;
  /** Copies a local file (file://) into the phone's Downloads (MediaStore, Android 10+); the name it got there. */
  saveToDownloads(fileUri: string, name: string, mimeType: string): Promise<string>;
  /** Copies a local image (file://) into the phone's gallery (Pictures/Nous via MediaStore, Android 10+); the name it got there. */
  saveToGallery(fileUri: string, name: string, mimeType: string): Promise<string>;
}

/** Null where there is no native module (the web preview). */
export const NousFileHash = requireOptionalNativeModule<NousFileHashModule>('NousFileHash');
