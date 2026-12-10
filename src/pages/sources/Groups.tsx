import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, BellOff, CheckCircle2, ChevronDown, ChevronRight, FlaskConical, Pencil, Play, Plus, PlugZap, Trash2, XCircle } from 'lucide-react';
import { fmtDateTime, fmtMinutes, fmtTime, plural } from '../../lib';
import { useStore } from '../../store';
import { ALERT_KIND_LABEL, CHANNEL_KIND_LABEL, DEVICE_ID_FIELDS, deviceIdOf, isMissing, limitOf, OUTCOME_LABEL, reminderState, scopeIds, SIMULATE_LABEL, type Simulate } from '../../sourceChecks';
import { ICON, ICON_SM, Pill, type Tone } from '../../ui';
import type { CheckRun, LogAlert, LogSource, OpenLogAlert, SourceGroup, SourceMonitor, SourceQuery } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Fact, LINK, NOTE, Section } from '../parts';
import { agoText } from './model';

/* Groups and checks: devices watched together, the query that asks the data source for each one's newest log, and
   the messages it sent. A stopped device is named in the group's list, in its own row, and in each message. */

/* ---------- What the page reads ---------- */

export type Watch = { key: string; kind: 'group'; group: SourceGroup; query: SourceQuery | null } | { key: string; kind: 'device'; query: SourceQuery; source: LogSource };

export type DeviceState = 'missing' | 'ok' | 'unknown' | 'unchecked' | 'off';
export const DEVICE_STATE: Record<DeviceState, { label: string; tone: Tone }> = {
  missing: { label: 'Logs missing', tone: 'red' },
  ok: { label: 'Receiving', tone: 'green' },
  unknown: { label: 'Unknown, check failing', tone: 'amber' },
  unchecked: { label: 'Not checked yet', tone: 'gray' },
  off: { label: 'Not monitored', tone: 'gray' },
};

export interface DeviceRow {
  s: LogSource;
  state: DeviceState;
  lastLogAt: number | null;
  events: number;
  open: OpenLogAlert | null;
  limit: number;
}

export function deviceRows(m: SourceMonitor, q: SourceQuery | null, ids: string[], sources: LogSource[]): DeviceRow[] {
  const order: Record<DeviceState, number> = { missing: 0, unknown: 1, unchecked: 2, ok: 3, off: 4 };
  return ids
    .map((id) => sources.find((s) => s.id === id))
    .filter((s): s is LogSource => !!s)
    .map((s): DeviceRow => {
      const open = q ? (m.open.find((o) => o.sourceId === s.id && o.queryId === q.id) ?? null) : null;
      const run = q?.lastRun ?? null;
      const d = run?.devices.find((x) => x.sourceId === s.id);
      const limit = q ? limitOf(q, s.id) : 0;
      const state: DeviceState = !s.watch
        ? 'off'
        : !q || !run
          ? 'unchecked'
          : run.outcome === 'error'
            ? 'unknown'
            : !d
              ? 'unchecked'
              : open || isMissing(q, s, d.lastLogAt, run.at)
                ? 'missing'
                : 'ok';
      return { s, state, lastLogAt: d?.lastLogAt ?? open?.lastLogAt ?? null, events: d?.events ?? 0, open, limit };
    })
    .sort((a, z) => order[a.state] - order[z.state] || a.s.host.localeCompare(z.s.host));
}

export function watchesOf(m: SourceMonitor, sources: LogSource[], inView: (customerId: string) => boolean): Watch[] {
  const groups = m.groups
    .filter((g) => inView(g.customerId))
    .map((group): Watch => ({ key: `g:${group.id}`, kind: 'group', group, query: m.queries.find((q) => q.scope.kind === 'group' && q.scope.id === group.id) ?? null }));
  const devices = m.queries
    .filter((q) => q.scope.kind === 'device' && inView(q.customerId))
    .flatMap((query): Watch[] => {
      const source = sources.find((s) => s.id === query.scope.id);
      return source ? [{ key: `q:${query.id}`, kind: 'device', query, source }] : [];
    });
  return [...groups, ...devices];
}

export function watchHealth(m: SourceMonitor, w: Watch, sources: LogSource[]) {
  const ids = w.kind === 'group' ? w.group.sourceIds : [w.source.id];
  const rows = deviceRows(m, w.query, ids, sources);
  const missing = rows.filter((r) => r.state === 'missing');
  const failing = w.query?.lastRun?.outcome === 'error';
  const watched = rows.filter((r) => r.state !== 'off').length;
  const tone: Tone = missing.length ? 'red' : failing ? 'amber' : !w.query || !w.query.lastRun ? 'gray' : 'green';
  const text = !w.query
    ? 'No check yet'
    : failing
      ? 'Check failing'
      : missing.length
        ? w.kind === 'device'
          ? 'Logs missing'
          : `${missing.length} of ${watched} missing`
        : !w.query.lastRun
          ? 'Not checked yet'
          : w.kind === 'device'
            ? 'Receiving'
            : `All ${watched} receiving`;
  return { rows, missing, failing, tone, text };
}

/* ---------- The list ---------- */

export function WatchLine({ w, m, sources, customer, on, now, onOpen }: { w: Watch; m: SourceMonitor; sources: LogSource[]; customer: string; on: boolean; now: number; onOpen: () => void }) {
  const h = watchHealth(m, w, sources);
  const run = w.query?.lastRun;
  const ds = w.query ? m.dataSources.find((d) => d.id === w.query!.dataSourceId) : null;
  return (
    <button
      type="button"
      id={`watch-${w.key}`}
      onClick={onOpen}
      aria-current={on ? 'true' : undefined}
      className={cn('flex w-full flex-col gap-0.5 border-b px-4 py-2.5 text-left transition-colors hover:bg-surface-2 pointer-coarse:min-h-11', on && 'picked bg-picked text-foreground hover:bg-picked')}
    >
      <span className="flex items-center gap-2">
        <span className={cn('min-w-0 flex-1 truncate text-sm leading-5 font-medium', w.kind === 'device' && 'font-mono')}>{w.kind === 'group' ? w.group.name : w.source.host}</span>
        <span className="max-w-[45%] flex-none truncate text-xs text-ink-2" title={customer}>
          {customer}
        </span>
      </span>
      <span className="flex items-center gap-2 text-xs leading-[18px]">
        <Pill tone={h.tone} className="font-normal text-ink-2">
          {h.text}
        </Pill>
        <span className="ml-auto flex-none text-ink-2">{w.kind === 'group' ? plural(w.group.sourceIds.length, 'device') : 'Single device'}</span>
      </span>
      {h.missing.length > 0 && w.kind === 'group' && (
        <span className="truncate font-mono text-xs leading-[18px] text-bad" title={h.missing.map((r) => r.s.host).join(', ')}>
          {h.missing.map((r) => r.s.host).join(', ')}
        </span>
      )}
      <span className="truncate text-xs leading-[18px] text-muted-foreground">
        {!w.query ? 'Add a check to start watching this group' : run ? `Checked ${agoText(fmtAgeShort(now - run.at))} · every ${fmtMinutes(w.query.everyMin)} · ${ds?.name ?? ''}` : `First check ${fmtTime(w.query.nextRunAt)}`}
      </span>
    </button>
  );
}

/* A time today reads as a clock; anything older carries its date. */
const when = (t: number, now: number) => (now - t < 18 * 3_600_000 ? fmtTime(t) : fmtDateTime(t));

const fmtAgeShort = (ms: number) => (ms < 60_000 ? '0 min' : fmtMinutes(Math.round(ms / 60_000)));

/* ---------- One group or single-device check ---------- */

export interface WatchActions {
  editGroup?: () => void;
  removeGroup?: () => void;
  addCheck?: () => void;
  editCheck?: (q: SourceQuery) => void;
  run?: (q: SourceQuery) => void;
  simulate?: (s: LogSource, what: Simulate) => void;
  stopReminders?: (s: LogSource, q: SourceQuery) => void;
  openSource: (s: LogSource) => void;
}

export function WatchBoard({ w, now, act, onBack }: { w: Watch; now: number; act: WatchActions; onBack: () => void }) {
  const { sourceMonitor: m, sources, customerOf } = useStore();
  const [picked, setPicked] = useState<string | null>(null);
  const h = watchHealth(m, w, sources);
  const q = w.query;
  const customer = customerOf(w.kind === 'group' ? w.group.customerId : w.source.customerId);
  const run = q?.lastRun ?? null;
  const alerts = q ? m.alerts.filter((a) => a.queryId === q.id) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button variant="ghost" size="sm" className="mt-3 ml-2 hidden self-start text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
        <ArrowLeft {...ICON} />
        Back to groups
      </Button>
      <header className="flex flex-none flex-wrap items-start gap-x-6 gap-y-3 border-b px-4 py-3">
        <div className="min-w-0 flex-[1_1_300px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-ink-2">
            <Pill tone={h.tone}>{h.text}</Pill>
            <span>{w.kind === 'group' ? `Device group · ${plural(w.group.sourceIds.length, 'device')}` : 'Single-device check'}</span>
          </div>
          <h2 className={cn('mt-1.5 text-[22px] leading-8 break-words', w.kind === 'device' && 'font-mono break-all')}>{w.kind === 'group' ? w.group.name : w.source.host}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-2">
            {customer.name}
            {w.kind === 'group' && (
              <>
                {' '}
                · created by {w.group.createdBy} · <span className="font-mono">{fmtDateTime(w.group.createdAt)}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2 max-md:w-full max-md:[&>*]:flex-1">
          {q && act.run && (
            <Button className="pointer-coarse:min-h-11" onClick={() => act.run!(q)}>
              <Play {...ICON_SM} />
              Run check now
            </Button>
          )}
          {!q && act.addCheck && (
            <Button className="pointer-coarse:min-h-11" onClick={act.addCheck}>
              <Plus {...ICON_SM} />
              Add check
            </Button>
          )}
          {w.kind === 'group' && act.editGroup && (
            <Button variant="outline" className="pointer-coarse:min-h-11" onClick={act.editGroup}>
              <Pencil {...ICON_SM} />
              Edit group
            </Button>
          )}
          {w.kind === 'group' && act.removeGroup && (
            <Button variant="ghost" size="icon" className="flex-none! text-muted-foreground pointer-coarse:size-11" aria-label={`Delete group ${w.group.name}`} title="Delete group" onClick={act.removeGroup}>
              <Trash2 {...ICON} />
            </Button>
          )}
        </div>
      </header>

      <div className="@container min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
        <section className="flex flex-col gap-3 border-b p-4">
          <HealthBanner h={h} q={q} now={now} />
        </section>

        <Section title={w.kind === 'group' ? 'Devices in this group' : 'Device'} aside={`Device ID binds on ${DEVICE_ID_FIELDS}`}>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {h.rows.map((r) => (
              <li key={r.s.id} className="border-b last:border-b-0">
                <DeviceLine r={r} q={q} now={now} open={picked === r.s.id} onToggle={() => setPicked(picked === r.s.id ? null : r.s.id)} />
                {picked === r.s.id && <DevicePanel r={r} q={q} now={now} alerts={alerts.filter((a) => a.sourceId === r.s.id)} act={act} />}
              </li>
            ))}
          </ul>
          <p className={cn(NOTE, 'mt-2')}>Default until the customer confirms which device ID their data source uses. Tap a device for its alerts and the prototype's simulate controls.</p>
        </Section>

        <Section title="Check" aside={q ? (q.on ? undefined : 'Paused') : undefined}>
          {q ? (
            <CheckCard q={q} m={m} run={run} now={now} onEdit={act.editCheck ? () => act.editCheck!(q) : undefined} />
          ) : (
            <p className="text-sm leading-[22px] text-ink-2">
              No check yet, so nothing tells the SOC when a device in this group stops sending.
              {act.addCheck && (
                <>
                  {' '}
                  <button type="button" className={LINK} onClick={act.addCheck}>
                    Add a check
                  </button>
                  .
                </>
              )}
            </p>
          )}
        </Section>

        <Section title="Alerts sent" aside={alerts.length ? `${plural(alerts.length, 'entry', 'entries')}, newest first` : undefined}>
          <AlertList alerts={alerts} sources={sources} empty="No alerts yet. Missing, reminder and logs-back messages appear here with where they went." />
        </Section>
      </div>
    </div>
  );
}

function HealthBanner({ h, q, now }: { h: ReturnType<typeof watchHealth>; q: SourceQuery | null; now: number }) {
  const run = q?.lastRun;
  if (q && run?.outcome === 'error')
    return (
      <Alert variant="warning">
        <PlugZap />
        <AlertTitle>The check could not connect at {fmtTime(run.at)}</AlertTitle>
        <AlertDescription>
          <p>{run.error}</p>
          <p>Until it connects again, nothing is known about these devices and no missing-log alert can be sent. This is not the same as logs missing.</p>
        </AlertDescription>
      </Alert>
    );
  if (h.missing.length)
    return (
      <Alert className="border-transparent bg-bad-wash text-foreground [&>svg]:text-bad">
        <AlertTriangle />
        <AlertTitle>{h.missing.length === 1 ? `${h.missing[0].s.host} stopped sending` : `${plural(h.missing.length, 'device')} stopped sending`}</AlertTitle>
        <AlertDescription className="text-ink-2">
          <ul className="flex flex-col gap-0.5">
            {h.missing.map((r) => (
              <li key={r.s.id}>
                <span className="font-mono font-medium text-foreground">{r.s.host}</span>: {r.lastLogAt === null ? 'never sent' : <>last log <span className="font-mono">{fmtDateTime(r.lastLogAt)}</span>, {fmtMinutes(Math.round((now - r.lastLogAt) / 60_000))} ago</>}
                {r.open && q && (
                  <>
                    {' '}
                    · alert sent {when(r.open.openedAt, now)}
                    {r.open.reminders > 0 && `, ${plural(r.open.reminders, 'reminder')}`} · {reminderState(r.open, q, r.s).text}
                  </>
                )}
              </li>
            ))}
          </ul>
        </AlertDescription>
      </Alert>
    );
  if (!q) return <p className="text-sm leading-[22px] text-ink-2">Not watched by a check.</p>;
  if (!run) return <p className="text-sm leading-[22px]">First check at <span className="font-mono">{fmtTime(q.nextRunAt)}</span>.</p>;
  return (
    <p className="text-sm leading-[22px]">
      Every device sent logs inside its threshold at the last check, <span className="font-mono">{fmtTime(run.at)}</span>. Next check <span className="font-mono">{fmtTime(q.nextRunAt)}</span>.
    </p>
  );
}

function DeviceLine({ r, q, now, open, onToggle }: { r: DeviceRow; q: SourceQuery | null; now: number; open: boolean; onToggle: () => void }) {
  const st = DEVICE_STATE[r.state];
  const own = q && q.overrides[r.s.id] !== undefined;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn('grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-3 py-2 text-left hover:bg-surface-2 @[620px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] pointer-coarse:min-h-11', r.state === 'missing' && 'bg-bad-wash/60')}
    >
      <span className="min-w-0">
        <span className="block truncate font-mono text-[13px] leading-5 font-medium">{r.s.host}</span>
        <span className="block truncate font-mono text-xs leading-[18px] text-muted-foreground" title="Device ID">
          {deviceIdOf(r.s)}
        </span>
      </span>
      <span className="flex items-center gap-2 justify-self-end @[620px]:order-none @[620px]:justify-self-start">
        <Pill tone={st.tone}>{st.label}</Pill>
      </span>
      <span className="col-span-2 min-w-0 text-xs leading-[18px] text-ink-2 @[620px]:col-span-1">
        {r.state === 'off' ? (
          'Not checked while not monitored'
        ) : r.state === 'unknown' ? (
          'Last log not known while the check fails'
        ) : r.lastLogAt === null ? (
          r.state === 'unchecked' ? '—' : 'No log ever received'
        ) : (
          <>
            Last log <span className="font-mono">{fmtDateTime(r.lastLogAt)}</span>
            {now - r.lastLogAt > 5 * 60_000 && <> · {fmtMinutes(Math.round((now - r.lastLogAt) / 60_000))} ago</>}
          </>
        )}
        {q && r.state !== 'off' && (
          <span className="block text-muted-foreground">
            Alert after {fmtMinutes(r.limit)}
            {own ? ' · own value' : ''}
            {r.open ? ` · alert open since ${when(r.open.openedAt, now)}` : ''}
          </span>
        )}
      </span>
      <span className="hidden text-muted-foreground @[620px]:block">{open ? <ChevronDown {...ICON_SM} /> : <ChevronRight {...ICON_SM} />}</span>
    </button>
  );
}

function DevicePanel({ r, q, now, alerts, act }: { r: DeviceRow; q: SourceQuery | null; now: number; alerts: LogAlert[]; act: WatchActions }) {
  const rem = r.open && q ? reminderState(r.open, q, r.s) : null;
  return (
    <div className="flex flex-col gap-3 border-t bg-surface-2/50 px-3 py-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 @[560px]:grid-cols-4">
        <Fact label="Device ID" mono>
          {deviceIdOf(r.s)}
        </Fact>
        <Fact label="IP" mono>
          {r.s.ip}
        </Fact>
        <Fact label="Events in window" mono>
          {r.state === 'off' || r.state === 'unchecked' ? null : r.events.toLocaleString('en-US')}
        </Fact>
        <Fact label="Reminders">{rem ? rem.text : r.state === 'missing' ? 'Waiting for the next check' : 'None open'}</Fact>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => act.openSource(r.s)}>
          Open device
        </Button>
        {r.open && q && rem?.going && act.stopReminders && (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => act.stopReminders!(r.s, q)}>
            <BellOff {...ICON_SM} />
            Stop reminders
          </Button>
        )}
        {act.simulate && <SimulateMenu s={r.s} open={!!r.open} onPick={(what) => act.simulate!(r.s, what)} />}
      </div>
      <div>
        <h4 className="mb-1.5 text-[13px] leading-5 font-medium">Alerts for this device</h4>
        <AlertList alerts={alerts} sources={[r.s]} compact empty={`No alerts for ${r.s.host} yet.`} now={now} />
      </div>
    </div>
  );
}

/* Prototype only: what the device sends changes now, and its checks run at once, as the schedule would. */
export function SimulateMenu({ s, open, onPick, size = 'sm' }: { s: LogSource; open: boolean; onPick: (what: Simulate) => void; size?: 'sm' | 'default' }) {
  const stopped = s.stoppedAt !== null || s.firstSeenAt === null;
  const items: Simulate[] = stopped ? (open ? ['remind', 'return'] : ['stop-past', 'return']) : ['stop-now', 'stop-past'];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={size} className="border-dashed pointer-coarse:min-h-11">
          <FlaskConical {...ICON_SM} />
          Simulate
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Prototype only. Changes {s.host} now, then runs its checks.</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.map((what) => (
          <DropdownMenuItem key={what} onSelect={() => onPick(what)} className="pointer-coarse:min-h-11">
            {SIMULATE_LABEL[what]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------- The check ---------- */

export function CheckCard({ q, m, run, now, onEdit }: { q: SourceQuery; m: SourceMonitor; run: CheckRun | null; now: number; onEdit?: () => void }) {
  const ds = m.dataSources.find((d) => d.id === q.dataSourceId);
  const own = Object.keys(q.overrides).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm leading-5 font-medium">{q.name}</span>
        {!q.on && <Pill tone="gray">Paused</Pill>}
        {onEdit && (
          <Button variant="link" size="inline" className="ml-auto text-[13px] pointer-coarse:min-h-11" onClick={onEdit}>
            <Pencil {...ICON_SM} />
            Edit check
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @[560px]:grid-cols-4">
        <Fact label="Data source">
          {ds?.name ?? 'Removed'}
          {ds && <span className="block truncate font-mono text-xs text-muted-foreground">{ds.endpoint}</span>}
        </Fact>
        <Fact label="Runs">
          Every {fmtMinutes(q.everyMin)}
          <span className="block text-xs text-muted-foreground">
            {q.on ? (
              <>
                Next <span className="font-mono">{fmtTime(q.nextRunAt)}</span>
                {q.nextRunAt > now && ` · in ${fmtMinutes(Math.max(1, Math.round((q.nextRunAt - now) / 60_000)))}`}
              </>
            ) : (
              'Paused'
            )}
          </span>
        </Fact>
        <Fact label="Alert when no logs for">
          {fmtMinutes(q.missingAfterMin)}
          {own > 0 && <span className="block text-xs text-muted-foreground">{plural(own, 'device')} with an own value</span>}
        </Fact>
        <Fact label="Reminders">{q.reminderEveryMin > 0 ? `Every ${fmtMinutes(q.reminderEveryMin)}, up to ${q.reminderMax}` : 'Off'}</Fact>
      </dl>
      <div>
        <div className="mb-1 flex items-baseline gap-2 text-xs leading-[18px] text-muted-foreground">
          Query · time field <span className="font-mono text-ink-2">{q.timeField}</span>
        </div>
        <pre className="max-h-40 overflow-auto rounded-md border bg-surface-2 px-3 py-2 font-mono text-xs leading-[18px] whitespace-pre-wrap text-ink-2">{q.text}</pre>
      </div>
      <div>
        <div className="mb-1 text-xs leading-[18px] text-muted-foreground">Last run</div>
        {run ? <RunResult run={run} q={q} m={m} /> : <p className="text-[13px] text-ink-2">Not run yet.</p>}
      </div>
    </div>
  );
}

/* The three answers a run can give, each in its own colour and words: found, none, could not connect. */
export function RunResult({ run, q, m, test }: { run: CheckRun; q: SourceQuery; m: Pick<SourceMonitor, 'groups'>; test?: boolean }) {
  const { sources } = useStore();
  const missing = run.devices.filter((d) => {
    const s = sources.find((x) => x.id === d.sourceId);
    return s ? isMissing(q, s, d.lastLogAt, run.at) : false;
  });
  const total = scopeIds(m, q).length;
  const meta = (
    <span className="font-mono text-xs text-ink-2">
      {fmtTime(run.at, true)} · {run.ms >= 10_000 ? '10 s timeout' : `${run.ms} ms`} · {run.by}
    </span>
  );
  const box =
    run.outcome === 'found'
      ? { icon: <CheckCircle2 />, cls: 'border-transparent bg-ok-wash text-foreground [&>svg]:text-ok', title: `${OUTCOME_LABEL.found}: ${run.devices.length === 1 ? 'the device sent' : `all ${run.devices.length} devices sent`} inside the threshold` }
      : run.outcome === 'none'
        ? { icon: <XCircle />, cls: 'border-transparent bg-bad-wash text-foreground [&>svg]:text-bad', title: `${OUTCOME_LABEL.none}: ${missing.length} of ${plural(run.devices.length, 'device')} ${missing.length === 1 ? 'has' : 'have'} no logs inside the threshold` }
        : { icon: <PlugZap />, cls: 'border-transparent bg-warn-wash text-foreground [&>svg]:text-warn', title: `${OUTCOME_LABEL.error}: the query did not run` };
  return (
    <Alert className={box.cls} data-outcome={run.outcome}>
      {box.icon}
      <AlertTitle className="flex flex-wrap items-baseline gap-x-3">
        <span>{box.title}</span>
        {meta}
      </AlertTitle>
      <AlertDescription className="text-ink-2">
        {run.outcome === 'error' ? (
          <p>
            {run.error} {test ? 'A scheduled run like this logs the failure and sends no missing-log alert.' : 'No missing-log alert was sent: nothing is known about the devices.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {run.devices.map((d) => {
              const s = sources.find((x) => x.id === d.sourceId);
              const miss = missing.includes(d);
              return (
                <li key={d.sourceId} className="flex flex-wrap gap-x-2">
                  <span className={cn('font-mono', miss ? 'font-medium text-bad' : 'text-foreground')}>{s?.host ?? d.sourceId}</span>
                  <span>
                    {d.lastLogAt === null ? 'no log ever' : <>newest log <span className="font-mono">{fmtDateTime(d.lastLogAt)}</span></>} · {d.events.toLocaleString('en-US')} events in window
                    {miss && ` · over ${fmtMinutes(limitOf(q, d.sourceId))}`}
                  </span>
                </li>
              );
            })}
            {run.devices.length < total && <li className="text-muted-foreground">{plural(total - run.devices.length, 'device')} not monitored or not added yet, so not asked.</li>}
            {test && run.outcome === 'none' && <li className="mt-1">A scheduled run like this sends a missing-log alert for each device over its threshold.</li>}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  );
}

/* ---------- Alert history ---------- */

const KIND_TONE: Record<LogAlert['kind'], Tone> = { missing: 'red', reminder: 'amber', recovery: 'green', failed: 'gray' };
const KIND_LABEL: Record<LogAlert['kind'], string> = { ...ALERT_KIND_LABEL, failed: 'Check failed' };

export function AlertList({ alerts, sources, empty, compact, now, limit = 12 }: { alerts: LogAlert[]; sources: LogSource[]; empty: string; compact?: boolean; now?: number; limit?: number }) {
  const [all, setAll] = useState(false);
  if (!alerts.length) return <p className="text-[13px] leading-5 text-ink-2">{empty}</p>;
  const shown = all ? alerts : alerts.slice(0, limit);
  return (
    <>
      <ol className={cn('flex flex-col', !compact && 'rounded-lg border')}>
        {shown.map((a) => (
          <AlertLine key={a.id} a={a} host={a.sourceId ? sources.find((s) => s.id === a.sourceId)?.host : undefined} compact={compact} now={now} />
        ))}
      </ol>
      {alerts.length > limit && (
        <Button variant="link" size="inline" className="mt-2 self-start text-[13px] pointer-coarse:min-h-11" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${alerts.length}`}
        </Button>
      )}
    </>
  );
}

function AlertLine({ a, host, compact, now }: { a: LogAlert; host?: string; compact?: boolean; now?: number }) {
  const [open, setOpen] = useState(false);
  const failed = a.deliveries.filter((d) => !d.ok).length;
  return (
    <li className={cn('border-b last:border-b-0', compact && 'border-dashed')}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={cn('flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-left hover:bg-surface-2 pointer-coarse:min-h-11', compact ? 'px-0' : 'px-3')}>
        <span className="w-24 flex-none">
          <Pill tone={KIND_TONE[a.kind]}>{a.kind === 'reminder' ? `Reminder ${a.reminder}` : KIND_LABEL[a.kind]}</Pill>
        </span>
        <span className="min-w-0 flex-[1_1_200px] truncate text-[13px] leading-5">
          {host ? <span className="font-mono">{host}</span> : a.subject}
          {host && a.kind !== 'failed' && <span className="text-ink-2"> · last log {a.lastLogAt === null ? 'never' : fmtTime(a.lastLogAt)}</span>}
        </span>
        <span className="ml-auto flex flex-none items-center gap-2 text-xs text-ink-2">
          {a.kind === 'failed' ? 'Not sent' : a.deliveries.length === 0 ? 'No destination' : failed ? <span className="text-bad">{failed} of {a.deliveries.length} failed</span> : `Sent to ${a.deliveries.length}`}
          <span className="font-mono">{when(a.at, now ?? Date.now())}</span>
          {open ? <ChevronDown {...ICON_SM} /> : <ChevronRight {...ICON_SM} />}
        </span>
      </button>
      {open && (
        <div className={cn('flex flex-col gap-2 pb-3', compact ? 'px-0' : 'px-3')}>
          <pre className="overflow-auto rounded-md border bg-card px-3 py-2 font-mono text-xs leading-[18px] whitespace-pre-wrap">
            <b className="font-medium">{a.subject}</b>
            {'\n\n'}
            {a.body}
          </pre>
          {a.deliveries.length > 0 && (
            <ul className="flex flex-col gap-1 text-xs leading-[18px]">
              {a.deliveries.map((d) => (
                <li key={d.channelId} className="flex flex-wrap items-center gap-x-2">
                  {d.ok ? <CheckCircle2 size={14} className="text-ok" /> : <XCircle size={14} className="text-bad" />}
                  <span className="font-medium">{d.name}</span>
                  <span className="text-muted-foreground">{CHANNEL_KIND_LABEL[d.kind]}</span>
                  <span className={cn('font-mono', d.ok ? 'text-ink-2' : 'text-bad')}>{d.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/* ---------- The device's own view ---------- */

/* Under a source's detail: every check that covers it, what the last run said, and the messages about it. */
export function DeviceChecks({ s, now, onSimulate, footer }: { s: LogSource; now: number; onSimulate?: (what: Simulate) => void; footer?: ReactNode }) {
  const { sourceMonitor: m } = useStore();
  const covering = m.queries.filter((q) => scopeIds(m, q).includes(s.id));
  const alerts = m.alerts.filter((a) => a.sourceId === s.id);
  const open = m.open.filter((o) => o.sourceId === s.id);
  return (
    <div className="flex flex-col gap-3">
      {covering.length === 0 ? (
        <p className="text-[13px] leading-5 text-ink-2">No check covers this device, so no missing-log alert is sent for it. Add it to a device group with a check.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {covering.map((q) => {
            const r = deviceRows(m, q, [s.id], [s])[0];
            const group = q.scope.kind === 'group' ? m.groups.find((g) => g.id === q.scope.id) : null;
            const st = DEVICE_STATE[r.state];
            return (
              <li key={q.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5">
                <Pill tone={st.tone}>{st.label}</Pill>
                <span className="font-medium">{group ? group.name : q.name}</span>
                <span className="text-ink-2">
                  alert after {fmtMinutes(r.limit)}
                  {q.lastRun && <> · checked {fmtTime(q.lastRun.at)}</>}
                  {r.open && <> · {reminderState(r.open, q, s).text}</>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className={NOTE}>
        Device ID <span className="font-mono">{deviceIdOf(s)}</span> · binds on {DEVICE_ID_FIELDS}
      </p>
      {(onSimulate || footer) && (
        <div className="flex flex-wrap items-center gap-2">
          {onSimulate && covering.length > 0 && <SimulateMenu s={s} open={open.length > 0} onPick={onSimulate} />}
          {footer}
        </div>
      )}
      {alerts.length > 0 && <AlertList alerts={alerts} sources={[s]} empty="" compact now={now} limit={5} />}
    </div>
  );
}
