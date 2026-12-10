import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, TriangleAlert } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { replaceRoute } from '../../lib';
import type { Done } from '../../store';
import { ICON_SM, type Tone } from '../../ui';

export { ago, Fact, fmtWhen, LINK, NOTE, Refusal, TOUCH } from '../accounts/shared';

/* The page's address and the one rights flag, read once by AdminPage. */
export interface AdminCtx {
  base: string;
  canManage: boolean;
}
export const Ctx = createContext<AdminCtx>({ base: 'admin', canManage: false });
export const useAdmin = () => useContext(Ctx);

/* Moves inside the console without filling the back button, as the other settings pages do. */
export function useGo() {
  const { base } = useAdmin();
  return (path = '') => replaceRoute(`/${base}${path}`);
}
export const hrefOf = (base: string, path: string) => `#/${base}${path}`;

const DAY = 86_400_000;

/* A date field holds a day; the secret runs to the end of it. */
export const dayValue = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const endOfDay = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d, 23, 59).getTime() : NaN;
};
export const inDays = (n: number) => Date.now() + n * DAY;

export const HEAD = 'sticky top-0 z-[var(--z-sticky)] grid border-b bg-surface px-4 py-2 text-xs leading-[18px] font-medium text-muted-foreground max-md:hidden';
export const SCROLL = 'min-h-0 flex-1 overflow-auto [scrollbar-gutter:var(--sb-gutter)]';

/* A state banner at the top of a sheet: what is wrong, since when, what it breaks, and the one thing to do. */
const BANNER: Partial<Record<Tone, string>> = { red: 'bg-bad-wash', amber: 'bg-warn-wash', blue: 'bg-info-wash', gray: 'bg-raised' };
const BANNER_ICON: Partial<Record<Tone, string>> = { red: 'text-bad', amber: 'text-warn', blue: 'text-info', gray: 'text-ink-3' };
export function Banner({ tone, title, children, action }: { tone: Tone; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 text-[13px] leading-5', BANNER[tone])} role={tone === 'red' ? 'alert' : 'status'} data-banner={tone}>
      <TriangleAlert className={cn('mt-0.5 size-4 flex-none', BANNER_ICON[tone])} aria-hidden="true" />
      <div className="grid min-w-0 flex-[1_1_220px] gap-0.5">
        <p className="font-medium">{title}</p>
        {children && <div className="text-ink-2">{children}</div>}
      </div>
      {action && <div className="flex flex-none flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/* The IM2 places that stop when something fails, each a link. */
export function Breaks({ items, lead = 'Affects' }: { items: { label: string; href: string }[]; lead?: string }) {
  if (!items.length) return null;
  return (
    <span>
      {lead}{' '}
      {items.map((b, i) => (
        <span key={b.label}>
          {i > 0 && ', '}
          <a className="text-brand underline-offset-4 hover:underline" href={b.href}>
            {b.label}
          </a>
        </span>
      ))}
    </span>
  );
}

/* One section of a sheet, divided by a full-bleed line. */
export function Part({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('-mx-5 border-b px-5 pt-3 pb-4 last:border-b-0', className)}>
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm leading-[22px] font-medium">
        {title}
        {aside && <span className="ml-auto text-xs font-normal text-muted-foreground">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

/* Typed into once, never read back. Show/hide works only while typing; paste works. */
export function SecretInput({ id, value, onChange, invalid, autoFocus, placeholder }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean; autoFocus?: boolean; placeholder?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup className="pointer-coarse:min-h-11">
      <InputGroupInput
        id={id}
        type={shown ? 'text' : 'password'}
        autoComplete="new-password"
        spellCheck={false}
        autoFocus={autoFocus}
        className="font-mono"
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label={shown ? 'Hide value' : 'Show value'} aria-pressed={shown} onClick={() => setShown(!shown)} className="pointer-coarse:size-9">
          {shown ? <EyeOff /> : <Eye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/* Replace a write-only secret: one field, an expiry, and the store's answer inline. */
export function SecretForm({
  id,
  label,
  expiry,
  defaultDays = 365,
  submit,
  onSubmit,
  onCancel,
  onDirty,
  note,
}: {
  id: string;
  label: string;
  /* none: no date (Teams webhooks); optional: a date or "never"; required: always a date. */
  expiry: 'none' | 'optional' | 'required';
  defaultDays?: number;
  submit: string;
  onSubmit: (value: string, expiresAt: number | null) => Done;
  onCancel: () => void;
  onDirty?: (dirty: boolean) => void;
  note?: ReactNode;
}) {
  const [value, setValue] = useState('');
  const [never, setNever] = useState(false);
  const [day, setDay] = useState(() => dayValue(inDays(defaultDays)));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    onDirty?.(value.length > 0);
    return () => onDirty?.(false);
  }, [value, onDirty]);
  const send = () => {
    if (!value.trim()) return setError(`Paste the new ${label}.`);
    const at = expiry === 'none' || never ? null : endOfDay(day);
    if (at !== null && !(at > Date.now())) return setError('Expiry date must be in the future.');
    const done = onSubmit(value, at);
    if (!done.ok) setError(done.text);
  };
  return (
    <form
      className="grid gap-3 rounded-lg border p-3"
      noValidate
      data-secret-form={id}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-[13px] leading-5 font-medium text-ink-2">
          New {label}
        </label>
        <SecretInput
          id={id}
          value={value}
          autoFocus
          invalid={!!error && !value.trim()}
          onChange={(v) => {
            setValue(v);
            setError(null);
          }}
        />
        <p className="text-xs leading-[18px] text-muted-foreground">{note ?? 'Once saved, IM2 never shows this value again. It keeps only who set it and when.'}</p>
      </div>
      {expiry !== 'none' && (
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-day`} className="text-[13px] leading-5 font-medium text-ink-2">
            Expires
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Input id={`${id}-day`} type="date" className="w-44 font-mono pointer-coarse:min-h-11" value={day} disabled={never} onChange={(e) => setDay(e.target.value)} />
            {expiry === 'optional' && (
              <label className="flex items-center gap-2 text-[13px] leading-5 pointer-coarse:min-h-11">
                <Checkbox checked={never} onCheckedChange={(v) => setNever(v === true)} />
                No expiry
              </label>
            )}
          </div>
        </div>
      )}
      {error && (
        <p className="text-[13px] leading-5 text-bad" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" data-action className="pointer-coarse:min-h-11">
          <KeyRound {...ICON_SM} />
          {submit}
        </Button>
        <Button type="button" variant="ghost" className="pointer-coarse:min-h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/* A new key, shown this once. It cannot close until the person says it is stored; Esc and the backdrop ask first. */
export function KeyOnce({ secret, name, prefix, rotated, onDone }: { secret: string; name: string; prefix: string; rotated?: string; onDone: () => void }) {
  const [stored, setStored] = useState(false);
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      /* Clipboard can be blocked; the key stays on screen to select by hand. */
      document.getElementById('key-once-value')?.focus();
    }
    setCopied(true);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && (stored ? onDone() : setAsking(true))}>
      <DialogContent showCloseButton={false} className="gap-0 rounded-xl bg-card p-0 sm:max-w-[600px]" data-key-once onEscapeKeyDown={(e) => !stored && (e.preventDefault(), setAsking(true))}>
        <DialogHeader className="px-6 pt-5 pb-2 text-left">
          <DialogTitle className="text-xl leading-8 font-semibold">{rotated ? 'New key' : 'Key'} for {name}</DialogTitle>
          <DialogDescription className="text-[13px] leading-5">Shown only this once. IM2 does not store this key. Once you close this window, only <span className="font-mono">{prefix}</span> stays visible.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 px-6 pt-2 pb-4">
          <div className="flex items-stretch gap-2">
            <input
              id="key-once-value"
              readOnly
              value={secret}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-line-2 bg-surface-2 px-3 py-2 font-mono text-[13px] leading-5 break-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              aria-label="New key"
              data-secret
            />
            <Button variant="outline" onClick={copy} className="h-auto pointer-coarse:min-h-11">
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          {rotated && <p className="text-[13px] leading-5 text-ink-2">{rotated}</p>}
          <label className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] leading-5 pointer-coarse:min-h-11">
            <Checkbox className="mt-0.5" checked={stored} onCheckedChange={(v) => setStored(v === true)} data-stored />
            <span>I stored this key in the calling system's secret store</span>
          </label>
        </div>
        <DialogFooter className="flex-row justify-end gap-2 border-t px-6 py-3.5">
          {asking ? (
            <div className="flex w-full flex-wrap items-center gap-2" role="alert">
              <span className="flex-[1_1_220px] font-medium">You haven't confirmed the key is stored. If you close now, you can't see it again.</span>
              <Button variant="outline" autoFocus onClick={() => setAsking(false)}>
                Back to the key
              </Button>
              <Button variant="outline" className="border-bad text-bad hover:text-bad dark:border-bad" onClick={onDone}>
                Close without storing
              </Button>
            </div>
          ) : (
            <Button disabled={!stored} onClick={onDone} className="pointer-coarse:min-h-11" data-close-key>
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* A status word with its dot, or quiet text when nothing is wrong: healthy never paints the page green. */
export function StateWord({ tone, children }: { tone: Tone; children: ReactNode }) {
  if (tone === 'green') return <span className="text-xs leading-5 whitespace-nowrap text-ink-2">{children}</span>;
  const dot = { red: 'bg-bad', amber: 'bg-warn', blue: 'bg-info', gray: 'bg-ink-3', orange: 'bg-[var(--orange)]', accent: 'bg-brand', green: 'bg-ok' }[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs leading-5 font-medium whitespace-nowrap">
      <span className={cn('size-2 flex-none rounded-full', dot)} aria-hidden="true" />
      {children}
    </span>
  );
}
