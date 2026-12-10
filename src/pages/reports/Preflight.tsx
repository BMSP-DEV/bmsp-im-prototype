import { ArrowRight, Download, PencilLine, RefreshCw, Send, SkipForward, Users } from 'lucide-react';
import { fmtAge, fmtDateTime, showPendingViolations } from '../../lib';
import { planEmails, REPORT_SEND_MODE_LABEL, REPORT_STATE_LABEL, reportFileName, type ReportCheck } from '../../reports';
import { ICON, ICON_SM, Pill } from '../../ui';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LINK, NOTE } from '../flow/parts';
import { CHECK_GROUPS, STATE_TONE, STATE_WHY, type Edition } from './model';

/* ตรวจก่อนส่ง: everything that stands between this edition and the customer's inbox, in the order it matters —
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
        <h2 className="text-sm leading-5 font-medium">ตรวจก่อนส่ง</h2>
        <span className="font-mono text-xs text-muted-foreground">{e.checks.length}</span>
        <span className={cn(NOTE, 'ml-auto truncate')}>{STATE_WHY[e.state]}</span>
      </header>

      <div className={cn('flex flex-col gap-3 px-4 py-3', !brief && 'min-h-0 flex-1 overflow-y-auto')}>
        {e.issue.failed && (
          <Alert variant="destructive" className="border-bad">
            <AlertTitle>เมลไม่ถึงลูกค้า {fmtDateTime(e.issue.failed.at)}</AlertTitle>
            <AlertDescription>
              <span className="font-mono text-xs [overflow-wrap:anywhere]">{e.issue.failed.detail}</span>
              <span className={NOTE}>คำตอบของเซิร์ฟเวอร์ตามจริง ระบบไม่ลองส่งเองซ้ำ</span>
            </AlertDescription>
          </Alert>
        )}

        {e.issue.sent && (
          <section className="flex flex-col gap-1.5 rounded-lg border px-3 py-2.5" aria-label="การส่งที่เกิดขึ้นแล้ว">
            <p className="flex items-baseline gap-2 text-[13px] leading-5">
              <Pill tone="gray">ส่งแล้ว</Pill>
              <span className="font-mono">{fmtDateTime(e.issue.sent.at)}</span>
            </p>
            <p className="text-[13px] leading-5 text-ink-2">
              โดย {e.issue.sent.by} · <span className="font-mono text-xs">{e.issue.sent.to.length}</span> ที่อยู่
            </p>
            <ul className="flex flex-col">
              {e.issue.sent.to.map((x) => (
                <li key={x} className="font-mono text-xs leading-[18px] text-ink-2 [overflow-wrap:anywhere]">
                  {x}
                </li>
              ))}
            </ul>
            <p className="font-mono text-xs leading-[18px] break-all text-muted-foreground">{e.issue.sent.file}</p>
            <p className={NOTE}>ฉบับที่ส่งแล้วเรียกคืนไม่ได้ และแก้ไม่ได้</p>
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

        <section className="flex flex-col gap-1.5 border-t pt-3" aria-label="ผู้รับและไฟล์">
          <h3 className="flex items-baseline gap-2 text-xs leading-[18px] font-medium text-ink-2">
            <Users {...ICON_SM} className="muted" />
            ผู้รับ
            <span className="font-mono text-xs font-normal text-muted-foreground">{to.length}</span>
            {canPlan && (
              <Button variant="link" size="inline" className="ml-auto text-xs pointer-coarse:min-h-11" onClick={act.openPlan}>
                แก้ผู้รับ
              </Button>
            )}
          </h3>
          {brief && to.length ? (
            <p className="text-[13px] leading-5 text-ink-2">ดูที่อยู่ทั้งหมดตอนกดส่ง</p>
          ) : to.length ? (
            <ul className="flex flex-col">
              {to.map((x) => (
                <li key={x} className="font-mono text-xs leading-[18px] text-ink-2 [overflow-wrap:anywhere]">
                  {x}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] leading-5 text-warn">ยังไม่ได้เลือกผู้รับ จึงส่งไม่ได้</p>
          )}
          <dl className="mt-1 flex flex-col gap-1.5">
            <Row label="ไฟล์">
              <span className="font-mono text-xs break-all">{file}</span>
            </Row>
            <Row label="โหมดส่ง">{REPORT_SEND_MODE_LABEL[e.plan.sendMode]}</Row>
            <Row label="กำหนดส่ง">
              <span className={cn(e.overdue && 'text-warn')}>
                <span className="font-mono">{fmtDateTime(e.dueAt)}</span>
                {!e.issue.sent && <span className="text-muted-foreground"> · {e.overdue ? `เลยมา ${fmtAge(now - e.dueAt)}` : `เหลือ ${fmtAge(e.dueAt - now)}`}</span>}
              </span>
            </Row>
            <Row label="สร้างเมื่อ">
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
              เปิดฉบับถัดไป
              <ArrowRight {...ICON} />
            </Button>
          )
        )}
        <div className="flex items-center gap-2">
          {canWrite && !e.issue.sent && (
            <Button variant="outline" size="sm" className="flex-1 pointer-coarse:min-h-11" onClick={act.rebuild}>
              <RefreshCw {...ICON_SM} className="muted" />
              ดึงข้อมูลใหม่
            </Button>
          )}
          <Button variant="outline" size="sm" className="flex-1 pointer-coarse:min-h-11" onClick={act.download}>
            <Download {...ICON_SM} className="muted" />
            ดาวน์โหลด
          </Button>
        </div>
      </footer>
    </div>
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
        เขียนตอนนี้
      </Button>
    );
  if (check.id === 'waf-error' || check.id === 'waf-missing')
    return !canWrite ? (
      <p className={NOTE}>การเชื่อมต่อแก้ที่ Admin Console ซึ่งยังไม่มีในรอบนี้</p>
    ) : (
      <>
        <p className={NOTE}>การเชื่อมต่อแก้ที่ Admin Console ซึ่งยังไม่มีในรอบนี้ ถ้าต้องส่งให้ทันกำหนด ให้ข้ามส่วนนี้</p>
        <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" onClick={() => act.skipWaf('waf')}>
          <SkipForward {...ICON_SM} />
          ข้ามส่วน WAF ในฉบับนี้
        </Button>
      </>
    );
  if (check.id === 'no-recipient' && canPlan)
    return (
      <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" onClick={act.openPlan}>
        <Users {...ICON_SM} />
        เลือกผู้รับ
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
        เปิดฉบับถัดไป
        <ArrowRight {...ICON} />
      </Button>
    ) : (
      <p className={cn(NOTE, 'text-center')}>ไม่มีฉบับที่ต้องจัดการแล้ว</p>
    );
  if (e.issue.failed)
    return (
      <Button className="w-full pointer-coarse:min-h-11" onClick={act.retry}>
        <Send {...ICON} />
        ส่งอีกครั้ง
      </Button>
    );
  if (e.state === 'blocked' || e.state === 'input')
    return (
      <>
        <Button className="w-full pointer-coarse:min-h-11" disabled title={blocks[0]?.text}>
          <Send {...ICON} />
          ส่งรายงาน
        </Button>
        <p className={cn(NOTE, 'text-center')}>
          {REPORT_STATE_LABEL[e.state]}: {blocks[0]?.text ?? ''}
        </p>
      </>
    );
  return (
    <Button className="w-full pointer-coarse:min-h-11" onClick={act.send}>
      <Send {...ICON} />
      ส่งรายงาน
    </Button>
  );
}

export function StateTag({ e }: { e: Edition }) {
  return <Pill tone={STATE_TONE[e.state]}>{REPORT_STATE_LABEL[e.state]}</Pill>;
}
