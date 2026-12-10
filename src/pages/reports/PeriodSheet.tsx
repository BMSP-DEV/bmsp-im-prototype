import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { plural, useNow } from '../../lib';
import {
  fmtIct,
  ictDayStart,
  ictIso,
  pickDay,
  pickMonth,
  pickQuarter,
  pickYear,
  planEmails,
  pullCsv,
  pullRange,
  RANGE_FIELD_TEXT,
  RANGE_KIND_LABEL,
  rangeBounds,
  rangeDays,
  rangeLabel,
  rangeText,
  REPORT_FORMAT_LABEL,
  REPORT_LANGUAGE_LABEL,
  normalizeSections,
  sectionAllowed,
  type ReportPull,
} from '../../reports';
import { useStore } from '../../store';
import { Field, ICON_SM, ON, Segmented, Sheet } from '../../ui';
import type { ReportFormat, ReportPeriodPick, ReportRangeKind } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { NOTE } from '../parts';

/* A report for a period someone picks (IM-29, IM-30, IM-31): a calendar day, month, quarter or year, or any run of
   days. It reuses a plan's sections, language and recipients, shows the exact window and what the data pull found
   before anything is made, and lands as an edition on the desk like every other. Nothing is sent from here. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const KINDS: ReportRangeKind[] = ['day', 'month', 'quarter', 'year', 'custom'];
const YEARS_BACK = 5;
const pad = (n: number) => String(n).padStart(2, '0');
const parts = (iso: string) => iso.split('-').map(Number) as [number, number, number];

export function PeriodSheet({ planId, onClose, onMade }: { planId: string | null; onClose: () => void; onMade: (issueId: string) => void }) {
  const store = useStore();
  const { reportPlans, reportCtx, customerOf, toast } = store;
  const now = useNow(60_000);
  const today = ictIso(now);
  const [ty, tm] = parts(today);

  const plans = useMemo(
    () => [...reportPlans].sort((a, z) => customerOf(a.customerId).name.localeCompare(customerOf(z.customerId).name, 'th') || a.name.localeCompare(z.name, 'th')),
    [reportPlans, customerOf],
  );
  const [pid, setPid] = useState(planId && plans.some((p) => p.id === planId) ? planId : (plans[0]?.id ?? ''));
  const plan = plans.find((p) => p.id === pid);
  const customer = plan ? customerOf(plan.customerId) : null;

  /* Defaults to the last whole month: the period most often asked for again. */
  const lastMonth = tm === 1 ? pickMonth(ty - 1, 11) : pickMonth(ty, tm - 2);
  const [kind, setKind] = useState<ReportRangeKind>('month');
  const [pick, setPick] = useState<ReportPeriodPick>(lastMonth);
  const [from, setFrom] = useState(lastMonth.from);
  const [to, setTo] = useState(lastMonth.to);
  const [format, setFormat] = useState<ReportFormat>(plan?.format ?? 'pdf');

  const custom = kind === 'custom';
  const endBeforeStart = custom && Boolean(from && to) && to < from;
  const missing = custom && (!from || !to);
  const startsLater = !missing && !endBeforeStart && (custom ? from : pick.from) > today;
  const chosen: ReportPeriodPick | null = missing || endBeforeStart ? null : custom ? { kind: 'custom', from, to } : pick;
  const bounds = chosen ? rangeBounds(chosen) : null;

  const pull = useMemo<ReportPull | null>(
    () => (plan && bounds && !startsLater ? pullRange(plan.customerId, bounds.start, bounds.end, reportCtx, now) : null),
    // The window is fully described by its two ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan?.customerId, bounds?.start, bounds?.end, reportCtx, now, startsLater],
  );

  const changeKind = (k: ReportRangeKind) => {
    setKind(k);
    if (k === 'day') setPick(pickDay(pick.kind === 'day' ? pick.from : ictIso(ictDayStart(today) - 86_400_000)));
    if (k === 'month') setPick(lastMonth);
    if (k === 'quarter') setPick(tm <= 3 ? pickQuarter(ty - 1, 3) : pickQuarter(ty, Math.floor((tm - 1) / 3) - 1));
    if (k === 'year') setPick(pickYear(ty - 1));
    if (k === 'custom') {
      setFrom(pick.from);
      setTo(pick.to > today ? today : pick.to);
    }
  };

  const printing = plan ? normalizeSections(plan.sections).filter((s) => s.on && sectionAllowed(s.id, chosen && chosen.from === chosen.to ? 'daily' : 'monthly', format)) : [];
  const emails = plan && customer ? planEmails(plan, customer) : [];

  const make = () => {
    if (!plan || !chosen) return;
    const r = store.makePeriodReport(plan.id, chosen, format);
    toast(r.text, r.undo);
    if (r.ok && r.id) {
      onMade(r.id);
      onClose();
    }
  };

  const download = () => {
    if (!pull || !bounds || !customer || !chosen) return;
    const blob = new Blob([pullCsv(pull, customer, bounds.start, bounds.end)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data-pull-${customer.code}-${chosen.from}_${chosen.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Downloaded the data pull: ${plural(pull.incidents.length, 'incident')}.`);
  };

  return (
    <Sheet
      title="Report for a period"
      width={600}
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <p className={cn(NOTE, 'min-w-0 flex-[1_1_200px]')}>Opens as an edition on the desk. Nothing is sent until you send it.</p>
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button className="pointer-coarse:min-h-11" disabled={!plan || !chosen || startsLater} onClick={make}>
              Make report
            </Button>
          </span>
        </div>
      }
    >
      <Field
        label="Report plan"
        hint={plan ? `Uses this plan's sections, ${REPORT_LANGUAGE_LABEL[plan.language]} language and ${plural(emails.length, 'recipient address', 'recipient addresses')}. The plan does not change.` : 'No report plans for the customers in view.'}
      >
        <NativeSelect
          value={pid}
          className="w-full"
          wrapperClassName="w-full"
          onChange={(ev) => {
            setPid(ev.target.value);
            const next = plans.find((p) => p.id === ev.target.value);
            if (next) setFormat(next.format);
          }}
        >
          {plans.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {customerOf(p.customerId).name} · {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      <Field label="Period">
        <div className="-mx-1 overflow-x-auto px-1">
          <Segmented label="Period type" value={kind} onChange={changeKind} options={KINDS.map((id) => ({ id, label: id === 'custom' ? 'Custom' : RANGE_KIND_LABEL[id] }))} />
        </div>
      </Field>

      <div className="rounded-lg border p-3">
        {kind === 'day' && <DayPicker value={pick.from} today={today} onPick={(iso) => setPick(pickDay(iso))} />}
        {kind === 'month' && <MonthPicker value={pick} today={today} onPick={setPick} />}
        {kind === 'quarter' && <QuarterPicker value={pick} today={today} onPick={setPick} />}
        {kind === 'year' && <YearPicker value={pick} today={today} onPick={setPick} />}
        {custom && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-3 max-[420px]:grid-cols-1">
              <Field label="Start date">
                <Input type="date" value={from} max={today} className="font-mono pointer-coarse:min-h-11" onChange={(ev) => setFrom(ev.target.value)} />
              </Field>
              <Field label="End date">
                <Input type="date" value={to} aria-invalid={endBeforeStart} className="font-mono pointer-coarse:min-h-11" onChange={(ev) => setTo(ev.target.value)} />
              </Field>
            </div>
            {endBeforeStart ? (
              <p className="text-[13px] leading-5 text-bad" role="alert">
                The end date is before the start date. Pick an end date on or after {fmtIsoShort(from)}.
              </p>
            ) : missing ? (
              <p className="text-[13px] leading-5 text-warn">Enter both a start date and an end date.</p>
            ) : (
              <p className={NOTE}>Both days are included. A single day is allowed: use the same date twice.</p>
            )}
          </div>
        )}
        {kind === 'quarter' && <p className={cn(NOTE, 'mt-2')}>Calendar quarters: Q1 is January to March. Fiscal quarters are not used.</p>}
      </div>

      <section className="flex flex-col gap-1.5" aria-label="Resolved range">
        <h3 className="text-[13px] leading-5 text-ink-2">Range</h3>
        {chosen && bounds ? (
          <>
            <p className="text-[15px] leading-6 font-medium">
              {rangeLabel(chosen)}
              <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{plural(rangeDays(chosen), 'day')}</span>
            </p>
            <p className="font-mono text-[13px] leading-5 [overflow-wrap:anywhere]">{rangeText(bounds.start, bounds.end)}</p>
            <p className={NOTE}>{RANGE_FIELD_TEXT}</p>
            {startsLater ? (
              <p className="text-[13px] leading-5 text-warn">This period has not started yet, so there is no data to report.</p>
            ) : (
              bounds.end > now && <p className="text-[13px] leading-5 text-warn">This period has not ended. The report covers data up to {fmtIct(now)} ICT.</p>
            )}
          </>
        ) : (
          <p className={NOTE}>Pick a valid period to see the exact range.</p>
        )}
      </section>

      {pull && bounds && <Pull pull={pull} onDownload={download} />}

      <Field
        label="File format"
        hint={plan ? `Prints ${plural(printing.length, 'section')} of the plan. The plan's own format is ${REPORT_FORMAT_LABEL[plan.format]}.` : undefined}
      >
        <Segmented label="File format" value={format} onChange={setFormat} options={(['pdf', 'docx', 'xlsx'] as const).map((id) => ({ id, label: REPORT_FORMAT_LABEL[id] }))} />
      </Field>
    </Sheet>
  );
}

const fmtIsoShort = (iso: string) => {
  const [y, m, d] = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/* What the range pulls in, with the nearest records just outside it, so the edges can be checked by eye. */
function Pull({ pull, onDownload }: { pull: ReportPull; onDownload: () => void }) {
  const first = pull.incidents[0];
  const last = pull.incidents.at(-1);
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-surface-2/40 p-3" aria-label="Data pull">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="text-[13px] leading-5 font-medium">Data pull</h3>
        <span className="text-[13px] leading-5">
          <b className="font-mono font-medium">{pull.incidents.length.toLocaleString('en-US')}</b> {pull.incidents.length === 1 ? 'incident' : 'incidents'}
        </span>
        <span className="text-[13px] leading-5">
          <b className="font-mono font-medium">{pull.alerts.toLocaleString('en-US')}</b> {pull.alerts === 1 ? 'alert' : 'alerts'}
        </span>
        <Button variant="link" size="inline" className="ml-auto text-xs pointer-coarse:min-h-11" onClick={onDownload}>
          <Download {...ICON_SM} />
          Download CSV
        </Button>
      </div>
      <dl className="flex flex-col gap-1">
        <Edge label="First in range" row={first} />
        <Edge label="Last in range" row={last} />
        <Edge label="Just before" row={pull.before} out />
        <Edge label="Just after" row={pull.after} out />
      </dl>
      <p className={NOTE}>The document is built from exactly this pull. Its cover shows the same counts.</p>
    </section>
  );
}

function Edge({ label, row, out }: { label: string; row: ReportPull['before'] | undefined; out?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 text-[13px] leading-5">
      <dt className="w-[100px] flex-none text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1">
        {row ? (
          <span className={cn('flex flex-wrap items-baseline gap-x-2', out && 'text-ink-2')}>
            <span className="font-mono">{fmtIct(row.detectedAt)}</span>
            <span className="font-mono text-xs text-muted-foreground">{row.id}</span>
            {out && <span className="text-xs text-muted-foreground">Not included</span>}
          </span>
        ) : (
          <span className="text-muted-foreground">{out ? 'None within a day' : 'None'}</span>
        )}
      </dd>
    </div>
  );
}

/* ---------- Pickers ---------- */

function Stepper({ label, onPrev, onNext, prevOff, nextOff }: { label: string; onPrev: () => void; onNext: () => void; prevOff?: boolean; nextOff?: boolean }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Previous" disabled={prevOff} onClick={onPrev}>
        <ChevronLeft />
      </Button>
      <span className="flex-1 text-center text-sm leading-5 font-medium" aria-live="polite">
        {label}
      </span>
      <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Next" disabled={nextOff} onClick={onNext}>
        <ChevronRight />
      </Button>
    </div>
  );
}

const cell = (on: boolean) => cn('h-9 font-normal pointer-coarse:min-h-11', on && ON);

function DayPicker({ value, today, onPick }: { value: string; today: string; onPick: (iso: string) => void }) {
  const [vy, vm] = parts(value);
  const [ty, tm] = parts(today);
  const [view, setView] = useState({ y: vy, m: vm - 1 });
  const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const lead = (first + 6) % 7;
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const step = (by: number) => setView(({ y, m }) => ({ y: m + by < 0 ? y - 1 : m + by > 11 ? y + 1 : y, m: (m + by + 12) % 12 }));
  return (
    <div>
      <Stepper label={`${MONTHS_LONG[view.m]} ${view.y}`} onPrev={() => step(-1)} onNext={() => step(1)} prevOff={view.y < ty - YEARS_BACK} nextOff={view.y === ty && view.m === tm - 1} />
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`${MONTHS_LONG[view.m]} ${view.y}`}>
        {WEEK.map((w) => (
          <span key={w} className="text-center text-[11px] leading-5 text-muted-foreground" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`x${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const iso = `${view.y}-${pad(view.m + 1)}-${pad(i + 1)}`;
          return (
            <Button
              key={iso}
              variant="ghost"
              size="sm"
              className={cn(cell(iso === value), 'px-0 font-mono', iso === today && iso !== value && 'underline underline-offset-4')}
              disabled={iso > today}
              aria-pressed={iso === value}
              aria-label={fmtIsoShort(iso)}
              onClick={() => onPick(iso)}
            >
              {i + 1}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function MonthPicker({ value, today, onPick }: { value: ReportPeriodPick; today: string; onPick: (p: ReportPeriodPick) => void }) {
  const [ty, tm] = parts(today);
  const [y, setY] = useState(parts(value.from)[0]);
  return (
    <div>
      <Stepper label={String(y)} onPrev={() => setY(y - 1)} onNext={() => setY(y + 1)} prevOff={y <= ty - YEARS_BACK} nextOff={y >= ty} />
      <div className="grid grid-cols-4 gap-1.5 max-[420px]:grid-cols-3">
        {MONTHS.map((label, m) => {
          const p = pickMonth(y, m);
          const on = p.from === value.from && value.kind === 'month';
          return (
            <Button key={label} variant="outline" size="sm" className={cell(on)} disabled={y > ty || (y === ty && m > tm - 1)} aria-pressed={on} onClick={() => onPick(p)}>
              {label}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function QuarterPicker({ value, today, onPick }: { value: ReportPeriodPick; today: string; onPick: (p: ReportPeriodPick) => void }) {
  const [ty, tm] = parts(today);
  const [y, setY] = useState(parts(value.from)[0]);
  return (
    <div>
      <Stepper label={String(y)} onPrev={() => setY(y - 1)} onNext={() => setY(y + 1)} prevOff={y <= ty - YEARS_BACK} nextOff={y >= ty} />
      <div className="grid grid-cols-4 gap-1.5 max-[420px]:grid-cols-2">
        {[0, 1, 2, 3].map((q) => {
          const p = pickQuarter(y, q);
          const on = p.from === value.from && value.kind === 'quarter';
          return (
            <Button key={q} variant="outline" className={cn(cell(on), 'h-auto flex-col gap-0 py-1.5')} disabled={y > ty || (y === ty && q * 3 > tm - 1)} aria-pressed={on} onClick={() => onPick(p)}>
              <span className="text-sm leading-5 font-medium">Q{q + 1}</span>
              <span className="text-[11px] leading-4 text-muted-foreground">
                {MONTHS[q * 3]} – {MONTHS[q * 3 + 2]}
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function YearPicker({ value, today, onPick }: { value: ReportPeriodPick; today: string; onPick: (p: ReportPeriodPick) => void }) {
  const [ty] = parts(today);
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {Array.from({ length: YEARS_BACK + 1 }, (_, i) => ty - YEARS_BACK + i).map((y) => {
        const p = pickYear(y);
        const on = p.from === value.from && value.kind === 'year';
        return (
          <Button key={y} variant="outline" size="sm" className={cn(cell(on), 'font-mono')} aria-pressed={on} onClick={() => onPick(p)}>
            {y}
          </Button>
        );
      })}
    </div>
  );
}
