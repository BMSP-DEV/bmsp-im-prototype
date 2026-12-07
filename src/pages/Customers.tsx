import { useEffect, useState, type ReactNode } from 'react';
import { Inbox, Plus } from 'lucide-react';
import { fmtMinutes, navigate, SEVERITY_LABEL, SEVERITY_ORDER } from '../lib';
import { ENCRYPTION_RULES } from '../mock';
import { resolveTemplate } from '../templates';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { Field, ICON, Modal, Segmented, SevTag, Sheet, TenantStrip, Toggle, Words } from '../ui';
import type { Customer, Department, Severity, SlaTarget } from '../types';
import { cn } from '@/components/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { NativeSelect } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

/* A small block of text under a card or setting title. */
const NOTE = 'text-xs leading-[18px] text-muted-foreground';

export function CustomersPage({ customerId }: { customerId?: string }) {
  const { customers, incidents, setScope } = useStore();
  const customer = customers.find((c) => c.id === customerId) ?? customers[0];
  const openOf = (id: string) => incidents.filter((i) => i.customerId === id && i.status !== 'closed').length;

  return (
    <>
      <PageBar title="ลูกค้า" meta={<span className="font-mono text-sm text-muted-foreground">{customers.length}</span>} />
      <div className="split">
        {/* The list is its own column, parted from the settings by one line; each customer is a card, as in a mail list. */}
        <aside className="split-list border-r max-md:border-r-0 max-md:border-b" aria-label="รายชื่อลูกค้า">
          {/* A phone shows the codes only, in one row that swipes. */}
          <nav className="split-nav flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-4 max-md:flex-row max-md:overflow-x-auto max-md:p-3">
            {customers.map((c) => {
              const active = c.id === customer.id;
              return (
                <Item
                  key={c.id}
                  asChild
                  size="sm"
                  variant="outline"
                  className={cn('flex-none flex-nowrap gap-3 rounded-lg bg-card p-3 [a]:hover:bg-surface-2 max-md:p-1.5', active && 'picked border-picked bg-picked [a]:hover:bg-picked')}
                >
                  <a href={`#/customers/${c.id}`} aria-current={active ? 'true' : undefined}>
                    {/* Phones show the list as a strip of codes; the name is the hover title. */}
                    <span className="hidden font-mono text-xs leading-5 font-semibold max-md:inline" title={c.name}>
                      {c.code}
                    </span>
                    <ItemContent className="min-w-0 gap-0 max-md:hidden">
                      <ItemTitle className="block w-full truncate leading-5 font-normal">{c.name}</ItemTitle>
                      <ItemDescription className={NOTE}>Partner {c.partner}</ItemDescription>
                    </ItemContent>
                    <ItemActions className="font-mono text-xs text-muted-foreground max-md:hidden" title="เคสที่เปิดอยู่">
                      {openOf(c.id)}
                    </ItemActions>
                  </a>
                </Item>
              );
            })}
          </nav>
        </aside>

        <section className="split-detail">
          <header className="settings-head flex flex-none items-center gap-3 border-b p-4">
            <div className="flex min-w-0 flex-1 flex-col">
              <h2 className="text-[22px] leading-[30px] font-normal">
                <Words text={customer.name} />
              </h2>
              <span className={NOTE}>
                Partner {customer.partner} · เปิดอยู่ {openOf(customer.id)} เคส
              </span>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setScope([customer.id]);
                navigate('/work');
              }}
            >
              <Inbox {...ICON} className="text-muted-foreground" />
              ดูคิวของลูกค้านี้
            </Button>
          </header>

          {/* Who gets the case and the SLA in one column, how it is sent in the other; one line between them. */}
          <div className="settings">
            <div className="settings-main">
              <Departments key={`d-${customer.id}`} customer={customer} />
              <SlaTable key={`s-${customer.id}`} customer={customer} />
            </div>
            <DeliverySettings key={`m-${customer.id}`} customer={customer} />
          </div>
        </section>
      </div>
    </>
  );
}

/* Every customer setting saves as it changes, says so, and can be taken back from the toast. */
function useSaveCustomer(customer: Customer) {
  const { updateCustomer, toast } = useStore();
  return (message: string, patch: (c: Customer) => Customer) => {
    const before = customer;
    updateCustomer(customer.id, patch);
    toast(message, () => updateCustomer(customer.id, () => before));
  };
}

/* The head of a pane that runs a table edge to edge: title and note on the left, the action on the right, a line under it. */
function TableCardHeader({ title, note, action }: { title: string; note: string; action?: ReactNode }) {
  return (
    <CardHeader className="border-b pt-4 pb-3">
      <CardTitle aria-level={3}>{title}</CardTitle>
      <CardDescription className={NOTE}>{note}</CardDescription>
      {action && <CardAction>{action}</CardAction>}
    </CardHeader>
  );
}

function Departments({ customer }: { customer: Customer }) {
  const { updateCustomer, toast } = useStore();
  const save = useSaveCustomer(customer);
  const [adding, setAdding] = useState(false);
  const setAuto = (dept: Department, autoSend: boolean) =>
    save(autoSend ? `${dept.name} รับทุกเคสแล้ว` : `${dept.name} ไม่รับทุกเคสแล้ว`, (c) => ({ ...c, departments: c.departments.map((d) => (d.id === dept.id ? { ...d, autoSend } : d)) }));

  return (
    <Card variant="pane" role="region" aria-label="หน่วยงานและผู้รับ" className="set-units gap-0 border-b py-0">
      <TableCardHeader
        title="หน่วยงานและผู้รับ"
        note="หน่วยงานที่รับทุกเคสจะถูกเลือกไว้ให้ตอนส่ง และเลือกเพิ่มหรือลดได้ในแต่ละเคส"
        action={
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus size={14} strokeWidth={1.75} className="text-muted-foreground" />
            เพิ่มหน่วยงาน
          </Button>
        }
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>หน่วยงาน</TableHead>
            <TableHead>ประเภท</TableHead>
            <TableHead>ผู้รับเมล</TableHead>
            <TableHead>รับทุกเคส</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {customer.departments.map((d) => (
            <TableRow key={d.id}>
              <TableCell className="min-w-24 whitespace-normal">{d.name}</TableCell>
              <TableCell>
                <Badge variant="secondary" className="rounded-md px-1.5 py-0 font-mono leading-5 text-ink-2">
                  {d.type}
                </Badge>
              </TableCell>
              <TableCell className="py-2 whitespace-normal">
                {d.contacts.map((c) => (
                  <span className="block" key={c.email}>
                    {c.name} <Email value={c.email} />
                  </span>
                ))}
              </TableCell>
              <TableCell>
                <Toggle checked={d.autoSend} onChange={(v) => setAuto(d, v)} label={`${d.name} รับทุกเคส`} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {adding && (
        <AddDepartment
          onClose={() => setAdding(false)}
          onAdd={(dept) => {
            updateCustomer(customer.id, (c) => ({ ...c, departments: [...c.departments, dept] }));
            toast(`เพิ่ม ${dept.name} แล้ว`);
            setAdding(false);
          }}
        />
      )}
    </Card>
  );
}

/* An address may break before its @ when the column is tight, never in the middle of a name. */
function Email({ value }: { value: string }) {
  const at = value.indexOf('@');
  return (
    <span className="font-mono text-muted-foreground">
      {at > 0 ? (
        <>
          {value.slice(0, at)}
          <wbr />
          {value.slice(at)}
        </>
      ) : (
        value
      )}
    </span>
  );
}

function AddDepartment({ onClose, onAdd }: { onClose: () => void; onAdd: (d: Department) => void }) {
  const [name, setName] = useState('');
  const [type, setType] = useState<Department['type']>('Group');
  const [emails, setEmails] = useState('');
  const list = emails.split(/[\s,]+/).filter(Boolean);
  return (
    <Sheet
      title="เพิ่มหน่วยงาน"
      width={480}
      onClose={onClose}
      dirty={Boolean(name.trim() || emails.trim())}
      footer={
        <Button
          size="lg"
          disabled={!name.trim() || !list.length}
          onClick={() => onAdd({ id: `dept-${Date.now()}`, name: name.trim(), type, autoSend: false, contacts: list.map((email) => ({ name: email.split('@')[0], email })) })}
        >
          เพิ่มหน่วยงาน
        </Button>
      }
    >
      <FieldGroup>
        <Field label="ชื่อหน่วยงาน">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="ประเภท">
          <Segmented
            label="ประเภทหน่วยงาน"
            value={type}
            onChange={setType}
            options={[
              { id: 'Group', label: 'Group' },
              { id: 'Branch', label: 'Branch' },
            ]}
          />
        </Field>
        <Field label="อีเมลผู้รับ" hint="คั่นด้วยเครื่องหมายจุลภาค หรือขึ้นบรรทัดใหม่">
          <Textarea className="font-mono" rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} />
        </Field>
      </FieldGroup>
    </Sheet>
  );
}

/* Saved when the field is left or Enter is pressed, so a half-typed number never becomes the target. */
function MinutesInput({ value, label, onCommit }: { value: number; label: string; onCommit: (minutes: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const next = Math.round(Number(draft));
    if (!Number.isFinite(next) || next < 1) setDraft(String(value));
    else if (next !== value) onCommit(next);
  };
  return (
    <Input
      className="w-[104px] font-mono"
      type="number"
      min={1}
      aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(String(value));
      }}
    />
  );
}

function SlaTable({ customer }: { customer: Customer }) {
  const save = useSaveCustomer(customer);
  const set = (severity: Severity, key: keyof SlaTarget, value: number) =>
    save(`${key.toUpperCase()} ระดับ${SEVERITY_LABEL[severity]} เป็น ${fmtMinutes(value)} แล้ว`, (c) => ({ ...c, sla: { ...c.sla, [severity]: { ...c.sla[severity], [key]: value } } }));

  return (
    <Card variant="pane" role="region" aria-label="SLA" className="set-sla gap-0 py-0">
      <TableCardHeader title="SLA" note="MTTD นับจาก Detect ถึงส่งเมล และ MTTR นับจากส่งเมลถึงปิดเคส โดยไม่นับช่วงรอลูกค้าตอบ" />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ระดับ</TableHead>
            <TableHead>MTTD (นาที)</TableHead>
            <TableHead />
            <TableHead>MTTR (นาที)</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {SEVERITY_ORDER.map((severity) => {
            const target = customer.sla[severity];
            return (
              <TableRow key={severity}>
                <TableCell>
                  <SevTag severity={severity} />
                </TableCell>
                <TableCell>
                  <MinutesInput label={`MTTD ระดับ${SEVERITY_LABEL[severity]} (นาที)`} value={target.mttd} onCommit={(v) => set(severity, 'mttd', v)} />
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtMinutes(target.mttd)}</TableCell>
                <TableCell>
                  <MinutesInput label={`MTTR ระดับ${SEVERITY_LABEL[severity]} (นาที)`} value={target.mttr} onCommit={(v) => set(severity, 'mttr', v)} />
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtMinutes(target.mttr)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

/* One setting: its name and what it does on the left, the control on the right. */
function SettingRow({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <Item size="sm" className="flex-nowrap gap-4 p-0">
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle role="heading" aria-level={4}>
          {title}
        </ItemTitle>
        <ItemDescription className={cn(NOTE, 'line-clamp-none text-pretty')}>{note}</ItemDescription>
      </ItemContent>
      <ItemActions>{children}</ItemActions>
    </Item>
  );
}

/* A plain list inside a card: no header row, the content runs to the card edges, text wraps.
   The template and why it was picked share one cell, so a narrow column still reads in two lines. */
const PLAIN_CELL = 'h-auto px-0 py-2 align-top whitespace-normal first:pl-0 first:pr-4 first:whitespace-nowrap last:pr-0';

function EffectiveRow({ label, name, reason }: { label: string; name: string; reason: string }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className={PLAIN_CELL}>{label}</TableCell>
      <TableCell className={PLAIN_CELL}>
        <span className="block font-medium">{name}</span>
        <span className={NOTE}>{reason}</span>
      </TableCell>
    </TableRow>
  );
}

/* Requirement 3: everything about sending a case lives in this one block. */
function DeliverySettings({ customer }: { customer: Customer }) {
  const save = useSaveCustomer(customer);
  const [confirmOff, setConfirmOff] = useState(false);
  const setEncryption = (enabled: boolean) => save(enabled ? 'เปิดการเข้ารหัส PDF แล้ว' : 'ปิดการเข้ารหัส PDF แล้ว', (c) => ({ ...c, encryption: { ...c.encryption, enabled } }));
  const { templates, rules, customers } = useStore();
  const mailTpl = resolveTemplate('email', customer, null, templates, rules, customers);

  return (
    <Card variant="pane" role="region" aria-label="การส่งเคส" className="set-delivery">
      <CardHeader>
        <CardTitle aria-level={3}>การส่งเคส</CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <SettingRow title="เข้ารหัสไฟล์ PDF" note={customer.encryption.enabled ? 'ส่งเคสเป็น PDF เข้ารหัสตามกติกาด้านล่าง' : 'PDF ของลูกค้านี้จะถูกส่งโดยไม่เข้ารหัส'}>
            <Toggle checked={customer.encryption.enabled} label="เข้ารหัสไฟล์ PDF" onChange={(enabled) => (enabled ? setEncryption(true) : setConfirmOff(true))} />
          </SettingRow>
          {customer.encryption.enabled && (
            <div className="form-2">
              <Field label="รูปแบบรหัสผ่าน">
                <NativeSelect
                  wrapperClassName="w-full"
                  value={customer.encryption.rule}
                  onChange={(e) => {
                    const rule = e.target.value;
                    save(`รูปแบบรหัสผ่านเป็น ${ENCRYPTION_RULES.find((r) => r.id === rule)?.label} แล้ว`, (c) => ({ ...c, encryption: { ...c.encryption, rule } }));
                  }}
                >
                  {ENCRYPTION_RULES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="วิธีเข้ารหัส">
                <Input value="AES-256" readOnly />
              </Field>
            </div>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <SettingRow title="Template ที่ลูกค้านี้ได้" note="ตั้งที่หน้า Template ที่เดียว ระบบเลือกให้ตามกติกาตอนส่งเคส">
            <Button variant="outline" size="sm" asChild>
              <a href="#/templates">จัดการ Template</a>
            </Button>
          </SettingRow>
          <Table>
            <TableBody>
              <EffectiveRow label="เมล" name={mailTpl.template.name} reason={mailTpl.reason} />
              {customer.logSources.map((source) => {
                const r = resolveTemplate('report', customer, source, templates, rules, customers);
                return <EffectiveRow key={source} label={`รายงาน · ${source}`} name={r.template.name} reason={r.reason} />;
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      {confirmOff && (
        <Modal
          title="ปิดการเข้ารหัส PDF"
          subtitle="เคสถัดไปของลูกค้ารายนี้จะส่งเป็น PDF ที่เปิดได้โดยไม่ต้องใช้รหัสผ่าน"
          onClose={() => setConfirmOff(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmOff(false)}>
                ยกเลิก
              </Button>
              <Button
                variant="outline"
                className="border-bad text-bad hover:text-bad dark:border-bad"
                onClick={() => {
                  setEncryption(false);
                  setConfirmOff(false);
                }}
              >
                ปิดการเข้ารหัส
              </Button>
            </>
          }
        >
          <TenantStrip customer={customer} />
          <p className="text-ink-2">ไฟล์ที่ส่งไปแล้วยังเข้ารหัสอยู่เหมือนเดิม เปิดกลับได้ทุกเมื่อ</p>
        </Modal>
      )}
    </Card>
  );
}
