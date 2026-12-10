import { useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { formatCaseNo, plural } from '../../lib';
import { useStore } from '../../store';
import { Field, Toggle } from '../../ui';
import type { CaseNumbering, Customer } from '../../types';
import { NOTE, SettingRow, useSaveCustomer } from './parts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';

const DIGITS = [3, 4, 5, 6, 7, 8, 9, 10];
const PREFIX = /^[A-Z0-9]+(?:[-_][A-Z0-9]+)*[-_]?$/;
/* Below this many numbers left, the page warns before the series runs out of digits. */
const LOW = 1000;

const maxOf = (digits: number) => 10 ** digits - 1;

/* What is wrong with the draft, field by field; an empty object means it can be saved. */
function problemsOf(draft: { prefix: string; digits: number; next: string }, customer: Customer, customers: Customer[]) {
  const out: { prefix?: string; next?: string; overflow?: number } = {};
  const prefix = draft.prefix.trim();
  const owner = customers.find((c) => c.id !== customer.id && c.numbering.prefix.toUpperCase() === prefix.toUpperCase());
  if (prefix.length < 2 || prefix.length > 16 || !PREFIX.test(prefix)) out.prefix = 'Use 2 to 16 capital letters, digits and hyphens, e.g. TRCS-INC-.';
  else if (owner) out.prefix = `${owner.code} already uses ${owner.numbering.prefix}. Each customer needs its own prefix so incident numbers never repeat.`;
  const next = Number(draft.next);
  if (!/^\d+$/.test(draft.next.trim()) || !Number.isSafeInteger(next) || next < 1) out.next = 'Use a whole number from 1 up.';
  else if (next > maxOf(draft.digits)) {
    out.next = `${draft.digits} digits go up to ${maxOf(draft.digits).toLocaleString('en-US')}.`;
    out.overflow = String(next).length;
  }
  return out;
}

/* IM-32 … IM-34 and the Securonix close switch (IM-02): how this customer's incidents are numbered and closed. */
export function IncidentSettings({ customer }: { customer: Customer }) {
  const { customers, incidents, can } = useStore();
  const canEdit = can('customers', 'edit');
  const save = useSaveCustomer(customer);
  const saved = customer.numbering;
  const [prefix, setPrefix] = useState(saved.prefix);
  const [digits, setDigits] = useState(saved.digits);
  const [next, setNext] = useState(String(saved.next));
  const draft = { prefix, digits, next };
  const problems = problemsOf(draft, customer, customers);
  const valid = !problems.prefix && !problems.next;
  const parsed: CaseNumbering = { prefix: prefix.trim(), digits, next: valid ? Number(next) : saved.next };
  const dirty = prefix.trim() !== saved.prefix || digits !== saved.digits || (valid && parsed.next !== saved.next) || (!valid && next !== String(saved.next));

  /* Numbers already given out in the same series, from the one asked for up to the saved counter. */
  const sameSeries = parsed.prefix === saved.prefix && parsed.digits === saved.digits;
  const rewinds = valid && sameSeries && parsed.next < saved.next;
  const used = new Set(incidents.filter((i) => i.customerId === customer.id).map((i) => i.id));
  const usedInGap = rewinds ? Array.from({ length: Math.min(saved.next - parsed.next, 5000) }, (_, k) => formatCaseNo(parsed, parsed.next + k)).filter((id) => used.has(id)).length : 0;
  const ownSeries = incidents.filter((i) => i.customerId === customer.id && i.id.startsWith(saved.prefix)).length;
  const left = maxOf(saved.digits) - saved.next + 1;

  const reset = () => {
    setPrefix(saved.prefix);
    setDigits(saved.digits);
    setNext(String(saved.next));
  };
  const submit = () => {
    if (!valid || !dirty) return;
    save(`Next ${customer.code} incident will be ${formatCaseNo(parsed)}`, (c) => ({ ...c, numbering: parsed }));
  };

  const setAutoClose = (on: boolean) =>
    save(on ? 'Closing in IM2 now closes the Securonix incident too' : 'Closing in IM2 no longer closes the Securonix incident', (c) => ({ ...c, securonixAutoClose: on }));

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      <Card variant="pane" role="region" aria-label="Incident numbers" className="border-b">
        <CardHeader>
          <CardTitle aria-level={3}>Incident numbers</CardTitle>
          <CardDescription className={NOTE}>Each new incident for {customer.code} gets the next number in this series, whether it is typed in, imported, opened from Violations or made by Auto Incident Policy.</CardDescription>
        </CardHeader>
        <CardContent className="flex max-w-[760px] flex-col gap-4">
          <form
            className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1fr)] gap-3 max-md:grid-cols-2 max-md:[&>*:first-child]:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Field label="Prefix" hint={problems.prefix ? <span className="text-bad">{problems.prefix}</span> : undefined}>
              <Input
                className="font-mono uppercase"
                value={prefix}
                placeholder="e.g. TRCS-INC-"
                maxLength={16}
                spellCheck={false}
                autoCapitalize="characters"
                readOnly={!canEdit}
                aria-invalid={Boolean(problems.prefix) || undefined}
                onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/\s/g, ''))}
              />
            </Field>
            <Field label="Digits">
              {canEdit ? (
                <NativeSelect wrapperClassName="w-full" value={digits} onChange={(e) => setDigits(Number(e.target.value))}>
                  {DIGITS.map((d) => (
                    <option key={d} value={d}>
                      {d} digits
                    </option>
                  ))}
                </NativeSelect>
              ) : (
                <Input value={`${digits} digits`} readOnly />
              )}
            </Field>
            <Field label="Next number" hint={problems.next ? <span className="text-bad">{problems.next}</span> : undefined}>
              <Input className="font-mono" inputMode="numeric" value={next} readOnly={!canEdit} aria-invalid={Boolean(problems.next) || undefined} onChange={(e) => setNext(e.target.value.replace(/[^\d]/g, ''))} />
            </Field>
          </form>

          {problems.overflow && canEdit && (
            <Alert variant="warning">
              <AlertTriangle />
              <AlertTitle>The next number does not fit in {digits} digits</AlertTitle>
              <AlertDescription>
                <span>
                  Use {problems.overflow} digits, or a smaller next number. IM2 will not save a series whose numbers would grow longer than the digits set.
                </span>
                <Button variant="outline" size="sm" className="mt-1" onClick={() => setDigits(problems.overflow as number)} disabled={!DIGITS.includes(problems.overflow)}>
                  Use {problems.overflow} digits
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* The preview is what the next incident will be called, from what is typed now, saved or not. */}
          <div className="flex flex-col gap-1 rounded-lg border bg-surface-2 px-4 py-3" aria-live="polite">
            <span className={NOTE}>{dirty ? 'Next incident, after you save' : 'Next incident'}</span>
            <span className="font-mono text-xl leading-7 font-semibold [overflow-wrap:anywhere]">{valid ? formatCaseNo(parsed) : <span className="text-muted-foreground">-</span>}</span>
            {valid && (
              <span className={`${NOTE} font-mono [overflow-wrap:anywhere]`}>
                then {formatCaseNo(parsed, parsed.next + 1)}, {formatCaseNo(parsed, parsed.next + 2)} …
              </span>
            )}
          </div>

          {rewinds && (
            <Alert variant="warning">
              <AlertTriangle />
              <AlertTitle>Numbers before {formatCaseNo(saved)} were already given out</AlertTitle>
              <AlertDescription>
                {usedInGap > 0
                  ? `${plural(usedInGap, 'incident')} already use numbers from ${formatCaseNo(parsed)} on. IM2 skips any number that is already taken, so no two incidents share a number.`
                  : `IM2 skips any number that is already taken, so no two incidents share a number.`}
              </AlertDescription>
            </Alert>
          )}
          {valid && !sameSeries && parsed.prefix !== saved.prefix && (
            <p className={`${NOTE} flex gap-1.5`}>
              <Info size={14} strokeWidth={1.75} className="mt-0.5 flex-none" />
              A new prefix starts a new series. {ownSeries > 0 ? `The ${plural(ownSeries, 'incident')} numbered ${saved.prefix}… keep their numbers.` : 'Incidents made before keep their numbers.'}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {canEdit && (
              <>
                <Button onClick={submit} disabled={!valid || !dirty}>
                  Save numbering
                </Button>
                {dirty && (
                  <Button variant="outline" onClick={reset}>
                    Reset
                  </Button>
                )}
              </>
            )}
            <span className={NOTE}>
              {saved.next > 1 ? `Last given out: ${formatCaseNo(saved, saved.next - 1)}` : 'No incident has a number in this series yet.'}
              {left < LOW && <span className="text-warn"> · {plural(Math.max(left, 0), 'number')} left before {saved.digits} digits run out</span>}
            </span>
          </div>
          <p className={NOTE}>Existing incidents keep their numbers. Incidents from before this setting keep their old INC-26-… numbers.</p>
        </CardContent>
      </Card>

      <Card variant="pane" role="region" aria-label="Closing in Securonix">
        <CardHeader>
          <CardTitle aria-level={3}>Closing in Securonix</CardTitle>
        </CardHeader>
        <CardContent className="flex max-w-[760px] flex-col gap-2">
          <SettingRow
            title="Close the Securonix incident too"
            note={
              customer.securonixAutoClose
                ? 'When an analyst closes an incident in IM2, the linked Securonix incident is closed with the same reason. If Securonix cannot be reached, the incident page offers a retry.'
                : 'Securonix incidents stay open when IM2 closes the incident. Analysts can still tick it in the close dialog for one incident.'
            }
          >
            <Toggle checked={customer.securonixAutoClose} label="Close the Securonix incident too" onChange={setAutoClose} disabled={!canEdit} />
          </SettingRow>
          <Separator className="my-1" />
          <p className={NOTE}>Only incidents with a Securonix No. are closed there. Each analyst closes with their own Securonix token, set in My account.</p>
        </CardContent>
      </Card>
    </div>
  );
}
