import { Fragment, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, FileText, RotateCcw, Search, Send, X } from 'lucide-react';
import { fmtAge, fmtClock, fmtDate, fmtDateTime, fmtTime, slaOf, useMemory, useNow } from '../lib';
import { MailPreview } from '../mail';
import { judge, LINE_LABEL, LINES, needsAction, recipientsFor, SEND_CAUSE_FIX, SEND_CAUSE_LABEL, SEND_STATE_LABEL, SMTP_KIND_LABEL, smtpOf, smtpProblem } from '../sends';
import { PageBar } from '../shell';
import { useStore } from '../store';
import { EmptyState, ICON_SM, MultiMenu, Pill, Popover, Sheet, TenantStrip, Words, type Tone } from '../ui';
import type { Customer, Incident, SendAttempt, SendCause, SendState } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Textarea } from '@/components/ui/textarea';

/* The outbox grouped by what fixes it. One expired secret fails every mail behind it, so the page shows the cause once,
   the one fix, and one resend for all of them. Held mail is read and decided in place, one after another.
   What already went out, or was let go, is a quiet log on the right. */

/* Mail that failed for the same reason and is fixed in the same place. A broken sender is one fix for every customer
   it sends for; anything else is fixed per customer. */
interface FixGroup {
  key: string;
  state: SendState;
  cause?: SendCause;
  items: SendAttempt[];
}

const STATE_TONE: Record<SendState, Tone> = { held: 'blue', sent: 'green', failed: 'red', unknown: 'amber', rejected: 'gray' };

const unique = <T,>(list: T[]) => [...new Set(list)];
const mails = (n: number) => `${n} เมล`;

function fixGroups(list: SendAttempt[]): FixGroup[] {
  const groups = new Map<string, FixGroup>();
  for (const s of [...list].sort((a, b) => a.at - b.at)) {
    const key = `${s.state}:${s.cause ?? ''}:${s.cause === 'smtp-auth' ? s.smtpId : s.customerId}`;
    const group = groups.get(key) ?? { key, state: s.state, cause: s.cause, items: [] };
    group.items.push(s);
    groups.set(key, group);
  }
  /* Failures first: they keep failing until someone fixes them. An unknown outcome waits on the customer. */
  return [...groups.values()].sort((a, b) => Number(a.state === 'unknown') - Number(b.state === 'unknown') || a.items[0].at - b.items[0].at);
}

const dayLabel = (ts: number, now: number) => {
  const day = new Date(ts).toDateString();
  if (day === new Date(now).toDateString()) return 'วันนี้';
  if (day === new Date(now - 86_400_000).toDateString()) return 'เมื่อวาน';
  return fmtDate(ts);
};

/* Who sent it, or let it go, in the log's words. */
function outcome(s: SendAttempt): { label?: string; who: string } {
  if (s.state === 'sent') {
    if (s.cause === 'timeout' && s.review) return { who: `${s.review.by} ยืนยันว่าลูกค้าได้รับ` };
    if (s.review) return { who: `${s.review.by} ตรวจแล้วส่ง` };
    if (s.retryOf) return { who: `${s.by} ส่งใหม่` };
    return { who: s.channel === 'manual' ? `${s.by} ส่งจากเคส` : 'ระบบส่งเอง' };
  }
  if (s.state === 'rejected') return { label: 'ไม่ส่ง', who: s.review?.by ?? '' };
  if (s.state === 'held') return { label: 'ไม่ได้ใช้', who: 'ส่งจากเคสแทน' };
  return { label: s.state === 'unknown' ? 'ไม่รู้ผล' : 'ไม่สำเร็จ', who: 'ส่งใหม่แล้ว' };
}

const recipientText = (s: SendAttempt) =>
  LINES.map((line) => ({ line, names: s.recipients.filter((r) => r.line === line).map((r) => r.name) }))
    .filter((l) => l.names.length)
    .map((l) => `${LINE_LABEL[l.line]} ${l.names.join(', ')}`)
    .join(' · ');

/* Read as a sentence, "MTTD เหลือ 03:33", so a countdown never passes for a time of day. */
function SlaPhrase({ inc, customer, now }: { inc: Incident; customer: Customer; now: number }) {
  const s = slaOf(inc, customer, now);
  if (s.phase === 'done') return <span className="text-xs text-ink-3">เคสปิดแล้ว</span>;
  const breached = s.remaining <= 0;
  const phase = s.phase === 'mttd' ? 'MTTD' : 'MTTR';
  return (
    <span className={cn('inline-flex flex-none items-baseline gap-1.5', `level-${s.paused && !breached ? 'paused' : s.level}`)}>
      <span className="sla-phase">
        {phase} {s.paused ? 'หยุดนับ' : breached ? 'เกิน' : 'เหลือ'}
      </span>
      <span className="sla-time !text-[13px]">{fmtClock(s.remaining)}</span>
    </span>
  );
}

export function DeliveriesPage() {
  const { sends, incidents, customerOf, can } = useStore();
  /* Approve, reject, resend and confirm are all deliveries edit; without it the outbox only reads. */
  const canAct = can('deliveries', 'edit');
  const now = useNow(1000);
  const [openId, setOpenId] = useState<string | null>(null);

  const todo = sends.filter(needsAction);
  const groups = fixGroups(todo.filter((s) => s.state !== 'held'));
  const failedGroups = groups.filter((g) => g.state === 'failed');
  const unknownGroups = groups.filter((g) => g.state === 'unknown');
  const incOf = (s: SendAttempt) => incidents.find((i) => i.id === s.incidentId) as Incident;
  /* Least time left first: the case's MTTD keeps running until its first mail goes out. */
  const remaining = (s: SendAttempt) => slaOf(incOf(s), customerOf(s.customerId), now).remaining;
  const held = todo.filter((s) => s.state === 'held').sort((a, b) => remaining(a) - remaining(b) || a.at - b.at);
  const heldLate = held.filter((s) => remaining(s) <= 0).length;
  const done = sends.filter((s) => !needsAction(s));
  const count = (list: FixGroup[]) => list.reduce((n, g) => n + g.items.length, 0);
  const failing = count(failedGroups);
  const unknown = count(unknownGroups);
  const opened = sends.find((s) => s.id === openId);

  /* Mail that surely has not reached the customer comes first: failed, then held. Mail whose outcome is unknown has
     probably arrived and waits on a call to the customer, so it goes last. */
  return (
    <>
      <PageBar title="ประวัติการส่ง" />
      <div className="page grid min-h-0 flex-1 grid-cols-[minmax(0,1.3fr)_minmax(360px,1fr)] max-md:block max-md:overflow-auto">
        <section aria-labelledby="dc-todo" className="flex min-h-0 flex-col border-r max-md:border-r-0 max-md:border-b">
          <header className="flex flex-none flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-4 py-3">
            <h2 id="dc-todo" className="text-base leading-6 font-medium">
              ต้องจัดการ <span className="font-mono font-normal">{todo.length}</span> เมล
            </h2>
            {todo.length > 0 && (
              <p className="text-[13px] leading-5 text-ink-2">
                {[
                  failing && (
                    <a key="f" href="#dc-fix" className="hover:underline">
                      ส่งไม่สำเร็จ <span className="font-mono">{failing}</span>
                    </a>
                  ),
                  held.length && (
                    <a key="h" href="#dc-held" className="hover:underline">
                      รอตรวจ <span className="font-mono">{held.length}</span>
                      {heldLate > 0 && (
                        <span className="text-[color:var(--bad)]">
                          {' '}
                          (เกิน MTTD <span className="font-mono">{heldLate}</span>)
                        </span>
                      )}
                    </a>
                  ),
                  unknown && (
                    <a key="u" href="#dc-unknown" className="hover:underline">
                      ไม่รู้ผล <span className="font-mono">{unknown}</span>
                    </a>
                  ),
                ]
                  .filter(Boolean)
                  .map((part, i) => (
                    <Fragment key={i}>
                      {i > 0 && ' · '}
                      {part}
                    </Fragment>
                  ))}
              </p>
            )}
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto px-4 pt-4 pb-6 [scrollbar-gutter:var(--sb-gutter)] max-md:overflow-visible">
            {failedGroups.length > 0 && (
              <section id="dc-fix" aria-labelledby="dc-fix-title" className="flex flex-col gap-2">
                <GroupTitle id="dc-fix-title" tone="red" label={canAct ? 'ส่งไม่สำเร็จ แก้แล้วส่งใหม่' : 'ส่งไม่สำเร็จ'} count={failing} />
                {failedGroups.map((g) => (
                  <FixCard key={g.key} group={g} now={now} canAct={canAct} onOpen={setOpenId} />
                ))}
              </section>
            )}
            {held.length > 0 && <HeldStack held={held} now={now} canAct={canAct} />}
            {unknownGroups.length > 0 && (
              <section id="dc-unknown" aria-labelledby="dc-unknown-title" className="flex flex-col gap-2">
                <GroupTitle id="dc-unknown-title" tone="amber" label="ไม่รู้ว่าถึงลูกค้าหรือยัง" count={unknown} />
                {unknownGroups.map((g) => (
                  <FixCard key={g.key} group={g} now={now} canAct={canAct} onOpen={setOpenId} />
                ))}
              </section>
            )}
            {todo.length === 0 && (
              <EmptyState title="ไม่มีเมลที่ต้องจัดการ">
                <p className="text-[13px] text-ink-3">เมลที่ระบบเตรียมไว้ตรวจครบแล้ว และไม่มีเมลที่ส่งไม่สำเร็จ</p>
              </EmptyState>
            )}
          </div>
        </section>
        <SentLog list={done} now={now} onOpen={setOpenId} />
      </div>
      {opened && <MailSheet attempt={opened} onClose={() => setOpenId(null)} onOpen={setOpenId} />}
    </>
  );
}

/* ---------- Fix groups: the cause once, the one fix, then one resend for every mail behind it ---------- */

function FixCard({ group, now, canAct, onOpen }: { group: FixGroup; now: number; canAct: boolean; onOpen: (id: string) => void }) {
  const { incidents, customerOf, smtps, sends, retrySend, updateIncident, toast, can } = useStore();
  /* The store makes the PDF through the case, so it also takes cases edit. */
  const canMakePdf = canAct && can('cases', 'edit');
  const { items, cause } = group;
  const incOf = (s: SendAttempt) => incidents.find((i) => i.id === s.incidentId) as Incident;
  const customers = unique(items.map((s) => s.customerId)).map(customerOf);
  const details = unique(items.map((s) => s.detail).filter((d): d is string => !!d));
  const unknown = group.state === 'unknown';

  /* What a resend would do right now, judged the same way the store will judge it. */
  const forecast = items.map((s) => {
    const customer = customerOf(s.customerId);
    return judge(incOf(s), recipientsFor(customer, s.recipients.map((r) => r.departmentId)), smtpOf(customer, smtps), now);
  });
  const blocked = forecast.filter((f) => f.state === 'failed');
  const label = cause ? SEND_CAUSE_LABEL[cause] : SEND_STATE_LABEL[group.state];

  /* How many times this case has been tried, following the chain of resends back. */
  const tries = (s: SendAttempt) => {
    let n = 1;
    for (let id = s.retryOf; id; id = sends.find((x) => x.id === id)?.retryOf) n++;
    return n;
  };

  const resend = (list: SendAttempt[]) => {
    const results = list.map((s) => retrySend(s.id));
    const ok = results.filter((r) => r.state === 'sent').length;
    const failed = results.find((r) => r.state === 'failed');
    if (ok === results.length) toast(`ส่งใหม่แล้ว ${mails(ok)}`);
    else if (ok === 0) toast(`ส่งใหม่ไม่สำเร็จ ${mails(results.length)}: ${failed?.cause ? SEND_CAUSE_LABEL[failed.cause] : 'ส่งไม่สำเร็จ'}`);
    else toast(`ส่งแล้ว ${mails(ok)} · ไม่สำเร็จ ${mails(results.length - ok)}`);
  };

  return (
    <Card className="gap-3 p-3">
      <h4 className="text-[15px] leading-6 font-medium text-pretty">
        <Words text={customers.map((c) => c.name).join(', ')} /> · <span className="nowrap">{label}</span> · <span className="nowrap">{mails(items.length)}</span>
      </h4>

      {details.length === 1 && <ServerWords text={details[0]} />}

      <ul className="flex flex-col">
        {items.map((s) => {
          const inc = incOf(s);
          const customer = customerOf(s.customerId);
          const n = tries(s);
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t py-1.5 text-[13px] leading-5">
              <span className="flex min-w-0 flex-[1_1_240px] items-baseline gap-2">
                <a href={`#/case/${inc.id}`} className="flex-none font-mono text-brand hover:underline">
                  {inc.id}
                </a>
                <span className="min-w-0 truncate" title={inc.title}>
                  {inc.title}
                </span>
              </span>
              <span className="flex flex-none items-baseline gap-3 text-xs text-ink-3">
                <SlaPhrase inc={inc} customer={customer} now={now} />
                <span title={fmtDateTime(s.at)}>
                  {unknown ? 'ส่ง' : 'ล้ม'} <span className="font-mono">{fmtTime(s.at)}</span>
                  {n > 1 && ` · ครั้งที่ ${n}`}
                </span>
              </span>
              <span className="ml-auto flex flex-none items-center gap-3">
                {cause === 'pdf-failed' && <PdfFix inc={inc} onMake={canMakePdf ? () => updateIncident(inc.id, (x) => ({ ...x, pdf: 'ready' }), 'สร้าง PDF ใหม่') : undefined} />}
                {unknown && canAct && <UnknownActions attempt={s} onResend={() => resend([s])} />}
                <Button variant="link" size="inline" className="text-xs" onClick={() => onOpen(s.id)}>
                  ดูเมล
                </Button>
              </span>
              {details.length > 1 && s.detail && <span className="w-full font-mono text-xs break-words text-ink-2">{s.detail}</span>}
            </li>
          );
        })}
      </ul>

      {/* The thing that fixes it, whether it is fixed yet, and one resend for every mail behind it. */}
      <div className="-mx-3 -mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-3 py-2.5">
        {cause === 'smtp-auth' && <SenderFix smtpId={items[0].smtpId} failedAt={items[items.length - 1].at} now={now} canAct={canAct} />}
        {cause === 'pdf-failed' && (
          <FixLine ready={!blocked.length} readyText={canAct ? 'PDF พร้อมแล้ว ส่งใหม่ได้' : 'PDF พร้อมแล้ว'} brokenText={canMakePdf ? 'สร้าง PDF ใหม่ที่แถวของเคสก่อน ส่งใหม่ตอนนี้จะไม่สำเร็จอีก' : 'ยังสร้าง PDF ไม่สำเร็จ'} />
        )}
        {cause === 'no-recipient' && (
          <FixLine ready={!blocked.length} readyText={canAct ? 'มีผู้รับในบรรทัดถึงแล้ว ส่งใหม่ได้' : 'มีผู้รับในบรรทัดถึงแล้ว'} brokenText={canAct ? 'ยังไม่มีอีเมลในบรรทัดถึง ส่งใหม่ตอนนี้จะไม่สำเร็จอีก' : 'ยังไม่มีอีเมลในบรรทัดถึง'}>
            <a href={`#/customers/${customers[0].id}`} className="inline-flex flex-none items-center gap-1 text-brand hover:underline">
              {can('customers', 'edit') ? 'เพิ่มผู้รับที่หน้าลูกค้า' : 'ดูที่หน้าลูกค้า'} <ArrowUpRight {...ICON_SM} />
            </a>
          </FixLine>
        )}
        {unknown && <p className="min-w-0 flex-1 text-[13px] leading-5 text-ink-2">{canAct ? SEND_CAUSE_FIX.timeout : 'ยังไม่รู้ว่าลูกค้าได้รับหรือไม่'}</p>}
        {!unknown && canAct && (
          <Button variant="outline" size="sm" className="ml-auto max-md:w-full" onClick={() => resend(items)}>
            <RotateCcw {...ICON_SM} />
            {items.length > 1 ? `ส่งใหม่ทั้ง ${items.length}` : 'ส่งใหม่'}
          </Button>
        )}
      </div>
    </Card>
  );
}

/* The server's own words, kept exactly as they came back. */
function ServerWords({ text }: { text: string }) {
  return <p className="-mt-1.5 font-mono text-xs leading-5 break-words text-ink-2">{text}</p>;
}

/* One heading per kind of mail, with the dot its state carries everywhere else. */
function GroupTitle({ id, tone, label, count }: { id: string; tone: Tone; label: string; count: number }) {
  return (
    <h3 id={id} className="flex items-baseline gap-2">
      <Pill tone={tone} className="text-[13px] text-ink-2">
        {label}
      </Pill>
      <span className="font-mono text-[13px] text-ink-3">{count}</span>
    </h3>
  );
}

/* The state of the thing that fixes it, and where to go to fix it. */
function FixLine({ ready, readyText, brokenText, children }: { ready: boolean; readyText: ReactNode; brokenText: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-[1_1_320px] flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px] leading-5">
      <Pill tone={ready ? 'green' : 'red'}>{ready ? 'แก้แล้ว' : 'ยังไม่ได้แก้'}</Pill>
      <span className="min-w-0 flex-[1_1_200px] text-ink-2">{ready ? readyText : brokenText}</span>
      {children}
    </div>
  );
}

function SenderFix({ smtpId, failedAt, now, canAct }: { smtpId: string; failedAt: number; now: number; canAct: boolean }) {
  const { smtps, can } = useStore();
  const smtp = smtps.find((x) => x.id === smtpId);
  if (!smtp) return null;
  const problem = smtpProblem(smtp, now);
  const secret = smtp.kind === 'o365' ? 'client secret' : 'รหัสผ่าน';
  const changed = smtp.secretSetAt > failedAt;
  return (
    <FixLine
      ready={!problem}
      readyText={
        changed ? (
          <>
            ผู้ส่ง {smtp.name} ตั้ง {secret} ใหม่เมื่อ <span className="font-mono">{fmtTime(smtp.secretSetAt)}</span> โดย {smtp.secretSetBy}
          </>
        ) : (
          <>
            ผู้ส่ง {smtp.name} ไม่มีปัญหาที่ระบบเห็น{canAct && can('senders', 'edit') && ' ทดสอบที่หน้าผู้ส่งก่อนส่งใหม่'}
          </>
        )
      }
      brokenText={
        <>
          ผู้ส่ง {smtp.name}: {problem}
          {canAct && ' ส่งใหม่ตอนนี้จะไม่สำเร็จอีก'}
        </>
      }
    >
      <a href={`#/senders/${smtp.id}`} className="inline-flex flex-none items-center gap-1 text-brand hover:underline">
        {can('senders', 'manage') ? 'แก้ที่หน้าผู้ส่งเมล' : 'ดูที่หน้าผู้ส่งเมล'} <ArrowUpRight {...ICON_SM} />
      </a>
    </FixLine>
  );
}

function PdfFix({ inc, onMake }: { inc: Incident; onMake?: () => void }) {
  if (inc.pdf === 'ready' || !onMake) {
    return (
      <Pill tone={inc.pdf === 'ready' ? 'green' : 'red'} className="font-normal">
        {inc.pdf === 'ready' ? 'PDF พร้อมแล้ว' : 'PDF ยังไม่พร้อม'}
      </Pill>
    );
  }
  return (
    <Button variant="outline" size="xs" onClick={onMake}>
      <FileText {...ICON_SM} />
      สร้าง PDF ใหม่
    </Button>
  );
}

/* Nobody knows whether the customer has it, so ask first. Resending blind can land a second copy. */
function UnknownActions({ attempt, onResend }: { attempt: SendAttempt; onResend: () => void }) {
  const { confirmDelivered, customerOf, toast } = useStore();
  const [note, setNote] = useState('');
  const customer = customerOf(attempt.customerId);
  return (
    <>
      <Popover
        align="right"
        width={320}
        trigger={
          <Button variant="outline" size="xs">
            <Check {...ICON_SM} />
            ยืนยันว่าได้รับ
          </Button>
        }
      >
        {(close) => (
          <div className="flex flex-col gap-3 p-3">
            <p className="text-[13px] leading-5">ยืนยันเมื่อ {customer.name} บอกว่าได้รับเมลนี้แล้ว เคสจะนับว่าส่งแล้วตามเวลาที่ส่งครั้งแรก</p>
            <label className="flex flex-col gap-1 text-[13px] text-ink-2">
              ถามใคร ทางไหน (ไม่บังคับ)
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น โทรถามคุณวิภา" />
            </label>
            <Button
              size="sm"
              onClick={() => {
                const undo = confirmDelivered(attempt.id, note.trim());
                close();
                toast(`ยืนยันแล้วว่า ${customer.name} ได้รับเมล ${attempt.incidentId}`, undo);
              }}
            >
              ยืนยันว่าได้รับ
            </Button>
          </div>
        )}
      </Popover>
      <Popover
        align="right"
        width={320}
        trigger={
          <Button variant="outline" size="xs">
            <RotateCcw {...ICON_SM} />
            ส่งใหม่
          </Button>
        }
      >
        {(close) => (
          <div className="flex flex-col gap-3 p-3">
            <p className="text-[13px] leading-5">
              ถ้า {customer.name} ได้รับฉบับแรกแล้ว จะได้เมลซ้ำ <span className="text-ink-2">ส่งใหม่เมื่อลูกค้าบอกว่าไม่ได้รับเท่านั้น</span>
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                close();
                onResend();
              }}
            >
              ลูกค้าไม่ได้รับ ส่งใหม่
            </Button>
          </div>
        )}
      </Popover>
    </>
  );
}

/* ---------- Held mail: read it, decide, and the next one comes up ---------- */

function HeldStack({ held, now, canAct }: { held: SendAttempt[]; now: number; canAct: boolean }) {
  const { incidents, customerOf, approveSend, rejectSend, toast } = useStore();
  const [selId, setSelId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const index = Math.max(0, held.findIndex((s) => s.id === selId));
  const current = held[index];
  const inc = incidents.find((i) => i.id === current.incidentId) as Incident;
  const customer = customerOf(current.customerId);
  /* After a decision the stack moves on to the next mail, or back one at the end. */
  const next = () => setSelId(held[index + 1]?.id ?? held[index - 1]?.id ?? null);

  const send = () => {
    const result = approveSend(current.id);
    next();
    if (result.state === 'sent') toast(`ส่งเมล ${inc.id} ถึง ${customer.name} แล้ว`);
    else toast(`ส่งเมล ${inc.id} ไม่สำเร็จ: ${result.cause ? SEND_CAUSE_LABEL[result.cause] : 'ส่งไม่สำเร็จ'} ย้ายไปอยู่ในกลุ่มที่ต้องแก้`);
  };
  const reject = (close: () => void) => {
    const id = current.id;
    const undo = rejectSend(id, note.trim());
    close();
    setNote('');
    next();
    toast(`ไม่ส่งเมล ${inc.id}`, () => {
      undo();
      setSelId(id);
    });
  };

  return (
    <section id="dc-held" aria-labelledby="dc-held-title" className="flex flex-col gap-2">
      <GroupTitle id="dc-held-title" tone="blue" label="รอตรวจก่อนส่ง" count={held.length} />
      <ul className="flex flex-col gap-1.5" aria-label="เมลที่รอตรวจ">
        {held.map((s) => {
          const i = incidents.find((x) => x.id === s.incidentId) as Incident;
          const c = customerOf(s.customerId);
          const picked = s === current;
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-current={picked ? 'true' : undefined}
                onClick={() => setSelId(s.id)}
                className={cn(
                  'flex w-full flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors hover:border-foreground/20 hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
                  picked && 'picked border-picked bg-picked hover:border-picked hover:bg-picked',
                )}
              >
                <span className="flex w-full min-w-0 items-baseline gap-3">
                  <SlaPhrase inc={i} customer={c} now={now} />
                  <span className="flex-none text-xs text-ink-3">รอ {fmtAge(now - s.at)}</span>
                  <span className="ml-auto min-w-0 truncate text-[13px] font-medium text-ink-2">{c.name}</span>
                </span>
                <span className="w-full truncate text-[13px] leading-5">
                  <span className="font-mono">{i.id}</span> · {i.title}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* The decision stays in view while the mail below is read. */}
      <div className="sticky top-0 z-[var(--z-sticky)] -mx-4 mt-2 flex flex-wrap items-center gap-2 border-y bg-card px-4 py-2.5">
        <TenantStrip customer={customer} department={current.recipients.map((r) => r.name).join(', ')} />
        {canAct && (
          <div className="ml-auto flex flex-none gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Popover
              align="right"
              width={320}
              trigger={
                <Button variant="outline">
                  <X {...ICON_SM} />
                  ไม่ส่ง
                </Button>
              }
            >
              {(close) => (
                <div className="flex flex-col gap-3 p-3">
                  <label className="flex flex-col gap-1 text-[13px] text-ink-2">
                    เหตุผล (ไม่บังคับ)
                    <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น ยังไม่มี dst_port จะเติมแล้วส่งเอง" />
                  </label>
                  <p className="text-xs leading-[18px] text-ink-3">เคสยังต้องส่งเองจากหน้าเคส และ MTTD นับต่อ</p>
                  <Button variant="outline" size="sm" onClick={() => reject(close)}>
                    ไม่ส่งเมลนี้
                  </Button>
                </div>
              )}
            </Popover>
            <Button onClick={send}>
              <Send {...ICON_SM} />
              ส่ง
            </Button>
          </div>
        )}
      </div>
      <p className="flex flex-wrap gap-x-3 text-xs leading-5 text-ink-3">
        <span>
          ระบบเตรียมเมื่อ <span className="font-mono">{fmtTime(current.at)}</span> รอมา {fmtAge(now - current.at)}
        </span>
        <a href={`#/case/${inc.id}`} className="text-brand hover:underline">
          เปิดเคส <span className="font-mono">{inc.id}</span>
        </a>
      </p>
      <MailPreview key={current.id} attempt={current} />
    </section>
  );
}

/* ---------- The log: what went out, or was let go, by day ---------- */

function SentLog({ list, now, onOpen }: { list: SendAttempt[]; now: number; onOpen: (id: string) => void }) {
  const { customerOf } = useStore();
  const [text, setText] = useMemory('deliveries:text', '');
  const [picked, setPicked] = useMemory<string[]>('deliveries:customers', []);
  const present = unique(list.map((s) => s.customerId)).map(customerOf);
  const chosen = picked.filter((id) => present.some((c) => c.id === id));
  const q = text.trim().toLowerCase();
  const rows = list
    .filter((s) => !chosen.length || chosen.includes(s.customerId))
    .filter(
      (s) =>
        !q ||
        [s.id, s.incidentId, s.subject, customerOf(s.customerId).name, s.by, s.review?.by ?? '', ...s.recipients.flatMap((r) => [r.name, ...r.emails])].some((v) =>
          v.toLowerCase().includes(q),
        ),
    )
    .sort((a, b) => b.at - a.at);
  const filtered = !!q || chosen.length > 0;
  const clear = () => {
    setText('');
    setPicked([]);
  };

  return (
    <section aria-labelledby="dc-log" className="flex min-h-0 flex-col">
      <header className="flex flex-none flex-col gap-2 border-b px-4 py-3">
        <h2 id="dc-log" className="text-base leading-6 font-medium">
          ส่งแล้วและที่ตัดสินแล้ว <span className="font-mono text-sm font-normal text-ink-3">{rows.length}</span>
        </h2>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="dc-q">
            ค้นหาเมลที่ส่งแล้ว
          </label>
          <InputGroup className="h-8 min-w-0 flex-1 pointer-coarse:min-h-11">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput id="dc-q" placeholder="ค้นหาเคส หัวเรื่อง อีเมล ผู้ส่ง" value={text} onChange={(e) => setText(e.target.value)} />
          </InputGroup>
          {present.length > 1 && (
            <MultiMenu
              label="ลูกค้า"
              named
              align="right"
              menuClassName="w-72"
              title={`ลูกค้าที่ดู: ${chosen.length ? present.filter((c) => chosen.includes(c.id)).map((c) => c.name).join(', ') : 'ทุกราย'}`}
              head={
                <DropdownMenuLabel inset className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                  <span className="flex-1">ดูเฉพาะลูกค้า</span>
                  <span className="flex-none">เมล</span>
                </DropdownMenuLabel>
              }
              selected={chosen}
              onChange={setPicked}
              options={present.map((c) => ({ value: c.id, label: c.name, meta: list.filter((s) => s.customerId === c.id).length }))}
            />
          )}
        </div>
      </header>
      <ul className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)] max-md:overflow-visible" aria-label="เมลที่ส่งแล้ว เรียงตามวัน">
        {rows.map((s, i) => {
          const day = dayLabel(s.at, now);
          const customer = customerOf(s.customerId);
          const o = outcome(s);
          return (
            <Fragment key={s.id}>
              {day !== (rows[i - 1] && dayLabel(rows[i - 1].at, now)) && (
                <li className="sticky top-0 z-[var(--z-sticky)] flex items-baseline gap-2 border-b bg-card px-4 pt-3 pb-1.5 text-xs font-medium text-ink-2">
                  {day}
                  <span className="font-mono font-normal text-ink-3">{rows.filter((r) => dayLabel(r.at, now) === day).length}</span>
                </li>
              )}
              <li className="relative flex flex-col gap-0.5 border-b px-4 py-2.5 transition-colors hover:bg-surface-2 has-[button:focus-visible]:outline-2 has-[button:focus-visible]:-outline-offset-2 has-[button:focus-visible]:outline-brand">
                <div className="flex min-w-0 items-baseline gap-2 text-[13px] leading-5">
                  <span className="flex-none font-mono text-ink-2">{fmtTime(s.at)}</span>
                  <a href={`#/case/${s.incidentId}`} className="relative z-[1] flex-none font-mono text-brand hover:underline">
                    {s.incidentId}
                  </a>
                  <span className="min-w-0 truncate font-medium text-ink-2" title={customer.name}>
                    {customer.name}
                  </span>
                  <span className="ml-auto flex flex-none items-baseline gap-2 pl-2 text-xs text-ink-3">
                    {o.label && <Pill tone="gray">{o.label}</Pill>}
                    <span className="max-[1180px]:md:hidden">{o.who}</span>
                  </span>
                </div>
                <button type="button" onClick={() => onOpen(s.id)} className="block w-full truncate text-left text-[13px] leading-5 outline-none after:absolute after:inset-0">
                  {s.subject}
                </button>
                <p className="truncate text-xs leading-[18px] text-ink-3">
                  <span className="hidden max-[1180px]:md:inline">{o.who} · </span>
                  {recipientText(s)}
                  {s.state === 'rejected' && s.review?.note && ` · เหตุผล: ${s.review.note}`}
                </p>
              </li>
            </Fragment>
          );
        })}
        {rows.length === 0 && (
          <li>
            <EmptyState title={filtered ? 'ไม่พบเมลที่ตรงกับที่ค้นหา' : 'ยังไม่มีเมลที่ส่งออกไป'}>
              {filtered && (
                <Button variant="link" size="inline" onClick={clear}>
                  ล้างตัวกรอง
                </Button>
              )}
            </EmptyState>
          </li>
        )}
      </ul>
    </section>
  );
}

/* ---------- One mail, as the customer got it, with everything the log knows about it ---------- */

function MailSheet({ attempt: s, onClose, onOpen }: { attempt: SendAttempt; onClose: () => void; onOpen: (id: string) => void }) {
  const { incidents, customerOf, smtps, templates } = useStore();
  const inc = incidents.find((i) => i.id === s.incidentId);
  const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? id;
  const customer = customerOf(s.customerId);
  const smtp = smtps.find((x) => x.id === s.smtpId);
  const rows: [string, ReactNode][] = [
    [
      'เคส',
      <>
        <a href={`#/case/${s.incidentId}`} className="font-mono text-brand hover:underline">
          {s.incidentId}
        </a>
        {inc && <span className="text-ink-2"> · {inc.title}</span>}
      </>,
    ],
    ['ลูกค้า', customer.name],
    ['ส่งโดย', s.channel === 'auto' ? 'ระบบ' : s.by],
    ['ผู้ส่งเมล', smtp ? `${smtp.name} · ${SMTP_KIND_LABEL[smtp.kind]}` : s.smtpId],
    ['Template เมล', templateName(s.emailTemplateId)],
    ['Template รายงาน', templateName(s.reportTemplateId)],
    [
      'ไฟล์',
      s.file ? (
        <span>
          <span className="font-mono">{s.file}</span> <span className="text-ink-3">{s.encrypted ? 'PDF เข้ารหัส' : 'PDF'}</span>
        </span>
      ) : (
        <span className="text-ink-3">ไม่มีไฟล์แนบ</span>
      ),
    ],
  ];
  if (s.review) {
    const role = s.state === 'rejected' ? 'ไม่ส่งโดย' : s.cause === 'timeout' ? 'ยืนยันว่าได้รับโดย' : 'ตรวจโดย';
    rows.push([role, <>{s.review.by} <span className="font-mono text-ink-3">{fmtDateTime(s.review.at)}</span></>]);
    if (s.review.note) rows.push(['เหตุผล', s.review.note]);
  }
  if (s.detail) rows.push(['เซิร์ฟเวอร์ตอบ', <span className="font-mono text-xs break-words">{s.detail}</span>]);
  const link = (id: string) => (
    <Button variant="link" size="inline" className="font-mono" onClick={() => onOpen(id)}>
      {id}
    </Button>
  );
  if (s.retryOf) rows.push(['ส่งแทนครั้งก่อน', link(s.retryOf)]);
  if (s.supersededBy) rows.push(['ส่งใหม่เป็น', link(s.supersededBy)]);

  return (
    <Sheet title={`เมล ${s.id}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-[13px]">
        <Pill tone={STATE_TONE[s.state]}>{SEND_STATE_LABEL[s.state]}</Pill>
        <span className="font-mono text-ink-2">{fmtDateTime(s.at)}</span>
        <span className="text-ink-3">{s.channel === 'auto' ? 'ระบบเตรียมตาม Auto Incident Policy' : 'ส่งจากเคส'}</span>
      </div>
      <dl className="grid grid-cols-[136px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-5">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-ink-3">{k}</dt>
            <dd className="min-w-0">{v}</dd>
          </Fragment>
        ))}
      </dl>
      <MailPreview attempt={s} />
    </Sheet>
  );
}
