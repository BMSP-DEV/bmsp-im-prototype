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
        กลับไปคิว
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            {busy ? <Pill tone="blue">กำลังรัน</Pill> : <Pill tone={HEALTH_TONE[s.health]}>{CHANNEL_HEALTH_LABEL[s.health]}</Pill>}
            <span>{CHANNEL_SOURCE_LABEL[ch.source]}</span>
            <span>
              รอบละ <span className="font-mono">{ch.everyMin}</span> นาที
            </span>
          </div>
          <h2 className="mt-1.5 text-[22px] leading-8 text-pretty">{ch.name}</h2>
          <p className="mt-0.5 text-[13px] leading-5 font-medium">{customer.name}</p>
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2 max-md:w-full">
          <label className="mr-1 inline-flex items-center gap-2 text-[13px] text-ink-2 pointer-coarse:min-h-11">
            <Switch checked={ch.enabled} disabled={!toggle} onCheckedChange={toggle} />
            {ch.enabled ? 'เปิดอยู่' : 'ปิดอยู่'}
          </label>
          {ch.enabled && run && (
            <Button variant={primary === 'run' ? 'default' : 'outline'} disabled={busy} onClick={run} className="max-md:flex-1">
              <Play {...ICON_SM} />
              {busy ? 'กำลังรัน…' : 'รันตอนนี้'}
            </Button>
          )}
          {renewKey && !keyOpen && (
            <Button variant={primary === 'key' ? 'default' : 'outline'} onClick={openKey} className="max-md:flex-1">
              <KeyRound {...ICON_SM} />
              ใส่ key ใหม่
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
                คำตอบของเซิร์ฟเวอร์ รอบล่าสุด <span className="font-mono">{fmtTime(ch.lastRunAt)}</span>
              </p>
              <pre className="font-mono text-xs leading-5 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{ch.error.text}</pre>
            </div>
          )}
          {result && <Result {...result} />}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[620px]:grid-cols-4">
            {ch.error && (
              <Fact label="ผิดพลาดตั้งแต่" mono>
                {fmtDateTime(ch.error.since)}
              </Fact>
            )}
            <Fact label="ทำงานล่าสุด" mono>
              {fmtDateTime(ch.lastRunAt)}
            </Fact>
            <Fact label="สำเร็จล่าสุด" mono>
              {fmtDateTime(ch.lastOkAt)}
            </Fact>
            <Fact label="อ่าน event ถึง" mono>
              {fmtDateTime(ch.cursorAt)}
            </Fact>
            {ch.enabled && (
              <Fact label="ยังไม่ได้อ่าน">
                {s.behind ? (
                  <span className="text-warn">{fmtAge(s.behind)}</span>
                ) : (
                  <span className="text-ink-2">ไม่มี อ่านทันรอบ</span>
                )}
              </Fact>
            )}
          </dl>
        </section>

        <Section title="24 ชม. ล่าสุด" aside="event แต่ละตัวไปจบที่แถวเดียว">
          <HourGrid ch={ch} now={now} />
          <p className={cn(NOTE, 'mt-3')}>
            ไม่มีกฎคือยังไม่ได้ตั้งกฎให้ Policy นั้นที่ {customer.name} จึงไม่เปิดเคส ตอนนี้รอคัดกรองใน{' '}
            <a className={LINK} href="#/violations" onClick={(e) => showPendingViolations(e, ch.customerId)}>
              Violations <span className="font-mono">{pendingGroups}</span> กลุ่ม
            </a> · ตั้งกฎได้ที่{' '}
            <a className={LINK} href="#/policy">
              Auto Incident Policy
            </a>{' '}
            · เมลของเคสที่เปิดแล้วดูที่{' '}
            <a className={LINK} href="#/deliveries">
              ประวัติการส่ง
            </a>
          </p>
        </Section>

        <Section title="alert ที่ค้างจากช่องทางนี้" aside={items.length > open.length ? `จัดการแล้ว ${items.length - open.length}` : undefined} flush={open.length > 0}>
          {open.length ? (
            <ul>
              {open.map((x) => (
                <ItemLine key={x.id} item={x} now={now} onOpen={() => act.openItem(x.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-[13px] leading-5 text-ink-2">ไม่มี alert ค้าง</p>
          )}
        </Section>

        <Section title={ch.source === 'securonix_pull' ? 'Key ที่ใช้อ่าน Securonix' : 'Key ที่ Cyware ใช้ส่งเข้า IM2'}>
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
        <AlertTitle>ปิดอยู่ ไม่รับ event และไม่เปิดเคส</AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>ทำงานครั้งสุดท้าย {agoText(fmtAge(now - ch.lastRunAt))} · เปิดแล้วจะเริ่มอ่านจากเวลาที่เปิด ช่วงที่ปิดอยู่จะไม่ถูกอ่านย้อน</p>
        </AlertDescription>
      </Alert>
    );
  if (ch.error)
    return (
      <Alert className="border-transparent bg-bad-wash text-foreground [&>svg]:text-bad">
        <AlertTriangle />
        <AlertTitle>รับ event ไม่ได้มา {fmtAge(now - ch.error.since)}</AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>
            ระบบลองทุก {ch.everyMin} นาทีและล้มทุกรอบ ยังไม่ได้อ่านตั้งแต่ <span className="font-mono">{fmtTime(ch.cursorAt)}</span> แต่ไม่มีอะไรหาย รอบแรกที่สำเร็จจะอ่านย้อนให้
          </p>
          <p className="font-medium text-foreground">
            {keyProblem(ch) ? `key หมดอายุหรือใช้ไม่ได้${canKey ? ' ขอ key ใหม่แล้วใส่ที่นี่' : ' ต้องใส่ key ใหม่'}` : `รอให้เซิร์ฟเวอร์กลับมา${canRun ? ' แล้วรันตอนนี้' : ''}`}
          </p>
        </AlertDescription>
      </Alert>
    );
  if (s.health === 'late')
    return (
      <Alert variant="warning">
        <AlertTriangle />
        <AlertTitle>
          ไม่ได้ทำงานมา {fmtAge(now - ch.lastRunAt)} ควรทำทุก {ch.everyMin} นาที
        </AlertTitle>
        <AlertDescription>
          <p>
            รอบล่าสุดไม่มีข้อความผิดพลาด จึงยังไม่รู้สาเหตุ ·{canRun && ' รันตอนนี้เพื่ออ่านย้อนช่วงที่ค้าง'} ถ้ายังไม่ทำงานตามรอบ
            {ch.source === 'cyware_webhook' ? ' ตรวจ playbook ใน Cyware' : ' ตรวจงานดึงข้อมูลของ IM2'}
          </p>
        </AlertDescription>
      </Alert>
    );
  if (s.behind)
    return (
      <Alert variant="info">
        <RotateCw />
        <AlertTitle>ใช้ได้แล้ว ยังไม่ได้อ่าน {fmtAge(s.behind)}</AlertTitle>
        <AlertDescription>
          <p>
            รอบถัดไปเวลา <span className="font-mono">{fmtTime(ch.lastRunAt + ch.everyMin * 60_000)}</span> จะอ่านย้อนให้เอง{canRun && ' หรือรันตอนนี้'}
          </p>
        </AlertDescription>
      </Alert>
    );
  return (
    <p className="text-sm leading-[22px]">
      ทำงานตามรอบ ล่าสุด <span className="font-mono">{fmtTime(ch.lastRunAt)}</span> อ่าน event ถึง <span className="font-mono">{fmtTime(ch.cursorAt)}</span>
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
          ตั้งไว้เมื่อ <span className="font-mono">{fmtDateTime(ch.secretSetAt)}</span> โดย {ch.secretSetBy}
        </span>
        {exp !== null && (
          <span className={cn('block', expired ? 'text-bad' : soon ? 'text-warn' : 'text-muted-foreground')}>
            {expired ? 'หมดอายุแล้วเมื่อ' : 'หมดอายุ'} <span className="font-mono">{fmtDateTime(exp)}</span> ({expired ? agoText(fmtAge(now - exp)) : `อีก ${fmtAge(exp - now)}`})
          </span>
        )}
      </div>
      {onChange && (
        <Button variant="outline" size="sm" onClick={onChange}>
          <KeyRound {...ICON_SM} className="text-muted-foreground" />
          เปลี่ยน…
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
        Key ใหม่
      </label>
      <Input id="flowb-key" className="font-mono" type="password" autoComplete="new-password" value={value} aria-invalid={tried && empty} aria-describedby={`${id}-hint`} onChange={(e) => setValue(e.target.value)} />
      <p id={`${id}-hint`} className={cn(NOTE, tried && empty && 'text-bad')}>
        {tried && empty ? 'ใส่ key ก่อนบันทึก' : `บันทึกแล้วจะไม่แสดงอีก${fixes ? ' · error จาก key เดิมจะหายไป แล้วรันตอนนี้เพื่ออ่านย้อนช่วงที่ค้าง' : ''}`}
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          บันทึก key
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  );
}

