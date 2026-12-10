import { useState } from 'react';
import { ArrowRight, History, Search } from 'lucide-react';
import { fmtDateTime, fmtTime } from '../../lib';
import { issueReportNo, nextIssueAt, REPORT_CADENCE_LABEL, REPORT_STATE_LABEL } from '../../reports';
import { ICON_SM, Keycap, Pill, Popover } from '../../ui';
import type { ReportPlan } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NOTE } from '../parts';
import { STATE_TONE, type Edition } from './model';

/* The strip is the pile of editions waiting on the desk, most urgent first, and its count is the sidebar's. Next
   hands over the next one; the menu beside it reaches every plan and every issue ever built, so an old sent edition
   can be opened and read without leaving the desk. */

export function Strip({
  waiting,
  all,
  plans,
  nameOf,
  selId,
  now,
  stacked,
  onPick,
  onNext,
}: {
  waiting: Edition[];
  all: Edition[];
  plans: ReportPlan[];
  nameOf: (id: string) => string;
  selId: string | null;
  now: number;
  /* On a phone the strip reads top to bottom: the count and the handover, then the pile itself. */
  stacked: boolean;
  onPick: (id: string) => void;
  onNext: (() => void) | null;
}) {
  const handover = (
    <div className={cn('flex flex-none items-center gap-2 px-3', !stacked && 'border-l')}>
      <span className={cn(NOTE, 'hidden xl:inline')}>
        <Keycap>J</Keycap>
        <Keycap>K</Keycap>
      </span>
      <Button variant="outline" size="sm" disabled={!onNext} onClick={() => onNext?.()} className="pointer-coarse:min-h-11">
        Next
        <ArrowRight {...ICON_SM} />
      </Button>
      <Archive all={all} plans={plans} nameOf={nameOf} now={now} selId={selId} onPick={onPick} />
    </div>
  );
  return (
    <div className={cn('flex flex-none border-b', stacked ? 'flex-col' : 'items-stretch')}>
      <div className={cn('flex flex-none items-center gap-2 py-2 pl-4', stacked ? 'border-b pr-1' : 'flex-col items-start justify-center gap-0.5 border-r pr-4')}>
        <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-1.5 text-[13px] leading-5">
          <span className="font-medium">Needs attention</span>
          <b className={cn('font-mono text-xl leading-6 font-medium', waiting.some((e) => e.overdue) ? 'text-warn' : 'text-foreground')} data-count="reports">
            {waiting.length}
          </b>
          <span className="text-ink-2">{waiting.length === 1 ? 'edition' : 'editions'}</span>
        </p>
          <p className={cn(NOTE, 'whitespace-nowrap')}>Overdue first, then by due time</p>
        </div>
        {stacked && handover}
      </div>

      <ul className="flex min-w-0 flex-1 items-stretch gap-2 overflow-x-auto px-3 py-2" aria-label="Editions that need attention">
        {waiting.map((e) => (
          <li key={e.issue.id} className="flex">
            <Chip e={e} on={e.issue.id === selId} onPick={() => onPick(e.issue.id)} />
          </li>
        ))}
        {!waiting.length && (
          <li className="flex items-center gap-2 px-1">
            <Pill tone="green" className="font-normal text-ink-2">
              All due editions sent
            </Pill>
            <span className={NOTE}>The next edition is built when the current period ends.</span>
          </li>
        )}
      </ul>

      {!stacked && handover}
    </div>
  );
}

function Chip({ e, on, onPick }: { e: Edition; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={on ? 'true' : undefined}
      title={`${e.customer.name} · ${e.plan.name} · ${e.periodText} · ${REPORT_STATE_LABEL[e.state]}${e.overdue ? ' · Overdue' : ''}`}
      className={cn(
        'flex w-[196px] flex-none flex-col justify-center gap-0.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors',
        'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        on ? 'picked border-picked bg-picked text-foreground' : 'hover:border-foreground/20 hover:bg-surface-2',
      )}
    >
      <span className="truncate text-[13px] leading-5 font-medium">{e.customer.name}</span>
      <span className="flex items-baseline gap-1.5">
        <Pill tone={STATE_TONE[e.state]} className="flex-none text-[11px] font-normal">
          {REPORT_STATE_LABEL[e.state]}
        </Pill>
        {e.overdue && <span className="flex-none text-[11px] leading-[18px] font-medium text-warn">Overdue</span>}
      </span>
      <span className="truncate text-[11px] leading-[18px] text-ink-2">
        {e.issue.onDemand && 'On demand · '}
        {e.periodText}
      </span>
    </button>
  );
}

/* Every plan and every issue it has had. A plan with no issue yet says when its first one arrives. */
function Archive({ all, plans, nameOf, now, selId, onPick }: { all: Edition[]; plans: ReportPlan[]; nameOf: (id: string) => string; now: number; selId: string | null; onPick: (id: string) => void }) {
  const [text, setText] = useState('');
  const q = text.trim().toLowerCase();
  const has = (...parts: string[]) => parts.some((s) => s.toLowerCase().includes(q));

  const groups = plans
    .map((plan) => {
      const name = nameOf(plan.customerId);
      const mine = all.filter((e) => e.plan.id === plan.id).sort((a, z) => z.issue.periodStart - a.issue.periodStart);
      /* A plan the words already match keeps all its issues; otherwise only the issues that match themselves. */
      const whole = !q || has(name, plan.name, REPORT_CADENCE_LABEL[plan.cadence]);
      const rows = whole ? mine : mine.filter((e) => has(e.periodText, e.issue.id, issueReportNo(e.plan, e.issue), REPORT_STATE_LABEL[e.state]));
      return { plan, name, rows, show: whole || rows.length > 0 };
    })
    .filter((g) => g.show);

  return (
    <Popover
      align="right"
      width={420}
      trigger={
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" aria-label="All plans and past editions" title="All plans and past editions">
          <History {...ICON_SM} className="muted" />
          <span className="max-sm:hidden">All plans</span>
        </Button>
      }
    >
      {(close) => (
        <div className="flex flex-col">
          <div className="flex-none p-1 pb-2" role="search">
            <label className="sr-only" htmlFor="rpc-find">
              Search customer, plan, period or report no.
            </label>
            <InputGroup className="h-8 pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="rpc-find" autoFocus placeholder="Search customer, plan, period or report no." value={text} onChange={(ev) => setText(ev.target.value)} />
            </InputGroup>
          </div>
          <div className="flex max-h-[min(60vh,440px)] flex-col overflow-y-auto">
            {groups.map((g) => (
              <section key={g.plan.id} className="border-t pt-1.5 pb-1 first:border-t-0">
                <h3 className="flex items-baseline gap-2 px-2 pb-1">
                  <span className="min-w-0 flex-1 truncate text-[13px] leading-5 font-medium">{g.name}</span>
                  <span className="flex-none text-xs text-ink-2">
                    {g.plan.name} · {REPORT_CADENCE_LABEL[g.plan.cadence]}
                  </span>
                </h3>
                {g.rows.length === 0 && <p className={cn(NOTE, 'px-2 pb-1')}>No editions yet · {firstIssueText(g.plan, now)}</p>}
                <ul className="flex flex-col">
                  {g.rows.map((e) => (
                    <li key={e.issue.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onPick(e.issue.id);
                          close();
                        }}
                        aria-current={e.issue.id === selId ? 'true' : undefined}
                        className={cn(
                          'flex w-full items-baseline gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-raised pointer-coarse:min-h-11',
                          e.issue.id === selId && 'picked bg-picked text-foreground hover:bg-picked',
                        )}
                      >
                        <span className="w-[116px] flex-none truncate text-[13px] leading-5" title={e.issue.onDemand ? `On demand · ${e.periodText}` : undefined}>
                          {e.periodText}
                        </span>
                        <Pill tone={STATE_TONE[e.state]} className="w-[92px] flex-none text-[11px] font-normal">
                          {REPORT_STATE_LABEL[e.state]}
                        </Pill>
                        {e.overdue && <span className="flex-none text-[11px] font-medium text-warn">Overdue</span>}
                        <span className="ml-auto flex-none font-mono text-[11px] text-muted-foreground">
                          {e.issue.sent ? fmtTime(e.issue.sent.at) : issueReportNo(e.plan, e.issue)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {groups.length === 0 && (
              <div className="flex flex-col items-start gap-1 p-3">
                <p className="text-[13px] leading-5">No plans or editions match “{text.trim()}”</p>
                <Button variant="link" size="inline" onClick={() => setText('')}>
                  Clear search
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </Popover>
  );
}

const firstIssueText = (plan: ReportPlan, now: number) => {
  const at = nextIssueAt(plan, now);
  return at ? `First edition ${fmtDateTime(at)}` : 'Plan is off';
};
