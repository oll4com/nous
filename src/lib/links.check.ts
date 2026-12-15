// Self-check: node src/lib/links.check.ts. Only http(s) links open, and the host shown is the real one.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { linkTarget, systemPath } from './links.ts';

assert.deepEqual(linkTarget('https://github.com/oll4com/nous-app/pull/1'), { url: 'https://github.com/oll4com/nous-app/pull/1', host: 'github.com' });
assert.equal(linkTarget('https://accounts.google.com@evil.example/login')?.host, 'evil.example', 'userinfo does not hide the host');
assert.equal(linkTarget('http://Example.COM:8080/x?y=1#z')?.host, 'example.com');
assert.equal(linkTarget('https://[::1]:4911/api')?.host, '[::1]');
for (const bad of ['javascript:alert(1)', 'intent://scan/#Intent;scheme=zxing;end', 'file:///data/data/com.oll4.spaceapp.nous/files/x', 'content://x/y',
  'com.oll4.spaceapp.nous://settings', 'https://', 'https:// evil.example', 'ftp://example.com', ''])
  assert.equal(linkTarget(bad), null, `not opened: ${bad}`);
console.log('links: ok');

assert.equal(systemPath('com.oll4.spaceapp.nous://needs'), 'com.oll4.spaceapp.nous://inbox');
assert.equal(systemPath('/decisions?id=1'), '/inbox?id=1');
assert.equal(systemPath('com.oll4.spaceapp.nous://plans'), 'com.oll4.spaceapp.nous://plans');
assert.equal(systemPath('/needs-peek'), '/needs-peek', 'only whole segments');
assert.equal(systemPath('com.oll4.spaceapp.nous://oauth2redirect?code=x'), null);
