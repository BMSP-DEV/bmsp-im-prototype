import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, Globe, Lock, RotateCw, Search, ShieldAlert } from 'lucide-react';
import { fmtDateTime, fmtTime, navigate, plural } from '../../lib';
import { useStore } from '../../store';
import { ICON_SM, Pill, type Tone } from '../../ui';
import type { IocType } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { LINK, NOTE } from '../parts';
import { Hidden, MatchList, Received, TZ_NOTE, useSeen } from './Detail';
import { detect, fetchOsint, FLAKY_VALUE, hashKind, isInternal, normalize, OSINT, TYPE_LABEL, type OsintResult, type OsintSource, type Verdict } from './model';

const EXAMPLES: { value: string; label: string }[] = [
  { value: '203.0.113.36', label: 'Found inside and outside' },
  { value: '192.0.2.66', label: 'Known outside only' },
  { value: 'clean-site.example.org', label: 'Found nowhere' },
  { value: FLAKY_VALUE, label: 'A source fails' },
];

const VERDICT: Record<Verdict, { label: string; tone: Tone }> = {
  malicious: { label: 'Malicious', tone: 'red' },
  suspicious: { label: 'Suspicious', tone: 'amber' },
  harmless: { label: 'Harmless', tone: 'green' },
};

/* IM-18: one value, any value, looked up in IM2's own data and in the threat feeds the SOC may use.
   Address: #/ioc/lookup/<value>. The two halves never mix, so nobody reads a feed's opinion as a Site's event. */
export function LookupView({ query }: { query: string }) {
  const [text, setText] = useState(query);
  useEffect(() => setText(query), [query]);
  const go = (v: string) => navigate(`/ioc/lookup/${encodeURIComponent(v.trim())}`);

  return (
    <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]">
      <div className="mx-auto flex max-w-[1080px] flex-col gap-4 p-4 md:p-6">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) go(text);
          }}
        >
          <label className="sr-only" htmlFor="ioc-lookup">
            Value to look up
          </label>
          <InputGroup className="min-w-0 flex-[1_1_320px] pointer-coarse:min-h-11">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput id="ioc-lookup" className="font-mono" placeholder="IP, domain, URL, hash or email" value={text} spellCheck={false} autoComplete="off" onChange={(e) => setText(e.target.value)} />
          </InputGroup>
          <Button type="submit" className="pointer-coarse:min-h-11 max-sm:flex-1" disabled={!text.trim()}>
            Look up
          </Button>
        </form>
        {!query && (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] leading-5 text-ink-2">Look up any value, in the IoC list or not. Try one:</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((x) => (
                <Button key={x.value} variant="outline" size="sm" className="h-auto py-1.5 pointer-coarse:min-h-11" onClick={() => go(x.value)}>
                  <span className="font-mono">{x.value}</span>
                  <span className="text-xs text-muted-foreground">{x.label}</span>
                </Button>
              ))}
            </div>
          </div>
        )}
        {query && <Result key={query} raw={query} />}
      </div>
    </div>
  );
}

function Result({ raw }: { raw: string }) {
  const type = detect(raw);
  if (!type)
    return (
      <Alert variant="warning">
        <ShieldAlert />
        <AlertDescription>
          <p>
            IM2 can’t tell what <span className="font-mono break-all text-foreground">{raw}</span> is. Look up an IP address, domain, URL, MD5, SHA-1 or SHA-256 hash, email address or hostname.
          </p>
        </AlertDescription>
      </Alert>
    );
  const value = normalize(type, raw);
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-[13px] leading-5 text-ink-2">
          {TYPE_LABEL[type]}
          {type === 'Hash' && ` · ${hashKind(value)}`}
          {value !== raw.trim() && ' · refanged'}
        </p>
        <h2 className="font-mono text-xl leading-8 break-all">{value}</h2>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Internal value={value} />
        <External type={type} value={value} />
      </div>
      <p className={NOTE}>{TZ_NOTE}</p>
    </>
  );
}

function Panel({ icon, title, sub, children }: { icon: ReactNode; title: string; sub: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <header className="flex items-start gap-2.5">
        <span className="mt-0.5 text-muted-foreground">{icon}</span>
        <div className="min-w-0">
          <h3 className="text-base leading-6 font-medium">{title}</h3>
          <p className="text-xs leading-[18px] text-muted-foreground">{sub}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

function Internal({ value }: { value: string }) {
  const { customerOf, seesCustomer } = useStore();
  const seen = useSeen(value);
  const records = seen.records.filter((r) => !r.customerId || seesCustomer(r.customerId));
  const nothing = !seen.records.length && !seen.matches.length && !seen.related.length && !seen.hiddenMatches;
  return (
    <Panel icon={<Lock {...ICON_SM} />} title="In IM2" sub="IoC list, Violations, incident fields and SIEM log search. Only Sites in your customer access.">
      {nothing ? (
        <p className="rounded-lg bg-surface-2 p-3 text-[13px] leading-5 text-ink-2">Nothing in IM2 has this value: no IoC, no Violation, no incident field.</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ['Sites', seen.sites.length + seen.hiddenSites],
              ['Events', seen.matches.length + seen.hiddenMatches],
              ['Incidents', seen.related.length + seen.hiddenIncidents],
            ].map(([label, n]) => (
              <div key={label} className="rounded-lg bg-surface-2 py-2">
                <dd className="font-mono text-xl leading-7">{n}</dd>
                <dt className="text-xs text-muted-foreground">{label}</dt>
              </div>
            ))}
          </dl>
          <div>
            <h4 className="mb-1 text-[13px] font-medium">IoC list</h4>
            {records.length ? (
              <ul className="flex flex-col">
                {records.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b py-1.5 text-[13px] leading-5 last:border-b-0">
                    <span className="min-w-0">
                      {r.customerId ? customerOf(r.customerId).name : 'Every Site'} · <Received ioc={r} />
                      <span className="block font-mono text-xs text-muted-foreground">received {fmtDateTime(r.at)}</span>
                    </span>
                    <a className={LINK} href={`#/ioc/${r.id}`}>
                      Open IoC
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] leading-5 text-muted-foreground">Not in the IoC list{seen.records.length ? ' for your Sites' : ''}.</p>
            )}
          </div>
          <div>
            <h4 className="mb-1 text-[13px] font-medium">Events</h4>
            <MatchList matches={seen.matches} limit={4} />
            <Hidden n={seen.hiddenMatches} what="event" />
          </div>
          {seen.related.length > 0 && (
            <p className="text-[13px] leading-5">
              <span className="text-ink-2">Incidents: </span>
              {seen.related.map((i, n) => (
                <span key={i.id}>
                  {n > 0 && ', '}
                  <a className={cn(LINK, 'font-mono')} href={`#/case/${i.id}`}>
                    {i.id}
                  </a>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

type Slot = { attempt: number; result: OsintResult | null };

function External({ type, value }: { type: IocType; value: string }) {
  const { iocs, incidents, violations } = useStore();
  const internal = isInternal(type, value);
  const sources = OSINT.filter((s) => s.types.includes(type));
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  /* The feeds know the bad values the SOC has seen too: anything in IoC, a Violation or an incident. */
  const known = iocs.some((i) => i.value === value) || violations.some((v) => v.sourceIp === value || v.destination === value) || incidents.some((i) => i.groups.some((g) => g.items.some((f) => f.value === value)));

  const run = (id: OsintSource, attempt: number) => {
    setSlots((s) => ({ ...s, [id]: { attempt, result: null } }));
    void fetchOsint(id, value, known, attempt).then((result) => setSlots((s) => (s[id]?.attempt === attempt ? { ...s, [id]: { attempt, result } } : s)));
  };

  useEffect(() => {
    if (internal) return;
    sources.forEach((s) => run(s.id, 0));
    // One round per value; the Result is keyed by the value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = sources.map((s) => slots[s.id]?.result).filter((r): r is OsintResult => !!r);
  const found = done.filter((r) => r.state === 'found').length;

  return (
    <Panel icon={<Globe {...ICON_SM} />} title="Threat intelligence" sub="External sources the SOC is allowed to query. Their opinion, not an event at a Site.">
      {internal ? (
        <Alert variant="info">
          <Lock />
          <AlertDescription>
            <p>Not sent outside. {type === 'Host' ? 'A hostname' : 'A private address'} belongs to a customer’s own network, and customer data never leaves IM2.</p>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <p className="text-xs leading-[18px] text-ink-2">
            Sends only this value to {sources.map((s) => s.id).join(', ')}. Site names, incidents and logs are never sent.
          </p>
          <ul className="flex flex-col gap-2">
            {sources.map((s) => {
              const slot = slots[s.id];
              const r = slot?.result;
              return (
                <li key={s.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-medium">{s.id}</span>
                    {!r ? (
                      <span className="text-xs text-muted-foreground" aria-live="polite">
                        Checking…
                      </span>
                    ) : r.state === 'found' && r.verdict ? (
                      <Pill tone={VERDICT[r.verdict].tone}>{VERDICT[r.verdict].label}</Pill>
                    ) : r.state === 'none' ? (
                      <Pill tone="gray">No record</Pill>
                    ) : (
                      <Pill tone="red">Couldn’t reach</Pill>
                    )}
                    {r && <span className="ml-auto font-mono text-xs text-muted-foreground">{r.state === 'error' ? 'tried' : 'fetched'} {fmtTime(r.fetchedAt, true)}</span>}
                  </div>
                  {!r && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3.5 w-1/2" />
                    </div>
                  )}
                  {r?.state === 'found' && (
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px] leading-5 sm:grid-cols-3">
                      <div className="col-span-full">
                        <dt className="sr-only">Score</dt>
                        <dd>
                          <span className="font-mono">{r.score}</span>
                          {r.detail && <span className="text-ink-2"> · {r.detail}</span>}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">First seen</dt>
                        <dd className="font-mono text-xs">{r.firstSeen ? fmtDateTime(r.firstSeen) : '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Last seen</dt>
                        <dd className="font-mono text-xs">{r.lastSeen ? fmtDateTime(r.lastSeen) : '—'}</dd>
                      </div>
                      <div className="max-sm:col-span-full">
                        <a className={cn(LINK, 'inline-flex items-center gap-1 text-xs')} href={s.link(type, value)} target="_blank" rel="noreferrer noopener">
                          Open in {s.id}
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      </div>
                    </dl>
                  )}
                  {r?.state === 'none' && <p className="mt-1 text-[13px] leading-5 text-ink-2">{s.id} has no record of this value.</p>}
                  {r?.state === 'error' && (
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p className="min-w-0 flex-1 text-[13px] leading-5 text-bad">{r.error}</p>
                      <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => run(s.id, (slot?.attempt ?? 0) + 1)}>
                        <RotateCw />
                        Try again
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {done.length === sources.length && (
            <p className="text-[13px] leading-5 text-ink-2" aria-live="polite">
              {found ? `${plural(found, 'source')} of ${sources.length} know this value.` : done.some((r) => r.state === 'error') ? 'No source knows this value so far. One could not be reached.' : 'No external source knows this value.'}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
