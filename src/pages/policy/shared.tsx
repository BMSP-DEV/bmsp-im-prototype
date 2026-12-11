import { useMemo, useState } from 'react';
import { CircleCheck, CircleDashed, FilePlus2, FlaskConical, Inbox, Layers, Plus, VolumeX, X } from 'lucide-react';
import { useStore } from '../../store';
import {
  captureEntities,
  ENTITY_FIELDS,
  entityKeyOf,
  entityKeyProblem,
  entityLabel,
  MAX_ENTITIES,
  ON_MISSING_LABEL,
  POLICY_ACTION_HINT,
  POLICY_ACTION_LABEL,
  POLICY_EMAIL_LABEL,
  SUPPRESS_MAX,
  SUPPRESS_MIN,
  SUPPRESS_PRESETS,
  aggregateWindow,
  policyKey,
  reviewsMail,
  samePolicy,
  suppressProblem,
} from '../../policies';
import { fmtAge, fmtDateTime, fmtMinutes, plural, SEVERITY_LABEL, SEVERITY_ORDER } from '../../lib';
import { FIELD_LABEL, frameOf, placedKeys } from '../../templates';
import { TemplateSelect } from '../templates/TemplateSelect';
import { Field, ICON_SM, Segmented, SevTag } from '../../ui';
import type { Customer, PolicyAction, PolicyEmail, PolicyMissing, PolicyRule, PolicySeen, Severity, Template } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

/* What a person sets for a rule, apart from its customer and name. The add sheet, the edit sheet and a bulk batch share it. */
export type RuleValues = Pick<PolicyRule, 'action' | 'severity' | 'email' | 'note' | 'active' | 'entities' | 'onMissing' | 'suppressMin' | 'templateId'>;

export const BLANK: RuleValues = { action: 'single', severity: null, email: 'default', note: '', active: true, entities: ['sourceaddress'], onMissing: 'blank', suppressMin: null, templateId: null };

export const valuesOf = (r: PolicyRule): RuleValues => ({
  action: r.action,
  severity: r.severity,
  email: r.email,
  note: r.note,
  active: r.active,
  entities: r.entities,
  onMissing: r.onMissing,
  suppressMin: r.suppressMin,
  templateId: r.templateId,
});

/* The stored shape: severity only for aggregate, suppression only for open incident, and no mail mode or
   entities for a rule that opens nothing. */
export const tidy = (v: RuleValues): RuleValues => ({
  ...v,
  severity: v.action === 'aggregate' ? v.severity : null,
  email: v.action === 'ignore' ? 'default' : v.email,
  note: v.note.trim(),
  entities: v.action === 'ignore' ? [] : v.entities,
  onMissing: v.action === 'ignore' ? 'blank' : v.onMissing,
  suppressMin: v.action === 'single' ? v.suppressMin : null,
  templateId: v.action === 'ignore' ? null : v.templateId,
});

export const sameValues = (a: RuleValues, b: RuleValues) => {
  const x = tidy(a);
  const y = tidy(b);
  return (
    x.action === y.action &&
    x.severity === y.severity &&
    x.email === y.email &&
    x.note === y.note &&
    x.active === y.active &&
    x.entities.join('|') === y.entities.join('|') &&
    x.onMissing === y.onMissing &&
    x.suppressMin === y.suppressMin &&
    x.templateId === y.templateId
  );
};

/* Why these values cannot be saved yet, or null. */
export const valuesProblem = (v: RuleValues) =>
  v.action === 'aggregate' && !v.severity
    ? 'Choose a severity for the aggregated incident.'
    : v.action !== 'ignore' && !v.entities.length
      ? 'Add at least one entity name.'
      : v.action === 'single'
        ? suppressProblem(v.suppressMin)
        : null;

/* "By Source IP + Account · suppress 60 min", the short form a row shows. */
export function entitiesText(v: Pick<RuleValues, 'action' | 'entities' | 'suppressMin'>) {
  if (v.action === 'ignore') return '';
  const by = v.entities.length ? `By ${v.entities.map(entityLabel).join(' + ')}` : 'No entity';
  return v.action === 'single' && v.suppressMin ? `${by} · suppress ${v.suppressMin} min` : by;
}

export const ACTIONS: PolicyAction[] = ['single', 'aggregate', 'ignore'];

/* The three actions are not statuses: they differ by word and by shape, never by status colour. */
export const ACTION_ICON = { single: FilePlus2, aggregate: Layers, ignore: VolumeX } as const;
export const UNSET_ICON = Inbox;

/* "Aggregate · High · within 8 h". A default policy has no one customer, so its window is each Site's own. */
export function actionText(action: PolicyAction, severity: Severity | null, customer: Customer | null) {
  if (action !== 'aggregate' || !severity) return POLICY_ACTION_LABEL[action];
  return `${POLICY_ACTION_LABEL.aggregate} · ${SEVERITY_LABEL[severity]} · within ${customer ? fmtMinutes(aggregateWindow(customer, severity)) : 'each Site’s MTTR'}`;
}

/* What happens to the mail, said the way it will really go: a "follow the customer" rule says what the customer has. */
export function mailText(v: Pick<RuleValues, 'action' | 'email'>, customer: Customer | null) {
  if (v.action === 'ignore') return 'No email';
  if (!customer) return v.email === 'default' ? 'Email: each Site’s default' : POLICY_EMAIL_LABEL[v.email];
  const review = reviewsMail({ email: v.email } as PolicyRule, customer);
  return `${review ? 'Review before sending' : 'Send immediately'}${v.email === 'default' ? ' (customer default)' : ''}`;
}

/* The report template a rule sends with, by name. A missing or deleted one is the Default. */
export function templateOf(templateId: string | null, templates: Template[]) {
  return templates.find((t) => t.id === templateId && t.kind === 'report') ?? (templates.find((t) => t.kind === 'report' && t.builtIn) as Template);
}

export const customerMail = (customer: Customer) => (customer.reviewBeforeSend ? 'Review before sending' : 'Send immediately');

export const fmtCount = (n: number) => n.toLocaleString('en-US');

/* What the customer's SIEM did with a name lately, the same windows the old suggestions used. */
export function seenText(seen: PolicySeen | undefined, now: number) {
  if (!seen) return 'Not seen in this customer’s SIEM yet';
  const age = fmtAge(now - seen.lastAt);
  return `${plural(seen.events, 'event')} in 30 days · ${plural(seen.cases, 'incident')} in 180 days · last ${age === '0 min' ? 'just now' : `${age} ago`}`;
}

export const seenOf = (seen: PolicySeen[], customerId: string, name: string) => seen.find((s) => s.customerId === customerId && policyKey(s.policy) === policyKey(name));

/* A seen name close to one typed, for "did you mean". Letter case is already ignored by matching, so it is ignored here too. */
export function nearest(name: string, names: string[]) {
  const a = policyKey(name);
  if (a.length < 4) return null;
  let best: { name: string; d: number } | null = null;
  for (const n of names) {
    const b = policyKey(n);
    if (b === a || Math.abs(b.length - a.length) > 3) continue;
    const d = distance(a, b, 3);
    if (d <= 3 && (!best || d < best.d)) best = { name: n, d };
  }
  return best?.name ?? null;
}

function distance(a: string, b: string, cap: number) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      low = Math.min(low, row[j]);
    }
    if (low > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
}

/* ---------- The fields of a rule ---------- */

const OPTION = 'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-150 hover:bg-surface-2 has-[[data-state=checked]]:border-foreground/40 has-[[data-state=checked]]:bg-surface-2 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 pointer-coarse:min-h-11';

export function RuleFields({
  value,
  onChange,
  customer,
  names,
  sample,
  forDefault = false,
}: {
  value: RuleValues;
  onChange: (v: RuleValues) => void;
  customer: Customer | null;
  names: number;
  /* Where the sample events for the entity test come from. A null customer means any Site. */
  sample?: { customerId: string | null; names: string[] };
  forDefault?: boolean;
}) {
  const set = (patch: Partial<RuleValues>) => onChange({ ...value, ...patch });
  const opensCase = value.action !== 'ignore';
  return (
    <>
      <Field label="When this policy fires">
        <RadioGroup
          value={value.action}
          /* Severity belongs to aggregate only, so another action clears it and coming back asks again. */
          onValueChange={(a) => set({ action: a as PolicyAction, severity: null })}
          className="gap-2"
          aria-label="What the system does"
        >
          {ACTIONS.map((a) => {
            const Icon = ACTION_ICON[a];
            return (
              <label key={a} className={OPTION}>
                <RadioGroupItem value={a} className="mt-0.5" />
                <Icon {...ICON_SM} className={cn('mt-[3px] flex-none', a === 'ignore' ? 'text-ink-3' : 'text-ink-2')} aria-hidden="true" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm leading-5 font-medium">{POLICY_ACTION_LABEL[a]}</span>
                  <span className="text-xs leading-[18px] text-muted-foreground">{POLICY_ACTION_HINT[a]}</span>
                </span>
              </label>
            );
          })}
        </RadioGroup>
      </Field>

      {value.action === 'aggregate' && (
        <Field
          label="Severity of the aggregated incident"
          hint={
            customer
              ? `Severity sets the incident’s SLA. The incident keeps taking new events with the same policy and entity values for that severity’s MTTR at ${customer.name}.`
              : forDefault
                ? 'Severity sets the incident’s SLA. Each Site aggregates for its own MTTR of that severity.'
                : 'Choose a customer first to see how long the incident keeps aggregating events.'
          }
        >
          <RadioGroup value={value.severity ?? ''} onValueChange={(s) => set({ severity: s as Severity })} className="grid grid-cols-4 gap-2 max-md:grid-cols-2" aria-label="Severity of the aggregated incident">
            {SEVERITY_ORDER.map((s) => (
              <label key={s} className={cn(OPTION, 'flex-col gap-1')}>
                <span className="flex items-center gap-2">
                  <RadioGroupItem value={s} />
                  <SevTag severity={s} className="text-sm" />
                </span>
                <span className="text-xs leading-[18px] text-muted-foreground">
                  {customer ? (
                    <>
                      within {fmtMinutes(aggregateWindow(customer, s))}
                    </>
                  ) : forDefault ? (
                    'Site MTTR'
                  ) : (
                    '—'
                  )}
                </span>
              </label>
            ))}
          </RadioGroup>
        </Field>
      )}

      {opensCase && (
        <>
          <EntityField value={value.entities} onChange={(entities) => set({ entities })} />
          <Field
            label="When an entity field has no value"
            hint={
              value.onMissing === 'blank'
                ? 'The event still matches. The empty value shows as "—", and events missing the same field are grouped together.'
                : 'An event missing any of these values opens nothing and waits for triage in Violations.'
            }
          >
            <Segmented label="When an entity field has no value" value={value.onMissing} onChange={(onMissing: PolicyMissing) => set({ onMissing })} options={(['blank', 'triage'] as PolicyMissing[]).map((m) => ({ id: m, label: ON_MISSING_LABEL[m] }))} />
          </Field>
          {sample && <SampleTest entities={value.entities} onMissing={value.onMissing} customerId={sample.customerId} names={sample.names} />}
          {value.action === 'single' ? (
            <SuppressField value={value.suppressMin} onChange={(suppressMin) => set({ suppressMin })} />
          ) : (
            <Field label="Suppression">
              <p className="text-[13px] leading-5 text-muted-foreground">Not used with Aggregate. The aggregated incident already takes repeats with the same entity values for its SLA window.</p>
            </Field>
          )}
        </>
      )}

      {opensCase ? (
        <Field
          label="Email to customer"
          hint={
            value.email === 'default'
              ? customer
                ? `Follows the customer setting. ${customer.name} is set to "${customerMail(customer)}".`
                : 'Follows each customer’s setting.'
              : value.email === 'review'
                ? 'The prepared email waits for review in Outbox. MTTD keeps counting while it waits.'
                : 'The prepared email goes out at once with no review.'
          }
        >
          <Segmented
            label="Email to customer"
            value={value.email}
            onChange={(email: PolicyEmail) => set({ email })}
            options={(['default', 'auto', 'review'] as PolicyEmail[]).map((e) => ({ id: e, label: POLICY_EMAIL_LABEL[e] }))}
          />
        </Field>
      ) : (
        <Field label="Email to customer">
          <p className="text-[13px] leading-5 text-muted-foreground">No incident, so no email.</p>
        </Field>
      )}

      {opensCase && <TemplateField value={value.templateId} onChange={(templateId) => set({ templateId })} />}

      <Field label="Note" hint="Why it is set this way, so whoever looks later does not have to guess">
        <Textarea rows={2} value={value.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>

      <label className="flex cursor-pointer items-start gap-3 pointer-coarse:min-h-11">
        <Switch checked={value.active} onCheckedChange={(active) => set({ active })} className="mt-0.5" />
        <span className="flex flex-col">
          <span className="text-sm leading-5 font-medium">Active</span>
          <span className="text-xs leading-[18px] text-muted-foreground">
            {value.active
              ? names > 1
                ? `Applies to all ${names} names as soon as you save`
                : 'Applies as soon as you save'
              : 'Settings are kept but not applied. This name opens no incident and waits for triage in Violations'}
          </span>
        </span>
      </label>
    </>
  );
}

/* ---------- Report template ---------- */

/* Which report template incidents from this rule are sent with, and the fields it shows, so nobody has to open
   Templates to know what the customer will read. */
function TemplateField({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { templates, frames } = useStore();
  const picked = templateOf(value, templates);
  const fields = placedKeys(picked, frameOf(picked, frames)).map((k) => picked.fieldLabels?.[k] ?? FIELD_LABEL[k] ?? k);
  const lost = value !== null && picked.id !== value;
  return (
    <Field
      label="Report template"
      hint={
        <>
          {lost ? 'The template set before was deleted, so the Default is used. ' : ''}
          Shows {fields.length > 6 ? `${fields.slice(0, 6).join(', ')} and ${fields.length - 6} more` : fields.join(', ')}. The analyst can still pick another one for a single send.
        </>
      }
    >
      <TemplateSelect kind="report" label="Report template" value={picked.id} onChange={(id) => onChange(templates.find((t) => t.id === id)?.builtIn ? null : id)} />
    </Field>
  );
}

/* ---------- Entity names (IM-39) ---------- */

function EntityField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [other, setOther] = useState<string | null>(null);
  const left = ENTITY_FIELDS.filter((f) => !value.includes(f.key));
  const full = value.length >= MAX_ENTITIES;
  const otherKey = (other ?? '').trim().toLowerCase();
  const otherProblem = other === null || !otherKey ? null : value.includes(otherKey) ? 'Already added.' : entityKeyProblem(otherKey);
  const addOther = () => {
    if (!otherKey || otherProblem) return;
    onChange([...value, otherKey]);
    setOther(null);
  };
  return (
    <Field
      label="Entity names"
      hint={`Fields read from each event, up to ${MAX_ENTITIES}. Events with the same policy and the same values are one entity: they aggregate and suppress together.`}
    >
      <ul className="flex flex-wrap gap-1.5" aria-label="Entity names">
        {value.map((key, i) => (
          <li key={key} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line-2 py-0.5 pr-0.5 pl-2 text-[13px] leading-5">
            <span className="font-mono text-xs text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 truncate font-medium">{entityLabel(key)}</span>
            {entityLabel(key) !== key && <span className="truncate font-mono text-xs text-muted-foreground max-sm:hidden">{key}</span>}
            <Button variant="ghost" size="icon-xs" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Remove ${entityLabel(key)}`} onClick={() => onChange(value.filter((k) => k !== key))}>
              <X />
            </Button>
          </li>
        ))}
        {!value.length && <li className="text-[13px] leading-6 text-bad">No entity yet. Add at least one.</li>}
      </ul>
      {full ? (
        <p className="text-xs leading-[18px] text-muted-foreground">Up to {MAX_ENTITIES} entity names. Remove one to add another.</p>
      ) : other === null ? (
        <NativeSelect
          wrapperClassName="w-full sm:w-72"
          aria-label="Add an entity name"
          className="pointer-coarse:min-h-11"
          value=""
          onChange={(e) => (e.target.value === '__other' ? setOther('') : onChange([...value, e.target.value]))}
        >
          <option value="" disabled>
            Add an entity name…
          </option>
          {left.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label} ({f.kind}) · {f.key}
            </option>
          ))}
          <option value="__other">Other field from the event…</option>
        </NativeSelect>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              autoFocus
              aria-label="Raw field name"
              placeholder="Raw field name, e.g. filehash"
              className="w-60 font-mono text-[13px] max-sm:flex-1 pointer-coarse:min-h-11"
              value={other}
              aria-invalid={Boolean(otherProblem)}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addOther();
                }
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOther(null);
                }
              }}
            />
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={!otherKey || Boolean(otherProblem)} onClick={addOther}>
              <Plus />
              Add
            </Button>
            <Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => setOther(null)}>
              Cancel
            </Button>
          </div>
          {otherProblem && <p className="text-xs leading-[18px] text-bad">{otherProblem}</p>}
        </div>
      )}
    </Field>
  );
}

/* Runs the entity fields over a real event of this policy, or one pasted, so the person sees what would be captured. */
function SampleTest({ entities, onMissing, customerId, names }: { entities: string[]; onMissing: PolicyMissing; customerId: string | null; names: string[] }) {
  const { violations } = useStore();
  const [open, setOpen] = useState(false);
  const samples = useMemo(() => {
    const pool = violations.filter((v) => v.source === 'Securonix' && (customerId === null || v.customerId === customerId));
    const own = pool.filter((v) => names.some((n) => samePolicy(n, v.policy))).slice(0, 3);
    const list: { label: string; raw: Record<string, unknown> }[] = own.map((v) => ({ label: `${v.policy} · ${v.id} · ${fmtDateTime(v.at)}`, raw: v.raw }));
    if (!list.length) {
      const base = pool[0] ?? violations[0];
      if (base) list.push({ label: `Recent event at this ${customerId ? 'customer' : 'SOC'}, policy name swapped in`, raw: { ...base.raw, policyname: names[0] ?? base.raw.policyname } });
    }
    return list;
  }, [violations, customerId, names]);
  const last = entities[entities.length - 1];
  const options = [...samples, ...(samples[0] && last ? [{ label: `The first event with "${entityLabel(last)}" emptied`, raw: { ...samples[0].raw, [last]: '' } }] : [])];
  const [pick, setPick] = useState(0);
  const [text, setText] = useState('');
  const shown = text || (options[pick] ? JSON.stringify(options[pick].raw, null, 2) : '{}');
  let raw: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(shown);
    raw = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    raw = null;
  }
  const got = raw ? captureEntities(entities, raw) : [];
  const key = raw ? entityKeyOf({ entities, onMissing }, raw) : null;
  const empty = got.filter((g) => !g.value).length;

  if (!open)
    return (
      <div>
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={!entities.length} onClick={() => setOpen(true)}>
          <FlaskConical />
          Test with a sample event
        </Button>
      </div>
    );
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-surface-2 p-3" aria-label="Test with a sample event">
      <div className="flex items-center gap-2">
        <FlaskConical {...ICON_SM} className="flex-none text-muted-foreground" aria-hidden="true" />
        <h4 className="flex-1 text-sm leading-5 font-medium">Test with a sample event</h4>
        <Button variant="ghost" size="icon-xs" className="text-muted-foreground pointer-coarse:size-11" aria-label="Close the test" onClick={() => setOpen(false)}>
          <X />
        </Button>
      </div>
      <NativeSelect
        wrapperClassName="w-full"
        aria-label="Sample event"
        className="bg-background pointer-coarse:min-h-11"
        value={String(pick)}
        onChange={(e) => {
          setPick(Number(e.target.value));
          setText('');
        }}
      >
        {options.map((o, i) => (
          <option key={i} value={i}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
      <Textarea
        rows={5}
        aria-label="Event as JSON. Edit it or paste your own."
        className="max-h-[180px] bg-background font-mono text-xs leading-[18px]"
        value={shown}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
      />
      {!raw ? (
        <p className="text-xs leading-[18px] text-bad" role="alert">
          Not a JSON object. Paste the event as {'{ "field": "value", … }'}.
        </p>
      ) : (
        <>
          <ul className="flex flex-col divide-y rounded-md border bg-background" aria-label="Captured values">
            {got.map((g) => (
              <li key={g.key} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-[13px] leading-5">
                {g.value ? <CircleCheck {...ICON_SM} className="flex-none text-ok" aria-label="Captured" /> : <CircleDashed {...ICON_SM} className="flex-none text-warn" aria-label="No value" />}
                <span className="font-medium">{g.label}</span>
                <span className="font-mono text-xs text-muted-foreground">{g.key}</span>
                <span className={cn('ml-auto min-w-0 truncate font-mono text-xs', !g.value && 'text-warn')}>{g.value ?? 'no value → —'}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-[18px] text-ink-2" aria-live="polite">
            {empty === 0
              ? `Captured all ${plural(got.length, 'value')}. `
              : `Captured ${got.length - empty} of ${got.length}. `}
            {key === null ? (
              <span className="text-warn">With "{ON_MISSING_LABEL.triage}", this event opens nothing and waits for triage in Violations.</span>
            ) : (
              <>
                Groups as <span className="font-mono text-foreground">{key || '—'}</span>
              </>
            )}
          </p>
        </>
      )}
    </section>
  );
}

/* ---------- Suppression (IM-40) ---------- */

type SuppressMode = 'off' | '30' | '60' | '90' | 'custom';

function SuppressField({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [mode, setMode] = useState<SuppressMode>(value === null ? 'off' : SUPPRESS_PRESETS.includes(value) ? (String(value) as SuppressMode) : 'custom');
  const [draft, setDraft] = useState(value !== null && mode === 'custom' ? String(value) : '');
  const problem = suppressProblem(value);
  const choose = (m: SuppressMode) => {
    setMode(m);
    if (m === 'off') onChange(null);
    else if (m === 'custom') {
      const start = draft || String(value ?? 120);
      setDraft(start);
      onChange(Number(start));
    } else onChange(Number(m));
  };
  return (
    <Field
      label="Suppression"
      hint={
        <>
          Counts from when the last incident for the same policy and entity values opened. Repeats inside the window join that incident as events: no new incident and no new email. Repeats do not restart
          the window. Allowed: {SUPPRESS_MIN}–{SUPPRESS_MAX.toLocaleString('en-US')} minutes.
        </>
      }
    >
      <Segmented
        label="Suppression"
        value={mode}
        onChange={choose}
        options={[
          { id: 'off', label: 'Off' },
          ...SUPPRESS_PRESETS.map((m) => ({ id: String(m) as SuppressMode, label: `${m}m` })),
          { id: 'custom', label: 'Custom' },
        ]}
      />
      {mode === 'custom' && (
        <div className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="numeric"
            min={SUPPRESS_MIN}
            max={SUPPRESS_MAX}
            step={1}
            aria-label="Suppression in minutes"
            aria-invalid={Boolean(problem)}
            className="w-28 font-mono pointer-coarse:min-h-11"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              onChange(e.target.value === '' ? Number.NaN : Number(e.target.value));
            }}
          />
          <span className="text-[13px] text-ink-2">minutes{value && !problem && value >= 60 ? ` (${fmtMinutes(value)})` : ''}</span>
        </div>
      )}
      {problem && mode === 'custom' && <p className="text-xs leading-[18px] text-bad">{problem}</p>}
    </Field>
  );
}
