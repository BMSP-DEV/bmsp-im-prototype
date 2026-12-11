import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CirclePause, GitFork, Globe, Info, ListPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { aggregateWindow, DEFAULT_SITE, DEFAULT_STATE_TEXT, defaultReach, effectiveRule, NO_RULE_HINT, NO_RULE_LABEL, POLICY_ACTION_HINT, POLICY_ACTION_LABEL, POLICY_EMAIL_LABEL, policyKey, reviewsMail, ruleFor, useOf, type DefaultState } from '../policies';
import { fmtDate, fmtMinutes, groupViolations, plural, showPendingViolations, useNow, violationState } from '../lib';
import { EmptyState, ICON, ICON_SM, Modal, MultiMenu, Pill, SevTag } from '../ui';
import type { Customer, PolicyRule, PolicySeen } from '../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { BulkSheet } from './policy/BulkSheet';
import { RuleSheet, seenAcross, sitesText, type RuleSheetOpen } from './policy/RuleSheet';
import { ACTION_ICON, actionText, customerMail, entitiesText, seenOf, seenText, templateOf, UNSET_ICON, valuesOf } from './policy/shared';

type View = 'all' | 'single' | 'aggregate' | 'ignore' | 'off' | 'unset';

/* Each view is a question an admin asks of the rules. "unset" is not a rule at all: names the SIEM raised that nothing answers. */
const VIEWS: { id: View; label: string; test: (r: PolicyRule) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'single', label: POLICY_ACTION_LABEL.single, test: (r) => r.active && r.action === 'single' },
  { id: 'aggregate', label: POLICY_ACTION_LABEL.aggregate, test: (r) => r.active && r.action === 'aggregate' },
  { id: 'ignore', label: POLICY_ACTION_LABEL.ignore, test: (r) => r.active && r.action === 'ignore' },
  { id: 'off', label: 'Off', test: (r) => !r.active },
  { id: 'unset', label: NO_RULE_LABEL, test: () => false },
];

/* inherited: a default policy answering for this Site; rule is the default as it acts here (off when turned off here). */
type Row =
  | { kind: 'rule'; rule: PolicyRule; seen?: PolicySeen; overrides?: PolicyRule }
  | { kind: 'inherited'; rule: PolicyRule; def: PolicyRule; offHere: boolean; seen?: PolicySeen }
  | { kind: 'unset'; seen: PolicySeen; state: DefaultState | null };

const COLS = 5;

export function PolicyPage() {
  const { customers, scope, policies, policySeen, policyDefaults, policyDefaultUse, violations, savePolicies, removePolicies, saveDefaultPolicies, removeDefaultPolicies, setPolicyDefaultUse, toast, me, can } = useStore();
  const canEdit = can('policy', 'edit');
  const canDelete = can('policy', 'manage');
  /* Defaults reach every Site, so changing them takes the delete level (Admin, Shift lead). A Site's own switches follow edit. */
  const canDefaults = can('policy', 'manage');
  const now = useNow(60_000);
  const [view, setView] = useState<View>('all');
  const [text, setText] = useState('');
  const [customerIds, setCustomerIds] = useState<string[]>([]);
  const [sheet, setSheet] = useState<RuleSheetOpen | null>(null);
  const [bulk, setBulk] = useState<{ customerId: string | null; names?: string[] } | null>(null);
  const [deleting, setDeleting] = useState<PolicyRule | null>(null);
  /* A rule changed from this view stays in it until the view changes, so a row never vanishes under the pointer. */
  const [keep, setKeep] = useState<string[]>([]);
  const [fresh, setFresh] = useState<string[]>([]);

  const inView = scope ? customers.filter((c) => scope.includes(c.id)) : customers;
  const shownCustomers = customerIds.length ? inView.filter((c) => customerIds.includes(c.id)) : inView;
  const customerOf = (id: string) => customers.find((c) => c.id === id) as Customer;

  const q = policyKey(text);
  const hit = (customerId: string, policy: string, note = '') => !q || policyKey(policy).includes(q) || policyKey(note).includes(q) || policyKey(customerOf(customerId).name).includes(q);
  const inFilter = (customerId: string) => shownCustomers.some((c) => c.id === customerId);

  const effective = (customerId: string, policy: string) => effectiveRule(policies, policyDefaults, policyDefaultUse, customerId, policy);
  const rules = policies.filter((r) => inFilter(r.customerId) && hit(r.customerId, r.policy, r.note));
  /* Defaults that answer for a shown Site, one row per Site, as they act there. */
  const inherited = shownCustomers.flatMap((c) => {
    const u = useOf(policyDefaultUse, c.id);
    if (!u.on) return [];
    return policyDefaults
      .filter((d) => !ruleFor(policies, c.id, d.policy) && hit(c.id, d.policy, d.note))
      .map((d) => ({ customerId: c.id, def: d, offHere: u.off.includes(d.id), rule: { ...d, customerId: c.id, active: d.active && !u.off.includes(d.id) } }));
  });
  const showDefaults = !customerIds.length;
  const defaults = showDefaults ? policyDefaults.filter((d) => !q || policyKey(d.policy).includes(q) || policyKey(d.note).includes(q) || 'default'.includes(q)) : [];
  const unset = policySeen.filter((s) => inFilter(s.customerId) && !effective(s.customerId, s.policy).rule && hit(s.customerId, s.policy));
  const count = (v: View) => {
    if (v === 'unset') return unset.length;
    const test = VIEWS.find((x) => x.id === v)!.test;
    return rules.filter(test).length + inherited.filter((i) => test(i.rule)).length + defaults.filter(test).length;
  };

  const changeView = (next: View) => {
    setView(next);
    setKeep([]);
  };
  const narrow = (fn: () => void) => {
    fn();
    setKeep([]);
  };

  /* Rows by customer, in the customer order of the rest of the app. Rules read alphabetically; unset names put the busiest first. */
  const groups = useMemo(() => {
    const test = VIEWS.find((v) => v.id === view)!.test;
    return shownCustomers
      .map((c) => {
        const rows: Row[] =
          view === 'unset'
            ? unset.filter((s) => s.customerId === c.id).sort((a, z) => z.events - a.events).map((seen): Row => ({ kind: 'unset', seen, state: effective(c.id, seen.policy).state }))
            : [
                ...rules
                  .filter((r) => r.customerId === c.id && (test(r) || keep.includes(r.id)))
                  .map((rule): Row => ({ kind: 'rule', rule, seen: seenOf(policySeen, c.id, rule.policy), overrides: ruleFor(policyDefaults, DEFAULT_SITE, rule.policy) })),
                ...inherited
                  .filter((i) => i.customerId === c.id && (test(i.rule) || keep.includes(`${c.id}:${i.def.id}`)))
                  .map((i): Row => ({ kind: 'inherited', rule: i.rule, def: i.def, offHere: i.offHere, seen: seenOf(policySeen, c.id, i.def.policy) })),
              ].sort((a, z) => (a.kind === 'unset' || z.kind === 'unset' ? 0 : a.rule.policy.localeCompare(z.rule.policy)));
        return { customer: c, rows, unset: unset.filter((s) => s.customerId === c.id) };
      })
      .filter((g) => g.rows.length);
  }, [shownCustomers, view, unset, rules, inherited, keep, policySeen, policyDefaults]);
  const defaultRows = view === 'unset' ? [] : defaults.filter((d) => VIEWS.find((v) => v.id === view)!.test(d) || keep.includes(d.id)).sort((a, z) => a.policy.localeCompare(z.policy));

  /* Pending violation groups per unset name, counted the way the Violations page counts them. */
  const waiting = useMemo(() => {
    const pending = violations.filter((v) => v.source === 'Securonix' && violationState(v) === 'pending');
    return (customerId: string, policy: string) => groupViolations(pending.filter((v) => v.customerId === customerId && policyKey(v.policy) === policyKey(policy))).length;
  }, [violations]);

  const saved = (ids: string[]) => {
    setKeep((k) => [...k, ...ids]);
    setFresh(ids);
  };
  useEffect(() => {
    if (!fresh.length) return;
    document.querySelector(`[data-rule="${fresh[0]}"]`)?.scrollIntoView({ block: 'nearest' });
    const t = window.setTimeout(() => setFresh([]), 2600);
    return () => window.clearTimeout(t);
  }, [fresh]);

  const setActive = (rule: PolicyRule, active: boolean) => {
    const undo = savePolicies([{ ...rule, active, by: me.name, at: Date.now() }]);
    setKeep((k) => [...k, rule.id]);
    const customer = customerOf(rule.customerId);
    toast(active ? `Turned on "${rule.policy}": ${actionText(rule.action, rule.severity, customer)}` : `Turned off "${rule.policy}". This name now waits for triage in Violations.`, undo);
  };

  const remove = (rule: PolicyRule) => {
    const isDefault = rule.customerId === DEFAULT_SITE;
    const undo = isDefault ? removeDefaultPolicies([rule.id]) : removePolicies([rule.id]);
    setDeleting(null);
    toast(isDefault ? `Deleted the default policy for "${rule.policy}"` : `Deleted the rule for "${rule.policy}"`, undo);
  };

  const seenAll = useMemo(() => seenAcross(policySeen), [policySeen]);
  const reachOf = (d: PolicyRule) => defaultReach(d, policies, policyDefaultUse, inView);
  const setDefaultActive = (d: PolicyRule, active: boolean) => {
    const undo = saveDefaultPolicies([{ ...d, active, by: me.name, at: Date.now() }]);
    setKeep((k) => [...k, d.id]);
    const n = reachOf(d).applies;
    toast(active ? `Turned on the default policy "${d.policy}" at ${sitesText(n)}` : `Turned off the default policy "${d.policy}". At ${sitesText(n)} this name now waits for triage in Violations.`, undo);
  };
  /* One default, on or off for one Site. */
  const setUsedHere = (customer: Customer, d: PolicyRule, on: boolean) => {
    const u = useOf(policyDefaultUse, customer.id);
    const undo = setPolicyDefaultUse({ ...u, off: on ? u.off.filter((x) => x !== d.id) : [...u.off, d.id], by: me.name, at: Date.now() });
    setKeep((k) => [...k, `${customer.id}:${d.id}`]);
    toast(on ? `Default policy "${d.policy}" is on again at ${customer.name}` : `Default policy "${d.policy}" is off at ${customer.name}. This name waits for triage in Violations there.`, undo);
  };
  /* All defaults, on or off for one Site. */
  const setSiteDefaults = (customer: Customer, on: boolean) => {
    const u = useOf(policyDefaultUse, customer.id);
    const undo = setPolicyDefaultUse({ ...u, on, by: me.name, at: Date.now() });
    const n = policyDefaults.filter((d) => !ruleFor(policies, customer.id, d.policy)).length;
    toast(on ? `Default policies are on at ${customer.name}: ${plural(n, 'name')} without a rule of its own now follow them` : `Default policies are off at ${customer.name}. Its own rules still apply; ${plural(n, 'other name')} wait for triage in Violations.`, undo);
  };

  const filtered = Boolean(text || customerIds.length);
  const clear = () =>
    narrow(() => {
      setText('');
      setCustomerIds([]);
    });
  const presetCustomer = shownCustomers.length === 1 ? shownCustomers[0].id : null;
  const unsetAll = count('unset');

  return (
    <>
      <PageBar title="Auto Incident Policy" meta={<span className="font-mono text-sm text-muted-foreground">{policies.length}</span>}>
        {canEdit && (
        <>
        <Button variant="outline" aria-label="Add several" onClick={() => setBulk({ customerId: presetCustomer })}>
          <ListPlus {...ICON} className="text-muted-foreground" />
          <span className="max-md:hidden">Add several</span>
        </Button>
        <Button onClick={() => setSheet({ mode: 'add', customerId: presetCustomer })}>
          <Plus {...ICON} />
          <span className="max-md:sr-only">Add policy</span>
        </Button>
        </>
        )}
      </PageBar>

      <div className="flex min-h-0 flex-1 flex-col max-md:overflow-auto">
        <div className="flex flex-none flex-wrap items-end justify-between gap-x-4 border-b">
          <TabsRoot value={view} onValueChange={(v) => changeView(v as View)} className="max-w-full min-w-0 gap-0">
            <TabsList variant="line" aria-label="View" className="h-auto max-w-full justify-start gap-0 overflow-x-auto group-data-[orientation=horizontal]/tabs:h-auto overflow-y-hidden rounded-none border-0 p-0 pl-2 max-md:pl-1">
              {VIEWS.map((v) => {
                const n = count(v.id);
                return (
                  <TabsTrigger
                    key={v.id}
                    value={v.id}
                    id={`pol-view-${v.id}`}
                    aria-controls="pol-panel"
                    title={`${v.label}: ${v.id === 'unset' ? plural(n, 'name') : plural(n, 'rule')}`}
                    className={cn(
                      'h-auto flex-none flex-col items-start justify-start gap-0.5 rounded-none px-3 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-3 group-data-[orientation=horizontal]/tabs:after:bottom-0 pointer-coarse:min-h-11',
                      v.id === 'unset' && 'ml-2 border-l pl-5 group-data-[orientation=horizontal]/tabs:after:left-5',
                    )}
                  >
                    <b className="font-mono text-xl leading-6 font-medium text-foreground">{n}</b>
                    <span className="text-xs leading-4 whitespace-nowrap">{v.label}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </TabsRoot>
          <div className="flex items-center gap-2 px-4 pb-2.5 max-md:w-full max-md:pt-2" role="group" aria-label="Filters">
            <label className="sr-only" htmlFor="pol-text">
              Search policies
            </label>
            <InputGroup className="h-8 w-[240px] max-[1100px]:w-[180px] max-md:w-auto max-md:flex-1 pointer-coarse:min-h-11">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput id="pol-text" placeholder="Search policy name or note" value={text} onChange={(e) => narrow(() => setText(e.target.value))} />
            </InputGroup>
            {inView.length > 1 && (
              <MultiMenu
                label="Customer"
                named
                align="right"
                menuClassName="w-80"
                title={`Customers shown: ${customerIds.length ? shownCustomers.map((c) => c.name).join(', ') : 'All customers'}`}
                head={
                  <DropdownMenuLabel inset className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                    <span className="flex-1">Show only</span>
                    <span className="w-10 flex-none text-right">Rules</span>
                    <span className="w-16 flex-none text-right">Not set</span>
                  </DropdownMenuLabel>
                }
                selected={customerIds}
                onChange={(ids) => narrow(() => setCustomerIds(ids))}
                options={inView.map((c) => {
                  const n = policies.filter((r) => r.customerId === c.id).length;
                  const u = policySeen.filter((s) => s.customerId === c.id && !effective(c.id, s.policy).rule).length;
                  return {
                    value: c.id,
                    label: c.name,
                    meta: (
                      <>
                        <span className="w-10 flex-none text-right tabular-nums">{n}</span>
                        <span className="w-16 flex-none text-right tabular-nums">{u}</span>
                      </>
                    ),
                  };
                })}
              />
            )}
            {filtered && (
              <Button variant="link" size="inline" className="flex-none" aria-label="Clear filters" title="Clear filters" onClick={clear}>
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* The allowlist, said plainly: what a name with no rule does, and how many such names are arriving now. */}
        <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2 text-[13px] leading-5 text-ink-2">
          <p className="flex min-w-0 flex-[1_1_420px] items-start gap-2">
            <Info {...ICON_SM} className="mt-[3px] flex-none text-muted-foreground" aria-hidden="true" />
            <span>
              The system opens incidents only for names with an active rule: the Site’s own rule first, otherwise the default policy if the Site has defaults on. Names with neither, or a rule that is off, open nothing and wait for triage in{' '}
              <Button variant="link" size="inline" asChild>
                <a href="#/violations">Violations</a>
              </Button>
            </span>
          </p>
          {view !== 'unset' && unsetAll > 0 && (
            <Button variant="link" size="inline" className="flex-none pointer-coarse:min-h-11" onClick={() => changeView('unset')}>
              <span className="font-mono">{unsetAll}</span> {unsetAll === 1 ? 'name' : 'names'} from the SIEM not set yet
            </Button>
          )}
        </div>

        <div id="pol-panel" role="tabpanel" aria-labelledby={`pol-view-${view}`} className="md:min-h-0 md:flex-1 md:overflow-auto md:[scrollbar-gutter:stable]">
          <Table containerClassName="contents" className="md:min-w-[920px]">
            <TableHeader className="max-md:hidden">
              <TableRow>
                <TableHead className="w-[30%]">Policy</TableHead>
                <TableHead className="w-[25%]">What the system does</TableHead>
                <TableHead className="w-[17%]">Sent to customer</TableHead>
                <TableHead>Note</TableHead>
                <TableHead className="w-[136px]">{view === 'unset' ? '' : 'Active'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {showDefaults && view !== 'unset' && (defaultRows.length > 0 || (!q && view === 'all')) && (
                <Fragment key="default">
                  <TableRow className="hover:bg-transparent max-md:block">
                    <TableCell colSpan={COLS} className="sticky top-[38px] z-[5] h-auto border-b bg-surface-2 py-1.5 whitespace-normal max-md:top-0 max-md:block max-md:px-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <Globe {...ICON_SM} className="flex-none text-muted-foreground" aria-hidden="true" />
                        <h2 className="text-[13px] leading-5 font-semibold">Default policies</h2>
                        <span className="text-xs leading-5 text-muted-foreground">For every Site with defaults on. A Site’s own rule for the same name wins.</span>
                        <span className="text-xs leading-5 text-muted-foreground">
                          <span className="font-mono">{defaultRows.length}</span> {defaultRows.length === 1 ? 'rule' : 'rules'}
                        </span>
                        <span className="ml-auto flex items-center gap-3">
                          {canDefaults ? (
                            <Button variant="ghost" size="xs" className="text-ink-2 pointer-coarse:min-h-11" onClick={() => setSheet({ mode: 'add', customerId: DEFAULT_SITE })}>
                              <Plus />
                              Add default
                            </Button>
                          ) : (
                            <span className="text-xs leading-5 text-muted-foreground">Admin and Shift lead edit defaults</span>
                          )}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                  {defaultRows.map((d) => {
                    const r = reachOf(d);
                    return (
                      <RuleRow
                        key={d.id}
                        rule={d}
                        seen={seenOf(seenAll, DEFAULT_SITE, d.policy)}
                        customer={null}
                        now={now}
                        fresh={fresh.includes(d.id)}
                        badge={<Pill tone="blue">Default</Pill>}
                        extra={
                          <p className={SUB} title={[r.applies.length && `In effect: ${r.applies.map((c) => c.name).join(', ')}`, r.overridden.length && `Own rule: ${r.overridden.map((c) => c.name).join(', ')}`, r.off.length && `Off: ${r.off.map((c) => c.name).join(', ')}`].filter(Boolean).join('\n')}>
                            {d.active ? 'In effect' : 'Off for every Site. When on, applies'} at <span className="font-mono">{r.applies.length}</span> of <span className="font-mono">{inView.length}</span> Sites
                            {r.overridden.length > 0 && <> · own rule at {r.overridden.map((c) => c.code).join(', ')}</>}
                            {r.off.length > 0 && <> · off at {r.off.map((c) => c.code).join(', ')}</>}
                          </p>
                        }
                        onActive={canDefaults ? (on) => setDefaultActive(d, on) : null}
                        onEdit={canDefaults ? () => setSheet({ mode: 'edit', rule: d }) : null}
                        onDelete={canDefaults ? () => setDeleting(d) : null}
                      />
                    );
                  })}
                  {!defaultRows.length && (
                    <TableRow className="hover:bg-transparent max-md:block">
                      <TableCell colSpan={COLS} className="py-3 text-[13px] text-muted-foreground max-md:block max-md:px-4">No default policies yet. Every Site uses only its own rules.</TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )}
              {groups.map(({ customer, rows, unset: open }) => (
                <Fragment key={customer.id}>
                  <TableRow className="hover:bg-transparent max-md:block">
                    <TableCell colSpan={COLS} className="sticky top-[38px] z-[5] h-auto border-b bg-surface-2 py-1.5 whitespace-normal max-md:top-0 max-md:block max-md:px-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <h2 className="text-[13px] leading-5 font-semibold">{customer.name}</h2>
                        <span className="text-xs leading-5 text-muted-foreground">
                          Default email{' '}
                          <a href={`#/customers/${customer.id}`} className="text-brand underline-offset-4 hover:underline" title="Set on the customer page">
                            {customerMail(customer)}
                          </a>
                        </span>
                        <span className="text-xs leading-5 text-muted-foreground">
                          <span className="font-mono">{rows.length}</span> {view === 'unset' ? (rows.length === 1 ? 'name' : 'names') : rows.length === 1 ? 'rule' : 'rules'}
                        </span>
                        <SiteDefaults customer={customer} onChange={canEdit ? (on) => setSiteDefaults(customer, on) : null} />
                        <span className="ml-auto flex items-center gap-3">
                          {view !== 'unset' && open.length > 0 && (
                            <Button variant="link" size="inline" className="text-xs" onClick={() => {
                              setCustomerIds([customer.id]);
                              changeView('unset');
                            }}>
                              <span className="font-mono">{open.length}</span> not set
                            </Button>
                          )}
                          {!canEdit ? null : view === 'unset' ? (
                            <Button variant="outline" size="xs" className="pointer-coarse:min-h-11" onClick={() => setBulk({ customerId: customer.id, names: rows.map((r) => (r.kind === 'unset' ? r.seen.policy : r.rule.policy)) })}>
                              Set all {rows.length} at once
                            </Button>
                          ) : (
                            <Button variant="ghost" size="xs" className="text-ink-2 pointer-coarse:min-h-11" onClick={() => setSheet({ mode: 'add', customerId: customer.id })}>
                              <Plus />
                              Add
                            </Button>
                          )}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                  {rows.map((row) =>
                    row.kind === 'rule' ? (
                      <RuleRow
                        key={row.rule.id}
                        rule={row.rule}
                        seen={row.seen}
                        customer={customer}
                        now={now}
                        fresh={fresh.includes(row.rule.id)}
                        badge={
                          row.overrides && (
                            <Pill tone="gray" title={`${DEFAULT_STATE_TEXT.overridden}: ${actionText(row.overrides.action, row.overrides.severity, customer)}`}>
                              Overrides default
                            </Pill>
                          )
                        }
                        onActive={canEdit ? (on) => setActive(row.rule, on) : null}
                        onEdit={canEdit ? () => setSheet({ mode: 'edit', rule: row.rule }) : null}
                        onDelete={canDelete ? () => setDeleting(row.rule) : null}
                      />
                    ) : row.kind === 'inherited' ? (
                      <RuleRow
                        key={`${customer.id}:${row.def.id}`}
                        rule={row.rule}
                        seen={row.seen}
                        customer={customer}
                        now={now}
                        fresh={false}
                        badge={<Pill tone="blue" title={DEFAULT_STATE_TEXT['in-effect']}>Default</Pill>}
                        extra={<p className={SUB}>{!row.def.active ? 'Off in the default policy for every Site' : row.offHere ? 'Default turned off at this Site only' : 'From the default policy'}</p>}
                        switchLabel={`Use the default policy at ${customer.name}: ${row.def.policy}`}
                        switchTitle={!row.def.active ? 'The default policy itself is off' : undefined}
                        onActive={canEdit && row.def.active ? (on) => setUsedHere(customer, row.def, on) : null}
                        onOverride={canEdit ? () => setSheet({ mode: 'add', customerId: customer.id, names: [row.def.policy], values: { ...valuesOf(row.def), note: '', active: true } }) : null}
                        onEdit={null}
                        onDelete={null}
                      />
                    ) : (
                      <UnsetRow key={row.seen.policy} seen={row.seen} state={row.state} now={now} waiting={waiting(customer.id, row.seen.policy)} onSet={canEdit ? () => setSheet({ mode: 'add', customerId: customer.id, names: [row.seen.policy] }) : null} />
                    ),
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
          {!groups.length && !defaultRows.length && (
            <EmptyState
              className="py-12"
              title={
                filtered
                  ? text
                    ? `No policy matches "${text}"`
                    : 'No rules for the selected customers in this view'
                  : view === 'unset'
                    ? 'Every name from the SIEM has a rule'
                    : view === 'off'
                      ? 'No rules are off'
                      : view === 'all'
                        ? 'No rules yet. Every name waits for triage in Violations.'
                        : `No rules set to ${VIEWS.find((v) => v.id === view)!.label}`
              }
            >
              {filtered ? (
                <Button variant="link" size="inline" onClick={clear}>
                  Clear filters
                </Button>
              ) : (
                canEdit &&
                view !== 'unset' && (
                  <Button variant="outline" size="sm" onClick={() => setSheet({ mode: 'add', customerId: presetCustomer })}>
                    Add policy
                  </Button>
                )
              )}
            </EmptyState>
          )}
        </div>
      </div>

      {sheet && (
        <RuleSheet
          key={sheet.mode === 'edit' ? sheet.rule.id : 'add'}
          open={sheet}
          onClose={() => setSheet(null)}
          onSaved={saved}
          onEdit={(rule) => setSheet({ mode: 'edit', rule })}
        />
      )}
      {bulk && <BulkSheet customerId={bulk.customerId} names={bulk.names} onClose={() => setBulk(null)} onSaved={saved} />}
      {deleting && (
        <DeleteDialog
          rule={deleting}
          customer={deleting.customerId === DEFAULT_SITE ? null : customerOf(deleting.customerId)}
          reach={deleting.customerId === DEFAULT_SITE ? reachOf(deleting).applies : undefined}
          seen={seenOf(policySeen, deleting.customerId, deleting.policy)}
          onClose={() => setDeleting(null)}
          onDelete={() => remove(deleting)}
          onTurnOff={() => {
            if (deleting.customerId === DEFAULT_SITE) setDefaultActive(deleting, false);
            else setActive(deleting, false);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

/* ---------- Rows: each reads as a sentence. "When <Policy> fires, the system <does this>, mail <goes so>, because <note>." ---------- */

const ROW = 'max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1.5 max-md:border-b max-md:px-4 max-md:py-3';
const CELL = 'h-auto py-2.5 align-top whitespace-normal max-md:border-0 max-md:p-0 max-md:first:pl-0 max-md:last:pr-0';
const SUB = 'text-xs leading-[18px] text-muted-foreground';
/* Short enough for one line in the row; the sheet carries the full hint. */
const ROW_HINT = { single: POLICY_ACTION_HINT.single, aggregate: '', ignore: 'Dropped as noise' };

function PolicyCell({ name, seen, now, dim, badge, anySite }: { name: string; seen?: PolicySeen; now: number; dim?: boolean; badge?: ReactNode; anySite?: boolean }) {
  return (
    <TableCell className={cn(CELL, 'max-md:col-start-1')}>
      <p className={cn('text-sm leading-5 font-medium', dim && 'text-ink-2')}>
        {name}
        {badge && <span className="ml-2 inline-flex align-[-1px] text-xs font-normal whitespace-nowrap">{badge}</span>}
      </p>
      {/* Thai has no spaces to break at, so each figure stays whole and the line breaks between them. */}
      <p className={cn(SUB, 'mt-0.5')}>
        {seenText(seen, now)
          .replace('this customer’s SIEM', anySite ? 'any Site’s SIEM' : 'this customer’s SIEM')
          .split(' · ')
          .map((part, i) => (
            <Fragment key={i}>
              {i > 0 && ' · '}
              <span className="whitespace-nowrap">{part}</span>
            </Fragment>
          ))}
      </p>
    </TableCell>
  );
}

function RuleRow({
  rule,
  seen,
  customer,
  now,
  fresh,
  badge,
  extra,
  switchLabel,
  switchTitle,
  onActive,
  onOverride,
  onEdit,
  onDelete,
}: {
  rule: PolicyRule;
  seen?: PolicySeen;
  /* Null for a default policy, which has no one customer. */
  customer: Customer | null;
  now: number;
  fresh: boolean;
  badge?: ReactNode;
  /* Where the rule comes from or reaches, under the note. */
  extra?: ReactNode;
  switchLabel?: string;
  switchTitle?: string;
  onOverride?: (() => void) | null;
  /* Null where the role may not: the switch then only shows the state, the buttons are gone. */
  onActive: ((on: boolean) => void) | null;
  onEdit: (() => void) | null;
  onDelete: (() => void) | null;
}) {
  const { templates } = useStore();
  const Icon = rule.active ? ACTION_ICON[rule.action] : CirclePause;
  const opens = rule.action !== 'ignore';
  const flash = fresh && '[&>td]:animate-[row-flash_2.4s_var(--ease)]';
  return (
    <TableRow data-rule={rule.id} className={cn(ROW, flash)}>
      <PolicyCell name={rule.policy} seen={seen} now={now} dim={!rule.active} badge={badge} anySite={!customer} />

      <TableCell className={cn(CELL, 'max-md:col-start-1')}>
        <div className="flex items-start gap-2">
          <Icon {...ICON_SM} className={cn('mt-[3px] flex-none', rule.active && rule.action !== 'ignore' ? 'text-ink-2' : 'text-ink-3')} aria-hidden="true" />
          <div className="min-w-0">
            {rule.active ? (
              <>
                <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 font-medium">
                  {POLICY_ACTION_LABEL[rule.action]}
                  {rule.action === 'aggregate' && rule.severity && (
                    <>
                      <span className="text-muted-foreground" aria-hidden="true">
                        ·
                      </span>
                      <SevTag severity={rule.severity} className="text-[13px]" />
                      <span className="text-muted-foreground" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-normal whitespace-nowrap">within {customer ? fmtMinutes(aggregateWindow(customer, rule.severity)) : 'each Site’s MTTR'}</span>
                    </>
                  )}
                </p>
                {rule.action !== 'aggregate' && <p className={SUB}>{ROW_HINT[rule.action]}</p>}
                {rule.action !== 'ignore' && <p className={SUB}>{entitiesText(rule)}</p>}
              </>
            ) : (
              <>
                <p className="text-[13px] leading-5 font-medium">Off · waits for triage in Violations</p>
                <p className={SUB}>When on: {actionText(rule.action, rule.severity, customer)}</p>
              </>
            )}
          </div>
        </div>
      </TableCell>

      <TableCell className={cn(CELL, 'max-md:col-start-1')}>
        <span className="mr-1.5 text-xs text-muted-foreground md:hidden">Email</span>
        {opens ? (
          <>
            <span className={cn('text-[13px] leading-5', !rule.active && 'text-ink-2')}>{customer ? (reviewsMail(rule, customer) ? 'Review before sending' : 'Send immediately') : rule.email === 'default' ? 'Each Site’s default' : POLICY_EMAIL_LABEL[rule.email]}</span>
            {rule.email === 'default' && customer && <p className={cn(SUB, 'max-md:inline max-md:pl-1.5')}>Customer default</p>}
            <p className={SUB}>
              Report <span className="text-ink-2">{templateOf(rule.templateId, templates).name}</span>
            </p>
          </>
        ) : (
          <span className="text-[13px] leading-5 text-muted-foreground">Nothing sent</span>
        )}
      </TableCell>

      <TableCell className={cn(CELL, 'max-md:col-start-1')}>
        {rule.note && <p className="line-clamp-2 text-[13px] leading-5 text-ink-2" title={rule.note}>{rule.note}</p>}
        <p className={cn(SUB, 'whitespace-nowrap')} title={`Last set or edited by ${rule.by}`}>
          {rule.by} · <span className="font-mono">{fmtDate(rule.at)}</span>
        </p>
        {extra}
      </TableCell>

      <TableCell className={cn(CELL, 'py-2 max-md:col-start-2 max-md:row-span-4 max-md:row-start-1')}>
        <div className="flex items-center gap-1 max-md:flex-col max-md:items-end">
          <label className="flex h-8 items-center px-1 pointer-coarse:h-11 pointer-coarse:px-2.5" title={switchTitle}>
            <Switch checked={rule.active} disabled={!onActive} onCheckedChange={onActive ?? undefined} aria-label={switchLabel ?? `Active: ${rule.policy}`} />
          </label>
          {onOverride && (
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Set a rule of this Site’s own for ${rule.policy}`} title="Override for this Site" onClick={onOverride}>
              <GitFork />
            </Button>
          )}
          {onEdit && (
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Edit the rule for ${rule.policy}`} title="Edit" onClick={onEdit}>
              <Pencil />
            </Button>
          )}
          {onDelete && (
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-bad pointer-coarse:size-11" aria-label={`Delete the rule for ${rule.policy}`} title="Delete" onClick={onDelete}>
              <Trash2 />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function UnsetRow({ seen, state, now, waiting, onSet }: { seen: PolicySeen; state: DefaultState | null; now: number; waiting: number; onSet: (() => void) | null }) {
  return (
    <TableRow className={ROW}>
      <PolicyCell name={seen.policy} seen={seen} now={now} />
      <TableCell className={cn(CELL, 'max-md:col-start-1')}>
        <div className="flex items-start gap-2">
          <UNSET_ICON {...ICON_SM} className="mt-[3px] flex-none text-ink-3" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[13px] leading-5 font-medium">{NO_RULE_LABEL}</p>
            <p className={SUB}>
              {NO_RULE_HINT}
              {(state === 'site-off' || state === 'one-off') && <> · {state === 'site-off' ? 'a default exists, but defaults are off here' : 'its default is off here'}</>}
              {waiting > 0 && (
                <>
                  {' · '}
                  <a href="#/violations" className="text-brand underline-offset-4 hover:underline" onClick={(e) => showPendingViolations(e, seen.customerId, seen.policy)}>
                    <span className="font-mono">{waiting}</span> {waiting === 1 ? 'group' : 'groups'} waiting
                  </a>
                </>
              )}
            </p>
          </div>
        </div>
      </TableCell>
      <TableCell className={cn(CELL, 'text-[13px] text-muted-foreground max-md:hidden')}>Nothing sent</TableCell>
      <TableCell className={cn(CELL, 'max-md:hidden')} />
      <TableCell className={cn(CELL, 'py-2 max-md:col-start-2 max-md:row-span-2 max-md:row-start-1')}>
        {onSet && (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={onSet}>
            Set rule
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

/* ---------- Delete: says what stops, and offers the switch as the gentler way ---------- */

function DeleteDialog({
  rule,
  customer,
  reach,
  seen,
  onClose,
  onDelete,
  onTurnOff,
}: {
  rule: PolicyRule;
  /* Null for a default policy; reach then lists the Sites it answers for. */
  customer: Customer | null;
  reach?: Customer[];
  seen?: PolicySeen;
  onClose: () => void;
  onDelete: () => void;
  onTurnOff: () => void;
}) {
  const volume = seen ? ` (about ${plural(seen.events, 'event')} per 30 days)` : '';
  const stops = !customer
    ? `The default stops answering at ${sitesText(reach ?? [])}. Unless a Site sets its own rule, new events for this name wait for triage in Violations there. Sites with their own rule do not change.`
    : !rule.active
    ? 'This rule is already off, so the name already waits for triage in Violations. Deleting changes nothing there, but the settings are lost.'
    : rule.action === 'ignore'
      ? `The system stops dropping this name. New events${volume} will show in Violations for triage.`
      : rule.action === 'aggregate'
        ? `The system stops aggregating this name (${actionText(rule.action, rule.severity, customer)}). New events open no incident and wait for triage in Violations.`
        : 'The system stops opening incidents for this name. New events wait for triage in Violations.';
  return (
    <Modal
      title={customer ? `Delete the rule for "${rule.policy}"?` : `Delete the default policy for "${rule.policy}"?`}
      subtitle={customer ? customer.name : 'Default policy · all Sites'}
      icon={<span className="flex size-9 flex-none items-center justify-center rounded-lg bg-bad-wash text-bad"><Trash2 {...ICON} /></span>}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {rule.active && (
            <Button variant="outline" onClick={onTurnOff}>
              Turn off instead
            </Button>
          )}
          <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad" onClick={onDelete}>
            {customer ? 'Delete rule' : 'Delete default'}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px]">{stops}</p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-5 text-ink-2">
        <li>Incidents already opened do not change.</li>
        {rule.note && <li>The note "{rule.note}" is deleted too.</li>}
        {rule.active && <li>To pause it for now, turn it off instead. The settings and note stay, and you can turn it back on any time.</li>}
      </ul>
    </Modal>
  );
}

/* The Site's switch for all default policies, with how many of them answer here. */
function SiteDefaults({ customer, onChange }: { customer: Customer; onChange: ((on: boolean) => void) | null }) {
  const { policies, policyDefaults, policyDefaultUse } = useStore();
  const u = useOf(policyDefaultUse, customer.id);
  const live = policyDefaults.filter((d) => d.active && !ruleFor(policies, customer.id, d.policy) && !u.off.includes(d.id)).length;
  return (
    <label
      className="flex items-center gap-1.5 text-xs leading-5 text-muted-foreground pointer-coarse:min-h-11"
      title={u.on ? `${live} default ${live === 1 ? 'policy answers' : 'policies answer'} here. Own rules always win.` : 'Only this Site’s own rules apply'}
    >
      <Switch size="sm" checked={u.on} disabled={!onChange} onCheckedChange={onChange ?? undefined} aria-label={`Default policies at ${customer.name}`} />
      <span>
        Defaults{' '}
        {u.on ? (
          <>
            on · <span className="font-mono">{live}</span> in effect
          </>
        ) : (
          'off'
        )}
      </span>
    </label>
  );
}
