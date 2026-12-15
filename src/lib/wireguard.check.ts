// Self-check: node src/lib/wireguard.check.ts (Node 22.18+ strips the types).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { hostRoutes, inAllowedIps, isFullTunnel, parseWireGuardConfig, probeAddress, storeWireGuardConfig, toNativeConfig } from './wireguard.ts';

const key = (c: string) => `${c.repeat(42)}A=`;
const good = `[Interface]\nPrivateKey = ${key('A')}\nAddress = 10.8.0.2/32 # phone\nDNS = 10.8.0.1\n\n[Peer]\nPublicKey = ${key('B')}\nEndpoint = vpn.example.com:51820\nAllowedIPs = 10.8.0.0/24\n`;
const summary = parseWireGuardConfig(good);
assert.deepEqual(summary, { address: '10.8.0.2/32', dns: '10.8.0.1', endpoint: 'vpn.example.com:51820', allowedIps: '10.8.0.0/24', peerPublicKey: key('B'), fullTunnel: false });
assert.ok(!JSON.stringify(summary).includes(key('A')), 'the private key never leaves the parser');
assert.equal(parseWireGuardConfig(good.replace('vpn.example.com', '[fd00::1]')).endpoint, '[fd00::1]:51820');
assert.throws(() => parseWireGuardConfig(good.replace(/AllowedIPs.*\n/, '')), /AllowedIPs/);
assert.throws(() => parseWireGuardConfig('hello'), /not a WireGuard config/);
assert.throws(() => parseWireGuardConfig(good.replace(key('A'), 'short')), /PrivateKey/);
assert.throws(() => parseWireGuardConfig(good.replace(/\[Peer\][\s\S]*/, '')), /\[Peer\]/);
assert.throws(() => parseWireGuardConfig(good.replace(':51820', '')), /Endpoint/);

// .conf → native config: only the keys Config.parse accepts, repeated lines joined, per-app filters and wg-quick hooks dropped.
const wgQuick = `[Interface]
PrivateKey = ${key('A')}
Address = 10.8.0.2/32
Address = fd00::2/128
DNS = 10.8.0.1
PostUp = iptables -A FORWARD -i wg0 -j ACCEPT
Table = off
IncludedApplications = com.android.chrome
MTU = 1380

[Peer]
PublicKey = ${key('B')}
PresharedKey = ${key('C')}
Endpoint = vpn.example.com:51820
AllowedIPs = 10.8.0.0/24
AllowedIPs = 192.168.10.5/32
PersistentKeepalive = 25
`;
const native = toNativeConfig(wgQuick);
assert.equal(native.config, `[Interface]
PrivateKey = ${key('A')}
Address = 10.8.0.2/32, fd00::2/128
DNS = 10.8.0.1
MTU = 1380

[Peer]
PublicKey = ${key('B')}
PresharedKey = ${key('C')}
Endpoint = vpn.example.com:51820
AllowedIPs = 10.8.0.0/24, 192.168.10.5/32
PersistentKeepalive = 25
`);
assert.deepEqual(native.dropped.sort(), ['IncludedApplications', 'PostUp', 'Table'], 'dropped keys keep their names as written');
assert.ok(!/Applications/i.test(native.config), "the file's own per-app filter never reaches the tunnel");
// 13/12: by default the tunnel carries Nous alone, never the rest of the phone.
const appOnly = toNativeConfig(wgQuick, 'com.oll4.spaceapp.nous').config;
assert.match(appOnly, /^MTU = 1380\nIncludedApplications = com\.oll4\.spaceapp\.nous\n\n\[Peer\]/m);
assert.equal(appOnly.match(/Applications/g)?.length, 1, 'only in [Interface]');
assert.throws(() => toNativeConfig('hello'), /not a WireGuard config/);
assert.equal(toNativeConfig(good).dropped.length, 0);
// A Shared .conf goes in through the same parser as Import file: only a valid config reaches the keystore, trimmed.
const stored: string[] = [];
const keep = async (conf: string) => { stored.push(conf); };
const kept = await storeWireGuardConfig(`\n${good}\n\n`, keep);
assert.deepEqual(stored, [good.trim()]);
assert.deepEqual(kept, { summary, dropped: [] });
await assert.rejects(storeWireGuardConfig(good.replace(/\[Peer\][^]*$/, ''), keep), /\[Peer\]/);
await assert.rejects(storeWireGuardConfig('<html>not found</html>', keep), /not a WireGuard config/);
assert.equal(stored.length, 1, 'an invalid file never replaces the saved tunnel');
console.log('wireguard: ok');

// 13/12 (the phone lost its internet): full tunnels are named, DNS the tunnel does not carry is left out, and the probe goes inside.
assert.equal(isFullTunnel('0.0.0.0/0'), true);
assert.equal(isFullTunnel('10.8.0.0/24, ::/0'), true);
assert.equal(isFullTunnel('0.0.0.0/1, 128.0.0.0/1'), true);
assert.equal(isFullTunnel('10.8.0.0/24, 192.168.10.5/32, fd00::/64'), false);
const full = good.replace('AllowedIPs = 10.8.0.0/24', 'AllowedIPs = 0.0.0.0/0, ::/0');
assert.equal(parseWireGuardConfig(full).fullTunnel, true);
assert.equal(parseWireGuardConfig(`${good}\n[Peer]\nPublicKey = ${key('C')}\nEndpoint = b.example.com:51820\nAllowedIPs = 0.0.0.0/0\n`).fullTunnel, true, 'any peer');
assert.equal(inAllowedIps('10.8.0.1', '10.8.0.0/24'), true);
assert.equal(inAllowedIps('10.9.0.1', '10.8.0.0/24'), false);
assert.equal(inAllowedIps('fd00::53', 'fd00::/64'), true);
assert.equal(inAllowedIps('fd01::53', 'fd00::/64'), false);
assert.equal(inAllowedIps('1.1.1.1', 'fd00::/64'), false, 'families never mix');
assert.equal(inAllowedIps('vpn.example', '0.0.0.0/0'), false);
// DNS outside AllowedIPs is dropped (with its search domains when no server is left); inside, it stays.
const dnsOut = toNativeConfig(good.replace('DNS = 10.8.0.1', 'DNS = 1.1.1.1, 10.8.0.1, corp.example'));
assert.match(dnsOut.config, /^DNS = 10\.8\.0\.1, corp\.example$/m);
assert.deepEqual(dnsOut.dropped, ['DNS 1.1.1.1']);
const noDns = toNativeConfig(good.replace('DNS = 10.8.0.1', 'DNS = 1.1.1.1, corp.example'));
assert.ok(!/DNS/.test(noDns.config), 'no server the tunnel carries: no DNS at all');
assert.deepEqual(noDns.dropped, ['DNS 1.1.1.1', 'DNS corp.example']);
assert.match(toNativeConfig(full.replace('DNS = 10.8.0.1', 'DNS = 1.1.1.1')).config, /^DNS = 1\.1\.1\.1$/m, 'a full tunnel carries any DNS');
// 13/12 (nous_msg:79e72adb): Nous alone on a full tunnel routes only SpaceApp's addresses, so YouTube leaves by the phone's network.
assert.equal(hostRoutes(['192.0.2.10', 'fe80::1%wlan0', 'bad']), '192.0.2.10/32, fe80::1/128');
const narrowedConf = toNativeConfig(full.replace('DNS = 10.8.0.1', 'DNS = 1.1.1.1'), 'com.oll4.spaceapp.nous', '192.0.2.10/32');
assert.match(narrowedConf.config, /^AllowedIPs = 192\.0\.2\.10\/32$/m);
assert.ok(!/0\.0\.0\.0\/0/.test(narrowedConf.config) && /IncludedApplications = com\.oll4\.spaceapp\.nous/.test(narrowedConf.config));
assert.ok(narrowedConf.dropped.includes('DNS 1.1.1.1'), 'a DNS server outside the narrowed routes stays on the phone');
// One packet into the tunnel makes WireGuard's handshake: an address inside AllowedIPs.
assert.equal(probeAddress('10.8.0.0/24'), '10.8.0.1');
assert.equal(probeAddress('192.168.10.5/32, 10.8.0.0/24'), '192.168.10.5');
assert.equal(probeAddress('fd00::/64'), 'fd00:0:0:0:0:0:0:1');
assert.equal(probeAddress('::/0, 10.8.0.0/24'), '10.8.0.1', 'IPv4 first');
assert.equal(probeAddress('0.0.0.0/0'), '1.1.1.1');
assert.equal(probeAddress('nonsense'), null);
