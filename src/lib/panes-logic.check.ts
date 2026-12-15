// Self-check: node src/lib/panes-logic.check.ts. The Live tiles' filters and the Panes tab's plan grouping (operator nous_msg:ad2b3a6a).
import assert from 'node:assert/strict';

// @ts-ignore: Node needs the extension.
import { engineerCounts, groupByPlan, isEngineerLead, isPanesFilter, paneMatches, tileChoice } from './panes-logic.ts';

const pane = (state: string, waitsOn = 'NONE', plan: string | null = null) => ({ state, summary: { waitsOn }, plan: plan ? { id: plan, title: `T${plan}` } : null }) as never;
assert.ok(paneMatches(pane('working'), 'working') && !paneMatches(pane('idle'), 'working'));
assert.ok(paneMatches(pane('done'), 'idle') && paneMatches(pane('idle'), 'idle'));
assert.ok(!paneMatches(pane('waiting'), 'idle') && !paneMatches(pane('closed'), 'idle'));
assert.ok(paneMatches(pane('idle', 'DATE'), 'DATE') && !paneMatches(pane('idle', 'NOUS'), 'DATE'));
assert.ok(isPanesFilter('waiting') && isPanesFilter('PROMOTE') && !isPanesFilter('OPERATOR'));
assert.deepEqual(tileChoice('rooms'), { filter: 'ALL', group: 'ROOM' });
assert.deepEqual(tileChoice('plans'), { filter: 'ALL', group: 'PLAN' });
assert.deepEqual(tileChoice('waiting'), { filter: 'waiting' });
assert.equal(tileChoice('OPERATOR'), null);
const groups = groupByPlan([pane('idle'), pane('working', 'NONE', 'a'), pane('idle', 'NONE', 'b'), pane('done', 'NONE', 'a')].map((p) => ({ pane: p })));
assert.deepEqual(groups.map((group) => [group.key, group.title, group.rows.length]), [['plan:a', 'Ta', 2], ['plan:b', 'Tb', 1], ['plan:', null, 1]]);
// The Engineer lead's line (SpaceApp 44c3ae3b16): the web test's projects give 2 running · 1 waiting · 1 blocked.
assert.deepEqual(engineerCounts(['RUNNING', 'LEASED', 'QUEUED', 'BLOCKED', 'NEEDS_DECISION', 'DONE'].map((status) => ({ status }))), { running: 2, waiting: 1, blocked: 1, total: 6 });
assert.deepEqual(engineerCounts([]), { running: 0, waiting: 0, blocked: 0, total: 0 });
assert.ok(isEngineerLead({ mode: 'ENGINEER_COPILOT', state: 'idle' }) && !isEngineerLead({ mode: 'ENGINEER_COPILOT', state: 'closed' }) && !isEngineerLead({ mode: 'CODE', state: 'working' }));
console.log('panes-logic: ok');
