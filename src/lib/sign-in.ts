import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { signIn, type StoredSession } from './app-signin';

const sha256 = async (data: Uint8Array<ArrayBuffer>) => new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data));

/** What SpaceApp lists under Settings > Account & Google > Devices, e.g. "Pixel 9 (Android 16)". */
function deviceName(): string {
  const os = Platform.OS === 'android' ? `Android ${Device.osVersion ?? ''}`.trim() : Device.osName ?? Platform.OS;
  return `${Device.modelName ?? 'Phone'} (${os})`.slice(0, 80);
}

/** Google's account picker in a Custom Tab, then the one-time code for this phone's own session (Android Keystore random bytes). */
export const signInWithGoogle = (server: string): Promise<StoredSession> =>
  signIn(server, { random: Crypto.getRandomBytes, sha256, open: WebBrowser.openAuthSessionAsync, deviceName: deviceName() });
