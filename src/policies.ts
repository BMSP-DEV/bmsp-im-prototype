/* Auto Incident Policy: what happens when a Policy fires for a customer. Seed rules, the names each customer's SIEM
   has raised, and the few rules every view shares. */

import type { Customer, PolicyAction, PolicyDefaultUse, PolicyEmail, PolicyMissing, PolicyRule, PolicySeen, Severity } from './types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();

export const POLICY_ACTION_LABEL: Record<PolicyAction, string> = { single: 'Open incident', aggregate: 'Aggregate', ignore: 'Ignore' };
export const POLICY_ACTION_HINT: Record<PolicyAction, string> = {
  single: 'One incident per event',
  aggregate: 'Events with the same policy and entity values within the SLA window become one incident',
  ignore: 'Judged as noise. No incident and no suggestion',
};
/* A name with no rule: the allowlist opens nothing for it, so it waits for a person in the Violations queue. */
export const NO_RULE_LABEL = 'Not set';
export const NO_RULE_HINT = 'No automatic incident. Waits for triage in Violations';

export const POLICY_EMAIL_LABEL: Record<PolicyEmail, string> = { default: 'Customer default', auto: 'Send immediately', review: 'Review before sending' };

/* Policy names are compared the way Securonix matching works: exact, but not by letter case. */
export const policyKey = (name: string) => name.trim().toLowerCase();
export const samePolicy = (a: string, b: string) => policyKey(a) === policyKey(b);

export const ruleFor = (rules: PolicyRule[], customerId: string, policy: string) =>
  rules.find((r) => r.customerId === customerId && samePolicy(r.policy, policy));

/* Whether a prepared mail for this Policy waits for review: the rule's own choice first, then the customer's. */
export const reviewsMail = (rule: PolicyRule | undefined, customer: Customer) =>
  rule && rule.email !== 'default' ? rule.email === 'review' : customer.reviewBeforeSend;

/* The whole answer to "what happens when this Policy fires for this customer". An inactive rule answers nothing. */
export function outcomeOf(rules: PolicyRule[], customer: Customer, policy: string) {
  const rule = ruleFor(rules, customer.id, policy);
  const live = rule?.active ? rule : undefined;
  const action: PolicyAction | null = live?.action ?? null;
  return {
    rule,
    action,
    /* Only a case that opens sends mail. */
    review: action === 'single' || action === 'aggregate' ? reviewsMail(live, customer) : null,
    text: action ? POLICY_ACTION_HINT[action] : rule ? 'Rule is off, so no incident. Waits for triage in Violations' : NO_RULE_HINT,
  };
}

/* Why a name cannot be saved for this customer, or null. One rule per customer and name covers every action,
   so a name can never be both ignored and opened. */
export function policyProblem(rules: PolicyRule[], customer: Customer, name: string, exceptId?: string): string | null {
  if (!name.trim()) return 'Enter a policy name.';
  const clash = rules.find((r) => r.id !== exceptId && r.customerId === customer.id && samePolicy(r.policy, name));
  if (!clash) return null;
  return `"${clash.policy}" already has a rule at ${customer.name}: ${POLICY_ACTION_LABEL[clash.action]}.`;
}

/* How long a gathering case keeps taking events: the customer's resolution target for the case's severity, in
   minutes. The old pages never showed this, so admins could not tell how long events were grouped. */
export const aggregateWindow = (customer: Customer, severity: Severity) => customer.sla[severity].mttr;

/* ---------- Entity names (IM-39) ---------- */

/* The fields offered first. Any other raw field of the event can be typed by its Securonix name. */
export const ENTITY_FIELDS: { key: string; label: string; kind: string }[] = [
  { key: 'sourceaddress', label: 'Source IP', kind: 'IP address' },
  { key: 'destinationaddress', label: 'Destination IP', kind: 'IP address' },
  { key: 'accountname', label: 'Account', kind: 'User name' },
  { key: 'sourcehostname', label: 'Source host', kind: 'Host name' },
  { key: 'destinationport', label: 'Destination port', kind: 'Port' },
  { key: 'resourcegroupname', label: 'Resource group', kind: 'Log source' },
  { key: 'threatname', label: 'Threat', kind: 'Text' },
];
export const MAX_ENTITIES = 5;
export const entityLabel = (key: string) => ENTITY_FIELDS.find((f) => f.key === key)?.label ?? key;
/* A raw field name as Securonix writes it: lower case letters, digits and underscores. */
export const entityKeyProblem = (key: string) => (/^[a-z][a-z0-9_]{1,39}$/.test(key) ? null : 'Use the raw field name: lower case letters, digits or _, e.g. sourceaddress.');
export const ON_MISSING_LABEL: Record<PolicyMissing, string> = { blank: 'Still match, show "—"', triage: 'Send to triage' };

/* The value of each entity field in one event. An empty or absent field is null. */
export const captureEntities = (entities: string[], raw: Record<string, unknown>) =>
  entities.map((key) => {
    const v = raw[key];
    const text = v === null || v === undefined ? '' : String(v).trim();
    return { key, label: entityLabel(key), value: text || null };
  });

/* What a rule does with this event: the key it groups under, or null when the event must wait for triage. */
export function entityKeyOf(rule: Pick<PolicyRule, 'entities' | 'onMissing'>, raw: Record<string, unknown>) {
  const got = captureEntities(rule.entities, raw);
  if (rule.onMissing === 'triage' && got.some((g) => !g.value)) return null;
  return got.map((g) => g.value ?? '—').join(' · ');
}

/* ---------- Suppression (IM-40) ---------- */

export const SUPPRESS_PRESETS = [30, 60, 90];
export const SUPPRESS_MIN = 5;
export const SUPPRESS_MAX = 1440;
export const suppressProblem = (min: number | null) =>
  min === null || (Number.isInteger(min) && min >= SUPPRESS_MIN && min <= SUPPRESS_MAX) ? null : `Suppression must be a whole number from ${SUPPRESS_MIN} to ${SUPPRESS_MAX.toLocaleString('en-US')} minutes.`;

/* ---------- Default (master) policies (IM-41) ---------- */

/* Default rules carry this in place of a customer id. */
export const DEFAULT_SITE = 'default';

export const useOf = (use: PolicyDefaultUse[], customerId: string): PolicyDefaultUse =>
  use.find((u) => u.customerId === customerId) ?? { customerId, on: true, off: [], by: 'System', at: 0 };

/* in-effect: the default answers for this Site. overridden: the Site has its own rule for the name.
   site-off: the Site has defaults off. one-off: this default alone is off at the Site. */
export type DefaultState = 'in-effect' | 'overridden' | 'site-off' | 'one-off';

/* The rule that answers for a Site and a name, and where it comes from. The Site's own rule always wins, even
   when it is off, so a Site can always say "not here" for one name. */
export function effectiveRule(rules: PolicyRule[], defaults: PolicyRule[], use: PolicyDefaultUse[], customerId: string, policy: string) {
  const site = ruleFor(rules, customerId, policy);
  const def = ruleFor(defaults, DEFAULT_SITE, policy);
  const u = useOf(use, customerId);
  const state: DefaultState | null = !def ? null : site ? 'overridden' : !u.on ? 'site-off' : u.off.includes(def.id) ? 'one-off' : 'in-effect';
  const rule = site ?? (state === 'in-effect' ? def : undefined);
  const from: 'site' | 'default' | null = site ? 'site' : rule ? 'default' : null;
  return { rule, from, site, def, state };
}

export const DEFAULT_STATE_TEXT: Record<DefaultState, string> = {
  'in-effect': 'Default policy. This Site has no rule of its own for this name',
  overridden: 'This Site’s own rule overrides the default policy',
  'site-off': 'Default policies are off at this Site',
  'one-off': 'This default policy is turned off at this Site',
};

/* Where a default rule answers, and where it does not and why. */
export function defaultReach(def: Pick<PolicyRule, 'policy' | 'id'>, rules: PolicyRule[], use: PolicyDefaultUse[], customers: Customer[]) {
  const applies: Customer[] = [];
  const overridden: Customer[] = [];
  const off: Customer[] = [];
  for (const c of customers) {
    const u = useOf(use, c.id);
    if (ruleFor(rules, c.id, def.policy)) overridden.push(c);
    else if (!u.on || u.off.includes(def.id)) off.push(c);
    else applies.push(c);
  }
  return { applies, overridden, off };
}

/* The rules that answer at a Site: its own, plus the defaults in effect there. */
export function siteRules(rules: PolicyRule[], defaults: PolicyRule[], use: PolicyDefaultUse[], customerId: string) {
  const own = rules.filter((r) => r.customerId === customerId);
  const inherited = defaults.filter((d) => effectiveRule(rules, defaults, use, customerId, d.policy).from === 'default');
  return [...own, ...inherited];
}

/* Every Site rule and default policy that sends incidents with this report template. */
export const rulesUsing = (templateId: string, rules: PolicyRule[], defaults: PolicyRule[]) => [...rules, ...defaults].filter((r) => r.templateId === templateId && r.action !== 'ignore');

let serial = 100;
export const nextPolicyId = () => `pol-${++serial}`;

/* ---------- Seed ---------- */

/* A rule only acts on events after it is saved, so a rule set a few hours ago (daysAgo below 1) leaves the earlier
   events of its Policy waiting in the Violations queue, as the seed there shows. */
type R = [policy: string, action: PolicyAction, email?: PolicyEmail, severity?: Severity | null, note?: string, active?: boolean, daysAgo?: number, by?: string];
const HOURS = (h: number) => h / 24;

/* Seed entities from the kind of name: sign-in names by account and address, network names by both ends. */
function entitiesFor(policy: string) {
  if (/login|logon|sign-in|stuffing|brute|spray|vpn/i.test(policy)) return ['accountname', 'sourceaddress'];
  if (/account|admin|privileged|credential|kerbero|mailbox/i.test(policy)) return ['accountname'];
  if (/scan|flood|ddos|lateral|transfer|tunnel|c2|beacon|exfil|dos /i.test(policy)) return ['sourceaddress', 'destinationaddress'];
  return ['sourceaddress'];
}
const SUPPRESS: Record<string, number> = {
  'Multiple failed logins followed by success': 60,
  'VPN login from unusual country': 30,
  'Admin login from new device': 90,
  'Disabled account login attempt': 60,
  'Web shell upload attempt': 30,
  'New local admin account created': 45,
};

/* The report template each seed rule picks, as the old template rules did: Sinority's Sites take its contract
   format, KKF's management wants the short one, network names elsewhere take the network layout, and the rest
   of PPE, WRI and MNR take the library's format for their main log source (ids from mockLibrary.ts). */
const SITE_SOURCE_TEMPLATE: Record<string, string> = { ppe: 'rpt-lib-defender', wri: 'rpt-lib-securonix', mnr: 'rpt-lib-windows' };
const NETWORK_NAME = /scan|flood|ddos|dos |lateral|transfer|tunnel|c2|beacon|exfil|firewall|remote desktop/i;
function templateFor(customerId: string, policy: string, action: PolicyAction): string | null {
  if (action === 'ignore') return null;
  if (customerId === 'snk' || customerId === 'tlt') return 'rpt-sinority';
  if (customerId === 'kkf') return 'rpt-exec';
  return NETWORK_NAME.test(policy) ? 'rpt-network' : (SITE_SOURCE_TEMPLATE[customerId] ?? null);
}

const RULES: Record<string, R[]> = {
  snk: [
    ['Multiple failed logins followed by success', 'single'],
    ['Suspicious PowerShell encoded command', 'single', 'auto'],
    ['SMB lateral movement between workstations', 'aggregate', 'review', 'high'],
    ['Service account interactive logon', 'single'],
    ['Large outbound transfer after hours', 'aggregate', 'default', 'medium'],
    ['USB mass storage connected', 'ignore', 'default', null, 'สาขาใช้ USB ส่งเอกสารกับกรมศุลกากร ลูกค้าแจ้งไว้แล้ว', true, HOURS(1.5), 'อรทัย ม.'],
    ['Phishing campaign reported by staff', 'aggregate', 'default', 'medium', 'หยุดไว้ระหว่างลูกค้าทำ phishing simulation ถึงสิ้นเดือน', false, 3, 'นิดา ส.'],
  ],
  ppe: [
    ['Ransomware behaviour: mass file rename', 'single', 'auto'],
    ['VPN login from unusual country', 'single'],
    ['Firewall policy changed outside change window', 'single', 'review'],
    ['DDoS SYN flood on edge firewall', 'aggregate', 'default', 'high', 'ปิดไว้ระหว่างลูกค้าเปลี่ยน edge firewall ถึง 15 ธ.ค. ระหว่างนี้คัดกรองเองที่ Violations', false, HOURS(3), 'นิดา ส.'],
    ['Suspicious scheduled task created', 'single'],
    ['Port scan from internal host', 'aggregate', 'default', 'low'],
  ],
  tlt: [
    ['Phishing URL clicked by user', 'single'],
    ['Credential stuffing on e-commerce login', 'aggregate', 'auto', 'high'],
    ['POS terminal beaconing to unknown host', 'single', 'review'],
    ['Admin login from new device', 'single'],
    ['DNS tunnelling to newly registered domain', 'single', 'default', null, 'ตั้งหลังเหตุเมื่อเช้า ลูกค้าขอให้เปิดเคสทุกครั้ง', true, HOURS(5), 'นิดา ส.'],
    ['Port scan from internal host', 'ignore', 'default', null, 'เครื่อง inventory ของ POS สแกนทุกคืน 01:00–03:00', true, HOURS(1), 'ธนวัฒน์ ร.'],
  ],
  wri: [
    ['Privileged account used outside working hours', 'single', 'review'],
    ['Data exfiltration over DNS', 'single', 'auto'],
    ['Brute force on VPN gateway', 'aggregate', 'default', 'high'],
    ['Disabled account login attempt', 'single'],
    ['Legacy protocol authentication (NTLMv1)', 'ignore', 'default', null, 'ระบบสินไหมรุ่นเก่า รอปลดระวาง ไตรมาส 1/70', true, HOURS(5), 'อรทัย ม.'],
  ],
  mnr: [
    ['Outbound traffic to known C2', 'single', 'auto'],
    ['New local admin account created', 'single'],
    ['USB mass storage on restricted host', 'single'],
    ['Remote desktop from unapproved subnet', 'single', 'review'],
    ['Malicious macro blocked', 'aggregate', 'default', 'low'],
    ['DoS against patient portal', 'aggregate', 'default', 'medium', 'ตั้งหลังเหตุ DoS วันนี้ ลูกค้าต้องการเคสเดียวต่อการโจมตี', true, HOURS(4), 'ธนวัฒน์ ร.'],
  ],
  kkf: [
    ['Web shell upload attempt', 'single'],
    ['Malware detected on endpoint: loader', 'single', 'auto'],
    ['Phishing attachment opened', 'single'],
    ['Office macro spawned PowerShell', 'aggregate', 'default', 'high', '', true, HOURS(10)],
    ['Scheduled vulnerability scan', 'ignore', 'default', null, 'สแกนตามรอบของทีม IT ทุกวันพุธ', true, HOURS(8), 'นิดา ส.'],
  ],
};

export const POLICY_RULES: PolicyRule[] = Object.entries(RULES).flatMap(([customerId, list]) =>
  list.map(([policy, action, email = 'default', severity = null, note = '', active = true, daysAgo, by = 'ธนวัฒน์ ร.'], i) => ({
    id: `pol-${customerId}-${i + 1}`,
    customerId,
    policy,
    action,
    severity: action === 'aggregate' ? (severity ?? 'medium') : null,
    email: action === 'ignore' ? 'default' : email,
    note,
    active,
    by,
    at: NOW - (daysAgo !== undefined ? daysAgo * DAY : (30 + ((i * 17) % 90)) * DAY + i * 37 * MIN),
    entities: action === 'ignore' ? [] : entitiesFor(policy),
    onMissing: 'blank' as PolicyMissing,
    suppressMin: action === 'single' ? (SUPPRESS[policy] ?? null) : null,
    templateId: templateFor(customerId, policy, action),
  })),
);

/* [policy, action, email, severity, entities, suppress, note, active] */
type D = [policy: string, action: PolicyAction, email: PolicyEmail, severity: Severity | null, entities: string[], suppressMin: number | null, note?: string, active?: boolean, onMissing?: PolicyMissing];
const DEFAULTS: D[] = [
  ['Ransomware behaviour: mass file rename', 'single', 'auto', null, ['sourceaddress', 'accountname'], 30, 'ทุก Site ต้องเปิดเคสทันทีและส่งอีเมลโดยไม่รอตรวจ'],
  ['Outbound traffic to known C2', 'single', 'auto', null, ['sourceaddress', 'destinationaddress'], 60],
  ['Multiple failed logins followed by success', 'single', 'default', null, ['accountname', 'sourceaddress'], 30],
  ['Impossible travel sign-in', 'single', 'default', null, ['accountname'], 90, 'ใช้ค่ากลางตามมาตรฐาน SOC'],
  ['Password spray against OWA', 'aggregate', 'default', 'high', ['sourceaddress'], null],
  ['Port scan from internal host', 'aggregate', 'default', 'low', ['sourceaddress'], null],
  ['Defender real-time protection turned off', 'single', 'review', null, ['sourceaddress', 'sourcehostname'], 60, 'บาง Site ไม่ส่งชื่อเครื่องมา จึงแสดงเป็น "—" ได้'],
  ['Kerberoasting service ticket request', 'single', 'review', null, ['accountname'], null, 'ปิดไว้ก่อน รอปรับเกณฑ์ false positive', false, 'triage'],
  ['Scheduled vulnerability scan', 'ignore', 'default', null, [], null, 'สแกนตามรอบของแต่ละ Site'],
];

export const DEFAULT_POLICIES: PolicyRule[] = DEFAULTS.map(([policy, action, email, severity, entities, suppressMin, note = '', active = true, onMissing = 'blank'], i) => ({
  id: `pol-default-${i + 1}`,
  customerId: DEFAULT_SITE,
  policy,
  action,
  severity,
  email,
  note,
  active,
  by: i % 2 ? 'นิดา ส.' : 'ธนวัฒน์ ร.',
  at: NOW - (12 + i * 5) * DAY,
  entities,
  onMissing,
  suppressMin,
  templateId: action !== 'ignore' && NETWORK_NAME.test(policy) ? 'rpt-network' : null,
}));

/* Every Site starts with defaults on. TLT asked to set every name itself; WRI does not want impossible travel. */
export const DEFAULT_USE: PolicyDefaultUse[] = [
  { customerId: 'tlt', on: false, off: [], by: 'นิดา ส.', at: NOW - 9 * DAY },
  { customerId: 'wri', on: true, off: ['pol-default-4'], by: 'อรทัย ม.', at: NOW - 4 * DAY },
];

/* [policy, events in 30 days, cases in 180 days, hours since last seen] */
type S = [string, number, number, number];

const SEEN: Record<string, S[]> = {
  snk: [
    ['Multiple failed logins followed by success', 64, 9, 11],
    ['Suspicious PowerShell encoded command', 22, 6, 9],
    ['SMB lateral movement between workstations', 31, 3, 30],
    ['Service account interactive logon', 18, 5, 52],
    ['Large outbound transfer after hours', 12, 2, 14],
    ['Mailbox forwarding rule to external domain', 7, 2, 0.2],
    ['USB mass storage connected', 1_284, 0, 4],
    ['Phishing campaign reported by staff', 140, 4, 70],
    ['Password spray against OWA', 46, 0, 6],
    ['Kerberoasting service ticket request', 3, 0, 120],
    ['Defender real-time protection turned off', 1, 0, 0.9],
  ],
  ppe: [
    ['Ransomware behaviour: mass file rename', 2, 1, 0.3],
    ['VPN login from unusual country', 15, 4, 16],
    ['Firewall policy changed outside change window', 9, 3, 40],
    ['DDoS SYN flood on edge firewall', 3_410, 6, 0.7],
    ['Suspicious scheduled task created', 11, 2, 3],
    ['Port scan from internal host', 860, 5, 22],
    ['OT protocol write from IT subnet', 12, 0, 2],
    ['Modbus scan on OT network', 5, 0, 31],
  ],
  tlt: [
    ['Phishing URL clicked by user', 26, 7, 20],
    ['Credential stuffing on e-commerce login', 4_920, 5, 1],
    ['POS terminal beaconing to unknown host', 14, 2, 6],
    ['Admin login from new device', 33, 3, 9],
    ['DNS tunnelling to newly registered domain', 4, 1, 10],
    ['Port scan from internal host', 2_310, 0, 19],
    ['Certificate expiring on web gateway', 1, 0, 12],
  ],
  wri: [
    ['Privileged account used outside working hours', 8, 3, 8],
    ['Data exfiltration over DNS', 2, 2, 5],
    ['Brute force on VPN gateway', 1_120, 4, 1],
    ['Disabled account login attempt', 19, 2, 27],
    ['LSASS memory access by unsigned binary', 1, 1, 0.1],
    ['Legacy protocol authentication (NTLMv1)', 6_700, 0, 7],
    ['Large file upload to personal cloud', 2, 0, 4.4],
  ],
  mnr: [
    ['Outbound traffic to known C2', 3, 2, 3],
    ['New local admin account created', 10, 4, 12],
    ['USB mass storage on restricted host', 6, 3, 15],
    ['Remote desktop from unapproved subnet', 17, 2, 33],
    ['Malicious macro blocked', 210, 3, 46],
    ['DoS against patient portal', 380, 2, 5],
    ['Impossible travel sign-in', 9, 0, 0.4],
  ],
  kkf: [
    ['Web shell upload attempt', 5, 2, 4],
    ['Malware detected on endpoint: loader', 7, 3, 1],
    ['Phishing attachment opened', 21, 4, 60],
    ['Office macro spawned PowerShell', 13, 2, 14],
    ['Scheduled vulnerability scan', 1_950, 0, 8.7],
    ['Cloud storage upload over 1 GB', 28, 0, 18],
    ['Disabled account sign-in attempt', 4, 0, 3],
  ],
};

export const POLICY_SEEN: PolicySeen[] = Object.entries(SEEN).flatMap(([customerId, list]) =>
  list.map(([policy, events, cases, hours]) => ({ customerId, policy, events, cases, lastAt: NOW - hours * HOUR })),
);
