import { Fragment, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Ban, Clock, KeyRound, Lock, LockOpen, LogOut, MailPlus, RotateCcw, Search, Send, ShieldCheck, TriangleAlert, UserRoundX } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ACCOUNT_STATE_LABEL, accessLabel, accessProblem, accountState, AUTH_EVENT_LABEL, authEventTone, canManageAccounts, DORMANT_DAYS, isDormant, KEYCLOAK_ACCOUNT_URL, placeOf, ROLE_SIDE_LABEL, type AccountState } from '../../accounts';
import { fmtAge, fmtDateTime, fmtTime, hasOpenLayer, isTyping, lettersOff, replaceRoute, useMemory, useNow } from '../../lib';
import { useStore, type Done } from '../../store';
import { EmptyState, Field, Keycap, Modal, MultiMenu, ON, Sheet } from '../../ui';
import type { Account, AccountRole, AccountSession, RoleSide } from '../../types';
import { ago, CustomerPicker, customerNames, Fact, fmtCountdown, fmtWhen, LINK, NOTE, PersonCell, Refusal, roleOf, Section, StateTag, TOUCH } from './shared';

type Band = 'todo' | RoleSide;
const BAND_LABEL: Record<Band, string> = { todo: 'ต้องจัดการ', soc: ROLE_SIDE_LABEL.soc, customer: ROLE_SIDE_LABEL.customer };
const needsHand = (s: AccountState) => s === 'locked' || s === 'invite-expired';
type StateFilter = AccountState | 'dormant';
const STATE_FILTERS: StateFilter[] = ['locked', 'invite-expired', 'invited', 'setup-2fa', 'active', 'dormant', 'suspended'];
const DORMANT_LABEL = `ไม่ได้เข้าเกิน ${DORMANT_DAYS} วัน`;

export function PeopleTab({ pick, canEdit, onShowLog, onShowRole, invite, setInvite }: { pick?: string; canEdit: boolean; onShowLog: (accountId: string) => void; onShowRole: (roleId: string) => void; invite: boolean; setInvite: (open: boolean) => void }) {
  const { accounts, roles, customers } = useStore();
  const now = useNow(5000);
  const [text, setText] = useMemory('accounts:text', '');
  const [states, setStates] = useMemory<string[]>('accounts:states', []);
  const [roleIds, setRoleIds] = useMemory<string[]>('accounts:roles', []);
  const [todoOnly, setTodoOnly] = useMemory('accounts:todo', false);
  const [sel, setSel] = useMemory<string | null>('accounts:sel', null);
  const [phoneDetail, setPhoneDetail] = useState(false);

  const all = useMemo(
    () =>
      accounts
        .map((a) => {
          const state = accountState(a, now);
          const role = roleOf(roles, a.roleId);
          const band: Band = needsHand(state) ? 'todo' : (role?.side ?? 'soc');
          return { a, state, role, band, dormant: isDormant(a, now) };
        })
        .sort((x, y) => x.a.name.localeCompare(y.a.name, 'th')),
    [accounts, roles, now],
  );
  const todo = all.filter((r) => r.band === 'todo').length;
  const query = text.trim().toLowerCase();
  const rows = all.filter((r) => {
    if (todoOnly && r.band !== 'todo') return false;
    if (states.length && !states.includes(r.state) && !(r.dormant && states.includes('dormant'))) return false;
    if (roleIds.length && !roleIds.includes(r.a.roleId)) return false;
    if (!query) return true;
    return [r.a.name, r.a.short, r.a.email, r.a.title, r.role?.name ?? '', customerNames(r.a.customers, customers)].some((v) => v.toLowerCase().includes(query));
  });
  const ordered = (['todo', 'soc', 'customer'] as Band[]).flatMap((b) => rows.filter((r) => r.band === b));
  const filtered = todoOnly || states.length > 0 || roleIds.length > 0 || query !== '';
  /* Opens on whoever needs a hand first; otherwise the first row. */
  const current = ordered.find((r) => r.a.id === sel) ?? (sel === null || !all.some((r) => r.a.id === sel) ? ordered[0] : undefined);
  const clear = () => {
    setText('');
    setStates([]);
    setRoleIds([]);
    setTodoOnly(false);
  };

  /* A link to one person (the lock notice, a name in the log): show them whatever the filters were, then drop the id
     from the address so a reload does not pin the selection. */
  useEffect(() => {
    if (!pick) return;
    clear();
    setSel(pick);
    setPhoneDetail(true);
    replaceRoute('/accounts');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e) || hasOpenLayer() || lettersOff()) return;
      if (e.code !== 'KeyJ' && e.code !== 'KeyK') return;
      const at = ordered.findIndex((r) => r.a.id === current?.a.id);
      const next = ordered[Math.min(ordered.length - 1, Math.max(0, at + (e.code === 'KeyJ' ? 1 : -1)))];
      if (!next) return;
      e.preventDefault();
      setSel(next.a.id);
      document.getElementById(`person-${next.a.id}`)?.scrollIntoView({ block: 'nearest' });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <div className={cn('grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_420px] max-xl:grid-cols-[minmax(0,1fr)_380px] max-md:block max-md:overflow-auto', phoneDetail && 'has-detail')}>
      <section className="flex min-h-0 min-w-0 flex-col border-r max-md:border-r-0 max-md:in-[.has-detail]:hidden" aria-label="รายชื่อผู้ใช้">
        <div className="flex flex-none flex-wrap items-center gap-2 border-b px-4 py-2" role="search">
          <label className="sr-only" htmlFor="people-text">
            ค้นหาชื่อ อีเมล บทบาท หรือลูกค้า
          </label>
          <InputGroup className={cn('h-8 w-64 max-md:w-full', TOUCH)}>
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput id="people-text" placeholder="ค้นหาชื่อ อีเมล บทบาท ลูกค้า" value={text} onChange={(e) => setText(e.target.value)} />
          </InputGroup>
          <Button variant="outline" size="sm" className={cn(TOUCH, todoOnly && ON)} aria-pressed={todoOnly} title="บัญชีที่ล็อกอยู่ และคำเชิญที่หมดอายุ" onClick={() => setTodoOnly(!todoOnly)}>
            ต้องจัดการ
            <span className={cn('font-mono text-xs', !todoOnly && todo > 0 && 'text-bad')} data-count="todo">
              {todo}
            </span>
          </Button>
          <MultiMenu
            label="สถานะ"
            named
            selected={states}
            onChange={setStates}
            options={STATE_FILTERS.map((s) => ({
              value: s,
              label: s === 'dormant' ? DORMANT_LABEL : ACCOUNT_STATE_LABEL[s],
              meta: all.filter((r) => (s === 'dormant' ? r.dormant : r.state === s)).length,
            }))}
          />
          <MultiMenu label="บทบาท" named selected={roleIds} onChange={setRoleIds} options={roles.map((r) => ({ value: r.id, label: r.name, meta: all.filter((x) => x.a.roleId === r.id).length }))} />
          <span className="ml-auto font-mono text-xs text-muted-foreground max-xl:hidden" title="ที่แสดง จากทั้งหมด">
            {filtered ? `${rows.length} จาก ${all.length}` : `${all.length} บัญชี`}
          </span>
        </div>

        <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)] max-md:overflow-visible">
          <Table containerClassName="contents">
            <TableHeader className="max-md:hidden">
              <TableRow>
                <TableHead>ผู้ใช้</TableHead>
                <TableHead className="@max-[880px]:hidden">อีเมล</TableHead>
                <TableHead className="@max-[520px]:hidden">บทบาท</TableHead>
                <TableHead className="@max-[700px]:hidden">ลูกค้าที่เห็น</TableHead>
                <TableHead>สถานะ</TableHead>
                <TableHead className="@max-[600px]:hidden">เข้าสู่ระบบล่าสุด</TableHead>
                <TableHead className="@max-[940px]:hidden">2FA</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ordered.map((r, i) => {
                const { a, state, role } = r;
                const on = r === current;
                return (
                  <Fragment key={a.id}>
                    {(i === 0 || ordered[i - 1].band !== r.band) && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={7} className={cn('sticky top-[38px] z-[5] h-8 border-b bg-surface-2 py-1 text-xs font-medium max-md:top-0', r.band === 'todo' ? 'text-bad' : 'text-ink-2')}>
                          {BAND_LABEL[r.band]} <span className="ml-1 font-mono font-normal text-muted-foreground">{ordered.filter((x) => x.band === r.band).length}</span>
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow
                      id={`person-${a.id}`}
                      data-state={on ? 'selected' : undefined}
                      data-person={a.id}
                      className="cursor-pointer data-[state=selected]:bg-brand-wash"
                      onClick={() => {
                        setSel(a.id);
                        setPhoneDetail(true);
                      }}
                    >
                      <TableCell className="h-[52px] w-[30%] max-w-0 min-w-[150px] py-1.5">
                        <button type="button" className="block w-full min-w-0 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60" aria-current={on ? 'true' : undefined} title={a.name}>
                          <PersonCell
                            a={a}
                            dim={state === 'suspended'}
                            sub={
                              <>
                                <span className="@max-[880px]:hidden">{a.title}</span>
                                <span className="hidden font-mono @max-[880px]:inline">{a.email}</span>
                              </>
                            }
                          />
                        </button>
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap text-ink-2 @max-[880px]:hidden" title={a.email}>
                        {a.email}
                      </TableCell>
                      <TableCell className="whitespace-nowrap @max-[520px]:hidden" title={role?.name}>
                        {role?.name}
                      </TableCell>
                      <TableCell className="max-w-[170px] truncate text-ink-2 @max-[700px]:hidden" title={customerNames(a.customers, customers)}>
                        {accessLabel(a.customers, (id) => customers.find((c) => c.id === id)?.name ?? id)}
                      </TableCell>
                      <TableCell>
                        <StateTag state={state} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap @max-[600px]:hidden">
                        <LastSignIn a={a} now={now} dormant={r.dormant} />
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap @max-[940px]:hidden">{a.twoFactorSince ? <span className="text-ink-2">ตั้งแล้ว</span> : <span className={a.status === 'active' ? 'text-warn' : 'text-muted-foreground'}>ยังไม่ได้ตั้ง</span>}</TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
          {ordered.length === 0 && (
            <EmptyState title="ไม่พบผู้ใช้ที่ตรงกับตัวกรอง">
              <Button variant="link" size="inline" onClick={clear}>
                ล้างตัวกรอง
              </Button>
            </EmptyState>
          )}
        </div>
        <footer className="queue-foot max-md:hidden">
          <span>
            <Keycap>J</Keycap>
            <Keycap>K</Keycap> เลื่อน
          </span>
          <span className="ml-auto">ผู้ที่ออกจากทีมถูกระงับ ไม่ลบ ชื่อในเคสและบันทึกเดิมจึงยังอ่านได้</span>
        </footer>
      </section>

      <section className="flex min-h-0 min-w-0 flex-col max-md:hidden max-md:in-[.has-detail]:flex" aria-label="รายละเอียดผู้ใช้">
        {current ? (
          <PersonInspector key={current.a.id} a={current.a} state={current.state} role={current.role} dormant={current.dormant} canEdit={canEdit} onBack={() => setPhoneDetail(false)} onShowLog={() => onShowLog(current.a.id)} onShowRole={() => onShowRole(current.a.roleId)} />
        ) : (
          <EmptyState title="เลือกผู้ใช้จากรายชื่อ" />
        )}
      </section>

      {invite && (
        <InviteSheet
          onClose={() => setInvite(false)}
          onInvited={(id) => {
            clear();
            setSel(id);
            setInvite(false);
          }}
        />
      )}
    </div>
  );
}

/* Never signed in is said in words, never shown as an empty date. */
function LastSignIn({ a, now, dormant }: { a: Account; now: number; dormant: boolean }) {
  if (!a.lastSignIn) return <span className="text-xs text-muted-foreground">ยังไม่เคยเข้า</span>;
  if (dormant)
    return (
      <span className="text-xs text-warn" title={`${fmtDateTime(a.lastSignIn.at)} · ${DORMANT_LABEL}`}>
        {ago(a.lastSignIn.at, now)}
      </span>
    );
  return (
    <span className="font-mono text-xs text-ink-2" title={`${fmtDateTime(a.lastSignIn.at)} · ${placeOf(a.lastSignIn.ip).label}`}>
      {fmtWhen(a.lastSignIn.at, now)}
    </span>
  );
}

/* ---------- Inspector ---------- */

type Ask = { kind: 'session'; s: AccountSession } | { kind: 'sessions' } | { kind: '2fa' } | null;

function PersonInspector({ a, state, role, dormant, canEdit, onBack, onShowLog, onShowRole }: { a: Account; state: AccountState; role: AccountRole | undefined; dormant: boolean; canEdit: boolean; onBack: () => void; onShowLog: () => void; onShowRole: () => void }) {
  const store = useStore();
  const { account: me, sessions, sessionId, authEvents, customers, toast, signInPolicy } = store;
  const now = useNow(1000);
  const [refused, setRefused] = useState<string | null>(null);
  const [suspending, setSuspending] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const [dirty, setDirty] = useState(false);
  const self = a.id === me.id;
  const mine = sessions.filter((s) => s.accountId === a.id).sort((x, y) => y.lastSeenAt - x.lastSeenAt);
  const events = authEvents.filter((e) => e.accountId === a.id);
  const lockEvent = state === 'locked' ? events.find((e) => e.kind === 'locked') : undefined;

  const run = (r: Done) => {
    if (r.ok) {
      setRefused(null);
      toast(r.text, r.undo);
    } else setRefused(r.text);
    return r.ok;
  };
  /* One filled button in the pane: the state's own action, unless an unsaved rights change is waiting. */
  const main = dirty ? 'outline' : 'default';

  const banner = ((): ReactNode => {
    if (state === 'locked') {
      const place = lockEvent ? placeOf(lockEvent.ip) : null;
      return (
        <Banner tone="bad" icon={<Lock />} title={`Keycloak ล็อกไว้ถึง ${fmtTime(a.lockedUntil ?? now)} อีก ${fmtCountdown((a.lockedUntil ?? now) - now)}`}>
          <p>
            {lockEvent?.detail ?? `รหัสผิด ${a.failedSignIns} ครั้งติดกัน`}
            {lockEvent && place && (
              <>
                {' '}
                จาก <span className="font-mono">{lockEvent.ip}</span> ({place.label})
              </>
            )}
          </p>
          {place && !place.known && <p className="text-foreground">ไม่ใช่เครือข่ายของ SOC หรือของลูกค้า อาจมีคนเดารหัส ถาม {a.short} ก่อนปลดล็อก และให้เปลี่ยนรหัสผ่านถ้าไม่ใช่เขา</p>}
          {canEdit && (
            <BannerActions>
              <Button variant={main} className={TOUCH} onClick={() => run(store.unlockAccount(a.id))}>
                <LockOpen />
                ปลดล็อก
              </Button>
            </BannerActions>
          )}
        </Banner>
      );
    }
    if (state === 'invite-expired' || state === 'invited') {
      const expired = state === 'invite-expired';
      const inv = a.invite;
      return (
        <Banner tone={expired ? 'warn' : 'quiet'} icon={expired ? <TriangleAlert /> : <Send />} title={expired ? 'คำเชิญหมดอายุ ยังไม่ได้ตั้งรหัสผ่าน' : `รอตอบรับคำเชิญ ลิงก์ใช้ได้อีก ${fmtAge((inv?.expiresAt ?? now) - now)}`}>
          {inv && (
            <p>
              {inv.by} ส่งเมื่อ <span className="font-mono">{fmtDateTime(inv.sentAt)}</span> {expired ? 'หมดอายุไปเมื่อ' : 'หมดอายุ'} <span className="font-mono">{fmtDateTime(inv.expiresAt)}</span>
            </p>
          )}
          {canEdit && (
            <BannerActions>
              <Button variant={expired ? main : 'outline'} className={TOUCH} onClick={() => run(store.resendInvite(a.id))}>
                <MailPlus />
                ส่งคำเชิญอีกครั้ง
              </Button>
              <Button variant="ghost" className={cn('text-ink-2', TOUCH)} onClick={() => run(store.cancelInvite(a.id))}>
                ยกเลิกคำเชิญ
              </Button>
            </BannerActions>
          )}
        </Banner>
      );
    }
    if (state === 'suspended') {
      return (
        <Banner tone="quiet" icon={<Ban />} title={`ระงับโดย ${a.suspended?.by ?? 'ผู้ดูแล'} เมื่อ ${a.suspended ? fmtDateTime(a.suspended.at) : ''}`}>
          {a.suspended?.note && <p className="text-foreground">{a.suspended.note}</p>}
          <p>เข้าสู่ระบบไม่ได้ ชื่อในเคสและบันทึกเดิมยังอยู่ครบ</p>
          {canEdit && (
            <BannerActions>
              <Button variant={main} className={TOUCH} onClick={() => run(store.restoreAccount(a.id))}>
                <RotateCcw />
                เปิดใช้อีกครั้ง
              </Button>
            </BannerActions>
          )}
        </Banner>
      );
    }
    if (state === 'setup-2fa') {
      const reset = events.find((e) => e.kind === 'two-factor-reset');
      return (
        <Banner tone="warn" icon={<KeyRound />} title="รอตั้ง 2FA ใหม่ตอนเข้าสู่ระบบครั้งถัดไป">
          {reset ? (
            <p>
              {reset.actor} รีเซ็ตเมื่อ <span className="font-mono">{fmtDateTime(reset.at)}</span>
              {reset.detail && <> ยืนยันตัวตนโดย: {reset.detail}</>}
            </p>
          ) : (
            <p>ยังไม่ได้ตั้งแอป authenticator</p>
          )}
        </Banner>
      );
    }
    if (dormant && a.lastSignIn) {
      return (
        <Banner tone="quiet" icon={<Clock />} title={`ไม่ได้เข้าสู่ระบบ ${fmtAge(now - a.lastSignIn.at)}`}>
          <p>บัญชีที่ไม่มีใครใช้เกิน {DORMANT_DAYS} วันควรถูกระงับ หรือเก็บไว้โดยตั้งใจ</p>
        </Banner>
      );
    }
    return null;
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft />
        กลับไปรายชื่อ
      </Button>
      <header className="flex flex-none items-start gap-3 border-b px-4 py-3">
        <span className="grid size-10 flex-none place-items-center rounded-full bg-brand-wash text-base font-medium text-brand" aria-hidden="true">
          {a.name.charAt(0)}
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h2 className="text-base leading-6 font-medium">
            {a.name}
            {self && <span className="ml-2 text-xs font-normal text-muted-foreground">คุณ</span>}
          </h2>
          <p className="truncate font-mono text-xs leading-[18px] text-ink-2" title={a.email}>
            {a.email}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs leading-[18px] text-muted-foreground">
            <StateTag state={state} />
            {a.title && <span>· {a.title}</span>}
          </p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)] max-md:overflow-visible">
        {(banner || refused) && (
          <div className="grid gap-2 border-b p-4">
            {refused && <Refusal text={refused} />}
            {banner}
          </div>
        )}

        <Section
          title="สิทธิ์"
          aside={
            <button type="button" className={LINK} onClick={onShowRole}>
              ดูว่าบทบาทนี้ทำอะไรได้
            </button>
          }
        >
          {canEdit && state !== 'suspended' ? (
            <AccessForm key={`${a.roleId}|${JSON.stringify(a.customers)}`} a={a} onDirty={setDirty} onSave={(patch) => run(store.updateAccount(a.id, patch))} />
          ) : (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
              <Fact label="บทบาท">{role?.name ?? a.roleId}</Fact>
              <Fact label="ลูกค้าที่เห็น">{customerNames(a.customers, customers)}</Fact>
            </dl>
          )}
        </Section>

        <Section
          title="อุปกรณ์ที่เข้าสู่ระบบอยู่"
          aside={
            canEdit && !self && mine.length > 1 ? (
              <button type="button" className={LINK} onClick={() => setAsk({ kind: 'sessions' })}>
                ให้ออกทุกอุปกรณ์
              </button>
            ) : (
              <span className="font-mono">{mine.length}</span>
            )
          }
        >
          {mine.length === 0 ? (
            <p className={NOTE}>{state === 'active' ? 'ตอนนี้ไม่ได้เข้าสู่ระบบ' : 'ไม่มี'}</p>
          ) : (
            <ul className="grid gap-2">
              {mine.map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-lg border px-3 py-2" data-session={s.id}>
                  <div className="grid min-w-0 flex-1 gap-0.5 text-xs leading-[18px] text-muted-foreground">
                    <span className="truncate font-mono text-[13px] leading-5 text-foreground">{s.device}</span>
                    <span className="truncate">
                      <span className="font-mono">{s.ip}</span> · <span className={cn(!placeOf(s.ip).known && 'text-warn')}>{placeOf(s.ip).label}</span>
                    </span>
                    <span className="truncate">
                      เข้า <span className="font-mono">{fmtWhen(s.startedAt, now)}</span> · ใช้ล่าสุด {now - s.lastSeenAt < 60_000 ? 'เมื่อครู่' : ago(s.lastSeenAt, now)}
                    </span>
                  </div>
                  {s.id === sessionId ? (
                    <span className="flex-none text-xs text-muted-foreground">เครื่องนี้</span>
                  ) : (
                    canEdit && (
                      <Button variant="outline" size="sm" className={cn('flex-none', TOUCH)} onClick={() => setAsk({ kind: 'session', s })}>
                        <LogOut />
                        ให้ออก
                      </Button>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="การเข้าสู่ระบบ">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
            <Fact label="เข้าสู่ระบบล่าสุด">
              {a.lastSignIn ? (
                <>
                  <span className="font-mono">{fmtDateTime(a.lastSignIn.at)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {placeOf(a.lastSignIn.ip).label} · <span className="font-mono">{a.lastSignIn.device}</span>
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">ยังไม่เคยเข้าสู่ระบบ</span>
              )}
            </Fact>
            <Fact label="การยืนยันสองขั้น">{a.twoFactorSince ? <>ตั้งเมื่อ <span className="font-mono">{fmtDateTime(a.twoFactorSince)}</span></> : <span className={a.status === 'active' ? 'text-warn' : 'text-muted-foreground'}>ยังไม่ได้ตั้ง</span>}</Fact>
            <Fact label="รหัสผ่าน">{a.passwordChangedAt ? <>เปลี่ยนล่าสุด {ago(a.passwordChangedAt, now)}</> : <span className="text-muted-foreground">ยังไม่ได้ตั้ง</span>}</Fact>
            <Fact label="เพิ่มเมื่อ">
              <span className="font-mono">{fmtDateTime(a.createdAt)}</span> · {a.createdBy}
            </Fact>
          </dl>
          {canEdit && !self && a.status === 'active' && (
            <div className="mt-3 grid gap-2">
              {suspending ? (
                <NoteForm
                  label={`เหตุผลที่ระงับ ${a.short}`}
                  placeholder="เช่น ลาออก หรือพักงานถึงสิ้นเดือน"
                  hint={`${mine.length ? `อุปกรณ์ ${mine.length} เครื่องจะถูกให้ออกทันที ` : ''}ชื่อในเคสและบันทึกเดิมยังอยู่ เปิดใช้อีกครั้งได้ทุกเมื่อ`}
                  submit="ระงับบัญชี"
                  onCancel={() => setSuspending(false)}
                  onSubmit={(note) => run(store.suspendAccount(a.id, note)) && setSuspending(false)}
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {a.twoFactorSince && (
                    <Button variant="outline" size="sm" className={TOUCH} onClick={() => setAsk({ kind: '2fa' })}>
                      <ShieldCheck />
                      รีเซ็ต 2FA…
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className={TOUCH} onClick={() => setSuspending(true)}>
                    <UserRoundX />
                    ระงับบัญชี…
                  </Button>
                </div>
              )}
              <p className={NOTE}>ไม่มีใครตั้งรหัสผ่านแทนกันได้ ถ้า {a.short} ลืมรหัสผ่าน ให้ใช้ “ลืมรหัสผ่าน” ที่หน้าเข้าสู่ระบบของ Keycloak</p>
            </div>
          )}
          {self && (
            <p className={cn(NOTE, 'mt-3')}>
              นี่คือบัญชีของคุณ รหัสผ่าน 2FA และอุปกรณ์ของตัวเองจัดการที่{' '}
              <a className={LINK} href={KEYCLOAK_ACCOUNT_URL} target="_blank" rel="noreferrer">
                หน้าบัญชีของ Keycloak
              </a>{' '}
              ระงับหรือรีเซ็ต 2FA ของตัวเองที่นี่ไม่ได้
            </p>
          )}
        </Section>

        <Section
          title="บันทึกล่าสุด"
          aside={
            events.length > 0 && (
              <button type="button" className={LINK} onClick={onShowLog}>
                ดูทั้งหมด {events.length}
              </button>
            )
          }
        >
          {events.length === 0 ? (
            <p className={NOTE}>ยังไม่มีเหตุการณ์</p>
          ) : (
            <ul className="grid">
              {events.slice(0, 6).map((e) => {
                const tone = authEventTone(e.kind);
                return (
                  <li key={e.id} className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 border-b py-1.5 text-[13px] leading-5 last:border-b-0">
                    <span className="font-mono text-xs leading-5 text-muted-foreground">{fmtWhen(e.at, now)}</span>
                    <span className="min-w-0">
                      <span className={cn(tone === 'bad' ? 'font-medium text-bad' : tone === 'warn' ? 'text-warn' : 'text-foreground')}>{AUTH_EVENT_LABEL[e.kind]}</span>
                      {e.actor !== a.short && <span className="text-muted-foreground"> · โดย {e.actor}</span>}
                      <span className="block truncate text-xs leading-[18px] text-muted-foreground" title={e.detail}>
                        {e.detail ? `${e.detail} · ` : ''}
                        {placeOf(e.ip).label}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      {ask?.kind === '2fa' && (
        <ResetTwoFactor
          a={a}
          sessions={mine.length}
          onClose={() => setAsk(null)}
          onConfirm={(note) => {
            const r = store.resetTwoFactor(a.id, note);
            if (r.ok) {
              setAsk(null);
              run(r);
            }
            return r.ok ? null : r.text;
          }}
        />
      )}
      {(ask?.kind === 'session' || ask?.kind === 'sessions') && (
        <Modal
          title={ask.kind === 'session' ? `ให้ ${a.short} ออกจากระบบบนเครื่องนี้?` : `ให้ ${a.short} ออกจากระบบทุกอุปกรณ์?`}
          subtitle={ask.kind === 'session' ? `${ask.s.device} · ${ask.s.ip} · ${placeOf(ask.s.ip).label}` : `${mine.length} อุปกรณ์`}
          onClose={() => setAsk(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAsk(null)}>
                ยกเลิก
              </Button>
              <Button
                onClick={() => {
                  run(ask.kind === 'session' ? store.revokeSession(ask.s.id) : store.revokeSessions(a.id));
                  setAsk(null);
                }}
              >
                <LogOut />
                ให้ออกจากระบบ
              </Button>
            </>
          }
        >
          <p className="text-sm leading-[22px] text-ink-2">
            {a.short} ต้องเข้าสู่ระบบใหม่ด้วยรหัสผ่านและรหัส 2FA สิ่งที่พิมพ์ค้างไว้และยังไม่บันทึกบนเครื่องนั้นจะหาย เลิกทำไม่ได้ ถ้าต้องการกันไม่ให้กลับเข้ามา ให้ระงับบัญชีแทน
          </p>
          <p className={NOTE}>ทุกคนออกเองเมื่อไม่ได้ใช้งาน {signInPolicy.idleMinutes} นาทีอยู่แล้ว</p>
        </Modal>
      )}
    </div>
  );
}

const BANNER_TONE = { bad: 'border-transparent bg-bad-wash [&>svg]:text-bad', warn: 'border-transparent bg-warn-wash [&>svg]:text-warn', quiet: 'border-line bg-surface-2 [&>svg]:text-ink-2' };

function Banner({ tone, icon, title, children }: { tone: 'bad' | 'warn' | 'quiet'; icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className={cn('grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border px-3 py-2.5 text-[13px] leading-5 [&>svg]:mt-0.5 [&>svg]:size-4', BANNER_TONE[tone])} data-banner={tone}>
      {icon}
      <div className="grid min-w-0 gap-1">
        <p className="font-medium text-foreground">{title}</p>
        <div className="grid gap-1 text-ink-2">{children}</div>
      </div>
    </div>
  );
}

const BannerActions = ({ children }: { children: ReactNode }) => <div className="mt-1.5 flex flex-wrap items-center gap-2">{children}</div>;

function NoteForm({ label, placeholder, hint, submit, onCancel, onSubmit }: { label: string; placeholder: string; hint: string; submit: string; onCancel: () => void; onSubmit: (note: string) => void }) {
  const id = useId();
  const [note, setNote] = useState('');
  return (
    <form
      className="grid gap-2 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (note.trim()) onSubmit(note);
      }}
    >
      <label htmlFor={id} className="text-[13px] leading-5 font-medium">
        {label}
      </label>
      <Textarea id={id} autoFocus rows={2} placeholder={placeholder} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-hint`} />
      <p id={`${id}-hint`} className={NOTE}>
        {hint}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className={TOUCH} onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" size="sm" className={TOUCH} disabled={!note.trim()}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

/* Role and customers, edited in place. Nothing is sent until the person saves. */
function AccessForm({ a, onDirty, onSave }: { a: Account; onDirty: (dirty: boolean) => void; onSave: (patch: { roleId?: string; customers?: string[] | null }) => boolean }) {
  const { roles, customers, can } = useStore();
  const id = useId();
  const [roleId, setRoleId] = useState(a.roleId);
  const [list, setList] = useState<string[] | null>(a.customers);
  const role = roleOf(roles, roleId);
  const dirty = roleId !== a.roleId || JSON.stringify(list) !== JSON.stringify(a.customers);
  const problem = accessProblem(role, list);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const pickRole = (next: string) => {
    setRoleId(next);
    const side = roleOf(roles, next)?.side;
    if (side === 'customer' && list === null) setList([]);
  };
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !problem) onSave({ ...(roleId !== a.roleId ? { roleId } : {}), ...(JSON.stringify(list) !== JSON.stringify(a.customers) ? { customers: list } : {}) });
      }}
    >
      <Field label="บทบาท" hint={role?.description}>
        <NativeSelect value={roleId} wrapperClassName="w-full" className={TOUCH} onChange={(e) => pickRole(e.target.value)}>
          <RoleOptions roles={roles} allowManagers={can('accounts', 'manage')} current={a.roleId} />
        </NativeSelect>
      </Field>
      <Field label="ลูกค้าที่เห็น">
        <CustomerPicker side={role?.side ?? 'soc'} value={list} onChange={setList} customers={customers} idPrefix={id} />
      </Field>
      {dirty && (
        <div className="flex flex-wrap items-center gap-2">
          <p className={cn('min-w-0 flex-[1_1_160px] text-xs leading-[18px]', problem ? 'text-bad' : 'text-muted-foreground')} role={problem ? 'alert' : undefined}>
            {problem ?? `มีผลกับคลิกถัดไปของ ${a.short} ไม่ต้องให้ออกจากระบบ`}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={TOUCH}
            onClick={() => {
              setRoleId(a.roleId);
              setList(a.customers);
            }}
          >
            ยกเลิก
          </Button>
          <Button type="submit" size="sm" className={TOUCH} disabled={!!problem}>
            บันทึกสิทธิ์
          </Button>
        </div>
      )}
    </form>
  );
}

/* Roles by side. A role that can manage accounts is only on offer to someone who can manage them too. */
function RoleOptions({ roles, allowManagers, current }: { roles: AccountRole[]; allowManagers: boolean; current?: string }) {
  return (
    <>
      {(['soc', 'customer'] as const).map((side) => (
        <NativeSelectOptGroup key={side} label={ROLE_SIDE_LABEL[side]}>
          {roles
            .filter((r) => r.side === side)
            .map((r) => (
              <NativeSelectOption key={r.id} value={r.id} disabled={canManageAccounts(r) && !allowManagers && r.id !== current}>
                {r.name}
              </NativeSelectOption>
            ))}
        </NativeSelectOptGroup>
      ))}
    </>
  );
}

function ResetTwoFactor({ a, sessions, onClose, onConfirm }: { a: Account; sessions: number; onClose: () => void; onConfirm: (note: string) => string | null }) {
  const id = useId();
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Modal
      title={`รีเซ็ต 2FA ของ ${a.short}?`}
      subtitle={a.email}
      dirty={note.trim() !== ''}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad" disabled={!note.trim()} onClick={() => setProblem(onConfirm(note))}>
            <ShieldCheck />
            รีเซ็ต 2FA
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px] text-ink-2">
        แอป authenticator เดิมจะใช้ไม่ได้{sessions ? ` และอุปกรณ์ ${sessions} เครื่องจะถูกให้ออกทันที` : ''} {a.short} ตั้งใหม่ตอนเข้าสู่ระบบครั้งถัดไปด้วยรหัสผ่านเดิม เลิกทำไม่ได้
      </p>
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-[13px] leading-5 font-medium">
          คุณยืนยันว่าเป็น {a.short} จริงอย่างไร
        </label>
        <Textarea id={id} autoFocus rows={2} placeholder="เช่น โทรกลับเบอร์ในทะเบียน" value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={problem ? true : undefined} />
        <p className={NOTE}>คำขอรีเซ็ตทางเมลหรือแชตอย่างเดียวไม่พอ ใครที่เข้าเมลของเขาได้ก็ขอได้ ข้อความนี้ลงบันทึกการเข้าสู่ระบบ</p>
        {problem && (
          <p className="text-xs leading-[18px] text-bad" role="alert">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

/* ---------- Invite ---------- */

function InviteSheet({ onClose, onInvited }: { onClose: () => void; onInvited: (id: string) => void }) {
  const { roles, customers, inviteAccount, toast, signInPolicy, can } = useStore();
  const id = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [roleId, setRoleId] = useState('analyst');
  const [list, setList] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const role = roleOf(roles, roleId);
  const dirty = name !== '' || email !== '' || title !== '';
  const pickRole = (next: string) => {
    setRoleId(next);
    const side = roleOf(roles, next)?.side;
    setList(side === 'customer' ? (list ?? []) : list);
  };
  const submit = () => {
    const r = inviteAccount({ name, email, title, roleId, customers: list });
    if (!r.ok || !r.id) {
      setProblem(r.text);
      return;
    }
    toast(r.text, r.undo);
    onInvited(r.id);
  };
  return (
    <Sheet
      title="เชิญผู้ใช้"
      width={520}
      dirty={dirty}
      onClose={onClose}
      footer={
        <>
          {problem && (
            <p className="mr-auto min-w-0 flex-1 self-center text-xs leading-[18px] text-bad" role="alert">
              {problem}
            </p>
          )}
          <Button variant="ghost" className={cn(!problem && 'ml-auto', TOUCH)} onClick={onClose}>
            ยกเลิก
          </Button>
          <Button className={TOUCH} onClick={submit}>
            <Send />
            ส่งคำเชิญ
          </Button>
        </>
      }
    >
      <p className="pt-3 text-[13px] leading-5 text-ink-2">
        Keycloak ส่งลิงก์ไปที่อีเมลนี้ ใช้ได้ {signInPolicy.inviteHours} ชั่วโมง ผู้รับตั้งรหัสผ่านและ 2FA เอง คุณไม่ต้องตั้งหรือส่งรหัสผ่านให้ใคร
      </p>
      <Field label="ชื่อและนามสกุล">
        <Input value={name} autoFocus autoComplete="off" className={TOUCH} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="อีเมล" hint="ใช้เป็นชื่อเข้าสู่ระบบ และรับลิงก์เชิญ">
        <Input type="email" inputMode="email" autoComplete="off" autoCapitalize="off" spellCheck={false} className={cn('font-mono', TOUCH)} value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="ตำแหน่ง" hint="ไม่บังคับ เช่น SOC L1">
        <Input value={title} autoComplete="off" className={TOUCH} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="บทบาท" hint={role?.description}>
        <NativeSelect value={roleId} wrapperClassName="w-full" className={TOUCH} onChange={(e) => pickRole(e.target.value)}>
          <RoleOptions roles={roles} allowManagers={can('accounts', 'manage')} />
        </NativeSelect>
      </Field>
      <Field label="ลูกค้าที่เห็น" hint={role?.side === 'customer' ? 'พนักงานของลูกค้าเห็นเฉพาะลูกค้าที่เลือก' : undefined}>
        <CustomerPicker side={role?.side ?? 'soc'} value={list} onChange={setList} customers={customers} idPrefix={id} />
      </Field>
    </Sheet>
  );
}
