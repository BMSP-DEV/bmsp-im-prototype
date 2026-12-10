import { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { fmtDateTime } from '../lib';
import { useStore } from '../store';
import { Field, ICON_SM, Sheet } from '../ui';
import { CASE_FIELDS, caseValue, defaultLabel, STAT_FIELDS, statOf } from '../caseView';
import type { Customer, Incident } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

type Mode = 'show' | 'hide' | 'replace';

const OPTION =
  'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-150 hover:bg-surface-2 has-[[data-state=checked]]:border-foreground/40 has-[[data-state=checked]]:bg-surface-2 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 has-[:disabled]:cursor-not-allowed has-[:disabled]:hover:bg-transparent pointer-coarse:min-h-11';

/* "Customize this page": one customer's incident page layout. Everyone with view sees it; only edit can save. */
export function ViewSettingsSheet({ customer, inc, onClose }: { customer: Customer; inc?: Incident; onClose: () => void }) {
  const { can, role, saveCaseView, toast, incidents } = useStore();
  const canEdit = can('caseview', 'edit');
  const start = statOf(customer);
  const [mode, setMode] = useState<Mode>(start === 'risk_score' ? 'show' : start === null ? 'hide' : 'replace');
  const [field, setField] = useState(start && start !== 'risk_score' ? start : STAT_FIELDS[0]);
  const [labels, setLabels] = useState<Record<string, string>>(customer.caseView?.labels ?? {});
  const stat = mode === 'show' ? 'risk_score' : mode === 'hide' ? null : field;
  const cleaned = (l: Record<string, string>) => JSON.stringify(Object.entries(l).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v).sort());
  const dirty = stat !== start || cleaned(labels) !== cleaned(customer.caseView?.labels ?? {});
  const nameOf = (key: string) => labels[key]?.trim() || defaultLabel(key);
  /* A real incident of this customer, so the preview shows the value people will see. */
  const sample = useMemo(() => inc ?? incidents.find((i) => i.customerId === customer.id), [inc, incidents, customer.id]);
  const changed = customer.caseView?.updatedAt;

  const save = () => {
    const done = saveCaseView(customer.id, { labels, stat });
    if (!done.ok) return;
    toast(done.text, done.undo);
    onClose();
  };

  return (
    <Sheet
      title="Customize this page"
      onClose={onClose}
      dirty={canEdit && dirty}
      width={600}
      footer={
        canEdit ? (
          <>
            <Button size="lg" disabled={!dirty} onClick={save}>
              Save for {customer.code}
            </Button>
            <Button size="lg" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button size="lg" disabled title="Needs Edit on Incident page layout">
              <Lock {...ICON_SM} />
              Save for {customer.code}
            </Button>
            <span className="self-center text-xs leading-[18px] text-muted-foreground">You can’t save changes with your role.</span>
          </>
        )
      }
    >
      <p className="text-[13px] leading-5 text-ink-2">
        How <b className="font-medium text-foreground">{customer.name}</b>’s incidents look to everyone who opens them. Only names and what the summary card shows change: values, search and export stay the same.
        {changed && (
          <span className="mt-1 block text-xs leading-[18px] text-muted-foreground">
            Last changed by {customer.caseView?.updatedBy} · {fmtDateTime(changed)}
          </span>
        )}
      </p>

      {!canEdit && (
        <Alert>
          <Lock />
          <AlertTitle>View only</AlertTitle>
          <AlertDescription>
            {role === 'customer'
              ? 'Your role can see this layout but not change it. Ask your organization’s IM2 contact or the SOC to change it.'
              : 'Changing a customer’s incident page needs Edit on Incident page layout. Admins and shift leads have it.'}
          </AlertDescription>
        </Alert>
      )}

      <Field label="Risk score on the summary card" hint="Hidden or replaced, Risk score also leaves Incident details for customer accounts. The SOC still sees it there, marked as hidden.">
        <RadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)} className="gap-2" aria-label="Risk score on the summary card" disabled={!canEdit}>
          <label className={OPTION}>
            <RadioGroupItem value="show" className="mt-0.5" />
            <span className="flex flex-col">
              <span className="text-sm leading-5 font-medium">Show Risk score</span>
              <span className="text-xs leading-[18px] text-muted-foreground">The default.</span>
            </span>
          </label>
          <label className={OPTION}>
            <RadioGroupItem value="hide" className="mt-0.5" />
            <span className="text-sm leading-5 font-medium">Hide Risk score</span>
          </label>
          <label className={cn(OPTION, 'flex-wrap')}>
            <RadioGroupItem value="replace" className="mt-0.5" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="text-sm leading-5 font-medium">Show another field instead</span>
              {mode === 'replace' && (
                <NativeSelect wrapperClassName="w-full max-w-72" aria-label="Field to show instead of Risk score" value={field} disabled={!canEdit} onChange={(e) => setField(e.target.value)}>
                  {STAT_FIELDS.map((k) => (
                    <option key={k} value={k}>
                      {nameOf(k)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </span>
          </label>
        </RadioGroup>
      </Field>

      {sample && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] leading-5 text-ink-2">
            Preview with <span className="font-mono">{sample.id}</span>
          </span>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-lg border bg-surface-2 px-4 py-3">
            <div className="flex flex-col">
              <dd className="font-mono text-lg leading-7">{caseValue(sample, 'event_count') ?? '-'}</dd>
              <dt className="text-xs text-muted-foreground">events</dt>
            </div>
            {stat && (
              <div className="flex min-w-0 flex-col">
                <dd className="truncate font-mono text-lg leading-7">{caseValue(sample, stat) ?? '-'}</dd>
                <dt className="text-xs text-muted-foreground">{stat === 'risk_score' && !labels.risk_score?.trim() ? 'risk score' : nameOf(stat)}</dt>
              </div>
            )}
            <div className="flex flex-col">
              <dd className="font-mono text-lg leading-7">{sample.groups.flatMap((g) => g.items).filter((f) => f.ioc && f.value).length}</dd>
              <dt className="text-xs text-muted-foreground">indicators</dt>
            </div>
          </dl>
        </div>
      )}

      <section className="flex flex-col gap-2" aria-labelledby="view-names">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="view-names" className="text-[13px] leading-5 font-medium text-ink-2">
            Field names
          </h3>
          {canEdit && Object.values(labels).some((v) => v.trim()) && (
            <Button variant="link" size="inline" onClick={() => setLabels({})}>
              Use default names
            </Button>
          )}
        </div>
        <p className="text-xs leading-[18px] text-muted-foreground">Leave a name empty to keep the default. A renamed field still finds the same incidents in search, e.g. searching the number finds it whatever it is called.</p>
        <div className="flex flex-col divide-y rounded-lg border">
          {CASE_FIELDS.map((f) => {
            const value = labels[f.key] ?? '';
            return (
              <div key={f.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 px-3 py-2 max-md:grid-cols-1 max-md:gap-1.5">
                <label htmlFor={`view-name-${f.key}`} className="flex min-w-0 flex-col">
                  <span className="text-sm leading-5">{f.label}</span>
                  <span className="text-xs leading-[18px] text-muted-foreground">
                    {f.group}
                    {value.trim() && value.trim() !== f.label && <span className="text-foreground"> · shown as {value.trim()}</span>}
                  </span>
                </label>
                <Input
                  id={`view-name-${f.key}`}
                  value={value}
                  placeholder={f.label}
                  maxLength={32}
                  disabled={!canEdit}
                  onChange={(e) => setLabels({ ...labels, [f.key]: e.target.value })}
                />
              </div>
            );
          })}
        </div>
      </section>
    </Sheet>
  );
}
