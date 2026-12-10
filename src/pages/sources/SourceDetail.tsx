import { useId, useState } from 'react';
import { AlertTriangle, ArrowLeft, BellOff, CircleSlash, Eye, EyeOff, MessageSquareText, Pencil, Trash2, X } from 'lucide-react';
import { fmtAge, fmtDateTime, fmtTime } from '../../lib';
import { useStore } from '../../store';
import { lastSeenOf, SOURCE_CATEGORY_LABEL, SOURCE_STATUS_LABEL, thresholdOf } from '../../sources';
import { ICON, ICON_SM, Modal, Pill } from '../../ui';
import type { LogSource } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Fact, LINK, NOTE, Section } from '../flow/parts';
import { SourceHours } from './Heatmap';
import { agoText, STATUS_TONE, type State } from './model';

/* An action the role can't use is left out, and its control with it. */
export interface SourceActions {
  notice?: (note: string | null) => void;
  watch?: (on: boolean, note: string | null) => void;
  edit?: () => void;
  remove?: () => void;
  /* The customer's name opens the ลูกค้า tab on this source; from that tab, the card opens back in ต้องจัดการ. */
  showCustomer?: () => void;
  showQueue?: () => void;
}

type Form = 'notice' | 'off' | null;

/* One source: what is wrong and since when, the one thing to do about it, its last 24 hours, and its register row.
   The queue shows it full height; the ลูกค้า tab shows it compact under the map, where the map row is its strip. */
export function SourceDetail({ s, st, now, act, compact, onBack, onClose }: { s: LogSource; st: State; now: number; act: SourceActions; compact?: boolean; onBack?: () => void; onClose?: () => void }) {
  const { customerOf, silenceH } = useStore();
  const [form, setForm] = useState<Form>(null);
  const [asking, setAsking] = useState(false);
  const customer = customerOf(s.customerId);
  const seen = lastSeenOf(s, now);
  const th = thresholdOf(s, silenceH);
  const own = s.thresholdH !== null;
  const blind = st.status === 'silent' || st.status === 'never';
  const waiting = blind && !s.notice;
  const told = blind && Boolean(s.notice);
  const formId = useId();

  const open = (f: Form) => {
    setForm(f);
    window.setTimeout(() => document.getElementById(formId)?.focus(), 0);
  };

  /* One primary action, and it changes with the state: tell the customer, watch it again, or nothing loud at all. */
  const { notice, watch, edit, remove } = act;
  const actions = (notice || watch || edit || remove) && (
    <div className={cn('flex flex-none flex-wrap items-center gap-2', !compact && 'max-md:w-full max-md:[&>*]:flex-1')}>
      {notice && waiting && form !== 'notice' && (
        <Button size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => open('notice')}>
          <MessageSquareText {...ICON_SM} />
          แจ้งลูกค้าแล้ว…
        </Button>
      )}
      {notice && told && (
        <Button variant="outline" size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => notice(null)}>
          <BellOff {...ICON_SM} />
          ยกเลิกการแจ้ง
        </Button>
      )}
      {!watch ? null : !s.watch ? (
        <Button size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => watch(true, null)}>
          <Eye {...ICON_SM} />
          กลับมาเฝ้า
        </Button>
      ) : (
        form !== 'off' && (
          <Button variant="outline" size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={() => open('off')}>
            <EyeOff {...ICON_SM} />
            ไม่เฝ้า…
          </Button>
        )
      )}
      {edit && (
        <Button variant="outline" size={compact ? 'sm' : 'default'} className="pointer-coarse:min-h-11" onClick={edit}>
          <Pencil {...ICON_SM} />
          แก้ไข
        </Button>
      )}
      {remove && (
        <Button variant="ghost" size={compact ? 'icon-sm' : 'icon'} className="flex-none! text-muted-foreground pointer-coarse:size-11" aria-label={`ลบ ${s.host}`} title="ลบ" onClick={() => setAsking(true)}>
          <Trash2 {...ICON} />
        </Button>
      )}
    </div>
  );

  const state = (
    <>
      <Banner s={s} st={st} now={now} seen={seen} th={th} customer={customer.name} canAct={!!notice} />
      {form && (
        <NoteForm
          key={form}
          id={formId}
          label={form === 'notice' ? `แจ้ง ${customer.name} ว่าอะไร ทางไหน` : 'เหตุผลที่ไม่เฝ้า'}
          hint={form === 'notice' ? 'ยังเป็นจุดบอดและยังแสดงว่าหยุดส่ง แต่ไม่นับในต้องจัดการ และจะหายเองเมื่อ log กลับมา' : 'ยังอยู่ในรายการแต่ไม่นับและไม่เตือน ประวัติยังอยู่ กลับมาเฝ้าได้ทุกเมื่อ'}
          placeholder={form === 'notice' ? 'เช่น โทรแจ้งคุณสมชาย IT ลูกค้าแล้ว กำลังตรวจสาย' : 'เช่น ปลดระวาง หรือปิดซ่อมถึงวันศุกร์'}
          submit={form === 'notice' ? 'บันทึกว่าแจ้งแล้ว' : 'ไม่เฝ้า'}
          onCancel={() => setForm(null)}
          onSubmit={(note) => {
            setForm(null);
            if (form === 'notice') notice?.(note);
            else watch?.(false, note);
          }}
        />
      )}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-4">
        <Fact label="log ล่าสุด" mono>
          {seen === null ? <span className="font-sans text-warn">ยังไม่เคยได้รับ</span> : fmtDateTime(seen)}
        </Fact>
        <Fact label="เกณฑ์หยุดส่ง">
          <span className="font-mono">{th}</span> ชม. <span className="text-muted-foreground">{own ? '· ของ source นี้' : '· ค่าเริ่มต้น'}</span>
        </Fact>
        <Fact label="ส่งแบบ">{s.batchHour !== null ? `วันละครั้ง ราว ${String(s.batchHour).padStart(2, '0')}:00` : 'ต่อเนื่อง'}</Fact>
        <Fact label="Resource group" mono>
          {s.resourceGroup}
        </Fact>
      </dl>
    </>
  );

  const register = (
    <Section
      title="ข้อมูลในรายการ"
      aside={
        <>
          แก้ล่าสุด {s.editedBy} · <span className="font-mono">{fmtDateTime(s.editedAt)}</span>
        </>
      }
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-3">
        <Fact label="ลูกค้า">{customer.name}</Fact>
        <Fact label="Host" mono>
          {s.host}
        </Fact>
        <Fact label="IP" mono>
          {s.ip}
        </Fact>
        <Fact label="OS หรือแพลตฟอร์ม">{s.platform}</Fact>
        <Fact label="ประเภท">{SOURCE_CATEGORY_LABEL[s.category]}</Fact>
        <Fact label="Log Source name">{s.product}</Fact>
        <Fact label="เกณฑ์หยุดส่ง">{own ? `${s.thresholdH} ชม. (ของ source นี้)` : `ตามค่าเริ่มต้น ตอนนี้ ${silenceH} ชม.`}</Fact>
        <Fact label="เฝ้า">{s.watch ? 'เฝ้าอยู่' : `ไม่เฝ้า · ${s.watchNote ?? ''}`}</Fact>
        <Fact label="เพิ่มเมื่อ">
          <span className="font-mono">{fmtDateTime(s.addedAt)}</span> · {s.addedBy}
        </Fact>
      </dl>
    </Section>
  );

  const confirm = asking && remove && (
    <Modal
      title={`ลบ ${s.host}?`}
      subtitle={customer.name}
      onClose={() => setAsking(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => setAsking(false)}>
            ยกเลิก
          </Button>
          {s.watch && watch && (
            <Button
              variant="outline"
              onClick={() => {
                setAsking(false);
                open('off');
              }}
            >
              <EyeOff {...ICON_SM} />
              ไม่เฝ้าแทน
            </Button>
          )}
          <Button
            variant="outline"
            className="border-bad text-bad hover:text-bad dark:border-bad"
            onClick={() => {
              setAsking(false);
              remove();
            }}
          >
            <Trash2 {...ICON_SM} />
            ลบพร้อมประวัติ
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px]">ลบออกจากรายการพร้อมประวัติ log ของเครื่องนี้ ปริมาณย้อนหลังของ {customer.name} จะลดลงตามไปด้วย และกู้คืนไม่ได้</p>
      <p className="text-sm leading-[22px] text-ink-2">
        ถ้าเครื่องนี้แค่ปลดระวางหรือปิดซ่อม ใช้ <b className="font-medium text-foreground">ไม่เฝ้า</b> แทน: เก็บไว้ในรายการพร้อมเหตุผลและประวัติ แต่ไม่นับและไม่เตือน
      </p>
      {s.notice && <p className={NOTE}>บันทึกการแจ้งลูกค้าเมื่อ {fmtDateTime(s.notice.at)} จะหายไปกับการลบด้วย</p>}
      <p className={NOTE}>
        ถ้า Securonix ยังส่ง log จาก <span className="font-mono">{s.host}</span> มา alert ของมันจะผูกกับลูกค้าไม่ได้ จนกว่าจะเพิ่มกลับ
      </p>
    </Modal>
  );

  if (compact)
    return (
      <section className="@container flex max-h-[34vh] flex-none flex-col overflow-auto border-t max-md:max-h-none" aria-label={`รายละเอียด ${s.host}`}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3">
          <span className="font-mono text-[15px] leading-6 font-medium break-all">{s.host}</span>
          <Pill tone={STATUS_TONE[st.status]}>{SOURCE_STATUS_LABEL[st.status]}</Pill>
          <span className="min-w-0 truncate text-[13px] text-ink-2">
            {s.product} · {SOURCE_CATEGORY_LABEL[s.category]}
          </span>
          {act.showQueue && (
            <Button variant="link" size="inline" className="text-[13px]" onClick={act.showQueue}>
              ดูในต้องจัดการ
            </Button>
          )}
          <span className="ml-auto flex items-center gap-2">
            {actions}
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="ปิดรายละเอียด" onClick={onClose}>
              <X />
            </Button>
          </span>
        </header>
        <div className="flex flex-col gap-3 border-b px-4 pt-2 pb-3">{state}</div>
        {register}
        {confirm}
      </section>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft {...ICON} />
        กลับไปรายการ
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_300px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Pill tone={STATUS_TONE[st.status]}>{SOURCE_STATUS_LABEL[st.status]}</Pill>
            {told && <span className="text-foreground">แจ้งลูกค้าแล้ว</span>}
            <span>{s.product}</span>
            <span>{SOURCE_CATEGORY_LABEL[s.category]}</span>
          </div>
          <h2 className="mt-1.5 font-mono text-[22px] leading-8 break-all">{s.host}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            <button type="button" className={cn(LINK, 'font-medium pointer-coarse:min-h-11')} onClick={act.showCustomer} title={`ดูปริมาณและแผนที่ชั่วโมงของ ${customer.name}`}>
              {customer.name}
            </button>{' '}
            · <span className="font-mono">{s.resourceGroup}</span>
            {s.ip && (
              <>
                {' '}
                · <span className="font-mono">{s.ip}</span>
              </>
            )}
          </p>
        </div>
        {actions}
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <section className="flex flex-col gap-3 border-b p-4">{state}</section>
        <Section title="24 ชม. ล่าสุด" aside="แถวเดียวกับในแผนที่ของลูกค้า">
          <SourceHours s={s} now={now} />
        </Section>
        {register}
      </div>
      {confirm}
    </div>
  );
}

/* What is wrong, since when, and the way out, in the style of the broken-sender bar. */
function Banner({ s, st, now, seen, th, customer, canAct }: { s: LogSource; st: State; now: number; seen: number | null; th: number; customer: string; canAct: boolean }) {
  if (st.status === 'off')
    return (
      <Alert className="border-line bg-surface-2">
        <CircleSlash />
        <AlertTitle>ไม่เฝ้า: {s.watchNote}</AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>
            ตั้งโดย {s.editedBy} เมื่อ <span className="font-mono">{fmtDateTime(s.editedAt)}</span> · ไม่นับในต้องจัดการและไม่เตือน
            {seen !== null && <> · log ล่าสุด {agoText(fmtAge(now - seen))}</>}
          </p>
        </AlertDescription>
      </Alert>
    );
  if (st.status === 'silent')
    return (
      <Alert className="border-transparent bg-bad-wash text-foreground [&>svg]:text-bad">
        <AlertTriangle />
        <AlertTitle>
          ไม่มี log มา {fmtAge(now - (seen ?? now))} ตั้งแต่ <span className="font-mono">{fmtDateTime(seen ?? now)}</span>
        </AlertTitle>
        <AlertDescription className="text-ink-2">
          <p>
            เกิน{s.thresholdH !== null ? 'เกณฑ์หยุดส่งของ source นี้' : 'เกณฑ์หยุดส่ง'} {th} ชม. ถ้ามีการโจมตีที่เครื่องนี้ตอนนี้ จะไม่มี alert
          </p>
          {s.notice ? (
            <p className="text-foreground">
              แจ้ง {customer} แล้วโดย {s.notice.by} <span className="font-mono">{fmtDateTime(s.notice.at)}</span> ({agoText(fmtAge(now - s.notice.at))}): {s.notice.note}
            </p>
          ) : (
            <p className="font-medium text-foreground">ยังไม่มีใครแจ้ง {customer}{canAct && ' · แจ้งให้ตรวจการส่ง log ของเครื่องนี้ แล้วบันทึกว่าแจ้งแล้ว ถ้าปลดระวางหรือปิดซ่อม ตั้งเป็นไม่เฝ้า'}</p>
          )}
        </AlertDescription>
      </Alert>
    );
  if (st.status === 'never')
    return (
      <Alert variant="warning">
        <AlertTriangle />
        <AlertTitle>ยังไม่เคยได้รับ log ตั้งแต่เพิ่มเมื่อ {agoText(fmtAge(now - s.addedAt))}</AlertTitle>
        <AlertDescription>
          <p>
            ลูกค้าอาจยังไม่ได้ตั้งให้ส่งเข้า Securonix หรือชื่อ host ในรายการไม่ตรงกับที่ Securonix เห็น{canAct && ` · ตรวจชื่อ host แล้วแจ้ง ${customer}`}
          </p>
          {s.notice && (
            <p className="text-foreground">
              แจ้งแล้วโดย {s.notice.by} <span className="font-mono">{fmtDateTime(s.notice.at)}</span>: {s.notice.note}
            </p>
          )}
        </AlertDescription>
      </Alert>
    );
  if (st.status === 'gaps')
    return (
      <Alert variant="warning">
        <AlertTriangle />
        <AlertTitle>ส่งอยู่ตอนนี้ แต่{st.text}</AlertTitle>
        <AlertDescription>
          <p>ช่วงที่เงียบไม่มี alert จากเครื่องนี้ ไม่ต้องทำอะไรตอนนี้ ถ้าเกิดซ้ำบ่อยควรบอกลูกค้า · ดูช่วงที่ขาดในแถบ 24 ชม.</p>
        </AlertDescription>
      </Alert>
    );
  return (
    <p className="text-sm leading-[22px]">
      {s.batchHour !== null ? (
        <>
          ส่งวันละครั้งตามรอบ ล่าสุด <span className="font-mono">{fmtTime(seen ?? now)}</span> รอบถัดไปราว <span className="font-mono">{String(s.batchHour).padStart(2, '0')}:47</span> · ใช้เกณฑ์หยุดส่ง
          {s.thresholdH !== null ? 'ของ source นี้' : ''} {th} ชม.
        </>
      ) : (
        <>
          ส่งต่อเนื่อง log ล่าสุด <span className="font-mono">{fmtTime(seen ?? now)}</span> ไม่มีช่วงที่เงียบเกิน {th} ชม. ใน 24 ชม. ที่ผ่านมา
        </>
      )}
    </p>
  );
}

/* Both decisions here need words: who was told what, or why it is not watched. They are the only trace. */
function NoteForm({ id, label, hint, placeholder, submit, onCancel, onSubmit }: { id: string; label: string; hint: string; placeholder: string; submit: string; onCancel: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const empty = !note.trim();
  const send = () => {
    setTried(true);
    if (!empty) onSubmit(note.trim());
  };
  return (
    <form
      className="flex max-w-xl flex-col gap-2 rounded-lg border p-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor={id} className="text-[13px] leading-5 font-medium text-ink-2">
        {label}
      </label>
      <Textarea
        id={id}
        rows={2}
        value={note}
        placeholder={placeholder}
        aria-invalid={tried && empty}
        aria-describedby={`${id}-hint`}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !note) onCancel();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send();
        }}
      />
      <p id={`${id}-hint`} className={cn(NOTE, tried && empty && 'text-bad')}>
        {tried && empty ? 'ใส่ข้อความก่อนบันทึก' : hint}
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="pointer-coarse:min-h-11">
          {submit}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  );
}
