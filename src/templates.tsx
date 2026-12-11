import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { fmtDateTime, SEVERITY_LABEL, STATUS_LABEL } from './lib';
import { INCIDENTS, SOPS } from './mock';
import { useStore } from './store';
import type { Customer, DictType, FrameSlot, Letterhead, Incident, ReportFrame, SlotKind, Template, TemplateBlock, TemplateKind, TemplateLook, TemplateRule } from './types';
import { cn } from '@/components/lib/utils';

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
  const keys = placedKeys(report, frameOf(report, frames)).filter((k) => DICT[k].type === 'text');
  const rows: [string, string][] = [
    ...(keys.includes('incident_id') ? [] : [['Incident', inc.id] as [string, string]]),
    ...keys.map((k): [string, string] => [fieldName(report, k), fieldText(k, inc, customer)]),
    ...(keys.includes('detected_at') ? [] : [['Detect', fmtDateTime(inc.detectedAt)] as [string, string]]),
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
  if (slot.kind === 'fixed') {
    const text = fill(slot.text, inc, customer);
    return text ? <p className="mail-text rpt-fixed">{text}</p> : outline ? <p className="rpt-empty">{slot.name} · no text yet</p> : null;
  }
  const keys = placedIn(report, slot);
  if (!keys.length) return outline ? <p className="rpt-empty">{slot.name} · {TYPE_LABEL[slot.kind].toLowerCase()}, no fields yet</p> : null;
  if (slot.kind === 'text') {
    const pairs = keys.map((k) => [fieldName(report, k), fieldText(k, inc, customer)] as const);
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
            <p className={cn('mail-text', k === 'raw_log' && 'rpt-code')}>{fieldText(k, inc, customer)}</p>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      {keys.map((k) => {
        const rows = fieldRows(k, inc);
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
                    <td colSpan={DICT[k].columns?.length ?? 1} className="muted">
                      {NO_DATA}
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
  if (letterhead?.logo === 'upload' && letterhead.logoData) return <img className="letter-logo-img" src={letterhead.logoData} alt={customer.name} />;
  return (
    <span className="letter-mark" style={{ background: color }} aria-label={customer.name}>
      {customer.code}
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
  const look = lookOf(tpl);
  const f = (s: string | undefined) => fill(s, inc, customer);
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
          <div className="letter-frame-head">
            {letterhead.logo !== 'none' && <CustomerMark customer={customer} letterhead={letterhead} color={letterhead.color} />}
            <span className="letter-frame-name">
              <b>{letterhead.title || customer.name}</b>
              {letterhead.tagline && <span>{letterhead.tagline}</span>}
            </span>
          </div>
          {body}
          {(letterhead.address || letterhead.notice) && (
            <div className="letter-frame-foot">
              {letterhead.address && <span>{letterhead.address}</span>}
              {letterhead.notice && <span className="letter-frame-notice">{letterhead.notice}</span>}
            </div>
          )}
        </>
      ) : (
        body
      )}
    </div>
  );
}

export function TemplatePreview({
  mail,
  report,
  inc,
  customer,
  letterhead = null,
  frame,
  outline,
}: {
  mail: Template | null;
  report: Template;
  inc: Incident;
  customer: Customer;
  letterhead?: Letterhead | null;
  frame?: ReportFrame;
  outline?: boolean;
}) {
  return (
    <div className="mail">
      {mail && <p className="mail-subject">{fill(mail.subject, inc, customer)}</p>}
      <Letter tpl={mail ?? report} report={report} inc={inc} customer={customer} letterhead={letterhead} frame={frame} outline={outline} />
    </div>
  );
}
