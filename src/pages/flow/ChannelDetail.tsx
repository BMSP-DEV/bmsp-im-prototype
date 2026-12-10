import { useEffect, useId, useState } from 'react';
import { AlertTriangle, ArrowLeft, CircleSlash, KeyRound, Play, RotateCw } from 'lucide-react';
import { CHANNEL_HEALTH_LABEL, CHANNEL_SOURCE_LABEL, FLOW_CAUSE_LABEL, flowOpen } from '../../flows';
import { fmtAge, fmtDateTime, fmtTime, groupViolations, showPendingViolations, VIOLATION_SEVERITY_LABEL, violationState } from '../../lib';
import { useStore } from '../../store';
import { ICON, ICON_SM, Pill } from '../../ui';
import type { FlowItem, IngestChannel } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { HourGrid } from './HourGrid';
import { agoText, HEALTH_TONE, keyProblem, type ChannelState } from './model';
import { Fact, LINK, NOTE, Result, Section, SevDot, type Outcome } from './parts';

const SOON = 14 * 86_400_000;

/* run needs flow edit, toggle and renewKey flow manage; one the role can't use is left out. */
export interface ChannelActions {
  run?: () => void;
  toggle?: (on: boolean) => void;
  renewKey?: () => void;
  openItem: (id: string) => void;
}

export function ChannelDetail({ ch, s, now, busy, result, act, onBack }: { ch: IngestChannel; s: ChannelState; now: number; busy: boolean; result?: Outcome; act: ChannelActions; onBack: () => void }) {
  const { customerOf, flowItems, violations } = useStore();
  const [keyOpen, setKeyOpen] = useState(false);
  const customer = customerOf(ch.customerId);
  const items = flowItems.filter((x) => x.channelId === ch.id);
  const open = items.filter(flowOpen);
  const pendingGroups = groupViolations(violations.filter((v) => v.customerId === ch.customerId && v.source === 'Securonix' && violationState(v) === 'pending')).length;
  const fixKey = keyProblem(ch);

  /* One primary action, the next step: a new key for a key error, otherwise a run that catches up, or switching it back on. */
  const primary = !ch.enabled ? 'toggle' : fixKey ? 'key' : s.health === 'failing' || s.behind > 0 ? 'run' : null;
  const { run, toggle, renewKey } = act;

  const openKey = () => {
    setKeyOpen(true);
    window.setTimeout(() => document.getElementById('flowb-key')?.focus(), 0);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex" onClick={onBack}>
        <ArrowLeft {...ICON} />
        Back to queue
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            {busy ? <Pill tone="blue">Running</Pill> : <Pill tone={HEALTH_TONE[s.health]}>{CHANNEL_HEALTH_LABEL[s.health]}</Pill>}
            <span>{CHANNEL_SOURCE_LABEL[ch.source]}</span>
            <span>
              Every <span className="font-mono">{ch.everyMin}</span> min
            </span>
          </div>
          <h2 className="mt-1.5 text-[22px] leading-8 text-pretty">{ch.name}</h2>
          <p className="mt-0.5 text-[13px] leading-5 font-medium">{customer.name}</p>
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2 max-md:w-full">
          <label className="mr-1 inline-flex items-center gap-2 text-[13px] text-ink-2 pointer-coarse:min-h-11">
            <Switch checked={ch.enabled} disabled={!toggle} onCheckedChange={toggle} />
            {ch.enabled ? 'On' : 'Off'}
          </label>
          {ch.enabled && run && (
            <Button variant={primary === 'run' ? 'default' : 'outline'} disabled={busy} onClick={run} className="max-md:flex-1">
              <Play {...ICON_SM} />
              {busy ? 'Running…' : 'Run now'}
            </Button>
          )}
          {renewKey && !keyOpen && (
            <Button variant={primary === 'key' ? 'default' : 'outline'} onClick={openKey} className="max-md:flex-1">
              <KeyRound {...ICON_SM} />
              Enter new key
            </Button>
          )}
        </div>
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <section className="flex flex-col gap-3 border-b p-4">
          <StateBanner ch={ch} s={s} now={now} canRun={!!run} canKey={!!renewKey} />
          {ch.error && (
            <div>
              <p className={cn(NOTE, 'mb-1')}>
                Server response, last run <span className="font-mono">{fmtTime(ch.lastRunAt)}</span>
              </p>
              <pre className="font-mono text-xs leading-5 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{ch.error.text}</pre>
            </div>
          )}
          {result && <Result {...result} />}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[620px]:grid-cols-4">
            {ch.error && (
              <Fact label="Failing since" mono>
                {fmtDateTime(ch.error.since)}
              </Fact>
            )}
            <Fact label="Last run" mono>
              {fmtDateTime(ch.lastRunAt)}
            </Fact>
            <Fact label="Last success" mono>
              {fmtDateTime(ch.lastOkAt)}
            </Fact>
            <Fact label="Events read up to" mono>
              {fmtDateTime(ch.cursorAt)}
            </Fact>
            {ch.enabled && (
              <Fact label="Unread">
                {s.behind ? (
                  <span className="text-warn">{fmtAge(s.behind)}</span>
                ) : (
                  <span className="text-ink-2">None, up to date</span>
                )}
              </Fact>
            )}
          </dl>
        </section>

        <Section title="Last 24 h" aside="Each event ends up in exactly one row">
          <HourGrid ch={ch} now={now} />
          <p className={cn(NOTE, 'mt-3')}>
            No rule means that policy has no rule at {customer.name} yet, so no incident is opened. Waiting for triage in{' '}
            <a className={LINK} href="#/violations" onClick={(e) => showPendingViolations(e, ch.customerId)}>
              Violations, <span className="font-mono">{pendingGroups}</span> {pendingGroups === 1 ? 'group' : 'groups'}
            </a> · Set rules in{' '}
            <a className={LINK} href="#/policy">
              Auto Incident Policy
            </a>{' '}
            · Emails for opened incidents are in{' '}
            <a className={LINK} href="#/deliveries">
              Outbox
            </a>
          </p>
        </Section>

        <Section title="Stuck alerts from this pipeline" aside={items.length > open.length ? `${items.length - open.length} handled` : undefined} flush={open.length > 0}>
          {open.length ? (
            <ul>
              {open.map((x) => (
                <ItemLine key={x.id} item={x} now={now} onOpen={() => act.openItem(x.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-[13px] leading-5 text-ink-2">No stuck alerts</p>
          )}
        </Section>

        <Section title={ch.source === 'securonix_pull' ? 'Key for reading Securonix' : 'Key Cyware uses to send to IM2'}>
          {keyOpen && renewKey ? (
            <KeyForm
              fixes={fixKey}
              onCancel={() => setKeyOpen(false)}
              onSave={() => {
                setKeyOpen(false);
                renewKey();
              }}
            />
          ) : (
            <KeyRow ch={ch} now={now} onChange={renewKey && openKey} />
          )}
        </Section>
      </div>
    </div>
  );
}

/* What is wrong, in a sentence, and the way out. Mirrors the broken-sender bar on the senders page. */
function StateBanner({ ch, s, now, canRun, canKey }: { ch: IngestChannel; s: ChannelState; now: number; canRun: boolean; canKey: boolean }) {
  if (!ch.enabled)
    return (
      <Alert className="border-line bg-surface-2">
        <CircleSlash />
        <AlertTitle>Off. Not taking events or opening incidents.</AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>Last ran {agoText(fmtAge(now - ch.lastRunAt))} · Once turned on, it reads from that moment. The time it was off is not read back.</p>
        </AlertDescription>
      </Alert>
    );
  if (ch.error)
    return (
      <Alert className="border-transparent bg-bad-wash text-foreground [&>svg]:text-bad">
        <AlertTriangle />
        <AlertTitle>No events received for {fmtAge(now - ch.error.since)}</AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>
            The system tries every {ch.everyMin} min and every run fails. Nothing read since <span className="font-mono">{fmtTime(ch.cursorAt)}</span>, but nothing is lost: the first good run catches up.
          </p>
          <p className="font-medium text-foreground">
            {keyProblem(ch) ? `The key has expired or is invalid.${canKey ? ' Get a new key and enter it here.' : ' A new key is needed.'}` : `Wait for the server to come back${canRun ? ', then run now.' : '.'}`}
          </p>
        </AlertDescription>
      </Alert>
    );
  if (s.health === 'late')
    return (
      <Alert variant="warning">
        <AlertTriangle />
        <AlertTitle>
          No run for {fmtAge(now - ch.lastRunAt)}, should run every {ch.everyMin} min
        </AlertTitle>
        <AlertDescription>
          <p>
            The last run gave no error, so the cause is unknown ·{canRun && ' Run now to catch up on the missed period.'} If it still misses runs,
            {ch.source === 'cyware_webhook' ? ' check the playbook in Cyware.' : ' check the IM2 pull job.'}
          </p>
        </AlertDescription>
      </Alert>
    );
  if (s.behind)
    return (
      <Alert variant="info">
        <RotateCw />
        <AlertTitle>Working again, {fmtAge(s.behind)} unread</AlertTitle>
        <AlertDescription>
          <p>
            The next run at <span className="font-mono">{fmtTime(ch.lastRunAt + ch.everyMin * 60_000)}</span> catches up by itself{canRun && ', or run now'}.
          </p>
        </AlertDescription>
      </Alert>
    );
  return (
    <p className="text-sm leading-[22px]">
      Running on schedule. Last ran <span className="font-mono">{fmtTime(ch.lastRunAt)}</span>, events read up to <span className="font-mono">{fmtTime(ch.cursorAt)}</span>.
    </p>
  );
}

function ItemLine({ item, now, onOpen }: { item: FlowItem; now: number; onOpen: () => void }) {
  return (
    <li className="border-t">
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-2 text-left text-[13px] leading-5 hover:bg-surface-2 pointer-coarse:min-h-11">
        <SevDot severity={item.severity} />
        <span className="sr-only">{VIOLATION_SEVERITY_LABEL[item.severity]}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{item.policy}</span>
        <span className="flex-none text-ink-2 max-[480px]:hidden">{FLOW_CAUSE_LABEL[item.cause]}</span>
        <span className="w-16 flex-none text-right font-mono text-xs text-muted-foreground">{fmtAge(now - item.at)}</span>
      </button>
    </li>
  );
}

/* Write-only, like a mail sender's secret: who set it, when, and when it runs out. Never the value. */
function KeyRow({ ch, now, onChange }: { ch: IngestChannel; now: number; onChange?: () => void }) {
  const exp = ch.secretExpiresAt;
  const expired = exp !== null && exp < now;
  const soon = exp !== null && !expired && exp - now < SOON;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 text-[13px] leading-5">
        <span className="block">
          Set <span className="font-mono">{fmtDateTime(ch.secretSetAt)}</span> by {ch.secretSetBy}
        </span>
        {exp !== null && (
          <span className={cn('block', expired ? 'text-bad' : soon ? 'text-warn' : 'text-muted-foreground')}>
            {expired ? 'Expired' : 'Expires'} <span className="font-mono">{fmtDateTime(exp)}</span> ({expired ? agoText(fmtAge(now - exp)) : `in ${fmtAge(exp - now)}`})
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
  );
}

function KeyForm({ fixes, onSave, onCancel }: { fixes: boolean; onSave: () => void; onCancel: () => void }) {
  const [value, setValue] = useState('');
  const [tried, setTried] = useState(false);
  const id = useId();
  const empty = !value.trim();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !value && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  return (
    <form
      className="flex max-w-md flex-col gap-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!empty) onSave();
      }}
    >
      <label htmlFor="flowb-key" className="text-[13px] leading-5 font-medium text-ink-2">
        New key
      </label>
      <Input id="flowb-key" className="font-mono" type="password" autoComplete="new-password" value={value} aria-invalid={tried && empty} aria-describedby={`${id}-hint`} onChange={(e) => setValue(e.target.value)} />
      <p id={`${id}-hint`} className={cn(NOTE, tried && empty && 'text-bad')}>
        {tried && empty ? 'Enter a key before saving.' : `Not shown again after saving.${fixes ? ' The error from the old key clears; then run now to catch up on the missed period.' : ''}`}
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          Save key
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

