import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { cn } from '@/components/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { KEYCLOAK_ACCOUNT_URL, LEVEL_LABEL, NOTICE_KIND_LABEL, NOTICE_KINDS, RESOURCES, ROLE_SIDE_LABEL } from '../accounts';
import { useRoute } from '../lib';
import { PageBar } from '../shell';
import { useStore } from '../store';
import type { AccessLevel, NoticeKind, ResourceId } from '../types';
import { customerNames, Fact, LINK, NOTE, sentencesFor, TOUCH } from './accounts/shared';
import { SecuronixTokenSection } from './admin/Token';

/* What IM2 knows about you and what it sends you. Password, 2FA and devices belong to Keycloak's own account page. */

const SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'notices', label: 'Notifications' },
  /* SOC accounts only. */
  { id: 'securonix', label: 'Securonix token' },
  { id: 'sign-in', label: 'Password and devices' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

/* When each kind is sent, and what a role must reach for it to arrive at all (the same rule the store sends by). */
const KIND: Record<NoticeKind, { when: string; needs: [ResourceId, AccessLevel] | null }> = {
  'customer-reply': { when: 'A customer replies on an incident assigned to you, or on an unassigned one', needs: ['cases', 'edit'] },
  'sla-risk': { when: 'An incident assigned to you has under 25% of its SLA left, or breaches it', needs: ['cases', 'edit'] },
  'mail-held': { when: 'An email to a customer is waiting for review before sending', needs: ['deliveries', 'edit'] },
  'mail-failed': { when: 'An email to a customer fails to send', needs: ['deliveries', 'edit'] },
  'report-late': { when: 'A report edition is past its due date', needs: ['reports', 'edit'] },
  'account-locked': { when: 'Keycloak locks someone’s account after repeated wrong passwords', needs: ['accounts', 'edit'] },
  'soc-reply': { when: 'The SOC team replies on one of your organization’s incidents', needs: null },
};

export function MyAccountPage() {
  const route = useRoute();
  const { role } = useStore();
  const sections = SECTIONS.filter((s) => s.id !== 'securonix' || role === 'soc');
  const [at, setAt] = useState<SectionId>('profile');
  const jump = (id: SectionId) => {
    setAt(id);
    document.getElementById(`me-${id}`)?.scrollIntoView({ block: 'start' });
  };
  /* The bell's settings link lands on the notification section. */
  const target = sections.find((s) => s.id === route[1])?.id;
  useEffect(() => {
    if (target) jump(target);
  }, [target]);

  return (
    <>
      <PageBar title="My account" />
      <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)] max-md:block max-md:overflow-auto">
        <nav className="border-r p-2 max-md:hidden" aria-label="My account sections">
          <ul className="grid gap-0.5">
            {sections.map((s) => (
              <li key={s.id}>
                <button type="button" className={cn('flex h-9 w-full items-center rounded-md px-3 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60', at === s.id ? 'bg-accent font-medium text-foreground' : 'text-ink-2')} aria-current={at === s.id ? 'true' : undefined} onClick={() => jump(s.id)}>
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div
          className="min-h-0 overflow-auto scroll-smooth [scrollbar-gutter:var(--sb-gutter)] max-md:overflow-visible motion-reduce:scroll-auto"
          onScroll={(e) => {
            const top = e.currentTarget.getBoundingClientRect().top;
            const seen = sections.filter((s) => (document.getElementById(`me-${s.id}`)?.getBoundingClientRect().top ?? Infinity) - top < 80).pop();
            if (seen && seen.id !== at) setAt(seen.id);
          }}
        >
          <div className="max-w-[760px]">
            <Profile />
            <Notices />
            {/* The chosen Admin Console version draws this block, heading included. */}
            {role === 'soc' && (
              <div id="me-securonix">
                <SecuronixTokenSection />
              </div>
            )}
            <SignIn />
            <div className="h-[30vh] max-md:hidden" aria-hidden="true" />
          </div>
        </div>
      </div>
    </>
  );
}

function Block({ id, title, lead, children }: { id: SectionId; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section id={`me-${id}`} className="scroll-mt-0 border-b px-6 py-5 max-md:px-4" aria-labelledby={`me-${id}-title`}>
      <h2 id={`me-${id}-title`} className="text-base leading-6 font-medium">
        {title}
      </h2>
      {lead && <p className="mt-0.5 text-[13px] leading-5 text-ink-2">{lead}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Profile() {
  const { account, myRole, customers } = useStore();
  const reach = myRole ? RESOURCES.filter((d) => myRole.grants[d.id] !== 'none') : [];
  return (
    <Block id="profile" title="Profile" lead="Your name, role and customer access are changed by the SOC team’s Users &amp; roles admins.">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 max-sm:grid-cols-1">
        <Fact label="Name">{account.name}</Fact>
        <Fact label="Name on incidents and logs">{account.short}</Fact>
        <Fact label="Email" mono>
          {account.email}
        </Fact>
        <Fact label="Job title">{account.title || <span className="text-muted-foreground">Not set</span>}</Fact>
        <Fact label="Role">
          {myRole?.name} <span className="text-muted-foreground">· {myRole ? ROLE_SIDE_LABEL[myRole.side] : ''}</span>
        </Fact>
        <Fact label="Customer access">{customerNames(account.customers, customers)}</Fact>
      </dl>
      <h3 className="mt-5 mb-1.5 text-sm leading-[22px] font-medium">What your role can do</h3>
      <ul className="grid rounded-lg border" data-reach>
        {myRole &&
          reach.map((d) => (
            <li key={d.id} className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-x-4 border-b px-3 py-2 text-[13px] leading-5 last:border-b-0 max-sm:grid-cols-1">
              <span>
                <span className="font-medium">{d.label}</span> <span className="text-muted-foreground">· {LEVEL_LABEL[myRole.grants[d.id]]}</span>
              </span>
              <span className="text-ink-2">{sentencesFor(d, myRole).join(' · ')}</span>
            </li>
          ))}
      </ul>
    </Block>
  );
}

function Notices() {
  const { account, role, can, noticePrefs, saveNoticePrefs, toast } = useStore();
  const kinds = NOTICE_KINDS[role].filter((k) => !KIND[k].needs || can(...(KIND[k].needs as [ResourceId, AccessLevel])));
  const set = (kind: NoticeKind, channel: 'bell' | 'email', on: boolean) => {
    const undo = saveNoticePrefs({ ...noticePrefs, [kind]: { ...noticePrefs[kind], [channel]: on } });
    toast(`${NOTICE_KIND_LABEL[kind]}: ${channel === 'bell' ? 'bell' : 'email'} ${on ? 'on' : 'off'}`, undo);
  };
  return (
    <Block
      id="notices"
      title="Notifications"
      lead={
        <>
          You only get notifications about customers you can see, never about what you did yourself. Email goes to <span className="font-mono">{account.email}</span>.
        </>
      }
    >
      {kinds.length === 0 ? (
        <p className="rounded-lg border px-3 py-2.5 text-[13px] leading-5 text-ink-2">Your role is view only, so nothing needs your action and no notifications are sent to you.</p>
      ) : (
        <table className="w-full border-separate border-spacing-0 text-[13px] leading-5" data-notice-prefs>
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="border-b py-1.5 text-left font-medium">Event</th>
              <th className="w-20 border-b py-1.5 text-center font-medium">Bell</th>
              <th className="w-20 border-b py-1.5 text-center font-medium">Email</th>
            </tr>
          </thead>
          <tbody>
            {kinds.map((k) => (
              <tr key={k} data-kind={k}>
                <th scope="row" className="border-b py-2.5 pr-3 text-left font-normal">
                  <span className="block font-medium">{NOTICE_KIND_LABEL[k]}</span>
                  <span className="block text-xs leading-[18px] text-muted-foreground">{KIND[k].when}</span>
                </th>
                {(['bell', 'email'] as const).map((ch) => (
                  <td key={ch} className="border-b py-2.5 text-center align-middle">
                    <span className="inline-grid min-h-6 place-items-center pointer-coarse:min-h-11 pointer-coarse:min-w-11">
                      <Switch checked={noticePrefs[k][ch]} onCheckedChange={(on) => set(k, ch, on)} aria-label={`${NOTICE_KIND_LABEL[k]} ${ch === 'bell' ? 'in the bell' : 'by email'}`} data-channel={ch} />
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className={cn(NOTE, 'mt-3')}>
        Microsoft Teams channels and team mailboxes are set for the whole team in Admin Console, not per person.{' '}
        {can('admin', 'view') && (
          <a className={LINK} href="#/admin">
            Open Admin Console
          </a>
        )}
      </p>
    </Block>
  );
}

/* IM2 has no password form of its own: the same Keycloak sign-in serves every system of the SOC. */
function SignIn() {
  return (
    <Block id="sign-in" title="Password and devices" lead="Manage your password, 2FA and signed-in devices on the account page of Keycloak, which you use to sign in to IM2.">
      <Button asChild variant="outline" className={TOUCH}>
        <a href={KEYCLOAK_ACCOUNT_URL} target="_blank" rel="noreferrer">
          Open Keycloak account page
          <ExternalLink />
        </a>
      </Button>
      <p className={cn(NOTE, 'mt-2')}>Lost the phone you use for 2FA? Ask a Users &amp; roles admin to reset your 2FA, then set it up again at your next sign-in.</p>
    </Block>
  );
}
