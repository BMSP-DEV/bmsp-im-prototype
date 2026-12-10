import { useCallback, useState } from 'react';
import { Pencil, PlugZap, Power, RotateCw } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  CHECK_EVERY_MIN,
  CHECKS_KEPT,
  CONNECTION_STATE_LABEL,
  CONNECTION_STATE_TONE,
  connectionState,
  daysLeft,
  failingSince,
  type Connection,
  type ConnectionState,
} from '../../admin';
import { fmtAge, fmtDate, fmtDateTime, fmtTime, plural, useNow } from '../../lib';
import { useStore } from '../../store';
import { Field, ICON_SM, Sheet } from '../../ui';
import { ago, Banner, Breaks, Fact, fmtWhen, HEAD, hrefOf, LINK, NOTE, Part, SCROLL, SecretForm, StateWord, useAdmin, useGo } from './shared';

const RANK: Record<ConnectionState, number> = { failing: 0, expired: 0, expiring: 1, ok: 2, off: 3 };
const COLS = 'md:grid-cols-[minmax(0,1.5fr)_150px_170px_190px_minmax(0,1fr)]';

/* When the secret was replaced after the last failed check, the next step is a test, not another secret. */
const replacedSinceFail = (c: Connection) => !!c.checks[0] && !c.checks[0].ok && c.secretSetAt > c.checks[0].at;
/* A refused sign-in is fixed with a new secret; any other failure is tested again first. */
const needsSecret = (c: Connection, state: ConnectionState) => state === 'expired' || state === 'expiring' || (state === 'failing' && !replacedSinceFail(c) && /40[13]/.test(c.checks[0]?.text ?? ''));

function lastCheckText(c: Connection, now: number) {
  const last = c.checks[0];
  if (!last) return <span className="text-muted-foreground">Never checked</span>;
  return (
    <span className="font-mono text-xs">
      <span className={cn(!last.ok && 'text-bad')}>{last.ok ? 'Passed' : 'Failed'}</span> · {ago(last.at, now)}
      {last.ok && <span className="text-muted-foreground"> · {last.ms} ms</span>}
    </span>
  );
}

function secretText(c: Connection, now: number) {
  if (c.secretExpiresAt === null) return <span className="text-ink-2">{c.secretLabel} · No expiry</span>;
  const d = daysLeft(c.secretExpiresAt, now);
  return (
    <span className={cn(d <= 0 ? 'text-bad' : d <= 30 ? 'text-warn' : 'text-ink-2')}>
      {c.secretLabel} · {d <= 0 ? 'Expired' : `${plural(d, 'day')} left`}
    </span>
  );
}

export function ConnectionsTab({ pick, focus }: { pick?: string; focus?: string }) {
  const { connections, customerOf } = useStore();
  const go = useGo();
  const now = useNow(15_000);
  const list = [...connections].sort((a, b) => RANK[connectionState(a, now)] - RANK[connectionState(b, now)]);
  const open = connections.find((c) => c.id === pick);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className={cn(NOTE, 'flex-none border-b px-4 py-2 max-md:px-3')}>
        External services IM2 calls. IM2 checks each one every {CHECK_EVERY_MIN} min · Customer event pipelines are set up in{' '}
        <a className={LINK} href="#/flow">
          Flow status
        </a>{' '}
        and mail accounts in{' '}
        <a className={LINK} href="#/senders">
          Mail senders
        </a>
      </p>
      <div className={SCROLL}>
        <div className={cn(HEAD, COLS, 'gap-x-4')} aria-hidden="true">
          <span>Connection</span>
          <span>Status</span>
          <span>Last check</span>
          <span>Key</span>
          <span>If down, affects</span>
        </div>
        <ul aria-label="Connections">
          {list.map((c) => {
            const state = connectionState(c, now);
            return (
              <li key={c.id} className="border-b">
                <button
                  type="button"
                  className={cn('grid w-full gap-x-4 gap-y-1 px-4 py-2.5 text-left text-[13px] leading-5 outline-none hover:bg-surface-2 focus-visible:bg-surface-2 grid-cols-[minmax(0,1fr)_auto] max-md:px-3', COLS, pick === c.id && 'bg-surface-2')}
                  onClick={() => go(`/connections/${c.id}`)}
                  data-connection={c.id}
                >
                  <span className="min-w-0">
                    <span className={cn('block truncate font-medium', state === 'off' && 'text-ink-2')}>{c.name}</span>
                    <span className="block truncate text-xs leading-[18px] text-muted-foreground">{c.customerId ? `For ${customerOf(c.customerId)?.name ?? ''} · ` : ''}{c.purpose}</span>
                  </span>
                  <span className="max-md:text-right">
                    <StateWord tone={CONNECTION_STATE_TONE[state]}>{CONNECTION_STATE_LABEL[state]}</StateWord>
                  </span>
                  <span className="max-md:col-span-2">{state === 'off' && c.disabled ? <span className="text-xs text-muted-foreground">Checks paused since {fmtDate(c.disabled.at)}</span> : lastCheckText(c, now)}</span>
                  <span className="text-xs leading-5 max-md:col-span-2">{secretText(c, now)}</span>
                  <span className="truncate text-xs leading-5 text-ink-2 max-md:hidden">{c.usedBy.map((u) => u.label).join(', ')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {open && <ConnectionSheet key={open.id} c={open} focus={focus} />}
    </div>
  );
}

function ConnectionSheet({ c, focus }: { c: Connection; focus?: string }) {
  const { testConnection, setConnectionSecret, setConnectionEnabled, saveConnection, toast, customerOf } = useStore();
  const { base, canManage } = useAdmin();
  const go = useGo();
  const now = useNow(1000);
  const state = connectionState(c, now);
  const [secretOpen, setSecretOpen] = useState(canManage && focus === 'secret');
  const [editing, setEditing] = useState(false);
  const [offOpen, setOffOpen] = useState(false);
  const [url, setUrl] = useState(c.url);
  const [account, setAccount] = useState(c.account);
  const [note, setNote] = useState('');
  const [error, setError] = useState<{ where: 'edit' | 'off' | 'test'; text: string } | null>(null);
  const [secretDirty, setSecretDirty] = useState(false);
  const onDirty = useCallback((d: boolean) => setSecretDirty(d), []);
  const dirty = secretDirty || (editing && (url !== c.url || account !== c.account)) || (offOpen && note.trim().length > 0);

  const test = () => {
    const done = testConnection(c.id);
    if (done.ok) {
      setError(null);
      toast(done.text);
    } else setError({ where: 'test', text: done.text });
  };
  const turnOn = () => {
    const done = setConnectionEnabled(c.id, true, '');
    if (done.ok) toast(done.text, done.undo);
    else setError({ where: 'off', text: done.text });
  };
  const turnOff = () => {
    const done = setConnectionEnabled(c.id, false, note);
    if (!done.ok) return setError({ where: 'off', text: done.text });
    toast(done.text, done.undo);
    setOffOpen(false);
    setNote('');
  };
  const save = () => {
    const done = saveConnection(c.id, { url, account });
    if (!done.ok) return setError({ where: 'edit', text: done.text });
    toast(done.text, done.undo);
    setEditing(false);
    setError(null);
  };
  const openSecret = () => {
    setSecretOpen(true);
    window.setTimeout(() => document.getElementById(`secret-${c.id}`)?.scrollIntoView({ block: 'center' }), 0);
  };

  const since = failingSince(c);
  const lastOk = c.checks.find((x) => x.ok);
  const secretAction = `${state === 'expiring' ? 'Replace' : 'Enter new'} ${c.secretLabel}`;
  const primary =
    !canManage || secretOpen
      ? null
      : state === 'off'
        ? { label: 'Turn back on', icon: Power, run: turnOn }
        : needsSecret(c, state)
          ? { label: secretAction, icon: PlugZap, run: openSecret }
          : { label: 'Test now', icon: RotateCw, run: test };
  const primaryButton = primary && (
    <Button onClick={primary.run} className="pointer-coarse:min-h-11" data-action data-primary>
      <primary.icon {...ICON_SM} />
      {primary.label}
    </Button>
  );

  return (
    <Sheet title={c.name} onClose={() => go('/connections')} width={600} dirty={dirty}>
      <div className="grid gap-3 pt-3" data-sheet="connection">
        {state === 'off' && c.disabled ? (
          <Banner tone="gray" title={`Off since ${fmtDateTime(c.disabled.at)} by ${c.disabled.by}`} action={primaryButton}>
            <p>{c.disabled.note}</p>
            <p className="mt-1">
              <Breaks items={c.usedBy} lead="No data from this system meanwhile:" />
            </p>
          </Banner>
        ) : state === 'failing' ? (
          <Banner tone="red" title={replacedSinceFail(c) ? `Replaced ${c.secretLabel}, waiting for a test result` : `Cannot connect${since ? ` since ${fmtTime(since)} (${fmtAge(now - since)})` : ''}`} action={primaryButton}>
            <p>
              Last check: <span className="font-mono">{c.checks[0]?.text}</span>
            </p>
            <p>
              <Breaks items={c.usedBy} lead="Stopped:" />
            </p>
          </Banner>
        ) : state === 'expired' && c.secretExpiresAt ? (
          <Banner tone="red" title={`${c.secretLabel} expired on ${fmtDateTime(c.secretExpiresAt)}`} action={primaryButton}>
            <p>
              <Breaks items={c.usedBy} lead="Stopped:" />
            </p>
          </Banner>
        ) : state === 'expiring' && c.secretExpiresAt ? (
          <Banner tone="amber" title={`${c.secretLabel} expires in ${plural(daysLeft(c.secretExpiresAt, now), 'day')} (${fmtDate(c.secretExpiresAt)})`} action={primaryButton}>
            <p>
              <Breaks items={c.usedBy} lead="Stops if it expires:" />
            </p>
          </Banner>
        ) : (
          primaryButton && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] leading-5 text-ink-2">Working · last check passed {c.checks[0] ? ago(c.checks[0].at, now) : ''}</span>
              <span className="ml-auto">{primaryButton}</span>
            </div>
          )
        )}
        {error?.where === 'test' && <p className="text-[13px] leading-5 text-bad" role="alert">{error.text}</p>}
      </div>

      <Part title="What it is for">
        <p className="text-[13px] leading-5">{c.purpose}</p>
        <p className="mt-1 text-[13px] leading-5 text-ink-2">
          <Breaks items={c.usedBy} lead="If down, affects:" />
        </p>
        {c.customerId && <p className={cn(NOTE, 'mt-1')}>Used for {customerOf(c.customerId)?.name} only.</p>}
      </Part>

      <Part title={c.secretLabel}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 max-sm:grid-cols-1">
          <Fact label="Last set">
            <span className="font-mono">{fmtDateTime(c.secretSetAt)}</span> by {c.secretSetBy}
          </Fact>
          <Fact label="Expires">
            {c.secretExpiresAt === null ? (
              'No expiry'
            ) : (
              <span className={cn(state === 'expired' && 'text-bad', state === 'expiring' && 'text-warn')}>
                <span className="font-mono">{fmtDate(c.secretExpiresAt)}</span> · {daysLeft(c.secretExpiresAt, now) <= 0 ? 'Expired' : `${plural(daysLeft(c.secretExpiresAt, now), 'day')} left`}
              </span>
            )}
          </Fact>
        </dl>
        <p className={cn(NOTE, 'mt-2')}>A saved value is never shown again; you can only replace it.</p>
        {canManage &&
          (secretOpen ? (
            <div className="mt-3">
              <SecretForm
                id={`secret-${c.id}`}
                label={c.secretLabel}
                expiry="optional"
                submit={`Save ${c.secretLabel}`}
                onDirty={onDirty}
                onCancel={() => setSecretOpen(false)}
                onSubmit={(value, expiresAt) => {
                  const done = setConnectionSecret(c.id, value, expiresAt);
                  if (done.ok) {
                    toast(done.text);
                    setSecretOpen(false);
                  }
                  return done;
                }}
              />
            </div>
          ) : (
            !needsSecret(c, state) && (
              <Button variant="outline" size="sm" className="mt-3 pointer-coarse:min-h-11" onClick={openSecret} data-action>
                {secretAction}
              </Button>
            )
          ))}
      </Part>

      <Part
        title="URL and account"
        aside={
          canManage &&
          !editing && (
            <Button variant="ghost" size="xs" className="pointer-coarse:min-h-11" onClick={() => setEditing(true)} data-action>
              <Pencil />
              Edit
            </Button>
          )
        }
      >
        {editing ? (
          <form
            className="grid gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Field label="URL">
              <Input className="font-mono pointer-coarse:min-h-11" value={url} aria-invalid={error?.where === 'edit' || undefined} onChange={(e) => setUrl(e.target.value)} autoFocus />
            </Field>
            <Field label="Account IM2 signs in with" hint="Not a secret">
              <Input className="font-mono pointer-coarse:min-h-11" value={account} onChange={(e) => setAccount(e.target.value)} />
            </Field>
            {error?.where === 'edit' && <p className="text-[13px] leading-5 text-bad" role="alert">{error.text}</p>}
            <div className="flex gap-2">
              <Button type="submit" variant="outline" className="pointer-coarse:min-h-11" data-action>
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="pointer-coarse:min-h-11"
                onClick={() => {
                  setEditing(false);
                  setUrl(c.url);
                  setAccount(c.account);
                  setError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-y-2">
            <Fact label="URL" mono>
              {c.url}
            </Fact>
            <Fact label="Account IM2 signs in with" mono>
              {c.account}
            </Fact>
            <Fact label="Last edited">
              <span className="font-mono">{fmtDateTime(c.updatedAt)}</span> by {c.updatedBy}
            </Fact>
          </dl>
        )}
      </Part>

      <Part title="Checks" aside={`Last ${CHECKS_KEPT} · every ${CHECK_EVERY_MIN} min`}>
        <p className="mb-2 text-[13px] leading-5 text-ink-2">
          {c.checks.length === 0
            ? 'Never checked'
            : lastOk
              ? <>Last passed <span className="font-mono">{fmtWhen(lastOk.at, now)}</span>{c.quota && <> · quota today <span className="font-mono">{c.quota.used.toLocaleString()} / {c.quota.limit.toLocaleString()}</span> calls/{c.quota.per === 'day' ? 'day' : 'min'}</>}</>
              : `Failed all of the last ${c.checks.length} checks`}
        </p>
        <ol className="grid rounded-lg border" data-checks>
          {c.checks.map((x, i) => (
            <li key={`${x.at}-${i}`} className="grid grid-cols-[96px_14px_64px_minmax(0,1fr)] items-baseline gap-x-2 border-b px-3 py-1.5 text-xs leading-[18px] last:border-b-0 max-sm:grid-cols-[80px_14px_minmax(0,1fr)]">
              <span className="font-mono text-muted-foreground">{fmtWhen(x.at, now)}</span>
              <span className={cn('size-2 translate-y-[-1px] rounded-full', x.ok ? 'bg-ink-3' : 'bg-bad')} aria-label={x.ok ? 'Passed' : 'Failed'} />
              <span className="font-mono text-muted-foreground max-sm:hidden">{x.ms} ms</span>
              <span className={cn('truncate', !x.ok && 'text-bad')} title={x.text}>
                {x.text}
              </span>
            </li>
          ))}
        </ol>
        {canManage && state !== 'off' && primary?.label !== 'Test now' && (
          <Button variant="outline" size="sm" className="mt-3 pointer-coarse:min-h-11" onClick={test} data-action>
            <RotateCw />
            Test now
          </Button>
        )}
      </Part>

      {canManage && state !== 'off' && (
        <Part title="Turn off connection">
          {offOpen ? (
            <div className="grid gap-3">
              <p className="text-[13px] leading-5 text-ink-2">
                While it is off, IM2 stops checking and does not call {c.name}. <Breaks items={c.usedBy} lead="No data for:" />
              </p>
              <Field label="Reason" hint="So whoever finds it knows why, and when to turn it back on">
                <Textarea value={note} rows={2} autoFocus onChange={(e) => setNote(e.target.value)} aria-invalid={error?.where === 'off' || undefined} />
              </Field>
              {error?.where === 'off' && <p className="text-[13px] leading-5 text-bad" role="alert">{error.text}</p>}
              <div className="flex gap-2">
                <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad pointer-coarse:min-h-11" disabled={!note.trim()} onClick={turnOff} data-action>
                  Turn off {c.name}
                </Button>
                <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setOffOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => setOffOpen(true)} data-action>
              <Power />
              Turn off connection
            </Button>
          )}
        </Part>
      )}

      <p className="-mx-5 px-5 pt-1 text-xs leading-[18px]">
        <a className={LINK} href={hrefOf(base, `/log/${c.id}`)}>
          View change log for {c.name}
        </a>
      </p>
    </Sheet>
  );
}
