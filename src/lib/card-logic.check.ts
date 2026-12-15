// Self-check: node src/lib/card-logic.check.ts. The box's capability list and an answer's cards are read item by item.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { answerCards, parseCapabilities } from './card-logic.ts';

const mail = { tool: 'space_mail_compose', description: 'Draft a mail', card: 'decision', approval: 'decide' };
assert.deepEqual(parseCapabilities({ capabilities: [mail, { tool: 'space_new', description: 'x', card: 'map', approval: 'none' }, null, { card: 'list', approval: 'none' }] }), [mail],
  'an item this version cannot read is dropped, the rest kept');
assert.deepEqual(parseCapabilities({ capabilities: [{ ...mail, description: 3 }] }), [{ ...mail, description: '' }]);
assert.deepEqual(parseCapabilities(null), []);
assert.deepEqual(parseCapabilities({ error: 'Not found' }), [], 'an older box without the route');

assert.deepEqual(answerCards({ cards: [{ kind: 'list', tool: 'space_plans', title: '3 open plans' }, { kind: 'map', tool: 'space_new', title: 'New' }] }),
  [{ kind: 'list', tool: 'space_plans', title: '3 open plans' }, { kind: 'result', tool: 'space_new', title: 'New' }], 'an unknown kind shows as a result');
assert.deepEqual(answerCards({ cards: [{ kind: 'list', tool: 'space_plans', title: '  ' }, { kind: 'list', title: 'x' }, 'x'] }), [], 'no title or tool, no card');
assert.deepEqual(answerCards({ cards: [{ kind: 'live', tool: 'space_focus_pane', title: 'Showing Mail', paneId: 'pane:abc' }, { kind: 'result', tool: 'x', title: 'y', paneId: 'pane:abc' }] }),
  [{ kind: 'live', tool: 'space_focus_pane', title: 'Showing Mail', paneId: 'pane:abc' }, { kind: 'result', tool: 'x', title: 'y' }], 'only a live card opens a pane');
assert.deepEqual(answerCards({ cards: [{ kind: 'result', tool: 'space_skill_save', title: 'Learned the skill book-a-table', skill: 'book-a-table' },
  { kind: 'result', tool: 'space_skill_save', title: 'x', skill: '../plan-map' }, { kind: 'result', tool: 'space_note', title: 'y', skill: 'z' }] }),
  [{ kind: 'result', tool: 'space_skill_save', title: 'Learned the skill book-a-table', skill: 'book-a-table' }, { kind: 'result', tool: 'space_skill_save', title: 'x' },
    { kind: 'result', tool: 'space_note', title: 'y' }], 'only a skill card names a skill, and only a skill name');
// Live box 4/12 (nous_msg:26ca27e6): a look at a live page asks to open its preview; only a live card with a pane keeps the flag.
assert.deepEqual(answerCards({ cards: [{ kind: 'live', tool: 'space_look', title: 'Looked at Bob', paneId: 'pane:b', preview: true }, { kind: 'result', tool: 'x', title: 'y', preview: true }] }),
  [{ kind: 'live', tool: 'space_look', title: 'Looked at Bob', paneId: 'pane:b', preview: true }, { kind: 'result', tool: 'x', title: 'y' }]);
assert.deepEqual(answerCards({ cards: 'x' }), []);
assert.deepEqual(answerCards({}), []);
assert.deepEqual(answerCards(undefined), []);
console.log('card-logic: ok');
