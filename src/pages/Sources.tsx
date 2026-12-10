import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BellRing, ClipboardPaste, Plus, Search, Timer } from 'lucide-react';
import { hasOpenLayer, isTyping, lettersOff, plural, useMemory, useNow } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { sourcesToHandle, sourceStatus } from '../sources';
import { ALERT_KIND_LABEL, SIMULATE_LABEL, OUTCOME_LABEL, type Simulate } from '../sourceChecks';
import { EmptyState, ICON, ICON_SM, Keycap, Popover } from '../ui';
import type { LogAlert, LogSource, SourceGroup, SourceQuery, UnmappedGroup } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { BindSheet } from './sources/BindSheet';
import { Board, CustomerLine } from './sources/Board';
import { DismissedDetail, GroupDetail } from './sources/GroupDetail';
import { customerRows, matches, matchSource, MAX_H, queueRows, srcKey, thresholdProblem, BAND, type Dismissed, type Row, type Tab, type Win } from './sources/model';
import { PasteSheet } from './sources/PasteSheet';
import { GroupCard, SourceCard } from './sources/Queue';
import { SourceDetail, type SourceActions } from './sources/SourceDetail';
import { SourceSheet } from './sources/SourceSheet';
import { ChannelSheet, GroupSheet, QuerySheet } from './sources/CheckSheets';
import { WatchBoard, watchesOf, watchHealth, WatchLine, type Watch, type WatchActions } from './sources/Groups';

/* Log sources: are the customers' devices still sending to Securonix. Two tabs over one list pane. Needs attention is a work
   queue for the shift, cleared one decision at a time, and its number is the sidebar's. Customers is one
   customer's logging at a time: the day's volume, 30 days, and every source by hour on navy. A source opens the same
   detail in both, and its customer's name crosses from one tab to the other. */

const TABS: { id: Tab; label: string; short: string }[] = [
  { id: 'todo', label: 'Needs attention: offline or never received and customer not told, plus unbound resource groups', short: 'Needs attention' },
  { id: 'customers', label: 'Customers: log volume and hourly source map per customer', short: 'Customers' },
  { id: 'groups', label: 'Groups: device groups, the log checks on them and the alerts they sent', short: 'Groups' },
];

type SheetState =
  | { kind: 'add'; customerId: string | null }
  | { kind: 'edit'; s: LogSource }
  | { kind: 'paste'; customerId: string | null }
  | { kind: 'bind'; g: UnmappedGroup }
  | { kind: 'group'; group: SourceGroup | null; customerId: string | null }
  | { kind: 'query'; query: SourceQuery | null; customerId: string; scope: SourceQuery['scope'] | null }
  | { kind: 'channels' }
  | null;

/* What a set of sent alerts says, in one toast line. */
function firedText(fired: LogAlert[], host: (id: string | null) => string) {
  const sent = fired.filter((a) => a.kind !== 'failed');
  if (!sent.length) return null;
  const a = sent[0];
  const where = a.deliveries.length ? `to ${a.deliveries.length} ${a.deliveries.length === 1 ? 'destination' : 'destinations'}` : 'with no destination set';
  const what = a.kind === 'reminder' ? `Reminder ${a.reminder}` : ALERT_KIND_LABEL[a.kind as keyof typeof ALERT_KIND_LABEL];
  return sent.length === 1 ? `${what} sent for ${host(a.sourceId)} ${where}.` : `${plural(sent.length, 'alert')} sent: ${sent.map((x) => host(x.sourceId)).join(', ')}.`;
}

export function SourcesPage() {
  const store = useStore();
  const { sources, unmappedGroups, dismissedGroups, silenceH, customers, scope, customerOf, toast, can, sourceMonitor } = store;
  const canEdit = can('sources', 'edit');
  const canManage = can('sources', 'manage');
  const now = useNow(30_000);
  /* Kept in memory under sources:, so leaving the page and coming back keeps the place. Another page can open a card
     by setting sources:tab to 'todo' and sources:sel to its key (src:<id> or grp:<resource group>). */
  const [tab, setTab] = useMemory<Tab>('sources:tab', 'todo');
  const [text, setText] = useMemory('sources:text', '');
  const [sel, setSel] = useMemory<string | null>('sources:sel', null);
  const [cust, setCust] = useMemory<string | null>('sources:cust', null);
  const [srcId, setSrcId] = useMemory<string | null>('sources:src', null);
  const [day, setDay] = useMemory<number | null>('sources:day', null);
  const [win, setWin] = useMemory<Win>('sources:win', 'live');
  const [watchKey, setWatchKey] = useMemory<string | null>('sources:watch', null);
  const [phoneDetail, setPhoneDetail] = useState(false);
  const [sheet, setSheet] = useState<SheetState>(null);
  /* Where the picked card sat. When an action takes it out of its place, the card that slides in is picked. */
  const lastIndex = useRef(0);

  const query = text.trim().toLowerCase();
  const handle = sourcesToHandle(sources, unmappedGroups, silenceH, now);

  /* ---------- Needs attention ---------- */
  const queue = useMemo(() => queueRows(sources, unmappedGroups, dismissedGroups as Dismissed[], silenceH, now), [sources, unmappedGroups, dismissedGroups, silenceH, now]);
  const rows = queue.filter((r) => matches(r, query, customerOf));
  const found = rows.findIndex((r) => r.key === sel);
  const current: Row | undefined = found >= 0 ? rows[found] : rows[Math.min(lastIndex.current, rows.length - 1)];

  useEffect(() => {
    if (tab !== 'todo') return;
    if (found >= 0) lastIndex.current = found;
    else if (current) setSel(current.key);
  });

  useEffect(() => {
    if (tab === 'todo' && current) document.getElementById(`card-${current.key}`)?.scrollIntoView({ block: 'nearest' });
  }, [tab, current?.key]);

  /* ---------- Customers ---------- */
  const inView = useMemo(() => (scope ? customers.filter((c) => scope.includes(c.id)) : customers), [customers, scope]);
  const custAll = useMemo(() => customerRows(inView, sources, silenceH, now), [inView, sources, silenceH, now]);
  const custRows = custAll.filter((r) => !query || r.customer.name.toLowerCase().includes(query) || r.sources.some((s) => matchSource(s, query)));
  const custRow = custRows.find((r) => r.customer.id === cust) ?? custRows[0];

  /* ---------- Groups ---------- */
  const watches = useMemo(() => watchesOf(sourceMonitor, sources, (id) => !scope || scope.includes(id)), [sourceMonitor, sources, scope]);
  const watchRows = watches.filter((w) => {
    if (!query) return true;
    const ids = w.kind === 'group' ? w.group.sourceIds : [w.source.id];
    const name = w.kind === 'group' ? w.group.name : w.source.host;
    return [name, customerOf(w.kind === 'group' ? w.group.customerId : w.source.customerId).name].some((v) => v.toLowerCase().includes(query)) || sources.some((s) => ids.includes(s.id) && matchSource(s, query));
  });
  const watch: Watch | undefined = watchRows.find((w) => w.key === watchKey) ?? watchRows[0];
  const watchBad = watches.filter((w) => watchHealth(sourceMonitor, w, sources).missing.length > 0).length;
  const hostOf = (id: string | null) => sources.find((s) => s.id === id)?.host ?? 'a device';

  const watchActs = (w: Watch): WatchActions => {
    const customerId = w.kind === 'group' ? w.group.customerId : w.source.customerId;
    return {
      editGroup: canManage && w.kind === 'group' ? () => setSheet({ kind: 'group', group: w.group, customerId }) : undefined,
      removeGroup:
        canManage && w.kind === 'group'
          ? () => {
              const undo = store.changeMonitor((m) => {
                const gone = m.queries.filter((q) => q.scope.kind === 'group' && q.scope.id === w.group.id).map((q) => q.id);
                return { ...m, groups: m.groups.filter((g) => g.id !== w.group.id), queries: m.queries.filter((q) => !gone.includes(q.id)), open: m.open.filter((o) => !gone.includes(o.queryId)) };
              });
              setWatchKey(null);
              toast(`Deleted group ${w.group.name} and its check. The devices and alert history stay.`, undo);
            }
          : undefined,
      addCheck: canManage ? () => setSheet({ kind: 'query', query: null, customerId, scope: w.kind === 'group' ? { kind: 'group', id: w.group.id } : null }) : undefined,
      editCheck: canManage ? (q) => setSheet({ kind: 'query', query: q, customerId, scope: null }) : undefined,
      run: canEdit
        ? (q) => {
            const r = store.runQueryNow(q.id);
            if (!r.run) return;
            toast(firedText(r.fired, hostOf) ?? `${q.name}: ${OUTCOME_LABEL[r.run.outcome].toLowerCase()}.${r.run.outcome === 'error' ? ' No alert sent.' : r.run.outcome === 'none' ? ' The missing-log alert was already sent.' : ''}`);
          }
        : undefined,
      simulate: canEdit ? (s, what) => simulate(s, what) : undefined,
      stopReminders: canEdit
        ? (s, q) => {
            const undo = store.stopReminders(s.id, q.id);
            toast(`Stopped reminders for ${s.host}. A logs-back message still goes out when logs return.`, undo);
          }
        : undefined,
      openSource: (s) => showInCustomers(s),
    };
  };

  const simulate = (s: LogSource, what: Simulate) => {
    const r = store.simulateSource(s.id, what);
    const said = firedText(r.fired, hostOf);
    toast(
      said ??
        (r.checks === 0
          ? `Simulated: ${SIMULATE_LABEL[what].toLowerCase()}. No check covers ${s.host}, so nothing was sent.`
          : what === 'stop-now'
            ? `Simulated: ${s.host} stopped sending. Its last log is fresh, so no alert until it passes the threshold.`
            : what === 'remind'
              ? `No reminder sent for ${s.host}: reminders are stopped or used up.`
              : `Simulated: ${SIMULATE_LABEL[what].toLowerCase()} for ${s.host}. Nothing to send.`),
    );
  };

  const pickCustomer = (id: string) => {
    setCust(id);
    setSrcId(null);
    setPhoneDetail(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff()) return;
      if (e.code !== 'KeyJ' && e.code !== 'KeyK') return;
      const step = e.code === 'KeyJ' ? 1 : -1;
      if (tab === 'todo') {
        const next = rows[Math.max(0, Math.min(rows.length - 1, (current ? rows.indexOf(current) : -1) + step))];
        if (next) setSel(next.key);
      } else if (tab === 'groups') {
        const next = watchRows[Math.max(0, Math.min(watchRows.length - 1, (watch ? watchRows.indexOf(watch) : -1) + step))];
        if (next) {
          setWatchKey(next.key);
          document.getElementById(`watch-${next.key}`)?.scrollIntoView({ block: 'nearest' });
        }
      } else {
        const next = custRows[Math.max(0, Math.min(custRows.length - 1, (custRow ? custRows.indexOf(custRow) : -1) + step))];
        if (next) {
          setCust(next.customer.id);
          setSrcId(null);
          document.getElementById(`cust-${next.customer.id}`)?.scrollIntoView({ block: 'nearest' });
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  /* ---------- Crossing between the tabs ---------- */
  const showInCustomers = (s: LogSource) => {
    if (query && !matchSource(s, query)) setText('');
    setTab('customers');
    setCust(s.customerId);
    setSrcId(s.id);
    setWin('live');
    setPhoneDetail(true);
  };
  const showInQueue = (s: LogSource) => {
    const row = queue.find((r) => r.key === srcKey(s.id));
    if (row && !matches(row, query, customerOf)) setText('');
    setTab('todo');
    setSel(srcKey(s.id));
    setPhoneDetail(true);
  };

  const actsFor = (s: LogSource, inQueue: boolean): SourceActions => ({
    notice: canEdit ? (note) => {
      /* Telling the customer moves the card down to the follow-up band, so the queue hands over to the next one. */
      if (inQueue && note !== null && current) {
        lastIndex.current = rows.indexOf(current);
        setSel(null);
      }
      const undo = store.noticeSource(s.id, note);
      toast(note === null ? `Unmarked ${s.host} as told. It is back in Needs attention.` : `Marked ${customerOf(s.customerId).name} as told. ${s.host} moved to waiting for logs.`, undo);
    } : undefined,
    watch: canEdit ? (on, note) => {
      const undo = store.setSourceWatch(s.id, on, note);
      toast(on ? `Monitoring ${s.host} again.` : `Stopped monitoring ${s.host}. It stays in the list with its history.`, undo);
    } : undefined,
    edit: canEdit ? () => setSheet({ kind: 'edit', s }) : undefined,
    /* Asked first in the detail: the history goes with it and there is no undo. */
    remove: canManage ? () => {
      store.removeSources([s.id]);
      if (!inQueue) setSrcId(null);
      toast(`Deleted ${s.host} and its history.`);
    } : undefined,
    showCustomer: inQueue ? () => showInCustomers(s) : undefined,
    showQueue: !inQueue && queue.some((r) => r.key === srcKey(s.id)) ? () => showInQueue(s) : undefined,
    simulate: canEdit ? (what) => simulate(s, what) : undefined,
  });

  const onSaved = (id: string) => {
    if (tab === 'todo') {
      setText('');
      setSel(srcKey(id));
    } else setSrcId(id);
  };

  const sheetCustomer = tab === 'customers' ? (custRow?.customer.id ?? null) : null;
  const told = rows.filter((r) => r.band === 'told').length;

  return (
    <>
      <PageBar title="Log sources" meta={<span className="ml-1 font-mono text-sm text-muted-foreground max-sm:hidden" title="Sources in the list">{sources.length}</span>}>
        <ThresholdButton />
        <Button
          variant="outline"
          aria-label="Alert channels"
          title="Where log checks send missing, reminder and logs-back messages"
          className="pointer-coarse:min-h-11 max-sm:hidden"
          onClick={() => setSheet({ kind: 'channels' })}
        >
          <BellRing {...ICON} className="muted" />
          <span className="max-sm:hidden">Alert channels</span>
        </Button>
        {canEdit && (
          <>
            <Button
              variant="outline"
              aria-label="Paste rows from Excel"
              title="Paste rows from Excel"
              className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11"
              onClick={() => setSheet({ kind: 'paste', customerId: sheetCustomer })}
            >
              <ClipboardPaste {...ICON} className="muted" />
              <span className="max-sm:hidden">Paste rows</span>
            </Button>
            <Button
              variant="outline"
              aria-label="Add source"
              title="Add source"
              className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11"
              onClick={() => setSheet({ kind: 'add', customerId: sheetCustomer })}
            >
              <Plus {...ICON} />
              <span className="max-sm:hidden">Add source</span>
            </Button>
          </>
        )}
      </PageBar>

      <p className="flex-none border-b px-4 py-1.5 text-[13px] leading-5 text-ink-2">
        Log sources are customer devices that send logs to Securonix. A device that stops sending leaves no alert to read, and nobody notices.
      </p>

      <div className={cn('work', phoneDetail && 'has-case')}>
        <Card variant="pane" role="region" aria-label="Log source list" className="queue min-h-0 gap-0 overflow-hidden border-r py-0 max-md:border-r-0 max-md:in-[.has-case]:hidden">
          <h2 className="visually-hidden">{TABS.find((t) => t.id === tab)?.label}</h2>
          <TabsRoot
            value={tab}
            onValueChange={(v) => {
              setTab(v as Tab);
              setPhoneDetail(false);
            }}
            className="flex-none gap-0"
          >
            <TabsList variant="line" aria-label="View" className="w-full justify-start gap-0 rounded-none border-b p-0 pr-1 pl-2 group-data-[orientation=horizontal]/tabs:h-auto">
              {TABS.map((t) => {
                const count = t.id === 'todo' ? handle : t.id === 'groups' ? watches.length : custAll.length;
                const tone = t.id === 'todo' && count > 0 ? (queue.some((r) => r.band === 'silent') ? 'text-bad' : 'text-warn') : t.id === 'groups' && watchBad > 0 ? 'text-bad' : 'text-foreground';
                return (
                  <TabsTrigger
                    key={t.id}
                    value={t.id}
                    id={`src-tab-${t.id}`}
                    aria-controls="src-panel"
                    title={`${t.label}: ${count}`}
                    className="h-auto min-w-0 flex-[1_1_auto] flex-col items-start justify-start gap-0.5 rounded-none px-2 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-2 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] pointer-coarse:min-h-11"
                  >
                    <b className={cn('font-mono text-xl leading-6 font-medium', tone)} data-count={t.id}>
                      {count}
                    </b>
                    <span className="max-w-full truncate text-xs leading-4">{t.short}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </TabsRoot>

          <div className="flex-none border-b px-4 py-2" role="search">
            <label className="sr-only" htmlFor="src-text">
              Search customer, host, IP, resource group or log source name
            </label>
            <InputGroup className="h-8 pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="src-text" placeholder="Search customer, host, IP, resource group" value={text} onChange={(e) => setText(e.target.value)} />
            </InputGroup>
          </div>

          <div id="src-panel" role="tabpanel" aria-labelledby={`src-tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
            {tab === 'todo' ? (
              <>
                <ul className="queue-list">
                  {rows.map((r, index) => {
                    const band = BAND[r.band];
                    return (
                      <Fragment key={r.key}>
                        {(index === 0 || rows[index - 1].band !== r.band) && (
                          <li className={cn('band', band.tone)}>
                            <span className="min-w-0 truncate">{band.label}</span>
                            <span className="num" title={band.counted ? undefined : 'Not counted in Needs attention'}>
                              {rows.filter((x) => x.band === r.band).length}
                              {!band.counted && ' · not counted'}
                            </span>
                          </li>
                        )}
                        <li>
                          {r.kind === 'source' ? (
                            <SourceCard
                              id={`card-${r.key}`}
                              s={r.s}
                              st={r.st}
                              now={now}
                              customer={customerOf(r.s.customerId).name}
                              selected={r === current}
                              onOpen={() => {
                                setSel(r.key);
                                setPhoneDetail(true);
                              }}
                            />
                          ) : (
                            <GroupCard
                              id={`card-${r.key}`}
                              g={r.g}
                              dismissed={r.kind === 'dismissed'}
                              now={now}
                              customer={r.g.customerId ? customerOf(r.g.customerId).name : null}
                              selected={r === current}
                              onOpen={() => {
                                setSel(r.key);
                                setPhoneDetail(true);
                              }}
                            />
                          )}
                        </li>
                      </Fragment>
                    );
                  })}
                </ul>
                {rows.length === 0 && (
                  <EmptyState title={query ? `Nothing matches “${text.trim()}”` : 'Nothing needs attention'}>
                    {query ? (
                      <Button variant="link" size="inline" onClick={() => setText('')}>
                        Clear search
                      </Button>
                    ) : (
                      <span className="text-[13px] text-muted-foreground">Every monitored source is sending or its customer was told, and no group is unbound.</span>
                    )}
                  </EmptyState>
                )}
              </>
            ) : tab === 'groups' ? (
              <div className="min-h-0 flex-1 overflow-auto">
                <ul className="flex flex-col">
                  {watchRows.map((w, i) => (
                    <Fragment key={w.key}>
                      {(i === 0 || watchRows[i - 1].kind !== w.kind) && (
                        <li className="band">
                          <span className="min-w-0 truncate">{w.kind === 'group' ? 'Device groups' : 'Single-device checks'}</span>
                          <span className="num">{watchRows.filter((x) => x.kind === w.kind).length}</span>
                        </li>
                      )}
                      <li>
                        <WatchLine
                          w={w}
                          m={sourceMonitor}
                          sources={sources}
                          now={now}
                          customer={customerOf(w.kind === 'group' ? w.group.customerId : w.source.customerId).name}
                          on={w === watch}
                          onOpen={() => {
                            setWatchKey(w.key);
                            setPhoneDetail(true);
                          }}
                        />
                      </li>
                    </Fragment>
                  ))}
                </ul>
                {watchRows.length === 0 && (
                  <EmptyState title={query ? `Nothing matches “${text.trim()}”` : 'No device groups yet'}>
                    {query ? (
                      <Button variant="link" size="inline" onClick={() => setText('')}>
                        Clear search
                      </Button>
                    ) : (
                      <span className="text-[13px] text-muted-foreground">Group devices to check that each one still sends logs.</span>
                    )}
                  </EmptyState>
                )}
                <div className="flex flex-wrap gap-2 p-3">
                  <Button variant="outline" size="sm" className="sm:hidden pointer-coarse:min-h-11" onClick={() => setSheet({ kind: 'channels' })}>
                    <BellRing {...ICON_SM} />
                    Alert channels
                  </Button>
                {canManage && (
                  <>
                    <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => setSheet({ kind: 'group', group: null, customerId: watch ? (watch.kind === 'group' ? watch.group.customerId : watch.source.customerId) : null })}>
                      <Plus {...ICON_SM} />
                      Add device group
                    </Button>
                    {watch && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="pointer-coarse:min-h-11"
                        onClick={() => setSheet({ kind: 'query', query: null, customerId: watch.kind === 'group' ? watch.group.customerId : watch.source.customerId, scope: null })}
                      >
                        <Plus {...ICON_SM} />
                        Add single-device check
                      </Button>
                    )}
                  </>
                )}
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-auto">
                <ul className="flex flex-col">
                  {custRows.map((r) => (
                    <li key={r.customer.id}>
                      <CustomerLine r={r} on={r === custRow} onOpen={() => pickCustomer(r.customer.id)} />
                    </li>
                  ))}
                </ul>
                {custRows.length === 0 && (
                  <EmptyState title={`No customers match “${text.trim()}”`}>
                    <Button variant="link" size="inline" onClick={() => setText('')}>
                      Clear search
                    </Button>
                  </EmptyState>
                )}
              </div>
            )}
          </div>

          <footer className="queue-foot">
            <span>
              <Keycap>J</Keycap>
              <Keycap>K</Keycap> Move
            </span>
            {tab === 'todo' && told > 0 && <span className="ml-auto">Customer told: {told} · not counted</span>}
          </footer>
        </Card>

        <section className="case-pane" aria-label="Details">
          {tab === 'todo' ? (
            current?.kind === 'source' ? (
              <SourceDetail key={current.key} s={current.s} st={current.st} now={now} act={actsFor(current.s, true)} onBack={() => setPhoneDetail(false)} />
            ) : current?.kind === 'group' ? (
              <GroupDetail
                key={current.key}
                g={current.g}
                now={now}
                onBind={canEdit ? () => setSheet({ kind: 'bind', g: current.g }) : undefined}
                onDismiss={
                  canEdit
                    ? (note) => {
                        const undo = store.dismissGroup(current.g.resourceGroup, note);
                        toast(`Dismissed ${current.g.resourceGroup}: not a customer group.`, undo);
                      }
                    : undefined
                }
                onBack={() => setPhoneDetail(false)}
              />
            ) : current?.kind === 'dismissed' ? (
              <DismissedDetail key={current.key} g={current.g} onBack={() => setPhoneDetail(false)} />
            ) : (
              <EmptyState title={query ? 'Select an item from the list' : 'Nothing needs attention'} />
            )
          ) : tab === 'groups' ? (
            watch ? (
              <WatchBoard key={watch.key} w={watch} now={now} act={watchActs(watch)} onBack={() => setPhoneDetail(false)} />
            ) : (
              <EmptyState title="Select a group from the list" />
            )
          ) : custRow ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={() => setPhoneDetail(false)}>
                <ArrowLeft {...ICON} />
                Back to customers
              </Button>
              <Board
                key={custRow.customer.id}
                r={custRow}
                now={now}
                query={query}
                day={day}
                setDay={setDay}
                win={win}
                setWin={setWin}
                srcId={srcId}
                setSrcId={setSrcId}
                onAdd={canEdit ? () => setSheet({ kind: 'add', customerId: custRow.customer.id }) : undefined}
                detail={(s) => <SourceDetail key={s.id} s={s} st={sourceStatus(s, silenceH, now)} now={now} act={actsFor(s, false)} compact onClose={() => setSrcId(null)} />}
              />
            </div>
          ) : (
            <EmptyState title="Select a customer from the list" />
          )}
        </section>
      </div>

      {sheet?.kind === 'add' && <SourceSheet source={null} customerId={sheet.customerId} onClose={() => setSheet(null)} onSaved={onSaved} />}
      {sheet?.kind === 'edit' && <SourceSheet source={sheet.s} onClose={() => setSheet(null)} onSaved={onSaved} />}
      {sheet?.kind === 'paste' && <PasteSheet customerId={sheet.customerId} onClose={() => setSheet(null)} onSaved={(ids) => ids[0] && onSaved(ids[0])} />}
      {sheet?.kind === 'bind' && <BindSheet g={sheet.g} onClose={() => setSheet(null)} onSaved={() => undefined} />}
      {sheet?.kind === 'group' && <GroupSheet group={sheet.group} customerId={sheet.customerId} onClose={() => setSheet(null)} onSaved={(k) => setWatchKey(k)} />}
      {sheet?.kind === 'query' && <QuerySheet query={sheet.query} customerId={sheet.customerId} scope={sheet.scope} onClose={() => setSheet(null)} onSaved={(k) => setWatchKey(k)} />}
      {sheet?.kind === 'channels' && <ChannelSheet onClose={() => setSheet(null)} />}
    </>
  );
}

/* The default threshold, with what it would change before it is saved: a number that moves sources between states. */
function ThresholdButton() {
  const { silenceH, sources, unmappedGroups, setSilenceH, toast, can } = useStore();
  const label = (
    <>
      <Timer {...ICON} className="muted" />
      <span className="max-sm:hidden">Offline after</span> <span className="font-mono">{silenceH}</span> h
    </>
  );
  const title = 'A source with no logs for this long counts as offline. Applies to sources without their own threshold.';
  if (!can('sources', 'manage'))
    return (
      <span className="inline-flex items-center gap-1.5 px-1 text-sm text-ink-2" title={title}>
        {label}
      </span>
    );
  return (
    <Popover
      align="right"
      width={340}
      trigger={
        <Button variant="outline" aria-label={`Offline after ${silenceH} h`} title={title} className="max-sm:px-2.5 pointer-coarse:min-h-11">
          {label}
        </Button>
      }
    >
      {(close) => (
        <ThresholdForm
          current={silenceH}
          sources={sources}
          groups={unmappedGroups}
          onCancel={close}
          onSave={(h) => {
            close();
            toast(`Offline threshold set to ${h} h.`, setSilenceH(h));
          }}
        />
      )}
    </Popover>
  );
}

function ThresholdForm({ current, sources, groups, onCancel, onSave }: { current: number; sources: LogSource[]; groups: UnmappedGroup[]; onCancel: () => void; onSave: (h: number) => void }) {
  const [value, setValue] = useState(String(current));
  const problem = value.trim() ? thresholdProblem(value) : `Enter whole hours from 1 to ${MAX_H}`;
  const h = Number(value);
  const now = Date.now();
  const silentAt = (x: number) => sources.filter((s) => s.thresholdH === null && sourceStatus(s, x, now).status === 'silent').length;
  const own = sources.filter((s) => s.thresholdH !== null).length;
  return (
    <form
      className="flex flex-col gap-2 p-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && h !== current) onSave(h);
      }}
    >
      <label htmlFor="src-threshold" className="text-[13px] leading-5 font-medium text-ink-2">
        Default offline after (h)
      </label>
      <Input id="src-threshold" autoFocus className="w-28 font-mono" inputMode="numeric" value={value} aria-invalid={!!problem} onChange={(e) => setValue(e.target.value)} />
      <p className={cn('text-xs leading-[18px]', problem ? 'text-bad' : 'text-muted-foreground')} aria-live="polite">
        {problem ??
          (h === current
            ? `No logs for longer than this counts as offline · ${plural(own, 'source')} with their own threshold will not change`
            : `Offline ${silentAt(current)} → ${silentAt(h)} sources · Needs attention ${sourcesToHandle(sources, groups, current, now)} → ${sourcesToHandle(sources, groups, h, now)}`)}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!!problem || h === current}>
          Set threshold
        </Button>
      </div>
    </form>
  );
}
