import { useState } from 'react';
import { AlertTriangle, Ban, Info, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { fmtAge, fmtDateTime, useNow } from '../../lib';
import { useStore } from '../../store';
import { blockTarget, CONNECTION_KIND, deviceQuery, deviceStatus, findDevice, MATCH_LABEL, STATE_LABEL, ACTION_LABEL } from '../../devices';
import { Field, ICON, Pill, Segmented, Sheet, TenantStrip } from '../../ui';
import type { Connection, Customer, Incident } from '../../types';
import { STATE_TONE } from './Connections';
import { NOTE } from './parts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';

type Mode = 'isolate' | 'block';

/* IM-36 … IM-38 from an incident: cut a device off the network, or block a value, through this customer's own system.
   Nothing here is IoC: adding values to the IoC list is its own button. */
export function DeviceSheet({ inc, customer, onClose }: { inc: Incident; customer: Customer; onClose: () => void }) {
  const { connections, deviceLog, can, sendDeviceAction, customers, incidents } = useStore();
  const now = useNow(5000);
  const canSend = can('devices', 'edit');
  const mine = connections.filter((c) => c.customerId === inc.customerId);
  const isolators = mine.filter((c) => c.isolate);
  const blockers = mine.filter((c) => c.blockField);
  const [mode, setMode] = useState<Mode>(isolators.length || !blockers.length ? 'isolate' : 'block');
  const list = mode === 'isolate' ? isolators : blockers;
  const [connId, setConnId] = useState<string | null>(null);
  const conn: Connection | undefined = list.find((c) => c.id === connId) ?? list[0];
  const [queries, setQueries] = useState<Record<string, string>>({});
  const query = conn ? (queries[conn.id] ?? deviceQuery(inc, conn.matchField)) : '';
  const [confirm, setConfirm] = useState('');
  const [sentId, setSentId] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const device = conn && mode === 'isolate' && query ? findDevice(query, conn.matchField, customers, incidents, now) : null;
  const status = device ? deviceStatus(deviceLog, device.hostname) : 'connected';
  const kind = mode === 'block' ? 'block' : status === 'isolated' ? 'release' : 'isolate';
  const busy = status === 'isolating' || status === 'releasing';
  const otherOwner = device && device.customerId !== inc.customerId ? customers.find((c) => c.id === device.customerId) : undefined;
  const block = conn && mode === 'block' ? blockTarget(conn, inc) : null;
  const confirmed = device !== null && confirm.trim().toUpperCase() === device.hostname;
  const sent = sentId ? deviceLog.find((e) => e.id === sentId) : undefined;
  const history = deviceLog.filter((e) => e.incidentId === inc.id && (e.kind === 'isolate' || e.kind === 'release' || e.kind === 'block'));

  const reset = () => {
    setConfirm('');
    setRefused(null);
  };
  const send = () => {
    if (!conn) return;
    const r = sendDeviceAction({ kind, incidentId: inc.id, connectionId: conn.id, target: mode === 'block' ? undefined : (device?.hostname ?? query) });
    setConfirm('');
    if (r.ok) {
      setSentId(r.logId ?? null);
      setRefused(null);
    } else {
      setSentId(null);
      setRefused(r.text);
    }
  };

  const ready = canSend && conn && (mode === 'block' ? block?.ok : device && confirmed && !busy);
  const label = mode === 'block' ? (block?.ok ? `Block ${block.value.length > 22 ? `${block.value.slice(0, 20)}…` : block.value}` : 'Block') : kind === 'release' ? 'Release device' : 'Isolate device';

  return (
    <Sheet
      title="Isolate or block"
      width={560}
      onClose={onClose}
      footer={
        <>
          {mine.length > 0 && (
            <Button size="lg" variant={kind === 'release' ? 'default' : 'destructive'} disabled={!ready} onClick={send}>
              {kind === 'release' ? <ShieldCheck {...ICON} /> : mode === 'block' ? <Ban {...ICON} /> : <ShieldAlert {...ICON} />}
              {label}
            </Button>
          )}
          <Button variant="outline" size="lg" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <TenantStrip customer={customer} />

      {mine.length === 0 ? (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>{customer.code} has no connection to send commands through</AlertTitle>
          <AlertDescription>
            <span>Isolate and Block go through the customer's own system, such as SentinelOne or CrowdSec.</span>
            {can('devices', 'view') && (
              <Button variant="link" size="inline" asChild>
                <a href={`#/customers/${customer.id}/connections`}>{can('devices', 'manage') ? 'Add a connection in Customers' : 'View connections in Customers'}</a>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <Segmented
            label="Command"
            value={mode}
            onChange={(m) => {
              setMode(m);
              setConnId(null);
              setSentId(null);
              reset();
            }}
            options={[
              { id: 'isolate', label: 'Isolate device' },
              { id: 'block', label: 'Block' },
            ]}
          />

          {!canSend && (
            <Alert variant="info">
              <Info />
              <AlertDescription>Your role can see device actions but not send them. Admins and shift leads can. Ask one, or have an admin grant Device actions · Edit.</AlertDescription>
            </Alert>
          )}

          {list.length === 0 ? (
            <p className="text-ink-2">{mode === 'isolate' ? `None of ${customer.code}'s connections can isolate devices.` : `None of ${customer.code}'s connections has a Block target set.`}</p>
          ) : (
            <>
              <Field label="Through" hint={conn ? `${CONNECTION_KIND[conn.kind].label} · ${conn.url}` : undefined}>
                {list.length > 1 ? (
                  <NativeSelect
                    wrapperClassName="w-full"
                    value={conn?.id}
                    onChange={(e) => {
                      setConnId(e.target.value);
                      setSentId(null);
                      reset();
                    }}
                  >
                    {list.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <Input value={conn?.name ?? ''} readOnly />
                )}
              </Field>

              {conn && conn.lastTest && conn.lastTest.result !== 'ok' && (
                <Alert variant="warning">
                  <AlertTriangle />
                  <AlertDescription>The last test of {conn.name} failed: {conn.lastTest.text}</AlertDescription>
                </Alert>
              )}

              {mode === 'isolate' && conn && (
                <>
                  <Field label={`Device · matched by ${MATCH_LABEL[conn.matchField].toLowerCase()}`} hint="Taken from the incident. Change it only if the incident has the wrong device.">
                    <Input
                      className="font-mono"
                      value={query}
                      spellCheck={false}
                      onChange={(e) => {
                        setQueries((q) => ({ ...q, [conn.id]: e.target.value }));
                        setSentId(null);
                        reset();
                      }}
                    />
                  </Field>
                  {!query ? (
                    <p className="text-bad">This incident has no {MATCH_LABEL[conn.matchField].toLowerCase()}, so no device can be matched. Nothing will be sent.</p>
                  ) : !device ? (
                    <p className="text-bad">
                      No device matches <span className="font-mono">{query}</span> in {conn.name}. Nothing will be sent.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-lg border px-4 py-3">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-semibold">{device.hostname}</span>
                        <Pill tone={status === 'isolated' ? 'red' : busy ? 'blue' : 'green'}>{status === 'isolated' ? 'Isolated' : status === 'isolating' ? 'Isolating' : status === 'releasing' ? 'Releasing' : 'On the network'}</Pill>
                      </span>
                      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-[13px] leading-5">
                        <dt className="text-muted-foreground">Agent ID</dt>
                        <dd className="font-mono [overflow-wrap:anywhere]">{device.agentId}</dd>
                        <dt className="text-muted-foreground">IP address</dt>
                        <dd className="font-mono">{device.ip}</dd>
                        <dt className="text-muted-foreground">System</dt>
                        <dd>{device.os}</dd>
                        <dt className="text-muted-foreground">Agent</dt>
                        <dd className={device.online ? undefined : 'text-warn'}>{device.online ? `Online · seen ${now - device.lastSeen < 60_000 ? 'just now' : `${fmtAge(now - device.lastSeen)} ago`}` : `Offline · last seen ${fmtAge(now - device.lastSeen)} ago`}</dd>
                        <dt className="text-muted-foreground">Customer</dt>
                        <dd className={otherOwner ? 'text-bad' : undefined}>{otherOwner ? `${otherOwner.name} (${otherOwner.code})` : `${customer.name} (${customer.code})`}</dd>
                      </dl>
                      {otherOwner && (
                        <Alert variant="warning" className="mt-1">
                          <AlertTriangle />
                          <AlertDescription>
                            This device belongs to {otherOwner.code}, not {customer.code}. IM2 refuses commands across customers, and logs the attempt.
                          </AlertDescription>
                        </Alert>
                      )}
                    </div>
                  )}
                  {device && canSend && !busy && (
                    <Field label={`Type ${device.hostname} to confirm`} hint={kind === 'release' ? 'The device goes back on the network.' : 'The device loses all network access except to the EDR console, until it is released.'}>
                      <Input className="font-mono uppercase" value={confirm} spellCheck={false} autoComplete="off" aria-invalid={confirm.length > 0 && !confirmed ? true : undefined} onChange={(e) => setConfirm(e.target.value)} />
                    </Field>
                  )}
                </>
              )}

              {mode === 'block' && conn && block && (
                <>
                  {block.ok ? (
                    <div className="flex flex-col gap-1 rounded-lg border px-4 py-3">
                      <span className={NOTE}>
                        {block.label} · the Block target set on {conn.name}
                      </span>
                      <span className="font-mono text-base font-semibold [overflow-wrap:anywhere]">{block.value}</span>
                    </div>
                  ) : (
                    <Alert variant="warning">
                      <AlertTriangle />
                      <AlertTitle>Cannot block from this incident</AlertTitle>
                      <AlertDescription>{block.reason}</AlertDescription>
                    </Alert>
                  )}
                  <p className={NOTE}>The Block target is set per connection in Customers › Connections.</p>
                </>
              )}
            </>
          )}

          {refused && (
            <Alert variant="destructive" role="alert">
              <Ban />
              <AlertTitle>Refused</AlertTitle>
              <AlertDescription>{refused} This attempt is in the device action log.</AlertDescription>
            </Alert>
          )}
          {sent && (
            <div className="flex flex-col gap-1 rounded-lg border px-4 py-3" aria-live="polite">
              <span className="flex flex-wrap items-center gap-2">
                <Pill tone={STATE_TONE[sent.state]}>
                  {sent.state === 'pending' && <Loader2 size={12} strokeWidth={2} className="animate-spin" />}
                  {STATE_LABEL[sent.state]}
                </Pill>
                <span className="font-medium">
                  {ACTION_LABEL[sent.kind]} <span className="font-mono">{sent.target}</span>
                </span>
              </span>
              <span className="text-[13px] leading-5 text-ink-2">{sent.state === 'pending' ? `Sent to ${sent.connectionName}. Waiting for its answer.` : sent.detail}</span>
            </div>
          )}

          {history.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[13px] leading-5 font-medium text-ink-2">On this incident</h3>
              <ul className="flex flex-col gap-1.5">
                {history.slice(0, 6).map((e) => (
                  <li key={e.id} className="flex flex-wrap items-baseline gap-x-2 text-[13px] leading-5">
                    <span className="text-muted-foreground" title={fmtDateTime(e.at)}>{now - e.at < 60_000 ? 'just now' : `${fmtAge(now - e.at)} ago`}</span>
                    <span>
                      {ACTION_LABEL[e.kind]} <span className="font-mono">{e.target}</span>
                    </span>
                    <Pill tone={STATE_TONE[e.state]}>{STATE_LABEL[e.state]}</Pill>
                    <span className="text-muted-foreground">{e.by}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}
