import { fmtAge } from '../../lib';
import { lastSeenOf, SOURCE_STATUS_LABEL } from '../../sources';
import { Pill } from '../../ui';
import type { LogSource, UnmappedGroup } from '../../types';
import { cn } from '@/components/lib/utils';
import { MiniStrip } from './Heatmap';
import { agoText, num, STATUS_TONE, type Dismissed, type State } from './model';

/* The cards of ต้องจัดการ, in the style of the Flow Status queue: the first line says what is wrong and since when,
   the customer's full name closes it, and the host is the card's title. */

export function SourceCard({ id, s, st, now, customer, selected, onOpen }: { id: string; s: LogSource; st: State; now: number; customer: string; selected: boolean; onOpen: () => void }) {
  const seen = lastSeenOf(s, now);
  /* Told is still a blind spot and still หยุดส่ง, but it no longer waits on the shift, so its line goes quiet. */
  const told = Boolean(s.notice);
  const lead =
    st.status === 'silent'
      ? { text: `หยุดส่ง ${fmtAge(now - (seen ?? now))}`, tone: told ? 'text-ink-2' : 'text-bad' }
      : { text: `ยังไม่เคยได้รับ · เพิ่ม${now - s.addedAt < 60_000 ? 'เมื่อครู่' : `เมื่อ ${agoText(fmtAge(now - s.addedAt))}`}`, tone: told ? 'text-ink-2' : 'text-warn' };
  return (
    <div id={id} className={cn('qi', selected && 'is-selected picked')}>
      <div className="qi-top">
        <span className={cn('min-w-0 truncate text-[13px] leading-5 font-medium', lead.tone)}>{lead.text}</span>
        <span className="qi-customer" title={customer}>
          {customer}
        </span>
      </div>
      <button type="button" className="qi-link mt-1 block w-full text-left" aria-current={selected ? 'true' : undefined} onClick={onOpen}>
        <span className="qi-title mt-0 font-mono break-all">{s.host}</span>
      </button>
      <div className="qi-meta">
        <Pill tone={STATUS_TONE[st.status]}>{SOURCE_STATUS_LABEL[st.status]}</Pill>
        <span className="ellipsis flex-1">
          {s.product} · <span className="font-mono text-xs">{s.resourceGroup}</span>
        </span>
        <MiniStrip s={s} now={now} />
      </div>
      {(s.notice || s.thresholdH !== null) && (
        <p className="truncate text-xs leading-[18px] text-ink-2">
          {s.notice && `แจ้งแล้ว ${agoText(fmtAge(now - s.notice.at))} · ${s.notice.by} · ${s.notice.note}`}
          {s.notice && s.thresholdH !== null && ' · '}
          {s.thresholdH !== null && (
            <>
              เกณฑ์หยุดส่งของตัวเอง <span className="font-mono">{s.thresholdH}</span> ชม.
            </>
          )}
        </p>
      )}
    </div>
  );
}

export function GroupCard({ id, g, dismissed, alerts, now, customer, selected, onOpen }: { id: string; g: UnmappedGroup | Dismissed; dismissed: boolean; alerts: number; now: number; customer: string | null; selected: boolean; onOpen: () => void }) {
  return (
    <div id={id} className={cn('qi', selected && 'is-selected picked', dismissed && !selected && 'opacity-60')}>
      <div className="qi-top">
        <span className={cn('flex-none text-[13px] leading-5 font-medium', dismissed ? 'text-ink-3' : 'text-warn')}>{dismissed ? 'ไม่ใช่ของลูกค้า' : `ยังไม่ได้ผูก · เห็นครั้งแรก ${agoText(fmtAge(now - g.firstSeenAt))}`}</span>
        <span className="qi-customer" title={customer ?? `tenant ${g.tenant}`}>
          {customer ?? 'tenant ใช้ร่วม'}
        </span>
      </div>
      <button type="button" className="qi-link mt-1 block w-full text-left" aria-current={selected ? 'true' : undefined} onClick={onOpen}>
        <span className="qi-title mt-0 font-mono break-all">{g.resourceGroup}</span>
      </button>
      <div className="qi-meta">
        <span className="ellipsis flex-1">
          {dismissed ? (
            (g as Dismissed).note
          ) : (
            <>
              <span className="font-mono">{g.hosts.length}</span> host · <span className="font-mono">{num(g.events24h)}</span> event ใน 24 ชม.
            </>
          )}
        </span>
        {!dismissed && alerts > 0 && <span className="flex-none text-ink-2">alert รอ {alerts}</span>}
      </div>
    </div>
  );
}
