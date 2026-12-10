import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { navigate, slaBand, slaOf } from './lib';
import { PAGE_RESOURCE } from './accounts';
import { useStore } from './store';
import { SevTag } from './ui';

interface Item {
  id: string;
  group: string;
  label: ReactNode;
  meta?: ReactNode;
  run: () => void;
}

/* One box to reach any case, IP, hash, customer or page. */
export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, visible, myCustomers: customers, iocs, customerOf, role, can, seesCustomer, theme, setTheme, setScope } = useStore();
  const [query, setQuery] = useState('');
  const close = () => setPaletteOpen(false);

  useEffect(() => {
    if (paletteOpen) setQuery('');
  }, [paletteOpen]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    const open = (path: string) => () => {
      navigate(path);
      setPaletteOpen(false);
    };

    /* Every result opens on the Work page, so without cases view there is nothing to open. */
    const cases = (can('cases') ? visible : [])
      .filter((inc) => {
        if (!q) return inc.status !== 'closed';
        const c = customerOf(inc.customerId);
        const hay = [inc.id, inc.securonixNo ?? '', inc.title, c.code, c.name, ...inc.groups.flatMap((g) => g.items.map((f) => f.value ?? ''))].join(' ').toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const rank = (i: typeof a) => {
          const s = slaOf(i, customerOf(i.customerId), now);
          return slaBand(s) * 1e14 + s.remaining;
        };
        return rank(a) - rank(b);
      })
      .slice(0, q ? 8 : 5)
      .map<Item>((inc) => ({
        id: inc.id,
        group: q ? 'Incidents' : 'Urgent incidents',
        label: inc.title,
        meta: (
          <>
            <SevTag severity={inc.severity} />
            <span className="text-xs text-muted-foreground">{customerOf(inc.customerId).name}</span>
            {/* IM-03: a search by Securonix No says which number matched. */}
            {q && inc.securonixNo?.includes(q) && <span className="font-mono text-xs text-muted-foreground">Securonix {inc.securonixNo}</span>}
          </>
        ),
        run: open(`/work/${inc.id}`),
      }));

    const iocItems =
      can('ioc') && can('cases') && q
        ? iocs
            .filter((i) => (!i.customerId || seesCustomer(i.customerId)) && i.value.toLowerCase().includes(q))
            .slice(0, 4)
            .map<Item>((i) => ({ id: i.id, group: 'IoC', label: <span className="mono">{i.value}</span>, meta: <span className="text-xs text-muted-foreground">{i.customerId ? customerOf(i.customerId).name : 'Every Site'}</span>, run: open(`/ioc/${i.id}`) }))
        : [];

    const customerItems =
      role === 'soc' && can('cases')
        ? customers
            .filter((c) => q && `${c.code} ${c.name}`.toLowerCase().includes(q))
            .map<Item>((c) => ({
              id: c.id,
              group: 'Customer queues',
              label: c.name,
              meta: <span className="font-mono text-xs text-muted-foreground">{c.code}</span>,
              run: () => {
                setScope([c.id]);
                open('/work')();
              },
            }))
        : [];

    const pages = (
      [
        ['/work', 'Go to Queue'],
        ['/cases', 'Go to Incidents'],
        ['/sla', 'Go to SLA & KPI'],
        ['/customers', 'Go to Customers'],
        ['/templates', 'Go to Templates'],
        ['/ioc', 'Go to IoC'],
      ] as [string, string][]
    ).filter(([path]) => can(PAGE_RESOURCE[path.slice(1)]));
    const commands = [
      ...pages.map<Item>(([path, label]) => ({ id: path, group: 'Commands', label, run: open(path) })),
      {
        id: 'theme',
        group: 'Commands',
        label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
        run: () => {
          setTheme(theme === 'dark' ? 'light' : 'dark');
          close();
        },
      },
    ].filter((c) => !q || String(c.label).toLowerCase().includes(q));

    return [...cases, ...iocItems, ...customerItems, ...commands];
    // close is recreated each render but only calls a stable setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, visible, customers, iocs, customerOf, role, can, seesCustomer, theme, setTheme, setScope, setPaletteOpen]);

  const groups = items.reduce<[string, Item[]][]>((list, item) => {
    const last = list[list.length - 1];
    if (last && last[0] === item.group) last[1].push(item);
    else list.push([item.group, [item]]);
    return list;
  }, []);

  /* shadcn's Command dialog; the list is ranked here (SLA first), so cmdk's own filter is off. */
  return (
    <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen} title="Search and commands" description="Search incidents, IPs, hashes, customers or commands" shouldFilter={false} showCloseButton={false} className="top-[18%] translate-y-0 sm:max-w-xl">
      <CommandInput placeholder="Search incidents, IPs, hashes, users, customers or commands" value={query} onValueChange={setQuery} />
      <CommandList className="max-h-[min(60vh,440px)]">
        <CommandEmpty>No results for “{query}”</CommandEmpty>
        {groups.map(([group, list]) => (
          <CommandGroup key={group} heading={group}>
            {list.map((item) => (
              <CommandItem key={`${group}-${item.id}`} value={`${group}-${item.id}`} onSelect={item.run} className="gap-3">
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.meta && <span className="flex flex-none items-center gap-1.5">{item.meta}</span>}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
