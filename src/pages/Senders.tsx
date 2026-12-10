import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { AlertTriangle, Check, KeyRound, PlugZap, Plus, RotateCw, Send, Trash2, X } from 'lucide-react';
import { fmtAge, fmtDate, fmtDateTime, fmtTime, navigate, plural, useNow } from '../lib';
import { defaultSmtp, needsAction, SEND_CAUSE_LABEL, SMTP_KIND_LABEL, smtpOf, smtpProblem } from '../sends';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { Field, ICON_SM, Pill, Segmented, Toggle, type Tone } from '../ui';
import type { Customer, SendAttempt, SmtpConfig } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Item } from '@/components/ui/item';
import { NativeSelect } from '@/components/ui/native-select';

const NOTE = 'text-xs leading-[18px] text-muted-foreground';
const H3 = 'text-base leading-6 font-medium';
const LINK = 'text-brand underline-offset-4 hover:underline';
const DAY = 86_400_000;
/* A secret this close to running out is worth a look before it stops the mail. */
const SOON = 30 * DAY;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The lifetimes Azure offers for a client secret. */
const MONTHS = [6, 12, 18, 24];
const NEW = 'new';
const DOT: Record<Tone, string> = { red: 'bg-bad', orange: 'bg-[var(--orange)]', amber: 'bg-warn', accent: 'bg-brand', blue: 'bg-info', green: 'bg-ok', gray: 'bg-ink-3' };

/* What the form edits. Secrets, test results and who-changed-what are kept by the store and never typed here. */
const FIELD_KEYS = ['name', 'kind', 'host', 'port', 'security', 'username', 'tenantId', 'clientId', 'from', 'fromName', 'mode', 'behalfOf', 'isDefault'] as const;
type Fields = Pick<SmtpConfig, (typeof FIELD_KEYS)[number]>;
type ErrorKey = 'name' | 'host' | 'port' | 'username' | 'tenantId' | 'clientId' | 'from' | 'behalfOf' | 'secret';

interface Draft {
  fields: Fields;
  /* null keeps the stored secret; a string is a new one being typed. */
  secret: string | null;
  months: number;
  touched: ErrorKey[];
  /* Save or test was pressed once, so every problem shows, not only the fields already left. */
  tried: boolean;
}

interface Outcome {
  key: string;
  at: number;
  ok: boolean;
  text: string;
}

const fieldsOf = (cfg: SmtpConfig) => Object.fromEntries(FIELD_KEYS.map((k) => [k, cfg[k]])) as Fields;
const freshDraft = (cfg: SmtpConfig, isNew: boolean): Draft => ({ fields: fieldsOf(cfg), secret: isNew ? '' : null, months: 24, touched: [], tried: false });
/* What the secret is called mid-sentence, and at the start of one. */
const secretName = (kind: SmtpConfig['kind']) => (kind === 'o365' ? 'client secret' : 'password');
const secretTitle = (kind: SmtpConfig['kind']) => (kind === 'o365' ? 'Client secret' : 'Password');

function addMonths(ts: number, months: number) {
  const d = new Date(ts);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

function blankConfig(): SmtpConfig {
  return {
    id: NEW,
    name: '',
    kind: 'smtp',
    host: '',
    port: 587,
    security: 'starttls',
    username: '',
    tenantId: '',
    clientId: '',
    from: '',
    fromName: '',
    mode: 'direct',
    behalfOf: '',
    isDefault: false,
    secretSetAt: 0,
    secretSetBy: '',
    secretExpiresAt: null,
    lastTest: null,
    updatedAt: 0,
    updatedBy: '',
  };
}

/* One line for the list: a problem first, then a secret about to run out, then the last test. */
function healthOf(cfg: SmtpConfig, now: number): { tone: Tone; text: string; title?: string } {
  const problem = smtpProblem(cfg, now);
  if (problem) return { tone: 'red', text: problem };
  if (cfg.secretExpiresAt !== null && cfg.secretExpiresAt - now < SOON) {
    return { tone: 'amber', text: `${secretTitle(cfg.kind)} expires in ${fmtAge(cfg.secretExpiresAt - now)}`, title: fmtDateTime(cfg.secretExpiresAt) };
  }
  if (!cfg.lastTest) return { tone: 'gray', text: 'Not tested yet' };
  const ago = now - cfg.lastTest.at < 60_000 ? 'just now' : `${fmtAge(now - cfg.lastTest.at)} ago`;
  return { tone: cfg.lastTest.ok ? 'green' : 'red', text: `Test ${cfg.lastTest.ok ? 'passed' : 'failed'} ${ago}`, title: fmtDateTime(cfg.lastTest.at) };
}

/* The store's test, for settings that are not saved yet: same answers, nothing recorded. */
function simulateTest(cfg: SmtpConfig, now: number) {
  if (smtpProblem(cfg, now)) {
    return { ok: false, text: cfg.kind === 'o365' ? 'Microsoft 365 refused a token: client secret expired (AADSTS7000222)' : '535 5.7.8 Authentication credentials invalid' };
  }
  return { ok: true, text: cfg.kind === 'o365' ? `Got a token and opened mailbox ${cfg.from}` : `Connected to ${cfg.host}:${cfg.port} and signed in` };
}

function errorsOf(d: Draft, base: SmtpConfig, isNew: boolean, smtps: SmtpConfig[]) {
  const f = d.fields;
  const e: Partial<Record<ErrorKey, string>> = {};
  const name = f.name.trim();
  if (!name) e.name = 'Enter a sender name.';
  else if (smtps.some((s) => s.id !== base.id && s.name.trim() === name)) e.name = 'Another sender already has this name.';
  if (f.kind === 'smtp') {
    if (!f.host.trim()) e.host = 'Enter the mail server host.';
    if (!Number.isInteger(f.port) || f.port < 1 || f.port > 65535) e.port = 'Port must be between 1 and 65535.';
    if (!f.username.trim()) e.username = 'Enter a username.';
  } else {
    for (const [key, label] of [
      ['tenantId', 'Tenant ID'],
      ['clientId', 'Client ID'],
    ] as const) {
      const value = f[key].trim();
      if (!GUID.test(value)) e[key] = value ? `${label} must be a 36-character GUID, e.g. 0a7d3b91-2c64-4f1e-8b5d-c93e6f20a714.` : `Enter the ${label}.`;
    }
  }
  const from = f.from.trim();
  if (!EMAIL.test(from)) e.from = from ? 'Enter a valid email address.' : f.kind === 'o365' ? 'Enter the mailbox to send from.' : 'Enter the sender email.';
  const behalf = f.behalfOf.trim();
  if (f.mode === 'behalf' && !EMAIL.test(behalf)) e.behalfOf = behalf ? 'Enter a valid email address.' : 'Enter the email to send on behalf of.';
  /* A new sender, or one that changed kind, has no secret that fits it yet. */
  const needSecret = isNew || f.kind !== base.kind;
  if ((needSecret || d.secret !== null) && !d.secret) {
    const what = secretName(f.kind);
    e.secret = isNew ? `Enter the ${what}.` : needSecret ? `Type changed. Enter a new ${what}.` : `Enter a new ${what}, or select Keep current ${what}.`;
  }
  return e;
}

/* After an action that shows problems, the first one gets the cursor. */
const focusFirstError = () => window.setTimeout(() => document.querySelector<HTMLElement>('.sender-detail [aria-invalid="true"]')?.focus(), 0);

export function SendersPage({ senderId }: { senderId?: string }) {
  const { smtps, customers, sends, customerOf, saveSmtp, removeSmtp, testSmtp, retrySend, toast, me, can } = useStore();
  /* Senders edit only tests; adding, editing, deleting and the secret are manage. Resending stuck mail is deliveries edit. */
  const canManage = can('senders', 'manage');
  const canTest = can('senders', 'edit');
  const canRetry = can('deliveries', 'edit');
  const now = useNow(30_000);
  const [blank, setBlank] = useState(blankConfig);
  const creating = senderId === NEW && canManage;
  const base = creating ? blank : (smtps.find((s) => s.id === senderId) ?? defaultSmtp(smtps));
  const key = creating ? NEW : base.id;

  const [edit, setEdit] = useState<{ key: string; draft: Draft } | null>(null);
  /* Something asked for while there are unsaved changes; it waits for save or discard. */
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [localTest, setLocalTest] = useState<Outcome | null>(null);
  const [mailTo, setMailTo] = useState('');
  const [mailToError, setMailToError] = useState('');
  const [mailResult, setMailResult] = useState<Outcome | null>(null);
  const [retried, setRetried] = useState<(Outcome & { sent: number; total: number }) | null>(null);

  /* Another sender, another form: nothing typed for the last one carries over. */
  useEffect(() => {
    setEdit((e) => (e && e.key !== key ? null : e));
    setPending(null);
    setBlocked(false);
    setMailToError('');
    /* On a phone the list is a strip that swipes; keep the open sender in it. */
    document.querySelector('.split-nav [aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [key]);

  const draft = edit?.key === key ? edit.draft : freshDraft(base, creating);
  const f = draft.fields;
  const setDraft = (patch: Partial<Draft>) => setEdit({ key, draft: { ...draft, ...patch } });
  const setFields = (patch: Partial<Fields>) => setDraft({ fields: { ...f, ...patch } });
  const touch = (k: ErrorKey) => !draft.touched.includes(k) && setDraft({ touched: [...draft.touched, k] });

  const changed = JSON.stringify(f) !== JSON.stringify(fieldsOf(base)) || !!draft.secret;
  const errors = errorsOf(draft, base, creating, smtps);
  const shown = (k: ErrorKey) => (draft.tried || draft.touched.includes(k) ? errors[k] : undefined);
  const hint = (k: ErrorKey, note?: ReactNode) => {
    const err = shown(k);
    return err ? <span className="text-bad">{err}</span> : note;
  };
  const needSecret = creating || f.kind !== base.kind;
  const secretOpen = needSecret || draft.secret !== null;

  /* The settings as they would be if saved now: what a test of unsaved changes runs against. */
  const effective: SmtpConfig = {
    ...base,
    ...f,
    ...(draft.secret ? { secretExpiresAt: f.kind === 'o365' ? addMonths(Date.now(), draft.months) : null } : {}),
  };

  const users = creating ? [] : customers.filter((c) => smtpOf(c, smtps).id === base.id);
  const stuck = creating ? [] : sends.filter((s) => s.smtpId === base.id && needsAction(s) && s.cause === 'smtp-auth');
  const problem = creating ? null : smtpProblem(base, now);
  const expiresSoon = !creating && !problem && base.secretExpiresAt !== null && base.secretExpiresAt - now < SOON;

  const guard = (run: () => void) => {
    if (changed) setPending({ run });
    else run();
  };
  const guardClick = (href: string) => (e: MouseEvent) => {
    if (!changed) return;
    e.preventDefault();
    setPending({ run: () => navigate(href) });
  };

  const save = (after?: () => void) => {
    if (Object.keys(errors).length) {
      setDraft({ tried: true });
      setPending(null);
      focusFirstError();
      return;
    }
    const at = Date.now();
    const trimmed: Fields = {
      ...f,
      name: f.name.trim(),
      host: f.host.trim(),
      username: f.username.trim(),
      tenantId: f.tenantId.trim(),
      clientId: f.clientId.trim(),
      from: f.from.trim(),
      fromName: f.fromName.trim(),
      behalfOf: f.mode === 'behalf' ? f.behalfOf.trim() : '',
    };
    const next: SmtpConfig = {
      ...base,
      ...trimmed,
      id: creating ? `smtp-${at.toString(36)}` : base.id,
      updatedAt: at,
      updatedBy: me.name,
      /* A new secret starts a new history: the old test said nothing about it. */
      ...(draft.secret ? { secretSetAt: at, secretSetBy: me.name, secretExpiresAt: f.kind === 'o365' ? addMonths(at, draft.months) : null, lastTest: null } : {}),
    };
    const before = base;
    const formerDefault = defaultSmtp(smtps);
    saveSmtp(next);
    setEdit(null);
    setPending(null);
    setLocalTest(null);
    if (creating) {
      setBlank(blankConfig());
      toast(`Added ${next.name}`, () => {
        removeSmtp(next.id);
        if (next.isDefault) saveSmtp(formerDefault);
      });
      navigate(`/senders/${next.id}`);
    } else {
      toast(draft.secret ? `Saved ${next.name} with a new ${secretName(next.kind)}` : `Saved ${next.name}`, () => {
        saveSmtp(before);
        /* Taking back "use as Default" hands the mark back to the one that had it. */
        if (next.isDefault && !before.isDefault) saveSmtp(formerDefault);
      });
    }
    after?.();
  };

  const cancel = () => {
    setEdit(null);
    setPending(null);
    if (creating) navigate('/senders');
  };

  const startNew = () =>
    guard(() => {
      setEdit(null);
      setBlank(blankConfig());
      navigate(`/senders/${NEW}`);
    });

  const changeSecret = () => {
    setDraft({ secret: '' });
    window.setTimeout(() => document.getElementById('sender-secret')?.focus(), 0);
  };

  const remove = () => {
    if (users.length) {
      setBlocked(true);
      return;
    }
    const gone = base;
    removeSmtp(gone.id);
    navigate('/senders');
    toast(`Deleted ${gone.name}`, () => {
      saveSmtp(gone);
      navigate(`/senders/${gone.id}`);
    });
  };

  const CONNECTION: ErrorKey[] = f.kind === 'smtp' ? ['host', 'port', 'username', 'from', 'secret'] : ['tenantId', 'clientId', 'from', 'secret'];
  const runTest = () => {
    if (CONNECTION.some((k) => errors[k])) {
      setDraft({ tried: true });
      focusFirstError();
      return;
    }
    const at = Date.now();
    if (!creating && !changed) {
      testSmtp(base.id);
      setLocalTest(null);
    } else setLocalTest({ key, at, ...simulateTest(effective, at) });
  };

  const sendTestMail = () => {
    const to = mailTo.trim();
    if (!EMAIL.test(to)) {
      setMailToError(to ? 'Enter a valid email address.' : 'Enter an email to receive the test.');
      window.setTimeout(() => document.getElementById('sender-mail-to')?.focus(), 0);
      return;
    }
    setMailToError('');
    const at = Date.now();
    const broken = smtpProblem(effective, at);
    const shownFrom = f.mode === 'behalf' ? f.behalfOf.trim() : f.from.trim();
    setMailResult({
      key,
      at,
      ok: !broken,
      text: broken
        ? `Not sent: ${effective.kind === 'o365' ? `AADSTS7000222: The provided client secret keys for app '${effective.name}' are expired.` : '535 5.7.8 Authentication credentials invalid'}`
        : `Sent to ${to}. Check that the inbox shows the sender as ${f.fromName.trim() || shownFrom}.`,
    });
  };

  const retryAll = () => {
    const results = stuck.map((s) => retrySend(s.id));
    const sent = results.filter((r) => r.state === 'sent').length;
    setRetried({ key, at: Date.now(), ok: sent === results.length, text: '', sent, total: results.length });
    toast(sent === results.length ? `Resent ${plural(sent, 'email')}` : `Resent ${sent} of ${plural(results.length, 'email')}. The rest still failed.`);
  };

  const test = localTest?.key === key && (!base.lastTest || localTest.at > base.lastTest.at) ? { ...localTest, unsaved: true } : base.lastTest ? { ...base.lastTest, unsaved: false } : null;
  const ordered = [...smtps].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  const kindLabel = SMTP_KIND_LABEL[f.kind];
  const secretLabel = secretTitle(f.kind);

  const fromField = (
    <Field label={f.kind === 'o365' ? 'Mailbox to send from' : 'Sender email'} hint={hint('from', f.kind === 'o365' ? 'The Microsoft 365 mailbox the app sends from' : undefined)}>
      <Input className="font-mono" type="email" value={f.from} aria-invalid={!!shown('from')} onChange={(e) => setFields({ from: e.target.value })} onBlur={() => touch('from')} />
    </Field>
  );

  return (
    <>
      <PageBar title="Mail senders" meta={<span className="font-mono text-sm text-muted-foreground">{smtps.length}</span>}>
        {canManage && (
          <Button variant="outline" size="sm" onClick={startNew} disabled={creating}>
            <Plus {...ICON_SM} className="text-muted-foreground" />
            Add sender
          </Button>
        )}
      </PageBar>
      <div className="split">
        <aside className="split-list border-r max-md:border-r-0 max-md:border-b" aria-label="Mail senders">
          <nav className="split-nav flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-4 max-md:flex-row max-md:overflow-x-auto max-md:p-3">
            {creating && (
              <Item asChild size="sm" variant="outline" className="picked flex-none flex-col items-stretch gap-0.5 rounded-lg border-picked bg-picked p-3 max-md:w-[248px]">
                <a href={`#/senders/${NEW}`} aria-current="true">
                  <span className="truncate">{f.name.trim() || 'New sender'}</span>
                  <span className={NOTE}>{kindLabel} · Unsaved</span>
                </a>
              </Item>
            )}
            {ordered.map((cfg) => (
              <SenderCard
                key={cfg.id}
                cfg={cfg}
                active={!creating && cfg.id === base.id}
                users={customers.filter((c) => smtpOf(c, smtps).id === cfg.id).length}
                stuck={sends.filter((s) => s.smtpId === cfg.id && needsAction(s) && s.cause === 'smtp-auth').length}
                now={now}
                onClick={guardClick(`/senders/${cfg.id}`)}
              />
            ))}
          </nav>
        </aside>

        <section className="split-detail sender-detail" aria-label={creating ? 'New sender' : base.name}>
          <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b p-4 max-md:px-3 max-md:py-3">
            <div className="flex min-w-[12rem] flex-1 flex-col">
              <h2 className="text-[22px] leading-[30px] font-normal [overflow-wrap:anywhere]">{creating ? f.name.trim() || 'New sender' : base.name}</h2>
              <span className={NOTE}>
                {creating ? (
                  'Unsaved. Fill in the details, then select Add sender.'
                ) : (
                  <>
                    {SMTP_KIND_LABEL[base.kind]}
                    {base.isDefault && ' · Default'} · Last edited <span className="font-mono">{fmtDateTime(base.updatedAt)}</span> by {base.updatedBy}
                  </>
                )}
              </span>
            </div>
            {creating || changed ? (
              <div className="flex flex-wrap items-center gap-2">
                {changed && <Pill tone="amber">Unsaved</Pill>}
                <Button type="submit" form="sender-form">
                  <Check {...ICON_SM} />
                  {creating ? 'Add sender' : 'Save'}
                </Button>
                <Button variant="outline" onClick={cancel}>
                  Cancel
                </Button>
              </div>
            ) : (
              canManage &&
              !base.isDefault && (
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Delete ${base.name}`} title="Delete this sender" onClick={remove}>
                  <Trash2 {...ICON_SM} />
                </Button>
              )
            )}
          </header>

          {(pending || blocked || problem || expiresSoon || (stuck.length > 0 && !creating)) && (
            <div className="flex flex-none flex-col gap-2 px-4 pt-3 max-md:px-3">
              {pending && (
                <Alert variant="warning" className="flex flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                  <AlertTriangle />
                  <AlertTitle className="flex-1">You have unsaved changes</AlertTitle>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" onClick={() => save(pending.run)}>
                      Save and continue
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-bad text-bad hover:text-bad dark:border-bad"
                      onClick={() => {
                        const run = pending.run;
                        setPending(null);
                        setEdit(null);
                        run();
                      }}
                    >
                      Discard changes
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
                      Keep editing
                    </Button>
                  </div>
                </Alert>
              )}

              {blocked && (
                <Alert variant="warning" className="pr-10">
                  <AlertTriangle />
                  <AlertTitle>
                    Can't delete {base.name}. It still sends for {plural(users.length, 'customer')}.
                  </AlertTitle>
                  <AlertDescription>
                    <span>
                      {users.map((c, i) => (
                        <span key={c.id}>
                          {i > 0 && ', '}
                          <a className={LINK} href={`#/customers/${c.id}`}>
                            {c.name}
                          </a>
                        </span>
                      ))}
                    </span>
                    <span>Move these customers to another sender in Customers first, then delete.</span>
                  </AlertDescription>
                  <Button variant="ghost" size="icon-sm" className="absolute top-1.5 right-1.5 text-muted-foreground" aria-label="Close" onClick={() => setBlocked(false)}>
                    <X {...ICON_SM} />
                  </Button>
                </Alert>
              )}

              {problem ? (
                <Alert className="flex flex-wrap items-center gap-x-3 gap-y-2 border-transparent bg-bad-wash text-foreground [&>svg]:translate-y-0 [&>svg]:text-bad">
                  <AlertTriangle />
                  <div className="min-w-[14rem] flex-1">
                    <AlertTitle>Can't send through this sender: {problem}</AlertTitle>
                    <AlertDescription className="text-ink-2">
                      {users.length > 0 && `Not sending for ${plural(users.length, 'customer')}`}
                      {stuck.length > 0 && ` · ${plural(stuck.length, 'email')} stuck`}
                      {canManage &&
                        (base.kind === 'o365'
                          ? ' · Create a new client secret in Azure (App registrations › Certificates & secrets) and enter it here.'
                          : ' · Get a new password from the mail server admin and enter it here.')}
                    </AlertDescription>
                  </div>
                  {secretOpen ? (
                    <span className={NOTE}>Save first, then resend the stuck emails.</span>
                  ) : (
                    canManage && (
                      <Button size="sm" onClick={changeSecret}>
                        <KeyRound {...ICON_SM} />
                        Enter new {secretName(base.kind)}
                      </Button>
                    )
                  )}
                </Alert>
              ) : stuck.length > 0 ? (
                <Alert variant="info" className="flex flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                  <RotateCw />
                  <div className="min-w-[14rem] flex-1">
                    <AlertTitle>This sender works again. Failed emails still stuck: {stuck.length}</AlertTitle>
                    <AlertDescription>{!canRetry ? 'The original emails stay in the Outbox.' : changed ? 'Save your changes first, then resend.' : 'Resends with the current recipients and incident details. The original emails stay in the Outbox.'}</AlertDescription>
                  </div>
                  {!changed && canRetry && (
                    <Button onClick={retryAll}>
                      <Send {...ICON_SM} />
                      Resend {plural(stuck.length, 'stuck email')}
                    </Button>
                  )}
                </Alert>
              ) : (
                expiresSoon &&
                base.secretExpiresAt !== null && (
                  <Alert variant="warning" className="flex flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                    <AlertTriangle />
                    <div className="min-w-[14rem] flex-1">
                      <AlertTitle>
                        {secretTitle(base.kind)} expires in {fmtAge(base.secretExpiresAt - now)} (<span className="font-mono">{fmtDateTime(base.secretExpiresAt)}</span>)
                      </AlertTitle>
                      <AlertDescription>
                        {users.length > 0 ? `After that, email to ${plural(users.length, 'customer')} stops.${canManage ? ' Enter a new secret before then.' : ''}` : canManage ? 'Enter a new secret before it expires.' : 'No customers use this sender yet.'}
                      </AlertDescription>
                    </div>
                    {!secretOpen && canManage && (
                      <Button variant="outline" size="sm" onClick={changeSecret}>
                        <KeyRound {...ICON_SM} />
                        Enter new {secretName(base.kind)}
                      </Button>
                    )}
                  </Alert>
                )
              )}
            </div>
          )}

          {/* Wide: the form on the left, how it is doing on the right, each scrolling on its own. */}
          <div className="min-h-0 flex-1 overflow-auto xl:grid xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:overflow-hidden">
            <form
              id="sender-form"
              noValidate
              className="flex flex-col xl:min-h-0 xl:overflow-auto xl:border-r"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              {/* Read-only below manage: every value stays readable in its control. */}
              <fieldset disabled={!canManage} className="contents">
                <div className="flex flex-col gap-4 border-b p-4 max-md:px-3">
                  <Field label="Sender name" hint={hint('name', 'Your team sees this in lists and in Customers. Customers do not see it.')}>
                    <Input value={f.name} aria-invalid={!!shown('name')} autoFocus={creating} onChange={(e) => setFields({ name: e.target.value })} onBlur={() => touch('name')} />
                  </Field>
                  <Field label="Type" hint={!creating && f.kind !== base.kind ? `Type changed. Enter a new ${secretName(f.kind)} below.` : undefined}>
                    <Segmented
                      disabled={!canManage}
                      label="Sender type"
                      value={f.kind}
                      onChange={(kind) => setFields({ kind })}
                      options={[
                        { id: 'smtp', label: 'SMTP' },
                        { id: 'o365', label: 'Microsoft 365' },
                      ]}
                    />
                  </Field>
                </div>

                <div className="flex flex-col gap-4 border-b p-4 max-md:px-3">
                  <div>
                    <h3 className={H3}>Connection</h3>
                    <p className={NOTE}>
                      {f.kind === 'o365' ? (
                        <>
                          Sends through Microsoft Graph with an Azure app that has the Application permission <span className="font-mono">Mail.Send</span> and admin consent.
                        </>
                      ) : (
                        'The mail server that relays email from IM2.'
                      )}
                    </p>
                  </div>
                  {f.kind === 'smtp' ? (
                    <>
                      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
                        <Field label="Host" hint={hint('host')}>
                          <Input className="font-mono" value={f.host} aria-invalid={!!shown('host')} onChange={(e) => setFields({ host: e.target.value })} onBlur={() => touch('host')} />
                        </Field>
                        <Field label="Port" hint={hint('port')}>
                          <Input
                            className="font-mono"
                            type="number"
                            min={1}
                            max={65535}
                            value={Number.isNaN(f.port) ? '' : f.port}
                            aria-invalid={!!shown('port')}
                            onChange={(e) => setFields({ port: e.target.value === '' ? NaN : Number(e.target.value) })}
                            onBlur={() => touch('port')}
                          />
                        </Field>
                      </div>
                      <Field label="Encryption" hint={canManage ? 'Choosing one sets the port. Edit the port if your server uses another.' : undefined}>
                        <Segmented
                          disabled={!canManage}
                          label="Connection encryption"
                          value={f.security}
                          onChange={(security) => setFields({ security, port: security === 'ssl' ? 465 : 587 })}
                          options={[
                            { id: 'ssl', label: 'SSL · 465' },
                            { id: 'starttls', label: 'STARTTLS · 587' },
                          ]}
                        />
                      </Field>
                      <Field label="Username" hint={hint('username')}>
                        <Input className="font-mono" autoComplete="off" value={f.username} aria-invalid={!!shown('username')} onChange={(e) => setFields({ username: e.target.value })} onBlur={() => touch('username')} />
                      </Field>
                    </>
                  ) : (
                    <>
                      <Field label="Tenant ID" hint={hint('tenantId')}>
                        <Input className="font-mono" autoComplete="off" value={f.tenantId} aria-invalid={!!shown('tenantId')} onChange={(e) => setFields({ tenantId: e.target.value })} onBlur={() => touch('tenantId')} />
                      </Field>
                      <Field label="Client ID" hint={hint('clientId')}>
                        <Input className="font-mono" autoComplete="off" value={f.clientId} aria-invalid={!!shown('clientId')} onChange={(e) => setFields({ clientId: e.target.value })} onBlur={() => touch('clientId')} />
                      </Field>
                    </>
                  )}

                  {secretOpen ? (
                    <div className="flex flex-col gap-3">
                      <Field
                        label={creating || needSecret ? secretLabel : `New ${secretName(f.kind)}`}
                        hint={hint('secret', f.kind === 'o365' ? 'Use the Value field, not the Secret ID. Not shown again after saving.' : 'Not shown again after saving.')}
                      >
                        <Input
                          id="sender-secret"
                          className="font-mono"
                          type="password"
                          autoComplete="new-password"
                          value={draft.secret ?? ''}
                          aria-invalid={!!shown('secret')}
                          onChange={(e) => setDraft({ secret: e.target.value })}
                          onBlur={() => touch('secret')}
                        />
                      </Field>
                      {f.kind === 'o365' && (
                        <Field label="Expires after" hint={<>On <span className="font-mono">{fmtDate(addMonths(now, draft.months))}</span>. Match what you chose in Azure.</>}>
                          <NativeSelect wrapperClassName="w-full max-w-[14rem]" value={draft.months} onChange={(e) => setDraft({ months: Number(e.target.value) })}>
                            {MONTHS.map((m) => (
                              <option key={m} value={m}>
                                {m} months
                              </option>
                            ))}
                          </NativeSelect>
                        </Field>
                      )}
                      {!needSecret && (
                        <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setDraft({ secret: null, touched: draft.touched.filter((k) => k !== 'secret') })}>
                          Keep current {secretName(f.kind)}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <SecretRow cfg={base} now={now} label={secretLabel} onChange={canManage ? changeSecret : undefined} />
                  )}

                  {f.kind === 'o365' && fromField}
                </div>

                <div className="flex flex-col gap-4 border-b p-4 max-md:px-3">
                  <div>
                    <h3 className={H3}>Sender customers see</h3>
                    <p className={NOTE}>The email signature is not set here. It is in the closing text of the <a className={LINK} href="#/templates">email template</a>.</p>
                  </div>
                  <div className={f.kind === 'smtp' ? 'form-2' : undefined}>
                    <Field label="Display name" hint={f.kind === 'smtp' ? undefined : 'Optional. If blank, customers see only the email address.'}>
                      <Input value={f.fromName} onChange={(e) => setFields({ fromName: e.target.value })} />
                    </Field>
                    {f.kind === 'smtp' && fromField}
                  </div>
                  <Field label="Sending method">
                    <Segmented
                      disabled={!canManage}
                      label="Sending method"
                      value={f.mode}
                      onChange={(mode) => setFields({ mode })}
                      options={[
                        { id: 'direct', label: 'Direct' },
                        { id: 'behalf', label: 'On behalf of' },
                      ]}
                    />
                  </Field>
                  {f.mode === 'behalf' && (
                    <Field
                      label="On behalf of"
                      hint={hint(
                        'behalfOf',
                        f.kind === 'o365' ? (
                          <>
                            The app needs <span className="font-mono">Mail.Send.Shared</span>, and the sending mailbox needs Send on behalf rights for this address.
                          </>
                        ) : (
                          'The mail server must let this user send on behalf of this address.'
                        ),
                      )}
                    >
                      <Input className="font-mono" type="email" value={f.behalfOf} aria-invalid={!!shown('behalfOf')} onChange={(e) => setFields({ behalfOf: e.target.value })} onBlur={() => touch('behalfOf')} />
                    </Field>
                  )}
                  <div className="text-[13px] leading-5">
                    <span className="text-muted-foreground">Customers see the sender as </span>
                    <SeenAs fields={f} />
                  </div>
                </div>

                <div className="p-4 max-md:px-3">
                  {base.isDefault ? (
                    <div>
                      <h3 className={H3}>Default</h3>
                      <p className={NOTE}>Customers with no sender chosen send through this one.{canManage && ' To change the default, open another sender.'}</p>
                    </div>
                  ) : (
                    <div className="flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                        <h3 className={H3}>Use as default</h3>
                        {canManage && (
                          <p className={NOTE}>
                            {(() => {
                              const fallback = customers.filter((c) => c.smtpId === null).length;
                              return `Customers with no sender chosen${fallback ? ` (${fallback})` : ''} will send through this one instead of ${defaultSmtp(smtps).name}.`;
                            })()}
                          </p>
                        )}
                      </div>
                      <Toggle checked={f.isDefault} label="Use as default" onChange={(isDefault) => setFields({ isDefault })} disabled={!canManage} />
                    </div>
                  )}
                </div>
              </fieldset>
            </form>

            <div className="flex flex-col max-xl:border-t xl:min-h-0 xl:overflow-auto">
              {(stuck.length > 0 || (retried && retried.key === key)) && (
                <section className="flex flex-col gap-2 border-b p-4 max-md:px-3" aria-label="Stuck emails">
                  <div>
                    <h3 className={H3}>
                      Stuck emails <span className="font-mono text-muted-foreground">{stuck.length}</span>
                    </h3>
                    <p className={NOTE}>{stuck.length ? `Failed through this sender (${SEND_CAUSE_LABEL['smtp-auth']}). Nobody has resent them yet.` : 'No stuck emails on this sender now.'}</p>
                  </div>
                  {stuck.length > 0 && (
                    <ul className="flex flex-col">
                      {stuck.map((s) => (
                        <StuckRow key={s.id} attempt={s} customer={customerOf(s.customerId)} now={now} />
                      ))}
                    </ul>
                  )}
                  {retried && retried.key === key && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5" role="status">
                      <Pill tone={retried.ok ? 'green' : 'red'}>
                        {retried.ok ? `Resent ${plural(retried.sent, 'email')}` : `Resent ${retried.sent} of ${plural(retried.total, 'email')}`}
                      </Pill>
                      <span className="font-mono text-xs text-muted-foreground">{fmtTime(retried.at)}</span>
                      <a className={LINK} href="#/deliveries">
                        View in Outbox
                      </a>
                    </div>
                  )}
                </section>
              )}

              <section className="flex flex-col gap-3 border-b p-4 max-md:px-3" aria-label="Test">
                <h3 className={H3}>Test</h3>
                {canTest && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Button variant="outline" onClick={runTest}>
                      <PlugZap {...ICON_SM} className="text-muted-foreground" />
                      Test connection
                    </Button>
                    <span className={NOTE}>{draft.secret ? `Uses the ${secretName(f.kind)} you just entered, not saved yet.` : creating ? `Enter the ${secretName(f.kind)} before testing.` : `Uses the saved ${secretName(f.kind)}. No need to enter it again.`}</span>
                  </div>
                )}
                {test ? <Result ok={test.ok} text={test.text} at={test.at} note={test.unsaved ? 'Tested with unsaved values' : problem && base.secretExpiresAt !== null && test.at < base.secretExpiresAt ? 'From before the secret expired · Last test' : 'Last test'} /> : <p className={NOTE}>Not tested yet.</p>}

                {canTest && (
                  <div className="mt-1 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Field label="Send test email to" hint={mailToError ? <span className="text-bad">{mailToError}</span> : 'Sends one real email, so you can see the sender name and address recipients see.'}>
                        <Input
                          id="sender-mail-to"
                          className="font-mono"
                          type="email"
                          value={mailTo}
                          aria-invalid={!!mailToError}
                          onChange={(e) => setMailTo(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') sendTestMail();
                          }}
                        />
                      </Field>
                    </div>
                    <Button variant="outline" className="mt-6" onClick={sendTestMail}>
                      <Send {...ICON_SM} className="text-muted-foreground" />
                      Send test email
                    </Button>
                  </div>
                )}
                {mailResult && mailResult.key === key && <Result ok={mailResult.ok} text={mailResult.text} at={mailResult.at} note="Test email" />}
              </section>

              <section className="flex flex-col gap-2 p-4 max-md:px-3" aria-label="Used by customers">
                <div>
                  <h3 className={H3}>
                    Used by customers <span className="font-mono text-muted-foreground">{users.length}</span>
                  </h3>
                  {can('customers', 'edit') && <p className={NOTE}>Change a customer's sender in Customers.</p>}
                </div>
                {users.length ? (
                  <ul className="flex flex-col">
                    {users.map((c) => (
                      <li key={c.id} className="flex items-baseline gap-2 border-b py-2 text-[13px] leading-5 last:border-b-0">
                        <a className={cn(LINK, 'min-w-0 flex-1')} href={`#/customers/${c.id}`}>
                          {c.name}
                        </a>
                        {c.smtpId === null && <span className={NOTE}>Uses default</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] leading-5 text-ink-2">{creating ? 'After saving, you can pick this sender for customers in Customers.' : 'No customers use this sender yet.'}</p>
                )}
              </section>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

function SenderCard({ cfg, active, users, stuck, now, onClick }: { cfg: SmtpConfig; active: boolean; users: number; stuck: number; now: number; onClick: (e: MouseEvent) => void }) {
  const health = healthOf(cfg, now);
  return (
    <Item
      asChild
      size="sm"
      variant="outline"
      className={cn('flex-none flex-col flex-nowrap items-stretch gap-1 rounded-lg bg-card p-3 [a]:hover:bg-surface-2 max-md:w-[248px]', active && 'picked border-picked bg-picked [a]:hover:bg-picked')}
    >
      <a href={`#/senders/${cfg.id}`} aria-current={active ? 'true' : undefined} onClick={onClick}>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate leading-5">{cfg.name}</span>
          {cfg.isDefault && <Pill tone="gray">Default</Pill>}
        </span>
        <span className={cn(NOTE, 'truncate')}>
          {SMTP_KIND_LABEL[cfg.kind]} · <span className="font-mono">{cfg.from}</span>
        </span>
        <span className="flex items-start gap-1.5 text-xs leading-[18px] text-foreground" title={health.title}>
          <span className={cn('mt-[5px] size-2 flex-none rounded-full', DOT[health.tone])} aria-hidden="true" />
          <span className="min-w-0 flex-1">{health.text}</span>
        </span>
        <span className={NOTE}>
          Customers <span className="font-mono">{users}</span>
          {stuck > 0 && (
            <>
              {' · '}
              <span className="text-bad">
                <span className="font-mono">{stuck}</span> stuck
              </span>
            </>
          )}
        </span>
      </a>
    </Item>
  );
}

/* Write-only: when it was set, by whom and, for Microsoft 365, when it runs out. Never the value. */
function SecretRow({ cfg, now, label, onChange }: { cfg: SmtpConfig; now: number; label: string; onChange?: () => void }) {
  const exp = cfg.secretExpiresAt;
  const expired = exp !== null && exp < now;
  const soon = exp !== null && !expired && exp - now < SOON;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] leading-5 font-medium text-ink-2">{label}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 text-[13px] leading-5">
          <span className="block">
            Set <span className="font-mono">{fmtDateTime(cfg.secretSetAt)}</span> by {cfg.secretSetBy}
          </span>
          {exp !== null && (
            <span className={cn('block', expired ? 'text-bad' : soon ? 'text-warn' : 'text-muted-foreground')}>
              {expired ? 'Expired' : 'Expires'} <span className="font-mono">{fmtDateTime(exp)}</span> ({expired ? `${fmtAge(now - exp)} ago` : `in ${fmtAge(exp - now)}`})
            </span>
          )}
        </div>
        {onChange && (
          <Button variant="outline" size="sm" onClick={onChange}>
            <KeyRound {...ICON_SM} className="text-muted-foreground" />
            Change…
          </Button>
        )}
      </div>
    </div>
  );
}

/* The sender line as the customer's mail program shows it. */
function SeenAs({ fields: f }: { fields: Fields }) {
  const name = f.fromName.trim();
  const from = f.from.trim() || '…';
  if (f.mode === 'behalf') {
    return (
      <>
        <span className="font-mono">{from}</span> on behalf of {name} <span className="font-mono">&lt;{f.behalfOf.trim() || '…'}&gt;</span>
      </>
    );
  }
  return (
    <>
      {name} <span className="font-mono">&lt;{from}&gt;</span>
    </>
  );
}

function StuckRow({ attempt: s, customer, now }: { attempt: SendAttempt; customer: Customer; now: number }) {
  return (
    <li className="flex flex-col border-b py-2 text-[13px] leading-5 last:border-b-0">
      <span className="flex items-baseline gap-3">
        <a className={cn(LINK, 'font-mono')} href={`#/case/${s.incidentId}`}>
          {s.incidentId}
        </a>
        <span className="min-w-0 flex-1 truncate">{customer.name}</span>
        <span className="font-mono text-xs text-muted-foreground" title={fmtDateTime(s.at)}>
          {fmtAge(now - s.at)}
        </span>
      </span>
      <span className={cn(NOTE, 'truncate')}>{s.subject}</span>
    </li>
  );
}

function Result({ ok, text, at, note }: { ok: boolean; text: string; at: number; note: string }) {
  return (
    <div className="flex items-start gap-2 text-[13px] leading-5" role="status">
      <Pill tone={ok ? 'green' : 'red'}>{ok ? 'Passed' : 'Failed'}</Pill>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {text}
        <span className={cn(NOTE, 'block')}>
          {note} <span className="font-mono">{fmtDateTime(at)}</span>
        </span>
      </span>
    </div>
  );
}
