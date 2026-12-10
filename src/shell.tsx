import { Fragment, type ReactNode } from 'react';
import { Activity, AtSign, Building2, ChevronsUpDown, FileText, Gauge, Inbox, LayoutTemplate, Moon, Search, Send, ShieldAlert, Siren, Sun, Table2, Terminal, Users, Workflow, Zap } from 'lucide-react';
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
import { fmtTime, groupViolations, navigate, slaOf, useNow, violationState } from './lib';
import { APP_VERSION, CUSTOMER_VIEW_ID } from './mock';
import { flowToHandle } from './flows';
import { ruleFor } from './policies';
import { reportsToHandle } from './reports';
import { sourcesToHandle } from './sources';
import { needsAction } from './sends';
import { useStore } from './store';
import type { Role } from './types';
import { RiskCells, RiskHead } from './ui';

/* The product mark is the SLA fuse: time used and time left. */
function Mark() {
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
  const { role, customers, incidents, scope, setScope } = useStore();
  const { isMobile, state } = useSidebar();
  const now = useNow(5000);

  if (role !== 'soc') {
    const own = customers.find((c) => c.id === CUSTOMER_VIEW_ID);
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" className="cursor-default hover:bg-transparent" tooltip={own?.name}>
            <Mark />
            <span className="grid flex-1 leading-tight">
              <span className="truncate font-medium text-foreground">{own?.name}</span>
              <span className="truncate text-xs text-muted-foreground">มุมมองลูกค้า</span>
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  const selected = scope ?? customers.map((c) => c.id);
  const toggle = (id: string) => {
    const next = selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id];
    setScope(next.length === customers.length || next.length === 0 ? null : next);
  };
  const names = customers.filter((c) => selected.includes(c.id));
  const label = scope === null ? 'ทุกลูกค้า' : names.length === 1 ? names[0].name : `ลูกค้า ${names.length} จาก ${customers.length} ราย`;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent" tooltip={`ลูกค้าที่ดู: ${label}`}>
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
            <RiskHead>ลูกค้าที่ดู</RiskHead>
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
              ดูทุกลูกค้า
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/* Four groups in the order of a shift: work the cases, watch the feeds, deliver to customers, then settings.
   An item with no page yet stays in its group, dimmed, and says it comes in a later round. */
type NavItem = { to: string; label: string; icon: typeof Inbox; soc: boolean; ready: boolean };
const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'ทำงาน',
    items: [
      { to: 'work', label: 'งาน', icon: Inbox, soc: false, ready: true },
      { to: 'cases', label: 'เคส', icon: Table2, soc: false, ready: true },
      { to: 'violations', label: 'Violations', icon: Siren, soc: true, ready: true },
      { to: 'ioc', label: 'IoC', icon: ShieldAlert, soc: true, ready: true },
    ],
  },
  {
    label: 'เฝ้าระวัง',
    items: [
      { to: 'sla', label: 'SLA และ KPI', icon: Gauge, soc: false, ready: true },
      { to: 'sources', label: 'Log Source', icon: Activity, soc: true, ready: true },
      { to: 'flow', label: 'Flow Status', icon: Workflow, soc: true, ready: true },
    ],
  },
  {
    label: 'ส่งถึงลูกค้า',
    items: [
      /* Daily first: the send log carries the mail that waits for a check or failed. The sender configs are set once. */
      { to: 'deliveries', label: 'ประวัติการส่ง', icon: Send, soc: true, ready: true },
      { to: 'templates', label: 'Template', icon: LayoutTemplate, soc: true, ready: true },
      { to: 'reports', label: 'รายงาน', icon: FileText, soc: true, ready: true },
      { to: 'senders', label: 'ผู้ส่งเมล', icon: AtSign, soc: true, ready: true },
    ],
  },
  {
    label: 'ตั้งค่า',
    items: [
      { to: 'customers', label: 'ลูกค้า', icon: Building2, soc: true, ready: true },
      { to: 'policy', label: 'Auto Incident Policy', icon: Zap, soc: true, ready: true },
      { to: 'accounts', label: 'บัญชีและสิทธิ์', icon: Users, soc: true, ready: false },
      { to: 'admin', label: 'Admin Console', icon: Terminal, soc: true, ready: false },
    ],
  },
];

/* Active is the one filled item, as in the reference; counts sit at the right edge. */
const ACTIVE = 'data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground';

function NavMain({ page }: { page: string }) {
  const { role, visible, customerOf, customers, iocs, violations, sends, smtps, policies, policySeen, channels, flowItems, sources, unmappedGroups, silenceH, reportIssues, setPaletteOpen, toast } = useStore();
  const { setOpenMobile } = useSidebar();
  const now = useNow(5000);
  const open = visible.filter((i) => i.status !== 'closed');
  const breached = open.filter((i) => slaOf(i, customerOf(i.customerId), now).level === 'bad').length;
  /* The same unit as the Violations tabs: a group of repeats is one decision. */
  const pendingViolations = groupViolations(violations.filter((v) => violationState(v) === 'pending')).length;
  /* Mail that is held for a check, failed, or has an unknown outcome, and nothing newer has taken over. */
  const mailToHandle = sends.filter(needsAction).length;
  const flowWaiting = flowToHandle(channels, flowItems, now);
  const sourcesWaiting = sourcesToHandle(sources, unmappedGroups, silenceH, now);
  const reportsWaiting = reportsToHandle(reportIssues, now);
  const unsetPolicies = policySeen.filter((x) => !ruleFor(policies, x.customerId, x.policy)).length;
  const counts: Record<string, number | undefined> = {
    cases: open.length,
    violations: pendingViolations,
    deliveries: mailToHandle,
    customers: customers.length,
    ioc: iocs.length,
    senders: smtps.length,
    flow: flowWaiting,
    sources: sourcesWaiting,
    reports: reportsWaiting,
    policy: policies.length,
  };
  const tooltips: Record<string, string> = {
    violations: `รอคัดกรอง ${pendingViolations} กลุ่ม`,
    deliveries: `ต้องจัดการ ${mailToHandle} เมล`,
    flow: `ต้องจัดการ ${flowWaiting} รายการ`,
    sources: `ต้องจัดการ ${sourcesWaiting} รายการ`,
    reports: `ต้องจัดการ ${reportsWaiting} ฉบับ`,
    policy: `${policies.length} กฎ · ยังไม่ได้ตั้ง ${unsetPolicies} ชื่อ`,
  };

  return (
    <>
      <SidebarGroup>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton variant="outline" tooltip="ค้นหา · Ctrl K" className="text-muted-foreground" onClick={() => setPaletteOpen(true)}>
              <Search />
              <span>ค้นหาเคส IP Hash</span>
              <Kbd className="ml-auto group-data-[collapsible=icon]:hidden">Ctrl K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
      {NAV.map((group) => {
        const items = group.items.filter((item) => role === 'soc' || !item.soc);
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
                        <SidebarMenuButton tooltip={`${item.label} · รอบถัดไป`} className="text-sidebar-foreground/70" onClick={() => toast(`${item.label} อยู่ในรอบถัดไป`)}>
                          <item.icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  }
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.to === 'work' && breached ? `${item.label} · เกิน SLA ${breached}` : tooltips[item.to] ? `${item.label} · ${tooltips[item.to]}` : item.label} className={ACTIVE}>
                        <a href={`#/${item.to}`} aria-current={active ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                          <item.icon />
                          <span>{item.label}</span>
                        </a>
                      </SidebarMenuButton>
                      {item.to === 'work' && breached > 0 && (
                        <>
                          <SidebarMenuBadge className="rounded-full bg-[var(--sev-critical-fill)] px-1.5 font-mono text-white peer-data-[active=true]/menu-button:text-white peer-hover/menu-button:text-white" title={`เกิน SLA ${breached} เคส`}>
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
  const { role, setRole, me, theme, setTheme, shortcuts, setShortcuts } = useStore();
  const { isMobile } = useSidebar();
  const pick = (value: string) => {
    setRole(value as Role);
    navigate('/work');
  };
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent" tooltip={`บัญชี ${me.name}`}>
              <Avatar className="size-8 rounded-md">
                <AvatarFallback className="rounded-md">{me.name.charAt(0)}</AvatarFallback>
              </Avatar>
              <span className="grid flex-1 leading-tight">
                <span className="truncate font-medium text-foreground">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground">{me.title}</span>
              </span>
              <ChevronsUpDown className="ml-auto text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-64" side={isMobile ? 'top' : 'right'} align="end" sideOffset={4}>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">ดูในมุมของ</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={role} onValueChange={pick}>
              <DropdownMenuRadioItem value="soc">SOC analyst</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="customer">ลูกค้า ศรีนคร โลจิสติกส์</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun /> : <Moon />}
              {theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
            </DropdownMenuItem>
            <DropdownMenuCheckboxItem checked={shortcuts} onCheckedChange={setShortcuts} onSelect={(e) => e.preventDefault()}>
              ปุ่มลัด J K A S /
            </DropdownMenuCheckboxItem>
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
    <Sidebar collapsible="icon" aria-label="เมนูหลัก">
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

function LiveClock() {
  const now = useNow(1000);
  return (
    <span className="live-clock" title="เวลาปัจจุบัน">
      <i aria-hidden="true" />
      {fmtTime(now, true)}
    </span>
  );
}

/* The top bar of every page: sidebar toggle, where you are, then the page's own tools on the right. */
export function PageBar({ title, crumbs, meta, children }: { title: ReactNode; crumbs?: { label: string; href: string }[]; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-bar">
      <SidebarTrigger className="-ml-1 text-muted-foreground" aria-label="ย่อหรือขยายเมนู" />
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
      {children && <div className="page-bar-tools">{children}</div>}
      <LiveClock />
    </header>
  );
}
