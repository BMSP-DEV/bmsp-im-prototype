import { useState, type CSSProperties } from 'react';
import { fmtClock, plural, SLA_BANDS, slaBand, slaOf, useCountUp } from './lib';
import { eventWave, hourlyLoad } from './mock';
import { useStore } from './store';
import type { Customer, Incident } from './types';

export function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const shown = useCountUp(value);
  return <>{shown.toFixed(decimals)}</>;
}

/* Slow light behind the dark panels. It sits under the content and never competes with it. */
export function HeroAmbient({ children }: { children?: React.ReactNode }) {
  return (
    <span className="hero-ambient" aria-hidden="true">
      <i />
      {children}
    </span>
  );
}

/* ---------- Bands: the case list's four SLA groups as one bar, and who is at risk ---------- */

const BAND_CLASS = ['is-bad', 'is-warn', 'is-ok', 'is-paused'];
/* Names stay on one or two lines however many customers are at risk. */
const MAX_NAMES = 5;

export function SlaBands({ incidents, customers, now }: { incidents: Incident[]; customers: Customer[]; now: number }) {
  const { setScope } = useStore();
  const open = incidents.filter((i) => i.status !== 'closed');

  const rows = customers.map((customer) => {
    const counts = [0, 0, 0, 0];
    for (const inc of open) if (inc.customerId === customer.id) counts[slaBand(slaOf(inc, customer, now))] += 1;
    return { customer, counts, risk: counts[0] + counts[1] };
  });
  const totals = SLA_BANDS.map((_, band) => rows.reduce((sum, r) => sum + r.counts[band], 0));
  /* Riskiest first: most cases past SLA, then most near it. */
  const atRisk = rows.filter((r) => r.risk > 0).sort((a, b) => b.counts[0] - a.counts[0] || b.counts[1] - a.counts[1]);
  const named = atRisk.slice(0, MAX_NAMES);
  const rest = atRisk.slice(MAX_NAMES);

  return (
    <div className="sb">
      {/* The same words and order as the groups in the list below, each with its count. */}
      <div className="sb-key">
        {SLA_BANDS.map((b, band) => (
          <span key={b.label}>
            <i className={BAND_CLASS[band]} />
            {b.label} <b>{totals[band]}</b>
          </span>
        ))}
      </div>
      {open.length > 0 ? (
        <span className="sb-bar" aria-hidden="true">
          {totals.map((n, band) => n > 0 && <i key={band} className={BAND_CLASS[band]} style={{ flexGrow: n }} title={`${SLA_BANDS[band].label}: ${plural(n, 'incident')}`} />)}
        </span>
      ) : (
        <span className="sb-empty">No open incidents</span>
      )}
      {/* With one customer in view there is nobody to name. */}
      {customers.length > 1 && open.length > 0 && (
        <div className="sb-who">
          {atRisk.length === 0 ? (
            <span>No customers at SLA risk</span>
          ) : (
            <>
              <span>Customers at SLA risk</span>
              {named.map((r) => (
                <button key={r.customer.id} title={`Show only ${r.customer.name}`} onClick={() => setScope([r.customer.id])}>
                  {r.customer.name} <b className={r.counts[0] ? 'is-bad' : 'is-warn'}>{r.risk}</b>
                </button>
              ))}
              {rest.length > 0 && <span title={rest.map((r) => `${r.customer.name} ${r.risk}`).join(', ')}>{rest.length} more</span>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Dial: how much of the clock is left on this case ---------- */

const TICK_ANGLES = Array.from({ length: 60 }, (_, i) => i * 6);
/* Length of one tick plus its gap on the paused ring, in the dial's own units. */
const PAUSE_STEP = 8;

export function SlaDial({ inc, customer, now }: { inc: Incident; customer: Customer; now: number }) {
  const s = slaOf(inc, customer, now);
  const done = s.phase === 'done';
  const breached = !done && s.remaining <= 0;
  const paused = s.paused && !breached;
  const phase = s.phase === 'mttd' ? 'MTTD' : 'MTTR';
  const tone = done ? 'done' : paused ? 'paused' : s.level;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const fraction = done || breached ? 1 : s.pct;
  const time = done ? 'Closed' : `${breached ? '+' : ''}${fmtClock(s.remaining)}`;
  /* The label names the clock the figure belongs to; a closed case says how MTTR ended. */
  const label = done ? `MTTR ${s.remaining >= 0 ? 'on time' : 'over target'}` : paused ? `${phase} paused` : breached ? `over ${phase}` : `${phase} left`;
  const spoken = done ? `${time}, ${label}` : paused ? `${label}, ${time} left` : breached ? `${label} ${time}` : `${phase} ${time} left`;
  /* A paused clock draws its remaining time as separate ticks, the way the paused band is hatched. */
  const ticks = Math.floor((fraction * circumference) / PAUSE_STEP);
  const dash = paused ? `${`${PAUSE_STEP / 2} `.repeat(ticks * 2)}0 ${circumference}` : circumference;
  const size = time.length > 8 ? 'is-long' : time.length === 8 ? 'is-mid' : '';

  return (
    <div className={`dial dial-${tone}`} role="img" aria-label={spoken}>
      <svg viewBox="0 0 136 136" aria-hidden="true">
        {TICK_ANGLES.map((angle) => (
          <line key={angle} x1="68" y1={angle % 30 === 0 ? 2 : 4} x2="68" y2="7" className={angle % 30 === 0 ? 'dial-tick dial-tick-major' : 'dial-tick'} transform={`rotate(${angle} 68 68)`} />
        ))}
        <circle cx="68" cy="68" r={radius} className="dial-track" />
        <circle cx="68" cy="68" r={radius} className="dial-arc" style={{ strokeDasharray: dash, strokeDashoffset: paused ? 0 : circumference * (1 - fraction) }} transform="rotate(-90 68 68)" />
      </svg>
      <div className="dial-center">
        <span className={`dial-time ${size}`}>{time}</span>
        <span className="dial-label">{label}</span>
      </div>
    </div>
  );
}

export function EventWave({ id }: { id: string }) {
  const bars = eventWave(id);
  return (
    <svg className="wave" viewBox={`0 0 ${bars.length * 6} 60`} preserveAspectRatio="none">
      {bars.map((value, i) => (
        <rect key={i} x={i * 6} y={60 - value * 60} width="4" height={value * 60} rx="2" style={{ '--i': i } as CSSProperties} />
      ))}
    </svg>
  );
}

/* ---------- Pressure map: when each customer was busiest over the last day ---------- */

/* Rows stay this many however many customers there are: the busiest get a row each, the rest share the last one. */
const MAX_ROWS = 6;

interface PressureRow {
  key: string;
  label: string;
  name: string;
  /* Cases per hour, summed over the customers in the row. */
  values: number[];
  /* How many customers the row stands for; colour uses the average per customer, so rows compare fairly. */
  members: number;
}

export function PressureMap({ customers }: { customers: Customer[] }) {
  const [cursor, setCursor] = useState<{ r: number; c: number } | null>(null);
  /* Busiest first. Past the row limit, the quieter customers share one row. */
  const ranked = hourlyLoad(customers.map((c) => c.id))
    .map((r) => ({ ...r, total: r.hours.reduce((a, b) => a + b, 0), code: customers.find((c) => c.id === r.customerId)?.code ?? r.customerId }))
    .sort((a, b) => b.total - a.total);
  const named = ranked.length > MAX_ROWS ? ranked.slice(0, MAX_ROWS - 1) : ranked;
  const rest = ranked.slice(named.length);
  const rows: PressureRow[] = named.map((r) => ({ key: r.customerId, label: r.code, name: r.code, values: r.hours, members: 1 }));
  if (rest.length) {
    rows.push({
      key: 'rest',
      label: `+${rest.length}`,
      name: plural(rest.length, 'more customer', 'more customers'),
      values: Array.from({ length: 24 }, (_, i) => rest.reduce((sum, r) => sum + r.hours[i], 0)),
      members: rest.length,
    });
  }
  const max = Math.max(1, ...rows.flatMap((r) => r.values.map((v) => v / r.members)));
  const currentHour = new Date().getHours();
  const hourAt = (i: number) => (currentHour - 23 + i + 24) % 24;
  const label = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const describe = (row: PressureRow, i: number) => {
    const value = row.values[i];
    return row.members > 1
      ? `${row.name} · ${label(hourAt(i))} · ${plural(value, 'incident')} in all, ${(value / row.members).toFixed(1)} per customer`
      : `${row.name} · ${label(hourAt(i))} · ${plural(value, 'incident')}`;
  };
  const hovered = cursor ? describe(rows[cursor.r], cursor.c) : null;
  const show = (r: number, c: number) => setCursor({ r, c });
  const clear = () => setCursor(null);
  /* Mouse, touch and keyboard all reach the same readout: arrows move, Home and End jump along the row. */
  const onKey = (e: React.KeyboardEvent) => {
    const at = cursor ?? { r: 0, c: 23 };
    const last = rows.length - 1;
    const steps: Record<string, { r: number; c: number }> = {
      ArrowLeft: { r: at.r, c: Math.max(0, at.c - 1) },
      ArrowRight: { r: at.r, c: Math.min(23, at.c + 1) },
      ArrowUp: { r: Math.max(0, at.r - 1), c: at.c },
      ArrowDown: { r: Math.min(last, at.r + 1), c: at.c },
      Home: { r: at.r, c: 0 },
      End: { r: at.r, c: 23 },
    };
    const next = steps[e.key];
    if (!next) return;
    e.preventDefault();
    show(next.r, next.c);
  };

  return (
    <section className="pmap" aria-label="Incidents per hour">
      <HeroAmbient />
      <div className="rw-head">
        <span className="rw-title">Incidents, last 24 h</span>
        <span className="pmap-readout" aria-live="polite">
          {hovered ?? (rest.length ? `Top ${named.length} customers by incidents, bottom row adds up ${rest.length} more · Point to see counts` : 'Point, tap or use the arrow keys to see counts')}
        </span>
        <span className="pmap-scale" aria-hidden="true">
          Fewer
          {[0.2, 0.4, 0.6, 0.8, 1].map((o) => (
            <i key={o} style={{ opacity: o }} />
          ))}
          More
        </span>
      </div>
      <div
        className="pmap-grid"
        tabIndex={0}
        role="group"
        aria-label="Incidents per hour for each customer. Use the arrow keys to read one cell at a time."
        onKeyDown={onKey}
        onFocus={() => !cursor && show(0, 23)}
        onBlur={clear}
        onMouseLeave={clear}
      >
        {rows.map((row, r) => (
          <div className={`pmap-row ${row.members > 1 ? 'pmap-rest' : ''}`} key={row.key}>
            <b title={row.members > 1 ? `${row.name}: ${rest.map((x) => x.code).join(', ')}` : undefined}>{row.label}</b>
            {row.values.map((value, i) => (
              <i
                key={i}
                className={`pmap-cell ${cursor?.r === r && cursor.c === i ? 'is-cursor' : ''}`}
                title={describe(row, i)}
                style={{ '--o': 0.1 + 0.9 * (value / row.members / max), '--x': i } as CSSProperties}
                onMouseEnter={() => show(r, i)}
                onClick={() => show(r, i)}
              />
            ))}
          </div>
        ))}
        <div className="pmap-row pmap-hours" aria-hidden="true">
          <b />
          {Array.from({ length: 24 }, (_, i) => (
            <span key={i}>{(23 - i) % 6 === 0 ? label(hourAt(i)) : ''}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
