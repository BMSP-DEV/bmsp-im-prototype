import { useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Copy, Hash, Image as ImageIcon, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { fmtDate, plural, useMemory } from '../../lib';
import { useStore } from '../../store';
import { DEFAULT_REPORT_STYLE } from '../../reportStyle';
import { BLOCK_LABEL, frameOf, framesFor, InboxMail, placedIn, PLACEHOLDERS, ReportPages, SLOT_FILL, TABLE_COLUMNS, TEXT_MAX, templatesUsingSlots, TYPE_LABEL } from '../../templates';
import { defaultSmtp } from '../../sends';
import { EmptyState, Field, ICON_SM, Pill, Segmented } from '../../ui';
import type { FrameSection, FrameSlot, ReportBandStyle, ReportFrame, SlotKind, Template, TemplateKind } from '../../types';
import { FrameLook, ImageField, NumberField, SectionLook } from './look';
import { ChipRadio, DASHED, NOTE, sampleCase } from './parts';
import { TemplateSelect } from './TemplateSelect';
import { emailSections, FrameComposer } from './composer';
import { FieldMenu, FieldRows, InsertField, insertAt, move, RowTools, TEXT_FIELDS } from './fields';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Item, ItemGroup, ItemTitle } from '@/components/ui/item';
import { Textarea } from '@/components/ui/textarea';

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/* The slots a report frame may hold; a divider is for email frames only. */
type ReportSlotKind = Exclude<SlotKind, 'divider'>;
const KINDS: ReportSlotKind[] = ['text', 'longtext', 'table', 'markdown', 'image', 'fixed'];
const KIND_HINT: Record<ReportSlotKind, string> = {
  text: 'Case fields the template picks, label and value on one row, in 1 or 2 columns',
  longtext: 'Paragraphs the template writes, with case fields in them',
  table: 'One table field the template picks, rows under a header, showing the columns set here',
  markdown: 'Text the template writes in Markdown: headings, bold, italic and lists',
  image: 'A picture the template uploads, PNG or JPG, drawn full width',
  fixed: 'Text typed here, the same in every report',
};
/* What the layout cell says for a slot with nothing to set there. */
const LAYOUT_NOTE: Partial<Record<SlotKind, string>> = { longtext: 'Written in the template', markdown: 'Written in the template', image: 'Uploaded in the template' };
/* A text box at least 6 rows tall (20px lines and the padding) that grows with its text and can be dragged taller. */
const TEXT_BOX = 'min-h-[136px] resize-y';

/**
 * Nobody types a slot's name: it is the kind's label, numbered when the frame already has one by that
 * name, so the template editor can tell two slots of a kind apart.
 */
function slotName(kind: SlotKind, others: readonly FrameSlot[]): string {
  const taken = new Set(others.map((o) => o.name.trim().toLowerCase()));
  let name = TYPE_LABEL[kind];
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${TYPE_LABEL[kind]} ${n}`;
  return name;
}

/*
 * A section card's grid, shared by its title row, its slot rows and its Add row, so every column
 * lines up: kind, title, look, tools for a section, and kind, layout, tools for a slot, whose layout
 * takes the title and look columns. In a narrow card the kind and the tools share the first line,
 * and the rest each take a full line under them.
 */
const SEC_GRID = 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 @lg/sec:grid-cols-[104px_minmax(0,1fr)_168px_auto]';
const NAME_CELL = 'col-span-2 row-start-2 @lg/sec:col-span-1 @lg/sec:col-start-2 @lg/sec:row-start-1';
const THIRD_CELL = 'col-span-2 @lg/sec:col-span-1 @lg/sec:col-start-3 @lg/sec:row-start-1';
const SLOT_CELL = 'col-span-2 @lg/sec:col-start-2 @lg/sec:row-start-1';
const TOOLS_CELL = 'col-start-2 row-start-1 justify-self-end @lg/sec:col-start-4';

function KindBadge({ kind }: { kind: SlotKind }) {
  return (
    <Badge variant="outline" className={cn('h-6 flex-none rounded-md px-1.5 text-[11px] font-normal text-ink-2', kind === 'fixed' && DASHED)}>
      {kind === 'markdown' && <Hash aria-hidden className="text-muted-foreground" />}
      {kind === 'image' && <ImageIcon aria-hidden className="text-muted-foreground" />}
      {TYPE_LABEL[kind]}
    </Badge>
  );
}

/* ---------- Template side: fill the frame's slots ---------- */

function SlotHead({ slot, note, children }: { slot: FrameSlot; note?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <KindBadge kind={slot.kind} />
      <span className="text-[13px] font-medium">{slot.name}</span>
      {note && <span className={NOTE}>{note}</span>}
      {children}
    </div>
  );
}

/* A longtext or markdown slot: what the template writes there, with case fields put in where the cursor is. */
function TextSlot({ slot, value, onChange }: { slot: FrameSlot; value: string; onChange: (text: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const markdown = slot.kind === 'markdown';
  const insert = (key: string) => insertAt(box.current, value, key, TEXT_MAX, onChange);
  return (
    <div className="flex flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2">
      <SlotHead slot={slot}>
        <InsertField groups={TEXT_FIELDS} onInsert={insert} className="ml-auto" />
      </SlotHead>
      <Textarea
        ref={box}
        rows={6}
        maxLength={TEXT_MAX}
        className={cn(TEXT_BOX, markdown && 'font-mono text-xs leading-5')}
        aria-label={`Text of ${slot.name}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {markdown && <span className={NOTE}># Heading · **bold** · *italic* · - list</span>}
        <span className={cn(NOTE, 'ml-auto tabular-nums')}>
          {value.length} / {TEXT_MAX}
        </span>
      </div>
    </div>
  );
}

/* Every slot of the frame, section by section, each filled its own way: short values with a menu of fields in
   order (a field already elsewhere says so, and may sit in more than one slot), a table with its one field,
   paragraphs and markdown with text, an image with a picture. Fixed text is the frame's and only shown. */
export function PlacementEditor({ draft, frame, onChange, error }: { draft: Template; frame: ReportFrame; onChange: (patch: Partial<Template>) => void; error: string | null }) {
  /* A text or image slot's value, or none when emptied. */
  const setIn = (key: 'texts' | 'images', slot: FrameSlot, value: string) => {
    const next = { ...draft[key], [slot.id]: value };
    if (!value) delete next[slot.id];
    onChange({ [key]: next });
  };
  return (
    <div className="flex flex-col gap-3">
      {error && <span className="text-[13px] text-bad">{error}</span>}
      {frame.sections.map((section) => (
        <section key={section.id} className="flex flex-col gap-2 rounded-lg border p-3" aria-label={`Section ${section.title}`}>
          <h4 className="text-[13px] font-semibold">{section.title || 'Untitled section'}</h4>
          {!section.slots.length && <p className={NOTE}>This section has no slots.</p>}
          {section.slots.map((slot) => {
            if (slot.kind === 'fixed')
              return (
                <div key={slot.id} className={cn('flex flex-col gap-1 rounded-md border px-2.5 py-2', DASHED)}>
                  <span className="flex items-center gap-2 text-[13px] text-ink-2">
                    <KindBadge kind="fixed" />
                    {slot.name}
                  </span>
                  <span className={cn(NOTE, 'line-clamp-2')}>{slot.text || 'Empty'}</span>
                </div>
              );
            if (SLOT_FILL[slot.kind] === 'text') return <TextSlot key={slot.id} slot={slot} value={draft.texts?.[slot.id] ?? ''} onChange={(text) => setIn('texts', slot, text)} />;
            if (slot.kind === 'image')
              return (
                <div key={slot.id} className="flex flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2">
                  <SlotHead slot={slot} note="PNG or JPG up to 1 MB, drawn full width" />
                  <ImageField label="Image" drop value={draft.images?.[slot.id] ?? ''} onChange={(data) => setIn('images', slot, data)} />
                </div>
              );
            if (SLOT_FILL[slot.kind] !== 'fields') return null;
            const table = slot.kind === 'table';
            return (
              <div key={slot.id} className="flex flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2">
                <SlotHead slot={slot} note={table ? (slot.columns ? `One table, first ${plural(slot.columns, 'column')}` : 'One table, every column') : slot.columns === 2 ? '2 columns' : '1 column'}>
                  <FieldMenu draft={draft} frame={frame} slot={slot} onChange={onChange} className="ml-auto" />
                </SlotHead>
                {placedIn(draft, slot).length ? (
                  <FieldRows draft={draft} slot={slot} onChange={onChange} />
                ) : (
                  <p className={NOTE}>{table ? 'No table yet. Add field picks one.' : 'No fields yet. Add field picks them, in order.'}</p>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

/* ---------- Look: how the frame draws the page header, section titles and labels ---------- */

/* The first band the api would refuse: one with a picture must have a height to crop it to. */
function lookProblem(f: ReportFrame) {
  const bands: [string, ReportBandStyle | undefined][] = [
    ['Page header', f.style.header],
    ['Section titles', f.style.section],
    ...f.sections.map((s, i): [string, ReportBandStyle | undefined] => [`Own look of ${s.title.trim() || `section ${i + 1}`}`, s.style]),
  ];
  const bad = bands.find(([, b]) => b && b.image && !b.height);
  return bad ? `${bad[0]}: a background image needs a height. Set one, or remove the image.` : null;
}

/* A section without its own look. */
const withoutStyle = ({ style: _style, ...section }: FrameSection): FrameSection => section;

/* ---------- Frames: the layouts templates are built on, report frames for report templates, email frames for email ---------- */

const FRAME_KIND: Record<TemplateKind, string> = { report: 'Report', email: 'Email' };

interface Editing {
  draft: ReportFrame;
  initial: ReportFrame;
  isNew: boolean;
}

/* A new report frame starts with one section of key facts; a new email frame with a text block and key facts. */
const blankSections = (kind: TemplateKind): FrameSection[] =>
  kind === 'email'
    ? emailSections([
        { id: uid('slot'), kind: 'longtext', name: 'Text' },
        { id: uid('slot'), kind: 'text', name: 'Key facts', columns: 2 },
      ])
    : [{ id: uid('sec'), title: 'Summary', slots: [{ id: uid('slot'), kind: 'text', name: 'Key facts', columns: 2 }] }];

const blankFrame = (kind: TemplateKind, by: string): ReportFrame => ({
  id: uid('frm'),
  kind,
  name: '',
  note: '',
  builtIn: false,
  sections: blankSections(kind),
  style: DEFAULT_REPORT_STYLE,
  updatedAt: Date.now(),
  updatedBy: by,
});

/* A copy with new slot ids, so its slots never share placements with the original. An email frame's one section
   keeps its fixed id. */
const copyFrame = (f: ReportFrame, by: string): ReportFrame => ({
  ...f,
  id: uid('frm'),
  name: `${f.name} copy`,
  builtIn: false,
  sections: f.sections.map((s) => ({ ...s, id: f.kind === 'email' ? s.id : uid('sec'), slots: s.slots.map((x) => ({ ...x, id: uid('slot') })) })),
  updatedAt: Date.now(),
  updatedBy: by,
});

/* Slots of the saved frame that the draft removes or turns into another type: the fields templates put there go. */
function cutSlots(initial: ReportFrame, draft: ReportFrame) {
  const now = new Map(draft.sections.flatMap((s) => s.slots).map((x) => [x.id, x.kind]));
  return initial.sections.flatMap((s) => s.slots).filter((x) => x.kind !== 'fixed' && now.get(x.id) !== x.kind).map((x) => x.id);
}

export function FramesView() {
  const { frames, templates, customers, incidents, smtps, saveFrame, removeFrame, toast, me, can } = useStore();
  const canManage = can('templates', 'manage');
  /* Report and email frames are listed apart: a template only ever uses a frame of its own kind. */
  const [kind, setKindState] = useMemory<TemplateKind>('templates:frameKind', 'report');
  const [picked, setPicked] = useState<string | null>(null);
  const [edit, setEdit] = useState<Editing | null>(null);
  const [query, setQuery] = useState('');
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ run: () => void } | null>(null);

  const ofKind = framesFor(kind, frames);
  const shown = ofKind.find((f) => f.id === picked) ?? ofKind[0];
  const frame = edit?.draft ?? shown;
  /* An email frame is edited as the email itself, in the composer; a report frame as its sections beside its pages. */
  const email = frame.kind === 'email';
  /* Only templates of the frame's own kind sit on it. */
  const usedBy = (f: ReportFrame) => templates.filter((t) => t.kind === f.kind && frameOf(t, frames).id === f.id);
  const users = usedBy(edit?.initial ?? shown);
  const dirty = !!edit && JSON.stringify(edit.draft) !== JSON.stringify(edit.initial);
  const cut = edit && !edit.isNew ? templatesUsingSlots(templates, edit.initial.id, cutSlots(edit.initial, edit.draft)) : [];
  const names = (list: Template[]) => list.map((t) => t.name).join(', ');
  const cutNames = cut.length > 4 ? `${names(cut.slice(0, 3))} and ${plural(cut.length - 3, 'other')}` : names(cut);

  const nameClash = !!edit && frames.some((f) => f.id !== edit.draft.id && f.name.trim() === edit.draft.name.trim());
  const nameError = !edit ? null : !edit.draft.name.trim() ? 'Enter a name.' : nameClash ? 'A frame with this name already exists.' : null;
  const emptyError = !edit
    ? null
    : edit.draft.kind === 'email'
      ? edit.draft.sections[0]?.slots.length
        ? null
        : 'Add at least 1 block.'
      : !edit.draft.sections.length
        ? 'Add at least 1 section.'
        : edit.draft.sections.some((s) => !s.title.trim())
          ? 'Give every section a title.'
          : null;
  const lookError = edit && lookProblem(edit.draft);
  const lookIsDefault = !!edit && JSON.stringify(edit.draft.style) === JSON.stringify(DEFAULT_REPORT_STYLE) && edit.draft.sections.every((s) => !s.style);
  const canSave = !!edit && (edit.isNew || dirty) && !nameError && !emptyError && !lookError;

  /* Preview with one of the templates on this frame, so the slots show real fields, or with none to see the bare layout. */
  const sample = (sampleId && users.find((t) => t.id === sampleId)) || null;
  /* The preview shows each field as its key, as on the template page; the renderer still takes a case. */
  const customer = customers[0];
  const inc = sampleCase(incidents, customer, null);
  const previewTpl: Template = sample ?? {
    id: 'frame-preview',
    kind: frame.kind,
    name: frame.name,
    builtIn: false,
    note: '',
    heading: frame.kind === 'email' ? 'Heading from each template' : frame.name || 'New frame',
    placements: {},
    /* An email's subject is the template's, so the bare layout says where it comes from. */
    ...(frame.kind === 'email' ? { subject: 'Subject set by each email template' } : {}),
    updatedAt: 0,
    updatedBy: '',
  };

  const q = query.trim().toLowerCase();
  const list = ofKind.filter((f) => !q || [f.name, f.note, ...usedBy(f).map((t) => t.name)].join(' ').toLowerCase().includes(q));

  /* Leaving the editor with unsaved changes asks first, in place, as the template editor does. */
  const guard = (run: () => void) => {
    if (dirty) setPending({ run });
    else {
      setEdit(null);
      run();
    }
  };
  const select = (id: string) =>
    guard(() => {
      setPicked(id);
      setSampleId(null);
    });
  const setKind = (next: TemplateKind) =>
    guard(() => {
      setKindState(next);
      setPicked(null);
      setSampleId(null);
      setQuery('');
    });
  const start = (draft: ReportFrame, isNew: boolean) => guard(() => setEdit({ draft, initial: draft, isNew }));
  const save = (after?: () => void) => {
    if (!edit) return;
    const saved = { ...edit.draft, name: edit.draft.name.trim(), updatedAt: Date.now(), updatedBy: me.name };
    const before = edit.initial;
    const isNew = edit.isNew;
    saveFrame(saved);
    toast(isNew ? `Created ${saved.name}` : `Saved ${saved.name}`, () => (isNew ? removeFrame(saved.id) : saveFrame(before)));
    setEdit(null);
    setPending(null);
    setPicked(saved.id);
    after?.();
  };
  const remove = (f: ReportFrame) => {
    removeFrame(f.id);
    setPicked(null);
    toast(`Deleted ${f.name}`, () => saveFrame(f));
  };

  const set = (patch: Partial<ReportFrame>) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...patch } } : e));
  const setSections = (sections: FrameSection[]) => set({ sections });
  const setSection = (id: string, patch: Partial<FrameSection>) => edit && setSections(edit.draft.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const setSlot = (section: FrameSection, id: string, patch: Partial<FrameSlot>) => setSection(section.id, { slots: section.slots.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const addSlot = (section: FrameSection, kind: SlotKind) =>
    setSection(section.id, {
      slots: [
        ...section.slots,
        {
          id: uid('slot'),
          kind,
          name: slotName(kind, edit?.draft.sections.flatMap((s) => s.slots) ?? []),
          ...(kind === 'text' ? { columns: 2 } : {}),
          ...(kind === 'table' ? { columns: TABLE_COLUMNS.start } : {}),
          ...(kind === 'fixed' ? { text: '' } : {}),
        },
      ],
    });

  /* Which template's fields fill the slots: any of the templates on this frame, so a search (a frame in use can
     carry a hundred), or none for the bare layout. A frame no template uses yet has only the bare layout. */
  const samplePicker = users.length > 0 && (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className={NOTE}>Fields from</span>
      <TemplateSelect
        label="Fields from template"
        className="w-[min(320px,100%)]"
        value={sample?.id ?? ''}
        kind={frame.kind}
        onChange={(id) => setSampleId(id || null)}
        only={(t) => users.includes(t)}
        none="No template, bare layout"
      />
    </div>
  );

  /* A report frame shows as its A4 pages, an email frame as the email in the customer's mail app. */
  const preview =
    frame.kind === 'email' ? (
      <InboxMail asKeys outline mail={previewTpl} inc={inc} customer={customer} smtp={defaultSmtp(smtps)} frame={frame} />
    ) : (
      <ReportPages asKeys report={previewTpl} inc={inc} customer={customer} frame={frame} outline />
    );

  return (
    <div className="page">
      <div className="tpl">
        <div className="tpl-grid">
          <Card variant="pane" role="region" aria-label={edit ? 'Edit frame' : 'Frame'} className={cn('tw @container/tw gap-3.5 pt-4 pb-0', edit && 'shadow-[inset_0_2px_0_var(--accent)]')}>
            <CardHeader className="tw-head items-start gap-x-3 gap-y-1.5 @max-md/tw:has-data-[slot=card-action]:grid-cols-1">
              <CardTitle className="text-xl leading-7 [overflow-wrap:anywhere]">{edit ? (edit.isNew ? `New ${frame.kind} frame` : `Edit ${edit.initial.name}`) : shown.name}</CardTitle>
              <CardDescription className="flex flex-col items-start gap-1.5">
                <span className="inline-flex flex-wrap gap-1.5">
                  {edit ? dirty && <Pill tone="amber">Unsaved</Pill> : shown.builtIn && <Pill tone="gray">Default</Pill>}
                  {!edit?.isNew && <Pill tone="gray">{FRAME_KIND[frame.kind]} frame</Pill>}
                  {!edit?.isNew && <Pill tone={users.length ? 'green' : 'gray'}>{users.length ? `Used by ${plural(users.length, `${frame.kind} template`)}` : 'No templates yet'}</Pill>}
                </span>
                {!edit && shown.note && <span className={NOTE}>{shown.note}</span>}
              </CardDescription>
              <CardAction className="gap-1.5 self-start @max-md/tw:col-start-1 @max-md/tw:row-span-1 @max-md/tw:row-start-auto @max-md/tw:justify-self-start">
                {edit ? (
                  <>
                    <Button disabled={!canSave} onClick={() => save()}>
                      <Check {...ICON_SM} />
                      {edit.isNew ? 'Create frame' : 'Save'}
                    </Button>
                    <Button variant="ghost" onClick={() => guard(() => undefined)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  canManage && (
                    <>
                      <Button onClick={() => start(shown, false)}>
                        <Pencil {...ICON_SM} />
                        Edit
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Duplicate ${shown.name}`} title="Duplicate" onClick={() => start(copyFrame(shown, me.name), true)}>
                        <Copy {...ICON_SM} />
                      </Button>
                      {!shown.builtIn && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          aria-label={users.length ? `Can't delete ${shown.name}. ${plural(users.length, 'template')} use it.` : `Delete ${shown.name}`}
                          title={users.length ? `${plural(users.length, 'template')} use it` : 'Delete'}
                          disabled={users.length > 0}
                          onClick={() => remove(shown)}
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
                <AlertTitle className="flex-1">You have unsaved changes to this frame</AlertTitle>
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
              <div className={cn('tw-body', !email && 'tw-edit')}>
                <FieldGroup className="form flex min-w-0 flex-col gap-4">
                  {cut.length > 0 && (
                    <Alert variant="warning">
                      <AlertTriangle />
                      <AlertTitle>Content will leave {plural(cut.length, 'template')}</AlertTitle>
                      <AlertDescription>You removed or changed slots that hold fields, text or images in {cutNames}. Saving takes them out of those templates.</AlertDescription>
                    </Alert>
                  )}
                  <div className="flex flex-col gap-2 rounded-lg border bg-card/40 p-3" role="group" aria-label="Frame details">
                    {/* The kind is chosen once, when the frame is made: templates already on a frame stay of its kind. */}
                    {edit.isNew && (
                      <Field label="For" hint={edit.draft.kind === 'email' ? 'Email templates build on it. It is drawn as an HTML email.' : 'Report templates build on it. It is drawn as A4 PDF pages.'}>
                        <ChipRadio
                          label="Frame for"
                          value={edit.draft.kind}
                          onChange={(k) => {
                            /* Choosing what the new frame is for is not an edit to lose: only its content is. The
                               other kind starts from its own blank layout. */
                            setEdit((e) => {
                              if (!e || e.draft.kind === k) return e;
                              const sections = blankSections(k);
                              return { ...e, draft: { ...e.draft, kind: k, sections }, initial: { ...e.initial, kind: k, sections } };
                            });
                            setKindState(k);
                          }}
                          options={[
                            { id: 'report', label: 'Report templates' },
                            { id: 'email', label: 'Email templates' },
                          ]}
                        />
                      </Field>
                    )}
                    <div className={cn('grid grid-cols-1 items-start gap-3', email ? '@lg/tw:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]' : '@lg/tw:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]')}>
                      <Field label="Name" hint={nameError && edit.draft.name ? <span className="text-bad">{nameError}</span> : undefined}>
                        <Input value={edit.draft.name} autoFocus={edit.isNew} onChange={(e) => set({ name: e.target.value })} />
                      </Field>
                      <Field label="Purpose">
                        <Input value={edit.draft.note} placeholder="Optional" onChange={(e) => set({ note: e.target.value })} />
                      </Field>
                      {!email && (
                      <div className="@lg/tw:pt-[26px]">
                        <FrameLook
                          style={edit.draft.style}
                          isDefault={lookIsDefault}
                          problem={lookError}
                          onChange={(style) => set({ style })}
                          onReset={() => set({ style: DEFAULT_REPORT_STYLE, sections: edit.draft.sections.map(withoutStyle) })}
                        />
                      </div>
                      )}
                    </div>
                    {lookError && <span className="text-xs leading-5 text-bad">{lookError}</span>}
                  </div>
                  {email ? (
                    <Field label="Email" hint={emptyError ? <span className="text-bad">{emptyError}</span> : 'Select a block to move, delete or set it. Select the header band for its colours and logo.'}>
                      <div className="flex flex-col gap-3">
                        {samplePicker}
                        <FrameComposer frame={edit.draft} sample={previewTpl} inc={inc} customer={customer} onChange={set} />
                      </div>
                    </Field>
                  ) : (
                  <Field label={`Sections · ${edit.draft.sections.length}`} hint={emptyError ? <span className="text-bad">{emptyError}</span> : undefined}>
                    <div className="flex flex-col gap-3">
                      {edit.draft.sections.map((section, si) => (
                        <section key={section.id} className="@container/sec flex flex-col gap-2.5 rounded-lg border bg-card/40 p-3" aria-label={`Section ${si + 1}`}>
                          <div className={SEC_GRID}>
                            <span className="self-center text-xs text-muted-foreground">Section {si + 1}</span>
                            <Input
                              className={cn(NAME_CELL, 'h-8 font-medium')}
                              aria-label={`Title of section ${si + 1}`}
                              placeholder="Section title"
                              value={section.title}
                              onChange={(e) => setSection(section.id, { title: e.target.value })}
                            />
                            <div className={cn(THIRD_CELL, 'self-center')}>
                              <SectionLook
                                name={section.title || `section ${si + 1}`}
                                section={section}
                                frameStyle={edit.draft.style.section}
                                onReset={() => setSections(edit.draft.sections.map((s) => (s.id === section.id ? withoutStyle(s) : s)))}
                                onChange={(style) => setSection(section.id, { style })}
                              />
                            </div>
                            <div className={TOOLS_CELL}>
                              <RowTools
                                name={section.title || `section ${si + 1}`}
                                i={si}
                                count={edit.draft.sections.length}
                                onMove={(by) => setSections(move(edit.draft.sections, si, by))}
                                onRemove={() => setSections(edit.draft.sections.filter((s) => s.id !== section.id))}
                              />
                            </div>
                          </div>
                          {section.slots.length > 0 && (
                            <div className="flex flex-col border-y">
                              {/* Column names, for the wide layout only: in a narrow card the cells stack. The empty cell holds the tools' width. */}
                              <div aria-hidden className={cn(SEC_GRID, 'hidden py-1.5 text-[11px] text-muted-foreground @lg/sec:grid')}>
                                <span>Slot</span>
                                <span className="col-span-2">Layout</span>
                                <span className="w-24 pointer-coarse:w-[132px]" />
                              </div>
                              {section.slots.map((slot, i) => (
                                <div key={slot.id} className={cn(SEC_GRID, 'items-center border-t py-2')}>
                                  <KindBadge kind={slot.kind} />
                                  {slot.kind === 'text' ? (
                                    <div className={SLOT_CELL}>
                                      <ChipRadio
                                        label={`Columns in ${slot.name}`}
                                        small
                                        className="flex-nowrap"
                                        value={String(slot.columns ?? 1) as '1' | '2'}
                                        onChange={(v) => setSlot(section, slot.id, { columns: v === '2' ? 2 : 1 })}
                                        options={[
                                          { id: '1', label: '1 column' },
                                          { id: '2', label: '2 columns' },
                                        ]}
                                      />
                                    </div>
                                  ) : slot.kind === 'table' ? (
                                    <div className={cn(SLOT_CELL, 'flex items-center gap-2')}>
                                      <span className={NOTE}>Columns</span>
                                      <NumberField
                                        label={`Columns in ${slot.name}`}
                                        value={slot.columns}
                                        min={TABLE_COLUMNS.min}
                                        max={TABLE_COLUMNS.max}
                                        step={1}
                                        placeholder="All"
                                        onChange={(columns) => setSlot(section, slot.id, { columns })}
                                        onClear={() => setSlot(section, slot.id, { columns: undefined })}
                                      />
                                    </div>
                                  ) : LAYOUT_NOTE[slot.kind] ? (
                                    <span className={cn(SLOT_CELL, NOTE)}>{LAYOUT_NOTE[slot.kind]}</span>
                                  ) : (
                                    <span className={cn(SLOT_CELL, NOTE, 'hidden @lg/sec:block')}>Full width</span>
                                  )}
                                  <div className={TOOLS_CELL}>
                                    <RowTools
                                      name={slot.name || 'slot'}
                                      i={i}
                                      count={section.slots.length}
                                      onMove={(by) => setSection(section.id, { slots: move(section.slots, i, by) })}
                                      onRemove={() => setSection(section.id, { slots: section.slots.filter((x) => x.id !== slot.id) })}
                                    />
                                  </div>
                                  {slot.kind === 'fixed' && (
                                    <div className="col-span-2 flex flex-col gap-1 @lg/sec:col-start-2">
                                      <Textarea
                                        rows={6}
                                        className={TEXT_BOX}
                                        aria-label={`Text of ${slot.name}`}
                                        value={slot.text ?? ''}
                                        onChange={(e) => setSlot(section, slot.id, { text: e.target.value })}
                                      />
                                      <span className={NOTE}>Case data: {PLACEHOLDERS.map((p) => `{{${p.key}}}`).join(' ')}</span>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                          <div className={SEC_GRID} role="group" aria-label={`Add a slot to ${section.title || `section ${si + 1}`}`}>
                            <span className={cn(NOTE, 'self-center')}>Add slot</span>
                            <div className="col-span-2 flex flex-wrap items-center gap-1.5 @lg/sec:col-span-3">
                              {KINDS.map((k) => (
                                <Button
                                  key={k}
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  title={KIND_HINT[k]}
                                  className={cn(DASHED, 'h-[26px] rounded-full pr-2.5 pl-2 font-normal text-ink-2 hover:border-brand hover:text-brand')}
                                  onClick={() => addSlot(section, k)}
                                >
                                  <Plus size={12} strokeWidth={2} />
                                  {TYPE_LABEL[k]}
                                </Button>
                              ))}
                            </div>
                          </div>
                        </section>
                      ))}
                      <div>
                        <Button type="button" variant="outline" size="sm" onClick={() => setSections([...edit.draft.sections, { id: uid('sec'), title: '', slots: [] }])}>
                          <Plus {...ICON_SM} className="text-muted-foreground" />
                          Add section
                        </Button>
                      </div>
                    </div>
                  </Field>
                  )}
                </FieldGroup>
                {!email && (
                  <div className="tw-edit-preview" aria-live="polite">
                    {samplePicker}
                    {preview}
                  </div>
                )}
              </div>
            ) : (
              <>
                {samplePicker && <div className="tw-context border-b px-4 pb-3.5">{samplePicker}</div>}
                <div className={cn('tw-body', !samplePicker && 'border-t pt-4!')}>{preview}</div>
              </>
            )}
          </Card>

          <Card variant="pane" role="region" aria-label="List of frames" className="tl gap-0 border-l py-0 max-[900px]:border-b max-[900px]:border-l-0">
            <div className="tl-tools flex flex-col gap-2 border-b px-4 pt-4 pb-3">
              <InputGroup className="pointer-coarse:min-h-11">
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput value={query} placeholder="Search frames and templates" aria-label="Search frames" onChange={(e) => setQuery(e.target.value)} />
                {query && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setQuery('')}>
                      <X />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <Segmented
                label="Show frames for"
                className="[&_[data-slot=tabs-list]]:w-full [&_[data-slot=tabs-trigger]]:flex-1 [&_[data-slot=tabs-trigger]]:px-2"
                value={kind}
                onChange={setKind}
                options={[
                  { id: 'report', label: `Report ${framesFor('report', frames).length}` },
                  { id: 'email', label: `Email ${framesFor('email', frames).length}` },
                ]}
              />
              <div className="flex items-center gap-2">
                <span className={NOTE}>{q ? `Showing ${list.length} of ${ofKind.length}` : plural(ofKind.length, `${kind} frame`)}</span>
                {canManage && (
                  <Button variant="outline" size="sm" className="ml-auto" onClick={() => start(blankFrame(kind, me.name), true)}>
                    <Plus {...ICON_SM} className="text-muted-foreground" />
                    Create frame
                  </Button>
                )}
              </div>
            </div>
            <ItemGroup className={cn('tl-list gap-2 p-4', list.length === 0 && 'flex-none pb-0')}>
              {edit?.isNew && (
                <Item role="listitem" variant="outline" className="picked flex-col items-start gap-2 rounded-lg border-picked bg-picked p-3">
                  <ItemTitle className="flex-wrap gap-2 [overflow-wrap:anywhere]">
                    {edit.draft.name.trim() || 'New frame'}
                    <Pill tone="amber">Draft</Pill>
                  </ItemTitle>
                </Item>
              )}
              {list.map((f) => {
                const active = !edit?.isNew && (edit ? edit.initial.id === f.id : shown.id === f.id);
                const on = usedBy(f);
                return (
                  <Item key={f.id} role="listitem" variant="outline" className={cn('flex-col flex-nowrap items-stretch gap-2 rounded-lg bg-card p-3 hover:bg-surface-2', active && 'picked border-picked bg-picked hover:bg-picked')}>
                    <button className="group/select flex w-full flex-col items-start gap-0.5 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-pressed={active} onClick={() => select(f.id)}>
                      <span className="inline-flex flex-wrap items-center gap-2 font-medium [overflow-wrap:anywhere] group-hover/select:text-brand">
                        {f.name}
                        {f.builtIn && <Pill tone="gray">Default</Pill>}
                      </span>
                      {f.note && <span className="text-[13px] leading-5 text-ink-2">{f.note}</span>}
                    </button>
                    <span className="text-[13px] leading-5 text-ink-2">{f.kind === 'email' ? f.sections.flatMap((s) => s.slots.map((x) => x.name || BLOCK_LABEL[x.kind])).join(' · ') : f.sections.map((s) => s.title).join(' · ')}</span>
                    <span className={NOTE}>
                      {on.length ? `Used by ${plural(on.length, `${f.kind} template`)}` : 'No templates yet'} · Last edited {fmtDate(f.updatedAt)} · {f.updatedBy}
                    </span>
                  </Item>
                );
              })}
            </ItemGroup>
            {list.length === 0 && (
              <EmptyState title="No frames found" className="px-4 py-6">
                <Button variant="link" size="inline" onClick={() => setQuery('')}>
                  Clear search
                </Button>
              </EmptyState>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* A template's frame and how many fields it puts on it, for the template list. */
export function frameSummary(report: Template, frame: ReportFrame) {
  const n = new Set(frame.sections.flatMap((s) => s.slots.flatMap((slot) => placedIn(report, slot)))).size;
  return `${frame.name} · ${plural(n, 'field')}`;
}
