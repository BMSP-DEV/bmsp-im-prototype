import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Customer, Incident, Severity, Status, Violation, ViolationSeverity } from './types';

export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};
export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];

export const STATUS_LABEL: Record<Status, string> = {
  new: 'New',
  investigating: 'Investigating',
  sent: 'Sent to customer',
  waiting: 'Waiting for customer',
  closed: 'Closed',
};
export const STATUS_ORDER: Status[] = ['new', 'investigating', 'sent', 'waiting', 'closed'];

/* ---------- Time format ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* "1 incident", "3 incidents": every count shown with a noun goes through here. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function fmtClock(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor(total / 3600) % 24;
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  if (days > 0) return `${days}d ${pad(hours)}:${pad(minutes)}`;
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function fmtMinutes(min: number): string {
  if (min < 60) return `${Math.round(min * 10) / 10} min`;
  const days = Math.floor(min / 1440);
  const hours = Math.floor((min % 1440) / 60);
  const rest = Math.round(min % 60);
  const parts: string[] = [];
  if (days) parts.push(plural(days, 'day'));
  if (hours) parts.push(`${hours} h`);
  if (rest) parts.push(`${rest} min`);
  return parts.join(' ');
}

export function fmtTime(ts: number, seconds = false): string {
  const d = new Date(ts);
  const base = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return seconds ? `${base}:${pad(d.getSeconds())}` : base;
}

export function fmtDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/* Day and month only, for the ends of a short time axis. */
export function fmtDayMonth(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fmtDateTime(ts: number): string {
  return `${fmtDate(ts)} ${fmtTime(ts)}`;
}

/* A case detected earlier than today shows its date too, so the queue never reads as today. */
export function fmtDetected(ts: number, now: number): string {
  const sameDay = new Date(ts).toDateString() === new Date(now).toDateString();
  return sameDay ? fmtTime(ts) : `${new Date(ts).getDate()} ${MONTHS[new Date(ts).getMonth()]} ${fmtTime(ts)}`;
}

export function fmtAge(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  return hours < 24 ? `${hours} h` : plural(Math.floor(hours / 24), 'day');
}

/* ---------- Charts ---------- */

export function smoothPath(xy: [number, number][]): string {
  const n = xy.length;
  if (n < 2) return '';
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) slopes.push((xy[i + 1][1] - xy[i][1]) / (xy[i + 1][0] - xy[i][0]));
  const tangents = [slopes[0]];
  for (let i = 1; i < n - 1; i++) tangents.push(slopes[i - 1] * slopes[i] <= 0 ? 0 : (2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i]));
  tangents.push(slopes[n - 2]);
  let d = `M${xy[0][0]},${xy[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xy[i + 1][0] - xy[i][0]) / 3;
    d += `C${xy[i][0] + h},${xy[i][1] + tangents[i] * h} ${xy[i + 1][0] - h},${xy[i + 1][1] - tangents[i + 1] * h} ${xy[i + 1][0]},${xy[i + 1][1]}`;
  }
  return d;
}

export function useWidth<T extends HTMLElement>(initial: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    if (!ref.current) return;
    /* Measure before the first paint, so a layout that depends on the width never shows the wrong one first. */
    setWidth(ref.current.clientWidth - parseFloat(getComputedStyle(ref.current).paddingLeft) - parseFloat(getComputedStyle(ref.current).paddingRight));
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/* Height of a box whose size comes from the layout, so a chart can fill the room it is given. */
export function useHeight<T extends HTMLElement>(initial: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState(initial);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, height];
}

/* ---------- SLA: MTTD = Detect to email sent, MTTR = email sent to case closed ---------- */

export type SlaLevel = 'ok' | 'warn' | 'bad' | 'done';

export interface SlaState {
  phase: 'mttd' | 'mttr' | 'done';
  elapsed: number;
  target: number;
  remaining: number;
  pct: number;
  level: SlaLevel;
  paused: boolean;
}

export function slaOf(inc: Incident, customer: Customer, now: number): SlaState {
  const t = customer.sla[inc.severity];
  if (inc.closedAt) {
    const elapsed = inc.closedAt - (inc.sentAt ?? inc.detectedAt) - (inc.sentAt ? inc.pausedMs : inc.mttdPausedMs);
    const target = t.mttr * 60000;
    return { phase: 'done', elapsed, target, remaining: target - elapsed, pct: 0, level: 'done', paused: false };
  }
  const phase = inc.sentAt ? 'mttr' : 'mttd';
  const start = inc.sentAt ?? inc.detectedAt;
  const target = (phase === 'mttr' ? t.mttr : t.mttd) * 60000;
  const paused = inc.pausedAt !== null;
  const elapsed = (inc.pausedAt ?? now) - start - (phase === 'mttr' ? inc.pausedMs : inc.mttdPausedMs);
  const remaining = target - elapsed;
  const pct = Math.max(0, Math.min(1, remaining / target));
  /* A paused case cannot run out, so it is never "near". One already over SLA stays over. */
  const level: SlaLevel = remaining <= 0 ? 'bad' : pct < 0.25 && !paused ? 'warn' : 'ok';
  return { phase, elapsed, target, remaining, pct, level, paused };
}

/* Every status change goes through here, so the SLA pause can never drift from the status. */
export function withStatus(inc: Incident, status: Status, now = Date.now()): Incident {
  const entering = inc.status !== 'waiting' && status === 'waiting';
  const leaving = inc.status === 'waiting' && status !== 'waiting';
  return {
    ...inc,
    status,
    pausedMs: leaving && inc.pausedAt ? inc.pausedMs + (now - inc.pausedAt) : inc.pausedMs,
    pausedAt: entering ? now : leaving ? null : inc.pausedAt,
  };
}

export function pausedTotal(inc: Incident, now: number): number {
  return inc.pausedMs + (inc.pausedAt ? now - inc.pausedAt : 0);
}

/* Lists read top to bottom as these bands. A paused clock is not urgent, so it comes last. */
export const SLA_BANDS = [
  { label: 'SLA breached', tone: 'bad' },
  { label: 'Near breach', tone: 'warn' },
  { label: 'On track', tone: 'ok' },
  { label: 'Paused, waiting for customer', tone: 'paused' },
] as const;

export function slaBand(s: SlaState): number {
  if (s.level === 'bad') return 0;
  if (s.paused) return 3;
  return s.level === 'warn' ? 1 : 2;
}

/* A customer's open cases in words, in the bands' own names: what a screen reader says on the rows of
   the customer menu and of the queue's customer filter. A count of zero is left out, not read as "0". */
export function slaRiskText(breached: number, near: number, open: number): string {
  if (!open) return 'No open incidents';
  const risk: string[] = [];
  if (breached) risk.push(`${SLA_BANDS[0].label}: ${breached}`);
  if (near) risk.push(`${SLA_BANDS[1].label}: ${near}`);
  return [...(risk.length ? risk : ['No SLA risk']), `${plural(open, 'open incident')}`].join(' · ');
}

/* ---------- Hooks ---------- */

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/* Runs on a timer rather than animation frames, so numbers still land when the tab is in the background. */
export function useCountUp(target: number, ms = 700): number {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [value, setValue] = useState(reduced ? target : 0);
  const from = useRef(reduced ? target : 0);
  useEffect(() => {
    if (reduced) {
      setValue(target);
      return;
    }
    const start = from.current;
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      const progress = Math.min(1, (performance.now() - startedAt) / ms);
      const next = start + (target - start) * (1 - (1 - progress) ** 3);
      from.current = next;
      setValue(next);
      if (progress === 1) window.clearInterval(timer);
    }, 30);
    return () => window.clearInterval(timer);
  }, [target, ms, reduced]);
  return value;
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(`im2:${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: unknown) {
  try {
    window.localStorage.setItem(`im2:${key}`, JSON.stringify(value));
  } catch {
    /* Storage can be blocked. The prototype still works for the session. */
  }
}

type Updater<T> = T | ((prev: T) => T);

/* Survives reloads. Used for per-user preferences like columns and theme. */
export function useStored<T>(key: string, fallback: T): [T, (next: Updater<T>) => void] {
  const [value, setValue] = useState<T>(() => readStored(key, fallback));
  useEffect(() => {
    setValue(readStored(key, fallback));
    // fallback is a literal default, the key alone decides when to re-read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(
    (next: Updater<T>) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        writeStored(key, resolved);
        return resolved;
      });
    },
    [key],
  );
  return [value, set];
}

/* A link from another page: Violations opens on the Securonix groups still waiting at one customer, for one Policy if
   given. Rules and channels only see Securonix, so AlienVault alarms stay out of the count. It sets the page's own
   filters, so the analyst sees them and can clear them. */
export function showPendingViolations(e: { preventDefault: () => void }, customerId: string, policy = '') {
  e.preventDefault();
  const filters: Record<string, unknown> = { view: 'pending', sev: [], customers: [customerId], sources: ['Securonix'], text: policy, sel: null };
  for (const [key, value] of Object.entries(filters)) memory.set(`violations:${key}`, value);
  navigate('/violations');
}

/* Open Log Source on an unbound resource group, from an alert that waits on it. */
export function showSourceGroup(e: { preventDefault: () => void }, resourceGroup: string) {
  e.preventDefault();
  const place: Record<string, unknown> = { tab: 'todo', text: '', sel: `grp:${resourceGroup}` };
  for (const [key, value] of Object.entries(place)) memory.set(`sources:${key}`, value);
  navigate('/sources');
}

const memory = new Map<string, unknown>();

/* Survives leaving a page, so filters are still there after opening a case and coming back. */
export function useMemory<T>(key: string, initial: T): [T, (next: Updater<T>) => void] {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  const set = useCallback(
    (next: Updater<T>) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        memory.set(key, resolved);
        return resolved;
      });
    },
    [key],
  );
  return [value, set];
}

export function setQueueOrder(ids: string[]) {
  memory.set('queue:order', ids);
}

export function getQueueOrder(): string[] {
  return (memory.get('queue:order') as string[]) ?? [];
}

/* ---------- Routing ---------- */

export function useRoute(): string[] {
  const parse = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [parts, setParts] = useState(parse);
  useEffect(() => {
    const onChange = () => setParts(parse());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parts;
}

export function navigate(path: string) {
  window.location.hash = path;
}

/* Moves without adding a history entry, so stepping through a queue does not fill the back button. */
export function replaceRoute(path: string) {
  window.location.replace(`#${path}`);
}

/* Thai keyboards send different characters for J, K and /, so shortcuts read the physical key. */
/* Single-letter shortcuts (J K A S /) can be switched off from the account menu. */
export const lettersOff = () => document.documentElement.dataset.shortcuts === 'off';

export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/* A sheet, dialog, menu or popover is open: letter shortcuts wait until it closes. */
export function hasOpenLayer(): boolean {
  return document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [data-slot="popover-content"]') !== null;
}

/* ---------- Export: all fields, with a BOM so Excel keeps Thai text intact ---------- */

export function flattenIncident(inc: Incident, customer: Customer): Record<string, string> {
  const dept = customer.departments.find((d) => d.id === inc.departmentId);
  const base: Record<string, string> = {
    id: inc.id,
    customer_code: customer.code,
    customer_name: customer.name,
    partner: customer.partner,
    department: dept?.name ?? '',
    title: inc.title,
    severity: SEVERITY_LABEL[inc.severity],
    status: STATUS_LABEL[inc.status],
    assignee: inc.assignee ?? '',
    detected_at: new Date(inc.detectedAt).toISOString(),
    email_sent_at: inc.sentAt ? new Date(inc.sentAt).toISOString() : '',
    closed_at: inc.closedAt ? new Date(inc.closedAt).toISOString() : '',
    reopened: String(inc.reopened),
    sla_paused_minutes: String(Math.round((pausedTotal(inc, Date.now()) + inc.mttdPausedMs) / 60000)),
  };
  for (const group of inc.groups) {
    for (const item of group.items) base[item.key] = item.value ?? '';
  }
  return base;
}

export function downloadCsv(filename: string, rows: Record<string, string>[]): number {
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const escape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h] ?? '')).join(','))];
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return headers.length;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

/* ---------- Violations ---------- */

export const VIOLATION_SEVERITY_ORDER: ViolationSeverity[] = ['critical', 'high', 'medium', 'low', 'info'];
export const VIOLATION_SEVERITY_LABEL: Record<ViolationSeverity, string> = { ...SEVERITY_LABEL, info: 'Info' };

/* Where a violation stands is derived, never stored twice: a case wins over an ack. */
export type ViolationState = 'pending' | 'acked' | 'case';
export const VIOLATION_STATE_LABEL: Record<ViolationState, string> = { pending: 'To triage', acked: 'Acked', case: 'Incident opened' };
export function violationState(v: Violation): ViolationState {
  if (v.caseId) return 'case';
  return v.ack ? 'acked' : 'pending';
}

/* High or Critical that nobody has acked or turned into a case for 8 hours. */
export const UNACTIONED_MS = 8 * 3_600_000;
export function isUnactioned(v: Violation, now: number): boolean {
  return violationState(v) === 'pending' && (v.severity === 'critical' || v.severity === 'high') && now - v.at > UNACTIONED_MS;
}

/* Repeats of one detection collapse into one row: same customer, policy, threat, severity and state,
   each within an hour of the previous one. Groups never split across pages because grouping runs on the whole list. */
export interface ViolationGroup {
  key: string;
  head: Violation;
  items: Violation[];
  first: number;
  last: number;
}
export function groupViolations(list: Violation[]): ViolationGroup[] {
  const sorted = [...list].sort((a, z) => z.at - a.at);
  const open = new Map<string, ViolationGroup>();
  const groups: ViolationGroup[] = [];
  for (const v of sorted) {
    const sig = [v.customerId, v.source, v.policy, v.threat, v.severity, violationState(v), v.caseId ?? ''].join('|');
    const g = open.get(sig);
    if (g && g.first - v.at <= 3_600_000) {
      g.items.push(v);
      g.first = v.at;
      continue;
    }
    const next = { key: `${sig}|${v.id}`, head: v, items: [v], first: v.at, last: v.at };
    open.set(sig, next);
    groups.push(next);
  }
  return groups;
}
