export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Status = 'new' | 'investigating' | 'sent' | 'waiting' | 'closed';
export type Role = 'soc' | 'customer';
export type IocType = 'IP' | 'Hash' | 'Host' | 'Domain' | 'URL' | 'Email';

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
  /* How this Site numbers new incidents, e.g. TRCS-INC-000001. Incidents made before keep their numbers. */
  numbering: CaseNumbering;
  /* Closing an incident in IM2 also closes the linked Securonix incident. */
  securonixAutoClose: boolean;
  /* How the incident page shows this customer's fields; see caseView.ts. */
  caseView?: CaseView;
}

export interface CaseNumbering {
  prefix: string;
  digits: number;
  next: number;
}

/* A customer's own way of showing its incidents. Values and search never change, only what the page shows. */
export interface CaseView {
  /* Display names by field key, e.g. { securonix_no: 'WB' }. */
  labels?: Record<string, string>;
  /* The second figure on the summary card. Missing means Risk score; null hides it; any other field key takes its place.
     Anything but Risk score here also keeps Risk score off this customer's view of the incident page. */
  stat?: string | null;
  updatedAt?: number;
  updatedBy?: string;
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
  /* Report: its heading, the frame it is laid out on, and what fills the frame's slots, each by slot id.
     placements: the case fields in a text slot, in order, or the one field of a table slot. A field may sit in more than one slot.
     texts: what a longtext or markdown slot says, with {{placeholders}}, up to 8000 characters.
     images: the picture in an image slot. The api keeps an uploaded image's id; the prototype keeps a data URL. */
  heading?: string;
  frameId?: string;
  placements?: Record<string, string[]>;
  texts?: Record<string, string>;
  images?: Record<string, string>;
  /* Email: text with {{placeholders}}, and whether the report table goes into the body. */
  subject?: string;
  opening?: string;
  includeReport?: boolean;
  closing?: string;
  /* Email text blocks set on the Templates page; every one takes {{placeholders}}: the line in the header,
     the greeting, the title over the table, the signature and a small note at the end. A report's fixed
     text lives in its frame instead. */
  banner?: string;
  greeting?: string;
  tableTitle?: string;
  signature?: string;
  footnote?: string;
  /* Report: the names the report shows for fields, by field key, where they differ from the dictionary's. */
  fieldLabels?: Record<string, string>;
  /* How it looks; missing means the default look (see templates.tsx lookOf). */
  look?: TemplateLook;
  updatedAt: number;
  updatedBy: string;
}

export type TemplateBlock = 'greeting' | 'opening' | 'table' | 'closing' | 'signature' | 'footnote';

/* A template's look, set with plain controls (no drag and drop). Blocks are listed in the order they render. */
export interface TemplateLook {
  accent: string;
  logo: 'soc' | 'customer' | 'none' | 'upload';
  logoData?: string;
  logoName?: string;
  header: 'band' | 'line' | 'plain' | 'none';
  align: 'left' | 'center';
  table: 'lines' | 'striped' | 'boxed';
  density: 'compact' | 'comfortable';
  blocks: { id: TemplateBlock; on: boolean }[];
}

/* ---------- Report frames ---------- */

/* What a field from the dictionary is: a short value, a paragraph, or rows. Set in code, never by a template. */
export type DictType = 'text' | 'longtext' | 'table';

/* A place in a frame section. The frame only shapes it; the template fills it. fixed is text typed into the frame
   itself, with {{placeholders}}. text takes case fields, which the template picks, and lays them out in 1 or 2
   columns. table takes one table field and shows its first `columns` columns (1 to 8), or every column when unset.
   longtext and markdown take text the template writes, image a picture it uploads. */
export type SlotKind = 'fixed' | 'text' | 'longtext' | 'table' | 'markdown' | 'image';
export interface FrameSlot {
  id: string;
  kind: SlotKind;
  name: string;
  text?: string;
  columns?: number;
}

export interface FrameSection {
  id: string;
  title: string;
  slots: FrameSlot[];
  /* This section's own title band; absent means the frame's style.section. Replaces it whole, no merging. */
  style?: ReportBandStyle;
}

/* How a frame draws the report (the api's ReportStyle): sizes in pt and mm, colours #rrggbb. Defaults in reportStyle.ts. */
export type TextAlign = 'left' | 'center' | 'right';
export interface ReportTextStyle {
  size: number;
  bold: boolean;
  color: string;
  align: TextAlign;
}
/* A band: the page header or a section title. Height 0 fits the text and cannot carry an image. The api keeps an
   image as an uploaded image's id; the prototype keeps the picture itself as a data URL. "" is none. */
export interface ReportBandStyle {
  height: number;
  fill: string;
  image: string;
  border: 'none' | 'bottom' | 'box';
  borderColor: string;
  padding: number;
  text: ReportTextStyle;
}
/* The page header: from the lead side, the logo, the mark, then the template's heading in the width left. */
export interface ReportHeaderStyle extends ReportBandStyle {
  mark: string;
  markText: ReportTextStyle;
  logo: string;
  leadSide: 'left' | 'right';
  lineBelow: boolean;
}
export interface ReportStyle {
  header: ReportHeaderStyle;
  section: ReportBandStyle;
  /* The small bold names over tables. */
  label: ReportTextStyle;
}

/* A report frame: the page layout and sections a report template is built on. Templates on one frame
   look alike and differ in the fields they put into its slots. Editing a frame changes every template on it. */
export interface ReportFrame {
  id: string;
  name: string;
  note: string;
  /* The system's own frame: can be edited, cannot be deleted. */
  builtIn: boolean;
  sections: FrameSection[];
  /* The look of every report on this frame; the template gives only the heading text. */
  style: ReportStyle;
  updatedAt: number;
  updatedBy: string;
}

/* A customer's letterhead: the header and footer drawn around every email and report that customer gets,
   whatever template is used. A customer with no letterhead gets the template as is. */
export interface Letterhead {
  customerId: string;
  on: boolean;
  color: string;
  logo: 'mark' | 'upload' | 'none';
  logoData?: string;
  logoName?: string;
  title: string;
  tagline: string;
  address: string;
  notice: string;
  border: 'none' | 'line' | 'double';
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
  /* The Securonix incident number, kept as text so leading zeros survive; null when nothing links it. */
  securonixNo: string | null;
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
  /* IM-04: the latest pull of this incident's data from Securonix by its number. Unset on incidents made before it. */
  securonixPull?: SecuronixPull;
  /* IM-02: closing the linked Securonix incident after IM2 closes it. Unset until the incident is first closed. */
  securonixClose?: SecuronixCloseSync;
  /* The Securonix Policy name that opened it, so its Auto Incident Policy rule can pick the report template.
     Unset on incidents opened by hand. */
  policy?: string;
}

export interface SecuronixPull {
  state: 'fetching' | 'fetched' | 'not-found' | 'failed';
  at: number;
  attempt: number;
  fields: number;
  text: string;
}

/* skipped: nothing was sent to Securonix, and text says why. */
export interface SecuronixCloseSync {
  state: 'closing' | 'closed' | 'failed' | 'skipped';
  at: number;
  attempt: number;
  by: string;
  text: string;
}

/* How an IoC reached IM2: sent from an incident (Isolate), typed in by hand, or imported from a file. */
export type IocChannel = 'incident' | 'manual' | 'import';

/* What an IoC did at one Site, as an analyst wrote it down. */
export interface IocImpact {
  id: string;
  customerId: string;
  text: string;
  by: string;
  at: number;
}

/* An event a SIEM log search found for the value, outside what IM2 already holds as Violations or incident fields. */
export interface IocSighting {
  at: number;
  customerId: string;
  source: string;
  event: string;
  action: 'allowed' | 'blocked';
  incidentId: string | null;
}

export interface Ioc {
  id: string;
  type: IocType;
  value: string;
  /* The Site it was found at; null for an IoC added for every Site, e.g. from a threat feed. */
  customerId: string | null;
  incidentId: string | null;
  by: string;
  /* When IM2 received it, whatever the channel. */
  at: number;
  /* Missing on values isolated before the channel was recorded; those came from an incident. */
  channel?: IocChannel;
  /* The file an imported IoC came from. */
  file?: string;
  note?: string;
  impacts?: IocImpact[];
  sightings?: IocSighting[];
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
  /* Raw event fields (Securonix names, e.g. sourceaddress) whose values tell one incident from another. Events
     with the same policy and the same values are aggregated and suppressed together. */
  entities: string[];
  /* What an event with no value in one of the entity fields does. */
  onMissing: PolicyMissing;
  /* Open incident only: minutes after an incident opens during which repeats with the same entity values join it
     instead of opening another. Null is off. */
  suppressMin: number | null;
  /* The report template incidents from this rule are sent with. Null is the Default report template. */
  templateId: string | null;
}

/* blank: still matches, the empty value shows as "—" and such events group together. triage: waits in Violations. */
export type PolicyMissing = 'blank' | 'triage';

/* How one Site uses the default (master) policies. A Site with no entry has them on. */
export interface PolicyDefaultUse {
  customerId: string;
  on: boolean;
  /* Default rules turned off for this Site only. */
  off: string[];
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

/* A resource group the SIEM sends that no log source in the list belongs to. Its alerts cannot be put on a customer. */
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

/* ---------- Log checks: device groups, check queries and the alerts they send ---------- */

/* Devices watched together, picked by hand. A device can be in more than one group. */
export interface SourceGroup {
  id: string;
  customerId: string;
  name: string;
  sourceIds: string[];
  createdBy: string;
  createdAt: number;
}

/* Where a check query runs: a SIEM tenant or a log store the SOC can query. */
export interface CheckDataSource {
  id: string;
  name: string;
  kind: 'Securonix' | 'Elasticsearch';
  /* null: shared by every customer. */
  customerId: string | null;
  endpoint: string;
  /* Prototype: the data source refuses connections from this time on, so a failed run can be shown. */
  error: { since: number; text: string } | null;
}

/* found: every device in scope has logs inside its threshold. none: the query ran and at least one device has none.
   error: the query could not run, so nothing is known. */
export type CheckOutcome = 'found' | 'none' | 'error';

export interface CheckRun {
  at: number;
  ms: number;
  outcome: CheckOutcome;
  error: string | null;
  /* Per device: the newest log by the query's time field, and events inside the window. */
  devices: { sourceId: string; lastLogAt: number | null; events: number }[];
  /* 'Schedule', or the person who pressed Run now. */
  by: string;
}

export interface SourceQuery {
  id: string;
  name: string;
  customerId: string;
  dataSourceId: string;
  scope: { kind: 'group' | 'device'; id: string };
  text: string;
  timeField: string;
  everyMin: number;
  /* Alert when a device has no logs for this long. A device in a group may have its own value. */
  missingAfterMin: number;
  overrides: Record<string, number>;
  /* 0: no reminders. */
  reminderEveryMin: number;
  reminderMax: number;
  on: boolean;
  lastRun: CheckRun | null;
  nextRunAt: number;
  editedBy: string;
  editedAt: number;
}

export type LogAlertKind = 'missing' | 'reminder' | 'recovery';

export interface LogAlertDelivery {
  channelId: string;
  name: string;
  kind: AlertChannelKind;
  ok: boolean;
  detail: string;
}

/* One message the checks sent, or 'failed': a run that could not connect, kept in the history and not sent as missing. */
export interface LogAlert {
  id: string;
  kind: LogAlertKind | 'failed';
  sourceId: string | null;
  queryId: string;
  at: number;
  lastLogAt: number | null;
  /* The reminder's number; 0 for the others. */
  reminder: number;
  subject: string;
  body: string;
  deliveries: LogAlertDelivery[];
}

/* A device with a missing-log alert that has not recovered yet. */
export interface OpenLogAlert {
  sourceId: string;
  queryId: string;
  openedAt: number;
  lastLogAt: number | null;
  reminders: number;
  lastSentAt: number;
  /* Reminders stopped by a person; the recovery is still sent. */
  stopped: { by: string; at: number } | null;
}

export type AlertChannelKind = 'email' | 'teams' | 'webhook';

/* A destination for log-check messages: email addresses, a Teams webhook, or another system's webhook. */
export interface AlertChannel {
  id: string;
  kind: AlertChannelKind;
  name: string;
  target: string;
  types: Record<LogAlertKind, boolean>;
  on: boolean;
  lastTest: { at: number; type: LogAlertKind; ok: boolean; detail: string } | null;
}

export interface SourceMonitor {
  groups: SourceGroup[];
  dataSources: CheckDataSource[];
  queries: SourceQuery[];
  alerts: LogAlert[];
  open: OpenLogAlert[];
  channels: AlertChannel[];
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
  /* Set on an edition someone made for a period they picked, rather than one a cadence ended (IM-29 to IM-31). */
  onDemand?: ReportOnDemand;
}

/* A calendar period (day, month, calendar quarter, year) or a custom range of days. */
export type ReportRangeKind = 'day' | 'month' | 'quarter' | 'year' | 'custom';
export interface ReportPeriodPick {
  kind: ReportRangeKind;
  /* First and last calendar day, both included, as YYYY-MM-DD in Thai time (ICT, UTC+7). */
  from: string;
  to: string;
}
export interface ReportOnDemand extends ReportPeriodPick {
  format: ReportFormat;
  by: string;
  at: number;
  /* What the data pull counted when the edition was made, so the document can be checked against it. */
  pulled: { incidents: number; alerts: number };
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
  | 'devices'
  | 'sla'
  | 'sources'
  | 'deliveries'
  | 'templates'
  | 'reports'
  | 'senders'
  | 'customers'
  | 'policy'
  | 'accounts'
  | 'caseview';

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

/* ---------- Customer connections and device actions (IM-35 … IM-38) ---------- */

/* A customer system IM2 talks to: SentinelOne (EDR), CrowdSec, or any other REST API. */
export type ConnectionKind = 's1' | 'crowdsec' | 'rest';
export type ConnectionAuth = 'token' | 'oauth';
/* How a device in the incident is found in the EDR. */
export type DeviceMatchField = 'hostname' | 'ip';
export type BlockValueType = 'ip' | 'username' | 'hostname' | 'hash';
export type ConnectionTestResult = 'ok' | 'expired' | 'unreachable';

/* Secrets are write-only, as for mail senders: the page keeps the last 4 characters to tell tokens apart, never the value. */
export interface Connection {
  id: string;
  customerId: string;
  kind: ConnectionKind;
  name: string;
  url: string;
  auth: ConnectionAuth;
  /* OAuth only. */
  clientId: string;
  secretHint: string;
  secretSetAt: number;
  secretSetBy: string;
  /* When the vendor says the stored token stops working; null when it does not expire. */
  secretExpiresAt: number | null;
  isolate: boolean;
  matchField: DeviceMatchField;
  /* The incident field whose value is sent as the Block target; null turns Block off. */
  blockField: string | null;
  lastTest: { at: number; by: string; result: ConnectionTestResult; text: string } | null;
  updatedAt: number;
  updatedBy: string;
}

export type DeviceActionKind = 'isolate' | 'release' | 'block' | 'test' | 'connection';
export type DeviceActionState = 'pending' | 'done' | 'failed' | 'refused';

/* One line of a customer's device-action log: a command, a connection test, or a change to a connection. Never a secret. */
export interface DeviceLogEntry {
  id: string;
  at: number;
  customerId: string;
  incidentId: string | null;
  connectionId: string | null;
  connectionName: string;
  kind: DeviceActionKind;
  /* The hostname or value the command was for. */
  target: string | null;
  /* The EDR's own id for the device, or the incident field the value came from. */
  targetId: string | null;
  by: string;
  state: DeviceActionState;
  detail: string;
  doneAt: number | null;
}
