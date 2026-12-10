import { Fragment, useEffect } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { ADMIN_EVENTS, AUTH_EVENT_LABEL, authEventTone, placeOf } from '../../accounts';
import { fmtDate, fmtTime, navigate, replaceRoute, useMemory } from '../../lib';
import { useStore } from '../../store';
import { EmptyState, Segmented } from '../../ui';
import type { AuthEventKind } from '../../types';

type LogKind = 'all' | 'failed' | 'in-out' | 'admin';
const LOG_KINDS: { id: LogKind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'failed', label: 'Failed' },
  { id: 'in-out', label: 'Sign-in and out' },
  { id: 'admin', label: 'Admin changes' },
];
const IN_OUT: AuthEventKind[] = ['sign-in', 'sign-out', 'idle-timeout', 'session-expired', 'session-revoked'];
const FAILED: AuthEventKind[] = ['password-wrong', 'code-wrong', 'locked'];
const inKind = (kind: LogKind, k: AuthEventKind) => kind === 'all' || (kind === 'failed' ? FAILED.includes(k) : kind === 'in-out' ? IN_OUT.includes(k) : ADMIN_EVENTS.includes(k));

const DOT = { bad: 'bg-bad', warn: 'bg-warn', quiet: 'bg-ink-3' } as const;

/* Requirement 26: Keycloak's sign-in events (sign-in, failures, lock, sign-out, timeouts) with every change an admin
   made, in Keycloak or in IM2's roles and customers. Read-only. "who" is an account id, or "email:<typed>" for
   guesses on an email nobody has. `person` comes from a link (#/accounts/log/<id>) and replaces the filters. */
export function LogTab({ person }: { person?: string }) {
  const { authEvents, accounts } = useStore();
  const [kind, setKind] = useMemory<LogKind>('accounts:log-kind', 'all');
  const [who, setWho] = useMemory<string>('accounts:log-who', '');
  const [text, setText] = useMemory('accounts:log-text', '');
  useEffect(() => {
    if (!person) return;
    setKind('all');
    setWho(person);
    setText('');
    replaceRoute('/accounts/log');
  }, [person, setKind, setWho, setText]);
  const q = text.trim().toLowerCase();
  const unknown = [...new Set(authEvents.filter((e) => e.accountId === null && e.email).map((e) => e.email))];
  const list = authEvents.filter(
    (e) =>
      inKind(kind, e.kind) &&
      (!who || (who.startsWith('email:') ? e.accountId === null && e.email === who.slice(6) : e.accountId === who)) &&
      (!q || [e.email, e.ip, e.device, e.actor, e.detail ?? '', AUTH_EVENT_LABEL[e.kind], placeOf(e.ip).label].some((s) => s.toLowerCase().includes(q))),
  );
  const nameOf = (id: string | null) => accounts.find((a) => a.id === id);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-none flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <Segmented label="Log kind" value={kind} options={LOG_KINDS} onChange={setKind} />
        <label className="sr-only" htmlFor="accounts-log-who">
          User or email
        </label>
        <NativeSelect id="accounts-log-who" size="sm" value={who} wrapperClassName="min-w-44 max-md:flex-1" className="pointer-coarse:min-h-11" onChange={(e) => setWho(e.target.value)}>
          <NativeSelectOption value="">Everyone</NativeSelectOption>
          <NativeSelectOptGroup label="Users">
            {[...accounts]
              .sort((x, y) => x.short.localeCompare(y.short, 'th'))
              .map((a) => (
                <NativeSelectOption key={a.id} value={a.id}>
                  {a.short}
                </NativeSelectOption>
              ))}
          </NativeSelectOptGroup>
          {unknown.length > 0 && (
            <NativeSelectOptGroup label="Emails with no account">
              {unknown.map((m) => (
                <NativeSelectOption key={m} value={`email:${m}`}>
                  {m}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          )}
        </NativeSelect>
        <div className="ml-auto w-56 max-md:w-full" role="search">
          <label className="sr-only" htmlFor="accounts-log-text">
            Search IP, device or details
          </label>
          <InputGroup className="h-8 pointer-coarse:min-h-11">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput id="accounts-log-text" placeholder="IP, device, details" value={text} onChange={(e) => setText(e.target.value)} />
          </InputGroup>
        </div>
      </header>
      <p className="flex flex-none items-center gap-3 border-b px-4 py-1.5 text-xs leading-[18px] text-ink-3">
        <span>
          <span className="font-mono">{list.length}</span> {list.length === 1 ? 'entry' : 'entries'}
        </span>
        <span>Keycloak sign-in events and admin changes for every account, suspended ones included. Entries cannot be edited or deleted.</span>
        {(kind !== 'all' || who || q) && (
          <Button
            variant="link"
            size="inline"
            className="ml-auto text-xs"
            onClick={() => {
              setKind('all');
              setWho('');
              setText('');
            }}
          >
            Clear filters
          </Button>
        )}
      </p>
      <ol className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]" aria-label="Sign-in log">
        {list.slice(0, 400).map((e, i) => {
          const day = fmtDate(e.at);
          const head = i === 0 || fmtDate(list[i - 1].at) !== day;
          const tone = authEventTone(e.kind);
          const subject = nameOf(e.accountId);
          const place = placeOf(e.ip);
          return (
            <Fragment key={e.id}>
              {head && (
                <li className="sticky top-0 z-[var(--z-sticky)] border-b bg-surface px-4 pt-2.5 pb-1.5 font-mono text-xs font-medium text-ink-2" aria-hidden="true">
                  {day}
                </li>
              )}
              <li className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 border-b px-4 py-2 text-[13px] leading-5">
                <time className="font-mono text-xs leading-5 text-ink-3" dateTime={new Date(e.at).toISOString()}>
                  {fmtTime(e.at)}
                </time>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className={cn('inline-flex items-center gap-1.5 font-medium', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>
                      <span className={cn('size-2 flex-none translate-y-[-1px] rounded-full', DOT[tone])} aria-hidden="true" />
                      {AUTH_EVENT_LABEL[e.kind]}
                    </span>
                    {subject ? (
                      <button type="button" className="text-foreground underline-offset-4 hover:underline" onClick={() => navigate(`/accounts/${subject.id}`)}>
                        {subject.short}
                      </button>
                    ) : e.email ? (
                      <span className="font-mono text-xs">{e.email}</span>
                    ) : null}
                    {e.actor !== subject?.short && e.actor !== 'Unknown' && <span className="text-ink-3">by {e.actor}</span>}
                    {!subject && e.email && <span className="text-xs text-ink-3">No such account</span>}
                  </p>
                  <p className="text-xs leading-[18px] text-ink-3">
                    <span className="font-mono">{e.ip}</span> · <span className={cn(!place.known && 'text-ink-2')}>{place.label}</span> · <span className="font-mono">{e.device}</span>
                  </p>
                  {e.detail && <p className="text-[13px] leading-5 text-ink-2">{e.detail}</p>}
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
