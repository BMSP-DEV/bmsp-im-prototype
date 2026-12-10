import { useId, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, FolderPlus, RotateCw, Undo2 } from 'lucide-react';
import { CHANNEL_HEALTH_LABEL, FLOW_CAUSE_FIX, FLOW_CAUSE_LABEL, flowOpen, retriable } from '../../flows';
import { fmtAge, fmtDateTime, showSourceGroup } from '../../lib';
import { useStore } from '../../store';
import { ICON, ICON_SM, Pill, Popover } from '../../ui';
import type { FlowItem } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { agoText, HEALTH_TONE, stateOf } from './model';
import { Fact, LINK, NOTE, Result, Section, Sev, type Outcome } from './parts';

/* retry, openCase and dismiss come together with flow edit, or not at all. */
export interface ItemActions {
  retry?: () => void;
  openCase?: () => void;
  dismiss?: (note: string) => void;
  showChannel: () => void;
}

export function ItemDetail({ item, now, busy, result, act, onBack }: { item: FlowItem; now: number; busy: boolean; result?: Outcome; act: ItemActions; onBack: () => void }) {
  const { customerOf, channels, unmappedGroups, can } = useStore();
  const { retry, openCase, dismiss } = act;
  const customer = customerOf(item.customerId);
  const ch = channels.find((c) => c.id === item.channelId);
  const s = ch ? stateOf(ch, now) : null;
  const open = flowOpen(item);
  const canRetry = retriable(item.cause);
  /* A retry goes through the same channel, so while it fails the retry fails too. */
  const blocked = canRetry && !!ch?.error;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex" onClick={onBack}>
        <ArrowLeft {...ICON} />
        กลับไปคิว
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Sev severity={item.severity} />
            {busy ? (
              <Pill tone="blue">กำลังลองใหม่</Pill>
            ) : open ? (
              <Pill tone="amber">รอจัดการ</Pill>
            ) : (
              <Pill tone={item.outcome?.caseId ? 'blue' : 'gray'}>{item.outcome?.caseId ? 'เปิดเคสแล้ว' : 'ปล่อยไปแล้ว'}</Pill>
            )}
            <span>{FLOW_CAUSE_LABEL[item.cause]}</span>
            <span>
              ลองแล้ว <span className="font-mono">{item.attempts}</span> ครั้ง
            </span>
          </div>
          <h2 className="mt-1.5 text-[22px] leading-8 text-pretty">{item.policy}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            <span className="font-medium text-foreground">{customer.name}</span> · <span className="font-mono">{item.resourceGroup}</span>
          </p>
        </div>
        {open
          ? retry &&
            openCase &&
            dismiss && (
              <div className="flex flex-none flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
                {blocked && (
                  <Button onClick={act.showChannel}>
                    ไปแก้ที่ช่องทาง
                    <ArrowRight {...ICON_SM} />
                  </Button>
                )}
                {canRetry && (
                  <Button variant={blocked ? 'outline' : 'default'} disabled={busy} onClick={retry}>
                    <RotateCw {...ICON_SM} />
                    {busy ? 'กำลังลองใหม่…' : 'ลองใหม่'}
                  </Button>
                )}
                <Button variant={canRetry ? 'outline' : 'default'} disabled={busy} onClick={openCase}>
                  <FolderPlus {...ICON_SM} />
                  เปิดเคส
                </Button>
                <DismissButton disabled={busy} onDismiss={dismiss} />
              </div>
            )
          : item.outcome?.caseId && (
              <div className="flex flex-none flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
                <Button asChild>
                  <a href={`#/case/${item.outcome.caseId}`}>
                    ไปที่เคส <span className="font-mono">{item.outcome.caseId}</span>
                    <ArrowRight {...ICON_SM} />
                  </a>
                </Button>
              </div>
            )}
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        {open ? (
          <section className="flex flex-col gap-3 border-b p-4">
            {blocked && ch ? (
              <Alert className="border-transparent bg-bad-wash text-foreground [&>svg]:text-bad">
                <AlertTriangle />
                <AlertTitle>{retry ? 'ลองใหม่ตอนนี้จะไม่สำเร็จ ช่องทางของลูกค้ารายนี้ผิดพลาดอยู่' : 'ช่องทางของลูกค้ารายนี้ผิดพลาดอยู่'}</AlertTitle>
                <AlertDescription className="text-ink-2">
                  <p>
                    {ch.name} รับ event ไม่ได้มา {fmtAge(now - (ch.error?.since ?? now))}
                    {retry && ' แก้ช่องทางก่อน แล้วจึงลองใหม่'} ·{' '}
                    <button type="button" className={LINK} onClick={act.showChannel}>
                      ไปที่ช่องทาง
                    </button>
                  </p>
                </AlertDescription>
              </Alert>
            ) : null}
            <div>
              <p className="text-sm leading-[22px] font-medium">{FLOW_CAUSE_LABEL[item.cause]}</p>
              {retry && <p className="text-sm leading-[22px] text-ink-2">{FLOW_CAUSE_FIX[item.cause]}</p>}
              {item.cause === 'unmapped' && unmappedGroups.some((g) => g.resourceGroup === item.resourceGroup) && (
                <p className="text-sm leading-[22px] text-ink-2">
                  alert ถัดไปของ group นี้จะค้างแบบเดียวกันจนกว่าจะผูก ·{' '}
                  <a className={LINK} href="#/sources" onClick={(e) => showSourceGroup(e, item.resourceGroup)}>
                    {can('sources', 'edit') ? 'ผูกที่ Log Source' : 'ดูที่ Log Source'}
                  </a>
                </p>
              )}
            </div>
            {result && <Result {...result} />}
          </section>
        ) : (
          item.outcome && (
            <Section title={item.outcome.caseId ? 'เปิดเคสแล้ว' : 'ปล่อยไปแล้ว'}>
              <p className="text-[13px] leading-5 text-ink-2">
                โดย <span className="text-foreground">{item.outcome.by}</span> · <span className="font-mono">{fmtDateTime(item.outcome.at)}</span> ({agoText(fmtAge(now - item.outcome.at))})
              </p>
              {item.outcome.caseId && (
                <p className="mt-1 text-sm leading-[22px]">
                  เคส{' '}
                  <a className={cn(LINK, 'font-mono')} href={`#/case/${item.outcome.caseId}`}>
                    {item.outcome.caseId}
                  </a>
                </p>
              )}
              <p className="mt-1 text-sm leading-[22px]">{item.outcome.note || <span className="text-muted-foreground">ไม่มีบันทึก</span>}</p>
            </Section>
          )
        )}

        <Section title="สิ่งที่ระบบบอก">
          <pre className="font-mono text-xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.detail}</pre>
        </Section>

        <Section title="ข้อมูล alert">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[620px]:grid-cols-3">
            <Fact label="ลูกค้า">{customer.name}</Fact>
            <Fact label="Resource group" mono>
              {item.resourceGroup}
            </Fact>
            <Fact label="ระดับ">
              <Sev severity={item.severity} />
            </Fact>
            <Fact label="เวลา event" mono>
              {fmtDateTime(item.at)}
            </Fact>
            <Fact label="ลองแล้ว">
              <span className="font-mono">{item.attempts}</span> ครั้ง
            </Fact>
            <Fact label="Event ID" mono wide>
              {item.siemRef}
            </Fact>
          </dl>
        </Section>

        {ch && s && (
          <Section title="ช่องทางที่ส่ง alert นี้มา">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5">
              <Pill tone={HEALTH_TONE[s.health]}>{CHANNEL_HEALTH_LABEL[s.health]}</Pill>
              <button type="button" className={cn(LINK, 'text-left')} onClick={act.showChannel}>
                {ch.name}
              </button>
            </div>
            <p className={cn(NOTE, 'mt-1')}>
              {ch.error
                ? `ผิดพลาดตั้งแต่ ${fmtDateTime(ch.error.since)}`
                : !ch.enabled
                  ? 'ปิดอยู่ ไม่รับ event'
                  : s.health === 'late'
                    ? `ไม่ได้ทำงานมา ${fmtAge(now - ch.lastRunAt)}`
                    : `ทำงานล่าสุด ${agoText(fmtAge(now - ch.lastRunAt))}`}
              {canRetry && retry && !ch.error && open && ' · ลองใหม่ได้'}
            </p>
          </Section>
        )}
      </div>
    </div>
  );
}

/* Letting an alert go needs a reason: it is the only trace that the case was never needed. */
function DismissButton({ disabled, onDismiss }: { disabled: boolean; onDismiss: (note: string) => void }) {
  return (
    <Popover
      align="right"
      width={340}
      trigger={
        <Button variant="outline" disabled={disabled}>
          <Undo2 {...ICON_SM} />
          ปล่อยไป…
        </Button>
      }
    >
      {(close) => (
        <DismissForm
          onCancel={close}
          onSubmit={(note) => {
            close();
            onDismiss(note);
          }}
        />
      )}
    </Popover>
  );
}

function DismissForm({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  const id = useId();
  const ok = note.trim().length > 0;
  return (
    <form
      className="flex flex-col gap-2 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSubmit(note.trim());
      }}
    >
      <label htmlFor={id} className="text-[13px] leading-5 font-medium text-ink-2">
        เหตุผลที่ไม่ต้องเปิดเคส
      </label>
      <Textarea
        id={id}
        autoFocus
        rows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ok) onSubmit(note.trim());
        }}
      />
      <p className={NOTE}>เก็บไว้ในแท็บจัดการแล้ว เลิกทำได้จากแถบแจ้งผลด้านล่าง</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" size="sm" disabled={!ok}>
          ปล่อยไป
        </Button>
      </div>
    </form>
  );
}
