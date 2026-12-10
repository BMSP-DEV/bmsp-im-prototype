import type { BlockValueType, Connection, ConnectionAuth, ConnectionKind, ConnectionTestResult, Customer, DeviceActionState, DeviceLogEntry, DeviceMatchField, Incident } from './types';

/* What each kind of customer system can do. Names, versions and auth methods are the defaults until the customer
   confirms them (open question on IM-35); changing them is a one-line edit here. */
export const CONNECTION_KIND: Record<
  ConnectionKind,
  { label: string; auth: ConnectionAuth[]; isolate: 'always' | 'never' | 'optional'; blockTypes: BlockValueType[]; urlHint: string; api: string }
> = {
  s1: { label: 'SentinelOne', auth: ['token'], isolate: 'always', blockTypes: ['hash'], urlHint: 'https://tenant.sentinelone.net', api: 'Management API v2.1' },
  crowdsec: { label: 'CrowdSec', auth: ['token'], isolate: 'never', blockTypes: ['ip'], urlHint: 'https://crowdsec.example:8080', api: 'Local API v1' },
  rest: { label: 'Other (REST API)', auth: ['token', 'oauth'], isolate: 'optional', blockTypes: ['ip', 'username', 'hostname', 'hash'], urlHint: 'https://api.example.com/v1', api: 'Generic REST' },
};
export const CONNECTION_KINDS: ConnectionKind[] = ['s1', 'crowdsec', 'rest'];

export const AUTH_LABEL: Record<ConnectionAuth, string> = { token: 'API token', oauth: 'OAuth client credentials' };
export const MATCH_LABEL: Record<DeviceMatchField, string> = { hostname: 'Hostname', ip: 'Internal IP address' };
export const TYPE_LABEL: Record<BlockValueType, string> = { ip: 'IP addresses', username: 'usernames', hostname: 'hostnames', hash: 'file hashes' };
export const TEST_LABEL: Record<ConnectionTestResult, string> = { ok: 'Connected', expired: 'Token expired', unreachable: "Can't reach" };

/* Incident fields a Block can take its value from. The Securonix name is in brackets where people know it by that. */
export const BLOCK_FIELDS: { key: string; label: string; type: BlockValueType }[] = [
  { key: 'src_ip', label: 'Source IP', type: 'ip' },
  { key: 'dst_ip', label: 'Destination IP', type: 'ip' },
  { key: 'username', label: 'Username (sourceusername)', type: 'username' },
  { key: 'hostname', label: 'Hostname', type: 'hostname' },
  { key: 'sha256', label: 'SHA-256', type: 'hash' },
];
export const blockFieldLabel = (key: string) => BLOCK_FIELDS.find((f) => f.key === key)?.label ?? key;

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const HASH = /^[a-f0-9]{32}$|^[a-f0-9]{40}$|^[a-f0-9]{64}$/i;
const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62})(?:\.[A-Za-z0-9-]{1,63})*$/;
const USER = /^[A-Za-z0-9._\\@-]{1,104}$/;

/* The kind of value a field holds: from the field list, or read from the value for a field that is not listed. */
export function valueType(value: string, key?: string): BlockValueType | null {
  const listed = BLOCK_FIELDS.find((f) => f.key === key)?.type;
  const fits: Record<BlockValueType, RegExp> = { ip: IPV4, hash: HASH, hostname: HOST, username: USER };
  if (listed) return fits[listed].test(value) ? listed : null;
  if (IPV4.test(value)) return 'ip';
  if (HASH.test(value)) return 'hash';
  if (USER.test(value)) return 'username';
  return null;
}

export const supportsBlockType = (kind: ConnectionKind, type: BlockValueType) => CONNECTION_KIND[kind].blockTypes.includes(type);

/* Why the block field does not suit this kind of system; null when it does. Shown while setting it up. */
export function blockFieldProblem(conn: Pick<Connection, 'kind' | 'blockField'>): string | null {
  if (!conn.blockField) return null;
  const type = BLOCK_FIELDS.find((f) => f.key === conn.blockField)?.type;
  if (type && !supportsBlockType(conn.kind, type)) return `${CONNECTION_KIND[conn.kind].label} can only block ${CONNECTION_KIND[conn.kind].blockTypes.map((t) => TYPE_LABEL[t]).join(', ')}. A block from ${blockFieldLabel(conn.blockField)} will be refused.`;
  return null;
}

const fieldOf = (inc: Incident, key: string) => inc.groups.flatMap((g) => g.items).find((f) => f.key === key);

/* What a Block from this incident would send, or why nothing is sent. Checked in the sheet and again in the store. */
export function blockTarget(conn: Connection, inc: Incident): { ok: true; value: string; type: BlockValueType; label: string } | { ok: false; reason: string } {
  if (!conn.blockField) return { ok: false, reason: `${conn.name} has no block field set. Set one in Customers › Connections.` };
  const field = fieldOf(inc, conn.blockField);
  const label = BLOCK_FIELDS.some((f) => f.key === conn.blockField) ? blockFieldLabel(conn.blockField) : (field?.label ?? conn.blockField);
  const value = field?.value ?? null;
  if (value === null || value === 'Not applicable' || !value.trim()) return { ok: false, reason: `This incident has no ${label} value, so there is nothing to block. Nothing was sent.` };
  const type = valueType(value, conn.blockField);
  if (!type) return { ok: false, reason: `"${value}" in ${label} is not a value ${conn.name} can read. Nothing was sent.` };
  if (!supportsBlockType(conn.kind, type)) return { ok: false, reason: `${CONNECTION_KIND[conn.kind].label} cannot block ${TYPE_LABEL[type]}; it accepts ${CONNECTION_KIND[conn.kind].blockTypes.map((t) => TYPE_LABEL[t]).join(', ')} only. Nothing was sent.` };
  return { ok: true, value, type, label };
}

/* ---------- Mock vendor behaviour, so the prototype answers like the real systems would ---------- */

/* A token that starts with "exp" is one the vendor has already expired; a host ending in .invalid never answers. */
export const MOCK_RULES = 'Prototype: a token that starts with exp tests as expired, and a URL ending in .invalid cannot be reached.';
export const mockExpiry = (secret: string, now: number) => (/^exp/i.test(secret.trim()) ? now - 2 * 86_400_000 : now + 180 * 86_400_000);
const unreachable = (url: string) => {
  try {
    return new URL(url).hostname.endsWith('.invalid');
  } catch {
    return true;
  }
};

export function testOutcome(conn: Connection, now: number): { result: ConnectionTestResult; text: string } {
  if (unreachable(conn.url)) return { result: 'unreachable', text: `No answer from ${hostOf(conn.url)} after 10 s. Check the URL and that the customer allows IM2's address.` };
  if (conn.secretExpiresAt !== null && conn.secretExpiresAt <= now) return { result: 'expired', text: `401 Unauthorized: the ${conn.auth === 'oauth' ? 'client secret' : 'API token'} has expired. Replace it to use this connection.` };
  return { result: 'ok', text: `${CONNECTION_KIND[conn.kind].label} answered with ${CONNECTION_KIND[conn.kind].api}.` };
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

/* Only ever the last 4 characters, and only behind dots: what may appear on screen and in a log. */
export const secretLabel = (conn: Pick<Connection, 'auth' | 'secretHint'>) => `${conn.auth === 'oauth' ? 'Client secret' : 'Token'} ending ••••${conn.secretHint}`;
export const hintOf = (secret: string) => secret.trim().slice(-4);

export interface Device {
  hostname: string;
  agentId: string;
  ip: string;
  os: string;
  customerId: string;
  online: boolean;
  lastSeen: number;
}

/* FNV-1a with a final mix, so names that differ by one letter still get unrelated ids. */
const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
};

/* The EDR's inventory, made up from the hostname so every incident host exists: the host's code says whose it is. */
function deviceByHost(hostname: string, customers: Customer[], now: number): Device | null {
  const name = hostname.trim().toUpperCase();
  const owner = customers.find((c) => name.startsWith(`${c.code}-`));
  if (!owner || !HOST.test(name)) return null;
  const h = hash(name);
  const hex = (n: number, len: number) => (hash(`${name}:${n}`) >>> 0).toString(16).padStart(8, '0').slice(0, len);
  return {
    hostname: name,
    agentId: `${hex(1, 8)}-${hex(2, 4)}-4${hex(3, 3)}-a${hex(4, 3)}-${hex(5, 8)}${hex(6, 4)}`,
    ip: `10.${20 + (h % 40)}.${(h >>> 8) % 40}.${2 + ((h >>> 16) % 240)}`,
    os: name.includes('-WEB-') ? 'Ubuntu 22.04' : 'Windows 11 23H2',
    customerId: owner.id,
    /* About one host in seven is offline, so a failed command can be shown. */
    online: h % 7 !== 3,
    lastSeen: now - (h % 7 === 3 ? 26 * 3_600_000 : (h % 9) * 60_000),
  };
}

/* Finds the device the way the connection matches it: by hostname, or by the internal IP an incident saw it on. */
export function findDevice(query: string, by: DeviceMatchField, customers: Customer[], incidents: Incident[], now: number): Device | null {
  if (by === 'hostname') return deviceByHost(query, customers, now);
  const ip = query.trim();
  if (!IPV4.test(ip)) return null;
  const inc = incidents.find((i) => i.groups.some((g) => g.items.some((f) => f.ioc === 'IP' && f.value === ip && ip.startsWith('10.'))));
  const host = inc && fieldOf(inc, 'hostname')?.value;
  const device = host ? deviceByHost(host, customers, now) : null;
  return device ? { ...device, ip } : null;
}

/* What the incident gives to look the device up with, for this connection's match field. */
export function deviceQuery(inc: Incident, by: DeviceMatchField): string {
  if (by === 'hostname') return fieldOf(inc, 'hostname')?.value ?? '';
  const ips = ['src_ip', 'dst_ip'].map((k) => fieldOf(inc, k)?.value).filter((v): v is string => !!v && v.startsWith('10.'));
  return ips[0] ?? '';
}

/* Where a device stands, from the last isolate or release the EDR answered. */
export type DeviceStatus = 'isolated' | 'isolating' | 'releasing' | 'connected';
export function deviceStatus(log: DeviceLogEntry[], hostname: string): DeviceStatus {
  const last = log.find((e) => (e.kind === 'isolate' || e.kind === 'release') && e.target === hostname && (e.state === 'pending' || e.state === 'done'));
  if (!last) return 'connected';
  if (last.state === 'pending') return last.kind === 'isolate' ? 'isolating' : 'releasing';
  return last.kind === 'isolate' ? 'isolated' : 'connected';
}

export const ACTION_LABEL: Record<DeviceLogEntry['kind'], string> = { isolate: 'Isolate', release: 'Release', block: 'Block', test: 'Test', connection: 'Connection' };
export const STATE_LABEL: Record<DeviceActionState, string> = { pending: 'Waiting for answer', done: 'Done', failed: 'Failed', refused: 'Refused' };
