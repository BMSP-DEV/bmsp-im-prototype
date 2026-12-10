/* Flow Status: how each customer's detections reach IM2, whether that is working right now, and the alerts that
   could not finish by themselves. */

import { fmtAge, fmtTime } from './lib';
import type { FlowCause, FlowItem, IngestChannel, IngestHour } from './types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();

export const CHANNEL_SOURCE_LABEL = { cyware_webhook: 'Cyware webhook', securonix_pull: 'Securonix pull' } as const;

export const FLOW_CAUSE_LABEL: Record<FlowCause, string> = {
  'siem-error': 'Securonix returned an error',
  'ticket-collision': 'Ticket number clash',
  unmapped: 'Unbound resource group',
  'no-entity': 'No entity found',
};
/* What a person does about it. The first two clear by trying again; the other two need a decision. */
export const FLOW_CAUSE_FIX: Record<FlowCause, string> = {
  'siem-error': 'Retry once Securonix responds normally again.',
  'ticket-collision': 'Retry. The system will request a new ticket number.',
  unmapped: 'If it belongs to this customer, open an incident. If not, let it go with a reason.',
  'no-entity': 'No way to tell which incident to aggregate it into. Open it as a single incident, or let it go with a reason.',
};
export const retriable = (cause: FlowCause) => cause === 'siem-error' || cause === 'ticket-collision';

/* Waiting on a person: not dealt with yet. */
export const flowOpen = (x: FlowItem) => !x.outcome;

export type ChannelHealth = 'ok' | 'late' | 'failing' | 'off';
export const CHANNEL_HEALTH_LABEL: Record<ChannelHealth, string> = { ok: 'Healthy', late: 'Late', failing: 'Failing', off: 'Off' };

/* A run counts as late once two rounds have passed without one. */
export function channelHealth(ch: IngestChannel, now = Date.now()): { health: ChannelHealth; text: string } {
  if (!ch.enabled) return { health: 'off', text: 'Off. Not taking events or opening incidents.' };
  if (ch.error) return { health: 'failing', text: `Failing since ${fmtTime(ch.error.since)}. Events read up to ${fmtTime(ch.cursorAt)}.` };
  if (now - ch.lastRunAt > ch.everyMin * 2 * MIN) return { health: 'late', text: `No run for ${fmtAge(now - ch.lastRunAt)}. Runs every ${ch.everyMin} min.` };
  return { health: 'ok', text: `Last ran ${fmtTime(ch.lastRunAt)}. Runs every ${ch.everyMin} min.` };
}

/* Time not read yet. The next good run catches it up. */
export const channelGap = (ch: IngestChannel, now = Date.now()) => (ch.enabled ? Math.max(0, now - ch.cursorAt) : 0);

/* Time not read yet, once it is more than two rounds: a channel can run again and still owe a catch-up. */
export const channelBehind = (ch: IngestChannel, now = Date.now()) => {
  const gap = channelGap(ch, now);
  return gap > ch.everyMin * 2 * MIN ? gap : 0;
};

/* What waits on a person: channels that fail, run late or still owe a catch-up, and every open alert. The sidebar and
   the page's first tab both count this. */
export function flowToHandle(channels: IngestChannel[], items: FlowItem[], now = Date.now()) {
  const stuck = channels.filter((ch) => {
    const health = channelHealth(ch, now).health;
    return health === 'failing' || health === 'late' || channelBehind(ch, now) > 0;
  });
  return stuck.length + items.filter(flowOpen).length;
}

export const hourTotal = (h: IngestHour) => h.dropped + h.suppressed + h.unruled + h.ticketed + h.merged + h.failed;

/* ---------- Seed ---------- */

/* Small deterministic random, so the seed draws the same every load. */
function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface Shape {
  base: number;
  /* Shares of what arrives. Whatever is left after these matched an Ignore rule or repeated an event. */
  dropped: number;
  unruled: number;
  ticketed: number;
  merged: number;
  /* Hours (from the oldest) with a burst, e.g. a DDoS. */
  bursts?: number[];
}

/* 24 hours, oldest first. Nothing is read after `stopAt` (a failing or late channel), so the gap shows. */
function hours(seed: number, shape: Shape, stopAt?: number): IngestHour[] {
  const r = rand(seed);
  const top = Math.floor(NOW / HOUR) * HOUR;
  return Array.from({ length: 24 }, (_, i) => {
    const at = top - (23 - i) * HOUR;
    const clock = new Date(at).getHours();
    const day = clock >= 8 && clock < 20 ? 1.35 : 0.6;
    let received = Math.round(shape.base * day * (0.75 + r() * 0.5) * (shape.bursts?.includes(i) ? 6 : 1));
    /* Only the part of the hour that was actually read. */
    const end = Math.min(at + HOUR, NOW);
    const readUntil = stopAt === undefined ? end : Math.min(end, stopAt);
    received = Math.round((received * Math.max(0, readUntil - at)) / HOUR);
    const dropped = Math.round(received * shape.dropped);
    const unruled = Math.round(received * shape.unruled * (0.8 + r() * 0.4));
    const ticketed = Math.min(received - dropped - unruled, Math.round(received * shape.ticketed + (r() < 0.12 ? 1 : 0)));
    const merged = Math.max(0, Math.min(received - dropped - unruled - ticketed, Math.round(received * shape.merged)));
    const suppressed = Math.max(0, received - dropped - unruled - ticketed - merged);
    /* Failures are filled in from FLOW_ITEMS below, so the hours and the alerts list never disagree. */
    return { at, received, dropped, suppressed, unruled, ticketed, merged, failed: 0 };
  });
}

const ago = (min: number) => NOW - min * MIN;
const lastTick = (everyMin: number, offsetMin = 0) => Math.floor((NOW - offsetMin * MIN) / (everyMin * MIN)) * everyMin * MIN;

const MNR_DOWN = ago(48);
const TLT_STOPPED = ago(26);

export const CHANNELS: IngestChannel[] = [
  {
    id: 'ch-snk',
    customerId: 'snk',
    source: 'securonix_pull',
    name: 'ดึง violation · tenant SNK-PROD',
    enabled: true,
    everyMin: 5,
    lastRunAt: lastTick(5),
    lastOkAt: lastTick(5),
    cursorAt: lastTick(5),
    error: null,
    secretSetAt: NOW - 40 * DAY,
    secretSetBy: 'ธนวัฒน์ ร.',
    secretExpiresAt: NOW + 50 * DAY,
    hours: hours(11, { base: 170, dropped: 0.03, unruled: 0.03, ticketed: 0.0015, merged: 0.02 }),
  },
  {
    id: 'ch-ppe',
    customerId: 'ppe',
    source: 'cyware_webhook',
    name: 'PLB384 ภูผา · GET violations with aggregate',
    enabled: true,
    everyMin: 5,
    lastRunAt: lastTick(5, 1),
    lastOkAt: lastTick(5, 1),
    cursorAt: lastTick(5, 1),
    error: null,
    secretSetAt: NOW - 12 * DAY,
    secretSetBy: 'อรทัย ม.',
    secretExpiresAt: NOW + 78 * DAY,
    hours: hours(23, { base: 260, dropped: 0.05, unruled: 0.12, ticketed: 0.0015, merged: 0.08, bursts: [22, 23] }),
  },
  {
    id: 'ch-tlt',
    customerId: 'tlt',
    source: 'cyware_webhook',
    name: 'SOAR workflow v2 · ทะเลใต้',
    enabled: true,
    everyMin: 5,
    lastRunAt: TLT_STOPPED,
    lastOkAt: TLT_STOPPED,
    cursorAt: TLT_STOPPED,
    error: null,
    secretSetAt: NOW - 70 * DAY,
    secretSetBy: 'ธนวัฒน์ ร.',
    secretExpiresAt: NOW + 20 * DAY,
    hours: hours(37, { base: 120, dropped: 0.02, unruled: 0.03, ticketed: 0.0015, merged: 0.2 }, TLT_STOPPED),
  },
  {
    id: 'ch-wri',
    customerId: 'wri',
    source: 'securonix_pull',
    name: 'ดึง violation · tenant WRI-INS',
    enabled: true,
    everyMin: 10,
    lastRunAt: lastTick(10),
    lastOkAt: lastTick(10),
    cursorAt: lastTick(10),
    error: null,
    secretSetAt: NOW - 5 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: NOW + 85 * DAY,
    hours: hours(41, { base: 210, dropped: 0.01, unruled: 0.03, ticketed: 0.0015, merged: 0.06 }),
  },
  {
    id: 'ch-wri-old',
    customerId: 'wri',
    source: 'cyware_webhook',
    name: 'PLB201 วารี (เดิม)',
    enabled: false,
    everyMin: 5,
    lastRunAt: NOW - 9 * DAY,
    lastOkAt: NOW - 9 * DAY,
    cursorAt: NOW - 9 * DAY,
    error: null,
    secretSetAt: NOW - 200 * DAY,
    secretSetBy: 'ธนวัฒน์ ร.',
    secretExpiresAt: NOW - 20 * DAY,
    hours: hours(43, { base: 0, dropped: 0, unruled: 0.03, ticketed: 0.0015, merged: 0 }),
  },
  {
    id: 'ch-mnr',
    customerId: 'mnr',
    source: 'securonix_pull',
    name: 'ดึง violation · tenant MNR-HOSP',
    enabled: true,
    everyMin: 5,
    lastRunAt: lastTick(5),
    lastOkAt: MNR_DOWN - 2 * MIN,
    cursorAt: MNR_DOWN - 2 * MIN,
    error: { since: MNR_DOWN, text: '401 Unauthorized: token for service account svc-im2-mnr has expired' },
    secretSetAt: NOW - 90 * DAY,
    secretSetBy: 'ธนวัฒน์ ร.',
    secretExpiresAt: MNR_DOWN,
    hours: hours(53, { base: 80, dropped: 0.02, unruled: 0.03, ticketed: 0.0015, merged: 0.08 }, MNR_DOWN - 2 * MIN),
  },
  {
    id: 'ch-kkf',
    customerId: 'kkf',
    source: 'cyware_webhook',
    name: 'PLB410 คลังข้าว · violations',
    enabled: true,
    everyMin: 5,
    lastRunAt: lastTick(5),
    lastOkAt: lastTick(5),
    cursorAt: lastTick(5),
    error: null,
    secretSetAt: NOW - 30 * DAY,
    secretSetBy: 'อรทัย ม.',
    secretExpiresAt: NOW + 60 * DAY,
    hours: hours(61, { base: 90, dropped: 0.04, unruled: 0.03, ticketed: 0.0015, merged: 0.05 }),
  },
];

export const FLOW_ITEMS: FlowItem[] = [
  {
    id: 'fi-1',
    channelId: 'ch-mnr',
    customerId: 'mnr',
    siemRef: '7f3c9a21-55e0-4d6b-9a1e-0c42d1b8e301',
    policy: 'Outbound traffic to known C2',
    severity: 'critical',
    resourceGroup: 'MNR-EDR',
    at: MNR_DOWN - 6 * MIN,
    cause: 'siem-error',
    detail: 'GET /ws/incident/get violation details → 401 Unauthorized: token for service account svc-im2-mnr has expired',
    attempts: 3,
  },
  {
    id: 'fi-2',
    channelId: 'ch-ppe',
    customerId: 'ppe',
    siemRef: 'b81d04e7-2c3a-4f19-8e55-61a0f7c2d944',
    policy: 'OT protocol write from IT subnet',
    severity: 'high',
    resourceGroup: 'PPE-OT-SOLARFARM',
    at: ago(94),
    cause: 'unmapped',
    detail: "resource group 'PPE-OT-SOLARFARM' is not mapped to a customer",
    attempts: 1,
  },
  {
    id: 'fi-3',
    channelId: 'ch-ppe',
    customerId: 'ppe',
    siemRef: 'b81d04e7-2c3a-4f19-8e55-61a0f7c2d951',
    policy: 'OT protocol write from IT subnet',
    severity: 'high',
    resourceGroup: 'PPE-OT-SOLARFARM',
    at: ago(71),
    cause: 'unmapped',
    detail: "resource group 'PPE-OT-SOLARFARM' is not mapped to a customer",
    attempts: 1,
  },
  {
    id: 'fi-4',
    channelId: 'ch-ppe',
    customerId: 'ppe',
    siemRef: 'c0f2e8aa-91b4-4d07-a3c6-2e7b5d11f083',
    policy: 'Suspicious scheduled task created',
    severity: 'medium',
    resourceGroup: 'PPE-EDR',
    at: ago(212),
    cause: 'ticket-collision',
    detail: 'ticket INC-26-04815 already exists; gave up after 5 attempts',
    attempts: 5,
  },
  {
    id: 'fi-5',
    channelId: 'ch-snk',
    customerId: 'snk',
    siemRef: '3d9b77c1-08fe-4a2e-b6d4-95c3e0a6f217',
    policy: 'Service account interactive logon',
    severity: 'medium',
    resourceGroup: 'SNK-WinSec',
    at: ago(150),
    cause: 'siem-error',
    detail: 'POST /ws/incident/actions create incident → 503 Service Unavailable',
    attempts: 3,
  },
  {
    id: 'fi-6',
    channelId: 'ch-kkf',
    customerId: 'kkf',
    siemRef: 'e4a61f09-7d2c-4b8e-9f13-a8c0d5b2e776',
    policy: 'Office macro spawned PowerShell',
    severity: 'high',
    resourceGroup: 'KKF-EDR',
    at: ago(320),
    cause: 'no-entity',
    detail: 'violator fields empty: accountname, destinationusername, sourceusername, ipaddress',
    attempts: 1,
  },
  {
    id: 'fi-7',
    channelId: 'ch-tlt',
    customerId: 'tlt',
    siemRef: '5a2e9c34-b1f7-4e60-8d29-c7f4a0e3b512',
    policy: 'POS terminal beaconing to unknown host',
    severity: 'high',
    resourceGroup: 'TLT-POS-NEW',
    at: ago(600),
    cause: 'unmapped',
    detail: "resource group 'TLT-POS-NEW' is not mapped to a customer",
    attempts: 1,
    outcome: { by: 'นิดา ส.', at: ago(560), caseId: 'INC-26-04791', note: 'สาขาใหม่ของทะเลใต้ ผูก resource group แล้ว' },
  },
  {
    id: 'fi-8',
    channelId: 'ch-wri',
    customerId: 'wri',
    siemRef: '91c0d7e2-4f3a-4b88-a6e1-0d2b5f9c7a40',
    policy: 'Brute force on VPN gateway',
    severity: 'medium',
    resourceGroup: 'WRI-VPN',
    at: ago(900),
    cause: 'no-entity',
    detail: 'violator fields empty: accountname, ipaddress, resourcename',
    attempts: 1,
    outcome: { by: 'อรทัย ม.', at: ago(860), caseId: null, note: 'event ทดสอบจากทีมลูกค้า ไม่มีผู้ใช้หรือ IP จริง' },
  },
];

/* Every alert the flow could not finish is one failed event in the hour it arrived, taken from what would
   otherwise count as suppressed so the hour's total stays the same. */
for (const item of FLOW_ITEMS) {
  const hour = CHANNELS.find((c) => c.id === item.channelId)?.hours.find((h) => item.at >= h.at && item.at < h.at + HOUR);
  if (!hour) continue;
  hour.failed += 1;
  hour.suppressed = Math.max(0, hour.suppressed - 1);
}

let serial = 100;
export const nextFlowCaseSeq = () => ++serial;
