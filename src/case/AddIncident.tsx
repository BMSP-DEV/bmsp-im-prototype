import { useState, type ReactNode } from 'react';
import { AlertTriangle, Download, FileUp } from 'lucide-react';
import { fieldLabel } from '../caseView';
import { DEMO_NUMBERS_NOTE, IMPORT_COLUMNS, MAX_IMPORT_ROWS, SAMPLE_XLSX, SECURONIX_NO_MAX, checkImport, downloadSampleCsv, readSheet, sameNumber, securonixNoProblem, type ImportCheck, type ImportRow } from '../intake';
import { formatCaseNo, navigate, plural, SEVERITY_LABEL, SEVERITY_ORDER } from '../lib';
import { LOG_SOURCES } from '../mock';
import { useStore } from '../store';
import { Field, ICON, ICON_SM, Sheet, Tabs } from '../ui';
import type { Customer, Severity } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const PAIR = 'grid grid-cols-2 gap-3 max-md:grid-cols-1';

/* datetime-local wants local time without a zone. */
const localInput = (ts: number) => {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* Why a row was skipped, in a few words for the summary line. */
function skipReason(row: ImportRow) {
  const e = row.errors[0] ?? '';
  if (e.startsWith('Already in IM2')) return 'already in IM2';
  if (e.startsWith('Same Securonix No')) return 'repeated in the file';
  if (e.startsWith('Securonix No')) return 'no valid Securonix No';
  if (e.startsWith('Customer code')) return 'unknown customer';
  if (e.startsWith('Severity')) return 'bad severity';
  return 'missing or unreadable values';
}

/* Add one incident by hand or many from a file (IM-01). Both ways need a Securonix No, and every incident gets the
   next number of its customer. The Incidents page and the Queue open this same sheet. */
export function AddIncidentSheet({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) {
  const [mode, setMode] = useState<'manual' | 'import'>('manual');
  /* Both forms keep their state while the other tab is shown. */
  const manual = useManualForm(onClose, onCreated);
  const fromFile = useImportForm(onClose);
  const active = mode === 'manual' ? manual : fromFile;
  const { footer } = active;
  return (
    <Sheet
      title="Add incident"
      width={mode === 'import' ? 720 : 560}
      onClose={onClose}
      dirty={manual.dirty || fromFile.dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-1">
          {footer.note && <span className="mr-auto text-xs leading-5 text-muted-foreground">{footer.note}</span>}
          <Button size="lg" disabled={footer.disabled} onClick={footer.run}>
            {footer.label}
          </Button>
        </div>
      }
    >
      <Tabs
        tabs={[
          { id: 'manual', label: 'Enter manually' },
          { id: 'import', label: 'Import file' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {active.body}
    </Sheet>
  );
}

type Footer = { label: string; disabled: boolean; run: () => void; note?: string };
type FormParts = { body: ReactNode; footer: Footer; dirty: boolean };

function useManualForm(onClose: () => void, onCreated?: (id: string) => void): FormParts {
  const { myCustomers: customers, incidents, createIncidents, toast } = useStore();
  const [customerId, setCustomerId] = useState(customers[0].id);
  const customer = customers.find((c) => c.id === customerId) as Customer;
  const [departmentId, setDepartmentId] = useState(customer.departments[0].id);
  const [securonixNo, setSecuronixNo] = useState('');
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<Severity>('high');
  const [detected, setDetected] = useState(() => localInput(Date.now()));
  const [source, setSource] = useState('Securonix');
  const [srcIp, setSrcIp] = useState('');
  const [hostname, setHostname] = useState('');
  /* Errors show once the person leaves the field or tries to create, not while they type. */
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [tried, setTried] = useState(false);

  const noName = fieldLabel(customer, 'securonix_no', 'Securonix No');
  /* A customer's own name for the field is shown, with what it is beside it. */
  const noLabel = noName === 'Securonix No' ? noName : `${noName} (Securonix No)`;
  const noProblem = securonixNoProblem(securonixNo);
  const { open: dupe, closed: closedDupe } = noProblem ? { open: null, closed: null } : sameNumber(incidents, customerId, securonixNo);
  const detectedAt = detected ? new Date(detected).getTime() : NaN;
  const titleProblem = title.trim() ? null : 'Title is required.';
  const whenProblem = Number.isNaN(detectedAt) ? 'Detected at is required.' : detectedAt > Date.now() + 60_000 ? 'Detected at is in the future.' : null;
  const show = (key: string) => tried || touched[key];
  const ready = !noProblem && !dupe && !titleProblem && !whenProblem;
  const blur = (key: string) => () => setTouched((t) => ({ ...t, [key]: true }));

  const dirty = Boolean(securonixNo.trim() || title.trim() || srcIp.trim() || hostname.trim());

  const submit = () => {
    setTried(true);
    if (!ready) return;
    const no = securonixNo.trim();
    const [id] = createIncidents([
      {
        draft: { customerId, departmentId, securonixNo: no, title: title.trim(), severity, detectedAt, logSource: source, srcIp: srcIp.trim(), hostname: hostname.trim() },
        how: `Added incident by hand with Securonix No ${no}`,
      },
    ]);
    if (!id) return;
    toast(`Added ${id}. Fetching its data from Securonix.`);
    onClose();
    if (onCreated) onCreated(id);
    else navigate(`/case/${id}`);
  };

  const footer = { label: 'Create incident', disabled: tried && !ready, run: submit, note: `Gets number ${formatCaseNo(customer.numbering)}` };

  const err = (text: string | null) => text && <span className="text-bad">{text}</span>;

  const body = (
    <FieldGroup>
      <div className={PAIR}>
        <Field label="Customer">
          <NativeSelect
            wrapperClassName="w-full"
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setDepartmentId((customers.find((c) => c.id === e.target.value) as Customer).departments[0].id);
            }}
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Department">
          <NativeSelect wrapperClassName="w-full" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            {customer.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field
        label={noLabel}
        hint={
          show('no') && noProblem ? (
            err(noProblem)
          ) : dupe ? (
            <span className="text-bad">
              {dupe.id} at {customer.code} already has this number and is still open.{' '}
              <a
                className="font-medium text-brand underline-offset-4 hover:underline"
                href={`#/work/${dupe.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onClose();
                  navigate(`/work/${dupe.id}`);
                }}
              >
                Open {dupe.id}
              </a>
            </span>
          ) : closedDupe ? (
            `${closedDupe.id} had this number and is closed. A new incident will be added.`
          ) : (
            'The incident number in Securonix. Digits only; leading zeros are kept.'
          )
        }
      >
        <Input
          className="font-mono"
          inputMode="numeric"
          autoComplete="off"
          maxLength={SECURONIX_NO_MAX}
          placeholder="e.g. 00418820"
          value={securonixNo}
          aria-invalid={(show('no') && !!noProblem) || !!dupe}
          onChange={(e) => setSecuronixNo(e.target.value.replace(/\s/g, ''))}
          onBlur={blur('no')}
          autoFocus
        />
      </Field>
      <Field label="Title" hint={show('title') ? err(titleProblem) : undefined}>
        <Input value={title} aria-invalid={show('title') && !!titleProblem} onChange={(e) => setTitle(e.target.value)} onBlur={blur('title')} />
      </Field>
      <div className={PAIR}>
        <Field label="Severity">
          <NativeSelect wrapperClassName="w-full" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            {SEVERITY_ORDER.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Detected at" hint={show('when') ? err(whenProblem) : undefined}>
          <Input type="datetime-local" className="font-mono" value={detected} aria-invalid={show('when') && !!whenProblem} onChange={(e) => setDetected(e.target.value)} onBlur={blur('when')} />
        </Field>
      </div>
      <Field label="Log source">
        <NativeSelect wrapperClassName="w-full" value={source} onChange={(e) => setSource(e.target.value)}>
          {LOG_SOURCES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </NativeSelect>
      </Field>
      <div className={PAIR}>
        <Field label="Source IP">
          <Input className="font-mono" value={srcIp} onChange={(e) => setSrcIp(e.target.value)} />
        </Field>
        <Field label="Hostname">
          <Input className="font-mono" value={hostname} onChange={(e) => setHostname(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Fields left empty are filled from Securonix right after the incident is created. {DEMO_NUMBERS_NOTE}</p>
    </FieldGroup>
  );
  return { body, footer, dirty };
}

function useImportForm(onClose: () => void): FormParts {
  const { myCustomers: customers, incidents, createIncidents, toast, flash } = useStore();
  const [fileName, setFileName] = useState<string | null>(null);
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setCheck(null);
    setProblem(null);
    setReading(true);
    try {
      setCheck(checkImport(await readSheet(file), customers, incidents));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'This file could not be read.');
    } finally {
      setReading(false);
    }
  };

  const good = check?.rows.filter((r) => r.draft) ?? [];
  const bad = check?.rows.filter((r) => !r.draft) ?? [];
  const reasons = Object.entries(bad.reduce<Record<string, number>>((all, r) => ({ ...all, [skipReason(r)]: (all[skipReason(r)] ?? 0) + 1 }), {}));
  const skippedText = reasons.map(([why, n]) => `${n} ${why}`).join(', ');

  const run = () => {
    if (!good.length || !fileName) return;
    const ids = createIncidents(good.map((r) => ({ draft: r.draft as NonNullable<ImportRow['draft']>, how: `Imported from ${fileName}, row ${r.line}, Securonix No ${r.draft?.securonixNo}` })));
    if (!ids.length) return;
    toast(`Imported ${plural(ids.length, 'incident')}${bad.length ? `. Skipped ${bad.length}: ${skippedText}` : ''}. Fetching their data from Securonix.`);
    flash(ids[0]);
    onClose();
  };

  const footer = {
    label: good.length ? `Import ${plural(good.length, 'incident')}` : 'Import',
    disabled: !good.length,
    run,
    note: check && bad.length ? `${plural(bad.length, 'row')} will be skipped` : undefined,
  };

  const body = (
    <FieldGroup>
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-[13px] leading-5">
        <p>
          <span className="font-medium">Required columns:</span> {IMPORT_COLUMNS.filter((c) => c.required).map((c) => c.header).join(', ')}.
        </p>
        <p className="text-ink-2">
          Optional: {IMPORT_COLUMNS.filter((c) => !c.required).map((c) => c.header).join(', ')}. Customer code is the short code, e.g. SNK. An empty Department means the customer's first one. Up to {MAX_IMPORT_ROWS} rows per file.
        </p>
        <p className="text-ink-2">Keep Securonix No as text so leading zeros survive. Every row needs one.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="sm" asChild>
            <a href={SAMPLE_XLSX} download="im2-incident-import-sample.xlsx">
              <Download {...ICON_SM} className="text-muted-foreground" />
              Download sample (.xlsx)
            </a>
          </Button>
          <Button variant="outline" size="sm" onClick={downloadSampleCsv}>
            <Download {...ICON_SM} className="text-muted-foreground" />
            Download sample (.csv)
          </Button>
        </div>
      </div>

      {/* The file input stays focusable (sr-only, not hidden), so the drop area works from the keyboard. */}
      <label
        className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line-2 bg-card px-4 py-3 text-center text-[13px] text-ink-2 transition-colors duration-200 hover:bg-surface-2 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files[0]);
        }}
      >
        <span className="inline-flex items-center gap-2">
          <FileUp {...ICON} className="text-muted-foreground" />
          <span className={cn(fileName && 'font-medium text-foreground')}>{fileName ?? 'Choose or drop a .xlsx or .csv file'}</span>
        </span>
        {fileName && <span className="text-xs text-muted-foreground">{reading ? 'Reading the file' : 'Choose another file'}</span>}
        <input
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>

      {problem && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Couldn't read {fileName}</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {check && check.missing.length > 0 && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Missing {plural(check.missing.length, 'column')}</AlertTitle>
          <AlertDescription>
            Add {check.missing.join(', ')} to the first row of the file and choose it again. The sample files show the expected headers.
          </AlertDescription>
        </Alert>
      )}
      {check && !check.missing.length && check.rows.length === 0 && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertDescription>The file has headers but no rows to import.</AlertDescription>
        </Alert>
      )}
      {check && check.rows.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] leading-5" role="status">
            <span className="font-mono">{good.length}</span> of <span className="font-mono">{check.rows.length}</span> rows can be imported.
            {bad.length > 0 && <span className="text-ink-2"> Skipped: {skippedText}.</span>}
            {check.over > 0 && <span className="text-warn"> {plural(check.over, 'row')} past row {MAX_IMPORT_ROWS + 1} not read.</span>}
          </p>
          <Table containerClassName="max-h-[min(50vh,420px)] rounded-lg border bg-card">
            <TableHeader>
              <TableRow>
                <TableHead>Row</TableHead>
                <TableHead>Securonix No</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {check.rows.map((r) => (
                <TableRow key={r.line} className={cn(!r.draft && 'bg-bad-wash/40')}>
                  <TableCell className="py-2 align-top font-mono text-muted-foreground">{r.line}</TableCell>
                  <TableCell className={cn('py-2 align-top font-mono', !r.cells.securonixNo && 'text-muted-foreground')}>{r.cells.securonixNo || 'Empty'}</TableCell>
                  <TableCell className="py-2 align-top font-mono">{r.cells.customer || '–'}</TableCell>
                  <TableCell className="max-w-56 min-w-40 py-2 align-top whitespace-normal">{r.cells.title || '–'}</TableCell>
                  <TableCell className="py-2 align-top">{r.cells.severity || '–'}</TableCell>
                  <TableCell className="min-w-52 py-2 align-top whitespace-normal">
                    {r.draft ? <span className="text-ok">Ready to import</span> : r.errors.map((e) => <span key={e} className="block text-bad">{e}</span>)}
                    {r.warnings.map((w) => (
                      <span key={w} className="block text-warn">
                        {w}
                      </span>
                    ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </FieldGroup>
  );
  return { body, footer, dirty: fileName !== null };
}
