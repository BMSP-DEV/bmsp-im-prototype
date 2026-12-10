import { useCallback, useEffect, useRef, useState } from 'react';
import { CUSTOMERS } from './mock';
import { fmtDateTime, fmtMinutes, plural } from './lib';
import { lastSeenOf, MIN, SOURCES } from './sources';
import type { AlertChannel, CheckDataSource, CheckRun, LogAlert, LogAlertDelivery, LogAlertKind, LogSource, OpenLogAlert, SourceGroup, SourceMonitor, SourceQuery } from './types';

/* Log checks: groups of devices, a query per group (or per device) that asks the data source for each device's newest
   log on a schedule, and the three messages that follow from the answers: logs missing, a reminder while they stay
   missing, and logs back. There is no backend, so the query is answered from the same source model the hourly map
   draws, and a run at any past time gives the answer it would have given then. The seed history is built that way. */

const NOW = Date.now();
const HOUR = 60 * MIN;

export const CHECK_DEFAULTS = { everyMin: 5, missingAfterMin: 120, reminderEveryMin: 60, reminderMax: 12 };

export const ALERT_KIND_LABEL: Record<LogAlertKind, string> = { missing: 'Logs missing', reminder: 'Reminder', recovery: 'Logs back' };
export const ALERT_KINDS: LogAlertKind[] = ['missing', 'reminder', 'recovery'];
export const CHANNEL_KIND_LABEL: Record<AlertChannel['kind'], string> = { email: 'Email', teams: 'Microsoft Teams', webhook: 'Other system (webhook)' };
export const OUTCOME_LABEL: Record<CheckRun['outcome'], string> = { found: 'Logs found', none: 'No logs in window', error: 'Could not connect' };

/* The device ID a check binds on, until the customer confirms another: the resource group and host name as Securonix
   reports them (resourcegroupname + devicehostname). */
export const deviceIdOf = (s: Pick<LogSource, 'resourceGroup' | 'host'>) => `${s.resourceGroup}/${s.host}`;
export const DEVICE_ID_FIELDS = 'resourcegroupname + devicehostname';

export const TIME_FIELDS: Record<CheckDataSource['kind'], { id: string; label: string }[]> = {
  Securonix: [
    { id: 'eventtime', label: 'eventtime (when the device logged it)' },
    { id: 'rg_receivedtime', label: 'rg_receivedtime (when Securonix received it)' },
  ],
  Elasticsearch: [
    { id: '@timestamp', label: '@timestamp (when the device logged it)' },
    { id: 'event.ingested', label: 'event.ingested (when the store received it)' },
  ],
};

/* ---------- Answering a query ---------- */

/* The newest log a device had sent by time t: before it stopped, outside its holes. */
export function lastLogAt(s: LogSource, t: number): number | null {
  if (s.firstSeenAt === null || t < s.firstSeenAt) return null;
  if (s.batchHour !== null) return lastSeenOf(s, t);
  let end = Math.min(t, s.stoppedAt ?? Infinity);
  for (const [a, b] of s.holes) if (a <= end && end < b) end = a;
  return end;
}

export const limitOf = (q: Pick<SourceQuery, 'missingAfterMin' | 'overrides'>, sourceId: string) => q.overrides[sourceId] ?? q.missingAfterMin;

export function scopeIds(m: Pick<SourceMonitor, 'groups'>, q: Pick<SourceQuery, 'scope'>): string[] {
  if (q.scope.kind === 'device') return [q.scope.id];
  return m.groups.find((g) => g.id === q.scope.id)?.sourceIds ?? [];
}

/* Missing: no log inside the threshold. A device that never sent counts from when it was added. */
export function isMissing(q: Pick<SourceQuery, 'missingAfterMin' | 'overrides'>, s: LogSource, lastLog: number | null, t: number) {
  return t - (lastLog ?? s.addedAt) > limitOf(q, s.id) * MIN;
}

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Force = 'found' | 'none' | 'error' | null;

/* One run of a query at time t. `force` is the prototype's way to show an outcome the data does not have right now. */
export function runCheck(m: Pick<SourceMonitor, 'groups' | 'dataSources'>, q: SourceQuery, sources: LogSource[], t: number, by: string, force: Force = null): CheckRun {
  const ds = m.dataSources.find((d) => d.id === q.dataSourceId);
  const ms = 140 + (hash(`${q.id}:${t}`) % 760);
  const failing = ds?.error && ds.error.since <= t ? ds.error.text : null;
  if (!ds || failing || force === 'error')
    return { at: t, ms: 10_000, outcome: 'error', error: !ds ? 'The data source was removed. Pick another one.' : (failing ?? `Connection timed out after 10 s (${ds.endpoint}).`), devices: [], by };
  const devices = scopeIds(m, q)
    .map((id) => sources.find((s) => s.id === id))
    .filter((s): s is LogSource => !!s && s.watch && s.addedAt <= t)
    .map((s) => {
      let last = lastLogAt(s, t);
      if (force === 'found') last = t - 2 * MIN;
      if (force === 'none') last = Math.min(last ?? s.addedAt, t - (limitOf(q, s.id) + 5) * MIN);
      const limit = limitOf(q, s.id) * MIN;
      const inside = last === null ? 0 : Math.max(0, Math.min(1, (last - (t - limit)) / limit));
      const events = s.batchHour !== null ? (inside > 0 ? Math.round(s.eps * 3600 * 0.9) : 0) : Math.round(s.eps * 60 * (limit / MIN) * inside);
      return { sourceId: s.id, lastLogAt: last, events, missing: isMissing(q, s, last, t) };
    });
  return {
    at: t,
    ms,
    outcome: devices.some((d) => d.missing) ? 'none' : 'found',
    error: null,
    devices: devices.map(({ sourceId, lastLogAt, events }) => ({ sourceId, lastLogAt, events })),
    by,
  };
}

/* ---------- Messages ---------- */

export interface MessageCtx {
  kind: LogAlertKind;
  s: LogSource;
  customer: string;
  q: SourceQuery;
  group: SourceGroup | null;
  dataSource: string;
  at: number;
  lastLogAt: number | null;
  reminder: number;
  openedAt: number | null;
  reminders: number;
}

const mins = (ms: number) => fmtMinutes(Math.max(1, Math.round(ms / MIN)));

/* The words every destination gets. Email sends them as they are; Teams as a card; a webhook as JSON fields. */
export function alertMessage(c: MessageCtx): { subject: string; body: string } {
  const since = c.lastLogAt ?? c.s.addedAt;
  const facts = [
    `Customer: ${c.customer}`,
    c.group ? `Group: ${c.group.name}` : null,
    `Device ID: ${deviceIdOf(c.s)}`,
    `Last log received: ${c.lastLogAt === null ? 'never' : fmtDateTime(c.lastLogAt)}`,
    `Checked: ${fmtDateTime(c.at)} by "${c.q.name}" on ${c.dataSource}`,
    `Alert after: ${fmtMinutes(limitOf(c.q, c.s.id))} without logs`,
  ].filter((f): f is string => f !== null);
  if (c.kind === 'missing')
    return {
      subject: `Logs missing: ${c.s.host} · ${c.customer}`,
      body: [c.lastLogAt === null ? `No logs from ${c.s.host} since it was added ${mins(c.at - since)} ago.` : `No logs from ${c.s.host} for ${mins(c.at - since)}.`, '', ...facts].join('\n'),
    };
  if (c.kind === 'reminder')
    return {
      subject: `Reminder ${c.reminder}: still no logs from ${c.s.host} · ${c.customer}`,
      body: [
        `Still no logs from ${c.s.host}, ${mins(c.at - since)} since ${c.lastLogAt === null ? 'it was added' : 'the last log'}. Reminder ${c.reminder} of up to ${c.q.reminderMax}, every ${fmtMinutes(c.q.reminderEveryMin)}.`,
        '',
        ...facts,
        '',
        'Reminders stop when logs return or the customer is marked as told.',
      ].join('\n'),
    };
  return {
    subject: `Logs back: ${c.s.host} · ${c.customer}`,
    body: [
      `Logs from ${c.s.host} are arriving again. Newest log ${fmtDateTime(c.lastLogAt ?? c.at)}${c.openedAt !== null ? `, after ${mins(c.at - (c.openedAt - limitOf(c.q, c.s.id) * MIN))} without logs` : ''}.`,
      '',
      ...facts.filter((f) => !f.startsWith('Last log') && !f.startsWith('Alert after')),
      c.openedAt !== null ? `Missing-log alert sent ${fmtDateTime(c.openedAt)}, followed by ${plural(c.reminders, 'reminder')}.` : '',
    ]
      .filter((x, i, all) => x !== '' || i < all.length - 1)
      .join('\n'),
  };
}

/* What a destination would receive, in its own format. */
export function renderFor(ch: Pick<AlertChannel, 'kind'>, msg: { subject: string; body: string }, kind: LogAlertKind, at: number) {
  if (ch.kind === 'email') return `Subject: [IM2] ${msg.subject}\n\n${msg.body}`;
  if (ch.kind === 'teams') return `${msg.subject}\n${'─'.repeat(Math.min(48, msg.subject.length))}\n${msg.body}\n\n[Open in IM2]`;
  return JSON.stringify({ type: `im2.log_check.${kind}`, sent_at: new Date(at).toISOString(), title: msg.subject, text: msg.body }, null, 2);
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const splitAddresses = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);

export function targetProblem(kind: AlertChannel['kind'], target: string): string | null {
  const v = target.trim();
  if (kind === 'email') {
    const list = splitAddresses(v);
    if (!list.length) return 'Enter at least one email address';
    const bad = list.find((a) => !EMAIL.test(a));
    return bad ? `${bad} is not an email address` : null;
  }
  if (!v) return kind === 'teams' ? 'Paste the webhook URL from the Teams channel' : 'Enter the webhook URL';
  if (!/^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(v)) return 'Enter a full https:// URL';
  return null;
}

/* The mock delivery: what the relay, Teams or the other system would answer. */
export function deliver(ch: AlertChannel): LogAlertDelivery {
  const base = { channelId: ch.id, name: ch.name, kind: ch.kind };
  const problem = targetProblem(ch.kind, ch.target);
  if (problem) return { ...base, ok: false, detail: `Not sent: ${problem.toLowerCase()}.` };
  if (ch.kind === 'email') return { ...base, ok: true, detail: `250 OK · accepted by the mail relay for ${plural(splitAddresses(ch.target).length, 'recipient')}` };
  if (ch.kind === 'teams')
    return /\.(webhook\.office\.com|logic\.azure\.com)\//.test(ch.target)
      ? { ...base, ok: true, detail: '200 OK · card posted to the channel' }
      : { ...base, ok: false, detail: '404 Not found · this is not a Teams webhook URL, or it was removed in Teams.' };
  return /fail|down/.test(ch.target) ? { ...base, ok: false, detail: '503 Service unavailable · the other system did not accept it. It is not retried.' } : { ...base, ok: true, detail: '202 Accepted' };
}

/* ---------- Applying a run ---------- */

let alertSerial = 0;
const alertId = () => `la-${++alertSerial}`;

export type NameOf = (customerId: string) => string;

/* A run's answers become messages: missing when a device first goes past its threshold, a reminder every N minutes while
   it stays missing (unless the customer was told, a person stopped them, or the most were sent), and logs back when
   it sends again. A run that could not connect proves nothing either way, so it sends nothing and is only logged. */
export function applyRun(m: SourceMonitor, qid: string, run: CheckRun, sources: LogSource[], nameOf: NameOf): { m: SourceMonitor; fired: LogAlert[] } {
  const q = m.queries.find((x) => x.id === qid);
  if (!q) return { m, fired: [] };
  const fired: LogAlert[] = [];
  let open = m.open;
  const group = q.scope.kind === 'group' ? (m.groups.find((g) => g.id === q.scope.id) ?? null) : null;
  const ds = m.dataSources.find((d) => d.id === q.dataSourceId);
  const send = (kind: LogAlertKind, s: LogSource, lastLog: number | null, reminder: number, o: OpenLogAlert | null) => {
    const msg = alertMessage({ kind, s, customer: nameOf(s.customerId), q, group, dataSource: ds?.name ?? 'the data source', at: run.at, lastLogAt: lastLog, reminder, openedAt: o?.openedAt ?? null, reminders: o?.reminders ?? 0 });
    const deliveries = m.channels.filter((c) => c.on && c.types[kind]).map(deliver);
    const a: LogAlert = { id: alertId(), kind, sourceId: s.id, queryId: q.id, at: run.at, lastLogAt: lastLog, reminder, ...msg, deliveries };
    fired.push(a);
  };
  if (run.outcome === 'error') {
    if (q.lastRun?.outcome !== 'error')
      fired.push({
        id: alertId(),
        kind: 'failed',
        sourceId: null,
        queryId: q.id,
        at: run.at,
        lastLogAt: null,
        reminder: 0,
        subject: `Check could not run: ${q.name}`,
        body: `${run.error ?? 'Could not connect.'}\nNo missing-log alert is sent while the check cannot connect: nothing is known about the devices. Logged here only.`,
        deliveries: [],
      });
  } else
    for (const d of run.devices) {
      const s = sources.find((x) => x.id === d.sourceId);
      if (!s) continue;
      const o = open.find((x) => x.sourceId === s.id && x.queryId === q.id) ?? null;
      const missing = isMissing(q, s, d.lastLogAt, run.at);
      if (missing && !o) {
        send('missing', s, d.lastLogAt, 0, null);
        open = [...open, { sourceId: s.id, queryId: q.id, openedAt: run.at, lastLogAt: d.lastLogAt, reminders: 0, lastSentAt: run.at, stopped: null }];
      } else if (missing && o) {
        const told = s.notice !== null && s.notice.at >= o.openedAt - 6 * HOUR;
        if (!o.stopped && !told && q.reminderEveryMin > 0 && o.reminders < q.reminderMax && run.at - o.lastSentAt >= q.reminderEveryMin * MIN) {
          send('reminder', s, d.lastLogAt, o.reminders + 1, o);
          open = open.map((x) => (x === o ? { ...x, reminders: x.reminders + 1, lastSentAt: run.at } : x));
        }
      } else if (!missing && o) {
        send('recovery', s, d.lastLogAt, 0, o);
        open = open.filter((x) => x !== o);
      }
    }
  return {
    m: {
      ...m,
      open,
      alerts: [...fired.reverse(), ...m.alerts],
      queries: m.queries.map((x) => (x.id === q.id ? { ...x, lastRun: run, nextRunAt: run.at + x.everyMin * MIN } : x)),
    },
    fired,
  };
}

/* Every query whose time has come, run at its own scheduled time, so a tab left in the background catches up in order. */
export function runDue(m: SourceMonitor, sources: LogSource[], nameOf: NameOf, now: number): { m: SourceMonitor; fired: LogAlert[] } {
  let cur = m;
  const fired: LogAlert[] = [];
  for (;;) {
    const due = cur.queries.filter((q) => q.on && q.nextRunAt <= now).sort((a, z) => a.nextRunAt - z.nextRunAt)[0];
    if (!due) break;
    const r = applyRun(cur, due.id, runCheck(cur, due, sources, due.nextRunAt, 'Schedule'), sources, nameOf);
    cur = r.m;
    fired.push(...r.fired);
  }
  return { m: cur, fired };
}

/* Why a device's reminders are not going out, if they are not. */
export function reminderState(o: OpenLogAlert, q: SourceQuery, s: LogSource | undefined): { going: boolean; text: string } {
  if (s?.notice && s.notice.at >= o.openedAt - 6 * HOUR) return { going: false, text: `Reminders stopped: customer told by ${s.notice.by}` };
  if (o.stopped) return { going: false, text: `Reminders stopped by ${o.stopped.by}` };
  if (q.reminderEveryMin <= 0) return { going: false, text: 'Reminders are off for this check' };
  if (o.reminders >= q.reminderMax) return { going: false, text: `All ${q.reminderMax} reminders sent` };
  return { going: true, text: `Next reminder ${fmtDateTime(o.lastSentAt + q.reminderEveryMin * MIN)}` };
}

/* ---------- Query text ---------- */

export function defaultQueryText(kind: CheckDataSource['kind'], devices: LogSource[], timeField: string, windowMin: number) {
  const groups = [...new Set(devices.map((s) => s.resourceGroup))];
  const hosts = devices.map((s) => `"${s.host}"`).join(', ');
  if (kind === 'Elasticsearch')
    return [
      `GET logs-*/_search`,
      `{ "size": 0,`,
      `  "query": { "bool": { "filter": [`,
      `    { "terms": { "host.name": [${hosts}] } },`,
      `    { "range": { "${timeField}": { "gte": "now-${windowMin}m" } } } ] } },`,
      `  "aggs": { "device": { "terms": { "field": "host.name" },`,
      `    "aggs": { "last": { "max": { "field": "${timeField}" } } } } } }`,
    ].join('\n');
  return [
    `index = activity`,
    `AND resourcegroupname IN (${groups.map((g) => `"${g}"`).join(', ')})`,
    `AND devicehostname IN (${hosts})`,
    `AND ${timeField} >= "now-${windowMin}m"`,
    `| STATS max(${timeField}) AS lastlog, count() AS events BY devicehostname`,
  ].join('\n');
}

/* ---------- Seed ---------- */

const host = (h: string) => SOURCES.find((s) => s.host === h)?.id ?? h;
const PEOPLE = ['ธนวัฒน์ ร.', 'นิดา ส.', 'อรทัย ม.'];

const GROUPS: SourceGroup[] = [
  { id: 'sg-kkf-fw', customerId: 'kkf', name: 'Firewalls, HQ and branches', sourceIds: ['kkf-fgt-hq-01', 'kkf-fgt-br-03', 'kkf-fgt-br-04'].map(host), createdBy: PEOPLE[1], createdAt: NOW - 40 * 24 * HOUR },
  { id: 'sg-snk-dc', customerId: 'snk', name: 'Domain controllers', sourceIds: ['snk-dc-01', 'snk-dc-02'].map(host), createdBy: PEOPLE[0], createdAt: NOW - 90 * 24 * HOUR },
  { id: 'sg-ppe-fw', customerId: 'ppe', name: 'FortiGate firewalls', sourceIds: ['ppe-fgt-hq-01', 'ppe-fgt-hq-02', 'ppe-fgt-plant-01'].map(host), createdBy: PEOPLE[2], createdAt: NOW - 120 * 24 * HOUR },
  { id: 'sg-tlt-pos', customerId: 'tlt', name: 'POS log collectors', sourceIds: ['tlt-pos-collector-01', 'tlt-pos-collector-02', 'tlt-pos-agg-01'].map(host), createdBy: PEOPLE[1], createdAt: NOW - 70 * 24 * HOUR },
  { id: 'sg-wri-ad', customerId: 'wri', name: 'Domain controllers', sourceIds: ['wri-dc-01', 'wri-dc-02'].map(host), createdBy: PEOPLE[0], createdAt: NOW - 50 * 24 * HOUR },
  { id: 'sg-mnr-edge', customerId: 'mnr', name: 'Perimeter and EDR', sourceIds: ['mnr-pa-01', 'mnr-defender', 'mnr-dc-01'].map(host), createdBy: PEOPLE[2], createdAt: NOW - 30 * 24 * HOUR },
];

const DATA_SOURCES: CheckDataSource[] = [
  ...CUSTOMERS.filter((c) => c.id !== 'wri').map((c): CheckDataSource => ({ id: `ds-snx-${c.id}`, name: `Securonix tenant ${c.code}`, kind: 'Securonix', customerId: c.id, endpoint: `snypr.soc.example/ws/spotter · tenant ${c.code}`, error: null })),
  { id: 'ds-snx-wri', name: 'Securonix tenant WRI', kind: 'Securonix', customerId: 'wri', endpoint: 'snypr.soc.example/ws/spotter · tenant WRI', error: null },
  {
    id: 'ds-es-wri',
    name: 'WRI on-site Elasticsearch',
    kind: 'Elasticsearch',
    customerId: 'wri',
    endpoint: 'https://wri-es.waree.example:9200',
    error: { since: NOW - 42 * MIN, text: 'Connection timed out after 10 s (wri-es.waree.example:9200). The VPN to the customer site may be down.' },
  },
];

function query(id: string, name: string, customerId: string, dataSourceId: string, scope: SourceQuery['scope'], more: Partial<SourceQuery> = {}): SourceQuery {
  const ds = DATA_SOURCES.find((d) => d.id === dataSourceId)!;
  const timeField = TIME_FIELDS[ds.kind][0].id;
  const q: SourceQuery = {
    id,
    name,
    customerId,
    dataSourceId,
    scope,
    text: '',
    timeField,
    ...CHECK_DEFAULTS,
    overrides: {},
    on: true,
    lastRun: null,
    nextRunAt: 0,
    editedBy: PEOPLE[1],
    editedAt: NOW - 20 * 24 * HOUR,
    ...more,
  };
  const devices = scopeIds({ groups: GROUPS }, q).map((x) => SOURCES.find((s) => s.id === x)!).filter(Boolean);
  return { ...q, text: defaultQueryText(ds.kind, devices, q.timeField, q.missingAfterMin) };
}

const QUERIES: SourceQuery[] = [
  query('sq-kkf-fw', 'KKF firewalls · newest log', 'kkf', 'ds-snx-kkf', { kind: 'group', id: 'sg-kkf-fw' }, { overrides: { [host('kkf-fgt-hq-01')]: 60 } }),
  query('sq-snk-dc', 'SNK domain controllers · newest log', 'snk', 'ds-snx-snk', { kind: 'group', id: 'sg-snk-dc' }),
  query('sq-ppe-fw', 'PPE firewalls · newest log', 'ppe', 'ds-snx-ppe', { kind: 'group', id: 'sg-ppe-fw' }, { missingAfterMin: 60 }),
  query('sq-tlt-pos', 'TLT POS collectors · newest log', 'tlt', 'ds-snx-tlt', { kind: 'group', id: 'sg-tlt-pos' }, { reminderMax: 6 }),
  query('sq-wri-ad', 'WRI domain controllers · on-site store', 'wri', 'ds-es-wri', { kind: 'group', id: 'sg-wri-ad' }, { reminderMax: 6, everyMin: 10 }),
  query('sq-mnr-edge', 'MNR perimeter · newest log', 'mnr', 'ds-snx-mnr', { kind: 'group', id: 'sg-mnr-edge' }, { everyMin: 15 }),
  query('sq-mnr-his', 'MNR HIS nightly batch', 'mnr', 'ds-snx-mnr', { kind: 'device', id: host('mnr-his-app-01') }, { everyMin: 60, missingAfterMin: 26 * 60, reminderEveryMin: 240, reminderMax: 3 }),
];

const CHANNELS: AlertChannel[] = [
  { id: 'ac-mail', kind: 'email', name: 'SOC shift mailbox', target: 'soc-shift@im2.example, soc-lead@im2.example', types: { missing: true, reminder: true, recovery: true }, on: true, lastTest: null },
  {
    id: 'ac-teams',
    kind: 'teams',
    name: 'SOC · Log source alerts',
    target: 'https://im2soc.webhook.office.com/webhookb2/7f3c2a91-4d1e/IncomingWebhook/b81f0c2e/2d9a',
    types: { missing: true, reminder: true, recovery: true },
    on: true,
    lastTest: null,
  },
  { id: 'ac-hook', kind: 'webhook', name: 'Service desk (ticket API)', target: 'https://servicedesk.im2.example/api/v2/events/log-check', types: { missing: true, reminder: false, recovery: true }, on: true, lastTest: null },
];

const nameOfSeed: NameOf = (id) => CUSTOMERS.find((c) => c.id === id)?.name ?? id;

/* 32 hours of runs, every query on its own schedule, so the history, reminders and recoveries are the ones the checks
   would have produced. */
function seed(): SourceMonitor {
  const start = NOW - 32 * HOUR;
  const base: SourceMonitor = {
    groups: GROUPS,
    dataSources: DATA_SOURCES,
    queries: QUERIES.map((q, i) => ({ ...q, nextRunAt: start + (i % q.everyMin) * MIN })),
    alerts: [],
    open: [],
    channels: CHANNELS,
  };
  return runDue(base, SOURCES, nameOfSeed, NOW).m;
}

export const MONITOR: SourceMonitor = seed();

let groupSerial = 0;
export const nextGroupId = () => `sg-new-${++groupSerial}`;
let querySerial = 0;
export const nextQueryId = () => `sq-new-${++querySerial}`;
let channelSerial = 0;
export const nextChannelId = () => `ac-new-${++channelSerial}`;

export function blankQuery(customerId: string, dataSourceId: string, scope: SourceQuery['scope'], by: string, now: number): SourceQuery {
  return {
    id: '',
    name: '',
    customerId,
    dataSourceId,
    scope,
    text: '',
    timeField: 'eventtime',
    ...CHECK_DEFAULTS,
    overrides: {},
    on: true,
    lastRun: null,
    nextRunAt: now,
    editedBy: by,
    editedAt: now,
  };
}

/* ---------- The store's part ---------- */

export type Simulate = 'stop-now' | 'stop-past' | 'remind' | 'return';
export const SIMULATE_LABEL: Record<Simulate, string> = {
  'stop-now': 'Stop sending now',
  'stop-past': 'Stop sending, past the alert threshold',
  remind: 'Jump to the next reminder',
  return: 'Logs come back',
};

/* State and actions for the checks, kept here so the store only wires them in. The schedule runs in the store, so the
   checks go on whichever page is open. */
export function useSourceChecks(sources: LogSource[], setSources: (fn: (all: LogSource[]) => LogSource[]) => void, nameOf: NameOf, me: string, onFired: (fired: LogAlert[]) => void) {
  const [monitor, setMonitor] = useState<SourceMonitor>(MONITOR);
  const mon = useRef(monitor);
  mon.current = monitor;
  const src = useRef(sources);
  src.current = sources;
  const names = useRef(nameOf);
  names.current = nameOf;
  const fire = useRef(onFired);
  fire.current = onFired;

  const commit = useCallback((m: SourceMonitor) => {
    mon.current = m;
    setMonitor(m);
  }, []);

  useEffect(() => {
    const tick = () => {
      const r = runDue(mon.current, src.current, names.current, Date.now());
      if (r.m !== mon.current) commit(r.m);
      if (r.fired.length) fire.current(r.fired);
    };
    tick();
    const t = window.setInterval(tick, 15_000);
    return () => window.clearInterval(t);
  }, [commit]);

  /* Any change to groups, queries or channels. Returns the undo. */
  const changeMonitor = useCallback(
    (fn: (m: SourceMonitor) => SourceMonitor) => {
      const before = mon.current;
      commit(fn(before));
      return () => commit(before);
    },
    [commit],
  );

  const runOne = (m: SourceMonitor, qid: string, list: LogSource[], by: string) => {
    const q = m.queries.find((x) => x.id === qid);
    if (!q) return { m, fired: [] as LogAlert[], run: null };
    const run = runCheck(m, q, list, Date.now(), by);
    return { ...applyRun(m, qid, run, list, names.current), run };
  };

  /* Run now: the same as a scheduled run, alerts included, and the schedule restarts from now. */
  const runQueryNow = useCallback(
    (qid: string) => {
      const r = runOne(mon.current, qid, src.current, me);
      commit(r.m);
      return { run: r.run, fired: r.fired };
    },
    [commit, me],
  );

  /* A test of a query that may not be saved: answers, never alerts. */
  const testQuery = useCallback((q: SourceQuery, force: Force) => runCheck(mon.current, q, src.current, Date.now(), me, force), [me]);

  const testChannel = useCallback(
    (ch: AlertChannel, type: LogAlertKind) => {
      const delivery = deliver(ch);
      const at = Date.now();
      if (mon.current.channels.some((c) => c.id === ch.id)) commit({ ...mon.current, channels: mon.current.channels.map((c) => (c.id === ch.id ? { ...c, lastTest: { at, type, ok: delivery.ok, detail: delivery.detail } } : c)) });
      return delivery;
    },
    [commit],
  );

  /* Reminders for this device stop; the recovery still goes out when logs return. */
  const stopReminders = useCallback(
    (sourceId: string, queryId: string) => {
      const before = mon.current;
      commit({ ...before, open: before.open.map((o) => (o.sourceId === sourceId && o.queryId === queryId ? { ...o, stopped: { by: me, at: Date.now() } } : o)) });
      return () => commit(before);
    },
    [commit, me],
  );

  /* Prototype only: change what the device sends, then run every check that covers it, as the schedule would. */
  const simulateSource = useCallback(
    (sourceId: string, what: Simulate) => {
      const now = Date.now();
      let m = mon.current;
      const covering = m.queries.filter((q) => q.on && scopeIds(m, q).includes(sourceId));
      const old = src.current.find((s) => s.id === sourceId);
      if (!old) return { fired: [] as LogAlert[], checks: 0 };
      let next = old;
      if (what === 'stop-now') next = { ...old, stoppedAt: now, firstSeenAt: old.firstSeenAt ?? now - HOUR };
      if (what === 'stop-past') {
        const limit = Math.max(...covering.map((q) => limitOf(q, sourceId)), 0);
        next = { ...old, stoppedAt: now - (limit + 1) * MIN, firstSeenAt: old.firstSeenAt === null || old.firstSeenAt > now - (limit + 1) * MIN ? now - (limit + 61) * MIN : old.firstSeenAt };
      }
      if (what === 'return') {
        const from = old.stoppedAt ?? (old.firstSeenAt === null ? null : lastLogAt(old, now));
        next = {
          ...old,
          stoppedAt: null,
          notice: null,
          firstSeenAt: old.firstSeenAt ?? now - MIN,
          holes: from !== null && old.firstSeenAt !== null && now - from > MIN ? [...old.holes.filter(([, b]) => b < from), [from, now - MIN]] : old.holes,
        };
      }
      if (what === 'remind')
        m = {
          ...m,
          open: m.open.map((o) => {
            const q = m.queries.find((x) => x.id === o.queryId);
            return o.sourceId === sourceId && q ? { ...o, lastSentAt: Math.min(o.lastSentAt, now - q.reminderEveryMin * MIN) } : o;
          }),
        };
      const list = src.current.map((s) => (s.id === sourceId ? next : s));
      if (next !== old) {
        src.current = list;
        setSources((all) => all.map((s) => (s.id === sourceId ? next : s)));
      }
      const fired: LogAlert[] = [];
      for (const q of covering) {
        const r = runOne(m, q.id, list, `${me} (simulated)`);
        m = r.m;
        fired.push(...r.fired);
      }
      commit(m);
      return { fired, checks: covering.length };
    },
    [commit, me, setSources],
  );

  return { monitor, changeMonitor, runQueryNow, testQuery, testChannel, stopReminders, simulateSource };
}
