import { useState } from 'react';
import { FlaskConical, Mail, MessageSquare, Pencil, Plus, Send, Trash2, Webhook } from 'lucide-react';
import { fmtDateTime, fmtMinutes, plural } from '../../lib';
import { useStore } from '../../store';
import {
  ALERT_KIND_LABEL,
  ALERT_KINDS,
  alertMessage,
  blankQuery,
  CHANNEL_KIND_LABEL,
  CHECK_DEFAULTS,
  defaultQueryText,
  DEVICE_ID_FIELDS,
  deviceIdOf,
  deliver,
  limitOf,
  nextChannelId,
  nextGroupId,
  nextQueryId,
  renderFor,
  scopeIds,
  targetProblem,
  TIME_FIELDS,
  type Force,
} from '../../sourceChecks';
import { sourceStatus, SOURCE_STATUS_LABEL } from '../../sources';
import { Field, ICON_SM, Pill, Segmented, Sheet } from '../../ui';
import type { AlertChannel, AlertChannelKind, CheckRun, LogAlertDelivery, LogAlertKind, SourceGroup, SourceMonitor, SourceQuery } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { NOTE } from '../parts';
import { RunResult } from './Groups';
import { STATUS_TONE } from './model';
import { ERR, useCustomersInView } from './SourceSheet';

/* ---------- Device group ---------- */

export function GroupSheet({ group, customerId, onClose, onSaved }: { group: SourceGroup | null; customerId: string | null; onClose: () => void; onSaved: (key: string) => void }) {
  const { sources, sourceMonitor: m, changeMonitor, runQueryNow, toast, me, customerOf, silenceH } = useStore();
  const inView = useCustomersInView();
  const isNew = !group;
  const [cust, setCust] = useState(group?.customerId ?? customerId ?? (inView.length === 1 ? inView[0].id : ''));
  const [name, setName] = useState(group?.name ?? '');
  const [ids, setIds] = useState<string[]>(group?.sourceIds ?? []);
  const [withCheck, setWithCheck] = useState(true);
  const [tried, setTried] = useState(false);
  const now = Date.now();
  const mine = sources.filter((s) => s.customerId === cust).sort((a, z) => a.resourceGroup.localeCompare(z.resourceGroup) || a.host.localeCompare(z.host));
  const twin = m.groups.find((g) => g.id !== group?.id && g.customerId === cust && g.name.trim().toLowerCase() === name.trim().toLowerCase());
  const errors = {
    cust: cust ? null : 'Select a customer',
    name: !name.trim() ? 'Enter a group name' : twin ? `${customerOf(cust).name} already has a group with this name` : null,
    ids: ids.length ? null : 'Pick at least one device',
  };
  const bad = Object.values(errors).some(Boolean);
  const dirty = isNew ? Boolean(name || ids.length) : name !== group.name || ids.join() !== group.sourceIds.join();

  const save = () => {
    setTried(true);
    if (bad) return;
    const g: SourceGroup = { id: group?.id ?? nextGroupId(), customerId: cust, name: name.trim(), sourceIds: ids, createdBy: group?.createdBy ?? me.name, createdAt: group?.createdAt ?? now };
    let qid: string | null = null;
    const undo = changeMonitor((x) => {
      const groups = isNew ? [...x.groups, g] : x.groups.map((y) => (y.id === g.id ? g : y));
      let queries = x.queries;
      if (isNew && withCheck) {
        const ds = x.dataSources.find((d) => d.customerId === cust && d.kind === 'Securonix') ?? x.dataSources[0];
        qid = nextQueryId();
        const q: SourceQuery = { ...blankQuery(cust, ds.id, { kind: 'group', id: g.id }, me.name, now), id: qid, name: `${g.name} · newest log`, timeField: TIME_FIELDS[ds.kind][0].id };
        queries = [...queries, { ...q, text: defaultQueryText(ds.kind, ids.map((i) => sources.find((s) => s.id === i)!), q.timeField, q.missingAfterMin) }];
      }
      /* A group's own check follows its devices: a device taken out loses its own threshold there. */
      if (!isNew) queries = queries.map((q) => (q.scope.kind === 'group' && q.scope.id === g.id ? { ...q, overrides: Object.fromEntries(Object.entries(q.overrides).filter(([k]) => ids.includes(k))) } : q));
      return { ...x, groups, queries };
    });
    if (qid) runQueryNow(qid);
    toast(isNew ? `Added group ${g.name} with ${plural(ids.length, 'device')}${qid ? ' and its check. First run done.' : '.'}` : `Saved group ${g.name}.`, undo);
    onSaved(`g:${g.id}`);
    onClose();
  };

  return (
    <Sheet
      title={isNew ? 'Add device group' : `Edit ${group.name}`}
      onClose={onClose}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className={cn('mr-auto min-w-0 flex-[1_1_200px] text-[13px] leading-5', tried && bad ? 'text-bad' : 'text-ink-2')} aria-live="polite">
            {tried && bad ? 'Some fields need fixing.' : `${plural(ids.length, 'device')} picked`}
          </p>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{isNew ? 'Add group' : 'Save'}</Button>
        </div>
      }
    >
      <FieldGroup className="gap-5 pt-4">
        <Field label="Customer" hint={tried && errors.cust ? <span className={ERR}>{errors.cust}</span> : isNew ? undefined : 'A group stays with its customer.'}>
          <NativeSelect
            wrapperClassName="w-full"
            value={cust}
            disabled={!isNew}
            aria-invalid={tried && !!errors.cust}
            onChange={(e) => {
              setCust(e.target.value);
              setIds([]);
            }}
          >
            <option value="" disabled>
              Select customer
            </option>
            {inView.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Group name" hint={tried && errors.name ? <span className={ERR}>{errors.name}</span> : 'e.g. Branch firewalls, Domain controllers'}>
          <Input value={name} aria-invalid={tried && !!errors.name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Devices" hint={tried && errors.ids ? <span className={ERR}>{errors.ids}</span> : `Device ID is the resource group and host name (${DEVICE_ID_FIELDS}), the default until the customer confirms theirs.`}>
          {!cust ? (
            <p className="text-[13px] text-ink-2">Select a customer first.</p>
          ) : (
            <ul className="flex max-h-[44vh] flex-col overflow-auto rounded-lg border">
              {mine.map((s) => {
                const st = sourceStatus(s, silenceH, now);
                const on = ids.includes(s.id);
                return (
                  <li key={s.id} className="border-b last:border-b-0">
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2 pointer-coarse:min-h-11">
                      <Checkbox checked={on} onCheckedChange={(v) => setIds(v ? [...ids, s.id] : ids.filter((x) => x !== s.id))} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-[13px] leading-5">{s.host}</span>
                        <span className="block truncate font-mono text-xs leading-[18px] text-muted-foreground">{deviceIdOf(s)}</span>
                      </span>
                      <Pill tone={STATUS_TONE[st.status]}>{SOURCE_STATUS_LABEL[st.status]}</Pill>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </Field>
        {isNew && (
          <label className="inline-flex items-start gap-3 border-t pt-5 text-sm pointer-coarse:min-h-11">
            <Switch checked={withCheck} onCheckedChange={setWithCheck} className="mt-0.5" />
            <span>
              Add a check with the defaults
              <span className={cn(NOTE, 'block')}>
                Every {CHECK_DEFAULTS.everyMin} min on the customer's Securonix tenant, alert after {fmtMinutes(CHECK_DEFAULTS.missingAfterMin)} without logs, remind every {CHECK_DEFAULTS.reminderEveryMin} min up to {CHECK_DEFAULTS.reminderMax} times. Change it after.
              </span>
            </span>
          </label>
        )}
      </FieldGroup>
    </Sheet>
  );
}

/* ---------- Check query ---------- */

type QDraft = { name: string; scopeKind: 'group' | 'device'; scopeId: string; dataSourceId: string; timeField: string; text: string; every: string; missing: string; reminderEvery: string; reminderMax: string; on: boolean; overrides: Record<string, string> };

const intIn = (v: string, lo: number, hi: number) => {
  const n = Number(v.trim());
  return v.trim() !== '' && Number.isInteger(n) && n >= lo && n <= hi;
};

export function QuerySheet({ query, customerId, scope, onClose, onSaved }: { query: SourceQuery | null; customerId: string; scope: SourceQuery['scope'] | null; onClose: () => void; onSaved: (key: string) => void }) {
  const { sources, sourceMonitor: m, changeMonitor, testQuery, toast, me, customerOf } = useStore();
  const isNew = !query;
  const dss = m.dataSources.filter((d) => d.customerId === customerId || d.customerId === null);
  const groups = m.groups.filter((g) => g.customerId === customerId);
  const devices = sources.filter((s) => s.customerId === customerId);
  const [base] = useState<SourceQuery>(() => query ?? blankQuery(customerId, dss.find((d) => d.kind === 'Securonix')?.id ?? dss[0]?.id ?? '', scope ?? { kind: 'group', id: groups[0]?.id ?? '' }, me.name, Date.now()));
  const draftOf = (q: SourceQuery): QDraft => ({
    name: q.name,
    scopeKind: q.scope.kind,
    scopeId: q.scope.id,
    dataSourceId: q.dataSourceId,
    timeField: q.timeField,
    text: q.text,
    every: String(q.everyMin),
    missing: String(q.missingAfterMin),
    reminderEvery: String(q.reminderEveryMin),
    reminderMax: String(q.reminderMax),
    on: q.on,
    overrides: Object.fromEntries(Object.entries(q.overrides).map(([k, v]) => [k, String(v)])),
  });
  const [d, setD] = useState<QDraft>(() => {
    const x = draftOf(base);
    if (!isNew) return x;
    const ds = m.dataSources.find((y) => y.id === x.dataSourceId);
    const scoped = scopeIds(m, base).map((i) => sources.find((s) => s.id === i)!).filter(Boolean);
    const label = base.scope.kind === 'group' ? groups.find((g) => g.id === base.scope.id)?.name : scoped[0]?.host;
    return { ...x, name: label ? `${label} · newest log` : '', timeField: ds ? TIME_FIELDS[ds.kind][0].id : x.timeField, text: ds ? defaultQueryText(ds.kind, scoped, ds ? TIME_FIELDS[ds.kind][0].id : x.timeField, base.missingAfterMin) : '' };
  });
  const [tried, setTried] = useState(false);
  const [force, setForce] = useState<'real' | 'found' | 'none' | 'error'>('real');
  const [test, setTest] = useState<{ run: CheckRun; q: SourceQuery } | null>(null);
  const [testing, setTesting] = useState(false);
  const set = (p: Partial<QDraft>) => setD((x) => ({ ...x, ...p }));
  const ds = m.dataSources.find((x) => x.id === d.dataSourceId);
  const fields = ds ? TIME_FIELDS[ds.kind] : [];
  const scopedIds = d.scopeKind === 'group' ? (groups.find((g) => g.id === d.scopeId)?.sourceIds ?? []) : d.scopeId ? [d.scopeId] : [];
  const scoped = scopedIds.map((i) => sources.find((s) => s.id === i)).filter((s): s is NonNullable<typeof s> => !!s);
  const taken = m.queries.find((q) => q.id !== base.id && q.scope.kind === d.scopeKind && q.scope.id === d.scopeId);
  const badOverride = Object.entries(d.overrides).find(([, v]) => v.trim() && !intIn(v, 5, 10080));

  const errors = {
    name: d.name.trim() ? null : 'Enter a name',
    scope: !d.scopeId ? (d.scopeKind === 'group' ? 'Pick a group, or add one first' : 'Pick a device') : taken ? `"${taken.name}" already checks this ${d.scopeKind}. Edit that one instead.` : null,
    ds: ds ? null : 'Pick a data source',
    text: d.text.trim() ? null : 'Enter the query',
    every: intIn(d.every, 1, 1440) ? null : 'Whole minutes from 1 to 1440',
    missing: !intIn(d.missing, 5, 10080) ? 'Whole minutes from 5 to 10080' : Number(d.missing) < Number(d.every) ? 'Must be at least the check interval' : null,
    reminderEvery: intIn(d.reminderEvery, 0, 1440) ? null : 'Whole minutes from 0 to 1440 (0 turns reminders off)',
    reminderMax: intIn(d.reminderMax, 1, 100) ? null : 'From 1 to 100',
    overrides: badOverride ? 'Own values are whole minutes from 5 to 10080, or blank' : null,
  };
  const bad = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (tried && errors[k] ? <span className={ERR}>{errors[k]}</span> : undefined);
  const dirty = JSON.stringify(d) !== JSON.stringify(draftOf(base));

  const build = (): SourceQuery => ({
    ...base,
    id: base.id || 'draft',
    name: d.name.trim(),
    scope: { kind: d.scopeKind, id: d.scopeId },
    dataSourceId: d.dataSourceId,
    timeField: d.timeField,
    text: d.text.trim(),
    everyMin: Number(d.every) || CHECK_DEFAULTS.everyMin,
    missingAfterMin: Number(d.missing) || CHECK_DEFAULTS.missingAfterMin,
    reminderEveryMin: Number(d.reminderEvery) || 0,
    reminderMax: Number(d.reminderMax) || CHECK_DEFAULTS.reminderMax,
    on: d.on,
    overrides: Object.fromEntries(Object.entries(d.overrides).filter(([k, v]) => v.trim() && intIn(v, 5, 10080) && scopedIds.includes(k)).map(([k, v]) => [k, Number(v)])),
  });

  const runTest = () => {
    if (errors.scope && !taken) return setTried(true);
    if (errors.ds || errors.text) return setTried(true);
    setTesting(true);
    const q = build();
    /* A short wait, as a real query would take, so the answer reads as an answer. */
    window.setTimeout(() => {
      const run = testQuery(q, force === 'real' ? null : (force as Force));
      setTesting(false);
      if (run) setTest({ run, q });
    }, 500);
  };

  const save = () => {
    setTried(true);
    if (bad) {
      window.setTimeout(() => document.querySelector<HTMLElement>('.sheet-body [aria-invalid="true"]')?.focus(), 0);
      return;
    }
    const now = Date.now();
    const q: SourceQuery = { ...build(), id: isNew ? nextQueryId() : base.id, customerId, editedBy: me.name, editedAt: now, nextRunAt: isNew || !base.on ? now : Math.min(base.nextRunAt, now + Number(d.every) * 60_000) };
    const undo = changeMonitor((x) => ({ ...x, queries: isNew ? [...x.queries, q] : x.queries.map((y) => (y.id === q.id ? q : y)) }));
    toast(isNew ? `Added check ${q.name}. It runs every ${fmtMinutes(q.everyMin)}, starting now.` : `Saved check ${q.name}.`, undo);
    onSaved(q.scope.kind === 'group' ? `g:${q.scope.id}` : `q:${q.id}`);
    onClose();
  };

  const remove = () => {
    const undo = changeMonitor((x) => ({ ...x, queries: x.queries.filter((y) => y.id !== base.id), open: x.open.filter((o) => o.queryId !== base.id) }));
    toast(`Deleted check ${base.name}. Its alert history stays.`, undo);
    onClose();
  };

  return (
    <Sheet
      title={isNew ? 'Add check' : `Edit ${base.name}`}
      width={680}
      onClose={onClose}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {!isNew && (
            <Button variant="ghost" className="mr-auto text-bad hover:text-bad" onClick={remove}>
              <Trash2 {...ICON_SM} />
              Delete check
            </Button>
          )}
          {isNew && (
            <p className={cn('mr-auto min-w-0 flex-[1_1_200px] text-[13px] leading-5', tried && bad ? 'text-bad' : 'text-ink-2')} aria-live="polite">
              {tried && bad ? 'Some fields need fixing.' : `For ${customerOf(customerId).name}`}
            </p>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{isNew ? 'Add check' : 'Save'}</Button>
        </div>
      }
    >
      <FieldGroup className="gap-5 pt-4">
        <Field label="Name" hint={err('name')}>
          <Input value={d.name} aria-invalid={tried && !!errors.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
          <Field label="Checks">
            <Segmented
              label="Checks a group or one device"
              value={d.scopeKind}
              onChange={(v) => set({ scopeKind: v, scopeId: v === 'group' ? (groups[0]?.id ?? '') : (devices[0]?.id ?? ''), overrides: {} })}
              options={[
                { id: 'group', label: 'Device group' },
                { id: 'device', label: 'One device' },
              ]}
            />
          </Field>
          <Field label={d.scopeKind === 'group' ? 'Group' : 'Device'} hint={err('scope') ?? (scoped.length ? `${plural(scoped.length, 'device')}: ${scoped.map((s) => s.host).join(', ')}` : undefined)}>
            <NativeSelect wrapperClassName="w-full" value={d.scopeId} aria-invalid={tried && !!errors.scope} onChange={(e) => set({ scopeId: e.target.value, overrides: {} })}>
              <option value="" disabled>
                {d.scopeKind === 'group' ? 'Select group' : 'Select device'}
              </option>
              {(d.scopeKind === 'group' ? groups.map((g) => ({ id: g.id, label: g.name })) : devices.map((s) => ({ id: s.id, label: s.host }))).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Data source" hint={err('ds') ?? (ds ? <span className="font-mono">{ds.endpoint}</span> : undefined)}>
            <NativeSelect
              wrapperClassName="w-full"
              value={d.dataSourceId}
              aria-invalid={tried && !!errors.ds}
              onChange={(e) => {
                const next = m.dataSources.find((x) => x.id === e.target.value);
                set({ dataSourceId: e.target.value, timeField: next ? TIME_FIELDS[next.kind][0].id : d.timeField });
              }}
            >
              {dss.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.kind})
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Time field" hint="The newest value per device is its last log.">
            <NativeSelect wrapperClassName="w-full" value={d.timeField} onChange={(e) => set({ timeField: e.target.value })}>
              {fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field
          label="Query"
          hint={
            err('text') ?? (
              <>
                Returns the newest time per device.{' '}
                {ds && scoped.length > 0 && (
                  <button type="button" className="text-brand underline-offset-4 hover:underline" onClick={() => set({ text: defaultQueryText(ds.kind, scoped, d.timeField, Number(d.missing) || CHECK_DEFAULTS.missingAfterMin) })}>
                    Write the default query
                  </button>
                )}
              </>
            )
          }
        >
          <Textarea rows={6} className="font-mono text-xs leading-[18px]" spellCheck={false} value={d.text} aria-invalid={tried && !!errors.text} onChange={(e) => set({ text: e.target.value })} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Check every (min)" hint={err('every')}>
            <Input className="max-w-32 font-mono" inputMode="numeric" value={d.every} aria-invalid={tried && !!errors.every} onChange={(e) => set({ every: e.target.value })} />
          </Field>
          <Field label="Alert when no logs for (min)" hint={err('missing') ?? `${d.scopeKind === 'group' ? 'For the whole group. A device can have its own value below.' : 'For this device.'}`}>
            <Input className="max-w-32 font-mono" inputMode="numeric" value={d.missing} aria-invalid={tried && !!errors.missing} onChange={(e) => set({ missing: e.target.value })} />
          </Field>
        </div>
        {d.scopeKind === 'group' && scoped.length > 0 && (
          <Field label="Own value per device (min, optional)" hint={err('overrides') ?? 'Blank uses the group value. For a device that sends less often, e.g. a branch link.'}>
            <ul className="flex flex-col rounded-lg border">
              {scoped.map((s) => (
                <li key={s.id} className="flex items-center gap-3 border-b px-3 py-1.5 last:border-b-0">
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{s.host}</span>
                  <Input
                    aria-label={`Own value for ${s.host}, minutes`}
                    className="h-8 w-24 font-mono pointer-coarse:h-11"
                    inputMode="numeric"
                    placeholder={d.missing || '—'}
                    value={d.overrides[s.id] ?? ''}
                    aria-invalid={tried && !!(d.overrides[s.id] ?? '').trim() && !intIn(d.overrides[s.id], 5, 10080)}
                    onChange={(e) => set({ overrides: { ...d.overrides, [s.id]: e.target.value } })}
                  />
                </li>
              ))}
            </ul>
          </Field>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Remind every (min)" hint={err('reminderEvery') ?? '0 turns reminders off.'}>
            <Input className="max-w-32 font-mono" inputMode="numeric" value={d.reminderEvery} aria-invalid={tried && !!errors.reminderEvery} onChange={(e) => set({ reminderEvery: e.target.value })} />
          </Field>
          <Field label="Up to (reminders)" hint={err('reminderMax') ?? 'Reminders also stop when logs return, when the customer is marked as told, or when someone stops them.'}>
            <Input className="max-w-32 font-mono" inputMode="numeric" value={d.reminderMax} aria-invalid={tried && !!errors.reminderMax} onChange={(e) => set({ reminderMax: e.target.value })} />
          </Field>
        </div>
        <label className="inline-flex items-center gap-3 text-sm pointer-coarse:min-h-11">
          <Switch checked={d.on} onCheckedChange={(on) => set({ on })} />
          {d.on ? 'On: runs on schedule and sends alerts' : 'Paused: does not run or alert'}
        </label>

        <section className="flex flex-col gap-3 rounded-lg border p-3" aria-label="Test the query">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto text-sm leading-5 font-medium">Test the query</h3>
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={testing} onClick={runTest}>
              <FlaskConical {...ICON_SM} />
              {testing ? 'Running…' : 'Test now'}
            </Button>
          </div>
          <p className={NOTE}>Runs the query as written above against the data source now. A test never sends alerts.</p>
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed px-2 py-1.5">
            <span className="text-xs text-muted-foreground">Prototype only, answer as:</span>
            <Segmented
              label="Prototype: force the test answer"
              value={force}
              onChange={setForce}
              options={[
                { id: 'real', label: 'Real data' },
                { id: 'found', label: 'Logs found' },
                { id: 'none', label: 'No logs' },
                { id: 'error', label: 'No connection' },
              ]}
            />
          </div>
          {test && <RunResult run={test.run} q={test.q} m={m} test />}
        </section>
      </FieldGroup>
    </Sheet>
  );
}

/* ---------- Alert channels ---------- */

const KIND_ICON: Record<AlertChannelKind, typeof Mail> = { email: Mail, teams: MessageSquare, webhook: Webhook };

/* A message as it would go out now, about a real device: the first one missing, or any watched one. */
function sampleMessage(m: SourceMonitor, sources: ReturnType<typeof useStore>['sources'], nameOf: (id: string) => string, kind: LogAlertKind, now: number) {
  const open = m.open[0];
  const q = (open && m.queries.find((x) => x.id === open.queryId)) ?? m.queries[0];
  const s = sources.find((x) => x.id === (open?.sourceId ?? scopeIds(m, q)[0])) ?? sources[0];
  const group = q?.scope.kind === 'group' ? (m.groups.find((g) => g.id === q.scope.id) ?? null) : null;
  const last = open?.lastLogAt ?? now - (limitOf(q, s.id) + 14) * 60_000;
  return alertMessage({
    kind,
    s,
    customer: nameOf(s.customerId),
    q,
    group,
    dataSource: m.dataSources.find((d) => d.id === q.dataSourceId)?.name ?? '',
    at: now,
    lastLogAt: kind === 'recovery' ? now - 60_000 : last,
    reminder: Math.max(1, (open?.reminders ?? 0) + 1),
    openedAt: kind === 'recovery' ? (open?.openedAt ?? now - 3 * 3_600_000) : null,
    reminders: open?.reminders ?? 2,
  });
}

type CDraft = { kind: AlertChannelKind; name: string; target: string; types: Record<LogAlertKind, boolean> };

export function ChannelSheet({ onClose }: { onClose: () => void }) {
  const { sourceMonitor: m, changeMonitor, testChannel, toast, can } = useStore();
  const canManage = can('sources', 'manage');
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const channels = m.channels;
  const setTypes = (c: AlertChannel, kind: LogAlertKind, on: boolean) => changeMonitor((x) => ({ ...x, channels: x.channels.map((y) => (y.id === c.id ? { ...y, types: { ...y.types, [kind]: on } } : y)) }));

  return (
    <Sheet title="Alert channels" width={760} onClose={onClose} footer={<Button variant="ghost" className="ml-auto" onClick={onClose}>Close</Button>}>
      <p className="pt-3 text-[13px] leading-5 text-ink-2">Where log checks send their three messages. Every destination picks which messages it gets. Changes apply at once and can be undone from the toast.</p>
      <dl className="grid grid-cols-1 gap-2 rounded-lg border p-3 sm:grid-cols-3">
        {ALERT_KINDS.map((k) => {
          const to = channels.filter((c) => c.on && c.types[k]);
          return (
            <div key={k} className="min-w-0">
              <dt className="text-xs leading-[18px] text-muted-foreground">{ALERT_KIND_LABEL[k]}</dt>
              <dd className={cn('truncate text-[13px] leading-5', !to.length && 'text-bad')} title={to.map((c) => c.name).join(', ')}>
                {to.length ? `${plural(to.length, 'destination')}: ${to.map((c) => c.name).join(', ')}` : 'Not sent anywhere'}
              </dd>
            </div>
          );
        })}
      </dl>

      <ul className="flex flex-col gap-3">
        {channels.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <ChannelForm
                channel={c}
                onCancel={() => setEditing(null)}
                onSave={(x) => {
                  const undo = changeMonitor((mm) => ({ ...mm, channels: mm.channels.map((y) => (y.id === c.id ? { ...y, ...x } : y)) }));
                  toast(`Saved ${x.name}.`, undo);
                  setEditing(null);
                }}
              />
            </li>
          ) : (
            <li key={c.id}>
              <ChannelCard
                c={c}
                canManage={canManage}
                onToggle={(on) => {
                  const undo = changeMonitor((x) => ({ ...x, channels: x.channels.map((y) => (y.id === c.id ? { ...y, on } : y)) }));
                  toast(on ? `${c.name} is on.` : `${c.name} is off. It gets no log-check messages.`, undo);
                }}
                onType={(k, on) => setTypes(c, k, on)}
                onEdit={() => setEditing(c.id)}
                onRemove={() => {
                  const undo = changeMonitor((x) => ({ ...x, channels: x.channels.filter((y) => y.id !== c.id) }));
                  toast(`Removed ${c.name}.`, undo);
                }}
                onTest={(k) => testChannel(c, k)}
              />
            </li>
          ),
        )}
      </ul>
      {canManage &&
        (editing === 'new' ? (
          <ChannelForm
            channel={null}
            onCancel={() => setEditing(null)}
            onSave={(x) => {
              const c: AlertChannel = { id: nextChannelId(), on: true, lastTest: null, ...x };
              const undo = changeMonitor((mm) => ({ ...mm, channels: [...mm.channels, c] }));
              toast(`Added ${c.name}. Send a test to check it.`, undo);
              setEditing(null);
            }}
          />
        ) : (
          <Button variant="outline" className="self-start pointer-coarse:min-h-11" onClick={() => setEditing('new')}>
            <Plus {...ICON_SM} />
            Add destination
          </Button>
        ))}
      {!canManage && <p className={NOTE}>View only. Setting up channels needs Manage on Log sources.</p>}
    </Sheet>
  );
}

function ChannelCard({
  c,
  canManage,
  onToggle,
  onType,
  onEdit,
  onRemove,
  onTest,
}: {
  c: AlertChannel;
  canManage: boolean;
  onToggle: (on: boolean) => void;
  onType: (k: LogAlertKind, on: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
  onTest: (k: LogAlertKind) => LogAlertDelivery | null;
}) {
  const { sourceMonitor: m, sources, customerOf } = useStore();
  const [testKind, setTestKind] = useState<LogAlertKind>('missing');
  const [result, setResult] = useState<{ kind: LogAlertKind; text: string; d: LogAlertDelivery; at: number } | null>(null);
  const [sending, setSending] = useState(false);
  const Icon = KIND_ICON[c.kind];
  const now = Date.now();
  const preview = renderFor(c, sampleMessage(m, sources, (id) => customerOf(id).name, testKind, now), testKind, now);

  const send = () => {
    setSending(true);
    window.setTimeout(() => {
      const d = onTest(testKind);
      setSending(false);
      if (d) setResult({ kind: testKind, text: preview, d, at: Date.now() });
    }, 600);
  };

  return (
    <div className={cn('flex flex-col gap-3 rounded-lg border p-3', !c.on && 'bg-surface-2')}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-8 flex-none place-items-center rounded-md bg-raised text-ink-2">
          <Icon {...ICON_SM} />
        </span>
        <div className="min-w-0 flex-[1_1_220px]">
          <div className="flex flex-wrap items-center gap-x-2 text-sm leading-5 font-medium">
            {c.name}
            <span className="text-xs font-normal text-muted-foreground">{CHANNEL_KIND_LABEL[c.kind]}</span>
          </div>
          <div className="truncate font-mono text-xs leading-[18px] text-ink-2" title={c.target}>
            {c.target}
          </div>
        </div>
        <div className="flex flex-none items-center gap-1">
          <label className="mr-1 inline-flex items-center gap-2 text-[13px] text-ink-2 pointer-coarse:min-h-11">
            <Switch checked={c.on} disabled={!canManage} onCheckedChange={onToggle} aria-label={`${c.name} on`} />
            {c.on ? 'On' : 'Off'}
          </label>
          {canManage && (
            <>
              <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label={`Edit ${c.name}`} title="Edit" onClick={onEdit}>
                <Pencil />
              </Button>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Remove ${c.name}`} title="Remove" onClick={onRemove}>
                <Trash2 />
              </Button>
            </>
          )}
        </div>
      </div>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-1">
        <legend className="sr-only">Messages {c.name} gets</legend>
        {ALERT_KINDS.map((k) => (
          <label key={k} className="inline-flex items-center gap-2 text-[13px] pointer-coarse:min-h-11">
            <Checkbox checked={c.types[k]} disabled={!canManage} onCheckedChange={(v) => onType(k, v === true)} />
            {ALERT_KIND_LABEL[k]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <span className="text-xs text-muted-foreground">Send a test</span>
        <Segmented label={`Test message for ${c.name}`} value={testKind} onChange={(k) => setTestKind(k)} options={ALERT_KINDS.map((k) => ({ id: k, label: ALERT_KIND_LABEL[k] }))} />
        {canManage && (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={sending} onClick={send}>
            <Send {...ICON_SM} />
            {sending ? 'Sending…' : 'Send test'}
          </Button>
        )}
        {c.lastTest && !result && (
          <span className={cn('text-xs', c.lastTest.ok ? 'text-ink-2' : 'text-bad')}>
            Last test {fmtDateTime(c.lastTest.at)} · {c.lastTest.ok ? 'delivered' : 'failed'}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="text-xs text-muted-foreground">{result ? `Sent at ${fmtDateTime(result.at)}, exactly this:` : 'What this destination would get:'}</div>
        <pre className="max-h-56 overflow-auto rounded-md border bg-surface-2 px-3 py-2 font-mono text-xs leading-[18px] whitespace-pre-wrap">{result?.text ?? preview}</pre>
        {result && (
          <p className={cn('text-[13px] leading-5', result.d.ok ? 'text-ok' : 'text-bad')} role="status">
            {result.d.ok ? 'Delivered' : 'Not delivered'}: <span className="font-mono">{result.d.detail}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function ChannelForm({ channel, onCancel, onSave }: { channel: AlertChannel | null; onCancel: () => void; onSave: (x: CDraft) => void }) {
  const [d, setD] = useState<CDraft>(() => (channel ? { kind: channel.kind, name: channel.name, target: channel.target, types: channel.types } : { kind: 'email', name: '', target: '', types: { missing: true, reminder: true, recovery: true } }));
  const [tried, setTried] = useState(false);
  const [check, setCheck] = useState<LogAlertDelivery | null>(null);
  const problem = targetProblem(d.kind, d.target);
  const errors = { name: d.name.trim() ? null : 'Enter a name', target: problem };
  const bad = Object.values(errors).some(Boolean);
  const set = (p: Partial<CDraft>) => {
    setD((x) => ({ ...x, ...p }));
    setCheck(null);
  };
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!bad) onSave({ ...d, name: d.name.trim(), target: d.target.trim() });
      }}
    >
      <h3 className="text-sm font-medium">{channel ? `Edit ${channel.name}` : 'Add destination'}</h3>
      <Field label="Kind">
        <Segmented
          label="Destination kind"
          value={d.kind}
          onChange={(kind) => set({ kind, target: '' })}
          options={[
            { id: 'email', label: 'Email' },
            { id: 'teams', label: 'Microsoft Teams' },
            { id: 'webhook', label: 'Other system' },
          ]}
        />
      </Field>
      <Field label="Name" hint={tried && errors.name ? <span className={ERR}>{errors.name}</span> : undefined}>
        <Input value={d.name} aria-invalid={tried && !!errors.name} placeholder={d.kind === 'email' ? 'e.g. SOC shift mailbox' : d.kind === 'teams' ? 'e.g. SOC · Log source alerts' : 'e.g. Service desk'} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field
        label={d.kind === 'email' ? 'Email addresses' : 'Webhook URL'}
        hint={
          tried && errors.target ? (
            <span className={ERR}>{errors.target}</span>
          ) : d.kind === 'email' ? (
            'Separate with commas.'
          ) : d.kind === 'teams' ? (
            'In Teams: channel ⋯ › Workflows › "Post to a channel when a webhook request is received". Paste the URL it gives.'
          ) : (
            'Gets a JSON POST with type, sent_at, title and text, e.g. for a ticketing system or a LINE relay.'
          )
        }
      >
        {d.kind === 'email' ? (
          <Textarea rows={2} className="font-mono text-[13px]" value={d.target} aria-invalid={tried && !!errors.target} onChange={(e) => set({ target: e.target.value })} />
        ) : (
          <Input className="font-mono text-[13px]" value={d.target} aria-invalid={tried && !!errors.target} placeholder="https://" onChange={(e) => set({ target: e.target.value })} />
        )}
      </Field>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-1">
        <legend className="mb-1 text-[13px] text-ink-2">Gets</legend>
        {ALERT_KINDS.map((k) => (
          <label key={k} className="inline-flex items-center gap-2 text-[13px] pointer-coarse:min-h-11">
            <Checkbox checked={d.types[k]} onCheckedChange={(v) => set({ types: { ...d.types, [k]: v === true } })} />
            {ALERT_KIND_LABEL[k]}
          </label>
        ))}
      </fieldset>
      {check && (
        <p className={cn('text-[13px]', check.ok ? 'text-ok' : 'text-bad')} role="status">
          {check.ok ? 'Reachable' : 'Not reachable'}: <span className="font-mono">{check.detail}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="pointer-coarse:min-h-11">
          {channel ? 'Save' : 'Add destination'}
        </Button>
        <Button type="button" variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={!!problem} onClick={() => setCheck(deliver({ id: 'check', on: true, lastTest: null, ...d }))}>
          Check connection
        </Button>
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
