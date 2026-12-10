import type { Incident, Ioc, IocChannel, IocType, Violation } from '../../types';

/* The order the type menus list them in: network values first, then files, mail, and the Site's own machines. */
export const IOC_TYPES: IocType[] = ['IP', 'Domain', 'URL', 'Hash', 'Email', 'Host'];

export const TYPE_LABEL: Record<IocType, string> = {
  IP: 'IP address',
  Domain: 'Domain',
  URL: 'URL',
  Hash: 'File hash',
  Email: 'Email address',
  Host: 'Hostname',
};

export const TYPE_HINT: Record<IocType, string> = {
  IP: 'IPv4 or IPv6, e.g. 203.0.113.7 or 2001:db8::7',
  Domain: 'e.g. cdn-sync.example.net',
  URL: 'Starts with http://, https:// or ftp://',
  Hash: 'MD5 (32), SHA-1 (40) or SHA-256 (64) hex characters',
  Email: 'e.g. billing@invoice.example.com',
  Host: 'A machine name at the Site, e.g. KKF-WS-0612',
};

export const CHANNEL_LABEL: Record<IocChannel, string> = { incident: 'From incident', manual: 'Added by hand', import: 'Imported' };

/* Older records have no channel; they were all sent from an incident. */
export const channelOf = (i: Ioc): IocChannel => i.channel ?? 'incident';

/* Threat reports write values "defanged" so nobody clicks them by accident. IM2 stores the real value. */
export function refang(raw: string): string {
  return raw
    .trim()
    .replace(/^hxxp(s?):\/\//i, 'http$1://')
    .replace(/\[\.\]|\(\.\)|\{\.\}/g, '.')
    .replace(/\[:\]/g, ':')
    .replace(/\[@\]|\(at\)/gi, '@');
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const EMAIL = /^[^\s@]{1,64}@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const HOST = /^[a-z0-9][a-z0-9_-]{0,62}$/i;
const HEX = /^[a-f0-9]+$/i;

function isIpv6(v: string): boolean {
  if (!v.includes(':') || !/^[0-9a-f:.]+$/i.test(v)) return false;
  try {
    return new URL(`http://[${v}]/`).hostname.length > 2;
  } catch {
    return false;
  }
}

export const isIp = (v: string) => IPV4.test(v) || isIpv6(v);

export function hashKind(v: string): 'MD5' | 'SHA-1' | 'SHA-256' | null {
  if (!HEX.test(v)) return null;
  return v.length === 32 ? 'MD5' : v.length === 40 ? 'SHA-1' : v.length === 64 ? 'SHA-256' : null;
}

function isUrl(v: string): boolean {
  if (!/^(https?|ftp):\/\//i.test(v)) return false;
  try {
    return Boolean(new URL(v).hostname);
  } catch {
    return false;
  }
}

/* The type a bare value most likely is, for a file row without a type and for the add form's first guess. */
export function detect(raw: string): IocType | null {
  const v = refang(raw);
  if (!v) return null;
  if (isIp(v)) return 'IP';
  if (isUrl(v)) return 'URL';
  if (EMAIL.test(v)) return 'Email';
  if (hashKind(v)) return 'Hash';
  if (DOMAIN.test(v)) return 'Domain';
  if (HOST.test(v) && /[a-z]/i.test(v)) return 'Host';
  return null;
}

/* The value as IM2 keeps it: refanged, and lower case where case means nothing. */
export function normalize(type: IocType, raw: string): string {
  const v = refang(raw);
  if (type === 'Domain') return v.toLowerCase().replace(/\.$/, '');
  if (type === 'Hash' || type === 'Email' || (type === 'IP' && v.includes(':'))) return v.toLowerCase();
  if (type === 'Host') return v.toUpperCase();
  return v;
}

/* Why a value is not a valid one of its type, or null when it is. */
export function problem(type: IocType, raw: string): string | null {
  const v = normalize(type, raw);
  if (!v) return 'Enter a value.';
  if (/\s/.test(v) && type !== 'URL') return 'A value has no spaces.';
  switch (type) {
    case 'IP':
      return isIp(v) ? null : v.includes(':') ? 'Not a valid IPv6 address.' : 'Not a valid IPv4 address. Use four numbers 0 to 255, e.g. 203.0.113.7.';
    case 'Domain':
      return isUrl(v) ? 'This is a URL. Choose URL, or enter only the domain.' : DOMAIN.test(v) ? null : 'Not a valid domain, e.g. cdn-sync.example.net.';
    case 'URL':
      return isUrl(v) ? null : 'Not a valid URL. It starts with http://, https:// or ftp://.';
    case 'Hash':
      return !HEX.test(v) ? 'A hash has only 0-9 and a-f.' : hashKind(v) ? null : `${v.length} characters. MD5 has 32, SHA-1 40, SHA-256 64.`;
    case 'Email':
      return EMAIL.test(v) ? null : 'Not a valid email address.';
    case 'Host':
      return HOST.test(v) ? null : 'A hostname has only letters, digits, - and _, up to 63 characters.';
  }
}

/* Addresses inside a customer's own network, and its machine names, are customer data: they never leave IM2. */
export function isInternal(type: IocType, v: string): boolean {
  if (type === 'Host') return true;
  if (type !== 'IP') return false;
  if (v.includes(':')) return /^(fc|fd|fe80|::1$)/i.test(v);
  const [a, b] = v.split('.').map(Number);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/* One value per Site. An IoC kept for every Site already covers each Site. */
export function duplicateOf(iocs: Ioc[], type: IocType, value: string, customerId: string | null): Ioc | undefined {
  return iocs.find((i) => i.type === type && i.value === value && (i.customerId === null || i.customerId === customerId));
}

/* ---------- Files ---------- */

export interface FileRow {
  line: number;
  type: string;
  value: string;
  site: string;
  note: string;
}

/* One value a line. A # starts a comment, on its own line or after the value; the text after it becomes the note. */
export function parseTxt(text: string): FileRow[] {
  return text
    .split(/\r?\n/)
    .map((raw, i) => ({ line: i + 1, raw: raw.replace(/^﻿/, '') }))
    .filter((x) => x.raw.trim() && !x.raw.trim().startsWith('#'))
    .map((x) => {
      const hash = x.raw.indexOf(' #');
      const value = (hash >= 0 ? x.raw.slice(0, hash) : x.raw).trim();
      return { line: x.line, type: '', value, site: '', note: hash >= 0 ? x.raw.slice(hash + 2).trim() : '' };
    });
}

function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export const CSV_COLUMNS = ['type', 'value', 'site', 'note'] as const;

/* A header row names the columns, in any order; only value is required. Without a header the order is CSV_COLUMNS. */
export function parseCsv(text: string): { rows: FileRow[]; error: string | null } {
  const all = splitCsv(text.replace(/^﻿/, '')).map((r, i) => ({ line: i + 1, cells: r.map((c) => c.trim()) }));
  const lines = all.filter((r) => r.cells.some(Boolean) && !r.cells[0].startsWith('#'));
  if (!lines.length) return { rows: [], error: null };
  const head = lines[0].cells.map((c) => c.toLowerCase());
  const hasHead = head.includes('value');
  if (!hasHead && head.some((c) => (CSV_COLUMNS as readonly string[]).includes(c))) return { rows: [], error: 'The header row has no "value" column. Columns: type, value, site, note.' };
  const at = (name: string) => (hasHead ? head.indexOf(name) : CSV_COLUMNS.indexOf(name as (typeof CSV_COLUMNS)[number]));
  const pick = (cells: string[], name: string) => {
    const i = at(name);
    return i >= 0 ? (cells[i] ?? '') : '';
  };
  const body = hasHead ? lines.slice(1) : lines;
  return { rows: body.map((r) => ({ line: r.line, type: pick(r.cells, 'type'), value: pick(r.cells, 'value'), site: pick(r.cells, 'site'), note: pick(r.cells, 'note') })), error: null };
}

export function parseType(text: string): IocType | null {
  const t = text.trim().toLowerCase().replace(/[\s_-]/g, '');
  if (!t) return null;
  const alias: Record<string, IocType> = {
    ip: 'IP', ipv4: 'IP', ipv6: 'IP', ipaddress: 'IP',
    domain: 'Domain', fqdn: 'Domain',
    url: 'URL', uri: 'URL', link: 'URL',
    hash: 'Hash', md5: 'Hash', sha1: 'Hash', sha256: 'Hash', filehash: 'Hash',
    email: 'Email', mail: 'Email', emailaddress: 'Email',
    host: 'Host', hostname: 'Host',
  };
  return alias[t] ?? null;
}

export const SAMPLE_TXT = [
  '# IM2 IoC import sample: one value per line.',
  '# The type is detected from the value. Lines that start with # are skipped.',
  '# Text after " #" becomes the note.',
  '203.0.113.48 # C2 seen by Cyware',
  '2001:db8:77::15',
  'login-verify.example.org',
  'hxxps://login-verify.example[.]org/o365/index.php # defanged values are fine',
  '44d88612fea8a8f36de82e1278abb02f',
  'payroll@hr-notice.example.com',
  '',
].join('\n');

export const SAMPLE_CSV = [
  'type,value,site,note',
  'IP,198.51.100.88,,Exfiltration endpoint',
  'IP,203.0.113.150,TLT,Brute force source',
  'Domain,update.example-cdn.org,,Fake update server',
  'URL,https://update.example-cdn.org/agent.ps1,,',
  'Hash,3395856ce81f2b7382dee72602f798b642f14140,,SHA-1 of agent.ps1',
  'Email,"it-support@helpdesk-th.example.com",TLT,"Phishing sender, asks for passwords"',
  '',
].join('\n');

export function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob(['﻿' + text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/* ---------- Where a value was seen ---------- */

export type MatchKind = 'violation' | 'incident' | 'search';
export const MATCH_LABEL: Record<MatchKind, string> = { violation: 'Violation', incident: 'Incident field', search: 'Log search' };

export interface Match {
  key: string;
  kind: MatchKind;
  at: number;
  customerId: string;
  source: string;
  event: string;
  action: 'allowed' | 'blocked' | null;
  incidentId: string | null;
}

const same = (a: string | null | undefined, v: string) => !!a && a.toLowerCase() === v;

/* Every event IM2 holds with this value: Violations from the SIEMs, fields on incidents, and the SIEM log search
   recorded on the IoC. Newest first. */
export function findMatches(value: string, records: Ioc[], incidents: Incident[], violations: Violation[]): Match[] {
  const v = value.toLowerCase();
  const out: Match[] = [];
  for (const x of violations) {
    const field = same(x.sourceIp, v) ? 'source' : same(x.destination, v) ? 'destination' : Object.values(x.raw).some((r) => same(r, v)) ? 'log' : null;
    if (!field) continue;
    out.push({ key: `v-${x.id}`, kind: 'violation', at: x.at, customerId: x.customerId, source: x.source, event: `${x.threat} · ${x.policy}${field === 'log' ? ' · in the raw log' : ` · ${field} address`}`, action: x.deviceAction, incidentId: x.caseId });
  }
  for (const inc of incidents) {
    const item = inc.groups.flatMap((g) => g.items).find((f) => same(f.value, v));
    if (!item) continue;
    out.push({ key: `i-${inc.id}`, kind: 'incident', at: inc.detectedAt, customerId: inc.customerId, source: inc.logSource, event: `${item.label} on ${inc.title}`, action: null, incidentId: inc.id });
  }
  records.forEach((r) =>
    (r.sightings ?? []).forEach((s, i) => out.push({ key: `s-${r.id}-${i}`, kind: 'search', at: s.at, customerId: s.customerId, source: s.source, event: s.event, action: s.action, incidentId: s.incidentId })),
  );
  return out.sort((a, b) => b.at - a.at);
}

/* ---------- External threat intelligence (mock) ---------- */

export type OsintSource = 'VirusTotal' | 'AbuseIPDB' | 'AlienVault OTX';

/* The sources the SOC is allowed to send values to, and the types each one answers for. */
export const OSINT: { id: OsintSource; types: IocType[]; link: (type: IocType, v: string) => string }[] = [
  {
    id: 'VirusTotal',
    types: ['IP', 'Domain', 'URL', 'Hash'],
    link: (t, v) => `https://www.virustotal.com/gui/${t === 'IP' ? 'ip-address' : t === 'Domain' ? 'domain' : t === 'URL' ? 'search' : 'file'}/${encodeURIComponent(v)}`,
  },
  { id: 'AbuseIPDB', types: ['IP'], link: (_, v) => `https://www.abuseipdb.com/check/${encodeURIComponent(v)}` },
  {
    id: 'AlienVault OTX',
    types: ['IP', 'Domain', 'URL', 'Hash', 'Email'],
    link: (t, v) => `https://otx.alienvault.com/indicator/${t === 'IP' ? 'ip' : t === 'Hash' ? 'file' : t === 'URL' ? 'url' : t === 'Email' ? 'email' : 'domain'}/${encodeURIComponent(v)}`,
  },
];

export type Verdict = 'malicious' | 'suspicious' | 'harmless';

export interface OsintResult {
  source: OsintSource;
  state: 'found' | 'none' | 'error';
  verdict?: Verdict;
  score?: string;
  detail?: string;
  firstSeen?: number;
  lastSeen?: number;
  error?: string;
  fetchedAt: number;
}

function seed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/* Values the feeds know although no Site has seen them, so a lookup can show "external only". */
const KNOWN_OUTSIDE = new Set(['192.0.2.66', 'login-verify.example.org', '44d88612fea8a8f36de82e1278abb02f']);
/* The first try at this one times out at AbuseIPDB, to show a source that can't be reached. Retry works. */
export const FLAKY_VALUE = '198.51.100.30';

const DAY = 86_400_000;

/* Stands in for the server-side call. The prototype has no network; results follow from the value, so a demo repeats. */
export function fetchOsint(source: OsintSource, value: string, known: boolean, attempt: number): Promise<OsintResult> {
  const h = seed(`${source}:${value}`);
  const delay = 500 + (h % 900);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      const fetchedAt = Date.now();
      if (value === FLAKY_VALUE && source === 'AbuseIPDB' && attempt === 0) {
        resolve({ source, state: 'error', error: 'No answer in 10 s. AbuseIPDB may be down or rate-limiting the SOC key.', fetchedAt });
        return;
      }
      if (!known && !KNOWN_OUTSIDE.has(value)) {
        resolve({ source, state: 'none', fetchedAt });
        return;
      }
      /* One source in four has never seen a value the others know, as happens with real feeds. */
      if (h % 4 === 0) {
        resolve({ source, state: 'none', fetchedAt });
        return;
      }
      const firstSeen = fetchedAt - (20 + (h % 300)) * DAY;
      const lastSeen = fetchedAt - (h % 9) * DAY - (h % 23) * 3_600_000;
      const hot = h % 5 !== 1;
      if (source === 'VirusTotal') {
        const hits = hot ? 9 + (h % 40) : 1 + (h % 3);
        resolve({ source, state: 'found', verdict: hot ? 'malicious' : 'suspicious', score: `${hits} / 94 engines`, detail: hot ? 'Flagged as C2 or malware by several engines' : 'A few engines flag it', firstSeen, lastSeen, fetchedAt });
      } else if (source === 'AbuseIPDB') {
        const conf = hot ? 60 + (h % 40) : 8 + (h % 20);
        resolve({ source, state: 'found', verdict: conf >= 50 ? 'malicious' : 'suspicious', score: `Confidence ${conf}%`, detail: `${12 + (h % 400)} reports · ${['Hacking', 'Brute force', 'Port scan', 'Web attack'][h % 4]}`, firstSeen, lastSeen, fetchedAt });
      } else {
        const pulses = 1 + (h % 18);
        resolve({ source, state: 'found', verdict: hot ? 'malicious' : 'suspicious', score: `${pulses} ${pulses === 1 ? 'pulse' : 'pulses'}`, detail: ['Cobalt Strike infrastructure', 'Phishing kit hosting', 'Mirai-like scanning', 'AgentTesla loader'][h % 4], firstSeen, lastSeen, fetchedAt });
      }
    }, delay);
  });
}
