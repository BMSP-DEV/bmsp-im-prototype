/* Intake (IM-01, IM-03 … IM-05): new incidents typed in or imported from a file, each tied to its Securonix number,
   and the prototype's stand-in for the Securonix API that fills them in and closes them there. */

import { INCIDENTS, LOG_SOURCES } from './mock';
import { SEVERITY_ORDER } from './lib';
import type { Customer, Incident, Severity, SopKind } from './types';

/* ---------- One new incident, before it has a number ---------- */

export interface IncidentDraft {
  customerId: string;
  departmentId: string;
  securonixNo: string;
  title: string;
  severity: Severity;
  detectedAt: number;
  logSource: string;
  srcIp: string;
  hostname: string;
}

/* Securonix numbers are text: digits only, leading zeros kept exactly as typed. */
export const SECURONIX_NO_MAX = 20;
export function securonixNoProblem(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Securonix No is required.';
  if (!/^\d+$/.test(v)) return 'Use digits only, e.g. 00418820.';
  if (v.length > SECURONIX_NO_MAX) return `Use at most ${SECURONIX_NO_MAX} digits.`;
  return null;
}

/* The incident at the same customer that already carries this number. An open one blocks a second incident;
   a closed one does not, since Securonix may raise the same number again after it was closed. */
export function sameNumber(incidents: Incident[], customerId: string, no: string) {
  const hits = incidents.filter((i) => i.customerId === customerId && i.securonixNo === no.trim());
  return { open: hits.find((i) => i.status !== 'closed') ?? null, closed: hits.find((i) => i.status === 'closed') ?? null };
}

const KIND_WORDS: [SopKind, RegExp][] = [
  ['auth', /login|logon|brute|credential|password|vpn|mfa/i],
  ['phish', /phish|spam|attachment/i],
  ['web', /web|sql|xss|shell|checkout|script/i],
  ['malware', /malware|ransom|powershell|macro|loader|trojan|virus/i],
  ['priv', /admin|privileg|root|service account/i],
  ['network', /traffic|scan|c2|dns|beacon|lateral|transfer|outbound|port/i],
];
const KIND_LABEL: Record<SopKind, string> = { auth: 'Authentication', malware: 'Malware', network: 'Network', phish: 'Phishing', priv: 'Privilege abuse', web: 'Web attack', policy: 'Policy violation' };
const kindOf = (title: string): SopKind => KIND_WORDS.find(([, re]) => re.test(title))?.[0] ?? 'policy';

/* Only what the person gave is filled; the rest waits for the pull from Securonix. */
export function incidentFromDraft(d: IncidentDraft, id: string, by: string, how: string): Incident {
  const template = INCIDENTS[0];
  const now = Date.now();
  const kind = kindOf(d.title);
  const values: Record<string, string | null> = { rule_name: d.title, category: KIND_LABEL[kind], log_source: d.logSource, src_ip: d.srcIp || null, hostname: d.hostname || null };
  return {
    ...template,
    id,
    customerId: d.customerId,
    securonixNo: d.securonixNo.trim(),
    departmentId: d.departmentId,
    title: d.title,
    kind,
    severity: d.severity,
    status: 'new',
    assignee: null,
    logSource: d.logSource,
    detectedAt: d.detectedAt,
    sentAt: null,
    closedAt: null,
    reopened: 0,
    pausedMs: 0,
    pausedAt: null,
    mttdPausedMs: 0,
    parsedBy: 'IM2',
    sopApplied: false,
    pdf: 'ready',
    groups: template.groups.map((g) => ({ ...g, items: g.items.map((f) => ({ ...f, value: f.key in values ? values[f.key] : null })) })),
    syncable: {},
    rawLog: '(waiting for data from Securonix)',
    comments: [],
    deliveries: [],
    activity: [{ id: `${id}-a0`, at: now, actor: by, text: how }],
    securonixPull: undefined,
    securonixClose: undefined,
  };
}

/* ---------- Prototype stand-in for the Securonix API ---------- */

/* Known numbers give every outcome, so each can be shown: ending in 404 is not in Securonix, ending in 503 times out
   on the first try, ending in 500 fails the first close, ending in 409 was already closed there. */
export const DEMO_NUMBERS_NOTE = 'Prototype: a number ending in 404 is not found in Securonix; one ending in 503 fails to connect on the first try.';

function seeded(text: string) {
  let s = [...text].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type PullOutcome = { kind: 'found'; values: Record<string, string>; raw: string } | { kind: 'not-found' } | { kind: 'unreachable'; text: string };

export function securonixLookup(inc: Incident, code: string, attempt: number): PullOutcome {
  const no = inc.securonixNo ?? '';
  if (no.endsWith('404')) return { kind: 'not-found' };
  if (no.endsWith('503') && attempt === 1) return { kind: 'unreachable', text: 'Connection to Securonix timed out after 30 s' };
  const r = seeded(no);
  const n = (a: number, b: number) => Math.floor(r() * (b - a + 1)) + a;
  const pick = <T,>(list: T[]) => list[n(0, list.length - 1)];
  const hex = (len: number) => Array.from({ length: len }, () => n(0, 15).toString(16)).join('');
  const hasFile = inc.kind === 'malware' || inc.kind === 'web' || inc.kind === 'phish';
  const values: Record<string, string> = {
    risk_score: String(n(40, 98)),
    event_count: String(n(3, 640)),
    violation_id: `SNX-${n(100000, 999999)}`,
    src_ip: `10.${n(10, 60)}.${n(1, 40)}.${n(2, 250)}`,
    dst_ip: `${pick(['203.0.113', '198.51.100'])}.${n(2, 250)}`,
    dst_port: String(pick([443, 445, 3389, 53, 8080])),
    protocol: pick(['TCP', 'UDP']),
    geo: pick(['Thailand', 'Singapore', 'Netherlands', 'Unknown location']),
    hostname: `${code}-WS-${String(n(11, 980)).padStart(4, '0')}`,
    os: inc.kind === 'web' ? 'Ubuntu 22.04' : 'Windows 11 23H2',
    username: pick(['s.kittipong', 'n.warisa', 'p.chaiwat', 'a.supansa', 't.anucha']),
    user_dept: pick(['Accounting', 'Warehouse', 'IT', 'Procurement']),
    file_name: hasFile ? pick(['invoice_0811.docm', 'update.ps1', 'upload.php', 'svchost32.exe']) : 'Not applicable',
    sha256: hasFile ? hex(64) : 'Not applicable',
  };
  const raw = JSON.stringify({ incidentId: no, tenant: code, violator: values.username, policyname: inc.title, riskscore: Number(values.risk_score), ipaddress: values.src_ip, destinationaddress: values.dst_ip, resourcehostname: values.hostname, eventcount: Number(values.event_count) }, null, 2);
  return { kind: 'found', values, raw };
}

export type CloseOutcome = { ok: true; text: string } | { ok: false; text: string };

/* tokenProblem: why the person's own token cannot be used, or null when it works. */
export function securonixClose(no: string, attempt: number, tokenProblem: string | null, user: string): CloseOutcome {
  if (tokenProblem) return { ok: false, text: tokenProblem };
  if (no.endsWith('500') && attempt === 1) return { ok: false, text: 'Securonix returned 500 Internal Server Error' };
  if (no.endsWith('409')) return { ok: true, text: 'Already closed on Securonix; nothing changed there' };
  return { ok: true, text: `Closed on Securonix as ${user}` };
}

/* ---------- Import file ---------- */

export type ColumnKey = 'securonixNo' | 'customer' | 'title' | 'severity' | 'detectedAt' | 'department' | 'logSource' | 'srcIp' | 'hostname';
export const IMPORT_COLUMNS: { key: ColumnKey; header: string; required: boolean; aliases: string[] }[] = [
  { key: 'securonixNo', header: 'Securonix No', required: true, aliases: ['securonix no.', 'securonix_no', 'securonix incident id', 'securonix id', 'incident id'] },
  { key: 'customer', header: 'Customer code', required: true, aliases: ['site', 'customer', 'site code'] },
  { key: 'title', header: 'Title', required: true, aliases: ['incident title', 'name'] },
  { key: 'severity', header: 'Severity', required: true, aliases: ['priority'] },
  { key: 'detectedAt', header: 'Detected at', required: true, aliases: ['detected', 'detected time', 'event time'] },
  { key: 'department', header: 'Department', required: false, aliases: ['branch', 'group'] },
  { key: 'logSource', header: 'Log source', required: false, aliases: ['source'] },
  { key: 'srcIp', header: 'Source IP', required: false, aliases: ['src ip', 'src_ip'] },
  { key: 'hostname', header: 'Hostname', required: false, aliases: ['host'] },
];
export const MAX_IMPORT_ROWS = 500;

/* A sheet as text. numeric marks cells Excel stored as numbers, where leading zeros are already gone. */
export interface SheetData {
  rows: string[][];
  numeric: boolean[][];
}

export interface ImportRow {
  line: number;
  cells: Partial<Record<ColumnKey, string>>;
  draft: IncidentDraft | null;
  errors: string[];
  warnings: string[];
}

export interface ImportCheck {
  rows: ImportRow[];
  missing: string[];
  /* Rows past the limit, which are not read. */
  over: number;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/* "2026-12-09 22:40", ISO, or "9/12/2026 22:40" (day first, as written in Thailand).
   Times without a zone are Thai time (ICT, UTC+7), whatever zone the browser is in. */
const ict = (y: number, mo: number, d: number, h: number, mi: number, s: number) => Date.UTC(y, mo - 1, d, h, mi, s) - 7 * 3_600_000;
export function parseWhen(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) return ict(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) return ict(+m[3], +m[2], +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const iso = Date.parse(t);
  return Number.isNaN(iso) ? null : iso;
}

export function checkImport(sheet: SheetData, customers: Customer[], incidents: Incident[]): ImportCheck {
  const [head = [], ...body] = sheet.rows;
  const colOf = new Map<ColumnKey, number>();
  head.forEach((h, i) => {
    const col = IMPORT_COLUMNS.find((c) => norm(c.header) === norm(h) || c.aliases.includes(norm(h)));
    if (col && !colOf.has(col.key)) colOf.set(col.key, i);
  });
  const missing = IMPORT_COLUMNS.filter((c) => c.required && !colOf.has(c.key)).map((c) => c.header);
  const filled = body.map((cells, i) => ({ cells, i })).filter(({ cells }) => cells.some((c) => c.trim()));
  if (missing.length) return { rows: [], missing, over: 0 };
  const seen = new Map<string, number>();
  const rows = filled.slice(0, MAX_IMPORT_ROWS).map<ImportRow>(({ cells: raw, i }) => {
    const line = i + 2;
    const cells: Partial<Record<ColumnKey, string>> = {};
    for (const [key, at] of colOf) cells[key] = (raw[at] ?? '').trim();
    const errors: string[] = [];
    const warnings: string[] = [];
    const no = cells.securonixNo ?? '';
    const noProblem = securonixNoProblem(no);
    if (noProblem) errors.push(no ? `Securonix No: ${noProblem}` : 'Securonix No is missing.');
    else if (sheet.numeric[i + 1]?.[colOf.get('securonixNo') as number]) warnings.push('Excel stored this number as a number, so any leading zeros are already lost. Format the column as Text.');
    const customer = customers.find((c) => c.code.toLowerCase() === (cells.customer ?? '').toLowerCase());
    if (!cells.customer) errors.push('Customer code is missing.');
    else if (!customer) errors.push(`Customer code ${cells.customer} not found.`);
    if (!cells.title) errors.push('Title is missing.');
    const severity = SEVERITY_ORDER.find((s) => s === (cells.severity ?? '').toLowerCase());
    if (!severity) errors.push(cells.severity ? `Severity "${cells.severity}" is not Critical, High, Medium or Low.` : 'Severity is missing.');
    /* A date typed into Excel arrives as a serial day count. */
    const whenCol = colOf.get('detectedAt') as number;
    const serial = Number(cells.detectedAt);
    if (sheet.numeric[i + 1]?.[whenCol] && serial > 20000 && serial < 80000) cells.detectedAt = excelDate(serial);
    const at = parseWhen(cells.detectedAt ?? '');
    if (at === null) errors.push(cells.detectedAt ? `Detected at "${cells.detectedAt}" is not a date. Use 2026-12-09 22:40.` : 'Detected at is missing.');
    const department = customer && (cells.department ? customer.departments.find((d) => norm(d.name) === norm(cells.department as string)) : customer.departments[0]);
    if (customer && !department) errors.push(`Department "${cells.department}" not found at ${customer.code}.`);
    if (customer && !noProblem) {
      const key = `${customer.id}|${no}`;
      const earlier = seen.get(key);
      if (earlier) errors.push(`Same Securonix No as row ${earlier}.`);
      else seen.set(key, line);
      const { open, closed } = sameNumber(incidents, customer.id, no);
      if (open) errors.push(`Already in IM2 as ${open.id}.`);
      else if (closed) warnings.push(`${closed.id} had this number and is closed. A new incident will be added.`);
    }
    const source = cells.logSource ? (LOG_SOURCES.find((s) => s.toLowerCase() === cells.logSource?.toLowerCase()) ?? cells.logSource) : 'Securonix';
    const draft =
      errors.length === 0 && customer && department && severity && at !== null
        ? { customerId: customer.id, departmentId: department.id, securonixNo: no, title: cells.title as string, severity, detectedAt: at, logSource: source, srcIp: cells.srcIp ?? '', hostname: cells.hostname ?? '' }
        : null;
    return { line, cells, draft, errors, warnings };
  });
  return { rows, missing, over: Math.max(0, filled.length - MAX_IMPORT_ROWS) };
}

/* ---------- Reading CSV and XLSX in the browser ---------- */

export function parseCsv(text: string): SheetData {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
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
  return { rows, numeric: rows.map((r) => r.map(() => false)) };
}

/* An .xlsx is a zip of XML files. This reads the first sheet with the browser's own inflate, no library. */
export async function parseXlsx(buffer: ArrayBuffer): Promise<SheetData> {
  const files = await unzip(buffer, (name) => name === 'xl/workbook.xml' || name === 'xl/_rels/workbook.xml.rels' || name === 'xl/sharedStrings.xml' || name.startsWith('xl/worksheets/'));
  const xml = (name: string) => (files.has(name) ? new DOMParser().parseFromString(files.get(name) as string, 'application/xml') : null);
  const workbook = xml('xl/workbook.xml');
  const rels = xml('xl/_rels/workbook.xml.rels');
  const firstSheet = workbook?.getElementsByTagName('sheet')[0];
  const relId = firstSheet?.getAttribute('r:id') ?? firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = [...(rels?.getElementsByTagName('Relationship') ?? [])].find((r) => r.getAttribute('Id') === relId)?.getAttribute('Target');
  const sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : [...files.keys()].find((k) => k.startsWith('xl/worksheets/sheet'));
  const sheet = sheetPath ? xml(sheetPath) : null;
  if (!sheet) throw new Error('No sheet found in this file.');
  const shared = [...(xml('xl/sharedStrings.xml')?.getElementsByTagName('si') ?? [])].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent ?? '').join(''));
  const rows: string[][] = [];
  const numeric: boolean[][] = [];
  for (const r of [...sheet.getElementsByTagName('row')]) {
    const at = Number(r.getAttribute('r') ?? rows.length + 1) - 1;
    const cells: string[] = [];
    const nums: boolean[] = [];
    for (const c of [...r.getElementsByTagName('c')]) {
      const col = colIndex(c.getAttribute('r') ?? '') ?? cells.length;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let text = v;
      if (type === 's') text = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') text = [...c.getElementsByTagName('t')].map((t) => t.textContent ?? '').join('');
      else if (type === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
      const isNumber = (!type || type === 'n') && v !== '';
      cells[col] = text;
      nums[col] = isNumber;
    }
    rows[at] = Array.from(cells, (x) => x ?? '');
    numeric[at] = Array.from(nums, (x) => x ?? false);
  }
  const all = Array.from(rows, (x) => x ?? []);
  return { rows: all, numeric: Array.from(numeric, (x) => x ?? []) };
}

function excelDate(serial: number) {
  const d = new Date(Math.round((serial - 25569) * 86_400_000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function colIndex(ref: string): number | null {
  const letters = ref.match(/^[A-Z]+/)?.[0];
  if (!letters) return null;
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

async function unzip(buffer: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, string>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('This is not a valid .xlsx file.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, string>();
  const decoder = new TextDecoder();
  for (let k = 0; k < count; k++) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.slice(start, start + size);
    if (method === 0) out.set(name, decoder.decode(data));
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out.set(name, await new Response(stream).text());
    }
  }
  return out;
}

export async function readSheet(file: File): Promise<SheetData> {
  if (/\.xlsx$/i.test(file.name)) return parseXlsx(await file.arrayBuffer());
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  throw new Error('Use a .csv or .xlsx file. Save older .xls files as .xlsx first.');
}

/* ---------- Sample files (IM-05) ---------- */

export const SAMPLE_ROWS: string[][] = [
  ['Securonix No', 'Customer code', 'Title', 'Severity', 'Detected at', 'Department', 'Log source', 'Source IP', 'Hostname'],
  ['00418820', 'SNK', 'Repeated failed logins on mail gateway', 'High', '2026-12-09 22:40', 'IT Security สำนักงานใหญ่', 'Securonix', '203.0.113.45', ''],
  ['31512077', 'PPE', 'Outbound connection to rare domain from control network', 'Medium', '2026-12-10 01:15', '', 'Securonix', '', 'PPE-OT-0112'],
  ['07730503', 'TLT', 'Skimming script loaded on checkout page', 'Critical', '2026-12-10 06:05', 'ฝ่าย IT', 'Securonix', '198.51.100.23', 'TLT-WEB-0041'],
];
export const SAMPLE_XLSX = `${import.meta.env.BASE_URL}samples/im2-incident-import-sample.xlsx`;

export function downloadSampleCsv() {
  const escape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const blob = new Blob(['﻿' + SAMPLE_ROWS.map((r) => r.map(escape).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'im2-incident-import-sample.csv';
  link.click();
  URL.revokeObjectURL(url);
}
