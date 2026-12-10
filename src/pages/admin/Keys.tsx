import { useState, type Dispatch, type SetStateAction } from 'react';
import { Ban, Check, KeyRound, Pencil, Plus, RefreshCw } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import {
  API_CLIENT_STATE_LABEL,
  API_CLIENT_STATE_TONE,
  API_SCOPES,
  apiClientProblem,
  apiClientState,
  daysLeft,
  oldKeyLive,
  RATE_LIMIT_MAX,
  ROTATE_OVERLAP_MAX_H,
  UNUSED_DAYS,
  type ApiClient,
  type ApiClientInput,
  type ApiClientState,
} from '../../admin';
import { fmtClock, fmtDate, fmtDateTime, useNow } from '../../lib';
import { useStore } from '../../store';
import { Field, ICON_SM, Modal, Segmented, Sheet } from '../../ui';
import { ago, Banner, dayValue, endOfDay, Fact, fmtWhen, HEAD, hrefOf, inDays, KeyOnce, LINK, NOTE, Part, SCROLL, StateWord, useAdmin, useGo } from './shared';

const RANK: Record<ApiClientState, number> = { expired: 0, expiring: 1, unused: 1, rotating: 2, active: 3, revoked: 4 };
const COLS = 'md:grid-cols-[minmax(0,1.6fr)_140px_200px_minmax(0,1fr)_96px_110px]';

function useCustomerWords() {
  const { customerOf } = useStore();
  return (customers: ApiClient['customers']) => (customers === 'all' ? 'ทุกลูกค้า' : customers.map((id) => customerOf(id)?.name ?? id).join(', '));
}
const scopeWords = (scopes: ApiClient['scopes']) => API_SCOPES.filter((s) => scopes.includes(s.id)).map((s) => s.label).join(', ');

/* The key that works now, and while a rotation overlaps, the earlier one with its countdown. */
function KeyCell({ k, now }: { k: ApiClient; now: number }) {
  return (
    <span className="grid font-mono text-xs leading-5">
      <span className={cn(k.revoked && 'text-muted-foreground line-through')}>{k.keyPrefix}…</span>
      {k.rotation && oldKeyLive(k, now) && (
        <span className="text-info" data-countdown>
          เดิม {k.rotation.oldPrefix}… อีก {fmtClock(k.rotation.oldUntil - now)}
        </span>
      )}
    </span>
  );
}

export function KeysTab({ route }: { route: string[] }) {
  const { apiClients } = useStore();
  const { canManage } = useAdmin();
  const go = useGo();
  const words = useCustomerWords();
  const now = useNow(1000);
  const [pick, focus] = route;
  const list = [...apiClients].sort((a, b) => RANK[apiClientState(a, now)] - RANK[apiClientState(b, now)]);
  const open = apiClients.find((k) => k.id === pick);
  const [made, setMade] = useState<{ id: string; secret: string; rotated?: string } | null>(null);
  const madeKey = made && apiClients.find((k) => k.id === made.id);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1.5 max-md:px-3">
        <p className={cn(NOTE, 'min-w-0 flex-[1_1_300px] py-1')}>คีย์ที่ระบบอื่นใช้เรียก IM2 หนึ่งระบบหนึ่งคีย์ แต่ละคีย์เห็นเฉพาะลูกค้าและทำได้เฉพาะสิ่งที่ตั้งไว้ ข้อมูลนอกนั้นตอบว่าไม่พบ</p>
        {canManage && (
          <Button size="sm" className="pointer-coarse:min-h-11" onClick={() => go('/keys/new')} data-action>
            <Plus />
            ออกคีย์ให้ระบบใหม่
          </Button>
        )}
      </header>
      <div className={SCROLL}>
        <div className={cn(HEAD, COLS, 'gap-x-4')} aria-hidden="true">
          <span>ระบบที่เรียก</span>
          <span>สถานะ</span>
          <span>คีย์</span>
          <span>ใช้ล่าสุด</span>
          <span className="text-right">24 ชม.</span>
          <span>หมดอายุ</span>
        </div>
        <ul aria-label="คีย์ของระบบอื่น">
          {list.map((k) => {
            const state = apiClientState(k, now);
            return (
              <li key={k.id} className="border-b">
                <button
                  type="button"
                  className={cn('grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-2.5 text-left text-[13px] leading-5 outline-none hover:bg-surface-2 focus-visible:bg-surface-2 max-md:px-3', COLS, pick === k.id && 'bg-surface-2', k.revoked && 'text-ink-2')}
                  onClick={() => go(`/keys/${k.id}`)}
                  data-key={k.id}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{k.name}</span>
                    <span className="block truncate text-xs leading-[18px] text-muted-foreground">
                      {words(k.customers)} · {scopeWords(k.scopes)}
                    </span>
                  </span>
                  <span className="max-md:text-right">
                    <StateWord tone={API_CLIENT_STATE_TONE[state]}>{API_CLIENT_STATE_LABEL[state]}</StateWord>
                  </span>
                  <KeyCell k={k} now={now} />
                  <span className="min-w-0 text-xs leading-5 max-md:text-right">
                    {k.lastUsed ? (
                      <span className={cn('font-mono', state === 'unused' && 'text-warn')}>
                        {ago(k.lastUsed.at, now)} · {k.lastUsed.ip}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">ยังไม่เคยเรียก</span>
                    )}
                  </span>
                  <span className="font-mono text-xs leading-5 md:text-right">
                    <span className="font-sans text-muted-foreground md:hidden">เรียกใน 24 ชม. </span>
                    {k.calls24h.toLocaleString()}
                    {k.denied24h > 0 && <span className="text-warn"> · ปฏิเสธ {k.denied24h}</span>}
                  </span>
                  <span className={cn('font-mono text-xs leading-5 max-md:text-right', state === 'expiring' && 'text-warn', state === 'expired' && 'text-bad')}>{k.revoked ? `ยกเลิก ${fmtDate(k.revoked.at)}` : k.expiresAt ? <><span className="font-sans text-muted-foreground md:hidden">หมดอายุ </span>{fmtDate(k.expiresAt)}</> : 'ไม่มีวันหมดอายุ'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {pick === 'new' && canManage && (
        <CreateKeySheet
          onMade={(id, secret) => {
            setMade({ id, secret });
            go(`/keys/${id}`);
          }}
        />
      )}
      {open && <KeySheet key={open.id} k={open} focus={focus} onRotated={(secret, rotated) => setMade({ id: open.id, secret, rotated })} />}
      {/* Mounted after the key's sheet, so it is the top layer and Esc reaches it first. */}
      {made && madeKey && pick === made.id && (
        <KeyOnce
          secret={made.secret}
          name={madeKey.name}
          prefix={madeKey.keyPrefix}
          rotated={made.rotated}
          onDone={() => {
            setMade(null);
            go(`/keys/${made.id}`);
          }}
        />
      )}
    </div>
  );
}

/* ---------- The settings of a key: the same form to create and to edit ---------- */

function KeyForm({ value, onChange, selfId, idPrefix }: { value: ApiClientInput; onChange: Dispatch<SetStateAction<ApiClientInput>>; selfId?: string; idPrefix: string }) {
  const { accounts, roles, customers } = useStore();
  const owners = accounts.filter((a) => a.status === 'active' && roles.find((r) => r.id === a.roleId)?.side === 'soc');
  const set = (p: Partial<ApiClientInput> | ((v: ApiClientInput) => Partial<ApiClientInput>)) => onChange((v) => ({ ...v, ...(typeof p === 'function' ? p(v) : p) }));
  const some = value.customers === 'all' ? [] : value.customers;
  const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  return (
    <div className="grid gap-4" data-key-form={selfId ?? 'new'}>
      <Field label="ระบบที่จะเรียก" hint="หนึ่งระบบมีคีย์เดียว เช่น Cyware SOAR ของภูผา พลังงาน">
        <Input id={`${idPrefix}-name`} value={value.name} className="pointer-coarse:min-h-11" onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="ใช้คีย์ทำอะไร">
        <Textarea id={`${idPrefix}-purpose`} rows={2} value={value.purpose} onChange={(e) => set({ purpose: e.target.value })} />
      </Field>
      <Field label="ผู้รับผิดชอบ" hint="คนในทีม SOC ที่ตอบได้ว่าระบบนี้ยังใช้คีย์อยู่ไหม">
        <NativeSelect id={`${idPrefix}-owner`} wrapperClassName="w-full" className="pointer-coarse:min-h-11" value={value.owner} onChange={(e) => set({ owner: e.target.value })}>
          <NativeSelectOption value="">เลือกผู้รับผิดชอบ</NativeSelectOption>
          {owners.map((a) => (
            <NativeSelectOption key={a.id} value={a.id}>
              {a.short}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field label="ลูกค้าที่คีย์นี้เห็น">
        <div className="grid gap-2">
          <Segmented
            label="ลูกค้าที่คีย์นี้เห็น"
            value={value.customers === 'all' ? 'all' : 'some'}
            onChange={(v) => set({ customers: v === 'all' ? 'all' : [] })}
            options={[
              { id: 'some', label: 'เลือกลูกค้า' },
              { id: 'all', label: 'ทุกลูกค้า' },
            ]}
          />
          {value.customers === 'all' ? (
            <p className="text-xs leading-[18px] text-warn">เห็นลูกค้าทุกราย รวมรายที่เพิ่มภายหลัง เลือกเมื่อระบบนี้ต้องเห็นทุกรายจริง ๆ</p>
          ) : (
            <ul className="grid rounded-lg border">
              {customers.map((c) => (
                <li key={c.id} className="border-b last:border-b-0">
                  <label className="flex min-h-9 cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[13px] leading-5 hover:bg-surface-2 pointer-coarse:min-h-11">
                    <Checkbox checked={some.includes(c.id)} onCheckedChange={() => set((v) => ({ customers: toggle(v.customers === 'all' ? [] : v.customers, c.id) }))} data-customer={c.id} />
                    {c.name}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Field>
      <Field label="สิ่งที่คีย์นี้ทำได้">
        <ul className="grid rounded-lg border">
          {API_SCOPES.map((s) => (
            <li key={s.id} className="border-b last:border-b-0">
              <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-[13px] leading-5 hover:bg-surface-2 pointer-coarse:min-h-11">
                <Checkbox className="mt-0.5" checked={value.scopes.includes(s.id)} onCheckedChange={() => set((v) => ({ scopes: toggle(v.scopes, s.id) }))} data-scope={s.id} />
                <span className="grid">
                  <span className="font-medium">{s.label}</span>
                  <span className="text-xs leading-[18px] text-muted-foreground">{s.allows}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Field>
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <Field label="จำกัดการเรียก (ครั้งต่อนาที)" hint={`1 ถึง ${RATE_LIMIT_MAX.toLocaleString()} เกินจากนี้ถูกปฏิเสธ`}>
          <Input id={`${idPrefix}-rate`} type="number" inputMode="numeric" min={1} max={RATE_LIMIT_MAX} className="font-mono pointer-coarse:min-h-11" value={Number.isNaN(value.rateLimit) ? '' : value.rateLimit} onChange={(e) => set({ rateLimit: e.target.value === '' ? NaN : Number(e.target.value) })} />
        </Field>
        <Field label="หมดอายุ">
          <div className="grid gap-1.5">
            <Input id={`${idPrefix}-expires`} type="date" className="font-mono pointer-coarse:min-h-11" disabled={value.expiresAt === null} value={value.expiresAt === null ? '' : dayValue(value.expiresAt)} onChange={(e) => set({ expiresAt: endOfDay(e.target.value) })} data-expires />
            <label className="flex items-center gap-2 text-[13px] leading-5 pointer-coarse:min-h-11">
              <Checkbox checked={value.expiresAt === null} onCheckedChange={(v) => set({ expiresAt: v === true ? null : inDays(365) })} />
              ไม่มีวันหมดอายุ
            </label>
          </div>
        </Field>
      </div>
    </div>
  );
}

function CreateKeySheet({ onMade }: { onMade: (id: string, secret: string) => void }) {
  const { apiClients, createApiClient, account, toast } = useStore();
  const go = useGo();
  const blank: ApiClientInput = { name: '', owner: account.id, purpose: '', customers: [], scopes: [], rateLimit: 60, expiresAt: inDays(365) };
  const [value, setValue] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(blank);
  /* The store's own rule, shown as the person types once they have started. */
  const problem = dirty ? apiClientProblem(value, apiClients) : null;
  const create = () => {
    const done = createApiClient(value);
    if (!done.ok || !done.id || !done.secret) return setError(done.text);
    toast(done.text);
    onMade(done.id, done.secret);
  };
  return (
    <Sheet
      title="ออกคีย์ให้ระบบใหม่"
      onClose={() => go('/keys')}
      width={600}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {(error ?? problem) && (
            <p className="flex-[1_1_240px] text-[13px] leading-5 text-bad" role="alert" data-problem>
              {error ?? problem}
            </p>
          )}
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => go('/keys')}>
              ยกเลิก
            </Button>
            <Button onClick={create} disabled={!dirty || !!problem} className="pointer-coarse:min-h-11" data-action data-create-key>
              <KeyRound {...ICON_SM} />
              ออกคีย์
            </Button>
          </span>
        </div>
      }
    >
      <div className="pt-3">
        <KeyForm
          idPrefix="new-key"
          value={value}
          onChange={(v) => {
            setValue(v);
            setError(null);
          }}
        />
        <p className={cn(NOTE, 'mt-4')}>กดออกคีย์แล้ว IM2 แสดงคีย์เต็มครั้งเดียว จากนั้นเก็บไว้แค่ตัวอักษรหน้า</p>
      </div>
    </Sheet>
  );
}

const OVERLAPS = [0, 1, 24, 48, 72, ROTATE_OVERLAP_MAX_H];
const overlapWords = (h: number) => (h === 0 ? 'ใช้ไม่ได้ทันที' : h < 24 ? `${h} ชั่วโมง` : `${h / 24} วัน`);

function KeySheet({ k, focus, onRotated }: { k: ApiClient; focus?: string; onRotated: (secret: string, rotated: string) => void }) {
  const { apiClients, accounts, rotateApiClient, updateApiClient, revokeApiClient, endOldKey, keepApiClient, toast } = useStore();
  const { base, canManage } = useAdmin();
  const go = useGo();
  const words = useCustomerWords();
  const now = useNow(1000);
  const state = apiClientState(k, now);
  const was: ApiClientInput = { name: k.name, owner: k.owner, purpose: k.purpose, customers: k.customers, scopes: k.scopes, rateLimit: k.rateLimit, expiresAt: k.expiresAt };
  const [editing, setEditing] = useState(canManage && focus === 'edit' && !k.revoked);
  const [value, setValue] = useState<ApiClientInput>(() => (focus === 'edit' && k.expiresAt !== null && daysLeft(k.expiresAt, now) <= 30 ? { ...was, expiresAt: Math.max(k.expiresAt, now) + 365 * 86_400_000 } : was));
  const [rotating, setRotating] = useState(false);
  const [overlap, setOverlap] = useState(24);
  const [revoking, setRevoking] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<{ where: 'edit' | 'rotate' | 'revoke' | 'keep' | 'end'; text: string } | null>(null);
  const dirty = editing && JSON.stringify(value) !== JSON.stringify(was);
  const problem = editing && dirty ? apiClientProblem(value, apiClients, now, k.id) : null;
  const owner = accounts.find((a) => a.id === k.owner);

  const save = () => {
    const done = updateApiClient(k.id, value);
    if (!done.ok) return setError({ where: 'edit', text: done.text });
    toast(done.text, done.undo);
    setEditing(false);
    setError(null);
  };
  const rotate = () => {
    const done = rotateApiClient(k.id, overlap);
    if (!done.ok || !done.secret) return setError({ where: 'rotate', text: done.text });
    setRotating(false);
    onRotated(done.secret, overlap ? `คีย์เดิม ${k.keyPrefix}… ยังใช้ได้อีก ${overlapWords(overlap)} ให้ ${k.name} เปลี่ยนไปใช้คีย์ใหม่ก่อนหมดเวลา` : `คีย์เดิม ${k.keyPrefix}… ใช้ไม่ได้แล้ว`);
  };
  const revoke = () => {
    const done = revokeApiClient(k.id, note);
    if (!done.ok) return setError({ where: 'revoke', text: done.text });
    toast(done.text);
    setRevoking(false);
  };
  const keep = () => {
    const done = keepApiClient(k.id, note);
    if (!done.ok) return setError({ where: 'keep', text: done.text });
    toast(done.text, done.undo);
    setKeeping(false);
    setNote('');
    setError(null);
  };
  const endOld = () => {
    const done = endOldKey(k.id);
    if (!done.ok) return setError({ where: 'end', text: done.text });
    toast(done.text, done.undo);
    setError(null);
  };
  const startEdit = () => {
    setValue(was);
    setEditing(true);
  };
  const renew = () => {
    setValue({ ...was, expiresAt: Math.max(k.expiresAt ?? now, now) + 365 * 86_400_000 });
    setEditing(true);
  };

  const stops = k.lastUsed ? `${k.name} ซึ่งเรียกครั้งล่าสุด ${fmtWhen(k.lastUsed.at, now)} จาก ${k.lastUsed.ip} (${k.lastUsed.route})` : `${k.name} (ยังไม่เคยเรียกด้วยคีย์นี้)`;
  const busy = editing || rotating;
  const primary =
    !canManage || busy || k.revoked
      ? null
      : state === 'expired' || state === 'expiring'
        ? { label: 'ต่ออายุ 1 ปี', icon: RefreshCw, run: renew }
        : state === 'unused'
          ? { label: 'ยกเลิกคีย์', icon: Ban, run: () => setRevoking(true) }
          : null;
  const primaryButton = primary && (
    <Button onClick={primary.run} className="pointer-coarse:min-h-11" data-action data-primary>
      <primary.icon {...ICON_SM} />
      {primary.label}
    </Button>
  );

  return (
    <Sheet
      title={k.name}
      onClose={() => go('/keys')}
      width={600}
      dirty={dirty || (rotating && overlap !== 24) || ((revoking || keeping) && note.trim().length > 0)}
      footer={
        editing && (
          <div className="flex w-full flex-wrap items-center gap-2">
            {(problem ?? (error?.where === 'edit' ? error.text : null)) && (
              <p className="flex-[1_1_240px] text-[13px] leading-5 text-bad" role="alert">
                {problem ?? error?.text}
              </p>
            )}
            <span className="ml-auto flex gap-2">
              <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setEditing(false)}>
                ยกเลิก
              </Button>
              <Button disabled={!dirty || !!problem} onClick={save} className="pointer-coarse:min-h-11" data-action data-save-key>
                บันทึก
              </Button>
            </span>
          </div>
        )
      }
    >
      <div className="grid gap-3 pt-3" data-sheet="key">
        {k.revoked ? (
          <Banner tone="gray" title={`ยกเลิกเมื่อ ${fmtDateTime(k.revoked.at)} โดย ${k.revoked.by}`}>
            <p>{k.revoked.note}</p>
            <p className="mt-0.5">การเรียกด้วยคีย์นี้ถูกปฏิเสธ{k.denied24h > 0 ? ` ใน 24 ชม. ยังมีคนลองเรียก ${k.denied24h} ครั้ง` : ''} ถ้าระบบนี้ต้องใช้อีก ออกคีย์ใหม่</p>
          </Banner>
        ) : state === 'rotating' && k.rotation ? (
          <Banner
            tone="blue"
            title={<>กำลังเปลี่ยนคีย์ คีย์เดิม <span className="font-mono">{k.rotation.oldPrefix}…</span> ใช้ได้อีก <span className="font-mono" data-countdown>{fmtClock(k.rotation.oldUntil - now)}</span></>}
            action={
              canManage &&
              !busy && (
                <Button variant="outline" onClick={endOld} className="pointer-coarse:min-h-11" data-action data-end-old>
                  หยุดคีย์เดิมตอนนี้
                </Button>
              )
            }
          >
            ถึง <span className="font-mono">{fmtDateTime(k.rotation.oldUntil)}</span> หลังจากนั้นรับเฉพาะคีย์ใหม่ <span className="font-mono">{k.keyPrefix}…</span> ถ้าคีย์เดิมหลุดไป หยุดได้เลยโดยไม่ต้องรอ
            {error?.where === 'end' && <p className="mt-0.5 text-bad">{error.text}</p>}
          </Banner>
        ) : state === 'expired' && k.expiresAt ? (
          <Banner tone="red" title={`หมดอายุเมื่อ ${fmtDate(k.expiresAt)}`} action={primaryButton}>
            {k.name} ถูกปฏิเสธทุกครั้งที่เรียก
          </Banner>
        ) : state === 'expiring' && k.expiresAt ? (
          <Banner tone="amber" title={`หมดอายุในอีก ${daysLeft(k.expiresAt, now)} วัน (${fmtDate(k.expiresAt)})`} action={primaryButton}>
            หลังจากนั้น {k.name} จะถูกปฏิเสธ ต่ออายุแล้วคีย์เดิมใช้ต่อได้ ไม่ต้องเปลี่ยนคีย์ที่ระบบนั้น
          </Banner>
        ) : (
          state === 'unused' && (
            <Banner
              tone="amber"
              title={`ไม่มีการเรียกมาเกิน ${UNUSED_DAYS} วัน`}
              action={
                primaryButton && (
                  <span className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setKeeping(true)} className="pointer-coarse:min-h-11" data-action data-keep>
                      <Check {...ICON_SM} />
                      ยังใช้อยู่
                    </Button>
                    {primaryButton}
                  </span>
                )
              }
            >
              {k.lastUsed ? `เรียกครั้งล่าสุด ${fmtDate(k.lastUsed.at)} จาก ${k.lastUsed.ip}` : 'ไม่เคยถูกเรียก'} · คีย์ยังเปิดทางถึง {words(k.customers)} ถ้าไม่ใช้แล้ว ยกเลิกเพื่อปิดทางนี้ ถ้ายังใช้แต่นาน ๆ ครั้ง กดยังใช้อยู่
              {owner && ` ไม่แน่ใจให้ถาม ${owner.short} ผู้รับผิดชอบก่อน`}
            </Banner>
          )
        )}
      </div>

      {editing ? (
        <div className="pt-1">
          <KeyForm idPrefix={`key-${k.id}`} selfId={k.id} value={value} onChange={setValue} />
        </div>
      ) : (
        <>
          <Part title="การใช้งาน" aside="24 ชั่วโมงล่าสุด">
            <dl className="grid grid-cols-3 gap-x-6 gap-y-2 max-sm:grid-cols-1">
              <Fact label="ใช้ล่าสุด">{k.lastUsed ? <span className="font-mono">{ago(k.lastUsed.at, now)}</span> : <span className="text-muted-foreground">ยังไม่เคยเรียก</span>}</Fact>
              <Fact label="เรียก" mono>
                {k.calls24h.toLocaleString()} ครั้ง
              </Fact>
              <Fact label="ถูกปฏิเสธ" mono>
                <span className={cn(k.denied24h > 0 && 'text-warn')}>{k.denied24h} ครั้ง</span>
              </Fact>
            </dl>
            {k.lastUsed && (
              <p className="mt-2 font-mono text-xs leading-[18px] text-ink-2">
                {fmtDateTime(k.lastUsed.at)} · {k.lastUsed.ip} · {k.lastUsed.route}
              </p>
            )}
            <p className={cn(NOTE, 'mt-1')}>ถูกปฏิเสธคือขอนอกสิทธิ์ นอกลูกค้าของคีย์ เกินจำกัด หรือใช้คีย์ที่หมดแล้ว</p>
          </Part>

          <Part
            title="สิทธิ์ของคีย์"
            aside={
              canManage &&
              !k.revoked && (
                <Button variant="ghost" size="xs" className="pointer-coarse:min-h-11" onClick={startEdit} data-action>
                  <Pencil />
                  แก้
                </Button>
              )
            }
          >
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 max-sm:grid-cols-1">
              <Fact label="ลูกค้าที่เห็น">
                <span className={cn(k.customers === 'all' && 'font-medium')}>{words(k.customers)}</span>
              </Fact>
              <Fact label="จำกัดการเรียก">
                <span className="font-mono">{k.rateLimit}</span> ครั้งต่อนาที
              </Fact>
              <Fact label="หมดอายุ">{k.expiresAt ? <span className="font-mono">{fmtDate(k.expiresAt)}</span> : 'ไม่มีวันหมดอายุ'}</Fact>
              <Fact label="ผู้รับผิดชอบ">{owner?.short ?? k.owner}</Fact>
              <div className="col-span-2 max-sm:col-span-1">
                <Fact label="ใช้ทำอะไร">{k.purpose}</Fact>
              </div>
            </dl>
            <ul className="mt-3 grid rounded-lg border">
              {API_SCOPES.filter((s) => k.scopes.includes(s.id)).map((s) => (
                <li key={s.id} className="border-b px-3 py-1.5 text-[13px] leading-5 last:border-b-0">
                  <span className="font-medium">{s.label}</span> <span className="text-muted-foreground">· {s.allows}</span>
                </li>
              ))}
            </ul>
          </Part>

          <Part title="คีย์">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 max-sm:grid-cols-1">
              <Fact label="คีย์ที่ใช้อยู่" mono>
                {k.keyPrefix}…
              </Fact>
              <Fact label="ออกเมื่อ">
                <span className="font-mono">{fmtDate(k.createdAt)}</span> โดย {k.createdBy}
              </Fact>
            </dl>
            <p className={cn(NOTE, 'mt-2')}>IM2 เก็บแค่ตัวอักษรหน้าไว้แยกคีย์ คีย์เต็มแสดงครั้งเดียวตอนออก</p>
            {canManage &&
              !k.revoked &&
              (rotating ? (
                <div className="mt-3 grid gap-3 rounded-lg border p-3" data-rotate-form>
                  <Field label="คีย์เดิมใช้ต่อได้อีก" hint="ระหว่างนี้ทั้งสองคีย์ใช้ได้ ระบบที่เรียกจึงเปลี่ยนได้โดยไม่สะดุด">
                    <NativeSelect className="pointer-coarse:min-h-11" value={overlap} onChange={(e) => setOverlap(Number(e.target.value))} data-overlap>
                      {OVERLAPS.map((h) => (
                        <NativeSelectOption key={h} value={h}>
                          {overlapWords(h)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                  {overlap === 0 && <p className="text-[13px] leading-5 text-warn">{stops} จะถูกปฏิเสธทันทีจนกว่าจะใส่คีย์ใหม่</p>}
                  {error?.where === 'rotate' && <p className="text-[13px] leading-5 text-bad">{error.text}</p>}
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={rotate} className="pointer-coarse:min-h-11" data-action data-rotate>
                      <KeyRound />
                      ออกคีย์ใหม่
                    </Button>
                    <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setRotating(false)}>
                      ยกเลิก
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="outline" size="sm" className="mt-3 pointer-coarse:min-h-11" onClick={() => setRotating(true)} data-action>
                  <RefreshCw />
                  เปลี่ยนคีย์
                </Button>
              ))}
          </Part>

          {canManage && !k.revoked && primary?.label !== 'ยกเลิกคีย์' && (
            <Part title="ยกเลิกคีย์">
              <p className="mb-2 text-[13px] leading-5 text-ink-2">ยกเลิกแล้วเปิดคืนไม่ได้ ถ้าจะใช้อีกต้องออกคีย์ใหม่</p>
              <Button variant="outline" size="sm" className="border-bad text-bad hover:text-bad dark:border-bad pointer-coarse:min-h-11" onClick={() => setRevoking(true)} data-action>
                <Ban />
                ยกเลิกคีย์
              </Button>
            </Part>
          )}
        </>
      )}

      <p className="-mx-5 px-5 pt-1 text-xs leading-[18px]">
        <a className={LINK} href={hrefOf(base, `/log/${k.id}`)}>
          ดูบันทึกการเปลี่ยนของคีย์นี้
        </a>
      </p>

      {keeping && (
        <Modal
          title={`เก็บคีย์ของ ${k.name} ไว้`}
          subtitle={`เตือนอีกครั้งถ้าไม่มีการเรียกใน ${UNUSED_DAYS} วัน`}
          onClose={() => {
            setKeeping(false);
            setNote('');
          }}
          dirty={note.trim().length > 0}
          footer={
            <>
              <Button
                variant="ghost"
                className="pointer-coarse:min-h-11"
                onClick={() => {
                  setKeeping(false);
                  setNote('');
                }}
              >
                ยกเลิก
              </Button>
              <Button disabled={!note.trim()} onClick={keep} className="pointer-coarse:min-h-11" data-action data-keep-save>
                เก็บคีย์ไว้
              </Button>
            </>
          }
        >
          <p className="text-[13px] leading-5">คีย์ยังเปิดทางถึง {words(k.customers)} ต่อไป</p>
          <Field label="ระบบนี้เรียกเมื่อไร" hint="เช่น ปีละครั้งตอนปิดงบ คนที่มาดูบันทึกจะเห็นข้อความนี้">
            <Textarea value={note} rows={2} autoFocus onChange={(e) => setNote(e.target.value)} data-keep-note />
          </Field>
          {error?.where === 'keep' && <p className="text-[13px] leading-5 text-bad">{error.text}</p>}
        </Modal>
      )}

      {revoking && (
        <Modal
          title={`ยกเลิกคีย์ของ ${k.name}`}
          subtitle="เลิกทำไม่ได้"
          icon={<Ban className="mt-1.5 size-5 flex-none text-bad" aria-hidden="true" />}
          onClose={() => setRevoking(false)}
          dirty={note.trim().length > 0}
          footer={
            <>
              <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setRevoking(false)}>
                ไม่ยกเลิก
              </Button>
              <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad pointer-coarse:min-h-11" disabled={!note.trim()} onClick={revoke} data-action data-revoke>
                ยกเลิกคีย์
              </Button>
            </>
          }
        >
          <p className="text-[13px] leading-5">
            ตั้งแต่ตอนนี้ {stops} จะถูกปฏิเสธ
            {k.rotation && oldKeyLive(k, now) ? ` รวมถึงคีย์เดิม ${k.rotation.oldPrefix}… ที่ยังอยู่ในช่วงเปลี่ยน` : ''}
          </p>
          <Field label="เหตุผล" hint="เจ้าของระบบและคนที่มาดูบันทึกจะเห็นข้อความนี้">
            <Textarea value={note} rows={3} autoFocus onChange={(e) => setNote(e.target.value)} data-revoke-note />
          </Field>
          {error?.where === 'revoke' && <p className="text-[13px] leading-5 text-bad">{error.text}</p>}
        </Modal>
      )}
    </Sheet>
  );
}
