import { useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { fmtDate, plural, useMemory } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { FIELD_LABEL, frameOf, letterheadFor, movePlacements, placedKeys, PLACEHOLDERS, TemplatePreview } from '../templates';
import { ChipRadio, DASHED, LetterheadsView, LookForm, NOTE, PreviewDialog, sampleCase, TILE_CHIP } from './templates/parts';
import { FramesView, frameSummary, PlacementEditor } from './templates/frames';
import { EmptyState, Field, ICON_SM, Pill, Segmented, Tabs, Toggle } from '../ui';
import type { Template, TemplateKind } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldGroup, Field as FieldRoot, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Item, ItemGroup, ItemTitle } from '@/components/ui/item';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const KIND_LABEL: Record<TemplateKind, string> = { report: 'report', email: 'email' };

type View = TemplateKind | 'frames' | 'letterheads';
interface Editing {
  draft: Template;
  initial: Template;
  isNew: boolean;
  base: string | null;
}

/* The page makes templates and nothing else: which customer gets which template is chosen in Auto Incident.
   The big left side is the template itself, read or edited beside its preview; the right side is the list. */
export function TemplatesPage() {
  const { templates, customers, incidents, letterheads, frames, removeTemplate, saveTemplate, toast, me, can } = useStore();
  const canEdit = can('templates', 'edit');
  const canManage = can('templates', 'manage');
  /* Report and Email list templates; Frames are the layouts report templates are built on; Letterheads set each customer's header and footer. */
  const [view, setViewState] = useMemory<View>('templates:kind', 'report');
  const kind: TemplateKind = view === 'email' ? 'email' : 'report';
  const [previewing, setPreviewing] = useState(false);
  const [customerId, setCustomerId] = useMemory('templates:test-customer', customers[0].id);
  const [picked, setPicked] = useState<string | null>(null);
  const [edit, setEdit] = useState<Editing | null>(null);
  /* Something the analyst asked for while there are unsaved changes; it waits for save or discard. */
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [query, setQuery] = useState('');

  const ofKind = templates.filter((t) => t.kind === kind).sort((a, b) => Number(b.builtIn) - Number(a.builtIn));
  const fallback = ofKind.find((t) => t.builtIn) as Template;
  const customer = customers.find((c) => c.id === customerId) ?? customers[0];
  const shown = ofKind.find((t) => t.id === picked) ?? fallback;
  const inc = sampleCase(incidents, customer, null);
  const dirty = !!edit && JSON.stringify(edit.draft) !== JSON.stringify(edit.initial);
  const letterhead = letterheadFor(customer, letterheads);

  const q = query.trim().toLowerCase();
  const matches = (t: Template) => !q || [t.name, t.note, t.kind === 'report' ? frameOf(t, frames).name : ''].join(' ').toLowerCase().includes(q);
  const list = ofKind.filter(matches);

  /* Leaving the editor with unsaved changes asks first, in place, instead of losing the work. */
  const guard = (run: () => void) => {
    if (dirty) setPending({ run });
    else {
      setEdit(null);
      run();
    }
  };
  const setView = (next: View) =>
    guard(() => {
      setViewState(next);
      setPicked(null);
      setQuery('');
    });
  const select = (id: string) => guard(() => setPicked(id));
  const startEdit = (t: Template) => guard(() => setEdit({ draft: t, initial: t, isNew: false, base: null }));
  /* A copy of a template, or a new report on the default frame with no fields yet: pick the frame, then the fields. */
  const startNew = (from: Template | null, name: string) =>
    guard(() => {
      const id = `${kind === 'report' ? 'rpt' : 'mail'}-${Date.now()}`;
      const draft: Template = from
        ? { ...from, id, name, builtIn: false, note: '' }
        : kind === 'report'
          ? { id, kind, name, builtIn: false, note: '', heading: 'Incident Report', frameId: (frames.find((f) => f.builtIn) ?? frames[0]).id, placements: {}, updatedAt: 0, updatedBy: '' }
          : { ...fallback, id, name, builtIn: false, note: '' };
      setEdit({ draft, initial: draft, isNew: true, base: from?.id ?? (kind === 'email' ? fallback.id : null) });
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
  const deleteTemplate = (t: Template) => {
    removeTemplate(t.id);
    setPicked(null);
    toast(`Deleted ${t.name}`, () => saveTemplate(t));
  };

  const draft = edit?.draft;
  const nameClash = !!draft && templates.some((t) => t.kind === draft.kind && t.id !== draft.id && t.name.trim() === draft.name.trim());
  const nameError = !draft ? null : !draft.name.trim() ? 'Enter a name.' : nameClash ? 'A template with this name already exists.' : null;
  const fieldError = draft?.kind === 'report' && !placedKeys(draft, frameOf(draft, frames)).length ? 'Put at least 1 field into a slot.' : null;
  const canSave = !!edit && (edit.isNew || dirty) && !nameError && !fieldError;
  const previewed = draft ?? shown;
  /* An email shows the default report's table; which report a customer really gets is chosen in Auto Incident. */
  const report = kind === 'report' ? previewed : (templates.find((t) => t.kind === 'report' && t.builtIn) as Template);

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
      onValueChange={(id) => id && setCustomerId(id)}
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
      {kind === 'report' && <Pill tone="gray">Frame {frameOf(shown, frames).name}</Pill>}
    </>
  );
  const note = !edit && shown.note;

  const viewPicker = (className: string) => (
    <Segmented
      label="Template type"
      className={className}
      value={view}
      onChange={setView}
      options={[
        { id: 'report', label: 'Report' },
        { id: 'frames', label: 'Frames' },
        { id: 'email', label: 'Email' },
        { id: 'letterheads', label: 'Letterheads' },
      ]}
    />
  );

  return (
    <>
      {/* Four choices do not fit beside the title on a phone; there they get their own row under the bar. */}
      <PageBar title="Templates">{viewPicker('max-sm:hidden')}</PageBar>
      <div className="flex-none border-b px-4 py-2 sm:hidden">{viewPicker('[&_[data-slot=tabs-list]]:w-full')}</div>
      {view === 'letterheads' ? (
        <LetterheadsView />
      ) : view === 'frames' ? (
        <FramesView />
      ) : (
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
                        <Button variant="outline" onClick={() => setPreviewing(true)}>
                          <Eye {...ICON_SM} />
                          Preview
                        </Button>
                        <Button variant="ghost" onClick={() => guard(() => undefined)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        {canEdit && (
                          <Button onClick={() => startEdit(shown)}>
                            <Pencil {...ICON_SM} />
                            Edit
                          </Button>
                        )}
                        <Button variant="outline" onClick={() => setPreviewing(true)}>
                          <Eye {...ICON_SM} />
                          Preview
                        </Button>
                        {canEdit && (
                          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Duplicate ${shown.name}`} title="Duplicate" onClick={() => startNew(shown, `${shown.name} copy`)}>
                            <Copy {...ICON_SM} />
                          </Button>
                        )}
                        {canManage && !shown.builtIn && (
                          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Delete ${shown.name}`} title="Delete" onClick={() => deleteTemplate(shown)}>
                            <Trash2 {...ICON_SM} />
                          </Button>
                        )}
                      </>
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
                        <TemplatePreview mail={kind === 'email' ? previewed : null} report={report} inc={inc} customer={customer} letterhead={letterhead} outline={kind === 'report'} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="tw-context flex flex-col gap-2.5 border-b px-4 pb-3.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className={NOTE}>View with data from</span>
                        {samplePicker}
                      </div>
                    </div>
                    <div className="tw-body">
                      <div className="paper">
                        <TemplatePreview mail={kind === 'email' ? shown : null} report={report} inc={inc} customer={customer} letterhead={letterhead} />
                      </div>
                      <p className={NOTE}>
                        Data from incident <span className="font-mono">{inc.id}</span> for {customer.name}
                        {letterhead ? ` · with ${customer.code}'s letterhead` : ''}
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
                    <InputGroupInput value={query} placeholder={kind === 'report' ? 'Search name, purpose, frame' : 'Search name, purpose'} aria-label="Search templates" onChange={(e) => setQuery(e.target.value)} />
                    {query && (
                      <InputGroupAddon align="inline-end">
                        <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setQuery('')}>
                          <X />
                        </InputGroupButton>
                      </InputGroupAddon>
                    )}
                  </InputGroup>
                  <div className="flex items-center gap-2">
                    <span className={NOTE}>{q ? `Showing ${list.length} of ${ofKind.length}` : plural(ofKind.length, 'template')}</span>
                    {canEdit && (
                      <Button variant="outline" size="sm" className="ml-auto" onClick={() => startNew(null, '')}>
                        <Plus {...ICON_SM} className="text-muted-foreground" />
                        Create template
                      </Button>
                    )}
                  </div>
                </div>

                {/* With nothing to list the list stops growing, so the empty note sits under the search. */}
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
                        {t.kind === 'report' && <span className="text-[13px] leading-5 text-ink-2">Frame {frameSummary(t, frameOf(t, frames))}</span>}
                        <span className={NOTE}>
                          Last edited {fmtDate(t.updatedAt)} · {t.updatedBy}
                        </span>
                      </Item>
                    );
                  })}
                </ItemGroup>
                {list.length === 0 && (
                  <EmptyState title="No templates found" className="px-4 py-6">
                    <Button variant="link" size="inline" onClick={() => setQuery('')}>
                      Clear search
                    </Button>
                  </EmptyState>
                )}
              </Card>
            </div>
          </div>

          {previewing && <PreviewDialog kind={kind} draft={previewed} customerId={customer.id} unsaved={!!edit && (edit.isNew || dirty)} onClose={() => setPreviewing(false)} />}
        </div>
      )}
    </>
  );
}

/* ---------- Template form: edited in place, beside the result ---------- */

type TextKey = 'subject' | 'banner' | 'greeting' | 'opening' | 'tableTitle' | 'closing' | 'signature' | 'footnote';

/* Everything one template says and how it looks: starting from another template copies all of it, never the name. */
const COPIED = ['heading', 'frameId', 'placements', 'fieldLabels', 'subject', 'banner', 'greeting', 'opening', 'includeReport', 'tableTitle', 'closing', 'signature', 'footnote', 'look'] as const;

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
  const { templates, frames } = useStore();
  const { draft, isNew, base } = editing;
  const [named, setNamed] = useState(!isNew);
  const [tab, setTab] = useMemory<'content' | 'look'>('templates:form-tab', 'content');
  const [target, setTarget] = useState<TextKey>('subject');
  /* Fields the last frame change had no slot for, said once under the frame picker. */
  const [dropped, setDropped] = useState<string[]>([]);
  const inputs = useRef<Partial<Record<TextKey, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const bases = templates.filter((t) => t.kind === draft.kind);
  const frame = frameOf(draft, frames);

  const startFrom = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (t) onBase(id, Object.fromEntries(COPIED.map((k) => [k, t[k]])) as Partial<Template>);
    setDropped([]);
  };
  const pickFrame = (id: string) => {
    const to = frames.find((f) => f.id === id);
    if (!to || to.id === frame.id) return;
    const moved = movePlacements(draft, frame, to);
    setDropped(moved.dropped);
    onChange({ frameId: to.id, placements: moved.placements });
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
  /* One text block: a line or a box, with the incident-data chips under it while it is in use. */
  const text = (key: TextKey, label: string, rows = 0, hint?: string) => (
    <>
      <Field label={label} hint={hint}>
        {rows ? (
          <Textarea
            rows={rows}
            ref={(el) => {
              inputs.current[key] = el;
            }}
            value={draft[key] ?? ''}
            onFocus={() => setTarget(key)}
            onChange={(e) => onChange({ [key]: e.target.value })}
          />
        ) : (
          <Input
            ref={(el) => {
              inputs.current[key] = el;
            }}
            value={draft[key] ?? ''}
            onFocus={() => setTarget(key)}
            onChange={(e) => onChange({ [key]: e.target.value })}
          />
        )}
      </Field>
      {tokens(key)}
    </>
  );

  return (
    <div className="form flex min-w-0 flex-col gap-4">
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'content', label: 'Content' },
          { id: 'look', label: 'Look' },
        ]}
      />
      {tab === 'look' ? (
        <LookForm draft={draft} onChange={onChange} />
      ) : (
        <FieldGroup className="form">
          {isNew && bases.length > 1 && (
            <Field label="Start from">
              <ChipRadio
                label="Start from template"
                value={base ?? ''}
                onChange={startFrom}
                options={[...(draft.kind === 'report' && !base ? [{ id: '', label: 'Blank' }] : []), ...bases.map((t) => ({ id: t.id, label: t.name }))]}
              />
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
              <Field
                label="1. Frame"
                hint={
                  dropped.length ? (
                    <span className="text-warn">The new frame has no slot for {dropped.map((k) => FIELD_LABEL[k] ?? k).join(', ')}, so they were taken out.</span>
                  ) : (
                    `${frame.note || 'The layout and sections of the report.'} Frames are set up under Frames.`
                  )
                }
              >
                <ChipRadio label="Frame" value={frame.id} onChange={pickFrame} options={frames.map((f) => ({ id: f.id, label: f.name }))} />
              </Field>
              <Field label={`2. Fields · ${placedKeys(draft, frame).length}`}>
                <PlacementEditor draft={draft} frame={frame} onChange={onChange} error={fieldError} />
              </Field>
            </>
          ) : (
            <>
              {text('subject', 'Subject')}
              {text('banner', 'Header text', 0, 'Shown in the header beside the logo.')}
              {text('greeting', 'Greeting')}
              {text('opening', 'Opening text', 3)}
              <FieldRoot orientation="horizontal" className="justify-between">
                <FieldTitle className="text-[13px] leading-5 text-ink-2">Report table</FieldTitle>
                <Toggle checked={draft.includeReport ?? false} label="Include the report template table in the email" onChange={(includeReport) => onChange({ includeReport })} />
              </FieldRoot>
              {draft.includeReport && text('tableTitle', 'Table title', 0, "Empty uses the report template's heading.")}
              {text('closing', 'Closing text', 2)}
              {text('signature', 'Signature', 2)}
              {text('footnote', 'End note', 2, 'Small print at the bottom, e.g. who sent it and why.')}
            </>
          )}
        </FieldGroup>
      )}
    </div>
  );
}
