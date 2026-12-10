export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Status = 'new' | 'investigating' | 'sent' | 'waiting' | 'closed';
export type Role = 'soc' | 'customer';
export type IocType = 'IP' | 'Hash' | 'Host';

export interface Contact {
  name: string;
  email: string;
}

export type RecipientLine = 'to' | 'cc' | 'bcc';

/* A named list of addresses: the old system's Branches and Mail Groups in one. Picked by name when sending,
   so a send can never point at a group that does not exist. */
export interface Department {
  id: string;
  name: string;
  type: 'Branch' | 'Group';
  contacts: Contact[];
  autoSend: boolean;
  /* Which line of the mail this group goes on. */
  line: RecipientLine;
}

export interface SlaTarget {
  mttd: number;
  mttr: number;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  partner: string;
  departments: Department[];
  sla: Record<Severity, SlaTarget>;
  encryption: { enabled: boolean; rule: string };
  /* The sender this customer's mail goes out through; null means the system Default. */
  smtpId: string | null;
  /* Mail that the Auto Incident Policy prepares waits for an analyst to check it before it goes out. */
  reviewBeforeSend: boolean;
  /* The log sources this customer sends; templates are chosen per case, not stored here. */
  logSources: string[];
  kpi: { closed: number; mttd: number; mttdWithin: number; mttr: number; mttrWithin: number };
}

export interface FieldItem {
  key: string;
  label: string;
  value: string | null;
  ioc?: IocType;
}

export interface FieldGroup {
  title: string;
  items: FieldItem[];
}

export interface Attachment {
  name: string;
  size: string;
}

export interface Comment {
  id: string;
  author: string;
  side: 'soc' | 'customer';
  internal: boolean;
  at: number;
  text: string;
  attachments: Attachment[];
}

export interface Activity {
  id: string;
  at: number;
  actor: string;
  text: string;
}

export interface Delivery {
  at: number;
  by: string;
  recipients: string[];
  file: string;
  encrypted: boolean;
  manual: boolean;
  /* Which templates this send used, so a report can be traced back later. */
  reportTemplateId?: string;
  emailTemplateId?: string;
  /* Set only when the analyst changed the mail's wording for this one send: what was actually sent. */
  mailEdit?: { subject: string; opening: string; closing: string };
}

export type TemplateKind = 'report' | 'email';

export interface Template {
  id: string;
  kind: TemplateKind;
  name: string;
  /* The system default for its kind: always exists, can be edited, cannot be deleted. */
  builtIn: boolean;
  note: string;
  /* Report: heading and the case fields shown in the report table, in order. */
  heading?: string;
  fields?: string[];
  /* Email: text with {{placeholders}}, and whether the report table goes into the body. */
  subject?: string;
  opening?: string;
  includeReport?: boolean;
  closing?: string;
  updatedAt: number;
  updatedBy: string;
}

/* Empty conditions mean "any". The most specific matching rule wins: customer, then Partner, then log source. */
export interface TemplateRule {
  id: string;
  kind: TemplateKind;
  customerId: string | null;
  partner: string | null;
  logSource: string | null;
  templateId: string;
}

export type SopKind = 'auth' | 'malware' | 'network' | 'phish' | 'priv' | 'web' | 'policy';

export interface Incident {
  id: string;
  customerId: string;
  departmentId: string;
  title: string;
  kind: SopKind;
  severity: Severity;
  status: Status;
  assignee: string | null;
  logSource: string;
  detectedAt: number;
  sentAt: number | null;
  closedAt: number | null;
  reopened: number;
  /* Time that never counts towards SLA: waiting on the customer, or closed before a Re-Open. */
  pausedMs: number;
  pausedAt: number | null;
  mttdPausedMs: number;
  groups: FieldGroup[];
  syncable: Record<string, string>;
  rawLog: string;
  parsedBy: 'SOAR' | 'IM2';
  aiState: 'ok' | 'down';
  sopApplied: boolean;
  pdf: 'ready' | 'failed';
  comments: Comment[];
  activity: Activity[];
  deliveries: Delivery[];
}

export interface Ioc {
  id: string;
  type: IocType;
  value: string;
  customerId: string;
  incidentId: string;
  by: string;
  at: number;
}

/* A raw detection from a SIEM, before anyone decides it is a case. Alarms from AlienVault arrive here too,
   so there is one queue to triage instead of three menus (Violations, High Risk, Alarms). */
export type ViolationSeverity = Severity | 'info';
export type AttackType = 'DDoS' | 'DoS' | 'Other';
export type ViolationSource = 'Securonix' | 'AlienVault';

export interface Violation {
  /* Event ID from the SIEM; unique per source. */
  id: string;
  source: ViolationSource;
  customerId: string;
  /* Tenant and Resource Group exactly as the SIEM names them; the customer is resolved from these. */
  tenant: string;
  resourceGroup: string;
  policy: string;
  threat: string;
  severity: ViolationSeverity;
  attack: AttackType;
  account: string | null;
  sourceIp: string | null;
  destination: string | null;
  deviceAction: 'allowed' | 'blocked' | null;
  at: number;
  /* Who decided it needs no case, and why. Undo clears it. */
  ack: { by: string; at: number; note: string } | null;
  /* The case this violation became, or was added to. */
  caseId: string | null;
  raw: Record<string, string>;
}

/* ---------- Sending to customers ---------- */

export type SmtpKind = 'smtp' | 'o365';

/* A way out for customer mail. Secrets are write-only: the page knows when one was set and when it expires,
   never its value, and a test always uses the stored one. */
export interface SmtpConfig {
  id: string;
  name: string;
  kind: SmtpKind;
  /* SMTP */
  host: string;
  port: number;
  security: 'ssl' | 'starttls';
  username: string;
  /* Microsoft 365 */
  tenantId: string;
  clientId: string;
  /* The address the mail comes from (SMTP) or the mailbox it is sent through (Microsoft 365). */
  from: string;
  fromName: string;
  mode: 'direct' | 'behalf';
  behalfOf: string;
  isDefault: boolean;
  secretSetAt: number;
  secretSetBy: string;
  /* Microsoft 365 client secrets expire; a password does not. */
  secretExpiresAt: number | null;
  lastTest: { at: number; ok: boolean; text: string } | null;
  updatedAt: number;
  updatedBy: string;
}

/* held: prepared by the Auto Incident Policy and waiting for an analyst. unknown: the mail server never answered,
   so nobody can tell whether the customer got it; it is never retried on its own. */
export type SendState = 'held' | 'sent' | 'failed' | 'unknown' | 'rejected';
export type SendCause = 'smtp-auth' | 'pdf-failed' | 'no-recipient' | 'timeout';

export interface SendRecipient {
  departmentId: string;
  name: string;
  line: RecipientLine;
  emails: string[];
}

/* One attempt to mail a case to its customer, from any path. The log keeps every attempt, failed ones included,
   and the exact file that went out. */
export interface SendAttempt {
  id: string;
  incidentId: string;
  customerId: string;
  at: number;
  /* auto: prepared by the Auto Incident Policy. manual: an analyst pressed send in the case. */
  channel: 'auto' | 'manual';
  by: string;
  state: SendState;
  subject: string;
  recipients: SendRecipient[];
  emailTemplateId: string;
  reportTemplateId: string;
  smtpId: string;
  file: string | null;
  encrypted: boolean;
  cause?: SendCause;
  /* What the server or the PDF step said, word for word. */
  detail?: string;
  /* Who let a held mail go, rejected it, or confirmed an unknown one reached the customer. */
  review?: { by: string; at: number; note: string };
  retryOf?: string;
  /* A later attempt for the same case took over, so this one needs nothing more. */
  supersededBy?: string;
}

/* ---------- Auto Incident Policy ---------- */

/* What happens when a Policy fires for a customer. The old system spread this over three menus (Auto Incident
   Policy, Suppression Rules, Aggregate Rules) that could contradict each other; here each customer and Policy
   name has one answer. A name with no rule opens no case and waits in the Violations queue. */
export type PolicyAction = 'single' | 'aggregate' | 'ignore';
/* Whether the mail the system prepares goes out at once or waits for review. 'default' follows the customer. */
export type PolicyEmail = 'default' | 'auto' | 'review';

export interface PolicyRule {
  id: string;
  customerId: string;
  /* Exactly as Securonix names it; matched without regard to letter case. */
  policy: string;
  action: PolicyAction;
  /* The severity of a case that gathers many events, which also picks its SLA. Set for aggregate only. */
  severity: Severity | null;
  email: PolicyEmail;
  note: string;
  /* Off stops the rule without losing it. */
  active: boolean;
  by: string;
  at: number;
}

/* A Policy name the SIEM raised for a customer, and how often, so names are picked instead of typed. */
export interface PolicySeen {
  customerId: string;
  policy: string;
  /* Events in the last 30 days and cases in the last 180, the windows the old suggestions used. */
  events: number;
  cases: number;
  lastAt: number;
}

/* ---------- Case intake (Flow Status) ---------- */

/* How a customer's detections reach IM2: a Cyware playbook posts them, or IM2 pulls them from Securonix. */
export type ChannelSource = 'cyware_webhook' | 'securonix_pull';

export interface IngestHour {
  /* Start of the hour. */
  at: number;
  received: number;
  /* Outside what the channel takes, e.g. a resource group that belongs to nobody. */
  dropped: number;
  /* Matched an Ignore rule, or repeated an event already counted. */
  suppressed: number;
  /* Its Policy has no rule for this customer: no case is opened, it waits in the Violations queue. */
  unruled: number;
  /* Opened a new case. */
  ticketed: number;
  /* Joined a case already open for the same Policy and entity. */
  merged: number;
  failed: number;
}

export interface IngestChannel {
  id: string;
  customerId: string;
  source: ChannelSource;
  /* The playbook or job as ops call it. */
  name: string;
  enabled: boolean;
  everyMin: number;
  lastRunAt: number;
  /* The last run that finished without an error. */
  lastOkAt: number;
  /* Events up to here are read. A late or failing run leaves a gap that the next good run catches up on,
     unlike the old fixed 5-minute window that lost whatever it missed. */
  cursorAt: number;
  error: { since: number; text: string } | null;
  /* The key the channel signs in with. Write-only like a mail sender's secret: who set it, when, when it expires. */
  secretSetAt: number;
  secretSetBy: string;
  secretExpiresAt: number | null;
  /* 24 hourly buckets, oldest first; the last one is the hour in progress. */
  hours: IngestHour[];
}

/* An alert the flow could not finish by itself. The old flows marked these done and moved on, so a case that
   never opened looked the same as one that was never needed. */
export type FlowCause = 'siem-error' | 'ticket-collision' | 'unmapped' | 'no-entity';

export interface FlowItem {
  id: string;
  channelId: string;
  customerId: string;
  /* The Securonix event id, as the SIEM gave it. */
  siemRef: string;
  policy: string;
  severity: ViolationSeverity;
  resourceGroup: string;
  at: number;
  cause: FlowCause;
  /* What the step said, word for word. */
  detail: string;
  attempts: number;
  /* Set once a person dealt with it: a case was opened (or joined), or it was let go with a reason. */
  outcome?: { by: string; at: number; caseId: string | null; note: string };
}

/* ---------- Log Source ---------- */

export type SourceCategory = 'firewall' | 'edr' | 'server' | 'identity' | 'email' | 'cloud' | 'network' | 'app' | 'ot';

/* One device or service that sends logs to the SIEM. The old system kept this list (Log Sources) apart from the
   device monitor that only CAAT had, and its Online/Offline was typed by hand. Here the registry and the health are one
   row, and health is worked out from when logs last arrived. */
export interface LogSource {
  id: string;
  customerId: string;
  /* As Securonix names it. One group can hold several devices. */
  resourceGroup: string;
  /* Hostname, or the id Securonix reports the device by. */
  host: string;
  ip: string | null;
  /* OS or platform, e.g. PAN-OS 11.1. */
  platform: string;
  category: SourceCategory;
  /* Log Source Name. The same names template rules use (Palo Alto, FortiGate, Microsoft Defender ...). */
  product: string;
  /* false: kept in the list but not watched, with the reason (retired, under maintenance). */
  watch: boolean;
  watchNote: string | null;
  /* Hours with no log before it counts as stopped; null uses the default. */
  thresholdH: number | null;
  /* Average events per second while sending, and bytes per event, for the generated volumes. */
  eps: number;
  bytesPerEvent: number;
  /* Sends once a day at this clock hour (a nightly batch) instead of all the time. */
  batchHour: number | null;
  /* Holes in the past where nothing came, [from, to]. */
  holes: [number, number][];
  /* null: nothing received yet. */
  firstSeenAt: number | null;
  /* When logs stopped; null while still sending. */
  stoppedAt: number | null;
  /* The customer was told it stopped. Cleared when logs come back. */
  notice: { by: string; at: number; note: string } | null;
  addedAt: number;
  addedBy: string;
  editedAt: number;
  editedBy: string;
}

/* A resource group the SIEM sends that no log source in the list belongs to. Its alerts cannot be put on a customer
   (Flow status lists them as unmapped resource groups). */
export interface UnmappedGroup {
  resourceGroup: string;
  tenant: string;
  /* The customer whose tenant it came in on, as a suggestion; a shared tenant has none. */
  customerId: string | null;
  firstSeenAt: number;
  events24h: number;
  /* Devices seen in the group, as Securonix reports them. */
  hosts: string[];
}

/* ---------- Reports ---------- */

/* The old system had one hard-coded generator per customer (CAAT, สส, Jaspal, BBLAM, Central), each pressed by hand
   every morning. Here a customer has plans built from one shared catalogue of sections, and each period that ends
   becomes an issue of the plan. */
export type ReportCadence = 'daily' | 'monthly';
export type ReportFormat = 'pdf' | 'docx' | 'xlsx';
export type ReportLanguage = 'th' | 'en';
/* review: waits for an analyst to send. auto: sent as soon as it is built, if nothing stops it. */
export type ReportSendMode = 'review' | 'auto';

export type ReportSectionId =
  | 'cover'
  | 'sources'
  | 'volume'
  | 'alerts'
  | 'logins'
  | 'cases'
  | 'open-cases'
  | 'sla'
  | 'top'
  | 'waf'
  | 'intel'
  | 'advice'
  | 'raw';

/* One place in a plan's document. Off keeps its place in the order without printing it. */
export interface ReportSectionSlot {
  id: ReportSectionId;
  on: boolean;
}

/* One recurring report for one customer. */
export interface ReportPlan {
  id: string;
  customerId: string;
  name: string;
  cadence: ReportCadence;
  format: ReportFormat;
  language: ReportLanguage;
  sections: ReportSectionSlot[];
  /* Recipients, picked from the customer's departments. */
  departmentIds: string[];
  sendMode: ReportSendMode;
  /* Hours after the period ends by which the issue should be out. */
  dueHours: number;
  active: boolean;
  updatedAt: number;
  updatedBy: string;
}

/* What a person writes. Everything else in a report is built from the system's own data. */
export interface ReportIntelItem {
  finding: string;
  status: string;
}

export interface ReportAdviceItem {
  title: string;
  detail: string;
  advice: string;
}

export interface ReportInputs {
  intel: ReportIntelItem[];
  advice: ReportAdviceItem[];
}

/* One edition of a plan for one period. Its state is never stored: it is worked out from this record, its plan,
   the content checks and the clock (src/reports.ts, issueState). */
export interface ReportIssue {
  id: string;
  planId: string;
  customerId: string;
  /* [periodStart, periodEnd): a daily period runs 07:00 to 07:00 Thai time, a Securonix day. */
  periodStart: number;
  periodEnd: number;
  builtAt: number;
  inputs: ReportInputs;
  /* Sections left out of this edition only; the plan keeps them. */
  skipped: ReportSectionId[];
  sent: { at: number; by: string; to: string[]; file: string } | null;
  /* The last send that did not go out, with what the mail server said, word for word. */
  failed: { at: number; detail: string } | null;
  editedAt: number | null;
  editedBy: string | null;
}

/* The connection to a customer's web application firewall (F5), for the WAF section. While it is in error no number
   is filled in: the old Jaspal report drew a made-up trend when F5 gave none. */
export interface WafLink {
  id: string;
  customerId: string;
  product: string;
  state: 'ok' | 'error';
  /* When the current state began. */
  since: number;
  /* What F5 last said, word for word. */
  detail: string;
}

/* ---------- Accounts, roles and notifications ---------- */

/* What a role may do in one area. Each level includes the ones below it, so the old "Edit without View" cannot
   happen, and a role cannot be granted a level the area does not have. */
export type AccessLevel = 'none' | 'view' | 'edit' | 'manage';

/* An area a role grants: one page, or the pages that share its data (Queue, Incidents and the incident page are all `cases`). */
export type ResourceId =
  | 'cases'
  | 'violations'
  | 'ioc'
  | 'sla'
  | 'sources'
  | 'flow'
  | 'deliveries'
  | 'templates'
  | 'reports'
  | 'senders'
  | 'customers'
  | 'policy'
  | 'accounts'
  | 'admin';

/* A SOC role works for many customers. A customer role belongs to customer staff and always names its customers. */
export type RoleSide = 'soc' | 'customer';

export interface AccountRole {
  id: string;
  name: string;
  description: string;
  side: RoleSide;
  /* Shipped with IM2: it can be read and copied, not changed or removed. */
  builtIn: boolean;
  grants: Record<ResourceId, AccessLevel>;
  updatedAt: number;
  updatedBy: string;
}

/* invited: the link is out and nobody has set a password yet. Locked is not a status: it is a time (lockedUntil)
   that runs out by itself or an admin clears. */
export type AccountStatus = 'invited' | 'active' | 'suspended';

export interface Account {
  id: string;
  name: string;
  /* The name the rest of the app shows on cases, comments and logs: "นิดา ส." */
  short: string;
  email: string;
  title: string;
  roleId: string;
  /* null: every customer, now and later (SOC roles only). A customer role always lists at least one. */
  customers: string[] | null;
  status: AccountStatus;
  createdAt: number;
  createdBy: string;
  invite?: { sentAt: number; expiresAt: number; by: string };
  /* When the authenticator was set up. null: not yet, or an admin reset it, so the next sign-in sets it up again. */
  twoFactorSince: number | null;
  passwordChangedAt: number | null;
  lastSignIn: { at: number; ip: string; device: string } | null;
  /* Wrong passwords and wrong codes in a row; a good sign-in clears it. */
  failedSignIns: number;
  lockedUntil: number | null;
  suspended?: { at: number; by: string; note: string };
}

export interface AccountSession {
  id: string;
  accountId: string;
  device: string;
  ip: string;
  startedAt: number;
  lastSeenAt: number;
}

export type AuthEventKind =
  | 'sign-in'
  | 'password-wrong'
  | 'code-wrong'
  | 'locked'
  | 'unlocked'
  | 'sign-out'
  | 'idle-timeout'
  | 'session-expired'
  | 'session-revoked'
  | 'password-changed'
  | 'reset-asked'
  | 'password-reset'
  | 'two-factor-set'
  | 'two-factor-reset'
  | 'invited'
  | 'invite-accepted'
  | 'invite-cancelled'
  | 'role-changed'
  | 'access-changed'
  | 'suspended'
  | 'restored'
  | 'role-saved'
  | 'role-removed'
  | 'policy-changed';

/* One line of the sign-in log (requirement 26). Kept for every account, including suspended ones. */
export interface AuthEvent {
  id: string;
  at: number;
  kind: AuthEventKind;
  /* The account the event is about. null: a sign-in with an email no account has. */
  accountId: string | null;
  /* As typed, so failed attempts on unknown emails are still readable. */
  email: string;
  /* Who did it: the account itself, the admin who changed it, or "System". */
  actor: string;
  ip: string;
  device: string;
  /* What changed or why, in words: "SOC analyst → Shift lead", or the reason an admin gave. */
  detail?: string;
}

/* The Keycloak realm settings IM2 shows (requirement 21): Keycloak enforces them, IM2 only quotes them. */
export interface SignInPolicy {
  /* Keycloak signs a session out after this long idle. */
  idleMinutes: number;
  /* How long a brute-force lock lasts. */
  lockMinutes: number;
  /* How long the link in Keycloak's invite email works. */
  inviteHours: number;
}

export type NoticeKind =
  | 'customer-reply'
  | 'soc-reply'
  | 'sla-risk'
  | 'mail-held'
  | 'mail-failed'
  | 'report-late'
  | 'account-locked';

/* Something happened that a person should know. Who gets it is worked out, never typed: named accounts, or everyone
   whose role reaches the area at the level and who sees the notice's customer. Nobody is told of their own action. */
export interface Notice {
  id: string;
  at: number;
  kind: NoticeKind;
  customerId: string | null;
  title: string;
  text: string;
  href: string;
  to: { accountIds: string[] } | { resource: ResourceId; level: AccessLevel };
  /* The short name of whoever caused it, or null for the system. */
  by: string | null;
  readBy: string[];
}

/* Per person and kind: show it in the bell, and also mail it. */
export type NoticePrefs = Record<NoticeKind, { bell: boolean; email: boolean }>;
