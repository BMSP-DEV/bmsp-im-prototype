import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Mail, Pencil, Plus, Power, RotateCw, Send, Trash2 } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { channelsFor, NOTIFY_CHANNEL_KIND_LABEL, NOTIFY_EVENTS, notifyEventOf, type NotifyChannel, type NotifyEventId, type NotifyRoute, type NotifyRouteInput } from '../../admin';
import { fmtDate, fmtTime, plural, SEVERITY_LABEL, SEVERITY_ORDER, useNow } from '../../lib';
import { useStore } from '../../store';
import type { Customer, Severity } from '../../types';
import { EmptyState, Field, ICON, ICON_SM, MultiMenu, Pill, Segmented, Sheet, Toggle } from '../../ui';
import { ago, Banner, Breaks, Fact, fmtWhen, hrefOf, LINK, NOTE, Part, SCROLL, SecretForm, SecretInput, useAdmin, useGo } from './shared';

const sevText = (s: Severity) => `${SEVERITY_LABEL[s]}${s === 'critical' ? ' only' : ' and above'}`;

function useRouteWords() {
  const { customerOf } = useStore();
  return (r: Pick<NotifyRoute, 'customers' | 'minSeverity'>) =>
    [r.customers === 'all' ? null : r.customers.map((id) => customerOf(id)?.name ?? id).join(', '), r.minSeverity ? sevText(r.minSeverity) : null].filter(Boolean).join(' · ');
}

/* A channel's state as the table heads it: only a failed last post and a switched-off channel get a word of their own;
   a working channel just says what it is. */
const channelProblem = (ch: NotifyChannel) => (!ch.enabled ? { tone: 'gray' as const, text: 'Off' } : ch.lastPost && !ch.lastPost.ok ? { tone: 'red' as const, text: 'Failed to send' } : null);

/* Every route for one event into one channel: a table cell. The plain one (every customer, every level) is the switch. */
type Draft = NotifyRouteInput & { key: string };
const cellOf = (routes: NotifyRoute[], event: NotifyEventId, channelId: string) => routes.filter((r) => r.event === event && r.channelId === channelId);
const isPlain = (r: Pick<NotifyRoute, 'customers' | 'minSeverity'>) => r.customers === 'all' && r.minSeverity === null;

/* Switches are 18px tall; on touch an invisible ring makes each one a 44px target without changing the grid. */
const HIT = "pointer-coarse:[&_[role=switch]]:relative pointer-coarse:[&_[role=switch]]:after:absolute pointer-coarse:[&_[role=switch]]:after:-inset-x-2 pointer-coarse:[&_[role=switch]]:after:-inset-y-3.5 pointer-coarse:[&_[role=switch]]:after:content-['']";

/* Team alerts: every event down the side, every channel across. A cell's switch sends that event into that channel for every
   customer and saves at once; under it sit the narrower conditions. A cell opens beside the table with the card the
   channel will show. A channel's own settings (webhook, test, rename) open from its column head in a sheet. */
export function AlertsTab({ route }: { route: string[] }) {
  const store = useStore();
  const { notifyRoutes: routes, notifyChannels: channels } = store;
  const { base, canManage } = useAdmin();
  const go = useGo();
  const words = useRouteWords();
  const [first, second, third] = route;
  const ev = first !== 'channel' ? (NOTIFY_EVENTS.find((e) => e.id === first)?.id ?? null) : null;
  const cellChannel = ev ? (channels.find((c) => c.id === second) ?? null) : null;
  const sheetChannel = first === 'channel' ? channels.find((c) => c.id === second) : undefined;
  const [problem, setProblem] = useState<string | null>(null);

  /* An open cell with unsaved conditions asks before anything else replaces it. */
  const dirty = useRef(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const move = (path: string) => {
    if (dirty.current) setLeaving(path);
    else go(path);
  };
  const onDirty = useCallback((d: boolean) => {
    dirty.current = d;
    if (!d) setLeaving(null);
  }, []);

  /* A switch saves at once; the toast takes it back. */
  const flip = (e: NotifyEventId, c: NotifyChannel, on: boolean) => {
    const existing = cellOf(routes, e, c.id).find(isPlain);
    const next: NotifyRouteInput[] = existing ? routes.map((r) => (r === existing ? { ...r, enabled: on } : r)) : [...routes, { event: e, channelId: c.id, customers: 'all', minSeverity: null, enabled: true }];
    const done = store.saveNotifyRoutes(next);
    if (done.ok) {
      setProblem(null);
      store.toast(`${notifyEventOf(e).label} → ${c.name}: ${on ? 'on' : 'off'} for all customers`, done.undo);
    } else setProblem(done.text);
  };

  return (
    <div className={cn('grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_420px] max-[1100px]:grid-cols-[minmax(0,1fr)_360px] max-md:grid-cols-1', cellChannel && 'has-case')}>
      <section className="flex min-h-0 flex-col border-r max-md:border-r-0 max-md:in-[.has-case]:hidden" aria-labelledby="admin-alerts">
        <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1.5 max-md:px-3">
          <h2 id="admin-alerts" className="py-1 text-sm leading-[22px] font-medium">
            Which alerts go to which channel
          </h2>
          <p className={cn(NOTE, 'min-w-0 flex-[1_1_280px]')}>A switch sends for all customers; rules for specific customers or severities sit under it. These alert the whole team, not each person's bell.</p>
          {canManage && (
            <Button variant="outline" size="sm" className="ml-auto pointer-coarse:min-h-11" onClick={() => move('/alerts/channel/new')} data-action>
              <Plus />
              Add channel
            </Button>
          )}
        </header>
        {problem && (
          <p className="flex-none border-b px-4 py-1.5 text-[13px] leading-5 text-bad" role="alert">
            {problem}
          </p>
        )}
        <div className={SCROLL}>
          <table className="w-max min-w-full border-separate border-spacing-0 text-[13px] leading-5" data-matrix>
            <thead>
              <tr>
                <th className="sticky top-0 left-0 z-[3] w-[220px] border-b bg-surface px-4 py-2 text-left align-bottom text-xs font-medium text-muted-foreground max-md:w-[160px] max-md:px-3">Alert</th>
                {channels.map((c) => {
                  const p = channelProblem(c);
                  return (
                    <th key={c.id} className={cn('sticky top-0 z-[2] w-[148px] border-b border-l bg-surface px-3 py-2 text-left align-bottom font-normal', !c.enabled && 'text-ink-3')}>
                      <a
                        href={hrefOf(base, `/alerts/channel/${c.id}`)}
                        className="block font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline pointer-coarse:py-2"
                        onClick={(e) => {
                          e.preventDefault();
                          move(`/alerts/channel/${c.id}`);
                        }}
                        data-channel={c.id}
                      >
                        {c.name}
                      </a>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs leading-[18px] text-muted-foreground">
                        {c.kind === 'mailbox' && <Mail className="size-3 flex-none" aria-hidden="true" />}
                        {p ? <Pill tone={p.tone}>{p.text}</Pill> : NOTIFY_CHANNEL_KIND_LABEL[c.kind]}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {NOTIFY_EVENTS.map((e) => {
                const reaches = routes.some((r) => r.event === e.id && r.enabled && channels.find((c) => c.id === r.channelId)?.enabled);
                return (
                  <tr key={e.id} data-event={e.id}>
                    <th scope="row" className={cn('sticky left-0 z-[1] border-b bg-surface px-4 py-2 text-left align-top font-normal max-md:px-3', ev === e.id && 'bg-surface-2')}>
                      <span className="font-medium">{e.label}</span>
                      {!reaches ? <span className="block text-xs leading-[18px] text-warn">Reaches no channel</span> : e.bySeverity && <span className="block text-xs leading-[18px] text-muted-foreground">Severity can be set</span>}
                    </th>
                    {channels.map((c) => {
                      const cell = cellOf(routes, e.id, c.id);
                      const plain = cell.find(isPlain);
                      const narrower = cell.filter((r) => !isPlain(r));
                      const on = ev === e.id && cellChannel?.id === c.id;
                      return (
                        <td key={c.id} className={cn('relative border-b border-l px-3 py-2 align-top', on ? 'bg-surface-2 outline-2 -outline-offset-2 outline-foreground' : 'hover:bg-surface-2')} data-cell={`${e.id}/${c.id}`}>
                          <button type="button" className="absolute inset-0 z-0 outline-none focus-visible:bg-surface-2" aria-label={`${e.label} → ${c.name}`} aria-current={on ? 'true' : undefined} onClick={() => move(`/alerts/${e.id}/${c.id}`)} />
                          <span className={cn('relative z-[1] inline-flex', HIT)}>
                            <Toggle checked={!!plain?.enabled} disabled={!canManage || !c.enabled} label={`Send ${e.label} to ${c.name} for all customers`} onChange={(v) => flip(e.id, c, v)} />
                          </span>
                          {narrower.length > 0 && (
                            <ul className="pointer-events-none relative z-[1] mt-1 flex flex-col gap-0.5">
                              {narrower.map((r) => (
                                <li key={r.id} className={cn('text-xs leading-[18px]', r.enabled ? 'text-ink-2' : 'text-ink-3 line-through')}>
                                  {words(r)}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex min-h-0 flex-col overflow-auto max-md:hidden max-md:in-[.has-case]:flex" aria-label="Rules and card preview">
        {ev && cellChannel ? (
          <CellEditor
            key={`${ev}/${cellChannel.id}`}
            event={ev}
            channel={cellChannel}
            onDirty={onDirty}
            leaving={leaving}
            onStay={() => setLeaving(null)}
            onLeave={() => {
              dirty.current = false;
              const to = leaving;
              setLeaving(null);
              if (to !== null) go(to);
            }}
            onBack={() => move('/alerts')}
          />
        ) : (
          <EmptyState title="Choose a cell in the table">See the card the team gets and set when it is sent.</EmptyState>
        )}
      </section>

      {first === 'channel' && second === 'new' && canManage && <NewChannelSheet />}
      {sheetChannel && <ChannelSheet key={sheetChannel.id} ch={sheetChannel} focus={third} />}
    </div>
  );
}

/* ---------- One cell: its conditions, and the card as the channel will show it ---------- */

function CellEditor({
  event,
  channel,
  onDirty,
  leaving,
  onStay,
  onLeave,
  onBack,
}: {
  event: NotifyEventId;
  channel: NotifyChannel;
  onDirty: (dirty: boolean) => void;
  leaving: string | null;
  onStay: () => void;
  onLeave: () => void;
  onBack: () => void;
}) {
  const store = useStore();
  const { base, canManage } = useAdmin();
  const def = notifyEventOf(event);
  const saved = cellOf(store.notifyRoutes, event, channel.id);
  const fresh = (): Draft[] => saved.map((r) => ({ ...r, key: r.id }));
  const [draft, setDraft] = useState<Draft[]>(fresh);
  const [error, setError] = useState<string | null>(null);
  const strip = (d: Draft[]): NotifyRouteInput[] => d.map(({ key: _key, ...r }) => r);
  const dirty = JSON.stringify(strip(draft)) !== JSON.stringify(saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const set = (key: string, patch: Partial<NotifyRouteInput>) => {
    setDraft((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)));
    setError(null);
  };

  /* Every route, with this cell's draft in place of what is saved: what the preview and the save both use. */
  const all: NotifyRouteInput[] = useMemo(() => [...store.notifyRoutes.filter((r) => !(r.event === event && r.channelId === channel.id)), ...strip(draft)], [store.notifyRoutes, draft, event, channel.id]);
  const [sampleCustomer, setSampleCustomer] = useState<string>(() => saved.find((r) => r.customers !== 'all')?.customers[0] ?? store.customers[0]?.id ?? '');
  const [sampleSev, setSampleSev] = useState<Severity>('critical');
  const reaches = channelsFor(
    all.map((r, i) => ({ ...r, id: r.id ?? `draft-${i}` })),
    store.notifyChannels,
    event,
    sampleCustomer,
    def.bySeverity ? sampleSev : null,
  );
  const customer = store.customers.find((c) => c.id === sampleCustomer);
  const failing = channel.enabled && !!channel.lastPost && !channel.lastPost.ok;

  const save = () => {
    const done = store.saveNotifyRoutes(all);
    if (!done.ok) return setError(done.text);
    store.toast(done.text, done.undo);
    onDirty(false);
    if (leaving !== null) onLeave();
  };

  return (
    <div className="flex flex-col" data-cell-editor={`${event}/${channel.id}`}>
      <header className="flex flex-none flex-wrap items-start gap-x-3 gap-y-2 border-b px-4 py-3 max-md:px-3">
        <Button variant="ghost" size="sm" className="-ml-2 hidden text-ink-2 max-md:inline-flex pointer-coarse:min-h-11" onClick={onBack}>
          <ArrowLeft {...ICON} />
          Back to table
        </Button>
        <div className="min-w-0 flex-[1_1_100%]">
          <p className="text-[13px] leading-5 text-ink-2">{NOTIFY_CHANNEL_KIND_LABEL[channel.kind]}</p>
          <h2 className="text-lg leading-7 font-medium">
            {def.label} → {channel.name}
          </h2>
        </div>
        {(failing || !channel.enabled) && (
          <p className={cn('flex-[1_1_100%] text-[13px] leading-5', failing ? 'text-bad' : 'text-ink-2')}>
            {failing ? `${channel.name}: last post failed. This alert is not reaching the team through this channel. ` : `${channel.name} is off. The rules below send nothing until it is on. `}
            <a className={LINK} href={hrefOf(base, `/alerts/channel/${channel.id}${failing && channel.kind === 'teams' ? '/webhook' : ''}`)}>
              {failing ? 'Fix the channel' : 'Go to channel'}
            </a>
          </p>
        )}
      </header>

      <section className="flex flex-col gap-2 border-b p-4 max-md:px-3" aria-labelledby="cell-when">
        <h3 id="cell-when" className="text-sm leading-[22px] font-medium">
          Send when
        </h3>
        {draft.length === 0 && <p className={NOTE}>This alert does not go to this channel yet.</p>}
        {draft.map((d) => (
          <RouteRow key={d.key} d={d} bySeverity={def.bySeverity} onChange={(p) => set(d.key, p)} onRemove={() => setDraft((list) => list.filter((x) => x.key !== d.key))} />
        ))}
        {canManage && (
          <Button variant="outline" size="sm" className="self-start pointer-coarse:min-h-11" onClick={() => setDraft((list) => [...list, { key: `new-${Date.now()}`, event, channelId: channel.id, customers: [], minSeverity: null, enabled: true }])} data-action data-add-route>
            <Plus {...ICON_SM} />
            Add rule
          </Button>
        )}
        {leaving !== null && dirty ? (
          <div className="mt-1 flex flex-wrap items-center gap-2 border-t pt-3" role="alert">
            <p className="min-w-0 flex-[1_1_180px] text-[13px] leading-5 font-medium">Rule changes are not saved</p>
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={onStay} autoFocus>
              Keep editing
            </Button>
            <Button variant="outline" size="sm" className="border-bad text-bad hover:text-bad dark:border-bad pointer-coarse:min-h-11" onClick={onLeave}>
              Discard changes
            </Button>
            <Button size="sm" className="pointer-coarse:min-h-11" onClick={save} data-action>
              Save and continue
            </Button>
          </div>
        ) : (
          canManage &&
          (dirty || error) && (
            <div className="mt-1 flex flex-wrap items-center gap-2 border-t pt-3">
              <p className={cn('min-w-0 flex-[1_1_160px] text-[13px] leading-5', error ? 'text-bad' : 'text-ink-2')} aria-live="polite">
                {error ?? 'Unsaved'}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="pointer-coarse:min-h-11"
                onClick={() => {
                  setDraft(fresh());
                  setError(null);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" className="pointer-coarse:min-h-11" onClick={save} data-action data-save-routes>
                Save
              </Button>
            </div>
          )
        )}
      </section>

      <section className="flex flex-col gap-3 p-4 max-md:px-3" aria-labelledby="cell-sample">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="cell-sample" className="mr-auto text-sm leading-[22px] font-medium">
            {channel.kind === 'teams' ? 'Card' : 'Email'} preview
          </h3>
          <label className="sr-only" htmlFor="sample-customer">
            Preview customer
          </label>
          <NativeSelect id="sample-customer" size="sm" className="pointer-coarse:min-h-11" value={sampleCustomer} onChange={(e) => setSampleCustomer(e.target.value)}>
            {store.customers.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {def.bySeverity && (
            <>
              <label className="sr-only" htmlFor="sample-sev">
                Preview severity
              </label>
              <NativeSelect id="sample-sev" size="sm" className="pointer-coarse:min-h-11" value={sampleSev} onChange={(e) => setSampleSev(e.target.value as Severity)}>
                {SEVERITY_ORDER.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {SEVERITY_LABEL[s]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </>
          )}
        </div>
        {channel.kind === 'teams' ? <TeamsCard event={event} customer={customer} severity={sampleSev} channel={channel.name} /> : <MailCard event={event} customer={customer} severity={sampleSev} to={channel} />}
        <p className="text-[13px] leading-5" data-reaches>
          {reaches.length ? (
            <>
              This alert for {customer?.name ?? 'this customer'}
              {def.bySeverity ? ` at ${SEVERITY_LABEL[sampleSev]}` : ''} goes to{' '}
              {reaches.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ', '}
                  <span className={cn(c.id === channel.id && 'font-medium')}>{c.name}</span>
                </span>
              ))}
              {!reaches.some((c) => c.id === channel.id) && <span className="text-ink-2"> but not {channel.name}</span>}
            </>
          ) : (
            <span className="text-warn">
              This alert for {customer?.name ?? 'this customer'}
              {def.bySeverity ? ` at ${SEVERITY_LABEL[sampleSev]}` : ''} reaches no channel
            </span>
          )}
        </p>
        {dirty && <p className={NOTE}>The preview uses your unsaved rule changes.</p>}
      </section>
    </div>
  );
}

function RouteRow({ d, bySeverity, onChange, onRemove }: { d: Draft; bySeverity: boolean; onChange: (p: Partial<NotifyRouteInput>) => void; onRemove: () => void }) {
  const store = useStore();
  const { canManage } = useAdmin();
  const ro = !canManage;
  return (
    <div className={cn('flex flex-col gap-2 rounded-lg border p-3', !d.enabled && 'border-dashed')} data-route={d.id ?? 'new'}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Customers"
          disabled={ro}
          value={d.customers === 'all' ? 'all' : 'some'}
          onChange={(v) => onChange({ customers: v === 'all' ? 'all' : [] })}
          options={[
            { id: 'all', label: 'All customers' },
            { id: 'some', label: 'Specific customers' },
          ]}
        />
        {d.customers !== 'all' &&
          (ro ? (
            <span className="text-[13px] leading-5">{d.customers.map((id) => store.customerOf(id)?.name ?? id).join(', ')}</span>
          ) : (
            <MultiMenu label="Choose customers" named options={store.customers.map((c) => ({ value: c.id, label: c.name }))} selected={d.customers} onChange={(v) => onChange({ customers: v })} />
          ))}
        <span className="ml-auto flex items-center gap-2">
          <span className={HIT}>
            <Toggle checked={d.enabled} disabled={ro} label="Turn on this rule" onChange={(v) => onChange({ enabled: v })} />
          </span>
          {canManage && (
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-label="Delete this rule" onClick={onRemove} data-action>
              <Trash2 {...ICON_SM} />
            </Button>
          )}
        </span>
      </div>
      {bySeverity && (
        <div className="flex items-center gap-2">
          <label className="text-[13px] leading-5 text-ink-2" htmlFor={`sev-${d.key}`}>
            Severity
          </label>
          <NativeSelect id={`sev-${d.key}`} size="sm" disabled={ro} className="pointer-coarse:min-h-11" value={d.minSeverity ?? ''} onChange={(e) => onChange({ minSeverity: (e.target.value || null) as Severity | null })}>
            <NativeSelectOption value="">All severities</NativeSelectOption>
            {(['critical', 'high', 'medium'] as Severity[]).map((s) => (
              <NativeSelectOption key={s} value={s}>
                {sevText(s)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      )}
      {d.customers !== 'all' && d.customers.length === 0 && <p className="text-xs leading-[18px] text-bad">Choose at least one customer, or choose All customers.</p>}
    </div>
  );
}

/* Plausible values for the card's lines, so the preview reads like a real post. */
function sampleOf(line: string, customer: Customer | undefined, severity: Severity, now: number): string {
  const t = fmtTime(now - 4 * 60_000);
  const values: Record<string, string> = {
    'Incident no.': 'INC-26-04912',
    Customer: customer?.name ?? '',
    Severity: SEVERITY_LABEL[severity],
    Title: 'Brute force เข้าบัญชีผู้ดูแล VPN',
    'Asked by': 'สมชาย ก. (customer)',
    'First 100 characters': 'รบกวนยืนยันว่า IP 203.0.113.24 ถูกบล็อกที่ไฟร์วอลล์แล้วหรือยังครับ ทางเราเห็นยังมีการเชื่อมต่อ…',
    'Customer verdict': 'False positive',
    Comment: 'เป็นการทดสอบระบบของทีม IT',
    'Requested at': t,
    'Requested by': 'สมชาย ก.',
    'Why it was held': 'New recipient, never sent to before',
    'Aggregated incident: time span and events': '09:10–09:40 · 38 events',
    Policy: 'Multiple failed logins followed by success',
    Detected: t,
    Assignee: 'ธนพล ร.',
    'Time left': 'MTTR: 42 min left',
    'Mail sender': 'SOC Mail (Microsoft 365)',
    Cause: '550 5.1.1 Recipient not found',
    'Log source': 'FortiGate-HQ',
    'Resource group': 'rg-fw-hq',
    'Last sent': fmtTime(now - 75 * 60_000),
    'Silence threshold': '60 min',
    Pipeline: 'Cyware webhook',
    'Stuck since': t,
    Error: '401 Unauthorized',
    'Alerts waiting': '14',
    'Report plan': 'Security Report รายเดือน',
    Period: 'Nov 2026',
    Due: fmtDate(now - 86_400_000),
    'Still missing': 'WAF section has no data yet',
    System: 'AlienVault',
    'Down since': t,
    'IM2 areas affected': 'Violations (Alarms)',
    'System or key': 'Securonix Usage',
    'Key type': 'Token',
    Expires: fmtDate(now + 9 * 86_400_000),
    'Last set by': 'นิดา ส.',
    'IM2 areas that will be affected': 'Reports (EPS and GB), Log sources',
  };
  return values[line] ?? '-';
}

function CardFrame({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <figure className="overflow-hidden rounded-lg border bg-surface" data-card-preview>
      <figcaption className="flex items-center gap-2 border-b bg-surface-2 px-3 py-1.5 text-xs leading-[18px] text-muted-foreground">{head}</figcaption>
      <div className="grid gap-2 px-3 py-3">{children}</div>
    </figure>
  );
}

function TeamsCard({ event, customer, severity, channel }: { event: NotifyEventId; customer?: Customer; severity: Severity; channel?: string }) {
  const def = notifyEventOf(event);
  const now = useNow(60_000);
  return (
    <CardFrame
      head={
        <>
          <span className="grid size-5 place-items-center rounded bg-brand font-mono text-[10px] font-semibold text-[var(--accent-ink)]">IM</span>
          IM2 · {channel ?? 'Teams card'}
        </>
      }
    >
      <p className="text-[15px] leading-[22px] font-semibold">{def.title}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px] leading-5">
        {def.shows.map((line) => (
          <div key={line} className="contents">
            <dt className="text-muted-foreground">{line}</dt>
            <dd className={cn('min-w-0 break-words', ['Incident no.', 'Requested at', 'Detected', 'Stuck since', 'Down since', 'Last sent'].includes(line) && 'font-mono')}>{sampleOf(line, customer, severity, now)}</dd>
          </div>
        ))}
      </dl>
      <span className="mt-1 inline-flex h-8 items-center justify-self-start rounded-md border border-line-2 px-3 text-[13px] font-medium">{def.button}</span>
      <p className="font-mono text-xs leading-[18px] text-muted-foreground">Opens {def.opens.replace('<incident-no>', 'INC-26-04912')}</p>
    </CardFrame>
  );
}

function MailCard({ event, customer, severity, to }: { event: NotifyEventId; customer?: Customer; severity: Severity; to: Extract<NotifyChannel, { kind: 'mailbox' }> }) {
  const def = notifyEventOf(event);
  const now = useNow(60_000);
  return (
    <CardFrame
      head={
        <>
          <Mail className="size-3.5" aria-hidden="true" />
          Email to <span className="font-mono">{to.address}</span>
        </>
      }
    >
      <p className="text-[13px] leading-5 font-medium">
        [IM2] {def.title}
        {customer ? ` · ${customer.name}` : ''}
      </p>
      <p className="text-[13px] leading-5 text-ink-2">{def.shows.map((line) => `${line}: ${sampleOf(line, customer, severity, now)}`).join(' · ')}</p>
    </CardFrame>
  );
}

/* ---------- A channel ---------- */

function ChannelSheet({ ch, focus }: { ch: NotifyChannel; focus?: string }) {
  const { notifyRoutes, testNotifyChannel, setNotifyWebhook, saveNotifyChannel, removeNotifyChannel, toast } = useStore();
  const { base, canManage } = useAdmin();
  const go = useGo();
  const words = useRouteWords();
  const now = useNow(15_000);
  const [webhookOpen, setWebhookOpen] = useState(canManage && focus === 'webhook' && ch.kind === 'teams');
  const [webhookDirty, setWebhookDirty] = useState(false);
  const onDirty = useCallback((d: boolean) => setWebhookDirty(d), []);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(ch.name);
  const [address, setAddress] = useState(ch.kind === 'mailbox' ? ch.address : '');
  const [error, setError] = useState<string | null>(null);
  const routes = notifyRoutes.filter((r) => r.channelId === ch.id);
  const events = [...new Set(routes.filter((r) => r.enabled).map((r) => r.event))];
  const failed = ch.enabled && !!ch.lastPost && !ch.lastPost.ok;
  const replaced = failed && ch.setAt > (ch.lastPost?.at ?? 0);
  const testWord = ch.kind === 'teams' ? 'Send test card' : 'Send test email';

  const test = () => {
    const done = testNotifyChannel(ch.id);
    if (done.ok) {
      setError(null);
      toast(done.text);
    } else setError(done.text);
  };
  const setEnabled = (enabled: boolean) => {
    const done = saveNotifyChannel(ch.kind === 'teams' ? { id: ch.id, kind: 'teams', name: ch.name, enabled } : { id: ch.id, kind: 'mailbox', name: ch.name, address: ch.address, enabled });
    if (done.ok) toast(done.text, done.undo);
    else setError(done.text);
  };
  const rename = () => {
    const done = saveNotifyChannel(ch.kind === 'teams' ? { id: ch.id, kind: 'teams', name, enabled: ch.enabled } : { id: ch.id, kind: 'mailbox', name, address, enabled: ch.enabled });
    if (!done.ok) return setError(done.text);
    toast(done.text, done.undo);
    setRenaming(false);
    setError(null);
  };
  const remove = () => {
    const done = removeNotifyChannel(ch.id);
    if (!done.ok) return setError(done.text);
    toast(done.text, done.undo);
    go('/alerts');
  };
  const openWebhook = () => setWebhookOpen(true);

  const primary = !canManage || webhookOpen ? null : !ch.enabled ? { label: 'Turn on channel', icon: Power, run: () => setEnabled(true) } : failed && ch.kind === 'teams' && !replaced ? { label: 'Enter new webhook', icon: Send, run: openWebhook } : { label: testWord, icon: RotateCw, run: test };
  const primaryButton = primary && (
    <Button onClick={primary.run} className="pointer-coarse:min-h-11" data-action data-primary>
      <primary.icon {...ICON_SM} />
      {primary.label}
    </Button>
  );
  const eventLinks = events.map((e) => ({ label: notifyEventOf(e).label, href: hrefOf(base, `/alerts/${e}/${ch.id}`) }));

  return (
    <Sheet title={ch.name} onClose={() => go('/alerts')} width={560} dirty={webhookDirty || (renaming && (name !== ch.name || (ch.kind === 'mailbox' && address !== ch.address)))}>
      <div className="grid gap-3 pt-3" data-sheet="channel">
        {!ch.enabled ? (
          <Banner tone="gray" title="Off" action={primaryButton}>
            {routes.length > 0 ? `Nothing is sent on ${plural(routes.length, 'route')} until the channel is on.` : 'No routes lead to this channel yet.'}
          </Banner>
        ) : failed && ch.lastPost ? (
          <Banner tone="red" title={replaced ? 'New webhook set, waiting for a test result' : `Last post failed ${fmtWhen(ch.lastPost.at, now)}`} action={primaryButton}>
            <p className="font-mono">{ch.lastPost.text}</p>
            <p>
              <Breaks items={eventLinks} lead="Alerts not reaching the team:" />
            </p>
            <p className="mt-0.5">IM2 keeps retrying from the notify queue until a post goes through.</p>
          </Banner>
        ) : (
          primaryButton && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] leading-5 text-ink-2">{ch.lastPost ? `Last sent ${ago(ch.lastPost.at, now)}` : 'Never sent'}</span>
              <span className="ml-auto">{primaryButton}</span>
            </div>
          )
        )}
        {error && (
          <p className="text-[13px] leading-5 text-bad" role="alert">
            {error}
          </p>
        )}
      </div>

      <Part
        title="Channel"
        aside={
          canManage &&
          !renaming && (
            <Button variant="ghost" size="xs" className="pointer-coarse:min-h-11" onClick={() => setRenaming(true)} data-action>
              <Pencil />
              Edit
            </Button>
          )
        }
      >
        {renaming ? (
          <form
            className="grid gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              rename();
            }}
          >
            <Field label="Channel name">
              <Input value={name} autoFocus className="pointer-coarse:min-h-11" onChange={(e) => setName(e.target.value)} />
            </Field>
            {ch.kind === 'mailbox' && (
              <Field label="Email">
                <Input value={address} type="email" className="font-mono pointer-coarse:min-h-11" onChange={(e) => setAddress(e.target.value)} />
              </Field>
            )}
            <div className="flex gap-2">
              <Button type="submit" variant="outline" className="pointer-coarse:min-h-11" data-action>
                Save
              </Button>
              <Button type="button" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 max-sm:grid-cols-1">
            <Fact label="Kind">{NOTIFY_CHANNEL_KIND_LABEL[ch.kind]}</Fact>
            {ch.kind === 'mailbox' ? (
              <Fact label="Email" mono>
                {ch.address}
              </Fact>
            ) : (
              <Fact label="webhook">
                Set <span className="font-mono">{fmtWhen(ch.setAt, now)}</span> by {ch.setBy}
              </Fact>
            )}
            <Fact label="Last post">{ch.lastPost ? <span className={cn(!ch.lastPost.ok && 'text-bad')}>{fmtWhen(ch.lastPost.at, now)} · {ch.lastPost.ok ? 'Sent' : 'Failed'}</span> : 'Never sent'}</Fact>
            <div className="min-w-0">
              <dt className={NOTE}>Enabled</dt>
              <dd className="flex items-center gap-2 pt-0.5 pointer-coarse:min-h-11">
                <Toggle checked={ch.enabled} onChange={setEnabled} label="Turn on this channel" disabled={!canManage} />
                <span className="text-[13px] leading-5">{ch.enabled ? 'On' : 'Off'}</span>
              </dd>
            </div>
          </dl>
        )}
        {ch.kind === 'mailbox' && <p className={cn(NOTE, 'mt-2')}>This mailbox also gets customer replies and close requests sent by email (B9.3).</p>}
      </Part>

      {ch.kind === 'teams' && canManage && (
        <Part title="webhook">
          <p className={cn(NOTE, 'mb-2')}>The webhook link is a secret and is never shown again once saved. Create a new one in Teams on that channel › Connectors › Incoming Webhook.</p>
          {webhookOpen ? (
            <SecretForm
              id={`webhook-${ch.id}`}
              label="Webhook link"
              expiry="none"
              submit="Save webhook"
              onDirty={onDirty}
              onCancel={() => setWebhookOpen(false)}
              onSubmit={(value) => {
                const done = setNotifyWebhook(ch.id, value);
                if (done.ok) {
                  toast(done.text);
                  setWebhookOpen(false);
                }
                return done;
              }}
            />
          ) : (
            primary?.label !== 'Enter new webhook' && (
              <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={openWebhook} data-action>
                Enter new webhook
              </Button>
            )
          )}
        </Part>
      )}

      <Part title="Alerts sent to this channel" aside={plural(routes.length, 'route')}>
        {routes.length === 0 ? (
          <p className="text-[13px] leading-5 text-ink-2">None yet. Turn them on with the switches in the table.</p>
        ) : (
          <ul className="grid rounded-lg border">
            {routes.map((r) => (
              <li key={r.id} className={cn('flex flex-wrap items-baseline gap-x-2 border-b px-3 py-2 text-[13px] leading-5 last:border-b-0', !r.enabled && 'text-muted-foreground')}>
                <a className={LINK} href={hrefOf(base, `/alerts/${r.event}/${ch.id}`)}>
                  {notifyEventOf(r.event).label}
                </a>
                {words(r) && <span className="text-ink-2">· {words(r)}</span>}
                {!r.enabled && <span>· off</span>}
              </li>
            ))}
          </ul>
        )}
      </Part>

      {canManage && primary?.label !== testWord && ch.enabled && (
        <Part title="Test">
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={test} data-action>
            <RotateCw />
            {testWord}
          </Button>
        </Part>
      )}

      {canManage && (
        <Part title="Delete channel">
          {routes.length > 0 ? (
            <p className="text-[13px] leading-5 text-ink-2">A channel can be deleted only when no routes lead to it. It has {plural(routes.length, 'route')} now; move or delete them first.</p>
          ) : (
            <Button variant="outline" size="sm" className="border-bad text-bad hover:text-bad dark:border-bad pointer-coarse:min-h-11" onClick={remove} data-action>
              <Trash2 />
              Delete this channel
            </Button>
          )}
        </Part>
      )}

      <p className="-mx-5 px-5 pt-1 text-xs leading-[18px]">
        <a className={LINK} href={hrefOf(base, `/log/${ch.id}`)}>
          View change log for {ch.name}
        </a>
      </p>
    </Sheet>
  );
}

function NewChannelSheet() {
  const { saveNotifyChannel, toast } = useStore();
  const go = useGo();
  const [kind, setKind] = useState<NotifyChannel['kind']>('teams');
  const [name, setName] = useState('');
  const [webhook, setWebhook] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dirty = useMemo(() => !!(name || webhook || address), [name, webhook, address]);
  const save = () => {
    const done = saveNotifyChannel(kind === 'teams' ? { kind, name, enabled: true, webhook } : { kind, name, enabled: true, address });
    if (!done.ok) return setError(done.text);
    toast(done.text, done.undo);
    go(`/alerts/channel/${done.id}`);
  };
  return (
    <Sheet
      title="Add alert channel"
      onClose={() => go('/alerts')}
      dirty={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {error && (
            <p className="flex-[1_1_220px] text-[13px] leading-5 text-bad" role="alert">
              {error}
            </p>
          )}
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => go('/alerts')}>
              Cancel
            </Button>
            <Button onClick={save} className="pointer-coarse:min-h-11" data-action>
              Add channel
            </Button>
          </span>
        </div>
      }
    >
      <form
        className="grid gap-4 pt-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Kind">
          <Segmented
            label="Channel kind"
            value={kind}
            onChange={setKind}
            options={[
              { id: 'teams', label: 'Microsoft Teams' },
              { id: 'mailbox', label: 'Team mailbox' },
            ]}
          />
        </Field>
        <Field label="Channel name" hint="The name the team sees in the list, e.g. the channel name in Teams">
          <Input value={name} autoFocus className="pointer-coarse:min-h-11" onChange={(e) => setName(e.target.value)} />
        </Field>
        {kind === 'teams' ? (
          <div className="grid gap-1.5">
            <label htmlFor="new-webhook" className="text-[13px] leading-5 font-medium text-ink-2">
              Webhook link
            </label>
            <SecretInput id="new-webhook" value={webhook} onChange={setWebhook} />
            <p className={NOTE}>Create it in Teams on that channel › Connectors › Incoming Webhook. Once saved, it is never shown again.</p>
          </div>
        ) : (
          <Field label="Email">
            <Input value={address} type="email" className="font-mono pointer-coarse:min-h-11" onChange={(e) => setAddress(e.target.value)} />
          </Field>
        )}
      </form>
    </Sheet>
  );
}
