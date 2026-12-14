import { Children, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDown,
  FileLock2,
  Hourglass,
  Loader2,
  Mail,
  MailQuestion,
  MailX,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  SendHorizontal,
  ListPlus,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  downloadCsv,
  fileSize,
  flattenIncident,
  fmtAge,
  fmtClock,
  fmtDate,
  fmtDetected,
  fmtMinutes,
  fmtTime,
  hasOpenLayer,
  isTyping,
  lettersOff,
  navigate,
  pausedTotal,
  plural,
  STATUS_LABEL,
  STATUS_ORDER,
  useMemory,
  useNow,
  useWidth,
  withStatus,
} from '../lib';
import { tokenState } from '../securonix';
import { SecuronixMeta } from './SecuronixLink';
import { ENCRYPTION_RULES, SOPS } from '../mock';
import { MailPreview } from '../mail';
import { judge, LINE_LABEL, LINES, needsAction, recipientsFor, SEND_CAUSE_FIX, SEND_CAUSE_LABEL, SEND_STATE_LABEL, smtpOf, smtpProblem } from '../sends';
import { emailTemplateFor, fill, InboxMail, letterheadFor, Letter, reportTemplateFor, type Resolved } from '../templates';
import { useStore } from '../store';
import { DeviceSheet } from '../pages/customers/DeviceSheet';
import { deviceStatus } from '../devices';
import { caseValue, defaultLabel, fieldLabel, riskHidden, statOf } from '../caseView';
import { ViewSettingsSheet } from './ViewSettings';
import { SlidersHorizontal } from 'lucide-react';
import { ActorMark, EmptyState, Field, ICON, ICON_SM, IconTile, Modal, Person, Pill, Popover, SevTag, Sheet, StatusTag, Tabs, TenantStrip, Words, type Tone } from '../ui';
import { EventWave, HeroAmbient, SlaDial } from '../viz';
import type { Attachment, Customer, FieldItem, Incident, IocType, SendAttempt, SendCause, SendState, Status } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field as FieldRoot, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';
import { Item, ItemContent, ItemDescription, ItemGroup, ItemHeader, ItemMedia, ItemSeparator, ItemTitle } from '@/components/ui/item';
import { NativeSelect } from '@/components/ui/native-select';
import { TemplateSelect } from '../pages/templates/TemplateSelect';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/* Text styles shared by the rows in this file: a quiet second line, and a muted figure. */
const SUB = 'text-xs leading-[18px] text-muted-foreground';
/* Six tabs do not fit a phone, so the strip scrolls on its own instead of pushing the page sideways.
   A scroll box clips what hangs out of it, so the strip is its tabs plus one pixel row that carries
   the hairline; the active line, 1px below its tab, then lands on that row inside the box.
   On a touch screen the tabs grow to 44px and the strip grows with them. */
const TAB_STRIP =
  'overflow-x-auto overflow-y-hidden border-b-0 bg-[linear-gradient(var(--line),var(--line))] bg-[length:100%_1px] bg-bottom bg-no-repeat px-4 pb-px [scrollbar-width:none] group-data-[orientation=horizontal]/tabs:h-auto [&>[data-slot=tabs-trigger]]:h-[43px]';

type Tab = 'overview' | 'data' | 'sla' | 'timeline' | 'chat' | 'people' | 'log';
type SheetState = null | { kind: 'send' } | { kind: 'review'; id: string } | { kind: 'close' } | { kind: 'isolate'; preset: string[] } | { kind: 'device' } | { kind: 'email' };

export function CasePanel({ id, mode }: { id: string; mode: 'pane' | 'page' }) {
  const { incidents, seesCustomer, customerOf } = useStore();
  /* A customer can only ever open their own cases, even with a direct link to someone else's. */
  const inc = incidents.find((i) => i.id === id && seesCustomer(i.customerId));
  if (!inc) {
    return (
      <EmptyState title="Incident not found">
        <Button variant="link" size="inline" asChild>
          <a href="#/work">Back to queue</a>
        </Button>
      </EmptyState>
    );
  }
  return <CaseBody inc={inc} customer={customerOf(inc.customerId)} mode={mode} />;
}

function CaseBody({ inc, customer, mode }: { inc: Incident; customer: Customer; mode: 'pane' | 'page' }) {
  const { role, me, updateIncident, addIocs, iocs, toast, flash, sendsOf, can } = useStore();
  const now = useNow(1000);
  const [storedTab, setTab] = useMemory<Tab>('case:tab-v3', 'overview');
  const [storedSide, setSideTab] = useMemory<Tab>('case:side-tab', 'timeline');
  /* Narrower than this, Timeline and chat fold into the detail tabs. Same breakpoint as the case container query in styles.css. */
  const [caseRef, caseWidth] = useWidth<HTMLElement>(1200);
  const merged = caseWidth < 860;
  const [sheet, setSheet] = useState<SheetState>(null);
  /* The customer's incident page layout (caseView.ts), opened from More actions. */
  const [customizing, setCustomizing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const closeSheet = useCallback(() => setSheet(null), []);

  const isSoc = role === 'soc';
  /* What this person may do here. The customer's cases edit is replying, so every SOC control also needs isSoc. */
  const canEdit = isSoc && can('cases', 'edit');
  const canManage = isSoc && can('cases', 'manage');
  /* "Add to IoC" puts values on the IoC list; device actions isolate or block through the customer's own system (IM-36). */
  const canIsolate = isSoc && can('ioc', 'edit');
  const canDevice = isSoc && can('devices', 'view');
  const canDeliver = isSoc && can('deliveries', 'edit');
  /* The mail to this customer that still asks someone to act. SOC only: the customer never sees the send log. */
  const mail = isSoc ? sendsOf(inc.id).find(needsAction) : undefined;
  const closed = inc.status === 'closed';
  const preSend = inc.status === 'new' || inc.status === 'investigating';
  const department = customer.departments.find((d) => d.id === inc.departmentId);
  /* An IoC kept for every Site already covers this customer too. */
  const iocValues = iocs.filter((i) => i.customerId === inc.customerId || i.customerId === null).map((i) => i.value);
  const chatCount = isSoc ? inc.comments.length : inc.comments.filter((c) => !c.internal).length;
  const timelineCount = timelineOf(inc).length;
  const missingFields = inc.groups.flatMap((g) => g.items).filter((f) => f.value === null).length;

  /* The detail frame holds what the case is; the activity frame beside it holds what is happening
     on it, the SLA clocks included, so the right column is one frame of tabs. */
  type TabDef = { id: Tab; label: ReactNode; count?: number };
  const activityTabs: TabDef[] = [
    { id: 'sla', label: 'SLA' },
    ...(isSoc ? [{ id: 'timeline' as const, label: 'Timeline', count: timelineCount }] : []),
    { id: 'chat', label: 'Conversation', count: chatCount },
  ];
  const detailTabs: TabDef[] = [
    { id: 'overview', label: 'Indicators' },
    {
      id: 'data',
      label: (
        <>
          Incident details
          {missingFields > 0 && <span className="text-warn"> · {missingFields} missing</span>}
        </>
      ),
    },
    ...(merged ? activityTabs : []),
    { id: 'people', label: 'Entities' },
    { id: 'log', label: 'Raw log' },
  ];
  const tab = detailTabs.some((t) => t.id === storedTab) ? storedTab : 'overview';
  /* Timeline by default; a customer, who has no Timeline, lands on the conversation. */
  const sideTab = activityTabs.some((t) => t.id === storedSide) ? storedSide : 'chat';

  /* Status changes are easy to mis-click, so each one can be taken back from the toast. */
  const notify = (message: string) => {
    const before = inc;
    toast(message, () => updateIncident(inc.id, () => before));
  };

  const assignMe = () => {
    updateIncident(inc.id, (x) => ({ ...x, assignee: me.name, status: x.status === 'new' ? 'investigating' : x.status }), 'Assigned to self');
    notify('Assigned to you');
  };

  const sync = () => {
    setSyncing(true);
    window.setTimeout(() => {
      const count = Object.keys(inc.syncable).length;
      updateIncident(
        inc.id,
        (x) => ({
          ...x,
          groups: x.groups.map((g) => ({ ...g, items: g.items.map((f) => (f.value === null && x.syncable[f.key] ? { ...f, value: x.syncable[f.key] } : f)) })),
          syncable: {},
        }),
        count ? `Synced data: ${plural(count, 'field')} added` : 'Synced data: nothing new',
      );
      setSyncing(false);
      toast(count ? `Synced · ${plural(count, 'field')} added` : 'Synced · all fields were already filled');
    }, 900);
  };

  const generatePdf = (log = 'Generated and encrypted PDF by hand') => {
    setPdfBusy(true);
    window.setTimeout(() => {
      updateIncident(inc.id, (x) => ({ ...x, pdf: 'ready' }), log);
      setPdfBusy(false);
      toast('PDF generated and encrypted');
    }, 700);
  };

  const goTo = (target: Status) => {
    if (target === inc.status) return;
    if (target === 'closed') {
      setSheet({ kind: 'close' });
      return;
    }
    if (target === 'sent' && !inc.sentAt) {
      if (closed) toast('Reopen the incident before sending it.');
      else setSheet({ kind: 'send' });
      return;
    }
    if (target === 'waiting' && !inc.sentAt) {
      toast('Send the incident to the customer first.');
      return;
    }
    const back = STATUS_ORDER.indexOf(target) < STATUS_ORDER.indexOf(inc.status);
    const label = STATUS_LABEL[target];
    const pausing = target === 'waiting';
    const resuming = inc.status === 'waiting';
    const slaNote = pausing ? '; SLA paused' : resuming ? '; SLA resumed' : '';
    const at = Date.now();
    updateIncident(
      inc.id,
      (x) => {
        const next = { ...withStatus(x, target, at), closedAt: closed ? null : x.closedAt, reopened: closed ? x.reopened + 1 : x.reopened };
        if (!closed || !x.closedAt) return next;
        /* Reopen carries on from the moment the case was closed, so the closed period never counts. */
        const gap = at - x.closedAt;
        return x.sentAt ? { ...next, pausedMs: next.pausedMs + gap } : { ...next, mttdPausedMs: next.mttdPausedMs + gap };
      },
      (closed ? `Reopened to ${label}; SLA continues from when it was closed` : back ? `Moved status back from ${STATUS_LABEL[inc.status]} to ${label}` : `Changed status to ${label}`) + slaNote,
    );
    notify(closed ? `Reopened · ${label}` : pausing ? 'SLA paused while waiting for the customer' : resuming ? `${label} · SLA resumed` : `Status: ${label}`);
  };

  /* A mail the system already prepared is the send: checking it replaces writing a new one. */
  const openSend = () => setSheet(mail?.state === 'held' ? { kind: 'review', id: mail.id } : { kind: 'send' });
  const held = mail?.state === 'held';
  /* A held mail is sent by approving it, which is deliveries work. */
  const canSend = canEdit && !!inc.assignee && preSend && (!held || canDeliver);
  const canClaim = canEdit && !inc.assignee && !closed;
  const primary = closed
    ? canManage && { label: 'Reopen', icon: RotateCcw, run: () => goTo('investigating') }
    : !inc.assignee
      ? canClaim && { label: 'Assign to me', icon: UserCheck, run: assignMe }
      : preSend
        ? canSend && { label: held ? 'Review and send' : 'Send to customer', icon: Send, run: openSend }
        : canEdit && { label: 'Close incident', icon: Check, run: () => setSheet({ kind: 'close' }) };
  /* Steps on the status line change status, and from a closed case they reopen it. */
  const canStep = closed ? canManage : canEdit;
  const canPdf = canEdit;
  const canResend = canEdit && inc.sentAt !== null && !closed;
  /* The report download needs the templates it draws with. On a phone, with every tool on the row, Add to IoC
     becomes an icon too, so More actions stays beside them. */
  const canReport = can('templates');

  const panel = (t: Tab) => {
    switch (t) {
      case 'overview':
        return <Indicators inc={inc} customer={customer} iocValues={iocValues} canAct={canIsolate} onIsolate={(value) => setSheet({ kind: 'isolate', preset: [value] })} />;
      case 'data':
        return <CaseData inc={inc} customer={customer} canAct={canEdit} syncing={syncing} onSync={sync} />;
      case 'sla':
        return <SlaPanel inc={inc} customer={customer} now={now} mailState={mail?.state} canAct={canEdit} onWait={() => goTo('waiting')} onResume={() => goTo('sent')} />;
      case 'timeline':
        return <Timeline inc={inc} />;
      case 'chat':
        return <Conversation inc={inc} />;
      case 'people':
        return <Responders inc={inc} customer={customer} />;
      case 'log':
        return (
          <div className="flex flex-col gap-2 px-4 pt-3 pb-4">
            <p className={SUB}>Parsed by {inc.parsedBy === 'SOAR' ? 'SOAR' : 'IM2'}</p>
            <pre className="max-h-[min(60vh,520px)] overflow-auto rounded-lg border bg-surface-2 p-4 font-mono text-[13px] leading-5" tabIndex={0}>
              {inc.rawLog}
            </pre>
          </div>
        );
    }
  };

  const exportCase = () => {
    const count = downloadCsv(`${inc.id}.csv`, [flattenIncident(inc, customer)]);
    toast(`Exported ${inc.id} with all ${plural(count, 'field')}`);
  };

  const shortcuts = useRef({ assign: assignMe, send: openSend, canAssign: false, canSend: false });
  shortcuts.current = { assign: assignMe, send: openSend, canAssign: canClaim, canSend };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff()) return;
      if (e.code === 'KeyA' && shortcuts.current.canAssign) shortcuts.current.assign();
      if (e.code === 'KeyS' && shortcuts.current.canSend) shortcuts.current.send();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <article className="case" ref={caseRef}>
      <header className="case-titlebar">
        <div className="case-title-wrap">
          {mode === 'page' ? <h1 className="case-title">{inc.title}</h1> : <h2 className="case-title">{inc.title}</h2>}
          <span className="case-pills">
            <SevTag severity={inc.severity} />
            <StatusTag status={inc.status} extra={closed ? undefined : fmtAge(now - inc.detectedAt)} />
            {/* The PDF flow failing blocks sending, so it shows where the analyst already looks, with its fix. */}
            {/* When a mail already failed on the PDF, the mail banner below says it once, with the same fix. */}
            {isSoc && inc.pdf !== 'ready' && mail?.cause !== 'pdf-failed' && !canPdf && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-bad-wash px-2 text-xs font-medium text-bad" title={`PDF flow failed: no template is linked for ${inc.logSource}`}>
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                PDF failed
              </span>
            )}
            {isSoc && inc.pdf !== 'ready' && mail?.cause !== 'pdf-failed' && canPdf && (
              <Button variant="secondary" size="xs" className="h-6 gap-1.5 bg-bad-wash px-2 text-bad hover:bg-bad-wash hover:underline" onClick={() => generatePdf()} disabled={pdfBusy} aria-busy={pdfBusy} title={`PDF flow failed: no template is linked for ${inc.logSource}`}>
                {pdfBusy ? <Loader2 size={12} strokeWidth={2} className="animate-spin" /> : <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
                {pdfBusy ? 'Generating PDF' : 'PDF failed · Regenerate'}
              </Button>
            )}
          </span>
        </div>
        <div className="case-tools">
          {canEdit && (
            <Button variant="outline" title="Sync data from source" onClick={sync} disabled={syncing} aria-busy={syncing} data-compact={canIsolate && canDevice ? '' : undefined}>
              {syncing ? <Loader2 {...ICON} className="animate-spin" /> : <RefreshCw {...ICON} className="text-muted-foreground" />}
              <span className="tool-label">Sync</span>
            </Button>
          )}
          {canIsolate && (
            <Button variant="outline" title="Add values to this customer's IoC list" onClick={() => setSheet({ kind: 'isolate', preset: [] })} data-compact={canEdit && canDevice && canReport ? '' : undefined}>
              <ListPlus {...ICON} className="text-muted-foreground" />
              <span className="tool-label">Add to IoC</span>
            </Button>
          )}
          {canDevice && (
            <Button variant="outline" title="Isolate a device or block a value through the customer's system" onClick={() => setSheet({ kind: 'device' })}>
              <ShieldAlert {...ICON} className="text-muted-foreground" />
              <span className="tool-label">Contain</span>
            </Button>
          )}
          {canReport && <ReportDownload inc={inc} />}
          {canReport && (
            <Button variant="outline" aria-label="Preview email" title="Preview this incident's email, filled with its data" data-compact="" onClick={() => setSheet({ kind: 'email' })}>
              <Mail {...ICON} className="text-muted-foreground" />
              <span className="tool-label">Email</span>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions">
                <MoreHorizontal {...ICON} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {canPdf && (
                <DropdownMenuItem onSelect={() => generatePdf()}>
                  <FileLock2 className="text-muted-foreground" />
                  Generate encrypted PDF
                </DropdownMenuItem>
              )}
              {canResend && (
                <DropdownMenuItem onSelect={() => setSheet({ kind: 'send' })}>
                  <Send className="text-muted-foreground" />
                  Resend to customer
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={exportCase}>
                <Download className="text-muted-foreground" />
                Export incident
              </DropdownMenuItem>
              {can('caseview') && (
                <DropdownMenuItem onSelect={() => setCustomizing(true)}>
                  <SlidersHorizontal className="text-muted-foreground" />
                  Customize this page
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {primary && (
            <Button onClick={primary.run}>
              <primary.icon {...ICON} />
              {primary.label}
            </Button>
          )}
        </div>
      </header>

      <div className="case-identity">
        <span className="case-tenant">
          <span className="case-tenant-name">
            <Words text={customer.name} />
          </span>
          <span className={SUB}>
            {department?.name} · Partner {customer.partner}
          </span>
        </span>
        <span className="case-meta text-ink-2">
          <span className="font-mono">{inc.id}</span>
          <SecuronixMeta inc={inc} customer={customer} />
          <span>{inc.logSource}</span>
          {inc.assignee ? <Person name={inc.assignee} /> : <span className="text-muted-foreground">Unassigned</span>}
          {inc.reopened > 0 && <span>Reopened {plural(inc.reopened, 'time')}</span>}
        </span>
      </div>

      <StatusFlow status={inc.status} onPick={goTo} readOnly={!canStep} />
      {mail && <MailBanner attempt={mail} inc={inc} customer={customer} now={now} pdfBusy={pdfBusy} canPdf={canPdf} canDeliver={canDeliver} onMakePdf={() => generatePdf('Regenerated PDF')} onReview={() => setSheet({ kind: 'review', id: mail.id })} />}

      {mode === 'page' && <h2 className="visually-hidden">Incident details</h2>}
      <div className="case-grid">
        <SummaryCard inc={inc} customer={customer} now={now} />

        <Card variant="pane" role="region" aria-label="Incident details" className="case-tabs gap-0 py-0">
          <Tabs panelId={`case-tab-${inc.id}`} listClassName={TAB_STRIP} tabs={detailTabs} value={tab} onChange={setTab} />
          <div className="case-tab-body" id={`case-tab-${inc.id}`} role="tabpanel" aria-labelledby={`case-tab-${inc.id}-tab-${tab}`}>
            {panel(tab)}
          </div>
        </Card>

        {!merged && (
          <Card variant="pane" role="region" aria-label="Incident activity" className="case-tabs case-side gap-0 py-0">
            <Tabs panelId={`case-side-${inc.id}`} listClassName={TAB_STRIP} tabs={activityTabs} value={sideTab} onChange={setSideTab} />
            <div className="case-tab-body" id={`case-side-${inc.id}`} role="tabpanel" aria-labelledby={`case-side-${inc.id}-tab-${sideTab}`}>
              {panel(sideTab)}
            </div>
          </Card>
        )}
      </div>

      {sheet?.kind === 'send' && <SendSheet inc={inc} customer={customer} onClose={closeSheet} />}
      {sheet?.kind === 'review' && <HeldMailSheet id={sheet.id} inc={inc} customer={customer} now={now} canAct={canDeliver} onClose={closeSheet} />}
      {sheet?.kind === 'close' && (
        <ResolveModal
          inc={inc}
          iocValues={iocValues}
          canIoc={canIsolate}
          onClose={closeSheet}
          onResolved={() => {
            flash(inc.id);
            closeSheet();
            if (mode === 'page') navigate('/cases');
          }}
        />
      )}
      {sheet?.kind === 'isolate' && (
        <IsolateSheet
          inc={inc}
          customer={customer}
          preset={sheet.preset}
          existing={iocValues}
          onClose={closeSheet}
          onConfirm={(items) => {
            addIocs(
              items.map((item) => ({ ...item, customerId: inc.customerId, incidentId: inc.id, by: me.name, at: Date.now() })),
              `Added to IoC: ${items.map((i) => i.value.slice(0, 18)).join(', ')}`,
            );
            toast(`Added ${plural(items.length, 'value')} to IoC`);
            closeSheet();
          }}
        />
      )}
      {sheet?.kind === 'device' && <DeviceSheet inc={inc} customer={customer} onClose={closeSheet} />}
      {sheet?.kind === 'email' && <EmailPreviewSheet inc={inc} customer={customer} onClose={closeSheet} />}
      {customizing && <ViewSettingsSheet customer={customer} inc={inc} onClose={() => setCustomizing(false)} />}
    </article>
  );
}

function StatusFlow({ status, onPick, readOnly }: { status: Status; onPick: (s: Status) => void; readOnly: boolean }) {
  const current = STATUS_ORDER.indexOf(status);
  return (
    <ol className="flow" aria-label="Incident status">
      {STATUS_ORDER.map((step, i) => (
        <li key={step} className={i < current ? 'is-past' : i === current ? 'is-current' : ''}>
          <button disabled={readOnly} aria-current={i === current ? 'step' : undefined} title={i < current && !readOnly ? `Move back to ${STATUS_LABEL[step]}` : undefined} onClick={() => onPick(step)}>
            {i < current && <Check {...ICON_SM} />}
            {STATUS_LABEL[step]}
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Summary: what happened, in one paragraph, before anything else ---------- */

/* "Fill from SOP" (the fallback when the AI does not answer) is left out until there is an AI/SOP source. */
function SummaryCard({ inc, customer, now }: { inc: Incident; customer: Customer; now: number }) {
  const { role } = useStore();
  const sop = SOPS[inc.kind];
  const aiDown = inc.aiState === 'down' && !inc.sopApplied;
  const all = inc.groups.flatMap((g) => g.items);
  const value = (key: string) => all.find((f) => f.key === key)?.value ?? '-';
  const stat = statOf(customer);
  /* What happened, then what to do about it. Thai has no full stop, so the two get a line each. */
  const finding = aiDown ? (role === 'soc' ? 'No analysis for this incident yet.' : 'The SOC is analyzing this incident.') : sop.analysis;
  const advice = aiDown ? '' : sop.recommendation;
  const source = aiDown ? 'AI did not respond' : inc.sopApplied ? `Filled from ${sop.id}` : `AI · summarized at ${fmtDetected(inc.detectedAt + 60000, now)}`;

  return (
    <section className="summary" aria-label="Incident summary">
      <HeroAmbient>
        <EventWave id={inc.id} />
      </HeroAmbient>
      <div className="summary-body">
        <Badge variant="secondary" className="summary-chip h-auto rounded-md border-0 bg-[var(--summary-chip)] px-2 py-0.5 text-xs leading-[18px] font-medium text-[var(--summary-muted)]">
          {source}
        </Badge>
        <div className="summary-copy">
          <p className="summary-text" title={finding}>
            {finding}
          </p>
          {advice && (
            <p className="summary-next" title={advice}>
              {!aiDown && <b>Recommendation</b>}
              {advice}
            </p>
          )}
        </div>
        <dl className="summary-stats">
          <div>
            <dd>{value('event_count')}</dd>
            <dt>{Number(value('event_count')) === 1 ? 'event' : 'events'}</dt>
          </div>
          {/* The customer chooses this figure: Risk score, another field, or nothing (caseView.ts). */}
          {stat && (
            <div>
              <dd>{caseValue(inc, stat) ?? '-'}</dd>
              <dt>{stat === 'risk_score' ? fieldLabel(customer, 'risk_score', 'risk score') : fieldLabel(customer, stat, defaultLabel(stat))}</dt>
            </div>
          )}
          <div>
            <dd>{all.filter((f) => f.ioc && f.value).length}</dd>
            <dt>{all.filter((f) => f.ioc && f.value).length === 1 ? 'indicator' : 'indicators'}</dt>
          </div>
        </dl>
      </div>
      <SlaDial inc={inc} customer={customer} now={now} />
    </section>
  );
}

/* ---------- SLA clocks ---------- */

interface SegmentState {
  state: 'idle' | 'running' | 'done';
  elapsed: number;
  remaining: number;
  pct: number;
  level: 'ok' | 'warn' | 'bad';
  paused: boolean;
}

function segmentOf(start: number | null, end: number | null, target: number, now: number, pausedMs = 0, pausedAt: number | null = null): SegmentState {
  if (!start) return { state: 'idle', elapsed: 0, remaining: target, pct: 1, level: 'ok', paused: false };
  const paused = pausedAt !== null && !end;
  const elapsed = (end ?? pausedAt ?? now) - start - pausedMs;
  const remaining = target - elapsed;
  const pct = end ? 0 : Math.max(0, Math.min(1, remaining / target));
  const level = remaining <= 0 ? 'bad' : pct < 0.25 && !end && !paused ? 'warn' : 'ok';
  return { state: end ? 'done' : 'running', elapsed, remaining, pct, level, paused };
}

function Segment({ name, span, seg, targetMin, idleText, excluded = 0 }: { name: string; span: string; seg: SegmentState; targetMin: number; idleText?: string; excluded?: number }) {
  const over = seg.remaining <= 0;
  return (
    <div className={`seg seg-${seg.state} seg-${seg.level} ${seg.paused ? 'seg-paused' : ''}`}>
      <div className="seg-head">
        <span className="seg-name">
          <b>{name}</b> <span className="text-xs text-muted-foreground">{span}</span>
        </span>
        <span className="seg-fig">
          {seg.state !== 'idle' && <small>elapsed</small>}
          {seg.state === 'idle' ? '--:--' : fmtClock(seg.elapsed)}
        </span>
      </div>
      <div className="seg-rail">
        {seg.state === 'running' && !over && (
          <>
            <span className="seg-left" style={{ transform: `scaleX(${seg.pct})` }} />
            <i className="seg-now" style={{ left: `${(1 - seg.pct) * 100}%` }} />
          </>
        )}
        {seg.state === 'running' && over && <span className="seg-left seg-full" />}
        {seg.state === 'done' && <span className="seg-left seg-full" />}
      </div>
      <div className="seg-note">
        {seg.state === 'idle' && <span className="text-muted-foreground">{idleText}</span>}
        {seg.paused && (
          <span className="inline-flex items-center gap-1">
            <Pause size={12} strokeWidth={1.75} />
            Paused · waiting for customer
          </span>
        )}
        {seg.state === 'running' && !over && <span className="seg-remaining">{fmtClock(seg.remaining)} left</span>}
        {seg.state !== 'idle' && over && (
          <span className="inline-flex items-center gap-1 text-bad">
            <AlertTriangle size={12} strokeWidth={1.75} />
            Over target {fmtClock(seg.remaining)}
          </span>
        )}
        {seg.state === 'done' && !over && (
          <span className="inline-flex items-center gap-1 text-ok">
            <Check size={12} strokeWidth={1.75} />
            On time
          </span>
        )}
        <span className="text-muted-foreground">Target {fmtMinutes(targetMin)}</span>
        {excluded > 0 && <span className="text-muted-foreground">Excluded {fmtClock(excluded)}</span>}
      </div>
    </div>
  );
}

/* The send stamp says why nothing has gone yet, in the same words as the send log. */
const STAMP_TONE: Partial<Record<SendState, string>> = { held: 'text-warn', failed: 'text-bad', unknown: 'text-warn' };

/** The SLA clocks, as a tab beside Timeline and Conversation: the figures only, no frame of its own. */
function SlaPanel({ inc, customer, now, mailState, canAct, onWait, onResume }: { inc: Incident; customer: Customer; now: number; mailState?: SendState; canAct: boolean; onWait: () => void; onResume: () => void }) {
  const t = customer.sla[inc.severity];
  const mttd = segmentOf(inc.detectedAt, inc.sentAt, t.mttd * 60000, now, inc.mttdPausedMs);
  const mttr = segmentOf(inc.sentAt, inc.closedAt, t.mttr * 60000, now, inc.pausedMs, inc.pausedAt);
  const stamp = (ts: number | null, empty: string) => (ts ? fmtTime(ts, true) : empty);
  const waiting = inc.status === 'waiting';
  return (
    <div className="sla-panel">
      <div className="segs">
        <Segment name="MTTD" span="Detect to email" seg={mttd} targetMin={t.mttd} excluded={inc.mttdPausedMs} />
        <Segment name="MTTR" span="Email to close" seg={mttr} targetMin={t.mttr} idleText="Starts when the email is sent" excluded={pausedTotal(inc, now)} />
      </div>
      <dl className="stamps">
        <div>
          <dt>Detect</dt>
          <dd className="mono">{stamp(inc.detectedAt, '')}</dd>
        </div>
        <div>
          <dt>Emailed</dt>
          <dd className={cn('mono', !inc.sentAt && mailState && STAMP_TONE[mailState])}>{stamp(inc.sentAt, mailState ? SEND_STATE_LABEL[mailState] : 'Not sent')}</dd>
        </div>
        <div>
          <dt>Closed</dt>
          <dd className="mono">{stamp(inc.closedAt, 'Not closed')}</dd>
        </div>
      </dl>
      {canAct && (inc.status === 'sent' || waiting) && (
        <Button variant="outline" size="sm" className="self-start" onClick={waiting ? onResume : onWait}>
          {waiting ? <Play {...ICON_SM} className="text-muted-foreground" /> : <Pause {...ICON_SM} className="text-muted-foreground" />}
          {waiting ? 'Resume SLA' : 'Wait for customer'}
        </Button>
      )}
    </div>
  );
}

/* ---------- People: who works the case, and who receives it ---------- */

function Responders({ inc, customer }: { inc: Incident; customer: Customer }) {
  const targets = customer.departments.filter((d) => d.autoSend || d.id === inc.departmentId);
  return (
    <Card role="region" aria-label="Entities" variant="pane">
      <CardHeader>
        <CardTitle aria-level={3}>Entities</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ItemGroup className="gap-2.5">
          <PersonRow actor={inc.assignee ?? 'System'} name={inc.assignee ?? 'Unassigned'} detail="Owner" />
          <PersonRow actor="System" name={inc.parsedBy === 'SOAR' ? 'SOAR' : 'IM2'} detail={`Parses logs from ${inc.logSource}`} />
        </ItemGroup>
        <div className="flex flex-col gap-2">
          <h4 className="text-xs leading-[18px] font-medium text-muted-foreground">Email recipients when sent · {plural(targets.length, 'department')}</h4>
          <ItemGroup className="gap-2.5">
            {targets.flatMap((d) =>
              d.contacts.map((c) => (
                <PersonRow
                  key={`${d.id}-${c.email}`}
                  actor={c.name}
                  name={c.name}
                  detail={
                    <>
                      {d.name} · <span className="font-mono">{c.email}</span>
                    </>
                  }
                />
              )),
            )}
          </ItemGroup>
        </div>
      </CardContent>
    </Card>
  );
}


function PersonRow({ actor, name, detail }: { actor: string; name: string; detail: ReactNode }) {
  return (
    <Item role="listitem" size="sm" className="flex-nowrap gap-2.5 p-0">
      <ItemMedia className="group-has-[[data-slot=item-description]]/item:translate-y-0 group-has-[[data-slot=item-description]]/item:self-center">
        <ActorMark actor={actor} className="size-9" />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="leading-5 font-normal">{name}</ItemTitle>
        <ItemDescription className="text-xs leading-[18px] text-pretty [overflow-wrap:anywhere]">{detail}</ItemDescription>
      </ItemContent>
    </Item>
  );
}

/* ---------- Indicators: the first tab, because they are what an analyst acts on ---------- */

const CODE_FIELDS = new Set(['securonix_no', 'risk_score', 'event_count', 'violation_id', 'dst_port', 'protocol', 'username', 'file_name']);

function Indicators({
  inc,
  customer,
  iocValues,
  canAct,
  onIsolate,
}: {
  inc: Incident;
  customer: Customer;
  iocValues: string[];
  canAct: boolean;
  onIsolate: (value: string) => void;
}) {
  const { toast, deviceLog } = useStore();
  const indicators = inc.groups.flatMap((g) => g.items).filter((f) => f.ioc);
  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    toast('Copied');
  };

  const stateOf = (f: FieldItem) => {
    if (f.value === null) return <Pill tone="amber">No data</Pill>;
    /* A host the EDR has cut off says so here, beside the value it was matched on. */
    if (f.key === 'hostname' && deviceStatus(deviceLog, f.value.toUpperCase()) === 'isolated') return <Pill tone="red">Isolated</Pill>;
    return iocValues.includes(f.value) ? <Pill tone="accent">In IoC</Pill> : <Pill tone="gray">Watching</Pill>;
  };

  return (
    <Card role="region" aria-label="Indicators" variant="pane" className="gap-0 pb-0">
      <CardHeader className="pb-2.5">
        <CardTitle aria-level={3}>Indicators</CardTitle>
        <CardAction className={SUB}>{plural(indicators.length, 'item')}</CardAction>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="w-full">Value</TableHead>
            <TableHead>Status</TableHead>
            <TableHead aria-label="Actions" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {indicators.map((f) => {
            const value = f.value;
            const inIoc = value !== null && iocValues.includes(value);
            return (
              <TableRow key={f.key}>
                <TableCell className="text-ink-2">{fieldLabel(customer, f.key, f.label)}</TableCell>
                <TableCell className="w-full max-w-0 py-2.5 whitespace-normal">
                  {value === null ? <span className="text-muted-foreground">-</span> : <span className="block font-mono [overflow-wrap:anywhere]">{value}</span>}
                </TableCell>
                <TableCell>{stateOf(f)}</TableCell>
                <TableCell className="text-right">
                  {value !== null && (
                    /* The copy button keeps its column whether or not Add to IoC is there beside it. */
                    <span className={cn('inline-grid items-center justify-items-end gap-1 align-middle', canAct ? 'grid-cols-[auto_96px]' : 'grid-cols-[auto]')}>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Copy ${f.label}`} onClick={() => copy(value)}>
                        <Copy {...ICON_SM} />
                      </Button>
                      {canAct && !inIoc && (
                        <Button variant="outline" size="sm" onClick={() => onIsolate(value)}>
                          Add to IoC
                        </Button>
                      )}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

/* ---------- Case data: every field in its own tab, indicators included, so nothing is missing here ---------- */

function CaseData({ inc, customer, canAct, syncing, onSync }: { inc: Incident; customer: Customer; canAct: boolean; syncing: boolean; onSync: () => void }) {
  const { role } = useStore();
  /* Risk score the customer hid stays off their own view; the SOC still sees it, marked. */
  const hideRisk = riskHidden(customer);
  const shown = (f: FieldItem) => !(hideRisk && role === 'customer' && f.key === 'risk_score');
  /* The Securonix No lives on the incident, not in a group, but people look for it with the detection fields. */
  const link: FieldItem | null = inc.securonixNo !== null ? { key: 'securonix_no', label: 'Securonix No', value: inc.securonixNo } : null;
  const all = inc.groups.flatMap((g) => g.items);
  const missing = all.filter((f) => f.value === null).length;
  return (
    <Card role="region" aria-label="Incident details" variant="pane">
      <CardHeader>
        <CardTitle aria-level={3}>Incident details</CardTitle>
        <CardAction>
          {missing > 0 ? (
            <>
              <span className="text-warn">
                {missing} of {all.length} fields missing
              </span>
              {canAct && (
                <Button variant="link" size="inline" onClick={onSync} disabled={syncing}>
                  Sync data
                </Button>
              )}
            </>
          ) : (
            <span className={SUB}>All {all.length} fields filled</span>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      {inc.groups.map((group) => (
        <div key={group.title}>
          <h4 className="mb-1.5 text-[13px] leading-5 font-medium text-ink-2">{group.title}</h4>
          <dl className="fields">
            {(link && group === inc.groups[0] ? [link, ...group.items] : group.items).filter(shown).map((f) => (
              <div className="field" key={f.key}>
                <dt>
                  {fieldLabel(customer, f.key, f.label)}
                  {hideRisk && f.key === 'risk_score' && <span className="ml-1.5 text-xs whitespace-nowrap text-muted-foreground" title="Hidden from the customer’s view of this page">· hidden</span>}
                </dt>
                <dd className={f.value === 'Not applicable' ? 'muted' : f.value !== null && (f.ioc || CODE_FIELDS.has(f.key)) ? 'mono' : ''}>{f.value === null ? <span className="text-warn">No data</span> : f.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      </CardContent>
    </Card>
  );
}

/* ---------- Timeline: one list of everything that happened, and who did it ---------- */

interface TimelineItem {
  id: string;
  at: number;
  actor: string;
  title: string;
  meta: string;
  pill: { tone: Tone; label: string } | null;
  attachments: Attachment[];
}

function activityPill(text: string): TimelineItem['pill'] {
  /* IM-02 and IM-04: each Securonix attempt and its result. */
  if (text.startsWith('Securonix pull failed') || text.startsWith('Securonix close failed')) return { tone: 'red', label: 'Securonix' };
  if (text.startsWith('Securonix pull:')) return { tone: text.includes('not found') ? 'amber' : 'green', label: 'Securonix' };
  if (text.startsWith('Securonix close:')) return { tone: text.includes('not synced') ? 'gray' : 'green', label: 'Securonix' };
  if (text.startsWith('Sent PDF')) return { tone: 'accent', label: 'Sent' };
  if (text.startsWith('Closed incident')) return { tone: 'green', label: 'Closed' };
  if (text.startsWith('Reopened')) return { tone: 'blue', label: 'Reopened' };
  if (text.startsWith('AI did not respond')) return { tone: 'amber', label: 'Review' };
  /* IM-36 … IM-38: device commands, written by deviceStore.ts. Checked before IoC, whose old lines also start with "Isolate:". */
  if (/^(Isolate device|Release device|Block) /.test(text)) return { tone: /: (failed|refused)\./.test(text) ? 'red' : /: done\./.test(text) ? 'green' : 'blue', label: 'Device' };
  if (text.startsWith('Added to IoC') || text.startsWith('Isolate:')) return { tone: 'accent', label: 'IoC' };
  if (text.includes('SLA paused')) return { tone: 'amber', label: 'Paused' };
  return null;
}

function timelineOf(inc: Incident): TimelineItem[] {
  /* A posted comment appears once, as the comment, not again as its log entry. */
  const isCommentLog = (text: string) => /^(Replied to customer|SOC internal note|Customer replied)/.test(text);
  const activity = inc.activity.filter((a) => !isCommentLog(a.text)).map<TimelineItem>((a) => ({ id: a.id, at: a.at, actor: a.actor, title: a.text, meta: a.actor, pill: activityPill(a.text), attachments: [] }));
  const comments = inc.comments.map<TimelineItem>((c) => ({
    id: c.id,
    at: c.at,
    actor: c.author,
    title: c.text,
    meta: `${c.author} · ${c.internal ? 'SOC internal note' : c.side === 'customer' ? 'Customer' : 'Replied to customer'}`,
    pill: c.side === 'customer' ? { tone: 'blue', label: 'Customer replied' } : null,
    attachments: c.attachments,
  }));
  return [...activity, ...comments].sort((a, b) => a.at - b.at);
}

/* ---------- Activity: history that scrolls, newest at the bottom, and the box to write in on the bottom edge ---------- */

function ActivityFrame({ inc, label, count, children }: { inc: Incident; label: string; count: number; children: ReactNode }) {
  const { can } = useStore();
  const listRef = useRef<HTMLDivElement>(null);
  /* Like a chat, it opens on the latest entry and follows each new one. */
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);
  return (
    <div className="activity">
      <div className="activity-list" ref={listRef} role="log" aria-label={label} tabIndex={0}>
        {children}
      </div>
      {can('cases', 'edit') ? <Composer inc={inc} /> : <p className="composer text-[13px] leading-5 text-muted-foreground">Your role can only view this incident.</p>}
    </div>
  );
}

function Timeline({ inc }: { inc: Incident }) {
  const items = timelineOf(inc);
  return (
    <ActivityFrame inc={inc} label="Timeline" count={items.length}>
      <ol className="timeline">
        {items.map((item) => (
          <li key={item.id}>
            <time className="font-mono text-muted-foreground">{fmtTime(item.at)}</time>
            <ActorMark actor={item.actor} />
            <div className="min-w-0">
              <p className="tl-title">
                <span>{item.title}</span>
                {item.pill && <Pill tone={item.pill.tone}>{item.pill.label}</Pill>}
              </p>
              <p className={SUB}>
                {item.meta}
                {item.attachments.length > 0 && ` · Attached ${item.attachments.map((a) => a.name).join(', ')}`}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </ActivityFrame>
  );
}

/* ---------- Conversation between SOC and customer ---------- */

/* Unsent replies survive switching tab or case, until they are sent or cleared. */
const drafts = new Map<string, string>();

function Composer({ inc }: { inc: Incident }) {
  const { role, me, updateIncident } = useStore();
  const [text, setTextState] = useState(() => drafts.get(inc.id) ?? '');
  const setText = (value: string) => {
    setTextState(value);
    if (value) drafts.set(inc.id, value);
    else drafts.delete(inc.id);
  };
  const [mode, setMode] = useState<'reply' | 'internal'>('reply');
  const [files, setFiles] = useState<Attachment[]>([]);
  const isSoc = role === 'soc';
  const internal = isSoc && mode === 'internal';

  const submit = () => {
    if (!text.trim() && !files.length) return;
    const fileNote = files.length ? `, attached ${files.map((f) => f.name).join(', ')}` : '';
    /* The customer answering ends the wait, otherwise the clock could stay paused forever. */
    const resumes = !isSoc && inc.status === 'waiting';
    updateIncident(
      inc.id,
      (x) => ({
        ...(resumes ? withStatus(x, 'sent') : x),
        comments: [...x.comments, { id: `${x.id}-c${x.comments.length}-${Date.now()}`, author: me.name, side: isSoc ? 'soc' : 'customer', internal, at: Date.now(), text: text.trim(), attachments: files }],
      }),
      (internal ? 'SOC internal note' : isSoc ? 'Replied to customer' : 'Customer replied') + fileNote + (resumes ? '; SLA resumed' : ''),
    );
    setText('');
    setFiles([]);
  };

  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canSend = text.trim() !== '' || files.length > 0;
  /* Grows with the message up to about five lines, then scrolls inside. */
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [text]);

  return (
    <div className="composer">
      {isSoc && (
        <div className="mb-2 flex min-w-0 items-center gap-2">
          <ToggleGroup
            type="single"
            spacing={1}
            value={mode}
            onValueChange={(v) => v && setMode(v as 'reply' | 'internal')}
            aria-label="Message type"
            className="flex-none rounded-full bg-surface-2 p-0.5"
          >
            <ToggleGroupItem value="reply" className={MODE_ITEM}>
              Reply
            </ToggleGroupItem>
            <ToggleGroupItem value="internal" className={cn(MODE_ITEM, 'data-[state=on]:text-warn')}>
              Internal note
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}
      {files.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-x-1.5 gap-y-1">
          {files.map((f) => (
            <Badge variant="outline" key={f.name} className={cn(FILE_CHIP, 'pr-1')}>
              <Paperclip {...ICON_SM} />
              <span className="truncate">{f.name}</span>
              <button className="inline-flex rounded-sm p-0.5 text-muted-foreground hover:text-foreground" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x.name !== f.name))}>
                <X size={12} strokeWidth={1.75} />
              </button>
            </Badge>
          ))}
        </div>
      )}
      {/* An internal note looks different before it is sent, so it is never mistaken for a reply. */}
      <InputGroup
        className={cn(
          'h-auto items-end gap-0.5 rounded-[22px] border-line-2 bg-surface-2 p-[3px]',
          internal &&
            'border-dashed bg-[color-mix(in_srgb,var(--warn)_6%,var(--surface-2))] has-[[data-slot=input-group-control]:focus-visible]:border-warn has-[[data-slot=input-group-control]:focus-visible]:ring-warn/20',
        )}
      >
        <InputGroupAddon align="inline-start" className="py-0 pl-0 has-[>button]:ml-0">
          <InputGroupButton size="icon-sm" className="size-9 rounded-full text-ink-2" aria-label="Attach file" title="Attach CSV, Excel or image files" onClick={() => fileRef.current?.click()}>
            <Paperclip {...ICON} />
          </InputGroupButton>
        </InputGroupAddon>
        <label className="visually-hidden" htmlFor={`composer-${inc.id}`}>
          Message
        </label>
        <InputGroupTextarea
          ref={boxRef}
          id={`composer-${inc.id}`}
          className="max-h-[124px] min-h-9 overflow-y-auto px-1.5 py-2 leading-5"
          rows={1}
          placeholder={internal ? 'Note' : 'Message'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            /* Enter sends and Shift + Enter breaks the line, as in any chat. A Thai IME mid-word is left alone,
               and on a touch keyboard Enter stays a line break: the send button is right there. */
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <InputGroupAddon align="inline-end" className="py-0 pr-0 has-[>button]:mr-0">
          <InputGroupButton
            size="icon-sm"
            variant="default"
            className={cn(
              'size-9 rounded-full transition-transform active:scale-[0.94] disabled:bg-raised disabled:text-muted-foreground disabled:opacity-100',
              internal ? 'bg-warn text-[#1d1606] hover:bg-warn/90' : 'bg-brand text-[var(--accent-ink)] hover:bg-brand/90',
            )}
            aria-label={internal ? 'Save note' : 'Send message'}
            title="Enter"
            disabled={!canSend}
            onClick={submit}
          >
            <SendHorizontal {...ICON} />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept=".csv,.xls,.xlsx,image/*"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: fileSize(f.size) }));
          setFiles((prev) => [...prev, ...picked]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/* The reply or internal-note switch: one pill holds both, the chosen one is raised. */
const MODE_ITEM = 'pick h-7 rounded-full px-3 text-xs font-normal text-ink-2 hover:bg-transparent hover:text-foreground data-[state=on]:bg-picked data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:hover:bg-picked';
/* A file attached to a message, or waiting to be sent with one. */
const FILE_CHIP = 'h-7 max-w-full gap-1.5 rounded-md border-line-2 bg-card px-2 text-[13px] font-normal [&>svg]:size-3.5';

function Conversation({ inc }: { inc: Incident }) {
  const { role, toast } = useStore();
  const list = role === 'soc' ? inc.comments : inc.comments.filter((c) => !c.internal);
  return (
    <ActivityFrame inc={inc} label="Conversation" count={list.length}>
      {list.length === 0 ? (
        <EmptyState title="No messages yet" className="px-4 py-8" />
      ) : (
        <div className="flex flex-col gap-2 pt-2">
          {list.map((c) => (
            <Item
              asChild
              key={c.id}
              variant="outline"
              className={cn(
                'gap-x-2 gap-y-0 rounded-lg px-4 py-3',
                c.side === 'customer' && 'border-transparent bg-brand-wash',
                c.internal && 'border-dashed border-line-2 bg-transparent',
              )}
            >
              <article>
                <ItemHeader className="justify-start gap-2 text-[13px] leading-5">
                  <ActorMark actor={c.author} />
                  <span className="font-medium">{c.author}</span>
                  <span className={SUB}>{c.internal ? 'SOC internal' : c.side === 'customer' ? 'Customer' : 'SOC'}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{fmtTime(c.at)}</span>
                </ItemHeader>
                {/* Line breaks typed with Shift + Enter stay as written. */}
                {c.text && <p className="mt-1.5 basis-full whitespace-pre-line">{c.text}</p>}
                {c.attachments.map((a) => (
                  <Badge asChild variant="outline" key={a.name} className={cn(FILE_CHIP, 'mt-2 hover:bg-surface-2')}>
                    <button type="button" onClick={() => toast(`Downloaded ${a.name} and logged it`)}>
                      <Paperclip {...ICON_SM} />
                      <span className="truncate">{a.name}</span>
                      <span className="text-muted-foreground">{a.size}</span>
                    </button>
                  </Badge>
                ))}
              </article>
            </Item>
          ))}
        </div>
      )}
    </ActivityFrame>
  );
}

/* ---------- Send: PDF, encrypted per customer, to several departments ---------- */


/* A failed send reads on a red wash, like the PDF badge; the default destructive alert is red text on the card. */
const BAD_ALERT = 'border-transparent bg-bad-wash text-foreground [&>svg]:text-bad *:data-[slot=alert-description]:text-ink-2';

/* Why a mail did not go (or would not), the server's own words, and where to fix it. */
function CauseAlert({ cause, detail, lead, tone, smtpId, customerId }: { cause: SendCause; detail?: string; lead: string; tone: 'bad' | 'warn'; smtpId: string; customerId: string }) {
  const fix = cause === 'smtp-auth' ? { href: `#/senders/${smtpId}`, label: 'Open Mail senders' } : cause === 'no-recipient' ? { href: `#/customers/${customerId}`, label: 'Open customer' } : null;
  return (
    <Alert variant={tone === 'warn' ? 'warning' : 'default'} className={tone === 'bad' ? BAD_ALERT : undefined}>
      <AlertTriangle />
      <AlertTitle>
        {lead} {SEND_CAUSE_LABEL[cause]}
      </AlertTitle>
      <AlertDescription>
        {detail && <span className="font-mono text-xs leading-[18px] [overflow-wrap:anywhere]">{detail}</span>}
        <span>
          {SEND_CAUSE_FIX[cause]}
          {fix && (
            <>
              {' '}
              <Button variant="link" size="inline" asChild>
                <a href={fix.href}>{fix.label}</a>
              </Button>
            </>
          )}
        </span>
      </AlertDescription>
    </Alert>
  );
}

function SendSheet({ inc, customer, onClose }: { inc: Incident; customer: Customer; onClose: () => void }) {
  const { updateIncident, toast, templates, smtps, sendCase, can, letterheads, policies, policyDefaults, policyDefaultUse } = useStore();
  const [picked, setPicked] = useState(() => customer.departments.filter((d) => d.autoSend || d.id === inc.departmentId).map((d) => d.id));
  const autoReport = reportTemplateFor(inc, templates, policies, policyDefaults, policyDefaultUse);
  const autoMail = emailTemplateFor(customer, templates);
  const [reportId, setReportId] = useState(autoReport.template.id);
  const [mailId, setMailId] = useState(autoMail.template.id);
  const report = templates.find((t) => t.id === reportId) ?? autoReport.template;
  const mail = templates.find((t) => t.id === mailId) ?? autoMail.template;
  const [pdfReady, setPdfReady] = useState(inc.pdf === 'ready');
  const [sending, setSending] = useState(false);
  /* The last try from this sheet, when it did not go. The sheet stays open on it so nothing is lost. */
  const [failed, setFailed] = useState<SendAttempt | null>(null);
  const failedRef = useRef<HTMLDivElement>(null);
  const manual = useRef(false);
  const rule = ENCRYPTION_RULES.find((r) => r.id === customer.encryption.rule);
  const smtp = smtpOf(customer, smtps);
  const senderDown = smtpProblem(smtp);
  /* The subject for this one send. Null means exactly what the template says; the body is always the template's. */
  const [custom, setCustom] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const written = fill(mail.subject, inc, customer);
  const subject = custom ?? written;
  const edited = custom !== null && custom !== written;
  const chosen = customer.departments.filter((d) => picked.includes(d.id));
  const lines = LINES.map((line) => ({ line, contacts: chosen.filter((d) => d.line === line).flatMap((d) => d.contacts) }));
  const hasTo = lines[0].contacts.length > 0;
  const backToTemplate = () => {
    setCustom(null);
    setEditing(false);
  };

  useEffect(() => {
    if (failed) failedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [failed]);

  const send = () => {
    setSending(true);
    setFailed(null);
    window.setTimeout(() => {
      const attempt = sendCase({
        incidentId: inc.id,
        departmentIds: picked,
        emailTemplateId: mail.id,
        reportTemplateId: report.id,
        subject,
        subjectEdit: edited ? subject : undefined,
        pdfByHand: manual.current,
      });
      setSending(false);
      if (!attempt) return;
      if (attempt.state === 'sent') {
        toast(`Sent to ${plural(picked.length, 'department')}`);
        onClose();
      } else setFailed(attempt);
    }, 600);
  };

  return (
    <Sheet
      title="Send to customer"
      onClose={onClose}
      width={600}
      dirty={edited}
      footer={
        <>
          <Button size="lg" disabled={!hasTo || !pdfReady || sending || !subject.trim()} aria-busy={sending} onClick={send}>
            {sending ? <Loader2 {...ICON} className="animate-spin" /> : <Send {...ICON} />}
            Send to {plural(picked.length, 'department')}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          {/* A mail needs someone on its To line; say so beside the button that will not press. */}
          {!hasTo && <span className={cn(SUB, 'min-w-0 flex-1 self-center')}>Pick at least one department on the To line.</span>}
        </>
      }
    >
      <TenantStrip customer={customer} />
      {(failed?.cause || senderDown) && (
        <div ref={failedRef} className="flex flex-col">
          {failed?.cause ? (
            <CauseAlert cause={failed.cause} detail={failed.detail} lead="Failed to send ·" tone="bad" smtpId={failed.smtpId} customerId={customer.id} />
          ) : (
            <CauseAlert cause="smtp-auth" detail={`${smtp.name}: ${senderDown}`} lead="Sending now will fail ·" tone="warn" smtpId={smtp.id} customerId={customer.id} />
          )}
        </div>
      )}
      <div className="flex flex-col gap-4">
        <Field label="Recipient departments">
          <Choices>
            {customer.departments.map((d) => (
              <Choice
                key={d.id}
                checked={picked.includes(d.id)}
                onToggle={() => setPicked((list) => (list.includes(d.id) ? list.filter((v) => v !== d.id) : [...list, d.id]))}
                title={
                  <>
                    {d.name}{' '}
                    <span className={SUB}>
                      {d.type} · {LINE_LABEL[d.line]}
                    </span>
                  </>
                }
                detail={<span className="block truncate">{d.contacts.map((c) => c.email).join(', ')}</span>}
              />
            ))}
          </Choices>
        </Field>

        <div className="grid gap-3 md:grid-cols-2">
          <TemplatePick label="Report template" kind="report" value={reportId} auto={autoReport} onChange={setReportId} />
          <TemplatePick
            label="Email template"
            kind="email"
            value={mailId}
            auto={autoMail}
            onChange={(id) => {
              setMailId(id);
              backToTemplate();
            }}
          />
        </div>
        {can('policy', 'edit') && inc.policy && (
          <p className={SUB}>
            The report template comes from this incident's policy. To always send another one,{' '}
            <Button variant="link" size="inline" asChild>
              <a href="#/policy">change it in Auto Incident Policy</a>
            </Button>
          </p>
        )}

        <Field label="Attachment">
          {pdfReady ? (
            <Item variant="outline" size="sm" className="flex-nowrap gap-2 rounded-lg border-line-2 bg-card px-3 py-2.5">
              <ItemMedia>
                <FileLock2 {...ICON} className="text-muted-foreground" />
              </ItemMedia>
              <ItemContent className="flex-row flex-wrap items-baseline gap-x-2 gap-y-0">
                <span className="font-mono text-[13px]">{inc.id}.pdf</span>
                <span className={SUB}>{customer.encryption.enabled ? `AES-256 encrypted by rule ${rule?.label}` : 'No encryption set for this customer'}</span>
              </ItemContent>
            </Item>
          ) : (
            <Alert variant="warning">
              <AlertTriangle />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>PDF flow failed: no template is linked.</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    manual.current = true;
                    setPdfReady(true);
                    updateIncident(inc.id, (x) => ({ ...x, pdf: 'ready' }), `Generated and encrypted PDF by hand using ${report.name}`);
                  }}
                >
                  Generate encrypted PDF
                </Button>
              </AlertDescription>
            </Alert>
          )}
        </Field>

        {/* The mail as the customer will receive it: sender, the three recipient lines, subject, body, attachment.
            The button on its top right opens the subject for this one send; the template stays as it is. */}
        <FieldRoot aria-labelledby={`mail-${inc.id}`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <FieldTitle className="text-[13px] leading-5 text-ink-2" id={`mail-${inc.id}`}>
              Email preview
            </FieldTitle>
            {edited && <Pill tone="amber">Edited for this send</Pill>}
            {edited && (
              <Button variant="link" size="inline" onClick={backToTemplate}>
                Revert to template
              </Button>
            )}
            <Button variant="outline" size="sm" className="ml-auto" aria-pressed={editing} onClick={() => (editing ? setEditing(false) : (setCustom(subject), setEditing(true)))}>
              {editing ? <Check {...ICON_SM} /> : <Pencil {...ICON_SM} className="text-muted-foreground" />}
              {editing ? 'Done' : 'Edit subject'}
            </Button>
          </div>
          <article className={`paper mailmsg ${editing ? 'is-editing' : ''}`} aria-labelledby={`mail-${inc.id}`}>
            <dl className="mailmsg-head">
              <div>
                <dt>From</dt>
                <dd>
                  {smtp.fromName} <span className="muted">{smtp.mode === 'behalf' ? `${smtp.from} on behalf of ${smtp.behalfOf}` : smtp.from}</span>
                </dd>
              </div>
              {lines
                .filter((l) => l.line === 'to' || l.contacts.length)
                .map((l) => (
                  <div key={l.line}>
                    <dt>{LINE_LABEL[l.line]}</dt>
                    <dd>
                      {l.contacts.length ? (
                        <span className="mailmsg-to">
                          {l.contacts.map((c) => (
                            <span key={c.email} className="mailmsg-addr" title={c.name}>
                              {c.email}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="text-bad">No recipients on the To line</span>
                      )}
                    </dd>
                  </div>
                ))}
              <div>
                <dt>Subject</dt>
                <dd>{editing ? <Input aria-label="Email subject" value={subject} onChange={(e) => setCustom(e.target.value)} /> : <b className="mailmsg-subject">{subject}</b>}</dd>
              </div>
            </dl>
            <div className="mailmsg-body">
              <Letter tpl={mail} inc={inc} customer={customer} letterhead={letterheadFor(customer, letterheads)} />
            </div>
            {pdfReady && (
              <div className="mailmsg-attach">
                <span className="mailmsg-file">
                  <FileLock2 {...ICON_SM} />
                  <span className="mono">{inc.id}.pdf</span>
                  <span className="muted">{customer.encryption.enabled ? 'Encrypted PDF' : 'PDF'}</span>
                </span>
              </div>
            )}
          </article>
        </FieldRoot>
      </div>
    </Sheet>
  );
}

/* ---------- Mail that needs action: held for review, failed, or never confirmed ---------- */

const MAIL_TONE: Record<'held' | 'failed' | 'unknown', { wash: string; icon: string; Icon: typeof MailX }> = {
  held: { wash: 'bg-warn-wash', icon: 'text-warn', Icon: Hourglass },
  failed: { wash: 'bg-bad-wash', icon: 'text-bad', Icon: MailX },
  unknown: { wash: 'bg-warn-wash', icon: 'text-warn', Icon: MailQuestion },
};

/* One strip under the status steps for the case's open mail. It holds the fix for its own cause, so the PDF badge
   and the send stamp never repeat it as separate alerts. */
function MailBanner({
  attempt,
  inc,
  customer,
  now,
  pdfBusy,
  canPdf,
  canDeliver,
  onMakePdf,
  onReview,
}: {
  attempt: SendAttempt;
  inc: Incident;
  customer: Customer;
  now: number;
  pdfBusy: boolean;
  canPdf: boolean;
  canDeliver: boolean;
  onMakePdf: () => void;
  onReview: () => void;
}) {
  const { smtps, retrySend, confirmDelivered, toast, can } = useStore();
  const [ask, setAsk] = useState<null | 'confirm' | 'resend'>(null);
  const [note, setNote] = useState('');
  const state = attempt.state as 'held' | 'failed' | 'unknown';
  const tone = MAIL_TONE[state];
  const sender = smtpOf(customer, smtps);
  const when = fmtDetected(attempt.at, now);
  const cause = attempt.cause;
  /* Whether what broke this mail is still broken; sending again before it is fixed fails the same way. */
  const blocked =
    state === 'failed' &&
    (cause === 'smtp-auth'
      ? smtpProblem(sender) !== null
      : cause === 'pdf-failed'
        ? inc.pdf !== 'ready'
        : cause === 'no-recipient'
          ? !recipientsFor(customer, attempt.recipients.map((r) => r.departmentId)).some((r) => r.line === 'to' && r.emails.length)
          : false);
  const fixed: Partial<Record<SendCause, string>> = {
    'smtp-auth': `Mail sender ${sender.name} works now. You can resend.`,
    'pdf-failed': 'PDF regenerated. You can resend.',
    'no-recipient': 'The To line has recipients now. You can resend.',
  };

  const retry = () => {
    setAsk(null);
    const next = retrySend(attempt.id);
    if (next.state === 'sent') toast(`Resent email to ${plural(next.recipients.length, 'department')}`);
  };

  const title = state === 'held' ? 'Customer email awaiting review' : state === 'failed' ? `Failed to send email · ${cause ? SEND_CAUSE_LABEL[cause] : ''}` : 'Unknown whether the customer received it';

  return (
    <section role="status" aria-label="Customer email" className={cn('mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-3 py-2.5', tone.wash)}>
      <tone.Icon {...ICON} className={cn('mt-0.5 flex-none self-start', tone.icon)} aria-hidden="true" />
      <div className="flex min-w-0 flex-[1_1_320px] flex-col text-[13px] leading-5">
        <p className="text-sm font-medium">{title}</p>
        {state === 'held' ? (
          <p className="text-ink-2">
            Prepared by the system at <span className="font-mono">{when}</span> · waiting {fmtAge(now - attempt.at)}. MTTD keeps running meanwhile.
          </p>
        ) : (
          <>
            {attempt.detail && (
              <p className="truncate font-mono text-xs leading-[18px] text-ink-2" title={attempt.detail}>
                {attempt.detail}
              </p>
            )}
            <p className="text-ink-2">
              {attempt.retryOf ? 'Resent' : 'Sent'} at <span className="font-mono">{when}</span>
              {/* The fix is a step this person would take with buttons they may not have. */}
              {canDeliver && <> · {state === 'failed' && cause && !blocked ? fixed[cause] : cause ? SEND_CAUSE_FIX[cause] : ''}</>}
            </p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {state === 'held' && (
          <Button variant="outline" size="sm" onClick={onReview}>
            {canDeliver ? 'Review and send' : 'View email'}
          </Button>
        )}
        {state === 'failed' && blocked && cause === 'smtp-auth' && can('senders', 'manage') && (
          <Button variant="outline" size="sm" asChild>
            <a href={`#/senders/${sender.id}`}>Fix mail sender</a>
          </Button>
        )}
        {state === 'failed' && blocked && cause === 'no-recipient' && can('customers', 'edit') && (
          <Button variant="outline" size="sm" asChild>
            <a href={`#/customers/${customer.id}`}>Fix recipients</a>
          </Button>
        )}
        {state === 'failed' && blocked && cause === 'pdf-failed' && canPdf && (
          <Button variant="outline" size="sm" onClick={onMakePdf} disabled={pdfBusy} aria-busy={pdfBusy}>
            {pdfBusy ? <Loader2 {...ICON_SM} className="animate-spin" /> : <FileLock2 {...ICON_SM} className="text-muted-foreground" />}
            {pdfBusy ? 'Generating PDF' : 'Regenerate PDF'}
          </Button>
        )}
        {state === 'unknown' && canDeliver && (
          <Button variant="outline" size="sm" onClick={() => setAsk('confirm')}>
            Confirm received
          </Button>
        )}
        {state !== 'held' && canDeliver && (
          <Button variant="outline" size="sm" disabled={blocked} title={blocked ? 'Fix the cause first. Sending now fails the same way.' : undefined} onClick={state === 'unknown' ? () => setAsk('resend') : retry}>
            <RefreshCw {...ICON_SM} className="text-muted-foreground" />
            Resend
          </Button>
        )}
        {can('deliveries') && (
          <Button variant="link" size="inline" asChild>
            <a href="#/deliveries">View in Outbox</a>
          </Button>
        )}
      </div>

      {ask === 'confirm' && (
        <Modal
          title="Confirm the customer received the email"
          subtitle={`${attempt.id} sent at ${when}. The incident becomes Sent to customer and MTTD stops at the send time.`}
          onClose={() => setAsk(null)}
          dirty={Boolean(note.trim())}
          footer={
            <>
              <Button variant="outline" onClick={() => setAsk(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  const undo = confirmDelivered(attempt.id, note.trim());
                  setAsk(null);
                  toast('Marked as received', undo);
                }}
              >
                Confirm received
              </Button>
            </>
          }
        >
          <TenantStrip customer={customer} />
          <Field label="Confirmed by">
            <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </Field>
        </Modal>
      )}
      {ask === 'resend' && (
        <Modal
          title="Resend this email"
          subtitle="It's not known whether the customer got the first one. If they did, they'll get the same email twice."
          onClose={() => setAsk(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => setAsk(null)}>
                Cancel
              </Button>
              <Button onClick={retry}>
                <Send {...ICON} />
                Resend
              </Button>
            </>
          }
        >
          <TenantStrip customer={customer} />
          <p className="text-ink-2">Ask the recipient first. If they got it, use Confirm received instead.</p>
        </Modal>
      )}
    </section>
  );
}

/* A mail the Auto Incident Policy prepared, shown as it will go out with today's groups and sender.
   Sending can still fail (a broken sender, say); the sheet then stays open on the cause. */
function HeldMailSheet({ id, inc, customer, now, canAct, onClose }: { id: string; inc: Incident; customer: Customer; now: number; canAct: boolean; onClose: () => void }) {
  const { sendsOf, smtps, approveSend, rejectSend, toast } = useStore();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState<SendAttempt | null>(null);
  const attempt = sendsOf(inc.id).find((s) => s.id === id);
  if (!attempt) return null;
  const sender = smtpOf(customer, smtps);
  const live: SendAttempt = failed ?? { ...attempt, recipients: recipientsFor(customer, attempt.recipients.map((r) => r.departmentId)), smtpId: sender.id };
  const predicted = attempt.state === 'held' ? judge(inc, live.recipients, sender, now) : null;

  const approve = () => {
    const next = approveSend(id);
    if (next.state === 'sent') {
      toast(`Sent email to ${plural(next.recipients.length, 'department')}`);
      onClose();
    } else setFailed(next);
  };
  const reject = () => {
    const undo = rejectSend(id, note.trim());
    toast('Email not sent. The incident still needs to go to the customer.', undo);
    onClose();
  };

  return (
    <Sheet
      title={canAct ? 'Review email before sending' : 'Email awaiting review'}
      width={600}
      onClose={onClose}
      dirty={rejecting && Boolean(note.trim())}
      footer={
        failed || attempt.state !== 'held' || !canAct ? (
          <Button variant="outline" size="lg" onClick={onClose}>
            Close
          </Button>
        ) : rejecting ? (
          <>
            <Button size="lg" onClick={reject}>
              Don't send this email
            </Button>
            <Button variant="outline" size="lg" onClick={() => setRejecting(false)}>
              Back
            </Button>
          </>
        ) : (
          <>
            <Button size="lg" onClick={approve}>
              <Send {...ICON} />
              Send
            </Button>
            <Button variant="outline" size="lg" onClick={() => setRejecting(true)}>
              Don't send
            </Button>
          </>
        )
      }
    >
      <TenantStrip customer={customer} />
      <p className={SUB}>
        <span className="font-mono">{attempt.id}</span> · Prepared by the system at <span className="font-mono">{fmtDetected(attempt.at, now)}</span> · waiting {fmtAge(now - attempt.at)}. MTTD keeps running meanwhile.
      </p>
      {failed?.cause ? (
        <CauseAlert cause={failed.cause} detail={failed.detail} lead="Failed to send ·" tone="bad" smtpId={failed.smtpId} customerId={customer.id} />
      ) : (
        predicted?.cause && <CauseAlert cause={predicted.cause} detail={predicted.detail} lead="Sending now will fail ·" tone="warn" smtpId={sender.id} customerId={customer.id} />
      )}
      {rejecting && (
        <Field label="Reason for not sending">
          <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
        </Field>
      )}
      <MailPreview attempt={live} />
    </Sheet>
  );
}

/* ---------- Report: the incident as a PDF, drawn with a report template ---------- */

/* The mock renderer is busy on every third download, so its notice can be seen; trying again works. */
let reportDownloads = 0;

/* The incident as a PDF with a report template: the built-in one unless another is picked. The api answers the
   file itself (GET /v1/tickets/{id}/report); this prototype only says what it would save. On a phone it is an icon. */
function ReportDownload({ inc }: { inc: Incident }) {
  const { templates, toast } = useStore();
  const builtIn = templates.find((t) => t.kind === 'report' && t.builtIn);
  /* '' is the built-in template, as the api reads a download with no template named. */
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const download = (close: () => void) => {
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      reportDownloads += 1;
      if (reportDownloads % 3 === 0) {
        toast('The report renderer is busy. Try again in a moment.');
        return;
      }
      const name = templates.find((t) => t.id === templateId)?.name ?? builtIn?.name ?? 'the built-in template';
      toast(`Prepared ${inc.id}.pdf with ${name}. This prototype does not create real files yet.`);
      close();
    }, 900);
  };
  return (
    <Popover
      align="right"
      trigger={
        <Button variant="outline" aria-label="Download report" title="Download this incident as a PDF" aria-busy={busy} data-compact="">
          {busy ? <Loader2 {...ICON} className="animate-spin" /> : <FileDown {...ICON} className="text-muted-foreground" />}
          <span className="tool-label">Report</span>
        </Button>
      }
    >
      {(close) => (
        <div className="flex flex-col gap-3 p-2">
          <Field label="Report template" hint="Filled with this incident's data. Each download is logged.">
            <TemplateSelect kind="report" label="Report template" value={templateId} onChange={setTemplateId} none={builtIn?.name ?? 'Built-in template'} only={(t) => !t.builtIn} />
          </Field>
          <Button onClick={() => download(close)} disabled={busy} aria-busy={busy}>
            {busy ? <Loader2 {...ICON} className="animate-spin" /> : <FileDown {...ICON} />}
            {busy ? 'Preparing PDF' : 'Download PDF'}
          </Button>
        </div>
      )}
    </Popover>
  );
}

/* This incident's email as the customer would get it now: the customer's email template (or another, to compare)
   filled with the incident's data, in their letterhead, from their mail sender to their auto-send departments. */
function EmailPreviewSheet({ inc, customer, onClose }: { inc: Incident; customer: Customer; onClose: () => void }) {
  const { templates, letterheads, smtps } = useStore();
  const auto = emailTemplateFor(customer, templates);
  const [mailId, setMailId] = useState(auto.template.id);
  const mail = templates.find((t) => t.id === mailId && t.kind === 'email') ?? auto.template;
  const line = (l: 'to' | 'cc') => customer.departments.filter((d) => d.autoSend && d.line === l).flatMap((d) => d.contacts.map((c) => c.email));
  return (
    <Sheet
      title="Email preview"
      width={720}
      onClose={onClose}
      footer={
        <Button variant="outline" size="lg" onClick={onClose}>
          Close
        </Button>
      }
    >
      <TenantStrip customer={customer} />
      <TemplatePick label="Email template" kind="email" value={mail.id} auto={auto} onChange={setMailId} preview />
      <InboxMail mail={mail} inc={inc} customer={customer} letterhead={letterheadFor(customer, letterheads)} smtp={smtpOf(customer, smtps)} to={line('to')} cc={line('cc')} encrypted={customer.encryption.enabled} />
    </Sheet>
  );
}

/* Shows the template picked automatically and why; a change applies to this send (or this preview) only. */
function TemplatePick({ label, kind, value, auto, onChange, preview }: { label: string; kind: 'report' | 'email'; value: string; auto: Resolved; onChange: (id: string) => void; preview?: boolean }) {
  const changed = value !== auto.template.id;
  return (
    <Field
      label={label}
      hint={
        changed ? (
          <>
            Changed for this {preview ? 'preview' : 'send'}. The automatic choice is {auto.template.name}.{' '}
            <Button variant="link" size="inline" onClick={() => onChange(auto.template.id)}>
              Use it
            </Button>
          </>
        ) : (
          auto.reason
        )
      }
    >
      <TemplateSelect kind={kind} label={label} value={value} onChange={onChange} mark={{ id: auto.template.id, text: 'automatic' }} />
    </Field>
  );
}

/* ---------- Close: the draft is ready, a person checks it and decides ---------- */

function ResolveModal({ inc, iocValues, canIoc, onClose, onResolved }: { inc: Incident; iocValues: string[]; canIoc: boolean; onClose: () => void; onResolved: () => void }) {
  const { me, myToken, updateIncident, addIocs, toast, customerOf, syncSecuronixClose } = useStore();
  const sop = SOPS[inc.kind];
  /* IM-02: with the customer's switch on, closing here always closes the linked Securonix incident too. */
  const site = customerOf(inc.customerId);
  const linked = inc.securonixNo !== null;
  const auto = linked && site.securonixAutoClose;
  /* Closing on Securonix goes out under the person's own token (requirement 14): without a working one it cannot. */
  const token = tokenState(myToken);
  const tokenWorks = token === 'ok' || token === 'expiring';
  const drafted = inc.aiState === 'ok' || inc.sopApplied;
  const [initialSummary] = useState(drafted ? `${sop.analysis} ${sop.recommendation}` : '');
  const [summary, setSummary] = useState(initialSummary);
  const [outcome, setOutcome] = useState('True Positive');
  const notInIoc = inc.groups.flatMap((g) => g.items).filter((f) => f.ioc && f.value !== null && !iocValues.includes(f.value));
  const [closeOnSiem, setCloseOnSiem] = useState(linked && inc.logSource === 'Securonix' && tokenWorks);
  const toSiem = auto || (linked && closeOnSiem);
  const [pushIoc, setPushIoc] = useState(false);
  const [tellCustomer, setTellCustomer] = useState(inc.sentAt !== null);
  const missing = inc.groups.flatMap((g) => g.items).filter((f) => f.value === null).length;

  const warning = !inc.sentAt
    ? 'This incident was never sent to the customer. Closing now leaves no MTTD and the customer gets no report.'
    : inc.status === 'waiting'
      ? "The customer hasn't replied. Closing ends the wait now; the customer can still reply on the incident."
      : missing > 0
        ? `${plural(missing, 'field')} still missing. The report will show them as No data.`
        : null;

  const confirm = () => {
    const before = inc;
    const now = Date.now();
    const parts = [`Closed incident: ${outcome}`, toSiem ? `closing ${inc.securonixNo} on Securonix with ${me.name}'s token` : '', pushIoc ? `sent ${plural(notInIoc.length, 'value')} to IoC` : ''].filter(Boolean);
    updateIncident(
      inc.id,
      (x) => ({
        ...withStatus(x, 'closed', now),
        closedAt: now,
        comments: tellCustomer && summary.trim() ? [...x.comments, { id: `${x.id}-c${x.comments.length}-${now}`, author: me.name, side: 'soc' as const, internal: false, at: now, text: `Closing summary: ${summary.trim()}`, attachments: [] }] : x.comments,
      }),
      parts.join(', '),
    );
    if (pushIoc) addIocs(notInIoc.map((f) => ({ type: f.ioc as IocType, value: f.value as string, customerId: inc.customerId, incidentId: inc.id, by: me.name, at: now })));
    syncSecuronixClose(inc.id, toSiem);
    /* Values already written to IoC, or an incident closed on Securonix, cannot be pulled back by the toast, so no undo then. */
    toast(toSiem ? 'Incident closed. Closing it on Securonix.' : 'Incident closed', pushIoc || toSiem ? undefined : () => updateIncident(inc.id, () => before));
    onResolved();
  };

  return (
    <Modal
      dirty={summary.trim() !== initialSummary.trim()}
      title={`Close incident ${inc.id}`}
      icon={
        <IconTile tone="accent">
          <CheckCircle2 {...ICON} />
        </IconTile>
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" onClick={confirm}>
            Close and save summary
          </Button>
        </>
      }
    >
      <TenantStrip customer={customerOf(inc.customerId)} />
      <Field label="What happened">
        <Textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </Field>
      <Field label="Outcome">
        <NativeSelect wrapperClassName="w-full" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option>True Positive</option>
          <option>False Positive</option>
          <option>Benign</option>
        </NativeSelect>
      </Field>
      <Field label="Also">
        <Choices>
          <Choice
            checked={toSiem}
            disabled={auto || !linked || !tokenWorks}
            onToggle={() => setCloseOnSiem(!closeOnSiem)}
            title={linked ? `Close on Securonix too (${inc.securonixNo})` : 'Close on Securonix too'}
            detail={
              !linked ? (
                'This incident has no Securonix No, so there is nothing to close there.'
              ) : tokenWorks ? (
                `${auto ? `Automatic for ${site.code}. ` : ''}Uses ${me.name}'s Securonix token${token === 'expiring' && myToken ? ` (expires ${fmtDate(myToken.expiresAt)})` : ''} and records the IM2 user`
              ) : auto ? (
                <span className="text-warn">Automatic for {site.code}, but your Securonix token {token === 'expired' ? 'has expired' : "isn't set"}. The close on Securonix will fail; set a token in My account, then retry from the incident.</span>
              ) : (
                <span className="text-warn">Your Securonix token {token === 'expired' ? 'has expired' : "isn't set"}. You can still close in IM2; close it on Securonix yourself until you set a token in My account.</span>
              )
            }
          />
          <Choice checked={tellCustomer} onToggle={() => setTellCustomer(!tellCustomer)} title="Post the summary to the customer in Conversation" />
          {canIoc && notInIoc.length > 0 && <Choice checked={pushIoc} onToggle={() => setPushIoc(!pushIoc)} title="Send indicators to IoC" detail={notInIoc.map((f) => f.label).join(', ')} />}
        </Choices>
      </Field>
      {warning && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      )}
    </Modal>
  );
}

function IsolateSheet({
  inc,
  customer,
  preset,
  existing,
  onClose,
  onConfirm,
}: {
  inc: Incident;
  customer: Customer;
  preset: string[];
  existing: string[];
  onClose: () => void;
  onConfirm: (items: { type: IocType; value: string }[]) => void;
}) {
  const candidates = inc.groups.flatMap((g) => g.items).filter((f) => f.ioc && f.value !== null);
  const [picked, setPicked] = useState<string[]>(preset);
  const available = candidates.filter((f) => !existing.includes(f.value as string));

  return (
    <Sheet
      title="Add to IoC"
      onClose={onClose}
      width={520}
      footer={
        <>
          <Button size="lg"
            disabled={!picked.length}
            onClick={() => onConfirm(available.filter((f) => picked.includes(f.value as string)).map((f) => ({ type: f.ioc as IocType, value: f.value as string })))}
          >
            <ListPlus {...ICON} />
            Add to IoC {picked.length || ''}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <TenantStrip customer={customer} />
      <Choices>
        {candidates.map((f) => {
          const value = f.value as string;
          const done = existing.includes(value);
          return (
            <Choice
              key={f.key}
              disabled={done}
              checked={done || picked.includes(value)}
              onToggle={() => setPicked((list) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]))}
              title={
                <>
                  {f.label}{' '}
                  <span className={SUB}>
                    {f.ioc}
                    {done ? ' · already in IoC' : ''}
                  </span>
                </>
              }
              detail={<span className="block truncate font-mono text-[13px]">{value}</span>}
            />
          );
        })}
      </Choices>
    </Sheet>
  );
}

/* ---------- Checkbox lists: one bordered box, a hairline between the rows, the whole row is the label ---------- */

function Choices({ children }: { children: ReactNode }) {
  return (
    <ItemGroup className="overflow-hidden rounded-lg border border-line-2 bg-card">
      {Children.toArray(children).map((row, i) => (
        <div role="listitem" key={isValidElement(row) && row.key !== null ? row.key : i}>
          {i > 0 && <ItemSeparator />}
          {row}
        </div>
      ))}
    </ItemGroup>
  );
}

function Choice({ checked, onToggle, title, detail, disabled = false }: { checked: boolean; onToggle: () => void; title: ReactNode; detail?: ReactNode; disabled?: boolean }) {
  return (
    <Item asChild size="sm" className="cursor-pointer flex-nowrap gap-3 rounded-none border-0 px-3.5 py-2.5 hover:bg-surface-2 has-disabled:cursor-default has-disabled:hover:bg-transparent">
      <label>
        <Checkbox disabled={disabled} checked={checked} onCheckedChange={onToggle} />
        <ItemContent className="min-w-0 gap-0">
          <ItemTitle className="w-full leading-5 font-normal">
            <span>{title}</span>
          </ItemTitle>
          {detail && <ItemDescription className="line-clamp-none text-xs leading-[18px]">{detail}</ItemDescription>}
        </ItemContent>
      </label>
    </Item>
  );
}
