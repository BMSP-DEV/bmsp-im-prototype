import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { fmtTime, plural } from '../../lib';
import { HOUR, SOURCE_STATUS_LABEL } from '../../sources';
import { useStore } from '../../store';
import type { LogSource } from '../../types';
import { cn } from '@/components/lib/utils';
import { heatRow, hourLabel, liveFrom, shortNum, type HeatRow, type Mark } from './model';

/* The page's wow piece, on the same navy as the SLA page's volume map: one row per source, 24 hourly cells.
   Each row is shaded against its own busiest hour, so a small source still shows its shape, and an empty hour says
   why it is empty: hatched before the first log ever arrived, red once the source stopped, amber for a hole it came
   back from. The rows are also the source list, so reading the map and opening a source are the same gesture. */

/* Label, total, 24 cells, status word. The axis row below the map uses the same track list, so the hour marks sit
   exactly under the cells. The total is wide enough for "127M" on one line. Below 600px of map, the total and the
   word give their room to the cells: the dot already says the status. */
const COLS = 'grid-cols-[minmax(110px,190px)_64px_minmax(0,1fr)_76px] @max-[600px]/hm:grid-cols-[124px_minmax(0,1fr)]';

const DOT: Record<string, string> = { silent: 'var(--bad)', never: 'var(--warn)', gaps: 'var(--warn)', ok: 'var(--summary-accent)', off: 'var(--summary-muted)' };

function hourText(row: HeatRow, c: number, from: number, now: number) {
  const start = from + c * HOUR;
  const running = start <= now && now < start + HOUR;
  const mark = row.marks[c];
  const what =
    mark === 'future'
      ? 'Hour not reached yet'
      : mark === 'unknown'
        ? 'Before the first log, so the count is unknown'
        : mark === 'stopped'
          ? 'No logs after it went offline'
          : mark === 'gap'
            ? 'No logs in this hour'
            : `${plural(row.hours[c], 'event')}${running ? ' (hour in progress)' : ''}`;
  return `${fmtTime(start)}–${running ? 'now' : fmtTime(start + HOUR)} · ${what}`;
}

const stepOf = (e: KeyboardEvent, at: number | undefined) => {
  const from = at ?? 23;
  const steps: Record<string, number> = { ArrowLeft: Math.max(0, from - 1), ArrowRight: Math.min(23, from + 1), Home: 0, End: 23 };
  return e.key in steps ? steps[e.key] : null;
};

export function Heatmap({ rows, from, live, now, selId, onPick }: { rows: HeatRow[]; from: number; live: boolean; now: number; selId: string | null; onPick: (s: LogSource) => void }) {
  const [cursor, setCursor] = useState<{ r: number; c: number } | null>(null);
  const at = cursor ? rows[cursor.r] : null;

  const readout = !at
    ? live
      ? 'Point at a cell to read one hour · click a row for details and actions'
      : /* The word on the right is live health, so on an old day say so rather than let it read as that day's. */
        'Securonix day starts 07:00 · point at a cell to read one hour · the word on the right is the current status, not that day\'s'
    : `${at.s.host} · ${hourText(at, cursor!.c, from, now)}`;

  /* The detail panel takes room from the map, so the row it belongs to is scrolled back into sight. */
  useEffect(() => {
    if (selId) document.getElementById(`hm-${selId}`)?.scrollIntoView({ block: 'nearest' });
  }, [selId]);

  const onKey = (e: KeyboardEvent, r: number) => {
    const c = stepOf(e, cursor?.r === r ? cursor.c : undefined);
    if (c === null) return;
    e.preventDefault();
    setCursor({ r, c });
  };

  return (
    /* As tall as its rows, and no taller than the room it is given: a short list leaves the page open rather than
       stretching a navy slab over it. */
    <div className="@container/hm flex max-h-full min-h-0 flex-col gap-2 rounded-lg px-4 py-3" style={{ background: 'var(--hero)' }}>
      <p className="min-h-[18px] flex-none font-mono text-xs leading-[18px]" style={{ color: 'var(--summary-muted)' }} aria-live="polite">
        {readout}
      </p>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]" onMouseLeave={() => setCursor(null)}>
        <ul className="flex flex-col gap-[3px]">
          {rows.map((row, r) => (
            <li key={row.s.id}>
              <button
                type="button"
                id={`hm-${row.s.id}`}
                onClick={() => onPick(row.s)}
                onKeyDown={(e) => onKey(e, r)}
                aria-current={selId === row.s.id ? 'true' : undefined}
                aria-label={`${row.s.host} · ${SOURCE_STATUS_LABEL[row.status]} · ${row.text} · sent in ${row.got} of ${row.of} hours · ${plural(row.total, 'event')} · use arrow keys to read one hour at a time`}
                className={cn(
                  COLS,
                  'grid w-full items-center gap-x-3 rounded-[4px] px-1.5 py-[3px] text-left outline-none focus-visible:ring-2',
                  'hover:bg-white/6 pointer-coarse:min-h-11',
                  selId === row.s.id && 'bg-white/10 ring-1',
                  !row.s.watch && 'opacity-45',
                )}
                style={{ '--tw-ring-color': 'var(--summary-accent)' } as CSSProperties}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <i className="size-2 flex-none rounded-full" style={{ background: DOT[row.status] }} aria-hidden="true" />
                  <span className="truncate font-mono text-xs" style={{ color: 'var(--summary-text)' }} title={`${row.s.host} · ${row.s.product}`}>
                    {row.s.host}
                  </span>
                </span>
                <span className="text-right font-mono text-xs whitespace-nowrap @max-[600px]/hm:hidden" style={{ color: 'var(--summary-muted)' }} title={plural(row.total, 'event')}>
                  {row.total ? shortNum(row.total) : '—'}
                </span>
                <Cells row={row} on={cursor?.r === r ? cursor.c : null} onPoint={(c) => setCursor({ r, c })} />
                <span className="truncate text-xs leading-[18px] @max-[600px]/hm:hidden" style={{ color: 'var(--summary-muted)' }}>
                  {SOURCE_STATUS_LABEL[row.status]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className={cn(COLS, 'grid flex-none items-center gap-x-3 px-1.5')} aria-hidden="true">
        <Legend />
        <Axis from={from} live={live} />
        <span className="@max-[600px]/hm:hidden" />
      </div>
    </div>
  );
}

/* One source's own row of the map, larger, for its detail: the same cells and colours, so the queue and the map read
   as one product. Always the last 24 hours, because that is what its health is judged on. */
export function SourceHours({ s, now }: { s: LogSource; now: number }) {
  const { silenceH } = useStore();
  const [cursor, setCursor] = useState<number | null>(null);
  const from = liveFrom(now);
  const row = heatRow(s, from, silenceH, now);
  const readout =
    cursor !== null
      ? hourText(row, cursor, from, now)
      : s.firstSeenAt === null
        ? 'No logs received yet · hatched cells mean unknown, not zero'
        : `Logs in ${row.got} of ${row.of} h${row.of < 24 ? ' since first received' : ''} · ${plural(row.total, 'event')} · point, tap or use arrow keys to read one hour`;
  const onKey = (e: KeyboardEvent) => {
    const c = stepOf(e, cursor ?? undefined);
    if (c === null) return;
    e.preventDefault();
    setCursor(c);
  };
  return (
    <div className="@container/hm flex flex-col gap-2 rounded-lg px-4 py-3" style={{ background: 'var(--hero)' }}>
      <p className="min-h-[18px] font-mono text-xs leading-[18px]" style={{ color: 'var(--summary-muted)' }} aria-live="polite">
        {readout}
      </p>
      <div
        role="group"
        tabIndex={0}
        aria-label={`Last 24 h of ${s.host}: logs in ${row.got} of ${row.of} hours. Use arrow keys to read one hour at a time.`}
        onKeyDown={onKey}
        onBlur={() => setCursor(null)}
        onMouseLeave={() => setCursor(null)}
        className={cn('-mx-1 rounded-[4px] p-1 outline-none focus-visible:ring-2', !s.watch && 'opacity-45')}
        style={{ '--tw-ring-color': 'var(--summary-accent)' } as CSSProperties}
      >
        <Cells row={row} on={cursor} onPoint={setCursor} tall />
      </div>
      <div className="flex items-center gap-3" aria-hidden="true">
        <Axis from={from} live />
      </div>
    </div>
  );
}

function Cells({ row, on, onPoint, tall }: { row: HeatRow; on: number | null; onPoint: (c: number) => void; tall?: boolean }) {
  return (
    <span className="grid grid-cols-24 gap-px" aria-hidden="true">
      {row.hours.map((v, i) => (
        <Cell key={i} v={v} max={row.max} mark={row.marks[i]} on={on === i} tall={tall} onPoint={() => onPoint(i)} />
      ))}
    </span>
  );
}

function Axis({ from, live }: { from: number; live: boolean }) {
  return (
    <span className="relative h-4 min-w-0 flex-1 font-mono text-xs leading-4" style={{ color: 'var(--summary-muted)' }}>
      {Array.from({ length: 24 }, (_, i) => i)
        .filter((i) => i > 0 && i < 21 && new Date(from + i * HOUR).getHours() % 6 === 0)
        .map((i) => (
          /* A narrow track has no room for four marks: keep every 12th hour so none collide with "now". */
          <span key={i} className={cn('absolute -translate-x-1/2', new Date(from + i * HOUR).getHours() % 12 !== 0 && '@max-[460px]/hm:hidden')} style={{ left: `${((i + 0.5) / 24) * 100}%` }}>
            {hourLabel(from + i * HOUR)}
          </span>
        ))}
      <span className="absolute right-0 font-sans">{live ? 'now' : hourLabel(from + 23 * HOUR)}</span>
    </span>
  );
}

function Legend() {
  return (
    <span className="col-span-2 flex items-center gap-2 text-xs @max-[600px]/hm:col-span-1" style={{ color: 'var(--summary-muted)' }}>
      Less
      {[0.25, 0.55, 1].map((o) => (
        <i key={o} className="size-2.5 rounded-[2px]" style={{ background: 'var(--summary-accent)', opacity: o }} />
      ))}
      More
    </span>
  );
}

const FILL: Partial<Record<Mark, { bg: string; edge: string }>> = {
  stopped: { bg: 'color-mix(in srgb, var(--bad) 26%, transparent)', edge: 'var(--bad)' },
  gap: { bg: 'color-mix(in srgb, var(--warn) 26%, transparent)', edge: 'var(--warn)' },
};
const HATCH = 'repeating-linear-gradient(135deg, rgba(255,255,255,0.22) 0 1px, transparent 1px 4px)';

function Cell({ v, max, mark, on, tall, onPoint }: { v: number; max: number; mark: Mark; on: boolean; tall?: boolean; onPoint: () => void }) {
  const fault = FILL[mark];
  return (
    <i
      onMouseEnter={onPoint}
      onClick={onPoint}
      className={cn('relative block rounded-[2px]', tall ? 'h-7' : 'h-[15px]', on && 'outline outline-offset-1')}
      style={{
        background: mark === 'future' ? 'rgba(255,255,255,0.03)' : mark === 'unknown' ? HATCH : fault ? fault.bg : 'rgba(255,255,255,0.08)',
        boxShadow: fault ? `inset 0 -2px 0 0 ${fault.edge}` : undefined,
        outlineColor: 'var(--summary-text)',
      }}
    >
      {v > 0 && <b className="absolute inset-0 rounded-[2px]" style={{ background: 'var(--summary-accent)', opacity: 0.14 + 0.86 * (v / max) }} />}
    </i>
  );
}

/* The same 24 hours, small, on a queue card: the eye finds where it went dark without opening it. */
export function MiniStrip({ s, now }: { s: LogSource; now: number }) {
  const { silenceH } = useStore();
  const row = heatRow(s, liveFrom(now), silenceH, now);
  return (
    <span className="grid h-2.5 w-24 flex-none grid-cols-24 gap-px" aria-hidden="true">
      {row.marks.map((m, i) => (
        <i
          key={i}
          className={cn(
            'rounded-[1px]',
            m === 'unknown'
              ? 'bg-[repeating-linear-gradient(135deg,var(--line-2)_0_1px,transparent_1px_4px)]'
              : row.hours[i] > 0
                ? 'bg-foreground/55'
                : m === 'stopped'
                  ? 'bg-bad/60'
                  : m === 'gap'
                    ? 'bg-warn/60'
                    : 'bg-foreground/10',
          )}
        />
      ))}
    </span>
  );
}
