import { useEffect, useState } from 'react';
import { AlertTriangle, Inbox, Pencil, Plus, Trash2 } from 'lucide-react';
import { fmtMinutes, navigate, plural, SEVERITY_LABEL, SEVERITY_ORDER, useRoute } from '../lib';
import { ENCRYPTION_RULES } from '../mock';
import { defaultSmtp, LINE_LABEL, LINES, needsAction, SMTP_KIND_LABEL, smtpOf, smtpProblem } from '../sends';
import { siteRules } from '../policies';
import { resolveTemplate } from '../templates';
import { templateOf } from './policy/shared';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { Field, ICON, Modal, Segmented, SevTag, Sheet, Tabs, TenantStrip, Toggle, Words } from '../ui';
import { NOTE, SettingRow, TableCardHeader, useSaveCustomer } from './customers/parts';
import { IncidentSettings } from './customers/Numbering';
import { ConnectionSettings } from './customers/Connections';
import type { Customer, Department, RecipientLine, Severity, SlaTarget } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { NativeSelect } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

/* The customer's settings come in three groups; the group is part of the address, so a link can open it. */
type SettingsTab = 'delivery' | 'incidents' | 'connections';

export function CustomersPage({ customerId }: { customerId?: string }) {
  const { customers, incidents, setScope, can, connections } = useStore();
  const customer = customers.find((c) => c.id === customerId) ?? customers[0];
  const route = useRoute();
  const seesConnections = can('devices', 'view');
  const asked = route[0] === 'customers' ? route[2] : undefined;
  const tab: SettingsTab = asked === 'incidents' || (asked === 'connections' && seesConnections) ? asked : 'delivery';
  const tabs: { id: SettingsTab; label: string; count?: number }[] = [
    { id: 'delivery', label: 'Delivery' },
    { id: 'incidents', label: 'Incident numbers' },
    ...(seesConnections ? [{ id: 'connections' as const, label: 'Connections', count: connections.filter((x) => x.customerId === customer.id).length }] : []),
  ];
  const hrefOf = (id: string, t: SettingsTab = tab) => `#/customers/${id}${t === 'delivery' ? '' : `/${t}`}`;
  const openOf = (id: string) => incidents.filter((i) => i.customerId === id && i.status !== 'closed').length;

  return (
    <>
      <PageBar title="Customers" meta={<span className="font-mono text-sm text-muted-foreground">{customers.length}</span>} />
      <div className="split">
        {/* The list is its own column, parted from the settings by one line; each customer is a card, as in a mail list. */}
        <aside className="split-list border-r max-md:border-r-0 max-md:border-b" aria-label="Customer list">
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
                  <a href={hrefOf(c.id)} aria-current={active ? 'true' : undefined}>
                    {/* Phones show the list as a strip of codes; the name is the hover title. */}
                    <span className="hidden font-mono text-xs leading-5 font-semibold max-md:inline" title={c.name}>
                      {c.code}
                    </span>
                    <ItemContent className="min-w-0 gap-0 max-md:hidden">
                      <ItemTitle className="block w-full truncate leading-5 font-normal">{c.name}</ItemTitle>
                      <ItemDescription className={NOTE}>Partner {c.partner}</ItemDescription>
                    </ItemContent>
                    <ItemActions className="font-mono text-xs text-muted-foreground max-md:hidden" title="Open incidents">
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
                Partner {customer.partner} · {plural(openOf(customer.id), 'open incident')}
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
              View this customer's queue
            </Button>
          </header>

          <Tabs panelId="customer-settings" listClassName="flex-none overflow-x-auto px-4 [scrollbar-width:none]" tabs={tabs} value={tab} onChange={(t) => window.location.replace(hrefOf(customer.id, t))} />
          <div id="customer-settings" role="tabpanel" aria-labelledby={`customer-settings-tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
            {tab === 'delivery' && (
              /* Who gets the case and the SLA in one column, how it is sent in the other; one line between them. */
              <div className="settings">
                <div className="settings-main">
                  <Departments key={`d-${customer.id}`} customer={customer} />
                  <SlaTable key={`s-${customer.id}`} customer={customer} />
                </div>
                <DeliverySettings key={`m-${customer.id}`} customer={customer} />
              </div>
            )}
            {tab === 'incidents' && <IncidentSettings key={`n-${customer.id}`} customer={customer} />}
            {tab === 'connections' && <ConnectionSettings key={`c-${customer.id}`} customer={customer} />}
          </div>
        </section>
      </div>
    </>
  );
}



/* Some group on the To line has to get every case, or a mail the system prepares can leave with nobody on To. */
const coversTo = (departments: Department[]) => departments.some((d) => d.line === 'to' && d.autoSend && d.contacts.length > 0);

function Departments({ customer }: { customer: Customer }) {
  const { incidents, can } = useStore();
  const canEdit = can('customers', 'edit');
  const save = useSaveCustomer(customer);
  /* 'new' opens an empty editor; a department opens it filled in. */
  const [editing, setEditing] = useState<Department | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const patchDept = (id: string, patch: Partial<Department>) => (c: Customer) => ({ ...c, departments: c.departments.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  const setAuto = (dept: Department, autoSend: boolean) => save(autoSend ? `${dept.name} now gets every incident` : `${dept.name} no longer gets every incident`, patchDept(dept.id, { autoSend }));
  const setLine = (dept: Department, line: RecipientLine) => save(`Moved ${dept.name} to ${LINE_LABEL[line]}`, patchDept(dept.id, { line }));

  return (
    <Card variant="pane" role="region" aria-label="Departments and recipients" className="set-units gap-0 border-b py-0">
      <TableCardHeader
        title="Departments and recipients"
        note="Departments that get every incident are preselected when sending, and you can add or remove them per incident. Each department sits on the To, CC or BCC line of the email."
        action={
          canEdit && (
            <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
              <Plus size={14} strokeWidth={1.75} className="text-muted-foreground" />
              Add department
            </Button>
          )
        }
      />
      {!coversTo(customer.departments) && (
        <Alert variant="warning" className="mx-4 mt-3 w-auto">
          <AlertTriangle />
          <AlertTitle>No department on the To line gets every incident</AlertTitle>
          <AlertDescription>New incidents that do not come from a To-line department will have nobody on To and fail to send.{canEdit && ' Put one department on To and turn on Every incident.'}</AlertDescription>
        </Alert>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Department</TableHead>
            <TableHead>Line</TableHead>
            <TableHead>Recipients</TableHead>
            <TableHead>Every incident</TableHead>
            {canEdit && (
              <TableHead>
                <span className="sr-only">Edit</span>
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
                  <NativeSelect size="sm" wrapperClassName="w-[100px]" aria-label={`${d.name} line`} value={d.line} onChange={(e) => setLine(d, e.target.value as RecipientLine)}>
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
                <Toggle checked={d.autoSend} onChange={(v) => setAuto(d, v)} label={`${d.name} gets every incident`} disabled={!canEdit} />
              </TableCell>
              {canEdit && (
                <TableCell className="w-0 pl-0">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${d.name}`} title="Edit" onClick={() => setEditing(d)}>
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
            save(isNew ? `Added ${dept.name}` : `Saved ${dept.name}`, (c) => ({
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
            save(`Deleted ${deleting.name}`, (c) => ({ ...c, departments: c.departments.filter((d) => d.id !== deleting.id) }));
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
      title={dept ? `Edit ${dept.name}` : 'Add department'}
      width={520}
      onClose={onClose}
      dirty={dirty}
      footer={
        <>
          <Button size="lg" disabled={!ready || (dept !== null && !dirty)} onClick={submit}>
            {dept ? 'Save' : 'Add department'}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          {dept && (
            <Button variant="outline" size="lg" className="ml-auto border-bad text-bad hover:text-bad dark:border-bad" onClick={() => onDelete(dept)}>
              <Trash2 {...ICON} />
              Delete department
            </Button>
          )}
        </>
      }
    >
      <TenantStrip customer={customer} />
      <FieldGroup>
        <Field label="Department name" hint={taken ? <span className="text-bad">A department with this name already exists.</span> : undefined}>
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={taken || undefined} autoFocus={!dept} />
        </Field>
        <Field label="Type">
          <Segmented
            label="Department type"
            value={type}
            onChange={setType}
            options={[
              { id: 'Group', label: 'Group' },
              { id: 'Branch', label: 'Branch' },
            ]}
          />
        </Field>
        <Field label="Line" hint="To is the main recipient, and every email needs someone on it. BCC recipients do not see each other.">
          <Segmented label="Email line" value={line} onChange={setLine} options={LINES.map((id) => ({ id, label: LINE_LABEL[id] }))} />
        </Field>
        <Field
          label="Recipient emails"
          hint={
            <span className="flex flex-col gap-0.5">
              <span>One address per line, or separated by commas, semicolons or spaces.</span>
              {(parsed.valid.length > 0 || parsed.dupes > 0) && (
                <span className="text-ink-2">
                  {plural(parsed.valid.length, 'recipient')}{parsed.dupes > 0 && ` · removed ${plural(parsed.dupes, 'duplicate')}`}
                </span>
              )}
              {parsed.invalid.length > 0 && (
                <span className="text-bad" role="alert">
                  {plural(parsed.invalid.length, 'invalid address', 'invalid addresses')}. Fix or remove before saving: <span className="font-mono [overflow-wrap:anywhere]">{parsed.invalid.join(', ')}</span>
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
      title={`Delete ${dept.name}`}
      subtitle={`Future incidents for ${customer.name} will no longer go to this department.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad" onClick={onDelete}>
            Delete department
          </Button>
        </>
      }
    >
      <TenantStrip customer={customer} department={dept.name} />
      <ul className="flex list-disc flex-col gap-1 pl-5 text-ink-2">
        <li>
          {plural(dept.contacts.length, 'address', 'addresses')} in this department will stop getting emails for new incidents, both system-prepared and sent manually.
        </li>
        {openCases > 0 && <li>{plural(openCases, 'open incident')} came from this department and will go to the remaining departments instead.</li>}
        <li>Emails already sent stay fully logged in the Outbox.</li>
      </ul>
      {leavesNoTo && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertDescription>After this, no department on the To line gets every incident. System-prepared emails may fail to send.</AlertDescription>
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
      <MinutesInput label={`${key.toUpperCase()} ${SEVERITY_LABEL[severity]} (min)`} value={customer.sla[severity][key]} onCommit={(v) => set(severity, key, v)} />
    ) : (
      <span className="font-mono">{customer.sla[severity][key]}</span>
    );
  const set = (severity: Severity, key: keyof SlaTarget, value: number) =>
    save(`${key.toUpperCase()} for ${SEVERITY_LABEL[severity]} set to ${fmtMinutes(value)}`, (c) => ({ ...c, sla: { ...c.sla, [severity]: { ...c.sla[severity], [key]: value } } }));

  return (
    <Card variant="pane" role="region" aria-label="SLA" className="set-sla gap-0 py-0">
      <TableCardHeader title="SLA" note="MTTD runs from detection to the email going out. MTTR runs from the email to closing the incident, not counting time waiting for the customer." />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Severity</TableHead>
            <TableHead>MTTD (min)</TableHead>
            <TableHead />
            <TableHead>MTTR (min)</TableHead>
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
  const setEncryption = (enabled: boolean) => save(enabled ? 'Turned on PDF encryption' : 'Turned off PDF encryption', (c) => ({ ...c, encryption: { ...c.encryption, enabled } }));
  const { templates, rules, customers, smtps, sends, can, policies, policyDefaults, policyDefaultUse } = useStore();
  const canEdit = can('customers', 'edit');
  const mailTpl = resolveTemplate('email', customer, null, templates, rules, customers);
  /* Report templates by how many of this Site's policies pick each one; the Default also covers incidents opened by hand. */
  const reportUse = [
    ...siteRules(policies, policyDefaults, policyDefaultUse, customer.id)
      .filter((r) => r.action !== 'ignore')
      .reduce((by, r) => {
        const t = templateOf(r.templateId, templates);
        by.set(t.id, { template: t, count: (by.get(t.id)?.count ?? 0) + 1 });
        return by;
      }, new Map<string, { template: ReturnType<typeof templateOf>; count: number }>())
      .values(),
  ].sort((a, b) => b.count - a.count);
  if (!reportUse.some((u) => u.template.builtIn)) reportUse.push({ template: templateOf(null, templates), count: 0 });
  const fallback = defaultSmtp(smtps);
  const sender = smtpOf(customer, smtps);
  const problem = smtpProblem(sender);
  const held = sends.filter((s) => s.customerId === customer.id && s.state === 'held' && needsAction(s)).length;
  const setSender = (value: string) => {
    const smtpId = value === 'default' ? null : value;
    const picked = smtps.find((x) => x.id === smtpId) ?? fallback;
    save(`This customer's email now goes through ${picked.name}${smtpId ? '' : ' (Default)'}`, (c) => ({ ...c, smtpId }));
  };
  const setReview = (reviewBeforeSend: boolean) =>
    save(reviewBeforeSend ? 'System-prepared emails now need review before sending' : 'System-prepared emails now send immediately', (c) => ({ ...c, reviewBeforeSend }));

  return (
    <Card variant="pane" role="region" aria-label="Incident delivery" className="set-delivery">
      <CardHeader>
        <CardTitle aria-level={3}>Incident delivery</CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {/* Who the mail comes from, and whether a person checks it first: the two things that decide if it leaves at all. */}
        <div className="flex flex-col gap-2">
          <SettingRow title="Mail sender" note="All email to this customer, system-prepared or sent manually from an incident, goes through this sender.">
            {canEdit ? (
              <NativeSelect wrapperClassName="w-[220px] max-md:w-[168px]" aria-label="Mail sender" value={customer.smtpId ?? 'default'} onChange={(e) => setSender(e.target.value)}>
                <option value="default">{fallback.name} · Default</option>
                {smtps
                  .filter((x) => !x.isDefault)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </NativeSelect>
            ) : (
              <span className="text-[13px] leading-5">{customer.smtpId ? sender.name : `${fallback.name} · Default`}</span>
            )}
          </SettingRow>
          <div className="flex flex-col gap-0.5 text-[13px] leading-5">
            <span>
              {sender.fromName} <span className={NOTE}>· {SMTP_KIND_LABEL[sender.kind]} · {sender.mode === 'behalf' ? 'On behalf of customer' : 'Direct'}</span>
            </span>
            <span className="text-muted-foreground [overflow-wrap:anywhere]">
              {sender.mode === 'behalf' ? (
                <>
                  {/* The mailbox sends; the customer's own address is the one it speaks for. */}
                  <span className="font-mono">{sender.from}</span> on behalf of <span className="font-mono">{sender.behalfOf}</span>
                </>
              ) : (
                <span className="font-mono">{sender.from}</span>
              )}
            </span>
            {problem ? (
              <span className="text-bad">
                Not working, emails will fail to send: {problem}{' '}
                <Button variant="link" size="inline" asChild>
                  <a href={`#/senders/${sender.id}`}>{can('senders', 'manage') ? 'Fix in Mail senders' : 'View in Mail senders'}</a>
                </Button>
              </span>
            ) : (
              <Button variant="link" size="inline" className="self-start" asChild>
                <a href={`#/senders/${sender.id}`}>View mail sender</a>
              </Button>
            )}
          </div>
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <SettingRow
            title="Review before sending"
            note={
              customer.reviewBeforeSend
                ? 'Emails prepared by Auto Incident Policy wait for an analyst to review them. MTTD keeps running while they wait.'
                : 'Emails prepared by Auto Incident Policy go out immediately with no review, so MTTD stops as early as possible.'
            }
          >
            <Toggle checked={customer.reviewBeforeSend} label="Review before sending" onChange={setReview} disabled={!canEdit} />
          </SettingRow>
          {held > 0 && (
            <p className={NOTE}>
              {plural(held, 'email')} for this customer awaiting review.{' '}
              <Button variant="link" size="inline" asChild>
                <a href="#/deliveries">View in Outbox</a>
              </Button>
            </p>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <SettingRow title="Encrypt PDF" note={customer.encryption.enabled ? 'Incidents go out as PDFs encrypted with the rule below.' : "This customer's PDFs are sent unencrypted."}>
            <Toggle checked={customer.encryption.enabled} label="Encrypt PDF" onChange={(enabled) => (enabled ? setEncryption(true) : setConfirmOff(true))} disabled={!canEdit} />
          </SettingRow>
          {customer.encryption.enabled && (
            <div className="form-2">
              <Field label="Password rule">
                {canEdit ? (
                <NativeSelect
                  wrapperClassName="w-full"
                  value={customer.encryption.rule}
                  onChange={(e) => {
                    const rule = e.target.value;
                    save(`Password rule set to ${ENCRYPTION_RULES.find((r) => r.id === rule)?.label}`, (c) => ({ ...c, encryption: { ...c.encryption, rule } }));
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
              <Field label="Encryption method">
                <Input value="AES-256" readOnly />
              </Field>
            </div>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <SettingRow
            title="Templates this customer gets"
            note={
              <>
                The email template is picked by rule. Each policy in{' '}
                <Button variant="link" size="inline" asChild>
                  <a href="#/policy">Auto Incident Policy</a>
                </Button>{' '}
                picks the report template for the incidents it opens.
              </>
            }
          >
            <Button variant="outline" size="sm" asChild>
              <a href="#/templates">{can('templates', 'edit') ? 'Manage templates' : 'View templates'}</a>
            </Button>
          </SettingRow>
          <Table>
            <TableBody>
              <EffectiveRow label="Email" name={mailTpl.template.name} reason={mailTpl.reason} />
              {reportUse.map(({ template, count }) => (
                <EffectiveRow
                  key={template.id}
                  label="Report"
                  name={template.name}
                  reason={template.builtIn ? (count ? `${plural(count, 'policy', 'policies')} with no template of their own, and incidents opened by hand` : 'Incidents opened by hand') : `Picked by ${plural(count, 'policy', 'policies')}`}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      {confirmOff && (
        <Modal
          title="Turn off PDF encryption"
          subtitle="Future incidents for this customer will go out as PDFs that open without a password."
          onClose={() => setConfirmOff(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmOff(false)}>
                Cancel
              </Button>
              <Button
                variant="outline"
                className="border-bad text-bad hover:text-bad dark:border-bad"
                onClick={() => {
                  setEncryption(false);
                  setConfirmOff(false);
                }}
              >
                Turn off encryption
              </Button>
            </>
          }
        >
          <TenantStrip customer={customer} />
          <p className="text-ink-2">Files already sent stay encrypted. You can turn this back on at any time.</p>
        </Modal>
      )}
    </Card>
  );
}
