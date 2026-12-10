import { useMemo, useState, type ReactNode } from 'react';
import { Copy, EyeOff, Search, Trash2 } from 'lucide-react';
import { fmtDateTime, navigate, plural } from '../../lib';
import { useStore } from '../../store';
import { ICON_SM, Pill, SevTag, Sheet, StatusTag, TenantCell } from '../../ui';
import type { Ioc } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { Fact, LINK, NOTE } from '../parts';
import { CHANNEL_LABEL, channelOf, findMatches, hashKind, MATCH_LABEL, TYPE_LABEL, type Match } from './model';

export const TZ_NOTE = 'Times are Indochina Time (ICT, UTC+7).';

/* How the value reached IM2, as one sentence with its links. */
export function Received({ ioc }: { ioc: Ioc }) {
  const ch = channelOf(ioc);
  return (
    <>
      {CHANNEL_LABEL[ch]}
      {ch === 'incident' && ioc.incidentId && (
        <>
          {' '}
          <a className={cn(LINK, 'font-mono whitespace-nowrap')} href={`#/case/${ioc.incidentId}`}>
            {ioc.incidentId}
          </a>
        </>
      )}
      {ch === 'import' && ioc.file && (
        <>
          {' '}
          from <span className="font-mono break-all">{ioc.file}</span>
        </>
      )}{' '}
      by {ioc.by}
    </>
  );
}

/* Everything IM2 knows about where a value was seen, cut to the Sites this account may see. Others are only counted. */
export function useSeen(value: string) {
  const { iocs, incidents, violations, seesCustomer } = useStore();
  return useMemo(() => {
    const records = iocs.filter((i) => i.value.toLowerCase() === value.toLowerCase());
    const all = findMatches(value, records, incidents, violations);
    const matches = all.filter((m) => seesCustomer(m.customerId));
    const incidentIds = [...new Set([...records.map((r) => r.incidentId), ...all.map((m) => m.incidentId)].filter((x): x is string => !!x))];
    const related = incidentIds.map((id) => incidents.find((i) => i.id === id)).filter((i): i is NonNullable<typeof i> => !!i);
    const sites = [...new Set([...all.map((m) => m.customerId), ...records.map((r) => r.customerId).filter((x): x is string => !!x)])];
    return {
      records,
      matches,
      hiddenMatches: all.length - matches.length,
      related: related.filter((i) => seesCustomer(i.customerId)).sort((a, b) => b.detectedAt - a.detectedAt),
      hiddenIncidents: related.filter((i) => !seesCustomer(i.customerId)).length,
      sites: sites.filter(seesCustomer),
      hiddenSites: sites.filter((s) => !seesCustomer(s)).length,
    };
  }, [value, iocs, incidents, violations, seesCustomer]);
}

export function Hidden({ n, what }: { n: number; what: string }) {
  if (!n) return null;
  return (
    <p className={cn(NOTE, 'mt-2 flex items-center gap-1.5')}>
      <EyeOff {...ICON_SM} aria-hidden="true" />
      {plural(n, what)} hidden: outside your customer access.
    </p>
  );
}

export function MatchList({ matches, limit }: { matches: Match[]; limit?: number }) {
  const { customerOf } = useStore();
  const [all, setAll] = useState(false);
  const shown = all || !limit ? matches : matches.slice(0, limit);
  if (!matches.length) return <p className="text-[13px] leading-5 text-muted-foreground">No event in IM2 has this value.</p>;
  return (
    <>
      <ul className="flex flex-col">
        {shown.map((m) => (
          <li key={m.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b py-2 last:border-b-0">
            <span className="min-w-0 text-[13px] leading-5">
              <span className="block break-words">{m.event}</span>
              <span className="block text-xs leading-[18px] text-muted-foreground">
                {customerOf(m.customerId).code} · {m.source} · {MATCH_LABEL[m.kind]}
                {m.incidentId && (
                  <>
                    {' · '}
                    <a className={cn(LINK, 'font-mono whitespace-nowrap')} href={`#/case/${m.incidentId}`}>
                      {m.incidentId}
                    </a>
                  </>
                )}
              </span>
            </span>
            <span className="flex flex-col items-end gap-0.5 text-right">
              <span className="font-mono text-xs leading-5 whitespace-nowrap">{fmtDateTime(m.at)}</span>
              {m.action && <Pill tone={m.action === 'blocked' ? 'green' : 'amber'}>{m.action === 'blocked' ? 'Blocked' : 'Allowed'}</Pill>}
            </span>
          </li>
        ))}
      </ul>
      {limit && matches.length > limit && (
        <Button variant="ghost" size="sm" className="mt-1 -ml-2 text-ink-2 pointer-coarse:min-h-11" onClick={() => setAll((x) => !x)}>
          {all ? 'Show fewer' : `Show all ${matches.length}`}
        </Button>
      )}
    </>
  );
}

function Block({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col border-t pt-3.5">
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm leading-[22px] font-medium">
        {title}
        {aside && <span className="text-xs font-normal text-muted-foreground">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

/* IM-17: what an IoC touched. Events, incidents, Sites and the impact analysts wrote down. */
export function IocDetail({ ioc, onClose, onRemove }: { ioc: Ioc; onClose: () => void; onRemove?: () => void }) {
  const { customerOf, can, me, recordIocImpact, toast, seesCustomer } = useStore();
  const seen = useSeen(ioc.value);
  const canEdit = can('ioc', 'edit');
  const impacts = (ioc.impacts ?? []).filter((x) => seesCustomer(x.customerId)).sort((a, b) => b.at - a.at);
  const hiddenImpacts = (ioc.impacts ?? []).length - impacts.length;
  const kind = ioc.type === 'Hash' ? hashKind(ioc.value) : null;
  const perSite = (id: string) => seen.matches.filter((m) => m.customerId === id);

  return (
    <Sheet title="IoC" width={680} onClose={onClose}>
      <header className="flex flex-col gap-2 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px] leading-5 text-ink-2">
          <Pill tone="gray">{TYPE_LABEL[ioc.type]}</Pill>
          {kind && <span className="font-mono text-xs">{kind}</span>}
          <span>{ioc.customerId ? customerOf(ioc.customerId).name : 'Every Site'}</span>
        </div>
        <div className="flex items-start gap-1">
          <h2 className="min-w-0 flex-1 font-mono text-lg leading-7 break-all">{ioc.value}</h2>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground pointer-coarse:size-11"
            aria-label="Copy value"
            onClick={() => {
              void navigator.clipboard?.writeText(ioc.value);
              toast('Copied the value.');
            }}
          >
            <Copy />
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => navigate(`/ioc/lookup/${encodeURIComponent(ioc.value)}`)}>
            <Search />
            Look up
          </Button>
          {onRemove && (
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={onRemove}>
              <Trash2 />
              Remove from IoC
            </Button>
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-surface-2 p-3.5 sm:grid-cols-3">
        <Fact label="Received (ICT)" mono>
          {fmtDateTime(ioc.at)}
        </Fact>
        <Fact label="How">
          <Received ioc={ioc} />
        </Fact>
        <Fact label="Seen at">
          {plural(seen.sites.length + seen.hiddenSites, 'Site')} · {plural(seen.matches.length + seen.hiddenMatches, 'event')}
        </Fact>
        {ioc.note && (
          <div className="col-span-full">
            <Fact label="Note">{ioc.note}</Fact>
          </div>
        )}
      </dl>

      <Block title="Sites" aside={seen.sites.length ? 'where the value was seen' : undefined}>
        {seen.sites.length ? (
          <ul className="flex flex-col">
            {seen.sites.map((id) => {
              const list = perSite(id);
              const blocked = list.filter((m) => m.action === 'blocked').length;
              return (
                <li key={id} className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
                  <TenantCell customer={customerOf(id)} />
                  <span className="text-right text-xs leading-[18px] text-ink-2">
                    {list.length ? (
                      <>
                        {plural(list.length, 'event')}
                        {blocked ? ` · ${blocked} blocked` : ''}
                        <span className="block font-mono text-muted-foreground">last {fmtDateTime(list[0].at)}</span>
                      </>
                    ) : (
                      'Listed for this Site, no event yet'
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[13px] leading-5 text-muted-foreground">Not seen at any Site you can open yet.</p>
        )}
        <Hidden n={seen.hiddenSites} what="other Site" />
      </Block>

      <Block title="Matching events" aside={`${plural(seen.matches.length, 'event')} · newest first`}>
        <MatchList matches={seen.matches} limit={6} />
        <Hidden n={seen.hiddenMatches} what="event" />
      </Block>

      <Block title="Related incidents" aside={seen.related.length ? plural(seen.related.length, 'incident') : undefined}>
        {seen.related.length ? (
          <ul className="flex flex-col">
            {seen.related.map((inc) => (
              <li key={inc.id} className="border-b py-2 last:border-b-0">
                <a className="group block min-w-0" href={`#/case/${inc.id}`}>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-[13px] text-brand group-hover:underline">{inc.id}</span>
                    <SevTag severity={inc.severity} />
                    <StatusTag status={inc.status} />
                    <span className="ml-auto text-xs text-muted-foreground">{customerOf(inc.customerId).code}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] leading-5">{inc.title}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] leading-5 text-muted-foreground">No incident has this value.</p>
        )}
        <Hidden n={seen.hiddenIncidents} what="incident" />
      </Block>

      <Block title="Impact" aside="written by analysts, per Site">
        {impacts.length ? (
          <ul className="flex flex-col gap-2.5">
            {impacts.map((x) => (
              <li key={x.id} className="text-[13px] leading-5">
                <p className="text-xs leading-[18px] text-muted-foreground">
                  <span className="font-medium text-ink-2">{customerOf(x.customerId).code}</span> · {x.by} · <span className="font-mono">{fmtDateTime(x.at)}</span>
                </p>
                <p className="break-words">{x.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] leading-5 text-muted-foreground">No impact recorded yet.</p>
        )}
        <Hidden n={hiddenImpacts} what="note" />
        {canEdit && (seen.sites.length > 0 || ioc.customerId) && (
          <ImpactForm
            sites={[...new Set([...(ioc.customerId && seesCustomer(ioc.customerId) ? [ioc.customerId] : []), ...seen.sites])]}
            onSave={(customerId, text) => {
              const undo = recordIocImpact(ioc.id, { customerId, text, by: me.name, at: Date.now() });
              toast(`Recorded impact at ${customerOf(customerId).code}.`, undo);
            }}
          />
        )}
      </Block>
      <p className={NOTE}>{TZ_NOTE}</p>
    </Sheet>
  );
}

function ImpactForm({ sites, onSave }: { sites: string[]; onSave: (customerId: string, text: string) => void }) {
  const { customerOf } = useStore();
  const [open, setOpen] = useState(false);
  const [site, setSite] = useState(sites[0] ?? '');
  const [text, setText] = useState('');
  if (!open)
    return (
      <Button variant="outline" size="sm" className="mt-3 self-start pointer-coarse:min-h-11" onClick={() => setOpen(true)}>
        Record impact
      </Button>
    );
  return (
    <form
      className="mt-3 flex flex-col gap-2 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || !site) return;
        onSave(site, text.trim());
        setText('');
        setOpen(false);
      }}
    >
      <label className="sr-only" htmlFor="ioc-impact-site">
        Site
      </label>
      <NativeSelect id="ioc-impact-site" wrapperClassName="w-full" className="pointer-coarse:min-h-11" value={site} onChange={(e) => setSite(e.target.value)}>
        {sites.map((id) => (
          <option key={id} value={id}>
            {customerOf(id).code} · {customerOf(id).name}
          </option>
        ))}
      </NativeSelect>
      <label className="sr-only" htmlFor="ioc-impact-text">
        Impact
      </label>
      <Textarea id="ioc-impact-text" autoFocus rows={3} placeholder="What it did at this Site, e.g. hosts that contacted it, data sent, whether it was blocked" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" size="sm" className="pointer-coarse:min-h-11" disabled={!text.trim()}>
          Save impact
        </Button>
      </div>
    </form>
  );
}
