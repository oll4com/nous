// Self-check: node src/lib/ui-state.check.ts. Cold start of the real ui-state.ts with the phone's files and secure store stubbed in memory:
// what was opened comes back from the file of the SpaceApp in use, not the Google sign-in's (0.6.6: Inbox › Done and the tab were lost).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const files = new Map<string, string>();
const stub = { active: null as string | null, current: '', files };
(globalThis as { uiStateStub?: typeof stub }).uiStateStub = stub;
const fake: Record<string, string> = {
  react: 'export const useEffect = () => {}, useRef = () => {}, useState = () => {};',
  './secure': 'const s = globalThis.uiStateStub; export const secure = { get: async () => { await new Promise((r) => setTimeout(r, 20)); return s.active; } };',
  './local-files': `const s = globalThis.uiStateStub;
    export const instanceSpace = (id) => (id ? 'instances/' + id + '/' : '');
    export const localFiles = { use: (space) => { s.current = space; }, current: () => s.current,
      read: async (name, space) => s.files.get(space + name) ?? null, write: async (name, text, space) => { s.files.set(space + name, text); }, remove: async () => {} };`,
};
registerHooks({
  resolve: (specifier, context, next) => {
    if (fake[specifier]) return { url: `data:text/javascript,${encodeURIComponent(fake[specifier])}`, shortCircuit: true };
    // Metro resolves the app's extensionless imports; Node needs the .ts.
    return next(/^\.\/[\w-]+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
  },
});

const FILE = 'nous-ui-state.json';
const fresh = async () => (await import(`./ui-state.ts?${Math.random()}`)) as typeof import('./ui-state');
files.set(FILE, JSON.stringify([['tab', 'inbox']]));
files.set(`instances/d1/${FILE}`, JSON.stringify([['tab', 'index'], ['inbox.tab', 'DONE']]));

// Paired: the first read is the pairing's file, before the session's switchSpace; a choice made meanwhile is written there too.
stub.active = 'd1';
const paired = await fresh();
paired.uiState.set('requests.filter', 'MINE');
await paired.uiState.ready;
assert.equal(paired.uiState.get('tab'), 'index', 'not the Google sign-in file');
assert.equal(paired.uiState.get('inbox.tab'), 'DONE');
paired.switchSpace('d1');
assert.equal(stub.current, 'instances/d1/', 'the other files follow the session even when ui-state was there already');
await new Promise((r) => setTimeout(r, 0));
paired.switchSpace(null);
assert.deepEqual(new Map(JSON.parse(files.get(`instances/d1/${FILE}`)!)).get('requests.filter'), 'MINE', 'the early choice reached the next start\'s file');
assert.equal(JSON.parse(files.get(FILE)!).length, 1, 'the Google sign-in file kept as it was');

// The session decides first (a stored id it no longer holds): its space wins over the start's guess.
stub.current = '';
const stale = await fresh();
stale.switchSpace(null);
await stale.uiState.ready;
assert.equal(stale.uiState.get('tab'), 'inbox');
assert.equal(stub.current, '');
console.log('ui-state: ok');
