import { useMemo, useRef, useState } from 'react';
import { Download, FileUp } from 'lucide-react';
import { fileSize, plural } from '../../lib';
import { useStore } from '../../store';
import { Field, ON, Pill, Sheet, type Tone } from '../../ui';
import type { Customer, Ioc, IocType } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { NativeSelect } from '@/components/ui/native-select';
import { CSV_COLUMNS, detect, downloadText, duplicateOf, normalize, parseCsv, parseTxt, parseType, problem, SAMPLE_CSV, SAMPLE_TXT, TYPE_LABEL, type FileRow } from './model';

const LIMIT = 5000;
const MAX_BYTES = 2 * 1048576;

type Kind = 'new' | 'skip' | 'invalid';
type Verdict = { kind: Kind; text: string; type?: IocType; value?: string; customerId?: string | null };
const VERDICT: Record<Kind, { label: string; tone: Tone }> = {
  new: { label: 'New', tone: 'green' },
  skip: { label: 'Skip', tone: 'gray' },
  invalid: { label: 'Invalid', tone: 'red' },
};

/* Each row against the list as it is now and against the rows above it. */
function check(rows: FileRow[], fallback: string | null, iocs: Ioc[], customers: Customer[], sees: (id: string) => boolean): Verdict[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    if (!row.value) return { kind: 'invalid', text: 'No value.' };
    let site = fallback;
    if (row.site) {
      const c = customers.find((x) => x.code.toLowerCase() === row.site.toLowerCase() || x.id === row.site.toLowerCase());
      if (!c) return { kind: 'invalid', text: `Unknown Site "${row.site}". Use a customer code, e.g. ${customers[0]?.code}.` };
      if (!sees(c.id)) return { kind: 'invalid', text: `Site ${c.code} is outside your customer access.` };
      site = c.id;
    }
    const named = parseType(row.type);
    if (row.type && !named) return { kind: 'invalid', text: `Unknown type "${row.type}". Use IP, Domain, URL, Hash, Email or Host.` };
    const type = named ?? detect(row.value);
    if (!type) return { kind: 'invalid', text: 'Can’t tell the type. Add a type column.' };
    const why = problem(type, row.value);
    if (why) return { kind: 'invalid', text: `${TYPE_LABEL[type]}: ${why}` };
    const value = normalize(type, row.value);
    const key = `${type}|${value}|${site ?? '*'}`;
    if (seen.has(key)) return { kind: 'skip', text: `Same as line ${seen.get(key)}.`, type, value };
    seen.set(key, row.line);
    const twin = duplicateOf(iocs, type, value, site);
    if (twin) return { kind: 'skip', text: `Already in IoC${twin.customerId === null ? ' for every Site' : ''}.`, type, value };
    return { kind: 'new', text: [named ? null : `Detected ${TYPE_LABEL[type]}`, value !== row.value.trim() ? 'refanged' : null].filter(Boolean).join(' · '), type, value, customerId: site };
  });
}

type Filter = 'all' | Kind;

/* IM-14 and IM-15: many values from a .txt or .csv file. Valid rows import; the others are listed with the reason. */
export function ImportSheet({ onClose, onImported }: { onClose: () => void; onImported: (ids: string[]) => void }) {
  const { iocs, customers, myCustomers, seesCustomer, me, addIocs, removeIoc, toast } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [customerId, setCustomerId] = useState(myCustomers.length === 1 ? myCustomers[0].id : '');
  const [file, setFile] = useState<{ name: string; size: number; rows: FileRow[]; kind: 'txt' | 'csv' } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [drag, setDrag] = useState(false);
  const site = customerId || null;
  const verdicts = useMemo(() => (file ? check(file.rows, site, iocs, customers, seesCustomer) : []), [file, site, iocs, customers, seesCustomer]);
  const count = (k: Filter) => (k === 'all' ? verdicts.length : verdicts.filter((v) => v.kind === k).length);
  const toAdd = count('new');

  const read = async (f: File) => {
    setError(null);
    setFilter('all');
    const ext = f.name.toLowerCase().split('.').pop();
    if (ext !== 'txt' && ext !== 'csv') {
      setFile(null);
      setError(`${f.name} is not a .txt or .csv file.${ext === 'xlsx' || ext === 'xls' ? ' Save the sheet as CSV first.' : ''}`);
      return;
    }
    if (f.size > MAX_BYTES) {
      setFile(null);
      setError(`${f.name} is ${fileSize(f.size)}. Files up to ${fileSize(MAX_BYTES)}.`);
      return;
    }
    const text = await f.text();
    const parsed = ext === 'csv' ? parseCsv(text) : { rows: parseTxt(text), error: null };
    if (parsed.error) return setError(parsed.error), setFile(null);
    if (!parsed.rows.length) return setError(`${f.name} has no values.`), setFile(null);
    if (parsed.rows.length > LIMIT) return setError(`${f.name} has ${parsed.rows.length.toLocaleString('en-US')} rows. Up to ${LIMIT.toLocaleString('en-US')} at a time.`), setFile(null);
    setFile({ name: f.name, size: f.size, rows: parsed.rows, kind: ext });
  };

  const save = () => {
    if (!file || !toAdd) return;
    const now = Date.now();
    const items: Ioc[] = [];
    verdicts.forEach((v, i) => {
      if (v.kind !== 'new' || !v.type || !v.value) return;
      items.push({ id: `ioc-${now}-${i}`, type: v.type, value: v.value, customerId: v.customerId ?? null, incidentId: null, by: me.name, at: now, channel: 'import', file: file.name, note: file.rows[i].note || undefined });
    });
    addIocs(items);
    const skipped = verdicts.length - items.length;
    toast(`Imported ${plural(items.length, 'IoC')} from ${file.name}${skipped ? ` · skipped ${skipped}` : ''}.`, () => items.forEach((x) => removeIoc(x)));
    onImported(items.map((x) => x.id));
    onClose();
  };

  const shown = file ? file.rows.map((row, i) => ({ row, v: verdicts[i] })).filter(({ v }) => v && (filter === 'all' || v.kind === filter)) : [];

  return (
    <Sheet
      title={file ? `Check ${file.name}` : 'Import IoCs'}
      width={file ? 860 : 560}
      onClose={onClose}
      dirty={Boolean(file)}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_240px] text-[13px] leading-5', 'text-ink-2')} aria-live="polite">
            {file
              ? toAdd
                ? `Imports ${plural(toAdd, 'new IoC')}${count('skip') + count('invalid') ? `. Skips ${count('skip') + count('invalid')}: invalid, repeated or already in IoC.` : '.'}`
                : 'Nothing new to import.'
              : 'Choose a file to check it. Nothing is saved until you import.'}
          </p>
          {file && (
            <Button
              variant="outline"
              className="pointer-coarse:min-h-11"
              onClick={() => {
                setFile(null);
                if (input.current) input.current.value = '';
              }}
            >
              Choose another file
            </Button>
          )}
          <Button className="pointer-coarse:min-h-11" disabled={!file || !toAdd} onClick={save}>
            {file ? `Import ${plural(toAdd, 'IoC')}` : 'Import'}
          </Button>
        </div>
      }
    >
      <input
        ref={input}
        type="file"
        accept=".txt,.csv,text/plain,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void read(f);
        }}
      />
      {!file ? (
        <FieldGroup className="gap-5 pt-4">
          <Field label="Site for rows without one" hint="A CSV row's own site column wins. Every Site keeps the value for all customers.">
            <NativeSelect wrapperClassName="w-full" className="pointer-coarse:min-h-11" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Every Site</option>
              {myCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="File">
            <button
              type="button"
              className={cn(
                'flex w-full flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-7 text-center transition-colors hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                drag && 'border-brand bg-brand-wash',
              )}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void read(f);
              }}
            >
              <FileUp className="size-5 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm font-medium">Choose a .txt or .csv file</span>
              <span className="text-xs leading-[18px] text-muted-foreground">or drop it here · up to {fileSize(MAX_BYTES)}</span>
            </button>
            {error && (
              <p className="text-[13px] leading-5 text-bad" role="alert">
                {error}
              </p>
            )}
          </Field>
          <div className="grid gap-3 rounded-lg bg-surface-2 p-3.5 text-[13px] leading-5 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="font-medium">.txt</p>
              <p className="text-ink-2">One value per line. The type is detected. Lines starting with # are skipped; text after “ #” becomes the note.</p>
              <Button variant="outline" size="sm" className="mt-2 pointer-coarse:min-h-11" onClick={() => downloadText('im2-ioc-sample.txt', SAMPLE_TXT, 'text/plain')}>
                <Download />
                Download sample (.txt)
              </Button>
            </div>
            <div className="min-w-0">
              <p className="font-medium">.csv</p>
              <p className="text-ink-2">
                Header row <span className="font-mono">{CSV_COLUMNS.join(',')}</span>. Only value is required. Site is a customer code; a blank type is detected.
              </p>
              <Button variant="outline" size="sm" className="mt-2 pointer-coarse:min-h-11" onClick={() => downloadText('im2-ioc-sample.csv', SAMPLE_CSV, 'text/csv')}>
                <Download />
                Download sample (.csv)
              </Button>
            </div>
          </div>
          <p className="text-xs leading-[18px] text-muted-foreground">Each IoC records when IM2 received it, who imported it, and the file name. Values already in IoC are skipped, not added twice.</p>
        </FieldGroup>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 pt-4 max-md:flex-none">
          <p className="text-[13px] leading-5 text-ink-2">
            <span className="font-mono text-foreground">{file.name}</span> · {fileSize(file.size)} · {plural(file.rows.length, 'value')} · rows without a site go to{' '}
            <span className="font-medium text-foreground">{site ? customers.find((c) => c.id === site)?.name : 'Every Site'}</span>
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by check result">
            {(
              [
                ['all', 'All'],
                ['new', 'New'],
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
                  className={cn('pointer-coarse:min-h-11', filter === id && ON, id === 'invalid' && n > 0 && filter !== id && 'border-bad text-bad hover:text-bad dark:border-bad')}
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
                  <th className="h-9 w-14 pl-3 font-medium">Line</th>
                  <th className="w-24 font-medium">Type</th>
                  <th className="font-medium">Value</th>
                  <th className="w-24 font-medium">Site</th>
                  <th className="w-[34%] font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ row, v }) => {
                  const c = v.customerId ? customers.find((x) => x.id === v.customerId) : null;
                  return (
                    <tr key={row.line} className="border-b align-top last:border-b-0 max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)] max-md:gap-x-2 max-md:px-3 max-md:py-2.5">
                      <td className="py-2.5 pl-3 font-mono text-xs text-muted-foreground max-md:p-0 max-md:pt-px">{row.line}</td>
                      <td className="py-2 pr-3 max-md:hidden">{v.type ? TYPE_LABEL[v.type] : <span className="text-muted-foreground">{row.type || '—'}</span>}</td>
                      <td className="py-2 pr-3 max-md:p-0">
                        <span className="block font-mono break-all">{v.value ?? (row.value || <span className="text-bad">—</span>)}</span>
                        {row.note && <span className="block text-xs leading-[18px] text-muted-foreground">{row.note}</span>}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs max-md:col-start-2 max-md:p-0">{v.kind === 'new' ? (c ? c.code : <span className="font-sans text-ink-2">Every Site</span>) : row.site || ''}</td>
                      <td className="py-2 pr-3 max-md:col-start-2 max-md:p-0 max-md:pt-1">
                        <Pill tone={VERDICT[v.kind].tone}>{VERDICT[v.kind].label}</Pill>
                        {v.text && <span className={cn('block text-xs leading-[18px]', v.kind === 'invalid' ? 'text-bad' : 'text-ink-2')}>{v.text}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">No rows with this result</p>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
