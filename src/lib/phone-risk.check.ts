// Self-check: node src/lib/phone-risk.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { phoneRisks, RELEASE_SIGNERS } from './phone-risk.ts';

const clean = { rooted: false, softwareKey: false, signer: RELEASE_SIGNERS[0]!, debugger: false, hooked: false };
assert.deepEqual(phoneRisks(clean), [], 'phone-risk: the release build on a clean phone warns of nothing');
assert.deepEqual(phoneRisks({ ...clean, signer: RELEASE_SIGNERS[0]!.toUpperCase() }), [], 'phone-risk: the digest in any case');
assert.deepEqual(phoneRisks({ ...clean, signer: null }), [], 'phone-risk: no signer read (web, old module) is no warning');
assert.match(phoneRisks({ ...clean, signer: 'a'.repeat(64) })[0]!, /not signed by oll4\.com/, 'phone-risk: a repackaged or debug-signed APK');
assert.match(phoneRisks({ ...clean, hooked: true })[0]!, /Frida/, 'phone-risk: Frida in the process');
assert.match(phoneRisks({ ...clean, debugger: true })[0]!, /debugger/, 'phone-risk: a debugger attached');
const all = phoneRisks({ rooted: true, softwareKey: true, signer: 'b'.repeat(64), debugger: true, hooked: true });
assert.equal(all.length, 4, 'phone-risk: one line per finding, debugger and Frida as one');
assert.match(all[0]!, /debugger/); assert.match(all[3]!, /software/);
console.log('phone-risk: ok');
