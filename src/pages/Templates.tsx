import { useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Copy, Lock, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { fmtDate, plural, useMemory } from '../lib';
import { LOG_SOURCES } from '../mock';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { FIELD_GROUPS, matchingRules, PLACEHOLDERS, resolveTemplate, ruleLabel, ruleReach, ruleWeight, TemplatePreview } from '../templates';
import { EmptyState, Field, ICON_SM, MultiMenu, Pill, Segmented, Sheet, Toggle } from '../ui';
import type { Customer, Incident, Template, TemplateKind, TemplateRule } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError, FieldGroup, Field as FieldRoot, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Item, ItemContent, ItemGroup, ItemTitle } from '@/components/ui/item';
import { Textarea } from '@/components/ui/textarea';
import { Toggle as ToggleChip } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const KIND_LABEL: Record<TemplateKind, string> = { report: 'report', email: 'email' };

/* Small grey text: a label in front of a row of chips, or a note under a title. */
const NOTE = 'text-xs leading-[18px] text-muted-foreground';

/* Choices as chips: every option is in view, the chosen one is filled in the inverse of the page. */
const CHIP =
  'pick h-[34px] gap-1.5 rounded-lg border-border bg-card px-3 text-[13px] font-normal text-ink-2 hover:border-line-2 hover:bg-card hover:text-foreground data-[state=on]:border-picked data-[state=on]:bg-picked data-[state=on]:text-foreground data-[state=on]:hover:bg-picked data-[state=on]:hover:text-foreground data-[state=on]:font-medium [&_svg:not([class*=size-])]:size-3';
const CHIP_SMALL = 'h-[30px] px-2.5 text-xs';
/* A customer code as a chip, the size of a small tile. */
const TILE_CHIP =
  'pick h-[22px] w-9 min-w-0 rounded-md border-line-2 bg-card p-0 font-mono text-xs font-medium text-foreground hover:border-ink-3 hover:bg-card hover:text-foreground data-[state=on]:border-picked data-[state=on]:bg-picked data-[state=on]:text-foreground data-[state=on]:hover:bg-picked data-[state=on]:hover:text-foreground';
/* A dashed outline: something that is not there yet, or that cannot be changed. */
const DASHED = 'border-dashed border-line-2 bg-transparent dark:border-line-2 dark:bg-transparent';

/* A case to preview with: one from this customer and log source when there is one. */
function sampleCase(incidents: Incident[], customer: Customer, logSource: string | null) {
  return incidents.find((i) => i.customerId === customer.id && (!logSource || i.logSource === logSource)) ?? incidents.find((i) => i.customerId === customer.id) ?? incidents[0];
}

type Usage = 'all' | 'used' | 'unused';
interface Editing {
  draft: Template;
  initial: Template;
  isNew: boolean;
  base: string | null;
}

/* The big left side is the template itself: how it reads, and where it is edited.
   The right side is the list to find one: search, filters, and everything about each template in full. */
export function TemplatesPage() {
  const { templates, rules, customers, incidents, removeRule, saveRule, removeTemplate, saveTemplate, toast, me, can } = useStore();
  const canEdit = can('templates', 'edit');
  /* Delete, and the rules that decide who gets which template. */
  const canManage = can('templates', 'manage');
  const [kind, setKindState] = useMemory<TemplateKind>('templates:kind', 'report');
  const [customerId, setCustomerId] = useMemory('templates:test-customer', customers[0].id);
  const [sourceState, setSource] = useMemory('templates:test-source', customers[0].logSources[0]);
  const [picked, setPicked] = useState<string | null>(null);
  const [edit, setEdit] = useState<Editing | null>(null);
  /* Something the analyst asked for while there are unsaved changes; it waits for save or discard. */
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [ruleDraft, setRuleDraft] = useState<TemplateRule | null>(null);
  const [query, setQuery] = useState('');
  const [usage, setUsage] = useState<Usage>('all');
  const [who, setWho] = useState<string[]>([]);

  const ofKind = templates.filter((t) => t.kind === kind).sort((a, b) => Number(b.builtIn) - Number(a.builtIn));
  const kindRules = rules.filter((r) => r.kind === kind).sort((a, b) => ruleWeight(b) - ruleWeight(a));
  const fallback = ofKind.find((t) => t.builtIn) as Template;
  const customer = customers.find((c) => c.id === customerId) ?? customers[0];
  const logSource = kind === 'report' ? (customer.logSources.includes(sourceState) ? sourceState : customer.logSources[0]) : null;
  const resolved = resolveTemplate(kind, customer, logSource, templates, rules, customers);
  const shown = ofKind.find((t) => t.id === picked) ?? resolved.template;
  const inc = sampleCase(incidents, customer, logSource);
  const uses = rules.filter((r) => r.templateId === shown.id).length;
  const dirty = !!edit && JSON.stringify(edit.draft) !== JSON.stringify(edit.initial);

  /* Who ends up with each template once every rule has had its say. */
  const reach = new Map<string, Customer[]>();
  for (const c of customers) {
    for (const source of kind === 'report' ? c.logSources : [null]) {
      const id = resolveTemplate(kind, c, source, templates, rules, customers).template.id;
      const list = reach.get(id) ?? [];
      if (!list.includes(c)) list.push(c);
      reach.set(id, list);
    }
  }
  const reachOf = (t: Template) => reach.get(t.id) ?? [];
  const rulesOf = (t: Template) => kindRules.filter((r) => r.templateId === t.id);

  const q = query.trim().toLowerCase();
  const matches = (t: Template) => {
    const got = reachOf(t);
    const text = [t.name, t.note, ...rulesOf(t).map((r) => ruleLabel(r, customers)), ...got.map((c) => `${c.code} ${c.name}`)].join(' ').toLowerCase();
    if (q && !text.includes(q)) return false;
    if (usage === 'used' && !got.length) return false;
    if (usage === 'unused' && got.length) return false;
    if (who.length && !got.some((c) => who.includes(c.id))) return false;
    return true;
  };
  const list = ofKind.filter(matches);
  const filtered = q !== '' || usage !== 'all' || who.length > 0;
  const clearFilters = () => {
    setQuery('');
    setUsage('all');
    setWho([]);
  };

  /* Leaving the editor with unsaved changes asks first, in place, instead of losing the work. */
  const guard = (run: () => void) => {
    if (dirty) setPending({ run });
    else {
      setEdit(null);
      run();
    }
  };
  const setKind = (next: TemplateKind) =>
    guard(() => {
      setKindState(next);
      setPicked(null);
      clearFilters();
    });
  const select = (id: string) => guard(() => setPicked(id));
  const startEdit = (t: Template) => guard(() => setEdit({ draft: t, initial: t, isNew: false, base: null }));
  const startNew = (from: Template, name: string) =>
    guard(() => {
      const draft: Template = { ...from, id: `${kind === 'report' ? 'rpt' : 'mail'}-${Date.now()}`, name, builtIn: false, note: '' };
      setEdit({ draft, initial: draft, isNew: true, base: from.id });
    });
  const save = (after?: () => void) => {
    if (!edit) return;
    const saved = { ...edit.draft, name: edit.draft.name.trim(), updatedAt: Date.now(), updatedBy: me.name };
    const before = edit.initial;
    const isNew = edit.isNew;
    saveTemplate(saved);
    toast(isNew ? `Created ${saved.name}` : `Saved ${saved.name}`, () => (isNew ? removeTemplate(saved.id) : saveTemplate(before)));
    setEdit(null);
    setPending(null);
    setPicked(saved.id);
    after?.();
  };
  const pickCustomer = (id: string) => {
    setCustomerId(id);
    if (!edit) setPicked(null);
  };
  const blankRule = (patch: Partial<TemplateRule>): TemplateRule => ({
    id: `rule-${Date.now()}`,
    kind,
    customerId: null,
    partner: null,
    logSource: null,
    templateId: ofKind.find((t) => !t.builtIn)?.id ?? fallback.id,
    ...patch,
  });
  const deleteRule = (rule: TemplateRule) => {
    removeRule(rule.id);
    toast(`Deleted rule ${ruleLabel(rule, customers)}`, () => saveRule(rule));
  };
  const deleteTemplate = (t: Template) => {
    removeTemplate(t.id);
    setPicked(null);
    toast(`Deleted ${t.name}`, () => saveTemplate(t));
  };

  const draft = edit?.draft;
  const nameClash = !!draft && templates.some((t) => t.kind === draft.kind && t.id !== draft.id && t.name.trim() === draft.name.trim());
  const nameError = !draft ? null : !draft.name.trim() ? 'Enter a name.' : nameClash ? 'A template with this name already exists.' : null;
  const fieldError = draft?.kind === 'report' && !draft.fields?.length ? 'Pick at least 1 field.' : null;
  const canSave = !!edit && (edit.isNew || dirty) && !nameError && !fieldError;
  const previewed = draft ?? shown;
  const report = kind === 'report' ? previewed : resolveTemplate('report', customer, inc.logSource, templates, rules, customers).template;

  const samplePicker = (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={1}
      rovingFocus={false}
      aria-label="Sample customer"
      className="flex-wrap"
      value={customer.id}
      onValueChange={(id) => id && pickCustomer(id)}
    >
      {customers.map((c) => (
        <ToggleGroupItem key={c.id} value={c.id} aria-label={c.name} title={c.name} className={TILE_CHIP}>
          {c.code}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  const badges = edit ? (
    dirty && <Pill tone="amber">Unsaved</Pill>
  ) : (
    <>
      {shown.builtIn && <Pill tone="gray">Default</Pill>}
      {shown.id === resolved.template.id ? <Pill tone="green">{customer.code} gets this one</Pill> : <Pill tone="gray">Preview with {customer.code} data</Pill>}
    </>
  );
  const note = !edit && shown.note;

  return (
    <>
      <PageBar title="Templates">
        <Segmented
          label="Template type"
          value={kind}
          onChange={setKind}
          options={[
            { id: 'report', label: 'Report' },
            { id: 'email', label: 'Email' },
          ]}
        />
      </PageBar>
      <div className="page">
        <div className="tpl">
          <div className="tpl-grid">
            {/* ---------- Left: the template, read or edited ---------- */}
            <Card
              variant="pane"
              role="region"
              aria-label={edit ? 'Edit template' : 'Template preview'}
              className={cn('tw @container/tw gap-3.5 pt-4 pb-0', edit && 'shadow-[inset_0_2px_0_var(--accent)]')}
            >
              {/* In a narrow pane the tools move under the title, so a long name keeps its line. */}
              <CardHeader className="tw-head items-start gap-x-3 gap-y-1.5 @max-md/tw:has-data-[slot=card-action]:grid-cols-1">
                <CardTitle className="text-xl leading-7 [overflow-wrap:anywhere]">{edit ? (edit.isNew ? `New ${KIND_LABEL[kind]} template` : `Edit ${edit.initial.name}`) : shown.name}</CardTitle>
                {(badges || note) && (
                  <CardDescription className="flex flex-col items-start gap-1.5">
                    {badges && <span className="inline-flex flex-wrap gap-1.5">{badges}</span>}
                    {note && <span className={NOTE}>{note}</span>}
                  </CardDescription>
                )}
                <CardAction className="gap-1.5 self-start @max-md/tw:col-start-1 @max-md/tw:row-span-1 @max-md/tw:row-start-auto @max-md/tw:justify-self-start">
                  {edit ? (
                    <>
                      <Button disabled={!canSave} onClick={() => save()}>
                        <Check {...ICON_SM} />
                        {edit.isNew ? 'Create template' : 'Save'}
                      </Button>
                      <Button variant="outline" onClick={() => guard(() => undefined)}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    canEdit && (
                    <>
                      <Button onClick={() => startEdit(shown)}>
                        <Pencil {...ICON_SM} />
                        Edit
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Duplicate ${shown.name}`} title="Duplicate" onClick={() => startNew(shown, `${shown.name} copy`)}>
                        <Copy {...ICON_SM} />
                      </Button>
                      {canManage && !shown.builtIn && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          aria-label={uses ? `Can't delete ${shown.name}. Used by ${plural(uses, 'rule')}.` : `Delete ${shown.name}`}
                          title={uses ? `Used by ${plural(uses, 'rule')}` : 'Delete'}
                          disabled={uses > 0}
                          onClick={() => deleteTemplate(shown)}
                        >
                          <Trash2 {...ICON_SM} />
                        </Button>
                      )}
                    </>
                    )
                  )}
                </CardAction>
              </CardHeader>

              {pending && (
                <Alert variant="warning" className="tw-pending mx-4 flex w-auto flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                  <AlertTriangle />
                  <AlertTitle className="flex-1">You have unsaved changes</AlertTitle>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" disabled={!canSave} onClick={() => save(pending.run)}>
                      Save and continue
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-bad text-bad hover:text-bad dark:border-bad"
                      onClick={() => {
                        const run = pending.run;
                        setPending(null);
                        setEdit(null);
                        run();
                      }}
                    >
                      Discard changes
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
                      Keep editing
                    </Button>
                  </div>
                </Alert>
              )}

              {edit ? (
                <div className="tw-body tw-edit">
                  <TemplateForm
                    key={edit.draft.id}
                    editing={edit}
                    nameError={nameError}
                    fieldError={fieldError}
                    onChange={(patch) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...patch } } : e))}
                    onBase={(base, patch) => setEdit((e) => (e ? { ...e, base, draft: { ...e.draft, ...patch } } : e))}
                  />
                  <div className="tw-edit-preview" aria-live="polite">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className={NOTE}>Preview with</span>
                      {samplePicker}
                    </div>
                    <div className="paper">
                      <TemplatePreview mail={kind === 'email' ? previewed : null} report={report} inc={inc} customer={customer} />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="tw-context flex flex-col gap-2.5 border-b px-4 pb-3.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className={NOTE}>View with data from</span>
                      {samplePicker}
                      {kind === 'report' && (
                        <ChipRadio
                          label={`${customer.code} log source`}
                          small
                          value={logSource ?? ''}
                          onChange={(source) => {
                            setSource(source);
                            setPicked(null);
                          }}
                          options={customer.logSources.map((source) => ({ id: source, label: source }))}
                        />
                      )}
                    </div>
                    <Track
                      kind={kind}
                      customer={customer}
                      logSource={logSource}
                      onEditRule={canManage ? setRuleDraft : null}
                      onAddRule={canManage ? (patch) => setRuleDraft(blankRule(patch)) : null}
                      onPick={select}
                    />
                  </div>
                  <div className="tw-body">
                    <div className="paper">
                      <TemplatePreview mail={kind === 'email' ? shown : null} report={report} inc={inc} customer={customer} />
                    </div>
                    <p className={NOTE}>
                      Data from incident <span className="font-mono">{inc.id}</span> for {customer.name}
                    </p>
                  </div>
                </>
              )}
            </Card>

            {/* ---------- Right: find a template ---------- */}
            <Card variant="pane" role="region" aria-label={`List of ${KIND_LABEL[kind]} templates`} className="tl gap-0 border-l py-0 max-[900px]:border-b max-[900px]:border-l-0">
              <div className="tl-tools flex flex-col gap-2 border-b px-4 pt-4 pb-3">
                <InputGroup className="pointer-coarse:min-h-11">
                  <InputGroupAddon>
                    <Search />
                  </InputGroupAddon>
                  <InputGroupInput value={query} placeholder="Search name, customer, log source" aria-label="Search templates" onChange={(e) => setQuery(e.target.value)} />
                  {query && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setQuery('')}>
                        <X />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>
                <div className="flex flex-wrap items-center gap-1.5">
                  <ChipRadio
                    label="Usage"
                    small
                    className="flex-auto"
                    value={usage}
                    onChange={setUsage}
                    options={[
                      { id: 'all', label: `All ${ofKind.length}` },
                      { id: 'used', label: `In use ${ofKind.filter((t) => reachOf(t).length).length}` },
                      { id: 'unused', label: `Unused ${ofKind.filter((t) => !reachOf(t).length).length}` },
                    ]}
                  />
                  <MultiMenu label="Customer" align="right" selected={who} onChange={setWho} options={customers.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))} />
                </div>
                <div className="flex items-center gap-2">
                  <span className={NOTE}>{filtered ? `Showing ${list.length} of ${ofKind.length}` : plural(ofKind.length, 'template')}</span>
                  {filtered && (
                    <Button variant="link" size="inline" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )}
                  {canEdit && (
                    <Button variant="outline" size="sm" className="ml-auto" onClick={() => startNew(fallback, '')}>
                      <Plus {...ICON_SM} className="text-muted-foreground" />
                      Create template
                    </Button>
                  )}
                </div>
              </div>

              {/* With nothing to list the list stops growing, so the empty note sits under the filters. */}
              <ItemGroup className={cn('tl-list gap-2 p-4', list.length === 0 && 'flex-none pb-0')}>
                {edit?.isNew && (
                  <Item role="listitem" variant="outline" className="picked flex-col items-start gap-2 rounded-lg border-picked bg-picked p-3">
                    <ItemTitle className="flex-wrap gap-2 [overflow-wrap:anywhere]">
                      {edit.draft.name.trim() || 'New template'}
                      <Pill tone="amber">Draft</Pill>
                    </ItemTitle>
                  </Item>
                )}
                {list.map((t) => {
                  const active = !edit?.isNew && (edit ? edit.initial.id === t.id : shown.id === t.id);
                  const got = reachOf(t);
                  return (
                    <Item
                      key={t.id}
                      role="listitem"
                      variant="outline"
                      className={cn('flex-col flex-nowrap items-stretch gap-2 rounded-lg bg-card p-3 hover:bg-surface-2', active && 'picked border-picked bg-picked hover:bg-picked')}
                    >
                      <button
                        className="group/select flex w-full flex-col items-start gap-0.5 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        aria-pressed={active}
                        onClick={() => select(t.id)}
                      >
                        <span className="inline-flex flex-wrap items-center gap-2 font-medium [overflow-wrap:anywhere] group-hover/select:text-brand">
                          {t.name}
                          {t.builtIn && <Pill tone="gray">Default</Pill>}
                        </span>
                        {t.note && <span className="text-[13px] leading-5 text-ink-2">{t.note}</span>}
                      </button>
                      <dl className="flex flex-col gap-1.5">
                        <div className="grid grid-cols-[76px_minmax(0,1fr)] items-start gap-2">
                          <dt className={cn(NOTE, 'pt-1')}>Used when</dt>
                          <dd className="inline-flex flex-wrap items-center gap-1">
                            {t.builtIn && (
                              <Badge variant="outline" className={cn(DASHED, 'h-7 rounded-md px-2 text-[13px] font-normal text-ink-2')}>
                                Everything else
                              </Badge>
                            )}
                            {rulesOf(t).map((rule) => (
                              <RuleChip key={rule.id} rule={rule} customers={customers} onEdit={canManage ? () => setRuleDraft(rule) : null} onRemove={() => deleteRule(rule)} />
                            ))}
                            {canManage && (
                            <Button
                              variant="outline"
                              size="icon-xs"
                              className={cn(DASHED, 'size-7 text-muted-foreground hover:border-brand hover:bg-transparent hover:text-brand dark:hover:bg-transparent')}
                              aria-label={`Add rule for ${t.name}`}
                              title="Add rule"
                              onClick={() => setRuleDraft(blankRule({ templateId: t.id }))}
                            >
                              <Plus size={14} strokeWidth={1.75} className="size-3.5" />
                            </Button>
                            )}
                          </dd>
                        </div>
                        <div className="grid grid-cols-[76px_minmax(0,1fr)] items-start gap-2">
                          <dt className={cn(NOTE, 'pt-1')}>Goes to</dt>
                          <dd className="inline-flex min-h-7 flex-wrap items-center gap-1">
                            {got.length ? (
                              <span className="text-[13px] leading-5">{got.map((c) => c.name).join(', ')}</span>
                            ) : (
                              <span className="text-muted-foreground">No one yet</span>
                            )}
                          </dd>
                        </div>
                      </dl>
                      <span className={NOTE}>
                        Last edited {fmtDate(t.updatedAt)} · {t.updatedBy}
                      </span>
                    </Item>
                  );
                })}
              </ItemGroup>
              {list.length === 0 && (
                <EmptyState title="No templates found" className="px-4 py-6">
                  <Button variant="link" size="inline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </EmptyState>
              )}
            </Card>
          </div>
        </div>

        {ruleDraft && canManage && <RuleSheet key={ruleDraft.id} initial={ruleDraft} isNew={!rules.some((r) => r.id === ruleDraft.id)} onClose={() => setRuleDraft(null)} />}
      </div>
    </>
  );
}

/* ---------- Small pickers: chips instead of dropdowns, so every choice is in view ---------- */

/* One choice out of a few: a shadcn ToggleGroup that cannot be emptied. Each chip stays its own
   Tab stop, as before. An empty id is a real choice here ("all"), and Radix reads "" as nothing
   chosen, so values travel with a prefix. */
function ChipRadio<T extends string>({
  label,
  options,
  value,
  onChange,
  small,
  className,
}: {
  label: string;
  options: { id: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (id: T) => void;
  small?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={1.5}
      rovingFocus={false}
      aria-label={label}
      className={cn('flex-wrap', className)}
      value={`v:${value}`}
      onValueChange={(v) => v && onChange(v.slice(2) as T)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.id} value={`v:${o.id}`} disabled={o.disabled} className={cn(CHIP, small && CHIP_SMALL)}>
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const ALL = '__all__';

/* Customers as chips, grouped by Partner because Partner is one of the things a rule can name.
   Past a handful, a search box narrows the list and the chips scroll in place. */
function CustomerPicker({ customers, value, onChange, all }: { customers: Customer[]; value: string | null; onChange: (id: string | null) => void; all?: string }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = customers.filter((c) => !q || `${c.code} ${c.name}`.toLowerCase().includes(q));
  const partners = [...new Set(shown.map((c) => c.partner))];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {customers.length > 8 && (
        <InputGroup className="pointer-coarse:min-h-11">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput value={query} placeholder="Search customers" aria-label="Search customers" onChange={(e) => setQuery(e.target.value)} />
        </InputGroup>
      )}
      {/* On a phone the chips take more rows before they scroll. */}
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={1.5}
        rovingFocus={false}
        aria-label="Customer"
        className="max-h-[124px] w-full flex-wrap gap-x-[18px] gap-y-1.5 overflow-auto max-md:max-h-[208px]"
        value={value ?? ALL}
        onValueChange={(v) => v && onChange(v === ALL ? null : v)}
      >
        {all && (
          <ToggleGroupItem value={ALL} className={CHIP}>
            {all}
          </ToggleGroupItem>
        )}
        {partners.map((partner) => (
          <span className="flex flex-wrap items-center gap-1.5" key={partner}>
            <span className={NOTE}>Partner {partner}</span>
            {shown
              .filter((c) => c.partner === partner)
              .map((c) => (
                <ToggleGroupItem key={c.id} value={c.id} className={CHIP}>
                  {c.name}
                </ToggleGroupItem>
              ))}
          </span>
        ))}
        {shown.length === 0 && <span className="text-muted-foreground">No customers found</span>}
      </ToggleGroup>
    </div>
  );
}

/* One rule as a chip on its template: click to change it, the x removes it. */
/* Without the right to change rules it is the same chip as plain text. */
function RuleChip({ rule, customers, onEdit, onRemove }: { rule: TemplateRule; customers: Customer[]; onEdit: (() => void) | null; onRemove: () => void }) {
  const customer = customers.find((c) => c.id === rule.customerId);
  const label = ruleLabel(rule, customers);
  const parts: ReactNode[] = [];
  if (customer) parts.push(<span key="c">{customer.name}</span>);
  if (rule.partner) parts.push(<span key="p">Partner {rule.partner}</span>);
  if (rule.logSource) parts.push(<span key="s">{rule.logSource}</span>);
  const text = parts.flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <span key={`plus-${i}`} className="text-muted-foreground">
            +
          </span>,
          part,
        ],
  );
  if (!onEdit)
    return (
      <span className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-surface-2 px-2 text-[13px]" title={label}>
        {text}
      </span>
    );
  return (
    /* On touch the chip grows with its two 44px buttons, so the whole target can be tapped. */
    <span className="inline-flex h-7 items-center overflow-hidden rounded-md border bg-surface-2 pointer-coarse:h-11">
      <Button
        variant="ghost"
        size="xs"
        className="h-full gap-1.5 rounded-none pr-1 pl-2 text-[13px] font-normal hover:bg-transparent hover:text-brand dark:hover:bg-transparent"
        aria-label={`Edit rule ${label}`}
        title="Edit rule"
        onClick={onEdit}
      >
        {text}
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        className="h-full w-6 rounded-none text-muted-foreground hover:bg-bad-wash hover:text-bad dark:hover:bg-bad-wash"
        aria-label={`Delete rule ${label}`}
        title="Delete rule"
        onClick={onRemove}
      >
        <X size={12} strokeWidth={2} />
      </Button>
    </span>
  );
}

/* ---------- Track: the order rules are tried in, drawn instead of explained ----------
   Left wins over right. The filled step is the one in use; a struck name was beaten by a step
   to its left; a dashed step has no rule yet and adds one when pressed. */

type Level = 'customer' | 'partner' | 'source';
type StepState = 'win' | 'skip' | 'none' | 'idle';

/* Each step after the first gets a small chevron in the gap before it, pointing right. */
const STEP_LI =
  "relative min-w-0 flex-[1_1_140px] not-first:before:absolute not-first:before:top-1/2 not-first:before:-left-[15px] not-first:before:size-[7px] not-first:before:-translate-y-1/2 not-first:before:rotate-45 not-first:before:border-t-[1.5px] not-first:before:border-r-[1.5px] not-first:before:border-ink-3 not-first:before:content-['']";

function TrackStep({ state, level, tpl, label, onClick }: { state: StepState; level: ReactNode; tpl: ReactNode; label: string; onClick: (() => void) | null }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <li className={STEP_LI}>
      <Item
        asChild
        variant="outline"
        size="sm"
        className={cn(
          'relative min-h-14 w-full flex-col flex-nowrap items-start gap-0.5 rounded-lg bg-card py-2 pr-7 pl-2.5 text-left',
          onClick && 'hover:border-line-2',
          state === 'win' && 'picked border-picked bg-picked hover:border-picked',
          state === 'none' && 'border-dashed bg-transparent',
          state === 'none' && onClick && 'hover:border-brand',
        )}
      >
        <Tag aria-label={onClick ? label : undefined} title={onClick ? undefined : label} onClick={onClick ?? undefined}>
          <span className={cn('inline-flex max-w-full items-center gap-1.5 text-xs leading-[22px] whitespace-nowrap text-muted-foreground')}>{level}</span>
          <span
            className={cn(
              'inline-flex max-w-full items-center gap-1 truncate text-[13px] leading-5 font-medium',
              state !== 'win' && 'font-normal text-muted-foreground',
              state === 'skip' && 'line-through',
              state === 'none' && onClick && 'group-hover/item:text-brand',
            )}
          >
            {tpl}
          </span>
          {state === 'win' && <Check {...ICON_SM} className="absolute top-[9px] right-[9px] text-foreground" />}
        </Tag>
      </Item>
    </li>
  );
}

function Track({
  kind,
  customer,
  logSource,
  onEditRule,
  onAddRule,
  onPick,
}: {
  kind: TemplateKind;
  customer: Customer;
  logSource: string | null;
  /* Null without the right to change rules: a step then only shows its template. */
  onEditRule: ((rule: TemplateRule) => void) | null;
  onAddRule: ((patch: Partial<TemplateRule>) => void) | null;
  onPick: (templateId: string) => void;
}) {
  const { templates, rules } = useStore();
  const matches = matchingRules(kind, customer, logSource, rules);
  const winner = matches[0] ?? null;
  const fallback = templates.find((t) => t.kind === kind && t.builtIn) as Template;
  const nameOf = (id: string) => templates.find((t) => t.id === id)?.name ?? id;
  const levelOf = (r: TemplateRule): Level => (r.customerId ? 'customer' : r.partner ? 'partner' : 'source');
  const steps: { level: Level; label: ReactNode; text: string; patch: Partial<TemplateRule> }[] = [
    {
      level: 'customer',
      label: `Customer ${customer.name}`,
      text: `Customer ${customer.name}`,
      patch: { customerId: customer.id },
    },
    { level: 'partner', label: `Partner ${customer.partner}`, text: `Partner ${customer.partner}`, patch: { partner: customer.partner } },
  ];
  if (kind === 'report' && logSource) steps.push({ level: 'source', label: logSource, text: `Log source ${logSource}`, patch: { logSource } });

  return (
    <ol className="flex flex-wrap gap-x-[22px] gap-y-1.5" aria-label="Template precedence, left wins over right">
      {steps.map((step) => {
        const rule = matches.find((r) => levelOf(r) === step.level) ?? null;
        const state = !rule ? 'none' : rule === winner ? 'win' : 'skip';
        const says = state === 'win' ? 'in use' : state === 'skip' ? 'skipped' : onAddRule ? 'no rule yet, select to add one' : 'no rule yet';
        return (
          <TrackStep
            key={step.level}
            state={state}
            level={step.label}
            label={`${step.text} ${rule ? nameOf(rule.templateId) : ''} ${says}`}
            onClick={rule ? () => (onEditRule ? onEditRule(rule) : onPick(rule.templateId)) : onAddRule && (() => onAddRule(step.patch))}
            tpl={
              rule ? (
                nameOf(rule.templateId)
              ) : !onAddRule ? (
                'No rule'
              ) : (
                <>
                  <Plus size={12} strokeWidth={2} />
                  Add rule
                </>
              )
            }
          />
        );
      })}
      <TrackStep
        state={winner ? 'idle' : 'win'}
        level="Default"
        tpl={fallback.name}
        label={`Default ${fallback.name} ${winner ? 'not used' : 'in use'}`}
        onClick={() => onPick(fallback.id)}
      />
    </ol>
  );
}

/* ---------- Template form: edited in place, beside the result ---------- */

type TextKey = 'subject' | 'opening' | 'closing';

/* A row of field chips with its name in front. */
function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {children}
    </div>
  );
}
const ROW_LABEL = cn(NOTE, 'w-[92px] flex-none');
const FIELD_CHIP = cn(CHIP, 'h-[30px] gap-1 rounded-full px-2.5 data-[state=on]:[&_svg]:text-brand');

function TemplateForm({
  editing,
  nameError,
  fieldError,
  onChange,
  onBase,
}: {
  editing: Editing;
  nameError: string | null;
  fieldError: string | null;
  onChange: (patch: Partial<Template>) => void;
  onBase: (base: string, patch: Partial<Template>) => void;
}) {
  const { templates } = useStore();
  const { draft, isNew, base } = editing;
  const [named, setNamed] = useState(!isNew);
  const [target, setTarget] = useState<TextKey>('subject');
  const inputs = useRef<Partial<Record<TextKey, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const bases = templates.filter((t) => t.kind === draft.kind);

  /* Starting from another template copies what it says, never its name. */
  const startFrom = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (t) onBase(id, { heading: t.heading, fields: t.fields, subject: t.subject, opening: t.opening, includeReport: t.includeReport, closing: t.closing });
  };
  const toggleField = (key: string) => {
    const has = draft.fields?.includes(key);
    const order = FIELD_GROUPS.flatMap((g) => g.items.map((i) => i.key));
    onChange({ fields: order.filter((k) => (k === key ? !has : draft.fields?.includes(k))) });
  };
  /* Case data goes in where the cursor is, in the box that was last typed in. */
  const insert = (key: string) => {
    const el = inputs.current[target];
    const value = draft[target] ?? '';
    const at = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? at;
    const token = `{{${key}}}`;
    onChange({ [target]: value.slice(0, at) + token + value.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  /* Case data to drop into the text: the row sits under whichever box is being typed in. */
  const tokens = (key: TextKey) =>
    target === key && (
      <div className="-mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Insert incident data at the cursor">
        {PLACEHOLDERS.map((p) => (
          <Button
            key={p.key}
            type="button"
            variant="outline"
            size="xs"
            className={cn(DASHED, 'h-[26px] rounded-full pr-2.5 pl-2 font-normal text-ink-2 hover:border-brand hover:bg-transparent hover:text-brand has-[>svg]:pr-2.5 has-[>svg]:pl-2 dark:hover:bg-transparent')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insert(p.key)}
          >
            <Plus size={12} strokeWidth={2} />
            {p.label}
          </Button>
        ))}
      </div>
    );

  return (
    <FieldGroup className="form">
      {isNew && bases.length > 1 && (
        <Field label="Start from">
          <ChipRadio label="Start from template" value={base ?? ''} onChange={startFrom} options={bases.map((t) => ({ id: t.id, label: t.name }))} />
        </Field>
      )}
      <div className="form-2">
        <Field label="Name" hint={named && nameError ? <span className="text-bad">{nameError}</span> : undefined}>
          <Input
            value={draft.name}
            autoFocus={isNew}
            aria-invalid={named && !!nameError}
            onChange={(e) => {
              onChange({ name: e.target.value });
              setNamed(true);
            }}
            onBlur={() => setNamed(true)}
          />
        </Field>
        <Field label="Purpose">
          <Input value={draft.note} placeholder="Optional" onChange={(e) => onChange({ note: e.target.value })} />
        </Field>
      </div>

      {draft.kind === 'report' ? (
        <>
          <Field label="Report heading">
            <Input value={draft.heading ?? ''} onChange={(e) => onChange({ heading: e.target.value })} />
          </Field>
          <Field label={`Table fields · ${draft.fields?.length ?? 0}`} hint={fieldError ? <span className="text-bad">{fieldError}</span> : undefined}>
            <div className="flex flex-col gap-2">
              <ChipRow label="In every report">
                <span className={ROW_LABEL}>Every report</span>
                {['Incident', 'Detect'].map((name) => (
                  <Badge key={name} variant="outline" title="In every report" className={cn(DASHED, 'h-[30px] gap-1 rounded-full px-2.5 text-[13px] font-normal text-muted-foreground')}>
                    <Lock size={12} strokeWidth={2} />
                    {name}
                  </Badge>
                ))}
              </ChipRow>
              {FIELD_GROUPS.map((g) => (
                <ChipRow label={g.title} key={g.title}>
                  <span className={ROW_LABEL}>{g.title}</span>
                  {g.items.map((f) => {
                    const on = draft.fields?.includes(f.key) ?? false;
                    return (
                      <ToggleChip key={f.key} variant="outline" size="sm" pressed={on} onPressedChange={() => toggleField(f.key)} className={FIELD_CHIP}>
                        {on && <Check size={12} strokeWidth={2.5} />}
                        {f.label}
                      </ToggleChip>
                    );
                  })}
                </ChipRow>
              ))}
            </div>
          </Field>
        </>
      ) : (
        <>
          <Field label="Subject">
            <Input
              ref={(el) => {
                inputs.current.subject = el;
              }}
              value={draft.subject ?? ''}
              onFocus={() => setTarget('subject')}
              onChange={(e) => onChange({ subject: e.target.value })}
            />
          </Field>
          {tokens('subject')}
          <Field label="Opening text">
            <Textarea
              rows={3}
              ref={(el) => {
                inputs.current.opening = el;
              }}
              value={draft.opening ?? ''}
              onFocus={() => setTarget('opening')}
              onChange={(e) => onChange({ opening: e.target.value })}
            />
          </Field>
          {tokens('opening')}
          <FieldRoot orientation="horizontal" className="justify-between">
            <FieldTitle className="text-[13px] leading-5 text-ink-2">Report table</FieldTitle>
            <Toggle checked={draft.includeReport ?? false} label="Include the report template table in the email" onChange={(includeReport) => onChange({ includeReport })} />
          </FieldRoot>
          <Field label="Closing text">
            <Textarea
              rows={2}
              ref={(el) => {
                inputs.current.closing = el;
              }}
              value={draft.closing ?? ''}
              onFocus={() => setTarget('closing')}
              onChange={(e) => onChange({ closing: e.target.value })}
            />
          </Field>
          {tokens('closing')}
        </>
      )}
    </FieldGroup>
  );
}

/* ---------- Rule editor: who, then which template, then who it reaches ---------- */

function RuleSheet({ initial, isNew, onClose }: { initial: TemplateRule; isNew: boolean; onClose: () => void }) {
  const { templates, rules, customers, saveRule, removeRule, toast } = useStore();
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<TemplateRule>) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const partners = [...new Set(customers.map((c) => c.partner))];
  const chosen = customers.find((c) => c.id === draft.customerId);
  const sources = chosen ? chosen.logSources : LOG_SOURCES;
  const options = templates.filter((t) => t.kind === draft.kind).sort((a, b) => Number(a.builtIn) - Number(b.builtIn));
  const empty = !draft.customerId && !draft.partner && !draft.logSource;
  const twin = rules.find((r) => r.id !== draft.id && r.kind === draft.kind && r.customerId === draft.customerId && r.partner === draft.partner && r.logSource === draft.logSource);
  const error = twin ? 'A rule with these conditions already exists.' : null;
  const reach = empty || error ? [] : ruleReach(draft, customers, templates, [...rules.filter((r) => r.id !== draft.id), draft]);
  /* One line per customer, with the log sources the rule decides for them. */
  const reached = customers
    .map((c) => ({ customer: c, sources: reach.filter((h) => h.customer.id === c.id).map((h) => h.logSource) }))
    .filter((r) => r.sources.length > 0);

  const save = () => {
    saveRule(draft);
    toast(isNew ? `Added rule ${ruleLabel(draft, customers)}` : `Saved rule ${ruleLabel(draft, customers)}`, () => (isNew ? removeRule(draft.id) : saveRule(initial)));
    onClose();
  };

  return (
    <Sheet
      title={isNew ? `Add ${KIND_LABEL[draft.kind]} rule` : `Edit ${KIND_LABEL[draft.kind]} rule`}
      width={600}
      dirty={dirty}
      onClose={onClose}
      footer={
        <>
          <Button size="lg" disabled={(!isNew && !dirty) || empty || !!error} onClick={save}>
            {isNew ? 'Add rule' : 'Save'}
          </Button>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <FieldGroup>
        <Field label="Customer">
          <CustomerPicker
            customers={customers}
            value={draft.customerId}
            all="All customers"
            onChange={(customerId) => {
              const next = customers.find((c) => c.id === customerId);
              set({ customerId, partner: customerId ? null : draft.partner, logSource: next && draft.logSource && !next.logSources.includes(draft.logSource) ? null : draft.logSource });
            }}
          />
        </Field>
        <Field label="Partner">
          <ChipRadio
            label="Partner"
            value={chosen ? chosen.partner : (draft.partner ?? '')}
            onChange={(partner) => set({ partner: partner || null })}
            options={[{ id: '', label: 'All partners', disabled: !!chosen }, ...partners.map((p) => ({ id: p, label: p, disabled: !!chosen }))]}
          />
        </Field>
        {draft.kind === 'report' && (
          <Field label="Log source">
            <ChipRadio label="Log source" value={draft.logSource ?? ''} onChange={(logSource) => set({ logSource: logSource || null })} options={[{ id: '', label: 'All log sources' }, ...sources.map((s) => ({ id: s, label: s }))]} />
          </Field>
        )}
        <Field label="Use template">
          <ChipRadio label="Use template" value={draft.templateId} onChange={(templateId) => set({ templateId })} options={options.map((t) => ({ id: t.id, label: t.name }))} />
        </Field>

        {error ? (
          <FieldError className="text-[13px] leading-5">{error}</FieldError>
        ) : (
          <div className="flex flex-col gap-2 rounded-lg bg-surface-2 p-3" aria-live="polite">
            <span className={NOTE}>Applies to</span>
            {empty ? (
              <span className="text-[13px] leading-5 text-ink-2">Pick at least one customer, partner or log source.</span>
            ) : reached.length ? (
              <ItemGroup className="gap-1.5">
                {reached.map(({ customer, sources: list }) => (
                  <Item key={customer.id} role="listitem" size="sm" className="flex-nowrap gap-2 p-0">
                    <ItemContent className="min-w-0 flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] leading-5">
                      <span>{customer.name}</span>
                      <span className={NOTE}>{list.filter(Boolean).join(', ')}</span>
                    </ItemContent>
                  </Item>
                ))}
              </ItemGroup>
            ) : (
              <span className="text-[13px] leading-5 text-ink-2">No customers get this rule yet.</span>
            )}
          </div>
        )}
      </FieldGroup>
    </Sheet>
  );
}
