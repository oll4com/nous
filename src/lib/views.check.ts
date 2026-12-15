// Self-check: node src/lib/views.check.ts. Every tab the header lists has its screen and route file, and none of the dock's tabs goes missing
// again: Appointments was lost from 0.2.35 to 0.6.1 when a build started from an older checkout (step 1, plan clipboard:ZLZgTYU1O-RD).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import { nousSettingsSchema } from '@space/contracts/nous';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const header = [...read('ui/nous-header.tsx').matchAll(/\{ name: '([^']+)', label: '/g)].map((match) => match[1]!);
const screens = [...read('app/(views)/_layout.tsx').matchAll(/<Tabs\.Screen name="([^"]+)"/g)].map((match) => match[1]!);

assert.deepEqual(screens, header, 'the header VIEWS and (views)/_layout.tsx list the same tabs in the same order');
for (const name of header) assert.ok(existsSync(new URL(`app/(views)/${name}.tsx`, root)), `app/(views)/${name}.tsx exists`);
for (const name of ['index', 'inbox', 'overview', 'appointments', 'alarms', 'panes', 'plans', 'goals', 'jobs', 'quotas']) assert.ok(header.includes(name), `the ${name} tab is listed`);
// Settings › Tabs (app/settings/tabs.tsx) shows a switch only for a tab whose key the contract's dockTabs stores; Conversation and Inbox always show.
const dockKeys = Object.keys(nousSettingsSchema.shape.dockTabs.unwrap().shape);
for (const name of ['overview', 'appointments', 'panes', 'plans', 'goals', 'jobs', 'quotas']) assert.ok(dockKeys.includes(name), `Settings › Tabs has the ${name} switch`);

console.log('Tabs: passed');
