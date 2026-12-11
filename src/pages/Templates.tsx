import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, Check, ChevronLeft, Copy, Eye, ListChecks, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { fmtDate, plural, useMemory } from '../lib';
import { useStore } from '../store';
import { PageBar } from '../shell';
import { FIELD_LABEL, frameOf, InboxMail, movePlacements, placedKeys, PLACEHOLDERS, ReportPages } from '../templates';
import { defaultSmtp } from '../sends';
import { ChipRadio, DASHED, LetterheadsView, LookForm, NOTE, PreviewDialog, sampleCase } from './templates/parts';
import { FramesView, frameSummary, PlacementEditor } from './templates/frames';
import { byName, usageText, useTemplateUse } from './templates/TemplateSelect';
import { EmptyState, Field, ICON_SM, Pill, Segmented, Tabs, Toggle } from '../ui';
import type { Template, TemplateKind } from '../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldGroup, Field as FieldRoot, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';

const KIND_LABEL: Record<TemplateKind, string> = { report: 'report', email: 'email' };

type View = TemplateKind | 'frames' | 'letterheads';
/* The two kinds of template, then the parts they are built from, each with what it is for. */
const VIEWS: { id: View; label: string; short: string; about: string }[] = [
  { id: 'report', label: 'Report templates', short: 'Report', about: 'Which case fields a report shows, placed on a frame. Each policy in Auto Incident Policy picks one.' },
  { id: 'email', label: 'Email templates', short: 'Email', about: 'The email a report goes out with: subject, greeting and text around the table.' },
  { id: 'frames', label: 'Report frames', short: 'Frames', about: 'The layouts report templates are built on: sections, and slots that take fields.' },
  { id: 'letterheads', label: 'Letterheads', short: 'Letterheads', about: "Each customer's header and footer, around every email and report they get." },
];
type Usage = 'all' | 'used' | 'unused';
type Sort = 'name' | 'recent' | 'used';
interface Editing {
  draft: Template;
  initial: Template;
  isNew: boolean;
  base: string | null;
}

/* The page makes templates and nothing else: which customer gets which template is chosen in Auto Incident.
   The big left side is the template itself, read or edited beside its preview; the right side is the list. */
export function TemplatesPage() {
  const { templates, customers, incidents, letterheads, frames, smtps, removeTemplate, saveTemplate, toast, me, can } = useStore();
  const canEdit = can('templates', 'edit');
  const canManage = can('templates', 'manage');
  /* Report and Email list templates; Frames are the layouts report templates are built on; Letterheads set each customer's header and footer. */
  const [view, setViewState] = useMemory<View>('templates:kind', 'report');
  const kind: TemplateKind = view === 'email' ? 'email' : 'report';
  const [previewing, setPreviewing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [edit, setEdit] = useState<Editing | null>(null);
  /* Something the analyst asked for while there are unsaved changes; it waits for save or discard. */
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [query, setQuery] = useState('');
  /* A library of a few hundred: narrow by use and frame, sort, and clear out old ones in bulk. */
  const [usage, setUsage] = useState<Usage>('all');
  const [frameFilter, setFrameFilter] = useState('');
  const [sort, setSort] = useMemory<Sort>('templates:sort', 'name');
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  /* Narrow screens show one pane at a time: the list, or the template once one is opened. */
  const [opened, setOpened] = useState(false);
  const wasOpened = useRef(opened);
  const listRef = useRef<HTMLUListElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const ofKind = templates.filter((t) => t.kind === kind).sort((a, b) => Number(b.builtIn) - Number(a.builtIn));
  const fallback = ofKind.find((t) => t.builtIn) as Template;
  /* The preview shows keys, not a case's values; the renderer still takes a case, and Preview starts on this customer. */
  const customer = customers[0];
  const shown = ofKind.find((t) => t.id === picked) ?? fallback;
  /* How many policies (report) or email rules send with each template. A report template cannot be deleted while any policy does. */
  const useCount = useTemplateUse();
  const usedN = (t: Template) => useCount.get(t.id) ?? 0;
  const inUse = (t: Template) => t.builtIn || usedN(t) > 0;
  const deletable = (t: Template) => !t.builtIn && (t.kind !== 'report' || usedN(t) === 0);
  const usedBy = shown.kind === 'report' ? usedN(shown) : 0;
  const inc = sampleCase(incidents, customer, null);
  const dirty = !!edit && JSON.stringify(edit.draft) !== JSON.stringify(edit.initial);

  const q = query.trim().toLowerCase();
  const matches = (t: Template) => !q || [t.name, t.note, t.kind === 'report' ? frameOf(t, frames).name : ''].join(' ').toLowerCase().includes(q);
  const searched = ofKind.filter((t) => matches(t) && (kind !== 'report' || !frameFilter || frameOf(t, frames).id === frameFilter));
  const usedCount = searched.filter(inUse).length;
  const list = searched
    .filter((t) => usage === 'all' || (usage === 'used') === inUse(t))
    .sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || (sort === 'recent' ? b.updatedAt - a.updatedAt : sort === 'used' ? usedN(b) - usedN(a) || byName(a, b) : byName(a, b)));
  const narrowed = !!q || usage !== 'all' || !!frameFilter;
  const pickable = list.filter(deletable);
  const allChosen = pickable.length > 0 && pickable.every((t) => chosen.includes(t.id));
  const clearFilters = () => {
    setQuery('');
    setUsage('all');
    setFrameFilter('');
  };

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
      clearFilters();
      setSelecting(false);
      setChosen([]);
      setOpened(false);
    });
  const select = (id: string) =>
    guard(() => {
      setPicked(id);
      setOpened(true);
    });
  const startEdit = (t: Template) =>
    guard(() => {
      setEdit({ draft: t, initial: t, isNew: false, base: null });
      setOpened(true);
    });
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
      setOpened(true);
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
    setOpened(false);
    toast(`Deleted ${t.name}`, () => saveTemplate(t));
  };
  /* Everything ticked that may go, including ticked rows a filter now hides; one Undo brings all of them back. */
  const deleteChosen = () => {
    const gone = templates.filter((t) => chosen.includes(t.id) && deletable(t));
    gone.forEach((t) => removeTemplate(t.id));
    if (gone.some((t) => t.id === shown.id)) setPicked(null);
    setChosen([]);
    setSelecting(false);
    toast(`Deleted ${plural(gone.length, 'template')}`, () => gone.forEach(saveTemplate));
  };
  const toggleChosen = (id: string, on: boolean) => setChosen((c) => (on ? [...new Set([...c, id])] : c.filter((x) => x !== id)));

  /* Narrow: opening a template starts it at the top; coming back puts its row in the middle of the list. */
  useLayoutEffect(() => {
    /* Only on a real switch, never on the first paint. */
    if (wasOpened.current === opened) return;
    wasOpened.current = opened;
    if (!window.matchMedia('(max-width: 900px)').matches) return;
    if (opened) pageRef.current?.scrollTo({ top: 0 });
    else listRef.current?.querySelector(`[data-tid="${CSS.escape(shown.id)}"]`)?.scrollIntoView({ block: 'center' });
    // Only the switch between list and template moves the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  /* The shown template keeps its row in view when the list scrolls on its own (tall screens), e.g. after Create. */
  useEffect(() => {
    const el = listRef.current;
    if (!el || el.scrollHeight <= el.clientHeight) return;
    const row = el.querySelector<HTMLElement>(`[data-tid="${CSS.escape(shown.id)}"]`);
    if (!row) return;
    const top = row.offsetTop - el.offsetTop;
    if (top < el.scrollTop || top + row.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = top - el.clientHeight / 2 + row.offsetHeight / 2;
  }, [shown.id]);
  /* Up and down move between rows; Enter opens the one in focus. */
  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-row]') ?? [])];
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  };

  const draft = edit?.draft;
  const nameClash = !!draft && templates.some((t) => t.kind === draft.kind && t.id !== draft.id && t.name.trim() === draft.name.trim());
  const nameError = !draft ? null : !draft.name.trim() ? 'Enter a name.' : nameClash ? 'A template with this name already exists.' : null;
  const fieldError = draft?.kind === 'report' && !placedKeys(draft, frameOf(draft, frames)).length ? 'Put at least 1 field into a slot.' : null;
  const canSave = !!edit && (edit.isNew || dirty) && !nameError && !fieldError;
  const previewed = draft ?? shown;
  /* An email shows the default report's table; which report a customer really gets is chosen in Auto Incident. */
  const report = kind === 'report' ? previewed : (templates.find((t) => t.kind === 'report' && t.builtIn) as Template);

  /* Under the preview: what the keys are, and where to see real values. */
  const keysNote = (
    <p className={NOTE}>
      Each field shows as its key in the incident, such as <span className="font-mono">{'{{incident_id}}'}</span>; a sent {KIND_LABEL[kind]} has that incident's values.{' '}
      <Button variant="link" size="inline" className="text-xs" onClick={() => setPreviewing(true)}>
        See it with a customer's data
      </Button>
    </p>
  );

  const badges = edit ? (
    dirty && <Pill tone="amber">Unsaved</Pill>
  ) : (
    <>
      {shown.builtIn && <Pill tone="gray">Default</Pill>}
      {kind === 'report' && <Pill tone="gray">Frame {frameOf(shown, frames).name}</Pill>}
      {kind === 'report' && !shown.builtIn && <Pill tone="gray">{usedBy ? `In ${plural(usedBy, 'policy', 'policies')}` : 'In no policy yet'}</Pill>}
    </>
  );
  const note = !edit && shown.note;

  const viewCount: Record<View, number> = { report: templates.filter((t) => t.kind === 'report').length, email: templates.filter((t) => t.kind === 'email').length, frames: frames.length, letterheads: letterheads.length };

  return (
    <>
      <PageBar title="Templates" />
      {/* What the page edits, as the view strip of every list page (Auto Incident Policy, Log sources): a count over
          each name and a line under the open one, so it does not read like the list's In use filter below it. The
          templates come first; after the divider, the parts they are built from. */}
      <div className="flex flex-none items-end justify-between gap-x-6 border-b">
        <TabsRoot value={view} onValueChange={(v) => setView(v as View)} className="max-w-full min-w-0 gap-0">
          <TabsList variant="line" aria-label="What to edit" className="h-auto max-w-full justify-start gap-0 overflow-x-auto overflow-y-hidden rounded-none border-0 p-0 pl-2 group-data-[orientation=horizontal]/tabs:h-auto max-md:pl-1">
            {VIEWS.map((v) => (
              <Fragment key={v.id}>
                {v.id === 'frames' && <span aria-hidden className="mx-2 my-3 w-px flex-none self-stretch bg-border max-sm:mx-1" />}
              <TabsTrigger
                value={v.id}
                title={v.about}
                className="h-auto flex-none flex-col items-start justify-start gap-0.5 rounded-none px-3 pt-2.5 pb-[9px] text-left font-normal text-ink-2 after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:inset-x-3 group-data-[orientation=horizontal]/tabs:after:bottom-0 pointer-coarse:min-h-11 max-sm:px-2.5 max-sm:group-data-[orientation=horizontal]/tabs:after:inset-x-2.5"
              >
                <b className="font-mono text-xl leading-6 font-medium text-foreground tabular-nums">{viewCount[v.id]}</b>
                <span className="text-xs leading-4 whitespace-nowrap">
                  <span className="max-sm:hidden">{v.label}</span>
                  <span className="sm:hidden">{v.short}</span>
                </span>
              </TabsTrigger>
              </Fragment>
            ))}
          </TabsList>
        </TabsRoot>
        <p className="max-w-[52ch] px-4 pb-2.5 text-[13px] leading-5 text-ink-2 max-lg:hidden">{VIEWS.find((v) => v.id === view)?.about}</p>
      </div>
      {view === 'letterheads' ? (
        <LetterheadsView />
      ) : view === 'frames' ? (
        <FramesView />
      ) : (
        <div className="page">
          <div className="tpl" ref={pageRef}>
            <div className="tpl-grid" data-split="" data-open={opened ? '' : undefined}>
              {/* ---------- Left: the template, read or edited ---------- */}
              <Card
                variant="pane"
                role="region"
                aria-label={edit ? 'Edit template' : 'Template preview'}
                className={cn('tw @container/tw gap-3.5 pt-4 pb-0', edit && 'shadow-[inset_0_2px_0_var(--accent)]')}
              >
                <div className="-mt-4 -mb-1.5 flex-none border-b px-2 py-1.5 min-[901px]:hidden">
                  <Button variant="ghost" size="sm" className="text-muted-foreground pointer-coarse:min-h-11" onClick={() => guard(() => setOpened(false))}>
                    <ChevronLeft {...ICON_SM} />
                    All {KIND_LABEL[kind]} templates
                  </Button>
                </div>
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
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground"
                            aria-label={`Delete ${shown.name}`}
                            title={usedBy ? `${plural(usedBy, 'policy', 'policies')} in Auto Incident Policy send with this template. Pick another one there first.` : 'Delete'}
                            disabled={usedBy > 0}
                            onClick={() => deleteTemplate(shown)}
                          >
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
                      {kind === 'report' ? (
                        <ReportPages asKeys report={report} inc={inc} customer={customer} outline />
                      ) : (
                        <InboxMail asKeys mail={previewed} report={report} inc={inc} customer={customer} smtp={defaultSmtp(smtps)} />
                      )}
                      {keysNote}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* The template alone: every field as its key, no customer's data or letterhead. */}
                    <div className="tw-body border-t pt-4!">
                      {/* A report is a PDF, so it shows as its A4 pages; an email as it opens in the customer's mail app. */}
                      {kind === 'report' ? (
                        <ReportPages asKeys report={report} inc={inc} customer={customer} />
                      ) : (
                        <InboxMail asKeys mail={shown} report={report} inc={inc} customer={customer} smtp={defaultSmtp(smtps)} />
                      )}
                      {keysNote}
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
                  <Segmented
                    label="Show templates"
                    className="[&_[data-slot=tabs-list]]:w-full [&_[data-slot=tabs-trigger]]:flex-1 [&_[data-slot=tabs-trigger]]:px-2"
                    value={usage}
                    onChange={setUsage}
                    options={[
                      { id: 'all', label: `All ${searched.length}` },
                      { id: 'used', label: `In use ${usedCount}` },
                      { id: 'unused', label: `Not in use ${searched.length - usedCount}` },
                    ]}
                  />
                  <div className="flex gap-2">
                    {kind === 'report' && (
                      <NativeSelect size="sm" aria-label="Frame" wrapperClassName="min-w-0 flex-1" className="pointer-coarse:min-h-11" value={frameFilter} onChange={(e) => setFrameFilter(e.target.value)}>
                        <option value="">All frames</option>
                        {frames.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </NativeSelect>
                    )}
                    <NativeSelect size="sm" aria-label="Sort" wrapperClassName="min-w-0 flex-1" className="pointer-coarse:min-h-11" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                      <option value="name">Name A to Z</option>
                      <option value="recent">Recently edited</option>
                      <option value="used">{kind === 'report' ? 'Most policies' : 'Most rules'}</option>
                    </NativeSelect>
                  </div>
                  {selecting ? (
                    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
                      <Checkbox
                        className="pointer-coarse:size-5"
                        checked={allChosen}
                        disabled={!pickable.length}
                        aria-label="Select every template shown that can be deleted"
                        onCheckedChange={(on) => setChosen((c) => (on ? [...new Set([...c, ...pickable.map((t) => t.id)])] : c.filter((id) => !pickable.some((t) => t.id === id))))}
                      />
                      <span className={NOTE} aria-live="polite">
                        {chosen.length ? `${chosen.length} selected` : `${plural(pickable.length, 'template')} shown can be deleted`}
                      </span>
                      <Button variant="outline" size="sm" className="ml-auto text-bad" disabled={!chosen.length} onClick={deleteChosen}>
                        <Trash2 {...ICON_SM} />
                        Delete{chosen.length ? ` ${chosen.length}` : ''}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelecting(false);
                          setChosen([]);
                        }}
                      >
                        Done
                      </Button>
                    </div>
                  ) : (
                    /* In a narrow list the buttons drop to their own line together, rather than breaking the count. */
                    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cn(NOTE, 'whitespace-nowrap')}>{narrowed ? `Showing ${list.length} of ${ofKind.length}` : plural(ofKind.length, 'template')}</span>
                      <div className="ml-auto flex items-center gap-2">
                        {canManage && (
                          <Button variant="ghost" size="sm" disabled={!!edit} title={edit ? 'Save or cancel the edit first' : 'Select templates to delete'} onClick={() => setSelecting(true)}>
                            <ListChecks {...ICON_SM} className="text-muted-foreground" />
                            Select
                          </Button>
                        )}
                        {canEdit && (
                          <Button variant="outline" size="sm" onClick={() => startNew(null, '')}>
                            <Plus {...ICON_SM} className="text-muted-foreground" />
                            Create template
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Flush rows, three short lines each, so a screen holds a dozen; the list scrolls in its pane. */}
                <ul ref={listRef} aria-label={`${KIND_LABEL[kind]} templates`} className={cn('tl-list', list.length === 0 && 'flex-none')} onKeyDown={onListKey}>
                  {edit?.isNew && (
                    <li className="picked flex items-center gap-2 border-b bg-picked px-4 py-3 font-medium [overflow-wrap:anywhere]">
                      {edit.draft.name.trim() || 'New template'}
                      <Pill tone="amber">Draft</Pill>
                    </li>
                  )}
                  {list.map((t) => {
                    const active = !edit?.isNew && (edit ? edit.initial.id === t.id : shown.id === t.id);
                    const n = usedN(t);
                    const canGo = deletable(t);
                    const meta = [
                      t.kind === 'report' ? frameSummary(t, frameOf(t, frames)) : null,
                      n ? `In ${usageText(t, n)}` : t.builtIn ? 'Used when nothing else is picked' : 'Not in use',
                      sort === 'recent' ? `edited ${fmtDate(t.updatedAt)}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={t.id} data-tid={t.id} className={cn('flex items-start gap-3 border-b px-4 py-2.5 hover:bg-surface-2', active && 'picked bg-picked hover:bg-picked')}>
                        {selecting && (
                          <Checkbox
                            className="mt-1 pointer-coarse:size-5"
                            checked={chosen.includes(t.id)}
                            disabled={!canGo}
                            aria-label={canGo ? `Select ${t.name}` : `${t.name} cannot be deleted`}
                            onCheckedChange={(on) => toggleChosen(t.id, on === true)}
                          />
                        )}
                        <button
                          data-row
                          className="group/select flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-11"
                          aria-pressed={selecting ? undefined : active}
                          onClick={() => (selecting ? canGo && toggleChosen(t.id, !chosen.includes(t.id)) : select(t.id))}
                        >
                          <span className="flex w-full min-w-0 items-center gap-2">
                            <span className="min-w-0 truncate font-medium group-hover/select:text-brand" title={t.name}>
                              {t.name}
                            </span>
                            {t.builtIn && <Pill tone="gray">Default</Pill>}
                          </span>
                          {t.note && (
                            <span className="w-full truncate text-[13px] leading-5 text-ink-2" title={t.note}>
                              {t.note}
                            </span>
                          )}
                          <span className={NOTE}>{meta}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {list.length === 0 && (
                  <EmptyState title="No templates found" className="px-4 py-6">
                    <Button variant="link" size="inline" onClick={clearFilters}>
                      Clear search and filters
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
