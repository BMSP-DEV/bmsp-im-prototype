import { useMemo, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { fmtDate, fmtDayMonth, fmtTime, plural } from '../../lib';
import { dayStartOf, daySummary, epsHistory, lastFullDay } from '../../sources';
import { useStore } from '../../store';
import { EmptyState, ICON_SM, Pill, Segmented } from '../../ui';
import type { LogSource } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Heatmap } from './Heatmap';
import { dayLabel, epsCompare, fmtEps, fmtGb, heatRows, hourLabel, liveFrom, matchSource, num, shortNum, STATUS_TONE, watchedOn, type CustomerRow, type Win } from './model';

/* One customer's logging: the chosen day's numbers, 30 days of history, and a map of every source by hour. The map is
   also the source list, so one click goes from a red stretch to the detail and its actions underneath. */

export function CustomerLine({ r, on, onOpen }: { r: CustomerRow; on: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      id={`cust-${r.customer.id}`}
      onClick={onOpen}
      aria-current={on ? 'true' : undefined}
      className={cn('flex w-full flex-col gap-0.5 border-b px-4 py-2.5 text-left transition-colors hover:bg-surface-2 pointer-coarse:min-h-11', on && 'picked bg-picked text-foreground hover:bg-picked')}
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm leading-5 font-medium">{r.customer.name}</span>
        {r.waiting > 0 && <span className="flex-none font-mono text-xs font-medium text-warn">{r.waiting} waiting</span>}
      </span>
      <span className="flex items-center gap-2 text-xs leading-[18px]">
        {r.worst ? (
          <Pill tone={STATUS_TONE[r.worst]} className="font-normal text-ink-2">
            {r.health}
          </Pill>
        ) : (
          <span className="text-ink-2">{r.health}</span>
        )}
        <span className="ml-auto flex-none font-mono text-ink-2" title="Sources sending, of monitored sources">
          Sending {r.sending}/{r.watched}
        </span>
      </span>
      <span className="truncate text-xs leading-[18px] text-muted-foreground">
        EPS yesterday <span className="font-mono">{fmtEps(r.avgEps)}</span> · {epsCompare(r.avgEps, r.base)}
      </span>
    </button>
  );
}

export function Board({
  r,
  now,
  query,
  day,
  setDay,
  win,
  setWin,
  srcId,
  setSrcId,
  onAdd,
  detail,
}: {
  r: CustomerRow;
  now: number;
  query: string;
  day: number | null;
  setDay: (v: number | null) => void;
  win: Win;
  setWin: (v: Win) => void;
  srcId: string | null;
  setSrcId: (v: string | null) => void;
  /* Left out when the role can't add sources. */
  onAdd?: () => void;
  detail: (s: LogSource) => ReactNode;
}) {
  const { silenceH } = useStore();
  const today = dayStartOf(now);
  const dayStart = day !== null && day <= today ? day : lastFullDay(now);
  const unfinished = dayStart === today;

  const sum = useMemo(() => daySummary(r.sources, dayStart, now), [r.sources, dayStart, now]);
  const history = useMemo(() => epsHistory(r.sources, 30, now), [r.sources, now]);
  const todaySum = useMemo(() => daySummary(r.sources, today, now), [r.sources, today, now]);
  const base = history.reduce((a, b) => a + b.avgEps, 0) / Math.max(1, history.length);
  const held = watchedOn(r.sources, dayStart);
  const sent = held.filter((s) => (sum.bySource.find((b) => b.id === s.id)?.events ?? 0) > 0).length;

  const shownSources = r.sources.filter((s) => matchSource(s, query));
  const from = win === 'live' ? liveFrom(now) : dayStart;
  const map = useMemo(() => heatRows(shownSources, from, silenceH, now), [shownSources, from, silenceH, now]);
  const picked = r.sources.find((s) => s.id === srcId) ?? null;

  return (
    <div className="@container flex min-h-0 flex-1 flex-col overflow-y-auto max-md:overflow-visible">
      <header className="flex flex-none flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-4 py-2">
        <h2 className="text-base leading-6 font-medium">{r.customer.name}</h2>
        <span className="text-[13px] leading-5 text-ink-2">
          Sending <span className="font-mono">{r.sending}</span>/<span className="font-mono">{r.watched}</span> monitored sources
          {r.sources.length > r.watched && ` · ${r.sources.length - r.watched} not monitored`}
        </span>
        <span className="ml-auto flex items-center gap-3">
          {r.waiting > 0 && <span className="font-mono text-[13px] font-medium text-warn">{r.waiting} waiting on SOC</span>}
          {onAdd && (
            <Button variant="link" size="inline" className="text-[13px] pointer-coarse:min-h-11" onClick={onAdd}>
              Add source for this customer
            </Button>
          )}
        </span>
      </header>

      {/* Five numbers fold to three, then two, by the room the pane has rather than the window. */}
      <dl className="grid flex-none grid-cols-2 gap-px border-b bg-line @[420px]:grid-cols-3 @[860px]:grid-cols-5">
        <Kpi label="Average EPS" value={fmtEps(sum.avgEps)} note={unfinished ? `Up to ${fmtTime(now)}, not comparable yet` : epsCompare(sum.avgEps, base)} />
        <Kpi label="Peak EPS" value={fmtEps(sum.peakEps)} note={`At ${hourLabel(sum.peakAt)}`} />
        <Kpi label="Events" value={shortNum(sum.events)} note={num(sum.events)} />
        <Kpi label="Size" value={fmtGb(sum.gb)} unit="GB" note="Estimated from size per event" />
        <Kpi
          label="Sources sending"
          value={`${sent}/${held.length}`}
          note={unfinished ? 'Today is not over' : sent < held.length ? `${held.length - sent} did not send that day` : 'All monitored sources sent that day'}
          wide
        />
      </dl>

      <section className="flex flex-none flex-col gap-1.5 border-b px-4 py-2" aria-label="Daily average EPS, 30 days">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h3 className="text-[13px] leading-5 font-medium">
            {fmtDate(dayStart)}
            <span className="ml-2 font-normal text-ink-2">{dayLabel(dayStart, now)}</span>
          </h3>
          <span className="min-w-0 flex-[1_1_240px] truncate text-xs leading-[18px] text-muted-foreground">
            Securonix day runs 07:00 to 06:59 · dashed line is the 30-day average, <span className="font-mono">{fmtEps(base)}</span> EPS · click a bar to pick a day
          </span>
          {day !== null && dayStart !== lastFullDay(now) && (
            <Button variant="link" size="inline" className="ml-auto text-xs pointer-coarse:min-h-11" onClick={() => setDay(null)}>
              Back to latest full day
            </Button>
          )}
        </div>
        <DayBars history={history} today={todaySum} dayStart={dayStart} base={base} onPick={setDay} />
      </section>

      <div className="flex min-h-[184px] flex-1 flex-col gap-2 p-3 max-md:min-h-[340px] max-md:flex-none">
        <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-[13px] leading-5 font-medium">Hourly source map</h3>
          <span className="mr-auto min-w-0 flex-1 truncate text-xs leading-[18px] text-muted-foreground max-xl:hidden">
            {win === 'day' && !query ? (
              <>
                All rows total <span className="font-mono">{shortNum(map.reduce((a, b) => a + b.total, 0))}</span> events, the chosen day's total
              </>
            ) : (
              'One row per source, shaded against its busiest hour · hatched means never received'
            )}
          </span>
          <Segmented
            label="Map time range"
            className="ml-auto"
            value={win}
            onChange={setWin}
            options={[
              { id: 'live', label: 'Last 24 h' },
              { id: 'day', label: unfinished ? 'Today' : fmtDayMonth(dayStart) },
            ]}
          />
        </div>
        {map.length === 0 ? (
          <EmptyState title={query ? `No sources match “${query}”` : 'This customer has no sources yet'}>
            {!query && onAdd && (
              <Button variant="outline" size="sm" onClick={onAdd}>
                <Plus {...ICON_SM} />
                Add first source
              </Button>
            )}
          </EmptyState>
        ) : (
          <Heatmap rows={map} from={from} live={win === 'live'} now={now} selId={srcId} onPick={(s) => setSrcId(s.id === srcId ? null : s.id)} />
        )}
      </div>

      {picked && detail(picked)}
    </div>
  );
}

function Kpi({ label, value, unit, note, wide }: { label: string; value: string; unit?: string; note: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-col bg-card px-3 py-1.5', wide && 'col-span-2 @[860px]:col-span-1')}>
      <dt className="text-xs leading-[18px] text-ink-2">{label}</dt>
      <dd className="font-mono text-[23px] leading-8 font-light">
        {value}
        {unit && <small className="font-sans text-sm text-ink-2"> {unit}</small>}
      </dd>
      <span className="truncate text-xs leading-[18px] text-muted-foreground" title={typeof note === 'string' ? note : undefined}>
        {note}
      </span>
    </div>
  );
}

/* 30 whole days and today. Today is drawn hatched and labelled, so a half day never reads as a quiet day. */
function DayBars({
  history,
  today,
  dayStart,
  base,
  onPick,
}: {
  history: { dayStart: number; avgEps: number; events: number }[];
  today: { dayStart: number; avgEps: number; events: number };
  dayStart: number;
  base: number;
  onPick: (v: number) => void;
}) {
  const bars = [...history.map((h) => ({ ...h, partial: false })), { dayStart: today.dayStart, avgEps: today.avgEps, events: today.events, partial: true }];
  const max = Math.max(1, ...bars.map((b) => b.avgEps));
  return (
    <div className="relative flex h-12 items-end gap-[2px]" role="group" aria-label="Pick a day">
      {/* The 30-day average, so a chosen day reads against it without a second chart. */}
      <i className="pointer-events-none absolute inset-x-0 z-1 border-t border-dashed border-ink-3" style={{ bottom: `${Math.min(100, (base / max) * 100)}%` }} aria-hidden="true" />
      {bars.map((b) => {
        const on = b.dayStart === dayStart;
        return (
          <button
            key={b.dayStart}
            type="button"
            onClick={() => onPick(b.dayStart)}
            aria-current={on ? 'true' : undefined}
            title={`${fmtDate(b.dayStart)}${b.partial ? ' (not finished)' : ''} · average EPS ${fmtEps(b.avgEps)} · ${plural(b.events, 'event')}`}
            aria-label={`${fmtDate(b.dayStart)}${b.partial ? ', not finished' : ''}, average EPS ${fmtEps(b.avgEps)}`}
            className="group relative flex h-full min-w-0 flex-1 items-end rounded-[2px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-11"
          >
            <i
              className={cn(
                'block w-full rounded-t-[2px] transition-colors',
                b.partial
                  ? 'bg-[repeating-linear-gradient(135deg,var(--line-2)_0_1px,transparent_1px_4px)] outline outline-line-2'
                  : on
                    ? 'bg-foreground'
                    : 'bg-foreground/30 group-hover:bg-foreground/55',
              )}
              style={{ height: `${Math.max(6, (b.avgEps / max) * 100)}%` }}
            />
            {on && <i className="absolute inset-x-0 -bottom-1 h-0.5 bg-foreground" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
