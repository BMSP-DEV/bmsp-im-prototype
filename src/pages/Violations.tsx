import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, FolderPlus, Search } from 'lucide-react';
import { toast as sonner } from 'sonner';
import {
  fmtAge,
  fmtDateTime,
  fmtDetected,
  fmtTime,
  groupViolations,
  hasOpenLayer,
  isTyping,
  isUnactioned,
  lettersOff,
  useMemory,
  plural,
  useNow,
  VIOLATION_SEVERITY_LABEL,
  VIOLATION_SEVERITY_ORDER,
  VIOLATION_STATE_LABEL,
  violationState,
  type ViolationGroup,
  type ViolationState,
} from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { EmptyState, ICON, ICON_SM, Keycap, MultiMenu, Pill, Popover, type Tone } from '../ui';
import type { Violation, ViolationSeverity, ViolationSource } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

/* Violations are triaged like cases on the Work page: group cards on the left, the picked group on the right.
   One queue replaces the old Violations, High Risk Violation and Alarms menus. */

type View = 'pending' | 'high' | 'stale' | 'acked' | 'case' | 'all';

/* `tiny` is for the desktop queue (320-440px), where six full names do not fit; the full name stays in the hover text. */
const VIEWS: { id: View; label: string; short: string; tiny: string }[] = [
  { id: 'pending', label: 'To triage', short: 'To triage', tiny: 'Triage' },
  { id: 'high', label: 'High risk: critical and high waiting for triage', short: 'High risk', tiny: 'High' },
  { id: 'stale', label: 'Critical and high unactioned for 8 h+', short: '8 h+', tiny: '8 h+' },
  { id: 'acked', label: 'Acked', short: 'Acked', tiny: 'Acked' },
  { id: 'case', label: 'Incident opened', short: 'Opened', tiny: 'Opened' },
  { id: 'all', label: 'All', short: 'All', tiny: 'All' },
];

const SOURCES: ViolationSource[] = ['Securonix', 'AlienVault'];
const isHigh = (v: Violation) => v.severity === 'critical' || v.severity === 'high';
const sevRank = (s: ViolationSeverity) => VIOLATION_SEVERITY_ORDER.indexOf(s);

const SEV_DOT: Record<ViolationSeverity, string> = {
  critical: 'bg-[var(--sev-critical)]',
  high: 'bg-[var(--sev-high)]',
  medium: 'bg-[var(--sev-medium)]',
  low: 'bg-[var(--sev-low)]',
  info: 'border border-ink-3',
};
const STATE_TONE: Record<ViolationState, Tone> = { pending: 'amber', acked: 'green', case: 'blue' };

function VSev({ severity, className }: { severity: ViolationSeverity; className?: string }) {
  return (
    <span className={cn('inline-flex flex-none items-center gap-1.5 text-xs leading-5 font-medium whitespace-nowrap text-foreground', className)}>
      <span className={cn('size-2 flex-none rounded-full', SEV_DOT[severity])} aria-hidden="true" />
      {VIOLATION_SEVERITY_LABEL[severity]}
    </span>
  );
}

export function ViolationsPage() {
  const { violations, incoming, takeIncoming, ackViolations, openCaseFromViolations, toast, customerOf, customers, scope, can } = useStore();
  /* Ack and opening a case are the only actions here, so picking groups (X, checkboxes) goes with them. */
  const canEdit = can('violations', 'edit');
  const now = useNow(30_000);
  const [view, setView] = useMemory<View>('violations:view', 'pending');
  const [severities, setSeverities] = useMemory<string[]>('violations:sev', []);
  const [customerIds, setCustomerIds] = useMemory<string[]>('violations:customers', []);
  const [sources, setSources] = useMemory<string[]>('violations:sources', []);
  const [text, setText] = useMemory('violations:text', '');
  const [selId, setSelId] = useMemory<string | null>('violations:sel', null);
  const [picked, setPicked] = useState<string[]>([]);
  /* A phone shows one pane at a time: the queue, or the group opened from it. */
  const [phoneDetail, setPhoneDetail] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  const tests: Record<View, (v: Violation) => boolean> = {
    pending: (v) => violationState(v) === 'pending',
    high: (v) => violationState(v) === 'pending' && isHigh(v),
    stale: (v) => isUnactioned(v, now),
    acked: (v) => violationState(v) === 'acked',
    case: (v) => violationState(v) === 'case',
    all: () => true,
  };

  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const pickedCustomers = customerIds.filter((id) => inView.some((c) => c.id === id));
  const query = text.trim().toLowerCase();
  const matches = (v: Violation) =>
    (!severities.length || severities.includes(v.severity)) &&
    (!pickedCustomers.length || pickedCustomers.includes(v.customerId)) &&
    (!sources.length || sources.includes(v.source)) &&
    (!query || [v.policy, v.threat, v.tenant, v.id, v.account, v.sourceIp, v.destination, customerOf(v.customerId).name].some((s) => s?.toLowerCase().includes(query)));
  const filtered = severities.length > 0 || pickedCustomers.length > 0 || sources.length > 0 || query.length > 0;
  const clearFilters = () => {
    setSeverities([]);
    setCustomerIds([]);
    setSources([]);
    setText('');
  };

  /* Grouping runs on the whole filtered list, so repeats never split; severity first, then the most recent. */
  const groupsOf = (id: View) => groupViolations(violations.filter(tests[id]).filter(matches));
  const rows = groupsOf(view).sort((a, z) => sevRank(a.head.severity) - sevRank(z.head.severity) || z.last - a.last);
  const current = rows.find((g) => g.items.some((v) => v.id === selId)) ?? rows[0];
  const showBands = new Set(rows.map((g) => g.head.severity)).size > 1;

  const rowIds = new Set(rows.flatMap((g) => g.items.map((v) => v.id)));
  const pickedHere = violations.filter((v) => picked.includes(v.id) && rowIds.has(v.id));
  const pickedGroups = rows.filter((g) => g.items.some((v) => picked.includes(v.id)));
  const isPicked = (g: ViolationGroup) => g.items.every((v) => picked.includes(v.id));
  const togglePick = (g: ViolationGroup) => {
    const ids = g.items.map((v) => v.id);
    setPicked((list) => (isPicked(g) ? list.filter((id) => !ids.includes(id)) : [...new Set([...list, ...ids])]));
  };

  useEffect(() => {
    if (current) document.getElementById(`vio-${current.head.id}`)?.scrollIntoView({ block: 'nearest' });
  }, [current?.head.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff() || !rows.length) return;
      const at = current ? rows.indexOf(current) : -1;
      if (e.code === 'KeyJ' || e.code === 'KeyK') {
        const next = rows[Math.max(0, Math.min(rows.length - 1, at + (e.code === 'KeyJ' ? 1 : -1)))];
        if (next) setSelId(next.head.id);
      } else if (e.code === 'KeyX' && current && canEdit) togglePick(current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  /* An action that takes the group out of this view hands the selection to its neighbour, so triage carries on. */
  const leave = (groups: ViolationGroup[]) => {
    if (view === 'all') return;
    const gone = new Set(groups.map((g) => g.key));
    const at = current ? rows.indexOf(current) : 0;
    const next = rows.slice(at).find((g) => !gone.has(g.key)) ?? [...rows.slice(0, at)].reverse().find((g) => !gone.has(g.key));
    setSelId(next?.head.id ?? null);
    setPhoneDetail(false);
  };

  const ack = (groups: ViolationGroup[], note: string) => {
    const ids = groups.flatMap((g) => g.items).filter((v) => violationState(v) === 'pending').map((v) => v.id);
    if (!ids.length) return;
    leave(groups);
    const undo = ackViolations(ids, note);
    setPicked([]);
    toast(`Acked ${plural(ids.length, 'event')}`, undo);
  };

  const openCase = (groups: ViolationGroup[]) => {
    const ids = groups.flatMap((g) => g.items).filter((v) => !v.caseId).map((v) => v.id);
    if (!ids.length) return;
    leave(groups);
    const opened = openCaseFromViolations(ids);
    if (!opened) return;
    const { caseId, undo } = opened;
    setPicked([]);
    sonner.dismiss();
    sonner.success(`Opened incident ${caseId} from ${plural(ids.length, 'event')}`, {
      duration: 8000,
      description: (
        <a href={`#/case/${caseId}`} className="font-medium text-brand underline-offset-4 hover:underline">
          Go to incident {caseId}
        </a>
      ),
      action: { label: 'Undo', onClick: undo },
    });
  };

  const take = () => {
    takeIncoming();
    listRef.current?.scrollTo({ top: 0 });
  };
  const incomingHigh = incoming.filter(isHigh).length;
  const pickedCustomerSet = new Set(pickedHere.map((v) => v.customerId));
  const pickedPending = pickedHere.filter((v) => violationState(v) === 'pending').length;

  return (
    <>
      <PageBar title="Violations" />
      <div className={cn('work', phoneDetail && 'has-case')}>
        <Card variant="pane" role="region" aria-label="Violation queue" className="queue min-h-0 gap-0 overflow-hidden border-r py-0 max-md:border-r-0 max-md:in-[.has-case]:hidden">
          <h2 className="visually-hidden">{VIEWS.find((v) => v.id === view)?.label}</h2>
          <TabsRoot
            value={view}
            onValueChange={(v) => {
              setView(v as View);
              setPicked([]);
            }}
            className="flex-none gap-0"
          >
            <TabsList variant="line" aria-label="View" className="w-full justify-start gap-0 rounded-none border-b p-0 pr-1 pl-2 group-data-[orientation=horizontal]/tabs:h-auto max-[1100px]:pl-[11px]">
              {VIEWS.map((v) => {
                const count = groupsOf(v.id).length;
                const tone = count > 0 && v.id === 'stale' ? 'text-bad' : count > 0 && v.id === 'high' ? 'text-warn' : 'text-foreground';
                return (
                  <TabsTrigger
                    key={v.id}
                    value={v.id}
                    id={`vio-view-${v.id}`}
                    aria-controls="vio-panel"
                    title={`${v.label}: ${plural(count, 'group')}`}
                    className="h-auto min-w-0 flex-[1_1_auto] flex-col items-start justify-start gap-0.5 rounded-none px-2 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-2 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] max-[1100px]:px-[5px] max-[1100px]:group-data-[orientation=horizontal]/tabs:after:inset-x-[5px]"
                  >
                    <b className={cn('font-mono text-xl leading-6 font-medium', tone)}>{count}</b>
                    <span className="max-w-full truncate text-xs leading-4 md:hidden">{v.short}</span>
                    <span className="hidden max-w-full truncate text-xs leading-4 md:inline">{v.tiny}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </TabsRoot>

          <div className="flex flex-none flex-col gap-2 border-b px-4 py-2" role="group" aria-label="Queue filters">
            <label className="sr-only" htmlFor="vio-text">
              Search violations
            </label>
            <InputGroup className="h-8 pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="vio-text" placeholder="Search policy, threat, tenant, event ID, account, IP" value={text} onChange={(e) => setText(e.target.value)} />
            </InputGroup>
            <div className="flex items-center gap-2">
              {inView.length > 1 && (
                <MultiMenu
                  label="Customer"
                  named
                  menuClassName="w-80"
                  title={`Customers in the queue: ${pickedCustomers.length ? inView.filter((c) => pickedCustomers.includes(c.id)).map((c) => c.name).join(', ') : 'All customers'}`}
                  head={
                    <DropdownMenuLabel inset className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                      <span className="flex-1">Show only</span>
                      <span className="w-14 flex-none text-right">High risk</span>
                      <span className="w-14 flex-none text-right">To triage</span>
                    </DropdownMenuLabel>
                  }
                  selected={pickedCustomers}
                  onChange={setCustomerIds}
                  options={inView.map((c) => {
                    const pending = violations.filter((v) => v.customerId === c.id && violationState(v) === 'pending');
                    const high = pending.filter(isHigh).length;
                    return {
                      value: c.id,
                      label: c.name,
                      meta: (
                        <>
                          <span className={cn('w-14 flex-none text-right tabular-nums', high ? 'text-bad' : 'text-muted-foreground')}>{high}</span>
                          <span className="w-14 flex-none text-right tabular-nums">{pending.length}</span>
                        </>
                      ),
                    };
                  })}
                />
              )}
              <MultiMenu
                label="Severity"
                title={`Severities shown: ${severities.length ? VIOLATION_SEVERITY_ORDER.filter((s) => severities.includes(s)).map((s) => VIOLATION_SEVERITY_LABEL[s]).join(', ') : 'All severities'}`}
                selected={severities}
                onChange={setSeverities}
                options={VIOLATION_SEVERITY_ORDER.map((s) => ({ value: s, label: <VSev severity={s} className="font-normal" /> }))}
              />
              <MultiMenu label="Source" title={`Sources shown: ${sources.length ? sources.join(', ') : 'All sources'}`} selected={sources} onChange={setSources} options={SOURCES.map((s) => ({ value: s, label: s }))} />
              {filtered && (
                <Button variant="link" size="inline" className="ml-1 flex-none" aria-label="Clear filters" title="Clear filters" onClick={clearFilters}>
                  Clear
                </Button>
              )}
            </div>
          </div>

          {canEdit && pickedGroups.length > 0 && (
            <div className="flex flex-none flex-wrap items-center gap-1.5 border-b bg-surface-2 px-4 py-2" role="group" aria-label="Selection">
              <span className="mr-auto text-[13px]">
                <span className="font-mono">{pickedGroups.length}</span> {pickedGroups.length === 1 ? 'group' : 'groups'} selected · <span className="font-mono">{pickedHere.length}</span> {pickedHere.length === 1 ? 'event' : 'events'}
              </span>
              <AckButton count={pickedPending} size="sm" variant="outline" onAck={(note) => ack(pickedGroups, note)} />
              <Button
                variant="outline"
                size="sm"
                disabled={pickedCustomerSet.size !== 1 || pickedHere.every((v) => v.caseId)}
                title={pickedCustomerSet.size > 1 ? 'One incident can cover only one customer' : 'Combine the selection into one incident'}
                onClick={() => openCase(pickedGroups)}
              >
                <FolderPlus {...ICON_SM} />
                Open incident
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setPicked([])}>
                Clear
              </Button>
              {pickedCustomerSet.size > 1 && <p className="w-full text-xs text-muted-foreground">{pickedCustomerSet.size} customers selected. Open incidents one customer at a time.</p>}
            </div>
          )}

          {incoming.length > 0 && (
            <button type="button" onClick={take} className="flex flex-none items-center gap-2 border-b bg-brand-wash px-4 py-2 text-left text-[13px] font-medium text-brand hover:underline pointer-coarse:min-h-11">
              <span>
                <span className="font-mono">{incoming.length}</span> new {incoming.length === 1 ? 'event' : 'events'}
                {incomingHigh > 0 && (
                  <>
                    {' '}
                    · critical or high <span className="font-mono">{incomingHigh}</span>
                  </>
                )}
              </span>
              <span className="ml-auto font-normal">Show</span>
            </button>
          )}

          <div id="vio-panel" role="tabpanel" aria-labelledby={`vio-view-${view}`} className="flex min-h-0 flex-1 flex-col">
            <ul className="queue-list" ref={listRef}>
              {rows.map((g, index) => (
                <Fragment key={g.key}>
                  {showBands && g.head.severity !== rows[index - 1]?.head.severity && (
                    <li className="band">
                      <VSev severity={g.head.severity} className="text-ink-2" />
                      <span className="num">{rows.filter((r) => r.head.severity === g.head.severity).length}</span>
                    </li>
                  )}
                  <li>
                    <GroupCard
                      group={g}
                      now={now}
                      customer={customerOf(g.head.customerId).name}
                      selected={g === current}
                      picked={isPicked(g)}
                      onPick={canEdit ? () => togglePick(g) : undefined}
                      onOpen={() => {
                        setSelId(g.head.id);
                        setPhoneDetail(true);
                      }}
                    />
                  </li>
                </Fragment>
              ))}
            </ul>
            {rows.length === 0 && (
              <EmptyState title={view === 'pending' || view === 'high' || view === 'stale' ? 'Nothing to triage in this view' : 'Nothing in this view'}>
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
              <Keycap>K</Keycap> move
            </span>
            {canEdit && (
              <span>
                <Keycap>X</Keycap> select
              </span>
            )}
          </footer>
        </Card>

        <section className="case-pane" aria-label="Violation details">
          {current ? (
            <Detail key={current.key} group={current} now={now} canAct={canEdit} onBack={() => setPhoneDetail(false)} onAck={(note) => ack([current], note)} onOpenCase={() => openCase([current])} />
          ) : (
            <EmptyState title="Pick an item from the queue to start triage" />
          )}
        </section>
      </div>
    </>
  );
}

/* "5 min ago", or "just now" under a minute. */
const ago = (ms: number) => (ms < 60_000 ? 'just now' : `${fmtAge(ms)} ago`);

function GroupCard({
  group,
  now,
  customer,
  selected,
  picked,
  onPick,
  onOpen,
}: {
  group: ViolationGroup;
  now: number;
  customer: string;
  selected: boolean;
  picked: boolean;
  /* Missing when this person cannot act on violations: no box to tick. */
  onPick?: () => void;
  onOpen: () => void;
}) {
  const { head, items } = group;
  const state = violationState(head);
  const stale = items.some((v) => isUnactioned(v, now));
  return (
    <div id={`vio-${head.id}`} className={cn('qi', selected && 'is-selected picked')}>
      <div className="flex gap-3">
        {/* The box sits above the stretched card link, with a 44px tap area on touch screens. */}
        {onPick && (
          <label className="relative z-[1] -m-1.5 flex h-fit flex-none cursor-pointer p-1.5 pointer-coarse:-m-3.5 pointer-coarse:p-3.5">
            <Checkbox className="mt-0.5" checked={picked} onCheckedChange={onPick} aria-label={`Select ${head.policy}, ${customer}`} />
          </label>
        )}
        <div className="min-w-0 flex-1">
          <div className="qi-top">
            <span className={cn('flex-none text-[13px] leading-5 font-medium', stale ? 'text-bad' : 'text-ink-2')}>
              {stale ? `Unactioned ${fmtAge(now - group.first)}` : `Latest ${ago(now - group.last)}`}
            </span>
            <span className="qi-customer" title={customer}>
              {customer}
            </span>
          </div>
          <button type="button" className="qi-link mt-1 block w-full text-left" aria-current={selected ? 'true' : undefined} onClick={onOpen}>
            <span className="qi-title mt-0">{head.policy}</span>
          </button>
          <div className="qi-meta">
            <VSev severity={head.severity} className="mr-1" />
            <span className="ellipsis flex-1">
              {state !== 'pending' && <span className="text-ink-2">{state === 'case' ? head.caseId : VIOLATION_STATE_LABEL[state]} · </span>}
              {head.threat} · {head.source}
            </span>
            {items.length > 1 && (
              <span className="flex-none text-ink-2" title={`${plural(items.length, 'event')} from ${fmtTime(group.first)} to ${fmtTime(group.last)}`}>
                <span className="font-mono">{items.length}</span> times
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Detail({ group, now, canAct, onBack, onAck, onOpenCase }: { group: ViolationGroup; now: number; canAct: boolean; onBack: () => void; onAck: (note: string) => void; onOpenCase: () => void }) {
  const { customerOf, can } = useStore();
  /* The case link leads to a page this person may not open. */
  const caseLink = violationState(group.head) === 'case' && group.head.caseId && can('cases');
  const [memberId, setMemberId] = useState(group.head.id);
  const member = group.items.find((v) => v.id === memberId) ?? group.head;
  const { head, items } = group;
  const state = violationState(head);
  const pendingCount = items.filter((v) => violationState(v) === 'pending').length;
  const customer = customerOf(head.customerId);
  const span = items.length > 1 ? `${fmtDetected(group.first, now)} to ${fmtTime(group.last)}` : fmtDetected(head.at, now);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex" onClick={onBack}>
        <ArrowLeft {...ICON} />
        Back to queue
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_340px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <VSev severity={head.severity} />
            <Pill tone={STATE_TONE[state]}>{VIOLATION_STATE_LABEL[state]}</Pill>
            <span>{head.source}</span>
            <span>
              {items.length > 1 && (
                <>
                  <span className="font-mono">{items.length}</span> events ·{' '}
                </>
              )}
              <span className="font-mono">{span}</span>
            </span>
          </div>
          <h2 className="mt-1.5 text-[22px] leading-8 text-pretty">{head.policy}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            <span className="font-medium text-foreground">{customer.name}</span> · {head.threat}
          </p>
        </div>
        {(canAct || caseLink) && (
        <div className="flex flex-none flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
          {state === 'case' && head.caseId ? (
            caseLink && <Button asChild>
              <a href={`#/case/${head.caseId}`}>
                Go to incident <span className="font-mono">{head.caseId}</span>
                <ArrowRight {...ICON_SM} />
              </a>
            </Button>
          ) : (
            <>
              {state === 'pending' && <AckButton count={pendingCount} variant="outline" onAck={onAck} />}
              <Button variant={state === 'pending' ? 'default' : 'outline'} onClick={onOpenCase}>
                <FolderPlus {...ICON_SM} />
                Open incident
              </Button>
            </>
          )}
        </div>
        )}
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <DayStrip group={group} member={member} now={now} />
        {head.ack && (
          <Section title="Acked">
            <p className="text-[13px] leading-5 text-ink-2">
              By <span className="text-foreground">{head.ack.by}</span> · <span className="font-mono">{fmtDateTime(head.ack.at)}</span>
            </p>
            <p className="mt-1 text-sm leading-[22px]">{head.ack.note || <span className="text-muted-foreground">No note</span>}</p>
          </Section>
        )}
        {head.caseId && (
          <Section title="Linked incident">
            <p className="text-sm">
              Every event in this group is in incident{' '}
              <a href={`#/case/${head.caseId}`} className="font-mono text-brand underline-offset-4 hover:underline">
                {head.caseId}
              </a>
            </p>
          </Section>
        )}

        <Section title={items.length > 1 ? 'Selected event overview' : 'Overview'} aside={items.length > 1 ? <span className="font-mono">{member.id}</span> : undefined}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[620px]:grid-cols-3">
            <Fact label="Event ID" mono>
              {member.id}
            </Fact>
            <Fact label="Customer">{customer.name}</Fact>
            <Fact label="Tenant" mono>
              {member.tenant}
            </Fact>
            <Fact label="Resource group" mono>
              {member.resourceGroup}
            </Fact>
            <Fact label="Severity">
              <VSev severity={member.severity} />
            </Fact>
            <Fact label="Time" mono>
              {fmtDateTime(member.at)}
            </Fact>
            <Fact label="Policy" wide>
              {member.policy}
            </Fact>
            <Fact label="Threat">{member.threat}</Fact>
            <Fact label="Account" mono>
              {member.account}
            </Fact>
            <Fact label="Source IP" mono>
              {member.sourceIp}
            </Fact>
            <Fact label="Destination IP" mono>
              {member.destination}
            </Fact>
            <Fact label="Device action" mono>
              {member.deviceAction}
            </Fact>
            <Fact label="Source">{member.source}</Fact>
          </dl>
        </Section>

        {items.length > 1 && (
          <Section title="Events in group" aside={<span className="font-mono">{items.length}</span>} flush>
            <div className="overflow-x-auto">
            <table className="w-full text-[13px] leading-5">
              <thead className="text-xs text-muted-foreground">
                <tr className="h-8 border-b text-left">
                  <th className="pl-4 font-medium">Time</th>
                  <th className="px-2 font-medium">Event ID</th>
                  <th className="px-2 font-medium @max-[560px]:hidden">Account</th>
                  <th className="px-2 font-medium">Source → Destination</th>
                  <th className="pr-4 font-medium @max-[480px]:hidden">Action</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {items.map((v) => (
                  <tr
                    key={v.id}
                    aria-selected={v.id === member.id}
                    onClick={() => setMemberId(v.id)}
                    className={cn('h-9 cursor-pointer border-b last:border-b-0 hover:bg-surface-2 pointer-coarse:h-11', v.id === member.id && 'bg-surface-2')}
                  >
                    <td className="pl-4 whitespace-nowrap">
                      <button type="button" className="text-left outline-none focus-visible:underline" onClick={() => setMemberId(v.id)} aria-label={`View event ${v.id}`}>
                        {v.id === member.id && <span className="sr-only">Viewing </span>}
                        {fmtTime(v.at, true)}
                      </button>
                    </td>
                    <td className="max-w-40 truncate px-2" title={v.id}>
                      {v.id}
                    </td>
                    <td className="px-2 @max-[560px]:hidden">{v.account ?? '—'}</td>
                    <td className="px-2 whitespace-nowrap">
                      {v.sourceIp ?? '—'} <span className="text-muted-foreground">→</span> {v.destination ?? '—'}
                    </td>
                    <td className="pr-4 @max-[480px]:hidden">{v.deviceAction ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Section>
        )}

        <Section title="Raw event" aside={<span className="font-mono">{member.id}</span>}>
          <pre className="overflow-auto rounded-md border bg-surface-2 p-3 font-mono text-xs leading-5 whitespace-pre">
            {Object.entries(member.raw)
              .map(([k, v]) => `${k.padEnd(22)}${v}`)
              .join('\n')}
          </pre>
        </Section>
      </div>
    </div>
  );
}

const DAY = 24 * 3_600_000;
const TICK: Record<ViolationSeverity, string> = {
  critical: 'bg-[var(--sev-critical)]',
  high: 'bg-[var(--sev-high)]',
  medium: 'bg-[var(--sev-medium)]',
  low: 'bg-[var(--sev-low)]',
  info: 'bg-ink-3',
};
const laneOf = (v: Violation) => [v.customerId, v.source, v.policy, v.threat].join('|');

/* The last 24 hours of this policy at this customer, now at the right edge. The group's events are solid,
   earlier repeats that were already acked or put in a case stay faint, and the event being read stands taller,
   so a burst, a slow drip and a repeat offender look different at a glance. */
function DayStrip({ group, member, now }: { group: ViolationGroup; member: Violation; now: number }) {
  const { violations } = useStore();
  const start = now - DAY;
  const lane = violations.filter((v) => laneOf(v) === laneOf(group.head) && v.at >= start);
  const inGroup = new Set(group.items.map((v) => v.id));
  const others = lane.filter((v) => !inGroup.has(v.id)).length;
  const x = (t: number) => Math.max(0, Math.min(1, (t - start) / DAY)) * 100;
  const marks: { p: number; label: string }[] = [];
  const t0 = new Date(start);
  t0.setMinutes(0, 0, 0);
  for (let t = t0.getTime() + 3_600_000; t < now; t += 3_600_000) {
    const p = (t - start) / DAY;
    if (new Date(t).getHours() % 6 === 0 && p > 0.04 && p < 0.9) marks.push({ p, label: fmtTime(t) });
  }
  const summary =
    group.items.length === 1 ? `this group once, at ${fmtTime(group.last)}` : `this group ${group.items.length} times, ${fmtTime(group.first)} to ${fmtTime(group.last)}`;
  const label = `Last 24 h of this policy at this customer: ${summary}${others ? `, plus ${others} other ${others === 1 ? 'time' : 'times'}` : ''}`;

  return (
    <Section title="Last 24 h" aside={others ? `This policy at this customer ${lane.length} times · ${others} other` : `This policy at this customer ${lane.length === 1 ? 'once' : `${lane.length} times`}`}>
      <div className="relative h-8" role="img" aria-label={label} title={label}>
        <i className="absolute inset-x-0 top-1/2 h-px bg-line" />
        {marks.map((m) => (
          <i key={m.p} className="absolute inset-y-0 w-px bg-line" style={{ left: `${m.p * 100}%` }} />
        ))}
        <i className="absolute inset-y-0 right-0 w-px bg-foreground/40" />
        {group.items.length > 1 && (
          <i className="absolute inset-y-1 rounded-[2px] bg-foreground/10" style={{ left: `${x(group.first)}%`, width: `max(4px, ${x(group.last) - x(group.first)}%)` }} />
        )}
        {lane.map((v) => (
          <i
            key={v.id}
            className={cn(
              'absolute -ml-px w-0.5 rounded-[1px]',
              TICK[v.severity],
              v.id === member.id ? 'inset-y-0 w-[3px] ring-2 ring-background' : 'inset-y-1.5',
              !inGroup.has(v.id) && 'opacity-40',
            )}
            style={{ left: `${x(v.at)}%` }}
          />
        ))}
      </div>
      <div className="relative mt-1 h-4 font-mono text-xs leading-4 text-muted-foreground" aria-hidden="true">
        {marks.map((m) => (
          <span key={m.p} className="absolute -translate-x-1/2" style={{ left: `${m.p * 100}%` }}>
            {m.label}
          </span>
        ))}
        <span className="absolute right-0 font-sans">now</span>
      </div>
    </Section>
  );
}

function Section({ title, aside, flush, children }: { title: string; aside?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section className={cn('border-b last:border-b-0', flush ? 'pt-3' : 'p-4')}>
      <h3 className={cn('mb-2 flex items-baseline gap-2 text-sm leading-[22px] font-medium', flush && 'px-4')}>
        {title}
        {aside && <span className="text-xs font-normal text-muted-foreground">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

function Fact({ label, mono, wide, children }: { label: string; mono?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-xs leading-[18px] text-muted-foreground">{label}</dt>
      <dd className={cn('text-[13px] leading-5 break-words', mono && 'font-mono')}>{children ?? <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

/* Ack asks for an optional note in place, then acts at once; the toast carries the undo. */
function AckButton({ count, onAck, variant, size }: { count: number; onAck: (note: string) => void; variant: 'outline' | 'default'; size?: 'sm' }) {
  return (
    <Popover
      align="right"
      width={320}
      trigger={
        <Button variant={variant} size={size} disabled={count === 0} title={count === 0 ? 'Nothing in the selection waits for triage' : undefined}>
          <Check {...ICON_SM} />
          Ack
        </Button>
      }
    >
      {(close) => (
        <AckForm
          count={count}
          onCancel={close}
          onSubmit={(note) => {
            close();
            onAck(note);
          }}
        />
      )}
    </Popover>
  );
}

function AckForm({ count, onCancel, onSubmit }: { count: number; onCancel: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  const id = useId();
  return (
    <form
      className="flex flex-col gap-2 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(note.trim());
      }}
    >
      <label htmlFor={id} className="text-[13px] leading-5 font-medium text-ink-2">
        Why no incident is needed <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <Textarea
        id={id}
        autoFocus
        rows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSubmit(note.trim());
        }}
      />
      <p className="text-xs leading-[18px] text-muted-foreground">
        Acks <span className="font-mono">{count}</span> {count === 1 ? 'event' : 'events'}. Undo from the notice below.
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm">
          Ack <span className="font-mono">{count}</span> {count === 1 ? 'event' : 'events'}
        </Button>
      </div>
    </form>
  );
}
