import { cloneElement, Fragment, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ChevronDown, Cpu, X } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { FieldDescription, FieldLabel, Field as FieldRoot, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Item, ItemContent } from '@/components/ui/item';
import { Kbd } from '@/components/ui/kbd';
import { NativeSelect } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { PopoverContent, Popover as PopoverRoot, PopoverTrigger } from '@/components/ui/popover';
import { SheetClose, SheetContent, SheetFooter, SheetHeader, Sheet as SheetRoot, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { TabsList, Tabs as TabsRoot, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Toaster } from '@/components/ui/sonner';
import { fmtClock, fmtMinutes, SEVERITY_LABEL, slaOf, slaRiskText, STATUS_LABEL } from './lib';
import type { Customer, Incident, Severity, Status } from './types';

/* The base controls are shadcn/ui (src/components/ui). This file holds the prototype's own
   pieces built from them, so every page asks for a tag, a menu or a sheet the same way. */

export const ICON = { size: 16, strokeWidth: 1.75 } as const;
export const ICON_SM = { size: 14, strokeWidth: 1.75 } as const;

/* A filter or toggle that is switched on: filled in the inverse of the page, like everything picked. */
export const ON = 'picked border-picked bg-picked text-foreground hover:bg-picked hover:text-foreground dark:border-picked dark:bg-picked dark:hover:bg-picked';

/* ---------- Tags: a coloured dot and a plain label ---------- */

export type Tone = 'red' | 'orange' | 'amber' | 'accent' | 'blue' | 'green' | 'gray';

/* Tinted fills, for icon tiles. Tags sit on no fill: the dot carries the colour, the word carries the meaning. */
export const TONE: Record<Tone, string> = {
  red: 'bg-bad-wash text-bad',
  orange: 'bg-[var(--orange-wash)] text-[var(--orange)]',
  amber: 'bg-warn-wash text-warn',
  accent: 'bg-brand-wash text-brand',
  blue: 'bg-info-wash text-info',
  green: 'bg-ok-wash text-ok',
  gray: 'bg-raised text-ink-2',
};

const DOT: Record<Tone, string> = {
  red: 'bg-bad',
  orange: 'bg-[var(--orange)]',
  amber: 'bg-warn',
  accent: 'bg-brand',
  blue: 'bg-info',
  green: 'bg-ok',
  gray: 'bg-ink-3',
};

function Tag({ dot, children, className, title }: { dot: string; children: ReactNode; className?: string; title?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-xs leading-5 font-medium whitespace-nowrap text-foreground', className)} title={title}>
      <span className={cn('size-2 flex-none rounded-full', dot)} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Pill({ tone, ...rest }: { tone: Tone; children: ReactNode; className?: string; title?: string }) {
  return <Tag dot={DOT[tone]} {...rest} />;
}

export const SEV_TONE: Record<Severity, Tone> = { critical: 'red', high: 'orange', medium: 'amber', low: 'gray' };

/* Severity dots take the severity palette of the runway and the charts, so a dot here matches the legend there. */
const SEV_DOT: Record<Severity, string> = {
  critical: 'bg-[var(--sev-critical)]',
  high: 'bg-[var(--sev-high)]',
  medium: 'bg-[var(--sev-medium)]',
  low: 'bg-[var(--sev-low)]',
};

export function SevTag({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <Tag dot={SEV_DOT[severity]} className={className}>
      {SEVERITY_LABEL[severity]}
    </Tag>
  );
}

const STATUS_TONE: Record<Status, Tone> = {
  new: 'red',
  investigating: 'blue',
  sent: 'accent',
  waiting: 'amber',
  closed: 'green',
};

export function StatusTag({ status, extra }: { status: Status; extra?: string }) {
  return (
    <Pill tone={STATUS_TONE[status]}>
      {STATUS_LABEL[status]}
      {extra ? ` · ${extra}` : ''}
    </Pill>
  );
}

/* A tinted square holding an icon: the case kind in a table row, the action in a dialog head. */
export function IconTile({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('icon-tile inline-flex size-9 flex-none items-center justify-center rounded-lg', TONE[tone], tone === 'gray' && 'text-ink-3', className)}>{children}</span>;
}

/* People are round, systems are square, so who did what reads at a glance. */
export function ActorMark({ actor, className }: { actor: string; className?: string }) {
  if (actor === 'System') {
    return (
      <Avatar className={cn('actor-mark size-7 rounded-lg', className)} aria-hidden="true">
        <AvatarFallback className="rounded-[inherit] bg-brand text-[var(--accent-ink)]">
          <Cpu {...ICON_SM} />
        </AvatarFallback>
      </Avatar>
    );
  }
  return <PersonAvatar name={actor} className={cn('actor-mark', className)} />;
}

function PersonAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar className={cn('size-7', className)} aria-hidden="true">
      <AvatarFallback className="bg-brand-wash text-xs font-medium text-brand">{name.charAt(0)}</AvatarFallback>
    </Avatar>
  );
}

/* A customer is named in words everywhere. Narrow tables, where the name will not fit, keep only the code (styles.css, .col-customer). */
export function TenantCell({ customer, sub }: { customer: Customer; sub?: ReactNode }) {
  return (
    <span className="tenant-cell" title={customer.name}>
      <span className="tenant-cell-code">{customer.code}</span>
      <span className="tenant-cell-text">
        <span className="truncate">{customer.name}</span>
        {sub && <span className="truncate text-xs leading-[18px] text-muted-foreground">{sub}</span>}
      </span>
    </span>
  );
}

export function Person({ name }: { name: string }) {
  return (
    <span className="person inline-flex items-center gap-2 text-ink-2">
      <PersonAvatar name={name} />
      <span className="person-name">{name}</span>
    </span>
  );
}

export function Keycap({ children }: { children: ReactNode }) {
  return <Kbd className="font-mono">{children}</Kbd>;
}

/* Time left, two lines with a bar, for table rows. Queue cards write the same time as a sentence instead. */
export function SlaCell({ inc, customer, now }: { inc: Incident; customer: Customer; now: number }) {
  const s = slaOf(inc, customer, now);
  if (s.phase === 'done') return <span className="muted">Closed</span>;
  const breached = s.remaining <= 0;
  const phase = s.phase === 'mttd' ? 'MTTD' : 'MTTR';
  return (
    <div className={`sla-cell level-${s.paused && !breached ? 'paused' : s.level}`} title={s.paused ? 'Paused while waiting for the customer' : `Target ${phase} ${fmtMinutes(s.target / 60000)}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="sla-time">
          {breached ? '+' : ''}
          {fmtClock(s.remaining)}
        </span>
        <span className="sla-phase">{s.paused ? 'Paused' : breached ? `over ${phase}` : phase}</span>
      </div>
      <Progress className="mt-1" value={breached ? 100 : Math.min(100, s.pct * 100)} indicatorClassName="bg-[var(--level-bar)]" aria-label={`${phase} time used`} />
    </div>
  );
}

/* ---------- Popover: shadcn Popover, opened by the element passed as trigger ---------- */

export function Popover({
  trigger,
  children,
  align = 'left',
  place = 'bottom',
  width,
}: {
  trigger: ReactElement;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'left' | 'right';
  place?: 'bottom' | 'top' | 'side';
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align={align === 'right' ? 'end' : 'start'}
        side={place === 'top' ? 'top' : place === 'side' ? 'right' : 'bottom'}
        className="max-h-(--radix-popover-content-available-height) overflow-auto p-1"
        style={width ? { width } : undefined}
      >
        {typeof children === 'function' ? children(close) : children}
      </PopoverContent>
    </PopoverRoot>
  );
}

/* Pick several values from a list: shadcn DropdownMenu with checkbox items, open until you leave it. */
export function MultiMenu({
  label,
  options,
  selected,
  onChange,
  align,
  title,
  head,
  menuClassName,
  named,
}: {
  label: string;
  options: { value: string; label: ReactNode; meta?: ReactNode }[];
  selected: string[];
  onChange: (values: string[]) => void;
  align?: 'left' | 'right';
  /* Hover text for a label too short to explain itself, such as "Level". */
  title?: string;
  /* A heading row over the options, for a menu whose rows carry columns. */
  head?: ReactNode;
  menuClassName?: string;
  /* With one option picked the button says which, where the row has room for a name. A long name gives way to its neighbours. */
  named?: boolean;
}) {
  const toggle = (value: string) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  const only = named && selected.length === 1 ? options.find((o) => o.value === selected[0]) : undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" title={title} className={cn(named && 'min-w-0 shrink', selected.length > 0 && ON)}>
          {only ? (
            <span className="truncate">
              <span className="sr-only">{label}: </span>
              {only.label}
            </span>
          ) : (
            label
          )}
          {!only && selected.length > 0 && <span className="font-mono text-xs">{selected.length}</span>}
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align === 'right' ? 'end' : 'start'} className={cn('w-60', menuClassName)}>
        {head}
        {options.map((o) => (
          <DropdownMenuCheckboxItem key={o.value} checked={selected.includes(o.value)} onCheckedChange={() => toggle(o.value)} onSelect={(e) => e.preventDefault()}>
            <span className="flex-1 truncate">{o.label}</span>
            {o.meta !== undefined && <span className="flex flex-none items-center gap-2 font-mono text-xs text-muted-foreground">{o.meta}</span>}
          </DropdownMenuCheckboxItem>
        ))}
        {selected.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange([])}>Clear</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------- Customer risk: two number columns on a menu row ---------- */

const RISK_COL = 'w-14 flex-none text-right text-xs';
const OPEN_COL = 'w-10 flex-none text-right text-xs';

/* The heading row over the columns. Its own words say what ticking a row does. */
export function RiskHead({ children }: { children: ReactNode }) {
  return (
    <DropdownMenuLabel inset className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
      <span className="flex-1">{children}</span>
      <span className={RISK_COL}>SLA risk</span>
      <span className={OPEN_COL}>Open</span>
    </DropdownMenuLabel>
  );
}

/* One customer's open cases under those headings: how many are over or near SLA, in the worse colour, then how many are open.
   The numbers count every open case of the customer, whatever view or filter is on. A screen reader gets them in words. */
export function RiskCells({ customer, open, now }: { customer: Customer; open: Incident[]; now: number }) {
  const levels = open.map((i) => slaOf(i, customer, now).level);
  const breached = levels.filter((l) => l === 'bad').length;
  const near = levels.filter((l) => l === 'warn').length;
  return (
    <>
      <span className={cn(RISK_COL, 'font-mono tabular-nums', breached ? 'text-bad' : near ? 'text-warn' : 'text-muted-foreground')} aria-hidden="true">
        {breached + near}
      </span>
      <span className={cn(OPEN_COL, 'font-mono text-muted-foreground tabular-nums')} aria-hidden="true">
        {open.length}
      </span>
      <span className="sr-only">{slaRiskText(breached, near, open.length)}</span>
    </>
  );
}

/* A layer holding unsaved input asks before it closes, from the X, the backdrop or Esc. */
function useDiscardGuard(dirty: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const keep = () => setAsking(false);
  /* Back to the field that was being filled in, once the question is gone. */
  useEffect(() => {
    if (asking || !back.current) return;
    back.current.focus();
    back.current = null;
  }, [asking]);
  const request = () => {
    if (asking) keep();
    else if (dirty) {
      back.current = document.activeElement as HTMLElement | null;
      setAsking(true);
    } else onClose();
  };
  return { asking, request, keep };
}

function DiscardBar({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <div className="flex w-full flex-wrap items-center gap-2" role="alert">
      <span className="flex-[1_1_200px] font-medium">If you close now, what you entered will be lost.</span>
      <Button variant="outline" onClick={onKeep} autoFocus>
        Keep editing
      </Button>
      <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad" onClick={onDiscard}>
        Discard
      </Button>
    </div>
  );
}

/* ---------- Sheet: shadcn Sheet from the right, so the case stays visible behind it ---------- */

export function Sheet({
  title,
  onClose,
  children,
  footer,
  width = 560,
  dirty = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  dirty?: boolean;
}) {
  const guard = useDiscardGuard(dirty, onClose);
  return (
    <SheetRoot open onOpenChange={(open) => !open && guard.request()}>
      <SheetContent side="right" showCloseButton={false} className="gap-0 p-0 sm:max-w-none" style={{ width: `min(${width}px, 100vw)` }} aria-describedby={undefined}>
        <SheetHeader className="h-[60px] flex-none flex-row items-center justify-between gap-2 border-b py-0 pr-3 pl-5">
          <SheetTitle className="text-lg">{title}</SheetTitle>
          <SheetClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X />
            </Button>
          </SheetClose>
        </SheetHeader>
        <div className="sheet-body flex min-h-0 flex-1 flex-col gap-4 overflow-auto overscroll-contain px-5 pt-1 pb-4">{children}</div>
        {(guard.asking || footer) && (
          <SheetFooter className="mt-0 flex-none flex-row gap-2 border-t bg-card px-5 py-3">
            {guard.asking ? <DiscardBar onKeep={guard.keep} onDiscard={onClose} /> : footer}
          </SheetFooter>
        )}
      </SheetContent>
    </SheetRoot>
  );
}

/* ---------- Modal: shadcn Dialog, for a decision that closes something ---------- */

export function Modal({
  title,
  subtitle,
  icon,
  onClose,
  children,
  footer,
  dirty = false,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  dirty?: boolean;
}) {
  const guard = useDiscardGuard(dirty, onClose);
  return (
    <Dialog open onOpenChange={(open) => !open && guard.request()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100dvh-48px)] flex-col gap-0 overflow-hidden rounded-xl bg-card p-0 sm:max-w-[720px]"
        {...(subtitle ? {} : { 'aria-describedby': undefined })}
      >
        <DialogHeader className="flex-none flex-row items-start gap-3 pt-5 pr-5 pb-2 pl-6 text-left">
          {icon}
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-xl leading-8 font-semibold">{title}</DialogTitle>
            {subtitle && <DialogDescription className="text-[13px] leading-5">{subtitle}</DialogDescription>}
          </div>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X />
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className="modal-body flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto overscroll-contain px-6 pt-2 pb-4">{children}</div>
        <DialogFooter className="flex-none flex-row justify-end gap-2 border-t px-6 py-3.5">{guard.asking ? <DiscardBar onKeep={guard.keep} onDiscard={onClose} /> : footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Tabs: shadcn Tabs, line style. The caller renders the panel with id={panelId}. ---------- */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  panelId,
  className,
  listClassName,
}: {
  tabs: { id: T; label: ReactNode; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  panelId?: string;
  className?: string;
  /** For the strip itself, e.g. side padding inside a card. */
  listClassName?: string;
}) {
  return (
    <TabsRoot value={value} onValueChange={(v) => onChange(v as T)} className={cn('gap-0', className)}>
      <TabsList variant="line" className={cn('w-full justify-start gap-5 rounded-none border-b p-0 group-data-[orientation=horizontal]/tabs:h-11', listClassName)}>
        {tabs.map((t) => (
          <TabsTrigger
            key={t.id}
            value={t.id}
            id={panelId ? `${panelId}-tab-${t.id}` : undefined}
            aria-controls={panelId}
            className="h-full flex-none px-0 font-normal after:bg-foreground data-[state=active]:font-medium group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]"
          >
            {t.label}
            {t.count !== undefined && (
              <span className="min-w-5 rounded-sm bg-muted px-1.5 text-center font-mono text-xs leading-5 text-muted-foreground in-data-[state=active]:bg-foreground in-data-[state=active]:text-background">
                {t.count}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </TabsRoot>
  );
}

/* One choice out of a few, shown together: the shadcn Tabs pill, as in the reference's "All mail | Unread". */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  disabled,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <TabsRoot value={value} onValueChange={(v) => onChange(v as T)} className={className}>
      <TabsList aria-label={label}>
        {options.map((o) => (
          <TabsTrigger key={o.id} value={o.id} disabled={disabled} className="pick px-3 data-[state=active]:border-picked data-[state=active]:bg-picked data-[state=active]:text-foreground dark:data-[state=active]:border-picked dark:data-[state=active]:bg-picked dark:data-[state=active]:text-foreground">
            {o.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </TabsRoot>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <Switch checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} />;
}

/* A lone control gets a real label (click it to focus the control). Anything else is a named group. */
const FIELD_CONTROLS = new Set<unknown>(['input', 'select', 'textarea', Input, Textarea, NativeSelect]);

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const control = isValidElement<{ id?: string; 'aria-describedby'?: string }>(children) && FIELD_CONTROLS.has(children.type) ? children : null;
  if (control) {
    const controlId = control.props.id ?? `${id}-control`;
    return (
      <FieldRoot className="form-field" role={undefined}>
        <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
        {cloneElement(control, { id: controlId, 'aria-describedby': hintId })}
        {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      </FieldRoot>
    );
  }
  return (
    <FieldRoot className="form-field" aria-labelledby={`${id}-label`} aria-describedby={hintId}>
      <FieldTitle className="text-[13px] leading-5 text-ink-2" id={`${id}-label`}>
        {label}
      </FieldTitle>
      {children}
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
    </FieldRoot>
  );
}

export function EmptyState({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <Empty className={cn('empty flex-none', className)}>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
}

/* Toasts are shadcn's Sonner; the store's toast() posts to it. */
export function Toast() {
  return <Toaster position="bottom-center" />;
}

/* Thai writes no spaces inside words, so a long transliterated name can break mid-word.
   Names here break only at their own spaces. */
export function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((word, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="nowrap">{word}</span>
        </Fragment>
      ))}
    </>
  );
}

/* Repeats on every action that leaves the SOC, so a case never goes to the wrong customer. */
export function TenantStrip({ customer, department }: { customer: Customer; department?: string }) {
  return (
    <Item variant="outline" size="sm" className="tenant-strip flex-nowrap gap-3 rounded-lg bg-card px-3 py-2.5">
      <ItemContent className="flex-row flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px] leading-5">
        <span className="font-semibold">
          <Words text={customer.name} />
        </span>
        {department && <span className="text-ink-2">{department}</span>}
        <span className="text-muted-foreground">Partner {customer.partner}</span>
      </ItemContent>
    </Item>
  );
}
