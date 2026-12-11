/* Sending cases to customers: the sender configs, the log of every attempt, and the rules that decide
   whether an attempt goes out. Pages read from here; the store holds the live copies. */
import { fmtDateTime } from './lib';
import { CUSTOMERS, INCIDENTS, TEMPLATE_RULES, TEMPLATES } from './mock';
import { DEFAULT_POLICIES, DEFAULT_USE, POLICY_RULES } from './policies';
import { fill, reportTemplateFor, resolveTemplate } from './templates';
import type { Customer, Incident, RecipientLine, SendAttempt, SendCause, SendRecipient, SendState, SmtpConfig } from './types';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const NOW = Date.now();

/* ---------- Sender configs ---------- */

const BLANK = { host: '', port: 0, security: 'starttls' as const, username: '', tenantId: '', clientId: '', behalfOf: '' };

export const SMTP_CONFIGS: SmtpConfig[] = [
  {
    ...BLANK,
    id: 'smtp-default',
    name: 'Default',
    kind: 'smtp',
    host: 'mail.im2.example',
    port: 587,
    security: 'starttls',
    username: 'soc-relay',
    from: 'soc@im2.example',
    fromName: 'ทีม SOC',
    mode: 'direct',
    isDefault: true,
    secretSetAt: NOW - 210 * DAY,
    secretSetBy: 'อรทัย ม.',
    secretExpiresAt: null,
    lastTest: { at: NOW - 3 * DAY, ok: true, text: 'Connected to mail.im2.example:587 and authenticated' },
    updatedAt: NOW - 40 * DAY,
    updatedBy: 'อรทัย ม.',
  },
  {
    ...BLANK,
    id: 'smtp-o365',
    name: 'SOC Microsoft 365',
    kind: 'o365',
    tenantId: '5f1c2e7a-9b40-4d8e-a3c1-6e2f0b9d7a41',
    clientId: 'b8e4d0c2-17f3-4a65-9c2e-0d4f8a1b6e93',
    from: 'soc-notify@im2.example',
    fromName: 'ทีม SOC',
    mode: 'direct',
    isDefault: false,
    secretSetAt: NOW - 320 * DAY,
    secretSetBy: 'ธนพล ร.',
    secretExpiresAt: NOW + 26 * DAY,
    lastTest: { at: NOW - 9 * DAY, ok: true, text: 'Got a token and opened mailbox soc-notify@im2.example' },
    updatedAt: NOW - 320 * DAY,
    updatedBy: 'ธนพล ร.',
  },
  {
    ...BLANK,
    id: 'smtp-wri',
    name: 'วารี ประกันภัย ส่งในนามลูกค้า',
    kind: 'o365',
    tenantId: '0a7d3b91-2c64-4f1e-8b5d-c93e6f20a714',
    clientId: '4e9b2f60-d18a-4c37-a5e2-7f0c1d8b3a96',
    from: 'soc-notify@waree.example',
    fromName: 'ศูนย์เฝ้าระวังภัยไซเบอร์',
    mode: 'behalf',
    behalfOf: 'security-alert@waree.example',
    isDefault: false,
    secretSetAt: NOW - 365 * DAY,
    secretSetBy: 'อรทัย ม.',
    /* Ran out this morning: the two most recent WRI mails failed on it. */
    secretExpiresAt: NOW - 70 * MIN,
    lastTest: { at: NOW - 30 * DAY, ok: true, text: 'Got a token and opened mailbox soc-notify@waree.example' },
    updatedAt: NOW - 365 * DAY,
    updatedBy: 'อรทัย ม.',
  },
  {
    ...BLANK,
    id: 'smtp-ppe',
    name: 'ภูผา พลังงาน relay',
    kind: 'smtp',
    host: 'relay.phupha.example',
    port: 465,
    security: 'ssl',
    username: 'im2-soc',
    from: 'soc-alert@phupha.example',
    fromName: 'SOC แจ้งเหตุ',
    mode: 'direct',
    isDefault: false,
    secretSetAt: NOW - 480 * MIN,
    secretSetBy: 'กร ว.',
    secretExpiresAt: null,
    lastTest: { at: NOW - 482 * MIN, ok: true, text: 'Connected to relay.phupha.example:465 and authenticated' },
    updatedAt: NOW - 480 * MIN,
    updatedBy: 'กร ว.',
  },
];

export const defaultSmtp = (smtps: SmtpConfig[]) => smtps.find((s) => s.isDefault) ?? smtps[0];
export const smtpOf = (customer: Customer, smtps: SmtpConfig[]) => smtps.find((s) => s.id === customer.smtpId) ?? defaultSmtp(smtps);

/* Why mail through this sender would fail right now, or null when it would go. */
export function smtpProblem(cfg: SmtpConfig, now = Date.now()): string | null {
  if (cfg.secretExpiresAt !== null && cfg.secretExpiresAt < now) return `Client secret expired ${fmtDateTime(cfg.secretExpiresAt)}`;
  return null;
}

export const SMTP_KIND_LABEL = { smtp: 'SMTP', o365: 'Microsoft 365' } as const;

/* ---------- The log ---------- */

/* The three lines of a mail, in the order a mail client shows them. */
export const LINES: RecipientLine[] = ['to', 'cc', 'bcc'];
export const LINE_LABEL: Record<RecipientLine, string> = { to: 'To', cc: 'CC', bcc: 'BCC' };

export const SEND_STATE_LABEL: Record<SendState, string> = {
  held: 'Awaiting review',
  sent: 'Sent',
  failed: 'Failed to send',
  unknown: 'Result unknown',
  rejected: 'Not sent',
};

export const SEND_CAUSE_LABEL: Record<SendCause, string> = {
  'smtp-auth': 'Mail sender failed to authenticate',
  'pdf-failed': 'PDF generation failed',
  'no-recipient': 'No recipient on the To line',
  timeout: 'Mail server did not respond',
};

/* What to do about each cause, said once so every page says it the same way. */
export const SEND_CAUSE_FIX: Record<SendCause, string> = {
  'smtp-auth': 'Fix it on the Mail senders page, then resend.',
  'pdf-failed': 'Regenerate the PDF, then resend.',
  'no-recipient': 'Add recipients on the Customers page, then resend.',
  timeout: 'Ask the customer whether it arrived. Resend only if it did not, so they do not get it twice.',
};

/* Still asks someone to act: held, failed or unknown, and no later attempt for the case has taken over. */
export const needsAction = (s: SendAttempt) => (s.state === 'held' || s.state === 'failed' || s.state === 'unknown') && !s.supersededBy;

/* The groups a case goes to by default: everyone set to receive every case, plus the case's own group. */
export function recipientsFor(customer: Customer, departmentIds: string[]): SendRecipient[] {
  return customer.departments
    .filter((d) => departmentIds.includes(d.id))
    .map((d) => ({ departmentId: d.id, name: d.name, line: d.line, emails: d.contacts.map((c) => c.email) }));
}

export const defaultDepartmentIds = (customer: Customer, inc: Incident) => customer.departments.filter((d) => d.autoSend || d.id === inc.departmentId).map((d) => d.id);

/* Whether an attempt goes out, judged the way the real send would: recipients first, then the PDF, then the sender. */
export function judge(inc: Incident, recipients: SendRecipient[], smtp: SmtpConfig, now = Date.now()): { state: SendState; cause?: SendCause; detail?: string } {
  if (!recipients.some((r) => r.line === 'to' && r.emails.length)) {
    return { state: 'failed', cause: 'no-recipient', detail: 'No recipient email on the To line, so nothing was sent.' };
  }
  if (inc.pdf === 'failed') return { state: 'failed', cause: 'pdf-failed', detail: 'The flow could not generate the PDF, so the email was not sent without its attachment.' };
  const problem = smtpProblem(smtp, now);
  if (problem) {
    return {
      state: 'failed',
      cause: 'smtp-auth',
      detail: smtp.kind === 'o365' ? `AADSTS7000222: The provided client secret keys for app '${smtp.name}' are expired.` : `535 5.7.8 Authentication credentials invalid (${problem})`,
    };
  }
  return { state: 'sent' };
}

let serial = 1260;
export const nextSendId = () => `ML-26-${String(++serial).padStart(5, '0')}`;

/* Builds an attempt from what the case would get today: the email template by rule, the report template from the
   incident's Auto Incident Policy, default recipients, the customer's sender. */
export function draftAttempt(inc: Incident, customer: Customer, smtps: SmtpConfig[], at: number, extra: Partial<SendAttempt> = {}): SendAttempt {
  const mail = resolveTemplate('email', customer, null, TEMPLATES, TEMPLATE_RULES, CUSTOMERS).template;
  const report = reportTemplateFor(inc, TEMPLATES, POLICY_RULES, DEFAULT_POLICIES, DEFAULT_USE).template;
  return {
    id: nextSendId(),
    incidentId: inc.id,
    customerId: customer.id,
    at,
    channel: 'auto',
    by: 'System',
    state: 'held',
    subject: fill(mail.subject, inc, customer),
    recipients: recipientsFor(customer, defaultDepartmentIds(customer, inc)),
    emailTemplateId: mail.id,
    reportTemplateId: report.id,
    smtpId: smtpOf(customer, smtps).id,
    file: `${inc.id}.pdf`,
    encrypted: customer.encryption.enabled,
    ...extra,
  };
}

/* ---------- Seed log: every send the cases already show, plus the attempts that went wrong ---------- */

function seedSends(): SendAttempt[] {
  const byId = (id: string) => INCIDENTS.find((i) => i.id === id) as Incident;
  const customerOf = (inc: Incident) => CUSTOMERS.find((c) => c.id === inc.customerId) as Customer;
  const list: SendAttempt[] = [];

  /* Mail the cases already record as sent. A customer that checks first had an analyst let it go. */
  for (const inc of INCIDENTS) {
    const customer = customerOf(inc);
    for (const d of inc.deliveries) {
      const auto = d.by === 'System' || customer.reviewBeforeSend;
      list.push(
        draftAttempt(inc, customer, SMTP_CONFIGS, d.at, {
          state: 'sent',
          channel: inc.reopened ? 'manual' : 'auto',
          by: inc.reopened ? d.by : 'System',
          review: auto && d.by !== 'System' && !inc.reopened ? { by: d.by, at: d.at, note: '' } : undefined,
        }),
      );
    }
  }

  const at = (inc: Incident, minutesAfter: number) => inc.detectedAt + minutesAfter * MIN;
  const add = (id: string, minutesAfter: number, extra: Partial<SendAttempt>) => {
    const inc = byId(id);
    const attempt = draftAttempt(inc, customerOf(inc), SMTP_CONFIGS, at(inc, minutesAfter), extra);
    list.push(attempt);
    return attempt;
  };

  /* Waiting for an analyst: PPE and TLT check every mail before it goes. */
  add('INC-26-04812', 1, { state: 'held' });
  add('INC-26-04797', 1, { state: 'held' });
  add('INC-26-04776', 2, { state: 'held' });

  /* Held, looked at, and kept back; the case still has to be sent by hand. */
  add('INC-26-04761', 1, { state: 'rejected', review: { by: 'ธนพล ร.', at: at(byId('INC-26-04761'), 6), note: 'ยังไม่มี dst_port จะเติมแล้วส่งเอง' } });

  /* WRI's Microsoft 365 secret ran out, so both mails since then failed on the same cause. */
  for (const id of ['INC-26-04764', 'INC-26-04803']) {
    add(id, 1, { state: 'failed', cause: 'smtp-auth', detail: "AADSTS7000222: The provided client secret keys for app 'วารี ประกันภัย ส่งในนามลูกค้า' are expired." });
  }

  /* KKF: one case had no PDF to attach, another the mail server never answered. */
  add('INC-26-04794', 1, { state: 'failed', cause: 'pdf-failed', detail: 'The flow could not generate the PDF, so the email was not sent without its attachment.' });
  add('INC-26-04773', 1, { state: 'unknown', cause: 'timeout', detail: 'mail.im2.example did not respond within 60 seconds of sending the message. Unknown whether it reached the recipients.' });

  /* Fixed and sent again: PPE's relay password was changed, the first try failed, the second went. */
  const firewall = byId('INC-26-04779');
  const retried = list.find((s) => s.incidentId === firewall.id && s.state === 'sent');
  if (retried) {
    const failed = draftAttempt(firewall, customerOf(firewall), SMTP_CONFIGS, retried.at - 9 * MIN, {
      state: 'failed',
      cause: 'smtp-auth',
      detail: '535 5.7.8 Authentication credentials invalid',
      supersededBy: retried.id,
    });
    retried.retryOf = failed.id;
    list.push(failed);
  }

  /* Ids run in time order, newest highest, like a real log. */
  list.sort((a, b) => a.at - b.at);
  list.forEach((s, i) => {
    const id = `ML-26-${String(1100 + i).padStart(5, '0')}`;
    for (const other of list) {
      if (other.retryOf === s.id) other.retryOf = id;
      if (other.supersededBy === s.id) other.supersededBy = id;
    }
    s.id = id;
  });
  serial = 1100 + list.length;
  return list.reverse();
}

export const SENDS: SendAttempt[] = seedSends();
