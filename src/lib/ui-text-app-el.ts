// The Nous app's own Greek, one table per area (src/lib/el), checked before SpaceApp's table (ui-text-space-el.ts).
import { EL_MEDIA } from './el/media';
import { EL_ALARMS } from './el/alarms';
import { EL_BOARDS } from './el/boards';
import { EL_CONVERSATION } from './el/conversation';
import { EL_DATA } from './el/data';
import { EL_INBOX } from './el/inbox';
import { EL_MODELS } from './el/models';
import { EL_NEEDS } from './el/needs';
import { EL_SETTINGS } from './el/settings';

export const APP_EL: Record<string, string> = { ...EL_NEEDS, ...EL_CONVERSATION, ...EL_BOARDS, ...EL_DATA, ...EL_MODELS, ...EL_INBOX, ...EL_MEDIA, ...EL_ALARMS, ...EL_SETTINGS };
