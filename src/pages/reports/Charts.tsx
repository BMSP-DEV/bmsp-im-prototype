import { fmtDate, fmtDayMonth } from '../../lib';
import { fmtEps, hourLabel, num, type Words } from './model';

/* The document's charts are drawn by hand in the page's own ink, as a printed report would be: no status colour, no
   grid of boxes, and an hour or a day without logs is left visibly empty rather than filled with an average. */

const INK = 'currentColor';

function Frame({ w, h, children, label }: { w: number; h: number; children: React.ReactNode; label: string }) {
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="block">
      {children}
    </svg>
  );
}

/* A bar chart over equal slots. Slots with a null value get a hatched stub on the baseline and are counted in the
   caption, so an empty hour can never read as a quiet hour. */
function Bars({
  w,
  slots,
  label,
  ticks,
  max,
  height = 112,
}: {
  w: number;
  slots: { value: number | null; title: string }[];
  label: string;
  ticks: { at: number; text: string }[];
  max: number;
  height?: number;
}) {
  const padL = 44;
  const padB = 18;
  const top = 10;
  const plotW = Math.max(40, w - padL - 6);
  const plotH = height - padB - top;
  const step = plotW / slots.length;
  const bw = Math.max(2, step - Math.min(3, step * 0.25));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  return (
    <Frame w={w} h={height} label={label}>
      <defs>
        <pattern id="doc-hatch" width="4" height="4" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="4" stroke={INK} strokeOpacity="0.45" strokeWidth="1" />
        </pattern>
      </defs>
      {[max, max / 2].map((v) => (
        <g key={v}>
          <line x1={padL} y1={y(v)} x2={padL + plotW} y2={y(v)} stroke={INK} strokeOpacity="0.14" strokeWidth="1" />
          <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="9.5" fill={INK} fillOpacity="0.55" fontFamily="var(--font-mono)">
            {fmtEps(v)}
          </text>
        </g>
      ))}
      <line x1={padL} y1={top + plotH} x2={padL + plotW} y2={top + plotH} stroke={INK} strokeOpacity="0.5" strokeWidth="1" />
      {slots.map((s, i) => {
        const x = padL + i * step + (step - bw) / 2;
        const empty = s.value === null;
        return (
          <g key={i}>
            <title>{s.title}</title>
            {empty ? (
              <rect x={x} y={top + plotH - 4} width={bw} height={4} fill="url(#doc-hatch)" />
            ) : (
              <rect x={x} y={top + plotH - Math.max(1, ((s.value ?? 0) / max) * plotH)} width={bw} height={Math.max(1, ((s.value ?? 0) / max) * plotH)} fill={INK} fillOpacity="0.72" />
            )}
          </g>
        );
      })}
      {ticks.map((t) => (
        <text key={t.at} x={padL + t.at * step} y={height - 5} fontSize="9.5" fill={INK} fillOpacity="0.55" fontFamily="var(--font-mono)">
          {t.text}
        </text>
      ))}
    </Frame>
  );
}

export function HourlyEps({ w, hours, words }: { w: number; hours: { at: number; eps: number | null }[]; words: Words }) {
  const max = Math.max(1, ...hours.map((h) => h.eps ?? 0));
  const ticks = hours.filter((_, i) => i % 4 === 0).map((h, i) => ({ at: i * 4, text: hourLabel(h.at) }));
  return (
    <Bars
      w={w}
      max={max}
      ticks={ticks}
      label={`${words.avgEps} 24 ${words.hours}`}
      slots={hours.map((h) => ({ value: h.eps, title: `${hourLabel(h.at)} · ${h.eps === null ? words.noData : `${fmtEps(h.eps)} EPS`}` }))}
    />
  );
}

export function DailyEps({ w, days, words }: { w: number; days: { at: number; eps: number | null }[]; words: Words }) {
  const max = Math.max(1, ...days.map((d) => d.eps ?? 0));
  const ticks = days.filter((_, i) => i % 5 === 0).map((d, i) => ({ at: i * 5, text: String(new Date(d.at).getDate()) }));
  return (
    <Bars
      w={w}
      max={max}
      ticks={ticks}
      label={`${words.avgEps} ${days.length} ${words.days}`}
      slots={days.map((d) => ({ value: d.eps, title: `${fmtDate(d.at)} · ${d.eps === null ? words.noData : `${fmtEps(d.eps)} EPS`}` }))}
    />
  );
}

/* Events and the part of them the firewall blocked, as two widths of the same ink. */
export function WafTrend({ w, trend, step, words }: { w: number; trend: { at: number; events: number; blocked: number }[]; step: 'hour' | 'day'; words: Words }) {
  const height = 124;
  const padL = 52;
  const padB = 18;
  const top = 10;
  const plotW = Math.max(40, w - padL - 6);
  const plotH = height - padB - top;
  const slot = plotW / trend.length;
  const bw = Math.max(3, slot - Math.min(4, slot * 0.3));
  const max = Math.max(1, ...trend.map((t) => t.events));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  return (
    <Frame w={w} h={height} label={`${words.wafEvents} / ${words.wafBlocked}`}>
      {[max, max / 2].map((v) => (
        <g key={v}>
          <line x1={padL} y1={y(v)} x2={padL + plotW} y2={y(v)} stroke={INK} strokeOpacity="0.14" />
          <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="9.5" fill={INK} fillOpacity="0.55" fontFamily="var(--font-mono)">
            {num(v)}
          </text>
        </g>
      ))}
      <line x1={padL} y1={top + plotH} x2={padL + plotW} y2={top + plotH} stroke={INK} strokeOpacity="0.5" />
      {trend.map((t, i) => {
        const x = padL + i * slot + (slot - bw) / 2;
        const h = Math.max(1, (t.events / max) * plotH);
        const hb = Math.max(1, (t.blocked / max) * plotH);
        return (
          <g key={t.at}>
            <rect x={x} y={top + plotH - h} width={bw} height={h} fill={INK} fillOpacity="0.22" />
            <rect x={x} y={top + plotH - hb} width={bw} height={hb} fill={INK} fillOpacity="0.72" />
          </g>
        );
      })}
      {trend
        .filter((_, i) => i % (step === 'hour' ? 4 : 5) === 0)
        .map((t, i) => (
          <text key={t.at} x={padL + i * (step === 'hour' ? 4 : 5) * slot} y={height - 5} fontSize="9.5" fill={INK} fillOpacity="0.55" fontFamily="var(--font-mono)">
            {step === 'hour' ? hourLabel(t.at) : fmtDayMonth(t.at)}
          </text>
        ))}
    </Frame>
  );
}

/* Cases by severity, one row each: the number carries the value and the rule is only there to compare rows. */
export function SeverityRows({ w, rows }: { w: number; rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const rowH = 22;
  const labelW = 86;
  return (
    <Frame w={w} h={rows.length * rowH + 4} label="Cases by severity">
      {rows.map((r, i) => {
        const y = i * rowH + 6;
        const bw = (r.count / max) * Math.max(30, w - labelW - 54);
        return (
          <g key={r.label}>
            <text x="0" y={y + 11} fontSize="11.5" fill={INK} fillOpacity="0.85">
              {r.label}
            </text>
            <rect x={labelW} y={y + 2} width={Math.max(1, bw)} height={11} fill={INK} fillOpacity={r.count ? 0.62 : 0.18} />
            <text x={labelW + Math.max(1, bw) + 7} y={y + 12} fontSize="11" fill={INK} fillOpacity="0.9" fontFamily="var(--font-mono)">
              {r.count}
            </text>
          </g>
        );
      })}
    </Frame>
  );
}
