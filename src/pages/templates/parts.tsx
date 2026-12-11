import { useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Eye, FileText, ImageUp, RotateCcw, Trash2, X } from 'lucide-react';
import { fmtDate, plural } from '../../lib';
import { LINE_LABEL, smtpOf } from '../../sends';
import { useStore } from '../../store';
import { ACCENTS, BLOCK_LABEL, contrastOnWhite, fill, letterheadFor, HEX, Letter, lookOf, resolveTemplate } from '../../templates';
import { EmptyState, Field, ICON_SM, Pill, Segmented, Toggle } from '../../ui';
import type { Customer, Letterhead, Incident, Template, TemplateKind, TemplateLook } from '../../types';
import { cn } from '@/components/lib/utils';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Item, ItemGroup } from '@/components/ui/item';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/* Small grey text: a label in front of a row of chips, or a note under a title. */
export const NOTE = 'text-xs leading-[18px] text-muted-foreground';

/* Choices as chips: every option is in view, the chosen one is filled in the inverse of the page. */
export const CHIP =
  'pick h-[34px] gap-1.5 rounded-lg border-border bg-card px-3 text-[13px] font-normal text-ink-2 hover:border-line-2 hover:bg-card hover:text-foreground data-[state=on]:border-picked data-[state=on]:bg-picked data-[state=on]:text-foreground data-[state=on]:hover:bg-picked data-[state=on]:hover:text-foreground data-[state=on]:font-medium [&_svg:not([class*=size-])]:size-3';
export const CHIP_SMALL = 'h-[30px] px-2.5 text-xs';
/* A customer code as a chip, the size of a small tile. */
export const TILE_CHIP =
  'pick h-[22px] w-9 min-w-0 rounded-md border-line-2 bg-card p-0 font-mono text-xs font-medium text-foreground hover:border-ink-3 hover:bg-card hover:text-foreground data-[state=on]:border-picked data-[state=on]:bg-picked data-[state=on]:text-foreground data-[state=on]:hover:bg-picked data-[state=on]:hover:text-foreground';
/* A dashed outline: something that is not there yet, or that cannot be changed. */
export const DASHED = 'border-dashed border-line-2 bg-transparent dark:border-line-2 dark:bg-transparent';

/* A case to preview with: one from this customer and log source when there is one. */
export function sampleCase(incidents: Incident[], customer: Customer, logSource: string | null) {
  return incidents.find((i) => i.customerId === customer.id && (!logSource || i.logSource === logSource)) ?? incidents.find((i) => i.customerId === customer.id) ?? incidents[0];
}

/* One choice out of a few: a shadcn ToggleGroup that cannot be emptied. Each chip stays its own
   Tab stop, as before. An empty id is a real choice here ("all"), and Radix reads "" as nothing
   chosen, so values travel with a prefix. */
export function ChipRadio<T extends string>({
  label,
  options,
  value,
  onChange,
  small,
  className,
  disabled,
}: {
  label: string;
  options: { id: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (id: T) => void;
  small?: boolean;
  className?: string;
  disabled?: boolean;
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
      disabled={disabled}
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

/* ---------- Pictures the user picks: read in the browser, kept as a data URL ---------- */

const LOGO_MAX = 512 * 1024;

function LogoUpload({ name, onPick, onClear, disabled }: { name: string | undefined; onPick: (data: string, name: string) => void; onClear: () => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const read = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|svg\+xml|webp|gif)$/.test(file.type)) return setError(`${file.name} is not a PNG, JPG, SVG, WebP or GIF image.`);
    if (file.size > LOGO_MAX) return setError(`${file.name} is ${Math.ceil(file.size / 1024)} KB. Use an image up to 512 KB.`);
    const reader = new FileReader();
    reader.onload = () => {
      setError(null);
      onPick(String(reader.result), file.name);
    };
    reader.onerror = () => setError(`Couldn't read ${file.name}. Try another file.`);
    reader.readAsDataURL(file);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ''))} />
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          <ImageUp {...ICON_SM} />
          {name ? 'Replace image' : 'Upload image'}
        </Button>
        {name && (
          <>
            <span className="min-w-0 truncate font-mono text-xs text-ink-2">{name}</span>
            <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove ${name}`} disabled={disabled} onClick={onClear}>
              <X {...ICON_SM} />
            </Button>
          </>
        )}
      </div>
      {error ? <span className="text-xs leading-[18px] text-bad">{error}</span> : <span className={NOTE}>PNG, JPG, SVG, WebP or GIF, up to 512 KB. Shown up to 120 × 32 px.</span>}
    </div>
  );
}

/* ---------- Colour: safe swatches first, any hex after ---------- */

function ColorPicker({ label, value, onChange, disabled }: { label: string; value: string; onChange: (hex: string) => void; disabled?: boolean }) {
  const [text, setText] = useState(value);
  const shown = text.toLowerCase() === value.toLowerCase() || !HEX.test(text) ? text : value;
  const ratio = contrastOnWhite(value);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
        {ACCENTS.map((c) => {
          const on = c.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c}
              title={c}
              disabled={disabled}
              className={cn(
                'grid size-7 place-items-center rounded-full outline-none ring-offset-2 ring-offset-card focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 pointer-coarse:size-11',
                on && 'ring-2 ring-foreground',
              )}
              style={{ background: c }}
              onClick={() => {
                onChange(c);
                setText(c);
              }}
            >
              {on && <Check size={14} strokeWidth={2.5} className="text-white" />}
            </button>
          );
        })}
        <Input
          aria-label={`${label}, hex`}
          className="h-8 w-[104px] font-mono text-[13px]"
          value={shown}
          disabled={disabled}
          maxLength={7}
          onChange={(e) => {
            const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
            setText(v);
            if (HEX.test(v)) onChange(v.toLowerCase());
          }}
          onBlur={() => setText(value)}
        />
      </div>
      {!HEX.test(text) && text !== value ? (
        <span className="text-xs leading-[18px] text-bad">Enter a colour as # and 6 hex digits, e.g. #1d5fd1.</span>
      ) : (
        ratio < 4.5 && <span className="text-xs leading-[18px] text-warn">Contrast with white is {ratio.toFixed(1)}:1. Text in this colour may be hard to read; pick a darker one.</span>
      )}
    </div>
  );
}

/* ---------- Look (IM-25): every choice is a plain control, saved with the template ---------- */

export function LookForm({ draft, onChange }: { draft: Template; onChange: (patch: Partial<Template>) => void }) {
  const look = lookOf(draft);
  const set = (patch: Partial<TemplateLook>) => {
    const next = { ...look, ...patch };
    /* The table switch in an email is the same value as "Report table" in the content. */
    const table = next.blocks.find((b) => b.id === 'table');
    onChange(draft.kind === 'email' && table ? { look: next, includeReport: table.on } : { look: next });
  };
  const move = (i: number, by: -1 | 1) => {
    const blocks = [...look.blocks];
    [blocks[i], blocks[i + by]] = [blocks[i + by], blocks[i]];
    set({ blocks });
  };
  return (
    <FieldGroup className="form">
      <Field label="Accent colour" hint="Used for the header, the table title and lines.">
        <ColorPicker label="Accent colour" value={look.accent} onChange={(accent) => set({ accent })} />
      </Field>
      <Field label="Logo">
        <div className="flex flex-col gap-2">
          <ChipRadio
            label="Logo"
            value={look.logo}
            onChange={(logo) => set({ logo })}
            options={[
              { id: 'soc', label: 'SOC mark' },
              { id: 'customer', label: "Customer's logo" },
              { id: 'upload', label: 'Own image' },
              { id: 'none', label: 'No logo' },
            ]}
          />
          {look.logo === 'customer' && <span className={NOTE}>The logo from the customer's letterhead, or their code when they have no logo.</span>}
          {look.logo === 'upload' && (
            <LogoUpload name={look.logoData ? look.logoName : undefined} onPick={(logoData, logoName) => set({ logoData, logoName })} onClear={() => set({ logoData: undefined, logoName: undefined })} />
          )}
        </div>
      </Field>
      <div className="form-2">
        <Field label="Header">
          <ChipRadio
            label="Header style"
            small
            value={look.header}
            onChange={(header) => set({ header })}
            options={[
              { id: 'band', label: 'Colour band' },
              { id: 'line', label: 'Underline' },
              { id: 'plain', label: 'Plain' },
              { id: 'none', label: 'None' },
            ]}
          />
        </Field>
        <Field label="Header and sign-off">
          <ChipRadio
            label="Alignment"
            small
            value={look.align}
            onChange={(align) => set({ align })}
            options={[
              { id: 'left', label: 'Left' },
              { id: 'center', label: 'Centre' },
            ]}
          />
        </Field>
        <Field label="Table">
          <ChipRadio
            label="Table style"
            small
            value={look.table}
            onChange={(table) => set({ table })}
            options={[
              { id: 'lines', label: 'Lines' },
              { id: 'striped', label: 'Striped' },
              { id: 'boxed', label: 'Boxed' },
            ]}
          />
        </Field>
        <Field label="Spacing">
          <ChipRadio
            label="Spacing"
            small
            value={look.density}
            onChange={(density) => set({ density })}
            options={[
              { id: 'comfortable', label: 'Comfortable' },
              { id: 'compact', label: 'Compact' },
            ]}
          />
        </Field>
      </div>
      {/* A report's body is its frame's sections; only an email has blocks to order. */}
      {draft.kind === 'email' && (
        <Field label="Blocks, top to bottom" hint="Switch a block off to hide it. Use the arrows to change the order.">
          <ol className="flex flex-col divide-y rounded-lg border" aria-label="Blocks in order">
            <li className="flex min-h-11 items-center gap-2 px-3 text-[13px] text-muted-foreground">Header {look.header === 'none' ? '(off)' : ''}</li>
            {look.blocks.map((b, i) => (
              <li key={b.id} className="flex min-h-11 items-center gap-2 py-1 pr-1.5 pl-3">
                <Toggle checked={b.on} label={`Show ${BLOCK_LABEL[b.id]}`} onChange={(on) => set({ blocks: look.blocks.map((x) => (x.id === b.id ? { ...x, on } : x)) })} />
                <span className={cn('min-w-0 flex-1 text-[13px]', !b.on && 'text-muted-foreground line-through')}>{BLOCK_LABEL[b.id]}</span>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${BLOCK_LABEL[b.id]} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp {...ICON_SM} />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${BLOCK_LABEL[b.id]} down`} disabled={i === look.blocks.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown {...ICON_SM} />
                </Button>
              </li>
            ))}
          </ol>
        </Field>
      )}
      <div>
        <Button type="button" variant="link" size="inline" disabled={!draft.look} onClick={() => onChange(draft.kind === 'email' ? { look: undefined, includeReport: true } : { look: undefined })}>
          <RotateCcw {...ICON_SM} />
          Reset to the default look
        </Button>
      </div>
    </FieldGroup>
  );
}

/* ---------- Preview (IM-28): what the customer gets, with the unsaved draft, one or two customers at a time ---------- */

/* One customer's copy: the mail as it arrives (sender, To, subject, body, attachment), or the report page. */
function PreviewCopy({ kind, draft, letterheadDraft, customer }: { kind: TemplateKind; draft: Template | null; letterheadDraft: Letterhead | null; customer: Customer }) {
  const { incidents, templates, rules, customers, letterheads, smtps } = useStore();
  const inc = sampleCase(incidents, customer, null);
  const report = kind === 'report' && draft ? draft : resolveTemplate('report', customer, inc.logSource, templates, rules, customers).template;
  const mail = kind === 'email' ? (draft ?? resolveTemplate('email', customer, null, templates, rules, customers).template) : null;
  const letterhead = letterheadDraft && letterheadDraft.customerId === customer.id ? (letterheadDraft.on ? letterheadDraft : null) : letterheadFor(customer, letterheads);
  const smtp = smtpOf(customer, smtps);
  const to = customer.departments.filter((d) => d.autoSend && d.line === 'to').flatMap((d) => d.contacts);
  const head = (
    <span className="flex flex-wrap items-center gap-1.5 text-[13px]">
      <b className="font-medium">{customer.name}</b>
      {letterhead ? <Pill tone="green">Letterhead on</Pill> : <Pill tone="gray">No letterhead</Pill>}
      <span className={NOTE}>
        {kind === 'email' ? mail?.name : report.name} · incident <span className="font-mono">{inc.id}</span>
      </span>
    </span>
  );
  return (
    <section className="flex min-w-0 flex-col gap-2" aria-label={`Preview for ${customer.name}`}>
      {head}
      {mail ? (
        <article className="paper mailmsg">
          <dl className="mailmsg-head">
            <div>
              <dt>From</dt>
              <dd>
                {smtp.fromName} <span className="muted">{smtp.from}</span>
              </dd>
            </div>
            <div>
              <dt>{LINE_LABEL.to}</dt>
              <dd>
                <span className="mailmsg-to">
                  {to.slice(0, 3).map((c) => (
                    <span key={c.email} className="mailmsg-addr">
                      {c.email}
                    </span>
                  ))}
                  {to.length > 3 && <span className="muted text-xs">+{to.length - 3}</span>}
                </span>
              </dd>
            </div>
            <div>
              <dt>Subject</dt>
              <dd>
                <b className="mailmsg-subject">{fill(mail.subject, inc, customer)}</b>
              </dd>
            </div>
          </dl>
          <div className="mailmsg-body">
            <Letter tpl={mail} report={report} inc={inc} customer={customer} letterhead={letterhead} />
          </div>
          <div className="mailmsg-attach">
            <span className="mailmsg-file">
              <FileText {...ICON_SM} />
              <span className="mono">{inc.id}.pdf</span>
              <span className="muted">{customer.encryption.enabled ? 'Encrypted PDF' : 'PDF'}</span>
            </span>
          </div>
        </article>
      ) : (
        <div className="paper">
          <Letter tpl={report} report={report} inc={inc} customer={customer} letterhead={letterhead} />
        </div>
      )}
    </section>
  );
}

export function PreviewDialog({
  kind: kindIn,
  draft,
  letterheadDraft = null,
  customerId,
  unsaved,
  canSwitchKind,
  onClose,
}: {
  kind: TemplateKind;
  /* The template as it is in the editor, saved or not; null shows what each customer gets today. */
  draft: Template | null;
  letterheadDraft?: Letterhead | null;
  customerId: string;
  unsaved: boolean;
  canSwitchKind?: boolean;
  onClose: () => void;
}) {
  const { customers, letterheads } = useStore();
  const [kind, setKind] = useState(kindIn);
  const [a, setA] = useState(customerId);
  /* The second customer, beside the first; on by default with the next customer whose letterhead differs. */
  const hasLetterhead = (c: Customer) => (letterheadDraft?.customerId === c.id ? letterheadDraft.on : !!letterheadFor(c, letterheads));
  const first = customers.find((c) => c.id === a) ?? customers[0];
  const contrast = customers.find((c) => c.id !== first.id && hasLetterhead(c) !== hasLetterhead(first)) ?? customers.find((c) => c.id !== first.id) ?? first;
  const [b, setB] = useState<string | null>(contrast.id);
  const second = b ? customers.find((c) => c.id === b && c.id !== first.id) ?? null : null;
  const picker = (label: string, value: string, onPick: (id: string) => void, skip?: string) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className={cn(NOTE, 'w-[86px] flex-none')}>{label}</span>
      <ToggleGroup type="single" variant="outline" size="sm" spacing={1} rovingFocus={false} aria-label={label} className="flex-wrap" value={value} onValueChange={(id) => id && onPick(id)}>
        {customers.map((c) => (
          <ToggleGroupItem key={c.id} value={c.id} disabled={c.id === skip} aria-label={`${c.name}${hasLetterhead(c) ? ', has a letterhead' : ''}`} title={`${c.name}${hasLetterhead(c) ? ' · letterhead on' : ''}`} className={cn(TILE_CHIP, 'relative w-11')}>
            {c.code}
            {hasLetterhead(c) && <span className="absolute -top-1 -right-1 size-2 rounded-full bg-ok ring-2 ring-card" aria-hidden />}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="flex h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[1240px] flex-col gap-0 overflow-hidden rounded-xl bg-card p-0 sm:max-w-[1240px] max-sm:h-dvh max-sm:w-screen max-sm:rounded-none">
        <DialogHeader className="flex-none flex-row items-start gap-3 border-b px-5 pt-4 pb-3 text-left">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <DialogTitle className="flex flex-wrap items-center gap-2 text-lg leading-7 font-semibold">
              <span className="[overflow-wrap:anywhere]">Preview{draft ? ` · ${draft.name || 'New template'}` : ''}</span>
              {unsaved && <Pill tone="amber">Unsaved changes</Pill>}
            </DialogTitle>
            <DialogDescription className="text-[13px] leading-5">
              {unsaved ? 'Shows your latest changes. Nothing is saved until you save.' : 'Shows what the customer gets, with their letterhead and a sample incident.'}
            </DialogDescription>
            <div className="flex flex-col gap-1.5">
              {canSwitchKind && (
                <Segmented
                  label="Preview type"
                  value={kind}
                  onChange={setKind}
                  options={[
                    { id: 'email', label: 'Email' },
                    { id: 'report', label: 'Report' },
                  ]}
                />
              )}
              {picker('Customer', first.id, setA)}
              {second ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  {picker('Compare with', second.id, setB, first.id)}
                  <Button variant="link" size="inline" onClick={() => setB(null)}>
                    Show one
                  </Button>
                </div>
              ) : (
                <div>
                  <Button variant="outline" size="sm" onClick={() => setB(contrast.id)}>
                    Compare with another customer
                  </Button>
                </div>
              )}
            </div>
          </div>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close preview">
              <X />
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className={cn('grid min-h-0 flex-1 items-start gap-5 overflow-auto overscroll-contain bg-surface-2 p-5 max-sm:p-3', second && 'md:grid-cols-2')}>
          <PreviewCopy kind={kind} draft={kind === kindIn ? draft : null} letterheadDraft={letterheadDraft} customer={first} />
          {second && <PreviewCopy kind={kind} draft={kind === kindIn ? draft : null} letterheadDraft={letterheadDraft} customer={second} />}
        </div>
        <DialogFooter className="flex-none flex-row justify-end gap-2 border-t px-5 py-3">
          <Button onClick={onClose}>{unsaved ? 'Back to editing' : 'Close preview'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Letterheads (IM-27): one letterhead per customer, around whatever template they get ---------- */

const blankLetterhead = (c: Customer, by: string): Letterhead => ({
  customerId: c.id,
  on: true,
  color: ACCENTS[1],
  logo: 'mark',
  title: c.name,
  tagline: '',
  address: '',
  notice: 'ข้อมูลในเอกสารนี้เป็นความลับ สำหรับผู้รับที่ระบุเท่านั้น',
  border: 'line',
  updatedAt: Date.now(),
  updatedBy: by,
});

export function LetterheadsView() {
  const { customers, letterheads, saveLetterhead, removeLetterhead, toast, me, can, incidents, templates, rules } = useStore();
  const canManage = can('templates', 'manage');
  const [picked, setPicked] = useState(customers[0].id);
  const customer = customers.find((c) => c.id === picked) ?? customers[0];
  const saved = letterheads.find((f) => f.customerId === customer.id) ?? null;
  const [draft, setDraft] = useState<Letterhead | null>(saved);
  const [pending, setPending] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<Letterhead>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const go = (id: string) => {
    setPicked(id);
    setDraft(letterheads.find((f) => f.customerId === id) ?? null);
    setPending(null);
  };
  const pick = (id: string) => (dirty ? setPending(id) : go(id));
  const save = () => {
    if (!draft) return;
    const next = { ...draft, title: draft.title.trim(), updatedAt: Date.now(), updatedBy: me.name };
    const before = saved;
    saveLetterhead(next);
    setDraft(next);
    toast(`Saved the letterhead for ${customer.name}`, () => (before ? saveLetterhead(before) : removeLetterhead(next.customerId)));
  };
  const remove = () => {
    if (!saved) return;
    removeLetterhead(customer.id);
    setDraft(null);
    toast(`Removed the letterhead for ${customer.name}`, () => saveLetterhead(saved));
  };
  const inc = sampleCase(incidents, customer, null);
  const mail = resolveTemplate('email', customer, null, templates, rules, customers).template;
  const report = resolveTemplate('report', customer, inc.logSource, templates, rules, customers).template;
  const statusOf = (c: Customer) => {
    const f = letterheads.find((x) => x.customerId === c.id);
    return !f ? 'none' : f.on ? 'on' : 'off';
  };

  return (
    <div className="page">
      <div className="tpl">
        <div className="tpl-grid">
          <Card variant="pane" role="region" aria-label={`Letterhead for ${customer.name}`} className={cn('tw @container/tw gap-3.5 pt-4 pb-0', dirty && 'shadow-[inset_0_2px_0_var(--accent)]')}>
            <CardHeader className="tw-head items-start gap-x-3 gap-y-1.5 @max-md/tw:has-data-[slot=card-action]:grid-cols-1">
              <CardTitle className="text-xl leading-7 [overflow-wrap:anywhere]">Letterhead for {customer.name}</CardTitle>
              <CardDescription className="flex flex-col items-start gap-1.5">
                <span className="inline-flex flex-wrap gap-1.5">
                  {dirty ? <Pill tone="amber">Unsaved</Pill> : draft ? draft.on ? <Pill tone="green">On</Pill> : <Pill tone="gray">Off</Pill> : <Pill tone="gray">No letterhead</Pill>}
                </span>
                <span className={NOTE}>A letterhead is the customer's own header and footer: a header with their logo and name, and a footer with their address and a confidentiality line. It goes around every email and report they get, whichever template is used.</span>
              </CardDescription>
              <CardAction className="gap-1.5 self-start @max-md/tw:col-start-1 @max-md/tw:row-span-1 @max-md/tw:row-start-auto @max-md/tw:justify-self-start">
                {canManage && draft && (
                  <Button disabled={!dirty || !draft.title.trim()} onClick={save}>
                    <Check {...ICON_SM} />
                    Save
                  </Button>
                )}
                {dirty && (
                  <Button variant="outline" onClick={() => setDraft(saved)}>
                    Discard changes
                  </Button>
                )}
                <Button variant="outline" onClick={() => setPreview(true)}>
                  <Eye {...ICON_SM} />
                  Preview
                </Button>
                {canManage && saved && (
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove the letterhead for ${customer.name}`} title="Remove letterhead" onClick={remove}>
                    <Trash2 {...ICON_SM} />
                  </Button>
                )}
              </CardAction>
            </CardHeader>

            {pending && (
              <Alert variant="warning" className="tw-pending mx-4 flex w-auto flex-wrap items-center gap-x-3 gap-y-2 [&>svg]:translate-y-0">
                <AlertTitle className="flex-1">You have unsaved changes to this letterhead</AlertTitle>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    disabled={!draft?.title.trim()}
                    onClick={() => {
                      save();
                      go(pending);
                    }}
                  >
                    Save and continue
                  </Button>
                  <Button variant="outline" size="sm" className="border-bad text-bad hover:text-bad dark:border-bad" onClick={() => go(pending)}>
                    Discard changes
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
                    Keep editing
                  </Button>
                </div>
              </Alert>
            )}

            <div className="tw-body tw-edit">
              {draft ? (
                <fieldset disabled={!canManage} className="min-w-0">
                  <FieldGroup className="form">
                    {!canManage && <p className={NOTE}>You can view letterheads. Changing them needs the right to manage templates.</p>}
                    <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                      <span className="flex flex-col">
                        <span className="text-[13px] font-medium">Use this letterhead</span>
                        <span className={NOTE}>Off keeps the settings but sends without the letterhead.</span>
                      </span>
                      <Toggle checked={draft.on} disabled={!canManage} label="Use this letterhead" onChange={(on) => set({ on })} />
                    </div>
                    <Field label="Letterhead colour">
                      <ColorPicker label="Letterhead colour" value={draft.color} disabled={!canManage} onChange={(color) => set({ color })} />
                    </Field>
                    <Field label="Logo">
                      <div className="flex flex-col gap-2">
                        <ChipRadio
                          label="Letterhead logo"
                          disabled={!canManage}
                          value={draft.logo}
                          onChange={(logo) => set({ logo })}
                          options={[
                            { id: 'mark', label: `Code tile ${customer.code}` },
                            { id: 'upload', label: 'Logo image' },
                            { id: 'none', label: 'No logo' },
                          ]}
                        />
                        {draft.logo === 'upload' && (
                          <LogoUpload
                            name={draft.logoData ? draft.logoName : undefined}
                            disabled={!canManage}
                            onPick={(logoData, logoName) => set({ logoData, logoName })}
                            onClear={() => set({ logoData: undefined, logoName: undefined })}
                          />
                        )}
                      </div>
                    </Field>
                    <div className="form-2">
                      <Field label="Name on the letterhead" hint={!draft.title.trim() ? <span className="text-bad">Enter a name.</span> : undefined}>
                        <Input value={draft.title} aria-invalid={!draft.title.trim()} onChange={(e) => set({ title: e.target.value })} />
                      </Field>
                      <Field label="Line under the name">
                        <Input value={draft.tagline} placeholder="e.g. ฝ่ายเทคโนโลยีสารสนเทศ" onChange={(e) => set({ tagline: e.target.value })} />
                      </Field>
                    </div>
                    <Field label="Address in the footer">
                      <Textarea rows={2} value={draft.address} onChange={(e) => set({ address: e.target.value })} />
                    </Field>
                    <Field label="Confidentiality line">
                      <Input value={draft.notice} onChange={(e) => set({ notice: e.target.value })} />
                    </Field>
                    <Field label="Border">
                      <ChipRadio
                        label="Border"
                        small
                        disabled={!canManage}
                        value={draft.border}
                        onChange={(border) => set({ border })}
                        options={[
                          { id: 'none', label: 'None' },
                          { id: 'line', label: 'Thin line' },
                          { id: 'double', label: 'Double line' },
                        ]}
                      />
                    </Field>
                    {saved && (
                      <span className={NOTE}>
                        Last edited {fmtDate(saved.updatedAt)} · {saved.updatedBy}
                      </span>
                    )}
                  </FieldGroup>
                </fieldset>
              ) : (
                <EmptyState title={`${customer.name} has no letterhead`} className="items-start self-start rounded-lg border border-dashed px-4 py-6 text-left">
                  <span className={NOTE}>Their email and reports go out as the template draws them.</span>
                  {canManage && (
                    <Button className="mt-2" onClick={() => setDraft(blankLetterhead(customer, me.name))}>
                      Add a letterhead
                    </Button>
                  )}
                </EmptyState>
              )}
              <div className="tw-edit-preview" aria-live="polite">
                <span className={NOTE}>
                  {customer.code} email · {mail.name} · incident <span className="font-mono">{inc.id}</span>
                </span>
                <div className="paper">
                  <div className="mail">
                    <p className="mail-subject">{fill(mail.subject, inc, customer)}</p>
                    <Letter tpl={mail} report={report} inc={inc} customer={customer} letterhead={draft?.on ? draft : null} />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card variant="pane" role="region" aria-label="Customers and their letterheads" className="tl gap-0 border-l py-0 max-[900px]:border-b max-[900px]:border-l-0">
            <div className="tl-tools flex flex-col gap-1 border-b px-4 pt-4 pb-3">
              <span className="text-[13px] font-medium">Customers</span>
              <span className={NOTE}>
                {plural(letterheads.filter((f) => f.on).length, 'customer')} with a letterhead on, {customers.length - letterheads.length} without one.
              </span>
            </div>
            <ItemGroup className="tl-list gap-2 p-4">
              {customers.map((c) => {
                const f = c.id === customer.id ? draft : letterheads.find((x) => x.customerId === c.id);
                const state = statusOf(c);
                const active = c.id === customer.id;
                return (
                  <Item key={c.id} role="listitem" variant="outline" className={cn('rounded-lg bg-card p-0 hover:bg-surface-2', active && 'picked border-picked bg-picked hover:bg-picked')}>
                    <button className="flex min-h-11 w-full items-center gap-3 rounded-lg p-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-pressed={active} onClick={() => pick(c.id)}>
                      <span
                        className={cn('grid h-7 w-10 flex-none place-items-center rounded-md font-mono text-xs font-semibold', f ? 'text-white' : 'border border-dashed border-line-2 text-muted-foreground')}
                        style={f ? { background: f.color } : undefined}
                        aria-hidden
                      >
                        {c.code}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[13px] font-medium">{c.name}</span>
                        <span className={NOTE}>{state === 'on' ? `Letterhead on · ${f?.border === 'none' ? 'no border' : f?.border === 'double' ? 'double border' : 'thin border'}` : state === 'off' ? 'Letterhead off' : 'No letterhead'}</span>
                      </span>
                      {state === 'on' ? <Pill tone="green">On</Pill> : state === 'off' ? <Pill tone="gray">Off</Pill> : null}
                    </button>
                  </Item>
                );
              })}
            </ItemGroup>
          </Card>
        </div>
      </div>
      {preview && <PreviewDialog kind="email" canSwitchKind draft={null} letterheadDraft={draft ?? { ...blankLetterhead(customer, me.name), on: false }} customerId={customer.id} unsaved={dirty} onClose={() => setPreview(false)} />}
    </div>
  );
}
