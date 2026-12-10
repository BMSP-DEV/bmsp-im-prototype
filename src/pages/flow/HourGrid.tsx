import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { hourTotal } from '../../flows';
import { fmtTime, showPendingViolations } from '../../lib';
import type { IngestChannel, IngestHour } from '../../types';
import { cn } from '@/components/lib/utils';
import { HOUR, MIN, num } from './model';

type Outcome = Exclude<keyof IngestHour, 'at' | 'received'>;

/* Where every event of an hour went. Each lands in exactly one row, so the rows add up to what arrived. */
const OUTCOMES: { key: Outcome; label: string; hint: string }[] = [
  { key: 'dropped', label: 'นอกช่องทาง', hint: 'ไม่ใช่ของช่องทางนี้ เช่น resource group ที่ไม่มีเจ้าของ' },
  { key: 'suppressed', label: 'Ignore หรือซ้ำ', hint: 'ตรงกับกฎไม่เปิดเคส หรือซ้ำกับ event ที่นับแล้ว' },
  { key: 'unruled', label: 'ไม่มีกฎ', hint: 'Policy นี้ยังไม่มีกฎสำหรับลูกค้ารายนี้ ไม่เปิดเคส รอคนตัดสินใน Violations' },
  { key: 'ticketed', label: 'เปิดเคสใหม่', hint: 'เปิดเป็นเคสใหม่' },
  { key: 'merged', label: 'รวมเข้าเคสเดิม', hint: 'Policy และ entity เดียวกับเคสที่เปิดอยู่ จึงรวมเข้าเคสนั้น' },
  { key: 'failed', label: 'ล้มเหลว', hint: 'ระบบทำต่อเองไม่ได้ อยู่ในคิวต้องจัดการ' },
];

/* 24 hourly columns per outcome, each row shaded against its own busiest hour, so a quiet row still shows its shape.
   Hours the channel has not read are hatched and read as "not read", never as zero. */
export function HourGrid({ ch, now }: { ch: IngestChannel; now: number }) {
  const [cursor, setCursor] = useState<number | null>(null);
  const hours = ch.hours;
  const unreadFrom = !ch.enabled || now - ch.cursorAt > ch.everyMin * 2 * MIN ? ch.cursorAt : null;
  const partUnread = (h: IngestHour) => unreadFrom !== null && h.at + HOUR > unreadFrom;
  const allUnread = (h: IngestHour) => unreadFrom !== null && h.at >= unreadFrom;
  const at = cursor === null ? null : hours[cursor];
  const total = (k: Outcome | 'received') => hours.reduce((sum, h) => sum + (k === 'received' ? hourTotal(h) : h[k]), 0);
  const value = (k: Outcome | 'received') => (at === null ? total(k) : allUnread(at) ? null : k === 'received' ? hourTotal(at) : at[k]);
  const last = hours.length - 1;

  const head = at === null ? '24 ชม.' : `${fmtTime(at.at)}–${cursor === last ? 'ตอนนี้' : fmtTime(at.at + HOUR)}`;
  const readout =
    at === null
      ? !ch.enabled
        ? 'ปิดอยู่ ไม่ได้อ่าน event ในช่วงนี้'
        : unreadFrom !== null
          ? `อ่าน event ถึง ${fmtTime(unreadFrom)} ช่วงลายขีดยังไม่ได้อ่าน รอบถัดไปที่สำเร็จจะอ่านย้อนให้`
          : 'ชี้ แตะ หรือกดลูกศรเพื่อดูทีละชั่วโมง'
      : allUnread(at)
        ? 'ชั่วโมงนี้ยังไม่ได้อ่าน จึงยังไม่รู้จำนวน'
        : partUnread(at)
          ? `อ่านถึง ${fmtTime(unreadFrom as number)} เท่านั้น ส่วนที่เหลือยังไม่ได้อ่าน`
          : cursor === last
            ? 'ชั่วโมงที่กำลังเดินอยู่'
            : `รับ ${num(hourTotal(at))} event`;

  const onKey = (e: KeyboardEvent) => {
    const from = cursor ?? last;
    const steps: Record<string, number> = { ArrowLeft: Math.max(0, from - 1), ArrowRight: Math.min(last, from + 1), Home: 0, End: last };
    if (!(e.key in steps)) return;
    e.preventDefault();
    setCursor(steps[e.key]);
  };

  const marks = hours.map((h, i) => ({ i, h })).filter(({ h, i }) => new Date(h.at).getHours() % 6 === 0 && i > 0 && i < last - 1);
  const summary = `24 ชม. รับ ${num(total('received'))} event: ${OUTCOMES.map((o) => `${o.label} ${num(total(o.key))}`).join(', ')}`;

  return (
    <div className="flex flex-col gap-2">
      <p className="min-h-5 text-[13px] leading-5 text-ink-2" aria-live="polite">
        {readout}
      </p>
      <div
        role="group"
        tabIndex={0}
        aria-label={`${summary} ใช้ปุ่มลูกศรเพื่ออ่านทีละชั่วโมง`}
        onKeyDown={onKey}
        onBlur={() => setCursor(null)}
        onMouseLeave={() => setCursor(null)}
        className="-mx-1 grid grid-cols-[minmax(6.5rem,8.5rem)_3.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-md p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:grid-cols-[6rem_3.25rem_minmax(0,1fr)] max-md:gap-x-2"
      >
        <span />
        <span className="text-right font-mono text-xs leading-4 text-muted-foreground">{head}</span>
        <span />
        <Line label={<span className="font-medium text-foreground">รับเข้า</span>} value={value('received')} strong>
          {hours.map((h, i) => (
            <Cell key={h.at} v={hourTotal(h)} max={Math.max(1, ...hours.map(hourTotal))} unread={partUnread(h)} on={cursor === i} onPoint={() => setCursor(i)} />
          ))}
        </Line>
        <i className="col-span-3 my-0.5 h-px bg-line" />
        {OUTCOMES.map((o) => {
          const max = Math.max(1, ...hours.map((h) => h[o.key]));
          return (
            <Line
              key={o.key}
              label={
                o.key === 'unruled' ? (
                  <a href="#/violations" className="text-brand underline-offset-4 hover:underline" title={`${o.hint} · ไปที่ Violations`} onClick={(e) => showPendingViolations(e, ch.customerId)}>
                    {o.label}
                  </a>
                ) : (
                  <span title={o.hint}>{o.label}</span>
                )
              }
              value={value(o.key)}
              bad={o.key === 'failed'}
            >
              {hours.map((h, i) => (
                <Cell key={h.at} v={h[o.key]} max={max} bad={o.key === 'failed'} unread={partUnread(h)} on={cursor === i} onPoint={() => setCursor(i)} />
              ))}
            </Line>
          );
        })}
        <span />
        <span />
        <div className="relative h-4 font-mono text-xs leading-4 text-muted-foreground" aria-hidden="true">
          {marks.map(({ i, h }) => (
            <span key={h.at} className="absolute -translate-x-1/2" style={{ left: `${(i / hours.length) * 100}%` }}>
              {fmtTime(h.at)}
            </span>
          ))}
          <span className="absolute right-0 font-sans">ตอนนี้</span>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, strong, bad, children }: { label: ReactNode; value: number | null; strong?: boolean; bad?: boolean; children: ReactNode }) {
  return (
    <>
      <span className="truncate text-[13px] leading-5 text-ink-2">{label}</span>
      <span className={cn('text-right font-mono text-[13px] leading-5', strong && 'font-medium', bad && value ? 'text-bad' : value === 0 && 'text-muted-foreground')}>
        {value === null ? '—' : num(value)}
      </span>
      <div className="grid h-4 grid-cols-24 gap-px">{children}</div>
    </>
  );
}

const HATCH = 'bg-[repeating-linear-gradient(135deg,var(--line-2)_0_1px,transparent_1px_4px)]';

function Cell({ v, max, unread, bad, on, onPoint }: { v: number; max: number; unread: boolean; bad?: boolean; on: boolean; onPoint: () => void }) {
  return (
    <i
      onMouseEnter={onPoint}
      onClick={onPoint}
      className={cn('relative rounded-[2px]', unread ? HATCH : 'bg-raised', on && 'outline outline-foreground/70')}
    >
      {v > 0 && <b className={cn('absolute inset-0 rounded-[2px]', bad ? 'bg-bad' : 'bg-foreground')} style={{ opacity: (unread ? 0.1 : 0.14) + (unread ? 0.3 : 0.7) * (v / max) }} />}
    </i>
  );
}
