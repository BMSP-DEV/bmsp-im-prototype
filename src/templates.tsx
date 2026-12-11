import { createContext, Fragment, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FileLock2, Paperclip, ShieldCheck } from 'lucide-react';
import { fmtDateTime, fmtTime, SEVERITY_LABEL, STATUS_LABEL } from './lib';
import { INCIDENTS, SOPS } from './mock';
import { useStore } from './store';
import { effectiveRule } from './policies';
import type { Customer, DictType, FrameSlot, Letterhead, Incident, PolicyDefaultUse, PolicyRule, ReportFrame, SlotKind, SmtpConfig, Template, TemplateBlock, TemplateKind, TemplateLook, TemplateRule } from './types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';

/* ---------- Which template a case gets, and why ---------- */

/* Customer beats Partner beats log source; a rule naming two of them beats either one alone. */
export const ruleWeight = (r: TemplateRule) => (r.customerId ? 4 : 0) + (r.partner ? 2 : 0) + (r.logSource ? 1 : 0);

export function ruleMatches(r: TemplateRule, customer: Customer, logSource: string | null) {
  return (!r.customerId || r.customerId === customer.id) && (!r.partner || r.partner === customer.partner) && (!r.logSource || r.logSource === logSource);
}

export function matchingRules(kind: TemplateKind, customer: Customer, logSource: string | null, rules: TemplateRule[]) {
  return rules.filter((r) => r.kind === kind && ruleMatches(r, customer, logSource)).sort((a, b) => ruleWeight(b) - ruleWeight(a));
}

export function ruleLabel(r: Pick<TemplateRule, 'customerId' | 'partner' | 'logSource'>, customers: Customer[]) {
  const parts: string[] = [];
  if (r.customerId) parts.push(`Customer ${customers.find((c) => c.id === r.customerId)?.code ?? r.customerId}`);
  if (r.partner) parts.push(`Partner ${r.partner}`);
  if (r.logSource) parts.push(`Log source ${r.logSource}`);
  return parts.join(' + ');
}

export interface Resolved {
  template: Template;
  rule: TemplateRule | null;
  reason: string;
}

export function resolveTemplate(kind: TemplateKind, customer: Customer, logSource: string | null, templates: Template[], rules: TemplateRule[], customers: Customer[]): Resolved {
  const fallback = templates.find((t) => t.kind === kind && t.builtIn) as Template;
  const rule = matchingRules(kind, customer, logSource, rules)[0] ?? null;
  const template = (rule && templates.find((t) => t.id === rule.templateId)) || fallback;
  return { template, rule, reason: rule ? `By rule ${ruleLabel(rule, customers)}` : 'Default, no rule matches' };
}

/* The report template an incident goes out with: the one its Auto Incident Policy rule picks (the Site's own
   rule, else the default policy in effect there), or the Default when nothing picks one. */
export function reportTemplateFor(inc: Pick<Incident, 'customerId' | 'policy'>, templates: Template[], policies: PolicyRule[], defaults: PolicyRule[], use: PolicyDefaultUse[]): Resolved {
  const fallback = templates.find((t) => t.kind === 'report' && t.builtIn) as Template;
  if (!inc.policy) return { template: fallback, rule: null, reason: 'Default. No Auto Incident Policy opened this incident' };
  const { rule, from } = effectiveRule(policies, defaults, use, inc.customerId, inc.policy);
  const picked = rule?.templateId ? templates.find((t) => t.id === rule.templateId && t.kind === 'report') : undefined;
  if (picked) return { template: picked, rule: null, reason: `Picked by the ${from === 'default' ? 'default policy' : 'Auto Incident Policy'} for "${inc.policy}"` };
  return { template: fallback, rule: null, reason: rule ? `Default. The policy for "${inc.policy}" picks no template` : `Default. "${inc.policy}" has no Auto Incident Policy` };
}

/* ---------- Field dictionary: every case field a report can show, and what kind of thing it is ---------- */

export interface DictColumn {
  key: string;
  label: string;
}
export interface DictField {
  key: string;
  label: string;
  type: DictType;
  group: string;
  columns?: DictColumn[];
}

export const DICTIONARY: DictField[] = [
  { key: 'incident_id', label: 'Incident no.', type: 'text', group: 'Case' },
  { key: 'title', label: 'Title', type: 'text', group: 'Case' },
  { key: 'severity', label: 'Severity', type: 'text', group: 'Case' },
  { key: 'status', label: 'Status', type: 'text', group: 'Case' },
  { key: 'assignee', label: 'Assignee', type: 'text', group: 'Case' },
  { key: 'customer_name', label: 'Customer', type: 'text', group: 'Case' },
  { key: 'detected_at', label: 'Detected at', type: 'text', group: 'Case' },
  ...INCIDENTS[0].groups.flatMap((g) => g.items.map((i): DictField => ({ key: i.key, label: i.label, type: 'text', group: g.title }))),
  { key: 'sop_analysis', label: 'Analysis', type: 'longtext', group: 'Analysis' },
  { key: 'sop_recommendation', label: 'Recommendation', type: 'longtext', group: 'Analysis' },
  { key: 'raw_log', label: 'Raw log', type: 'longtext', group: 'Analysis' },
  { key: 'iocs', label: 'Indicators', type: 'table', group: 'Tables', columns: [{ key: 'type', label: 'Type' }, { key: 'value', label: 'Value' }] },
  { key: 'sop_steps', label: 'Response steps', type: 'table', group: 'Tables', columns: [{ key: 'no', label: 'No.' }, { key: 'step', label: 'Step' }] },
  { key: 'timeline', label: 'Timeline', type: 'table', group: 'Tables', columns: [{ key: 'at', label: 'Time' }, { key: 'by', label: 'By' }, { key: 'what', label: 'What' }] },
];
export const DICT: Record<string, DictField> = Object.fromEntries(DICTIONARY.map((f) => [f.key, f]));
export const DICT_GROUPS = [...new Set(DICTIONARY.map((f) => f.group))].map((title) => ({ title, items: DICTIONARY.filter((f) => f.group === title) }));
export const FIELD_LABEL: Record<string, string> = Object.fromEntries(DICTIONARY.map((f) => [f.key, f.label]));
export const TYPE_LABEL: Record<SlotKind, string> = { text: 'Short values', longtext: 'Paragraphs', table: 'Table', fixed: 'Fixed text' };

export const PLACEHOLDERS = [
  { key: 'incident_id', label: 'Incident no.' },
  { key: 'title', label: 'Title' },
  { key: 'customer_code', label: 'Customer code' },
  { key: 'customer_name', label: 'Customer name' },
  { key: 'severity', label: 'Severity' },
  { key: 'detected_at', label: 'Detected at' },
];

export function fill(text: string | undefined, inc: Incident, customer: Customer) {
  const values: Record<string, string> = {
    incident_id: inc.id,
    title: inc.title,
    customer_code: customer.code,
    customer_name: customer.name,
    severity: SEVERITY_LABEL[inc.severity],
    detected_at: fmtDateTime(inc.detectedAt),
  };
  return (text ?? '').replace(/\{\{(\w+)\}\}/g, (m, key: string) => values[key] ?? m);
}

const NO_DATA = 'ไม่มีข้อมูล';

/* The template page draws a template with each field as its key, {{incident_id}}, instead of one case's value:
   a template belongs to no customer, and the key says exactly which field of the incident goes there. */
const FieldKeys = createContext(false);
const Key = ({ k }: { k: string }) => <span className="fld">{`{{${k}}}`}</span>;
/* Text with placeholders, the placeholders marked as keys. Empty text stays falsy. */
function keyed(text: string | undefined): ReactNode {
  if (!text) return '';
  const parts = text.split(/(\{\{\w+\}\})/g);
  return parts.length === 1 ? text : parts.map((p, i) => (i % 2 ? <Key key={i} k={p.slice(2, -2)} /> : p));
}

/* A text or longtext field's value for one case. */
export function fieldText(key: string, inc: Incident, customer: Customer): string {
  const sop = SOPS[inc.kind];
  switch (key) {
    case 'incident_id':
      return inc.id;
    case 'title':
      return inc.title;
    case 'severity':
      return SEVERITY_LABEL[inc.severity];
    case 'status':
      return STATUS_LABEL[inc.status];
    case 'assignee':
      return inc.assignee ?? 'Unassigned';
    case 'customer_name':
      return customer.name;
    case 'detected_at':
      return fmtDateTime(inc.detectedAt);
    case 'sop_analysis':
      return sop.analysis;
    case 'sop_recommendation':
      return sop.recommendation;
    case 'raw_log':
      return inc.rawLog.length > 420 ? `${inc.rawLog.slice(0, 420)}…` : inc.rawLog;
  }
  return inc.groups.flatMap((g) => g.items).find((f) => f.key === key)?.value ?? NO_DATA;
}

/* A table field's rows for one case, one cell per dictionary column. */
export function fieldRows(key: string, inc: Incident): string[][] {
  switch (key) {
    case 'iocs':
      return inc.groups.flatMap((g) => g.items).filter((f) => f.ioc && f.value).map((f) => [f.ioc as string, f.value as string]);
    case 'sop_steps':
      return SOPS[inc.kind].steps.map((step, i) => [String(i + 1), step]);
    case 'timeline':
      return [...inc.activity].sort((a, b) => a.at - b.at).slice(0, 8).map((a) => [fmtDateTime(a.at), a.actor, a.text]);
  }
  return [];
}

/* ---------- Report frames and where a template's fields go ---------- */

/* The frame a report template is laid out on; a template whose frame is gone falls back to the system frame. */
export const frameOf = (report: Template, frames: ReportFrame[]) => frames.find((f) => f.id === report.frameId) ?? frames.find((f) => f.builtIn) ?? frames[0];

/* The fields placed in one slot, in order, keeping only keys the dictionary has and of the slot's type. */
export const placedIn = (report: Template, slot: FrameSlot) => (slot.kind === 'fixed' ? [] : (report.placements?.[slot.id] ?? []).filter((k) => DICT[k]?.type === slot.kind));

/* Every field a template shows, in page order; a field placed twice is listed once. */
export function placedKeys(report: Template, frame: ReportFrame) {
  const keys = frame.sections.flatMap((s) => s.slots.flatMap((slot) => placedIn(report, slot)));
  return [...new Set(keys)];
}

/* What the report calls a field: the template's own name for it when it has one. */
export const fieldName = (report: Template, key: string) => report.fieldLabels?.[key]?.trim() || FIELD_LABEL[key] || key;

/* Moving a template to another frame keeps its fields: each slot's fields go to the slot of the same type at the
   same position in the new frame, else the first slot of that type; fields with no slot of their type are dropped. */
export function movePlacements(report: Template, from: ReportFrame, to: ReportFrame) {
  const slotsOf = (f: ReportFrame) => f.sections.flatMap((s) => s.slots);
  const next: Record<string, string[]> = {};
  const dropped: string[] = [];
  const counts: Partial<Record<SlotKind, number>> = {};
  for (const slot of slotsOf(from)) {
    const keys = placedIn(report, slot);
    const nth = counts[slot.kind] ?? 0;
    counts[slot.kind] = nth + 1;
    if (!keys.length) continue;
    const same = slotsOf(to).filter((s) => s.kind === slot.kind);
    const target = same[nth] ?? same[0];
    if (!target) {
      dropped.push(...keys);
      continue;
    }
    next[target.id] = [...new Set([...(next[target.id] ?? []), ...keys])];
  }
  return { placements: next, dropped: [...new Set(dropped)] };
}

/* Which templates have fields in the given slots: what removing those slots from a frame would cut. */
export function templatesUsingSlots(templates: Template[], frameId: string, slotIds: string[]) {
  return templates.filter((t) => t.kind === 'report' && t.frameId === frameId && slotIds.some((id) => (t.placements?.[id] ?? []).length));
}

/* ---------- Preview: the same rendering for the template page, the send sheet and the Outbox ---------- */

/* The email's table: the report's short fields in one table, with the incident number and detection time. */
export function ReportTable({ report, inc, customer, title }: { report: Template; inc: Incident; customer: Customer; title?: ReactNode | null }) {
  const { frames } = useStore();
  const asKeys = useContext(FieldKeys);
  const value = (k: string, v: () => string): ReactNode => (asKeys ? <Key k={k} /> : v());
  const keys = placedKeys(report, frameOf(report, frames)).filter((k) => DICT[k].type === 'text');
  const rows: [string, ReactNode][] = [
    ...(keys.includes('incident_id') ? [] : [['Incident', value('incident_id', () => inc.id)] as [string, ReactNode]]),
    ...keys.map((k): [string, ReactNode] => [fieldName(report, k), value(k, () => fieldText(k, inc, customer))]),
    ...(keys.includes('detected_at') ? [] : [['Detect', value('detected_at', () => fmtDateTime(inc.detectedAt))] as [string, ReactNode]]),
  ];
  return (
    <>
      {title !== null && (
        <p className="mail-report-head">
          {title ?? (
            <>
              {report.heading} <span className="sub">· {report.name}</span>
            </>
          )}
        </p>
      )}
      <table className="tbl tbl-plain">
        <tbody>
          {rows.map(([k, v], i) => (
            <tr key={`${k}-${i}`}>
              <td className="muted">{k}</td>
              <td className="mono">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/* One slot of a report, drawn with the case's data. With `outline` an empty slot shows where fields would go. */
function SlotBody({ slot, report, inc, customer, outline }: { slot: FrameSlot; report: Template; inc: Incident; customer: Customer; outline: boolean }) {
  const asKeys = useContext(FieldKeys);
  const value = (k: string): ReactNode => (asKeys ? <Key k={k} /> : fieldText(k, inc, customer));
  if (slot.kind === 'fixed') {
    const text = asKeys ? keyed(slot.text) : fill(slot.text, inc, customer);
    return text ? <p className="mail-text rpt-fixed">{text}</p> : outline ? <p className="rpt-empty">{slot.name} · no text yet</p> : null;
  }
  const keys = placedIn(report, slot);
  if (!keys.length) return outline ? <p className="rpt-empty">{slot.name} · {TYPE_LABEL[slot.kind].toLowerCase()}, no fields yet</p> : null;
  if (slot.kind === 'text') {
    const pairs = keys.map((k) => [fieldName(report, k), value(k)] as const);
    const cols = slot.columns ?? 1;
    const rows = Array.from({ length: Math.ceil(pairs.length / cols) }, (_, i) => pairs.slice(i * cols, i * cols + cols));
    return (
      <table className="tbl tbl-plain rpt-pairs" data-cols={cols}>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map(([label, value]) => (
                <Fragment key={label}>
                  <td className="muted">{label}</td>
                  <td className="mono">{value}</td>
                </Fragment>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (slot.kind === 'longtext') {
    return (
      <>
        {keys.map((k) => (
          <div key={k} className="rpt-long">
            <p className="rpt-label">{fieldName(report, k)}</p>
            <p className={cn('mail-text', k === 'raw_log' && !asKeys && 'rpt-code')}>{value(k)}</p>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      {keys.map((k) => {
        const rows = asKeys ? [] : fieldRows(k, inc);
        return (
          <div key={k} className="rpt-long">
            <p className="rpt-label">{fieldName(report, k)}</p>
            <table className="tbl tbl-plain rpt-rows">
              <thead>
                <tr>
                  {DICT[k].columns?.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length ? (
                  rows.map((r, i) => (
                    <tr key={i}>
                      {r.map((cell, j) => (
                        <td key={j} className={j === r.length - 1 ? undefined : 'muted'}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    {/* As a key: one row stands for every row the incident has. */}
                    <td colSpan={DICT[k].columns?.length ?? 1} className="muted">
                      {asKeys ? <Key k={k} /> : NO_DATA}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

/* A report's body: the frame's sections in order, each slot filled with the fields the template put there.
   A section with nothing to show is left out of the real report; `outline` keeps it, for editing. */
export function ReportSections({ report, frame, inc, customer, outline = false }: { report: Template; frame: ReportFrame; inc: Incident; customer: Customer; outline?: boolean }) {
  const shows = (slot: FrameSlot) => (slot.kind === 'fixed' ? !!slot.text?.trim() : placedIn(report, slot).length > 0);
  return (
    <div className="rpt">
      {frame.sections
        .filter((s) => outline || s.slots.some(shows))
        .map((s) => (
          <section key={s.id} className="rpt-sec">
            <h3 className="rpt-sec-title">{s.title || 'Untitled section'}</h3>
            {s.slots.map((slot) => (
              <SlotBody key={slot.id} slot={slot} report={report} inc={inc} customer={customer} outline={outline} />
            ))}
            {outline && !s.slots.length && <p className="rpt-empty">No slots in this section yet</p>}
          </section>
        ))}
    </div>
  );
}

/* ---------- Look: set with plain controls, read back the same way everywhere ---------- */

export const EMAIL_BLOCKS: TemplateBlock[] = ['greeting', 'opening', 'table', 'closing', 'signature', 'footnote'];
export const REPORT_BLOCKS: TemplateBlock[] = ['table'];
export const BLOCK_LABEL: Record<TemplateBlock, string> = {
  greeting: 'Greeting',
  opening: 'Opening text',
  table: 'Incident table',
  closing: 'Closing text',
  signature: 'Signature',
  footnote: 'End note',
};
/* Colours that keep white text on them and read as text on white paper (contrast 4.5:1 or more). */
export const ACCENTS = ['#1d5fd1', '#1e3a8a', '#0f766e', '#15803d', '#7c2d12', '#c2410c', '#b91c1c', '#6d28d9', '#374151'];
export const DEFAULT_ACCENT = ACCENTS[0];

/* A template's look with every gap filled, so an older template and a new one read the same way. */
export function lookOf(t: Template): TemplateLook {
  const ids = t.kind === 'email' ? EMAIL_BLOCKS : REPORT_BLOCKS;
  const look: TemplateLook = { accent: DEFAULT_ACCENT, logo: 'soc', header: 'band', align: 'left', table: 'lines', density: 'comfortable', blocks: [], ...t.look };
  const listed = look.blocks.filter((b) => ids.includes(b.id));
  const blocks = [...listed, ...ids.filter((id) => !listed.some((b) => b.id === id)).map((id) => ({ id, on: true }))];
  /* In an email the table block is the same switch as "Report table" in the content. */
  return { ...look, blocks: t.kind === 'email' ? blocks.map((b) => (b.id === 'table' ? { ...b, on: !!t.includeReport } : b)) : blocks };
}

export const HEX = /^#[0-9a-f]{6}$/i;
/* WCAG contrast of a colour against white paper. */
export function contrastOnWhite(hex: string) {
  if (!HEX.test(hex)) return 0;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/* The letterhead a customer's mail is drawn in, or null when they have none or it is switched off. */
export const letterheadFor = (customer: Customer, letterheads: Letterhead[]) => letterheads.find((f) => f.customerId === customer.id && f.on) ?? null;

/* The customer's mark: the logo uploaded for their letterhead, else their code on a tile. */
function CustomerMark({ customer, letterhead, color }: { customer: Customer; letterhead: Letterhead | null | undefined; color: string }) {
  const asKeys = useContext(FieldKeys);
  if (letterhead?.logo === 'upload' && letterhead.logoData) return <img className="letter-logo-img" src={letterhead.logoData} alt={customer.name} />;
  return (
    <span className="letter-mark" style={{ background: color }} aria-label={asKeys ? 'Customer code' : customer.name}>
      {asKeys ? '{{customer_code}}' : customer.code}
    </span>
  );
}

function Logo({ look, customer, letterhead }: { look: TemplateLook; customer: Customer; letterhead: Letterhead | null }) {
  if (look.logo === 'none') return null;
  if (look.logo === 'upload' && look.logoData) return <img className="letter-logo-img" src={look.logoData} alt={look.logoName ?? 'Logo'} />;
  if (look.logo === 'customer') return <CustomerMark customer={customer} letterhead={letterhead} color={look.header === 'band' ? 'rgba(255,255,255,0.18)' : look.accent} />;
  return (
    <span className="letter-soc">
      <ShieldCheck size={18} strokeWidth={1.75} aria-hidden />
      SOC
    </span>
  );
}

/* Text for one send that differs from the template: the analyst's edit, already filled in. */
export interface LetterText {
  opening?: string;
  closing?: string;
}

/* The message itself: header, the blocks in the order and on/off the look says, the customer's letterhead around it.
   Email or report alike; a report shows its heading in the header. */
export function Letter({
  tpl,
  report,
  inc,
  customer,
  letterhead,
  text,
  slots,
  frame,
  outline = false,
}: {
  tpl: Template;
  report: Template;
  inc: Incident;
  customer: Customer;
  letterhead: Letterhead | null;
  text?: LetterText;
  /* Controls to show in place of a block, for editing one send. */
  slots?: Partial<Record<'opening' | 'closing', ReactNode>>;
  /* A report frame to draw on instead of the template's saved one: the draft being edited. */
  frame?: ReportFrame;
  /* Show empty sections and slots, for editing a template or a frame. */
  outline?: boolean;
}) {
  const { frames } = useStore();
  const asKeys = useContext(FieldKeys);
  const look = lookOf(tpl);
  const f = (s: string | undefined): ReactNode => (asKeys ? keyed(s) : fill(s, inc, customer));
  const email = tpl.kind === 'email';
  const headText = email ? f(tpl.banner) : report.heading;
  const block = (id: TemplateBlock): ReactNode => {
    switch (id) {
      case 'greeting':
        return tpl.greeting && <p className="mail-text">{f(tpl.greeting)}</p>;
      case 'opening':
        return slots?.opening ?? ((text?.opening ?? f(tpl.opening)) && <p className="mail-text">{text?.opening ?? f(tpl.opening)}</p>);
      case 'closing':
        return slots?.closing ?? ((text?.closing ?? f(tpl.closing)) && <p className="mail-text">{text?.closing ?? f(tpl.closing)}</p>);
      case 'signature':
        return tpl.signature && <p className="mail-text letter-sign">{f(tpl.signature)}</p>;
      case 'footnote':
        return tpl.footnote && <p className="letter-note">{f(tpl.footnote)}</p>;
      case 'table':
        return email ? (
          <div className="letter-table">
            <ReportTable report={report} inc={inc} customer={customer} title={f(tpl.tableTitle) || report.heading} />
          </div>
        ) : (
          <ReportSections report={report} frame={frame ?? frameOf(report, frames)} inc={inc} customer={customer} outline={outline} />
        );
    }
  };
  /* A switched-off table in an email still says where the details went. */
  const offNote = email && !look.blocks.find((b) => b.id === 'table')?.on && <p className="letter-note">No table in the email body. Details are in the attached PDF.</p>;
  const body = (
    <div className="letter-body">
      {look.header !== 'none' && (
        <div className="letter-head">
          <Logo look={look} customer={customer} letterhead={letterhead} />
          {headText && <span className="letter-head-text">{headText}</span>}
        </div>
      )}
      {look.blocks.filter((b) => b.on).map((b) => (
        <Fragment key={b.id}>{block(b.id)}</Fragment>
      ))}
      {offNote}
    </div>
  );
  return (
    <div
      className="letter"
      data-header={look.header}
      data-align={look.align}
      data-table={look.table}
      data-density={look.density}
      data-frame={letterhead ? letterhead.border : undefined}
      style={{ '--letter-accent': look.accent, '--frame-color': letterhead?.color } as CSSProperties}
    >
      {letterhead ? (
        <>
          <LetterheadTop customer={customer} letterhead={letterhead} />
          {body}
          <LetterheadBottom letterhead={letterhead} />
        </>
      ) : (
        body
      )}
    </div>
  );
}

/* The customer's letterhead above the message, and their address and notice below it. A PDF repeats both on every page. */
function LetterheadTop({ customer, letterhead }: { customer: Customer; letterhead: Letterhead }) {
  return (
    <div className="letter-frame-head">
      {letterhead.logo !== 'none' && <CustomerMark customer={customer} letterhead={letterhead} color={letterhead.color} />}
      <span className="letter-frame-name">
        <b>{letterhead.title || customer.name}</b>
        {letterhead.tagline && <span>{letterhead.tagline}</span>}
      </span>
    </div>
  );
}
function LetterheadBottom({ letterhead }: { letterhead: Letterhead }) {
  if (!letterhead.address && !letterhead.notice) return null;
  return (
    <div className="letter-frame-foot">
      {letterhead.address && <span>{letterhead.address}</span>}
      {letterhead.notice && <span className="letter-frame-notice">{letterhead.notice}</span>}
    </div>
  );
}

/* ---------- An email as the customer's mail app shows it ---------- */

/* The email as it reaches the customer: its line in the inbox (sender, subject, the first words, the time), then
   the message opened: subject, sender, To and Cc, the attached PDF and the body. With asKeys the fields show as
   keys and the recipients as which of the customer's contacts they are. */
export function InboxMail({
  mail,
  report,
  inc,
  customer,
  letterhead = null,
  smtp,
  to = null,
  cc = null,
  encrypted = false,
  asKeys = false,
}: {
  mail: Template;
  report: Template;
  inc: Incident;
  customer: Customer;
  letterhead?: Letterhead | null;
  /* The mail server it goes out through: who it is from. */
  smtp: SmtpConfig;
  /* The addresses on each line. Null names the contacts instead, for a template on its own. */
  to?: string[] | null;
  cc?: string[] | null;
  encrypted?: boolean;
  asKeys?: boolean;
}) {
  const look = lookOf(mail);
  const on = (id: TemplateBlock) => look.blocks.find((b) => b.id === id)?.on;
  const f = (s: string | undefined): ReactNode => (asKeys ? keyed(s) : fill(s, inc, customer));
  const at = Date.now();
  const subject = mail.subject?.trim() ? f(mail.subject) : '(no subject)';
  /* The inbox shows the first words of the body: the letterhead, the banner, then the greeting and the opening. */
  const first = [
    letterhead && (letterhead.title || customer.name),
    look.header !== 'none' && mail.banner,
    on('greeting') && mail.greeting,
    on('opening') && mail.opening,
  ].filter((s): s is string => !!s);
  const addresses = (list: string[] | null, who: string) =>
    list === null ? (
      <span className="inbox-who">{who}</span>
    ) : list.length ? (
      <span>
        {list.slice(0, 4).join('; ')}
        {list.length > 4 && <span className="muted"> +{list.length - 4} more</span>}
      </span>
    ) : (
      <span className="text-bad">No recipients</span>
    );

  return (
    <article className="paper inbox" aria-label="The email as the customer's mail app shows it">
      <div className="inbox-list">
        <span className="inbox-folder">Inbox</span>
        <div className="inbox-row">
          <span className="inbox-unread" aria-label="Unread" />
          <div className="inbox-row-main">
            <span className="inbox-row-top">
              <b className="truncate">{smtp.fromName}</b>
              <span className="inbox-row-time">{fmtTime(at)}</span>
            </span>
            <span className="inbox-row-subject">
              <span className="truncate">{subject}</span>
              <Paperclip className="size-3.5 shrink-0" aria-label="Has an attachment" />
            </span>
            <span className="inbox-row-first truncate">
              {first.map((s, i) => (
                <Fragment key={i}>
                  {i > 0 && ' '}
                  {f(s)}
                </Fragment>
              ))}
            </span>
          </div>
        </div>
      </div>
      <div className="inbox-open">
        <h3 className="inbox-subject">{subject}</h3>
        <div className="inbox-sender">
          <span className="inbox-avatar" style={{ background: look.accent }} aria-hidden>
            <ShieldCheck className="size-[18px]" />
          </span>
          <div className="inbox-sender-text">
            <span className="inbox-from">
              <b>{smtp.fromName}</b> <span className="muted">&lt;{smtp.from}&gt;</span>
              {smtp.mode === 'behalf' && <span className="muted"> on behalf of {smtp.behalfOf}</span>}
            </span>
            <span className="inbox-line">
              <span className="inbox-line-label">To</span>
              {addresses(to, "The customer's To contacts")}
            </span>
            {(cc === null || cc.length > 0) && (
              <span className="inbox-line">
                <span className="inbox-line-label">Cc</span>
                {addresses(cc, "The customer's Cc contacts, if any")}
              </span>
            )}
          </div>
          <time className="inbox-time" dateTime={new Date(at).toISOString()}>
            {fmtDateTime(at)}
          </time>
        </div>
        <div className="inbox-files">
          <span className="inbox-file">
            <span className="inbox-file-icon" aria-hidden>
              PDF
            </span>
            <span className="inbox-file-text">
              <span className="inbox-file-name">{asKeys ? <Key k="incident_id" /> : inc.id}.pdf</span>
              <span className="inbox-file-meta">
                {encrypted && <FileLock2 className="size-3" aria-hidden />}
                {encrypted ? 'Encrypted PDF report' : 'PDF report'}
              </span>
            </span>
          </span>
        </div>
      </div>
      <div className="inbox-body">
        <FieldKeys.Provider value={asKeys}>
          <Letter tpl={mail} report={report} inc={inc} customer={customer} letterhead={letterhead} />
        </FieldKeys.Provider>
      </div>
    </article>
  );
}

/* ---------- A4 pages: a report as the PDF the customer gets ---------- */

/* A4 at 96 dpi (210 × 297 mm) and the page margins, in CSS pixels. The pages are laid out at this size and shrunk
   to fit the pane, so lines break, tables wrap and pages end where the PDF's do. */
export const A4 = { w: 794, h: 1123 } as const;

/* Where a page may end: before any of these, never inside one. A heading is kept with what follows it. */
const BREAK_BEFORE = '.letter-body > *, .rpt-sec, .rpt-sec > *, .rpt-long, .rpt-long > *, .rpt-pairs tr, .rpt-rows tbody tr, .tbl-plain tbody tr';
const KEEP_WITH_NEXT = '.rpt-sec-title, .rpt-label, .mail-report-head, .letter-head';

const topIn = (el: HTMLElement, root: HTMLElement) => {
  let y = 0;
  for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
  return y;
};

/* The offsets where pages start, for content `total` px tall in pages `room` px tall. */
function pageStarts(root: HTMLElement, room: number) {
  const total = root.scrollHeight;
  const spots = [
    ...new Set(
      [...root.querySelectorAll<HTMLElement>(BREAK_BEFORE)]
        .filter((el) => !el.previousElementSibling?.matches(KEEP_WITH_NEXT) && !(el.matches('tbody tr') && !el.previousElementSibling))
        .map((el) => topIn(el, root))
        .filter((y) => y > 0),
    ),
  ].sort((a, b) => a - b);
  const starts = [0];
  for (let start = 0; total - start > room && starts.length < 40; ) {
    const fits = spots.filter((y) => y > start && y <= start + room);
    start = fits.length ? fits[fits.length - 1] : start + room;
    starts.push(start);
  }
  return starts;
}

/* A report as A4 pages: the customer's letterhead on top of every page, their address and notice and the page
   number at the foot, and the report between, broken between sections, rows and paragraphs as the PDF is.
   The pages shrink to fit the pane; Actual size shows them at 100%. */
export function ReportPages({
  report,
  inc,
  customer,
  letterhead = null,
  frame,
  outline,
  asKeys = false,
}: {
  report: Template;
  inc: Incident;
  customer: Customer;
  letterhead?: Letterhead | null;
  frame?: ReportFrame;
  outline?: boolean;
  asKeys?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ room: 0, starts: [0] });
  const [width, setWidth] = useState(0);
  const [actual, setActual] = useState(false);

  /* Lay the content out once, off screen at page width, and find where each page starts. */
  const measure = () => {
    const m = measureRef.current;
    const view = m?.querySelector<HTMLElement>('.a4-view');
    const content = m?.querySelector<HTMLElement>('.a4-content');
    if (!view || !content) return;
    const room = view.clientHeight;
    const starts = room > 0 ? pageStarts(content, room) : [0];
    setLayout((l) => (l.room === room && l.starts.join() === starts.join() ? l : { room, starts }));
  };
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const content = measureRef.current?.querySelector('.a4-content');
    if (!root || !content) return;
    const ro = new ResizeObserver(() => {
      setWidth(root.clientWidth);
      measure();
    });
    ro.observe(root);
    ro.observe(content);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, []);

  const fit = width ? Math.min(1, width / A4.w) : 1;
  const zoom = actual ? 1 : fit;
  const n = layout.starts.length;
  const body = (aria: boolean) => (
    <FieldKeys.Provider value={asKeys}>
      <div aria-hidden={aria ? undefined : true}>
        <Letter tpl={report} report={report} inc={inc} customer={customer} letterhead={null} frame={frame} outline={outline} />
      </div>
    </FieldKeys.Provider>
  );
  const page = (i: number, content: ReactNode, height?: number) => (
    <div className="paper a4-page" key={i} role={height === undefined ? undefined : 'group'} aria-label={height === undefined ? undefined : `Page ${i + 1} of ${n}`}>
      <div className="letter a4-frame" data-frame={letterhead ? letterhead.border : undefined} style={{ '--frame-color': letterhead?.color } as CSSProperties}>
        {letterhead && <LetterheadTop customer={customer} letterhead={letterhead} />}
        <div className="a4-view">
          <div className="a4-clip" style={height === undefined ? undefined : { height }}>
            <div className="a4-content" style={{ top: -(layout.starts[i] ?? 0) }}>
              {content}
            </div>
          </div>
        </div>
        {letterhead && <LetterheadBottom letterhead={letterhead} />}
      </div>
      <div className="a4-foot">
        <span className="min-w-0 truncate">
          {asKeys ? <Key k="incident_id" /> : inc.id} · {report.heading}
        </span>
        <span className="font-mono">
          {i + 1} / {n}
        </span>
      </div>
    </div>
  );

  return (
    <div className="a4" ref={rootRef}>
      <div className="a4-bar">
        <span>
          A4 · {n} {n === 1 ? 'page' : 'pages'}
          {!actual && fit < 1 ? ` · ${Math.round(fit * 100)}%` : ''}
        </span>
        {fit < 1 && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-pressed={actual} onClick={() => setActual((a) => !a)}>
            {actual ? 'Fit to width' : 'Actual size'}
          </Button>
        )}
      </div>
      <div className={cn('a4-scroll', actual && 'overflow-x-auto')}>
        <div className="a4-stack" style={{ zoom }}>
          {layout.starts.map((start, i) => page(i, body(i === 0), (layout.starts[i + 1] ?? start + layout.room) - start))}
        </div>
      </div>
      {/* The same page, unclipped and out of sight: what the breaks are measured on. */}
      <div className="a4-measure" ref={measureRef} aria-hidden>
        {page(0, body(false))}
      </div>
    </div>
  );
}
