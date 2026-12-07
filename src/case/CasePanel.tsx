import { Children, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileLock2,
  FileText,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  SendHorizontal,
  ShieldOff,
  UserCheck,
  X,
} from 'lucide-react';
import {
  downloadCsv,
  fileSize,
  flattenIncident,
  fmtAge,
  fmtClock,
  fmtDetected,
  fmtMinutes,
  fmtTime,
  hasOpenLayer,
  isTyping,
  lettersOff,
  navigate,
  pausedTotal,
  STATUS_LABEL,
  STATUS_ORDER,
  useMemory,
  useNow,
  useWidth,
  withStatus,
} from '../lib';
import { CUSTOMER_VIEW_ID, ENCRYPTION_RULES, SOC_MAILBOX, SOPS } from '../mock';
import { fill, ReportTable, resolveTemplate, type Resolved } from '../templates';
import { useStore } from '../store';
import { ActorMark, EmptyState, Field, ICON, ICON_SM, IconTile, Modal, Person, Pill, SevTag, Sheet, StatusTag, Tabs, TenantStrip, Words, type Tone } from '../ui';
import { EventWave, HeroAmbient, SlaDial } from '../viz';
import type { Attachment, Customer, FieldItem, Incident, IocType, Status } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field as FieldRoot, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';
import { Item, ItemContent, ItemDescription, ItemGroup, ItemHeader, ItemMedia, ItemSeparator, ItemTitle } from '@/components/ui/item';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/* Text styles shared by the rows in this file: a quiet second line, and a muted figure. */
const SUB = 'text-xs leading-[18px] text-muted-foreground';
/* Six tabs do not fit a phone, so the strip scrolls on its own instead of pushing the page sideways.
   A scroll box clips what hangs out of it, so the strip is its tabs plus one pixel row that carries
   the hairline; the active line, 1px below its tab, then lands on that row inside the box.
   On a touch screen the tabs grow to 44px and the strip grows with them. */
const TAB_STRIP =
  'overflow-x-auto overflow-y-hidden border-b-0 bg-[linear-gradient(var(--line),var(--line))] bg-[length:100%_1px] bg-bottom bg-no-repeat px-4 pb-px [scrollbar-width:none] group-data-[orientation=horizontal]/tabs:h-auto [&>[data-slot=tabs-trigger]]:h-[43px]';

type Tab = 'overview' | 'data' | 'timeline' | 'chat' | 'people' | 'log';
type SheetState = null | { kind: 'send' } | { kind: 'close' } | { kind: 'isolate'; preset: string[] };

export function CasePanel({ id, mode }: { id: string; mode: 'pane' | 'page' }) {
  const { incidents, role, customerOf } = useStore();
  /* A customer can only ever open their own cases, even with a direct link to someone else's. */
  const inc = incidents.find((i) => i.id === id && (role === 'soc' || i.customerId === CUSTOMER_VIEW_ID));
  if (!inc) {
    return (
      <EmptyState title="ไม่พบเคสนี้">
        <Button variant="link" size="inline" asChild>
          <a href="#/work">กลับไปหน้างาน</a>
        </Button>
      </EmptyState>
    );
  }
  return <CaseBody inc={inc} customer={customerOf(inc.customerId)} mode={mode} />;
}

function CaseBody({ inc, customer, mode }: { inc: Incident; customer: Customer; mode: 'pane' | 'page' }) {
  const { role, me, updateIncident, addIocs, iocs, toast, flash } = useStore();
  const now = useNow(1000);
  const [storedTab, setTab] = useMemory<Tab>('case:tab-v3', 'overview');
  const [storedSide, setSideTab] = useMemory<Tab>('case:side-tab', 'timeline');
  /* Narrower than this, Timeline and chat fold into the detail tabs. Same breakpoint as the case container query in styles.css. */
  const [caseRef, caseWidth] = useWidth<HTMLElement>(1200);
  const merged = caseWidth < 860;
  const [sheet, setSheet] = useState<SheetState>(null);
  const [syncing, setSyncing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const closeSheet = useCallback(() => setSheet(null), []);

  const isSoc = role === 'soc';
  const closed = inc.status === 'closed';
  const preSend = inc.status === 'new' || inc.status === 'investigating';
  const department = customer.departments.find((d) => d.id === inc.departmentId);
  const iocValues = iocs.filter((i) => i.customerId === inc.customerId).map((i) => i.value);
  const chatCount = isSoc ? inc.comments.length : inc.comments.filter((c) => !c.internal).length;
  const timelineCount = timelineOf(inc).length;
  const missingFields = inc.groups.flatMap((g) => g.items).filter((f) => f.value === null).length;

  /* The detail frame holds what the case is; the activity frame beside it holds what is happening on it. */
  type TabDef = { id: Tab; label: ReactNode; count?: number };
  const activityTabs: TabDef[] = [...(isSoc ? [{ id: 'timeline' as const, label: 'Timeline', count: timelineCount }] : []), { id: 'chat', label: 'สนทนา', count: chatCount }];
  const detailTabs: TabDef[] = [
    { id: 'overview', label: 'ตัวบ่งชี้' },
    {
      id: 'data',
      label: (
        <>
          ข้อมูลเคส
          {missingFields > 0 && <span className="text-warn"> · ขาด {missingFields}</span>}
        </>
      ),
    },
    ...(merged ? activityTabs : []),
    { id: 'people', label: 'ผู้เกี่ยวข้อง' },
    { id: 'log', label: 'Log ดิบ' },
  ];
  const tab = detailTabs.some((t) => t.id === storedTab) ? storedTab : 'overview';
  const sideTab = activityTabs.some((t) => t.id === storedSide) ? storedSide : activityTabs[0].id;

  /* Status changes are easy to mis-click, so each one can be taken back from the toast. */
  const notify = (message: string) => {
    const before = inc;
    toast(message, () => updateIncident(inc.id, () => before));
  };

  const assignMe = () => {
    updateIncident(inc.id, (x) => ({ ...x, assignee: me.name, status: x.status === 'new' ? 'investigating' : x.status }), 'รับงาน');
    notify('รับงานแล้ว');
  };

  const sync = () => {
    setSyncing(true);
    window.setTimeout(() => {
      const count = Object.keys(inc.syncable).length;
      updateIncident(
        inc.id,
        (x) => ({
          ...x,
          groups: x.groups.map((g) => ({ ...g, items: g.items.map((f) => (f.value === null && x.syncable[f.key] ? { ...f, value: x.syncable[f.key] } : f)) })),
          syncable: {},
        }),
        count ? `Sync ข้อมูล ได้เพิ่ม ${count} field` : 'Sync ข้อมูล ไม่มีข้อมูลเพิ่ม',
      );
      setSyncing(false);
      toast(count ? `Sync แล้ว ได้ข้อมูลเพิ่ม ${count} field` : 'Sync แล้ว ข้อมูลครบอยู่แล้ว');
    }, 900);
  };

  const generatePdf = () => {
    setPdfBusy(true);
    window.setTimeout(() => {
      updateIncident(inc.id, (x) => ({ ...x, pdf: 'ready' }), 'สร้าง PDF และเข้ารหัสด้วยมือ');
      setPdfBusy(false);
      toast('สร้าง PDF และเข้ารหัสแล้ว');
    }, 700);
  };

  const applySop = () => {
    const sop = SOPS[inc.kind];
    updateIncident(inc.id, (x) => ({ ...x, sopApplied: true }), `เติมผลวิเคราะห์จาก ${sop.id}`);
    notify(`เติมผลวิเคราะห์จาก ${sop.id} แล้ว`);
  };

  const goTo = (target: Status) => {
    if (target === inc.status) return;
    if (target === 'closed') {
      setSheet({ kind: 'close' });
      return;
    }
    if (target === 'sent' && !inc.sentAt) {
      if (closed) toast('ต้อง Re-Open ก่อนส่งเคส');
      else setSheet({ kind: 'send' });
      return;
    }
    if (target === 'waiting' && !inc.sentAt) {
      toast('ต้องส่งเคสให้ลูกค้าก่อน');
      return;
    }
    const back = STATUS_ORDER.indexOf(target) < STATUS_ORDER.indexOf(inc.status);
    const label = STATUS_LABEL[target];
    const pausing = target === 'waiting';
    const resuming = inc.status === 'waiting';
    const slaNote = pausing ? ' และหยุดนับ SLA' : resuming ? ' และนับ SLA ต่อ' : '';
    const at = Date.now();
    updateIncident(
      inc.id,
      (x) => {
        const next = { ...withStatus(x, target, at), closedAt: closed ? null : x.closedAt, reopened: closed ? x.reopened + 1 : x.reopened };
        if (!closed || !x.closedAt) return next;
        /* Re-Open carries on from the moment the case was closed, so the closed period never counts. */
        const gap = at - x.closedAt;
        return x.sentAt ? { ...next, pausedMs: next.pausedMs + gap } : { ...next, mttdPausedMs: next.mttdPausedMs + gap };
      },
      (closed ? `Re-Open กลับไปที่ ${label} นับ SLA ต่อจากตอนปิด` : back ? `ถอยสถานะจาก ${STATUS_LABEL[inc.status]} เป็น ${label}` : `เปลี่ยนสถานะเป็น ${label}`) + slaNote,
    );
    notify(closed ? `Re-Open แล้ว สถานะ ${label}` : pausing ? 'หยุดนับ SLA ระหว่างรอลูกค้าตอบ' : resuming ? `สถานะ ${label} นับ SLA ต่อ` : `สถานะ ${label}`);
  };

  const primary = closed
    ? { label: 'Re-Open', icon: RotateCcw, run: () => goTo('investigating') }
    : !inc.assignee
      ? { label: 'รับงาน', icon: UserCheck, run: assignMe }
      : preSend
        ? { label: 'ส่งให้ลูกค้า', icon: Send, run: () => setSheet({ kind: 'send' }) }
        : { label: 'ปิดเคส', icon: Check, run: () => setSheet({ kind: 'close' }) };

  const panel = (t: Tab) => {
    switch (t) {
      case 'overview':
        return <Indicators inc={inc} iocValues={iocValues} canAct={isSoc} onIsolate={(value) => setSheet({ kind: 'isolate', preset: [value] })} />;
      case 'data':
        return <CaseData inc={inc} canAct={isSoc} syncing={syncing} onSync={sync} />;
      case 'timeline':
        return <Timeline inc={inc} />;
      case 'chat':
        return <Conversation inc={inc} />;
      case 'people':
        return <Responders inc={inc} customer={customer} />;
      case 'log':
        return (
          <div className="flex flex-col gap-2 px-4 pt-3 pb-4">
            <p className={SUB}>Parse โดย {inc.parsedBy === 'SOAR' ? 'SOAR' : 'ตัวระบบ IM2'}</p>
            <pre className="max-h-[min(60vh,520px)] overflow-auto rounded-lg border bg-surface-2 p-4 font-mono text-[13px] leading-5" tabIndex={0}>
              {inc.rawLog}
            </pre>
          </div>
        );
    }
  };

  const exportCase = () => {
    const count = downloadCsv(`${inc.id}.csv`, [flattenIncident(inc, customer)]);
    toast(`ส่งออก ${inc.id} ครบ ${count} field`);
  };

  const shortcuts = useRef({ assign: assignMe, send: () => setSheet({ kind: 'send' }), canAssign: false, canSend: false });
  shortcuts.current = { assign: assignMe, send: () => setSheet({ kind: 'send' }), canAssign: isSoc && !inc.assignee && !closed, canSend: isSoc && !!inc.assignee && preSend };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff()) return;
      if (e.code === 'KeyA' && shortcuts.current.canAssign) shortcuts.current.assign();
      if (e.code === 'KeyS' && shortcuts.current.canSend) shortcuts.current.send();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <article className="case" ref={caseRef}>
      <header className="case-titlebar">
        <div className="case-title-wrap">
          {mode === 'page' ? <h1 className="case-title">{inc.title}</h1> : <h2 className="case-title">{inc.title}</h2>}
          <span className="case-pills">
            <SevTag severity={inc.severity} />
            <StatusTag status={inc.status} extra={closed ? undefined : fmtAge(now - inc.detectedAt)} />
            {/* The PDF flow failing blocks sending, so it shows where the analyst already looks, with its fix. */}
            {isSoc && inc.pdf !== 'ready' && (
              <Button variant="secondary" size="xs" className="h-6 gap-1.5 bg-bad-wash px-2 text-bad hover:bg-bad-wash hover:underline" onClick={generatePdf} disabled={pdfBusy} aria-busy={pdfBusy} title={`Flow สร้าง PDF ไม่สำเร็จ ยังไม่ได้ผูก Template ของ ${inc.logSource}`}>
                {pdfBusy ? <Loader2 size={12} strokeWidth={2} className="animate-spin" /> : <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
                {pdfBusy ? 'กำลังสร้าง PDF' : 'PDF ล้มเหลว · สร้างใหม่'}
              </Button>
            )}
          </span>
        </div>
        <div className="case-tools">
          {isSoc && (
            <>
              <Button variant="outline" title="Sync ข้อมูลจากต้นทาง" onClick={sync} disabled={syncing} aria-busy={syncing}>
                {syncing ? <Loader2 {...ICON} className="animate-spin" /> : <RefreshCw {...ICON} className="text-muted-foreground" />}
                <span className="tool-label">Sync</span>
              </Button>
              <Button variant="outline" title="Isolate ส่งค่าเข้า IoC" onClick={() => setSheet({ kind: 'isolate', preset: [] })}>
                <ShieldOff {...ICON} className="text-muted-foreground" />
                <span className="tool-label">Isolate</span>
              </Button>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="คำสั่งเพิ่มเติม">
                <MoreHorizontal {...ICON} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {isSoc && (
                <DropdownMenuItem onSelect={generatePdf}>
                  <FileLock2 className="text-muted-foreground" />
                  สร้าง PDF และเข้ารหัส
                </DropdownMenuItem>
              )}
              {isSoc && inc.sentAt !== null && !closed && (
                <DropdownMenuItem onSelect={() => setSheet({ kind: 'send' })}>
                  <Send className="text-muted-foreground" />
                  ส่งซ้ำให้ลูกค้า
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={exportCase}>
                <Download className="text-muted-foreground" />
                Export เคสนี้
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {isSoc && (
            <Button onClick={primary.run}>
              <primary.icon {...ICON} />
              {primary.label}
            </Button>
          )}
        </div>
      </header>

      <div className="case-identity">
        <span className="case-tenant">
          <span className="case-tenant-name">
            <Words text={customer.name} />
          </span>
          <span className={SUB}>
            {department?.name} · Partner {customer.partner}
          </span>
        </span>
        <span className="case-meta text-ink-2">
          <span className="font-mono">{inc.id}</span>
          <span>{inc.logSource}</span>
          {inc.assignee ? <Person name={inc.assignee} /> : <span className="text-muted-foreground">ยังไม่มีผู้รับ</span>}
          {inc.reopened > 0 && <span>Re-Open {inc.reopened} ครั้ง</span>}
        </span>
      </div>

      <StatusFlow status={inc.status} onPick={goTo} readOnly={!isSoc} />

      {mode === 'page' && <h2 className="visually-hidden">รายละเอียดเคส</h2>}
      <div className="case-grid">
        <SummaryCard inc={inc} customer={customer} now={now} onApplySop={applySop} />
        <SlaCard inc={inc} customer={customer} now={now} canAct={isSoc} onWait={() => goTo('waiting')} onResume={() => goTo('sent')} />


        <Card variant="pane" role="region" aria-label="รายละเอียดเคส" className="case-tabs gap-0 py-0">
          <Tabs panelId={`case-tab-${inc.id}`} listClassName={TAB_STRIP} tabs={detailTabs} value={tab} onChange={setTab} />
          <div className="case-tab-body" id={`case-tab-${inc.id}`} role="tabpanel" aria-labelledby={`case-tab-${inc.id}-tab-${tab}`}>
            {panel(tab)}
          </div>
        </Card>

        {!merged && (
          <Card variant="pane" role="region" aria-label="ความเคลื่อนไหวของเคส" className="case-tabs case-side gap-0 py-0">
            <Tabs panelId={`case-side-${inc.id}`} listClassName={TAB_STRIP} tabs={activityTabs} value={sideTab} onChange={setSideTab} />
            <div className="case-tab-body" id={`case-side-${inc.id}`} role="tabpanel" aria-labelledby={`case-side-${inc.id}-tab-${sideTab}`}>
              {panel(sideTab)}
            </div>
          </Card>
        )}
      </div>

      {sheet?.kind === 'send' && <SendSheet inc={inc} customer={customer} onClose={closeSheet} />}
      {sheet?.kind === 'close' && (
        <ResolveModal
          inc={inc}
          iocValues={iocValues}
          onClose={closeSheet}
          onResolved={() => {
            flash(inc.id);
            closeSheet();
            if (mode === 'page') navigate('/cases');
          }}
        />
      )}
      {sheet?.kind === 'isolate' && (
        <IsolateSheet
          inc={inc}
          customer={customer}
          preset={sheet.preset}
          existing={iocValues}
          onClose={closeSheet}
          onConfirm={(items) => {
            addIocs(items.map((item) => ({ ...item, customerId: inc.customerId, incidentId: inc.id, by: me.name, at: Date.now() })));
            updateIncident(inc.id, (x) => x, `Isolate ส่ง ${items.map((i) => i.value.slice(0, 18)).join(', ')} เข้า IoC`);
            toast(`ส่งเข้า IoC แล้ว ${items.length} รายการ`);
            closeSheet();
          }}
        />
      )}
    </article>
  );
}

function StatusFlow({ status, onPick, readOnly }: { status: Status; onPick: (s: Status) => void; readOnly: boolean }) {
  const current = STATUS_ORDER.indexOf(status);
  return (
    <ol className="flow" aria-label="สถานะของเคส">
      {STATUS_ORDER.map((step, i) => (
        <li key={step} className={i < current ? 'is-past' : i === current ? 'is-current' : ''}>
          <button disabled={readOnly} aria-current={i === current ? 'step' : undefined} title={i < current && !readOnly ? `ถอยกลับไป ${STATUS_LABEL[step]}` : undefined} onClick={() => onPick(step)}>
            {i < current && <Check {...ICON_SM} />}
            {STATUS_LABEL[step]}
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Summary: what happened, in one paragraph, before anything else ---------- */

function SummaryCard({ inc, customer, now, onApplySop }: { inc: Incident; customer: Customer; now: number; onApplySop: () => void }) {
  const { role } = useStore();
  const sop = SOPS[inc.kind];
  const aiDown = inc.aiState === 'down' && !inc.sopApplied;
  const all = inc.groups.flatMap((g) => g.items);
  const value = (key: string) => all.find((f) => f.key === key)?.value ?? '-';
  /* What happened, then what to do about it. Thai has no full stop, so the two get a line each. */
  const finding = aiDown ? (role === 'soc' ? 'ยังไม่มีผลวิเคราะห์สำหรับเคสนี้' : 'SOC กำลังวิเคราะห์เคสนี้') : sop.analysis;
  const advice = aiDown ? (role === 'soc' ? `ใช้ ${sop.id} ${sop.name} แทนได้` : '') : sop.recommendation;
  const source = aiDown ? 'AI ไม่ตอบสนอง' : inc.sopApplied ? `เติมจาก ${sop.id}` : `AI · สรุปเมื่อ ${fmtDetected(inc.detectedAt + 60000, now)}`;

  return (
    <section className="summary" aria-label="สรุปเคส">
      <HeroAmbient>
        <EventWave id={inc.id} />
      </HeroAmbient>
      <div className="summary-body">
        <Badge variant="secondary" className="summary-chip h-auto rounded-md border-0 bg-[var(--summary-chip)] px-2 py-0.5 text-xs leading-[18px] font-medium text-[var(--summary-muted)]">
          {source}
        </Badge>
        <div className="summary-copy">
          <p className="summary-text" title={finding}>
            {finding}
          </p>
          {advice && (
            <p className="summary-next" title={advice}>
              {!aiDown && <b>คำแนะนำ</b>}
              {advice}
            </p>
          )}
        </div>
        {aiDown && role === 'soc' && (
          <Button
            variant="outline"
            size="sm"
            className="summary-btn border-[var(--summary-accent)] bg-transparent text-[var(--summary-accent)] hover:bg-[var(--summary-chip)] hover:text-[var(--summary-accent)] dark:border-[var(--summary-accent)] dark:bg-transparent dark:hover:bg-[var(--summary-chip)]"
            onClick={onApplySop}
          >
            <FileText {...ICON_SM} />
            เติมจาก SOP
          </Button>
        )}
        <dl className="summary-stats">
          <div>
            <dd>{value('event_count')}</dd>
            <dt>event</dt>
          </div>
          <div>
            <dd>{value('risk_score')}</dd>
            <dt>Risk score</dt>
          </div>
          <div>
            <dd>{all.filter((f) => f.ioc && f.value).length}</dd>
            <dt>ตัวบ่งชี้</dt>
          </div>
        </dl>
      </div>
      <SlaDial inc={inc} customer={customer} now={now} />
    </section>
  );
}

/* ---------- SLA clocks ---------- */

interface SegmentState {
  state: 'idle' | 'running' | 'done';
  elapsed: number;
  remaining: number;
  pct: number;
  level: 'ok' | 'warn' | 'bad';
  paused: boolean;
}

function segmentOf(start: number | null, end: number | null, target: number, now: number, pausedMs = 0, pausedAt: number | null = null): SegmentState {
  if (!start) return { state: 'idle', elapsed: 0, remaining: target, pct: 1, level: 'ok', paused: false };
  const paused = pausedAt !== null && !end;
  const elapsed = (end ?? pausedAt ?? now) - start - pausedMs;
  const remaining = target - elapsed;
  const pct = end ? 0 : Math.max(0, Math.min(1, remaining / target));
  const level = remaining <= 0 ? 'bad' : pct < 0.25 && !end && !paused ? 'warn' : 'ok';
  return { state: end ? 'done' : 'running', elapsed, remaining, pct, level, paused };
}

function Segment({ name, span, seg, targetMin, idleText, excluded = 0 }: { name: string; span: string; seg: SegmentState; targetMin: number; idleText?: string; excluded?: number }) {
  const over = seg.remaining <= 0;
  return (
    <div className={`seg seg-${seg.state} seg-${seg.level} ${seg.paused ? 'seg-paused' : ''}`}>
      <div className="seg-head">
        <span className="seg-name">
          <b>{name}</b> <span className="text-xs text-muted-foreground">{span}</span>
        </span>
        <span className="seg-fig">
          {seg.state !== 'idle' && <small>ใช้ไป</small>}
          {seg.state === 'idle' ? '--:--' : fmtClock(seg.elapsed)}
        </span>
      </div>
      <div className="seg-rail">
        {seg.state === 'running' && !over && (
          <>
            <span className="seg-left" style={{ transform: `scaleX(${seg.pct})` }} />
            <i className="seg-now" style={{ left: `${(1 - seg.pct) * 100}%` }} />
          </>
        )}
        {seg.state === 'running' && over && <span className="seg-left seg-full" />}
        {seg.state === 'done' && <span className="seg-left seg-full" />}
      </div>
      <div className="seg-note">
        {seg.state === 'idle' && <span className="text-muted-foreground">{idleText}</span>}
        {seg.paused && (
          <span className="inline-flex items-center gap-1">
            <Pause size={12} strokeWidth={1.75} />
            หยุดนับ รอลูกค้าตอบ
          </span>
        )}
        {seg.state === 'running' && !over && <span className="seg-remaining">เหลือ {fmtClock(seg.remaining)}</span>}
        {seg.state !== 'idle' && over && (
          <span className="inline-flex items-center gap-1 text-bad">
            <AlertTriangle size={12} strokeWidth={1.75} />
            เกินเป้า {fmtClock(seg.remaining)}
          </span>
        )}
        {seg.state === 'done' && !over && (
          <span className="inline-flex items-center gap-1 text-ok">
            <Check size={12} strokeWidth={1.75} />
            ทันเวลา
          </span>
        )}
        <span className="text-muted-foreground">เป้า {fmtMinutes(targetMin)}</span>
        {excluded > 0 && <span className="text-muted-foreground">ไม่นับไปแล้ว {fmtClock(excluded)}</span>}
      </div>
    </div>
  );
}

function SlaCard({ inc, customer, now, canAct, onWait, onResume }: { inc: Incident; customer: Customer; now: number; canAct: boolean; onWait: () => void; onResume: () => void }) {
  const t = customer.sla[inc.severity];
  const mttd = segmentOf(inc.detectedAt, inc.sentAt, t.mttd * 60000, now, inc.mttdPausedMs);
  const mttr = segmentOf(inc.sentAt, inc.closedAt, t.mttr * 60000, now, inc.pausedMs, inc.pausedAt);
  const stamp = (ts: number | null, empty: string) => (ts ? fmtTime(ts, true) : empty);
  return (
    <Card variant="pane" role="region" aria-label="เวลา SLA" className="case-sla">
      <CardHeader>
        <CardTitle aria-level={3}>เวลา SLA</CardTitle>
        {canAct && (inc.status === 'sent' || inc.status === 'waiting') && (
          <CardAction>
            {inc.status === 'sent' ? (
              <Button variant="outline" size="sm" onClick={onWait}>
                <Pause {...ICON_SM} className="text-muted-foreground" />
                รอลูกค้าตอบ
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={onResume}>
                <Play {...ICON_SM} className="text-muted-foreground" />
                นับ SLA ต่อ
              </Button>
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
      <div className="segs">
        <Segment name="MTTD" span="Detect ถึงส่งเมล" seg={mttd} targetMin={t.mttd} excluded={inc.mttdPausedMs} />
        <Segment name="MTTR" span="ส่งเมลถึงปิดเคส" seg={mttr} targetMin={t.mttr} idleText="เริ่มนับเมื่อส่งเมล" excluded={pausedTotal(inc, now)} />
      </div>
      <dl className="stamps">
        <div>
          <dt>Detect</dt>
          <dd className="mono">{stamp(inc.detectedAt, '')}</dd>
        </div>
        <div>
          <dt>ส่งเมล</dt>
          <dd className="mono">{stamp(inc.sentAt, 'ยังไม่ส่ง')}</dd>
        </div>
        <div>
          <dt>ปิดเคส</dt>
          <dd className="mono">{stamp(inc.closedAt, 'ยังไม่ปิด')}</dd>
        </div>
      </dl>
      </CardContent>
    </Card>
  );
}

/* ---------- People: who works the case, and who receives it ---------- */

function Responders({ inc, customer }: { inc: Incident; customer: Customer }) {
  const targets = customer.departments.filter((d) => d.autoSend || d.id === inc.departmentId);
  return (
    <Card role="region" aria-label="ผู้เกี่ยวข้อง" variant="pane">
      <CardHeader>
        <CardTitle aria-level={3}>ผู้เกี่ยวข้อง</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ItemGroup className="gap-2.5">
          <PersonRow actor={inc.assignee ?? 'ระบบ'} name={inc.assignee ?? 'ยังไม่มีผู้รับ'} detail="ผู้รับผิดชอบเคส" />
          <PersonRow actor="ระบบ" name={inc.parsedBy === 'SOAR' ? 'SOAR' : 'IM2'} detail={`Parse log จาก ${inc.logSource}`} />
        </ItemGroup>
        <div className="flex flex-col gap-2">
          <h4 className="text-xs leading-[18px] font-medium text-muted-foreground">ผู้รับเมลเมื่อส่งเคส · {targets.length} หน่วยงาน</h4>
          <ItemGroup className="gap-2.5">
            {targets.flatMap((d) =>
              d.contacts.map((c) => (
                <PersonRow
                  key={`${d.id}-${c.email}`}
                  actor={c.name}
                  name={c.name}
                  detail={
                    <>
                      {d.name} · <span className="font-mono">{c.email}</span>
                    </>
                  }
                />
              )),
            )}
          </ItemGroup>
        </div>
      </CardContent>
    </Card>
  );
}


function PersonRow({ actor, name, detail }: { actor: string; name: string; detail: ReactNode }) {
  return (
    <Item role="listitem" size="sm" className="flex-nowrap gap-2.5 p-0">
      <ItemMedia className="group-has-[[data-slot=item-description]]/item:translate-y-0 group-has-[[data-slot=item-description]]/item:self-center">
        <ActorMark actor={actor} className="size-9" />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="leading-5 font-normal">{name}</ItemTitle>
        <ItemDescription className="text-xs leading-[18px] text-pretty [overflow-wrap:anywhere]">{detail}</ItemDescription>
      </ItemContent>
    </Item>
  );
}

/* ---------- Indicators: the first tab, because they are what an analyst acts on ---------- */

const CODE_FIELDS = new Set(['risk_score', 'event_count', 'violation_id', 'dst_port', 'protocol', 'username', 'file_name']);

function Indicators({
  inc,
  iocValues,
  canAct,
  onIsolate,
}: {
  inc: Incident;
  iocValues: string[];
  canAct: boolean;
  onIsolate: (value: string) => void;
}) {
  const { toast } = useStore();
  const indicators = inc.groups.flatMap((g) => g.items).filter((f) => f.ioc);
  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    toast('คัดลอกแล้ว');
  };

  const stateOf = (f: FieldItem) => {
    if (f.value === null) return <Pill tone="amber">ไม่มีข้อมูล</Pill>;
    return iocValues.includes(f.value) ? <Pill tone="accent">อยู่ใน IoC</Pill> : <Pill tone="gray">เฝ้าดู</Pill>;
  };

  return (
    <Card role="region" aria-label="ตัวบ่งชี้" variant="pane" className="gap-0 pb-0">
      <CardHeader className="pb-2.5">
        <CardTitle aria-level={3}>ตัวบ่งชี้</CardTitle>
        <CardAction className={SUB}>{indicators.length} รายการ</CardAction>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>รายการ</TableHead>
            <TableHead className="w-full">ค่า</TableHead>
            <TableHead>สถานะ</TableHead>
            <TableHead aria-label="คำสั่ง" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {indicators.map((f) => {
            const value = f.value;
            const inIoc = value !== null && iocValues.includes(value);
            return (
              <TableRow key={f.key}>
                <TableCell className="text-ink-2">{f.label}</TableCell>
                <TableCell className="w-full max-w-0 py-2.5 whitespace-normal">
                  {value === null ? <span className="text-muted-foreground">-</span> : <span className="block font-mono [overflow-wrap:anywhere]">{value}</span>}
                </TableCell>
                <TableCell>{stateOf(f)}</TableCell>
                <TableCell className="text-right">
                  {value !== null && (
                    /* The copy button keeps its column whether or not Isolate is there beside it. */
                    <span className={cn('inline-grid items-center justify-items-end gap-1 align-middle', canAct ? 'grid-cols-[auto_68px]' : 'grid-cols-[auto]')}>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`คัดลอก ${f.label}`} onClick={() => copy(value)}>
                        <Copy {...ICON_SM} />
                      </Button>
                      {canAct && !inIoc && (
                        <Button variant="outline" size="sm" onClick={() => onIsolate(value)}>
                          Isolate
                        </Button>
                      )}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

/* ---------- Case data: every field in its own tab, indicators included, so nothing is missing here ---------- */

function CaseData({ inc, canAct, syncing, onSync }: { inc: Incident; canAct: boolean; syncing: boolean; onSync: () => void }) {
  const all = inc.groups.flatMap((g) => g.items);
  const missing = all.filter((f) => f.value === null).length;
  return (
    <Card role="region" aria-label="ข้อมูลเคส" variant="pane">
      <CardHeader>
        <CardTitle aria-level={3}>ข้อมูลเคส</CardTitle>
        <CardAction>
          {missing > 0 ? (
            <>
              <span className="text-warn">
                ขาด {missing} จาก {all.length} field
              </span>
              {canAct && (
                <Button variant="link" size="inline" onClick={onSync} disabled={syncing}>
                  Sync ข้อมูล
                </Button>
              )}
            </>
          ) : (
            <span className={SUB}>ครบ {all.length} field</span>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      {inc.groups.map((group) => (
        <div key={group.title}>
          <h4 className="mb-1.5 text-[13px] leading-5 font-medium text-ink-2">{group.title}</h4>
          <dl className="fields">
            {group.items.map((f) => (
              <div className="field" key={f.key}>
                <dt>{f.label}</dt>
                <dd className={f.value === 'ไม่เกี่ยวข้อง' ? 'muted' : f.value !== null && (f.ioc || CODE_FIELDS.has(f.key)) ? 'mono' : ''}>{f.value === null ? <span className="text-warn">ไม่มีข้อมูล</span> : f.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      </CardContent>
    </Card>
  );
}

/* ---------- Timeline: one list of everything that happened, and who did it ---------- */

interface TimelineItem {
  id: string;
  at: number;
  actor: string;
  title: string;
  meta: string;
  pill: { tone: Tone; label: string } | null;
  attachments: Attachment[];
}

function activityPill(text: string): TimelineItem['pill'] {
  if (text.startsWith('ส่ง PDF')) return { tone: 'accent', label: 'ส่งแล้ว' };
  if (text.startsWith('ปิดเคส')) return { tone: 'green', label: 'ปิดเคส' };
  if (text.startsWith('Re-Open')) return { tone: 'blue', label: 'Re-Open' };
  if (text.startsWith('AI ไม่ตอบสนอง')) return { tone: 'amber', label: 'ต้องดู' };
  if (text.startsWith('Isolate')) return { tone: 'accent', label: 'IoC' };
  if (text.includes('หยุดนับ')) return { tone: 'amber', label: 'หยุดนับ' };
  return null;
}

function timelineOf(inc: Incident): TimelineItem[] {
  /* A posted comment appears once, as the comment, not again as its log entry. */
  const isCommentLog = (text: string) => /^(ตอบลูกค้า|บันทึกภายใน SOC|ลูกค้าตอบ)/.test(text);
  const activity = inc.activity.filter((a) => !isCommentLog(a.text)).map<TimelineItem>((a) => ({ id: a.id, at: a.at, actor: a.actor, title: a.text, meta: a.actor, pill: activityPill(a.text), attachments: [] }));
  const comments = inc.comments.map<TimelineItem>((c) => ({
    id: c.id,
    at: c.at,
    actor: c.author,
    title: c.text,
    meta: `${c.author} · ${c.internal ? 'บันทึกภายใน SOC' : c.side === 'customer' ? 'ลูกค้า' : 'ตอบลูกค้า'}`,
    pill: c.side === 'customer' ? { tone: 'blue', label: 'ลูกค้าตอบ' } : null,
    attachments: c.attachments,
  }));
  return [...activity, ...comments].sort((a, b) => a.at - b.at);
}

/* ---------- Activity: history that scrolls, newest at the bottom, and the box to write in on the bottom edge ---------- */

function ActivityFrame({ inc, label, count, children }: { inc: Incident; label: string; count: number; children: ReactNode }) {
  const listRef = useRef<HTMLDivElement>(null);
  /* Like a chat, it opens on the latest entry and follows each new one. */
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);
  return (
    <div className="activity">
      <div className="activity-list" ref={listRef} role="log" aria-label={label} tabIndex={0}>
        {children}
      </div>
      <Composer inc={inc} />
    </div>
  );
}

function Timeline({ inc }: { inc: Incident }) {
  const items = timelineOf(inc);
  return (
    <ActivityFrame inc={inc} label="Timeline" count={items.length}>
      <ol className="timeline">
        {items.map((item) => (
          <li key={item.id}>
            <time className="font-mono text-muted-foreground">{fmtTime(item.at)}</time>
            <ActorMark actor={item.actor} />
            <div className="min-w-0">
              <p className="tl-title">
                <span>{item.title}</span>
                {item.pill && <Pill tone={item.pill.tone}>{item.pill.label}</Pill>}
              </p>
              <p className={SUB}>
                {item.meta}
                {item.attachments.length > 0 && ` · แนบ ${item.attachments.map((a) => a.name).join(', ')}`}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </ActivityFrame>
  );
}

/* ---------- Conversation between SOC and customer ---------- */

/* Unsent replies survive switching tab or case, until they are sent or cleared. */
const drafts = new Map<string, string>();

function Composer({ inc }: { inc: Incident }) {
  const { role, me, updateIncident, customerOf } = useStore();
  const [text, setTextState] = useState(() => drafts.get(inc.id) ?? '');
  const setText = (value: string) => {
    setTextState(value);
    if (value) drafts.set(inc.id, value);
    else drafts.delete(inc.id);
  };
  const customer = customerOf(inc.customerId);
  const [mode, setMode] = useState<'reply' | 'internal'>('reply');
  const [files, setFiles] = useState<Attachment[]>([]);
  const isSoc = role === 'soc';
  const internal = isSoc && mode === 'internal';

  const submit = () => {
    if (!text.trim() && !files.length) return;
    const fileNote = files.length ? ` แนบ ${files.map((f) => f.name).join(', ')}` : '';
    /* The customer answering ends the wait, otherwise the clock could stay paused forever. */
    const resumes = !isSoc && inc.status === 'waiting';
    updateIncident(
      inc.id,
      (x) => ({
        ...(resumes ? withStatus(x, 'sent') : x),
        comments: [...x.comments, { id: `${x.id}-c${x.comments.length}-${Date.now()}`, author: me.name, side: isSoc ? 'soc' : 'customer', internal, at: Date.now(), text: text.trim(), attachments: files }],
      }),
      (internal ? 'บันทึกภายใน SOC' : isSoc ? 'ตอบลูกค้า' : 'ลูกค้าตอบ') + fileNote + (resumes ? ' และนับ SLA ต่อ' : ''),
    );
    setText('');
    setFiles([]);
  };

  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canSend = text.trim() !== '' || files.length > 0;
  /* Grows with the message up to about five lines, then scrolls inside. */
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [text]);

  return (
    <div className="composer">
      {isSoc && (
        <div className="mb-2 flex min-w-0 items-center gap-2">
          <ToggleGroup
            type="single"
            spacing={1}
            value={mode}
            onValueChange={(v) => v && setMode(v as 'reply' | 'internal')}
            aria-label="ประเภทข้อความ"
            className="flex-none rounded-full bg-surface-2 p-0.5"
          >
            <ToggleGroupItem value="reply" className={MODE_ITEM}>
              ตอบลูกค้า
            </ToggleGroupItem>
            <ToggleGroupItem value="internal" className={cn(MODE_ITEM, 'data-[state=on]:text-warn')}>
              บันทึกภายใน
            </ToggleGroupItem>
          </ToggleGroup>
          {/* Who will read it, said right where it is typed; a long customer name is cut, not wrapped. */}
          <span className="inline-flex min-w-0 flex-[1_1_auto] items-center justify-end gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
            {internal ? (
              'ลูกค้าไม่เห็นข้อความนี้'
            ) : (
              <>
                ถึง
                <span className="truncate">{customer.name}</span>
              </>
            )}
          </span>
        </div>
      )}
      {files.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-x-1.5 gap-y-1">
          {files.map((f) => (
            <Badge variant="outline" key={f.name} className={cn(FILE_CHIP, 'pr-1')}>
              <Paperclip {...ICON_SM} />
              <span className="truncate">{f.name}</span>
              <button className="inline-flex rounded-sm p-0.5 text-muted-foreground hover:text-foreground" aria-label={`เอา ${f.name} ออก`} onClick={() => setFiles(files.filter((x) => x.name !== f.name))}>
                <X size={12} strokeWidth={1.75} />
              </button>
            </Badge>
          ))}
        </div>
      )}
      {/* An internal note looks different before it is sent, so it is never mistaken for a reply. */}
      <InputGroup
        className={cn(
          'h-auto items-end gap-0.5 rounded-[22px] border-line-2 bg-surface-2 p-[3px]',
          internal &&
            'border-dashed bg-[color-mix(in_srgb,var(--warn)_6%,var(--surface-2))] has-[[data-slot=input-group-control]:focus-visible]:border-warn has-[[data-slot=input-group-control]:focus-visible]:ring-warn/20',
        )}
      >
        <InputGroupAddon align="inline-start" className="py-0 pl-0 has-[>button]:ml-0">
          <InputGroupButton size="icon-sm" className="size-9 rounded-full text-ink-2" aria-label="แนบไฟล์" title="แนบไฟล์ CSV, Excel, ภาพ" onClick={() => fileRef.current?.click()}>
            <Paperclip {...ICON} />
          </InputGroupButton>
        </InputGroupAddon>
        <label className="visually-hidden" htmlFor={`composer-${inc.id}`}>
          ข้อความ
        </label>
        <InputGroupTextarea
          ref={boxRef}
          id={`composer-${inc.id}`}
          className="max-h-[124px] min-h-9 overflow-y-auto px-1.5 py-2 leading-5"
          rows={1}
          placeholder={internal ? 'บันทึกที่เห็นเฉพาะทีม SOC' : isSoc ? `ข้อความถึง ${customer.name}` : 'ข้อความถึงทีม SOC'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            /* Enter sends and Shift + Enter breaks the line, as in any chat. A Thai IME mid-word is left alone,
               and on a touch keyboard Enter stays a line break: the send button is right there. */
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <InputGroupAddon align="inline-end" className="py-0 pr-0 has-[>button]:mr-0">
          <InputGroupButton
            size="icon-sm"
            variant="default"
            className={cn(
              'size-9 rounded-full transition-transform active:scale-[0.94] disabled:bg-raised disabled:text-muted-foreground disabled:opacity-100',
              internal ? 'bg-warn text-[#1d1606] hover:bg-warn/90' : 'bg-brand text-[var(--accent-ink)] hover:bg-brand/90',
            )}
            aria-label={internal ? 'บันทึก' : 'ส่งข้อความ'}
            title="Enter"
            disabled={!canSend}
            onClick={submit}
          >
            <SendHorizontal {...ICON} />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept=".csv,.xls,.xlsx,image/*"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: fileSize(f.size) }));
          setFiles((prev) => [...prev, ...picked]);
          e.target.value = '';
        }}
      />
      <p className="composer-hint">Enter เพื่อส่ง · Shift + Enter ขึ้นบรรทัดใหม่</p>
    </div>
  );
}

/* The reply or internal-note switch: one pill holds both, the chosen one is raised. */
const MODE_ITEM = 'pick h-7 rounded-full px-3 text-xs font-normal text-ink-2 hover:bg-transparent hover:text-foreground data-[state=on]:bg-picked data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:hover:bg-picked';
/* A file attached to a message, or waiting to be sent with one. */
const FILE_CHIP = 'h-7 max-w-full gap-1.5 rounded-md border-line-2 bg-card px-2 text-[13px] font-normal [&>svg]:size-3.5';

function Conversation({ inc }: { inc: Incident }) {
  const { role, toast } = useStore();
  const list = role === 'soc' ? inc.comments : inc.comments.filter((c) => !c.internal);
  return (
    <ActivityFrame inc={inc} label="สนทนา" count={list.length}>
      {list.length === 0 ? (
        <EmptyState title="ยังไม่มีข้อความในเคสนี้" className="px-4 py-8" />
      ) : (
        <div className="flex flex-col gap-2 pt-2">
          {list.map((c) => (
            <Item
              asChild
              key={c.id}
              variant="outline"
              className={cn(
                'gap-x-2 gap-y-0 rounded-lg px-4 py-3',
                c.side === 'customer' && 'border-transparent bg-brand-wash',
                c.internal && 'border-dashed border-line-2 bg-transparent',
              )}
            >
              <article>
                <ItemHeader className="justify-start gap-2 text-[13px] leading-5">
                  <ActorMark actor={c.author} />
                  <span className="font-medium">{c.author}</span>
                  <span className={SUB}>{c.internal ? 'ภายใน SOC' : c.side === 'customer' ? 'ลูกค้า' : 'SOC'}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{fmtTime(c.at)}</span>
                </ItemHeader>
                {/* Line breaks typed with Shift + Enter stay as written. */}
                {c.text && <p className="mt-1.5 basis-full whitespace-pre-line">{c.text}</p>}
                {c.attachments.map((a) => (
                  <Badge asChild variant="outline" key={a.name} className={cn(FILE_CHIP, 'mt-2 hover:bg-surface-2')}>
                    <button type="button" onClick={() => toast(`ดาวน์โหลด ${a.name} และบันทึกลงประวัติ`)}>
                      <Paperclip {...ICON_SM} />
                      <span className="truncate">{a.name}</span>
                      <span className="text-muted-foreground">{a.size}</span>
                    </button>
                  </Badge>
                ))}
              </article>
            </Item>
          ))}
        </div>
      )}
    </ActivityFrame>
  );
}

/* ---------- Send: PDF, encrypted per customer, to several departments ---------- */

function SendSheet({ inc, customer, onClose }: { inc: Incident; customer: Customer; onClose: () => void }) {
  const { me, updateIncident, toast, templates, rules, customers } = useStore();
  const [picked, setPicked] = useState(() => customer.departments.filter((d) => d.autoSend || d.id === inc.departmentId).map((d) => d.id));
  const autoReport = resolveTemplate('report', customer, inc.logSource, templates, rules, customers);
  const autoMail = resolveTemplate('email', customer, null, templates, rules, customers);
  const [reportId, setReportId] = useState(autoReport.template.id);
  const [mailId, setMailId] = useState(autoMail.template.id);
  const report = templates.find((t) => t.id === reportId) ?? autoReport.template;
  const mail = templates.find((t) => t.id === mailId) ?? autoMail.template;
  const [pdfReady, setPdfReady] = useState(inc.pdf === 'ready');
  const [sending, setSending] = useState(false);
  const manual = useRef(false);
  const rule = ENCRYPTION_RULES.find((r) => r.id === customer.encryption.rule);
  /* The mail's wording for this one send. Null means exactly what the template says. */
  const [custom, setCustom] = useState<{ subject: string; opening: string; closing: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const written = { subject: fill(mail.subject, inc, customer), opening: fill(mail.opening, inc, customer), closing: fill(mail.closing, inc, customer) };
  const text = custom ?? written;
  const edited = custom !== null && (custom.subject !== written.subject || custom.opening !== written.opening || custom.closing !== written.closing);
  const to = customer.departments.filter((d) => picked.includes(d.id)).flatMap((d) => d.contacts);
  const write = (patch: Partial<typeof written>) => setCustom({ ...text, ...patch });
  const backToTemplate = () => {
    setCustom(null);
    setEditing(false);
  };

  const send = () => {
    setSending(true);
    window.setTimeout(() => {
      const recipients = customer.departments.filter((d) => picked.includes(d.id)).map((d) => d.name);
      const at = Date.now();
      updateIncident(
        inc.id,
        (x) => ({
          ...x,
          pdf: 'ready',
          status: x.status === 'new' || x.status === 'investigating' ? 'sent' : x.status,
          sentAt: x.sentAt ?? at,
          deliveries: [
            ...x.deliveries,
            { at, by: me.name, recipients, file: `${x.id}.pdf`, encrypted: customer.encryption.enabled, manual: manual.current, reportTemplateId: report.id, emailTemplateId: mail.id, mailEdit: edited ? text : undefined },
          ],
        }),
        `ส่ง PDF ถึง ${recipients.join(', ')} · รายงาน ${report.name} · เมล ${mail.name}${edited ? ' แก้ข้อความเฉพาะครั้งนี้' : ''}`,
      );
      toast(`ส่งเคสถึง ${recipients.length} หน่วยงานแล้ว`);
      onClose();
    }, 600);
  };

  return (
    <Sheet
      title="ส่งเคสให้ลูกค้า"
      onClose={onClose}
      width={600}
      dirty={edited}
      footer={
        <>
          <Button size="lg" disabled={!picked.length || !pdfReady || sending || !text.subject.trim()} aria-busy={sending} onClick={send}>
            {sending ? <Loader2 {...ICON} className="animate-spin" /> : <Send {...ICON} />}
            ส่งถึง {picked.length} หน่วยงาน
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            ยกเลิก
          </Button>
        </>
      }
    >
      <TenantStrip customer={customer} />
      <div className="flex flex-col gap-4">
        <Field label="หน่วยงานที่รับ">
          <Choices>
            {customer.departments.map((d) => (
              <Choice
                key={d.id}
                checked={picked.includes(d.id)}
                onToggle={() => setPicked((list) => (list.includes(d.id) ? list.filter((v) => v !== d.id) : [...list, d.id]))}
                title={
                  <>
                    {d.name} <span className={SUB}>{d.type}</span>
                  </>
                }
                detail={<span className="block truncate">{d.contacts.map((c) => c.email).join(', ')}</span>}
              />
            ))}
          </Choices>
        </Field>

        <div className="grid gap-3 md:grid-cols-2">
          <TemplatePick label="Template รายงาน" kind="report" value={reportId} auto={autoReport} onChange={setReportId} />
          <TemplatePick
            label="Template เมล"
            kind="email"
            value={mailId}
            auto={autoMail}
            onChange={(id) => {
              setMailId(id);
              backToTemplate();
            }}
          />
        </div>
        <p className={SUB}>
          ระบบเลือกตามกติกาที่หน้า Template ถ้าลูกค้านี้ต้องใช้ตัวอื่นเป็นประจำ{' '}
          <Button variant="link" size="inline" asChild>
            <a href="#/templates">ตั้งกติกาที่หน้า Template</a>
          </Button>
        </p>

        <Field label="ไฟล์แนบ">
          {pdfReady ? (
            <Item variant="outline" size="sm" className="flex-nowrap gap-2 rounded-lg border-line-2 bg-card px-3 py-2.5">
              <ItemMedia>
                <FileLock2 {...ICON} className="text-muted-foreground" />
              </ItemMedia>
              <ItemContent className="flex-row flex-wrap items-baseline gap-x-2 gap-y-0">
                <span className="font-mono text-[13px]">{inc.id}.pdf</span>
                <span className={SUB}>{customer.encryption.enabled ? `เข้ารหัส AES-256 ตามกติกา ${rule?.label}` : 'ลูกค้านี้ไม่ได้กำหนดการเข้ารหัส'}</span>
              </ItemContent>
            </Item>
          ) : (
            <Alert variant="warning">
              <AlertTriangle />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>Flow สร้าง PDF ไม่สำเร็จ ยังไม่ได้ผูก Template</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    manual.current = true;
                    setPdfReady(true);
                    updateIncident(inc.id, (x) => ({ ...x, pdf: 'ready' }), `สร้าง PDF และเข้ารหัสด้วยมือ ใช้ ${report.name}`);
                  }}
                >
                  สร้าง PDF และเข้ารหัส
                </Button>
              </AlertDescription>
            </Alert>
          )}
        </Field>

        {/* The mail as the customer will receive it: sender, recipients, subject, body, attachment.
            The button on its top right opens the wording for this one send; the template stays as it is. */}
        <FieldRoot aria-labelledby={`mail-${inc.id}`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <FieldTitle className="text-[13px] leading-5 text-ink-2" id={`mail-${inc.id}`}>
              ตัวอย่างเมล
            </FieldTitle>
            {edited && <Pill tone="amber">แก้เฉพาะครั้งนี้</Pill>}
            {edited && (
              <Button variant="link" size="inline" onClick={backToTemplate}>
                คืนตาม template
              </Button>
            )}
            <Button variant="outline" size="sm" className="ml-auto" aria-pressed={editing} onClick={() => (editing ? setEditing(false) : (setCustom(text), setEditing(true)))}>
              {editing ? <Check {...ICON_SM} /> : <Pencil {...ICON_SM} className="text-muted-foreground" />}
              {editing ? 'เสร็จ' : 'แก้ไข'}
            </Button>
          </div>
          <article className={`paper mailmsg ${editing ? 'is-editing' : ''}`} aria-labelledby={`mail-${inc.id}`}>
            <dl className="mailmsg-head">
              <div>
                <dt>จาก</dt>
                <dd>
                  {SOC_MAILBOX.name} <span className="muted">{SOC_MAILBOX.email}</span>
                </dd>
              </div>
              <div>
                <dt>ถึง</dt>
                <dd>
                  {to.length ? (
                    <span className="mailmsg-to">
                      {to.map((c) => (
                        <span key={c.email} className="mailmsg-addr" title={c.name}>
                          {c.email}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="text-bad">ยังไม่ได้เลือกหน่วยงานที่รับ</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>เรื่อง</dt>
                <dd>{editing ? <Input aria-label="หัวเรื่องเมล" value={text.subject} onChange={(e) => write({ subject: e.target.value })} /> : <b className="mailmsg-subject">{text.subject}</b>}</dd>
              </div>
            </dl>
            <div className="mailmsg-body">
              {editing ? <Textarea aria-label="ข้อความเปิด" rows={3} value={text.opening} onChange={(e) => write({ opening: e.target.value })} /> : text.opening && <p className="mail-text">{text.opening}</p>}
              {mail.includeReport ? <ReportTable report={report} inc={inc} /> : <p className={SUB}>รายละเอียดอยู่ใน PDF ที่แนบ</p>}
              {editing ? <Textarea aria-label="ข้อความปิดท้าย" rows={2} value={text.closing} onChange={(e) => write({ closing: e.target.value })} /> : text.closing && <p className="mail-text">{text.closing}</p>}
            </div>
            {pdfReady && (
              <div className="mailmsg-attach">
                <span className="mailmsg-file">
                  <FileLock2 {...ICON_SM} />
                  <span className="mono">{inc.id}.pdf</span>
                  <span className="muted">{customer.encryption.enabled ? 'PDF เข้ารหัส' : 'PDF'}</span>
                </span>
              </div>
            )}
          </article>
        </FieldRoot>
      </div>
    </Sheet>
  );
}

/* Shows the template the rules chose and why; a change applies to this send only. */
function TemplatePick({ label, kind, value, auto, onChange }: { label: string; kind: 'report' | 'email'; value: string; auto: Resolved; onChange: (id: string) => void }) {
  const { templates } = useStore();
  const changed = value !== auto.template.id;
  return (
    <Field
      label={label}
      hint={
        changed ? (
          <>
            เปลี่ยนเฉพาะครั้งนี้ ระบบเลือกไว้ {auto.template.name}{' '}
            <Button variant="link" size="inline" onClick={() => onChange(auto.template.id)}>
              ใช้ตามกติกา
            </Button>
          </>
        ) : (
          auto.reason
        )
      }
    >
      <NativeSelect wrapperClassName="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        {templates
          .filter((t) => t.kind === kind)
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.id === auto.template.id ? ' (ตามกติกา)' : ''}
            </option>
          ))}
      </NativeSelect>
    </Field>
  );
}

/* ---------- Close: the draft is ready, a person checks it and decides ---------- */

function ResolveModal({ inc, iocValues, onClose, onResolved }: { inc: Incident; iocValues: string[]; onClose: () => void; onResolved: () => void }) {
  const { me, updateIncident, addIocs, toast, customerOf } = useStore();
  const sop = SOPS[inc.kind];
  const drafted = inc.aiState === 'ok' || inc.sopApplied;
  const [initialSummary] = useState(drafted ? `${sop.analysis} ${sop.recommendation}` : '');
  const [summary, setSummary] = useState(initialSummary);
  const [outcome, setOutcome] = useState('True Positive');
  const notInIoc = inc.groups.flatMap((g) => g.items).filter((f) => f.ioc && f.value !== null && !iocValues.includes(f.value));
  const [closeOnSiem, setCloseOnSiem] = useState(inc.logSource === 'Securonix');
  const [pushIoc, setPushIoc] = useState(false);
  const [tellCustomer, setTellCustomer] = useState(inc.sentAt !== null);
  const missing = inc.groups.flatMap((g) => g.items).filter((f) => f.value === null).length;

  const warning = !inc.sentAt
    ? 'เคสนี้ยังไม่เคยส่งให้ลูกค้า ปิดตอนนี้จะไม่มีค่า MTTD และลูกค้าจะไม่ได้รับรายงาน'
    : inc.status === 'waiting'
      ? 'ลูกค้ายังไม่ตอบ การปิดเคสจะหยุดรอทันที ลูกค้ายังตอบกลับในเคสได้'
      : missing > 0
        ? `ข้อมูลยังขาด ${missing} field รายงานจะแสดงว่าไม่มีข้อมูล`
        : null;

  const confirm = () => {
    const before = inc;
    const now = Date.now();
    const parts = [`ปิดเคส ผล ${outcome}`, closeOnSiem ? `ปิดบน Securonix ด้วย Token ของ ${me.name}` : '', pushIoc ? `ส่ง ${notInIoc.length} ค่าเข้า IoC` : ''].filter(Boolean);
    updateIncident(
      inc.id,
      (x) => ({
        ...withStatus(x, 'closed', now),
        closedAt: now,
        comments: tellCustomer && summary.trim() ? [...x.comments, { id: `${x.id}-c${x.comments.length}-${now}`, author: me.name, side: 'soc' as const, internal: false, at: now, text: `สรุปการปิดเคส: ${summary.trim()}`, attachments: [] }] : x.comments,
      }),
      parts.join(' และ'),
    );
    if (pushIoc) addIocs(notInIoc.map((f) => ({ type: f.ioc as IocType, value: f.value as string, customerId: inc.customerId, incidentId: inc.id, by: me.name, at: now })));
    /* Values already written to IoC cannot be pulled back by the toast, so no undo then. */
    toast('ปิดเคสแล้ว', pushIoc ? undefined : () => updateIncident(inc.id, () => before));
    onResolved();
  };

  return (
    <Modal
      dirty={summary.trim() !== initialSummary.trim()}
      title={`ปิดเคส ${inc.id}`}
      subtitle={drafted ? `ร่างสรุปจาก ${inc.sopApplied ? sop.id : 'AI'} แก้ไขได้ก่อนปิดเคส` : 'ยังไม่มีผลวิเคราะห์ กรอกสรุปการปิดเคส'}
      icon={
        <IconTile tone="accent">
          <CheckCircle2 {...ICON} />
        </IconTile>
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="lg" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button size="lg" onClick={confirm}>
            ปิดเคสและบันทึกสรุป
          </Button>
        </>
      }
    >
      <TenantStrip customer={customerOf(inc.customerId)} />
      <Field label="เกิดอะไรขึ้น">
        <Textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </Field>
      <Field label="ผลสรุป">
        <NativeSelect wrapperClassName="w-full" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option>True Positive</option>
          <option>False Positive</option>
          <option>Benign</option>
        </NativeSelect>
      </Field>
      <Field label="สิ่งที่ทำต่อ">
        <Choices>
          <Choice checked={closeOnSiem} onToggle={() => setCloseOnSiem(!closeOnSiem)} title="ปิดเคสบน Securonix ด้วย" detail={`ใช้ Token ของ ${me.name} และบันทึกชื่อผู้ใช้บน IM2`} />
          <Choice checked={tellCustomer} onToggle={() => setTellCustomer(!tellCustomer)} title="แจ้งสรุปให้ลูกค้าในสนทนา" detail="ใช้ข้อความจากช่อง เกิดอะไรขึ้น" />
          {notInIoc.length > 0 && <Choice checked={pushIoc} onToggle={() => setPushIoc(!pushIoc)} title="ส่งตัวบ่งชี้เข้า IoC" detail={notInIoc.map((f) => f.label).join(', ')} />}
        </Choices>
      </Field>
      {warning && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      )}
    </Modal>
  );
}

function IsolateSheet({
  inc,
  customer,
  preset,
  existing,
  onClose,
  onConfirm,
}: {
  inc: Incident;
  customer: Customer;
  preset: string[];
  existing: string[];
  onClose: () => void;
  onConfirm: (items: { type: IocType; value: string }[]) => void;
}) {
  const candidates = inc.groups.flatMap((g) => g.items).filter((f) => f.ioc && f.value !== null);
  const [picked, setPicked] = useState<string[]>(preset);
  const available = candidates.filter((f) => !existing.includes(f.value as string));

  return (
    <Sheet
      title="Isolate"
      onClose={onClose}
      width={520}
      footer={
        <>
          <Button size="lg"
            disabled={!picked.length}
            onClick={() => onConfirm(available.filter((f) => picked.includes(f.value as string)).map((f) => ({ type: f.ioc as IocType, value: f.value as string })))}
          >
            <ShieldOff {...ICON} />
            ส่งเข้า IoC {picked.length || ''}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            ยกเลิก
          </Button>
        </>
      }
    >
      <TenantStrip customer={customer} />
      <p className="text-ink-2">ค่าที่เลือกจะถูกส่งไปเก็บใน IoC ของลูกค้ารายนี้ และบันทึกลงประวัติเคส</p>
      <Choices>
        {candidates.map((f) => {
          const value = f.value as string;
          const done = existing.includes(value);
          return (
            <Choice
              key={f.key}
              disabled={done}
              checked={done || picked.includes(value)}
              onToggle={() => setPicked((list) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]))}
              title={
                <>
                  {f.label}{' '}
                  <span className={SUB}>
                    {f.ioc}
                    {done ? ' · อยู่ใน IoC แล้ว' : ''}
                  </span>
                </>
              }
              detail={<span className="block truncate font-mono text-[13px]">{value}</span>}
            />
          );
        })}
      </Choices>
    </Sheet>
  );
}

/* ---------- Checkbox lists: one bordered box, a hairline between the rows, the whole row is the label ---------- */

function Choices({ children }: { children: ReactNode }) {
  return (
    <ItemGroup className="overflow-hidden rounded-lg border border-line-2 bg-card">
      {Children.toArray(children).map((row, i) => (
        <div role="listitem" key={isValidElement(row) && row.key !== null ? row.key : i}>
          {i > 0 && <ItemSeparator />}
          {row}
        </div>
      ))}
    </ItemGroup>
  );
}

function Choice({ checked, onToggle, title, detail, disabled = false }: { checked: boolean; onToggle: () => void; title: ReactNode; detail: ReactNode; disabled?: boolean }) {
  return (
    <Item asChild size="sm" className="cursor-pointer flex-nowrap gap-3 rounded-none border-0 px-3.5 py-2.5 hover:bg-surface-2 has-disabled:cursor-default has-disabled:hover:bg-transparent">
      <label>
        <Checkbox disabled={disabled} checked={checked} onCheckedChange={onToggle} />
        <ItemContent className="min-w-0 gap-0">
          <ItemTitle className="w-full leading-5 font-normal">
            <span>{title}</span>
          </ItemTitle>
          <ItemDescription className="line-clamp-none text-xs leading-[18px]">{detail}</ItemDescription>
        </ItemContent>
      </label>
    </Item>
  );
}
