import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, ListTree, Plus, Send } from 'lucide-react';
import { fmtAge, fmtDateTime, hasOpenLayer, isTyping, lettersOff, plural, useMemory, useNow, useWidth } from '../lib';
import { adviceDraft, normalizeSections, planEmails, reportFileName, SECTION_CATALOGUE, SECTION_ORDER, sectionAllowed } from '../reports';
import { PageBar } from '../shell';
import { useStore } from '../store';
import { EmptyState, ICON, ICON_SM, Modal, Pill, Popover, Segmented } from '../ui';
import type { ReportAdviceItem, ReportIntelItem, ReportIssue, ReportPlan, ReportSectionId } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { NOTE } from './parts';
import { DocumentView } from './reports/Document';
import { Outline, type OutlineActions } from './reports/Outline';
import { PeriodSheet } from './reports/PeriodSheet';
import { PlanSheet } from './reports/PlanSheet';
import { Preflight, StateTag } from './reports/Preflight';
import { Strip } from './reports/Strip';
import { Written, dropDraft, type Kind } from './reports/Written';
import { buildEditions, byUrgency, dueText, outlineRows, printed, useMinWidth, withContent } from './reports/model';

/* Reports, direction C: the report desk. The strip on top is the pile of editions waiting, most urgent first and its
   count is the sidebar's. Under it the desk has three columns: the plan's outline on the left, the customer's
   document in the middle as A4 pages, and the pre-send check on the right with the one action that changes with the state.
   The analyst finishes one edition and hands over to the next, which is how the old morning routine actually ran —
   except that nothing here is typed in by hand and nothing missing is filled in. */

export function ReportsPage() {
  const store = useStore();
  const { reportPlans, reportIssues, reportCtx, customers, customerOf, toast } = store;
  /* Edit works one edition: write, skip, rebuild, send. Manage changes the plan behind every edition. */
  const canWrite = store.can('reports', 'edit');
  const canPlan = store.can('reports', 'manage');
  const now = useNow(30_000);
  /* The content of a report only moves with the clock by the minute, so it is built against a minute, not a second. */
  const nowMin = Math.floor(now / 60_000) * 60_000;

  const [selId, setSelId] = useMemory<string | null>('reports:sel', null);
  const [leftTab, setLeftTab] = useMemory<'outline' | 'checks'>('reports:left', 'outline');
  const [writing, setWriting] = useState<Kind | null>(null);
  const [planSheet, setPlanSheet] = useState<{ plan: ReportPlan | null } | null>(null);
  const [periodSheet, setPeriodSheet] = useState(false);
  const [asking, setAsking] = useState<'send' | 'retry' | null>(null);
  const [active, setActive] = useState<ReportSectionId | null>(null);
  const wide = useMinWidth(1280);
  const phone = !useMinWidth(768);
  const [docRef, docW] = useWidth<HTMLDivElement>(860);

  const needContent = useCallback((issue: ReportIssue) => !issue.sent || issue.id === selId, [selId]);
  const editions = useMemo(
    () => buildEditions(reportPlans, reportIssues, customers, reportCtx, nowMin, needContent),
    [reportPlans, reportIssues, customers, reportCtx, nowMin, needContent],
  );
  const waiting = useMemo(() => editions.filter((e) => e.waiting).sort(byUrgency), [editions]);
  const picked = editions.find((e) => e.issue.id === selId) ?? waiting[0] ?? [...editions].sort((a, z) => z.issue.periodStart - a.issue.periodStart)[0];
  const sel = useMemo(() => (picked ? withContent(picked, reportCtx, nowMin) : undefined), [picked, reportCtx, nowMin]);

  const rows = useMemo(() => (sel ? outlineRows(sel) : []), [sel]);
  const pages = useMemo(() => printed(rows), [rows]);
  const pageKeys = pages.map((p) => p.id).join();

  /* The strip always shows which edition is open, even when it was reached by the fallback above. */
  useEffect(() => {
    if (sel && sel.issue.id !== selId) setSelId(sel.issue.id);
  });

  /* Writing belongs to one edition. Opening another closes the editor; its draft is kept until it is saved or dropped. */
  useEffect(() => setWriting(null), [selId]);

  /* The outline follows the document: whichever page is nearest the top of the column is the one marked. */
  useEffect(() => {
    const root = phone ? null : docRef.current;
    const seen = new Map<string, number>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const x of entries) seen.set(x.target.id, x.isIntersecting ? x.boundingClientRect.top : Number.POSITIVE_INFINITY);
        const best = [...seen].sort((a, z) => a[1] - z[1])[0];
        if (best && best[1] !== Number.POSITIVE_INFINITY) setActive(best[0].replace('doc-', '') as ReportSectionId);
      },
      { root, rootMargin: '0px 0px -72% 0px' },
    );
    for (const p of pages) {
      const el = document.getElementById(`doc-${p.id}`);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
    // The set of pages and the scrolling box are what the observer watches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKeys, phone, sel?.issue.id]);

  const step = useCallback(
    (by: 1 | -1) => {
      if (!waiting.length) return;
      const at = waiting.findIndex((e) => e.issue.id === selId);
      const next = waiting[Math.max(0, Math.min(waiting.length - 1, (at < 0 ? 0 : at) + (at < 0 ? 0 : by)))];
      if (next) setSelId(next.issue.id);
    },
    [waiting, selId, setSelId],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || hasOpenLayer() || e.ctrlKey || e.metaKey || e.altKey || lettersOff()) return;
      if (e.code === 'KeyJ') step(1);
      else if (e.code === 'KeyK') step(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step]);

  if (!sel)
    return (
      <>
        <Bar waiting={0} onAdd={canPlan ? () => setPlanSheet({ plan: null }) : null} onPeriod={null} />
        <EmptyState title="No report plans for the customers in view yet">
          {canPlan && (
            <Button variant="outline" size="sm" onClick={() => setPlanSheet({ plan: null })}>
              <Plus {...ICON_SM} />
              Add report plan
            </Button>
          )}
        </EmptyState>
        {planSheet && <PlanSheet plan={planSheet.plan} onClose={() => setPlanSheet(null)} onSaved={() => undefined} />}
      </>
    );

  /* Changes go to the saved plan; an on-demand edition only prints it with its own range and format. */
  const plan = sel.basePlan;
  const file = reportFileName(plan, sel.issue, sel.customer);
  const to = planEmails(plan, sel.customer);
  const nextWaiting = waiting.find((e) => e.issue.id !== sel.issue.id) ?? null;

  const jump = (id: ReportSectionId) => {
    setActive(id);
    document.getElementById(`doc-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const savePlan = (next: ReportPlan, what: string) => {
    const undo = store.saveReportPlan(next);
    toast(`${what}. Applies to all future editions.`, undo);
  };

  const act: OutlineActions = {
    jump,
    write: (id) => {
      setWriting(id === 'intel' ? 'intel' : 'advice');
      window.setTimeout(() => jump(id), 0);
    },
    skip: (id, skip) => {
      const undo = store.skipIssueSection(sel.issue.id, id, skip);
      /* A section label is quoted so it reads as a name inside the sentence. */
      toast(skip ? `Skipped “${SECTION_CATALOGUE[id].labelEn}” in this edition. The document states that this section is missing.` : `Put “${SECTION_CATALOGUE[id].labelEn}” back into this edition.`, undo);
    },
    setOn: (id, on) => {
      const sections = normalizeSections(plan.sections).map((s) => (s.id === id ? { ...s, on } : s));
      savePlan({ ...plan, sections }, `Turned ${on ? 'on' : 'off'} “${SECTION_CATALOGUE[id].labelEn}” in plan ${plan.name}`);
    },
    move: (id, by) => {
      const sections = normalizeSections(plan.sections);
      const at = sections.findIndex((s) => s.id === id);
      const to2 = at + by;
      if (at < 1 || to2 < 1 || to2 >= sections.length) return;
      const next = [...sections];
      [next[at], next[to2]] = [next[to2], next[at]];
      savePlan({ ...plan, sections: next }, `Moved “${SECTION_CATALOGUE[id].labelEn}” ${by < 0 ? 'up' : 'down'} in plan ${plan.name}`);
    },
    openPlan: () => setPlanSheet({ plan }),
  };

  const saveWritten = (kind: Kind, items: Record<string, string>[]) => {
    const inputs =
      kind === 'advice'
        ? { intel: sel.issue.inputs.intel, advice: items as unknown as ReportAdviceItem[] }
        : { intel: items as unknown as ReportIntelItem[], advice: sel.issue.inputs.advice };
    const undo = store.saveIssueInputs(sel.issue.id, inputs);
    setWriting(null);
    toast(`Saved ${plural(items.length, 'item')} in “${SECTION_CATALOGUE[kind].labelEn}” for ${sel.customer.name}.`, undo);
  };

  const sendAct = {
    send: () => setAsking('send'),
    retry: () => setAsking('retry'),
    rebuild: () => {
      const undo = store.rebuildIssue(sel.issue.id);
      toast(`Refreshed the data for the ${sel.periodText} edition.`, undo);
    },
    download: () => toast(`Prepared ${file}. This prototype does not create real files yet.`),
    write: () => act.write('advice'),
    skipWaf: (id: 'waf') => act.skip(id, true),
    openPlan: () => setPlanSheet({ plan }),
    next: nextWaiting ? () => setSelId(nextWaiting.issue.id) : null,
  };

  const onAdd = canPlan ? addSection(plan, savePlan) : null;
  const outline = <Outline e={sel} rows={rows} active={active} act={act} canReorder canWrite={canWrite} canPlan={canPlan} onAdd={onAdd} />;
  const preflight = <Preflight e={sel} now={now} act={sendAct} canWrite={canWrite} canPlan={canPlan} compact={!wide} brief={phone} />;

  return (
    <>
      <Bar waiting={waiting.length} onAdd={canPlan ? () => setPlanSheet({ plan: null }) : null} onPeriod={canWrite ? () => setPeriodSheet(true) : null} />

      <Strip
        waiting={waiting}
        all={editions}
        plans={reportPlans}
        nameOf={(id) => customerOf(id).name}
        selId={sel.issue.id}
        now={now}
        stacked={phone}
        onPick={setSelId}
        onNext={nextWaiting ? () => setSelId(nextWaiting.issue.id) : null}
      />

      <div
        /* A phone reads as one scrolling column; from md up each pane scrolls inside the window. */
        className="flex min-h-0 flex-1 flex-col max-md:overflow-y-auto md:grid"
        style={{ gridTemplateColumns: wide ? '292px minmax(0, 1fr) 356px' : '300px minmax(0, 1fr)' }}
      >
        <Card variant="pane" className="min-h-0 gap-0 overflow-hidden border-r py-0 max-md:flex-none max-md:border-r-0 max-md:border-b" role="region" aria-label={wide || leftTab === 'outline' ? 'Report sections' : 'Pre-send check'}>
          {phone ? (
            preflight
          ) : wide ? (
            outline
          ) : (
            <>
              <div className="flex-none border-b p-2">
                <Segmented
                  label="Left column view"
                  className="w-full"
                  value={leftTab}
                  onChange={setLeftTab}
                  options={[
                    { id: 'outline', label: 'Outline' },
                    { id: 'checks', label: `Pre-send check ${sel.checks.length}` },
                  ]}
                />
              </div>
              {leftTab === 'outline' ? outline : preflight}
            </>
          )}
        </Card>

        <section className="flex min-h-0 flex-col bg-background max-md:flex-none" aria-label="Document">
          <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b bg-card px-4 py-2">
            <div className="min-w-0 flex-[1_1_220px]">
              <h2 className="truncate text-[15px] leading-6 font-medium" title={sel.customer.name}>
                {sel.customer.name}
              </h2>
              <p className={cn(NOTE, 'truncate')}>
                {plan.name} · {sel.periodText} · <span className="font-mono">{sel.issue.id}</span>
              </p>
            </div>
            {sel.issue.onDemand && (
              <Pill tone="blue" className="font-normal" title={`Made by ${sel.issue.onDemand.by} for a picked period`}>
                On demand
              </Pill>
            )}
            <StateTag e={sel} />
            {sel.overdue && (
              <Pill tone="amber" className="font-medium text-warn">
                Overdue by {fmtAge(now - sel.dueAt)}
              </Pill>
            )}
            {!sel.overdue && <span className={cn(NOTE, 'hidden truncate lg:inline')}>{dueText(sel, now)}</span>}
            {phone && (
              <Popover
                align="right"
                width={300}
                trigger={
                  <Button variant="outline" size="sm" className="ml-auto pointer-coarse:min-h-11">
                    <ListTree {...ICON_SM} className="muted" />
                    Report sections
                  </Button>
                }
              >
                {(close) => (
                  <div className="max-h-[60vh] overflow-y-auto">
                    <Outline e={sel} rows={rows} active={active} act={{ ...act, jump: (id) => { close(); jump(id); } }} canReorder canWrite={canWrite} canPlan={canPlan} onAdd={onAdd} />
                  </div>
                )}
              </Popover>
            )}
            {/* With the right column folded into a tab, the one action still has to be in sight while the outline is open. */}
            {!wide && !phone && leftTab === 'outline' && (
              <span className="ml-auto flex-none">
                {sel.issue.sent ? (
                  nextWaiting && (
                    <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => setSelId(nextWaiting.issue.id)}>
                      Open next edition
                    </Button>
                  )
                ) : sel.state === 'review' || sel.issue.failed ? (
                  canWrite && (
                  <Button size="sm" className="pointer-coarse:min-h-11" onClick={sel.issue.failed ? sendAct.retry : sendAct.send}>
                    <Send {...ICON_SM} />
                    {sel.issue.failed ? 'Resend' : 'Send report'}
                  </Button>
                  )
                ) : (
                  <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => setLeftTab('checks')}>
                    View blockers <span className="font-mono">{sel.checks.filter((c) => c.level === 'block').length}</span>
                  </Button>
                )}
              </span>
            )}
          </header>

          <div ref={docRef} className="min-h-0 flex-1 overflow-y-auto max-md:overflow-visible">
            <DocumentView
              e={sel}
              pages={pages}
              sheetW={Math.max(320, Math.min(860, docW - 40))}
              active={active}
              onSheet={jump}
              handlers={{
                editor: (kind) => {
                  const section = rows.find((r) => r.id === kind);
                  if (!section || section.use === 'off' || section.use === 'skipped') return null;
                  if (writing === kind)
                    return (
                      <Written
                        key={`${sel.issue.id}:${kind}`}
                        kind={kind}
                        draftKey={`${sel.issue.id}:${kind}`}
                        items={kind === 'advice' ? sel.issue.inputs.advice : sel.issue.inputs.intel}
                        previous={kind === 'advice' ? adviceDraft(sel.issue, reportIssues) : null}
                        onSave={(items) => saveWritten(kind, items)}
                        onClose={() => setWriting(null)}
                      />
                    );
                  if (sel.issue.sent || (!canWrite && !sel.issue.editedBy)) return null;
                  return (
                    <div className="mt-4 flex items-center gap-3 border-t border-[color:var(--line)] pt-3">
                      {canWrite && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-[color:var(--line-2)] bg-transparent text-[color:var(--text)] hover:bg-[var(--surface-2)] hover:text-[color:var(--text)] pointer-coarse:min-h-11"
                        onClick={() => {
                          dropDraft(`${sel.issue.id}:${kind}`);
                          setWriting(kind);
                        }}
                      >
                        Write this section
                      </Button>
                      )}
                      {sel.issue.editedBy && (
                        <span className="text-[11px] leading-4 text-[color:var(--text-3)]">
                          Last written by {sel.issue.editedBy}
                          {sel.issue.editedAt ? ` · ${fmtDateTime(sel.issue.editedAt)}` : ''}
                        </span>
                      )}
                    </div>
                  );
                },
              }}
            />
          </div>
        </section>

        {wide && (
          <Card variant="pane" className="min-h-0 gap-0 overflow-hidden border-l py-0" role="region" aria-label="Pre-send check">
            {preflight}
          </Card>
        )}
      </div>

      {planSheet && <PlanSheet plan={planSheet.plan} customerId={sel.customer.id} readOnly={!canPlan} onClose={() => setPlanSheet(null)} onSaved={() => undefined} />}
      {periodSheet && <PeriodSheet planId={plan.id} onClose={() => setPeriodSheet(false)} onMade={setSelId} />}

      {asking && (
        <Modal
          title={asking === 'retry' ? `Resend ${plan.name}?` : `Send ${plan.name} to ${sel.customer.name}?`}
          subtitle={`${sel.periodText} · ${plural(to.length, 'address', 'addresses')}`}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  const r = asking === 'retry' ? store.retryIssue(sel.issue.id) : store.sendIssue(sel.issue.id);
                  setAsking(null);
                  toast(r.text);
                }}
              >
                <Send {...ICON_SM} />
                {asking === 'retry' ? 'Resend' : 'Send report'}
              </Button>
            </>
          }
        >
          <ul className="flex flex-col gap-0.5">
            {to.map((x) => (
              <li key={x} className="font-mono text-[13px] leading-5 [overflow-wrap:anywhere]">
                {x}
              </li>
            ))}
          </ul>
          <p className="font-mono text-[13px] leading-5 break-all text-ink-2">{file}</p>
          <p className="text-sm leading-[22px]">Once sent, it cannot be recalled and this edition can no longer be edited.</p>
          {asking === 'retry' && sel.issue.failed && <p className={NOTE}>Last attempt failed: {sel.issue.failed.detail}</p>}
        </Modal>
      )}
    </>
  );
}

function Bar({ waiting, onAdd, onPeriod }: { waiting: number; onAdd: (() => void) | null; onPeriod: (() => void) | null }) {
  return (
    <PageBar
      title="Reports"
      meta={
        <span className="ml-1 font-mono text-sm text-muted-foreground max-sm:hidden" title="Editions that need attention">
          {waiting}
        </span>
      }
    >
      {onPeriod && (
        <Button variant="outline" aria-label="Report for a period" title="Make a report for a day, month, quarter, year or custom range" className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11" onClick={onPeriod}>
          <CalendarRange {...ICON} />
          <span className="max-sm:hidden">Report for a period</span>
        </Button>
      )}
      {onAdd && (
        <Button variant="outline" aria-label="Add report plan" title="Add report plan" className="max-sm:w-9 max-sm:px-0 pointer-coarse:min-h-11 max-sm:pointer-coarse:w-11" onClick={onAdd}>
          <Plus {...ICON} />
          <span className="max-sm:hidden">Add plan</span>
        </Button>
      )}
    </PageBar>
  );
}

/* Sections the plan does not list yet, so a plan that only ever had two can grow without touching the catalogue. */
function addSection(plan: ReportPlan, savePlan: (next: ReportPlan, what: string) => void) {
  const listed = new Set(normalizeSections(plan.sections).map((s) => s.id));
  const options = SECTION_ORDER.filter((id) => !listed.has(id) && sectionAllowed(id, plan.cadence, plan.format));
  return {
    options,
    add: (id: ReportSectionId) => savePlan({ ...plan, sections: [...normalizeSections(plan.sections), { id, on: true }] }, `Added “${SECTION_CATALOGUE[id].labelEn}” to plan ${plan.name}`),
  };
}
