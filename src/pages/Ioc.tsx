import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, FileUp, Plus, Search } from 'lucide-react';
import { fmtDateTime, navigate, plural, replaceRoute, useMemory, useRoute } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { EmptyState, ICON, MultiMenu, ON, Tabs, TenantCell } from '../ui';
import type { Ioc } from '../types';
import { cn } from '@/components/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AddSheet } from './ioc/AddSheet';
import { IocDetail, TZ_NOTE } from './ioc/Detail';
import { ImportSheet } from './ioc/ImportSheet';
import { LookupView } from './ioc/Lookup';
import { CHANNEL_LABEL, channelOf, IOC_TYPES, TYPE_LABEL } from './ioc/model';
import { LINK } from './parts';

/* IoC: the list (#/ioc, #/ioc/<id> with that IoC open) and the lookup (#/ioc/lookup/<value>). */

const SINCE = [
  { id: 'any', label: 'Any time', ms: 0 },
  { id: '24h', label: 'Last 24 h', ms: 86_400_000 },
  { id: '7d', label: 'Last 7 days', ms: 7 * 86_400_000 },
  { id: '30d', label: 'Last 30 days', ms: 30 * 86_400_000 },
] as const;
type Since = (typeof SINCE)[number]['id'];
const EVERY = '*';

export function IocPage() {
  const { iocs, customers, customerOf, removeIoc, restoreIoc, toast, can, seesCustomer } = useStore();
  const route = useRoute();
  const tab = route[1] === 'lookup' ? 'lookup' : 'list';
  const openId = tab === 'list' ? route[1] : undefined;
  const canEdit = can('ioc', 'edit');
  const [sheet, setSheet] = useState<'add' | 'import' | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  useEffect(() => {
    if (!fresh.length) return;
    const t = window.setTimeout(() => setFresh([]), 2600);
    return () => window.clearTimeout(t);
  }, [fresh]);

  /* A value isolated by mistake can be taken out; the incident history keeps both steps. */
  const remove = (item: Ioc) => {
    const short = item.value.length > 22 ? `${item.value.slice(0, 22)}…` : item.value;
    removeIoc(item, `Removed ${short} from IoC`);
    toast(`Removed ${short} from IoC.`, () => restoreIoc(item, `Restored ${short} to IoC`));
    if (openId === item.id) replaceRoute('/ioc');
  };

  const [types, setTypes] = useMemory<string[]>('ioc:types', []);
  const [customerIds, setCustomerIds] = useMemory<string[]>('ioc:customers', []);
  const [channels, setChannels] = useMemory<string[]>('ioc:channels', []);
  const [since, setSince] = useMemory<Since>('ioc:since', 'any');
  const [newest, setNewest] = useMemory('ioc:newest', true);
  const [text, setText] = useMemory('ioc:text', '');
  const q = text.trim().toLowerCase();
  const now = Date.now();
  const sinceMs = SINCE.find((s) => s.id === since)!.ms;
  /* IoCs kept for a Site outside the account's customer access stay out of the list; IoCs for every Site show. */
  const mine = iocs.filter((i) => !i.customerId || seesCustomer(i.customerId));
  const rows = mine
    .filter((i) => !customerIds.length || customerIds.includes(i.customerId ?? EVERY))
    .filter((i) => !types.length || types.includes(i.type))
    .filter((i) => !channels.length || channels.includes(channelOf(i)))
    .filter((i) => !sinceMs || now - i.at <= sinceMs)
    .filter((i) => !q || `${i.value} ${i.incidentId ?? ''} ${i.file ?? ''} ${i.note ?? ''} ${i.by}`.toLowerCase().includes(q))
    .sort((a, b) => (newest ? b.at - a.at : a.at - b.at));
  const open = openId ? mine.find((i) => i.id === openId) : undefined;
  const filtered = Boolean(types.length || customerIds.length || channels.length || since !== 'any' || q);
  const clear = () => {
    setTypes([]);
    setCustomerIds([]);
    setChannels([]);
    setSince('any');
    setText('');
  };
  const sinceLabel = SINCE.find((s) => s.id === since)!.label;

  return (
    <>
      <PageBar title="IoC" meta={<span className="font-mono text-sm text-muted-foreground">{mine.length}</span>}>
        {canEdit && (
          <>
            <Button variant="outline" aria-label="Import IoCs" title="Import IoCs from a file" className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11" onClick={() => setSheet('import')}>
              <FileUp />
              <span className="max-sm:hidden">Import</span>
            </Button>
            <Button aria-label="Add IoC" title="Add IoC" className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11" onClick={() => setSheet('add')}>
              <Plus />
              <span className="max-sm:hidden">Add IoC</span>
            </Button>
          </>
        )}
      </PageBar>
      <Tabs
        className="flex-none"
        listClassName="px-4"
        panelId="ioc-panel"
        value={tab}
        onChange={(t) => replaceRoute(t === 'list' ? '/ioc' : '/ioc/lookup')}
        tabs={[
          { id: 'list', label: 'List', count: mine.length },
          { id: 'lookup', label: 'Lookup' },
        ]}
      />
      <div id="ioc-panel" role="tabpanel" aria-labelledby={`ioc-panel-tab-${tab}`} className="page">
        {tab === 'lookup' ? (
          <LookupView query={route[2] ?? ''} />
        ) : (
          <>
            <div className="flex flex-none flex-wrap items-center gap-1.5 border-b px-4 py-3">
              <label className="sr-only" htmlFor="ioc-text">
                Search IoC
              </label>
              <InputGroup className="w-[260px] max-md:w-full pointer-coarse:min-h-11">
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput id="ioc-text" placeholder="Search value, incident no. or file" value={text} onChange={(e) => setText(e.target.value)} />
              </InputGroup>
              <MultiMenu label="Type" selected={types} onChange={setTypes} options={IOC_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} />
              <MultiMenu
                label="Site"
                selected={customerIds}
                onChange={setCustomerIds}
                options={[{ value: EVERY, label: 'Every Site' }, ...customers.filter((c) => seesCustomer(c.id)).map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))]}
              />
              <MultiMenu label="Received via" selected={channels} onChange={setChannels} options={(['incident', 'manual', 'import'] as const).map((c) => ({ value: c, label: CHANNEL_LABEL[c] }))} />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className={cn(since !== 'any' && ON)}>
                    {since === 'any' ? 'Received' : sinceLabel}
                    <ChevronDown className="text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  <DropdownMenuRadioGroup value={since} onValueChange={(v) => setSince(v as Since)}>
                    {SINCE.map((s) => (
                      <DropdownMenuRadioItem key={s.id} value={s.id}>
                        {s.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              {filtered && (
                <Button variant="ghost" size="sm" className="text-ink-2" onClick={clear}>
                  Clear
                </Button>
              )}
              <span className="ml-auto text-xs text-muted-foreground max-md:hidden">{TZ_NOTE}</span>
            </div>
            <Card variant="pane" role="region" aria-label="IoC list" className="min-h-0 flex-1 gap-0 overflow-hidden py-0">
              <Table containerClassName="min-h-0 flex-1 overflow-auto max-md:hidden">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Type</TableHead>
                    <TableHead className="cell-title">Value</TableHead>
                    <TableHead className="max-lg:hidden">Site</TableHead>
                    <TableHead>Received via</TableHead>
                    <TableHead aria-sort={newest ? 'descending' : 'ascending'} className="w-[150px]">
                      <button className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground" title="Indochina Time, UTC+7. Click to sort." onClick={() => setNewest((x) => !x)}>
                        Received (ICT)
                        {newest ? <ArrowDown className="size-3.5" aria-label="newest first" /> : <ArrowUp className="size-3.5" aria-label="oldest first" />}
                      </button>
                    </TableHead>
                    {canEdit && <TableHead aria-label="Actions" className="w-[92px]" />}
                    <TableHead className="w-8" aria-label="Open" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((i) => (
                    <TableRow key={i.id} className={cn('cursor-pointer focus-within:bg-surface-2', fresh.includes(i.id) && '[&>td]:animate-[row-flash_2.4s_var(--ease)]')} onClick={() => navigate(`/ioc/${i.id}`)}>
                      <TableCell>
                        <Badge variant="secondary" className="rounded-md px-1.5 font-mono text-ink-2">
                          {i.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="cell-title">
                        <a className="block truncate font-mono font-medium text-foreground" title={i.value} href={`#/ioc/${i.id}`} onClick={(e) => e.stopPropagation()}>
                          {i.value}
                        </a>
                        {i.note && <span className="block truncate text-xs leading-[18px] text-muted-foreground">{i.note}</span>}
                      </TableCell>
                      <TableCell className="max-lg:hidden">{i.customerId ? <TenantCell customer={customerOf(i.customerId)} /> : <span className="text-[13px] text-ink-2">Every Site</span>}</TableCell>
                      <TableCell>
                        <span className="block text-[13px] leading-5">{CHANNEL_LABEL[channelOf(i)]}</span>
                        <span className="block max-w-[220px] truncate text-xs leading-[18px] text-muted-foreground">
                          {channelOf(i) === 'import' && i.file ? (
                            <span className="font-mono">{i.file}</span>
                          ) : i.incidentId ? (
                            <a className={cn(LINK, 'font-mono')} href={`#/case/${i.incidentId}`} onClick={(e) => e.stopPropagation()}>
                              {i.incidentId}
                            </a>
                          ) : null}
                          {(i.file || i.incidentId) && ' · '}
                          {i.by}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-[13px] whitespace-nowrap text-ink-2">{fmtDateTime(i.at)}</TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Remove ${i.value} from IoC`}
                            onClick={(e) => {
                              e.stopPropagation();
                              remove(i);
                            }}
                          >
                            Remove
                          </Button>
                        </TableCell>
                      )}
                      <TableCell className="w-8">
                        <ChevronRight {...ICON} className="text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  ))}
                  {rows.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={canEdit ? 7 : 6} className="h-auto p-0 whitespace-normal">
                        <EmptyState title={filtered ? 'No IoCs match these filters' : 'No IoCs yet'} />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <ul className="min-h-0 flex-1 overflow-auto md:hidden" aria-label="IoCs">
                {rows.map((i) => (
                  <li key={i.id} className={cn('border-b', fresh.includes(i.id) && 'animate-[row-flash_2.4s_var(--ease)]')}>
                    <a href={`#/ioc/${i.id}`} className="flex min-h-11 flex-col gap-1 px-4 py-3 active:bg-surface-2">
                      <span className="flex items-center gap-2">
                        <Badge variant="secondary" className="rounded-md px-1.5 font-mono text-ink-2">
                          {i.type}
                        </Badge>
                        <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-medium">{i.value}</span>
                        <ChevronRight {...ICON} className="flex-none text-muted-foreground" />
                      </span>
                      <span className="flex flex-wrap justify-between gap-x-3 text-xs leading-[18px] text-muted-foreground">
                        <span className="min-w-0 truncate">
                          {i.customerId ? customerOf(i.customerId).code : 'Every Site'} · {CHANNEL_LABEL[channelOf(i)]} · {i.by}
                        </span>
                        <span className="font-mono">{fmtDateTime(i.at)}</span>
                      </span>
                    </a>
                  </li>
                ))}
                {rows.length === 0 && <EmptyState title={filtered ? 'No IoCs match these filters' : 'No IoCs yet'} />}
                <li className="px-4 py-3 text-xs text-muted-foreground">{TZ_NOTE}</li>
              </ul>
              {mine.length < iocs.length && (
                <p className="flex-none border-t px-4 py-2 text-xs text-muted-foreground">{plural(iocs.length - mine.length, 'IoC')} kept for Sites outside your customer access are not shown.</p>
              )}
            </Card>
          </>
        )}
      </div>
      {open && <IocDetail key={open.id} ioc={open} onClose={() => replaceRoute('/ioc')} onRemove={canEdit ? () => remove(open) : undefined} />}
      {sheet === 'add' && <AddSheet onClose={() => setSheet(null)} onAdded={(id) => setFresh([id])} />}
      {sheet === 'import' && <ImportSheet onClose={() => setSheet(null)} onImported={setFresh} />}
    </>
  );
}
