import { fmtDateTime, fmtTime, plural, slaOf, violationState } from './lib';
import { CUSTOMERS } from './mock';
import { aggregateWindow, effectiveRule, samePolicy } from './policies';
import { DAY, HOUR, MIN, dayStartOf, daySummary, eventsAt, sourceStatus, thresholdOf, type SourceStatus } from './sources';
import type {
  Customer,
  Incident,
  LogSource,
  PolicyAction,
  PolicyDefaultUse,
  PolicyRule,
  PolicySeen,
  ReportAdviceItem,
  ReportCadence,
  ReportFormat,
  ReportInputs,
  ReportIntelItem,
  ReportIssue,
  ReportLanguage,
  ReportPeriodPick,
  ReportPlan,
  ReportSectionId,
  ReportSectionSlot,
  ReportSendMode,
  Severity,
  Status,
  Violation,
  ViolationSeverity,
  WafLink,
} from './types';

/* Reports: recurring documents for each customer, built from the same data the other pages show. The old system had a
   generator per customer that an analyst ran by hand each morning and then patched: typed-in numbers, TP/FP columns that
   could not add up, hours spread evenly when data was missing, Word values found by search-and-replace. Here a plan
   picks sections from one catalogue, every period that ends becomes an issue, and every number is worked out from the
   store, so a report cannot disagree with Log Source, Auto Incident Policy or the cases. */

const NOW = Date.now();

export const REPORT_CADENCE_LABEL: Record<ReportCadence, string> = { daily: 'Daily', monthly: 'Monthly' };
export const REPORT_FORMAT_LABEL: Record<ReportFormat, string> = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel' };
export const REPORT_LANGUAGE_LABEL: Record<ReportLanguage, string> = { th: 'Thai', en: 'English' };
export const REPORT_SEND_MODE_LABEL: Record<ReportSendMode, string> = { review: 'Review before sending', auto: 'Send as soon as built' };
/* What an empty hour or day says in the document. It is never filled with an average. */
export const NO_DATA_LABEL = 'No data';

/* ---------- Sections ---------- */

export interface ReportSectionDef {
  label: string;
  labelEn: string;
  /* auto: built from the system's data. manual: written by a person. */
  fill: 'auto' | 'manual';
  /* A required manual section must be written before the issue can go out; an empty optional one is left out. */
  required: boolean;
  /* Always first and always on. */
  fixed: boolean;
  cadences: ReportCadence[];
  formats: ReportFormat[];
}

const BOTH: ReportCadence[] = ['daily', 'monthly'];
const DOC: ReportFormat[] = ['pdf', 'docx'];
const auto = (label: string, labelEn: string, cadences = BOTH, formats = DOC): ReportSectionDef => ({ label, labelEn, fill: 'auto', required: false, fixed: false, cadences, formats });

/* In the order a new plan lists them. */
export const SECTION_CATALOGUE: Record<ReportSectionId, ReportSectionDef> = {
  cover: { label: 'ปกและเกี่ยวกับเอกสาร', labelEn: 'Cover and document control', fill: 'auto', required: false, fixed: true, cadences: BOTH, formats: ['pdf', 'docx', 'xlsx'] },
  sources: auto('สถานะ Log Source', 'Log source status'),
  volume: auto('ปริมาณ log (EPS และ GB)', 'Log volume (EPS and GB)'),
  alerts: auto('Alert จาก SIEM ตาม Policy', 'SIEM alerts by policy'),
  logins: auto('การเข้าสู่ระบบของผู้ใช้', 'User sign-in activity'),
  cases: auto('เคสในรอบนี้', 'Cases in this period'),
  'open-cases': auto('เคสที่ยังไม่ปิด', 'Cases still open'),
  sla: auto('SLA (MTTD และ MTTR)', 'SLA (MTTD and MTTR)'),
  top: auto('Top 10 ประจำเดือน', 'Monthly top 10', ['monthly']),
  waf: auto('สรุป Web Application Firewall', 'Web application firewall summary'),
  intel: { label: 'Threat Intelligence', labelEn: 'Threat intelligence', fill: 'manual', required: false, fixed: false, cadences: BOTH, formats: DOC },
  advice: { label: 'ข้อสังเกตและคำแนะนำจาก SOC', labelEn: 'SOC observations and recommendations', fill: 'manual', required: true, fixed: false, cadences: BOTH, formats: DOC },
  raw: auto('Alert ดิบแบบรวมกลุ่ม', 'Grouped raw alerts', BOTH, ['xlsx']),
};
export const SECTION_ORDER = Object.keys(SECTION_CATALOGUE) as ReportSectionId[];

export const sectionLabel = (id: ReportSectionId, language: ReportLanguage = 'th') => (language === 'en' ? SECTION_CATALOGUE[id].labelEn : SECTION_CATALOGUE[id].label);
export const sectionAllowed = (id: ReportSectionId, cadence: ReportCadence, format: ReportFormat) =>
  SECTION_CATALOGUE[id].cadences.includes(cadence) && SECTION_CATALOGUE[id].formats.includes(format);

/* Cover first and on, each section once. A saved plan always has this shape. */
export function normalizeSections(slots: ReportSectionSlot[]): ReportSectionSlot[] {
  const rest = slots.filter((s, i) => s.id !== 'cover' && slots.findIndex((x) => x.id === s.id) === i);
  return [{ id: 'cover', on: true }, ...rest];
}

/* ---------- Periods ---------- */

/* Securonix counts in UTC, so a day and a month both start at 07:00 Thai time: the report's EPS is the Log Source page's. */
export function periodOf(cadence: ReportCadence, t: number) {
  if (cadence === 'daily') {
    const start = dayStartOf(t);
    return { start, end: start + DAY };
  }
  const d = new Date(t);
  return { start: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), end: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) };
}

/* The newest period that has ended. */
export const lastEndedPeriod = (cadence: ReportCadence, now = Date.now()) => periodOf(cadence, periodOf(cadence, now).start - 1);

/* An issue is built when its period ends, so the next one comes when the period in progress ends. */
export const nextIssueAt = (plan: ReportPlan, now = Date.now()) => (plan.active ? periodOf(plan.cadence, now).end : null);

const TH_MONTH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const EN_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');

/* "9 ธันวาคม 2569" or "พฤศจิกายน 2569"; English plans get "9 Dec 2026" or "November 2026". */
export function periodLabel(cadence: ReportCadence, periodStart: number, language: ReportLanguage = 'th') {
  const d = new Date(periodStart);
  const [day, month, year] = [d.getDate(), d.getMonth(), d.getFullYear()];
  if (language === 'en') return cadence === 'monthly' ? `${EN_MONTH[month]} ${year}` : `${day} ${EN_MONTH[month].slice(0, 3)} ${year}`;
  return cadence === 'monthly' ? `${TH_MONTH[month]} ${year + 543}` : `${day} ${TH_MONTH[month]} ${year + 543}`;
}

/* The exact window, last minute included: "9 Dec 2026 07:00 – 10 Dec 2026 06:59". */
export const periodRange = (periodStart: number, periodEnd: number) => `${fmtDateTime(periodStart)} – ${fmtDateTime(periodEnd - MIN)}`;

/* As the old reports numbered them: DDMM and the Buddhist year (09122569); a month is MM and the year (112569). */
export function reportNo(cadence: ReportCadence, periodStart: number) {
  const d = new Date(periodStart);
  const tail = `${pad(d.getMonth() + 1)}${d.getFullYear() + 543}`;
  return cadence === 'daily' ? `${pad(d.getDate())}${tail}` : tail;
}

/* รายงานประจำวัน-วารี ประกันภัย-09122569.pdf; an on-demand edition carries its range: …-2026-10-01_2026-12-31.pdf */
export const reportFileName = (plan: ReportPlan, issue: ReportIssue, customer: Customer) => {
  const od = issue.onDemand;
  const p = planFor(plan, issue);
  const tail = od ? `${od.from}_${od.to}` : reportNo(p.cadence, issue.periodStart);
  return `${p.name}-${customer.name}-${tail}.${p.format}`.replace(/[\\/:*?"<>|]/g, '-');
};

/* ---------- Periods picked by a person (IM-29, IM-30) ---------- */

/* A picked period is whole calendar days in Thai time (ICT, UTC+7), whatever zone the browser is in, filtered by when
   an incident was detected. Quarters are calendar quarters: Q1 is January to March. A plan's own editions keep the
   Securonix day (07:00 to 07:00) they always had. */
export const ICT_OFFSET = 7 * HOUR;
export const RANGE_KIND_LABEL: Record<ReportPeriodPick['kind'], string> = { day: 'Day', month: 'Month', quarter: 'Quarter', year: 'Year', custom: 'Custom range' };
export const RANGE_FIELD_TEXT = 'Filtered by incident detect time, Thai time (ICT, UTC+7). The first and last day are both included.';

const isoParts = (iso: string) => iso.split('-').map(Number) as [number, number, number];
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/* Midnight that starts a calendar day in Thai time. */
export const ictDayStart = (iso: string) => {
  const [y, m, d] = isoParts(iso);
  return Date.UTC(y, m - 1, d) - ICT_OFFSET;
};
export const ictIso = (t: number) => new Date(t + ICT_OFFSET).toISOString().slice(0, 10);
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/* [start, end): from midnight of the first day to midnight after the last, so both days are in. */
export const rangeBounds = (pick: Pick<ReportPeriodPick, 'from' | 'to'>) => ({ start: ictDayStart(pick.from), end: ictDayStart(pick.to) + DAY });

export const pickDay = (iso: string): ReportPeriodPick => ({ kind: 'day', from: iso, to: iso });
export const pickMonth = (y: number, m: number): ReportPeriodPick => ({ kind: 'month', from: isoOf(y, m, 1), to: isoOf(y, m, lastDayOf(y, m)) });
export const pickQuarter = (y: number, q: number): ReportPeriodPick => ({ kind: 'quarter', from: isoOf(y, q * 3, 1), to: isoOf(y, q * 3 + 2, lastDayOf(y, q * 3 + 2)) });
export const pickYear = (y: number): ReportPeriodPick => ({ kind: 'year', from: isoOf(y, 0, 1), to: isoOf(y, 11, 31) });

const MON = EN_MONTH.map((m) => m.slice(0, 3));
export const fmtIsoDate = (iso: string) => {
  const [y, m, d] = isoParts(iso);
  return `${d} ${MON[m - 1]} ${y}`;
};
const fmtIsoDateTh = (iso: string) => {
  const [y, m, d] = isoParts(iso);
  return `${d} ${TH_MONTH[m - 1]} ${y + 543}`;
};
/* "1 Oct 2026 00:00", read in Thai time. */
export const fmtIct = (t: number) => {
  const d = new Date(t + ICT_OFFSET);
  return `${fmtIsoDate(ictIso(t))} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
/* "1 Oct 2026 00:00 – 31 Dec 2026 23:59 ICT": the last minute is the last one included. */
export const rangeText = (start: number, end: number) => `${fmtIct(start)} – ${fmtIct(end - MIN)} ICT`;
export const rangeDays = (pick: Pick<ReportPeriodPick, 'from' | 'to'>) => Math.round((ictDayStart(pick.to) - ictDayStart(pick.from)) / DAY) + 1;

/* "Q4 2026", "November 2026", "10 Dec 2026", "1 Nov 2026 – 15 Dec 2026"; Thai plans get Thai months and the Buddhist year. */
export function rangeLabel(pick: ReportPeriodPick, language: ReportLanguage = 'en') {
  const [y, m] = isoParts(pick.from);
  const th = language === 'th';
  if (pick.kind === 'year') return th ? `ปี ${y + 543}` : String(y);
  if (pick.kind === 'quarter') return th ? `ไตรมาส ${Math.floor((m - 1) / 3) + 1}/${y + 543}` : `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
  if (pick.kind === 'month') return th ? `${TH_MONTH[m - 1]} ${y + 543}` : `${EN_MONTH[m - 1]} ${y}`;
  const one = th ? fmtIsoDateTh : fmtIsoDate;
  return pick.from === pick.to ? one(pick.from) : `${one(pick.from)} – ${one(pick.to)}`;
}

/* An on-demand edition reads like a daily one for a single day and like a monthly one, day by day, for anything
   longer. Its file format is the one picked for it. The plan itself is not changed. */
export function planFor(plan: ReportPlan, issue: ReportIssue): ReportPlan {
  const od = issue.onDemand;
  return od ? { ...plan, cadence: od.from === od.to ? 'daily' : 'monthly', format: od.format } : plan;
}

export const issuePeriodText = (plan: ReportPlan, issue: ReportIssue, language: ReportLanguage = 'en') =>
  issue.onDemand ? rangeLabel(issue.onDemand, language) : periodLabel(plan.cadence, issue.periodStart, language);

/* 01102569-31122569 for a picked range, as the old numbers wrote a day. */
export const issueReportNo = (plan: ReportPlan, issue: ReportIssue) => {
  const od = issue.onDemand;
  if (!od) return reportNo(plan.cadence, issue.periodStart);
  const no = (iso: string) => {
    const [y, m, d] = isoParts(iso);
    return `${pad(d)}${pad(m)}${y + 543}`;
  };
  return `${no(od.from)}-${no(od.to)}`;
};

export interface ReportPull {
  /* Every incident detected inside the range, oldest first. */
  incidents: ReportCaseRow[];
  alerts: number;
  /* The nearest incidents just outside the range, which must not be in it. */
  before: ReportCaseRow | null;
  after: ReportCaseRow | null;
}

/* The data pull the document is built from, shown before it is made so the two can be compared. */
export function pullRange(customerId: string, start: number, end: number, ctx: ReportCtx, now = Date.now()): ReportPull {
  const customer = ctx.customers.find((c) => c.id === customerId) as Customer;
  const near = (from: number, to: number) => (from >= now ? [] : casesIn(customer, from, to, ctx, now).rows);
  return {
    incidents: casesIn(customer, start, end, ctx, now).rows,
    alerts: alertsIn(customerId, start, end, ctx).total.fromSiem,
    before: near(start - DAY, start).at(-1) ?? null,
    after: near(end, end + DAY)[0] ?? null,
  };
}

/* The pull as a CSV the reviewer can open next to the document. Times are Thai time. */
export function pullCsv(pull: ReportPull, customer: Customer, start: number, end: number) {
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    `# ${customer.name} (${customer.code}) · ${rangeText(start, end)}`,
    `# ${RANGE_FIELD_TEXT}`,
    `# ${plural(pull.incidents.length, 'incident')} · ${plural(pull.alerts, 'alert')}`,
    ['incident', 'detected_ict', 'severity', 'status', 'title', 'owner'].join(','),
    ...pull.incidents.map((r) => [r.id, fmtIct(r.detectedAt), r.severity, r.status, q(r.title), q(r.assignee ?? '')].join(',')),
  ];
  return `﻿${lines.join('\r\n')}\r\n`;
}

/* Every address on the plan's departments, once. */
export const planEmails = (plan: ReportPlan, customer: Customer) => [
  ...new Set(customer.departments.filter((d) => plan.departmentIds.includes(d.id)).flatMap((d) => d.contacts.map((c) => c.email))),
];

/* ---------- State ---------- */

export type ReportIssueState = 'sent' | 'failed' | 'blocked' | 'input' | 'review';
export const REPORT_STATE_LABEL: Record<ReportIssueState, string> = {
  sent: 'Sent',
  failed: 'Failed to send',
  blocked: 'Incomplete',
  input: 'To write',
  review: 'To review',
};

export type ReportCheckLevel = 'block' | 'warn' | 'info';
export type ReportCheckId = 'manual-empty' | 'waf-error' | 'waf-missing' | 'no-recipient' | 'pending-alerts' | 'sources-stopped' | 'optional-empty' | 'period-open';

/* Each kind of check has one level, and the block ones say which state they hold the issue in. */
export const REPORT_CHECK_KIND: Record<ReportCheckId, { level: ReportCheckLevel; holds: 'blocked' | 'input' | null }> = {
  'manual-empty': { level: 'block', holds: 'input' },
  'waf-error': { level: 'block', holds: 'blocked' },
  'waf-missing': { level: 'block', holds: 'blocked' },
  'no-recipient': { level: 'block', holds: 'blocked' },
  'pending-alerts': { level: 'warn', holds: null },
  'sources-stopped': { level: 'info', holds: null },
  'optional-empty': { level: 'info', holds: null },
  'period-open': { level: 'warn', holds: null },
};

export interface ReportCheck {
  id: ReportCheckId;
  level: ReportCheckLevel;
  text: string;
  sectionId?: ReportSectionId;
  /* Where the cause can be dealt with. For Violations, lib's showPendingViolations(e, customerId) opens the page on it. */
  link?: { href: string; label: string; customerId: string };
}

/* Derived, never stored. A send that failed stays failed until someone retries, whatever the checks say now. */
export function issueState(issue: ReportIssue, checks: ReportCheck[]): ReportIssueState {
  if (issue.sent) return 'sent';
  if (issue.failed) return 'failed';
  const held = checks.map((c) => REPORT_CHECK_KIND[c.id].holds);
  if (held.includes('blocked')) return 'blocked';
  if (held.includes('input')) return 'input';
  return 'review';
}

/* An on-demand edition is due its plan's hours after it was made, not after its period ended. */
export const issueDueAt = (plan: ReportPlan, issue: ReportIssue) => (issue.onDemand ? issue.onDemand.at : issue.periodEnd) + plan.dueHours * HOUR;
/* Separate from the state: an issue in any state but sent can be late. */
export const issueOverdue = (plan: ReportPlan, issue: ReportIssue, now = Date.now()) => !issue.sent && now > issueDueAt(plan, issue);

/* The sidebar's number: every issue whose period has ended and that has not gone out. */
export const reportsToHandle = (issues: ReportIssue[], now = Date.now()) => issues.filter((i) => isWaiting(i, now)).length;
/* An on-demand edition was asked for, so it waits from the moment it is made, even for a period still running. */
export const isWaiting = (issue: ReportIssue, now = Date.now()) => !issue.sent && (Boolean(issue.onDemand) || issue.periodEnd <= now);

/* The previous edition's recommendations, copied as a starting draft. Empty when there is none. */
export function adviceDraft(issue: ReportIssue, issues: ReportIssue[]): ReportAdviceItem[] {
  const prev = issues
    .filter((i) => i.planId === issue.planId && i.periodStart < issue.periodStart && i.inputs.advice.length)
    .sort((a, z) => z.periodStart - a.periodStart)[0];
  return prev ? prev.inputs.advice.map((x) => ({ ...x })) : [];
}

/* ---------- Content ---------- */

/* The store data a report reads. Pass the store's lists as they are. */
export interface ReportCtx {
  customers: Customer[];
  incidents: Incident[];
  sources: LogSource[];
  silenceH: number;
  violations: Violation[];
  policies: PolicyRule[];
  policySeen: PolicySeen[];
  wafLinks: WafLink[];
  /* Default (master) policies and each Site's use of them, so a report counts the rule actually in effect. */
  policyDefaults?: PolicyRule[];
  policyDefaultUse?: PolicyDefaultUse[];
}

/* The rule in effect for a Site: its own first, then the default. */
const ruleIn = (ctx: ReportCtx, customerId: string, policy: string) => effectiveRule(ctx.policies, ctx.policyDefaults ?? [], ctx.policyDefaultUse ?? [], customerId, policy).rule;

export interface ReportCover {
  reportNo: string;
  title: string;
  customerName: string;
  customerCode: string;
  periodStart: number;
  periodEnd: number;
  periodText: string;
  /* The exact window as printed under the period. */
  rangeText: string;
  onDemand: boolean;
  records: { incidents: number; alerts: number } | null;
  language: ReportLanguage;
  format: ReportFormat;
  /* An Excel file gets its cover as a header sheet. */
  sheet: boolean;
  builtAt: number;
  classification: string;
  preparedBy: string;
}

export type ReportSourceStatus = Exclude<SourceStatus, 'off'>;
export interface ReportSourceRow {
  sourceId: string;
  host: string;
  ip: string | null;
  resourceGroup: string;
  product: string;
  /* Daily: how the source did in the period. Monthly: how it is now, as on the Log Source page. */
  status: ReportSourceStatus;
  text: string;
  /* Hours (daily) or days (monthly) with at least one log, out of those since it was first seen. */
  got: number;
  of: number;
}
export interface ReportSources {
  unit: 'hour' | 'day';
  rows: ReportSourceRow[];
  /* The Log Source page's sending count: sources sending normally or with gaps, out of the watched sources. */
  sending: number;
  watched: number;
}

export type ReportVolume =
  | {
      cadence: 'daily';
      /* 24 hours from 07:00. eps is null for an hour with no log at all: it stays empty and reads NO_DATA_LABEL. */
      hours: { at: number; eps: number | null }[];
      emptyHours: number;
      events: number;
      /* Over the whole day, as Log Source reports it. */
      avgEps: number;
      peakEps: number;
      peakAt: number;
      gb: number;
    }
  | {
      cadence: 'monthly';
      days: { at: number; eps: number | null; gb: number | null }[];
      emptyDays: number;
      events: number;
      /* Over the days that had logs. */
      avgEps: number;
      minEps: number;
      maxEps: number;
      gb: number;
    };

export interface ReportAlertCounts {
  fromSiem: number;
  toCases: number;
  ignored: number;
  acked: number;
  pending: number;
}
/* fromSiem = toCases + ignored + acked + pending, on every row and on the total. It replaces the old TP/FP columns. */
export interface ReportAlertRow extends ReportAlertCounts {
  policy: string;
  /* What the Auto Incident Policy says now: its action, 'off' for an inactive rule, null for none. */
  rule: PolicyAction | 'off' | null;
  login: boolean;
}
export interface ReportAlerts {
  rows: ReportAlertRow[];
  total: ReportAlertCounts;
}

export interface ReportCaseRow {
  id: string;
  title: string;
  severity: Severity;
  status: Status;
  detectedAt: number;
  assignee: string | null;
  /* In the prototype's case list, so it can be opened. Cases older than the seed are worked out from the alerts. */
  inList: boolean;
}
export interface ReportCases {
  rows: ReportCaseRow[];
  bySeverity: Record<Severity, number>;
  /* Cases per Policy, most first: what a monthly report prints instead of every row. */
  byPolicy: { policy: string; severity: Severity; cases: number }[];
}

/* Decided cases only: met or missed. Open ones that are still within target count in neither. */
export interface SlaTally {
  met: number;
  missed: number;
  open: number;
  pct: number | null;
}
export type ReportSla =
  | { basis: 'kpi'; closed: number; mttd: number; mttdWithin: number; mttr: number; mttrWithin: number }
  | { basis: 'cases'; mttd: SlaTally; mttr: SlaTally };

export interface ReportTop {
  total: number;
  policies: { policy: string; count: number }[];
  users: { user: string; count: number }[];
  ips: { ip: string; country: string; destination: string; count: number }[];
  resourceGroups: { resourceGroup: string; count: number; pct: number }[];
}

export interface ReportWaf {
  product: string;
  events: number;
  blocked: number;
  topPaths: { path: string; method: string; events: number }[];
  topCountries: { country: string; events: number }[];
  /* Hourly for a day, daily for a month. Adds up to events and blocked. */
  step: 'hour' | 'day';
  trend: { at: number; events: number; blocked: number }[];
}

export interface ReportRawRow {
  start: number;
  end: number;
  severity: ViolationSeverity;
  policy: string;
  threat: string;
  entityKind: 'account' | 'ip';
  entity: string;
  count: number;
}

export interface ReportSectionData {
  cover: ReportCover;
  sources: ReportSources;
  volume: ReportVolume;
  alerts: ReportAlerts;
  logins: ReportAlerts;
  cases: ReportCases;
  'open-cases': { rows: ReportCaseRow[] };
  sla: ReportSla;
  top: ReportTop;
  waf: ReportWaf;
  intel: { items: ReportIntelItem[] };
  advice: { items: ReportAdviceItem[] };
  raw: { rows: ReportRawRow[]; total: number };
}

/* in: printed. off: off in the plan, or not offered for its cadence or format. skipped: left out of this edition.
   empty: a manual section with nothing written. blocked: its data source failed. */
export type ReportSectionUse = 'in' | 'off' | 'skipped' | 'empty' | 'blocked';
export interface ReportSection {
  id: ReportSectionId;
  label: string;
  fill: 'auto' | 'manual';
  use: ReportSectionUse;
}

export interface ReportContent {
  /* Every slot of the plan in order, with what happens to it in this edition. */
  sections: ReportSection[];
  /* Data of the sections that are in (and of empty manual ones), by id. */
  data: Partial<ReportSectionData>;
  checks: ReportCheck[];
  /* On-demand editions only: what went into the document, to compare with the data pull. */
  records: { incidents: number; alerts: number } | null;
}

const ALERT_SECTIONS: ReportSectionId[] = ['alerts', 'logins', 'top', 'raw'];

export function reportContent(basePlan: ReportPlan, issue: ReportIssue, ctx: ReportCtx, now = Date.now()): ReportContent {
  const plan = planFor(basePlan, issue);
  const od = issue.onDemand;
  const customer = ctx.customers.find((c) => c.id === plan.customerId) as Customer;
  const p = { start: issue.periodStart, end: issue.periodEnd };
  const mine = ctx.sources.filter((s) => s.customerId === customer.id);
  const sections: ReportSection[] = [];
  const data: Partial<ReportSectionData> = {};
  const checks: ReportCheck[] = [];
  const check = (id: ReportCheckId, text: string, more: Partial<ReportCheck> = {}) => checks.push({ id, level: REPORT_CHECK_KIND[id].level, text, ...more });
  let alertsMemo: ReportAlerts | undefined;
  const alerts = () => (alertsMemo ??= alertsIn(customer.id, p.start, p.end, ctx));
  let casesMemo: ReportCases | undefined;
  const cases = () => (casesMemo ??= casesIn(customer, p.start, p.end, ctx, now));
  const records = () => ({ incidents: cases().rows.length, alerts: alerts().total.fromSiem });

  for (const slot of normalizeSections(plan.sections)) {
    const id = slot.id;
    const def = SECTION_CATALOGUE[id];
    const label = sectionLabel(id, plan.language);
    const put = (use: ReportSectionUse) => sections.push({ id, label, fill: def.fill, use });
    if (!sectionAllowed(id, plan.cadence, plan.format) || (!slot.on && !def.fixed)) put('off');
    else if (issue.skipped.includes(id) && !def.fixed) put('skipped');
    else if (id === 'intel' || id === 'advice') {
      const items = id === 'intel' ? issue.inputs.intel : issue.inputs.advice;
      if (id === 'intel') data.intel = { items: issue.inputs.intel };
      else data.advice = { items: issue.inputs.advice };
      if (items.length) put('in');
      else {
        put('empty');
        if (def.required) check('manual-empty', `${SECTION_CATALOGUE[id].labelEn} not written yet.`, { sectionId: id });
        else check('optional-empty', `${SECTION_CATALOGUE[id].labelEn} is empty, so it is left out of this edition.`, { sectionId: id });
      }
    } else if (id === 'waf') {
      const link = ctx.wafLinks.find((w) => w.customerId === customer.id);
      if (!link) {
        put('blocked');
        check('waf-missing', "This customer's WAF is not connected yet.", { sectionId: id });
      } else if (link.state === 'error' && link.since < p.end) {
        put('blocked');
        check('waf-error', `Cannot connect to ${link.product} since ${fmtDateTime(link.since)}: ${link.detail}.`, { sectionId: id });
      } else {
        data.waf = wafIn(link, plan.cadence, p.start, p.end);
        put('in');
      }
    } else {
      put('in');
      if (id === 'cover') data.cover = coverOf(plan, issue, customer, od ? records() : null);
      if (id === 'sources') data.sources = plan.cadence === 'daily' ? sourcesInDay(mine, p.start, p.end, ctx.silenceH, now) : sourcesInMonth(mine, p.start, p.end, ctx.silenceH, now);
      if (id === 'volume') data.volume = plan.cadence === 'daily' ? volumeInDay(mine, p.start, now) : volumeInMonth(mine, p.start, p.end, now);
      if (id === 'alerts') data.alerts = alerts();
      if (id === 'logins') data.logins = withTotal(alerts().rows.filter((r) => r.login));
      if (id === 'cases') data.cases = cases();
      /* A picked range lists only the open incidents detected inside it. */
      if (id === 'open-cases') data['open-cases'] = { rows: ctx.incidents.filter((i) => i.customerId === customer.id && i.status !== 'closed' && (!od || (i.detectedAt >= p.start && i.detectedAt < p.end))).sort(byTime).map(caseRow) };
      /* The monthly KPI is the customer's running figure, so a picked range is timed from its own incidents instead. */
      if (id === 'sla') data.sla = plan.cadence === 'monthly' && !od ? { basis: 'kpi', ...customer.kpi } : slaInDay(ctx.incidents, customer, p.start, p.end, now);
      if (id === 'top') data.top = topOf(alerts(), customer.id, mine);
      if (id === 'raw') data.raw = rawOf(alerts(), customer.id, p.start, p.end, ctx);
    }
  }

  const used = (id: ReportSectionId) => sections.some((s) => s.id === id && s.use === 'in');
  if (ALERT_SECTIONS.some(used)) {
    const pending = alerts().total.pending;
    if (pending) check('pending-alerts', `${plural(pending, 'alert')} in this period ${pending === 1 ? 'is' : 'are'} still waiting for triage in Violations. Figures may change.`, { sectionId: 'alerts', link: { href: '#/violations', label: 'Go to Violations', customerId: customer.id } });
  }
  if (used('sources')) {
    /* A month's rows show today's status, so what happened in the month is read from the sources themselves. */
    const held = heldTo(mine, p.end);
    const silent = plan.cadence === 'daily' ? data.sources!.rows.filter((r) => r.status === 'silent').length : held.filter((s) => s.stoppedAt !== null && s.stoppedAt >= p.start && s.stoppedAt < p.end).length;
    const never = held.filter((s) => s.firstSeenAt === null || s.firstSeenAt >= p.end).length;
    const parts = [silent && `${silent} stopped sending`, never && `${never} never sent anything`].filter(Boolean);
    if (parts.length) check('sources-stopped', `Log sources: ${parts.join(' · ')}. The report states this.`, { sectionId: 'sources' });
  }
  if (!planEmails(plan, customer).length) check('no-recipient', 'No recipients selected.');
  if (od && p.end > now) check('period-open', `This period runs to ${fmtIct(p.end - MIN)}. Figures cover data up to ${fmtIct(now)} and will change.`);

  return { sections, data, checks, records: od ? records() : null };
}

function coverOf(plan: ReportPlan, issue: ReportIssue, customer: Customer, records: ReportCover['records']): ReportCover {
  return {
    reportNo: issueReportNo(plan, issue),
    title: plan.name,
    customerName: customer.name,
    customerCode: customer.code,
    periodStart: issue.periodStart,
    periodEnd: issue.periodEnd,
    periodText: issuePeriodText(plan, issue, plan.language),
    rangeText: issue.onDemand ? rangeText(issue.periodStart, issue.periodEnd) : periodRange(issue.periodStart, issue.periodEnd),
    onDemand: Boolean(issue.onDemand),
    records,
    language: plan.language,
    format: plan.format,
    sheet: plan.format === 'xlsx',
    builtAt: issue.builtAt,
    classification: plan.language === 'en' ? 'CONFIDENTIAL' : 'ลับ (CONFIDENTIAL)',
    preparedBy: plan.language === 'en' ? 'SOC Team' : 'ทีม SOC',
  };
}

/* ---------- Log sources ---------- */

const RANK: Record<ReportSourceStatus, number> = { silent: 0, never: 1, gaps: 2, ok: 3 };
const sortRows = (rows: ReportSourceRow[]) => rows.sort((a, z) => RANK[a.status] - RANK[z.status] || a.host.localeCompare(z.host));
/* The Log Source page's rule for a past day: watched, and already listed before the period ended. */
const heldTo = (sources: LogSource[], end: number) => sources.filter((s) => s.watch && s.addedAt < end);
const tally = (rows: ReportSourceRow[]) => ({ sending: rows.filter((r) => r.status === 'ok' || r.status === 'gaps').length, watched: rows.length });
const rowBase = (s: LogSource) => ({ sourceId: s.id, host: s.host, ip: s.ip, resourceGroup: s.resourceGroup, product: s.product });

/* Hour by hour from eventsAt, against the source's threshold: quiet at the end for longer than it is stopped,
   quiet in the middle for longer is a gap. */
function sourcesInDay(sources: LogSource[], start: number, end: number, silenceH: number, now: number): ReportSources {
  const rows = heldTo(sources, end).map((s): ReportSourceRow => {
    if (s.firstSeenAt === null || s.firstSeenAt >= end) return { ...rowBase(s), status: 'never', text: 'ยังไม่เคยได้รับ', got: 0, of: 0 };
    const th = thresholdOf(s, silenceH);
    let got = 0;
    let of = 0;
    let run = 0;
    let worst = { hours: 0, from: 0 };
    for (let at = start; at < end; at += HOUR) {
      if (at + HOUR <= s.firstSeenAt) continue;
      of++;
      if (eventsAt(s, at, now) > 0) {
        got++;
        run = 0;
      } else if (++run > worst.hours) worst = { hours: run, from: at - (run - 1) * HOUR };
    }
    if (run > th) {
      const from = end - run * HOUR;
      const since = s.stoppedAt !== null && s.stoppedAt <= from ? s.stoppedAt : from;
      return { ...rowBase(s), status: 'silent', text: `หยุดส่ง ตั้งแต่ ${since < start ? fmtDateTime(since) : fmtTime(since)}`, got, of };
    }
    if (worst.hours > th) return { ...rowBase(s), status: 'gaps', text: `ขาดบางช่วง ${fmtTime(worst.from)}–${fmtTime(worst.from + worst.hours * HOUR)}`, got, of };
    return { ...rowBase(s), status: 'ok', text: 'ส่งปกติ', got, of };
  });
  return { unit: 'hour', rows: sortRows(rows), ...tally(rows) };
}

/* A month counts days with any log; the status is today's, word for word as Log Source shows it. */
function sourcesInMonth(sources: LogSource[], start: number, end: number, silenceH: number, now: number): ReportSources {
  const rows = heldTo(sources, end).map((s): ReportSourceRow => {
    let got = 0;
    let of = 0;
    for (let day = start; day < end; day += DAY) {
      if (s.firstSeenAt === null || day + DAY <= s.firstSeenAt) continue;
      of++;
      for (let at = day; at < day + DAY; at += HOUR) {
        if (eventsAt(s, at, now) > 0) {
          got++;
          break;
        }
      }
    }
    const st = sourceStatus(s, silenceH, now);
    /* `st.text` is English UI text now; a Thai document prints its own status word instead (see Document.tsx). */
    return { ...rowBase(s), status: st.status as ReportSourceStatus, text: '', got, of };
  });
  return { unit: 'day', rows: sortRows(rows), ...tally(rows) };
}

/* ---------- Volume ---------- */

function volumeInDay(sources: LogSource[], start: number, now: number): ReportVolume {
  const d = daySummary(sources, start, now);
  const hours = d.hours.map((n, i) => ({ at: start + i * HOUR, eps: n > 0 ? n / 3600 : null }));
  return { cadence: 'daily', hours, emptyHours: hours.filter((h) => h.eps === null).length, events: d.events, avgEps: d.avgEps, peakEps: d.peakEps, peakAt: d.peakAt, gb: d.gb };
}

function volumeInMonth(sources: LogSource[], start: number, end: number, now: number): ReportVolume {
  const days: { at: number; eps: number | null; gb: number | null }[] = [];
  let events = 0;
  for (let at = start; at < end; at += DAY) {
    const d = daySummary(sources, at, now);
    events += d.events;
    days.push(d.events > 0 ? { at, eps: d.avgEps, gb: d.gb } : { at, eps: null, gb: null });
  }
  const eps = days.flatMap((d) => (d.eps === null ? [] : [d.eps]));
  return {
    cadence: 'monthly',
    days,
    emptyDays: days.length - eps.length,
    events,
    avgEps: eps.length ? eps.reduce((a, b) => a + b, 0) / eps.length : 0,
    minEps: eps.length ? Math.min(...eps) : 0,
    maxEps: eps.length ? Math.max(...eps) : 0,
    gb: days.reduce((a, d) => a + (d.gb ?? 0), 0),
  };
}

/* ---------- Alerts ---------- */

function hashOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/* The same 0..1 for the same key, every load. */
function unit(key: string) {
  let t = hashOf(key);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const LOGIN_POLICY = /ssl vpn|\bvpn\b|\bssh\b|\brdp\b|remote desktop|log ?ins?\b|logon|sign-?in/i;
const ZERO: ReportAlertCounts = { fromSiem: 0, toCases: 0, ignored: 0, acked: 0, pending: 0 };

function withTotal(rows: ReportAlertRow[]): ReportAlerts {
  const total = { ...ZERO };
  for (const r of rows) for (const k of Object.keys(ZERO) as (keyof ReportAlertCounts)[]) total[k] += r[k];
  return { rows, total };
}

/* Alerts per Policy name the customer's SIEM raises. Each day draws a steady count from the name's 30-day volume, and
   the Auto Incident Policy rule decides where it went: into cases, ignored by rule, or (no rule, or the part of the
   day before the rule was saved) acked by a person. Real violations still waiting in the period come on top as
   pending. A month is the sum of its days, so daily and monthly issues agree. */
/* One Policy's alerts on one Securonix day, and how many of them its active rule acted on: all of them once the rule
   was saved before the day began, the later part of the day when it was saved during it. */
function dayAlerts(customerId: string, policy: string, perDay: number, lastAt: number, rule: PolicyRule | undefined, day: number) {
  if (day > lastAt) return { n: 0, ruled: 0 };
  const n = Math.round(perDay * (0.5 + unit(`${customerId}|${policy}|${day}`)));
  const ruled = !n || !rule ? 0 : rule.at <= day ? n : rule.at >= day + DAY ? 0 : Math.round((n * (day + DAY - rule.at)) / DAY);
  return { n, ruled };
}

function alertsIn(customerId: string, start: number, end: number, ctx: ReportCtx): ReportAlerts {
  const waiting = ctx.violations.filter((v) => v.customerId === customerId && v.at >= start && v.at < end && violationState(v) === 'pending');
  const names = ctx.policySeen.filter((x) => x.customerId === customerId).map((x) => ({ policy: x.policy, perDay: x.events / 30, lastAt: x.lastAt }));
  for (const v of waiting) if (!names.some((n) => samePolicy(n.policy, v.policy))) names.push({ policy: v.policy, perDay: 0, lastAt: v.at });

  const rows = names.map(({ policy, perDay, lastAt }): ReportAlertRow => {
    const rule = ruleIn(ctx, customerId, policy);
    const live = rule?.active ? rule : undefined;
    const row: ReportAlertRow = { policy, rule: rule ? (rule.active ? rule.action : 'off') : null, login: LOGIN_POLICY.test(policy), ...ZERO };
    for (let day = start; day < end; day += DAY) {
      const { n, ruled } = dayAlerts(customerId, policy, perDay, lastAt, live, day);
      if (live?.action === 'ignore') row.ignored += ruled;
      else row.toCases += ruled;
      row.acked += n - ruled;
    }
    row.pending = waiting.filter((v) => samePolicy(v.policy, policy)).length;
    row.fromSiem = row.toCases + row.ignored + row.acked + row.pending;
    return row;
  });
  return withTotal(rows.filter((r) => r.fromSiem > 0).sort((a, z) => z.fromSiem - a.fromSiem));
}

/* ---------- Top 10 (D4) ---------- */

const USERS = ['s.kittipong', 'n.warisa', 'p.chaiwat', 'a.supansa', 't.anucha', 'k.pimchanok', 'svc_backup', 'admin.local', 'm.rattana', 'j.somsak', 'w.nattaya', 'b.pakorn'];
const COUNTRIES = ['ไทย', 'สหรัฐอเมริกา', 'เนเธอร์แลนด์', 'รัสเซีย', 'จีน', 'สิงคโปร์', 'เยอรมนี', 'เวียดนาม'];

/* n falling counts that together take about `share` of total, the same every load. */
function falling(total: number, n: number, key: string, share = 0.5) {
  const w = Array.from({ length: n }, (_, i) => (n - i) * (0.6 + unit(`${key}|${i}`) * 0.8));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => Math.floor((total * share * x) / sum)).sort((a, z) => z - a);
}

function shuffled<T>(list: T[], key: string) {
  return [...list].sort((a, z) => unit(`${key}|${String(a)}`) - unit(`${key}|${String(z)}`));
}

/* Policy and resource-group counts come from the alert rows; users and IPs are fictional and fixed per customer and total. */
function topOf(alerts: ReportAlerts, customerId: string, sources: LogSource[]): ReportTop {
  const total = alerts.total.fromSiem;
  const key = `${customerId}|${total}`;
  const users = falling(total, 10, `${key}|u`);
  const ips = falling(total, 10, `${key}|ip`);
  const groups = [...new Set(sources.map((s) => s.resourceGroup))];
  const byGroup = new Map<string, number>();
  for (const r of alerts.rows) {
    const g = groups[hashOf(`${customerId}|${r.policy}`) % groups.length];
    byGroup.set(g, (byGroup.get(g) ?? 0) + r.fromSiem);
  }
  return {
    total,
    policies: alerts.rows.slice(0, 10).map((r) => ({ policy: r.policy, count: r.fromSiem })),
    users: shuffled(USERS, `${customerId}|u`)
      .slice(0, 10)
      .map((user, i) => ({ user, count: users[i] }))
      .filter((x) => x.count > 0),
    ips: ips
      .map((count, i) => {
        const r = (s: string) => unit(`${key}|ip|${i}|${s}`);
        const ip = `${['203.0.113', '198.51.100', '192.0.2'][Math.floor(r('net') * 3)]}.${2 + Math.floor(r('host') * 248)}`;
        const destination = r('dst') > 0.3 ? `10.${10 + Math.floor(r('a') * 50)}.${1 + Math.floor(r('b') * 40)}.${2 + Math.floor(r('c') * 248)}` : 'N/A';
        return { ip, country: COUNTRIES[Math.floor(r('geo') * COUNTRIES.length)], destination, count };
      })
      .filter((x) => x.count > 0),
    resourceGroups: [...byGroup]
      .map(([resourceGroup, count]) => ({ resourceGroup, count, pct: total ? Math.round((count / total) * 10_000) / 100 : 0 }))
      .sort((a, z) => z.count - a.count)
      .slice(0, 10),
  };
}

/* ---------- Grouped raw alerts (BBLAM) ---------- */

const THREAT_BY_WORD: [RegExp, string][] = [
  [/ransomware|malware|loader|macro|web shell/i, 'Malware'],
  [/phishing/i, 'Phishing'],
  [/ddos|\bdos\b|flood/i, 'Denial of service'],
  [/scan/i, 'Reconnaissance'],
  [/exfiltration|upload|transfer|tunnelling/i, 'Data exfiltration'],
  [/login|logon|sign-?in|brute|credential|vpn|remote desktop|travel/i, 'Suspicious access'],
  [/admin|privileged|service account/i, 'Privilege misuse'],
];

/* One row per Policy and entity, with deterministic times inside the period. Counts add up to the alerts total. */
function rawOf(alerts: ReportAlerts, customerId: string, start: number, end: number, ctx: ReportCtx): { rows: ReportRawRow[]; total: number } {
  const rows: ReportRawRow[] = [];
  for (const r of alerts.rows) {
    const seen = ctx.violations.find((v) => v.customerId === customerId && samePolicy(v.policy, r.policy));
    const rule = ruleIn(ctx, customerId, r.policy);
    const threat = seen?.threat ?? THREAT_BY_WORD.find(([re]) => re.test(r.policy))?.[1] ?? 'Suspicious activity';
    const severity: ViolationSeverity = seen?.severity ?? rule?.severity ?? (['low', 'medium', 'high'] as const)[hashOf(`${customerId}|${r.policy}|sev`) % 3];
    const entityKind = r.login || /account|admin|privileged|mailbox|user/i.test(r.policy) ? 'account' : 'ip';
    const parts = Math.min(r.fromSiem, 1 + Math.floor(unit(`${customerId}|${r.policy}|${start}|n`) * 3));
    let left = r.fromSiem;
    for (let i = 0; i < parts; i++) {
      const u = (s: string) => unit(`${customerId}|${r.policy}|${start}|${i}|${s}`);
      /* Each later part keeps at least one alert. */
      const count = i === parts - 1 ? left : Math.min(left - (parts - 1 - i), Math.max(1, Math.round(left * (0.3 + u('share') * 0.4))));
      left -= count;
      const from = start + Math.floor(u('at') * (end - start) * 0.85);
      const entity = entityKind === 'account' ? USERS[Math.floor(u('who') * USERS.length)] : `10.${10 + Math.floor(u('a') * 50)}.${1 + Math.floor(u('b') * 40)}.${2 + Math.floor(u('c') * 248)}`;
      rows.push({ start: from, end: Math.min(end - MIN, from + (count > 1 ? Math.floor(u('span') * 6 * HOUR) : 0)), severity, policy: r.policy, threat, entityKind, entity, count });
    }
  }
  return { rows: rows.sort((a, z) => a.start - z.start), total: alerts.total.fromSiem };
}

/* ---------- Cases and SLA ---------- */

const byTime = (a: Incident, z: Incident) => a.detectedAt - z.detectedAt;
const caseRow = (i: Incident): ReportCaseRow => ({ id: i.id, title: i.title, severity: i.severity, status: i.status, detectedAt: i.detectedAt, assignee: i.assignee, inList: true });
const inPeriod = (incidents: Incident[], customerId: string, start: number, end: number) =>
  incidents.filter((i) => i.customerId === customerId && i.detectedAt >= start && i.detectedAt < end).sort(byTime);

const ANALYSTS = ['นิดา ส.', 'ธนวัฒน์ ร.', 'อรทัย ม.', 'ภาคิน ท.', 'กร ว.'];
const SINGLE_SEVERITY: Severity[] = ['critical', 'high', 'high', 'medium', 'medium', 'medium', 'low'];
/* Case numbers kept per customer per day below the seed's first case, so worked-out cases never take a real number. */
const CASE_SLOTS = 8;

/* The seed's cases cover only the last day or two, so an ended day also lists the cases its alerts became: one per alert
   under a 'single' rule, one per aggregate window under an 'aggregate' rule, the same every load. They are closed, and
   they are not in the case list. */
function pastCases(customer: Customer, start: number, end: number, ctx: ReportCtx, now: number): ReportCaseRow[] {
  const numbers = ctx.incidents.map((i) => Number(i.id.replace(/\D+/g, '').slice(-5))).filter((n) => n > 0);
  const first = numbers.length ? Math.min(...numbers) : 5000;
  const firstDay = dayStartOf(now);
  const order = Math.max(0, CUSTOMERS.findIndex((c) => c.id === customer.id));
  const seen = ctx.policySeen.filter((x) => x.customerId === customer.id);
  const rows: ReportCaseRow[] = [];
  /* Whole days only, so a day that starts at midnight Thai time never overlaps the seed's own cases. */
  for (let day = start; day < end && day + DAY <= firstDay; day += DAY) {
    const base = first - Math.round((firstDay - day) / DAY) * CUSTOMERS.length * CASE_SLOTS + order * CASE_SLOTS;
    const today: ReportCaseRow[] = [];
    for (const x of seen) {
      const rule = ruleIn(ctx, customer.id, x.policy);
      if (!rule?.active || rule.action === 'ignore') continue;
      const { ruled } = dayAlerts(customer.id, x.policy, x.events / 30, x.lastAt, rule, day);
      if (!ruled) continue;
      const window = aggregateWindow(customer, rule.severity ?? 'medium') * MIN;
      const count = rule.action === 'single' ? ruled : Math.min(Math.ceil(ruled / 6), Math.max(1, Math.ceil(DAY / window)));
      for (let i = 0; i < count; i++) {
        const key = `${customer.id}|${x.policy}|${day}|${i}`;
        const severity = rule.action === 'aggregate' ? (rule.severity ?? 'medium') : SINGLE_SEVERITY[Math.floor(unit(`${x.policy}|sev`) * SINGLE_SEVERITY.length)];
        today.push({
          id: '',
          title: x.policy,
          severity,
          status: 'closed',
          detectedAt: day + Math.floor(((i + unit(key)) / count) * DAY * 0.98),
          assignee: ANALYSTS[Math.floor(unit(`${key}|who`) * ANALYSTS.length)],
          inList: false,
        });
      }
    }
    today.sort((a, z) => a.detectedAt - z.detectedAt).forEach((r, j) => rows.push({ ...r, id: pastId(base + j, r.detectedAt) }));
  }
  return rows;
}

/* Far enough back the running number goes below zero; those older cases wrap into their own year's numbers. */
const pastId = (n: number, at: number) => (n > 0 ? `INC-26-${String(n).padStart(5, '0')}` : `INC-${String(new Date(at + ICT_OFFSET).getUTCFullYear() % 100).padStart(2, '0')}-${String(((n % 100_000) + 100_000) % 100_000).padStart(5, '0')}`);

/* Archived incidents placed on the edges of the periods a reviewer is most likely to pick: the first and last minute
   of yesterday, last month, last quarter and last year in Thai time, and the minute just outside each. They make the
   boundaries of a picked range checkable: the edge ones must be in, the outside ones must not. */
const BOUNDARY_TITLES = ['Suspicious VPN login from new country', 'Multiple failed logins followed by success', 'Malware detected on endpoint', 'Privileged account used outside business hours'];
const BOUNDARY_OWNERS = ['นิดา ส.', 'ธนวัฒน์ ร.', 'อรทัย ม.'];
export function boundaryInstants(now = NOW) {
  const today = ictIso(now);
  const [y, m] = isoParts(today);
  const yesterday = ictIso(ictDayStart(today) - DAY);
  const lastMonth = m === 1 ? pickMonth(y - 1, 11) : pickMonth(y, m - 2);
  const q = Math.floor((m - 1) / 3);
  const lastQuarter = q === 0 ? pickQuarter(y - 1, 3) : pickQuarter(y, q - 1);
  const ranges = [pickDay(yesterday), lastMonth, lastQuarter, pickYear(y - 1)].map(rangeBounds);
  const at = new Set<number>();
  for (const r of ranges) for (const t of [r.start - MIN, r.start, r.end - MIN, r.end]) if (t < now) at.add(t);
  return [...at].sort((a, z) => a - z);
}
const BOUNDARY_AT = boundaryInstants();

function boundaryCases(customer: Customer, start: number, end: number): ReportCaseRow[] {
  const order = Math.max(0, CUSTOMERS.findIndex((c) => c.id === customer.id));
  return BOUNDARY_AT.flatMap((at, k) =>
    at >= start && at < end
      ? [
          {
            id: `INC-${String(new Date(at + ICT_OFFSET).getUTCFullYear() % 100).padStart(2, '0')}-${String(90_000 + order * 100 + k).padStart(5, '0')}`,
            title: BOUNDARY_TITLES[(k + order) % BOUNDARY_TITLES.length],
            severity: (['high', 'medium', 'low', 'critical'] as const)[(k + order) % 4],
            status: 'closed' as const,
            detectedAt: at,
            assignee: BOUNDARY_OWNERS[(k + order) % BOUNDARY_OWNERS.length],
            inList: false,
          },
        ]
      : [],
  );
}

function casesIn(customer: Customer, start: number, end: number, ctx: ReportCtx, now: number): ReportCases {
  const rows = [...pastCases(customer, start, end, ctx, now), ...boundaryCases(customer, start, end), ...inPeriod(ctx.incidents, customer.id, start, end).map(caseRow)].sort((a, z) => a.detectedAt - z.detectedAt);
  const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const policies = new Map<string, { policy: string; severity: Severity; cases: number }>();
  for (const r of rows) {
    bySeverity[r.severity]++;
    const p = policies.get(r.title) ?? { policy: r.title, severity: r.severity, cases: 0 };
    p.cases++;
    policies.set(r.title, p);
  }
  return { rows, bySeverity, byPolicy: [...policies.values()].sort((a, z) => z.cases - a.cases) };
}

const pctOf = (t: Omit<SlaTally, 'pct'>): SlaTally => ({ ...t, pct: t.met + t.missed ? Math.round((t.met / (t.met + t.missed)) * 1000) / 10 : null });

/* The period's cases against the customer's targets, timed the way the SLA page times them (lib slaOf). */
function slaInDay(incidents: Incident[], customer: Customer, start: number, end: number, now: number): ReportSla {
  const mttd = { met: 0, missed: 0, open: 0 };
  const mttr = { met: 0, missed: 0, open: 0 };
  for (const inc of inPeriod(incidents, customer.id, start, end)) {
    const t = customer.sla[inc.severity];
    const live = slaOf(inc, customer, now);
    if (inc.sentAt) mttd[inc.sentAt - inc.detectedAt - inc.mttdPausedMs <= t.mttd * MIN ? 'met' : 'missed']++;
    else mttd[live.level === 'bad' ? 'missed' : 'open']++;
    if (inc.closedAt) mttr[live.elapsed <= live.target ? 'met' : 'missed']++;
    else if (inc.sentAt) mttr[live.level === 'bad' ? 'missed' : 'open']++;
    else mttr.open++;
  }
  return { basis: 'cases', mttd: pctOf(mttd), mttr: pctOf(mttr) };
}

/* ---------- WAF ---------- */

const PATHS: [string, string][] = [
  ['/checkout', 'POST'],
  ['/api/v1/login', 'POST'],
  ['/wp-login.php', 'POST'],
  ['/search', 'GET'],
  ['/api/v1/cart', 'POST'],
  ['/.env', 'GET'],
  ['/admin', 'GET'],
  ['/product/detail', 'GET'],
  ['/api/v1/member/otp', 'POST'],
  ['/cgi-bin/luci', 'GET'],
  ['/xmlrpc.php', 'POST'],
  ['/static/js/app.js', 'GET'],
];
const WAF_COUNTRIES = ['Thailand', 'United States', 'Netherlands', 'Russia', 'China', 'Singapore', 'Germany', 'Vietnam'];

/* Security events for one hour, the same every load. Busier in the evening, when people shop. */
function wafHour(customerId: string, at: number) {
  const clock = new Date(at).getHours();
  const events = Math.round(1800 * (clock >= 18 && clock < 23 ? 1.6 : clock >= 9 && clock < 18 ? 1.1 : 0.5) * (0.6 + unit(`${customerId}|waf|${at}`) * 0.8));
  return { at, events, blocked: Math.round(events * (0.62 + unit(`${customerId}|waf-b|${at}`) * 0.2)) };
}

function wafIn(link: WafLink, cadence: ReportCadence, start: number, end: number): ReportWaf {
  const hours: { at: number; events: number; blocked: number }[] = [];
  for (let at = start; at < end; at += HOUR) hours.push(wafHour(link.customerId, at));
  const trend =
    cadence === 'daily'
      ? hours
      : Array.from({ length: Math.round((end - start) / DAY) }, (_, d) => {
          const day = hours.slice(d * 24, d * 24 + 24);
          return { at: start + d * DAY, events: day.reduce((a, h) => a + h.events, 0), blocked: day.reduce((a, h) => a + h.blocked, 0) };
        });
  const events = trend.reduce((a, h) => a + h.events, 0);
  const key = `${link.customerId}|${start}`;
  const pathCounts = falling(events, 10, `${key}|path`);
  const named = falling(events, WAF_COUNTRIES.length, `${key}|geo`, 0.85);
  const countries = shuffled(WAF_COUNTRIES, `${key}|geo`);
  return {
    product: link.product,
    events,
    blocked: trend.reduce((a, h) => a + h.blocked, 0),
    topPaths: shuffled(PATHS, `${key}|path`)
      .slice(0, 10)
      .map(([path, method], i) => ({ path, method, events: pathCounts[i] })),
    /* Every event has a country, so the list ends with the rest and adds up to events. */
    topCountries: [...countries.map((country, i) => ({ country, events: named[i] })), { country: 'Other', events: events - named.reduce((a, b) => a + b, 0) }],
    step: cadence === 'daily' ? 'hour' : 'day',
    trend,
  };
}

/* ---------- Seed ---------- */

const PEOPLE = ['นิดา ส.', 'ธนวัฒน์ ร.', 'อรทัย ม.'];
const daysAgo = (d: number) => NOW - d * DAY;
const slots = (...ids: (ReportSectionId | `-${ReportSectionId}`)[]): ReportSectionSlot[] =>
  ids.map((x) => (x.startsWith('-') ? { id: x.slice(1) as ReportSectionId, on: false } : { id: x as ReportSectionId, on: true }));

const MONTHLY = ['cover', 'sources', 'volume', 'alerts', 'cases', 'sla', 'top', 'intel', 'advice'] as const;

type P = Omit<ReportPlan, 'customerId' | 'updatedAt' | 'updatedBy' | 'active'> & { by: string; ago: number };
const PLAN_ROWS: [customerId: string, plan: P][] = [
  /* วารี: the CAAT-style daily, sources to advice. */
  ['wri', { id: 'rp-wri-daily', name: 'รายงานประจำวัน', cadence: 'daily', format: 'pdf', language: 'th', sections: slots('cover', 'sources', 'volume', 'alerts', 'logins', 'cases', 'open-cases', 'intel', 'advice'), departmentIds: ['wri-sec', 'wri-risk'], sendMode: 'review', dueHours: 3, by: 'อรทัย ม.', ago: 34 }],
  /* มณีรัตน์: the สส-style daily incidents, no writing needed. */
  ['mnr', { id: 'rp-mnr-daily', name: 'รายงานภัยคุกคามประจำวัน', cadence: 'daily', format: 'pdf', language: 'th', sections: slots('cover', 'alerts', 'cases', 'open-cases'), departmentIds: ['mnr-sec', 'mnr-it'], sendMode: 'review', dueHours: 3, by: 'ธนวัฒน์ ร.', ago: 51 }],
  /* ทะเลใต้: the Jaspal-style WAF summary from F5, in English. */
  ['tlt', { id: 'rp-tlt-daily', name: 'Security Report · Exclusive Summary', cadence: 'daily', format: 'pdf', language: 'en', sections: slots('cover', 'waf', 'advice'), departmentIds: ['tlt-it'], sendMode: 'review', dueHours: 5, by: 'นิดา ส.', ago: 22 }],
  /* คลังข้าว: the BBLAM-style raw alerts, sent by itself. */
  ['kkf', { id: 'rp-kkf-daily', name: 'บันทึก alert ดิบ', cadence: 'daily', format: 'xlsx', language: 'th', sections: slots('cover', 'raw'), departmentIds: ['kkf-it'], sendMode: 'auto', dueHours: 2, by: 'นิดา ส.', ago: 18 }],
  ...(
    [
      ['snk', slots(...MONTHLY), ['snk-sec', 'snk-infra']],
      ['ppe', slots('cover', 'sources', 'volume', 'alerts', 'cases', 'open-cases', 'sla', 'top', 'intel', 'advice'), ['ppe-sec', 'ppe-ctl']],
      ['tlt', slots(...MONTHLY), ['tlt-it']],
      ['wri', slots(...MONTHLY), ['wri-sec', 'wri-risk']],
      ['mnr', slots('cover', 'sources', 'volume', 'alerts', 'cases', 'sla', 'top', 'advice'), ['mnr-it', 'mnr-sec']],
      ['kkf', slots('cover', 'sources', 'volume', 'alerts', 'cases', 'sla', '-top', 'intel', 'advice'), ['kkf-it']],
    ] as [string, ReportSectionSlot[], string[]][]
  ).map(([c, sections, departmentIds], i): [string, P] => [
    c,
    { id: `rp-${c}-monthly`, name: 'รายงานประจำเดือน', cadence: 'monthly', format: c === 'wri' ? 'docx' : 'pdf', language: 'th', sections, departmentIds, sendMode: 'review', dueHours: 240, by: PEOPLE[i % 3], ago: 60 + i * 9 },
  ]),
];

export const REPORT_PLANS: ReportPlan[] = PLAN_ROWS.map(([customerId, { by, ago, ...plan }]) => ({ ...plan, customerId, active: true, updatedAt: daysAgo(ago), updatedBy: by }));

/* Yesterday is the Securonix day that ended at 07:00 today. */
const Y = lastEndedPeriod('daily', NOW).start;
const MONTH = lastEndedPeriod('monthly', NOW);
const PREV_MONTH = lastEndedPeriod('monthly', MONTH.start);

/* ทะเลใต้'s F5 token ran out late last night, so yesterday's summary cannot be built and nothing is filled in. */
export const WAF_LINKS: WafLink[] = [
  { id: 'waf-tlt', customerId: 'tlt', product: 'F5 Distributed Cloud', state: 'error', since: Y + 15 * HOUR + 10 * MIN, detail: '401 Unauthorized: API token expired' },
];

const ADVICE_TH: ReportAdviceItem[] = [
  {
    title: 'การเข้าสู่ระบบ VPN ล้มเหลวซ้ำจากต่างประเทศ',
    detail: 'พบความพยายามเข้าสู่ระบบ VPN ล้มเหลวต่อเนื่องจาก IP ต่างประเทศหลายแห่ง ยังไม่พบการเข้าสู่ระบบสำเร็จ',
    advice: 'จำกัดการเข้าถึง VPN ตามประเทศ และเปิด MFA ให้ทุกบัญชีที่ใช้ VPN',
  },
  {
    title: 'บัญชีสิทธิ์สูงใช้งานนอกเวลาทำการ',
    detail: 'บัญชีผู้ดูแลระบบถูกใช้งานช่วงกลางคืนโดยไม่มีใบงานเปลี่ยนแปลง',
    advice: 'ตรวจสอบกับเจ้าของบัญชี และกำหนดช่วงเวลาที่อนุญาตให้ใช้บัญชีสิทธิ์สูง',
  },
  {
    title: 'ระบบที่ยังใช้ NTLMv1',
    detail: 'ระบบสินไหมรุ่นเก่ายังยืนยันตัวตนด้วย NTLMv1 จำนวนมากทุกวัน',
    advice: 'เร่งแผนปลดระวาง และระหว่างนี้แยกเครือข่ายของระบบนี้ออกจากส่วนอื่น',
  },
];
const ADVICE_EN: ReportAdviceItem[] = [
  {
    title: 'Credential stuffing on the e-commerce login',
    detail: 'Login attempts from rotating residential IPs peaked in the evening. The WAF blocked most of them.',
    advice: 'Add rate limits per account on /api/v1/login and require OTP after three failures.',
  },
  {
    title: 'Scanning for exposed configuration files',
    detail: 'Requests for /.env and /wp-login.php came from a small set of hosting providers.',
    advice: 'Keep blocking these paths at the WAF and confirm no such files exist on the web servers.',
  },
];
const INTEL: ReportIntelItem[] = [
  { finding: 'พบโดเมนที่จดทะเบียนใหม่คล้ายชื่อบริษัท waree-claim.example', status: 'แจ้งลูกค้าแล้ว รอดำเนินการปิดโดเมน' },
  { finding: 'พบรหัสผ่านพนักงาน 2 บัญชีในชุดข้อมูลรั่วไหลสาธารณะ', status: 'ลูกค้าเปลี่ยนรหัสผ่านแล้ว' },
];
const NO_INPUTS: ReportInputs = { intel: [], advice: [] };

const customerOf = (id: string) => CUSTOMERS.find((c) => c.id === id) as Customer;
const planOf = (id: string) => REPORT_PLANS.find((p) => p.id === id) as ReportPlan;

type Draft = Omit<ReportIssue, 'id' | 'customerId' | 'sent'> & { sent?: { at: number; by: string } };

function issue(d: Draft): Omit<ReportIssue, 'id'> {
  const plan = planOf(d.planId);
  const customer = customerOf(plan.customerId);
  const sent = d.sent ? { ...d.sent, to: planEmails(plan, customer), file: reportFileName(plan, { ...d, id: '', customerId: customer.id, sent: null }, customer) } : null;
  return { ...d, customerId: customer.id, sent };
}

const DAILY_DRAFTS: Draft[] = ['rp-wri-daily', 'rp-mnr-daily', 'rp-tlt-daily', 'rp-kkf-daily'].flatMap((planId) =>
  Array.from({ length: 7 }, (_, k): Draft => {
    const periodStart = Y - k * DAY;
    const periodEnd = periodStart + DAY;
    const r = (s: string) => unit(`${planId}|${periodStart}|${s}`);
    const kkf = planId === 'rp-kkf-daily';
    const builtAt = periodEnd + (kkf ? 3 : 2) * MIN;
    const advice = planId === 'rp-wri-daily' ? ADVICE_TH.slice(0, 2 + (k % 2)) : planId === 'rp-tlt-daily' ? ADVICE_EN.slice(0, 1 + (k % 2)) : [];
    const intel = planId === 'rp-wri-daily' && k % 3 === 1 ? INTEL.slice(0, 1 + (k % 2)) : [];
    const by = PEOPLE[Math.floor(r('by') * PEOPLE.length)];
    const base: Draft = { planId, periodStart, periodEnd, builtAt, inputs: { intel, advice }, skipped: [], failed: null, editedAt: advice.length ? periodEnd + 75 * MIN : null, editedBy: advice.length ? by : null };
    if (k === 0) {
      /* Yesterday: วารี waits for its recommendations, มณีรัตน์ for a check, ทะเลใต้ on F5, คลังข้าว's mailbox bounced. */
      if (planId === 'rp-wri-daily') return { ...base, inputs: NO_INPUTS, editedAt: null, editedBy: null };
      if (planId === 'rp-tlt-daily') return { ...base, inputs: { intel: [], advice: ADVICE_EN.slice(0, 1) }, editedAt: periodEnd + 40 * MIN, editedBy: 'นิดา ส.' };
      if (kkf) return { ...base, failed: { at: periodEnd + 4 * MIN, detail: '550 5.2.2 Mailbox full: pairoj@klangkhao.example' } };
      return base;
    }
    return { ...base, sent: kkf ? { at: builtAt + MIN + Math.floor(r('at') * 50) * 1000, by: 'System' } : { at: periodEnd + 90 * MIN + Math.floor(r('at') * 80) * MIN, by } };
  }),
);

const MONTHLY_DRAFTS: Draft[] = REPORT_PLANS.filter((p) => p.cadence === 'monthly').flatMap((plan, i) =>
  [PREV_MONTH, MONTH].map(({ start, end }): Draft => {
    const latest = start === MONTH.start;
    const by = PEOPLE[(i + (latest ? 1 : 0)) % 3];
    const written = { intel: plan.customerId === 'wri' ? INTEL.slice(0, 1) : [], advice: ADVICE_TH.slice(0, 2 + (i % 2)) };
    const base: Draft = { planId: plan.id, periodStart: start, periodEnd: end, builtAt: end + 5 * MIN, inputs: written, skipped: [], failed: null, editedAt: end + DAY + 2 * HOUR, editedBy: by };
    if (latest && plan.customerId === 'tlt') return { ...base, editedBy: 'นิดา ส.' };
    if (latest && plan.customerId === 'ppe') return { ...base, inputs: NO_INPUTS, editedAt: null, editedBy: null };
    return { ...base, sent: { at: end + (1 + (i % 3)) * DAY + (3 + i) * HOUR, by } };
  }),
);

/* Numbered in the order they were built. */
export const REPORT_ISSUES: ReportIssue[] = [...DAILY_DRAFTS, ...MONTHLY_DRAFTS]
  .map(issue)
  .sort((a, z) => a.builtAt - z.builtAt || a.planId.localeCompare(z.planId))
  .map((x, i) => ({ id: `RP-26-${String(101 + i).padStart(5, '0')}`, ...x }));
