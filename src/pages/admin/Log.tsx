import { Fragment, useEffect } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { ADMIN_EVENT_LABEL, type AdminEvent, type AdminEventKind } from '../../admin';
import { fmtDate, fmtTime, useMemory } from '../../lib';
import { useStore } from '../../store';
import { EmptyState, Segmented } from '../../ui';
import { NOTE, useGo } from './shared';

type Area = 'all' | 'connection' | 'notify' | 'key';
const AREAS: { id: Area; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'connection', label: 'Connections' },
  { id: 'notify', label: 'Team alerts' },
  { id: 'key', label: 'API keys' },
];
const areaOf = (k: AdminEventKind): Area => (k.startsWith('connection') ? 'connection' : k.startsWith('notify') ? 'notify' : 'key');

/* A failed test is the only red line; ending something is grey, a decision rather than an emergency. */
function dotOf(e: AdminEvent) {
  if (e.detail.startsWith('Failed')) return 'bg-bad';
  if (e.kind === 'key-revoked' || e.kind === 'connection-disabled' || e.kind === 'notify-channel-removed') return 'bg-ink-3';
  return 'bg-line-2';
}

/* Every change made in the console, by whom and when, newest first. Read only. `target` comes from a sheet's link. */
export function LogTab({ target }: { target?: string }) {
  const { adminEvents, connections, notifyChannels, apiClients } = useStore();
  const go = useGo();
  const [area, setArea] = useMemory<Area>('admin:log-area', 'all');
  const [text, setText] = useMemory('admin:log-text', '');
  const [only, setOnly] = useMemory<string | null>('admin:log-only', null);
  useEffect(() => {
    if (!target) return;
    setOnly(target);
    setArea('all');
    setText('');
  }, [target, setOnly, setArea, setText]);
  const q = text.trim().toLowerCase();
  const list = adminEvents.filter(
    (e) => (area === 'all' || areaOf(e.kind) === area) && (!only || e.targetId === only) && (!q || [e.targetLabel, e.detail, e.actor, ADMIN_EVENT_LABEL[e.kind]].some((s) => s.toLowerCase().includes(q))),
  );
  const onlyLabel = only ? adminEvents.find((e) => e.targetId === only)?.targetLabel : null;
  const open = (e: AdminEvent) => {
    if (e.targetId === null) return go('/alerts');
    if (connections.some((c) => c.id === e.targetId)) return go(`/connections/${e.targetId}`);
    if (notifyChannels.some((c) => c.id === e.targetId)) return go(`/alerts/channel/${e.targetId}`);
    if (apiClients.some((c) => c.id === e.targetId)) return go(`/keys/${e.targetId}`);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-none flex-wrap items-center gap-2 border-b px-4 py-2.5 max-md:px-3">
        <Segmented label="Area" value={area} options={AREAS} onChange={setArea} />
        {only && (
          <span className="inline-flex h-8 items-center gap-2 rounded-md border px-2.5 text-[13px]">
            Only {onlyLabel ?? only}
            <Button
              variant="link"
              size="inline"
              className="text-xs pointer-coarse:min-h-11"
              onClick={() => {
                setOnly(null);
                go('/log');
              }}
            >
              View all
            </Button>
          </span>
        )}
        <div className="ml-auto w-60 max-md:w-full" role="search">
          <label className="sr-only" htmlFor="admin-log-text">
            Search the log
          </label>
          <InputGroup className="h-8 pointer-coarse:min-h-11">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput id="admin-log-text" placeholder="Name, person or detail" value={text} onChange={(e) => setText(e.target.value)} />
          </InputGroup>
        </div>
      </header>
      <p className={cn(NOTE, 'flex flex-none gap-3 border-b px-4 py-1.5 max-md:px-3')}>
        <span>
          <span className="font-mono">{list.length}</span> {list.length === 1 ? 'entry' : 'entries'}
        </span>
        <span>Every change and test in Admin Console. Entries cannot be edited or deleted, and hold no secrets.</span>
      </p>
      <ol className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]" aria-label="Change log" data-log>
        {list.map((e, i) => {
          const day = fmtDate(e.at);
          const head = i === 0 || fmtDate(list[i - 1].at) !== day;
          return (
            <Fragment key={e.id}>
              {head && (
                <li className="sticky top-0 z-[var(--z-sticky)] border-b bg-surface px-4 pt-2.5 pb-1.5 font-mono text-xs font-medium text-ink-2 max-md:px-3" aria-hidden="true">
                  {day}
                </li>
              )}
              <li className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 border-b px-4 py-2 text-[13px] leading-5 max-md:px-3" data-log-kind={e.kind}>
                <time className="font-mono text-xs leading-5 text-ink-3" dateTime={new Date(e.at).toISOString()}>
                  {fmtTime(e.at)}
                </time>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span className={cn('size-2 flex-none translate-y-[-1px] rounded-full', dotOf(e))} aria-hidden="true" />
                      {ADMIN_EVENT_LABEL[e.kind]}
                    </span>
                    <button type="button" className="text-left text-foreground underline-offset-4 hover:underline pointer-coarse:min-h-11" onClick={() => open(e)}>
                      {e.targetLabel}
                    </button>
                    <span className="text-ink-3">by {e.actor}</span>
                  </p>
                  <p className={cn('text-[13px] leading-5 break-words text-ink-2', e.detail.startsWith('Failed') && 'text-bad')}>{e.detail}</p>
                </div>
              </li>
            </Fragment>
          );
        })}
        {list.length === 0 && (
          <li>
            <EmptyState title="No entries match the filters" />
          </li>
        )}
      </ol>
    </div>
  );
}
