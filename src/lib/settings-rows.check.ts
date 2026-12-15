// Self-check: node src/lib/settings-rows.check.ts. Operator decision 29a5afd6 (8/11): the pairing rows (and so the QR scanner) show in a
// release build, made without EXPO_PUBLIC_PHONE_CHANNEL; Nous Pro stays behind that flag.
// shortcut: reads the screen's source (the project has no component renderer), upgrade when one is added.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const screen = readFileSync(new URL('../app/settings/index.tsx', import.meta.url), 'utf8');
const row = (title: string) => screen.split('\n').filter((line) => line.includes(`t('${title}')`) && line.includes('<SettingsRow'));
for (const title of ['Paired SpaceApps', 'Or pair with a code']) {
  const lines = row(title);
  assert.equal(lines.length, 1, `${title}: one row`);
  assert.ok(!/\?\s*<SettingsRow/.test(lines[0]!), `${title}: shown without a condition, so a release build has it`);
}
const pro = row('Nous Pro');
assert.equal(pro.length, 1);
assert.match(pro[0]!, /\{PHONE_CHANNEL \? <SettingsRow/, 'Nous Pro: still only with EXPO_PUBLIC_PHONE_CHANNEL=1');
assert.match(screen, /if \(PHONE_CHANNEL\) void proState\(\)/, 'Nous Pro state: still read only with the flag');
console.log('settings-rows: ok');
