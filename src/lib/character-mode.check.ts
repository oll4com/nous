// Self-check: node src/lib/character-mode.check.ts. Unset and unknown characters read as Default, like SpaceApp.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { CHARACTERS, characterOf } from './character-mode.ts';

assert.deepEqual([...CHARACTERS], ['default', 'friendly', 'professional', 'companion'], 'the four in the operator\'s order, Default first');
assert.equal(characterOf(undefined), 'default');
assert.equal(characterOf({}), 'default', 'unset is Default');
assert.equal(characterOf({ characterMode: 'pirate' }), 'default', 'an unknown value is Default');
for (const mode of CHARACTERS) assert.equal(characterOf({ characterMode: mode }), mode);
console.log('Character mode: passed');
