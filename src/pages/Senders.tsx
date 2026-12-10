import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { AlertTriangle, Check, KeyRound, PlugZap, Plus, RotateCw, Send, Trash2, X } from 'lucide-react';
import { fmtAge, fmtDate, fmtDateTime, fmtTime, navigate, useNow } from '../lib';
import { defaultSmtp, needsAction, SEND_CAUSE_LABEL, SMTP_KIND_LABEL, smtpOf, smtpProblem } from '../sends';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { Field, ICON_SM, Pill, Segmented, Toggle, type Tone } from '../ui';
import type { Customer, SendAttempt, SmtpConfig } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Item } from '@/components/ui/item';
import { NativeSelect } from '@/components/ui/native-select';

const NOTE = 'text-xs leading-[18px] text-muted-foreground';
const H3 = 'text-base leading-6 font-medium';
const LINK = 'text-brand underline-offset-4 hover:underline';
const DAY = 86_400_000;
/* A secret this close to running out is worth a look before it stops the mail. */
const SOON = 30 * DAY;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The lifetimes Azure offers for a client secret. */
const MONTHS = [6, 12, 18, 24];
const NEW = 'new';
const DOT: Record<Tone, string> = { red: 'bg-bad', orange: 'bg-[var(--orange)]', amber: 'bg-warn', accent: 'bg-brand', blue: 'bg-info', green: 'bg-ok', gray: 'bg-ink-3' };

/* What the form edits. Secrets, test results and who-changed-what are kept by the store and never typed here. */
const FIELD_KEYS = ['name', 'kind', 'host', 'port', 'security', 'username', 'tenantId', 'clientId', 'from', 'fromName', 'mode', 'behalfOf', 'isDefault'] as const;
type Fields = Pick<SmtpConfig, (typeof FIELD_KEYS)[number]>;
type ErrorKey = 'name' | 'host' | 'port' | 'username' | 'tenantId' | 'clientId' | 'from' | 'behalfOf' | 'secret';

interface Draft {
  fields: Fields;
  /* null keeps the stored secret; a string is a new one being typed. */
  secret: string | null;
  months: number;
  touched: ErrorKey[];
  /* Save or test was pressed once, so every problem shows, not only the fields already left. */
  tried: boolean;
}

interface Outcome {
  key: string;
  at: number;
  ok: boolean;
  text: string;
}

const fieldsOf = (cfg: SmtpConfig) => Object.fromEntries(FIELD_KEYS.map((k) => [k, cfg[k]])) as Fields;
const freshDraft = (cfg: SmtpConfig, isNew: boolean): Draft => ({ fields: fieldsOf(cfg), secret: isNew ? '' : null, months: 24, touched: [], tried: false });
/* Padded, because Thai runs words together but an English term inside it needs its spaces; HTML folds any extra. */
const secretName = (kind: SmtpConfig['kind']) => (kind === 'o365' ? ' client secret ' : 'รหัสผ่าน');

function addMonths(ts: number, months: number) {
  const d = new Date(ts);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

function blankConfig(): SmtpConfig {
  return {
    id: NEW,
    name: '',
    kind: 'smtp',
    host: '',
    port: 587,
    security: 'starttls',
    username: '',
    tenantId: '',
    clientId: '',
    from: '',
    fromName: '',
    mode: 'direct',
    behalfOf: '',
    isDefault: false,
    secretSetAt: 0,
    secretSetBy: '',
    secretExpiresAt: null,
    lastTest: null,
    updatedAt: 0,
    updatedBy: '',
  };
}

/* One line for the list: a problem first, then a secret about to run out, then the last test. */
function healthOf(cfg: SmtpConfig, now: number): { tone: Tone; text: string; title?: string } {
  const problem = smtpProblem(cfg, now);
  if (problem) return { tone: 'red', text: problem };
  if (cfg.secretExpiresAt !== null && cfg.secretExpiresAt - now < SOON) {
    return { tone: 'amber', text: `${secretName(cfg.kind)} หมดอายุในอีก ${fmtAge(cfg.secretExpiresAt - now)}`, title: fmtDateTime(cfg.secretExpiresAt) };
  }
  if (!cfg.lastTest) return { tone: 'gray', text: 'ยังไม่ได้ทดสอบ' };
  const ago = now - cfg.lastTest.at < 60_000 ? 'เมื่อสักครู่' : `${fmtAge(now - cfg.lastTest.at)}ที่แล้ว`;
  return { tone: cfg.lastTest.ok ? 'green' : 'red', text: `ทดสอบ${cfg.lastTest.ok ? 'ผ่าน' : 'ไม่ผ่าน'} ${ago}`, title: fmtDateTime(cfg.lastTest.at) };
}

/* The store's test, for settings that are not saved yet: same answers, nothing recorded. */
function simulateTest(cfg: SmtpConfig, now: number) {
  if (smtpProblem(cfg, now)) {
    return { ok: false, text: cfg.kind === 'o365' ? 'Microsoft 365 ไม่ให้ token: client secret หมดอายุ (AADSTS7000222)' : '535 5.7.8 Authentication credentials invalid' };
  }
  return { ok: true, text: cfg.kind === 'o365' ? `ได้ token และเปิดกล่องเมล ${cfg.from} ได้` : `เชื่อมต่อ ${cfg.host}:${cfg.port} และยืนยันตัวตนผ่าน` };
}

function errorsOf(d: Draft, base: SmtpConfig, isNew: boolean, smtps: SmtpConfig[]) {
  const f = d.fields;
  const e: Partial<Record<ErrorKey, string>> = {};
  const name = f.name.trim();
  if (!name) e.name = 'ตั้งชื่อผู้ส่ง';
  else if (smtps.some((s) => s.id !== base.id && s.name.trim() === name)) e.name = 'ชื่อนี้มีอยู่แล้ว';
  if (f.kind === 'smtp') {
    if (!f.host.trim()) e.host = 'ใส่ host ของเซิร์ฟเวอร์เมล';
    if (!Number.isInteger(f.port) || f.port < 1 || f.port > 65535) e.port = 'port ต้องอยู่ระหว่าง 1 ถึง 65535';
    if (!f.username.trim()) e.username = 'ใส่ชื่อผู้ใช้';
  } else {
    for (const [key, label] of [
      ['tenantId', 'Tenant ID'],
      ['clientId', 'Client ID'],
    ] as const) {
      const value = f[key].trim();
      if (!GUID.test(value)) e[key] = value ? `${label} ต้องเป็น GUID 36 ตัวอักษร เช่น 0a7d3b91-2c64-4f1e-8b5d-c93e6f20a714` : `ใส่ ${label}`;
    }
  }
  const from = f.from.trim();
  if (!EMAIL.test(from)) e.from = from ? 'อีเมลไม่ถูกรูปแบบ' : f.kind === 'o365' ? 'ใส่กล่องเมลที่ใช้ส่ง' : 'ใส่อีเมลผู้ส่ง';
  const behalf = f.behalfOf.trim();
  if (f.mode === 'behalf' && !EMAIL.test(behalf)) e.behalfOf = behalf ? 'อีเมลไม่ถูกรูปแบบ' : 'ใส่อีเมลที่จะส่งในนามของ';
  /* A new sender, or one that changed kind, has no secret that fits it yet. */
  const needSecret = isNew || f.kind !== base.kind;
  if ((needSecret || d.secret !== null) && !d.secret) {
    const what = secretName(f.kind);
    e.secret = isNew ? `ใส่${what}` : needSecret ? `เปลี่ยนประเภทแล้ว ต้องใส่${what}ใหม่` : `ใส่${what}ใหม่ หรือกด ไม่เปลี่ยน`;
  }
  return e;
}

/* After an action that shows problems, the first one gets the cursor. */
const focusFirstError = () => window.setTimeout(() => document.querySelector<HTMLElement>('.sender-detail [aria-invalid="true"]')?.focus(), 0);

export function SendersPage({ senderId }: { senderId?: string }) {
  const { smtps, customers, sends, customerOf, saveSmtp, removeSmtp, testSmtp, retrySend, toast, me, can } = useStore();
  /* Senders edit only tests; adding, editing, deleting and the secret are manage. Resending stuck mail is deliveries edit. */
  const canManage = can('senders', 'manage');
  const canTest = can('senders', 'edit');
  const canRetry = can('deliveries', 'edit');
  const now = useNow(30_000);
  const [blank, setBlank] = useState(blankConfig);
  const creating = senderId === NEW && canManage;
  const base = creating ? blank : (smtps.find((s) => s.id === senderId) ?? defaultSmtp(smtps));
  const key = creating ? NEW : base.id;

  const [edit, setEdit] = useState<{ key: string; draft: Draft } | null>(null);
  /* Something asked for while there are unsaved changes; it waits for save or discard. */
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [localTest, setLocalTest] = useState<Outcome | null>(null);
  const [mailTo, setMailTo] = useState('');
  const [mailToError, setMailToError] = useState('');
  const [mailResult, setMailResult] = useState<Outcome | null>(null);
  const [retried, setRetried] = useState<(Outcome & { sent: number; total: number }) | null>(null);

  /* Another sender, another form: nothing typed for the last one carries over. */
  useEffect(() => {
    setEdit((e) => (e && e.key !== key ? null : e));
    setPending(null);
    setBlocked(false);
    setMailToError('');
    /* On a phone the list is a strip that swipes; keep the open sender in it. */
    document.querySelector('.split-nav [aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [key]);

  const draft = edit?.key === key ? edit.draft : freshDraft(base, creating);
  const f = draft.fields;
  const setDraft = (patch: Partial<Draft>) => setEdit({ key, draft: { ...draft, ...patch } });
  const setFields = (patch: Partial<Fields>) => setDraft({ fields: { ...f, ...patch } });
  const touch = (k: ErrorKey) => !draft.touched.includes(k) && setDraft({ touched: [...draft.touched, k] });

  const changed = JSON.stringify(f) !== JSON.stringify(fieldsOf(base)) || !!draft.secret;
  const errors = errorsOf(draft, base, creating, smtps);
  const shown = (k: ErrorKey) => (draft.tried || draft.touched.includes(k) ? errors[k] : undefined);
  const hint = (k: ErrorKey, note?: ReactNode) => {
    const err = shown(k);
    return err ? <span className="text-bad">{err}</span> : note;
  };
  const needSecret = creating || f.kind !== base.kind;
  const secretOpen = needSecret || draft.secret !== null;

  /* The settings as they would be if saved now: what a test of unsaved changes runs against. */
  const effective: SmtpConfig = {
    ...base,
    ...f,
    ...(draft.secret ? { secretExpiresAt: f.kind === 'o365' ? addMonths(Date.now(), draft.months) : null } : {}),
  };

  const users = creating ? [] : customers.filter((c) => smtpOf(c, smtps).id === base.id);
  const stuck = creating ? [] : sends.filter((s) => s.smtpId === base.id && needsAction(s) && s.cause === 'smtp-auth');
  const problem = creating ? null : smtpProblem(base, now);
  const expiresSoon = !creating && !problem && base.secretExpiresAt !== null && base.secretExpiresAt - now < SOON;

  const guard = (run: () => void) => {
    if (changed) setPending({ run });
    else run();
  };
  const guardClick = (href: string) => (e: MouseEvent) => {
    if (!changed) return;
    e.preventDefault();
    setPending({ run: () => navigate(href) });
  };

  const save = (after?: () => void) => {
    if (Object.keys(errors).length) {
      setDraft({ tried: true });
      setPending(null);
      focusFirstError();
      return;
    }
    const at = Date.now();
    const trimmed: Fields = {
      ...f,
      name: f.name.trim(),
      host: f.host.trim(),
      username: f.username.trim(),
      tenantId: f.tenantId.trim(),
      clientId: f.clientId.trim(),
      from: f.from.trim(),
      fromName: f.fromName.trim(),
      behalfOf: f.mode === 'behalf' ? f.behalfOf.trim() : '',
    };
    const next: SmtpConfig = {
      ...base,
      ...trimmed,
      id: creating ? `smtp-${at.toString(36)}` : base.id,
      updatedAt: at,
      updatedBy: me.name,
      /* A new secret starts a new history: the old test said nothing about it. */
      ...(draft.secret ? { secretSetAt: at, secretSetBy: me.name, secretExpiresAt: f.kind === 'o365' ? addMonths(at, draft.months) : null, lastTest: null } : {}),
    };
    const before = base;
    const formerDefault = defaultSmtp(smtps);
    saveSmtp(next);
    setEdit(null);
    setPending(null);
    setLocalTest(null);
    if (creating) {
      setBlank(blankConfig());
      toast(`เพิ่ม ${next.name} แล้ว`, () => {
        removeSmtp(next.id);
        if (next.isDefault) saveSmtp(formerDefault);
      });
      navigate(`/senders/${next.id}`);
    } else {
      toast(draft.secret ? `บันทึก ${next.name} พร้อม${secretName(next.kind)}ใหม่แล้ว` : `บันทึก ${next.name} แล้ว`, () => {
        saveSmtp(before);
        /* Taking back "use as Default" hands the mark back to the one that had it. */
        if (next.isDefault && !before.isDefault) saveSmtp(formerDefault);
      });
    }
    after?.();
  };

  const cancel = () => {
    setEdit(null);
    setPending(null);
    if (creating) navigate('/senders');
  };

  const startNew = () =>
    guard(() => {
      setEdit(null);
      setBlank(blankConfig());
      navigate(`/senders/${NEW}`);
    });

  const changeSecret = () => {
    setDraft({ secret: '' });
    window.setTimeout(() => document.getElementById('sender-secret')?.focus(), 0);
  };

  const remove = () => {
    if (users.length) {
      setBlocked(true);
      return;
    }
    const gone = base;
    removeSmtp(gone.id);
    navigate('/senders');
    toast(`ลบ ${gone.name} แล้ว`, () => {
      saveSmtp(gone);
      navigate(`/senders/${gone.id}`);
    });
  };

  const CONNECTION: ErrorKey[] = f.kind === 'smtp' ? ['host', 'port', 'username', 'from', 'secret'] : ['tenantId', 'clientId', 'from', 'secret'];
  const runTest = () => {
    if (CONNECTION.some((k) => errors[k])) {
      setDraft({ tried: true });
      focusFirstError();
      return;
    }
    const at = Date.now();
    if (!creating && !changed) {
      testSmtp(base.id);
      setLocalTest(null);
    } else setLocalTest({ key, at, ...simulateTest(effective, at) });
  };

  const sendTestMail = () => {
    const to = mailTo.trim();
    if (!EMAIL.test(to)) {
      setMailToError(to ? 'อีเมลไม่ถูกรูปแบบ' : 'ใส่อีเมลที่จะรับเมลทดสอบ');
      window.setTimeout(() => document.getElementById('sender-mail-to')?.focus(), 0);
      return;
    }
    setMailToError('');
    const at = Date.now();
    const broken = smtpProblem(effective, at);
    const shownFrom = f.mode === 'behalf' ? f.behalfOf.trim() : f.from.trim();
    setMailResult({
      key,
      at,
      ok: !broken,
      text: broken
        ? `ส่งไม่ออก: ${effective.kind === 'o365' ? `AADSTS7000222: The provided client secret keys for app '${effective.name}' are expired.` : '535 5.7.8 Authentication credentials invalid'}`
        : `ส่งถึง ${to} แล้ว ดูในกล่องเมลว่าผู้ส่งขึ้นเป็น ${f.fromName.trim() || shownFrom}`,
    });
  };

  const retryAll = () => {
    const results = stuck.map((s) => retrySend(s.id));
    const sent = results.filter((r) => r.state === 'sent').length;
    setRetried({ key, at: Date.now(), ok: sent === results.length, text: '', sent, total: results.length });
    toast(sent === results.length ? `ส่งใหม่แล้ว ${sent} เมล` : `ส่งใหม่ได้ ${sent} จาก ${results.length} เมล ที่เหลือยังไม่สำเร็จ`);
  };

  const test = localTest?.key === key && (!base.lastTest || localTest.at > base.lastTest.at) ? { ...localTest, unsaved: true } : base.lastTest ? { ...base.lastTest, unsaved: false } : null;
  const ordered = [...smtps].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  const kindLabel = SMTP_KIND_LABEL[f.kind];
  const secretLabel = f.kind === 'o365' ? 'Client secret' : 'รหัสผ่าน';

  const fromField = (
    <Field label={f.kind === 'o365' ? 'กล่องเมลที่ใช้ส่ง' : 'อีเมลผู้ส่ง'} hint={hint('from', f.kind === 'o365' ? 'กล่องเมลใน Microsoft 365 ที่แอปส่งเมลออกไป' : undefined)}>
      <Input className="font-mono" type="email" value={f.from} aria-invalid={!!shown('from')} onChange={(e) => setFields({ from: e.target.value })} onBlur={() => touch('from')} />
    </Field>
  );

  return (
    <>
      <PageBar title="ผู้ส่งเมล" meta={<span className="font-mono text-sm text-muted-foreground">{smtps.length}</span>}>
        {canManage && (
          <Button variant="outline" size="sm" onClick={startNew} disabled={creating}>
            <Plus {...ICON_SM} className="text-muted-foreground" />
            เพิ่มผู้ส่ง
          </Button>
        )}
      </PageBar>
      <div className="split">
        <aside className="split-list border-r max-md:border-r-0 max-md:border-b" aria-label="รายการผู้ส่งเมล">
          <nav className="split-nav flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-4 max-md:flex-row max-md:overflow-x-auto max-md:p-3">
            {creating && (
              <Item asChild size="sm" variant="outline" className="picked flex-none flex-col items-stretch gap-0.5 rounded-lg border-picked bg-picked p-3 max-md:w-[248px]">
                <a href={`#/senders/${NEW}`} aria-current="true">
                  <span className="truncate">{f.name.trim() || 'ผู้ส่งใหม่'}</span>
                  <span className={NOTE}>{kindLabel} · ยังไม่บันทึก</span>
                </a>
              </Item>
            )}
            {ordered.map((cfg) => (
              <SenderCard
                key={cfg.id}
                cfg={cfg}
                active={!creating && cfg.id === base.id}
                users={customers.filter((c) => smtpOf(c, smtps).id === cfg.id).length}
                stuck={sends.filter((s) => s.smtpId === cfg.id && needsAction(s) && s.cause === 'smtp-auth').length}
                now={now}
                onClick={guardClick(`/senders/${cfg.id}`)}
              />
            ))}
          </nav>
        </aside>

        <section className="split-detail sender-detail" aria-label={creating ? 'ผู้ส่งใหม่' : base.name}>
          <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b p-4 max-md:px-3 max-md:py-3">
            <div className="flex min-w-[12rem] flex-1 flex-col">
              <h2 className="text-[22px] leading-[30px] font-normal [overflow-wrap:anywhere]">{creating ? f.name.trim() || 'ผู้ส่งใหม่' : base.name}</h2>
              <span className={NOTE}>
                {creating ? (
                  'ยังไม่บันทึก ใส่ข้อมูลแล้วกดเพิ่มผู้ส่ง'
                ) : (
                  <>
                    {SMTP_KIND_LABEL[base.kind]}
                    {base.isDefault && ' · ค่าเริ่มต้น'} · แก้ล่าสุด <span className="font-mono">{fmtDateTime(base.updatedAt)}</span> โดย {base.updatedBy}
                  </>
                )}
              </span>
            </div>
            {creating || changed ? (
              <div className="flex flex-wrap items-center gap-2">
                {changed && <Pill tone="amber">ยังไม่บันทึก</Pill>}
                <Button type="submit" form="sender-form">
                  <Check {...ICON_SM} />
                  {creating ? 'เพิ่มผู้ส่ง' : 'บันทึก'}
                </Button>
                <Button variant="outline" onClick={cancel}>
                  ยกเลิก
                </Button>
              </div>
            ) : (
              canManage &&
              !base.isDefault && (
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`ลบ ${base.name}`} title="ลบผู้ส่งนี้" onClick={remove}>
                  <Trash2 {...ICON_SM} />
                </Button>
              )
            )}
          </header>

          {(pending || blocked || problem || expiresSoon || (stuck.length > 0 && !creating)) && (
            <div className="flex flex-none flex-col gap-2 px-4 pt-3 max-md:px-3">
              {pending && (
                <Alert variant="warning" className="flex flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                  <AlertTriangle />
                  <AlertTitle className="flex-1">มีการแก้ที่ยังไม่บันทึก</AlertTitle>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" onClick={() => save(pending.run)}>
                      บันทึกแล้วไปต่อ
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-bad text-bad hover:text-bad dark:border-bad"
                      onClick={() => {
                        const run = pending.run;
                        setPending(null);
                        setEdit(null);
                        run();
                      }}
                    >
                      ทิ้งการแก้ไข
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
                      แก้ต่อ
                    </Button>
                  </div>
                </Alert>
              )}

              {blocked && (
                <Alert variant="warning" className="pr-10">
                  <AlertTriangle />
                  <AlertTitle>
                    ลบ {base.name} ไม่ได้ ลูกค้า {users.length} รายยังส่งผ่านผู้ส่งนี้
                  </AlertTitle>
                  <AlertDescription>
                    <span>
                      {users.map((c, i) => (
                        <span key={c.id}>
                          {i > 0 && ', '}
                          <a className={LINK} href={`#/customers/${c.id}`}>
                            {c.name}
                          </a>
                        </span>
                      ))}
                    </span>
                    <span>เปลี่ยนผู้ส่งของลูกค้าเหล่านี้ที่หน้าลูกค้าก่อน แล้วจึงลบ</span>
                  </AlertDescription>
                  <Button variant="ghost" size="icon-sm" className="absolute top-1.5 right-1.5 text-muted-foreground" aria-label="ปิด" onClick={() => setBlocked(false)}>
                    <X {...ICON_SM} />
                  </Button>
                </Alert>
              )}

              {problem ? (
                <Alert className="flex flex-wrap items-center gap-x-3 gap-y-2 border-transparent bg-bad-wash text-foreground [&>svg]:translate-y-0 [&>svg]:text-bad">
                  <AlertTriangle />
                  <div className="min-w-[14rem] flex-1">
                    <AlertTitle>ส่งเมลผ่านผู้ส่งนี้ไม่ได้: {problem}</AlertTitle>
                    <AlertDescription className="text-ink-2">
                      {users.length > 0 && `ลูกค้า ${users.length} รายส่งไม่ได้`}
                      {stuck.length > 0 && ` · ค้าง ${stuck.length} เมล`}
                      {canManage &&
                        (base.kind === 'o365'
                          ? ' · สร้าง client secret ใหม่ใน Azure (App registrations › Certificates & secrets) แล้วใส่ที่นี่'
                          : ' · ขอรหัสผ่านใหม่จากผู้ดูแลเซิร์ฟเวอร์เมล แล้วใส่ที่นี่')}
                    </AlertDescription>
                  </div>
                  {secretOpen ? (
                    <span className={NOTE}>บันทึกแล้วจึงส่งเมลที่ค้างใหม่ได้</span>
                  ) : (
                    canManage && (
                      <Button size="sm" onClick={changeSecret}>
                        <KeyRound {...ICON_SM} />
                        ใส่ {secretName(base.kind)} ใหม่
                      </Button>
                    )
                  )}
                </Alert>
              ) : stuck.length > 0 ? (
                <Alert variant="info" className="flex flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                  <RotateCw />
                  <div className="min-w-[14rem] flex-1">
                    <AlertTitle>ผู้ส่งนี้ใช้ได้แล้ว ยังค้าง {stuck.length} เมลที่ส่งไม่สำเร็จ</AlertTitle>
                    <AlertDescription>{!canRetry ? 'เมลเดิมยังเก็บไว้ในประวัติการส่ง' : changed ? 'บันทึกการแก้ก่อน แล้วจึงส่งใหม่' : 'ส่งใหม่ด้วยผู้รับและข้อมูลเคสตอนนี้ เมลเดิมยังเก็บไว้ในประวัติการส่ง'}</AlertDescription>
                  </div>
                  {!changed && canRetry && (
                    <Button onClick={retryAll}>
                      <Send {...ICON_SM} />
                      ส่งใหม่ {stuck.length} เมลที่ค้าง
                    </Button>
                  )}
                </Alert>
              ) : (
                expiresSoon &&
                base.secretExpiresAt !== null && (
                  <Alert variant="warning" className="flex flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                    <AlertTriangle />
                    <div className="min-w-[14rem] flex-1">
                      <AlertTitle>
                        {secretName(base.kind)} หมดอายุในอีก {fmtAge(base.secretExpiresAt - now)} (<span className="font-mono">{fmtDateTime(base.secretExpiresAt)}</span>)
                      </AlertTitle>
                      <AlertDescription>
                        {users.length > 0 ? `หลังจากนั้นลูกค้า ${users.length} รายจะส่งเมลไม่ได้${canManage ? ' ใส่ secret ใหม่ไว้ก่อน' : ''}` : canManage ? 'ใส่ secret ใหม่ไว้ก่อนหมดอายุ' : 'ยังไม่มีลูกค้าใช้ผู้ส่งนี้'}
                      </AlertDescription>
                    </div>
                    {!secretOpen && canManage && (
                      <Button variant="outline" size="sm" onClick={changeSecret}>
                        <KeyRound {...ICON_SM} />
                        ใส่{secretName(base.kind)}ใหม่
                      </Button>
                    )}
                  </Alert>
                )
              )}
            </div>
          )}

          {/* Wide: the form on the left, how it is doing on the right, each scrolling on its own. */}
          <div className="min-h-0 flex-1 overflow-auto xl:grid xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:overflow-hidden">
            <form
              id="sender-form"
              noValidate
              className="flex flex-col xl:min-h-0 xl:overflow-auto xl:border-r"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              {/* Read-only below manage: every value stays readable in its control. */}
              <fieldset disabled={!canManage} className="contents">
                <div className="flex flex-col gap-4 border-b p-4 max-md:px-3">
                  <Field label="ชื่อผู้ส่ง" hint={hint('name', 'ชื่อที่ทีมเห็นในรายการและหน้าลูกค้า ลูกค้าไม่เห็น')}>
                    <Input value={f.name} aria-invalid={!!shown('name')} autoFocus={creating} onChange={(e) => setFields({ name: e.target.value })} onBlur={() => touch('name')} />
                  </Field>
                  <Field label="ประเภท" hint={!creating && f.kind !== base.kind ? `เปลี่ยนประเภทแล้ว ต้องใส่${secretName(f.kind)}ใหม่ด้านล่าง` : undefined}>
                    <Segmented
                      disabled={!canManage}
                      label="ประเภทผู้ส่ง"
                      value={f.kind}
                      onChange={(kind) => setFields({ kind })}
                      options={[
                        { id: 'smtp', label: 'SMTP' },
                        { id: 'o365', label: 'Microsoft 365' },
                      ]}
                    />
                  </Field>
                </div>

                <div className="flex flex-col gap-4 border-b p-4 max-md:px-3">
                  <div>
                    <h3 className={H3}>การเชื่อมต่อ</h3>
                    <p className={NOTE}>
                      {f.kind === 'o365' ? (
                        <>
                          ส่งผ่าน Microsoft Graph ด้วยแอปใน Azure ที่ได้สิทธิ์ <span className="font-mono">Mail.Send</span> แบบ Application และผู้ดูแลกดยินยอมแล้ว
                        </>
                      ) : (
                        'เซิร์ฟเวอร์เมลที่รับเมลจาก IM2 ไปส่งต่อ'
                      )}
                    </p>
                  </div>
                  {f.kind === 'smtp' ? (
                    <>
                      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
                        <Field label="Host" hint={hint('host')}>
                          <Input className="font-mono" value={f.host} aria-invalid={!!shown('host')} onChange={(e) => setFields({ host: e.target.value })} onBlur={() => touch('host')} />
                        </Field>
                        <Field label="Port" hint={hint('port')}>
                          <Input
                            className="font-mono"
                            type="number"
                            min={1}
                            max={65535}
                            value={Number.isNaN(f.port) ? '' : f.port}
                            aria-invalid={!!shown('port')}
                            onChange={(e) => setFields({ port: e.target.value === '' ? NaN : Number(e.target.value) })}
                            onBlur={() => touch('port')}
                          />
                        </Field>
                      </div>
                      <Field label="การเข้ารหัส" hint={canManage ? 'เลือกแล้ว port จะเปลี่ยนตาม แก้ port เองได้ถ้าเซิร์ฟเวอร์ใช้ค่าอื่น' : undefined}>
                        <Segmented
                          disabled={!canManage}
                          label="การเข้ารหัสการเชื่อมต่อ"
                          value={f.security}
                          onChange={(security) => setFields({ security, port: security === 'ssl' ? 465 : 587 })}
                          options={[
                            { id: 'ssl', label: 'SSL · 465' },
                            { id: 'starttls', label: 'STARTTLS · 587' },
                          ]}
                        />
                      </Field>
                      <Field label="ชื่อผู้ใช้" hint={hint('username')}>
                        <Input className="font-mono" autoComplete="off" value={f.username} aria-invalid={!!shown('username')} onChange={(e) => setFields({ username: e.target.value })} onBlur={() => touch('username')} />
                      </Field>
                    </>
                  ) : (
                    <>
                      <Field label="Tenant ID" hint={hint('tenantId')}>
                        <Input className="font-mono" autoComplete="off" value={f.tenantId} aria-invalid={!!shown('tenantId')} onChange={(e) => setFields({ tenantId: e.target.value })} onBlur={() => touch('tenantId')} />
                      </Field>
                      <Field label="Client ID" hint={hint('clientId')}>
                        <Input className="font-mono" autoComplete="off" value={f.clientId} aria-invalid={!!shown('clientId')} onChange={(e) => setFields({ clientId: e.target.value })} onBlur={() => touch('clientId')} />
                      </Field>
                    </>
                  )}

                  {secretOpen ? (
                    <div className="flex flex-col gap-3">
                      <Field
                        label={creating || needSecret ? secretLabel : `${secretLabel} ใหม่`}
                        hint={hint('secret', f.kind === 'o365' ? 'ใช้ค่าในช่อง Value ไม่ใช่ Secret ID · บันทึกแล้วจะไม่แสดงอีก' : 'บันทึกแล้วจะไม่แสดงอีก')}
                      >
                        <Input
                          id="sender-secret"
                          className="font-mono"
                          type="password"
                          autoComplete="new-password"
                          value={draft.secret ?? ''}
                          aria-invalid={!!shown('secret')}
                          onChange={(e) => setDraft({ secret: e.target.value })}
                          onBlur={() => touch('secret')}
                        />
                      </Field>
                      {f.kind === 'o365' && (
                        <Field label="หมดอายุหลังจากนี้" hint={<>วันที่ <span className="font-mono">{fmtDate(addMonths(now, draft.months))}</span> ตั้งให้ตรงกับที่เลือกใน Azure</>}>
                          <NativeSelect wrapperClassName="w-full max-w-[14rem]" value={draft.months} onChange={(e) => setDraft({ months: Number(e.target.value) })}>
                            {MONTHS.map((m) => (
                              <option key={m} value={m}>
                                {m} เดือน
                              </option>
                            ))}
                          </NativeSelect>
                        </Field>
                      )}
                      {!needSecret && (
                        <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setDraft({ secret: null, touched: draft.touched.filter((k) => k !== 'secret') })}>
                          ไม่เปลี่ยน ใช้ {secretName(f.kind)} เดิม
                        </Button>
                      )}
                    </div>
                  ) : (
                    <SecretRow cfg={base} now={now} label={secretLabel} onChange={canManage ? changeSecret : undefined} />
                  )}

                  {f.kind === 'o365' && fromField}
                </div>

                <div className="flex flex-col gap-4 border-b p-4 max-md:px-3">
                  <div>
                    <h3 className={H3}>ผู้ส่งที่ลูกค้าเห็น</h3>
                    <p className={NOTE}>ลายเซ็นท้ายเมลไม่ได้ตั้งที่นี่ อยู่ในข้อความปิดท้ายของ <a className={LINK} href="#/templates">template เมล</a></p>
                  </div>
                  <div className={f.kind === 'smtp' ? 'form-2' : undefined}>
                    <Field label="ชื่อที่แสดง" hint={f.kind === 'smtp' ? undefined : 'เว้นว่างได้ ลูกค้าจะเห็นแค่อีเมล'}>
                      <Input value={f.fromName} onChange={(e) => setFields({ fromName: e.target.value })} />
                    </Field>
                    {f.kind === 'smtp' && fromField}
                  </div>
                  <Field label="วิธีส่ง">
                    <Segmented
                      disabled={!canManage}
                      label="วิธีส่ง"
                      value={f.mode}
                      onChange={(mode) => setFields({ mode })}
                      options={[
                        { id: 'direct', label: 'ส่งตรง' },
                        { id: 'behalf', label: 'ส่งในนามของ' },
                      ]}
                    />
                  </Field>
                  {f.mode === 'behalf' && (
                    <Field
                      label="ส่งในนามของ"
                      hint={hint(
                        'behalfOf',
                        f.kind === 'o365' ? (
                          <>
                            แอปต้องได้สิทธิ์ <span className="font-mono">Mail.Send.Shared</span> และกล่องเมลที่ใช้ส่งต้องได้สิทธิ์ Send on behalf ของอีเมลนี้
                          </>
                        ) : (
                          'เซิร์ฟเวอร์เมลต้องยอมให้ผู้ใช้นี้ส่งในนามของอีเมลนี้'
                        ),
                      )}
                    >
                      <Input className="font-mono" type="email" value={f.behalfOf} aria-invalid={!!shown('behalfOf')} onChange={(e) => setFields({ behalfOf: e.target.value })} onBlur={() => touch('behalfOf')} />
                    </Field>
                  )}
                  <div className="text-[13px] leading-5">
                    <span className="text-muted-foreground">ลูกค้าเห็นผู้ส่งเป็น </span>
                    <SeenAs fields={f} />
                  </div>
                </div>

                <div className="p-4 max-md:px-3">
                  {base.isDefault ? (
                    <div>
                      <h3 className={H3}>ค่าเริ่มต้น</h3>
                      <p className={NOTE}>ลูกค้าที่ไม่ได้เลือกผู้ส่งจะส่งผ่านตัวนี้{canManage && ' ถ้าจะเปลี่ยนค่าเริ่มต้น ให้เปิดที่ผู้ส่งตัวอื่น'}</p>
                    </div>
                  ) : (
                    <div className="flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                        <h3 className={H3}>ใช้เป็นค่าเริ่มต้น</h3>
                        {canManage && (
                          <p className={NOTE}>
                            {(() => {
                              const fallback = customers.filter((c) => c.smtpId === null).length;
                              return `ลูกค้าที่ไม่ได้เลือกผู้ส่ง${fallback ? ` (${fallback} ราย)` : ''} จะย้ายมาส่งผ่านตัวนี้แทน ${defaultSmtp(smtps).name}`;
                            })()}
                          </p>
                        )}
                      </div>
                      <Toggle checked={f.isDefault} label="ใช้เป็นค่าเริ่มต้น" onChange={(isDefault) => setFields({ isDefault })} disabled={!canManage} />
                    </div>
                  )}
                </div>
              </fieldset>
            </form>

            <div className="flex flex-col max-xl:border-t xl:min-h-0 xl:overflow-auto">
              {(stuck.length > 0 || (retried && retried.key === key)) && (
                <section className="flex flex-col gap-2 border-b p-4 max-md:px-3" aria-label="เมลที่ค้าง">
                  <div>
                    <h3 className={H3}>
                      เมลที่ค้าง <span className="font-mono text-muted-foreground">{stuck.length}</span>
                    </h3>
                    <p className={NOTE}>{stuck.length ? `ส่งผ่านผู้ส่งนี้ไม่สำเร็จเพราะ${SEND_CAUSE_LABEL['smtp-auth']} และยังไม่มีใครส่งใหม่` : 'ไม่มีเมลค้างที่ผู้ส่งนี้แล้ว'}</p>
                  </div>
                  {stuck.length > 0 && (
                    <ul className="flex flex-col">
                      {stuck.map((s) => (
                        <StuckRow key={s.id} attempt={s} customer={customerOf(s.customerId)} now={now} />
                      ))}
                    </ul>
                  )}
                  {retried && retried.key === key && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5" role="status">
                      <Pill tone={retried.ok ? 'green' : 'red'}>
                        {retried.ok ? `ส่งใหม่แล้ว ${retried.sent} เมล` : `ส่งใหม่ได้ ${retried.sent} จาก ${retried.total} เมล`}
                      </Pill>
                      <span className="font-mono text-xs text-muted-foreground">{fmtTime(retried.at)}</span>
                      <a className={LINK} href="#/deliveries">
                        ดูในประวัติการส่ง
                      </a>
                    </div>
                  )}
                </section>
              )}

              <section className="flex flex-col gap-3 border-b p-4 max-md:px-3" aria-label="ทดสอบ">
                <h3 className={H3}>ทดสอบ</h3>
                {canTest && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Button variant="outline" onClick={runTest}>
                      <PlugZap {...ICON_SM} className="text-muted-foreground" />
                      ทดสอบการเชื่อมต่อ
                    </Button>
                    <span className={NOTE}>{draft.secret ? `ใช้${secretName(f.kind)}ที่เพิ่งใส่ ซึ่งยังไม่บันทึก` : creating ? `ใส่${secretName(f.kind)}ก่อนทดสอบ` : `ใช้${secretName(f.kind)}ที่บันทึกไว้ ไม่ต้องใส่ใหม่`}</span>
                  </div>
                )}
                {test ? <Result ok={test.ok} text={test.text} at={test.at} note={test.unsaved ? 'ทดสอบกับค่าที่ยังไม่บันทึก' : problem && base.secretExpiresAt !== null && test.at < base.secretExpiresAt ? 'ผลนี้มาจากก่อน secret หมดอายุ · ทดสอบล่าสุด' : 'ทดสอบล่าสุด'} /> : <p className={NOTE}>ยังไม่เคยทดสอบ</p>}

                {canTest && (
                  <div className="mt-1 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Field label="ส่งเมลทดสอบถึง" hint={mailToError ? <span className="text-bad">{mailToError}</span> : 'ส่งจริงหนึ่งฉบับ เพื่อดูชื่อและอีเมลผู้ส่งที่ผู้รับเห็น'}>
                        <Input
                          id="sender-mail-to"
                          className="font-mono"
                          type="email"
                          value={mailTo}
                          aria-invalid={!!mailToError}
                          onChange={(e) => setMailTo(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') sendTestMail();
                          }}
                        />
                      </Field>
                    </div>
                    <Button variant="outline" className="mt-6" onClick={sendTestMail}>
                      <Send {...ICON_SM} className="text-muted-foreground" />
                      ส่งเมลทดสอบ
                    </Button>
                  </div>
                )}
                {mailResult && mailResult.key === key && <Result ok={mailResult.ok} text={mailResult.text} at={mailResult.at} note="เมลทดสอบ" />}
              </section>

              <section className="flex flex-col gap-2 p-4 max-md:px-3" aria-label="ใช้กับลูกค้า">
                <div>
                  <h3 className={H3}>
                    ใช้กับลูกค้า <span className="font-mono text-muted-foreground">{users.length}</span>
                  </h3>
                  {can('customers', 'edit') && <p className={NOTE}>เปลี่ยนผู้ส่งของลูกค้าแต่ละรายได้ที่หน้าลูกค้า</p>}
                </div>
                {users.length ? (
                  <ul className="flex flex-col">
                    {users.map((c) => (
                      <li key={c.id} className="flex items-baseline gap-2 border-b py-2 text-[13px] leading-5 last:border-b-0">
                        <a className={cn(LINK, 'min-w-0 flex-1')} href={`#/customers/${c.id}`}>
                          {c.name}
                        </a>
                        {c.smtpId === null && <span className={NOTE}>ใช้ค่าเริ่มต้น</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] leading-5 text-ink-2">{creating ? 'บันทึกแล้วจึงเลือกผู้ส่งนี้ให้ลูกค้าได้ที่หน้าลูกค้า' : 'ยังไม่มีลูกค้าใช้ผู้ส่งนี้'}</p>
                )}
              </section>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

function SenderCard({ cfg, active, users, stuck, now, onClick }: { cfg: SmtpConfig; active: boolean; users: number; stuck: number; now: number; onClick: (e: MouseEvent) => void }) {
  const health = healthOf(cfg, now);
  return (
    <Item
      asChild
      size="sm"
      variant="outline"
      className={cn('flex-none flex-col flex-nowrap items-stretch gap-1 rounded-lg bg-card p-3 [a]:hover:bg-surface-2 max-md:w-[248px]', active && 'picked border-picked bg-picked [a]:hover:bg-picked')}
    >
      <a href={`#/senders/${cfg.id}`} aria-current={active ? 'true' : undefined} onClick={onClick}>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate leading-5">{cfg.name}</span>
          {cfg.isDefault && <Pill tone="gray">ค่าเริ่มต้น</Pill>}
        </span>
        <span className={cn(NOTE, 'truncate')}>
          {SMTP_KIND_LABEL[cfg.kind]} · <span className="font-mono">{cfg.from}</span>
        </span>
        <span className="flex items-start gap-1.5 text-xs leading-[18px] text-foreground" title={health.title}>
          <span className={cn('mt-[5px] size-2 flex-none rounded-full', DOT[health.tone])} aria-hidden="true" />
          <span className="min-w-0 flex-1">{health.text}</span>
        </span>
        <span className={NOTE}>
          ลูกค้า <span className="font-mono">{users}</span>
          {stuck > 0 && (
            <>
              {' · '}
              <span className="text-bad">
                ค้าง <span className="font-mono">{stuck}</span> เมล
              </span>
            </>
          )}
        </span>
      </a>
    </Item>
  );
}

/* Write-only: when it was set, by whom and, for Microsoft 365, when it runs out. Never the value. */
function SecretRow({ cfg, now, label, onChange }: { cfg: SmtpConfig; now: number; label: string; onChange?: () => void }) {
  const exp = cfg.secretExpiresAt;
  const expired = exp !== null && exp < now;
  const soon = exp !== null && !expired && exp - now < SOON;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] leading-5 font-medium text-ink-2">{label}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 text-[13px] leading-5">
          <span className="block">
            ตั้งไว้เมื่อ <span className="font-mono">{fmtDateTime(cfg.secretSetAt)}</span> โดย {cfg.secretSetBy}
          </span>
          {exp !== null && (
            <span className={cn('block', expired ? 'text-bad' : soon ? 'text-warn' : 'text-muted-foreground')}>
              {expired ? 'หมดอายุแล้วเมื่อ' : 'หมดอายุ'} <span className="font-mono">{fmtDateTime(exp)}</span> ({expired ? `${fmtAge(now - exp)}ที่แล้ว` : `อีก ${fmtAge(exp - now)}`})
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
    </div>
  );
}

/* The sender line as the customer's mail program shows it. */
function SeenAs({ fields: f }: { fields: Fields }) {
  const name = f.fromName.trim();
  const from = f.from.trim() || '…';
  if (f.mode === 'behalf') {
    return (
      <>
        <span className="font-mono">{from}</span> ในนามของ {name} <span className="font-mono">&lt;{f.behalfOf.trim() || '…'}&gt;</span>
      </>
    );
  }
  return (
    <>
      {name} <span className="font-mono">&lt;{from}&gt;</span>
    </>
  );
}

function StuckRow({ attempt: s, customer, now }: { attempt: SendAttempt; customer: Customer; now: number }) {
  return (
    <li className="flex flex-col border-b py-2 text-[13px] leading-5 last:border-b-0">
      <span className="flex items-baseline gap-3">
        <a className={cn(LINK, 'font-mono')} href={`#/case/${s.incidentId}`}>
          {s.incidentId}
        </a>
        <span className="min-w-0 flex-1 truncate">{customer.name}</span>
        <span className="font-mono text-xs text-muted-foreground" title={fmtDateTime(s.at)}>
          {fmtAge(now - s.at)}
        </span>
      </span>
      <span className={cn(NOTE, 'truncate')}>{s.subject}</span>
    </li>
  );
}

function Result({ ok, text, at, note }: { ok: boolean; text: string; at: number; note: string }) {
  return (
    <div className="flex items-start gap-2 text-[13px] leading-5" role="status">
      <Pill tone={ok ? 'green' : 'red'}>{ok ? 'ผ่าน' : 'ไม่ผ่าน'}</Pill>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {text}
        <span className={cn(NOTE, 'block')}>
          {note} <span className="font-mono">{fmtDateTime(at)}</span>
        </span>
      </span>
    </div>
  );
}
