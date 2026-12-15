/** What the app shows of a saved tunnel: never the private or preshared key. */
export interface TunnelSummary {
  address: string;
  dns: string | null;
  endpoint: string;
  allowedIps: string;
  peerPublicKey: string;
  /** Some peer's AllowedIPs take all of the phone's traffic: a server that does not answer cuts its internet while the tunnel is up. */
  fullTunnel: boolean;
}

const KEY = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw480]=$/;

type Section = { name: string; values: Map<string, string[]>; names: Map<string, string> };

/** wg-quick sections; a repeated key keeps every value (Address and AllowedIPs may span several lines). */
function sections(text: string): Section[] {
  const found: Section[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[#;].*$/, '').trim();
    if (!line) continue;
    const header = /^\[(\w+)\]$/.exec(line);
    if (header) { found.push({ name: header[1]!.toLowerCase(), values: new Map(), names: new Map() }); continue; }
    const eq = line.indexOf('=');
    if (eq < 1 || !found.length) throw new Error(`This is not a WireGuard config: "${line.slice(0, 40)}"`);
    const name = line.slice(0, eq).trim();
    const key = name.toLowerCase();
    const { values, names } = found[found.length - 1]!;
    names.set(key, name);
    values.set(key, [...(values.get(key) ?? []), line.slice(eq + 1).trim()]);
  }
  return found;
}

const joined = (values: Map<string, string[]>, key: string) => values.get(key)?.join(', ') || undefined;

/** Parses a wg-quick .conf (one [Interface], one or more [Peer]); throws a message the operator can act on. */
export function parseWireGuardConfig(text: string): TunnelSummary {
  const all = sections(text);
  const iface = all.filter((section) => section.name === 'interface');
  const peers = all.filter((section) => section.name === 'peer');
  if (iface.length !== 1) throw new Error('The config needs exactly one [Interface] section.');
  if (!peers.length) throw new Error('The config needs a [Peer] section.');
  const values = iface[0]!.values;
  const privateKey = values.get('privatekey')?.[0];
  if (!privateKey || !KEY.test(privateKey)) throw new Error('[Interface] needs a valid PrivateKey.');
  const address = joined(values, 'address');
  if (!address) throw new Error('[Interface] needs an Address.');
  for (const peer of peers) {
    const publicKey = peer.values.get('publickey')?.[0];
    const presharedKey = peer.values.get('presharedkey')?.[0];
    const endpoint = peer.values.get('endpoint')?.[0];
    if (!publicKey || !KEY.test(publicKey)) throw new Error('[Peer] needs a valid PublicKey.');
    if (presharedKey && !KEY.test(presharedKey)) throw new Error('[Peer] PresharedKey is not a valid key.');
    if (!endpoint || !/^(\[[0-9a-fA-F:]+\]|[^\s:]+):\d{1,5}$/.test(endpoint)) throw new Error('[Peer] needs an Endpoint as host:port.');
    // The tunnel routes by AllowedIPs alone: without them nothing would reach SpaceApp through it.
    if (!joined(peer.values, 'allowedips')) throw new Error("[Peer] needs AllowedIPs: SpaceApp's addresses, e.g. 10.8.0.1/32.");
  }
  const peer = peers[0]!.values;
  return {
    address,
    dns: joined(values, 'dns') ?? null,
    endpoint: peer.get('endpoint')![0]!,
    allowedIps: joined(peer, 'allowedips')!,
    peerPublicKey: peer.get('publickey')![0]!,
    fullTunnel: peers.some((each) => isFullTunnel(joined(each.values, 'allowedips')!)),
  };
}

// The keys com.wireguard.config.Config.parse accepts (it refuses any other). The file's own IncludedApplications and
// ExcludedApplications are left out: Nous sets the app filter itself (toNativeConfig's onlyApp). PersistentKeepalive is kept
// (13/12, operator): it keeps NAT mappings alive while the tunnel is up.
const INTERFACE_KEYS: Array<[string, string]> = [['privatekey', 'PrivateKey'], ['address', 'Address'], ['dns', 'DNS'], ['mtu', 'MTU'], ['listenport', 'ListenPort']];
const PEER_KEYS: Array<[string, string]> = [['publickey', 'PublicKey'], ['presharedkey', 'PresharedKey'], ['endpoint', 'Endpoint'], ['allowedips', 'AllowedIPs'], ['persistentkeepalive', 'PersistentKeepalive']];

type Ip = { v6: boolean; value: bigint };

/** An IPv4 or IPv6 address as a number; null for anything else (a DNS search domain, IPv4-mapped IPv6). */
function ipOf(text: string): Ip | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(text)) {
    const parts = text.split('.').map(Number);
    return parts.some((part) => part > 255) ? null : { v6: false, value: parts.reduce((all, part) => (all << 8n) + BigInt(part), 0n) };
  }
  const halves = text.split('::');
  if (!text.includes(':') || halves.length > 2) return null;
  const [head, tail] = halves.map((half) => (half ? half.split(':') : []));
  const groups = halves.length === 2 ? [...head!, ...Array<string>(8 - head!.length - tail!.length).fill('0'), ...tail!] : head!;
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-fA-F]{1,4}$/.test(group))) return null;
  return { v6: true, value: groups.reduce((all, group) => (all << 16n) + BigInt(parseInt(group, 16)), 0n) };
}

function networksOf(allowedIps: string): Array<Ip & { prefix: number }> {
  return allowedIps.split(',').flatMap((entry) => {
    const [address = '', bits] = entry.trim().split('/');
    const ip = ipOf(address);
    const max = ip?.v6 ? 128 : 32;
    const prefix = bits === undefined ? max : Number(bits);
    return ip && Number.isInteger(prefix) && prefix >= 0 && prefix <= max ? [{ ...ip, prefix }] : [];
  });
}

const within = (ip: Ip, net: Ip & { prefix: number }) => {
  const shift = BigInt((ip.v6 ? 128 : 32) - net.prefix);
  return ip.v6 === net.v6 && ip.value >> shift === net.value >> shift;
};

/** Whether the address goes through a tunnel with these AllowedIPs. */
export const inAllowedIps = (address: string, allowedIps: string) => {
  const ip = ipOf(address.trim());
  return ip !== null && networksOf(allowedIps).some((net) => within(ip, net));
};

/** AllowedIPs that take all (or half) of the phone's IPv4 or IPv6 traffic: 0.0.0.0/0, ::/0, or a /1 of either. */
export const isFullTunnel = (allowedIps: string) => networksOf(allowedIps).some((net) => net.prefix <= 1);

/** An address inside the tunnel to send one packet to, so WireGuard makes its handshake (it makes none until traffic goes in). */
export function probeAddress(allowedIps: string): string | null {
  const net = networksOf(allowedIps).sort((a, b) => Number(a.v6) - Number(b.v6))[0];
  if (!net) return null;
  if (net.prefix <= 1) return net.v6 ? '2606:4700:4700::1111' : '1.1.1.1';
  const bits = net.v6 ? 128 : 32;
  const shift = BigInt(bits - net.prefix);
  const value = net.prefix === bits ? net.value : ((net.value >> shift) << shift) + 1n;
  if (!net.v6) return [24n, 16n, 8n, 0n].map((at) => String((value >> at) & 255n)).join('.');
  return Array.from({ length: 8 }, (_, i) => ((value >> BigInt(112 - 16 * i)) & 0xffffn).toString(16)).join(':');
}

/** The .conf as the native tunnel gets it, and the keys it leaves out (wg-quick hooks, per-app filters, DNS outside the tunnel).
 *  `onlyApp`: the one package the tunnel carries (13/12: a full tunnel took every app's internet); null carries the whole phone.
 *  `routes`: AllowedIPs in place of the file's (one peer only), e.g. just SpaceApp's addresses. */
export function toNativeConfig(text: string, onlyApp: string | null = null, routes: string | null = null): { config: string; dropped: string[] } {
  parseWireGuardConfig(text);
  const allowedIps = routes ?? sections(text).filter((section) => section.name === 'peer').map((peer) => joined(peer.values, 'allowedips')).join(', ');
  const dropped = new Set<string>();
  const out: string[] = [];
  for (const section of sections(text)) {
    const keys = section.name === 'interface' ? INTERFACE_KEYS : section.name === 'peer' ? PEER_KEYS : null;
    if (!keys) { dropped.add(`[${section.name}]`); continue; }
    if (out.length) out.push('');
    out.push(section.name === 'interface' ? '[Interface]' : '[Peer]');
    for (const [key, label] of keys) {
      let value = key === 'allowedips' && routes ? routes : joined(section.values, key);
      // 13/12: a DNS server the tunnel does not carry (or one behind a server that never answers) took every name lookup on the
      // phone with it; a server outside AllowedIPs is left out, and with no server left, the search domains go too.
      if (key === 'dns' && value !== undefined) {
        const entries = value.split(',').map((entry) => entry.trim()).filter(Boolean);
        const servers = entries.filter((entry) => ipOf(entry) && inAllowedIps(entry, allowedIps));
        const kept = servers.length ? entries.filter((entry) => !ipOf(entry) || servers.includes(entry)) : [];
        for (const entry of entries) if (!kept.includes(entry)) dropped.add(`DNS ${entry}`);
        value = kept.length ? kept.join(', ') : undefined;
      }
      if (value !== undefined) out.push(`${label} = ${value}`);
    }
    if (section.name === 'interface' && onlyApp) out.push(`IncludedApplications = ${onlyApp}`);
    for (const key of section.values.keys()) if (!keys.some(([known]) => known === key)) dropped.add(section.names.get(key) ?? key);
  }
  return { config: `${out.join('\n')}\n`, dropped: [...dropped] };
}

/** One route per address of SpaceApp's host (a v6 scope like %wlan0 dropped), for toNativeConfig's `routes`. */
export const hostRoutes = (addresses: string[]) => addresses.map((ip) => ip.replace(/%.*$/, '')).filter((ip) => ipOf(ip))
  .map((ip) => `${ip}/${ip.includes(':') ? 128 : 32}`).join(', ');

/** Every way a config comes in (pasted, Import file, Scan QR, a Shared .conf): the same parser, and only a valid config is stored. */
export async function storeWireGuardConfig(text: string, store: (conf: string) => Promise<void>): Promise<{ summary: TunnelSummary; dropped: string[] }> {
  const summary = parseWireGuardConfig(text);
  const { dropped } = toNativeConfig(text);
  await store(text.trim());
  return { summary, dropped };
}
