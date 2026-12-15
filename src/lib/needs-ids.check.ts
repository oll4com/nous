// The dock's needs-you-ids.test.ts (dev 70c07280e6): Space's ids on a Needs you card read as what they name.
import assert from 'node:assert/strict';

import { labelIds } from './needs-ids.ts';

const text = 'Answer flq:U-Ji6bd-RQ2e for Dana (pane:_P48qtXe8CPf) before plan clipboard:1cZ-YxU8zS2O; mailrev:AJYxemplyr0e waits. Approve data delete on qm:207?';
assert.equal(labelIds(text, 'el'), 'Answer ερώτηση freelance for Dana before plan; email για έλεγχο waits. Approve data delete on VM 207?');
assert.equal(labelIds(text, 'en'), 'Answer Freelance question for Dana before plan; mail review waits. Approve data delete on VM 207?');
// A word that already names the id keeps the sentence (the translation keeps the id after its Greek noun).
assert.equal(labelIds('Απάντησε στην ερώτηση flq:U-Ji6bd-RQ2e του πλάνου clipboard:1cZ-YxU8zS2O.', 'el'), 'Απάντησε στην ερώτηση του πλάνου.');
// Tickets, code, links and unknown prefixes stay as written.
const kept = 'Run `space-queue approve q-20261101-175041-f9b4` for flq:U-Ji6bd-RQ2e, see https://space.oll4.com:4911/x?pane=pane:abcdefgh and note:abcdefghij.';
assert.equal(labelIds(kept, 'el'), 'Run `space-queue approve q-20261101-175041-f9b4` for ερώτηση freelance, see https://space.oll4.com:4911/x?pane=pane:abcdefgh and note:abcdefghij.');
assert.equal(labelIds('Run `qm destroy 207` on pct:210', 'el'), 'Run `qm destroy 207` on CT 210');
// The dock's card case (ui-language.test.tsx): the why names the id, the original keeps it.
assert.equal(labelIds('Freelancer.com asks for a birth date (flq:U-Ji6bd-RQ2e); Guru wants phone verification for plan clipboard:1cZ-YxU8zS2O.', 'el'),
  'Freelancer.com asks for a birth date (ερώτηση freelance); Guru wants phone verification for plan.');
// SpaceApp 606715dd2a: a pane the board knows reads as its name, an unknown one as «pane».
assert.equal(labelIds('Waiting on pane pane:iris0000001 and pane:other000001.', 'en', new Map([['pane:iris0000001', { name: 'Iris' }]])), 'Waiting on pane Iris and pane.');
console.log('needs-ids: ok');
