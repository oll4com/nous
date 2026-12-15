// Self-check: node src/lib/task-runs-logic.check.ts
import assert from 'node:assert/strict';
// @ts-expect-error Node requires the source extension.
import { leavesTaskRuns } from './task-runs-logic.ts';

assert.equal(leavesTaskRuns(403, null), true, '403 leaves at once');
assert.equal(leavesTaskRuns(403, true), true);
assert.equal(leavesTaskRuns(404, false), true, 'a USER (demoted admin) gets 404 from the ownership check and leaves');
assert.equal(leavesTaskRuns(404, null), false, 'before /me answers a 404 stays');
assert.equal(leavesTaskRuns(404, true), false, 'an ADMIN on an older SpaceApp keeps the newer-SpaceApp notice');
assert.equal(leavesTaskRuns(0, false), false, 'offline stays');
assert.equal(leavesTaskRuns(500, false), false);
console.log('task-runs-logic: ok');
