import { FileLock2, FileText } from 'lucide-react';
import { ICON_SM } from './ui';
import { LINE_LABEL, smtpOf } from './sends';
import { useStore } from './store';
import { fill, ReportTable } from './templates';
import type { SendAttempt } from './types';


/* A logged attempt drawn as the mail the customer gets (or would have got): sender, the three recipient lines,
   subject, body from the templates the attempt used, and the exact file attached. Same look as the send sheet. */
export function MailPreview({ attempt, className }: { attempt: SendAttempt; className?: string }) {
  const { incidents, customerOf, templates, smtps } = useStore();
  const inc = incidents.find((i) => i.id === attempt.incidentId);
  const customer = customerOf(attempt.customerId);
  const smtp = smtps.find((s) => s.id === attempt.smtpId) ?? smtpOf(customer, smtps);
  const mail = templates.find((t) => t.id === attempt.emailTemplateId);
  const report = templates.find((t) => t.id === attempt.reportTemplateId);
  const lines = (['to', 'cc', 'bcc'] as const).map((line) => ({ line, emails: attempt.recipients.filter((r) => r.line === line).flatMap((r) => r.emails) }));

  return (
    <article className={`paper mailmsg ${className ?? ''}`} aria-label={`Email ${attempt.id}`}>
      <dl className="mailmsg-head">
        <div>
          <dt>From</dt>
          <dd>
            {smtp.fromName} <span className="muted">{smtp.mode === 'behalf' ? `${smtp.from} on behalf of ${smtp.behalfOf}` : smtp.from}</span>
          </dd>
        </div>
        {lines
          .filter((l) => l.line === 'to' || l.emails.length)
          .map((l) => (
            <div key={l.line}>
              <dt>{LINE_LABEL[l.line]}</dt>
              <dd>
                {l.emails.length ? (
                  <span className="mailmsg-to">
                    {l.emails.map((email) => (
                      <span key={email} className="mailmsg-addr">
                        {email}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-bad">No recipients</span>
                )}
              </dd>
            </div>
          ))}
        <div>
          <dt>Subject</dt>
          <dd>
            <b className="mailmsg-subject">{attempt.subject}</b>
          </dd>
        </div>
      </dl>
      {inc && mail && (
        <div className="mailmsg-body">
          {mail.opening && <p className="mail-text">{fill(mail.opening, inc, customer)}</p>}
          {mail.includeReport && report ? <ReportTable report={report} inc={inc} /> : <p className="text-xs leading-[18px] text-muted-foreground">Details are in the attached PDF.</p>}
          {mail.closing && <p className="mail-text">{fill(mail.closing, inc, customer)}</p>}
        </div>
      )}
      {attempt.file && (
        <div className="mailmsg-attach">
          <span className="mailmsg-file">
            {attempt.encrypted ? <FileLock2 {...ICON_SM} /> : <FileText {...ICON_SM} />}
            <span className="mono">{attempt.file}</span>
            <span className="muted">{attempt.encrypted ? 'Encrypted PDF' : 'PDF'}</span>
          </span>
        </div>
      )}
    </article>
  );
}
