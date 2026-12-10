import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Inbox, Pencil, Plus, Trash2 } from 'lucide-react';
import { fmtMinutes, navigate, SEVERITY_LABEL, SEVERITY_ORDER } from '../lib';
import { ENCRYPTION_RULES } from '../mock';
import { defaultSmtp, LINE_LABEL, LINES, needsAction, SMTP_KIND_LABEL, smtpOf, smtpProblem } from '../sends';
import { resolveTemplate } from '../templates';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { Field, ICON, Modal, Segmented, SevTag, Sheet, TenantStrip, Toggle, Words } from '../ui';
import type { Customer, Department, RecipientLine, Severity, SlaTarget } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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


/* Some group on the ถึง line has to get every case, or a mail the system prepares can leave with nobody on ถึง. */
const coversTo = (departments: Department[]) => departments.some((d) => d.line === 'to' && d.autoSend && d.contacts.length > 0);

function Departments({ customer }: { customer: Customer }) {
  const { incidents, can } = useStore();
  const canEdit = can('customers', 'edit');
  const save = useSaveCustomer(customer);
  /* 'new' opens an empty editor; a department opens it filled in. */
  const [editing, setEditing] = useState<Department | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const patchDept = (id: string, patch: Partial<Department>) => (c: Customer) => ({ ...c, departments: c.departments.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  const setAuto = (dept: Department, autoSend: boolean) => save(autoSend ? `${dept.name} รับทุกเคสแล้ว` : `${dept.name} ไม่รับทุกเคสแล้ว`, patchDept(dept.id, { autoSend }));
  const setLine = (dept: Department, line: RecipientLine) => save(`${dept.name} อยู่บรรทัด${LINE_LABEL[line]}แล้ว`, patchDept(dept.id, { line }));

  return (
    <Card variant="pane" role="region" aria-label="หน่วยงานและผู้รับ" className="set-units gap-0 border-b py-0">
      <TableCardHeader
        title="หน่วยงานและผู้รับ"
        note="หน่วยงานที่รับทุกเคสถูกเลือกไว้ให้ตอนส่ง และเลือกเพิ่มหรือลดได้ในแต่ละเคส แต่ละหน่วยงานอยู่บรรทัดถึง สำเนา หรือสำเนาลับของเมล"
        action={
          canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
              <Plus size={14} strokeWidth={1.75} className="text-muted-foreground" />
              เพิ่มหน่วยงาน
            </Button>
          )
        }
      />
      {!coversTo(customer.departments) && (
        <Alert variant="warning" className="mx-4 mt-3 w-auto">
          <AlertTriangle />
          <AlertTitle>ไม่มีหน่วยงานในบรรทัดถึงที่รับทุกเคส</AlertTitle>
          <AlertDescription>เคสใหม่ที่ไม่ได้มาจากหน่วยงานในบรรทัดถึงจะไม่มีผู้รับในบรรทัดถึง และส่งไม่สำเร็จ{canEdit && ' ให้หน่วยงานหนึ่งอยู่บรรทัดถึงและรับทุกเคส'}</AlertDescription>
        </Alert>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>หน่วยงาน</TableHead>
            <TableHead>บรรทัด</TableHead>
            <TableHead>ผู้รับเมล</TableHead>
            <TableHead>รับทุกเคส</TableHead>
            {canEdit && (
              <TableHead>
                <span className="sr-only">แก้ไข</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {customer.departments.map((d) => (
            <TableRow key={d.id}>
              <TableCell className="min-w-24 py-2 whitespace-normal">
                <span className="block">{d.name}</span>
                <span className={NOTE}>{d.type}</span>
              </TableCell>
              <TableCell>
                {canEdit ? (
                  <NativeSelect size="sm" wrapperClassName="w-[100px]" aria-label={`${d.name} อยู่บรรทัด`} value={d.line} onChange={(e) => setLine(d, e.target.value as RecipientLine)}>
                    {LINES.map((line) => (
                      <option key={line} value={line}>
                        {LINE_LABEL[line]}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  LINE_LABEL[d.line]
                )}
              </TableCell>
              <TableCell className="py-2 whitespace-normal">
                {/* The address is what the mail goes to; the person's name is on hover. */}
                {d.contacts.map((c) => (
                  <span className="block" key={c.email} title={c.name}>
                    <Email value={c.email} />
                  </span>
                ))}
              </TableCell>
              <TableCell>
                <Toggle checked={d.autoSend} onChange={(v) => setAuto(d, v)} label={`${d.name} รับทุกเคส`} disabled={!canEdit} />
              </TableCell>
              {canEdit && (
                <TableCell className="w-0 pl-0">
                  <Button variant="ghost" size="icon-sm" aria-label={`แก้ไข ${d.name}`} title="แก้ไข" onClick={() => setEditing(d)}>
                    <Pencil {...ICON} className="text-muted-foreground" />
                  </Button>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {editing && (
        <GroupEditor
          customer={customer}
          dept={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(dept) => {
            const isNew = editing === 'new';
            save(isNew ? `เพิ่ม ${dept.name} แล้ว` : `บันทึก ${dept.name} แล้ว`, (c) => ({
              ...c,
              departments: isNew ? [...c.departments, dept] : c.departments.map((x) => (x.id === dept.id ? dept : x)),
            }));
            setEditing(null);
          }}
          onDelete={(dept) => {
            setEditing(null);
            setDeleting(dept);
          }}
        />
      )}
      {deleting && (
        <DeleteGroup
          customer={customer}
          dept={deleting}
          openCases={incidents.filter((i) => i.departmentId === deleting.id && i.status !== 'closed').length}
          onClose={() => setDeleting(null)}
          onDelete={() => {
            save(`ลบ ${deleting.name} แล้ว`, (c) => ({ ...c, departments: c.departments.filter((d) => d.id !== deleting.id) }));
            setDeleting(null);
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

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/* Addresses as pasted from a mail client or a spreadsheet: one per line, or split by , ; or spaces.
   Repeats are dropped, case ignored; anything that is not an address is kept aside to show. */
function parseAddresses(text: string) {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let dupes = 0;
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const key = token.toLowerCase();
    if (seen.has(key)) dupes += 1;
    else {
      seen.add(key);
      (EMAIL.test(token) ? valid : invalid).push(token);
    }
  }
  return { valid, invalid, dupes };
}

/* Adds a group, or edits one: its name, type, mail line and addresses. Saving goes through the page's
   save-with-undo, so nothing here asks twice. */
function GroupEditor({ customer, dept, onClose, onSave, onDelete }: { customer: Customer; dept: Department | null; onClose: () => void; onSave: (d: Department) => void; onDelete: (d: Department) => void }) {
  const initial = { name: dept?.name ?? '', type: dept?.type ?? ('Group' as Department['type']), line: dept?.line ?? ('to' as RecipientLine), emails: dept?.contacts.map((c) => c.email).join('\n') ?? '' };
  const [name, setName] = useState(initial.name);
  const [type, setType] = useState(initial.type);
  const [line, setLine] = useState(initial.line);
  const [emails, setEmails] = useState(initial.emails);
  const parsed = parseAddresses(emails);
  const taken = customer.departments.some((d) => d.id !== dept?.id && d.name.trim().toLowerCase() === name.trim().toLowerCase());
  const dirty = name !== initial.name || type !== initial.type || line !== initial.line || emails !== initial.emails;
  const ready = Boolean(name.trim()) && !taken && parsed.valid.length > 0 && parsed.invalid.length === 0;
  /* A known address keeps the name it was saved with; a new one is named after its mailbox until someone edits it. */
  const nameOf = (email: string) => dept?.contacts.find((c) => c.email.toLowerCase() === email.toLowerCase())?.name ?? email.split('@')[0];

  const submit = () =>
    onSave({
      id: dept?.id ?? `dept-${Date.now()}`,
      name: name.trim(),
      type,
      line,
      autoSend: dept?.autoSend ?? false,
      contacts: parsed.valid.map((email) => ({ name: nameOf(email), email })),
    });

  return (
    <Sheet
      title={dept ? `แก้ไข ${dept.name}` : 'เพิ่มหน่วยงาน'}
      width={520}
      onClose={onClose}
      dirty={dirty}
      footer={
        <>
          <Button size="lg" disabled={!ready || (dept !== null && !dirty)} onClick={submit}>
            {dept ? 'บันทึก' : 'เพิ่มหน่วยงาน'}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            ยกเลิก
          </Button>
          {dept && (
            <Button variant="outline" size="lg" className="ml-auto border-bad text-bad hover:text-bad dark:border-bad" onClick={() => onDelete(dept)}>
              <Trash2 {...ICON} />
              ลบหน่วยงาน
            </Button>
          )}
        </>
      }
    >
      <TenantStrip customer={customer} />
      <FieldGroup>
        <Field label="ชื่อหน่วยงาน" hint={taken ? <span className="text-bad">มีหน่วยงานชื่อนี้แล้ว</span> : undefined}>
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={taken || undefined} autoFocus={!dept} />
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
        <Field label="อยู่บรรทัด" hint="ถึง คือผู้รับหลัก ทุกเมลต้องมีผู้รับในบรรทัดนี้ ผู้รับในสำเนาลับไม่เห็นกันและกัน">
          <Segmented label="บรรทัดของเมล" value={line} onChange={setLine} options={LINES.map((id) => ({ id, label: LINE_LABEL[id] }))} />
        </Field>
        <Field
          label="อีเมลผู้รับ"
          hint={
            <span className="flex flex-col gap-0.5">
              <span>หนึ่งที่อยู่ต่อบรรทัด หรือคั่นด้วย , ; หรือเว้นวรรค</span>
              {(parsed.valid.length > 0 || parsed.dupes > 0) && (
                <span className="text-ink-2">
                  ผู้รับ {parsed.valid.length} ที่อยู่{parsed.dupes > 0 && ` · ตัดที่ซ้ำออก ${parsed.dupes} รายการ`}
                </span>
              )}
              {parsed.invalid.length > 0 && (
                <span className="text-bad" role="alert">
                  ที่อยู่ไม่ถูกต้อง {parsed.invalid.length} รายการ แก้หรือลบก่อนบันทึก: <span className="font-mono [overflow-wrap:anywhere]">{parsed.invalid.join(', ')}</span>
                </span>
              )}
            </span>
          }
        >
          <Textarea className="font-mono" rows={6} value={emails} onChange={(e) => setEmails(e.target.value)} aria-invalid={parsed.invalid.length > 0 || undefined} />
        </Field>
      </FieldGroup>
    </Sheet>
  );
}

/* Removing a group changes where future cases go, so it says exactly that before it happens. */
function DeleteGroup({ customer, dept, openCases, onClose, onDelete }: { customer: Customer; dept: Department; openCases: number; onClose: () => void; onDelete: () => void }) {
  const leavesNoTo = coversTo(customer.departments) && !coversTo(customer.departments.filter((d) => d.id !== dept.id));
  return (
    <Modal
      title={`ลบ ${dept.name}`}
      subtitle={`เคสถัดไปของ ${customer.name} จะไม่ส่งถึงหน่วยงานนี้อีก`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad" onClick={onDelete}>
            ลบหน่วยงาน
          </Button>
        </>
      }
    >
      <TenantStrip customer={customer} department={dept.name} />
      <ul className="flex list-disc flex-col gap-1 pl-5 text-ink-2">
        <li>
          {dept.contacts.length} ที่อยู่ในหน่วยงานนี้จะไม่ได้รับเมลของเคสใหม่ ทั้งที่ระบบเตรียมและที่ส่งเอง
        </li>
        {openCases > 0 && <li>เคสที่เปิดอยู่ {openCases} เคสมาจากหน่วยงานนี้ จะส่งถึงหน่วยงานที่เหลือแทน</li>}
        <li>เมลที่ส่งไปแล้วยังมีบันทึกครบในประวัติการส่ง</li>
      </ul>
      {leavesNoTo && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertDescription>หลังลบจะไม่มีหน่วยงานในบรรทัดถึงที่รับทุกเคส เมลที่ระบบเตรียมอาจส่งไม่สำเร็จ</AlertDescription>
        </Alert>
      )}
    </Modal>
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
  const canEdit = useStore().can('customers', 'edit');
  const minutes = (key: keyof SlaTarget, severity: Severity) =>
    canEdit ? (
      <MinutesInput label={`${key.toUpperCase()} ระดับ${SEVERITY_LABEL[severity]} (นาที)`} value={customer.sla[severity][key]} onCommit={(v) => set(severity, key, v)} />
    ) : (
      <span className="font-mono">{customer.sla[severity][key]}</span>
    );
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
                  {minutes('mttd', severity)}
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtMinutes(target.mttd)}</TableCell>
                <TableCell>
                  {minutes('mttr', severity)}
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
  const { templates, rules, customers, smtps, sends, can } = useStore();
  const canEdit = can('customers', 'edit');
  const mailTpl = resolveTemplate('email', customer, null, templates, rules, customers);
  const fallback = defaultSmtp(smtps);
  const sender = smtpOf(customer, smtps);
  const problem = smtpProblem(sender);
  const held = sends.filter((s) => s.customerId === customer.id && s.state === 'held' && needsAction(s)).length;
  const setSender = (value: string) => {
    const smtpId = value === 'default' ? null : value;
    const picked = smtps.find((x) => x.id === smtpId) ?? fallback;
    save(`เมลของลูกค้านี้ออกผ่าน ${picked.name}${smtpId ? '' : ' (ค่าเริ่มต้น)'} แล้ว`, (c) => ({ ...c, smtpId }));
  };
  const setReview = (reviewBeforeSend: boolean) =>
    save(reviewBeforeSend ? 'เมลที่ระบบเตรียมต้องตรวจก่อนส่งแล้ว' : 'เมลที่ระบบเตรียมส่งทันทีแล้ว', (c) => ({ ...c, reviewBeforeSend }));

  return (
    <Card variant="pane" role="region" aria-label="การส่งเคส" className="set-delivery">
      <CardHeader>
        <CardTitle aria-level={3}>การส่งเคส</CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {/* Who the mail comes from, and whether a person checks it first: the two things that decide if it leaves at all. */}
        <div className="flex flex-col gap-2">
          <SettingRow title="ผู้ส่งเมล" note="เมลของลูกค้านี้ ทั้งที่ระบบเตรียมและที่ส่งเองจากเคส ออกผ่านผู้ส่งนี้">
            {canEdit ? (
              <NativeSelect wrapperClassName="w-[220px] max-md:w-[168px]" aria-label="ผู้ส่งเมล" value={customer.smtpId ?? 'default'} onChange={(e) => setSender(e.target.value)}>
                <option value="default">{fallback.name} · ค่าเริ่มต้น</option>
                {smtps
                  .filter((x) => !x.isDefault)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </NativeSelect>
            ) : (
              <span className="text-[13px] leading-5">{customer.smtpId ? sender.name : `${fallback.name} · ค่าเริ่มต้น`}</span>
            )}
          </SettingRow>
          <div className="flex flex-col gap-0.5 text-[13px] leading-5">
            <span>
              {sender.fromName} <span className={NOTE}>· {SMTP_KIND_LABEL[sender.kind]} · {sender.mode === 'behalf' ? 'ส่งในนามลูกค้า' : 'ส่งตรง'}</span>
            </span>
            <span className="text-muted-foreground [overflow-wrap:anywhere]">
              {sender.mode === 'behalf' ? (
                <>
                  {/* The mailbox sends; the customer's own address is the one it speaks for. */}
                  <span className="font-mono">{sender.from}</span> ในนามของ <span className="font-mono">{sender.behalfOf}</span>
                </>
              ) : (
                <span className="font-mono">{sender.from}</span>
              )}
            </span>
            {problem ? (
              <span className="text-bad">
                ใช้ไม่ได้ตอนนี้ เมลจะส่งไม่สำเร็จ: {problem}{' '}
                <Button variant="link" size="inline" asChild>
                  <a href={`#/senders/${sender.id}`}>{can('senders', 'manage') ? 'แก้ที่หน้าผู้ส่งเมล' : 'ดูที่หน้าผู้ส่งเมล'}</a>
                </Button>
              </span>
            ) : (
              <Button variant="link" size="inline" className="self-start" asChild>
                <a href={`#/senders/${sender.id}`}>ดูผู้ส่งเมล</a>
              </Button>
            )}
          </div>
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <SettingRow
            title="ตรวจก่อนส่ง"
            note={
              customer.reviewBeforeSend
                ? 'เมลที่ Auto Incident Policy เตรียมไว้รอนักวิเคราะห์ตรวจก่อนออก ระหว่างรอ MTTD ยังนับต่อ'
                : 'เมลที่ Auto Incident Policy เตรียมไว้ออกทันทีโดยไม่มีใครตรวจ MTTD จึงหยุดเร็วที่สุด'
            }
          >
            <Toggle checked={customer.reviewBeforeSend} label="ตรวจก่อนส่ง" onChange={setReview} disabled={!canEdit} />
          </SettingRow>
          {held > 0 && (
            <p className={NOTE}>
              ตอนนี้มีเมลของลูกค้านี้รอตรวจ {held} เมล{' '}
              <Button variant="link" size="inline" asChild>
                <a href="#/deliveries">ดูในประวัติการส่ง</a>
              </Button>
            </p>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <SettingRow title="เข้ารหัสไฟล์ PDF" note={customer.encryption.enabled ? 'ส่งเคสเป็น PDF เข้ารหัสตามกติกาด้านล่าง' : 'PDF ของลูกค้านี้จะถูกส่งโดยไม่เข้ารหัส'}>
            <Toggle checked={customer.encryption.enabled} label="เข้ารหัสไฟล์ PDF" onChange={(enabled) => (enabled ? setEncryption(true) : setConfirmOff(true))} disabled={!canEdit} />
          </SettingRow>
          {customer.encryption.enabled && (
            <div className="form-2">
              <Field label="รูปแบบรหัสผ่าน">
                {canEdit ? (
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
                ) : (
                  <Input value={ENCRYPTION_RULES.find((r) => r.id === customer.encryption.rule)?.label ?? customer.encryption.rule} readOnly />
                )}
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
              <a href="#/templates">{can('templates', 'edit') ? 'จัดการ Template' : 'ดู Template'}</a>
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
