import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { plural } from '../../lib';
import { useStore } from '../../store';
import { nextSourceId, SOURCE_CATEGORY_LABEL } from '../../sources';
import { Field, ON, Pill, Sheet, type Tone } from '../../ui';
import type { LogSource } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { blankSource, CATEGORIES, hostKey, ipProblem, KNOWN_PRODUCTS, parseCategory } from './model';

const LIMIT = 500;
const COLUMNS = ['Host', 'IP', 'OS or platform', 'Type', 'Log source name', 'Resource group'];
const HEADERS = ['host', 'hostname', 'ชื่อเครื่อง'];

type Kind = 'new' | 'update' | 'skip' | 'invalid';
type Cells = [host: string, ip: string, platform: string, category: string, product: string, group: string];
type Row = { key: number; line: number; cells: Cells };
type Verdict = { kind: Kind; text: string; warn: string | null; source?: LogSource };

const VERDICT: Record<Kind, { label: string; tone: Tone }> = {
  new: { label: 'New', tone: 'green' },
  update: { label: 'Update', tone: 'blue' },
  skip: { label: 'Skip', tone: 'gray' },
  invalid: { label: 'Invalid', tone: 'red' },
};

/* Rows copied from Excel arrive tab-separated, one device a line, in the order of COLUMNS. */
function parse(text: string): Row[] {
  return text
    .split(/\r?\n/)
    .map((line, i) => ({ line: i + 1, raw: line }))
    .filter((x) => x.raw.trim())
    .map((x, key) => {
      const c = x.raw.split('\t').map((v) => v.trim());
      return { key, line: x.line, cells: [c[0] ?? '', c[1] ?? '', c[2] ?? '', c[3] ?? '', c[4] ?? '', c[5] ?? ''] as Cells };
    });
}

/* Each row against the list as it is now: a host the customer already has is an update, never a twin. */
function check(rows: Row[], customerId: string, sources: LogSource[], names: string[]): Verdict[] {
  const first = new Map<string, number>();
  return rows.map((row, i) => {
    const [host, ip, platform, catText, product, group] = row.cells;
    const none = { warn: null };
    if (i === 0 && HEADERS.includes(host.toLowerCase())) return { kind: 'skip', text: 'Header row', ...none };
    const missing = [!host && 'host', !platform && 'platform', !catText && 'type', !product && 'name', !group && 'resource group'].filter(Boolean);
    if (missing.length) return { kind: 'invalid', text: `Missing ${missing.join(', ')} · needs ${COLUMNS.length} columns in header order`, ...none };
    const category = parseCategory(catText);
    if (!category) return { kind: 'invalid', text: `Unknown type "${catText}". Use ${CATEGORIES.map((c) => SOURCE_CATEGORY_LABEL[c]).join(', ')}`, ...none };
    const ipErr = ipProblem(ip);
    if (ipErr) return { kind: 'invalid', text: ipErr, ...none };
    const key = hostKey(customerId, host);
    if (first.has(key)) return { kind: 'skip', text: `Duplicate of row ${rows[first.get(key)!].line}`, ...none };
    first.set(key, i);
    const warn = names.includes(product) ? null : `"${product}" is a new name. Template rules may not know it yet.`;
    const existing = sources.find((s) => hostKey(s.customerId, s.host) === key);
    if (!existing) return { kind: 'new', text: `${product} · ${SOURCE_CATEGORY_LABEL[category]} · waiting for first log`, warn };
    const next = { ip: ip || null, platform, category, product, resourceGroup: group };
    const changes = (Object.keys(next) as (keyof typeof next)[])
      .filter((k) => (existing[k] ?? '') !== (next[k] ?? ''))
      .map((k) => `${k === 'resourceGroup' ? 'group' : k === 'category' ? 'type' : k === 'product' ? 'name' : k === 'platform' ? 'platform' : 'IP'} ${k === 'category' ? SOURCE_CATEGORY_LABEL[existing.category] : (existing[k] ?? '—')} → ${k === 'category' ? SOURCE_CATEGORY_LABEL[category] : (next[k] ?? '—')}`);
    if (!changes.length) return { kind: 'skip', text: 'Already matches the list', warn: null };
    return { kind: 'update', text: changes.join(' · '), warn, source: { ...existing, ...next } };
  });
}

type Filter = 'all' | Kind;

/* Several sources at once, pasted from Excel. Nothing is saved until every row passes, and then all of it at once. */
export function PasteSheet({ customerId: initial, onClose, onSaved }: { customerId: string | null; onClose: () => void; onSaved: (ids: string[]) => void }) {
  const { customers, scope, sources, saveSources, toast, me } = useStore();
  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const [customerId, setCustomerId] = useState(initial ?? (inView.length === 1 ? inView[0].id : ''));
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const customer = customers.find((c) => c.id === customerId) ?? null;
  const names = useMemo(() => [...new Set([...KNOWN_PRODUCTS, ...sources.map((s) => s.product)])], [sources]);
  const parsed = parse(text);
  const verdicts = useMemo(() => (rows && customerId ? check(rows, customerId, sources, names) : []), [rows, customerId, sources, names]);
  const count = (k: Filter) => (k === 'all' ? verdicts.length : verdicts.filter((v) => v.kind === k).length);
  const toSave = count('new') + count('update');
  const invalid = count('invalid');
  const inputProblem = !customer ? 'Select a customer' : !parsed.length ? 'Paste rows from Excel, one device per line' : parsed.length > LIMIT ? `Up to ${LIMIT} rows at a time` : null;

  const save = () => {
    if (!rows || !customer || invalid || !toSave) return;
    const now = Date.now();
    const out: LogSource[] = [];
    verdicts.forEach((v, i) => {
      const [host, ip, platform, catText, product, group] = rows[i].cells;
      if (v.kind === 'new')
        out.push({ ...blankSource(nextSourceId(), me.name, now), customerId: customer.id, host, ip: ip || null, platform, category: parseCategory(catText)!, product, resourceGroup: group });
      if (v.kind === 'update' && v.source) out.push({ ...v.source, editedAt: now, editedBy: me.name });
    });
    const undo = saveSources(out);
    toast(`${customer.name}: ${[count('new') && `Added ${plural(count('new'), 'source')}`, count('update') && `Updated ${plural(count('update'), 'source')}`].filter(Boolean).join(' · ')}`, undo);
    onSaved(out.map((s) => s.id));
    onClose();
  };

  const shown = rows ? rows.map((row, i) => ({ row, v: verdicts[i] })).filter(({ v }) => v && (filter === 'all' || v.kind === filter)) : [];

  return (
    <Sheet
      title={rows ? `Check ${plural(rows.length, 'row')}` : 'Paste rows'}
      width={rows ? 920 : 640}
      onClose={onClose}
      dirty={Boolean(text.trim())}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_240px] text-[13px] leading-5', rows && invalid ? 'text-bad' : 'text-ink-2')} aria-live="polite">
            {rows ? (invalid ? `Fix ${plural(invalid, 'row')} first. Nothing has been saved.` : toSave ? 'Saves the whole batch at once. If any row fails, nothing is saved.' : 'No rows to save') : (inputProblem ?? `${plural(parsed.length, 'row')} · ${customer!.name}`)}
          </p>
          {rows ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  /* Rows taken out in the review stay out when the text comes back for editing. */
                  setText(rows.map((r) => r.cells.join('\t').replace(/\t+$/, '')).join(String.fromCharCode(10)));
                  setRows(null);
                }}
              >
                Back to edit text
              </Button>
              <Button disabled={Boolean(invalid) || !toSave} onClick={save}>
                Save {plural(toSave, 'source')}
              </Button>
            </>
          ) : (
            <Button
              disabled={Boolean(inputProblem)}
              onClick={() => {
                setRows(parsed);
                setFilter('all');
              }}
            >
              Check {plural(parsed.length, 'row')}
            </Button>
          )}
        </div>
      }
    >
      {!rows ? (
        <FieldGroup className="gap-5 pt-4">
          <Field label="Customer">
            <NativeSelect wrapperClassName="w-full" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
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
          <Field
            label="Rows from Excel"
            hint={
              <>
                Column order: {COLUMNS.join(' · ')} · IP may be blank · a host this customer already has is updated, not added twice
              </>
            }
          >
            <Textarea
              id="src-paste"
              rows={10}
              className="max-h-[340px] font-mono text-[13px]"
              placeholder={`Example${String.fromCharCode(10)}kkf-fgt-br-05\t10.105.0.1\tFortiOS 7.0\tFirewall\tFortiGate\tKKF-FortiGate`}
              value={text}
              spellCheck={false}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
        </FieldGroup>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 pt-4 max-md:flex-none">
          <p className="text-[13px] leading-5 text-ink-2">
            <span className="font-medium text-foreground">{customer!.name}</span> · new sources start as Never received until the first log arrives
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by check result">
            {(
              [
                ['all', 'All'],
                ['new', 'New'],
                ['update', 'Update'],
                ['skip', 'Skip'],
                ['invalid', 'Invalid'],
              ] as [Filter, string][]
            ).map(([id, label]) => {
              const n = count(id);
              return (
                <Button
                  key={id}
                  variant="outline"
                  size="sm"
                  aria-pressed={filter === id}
                  className={cn(filter === id && ON, id === 'invalid' && n > 0 && filter !== id && 'border-bad text-bad hover:text-bad dark:border-bad')}
                  onClick={() => setFilter(id)}
                >
                  {label}
                  <span className="font-mono text-xs">{n}</span>
                </Button>
              );
            })}
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-lg border max-md:flex-none max-md:overflow-visible">
            <table className="w-full text-[13px] leading-5">
              <thead className="sticky top-0 bg-card max-md:hidden">
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="h-9 w-12 pl-3 font-medium">Row</th>
                  <th className="font-medium">Host · IP</th>
                  <th className="font-medium">Details</th>
                  <th className="w-[38%] font-medium">Result</th>
                  <th className="w-12">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ row, v }) => {
                  const [host, ip, platform, cat, product, group] = row.cells;
                  return (
                    <tr key={row.key} className="border-b align-top last:border-b-0 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-2 max-md:px-3 max-md:py-2.5">
                      <td className="py-2.5 pl-3 font-mono text-xs text-muted-foreground max-md:hidden">{row.line}</td>
                      <td className="py-2 pr-3 max-md:p-0">
                        <span className="block font-mono break-all">{host || <span className="text-bad">—</span>}</span>
                        <span className="block font-mono text-xs text-muted-foreground">{ip || 'No IP'}</span>
                      </td>
                      <td className="py-2 pr-3 max-md:col-start-1 max-md:p-0">
                        <span className="block">{[product, cat].filter(Boolean).join(' · ')}</span>
                        <span className="block text-xs text-muted-foreground">
                          {platform} {group && <span className="font-mono">· {group}</span>}
                        </span>
                      </td>
                      <td className="py-2 pr-3 max-md:col-start-1 max-md:p-0 max-md:pt-1">
                        <Pill tone={VERDICT[v.kind].tone}>{VERDICT[v.kind].label}</Pill>
                        <span className={cn('block text-xs leading-[18px]', v.kind === 'invalid' ? 'text-bad' : 'text-ink-2')}>{v.text}</span>
                        {v.warn && <span className="block text-xs leading-[18px] text-warn">{v.warn}</span>}
                      </td>
                      <td className="py-1.5 pr-2 max-md:col-start-2 max-md:row-start-1 max-md:p-0">
                        <Button variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Remove row ${row.line}`} onClick={() => setRows((list) => list!.filter((r) => r.key !== row.key))}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">{rows.length ? 'No rows with this result' : 'No rows left. Go back and paste again.'}</p>}
          </div>
          <p className="text-xs leading-[18px] text-muted-foreground">Edit the pasted text with Back to edit text · remove unwanted rows with the trash button</p>
        </div>
      )}
    </Sheet>
  );
}
