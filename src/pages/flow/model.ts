import { CHANNEL_HEALTH_LABEL, CHANNEL_SOURCE_LABEL, channelBehind, channelHealth, FLOW_CAUSE_LABEL, flowOpen, type ChannelHealth } from '../../flows';
import { VIOLATION_SEVERITY_ORDER } from '../../lib';
import type { Tone } from '../../ui';
import type { Customer, FlowItem, IngestChannel } from '../../types';

/* Broken channels and unfinished alerts are cards, one decision each. */

export const MIN = 60_000;
export const HOUR = 60 * MIN;

export type View = 'todo' | 'channels' | 'done';

export const HEALTH_TONE: Record<ChannelHealth, Tone> = { failing: 'red', late: 'amber', ok: 'green', off: 'gray' };

/* `behind` is time not read yet, once it is more than two rounds (see channelBehind). */
export interface ChannelState {
  health: ChannelHealth;
  behind: number;
}

export function stateOf(ch: IngestChannel, now: number): ChannelState {
  return { health: channelHealth(ch, now).health, behind: channelBehind(ch, now) };
}

export const needsHand = (s: ChannelState) => s.health === 'failing' || s.health === 'late' || s.behind > 0;

/* Worst first: failing, late, running but still catching up, fine, switched off. */
const rank = (s: ChannelState) => ({ failing: 0, late: 1, ok: s.behind ? 2 : 3, off: 4 })[s.health];

/* The store clears an error with a new key only when the error is about the key; the page offers the key fix on the same test. */
export const keyProblem = (ch: IngestChannel) => !!ch.error && /401|token|expired/i.test(ch.error.text);

export type Row = { kind: 'channel'; key: string; ch: IngestChannel; s: ChannelState } | { kind: 'item'; key: string; item: FlowItem };

const sevRank = (x: FlowItem) => VIOLATION_SEVERITY_ORDER.indexOf(x.severity);

export function channelRows(channels: IngestChannel[], customerOf: (id: string) => Customer, now: number): Extract<Row, { kind: 'channel' }>[] {
  return channels
    .map((ch) => ({ kind: 'channel' as const, key: ch.id, ch, s: stateOf(ch, now) }))
    .sort((a, z) => rank(a.s) - rank(z.s) || customerOf(a.ch.customerId).name.localeCompare(customerOf(z.ch.customerId).name, 'th'));
}

export function rowsOf(view: View, channels: IngestChannel[], items: FlowItem[], customerOf: (id: string) => Customer, now: number): Row[] {
  const chs = channelRows(channels, customerOf, now);
  if (view === 'channels') return chs;
  if (view === 'done')
    return items
      .filter((x) => !flowOpen(x))
      .sort((a, z) => (z.outcome?.at ?? 0) - (a.outcome?.at ?? 0))
      .map((item) => ({ kind: 'item', key: item.id, item }));
  /* Open alerts: highest severity first, then the one waiting longest. */
  const open = items
    .filter(flowOpen)
    .sort((a, z) => sevRank(a) - sevRank(z) || a.at - z.at)
    .map((item): Row => ({ kind: 'item', key: item.id, item }));
  return [...chs.filter((r) => needsHand(r.s)), ...open];
}

export function matches(row: Row, query: string, customerOf: (id: string) => Customer) {
  if (!query) return true;
  const words =
    row.kind === 'channel'
      ? [row.ch.name, customerOf(row.ch.customerId).name, CHANNEL_SOURCE_LABEL[row.ch.source], CHANNEL_HEALTH_LABEL[row.s.health], row.ch.error?.text]
      : [row.item.policy, customerOf(row.item.customerId).name, row.item.siemRef, row.item.resourceGroup, FLOW_CAUSE_LABEL[row.item.cause], row.item.detail, row.item.outcome?.caseId];
  return words.some((w) => w?.toLowerCase().includes(query));
}

/* "5 นาทีที่แล้ว", but "8 ชม. ที่แล้ว": an abbreviation keeps its space (as on the Violations page). */
export const agoText = (age: string) => `${age}${age.endsWith('.') ? ' ' : ''}ที่แล้ว`;

export const num = (n: number) => n.toLocaleString('en-US');
