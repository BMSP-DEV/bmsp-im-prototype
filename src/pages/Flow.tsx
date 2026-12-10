import { Fragment, useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { toast as sonner } from 'sonner';
import { CHANNEL_HEALTH_LABEL, CHANNEL_SOURCE_LABEL, FLOW_CAUSE_LABEL, type ChannelHealth } from '../flows';
import { fmtAge, fmtTime, hasOpenLayer, plural, isTyping, lettersOff, useMemory, useNow } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { EmptyState, Keycap, ON, Pill } from '../ui';
import type { FlowItem, IngestChannel } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { ChannelDetail, type ChannelActions } from './flow/ChannelDetail';
import { ItemDetail, type ItemActions } from './flow/ItemDetail';
import { agoText, channelRows, HEALTH_TONE, keyProblem, matches, rowsOf, type ChannelState, type Row, type View } from './flow/model';
import { Sev, type Outcome } from './flow/parts';

/* Flow Status is a work queue for the pipeline. The person on shift clears what is broken one card at a time,
   like Violations and Work: a health strip on top, tabs that lead with a number, cards on the left, the picked one on the right. */

const VIEWS: { id: View; label: string; short: string }[] = [
  { id: 'todo', label: 'Needs attention: failing or late pipelines, and alerts the system could not finish', short: 'Needs attention' },
  { id: 'channels', label: 'All pipelines', short: 'All pipelines' },
  { id: 'done', label: 'Handled alerts', short: 'Handled' },
];
const HEALTHS: ChannelHealth[] = ['failing', 'late', 'ok', 'off'];
const RUN_MS = 700;

export function FlowPage() {
  const store = useStore();
  const { channels, flowItems, customerOf, toast, can } = store;
  const canEdit = can('flow', 'edit');
  const canManage = can('flow', 'manage');
  const now = useNow(30_000);
  const [view, setView] = useMemory<View>('flowb:view', 'todo');
  const [text, setText] = useMemory('flowb:text', '');
  const [selKey, setSelKey] = useMemory<string | null>('flowb:sel', null);
  const [phoneDetail, setPhoneDetail] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Outcome>>({});
  /* Where the picked card sat. When an action takes it out of the view, the card that slides into its place is picked. */
  const lastIndex = useRef(0);

  const query = text.trim().toLowerCase();
  const allOf = (v: View) => rowsOf(v, channels, flowItems, customerOf, now);
  const shownOf = (v: View) => allOf(v).filter((r) => matches(r, query, customerOf));
  const rows = shownOf(view);
  const found = rows.findIndex((r) => r.key === selKey);
  const current: Row | undefined = found >= 0 ? rows[found] : rows[Math.min(lastIndex.current, rows.length - 1)];
  const strip = channelRows(channels, customerOf, now);

  /* Pin what is shown, so a list that re-sorts after an action never swaps the card under the person's hand. */
  useEffect(() => {
    if (found >= 0) lastIndex.current = found;
    else if (current) setSelKey(current.key);
  });

  useEffect(() => {
    if (current) document.getElementById(`flowb-${current.key}`)?.scrollIntoView({ block: 'nearest' });
  }, [current?.key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff() || !rows.length) return;
      if (e.code !== 'KeyJ' && e.code !== 'KeyK') return;
      const at = current ? rows.indexOf(current) : -1;
      const next = rows[Math.max(0, Math.min(rows.length - 1, at + (e.code === 'KeyJ' ? 1 : -1)))];
      if (next) setSelKey(next.key);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const changeView = (v: View) => {
    setView(v);
    lastIndex.current = 0;
  };

  /* Picks a card wherever it lives: this view if it is here, else the view that holds it, clearing a search that hides it. */
  const reveal = (key: string) => {
    if (!rows.some((r) => r.key === key)) {
      const home = [view, 'todo', 'channels', 'done'].find((v) => allOf(v as View).some((r) => r.key === key)) as View | undefined;
      if (!home) return;
      if (!shownOf(home).some((r) => r.key === key)) setText('');
      changeView(home);
    }
    setSelKey(key);
    setPhoneDetail(true);
  };

  /* Run and retry take a moment, and show as running until they answer: never as done before they are. */
  const later = (key: string, work: () => void) => {
    setBusy(key);
    window.setTimeout(() => {
      setBusy(null);
      work();
    }, RUN_MS);
  };
  const note = (key: string, outcome: Outcome | null) =>
    setResults((map) => {
      const next = { ...map };
      if (outcome) next[key] = outcome;
      else delete next[key];
      return next;
    });

  /* Only what the role may do is handed down; ChannelDetail and ItemDetail draw nothing for the rest. */
  const channelActs = (ch: IngestChannel): ChannelActions => ({
    run: canEdit
      ? () =>
          later(ch.id, () => {
            const r = store.runChannel(ch.id);
            note(ch.id, { ...r, at: Date.now(), what: 'Ran at' });
            if (r.ok) toast(`${customerOf(ch.customerId).name}: ${r.text}`);
          })
      : undefined,
    toggle: canManage
      ? (on: boolean) => {
          const undo = store.setChannelEnabled(ch.id, on);
          note(ch.id, null);
          toast(on ? `Turned on ${ch.name}. Reading from ${fmtTime(Date.now())}.` : `Turned off ${ch.name}. It takes no events and opens no incidents.`, undo);
        }
      : undefined,
    renewKey: canManage
      ? () => {
          store.renewChannelSecret(ch.id);
          note(ch.id, null);
          toast(keyProblem(ch) ? `New key saved. Run now to catch up on the missed period.` : `New key saved for ${ch.name}.`);
        }
      : undefined,
    openItem: reveal,
  });

  const caseToast = (message: string, caseId: string, undo?: () => void) => {
    sonner.dismiss();
    sonner.success(message, {
      duration: undo ? 8000 : 5000,
      description: (
        <a href={`#/case/${caseId}`} className="font-medium text-brand underline-offset-4 hover:underline">
          Go to incident {caseId}
        </a>
      ),
      action: undo ? { label: 'Undo', onClick: undo } : undefined,
    });
  };

  const itemActs = (item: FlowItem): ItemActions => ({
    ...(canEdit && {
      retry: () =>
        later(item.id, () => {
          const r = store.retryFlowItem(item.id);
          if (r.ok && r.caseId) {
            note(item.id, null);
            setPhoneDetail(false);
            caseToast(`Retry succeeded. Opened incident ${r.caseId}.`, r.caseId);
          } else note(item.id, { ok: false, text: r.text, at: Date.now(), what: `Attempt ${item.attempts + 1} at` });
        }),
      openCase: () => {
        const opened = store.openCaseFromFlow(item.id);
        if (!opened) return;
        const { caseId, undo } = opened;
        setPhoneDetail(false);
        caseToast(`Opened incident ${caseId} from this alert.`, caseId, undo);
      },
      dismiss: (reason: string) => {
        const undo = store.dismissFlowItem(item.id, reason);
        setPhoneDetail(false);
        toast(`Let go of alert ${item.policy}.`, undo);
      },
    }),
    showChannel: () => reveal(item.channelId),
  });

  const counts = HEALTHS.map((h) => ({ h, n: strip.filter((r) => r.s.health === h).length }));
  const totals = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2" aria-label={`${plural(strip.length, 'pipeline')}: ${counts.map((c) => `${CHANNEL_HEALTH_LABEL[c.h]} ${c.n}`).join(' · ')}`}>
      {counts.map((c) => (
        <Pill key={c.h} tone={c.n ? HEALTH_TONE[c.h] : 'gray'} className={cn('font-normal text-ink-2', !c.n && 'opacity-60')}>
          {CHANNEL_HEALTH_LABEL[c.h]} <span className={cn('font-mono', c.n && c.h !== 'ok' && c.h !== 'off' && 'font-medium text-foreground')}>{c.n}</span>
        </Pill>
      ))}
    </span>
  );
  const firstItem = rows.findIndex((r) => r.kind === 'item');

  return (
    <>
      <PageBar title="Flow status">
        <span className="max-md:hidden">{totals}</span>
      </PageBar>

      <nav aria-label="Pipeline health" className="flex flex-none flex-col gap-2 border-b px-4 py-2 md:flex-row md:items-center">
        <span className="md:hidden">{totals}</span>
        <ul className="-my-1 flex min-w-0 flex-1 gap-2 overflow-x-auto py-1 [scrollbar-width:thin]">
          {strip.map((r) => (
            <li key={r.key} className="flex-none">
              <HealthChip ch={r.ch} s={r.s} name={customerOf(r.ch.customerId).name} on={current?.key === r.key} onClick={() => reveal(r.key)} />
            </li>
          ))}
        </ul>
      </nav>

      <div className={cn('work', phoneDetail && 'has-case')}>
        <Card variant="pane" role="region" aria-label="Flow status queue" className="queue min-h-0 gap-0 overflow-hidden border-r py-0 max-md:border-r-0 max-md:in-[.has-case]:hidden">
          <h2 className="visually-hidden">{VIEWS.find((v) => v.id === view)?.label}</h2>
          <TabsRoot value={view} onValueChange={(v) => changeView(v as View)} className="flex-none gap-0">
            <TabsList variant="line" aria-label="View" className="w-full justify-start gap-0 rounded-none border-b p-0 pr-1 pl-2 group-data-[orientation=horizontal]/tabs:h-auto">
              {VIEWS.map((v) => {
                const count = shownOf(v.id).length;
                const failing = v.id === 'todo' && shownOf('todo').some((r) => r.kind === 'channel' && r.s.health === 'failing');
                const tone = v.id === 'todo' && count > 0 ? (failing ? 'text-bad' : 'text-warn') : 'text-foreground';
                return (
                  <TabsTrigger
                    key={v.id}
                    value={v.id}
                    id={`flowb-view-${v.id}`}
                    aria-controls="flowb-panel"
                    title={`${v.label}: ${count}`}
                    className="h-auto min-w-0 flex-[1_1_auto] flex-col items-start justify-start gap-0.5 rounded-none px-2 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-2 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]"
                  >
                    <b className={cn('font-mono text-xl leading-6 font-medium', tone)}>{count}</b>
                    <span className="max-w-full truncate text-xs leading-4">{v.short}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </TabsRoot>

          <div className="flex flex-none flex-col gap-2 border-b px-4 py-2" role="search">
            <label className="sr-only" htmlFor="flowb-text">
              Search the queue
            </label>
            <InputGroup className="h-8 pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="flowb-text" placeholder="Search customer, policy, pipeline, event ID" value={text} onChange={(e) => setText(e.target.value)} />
            </InputGroup>
          </div>

          <div id="flowb-panel" role="tabpanel" aria-labelledby={`flowb-view-${view}`} className="flex min-h-0 flex-1 flex-col">
            <ul className="queue-list">
              {rows.map((r, index) => (
                <Fragment key={r.key}>
                  {view === 'todo' && (index === 0 || index === firstItem) && (
                    <li className="band">
                      {r.kind === 'channel' ? 'Pipelines with problems' : 'Alerts the system could not finish'}
                      <span className="num">{r.kind === 'channel' ? (firstItem < 0 ? rows.length : firstItem) : rows.length - firstItem}</span>
                    </li>
                  )}
                  <li>
                    {r.kind === 'channel' ? (
                      <ChannelCard
                        ch={r.ch}
                        s={r.s}
                        now={now}
                        busy={busy === r.key}
                        customer={customerOf(r.ch.customerId).name}
                        selected={r === current}
                        onOpen={() => {
                          setSelKey(r.key);
                          setPhoneDetail(true);
                        }}
                      />
                    ) : (
                      <ItemCard
                        item={r.item}
                        now={now}
                        blocked={!!channels.find((c) => c.id === r.item.channelId)?.error}
                        customer={customerOf(r.item.customerId).name}
                        selected={r === current}
                        onOpen={() => {
                          setSelKey(r.key);
                          setPhoneDetail(true);
                        }}
                      />
                    )}
                  </li>
                </Fragment>
              ))}
            </ul>
            {rows.length === 0 && (
              <EmptyState title={query ? `Nothing matches “${text.trim()}”` : view === 'todo' ? 'Nothing needs attention' : view === 'done' ? 'No handled alerts yet' : 'No pipelines for the customers in view'}>
                {query ? (
                  <Button variant="link" size="inline" onClick={() => setText('')}>
                    Clear search
                  </Button>
                ) : view === 'todo' ? (
                  <span className="text-[13px] text-muted-foreground">No pipeline is failing or behind, and no alert is stuck.</span>
                ) : null}
              </EmptyState>
            )}
          </div>

          <footer className="queue-foot">
            <span>
              <Keycap>J</Keycap>
              <Keycap>K</Keycap> move
            </span>
          </footer>
        </Card>

        <section className="case-pane" aria-label="Details">
          {current?.kind === 'channel' ? (
            <ChannelDetail
              key={current.key}
              ch={current.ch}
              s={current.s}
              now={now}
              busy={busy === current.key}
              result={results[current.key]}
              act={channelActs(current.ch)}
              onBack={() => setPhoneDetail(false)}
            />
          ) : current?.kind === 'item' ? (
            <ItemDetail key={current.key} item={current.item} now={now} busy={busy === current.key} result={results[current.key]} act={itemActs(current.item)} onBack={() => setPhoneDetail(false)} />
          ) : (
            <EmptyState title={view === 'todo' && !query ? 'Nothing needs attention' : 'Pick an item from the queue'} />
          )}
        </section>
      </div>
    </>
  );
}

function HealthChip({ ch, s, name, on, onClick }: { ch: IngestChannel; s: ChannelState; name: string; on: boolean; onClick: () => void }) {
  const word = CHANNEL_HEALTH_LABEL[s.health];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={on ? 'true' : undefined}
      title={`${ch.name} · ${CHANNEL_SOURCE_LABEL[ch.source]}`}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md border border-line-2 px-2.5 text-[13px] leading-5 whitespace-nowrap transition-colors hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:h-11',
        on && ON,
      )}
    >
      <Pill tone={HEALTH_TONE[s.health]} className="text-[13px] font-medium">
        {name}
      </Pill>
      <span className="text-ink-2">
        {word}
        {s.health === 'ok' && s.behind > 0 && ` · ${fmtAge(s.behind)} unread`}
      </span>
    </button>
  );
}

/* Health opens the card as a sentence, the way a queue card writes its time left. */
function ChannelCard({ ch, s, now, busy, customer, selected, onOpen }: { ch: IngestChannel; s: ChannelState; now: number; busy: boolean; customer: string; selected: boolean; onOpen: () => void }) {
  const lead =
    s.health === 'failing'
      ? { text: `Failing for ${fmtAge(now - (ch.error?.since ?? now))}`, tone: 'text-bad' }
      : s.health === 'late'
        ? { text: `No run for ${fmtAge(now - ch.lastRunAt)}`, tone: 'text-warn' }
        : s.health === 'off'
          ? { text: `Off · last ran ${agoText(fmtAge(now - ch.lastRunAt))}`, tone: 'text-ink-2' }
          : s.behind
            ? { text: `Working again, ${fmtAge(s.behind)} unread`, tone: 'text-warn' }
            : { text: `Last ran ${fmtTime(ch.lastRunAt)}`, tone: 'text-ink-2' };
  return (
    <div id={`flowb-${ch.id}`} className={cn('qi', selected && 'is-selected picked')}>
      <div className="qi-top">
        <span className={cn('flex-none text-[13px] leading-5 font-medium', lead.tone)}>{lead.text}</span>
        <span className="qi-customer" title={customer}>
          {customer}
        </span>
      </div>
      <button type="button" className="qi-link mt-1 block w-full text-left" aria-current={selected ? 'true' : undefined} onClick={onOpen}>
        <span className="qi-title mt-0">{ch.name}</span>
      </button>
      {ch.error && (
        <p className="mt-0.5 truncate font-mono text-xs leading-5 text-ink-2" title={ch.error.text}>
          {ch.error.text}
        </p>
      )}
      <div className="qi-meta">
        {busy ? <Pill tone="blue">Running</Pill> : <Pill tone={HEALTH_TONE[s.health]}>{CHANNEL_HEALTH_LABEL[s.health]}</Pill>}
        <span className="ellipsis flex-1">{CHANNEL_SOURCE_LABEL[ch.source]}</span>
        {s.behind > 0 && (
          <span className="flex-none text-ink-2" title="Not read yet. The next good run catches it up.">
            {fmtAge(s.behind)} behind
          </span>
        )}
      </div>
    </div>
  );
}

function ItemCard({ item, now, blocked, customer, selected, onOpen }: { item: FlowItem; now: number; blocked: boolean; customer: string; selected: boolean; onOpen: () => void }) {
  const done = item.outcome;
  return (
    <div id={`flowb-${item.id}`} className={cn('qi', selected && 'is-selected picked')}>
      <div className="qi-top">
        <span className="flex-none text-[13px] leading-5 font-medium text-ink-2">{done ? `Handled ${agoText(fmtAge(now - done.at))}` : `Stuck ${fmtAge(now - item.at)}`}</span>
        <span className="qi-customer" title={customer}>
          {customer}
        </span>
      </div>
      <button type="button" className="qi-link mt-1 block w-full text-left" aria-current={selected ? 'true' : undefined} onClick={onOpen}>
        <span className="qi-title mt-0">{item.policy}</span>
      </button>
      <div className="qi-meta">
        <Sev severity={item.severity} className="mr-1" />
        <span className="ellipsis flex-1">
          {done ? (
            <>
              <span className="text-ink-2">{done.caseId ? <span className="font-mono">{done.caseId}</span> : 'Let go'}</span> · {done.by}
            </>
          ) : (
            <>
              {FLOW_CAUSE_LABEL[item.cause]}
              {blocked && <span className="text-bad"> · Pipeline failing</span>}
            </>
          )}
        </span>
        {!done && item.attempts > 1 && (
          <span className="flex-none text-ink-2">
            <span className="font-mono">{item.attempts}</span> attempts
          </span>
        )}
      </div>
    </div>
  );
}
