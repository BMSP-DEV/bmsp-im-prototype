import { useState } from 'react';
import { KeyRound, RotateCw, Trash2 } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { daysLeft, securonixUser, TOKEN_STATE_LABEL, TOKEN_STATE_TONE, tokenState } from '../../admin';
import { fmtDate, plural, useNow } from '../../lib';
import { useStore } from '../../store';
import { ICON_SM, Pill } from '../../ui';
import { ago, Banner, Fact, fmtWhen, NOTE, SecretForm } from './shared';

/* Securonix token on My account, overview first: one line says whether closing on Securonix works for you, and the one
   thing to do about it; the facts and the other actions follow. Acts on the signed-in person only. */
export function SecuronixTokenSection() {
  const { myToken, account, connections, saveMyToken, removeMyToken, testMyToken, toast } = useStore();
  const now = useNow(30_000);
  const state = tokenState(myToken, now);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const user = securonixUser(account.email);
  const siemOff = !!connections.find((c) => c.kind === 'securonix')?.disabled;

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
        {siemOff && <p className="text-[13px] leading-5 text-warn">The Securonix connection is off in Admin Console. No one can close incidents on Securonix until an admin turns it on.</p>}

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
          <SecretForm
            id="my-securonix-token"
            label="Token"
            expiry="required"
            defaultDays={365}
            submit="Save token"
            note="Create one in Securonix › your profile › API Token and paste it here. Once saved, IM2 never shows it again."
            onCancel={() => setOpen(false)}
            onSubmit={(value, expiresAt) => {
              const done = saveMyToken(value, expiresAt as number);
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
