import { ChevronRight, Search } from 'lucide-react';
import { fmtDateTime, navigate, useMemory } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { EmptyState, ICON, MultiMenu, Person, TenantCell } from '../ui';
import type { Ioc } from '../types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export function IocPage() {
  const { iocs, customers, customerOf, removeIoc, restoreIoc, toast, can } = useStore();
  const canRemove = can('ioc', 'edit');
  /* A value isolated by mistake can be taken out; the case history keeps both steps. */
  const remove = (item: Ioc) => {
    const short = item.value.length > 22 ? `${item.value.slice(0, 22)}…` : item.value;
    removeIoc(item, `Removed ${short} from IoC`);
    toast(`Removed ${short} from IoC.`, () => restoreIoc(item, `Restored ${short} to IoC`));
  };
  const [types, setTypes] = useMemory<string[]>('ioc:types', []);
  const [customerIds, setCustomerIds] = useMemory<string[]>('ioc:customers', []);
  const [text, setText] = useMemory('ioc:text', '');
  const q = text.trim().toLowerCase();
  const rows = iocs
    .filter((i) => !customerIds.length || customerIds.includes(i.customerId))
    .filter((i) => !types.length || types.includes(i.type))
    .filter((i) => !q || `${i.value} ${i.incidentId}`.toLowerCase().includes(q));

  return (
    <>
      <PageBar title="IoC" meta={<span className="font-mono text-sm text-muted-foreground">{rows.length}</span>} />
    <div className="page">
      <div className="flex flex-none flex-wrap items-center gap-1.5 border-b px-4 py-3">
        <label className="sr-only" htmlFor="ioc-text">
          Search IoC
        </label>
        <InputGroup className="w-[260px] max-md:w-full pointer-coarse:min-h-11">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput id="ioc-text" placeholder="Search value or incident no." value={text} onChange={(e) => setText(e.target.value)} />
        </InputGroup>
        <MultiMenu label="Type" selected={types} onChange={setTypes} options={['IP', 'Hash', 'Host'].map((t) => ({ value: t, label: t }))} />
        <MultiMenu label="Customer" selected={customerIds} onChange={setCustomerIds} options={customers.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))} />
      </div>
      <Card variant="pane" role="region" aria-label="IoC list" className="min-h-0 flex-1 gap-0 overflow-hidden py-0">
        <Table containerClassName="min-h-0 flex-1 overflow-auto">
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead className="cell-title">Value</TableHead>
              <TableHead className="col-customer">Customer</TableHead>
              <TableHead>Source incident</TableHead>
              <TableHead className="col-assignee">Added by</TableHead>
              <TableHead className="col-detected">Added</TableHead>
              {canRemove && <TableHead aria-label="Actions" />}
              <TableHead className="cell-chevron w-8" aria-label="Open incident" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((i) => (
              <TableRow key={i.id} className="cursor-pointer focus-within:bg-surface-2" onClick={() => navigate(`/case/${i.incidentId}`)}>
                <TableCell>
                  <Badge variant="secondary" className="rounded-md px-1.5 font-mono text-ink-2">
                    {i.type}
                  </Badge>
                </TableCell>
                <TableCell className="cell-title">
                  <span className="block truncate font-mono font-medium text-foreground" title={i.value}>
                    {i.value}
                  </span>
                </TableCell>
                <TableCell className="col-customer">
                  <TenantCell customer={customerOf(i.customerId)} />
                </TableCell>
                <TableCell>
                  <a className="font-mono underline-offset-3 hover:underline" href={`#/case/${i.incidentId}`} onClick={(e) => e.stopPropagation()}>
                    {i.incidentId}
                  </a>
                </TableCell>
                <TableCell className="col-assignee">
                  <Person name={i.by} />
                </TableCell>
                <TableCell className="col-detected font-mono text-muted-foreground">{fmtDateTime(i.at)}</TableCell>
                {canRemove && (
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm"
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
                <TableCell className="cell-chevron w-8">
                  <ChevronRight {...ICON} className="text-muted-foreground" />
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={canRemove ? 8 : 7} className="h-auto p-0 whitespace-normal">
                  <EmptyState title="No IoCs match these filters" />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
    </>
  );
}
