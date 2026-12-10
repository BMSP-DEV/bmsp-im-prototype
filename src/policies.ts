/* Auto Incident Policy: what happens when a Policy fires for a customer. Seed rules, the names each customer's SIEM
   has raised, and the few rules every view shares. */

import type { Customer, PolicyAction, PolicyEmail, PolicyRule, PolicySeen, Severity } from './types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();

export const POLICY_ACTION_LABEL: Record<PolicyAction, string> = { single: 'Open incident', aggregate: 'Aggregate', ignore: 'Ignore' };
export const POLICY_ACTION_HINT: Record<PolicyAction, string> = {
  single: 'One incident per event',
  aggregate: 'Events with the same policy and entity within the SLA window become one incident',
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

let serial = 100;
export const nextPolicyId = () => `pol-${++serial}`;

/* ---------- Seed ---------- */

/* A rule only acts on events after it is saved, so a rule set a few hours ago (daysAgo below 1) leaves the earlier
   events of its Policy waiting in the Violations queue, as the seed there shows. */
type R = [policy: string, action: PolicyAction, email?: PolicyEmail, severity?: Severity | null, note?: string, active?: boolean, daysAgo?: number, by?: string];
const HOURS = (h: number) => h / 24;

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
  })),
);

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
