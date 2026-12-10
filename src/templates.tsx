import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { fmtDateTime, SEVERITY_LABEL } from './lib';
import { INCIDENTS } from './mock';
import type { Customer, CustomerFrame, Incident, Template, TemplateBlock, TemplateKind, TemplateLook, TemplateRule } from './types';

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

/* Which customers and log sources a rule actually decides, after more specific rules have taken theirs. */
export function ruleReach(rule: TemplateRule, customers: Customer[], templates: Template[], rules: TemplateRule[]) {
  const hits: { customer: Customer; logSource: string | null }[] = [];
  for (const customer of customers) {
    const sources = rule.kind === 'report' ? customer.logSources : [null];
    for (const logSource of sources) {
      if (resolveTemplate(rule.kind, customer, logSource, templates, rules, customers).rule?.id === rule.id) hits.push({ customer, logSource });
    }
  }
  return hits;
}

/* ---------- Fields and placeholders ---------- */

export const FIELD_GROUPS = INCIDENTS[0].groups.map((g) => ({ title: g.title, items: g.items.map((i) => ({ key: i.key, label: i.label })) }));
export const FIELD_LABEL: Record<string, string> = Object.fromEntries(FIELD_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label])));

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

/* ---------- Preview: the same rendering for the template page, the send sheet and the Outbox ---------- */

/* What the field table calls a field: the template's own name for it when it has one. */
export const fieldName = (report: Template, key: string) => report.fieldLabels?.[key]?.trim() || FIELD_LABEL[key] || key;

export function ReportTable({ report, inc, title }: { report: Template; inc: Incident; title?: ReactNode | null }) {
  const valueOf = (key: string) => inc.groups.flatMap((g) => g.items).find((f) => f.key === key)?.value ?? 'ไม่มีข้อมูล';
  const rows: [string, string][] = [['Incident', inc.id], ...(report.fields ?? []).map((k): [string, string] => [fieldName(report, k), valueOf(k)]), ['Detect', fmtDateTime(inc.detectedAt)]];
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

/* ---------- Look: set with plain controls, read back the same way everywhere ---------- */

export const EMAIL_BLOCKS: TemplateBlock[] = ['greeting', 'opening', 'table', 'closing', 'signature', 'footnote'];
export const REPORT_BLOCKS: TemplateBlock[] = ['intro', 'table', 'footnote'];
export const BLOCK_LABEL: Record<TemplateBlock, string> = {
  greeting: 'Greeting',
  opening: 'Opening text',
  table: 'Incident table',
  closing: 'Closing text',
  signature: 'Signature',
  intro: 'Intro line',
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

/* The frame a customer's mail is drawn in, or null when they have none or it is switched off. */
export const frameFor = (customer: Customer, frames: CustomerFrame[]) => frames.find((f) => f.customerId === customer.id && f.on) ?? null;

/* The customer's mark: the logo uploaded for their frame, else their code on a tile. */
function CustomerMark({ customer, frame, color }: { customer: Customer; frame: CustomerFrame | null | undefined; color: string }) {
  if (frame?.logo === 'upload' && frame.logoData) return <img className="letter-logo-img" src={frame.logoData} alt={customer.name} />;
  return (
    <span className="letter-mark" style={{ background: color }} aria-label={customer.name}>
      {customer.code}
    </span>
  );
}

function Logo({ look, customer, frame }: { look: TemplateLook; customer: Customer; frame: CustomerFrame | null }) {
  if (look.logo === 'none') return null;
  if (look.logo === 'upload' && look.logoData) return <img className="letter-logo-img" src={look.logoData} alt={look.logoName ?? 'Logo'} />;
  if (look.logo === 'customer') return <CustomerMark customer={customer} frame={frame} color={look.header === 'band' ? 'rgba(255,255,255,0.18)' : look.accent} />;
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

/* The message itself: header, the blocks in the order and on/off the look says, the customer's frame around it.
   Email or report alike; a report shows its heading in the header. */
export function Letter({
  tpl,
  report,
  inc,
  customer,
  frame,
  text,
  slots,
}: {
  tpl: Template;
  report: Template;
  inc: Incident;
  customer: Customer;
  frame: CustomerFrame | null;
  text?: LetterText;
  /* Controls to show in place of a block, for editing one send. */
  slots?: Partial<Record<'opening' | 'closing', ReactNode>>;
}) {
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
      case 'intro':
        return tpl.intro && <p className="mail-text letter-intro">{f(tpl.intro)}</p>;
      case 'footnote':
        return tpl.footnote && <p className="letter-note">{f(tpl.footnote)}</p>;
      case 'table':
        return (
          <div className="letter-table">
            <ReportTable report={report} inc={inc} title={email ? f(tpl.tableTitle) || report.heading : null} />
          </div>
        );
    }
  };
  /* A switched-off table in an email still says where the details went. */
  const offNote = email && !look.blocks.find((b) => b.id === 'table')?.on && <p className="letter-note">No table in the email body. Details are in the attached PDF.</p>;
  const body = (
    <div className="letter-body">
      {look.header !== 'none' && (
        <div className="letter-head">
          <Logo look={look} customer={customer} frame={frame} />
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
      data-frame={frame ? frame.border : undefined}
      style={{ '--letter-accent': look.accent, '--frame-color': frame?.color } as CSSProperties}
    >
      {frame ? (
        <>
          <div className="letter-frame-head">
            {frame.logo !== 'none' && <CustomerMark customer={customer} frame={frame} color={frame.color} />}
            <span className="letter-frame-name">
              <b>{frame.title || customer.name}</b>
              {frame.tagline && <span>{frame.tagline}</span>}
            </span>
          </div>
          {body}
          {(frame.address || frame.notice) && (
            <div className="letter-frame-foot">
              {frame.address && <span>{frame.address}</span>}
              {frame.notice && <span className="letter-frame-notice">{frame.notice}</span>}
            </div>
          )}
        </>
      ) : (
        body
      )}
    </div>
  );
}

export function TemplatePreview({ mail, report, inc, customer, frame = null }: { mail: Template | null; report: Template; inc: Incident; customer: Customer; frame?: CustomerFrame | null }) {
  return (
    <div className="mail">
      {mail && <p className="mail-subject">{fill(mail.subject, inc, customer)}</p>}
      <Letter tpl={mail ?? report} report={report} inc={inc} customer={customer} frame={frame} />
    </div>
  );
}
