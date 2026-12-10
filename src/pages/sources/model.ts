import { DAY, HOUR, SOURCE_CATEGORY_LABEL, SOURCE_STATUS_LABEL, dayStartOf, daySummary, epsHistory, eventsAt, lastFullDay, lastSeenOf, sourceStatus, type SourceStatus } from '../../sources';
import { plural } from '../../lib';
import type { Tone } from '../../ui';
import type { Customer, LogSource, SourceCategory, UnmappedGroup } from '../../types';

/* Log Source reads two ways: a queue of what waits on the shift, and one customer's logging at a time. Everything here
   is derived from the store's own functions, so a number on this page cannot drift from the sidebar or another page. */

export type Tab = 'todo' | 'customers' | 'groups';
export type Win = 'live' | 'day';
export type State = { status: SourceStatus; text: string };
export type Dismissed = UnmappedGroup & { by: string; at: number; note: string };

export const STATUS_TONE: Record<SourceStatus, Tone> = { silent: 'red', never: 'amber', gaps: 'amber', ok: 'green', off: 'gray' };
/* Worst first, everywhere a list is ordered: what stopped, what never started, what dropped out, then the calm ones. */
export const STATUS_RANK: Record<SourceStatus, number> = { silent: 0, never: 1, gaps: 2, ok: 3, off: 4 };

/* ---------- The queue ---------- */

/* The bands of Needs attention, top to bottom. Only the counted ones add up to sourcesToHandle, the sidebar's number; the
   last two stay in sight so the shift can follow up and see why a group was let go. */
export type Band = 'silent' | 'never' | 'group' | 'told' | 'dismissed';
export const BAND: Record<Band, { label: string; tone?: string; counted: boolean }> = {
  silent: { label: 'Offline, customer not told', tone: 'band-bad', counted: true },
  never: { label: 'Never received, customer not told', tone: 'band-warn', counted: true },
  group: { label: 'Unbound resource groups', tone: 'band-warn', counted: true },
  told: { label: 'Customer told, waiting for logs', counted: false },
  dismissed: { label: 'Ruled not a customer group', counted: false },
};

export type Row =
  | { kind: 'source'; key: string; band: Band; s: LogSource; st: State }
  | { kind: 'group'; key: string; band: Band; g: UnmappedGroup }
  | { kind: 'dismissed'; key: string; band: Band; g: Dismissed };

export const srcKey = (id: string) => `src:${id}`;
export const grpKey = (rg: string) => `grp:${rg}`;
export const disKey = (rg: string) => `dis:${rg}`;

export function queueRows(sources: LogSource[], groups: UnmappedGroup[], dismissed: Dismissed[], silenceH: number, now: number): Row[] {
  const stuck = sources.map((s) => ({ s, st: sourceStatus(s, silenceH, now) })).filter(({ st }) => st.status === 'silent' || st.status === 'never');
  /* The longest blind spot first. */
  const quiet = (s: LogSource) => now - (lastSeenOf(s, now) ?? s.addedAt);
  const band = (b: Band): Row[] =>
    stuck
      .filter(({ s, st }) => (b === 'told' ? Boolean(s.notice) : !s.notice && st.status === b))
      .sort((a, z) => quiet(z.s) - quiet(a.s))
      .map(({ s, st }) => ({ kind: 'source', key: srcKey(s.id), band: b, s, st }));
  return [
    ...band('silent'),
    ...band('never'),
    ...groups.map((g): Row => ({ kind: 'group', key: grpKey(g.resourceGroup), band: 'group', g })),
    ...band('told'),
    ...dismissed.map((g): Row => ({ kind: 'dismissed', key: disKey(g.resourceGroup), band: 'dismissed', g })),
  ];
}

export function matches(row: Row, q: string, customerOf: (id: string) => Customer) {
  if (!q) return true;
  const hay =
    row.kind === 'source'
      ? [row.s.host, row.s.ip ?? '', row.s.resourceGroup, row.s.product, row.s.platform, SOURCE_CATEGORY_LABEL[row.s.category], customerOf(row.s.customerId).name]
      : [row.g.resourceGroup, row.g.tenant, ...row.g.hosts, row.g.customerId ? customerOf(row.g.customerId).name : ''];
  return hay.join(' ').toLowerCase().includes(q);
}

export function matchSource(s: LogSource, q: string) {
  if (!q) return true;
  return [s.host, s.ip ?? '', s.resourceGroup, s.product, s.platform, SOURCE_CATEGORY_LABEL[s.category]].some((v) => v.toLowerCase().includes(q));
}

/* ---------- Customers ---------- */

export interface CustomerRow {
  customer: Customer;
  sources: LogSource[];
  watched: number;
  sending: number;
  worst: SourceStatus | null;
  health: string;
  waiting: number;
  avgEps: number;
  base: number;
}

export function customerRows(customers: Customer[], sources: LogSource[], silenceH: number, now: number): CustomerRow[] {
  const rows = customers.map((customer) => {
    const mine = sources.filter((s) => s.customerId === customer.id);
    const states = mine.map((s) => sourceStatus(s, silenceH, now).status);
    const worst = states.length ? states.reduce((best, st) => (STATUS_RANK[st] < STATUS_RANK[best] ? st : best), 'off' as SourceStatus) : null;
    const count = worst ? states.filter((st) => st === worst).length : 0;
    const health = !worst ? 'No sources yet' : worst === 'ok' ? 'All OK' : worst === 'off' ? 'None monitored' : `${SOURCE_STATUS_LABEL[worst]} ${count}`;
    const history = epsHistory(mine, 30, now);
    return {
      customer,
      sources: mine,
      watched: states.filter((st) => st !== 'off').length,
      sending: states.filter((st) => st === 'ok' || st === 'gaps').length,
      worst,
      health,
      waiting: mine.filter((s, i) => (states[i] === 'silent' || states[i] === 'never') && !s.notice).length,
      avgEps: daySummary(mine, lastFullDay(now), now).avgEps,
      base: history.reduce((a, b) => a + b.avgEps, 0) / Math.max(1, history.length),
    };
  });
  return rows.sort((a, z) => z.waiting - a.waiting || STATUS_RANK[a.worst ?? 'off'] - STATUS_RANK[z.worst ?? 'off'] || z.avgEps - a.avgEps);
}

/* The sources a past day can be held to: watched, and already in the list before that day ended. A collector added
   this afternoon did not fail to send yesterday. */
export const watchedOn = (sources: LogSource[], dayStart: number) => sources.filter((s) => s.watch && s.addedAt < dayStart + DAY);

/* Yesterday against the 30-day average, in words. Colour is reserved for status, so this line stays plain text. */
export function epsCompare(avg: number, base: number): string {
  if (base <= 0) return 'No 30-day average yet';
  const pct = Math.round(((avg - base) / base) * 100);
  if (Math.abs(pct) < 3) return 'At the 30-day average';
  return `${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} the 30-day average`;
}

export function dayLabel(dayStart: number, now: number): string {
  const today = dayStartOf(now);
  if (dayStart === today) return 'Today (not finished)';
  if (dayStart === today - DAY) return 'Yesterday';
  return `${plural(Math.round((today - dayStart) / DAY), 'day')} ago`;
}

/* ---------- The hour map: one row per source, 24 hourly cells ---------- */

/* Why an hour is empty, which is the whole point of the map: nothing yet, it stopped, it dropped out, or it is still
   to come. A zero that means nothing is wrong (a nightly batch, an unwatched source) stays 'none'. */
export type Mark = 'none' | 'unknown' | 'stopped' | 'gap' | 'future';

export interface HeatRow {
  s: LogSource;
  status: SourceStatus;
  text: string;
  hours: number[];
  marks: Mark[];
  max: number;
  total: number;
  got: number;
  of: number;
}

export function heatRow(s: LogSource, from: number, silenceH: number, now: number): HeatRow {
  const { status, text } = sourceStatus(s, silenceH, now);
  const stopped = s.stoppedAt === null ? null : hourFloor(s.stoppedAt);
  const hours: number[] = [];
  const marks: Mark[] = [];
  for (let i = 0; i < 24; i++) {
    const at = from + i * HOUR;
    const events = eventsAt(s, at, now);
    hours.push(events);
    const running = at <= now && now < at + HOUR;
    if (at > now) marks.push('future');
    else if (s.firstSeenAt === null || at + HOUR <= s.firstSeenAt) marks.push('unknown');
    else if (events > 0 || running || s.batchHour !== null || !s.watch) marks.push('none');
    else if (stopped !== null && at >= stopped) marks.push('stopped');
    else marks.push('gap');
  }
  const known = marks.filter((m) => m !== 'unknown' && m !== 'future').length;
  return { s, status, text, hours, marks, max: Math.max(1, ...hours), total: hours.reduce((a, b) => a + b, 0), got: hours.filter((n) => n > 0).length, of: known };
}

export const heatRows = (sources: LogSource[], from: number, silenceH: number, now: number) =>
  sources.map((s) => heatRow(s, from, silenceH, now)).sort((a, z) => STATUS_RANK[a.status] - STATUS_RANK[z.status] || a.s.host.localeCompare(z.s.host));

/* The window the map draws: the last 24 clock hours, or the chosen Securonix day from 07:00. */
export const liveFrom = (now: number) => hourFloor(now) - 23 * HOUR;

/* ---------- Numbers ---------- */

export const num = (n: number) => Math.round(n).toLocaleString('en-US');
/* Big event counts get a short form, with the full number beside it wherever there is room. */
export function shortNum(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}K`;
  return num(n);
}
export const fmtEps = (v: number) => (v >= 100 ? num(v) : v.toFixed(1));
export const fmtGb = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
export const hourFloor = (t: number) => Math.floor(t / HOUR) * HOUR;
export const hourLabel = (t: number) => `${String(new Date(t).getHours()).padStart(2, '0')}:00`;
export const agoText = (age: string) => (age === '0 min' ? 'just now' : `${age} ago`);

/* ---------- The register ---------- */

export const KNOWN_PRODUCTS = ['Palo Alto', 'FortiGate', 'Microsoft Defender', 'Windows Security', 'Proofpoint', 'Microsoft 365', 'POS Gateway', 'HIS', 'Trend Micro'];
export const CATEGORIES = Object.keys(SOURCE_CATEGORY_LABEL) as SourceCategory[];
export const MAX_H = 720;

/* The same customer with the same host is the same source: the old import made twins. */
export const hostKey = (customerId: string, host: string) => `${customerId}|${host.trim().toLowerCase()}`;

export function ipProblem(ip: string) {
  const v = ip.trim();
  if (!v) return null;
  if (v.includes(':')) return /^[0-9a-f:]+$/i.test(v) ? null : 'Not a valid IPv6 address';
  const parts = v.split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255) ? null : 'Not a valid IP address, e.g. 10.20.1.11';
}

export function thresholdProblem(text: string) {
  const v = text.trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= MAX_H ? null : `Enter whole hours from 1 to ${MAX_H}`;
}

/* A pasted category may be the label (Firewall) or the key (firewall). */
export function parseCategory(text: string): SourceCategory | null {
  const v = text.trim().toLowerCase();
  return CATEGORIES.find((c) => c === v || SOURCE_CATEGORY_LABEL[c].toLowerCase() === v) ?? null;
}

/* A brand-new source: nothing has arrived yet, so it reads as Never received until logs come. */
export function blankSource(id: string, by: string, now: number): LogSource {
  return {
    id,
    customerId: '',
    resourceGroup: '',
    host: '',
    ip: null,
    platform: '',
    category: 'server',
    product: '',
    watch: true,
    watchNote: null,
    thresholdH: null,
    eps: 0,
    bytesPerEvent: 1000,
    batchHour: null,
    holes: [],
    firstSeenAt: null,
    stoppedAt: null,
    notice: null,
    addedAt: now,
    addedBy: by,
    editedAt: now,
    editedBy: by,
  };
}
