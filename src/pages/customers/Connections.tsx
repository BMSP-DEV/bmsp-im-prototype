import { useState } from 'react';
import { AlertTriangle, Loader2, Pencil, PlugZap, Plus, Trash2 } from 'lucide-react';
import { fmtAge, fmtDate, fmtDateTime, plural, useNow } from '../../lib';
import { useStore } from '../../store';
import { ACTION_LABEL, AUTH_LABEL, BLOCK_FIELDS, blockFieldLabel, blockFieldProblem, CONNECTION_KIND, CONNECTION_KINDS, MATCH_LABEL, MOCK_RULES, secretLabel, STATE_LABEL, TEST_LABEL } from '../../devices';
import { EmptyState, Field, ICON, Modal, Pill, Segmented, Sheet, TenantStrip, Toggle, type Tone } from '../../ui';
import type { Connection, ConnectionAuth, ConnectionKind, Customer, DeviceActionState, DeviceLogEntry, DeviceMatchField } from '../../types';
import { NOTE, TableCardHeader } from './parts';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const ago = (now: number, at: number) => (now - at < 60_000 ? 'just now' : `${fmtAge(now - at)} ago`);
const TEST_TONE = { ok: 'green', expired: 'red', unreachable: 'amber' } as const;
export const STATE_TONE: Record<DeviceActionState, Tone> = { pending: 'blue', done: 'green', failed: 'red', refused: 'amber' };

/* IM-35 … IM-38 on the customer page: the systems IM2 can command, and everything sent through them. */
export function ConnectionSettings({ customer }: { customer: Customer }) {
  const { connections, deviceLog, can, testConnection, removeConnection, toast } = useStore();
  const now = useNow(15_000);
  const canManage = can('devices', 'manage');
  const canTest = can('devices', 'edit');
  const mine = connections.filter((c) => c.customerId === customer.id);
  const log = deviceLog.filter((e) => e.customerId === customer.id);
  const [editing, setEditing] = useState<Connection | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Connection | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  /* A test takes a moment, as a real call would; the answer is what the store got back from the vendor. */
  const test = (conn: Connection) => {
    setTesting(conn.id);
    window.setTimeout(() => {
      const r = testConnection(conn.id);
      setTesting(null);
      toast(r.ok ? `${conn.name}: connected` : `${conn.name}: ${r.text}`);
    }, 1100);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      <Card variant="pane" role="region" aria-label="Connections" className="gap-0 border-b py-0">
        <TableCardHeader
          title="Connections"
          note="This customer's own systems that IM2 sends Isolate and Block commands to. Secrets are stored encrypted and never shown again."
          action={
            canManage && (
              <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
                <Plus size={14} strokeWidth={1.75} className="text-muted-foreground" />
                Add connection
              </Button>
            )
          }
        />
        {mine.length === 0 ? (
          <EmptyState title="No connections yet">
            <p className={NOTE}>Without one, analysts cannot isolate devices or block values for {customer.code} from an incident.{!canManage && ' An admin can add one.'}</p>
          </EmptyState>
        ) : (
          <ul className="flex flex-col">
            {mine.map((conn) => (
              <ConnectionRow key={conn.id} conn={conn} now={now} busy={testing === conn.id} onTest={canTest ? () => test(conn) : undefined} onEdit={canManage ? () => setEditing(conn) : undefined} />
            ))}
          </ul>
        )}
      </Card>

      <DeviceLog log={log} now={now} />

      {editing && <ConnectionEditor customer={customer} conn={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDelete={(c) => (setEditing(null), setDeleting(c))} />}
      {deleting && (
        <Modal
          title={`Delete ${deleting.name}`}
          subtitle="Analysts will no longer be able to send commands through this connection."
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button
                variant="outline"
                className="border-bad text-bad hover:text-bad dark:border-bad"
                onClick={() => {
                  const r = removeConnection(deleting.id);
                  if (r.ok) toast(r.text, r.undo);
                  setDeleting(null);
                }}
              >
                Delete connection
              </Button>
            </>
          }
        >
          <TenantStrip customer={customer} />
          <p className="text-ink-2">The stored secret is erased. Commands already sent stay in the device action log and in each incident's timeline.</p>
        </Modal>
      )}
    </div>
  );
}

function ConnectionRow({ conn, now, busy, onTest, onEdit }: { conn: Connection; now: number; busy: boolean; onTest?: () => void; onEdit?: () => void }) {
  const kind = CONNECTION_KIND[conn.kind];
  const expired = conn.secretExpiresAt !== null && conn.secretExpiresAt <= now;
  const problem = blockFieldProblem(conn);
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 border-b px-4 py-3.5 last:border-b-0">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{conn.name}</span>
          <Pill tone="gray">{kind.label}</Pill>
        </span>
        <span className="font-mono text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">{conn.url}</span>
        <span className={NOTE}>
          {conn.auth === 'oauth' && (
            <>
              OAuth client <span className="font-mono">{conn.clientId}</span> ·{' '}
            </>
          )}
          <span className="font-mono">{secretLabel(conn)}</span> · set {fmtDate(conn.secretSetAt)} by {conn.secretSetBy}
          {conn.secretExpiresAt !== null && <span className={expired ? 'text-bad' : undefined}> · {expired ? `expired ${ago(now, conn.secretExpiresAt)}` : `expires ${fmtDate(conn.secretExpiresAt)}`}</span>}
        </span>
        <span className="text-[13px] leading-5 text-ink-2">
          {conn.isolate ? `Isolate devices, matched by ${MATCH_LABEL[conn.matchField].toLowerCase()}` : 'No isolate'} · {conn.blockField ? `Block by ${blockFieldLabel(conn.blockField)}` : 'No block'}
        </span>
        {problem && (
          <span className="flex gap-1.5 text-[13px] leading-5 text-warn">
            <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 flex-none" />
            {problem}
          </span>
        )}
      </div>
      <div className="flex flex-none flex-col items-end gap-2 max-sm:w-full max-sm:items-start">
        <span className="flex flex-wrap items-center gap-2" aria-live="polite">
          {busy ? (
            <Pill tone="blue">Testing</Pill>
          ) : conn.lastTest ? (
            <>
              <Pill tone={TEST_TONE[conn.lastTest.result]} title={conn.lastTest.text}>
                {TEST_LABEL[conn.lastTest.result]}
              </Pill>
              <span className={NOTE} title={`${fmtDateTime(conn.lastTest.at)} by ${conn.lastTest.by}`}>
                tested {ago(now, conn.lastTest.at)}
              </span>
            </>
          ) : (
            <span className={NOTE}>Not tested yet</span>
          )}
        </span>
        {conn.lastTest && conn.lastTest.result !== 'ok' && !busy && <span className="max-w-[320px] text-right text-xs leading-[18px] text-ink-2 max-sm:text-left">{conn.lastTest.text}</span>}
        <span className="flex gap-2">
          {onTest && (
            <Button variant="outline" size="sm" onClick={onTest} disabled={busy} aria-busy={busy}>
              {busy ? <Loader2 size={14} strokeWidth={1.75} className="animate-spin" /> : <PlugZap size={14} strokeWidth={1.75} className="text-muted-foreground" />}
              Test connection
            </Button>
          )}
          {onEdit && (
            <Button variant="outline" size="sm" onClick={onEdit} aria-label={`Edit ${conn.name}`}>
              <Pencil size={14} strokeWidth={1.75} className="text-muted-foreground" />
              Edit
            </Button>
          )}
        </span>
      </div>
    </li>
  );
}

const OTHER = '__other';

function ConnectionEditor({ customer, conn, onClose, onDelete }: { customer: Customer; conn: Connection | null; onClose: () => void; onDelete: (c: Connection) => void }) {
  const { saveConnection, toast, me } = useStore();
  const [kind, setKind] = useState<ConnectionKind>(conn?.kind ?? 's1');
  const [name, setName] = useState(conn?.name ?? '');
  const [url, setUrl] = useState(conn?.url ?? '');
  const [auth, setAuth] = useState<ConnectionAuth>(conn?.auth ?? 'token');
  const [clientId, setClientId] = useState(conn?.clientId ?? '');
  /* null keeps the stored secret; a string, even empty, means a new one is being typed. */
  const [secret, setSecret] = useState<string | null>(conn ? null : '');
  const [isolate, setIsolate] = useState(conn?.isolate ?? true);
  const [matchField, setMatchField] = useState<DeviceMatchField>(conn?.matchField ?? 'hostname');
  const listed = conn?.blockField === null || conn?.blockField === undefined || BLOCK_FIELDS.some((f) => f.key === conn.blockField);
  const [blockPick, setBlockPick] = useState<string>(conn ? (conn.blockField === null ? '' : listed ? conn.blockField : OTHER) : 'sha256');
  const [otherField, setOtherField] = useState(conn && !listed ? (conn.blockField ?? '') : '');
  const [shown, setShown] = useState(false);

  const def = CONNECTION_KIND[kind];
  const pickKind = (k: ConnectionKind) => {
    setKind(k);
    if (!CONNECTION_KIND[k].auth.includes(auth)) setAuth(CONNECTION_KIND[k].auth[0]);
    if (CONNECTION_KIND[k].isolate === 'never') setIsolate(false);
    if (CONNECTION_KIND[k].isolate === 'always') setIsolate(true);
    /* Start the block field on something the system takes. */
    const first = BLOCK_FIELDS.find((f) => CONNECTION_KIND[k].blockTypes.includes(f.type));
    if (!conn && first) setBlockPick(first.key);
  };
  const blockField = blockPick === '' ? null : blockPick === OTHER ? otherField.trim() || null : blockPick;
  const canIsolate = def.isolate !== 'never' && isolate;
  const problem = blockFieldProblem({ kind, blockField });

  const errors = {
    name: !name.trim() ? 'Give the connection a name.' : undefined,
    url: !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url.trim()) ? 'Use the full https:// address of the console or API.' : undefined,
    clientId: auth === 'oauth' && !clientId.trim() ? 'Enter the client ID.' : undefined,
    secret: secret !== null && secret.trim().length < 8 ? `Paste the ${auth === 'oauth' ? 'client secret' : 'API token'}. It is at least 8 characters.` : undefined,
    other: blockPick === OTHER && !/^[a-z][a-z0-9_]{1,40}$/i.test(otherField.trim()) ? 'Enter the field key as it appears in the incident, e.g. destinationusername.' : undefined,
  };
  const err = (k: keyof typeof errors) => (shown ? errors[k] : undefined);
  const ready = Object.values(errors).every((e) => !e);
  const dirty = conn === null || secret !== null || name !== conn.name || url !== conn.url || kind !== conn.kind || auth !== conn.auth || clientId !== conn.clientId || canIsolate !== conn.isolate || matchField !== conn.matchField || blockField !== conn.blockField;

  const submit = () => {
    setShown(true);
    if (!ready) return;
    const base: Connection = conn ?? {
      id: `conn-${customer.id}-${Date.now()}`,
      customerId: customer.id,
      kind,
      name: '',
      url: '',
      auth,
      clientId: '',
      secretHint: '',
      secretSetAt: Date.now(),
      secretSetBy: me.name,
      secretExpiresAt: null,
      isolate: false,
      matchField: 'hostname',
      blockField: null,
      lastTest: null,
      updatedAt: Date.now(),
      updatedBy: me.name,
    };
    const next: Connection = { ...base, kind, name: name.trim(), url: url.trim(), auth, clientId: auth === 'oauth' ? clientId.trim() : '', isolate: canIsolate, matchField, blockField };
    /* A new address or system is a different connection: its last test no longer says anything. */
    const moved = conn !== null && (conn.url !== next.url || conn.kind !== next.kind || conn.auth !== next.auth);
    const r = saveConnection(moved ? { ...next, lastTest: null } : next, secret);
    if (r.ok) toast(r.text, r.undo);
    onClose();
  };

  const secretName = auth === 'oauth' ? 'client secret' : 'API token';
  return (
    <Sheet
      title={conn ? `Edit ${conn.name}` : 'Add connection'}
      width={560}
      onClose={onClose}
      dirty={conn === null ? Boolean(name || url || secret) : dirty}
      footer={
        <>
          <Button size="lg" onClick={submit} disabled={(conn !== null && !dirty) || (shown && !ready)}>
            {conn ? 'Save' : 'Add connection'}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          {conn && (
            <Button variant="outline" size="lg" className="ml-auto border-bad text-bad hover:text-bad dark:border-bad" onClick={() => onDelete(conn)}>
              <Trash2 {...ICON} />
              <span className="max-sm:sr-only">Delete</span>
            </Button>
          )}
        </>
      }
    >
      <TenantStrip customer={customer} />
      <FieldGroup>
        <Field label="System" hint={`${def.api} · ${def.auth.map((a) => AUTH_LABEL[a]).join(' or ')}`}>
          <Segmented label="System" value={kind} onChange={pickKind} options={CONNECTION_KINDS.map((k) => ({ id: k, label: k === 'rest' ? 'Other' : CONNECTION_KIND[k].label }))} />
        </Field>
        <Field label="Name" hint={err('name') && <span className="text-bad">{err('name')}</span>}>
          <Input value={name} placeholder={`e.g. ${def.label} ${customer.code}`} aria-invalid={Boolean(err('name')) || undefined} onChange={(e) => setName(e.target.value)} autoFocus={!conn} />
        </Field>
        <Field label={kind === 's1' ? 'Console URL' : 'API URL'} hint={err('url') ? <span className="text-bad">{err('url')}</span> : `e.g. ${def.urlHint}`}>
          <Input className="font-mono" value={url} inputMode="url" spellCheck={false} aria-invalid={Boolean(err('url')) || undefined} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        {def.auth.length > 1 && (
          <Field label="Sign-in method">
            <Segmented label="Sign-in method" value={auth} onChange={setAuth} options={def.auth.map((a) => ({ id: a, label: AUTH_LABEL[a] }))} />
          </Field>
        )}
        {auth === 'oauth' && (
          <Field label="Client ID" hint={err('clientId') && <span className="text-bad">{err('clientId')}</span>}>
            <Input className="font-mono" autoComplete="off" value={clientId} aria-invalid={Boolean(err('clientId')) || undefined} onChange={(e) => setClientId(e.target.value)} />
          </Field>
        )}
        {secret === null && conn ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-mono text-[13px] leading-5">{secretLabel(conn)}</span>
              <span className={NOTE}>
                Set {fmtDate(conn.secretSetAt)} by {conn.secretSetBy}
                {conn.secretExpiresAt !== null && ` · ${conn.secretExpiresAt <= Date.now() ? 'expired' : 'expires'} ${fmtDate(conn.secretExpiresAt)}`}
              </span>
            </span>
            <Button variant="outline" size="sm" onClick={() => setSecret('')}>
              Replace {secretName}
            </Button>
          </div>
        ) : (
          <Field
            label={conn ? `New ${secretName}` : secretName.charAt(0).toUpperCase() + secretName.slice(1)}
            hint={
              <span className="flex flex-col gap-0.5">
                {err('secret') ? <span className="text-bad">{err('secret')}</span> : <span>Stored encrypted. After saving, only the last 4 characters are shown, here and in logs.</span>}
                <span className="text-ink-2">{MOCK_RULES}</span>
              </span>
            }
          >
            <Input className="font-mono" type="password" autoComplete="new-password" value={secret ?? ''} aria-invalid={Boolean(err('secret')) || undefined} onChange={(e) => setSecret(e.target.value)} />
          </Field>
        )}
        {conn && secret !== null && (
          <Button variant="ghost" size="sm" className="-mt-3 self-start text-muted-foreground" onClick={() => setSecret(null)}>
            Keep current {secretName}
          </Button>
        )}
      </FieldGroup>

      <div className="flex flex-col gap-3 border-t pt-4">
        <div className="flex items-start gap-4">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] leading-5 font-medium">Isolate devices</span>
            <span className={NOTE}>{def.isolate === 'never' ? `${def.label} cannot isolate devices.` : 'Lets analysts with Device actions permission cut a device off the network from an incident.'}</span>
          </span>
          <Toggle checked={canIsolate} onChange={setIsolate} label="Isolate devices" disabled={def.isolate === 'never'} />
        </div>
        {canIsolate && (
          <Field label="Match the device by" hint="The incident's value for this field is looked up in the customer's system before anything is sent.">
            <NativeSelect wrapperClassName="w-full" value={matchField} onChange={(e) => setMatchField(e.target.value as DeviceMatchField)}>
              {(Object.keys(MATCH_LABEL) as DeviceMatchField[]).map((m) => (
                <option key={m} value={m}>
                  {MATCH_LABEL[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t pt-4">
        <Field
          label="Block target"
          hint={
            problem ? (
              <span className="flex gap-1.5 text-warn">
                <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 flex-none" />
                {problem}
              </span>
            ) : (
              `Block sends the incident's value from this field. ${def.label} takes ${def.blockTypes.map((t) => ({ ip: 'IP addresses', username: 'usernames', hostname: 'hostnames', hash: 'file hashes' })[t]).join(', ')}.`
            )
          }
        >
          <NativeSelect wrapperClassName="w-full" value={blockPick} onChange={(e) => setBlockPick(e.target.value)}>
            <option value="">Off: no Block through this connection</option>
            {BLOCK_FIELDS.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
                {def.blockTypes.includes(f.type) ? '' : ' · not supported'}
              </option>
            ))}
            <option value={OTHER}>Other field…</option>
          </NativeSelect>
        </Field>
        {blockPick === OTHER && (
          <Field label="Field key" hint={err('other') ? <span className="text-bad">{err('other')}</span> : 'The value is checked when Block is used. A value the system cannot take is not sent.'}>
            <Input className="font-mono" value={otherField} spellCheck={false} aria-invalid={Boolean(err('other')) || undefined} onChange={(e) => setOtherField(e.target.value)} placeholder="e.g. destinationusername" />
          </Field>
        )}
      </div>
    </Sheet>
  );
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'commands', label: 'Commands' },
  { id: 'setup', label: 'Tests and changes' },
] as const;
const PAGE = 12;

/* Who did what to which device, when, and what the customer's system answered. Secrets never appear here. */
function DeviceLog({ log, now }: { log: DeviceLogEntry[]; now: number }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [more, setMore] = useState(false);
  const rows = log.filter((e) => (filter === 'all' ? true : filter === 'commands' ? ['isolate', 'release', 'block'].includes(e.kind) : ['test', 'connection'].includes(e.kind)));
  const shown = more ? rows : rows.slice(0, PAGE);
  return (
    <Card variant="pane" role="region" aria-label="Device action log" className="gap-0 py-0">
      <TableCardHeader
        title="Device action log"
        note="Every Isolate, Release and Block, including refused ones, and every connection test and change. Kept for audit; it cannot be edited."
        action={<Segmented label="Show" value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ id: f.id, label: f.label }))} className="max-sm:hidden" />}
      />
      {rows.length === 0 ? (
        <EmptyState title="Nothing logged yet" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((e) => (
              <TableRow key={e.id} className="align-top">
                <TableCell className="py-2.5 whitespace-nowrap" title={fmtDateTime(e.at)}>
                  <span className="block">{fmtDateTime(e.at)}</span>
                  <span className={NOTE}>{ago(now, e.at)}</span>
                </TableCell>
                <TableCell className="py-2.5">
                  <span className="block">{ACTION_LABEL[e.kind]}</span>
                  <span className={NOTE}>{e.connectionName}</span>
                </TableCell>
                <TableCell className="max-w-[220px] py-2.5 whitespace-normal">
                  {e.target ? <span className="block font-mono text-[13px] leading-5 [overflow-wrap:anywhere]">{e.target}</span> : <span className="text-muted-foreground">-</span>}
                  {e.targetId && <span className={cn(NOTE, 'block font-mono [overflow-wrap:anywhere]')}>{BLOCK_FIELDS.some((f) => f.key === e.targetId) ? blockFieldLabel(e.targetId) : `agent ${e.targetId}`}</span>}
                  {e.incidentId && (
                    <Button variant="link" size="inline" className="font-mono text-xs" asChild>
                      <a href={`#/case/${e.incidentId}`}>{e.incidentId}</a>
                    </Button>
                  )}
                </TableCell>
                <TableCell className="min-w-[240px] py-2.5 whitespace-normal">
                  <Pill tone={STATE_TONE[e.state]}>
                    {e.state === 'pending' && <Loader2 size={12} strokeWidth={2} className="animate-spin" />}
                    {STATE_LABEL[e.state]}
                  </Pill>
                  <span className="mt-1 block text-[13px] leading-5 text-ink-2">{e.detail}</span>
                </TableCell>
                <TableCell className="py-2.5">{e.by}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {rows.length > PAGE && (
        <div className="border-t px-4 py-2.5">
          <Button variant="link" size="inline" onClick={() => setMore((v) => !v)}>
            {more ? 'Show fewer' : `Show all ${plural(rows.length, 'entry', 'entries')}`}
          </Button>
        </div>
      )}
    </Card>
  );
}
