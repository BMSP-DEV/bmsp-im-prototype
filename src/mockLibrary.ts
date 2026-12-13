import type { Template, TemplateBlock, TemplateLook, TemplateRule } from './types';

/* The template library after a few years of service: about 210 report and 50 email templates, so the
   Templates page and every template picker are seen at the size they have to handle. Most are old versions,
   copies, drafts and one-off formats that no policy sends with; a handful are in use. Names, notes and dates
   are made up, and the same every load (a fixed seed). */

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 9, 2, 3, 0);
const PEOPLE = ['นิดา ส.', 'กร ว.', 'ภาคิน ท.', 'อรทัย ม.', 'ธนพล ร.'];
const ACCENTS = ['#1d5fd1', '#1e3a8a', '#0f766e', '#15803d', '#7c2d12', '#c2410c', '#b91c1c', '#6d28d9', '#374151'];

let seed = 20261002;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
/* A day between `from` and `to` days after T0 (negative is before), at a working hour. */
const day = (from: number, to: number) => T0 + Math.round(from + rand() * (to - from)) * DAY + Math.floor(rand() * 9) * 3_600_000;

/* What a report shows, as a frame, the fields in each of its slots and the text in its paragraph slots (slot ids from
   REPORT_FRAMES in mock.ts). A table slot takes one table field. */
const SHAPES = {
  base: {
    frameId: 'frm-standard',
    placements: {
      'std-facts': ['incident_id', 'severity', 'rule_name', 'category', 'risk_score', 'log_source'],
      'std-network': ['src_ip'],
      'std-host': ['hostname', 'username'],
    },
    texts: { 'std-analysis': '{{sop_analysis}}\n\n{{sop_recommendation}}' },
  },
  identity: {
    frameId: 'frm-standard',
    placements: {
      'std-facts': ['incident_id', 'severity', 'rule_name', 'risk_score', 'event_count'],
      'std-network': ['src_ip', 'geo'],
      'std-host': ['username', 'user_dept'],
    },
    texts: { 'std-analysis': '{{sop_recommendation}}' },
  },
  full: {
    frameId: 'frm-standard',
    placements: {
      'std-facts': ['violation_id', 'incident_id', 'severity', 'rule_name', 'category', 'risk_score', 'event_count', 'log_source'],
      'std-network': ['src_ip', 'dst_ip', 'dst_port', 'protocol', 'geo'],
      'std-host': ['hostname', 'os', 'username', 'user_dept', 'file_name', 'sha256'],
      'std-evidence': ['iocs'],
    },
    texts: { 'std-analysis': '{{sop_analysis}}\n\n{{sop_recommendation}}' },
  },
  endpoint: {
    frameId: 'frm-technical',
    placements: {
      'tec-detect': ['incident_id', 'rule_name', 'hostname', 'os', 'username', 'file_name', 'sha256'],
      'tec-ioc': ['iocs'],
      'tec-time': ['timeline'],
    },
    texts: {},
  },
  network: {
    frameId: 'frm-technical',
    placements: {
      'tec-detect': ['incident_id', 'rule_name', 'src_ip', 'dst_ip', 'dst_port', 'protocol', 'geo'],
      'tec-ioc': ['iocs'],
      'tec-time': ['timeline'],
    },
    texts: { 'tec-log': '{{raw_log}}' },
  },
  short: {
    frameId: 'frm-brief',
    placements: {
      'brf-facts': ['rule_name', 'category', 'risk_score', 'hostname'],
    },
    texts: { 'brf-todo': '{{sop_recommendation}}' },
  },
} as const;
type Shape = keyof typeof SHAPES;

const EMAIL_BLOCKS: TemplateBlock[] = ['greeting', 'opening', 'table', 'closing', 'signature', 'footnote'];
/* Two in five emails carry a look of their own; the rest use the default look. A report's look is its frame's. */
const lookFor = (): TemplateLook | undefined =>
  rand() < 0.4
    ? {
        accent: pick(ACCENTS),
        logo: pick(['soc', 'customer', 'none'] as const),
        header: pick(['band', 'line', 'plain'] as const),
        align: pick(['left', 'center'] as const),
        table: pick(['lines', 'striped', 'boxed'] as const),
        density: pick(['compact', 'comfortable'] as const),
        blocks: EMAIL_BLOCKS.map((id) => ({ id, on: true })),
      }
    : undefined;

let reportNo = 0;
let mailNo = 0;
const report = (name: string, note: string, shape: Shape, heading: string, when: number, id?: string): Template => {
  const { frameId, placements, texts } = SHAPES[shape];
  return {
    id: id ?? `rpt-lib-${String(++reportNo).padStart(3, '0')}`,
    kind: 'report',
    name,
    builtIn: false,
    note,
    heading,
    frameId,
    placements: Object.fromEntries(Object.entries(placements).map(([slot, keys]) => [slot, [...keys]])),
    texts: { ...texts },
    updatedAt: when,
    updatedBy: pick(PEOPLE),
  };
};
const email = (name: string, note: string, subject: string, opening: string, when: number, id?: string): Template => ({
  id: id ?? `mail-lib-${String(++mailNo).padStart(3, '0')}`,
  kind: 'email',
  name,
  builtIn: false,
  note,
  subject,
  banner: 'แจ้งเหตุการณ์ความปลอดภัย',
  greeting: 'เรียน ทีมงาน {{customer_name}}',
  opening,
  includeReport: rand() < 0.8,
  closing: 'หากต้องการข้อมูลเพิ่มเติม ตอบกลับอีเมลนี้ได้ทันที',
  signature: 'ทีม SOC',
  footnote: rand() < 0.5 ? 'อีเมลนี้ส่งจากระบบ IM2 โดยอัตโนมัติ' : undefined,
  look: lookFor(),
  updatedAt: when,
  updatedBy: pick(PEOPLE),
});

/* Library templates that seed policies (policies.ts) and email rules send with, so their ids stay put. */
export const LIB = {
  defender: 'rpt-lib-defender',
  securonix: 'rpt-lib-securonix',
  windows: 'rpt-lib-windows',
  directMail: 'mail-lib-direct',
  kkfMail: 'mail-lib-kkf',
} as const;

/* ---------- Reports ---------- */

const CATEGORIES: [string, string, Shape][] = [
  ['Phishing', 'อีเมลหลอกลวงและลิงก์อันตราย', 'identity'],
  ['Malware', 'มัลแวร์บนเครื่องปลายทาง', 'endpoint'],
  ['Brute force', 'การเดารหัสผ่านซ้ำ ๆ', 'identity'],
  ['Data exfiltration', 'ข้อมูลรั่วไหลออกนอกองค์กร', 'network'],
  ['Ransomware', 'การเข้ารหัสไฟล์เรียกค่าไถ่', 'endpoint'],
  ['Web attack', 'การโจมตีเว็บแอปพลิเคชัน', 'network'],
  ['Privilege escalation', 'การยกระดับสิทธิ์', 'identity'],
  ['Policy violation', 'การใช้งานผิดนโยบาย', 'base'],
  ['Lateral movement', 'การเคลื่อนที่ภายในเครือข่าย', 'network'],
  ['C2 beaconing', 'การติดต่อเซิร์ฟเวอร์สั่งการ', 'network'],
  ['Account takeover', 'บัญชีผู้ใช้ถูกยึด', 'identity'],
  ['Insider threat', 'ภัยจากคนภายใน', 'base'],
];
const STYLES: [string, string, Shape | null][] = [
  ['short', 'ฉบับย่อ', 'short'],
  ['detailed', 'ฉบับละเอียด', 'full'],
  ['EN', 'ภาษาอังกฤษ', null],
  ['TH', 'ภาษาไทย', null],
];
const CUSTOMER_SOURCES: [string, string[]][] = [
  ['SNK', ['Securonix', 'Microsoft Defender', 'Windows Security', 'Proofpoint']],
  ['PPE', ['Microsoft Defender', 'FortiGate']],
  ['TLT', ['Securonix', 'Proofpoint']],
  ['WRI', ['Securonix', 'Palo Alto']],
  ['MNR', ['Palo Alto', 'Windows Security']],
  ['KKF', ['Microsoft Defender']],
];
const SOURCE_SHAPE: Record<string, Shape> = {
  Securonix: 'full',
  FortiGate: 'network',
  'Microsoft Defender': 'endpoint',
  'Palo Alto': 'network',
  'Windows Security': 'identity',
  Proofpoint: 'identity',
};
const SOURCE_ID: Record<string, string> = { 'Microsoft Defender': LIB.defender, Securonix: LIB.securonix, 'Windows Security': LIB.windows };

const reports: Template[] = [];
for (const [cat, note, shape] of CATEGORIES)
  for (const [style, styleNote, styleShape] of STYLES)
    reports.push(report(`${cat} – ${style}`, rand() < 0.7 ? `${note} ${styleNote}` : '', styleShape ?? shape, `${cat} Incident Report`, day(-420, 40)));

const VERSION_NOTES = ['ฉบับแรก ก่อนปรับตามคำขอลูกค้า', '', 'ฉบับที่ลูกค้าตรวจแล้ว'];
for (const [code, sources] of CUSTOMER_SOURCES)
  for (const source of sources)
    for (let v = 1; v <= 3; v++) reports.push(report(`${code} ${source} v${v}`, VERSION_NOTES[v - 1], SOURCE_SHAPE[source], `${code} Security Incident Report`, day(-640 + v * 180, Math.min(40, -460 + v * 180))));

for (const source of Object.keys(SOURCE_SHAPE))
  for (const [variant, note] of [
    ['standard', 'รูปแบบมาตรฐานของ log source นี้'],
    ['detailed', 'ทุกฟิลด์ที่มี'],
    ['IOC only', 'เฉพาะ IoC สำหรับทีมที่จะบล็อก'],
    ['short', ''],
    ['EN', 'ภาษาอังกฤษ'],
  ])
    reports.push(
      report(
        `${source} – ${variant}`,
        note,
        variant === 'IOC only' ? 'network' : variant === 'short' ? 'short' : variant === 'detailed' ? 'full' : SOURCE_SHAPE[source],
        `${source} Incident Report`,
        day(-300, 55),
        variant === 'standard' ? SOURCE_ID[source] : undefined,
      ),
    );

for (const [name, note, shape] of [
  ['PDPA breach notice', 'แจ้งเหตุละเมิดข้อมูลส่วนบุคคลตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล', 'identity'],
  ['BOT cyber incident form', 'แบบรายงานเหตุภัยไซเบอร์ให้ ธปท.', 'full'],
  ['OIC incident form', 'แบบรายงานเหตุให้ คปภ.', 'full'],
  ['NCSA incident report', 'รายงานเหตุต่อ สกมช.', 'full'],
  ['ISO 27001 evidence', 'หลักฐานประกอบการตรวจ ISO 27001', 'base'],
  ['PCI DSS incident log', '', 'base'],
  ['SOC 2 incident summary', '', 'short'],
  ['Board summary', 'สรุปสำหรับคณะกรรมการ', 'short'],
  ['Audit trail export', '', 'full'],
  ['Cyber insurance claim', 'ข้อมูลประกอบการเคลมประกันภัยไซเบอร์', 'full'],
] as [string, string, Shape][])
  reports.push(report(name, note, shape, name, day(-500, 30)));

for (const [variant, note] of [
  ['v1 (2024)', 'ฉบับตามสัญญาปีแรก'],
  ['v2 (2025)', ''],
  ['EN', 'สำหรับลูกค้าต่างชาติของ Sinority'],
  ['short', ''],
  ['escalation', 'ใช้เมื่อ Sinority ขอยกระดับเหตุ'],
])
  reports.push(report(`Partner Sinority – ${variant}`, note, variant === 'short' ? 'short' : 'full', 'Sinority Security Incident Report', day(-700, -30)));
for (const variant of ['standard', 'EN', 'short']) reports.push(report(`Partner Direct – ${variant}`, '', variant === 'short' ? 'short' : 'base', 'Security Incident Report', day(-400, 20)));

for (const [code] of CUSTOMER_SOURCES)
  for (const [dept, shape] of [
    ['IT team', 'full'],
    ['Management', 'short'],
    ['Audit', 'base'],
    ['Network team', 'network'],
  ] as [string, Shape][])
    reports.push(report(`${code} – ${dept}`, rand() < 0.5 ? `สำหรับฝ่าย ${dept} ของ ${code}` : '', shape, `${code} Incident Report`, day(-360, 50)));

for (const [name, shape] of [
  ['Critical – escalation', 'full'],
  ['Critical – war room', 'full'],
  ['High – summary', 'short'],
  ['Medium – weekly digest', 'short'],
  ['Low – info only', 'short'],
  ['Night shift handover', 'base'],
  ['Weekend on-call', 'base'],
  ['Major incident (P1)', 'full'],
  ['False positive notice', 'short'],
  ['Closed – resolution summary', 'base'],
  ['Reopened case notice', 'short'],
  ['Containment done', 'endpoint'],
  ['Device isolated', 'endpoint'],
] as [string, Shape][])
  reports.push(report(name, '', shape, name, day(-260, 58)));

for (const year of [2023, 2024])
  for (const [cat, , shape] of CATEGORIES.slice(0, 6)) reports.push(report(`Legacy ${year} – ${cat}`, 'รูปแบบเก่าก่อนย้ายมา IM2', shape, `${cat} Report`, day(-1000, -700)));

/* Copies and drafts: what a library collects when people duplicate to try something. */
const bases = [...reports];
const taken = (list: Template[], name: string) => list.some((t) => t.name === name);
for (let i = 0; i < 20; i++) {
  let from = pick(bases);
  const nameOf = (t: Template) => (i % 3 === 0 ? `Draft – ${t.name}` : i % 3 === 1 ? `${t.name} copy` : `Test ${i} – ${t.name}`);
  while (taken(reports, nameOf(from))) from = pick(bases);
  const name = nameOf(from);
  reports.push({ ...from, id: `rpt-lib-${String(++reportNo).padStart(3, '0')}`, name, note: i % 3 === 0 ? 'ยังไม่เสร็จ' : '', updatedAt: day(-90, 60), updatedBy: pick(PEOPLE) });
}

/* ---------- Emails ---------- */

const mails: Template[] = [];
for (const [code] of CUSTOMER_SOURCES)
  for (const [variant, note] of [
    ['formal', 'ถ้อยคำตามสัญญาบริการ'],
    ['short', ''],
    ['EN', 'ภาษาอังกฤษ'],
  ])
    mails.push(email(`${code} – notice ${variant}`, note, `[${code}] {{incident_id}} {{title}}`, 'SOC ตรวจพบเหตุการณ์ตามรายละเอียดด้านล่าง', day(-400, 50), code === 'KKF' && variant === 'formal' ? LIB.kkfMail : undefined));
for (const [cat, note] of CATEGORIES) mails.push(email(`${cat} notice`, note, `แจ้งเหตุ ${cat} {{incident_id}}`, `SOC ตรวจพบเหตุการณ์ประเภท ${cat} เมื่อ {{detected_at}}`, day(-300, 40)));
for (const name of ['Escalation to on-call', 'Closing notice', 'Follow-up reminder', 'Weekly digest', 'Maintenance window', 'False positive notice', 'Request for information', 'Containment confirmation'])
  mails.push(email(name, '', `${name} {{incident_id}}`, 'รายละเอียดตามด้านล่าง', day(-200, 55)));
mails.push(email('Partner Sinority – notice', 'รูปแบบที่ Sinority กำหนด', '[Sinority] {{incident_id}} {{title}}', 'Sinority SOC ตรวจพบเหตุการณ์ตามรายละเอียดด้านล่าง', day(-500, -100)));
mails.push(email('Partner Sinority – notice EN', '', '[Sinority] {{incident_id}} {{title}}', 'Sinority SOC detected the incident below.', day(-500, -100)));
mails.push(email('Partner Direct – notice', 'สำหรับลูกค้าที่ทำสัญญากับเราโดยตรง', '[{{customer_code}}] {{incident_id}} {{title}}', 'SOC ตรวจพบเหตุการณ์ตามรายละเอียดด้านล่าง', day(-120, 20), LIB.directMail));
for (let i = 0; i < 6; i++) {
  let from = pick(mails);
  const nameOf = (t: Template) => (i % 2 ? `${t.name} copy` : `Draft – ${t.name}`);
  while (taken(mails, nameOf(from))) from = pick(mails);
  mails.push({ ...from, id: `mail-lib-${String(++mailNo).padStart(3, '0')}`, name: nameOf(from), note: '', updatedAt: day(-60, 60), updatedBy: pick(PEOPLE) });
}

export const LIBRARY_TEMPLATES: Template[] = [...reports, ...mails];

/* Email rules into the library: Direct customers get the Direct notice, except where their own rule wins
   (PPE and MNR keep the formal mail), and KKF has its own. */
export const LIBRARY_RULES: TemplateRule[] = [
  { id: 'rule-lib-1', kind: 'email', customerId: null, partner: 'Direct', logSource: null, templateId: LIB.directMail },
  { id: 'rule-lib-2', kind: 'email', customerId: 'kkf', partner: null, logSource: null, templateId: LIB.kkfMail },
];
