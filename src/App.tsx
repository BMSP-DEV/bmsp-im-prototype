import { useEffect } from 'react';
import { ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { homeFor, PAGE_RESOURCE, resourceOf } from './accounts';
import { CasePanel } from './case/CasePanel';
import { hasOpenLayer, isTyping, lettersOff, navigate, replaceRoute, useRoute, useStored } from './lib';
import { AccountsPage } from './pages/Accounts';
import { AdminPage } from './pages/Admin';
import { CasesPage } from './pages/Cases';
import { CustomersPage } from './pages/Customers';
import { DeliveriesPage } from './pages/Deliveries';
import { FlowPage } from './pages/Flow';
import { IocPage } from './pages/Ioc';
import { MyAccountPage } from './pages/MyAccount';
import { OverviewPage } from './pages/Overview';
import { PolicyPage } from './pages/Policy';
import { ReportsPage } from './pages/Reports';
import { SourcesPage } from './pages/Sources';
import { SendersPage } from './pages/Senders';
import { TemplatesPage } from './pages/Templates';
import { ViolationsPage } from './pages/Violations';
import { WorkPage } from './pages/Work';
import { CommandPalette } from './palette';
import { AppSidebar, Mark, PageBar } from './shell';
import { useStore } from './store';
import { Toast } from './ui';

/* Addresses from the previous prototype keep working. */
const MOVED: Record<string, string> = { queue: 'work', incident: 'work', dashboard: 'sla', 'admin-a': 'admin', 'admin-b': 'admin', 'admin-c': 'admin' };

export function App() {
  const route = useRoute();
  const { setPaletteOpen, visible, signedIn, can } = useStore();
  const page = route[0] ?? 'work';
  const resource = PAGE_RESOURCE[page];
  const allowed = !resource || can(resource, 'view');
  /* Wide screens start with the full sidebar; narrower ones start with icons, so a case keeps its two frames. */
  const [sidebarOpen, setSidebarOpen] = useStored<boolean>('sidebar-open', window.innerWidth >= 1600);

  useEffect(() => {
    if (MOVED[page]) replaceRoute(`/${MOVED[page]}${route[1] ? `/${route[1]}` : ''}`);
  }, [page, route]);

  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [page]);

  /* Each browser tab names its page and case, so an analyst with many tabs open can tell them apart. */
  const caseId = page === 'case' || page === 'work' ? route[1] : undefined;
  const caseTitle = caseId ? visible.find((i) => i.id === caseId)?.title : undefined;
  useEffect(() => {
    const names: Record<string, string> = { me: 'My account', accounts: 'Users & roles', work: 'Queue', cases: 'Incidents', case: 'Incident', sla: 'SLA & KPI', violations: 'Violations', customers: 'Customers', templates: 'Templates', ioc: 'IoC', deliveries: 'Outbox', senders: 'Mail senders', policy: 'Auto Incident Policy', flow: 'Flow status', sources: 'Log sources', reports: 'Reports', admin: 'Admin Console' };
    document.title = [caseId && caseTitle ? `${caseId} ${caseTitle}` : null, names[page] ?? 'Queue', 'IM2'].filter(Boolean).join(' · ');
  }, [page, caseId, caseTitle]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyK' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setPaletteOpen(true);
      }
      if (e.code === 'Slash' && !isTyping(e) && !hasOpenLayer() && !lettersOff()) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setPaletteOpen]);

  if (!signedIn) return <SignedOut />;

  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen} className="app" style={{ '--sidebar-width': '15rem' } as React.CSSProperties}>
        <button className="skip-link" onClick={() => document.getElementById('main')?.focus()}>
          Skip to main content
        </button>
        <AppSidebar page={page === 'case' ? 'cases' : page} />
        <SidebarInset className="main bg-card" id="main" tabIndex={-1}>
          {!allowed && resource && <NoAccess label={resourceOf(resource).label} />}
          {allowed && (
            <>
              {page === 'work' && <WorkPage caseId={route[1]} />}
              {page === 'cases' && <CasesPage />}
              {page === 'case' && route[1] && <CasePage id={route[1]} />}
              {page === 'sla' && <OverviewPage />}
              {page === 'customers' && <CustomersPage customerId={route[1]} />}
              {page === 'templates' && <TemplatesPage />}
              {page === 'ioc' && <IocPage />}
              {page === 'violations' && <ViolationsPage />}
              {page === 'deliveries' && <DeliveriesPage />}
              {page === 'senders' && <SendersPage senderId={route[1]} />}
              {page === 'policy' && <PolicyPage />}
              {page === 'flow' && <FlowPage />}
              {page === 'sources' && <SourcesPage />}
              {page === 'reports' && <ReportsPage />}
              {page === 'accounts' && <AccountsPage />}
              {page === 'me' && <MyAccountPage />}
              {page === 'admin' && <AdminPage />}
            </>
          )}
        </SidebarInset>
        <CommandPalette />
        <Toast />
      </SidebarProvider>
    </TooltipProvider>
  );
}

/* Prototype stand-in for Keycloak. In the product, Sign out goes to Keycloak's logout and the next visit to its
   sign-in page; IM2 draws neither. Nothing of IM2 shows here: no names, no counts. */
function SignedOut() {
  const { account, switchAccount, can } = useStore();
  return (
    <main className="grid min-h-svh place-items-center bg-background p-6">
      <div className="grid max-w-sm justify-items-center gap-3 text-center">
        <Mark />
        <h1 className="mt-2 text-lg leading-7 font-medium">Signed out</h1>
        <p className="text-sm leading-[22px] text-ink-2">In the real system, the sign-in page belongs to Keycloak, shared with the other SOC systems.</p>
        <Button
          variant="outline"
          className="mt-2 pointer-coarse:min-h-11"
          onClick={() => {
            switchAccount(account.id);
            navigate(`/${homeFor(can)?.to ?? 'work'}`);
          }}
        >
          Sign in again (prototype)
        </Button>
      </div>
    </main>
  );
}

/* A page the role does not reach. The menu hides it, so this is a link or a bookmark from before a role change. */
function NoAccess({ label }: { label: string }) {
  const { can, myRole } = useStore();
  const home = homeFor(can);
  return (
    <>
      <PageBar title={label} />
      <div className="grid flex-1 place-items-center p-6">
        <div className="grid max-w-sm justify-items-center gap-3 text-center">
          <ShieldOff className="size-6 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-medium">This account can't open {label}</h2>
          <p className="text-sm text-muted-foreground">{myRole ? `The ${myRole.name} role` : 'Your role'} doesn't see this menu. If you need it, ask an admin who manages Users & roles.</p>
          {home && (
            <Button variant="outline" onClick={() => navigate(`/${home.to}`)}>
              Go to {home.label}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

function CasePage({ id }: { id: string }) {
  return (
    <>
      <PageBar title={id} crumbs={[{ label: 'Incidents', href: '#/cases' }]} />
      <div className="case-page">
        <CasePanel key={id} id={id} mode="page" />
      </div>
    </>
  );
}
