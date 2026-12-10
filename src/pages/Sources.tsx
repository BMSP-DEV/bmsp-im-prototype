import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ClipboardPaste, Plus, Search, Timer } from 'lucide-react';
import { flowOpen } from '../flows';
import { hasOpenLayer, isTyping, lettersOff, useMemory, useNow } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { sourcesToHandle, sourceStatus } from '../sources';
import { EmptyState, ICON, Keycap, Popover } from '../ui';
import type { LogSource, UnmappedGroup } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { BindSheet } from './sources/BindSheet';
import { Board, CustomerLine } from './sources/Board';
import { DismissedDetail, GroupDetail } from './sources/GroupDetail';
import { customerRows, matches, matchSource, MAX_H, queueRows, srcKey, thresholdProblem, BAND, type Dismissed, type Row, type Tab, type Win } from './sources/model';
import { PasteSheet } from './sources/PasteSheet';
import { GroupCard, SourceCard } from './sources/Queue';
import { SourceDetail, type SourceActions } from './sources/SourceDetail';
import { SourceSheet } from './sources/SourceSheet';

/* Log Source: are the customers' devices still sending to Securonix. Two tabs over one list pane. ต้องจัดการ is a work
   queue for the shift, cleared one decision at a time like Flow Status, and its number is the sidebar's. ลูกค้า is one
   customer's logging at a time: the day's volume, 30 days, and every source by hour on navy. A source opens the same
   detail in both, and its customer's name crosses from one tab to the other. */

const TABS: { id: Tab; label: string; short: string }[] = [
  { id: 'todo', label: 'ต้องจัดการ: หยุดส่งหรือยังไม่เคยได้รับและยังไม่ได้แจ้งลูกค้า กับ resource group ที่ยังไม่ได้ผูก', short: 'ต้องจัดการ' },
  { id: 'customers', label: 'ลูกค้า: ปริมาณ log และแผนที่ source รายชั่วโมงของแต่ละลูกค้า', short: 'ลูกค้า' },
];

type SheetState = { kind: 'add'; customerId: string | null } | { kind: 'edit'; s: LogSource } | { kind: 'paste'; customerId: string | null } | { kind: 'bind'; g: UnmappedGroup } | null;

export function SourcesPage() {
  const store = useStore();
  const { sources, unmappedGroups, dismissedGroups, silenceH, customers, scope, customerOf, flowItems, toast, can } = store;
  const canEdit = can('sources', 'edit');
  const canManage = can('sources', 'manage');
  const now = useNow(30_000);
  /* Kept in memory under sources:, so leaving the page and coming back keeps the place. Another page can open a card
     by setting sources:tab to 'todo' and sources:sel to its key (src:<id> or grp:<resource group>). */
  const [tab, setTab] = useMemory<Tab>('sources:tab', 'todo');
  const [text, setText] = useMemory('sources:text', '');
  const [sel, setSel] = useMemory<string | null>('sources:sel', null);
  const [cust, setCust] = useMemory<string | null>('sources:cust', null);
  const [srcId, setSrcId] = useMemory<string | null>('sources:src', null);
  const [day, setDay] = useMemory<number | null>('sources:day', null);
  const [win, setWin] = useMemory<Win>('sources:win', 'live');
  const [phoneDetail, setPhoneDetail] = useState(false);
  const [sheet, setSheet] = useState<SheetState>(null);
  /* Where the picked card sat. When an action takes it out of its place, the card that slides in is picked. */
  const lastIndex = useRef(0);

  const query = text.trim().toLowerCase();
  const handle = sourcesToHandle(sources, unmappedGroups, silenceH, now);

  /* ---------- ต้องจัดการ ---------- */
  const queue = useMemo(() => queueRows(sources, unmappedGroups, dismissedGroups as Dismissed[], silenceH, now), [sources, unmappedGroups, dismissedGroups, silenceH, now]);
  const rows = queue.filter((r) => matches(r, query, customerOf));
  const found = rows.findIndex((r) => r.key === sel);
  const current: Row | undefined = found >= 0 ? rows[found] : rows[Math.min(lastIndex.current, rows.length - 1)];

  useEffect(() => {
    if (tab !== 'todo') return;
    if (found >= 0) lastIndex.current = found;
    else if (current) setSel(current.key);
  });

  useEffect(() => {
    if (tab === 'todo' && current) document.getElementById(`card-${current.key}`)?.scrollIntoView({ block: 'nearest' });
  }, [tab, current?.key]);

  /* ---------- ลูกค้า ---------- */
  const inView = useMemo(() => (scope ? customers.filter((c) => scope.includes(c.id)) : customers), [customers, scope]);
  const custAll = useMemo(() => customerRows(inView, sources, silenceH, now), [inView, sources, silenceH, now]);
  const custRows = custAll.filter((r) => !query || r.customer.name.toLowerCase().includes(query) || r.sources.some((s) => matchSource(s, query)));
  const custRow = custRows.find((r) => r.customer.id === cust) ?? custRows[0];

  const pickCustomer = (id: string) => {
    setCust(id);
    setSrcId(null);
    setPhoneDetail(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff()) return;
      if (e.code !== 'KeyJ' && e.code !== 'KeyK') return;
      const step = e.code === 'KeyJ' ? 1 : -1;
      if (tab === 'todo') {
        const next = rows[Math.max(0, Math.min(rows.length - 1, (current ? rows.indexOf(current) : -1) + step))];
        if (next) setSel(next.key);
      } else {
        const next = custRows[Math.max(0, Math.min(custRows.length - 1, (custRow ? custRows.indexOf(custRow) : -1) + step))];
        if (next) {
          setCust(next.customer.id);
          setSrcId(null);
          document.getElementById(`cust-${next.customer.id}`)?.scrollIntoView({ block: 'nearest' });
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  /* ---------- Crossing between the tabs ---------- */
  const showInCustomers = (s: LogSource) => {
    if (query && !matchSource(s, query)) setText('');
    setTab('customers');
    setCust(s.customerId);
    setSrcId(s.id);
    setWin('live');
    setPhoneDetail(true);
  };
  const showInQueue = (s: LogSource) => {
    const row = queue.find((r) => r.key === srcKey(s.id));
    if (row && !matches(row, query, customerOf)) setText('');
    setTab('todo');
    setSel(srcKey(s.id));
    setPhoneDetail(true);
  };

  const actsFor = (s: LogSource, inQueue: boolean): SourceActions => ({
    notice: canEdit ? (note) => {
      /* Telling the customer moves the card down to the follow-up band, so the queue hands over to the next one. */
      if (inQueue && note !== null && current) {
        lastIndex.current = rows.indexOf(current);
        setSel(null);
      }
      const undo = store.noticeSource(s.id, note);
      toast(note === null ? `ยกเลิกการแจ้งของ ${s.host} แล้ว กลับไปอยู่ในต้องจัดการ` : `บันทึกว่าแจ้ง ${customerOf(s.customerId).name} แล้ว ${s.host} ย้ายไปรอ log กลับมา`, undo);
    } : undefined,
    watch: canEdit ? (on, note) => {
      const undo = store.setSourceWatch(s.id, on, note);
      toast(on ? `กลับมาเฝ้า ${s.host} แล้ว` : `ไม่เฝ้า ${s.host} แล้ว ยังอยู่ในรายการพร้อมประวัติ`, undo);
    } : undefined,
    edit: canEdit ? () => setSheet({ kind: 'edit', s }) : undefined,
    /* Asked first in the detail: the history goes with it and there is no undo. */
    remove: canManage ? () => {
      store.removeSources([s.id]);
      if (!inQueue) setSrcId(null);
      toast(`ลบ ${s.host} พร้อมประวัติแล้ว`);
    } : undefined,
    showCustomer: inQueue ? () => showInCustomers(s) : undefined,
    showQueue: !inQueue && queue.some((r) => r.key === srcKey(s.id)) ? () => showInQueue(s) : undefined,
  });

  const onSaved = (id: string) => {
    if (tab === 'todo') {
      setText('');
      setSel(srcKey(id));
    } else setSrcId(id);
  };

  const sheetCustomer = tab === 'customers' ? (custRow?.customer.id ?? null) : null;
  const told = rows.filter((r) => r.band === 'told').length;

  return (
    <>
      <PageBar title="Log Source" meta={<span className="ml-1 font-mono text-sm text-muted-foreground max-sm:hidden" title="source ในรายการทั้งหมด">{sources.length}</span>}>
        <ThresholdButton />
        {canEdit && (
          <>
            <Button
              variant="outline"
              aria-label="วางหลายแถวจาก Excel"
              title="วางหลายแถวจาก Excel"
              className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11"
              onClick={() => setSheet({ kind: 'paste', customerId: sheetCustomer })}
            >
              <ClipboardPaste {...ICON} className="muted" />
              <span className="max-sm:hidden">วางหลายแถว</span>
            </Button>
            <Button
              variant="outline"
              aria-label="เพิ่ม source"
              title="เพิ่ม source"
              className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11"
              onClick={() => setSheet({ kind: 'add', customerId: sheetCustomer })}
            >
              <Plus {...ICON} />
              <span className="max-sm:hidden">เพิ่ม source</span>
            </Button>
          </>
        )}
      </PageBar>

      <p className="flex-none border-b px-4 py-1.5 text-[13px] leading-5 text-ink-2">
        Log Source คืออุปกรณ์ของลูกค้าส่ง log เข้า Securonix ส่วน{' '}
        <a href="#/flow" className="text-brand underline-offset-4 hover:underline">
          Flow Status
        </a>{' '}
        คือ IM2 อ่าน detection จาก Securonix ต่อ อุปกรณ์ที่หยุดส่งจึงไม่มี alert ให้อ่าน และไม่มีใครรู้
      </p>

      <div className={cn('work', phoneDetail && 'has-case')}>
        <Card variant="pane" role="region" aria-label="รายการ Log Source" className="queue min-h-0 gap-0 overflow-hidden border-r py-0 max-md:border-r-0 max-md:in-[.has-case]:hidden">
          <h2 className="visually-hidden">{TABS.find((t) => t.id === tab)?.label}</h2>
          <TabsRoot
            value={tab}
            onValueChange={(v) => {
              setTab(v as Tab);
              setPhoneDetail(false);
            }}
            className="flex-none gap-0"
          >
            <TabsList variant="line" aria-label="มุมมอง" className="w-full justify-start gap-0 rounded-none border-b p-0 pr-1 pl-2 group-data-[orientation=horizontal]/tabs:h-auto">
              {TABS.map((t) => {
                const count = t.id === 'todo' ? handle : custAll.length;
                const tone = t.id === 'todo' && count > 0 ? (queue.some((r) => r.band === 'silent') ? 'text-bad' : 'text-warn') : 'text-foreground';
                return (
                  <TabsTrigger
                    key={t.id}
                    value={t.id}
                    id={`src-tab-${t.id}`}
                    aria-controls="src-panel"
                    title={`${t.label}: ${count}`}
                    className="h-auto min-w-0 flex-[1_1_auto] flex-col items-start justify-start gap-0.5 rounded-none px-2 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-2 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] pointer-coarse:min-h-11"
                  >
                    <b className={cn('font-mono text-xl leading-6 font-medium', tone)} data-count={t.id}>
                      {count}
                    </b>
                    <span className="max-w-full truncate text-xs leading-4">{t.short}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </TabsRoot>

          <div className="flex-none border-b px-4 py-2" role="search">
            <label className="sr-only" htmlFor="src-text">
              ค้นหาลูกค้า host IP resource group หรือชื่อ Log Source
            </label>
            <InputGroup className="h-8 pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="src-text" placeholder="ค้นหาลูกค้า host IP resource group" value={text} onChange={(e) => setText(e.target.value)} />
            </InputGroup>
          </div>

          <div id="src-panel" role="tabpanel" aria-labelledby={`src-tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
            {tab === 'todo' ? (
              <>
                <ul className="queue-list">
                  {rows.map((r, index) => {
                    const band = BAND[r.band];
                    return (
                      <Fragment key={r.key}>
                        {(index === 0 || rows[index - 1].band !== r.band) && (
                          <li className={cn('band', band.tone)}>
                            <span className="min-w-0 truncate">{band.label}</span>
                            <span className="num" title={band.counted ? undefined : 'ไม่นับในต้องจัดการ'}>
                              {rows.filter((x) => x.band === r.band).length}
                              {!band.counted && ' · ไม่นับ'}
                            </span>
                          </li>
                        )}
                        <li>
                          {r.kind === 'source' ? (
                            <SourceCard
                              id={`card-${r.key}`}
                              s={r.s}
                              st={r.st}
                              now={now}
                              customer={customerOf(r.s.customerId).name}
                              selected={r === current}
                              onOpen={() => {
                                setSel(r.key);
                                setPhoneDetail(true);
                              }}
                            />
                          ) : (
                            <GroupCard
                              id={`card-${r.key}`}
                              g={r.g}
                              dismissed={r.kind === 'dismissed'}
                              alerts={flowItems.filter((x) => x.resourceGroup === r.g.resourceGroup && flowOpen(x)).length}
                              now={now}
                              customer={r.g.customerId ? customerOf(r.g.customerId).name : null}
                              selected={r === current}
                              onOpen={() => {
                                setSel(r.key);
                                setPhoneDetail(true);
                              }}
                            />
                          )}
                        </li>
                      </Fragment>
                    );
                  })}
                </ul>
                {rows.length === 0 && (
                  <EmptyState title={query ? `ไม่พบรายการที่ตรงกับ “${text.trim()}”` : 'ไม่มีอะไรต้องจัดการ'}>
                    {query ? (
                      <Button variant="link" size="inline" onClick={() => setText('')}>
                        ล้างคำค้น
                      </Button>
                    ) : (
                      <span className="text-[13px] text-muted-foreground">ทุก source ที่เฝ้าส่ง log อยู่ หรือแจ้งลูกค้าแล้ว และไม่มี group ที่ยังไม่ได้ผูก</span>
                    )}
                  </EmptyState>
                )}
              </>
            ) : (
              <div className="min-h-0 flex-1 overflow-auto">
                <ul className="flex flex-col">
                  {custRows.map((r) => (
                    <li key={r.customer.id}>
                      <CustomerLine r={r} on={r === custRow} onOpen={() => pickCustomer(r.customer.id)} />
                    </li>
                  ))}
                </ul>
                {custRows.length === 0 && (
                  <EmptyState title={`ไม่พบลูกค้าที่ตรงกับ “${text.trim()}”`}>
                    <Button variant="link" size="inline" onClick={() => setText('')}>
                      ล้างคำค้น
                    </Button>
                  </EmptyState>
                )}
              </div>
            )}
          </div>

          <footer className="queue-foot">
            <span>
              <Keycap>J</Keycap>
              <Keycap>K</Keycap> เลื่อน
            </span>
            {tab === 'todo' && told > 0 && <span className="ml-auto">แจ้งลูกค้าแล้ว {told} ไม่นับในต้องจัดการ</span>}
          </footer>
        </Card>

        <section className="case-pane" aria-label="รายละเอียด">
          {tab === 'todo' ? (
            current?.kind === 'source' ? (
              <SourceDetail key={current.key} s={current.s} st={current.st} now={now} act={actsFor(current.s, true)} onBack={() => setPhoneDetail(false)} />
            ) : current?.kind === 'group' ? (
              <GroupDetail
                key={current.key}
                g={current.g}
                now={now}
                onBind={canEdit ? () => setSheet({ kind: 'bind', g: current.g }) : undefined}
                onDismiss={
                  canEdit
                    ? (note) => {
                        const undo = store.dismissGroup(current.g.resourceGroup, note);
                        toast(`ปล่อย ${current.g.resourceGroup} ไปแล้ว ไม่ใช่ของลูกค้า`, undo);
                      }
                    : undefined
                }
                onBack={() => setPhoneDetail(false)}
              />
            ) : current?.kind === 'dismissed' ? (
              <DismissedDetail key={current.key} g={current.g} onBack={() => setPhoneDetail(false)} />
            ) : (
              <EmptyState title={query ? 'เลือกรายการจากรายการทางซ้าย' : 'ไม่มีอะไรต้องจัดการ'} />
            )
          ) : custRow ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={() => setPhoneDetail(false)}>
                <ArrowLeft {...ICON} />
                กลับไปรายชื่อลูกค้า
              </Button>
              <Board
                key={custRow.customer.id}
                r={custRow}
                now={now}
                query={query}
                day={day}
                setDay={setDay}
                win={win}
                setWin={setWin}
                srcId={srcId}
                setSrcId={setSrcId}
                onAdd={canEdit ? () => setSheet({ kind: 'add', customerId: custRow.customer.id }) : undefined}
                detail={(s) => <SourceDetail key={s.id} s={s} st={sourceStatus(s, silenceH, now)} now={now} act={actsFor(s, false)} compact onClose={() => setSrcId(null)} />}
              />
            </div>
          ) : (
            <EmptyState title="เลือกลูกค้าจากรายการ" />
          )}
        </section>
      </div>

      {sheet?.kind === 'add' && <SourceSheet source={null} customerId={sheet.customerId} onClose={() => setSheet(null)} onSaved={onSaved} />}
      {sheet?.kind === 'edit' && <SourceSheet source={sheet.s} onClose={() => setSheet(null)} onSaved={onSaved} />}
      {sheet?.kind === 'paste' && <PasteSheet customerId={sheet.customerId} onClose={() => setSheet(null)} onSaved={(ids) => ids[0] && onSaved(ids[0])} />}
      {sheet?.kind === 'bind' && <BindSheet g={sheet.g} onClose={() => setSheet(null)} onSaved={() => undefined} />}
    </>
  );
}

/* The default threshold, with what it would change before it is saved: a number that moves sources between states. */
function ThresholdButton() {
  const { silenceH, sources, unmappedGroups, setSilenceH, toast, can } = useStore();
  const label = (
    <>
      <Timer {...ICON} className="muted" />
      <span className="max-sm:hidden">เกณฑ์หยุดส่ง</span> <span className="font-mono">{silenceH}</span> ชม.
    </>
  );
  const title = 'ไม่มี log นานเท่านี้จึงนับว่าหยุดส่ง ใช้กับ source ที่ไม่ได้ตั้งเกณฑ์ของตัวเอง';
  if (!can('sources', 'manage'))
    return (
      <span className="inline-flex items-center gap-1.5 px-1 text-sm text-ink-2" title={title}>
        {label}
      </span>
    );
  return (
    <Popover
      align="right"
      width={340}
      trigger={
        <Button variant="outline" aria-label={`เกณฑ์หยุดส่ง ${silenceH} ชม.`} title={title} className="max-sm:px-2.5 pointer-coarse:min-h-11">
          {label}
        </Button>
      }
    >
      {(close) => (
        <ThresholdForm
          current={silenceH}
          sources={sources}
          groups={unmappedGroups}
          onCancel={close}
          onSave={(h) => {
            close();
            toast(`ตั้งเกณฑ์หยุดส่งเป็น ${h} ชม. แล้ว`, setSilenceH(h));
          }}
        />
      )}
    </Popover>
  );
}

function ThresholdForm({ current, sources, groups, onCancel, onSave }: { current: number; sources: LogSource[]; groups: UnmappedGroup[]; onCancel: () => void; onSave: (h: number) => void }) {
  const [value, setValue] = useState(String(current));
  const problem = value.trim() ? thresholdProblem(value) : `ใส่จำนวนชั่วโมงเต็ม 1 ถึง ${MAX_H}`;
  const h = Number(value);
  const now = Date.now();
  const silentAt = (x: number) => sources.filter((s) => s.thresholdH === null && sourceStatus(s, x, now).status === 'silent').length;
  const own = sources.filter((s) => s.thresholdH !== null).length;
  return (
    <form
      className="flex flex-col gap-2 p-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && h !== current) onSave(h);
      }}
    >
      <label htmlFor="src-threshold" className="text-[13px] leading-5 font-medium text-ink-2">
        เกณฑ์หยุดส่งเริ่มต้น (ชม.)
      </label>
      <Input id="src-threshold" autoFocus className="w-28 font-mono" inputMode="numeric" value={value} aria-invalid={!!problem} onChange={(e) => setValue(e.target.value)} />
      <p className={cn('text-xs leading-[18px]', problem ? 'text-bad' : 'text-muted-foreground')} aria-live="polite">
        {problem ??
          (h === current
            ? `ไม่มี log นานกว่านี้นับว่าหยุดส่ง · ${own} source ใช้เกณฑ์หยุดส่งของตัวเองและไม่เปลี่ยนตาม`
            : `หยุดส่ง ${silentAt(current)} → ${silentAt(h)} source · ต้องจัดการ ${sourcesToHandle(sources, groups, current, now)} → ${sourcesToHandle(sources, groups, h, now)}`)}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" size="sm" disabled={!!problem || h === current}>
          ตั้งเกณฑ์
        </Button>
      </div>
    </form>
  );
}
