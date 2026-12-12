import { Fragment, type ReactNode } from 'react';
import { Activity, AtSign, Building2, ChevronsUpDown, Eye, FileText, Gauge, Inbox, LayoutTemplate, LogOut, Moon, Search, Send, ShieldAlert, Siren, Sun, Table2, UserRound, Users, Zap } from 'lucide-react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { fmtTime, groupViolations, navigate, plural, slaOf, useNow, useRoute, violationState } from './lib';
import { accountState, accountsToHandle, LEVEL_LABEL, PAGE_RESOURCE, resourceOf, ROLE_SIDE_LABEL } from './accounts';
import { Bell } from './Bell';
import { APP_VERSION } from './mock';
import { effectiveRule } from './policies';
import { reportsToHandle } from './reports';
import { sourcesToHandle } from './sources';
import { needsAction } from './sends';
import { useStore } from './store';
import { RiskCells, RiskHead } from './ui';

/* The product mark is the SLA fuse: time used and time left. */
export function Mark() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground group-data-[collapsible=icon]:size-8" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24">
        <rect x="3" y="6" width="18" height="4" rx="2" fill="currentColor" opacity="0.55" />
        <rect x="3" y="14" width="11" height="4" rx="2" fill="currentColor" />
      </svg>
    </span>
  );
}

/* Which customers the whole app is looking at: top of the sidebar, like an account switcher. */
function ScopeSwitcher() {
  const { role, account, myCustomers: customers, incidents, scope, setScope, ownCustomerId } = useStore();
  const { isMobile, state } = useSidebar();
  const now = useNow(5000);

  if (role !== 'soc') {
    const own = customers.find((c) => c.id === ownCustomerId);
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" className="cursor-default hover:bg-transparent" tooltip={own?.name}>
            <Mark />
            <span className="grid flex-1 leading-tight">
              <span className="truncate font-medium text-foreground">{own?.name}</span>
              <span className="truncate text-xs text-muted-foreground">Customer view</span>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  const selected = scope?.filter((id) => customers.some((c) => c.id === id)) ?? customers.map((c) => c.id);
  const toggle = (id: string) => {
    const next = selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id];
    setScope(next.length === customers.length || next.length === 0 ? null : next);
  };
  const names = customers.filter((c) => selected.includes(c.id));
  /* "All customers" only when the account really sees every customer; someone limited to two sees their two. */
  const all = scope === null || names.length === customers.length;
  const label = all && customers.length === 1 ? customers[0].name : all && account.customers === null ? 'All customers' : all ? `My ${plural(customers.length, 'customer')}` : names.length === 1 ? names[0].name : `${names.length} of ${plural(customers.length, 'customer')}`;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent" tooltip={`Customers in view: ${label}`}>
              <Mark />
              <span className="grid flex-1 leading-tight">
                <span className="truncate font-medium text-foreground">{label}</span>
                <span className="truncate text-xs text-muted-foreground">IM2 · SOC</span>
              </span>
              <ChevronsUpDown className="ml-auto text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          {/* Two number columns under their own headings, so the eye runs straight down the SLA risk. */}
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-80" align="start" side={isMobile || state === 'expanded' ? 'bottom' : 'right'} sideOffset={4}>
            <RiskHead>Customers in view</RiskHead>
            {customers.map((c) => (
              <DropdownMenuCheckboxItem key={c.id} checked={selected.includes(c.id)} onCheckedChange={() => toggle(c.id)} onSelect={(e) => e.preventDefault()}>
                <span className="flex-1 truncate">{c.name}</span>
                <RiskCells customer={c} open={incidents.filter((i) => i.customerId === c.id && i.status !== 'closed')} now={now} />
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            {/* The icon sits in the check column, so the words start where the names do. */}
            <DropdownMenuItem disabled={scope === null} onSelect={() => setScope(null)}>
              <Building2 />
              Show all customers
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/* Four groups in the order of a shift: work the cases, watch the feeds, deliver to customers, then settings.
   An item with no page yet stays in its group, dimmed, and says it comes in a later round. */
type NavItem = { to: string; label: string; icon: typeof Inbox; ready: boolean };
const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'Work',
    items: [
      { to: 'work', label: 'Queue', icon: Inbox, ready: true },
      { to: 'cases', label: 'Incidents', icon: Table2, ready: true },
      { to: 'violations', label: 'Violations', icon: Siren, ready: true },
      { to: 'ioc', label: 'IoC', icon: ShieldAlert, ready: true },
    ],
  },
  {
    label: 'Monitoring',
    items: [
      { to: 'sla', label: 'SLA & KPI', icon: Gauge, ready: true },
      { to: 'sources', label: 'Log sources', icon: Activity, ready: true },
    ],
  },
  {
    label: 'Customer delivery',
    items: [
      /* Daily first: the send log carries the mail that waits for a check or failed. The sender configs are set once. */
      { to: 'deliveries', label: 'Outbox', icon: Send, ready: true },
      { to: 'templates', label: 'Templates', icon: LayoutTemplate, ready: true },
      { to: 'reports', label: 'Reports', icon: FileText, ready: true },
      { to: 'senders', label: 'Mail senders', icon: AtSign, ready: true },
    ],
  },
  {
    label: 'Settings',
    items: [
      { to: 'customers', label: 'Customers', icon: Building2, ready: true },
      { to: 'policy', label: 'Auto Incident Policy', icon: Zap, ready: true },
      { to: 'accounts', label: 'Users & roles', icon: Users, ready: true },
    ],
  },
];

/* Active is the one filled item, as in the reference; counts sit at the right edge. */
const ACTIVE = 'data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground';

function NavMain({ page }: { page: string }) {
  const { can, accounts, visible, customerOf, customers, iocs, violations, sends, smtps, policies, policySeen, policyDefaults, policyDefaultUse, sources, unmappedGroups, silenceH, reportIssues, setPaletteOpen, toast } = useStore();
  const { setOpenMobile } = useSidebar();
  const now = useNow(5000);
  const open = visible.filter((i) => i.status !== 'closed');
  const breached = open.filter((i) => slaOf(i, customerOf(i.customerId), now).level === 'bad').length;
  /* The same unit as the Violations tabs: a group of repeats is one decision. */
  const pendingViolations = groupViolations(violations.filter((v) => violationState(v) === 'pending')).length;
  /* Mail that is held for a check, failed, or has an unknown outcome, and nothing newer has taken over. */
  const mailToHandle = sends.filter(needsAction).length;
  const sourcesWaiting = sourcesToHandle(sources, unmappedGroups, silenceH, now);
  const reportsWaiting = reportsToHandle(reportIssues, now);
  const unsetPolicies = policySeen.filter((x) => !effectiveRule(policies, policyDefaults, policyDefaultUse, x.customerId, x.policy).rule).length;
  const accountsWaiting = accountsToHandle(accounts, now);
  const counts: Record<string, number | undefined> = {
    cases: open.length,
    violations: pendingViolations,
    deliveries: mailToHandle,
    customers: customers.length,
    ioc: iocs.length,
    senders: smtps.length,
    sources: sourcesWaiting,
    reports: reportsWaiting,
    policy: policies.length,
    accounts: accountsWaiting,
  };
  const needs = (n: number, one: string) => `${plural(n, one)} ${n === 1 ? 'needs' : 'need'} attention`;
  const tooltips: Record<string, string> = {
    violations: `${plural(pendingViolations, 'group')} to triage`,
    deliveries: needs(mailToHandle, 'email'),
    sources: needs(sourcesWaiting, 'item'),
    reports: needs(reportsWaiting, 'edition'),
    policy: `${plural(policies.length, 'rule')} · ${plural(unsetPolicies, 'policy name')} not set`,
    accounts: needs(accountsWaiting, 'account'),
  };

  return (
    <>
      <SidebarGroup>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton variant="outline" tooltip="Search · Ctrl K" className="text-muted-foreground" onClick={() => setPaletteOpen(true)}>
              <Search />
              <span>Search incidents, IPs</span>
              <Kbd className="ml-auto group-data-[collapsible=icon]:hidden">Ctrl K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
      {NAV.map((group) => {
        /* The menu shows what the role can see; the same rule guards each page. */
        const items = group.items.filter((item) => can(PAGE_RESOURCE[item.to], 'view'));
        if (!items.length) return null;
        return (
          <SidebarGroup key={group.label} className="pt-0">
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((item) => {
                  const active = page === item.to;
                  const count = counts[item.to];
                  if (!item.ready) {
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton tooltip={`${item.label} · Coming in a later phase`} className="text-sidebar-foreground/70" onClick={() => toast(`${item.label} is coming in a later phase.`)}>
                          <item.icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  }
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.to === 'work' && breached ? `${item.label} · ${breached} SLA breached` : tooltips[item.to] ? `${item.label} · ${tooltips[item.to]}` : item.label} className={ACTIVE}>
                        <a href={`#/${item.to}`} aria-current={active ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                          <item.icon />
                          <span>{item.label}</span>
                        </a>
                      </SidebarMenuButton>
                      {item.to === 'work' && breached > 0 && (
                        <>
                          <SidebarMenuBadge className="rounded-full bg-[var(--sev-critical-fill)] px-1.5 font-mono text-white peer-data-[active=true]/menu-button:text-white peer-hover/menu-button:text-white" title={`${plural(breached, 'incident')} SLA breached`}>
                            {breached}
                          </SidebarMenuBadge>
                          <span className="pointer-events-none absolute top-1 right-1 hidden size-2 rounded-full bg-[var(--sev-critical-fill)] ring-2 ring-sidebar group-data-[collapsible=icon]:block" aria-hidden="true" />
                        </>
                      )}
                      {count !== undefined && <SidebarMenuBadge className="font-mono font-normal text-muted-foreground peer-data-[active=true]/menu-button:text-sidebar-primary-foreground">{count}</SidebarMenuBadge>}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        );
      })}
    </>
  );
}

function NavUser() {
  const { account, myRole, accounts, roles, switchAccount, signOut, shortcuts, setShortcuts } = useStore();
  const { isMobile } = useSidebar();
  const now = useNow(30000);
  /* Prototype only: anyone who could sign in right now. */
  const people = accounts.filter((a) => ['active', 'setup-2fa'].includes(accountState(a, now)));
  const sides = (['soc', 'customer'] as const).map((side) => ({ side, list: people.filter((a) => roles.find((r) => r.id === a.roleId)?.side === side) }));
  const pick = (id: string) => {
    switchAccount(id);
    navigate('/work');
  };
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent" tooltip={`Account: ${account.short}`}>
              <Avatar className="size-8 rounded-md">
                <AvatarFallback className="rounded-md">{account.name.charAt(0)}</AvatarFallback>
              </Avatar>
              <span className="grid flex-1 leading-tight">
                <span className="truncate font-medium text-foreground">{account.short}</span>
                <span className="truncate text-xs text-muted-foreground">{myRole?.name ?? account.title}</span>
              </span>
              <ChevronsUpDown className="ml-auto text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-64" side={isMobile ? 'top' : 'right'} align="end" sideOffset={4}>
            <DropdownMenuLabel className="grid gap-0.5 font-normal">
              <span className="truncate text-sm font-medium">{account.name}</span>
              <span className="truncate font-mono text-xs text-muted-foreground">{account.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => navigate('/me')}>
              <UserRound />
              My account
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Users />
                Switch user (prototype)
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-64">
                <DropdownMenuRadioGroup value={account.id} onValueChange={pick}>
                  {sides.map(({ side, list }) => (
                    <Fragment key={side}>
                      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{ROLE_SIDE_LABEL[side]}</DropdownMenuLabel>
                      {list.map((a) => (
                        <DropdownMenuRadioItem key={a.id} value={a.id}>
                          <span className="flex-1 truncate">{a.short}</span>
                          <span className="truncate text-xs text-muted-foreground">{roles.find((r) => r.id === a.roleId)?.name}</span>
                        </DropdownMenuRadioItem>
                      ))}
                    </Fragment>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={shortcuts} onCheckedChange={setShortcuts} onSelect={(e) => e.preventDefault()}>
              Shortcuts J K A S /
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={signOut}>
              <LogOut />
              Sign out
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="font-mono text-xs font-normal text-muted-foreground">{APP_VERSION}</DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function AppSidebar({ page }: { page: string }) {
  return (
    <Sidebar collapsible="icon" aria-label="Main menu">
      {/* Same height as every page's top bar, so the two hairlines meet. */}
      <SidebarHeader className="h-[52px] justify-center border-b border-sidebar-border px-2 py-0">
        <ScopeSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <NavMain page={page} />
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}


/* Light or dark, at the bar's right end on every page, before the clock: a switch whose thumb carries the
   sun or the moon, the other one faint in the track. On is dark. */
function ThemeSwitch() {
  const { theme, setTheme } = useStore();
  const dark = theme === 'dark';
  return (
    <SwitchPrimitive.Root
      checked={dark}
      onCheckedChange={(on) => setTheme(on ? 'dark' : 'light')}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="relative inline-flex h-6 w-11 flex-none items-center rounded-full border border-line-2 bg-surface-2 p-0.5 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Sun aria-hidden="true" className="absolute left-1.5 size-3 text-muted-foreground" />
      <Moon aria-hidden="true" className="absolute right-1.5 size-3 text-muted-foreground" />
      <SwitchPrimitive.Thumb className="relative z-10 grid size-[18px] place-items-center rounded-full bg-foreground text-background shadow-sm transition-transform duration-200 data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0">
        {dark ? <Moon aria-hidden="true" className="size-3" /> : <Sun aria-hidden="true" className="size-3" />}
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}

function LiveClock() {
  const now = useNow(1000);
  return (
    <span className="live-clock" title="Current time">
      <i aria-hidden="true" />
      {fmtTime(now, true)}
    </span>
  );
}

/* The top bar of every page: sidebar toggle, where you are, then the page's own tools on the right. */
/* Every page says so when the role can only look: the buttons that would change something are not there, and this is why. */
function ReadOnlyNote() {
  const { can, myRole } = useStore();
  const resource = PAGE_RESOURCE[useRoute()[0] ?? 'work'];
  if (!resource || !can(resource, 'view')) return null;
  const def = resourceOf(resource);
  /* The level just above seeing: Edit in every area that has more than View. */
  const next = def.levels[def.levels.indexOf('view') + 1];
  if (!next || can(resource, next)) return null;
  const adds = myRole?.side === 'customer' ? def.customerAdds?.[next] : def.adds[next];
  return (
    <span className="ml-1 inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={`The ${myRole?.name ?? ''} role is view only.${adds ? ` ${LEVEL_LABEL[next]} access adds: ${adds}` : ''}`} data-readonly>
      <Eye className="size-3.5 flex-none" aria-hidden="true" />
      <span className="truncate">
        View only<span className="max-lg:hidden"> · The {myRole?.name} role can't edit {def.label}</span>
      </span>
    </span>
  );
}

export function PageBar({ title, crumbs, meta, children }: { title: ReactNode; crumbs?: { label: string; href: string }[]; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-bar">
      <SidebarTrigger className="-ml-1 text-muted-foreground" aria-label="Collapse or expand menu" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      {crumbs ? (
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            {crumbs.map((c) => (
              <Fragment key={c.href}>
                <BreadcrumbItem>
                  <BreadcrumbLink href={c.href} className="text-base">
                    {c.label}
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
              </Fragment>
            ))}
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-mono text-sm">{title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      ) : (
        <h1 className="page-bar-title">{title}</h1>
      )}
      {meta}
      <ReadOnlyNote />
      {children && <div className="page-bar-tools">{children}</div>}
      {/* The bell slot, right before the clock: the light/dark switch, then the bell. */}
      <span className="page-bar-bell gap-2">
        <ThemeSwitch />
        <Bell />
      </span>
      <LiveClock />
    </header>
  );
}
