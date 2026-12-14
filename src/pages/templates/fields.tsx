import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { DICT_GROUPS, FIELD_LABEL, fieldName, placedIn } from '../../templates';
import { ICON_SM } from '../../ui';
import type { DictType, FrameSlot, ReportFrame, Template } from '../../types';
import { DASHED, NOTE } from './parts';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';

/* The pieces both template editors fill a frame with: the report's slot list and the email composer. */

export function move<T>(list: T[], i: number, by: -1 | 1) {
  const next = [...list];
  [next[i], next[i + by]] = [next[i + by], next[i]];
  return next;
}

/* Up, down and remove for one row of a list. */
export function RowTools({ name, i, count, onMove, onRemove, disabled }: { name: string; i: number; count: number; onMove: (by: -1 | 1) => void; onRemove: () => void; disabled?: boolean }) {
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

/* The dashed round button that opens a menu of fields. */
export const ADD_CHIP = cn(DASHED, 'h-[26px] rounded-full pr-2.5 pl-2 font-normal text-ink-2 hover:border-brand hover:text-brand');

/* The fields a text can name, grouped as in the dictionary: a slot's text takes short values and paragraphs, never
   tables; an email subject is one line, so short values only. */
const fieldsOf = (types: DictType[]) => DICT_GROUPS.map((g) => ({ ...g, items: g.items.filter((f) => types.includes(f.type)) })).filter((g) => g.items.length);
export const TEXT_FIELDS = fieldsOf(['text', 'longtext']);
export const SUBJECT_FIELDS = fieldsOf(['text']);

/* Puts a field's {{key}} where the cursor is in a text box, and leaves the cursor after it. */
export function insertAt(box: HTMLInputElement | HTMLTextAreaElement | null, value: string, key: string, max: number, onChange: (next: string) => void) {
  const at = box?.selectionStart ?? value.length;
  const end = box?.selectionEnd ?? at;
  const token = `{{${key}}}`;
  onChange((value.slice(0, at) + token + value.slice(end)).slice(0, max));
  requestAnimationFrame(() => {
    box?.focus();
    box?.setSelectionRange(at + token.length, at + token.length);
  });
}

/* The dashed "Insert field" chip: a menu of dictionary fields, grouped, each put in as its {{key}}. */
export function InsertField({ groups, onInsert, className }: { groups: ReturnType<typeof fieldsOf>; onInsert: (key: string) => void; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="xs" className={cn(ADD_CHIP, className)}>
          <Plus size={12} strokeWidth={2} />
          Insert field
          <ChevronDown size={12} strokeWidth={2} className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-auto" onCloseAutoFocus={(e) => e.preventDefault()}>
        {groups.map((g, gi) => (
          <div key={g.title}>
            {gi > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs text-muted-foreground">{g.title}</DropdownMenuLabel>
            {g.items.map((f) => (
              <DropdownMenuItem key={f.key} onSelect={() => onInsert(f.key)}>
                <span className="flex min-w-0 flex-col">
                  <span>{f.label}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{`{{${f.key}}}`}</span>
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* A key facts or table slot's fields, and setting them: none leaves the slot out of the template's placements. */
function slotFields(draft: Template, slot: FrameSlot, onChange: (patch: Partial<Template>) => void) {
  const keys = placedIn(draft, slot);
  const set = (next: string[]) => {
    const placements = { ...draft.placements, [slot.id]: next };
    if (!next.length) delete placements[slot.id];
    onChange({ placements });
  };
  return { keys, set };
}

/* Add field: the dictionary's fields of the slot's type, a text slot several in order, a table slot one, so picking
   another table replaces it. A field already in another slot says so, and may sit in both. */
export function FieldMenu({ draft, frame, slot, onChange, className }: { draft: Template; frame: ReportFrame; slot: FrameSlot; onChange: (patch: Partial<Template>) => void; className?: string }) {
  const { keys, set } = slotFields(draft, slot, onChange);
  const table = slot.kind === 'table';
  const names = new Map(frame.sections.flatMap((s) => s.slots).map((x) => [x.id, x.name]));
  const elsewhere = (key: string) =>
    Object.entries(draft.placements ?? {})
      .filter(([id, placed]) => id !== slot.id && placed.includes(key) && names.get(id))
      .map(([id]) => names.get(id));
  const toggle = (key: string, checked: boolean) => set(checked ? (table ? [key] : [...keys, key]) : keys.filter((k) => k !== key));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="xs" className={cn(ADD_CHIP, className)}>
          <Plus size={12} strokeWidth={2} />
          {table && keys.length ? 'Change field' : 'Add field'}
          <ChevronDown size={12} strokeWidth={2} className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-auto">
        {fieldsOf([slot.kind as DictType]).map((g, gi) => (
          <div key={g.title}>
            {gi > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs text-muted-foreground">{g.title}</DropdownMenuLabel>
            {g.items.map((f) => {
              const other = elsewhere(f.key);
              return (
                <DropdownMenuCheckboxItem key={f.key} checked={keys.includes(f.key)} onSelect={(e) => !table && e.preventDefault()} onCheckedChange={(checked) => toggle(f.key, checked)}>
                  <span className="flex min-w-0 flex-col">
                    <span>{f.label}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{`{{${f.key}}}`}</span>
                    {other.length > 0 && <span className="text-[11px] text-muted-foreground">Also in {other.join(', ')}</span>}
                  </span>
                </DropdownMenuCheckboxItem>
              );
            })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* The fields in a key facts or table slot, in order: the name each shows (the dictionary's unless typed), moved or
   taken out. Nothing when the slot has none. */
export function FieldRows({ draft, slot, onChange }: { draft: Template; slot: FrameSlot; onChange: (patch: Partial<Template>) => void }) {
  const { keys, set } = slotFields(draft, slot, onChange);
  const setLabel = (key: string, value: string) => {
    const next = { ...draft.fieldLabels, [key]: value };
    if (!value) delete next[key];
    onChange({ fieldLabels: next });
  };
  if (!keys.length) return null;
  return (
    <ol className="flex flex-col divide-y rounded-md border bg-card" aria-label={`Fields in ${slot.name}, in order`}>
      {keys.map((key, i) => (
        <li key={key} className="flex min-h-10 items-center gap-2 py-1 pr-1 pl-2.5">
          <span className="w-5 flex-none text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
          <Input
            className="h-8 min-w-0 flex-1 dark:bg-transparent"
            aria-label={`Name shown for ${FIELD_LABEL[key]}`}
            value={draft.fieldLabels?.[key] ?? ''}
            placeholder={FIELD_LABEL[key]}
            onChange={(e) => setLabel(key, e.target.value)}
          />
          {draft.fieldLabels?.[key] && <span className={cn(NOTE, 'hidden truncate @md/tw:inline')}>{FIELD_LABEL[key]}</span>}
          <RowTools name={fieldName(draft, key)} i={i} count={keys.length} onMove={(by) => set(move(keys, i, by))} onRemove={() => set(keys.filter((k) => k !== key))} />
        </li>
      ))}
    </ol>
  );
}
