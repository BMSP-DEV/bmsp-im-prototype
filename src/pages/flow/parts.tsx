import type { ReactNode } from 'react';
import { fmtTime, VIOLATION_SEVERITY_LABEL } from '../../lib';
import { Pill } from '../../ui';
import type { ViolationSeverity } from '../../types';
import { cn } from '@/components/lib/utils';

export const NOTE = 'text-xs leading-[18px] text-muted-foreground';
export const LINK = 'text-brand underline-offset-4 hover:underline';

/* The result of the last run or retry, kept beside the thing it was about until the next one. */
export interface Outcome {
  ok: boolean;
  text: string;
  at: number;
  what: string;
}

export function Result({ ok, text, at, what }: Outcome) {
  return (
    <div className="flex items-start gap-2 text-[13px] leading-5" role="status">
      <Pill tone={ok ? 'green' : 'red'}>{ok ? 'สำเร็จ' : 'ไม่สำเร็จ'}</Pill>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className={cn(!ok && 'font-mono text-xs')}>{text}</span>
        <span className={cn(NOTE, 'block')}>
          {what} <span className="font-mono">{fmtTime(at, true)}</span>
        </span>
      </span>
    </div>
  );
}

const SEV_DOT: Record<ViolationSeverity, string> = {
  critical: 'bg-[var(--sev-critical)]',
  high: 'bg-[var(--sev-high)]',
  medium: 'bg-[var(--sev-medium)]',
  low: 'bg-[var(--sev-low)]',
  info: 'border border-ink-3',
};

export function SevDot({ severity }: { severity: ViolationSeverity }) {
  return <span className={cn('size-2 flex-none rounded-full', SEV_DOT[severity])} aria-hidden="true" />;
}

export function Sev({ severity, className }: { severity: ViolationSeverity; className?: string }) {
  return (
    <span className={cn('inline-flex flex-none items-center gap-1.5 text-xs leading-5 font-medium whitespace-nowrap text-foreground', className)}>
      <SevDot severity={severity} />
      {VIOLATION_SEVERITY_LABEL[severity]}
    </span>
  );
}

export function Section({ title, aside, flush, children }: { title: string; aside?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section className={cn('border-b last:border-b-0', flush ? 'pt-3' : 'p-4')}>
      <h3 className={cn('mb-2 flex items-baseline gap-2 text-sm leading-[22px] font-medium', flush && 'px-4')}>
        {title}
        {aside && <span className="text-xs font-normal text-muted-foreground">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Fact({ label, mono, wide, children }: { label: string; mono?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-xs leading-[18px] text-muted-foreground">{label}</dt>
      <dd className={cn('text-[13px] leading-5 break-words', mono && 'font-mono')}>{children ?? <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}
