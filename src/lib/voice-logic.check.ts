// Self-check: node src/lib/voice-logic.check.ts. Voice input's language and recognizer choice (operator 31/10 13:17).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { langChip, onDeviceFor, otherLang, voiceErrorText, voiceLang } from './voice-logic.ts';

// The last pick wins; otherwise the phone's locale: Greek phones start in Greek, the rest in English.
assert.equal(voiceLang('en-US', 'el-GR'), 'en-US');
assert.equal(voiceLang(null, 'el-GR'), 'el-GR');
assert.equal(voiceLang('fr-FR', 'en-GB'), 'en-US');
assert.equal(otherLang('el-GR'), 'en-US');
// Thai (operator 30/11 nous_msg:e8057525): a Thai agent starts in th-TH, and the chip reaches TH from any start and comes back round.
assert.equal(voiceLang(null, 'th'), 'th-TH');
assert.equal(voiceLang(null, 'el'), 'el-GR');
assert.equal(voiceLang(null, ''), 'en-US');
assert.equal(voiceLang('th-TH', 'el'), 'th-TH');
for (const start of ['el-GR', 'en-US', 'th-TH'] as const) {
  const seen = [start, otherLang(start), otherLang(otherLang(start))];
  assert.deepEqual([...seen].sort(), ['el-GR', 'en-US', 'th-TH']);
  assert.equal(otherLang(seen[2]!), start);
}
assert.equal(langChip('th-TH'), 'TH');
assert.match(voiceErrorText('language-not-supported', undefined, 'th-TH') ?? '', /no Thai\. Tap TH/);

// On the phone only with that language's offline pack; else the phone's own (free) recognizer.
assert.equal(onDeviceFor('el-GR', true, ['en-US', 'el-GR']), true);
assert.equal(onDeviceFor('el-GR', true, ['el']), true);
assert.equal(onDeviceFor('en-US', true, ['en_US']), true);
assert.equal(onDeviceFor('el-GR', true, ['en-US']), false);
assert.equal(onDeviceFor('el-GR', false, ['el-GR']), false);

// A take with no speech ends quietly; a missing language names the switch.
assert.equal(voiceErrorText('no-speech', undefined, 'el-GR'), null);
assert.match(voiceErrorText('language-not-supported', undefined, 'el-GR') ?? '', /no Greek\. Tap EL/);
assert.match(voiceErrorText('weird', 'boom', 'en-US') ?? '', /boom/);
console.log('voice-logic: ok');
