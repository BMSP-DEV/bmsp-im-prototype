import { useState } from 'react';
import { Bell as BellIcon, CheckCheck, Settings2 } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NOTICE_KIND_LABEL } from './accounts';
import { fmtDayMonth, fmtTime, navigate, useNow } from './lib';
import { useStore } from './store';
import type { Notice, NoticeKind } from './types';

/* The bell: a popover from every page's top bar. Must not import ./shell (the shell imports this file). */

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/* Only what needs a hand soon carries a status colour; a reply is news, not an alarm. */
const KIND_TONE: Partial<Record<NoticeKind, string>> = { 'account-locked': 'text-bad', 'mail-failed': 'text-bad', 'sla-risk': 'text-warn', 'report-late': 'text-warn' };

export function Bell() {
  const { notices, unreadNotices, account, readNotice, readAllNotices, customerOf } = useStore();
  const [open, setOpen] = useState(false);
  const now = useNow(30_000);
  const today = notices.filter((n) => sameDay(n.at, now));
  const earlier = notices.filter((n) => !sameDay(n.at, now));
  const isRead = (n: Notice) => n.readBy.includes(account.id);

  const go = (n: Notice) => {
    readNotice(n.id);
    setOpen(false);
    window.location.hash = n.href.replace(/^#/, '');
  };

  const group = (label: string, list: Notice[]) =>
    list.length > 0 && (
      <section aria-label={label}>
        <h3 className="sticky top-0 z-[1] bg-popover px-4 pt-2.5 pb-1 text-xs leading-[18px] font-medium text-muted-foreground">{label}</h3>
        <ul>
          {list.map((n) => {
            const read = isRead(n);
            return (
              <li key={n.id} className="group/notice relative" data-notice={n.id} data-read={read}>
                <button type="button" className="grid w-full grid-cols-[8px_minmax(0,1fr)] gap-x-2.5 px-4 py-2.5 text-left outline-none hover:bg-surface-2 focus-visible:bg-surface-2 pointer-coarse:py-3" onClick={() => go(n)}>
                  <span className={cn('mt-[7px] size-2 rounded-full', read ? 'bg-transparent' : 'bg-brand')} aria-hidden="true" />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="flex items-baseline gap-2 text-xs leading-[18px]">
                      <span className={cn('truncate font-medium', KIND_TONE[n.kind] ?? 'text-ink-2')}>{NOTICE_KIND_LABEL[n.kind]}</span>
                      <span className="ml-auto flex-none font-mono text-muted-foreground">{sameDay(n.at, now) ? fmtTime(n.at) : `${fmtDayMonth(n.at)} ${fmtTime(n.at)}`}</span>
                    </span>
                    <span className={cn('text-[13px] leading-5', read ? 'text-ink-2' : 'font-medium text-foreground')}>
                      {n.title}
                      {!read && <span className="sr-only"> (unread)</span>}
                    </span>
                    <span className="line-clamp-2 text-xs leading-[18px] text-muted-foreground">{n.text}</span>
                    {n.customerId && !n.title.includes(customerOf(n.customerId)?.name ?? '\u0000') && <span className="truncate text-xs leading-[18px] text-muted-foreground">{customerOf(n.customerId)?.name}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" className={cn('relative ml-auto flex-none pointer-coarse:size-11 [.page-bar-tools+&]:ml-0 [&+.live-clock]:ml-1! [&+.live-clock]:border-l [&+.live-clock]:pl-3', open && 'bg-accent')} aria-label={unreadNotices ? `Notifications, ${unreadNotices} unread` : 'Notifications'} title="Notifications">
          <BellIcon />
          {unreadNotices > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 font-mono text-[10px] leading-none font-medium text-[var(--accent-ink)] ring-2 ring-card pointer-coarse:top-1 pointer-coarse:right-1" data-bell-count aria-hidden="true">
              {unreadNotices > 99 ? '99+' : unreadNotices}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="flex max-h-[min(560px,var(--radix-popover-content-available-height))] w-[min(400px,calc(100vw-16px))] flex-col gap-0 overflow-hidden p-0" aria-label="Notifications">
        <header className="flex h-12 flex-none items-center gap-2 border-b pr-2 pl-4">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {unreadNotices > 0 && <span className="font-mono text-xs text-muted-foreground">{unreadNotices} unread</span>}
          <Button variant="ghost" size="sm" className="ml-auto text-ink-2 pointer-coarse:min-h-11" disabled={unreadNotices === 0} onClick={readAllNotices}>
            <CheckCheck />
            Mark all as read
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto overscroll-contain pb-1">
          {group('Today', today)}
          {group('Earlier', earlier)}
          {notices.length === 0 && (
            <div className="grid justify-items-center gap-1 px-6 py-10 text-center">
              <p className="text-sm font-medium">No notifications</p>
              <p className="text-xs leading-[18px] text-muted-foreground">You only get notifications for customers you can see, of the kinds turned on in My account.</p>
            </div>
          )}
        </div>
        <footer className="flex h-11 flex-none items-center border-t px-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-ink-2 pointer-coarse:min-h-11"
            onClick={() => {
              setOpen(false);
              navigate('/me/notices');
            }}
          >
            <Settings2 />
            Choose notifications
          </Button>
        </footer>
      </PopoverContent>
    </Popover>
  );
}
