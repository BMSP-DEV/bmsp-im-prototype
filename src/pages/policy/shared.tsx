import { FilePlus2, Inbox, Layers, VolumeX } from 'lucide-react';
import { POLICY_ACTION_HINT, POLICY_ACTION_LABEL, POLICY_EMAIL_LABEL, aggregateWindow, policyKey, reviewsMail } from '../../policies';
import { fmtAge, fmtMinutes, plural, SEVERITY_LABEL, SEVERITY_ORDER } from '../../lib';
import { Field, ICON_SM, Segmented, SevTag } from '../../ui';
import type { Customer, PolicyAction, PolicyEmail, PolicyRule, PolicySeen, Severity } from '../../types';
import { cn } from '@/components/lib/utils';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

/* What a person sets for a rule, apart from its customer and name. The add sheet, the edit sheet and a bulk batch share it. */
export type RuleValues = Pick<PolicyRule, 'action' | 'severity' | 'email' | 'note' | 'active'>;

export const BLANK: RuleValues = { action: 'single', severity: null, email: 'default', note: '', active: true };

export const valuesOf = (r: PolicyRule): RuleValues => ({ action: r.action, severity: r.severity, email: r.email, note: r.note, active: r.active });

/* The stored shape: severity only for aggregate, and no mail mode for a rule that opens nothing. */
export const tidy = (v: RuleValues): RuleValues => ({
  ...v,
  severity: v.action === 'aggregate' ? v.severity : null,
  email: v.action === 'ignore' ? 'default' : v.email,
  note: v.note.trim(),
});

export const sameValues = (a: RuleValues, b: RuleValues) => {
  const x = tidy(a);
  const y = tidy(b);
  return x.action === y.action && x.severity === y.severity && x.email === y.email && x.note === y.note && x.active === y.active;
};

/* Why these values cannot be saved yet, or null. */
export const valuesProblem = (v: RuleValues) => (v.action === 'aggregate' && !v.severity ? 'Choose a severity for the aggregated incident.' : null);

export const ACTIONS: PolicyAction[] = ['single', 'aggregate', 'ignore'];

/* The three actions are not statuses: they differ by word and by shape, never by status colour. */
export const ACTION_ICON = { single: FilePlus2, aggregate: Layers, ignore: VolumeX } as const;
export const UNSET_ICON = Inbox;

/* "Aggregate · High · within 8 h" */
export function actionText(action: PolicyAction, severity: Severity | null, customer: Customer) {
  if (action !== 'aggregate' || !severity) return POLICY_ACTION_LABEL[action];
  return `${POLICY_ACTION_LABEL.aggregate} · ${SEVERITY_LABEL[severity]} · within ${fmtMinutes(aggregateWindow(customer, severity))}`;
}

/* What happens to the mail, said the way it will really go: a "follow the customer" rule says what the customer has. */
export function mailText(v: Pick<RuleValues, 'action' | 'email'>, customer: Customer) {
  if (v.action === 'ignore') return 'No email';
  const review = reviewsMail({ email: v.email } as PolicyRule, customer);
  return `${review ? 'Review before sending' : 'Send immediately'}${v.email === 'default' ? ' (customer default)' : ''}`;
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

export function RuleFields({ value, onChange, customer, names }: { value: RuleValues; onChange: (v: RuleValues) => void; customer: Customer | null; names: number }) {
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
              ? `Severity sets the incident’s SLA. The incident keeps taking new events with the same policy and entity for that severity’s MTTR at ${customer.name}.`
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
                  ) : (
                    '—'
                  )}
                </span>
              </label>
            ))}
          </RadioGroup>
        </Field>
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
