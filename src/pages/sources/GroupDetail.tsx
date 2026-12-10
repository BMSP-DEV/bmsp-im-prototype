import { useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Link2, Undo2 } from 'lucide-react';
import { flowOpen } from '../../flows';
import { fmtAge, fmtDateTime } from '../../lib';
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
        กลับไปรายการ
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_300px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Pill tone="amber">ยังไม่ได้ผูก</Pill>
            <span>Resource group ที่ Securonix ส่งมา</span>
          </div>
          <h2 className="mt-1.5 font-mono text-[22px] leading-8 break-all">{g.resourceGroup}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            Tenant <span className="font-mono">{g.tenant}</span> · {suggested ? <span className="font-medium text-foreground">{suggested}</span> : 'tenant ใช้ร่วม ไม่มีลูกค้า'}
          </p>
        </div>
        {onBind && onDismiss && (
          <div className="flex flex-none flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
            <Button variant={suggested ? 'default' : 'outline'} className="pointer-coarse:min-h-11" onClick={onBind}>
              <Link2 {...ICON_SM} />
              ผูกกับลูกค้า…
            </Button>
            <DismissButton primary={!suggested} onDismiss={onDismiss} />
          </div>
        )}
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <section className="flex flex-col gap-3 border-b p-4">
          <Alert variant="warning">
            <AlertTriangle />
            <AlertTitle>Securonix ส่ง group นี้มา {fmtAge(now - g.firstSeenAt)} แต่ไม่มี source ในรายการที่อยู่ใน group นี้</AlertTitle>
            <AlertDescription>
              <p>
                alert จาก group นี้จึงผูกกับลูกค้าไม่ได้ และไม่เปิดเคส
                {alerts.length > 0 && (
                  <>
                    {' '}
                    ตอนนี้รออยู่ที่{' '}
                    <a className={LINK} href="#/flow">
                      Flow Status <span className="font-mono">{alerts.length}</span> alert
                    </a>
                  </>
                )}
              </p>
              {onBind && (
                <p className="font-medium text-foreground">
                  {suggested ? `ถ้าเป็นของ ${suggested} ผูกโดยเพิ่ม host ที่ Securonix เห็น ถ้าไม่ใช่ของลูกค้ารายใด ปล่อยไปพร้อมเหตุผล` : 'มาจาก tenant ที่ใช้ร่วม ถ้าไม่ใช่ของลูกค้ารายใด ปล่อยไปพร้อมเหตุผล ถ้าใช่ ผูกและเลือกลูกค้าเอง'}
                </p>
              )}
            </AlertDescription>
          </Alert>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-4">
            <Fact label="Tenant" mono>
              {g.tenant}
            </Fact>
            <Fact label="ลูกค้าของ tenant">{suggested ?? <span className="text-muted-foreground">ไม่มี ใช้ร่วม</span>}</Fact>
            <Fact label="เห็นครั้งแรก" mono>
              {fmtDateTime(g.firstSeenAt)}
            </Fact>
            <Fact label="event ใน 24 ชม.">
              <span className="font-mono">{num(g.events24h)}</span>
            </Fact>
          </dl>
        </section>

        <Section title="Host ที่ Securonix เห็นใน group นี้" aside={`${g.hosts.length} host${onBind ? ' · ผูกแล้วจะเพิ่มเป็น source ของลูกค้า' : ''}`}>
          <ul className="flex flex-col gap-1">
            {g.hosts.map((h) => (
              <li key={h} className="font-mono text-[13px] leading-5">
                {h}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="alert ที่รออยู่ที่ Flow Status" aside={alerts.length ? 'Resource group ที่ยังไม่ได้ผูก' : undefined} flush={alerts.length > 0}>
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
            <p className="text-[13px] leading-5 text-ink-2">ไม่มี alert ค้างจาก group นี้</p>
          )}
          {alerts.length > 0 && onBind && <p className={cn(NOTE, 'border-t px-4 py-2')}>ผูกแล้ว alert ที่ค้างยังอยู่ที่ Flow Status ให้เปิดเคสหรือปล่อยไปที่นั่น alert ใหม่จะผูกกับลูกค้าเอง</p>}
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
        กลับไปรายการ
      </Button>
      <header className="flex-none border-b px-4 py-3">
        <Pill tone="gray">ไม่ใช่ของลูกค้า</Pill>
        <h2 className="mt-1.5 font-mono text-[22px] leading-8 break-all">{g.resourceGroup}</h2>
        <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
          Tenant <span className="font-mono">{g.tenant}</span>
        </p>
      </header>
      <Section title="ปล่อยไปแล้ว">
        <p className="text-[13px] leading-5 text-ink-2">
          โดย <span className="text-foreground">{g.by}</span> · <span className="font-mono">{fmtDateTime(g.at)}</span> ({agoText(fmtAge(Date.now() - g.at))})
        </p>
        <p className="mt-1 text-sm leading-[22px]">{g.note}</p>
        <p className={cn(NOTE, 'mt-2')}>
          host ที่เห็น: <span className="font-mono">{g.hosts.join(', ')}</span>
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
          ไม่ใช่ของลูกค้า…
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
            เหตุผลที่ไม่ใช่ของลูกค้ารายใด
          </label>
          <Textarea id="src-dismiss" autoFocus rows={3} value={note} placeholder="เช่น syslog ทดสอบของทีม SOC" onChange={(e) => setNote(e.target.value)} />
          <p className={NOTE}>ไม่ต้องผูก ออกจากต้องจัดการ เลิกทำได้จากแถบแจ้งผลด้านล่าง</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              ยกเลิก
            </Button>
            <Button type="submit" size="sm" disabled={!ok}>
              ปล่อยไป
            </Button>
          </div>
        </form>
      )}
    </Popover>
  );
}
