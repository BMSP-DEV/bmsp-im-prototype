import type { ReactNode } from 'react';
import { cn } from '@/components/lib/utils';

export const NOTE = 'text-xs leading-[18px] text-muted-foreground';
export const LINK = 'text-brand underline-offset-4 hover:underline';

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b p-4 last:border-b-0">
      <h3 className="mb-2 flex items-baseline gap-2 text-sm leading-[22px] font-medium">
        {title}
        {aside && <span className="text-xs font-normal text-muted-foreground">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Fact({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs leading-[18px] text-muted-foreground">{label}</dt>
      <dd className={cn('text-[13px] leading-5 break-words', mono && 'font-mono')}>{children ?? <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}
