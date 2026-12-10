import type { Customer, Incident } from './types';

/* The customer's own name for a field on the incident page, e.g. "WB" for securonix_no. Values and search never change. */
export const fieldLabel = (customer: Customer | undefined, key: string, fallback: string) => customer?.caseView?.labels?.[key]?.trim() || fallback;

/* Every field an incident carries that a customer may rename or put on the summary card, in the order the incident page shows them.
   securonix_no is the incident's own link to Securonix; the rest are the stored fields (see buildGroups in mock.ts). */
export const CASE_FIELDS: { key: string; label: string; group: string }[] = [
  { key: 'securonix_no', label: 'Securonix No', group: 'Incident' },
  { key: 'rule_name', label: 'Rule', group: 'Detection' },
  { key: 'category', label: 'Type', group: 'Detection' },
  { key: 'risk_score', label: 'Risk score', group: 'Detection' },
  { key: 'event_count', label: 'Event count', group: 'Detection' },
  { key: 'violation_id', label: 'Violation ID', group: 'Detection' },
  { key: 'log_source', label: 'Log source', group: 'Detection' },
  { key: 'src_ip', label: 'Source IP', group: 'Network' },
  { key: 'dst_ip', label: 'Destination IP', group: 'Network' },
  { key: 'dst_port', label: 'Destination port', group: 'Network' },
  { key: 'protocol', label: 'Protocol', group: 'Network' },
  { key: 'geo', label: 'IP location', group: 'Network' },
  { key: 'hostname', label: 'Hostname', group: 'Host and user' },
  { key: 'os', label: 'Operating system', group: 'Host and user' },
  { key: 'username', label: 'Username', group: 'Host and user' },
  { key: 'user_dept', label: 'User department', group: 'Host and user' },
  { key: 'file_name', label: 'File name', group: 'File' },
  { key: 'sha256', label: 'SHA-256', group: 'File' },
];

export const defaultLabel = (key: string) => CASE_FIELDS.find((f) => f.key === key)?.label ?? key;

/* Short values that read well as a big figure. Event count is already on the card, and the long ones would not fit. */
export const STAT_FIELDS = ['securonix_no', 'violation_id', 'dst_port', 'protocol', 'geo', 'category', 'user_dept', 'os'];

/* What the second figure on the summary card shows: a field key, or null for nothing. */
export const statOf = (customer: Customer | undefined) => (customer?.caseView?.stat === undefined ? 'risk_score' : customer.caseView.stat);

/* Risk score is kept off the page when the customer chose to hide it or put something else in its place. */
export const riskHidden = (customer: Customer | undefined) => statOf(customer) !== 'risk_score';

/* A field's value by key, including the Securonix No that lives on the incident itself. */
export function caseValue(inc: Incident, key: string): string | null {
  if (key === 'securonix_no') return inc.securonixNo;
  return inc.groups.flatMap((g) => g.items).find((f) => f.key === key)?.value ?? null;
}

/* The name a column head uses when the rows may belong to several customers: the customers' shared name, else the default. */
export function sharedLabel(customers: Customer[], key: string) {
  const fallback = defaultLabel(key);
  const names = new Set(customers.map((c) => fieldLabel(c, key, fallback)));
  return names.size === 1 ? [...names][0] : fallback;
}
