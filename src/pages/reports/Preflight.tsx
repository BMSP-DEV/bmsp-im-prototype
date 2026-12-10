import { ArrowRight, CalendarRange, Download, PencilLine, RefreshCw, Send, SkipForward, Users } from 'lucide-react';
import { fmtAge, fmtDateTime, showPendingViolations } from '../../lib';
import { planEmails, RANGE_FIELD_TEXT, rangeText, REPORT_SEND_MODE_LABEL, REPORT_STATE_LABEL, reportFileName, type ReportCheck } from '../../reports';
import { ICON, ICON_SM, Pill } from '../../ui';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LINK, NOTE } from '../parts';
import { CHECK_GROUPS, STATE_TONE, STATE_WHY, type Edition } from './model';

/* The pre-send check: everything that stands between this edition and the customer's inbox, in the order it matters —
   what must be fixed, what may still move, what the report already states — then who it goes to and as what file,
   and one action at the bottom that changes with the state. */

export interface SendActions {
  send: () => void;
  retry: () => void;
  rebuild: () => void;
  download: () => void;
  write: () => void;
  skipWaf: (sectionId: 'waf') => void;
  openPlan: () => void;
  next: (() => void) | null;
}

/* canWrite: send, rebuild, write and skip in this edition. canPlan: the plan's recipients. */
export function Preflight({ e, now, act, canWrite, canPlan, compact, brief }: { e: Edition; now: number; act: SendActions; canWrite: boolean; canPlan: boolean; compact?: boolean; brief?: boolean }) {
  const to = planEmails(e.plan, e.customer);
  const file = reportFileName(e.plan, e.issue, e.customer);
  const blocks = e.checks.filter((c) => c.level === 'block');

  return (
    <div className={brief ? 'flex flex-col' : 'flex min-h-0 flex-1 flex-col'}>
      <header className="flex flex-none items-baseline gap-2 border-b px-4 py-2.5">
        <h2 className="text-sm leading-5 font-medium whitespace-nowrap">Pre-send check</h2>
        <span className="font-mono text-xs text-muted-foreground">{e.checks.length}</span>
        <span className={cn(NOTE, 'ml-auto truncate')}>{STATE_WHY[e.state]}</span>
      </header>

      <div className={cn('flex flex-col gap-3 px-4 py-3', !brief && 'min-h-0 flex-1 overflow-y-auto')}>
        {e.issue.failed && (
          <Alert variant="destructive" className="border-bad">
            <AlertTitle>Email did not reach the customer · {fmtDateTime(e.issue.failed.at)}</AlertTitle>
            <AlertDescription>
              <span className="font-mono text-xs [overflow-wrap:anywhere]">{e.issue.failed.detail}</span>
              <span className={NOTE}>The server's reply as received. The system does not retry on its own.</span>
            </AlertDescription>
          </Alert>
        )}

        {e.issue.sent && (
          <section className="flex flex-col gap-1.5 rounded-lg border px-3 py-2.5" aria-label="Delivery record">
            <p className="flex items-baseline gap-2 text-[13px] leading-5">
              <Pill tone="gray">Sent</Pill>
              <span className="font-mono">{fmtDateTime(e.issue.sent.at)}</span>
            </p>
            <p className="text-[13px] leading-5 text-ink-2">
              By {e.issue.sent.by} · <span className="font-mono text-xs">{e.issue.sent.to.length}</span> {e.issue.sent.to.length === 1 ? 'address' : 'addresses'}
            </p>
            <ul className="flex flex-col">
              {e.issue.sent.to.map((x) => (
                <li key={x} className="font-mono text-xs leading-[18px] text-ink-2 [overflow-wrap:anywhere]">
                  {x}
                </li>
              ))}
            </ul>
            <p className="font-mono text-xs leading-[18px] break-all text-muted-foreground">{e.issue.sent.file}</p>
            <p className={NOTE}>Sent editions cannot be recalled or edited.</p>
          </section>
        )}

        {CHECK_GROUPS.map((g) => {
          const list = e.checks.filter((c) => c.level === g.level);
          if (!list.length)
            return g.level === 'block' && !e.issue.sent ? (
              <Pill key={g.level} tone="green" className="font-normal text-ink-2">
                {g.empty}
              </Pill>
            ) : null;
          return (
            <section key={g.level} aria-label={g.title}>
              <h3 className="mb-1.5 flex items-baseline gap-2 text-xs leading-[18px] font-medium text-ink-2">
                {g.title}
                <span className="font-mono text-xs font-normal text-muted-foreground">{list.length}</span>
              </h3>
              <ul className="flex flex-col gap-2">
                {list.map((c, i) => (
                  <li key={`${c.id}-${i}`} className="flex flex-col gap-1 border-t pt-2 first:border-t-0 first:pt-0">
                    <p className="flex items-start gap-2 text-[13px] leading-5">
                      {g.level === 'block' && <span className="mt-1.5 size-2 flex-none rounded-full bg-warn" aria-hidden="true" />}
                      {g.level === 'warn' && <span className="mt-1.5 size-2 flex-none rounded-full bg-ink-3" aria-hidden="true" />}
                      <span className={cn('min-w-0 flex-1 [overflow-wrap:anywhere]', g.level === 'info' && 'text-ink-2')}>{c.text}</span>
                    </p>
                    <Fix check={c} e={e} act={act} canWrite={canWrite} canPlan={canPlan} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {e.issue.onDemand && <PeriodData e={e} />}

        <section className="flex flex-col gap-1.5 border-t pt-3" aria-label="Recipients and file">
          <h3 className="flex items-baseline gap-2 text-xs leading-[18px] font-medium text-ink-2">
            <Users {...ICON_SM} className="muted" />
            Recipients
            <span className="font-mono text-xs font-normal text-muted-foreground">{to.length}</span>
            {canPlan && (
              <Button variant="link" size="inline" className="ml-auto text-xs pointer-coarse:min-h-11" onClick={act.openPlan}>
                Edit recipients
              </Button>
            )}
          </h3>
          {brief && to.length ? (
            <p className="text-[13px] leading-5 text-ink-2">All addresses are shown when you send.</p>
          ) : to.length ? (
            <ul className="flex flex-col">
              {to.map((x) => (
                <li key={x} className="font-mono text-xs leading-[18px] text-ink-2 [overflow-wrap:anywhere]">
                  {x}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] leading-5 text-warn">No recipients selected, so it cannot be sent.</p>
          )}
          <dl className="mt-1 flex flex-col gap-1.5">
            <Row label="File">
              <span className="font-mono text-xs break-all">{file}</span>
            </Row>
            <Row label="Send mode">{REPORT_SEND_MODE_LABEL[e.plan.sendMode]}</Row>
            <Row label="Due">
              <span className={cn(e.overdue && 'text-warn')}>
                <span className="font-mono">{fmtDateTime(e.dueAt)}</span>
                {!e.issue.sent && <span className="whitespace-nowrap text-muted-foreground"> · {e.overdue ? `Overdue by ${fmtAge(now - e.dueAt)}` : `${fmtAge(e.dueAt - now)} left`}</span>}
              </span>
            </Row>
            <Row label="Built">
              <span className="font-mono text-xs">{fmtDateTime(e.issue.builtAt)}</span>
            </Row>
          </dl>
        </section>
      </div>

      <footer className={cn('flex flex-none flex-col gap-2 border-t bg-card px-4 py-3', compact && !brief && 'sticky bottom-0')}>
        {canWrite ? (
          <Primary e={e} act={act} blocks={blocks} />
        ) : (
          act.next && (
            <Button className="w-full pointer-coarse:min-h-11" onClick={act.next}>
              Open next edition
              <ArrowRight {...ICON} />
            </Button>
          )
        )}
        <div className="flex items-center gap-2">
          {canWrite && !e.issue.sent && (
            <Button variant="outline" size="sm" className="flex-1 pointer-coarse:min-h-11" onClick={act.rebuild}>
              <RefreshCw {...ICON_SM} className="muted" />
              Refresh data
            </Button>
          )}
          <Button variant="outline" size="sm" className="flex-1 pointer-coarse:min-h-11" onClick={act.download}>
            <Download {...ICON_SM} className="muted" />
            Download
          </Button>
        </div>
      </footer>
    </div>
  );
}

/* An on-demand edition shows its window and what went into it next to what the data pull counted when it was made. */
function PeriodData({ e }: { e: Edition }) {
  const od = e.issue.onDemand;
  if (!od) return null;
  const now = e.content?.records ?? null;
  const same = now && now.incidents === od.pulled.incidents && now.alerts === od.pulled.alerts;
  const n = (v: number) => v.toLocaleString('en-US');
  return (
    <section className="flex flex-col gap-1.5 border-t pt-3" aria-label="Period and data">
      <h3 className="flex items-baseline gap-2 text-xs leading-[18px] font-medium text-ink-2">
        <CalendarRange {...ICON_SM} className="muted" />
        Period and data
      </h3>
      <dl className="flex flex-col gap-1.5">
        <Row label="Range">
          <span className="font-mono text-xs [overflow-wrap:anywhere]">{rangeText(e.issue.periodStart, e.issue.periodEnd)}</span>
        </Row>
        <Row label="In document">
          {now ? (
            <span>
              <span className="font-mono">{n(now.incidents)}</span> {now.incidents === 1 ? 'incident' : 'incidents'} · <span className="font-mono">{n(now.alerts)}</span> {now.alerts === 1 ? 'alert' : 'alerts'}
            </span>
          ) : (
            '—'
          )}
        </Row>
        <Row label="Data pull">
          <span className={cn(!same && 'text-warn')}>
            <span className="font-mono">{n(od.pulled.incidents)}</span> · <span className="font-mono">{n(od.pulled.alerts)}</span>
            <span className="text-muted-foreground"> · {same ? 'Matches' : 'Changed since the pull. Refresh data to take a new pull.'}</span>
          </span>
        </Row>
        <Row label="Made by">
          {od.by} · <span className="font-mono text-xs">{fmtDateTime(od.at)}</span>
        </Row>
      </dl>
      <p className={NOTE}>{RANGE_FIELD_TEXT}</p>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-2 text-[13px] leading-5">
      <dt className="w-[76px] flex-none text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}

/* Each check says where it is dealt with. Nothing here pretends to fix something this round cannot. */
function Fix({ check, e, act, canWrite, canPlan }: { check: ReportCheck; e: Edition; act: SendActions; canWrite: boolean; canPlan: boolean }) {
  if (check.id === 'manual-empty' && canWrite)
    return (
      <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" onClick={act.write}>
        <PencilLine {...ICON_SM} />
        Write now
      </Button>
    );
  if (check.id === 'waf-error' || check.id === 'waf-missing')
    return !canWrite ? (
      <p className={NOTE}>The WAF connection is fixed outside IM2.</p>
    ) : (
      <>
        <p className={NOTE}>The WAF connection is fixed outside IM2. To send on time, skip this section.</p>
        <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" onClick={() => act.skipWaf('waf')}>
          <SkipForward {...ICON_SM} />
          Skip WAF in this edition
        </Button>
      </>
    );
  if (check.id === 'no-recipient' && canPlan)
    return (
      <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" onClick={act.openPlan}>
        <Users {...ICON_SM} />
        Select recipients
      </Button>
    );
  if (check.link)
    return (
      <a
        href={check.link.href}
        className={cn(LINK, 'self-start text-[13px] leading-5')}
        onClick={check.id === 'pending-alerts' ? (ev) => showPendingViolations(ev, e.customer.id) : undefined}
      >
        {check.link.label}
      </a>
    );
  return null;
}

function Primary({ e, act, blocks }: { e: Edition; act: SendActions; blocks: ReportCheck[] }) {
  if (e.issue.sent)
    return act.next ? (
      <Button className="w-full pointer-coarse:min-h-11" onClick={act.next}>
        Open next edition
        <ArrowRight {...ICON} />
      </Button>
    ) : (
      <p className={cn(NOTE, 'text-center')}>Nothing needs attention.</p>
    );
  if (e.issue.failed)
    return (
      <Button className="w-full pointer-coarse:min-h-11" onClick={act.retry}>
        <Send {...ICON} />
        Resend
      </Button>
    );
  if (e.state === 'blocked' || e.state === 'input')
    return (
      <>
        <Button className="w-full pointer-coarse:min-h-11" disabled title={blocks[0]?.text}>
          <Send {...ICON} />
          Send report
        </Button>
        <p className={cn(NOTE, 'text-center')}>
          {REPORT_STATE_LABEL[e.state]}: {blocks[0]?.text ?? ''}
        </p>
      </>
    );
  return (
    <Button className="w-full pointer-coarse:min-h-11" onClick={act.send}>
      <Send {...ICON} />
      Send report
    </Button>
  );
}

export function StateTag({ e }: { e: Edition }) {
  return <Pill tone={STATE_TONE[e.state]}>{REPORT_STATE_LABEL[e.state]}</Pill>;
}
