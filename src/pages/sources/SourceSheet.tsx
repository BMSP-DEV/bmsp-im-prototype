import { useState } from 'react';
import { useStore } from '../../store';
import { nextSourceId, SOURCE_CATEGORY_LABEL } from '../../sources';
import { Field, ON, Sheet } from '../../ui';
import type { LogSource, SourceCategory } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { blankSource, CATEGORIES, hostKey, ipProblem, KNOWN_PRODUCTS, thresholdProblem } from './model';

export const ERR = 'text-xs leading-[18px] text-bad';

/* Names template rules match on, plus any already typed into the list, so a new source gets a name the rules know. */
function useProductNames() {
  const { sources } = useStore();
  return [...new Set([...KNOWN_PRODUCTS, ...sources.map((s) => s.product)])].sort((a, z) => a.localeCompare(z));
}

export function ProductList({ id }: { id: string }) {
  const names = useProductNames();
  return (
    <datalist id={id}>
      {names.map((n) => (
        <option key={n} value={n} />
      ))}
    </datalist>
  );
}

export function useCustomersInView() {
  const { customers, scope } = useStore();
  return scope ? customers.filter((c) => scope.includes(c.id)) : customers;
}

type Draft = { customerId: string; resourceGroup: string; host: string; ip: string; platform: string; category: SourceCategory | ''; product: string; threshold: string; watch: boolean; watchNote: string };

const draftOf = (s: LogSource, isNew: boolean): Draft => ({
  customerId: s.customerId,
  resourceGroup: s.resourceGroup,
  host: s.host,
  ip: s.ip ?? '',
  platform: s.platform,
  category: isNew ? '' : s.category,
  product: s.product,
  threshold: s.thresholdH === null ? '' : String(s.thresholdH),
  watch: s.watch,
  watchNote: s.watchNote ?? '',
});

/* Add one source, or edit one. The same customer with the same host is the same source: the old import made twins. */
export function SourceSheet({ source, customerId, onClose, onSaved }: { source: LogSource | null; customerId?: string | null; onClose: () => void; onSaved: (id: string) => void }) {
  const { sources, silenceH, saveSources, toast, me, customerOf, can } = useStore();
  /* A source's own threshold is a manage right; someone who only edits sees it and keeps it as it was. */
  const ownThreshold = can('sources', 'manage');
  const inView = useCustomersInView();
  const isNew = !source;
  const [base] = useState(() => source ?? { ...blankSource('', me.name, Date.now()), customerId: customerId ?? (inView.length === 1 ? inView[0].id : '') });
  const [d, setD] = useState<Draft>(() => draftOf(base, isNew));
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const initial = draftOf(base, isNew);
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);

  const twin = d.customerId && d.host.trim() ? sources.find((s) => s.id !== base.id && hostKey(s.customerId, s.host) === hostKey(d.customerId, d.host)) : undefined;
  const errors: Partial<Record<keyof Draft, string>> = {
    customerId: d.customerId ? undefined : 'Select a customer',
    resourceGroup: d.resourceGroup.trim() ? undefined : 'Enter the resource group as Securonix names it',
    host: !d.host.trim() ? 'Enter the hostname or the name Securonix sees' : twin ? `${customerOf(d.customerId).name} already has ${twin.host}` : undefined,
    ip: ipProblem(d.ip) ?? undefined,
    platform: d.platform.trim() ? undefined : 'Enter the OS or platform',
    category: d.category ? undefined : 'Select a type',
    product: d.product.trim() ? undefined : 'Enter the log source name',
    threshold: thresholdProblem(d.threshold) ?? undefined,
    watchNote: !d.watch && !d.watchNote.trim() ? 'Enter a reason for not monitoring' : undefined,
  };
  const bad = Object.values(errors).some(Boolean);
  const err = (k: keyof Draft) => (tried ? errors[k] : undefined);
  const unknownName = d.product.trim() && !knownNames(sources).includes(d.product.trim());
  /* The customer's groups as one-tap choices: a typo here leaves the source's alerts with no customer. */
  const groups = [...new Set(sources.filter((s) => s.customerId === d.customerId).map((s) => s.resourceGroup))].sort();

  const save = () => {
    setTried(true);
    if (bad) {
      window.setTimeout(() => document.querySelector<HTMLElement>('.sheet-body [aria-invalid="true"]')?.focus(), 0);
      return;
    }
    const now = Date.now();
    const out: LogSource = {
      ...base,
      id: isNew ? nextSourceId() : base.id,
      customerId: d.customerId,
      resourceGroup: d.resourceGroup.trim(),
      host: d.host.trim(),
      ip: d.ip.trim() || null,
      platform: d.platform.trim(),
      category: d.category as SourceCategory,
      product: d.product.trim(),
      thresholdH: d.threshold.trim() ? Number(d.threshold) : null,
      watch: d.watch,
      watchNote: d.watch ? null : d.watchNote.trim(),
      addedAt: isNew ? now : base.addedAt,
      addedBy: isNew ? me.name : base.addedBy,
      editedAt: now,
      editedBy: me.name,
    };
    const undo = saveSources([out]);
    toast(isNew ? `Added ${out.host} for ${customerOf(out.customerId).name}. Waiting for the first log.` : `Saved ${out.host}.`, undo);
    onSaved(out.id);
    onClose();
  };

  return (
    <Sheet
      title={isNew ? 'Add log source' : `Edit ${base.host}`}
      onClose={onClose}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_200px] text-[13px] leading-5', tried && bad ? 'text-bad' : 'text-ink-2')} aria-live="polite">
            {tried && bad ? 'Some fields need fixing.' : isNew ? 'Starts as Never received until the first log arrives.' : 'Undo from the toast below.'}
          </p>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{isNew ? 'Add' : 'Save'}</Button>
        </div>
      }
    >
      <FieldGroup className="gap-5 pt-4">
        <Field label="Customer" hint={err('customerId') && <span className={ERR}>{err('customerId')}</span>}>
          <NativeSelect wrapperClassName="w-full" value={d.customerId} aria-invalid={!!err('customerId')} onChange={(e) => set({ customerId: e.target.value })}>
            <option value="" disabled>
              Select customer
            </option>
            {inView.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Host" hint={err('host') ? <span className={ERR}>{err('host')}</span> : 'The name Securonix reports'}>
            <Input className="font-mono" value={d.host} aria-invalid={!!err('host')} autoComplete="off" spellCheck={false} onChange={(e) => set({ host: e.target.value })} />
          </Field>
          <Field label="IP (optional)" hint={err('ip') && <span className={ERR}>{err('ip')}</span>}>
            <Input className="font-mono" value={d.ip} aria-invalid={!!err('ip')} inputMode="decimal" autoComplete="off" onChange={(e) => set({ ip: e.target.value })} />
          </Field>
        </div>
        <Field label="Resource group" hint={err('resourceGroup') ? <span className={ERR}>{err('resourceGroup')}</span> : 'As Securonix names it. Used to match alerts to the customer.'}>
          <Input className="font-mono" value={d.resourceGroup} aria-invalid={!!err('resourceGroup')} autoComplete="off" spellCheck={false} onChange={(e) => set({ resourceGroup: e.target.value })} />
        </Field>
        {groups.length > 0 && (
          <div className="-mt-3 flex flex-wrap gap-1.5" role="group" aria-label="This customer's resource groups">
            {groups.map((g) => (
              <Button key={g} variant="outline" size="xs" aria-pressed={d.resourceGroup === g} className={cn('font-mono pointer-coarse:h-11', d.resourceGroup === g && ON)} onClick={() => set({ resourceGroup: g })}>
                {g}
              </Button>
            ))}
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="OS or platform" hint={err('platform') && <span className={ERR}>{err('platform')}</span>}>
            <Input value={d.platform} aria-invalid={!!err('platform')} placeholder="e.g. PAN-OS 11.1" onChange={(e) => set({ platform: e.target.value })} />
          </Field>
          <Field label="Type" hint={err('category') && <span className={ERR}>{err('category')}</span>}>
            <NativeSelect wrapperClassName="w-full" value={d.category} aria-invalid={!!err('category')} onChange={(e) => set({ category: e.target.value as SourceCategory })}>
              <option value="" disabled>
                Select type
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {SOURCE_CATEGORY_LABEL[c]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field
          label="Log source name"
          hint={err('product') ? <span className={ERR}>{err('product')}</span> : unknownName ? <span className="text-warn">New name. Template rules that match on name will not know it yet. Check the spelling.</span> : 'Use the template rule name, e.g. Palo Alto, FortiGate'}
        >
          <Input list="src-products" value={d.product} aria-invalid={!!err('product')} autoComplete="off" onChange={(e) => set({ product: e.target.value })} />
        </Field>
        <ProductList id="src-products" />
        <Field
          label="Offline after, this source only (h)"
          hint={err('threshold') ? <span className={ERR}>{err('threshold')}</span> : ownThreshold ? `Leave blank for the default, now ${silenceH} h · set it for batch senders, e.g. 26 for once a day` : d.threshold ? undefined : `Uses the default, now ${silenceH} h`}
        >
          <Input className="max-w-40 font-mono" value={d.threshold} disabled={!ownThreshold} aria-invalid={!!err('threshold')} inputMode="numeric" placeholder={`Default ${silenceH}`} onChange={(e) => set({ threshold: e.target.value })} />
        </Field>
        <div className="flex flex-col gap-2 border-t pt-5">
          <label className="inline-flex items-center gap-3 text-sm pointer-coarse:min-h-11">
            <Switch checked={d.watch} onCheckedChange={(on) => set({ watch: on })} />
            {d.watch ? 'Monitored: counted and alerted on when offline' : 'Not monitored: kept in the list but not counted'}
          </label>
          {!d.watch && (
            <Field label="Reason for not monitoring" hint={err('watchNote') && <span className={ERR}>{err('watchNote')}</span>}>
              <Textarea rows={2} value={d.watchNote} aria-invalid={!!err('watchNote')} placeholder="e.g. Retired, or down for repair until Friday" onChange={(e) => set({ watchNote: e.target.value })} />
            </Field>
          )}
        </div>
      </FieldGroup>
    </Sheet>
  );
}

function knownNames(sources: LogSource[]) {
  return [...KNOWN_PRODUCTS, ...sources.map((s) => s.product)];
}
