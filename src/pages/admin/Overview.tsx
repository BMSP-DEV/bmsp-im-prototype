import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Database, KeyRound, ListOrdered, MessageSquare, Plug, Server, type LucideIcon } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import {
  adminAttention,
  apiClientState,
  connectionState,
  failingSince,
  LOAD_BAD,
  LOAD_WARN,
  notifyEventOf,
  QUEUE_WAIT_WARN_MS,
  systemAt,
  type Attention,
  type AttentionKind,
  type SystemHealth,
} from '../../admin';
import { channelHealth } from '../../flows';
import { fmtAge, fmtDate, fmtDateTime, fmtTime, useNow } from '../../lib';
import { useStore } from '../../store';
import { EmptyState, ICON_SM, IconTile } from '../../ui';
import { hrefOf, NOTE, SCROLL, useAdmin, useGo } from './shared';

const KIND_ICON: Record<AttentionKind, LucideIcon> = { connection: Plug, channel: MessageSquare, key: KeyRound, node: Server, queue: ListOrdered };

/* Seconds read as seconds; anything longer as m:ss, so a backlog reads at a glance. */
export function fmtWait(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}

/* Overview: what needs an admin now (exactly adminAttention, the list behind the sidebar number), then IM2's own health. */
export function Overview() {
  const store = useStore();
  const { connections, notifyChannels, notifyRoutes, apiClients } = store;
  const now = useNow(15_000);
  const items = adminAttention({ connections, notifyChannels, notifyRoutes, apiClients }, now);
  const sys = systemAt(now);
  const [lit, setLit] = useState<string | null>(null);
  useEffect(() => {
    if (!lit) return;
    const t = window.setTimeout(() => setLit(null), 1600);
    return () => window.clearTimeout(t);
  }, [lit]);
  const showHealth = (key: string) => {
    document.getElementById(`health-${key}`)?.scrollIntoView({ block: 'nearest' });
    setLit(key);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col max-md:overflow-auto">
      <section aria-labelledby="admin-attn" className="flex min-h-0 flex-1 flex-col max-md:flex-none">
        <header className="flex flex-none flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b px-4 py-2.5 max-md:px-3">
          <h2 id="admin-attn" className="flex items-baseline gap-2 text-base leading-6 font-medium">
            Needs attention
            <span className="font-mono text-sm text-muted-foreground" data-attn-count>
              {items.length}
            </span>
          </h2>
          <p className={cn(NOTE, 'md:ml-auto')}>Whatever stops part of IM2 comes first · IM2 checks connections every 15 min</p>
        </header>
        {items.length === 0 ? (
          <EmptyState title="Nothing waiting for an admin" className="flex-1">
            Connections, alert channels, keys and IM2 machines are all healthy.
          </EmptyState>
        ) : (
          <ol className={cn(SCROLL, 'max-md:flex-none max-md:overflow-visible')} aria-label="Needs attention" data-attention>
            {items.map((a) => (
              <AttentionRow key={`${a.kind}-${a.id}`} a={a} now={now} sys={sys} onHealth={showHealth} />
            ))}
          </ol>
        )}
      </section>
      <HealthBoard sys={sys} now={now} lit={lit} />
      <Elsewhere now={now} />
    </div>
  );
}

function AttentionRow({ a, now, sys, onHealth }: { a: Attention; now: number; sys: SystemHealth; onHealth: (key: string) => void }) {
  const { connections, notifyChannels, notifyRoutes, apiClients, customerOf } = useStore();
  const { base, canManage } = useAdmin();
  const go = useGo();
  const Icon = KIND_ICON[a.kind];

  /* Where the row leads, what else it says, and the one button that fixes it. */
  let open: () => void = () => onHealth(`${a.kind}-${a.id}`);
  let when: string | null = null;
  let impact: { lead: string; links: { label: string; href: string }[] } | null = null;
  let effect: string | null = null;
  let fix: { label: string; run: () => void } | null = null;

  if (a.kind === 'connection') {
    const c = connections.find((x) => x.id === a.id);
    const state = c ? connectionState(c, now) : 'ok';
    open = () => go(`/connections/${a.id}`);
    if (c && state === 'failing') {
      const since = failingSince(c);
      when = since ? `since ${fmtTime(since)} (${fmtAge(now - since)})` : null;
    }
    if (c && state === 'expired' && c.secretExpiresAt) when = `on ${fmtDateTime(c.secretExpiresAt)}`;
    if (c && state === 'expiring' && c.secretExpiresAt) when = `on ${fmtDate(c.secretExpiresAt)}`;
    impact = { lead: state === 'expiring' ? 'Stops if it expires:' : 'Stopped:', links: a.breaks };
    /* A refused sign-in is fixed by a new secret; anything else is checked again first. */
    const bySecret = state !== 'failing' || /40[13]/.test(c?.checks[0]?.text ?? '');
    if (c) fix = bySecret ? { label: `${state === 'expiring' ? 'Replace' : 'Enter new'} ${c.secretLabel}`, run: () => go(`/connections/${a.id}/secret`) } : { label: 'Test again', run: open };
  } else if (a.kind === 'channel') {
    const ch = notifyChannels.find((x) => x.id === a.id);
    open = () => go(`/alerts/channel/${a.id}`);
    if (ch?.lastPost) when = `${fmtTime(ch.lastPost.at)} (${fmtAge(now - ch.lastPost.at)} ago)`;
    const events = [...new Set(notifyRoutes.filter((r) => r.enabled && r.channelId === a.id).map((r) => r.event))];
    impact = { lead: 'Not reaching the team:', links: events.map((e) => ({ label: notifyEventOf(e).label, href: hrefOf(base, `/alerts/${e}/${a.id}`) })) };
    if (ch?.kind === 'teams') fix = { label: 'Enter new webhook', run: () => go(`/alerts/channel/${a.id}/webhook`) };
  } else if (a.kind === 'key') {
    const k = apiClients.find((x) => x.id === a.id);
    const state = k ? apiClientState(k, now) : 'active';
    open = () => go(`/keys/${a.id}`);
    if (k && state === 'unused') {
      when = k.lastUsed ? `last called ${fmtDate(k.lastUsed.at)} from ${k.lastUsed.ip}` : `issued ${fmtDate(k.createdAt)}, never called`;
      effect = k.customers === 'all' ? 'The key still opens every customer\'s data, though no system uses it.' : `The key still reaches ${k.customers.map((id) => customerOf(id)?.name ?? id).join(', ')}, though no system uses it.`;
      fix = { label: 'Review and revoke', run: open };
    } else if (k) {
      if (k.expiresAt) when = `on ${fmtDate(k.expiresAt)}`;
      effect = state === 'expired' ? `${k.name} is refused on every call.` : `After that, ${k.name} will be refused.`;
      fix = { label: 'Renew', run: () => go(`/keys/${a.id}/edit`) };
    }
  } else if (a.kind === 'node') {
    const n = sys.nodes.find((x) => x.id === a.id);
    effect = n && n.disk >= LOAD_WARN ? 'If the disk fills, this machine cannot store attachments or build incident and report PDFs.' : 'This machine is responding slower.';
  } else if (a.kind === 'queue') {
    const q = sys.queues.find((x) => x.id === a.id);
    /* A failing channel's retries wait in the notify queue: name it as the likely cause. */
    const failing = a.id === 'notify' ? notifyChannels.filter((c) => c.enabled && c.lastPost && !c.lastPost.ok) : [];
    effect = a.id === 'notify' ? `Teams cards and team emails are delayed.${failing.length ? ` Some are retries for ${failing.map((c) => c.name).join(', ')}.` : ''}` : `${q?.label ?? ''} jobs are slowing down.`;
  }

  return (
    <li className="grid grid-cols-[36px_minmax(0,1.15fr)_minmax(0,1fr)_minmax(150px,auto)] items-center gap-x-4 gap-y-1.5 border-b px-4 py-2.5 max-lg:grid-cols-[36px_minmax(0,1fr)_auto] max-md:grid-cols-[36px_minmax(0,1fr)] max-md:px-3" data-attn={`${a.kind}:${a.id}`} data-tone={a.tone}>
      <IconTile tone={a.tone}>
        <Icon {...ICON_SM} />
      </IconTile>
      <div className="min-w-0">
        <button type="button" className="max-w-full truncate text-left text-sm leading-[22px] font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11" onClick={open}>
          {a.label}
        </button>
        <p className="text-[13px] leading-5">
          <span className={a.tone === 'red' ? 'text-bad' : 'text-warn'}>{a.problem}</span>
          {when && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{when}</span>}
        </p>
      </div>
      <p className="min-w-0 text-[13px] leading-5 text-ink-2 max-lg:col-start-2 max-lg:row-start-2">
        {impact && impact.links.length > 0 ? (
          <>
            {impact.lead}{' '}
            {impact.links.map((b, i) => (
              <span key={b.label}>
                {i > 0 && ', '}
                <a className="text-brand underline-offset-4 hover:underline" href={b.href}>
                  {b.label}
                </a>
              </span>
            ))}
          </>
        ) : (
          effect
        )}
      </p>
      <div className="flex justify-end max-lg:col-start-3 max-lg:row-span-2 max-lg:row-start-1 max-md:col-start-2 max-md:row-span-1 max-md:row-start-3 max-md:justify-start">
        {canManage && fix ? (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={fix.run} data-action data-fix>
            {fix.label}
          </Button>
        ) : (
          (a.kind === 'node' || a.kind === 'queue') && (
            <Button variant="ghost" size="sm" className="text-ink-2 pointer-coarse:min-h-11" onClick={open}>
              View in system health
              <ArrowRight />
            </Button>
          )
        )}
      </div>
    </li>
  );
}

const loadText = (p: number) => (p >= LOAD_BAD ? 'text-bad' : p >= LOAD_WARN ? 'text-warn' : '');

/* IM2's own health, compact: four columns divided by lines. Numbers stay plain until they cross a threshold. */
function HealthBoard({ sys, now, lit }: { sys: SystemHealth; now: number; lit: string | null }) {
  const cell = (key: string) => cn('rounded-sm transition-colors', lit === key && 'bg-warn-wash');
  const sameVersion = sys.nodes.every((n) => n.version === sys.app.version);
  return (
    <section aria-labelledby="admin-health" className="flex-none border-t" data-health>
      <h2 id="admin-health" className="flex items-baseline gap-2 border-b px-4 py-2 text-sm leading-[22px] font-medium max-md:px-3">
        IM2 system health
        <span className="ml-auto font-mono text-xs font-normal text-muted-foreground">Read at {fmtTime(sys.at)}</span>
      </h2>
      <div className="grid grid-cols-[1.25fr_1.25fr_1fr_0.9fr] divide-x max-lg:grid-cols-2 max-lg:divide-x-0 max-md:grid-cols-1 max-lg:[&>*:nth-child(2n)]:border-l max-md:[&>*:nth-child(2n)]:border-l-0 max-lg:[&>*:nth-child(n+3)]:border-t max-md:[&>*:nth-child(n+2)]:border-t">
        <Column title={`Machines ${sys.nodes.filter((n) => n.up).length}/${sys.nodes.length}`} icon={Server} aside="CPU · RAM · disk %">
          {sys.nodes.map((n) => (
            <li key={n.id} id={`health-node-${n.id}`} className={cn('flex items-baseline gap-3', cell(`node-${n.id}`))}>
              <span className="w-24 flex-none font-mono text-xs">{n.name}</span>
              <span className="font-mono text-xs text-ink-2">
                <span className={loadText(n.cpu)}>{n.cpu}</span> · <span className={loadText(n.memory)}>{n.memory}</span> · <span className={cn(loadText(n.disk), n.disk >= LOAD_WARN && 'font-medium')}>{n.disk}</span>
              </span>
              {!n.up && <span className="text-xs text-bad">Not responding</span>}
            </li>
          ))}
        </Column>
        <Column title="Job queues" icon={ListOrdered} aside="Waiting · running · oldest">
          {sys.queues.map((q) => {
            const slow = q.oldestWaitingMs !== null && q.oldestWaitingMs >= QUEUE_WAIT_WARN_MS;
            return (
              <li key={q.id} id={`health-queue-${q.id}`} className={cn('flex items-baseline gap-3', cell(`queue-${q.id}`))} title={q.does}>
                <span className="w-20 flex-none truncate text-xs">{q.label}</span>
                <span className="font-mono text-xs text-ink-2">
                  <span className={slow ? 'text-warn' : ''}>{q.waiting}</span> · {q.running} · <span className={slow ? 'font-medium text-warn' : ''}>{q.oldestWaitingMs === null ? '-' : fmtWait(q.oldestWaitingMs)}</span>
                </span>
                {q.failed24h > 0 && <span className="ml-auto font-mono text-xs whitespace-nowrap text-muted-foreground" title="Jobs failed in the last 24 h">Failed {q.failed24h}</span>}
              </li>
            );
          })}
        </Column>
        <Column title="Database" icon={Database} aside={sys.db.cluster}>
          <li className="flex items-baseline gap-3">
            <span className="w-12 flex-none text-xs">Primary</span>
            <span className="font-mono text-xs">{sys.db.leader}</span>
          </li>
          {sys.db.replicas.map((r) => (
            <li key={r.name} className="flex items-baseline gap-3">
              <span className="w-12 flex-none text-xs">Replica</span>
              <span className="font-mono text-xs text-ink-2">
                {r.name} behind by {(r.lagMs / 1000).toFixed(1)} s
              </span>
            </li>
          ))}
          <li className="flex items-baseline gap-3">
            <span className="w-12 flex-none text-xs">backup</span>
            <span className={cn('font-mono text-xs text-ink-2', !sys.db.lastBackup.ok && 'text-bad')}>
              {fmtTime(sys.db.lastBackup.at)} · {(sys.db.lastBackup.bytes / 1024 ** 3).toFixed(1)} GB · {Math.round(sys.db.lastBackup.tookMs / 60_000)} min
            </span>
          </li>
        </Column>
        <Column title="Version">
          <li className="font-mono text-xl leading-7 font-light">{sys.app.version}</li>
          <li className="text-xs leading-[18px] text-ink-2">
            Deployed <span className="font-mono">{fmtDateTime(sys.app.deployedAt)}</span> by {sys.app.deployedBy}
          </li>
          <li className="text-xs leading-[18px] text-muted-foreground">{sameVersion ? `All machines on the same version · up ${fmtAge(now - sys.app.deployedAt)}` : 'Machines run different versions'}</li>
        </Column>
      </div>
    </section>
  );
}

function Column({ title, icon: Icon, aside, children }: { title: string; icon?: LucideIcon; aside?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-2.5 max-md:px-3">
      <h3 className="mb-1.5 flex items-center gap-1.5 text-xs leading-[18px] font-medium text-muted-foreground">
        {Icon && <Icon className="size-3.5" aria-hidden="true" />}
        {title}
        {aside && <span className="ml-auto truncate font-mono font-normal">{aside}</span>}
      </h3>
      <ul className="grid gap-1 text-[13px] leading-5">{children}</ul>
    </div>
  );
}

/* Ingest channels and mail senders have their own pages: counted here, edited there. */
function Elsewhere({ now }: { now: number }) {
  const { channels, smtps } = useStore();
  const stuck = channels.filter((c) => ['failing', 'late'].includes(channelHealth(c, now).health)).length;
  const failing = smtps.filter((s) => s.lastTest && !s.lastTest.ok).length;
  return (
    <p className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 text-xs leading-[18px] text-muted-foreground max-md:px-3">
      <span>On their own pages</span>
      <a className="text-brand underline-offset-4 hover:underline pointer-coarse:py-3" href="#/flow">
        Event pipelines <span className="font-mono">{channels.length}</span>
        {stuck > 0 && <span className="text-warn"> · stuck {stuck}</span>} → Flow status
      </a>
      <a className="text-brand underline-offset-4 hover:underline pointer-coarse:py-3" href="#/senders">
        Mail senders <span className="font-mono">{smtps.length}</span>
        {failing > 0 && <span className="text-bad"> · failing {failing}</span>} → Mail senders
      </a>
    </p>
  );
}
