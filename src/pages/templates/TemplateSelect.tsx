import { useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { plural } from '../../lib';
import { useStore } from '../../store';
import { frameOf } from '../../templates';
import type { Template, TemplateKind } from '../../types';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/* How many things send with each template: Auto Incident Policy rules (Site and default) for a report,
   customers that picked it for an email. A template nothing sends with is not in use, apart from the Default. */
export function useTemplateUse() {
  const { policies, policyDefaults, customers } = useStore();
  return useMemo(() => {
    const use = new Map<string, number>();
    const add = (id: string | null) => id && use.set(id, (use.get(id) ?? 0) + 1);
    for (const r of [...policies, ...policyDefaults]) if (r.action !== 'ignore') add(r.templateId);
    for (const c of customers) add(c.emailTemplateId);
    return use;
  }, [policies, policyDefaults, customers]);
}

/* "11 policies" for a report, "2 customers" for an email. */
export const usageText = (t: Template, n: number) => (t.kind === 'report' ? plural(n, 'policy', 'policies') : plural(n, 'customer'));

export const byName = (a: Template, b: Template) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' });

/* Plain "contains" over name, purpose and frame, the same as the search on the Templates page, instead of
   cmdk's fuzzy match, which lets loosely related names in at this size. */
const NONE = '(none)';
const contains = (_value: string, search: string, keywords?: string[]) => ((keywords ?? []).join(' ').toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0);

/* One template out of the whole library. A native select stops working past a few dozen options, so this is
   a button that opens a search over every template of the kind: the ones in use first, with how many send
   with each, then the rest. `mark` labels one row, such as the template picked automatically for this case.
   `only` narrows the list (the templates on one frame); `none` adds a first row for no template, as value "".
   With no `kind` it lists both kinds, as a frame's templates are. */
export function TemplateSelect({
  kind,
  value,
  onChange,
  label,
  mark,
  only,
  none,
  className,
}: {
  kind?: TemplateKind;
  value: string;
  onChange: (id: string) => void;
  label: string;
  mark?: { id: string; text: string };
  only?: (t: Template) => boolean;
  none?: string;
  className?: string;
}) {
  const { templates, frames } = useStore();
  const use = useTemplateUse();
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const list = templates.filter((t) => (!kind || t.kind === kind) && (!only || only(t)));
  const chosen = list.find((t) => t.id === value);
  const inUse = (t: Template) => t.builtIn || (use.get(t.id) ?? 0) > 0;
  const used = list.filter(inUse).sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || byName(a, b));
  const unused = list.filter((t) => !inUse(t)).sort(byName);

  const row = (t: Template) => {
    const n = use.get(t.id) ?? 0;
    return (
      <CommandItem
        key={t.id}
        value={t.id}
        keywords={[t.name, t.note, frameOf(t, frames).name]}
        className="gap-2 pointer-coarse:min-h-11"
        onSelect={() => {
          onChange(t.id);
          setOpen(false);
        }}
      >
        <Check className={cn('size-4 flex-none text-foreground', t.id === value ? 'opacity-100' : 'opacity-0')} />
        <span className="min-w-0 flex-1 truncate">{t.name}</span>
        {!kind && <span className="flex-none text-xs text-muted-foreground">{t.kind === 'email' ? 'Email' : 'Report'}</span>}
        {mark?.id === t.id && <span className="flex-none text-xs text-muted-foreground">{mark.text}</span>}
        {n > 0 && <span className="flex-none text-xs text-muted-foreground tabular-nums">{usageText(t, n)}</span>}
      </CommandItem>
    );
  };

  return (
    /* Modal, so the list scrolls with the wheel when it opens inside a sheet. */
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label={`${label}: ${chosen?.name ?? none ?? 'none'}`} className={cn('w-full justify-between gap-2 font-normal pointer-coarse:min-h-11', className)}>
          <span className="min-w-0 truncate">{chosen?.name ?? none ?? 'Pick a template'}</span>
          {mark && mark.id === value && <span className="ml-auto flex-none text-xs text-muted-foreground">{mark.text}</span>}
          <ChevronsUpDown className={cn('flex-none text-muted-foreground', !(mark && mark.id === value) && 'ml-auto')} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-[min(340px,calc(100vw-32px))] p-0"
        onOpenAutoFocus={() => requestAnimationFrame(() => listRef.current?.querySelector('[data-selected=true]')?.scrollIntoView({ block: 'nearest' }))}
      >
        <Command filter={contains} defaultValue={value || NONE} label={label}>
          <CommandInput placeholder={`Search ${plural(list.length, 'template')}`} />
          <CommandList ref={listRef} className="max-h-[min(340px,50vh)]">
            <CommandEmpty>No templates match</CommandEmpty>
            {none && (
              <CommandGroup>
                <CommandItem
                  value={NONE}
                  keywords={[none]}
                  className="gap-2 pointer-coarse:min-h-11"
                  onSelect={() => {
                    onChange('');
                    setOpen(false);
                  }}
                >
                  <Check className={cn('size-4 flex-none text-foreground', !value ? 'opacity-100' : 'opacity-0')} />
                  {none}
                </CommandItem>
              </CommandGroup>
            )}
            {used.length > 0 && <CommandGroup heading={`In use · ${used.length}`}>{used.map(row)}</CommandGroup>}
            {unused.length > 0 && <CommandGroup heading={`Not in use · ${unused.length}`}>{unused.map(row)}</CommandGroup>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
