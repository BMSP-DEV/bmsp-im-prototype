import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { hourTotal } from '../../flows';
import { fmtTime, plural, showPendingViolations } from '../../lib';
import type { IngestChannel, IngestHour } from '../../types';
import { cn } from '@/components/lib/utils';
import { HOUR, MIN, num } from './model';

type Outcome = Exclude<keyof IngestHour, 'at' | 'received'>;

/* Where every event of an hour went. Each lands in exactly one row, so the rows add up to what arrived. */
const OUTCOMES: { key: Outcome; label: string; hint: string }[] = [
  { key: 'dropped', label: 'Outside pipeline', hint: 'Not for this pipeline, e.g. a resource group with no owner' },
  { key: 'suppressed', label: 'Ignored or duplicate', hint: 'Matched an Ignore rule, or duplicated an event already counted' },
  { key: 'unruled', label: 'No rule', hint: 'No rule for this policy at this customer yet. No incident opened; waiting for triage in Violations' },
  { key: 'ticketed', label: 'New incident', hint: 'Opened as a new incident' },
  { key: 'merged', label: 'Merged into open', hint: 'Same policy and entity as an open incident, so merged into it' },
  { key: 'failed', label: 'Failed', hint: 'The system could not finish it. It is in Needs attention' },
];

/* 24 hourly columns per outcome, each row shaded against its own busiest hour, so a quiet row still shows its shape.
   Hours the channel has not read are hatched and read as "not read", never as zero. */
export function HourGrid({ ch, now }: { ch: IngestChannel; now: number }) {
  const [cursor, setCursor] = useState<number | null>(null);
  const hours = ch.hours;
  const unreadFrom = !ch.enabled || now - ch.cursorAt > ch.everyMin * 2 * MIN ? ch.cursorAt : null;
  const partUnread = (h: IngestHour) => unreadFrom !== null && h.at + HOUR > unreadFrom;
  const allUnread = (h: IngestHour) => unreadFrom !== null && h.at >= unreadFrom;
  const at = cursor === null ? null : hours[cursor];
  const total = (k: Outcome | 'received') => hours.reduce((sum, h) => sum + (k === 'received' ? hourTotal(h) : h[k]), 0);
  const value = (k: Outcome | 'received') => (at === null ? total(k) : allUnread(at) ? null : k === 'received' ? hourTotal(at) : at[k]);
  const last = hours.length - 1;

  const head = at === null ? '24 h' : `${fmtTime(at.at)}–${cursor === last ? 'now' : fmtTime(at.at + HOUR)}`;
  const readout =
    at === null
      ? !ch.enabled
        ? 'Off. No events read in this period.'
        : unreadFrom !== null
          ? `Events read up to ${fmtTime(unreadFrom)}. Hatched hours are not read yet; the next good run catches them up.`
          : 'Point, tap or use the arrow keys to see one hour at a time.'
      : allUnread(at)
        ? 'This hour is not read yet, so the counts are unknown.'
        : partUnread(at)
          ? `Read up to ${fmtTime(unreadFrom as number)} only. The rest is not read yet.`
          : cursor === last
            ? 'Current hour, still running'
            : `Received ${plural(hourTotal(at), 'event')}`;

  const onKey = (e: KeyboardEvent) => {
    const from = cursor ?? last;
    const steps: Record<string, number> = { ArrowLeft: Math.max(0, from - 1), ArrowRight: Math.min(last, from + 1), Home: 0, End: last };
    if (!(e.key in steps)) return;
    e.preventDefault();
    setCursor(steps[e.key]);
  };

  const marks = hours.map((h, i) => ({ i, h })).filter(({ h, i }) => new Date(h.at).getHours() % 6 === 0 && i > 0 && i < last - 1);
  const summary = `Last 24 h, received ${plural(total('received'), 'event')}: ${OUTCOMES.map((o) => `${o.label} ${num(total(o.key))}`).join(', ')}`;

  return (
    <div className="flex flex-col gap-2">
      <p className="min-h-5 text-[13px] leading-5 text-ink-2" aria-live="polite">
        {readout}
      </p>
      <div
        role="group"
        tabIndex={0}
        aria-label={`${summary}. Use the arrow keys to read one hour at a time.`}
        onKeyDown={onKey}
        onBlur={() => setCursor(null)}
        onMouseLeave={() => setCursor(null)}
        className="-mx-1 grid grid-cols-[minmax(6.5rem,8.5rem)_3.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-md p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:grid-cols-[6rem_3.25rem_minmax(0,1fr)] max-md:gap-x-2"
      >
        <span />
        <span className="text-right font-mono text-xs leading-4 text-muted-foreground">{head}</span>
        <span />
        <Line label={<span className="font-medium text-foreground">Received</span>} value={value('received')} strong>
          {hours.map((h, i) => (
            <Cell key={h.at} v={hourTotal(h)} max={Math.max(1, ...hours.map(hourTotal))} unread={partUnread(h)} on={cursor === i} onPoint={() => setCursor(i)} />
          ))}
        </Line>
        <i className="col-span-3 my-0.5 h-px bg-line" />
        {OUTCOMES.map((o) => {
          const max = Math.max(1, ...hours.map((h) => h[o.key]));
          return (
            <Line
              key={o.key}
              label={
                o.key === 'unruled' ? (
                  <a href="#/violations" className="text-brand underline-offset-4 hover:underline" title={`${o.hint} · Go to Violations`} onClick={(e) => showPendingViolations(e, ch.customerId)}>
                    {o.label}
                  </a>
                ) : (
                  <span title={o.hint}>{o.label}</span>
                )
              }
              value={value(o.key)}
              bad={o.key === 'failed'}
            >
              {hours.map((h, i) => (
                <Cell key={h.at} v={h[o.key]} max={max} bad={o.key === 'failed'} unread={partUnread(h)} on={cursor === i} onPoint={() => setCursor(i)} />
              ))}
            </Line>
          );
        })}
        <span />
        <span />
        <div className="relative h-4 font-mono text-xs leading-4 text-muted-foreground" aria-hidden="true">
          {marks.map(({ i, h }) => (
            <span key={h.at} className="absolute -translate-x-1/2" style={{ left: `${(i / hours.length) * 100}%` }}>
              {fmtTime(h.at)}
            </span>
          ))}
          <span className="absolute right-0 font-sans">now</span>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, strong, bad, children }: { label: ReactNode; value: number | null; strong?: boolean; bad?: boolean; children: ReactNode }) {
  return (
    <>
      <span className="truncate text-[13px] leading-5 text-ink-2">{label}</span>
      <span className={cn('text-right font-mono text-[13px] leading-5', strong && 'font-medium', bad && value ? 'text-bad' : value === 0 && 'text-muted-foreground')}>
        {value === null ? '—' : num(value)}
      </span>
      <div className="grid h-4 grid-cols-24 gap-px">{children}</div>
    </>
  );
}

const HATCH = 'bg-[repeating-linear-gradient(135deg,var(--line-2)_0_1px,transparent_1px_4px)]';

function Cell({ v, max, unread, bad, on, onPoint }: { v: number; max: number; unread: boolean; bad?: boolean; on: boolean; onPoint: () => void }) {
  return (
    <i
      onMouseEnter={onPoint}
      onClick={onPoint}
      className={cn('relative rounded-[2px]', unread ? HATCH : 'bg-raised', on && 'outline outline-foreground/70')}
    >
      {v > 0 && <b className={cn('absolute inset-0 rounded-[2px]', bad ? 'bg-bad' : 'bg-foreground')} style={{ opacity: (unread ? 0.1 : 0.14) + (unread ? 0.3 : 0.7) * (v / max) }} />}
    </i>
  );
}
