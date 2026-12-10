/* Admin Console (requirement 24) and each analyst's Securonix token (requirement 14): every outside service IM2
   calls, where team alerts go, the keys other systems call IM2 with, IM2's own health, and the admin change log.
   Fixes from the old system (soc-dashboard A5, B9.2, B9.3, D10.1, D12, ภ3):
   - one key per calling system, each with its own customers, scopes, expiry, rate limit and call log, issued, rotated
     and revoked on screen, never one key shared by everything;
   - secrets and Teams webhooks are set here and are write-only: none lives in a script or an exported workflow;
   - a secret close to expiry or a failing connection says so and can tell the team, instead of reports and pulls
     quietly coming out empty. */

import { fmtDate, plural, SEVERITY_ORDER } from './lib';
import { WAF_LINKS } from './reports';
import type { Severity } from './types';
import type { Tone } from './ui';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();

/* A secret, key or token this close to its expiry counts as expiring. */
export const EXPIRING_DAYS = 30;
/* IM2 checks every connection on its own this often. */
export const CHECK_EVERY_MIN = 15;
/* A connection keeps its last checks, newest first. */
export const CHECKS_KEPT = 20;
/* A key nobody has called with for this long is worth asking about. */
export const UNUSED_DAYS = 90;

/* Whole days until `at`, rounded up; 0 or less once it has passed. */
export const daysLeft = (at: number, now = Date.now()) => Math.ceil((at - now) / DAY);

function expiry(at: number | null, now: number): 'expired' | 'expiring' | 'ok' {
  if (at === null) return 'ok';
  if (at <= now) return 'expired';
  return at - now <= EXPIRING_DAYS * DAY ? 'expiring' : 'ok';
}

/* ---------- Connections to outside services ---------- */

/* Not here: a customer's own intake channel (Flow Status, IngestChannel) and the mail senders (Mail senders, SmtpConfig). */
export type ConnectionKind = 'securonix' | 'securonix-usage' | 'alienvault' | 'f5' | 'virustotal' | 'abuseipdb' | 'keycloak';

export interface ConnectionCheck {
  at: number;
  ok: boolean;
  ms: number;
  /* What the service answered, as IM2 shows it. */
  text: string;
}

export interface Connection {
  id: string;
  kind: ConnectionKind;
  name: string;
  /* One sentence: what IM2 uses it for. */
  purpose: string;
  /* The places in IM2 that stop working when it fails. */
  usedBy: { label: string; href: string }[];
  /* null: serves every customer. Set: that customer's own service (their F5), used for them alone. */
  customerId: string | null;
  url: string;
  /* The service account or user IM2 signs in as. Not secret. */
  account: string;
  /* null: on. Turning it off takes a note, so whoever finds it off knows why. */
  disabled: { at: number; by: string; note: string } | null;
  /* What the service calls its secret ("API key", "client secret"). The secret is write-only: once saved it is never
     readable again, only replaced. IM2 keeps who set it, when, and when it expires. */
  secretLabel: string;
  secretSetAt: number;
  secretSetBy: string;
  secretExpiresAt: number | null;
  /* Newest first, at most CHECKS_KEPT: IM2's own checks every CHECK_EVERY_MIN minutes and the tests an admin ran. */
  checks: ConnectionCheck[];
  /* The allowance the service gives IM2. */
  quota: { used: number; limit: number; per: 'day' | 'minute' } | null;
  updatedAt: number;
  updatedBy: string;
}

export type ConnectionState = 'off' | 'failing' | 'expired' | 'expiring' | 'ok';
export const CONNECTION_STATE_LABEL: Record<ConnectionState, string> = {
  off: 'Off',
  failing: 'Cannot connect',
  expired: 'Key expired',
  expiring: 'Key expiring soon',
  ok: 'OK',
};
export const CONNECTION_STATE_TONE: Record<ConnectionState, Tone> = { off: 'gray', failing: 'red', expired: 'red', expiring: 'amber', ok: 'green' };

/* An expired secret is named before a failed check: it says what to fix. */
export function connectionState(c: Connection, now = Date.now()): ConnectionState {
  if (c.disabled) return 'off';
  const e = expiry(c.secretExpiresAt, now);
  if (e === 'expired') return 'expired';
  if (c.checks[0] && !c.checks[0].ok) return 'failing';
  return e;
}

/* When the run of failed checks that is still going began; null when the last check passed. */
export function failingSince(c: Connection): number | null {
  let since: number | null = null;
  for (const check of c.checks) {
    if (check.ok) break;
    since = check.at;
  }
  return since;
}

const OK_TEXT: Record<ConnectionKind, (c: Connection) => string> = {
  securonix: (c) => `Signed in as ${c.account}; read Violations`,
  'securonix-usage': () => 'Got yesterday\'s EPS and GB for every tenant',
  alienvault: () => 'Got a token and read Alarms',
  f5: () => 'Read WAF events for the last 24 h',
  virustotal: (c) => (c.quota ? `Working; ${c.quota.used} of ${c.quota.limit} calls used today` : 'Working'),
  abuseipdb: () => 'API key works',
  keycloak: (c) => `Got a token for client ${c.account} and read realm im2`,
};
const TYPICAL_MS: Record<ConnectionKind, number> = { securonix: 420, 'securonix-usage': 610, alienvault: 380, f5: 540, virustotal: 290, abuseipdb: 260, keycloak: 70 };

/* Prototype only: what a check would get back right now. `fault` is what the far side answers until the secret is
   replaced (see FAULTS); IM2 itself never knows it, it only sees the check. */
export function simulateCheck(c: Connection, fault: string | null, now: number): ConnectionCheck {
  const ms = Math.round(TYPICAL_MS[c.kind] * (0.8 + Math.random() * 0.5));
  if (expiry(c.secretExpiresAt, now) === 'expired') return { at: now, ok: false, ms: 140, text: `401 Unauthorized: ${c.secretLabel} expired` };
  if (fault) return { at: now, ok: false, ms: 120, text: fault };
  return { at: now, ok: true, ms, text: OK_TEXT[c.kind](c) };
}

/* The last CHECKS_KEPT automatic checks up to `until`, failed from `fail.since` on. Deterministic. */
function history(kind: ConnectionKind, ok: string, until: number, fail?: { since: number; text: string }): ConnectionCheck[] {
  const step = CHECK_EVERY_MIN * MIN;
  const last = until - (until % step);
  return Array.from({ length: CHECKS_KEPT }, (_, i) => {
    const at = last - i * step;
    const failed = !!fail && at >= fail.since;
    const ms = Math.round(TYPICAL_MS[kind] * (0.85 + ((i * 37) % 11) / 25));
    return failed ? { at, ok: false, ms: 100 + ((i * 13) % 40), text: fail.text } : { at, ok: true, ms, text: ok };
  });
}

const ALIENVAULT_BROKE = NOW - 3 * HOUR;
/* The report page already tells this story: ทะเลใต้'s WAF section could not be built because F5's token ran out. */
const F5_EXPIRED = WAF_LINKS.find((w) => w.customerId === 'tlt')?.since ?? NOW - 10 * HOUR;
const ABUSEIPDB_OFF = NOW - 6 * DAY - 2 * HOUR;

export const CONNECTIONS: Connection[] = [
  {
    id: 'cx-securonix',
    kind: 'securonix',
    name: 'Securonix SIEM',
    purpose: 'Reads Violations for every customer, syncs incidents with Securonix and closes incidents on Securonix',
    usedBy: [
      { label: 'Violations', href: '#/violations' },
      { label: 'Incidents (sync and close on Securonix)', href: '#/cases' },
    ],
    customerId: null,
    url: 'https://siem.securonix.example/Snypr',
    account: 'svc-im2',
    disabled: null,
    secretLabel: 'service account password',
    secretSetAt: NOW - 62 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: NOW + 118 * DAY,
    checks: history('securonix', 'Signed in as svc-im2; read Violations', NOW),
    quota: null,
    updatedAt: NOW - 62 * DAY,
    updatedBy: 'นิดา ส.',
  },
  {
    /* The token runs out in 9 days. In the old system nobody was told, and the EPS in reports just came out empty. */
    id: 'cx-usage',
    kind: 'securonix-usage',
    name: 'Securonix Usage',
    purpose: 'Pulls the daily log volume the SIEM takes in (EPS and GB) per customer for reports and the Log sources page',
    usedBy: [
      { label: 'Reports (EPS and GB)', href: '#/reports' },
      { label: 'Log sources', href: '#/sources' },
    ],
    customerId: null,
    url: 'https://usage.securonix.example/api/v1',
    account: 'svc-im2-usage',
    disabled: null,
    secretLabel: 'Token',
    secretSetAt: NOW - 356 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: NOW + 9 * DAY,
    checks: history('securonix-usage', 'Got yesterday\'s EPS and GB for every tenant', NOW),
    quota: null,
    updatedAt: NOW - 356 * DAY,
    updatedBy: 'นิดา ส.',
  },
  {
    /* Someone changed the client on AlienVault's side three hours ago; it fails until the secret here is replaced. */
    id: 'cx-alienvault',
    kind: 'alienvault',
    name: 'AlienVault',
    purpose: 'Reads Alarms from AlienVault into the Violations page',
    usedBy: [{ label: 'Violations (Alarms)', href: '#/violations' }],
    customerId: null,
    url: 'https://soc.alienvault.example/api/2.0',
    account: 'im2-alarms',
    disabled: null,
    secretLabel: 'client secret',
    secretSetAt: NOW - 200 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: null,
    checks: history('alienvault', 'Got a token and read Alarms', NOW, { since: ALIENVAULT_BROKE, text: '401 Unauthorized' }),
    quota: null,
    updatedAt: NOW - 200 * DAY,
    updatedBy: 'นิดา ส.',
  },
  {
    id: 'cx-f5-tlt',
    kind: 'f5',
    name: 'F5 ของทะเลใต้ รีเทล',
    purpose: 'Reads WAF events from ทะเลใต้ รีเทล\'s F5 into the WAF section of this customer\'s Security Report',
    usedBy: [{ label: 'ทะเลใต้ รีเทล reports (WAF section)', href: '#/reports' }],
    customerId: 'tlt',
    url: 'https://tlt.console.f5xc.example/api',
    account: 'im2-waf-reader',
    disabled: null,
    secretLabel: 'API token',
    secretSetAt: F5_EXPIRED - 90 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: F5_EXPIRED,
    checks: history('f5', 'Read WAF events for the last 24 h', NOW, { since: F5_EXPIRED, text: '401 Unauthorized: API token expired' }),
    quota: null,
    updatedAt: F5_EXPIRED - 90 * DAY,
    updatedBy: 'นิดา ส.',
  },
  {
    id: 'cx-virustotal',
    kind: 'virustotal',
    name: 'VirusTotal',
    purpose: 'Checks hashes and IPs in incidents and IoC against VirusTotal',
    usedBy: [
      { label: 'Incidents (hash and IP checks)', href: '#/cases' },
      { label: 'IoC', href: '#/ioc' },
    ],
    customerId: null,
    url: 'https://www.virustotal.example/api/v3',
    account: 'soc@im2.example (Free)',
    disabled: null,
    secretLabel: 'API key',
    secretSetAt: NOW - 300 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: null,
    checks: history('virustotal', 'Working; 412 of 500 calls used today', NOW),
    quota: { used: 412, limit: 500, per: 'day' },
    updatedAt: NOW - 300 * DAY,
    updatedBy: 'นิดา ส.',
  },
  {
    /* Off: checks stopped when it was turned off. */
    id: 'cx-abuseipdb',
    kind: 'abuseipdb',
    name: 'AbuseIPDB',
    purpose: 'Checks IP abuse scores against AbuseIPDB',
    usedBy: [
      { label: 'Incidents (IP checks)', href: '#/cases' },
      { label: 'IoC', href: '#/ioc' },
    ],
    customerId: null,
    url: 'https://api.abuseipdb.example/api/v2',
    account: 'soc@im2.example',
    disabled: { at: ABUSEIPDB_OFF, by: 'นิดา ส.', note: 'บัญชีฟรีเกินโควตา 1,000 ครั้งต่อวันบ่อย ปิดไว้จนกว่าสัญญาแบบเสียเงินจะเริ่ม ระหว่างนี้เคสไม่มีคะแนน AbuseIPDB' },
    secretLabel: 'API key',
    secretSetAt: NOW - 300 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: null,
    checks: history('abuseipdb', 'API key works', ABUSEIPDB_OFF),
    quota: { used: 0, limit: 1000, per: 'day' },
    updatedAt: ABUSEIPDB_OFF,
    updatedBy: 'นิดา ส.',
  },
  {
    id: 'cx-keycloak',
    kind: 'keycloak',
    name: 'Keycloak',
    purpose: 'Invites, suspends and signs out users from Users & roles through the Keycloak admin API',
    usedBy: [{ label: 'Users & roles', href: '#/accounts' }],
    customerId: null,
    url: 'https://sso.im2.example/admin/realms/im2',
    account: 'im2-admin',
    disabled: null,
    secretLabel: 'client secret',
    secretSetAt: NOW - 11 * DAY,
    secretSetBy: 'นิดา ส.',
    secretExpiresAt: NOW + 169 * DAY,
    checks: history('keycloak', 'Got a token for client im2-admin and read realm im2', NOW),
    quota: null,
    updatedAt: NOW - 11 * DAY,
    updatedBy: 'นิดา ส.',
  },
];

/* ---------- Where team alerts go ---------- */

/* A Teams channel takes cards through an incoming webhook. The webhook is a secret: write-only, so IM2 keeps who set it
   and when. The team mailbox is an address and can be read. The bell stays per person (noticeReaches in accounts.ts);
   these channels are team-wide. */
interface NotifyChannelBase {
  id: string;
  name: string;
  enabled: boolean;
  /* When the webhook or address was last set, and by whom. */
  setAt: number;
  setBy: string;
  lastPost: { at: number; ok: boolean; text: string } | null;
}
export type NotifyChannel = (NotifyChannelBase & { kind: 'teams' }) | (NotifyChannelBase & { kind: 'mailbox'; address: string });
export type NotifyChannelKind = NotifyChannel['kind'];
export const NOTIFY_CHANNEL_KIND_LABEL: Record<NotifyChannelKind, string> = { teams: 'Microsoft Teams', mailbox: 'Team mailbox' };

/* Adds when there is no id. A new Teams channel needs its webhook; an existing one keeps its webhook unless a new one
   is given. */
export type NotifyChannelInput =
  | { id?: string; kind: 'teams'; name: string; enabled: boolean; webhook?: string }
  | { id?: string; kind: 'mailbox'; name: string; enabled: boolean; address: string };

export type NotifyEventId =
  | 'customer-reply'
  | 'customer-close'
  | 'mail-held'
  | 'critical-case'
  | 'sla-risk'
  | 'mail-failed'
  | 'source-silent'
  | 'flow-stuck'
  | 'report-late'
  | 'connection-down'
  | 'secret-expiring';

export interface NotifyEventDef {
  id: NotifyEventId;
  label: string;
  /* The card's heading, the facts on it and its one button. A mailbox gets the same as a mail. */
  title: string;
  shows: string[];
  button: string;
  /* Where the button opens; <…> is filled in per card. */
  opens: string;
  /* Offered first when a route is added for this event. */
  defaultChannel: string;
  /* The event comes from a case with a severity, so a route can start at a minimum one. */
  bySeverity: boolean;
}

/* The first four follow soc-dashboard B9.2's cards. */
export const NOTIFY_EVENTS: NotifyEventDef[] = [
  {
    id: 'customer-reply',
    label: 'Customer reply or question',
    title: 'New question from customer',
    shows: ['Incident no.', 'Customer', 'Severity', 'Title', 'Asked by', 'First 100 characters'],
    button: 'View question and reply',
    opens: '#/case/<incident-no>',
    defaultChannel: 'nc-routine',
    bySeverity: true,
  },
  {
    id: 'customer-close',
    label: 'Customer asks to close',
    title: 'Customer asked to close incident',
    shows: ['Incident no.', 'Title', 'Customer', 'Severity', 'Customer verdict', 'Comment', 'Requested at', 'Requested by'],
    button: 'View incident details',
    opens: '#/case/<incident-no>',
    defaultChannel: 'nc-routine',
    bySeverity: true,
  },
  {
    id: 'mail-held',
    label: 'Email awaiting review',
    title: 'Email awaiting review before sending',
    shows: ['Incident no.', 'Customer', 'Severity', 'Title', 'Why it was held', 'Aggregated incident: time span and events'],
    button: 'Review and confirm sending',
    opens: '#/deliveries',
    defaultChannel: 'nc-routine',
    bySeverity: true,
  },
  {
    id: 'critical-case',
    label: 'New critical incident',
    title: 'New critical incident',
    shows: ['Incident no.', 'Customer', 'Title', 'Policy', 'Detected', 'Assignee'],
    button: 'Open incident',
    opens: '#/case/<incident-no>',
    defaultChannel: 'nc-urgent',
    bySeverity: false,
  },
  {
    id: 'sla-risk',
    label: 'Incident near SLA breach',
    title: 'Incident near SLA breach',
    shows: ['Incident no.', 'Customer', 'Severity', 'Title', 'Assignee', 'Time left'],
    button: 'Open incident',
    opens: '#/case/<incident-no>',
    defaultChannel: 'nc-urgent',
    bySeverity: true,
  },
  {
    id: 'mail-failed',
    label: 'Email failed to send',
    title: 'Email to customer failed to send',
    shows: ['Incident no.', 'Customer', 'Severity', 'Mail sender', 'Cause'],
    button: 'View and resend',
    opens: '#/deliveries',
    defaultChannel: 'nc-routine',
    bySeverity: true,
  },
  {
    id: 'source-silent',
    label: 'Log source went silent',
    title: 'Log source stopped sending logs',
    shows: ['Customer', 'Log source', 'Resource group', 'Last sent', 'Silence threshold'],
    button: 'View log sources',
    opens: '#/sources',
    defaultChannel: 'nc-routine',
    bySeverity: false,
  },
  {
    id: 'flow-stuck',
    label: 'Flow stuck',
    title: 'Event pipeline stuck',
    shows: ['Customer', 'Pipeline', 'Stuck since', 'Error', 'Alerts waiting'],
    button: 'View flow status',
    opens: '#/flow',
    defaultChannel: 'nc-urgent',
    bySeverity: false,
  },
  {
    id: 'report-late',
    label: 'Report overdue',
    title: 'Report past its due date',
    shows: ['Customer', 'Report plan', 'Period', 'Due', 'Still missing'],
    button: 'Open report edition',
    opens: '#/reports',
    defaultChannel: 'nc-report',
    bySeverity: false,
  },
  {
    id: 'connection-down',
    label: 'Connection down',
    title: 'External connection down',
    shows: ['System', 'Down since', 'Error', 'IM2 areas affected'],
    button: 'Open Admin Console',
    opens: '#/admin',
    defaultChannel: 'nc-urgent',
    bySeverity: false,
  },
  {
    /* The old system never said a token had run out. Sent 30, 7 and 1 days before, for connections and API keys. */
    id: 'secret-expiring',
    label: 'Key expiring soon',
    title: 'Key expiring soon',
    shows: ['System or key', 'Key type', 'Expires', 'Last set by', 'IM2 areas that will be affected'],
    button: 'Replace key',
    opens: '#/admin',
    defaultChannel: 'nc-routine',
    bySeverity: false,
  },
];
export const notifyEventOf = (id: NotifyEventId) => NOTIFY_EVENTS.find((e) => e.id === id) as NotifyEventDef;

/* Event X goes to channel Y, for every customer or a chosen list, optionally only from a minimum severity. */
export interface NotifyRoute {
  id: string;
  event: NotifyEventId;
  channelId: string;
  customers: 'all' | string[];
  /* null: every severity. Always null for an event without one (bySeverity false). */
  minSeverity: Severity | null;
  enabled: boolean;
}
/* saveNotifyRoutes gives a route without an id a new one. */
export type NotifyRouteInput = Omit<NotifyRoute, 'id'> & { id?: string };

const severityReaches = (severity: Severity, min: Severity) => SEVERITY_ORDER.indexOf(severity) <= SEVERITY_ORDER.indexOf(min);

/* The routes on for this event, customer (null: not from one customer) and severity (null: the event has none). */
export function routesFor(routes: NotifyRoute[], event: NotifyEventId, customerId: string | null, severity: Severity | null): NotifyRoute[] {
  return routes.filter(
    (r) =>
      r.enabled &&
      r.event === event &&
      (r.customers === 'all' || (customerId !== null && r.customers.includes(customerId))) &&
      (r.minSeverity === null || (severity !== null && severityReaches(severity, r.minSeverity))),
  );
}

/* Where it is actually posted: each switched-on channel once, however many routes lead there. */
export function channelsFor(routes: NotifyRoute[], channels: NotifyChannel[], event: NotifyEventId, customerId: string | null, severity: Severity | null): NotifyChannel[] {
  const ids = new Set(routesFor(routes, event, customerId, severity).map((r) => r.channelId));
  return channels.filter((c) => c.enabled && ids.has(c.id));
}

/* Prototype only, like simulateCheck. */
export function simulatePost(c: NotifyChannel, fault: string | null, now: number): { at: number; ok: boolean; text: string } {
  if (fault) return { at: now, ok: false, text: fault };
  return { at: now, ok: true, text: c.kind === 'teams' ? `Sent a test card to ${c.name}` : `Sent a test email to ${c.address}` };
}

export const NOTIFY_CHANNELS: NotifyChannel[] = [
  { id: 'nc-urgent', kind: 'teams', name: 'SOC · แจ้งด่วน', enabled: true, setAt: NOW - 3 * DAY, setBy: 'นิดา ส.', lastPost: { at: NOW - 25 * MIN, ok: true, text: 'New critical incident INC-26-04892 · มณีรัตน์ ฮอสปิทัล' } },
  { id: 'nc-routine', kind: 'teams', name: 'SOC · งานประจำ', enabled: true, setAt: NOW - 120 * DAY, setBy: 'นิดา ส.', lastPost: { at: NOW - 4 * MIN, ok: true, text: 'New question from customer INC-26-04871 · วารี ประกันภัย' } },
  /* Its last post failed: the webhook was removed on the Teams side. It fails until a new webhook is set. */
  { id: 'nc-report', kind: 'teams', name: 'Report Team', enabled: true, setAt: NOW - 5 * DAY, setBy: 'นิดา ส.', lastPost: { at: NOW - 2 * HOUR - 10 * MIN, ok: false, text: '410 Gone: Teams deleted this webhook' } },
  { id: 'nc-mailbox', kind: 'mailbox', name: 'SOC team mailbox', address: 'soc-team@im2.example', enabled: true, setAt: NOW - 400 * DAY, setBy: 'System', lastPost: { at: NOW - 70 * MIN, ok: true, text: 'New question for INC-26-04866 (customer: ภูผา พลังงาน)' } },
];

const route = (id: string, event: NotifyEventId, channelId: string, customers: 'all' | string[] = 'all', minSeverity: Severity | null = null, enabled = true): NotifyRoute => ({ id, event, channelId, customers, minSeverity, enabled });

/* One default route per event, the mailbox copies of soc-dashboard B9.3, and a few customer-specific ones. */
export const NOTIFY_ROUTES: NotifyRoute[] = [
  route('nr-01', 'customer-reply', 'nc-routine'),
  route('nr-02', 'customer-reply', 'nc-mailbox'),
  route('nr-03', 'customer-close', 'nc-routine'),
  route('nr-04', 'customer-close', 'nc-mailbox'),
  route('nr-05', 'mail-held', 'nc-routine'),
  route('nr-06', 'critical-case', 'nc-urgent'),
  route('nr-07', 'sla-risk', 'nc-routine'),
  route('nr-08', 'mail-failed', 'nc-routine'),
  route('nr-09', 'source-silent', 'nc-routine'),
  route('nr-10', 'flow-stuck', 'nc-urgent'),
  route('nr-11', 'report-late', 'nc-report'),
  route('nr-12', 'connection-down', 'nc-urgent'),
  route('nr-13', 'secret-expiring', 'nc-routine'),
  /* วารี ประกันภัย has the tightest SLA: its high and critical cases also go to the urgent channel. */
  route('nr-14', 'sla-risk', 'nc-urgent', ['wri'], 'high'),
  route('nr-15', 'customer-reply', 'nc-urgent', ['wri'], 'critical'),
  /* The hospital wants a written trail of its critical cases. */
  route('nr-16', 'critical-case', 'nc-mailbox', ['mnr']),
  /* Switched off while ทะเลใต้ รีเทล moves mail servers, so the urgent channel is not flooded. */
  route('nr-17', 'mail-failed', 'nc-urgent', ['tlt'], null, false),
];

/* ---------- Keys for other systems ---------- */

/* What a key may do, from soc-dashboard A5. A key sees only its customers: anything outside them is answered as not
   found, never as forbidden (A5.2). */
export type ApiScope = 'incidents:read' | 'incidents:create' | 'violations:read' | 'violations:link' | 'ioc:read';
export const API_SCOPES: { id: ApiScope; label: string; allows: string }[] = [
  { id: 'incidents:read', label: 'Read incidents', allows: 'Search and read incidents of the customers this key can see' },
  { id: 'incidents:create', label: 'Create incidents', allows: 'Create new incidents; IM2 assigns the incident no. in the same step' },
  { id: 'violations:read', label: 'Read violations', allows: 'Search and read violations and see which violation is linked to which incident' },
  { id: 'violations:link', label: 'Link violations to incidents', allows: 'Link violations to existing incidents' },
  { id: 'ioc:read', label: 'Read IoC', allows: 'Read the IoC list, which is shared and not split by customer' },
];

/* One key per calling system, never shared (ภ3). The key itself is shown once, when it is made; IM2 keeps only its
   first characters (keyPrefix) so people can tell keys apart. */
export interface ApiClient {
  id: string;
  /* The system that calls. */
  name: string;
  /* The account id of the person responsible for it. */
  owner: string;
  purpose: string;
  customers: 'all' | string[];
  scopes: ApiScope[];
  /* The current key's first characters, e.g. "im2_k7Qx". */
  keyPrefix: string;
  createdAt: number;
  createdBy: string;
  /* When the system loses access. null: never. */
  expiresAt: number | null;
  /* Calls per minute; more are refused. */
  rateLimit: number;
  lastUsed: { at: number; ip: string; route: string } | null;
  /* Someone confirmed the key is still needed though nothing has called it; restarts the unused clock. */
  keptAt?: number;
  calls24h: number;
  /* Refused in the last 24 hours: wrong scope, outside its customers, over the rate limit, or an ended key. */
  denied24h: number;
  /* Revoked is final: no undo, no reopening. */
  revoked: { at: number; by: string; note: string } | null;
  /* After a rotation the earlier key keeps working until oldUntil, so the caller can switch without a gap. */
  rotation: { oldPrefix: string; oldUntil: number } | null;
}

export type ApiClientInput = Pick<ApiClient, 'name' | 'owner' | 'purpose' | 'customers' | 'scopes' | 'rateLimit' | 'expiresAt'>;
export type ApiClientPatch = Partial<ApiClientInput>;

export const RATE_LIMIT_MAX = 1200;
export const ROTATE_OVERLAP_MAX_H = 168;

/* Why these settings cannot be saved, in words; null when they can. The owner is checked by the store. */
export function apiClientProblem(input: ApiClientInput, clients: ApiClient[], now = Date.now(), selfId?: string): string | null {
  const name = input.name.trim();
  if (!name) return 'Enter the name of the system that will use the key.';
  if (clients.some((c) => c.id !== selfId && !c.revoked && c.name.trim().toLowerCase() === name.toLowerCase())) return `“${name}” already has an active key. Each system gets one key.`;
  if (!input.purpose.trim()) return 'Say what this system uses the key for.';
  if (!input.scopes.length) return 'Choose at least one thing this key can do.';
  if (input.customers !== 'all' && !input.customers.length) return 'Choose at least one customer, or choose All customers.';
  if (!Number.isInteger(input.rateLimit) || input.rateLimit < 1 || input.rateLimit > RATE_LIMIT_MAX) return `Rate limit must be 1 to ${RATE_LIMIT_MAX.toLocaleString()} calls per minute.`;
  if (input.expiresAt !== null && input.expiresAt <= now) return 'Expiry date must be in the future.';
  return null;
}

export type ApiClientState = 'revoked' | 'expired' | 'rotating' | 'expiring' | 'unused' | 'active';
export const API_CLIENT_STATE_LABEL: Record<ApiClientState, string> = {
  revoked: 'Revoked',
  expired: 'Expired',
  rotating: 'Rotating',
  expiring: 'Expiring soon',
  unused: `Unused ${UNUSED_DAYS} days+`,
  active: 'Active',
};
export const API_CLIENT_STATE_TONE: Record<ApiClientState, Tone> = { revoked: 'gray', expired: 'red', rotating: 'blue', expiring: 'amber', unused: 'amber', active: 'green' };

export const oldKeyLive = (c: ApiClient, now = Date.now()) => !c.revoked && !!c.rotation && c.rotation.oldUntil > now;

export function apiClientState(c: ApiClient, now = Date.now()): ApiClientState {
  if (c.revoked) return 'revoked';
  const e = expiry(c.expiresAt, now);
  if (e === 'expired') return 'expired';
  if (oldKeyLive(c, now)) return 'rotating';
  if (e === 'expiring') return 'expiring';
  if (Math.max(c.lastUsed?.at ?? c.createdAt, c.keptAt ?? 0) < now - UNUSED_DAYS * DAY) return 'unused';
  return 'active';
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
/* A new key. The secret goes to the screen once; only the prefix is kept. */
export function newApiKey(): { secret: string; prefix: string } {
  const body = Array.from(crypto.getRandomValues(new Uint8Array(40)), (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join('');
  return { secret: `im2_${body}`, prefix: `im2_${body.slice(0, 4)}` };
}

export const API_CLIENTS: ApiClient[] = [
  {
    id: 'key-ppe-soar',
    name: 'Cyware SOAR ของภูผา พลังงาน',
    owner: 'a-orathai',
    purpose: 'Playbook ของ Cyware สร้าง Incident จาก alert ของภูผา พลังงาน และผูก Violation ที่เกี่ยวข้อง',
    customers: ['ppe'],
    scopes: ['incidents:create', 'violations:link'],
    keyPrefix: 'im2_k7Qx',
    createdAt: NOW - 9 * DAY,
    createdBy: 'นิดา ส.',
    expiresAt: NOW + 356 * DAY,
    rateLimit: 120,
    lastUsed: { at: NOW - 1 * MIN, ip: '10.40.2.17', route: 'POST /api/v1/incidents' },
    calls24h: 1842,
    denied24h: 3,
    revoked: null,
    rotation: null,
  },
  {
    /* Rotated yesterday: the old key still works for 20 more hours while Cyware switches. */
    id: 'key-kkf-soar',
    name: 'Cyware SOAR ของคลังข้าว ฟู้ดส์',
    owner: 'a-orathai',
    purpose: 'Playbook ของ Cyware สร้าง Incident จาก alert ของคลังข้าว ฟู้ดส์ และผูก Violation ที่เกี่ยวข้อง',
    customers: ['kkf'],
    scopes: ['incidents:read', 'incidents:create', 'violations:link'],
    keyPrefix: 'im2_Rm4d',
    createdAt: NOW - 160 * DAY,
    createdBy: 'นิดา ส.',
    expiresAt: NOW + 205 * DAY,
    rateLimit: 120,
    lastUsed: { at: NOW - 6 * MIN, ip: '10.40.2.21', route: 'POST /api/v1/incidents/INC-26-04877/violations' },
    calls24h: 964,
    denied24h: 0,
    revoked: null,
    rotation: { oldPrefix: 'im2_9wTe', oldUntil: NOW + 20 * HOUR },
  },
  {
    id: 'key-wri-powerbi',
    name: 'Power BI ของวารี ประกันภัย',
    owner: 'a-nida',
    purpose: 'แดชบอร์ดผู้บริหารของวารี ประกันภัย ดึงจำนวนเคสและเวลาปิดเคสทุกเช้า',
    customers: ['wri'],
    scopes: ['incidents:read'],
    keyPrefix: 'im2_Pb2v',
    createdAt: NOW - 13 * DAY,
    createdBy: 'นิดา ส.',
    expiresAt: NOW + 12 * DAY,
    rateLimit: 30,
    lastUsed: { at: NOW - 3 * HOUR - 20 * MIN, ip: '203.0.113.58', route: 'GET /api/v1/incidents' },
    calls24h: 48,
    denied24h: 0,
    revoked: null,
    rotation: null,
  },
  {
    /* Nobody has called with it for 97 days, and its owner has not signed in for as long. */
    id: 'key-monthly-script',
    name: 'สคริปต์สรุปเคสรายเดือน',
    owner: 'a-kittipong',
    purpose: 'สคริปต์บนเครื่องหัวหน้ากะ ดึงเคสทั้งเดือนไปทำตารางสรุปใน Excel',
    customers: 'all',
    scopes: ['incidents:read', 'violations:read'],
    keyPrefix: 'im2_Hs8n',
    createdAt: NOW - 240 * DAY,
    createdBy: 'นิดา ส.',
    expiresAt: null,
    rateLimit: 60,
    lastUsed: { at: NOW - 97 * DAY, ip: '10.30.4.12', route: 'GET /api/v1/incidents' },
    calls24h: 0,
    denied24h: 0,
    revoked: null,
    rotation: null,
  },
  {
    id: 'key-n8n-trial',
    name: 'n8n ทดลอง',
    owner: 'a-pakin',
    purpose: 'ทดลองส่งสรุปเคสเข้ากลุ่ม LINE ของทีม',
    customers: 'all',
    scopes: ['incidents:read', 'ioc:read'],
    keyPrefix: 'im2_Ze3c',
    createdAt: NOW - 45 * DAY,
    createdBy: 'นิดา ส.',
    expiresAt: NOW + 45 * DAY,
    rateLimit: 30,
    lastUsed: { at: NOW - 10 * DAY - 1 * HOUR, ip: '10.20.1.31', route: 'GET /api/v1/incidents' },
    calls24h: 0,
    denied24h: 7,
    revoked: { at: NOW - 10 * DAY, by: 'นิดา ส.', note: 'คีย์ติดไปในไฟล์ export ของ workflow ที่แชร์ในกลุ่มแชต ถ้าจะใช้ต่อให้ขอคีย์ใหม่' },
    rotation: null,
  },
];

/* ---------- IM2's own health (read only) ---------- */

export interface SystemNode {
  id: string;
  name: string;
  roles: ('api' | 'worker')[];
  up: boolean;
  version: string;
  upSince: number;
  /* Percent used. */
  cpu: number;
  memory: number;
  disk: number;
}
export type QueueId = 'ingest' | 'report' | 'notify' | 'periodic';
export interface JobQueue {
  id: QueueId;
  label: string;
  /* What its jobs do, in a few words. */
  does: string;
  waiting: number;
  running: number;
  failed24h: number;
  /* How long the oldest waiting job has waited; null when nothing waits. */
  oldestWaitingMs: number | null;
  workers: number;
}
export interface SystemHealth {
  at: number;
  nodes: SystemNode[];
  queues: JobQueue[];
  db: {
    cluster: string;
    /* Patroni picks the leader; replicas follow with a lag. */
    leader: string;
    replicas: { name: string; lagMs: number }[];
    lastBackup: { at: number; ok: boolean; bytes: number; tookMs: number };
  };
  app: { version: string; builtAt: number; deployedAt: number; deployedBy: string };
}

/* Load at or above these reads as a warning, then as a problem. */
export const LOAD_WARN = 80;
export const LOAD_BAD = 90;
export const loadTone = (percent: number): Tone => (percent >= LOAD_BAD ? 'red' : percent >= LOAD_WARN ? 'amber' : 'green');

const DEPLOYED_AT = NOW - 3 * DAY - 5 * HOUR;
const VERSION = '2.7.3';

/* The same `now` always gives the same numbers; they move from one minute to the next, so a page that re-reads it
   with useNow looks live. */
export function systemAt(now = Date.now()): SystemHealth {
  const t = Math.floor(now / MIN);
  const wiggle = (seed: number, span: number) => (((t * 7919 + seed * 104729) % 1000) / 1000) * span;
  const at = (n: number, base: number, cpu: number, mem: number, disk: number, upSince: number): SystemNode => ({
    id: `app-0${n}`,
    name: `im2-app-0${n}`,
    roles: ['api', 'worker'],
    up: true,
    version: VERSION,
    upSince,
    cpu: Math.round(cpu + wiggle(base, 14)),
    memory: Math.round(mem + wiggle(base + 1, 4)),
    disk,
  });
  const backup = new Date(now);
  backup.setHours(2, 0, 0, 0);
  if (backup.getTime() > now) backup.setDate(backup.getDate() - 1);
  return {
    at: now,
    nodes: [
      at(1, 1, 31, 58, 47, DEPLOYED_AT),
      at(2, 2, 27, 55, 49, DEPLOYED_AT),
      /* Attachments and generated PDFs pile up on this one's disk. */
      at(3, 3, 38, 63, 86, NOW - 2 * DAY - 4 * HOUR),
    ],
    queues: [
      { id: 'ingest', label: 'Ingest', does: 'Takes alerts from Cyware and pulls Violations from Securonix', waiting: Math.round(wiggle(4, 6)), running: 4, failed24h: 2, oldestWaitingMs: 2000 + Math.round(wiggle(5, 3000)), workers: 6 },
      { id: 'report', label: 'Reports', does: 'Builds incident PDFs and report editions', waiting: 0, running: 1, failed24h: 0, oldestWaitingMs: null, workers: 2 },
      /* A small backlog: Report Team's webhook keeps failing and its retries wait their turn. */
      { id: 'notify', label: 'Notify', does: 'Sends Teams cards, team emails and bell notifications', waiting: 37 + (t % 5), running: 2, failed24h: 5, oldestWaitingMs: 3 * MIN + 40_000 + (t % 5) * 1000, workers: 2 },
      { id: 'periodic', label: 'Scheduled', does: 'Checks connections, checks for silent log sources and pulls daily log volume', waiting: 0, running: 0, failed24h: 0, oldestWaitingMs: null, workers: 1 },
    ],
    db: {
      cluster: 'im2-pg',
      leader: 'pg-01',
      replicas: [
        { name: 'pg-02', lagMs: 120 + Math.round(wiggle(6, 200)) },
        { name: 'pg-03', lagMs: 900 + Math.round(wiggle(7, 900)) },
      ],
      lastBackup: { at: backup.getTime(), ok: true, bytes: 18.4 * 1024 ** 3, tookMs: 14 * MIN + 32_000 },
    },
    app: { version: VERSION, builtAt: DEPLOYED_AT - 6 * HOUR, deployedAt: DEPLOYED_AT, deployedBy: 'นิดา ส.' },
  };
}

/* ---------- The admin change log ---------- */

export type AdminEventKind =
  | 'connection-tested'
  | 'connection-secret'
  | 'connection-enabled'
  | 'connection-disabled'
  | 'connection-saved'
  | 'notify-tested'
  | 'notify-webhook'
  | 'notify-channel-saved'
  | 'notify-channel-removed'
  | 'notify-routes-saved'
  | 'key-created'
  | 'key-rotated'
  | 'key-updated'
  | 'key-kept'
  | 'key-old-ended'
  | 'key-revoked';

export const ADMIN_EVENT_LABEL: Record<AdminEventKind, string> = {
  'connection-tested': 'Tested connection',
  'connection-secret': 'Replaced connection key',
  'connection-enabled': 'Turned on connection',
  'connection-disabled': 'Turned off connection',
  'connection-saved': 'Edited connection',
  'notify-tested': 'Tested alert channel',
  'notify-webhook': 'Replaced webhook',
  'notify-channel-saved': 'Saved alert channel',
  'notify-channel-removed': 'Deleted alert channel',
  'notify-routes-saved': 'Saved alert routes',
  'key-created': 'Issued key',
  'key-rotated': 'Rotated key',
  'key-updated': 'Edited key',
  'key-kept': 'Confirmed key still in use',
  'key-old-ended': 'Ended old key',
  'key-revoked': 'Revoked key',
};

/* Newest first. `actor` is a short name, as on cases. `targetId` is the connection, channel or key id (null for the
   route list); `targetLabel` is its name at the time. `detail` never holds a secret. */
export interface AdminEvent {
  id: string;
  at: number;
  actor: string;
  kind: AdminEventKind;
  targetId: string | null;
  targetLabel: string;
  detail: string;
}

const ev = (n: number, at: number, kind: AdminEventKind, targetId: string | null, targetLabel: string, detail: string): AdminEvent => ({
  id: `AD-${String(n).padStart(4, '0')}`,
  at,
  actor: 'นิดา ส.',
  kind,
  targetId,
  targetLabel,
  detail,
});

export const ADMIN_EVENTS: AdminEvent[] = [
  ev(15, NOW - 2 * HOUR - 5 * MIN, 'notify-tested', 'nc-report', 'Report Team', 'Failed: 410 Gone: Teams deleted this webhook'),
  ev(14, NOW - 2 * HOUR - 40 * MIN, 'connection-tested', 'cx-alienvault', 'AlienVault', 'Failed: 401 Unauthorized'),
  ev(13, NOW - 28 * HOUR, 'key-rotated', 'key-kkf-soar', 'Cyware SOAR ของคลังข้าว ฟู้ดส์', 'New key im2_Rm4d · old key im2_9wTe works for 48 more hours'),
  ev(12, NOW - 2 * DAY - 3 * HOUR, 'connection-tested', 'cx-usage', 'Securonix Usage', 'Passed · 588 ms'),
  ev(11, NOW - 3 * DAY, 'notify-webhook', 'nc-urgent', 'SOC · แจ้งด่วน', 'Set a new webhook; moved to a channel in the SOC 24x7 team'),
  ev(10, NOW - 4 * DAY, 'key-updated', 'key-ppe-soar', 'Cyware SOAR ของภูผา พลังงาน', 'Can do: Create incidents → Create incidents, Link violations to incidents'),
  ev(9, NOW - 5 * DAY + 10 * MIN, 'notify-routes-saved', null, 'Alert routes', 'Report overdue → Report Team instead of SOC · งานประจำ'),
  ev(8, NOW - 5 * DAY, 'notify-channel-saved', 'nc-report', 'Report Team', 'Added Microsoft Teams channel'),
  ev(7, ABUSEIPDB_OFF, 'connection-disabled', 'cx-abuseipdb', 'AbuseIPDB', 'บัญชีฟรีเกินโควตา 1,000 ครั้งต่อวันบ่อย ปิดไว้จนกว่าสัญญาแบบเสียเงินจะเริ่ม ระหว่างนี้เคสไม่มีคะแนน AbuseIPDB'),
  ev(6, NOW - 8 * DAY, 'connection-secret', 'cx-f5-tlt', 'F5 ของทะเลใต้ รีเทล', 'Set a new API token · Expires ' + fmtDate(NOW + 82 * DAY)),
  ev(5, NOW - 8 * DAY - 15 * MIN, 'connection-saved', 'cx-f5-tlt', 'F5 ของทะเลใต้ รีเทล', 'URL https://tlt-old.console.f5xc.example/api → https://tlt.console.f5xc.example/api'),
  ev(4, NOW - 9 * DAY, 'key-created', 'key-ppe-soar', 'Cyware SOAR ของภูผา พลังงาน', 'Create incidents · ภูผา พลังงาน · 120 calls/min'),
  ev(3, NOW - 10 * DAY, 'key-revoked', 'key-n8n-trial', 'n8n ทดลอง', 'คีย์ติดไปในไฟล์ export ของ workflow ที่แชร์ในกลุ่มแชต ถ้าจะใช้ต่อให้ขอคีย์ใหม่'),
  ev(2, NOW - 11 * DAY, 'connection-secret', 'cx-keycloak', 'Keycloak', 'Set a new client secret · Expires ' + fmtDate(NOW + 169 * DAY)),
  ev(1, NOW - 13 * DAY, 'key-created', 'key-wri-powerbi', 'Power BI ของวารี ประกันภัย', 'Read incidents · วารี ประกันภัย · 30 calls/min · expires ' + fmtDate(NOW + 12 * DAY)),
];


/* ---------- Each analyst's Securonix token (requirement 14) ---------- */

/* Each SOC account keeps its own token, so a case closed on Securonix is closed in that person's name. The value is
   write-only. Customer accounts never have one. */
export interface SecuronixToken {
  setAt: number;
  expiresAt: number;
  lastUsedAt: number | null;
  lastCheck: { at: number; ok: boolean; text: string } | null;
}

export type TokenState = 'none' | 'expired' | 'expiring' | 'ok';
export const TOKEN_STATE_LABEL: Record<TokenState, string> = { none: 'No token yet', expired: 'Token expired', expiring: 'Token expiring soon', ok: 'Working' };
export const TOKEN_STATE_TONE: Record<TokenState, Tone> = { none: 'gray', expired: 'red', expiring: 'amber', ok: 'green' };

export const tokenState = (token: SecuronixToken | null | undefined, now = Date.now()): TokenState => (token ? expiry(token.expiresAt, now) : 'none');

/* By account id; an account that is missing has no token. */
export const SECURONIX_TOKENS: Record<string, SecuronixToken> = {
  'a-nida': { setAt: NOW - 40 * DAY, expiresAt: NOW + 325 * DAY, lastUsedAt: NOW - 2 * HOUR, lastCheck: { at: NOW - 40 * DAY, ok: true, text: 'Securonix accepts this token; can close incidents as nida.s' } },
  /* Expired two days ago: closing a case on Securonix fails for him until he sets a new one. */
  'a-korn': { setAt: NOW - 367 * DAY, expiresAt: NOW - 2 * DAY, lastUsedAt: NOW - 3 * DAY, lastCheck: { at: NOW - 2 * DAY + 3 * HOUR, ok: false, text: '401 Unauthorized: Token expired' } },
  'a-thanaphon': { setAt: NOW - 359 * DAY, expiresAt: NOW + 6 * DAY, lastUsedAt: NOW - 7 * HOUR, lastCheck: { at: NOW - 359 * DAY, ok: true, text: 'Securonix accepts this token; can close incidents as thanaphon.r' } },
  'a-pakin': { setAt: NOW - 120 * DAY, expiresAt: NOW + 245 * DAY, lastUsedAt: NOW - 2 * DAY, lastCheck: null },
  'a-kittipong': { setAt: NOW - 300 * DAY, expiresAt: NOW + 65 * DAY, lastUsedAt: NOW - 98 * DAY, lastCheck: null },
};

/* Prototype only: the name Securonix knows the person by. */
export const securonixUser = (email: string) => email.split('@')[0];

/* Prototype only: what the far side answers until the secret or webhook is replaced, by connection or channel id. */
export const FAULTS: Record<string, string> = {
  'cx-alienvault': '401 Unauthorized',
  'nc-report': '410 Gone: Teams deleted this webhook',
};

/* ---------- What needs an admin now ---------- */

/* A queue whose oldest job has waited this long is backing up. */
export const QUEUE_WAIT_WARN_MS = 2 * MIN;

export type AttentionKind = 'connection' | 'channel' | 'key' | 'node' | 'queue';
export interface Attention {
  kind: AttentionKind;
  id: string;
  /* The thing, by name. */
  label: string;
  /* What is wrong, in words. */
  problem: string;
  tone: Tone;
  /* The IM2 places that stop working or go stale because of it. */
  breaks: { label: string; href: string }[];
}

/* One list behind the console's "Needs attention" and the sidebar number, so the two never disagree. Worst first. */
export function adminAttention(
  input: { connections: Connection[]; notifyChannels: NotifyChannel[]; notifyRoutes: NotifyRoute[]; apiClients: ApiClient[] },
  now = Date.now(),
): Attention[] {
  const out: Attention[] = [];
  for (const c of input.connections) {
    const state = connectionState(c, now);
    if (state === 'ok' || state === 'off') continue;
    const last = c.checks[0];
    const problem =
      state === 'expired'
        ? `${c.secretLabel} expired`
        : state === 'failing'
          ? `Cannot connect${last ? `: ${last.text}` : ''}`
          : `${c.secretLabel} expires in ${plural(daysLeft(c.secretExpiresAt as number, now), 'day')}`;
    out.push({ kind: 'connection', id: c.id, label: c.name, problem, tone: CONNECTION_STATE_TONE[state], breaks: c.usedBy });
  }
  for (const ch of input.notifyChannels) {
    if (!ch.enabled || !ch.lastPost || ch.lastPost.ok) continue;
    const events = [...new Set(input.notifyRoutes.filter((r) => r.enabled && r.channelId === ch.id).map((r) => notifyEventOf(r.event).label))];
    out.push({
      kind: 'channel',
      id: ch.id,
      label: ch.name,
      problem: `Last post failed: ${ch.lastPost.text}`,
      tone: 'red',
      breaks: events.map((label) => ({ label: `Team alerts: ${label}`, href: '#/admin' })),
    });
  }
  for (const k of input.apiClients) {
    const state = apiClientState(k, now);
    if (state !== 'expired' && state !== 'expiring' && state !== 'unused') continue;
    const problem =
      state === 'expired'
        ? 'Key expired. Calls from the system are refused.'
        : state === 'expiring'
          ? `Key expires in ${plural(daysLeft(k.expiresAt as number, now), 'day')}`
          : `No calls for ${UNUSED_DAYS} days or more`;
    out.push({ kind: 'key', id: k.id, label: k.name, problem, tone: API_CLIENT_STATE_TONE[state], breaks: [] });
  }
  const sys = systemAt(now);
  for (const n of sys.nodes) {
    const worst = Math.max(n.cpu, n.memory, n.disk);
    if (n.up && worst < LOAD_WARN) continue;
    const what = !n.up ? 'Not responding' : n.disk >= LOAD_WARN ? `Disk ${n.disk}% used` : n.memory >= LOAD_WARN ? `Memory ${n.memory}% used` : `CPU ${n.cpu}%`;
    out.push({ kind: 'node', id: n.id, label: n.name, problem: what, tone: !n.up ? 'red' : loadTone(worst), breaks: [] });
  }
  for (const q of sys.queues) {
    if (q.oldestWaitingMs === null || q.oldestWaitingMs < QUEUE_WAIT_WARN_MS) continue;
    out.push({ kind: 'queue', id: q.id, label: `${q.label} queue`, problem: `${plural(q.waiting, 'job')} waiting; oldest has waited ${Math.round(q.oldestWaitingMs / MIN)} min`, tone: 'amber', breaks: [] });
  }
  const rank = (t: Tone) => (t === 'red' ? 0 : t === 'amber' ? 1 : 2);
  return out.sort((a, b) => rank(a.tone) - rank(b.tone));
}
