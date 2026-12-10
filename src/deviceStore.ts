import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { CONNECTIONS, DEVICE_LOG } from './mock';
import { blockTarget, CONNECTION_KIND, findDevice, hintOf, mockExpiry, secretLabel, testOutcome } from './devices';
import type { Connection, Customer, DeviceLogEntry, Incident } from './types';

type Done = { ok: boolean; text: string; undo?: () => void };

/* What the incident page asks for. The target is the hostname (isolate, release) or nothing (block: the connection's field decides). */
export interface DeviceRequest {
  kind: 'isolate' | 'release' | 'block';
  incidentId: string;
  connectionId: string;
  target?: string;
}

/* Customer connections and the commands sent through them. Kept beside the store so the store only wires and guards it.
   Commands answer a few seconds later, as the EDR would, and write both the customer's log and the incident timeline. */
export function useDevices({
  meName,
  seesCustomer,
  customersNow,
  incidentsNow,
  setIncidents,
}: {
  meName: string;
  seesCustomer: (id: string) => boolean;
  customersNow: RefObject<Customer[]>;
  incidentsNow: RefObject<Incident[]>;
  setIncidents: Dispatch<SetStateAction<Incident[]>>;
}) {
  const [allConnections, setConnections] = useState(CONNECTIONS);
  const [allLog, setLog] = useState(DEVICE_LOG);
  const connectionsNow = useRef(allConnections);
  connectionsNow.current = allConnections;
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const log = useCallback((entry: Omit<DeviceLogEntry, 'id' | 'at' | 'doneAt'> & { doneAt?: number | null }) => {
    const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const at = Date.now();
    setLog((list) => [{ ...entry, id, at, doneAt: entry.doneAt === undefined ? (entry.state === 'pending' ? null : at) : entry.doneAt }, ...list]);
    return id;
  }, []);

  /* The timeline line for a command; the EDR's answer is written by System, the request by the person. */
  const note = useCallback(
    (incidentId: string, text: string, actor: string) =>
      setIncidents((list) => list.map((inc) => (inc.id === incidentId ? { ...inc, activity: [...inc.activity, { id: `${incidentId}-dev-${Date.now()}-${inc.activity.length}`, at: Date.now(), actor, text }] } : inc))),
    [setIncidents],
  );

  const connections = allConnections.filter((c) => seesCustomer(c.customerId));
  const deviceLog = allLog.filter((e) => seesCustomer(e.customerId));

  const saveConnection = useCallback(
    (conn: Connection, secret: string | null): Done => {
      const before = connectionsNow.current;
      const isNew = !before.some((c) => c.id === conn.id);
      const now = Date.now();
      const next: Connection = secret ? { ...conn, secretHint: hintOf(secret), secretSetAt: now, secretSetBy: meName, secretExpiresAt: mockExpiry(secret, now), lastTest: null } : conn;
      const saved = { ...next, updatedAt: now, updatedBy: meName };
      setConnections((list) => (isNew ? [...list, saved] : list.map((c) => (c.id === saved.id ? saved : c))));
      const what = isNew ? `Added ${CONNECTION_KIND[saved.kind].label} connection` : secret ? `Replaced the ${saved.auth === 'oauth' ? 'client secret' : 'API token'}` : 'Edited the connection';
      log({ customerId: saved.customerId, incidentId: null, connectionId: saved.id, connectionName: saved.name, kind: 'connection', target: null, targetId: null, by: meName, state: 'done', detail: `${what} · ${secretLabel(saved)}` });
      return { ok: true, text: isNew ? `Added ${saved.name}` : `Saved ${saved.name}`, undo: () => setConnections(before) };
    },
    [log, meName],
  );

  const removeConnection = useCallback(
    (id: string): Done => {
      const before = connectionsNow.current;
      const conn = before.find((c) => c.id === id);
      if (!conn) return { ok: false, text: 'This connection no longer exists.' };
      setConnections((list) => list.filter((c) => c.id !== id));
      log({ customerId: conn.customerId, incidentId: null, connectionId: id, connectionName: conn.name, kind: 'connection', target: null, targetId: null, by: meName, state: 'done', detail: 'Deleted the connection. Its secret was erased.' });
      return { ok: true, text: `Deleted ${conn.name}`, undo: () => setConnections(before) };
    },
    [log, meName],
  );

  const testConnection = useCallback(
    (id: string): Done => {
      const conn = connectionsNow.current.find((c) => c.id === id);
      if (!conn) return { ok: false, text: 'This connection no longer exists.' };
      const now = Date.now();
      const out = testOutcome(conn, now);
      setConnections((list) => list.map((c) => (c.id === id ? { ...c, lastTest: { at: now, by: meName, ...out } } : c)));
      log({ customerId: conn.customerId, incidentId: null, connectionId: id, connectionName: conn.name, kind: 'test', target: null, targetId: null, by: meName, state: out.result === 'ok' ? 'done' : 'failed', detail: out.text });
      return { ok: out.result === 'ok', text: out.text };
    },
    [log, meName],
  );

  /* A refused command never reaches the customer's system, but it is logged like one that did. */
  const refuse = useCallback(
    (req: DeviceRequest, reason: string, targetId: string | null = null): Done => {
      const inc = incidentsNow.current.find((i) => i.id === req.incidentId);
      const conn = connectionsNow.current.find((c) => c.id === req.connectionId);
      const customerId = inc?.customerId ?? conn?.customerId;
      if (customerId) log({ customerId, incidentId: req.incidentId, connectionId: req.connectionId, connectionName: conn?.name ?? '', kind: req.kind, target: req.target ?? null, targetId, by: meName, state: 'refused', detail: reason });
      if (inc) note(inc.id, `${verb(req.kind)}${req.target ? ` ${req.target}` : ''}: refused. ${reason}`, meName);
      return { ok: false, text: reason };
    },
    [incidentsNow, log, meName, note],
  );

  const sendDeviceAction = useCallback(
    (req: DeviceRequest): Done & { logId?: string } => {
      const inc = incidentsNow.current.find((i) => i.id === req.incidentId);
      const conn = connectionsNow.current.find((c) => c.id === req.connectionId);
      const customers = customersNow.current;
      if (!inc || !conn) return { ok: false, text: 'The incident or connection no longer exists.' };
      const customerName = (id: string) => customers.find((c) => c.id === id)?.name ?? id;
      if (!seesCustomer(inc.customerId)) return refuse(req, `Your account does not cover ${customerName(inc.customerId)}.`);
      if (conn.customerId !== inc.customerId) return refuse(req, `${conn.name} belongs to ${customerName(conn.customerId)}, not to this incident's customer.`);

      let target = req.target ?? '';
      let targetId: string | null = null;
      let online = true;
      if (req.kind === 'block') {
        const check = blockTarget(conn, inc);
        if (!check.ok) return refuse(req, check.reason);
        target = check.value;
        targetId = conn.blockField;
      } else {
        if (!conn.isolate) return refuse(req, `${conn.name} is not set up to isolate devices.`);
        const device = findDevice(target, 'hostname', customers, incidentsNow.current, Date.now());
        if (!device) return refuse({ ...req, target }, `No device named ${target} in ${conn.name}. Nothing was sent.`);
        if (device.customerId !== inc.customerId)
          return refuse({ ...req, target: device.hostname }, `${device.hostname} belongs to ${customerName(device.customerId)}. Commands can only go to devices of this incident's customer, ${customerName(inc.customerId)}.`, device.agentId);
        target = device.hostname;
        targetId = device.agentId;
        online = device.online;
      }

      const logId = log({ customerId: inc.customerId, incidentId: inc.id, connectionId: conn.id, connectionName: conn.name, kind: req.kind, target, targetId, by: meName, state: 'pending', detail: `Sent to ${conn.name}` });
      note(inc.id, `${verb(req.kind)} ${target} requested via ${conn.name}`, meName);

      /* The EDR answers later; the answer is worked out from the connection as it is then. */
      const timer = window.setTimeout(() => {
        const now = Date.now();
        const live = connectionsNow.current.find((c) => c.id === conn.id) ?? conn;
        const reach = testOutcome(live, now);
        const vendor = CONNECTION_KIND[live.kind].label;
        let state: 'done' | 'failed' = 'done';
        let detail: string;
        if (reach.result !== 'ok') {
          state = 'failed';
          detail = reach.text;
        } else if (req.kind !== 'block' && !online) {
          state = 'failed';
          detail = `${vendor} reports the agent is offline. Try again when it reconnects.`;
        } else if (req.kind === 'isolate') detail = `${vendor} reports the device is isolated from the network.`;
        else if (req.kind === 'release') detail = `${vendor} reports the device is back on the network.`;
        else detail = live.kind === 'crowdsec' ? `${vendor} added a ban decision for ${target} (4 h).` : `${live.name} accepted the block for ${target}.`;
        setLog((list) => list.map((e) => (e.id === logId ? { ...e, state, detail, doneAt: now } : e)));
        note(inc.id, `${verb(req.kind)} ${target}: ${state === 'done' ? 'done' : 'failed'}. ${detail}`, 'System');
      }, 2200 + Math.round(Math.random() * 1200));
      timers.current.push(timer);
      return { ok: true, text: `Sent to ${conn.name}. Waiting for ${CONNECTION_KIND[conn.kind].label} to answer.`, logId };
    },
    [customersNow, incidentsNow, log, meName, note, refuse, seesCustomer],
  );

  return { connections, deviceLog, saveConnection, removeConnection, testConnection, sendDeviceAction, refuseDeviceAction: refuse };
}

/* Timeline lines start with these, so the incident page can mark them. */
export const verb = (kind: DeviceRequest['kind']) => (kind === 'isolate' ? 'Isolate device' : kind === 'release' ? 'Release device' : 'Block');
