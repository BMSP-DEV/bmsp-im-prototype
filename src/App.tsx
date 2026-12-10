import { useEffect } from 'react';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CasePanel } from './case/CasePanel';
import { hasOpenLayer, isTyping, lettersOff, navigate, replaceRoute, useRoute, useStored } from './lib';
import { CasesPage } from './pages/Cases';
import { CustomersPage } from './pages/Customers';
import { DeliveriesPage } from './pages/Deliveries';
import { FlowPage } from './pages/Flow';
import { IocPage } from './pages/Ioc';
import { OverviewPage } from './pages/Overview';
import { PolicyPage } from './pages/Policy';
import { ReportsPage } from './pages/Reports';
import { SourcesPage } from './pages/Sources';
import { SendersPage } from './pages/Senders';
import { TemplatesPage } from './pages/Templates';
import { ViolationsPage } from './pages/Violations';
import { WorkPage } from './pages/Work';
import { CommandPalette } from './palette';
import { AppSidebar, PageBar } from './shell';
import { useStore } from './store';
import { Toast } from './ui';

/* Addresses from the previous prototype keep working. */
const MOVED: Record<string, string> = { queue: 'work', incident: 'work', dashboard: 'sla' };

export function App() {
  const route = useRoute();
  const { role, setPaletteOpen, visible } = useStore();
  const page = route[0] ?? 'work';
  const socOnly = ['customers', 'ioc', 'templates', 'violations', 'deliveries', 'senders', 'policy', 'flow', 'sources', 'reports'].includes(page);
  /* Wide screens start with the full sidebar; narrower ones start with icons, so a case keeps its two frames. */
  const [sidebarOpen, setSidebarOpen] = useStored<boolean>('sidebar-open', window.innerWidth >= 1600);

  useEffect(() => {
    if (MOVED[page]) replaceRoute(`/${MOVED[page]}${route[1] ? `/${route[1]}` : ''}`);
  }, [page, route]);

  useEffect(() => {
    if (role === 'customer' && socOnly) navigate('/work');
  }, [role, socOnly]);

  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [page]);

  /* Each browser tab names its page and case, so an analyst with many tabs open can tell them apart. */
  const caseId = page === 'case' || page === 'work' ? route[1] : undefined;
  const caseTitle = caseId ? visible.find((i) => i.id === caseId)?.title : undefined;
  useEffect(() => {
    const names: Record<string, string> = { work: 'งาน', cases: 'เคส', case: 'เคส', sla: 'SLA และ KPI', violations: 'Violations', customers: 'ลูกค้า', templates: 'Template', ioc: 'IoC', deliveries: 'ประวัติการส่ง', senders: 'ผู้ส่งเมล', policy: 'Auto Incident Policy', flow: 'Flow Status', sources: 'Log Source', reports: 'รายงาน' };
    document.title = [caseId && caseTitle ? `${caseId} ${caseTitle}` : null, names[page] ?? 'งาน', 'IM2'].filter(Boolean).join(' · ');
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

  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen} className="app" style={{ '--sidebar-width': '15rem' } as React.CSSProperties}>
        <button className="skip-link" onClick={() => document.getElementById('main')?.focus()}>
          ข้ามไปเนื้อหาหลัก
        </button>
        <AppSidebar page={page === 'case' ? 'cases' : page} />
        <SidebarInset className="main bg-card" id="main" tabIndex={-1}>
          {page === 'work' && <WorkPage caseId={route[1]} />}
          {page === 'cases' && <CasesPage />}
          {page === 'case' && route[1] && <CasePage id={route[1]} />}
          {page === 'sla' && <OverviewPage />}
          {page === 'customers' && role === 'soc' && <CustomersPage customerId={route[1]} />}
          {page === 'templates' && role === 'soc' && <TemplatesPage />}
          {page === 'ioc' && role === 'soc' && <IocPage />}
          {page === 'violations' && role === 'soc' && <ViolationsPage />}
          {page === 'deliveries' && role === 'soc' && <DeliveriesPage />}
          {page === 'senders' && role === 'soc' && <SendersPage senderId={route[1]} />}
          {page === 'policy' && role === 'soc' && <PolicyPage />}
          {page === 'flow' && role === 'soc' && <FlowPage />}
          {page === 'sources' && role === 'soc' && <SourcesPage />}
          {page === 'reports' && role === 'soc' && <ReportsPage />}
        </SidebarInset>
        <CommandPalette />
        <Toast />
      </SidebarProvider>
    </TooltipProvider>
  );
}

function CasePage({ id }: { id: string }) {
  return (
    <>
      <PageBar title={id} crumbs={[{ label: 'เคส', href: '#/cases' }]} />
      <div className="case-page">
        <CasePanel key={id} id={id} mode="page" />
      </div>
    </>
  );
}
