import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { fieldLabel } from '../caseView';
import { fmtDateTime, fmtTime } from '../lib';
import { useStore } from '../store';
import { ICON_SM, Popover, type Tone } from '../ui';
import type { Customer, Incident } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { useState } from 'react';

const DOT: Record<Tone, string> = { red: 'bg-bad', orange: 'bg-[var(--orange)]', amber: 'bg-warn', accent: 'bg-brand', blue: 'bg-info', green: 'bg-ok', gray: 'bg-ink-3' };

type Shown = { tone: Tone; busy: boolean; text: string; retry: 'pull' | 'close' | null };

/* One line for the header: the close sync once the incident has been closed, the data pull before that. */
function shownState(inc: Incident): Shown | null {
  const c = inc.securonixClose;
  if (c && (inc.status === 'closed' || c.state === 'closed')) {
    if (c.state === 'closing') return { tone: 'blue', busy: true, text: 'Closing on Securonix', retry: null };
    if (c.state === 'closed') return { tone: 'green', busy: false, text: inc.status === 'closed' ? 'Closed on Securonix' : 'Still closed on Securonix', retry: null };
    if (c.state === 'failed') return { tone: 'red', busy: false, text: 'Securonix close failed', retry: 'close' };
    return { tone: 'gray', busy: false, text: 'Not synced to Securonix', retry: null };
  }
  const p = inc.securonixPull;
  if (!p) return null;
  if (p.state === 'fetching') return { tone: 'blue', busy: true, text: 'Fetching from Securonix', retry: null };
  if (p.state === 'fetched') return { tone: 'green', busy: false, text: `Fetched · ${p.fields} ${p.fields === 1 ? 'field' : 'fields'} · ${fmtTime(p.at)}`, retry: null };
  if (p.state === 'not-found') return { tone: 'amber', busy: false, text: 'Not found in Securonix', retry: null };
  return { tone: 'red', busy: false, text: "Couldn't reach Securonix", retry: 'pull' };
}

function Mark({ tone, busy }: { tone: Tone; busy: boolean }) {
  return busy ? <Loader2 size={12} strokeWidth={2} className="flex-none animate-spin text-info" aria-hidden="true" /> : <span className={cn('size-2 flex-none rounded-full', DOT[tone])} aria-hidden="true" />;
}

/* IM-03, IM-04, IM-02 on the incident: its Securonix number, whether the data came in, and whether closing reached Securonix.
   Customers see the number only. */
export function SecuronixMeta({ inc, customer }: { inc: Incident; customer: Customer }) {
  const { role, can, pullSecuronix, syncSecuronixClose } = useStore();
  const label = fieldLabel(customer, 'securonix_no', 'Securonix No');
  const isSoc = role === 'soc';
  const canAct = isSoc && can('cases', 'edit');
  if (!inc.securonixNo) return isSoc ? <span className="text-muted-foreground">No {label}</span> : null;
  if (!isSoc) {
    return (
      <span>
        {label} <span className="font-mono">{inc.securonixNo}</span>
      </span>
    );
  }
  const shown = shownState(inc);
  const retry = () => (shown?.retry === 'pull' ? pullSecuronix(inc.id) : syncSecuronixClose(inc.id, true));
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      <Popover
        width={340}
        align="right"
        trigger={
          <Button variant="ghost" size="xs" className="h-6 min-w-0 gap-1.5 px-1.5 text-[13px] font-normal text-ink-2" aria-label={`${label} ${inc.securonixNo}${shown ? `, ${shown.text}` : ''}. Show Securonix details`}>
            {shown && <Mark tone={shown.tone} busy={shown.busy} />}
            <span>{label}</span>
            <span className="font-mono text-foreground">{inc.securonixNo}</span>
            {shown && <span className="truncate max-[480px]:hidden">· {shown.text}</span>}
          </Button>
        }
      >
        <SecuronixDetails inc={inc} customer={customer} label={label} canAct={canAct} />
      </Popover>
      {shown?.retry && canAct && (
        <Button variant="link" size="inline" className="text-[13px]" onClick={retry}>
          <RefreshCw {...ICON_SM} />
          Retry
        </Button>
      )}
    </span>
  );
}

function SecuronixDetails({ inc, customer, label, canAct }: { inc: Incident; customer: Customer; label: string; canAct: boolean }) {
  const { pullSecuronix, syncSecuronixClose } = useStore();
  const [copied, setCopied] = useState(false);
  const no = inc.securonixNo as string;
  const p = inc.securonixPull;
  const c = inc.securonixClose;
  const closed = inc.status === 'closed';
  const head = 'text-xs leading-5 font-medium text-muted-foreground';
  const line = 'flex items-start gap-2 text-[13px] leading-5';
  const sub = 'text-xs leading-[18px] text-muted-foreground';
  const copy = () => {
    void navigator.clipboard?.writeText(no);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col gap-3 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] leading-5">
          {label} <span className="font-mono font-medium">{no}</span>
        </span>
        <Button variant="ghost" size="xs" onClick={copy}>
          {copied ? <Check {...ICON_SM} /> : <Copy {...ICON_SM} />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>

      <section className="flex flex-col gap-1">
        <h3 className={head}>Data from Securonix</h3>
        {p ? (
          <div className={line}>
            <span className="flex h-5 flex-none items-center">
              <Mark tone={p.state === 'fetched' ? 'green' : p.state === 'not-found' ? 'amber' : p.state === 'failed' ? 'red' : 'blue'} busy={p.state === 'fetching'} />
            </span>
            <span className="min-w-0">
              {p.state === 'fetching' ? 'Fetching from Securonix' : p.state === 'fetched' ? `${p.text}.` : p.state === 'not-found' ? `${no} is not in Securonix. Check the number with the Securonix console.` : `Couldn't reach Securonix: ${p.text}.`}
              <span className={cn('block', sub)}>
                {p.state === 'fetching' ? 'Started' : 'Checked'} {fmtDateTime(p.at)}
                {p.attempt > 1 ? ` · attempt ${p.attempt}` : ''}
              </span>
            </span>
          </div>
        ) : (
          <p className={sub}>Linked when the incident was created. Fields come from the SIEM feed.</p>
        )}
        {canAct && p?.state !== 'fetching' && (
          <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => pullSecuronix(inc.id)}>
            <RefreshCw {...ICON_SM} className="text-muted-foreground" />
            {p?.state === 'failed' ? 'Retry' : 'Fetch again'}
          </Button>
        )}
      </section>

      <section className="flex flex-col gap-1 border-t pt-3">
        <h3 className={head}>Close on Securonix</h3>
        {c ? (
          <div className={line}>
            <span className="flex h-5 flex-none items-center">
              <Mark tone={c.state === 'closed' ? 'green' : c.state === 'failed' ? 'red' : c.state === 'skipped' ? 'gray' : 'blue'} busy={c.state === 'closing'} />
            </span>
            <span className="min-w-0">
              {c.state === 'closing' ? `Closing ${no} on Securonix with ${c.by}'s token` : c.state === 'closed' ? `${c.text}.` : c.state === 'failed' ? `Failed: ${c.text}.` : `Not synced. ${c.text}.`}
              <span className={cn('block', sub)}>
                {c.state === 'skipped' ? '' : `By ${c.by} · `}
                {fmtDateTime(c.at)}
                {c.attempt > 1 ? ` · attempt ${c.attempt}` : ''}
              </span>
            </span>
          </div>
        ) : (
          <p className={sub}>
            {customer.securonixAutoClose
              ? `When this incident is closed in IM2, ${no} is closed on Securonix with the closing analyst's own token.`
              : `Off for ${customer.code}. Tick Close on Securonix too in the close dialog, or turn it on in Customers.`}
          </p>
        )}
        {c?.state === 'closed' && !closed && <p className={sub}>Reopened in IM2. The Securonix incident stays closed; reopen it in Securonix if needed.</p>}
        {canAct && closed && (c?.state === 'failed' || c?.state === 'skipped') && (
          <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => syncSecuronixClose(inc.id, true)}>
            <RefreshCw {...ICON_SM} className="text-muted-foreground" />
            {c.state === 'failed' ? 'Retry with my token' : 'Close on Securonix now'}
          </Button>
        )}
      </section>
    </div>
  );
}
