import { useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Check, Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { fmtDate, plural } from '../../lib';
import { useStore } from '../../store';
import { DICT_GROUPS, FIELD_LABEL, fieldName, frameOf, placedIn, PLACEHOLDERS, TemplatePreview, templatesUsingSlots, TYPE_LABEL } from '../../templates';
import { EmptyState, Field, ICON_SM, Pill } from '../../ui';
import type { FrameSection, FrameSlot, ReportFrame, SlotKind, Template } from '../../types';
import { ChipRadio, DASHED, NOTE, sampleCase, TILE_CHIP } from './parts';
import { cn } from '@/components/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Item, ItemGroup, ItemTitle } from '@/components/ui/item';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const KINDS: SlotKind[] = ['text', 'longtext', 'table', 'fixed'];
const KIND_HINT: Record<SlotKind, string> = {
  text: 'Label and value on one row, in 1 or 2 columns',
  longtext: 'A label, then a paragraph',
  table: 'Rows with a header',
  fixed: 'Text typed here, the same in every report',
};

function move<T>(list: T[], i: number, by: -1 | 1) {
  const next = [...list];
  [next[i], next[i + by]] = [next[i + by], next[i]];
  return next;
}

/* Up, down and remove for one row of a list. */
function RowTools({ name, i, count, onMove, onRemove, disabled }: { name: string; i: number; count: number; onMove: (by: -1 | 1) => void; onRemove: () => void; disabled?: boolean }) {
  return (
    <span className="ml-auto inline-flex flex-none items-center">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} up`} disabled={disabled || i === 0} onClick={() => onMove(-1)}>
        <ArrowUp {...ICON_SM} />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} down`} disabled={disabled || i === count - 1} onClick={() => onMove(1)}>
        <ArrowDown {...ICON_SM} />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-bad" aria-label={`Remove ${name}`} disabled={disabled} onClick={onRemove}>
        <Trash2 {...ICON_SM} />
      </Button>
    </span>
  );
}

function KindBadge({ kind }: { kind: SlotKind }) {
  return (
    <Badge variant="outline" className={cn('h-6 flex-none rounded-md px-1.5 text-[11px] font-normal text-ink-2', kind === 'fixed' && DASHED)}>
      {TYPE_LABEL[kind]}
    </Badge>
  );
}

/* ---------- Template side: put case fields into the frame's slots ---------- */

/* Every slot of the frame, section by section. Each slot lists its fields in order, with a menu to add fields
   of its type; a field already elsewhere says so in the menu, and may sit in more than one slot. */
export function PlacementEditor({ draft, frame, onChange, error }: { draft: Template; frame: ReportFrame; onChange: (patch: Partial<Template>) => void; error: string | null }) {
  const placements = draft.placements ?? {};
  const slotName = (id: string) => frame.sections.flatMap((s) => s.slots).find((x) => x.id === id)?.name ?? '';
  const setSlot = (slot: FrameSlot, keys: string[]) => {
    const next = { ...placements, [slot.id]: keys };
    if (!keys.length) delete next[slot.id];
    onChange({ placements: next });
  };
  const elsewhere = (key: string, slot: FrameSlot) =>
    Object.entries(placements)
      .filter(([id, keys]) => id !== slot.id && keys.includes(key) && slotName(id))
      .map(([id]) => slotName(id));
  const setLabel = (key: string, value: string) => {
    const next = { ...draft.fieldLabels, [key]: value };
    if (!value) delete next[key];
    onChange({ fieldLabels: next });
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
                  <span className={cn(NOTE, 'line-clamp-2')}>{slot.text || 'Empty'} · set in the frame</span>
                </div>
              );
            const keys = placedIn(draft, slot);
            const options = DICT_GROUPS.map((g) => ({ ...g, items: g.items.filter((f) => f.type === slot.kind) })).filter((g) => g.items.length);
            return (
              <div key={slot.id} className="flex flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <KindBadge kind={slot.kind} />
                  <span className="text-[13px] font-medium">{slot.name}</span>
                  {slot.kind === 'text' && <span className={NOTE}>{slot.columns === 2 ? '2 columns' : '1 column'}</span>}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="outline" size="xs" className={cn(DASHED, 'ml-auto h-[26px] rounded-full pr-2.5 pl-2 font-normal text-ink-2 hover:border-brand hover:text-brand')}>
                        <Plus size={12} strokeWidth={2} />
                        Add field
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-auto">
                      {options.map((g, gi) => (
                        <div key={g.title}>
                          {gi > 0 && <DropdownMenuSeparator />}
                          <DropdownMenuLabel className="text-xs text-muted-foreground">{g.title}</DropdownMenuLabel>
                          {g.items.map((f) => {
                            const on = keys.includes(f.key);
                            const other = elsewhere(f.key, slot);
                            return (
                              <DropdownMenuCheckboxItem
                                key={f.key}
                                checked={on}
                                onSelect={(e) => e.preventDefault()}
                                onCheckedChange={(checked) => setSlot(slot, checked ? [...keys, f.key] : keys.filter((k) => k !== f.key))}
                              >
                                <span className="flex min-w-0 flex-col">
                                  <span>{f.label}</span>
                                  {other.length > 0 && <span className="text-[11px] text-muted-foreground">Also in {other.join(', ')}</span>}
                                </span>
                              </DropdownMenuCheckboxItem>
                            );
                          })}
                        </div>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                {keys.length ? (
                  <ol className="flex flex-col divide-y rounded-md border" aria-label={`Fields in ${slot.name}, in order`}>
                    {keys.map((key, i) => (
                      <li key={key} className="flex min-h-10 items-center gap-2 py-1 pr-1 pl-2.5">
                        <span className="w-5 flex-none text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
                        <Input
                          className="h-8 min-w-0 flex-1"
                          aria-label={`Name shown for ${FIELD_LABEL[key]}`}
                          value={draft.fieldLabels?.[key] ?? ''}
                          placeholder={FIELD_LABEL[key]}
                          onChange={(e) => setLabel(key, e.target.value)}
                        />
                        {draft.fieldLabels?.[key] && <span className={cn(NOTE, 'hidden truncate @md/tw:inline')}>{FIELD_LABEL[key]}</span>}
                        <RowTools name={fieldName(draft, key)} i={i} count={keys.length} onMove={(by) => setSlot(slot, move(keys, i, by))} onRemove={() => setSlot(slot, keys.filter((k) => k !== key))} />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className={NOTE}>No fields yet. The report leaves this slot out.</p>
                )}
              </div>
            );
          })}
        </section>
      ))}
      <p className={NOTE}>A name you type replaces the field's name in this template only. Leave it empty to use the dictionary's name.</p>
    </div>
  );
}

/* ---------- Frames: the layouts report templates are built on ---------- */

interface Editing {
  draft: ReportFrame;
  initial: ReportFrame;
  isNew: boolean;
}

const blankFrame = (by: string): ReportFrame => ({
  id: uid('frm'),
  name: '',
  note: '',
  builtIn: false,
  sections: [{ id: uid('sec'), title: 'Summary', slots: [{ id: uid('slot'), kind: 'text', name: 'Key facts', columns: 2 }] }],
  updatedAt: Date.now(),
  updatedBy: by,
});

/* A copy with new ids throughout, so its slots never share placements with the original. */
const copyFrame = (f: ReportFrame, by: string): ReportFrame => ({
  ...f,
  id: uid('frm'),
  name: `${f.name} copy`,
  builtIn: false,
  sections: f.sections.map((s) => ({ ...s, id: uid('sec'), slots: s.slots.map((x) => ({ ...x, id: uid('slot') })) })),
  updatedAt: Date.now(),
  updatedBy: by,
});

/* Slots of the saved frame that the draft removes or turns into another type: the fields templates put there go. */
function cutSlots(initial: ReportFrame, draft: ReportFrame) {
  const now = new Map(draft.sections.flatMap((s) => s.slots).map((x) => [x.id, x.kind]));
  return initial.sections.flatMap((s) => s.slots).filter((x) => x.kind !== 'fixed' && now.get(x.id) !== x.kind).map((x) => x.id);
}

export function FramesView() {
  const { frames, templates, customers, incidents, saveFrame, removeFrame, toast, me, can } = useStore();
  const canManage = can('templates', 'manage');
  const [picked, setPicked] = useState(frames[0].id);
  const [edit, setEdit] = useState<Editing | null>(null);
  const [query, setQuery] = useState('');
  const [customerId, setCustomerId] = useState(customers[0].id);
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ run: () => void } | null>(null);

  const shown = frames.find((f) => f.id === picked) ?? frames[0];
  const frame = edit?.draft ?? shown;
  const usedBy = (f: ReportFrame) => templates.filter((t) => t.kind === 'report' && frameOf(t, frames).id === f.id);
  const users = usedBy(edit?.initial ?? shown);
  const dirty = !!edit && JSON.stringify(edit.draft) !== JSON.stringify(edit.initial);
  const cut = edit && !edit.isNew ? templatesUsingSlots(templates, edit.initial.id, cutSlots(edit.initial, edit.draft)) : [];

  const nameClash = !!edit && frames.some((f) => f.id !== edit.draft.id && f.name.trim() === edit.draft.name.trim());
  const nameError = !edit ? null : !edit.draft.name.trim() ? 'Enter a name.' : nameClash ? 'A frame with this name already exists.' : null;
  const emptyError = !edit ? null : !edit.draft.sections.length ? 'Add at least 1 section.' : edit.draft.sections.some((s) => !s.title.trim()) ? 'Give every section a title.' : null;
  const canSave = !!edit && (edit.isNew || dirty) && !nameError && !emptyError;

  /* Preview with one of the templates on this frame, so the slots show real fields, or with none to see the bare layout. */
  const sample = (sampleId && users.find((t) => t.id === sampleId)) || null;
  const customer = customers.find((c) => c.id === customerId) ?? customers[0];
  const inc = sampleCase(incidents, customer, null);
  const previewTpl: Template = sample ?? { id: 'frame-preview', kind: 'report', name: frame.name, builtIn: false, note: '', heading: frame.name || 'New frame', placements: {}, updatedAt: 0, updatedBy: '' };

  const q = query.trim().toLowerCase();
  const list = frames.filter((f) => !q || [f.name, f.note, ...usedBy(f).map((t) => t.name)].join(' ').toLowerCase().includes(q));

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
    setPicked(frames.find((x) => x.builtIn)?.id ?? frames[0].id);
    toast(`Deleted ${f.name}`, () => saveFrame(f));
  };

  const set = (patch: Partial<ReportFrame>) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...patch } } : e));
  const setSections = (sections: FrameSection[]) => set({ sections });
  const setSection = (id: string, patch: Partial<FrameSection>) => edit && setSections(edit.draft.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const setSlot = (section: FrameSection, id: string, patch: Partial<FrameSlot>) => setSection(section.id, { slots: section.slots.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const addSlot = (section: FrameSection, kind: SlotKind) =>
    setSection(section.id, {
      slots: [...section.slots, { id: uid('slot'), kind, name: kind === 'fixed' ? 'Note' : TYPE_LABEL[kind], ...(kind === 'text' ? { columns: 2 as const } : {}), ...(kind === 'fixed' ? { text: '' } : {}) }],
    });

  const samplePicker = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={NOTE}>Data from</span>
        <ToggleGroup type="single" variant="outline" size="sm" spacing={1} rovingFocus={false} aria-label="Sample customer" className="flex-wrap" value={customer.id} onValueChange={(id) => id && setCustomerId(id)}>
          {customers.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id} aria-label={c.name} title={c.name} className={TILE_CHIP}>
              {c.code}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {users.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={NOTE}>Fields from</span>
          <ChipRadio
            label="Fields from template"
            small
            value={sample?.id ?? ''}
            onChange={(id) => setSampleId(id || null)}
            options={[{ id: '', label: 'No template, bare layout' }, ...users.map((t) => ({ id: t.id, label: t.name }))]}
          />
        </div>
      )}
    </div>
  );

  const preview = (
    <div className="paper">
      <TemplatePreview mail={null} report={previewTpl} inc={inc} customer={customer} frame={frame} outline />
    </div>
  );

  return (
    <div className="page">
      <div className="tpl">
        <div className="tpl-grid">
          <Card variant="pane" role="region" aria-label={edit ? 'Edit frame' : 'Frame'} className={cn('tw @container/tw gap-3.5 pt-4 pb-0', edit && 'shadow-[inset_0_2px_0_var(--accent)]')}>
            <CardHeader className="tw-head items-start gap-x-3 gap-y-1.5 @max-md/tw:has-data-[slot=card-action]:grid-cols-1">
              <CardTitle className="text-xl leading-7 [overflow-wrap:anywhere]">{edit ? (edit.isNew ? 'New frame' : `Edit ${edit.initial.name}`) : shown.name}</CardTitle>
              <CardDescription className="flex flex-col items-start gap-1.5">
                <span className="inline-flex flex-wrap gap-1.5">
                  {edit ? dirty && <Pill tone="amber">Unsaved</Pill> : shown.builtIn && <Pill tone="gray">Default</Pill>}
                  {!edit?.isNew && <Pill tone={users.length ? 'green' : 'gray'}>{users.length ? `Used by ${plural(users.length, 'template')}` : 'No templates yet'}</Pill>}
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
              <div className="tw-body tw-edit">
                <FieldGroup className="form flex min-w-0 flex-col gap-4">
                  {cut.length > 0 && (
                    <Alert variant="warning">
                      <AlertTriangle />
                      <AlertTitle>Fields will leave {plural(cut.length, 'template')}</AlertTitle>
                      <AlertDescription>
                        You removed or changed slots that hold fields in {cut.map((t) => t.name).join(', ')}. Saving takes those fields out of them.
                      </AlertDescription>
                    </Alert>
                  )}
                  <div className="form-2">
                    <Field label="Name" hint={nameError && edit.draft.name ? <span className="text-bad">{nameError}</span> : undefined}>
                      <Input value={edit.draft.name} autoFocus={edit.isNew} onChange={(e) => set({ name: e.target.value })} />
                    </Field>
                    <Field label="Purpose">
                      <Input value={edit.draft.note} placeholder="Optional" onChange={(e) => set({ note: e.target.value })} />
                    </Field>
                  </div>
                  <Field label={`Sections · ${edit.draft.sections.length}`} hint={emptyError ? <span className="text-bad">{emptyError}</span> : 'Top to bottom, as they appear in the report.'}>
                    <div className="flex flex-col gap-3">
                      {edit.draft.sections.map((section, si) => (
                        <section key={section.id} className="flex flex-col gap-2 rounded-lg border p-3" aria-label={`Section ${si + 1}`}>
                          <div className="flex items-center gap-2">
                            <span className="w-5 flex-none text-right font-mono text-xs text-muted-foreground">{si + 1}</span>
                            <Input className="h-8 flex-1 font-medium" aria-label={`Title of section ${si + 1}`} placeholder="Section title" value={section.title} onChange={(e) => setSection(section.id, { title: e.target.value })} />
                            <RowTools
                              name={section.title || `section ${si + 1}`}
                              i={si}
                              count={edit.draft.sections.length}
                              onMove={(by) => setSections(move(edit.draft.sections, si, by))}
                              onRemove={() => setSections(edit.draft.sections.filter((s) => s.id !== section.id))}
                            />
                          </div>
                          {section.slots.map((slot, i) => (
                            <div key={slot.id} className="ml-7 flex flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <KindBadge kind={slot.kind} />
                                <Input className="h-8 min-w-[120px] flex-1" aria-label="Slot name" value={slot.name} onChange={(e) => setSlot(section, slot.id, { name: e.target.value })} />
                                <RowTools
                                  name={slot.name || 'slot'}
                                  i={i}
                                  count={section.slots.length}
                                  onMove={(by) => setSection(section.id, { slots: move(section.slots, i, by) })}
                                  onRemove={() => setSection(section.id, { slots: section.slots.filter((x) => x.id !== slot.id) })}
                                />
                              </div>
                              {slot.kind === 'text' && (
                                <ChipRadio
                                  label={`Columns in ${slot.name}`}
                                  small
                                  value={String(slot.columns ?? 1) as '1' | '2'}
                                  onChange={(v) => setSlot(section, slot.id, { columns: v === '2' ? 2 : 1 })}
                                  options={[
                                    { id: '1', label: '1 column' },
                                    { id: '2', label: '2 columns' },
                                  ]}
                                />
                              )}
                              {slot.kind === 'fixed' && (
                                <>
                                  <Textarea rows={2} aria-label={`Text of ${slot.name}`} value={slot.text ?? ''} onChange={(e) => setSlot(section, slot.id, { text: e.target.value })} />
                                  <span className={NOTE}>Case data: {PLACEHOLDERS.map((p) => `{{${p.key}}}`).join(' ')}</span>
                                </>
                              )}
                              {slot.kind !== 'fixed' && slot.kind !== 'text' && <span className={NOTE}>{KIND_HINT[slot.kind]}. Templates pick the fields.</span>}
                            </div>
                          ))}
                          <div className="ml-7 flex flex-wrap items-center gap-1.5" role="group" aria-label={`Add a slot to ${section.title || `section ${si + 1}`}`}>
                            <span className={NOTE}>Add slot</span>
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
                </FieldGroup>
                <div className="tw-edit-preview" aria-live="polite">
                  {samplePicker}
                  {preview}
                </div>
              </div>
            ) : (
              <>
                <div className="tw-context flex flex-col gap-2.5 border-b px-4 pb-3.5">{samplePicker}</div>
                <div className="tw-body">
                  {preview}
                  <p className={NOTE}>Dashed lines mark slots a template fills; a report leaves out slots with nothing in them.</p>
                </div>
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
              <div className="flex items-center gap-2">
                <span className={NOTE}>{q ? `Showing ${list.length} of ${frames.length}` : plural(frames.length, 'frame')}</span>
                {canManage && (
                  <Button variant="outline" size="sm" className="ml-auto" onClick={() => start(blankFrame(me.name), true)}>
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
                    <span className="text-[13px] leading-5 text-ink-2">{f.sections.map((s) => s.title).join(' · ')}</span>
                    <span className={NOTE}>
                      {on.length ? `Used by ${on.map((t) => t.name).join(', ')}` : 'No templates yet'} · Last edited {fmtDate(f.updatedAt)} · {f.updatedBy}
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
