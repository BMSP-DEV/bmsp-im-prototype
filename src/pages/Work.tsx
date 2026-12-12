import { Fragment, useEffect, useState } from 'react';
import { ArrowLeft, Hourglass, ListFilter, MailQuestion, MailX, Plus, Search, UserCheck, X } from 'lucide-react';
import { AddIncidentSheet } from '../case/AddIncident';
import { CasePanel } from '../case/CasePanel';
import { fmtClock, hasOpenLayer, isTyping, lettersOff, navigate, plural, replaceRoute, SEVERITY_LABEL, SEVERITY_ORDER, SLA_BANDS, slaBand, slaOf, STATUS_LABEL, STATUS_ORDER, useMemory, useNow } from '../lib';
import { needsAction } from '../sends';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { EmptyState, ICON, ICON_SM, Keycap, ON, SevTag } from '../ui';
import type { Customer, Incident, SendState, Status } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';

type View = 'open' | 'mine' | 'unassigned' | 'risk' | 'waiting' | 'closed';

/* An SLA filter value: the clock's level, or none for a case without an SLA time. */
type SlaPick = 'bad' | 'warn' | 'ok' | 'none';
const SLA_PICKS: SlaPick[] = ['bad', 'warn', 'ok', 'none'];
const SLA_PICK_LABEL: Record<SlaPick, string> = { bad: SLA_BANDS[0].label, warn: SLA_BANDS[1].label, ok: SLA_BANDS[2].label, none: 'No SLA data' };
/* The assignee filter's value for a case no one has. */
const UNASSIGNED = 'none';

type Facet = 'severities' | 'statuses' | 'assignees' | 'customers' | 'sla';
type FacetDef = { id: Facet; label: string; picked: string[]; toggle: (value: string) => void; options: { value: string; label: string; count: number }[] };

export function WorkPage({ caseId }: { caseId?: string }) {
  const { visible, customers, customerOf, role, me, scope, updateIncident, toast, sends, can } = useStore();
  const now = useNow(1000);
  const [view, setView] = useMemory<View>('work:view', 'open');
  const [text, setText] = useMemory<string>('work:text', '');
  const [severities, setSeverities] = useMemory<string[]>('work:severity', []);
  const [statuses, setStatuses] = useMemory<string[]>('work:status', []);
  const [assignees, setAssignees] = useMemory<string[]>('work:assignee', []);
  const [customerIds, setCustomerIds] = useMemory<string[]>('work:customers', []);
  const [slaPicks, setSlaPicks] = useMemory<string[]>('work:sla', []);
  const isSoc = role === 'soc';
  /* Claiming and sending are SOC work that needs cases edit; the A and S shortcuts follow the same rule. */
  const canWork = isSoc && can('cases', 'edit');
  /* IM-01 is filed under the Queue: the same Add incident sheet as the Incidents page. */
  const canAdd = isSoc && can('cases', 'manage');
  const [adding, setAdding] = useState(false);

  const levelOf = (inc: Incident) => slaOf(inc, customerOf(inc.customerId), now).level;
  const tests: Record<View, (i: Incident) => boolean> = {
    open: (i) => i.status !== 'closed',
    mine: (i) => i.status !== 'closed' && i.assignee === me.name,
    unassigned: (i) => i.status !== 'closed' && !i.assignee,
    risk: (i) => i.status !== 'closed' && (levelOf(i) === 'bad' || levelOf(i) === 'warn'),
    waiting: (i) => i.status === 'waiting',
    closed: (i) => i.status === 'closed',
  };

  const views: { id: View; label: string; short: string }[] = isSoc
    ? [
        { id: 'open', label: 'All open', short: 'Open' },
        { id: 'mine', label: 'My incidents', short: 'Mine' },
        { id: 'unassigned', label: 'Unassigned', short: 'Unassigned' },
        { id: 'risk', label: 'SLA breached or near breach', short: 'SLA risk' },
        { id: 'waiting', label: 'Waiting for customer', short: 'Waiting' },
        { id: 'closed', label: 'Closed', short: 'Closed' },
      ]
    : [
        { id: 'open', label: 'All open', short: 'Open' },
        can('cases', 'edit') ? { id: 'waiting', label: 'Waiting for you', short: 'Your turn' } : { id: 'waiting', label: 'Waiting for customer', short: 'Waiting' },
        { id: 'closed', label: 'Closed', short: 'Closed' },
      ];

  /* The queue's own filters narrow this list only. Which customers the whole app looks at is the sidebar's choice,
     so the filter offers those customers, and a pick the sidebar has since left out no longer counts. */
  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const pickedCustomers = isSoc ? customerIds.filter((id) => inView.some((c) => c.id === id)) : [];
  const slaPickOf = (i: Incident): SlaPick => (customerOf(i.customerId)?.sla[i.severity] ? levelOf(i) : 'none') as SlaPick;
  const assigneeOf = (i: Incident) => i.assignee ?? UNASSIGNED;
  const picked: Record<Facet, string[]> = { severities, statuses, assignees, customers: pickedCustomers, sla: slaPicks };
  const setters: Record<Facet, (next: string[]) => void> = { severities: setSeverities, statuses: setStatuses, assignees: setAssignees, customers: setCustomerIds, sla: setSlaPicks };
  /* Every typed word must appear in what the card shows: number, title, customer, status, severity, who has it. */
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const matchesText = (i: Incident) => {
    if (!words.length) return true;
    const c = customerOf(i.customerId);
    const shown = [i.id, i.securonixNo ?? '', i.title, c?.code ?? '', c?.name ?? '', STATUS_LABEL[i.status], SEVERITY_LABEL[i.severity], i.assignee ?? 'Unassigned'].join(' ').toLowerCase();
    return words.every((w) => shown.includes(w));
  };
  /* The statuses of a view's stage: open work, or closed. A view of one status has nothing to pick. */
  const stageStatuses = (v: View) => STATUS_ORDER.filter((st: Status) => (st === 'closed') === (v === 'closed') && (v !== 'waiting' || st === 'waiting'));
  /* Which facets a view offers. A pick counts only where its facet is offered, so a choice the panel
     cannot show (a status of open work in Closed, say) never empties a view without a chip to say why. */
  const offers = (v: View): Record<Facet, boolean> => ({
    severities: true,
    statuses: stageStatuses(v).length > 1,
    assignees: isSoc && v !== 'mine' && v !== 'unassigned',
    customers: isSoc && inView.length > 1,
    sla: v !== 'closed' && visible.some((i) => tests[v](i) && slaPickOf(i) !== 'none'),
  });
  const offersByView = new Map<View, Record<Facet, boolean>>();
  const offersOf = (v: View) => offersByView.get(v) ?? offersByView.set(v, offers(v)).get(v)!;
  const offered = offersOf(view);
  /* `except` leaves one facet out, to count that facet's own choices. */
  const matchesFilters = (i: Incident, v: View = view, except?: Facet) => {
    const on = offersOf(v);
    const pass = (facet: Facet, value: string) => facet === except || !on[facet] || !picked[facet].length || picked[facet].includes(value);
    return matchesText(i) && pass('severities', i.severity) && pass('statuses', i.status) && pass('assignees', assigneeOf(i)) && pass('customers', i.customerId) && pass('sla', slaPickOf(i));
  };
  const pickedCount = (Object.keys(picked) as Facet[]).reduce((n, f) => n + (offered[f] ? picked[f].length : 0), 0);
  const filtered = pickedCount > 0 || words.length > 0;
  const clearFilters = () => {
    setText('');
    for (const set of Object.values(setters)) set([]);
  };

  /* The Filter panel's choices for this view, each with how many cases it would show with the other filters as they are. */
  const inThisView = visible.filter(tests[view]);
  const count = (facet: Facet, of: (i: Incident) => string, value: string) => inThisView.filter((i) => of(i) === value && matchesFilters(i, view, facet)).length;
  const facet = (id: Facet, label: string, options: { value: string; label: string }[], of: (i: Incident) => string): FacetDef => ({
    id,
    label,
    picked: picked[id],
    toggle: (value) => setters[id](picked[id].includes(value) ? picked[id].filter((v) => v !== value) : [...picked[id], value]),
    options: options.map((o) => ({ ...o, count: count(id, of, o.value) })),
  });
  const facets: FacetDef[] = [facet('severities', 'Severity', SEVERITY_ORDER.map((v) => ({ value: v, label: SEVERITY_LABEL[v] })), (i) => i.severity)];
  if (offered.statuses) facets.push(facet('statuses', 'Status', stageStatuses(view).map((v) => ({ value: v, label: STATUS_LABEL[v] })), (i) => i.status));
  /* People as they appear in the view (or are picked), me first. Not in the views that are already about who has it. */
  if (offered.assignees) {
    const people = new Set([...inThisView.flatMap((i) => (i.assignee ? [i.assignee] : [])), ...assignees.filter((a) => a !== UNASSIGNED)]);
    const others = [...people].filter((n) => n !== me.name).sort((a, b) => a.localeCompare(b));
    const options = [...(people.has(me.name) ? [{ value: me.name, label: 'Me' }] : []), { value: UNASSIGNED, label: 'Unassigned' }, ...others.map((n) => ({ value: n, label: n }))];
    facets.push(facet('assignees', 'Assigned to', options, assigneeOf));
  }
  /* With one customer in view there is nothing to pick between. */
  if (offered.customers) facets.push(facet('customers', 'Customer', inView.map((c) => ({ value: c.id, label: c.name })), (i) => i.customerId));
  if (offered.sla) facets.push(facet('sla', 'SLA', SLA_PICKS.map((v) => ({ value: v, label: SLA_PICK_LABEL[v] })), slaPickOf));
  const chips = facets.flatMap((f) => f.picked.map((value) => ({ key: `${f.id}:${value}`, facet: f.label, label: f.options.find((o) => o.value === value)?.label ?? value, remove: () => f.toggle(value) })));

  const bandedRows = visible
    .filter(tests[view])
    .filter((i) => matchesFilters(i))
    .map((inc) => {
      const s = slaOf(inc, customerOf(inc.customerId), now);
      return { inc, band: slaBand(s), remaining: s.remaining };
    });
  const sorted =
    view === 'closed'
      ? [...bandedRows].sort((a, b) => (b.inc.closedAt ?? 0) - (a.inc.closedAt ?? 0))
      : [...bandedRows].sort((a, b) => a.band - b.band || a.remaining - b.remaining);
  const rows = sorted.map((r) => r.inc);
  const showBands = view !== 'closed' && new Set(sorted.map((r) => r.band)).size > 1;

  const position = caseId ? rows.findIndex((r) => r.id === caseId) : -1;
  const firstId = rows[0]?.id;

  /* On a wide screen the first case is already open, so the panel is never empty. */
  useEffect(() => {
    if (!caseId && firstId && window.matchMedia('(min-width: 768px)').matches) replaceRoute(`/work/${firstId}`);
  }, [caseId, firstId]);

  useEffect(() => {
    if (caseId) document.getElementById(`qi-${caseId}`)?.scrollIntoView({ block: 'nearest' });
  }, [caseId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff()) return;
      const step = e.code === 'KeyJ' ? 1 : e.code === 'KeyK' ? -1 : 0;
      if (!step || !rows.length) return;
      const next = rows[position < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, position + step))];
      if (next) replaceRoute(`/work/${next.id}`);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rows, position]);

  const claim = (inc: Incident) => {
    const before = inc;
    updateIncident(inc.id, (x) => ({ ...x, assignee: me.name, status: x.status === 'new' ? 'investigating' : x.status }), 'Assigned to self');
    toast('Assigned to you', () => updateIncident(inc.id, () => before));
  };

  /* The open mail of each case, for the marker on its card. The send log is empty for a customer. */
  const mailOf = new Map(sends.filter(needsAction).map((s) => [s.incidentId, s.state]));

  const anyBreached = visible.some((i) => i.status !== 'closed' && levelOf(i) === 'bad');

  const addButton = canAdd && (
    <Button onClick={() => setAdding(true)} title="Add incident" className="max-md:px-2.5">
      <Plus {...ICON} />
      {/* A phone's page bar also carries the breadcrumb and bell, so the button keeps only its icon there. */}
      <span className="max-md:sr-only">Add incident</span>
    </Button>
  );

  return (
    <>
      {caseId ? <PageBar title={caseId} crumbs={[{ label: 'Queue', href: '#/work' }]}>{addButton}</PageBar> : <PageBar title="Queue">{addButton}</PageBar>}
      {adding && <AddIncidentSheet onClose={() => setAdding(false)} onCreated={(id) => navigate(`/work/${id}`)} />}
    <div className={`work ${caseId ? 'has-case' : ''}`}>
      {/* On a phone the open case takes the whole screen, so the queue steps aside. */}
      <Card variant="pane" role="region" aria-label="Queue" className="queue min-h-0 gap-0 overflow-hidden border-r py-0 max-md:border-r-0 max-md:in-[.has-case]:hidden">
        <h2 className="visually-hidden">{views.find((v) => v.id === view)?.label}</h2>
        {/* Views lead with the number: how much work is in each pile comes before its name. */}
        <TabsRoot value={view} onValueChange={(v) => setView(v as View)} className="flex-none gap-0">
          <TabsList variant="line" aria-label="Views" className="w-full justify-start gap-0 rounded-none border-b p-0 pr-1 pl-2 group-data-[orientation=horizontal]/tabs:h-auto max-[1100px]:pl-[11px]">
            {views.map((v) => {
              const count = visible.filter(tests[v.id]).filter((i) => matchesFilters(i, v.id)).length;
              const tone = v.id === 'risk' && count > 0 ? (anyBreached ? 'text-bad' : 'text-warn') : 'text-foreground';
              return (
                <TabsTrigger
                  key={v.id}
                  value={v.id}
                  id={`queue-view-${v.id}`}
                  aria-controls="queue-panel"
                  title={v.label}
                  className="h-auto min-w-0 flex-[1_1_auto] flex-col items-start justify-start gap-0.5 rounded-none px-2 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-2 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] max-[1100px]:px-[5px] max-[1100px]:group-data-[orientation=horizontal]/tabs:after:inset-x-[5px]"
                >
                  <b className={cn('font-mono text-xl leading-6 font-medium', tone)}>{count}</b>
                  <span className="max-w-full truncate text-xs leading-4">{v.short}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </TabsRoot>

        <QueueFilters text={text} setText={setText} facets={facets} chips={chips} filtered={filtered} clearFilters={clearFilters} />

        <div id="queue-panel" role="tabpanel" aria-labelledby={`queue-view-${view}`} className="flex min-h-0 flex-1 flex-col">
        {view !== 'closed' && rows.length > 0 && (
          <div className="queue-bands" aria-hidden="true">
            {SLA_BANDS.map((b, i) => {
              const count = sorted.filter((r) => r.band === i).length;
              return count > 0 && <i key={b.tone} className={`qb-${b.tone}`} style={{ flexGrow: count }} title={`${b.label}: ${plural(count, 'incident')}`} />;
            })}
          </div>
        )}

        <ul className="queue-list">
          {sorted.map(({ inc, band }, index) => (
            <Fragment key={inc.id}>
              {showBands && band !== sorted[index - 1]?.band && (
                <li className={`band band-${SLA_BANDS[band].tone}`}>
                  {SLA_BANDS[band].label}
                  <span className="num">{sorted.filter((r) => r.band === band).length}</span>
                </li>
              )}
              <li>
                <QueueItem inc={inc} customer={customerOf(inc.customerId)} mail={mailOf.get(inc.id)} now={now} selected={inc.id === caseId} canClaim={canWork} onClaim={() => claim(inc)} />
              </li>
            </Fragment>
          ))}
        </ul>
        {rows.length === 0 && (
          <EmptyState title="No incidents in this view">
            {filtered && (
              <Button variant="link" size="inline" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </EmptyState>
        )}
        </div>

        <footer className="queue-foot">
          <span>
            <Keycap>J</Keycap>
            <Keycap>K</Keycap> Move
          </span>
          {canWork && (
            <>
              <span>
                <Keycap>A</Keycap> Assign to me
              </span>
              <span>
                <Keycap>S</Keycap> Send to customer
              </span>
            </>
          )}
          <span>
            <Keycap>/</Keycap> Search
          </span>
        </footer>
      </Card>

      <section className="case-pane" aria-label="Incident details">
        {caseId ? (
          <>
            <Button variant="ghost" size="sm" asChild className="mt-3 ml-2 hidden text-ink-2 max-md:inline-flex">
              <a href="#/work">
                <ArrowLeft {...ICON} />
                Back to queue
              </a>
            </Button>
            <CasePanel key={caseId} id={caseId} mode="pane" />
          </>
        ) : (
          <EmptyState title="Pick an incident from the queue to start" />
        )}
      </section>
    </div>
    </>
  );
}

/* Search box and one Filter button in the strip; what is picked shows under them as chips, each removable on its own. */
function QueueFilters({
  text,
  setText,
  facets,
  chips,
  filtered,
  clearFilters,
}: {
  text: string;
  setText: (text: string) => void;
  facets: FacetDef[];
  chips: { key: string; facet: string; label: string; remove: () => void }[];
  filtered: boolean;
  clearFilters: () => void;
}) {
  const picked = chips.length;
  return (
    <div className="q-controls flex-col items-stretch gap-2" role="group" aria-label="Queue filters">
      <div className="flex min-w-0 items-center gap-2">
        <InputGroup className="h-8 min-w-0 flex-1">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput aria-label="Filter the queue" placeholder="Title, number, customer, person" value={text} onChange={(e) => setText(e.target.value)} />
          {text && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label="Clear the search" onClick={() => setText('')}>
                <X />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className={cn('flex-none', picked > 0 && ON)} aria-label={picked ? `Filter, ${plural(picked, 'choice')} picked` : 'Filter'}>
              <ListFilter {...ICON_SM} className="text-muted-foreground" />
              Filter
              {picked > 0 && <span className="font-mono text-xs">{picked}</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="flex max-h-[min(520px,70dvh)] w-80 flex-col gap-0 p-0">
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-3">
              {facets.map((f) => (
                <fieldset key={f.id} className="min-w-0">
                  <legend className="mb-1.5 text-xs font-medium text-muted-foreground">{f.label}</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {f.options.map((o) => {
                      const on = f.picked.includes(o.value);
                      return (
                        <Button key={o.value} variant="outline" size="xs" aria-pressed={on} className={cn('max-w-full', on ? ON : o.count === 0 && 'text-muted-foreground')} onClick={() => f.toggle(o.value)}>
                          <span className="truncate">{o.label}</span> <span className="font-mono text-muted-foreground">{o.count}</span>
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
            {filtered && (
              <div className="flex justify-end border-t p-2">
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Clear all
                </Button>
              </div>
            )}
          </PopoverContent>
        </Popover>
      </div>
      {picked > 0 && (
        <ul className="flex flex-wrap items-center gap-1.5" aria-label="Filters in use">
          {chips.map((c) => (
            <li key={c.key} className="min-w-0">
              <Button variant="secondary" size="xs" className="max-w-full" title={`${c.facet}: ${c.label}`} aria-label={`Remove ${c.facet}: ${c.label}`} onClick={c.remove}>
                <span className="truncate">{c.label}</span>
                <X className="text-muted-foreground" />
              </Button>
            </li>
          ))}
          <li>
            <Button variant="link" size="inline" className="text-xs" onClick={clearFilters}>
              Clear all
            </Button>
          </li>
        </ul>
      )}
    </div>
  );
}

/* A case whose mail to the customer is stuck says so on its card, in the send log's words. Drawn as an icon,
   not a dot, so it never reads as a second severity. */
const MAIL_MARK: Partial<Record<SendState, { text: string; tone: string; Icon: typeof MailX }>> = {
  held: { text: 'Awaiting review', tone: 'text-warn', Icon: Hourglass },
  failed: { text: 'Failed to send', tone: 'text-bad', Icon: MailX },
  unknown: { text: 'Result unknown', tone: 'text-warn', Icon: MailQuestion },
};

function QueueItem({ inc, customer, mail, now, selected, canClaim, onClaim }: { inc: Incident; customer: Customer; mail?: SendState; now: number; selected: boolean; canClaim: boolean; onClaim: () => void }) {
  const mark = mail ? MAIL_MARK[mail] : undefined;
  const s = slaOf(inc, customer, now);
  const done = s.phase === 'done';
  const breached = !done && s.remaining <= 0;
  const phase = s.phase === 'mttd' ? 'MTTD' : 'MTTR';
  const level = done ? 'done' : s.paused && !breached ? 'paused' : s.level;
  const showClaim = canClaim && !inc.assignee && !done;
  /* Status, then who has it. "No one yet" only when there is no claim button saying the same thing. */
  const who = inc.assignee ?? (showClaim || done ? null : 'Unassigned');
  const lead = [done ? null : STATUS_LABEL[inc.status], who].filter(Boolean).join(' · ');
  return (
    <div id={`qi-${inc.id}`} className={`qi level-${level} ${selected ? 'is-selected picked' : ''}`}>
      <div className="qi-top">
        {/* Read as a sentence, "MTTD left 03:33", so the countdown never passes for a time of day. */}
        {done ? (
          <span className="sla-time">Closed</span>
        ) : (
          <span className="inline-flex flex-none items-baseline gap-1.5">
            <span className="sla-phase">
              {phase} {s.paused ? 'paused' : breached ? 'over' : 'left'}
            </span>
            <span className="sla-time">{fmtClock(s.remaining)}</span>
          </span>
        )}
        {/* Whose case it is, by full name at the end of the line: read as information, quieter than the time. */}
        <span className="qi-customer" title={customer.name}>
          {customer.name}
        </span>
      </div>
      {/* The title link stretches over the card, so the claim button sits beside it rather than inside it. */}
      <a className="qi-title qi-link" href={`#/work/${inc.id}`} aria-current={selected ? 'true' : undefined}>
        {inc.title}
      </a>
      <div className="qi-meta">
        <SevTag severity={inc.severity} className="mr-1" />
        {mark && (
          <span className="inline-flex flex-none items-center gap-1 text-xs leading-5 font-medium text-foreground">
            <mark.Icon {...ICON_SM} className={mark.tone} aria-hidden="true" />
            {mark.text}
          </span>
        )}
        <span className="qi-source ellipsis">
          {lead && (
            <>
              <span className="qi-status">{lead}</span>
              {' · '}
            </>
          )}
          {inc.logSource}
        </span>
        {showClaim && (
          <Button
            size="xs"
            className="btn-claim"
            aria-label={`Assign ${inc.title} to me`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClaim();
            }}
          >
            <UserCheck {...ICON_SM} />
            Assign to me
          </Button>
        )}
      </div>
    </div>
  );
}
