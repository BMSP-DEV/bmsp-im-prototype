import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { plural } from '../../lib';
import { useStore } from '../../store';
import { nextSourceId, SOURCE_CATEGORY_LABEL } from '../../sources';
import { Field, Sheet } from '../../ui';
import type { LogSource, SourceCategory, UnmappedGroup } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { blankSource, CATEGORIES, hostKey, ipProblem, num } from './model';
import { ERR, ProductList, useCustomersInView } from './SourceSheet';

type BindRow = { key: number; host: string; ip: string; platform: string; category: SourceCategory | ''; product: string };

/* Binding a group adds its hosts as the customer's sources. The tenant's customer and the hosts Securonix reported
   come filled in; the rest is typed. They were already sending, so they start from when the group was first seen. */
export function BindSheet({ g, onClose, onSaved }: { g: UnmappedGroup; onClose: () => void; onSaved: (ids: string[]) => void }) {
  const { sources, bindGroup, toast, me, customerOf } = useStore();
  const inView = useCustomersInView();
  const [customerId, setCustomerId] = useState(g.customerId ?? '');
  const [rows, setRows] = useState<BindRow[]>(() => g.hosts.map((host, key) => ({ key, host, ip: '', platform: '', category: '', product: '' })));
  const [tried, setTried] = useState(false);
  const edit = (key: number, patch: Partial<BindRow>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const dirty = customerId !== (g.customerId ?? '') || rows.some((r) => r.ip || r.platform || r.category || r.product) || rows.length !== g.hosts.length;

  const problems = rows.map((r, i) => {
    const p: Partial<Record<keyof BindRow, string>> = {};
    if (!r.host.trim()) p.host = 'Enter a host';
    else if (customerId && sources.some((s) => hostKey(s.customerId, s.host) === hostKey(customerId, r.host))) p.host = 'This customer already has this host';
    else if (rows.slice(0, i).some((x) => x.host.trim().toLowerCase() === r.host.trim().toLowerCase())) p.host = 'Duplicate of an earlier row';
    const ip = ipProblem(r.ip);
    if (ip) p.ip = ip;
    if (!r.platform.trim()) p.platform = 'Enter a platform';
    if (!r.category) p.category = 'Select a type';
    if (!r.product.trim()) p.product = 'Enter a name';
    return p;
  });
  const bad = !customerId || !rows.length || problems.some((p) => Object.keys(p).length);

  const save = () => {
    setTried(true);
    if (bad) return;
    const now = Date.now();
    const perHost = g.events24h / 86_400 / rows.length;
    const list: LogSource[] = rows.map((r) => ({
      ...blankSource(nextSourceId(), me.name, now),
      customerId,
      resourceGroup: g.resourceGroup,
      host: r.host.trim(),
      ip: r.ip.trim() || null,
      platform: r.platform.trim(),
      category: r.category as SourceCategory,
      product: r.product.trim(),
      eps: perHost,
      firstSeenAt: g.firstSeenAt,
    }));
    const undo = bindGroup(g.resourceGroup, list);
    toast(`Bound ${g.resourceGroup} to ${customerOf(customerId).name}. Added ${plural(list.length, 'source')}.`, undo);
    onSaved(list.map((s) => s.id));
    onClose();
  };

  const e = (i: number, k: keyof BindRow) => (tried ? problems[i]?.[k] : undefined);

  return (
    <Sheet
      title={`Bind ${g.resourceGroup}`}
      width={640}
      onClose={onClose}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_220px] text-[13px] leading-5', tried && bad ? 'text-bad' : 'text-ink-2')} aria-live="polite">
            {tried && bad ? 'Some fields need fixing. Nothing has been saved.' : `Adds ${plural(rows.length, 'source')} at once · new alerts from this group will match the customer on their own`}
          </p>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!rows.length}>
            Bind and add {plural(rows.length, 'source')}
          </Button>
        </div>
      }
    >
      <FieldGroup className="gap-5 pt-4">
        <p className="text-[13px] leading-5 text-ink-2">
          Securonix sends <span className="font-mono text-foreground">{g.resourceGroup}</span> from tenant <span className="font-mono">{g.tenant}</span> · <span className="font-mono">{num(g.events24h)}</span> {g.events24h === 1 ? 'event' : 'events'} in 24 h
        </p>
        <Field label="Customer" hint={tried && !customerId ? <span className={ERR}>Select a customer</span> : g.customerId ? "Filled in from the tenant's customer" : 'Shared tenant. Choose the customer.'}>
          <NativeSelect wrapperClassName="w-full" value={customerId} aria-invalid={tried && !customerId} onChange={(ev) => setCustomerId(ev.target.value)}>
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
        <ProductList id="src-bind-products" />
        <div className="flex flex-col gap-3">
          <h3 className="text-sm leading-[22px] font-medium">Hosts Securonix sees</h3>
          {rows.map((r, i) => (
            <fieldset key={r.key} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <legend className="sr-only">Host row {i + 1}</legend>
              <div className="flex items-end gap-2 sm:col-span-2">
                <div className="min-w-0 flex-1">
                  <Field label="Host" hint={e(i, 'host') && <span className={ERR}>{e(i, 'host')}</span>}>
                    <Input className="font-mono" value={r.host} aria-invalid={!!e(i, 'host')} spellCheck={false} onChange={(ev) => edit(r.key, { host: ev.target.value })} />
                  </Field>
                </div>
                <Button variant="ghost" size="icon" className="mb-0 text-muted-foreground pointer-coarse:size-11" aria-label={`Remove ${r.host || `row ${i + 1}`}`} onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}>
                  <Trash2 />
                </Button>
              </div>
              <Field label="IP (optional)" hint={e(i, 'ip') && <span className={ERR}>{e(i, 'ip')}</span>}>
                <Input className="font-mono" value={r.ip} aria-invalid={!!e(i, 'ip')} onChange={(ev) => edit(r.key, { ip: ev.target.value })} />
              </Field>
              <Field label="OS or platform" hint={e(i, 'platform') && <span className={ERR}>{e(i, 'platform')}</span>}>
                <Input value={r.platform} aria-invalid={!!e(i, 'platform')} onChange={(ev) => edit(r.key, { platform: ev.target.value })} />
              </Field>
              <Field label="Type" hint={e(i, 'category') && <span className={ERR}>{e(i, 'category')}</span>}>
                <NativeSelect wrapperClassName="w-full" value={r.category} aria-invalid={!!e(i, 'category')} onChange={(ev) => edit(r.key, { category: ev.target.value as SourceCategory })}>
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
              <Field label="Log source name" hint={e(i, 'product') && <span className={ERR}>{e(i, 'product')}</span>}>
                <Input list="src-bind-products" value={r.product} aria-invalid={!!e(i, 'product')} onChange={(ev) => edit(r.key, { product: ev.target.value })} />
              </Field>
            </fieldset>
          ))}
          {!rows.length && <p className="text-[13px] text-bad">At least 1 host is needed. If it is not a customer's, close this and choose Not a customer group.</p>}
        </div>
        <p className="text-xs leading-[18px] text-muted-foreground">Offline after uses the default; change it per source later · if control-room devices send in batches, set their own threshold after binding</p>
      </FieldGroup>
    </Sheet>
  );
}
