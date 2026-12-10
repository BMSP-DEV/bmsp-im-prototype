import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast as sonner } from 'sonner';
import { CUSTOMER_VIEW_ID, CUSTOMERS, INCIDENTS, IOCS, TEMPLATE_RULES, TEMPLATES, VIOLATIONS, incidentFromViolations, nextViolation } from './mock';
import { fmtDate, fmtDateTime, plural, useStored } from './lib';
import {
  ADMIN_EVENTS,
  API_CLIENTS,
  API_SCOPES,
  apiClientProblem,
  CHECKS_KEPT,
  connectionState,
  CONNECTIONS,
  FAULTS,
  newApiKey,
  NOTIFY_CHANNEL_KIND_LABEL,
  NOTIFY_CHANNELS,
  NOTIFY_EVENTS,
  NOTIFY_ROUTES,
  oldKeyLive,
  ROTATE_OVERLAP_MAX_H,
  SECURONIX_TOKENS,
  securonixUser,
  simulateCheck,
  simulatePost,
  UNUSED_DAYS,
  type AdminEvent,
  type AdminEventKind,
  type ApiClient,
  type ApiClientInput,
  type ApiClientPatch,
  type Connection,
  type NotifyChannel,
  type NotifyChannelInput,
  type NotifyRoute,
  type NotifyRouteInput,
  type SecuronixToken,
} from './admin';
import { accessProblem, ACCOUNTS, atLeast, AUTH_EVENTS, canManageAccounts, commentNotice, DEFAULT_NOTICE_PREFS, fitGrants, LEVEL_LABEL, levelIn, NOTICES, noticesFor, resourceOf, RESOURCES, roleProblems, ROLES, SESSIONS, shortName, SIGN_IN_POLICY } from './accounts';
import { draftAttempt, judge, needsAction, nextSendId, recipientsFor, SENDS, SMTP_CONFIGS, smtpOf } from './sends';
import { POLICY_RULES, POLICY_SEEN, ruleFor } from './policies';
import { CHANNELS, FLOW_ITEMS, nextFlowCaseSeq } from './flows';
import { DEFAULT_SILENCE_H, SOURCES, UNMAPPED_GROUPS } from './sources';
import { issueState, normalizeSections, planEmails, REPORT_ISSUES, REPORT_PLANS, REPORT_STATE_LABEL, reportContent, reportFileName, WAF_LINKS, type ReportCtx } from './reports';
import type {
  AccessLevel,
  Account,
  AccountRole,
  AccountSession,
  AuthEvent,
  AuthEventKind,
  Customer,
  Delivery,
  FlowItem,
  Incident,
  IngestChannel,
  Ioc,
  LogSource,
  Notice,
  NoticePrefs,
  PolicyRule,
  PolicySeen,
  ReportInputs,
  ReportIssue,
  ReportPlan,
  ReportSectionId,
  ResourceId,
  Role,
  SendAttempt,
  SignInPolicy,
  SmtpConfig,
  Template,
  TemplateRule,
  UnmappedGroup,
  Violation,
  WafLink,
} from './types';

interface Store {
  incidents: Incident[];
  customers: Customer[];
  iocs: Ioc[];
  /* The side of the signed-in account's role: SOC staff or customer staff. */
  role: Role;
  /* The signed-in account; `me.name` is its short name, the one written on cases and logs. */
  me: { name: string; title: string };
  account: Account;
  myRole: AccountRole | undefined;
  /* Does the signed-in role reach this area at this level? Every action that changes data asks the same question. */
  can: (resource: ResourceId, level?: AccessLevel) => boolean;
  /* The customers the account may see (all of them when its access is "All customers"). */
  myCustomers: Customer[];
  seesCustomer: (customerId: string) => boolean;
  /* The customers being looked at: the scope picker's choice inside the account's access, never empty. */
  scopeIds: string[];
  /* For customer staff: the customer they belong to. */
  ownCustomerId: string | null;
  scope: string[] | null;
  setScope: (scope: string[] | null) => void;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  toast: (message: string, undo?: () => void) => void;
  flashId: string | null;
  flash: (id: string) => void;
  customerOf: (id: string) => Customer;
  visible: Incident[];
  updateIncident: (id: string, patch: (inc: Incident) => Incident, log?: string) => void;
  addIncidents: (items: Incident[]) => void;
  updateCustomer: (id: string, patch: (customer: Customer) => Customer) => void;
  /* log: a line for the history of the case the values came from. It rides on the IoC right, not on cases edit. */
  addIocs: (items: Omit<Ioc, 'id'>[], log?: string) => void;
  removeIoc: (item: Ioc, log?: string) => void;
  restoreIoc: (item: Ioc, log?: string) => void;
  shortcuts: boolean;
  setShortcuts: (on: boolean) => void;
  templates: Template[];
  rules: TemplateRule[];
  saveTemplate: (template: Template) => void;
  removeTemplate: (id: string) => void;
  saveRule: (rule: TemplateRule) => void;
  removeRule: (id: string) => void;
  /* Violations in the customers being viewed. New arrivals wait in `incoming` until the analyst takes them in,
     so the list never moves under the pointer. */
  violations: Violation[];
  incoming: Violation[];
  takeIncoming: () => void;
  /* Both return an undo that puts every touched violation back exactly as it was. */
  ackViolations: (ids: string[], note: string) => () => void;
  openCaseFromViolations: (ids: string[]) => { caseId: string; undo: () => void } | null;
  /* Every attempt to mail a case to its customer in the customers being viewed, newest first. */
  sends: SendAttempt[];
  /* One case's attempts whatever the scope, so a case opened by link still shows its mail. */
  sendsOf: (incidentId: string) => SendAttempt[];
  smtps: SmtpConfig[];
  /* Save adds or replaces by id; undo is saving the earlier copy again. Only one config is ever the Default. */
  saveSmtp: (cfg: SmtpConfig) => void;
  removeSmtp: (id: string) => void;
  /* Connects with the stored secret and records the result on the config. */
  testSmtp: (id: string) => { ok: boolean; text: string };
  /* An analyst sends from the case. The attempt is judged like any other and logged even when it fails;
     on success the case gets its delivery and moves to "sent". */
  sendCase: (input: SendInput) => SendAttempt | null;
  /* Lets a held mail go as prepared. It can still fail, for instance when the sender is broken. */
  approveSend: (id: string) => SendAttempt;
  rejectSend: (id: string, note: string) => () => void;
  /* A new attempt for the same case with today's settings; the old one is kept and marked as taken over. */
  retrySend: (id: string) => SendAttempt;
  /* For a mail whose outcome is unknown: someone checked that the customer has it. Returns an undo. */
  confirmDelivered: (id: string, note: string) => () => void;
  /* Auto Incident Policy rules and the Policy names each SIEM raised, in the customers being viewed. */
  policies: PolicyRule[];
  policySeen: PolicySeen[];
  /* Adds or replaces each rule by id, all at once. The undo puts every touched rule back as it was. */
  savePolicies: (rules: PolicyRule[]) => () => void;
  removePolicies: (ids: string[]) => () => void;
  /* Intake channels and the alerts they could not finish, in the customers being viewed. */
  channels: IngestChannel[];
  flowItems: FlowItem[];
  /* Runs the channel now. A good run reads everything since its cursor, so a late channel catches up. */
  runChannel: (id: string) => { ok: boolean; text: string };
  setChannelEnabled: (id: string, on: boolean) => () => void;
  /* Puts a new key on the channel. Write-only; an error caused by the old key clears. */
  renewChannelSecret: (id: string) => void;
  /* For a failure that may clear by itself. Opens the case when the channel works again. */
  retryFlowItem: (id: string) => { ok: boolean; text: string; caseId?: string };
  /* A person decides it is a case: opens one in their name. */
  openCaseFromFlow: (id: string) => { caseId: string; undo: () => void } | null;
  dismissFlowItem: (id: string, note: string) => () => void;
  /* Log sources and the resource groups nobody has bound, in the customers being viewed. */
  sources: LogSource[];
  unmappedGroups: UnmappedGroup[];
  /* Hours with no log before a source without its own threshold counts as stopped. */
  silenceH: number;
  setSilenceH: (hours: number) => () => void;
  /* Adds or replaces each source by id, all at once. The undo puts every touched source back as it was. */
  saveSources: (list: LogSource[]) => () => void;
  removeSources: (ids: string[]) => () => void;
  /* The customer was told the source stopped (note), or that note is taken back (null). */
  noticeSource: (id: string, note: string | null) => () => void;
  /* Keeps the source in the list without watching it, with the reason; or watches it again. */
  setSourceWatch: (id: string, watch: boolean, note: string | null) => () => void;
  /* Binds a resource group by adding the sources it holds. */
  bindGroup: (resourceGroup: string, list: LogSource[]) => () => void;
  /* Not a customer's group (a test feed, a lab): it leaves the list with the reason. */
  dismissGroup: (resourceGroup: string, note: string) => () => void;
  dismissedGroups: (UnmappedGroup & { by: string; at: number; note: string })[];
  /* Report plans, their issues and the WAF connections, in the customers being viewed. */
  reportPlans: ReportPlan[];
  reportIssues: ReportIssue[];
  wafLinks: WafLink[];
  /* What reportContent(plan, issue, reportCtx, now) reads: the store's own lists, so a report matches every page. */
  reportCtx: ReportCtx;
  /* Adds or replaces by id, stamped with who and when; the cover is kept first and on. */
  saveReportPlan: (plan: ReportPlan) => () => void;
  saveIssueInputs: (issueId: string, inputs: ReportInputs) => () => void;
  /* Leaves a section out of this edition only, or puts it back. */
  skipIssueSection: (issueId: string, sectionId: ReportSectionId, skip: boolean) => () => void;
  /* Builds the issue again from today's data. */
  rebuildIssue: (issueId: string) => () => void;
  /* Mails the issue to the plan's recipients. Refused while a check holds it or after a failed send; cannot be taken back. */
  sendIssue: (issueId: string) => { ok: boolean; text: string };
  /* Clears the failed send and sends again. If a check now holds the issue it is not sent, and its state says why. */
  retryIssue: (issueId: string) => { ok: boolean; text: string };
  /* Accounts, roles, sessions and the sign-in log. Every action checks the signed-in role itself, so a hidden
     button is never the only guard, and logs who did what. */
  accounts: Account[];
  roles: AccountRole[];
  sessions: AccountSession[];
  /* The session this browser is signed in with. */
  sessionId: string | null;
  authEvents: AuthEvent[];
  /* Read-only: Keycloak's realm settings as IM2 shows them. */
  signInPolicy: SignInPolicy;
  inviteAccount: (input: InviteInput) => Done & { id?: string };
  resendInvite: (id: string) => Done;
  cancelInvite: (id: string) => Done;
  /* Role, customers, name or title. Takes effect on the person's next click: rights are read on every request. */
  updateAccount: (id: string, patch: AccountPatch) => Done;
  suspendAccount: (id: string, note: string) => Done;
  restoreAccount: (id: string) => Done;
  unlockAccount: (id: string) => Done;
  /* The authenticator is forgotten and every session ends; the person sets it up again at the next sign-in. No undo. */
  resetTwoFactor: (id: string, note: string) => Done;
  revokeSession: (sessionId: string) => Done;
  /* Signs the account out everywhere but this browser (or everywhere, for someone else's account). */
  revokeSessions: (accountId: string) => Done;
  saveRole: (role: AccountRole) => Done;
  removeRole: (id: string) => Done;
  /* Signing in is Keycloak's. The prototype keeps only whether this browser is signed in: the product's sign-out
     goes to Keycloak's logout. */
  signedIn: boolean;
  signOut: () => void;
  /* Prototype only: become another account without signing in. */
  switchAccount: (id: string) => void;
  /* The bell: notices that reach the signed-in account, newest first. */
  notices: Notice[];
  unreadNotices: number;
  readNotice: (id: string, read?: boolean) => void;
  readAllNotices: () => void;
  noticePrefs: NoticePrefs;
  saveNoticePrefs: (prefs: NoticePrefs) => () => void;
  /* Admin Console (admin.ts). Every action needs Admin Console at Manage, checks it itself and adds a line to
     adminEvents. Secrets, webhooks and keys are write-only: no action keeps one or gives one back, except a new key,
     returned once so the screen can show it. */
  connections: Connection[];
  /* Checks now, as IM2's own checks do, and keeps the result first in the connection's checks. */
  testConnection: (id: string) => Done;
  /* Replaces the secret. A failing connection passes from its next check. No undo: the old secret is gone. */
  setConnectionSecret: (id: string, value: string, expiresAt: number | null) => Done;
  /* Turning off needs a note. */
  setConnectionEnabled: (id: string, on: boolean, note: string) => Done;
  saveConnection: (id: string, fields: { url: string; account: string }) => Done;
  notifyChannels: NotifyChannel[];
  notifyRoutes: NotifyRoute[];
  /* Posts a test card (Teams) or a test mail (mailbox) and keeps the result as the channel's lastPost. */
  testNotifyChannel: (id: string) => Done;
  /* Teams only. A channel failing on its old webhook works from its next post. No undo. */
  setNotifyWebhook: (id: string, url: string) => Done;
  /* Adds (no id) or replaces. Undo is offered unless a webhook was given. */
  saveNotifyChannel: (input: NotifyChannelInput) => Done & { id?: string };
  /* Refused while any route still sends to the channel. */
  removeNotifyChannel: (id: string) => Done;
  /* Replaces the whole list. A route without an id gets one; minSeverity is cleared for events without a severity. */
  saveNotifyRoutes: (routes: NotifyRouteInput[]) => Done;
  apiClients: ApiClient[];
  /* `secret` is the new key, given back this once and kept nowhere. */
  createApiClient: (input: ApiClientInput) => Done & { id?: string; secret?: string };
  /* A new key; the current one keeps working for overlapHours (0 to ROTATE_OVERLAP_MAX_H; 0 ends it now). */
  rotateApiClient: (id: string, overlapHours: number) => Done & { secret?: string };
  /* Ends a rotation's overlap now: only the new key works from here. */
  endOldKey: (id: string) => Done;
  /* A key nobody called for UNUSED_DAYS is still wanted; needs a note on when it is used. Restarts the clock. */
  keepApiClient: (id: string, note: string) => Done;
  updateApiClient: (id: string, patch: ApiClientPatch) => Done;
  /* Needs a note. Final: no undo. */
  revokeApiClient: (id: string, note: string) => Done;
  /* Newest first. */
  adminEvents: AdminEvent[];
  /* Every SOC account's token, by account id; a missing id has none. */
  securonixTokens: Record<string, SecuronixToken>;
  /* The signed-in person's token; always null for customer staff. The three actions below act on it alone and
     need a SOC account; they are personal, so they are not in adminEvents. */
  myToken: SecuronixToken | null;
  saveMyToken: (value: string, expiresAt: number) => Done;
  removeMyToken: () => Done;
  testMyToken: () => Done;
}

export type Done = { ok: boolean; text: string; undo?: () => void };
export interface InviteInput {
  name: string;
  email: string;
  title: string;
  roleId: string;
  customers: string[] | null;
}
export type AccountPatch = Partial<Pick<Account, 'roleId' | 'customers' | 'name' | 'title'>>;

export interface SendInput {
  incidentId: string;
  departmentIds: string[];
  emailTemplateId: string;
  reportTemplateId: string;
  subject: string;
  mailEdit?: Delivery['mailEdit'];
  /* The analyst made the PDF by hand in the send sheet. */
  pdfByHand?: boolean;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const value = useContext(Ctx);
  if (!value) throw new Error('StoreProvider is missing');
  return value;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [incidents, setIncidents] = useState(INCIDENTS);
  const [customers, setCustomers] = useState(CUSTOMERS);
  const [iocs, setIocs] = useState(IOCS);
  const [templates, setTemplates] = useState(TEMPLATES);
  const [rules, setRules] = useState(TEMPLATE_RULES);
  const [allViolations, setViolations] = useState(VIOLATIONS);
  const [incomingAll, setIncoming] = useState<Violation[]>([]);
  const [allSends, setSends] = useState(SENDS);
  const [smtps, setSmtps] = useState(SMTP_CONFIGS);
  const [allPolicies, setPolicies] = useState(POLICY_RULES);
  const [allChannels, setChannels] = useState(CHANNELS);
  const [allFlowItems, setFlowItems] = useState(FLOW_ITEMS);
  const [allSources, setSources] = useState(SOURCES);
  const [allGroups, setGroups] = useState(UNMAPPED_GROUPS);
  const [dismissedGroups, setDismissedGroups] = useState<Store['dismissedGroups']>([]);
  const [silenceH, setSilenceHValue] = useState(DEFAULT_SILENCE_H);
  const [allReportPlans, setReportPlans] = useState(REPORT_PLANS);
  const [allReportIssues, setReportIssues] = useState(REPORT_ISSUES);
  const [allWafLinks] = useState(WAF_LINKS);
  const [accounts, setAccounts] = useState(ACCOUNTS);
  const [roles, setRoles] = useState(ROLES);
  const [sessions, setSessions] = useState(SESSIONS);
  const [authEvents, setAuthEvents] = useState(AUTH_EVENTS);
  const [allNotices, setNotices] = useState(NOTICES);
  const [prefsByAccount, setPrefsByAccount] = useState<Record<string, NoticePrefs>>({});
  const [meId, setMeId] = useStored<string>('account', 'a-nida');
  const [signedIn, setSignedIn] = useStored<boolean>('signed-in', true);
  const [sessionId, setSessionId] = useStored<string | null>('session', 'ss-nida');
  const [scope, setScope] = useStored<string[] | null>('scope', null);
  const [theme, setTheme] = useStored<'dark' | 'light'>('theme-v4', 'dark');
  const [shortcuts, setShortcuts] = useStored<boolean>('shortcuts', true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimer = useRef<number>(undefined);

  document.documentElement.dataset.theme = theme;
  /* Read by every single-letter shortcut handler, so turning them off needs no wiring per page. */
  document.documentElement.dataset.shortcuts = shortcuts ? 'on' : 'off';

  const account = accounts.find((a) => a.id === meId) ?? accounts[0];
  const myRole = roles.find((r) => r.id === account.roleId);
  const role: Role = myRole?.side ?? 'soc';
  const me = useMemo(() => ({ name: account.short, title: account.title }), [account.short, account.title]);
  const can = useCallback((resource: ResourceId, level: AccessLevel = 'view') => atLeast(levelIn(myRole, resource), level), [myRole]);
  const allowed = account.customers;
  const seesCustomer = useCallback((id: string) => allowed === null || allowed.includes(id), [allowed]);
  const myCustomers = useMemo(() => customers.filter((c) => seesCustomer(c.id)), [customers, seesCustomer]);
  const scopeIds = useMemo(() => {
    const mine = myCustomers.map((c) => c.id);
    if (role === 'customer' || !scope) return mine;
    const picked = mine.filter((id) => scope.includes(id));
    return picked.length ? picked : mine;
  }, [myCustomers, role, scope]);
  const ownCustomerId = role === 'customer' ? (allowed?.[0] ?? CUSTOMER_VIEW_ID) : null;

  /* One toast at a time; an action that can be undone keeps its toast a little longer. */
  /* Undo puts back what the person's own action changed, which they were allowed to do, so the rights are not checked again. */
  const undoing = useRef(false);
  const toast = useCallback((message: string, undo?: () => void) => {
    sonner.dismiss();
    const run = () => {
      undoing.current = true;
      try {
        undo?.();
      } finally {
        undoing.current = false;
      }
    };
    sonner.success(message, { duration: undo ? 6000 : 3600, action: undo ? { label: 'Undo', onClick: run } : undefined });
  }, []);

  /* Marks the row that just changed, so the eye finds it when the list comes back. */
  const flash = useCallback((id: string) => {
    setFlashId(id);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashId(null), 2400);
  }, []);

  const customerOf = useCallback((id: string) => customers.find((c) => c.id === id) as Customer, [customers]);

  const visible = useMemo(() => incidents.filter((i) => scopeIds.includes(i.customerId)), [incidents, scopeIds]);

  /* A comment someone else must read becomes a notice: the customer's reply for the case's owner, the SOC's reply for
     the customer's staff. Read from refs so updateIncident keeps one identity. */
  const incidentsNow = useRef(incidents);
  incidentsNow.current = incidents;
  const accountsNow = useRef({ accounts, roles, customers });
  accountsNow.current = { accounts, roles, customers };
  const updateIncident = useCallback(
    (id: string, patch: (inc: Incident) => Incident, log?: string) => {
      const before = incidentsNow.current.find((i) => i.id === id);
      if (before) {
        const after = patch(before);
        const { accounts: people, roles: kinds, customers: all } = accountsNow.current;
        const name = all.find((c) => c.id === after.customerId)?.name ?? after.customerId;
        const added = after.comments.filter((c) => !before.comments.some((b) => b.id === c.id));
        const fresh = added.map((c) => commentNotice(after, c, people, kinds, name)).filter((n): n is Notice => n !== null);
        if (fresh.length) setNotices((list) => [...fresh, ...list]);
      }
      setIncidents((list) =>
        list.map((inc) => {
          if (inc.id !== id) return inc;
          const next = patch(inc);
          if (!log) return next;
          return {
            ...next,
            activity: [...next.activity, { id: `${id}-${next.activity.length}-${Date.now()}`, at: Date.now(), actor: me.name, text: log }],
          };
        }),
      );
    },
    [me.name],
  );

  const addIncidents = useCallback((items: Incident[]) => setIncidents((list) => [...items, ...list]), []);

  const updateCustomer = useCallback(
    (id: string, patch: (customer: Customer) => Customer) => setCustomers((list) => list.map((c) => (c.id === id ? patch(c) : c))),
    [],
  );

  const addIocs = useCallback(
    (items: Omit<Ioc, 'id'>[], log?: string) => {
      setIocs((list) => [...items.map((item, i) => ({ ...item, id: `ioc-${Date.now()}-${i}` })), ...list]);
      if (log && items[0]) updateIncident(items[0].incidentId, (x) => x, log);
    },
    [updateIncident],
  );

  const removeIoc = useCallback(
    (item: Ioc, log?: string) => {
      setIocs((list) => list.filter((i) => i.id !== item.id));
      if (log) updateIncident(item.incidentId, (x) => x, log);
    },
    [updateIncident],
  );
  const restoreIoc = useCallback(
    (item: Ioc, log?: string) => {
      setIocs((list) => [item, ...list.filter((i) => i.id !== item.id)]);
      if (log) updateIncident(item.incidentId, (x) => x, log);
    },
    [updateIncident],
  );

  /* Save adds or replaces by id, so undo is just saving the earlier copy again. */
  const saveTemplate = useCallback((t: Template) => setTemplates((list) => (list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t])), []);
  const removeTemplate = useCallback((id: string) => setTemplates((list) => list.filter((t) => t.id !== id || t.builtIn)), []);
  const saveRule = useCallback((r: TemplateRule) => setRules((list) => (list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r])), []);
  const removeRule = useCallback((id: string) => setRules((list) => list.filter((r) => r.id !== id)), []);

  /* A new detection roughly every 40 seconds, like the SIEM feed. A Securonix Policy with a live rule never reaches the
     queue: the rule opens or gathers its case, or drops it as noise. */
  const rulesNow = useRef(allPolicies);
  rulesNow.current = allPolicies;
  useEffect(() => {
    const timer = window.setInterval(() => {
      const v = nextViolation();
      if (v.source === 'Securonix' && ruleFor(rulesNow.current, v.customerId, v.policy)?.active) return;
      setIncoming((list) => [v, ...list]);
    }, 40_000);
    return () => window.clearInterval(timer);
  }, []);

  const inScope = useCallback((customerId: string) => role !== 'customer' && scopeIds.includes(customerId), [role, scopeIds]);
  const violations = useMemo(() => allViolations.filter((v) => inScope(v.customerId)), [allViolations, inScope]);
  const incoming = useMemo(() => incomingAll.filter((v) => inScope(v.customerId)), [incomingAll, inScope]);
  const takeIncoming = useCallback(() => {
    setViolations((list) => [...incomingAll, ...list]);
    setIncoming([]);
  }, [incomingAll]);

  const ackViolations = useCallback(
    (ids: string[], note: string) => {
      const before = allViolations.filter((v) => ids.includes(v.id));
      const ack = { by: me.name, at: Date.now(), note };
      setViolations((list) => list.map((v) => (ids.includes(v.id) && !v.caseId ? { ...v, ack } : v)));
      return () => setViolations((list) => list.map((v) => before.find((b) => b.id === v.id) ?? v));
    },
    [allViolations, me.name],
  );

  const openCaseFromViolations = useCallback(
    (ids: string[]) => {
      const picked = allViolations.filter((v) => ids.includes(v.id));
      const customer = customers.find((c) => c.id === picked[0].customerId) as Customer;
      const caseId = `INC-26-${String(4900 + Math.floor(Math.random() * 90)).padStart(5, '0')}`;
      setIncidents((list) => [incidentFromViolations(picked, customer, me.name, caseId), ...list]);
      setViolations((list) => list.map((v) => (ids.includes(v.id) ? { ...v, caseId } : v)));
      const undo = () => {
        setIncidents((list) => list.filter((i) => i.id !== caseId));
        setViolations((list) => list.map((v) => picked.find((b) => b.id === v.id) ?? v));
      };
      return { caseId, undo };
    },
    [allViolations, customers, me.name],
  );

  const sends = useMemo(() => allSends.filter((x) => inScope(x.customerId)), [allSends, inScope]);
  const sendsOf = useCallback((incidentId: string) => allSends.filter((x) => x.incidentId === incidentId), [allSends]);

  /* Undo for an action that also wrote to the case: the case goes back to how it was, timeline line included.
     Comments written in the meantime stay. */
  const restoreCase = useCallback((before: Incident) => {
    setIncidents((list) => list.map((i) => (i.id === before.id ? { ...before, comments: i.comments } : i)));
  }, []);

  const saveSmtp = useCallback(
    (cfg: SmtpConfig) =>
      setSmtps((list) => {
        const next = list.some((x) => x.id === cfg.id) ? list.map((x) => (x.id === cfg.id ? cfg : x)) : [...list, cfg];
        return cfg.isDefault ? next.map((x) => (x.id === cfg.id ? x : { ...x, isDefault: false })) : next;
      }),
    [],
  );
  const removeSmtp = useCallback((id: string) => setSmtps((list) => list.filter((x) => x.id !== id || x.isDefault)), []);

  const testSmtp = useCallback(
    (id: string) => {
      const cfg = smtps.find((x) => x.id === id) as SmtpConfig;
      const expired = cfg.secretExpiresAt !== null && cfg.secretExpiresAt < Date.now();
      const result = expired
        ? { ok: false, text: `Microsoft 365 refused a token: client secret expired (AADSTS7000222)` }
        : cfg.kind === 'o365'
          ? { ok: true, text: `Got a token and opened mailbox ${cfg.from}` }
          : { ok: true, text: `Connected to ${cfg.host}:${cfg.port} and authenticated` };
      setSmtps((list) => list.map((x) => (x.id === id ? { ...x, lastTest: { at: Date.now(), ...result } } : x)));
      return result;
    },
    [smtps],
  );

  /* Puts an attempt that went out onto its case: delivery, status, first-send time and a line in the activity. */
  const deliverToCase = useCallback(
    (attempt: SendAttempt, log: string, extra: Partial<Delivery> = {}) => {
      if (attempt.state !== 'sent') return;
      updateIncident(
        attempt.incidentId,
        (x) => ({
          ...x,
          pdf: 'ready',
          status: x.status === 'new' || x.status === 'investigating' ? 'sent' : x.status,
          sentAt: x.sentAt ?? attempt.at,
          deliveries: [
            ...x.deliveries,
            {
              at: attempt.at,
              by: me.name,
              recipients: attempt.recipients.map((r) => r.name),
              file: attempt.file ?? `${x.id}.pdf`,
              encrypted: attempt.encrypted,
              manual: false,
              reportTemplateId: attempt.reportTemplateId,
              emailTemplateId: attempt.emailTemplateId,
              ...extra,
            },
          ],
        }),
        log,
      );
    },
    [me.name, updateIncident],
  );

  /* A new attempt replaces every open one for the same case, so the queue never asks twice. */
  const logAttempt = useCallback((attempt: SendAttempt) => {
    setSends((list) => [attempt, ...list.map((x) => (x.incidentId === attempt.incidentId && needsAction(x) && x.id !== attempt.id ? { ...x, supersededBy: attempt.id } : x))]);
  }, []);

  const sendCase = useCallback(
    (input: SendInput) => {
      const inc = incidents.find((i) => i.id === input.incidentId) as Incident;
      const customer = customers.find((c) => c.id === inc.customerId) as Customer;
      const smtp = smtpOf(customer, smtps);
      const recipients = recipientsFor(customer, input.departmentIds);
      const at = Date.now();
      const checked = { ...inc, pdf: input.pdfByHand ? ('ready' as const) : inc.pdf };
      const attempt = draftAttempt(checked, customer, smtps, at, {
        channel: 'manual',
        by: me.name,
        subject: input.subject,
        recipients,
        emailTemplateId: input.emailTemplateId,
        reportTemplateId: input.reportTemplateId,
        smtpId: smtp.id,
        ...judge(checked, recipients, smtp, at),
      });
      logAttempt(attempt);
      const report = templates.find((t) => t.id === input.reportTemplateId);
      const mail = templates.find((t) => t.id === input.emailTemplateId);
      deliverToCase(
        attempt,
        `Sent PDF to ${recipients.map((r) => r.name).join(', ')} · Report ${report?.name} · Email ${mail?.name}${input.mailEdit ? ' (text edited for this send only)' : ''}`,
        { mailEdit: input.mailEdit, manual: !!input.pdfByHand },
      );
      if (attempt.state === 'failed') updateIncident(inc.id, (x) => x, `Failed to send email: ${attempt.detail}`);
      return attempt;
    },
    [customers, deliverToCase, incidents, logAttempt, me.name, smtps, templates, updateIncident],
  );

  /* Re-judges a logged attempt with today's case, recipients and sender. */
  const rerun = useCallback(
    (prev: SendAttempt, patch: Partial<SendAttempt>) => {
      const inc = incidents.find((i) => i.id === prev.incidentId) as Incident;
      const customer = customers.find((c) => c.id === prev.customerId) as Customer;
      const smtp = smtpOf(customer, smtps);
      const recipients = recipientsFor(customer, prev.recipients.map((r) => r.departmentId));
      const at = Date.now();
      return { ...prev, ...patch, at, smtpId: smtp.id, recipients, cause: undefined, detail: undefined, ...judge(inc, recipients, smtp, at) } as SendAttempt;
    },
    [customers, incidents, smtps],
  );

  const approveSend = useCallback(
    (id: string) => {
      const prev = allSends.find((x) => x.id === id) as SendAttempt;
      const next = rerun(prev, { review: { by: me.name, at: Date.now(), note: '' } });
      setSends((list) => list.map((x) => (x.id === id ? next : x)));
      const inc = incidents.find((i) => i.id === next.incidentId);
      if (next.state === 'sent' && inc && !inc.assignee) updateIncident(inc.id, (x) => ({ ...x, assignee: me.name }), 'Assigned to self');
      deliverToCase(next, `Reviewed and sent the prepared email to ${next.recipients.map((r) => r.name).join(', ')}`);
      if (next.state === 'failed') updateIncident(next.incidentId, (x) => x, `Reviewed the email but it failed to send: ${next.detail}`);
      return next;
    },
    [allSends, deliverToCase, incidents, me.name, rerun, updateIncident],
  );

  const rejectSend = useCallback(
    (id: string, note: string) => {
      const prev = allSends.find((x) => x.id === id) as SendAttempt;
      const before = incidents.find((i) => i.id === prev.incidentId) as Incident;
      const at = Date.now();
      setSends((list) => list.map((x) => (x.id === id ? { ...x, state: 'rejected', review: { by: me.name, at, note } } : x)));
      updateIncident(prev.incidentId, (x) => x, `Did not send the prepared email${note ? `: ${note}` : ''}`);
      return () => {
        setSends((list) => list.map((x) => (x.id === id ? prev : x)));
        restoreCase(before);
      };
    },
    [allSends, incidents, me.name, restoreCase, updateIncident],
  );

  const retrySend = useCallback(
    (id: string) => {
      const prev = allSends.find((x) => x.id === id) as SendAttempt;
      const next = rerun(prev, { id: nextSendId(), channel: 'manual', by: me.name, retryOf: prev.id, review: undefined, supersededBy: undefined });
      logAttempt(next);
      deliverToCase(next, `Resent the ${prev.state === 'unknown' ? 'email with an unknown result' : 'failed email'} to ${next.recipients.map((r) => r.name).join(', ')}`);
      if (next.state === 'failed') updateIncident(next.incidentId, (x) => x, `Resend failed: ${next.detail}`);
      return next;
    },
    [allSends, deliverToCase, logAttempt, me.name, rerun, updateIncident],
  );

  const confirmDelivered = useCallback(
    (id: string, note: string) => {
      const prev = allSends.find((x) => x.id === id) as SendAttempt;
      const before = incidents.find((i) => i.id === prev.incidentId) as Incident;
      const at = Date.now();
      const next: SendAttempt = { ...prev, state: 'sent', review: { by: me.name, at, note } };
      setSends((list) => list.map((x) => (x.id === id ? next : x)));
      deliverToCase(next, `Confirmed the customer received email ${prev.id}${note ? `: ${note}` : ''}`);
      return () => {
        setSends((list) => list.map((x) => (x.id === id ? prev : x)));
        restoreCase(before);
      };
    },
    [allSends, deliverToCase, incidents, me.name, restoreCase],
  );

  const policies = useMemo(() => allPolicies.filter((r) => inScope(r.customerId)), [allPolicies, inScope]);
  const policySeen = useMemo(() => POLICY_SEEN.filter((x) => inScope(x.customerId)), [inScope]);

  const savePolicies = useCallback(
    (list: PolicyRule[]) => {
      const before = allPolicies;
      const byId = new Map(list.map((r) => [r.id, r]));
      setPolicies((all) => [...all.map((r) => byId.get(r.id) ?? r), ...list.filter((r) => !all.some((x) => x.id === r.id))]);
      return () => setPolicies(before);
    },
    [allPolicies],
  );
  const removePolicies = useCallback(
    (ids: string[]) => {
      const before = allPolicies;
      setPolicies((all) => all.filter((r) => !ids.includes(r.id)));
      return () => setPolicies(before);
    },
    [allPolicies],
  );

  const sources = useMemo(() => allSources.filter((x) => inScope(x.customerId)), [allSources, inScope]);
  /* A group from a shared tenant belongs to nobody yet, so everyone who watches the SIEM sees it. */
  const unmappedGroups = useMemo(() => allGroups.filter((g) => g.customerId === null || inScope(g.customerId)), [allGroups, inScope]);
  const setSilenceH = useCallback(
    (hours: number) => {
      const before = silenceH;
      setSilenceHValue(hours);
      return () => setSilenceHValue(before);
    },
    [silenceH],
  );
  const saveSources = useCallback(
    (list: LogSource[]) => {
      const before = allSources;
      const byId = new Map(list.map((x) => [x.id, x]));
      setSources((all) => [...all.map((x) => byId.get(x.id) ?? x), ...list.filter((x) => !all.some((y) => y.id === x.id))]);
      return () => setSources(before);
    },
    [allSources],
  );
  const removeSources = useCallback(
    (ids: string[]) => {
      const before = allSources;
      setSources((all) => all.filter((x) => !ids.includes(x.id)));
      return () => setSources(before);
    },
    [allSources],
  );
  const patchSource = useCallback(
    (id: string, patch: (x: LogSource) => LogSource) => {
      const before = allSources;
      setSources((all) => all.map((x) => (x.id === id ? patch(x) : x)));
      return () => setSources(before);
    },
    [allSources],
  );
  const noticeSource = useCallback(
    (id: string, note: string | null) => patchSource(id, (x) => ({ ...x, notice: note === null ? null : { by: me.name, at: Date.now(), note } })),
    [patchSource, me.name],
  );
  const setSourceWatch = useCallback(
    (id: string, watch: boolean, note: string | null) => patchSource(id, (x) => ({ ...x, watch, watchNote: watch ? null : note, editedAt: Date.now(), editedBy: me.name })),
    [patchSource, me.name],
  );
  const bindGroup = useCallback(
    (resourceGroup: string, list: LogSource[]) => {
      const beforeSources = allSources;
      const beforeGroups = allGroups;
      setSources((all) => [...all, ...list]);
      setGroups((all) => all.filter((g) => g.resourceGroup !== resourceGroup));
      return () => {
        setSources(beforeSources);
        setGroups(beforeGroups);
      };
    },
    [allSources, allGroups],
  );
  const dismissGroup = useCallback(
    (resourceGroup: string, note: string) => {
      const group = allGroups.find((g) => g.resourceGroup === resourceGroup);
      if (!group) return () => {};
      const beforeGroups = allGroups;
      const beforeDismissed = dismissedGroups;
      setGroups((all) => all.filter((g) => g.resourceGroup !== resourceGroup));
      setDismissedGroups((all) => [{ ...group, by: me.name, at: Date.now(), note }, ...all]);
      return () => {
        setGroups(beforeGroups);
        setDismissedGroups(beforeDismissed);
      };
    },
    [allGroups, dismissedGroups, me.name],
  );

  const channels = useMemo(() => allChannels.filter((c) => inScope(c.customerId)), [allChannels, inScope]);
  const flowItems = useMemo(() => allFlowItems.filter((x) => inScope(x.customerId)), [allFlowItems, inScope]);
  const patchChannel = useCallback((id: string, patch: (c: IngestChannel) => IngestChannel) => setChannels((list) => list.map((c) => (c.id === id ? patch(c) : c))), []);

  const runChannel = useCallback(
    (id: string) => {
      const ch = allChannels.find((c) => c.id === id) as IngestChannel;
      const now = Date.now();
      if (ch.error) {
        patchChannel(id, (c) => ({ ...c, lastRunAt: now }));
        return { ok: false, text: ch.error.text };
      }
      const missed = Math.round((now - ch.cursorAt) / 60_000);
      /* What it reads while catching up lands in the hour in progress, sorted like any other hour. */
      const caught = Math.max(0, Math.round(missed * 1.6));
      patchChannel(id, (c) => {
        const hours = [...c.hours];
        const h = { ...hours[hours.length - 1] };
        const suppressed = Math.round(caught * 0.92);
        const merged = Math.round(caught * 0.05);
        h.received += caught;
        h.suppressed += suppressed;
        h.merged += merged;
        h.unruled += caught - suppressed - merged;
        hours[hours.length - 1] = h;
        return { ...c, lastRunAt: now, lastOkAt: now, cursorAt: now, hours };
      });
      return { ok: true, text: missed > ch.everyMin ? `Caught up on a ${missed}-min backlog: ${plural(caught, 'event')}.` : 'Ran. No backlog.' };
    },
    [allChannels, patchChannel],
  );

  const setChannelEnabled = useCallback(
    (id: string, on: boolean) => {
      const before = allChannels.find((c) => c.id === id) as IngestChannel;
      /* Turning it back on starts reading from now; whatever arrived while it was off is not pulled in. */
      patchChannel(id, (c) => ({ ...c, enabled: on, ...(on ? { cursorAt: Date.now(), lastRunAt: Date.now(), lastOkAt: Date.now() } : {}) }));
      return () => patchChannel(id, () => before);
    },
    [allChannels, patchChannel],
  );

  const renewChannelSecret = useCallback(
    (id: string) => {
      const now = Date.now();
      patchChannel(id, (c) => ({ ...c, secretSetAt: now, secretSetBy: me.name, secretExpiresAt: now + 90 * 86_400_000, error: c.error && /401|token|expired/i.test(c.error.text) ? null : c.error }));
    },
    [me.name, patchChannel],
  );

  /* A case for an alert the flow could not finish. The title is the Policy, as a case opened by the flow would have. */
  const caseFromFlow = useCallback(
    (item: FlowItem, by: string | null) => {
      const customer = customers.find((c) => c.id === item.customerId) as Customer;
      const caseId = `INC-26-${String(4950 + nextFlowCaseSeq()).padStart(5, '0')}`;
      const v: Violation = {
        id: item.siemRef,
        source: 'Securonix',
        customerId: item.customerId,
        tenant: item.resourceGroup,
        resourceGroup: item.resourceGroup,
        policy: item.policy,
        threat: '',
        severity: item.severity,
        attack: 'Other',
        account: null,
        sourceIp: null,
        destination: null,
        deviceAction: null,
        at: item.at,
        ack: null,
        caseId: null,
        raw: { eventid: item.siemRef, policyname: item.policy, resourcegroupname: item.resourceGroup },
      };
      const inc = incidentFromViolations([v], customer, by ?? 'System', caseId);
      const activity = [{ ...inc.activity[0], text: by ? `Opened incident from Flow status: ${item.detail}` : 'Opened incident after a retry from Flow status' }];
      setIncidents((list) => [{ ...inc, title: item.policy, assignee: by, activity }, ...list]);
      return caseId;
    },
    [customers],
  );

  const retryFlowItem = useCallback(
    (id: string) => {
      const item = allFlowItems.find((x) => x.id === id) as FlowItem;
      const ch = allChannels.find((c) => c.id === item.channelId) as IngestChannel;
      if (ch.error) {
        setFlowItems((list) => list.map((x) => (x.id === id ? { ...x, attempts: x.attempts + 1 } : x)));
        return { ok: false, text: ch.error.text };
      }
      const caseId = caseFromFlow(item, null);
      setFlowItems((list) => list.map((x) => (x.id === id ? { ...x, attempts: x.attempts + 1, outcome: { by: me.name, at: Date.now(), caseId, note: 'Retry succeeded' } } : x)));
      return { ok: true, text: `Opened incident ${caseId}.`, caseId };
    },
    [allChannels, allFlowItems, caseFromFlow, me.name],
  );

  const openCaseFromFlow = useCallback(
    (id: string) => {
      const item = allFlowItems.find((x) => x.id === id) as FlowItem;
      const caseId = caseFromFlow(item, me.name);
      setFlowItems((list) => list.map((x) => (x.id === id ? { ...x, outcome: { by: me.name, at: Date.now(), caseId, note: '' } } : x)));
      const undo = () => {
        setIncidents((list) => list.filter((i) => i.id !== caseId));
        setFlowItems((list) => list.map((x) => (x.id === id ? item : x)));
      };
      return { caseId, undo };
    },
    [allFlowItems, caseFromFlow, me.name],
  );

  const dismissFlowItem = useCallback(
    (id: string, note: string) => {
      const item = allFlowItems.find((x) => x.id === id) as FlowItem;
      setFlowItems((list) => list.map((x) => (x.id === id ? { ...x, outcome: { by: me.name, at: Date.now(), caseId: null, note } } : x)));
      return () => setFlowItems((list) => list.map((x) => (x.id === id ? item : x)));
    },
    [allFlowItems, me.name],
  );

  const reportPlans = useMemo(() => allReportPlans.filter((p) => inScope(p.customerId)), [allReportPlans, inScope]);
  const reportIssues = useMemo(() => allReportIssues.filter((x) => inScope(x.customerId)), [allReportIssues, inScope]);
  const wafLinks = useMemo(() => allWafLinks.filter((w) => inScope(w.customerId)), [allWafLinks, inScope]);
  const reportCtx = useMemo<ReportCtx>(
    () => ({ customers, incidents, sources, silenceH, violations, policies, policySeen, channels, wafLinks }),
    [customers, incidents, sources, silenceH, violations, policies, policySeen, channels, wafLinks],
  );

  const saveReportPlan = useCallback(
    (plan: ReportPlan) => {
      const before = allReportPlans;
      const next = { ...plan, sections: normalizeSections(plan.sections), updatedAt: Date.now(), updatedBy: me.name };
      setReportPlans((all) => (all.some((p) => p.id === next.id) ? all.map((p) => (p.id === next.id ? next : p)) : [...all, next]));
      return () => setReportPlans(before);
    },
    [allReportPlans, me.name],
  );
  /* Every change to an issue goes through here, so undo always gives back the issue exactly as it was. */
  const patchIssue = useCallback(
    (id: string, patch: (x: ReportIssue) => ReportIssue) => {
      const before = allReportIssues.find((x) => x.id === id) as ReportIssue;
      setReportIssues((all) => all.map((x) => (x.id === id ? patch(x) : x)));
      return () => setReportIssues((all) => all.map((x) => (x.id === id ? before : x)));
    },
    [allReportIssues],
  );
  const saveIssueInputs = useCallback(
    (issueId: string, inputs: ReportInputs) => patchIssue(issueId, (x) => ({ ...x, inputs, editedAt: Date.now(), editedBy: me.name })),
    [me.name, patchIssue],
  );
  const skipIssueSection = useCallback(
    (issueId: string, sectionId: ReportSectionId, skip: boolean) =>
      patchIssue(issueId, (x) => ({ ...x, skipped: skip ? [...new Set([...x.skipped, sectionId])] : x.skipped.filter((s) => s !== sectionId), editedAt: Date.now(), editedBy: me.name })),
    [me.name, patchIssue],
  );
  const rebuildIssue = useCallback((issueId: string) => patchIssue(issueId, (x) => ({ ...x, builtAt: Date.now() })), [patchIssue]);

  /* Sends the issue as it is now, judged without any earlier failed send: retry clears that first. */
  const deliver = useCallback(
    (issue: ReportIssue) => {
      const plan = allReportPlans.find((p) => p.id === issue.planId) as ReportPlan;
      const customer = customers.find((c) => c.id === issue.customerId) as Customer;
      const now = Date.now();
      const clean = { ...issue, failed: null };
      const { checks } = reportContent(plan, clean, reportCtx, now);
      const state = issueState(clean, checks);
      if (state === 'blocked' || state === 'input') {
        setReportIssues((all) => all.map((x) => (x.id === issue.id ? { ...x, failed: null } : x)));
        return { ok: false, text: `${REPORT_STATE_LABEL[state]}: ${checks.find((c) => c.level === 'block')?.text ?? ''}` };
      }
      const to = planEmails(plan, customer);
      setReportIssues((all) => all.map((x) => (x.id === issue.id ? { ...x, failed: null, sent: { at: now, by: me.name, to, file: reportFileName(plan, x, customer) } } : x)));
      return { ok: true, text: `Sent ${issue.id} to ${plural(to.length, 'address', 'addresses')}.` };
    },
    [allReportPlans, customers, me.name, reportCtx],
  );
  const sendIssue = useCallback(
    (issueId: string) => {
      const issue = allReportIssues.find((x) => x.id === issueId) as ReportIssue;
      if (issue.sent) return { ok: false, text: 'This edition was already sent.' };
      if (issue.failed) return { ok: false, text: 'The last send failed. Use Retry instead.' };
      return deliver(issue);
    },
    [allReportIssues, deliver],
  );
  const retryIssue = useCallback(
    (issueId: string) => {
      const issue = allReportIssues.find((x) => x.id === issueId) as ReportIssue;
      return issue.sent ? { ok: false, text: 'This edition was already sent.' } : deliver(issue);
    },
    [allReportIssues, deliver],
  );

  /* ---------- Accounts ---------- */

  const MINUTE = 60_000;
  const authSeq = useRef(AUTH_EVENTS.length);
  const here = useMemo(() => {
    const s = sessions.find((x) => x.id === sessionId);
    return { ip: s?.ip ?? '10.20.1.15', device: s?.device ?? 'Chrome · Windows 11' };
  }, [sessions, sessionId]);
  /* The browser the prototype signs in from: the SOC office, or the customer's own network. */
  const deviceFor = useCallback(
    (a: Account) => (roles.find((r) => r.id === a.roleId)?.side === 'customer' ? { ip: '192.0.2.44', device: 'Edge · Windows 10' } : { ip: '10.20.1.15', device: 'Chrome · Windows 11' }),
    [roles],
  );
  const logAuth = useCallback(
    (kind: AuthEventKind, target: Account | null, extra: Partial<Omit<AuthEvent, 'id' | 'kind'>> = {}) => {
      const id = `AU-${String(++authSeq.current).padStart(5, '0')}`;
      setAuthEvents((list) => [{ id, at: Date.now(), kind, accountId: target?.id ?? null, email: target?.email ?? '', actor: me.name, ...here, ...extra }, ...list]);
    },
    [me.name, here],
  );
  const refuse = (need: AccessLevel, area: ResourceId = 'accounts'): Done => ({ ok: false, text: `Your account does not have ${LEVEL_LABEL[need]} permission for ${resourceOf(area).label}.` });
  const patchAccount = useCallback((id: string, fn: (a: Account) => Account) => setAccounts((list) => list.map((a) => (a.id === id ? fn(a) : a))), []);
  const nameOfCustomers = useCallback((ids: string[] | null) => (ids === null ? 'All customers' : ids.map((id) => customers.find((c) => c.id === id)?.name ?? id).join(', ')), [customers]);
  /* People who can still manage accounts. There is always at least one. */
  const managers = useCallback((list: Account[], roleList: AccountRole[]) => list.filter((a) => a.status === 'active' && canManageAccounts(roleList.find((r) => r.id === a.roleId))), []);
  const accountOf = useCallback((id: string) => accounts.find((a) => a.id === id), [accounts]);

  const inviteAccount = useCallback(
    (input: InviteInput): Done & { id?: string } => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const name = input.name.trim();
      const email = input.email.trim().toLowerCase();
      const target = roles.find((r) => r.id === input.roleId);
      if (!name) return { ok: false, text: 'Enter first and last name.' };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, text: 'Email address is not valid.' };
      const same = accounts.find((a) => a.email === email);
      if (same) return { ok: false, text: `${email} already belongs to ${same.name}.` };
      const problem = accessProblem(target, input.customers);
      if (problem || !target) return { ok: false, text: problem ?? 'Choose a role.' };
      if (canManageAccounts(target) && !can('accounts', 'manage')) return { ok: false, text: 'Only someone with Manage on Users & roles can invite people to a role that manages accounts.' };
      const now = Date.now();
      const a: Account = {
        id: `a-${now.toString(36)}`,
        name,
        short: shortName(name),
        email,
        title: input.title.trim(),
        roleId: target.id,
        customers: input.customers,
        status: 'invited',
        createdAt: now,
        createdBy: me.name,
        invite: { sentAt: now, expiresAt: now + SIGN_IN_POLICY.inviteHours * 60 * MINUTE, by: me.name },
        twoFactorSince: null,
        passwordChangedAt: null,
        lastSignIn: null,
        failedSignIns: 0,
        lockedUntil: null,
      };
      setAccounts((list) => [...list, a]);
      logAuth('invited', a, { detail: `${target.name} · ${nameOfCustomers(a.customers)}` });
      return {
        ok: true,
        id: a.id,
        text: `Sent an invitation to ${email}. The link works for ${SIGN_IN_POLICY.inviteHours} h.`,
        undo: () => {
          setAccounts((list) => list.filter((x) => x.id !== a.id));
          logAuth('invite-cancelled', a, { detail: 'Undid the invitation' });
        },
      };
    },
    [can, roles, accounts, me.name, logAuth, nameOfCustomers],
  );

  const resendInvite = useCallback(
    (id: string): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const a = accountOf(id);
      if (!a || a.status !== 'invited') return { ok: false, text: 'This account already accepted the invitation.' };
      const now = Date.now();
      const invite = { sentAt: now, expiresAt: now + SIGN_IN_POLICY.inviteHours * 60 * MINUTE, by: me.name };
      patchAccount(id, (x) => ({ ...x, invite }));
      logAuth('invited', a, { detail: 'Resent the invitation. The old link no longer works.' });
      return { ok: true, text: `Resent the invitation to ${a.email}. The old link no longer works.` };
    },
    [can, accountOf, me.name, patchAccount, logAuth],
  );

  const cancelInvite = useCallback(
    (id: string): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const a = accountOf(id);
      if (!a || a.status !== 'invited') return { ok: false, text: 'Only an invitation that has not been accepted can be canceled.' };
      setAccounts((list) => list.filter((x) => x.id !== id));
      logAuth('invite-cancelled', a);
      return {
        ok: true,
        text: `Canceled the invitation for ${a.email}.`,
        undo: () => {
          setAccounts((list) => [...list, a]);
          logAuth('invited', a, { detail: 'Undid the cancellation. The old link works again.' });
        },
      };
    },
    [can, accountOf, logAuth],
  );

  const updateAccount = useCallback(
    (id: string, patch: AccountPatch): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const before = accountOf(id);
      if (!before) return { ok: false, text: 'Account not found.' };
      const after: Account = { ...before, ...patch };
      if (patch.name !== undefined) {
        if (!after.name.trim()) return { ok: false, text: 'Enter first and last name.' };
        after.name = after.name.trim();
        after.short = shortName(after.name);
      }
      if (patch.title !== undefined) after.title = after.title.trim();
      const target = roles.find((r) => r.id === after.roleId);
      const problem = accessProblem(target, after.customers);
      if (problem) return { ok: false, text: problem };
      if (after.roleId !== before.roleId && !can('accounts', 'manage') && (canManageAccounts(target) || canManageAccounts(roles.find((r) => r.id === before.roleId)))) {
        return { ok: false, text: 'Only someone with Manage on Users & roles can give or remove a role that manages accounts.' };
      }
      const nextList = accounts.map((a) => (a.id === id ? after : a));
      if (managers(accounts, roles).length && !managers(nextList, roles).length) return { ok: false, text: 'At least one person must be able to manage Users & roles.' };
      setAccounts(nextList);
      const lines: string[] = [];
      const roleMoved = after.roleId !== before.roleId;
      const accessMoved = JSON.stringify(after.customers) !== JSON.stringify(before.customers);
      if (roleMoved) {
        const was = roles.find((r) => r.id === before.roleId)?.name ?? before.roleId;
        logAuth('role-changed', after, { detail: `${was} → ${target?.name}` });
        lines.push(`role set to ${target?.name}`);
      }
      if (accessMoved) {
        logAuth('access-changed', after, { detail: `${nameOfCustomers(before.customers)} → ${nameOfCustomers(after.customers)}` });
        lines.push(`customer access set to ${nameOfCustomers(after.customers)}`);
      }
      if (after.name !== before.name || after.title !== before.title) lines.push('name and title updated');
      return {
        ok: true,
        text: lines.length ? `${after.short}: ${lines.join(' · ')}${roleMoved || accessMoved ? '. Takes effect on their next click.' : ''}` : 'No changes',
        undo: lines.length
          ? () => {
              setAccounts((list) => list.map((a) => (a.id === id ? before : a)));
              if (roleMoved) logAuth('role-changed', before, { detail: `Undone: ${target?.name} → ${roles.find((r) => r.id === before.roleId)?.name}` });
              if (accessMoved) logAuth('access-changed', before, { detail: `Undone: ${nameOfCustomers(after.customers)} → ${nameOfCustomers(before.customers)}` });
            }
          : undefined,
      };
    },
    [can, accountOf, roles, accounts, managers, logAuth, nameOfCustomers],
  );

  const endSessions = useCallback(
    (accountId: string, keep: string | null, why: string) => {
      const ended = sessions.filter((s) => s.accountId === accountId && s.id !== keep);
      if (!ended.length) return 0;
      setSessions((list) => list.filter((s) => !(s.accountId === accountId && s.id !== keep)));
      logAuth('session-revoked', accountOf(accountId) ?? null, { detail: `${ended.length === 1 ? ended[0].device : plural(ended.length, 'device')} · ${why}` });
      return ended.length;
    },
    [sessions, accountOf, logAuth],
  );

  const suspendAccount = useCallback(
    (id: string, note: string): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const before = accountOf(id);
      if (!before) return { ok: false, text: 'Account not found.' };
      if (id === account.id) return { ok: false, text: 'You cannot suspend your own account.' };
      if (!note.trim()) return { ok: false, text: 'Enter a reason, so whoever reactivates it knows why.' };
      const nextList = accounts.map((a) => (a.id === id ? { ...a, status: 'suspended' as const } : a));
      if (!managers(nextList, roles).length) return { ok: false, text: 'At least one person must be able to manage Users & roles.' };
      const suspended = { at: Date.now(), by: me.name, note: note.trim() };
      patchAccount(id, (a) => ({ ...a, status: 'suspended', suspended }));
      logAuth('suspended', before, { detail: note.trim() });
      const n = endSessions(id, null, 'Account suspended');
      return {
        ok: true,
        text: `Suspended ${before.short}${n ? ` and signed them out of ${plural(n, 'device')}` : ''}.`,
        undo: () => {
          patchAccount(id, (a) => ({ ...a, status: before.status, suspended: before.suspended }));
          logAuth('restored', before, { detail: 'Undid the suspension' });
        },
      };
    },
    [can, accountOf, account.id, accounts, managers, roles, me.name, patchAccount, logAuth, endSessions],
  );

  const restoreAccount = useCallback(
    (id: string): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const before = accountOf(id);
      if (!before || before.status !== 'suspended') return { ok: false, text: 'This account is not suspended.' };
      patchAccount(id, (a) => ({ ...a, status: 'active', suspended: undefined, failedSignIns: 0, lockedUntil: null }));
      logAuth('restored', before);
      return {
        ok: true,
        text: `Reactivated ${before.short}.`,
        undo: () => {
          patchAccount(id, () => before);
          logAuth('suspended', before, { detail: 'Undid the reactivation' });
        },
      };
    },
    [can, accountOf, patchAccount, logAuth],
  );

  const unlockAccount = useCallback(
    (id: string): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const before = accountOf(id);
      if (!before) return { ok: false, text: 'Account not found.' };
      patchAccount(id, (a) => ({ ...a, failedSignIns: 0, lockedUntil: null }));
      logAuth('unlocked', before);
      return { ok: true, text: `Unlocked ${before.short}. They can sign in now.` };
    },
    [can, accountOf, patchAccount, logAuth],
  );

  const resetTwoFactor = useCallback(
    (id: string, note: string): Done => {
      if (!can('accounts', 'edit')) return refuse('edit');
      const before = accountOf(id);
      if (!before) return { ok: false, text: 'Account not found.' };
      if (id === account.id) return { ok: false, text: 'You cannot reset your own 2FA. Ask another admin.' };
      if (!note.trim()) return { ok: false, text: 'Record how you verified their identity, e.g. called back the number on file.' };
      patchAccount(id, (a) => ({ ...a, twoFactorSince: null }));
      logAuth('two-factor-reset', before, { detail: note.trim() });
      const n = endSessions(id, null, '2FA reset');
      return { ok: true, text: `Reset 2FA for ${before.short}${n ? ` and signed them out of ${plural(n, 'device')}` : ''}. They will set it up again at their next sign-in.` };
    },
    [can, accountOf, account.id, patchAccount, logAuth, endSessions],
  );

  const signOut = useCallback(() => {
    logAuth('sign-out', account, { actor: account.short });
    setSessions((list) => list.filter((s) => s.id !== sessionId));
    setSessionId(null);
    setSignedIn(false);
  }, [logAuth, account, sessionId, setSessionId, setSignedIn]);

  const revokeSession = useCallback(
    (sid: string): Done => {
      const s = sessions.find((x) => x.id === sid);
      if (!s) return { ok: false, text: 'This device is already signed out.' };
      if (sid === sessionId) return { ok: false, text: 'This is the device you are using. Sign out from the account menu instead.' };
      if (s.accountId !== account.id && !can('accounts', 'edit')) return refuse('edit');
      setSessions((list) => list.filter((x) => x.id !== sid));
      logAuth('session-revoked', accountOf(s.accountId) ?? null, { detail: `${s.device} · ${s.ip}` });
      return { ok: true, text: `Signed out ${s.device}.` };
    },
    [sessions, account.id, can, logAuth, accountOf, sessionId],
  );

  const revokeSessions = useCallback(
    (accountId: string): Done => {
      const own = accountId === account.id;
      if (!own && !can('accounts', 'edit')) return refuse('edit');
      const n = endSessions(accountId, own ? sessionId : null, own ? 'Signed out of all other devices' : 'By an admin');
      return { ok: true, text: n ? `Signed out of ${plural(n, 'device')}.` : 'No other devices are signed in.' };
    },
    [account.id, can, endSessions, sessionId],
  );

  const saveRole = useCallback(
    (input: AccountRole): Done => {
      if (!can('accounts', 'manage')) return refuse('manage');
      const before = roles.find((r) => r.id === input.id);
      if (before?.builtIn) return { ok: false, text: `Role ${before.name} is built in and cannot be edited. Duplicate it and edit the copy.` };
      const members = accounts.filter((a) => a.roleId === input.id);
      if (before && before.side !== input.side && members.length) {
        return { ok: false, text: `This role has ${plural(members.length, 'user')}. Move them to another role before making it a ${input.side === 'customer' ? 'customer' : 'SOC team'} role.` };
      }
      const role: AccountRole = { ...input, name: input.name.trim(), description: input.description.trim(), grants: fitGrants(input.grants, input.side), builtIn: false, updatedAt: Date.now(), updatedBy: me.name };
      const problems = roleProblems(role, roles);
      if (problems.length) return { ok: false, text: problems[0] };
      const nextRoles = before ? roles.map((r) => (r.id === role.id ? role : r)) : [...roles, role];
      if (!managers(accounts, nextRoles).length) return { ok: false, text: 'At least one person must be able to manage Users & roles.' };
      setRoles(nextRoles);
      const changes = before ? RESOURCES.filter((d) => before.grants[d.id] !== role.grants[d.id]).map((d) => `${d.label} ${LEVEL_LABEL[before.grants[d.id]]} → ${LEVEL_LABEL[role.grants[d.id]]}`) : [];
      logAuth('role-saved', null, { email: '', detail: before ? `${role.name}: ${changes.join(', ') || 'name and description'}` : `Created role ${role.name}` });
      return {
        ok: true,
        text: before ? `Saved role ${role.name}. It applies to ${plural(members.length, 'user')} now.` : `Created role ${role.name}.`,
        undo: () => {
          setRoles((list) => (before ? list.map((r) => (r.id === role.id ? before : r)) : list.filter((r) => r.id !== role.id)));
          logAuth(before ? 'role-saved' : 'role-removed', null, { email: '', detail: `Undone: ${role.name}` });
        },
      };
    },
    [can, roles, accounts, me.name, managers, logAuth],
  );

  const removeRole = useCallback(
    (id: string): Done => {
      if (!can('accounts', 'manage')) return refuse('manage');
      const r = roles.find((x) => x.id === id);
      if (!r) return { ok: false, text: 'Role not found.' };
      if (r.builtIn) return { ok: false, text: `Role ${r.name} is built in and cannot be deleted.` };
      const members = accounts.filter((a) => a.roleId === id);
      if (members.length) return { ok: false, text: `Role ${r.name} has ${plural(members.length, 'user')}. Move them to another role first.` };
      setRoles((list) => list.filter((x) => x.id !== id));
      logAuth('role-removed', null, { email: '', detail: r.name });
      return {
        ok: true,
        text: `Deleted role ${r.name}.`,
        undo: () => {
          setRoles((list) => [...list, r]);
          logAuth('role-saved', null, { email: '', detail: `Undid deleting ${r.name}` });
        },
      };
    },
    [can, roles, accounts, logAuth],
  );

  const switchAccount = useCallback(
    (id: string) => {
      const a = accountOf(id);
      if (!a) return;
      const open = sessions.filter((s) => s.accountId === id).sort((x, y) => y.lastSeenAt - x.lastSeenAt)[0];
      if (open) setSessionId(open.id);
      else {
        const now = Date.now();
        const s: AccountSession = { id: `ss-${now.toString(36)}`, accountId: id, ...deviceFor(a), startedAt: now, lastSeenAt: now };
        setSessions((list) => [...list, s]);
        setSessionId(s.id);
      }
      setMeId(id);
      setSignedIn(true);
    },
    [accountOf, sessions, deviceFor, setSessionId, setMeId, setSignedIn],
  );

  const noticePrefs = prefsByAccount[account.id] ?? DEFAULT_NOTICE_PREFS;
  const notices = useMemo(
    () => noticesFor(allNotices, account, myRole, noticePrefs).filter((n) => n.customerId === null || seesCustomer(n.customerId)),
    [allNotices, account, myRole, noticePrefs, seesCustomer],
  );
  const unreadNotices = notices.filter((n) => !n.readBy.includes(account.id)).length;
  const readNotice = useCallback(
    (id: string, read = true) =>
      setNotices((list) => list.map((n) => (n.id !== id ? n : { ...n, readBy: read ? [...new Set([...n.readBy, account.id])] : n.readBy.filter((x) => x !== account.id) }))),
    [account.id],
  );
  const readAllNotices = useCallback(() => {
    const mine = new Set(notices.map((n) => n.id));
    setNotices((list) => list.map((n) => (mine.has(n.id) && !n.readBy.includes(account.id) ? { ...n, readBy: [...n.readBy, account.id] } : n)));
  }, [notices, account.id]);
  const saveNoticePrefs = useCallback(
    (prefs: NoticePrefs) => {
      const before = prefsByAccount[account.id];
      setPrefsByAccount((all) => ({ ...all, [account.id]: prefs }));
      return () => setPrefsByAccount((all) => (before ? { ...all, [account.id]: before } : Object.fromEntries(Object.entries(all).filter(([k]) => k !== account.id))));
    },
    [prefsByAccount, account.id],
  );

  /* ---------- Admin Console ---------- */

  const [connections, setConnections] = useState(CONNECTIONS);
  const [notifyChannels, setNotifyChannels] = useState(NOTIFY_CHANNELS);
  const [notifyRoutes, setNotifyRoutes] = useState(NOTIFY_ROUTES);
  const [apiClients, setApiClients] = useState(API_CLIENTS);
  const [adminEvents, setAdminEvents] = useState(ADMIN_EVENTS);
  const [securonixTokens, setTokens] = useState(SECURONIX_TOKENS);
  /* Prototype only: what a broken service answers until its secret or webhook is replaced. */
  const [faults, setFaults] = useState(FAULTS);
  const clearFault = useCallback((id: string) => setFaults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id))), []);
  const adminSeq = useRef(ADMIN_EVENTS.length);
  const logAdmin = useCallback(
    (kind: AdminEventKind, targetId: string | null, targetLabel: string, detail: string) => {
      const id = `AD-${String(++adminSeq.current).padStart(4, '0')}`;
      setAdminEvents((list) => [{ id, at: Date.now(), actor: me.name, kind, targetId, targetLabel, detail }, ...list]);
    },
    [me.name],
  );
  const patchConnection = useCallback((id: string, fn: (c: Connection) => Connection) => setConnections((list) => list.map((c) => (c.id === id ? fn(c) : c))), []);
  const noConnection: Done = { ok: false, text: 'Connection not found.' };
  const WEBHOOK = /^https:\/\/\S+$/;

  const testConnection = useCallback(
    (id: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = connections.find((x) => x.id === id);
      if (!c) return noConnection;
      const check = simulateCheck(c, faults[id] ?? null, Date.now());
      patchConnection(id, (x) => ({ ...x, checks: [check, ...x.checks].slice(0, CHECKS_KEPT) }));
      logAdmin('connection-tested', id, c.name, check.ok ? `Passed · ${check.ms} ms` : `Failed: ${check.text}`);
      return { ok: check.ok, text: `${c.name} ${check.ok ? 'passed' : 'failed'}: ${check.text}` };
    },
    [can, connections, faults, patchConnection, logAdmin],
  );

  const setConnectionSecret = useCallback(
    (id: string, value: string, expiresAt: number | null): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = connections.find((x) => x.id === id);
      if (!c) return noConnection;
      if (!value.trim()) return { ok: false, text: `Enter a new ${c.secretLabel}.` };
      const now = Date.now();
      if (expiresAt !== null && expiresAt <= now) return { ok: false, text: 'Expiry date must be in the future.' };
      const broken = ['failing', 'expired'].includes(connectionState(c, now));
      /* Only when and by whom: the value itself goes to the service and is never kept here. */
      patchConnection(id, (x) => ({ ...x, secretSetAt: now, secretSetBy: me.name, secretExpiresAt: expiresAt, updatedAt: now, updatedBy: me.name }));
      clearFault(id);
      logAdmin('connection-secret', id, c.name, `Set a new ${c.secretLabel} · ${expiresAt === null ? 'No expiry' : `Expires ${fmtDate(expiresAt)}`}`);
      return { ok: true, text: `Changed the ${c.secretLabel} for ${c.name}.${broken ? ' Test again to confirm it works.' : ''}` };
    },
    [can, connections, me.name, patchConnection, clearFault, logAdmin],
  );

  const setConnectionEnabled = useCallback(
    (id: string, on: boolean, note: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = connections.find((x) => x.id === id);
      if (!c) return noConnection;
      if (on === !c.disabled) return { ok: true, text: `${c.name} is already ${on ? 'on' : 'off'}.` };
      if (!on && !note.trim()) return { ok: false, text: 'Enter a reason for turning it off, so others know why.' };
      const now = Date.now();
      patchConnection(id, (x) => ({ ...x, disabled: on ? null : { at: now, by: me.name, note: note.trim() }, updatedAt: now, updatedBy: me.name }));
      logAdmin(on ? 'connection-enabled' : 'connection-disabled', id, c.name, note.trim() || 'Turned back on');
      return {
        ok: true,
        text: on ? `Turned on ${c.name}.` : `Turned off ${c.name}. ${c.usedBy.map((u) => u.label).join(', ')} will get no data from it.`,
        undo: () => {
          patchConnection(id, (x) => ({ ...x, disabled: c.disabled, updatedAt: c.updatedAt, updatedBy: c.updatedBy }));
          logAdmin(on ? 'connection-disabled' : 'connection-enabled', id, c.name, `Undid turning ${on ? 'on' : 'off'}`);
        },
      };
    },
    [can, connections, me.name, patchConnection, logAdmin],
  );

  const saveConnection = useCallback(
    (id: string, fields: { url: string; account: string }): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = connections.find((x) => x.id === id);
      if (!c) return noConnection;
      const url = fields.url.trim();
      const account = fields.account.trim();
      if (!/^https:\/\/[^\s/]+/.test(url)) return { ok: false, text: 'The URL must start with https://' };
      const lines = [url !== c.url && `URL ${c.url} → ${url}`, account !== c.account && `Account ${c.account || '-'} → ${account || '-'}`].filter((x): x is string => !!x);
      if (!lines.length) return { ok: true, text: 'No changes' };
      const now = Date.now();
      patchConnection(id, (x) => ({ ...x, url, account, updatedAt: now, updatedBy: me.name }));
      logAdmin('connection-saved', id, c.name, lines.join(' · '));
      return {
        ok: true,
        text: `Saved ${c.name}. Test it to confirm it still connects.`,
        undo: () => {
          patchConnection(id, (x) => ({ ...x, url: c.url, account: c.account, updatedAt: c.updatedAt, updatedBy: c.updatedBy }));
          logAdmin('connection-saved', id, c.name, `Undone: ${lines.join(' · ')}`);
        },
      };
    },
    [can, connections, me.name, patchConnection, logAdmin],
  );

  const noChannel: Done = { ok: false, text: 'Channel not found.' };

  const testNotifyChannel = useCallback(
    (id: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const ch = notifyChannels.find((x) => x.id === id);
      if (!ch) return noChannel;
      const post = simulatePost(ch, faults[id] ?? null, Date.now());
      setNotifyChannels((list) => list.map((x) => (x.id === id ? { ...x, lastPost: post } : x)));
      logAdmin('notify-tested', id, ch.name, post.ok ? 'Passed' : `Failed: ${post.text}`);
      return { ok: post.ok, text: post.ok ? post.text : `${ch.name} failed: ${post.text}` };
    },
    [can, notifyChannels, faults, logAdmin],
  );

  const setNotifyWebhook = useCallback(
    (id: string, url: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const ch = notifyChannels.find((x) => x.id === id);
      if (!ch) return noChannel;
      if (ch.kind !== 'teams') return { ok: false, text: `${ch.name} is a mailbox and has no webhook.` };
      if (!WEBHOOK.test(url.trim())) return { ok: false, text: 'The webhook URL must start with https://' };
      const now = Date.now();
      setNotifyChannels((list) => list.map((x) => (x.id === id ? { ...x, setAt: now, setBy: me.name } : x)));
      clearFault(id);
      logAdmin('notify-webhook', id, ch.name, 'Set a new webhook');
      return { ok: true, text: `Changed the webhook for ${ch.name}. Send a test card to confirm.` };
    },
    [can, notifyChannels, me.name, clearFault, logAdmin],
  );

  const saveNotifyChannel = useCallback(
    (input: NotifyChannelInput): Done & { id?: string } => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const name = input.name.trim();
      if (!name) return { ok: false, text: 'Name the channel.' };
      const before = input.id ? notifyChannels.find((x) => x.id === input.id) : undefined;
      if (input.id && !before) return noChannel;
      if (before && before.kind !== input.kind) return { ok: false, text: 'A channel kind cannot change. Add a new channel instead.' };
      if (notifyChannels.some((x) => x.id !== input.id && x.name.trim().toLowerCase() === name.toLowerCase())) return { ok: false, text: `A channel named “${name}” already exists.` };
      const now = Date.now();
      const id = before?.id ?? `nc-${now.toString(36)}`;
      const lines: string[] = [];
      if (before && before.name !== name) lines.push(`Name ${before.name} → ${name}`);
      if (before && before.enabled !== input.enabled) lines.push(input.enabled ? 'Turned on' : 'Turned off');
      let next: NotifyChannel;
      let webhook = '';
      if (input.kind === 'teams') {
        webhook = input.webhook?.trim() ?? '';
        if (!before && !webhook) return { ok: false, text: 'Paste the webhook URL of the Teams channel.' };
        if (webhook && !WEBHOOK.test(webhook)) return { ok: false, text: 'The webhook URL must start with https://' };
        if (before && webhook) lines.push('Set a new webhook');
        next = { id, kind: 'teams', name, enabled: input.enabled, setAt: webhook || !before ? now : before.setAt, setBy: webhook || !before ? me.name : before.setBy, lastPost: before?.lastPost ?? null };
      } else {
        const address = input.address.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return { ok: false, text: 'Email address is not valid.' };
        const kept = before?.kind === 'mailbox' && before.address === address ? before : null;
        if (before && !kept) lines.push(`Address ${before.kind === 'mailbox' ? before.address : ''} → ${address}`);
        next = { id, kind: 'mailbox', name, address, enabled: input.enabled, setAt: kept ? kept.setAt : now, setBy: kept ? kept.setBy : me.name, lastPost: before?.lastPost ?? null };
      }
      if (before && !lines.length) return { ok: true, id, text: 'No changes' };
      setNotifyChannels((list) => (before ? list.map((x) => (x.id === id ? next : x)) : [...list, next]));
      if (webhook) clearFault(id);
      logAdmin('notify-channel-saved', id, name, before ? lines.join(' · ') : `Added ${NOTIFY_CHANNEL_KIND_LABEL[next.kind]} channel`);
      const routed = notifyRoutes.filter((r) => r.channelId === id && r.enabled).length;
      const test = next.kind === 'teams' ? 'Send a test card to confirm.' : 'Send a test email to confirm.';
      return {
        ok: true,
        id,
        text: !before
          ? `Added channel ${name}. ${test}`
          : before.enabled && !input.enabled && routed
            ? `Turned off channel ${name}. ${plural(routed, 'route')} will not send to it until it is turned back on.`
            : `Saved ${name}.`,
        /* A replaced webhook cannot come back: the old one is gone. */
        undo: webhook && before
          ? undefined
          : () => {
              setNotifyChannels((list) => (before ? list.map((x) => (x.id === id ? before : x)) : list.filter((x) => x.id !== id)));
              logAdmin(before ? 'notify-channel-saved' : 'notify-channel-removed', id, name, before ? `Undone: ${lines.join(' · ')}` : 'Undid adding the channel');
            },
      };
    },
    [can, notifyChannels, notifyRoutes, me.name, clearFault, logAdmin],
  );

  const removeNotifyChannel = useCallback(
    (id: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const ch = notifyChannels.find((x) => x.id === id);
      if (!ch) return noChannel;
      const routed = notifyRoutes.filter((r) => r.channelId === id).length;
      if (routed) return { ok: false, text: `${ch.name} still receives ${plural(routed, 'route')}. Move or delete them first.` };
      const index = notifyChannels.indexOf(ch);
      setNotifyChannels((list) => list.filter((x) => x.id !== id));
      logAdmin('notify-channel-removed', id, ch.name, NOTIFY_CHANNEL_KIND_LABEL[ch.kind]);
      return {
        ok: true,
        text: `Deleted channel ${ch.name}.`,
        undo: () => {
          setNotifyChannels((list) => [...list.slice(0, index), ch, ...list.slice(index)]);
          logAdmin('notify-channel-saved', id, ch.name, 'Undid the delete');
        },
      };
    },
    [can, notifyChannels, notifyRoutes, logAdmin],
  );

  const saveNotifyRoutes = useCallback(
    (input: NotifyRouteInput[]): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const now = Date.now();
      const next: NotifyRoute[] = [];
      for (const [i, r] of input.entries()) {
        const def = NOTIFY_EVENTS.find((e) => e.id === r.event);
        if (!def) return { ok: false, text: 'Unknown alert type.' };
        const ch = notifyChannels.find((c) => c.id === r.channelId);
        if (!ch) return { ok: false, text: `${def.label}: choose a channel.` };
        if (r.customers !== 'all' && !r.customers.length) return { ok: false, text: `${def.label} → ${ch.name}: choose at least one customer, or All customers.` };
        next.push({
          id: r.id ?? `nr-${now.toString(36)}-${i}`,
          event: r.event,
          channelId: r.channelId,
          customers: r.customers === 'all' ? 'all' : [...new Set(r.customers)],
          minSeverity: def.bySeverity ? r.minSeverity : null,
          enabled: r.enabled,
        });
      }
      const before = notifyRoutes;
      const added = next.filter((r) => !before.some((b) => b.id === r.id)).length;
      const removed = before.filter((b) => !next.some((r) => r.id === b.id)).length;
      const changed = next.filter((r) => {
        const b = before.find((x) => x.id === r.id);
        return b && JSON.stringify(b) !== JSON.stringify(r);
      }).length;
      if (!added && !removed && !changed) return { ok: true, text: 'No changes' };
      const summary = `${[added && `${added} added`, changed && `${changed} edited`, removed && `${removed} deleted`].filter(Boolean).join(' · ')}`;
      setNotifyRoutes(next);
      logAdmin('notify-routes-saved', null, 'Alert routes', summary);
      return {
        ok: true,
        text: `Saved alert routes: ${summary}.`,
        undo: () => {
          setNotifyRoutes(before);
          logAdmin('notify-routes-saved', null, 'Alert routes', `Undone: ${summary}`);
        },
      };
    },
    [can, notifyChannels, notifyRoutes, logAdmin],
  );

  const noKey: Done = { ok: false, text: 'Key not found.' };
  const ownerProblem = useCallback(
    (owner: string) => {
      const a = accounts.find((x) => x.id === owner);
      const side = roles.find((r) => r.id === a?.roleId)?.side;
      return a && a.status === 'active' && side === 'soc' ? null : 'The owner must be an active SOC team account.';
    },
    [accounts, roles],
  );
  /* Scopes in API_SCOPES order and customers without repeats, so two saves of the same choice compare equal. */
  const tidyKey = (x: ApiClientInput): ApiClientInput => ({
    ...x,
    name: x.name.trim(),
    purpose: x.purpose.trim(),
    scopes: API_SCOPES.map((s) => s.id).filter((s) => x.scopes.includes(s)),
    customers: x.customers === 'all' ? 'all' : [...new Set(x.customers)],
  });
  const scopesText = (scopes: ApiClient['scopes']) => API_SCOPES.filter((s) => scopes.includes(s.id)).map((s) => s.label).join(', ');
  const keyCustomersText = (customers: ApiClient['customers']) => nameOfCustomers(customers === 'all' ? null : customers);
  const expiresText = (at: number | null) => (at === null ? 'No expiry' : `Expires ${fmtDate(at)}`);

  const createApiClient = useCallback(
    (input: ApiClientInput): Done & { id?: string; secret?: string } => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const now = Date.now();
      const clean = tidyKey(input);
      const problem = apiClientProblem(clean, apiClients, now) ?? ownerProblem(clean.owner);
      if (problem) return { ok: false, text: problem };
      const key = newApiKey();
      const client: ApiClient = { ...clean, id: `key-${now.toString(36)}`, keyPrefix: key.prefix, createdAt: now, createdBy: me.name, lastUsed: null, calls24h: 0, denied24h: 0, revoked: null, rotation: null };
      setApiClients((list) => [client, ...list]);
      logAdmin('key-created', client.id, client.name, `${scopesText(client.scopes)} · ${keyCustomersText(client.customers)} · ${client.rateLimit} calls/min ·${expiresText(client.expiresAt)}`);
      return { ok: true, id: client.id, secret: key.secret, text: `Issued a key for ${client.name}. Copy it now. Once you close this, it cannot be shown again.` };
    },
    [can, apiClients, ownerProblem, me.name, logAdmin, nameOfCustomers],
  );

  const rotateApiClient = useCallback(
    (id: string, overlapHours: number): Done & { secret?: string } => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = apiClients.find((x) => x.id === id);
      if (!c) return noKey;
      if (c.revoked) return { ok: false, text: 'This key is revoked. Issue a new key instead.' };
      if (!Number.isInteger(overlapHours) || overlapHours < 0 || overlapHours > ROTATE_OVERLAP_MAX_H) return { ok: false, text: `The old key can stay valid for 0 to ${ROTATE_OVERLAP_MAX_H} h.` };
      const key = newApiKey();
      const now = Date.now();
      /* A key still in the overlap of an earlier rotation stops now: only the newest earlier key carries on. */
      const rotation = overlapHours ? { oldPrefix: c.keyPrefix, oldUntil: now + overlapHours * 3_600_000 } : null;
      setApiClients((list) => list.map((x) => (x.id === id ? { ...x, keyPrefix: key.prefix, rotation } : x)));
      logAdmin('key-rotated', id, c.name, `New key ${key.prefix} · old key ${c.keyPrefix} ${rotation ? `works ${overlapHours} h more` : 'stopped at once'}`);
      return {
        ok: true,
        secret: key.secret,
        text: `Issued a new key for ${c.name}. ${rotation ? `The old key works until ${fmtDateTime(rotation.oldUntil)}.` : 'The old key no longer works.'} Copy the new key now. Once you close this, it cannot be shown again.`,
      };
    },
    [can, apiClients, logAdmin],
  );

  const updateApiClient = useCallback(
    (id: string, patch: ApiClientPatch): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = apiClients.find((x) => x.id === id);
      if (!c) return noKey;
      if (c.revoked) return { ok: false, text: 'A revoked key cannot be edited.' };
      const now = Date.now();
      const given = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as ApiClientPatch;
      const was: ApiClientInput = { name: c.name, owner: c.owner, purpose: c.purpose, customers: c.customers, scopes: c.scopes, rateLimit: c.rateLimit, expiresAt: c.expiresAt };
      const after = tidyKey({ ...was, ...given });
      const problem = apiClientProblem(after, apiClients, now, id) ?? (after.owner !== c.owner ? ownerProblem(after.owner) : null);
      if (problem) return { ok: false, text: problem };
      const ownerName = (accountId: string) => accounts.find((a) => a.id === accountId)?.short ?? accountId;
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      const lines = [
        after.name !== was.name && `Name ${was.name} → ${after.name}`,
        after.owner !== was.owner && `Owner ${ownerName(was.owner)} → ${ownerName(after.owner)}`,
        after.purpose !== was.purpose && 'Purpose',
        !same(after.customers, was.customers) && `Customers ${keyCustomersText(was.customers)} → ${keyCustomersText(after.customers)}`,
        !same(after.scopes, was.scopes) && `Permissions: ${scopesText(was.scopes)} → ${scopesText(after.scopes)}`,
        after.rateLimit !== was.rateLimit && `Rate limit ${was.rateLimit} → ${after.rateLimit} calls/min`,
        after.expiresAt !== was.expiresAt && `${expiresText(was.expiresAt)} → ${expiresText(after.expiresAt)}`,
      ].filter((x): x is string => !!x);
      if (!lines.length) return { ok: true, text: 'No changes' };
      setApiClients((list) => list.map((x) => (x.id === id ? { ...x, ...after } : x)));
      logAdmin('key-updated', id, after.name, lines.join(' · '));
      return {
        ok: true,
        text: `Saved ${after.name}. It applies from the next call.`,
        undo: () => {
          setApiClients((list) => list.map((x) => (x.id === id ? { ...x, ...was } : x)));
          logAdmin('key-updated', id, c.name, `Undone: ${lines.join(' · ')}`);
        },
      };
    },
    [can, apiClients, accounts, ownerProblem, logAdmin, nameOfCustomers],
  );

  const endOldKey = useCallback(
    (id: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = apiClients.find((x) => x.id === id);
      if (!c) return noKey;
      const rotation = c.rotation;
      if (!rotation || !oldKeyLive(c, Date.now())) return { ok: false, text: 'There is no old key still in use.' };
      setApiClients((list) => list.map((x) => (x.id === id ? { ...x, rotation: null } : x)));
      logAdmin('key-old-ended', id, c.name, `Old key ${rotation.oldPrefix} stopped before ${fmtDateTime(rotation.oldUntil)}`);
      return {
        ok: true,
        text: `Old key ${rotation.oldPrefix}… for ${c.name} no longer works. Only the new key is accepted.`,
        undo: () => {
          if (rotation.oldUntil <= Date.now()) return;
          setApiClients((list) => list.map((x) => (x.id === id && !x.revoked ? { ...x, rotation } : x)));
          logAdmin('key-old-ended', id, c.name, `Undone: old key ${rotation.oldPrefix} works until ${fmtDateTime(rotation.oldUntil)} as before`);
        },
      };
    },
    [can, apiClients, logAdmin],
  );

  const keepApiClient = useCallback(
    (id: string, note: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = apiClients.find((x) => x.id === id);
      if (!c) return noKey;
      if (c.revoked) return { ok: false, text: 'This key is already revoked.' };
      if (!note.trim()) return { ok: false, text: 'Say when this system calls, so whoever looks later knows why it was kept.' };
      const kept = c.keptAt;
      setApiClients((list) => list.map((x) => (x.id === id ? { ...x, keptAt: Date.now() } : x)));
      logAdmin('key-kept', id, c.name, note.trim());
      return {
        ok: true,
        text: `Kept the key for ${c.name}. If it goes unused for another ${plural(UNUSED_DAYS, 'day')}, you will be warned again.`,
        undo: () => {
          setApiClients((list) => list.map((x) => (x.id === id ? { ...x, keptAt: kept } : x)));
          logAdmin('key-kept', id, c.name, 'Undone');
        },
      };
    },
    [can, apiClients, logAdmin],
  );

  const revokeApiClient = useCallback(
    (id: string, note: string): Done => {
      if (!can('admin', 'manage')) return refuse('manage', 'admin');
      const c = apiClients.find((x) => x.id === id);
      if (!c) return noKey;
      if (c.revoked) return { ok: false, text: 'This key is already revoked.' };
      if (!note.trim()) return { ok: false, text: 'Enter a reason for revoking, so the system owner knows why.' };
      setApiClients((list) => list.map((x) => (x.id === id ? { ...x, revoked: { at: Date.now(), by: me.name, note: note.trim() }, rotation: null } : x)));
      logAdmin('key-revoked', id, c.name, note.trim());
      return { ok: true, text: `Revoked the key for ${c.name}. Calls with it are refused from now on, and it cannot be restored.` };
    },
    [can, apiClients, me.name, logAdmin],
  );

  /* Each analyst's own Securonix token (requirement 14). */
  const mySoc = role === 'soc';
  const myToken = mySoc ? (securonixTokens[account.id] ?? null) : null;
  const socOnly: Done = { ok: false, text: 'Only SOC team accounts have a Securonix token.' };

  const saveMyToken = useCallback(
    (value: string, expiresAt: number): Done => {
      if (!mySoc) return socOnly;
      if (!value.trim()) return { ok: false, text: 'Paste the token generated in Securonix.' };
      const now = Date.now();
      if (!(expiresAt > now)) return { ok: false, text: 'Expiry date must be in the future.' };
      const had = !!securonixTokens[account.id];
      setTokens((all) => ({ ...all, [account.id]: { setAt: now, expiresAt, lastUsedAt: null, lastCheck: null } }));
      return { ok: true, text: `${had ? 'Changed' : 'Saved'} the token. It is valid until ${fmtDate(expiresAt)}. Test it to confirm Securonix accepts it.` };
    },
    [mySoc, securonixTokens, account.id],
  );

  const removeMyToken = useCallback((): Done => {
    if (!mySoc) return socOnly;
    const id = account.id;
    const before = securonixTokens[id];
    if (!before) return { ok: false, text: 'No token yet.' };
    setTokens((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)));
    return {
      ok: true,
      text: 'Deleted the token. Incidents cannot be closed on Securonix until you add a new one.',
      undo: () => setTokens((all) => ({ ...all, [id]: before })),
    };
  }, [mySoc, securonixTokens, account.id]);

  const testMyToken = useCallback((): Done => {
    if (!mySoc) return socOnly;
    const t = securonixTokens[account.id];
    if (!t) return { ok: false, text: 'No token yet. Add a token before testing.' };
    const now = Date.now();
    const siem = connections.find((c) => c.kind === 'securonix');
    const result = siem?.disabled
      ? { ok: false, text: 'The Securonix connection is off. Ask an Admin Console admin to turn it on.' }
      : t.expiresAt <= now
        ? { ok: false, text: '401 Unauthorized: token expired' }
        : { ok: true, text: `Securonix accepted this token. Incidents can be closed as ${securonixUser(account.email)}.` };
    setTokens((all) => ({ ...all, [account.id]: { ...t, lastCheck: { at: now, ...result } } }));
    return result;
  }, [mySoc, securonixTokens, account.id, account.email, connections]);

  /* The store checks rights itself, as the server will: a hidden button is not the only guard.
     One line per action says what it needs; RESOURCES in accounts.ts says the same in words. */
  const canNow = useRef(can);
  canNow.current = can;
  const sendsNow = useRef(allSends);
  sendsNow.current = allSends;
  const sourcesNow = useRef(allSources);
  sourcesNow.current = allSources;
  const guarded = useMemo(() => {
    const gate =
      <A extends unknown[], R>(area: ResourceId, level: AccessLevel, fn: (...a: A) => R, refused: (text: string, ...a: NoInfer<A>) => NoInfer<R>, announce = true) =>
      (...a: A): R => {
        if (undoing.current || canNow.current(area, level)) return fn(...a);
        const { text } = refuse(level, area);
        /* After the caller's own toast, so a refusal is never covered by "saved". */
        if (announce)
          queueMicrotask(() => {
            sonner.dismiss();
            sonner.error(text, { duration: 5000 });
          });
        return refused(text, ...a);
      };
    const orNull = <A extends unknown[], R>(fn: (...a: A) => R) => fn as (...a: A) => R | null;
    const nothing = () => undefined;
    const none = () => null;
    const noUndo = () => () => {};
    const no = (text: string, ..._: unknown[]) => ({ ok: false, text });
    const same = (_: string, id: string) => sendsNow.current.find((x) => x.id === id) as SendAttempt;
    return {
      /* Re-Open is a manage step; every other change to a case is edit. */
      updateIncident: gate('cases', 'edit', (id: string, patch: (inc: Incident) => Incident, log?: string) => {
        const before = incidentsNow.current.find((i) => i.id === id);
        const reopens = before?.status === 'closed' && patch(before).status !== 'closed';
        return reopens ? gate('cases', 'manage', updateIncident, nothing)(id, patch, log) : updateIncident(id, patch, log);
      }, nothing),
      addIncidents: gate('cases', 'manage', addIncidents, nothing),
      sendCase: gate('cases', 'edit', orNull(sendCase), none),
      ackViolations: gate('violations', 'edit', ackViolations, noUndo),
      openCaseFromViolations: gate('violations', 'edit', orNull(openCaseFromViolations), none),
      addIocs: gate('ioc', 'edit', addIocs, nothing),
      removeIoc: gate('ioc', 'edit', removeIoc, nothing),
      restoreIoc: gate('ioc', 'edit', restoreIoc, nothing),
      /* A source's own stop threshold is a manage setting, like the default one. */
      saveSources: gate('sources', 'edit', (list: LogSource[]) => {
        const moved = list.some((x) => (sourcesNow.current.find((o) => o.id === x.id)?.thresholdH ?? null) !== x.thresholdH);
        return moved ? gate('sources', 'manage', saveSources, noUndo)(list) : saveSources(list);
      }, noUndo),
      noticeSource: gate('sources', 'edit', noticeSource, noUndo),
      setSourceWatch: gate('sources', 'edit', setSourceWatch, noUndo),
      bindGroup: gate('sources', 'edit', bindGroup, noUndo),
      dismissGroup: gate('sources', 'edit', dismissGroup, noUndo),
      removeSources: gate('sources', 'manage', removeSources, noUndo),
      setSilenceH: gate('sources', 'manage', setSilenceH, noUndo),
      runChannel: gate('flow', 'edit', runChannel, no, false),
      retryFlowItem: gate('flow', 'edit', retryFlowItem, no, false),
      openCaseFromFlow: gate('flow', 'edit', orNull(openCaseFromFlow), none),
      dismissFlowItem: gate('flow', 'edit', dismissFlowItem, noUndo),
      setChannelEnabled: gate('flow', 'manage', setChannelEnabled, noUndo),
      renewChannelSecret: gate('flow', 'manage', renewChannelSecret, nothing),
      approveSend: gate('deliveries', 'edit', approveSend, same),
      retrySend: gate('deliveries', 'edit', retrySend, same),
      rejectSend: gate('deliveries', 'edit', rejectSend, noUndo),
      confirmDelivered: gate('deliveries', 'edit', confirmDelivered, noUndo),
      saveTemplate: gate('templates', 'edit', saveTemplate, nothing),
      removeTemplate: gate('templates', 'manage', removeTemplate, nothing),
      saveRule: gate('templates', 'manage', saveRule, nothing),
      removeRule: gate('templates', 'manage', removeRule, nothing),
      saveIssueInputs: gate('reports', 'edit', saveIssueInputs, noUndo),
      skipIssueSection: gate('reports', 'edit', skipIssueSection, noUndo),
      rebuildIssue: gate('reports', 'edit', rebuildIssue, noUndo),
      sendIssue: gate('reports', 'edit', sendIssue, no, false),
      retryIssue: gate('reports', 'edit', retryIssue, no, false),
      saveReportPlan: gate('reports', 'manage', saveReportPlan, noUndo),
      testSmtp: gate('senders', 'edit', testSmtp, no, false),
      saveSmtp: gate('senders', 'manage', saveSmtp, nothing),
      removeSmtp: gate('senders', 'manage', removeSmtp, nothing),
      updateCustomer: gate('customers', 'edit', updateCustomer, nothing),
      savePolicies: gate('policy', 'edit', savePolicies, noUndo),
      removePolicies: gate('policy', 'manage', removePolicies, noUndo),
    };
  }, [updateIncident, addIncidents, sendCase, ackViolations, openCaseFromViolations, addIocs, removeIoc, restoreIoc, saveSources, noticeSource, setSourceWatch, bindGroup, dismissGroup, removeSources, setSilenceH, runChannel, retryFlowItem, openCaseFromFlow, dismissFlowItem, setChannelEnabled, renewChannelSecret, approveSend, retrySend, rejectSend, confirmDelivered, saveTemplate, removeTemplate, saveRule, removeRule, saveIssueInputs, skipIssueSection, rebuildIssue, sendIssue, retryIssue, saveReportPlan, testSmtp, saveSmtp, removeSmtp, updateCustomer, savePolicies, removePolicies]);

  const value: Store = {
    incidents,
    customers,
    iocs,
    role,
    me,
    account,
    myRole,
    can,
    myCustomers,
    seesCustomer,
    scopeIds,
    ownCustomerId,
    scope,
    setScope,
    theme,
    setTheme,
    paletteOpen,
    setPaletteOpen,
    toast,
    flashId,
    flash,
    customerOf,
    visible,
    shortcuts,
    setShortcuts,
    templates,
    rules,
    violations,
    incoming,
    takeIncoming,
    sends,
    sendsOf,
    smtps,
    policies,
    policySeen,
    channels,
    flowItems,
    sources,
    unmappedGroups,
    silenceH,
    dismissedGroups,
    reportPlans,
    reportIssues,
    wafLinks,
    reportCtx,
    accounts,
    roles,
    sessions,
    sessionId,
    authEvents,
    signInPolicy: SIGN_IN_POLICY,
    inviteAccount,
    resendInvite,
    cancelInvite,
    updateAccount,
    suspendAccount,
    restoreAccount,
    unlockAccount,
    resetTwoFactor,
    revokeSession,
    revokeSessions,
    saveRole,
    removeRole,
    signedIn,
    signOut,
    switchAccount,
    notices,
    unreadNotices,
    readNotice,
    readAllNotices,
    noticePrefs,
    saveNoticePrefs,
    connections,
    testConnection,
    setConnectionSecret,
    setConnectionEnabled,
    saveConnection,
    notifyChannels,
    notifyRoutes,
    testNotifyChannel,
    setNotifyWebhook,
    saveNotifyChannel,
    removeNotifyChannel,
    saveNotifyRoutes,
    apiClients,
    createApiClient,
    rotateApiClient,
    endOldKey,
    keepApiClient,
    updateApiClient,
    revokeApiClient,
    adminEvents,
    securonixTokens,
    myToken,
    saveMyToken,
    removeMyToken,
    testMyToken,
    ...guarded,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
