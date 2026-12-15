import { Linking } from 'react-native';

// The web export is only App Studio's preview: the download link opens in the browser.
export async function openFile(source: { uri: string }): Promise<void> {
  await Linking.openURL(source.uri);
}

export async function openLocal(uri: string): Promise<void> {
  await Linking.openURL(uri);
}

export const readLocalText = async (uri: string): Promise<string> => (await fetch(uri)).text();

export async function saveFile(source: { uri: string }): Promise<void> {
  await Linking.openURL(source.uri);
}

export async function saveToDownloads(source: { uri: string }): Promise<string | null> {
  await Linking.openURL(source.uri);
  return null;
}

export async function saveToGallery(source: { uri: string }): Promise<string | null> {
  await Linking.openURL(source.uri);
  return null;
}

export async function shareLocal(uri: string): Promise<void> {
  await Linking.openURL(uri);
}

export async function saveLocalToGallery(uri: string): Promise<string | null> {
  await Linking.openURL(uri);
  return null;
}

export const readFileText = async (source: { uri: string; headers?: Record<string, string> }): Promise<string> => (await fetch(source.uri, { headers: source.headers })).text();
