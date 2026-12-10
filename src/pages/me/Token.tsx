import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, KeyRound, RotateCw, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { fmtDate, plural, useNow } from '../../lib';
import { daysLeft, securonixUser, TOKEN_STATE_LABEL, TOKEN_STATE_TONE, tokenState } from '../../securonix';
import { useStore, type Done } from '../../store';
import { ICON_SM, Pill, type Tone } from '../../ui';
import { ago, Fact, fmtWhen, NOTE } from '../accounts/shared';

/* Securonix token on My account, overview first: one line says whether closing on Securonix works for you, and the one
   thing to do about it; the facts and the other actions follow. Acts on the signed-in person only. */
export function SecuronixTokenSection() {
  const { myToken, account, saveMyToken, removeMyToken, testMyToken, toast } = useStore();
  const now = useNow(30_000);
  const state = tokenState(myToken, now);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const user = securonixUser(account.email);

  const test = () => {
    const done = testMyToken();
    if (done.ok) {
      setError(null);
      toast(done.text);
    } else setError(done.text);
  };
  const remove = () => {
    const done = removeMyToken();
    if (!done.ok) return setError(done.text);
    setError(null);
    toast(done.text, done.undo);
  };
  const replace = () => {
    setOpen(true);
    setError(null);
  };

  const replaceButton = !open && (
    <Button onClick={replace} className="pointer-coarse:min-h-11" data-token-primary>
      <KeyRound {...ICON_SM} />
      {state === 'none' ? 'Add token' : 'Replace token'}
    </Button>
  );
  const untested = myToken && !myToken.lastCheck && state === 'ok';

  return (
    <section className="border-b px-6 py-5 max-md:px-4" aria-labelledby="me-securonix-title" data-token-section>
      <h2 id="me-securonix-title" className="text-base leading-6 font-medium">
        Token Securonix
      </h2>
      <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
        IM2 uses this token to close incidents on Securonix in your name (<span className="font-mono">{user}</span>), not a shared account. A saved token is never shown again; you can only replace it.
      </p>

      <div className="mt-3 grid gap-3">
        {state === 'expired' && myToken ? (
          <Banner tone="red" title={`Token expired on ${fmtDate(myToken.expiresAt)} (${ago(myToken.expiresAt, now)})`} action={replaceButton}>
            You cannot close incidents on Securonix until you add a new token. Closing in IM2 works as usual.
          </Banner>
        ) : state === 'expiring' && myToken ? (
          <Banner tone="amber" title={`Token expires in ${plural(daysLeft(myToken.expiresAt, now), 'day')} (${fmtDate(myToken.expiresAt)})`} action={replaceButton}>
            Create a new token in Securonix and add it here before this one expires, so closing on Securonix never stops.
          </Banner>
        ) : state === 'none' ? (
          <Banner tone="gray" title="No token yet" action={replaceButton}>
            Until then you cannot close incidents on Securonix. Closing in IM2 works as usual.
          </Banner>
        ) : (
          untested && (
            <Banner
              tone="blue"
              title="Token saved, not tested yet"
              action={
                <Button onClick={test} className="pointer-coarse:min-h-11" data-token-test>
                  <RotateCw {...ICON_SM} />
                  Test now
                </Button>
              }
            >
              Test to confirm Securonix accepts this token.
            </Banner>
          )
        )}

        {myToken && (
          <dl className="grid grid-cols-3 gap-x-6 gap-y-3 max-sm:grid-cols-2" data-token-facts>
            <Fact label="Status">
              <Pill tone={TOKEN_STATE_TONE[state]}>{TOKEN_STATE_LABEL[state]}</Pill>
            </Fact>
            <Fact label="Set" mono>
              {fmtDate(myToken.setAt)}
            </Fact>
            <Fact label="Expires">
              <span className={cn('font-mono', state === 'expired' && 'text-bad', state === 'expiring' && 'text-warn')}>{fmtDate(myToken.expiresAt)}</span>
              {state === 'ok' && <span className="text-muted-foreground"> · {plural(daysLeft(myToken.expiresAt, now), 'day')} left</span>}
            </Fact>
            <Fact label="Last test">
              {myToken.lastCheck ? (
                <span className={cn(!myToken.lastCheck.ok && 'text-bad')}>
                  {myToken.lastCheck.ok ? 'Passed' : 'Failed'} · <span className="font-mono">{fmtWhen(myToken.lastCheck.at, now)}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">Never tested</span>
              )}
            </Fact>
            <Fact label="Last used to close">{myToken.lastUsedAt ? <span className="font-mono">{ago(myToken.lastUsedAt, now)}</span> : <span className="text-muted-foreground">Never used</span>}</Fact>
            {myToken.lastCheck && (
              <div className="col-span-3 max-sm:col-span-2">
                <Fact label="Securonix replied">
                  <span className={cn('font-mono text-xs', !myToken.lastCheck.ok && 'text-bad')}>{myToken.lastCheck.text}</span>
                </Fact>
              </div>
            )}
          </dl>
        )}

        {error && (
          <p className="text-[13px] leading-5 text-bad" role="alert" data-token-error>
            {error}
          </p>
        )}

        {open ? (
          <TokenForm
            onCancel={() => setOpen(false)}
            onSubmit={(value, expiresAt) => {
              const done = saveMyToken(value, expiresAt);
              if (done.ok) {
                toast(done.text);
                setOpen(false);
                setError(null);
              }
              return done;
            }}
          />
        ) : (
          myToken && (
            <div className="flex flex-wrap gap-2">
              {!untested && (
                <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={test} data-token-test>
                  <RotateCw />
                  Test
                </Button>
              )}
              {state === 'ok' && (
                <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={replace}>
                  <KeyRound />
                  Replace token
                </Button>
              )}
              <Button variant="ghost" size="sm" className="text-ink-2 pointer-coarse:min-h-11" onClick={remove} data-token-remove>
                <Trash2 />
                Delete token
              </Button>
            </div>
          )
        )}
        <p className={NOTE}>The token is yours alone. Admins cannot see it or set it for you, and customers never see this section.</p>
      </div>
    </section>
  );
}

/* What is wrong, what it breaks, and the one thing to do. */
const BANNER: Partial<Record<Tone, string>> = { red: 'bg-bad-wash', amber: 'bg-warn-wash', blue: 'bg-info-wash', gray: 'bg-raised' };
const BANNER_ICON: Partial<Record<Tone, string>> = { red: 'text-bad', amber: 'text-warn', blue: 'text-info', gray: 'text-ink-3' };
function Banner({ tone, title, children, action }: { tone: Tone; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 text-[13px] leading-5', BANNER[tone])} role={tone === 'red' ? 'alert' : 'status'} data-banner={tone}>
      <TriangleAlert className={cn('mt-0.5 size-4 flex-none', BANNER_ICON[tone])} aria-hidden="true" />
      <div className="grid min-w-0 flex-[1_1_220px] gap-0.5">
        <p className="font-medium">{title}</p>
        {children && <div className="text-ink-2">{children}</div>}
      </div>
      {action && <div className="flex flex-none flex-wrap gap-2">{action}</div>}
    </div>
  );
}

const DAY = 86_400_000;
const ID = 'my-securonix-token';

/* A date field holds a day; the token runs to the end of it. */
const dayValue = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const endOfDay = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d, 23, 59).getTime() : NaN;
};

/* The new token, typed into once and never read back, with its expiry and the store's answer inline.
   Show/hide works only while typing; paste works. */
function TokenForm({ onSubmit, onCancel }: { onSubmit: (value: string, expiresAt: number) => Done; onCancel: () => void }) {
  const [value, setValue] = useState('');
  const [shown, setShown] = useState(false);
  const [day, setDay] = useState(() => dayValue(Date.now() + 365 * DAY));
  const [error, setError] = useState<string | null>(null);
  const send = () => {
    if (!value.trim()) return setError('Paste the new Token.');
    const at = endOfDay(day);
    if (!(at > Date.now())) return setError('Expiry date must be in the future.');
    const done = onSubmit(value, at);
    if (!done.ok) setError(done.text);
  };
  return (
    <form
      className="grid gap-3 rounded-lg border p-3"
      noValidate
      data-secret-form={ID}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor={ID} className="text-[13px] leading-5 font-medium text-ink-2">
          New Token
        </label>
        <InputGroup className="pointer-coarse:min-h-11">
          <InputGroupInput
            id={ID}
            type={shown ? 'text' : 'password'}
            autoComplete="new-password"
            spellCheck={false}
            autoFocus
            className="font-mono"
            value={value}
            aria-invalid={(!!error && !value.trim()) || undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" aria-label={shown ? 'Hide value' : 'Show value'} aria-pressed={shown} onClick={() => setShown(!shown)} className="pointer-coarse:size-9">
              {shown ? <EyeOff /> : <Eye />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <p className="text-xs leading-[18px] text-muted-foreground">Create one in Securonix › your profile › API Token and paste it here. Once saved, IM2 never shows it again.</p>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${ID}-day`} className="text-[13px] leading-5 font-medium text-ink-2">
          Expires
        </label>
        <Input id={`${ID}-day`} type="date" className="w-44 font-mono pointer-coarse:min-h-11" value={day} onChange={(e) => setDay(e.target.value)} />
      </div>
      {error && (
        <p className="text-[13px] leading-5 text-bad" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" data-action className="pointer-coarse:min-h-11">
          <KeyRound {...ICON_SM} />
          Save token
        </Button>
        <Button type="button" variant="ghost" className="pointer-coarse:min-h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
