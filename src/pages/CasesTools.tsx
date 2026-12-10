import { useState } from 'react';
import { CalendarRange, Download } from 'lucide-react';
import { downloadCsv, plural, SEVERITY_LABEL, STATUS_LABEL } from '../lib';
import { useStore } from '../store';
import { ICON, ICON_SM, Modal, ON, Popover, Segmented } from '../ui';
import { CASE_FIELDS, caseValue, sharedLabel } from '../caseView';
import { downloadBlob, xlsxBlob } from '../xlsx';
import type { Customer, Incident } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/* Times on the Incidents list are shown, filtered and exported in ICT (UTC+7), whatever the browser's own zone is. */
const ICT_MS = 7 * 3_600_000;
const MIN = 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const ict = (ts: number) => new Date(ts + ICT_MS);

export const ictDate = (ts: number) => {
  const d = ict(ts);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
export const ictTime = (ts: number, seconds = false) => {
  const d = ict(ts);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? `:${pad(d.getUTCSeconds())}` : ''}`;
};
export const ictDateTime = (ts: number) => `${ictDate(ts)} ${ictTime(ts)}`;
/* The value a datetime-local input takes, read as ICT. */
const toInput = (ts: number) => {
  const d = ict(ts);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
const fromInput = (value: string) => {
  const ms = Date.parse(`${value}:00Z`);
  return Number.isNaN(ms) ? null : ms - ICT_MS;
};
/* For file names and the spreadsheet: sortable, no spaces. */
const stamp = (ts: number) => {
  const d = ict(ts);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
};
const cellTime = (ts: number | null) => {
  if (ts === null) return '';
  const d = ict(ts);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${ictTime(ts, true)}`;
};

export type Preset = '24h' | '7d' | '30d' | 'custom';
/* custom keeps the two typed ends; a preset rolls with the clock. */
export interface DateRange {
  preset: Preset;
  from: string;
  to: string;
}
export interface Span {
  start: number;
  end: number;
}

const PRESETS: { id: Exclude<Preset, 'custom'>; label: string; ms: number }[] = [
  { id: '24h', label: 'Last 24 h', ms: 24 * 3_600_000 },
  { id: '7d', label: 'Last 7 days', ms: 7 * 86_400_000 },
  { id: '30d', label: 'Last 30 days', ms: 30 * 86_400_000 },
];

/* Both ends count, to the minute: an incident shown at 14:22 is inside a range that ends at 14:22. */
export function spanOf(range: DateRange, now: number): Span | null {
  const preset = PRESETS.find((p) => p.id === range.preset);
  if (preset) {
    const end = Math.floor(now / MIN) * MIN;
    return { start: end - preset.ms, end: end + MIN - 1 };
  }
  const start = fromInput(range.from);
  const end = fromInput(range.to);
  if (start === null || end === null || end < start) return null;
  return { start, end: end + MIN - 1 };
}

export const within = (ts: number, span: Span | null) => !span || (ts >= span.start && ts <= span.end);

export const spanText = (span: Span) => `${ictDateTime(span.start)} – ${ictDateTime(span.end)} ICT`;
export const rangeName = (range: DateRange) => PRESETS.find((p) => p.id === range.preset)?.label ?? 'Custom range';

/* Date over time, in ICT. The exact second is in the tooltip. */
export function DetectedCell({ ts }: { ts: number }) {
  return (
    <span className="flex flex-col font-mono text-xs leading-[18px]" title={`Detected ${ictDate(ts)} ${ictTime(ts, true)} ICT (UTC+7)`}>
      <span className="text-foreground">{ictDate(ts)}</span>
      <span className="text-muted-foreground">{ictTime(ts)}</span>
    </span>
  );
}

export function RangeButton({ range, onChange, now }: { range: DateRange | null; onChange: (r: DateRange | null) => void; now: number }) {
  return (
    <Popover
      align="right"
      width={340}
      trigger={
        <Button variant="outline" className={cn(range && ON)} aria-label={range ? `Detected: ${rangeName(range)}` : 'Filter by detected time'}>
          <CalendarRange {...ICON_SM} className="text-muted-foreground" />
          <span className="max-[1100px]:sr-only max-md:not-sr-only">{range ? rangeName(range) : 'Any time'}</span>
        </Button>
      }
    >
      {(close) => <RangeForm range={range} now={now} onApply={(r) => { onChange(r); close(); }} />}
    </Popover>
  );
}

function RangeForm({ range, now, onApply }: { range: DateRange | null; now: number; onApply: (r: DateRange | null) => void }) {
  const current = range ? spanOf(range, now) : null;
  const [from, setFrom] = useState(current ? toInput(current.start) : toInput(now - 7 * 86_400_000));
  const [to, setTo] = useState(current ? toInput(current.end) : toInput(now));
  const start = fromInput(from);
  const end = fromInput(to);
  const error = start === null || end === null ? 'Enter both a start and an end.' : end < start ? 'End is before start. Pick an end on or after the start.' : null;
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm leading-5 font-medium">Detected time</span>
        <span className="text-xs leading-[18px] text-muted-foreground">When the SIEM detected the incident, in ICT (UTC+7). Both ends are included, to the minute.</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Quick ranges">
        {PRESETS.map((p) => (
          <Button key={p.id} variant="outline" size="sm" className={cn('px-2 pointer-coarse:min-h-11', range?.preset === p.id && ON)} onClick={() => onApply({ preset: p.id, from: '', to: '' })}>
            {p.label}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
        <label htmlFor="range-from" className="text-[13px] text-ink-2">
          From
        </label>
        <Input id="range-from" type="datetime-local" className="font-mono pointer-coarse:min-h-11" value={from} onChange={(e) => setFrom(e.target.value)} />
        <label htmlFor="range-to" className="text-[13px] text-ink-2">
          To
        </label>
        <Input id="range-to" type="datetime-local" className="font-mono pointer-coarse:min-h-11" value={to} aria-invalid={!!error && end !== null && start !== null} aria-describedby="range-error" onChange={(e) => setTo(e.target.value)} />
      </div>
      {error && (
        <p id="range-error" className="text-xs leading-[18px] text-bad" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={!!error} className="pointer-coarse:min-h-11" onClick={() => onApply({ preset: 'custom', from, to })}>
          Apply range
        </Button>
        {range && (
          <Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => onApply(null)}>
            Any time
          </Button>
        )}
      </div>
    </div>
  );
}

/* ---------- Export: the filtered list, every row, for the same range ---------- */

type Format = 'csv' | 'xlsx';
type Cols = 'list' | 'all';

const LIST_COLUMNS = ['Incident ID', 'Securonix No', 'Customer code', 'Customer', 'Department', 'Title', 'Severity', 'Status', 'Owner', 'Log source', 'Detected (ICT)', 'Emailed (ICT)', 'Closed (ICT)'];

function table(list: Incident[], customerOf: (id: string) => Customer, cols: Cols) {
  const customers = [...new Map(list.map((i) => [i.customerId, customerOf(i.customerId)])).values()];
  const extra = cols === 'all' ? CASE_FIELDS.filter((f) => f.key !== 'securonix_no') : [];
  const headers = [...LIST_COLUMNS.map((h) => (h === 'Securonix No' ? sharedLabel(customers, 'securonix_no') : h)), ...extra.map((f) => sharedLabel(customers, f.key)), ...(cols === 'all' ? ['Reopened'] : [])];
  const rows = list.map((inc) => {
    const c = customerOf(inc.customerId);
    return [
      inc.id,
      inc.securonixNo ?? '',
      c.code,
      c.name,
      c.departments.find((d) => d.id === inc.departmentId)?.name ?? '',
      inc.title,
      SEVERITY_LABEL[inc.severity],
      STATUS_LABEL[inc.status],
      inc.assignee ?? '',
      inc.logSource,
      cellTime(inc.detectedAt),
      cellTime(inc.sentAt),
      cellTime(inc.closedAt),
      ...extra.map((f) => caseValue(inc, f.key) ?? ''),
      ...(cols === 'all' ? [String(inc.reopened)] : []),
    ];
  });
  return { headers, rows };
}

export function ExportModal({
  list,
  range,
  now,
  selected,
  filters,
  onClose,
}: {
  list: Incident[];
  range: DateRange | null;
  now: number;
  /* Exporting ticked rows rather than the whole filtered list. */
  selected: boolean;
  /* The other filters in force, in words, so the file can be checked against the screen. */
  filters: string[];
  onClose: () => void;
}) {
  const { customerOf, toast } = useStore();
  const [format, setFormat] = useState<Format>('csv');
  const [cols, setCols] = useState<Cols>('list');
  /* The range is fixed when the dialog opens, so a rolling preset cannot move while someone reads it. */
  const [span] = useState(() => (range ? spanOf(range, now) : null));
  const name = `im2-incidents${selected ? `_selected-${list.length}` : ''}_${span ? `${stamp(span.start)}_to_${stamp(span.end)}_ICT` : 'all-time'}.${format}`;
  const { headers } = table(list.slice(0, 1), customerOf, cols);

  const run = () => {
    const t = table(list, customerOf, cols);
    if (format === 'csv') downloadCsv(name, t.rows.map((r) => Object.fromEntries(t.headers.map((h, i) => [h, r[i]]))));
    else downloadBlob(name, xlsxBlob(t.headers, t.rows, 'Incidents'));
    toast(`Exported ${plural(list.length, 'incident')} to ${name}`);
    onClose();
  };

  return (
    <Modal
      title={selected ? 'Export selected incidents' : 'Export incidents'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!list.length} onClick={run}>
            <Download {...ICON} />
            Export {plural(list.length, 'incident')}
          </Button>
        </>
      }
    >
      <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg border bg-surface-2 px-4 py-3 text-[13px] leading-5 max-md:grid-cols-1 max-md:gap-y-0.5 [&_dd]:max-md:mb-2">
        <dt className="text-ink-2">Incidents</dt>
        <dd>
          <span className="font-mono">{list.length}</span> {selected ? '· ticked in the list' : '· every row the list matches, not only those on screen'}
        </dd>
        <dt className="text-ink-2">Detected</dt>
        <dd>
          {span ? (
            <>
              <span className="font-mono">{spanText(span)}</span>
              <span className="block text-xs text-muted-foreground">{range && rangeName(range)} · both ends included</span>
            </>
          ) : (
            'Any time'
          )}
        </dd>
        <dt className="text-ink-2">Other filters</dt>
        <dd>{filters.length ? filters.join(' · ') : 'None'}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] leading-5 text-ink-2">Format</span>
          <Segmented label="Format" value={format} onChange={setFormat} options={[{ id: 'csv', label: 'CSV' }, { id: 'xlsx', label: 'Excel (.xlsx)' }]} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] leading-5 text-ink-2">Columns</span>
          <Segmented label="Columns" value={cols} onChange={setCols} options={[{ id: 'list', label: `List columns (${LIST_COLUMNS.length})` }, { id: 'all', label: 'All fields' }]} />
        </div>
      </div>
      <p className="text-xs leading-[18px] text-muted-foreground">
        {plural(headers.length, 'column')}: {headers.join(', ')}. Times are ICT (UTC+7). The Excel file keeps ids as text, so leading zeros stay.
      </p>
      <p className="text-[13px] leading-5">
        File name <span className="font-mono break-all">{name}</span>
      </p>
    </Modal>
  );
}
