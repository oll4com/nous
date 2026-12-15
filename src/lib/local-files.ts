import { Directory, File, Paths } from 'expo-file-system';

// App-private files (Android's internal storage): the offline conversation, what was already notified, what was opened. Each SpaceApp the
// phone reaches has its own (Nous Pro 1c-2): the Google sign-in's stay where they always were (''), a paired one's in instances/<deviceId>/.
let current = '';
const file = (name: string, space = current) => new File(Paths.document, space + name);

export const instanceSpace = (deviceId: string | null) => (deviceId ? `instances/${deviceId}/` : '');

export const localFiles = {
  /** The space later reads and writes go to unless they name one (the background check always names the Google sign-in's). */
  use: (space: string) => { current = space; },
  current: () => current,
  read: async (name: string, space?: string) => { const target = file(name, space); return target.exists ? target.text() : null; },
  write: async (name: string, text: string, space?: string) => {
    const target = file(name, space);
    if (!target.parentDirectory.exists) target.parentDirectory.create({ intermediates: true });
    target.write(text);
  },
  remove: async (name: string, space?: string) => { const target = file(name, space); if (target.exists) target.delete(); },
  /** A paired SpaceApp's whole space, when it is removed from the phone. */
  drop: async (space: string) => { if (!space) return; const folder = new Directory(Paths.document, space); if (folder.exists) folder.delete(); },
};
