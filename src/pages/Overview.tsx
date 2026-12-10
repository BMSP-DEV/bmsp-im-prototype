import { useMemo, useState, type ReactNode } from 'react';
import { SlidersHorizontal, Table2, TrendingUp } from 'lucide-react';
import { fmtDate, fmtDayMonth, fmtMinutes, navigate, plural, SEVERITY_LABEL, SEVERITY_ORDER, slaOf, smoothPath, useHeight, useNow, useStored, useWidth } from '../lib';
import { trendFor, type DayPoint } from '../mock';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { ICON, ON, Segmented, TenantCell } from '../ui';
import { cn } from '@/components/lib/utils';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { CountUp, PressureMap } from '../viz';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Metric = 'mttd' | 'mttr';
type Period = '7' | '14' | '30';

const BLOCKS = [
  { id: 'kpi', label: 'Key figures' },
  { id: 'pressure', label: 'Incidents per hour' },
  { id: 'matrix', label: 'Customer table' },
  { id: 'trend', label: 'MTTD and MTTR chart' },
];

const COLUMNS = [
  { id: 'partner', label: 'Partner' },
  { id: 'severity', label: 'Open by severity' },
  { id: 'breached', label: 'SLA breached' },
  { id: 'near', label: 'Near breach' },
  { id: 'closed', label: 'Closed, 30 days' },
  { id: 'mttd', label: 'Avg MTTD' },
  { id: 'mttdWithin', label: 'MTTD within SLA' },
  { id: 'mttr', label: 'Avg MTTR' },
  { id: 'mttrWithin', label: 'MTTR within SLA' },
];

const DEFAULT_LAYOUT = { blocks: BLOCKS.map((b) => b.id), columns: COLUMNS.filter((c) => c.id !== 'partner').map((c) => c.id) };
const HIDE_ON_PHONE = ['closed', 'mttdWithin', 'mttrWithin'];
const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const compact = (min: number) => (min < 60 ? `${min.toFixed(1)} min` : `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`);

function Diff({ now, before, days }: { now: number; before: number; days: number }) {
  const diff = Math.round((now - before) * 10) / 10;
  return (
    <>
      {diff <= 0 ? 'Down' : 'Up'} {fmtMinutes(Math.abs(diff))} vs the {days} days before
    </>
  );
}

export function OverviewPage() {
  const { visible, myCustomers: customers, customerOf, role, scopeIds, setScope } = useStore();
  const now = useNow(5000);
  const [period, setPeriod] = useStored<Period>('overview-period', '14');
  const [asTable, setAsTable] = useState(false);
  /* Requirement 12: each user keeps their own layout, and nobody else can see it. */
  const [layout, setLayout] = useStored(`overview-layout-v4:${role}`, DEFAULT_LAYOUT);
  const isSoc = role === 'soc';

  const days = Number(period);
  const ids = scopeIds;
  const allPoints = useMemo(() => trendFor(ids, days * 2), [ids.join(','), days]); // eslint-disable-line react-hooks/exhaustive-deps
  const points = allPoints.slice(days);
  const before = allPoints.slice(0, days);

  const open = visible.filter((i) => i.status !== 'closed');
  const levels = open.map((i) => slaOf(i, customerOf(i.customerId), now).level);
  const breached = levels.filter((l) => l === 'bad').length;
  const near = levels.filter((l) => l === 'warn').length;
  const mttd = average(points.map((p) => p.mttd));
  const mttr = average(points.map((p) => p.mttr));

  const rows = customers
    .filter((c) => ids.includes(c.id))
    .map((customer) => {
      const list = open.filter((i) => i.customerId === customer.id);
      const state = list.map((i) => slaOf(i, customer, now).level);
      return {
        customer,
        total: list.length,
        bad: state.filter((l) => l === 'bad').length,
        warn: state.filter((l) => l === 'warn').length,
        bySeverity: SEVERITY_ORDER.map((s) => ({ severity: s, count: list.filter((i) => i.severity === s).length })),
      };
    })
    .sort((a, b) => b.bad - a.bad || b.warn - a.warn || b.total - a.total);

  const hasBlock = (id: string) => layout.blocks.includes(id);
  const hasCol = (id: string) => layout.columns.includes(id);
  const custom = layout.blocks.length !== DEFAULT_LAYOUT.blocks.length || layout.columns.length !== DEFAULT_LAYOUT.columns.length;
  const toggle = (key: 'blocks' | 'columns', id: string) => setLayout((l) => ({ ...l, [key]: l[key].includes(id) ? l[key].filter((v) => v !== id) : [...l[key], id] }));
  const maxOpen = Math.max(1, ...rows.map((r) => r.total));

  return (
    <>
      <PageBar title="SLA & KPI">
        <Segmented
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { id: '7', label: '7 days' },
            { id: '14', label: '14 days' },
            { id: '30', label: '30 days' },
          ]}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className={cn(custom && ON)}>
              <SlidersHorizontal {...ICON} className="muted" />
              {custom ? 'My view' : 'Customize view'}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Sections shown</DropdownMenuLabel>
            {BLOCKS.map((b) => (
              <DropdownMenuCheckboxItem key={b.id} checked={hasBlock(b.id)} onCheckedChange={() => toggle('blocks', b.id)} onSelect={(e) => e.preventDefault()}>
                {b.label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Fields in the customer table</DropdownMenuLabel>
            {COLUMNS.map((c) => (
              <DropdownMenuCheckboxItem key={c.id} checked={hasCol(c.id)} onCheckedChange={() => toggle('columns', c.id)} onSelect={(e) => e.preventDefault()}>
                {c.label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setLayout(DEFAULT_LAYOUT)}>Reset to default</DropdownMenuItem>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Other users don't see this view</DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageBar>
    <div className="page">

      <div className="overview">
        {hasBlock('kpi') && (
          <dl className="kpis">
            <Kpi label="Open" note={SEVERITY_ORDER.map((s) => `${SEVERITY_LABEL[s]} ${open.filter((i) => i.severity === s).length}`).join('  ')}>
              <CountUp value={open.length} />
            </Kpi>
            <Kpi label="SLA breached now" note="Handle these first" tone={breached ? 'text-bad' : undefined}>
              <CountUp value={breached} />
            </Kpi>
            <Kpi label="Near SLA breach" note="Under 25% of time left" tone={near ? 'text-warn' : undefined}>
              <CountUp value={near} />
            </Kpi>
            <Kpi label="Avg MTTD" unit="min" note={<Diff now={mttd} before={average(before.map((p) => p.mttd))} days={days} />}>
              <CountUp value={mttd} decimals={1} />
            </Kpi>
            <Kpi label="Avg MTTR" unit="h" note={<Diff now={Math.round(mttr)} before={Math.round(average(before.map((p) => p.mttr)))} days={days} />}>
              <CountUp value={mttr / 60} decimals={1} />
            </Kpi>
          </dl>
        )}

        {/* The heatmap is the page's dark hero: a card in its own padded region. Phones skip it. */}
        {hasBlock('pressure') && (
          <div className="flex-none border-b p-4 max-md:hidden">
            <PressureMap customers={customers.filter((c) => ids.includes(c.id))} />
          </div>
        )}

        <div className={`overview-grid ${hasBlock('matrix') && hasBlock('trend') ? '' : 'is-single'}`}>
          {hasBlock('matrix') && (
            <Card variant="pane" role="region" aria-label="Customer table" className="overview-card gap-0 overflow-hidden py-0">
              <CardHeader className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2 [.border-b]:pb-2">
                <CardTitle>{isSoc ? 'Customers by risk' : 'Your KPIs'}</CardTitle>
                {/* On a phone the legend wraps under the title, so the title keeps its line. */}
                <CardAction>
                  <span className="legend">
                    {SEVERITY_ORDER.map((s) => (
                      <span key={s}>
                        <i className={`sev-dot sev-${s}`} />
                        {SEVERITY_LABEL[s]}
                      </span>
                    ))}
                  </span>
                </CardAction>
              </CardHeader>
              <Table containerClassName="overview-scroll">
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    {COLUMNS.filter((c) => hasCol(c.id)).map((c) => (
                      /* Figure headers may take two lines, so nine columns fit beside the trend card without a sideways scroll. */
                      <TableHead key={c.id} className={cn(c.id !== 'partner' && c.id !== 'severity' && 'text-right leading-4 whitespace-normal', HIDE_ON_PHONE.includes(c.id) && 'max-md:hidden')}>
                        {c.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.customer.id}
                      className={cn(isSoc && 'cursor-pointer focus-within:bg-surface-2')}
                      onClick={
                        isSoc
                          ? () => {
                              setScope([row.customer.id]);
                              navigate('/work');
                            }
                          : undefined
                      }
                    >
                      <TableCell>
                        {isSoc ? (
                          <a
                            className="row-link"
                            href="#/work"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setScope([row.customer.id]);
                              navigate('/work');
                            }}
                          >
                            <TenantCell customer={row.customer} />
                          </a>
                        ) : (
                          <TenantCell customer={row.customer} />
                        )}
                      </TableCell>
                      {hasCol('partner') && <TableCell className="text-ink-2">{row.customer.partner}</TableCell>}
                      {hasCol('severity') && (
                        <TableCell>
                          <span className="stack-bar-wrap">
                            <span className="num stack-total">{row.total}</span>
                            <span className="stack-bar" style={{ width: `${Math.max(6, (row.total / maxOpen) * 100)}%` }}>
                              {row.bySeverity
                                .filter((s) => s.count > 0)
                                .map((s) => (
                                  <i key={s.severity} className={`sev-${s.severity}`} style={{ flexGrow: s.count }} title={`${SEVERITY_LABEL[s.severity]}: ${plural(s.count, 'incident')}`} />
                                ))}
                            </span>
                          </span>
                        </TableCell>
                      )}
                      {hasCol('breached') && <TableCell className={cn('text-right font-mono', row.bad ? 'text-bad' : 'text-muted-foreground')}>{row.bad}</TableCell>}
                      {hasCol('near') && <TableCell className={cn('text-right font-mono', row.warn ? 'text-warn' : 'text-muted-foreground')}>{row.warn}</TableCell>}
                      {hasCol('closed') && <TableCell className="text-right font-mono max-md:hidden">{row.customer.kpi.closed}</TableCell>}
                      {hasCol('mttd') && <TableCell className="text-right font-mono">{compact(row.customer.kpi.mttd)}</TableCell>}
                      {hasCol('mttdWithin') && <TableCell className="text-right font-mono max-md:hidden">{row.customer.kpi.mttdWithin.toFixed(1)}%</TableCell>}
                      {hasCol('mttr') && <TableCell className="text-right font-mono">{compact(row.customer.kpi.mttr)}</TableCell>}
                      {hasCol('mttrWithin') && <TableCell className="text-right font-mono max-md:hidden">{row.customer.kpi.mttrWithin.toFixed(1)}%</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

          {hasBlock('trend') && (
            <Card variant="pane" role="region" aria-label="MTTD and MTTR trend" className="overview-card gap-0 py-0">
              <CardHeader className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2 [.border-b]:pb-2">
                <CardTitle>Daily trend</CardTitle>
                <CardAction>
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={asTable ? 'View as chart' : 'View as table'} title={asTable ? 'View as chart' : 'View as table'} onClick={() => setAsTable(!asTable)}>
                    {asTable ? <TrendingUp {...ICON} /> : <Table2 {...ICON} />}
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="overview-scroll py-4">
                {asTable ? (
                  <TrendTable points={points} />
                ) : (
                  <div className="charts">
                    <TrendChart points={points} metric="mttd" title="MTTD" />
                    <TrendChart points={points} metric="mttr" title="MTTR" />
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

function TrendTable({ points }: { points: DayPoint[] }) {
  return (
    <Table containerClassName="max-h-[360px] overflow-auto" className="[&_td]:h-[34px] [&_td]:px-0 [&_td]:pr-3 [&_th]:h-[34px] [&_th]:px-0 [&_th]:pr-3">
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead className="text-right">MTTD</TableHead>
          <TableHead className="text-right">MTTR</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {points.map((p) => (
          <TableRow key={p.day}>
            <TableCell className="font-mono">{fmtDate(p.day)}</TableCell>
            <TableCell className="text-right font-mono">{fmtMinutes(Math.round(p.mttd * 10) / 10)}</TableCell>
            <TableCell className="text-right font-mono">{fmtMinutes(Math.round(p.mttr))}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/* One figure, its name above and what it means below. Sits in a <dl>, so the card holds a dt/dd pair. */
function Kpi({ label, unit, note, tone, children }: { label: string; unit?: string; note: ReactNode; tone?: string; children: ReactNode }) {
  return (
    /* One cell of the KPI strip: the strip draws the lines between cells, so a cell has no frame. */
    <div className="kpi flex min-w-0 flex-col bg-card px-4 py-3.5">
      <dt className="text-[13px] leading-5 text-ink-2">{label}</dt>
      <dd className={cn('text-[28px] leading-[38px] font-light', tone)}>
        {children}
        {unit && <small className="text-sm text-ink-2"> {unit}</small>}
      </dd>
      <span className="text-xs leading-[18px] text-muted-foreground">{note}</span>
    </div>
  );
}

function niceCeil(value: number) {
  const power = 10 ** Math.floor(Math.log10(value));
  /* Every step divides evenly by 4, so the grid lines land on round values. */
  const step = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 4.8, 6, 8, 10].find((s) => s * power >= value) as number;
  return step * power;
}

/* MTTD and MTTR differ by an order of magnitude, so each gets its own chart and scale. */
function TrendChart({ points, metric, title }: { points: DayPoint[]; metric: Metric; title: string }) {
  const [ref, width] = useWidth<HTMLDivElement>(420);
  const [plotRef, room] = useHeight<HTMLDivElement>(168);
  const [hover, setHover] = useState<number | null>(null);

  /* Fills the room the layout gives it when the page fits the window, never squeezed below a readable size. */
  const height = Math.max(120, Math.round(room));
  const m = { top: 8, right: 8, bottom: 24, left: 52 };
  const targetKey = metric === 'mttd' ? 'mttdTarget' : 'mttrTarget';
  const top = niceCeil(Math.max(...points.map((p) => p[metric]), ...points.map((p) => p[targetKey])) * 1.08);
  const x = (i: number) => m.left + (i / Math.max(1, points.length - 1)) * (width - m.left - m.right);
  const y = (v: number) => m.top + (1 - v / top) * (height - m.top - m.bottom);
  const line = smoothPath(points.map((p, i) => [x(i), y(p[metric])]));
  const target = smoothPath(points.map((p, i) => [x(i), y(p[targetKey])]));
  const ticks = [0, 0.5, 1].map((t) => t * top);
  /* Date labels count back from today and need about 84px each ("10 Dec" plus a gap), so a narrow chart labels fewer days. */
  const step = (width - m.left - m.right) / Math.max(1, points.length - 1);
  const labelEvery = Math.max(1, Math.ceil(84 / step));
  const unit = (v: number) => (metric === 'mttd' ? `${Math.round(v)} min` : `${(v / 60).toFixed(v % 60 ? 1 : 0)} h`);
  const hovered = hover === null ? null : points[hover];
  const flip = hover !== null && x(hover) > width - 168;
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)))));
  };

  return (
    <div className="chart" ref={ref}>
      <div className="chart-head">
        <span className="chart-title">{title}</span>
        <span className="legend">
          <span>
            <i className="legend-line" />
            Average
          </span>
          <span>
            <i className="legend-line legend-dash" />
            SLA target
          </span>
        </span>
      </div>
      <div className="chart-plot" ref={plotRef}>
      <svg width={width} height={height} role="img" aria-label={`${title} daily average over ${plural(points.length, 'day')}, latest ${fmtMinutes(Math.round(points[points.length - 1][metric]))}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} className="chart-gridline" />
            <text x={m.left - 8} y={y(t) + 4} textAnchor="end" className="axis">
              {unit(t)}
            </text>
          </g>
        ))}
        {points.map(
          (p, i) =>
            (points.length - 1 - i) % labelEvery === 0 && (
              <text key={p.day} x={x(i)} y={height - 6} textAnchor={i === points.length - 1 ? 'end' : 'middle'} className="axis">
                {fmtDayMonth(p.day)}
              </text>
            ),
        )}
        <defs>
          <linearGradient id={`trend-${metric}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="area-top" />
            <stop offset="1" className="area-bottom" />
          </linearGradient>
        </defs>
        <path d={`${line}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#trend-${metric})`} />
        <path d={target} className="line-target" />
        <path d={line} className="line-main" pathLength={1} />
        {hover !== null && hovered && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={height - m.bottom} className="crosshair" />
            <circle cx={x(hover)} cy={y(hovered[metric])} r={4} className="point" />
          </g>
        )}
        <rect x={m.left} y={m.top} width={Math.max(0, width - m.left - m.right)} height={height - m.top - m.bottom} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      </div>
      {hovered && hover !== null && (
        <div className="tip" style={{ left: flip ? x(hover) - 12 : x(hover) + 12, top: 36, transform: flip ? 'translateX(-100%)' : undefined }}>
          <div className="mono muted">{fmtDate(hovered.day)}</div>
          <div className="tip-row">
            <span className="muted">Average</span>
            <span className="mono">{fmtMinutes(Math.round(hovered[metric] * 10) / 10)}</span>
          </div>
          <div className="tip-row">
            <span className="muted">Target</span>
            <span className="mono">{fmtMinutes(Math.round(hovered[targetKey]))}</span>
          </div>
        </div>
      )}
    </div>
  );
}
