import { useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Link2, Undo2 } from 'lucide-react';
import { flowOpen } from '../../flows';
import { fmtAge, fmtDateTime, plural } from '../../lib';
import { useStore } from '../../store';
import { ICON, ICON_SM, Pill, Popover } from '../../ui';
import type { UnmappedGroup } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Fact, LINK, NOTE, Section, SevDot } from '../flow/parts';
import { agoText, num, type Dismissed } from './model';

/* Without onBind and onDismiss the role can't edit sources: the group reads, with no way out offered. */
export function GroupDetail({ g, now, onBind, onDismiss, onBack }: { g: UnmappedGroup; now: number; onBind?: () => void; onDismiss?: (note: string) => void; onBack: () => void }) {
  const { customerOf, flowItems } = useStore();
  const alerts = flowItems.filter((x) => x.resourceGroup === g.resourceGroup && flowOpen(x));
  const suggested = g.customerId ? customerOf(g.customerId).name : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft {...ICON} />
        Back to list
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_300px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Pill tone="amber">Unbound</Pill>
            <span>Resource group sent by Securonix</span>
          </div>
          <h2 className="mt-1.5 font-mono text-[22px] leading-8 break-all">{g.resourceGroup}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            Tenant <span className="font-mono">{g.tenant}</span> · {suggested ? <span className="font-medium text-foreground">{suggested}</span> : 'Shared tenant, no customer'}
          </p>
        </div>
        {onBind && onDismiss && (
          <div className="flex flex-none flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button variant={suggested ? 'default' : 'outline'} className="pointer-coarse:min-h-11" onClick={onBind}>
              <Link2 {...ICON_SM} />
              Bind to customer…
            </Button>
            <DismissButton primary={!suggested} onDismiss={onDismiss} />
          </div>
        )}
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <section className="flex flex-col gap-3 border-b p-4">
          <Alert variant="warning">
            <AlertTriangle />
            <AlertTitle>Securonix has sent this group for {fmtAge(now - g.firstSeenAt)}, but no source in the list belongs to it</AlertTitle>
            <AlertDescription>
              <p>
                So its alerts cannot be matched to a customer and open no incident.
                {alerts.length > 0 && (
                  <>
                    {' '}
                    Waiting in{' '}
                    <a className={LINK} href="#/flow">
                      Flow status: <span className="font-mono">{alerts.length}</span> {alerts.length === 1 ? 'alert' : 'alerts'}
                    </a>
                  </>
                )}
              </p>
              {onBind && (
                <p className="font-medium text-foreground">
                  {suggested ? `If it belongs to ${suggested}, bind it by adding the hosts Securonix sees. If it belongs to no customer, dismiss it with a reason.` : 'It comes from a shared tenant. If it belongs to no customer, dismiss it with a reason. If it does, bind it and choose the customer.'}
                </p>
              )}
            </AlertDescription>
          </Alert>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-4">
            <Fact label="Tenant" mono>
              {g.tenant}
            </Fact>
            <Fact label="Tenant customer">{suggested ?? <span className="text-muted-foreground">None, shared</span>}</Fact>
            <Fact label="First seen" mono>
              {fmtDateTime(g.firstSeenAt)}
            </Fact>
            <Fact label="Events in 24 h">
              <span className="font-mono">{num(g.events24h)}</span>
            </Fact>
          </dl>
        </section>

        <Section title="Hosts Securonix sees in this group" aside={`${plural(g.hosts.length, 'host')}${onBind ? " · binding adds them as the customer's sources" : ''}`}>
          <ul className="flex flex-col gap-1">
            {g.hosts.map((h) => (
              <li key={h} className="font-mono text-[13px] leading-5">
                {h}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Alerts waiting in Flow status" aside={alerts.length ? 'Unbound resource groups' : undefined} flush={alerts.length > 0}>
          {alerts.length ? (
            <ul>
              {alerts.map((x) => (
                <li key={x.id} className="border-t">
                  <a href="#/flow" className="flex w-full items-center gap-3 px-4 py-2 text-[13px] leading-5 hover:bg-surface-2 pointer-coarse:min-h-11">
                    <SevDot severity={x.severity} />
                    <span className="min-w-0 flex-1 truncate font-medium">{x.policy}</span>
                    <span className="w-20 flex-none text-right font-mono text-xs text-muted-foreground">{fmtAge(now - x.at)}</span>
                    <ArrowRight {...ICON_SM} className="flex-none text-muted-foreground" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] leading-5 text-ink-2">No pending alerts from this group.</p>
          )}
          {alerts.length > 0 && onBind && <p className={cn(NOTE, 'border-t px-4 py-2')}>After binding, pending alerts stay in Flow status to open or dismiss there. New alerts match the customer on their own.</p>}
        </Section>
      </div>
    </div>
  );
}

export function DismissedDetail({ g, onBack }: { g: Dismissed; onBack: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft {...ICON} />
        Back to list
      </Button>
      <header className="flex-none border-b px-4 py-3">
        <Pill tone="gray">Not a customer group</Pill>
        <h2 className="mt-1.5 font-mono text-[22px] leading-8 break-all">{g.resourceGroup}</h2>
        <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
          Tenant <span className="font-mono">{g.tenant}</span>
        </p>
      </header>
      <Section title="Dismissed">
        <p className="text-[13px] leading-5 text-ink-2">
          By <span className="text-foreground">{g.by}</span> · <span className="font-mono">{fmtDateTime(g.at)}</span> ({agoText(fmtAge(Date.now() - g.at))})
        </p>
        <p className="mt-1 text-sm leading-[22px]">{g.note}</p>
        <p className={cn(NOTE, 'mt-2')}>
          Hosts seen: <span className="font-mono">{g.hosts.join(', ')}</span>
        </p>
      </Section>
    </div>
  );
}

/* Not a customer's group: the reason is the only trace of why its alerts went nowhere. */
function DismissButton({ primary, onDismiss }: { primary: boolean; onDismiss: (note: string) => void }) {
  const [note, setNote] = useState('');
  const ok = note.trim().length > 0;
  return (
    <Popover
      align="right"
      width={340}
      trigger={
        <Button variant={primary ? 'default' : 'outline'} className="pointer-coarse:min-h-11">
          <Undo2 {...ICON_SM} />
          Not a customer group…
        </Button>
      }
    >
      {(close) => (
        <form
          className="flex flex-col gap-2 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok) return;
            close();
            onDismiss(note.trim());
          }}
        >
          <label htmlFor="src-dismiss" className="text-[13px] leading-5 font-medium text-ink-2">
            Why it belongs to no customer
          </label>
          <Textarea id="src-dismiss" autoFocus rows={3} value={note} placeholder="e.g. SOC team test syslog" onChange={(e) => setNote(e.target.value)} />
          <p className={NOTE}>No binding needed. It leaves Needs attention. Undo from the toast below.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ok}>
              Dismiss
            </Button>
          </div>
        </form>
      )}
    </Popover>
  );
}
