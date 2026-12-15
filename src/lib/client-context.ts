import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Dimensions } from 'react-native';

import { formatClientHeader } from './client-header';
import { onClientHeader } from './http';

// X-Space-Client (patch-notes.md, AGENTS.md "Where the Operator Writes From"); the same file in SpaceApp Android says 'SPACEAPP_ANDROID'.
const APP = 'NOUS_ANDROID';
let view: string | undefined;
/** The root layout sets the current route (usePathname) so Nous knows the screen a message came from. */
export function setClientView(pathname: string | undefined): void {
  view = pathname?.replace(/[^A-Za-z0-9._:/-]/g, '').slice(0, 40) || undefined;
}
export function clientHeader(): string {
  const { width, height } = Dimensions.get('window');
  return formatClientHeader({ app: APP, version: String(Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? ''), width, height, view, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}
onClientHeader(clientHeader);
