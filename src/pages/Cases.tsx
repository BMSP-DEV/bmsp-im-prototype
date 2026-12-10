import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, ChevronUp, Columns3, Download, ListFilter, Maximize2, Minimize2, Plus, Search, X } from 'lucide-react';
import {
  fmtDayMonth,
  fmtMinutes,
  hasOpenLayer,
  isTyping,
  lettersOff,
  navigate,
  plural,
  SEVERITY_LABEL,
  SEVERITY_ORDER,
  SLA_BANDS,
  slaBand,
  slaOf,
  STATUS_LABEL,
  STATUS_ORDER,
  useMemory,
  useNow,
  useStored,
} from '../lib';
import { ANALYSTS, INCIDENTS, LOG_SOURCES, trendFor, weeklyCounts, type WeekPoint } from '../mock';
import { useStore } from '../store';
import { caseValue, fieldLabel, sharedLabel } from '../caseView';
import { DetectedCell, ExportModal, ictDateTime, rangeName, RangeButton, spanOf, spanText, within, type DateRange } from './CasesTools';
import { PageBar } from '../shell';
import { AddIncidentSheet } from '../case/AddIncident';
import { EmptyState, ICON, ICON_SM, IconTile, MultiMenu, ON, Person, SEV_TONE, SevTag, SlaCell, StatusTag, Tabs, TenantCell } from '../ui';
import { CountUp, SlaBands } from '../viz';
import type { Customer, Incident, Severity } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardHeader } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type View = 'all' | 'open' | 'waiting' | 'closed';
type SortKey = 'sla' | 'severity' | 'detected';

interface Condition {
  field: string;
  op: 'contains' | 'equals' | 'not' | 'starts';
  value: string;
}

const OPS: { id: Condition['op']; label: string }[] = [
  { id: 'contains', label: 'contains' },
  { id: 'equals', label: 'equals' },
  { id: 'not', label: 'does not equal' },
  { id: 'starts', label: 'starts with' },
];

interface Column {
  key: string;
  label: string;
  soc?: boolean;
  sort?: SortKey;
  optional?: boolean;
  /* Shown on the second line of another cell instead of as its own column. */
  sub?: boolean;
  className?: string;
  /* The stored field this column shows, so its head can take the customer's own name for it (caseView.ts). */
  field?: string;
  title?: string;
  /* claim is missing when this person cannot claim cases. */
  render: (inc: Incident, customer: Customer, now: number, claim: ((id: string) => void) | undefined, columns: string[]) => ReactNode;
}

/* A strip under the table head: selection, filters, conditions. Each holds still while a wide table scrolls sideways. */
const BAR = 'flex flex-none flex-wrap items-center gap-1.5 border-b px-4 py-2';

/* Without the checkbox column the sticky title column starts at the edge (styles.css leaves room for the box). */

const fieldValue = (inc: Incident, key: string) => inc.groups.flatMap((g) => g.items).find((i) => i.key === key)?.value ?? '';

/* The title's second line: log source and the Securonix No under the customer's own name for it. */
function TitleSub({ inc, customer, columns }: { inc: Incident; customer: Customer; columns: string[] }) {
  const parts: ReactNode[] = [];
  if (columns.includes('source')) parts.push(inc.logSource);
  if (columns.includes('securonix') && inc.securonixNo)
    parts.push(
      <span key="snx">
        {fieldLabel(customer, 'securonix_no', 'Securonix No')} <span className="font-mono">{inc.securonixNo}</span>
      </span>,
    );
  /* A phone has room for one quiet line, and the time column is gone there, so the line becomes the detected time. */
  return (
    <>
      <span className="truncate text-xs leading-[18px] text-muted-foreground max-md:hidden">
        {parts.map((p, i) => (
          <Fragment key={i}>
            {i > 0 && ' · '}
            {p}
          </Fragment>
        ))}
      </span>
      <span className="truncate font-mono text-xs leading-[18px] text-muted-foreground md:hidden">{ictDateTime(inc.detectedAt)} ICT</span>
    </>
  );
}

const COLUMNS: Column[] = [
  {
    key: 'title',
    label: 'Incident',
    className: 'cell-title',
    render: (inc, _c, _n, _claim, columns) => (
      <span className="flex min-w-0 items-center gap-3">
        <IconTile tone={inc.status === 'closed' ? 'gray' : SEV_TONE[inc.severity]} className="max-md:hidden">
          <AlertTriangle {...ICON} />
        </IconTile>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-baseline gap-2">
            {/* Titles take a second line before they lose their end; the full title is also the tooltip. */}
            <a
              className={cn(
                'line-clamp-2 min-w-0 text-sm leading-5 font-medium whitespace-normal text-foreground underline-offset-3 hover:underline',
                inc.status === 'closed' && 'font-normal text-ink-2',
              )}
              href={`#/case/${inc.id}`}
              title={inc.title}
              onClick={(e) => e.stopPropagation()}
            >
              {inc.title}
            </a>
            {columns.includes('id') && <span className="flex-none font-mono text-xs leading-[18px] text-muted-foreground max-md:hidden">{inc.id}</span>}
          </span>
          <TitleSub inc={inc} customer={_c} columns={columns} />
        </span>
      </span>
    ),
  },
  { key: 'id', label: 'Incident', sub: true, render: () => null },
  { key: 'source', label: 'Log source', sub: true, render: () => null },
  { key: 'securonix', label: 'Securonix No', field: 'securonix_no', sub: true, render: () => null },
  {
    key: 'customer',
    label: 'Customer',
    soc: true,
    className: 'col-customer',
    render: (inc, c, _n, _claim, columns) => <TenantCell customer={c} sub={columns.includes('department') ? c.departments.find((d) => d.id === inc.departmentId)?.name : undefined} />,
  },
  { key: 'department', label: 'Department', sub: true, render: () => null },
  { key: 'severity', label: 'Severity', sort: 'severity', render: (inc) => <SevTag severity={inc.severity} /> },
  { key: 'status', label: 'Status', className: 'col-status', render: (inc) => <StatusTag status={inc.status} /> },
  {
    key: 'assignee',
    label: 'Owner',
    soc: true,
    className: 'col-assignee',
    render: (inc, _c, _n, claim) =>
      inc.assignee ? (
        <Person name={inc.assignee} />
      ) : !claim ? (
        <span className="text-muted-foreground">Unassigned</span>
      ) : (
        <Button
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            claim(inc.id);
          }}
        >
          Assign to me
        </Button>
      ),
  },
  { key: 'partner', label: 'Partner', optional: true, render: (_inc, c) => <span className="text-ink-2">{c.partner}</span> },
  { key: 'src_ip', label: 'Source IP', field: 'src_ip', optional: true, render: (inc) => <span className="font-mono">{fieldValue(inc, 'src_ip')}</span> },
  { key: 'hostname', label: 'Hostname', field: 'hostname', optional: true, render: (inc) => <span className="font-mono">{fieldValue(inc, 'hostname')}</span> },
  { key: 'username', label: 'Username', field: 'username', optional: true, render: (inc) => <span className="font-mono">{fieldValue(inc, 'username')}</span> },
  { key: 'sla', label: 'SLA left', sort: 'sla', render: (inc, c, now) => <SlaCell inc={inc} customer={c} now={now} /> },
  {
    key: 'detected',
    label: 'Detected (ICT)',
    title: 'When the SIEM detected the incident, in ICT (UTC+7)',
    sort: 'detected',
    className: 'max-md:hidden',
    render: (inc) => <DetectedCell ts={inc.detectedAt} />,
  },
];

const DEFAULT_COLUMNS = COLUMNS.filter((c) => !c.optional).map((c) => c.key);

/* Every stored field can be filtered on, not just the ones shown in the table. */
const FIELD_CATALOG = [{ key: 'securonix_no', label: 'Securonix No' }, ...INCIDENTS[0].groups.flatMap((g) => g.items.map((i) => ({ key: i.key, label: i.label }))), { key: 'parsed_by', label: 'Parsed by' }];

function matches(inc: Incident, c: Condition) {
  const raw = c.field === 'parsed_by' ? inc.parsedBy : (caseValue(inc, c.field) ?? '');
  const value = raw.toLowerCase();
  const target = c.value.toLowerCase();
  if (c.op === 'equals') return value === target;
  if (c.op === 'not') return value !== target;
  if (c.op === 'starts') return value.startsWith(target);
  return value.includes(target);
}

const TREND_WIDTH = 232;
const TREND_HEIGHT = 44;

/* Eight weeks of new cases beside the overview. The number and the comparison say it in words; the line only shows the shape. */
function WeekTrend({ points }: { points: WeekPoint[] }) {
  const totals = points.map((p) => SEVERITY_ORDER.reduce((sum, s) => sum + p.counts[s], 0));
  const last = totals.length - 1;
  const diff = totals[last] - totals[last - 1];
  const max = Math.max(...totals);
  const min = Math.min(...totals);
  const from = fmtDayMonth(points[0].start);
  const compare = diff === 0 ? 'same as last week' : `${diff > 0 ? 'up' : 'down'} ${Math.abs(diff)} from last week`;
  /* The line runs from a little under the quietest week, so eight close weeks still show their shape. */
  const floor = min - Math.max(1, max - min) * 0.4;
  const step = (TREND_WIDTH - 8) / last;
  const x = (i: number) => 4 + i * step;
  const y = (n: number) => 5 + (1 - (n - floor) / (max - floor)) * (TREND_HEIGHT - 10);
  const line = totals.map((n, i) => `${x(i)},${y(n)}`).join(' ');
  return (
    <div className="ops-trend">
      <span className="trend-label">New incidents this week</span>
      <span className="trend-now">
        <b>{totals[last]}</b>
        {compare}
      </span>
      <svg className="trend-chart" width={TREND_WIDTH} height={TREND_HEIGHT} role="img" aria-label={`New incidents per week, ${points.length} weeks from ${from}. This week: ${plural(totals[last], 'incident')}, ${compare}.`}>
        <polygon points={`${x(0)},${TREND_HEIGHT} ${line} ${x(last)},${TREND_HEIGHT}`} className="trend-area" />
        <polyline points={line} className="trend-stroke" />
        <circle cx={x(last)} cy={y(totals[last])} r={3.5} className="trend-dot" />
        {/* The line carries no scale, so each week answers with its own count when pointed at. */}
        {totals.map((n, i) => (
          <rect key={points[i].start} x={x(i) - step / 2} width={step} height={TREND_HEIGHT} fill="transparent">
            <title>{`${i === last ? 'This week' : `Week of ${fmtDayMonth(points[i].start)}`}: ${plural(n, 'incident')}`}</title>
          </rect>
        ))}
      </svg>
      <span className="trend-axis" aria-hidden="true">
        <span>{from}</span>
        <span>This week</span>
      </span>
    </div>
  );
}

export function CasesPage() {
  const { visible, myCustomers: customers, customerOf, role, me, scopeIds, updateIncident, toast, flashId, can } = useStore();
  const now = useNow(1000);
  const [view, setView] = useMemory<View>('cases:view', 'all');
  const [text, setText] = useMemory('cases:text', '');
  const [customerIds, setCustomerIds] = useMemory<string[]>('cases:customers', []);
  const [sev, setSev] = useMemory<string[]>('cases:sev', []);
  const [statuses, setStatuses] = useMemory<string[]>('cases:status', []);
  const [sources, setSources] = useMemory<string[]>('cases:source', []);
  const [assignees, setAssignees] = useMemory<string[]>('cases:assignee', []);
  const [conditions, setConditions] = useMemory<Condition[]>('cases:conditions', []);
  const [range, setRange] = useMemory<DateRange | null>('cases:range', null);
  const [exporting, setExporting] = useState<null | { list: Incident[]; selected: boolean }>(null);
  const [sort, setSort] = useMemory<{ key: SortKey; dir: 1 | -1 }>('cases:sort', { key: 'sla', dir: 1 });
  const [columns, setColumns] = useStored<string[]>(`case-columns-v4:${role}`, DEFAULT_COLUMNS);
  const [compact, setCompact] = useStored('cases-hero-compact', false);
  const [picked, setPicked] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [deepOpen, setDeepOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const keyboardMoved = useRef(false);

  const isSoc = role === 'soc';
  const canClaim = isSoc && can('cases', 'edit');
  /* Adding and importing cases. Export is a read: everyone who sees the list may take it with them. */
  const canManage = isSoc && can('cases', 'manage');
  const q = text.trim().toLowerCase();
  const ids = scopeIds;
  const idsKey = ids.join(',');
  const weeks = useMemo(() => weeklyCounts(ids), [idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const mttr = useMemo(() => {
    const points = trendFor(ids, 14);
    return points.reduce((sum, p) => sum + p.mttr, 0) / points.length;
  }, [idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewTest: Record<View, (i: Incident) => boolean> = {
    all: () => true,
    open: (i) => i.status !== 'closed',
    waiting: (i) => i.status === 'waiting',
    closed: (i) => i.status === 'closed',
  };

  /* The detected-time range narrows everything below it: the overview, the tab counts and the list. */
  const span = range ? spanOf(range, now) : null;
  const ranged = span ? visible.filter((i) => within(i.detectedAt, span)) : visible;
  const open = ranged.filter(viewTest.open);
  const levels = open.map((i) => slaOf(i, customerOf(i.customerId), now).level);
  const breached = levels.filter((l) => l === 'bad').length;
  const near = levels.filter((l) => l === 'warn').length;

  const rows = ranged
    .filter(viewTest[view])
    .filter((i) => !customerIds.length || customerIds.includes(i.customerId))
    .filter((i) => !sev.length || sev.includes(i.severity))
    .filter((i) => !statuses.length || statuses.includes(i.status))
    .filter((i) => !sources.length || sources.includes(i.logSource))
    .filter((i) => !assignees.length || assignees.includes(i.assignee ?? 'none'))
    .filter((i) => conditions.every((c) => matches(i, c)))
    .filter((i) => {
      if (!q) return true;
      const c = customerOf(i.customerId);
      return [i.id, i.securonixNo ?? '', i.title, c.code, c.name, ...i.groups.flatMap((g) => g.items.map((f) => f.value ?? ''))].join(' ').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const rank = (inc: Incident) => {
        if (sort.key === 'sla') {
          const s = slaOf(inc, customerOf(inc.customerId), now);
          return inc.closedAt ? 9e14 - inc.closedAt / 1e4 : slaBand(s) * 1e14 + s.remaining;
        }
        if (sort.key === 'severity') return SEVERITY_ORDER.indexOf(inc.severity);
        return -inc.detectedAt;
      };
      return (rank(a) - rank(b)) * sort.dir;
    });

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(0, rows.length - 1)));
  }, [rows.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey) return;
      const letters = !lettersOff();
      if (letters && (e.code === 'KeyJ' || e.code === 'KeyK')) keyboardMoved.current = true;
      if (letters && e.code === 'KeyJ') setCursor((c) => Math.min(c + 1, rows.length - 1));
      if (letters && e.code === 'KeyK') setCursor((c) => Math.max(c - 1, 0));
      /* A focused button or link handles its own Enter; the shortcut is only for the row under the cursor. */
      const onControl = (e.target as HTMLElement | null)?.closest('a, button, [role="button"], [role="tab"], [role="switch"]');
      if (e.key === 'Enter' && rows[cursor] && !onControl) navigate(`/case/${rows[cursor].id}`);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rows, cursor]);

  useEffect(() => {
    if (!keyboardMoved.current) return;
    keyboardMoved.current = false;
    document.querySelector('tr.is-cursor')?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  /* Column heads take a customer's own field name when every customer in view shares it, e.g. WB for a customer account. */
  const scoped = customers.filter((c) => ids.includes(c.id));
  const shownColumns = COLUMNS.filter((c) => !c.sub && columns.includes(c.key) && (isSoc || !c.soc));
  const rowBands = rows.map((inc) => (inc.closedAt ? -1 : slaBand(slaOf(inc, customerOf(inc.customerId), now))));
  const showBands = sort.key === 'sla' && sort.dir === 1 && new Set(rowBands).size > 1;

  const claim = (id: string) => {
    const before = rows.find((r) => r.id === id);
    updateIncident(id, (inc) => ({ ...inc, assignee: me.name, status: inc.status === 'new' ? 'investigating' : inc.status }), 'Assigned to self');
    toast('Assigned to you', before ? () => updateIncident(id, () => before) : undefined);
  };

  /* The other filters in words, for the export dialog. */
  const filterWords = [
    view !== 'all' ? `${{ open: 'Open', waiting: 'Waiting', closed: 'Closed', all: 'All' }[view]} tab` : '',
    customerIds.length ? `Customer: ${customerIds.map((id) => customerOf(id).code).join(', ')}` : '',
    sev.length ? `Severity: ${sev.map((x) => SEVERITY_LABEL[x as Severity]).join(', ')}` : '',
    statuses.length ? `Status: ${statuses.map((x) => STATUS_LABEL[x as keyof typeof STATUS_LABEL]).join(', ')}` : '',
    sources.length ? `Log source: ${sources.join(', ')}` : '',
    assignees.length ? `Owner: ${assignees.map((a) => (a === 'none' ? 'Unassigned' : a)).join(', ')}` : '',
    conditions.length ? plural(conditions.length, 'advanced condition') : '',
    q ? `Search “${text.trim()}”` : '',
  ].filter(Boolean);

  const clearFilters = () => {
    setCustomerIds([]);
    setSev([]);
    setStatuses([]);
    setSources([]);
    setAssignees([]);
    setConditions([]);
    setRange(null);
    setText('');
  };
  const filterCount = customerIds.length + sev.length + statuses.length + sources.length + assignees.length + conditions.length;
  const filtered = filterCount > 0 || q !== '' || range !== null;
  const allPicked = rows.length > 0 && rows.every((r) => picked.includes(r.id));
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const countBy = (s: Severity) => open.filter((i) => i.severity === s).length;

  return (
    <>
      <PageBar title="Incidents" meta={<span className="font-mono text-sm text-muted-foreground">{visible.length}</span>}>
        <Button variant="outline" aria-pressed={compact} onClick={() => setCompact(!compact)}>
          {compact ? <Maximize2 {...ICON} className="text-muted-foreground" /> : <Minimize2 {...ICON} className="text-muted-foreground" />}
          {compact ? 'Expand overview' : 'Collapse overview'}
        </Button>
        {canManage && (
          <Button onClick={() => setAdding(true)}>
            <Plus {...ICON} />
            Add incident
          </Button>
        )}
      </PageBar>
    <div className="page page-cases">
      {/* The overview: the risk count and its context on one line, the SLA bands under it, the weekly trend beside both. Collapsed, only the line stays. */}
      <div className="cases-hero">
        <section className={`ops-hero ${compact ? 'is-compact' : ''}`} aria-label="Incident overview">
          <div className="ops-main">
            <div className="ops-head">
              <div className="ops-risk">
                <span className="ops-fig">
                  <CountUp value={breached + near} />
                </span>
                <span className="ops-risk-text">
                  <span className="ops-label">SLA breached or near breach</span>
                  {/* Shown when the bands are not: collapsed, and on a phone. The counts take the list's SLA colours. */}
                  <span className="ops-sub" title="Near breach means under a quarter of the SLA time is left.">
                    Breached <b className={breached ? 'ops-bad' : undefined}>{breached}</b> · Near breach <b className={near ? 'ops-warn' : undefined}>{near}</b>
                  </span>
                </span>
              </div>
              <dl className="ops-mini">
                <div>
                  <dt>Open</dt>
                  <dd>
                    <CountUp value={open.length} />
                  </dd>
                </div>
                <div>
                  <dt>Critical</dt>
                  <dd>
                    <CountUp value={countBy('critical')} />
                  </dd>
                </div>
                <div title={`Last 14 days, excluding time waiting for the customer: ${fmtMinutes(Math.round(mttr))}`}>
                  <dt>Avg MTTR</dt>
                  <dd>
                    <CountUp value={mttr / 60} decimals={1} />
                    <small> h</small>
                  </dd>
                </div>
              </dl>
            </div>
            {!compact && <SlaBands incidents={ranged} customers={customers.filter((c) => ids.includes(c.id))} now={now} />}
          </div>
          {!compact && <WeekTrend points={weeks} />}
        </section>
      </div>

      <Card variant="pane" className="cases-card gap-0 py-0" role="region" aria-label="Incident list">
        <CardHeader className="cases-head z-[13] flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-b px-4 pt-1 [.border-b]:pb-0">
          <Tabs
            className="min-w-0 max-w-full"
            listClassName="max-w-full overflow-x-auto overflow-y-hidden border-b-0"
            panelId="cases-table"
            tabs={[
              { id: 'open', label: 'Open', count: open.length },
              { id: 'waiting', label: isSoc || !can('cases', 'edit') ? 'Waiting for customer' : 'Waiting for you', count: ranged.filter(viewTest.waiting).length },
              { id: 'closed', label: 'Closed', count: ranged.filter(viewTest.closed).length },
              { id: 'all', label: 'All', count: ranged.length },
            ]}
            value={view}
            onChange={(v) => {
              setView(v);
              setCursor(0);
              setPicked([]);
            }}
          />
          <CardAction className="self-end pb-1.5 max-md:w-full max-md:flex-wrap">
            <label className="sr-only" htmlFor="case-text">
              Search incidents
            </label>
            <InputGroup className="w-[220px] max-[1100px]:w-40 max-md:w-full pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="case-text" placeholder="Search incidents, IP, hash" value={text} onChange={(e) => setText(e.target.value)} />
            </InputGroup>
            <RangeButton range={range} onChange={setRange} now={now} />
            <Button variant="outline" className={cn((filtersOpen || filterCount > 0) && ON)} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
              <ListFilter {...ICON_SM} className="text-muted-foreground" />
              Filters
              {filterCount > 0 && <span className="font-mono text-xs">{filterCount}</span>}
            </Button>
            <ColumnMenu columns={columns} setColumns={setColumns} />
            <Button variant="outline" onClick={() => setExporting({ list: rows, selected: false })}>
              <Download {...ICON_SM} className="text-muted-foreground" />
              Export
            </Button>
          </CardAction>
        </CardHeader>

        {picked.length > 0 && (
          <div className={cn(BAR, 'z-[12] bg-surface-2')} role="group" aria-label="Selected incidents">
            <span className="mr-1 text-[13px]">
              <span className="font-mono">{picked.length}</span> selected
            </span>
            {canClaim && (
              <Button variant="outline" size="sm"
                onClick={() => {
                  picked.forEach((id) => updateIncident(id, (inc) => ({ ...inc, assignee: me.name, status: inc.status === 'new' ? 'investigating' : inc.status }), 'Assigned to self'));
                  toast(`Assigned ${plural(picked.length, 'incident')} to you`);
                  setPicked([]);
                }}
              >
                Assign all to me
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setExporting({ list: rows.filter((r) => picked.includes(r.id)), selected: true })}>
              Export selected
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPicked([])}>
              Clear
            </Button>
          </div>
        )}

        {filtersOpen && (
          <div className={cn(BAR, 'z-[12] bg-surface-2')}>
            {isSoc && <MultiMenu label="Customer" selected={customerIds} onChange={setCustomerIds} options={customers.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))} />}
            <MultiMenu label="Severity" selected={sev} onChange={setSev} options={SEVERITY_ORDER.map((s) => ({ value: s, label: SEVERITY_LABEL[s] }))} />
            <MultiMenu label="Status" selected={statuses} onChange={setStatuses} options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
            <MultiMenu label="Log source" selected={sources} onChange={setSources} options={LOG_SOURCES.map((s) => ({ value: s, label: s }))} />
            {isSoc && <MultiMenu label="Owner" selected={assignees} onChange={setAssignees} options={[{ value: 'none', label: 'Unassigned' }, ...ANALYSTS.map((a) => ({ value: a, label: a }))]} />}
            <Button variant="outline" size="sm" className={cn((deepOpen || conditions.length > 0) && ON)} aria-expanded={deepOpen} onClick={() => setDeepOpen(!deepOpen)}>
              Advanced filters
              {conditions.length > 0 && <span className="font-mono text-xs">{conditions.length}</span>}
            </Button>
            {filtered && (
              <Button variant="link" size="inline" className="ml-1" onClick={clearFilters}>
                Clear all
              </Button>
            )}
          </div>
        )}

        {filtersOpen && deepOpen && (
          <DeepFilter
            conditions={conditions}
            onApply={(c) => {
              setConditions(c);
              setDeepOpen(false);
            }}
          />
        )}

        {range && (
          <div className={cn(BAR, 'z-[11] gap-2')} aria-label="Detected time range" role="group">
            <Badge variant="secondary" className="h-auto min-h-7 gap-1.5 rounded-md py-0.5 pr-0.5 pl-2 text-[13px] font-normal whitespace-normal" title="Both ends are included, to the minute">
              <span className="text-muted-foreground">Detected</span>
              {span ? <span className="font-mono">{spanText(span)}</span> : <span className="text-bad">Range is not valid</span>}
              {range.preset !== 'custom' && <span className="text-muted-foreground">· {rangeName(range)}</span>}
              <Button variant="ghost" size="icon-xs" className="flex-none text-muted-foreground hover:bg-line" aria-label="Remove the date range" onClick={() => setRange(null)}>
                <X />
              </Button>
            </Badge>
            <span className="text-xs text-muted-foreground">Both ends included</span>
          </div>
        )}

        {conditions.length > 0 && !deepOpen && (
          <div className={cn(BAR, 'z-[11] gap-2')} aria-label="Advanced conditions" role="group">
            {conditions.map((c, i) => (
              <Badge variant="secondary" className="h-7 gap-1.5 rounded-md py-0 pr-0.5 pl-2 text-[13px] font-normal" key={`${c.field}-${i}`}>
                <span className="text-muted-foreground">{FIELD_CATALOG.find((f) => f.key === c.field)?.label}</span>
                <span className="text-muted-foreground">{OPS.find((o) => o.id === c.op)?.label}</span>
                <span className="font-mono">{c.value}</span>
                <Button variant="ghost" size="icon-xs" className="text-muted-foreground hover:bg-line" aria-label="Remove this condition" onClick={() => setConditions(conditions.filter((_, j) => j !== i))}>
                  <X />
                </Button>
              </Badge>
            ))}
          </div>
        )}

        <div className="cases-scroll" id="cases-table" role="tabpanel" aria-labelledby={`cases-table-tab-${view}`}>
          {/* The page or this box scrolls, not the shadcn table container, so the header row sticks to it. */}
          <Table className="tbl-cases" containerClassName="contents">
            <TableHeader>
              <TableRow>
                <TableHead className="cell-check w-10 max-md:hidden md:z-[11]">
                  <Checkbox aria-label="Select all" checked={allPicked} onCheckedChange={() => setPicked(allPicked ? [] : rows.map((r) => r.id))} />
                </TableHead>
                {shownColumns.map((col) => (
                  <TableHead
                    key={col.key}
                    className={cn(col.className, col.key === 'title' && 'max-md:pl-4 md:z-[11]')}
                    aria-sort={sort.key === col.sort ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                    title={col.title}
                  >
                    {col.sort ? (
                      <Button variant="ghost" size="xs" className="-ml-2 gap-1 font-medium text-muted-foreground hover:text-foreground" onClick={() => toggleSort(col.sort as SortKey)}>
                        {col.label}
                        {sort.key === col.sort && (sort.dir === 1 ? <ChevronUp /> : <ChevronDown />)}
                      </Button>
                    ) : col.field ? (
                      sharedLabel(scoped, col.field)
                    ) : (
                      col.label
                    )}
                  </TableHead>
                ))}
                <TableHead className="cell-chevron w-8" aria-label="Open incident" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((inc, index) => {
                const customer = customerOf(inc.customerId);
                const band = rowBands[index];
                return (
                  <Fragment key={inc.id}>
                    {showBands && band !== rowBands[index - 1] && (
                      <TableRow className="band-row hover:bg-transparent">
                        <TableCell
                          colSpan={shownColumns.length + 2}
                          className={cn(
                            'sticky top-[38px] z-10 h-7 bg-surface-2 text-xs font-medium text-ink-2',
                            band >= 0 && SLA_BANDS[band].tone === 'bad' && 'text-bad',
                            band >= 0 && SLA_BANDS[band].tone === 'warn' && 'text-warn',
                          )}
                        >
                          <span className="sticky left-4 inline-block">
                            {band >= 0 ? SLA_BANDS[band].label : 'Closed'}
                            <span className="ml-2 font-mono font-normal text-muted-foreground">{rowBands.filter((b) => b === band).length}</span>
                          </span>
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow
                      className={cn('cursor-pointer', index === cursor && 'is-cursor', inc.id === flashId && 'is-flash')}
                      data-state={picked.includes(inc.id) ? 'selected' : undefined}
                      onClick={() => navigate(`/case/${inc.id}`)}
                      onMouseEnter={() => setCursor(index)}
                      onFocus={() => setCursor(index)}
                    >
                      <TableCell className="cell-check h-[60px] w-10 max-md:hidden" onClick={(e) => e.stopPropagation()}>
                        <Checkbox aria-label={`Select ${inc.id}`} checked={picked.includes(inc.id)} onCheckedChange={() => setPicked((list) => (list.includes(inc.id) ? list.filter((v) => v !== inc.id) : [...list, inc.id]))} />
                      </TableCell>
                      {shownColumns.map((col) => (
                        <TableCell key={col.key} className={cn('h-[60px]', col.className, col.key === 'title' && 'max-md:pl-4')}>
                          {col.render(inc, customer, now, canClaim ? claim : undefined, columns)}
                        </TableCell>
                      ))}
                      <TableCell className="cell-chevron h-[60px] w-8">
                        <ChevronRight {...ICON} className="text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
          {rows.length === 0 && (
            <EmptyState title="No incidents match these filters">
              {filtered && (
                <Button variant="link" size="inline" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </EmptyState>
          )}
        </div>
      </Card>
      {exporting && <ExportModal list={exporting.list} selected={exporting.selected} range={range} now={now} filters={filterWords} onClose={() => setExporting(null)} />}
      {canManage && adding && <AddIncidentSheet onClose={() => setAdding(false)} />}
    </div>
    </>
  );
}

function ColumnMenu({ columns, setColumns }: { columns: string[]; setColumns: (c: string[]) => void }) {
  const { role, myCustomers } = useStore();
  const toggleable = COLUMNS.filter((c) => (role === 'soc' || !c.soc) && c.key !== 'sla' && c.key !== 'title');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <Columns3 {...ICON_SM} className="text-muted-foreground" />
          Columns
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Shown columns · saved per user</DropdownMenuLabel>
        {toggleable.map((c) => (
          <DropdownMenuCheckboxItem
            key={c.key}
            checked={columns.includes(c.key)}
            onCheckedChange={() => setColumns(columns.includes(c.key) ? columns.filter((k) => k !== c.key) : [...columns, c.key])}
            onSelect={(e) => e.preventDefault()}
          >
            {c.field ? sharedLabel(myCustomers, c.field) : c.label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setColumns(DEFAULT_COLUMNS)}>Reset to default</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DeepFilter({ conditions, onApply }: { conditions: Condition[]; onApply: (c: Condition[]) => void }) {
  const blank: Condition = { field: 'src_ip', op: 'contains', value: '' };
  const [rows, setRows] = useState(conditions.length ? conditions : [blank]);
  const set = (i: number, patch: Partial<Condition>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <section className="z-[11] flex flex-none flex-col gap-2 border-b bg-surface-2 px-4 py-3" aria-label="Advanced filters">
      <p className="text-xs leading-[18px] text-muted-foreground">Search any field stored in the database. All conditions must match.</p>
      {rows.map((row, i) => (
        <div className="grid grid-cols-[200px_136px_minmax(0,360px)_32px] items-center gap-2 max-md:grid-cols-[minmax(0,1fr)_32px] max-md:[&>:nth-child(-n+2)]:col-span-full" key={i}>
          <NativeSelect wrapperClassName="w-full" aria-label="Field" value={row.field} onChange={(e) => set(i, { field: e.target.value })}>
            {FIELD_CATALOG.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect wrapperClassName="w-full" aria-label="Condition" value={row.op} onChange={(e) => set(i, { op: e.target.value as Condition['op'] })}>
            {OPS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
          <Input className="font-mono" aria-label="Value" value={row.value} onChange={(e) => set(i, { value: e.target.value })} placeholder="Value" />
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Delete condition" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
            <X {...ICON} />
          </Button>
        </div>
      ))}
      <div className="flex items-center gap-4">
        <Button variant="link" size="inline" onClick={() => setRows([...rows, blank])}>
          Add condition
        </Button>
        <Button onClick={() => onApply(rows.filter((r) => r.value.trim()))}>
          Apply filters
        </Button>
      </div>
    </section>
  );
}
