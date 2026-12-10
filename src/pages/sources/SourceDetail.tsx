import { useId, useState } from 'react';
import { AlertTriangle, ArrowLeft, BellOff, CircleSlash, Eye, EyeOff, MessageSquareText, Pencil, Trash2, X } from 'lucide-react';
import { fmtAge, fmtDateTime, fmtTime } from '../../lib';
import { useStore } from '../../store';
import { lastSeenOf, SOURCE_CATEGORY_LABEL, SOURCE_STATUS_LABEL, thresholdOf } from '../../sources';
import { ICON, ICON_SM, Modal, Pill } from '../../ui';
import type { LogSource } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Fact, LINK, NOTE, Section } from '../parts';
import { SourceHours } from './Heatmap';
import { agoText, STATUS_TONE, type State } from './model';
import { DeviceChecks } from './Groups';
import type { Simulate } from '../../sourceChecks';

/* An action the role can't use is left out, and its control with it. */
export interface SourceActions {
  notice?: (note: string | null) => void;
  watch?: (on: boolean, note: string | null) => void;
  edit?: () => void;
  remove?: () => void;
  /* The customer's name opens the Customers tab on this source; from that tab, the card opens back in Needs attention. */
  showCustomer?: () => void;
  showQueue?: () => void;
  /* Prototype only: the device stops or starts sending, and its log checks run. */
  simulate?: (what: Simulate) => void;
}

type Form = 'notice' | 'off' | null;

/* One source: what is wrong and since when, the one thing to do about it, its last 24 hours, and its register row.
   The queue shows it full height; the Customers tab shows it compact under the map, where the map row is its strip. */
export function SourceDetail({ s, st, now, act, compact, onBack, onClose }: { s: LogSource; st: State; now: number; act: SourceActions; compact?: boolean; onBack?: () => void; onClose?: () => void }) {
  const { customerOf, silenceH } = useStore();
  const [form, setForm] = useState<Form>(null);
  const [asking, setAsking] = useState(false);
  const customer = customerOf(s.customerId);
  const seen = lastSeenOf(s, now);
  const th = thresholdOf(s, silenceH);
  const own = s.thresholdH !== null;
  const blind = st.status === 'silent' || st.status === 'never';
  const waiting = blind && !s.notice;
  const told = blind && Boolean(s.notice);
  const formId = useId();

  const open = (f: Form) => {
    setForm(f);
    window.setTimeout(() => document.getElementById(formId)?.focus(), 0);
  };

  /* One primary action, and it changes with the state: tell the customer, watch it again, or nothing loud at all. */
  const { notice, watch, edit, remove } = act;
  const actions = (notice || watch || edit || remove) && (
    <div className={cn('flex flex-none flex-wrap items-center gap-2', !compact && 'max-md:w-full max-md:[&>*]:flex-1')}>
      {notice && waiting && form !== 'notice' && (
        <Button size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => open('notice')}>
          <MessageSquareText {...ICON_SM} />
          Mark as told…
        </Button>
      )}
      {notice && told && (
        <Button variant="outline" size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => notice(null)}>
          <BellOff {...ICON_SM} />
          Unmark told
        </Button>
      )}
      {!watch ? null : !s.watch ? (
        <Button size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => watch(true, null)}>
          <Eye {...ICON_SM} />
          Monitor again
        </Button>
      ) : (
        form !== 'off' && (
          <Button variant="outline" size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => open('off')}>
            <EyeOff {...ICON_SM} />
            Stop monitoring…
          </Button>
        )
      )}
      {edit && (
        <Button variant="outline" size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={edit}>
          <Pencil {...ICON_SM} />
          Edit
        </Button>
      )}
      {remove && (
        <Button variant="ghost" size={compact ? 'icon-sm' : 'icon'} className="flex-none! text-muted-foreground pointer-coarse:size-11" aria-label={`Delete ${s.host}`} title="Delete" onClick={() => setAsking(true)}>
          <Trash2 {...ICON} />
        </Button>
      )}
    </div>
  );

  const state = (
    <>
      <Banner s={s} st={st} now={now} seen={seen} th={th} customer={customer.name} canAct={!!notice} />
      {form && (
        <NoteForm
          key={form}
          id={formId}
          label={form === 'notice' ? `What you told ${customer.name}, and how` : 'Reason for not monitoring'}
          hint={form === 'notice' ? 'Still a blind spot and still shown as offline, but not counted in Needs attention. Clears itself when logs return.' : 'Stays in the list but is not counted or alerted on. History is kept. Monitor again any time.'}
          placeholder={form === 'notice' ? 'e.g. Called คุณสมชาย in customer IT, checking the cable' : 'e.g. Retired, or down for repair until Friday'}
          submit={form === 'notice' ? 'Mark as told' : 'Stop monitoring'}
          onCancel={() => setForm(null)}
          onSubmit={(note) => {
            setForm(null);
            if (form === 'notice') notice?.(note);
            else watch?.(false, note);
          }}
        />
      )}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-4">
        <Fact label="Last log" mono>
          {seen === null ? <span className="font-sans text-warn">Never received</span> : fmtDateTime(seen)}
        </Fact>
        <Fact label="Offline after">
          <span className="font-mono">{th}</span> h <span className="text-muted-foreground">{own ? '· own threshold' : '· default'}</span>
        </Fact>
        <Fact label="Sends">{s.batchHour !== null ? `Daily, around ${String(s.batchHour).padStart(2, '0')}:00` : 'Continuously'}</Fact>
        <Fact label="Resource group" mono>
          {s.resourceGroup}
        </Fact>
      </dl>
    </>
  );

  const checks = (
    <Section title="Log checks" aside="Missing, reminder and logs-back alerts for this device">
      <DeviceChecks s={s} now={now} onSimulate={act.simulate} />
    </Section>
  );

  const register = (
    <Section
      title="List entry"
      aside={
        <>
          Last edited by {s.editedBy} · <span className="font-mono">{fmtDateTime(s.editedAt)}</span>
        </>
      }
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-3">
        <Fact label="Customer">{customer.name}</Fact>
        <Fact label="Host" mono>
          {s.host}
        </Fact>
        <Fact label="IP" mono>
          {s.ip}
        </Fact>
        <Fact label="OS or platform">{s.platform}</Fact>
        <Fact label="Type">{SOURCE_CATEGORY_LABEL[s.category]}</Fact>
        <Fact label="Log source name">{s.product}</Fact>
        <Fact label="Offline after">{own ? `${s.thresholdH} h (own threshold)` : `Default, now ${silenceH} h`}</Fact>
        <Fact label="Monitoring">{s.watch ? 'On' : `Not monitored · ${s.watchNote ?? ''}`}</Fact>
        <Fact label="Added">
          <span className="font-mono">{fmtDateTime(s.addedAt)}</span> · {s.addedBy}
        </Fact>
      </dl>
    </Section>
  );

  const confirm = asking && remove && (
    <Modal
      title={`Delete ${s.host}?`}
      subtitle={customer.name}
      onClose={() => setAsking(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
          {s.watch && watch && (
            <Button
              variant="outline"
              onClick={() => {
                setAsking(false);
                open('off');
              }}
            >
              <EyeOff {...ICON_SM} />
              Stop monitoring instead
            </Button>
          )}
          <Button
            variant="outline"
            className="border-bad text-bad hover:text-bad dark:border-bad"
            onClick={() => {
              setAsking(false);
              remove();
            }}
          >
            <Trash2 {...ICON_SM} />
            Delete with history
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px]">Removes it from the list with this device's log history. Past volumes for {customer.name} drop with it, and this cannot be undone.</p>
      <p className="text-sm leading-[22px] text-ink-2">
        If the device is only retired or down for repair, use <b className="font-medium text-foreground">Stop monitoring</b> instead: it stays in the list with its reason and history, but is not counted or alerted on.
      </p>
      {s.notice && <p className={NOTE}>The customer-told note from {fmtDateTime(s.notice.at)} is deleted too.</p>}
      <p className={NOTE}>
        If Securonix still sends logs from <span className="font-mono">{s.host}</span>, its alerts cannot be matched to a customer until you add it back.
      </p>
    </Modal>
  );

  if (compact)
    return (
      <section className="@container flex max-h-[34vh] flex-none flex-col overflow-auto border-t max-md:max-h-none" aria-label={`Details for ${s.host}`}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3">
          <span className="font-mono text-[15px] leading-6 font-medium break-all">{s.host}</span>
          <Pill tone={STATUS_TONE[st.status]}>{SOURCE_STATUS_LABEL[st.status]}</Pill>
          <span className="min-w-0 truncate text-[13px] text-ink-2">
            {s.product} · {SOURCE_CATEGORY_LABEL[s.category]}
          </span>
          {act.showQueue && (
            <Button variant="link" size="inline" className="text-[13px]" onClick={act.showQueue}>
              Show in Needs attention
            </Button>
          )}
          <span className="ml-auto flex items-center gap-2">
            {actions}
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Close details" onClick={onClose}>
              <X />
            </Button>
          </span>
        </header>
        <div className="flex flex-col gap-3 border-b px-4 pt-2 pb-3">{state}</div>
        {checks}
        {register}
        {confirm}
      </section>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft {...ICON} />
        Back to list
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_300px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Pill tone={STATUS_TONE[st.status]}>{SOURCE_STATUS_LABEL[st.status]}</Pill>
            {told && <span className="text-foreground">Customer told</span>}
            <span>{s.product}</span>
            <span>{SOURCE_CATEGORY_LABEL[s.category]}</span>
          </div>
          <h2 className="mt-1.5 font-mono text-[22px] leading-8 break-all">{s.host}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            <button type="button" className={cn(LINK, 'font-medium pointer-coarse:min-h-11')} onClick={act.showCustomer} title={`View volume and hourly map for ${customer.name}`}>
              {customer.name}
            </button>{' '}
            · <span className="font-mono">{s.resourceGroup}</span>
            {s.ip && (
              <>
                {' '}
                · <span className="font-mono">{s.ip}</span>
              </>
            )}
          </p>
        </div>
        {actions}
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <section className="flex flex-col gap-3 border-b p-4">{state}</section>
        <Section title="Last 24 h" aside="Same row as on the customer's map">
          <SourceHours s={s} now={now} />
        </Section>
        {checks}
        {register}
      </div>
      {confirm}
    </div>
  );
}

/* What is wrong, since when, and the way out, in the style of the broken-sender bar. */
function Banner({ s, st, now, seen, th, customer, canAct }: { s: LogSource; st: State; now: number; seen: number | null; th: number; customer: string; canAct: boolean }) {
  if (st.status === 'off')
    return (
      <Alert className="border-line bg-surface-2">
        <CircleSlash />
        <AlertTitle>Not monitored: {s.watchNote}</AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>
            Set by {s.editedBy} on <span className="font-mono">{fmtDateTime(s.editedAt)}</span> · not counted in Needs attention and not alerted on
            {seen !== null && <> · last log {agoText(fmtAge(now - seen))}</>}
          </p>
        </AlertDescription>
      </Alert>
    );
  if (st.status === 'silent')
    return (
      <Alert className="border-transparent bg-bad-wash text-foreground [&>svg]:text-bad">
        <AlertTriangle />
        <AlertTitle>
          No logs for {fmtAge(now - (seen ?? now))}, since <span className="font-mono">{fmtDateTime(seen ?? now)}</span>
        </AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>
            Past {s.thresholdH !== null ? "this source's own offline threshold" : 'the offline threshold'} of {th} h. An attack on this device now would raise no alert.
          </p>
          {s.notice ? (
            <p className="text-foreground">
              {s.notice.by} told {customer} on <span className="font-mono">{fmtDateTime(s.notice.at)}</span> ({agoText(fmtAge(now - s.notice.at))}): {s.notice.note}
            </p>
          ) : (
            <p className="font-medium text-foreground">Nobody has told {customer} yet.{canAct && " Ask them to check this device's log forwarding, then mark as told. If it is retired or down for repair, stop monitoring it."}</p>
          )}
        </AlertDescription>
      </Alert>
    );
  if (st.status === 'never')
    return (
      <Alert variant="warning">
        <AlertTriangle />
        <AlertTitle>No logs received since it was added {agoText(fmtAge(now - s.addedAt))}</AlertTitle>
        <AlertDescription>
          <p>
            The customer may not have set it to send to Securonix yet, or the host name in the list does not match what Securonix sees.{canAct && ` Check the host name, then tell ${customer}.`}
          </p>
          {s.notice && (
            <p className="text-foreground">
              Told by {s.notice.by} on <span className="font-mono">{fmtDateTime(s.notice.at)}</span>: {s.notice.note}
            </p>
          )}
        </AlertDescription>
      </Alert>
    );
  if (st.status === 'gaps')
    return (
      <Alert variant="warning">
        <AlertTriangle />
        <AlertTitle>Sending now · {st.text}</AlertTitle>
        <AlertDescription>
          <p>While it was quiet, this device raised no alerts. Nothing to do now. If it happens often, tell the customer. The gaps show in the 24 h strip.</p>
        </AlertDescription>
      </Alert>
    );
  return (
    <p className="text-sm leading-[22px]">
      {s.batchHour !== null ? (
        <>
          Sends once a day. Last run <span className="font-mono">{fmtTime(seen ?? now)}</span>, next around <span className="font-mono">{String(s.batchHour).padStart(2, '0')}:47</span> · offline after {th} h
          {s.thresholdH !== null ? ' (own threshold)' : ''}
        </>
      ) : (
        <>
          Sending continuously. Last log <span className="font-mono">{fmtTime(seen ?? now)}</span>, no quiet stretch over {th} h in the last 24 h.
        </>
      )}
    </p>
  );
}

/* Both decisions here need words: who was told what, or why it is not watched. They are the only trace. */
function NoteForm({ id, label, hint, placeholder, submit, onCancel, onSubmit }: { id: string; label: string; hint: string; placeholder: string; submit: string; onCancel: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const empty = !note.trim();
  const send = () => {
    setTried(true);
    if (!empty) onSubmit(note.trim());
  };
  return (
    <form
      className="flex max-w-xl flex-col gap-2 rounded-lg border p-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor={id} className="text-[13px] leading-5 font-medium text-ink-2">
        {label}
      </label>
      <Textarea
        id={id}
        rows={2}
        value={note}
        placeholder={placeholder}
        aria-invalid={tried && empty}
        aria-describedby={`${id}-hint`}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !note) onCancel();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send();
        }}
      />
      <p id={`${id}-hint`} className={cn(NOTE, tried && empty && 'text-bad')}>
        {tried && empty ? 'Enter a note before saving.' : hint}
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="pointer-coarse:min-h-11">
          {submit}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
