import * as Application from 'expo-application';
import Constants from 'expo-constants';

import { api, type Connection } from './api';
import { holdsRelease, newestApk, versionCodeOf, type ApkRelease } from './app-update';

/** The installed package's versionCode (its manifest); the web preview has only the config's version. */
export function installedVersionCode(): number | null {
  const code = Number(Application.nativeBuildVersion);
  return Number.isInteger(code) && code > 0 ? code : versionCodeOf(Constants.expoConfig?.version ?? '');
}

/** The installed version's name (0.2.10); the web preview has the config's. */
export const installedVersionName = (): string => Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '?';

/** The newest Nous APK in Agent Files › Apps/Android when it is newer than this one; null when this is the newest. */
export async function newerRelease(conn: Connection): Promise<ApkRelease | null> {
  const newest = newestApk(await api.agentFiles(conn, holdsRelease));
  const installed = installedVersionCode();
  return newest && installed !== null && newest.versionCode > installed ? newest : null;
}
