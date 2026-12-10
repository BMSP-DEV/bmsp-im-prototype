import type { ReactNode } from 'react';
import { fmtDate, fmtDateTime, fmtMinutes, fmtTime } from '../../lib';
import { REPORT_FORMAT_LABEL, sectionLabel, type ReportAlerts, type ReportCover, type ReportSectionData } from '../../reports';
import type { ReportSectionId } from '../../types';
import { cn } from '@/components/lib/utils';
import { DailyEps, HourlyEps, SeverityRows, WafTrend } from './Charts';
import { fmtEps, fmtGb, hourLabel, num, pct, SEV_WORD, SHEET_NAME, STATUS_WORD, wordsOf, type Edition, type OutlineRow, type Words } from './model';

/* The customer's document. It is a stack of A4 pages in one ink: no app colour, no status fills, and nothing drawn
   that the data does not have. A section that was skipped or could not be built keeps its page and says so on ruled
   paper, because a missing section that leaves no trace is how the old reports hid holes. An Excel edition is shown
   as the workbook it is: sheet tabs, column letters and cells. */

const INK = 'text-[color:var(--text)]';
const SOFT = 'text-[color:var(--text-2)]';
const FAINT = 'text-[color:var(--text-3)]';
const RULE = 'border-[color:var(--line)]';
const RULE_2 = 'border-[color:var(--line-2)]';

export interface DocHandlers {
  /* The written sections are edited in the page itself. */
  editor: (id: 'advice' | 'intel') => ReactNode;
}

export function DocumentView({
  e,
  pages,
  sheetW,
  handlers,
  active,
  onSheet,
}: {
  e: Edition;
  pages: OutlineRow[];
  sheetW: number;
  handlers: DocHandlers;
  /* The open sheet of an Excel edition, which shows one sheet at a time as Excel does. */
  active: ReportSectionId | null;
  onSheet: (id: ReportSectionId) => void;
}) {
  const words = wordsOf(e.plan.language);
  const data = e.content?.data ?? {};
  const cover = data.cover;

  if (e.plan.format === 'xlsx') {
    const row = pages.find((p) => p.id === active) ?? pages[0];
    return (
      <div className="flex flex-col items-center px-5 py-5" aria-label="Customer's Excel file">
        {row && (
          <section id={`doc-${row.id}`} className="paper flex scroll-mt-4 flex-col overflow-hidden rounded-[2px] p-0" style={{ width: sheetW }} aria-label={row.label}>
            <Workbook row={row} pages={pages} e={e} words={words} handlers={handlers} onSheet={onSheet} />
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 px-5 py-5" aria-label="Customer's document">
      {pages.map((row, i) => (
        <section
          key={row.id}
          id={`doc-${row.id}`}
          className="paper flex scroll-mt-4 flex-col rounded-[2px] p-0"
          style={{ width: sheetW, minHeight: Math.round(sheetW * 1.4142) }}
          aria-label={row.label}
        >
          <>
              {i > 0 && (
                <header className={cn('flex items-baseline justify-between gap-4 border-b px-12 pt-8 pb-2 text-[10.5px] leading-4', RULE, FAINT)}>
                  <span className="truncate">
                    {cover?.title} · {cover?.customerName}
                    {cover?.onDemand && ` · ${cover.periodText}`}
                  </span>
                  <span className="font-mono">{cover?.reportNo}</span>
                </header>
              )}
              <div className="flex min-h-0 flex-1 flex-col px-12 pt-7 pb-6">
                {row.id === 'cover' ? (
                  <Cover e={e} pages={pages} words={words} sheetW={sheetW} />
                ) : (
                  <>
                    <h2 className={cn('mb-3 text-[17px] leading-7 font-semibold', INK)}>
                      <span className={cn('mr-2 font-mono text-[13px] font-normal', FAINT)}>{i}.</span>
                      {row.label}
                    </h2>
                    <Body row={row} e={e} words={words} sheetW={sheetW - 96} handlers={handlers} />
                  </>
                )}
              </div>
              <footer className={cn('mt-auto flex items-baseline justify-between gap-4 border-t px-12 pt-2 pb-7 text-[10.5px] leading-4', RULE, FAINT)}>
                <span>{cover?.classification}</span>
                <span className="font-mono">
                  {words.page} {i + 1} {words.of} {pages.length}
                </span>
              </footer>
          </>
        </section>
      ))}
    </div>
  );
}

/* ---------- Cover ---------- */

function Cover({ e, pages, words, sheetW }: { e: Edition; pages: OutlineRow[]; words: Words; sheetW: number }) {
  const c = e.content?.data.cover;
  if (!c) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className={cn('font-mono text-[11px] leading-4 tracking-[0.08em]', FAINT)}>{c.classification}</p>
      <h1 className={cn('mt-10 text-[30px] leading-10 font-light', INK)}>{c.title}</h1>
      <p className={cn('mt-1 text-[19px] leading-7', INK)}>{c.customerName}</p>
      <p className={cn('mt-6 text-[13px] leading-5', SOFT)}>
        {words.period} <span className="font-medium">{c.periodText}</span>
      </p>
      <p className={cn('font-mono text-[11.5px] leading-5', FAINT)}>{c.rangeText}</p>
      {c.onDemand && (
        <p className={cn('text-[11px] leading-4', FAINT)}>
          {words.onDemand} · {words.rangeBasis}
        </p>
      )}

      <dl className={cn('mt-8 grid grid-cols-2 gap-x-8 gap-y-3 border-t pt-5 text-[12px] leading-[18px]', RULE)}>
        <Pair label={words.reportNo} value={c.reportNo} mono />
        <Pair label={words.builtAt} value={fmtDateTime(c.builtAt)} mono />
        <Pair label={words.customer} value={`${c.customerName} · ${c.customerCode}`} />
        <Pair label={words.preparedBy} value={c.preparedBy} />
        {c.records && <Pair label={words.records} value={recordsText(c.records, c.language)} />}
      </dl>

      <h2 className={cn('mt-9 mb-2 text-[13px] leading-5 font-semibold', INK)}>{words.contents}</h2>
      <ol className="flex flex-col">
        {pages.slice(1).map((row, i) => (
          <li key={row.id} className={cn('flex items-baseline gap-2 border-b py-1.5 text-[12.5px] leading-[19px]', RULE)}>
            <span className={cn('w-5 flex-none font-mono text-[11px]', FAINT)}>{i + 1}.</span>
            <span className={cn('min-w-0 flex-1', row.use === 'in' ? INK : SOFT)}>{row.label}</span>
            {row.use !== 'in' && <span className={cn('flex-none text-[11px]', FAINT)}>{row.use === 'blocked' ? words.cannotBuild : row.use === 'skipped' ? words.notInIssue : words.toWrite}</span>}
            <span className={cn('w-6 flex-none text-right font-mono text-[11px]', FAINT)}>{i + 2}</span>
          </li>
        ))}
      </ol>
      {e.plan.format !== 'pdf' && <p className={cn('mt-5 text-[11px] leading-4', FAINT)}>{REPORT_FORMAT_LABEL[e.plan.format]}</p>}
      <div className="mt-auto" />
      <p className={cn('text-[11px] leading-4', FAINT)} style={{ maxWidth: sheetW * 0.7 }}>
        {e.plan.language === 'en'
          ? 'Every figure in this report is taken from the monitoring platform. Where a source had no data, the gap is stated instead of estimated.'
          : 'ตัวเลขทุกตัวในรายงานนี้มาจากระบบเฝ้าระวังโดยตรง ช่วงที่ไม่มีข้อมูลระบุไว้ตามจริง ไม่มีการประมาณแทน'}
      </p>
    </div>
  );
}

const recordsText = (r: NonNullable<ReportCover['records']>, lang: 'th' | 'en') =>
  lang === 'en' ? `${num(r.incidents)} ${r.incidents === 1 ? 'incident' : 'incidents'} · ${num(r.alerts)} ${r.alerts === 1 ? 'alert' : 'alerts'}` : `${num(r.incidents)} เคส · ${num(r.alerts)} alert`;

function Pair({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className={cn('text-[10.5px] leading-4', FAINT)}>{label}</dt>
      <dd className={cn('truncate', mono && 'font-mono', SOFT)}>{value}</dd>
    </div>
  );
}

/* ---------- Page body ---------- */

function Body({ row, e, words, sheetW, handlers }: { row: OutlineRow; e: Edition; words: Words; sheetW: number; handlers: DocHandlers }) {
  if (row.use === 'blocked' || row.use === 'skipped') return <Missing row={row} e={e} words={words} />;
  if (row.use === 'empty') return <ToWrite words={words}>{handlers.editor('advice')}</ToWrite>;
  const data = e.content?.data;
  if (!data) return null;
  switch (row.id) {
    case 'sources':
      return <Sources d={data.sources!} words={words} lang={e.plan.language} />;
    case 'volume':
      return <Volume d={data.volume!} words={words} sheetW={sheetW} />;
    case 'alerts':
      return <AlertTable d={data.alerts!} words={words} note={words.identity} />;
    case 'logins':
      return <AlertTable d={data.logins!} words={words} note={words.identity} />;
    case 'cases':
      /* A short picked range prints every incident, so each one can be checked against the data pull. */
      return <Cases d={data.cases!} monthly={e.plan.cadence === 'monthly' && (!e.issue.onDemand || data.cases!.rows.length > 60)} words={words} lang={e.plan.language} sheetW={sheetW} />;
    case 'open-cases':
      return <CaseRows rows={data['open-cases']!.rows} words={words} lang={e.plan.language} />;
    case 'sla':
      return <Sla d={data.sla!} words={words} />;
    case 'top':
      return <Top d={data.top!} words={words} />;
    case 'waf':
      return <Waf d={data.waf!} words={words} sheetW={sheetW} />;
    case 'intel':
      return <Intel items={data.intel!.items} words={words} editor={handlers.editor('intel')} />;
    case 'advice':
      return <Advice items={data.advice!.items} words={words} editor={handlers.editor('advice')} />;
    case 'raw':
      return <Raw d={data.raw!} words={words} lang={e.plan.language} />;
    default:
      return null;
  }
}

/* Ruled paper where the section would have been, with the reason in the document's own words. */
function Missing({ row, e, words }: { row: OutlineRow; e: Edition; words: Words }) {
  const skipped = row.use === 'skipped';
  const why = row.note?.text ?? '';
  return (
    <div className={cn('mt-2 border px-5 py-4', RULE_2)}>
      <p className={cn('text-[13px] leading-5 font-medium', INK)}>{skipped ? words.notInIssue : words.cannotBuild}</p>
      {why && <p className={cn('mt-1 text-[12px] leading-[19px]', SOFT)}>{why}</p>}
      {skipped && e.issue.editedBy && (
        <p className={cn('mt-1 text-[11.5px] leading-4', FAINT)}>
          {e.plan.language === 'en' ? 'Left out by' : 'ข้ามโดย'} {e.issue.editedBy}
          {e.issue.editedAt ? ` · ${fmtDateTime(e.issue.editedAt)}` : ''}
        </p>
      )}
      {!skipped && <p className={cn('mt-1 text-[11.5px] leading-4', FAINT)}>{words.whereFixed}</p>}
      <div
        className="mt-4 h-24"
        aria-hidden="true"
        style={{ background: 'repeating-linear-gradient(to bottom, transparent 0 19px, var(--line) 19px 20px)' }}
      />
    </div>
  );
}

function ToWrite({ words, children }: { words: Words; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-[12px] leading-[19px]', SOFT)}>{words.toWrite}</p>
      {children}
    </div>
  );
}

/* ---------- Table ---------- */

interface Col {
  text: string;
  num?: boolean;
  w?: string;
}

function Tbl({ cols, rows, foot, caption }: { cols: Col[]; rows: ReactNode[][]; foot?: ReactNode[]; caption?: string }) {
  const cell = (c: Col, head: boolean, last: boolean) =>
    cn(
      'px-2 py-[6px] align-top text-[11.5px] leading-[17px] first:pl-0 last:pr-0',
      c.num && 'text-right font-mono tabular-nums',
      head ? cn('border-b text-[10.5px] leading-4 font-medium', RULE_2, FAINT) : cn('border-b', RULE),
      last && 'border-b-0',
    );
  return (
    <table className="w-full border-collapse">
      {caption && <caption className={cn('mb-1.5 text-left text-[11px] leading-4', FAINT)}>{caption}</caption>}
      <thead>
        <tr>
          {cols.map((c) => (
            <th key={c.text} scope="col" style={c.w ? { width: c.w } : undefined} className={cell(c, true, false)}>
              {c.text}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((v, j) => (
              <td key={j} className={cell(cols[j] ?? { text: '' }, false, !foot && i === rows.length - 1)}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr>
            {foot.map((v, j) => (
              <td key={j} className={cn('border-t-2 px-2 py-[6px] text-[11.5px] leading-[17px] font-semibold first:pl-0 last:pr-0', RULE_2, cols[j]?.num && 'text-right font-mono tabular-nums')}>
                {v}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

function Facts({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className={cn('mb-4 grid gap-x-6 gap-y-3 border-y py-3', RULE)} style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 5)}, minmax(0, 1fr))` }}>
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className={cn('text-[10.5px] leading-4', FAINT)}>{f.label}</dt>
          {/* A month of events runs to twelve digits, so a long number steps down rather than running into its neighbour. */}
          <dd className={cn('font-mono leading-7 font-light', f.value.length > 9 ? 'text-[15px]' : 'text-[19px]', INK)}>{f.value}</dd>
          {f.note && <dd className={cn('truncate text-[10.5px] leading-4', FAINT)}>{f.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/* ---------- Sections ---------- */

const SOURCE_WORD: Record<'ok' | 'gaps' | 'silent' | 'never', { th: string; en: string }> = {
  ok: { th: 'ส่งปกติ', en: 'Sending normally' },
  gaps: { th: 'ขาดบางช่วง', en: 'Gaps in the period' },
  silent: { th: 'หยุดส่ง', en: 'Stopped sending' },
  never: { th: 'ยังไม่เคยได้รับ', en: 'Never received' },
};

function Sources({ d, words, lang }: { d: ReportSectionData['sources']; words: Words; lang: 'th' | 'en' }) {
  const unit = d.unit === 'hour' ? words.hours : words.days;
  const off = d.rows.filter((r) => r.status === 'silent' || r.status === 'never').length;
  return (
    <>
      <Facts
        items={[
          { label: words.sending, value: `${d.sending}/${d.watched}` },
          { label: SOURCE_WORD.silent[lang], value: String(d.rows.filter((r) => r.status === 'silent').length) },
          { label: SOURCE_WORD.never[lang], value: String(d.rows.filter((r) => r.status === 'never').length) },
          { label: SOURCE_WORD.gaps[lang], value: String(d.rows.filter((r) => r.status === 'gaps').length) },
        ]}
      />
      <Tbl
        cols={[
          { text: words.host, w: '24%' },
          { text: words.ip, w: '15%' },
          { text: words.group },
          { text: words.product, w: '14%' },
          { text: words.status, w: '22%' },
          { text: `${words.withLogs} (${unit})`, num: true, w: '11%' },
        ]}
        rows={d.rows.map((r) => [
          <span className="font-mono">{r.host}</span>,
          <span className="font-mono">{r.ip ?? '—'}</span>,
          <span className="font-mono">{r.resourceGroup}</span>,
          r.product,
          <span className={r.status === 'ok' ? undefined : 'font-medium'}>{lang === 'en' ? SOURCE_WORD[r.status].en : r.text || SOURCE_WORD[r.status].th}</span>,
          r.of ? `${r.got}/${r.of}` : '—',
        ])}
      />
      {off > 0 && (
        <p className={cn('mt-2 text-[11px] leading-4', FAINT)}>
          {lang === 'en' ? `${off} of the watched sources sent nothing for part of the period; the gap is stated, not estimated.` : `มี ${off} เครื่องที่ไม่ได้ส่ง log บางช่วงหรือทั้งรอบ ช่วงที่ขาดระบุไว้ตามจริง ไม่ได้ประมาณแทน`}
        </p>
      )}
    </>
  );
}

function Volume({ d, words, sheetW }: { d: ReportSectionData['volume']; words: Words; sheetW: number }) {
  if (d.cadence === 'daily')
    return (
      <>
        <Facts
          items={[
            { label: words.avgEps, value: fmtEps(d.avgEps) },
            { label: words.peakEps, value: fmtEps(d.peakEps), note: hourLabel(d.peakAt) },
            { label: words.events, value: num(d.events) },
            { label: words.size, value: fmtGb(d.gb) },
            { label: words.emptyHours, value: String(d.emptyHours), note: d.emptyHours ? words.noData : '' },
          ]}
        />
        <HourlyEps w={sheetW} hours={d.hours} words={words} />
        <p className={cn('mt-2 text-[11px] leading-4', FAINT)}>
          {d.emptyHours > 0
            ? d.hours
                .filter((h) => h.eps === null)
                .map((h) => hourLabel(h.at))
                .join(' · ') + ` — ${words.noData}`
            : ''}
        </p>
      </>
    );
  return (
    <>
      <Facts
        items={[
          { label: words.avgEps, value: fmtEps(d.avgEps) },
          { label: words.minEps, value: fmtEps(d.minEps) },
          { label: words.maxEps, value: fmtEps(d.maxEps) },
          { label: words.events, value: num(d.events) },
          { label: words.size, value: fmtGb(d.gb) },
        ]}
      />
      <DailyEps w={sheetW} days={d.days} words={words} />
      {d.emptyDays > 0 && (
        <p className={cn('mt-2 text-[11px] leading-4', FAINT)}>
          {words.noData}: {d.emptyDays} {words.days}
        </p>
      )}
    </>
  );
}

function AlertTable({ d, words, note }: { d: ReportAlerts; words: Words; note: string }) {
  const cols: Col[] = [
    { text: words.policy, w: '34%' },
    { text: words.fromSiem, num: true },
    { text: words.toCases, num: true },
    { text: words.ignored, num: true },
    { text: words.acked, num: true },
    { text: words.pending, num: true },
  ];
  return (
    <>
      <Tbl
        cols={cols}
        rows={d.rows.map((r) => [<span className="font-mono text-[11px]">{r.policy}</span>, num(r.fromSiem), num(r.toCases), num(r.ignored), num(r.acked), num(r.pending)])}
        foot={[words.total, num(d.total.fromSiem), num(d.total.toCases), num(d.total.ignored), num(d.total.acked), num(d.total.pending)]}
      />
      <p className={cn('mt-2 font-mono text-[10.5px] leading-4', FAINT)}>{note}</p>
    </>
  );
}

function CaseRows({ rows, words, lang }: { rows: ReportSectionData['cases']['rows']; words: Words; lang: 'th' | 'en' }) {
  if (!rows.length) return <p className={cn('text-[12px] leading-5', SOFT)}>{lang === 'en' ? 'No cases in this period.' : 'ไม่มีเคสในรอบนี้'}</p>;
  return (
    <Tbl
      cols={[{ text: words.caseNo, w: '16%' }, { text: words.detectedAt, w: '16%' }, { text: words.policy }, { text: words.severity, w: '10%' }, { text: words.caseStatus, w: '14%' }, { text: words.owner, w: '16%' }]}
      rows={rows.map((r) => [
        <span className="font-mono">{r.id}</span>,
        <span className="font-mono">{`${fmtDate(r.detectedAt)} ${fmtTime(r.detectedAt)}`}</span>,
        <span className="font-mono text-[11px]">{r.title}</span>,
        SEV_WORD[lang][r.severity],
        STATUS_WORD[lang][r.status],
        r.assignee ?? '—',
      ])}
    />
  );
}

function Cases({ d, monthly, words, lang, sheetW }: { d: ReportSectionData['cases']; monthly: boolean; words: Words; lang: 'th' | 'en'; sheetW: number }) {
  const sev = (['critical', 'high', 'medium', 'low'] as const).map((s) => ({ label: SEV_WORD[lang][s], count: d.bySeverity[s] }));
  return (
    <>
      <Facts items={[{ label: words.cases, value: num(d.rows.length) }]} />
      <h3 className={cn('mb-2 text-[12px] leading-5 font-semibold', INK)}>{words.bySeverity}</h3>
      <SeverityRows w={sheetW} rows={sev} />
      <h3 className={cn('mt-6 mb-2 text-[12px] leading-5 font-semibold', INK)}>{monthly ? words.byPolicy : words.cases}</h3>
      {monthly ? (
        <Tbl
          cols={[{ text: words.policy, w: '64%' }, { text: words.severity, w: '18%' }, { text: words.cases, num: true }]}
          rows={d.byPolicy.map((r) => [<span className="font-mono text-[11px]">{r.policy}</span>, SEV_WORD[lang][r.severity], num(r.cases)])}
        />
      ) : (
        <>
          <CaseRows rows={d.rows} words={words} lang={lang} />
          {d.rows.some((r) => !r.inList) && <p className={cn('mt-2 text-[11px] leading-4', FAINT)}>{words.fromAlerts}</p>}
        </>
      )}
    </>
  );
}

function Sla({ d, words }: { d: ReportSectionData['sla']; words: Words }) {
  if (d.basis === 'kpi')
    return (
      <Facts
        items={[
          { label: words.closed, value: num(d.closed) },
          { label: words.mttd, value: fmtMinutes(d.mttd), note: `${words.within} ${d.mttdWithin}%` },
          { label: words.mttr, value: fmtMinutes(d.mttr), note: `${words.within} ${d.mttrWithin}%` },
        ]}
      />
    );
  return (
    <Tbl
      cols={[{ text: '', w: '28%' }, { text: words.met, num: true }, { text: words.missed, num: true }, { text: words.open, num: true }, { text: words.within, num: true }]}
      rows={[
        [words.mttd, num(d.mttd.met), num(d.mttd.missed), num(d.mttd.open), pct(d.mttd.pct)],
        [words.mttr, num(d.mttr.met), num(d.mttr.missed), num(d.mttr.open), pct(d.mttr.pct)],
      ]}
    />
  );
}

function Top({ d, words }: { d: ReportSectionData['top']; words: Words }) {
  return (
    <div className="flex flex-col gap-6">
      <Tbl caption={`${words.policy} · ${words.total} ${num(d.total)}`} cols={[{ text: words.policy, w: '72%' }, { text: words.events, num: true }]} rows={d.policies.map((r) => [<span className="font-mono text-[11px]">{r.policy}</span>, num(r.count)])} />
      <Tbl caption={words.users} cols={[{ text: words.users, w: '72%' }, { text: words.events, num: true }]} rows={d.users.map((r) => [<span className="font-mono">{r.user}</span>, num(r.count)])} />
      <Tbl
        caption={words.ips}
        cols={[{ text: words.ips, w: '30%' }, { text: words.country, w: '22%' }, { text: words.destination, w: '28%' }, { text: words.events, num: true }]}
        rows={d.ips.map((r) => [<span className="font-mono">{r.ip}</span>, r.country, <span className="font-mono">{r.destination}</span>, num(r.count)])}
      />
      <Tbl
        caption={words.groups}
        cols={[{ text: words.groups, w: '58%' }, { text: words.events, num: true }, { text: words.share, num: true }]}
        rows={d.resourceGroups.map((r) => [<span className="font-mono">{r.resourceGroup}</span>, num(r.count), `${r.pct.toFixed(2)}%`])}
      />
    </div>
  );
}

function Waf({ d, words, sheetW }: { d: ReportSectionData['waf']; words: Words; sheetW: number }) {
  return (
    <>
      <Facts
        items={[
          { label: words.wafEvents, value: num(d.events), note: d.product },
          { label: words.wafBlocked, value: num(d.blocked), note: `${Math.round((d.blocked / Math.max(1, d.events)) * 100)}%` },
        ]}
      />
      <WafTrend w={sheetW} trend={d.trend} step={d.step} words={words} />
      <p className={cn('mt-1.5 text-[10.5px] leading-4', FAINT)}>
        {words.wafBlocked} · {words.wafEvents}
      </p>
      <div className="mt-6 grid grid-cols-2 gap-7">
        <Tbl caption={words.topPaths} cols={[{ text: words.path, w: '56%' }, { text: words.method, w: '18%' }, { text: words.events, num: true }]} rows={d.topPaths.map((r) => [<span className="font-mono text-[11px]">{r.path}</span>, r.method, num(r.events)])} />
        <Tbl caption={words.topCountries} cols={[{ text: words.country, w: '64%' }, { text: words.events, num: true }]} rows={d.topCountries.map((r) => [r.country, num(r.events)])} />
      </div>
    </>
  );
}

function Intel({ items, words, editor }: { items: ReportSectionData['intel']['items']; words: Words; editor: ReactNode }) {
  return (
    <>
      <Tbl cols={[{ text: words.finding, w: '62%' }, { text: words.statusCol }]} rows={items.map((x) => [x.finding, x.status])} />
      {editor}
    </>
  );
}

function Advice({ items, words, editor }: { items: ReportSectionData['advice']['items']; words: Words; editor: ReactNode }) {
  return (
    <>
      <ol className="flex flex-col gap-5">
        {items.map((x, i) => (
          <li key={i} className="flex gap-3">
            <span className={cn('w-5 flex-none pt-0.5 font-mono text-[12px]', FAINT)}>{i + 1}.</span>
            <div className="min-w-0 flex-1">
              <h3 className={cn('text-[13.5px] leading-[21px] font-semibold', INK)}>{x.title}</h3>
              <p className={cn('mt-1 text-[12.5px] leading-[20px]', SOFT)}>
                <span className={cn('mr-1.5 text-[10.5px]', FAINT)}>{words.seen}</span>
                {x.detail}
              </p>
              <p className={cn('mt-1 text-[12.5px] leading-[20px]', INK)}>
                <span className={cn('mr-1.5 text-[10.5px]', FAINT)}>{words.advice}</span>
                {x.advice}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {editor}
    </>
  );
}

function Raw({ d, words, lang }: { d: ReportSectionData['raw']; words: Words; lang: 'th' | 'en' }) {
  return (
    <Tbl
      caption={`${num(d.rows.length)} ${words.rows} · ${words.total} ${num(d.total)}`}
      cols={[
        { text: words.from, w: '14%' },
        { text: words.to, w: '14%' },
        { text: words.severity, w: '9%' },
        { text: words.policy },
        { text: words.threat, w: '15%' },
        { text: words.entity, w: '15%' },
        { text: words.count, num: true },
      ]}
      rows={d.rows.map((r) => [
        <span className="font-mono">{fmtTime(r.start)}</span>,
        <span className="font-mono">{fmtTime(r.end)}</span>,
        SEV_WORD[lang][r.severity],
        <span className="font-mono text-[11px]">{r.policy}</span>,
        r.threat,
        <span className="font-mono">{r.entity}</span>,
        num(r.count),
      ])}
    />
  );
}

/* ---------- Excel: the workbook as the customer opens it ---------- */

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function Workbook({ row, pages, e, words, handlers, onSheet }: { row: OutlineRow; pages: OutlineRow[]; e: Edition; words: Words; handlers: DocHandlers; onSheet: (id: ReportSectionId) => void }) {
  const grid = sheetGrid(row, e, words);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {row.use === 'blocked' || row.use === 'skipped' ? (
        <div className="p-6">
          <Missing row={row} e={e} words={words} />
        </div>
      ) : row.use === 'empty' ? (
        <div className="p-6">
          <ToWrite words={words}>{handlers.editor('advice')}</ToWrite>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={cn('sticky left-0 w-9 min-w-9 border-r border-b bg-[var(--raised)] text-center font-mono text-[10px] leading-5 font-normal', RULE_2, FAINT)} />
                {grid.head.map((_, i) => (
                  <th key={i} className={cn('border-r border-b bg-[var(--raised)] text-center font-mono text-[10px] leading-5 font-normal', RULE_2, FAINT)}>
                    {LETTERS[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={cn('sticky left-0 min-w-9 border-r border-b bg-[var(--raised)] text-center font-mono text-[10px]', RULE_2, FAINT)}>1</td>
                {grid.head.map((h, i) => (
                  <td key={i} className={cn('border-r border-b px-1.5 py-[3px] text-[11px] leading-4 font-semibold whitespace-nowrap', RULE, INK)}>
                    {h}
                  </td>
                ))}
              </tr>
              {grid.rows.map((r, i) => (
                <tr key={i}>
                  <td className={cn('sticky left-0 min-w-9 border-r border-b bg-[var(--raised)] text-center font-mono text-[10px]', RULE_2, FAINT)}>{i + 2}</td>
                  {r.map((v, j) => (
                    <td key={j} className={cn('border-r border-b px-1.5 py-[3px] font-mono text-[11px] leading-4 whitespace-nowrap', RULE, SOFT)}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className={cn('flex flex-none items-start justify-between gap-4 border-t px-3 pb-1.5 text-[10.5px] leading-4', RULE_2, FAINT)}>
        <div className="flex min-w-0 items-start" role="tablist" aria-label="Sheets in the file">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === row.id}
              onClick={() => onSheet(p.id)}
              className={cn(
                '-mt-px max-w-[180px] truncate border border-t-0 px-2.5 py-1 text-[11px] leading-5 pointer-coarse:min-h-11',
                RULE,
                p.id === row.id ? cn('bg-[var(--surface)] font-medium', INK) : cn('border-transparent bg-transparent hover:underline', FAINT),
              )}
            >
              {SHEET_NAME[p.id]}
            </button>
          ))}
        </div>
        <span className="pt-1.5 whitespace-nowrap">
          {e.content?.data.cover?.classification} · <span className="font-mono">{grid.rows.length}</span> {words.rows}
        </span>
      </footer>
    </div>
  );
}

function sheetGrid(row: OutlineRow, e: Edition, words: Words): { head: string[]; rows: string[][] } {
  const data = e.content?.data;
  if (row.id === 'cover' && data?.cover) {
    const c = data.cover;
    return {
      head: [words.reportNo, words.customer, words.period, words.classification, words.builtAt, words.preparedBy],
      rows: [
        [c.reportNo, c.customerName, c.periodText, c.classification, fmtDateTime(c.builtAt), c.preparedBy],
        ['', '', c.rangeText, '', '', ''],
        ...(c.records ? [['', '', words.rangeBasis, '', '', ''], [words.records, '', recordsText(c.records, c.language), '', '', '']] : []),
      ],
    };
  }
  if (row.id === 'raw' && data?.raw) {
    return {
      head: [words.from, words.to, words.severity, words.policy, words.threat, words.entity, words.count],
      rows: data.raw.rows.map((r) => [fmtDateTime(r.start), fmtDateTime(r.end), SEV_WORD[e.plan.language][r.severity], r.policy, r.threat, r.entity, String(r.count)]),
    };
  }
  if (row.id === 'alerts' && data?.alerts) {
    return {
      head: [words.policy, words.fromSiem, words.toCases, words.ignored, words.acked, words.pending],
      rows: data.alerts.rows.map((r) => [r.policy, String(r.fromSiem), String(r.toCases), String(r.ignored), String(r.acked), String(r.pending)]),
    };
  }
  return { head: [sectionLabel(row.id, e.plan.language)], rows: [] };
}
