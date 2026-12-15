import * as SecureStore from 'expo-secure-store';

// Android Keystore-backed storage for the session, the server URL and the WireGuard config.
export const secure = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
