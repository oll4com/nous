import { requireNativeView, requireOptionalNativeModule, type NativeModule } from 'expo';
import type { ComponentType, Ref } from 'react';
import { View, type ViewProps } from 'react-native';

export type NowPlaying = { title: string; artist: string; artwork: string | null; playing: boolean; canPrevious: boolean; canNext: boolean };
export type MediaCommand = 'play' | 'pause' | 'next' | 'previous';

declare class NousMediaSessionModule extends NativeModule<{ onCommand(event: { command: MediaCommand }): void }> {
  /** Shows (or updates) the media notification and session; while `playing`, a mediaPlayback foreground service keeps the app's sound on in the background. */
  update(now: NowPlaying): void;
  /** Removes the notification, the session and the service. */
  stop(): void;
}

/** Null where there is no native module (the web preview). */
export const NousMediaSession = requireOptionalNativeModule<NousMediaSessionModule>('NousMediaSession');

/** Holds the YouTube player: what it holds is never told the app went out of sight, so its sound goes on outside the app. A plain View where there is no native module. */
export type KeepShownHandle = { run?(script: string): Promise<void> };
/** `run` (native only) runs a script in the page it holds at once, also while the app is out of sight, where React Native holds view commands. */
export const KeepShown: ComponentType<ViewProps & { ref?: Ref<KeepShownHandle> }> =
  NousMediaSession ? requireNativeView('NousMediaSession') : (View as ComponentType<ViewProps>);
