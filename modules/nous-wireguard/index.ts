import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export interface TunnelStatus {
  state: 'UP' | 'DOWN' | 'TOGGLE';
  rxBytes: number;
  txBytes: number;
  /** Epoch milliseconds of the newest handshake with any peer. */
  lastHandshakeAt: number | null;
  error: string | null;
}

interface NousWireguardModule {
  /** Since 0.2.2; older builds have none. */
  hasPermission?(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  connect(config: string): Promise<TunnelStatus>;
  disconnect(): Promise<TunnelStatus>;
  status(): Promise<TunnelStatus>;
  /** Since 0.7.1: every address of a host name, looked up on the phone's network (before the tunnel takes Nous's traffic). */
  resolve?(host: string): Promise<string[]>;
  /** Since 0.6.13, for the diagnostic log; older builds have none. */
  network?(): Promise<{ connected: boolean; transports: string[]; validated: boolean }>;
  addListener(event: 'onStateChange', listener: (event: { state: TunnelStatus['state'] }) => void): EventSubscription;
}

/** Null where there is no native module: the web preview and Expo Go show the "native only" fallback. */
export const NousWireguard = requireOptionalNativeModule<NousWireguardModule>('NousWireguard');
