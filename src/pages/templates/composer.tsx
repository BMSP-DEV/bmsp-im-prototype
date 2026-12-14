import {
  Fragment,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Hash,
  Image as ImageIcon,
  List,
  Minus,
  Paintbrush,
  Pilcrow,
  Plus,
  Settings2,
  Table,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import {
  BLOCK_LABEL,
  blockShows,
  EMAIL_SECTION,
  EmailBlock,
  EmailHead,
  FieldKeys,
  placedIn,
  SLOT_FILL,
  TABLE_COLUMNS,
  TEXT_MAX,
} from "../../templates";
import { ICON_SM } from "../../ui";
import type {
  Customer,
  FrameSlot,
  Incident,
  ReportFrame,
  ReportHeaderStyle,
  SlotKind,
  Template,
} from "../../types";
import { ColorField, ImageField, NumberField } from "./look";
import {
  ADD_CHIP,
  FieldMenu,
  FieldRows,
  InsertField,
  insertAt,
  move,
  SUBJECT_FIELDS,
  TEXT_FIELDS,
} from "./fields";
import { ChipRadio, NOTE } from "./parts";
import { cn } from "@/components/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/* An email frame or template edited as the email itself: a mail window 640 px wide, the message body in it exactly
   as the inbox draws it, each block edited where it sits. */

const uid = () =>
  `slot-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* The blocks an email frame may hold, in the Add block menu's order. */
const BLOCKS: { kind: SlotKind; icon: LucideIcon; hint: string }[] = [
  {
    kind: "longtext",
    icon: Pilcrow,
    hint: "Paragraphs each template writes, with case fields in them",
  },
  {
    kind: "fixed",
    icon: Type,
    hint: "Typed here, the same in every email: a greeting, signature or footer",
  },
  {
    kind: "text",
    icon: List,
    hint: "Case fields each template picks, as label and value",
  },
  {
    kind: "table",
    icon: Table,
    hint: "One table field each template picks, such as the indicators",
  },
  {
    kind: "markdown",
    icon: Hash,
    hint: "Text each template writes with headings, bold and lists",
  },
  {
    kind: "image",
    icon: ImageIcon,
    hint: "A picture each template uploads, drawn full width",
  },
  { kind: "divider", icon: Minus, hint: "A thin line across the email" },
];

/* A new block of a kind, named after it and numbered when the frame already has one by that name. A divider has no
   name. */
function newBlock(kind: SlotKind, others: readonly FrameSlot[]): FrameSlot {
  if (kind === "divider") return { id: uid(), kind, name: "" };
  const taken = new Set(others.map((o) => o.name.trim().toLowerCase()));
  let name = BLOCK_LABEL[kind];
  for (let n = 2; taken.has(name.toLowerCase()); n++)
    name = `${BLOCK_LABEL[kind]} ${n}`;
  return {
    id: uid(),
    kind,
    name,
    ...(kind === "text" ? { columns: 2 } : {}),
    ...(kind === "fixed" ? { text: "" } : {}),
  };
}

/* An email frame's sections: its one section, holding these blocks. */
export const emailSections = (slots: FrameSlot[]) => [
  { id: EMAIL_SECTION, title: "", slots },
];

/* The mail window: From, To, the subject and the attached PDF in a strip, then the message body. A click on the
   body's empty space lets go of the selected block. */
function MailWindow({
  subject,
  onBackground,
  children,
}: {
  subject: ReactNode;
  onBackground: () => void;
  children: ReactNode;
}) {
  return (
    <div className="paper compose" role="group" aria-label="Email">
      <div className="compose-strip">
        <span className="compose-label">From</span>
        <span className="compose-hint">Each customer&apos;s sender</span>
        <span className="compose-label">To</span>
        <span className="compose-hint">Each customer&apos;s recipients</span>
        <span className="compose-label">Subject</span>
        {subject}
        <span className="compose-label">Attached</span>
        <span className="compose-hint">The incident&apos;s PDF report</span>
      </div>
      <div
        className="compose-body"
        onClick={(e) => e.target === e.currentTarget && onBackground()}
      >
        <div className="letter">
          <div
            className="letter-body"
            onClick={(e) => e.target === e.currentTarget && onBackground()}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/* A block on the canvas: focus or a click selects it, an outline shows it, and its toolbar sits on its top edge.
   Escape lets go, unless it closes a menu or popover of the block's, which sit outside it on the page. */
function Block({
  label,
  selected,
  onSelect,
  tools,
  children,
}: {
  label: string;
  selected: boolean;
  onSelect: (on: boolean) => void;
  tools?: ReactNode;
  children: ReactNode;
}) {
  const onKey = (e: KeyboardEvent) => {
    if (
      e.key !== "Escape" ||
      !selected ||
      !e.currentTarget.contains(e.target as Node)
    )
      return;
    e.stopPropagation();
    onSelect(false);
  };
  return (
    <div
      className="cmp-block"
      data-selected={selected ? "" : undefined}
      role="group"
      aria-label={label}
      tabIndex={0}
      onFocus={() => !selected && onSelect(true)}
      onClick={(e) => {
        e.stopPropagation();
        if (!selected) onSelect(true);
      }}
      onKeyDown={onKey}
    >
      {children}
      {selected && tools && (
        <div
          className="cmp-tools"
          role="toolbar"
          aria-label={`${label} tools`}
          onClick={(e) => e.stopPropagation()}
        >
          {tools}
        </div>
      )}
    </div>
  );
}

/* A text box drawn as the text it holds: no box, the block's own font, as tall as its lines. */
const IN_PLACE = "cmp-text";

/* ---------- Frame: the blocks and the header band ---------- */

/* "+ Add block" with the kinds a block can be, each with what it is for. Between blocks it shows on hover and
   focus; at the end it always shows. */
function AddBlock({
  onAdd,
  end,
}: {
  onAdd: (kind: SlotKind) => void;
  end?: boolean;
}) {
  return (
    <div className="cmp-add" data-end={end ? "" : undefined}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className={cn(ADD_CHIP, "cmp-add-btn bg-card dark:bg-card")}
            aria-label="Add block"
          >
            <Plus size={12} strokeWidth={2} />
            <span className="cmp-add-label">Add block</span>
          </Button>
        </DropdownMenuTrigger>
        {/* The new block takes the focus, so closing the menu leaves it there. */}
        <DropdownMenuContent
          align="center"
          className="w-80"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {BLOCKS.map(({ kind, icon: Icon, hint }) => (
            <DropdownMenuItem
              key={kind}
              className="items-start"
              onSelect={() => onAdd(kind)}
            >
              <Icon {...ICON_SM} className="mt-0.5 text-muted-foreground" />
              <span className="flex min-w-0 flex-col">
                <span>{BLOCK_LABEL[kind]}</span>
                <span className="text-[11px] leading-4 text-muted-foreground">
                  {hint}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/* A block's settings: its name, and the columns of key facts and tables or the tone of fixed text. */
function BlockSettings({
  slot,
  onChange,
}: {
  slot: FrameSlot;
  onChange: (patch: Partial<FrameSlot>) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Settings of ${slot.name || BLOCK_LABEL[slot.kind]}`}
          title="Settings"
        >
          <Settings2 {...ICON_SM} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className="flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-3 p-3"
        aria-label="Block settings"
      >
        <span className="text-sm font-medium">{BLOCK_LABEL[slot.kind]}</span>
        <label className="flex flex-col gap-1">
          <span className={NOTE}>
            {SLOT_FILL[slot.kind] === "fields"
              ? "Name, shown as its title"
              : "Name, for the template editor"}
          </span>
          <Input
            className="h-8"
            value={slot.name}
            maxLength={60}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </label>
        {slot.kind === "text" && (
          <div className="flex flex-col gap-1">
            <span className={NOTE}>Layout</span>
            <ChipRadio
              label="Columns"
              small
              value={String(slot.columns ?? 1) as "1" | "2"}
              onChange={(v) => onChange({ columns: v === "2" ? 2 : 1 })}
              options={[
                { id: "1", label: "1 column" },
                { id: "2", label: "2 columns" },
              ]}
            />
          </div>
        )}
        {slot.kind === "table" && (
          <div className="flex items-center gap-2">
            <span className={NOTE}>Columns shown</span>
            <NumberField
              label="Columns shown"
              value={slot.columns}
              min={TABLE_COLUMNS.min}
              max={TABLE_COLUMNS.max}
              step={1}
              placeholder="All"
              onChange={(columns) => onChange({ columns })}
              onClear={() => onChange({ columns: undefined })}
            />
          </div>
        )}
        {slot.kind === "fixed" && (
          <div className="flex flex-col gap-1">
            <span className={NOTE}>Tone</span>
            <ChipRadio
              label="Tone"
              small
              value={slot.tone ?? "normal"}
              onChange={(tone) =>
                onChange({ tone: tone === "muted" ? "muted" : undefined })
              }
              options={[
                { id: "normal", label: "As the message" },
                { id: "muted", label: "Small and grey, for a footer" },
              ]}
            />
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/* The header band's settings, opened as soon as the band is selected: its fill, the colour of its text, the mark
   and the logo. One text colour serves the mark and the heading. */
function HeaderSettings({
  header,
  onChange,
}: {
  header: ReportHeaderStyle;
  onChange: (patch: Partial<ReportHeaderStyle>) => void;
}) {
  return (
    <Popover defaultOpen>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
        >
          <Paintbrush {...ICON_SM} />
          Header band
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        className="flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-2.5 p-3"
        aria-label="Header band"
      >
        <span className="text-sm font-medium">Header band</span>
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
          <span className={NOTE}>Colour</span>
          <ColorField
            label="Band colour"
            none
            value={header.fill}
            onChange={(fill) => onChange({ fill })}
          />
          <span className={NOTE}>Text</span>
          <ColorField
            label="Text colour"
            value={header.text.color}
            onChange={(color) =>
              onChange({
                text: { ...header.text, color },
                markText: { ...header.markText, color },
              })
            }
          />
          <span className={NOTE}>Mark</span>
          <Input
            className="h-7 px-2 text-xs"
            aria-label="Mark"
            maxLength={40}
            placeholder="None"
            value={header.mark}
            onChange={(e) => onChange({ mark: e.target.value })}
          />
          <span className={NOTE}>Logo</span>
          <ImageField
            label="Logo"
            drop
            value={header.logo}
            onChange={(logo) => onChange({ logo })}
          />
        </div>
        <span className={NOTE}>Each template writes the heading.</span>
      </PopoverContent>
    </Popover>
  );
}

/* Up, down, delete and settings for the selected block; fixed text adds Insert field. */
function BlockTools({
  slot,
  i,
  count,
  onMove,
  onRemove,
  onChange,
  extra,
}: {
  slot: FrameSlot;
  i: number;
  count: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onChange: (patch: Partial<FrameSlot>) => void;
  extra?: ReactNode;
}) {
  const name = slot.name || BLOCK_LABEL[slot.kind];
  return (
    <>
      {extra}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${name} up`}
        title="Move up"
        disabled={i === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUp {...ICON_SM} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${name} down`}
        title="Move down"
        disabled={i === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDown {...ICON_SM} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-bad"
        aria-label={`Delete ${name}`}
        title="Delete"
        onClick={onRemove}
      >
        <Trash2 {...ICON_SM} />
      </Button>
      {slot.kind !== "divider" && (
        <BlockSettings slot={slot} onChange={onChange} />
      )}
    </>
  );
}

/* Fixed text typed where it shows, with case fields put in at the cursor from the toolbar. */
function FixedText({
  slot,
  box,
  onChange,
}: {
  slot: FrameSlot;
  box: RefObject<HTMLTextAreaElement | null>;
  onChange: (text: string) => void;
}) {
  return (
    <textarea
      ref={box}
      autoFocus
      rows={1}
      maxLength={TEXT_MAX}
      className={cn(IN_PLACE, "mail-text rpt-fixed")}
      data-tone={slot.tone}
      aria-label={`Text of ${slot.name || "fixed text"}`}
      placeholder="Type the text every email shows here"
      value={slot.text ?? ""}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/* An email frame as the email: select the header band to set its colours and logo, select a block to move, delete
   or set it, type fixed text in place, and add blocks between. Blocks a template fills show what goes there, or,
   with a sample template, what that template puts there, as keys. */
export function FrameComposer({
  frame,
  sample,
  inc,
  customer,
  onChange,
}: {
  frame: ReportFrame;
  sample: Template;
  inc: Incident;
  customer: Customer;
  onChange: (patch: Partial<ReportFrame>) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const fixedBox = useRef<HTMLTextAreaElement>(null);
  const slots = frame.sections[0]?.slots ?? [];
  const setSlots = (next: FrameSlot[]) =>
    onChange({ sections: emailSections(next) });
  const setSlot = (id: string, patch: Partial<FrameSlot>) =>
    setSlots(slots.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const add = (at: number, kind: SlotKind) => {
    const slot = newBlock(kind, slots);
    setSlots([...slots.slice(0, at), slot, ...slots.slice(at)]);
    setSelected(slot.id);
  };
  const header = frame.style.header;
  const setHeader = (patch: Partial<ReportHeaderStyle>) =>
    onChange({ style: { ...frame.style, header: { ...header, ...patch } } });
  const select = (id: string) => (on: boolean) => setSelected(on ? id : null);

  return (
    <MailWindow
      subject={<span className="compose-hint">Set by each email template</span>}
      onBackground={() => setSelected(null)}
    >
      <Block
        label="Header band"
        selected={selected === "header"}
        onSelect={select("header")}
        tools={<HeaderSettings header={header} onChange={setHeader} />}
      >
        <EmailHead
          style={header}
          heading={sample.heading || "Heading from each template"}
        />
      </Block>
      <div className="eml cmp-blocks">
        <AddBlock onAdd={(k) => add(0, k)} end={!slots.length} />
        {slots.map((slot, i) => {
          const on = selected === slot.id;
          const name = slot.name || BLOCK_LABEL[slot.kind];
          return (
            <Fragment key={slot.id}>
              <Block
                label={`${BLOCK_LABEL[slot.kind]}${slot.name && slot.name !== BLOCK_LABEL[slot.kind] ? `: ${slot.name}` : ""}`}
                selected={on}
                onSelect={select(slot.id)}
                tools={
                  <BlockTools
                    slot={slot}
                    i={i}
                    count={slots.length}
                    onMove={(by) => setSlots(move(slots, i, by))}
                    onRemove={() => {
                      setSlots(slots.filter((x) => x.id !== slot.id));
                      setSelected(null);
                    }}
                    onChange={(patch) => setSlot(slot.id, patch)}
                    extra={
                      slot.kind === "fixed" && (
                        <InsertField
                          groups={TEXT_FIELDS}
                          onInsert={(key) =>
                            insertAt(
                              fixedBox.current,
                              slot.text ?? "",
                              key,
                              TEXT_MAX,
                              (text) => setSlot(slot.id, { text }),
                            )
                          }
                        />
                      )
                    }
                  />
                }
              >
                {slot.kind === "fixed" && on ? (
                  <FixedText
                    slot={slot}
                    box={fixedBox}
                    onChange={(text) => setSlot(slot.id, { text })}
                  />
                ) : slot.kind === "fixed" && !slot.text?.trim() ? (
                  <p className="rpt-empty">{name} · click to type the text</p>
                ) : (
                  <FieldKeys.Provider value>
                    <EmailBlock
                      slot={slot}
                      report={sample}
                      inc={inc}
                      customer={customer}
                      label={frame.style.label}
                      outline
                    />
                  </FieldKeys.Provider>
                )}
              </Block>
              <AddBlock
                onAdd={(k) => add(i + 1, k)}
                end={i === slots.length - 1}
              />
            </Fragment>
          );
        })}
      </div>
    </MailWindow>
  );
}

/* ---------- Template: each block filled in place ---------- */

/* What an empty block the template fills says, as an invitation. */
const FILL_PROMPT: Partial<Record<SlotKind, string>> = {
  longtext: "click to write the text",
  markdown: "click to write the text",
  text: "click to add fields",
  table: "click to pick a table",
  image: "click to pick a picture",
};

/* A text or formatted text block's words, typed where they show, with the count and Markdown's marks under them. */
function TextBlock({
  slot,
  value,
  box,
  onChange,
}: {
  slot: FrameSlot;
  value: string;
  box: RefObject<HTMLTextAreaElement | null>;
  onChange: (text: string) => void;
}) {
  const markdown = slot.kind === "markdown";
  return (
    <div className="flex flex-col gap-1">
      <textarea
        ref={box}
        autoFocus
        rows={2}
        maxLength={TEXT_MAX}
        className={cn(
          IN_PLACE,
          "mail-text",
          markdown && "font-mono text-xs leading-5",
        )}
        aria-label={`Text of ${slot.name}`}
        placeholder={
          markdown
            ? "# Heading, **bold**, *italic*, - list"
            : "Write the text. Insert field puts in case data."
        }
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className={cn(NOTE, "flex gap-3")}>
        {markdown && <span># Heading · **bold** · *italic* · - list</span>}
        <span className="ml-auto tabular-nums">
          {value.length} / {TEXT_MAX}
        </span>
      </span>
    </div>
  );
}

/* An email template on its frame, as the email with each field shown as its {{key}}: the subject in the strip and the
   heading in the band are typed in place; select a block to fill it, key facts and tables with Add field, text with
   Insert field, an image with a picture. Fixed text and dividers are the frame's and only shown. */
export function TemplateComposer({
  draft,
  frame,
  inc,
  customer,
  subjectError,
  fieldError,
  onChange,
}: {
  draft: Template;
  frame: ReportFrame;
  inc: Incident;
  customer: Customer;
  subjectError: string | null;
  fieldError: string | null;
  onChange: (patch: Partial<Template>) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const subjectBox = useRef<HTMLInputElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  const slots = frame.sections.flatMap((s) => s.slots);
  /* A text or image block's value, or none when emptied. */
  const setIn = (key: "texts" | "images", slot: FrameSlot, value: string) => {
    const next = { ...draft[key], [slot.id]: value };
    if (!value) delete next[slot.id];
    onChange({ [key]: next });
  };
  const subject = draft.subject ?? "";
  const setSubject = (value: string) =>
    onChange({ subject: value.replace(/\r?\n/g, " ") });

  const filled = (slot: FrameSlot) => (
    <FieldKeys.Provider value>
      <EmailBlock
        slot={slot}
        report={draft}
        inc={inc}
        customer={customer}
        label={frame.style.label}
      />
    </FieldKeys.Provider>
  );
  const prompt = (slot: FrameSlot) => (
    <p className="rpt-empty">
      {slot.name || BLOCK_LABEL[slot.kind]} · {FILL_PROMPT[slot.kind]}
    </p>
  );

  return (
    <div className="flex flex-col gap-2">
      <MailWindow
        onBackground={() => setSelected(null)}
        subject={
          <span className="compose-subject">
            <input
              ref={subjectBox}
              className="compose-input"
              aria-label="Subject"
              aria-invalid={!!subjectError}
              placeholder="Subject, with case fields as {{key}}"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
            <InsertField
              groups={SUBJECT_FIELDS}
              onInsert={(key) =>
                insertAt(subjectBox.current, subject, key, 300, setSubject)
              }
            />
          </span>
        }
      >
        <EmailHead
          style={frame.style.header}
          heading={
            <input
              className="compose-input cmp-heading"
              aria-label="Heading"
              placeholder="Heading"
              value={draft.heading ?? ""}
              onChange={(e) => onChange({ heading: e.target.value })}
            />
          }
        />
        <div className="eml">
          {slots.map((slot) => {
            const by = SLOT_FILL[slot.kind];
            if (by === "frame")
              return blockShows(draft, slot) ? (
                <Fragment key={slot.id}>{filled(slot)}</Fragment>
              ) : null;
            const on = selected === slot.id;
            let body: ReactNode;
            let tools: ReactNode = null;
            if (by === "text") {
              const value = draft.texts?.[slot.id] ?? "";
              body = on ? (
                <TextBlock
                  slot={slot}
                  value={value}
                  box={textBox}
                  onChange={(text) => setIn("texts", slot, text)}
                />
              ) : value.trim() ? (
                filled(slot)
              ) : (
                prompt(slot)
              );
              tools = (
                <InsertField
                  groups={TEXT_FIELDS}
                  onInsert={(key) =>
                    insertAt(textBox.current, value, key, TEXT_MAX, (text) =>
                      setIn("texts", slot, text),
                    )
                  }
                />
              );
            } else if (by === "image") {
              const value = draft.images?.[slot.id] ?? "";
              body = on ? (
                <div className="flex flex-col gap-2">
                  {value && filled(slot)}
                  <ImageField
                    label="Picture"
                    drop
                    value={value}
                    onChange={(data) => setIn("images", slot, data)}
                  />
                </div>
              ) : value ? (
                filled(slot)
              ) : (
                prompt(slot)
              );
            } else {
              const any = placedIn(draft, slot).length > 0;
              body = on ? (
                <div className="flex flex-col gap-1.5">
                  {slot.name && (
                    <span className="rpt-label text-[13px] font-semibold">
                      {slot.name}
                    </span>
                  )}
                  {any ? (
                    <FieldRows draft={draft} slot={slot} onChange={onChange} />
                  ) : (
                    <p className={NOTE}>
                      {slot.kind === "table"
                        ? "No table yet. Add field picks one."
                        : "No fields yet. Add field picks them, in order."}
                    </p>
                  )}
                </div>
              ) : any ? (
                filled(slot)
              ) : (
                prompt(slot)
              );
              tools = (
                <FieldMenu
                  draft={draft}
                  frame={frame}
                  slot={slot}
                  onChange={onChange}
                />
              );
            }
            return (
              <Block
                key={slot.id}
                label={`${BLOCK_LABEL[slot.kind]}: ${slot.name || BLOCK_LABEL[slot.kind]}`}
                selected={on}
                onSelect={(yes) => setSelected(yes ? slot.id : null)}
                tools={tools}
              >
                {body}
              </Block>
            );
          })}
        </div>
      </MailWindow>
      {(subjectError || fieldError) && (
        <span className="text-[13px] text-bad">
          {[subjectError, fieldError].filter(Boolean).join(" ")}
        </span>
      )}
    </div>
  );
}
