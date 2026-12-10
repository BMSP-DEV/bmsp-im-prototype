import { fmtAge, fmtTime } from './lib';
import type { LogSource, SourceCategory, UnmappedGroup } from './types';

/* Log sources: what each customer sends to the SIEM, and whether it still does. One list replaces the old Log Sources
   register (typed-in Online/Offline), the CAAT-only device monitor and the AVG EPS page. Volumes are not stored: every
   hour of every source is drawn from the same function, so the last 24 hours, a past day and the per-source split
   always add up. */

const NOW = Date.now();
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const SOURCE_CATEGORY_LABEL: Record<SourceCategory, string> = {
  firewall: 'Firewall',
  edr: 'EDR',
  server: 'Server',
  identity: 'Identity',
  email: 'Email',
  cloud: 'Cloud',
  network: 'Network',
  app: 'Application',
  ot: 'OT',
};

/* A source with no log for this many hours has stopped, unless it has its own threshold (old CAAT fallback: 2). */
export const DEFAULT_SILENCE_H = 2;

export type SourceStatus = 'silent' | 'never' | 'gaps' | 'ok' | 'off';
export const SOURCE_STATUS_LABEL: Record<SourceStatus, string> = {
  silent: 'Offline',
  never: 'Never received',
  gaps: 'Gaps',
  ok: 'OK',
  off: 'Not monitored',
};

export const thresholdOf = (s: LogSource, defaultH: number) => s.thresholdH ?? defaultH;

/* ---------- Volumes ---------- */

function hashOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/* The same 0..1 for the same source and hour, every load. */
function noise(id: string, hourIndex: number) {
  let t = (hashOf(id) ^ Math.imul(hourIndex, 2654435761)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* Office hours are busier; OT and batch-free application feeds run flat. */
const curve = (s: LogSource, clock: number) => (s.category === 'ot' || s.category === 'app' ? 1 : clock >= 8 && clock < 20 ? 1.3 : 0.6);

/* Day to day: office traffic drops at weekends (by the Securonix day), and every source drifts a little. */
function dayFactor(s: LogSource, hourStart: number) {
  const day = Math.floor(hourStart / DAY);
  const weekday = new Date(day * DAY).getUTCDay();
  const office = s.category !== 'ot' && s.category !== 'app' && s.batchHour === null;
  return (office && (weekday === 0 || weekday === 6) ? 0.7 : 1) * (0.9 + noise(`${s.id}:day`, day) * 0.2);
}

/* The part of [from, to) the source was sending: after it was first seen, before it stopped, outside its holes. */
function sendingPart(s: LogSource, from: number, to: number) {
  if (s.firstSeenAt === null) return 0;
  const start = Math.max(from, s.firstSeenAt);
  const end = Math.min(to, s.stoppedAt ?? Infinity);
  if (end <= start) return 0;
  let ms = end - start;
  for (const [a, b] of s.holes) ms -= Math.max(0, Math.min(end, b) - Math.max(start, a));
  return Math.max(0, ms) / (to - from);
}

/* Events in the clock hour starting at `hourStart`; the hour in progress counts only up to `now`. */
export function eventsAt(s: LogSource, hourStart: number, now = NOW) {
  const to = Math.min(hourStart + HOUR, now);
  if (to <= hourStart) return 0;
  const clock = new Date(hourStart).getHours();
  const r = noise(s.id, Math.floor(hourStart / HOUR));
  if (s.batchHour !== null) return clock === s.batchHour ? Math.round(s.eps * 3600 * (0.85 + r * 0.3) * sendingPart(s, hourStart, to)) : 0;
  return Math.round(s.eps * 3600 * curve(s, clock) * dayFactor(s, hourStart) * (0.8 + r * 0.4) * sendingPart(s, hourStart, hourStart + HOUR) * ((to - hourStart) / HOUR));
}

/* The last 24 clock hours, oldest first; the last one is the hour in progress. */
export function last24(s: LogSource, now = NOW) {
  const top = Math.floor(now / HOUR) * HOUR;
  return Array.from({ length: 24 }, (_, i) => eventsAt(s, top - (23 - i) * HOUR, now));
}

/* When the newest log arrived. A live source is "now"; a nightly batch is its last run. */
export function lastSeenOf(s: LogSource, now = NOW): number | null {
  if (s.firstSeenAt === null) return null;
  if (s.stoppedAt !== null) return s.stoppedAt;
  if (s.batchHour === null) return now;
  const today = new Date(now);
  today.setHours(s.batchHour, 47, 0, 0);
  const at = today.getTime() <= now ? today.getTime() : today.getTime() - DAY;
  return at >= s.firstSeenAt ? at : null;
}

/* The longest stretch of the last 24 hours with no log, in whole hours, once the source was first seen.
   The hour in progress does not count: it may still fill. */
export function longestQuiet(s: LogSource, now = NOW) {
  const top = Math.floor(now / HOUR) * HOUR;
  let best = { hours: 0, from: 0 };
  let run = 0;
  for (let i = 23; i >= 1; i--) {
    const at = top - i * HOUR;
    const seen = s.firstSeenAt !== null && at + HOUR > s.firstSeenAt;
    if (seen && eventsAt(s, at, now) === 0) {
      run++;
      if (run > best.hours) best = { hours: run, from: at - (run - 1) * HOUR };
    } else run = 0;
  }
  return best;
}

/* Hours of the last 24 (since first seen) that had at least one log: the old "x/24 h". */
export function hoursWithLogs(s: LogSource, now = NOW) {
  const hours = last24(s, now);
  const top = Math.floor(now / HOUR) * HOUR;
  const of = hours.filter((_, i) => s.firstSeenAt !== null && top - (23 - i) * HOUR + HOUR > s.firstSeenAt).length;
  return { got: hours.filter((n) => n > 0).length, of };
}

/* Health comes from when logs last arrived, never from a typed status:
   - silent: no log for longer than its threshold;
   - never: listed, but nothing has arrived yet;
   - gaps: sending now, but went quiet for longer than its threshold in the last 24 hours;
   - off: kept in the list and not watched. */
export function sourceStatus(s: LogSource, defaultH: number, now = NOW): { status: SourceStatus; text: string } {
  const th = thresholdOf(s, defaultH);
  if (!s.watch) return { status: 'off', text: s.watchNote ?? 'Not monitored' };
  const seen = lastSeenOf(s, now);
  if (seen === null) return { status: 'never', text: `No logs since it was added ${fmtAge(now - s.addedAt)} ago` };
  if (now - seen > th * HOUR) return { status: 'silent', text: `No logs for ${fmtAge(now - seen)} · offline after ${th} h` };
  const quiet = longestQuiet(s, now);
  if (quiet.hours > th) return { status: 'gaps', text: `Quiet for ${quiet.hours} h, ${fmtTime(quiet.from)}–${fmtTime(quiet.from + quiet.hours * HOUR)}, then resumed` };
  return { status: 'ok', text: s.batchHour !== null ? `Sends daily at ${String(s.batchHour).padStart(2, '0')}:00 · last ${fmtTime(seen)}` : 'Sending continuously' };
}

/* What waits on a person in the SOC: sources that stopped or never started, unless the customer was already told,
   and every resource group nobody has bound. The sidebar and the page's first view both count this. */
export function sourcesToHandle(sources: LogSource[], groups: UnmappedGroup[], defaultH: number, now = Date.now()) {
  const stuck = sources.filter((s) => {
    const { status } = sourceStatus(s, defaultH, now);
    return (status === 'silent' || status === 'never') && !s.notice;
  });
  return stuck.length + groups.length;
}

/* ---------- Securonix days ---------- */

/* Securonix counts a day in UTC: 07:00 to 06:59 the next morning, Thai time. */
export const dayStartOf = (t: number) => Math.floor(t / DAY) * DAY;
/* The newest whole day. Today is not finished until 07:00 tomorrow. */
export const lastFullDay = (now = Date.now()) => dayStartOf(now) - DAY;

/* One customer's day: events per hour from 07:00, and the split by source. */
export function daySummary(sources: LogSource[], dayStart: number, now = NOW) {
  const hours = Array.from({ length: 24 }, (_, i) => sources.reduce((sum, s) => sum + eventsAt(s, dayStart + i * HOUR, now), 0));
  const events = hours.reduce((a, b) => a + b, 0);
  const peak = hours.reduce((best, n, i) => (n > hours[best] ? i : best), 0);
  const bySource = sources.map((s) => {
    const own = Array.from({ length: 24 }, (_, i) => eventsAt(s, dayStart + i * HOUR, now));
    const total = own.reduce((a, b) => a + b, 0);
    return { id: s.id, hours: own, events: total, gb: (total * s.bytesPerEvent) / 1024 ** 3 };
  });
  return {
    dayStart,
    hours,
    events,
    avgEps: events / 86_400,
    peakEps: hours[peak] / 3600,
    peakAt: dayStart + peak * HOUR,
    gb: bySource.reduce((a, b) => a + b.gb, 0),
    bySource,
  };
}

/* The last `days` whole days, oldest first, for the 30-day bars. */
export function epsHistory(sources: LogSource[], days = 30, now = NOW) {
  const end = lastFullDay(now);
  return Array.from({ length: days }, (_, i) => {
    const d = daySummary(sources, end - (days - 1 - i) * DAY, now);
    return { dayStart: d.dayStart, events: d.events, avgEps: d.avgEps, peakEps: d.peakEps, gb: d.gb };
  });
}

/* ---------- Seed ---------- */

const ago = (min: number) => NOW - min * MIN;
const daysAgo = (d: number) => NOW - d * DAY;

type Row = [
  customerId: string,
  resourceGroup: string,
  host: string,
  ip: string | null,
  platform: string,
  category: SourceCategory,
  product: string,
  eps: number,
  more?: Partial<LogSource>,
];

const ROWS: Row[] = [
  /* ศรีนคร โลจิสติกส์: the second domain controller dropped out for a few hours this morning and came back. */
  ['snk', 'SNK-WinSec', 'snk-dc-01', '10.20.1.11', 'Windows Server 2022', 'identity', 'Windows Security', 420],
  ['snk', 'SNK-WinSec', 'snk-dc-02', '10.20.1.12', 'Windows Server 2022', 'identity', 'Windows Security', 380, { holes: [[ago(15 * 60 + 10), ago(10 * 60 + 40)]] }],
  ['snk', 'SNK-WinSec', 'snk-fs-01', '10.20.2.21', 'Windows Server 2019', 'server', 'Windows Security', 160],
  ['snk', 'SNK-EDR', 'snk-defender', null, 'Microsoft Defender for Endpoint', 'edr', 'Microsoft Defender', 520],
  ['snk', 'SNK-Proofpoint', 'snk-proofpoint-tap', null, 'Proofpoint TAP', 'email', 'Proofpoint', 90],

  /* ภูผา พลังงาน: the plant firewall is down and the customer knows; the old EDR server was retired. */
  ['ppe', 'PPE-FortiGate', 'ppe-fgt-hq-01', '10.40.0.1', 'FortiOS 7.4', 'firewall', 'FortiGate', 1100],
  ['ppe', 'PPE-FortiGate', 'ppe-fgt-hq-02', '10.40.0.2', 'FortiOS 7.4', 'firewall', 'FortiGate', 650],
  [
    'ppe',
    'PPE-FortiGate',
    'ppe-fgt-plant-01',
    '10.41.0.1',
    'FortiOS 7.2',
    'firewall',
    'FortiGate',
    380,
    { stoppedAt: ago(30 * 60 + 12), notice: { by: 'อรทัย ม.', at: ago(29 * 60 + 5), note: 'โทรแจ้งฝ่าย IT ของลูกค้าแล้ว กำลังตรวจสาย fiber ที่โรงไฟฟ้า' } },
  ],
  ['ppe', 'PPE-EDR', 'ppe-defender', null, 'Microsoft Defender for Endpoint', 'edr', 'Microsoft Defender', 300],
  ['ppe', 'PPE-EDR', 'ppe-apex-01', '10.40.5.30', 'Trend Micro Apex One', 'edr', 'Trend Micro', 140, { watch: false, watchNote: 'ปลดระวางแล้ว ลูกค้าย้ายไปใช้ Defender ทั้งหมดเมื่อ 28 พ.ย.', stoppedAt: daysAgo(11) }],

  /* ทะเลใต้ รีเทล: POS logs moved to a new collector last night. The old two stopped; the new group was bound by hand. */
  ['tlt', 'TLT-PaloAlto', 'tlt-pa-hq-01', '10.60.0.1', 'PAN-OS 11.1', 'firewall', 'Palo Alto', 1500],
  ['tlt', 'TLT-PaloAlto', 'tlt-pa-dc-01', '10.60.8.1', 'PAN-OS 11.1', 'firewall', 'Palo Alto', 700],
  ['tlt', 'TLT-POS', 'tlt-pos-collector-01', '10.61.0.20', 'Ubuntu 22.04', 'app', 'POS Gateway', 600, { stoppedAt: ago(10 * 60 + 4) }],
  ['tlt', 'TLT-POS', 'tlt-pos-collector-02', '10.61.0.21', 'Ubuntu 22.04', 'app', 'POS Gateway', 540, { stoppedAt: ago(10 * 60 + 2) }],
  ['tlt', 'TLT-POS-NEW', 'tlt-pos-agg-01', '10.62.0.10', 'Ubuntu 24.04', 'app', 'POS Gateway', 1150, { firstSeenAt: ago(11 * 60 + 30), addedAt: ago(9 * 60 + 20), addedBy: 'นิดา ส.' }],
  ['tlt', 'TLT-Proofpoint', 'tlt-proofpoint-tap', null, 'Proofpoint TAP', 'email', 'Proofpoint', 80],

  /* วารี ประกันภัย: a second domain controller was added yesterday; the customer has not pointed it at the SIEM yet. */
  ['wri', 'WRI-AD', 'wri-dc-01', '10.80.1.10', 'Windows Server 2019', 'identity', 'Windows Security', 380],
  ['wri', 'WRI-AD', 'wri-dc-02', '10.80.1.11', 'Windows Server 2022', 'identity', 'Windows Security', 300, { firstSeenAt: null, addedAt: ago(26 * 60 + 40), addedBy: 'ธนวัฒน์ ร.' }],
  ['wri', 'WRI-O365', 'wri-m365', null, 'Microsoft 365 Management API', 'cloud', 'Microsoft 365', 260],
  ['wri', 'WRI-VPN', 'wri-gp-01', '10.80.0.5', 'PAN-OS 10.2', 'firewall', 'Palo Alto', 420],

  /* มณีรัตน์ ฮอสปิทัล: the hospital system sends one batch a night, so it has its own threshold. */
  ['mnr', 'MNR-PaloAlto', 'mnr-pa-01', '10.90.0.1', 'PAN-OS 11.0', 'firewall', 'Palo Alto', 520],
  ['mnr', 'MNR-HIS', 'mnr-his-app-01', '10.90.20.15', 'Red Hat Enterprise Linux 8', 'app', 'HIS', 110, { batchHour: 2, thresholdH: 26 }],
  ['mnr', 'MNR-EDR', 'mnr-defender', null, 'Microsoft Defender for Endpoint', 'edr', 'Microsoft Defender', 210],
  ['mnr', 'MNR-WinSec', 'mnr-dc-01', '10.90.1.10', 'Windows Server 2016', 'identity', 'Windows Security', 150],

  /* คลังข้าว ฟู้ดส์: a branch firewall went quiet this afternoon and nobody has called the customer yet; another dropped out
     for two and a half hours and came back an hour ago. */
  ['kkf', 'KKF-FortiGate', 'kkf-fgt-hq-01', '10.100.0.1', 'FortiOS 7.2', 'firewall', 'FortiGate', 320],
  ['kkf', 'KKF-FortiGate', 'kkf-fgt-br-03', '10.103.0.1', 'FortiOS 7.0', 'firewall', 'FortiGate', 95, { stoppedAt: ago(5 * 60 + 20) }],
  ['kkf', 'KKF-FortiGate', 'kkf-fgt-br-04', '10.104.0.1', 'FortiOS 7.0', 'firewall', 'FortiGate', 90, { holes: [[ago(3 * 60 + 40), ago(60 + 10)]] }],
  ['kkf', 'KKF-EDR', 'kkf-defender', null, 'Microsoft Defender for Endpoint', 'edr', 'Microsoft Defender', 180],
];

const BYTES: Record<SourceCategory, number> = { firewall: 620, edr: 1450, server: 980, identity: 1100, email: 2300, cloud: 1700, network: 540, app: 820, ot: 360 };
const PEOPLE = ['ธนวัฒน์ ร.', 'นิดา ส.', 'อรทัย ม.'];

export const SOURCES: LogSource[] = ROWS.map(([customerId, resourceGroup, host, ip, platform, category, product, eps, more], i) => {
  const addedAt = more?.addedAt ?? daysAgo(60 + ((i * 23) % 300));
  return {
    id: `ls-${String(i + 1).padStart(2, '0')}`,
    customerId,
    resourceGroup,
    host,
    ip,
    platform,
    category,
    product,
    watch: true,
    watchNote: null,
    thresholdH: null,
    eps,
    bytesPerEvent: BYTES[category],
    batchHour: null,
    holes: [],
    firstSeenAt: addedAt - 40 * MIN,
    stoppedAt: null,
    notice: null,
    addedBy: PEOPLE[i % PEOPLE.length],
    editedAt: more?.addedAt ?? daysAgo(3 + ((i * 7) % 40)),
    editedBy: more?.addedBy ?? PEOPLE[(i + 1) % PEOPLE.length],
    ...more,
    addedAt,
  };
});

/* Groups the SIEM sends that nobody has bound. The solar farm is new at ภูผา. */
export const UNMAPPED_GROUPS: UnmappedGroup[] = [
  { resourceGroup: 'PPE-OT-SOLARFARM', tenant: 'PHUPHA ENERGY', customerId: 'ppe', firstSeenAt: ago(131), events24h: 18_420, hosts: ['sf-scada-gw-01', 'sf-historian-01'] },
  { resourceGroup: 'LAB-SYSLOG-TEST', tenant: 'SOC SHARED', customerId: null, firstSeenAt: daysAgo(3) - 95 * MIN, events24h: 2_140, hosts: ['lab-syslog-01'] },
];

let serial = SOURCES.length;
export const nextSourceId = () => `ls-${String(++serial).padStart(2, '0')}`;
