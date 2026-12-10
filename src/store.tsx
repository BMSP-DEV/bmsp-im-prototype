import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast as sonner } from 'sonner';
import { CUSTOMER_VIEW_ID, CUSTOMERS, INCIDENTS, IOCS, ME_CUSTOMER, ME_SOC, TEMPLATE_RULES, TEMPLATES, VIOLATIONS, incidentFromViolations, nextViolation } from './mock';
import { useStored } from './lib';
import { draftAttempt, judge, needsAction, nextSendId, recipientsFor, SENDS, SMTP_CONFIGS, smtpOf } from './sends';
import { POLICY_RULES, POLICY_SEEN, ruleFor } from './policies';
import { CHANNELS, FLOW_ITEMS, nextFlowCaseSeq } from './flows';
import { DEFAULT_SILENCE_H, SOURCES, UNMAPPED_GROUPS } from './sources';
import { issueState, normalizeSections, planEmails, REPORT_ISSUES, REPORT_PLANS, REPORT_STATE_LABEL, reportContent, reportFileName, WAF_LINKS, type ReportCtx } from './reports';
import type {
  Customer,
  Delivery,
  FlowItem,
  Incident,
  IngestChannel,
  Ioc,
  LogSource,
  PolicyRule,
  PolicySeen,
  ReportInputs,
  ReportIssue,
  ReportPlan,
  ReportSectionId,
  Role,
  SendAttempt,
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
  role: Role;
  setRole: (role: Role) => void;
  me: { name: string; title: string };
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
  addIocs: (items: Omit<Ioc, 'id'>[]) => void;
  removeIoc: (id: string) => void;
  restoreIoc: (item: Ioc) => void;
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
  openCaseFromViolations: (ids: string[]) => { caseId: string; undo: () => void };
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
  sendCase: (input: SendInput) => SendAttempt;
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
  openCaseFromFlow: (id: string) => { caseId: string; undo: () => void };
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
}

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
  const [role, setRole] = useStored<Role>('role', 'soc');
  const [scope, setScope] = useStored<string[] | null>('scope', null);
  const [theme, setTheme] = useStored<'dark' | 'light'>('theme-v4', 'dark');
  const [shortcuts, setShortcuts] = useStored<boolean>('shortcuts', true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimer = useRef<number>(undefined);

  document.documentElement.dataset.theme = theme;
  /* Read by every single-letter shortcut handler, so turning them off needs no wiring per page. */
  document.documentElement.dataset.shortcuts = shortcuts ? 'on' : 'off';

  const me = role === 'soc' ? ME_SOC : ME_CUSTOMER;

  /* One toast at a time; an action that can be undone keeps its toast a little longer. */
  const toast = useCallback((message: string, undo?: () => void) => {
    sonner.dismiss();
    sonner.success(message, { duration: undo ? 6000 : 3600, action: undo ? { label: 'เลิกทำ', onClick: undo } : undefined });
  }, []);

  /* Marks the row that just changed, so the eye finds it when the list comes back. */
  const flash = useCallback((id: string) => {
    setFlashId(id);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashId(null), 2400);
  }, []);

  const customerOf = useCallback((id: string) => customers.find((c) => c.id === id) as Customer, [customers]);

  const visible = useMemo(() => {
    if (role === 'customer') return incidents.filter((i) => i.customerId === CUSTOMER_VIEW_ID);
    return scope ? incidents.filter((i) => scope.includes(i.customerId)) : incidents;
  }, [incidents, role, scope]);

  const updateIncident = useCallback(
    (id: string, patch: (inc: Incident) => Incident, log?: string) => {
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
    (items: Omit<Ioc, 'id'>[]) => setIocs((list) => [...items.map((item, i) => ({ ...item, id: `ioc-${Date.now()}-${i}` })), ...list]),
    [],
  );

  const removeIoc = useCallback((id: string) => setIocs((list) => list.filter((i) => i.id !== id)), []);
  const restoreIoc = useCallback((item: Ioc) => setIocs((list) => [item, ...list.filter((i) => i.id !== item.id)]), []);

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

  const inScope = useCallback((customerId: string) => (role === 'customer' ? false : !scope || scope.includes(customerId)), [role, scope]);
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
        ? { ok: false, text: `Microsoft 365 ไม่ให้ token: client secret หมดอายุ (AADSTS7000222)` }
        : cfg.kind === 'o365'
          ? { ok: true, text: `ได้ token และเปิดกล่องเมล ${cfg.from} ได้` }
          : { ok: true, text: `เชื่อมต่อ ${cfg.host}:${cfg.port} และยืนยันตัวตนผ่าน` };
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
        `ส่ง PDF ถึง ${recipients.map((r) => r.name).join(', ')} · รายงาน ${report?.name} · เมล ${mail?.name}${input.mailEdit ? ' แก้ข้อความเฉพาะครั้งนี้' : ''}`,
        { mailEdit: input.mailEdit, manual: !!input.pdfByHand },
      );
      if (attempt.state === 'failed') updateIncident(inc.id, (x) => x, `ส่งเมลไม่สำเร็จ: ${attempt.detail}`);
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
      if (next.state === 'sent' && inc && !inc.assignee) updateIncident(inc.id, (x) => ({ ...x, assignee: me.name }), 'รับงาน');
      deliverToCase(next, `ตรวจและส่งเมลที่ระบบเตรียมไว้ถึง ${next.recipients.map((r) => r.name).join(', ')}`);
      if (next.state === 'failed') updateIncident(next.incidentId, (x) => x, `ตรวจเมลแล้วแต่ส่งไม่สำเร็จ: ${next.detail}`);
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
      updateIncident(prev.incidentId, (x) => x, `ไม่ส่งเมลที่ระบบเตรียมไว้${note ? `: ${note}` : ''}`);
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
      deliverToCase(next, `ส่งเมลใหม่แทนครั้งที่${prev.state === 'unknown' ? 'ไม่รู้ผล' : 'ไม่สำเร็จ'} ถึง ${next.recipients.map((r) => r.name).join(', ')}`);
      if (next.state === 'failed') updateIncident(next.incidentId, (x) => x, `ส่งเมลใหม่ไม่สำเร็จ: ${next.detail}`);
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
      deliverToCase(next, `ยืนยันว่าลูกค้าได้รับเมล ${prev.id} แล้ว${note ? `: ${note}` : ''}`);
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
      return { ok: true, text: missed > ch.everyMin ? `อ่านย้อน ${missed} นาทีที่ค้าง ได้ ${caught} event` : 'ทำงานแล้ว ไม่มีช่วงที่ค้าง' };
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
      const inc = incidentFromViolations([v], customer, by ?? 'ระบบ', caseId);
      const activity = [{ ...inc.activity[0], text: by ? `เปิดเคสจาก Flow Status: ${item.detail}` : 'ระบบเปิดเคสหลังลองใหม่จาก Flow Status' }];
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
      setFlowItems((list) => list.map((x) => (x.id === id ? { ...x, attempts: x.attempts + 1, outcome: { by: me.name, at: Date.now(), caseId, note: 'ลองใหม่สำเร็จ' } } : x)));
      return { ok: true, text: `เปิดเคส ${caseId} แล้ว`, caseId };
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
      return { ok: true, text: `ส่ง ${issue.id} ถึง ${to.length} ที่อยู่แล้ว` };
    },
    [allReportPlans, customers, me.name, reportCtx],
  );
  const sendIssue = useCallback(
    (issueId: string) => {
      const issue = allReportIssues.find((x) => x.id === issueId) as ReportIssue;
      if (issue.sent) return { ok: false, text: 'ฉบับนี้ส่งไปแล้ว' };
      if (issue.failed) return { ok: false, text: 'ครั้งก่อนส่งไม่สำเร็จ ให้ลองส่งใหม่' };
      return deliver(issue);
    },
    [allReportIssues, deliver],
  );
  const retryIssue = useCallback(
    (issueId: string) => {
      const issue = allReportIssues.find((x) => x.id === issueId) as ReportIssue;
      return issue.sent ? { ok: false, text: 'ฉบับนี้ส่งไปแล้ว' } : deliver(issue);
    },
    [allReportIssues, deliver],
  );

  const value: Store = {
    incidents,
    customers,
    iocs,
    role,
    setRole,
    me,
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
    updateIncident,
    addIncidents,
    updateCustomer,
    addIocs,
    removeIoc,
    restoreIoc,
    shortcuts,
    setShortcuts,
    templates,
    rules,
    saveTemplate,
    removeTemplate,
    saveRule,
    removeRule,
    violations,
    incoming,
    takeIncoming,
    ackViolations,
    openCaseFromViolations,
    sends,
    sendsOf,
    smtps,
    saveSmtp,
    removeSmtp,
    testSmtp,
    sendCase,
    approveSend,
    rejectSend,
    retrySend,
    confirmDelivered,
    policies,
    policySeen,
    savePolicies,
    removePolicies,
    channels,
    flowItems,
    runChannel,
    setChannelEnabled,
    renewChannelSecret,
    retryFlowItem,
    openCaseFromFlow,
    dismissFlowItem,
    sources,
    unmappedGroups,
    silenceH,
    setSilenceH,
    saveSources,
    removeSources,
    noticeSource,
    setSourceWatch,
    bindGroup,
    dismissGroup,
    dismissedGroups,
    reportPlans,
    reportIssues,
    wafLinks,
    reportCtx,
    saveReportPlan,
    saveIssueInputs,
    skipIssueSection,
    rebuildIssue,
    sendIssue,
    retryIssue,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
