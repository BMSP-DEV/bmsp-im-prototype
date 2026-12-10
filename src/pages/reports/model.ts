import { useEffect, useState } from 'react';
import { fmtAge, fmtDate, fmtDateTime, fmtTime } from '../../lib';
import {
  issueDueAt,
  issueOverdue,
  issuePeriodText,
  issueState,
  isWaiting,
  planFor,
  reportContent,
  SECTION_CATALOGUE,
  sectionAllowed,
  type ReportCheck,
  type ReportContent,
  type ReportCtx,
  type ReportIssueState,
  type ReportSection,
  type ReportSectionUse,
} from '../../reports';
import type { Tone } from '../../ui';
import type { Customer, ReportIssue, ReportPlan, ReportSectionId } from '../../types';

/* The report desk works one edition at a time. This file turns the store's plans and issues into the rows the strip,
   the outline and the preflight read, and keeps every word the three columns share in one place. */

export interface Edition {
  issue: ReportIssue;
  /* The plan as this edition prints it. For an on-demand edition its cadence and format follow the picked range and
     format; basePlan is the saved plan, which is what changes to the plan go to. */
  plan: ReportPlan;
  basePlan: ReportPlan;
  customer: Customer;
  /* Only built where it is needed: every edition still waiting, plus the one on the desk. Without it the state is
     already known (a sent or failed edition cannot be held by a check). */
  content: ReportContent | null;
  state: ReportIssueState;
  checks: ReportCheck[];
  dueAt: number;
  overdue: boolean;
  periodText: string;
  /* Its period has ended and it has not gone out: the sidebar counts exactly these. */
  waiting: boolean;
}

export const STATE_TONE: Record<ReportIssueState, Tone> = {
  sent: 'gray',
  failed: 'red',
  blocked: 'amber',
  input: 'amber',
  review: 'accent',
};

/* What the state means for the person reading the strip, in one short line. */
export const STATE_WHY: Record<ReportIssueState, string> = {
  sent: 'Sent to the customer.',
  failed: 'Not delivered. Resend it.',
  blocked: 'Some data is missing, so the report is incomplete.',
  input: 'Write the observations and recommendations before sending.',
  review: 'All data is in. Review it and send.',
};

/* How a section ends up in this edition, in the outline's words. */
export const USE_LABEL: Record<ReportSectionUse, string> = {
  in: 'In this edition',
  off: 'Off in plan',
  skipped: 'Skipped in this edition',
  empty: 'Not written yet',
  blocked: 'Cannot build',
};

export interface OutlineRow extends ReportSection {
  /* The English name, whatever language the document is in: the desk around the document is in English. */
  uiLabel: string;
  fixed: boolean;
  required: boolean;
  /* Off because the plan turned it off, rather than because this cadence or format never prints it. */
  offInPlan: boolean;
  /* The check that explains a blocked or unwritten section. */
  note: ReportCheck | null;
  /* A warning that lands on this section, such as alerts still waiting in Violations. */
  warns: ReportCheck[];
}

export function outlineRows(e: Edition): OutlineRow[] {
  const content = e.content;
  if (!content) return [];
  return content.sections.map((s) => {
    const def = SECTION_CATALOGUE[s.id];
    const mine = content.checks.filter((c) => c.sectionId === s.id);
    return {
      ...s,
      uiLabel: def.labelEn,
      fixed: def.fixed,
      required: def.required,
      offInPlan: s.use === 'off' && sectionAllowed(s.id, e.plan.cadence, e.plan.format),
      note: mine.find((c) => c.level === 'block' || c.id === 'optional-empty') ?? null,
      warns: mine.filter((c) => c.level === 'warn'),
    };
  });
}

/* The sections the document actually prints a page for: what is in, plus the ones whose absence the document has to
   state (left out of this edition, or could not be built) and the required written one that is still empty. */
export const printed = (rows: OutlineRow[]) => rows.filter((r) => r.use !== 'off' && !(r.use === 'empty' && !r.required));

export function buildEditions(plans: ReportPlan[], issues: ReportIssue[], customers: Customer[], ctx: ReportCtx, now: number, withContent: (issue: ReportIssue) => boolean): Edition[] {
  const out: Edition[] = [];
  for (const issue of issues) {
    const basePlan = plans.find((p) => p.id === issue.planId);
    const customer = customers.find((c) => c.id === issue.customerId);
    if (!basePlan || !customer) continue;
    const plan = planFor(basePlan, issue);
    const content = withContent(issue) ? reportContent(plan, issue, ctx, now) : null;
    out.push({
      issue,
      plan,
      basePlan,
      customer,
      content,
      state: content ? issueState(issue, content.checks) : issue.sent ? 'sent' : issue.failed ? 'failed' : 'review',
      checks: content?.checks ?? [],
      dueAt: issueDueAt(plan, issue),
      overdue: issueOverdue(plan, issue, now),
      periodText: issuePeriodText(plan, issue, 'en'),
      waiting: isWaiting(issue, now),
    });
  }
  return out;
}

/* The edition on the desk always needs its content, even when it is an old sent one the archive menu opened. */
export function withContent(e: Edition, ctx: ReportCtx, now: number): Edition {
  if (e.content) return e;
  const content = reportContent(e.basePlan, e.issue, ctx, now);
  return { ...e, content, state: issueState(e.issue, content.checks), checks: content.checks };
}

/* The order the desk hands them over: late first, then by the time each is due. */
export const byUrgency = (a: Edition, z: Edition) => Number(a.overdue !== true) - Number(z.overdue !== true) || a.dueAt - z.dueAt || a.customer.name.localeCompare(z.customer.name);

/* "Overdue by 2 h" or "Due 10 Dec 2026 10:00". */
export const dueText = (e: Edition, now: number) =>
  e.issue.sent ? `Sent ${fmtDateTime(e.issue.sent.at)}` : e.overdue ? `Overdue by ${fmtAge(now - e.dueAt)}` : `Due ${fmtDateTime(e.dueAt)}`;

/* A time today reads as a clock; an older one carries its date. */
export const stamp = (at: number, now: number) => (new Date(at).toDateString() === new Date(now).toDateString() ? fmtTime(at) : `${fmtDate(at)} ${fmtTime(at)}`);

export const CHECK_GROUPS = [
  { level: 'block' as const, title: 'Fix before sending', empty: 'Nothing blocks sending' },
  { level: 'warn' as const, title: 'Figures may change', empty: '' },
  { level: 'info' as const, title: 'Stated in the report', empty: '' },
];

/* The desk has three columns on a wide screen, two at 1024 and one on a phone, so the layout is decided here once
   rather than guessed twice in CSS and in JS. */
export function useMinWidth(px: number) {
  const [on, setOn] = useState(() => window.matchMedia(`(min-width: ${px}px)`).matches);
  useEffect(() => {
    const q = window.matchMedia(`(min-width: ${px}px)`);
    const read = () => setOn(q.matches);
    read();
    q.addEventListener('change', read);
    return () => q.removeEventListener('change', read);
  }, [px]);
  return on;
}

export const num = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtEps = (v: number) => (v >= 100 ? num(v) : v.toFixed(1));
export const fmtGb = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
export const pct = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`);
export const hourLabel = (t: number) => `${String(new Date(t).getHours()).padStart(2, '0')}:00`;

/* The document prints in one language. Only the words the renderers need, so a page never mixes the two. */
export interface Words {
  period: string;
  reportNo: string;
  customer: string;
  classification: string;
  builtAt: string;
  preparedBy: string;
  contents: string;
  page: string;
  of: string;
  noData: string;
  notInIssue: string;
  cannotBuild: string;
  whereFixed: string;
  toWrite: string;
  host: string;
  ip: string;
  group: string;
  product: string;
  status: string;
  withLogs: string;
  sending: string;
  hours: string;
  days: string;
  avgEps: string;
  peakEps: string;
  events: string;
  size: string;
  minEps: string;
  maxEps: string;
  emptyHours: string;
  policy: string;
  fromSiem: string;
  toCases: string;
  ignored: string;
  acked: string;
  pending: string;
  total: string;
  identity: string;
  caseNo: string;
  detectedAt: string;
  severity: string;
  caseStatus: string;
  owner: string;
  fromAlerts: string;
  cases: string;
  bySeverity: string;
  byPolicy: string;
  closed: string;
  mttd: string;
  mttr: string;
  within: string;
  met: string;
  missed: string;
  open: string;
  users: string;
  ips: string;
  country: string;
  destination: string;
  groups: string;
  share: string;
  wafEvents: string;
  wafBlocked: string;
  topPaths: string;
  topCountries: string;
  path: string;
  method: string;
  finding: string;
  statusCol: string;
  seen: string;
  advice: string;
  from: string;
  to: string;
  threat: string;
  entity: string;
  count: string;
  rows: string;
  records: string;
  rangeBasis: string;
  onDemand: string;
}

const TH: Words = {
  period: 'รอบรายงาน',
  reportNo: 'เลขที่รายงาน',
  customer: 'ลูกค้า',
  classification: 'ชั้นความลับ',
  builtAt: 'สร้างเมื่อ',
  preparedBy: 'จัดทำโดย',
  contents: 'สารบัญ',
  page: 'หน้า',
  of: 'จาก',
  noData: 'ไม่มีข้อมูล',
  notInIssue: 'ส่วนนี้ไม่อยู่ในฉบับนี้',
  cannotBuild: 'สร้างส่วนนี้ไม่ได้',
  whereFixed: 'ไม่มีการเติมตัวเลขแทน',
  toWrite: 'ส่วนนี้ต้องเขียนก่อนส่ง',
  host: 'เครื่อง',
  ip: 'IP',
  group: 'Resource group',
  product: 'อุปกรณ์',
  status: 'สถานะ',
  withLogs: 'มี log',
  sending: 'ส่งอยู่',
  hours: 'ชม.',
  days: 'วัน',
  avgEps: 'EPS เฉลี่ย',
  peakEps: 'EPS สูงสุด',
  events: 'event',
  size: 'ขนาด (GB)',
  minEps: 'EPS ต่ำสุด',
  maxEps: 'EPS สูงสุด',
  emptyHours: 'ชั่วโมงที่ไม่มี log',
  policy: 'Policy',
  fromSiem: 'จาก SIEM',
  toCases: 'เข้าเคส',
  ignored: 'ไม่เปิดเคสตามกฎ',
  acked: 'Ack แล้ว',
  pending: 'รอคัดกรอง',
  total: 'รวม',
  identity: 'จาก SIEM = เข้าเคส + ไม่เปิดเคสตามกฎ + Ack แล้ว + รอคัดกรอง ทุกแถว',
  caseNo: 'เลขเคส',
  detectedAt: 'เวลาที่พบ',
  severity: 'ระดับ',
  caseStatus: 'สถานะ',
  owner: 'ผู้รับผิดชอบ',
  fromAlerts: 'สรุปจาก alert ย้อนหลัง',
  cases: 'เคส',
  bySeverity: 'แยกตามระดับ',
  byPolicy: 'เคสแยกตาม Policy',
  closed: 'เคสที่ปิดในรอบ',
  mttd: 'MTTD',
  mttr: 'MTTR',
  within: 'ทันเป้า',
  met: 'ทันเวลา',
  missed: 'เกินเป้า',
  open: 'ยังไม่ครบกำหนด',
  users: 'ผู้ใช้',
  ips: 'IP ต้นทาง',
  country: 'ประเทศ',
  destination: 'ปลายทาง',
  groups: 'Resource group',
  share: 'สัดส่วน',
  wafEvents: 'เหตุการณ์ทั้งหมด',
  wafBlocked: 'ถูกบล็อก',
  topPaths: 'เส้นทางที่ถูกโจมตีมากที่สุด',
  topCountries: 'ประเทศต้นทาง',
  path: 'เส้นทาง',
  method: 'Method',
  finding: 'สิ่งที่พบ',
  statusCol: 'การดำเนินการ',
  seen: 'สิ่งที่พบ',
  advice: 'คำแนะนำ',
  from: 'ตั้งแต่',
  to: 'ถึง',
  threat: 'ประเภทภัยคุกคาม',
  entity: 'ผู้ใช้หรือ IP',
  count: 'จำนวน',
  rows: 'แถว',
  records: 'ข้อมูลในรายงาน',
  rangeBasis: 'กรองตามเวลาที่ตรวจพบเหตุการณ์ เวลาประเทศไทย (UTC+7) รวมวันแรกและวันสุดท้าย',
  onDemand: 'รายงานตามช่วงเวลาที่เลือก',
};

const EN: Words = {
  period: 'Reporting period',
  reportNo: 'Report number',
  customer: 'Customer',
  classification: 'Classification',
  builtAt: 'Generated',
  preparedBy: 'Prepared by',
  contents: 'Contents',
  page: 'Page',
  of: 'of',
  noData: 'No data',
  notInIssue: 'This section is not in this issue',
  cannotBuild: 'This section could not be built',
  whereFixed: 'No figures have been substituted',
  toWrite: 'This section must be written before the report goes out',
  host: 'Host',
  ip: 'IP',
  group: 'Resource group',
  product: 'Product',
  status: 'Status',
  withLogs: 'With logs',
  sending: 'Sending',
  hours: 'h',
  days: 'd',
  avgEps: 'Average EPS',
  peakEps: 'Peak EPS',
  events: 'Events',
  size: 'Volume (GB)',
  minEps: 'Lowest EPS',
  maxEps: 'Highest EPS',
  emptyHours: 'Hours without logs',
  policy: 'Policy',
  fromSiem: 'From SIEM',
  toCases: 'Opened as cases',
  ignored: 'Not opened by rule',
  acked: 'Acknowledged',
  pending: 'Awaiting triage',
  total: 'Total',
  identity: 'From SIEM = opened as cases + not opened by rule + acknowledged + awaiting triage, on every row',
  caseNo: 'Case',
  detectedAt: 'Detected',
  severity: 'Severity',
  caseStatus: 'Status',
  owner: 'Owner',
  fromAlerts: 'Derived from past alerts',
  cases: 'Cases',
  bySeverity: 'By severity',
  byPolicy: 'Cases by policy',
  closed: 'Cases closed in period',
  mttd: 'MTTD',
  mttr: 'MTTR',
  within: 'Within target',
  met: 'Within target',
  missed: 'Over target',
  open: 'Still within target',
  users: 'Users',
  ips: 'Source IPs',
  country: 'Country',
  destination: 'Destination',
  groups: 'Resource groups',
  share: 'Share',
  wafEvents: 'Security events',
  wafBlocked: 'Blocked',
  topPaths: 'Most targeted paths',
  topCountries: 'Source countries',
  path: 'Path',
  method: 'Method',
  finding: 'Finding',
  statusCol: 'Action taken',
  seen: 'What was seen',
  advice: 'Recommendation',
  from: 'From',
  to: 'To',
  threat: 'Threat',
  entity: 'User or IP',
  count: 'Count',
  rows: 'rows',
  records: 'Records included',
  rangeBasis: 'Filtered by detection time, Thai time (UTC+7). First and last day included.',
  onDemand: 'Report for a selected period',
};

export const wordsOf = (language: 'th' | 'en') => (language === 'en' ? EN : TH);

/* Severity and case status inside the document are printed as words in the document's own language, so the page
   needs no colour to be read. */
export const SEV_WORD: Record<'th' | 'en', Record<string, string>> = {
  th: { critical: 'วิกฤต', high: 'สูง', medium: 'กลาง', low: 'ต่ำ', info: 'ข้อมูล' },
  en: { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Info' },
};
export const STATUS_WORD: Record<'th' | 'en', Record<string, string>> = {
  th: { new: 'ใหม่', investigating: 'กำลังตรวจสอบ', sent: 'ส่งลูกค้าแล้ว', waiting: 'รอลูกค้าตอบ', closed: 'ปิดเคส' },
  en: { new: 'New', investigating: 'Investigating', sent: 'Sent to customer', waiting: 'Awaiting customer', closed: 'Closed' },
};

/* An Excel edition previews as sheets, so each section carries a short sheet name. */
export const SHEET_NAME: Record<ReportSectionId, string> = {
  cover: 'ปกและคำอธิบาย',
  sources: 'Log source',
  volume: 'ปริมาณ log',
  alerts: 'Alert',
  logins: 'Logins',
  cases: 'เคส',
  'open-cases': 'เคสที่ยังไม่ปิด',
  sla: 'SLA',
  top: 'Top 10',
  waf: 'WAF',
  intel: 'Threat intel',
  advice: 'คำแนะนำ',
  raw: 'Raw alerts',
};
