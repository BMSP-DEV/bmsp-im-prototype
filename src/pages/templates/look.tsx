import { useId, useRef, useState, type ReactNode } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ImageUp,
  MoveHorizontal,
  MoveVertical,
  Paintbrush,
  PanelBottom,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Square,
  SquareDashed,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import { HEX } from '../../templates';
import { ICON_SM, Segmented } from '../../ui';
import type { FrameSection, ReportBandStyle, ReportHeaderStyle, ReportStyle, ReportTextStyle } from '../../types';
import { NOTE, readImage } from './parts';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/* What the api takes as a report image. */
const IMAGE_TYPES = { 'image/png': 'PNG', 'image/jpeg': 'JPG' };
const IMAGE_MAX = { bytes: 1_000_000, text: '1 MB' };

/* A pressed icon button is filled like every picked chip and segment. */
const PICK = 'pick data-[state=on]:border-picked data-[state=on]:bg-picked data-[state=on]:text-foreground data-[state=on]:hover:bg-picked data-[state=on]:hover:text-foreground';
/* A cell of a joined toolbar drops its own box. */
const BARE = 'rounded-none border-0 bg-transparent shadow-none dark:bg-transparent';
/* The look popup: as wide as its rows need, never wider than the screen, scrolling when tall. */
const POPUP = 'flex max-h-(--radix-popover-content-available-height) w-[380px] max-w-[calc(100vw-1rem)] flex-col overflow-y-auto p-0';
/* Changed from the default: a dot in the corner, as an icon button has no room for a note. */
const CHANGED_DOT = <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-brand" />;
const POPUP_HEAD = 'sticky top-0 z-10 flex items-center gap-2 border-b bg-popover px-3 py-2';

type Choice<T extends string> = { id: T; label: string; icon: LucideIcon };

const ALIGNS: Choice<ReportTextStyle['align']>[] = [
  { id: 'left', label: 'Left', icon: AlignLeft },
  { id: 'center', label: 'Centre', icon: AlignCenter },
  { id: 'right', label: 'Right', icon: AlignRight },
];
const BORDERS: Choice<ReportBandStyle['border']>[] = [
  { id: 'none', label: 'None', icon: SquareDashed },
  { id: 'bottom', label: 'Line under', icon: PanelBottom },
  { id: 'box', label: 'Box', icon: Square },
];
const SIDES: Choice<ReportHeaderStyle['leadSide']>[] = [
  { id: 'left', label: 'Left', icon: PanelLeft },
  { id: 'right', label: 'Right', icon: PanelRight },
];

/* A small number box with its unit inside. What is typed stays while it is out of range, and is saved once it is
   in range. No spinner: it would cover the digits in a box this small; the arrow keys still step. With `onClear`
   the box may be empty: no value, shown as the placeholder. A whole step takes whole numbers only. */
export function NumberField({
  label,
  value,
  min,
  max,
  step = 0.5,
  unit,
  icon,
  bare,
  placeholder,
  className,
  onChange,
  onClear,
}: {
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  icon?: ReactNode;
  bare?: boolean;
  placeholder?: string;
  className?: string;
  onChange: (n: number) => void;
  onClear?: () => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? (value === undefined ? '' : String(value));
  const inRange = (t: string) => t.trim() !== '' && Number(t) >= min && Number(t) <= max && (step % 1 !== 0 || Number.isInteger(Number(t)));
  return (
    <InputGroup className={cn('h-7 min-w-0', icon ? 'w-[88px]' : 'w-[60px]', bare && BARE, className)} title={label}>
      {icon && <InputGroupAddon className="pl-2 text-muted-foreground">{icon}</InputGroupAddon>}
      <InputGroupInput
        type="number"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={!inRange(shown) && !(onClear && shown.trim() === '')}
        className="h-7 [appearance:textfield] px-1.5 text-xs tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        value={shown}
        onChange={(e) => {
          setTyped(e.target.value);
          if (inRange(e.target.value)) onChange(Number(e.target.value));
          else if (onClear && e.target.value.trim() === '') onClear();
        }}
        onBlur={() => setTyped(null)}
      />
      {unit && (
        <InputGroupAddon align="inline-end" className="pr-2 text-[11px] text-muted-foreground">
          {unit}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/* A colour in one box: the browser's colour picker as a swatch at the start, then the hex. With `none`, empty means
   no colour: the swatch shows a slash and an × at the end clears the colour. `bare` is for a cell of a joined toolbar. */
export function ColorField({ label, value, onChange, none, bare, className }: { label: string; value: string; onChange: (hex: string) => void; none?: boolean; bare?: boolean; className?: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? value;
  return (
    <InputGroup className={cn('h-7 min-w-0', bare && BARE, className)} title={label}>
      <InputGroupAddon className="pl-1.5">
        <span className="relative size-[18px] flex-none">
          <input
            type="color"
            aria-label={`${label} picker`}
            className="size-[18px] cursor-pointer appearance-none rounded-sm border-0 bg-transparent p-0 [&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
            value={value || '#ffffff'}
            onChange={(e) => onChange(e.target.value)}
          />
          {none && !value && (
            <span aria-hidden className="pointer-events-none absolute inset-0 rounded-sm bg-[linear-gradient(to_top_right,transparent_44%,var(--bad)_44%,var(--bad)_56%,transparent_56%)]" />
          )}
        </span>
      </InputGroupAddon>
      <InputGroupInput
        aria-label={label}
        aria-invalid={!HEX.test(shown) && !(none && shown === '')}
        className="h-7 min-w-0 px-1.5 font-mono text-xs"
        maxLength={7}
        spellCheck={false}
        placeholder={none ? 'None' : '#rrggbb'}
        value={shown}
        onChange={(e) => {
          const raw = e.target.value.trim();
          const hex = raw && !raw.startsWith('#') ? `#${raw}` : raw;
          setTyped(hex);
          if (HEX.test(hex)) onChange(hex.toLowerCase());
          else if (none && !hex) onChange('');
        }}
        onBlur={() => setTyped(null)}
      />
      {none && value && (
        <InputGroupAddon align="inline-end" className="pr-1">
          <InputGroupButton size="icon-xs" className="text-muted-foreground" aria-label={`No ${label.toLowerCase()}`} title="None" onClick={() => onChange('')}>
            <X {...ICON_SM} />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/* One picture in one small row: a button while there is none (with `drop`, a wide dashed "Upload …" box), then its
   thumbnail filling the space (click to replace) and ×. The picture is kept as a data URL; why a file was refused
   shows under the row. */
export function ImageField({ label, value, onChange, drop, className }: { label: string; value: string; onChange: (data: string) => void; drop?: boolean; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const pick = async (file: File) => {
    const read = await readImage(file, IMAGE_TYPES, IMAGE_MAX);
    if ('data' in read) onChange(read.data);
    setProblem('problem' in read ? read.problem : null);
  };
  const choose = () => input.current?.click();
  const name = label.toLowerCase();
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <div className="flex items-center gap-1">
        <input
          ref={input}
          type="file"
          accept={Object.keys(IMAGE_TYPES).join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void pick(file);
          }}
        />
        {value ? (
          <>
            <button
              type="button"
              title={`Replace ${name}`}
              className="flex h-7 min-w-0 flex-1 items-center justify-center rounded-md border bg-card p-0.5 outline-none hover:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={choose}
            >
              <img src={value} alt={label} className="h-full max-w-full object-contain" />
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="flex-none text-muted-foreground"
              aria-label={`Remove ${name}`}
              title="Remove"
              onClick={() => {
                setProblem(null);
                onChange('');
              }}
            >
              <X {...ICON_SM} />
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="xs"
            className={cn('h-7 min-w-0 flex-1 font-normal', drop && 'border-dashed bg-transparent text-ink-2 dark:bg-transparent')}
            title={`Upload ${name}, PNG or JPG up to ${IMAGE_MAX.text}`}
            onClick={choose}
          >
            {drop ? <Upload {...ICON_SM} /> : <ImageUp {...ICON_SM} className="text-muted-foreground" />}
            {drop ? `Upload ${name}` : label}
          </Button>
        )}
      </div>
      {problem && <span className="text-xs text-bad">{problem}</span>}
    </div>
  );
}

/* A group's name over its rows, with a rule to the right: BOX, LOGO, TEXT. */
function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <span className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">{children}</span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

/* One property row: its name in a narrow column, then its controls filling the rest. */
function Prop({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="grid min-h-7 grid-cols-[60px_minmax(0,1fr)] items-start gap-2">
      <span id={id} className="pt-1.5 text-xs leading-4 text-muted-foreground">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/* Icon buttons for one choice of a few; each option's label is its name and tooltip. */
function IconChoice<T extends string>({ label, options, value, onChange }: { label: string; options: Choice<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      aria-label={label}
      className="h-7 flex-none"
      value={value}
      onValueChange={(v) => {
        const option = options.find((o) => o.id === v);
        if (option) onChange(option.id);
      }}
    >
      {options.map(({ id, label: name, icon: Icon }) => (
        <ToggleGroupItem key={id} value={id} aria-label={name} title={name} className={cn(PICK, 'h-7 w-7 min-w-7 px-0')}>
          <Icon {...ICON_SM} />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/* How one kind of text is drawn: size, bold and colour joined in one box, then align. The align buttons drop to
   the next line when the joined box would leave the hex no room (touch screens). */
function TextTools({ value, onChange }: { value: ReportTextStyle; onChange: (t: ReportTextStyle) => void }) {
  const set = (patch: Partial<ReportTextStyle>) => onChange({ ...value, ...patch });
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5">
      <div className="flex h-7 min-w-0 flex-1 basis-[190px] items-stretch divide-x divide-input rounded-md border border-input dark:bg-input/30">
        <NumberField label="Size (pt)" unit="pt" bare className="w-[64px] flex-none" value={value.size} min={6} max={32} onChange={(size) => set({ size })} />
        <Toggle size="sm" aria-label="Bold" title="Bold" className={cn(PICK, 'h-full w-7 min-w-7 flex-none rounded-none px-0')} pressed={value.bold} onPressedChange={(bold) => set({ bold })}>
          <Bold {...ICON_SM} />
        </Toggle>
        <ColorField label="Colour" bare className="flex-1" value={value.color} onChange={(color) => set({ color })} />
      </div>
      <IconChoice label="Align" options={ALIGNS} value={value.align} onChange={(align) => set({ align })} />
    </div>
  );
}

function TextRow({ label, value, onChange }: { label: string; value: ReportTextStyle; onChange: (t: ReportTextStyle) => void }) {
  return (
    <Prop label={label}>
      <TextTools value={value} onChange={onChange} />
    </Prop>
  );
}

/* The BOX rows of a band of the page: size, fill, border; `borderExtra` sits at the end of the border row. */
function BoxRows<B extends ReportBandStyle>({ value, onChange, borderExtra }: { value: B; onChange: (b: B) => void; borderExtra?: ReactNode }) {
  const set = (patch: Partial<ReportBandStyle>) => onChange({ ...value, ...patch });
  return (
    <>
      <Heading>Box</Heading>
      <Prop label="Size">
        <NumberField
          label="Height (mm)"
          icon={<MoveVertical {...ICON_SM} />}
          unit={value.height === 0 ? 'fit' : 'mm'}
          className="w-auto flex-1"
          value={value.height}
          min={0}
          max={60}
          onChange={(height) => set({ height })}
        />
        <NumberField label="Padding (mm)" icon={<MoveHorizontal {...ICON_SM} />} unit="mm" className="w-auto flex-1" value={value.padding} min={0} max={20} onChange={(padding) => set({ padding })} />
      </Prop>
      <Prop label="Fill">
        <ColorField label="Background colour" none className="flex-1" value={value.fill} onChange={(fill) => set({ fill })} />
        <ImageField label="Image" className="w-[92px] flex-none" value={value.image} onChange={(image) => set({ image })} />
      </Prop>
      <Prop label="Border">
        <IconChoice label="Border" options={BORDERS} value={value.border} onChange={(border) => set({ border })} />
        {borderExtra}
      </Prop>
      {value.border !== 'none' && (
        <Prop label="Line">
          <ColorField label="Border colour" className="flex-1" value={value.borderColor} onChange={(borderColor) => set({ borderColor })} />
        </Prop>
      )}
    </>
  );
}

/* A switch with its name at its left, pushed to the end of a row. */
function EndSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="ml-auto flex flex-none items-center gap-2 text-xs text-muted-foreground">
      {label}
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

type Part = 'header' | 'sections' | 'labels';
const PARTS: { id: Part; label: string }[] = [
  { id: 'header', label: 'Header' },
  { id: 'sections', label: 'Sections' },
  { id: 'labels', label: 'Labels' },
];

function HeaderPart({ style, onChange }: { style: ReportStyle; onChange: (s: ReportStyle) => void }) {
  const header = style.header;
  const setHeader = (patch: Partial<ReportHeaderStyle>) => onChange({ ...style, header: { ...header, ...patch } });
  return (
    <div role="group" aria-label="Page header" className="flex flex-col gap-2">
      <BoxRows
        value={header}
        onChange={(next) => onChange({ ...style, header: next })}
        borderExtra={<EndSwitch label="Line under" checked={header.lineBelow} onChange={(lineBelow) => setHeader({ lineBelow })} />}
      />
      <Heading>Logo</Heading>
      <Prop label="Image">
        <ImageField label="Logo" drop className="flex-1" value={header.logo} onChange={(logo) => setHeader({ logo })} />
        <IconChoice label="Logo and mark side" options={SIDES} value={header.leadSide} onChange={(leadSide) => setHeader({ leadSide })} />
      </Prop>
      <Heading>Text</Heading>
      <Prop label="Mark">
        <Input className="h-7 w-full px-2 text-xs" aria-label="Mark text" maxLength={40} placeholder="None" value={header.mark} onChange={(e) => setHeader({ mark: e.target.value })} />
        <TextTools value={header.markText} onChange={(markText) => setHeader({ markText })} />
      </Prop>
      <TextRow label="Heading" value={header.text} onChange={(text) => setHeader({ text })} />
    </div>
  );
}

/* The rows of a section title band: BOX, then its TEXT. */
function SectionRows({ value, onChange }: { value: ReportBandStyle; onChange: (b: ReportBandStyle) => void }) {
  return (
    <>
      <BoxRows value={value} onChange={onChange} />
      <Heading>Text</Heading>
      <TextRow label="Title" value={value.text} onChange={(text) => onChange({ ...value, text })} />
    </>
  );
}

/* The frame's Look: a button that opens the page header, section titles and labels as one popup, one part at a
   time. The button's tooltip says whether the look was changed, and a dot shows it was; the popup says why the
   preview waits when a value is out of range. Reset look goes back to the default look. */
export function FrameLook({
  style,
  onChange,
  onReset,
  isDefault,
  problem,
}: {
  style: ReportStyle;
  onChange: (s: ReportStyle) => void;
  onReset: () => void;
  isDefault: boolean;
  problem: string | null;
}) {
  const [part, setPart] = useState<Part>('header');
  const note = isDefault ? 'Default header, section titles and labels' : 'Header, section titles and labels changed';
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="icon" aria-label="Look" title={`Look: ${note.toLowerCase()}`} className={cn('relative', isDefault ? 'text-muted-foreground' : 'text-foreground')}>
          <Paintbrush {...ICON_SM} />
          {!isDefault && CHANGED_DOT}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} aria-label="Look" className={POPUP}>
        <div className={POPUP_HEAD}>
          <span className="text-sm font-medium">Look</span>
          <Segmented
            label="Part of the look"
            options={PARTS}
            value={part}
            onChange={setPart}
            className="[&_[data-slot=tabs-list]]:h-7! [&_[data-slot=tabs-trigger]]:px-2 [&_[data-slot=tabs-trigger]]:text-xs"
          />
          <Button type="button" variant="ghost" size="icon-sm" className="ml-auto size-7 text-muted-foreground" aria-label="Reset look" title="Reset look" disabled={isDefault} onClick={onReset}>
            <RotateCcw {...ICON_SM} />
          </Button>
        </div>
        <div className="flex flex-col gap-2 p-3">
          {problem && <span className="text-xs leading-5 text-bad">{problem}</span>}
          {part === 'header' && <HeaderPart style={style} onChange={onChange} />}
          {part === 'sections' && (
            <div role="group" aria-label="Section titles" className="flex flex-col gap-2">
              <SectionRows value={style.section} onChange={(section) => onChange({ ...style, section })} />
              <span className={NOTE}>One section can look different: open Look on that section.</span>
            </div>
          )}
          {part === 'labels' && (
            <div role="group" aria-label="Labels" className="flex flex-col gap-2">
              <Heading>Text</Heading>
              <TextRow label="Text" value={style.label} onChange={(label) => onChange({ ...style, label })} />
              <span className={NOTE}>The bold name over a long text or a table.</span>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* One section's Look: an icon button that opens the rows of this section's title band. They start as the frame's
   section titles; the first change gives the section its own look (the dot on the button), and the reset icon goes
   back to the frame's. */
export function SectionLook({
  name,
  section,
  frameStyle,
  onReset,
  onChange,
}: {
  name: string;
  section: FrameSection;
  frameStyle: ReportBandStyle;
  onReset: () => void;
  onChange: (b: ReportBandStyle) => void;
}) {
  const own = section.style !== undefined;
  const tip = own ? `Look of ${name}: its own` : `Look of ${name}: as every section title`;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="icon-sm" aria-label={`Look of ${name}`} title={tip} className={cn('relative', own ? 'text-foreground' : 'text-muted-foreground')}>
          <Paintbrush {...ICON_SM} />
          {own && CHANGED_DOT}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} aria-label={`Look of ${name}`} className={POPUP}>
        <div className={POPUP_HEAD}>
          <span className="min-w-0 truncate text-sm font-medium">Look of {name}</span>
          <span className={cn(NOTE, 'flex-none')}>{own ? 'Own look' : 'As the frame'}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ml-auto size-7 flex-none text-muted-foreground"
            aria-label="Use the frame's look"
            title="Use the frame's look"
            disabled={!own}
            onClick={onReset}
          >
            <RotateCcw {...ICON_SM} />
          </Button>
        </div>
        <div role="group" aria-label="Section title" className="flex flex-col gap-2 p-3">
          <SectionRows value={section.style ?? frameStyle} onChange={onChange} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
