import type { ReactNode } from 'react';
import { useStore } from '../../store';
import type { Customer } from '../../types';
import { cn } from '@/components/lib/utils';
import { CardAction, CardHeader, CardTitle } from '@/components/ui/card';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';

/* Small muted text: a code, a count, a date beside the thing it belongs to. */
export const NOTE = 'text-xs leading-[18px] text-muted-foreground';

/* Every customer setting saves as it changes, says so, and can be taken back from the toast. */
export function useSaveCustomer(customer: Customer) {
  const { updateCustomer, toast } = useStore();
  return (message: string, patch: (c: Customer) => Customer) => {
    const before = customer;
    updateCustomer(customer.id, patch);
    toast(message, () => updateCustomer(customer.id, () => before));
  };
}

/* One setting: its name, and its value when it has one, on the left; the control on the right. */
export function SettingRow({ title, value, children }: { title: string; value?: ReactNode; children: ReactNode }) {
  return (
    <Item size="sm" className="flex-nowrap gap-4 p-0">
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle role="heading" aria-level={4}>
          {title}
        </ItemTitle>
        {value && <ItemDescription className={cn(NOTE, 'line-clamp-none text-pretty')}>{value}</ItemDescription>}
      </ItemContent>
      <ItemActions>{children}</ItemActions>
    </Item>
  );
}

/* The head of a pane that runs a table edge to edge: the title on the left, the action on the right, a line under it. */
export function TableCardHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <CardHeader className="border-b pt-4 pb-3">
      <CardTitle aria-level={3}>{title}</CardTitle>
      {action && <CardAction>{action}</CardAction>}
    </CardHeader>
  );
}
