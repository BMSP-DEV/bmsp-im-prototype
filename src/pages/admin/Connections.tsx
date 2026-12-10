import { useCallback, useState } from 'react';
import { Pencil, PlugZap, Power, RotateCw } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  CHECK_EVERY_MIN,
  CHECKS_KEPT,
  CONNECTION_STATE_LABEL,
  CONNECTION_STATE_TONE,
  connectionState,
  daysLeft,
  failingSince,
  type Connection,
  type ConnectionState,
} from '../../admin';
import { fmtAge, fmtDate, fmtDateTime, fmtTime, useNow } from '../../lib';
import { useStore } from '../../store';
import { Field, ICON_SM, Sheet } from '../../ui';
import { ago, Banner, Breaks, Fact, fmtWhen, HEAD, hrefOf, LINK, NOTE, Part, SCROLL, SecretForm, StateWord, useAdmin, useGo } from './shared';

const RANK: Record<ConnectionState, number> = { failing: 0, expired: 0, expiring: 1, ok: 2, off: 3 };
const COLS = 'md:grid-cols-[minmax(0,1.5fr)_150px_170px_190px_minmax(0,1fr)]';

/* When the secret was replaced after the last failed check, the next step is a test, not another secret. */
const replacedSinceFail = (c: Connection) => !!c.checks[0] && !c.checks[0].ok && c.secretSetAt > c.checks[0].at;
/* A refused sign-in is fixed with a new secret; any other failure is tested again first. */
const needsSecret = (c: Connection, state: ConnectionState) => state === 'expired' || state === 'expiring' || (state === 'failing' && !replacedSinceFail(c) && /40[13]/.test(c.checks[0]?.text ?? ''));

function lastCheckText(c: Connection, now: number) {
  const last = c.checks[0];
  if (!last) return <span className="text-muted-foreground">ยังไม่เคยตรวจ</span>;
  return (
    <span className="font-mono text-xs">
      <span className={cn(!last.ok && 'text-bad')}>{last.ok ? 'ผ่าน' : 'ไม่ผ่าน'}</span> · {ago(last.at, now)}
      {last.ok && <span className="text-muted-foreground"> · {last.ms} ms</span>}
    </span>
  );
}

function secretText(c: Connection, now: number) {
  if (c.secretExpiresAt === null) return <span className="text-ink-2">{c.secretLabel} · ไม่มีวันหมดอายุ</span>;
  const d = daysLeft(c.secretExpiresAt, now);
  return (
    <span className={cn(d <= 0 ? 'text-bad' : d <= 30 ? 'text-warn' : 'text-ink-2')}>
      {c.secretLabel} · {d <= 0 ? 'หมดอายุแล้ว' : `อีก ${d} วัน`}
    </span>
  );
}

export function ConnectionsTab({ pick, focus }: { pick?: string; focus?: string }) {
  const { connections, customerOf } = useStore();
  const go = useGo();
  const now = useNow(15_000);
  const list = [...connections].sort((a, b) => RANK[connectionState(a, now)] - RANK[connectionState(b, now)]);
  const open = connections.find((c) => c.id === pick);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className={cn(NOTE, 'flex-none border-b px-4 py-2 max-md:px-3')}>
        บริการภายนอกที่ IM2 เรียก IM2 ตรวจแต่ละรายการเองทุก {CHECK_EVERY_MIN} นาที · ช่องทางรับ event ของลูกค้าตั้งที่{' '}
        <a className={LINK} href="#/flow">
          Flow Status
        </a>{' '}
        และบัญชีส่งเมลตั้งที่{' '}
        <a className={LINK} href="#/senders">
          ผู้ส่งเมล
        </a>
      </p>
      <div className={SCROLL}>
        <div className={cn(HEAD, COLS, 'gap-x-4')} aria-hidden="true">
          <span>การเชื่อมต่อ</span>
          <span>สถานะ</span>
          <span>ตรวจล่าสุด</span>
          <span>กุญแจ</span>
          <span>ถ้าใช้ไม่ได้ จะกระทบ</span>
        </div>
        <ul aria-label="การเชื่อมต่อ">
          {list.map((c) => {
            const state = connectionState(c, now);
            return (
              <li key={c.id} className="border-b">
                <button
                  type="button"
                  className={cn('grid w-full gap-x-4 gap-y-1 px-4 py-2.5 text-left text-[13px] leading-5 outline-none hover:bg-surface-2 focus-visible:bg-surface-2 grid-cols-[minmax(0,1fr)_auto] max-md:px-3', COLS, pick === c.id && 'bg-surface-2')}
                  onClick={() => go(`/connections/${c.id}`)}
                  data-connection={c.id}
                >
                  <span className="min-w-0">
                    <span className={cn('block truncate font-medium', state === 'off' && 'text-ink-2')}>{c.name}</span>
                    <span className="block truncate text-xs leading-[18px] text-muted-foreground">{c.customerId ? `ของ${customerOf(c.customerId)?.name ?? ''} · ` : ''}{c.purpose}</span>
                  </span>
                  <span className="max-md:text-right">
                    <StateWord tone={CONNECTION_STATE_TONE[state]}>{CONNECTION_STATE_LABEL[state]}</StateWord>
                  </span>
                  <span className="max-md:col-span-2">{state === 'off' && c.disabled ? <span className="text-xs text-muted-foreground">หยุดตรวจตั้งแต่ {fmtDate(c.disabled.at)}</span> : lastCheckText(c, now)}</span>
                  <span className="text-xs leading-5 max-md:col-span-2">{secretText(c, now)}</span>
                  <span className="truncate text-xs leading-5 text-ink-2 max-md:hidden">{c.usedBy.map((u) => u.label).join(', ')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {open && <ConnectionSheet key={open.id} c={open} focus={focus} />}
    </div>
  );
}

function ConnectionSheet({ c, focus }: { c: Connection; focus?: string }) {
  const { testConnection, setConnectionSecret, setConnectionEnabled, saveConnection, toast, customerOf } = useStore();
  const { base, canManage } = useAdmin();
  const go = useGo();
  const now = useNow(1000);
  const state = connectionState(c, now);
  const [secretOpen, setSecretOpen] = useState(canManage && focus === 'secret');
  const [editing, setEditing] = useState(false);
  const [offOpen, setOffOpen] = useState(false);
  const [url, setUrl] = useState(c.url);
  const [account, setAccount] = useState(c.account);
  const [note, setNote] = useState('');
  const [error, setError] = useState<{ where: 'edit' | 'off' | 'test'; text: string } | null>(null);
  const [secretDirty, setSecretDirty] = useState(false);
  const onDirty = useCallback((d: boolean) => setSecretDirty(d), []);
  const dirty = secretDirty || (editing && (url !== c.url || account !== c.account)) || (offOpen && note.trim().length > 0);

  const test = () => {
    const done = testConnection(c.id);
    if (done.ok) {
      setError(null);
      toast(done.text);
    } else setError({ where: 'test', text: done.text });
  };
  const turnOn = () => {
    const done = setConnectionEnabled(c.id, true, '');
    if (done.ok) toast(done.text, done.undo);
    else setError({ where: 'off', text: done.text });
  };
  const turnOff = () => {
    const done = setConnectionEnabled(c.id, false, note);
    if (!done.ok) return setError({ where: 'off', text: done.text });
    toast(done.text, done.undo);
    setOffOpen(false);
    setNote('');
  };
  const save = () => {
    const done = saveConnection(c.id, { url, account });
    if (!done.ok) return setError({ where: 'edit', text: done.text });
    toast(done.text, done.undo);
    setEditing(false);
    setError(null);
  };
  const openSecret = () => {
    setSecretOpen(true);
    window.setTimeout(() => document.getElementById(`secret-${c.id}`)?.scrollIntoView({ block: 'center' }), 0);
  };

  const since = failingSince(c);
  const lastOk = c.checks.find((x) => x.ok);
  const secretAction = `${state === 'expiring' ? 'เปลี่ยน' : 'ใส่'} ${c.secretLabel} ใหม่`;
  const primary =
    !canManage || secretOpen
      ? null
      : state === 'off'
        ? { label: 'เปิดใช้อีกครั้ง', icon: Power, run: turnOn }
        : needsSecret(c, state)
          ? { label: secretAction, icon: PlugZap, run: openSecret }
          : { label: 'ทดสอบตอนนี้', icon: RotateCw, run: test };
  const primaryButton = primary && (
    <Button onClick={primary.run} className="pointer-coarse:min-h-11" data-action data-primary>
      <primary.icon {...ICON_SM} />
      {primary.label}
    </Button>
  );

  return (
    <Sheet title={c.name} onClose={() => go('/connections')} width={600} dirty={dirty}>
      <div className="grid gap-3 pt-3" data-sheet="connection">
        {state === 'off' && c.disabled ? (
          <Banner tone="gray" title={`ปิดอยู่ตั้งแต่ ${fmtDateTime(c.disabled.at)} โดย ${c.disabled.by}`} action={primaryButton}>
            <p>{c.disabled.note}</p>
            <p className="mt-1">
              <Breaks items={c.usedBy} lead="ระหว่างนี้ไม่ได้ข้อมูลจากระบบนี้:" />
            </p>
          </Banner>
        ) : state === 'failing' ? (
          <Banner tone="red" title={replacedSinceFail(c) ? `เปลี่ยน ${c.secretLabel} แล้ว ยังรอผลทดสอบ` : `เชื่อมต่อไม่ได้${since ? ` ตั้งแต่ ${fmtTime(since)} (${fmtAge(now - since)})` : ''}`} action={primaryButton}>
            <p>
              ตรวจล่าสุด: <span className="font-mono">{c.checks[0]?.text}</span>
            </p>
            <p>
              <Breaks items={c.usedBy} lead="หยุดอยู่:" />
            </p>
          </Banner>
        ) : state === 'expired' && c.secretExpiresAt ? (
          <Banner tone="red" title={`${c.secretLabel} หมดอายุเมื่อ ${fmtDateTime(c.secretExpiresAt)}`} action={primaryButton}>
            <p>
              <Breaks items={c.usedBy} lead="หยุดอยู่:" />
            </p>
          </Banner>
        ) : state === 'expiring' && c.secretExpiresAt ? (
          <Banner tone="amber" title={`${c.secretLabel} หมดอายุในอีก ${daysLeft(c.secretExpiresAt, now)} วัน (${fmtDate(c.secretExpiresAt)})`} action={primaryButton}>
            <p>
              <Breaks items={c.usedBy} lead="ถ้าหมดอายุ จะหยุด:" />
            </p>
          </Banner>
        ) : (
          primaryButton && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] leading-5 text-ink-2">ใช้งานได้ ผ่านการตรวจล่าสุด {c.checks[0] ? ago(c.checks[0].at, now) : ''}</span>
              <span className="ml-auto">{primaryButton}</span>
            </div>
          )
        )}
        {error?.where === 'test' && <p className="text-[13px] leading-5 text-bad" role="alert">{error.text}</p>}
      </div>

      <Part title="ใช้ทำอะไร">
        <p className="text-[13px] leading-5">{c.purpose}</p>
        <p className="mt-1 text-[13px] leading-5 text-ink-2">
          <Breaks items={c.usedBy} lead="ถ้าใช้ไม่ได้ จะกระทบ" />
        </p>
        {c.customerId && <p className={cn(NOTE, 'mt-1')}>ของ{customerOf(c.customerId)?.name} ใช้กับลูกค้ารายนี้รายเดียว</p>}
      </Part>

      <Part title={c.secretLabel}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 max-sm:grid-cols-1">
          <Fact label="ตั้งล่าสุด">
            <span className="font-mono">{fmtDateTime(c.secretSetAt)}</span> โดย {c.secretSetBy}
          </Fact>
          <Fact label="หมดอายุ">
            {c.secretExpiresAt === null ? (
              'ไม่มีวันหมดอายุ'
            ) : (
              <span className={cn(state === 'expired' && 'text-bad', state === 'expiring' && 'text-warn')}>
                <span className="font-mono">{fmtDate(c.secretExpiresAt)}</span> · {daysLeft(c.secretExpiresAt, now) <= 0 ? 'หมดแล้ว' : `อีก ${daysLeft(c.secretExpiresAt, now)} วัน`}
              </span>
            )}
          </Fact>
        </dl>
        <p className={cn(NOTE, 'mt-2')}>ค่าที่บันทึกแล้วไม่แสดงอีก เปลี่ยนได้อย่างเดียว</p>
        {canManage &&
          (secretOpen ? (
            <div className="mt-3">
              <SecretForm
                id={`secret-${c.id}`}
                label={c.secretLabel}
                expiry="optional"
                submit={`บันทึก ${c.secretLabel}`}
                onDirty={onDirty}
                onCancel={() => setSecretOpen(false)}
                onSubmit={(value, expiresAt) => {
                  const done = setConnectionSecret(c.id, value, expiresAt);
                  if (done.ok) {
                    toast(done.text);
                    setSecretOpen(false);
                  }
                  return done;
                }}
              />
            </div>
          ) : (
            !needsSecret(c, state) && (
              <Button variant="outline" size="sm" className="mt-3 pointer-coarse:min-h-11" onClick={openSecret} data-action>
                {secretAction}
              </Button>
            )
          ))}
      </Part>

      <Part
        title="ที่อยู่และบัญชี"
        aside={
          canManage &&
          !editing && (
            <Button variant="ghost" size="xs" className="pointer-coarse:min-h-11" onClick={() => setEditing(true)} data-action>
              <Pencil />
              แก้
            </Button>
          )
        }
      >
        {editing ? (
          <form
            className="grid gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Field label="ที่อยู่ (URL)">
              <Input className="font-mono pointer-coarse:min-h-11" value={url} aria-invalid={error?.where === 'edit' || undefined} onChange={(e) => setUrl(e.target.value)} autoFocus />
            </Field>
            <Field label="บัญชีที่ IM2 ใช้เข้า" hint="ไม่ใช่ความลับ">
              <Input className="font-mono pointer-coarse:min-h-11" value={account} onChange={(e) => setAccount(e.target.value)} />
            </Field>
            {error?.where === 'edit' && <p className="text-[13px] leading-5 text-bad" role="alert">{error.text}</p>}
            <div className="flex gap-2">
              <Button type="submit" variant="outline" className="pointer-coarse:min-h-11" data-action>
                บันทึก
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="pointer-coarse:min-h-11"
                onClick={() => {
                  setEditing(false);
                  setUrl(c.url);
                  setAccount(c.account);
                  setError(null);
                }}
              >
                ยกเลิก
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-y-2">
            <Fact label="ที่อยู่" mono>
              {c.url}
            </Fact>
            <Fact label="บัญชีที่ IM2 ใช้เข้า" mono>
              {c.account}
            </Fact>
            <Fact label="แก้ล่าสุด">
              <span className="font-mono">{fmtDateTime(c.updatedAt)}</span> โดย {c.updatedBy}
            </Fact>
          </dl>
        )}
      </Part>

      <Part title="การตรวจ" aside={`${CHECKS_KEPT} ครั้งล่าสุด · ตรวจเองทุก ${CHECK_EVERY_MIN} นาที`}>
        <p className="mb-2 text-[13px] leading-5 text-ink-2">
          {c.checks.length === 0
            ? 'ยังไม่เคยตรวจ'
            : lastOk
              ? <>ผ่านล่าสุด <span className="font-mono">{fmtWhen(lastOk.at, now)}</span>{c.quota && <> · โควตาวันนี้ <span className="font-mono">{c.quota.used.toLocaleString()} / {c.quota.limit.toLocaleString()}</span> ครั้งต่อ{c.quota.per === 'day' ? 'วัน' : 'นาที'}</>}</>
              : `ไม่ผ่านเลยใน ${c.checks.length} ครั้งล่าสุด`}
        </p>
        <ol className="grid rounded-lg border" data-checks>
          {c.checks.map((x, i) => (
            <li key={`${x.at}-${i}`} className="grid grid-cols-[96px_14px_64px_minmax(0,1fr)] items-baseline gap-x-2 border-b px-3 py-1.5 text-xs leading-[18px] last:border-b-0 max-sm:grid-cols-[80px_14px_minmax(0,1fr)]">
              <span className="font-mono text-muted-foreground">{fmtWhen(x.at, now)}</span>
              <span className={cn('size-2 translate-y-[-1px] rounded-full', x.ok ? 'bg-ink-3' : 'bg-bad')} aria-label={x.ok ? 'ผ่าน' : 'ไม่ผ่าน'} />
              <span className="font-mono text-muted-foreground max-sm:hidden">{x.ms} ms</span>
              <span className={cn('truncate', !x.ok && 'text-bad')} title={x.text}>
                {x.text}
              </span>
            </li>
          ))}
        </ol>
        {canManage && state !== 'off' && primary?.label !== 'ทดสอบตอนนี้' && (
          <Button variant="outline" size="sm" className="mt-3 pointer-coarse:min-h-11" onClick={test} data-action>
            <RotateCw />
            ทดสอบตอนนี้
          </Button>
        )}
      </Part>

      {canManage && state !== 'off' && (
        <Part title="ปิดการเชื่อมต่อ">
          {offOpen ? (
            <div className="grid gap-3">
              <p className="text-[13px] leading-5 text-ink-2">
                ระหว่างปิด IM2 หยุดตรวจและไม่เรียก {c.name} <Breaks items={c.usedBy} lead="จะไม่ได้ข้อมูล:" />
              </p>
              <Field label="เหตุผลที่ปิด" hint="คนที่มาเจอจะได้รู้ว่าทำไมและเปิดเมื่อไร">
                <Textarea value={note} rows={2} autoFocus onChange={(e) => setNote(e.target.value)} aria-invalid={error?.where === 'off' || undefined} />
              </Field>
              {error?.where === 'off' && <p className="text-[13px] leading-5 text-bad" role="alert">{error.text}</p>}
              <div className="flex gap-2">
                <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad pointer-coarse:min-h-11" disabled={!note.trim()} onClick={turnOff} data-action>
                  ปิด {c.name}
                </Button>
                <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setOffOpen(false)}>
                  ยกเลิก
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => setOffOpen(true)} data-action>
              <Power />
              ปิดการเชื่อมต่อ
            </Button>
          )}
        </Part>
      )}

      <p className="-mx-5 px-5 pt-1 text-xs leading-[18px]">
        <a className={LINK} href={hrefOf(base, `/log/${c.id}`)}>
          ดูบันทึกการเปลี่ยนของ {c.name}
        </a>
      </p>
    </Sheet>
  );
}
