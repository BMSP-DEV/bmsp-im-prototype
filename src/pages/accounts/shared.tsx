import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { ACCOUNT_STATE_LABEL, atLeast, type AccountState, type ResourceDef } from '../../accounts';
import { fmtAge, fmtDateTime, fmtTime } from '../../lib';
import { Pill, Segmented, type Tone } from '../../ui';
import type { AccessLevel, Account, AccountRole, Customer, ResourceId, RoleSide } from '../../types';

export const NOTE = 'text-xs leading-[18px] text-muted-foreground';
export const LINK = 'text-brand underline-offset-4 hover:underline';
export const TOUCH = 'pointer-coarse:min-h-11';

/* Locked is the only emergency. Waiting states are amber or in-progress blue; a suspension is a decision, so it is grey. */
const STATE_TONE: Record<AccountState, Tone | null> = {
  active: null,
  locked: 'red',
  'setup-2fa': 'amber',
  invited: 'blue',
  'invite-expired': 'amber',
  suspended: 'gray',
};

export function StateTag({ state }: { state: AccountState }) {
  const tone = STATE_TONE[state];
  if (!tone) return <span className="text-xs leading-5 whitespace-nowrap text-ink-2">{ACCOUNT_STATE_LABEL[state]}</span>;
  return <Pill tone={tone}>{ACCOUNT_STATE_LABEL[state]}</Pill>;
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/* "14:02" today, "8 Dec 2026 14:02" before. */
export const fmtWhen = (ts: number, now: number) => (sameDay(ts, now) ? fmtTime(ts) : fmtDateTime(ts));

/* Under a minute reads as just now, never "0 min ago". */
export const ago = (ts: number, now: number) => (now - ts < 60_000 ? 'just now' : `${fmtAge(now - ts)} ago`);

/* mm:ss until a moment, for the lock. */
export function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const roleOf = (roles: AccountRole[], id: string) => roles.find((r) => r.id === id);

export function customerNames(ids: string[] | null, customers: Customer[]): string {
  if (ids === null) return 'All customers';
  return ids.map((id) => customers.find((c) => c.id === id)?.name ?? id).join(', ');
}

/* A level includes the ones below it, so the sentence of every level up to the chosen one is what the person can do. */
export function sentencesFor(def: ResourceDef, role: { side: RoleSide; grants: Record<ResourceId, AccessLevel> }): string[] {
  const level = role.grants[def.id];
  const adds = role.side === 'customer' && def.customerAdds ? def.customerAdds : def.adds;
  return def.levels.filter((l) => l !== 'none' && atLeast(level, l)).map((l) => adds[l] ?? def.adds[l] ?? '').filter(Boolean);
}

/* Customers are picked from the list, never typed. */
export function CustomerPicker({ side, value, onChange, customers, idPrefix }: { side: 'soc' | 'customer'; value: string[] | null; onChange: (v: string[] | null) => void; customers: Customer[]; idPrefix: string }) {
  const list = value ?? [];
  const toggle = (id: string) => onChange(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return (
    <div className="grid gap-2">
      {side === 'soc' && (
        <Segmented
          label="Customer access"
          value={value === null ? 'all' : 'some'}
          onChange={(v) => onChange(v === 'all' ? null : [])}
          options={[
            { id: 'all', label: 'All customers' },
            { id: 'some', label: 'Specific customers' },
          ]}
        />
      )}
      {value === null ? (
        <p className={NOTE}>Sees every customer now, and any added later.</p>
      ) : (
        <ul className="grid rounded-lg border">
          {customers.map((c) => (
            <li key={c.id} className="border-b last:border-b-0">
              <label htmlFor={`${idPrefix}-${c.id}`} className="flex min-h-9 cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[13px] leading-5 hover:bg-surface-2 pointer-coarse:min-h-11">
                <Checkbox id={`${idPrefix}-${c.id}`} checked={list.includes(c.id)} onCheckedChange={() => toggle(c.id)} />
                <span className="min-w-0 flex-1">{c.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* A person in a list: round mark, short name, and a second line. */
export function PersonCell({ a, sub, dim }: { a: Account; sub?: ReactNode; dim?: boolean }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', dim && 'opacity-60')}>
      <span className="grid size-7 flex-none place-items-center rounded-full bg-brand-wash text-xs font-medium text-brand" aria-hidden="true">
        {a.name.charAt(0)}
      </span>
      <span className="grid min-w-0">
        <span className="truncate font-medium">{a.short}</span>
        {sub && <span className="truncate text-xs leading-[18px] text-muted-foreground">{sub}</span>}
      </span>
    </span>
  );
}

/* One heading style for every pane of the page: the people inspector and the role detail alike. */
export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b p-4 last:border-b-0">
      <h3 className="mb-2 flex items-baseline gap-2 text-sm leading-[22px] font-medium">
        {title}
        {aside && <span className="ml-auto text-xs font-normal text-muted-foreground">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Fact({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={NOTE}>{label}</dt>
      <dd className={cn('text-[13px] leading-5 break-words', mono && 'font-mono')}>{children}</dd>
    </div>
  );
}

/* What the store said when it refused, in its own words, with a way forward beside it when there is one. */
export function Refusal({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-2 gap-y-2 rounded-lg bg-bad-wash px-3 py-2 text-[13px] leading-5" role="alert">
      <TriangleAlert className="mt-0.5 size-4 flex-none text-bad" aria-hidden="true" />
      <p className="min-w-0 flex-[1_1_200px]">{text}</p>
      {children}
    </div>
  );
}
