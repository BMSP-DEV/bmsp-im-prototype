import { plural } from './lib';
import { LIBRARY_TEMPLATES } from './mockLibrary';
import { DEFAULT_REPORT_STYLE } from './reportStyle';
import type {
  Letterhead,
  ReportFrame,
  Template,
  Activity,
  Comment,
  Contact,
  Customer,
  Department,
  FieldGroup,
  RecipientLine,
  Incident,
  Ioc,
  Severity,
  SlaTarget,
  SopKind,
  Status,
  Violation,
  ViolationSeverity,
} from './types';

/* All organisations, people and addresses here are invented for the prototype. */

const MIN = 60_000;
const NOW = Date.now();

export const ME_SOC = { name: 'นิดา ส.', title: 'SOC L2' };
export const ME_CUSTOMER = { name: 'วิภา จ.', title: 'Customer · SNK' };
export const CUSTOMER_VIEW_ID = 'snk';
export const ANALYSTS = ['นิดา ส.', 'กร ว.', 'ภาคิน ท.', 'อรทัย ม.', 'ธนพล ร.'];
export const LOG_SOURCES = ['Securonix', 'FortiGate', 'Microsoft Defender', 'Palo Alto', 'Windows Security', 'Proofpoint'];
export const APP_VERSION = 'IM2 2.0 prototype';
/* The mailbox customers see as the sender. An invented address, to be replaced by the real one. */
export const SOC_MAILBOX = { name: 'ทีม SOC', email: 'soc@im2.example' };

export const ENCRYPTION_RULES = [
  { id: 'customer-date', label: 'Customer code + send date' },
  { id: 'case-customer', label: 'Incident no. + customer code' },
  { id: 'fixed', label: 'Fixed code set by the customer' },
];

const T0 = Date.UTC(2026, 9, 2, 3, 0);

/* Frames: the layouts templates are built on, each for report or email templates, with one built-in per kind. Slot ids are what templates place fields into. */
/* A small PNG for the brief's image slot: what a template uploads, kept as a data URL as the prototype keeps pictures. */
const BRIEF_DIAGRAM =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAtAAAADcBAMAAACrJIv9AAAAFVBMVEX////19/vIztgVgD1rcoAdX9HCQQwHzBp5AAAEiUlEQVR42u3dTY6jMBCGYTQI9ihJH2BOQJQToEGzThbZ05vc/wjT9KR78sc4+KPKSXi/A7SbRyUL7HKc7YlLMgiABpoADTTQxAe6Ii4BGmigCdBAAw0B0EAToIEGmgANNAEaaKAJ0EAToIEGmgANNAEaaKAJ0EAToIEGmgANNAEaaKAJ0EAToIEGmgANNAEaaKAJ0EAToIEGmgD92tAr4Sex5H/r7RAfefDFJj7jobUfH9tpj3qQ8q4NvpGyHgm9En/mLVk9yzW90KA346BX8g/qJXSWpFXnIelscOLYZvHRJo8PqU4YXJs8PqRqYfDBySMbKmjF+VNaKehOGlwp6YXm/Ck9DloaLSs0aG3wUoPWBs9HQasF3Zf0Ln7m6MTBhblDLei+pNd3Q8sFrZS0XNBKScsFPVjSA9BqQfclHQ3dyYML0LU8ONCPB63PHP3csYudovXBy9hJWp85+rljDTTQQAMNNNBAAw000EAnhN6H16vtoA/h9Wo76E14vXo66OLrVqIU0OVxEyUJdH7cRPGBLv7d/+QPXX5vVyWAzr+3qzygi9Obtryhy5ONQXfo/GRj0AH6dAd26w19ugPbeUOf7sDW5tDF+eVxvtDl2V63M3R+ttdtDn3eVLD1hT5vKuh8oc+bCmpj6OLyPkRP6PKifcMVOr9o3zCGvuyT2XpCX/bJdJ7Ql30ytSl0cX3Fpx90edWR5AidX3UkAf0K0Nc9dls/6Oseu84P+rrHrgb6+aGLW/cwe0GXN9pG3aDzG22jQAMN9J3QtzrOt17QtzrOOy/oWx3nNdBA/yfLlNDLOUE3KaGbGUG3TULo4+DzgG5TQrdzgm5TQrdzgm5SQjczgm5TQrcPBG35Zfj5rG2iL8OvwefwCf73WZuU0M2MoNsmIXTbPAp0zHr08RnuzqTr0WMHf+aF/7HP2qaEbh8FOmLPcPSz/p5wz3D04L+ed3N2uor2gH6UzdmIvo7p5uiIvo7p5mjnvg7DTqXgW4dlp1LwrcO9U8mu9y74Hm3Zexd8j3bvvbPrJg1+GVp2kwa/DP27Sc36o4NrHZb90cG1Dv/+aLOO/+DqnWXHf3D1LkHHv9UZluB6tOUZluB6dIIzLFansoI7LJansoI7LClOZRmdMwzuGVqeMwzuGSY5Z5iZnJwN7oJnhidng7vg2escUV6mPKK85Cw4h+6BBhpooIEGGmigp4f+8TMcM+iIwaeDjhgcaKCBBhpooIEGGmiggQYaaKBZ62BRCWiggQYaaKCBBhpooJ8fmvsMMy6OfDFo7px1uXOWW5SdblHmXnCve8G56d7ppvtqr0nvhZmjnzsk6YMwc/RzhyS9GZg5hqBXezXxj9qXtBhh8MVGTTUGWpauqoTS0uALE+dB6Epz3knPWmnO79rgmvN6LLRU05Wat1T1rNb04B/NKuISoIEGmgANNNAQAA00ARpooAnQQBOggQaaAA00ARpooAnQQBOggQaaAA00ARpooAnQQBOggQaaAA00ARpooAnQQBOggQaaAA00ARpooAnQQBOggQaaAA00uRf6D5eYWuSmDKKVAAAAAElFTkSuQmCC';

export const REPORT_FRAMES: ReportFrame[] = [
  {
    id: 'frm-standard',
    kind: 'report',
    name: 'Standard incident report',
    builtIn: true,
    note: 'Summary, details, analysis and evidence. Fits most incidents.',
    sections: [
      {
        id: 'sec-summary',
        title: 'Summary',
        slots: [
          { id: 'std-intro', kind: 'fixed', name: 'Intro line', text: 'รายงานเหตุการณ์ {{incident_id}} ของ {{customer_name}} ตรวจพบเมื่อ {{detected_at}}' },
          { id: 'std-facts', kind: 'text', name: 'Key facts', columns: 2 },
        ],
      },
      {
        id: 'sec-details',
        title: 'Details',
        slots: [
          { id: 'std-network', kind: 'text', name: 'Network', columns: 2 },
          { id: 'std-host', kind: 'text', name: 'Host and user', columns: 2 },
        ],
      },
      {
        id: 'sec-analysis',
        title: 'Analysis and next steps',
        slots: [
          { id: 'std-analysis', kind: 'longtext', name: 'Analysis' },
          { id: 'std-evidence', kind: 'table', name: 'Evidence' },
        ],
      },
      {
        id: 'sec-end',
        title: 'Note',
        slots: [{ id: 'std-note', kind: 'fixed', name: 'End note', text: 'เอกสารนี้จัดทำโดยศูนย์ปฏิบัติการความปลอดภัย (SOC) สำหรับผู้รับที่ระบุเท่านั้น' }],
      },
    ],
    style: DEFAULT_REPORT_STYLE,
    updatedAt: T0,
    updatedBy: 'อรทัย ม.',
  },
  {
    id: 'frm-brief',
    kind: 'report',
    name: 'One-page brief',
    builtIn: false,
    note: 'Short, for management. One list of facts and what to do.',
    sections: [
      {
        id: 'sec-brief',
        title: 'What happened',
        slots: [
          { id: 'brf-lead', kind: 'fixed', name: 'Lead', text: '{{title}}' },
          { id: 'brf-summary', kind: 'markdown', name: 'Summary' },
          { id: 'brf-facts', kind: 'text', name: 'Facts', columns: 1 },
          { id: 'brf-picture', kind: 'image', name: 'Picture' },
        ],
      },
      {
        id: 'sec-todo',
        title: 'What to do',
        slots: [
          { id: 'brf-todo', kind: 'longtext', name: 'Recommendation' },
          { id: 'brf-note', kind: 'fixed', name: 'Note', text: 'ฉบับย่อสำหรับผู้บริหาร รายละเอียดทางเทคนิคอยู่ในไฟล์แนบ' },
        ],
      },
    ],
    style: DEFAULT_REPORT_STYLE,
    updatedAt: T0 + 86_400_000,
    updatedBy: 'นิดา ส.',
  },
  {
    id: 'frm-technical',
    kind: 'report',
    name: 'Technical detail',
    builtIn: false,
    note: 'For the customer\'s IT team: indicators, timeline and the raw log.',
    sections: [
      {
        id: 'sec-tech-what',
        title: 'Detection',
        slots: [{ id: 'tec-detect', kind: 'text', name: 'Detection', columns: 2 }],
      },
      {
        id: 'sec-tech-ioc',
        title: 'Indicators and timeline',
        slots: [
          { id: 'tec-ioc', kind: 'table', name: 'Indicators' },
          { id: 'tec-time', kind: 'table', name: 'Timeline' },
        ],
      },
      {
        id: 'sec-tech-log',
        title: 'Raw data',
        slots: [{ id: 'tec-log', kind: 'longtext', name: 'Log' }],
      },
    ],
    style: DEFAULT_REPORT_STYLE,
    updatedAt: T0 + 2 * 86_400_000,
    updatedBy: 'กร ว.',
  },
  {
    id: 'frm-email',
    kind: 'email',
    name: 'Incident email',
    builtIn: true,
    note: 'Short enough to read in a mail app: a summary, key facts, analysis and next steps. The PDF carries the rest.',
    /* One section, its slots the email's blocks top to bottom. */
    sections: [
      {
        id: 'body',
        title: '',
        slots: [
          { id: 'eml-greeting', kind: 'fixed', name: 'Greeting', text: 'เรียน ผู้เกี่ยวข้อง' },
          { id: 'eml-summary', kind: 'longtext', name: 'Summary' },
          { id: 'eml-facts', kind: 'text', name: 'Key facts', columns: 2 },
          { id: 'eml-analysis', kind: 'longtext', name: 'Analysis' },
          { id: 'eml-next-steps', kind: 'longtext', name: 'Next steps' },
          { id: 'eml-iocs', kind: 'table', name: 'Indicators' },
          { id: 'eml-divider', kind: 'divider', name: '' },
          { id: 'eml-signature', kind: 'fixed', name: 'Signature', text: 'ศูนย์ปฏิบัติการความปลอดภัย (SOC)' },
          {
            id: 'eml-footer',
            kind: 'fixed',
            name: 'Confidentiality note',
            tone: 'muted',
            text: 'อีเมลนี้ส่งโดยศูนย์ปฏิบัติการความปลอดภัย (SOC) สำหรับผู้รับที่ระบุเท่านั้น หากมีข้อสงสัยเกี่ยวกับเหตุการณ์ {{incident_id}} โปรดติดต่อทีม SOC',
          },
        ],
      },
    ],
    style: DEFAULT_REPORT_STYLE,
    updatedAt: T0 + 3 * 86_400_000,
    updatedBy: 'อรทัย ม.',
  },
];

/* One library of templates for every customer. A report template is picked per policy in Auto Incident Policy,
   an email template per customer in Customers > Incident delivery. */
export const TEMPLATES: Template[] = [
  {
    id: 'rpt-default',
    kind: 'report',
    name: 'Default',
    builtIn: true,
    note: 'ใช้เมื่อไม่ได้เลือก template อื่น',
    heading: 'Incident Report',
    frameId: 'frm-standard',
    placements: {
      'std-facts': ['incident_id', 'severity', 'rule_name', 'category', 'risk_score', 'log_source'],
      'std-network': ['src_ip', 'dst_ip'],
      'std-host': ['hostname', 'username', 'sha256'],
      'std-evidence': ['iocs'],
    },
    texts: { 'std-analysis': '{{sop_analysis}}\n\n{{sop_recommendation}}' },
    updatedAt: T0,
    updatedBy: 'อรทัย ม.',
  },
  {
    id: 'rpt-sinority',
    kind: 'report',
    name: 'template_Sinority',
    builtIn: false,
    note: 'รูปแบบตามสัญญาของ Partner Sinority',
    heading: 'Sinority Security Incident Report',
    frameId: 'frm-standard',
    placements: {
      'std-facts': ['violation_id', 'incident_id', 'severity', 'rule_name', 'risk_score', 'event_count'],
      'std-network': ['src_ip', 'dst_ip'],
      'std-host': ['hostname', 'username', 'user_dept'],
    },
    texts: { 'std-analysis': '{{sop_recommendation}}' },
    fieldLabels: { violation_id: 'Sinority ref.' },
    updatedAt: T0 + 86_400_000,
    updatedBy: 'นิดา ส.',
  },
  {
    id: 'rpt-network',
    kind: 'report',
    name: 'template_Network',
    builtIn: false,
    note: 'เหตุการณ์จาก Firewall และอุปกรณ์เครือข่าย',
    heading: 'Network Incident Report',
    frameId: 'frm-technical',
    placements: {
      'tec-detect': ['incident_id', 'rule_name', 'src_ip', 'dst_ip', 'dst_port', 'protocol', 'geo'],
      'tec-ioc': ['iocs'],
      'tec-time': ['timeline'],
    },
    texts: { 'tec-log': '{{raw_log}}' },
    updatedAt: T0 + 2 * 86_400_000,
    updatedBy: 'กร ว.',
  },
  {
    id: 'rpt-exec',
    kind: 'report',
    name: 'custom_ผู้บริหาร',
    builtIn: false,
    note: 'สรุปสั้นสำหรับผู้บริหาร',
    heading: 'สรุปเหตุการณ์ความปลอดภัย',
    frameId: 'frm-brief',
    placements: {
      'brf-facts': ['rule_name', 'category', 'risk_score', 'hostname'],
    },
    texts: {
      'brf-summary': '## สรุปสำหรับผู้บริหาร\nSOC ตรวจพบ **{{rule_name}}** ที่เครื่อง {{hostname}} และกำลัง*ติดตามอย่างใกล้ชิด*\n\n- ระดับความเสี่ยง {{risk_score}}\n- ไม่ต้องดำเนินการเพิ่ม เว้นแต่ทีม SOC แจ้ง',
      'brf-todo': '{{sop_recommendation}}',
    },
    images: { 'brf-picture': BRIEF_DIAGRAM },
    fieldLabels: { rule_name: 'สิ่งที่ตรวจพบ', category: 'ประเภท', risk_score: 'ระดับความเสี่ยง', hostname: 'เครื่องที่เกี่ยวข้อง' },
    updatedAt: T0 + 3 * 86_400_000,
    updatedBy: 'อรทัย ม.',
  },
  {
    id: 'mail-default',
    kind: 'email',
    name: 'Default',
    builtIn: true,
    note: 'Built-in email template. A customer gets automatic email only after picking an email template',
    subject: '{{incident_id}} {{title}}',
    heading: 'Security incident notice',
    frameId: 'frm-email',
    placements: {
      'eml-facts': ['title', 'priority', 'severity', 'status', 'rule_name', 'hostname', 'src_ip', 'dst_ip', 'username', 'assignee'],
      'eml-iocs': ['iocs'],
    },
    texts: {
      'eml-summary': 'ศูนย์ปฏิบัติการความปลอดภัย (SOC) ตรวจพบเหตุการณ์ {{incident_id}} ของ {{customer_name}} เมื่อ {{detected_at}} รายละเอียดดังนี้',
      'eml-analysis': '{{root_cause}}',
      'eml-next-steps': '{{resolution_summary}}',
    },
    updatedAt: T0,
    updatedBy: 'อรทัย ม.',
  },
  /* About 210 more report templates, as a library that has been in use for a few years (mockLibrary.ts). */
  ...LIBRARY_TEMPLATES,
];

/* Letterheads: a customer's letterhead around whatever template they get. KKF and PPE have one, MNR has one switched off, the rest have none. */
export const LETTERHEADS: Letterhead[] = [
  {
    customerId: 'kkf',
    on: true,
    color: '#15803d',
    logo: 'mark',
    title: 'คลังข้าว ฟู้ดส์',
    tagline: 'ฝ่ายเทคโนโลยีสารสนเทศ · Security Operations',
    address: '88 ถนนพหลโยธิน แขวงสามเสนใน เขตพญาไท กรุงเทพฯ 10400',
    notice: 'ข้อมูลในเอกสารนี้เป็นความลับ สำหรับผู้รับที่ระบุเท่านั้น',
    border: 'double',
    updatedAt: T0 + 4 * 86_400_000,
    updatedBy: 'นิดา ส.',
  },
  {
    customerId: 'ppe',
    on: true,
    color: '#c2410c',
    logo: 'mark',
    title: 'ภูผา พลังงาน',
    tagline: 'Cyber Security Office',
    address: '1 อาคารภูผาทาวเวอร์ ถนนวิภาวดีรังสิต เขตจตุจักร กรุงเทพฯ 10900',
    notice: 'Confidential. For the named recipients only.',
    border: 'line',
    updatedAt: T0 + 5 * 86_400_000,
    updatedBy: 'อรทัย ม.',
  },
  {
    customerId: 'mnr',
    on: false,
    color: '#0e7490',
    logo: 'mark',
    title: 'มณีรัตน์ ฮอสปิทัล',
    tagline: 'IT Security',
    address: '25 ถนนรัชดาภิเษก เขตห้วยขวาง กรุงเทพฯ 10310',
    notice: 'เอกสารนี้มีข้อมูลที่เป็นความลับของโรงพยาบาล',
    border: 'none',
    updatedAt: T0 + 6 * 86_400_000,
    updatedBy: 'กร ว.',
  },
];

function dept(id: string, name: string, type: Department['type'], autoSend: boolean, contacts: [string, string][], line: RecipientLine = 'to'): Department {
  return { id, name, type, autoSend, line, contacts: contacts.map(([n, email]): Contact => ({ name: n, email })) };
}

function sla(c: [number, number], h: [number, number], m: [number, number], l: [number, number]): Record<Severity, SlaTarget> {
  const t = ([mttd, mttr]: [number, number]) => ({ mttd, mttr });
  return { critical: t(c), high: t(h), medium: t(m), low: t(l) };
}

export const CUSTOMERS: Customer[] = [
  {
    id: 'snk',
    code: 'SNK',
    name: 'ศรีนคร โลจิสติกส์',
    partner: 'Sinority',
    departments: [
      dept('snk-sec', 'IT Security สำนักงานใหญ่', 'Group', true, [['พรทิพย์ ก.', 'porntip@srinakorn.example'], ['วิภา จ.', 'wipa@srinakorn.example']]),
      dept('snk-infra', 'ฝ่ายโครงสร้างพื้นฐาน', 'Group', false, [['ชาญ ป.', 'chan@srinakorn.example'], ['เอกชัย ล.', 'ekachai@srinakorn.example'], ['ศิริ น.', 'siri@srinakorn.example']], 'cc'),
      dept('snk-lcb', 'สาขาแหลมฉบัง', 'Branch', false, [['มานพ ช.', 'manop@srinakorn.example']]),
      dept('snk-lkb', 'สาขาลาดกระบัง', 'Branch', false, [['สุดา ว.', 'suda@srinakorn.example']]),
    ],
    sla: sla([15, 240], [30, 480], [60, 1440], [240, 4320]),
    encryption: { enabled: true, rule: 'customer-date' },
    smtpId: null,
    emailTemplateId: 'mail-default',
    reviewBeforeSend: true,
    logSources: ['Securonix', 'Microsoft Defender', 'Windows Security', 'Proofpoint'],
    kpi: { closed: 212, mttd: 11.4, mttdWithin: 97.2, mttr: 176, mttrWithin: 94.8 },
    numbering: { prefix: 'SNK-INC-', digits: 6, next: 1 },
    securonixAutoClose: true,
    /* Calls the Securonix number WB, and shows the Violation ID where Risk score would be. */
    caseView: { labels: { securonix_no: 'WB' }, stat: 'violation_id', updatedAt: NOW - 6 * 24 * 60 * MIN, updatedBy: 'วิภา จ.' },
  },
  {
    id: 'ppe',
    code: 'PPE',
    name: 'ภูผา พลังงาน',
    partner: 'Direct',
    departments: [
      dept('ppe-sec', 'IT Security', 'Group', true, [['ณัฐ ท.', 'nat@phupha.example'], ['อภิชาติ ส.', 'apichart@phupha.example']]),
      dept('ppe-ctl', 'ศูนย์ควบคุมระบบ', 'Group', true, [['ปรีชา ด.', 'preecha@phupha.example']], 'cc'),
      dept('ppe-ryg', 'คลังระยอง', 'Branch', false, [['สมศรี พ.', 'somsri@phupha.example']]),
    ],
    sla: sla([10, 120], [20, 240], [60, 720], [240, 2880]),
    encryption: { enabled: true, rule: 'fixed' },
    smtpId: 'smtp-ppe',
    emailTemplateId: 'mail-default',
    reviewBeforeSend: true,
    logSources: ['Microsoft Defender', 'FortiGate'],
    kpi: { closed: 148, mttd: 8.2, mttdWithin: 98.6, mttr: 104, mttrWithin: 92.1 },
    numbering: { prefix: 'PPE-INC-', digits: 6, next: 1287 },
    securonixAutoClose: true,
  },
  {
    id: 'tlt',
    code: 'TLT',
    name: 'ทะเลใต้ รีเทล',
    partner: 'Sinority',
    departments: [
      dept('tlt-it', 'ฝ่าย IT', 'Group', true, [['กิตติ ร.', 'kitti@talaytai.example']]),
      dept('tlt-hkt', 'สาขาภูเก็ต', 'Branch', false, [['อารี บ.', 'aree@talaytai.example']]),
      dept('tlt-hdy', 'สาขาหาดใหญ่', 'Branch', false, [['ฮาซัน ม.', 'hasan@talaytai.example']]),
    ],
    sla: sla([30, 480], [60, 960], [120, 2880], [480, 7200]),
    encryption: { enabled: true, rule: 'customer-date' },
    smtpId: 'smtp-o365',
    emailTemplateId: 'mail-default',
    reviewBeforeSend: true,
    logSources: ['Securonix', 'Proofpoint'],
    kpi: { closed: 96, mttd: 24.7, mttdWithin: 93.4, mttr: 412, mttrWithin: 90.3 },
    numbering: { prefix: 'TLT-INC-', digits: 6, next: 46 },
    securonixAutoClose: true,
  },
  {
    id: 'wri',
    code: 'WRI',
    name: 'วารี ประกันภัย',
    partner: 'Direct',
    departments: [
      dept('wri-risk', 'Risk และ Compliance', 'Group', true, [['วรรณา ห.', 'wanna@waree.example']], 'cc'),
      dept('wri-sec', 'IT Security', 'Group', true, [['ธีระ อ.', 'teera@waree.example'], ['จิรา ก.', 'jira@waree.example']]),
    ],
    sla: sla([15, 240], [30, 480], [90, 1440], [240, 4320]),
    encryption: { enabled: true, rule: 'case-customer' },
    smtpId: 'smtp-wri',
    emailTemplateId: 'mail-default',
    reviewBeforeSend: false,
    logSources: ['Securonix', 'Palo Alto'],
    kpi: { closed: 131, mttd: 12.9, mttdWithin: 95.5, mttr: 203, mttrWithin: 93.7 },
    numbering: { prefix: 'WRI-INC-', digits: 6, next: 315 },
    securonixAutoClose: false,
    /* Does not want Risk score on its incident page. */
    caseView: { stat: null, updatedAt: NOW - 20 * 24 * 60 * MIN, updatedBy: 'นิดา ส.' },
  },
  {
    id: 'mnr',
    code: 'MNR',
    name: 'มณีรัตน์ ฮอสปิทัล',
    partner: 'Direct',
    departments: [
      dept('mnr-it', 'ศูนย์คอมพิวเตอร์', 'Group', true, [['ชลธิชา ส.', 'chonticha@maneerat.example']]),
      dept('mnr-sec', 'ความปลอดภัยสารสนเทศ', 'Group', true, [['สรวิศ ค.', 'sorawit@maneerat.example']]),
      dept('mnr-rm3', 'อาคารพระราม 3', 'Branch', false, [['เบญจา ว.', 'benja@maneerat.example']]),
    ],
    sla: sla([10, 180], [30, 360], [60, 1440], [240, 4320]),
    encryption: { enabled: true, rule: 'fixed' },
    smtpId: 'smtp-o365',
    emailTemplateId: 'mail-default',
    reviewBeforeSend: true,
    logSources: ['Palo Alto', 'Windows Security'],
    kpi: { closed: 87, mttd: 9.8, mttdWithin: 96.1, mttr: 158, mttrWithin: 91.2 },
    numbering: { prefix: 'MNR-INC-', digits: 6, next: 9 },
    securonixAutoClose: true,
  },
  {
    id: 'kkf',
    code: 'KKF',
    name: 'คลังข้าว ฟู้ดส์',
    partner: 'Direct',
    departments: [
      dept('kkf-it', 'ฝ่ายเทคโนโลยี', 'Group', true, [['ไพโรจน์ ท.', 'pairoj@klangkhao.example']]),
      dept('kkf-fac', 'โรงงานนครปฐม', 'Branch', false, [['ดวงใจ ส.', 'duangjai@klangkhao.example']]),
    ],
    sla: sla([30, 480], [60, 960], [120, 2880], [480, 7200]),
    encryption: { enabled: false, rule: 'customer-date' },
    smtpId: null,
    emailTemplateId: 'mail-default',
    reviewBeforeSend: false,
    logSources: ['Microsoft Defender'],
    kpi: { closed: 54, mttd: 21.3, mttdWithin: 94.4, mttr: 365, mttrWithin: 95.0 },
    numbering: { prefix: 'KKF-INC-', digits: 6, next: 120 },
    securonixAutoClose: false,
  },
];

export interface Sop {
  id: string;
  name: string;
  analysis: string;
  steps: string[];
  recommendation: string;
}

export const SOPS: Record<SopKind, Sop> = {
  auth: {
    id: 'SOP-AUTH-03',
    name: 'Brute force และการใช้บัญชีผิดปกติ',
    analysis: 'พบการล็อกอินล้มเหลวจำนวนมากจากแหล่งเดียวกัน ตามด้วยการล็อกอินสำเร็จ มีแนวโน้มว่าบัญชีถูกเดารหัสผ่านสำเร็จ',
    steps: ['ยืนยันกับเจ้าของบัญชีว่าล็อกอินเองหรือไม่', 'ตรวจว่า Source IP อยู่ในช่วงที่อนุญาตหรือไม่', 'ไล่กิจกรรมของบัญชีหลังล็อกอินสำเร็จ 30 นาที', 'หากไม่ใช่เจ้าของบัญชี ให้ลูกค้าระงับบัญชี'],
    recommendation: 'ระงับบัญชีชั่วคราว เปลี่ยนรหัสผ่าน และเปิด MFA',
  },
  malware: {
    id: 'SOP-MAL-01',
    name: 'มัลแวร์บนเครื่องปลายทาง',
    analysis: 'Endpoint ตรวจพบไฟล์หรือพฤติกรรมที่เข้าข่ายมัลแวร์บนเครื่องปลายทาง',
    steps: ['ตรวจ SHA-256 กับฐานข้อมูล threat intelligence', 'ตรวจว่าไฟล์ถูกเรียกใช้งานแล้วหรือไม่', 'แยกเครื่องออกจากเครือข่ายเมื่อยืนยันว่าอันตราย', 'ค้นหาเครื่องอื่นที่มี hash เดียวกัน'],
    recommendation: 'แยกเครื่องออกจากเครือข่าย สแกนทั้งเครื่อง และบล็อก hash นี้',
  },
  network: {
    id: 'SOP-NET-02',
    name: 'การเชื่อมต่อออกนอกที่น่าสงสัย',
    analysis: 'พบการเชื่อมต่อจากเครื่องภายในไปยังปลายทางที่มีประวัติเป็น command and control หรือมีปริมาณข้อมูลผิดปกติ',
    steps: ['ตรวจชื่อเสียงของ Destination IP', 'ดูปริมาณข้อมูลและความถี่ของการเชื่อมต่อ', 'ระบุโปรเซสต้นทางบนเครื่อง', 'บล็อกปลายทางที่ไฟร์วอลล์เมื่อยืนยันแล้ว'],
    recommendation: 'บล็อกปลายทางที่ไฟร์วอลล์ และตรวจเครื่องต้นทาง',
  },
  phish: {
    id: 'SOP-PHI-04',
    name: 'Phishing',
    analysis: 'ผู้ใช้เปิดลิงก์หรือไฟล์แนบจากอีเมลที่เข้าข่าย phishing',
    steps: ['เก็บหัวอีเมลและ URL ต้นทาง', 'ตรวจว่ามีผู้ใช้อื่นได้รับอีเมลเดียวกันหรือไม่', 'ตรวจว่าผู้ใช้กรอกรหัสผ่านหรือไม่', 'ลบอีเมลออกจากกล่องผู้ใช้ทั้งหมด'],
    recommendation: 'เปลี่ยนรหัสผ่านของผู้ใช้ที่เกี่ยวข้อง และบล็อกโดเมนผู้ส่ง',
  },
  priv: {
    id: 'SOP-PRV-02',
    name: 'การใช้สิทธิ์สูงผิดปกติ',
    analysis: 'พบการใช้บัญชีสิทธิ์สูงหรือการสร้างบัญชีผู้ดูแลนอกช่วงเวลาทำงานหรือนอกแผนงาน',
    steps: ['ตรวจกับแผนงานเปลี่ยนแปลงของลูกค้า', 'ยืนยันตัวตนผู้ใช้บัญชี', 'ไล่คำสั่งที่รันด้วยสิทธิ์สูง', 'ปิดบัญชีที่สร้างโดยไม่ได้รับอนุมัติ'],
    recommendation: 'ตรวจสอบกับเจ้าของระบบ และปิดบัญชีที่ไม่ได้รับอนุมัติ',
  },
  web: {
    id: 'SOP-WEB-01',
    name: 'การโจมตีเว็บแอปพลิเคชัน',
    analysis: 'พบความพยายามอัปโหลดหรือเรียกใช้ไฟล์ที่เข้าข่าย web shell บนเว็บเซิร์ฟเวอร์',
    steps: ['ตรวจว่าไฟล์ถูกเขียนลงเซิร์ฟเวอร์หรือไม่', 'ไล่ access log ของ Source IP', 'ตรวจเวอร์ชันแอปพลิเคชันและช่องโหว่ที่เกี่ยวข้อง', 'บล็อก Source IP ที่ WAF หรือไฟร์วอลล์'],
    recommendation: 'บล็อก Source IP ลบไฟล์ที่พบ และอัปเดตแพตช์',
  },
  policy: {
    id: 'SOP-POL-05',
    name: 'การละเมิดนโยบาย',
    analysis: 'พบการกระทำที่ขัดกับนโยบายความปลอดภัยของลูกค้า',
    steps: ['ตรวจกับแผนงานเปลี่ยนแปลงของลูกค้า', 'ยืนยันผู้ดำเนินการ', 'บันทึกหลักฐานการเปลี่ยนแปลง'],
    recommendation: 'แจ้งเจ้าของนโยบาย และคืนค่าการเปลี่ยนแปลงที่ไม่ได้รับอนุมัติ',
  },
};

const KIND_LABEL: Record<SopKind, string> = {
  auth: 'Authentication',
  malware: 'Malware',
  network: 'Network',
  phish: 'Phishing',
  priv: 'Privilege abuse',
  web: 'Web attack',
  policy: 'Policy violation',
};

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Spec {
  c: string;
  d: number;
  t: string;
  k: SopKind;
  s: Severity;
  st: Status;
  a: string | null;
  src: string;
  ago: number;
  sent?: number;
  closed?: number;
  aiDown?: boolean;
  pdfFailed?: boolean;
  missing?: string[];
  reopened?: number;
}

const ME = ME_SOC.name;

const SPECS: Spec[] = [
  { c: 'ppe', d: 0, t: 'Ransomware behaviour: mass file rename', k: 'malware', s: 'critical', st: 'new', a: null, src: 'Microsoft Defender', ago: 12.2 },
  { c: 'snk', d: 2, t: 'Multiple failed logins followed by success', k: 'auth', s: 'critical', st: 'investigating', a: ME, src: 'Securonix', ago: 11.4, aiDown: true, missing: ['geo', 'user_dept'] },
  { c: 'mnr', d: 1, t: 'Outbound traffic to known C2', k: 'network', s: 'high', st: 'investigating', a: 'กร ว.', src: 'Palo Alto', ago: 24.6 },
  { c: 'wri', d: 1, t: 'Privileged account used outside working hours', k: 'priv', s: 'critical', st: 'new', a: null, src: 'Securonix', ago: 8.1 },
  { c: 'snk', d: 0, t: 'Suspicious PowerShell encoded command', k: 'malware', s: 'high', st: 'sent', a: ME, src: 'Microsoft Defender', ago: 500, sent: 471.5 },
  { c: 'ppe', d: 1, t: 'VPN login from unusual country', k: 'auth', s: 'high', st: 'new', a: null, src: 'FortiGate', ago: 15.7 },
  { c: 'kkf', d: 0, t: 'Web shell upload attempt', k: 'web', s: 'critical', st: 'investigating', a: 'ภาคิน ท.', src: 'FortiGate', ago: 14.2, pdfFailed: true },
  { c: 'tlt', d: 1, t: 'Phishing URL clicked by user', k: 'phish', s: 'high', st: 'waiting', a: 'อรทัย ม.', src: 'Proofpoint', ago: 640, sent: 605 },
  { c: 'mnr', d: 0, t: 'New local admin account created', k: 'priv', s: 'medium', st: 'investigating', a: 'ธนพล ร.', src: 'Windows Security', ago: 41 },
  { c: 'snk', d: 3, t: 'SMB lateral movement between workstations', k: 'network', s: 'high', st: 'investigating', a: 'กร ว.', src: 'Securonix', ago: 19 },
  { c: 'wri', d: 0, t: 'Data exfiltration over DNS', k: 'network', s: 'high', st: 'sent', a: 'ภาคิน ท.', src: 'Palo Alto', ago: 300, sent: 270 },
  { c: 'ppe', d: 2, t: 'Firewall policy changed outside change window', k: 'policy', s: 'medium', st: 'waiting', a: 'อรทัย ม.', src: 'FortiGate', ago: 520, sent: 490 },
  { c: 'tlt', d: 0, t: 'Credential stuffing on e-commerce login', k: 'auth', s: 'high', st: 'new', a: null, src: 'Securonix', ago: 22 },
  { c: 'kkf', d: 1, t: 'Malware detected on endpoint: loader', k: 'malware', s: 'medium', st: 'new', a: null, src: 'Microsoft Defender', ago: 33, aiDown: true },
  { c: 'mnr', d: 2, t: 'USB mass storage on restricted host', k: 'policy', s: 'low', st: 'investigating', a: 'ธนพล ร.', src: 'Windows Security', ago: 96 },
  { c: 'snk', d: 1, t: 'Service account interactive logon', k: 'priv', s: 'medium', st: 'sent', a: ME, src: 'Windows Security', ago: 900, sent: 860, reopened: 1 },
  { c: 'wri', d: 1, t: 'Brute force on VPN gateway', k: 'auth', s: 'medium', st: 'investigating', a: 'กร ว.', src: 'Securonix', ago: 62 },
  { c: 'tlt', d: 2, t: 'POS terminal beaconing to unknown host', k: 'network', s: 'critical', st: 'investigating', a: 'ธนพล ร.', src: 'Securonix', ago: 21, missing: ['dst_port'] },
  { c: 'ppe', d: 0, t: 'Suspicious scheduled task created', k: 'malware', s: 'medium', st: 'new', a: null, src: 'Microsoft Defender', ago: 38 },
  { c: 'snk', d: 2, t: 'Large outbound transfer after hours', k: 'network', s: 'medium', st: 'waiting', a: 'อรทัย ม.', src: 'Securonix', ago: 720, sent: 690 },
  { c: 'mnr', d: 1, t: 'Remote desktop from unapproved subnet', k: 'policy', s: 'low', st: 'new', a: null, src: 'Palo Alto', ago: 130 },
  { c: 'kkf', d: 1, t: 'Phishing attachment opened', k: 'phish', s: 'high', st: 'sent', a: 'ภาคิน ท.', src: 'Proofpoint', ago: 400, sent: 372 },
  { c: 'wri', d: 0, t: 'Disabled account login attempt', k: 'auth', s: 'low', st: 'investigating', a: ME, src: 'Windows Security', ago: 180 },
  { c: 'snk', d: 0, t: 'Phishing campaign reported by staff', k: 'phish', s: 'medium', st: 'closed', a: ME, src: 'Proofpoint', ago: 2200, sent: 2181, closed: 1500 },
  { c: 'ppe', d: 1, t: 'Port scan from internal host', k: 'network', s: 'medium', st: 'closed', a: 'กร ว.', src: 'FortiGate', ago: 1800, sent: 1752, closed: 1320 },
  { c: 'tlt', d: 1, t: 'Admin login from new device', k: 'priv', s: 'low', st: 'closed', a: 'อรทัย ม.', src: 'Securonix', ago: 3100, sent: 3010, closed: 2400 },
  { c: 'mnr', d: 0, t: 'Malicious macro blocked', k: 'malware', s: 'high', st: 'closed', a: 'ธนพล ร.', src: 'Microsoft Defender', ago: 2600, sent: 2574, closed: 2300 },
];

function buildGroups(spec: Spec, code: string, r: () => number) {
  const n = (a: number, b: number) => Math.floor(r() * (b - a + 1)) + a;
  const hex = (len: number) => Array.from({ length: len }, () => n(0, 15).toString(16)).join('');
  const internalIp = `10.${n(10, 60)}.${n(1, 40)}.${n(2, 250)}`;
  const externalIp = r() > 0.5 ? `203.0.113.${n(2, 250)}` : `198.51.100.${n(2, 250)}`;
  const inbound = spec.k === 'auth' || spec.k === 'web';
  const users = ['s.kittipong', 'n.warisa', 'p.chaiwat', 'a.supansa', 't.anucha', 'k.pimchanok'];
  const geos = ['Thailand', 'Singapore', 'Netherlands', 'Russia', 'Unknown location'];
  const username = users[n(0, users.length - 1)];
  const hasFile = spec.k === 'malware' || spec.k === 'web' || spec.k === 'phish';
  const hostname = `${code}-${spec.k === 'web' ? 'WEB' : 'WS'}-${String(n(11, 980)).padStart(4, '0')}`;

  const groups: FieldGroup[] = [
    {
      title: 'Detection',
      items: [
        { key: 'rule_name', label: 'Rule', value: spec.t },
        { key: 'category', label: 'Type', value: KIND_LABEL[spec.k] },
        { key: 'risk_score', label: 'Risk score', value: String(n(40, 98)) },
        { key: 'event_count', label: 'Event count', value: String(n(4, 860)) },
        { key: 'violation_id', label: 'Violation ID', value: `SNX-${n(100000, 999999)}` },
        { key: 'log_source', label: 'Log source', value: spec.src },
      ],
    },
    {
      title: 'Network',
      items: [
        { key: 'src_ip', label: 'Source IP', value: inbound ? externalIp : internalIp, ioc: 'IP' },
        { key: 'dst_ip', label: 'Destination IP', value: inbound ? internalIp : externalIp, ioc: 'IP' },
        { key: 'dst_port', label: 'Destination port', value: String([443, 445, 3389, 53, 8080][n(0, 4)]) },
        { key: 'protocol', label: 'Protocol', value: ['TCP', 'UDP'][n(0, 1)] },
        { key: 'geo', label: 'IP location', value: geos[n(0, geos.length - 1)] },
      ],
    },
    {
      title: 'Host and user',
      items: [
        { key: 'hostname', label: 'Hostname', value: hostname, ioc: 'Host' },
        { key: 'os', label: 'Operating system', value: spec.k === 'web' ? 'Ubuntu 22.04' : 'Windows 11 23H2' },
        { key: 'username', label: 'Username', value: username },
        { key: 'user_dept', label: 'User department', value: ['Accounting', 'Warehouse', 'IT', 'Procurement'][n(0, 3)] },
      ],
    },
    {
      title: 'File',
      items: [
        { key: 'file_name', label: 'File name', value: hasFile ? ['invoice_0811.docm', 'update.ps1', 'upload.php', 'svchost32.exe'][n(0, 3)] : 'Not applicable' },
        { key: 'sha256', label: 'SHA-256', value: hasFile ? hex(64) : 'Not applicable', ioc: hasFile ? 'Hash' : undefined },
      ],
    },
  ];

  const syncable: Record<string, string> = {};
  for (const group of groups) {
    for (const item of group.items) {
      if (spec.missing?.includes(item.key)) {
        syncable[item.key] = item.value as string;
        item.value = null;
      }
    }
  }
  return { groups, syncable, username, hostname, internalIp, externalIp };
}

function buildIncident(spec: Spec, index: number): Incident {
  const customer = CUSTOMERS.find((c) => c.id === spec.c) as Customer;
  const department = customer.departments[spec.d];
  const r = seeded(index * 97 + 13);
  const id = `INC-26-${String(4812 - index * 3).padStart(5, '0')}`;
  /* Securonix numbers are text: some start with 0, which must survive. */
  const securonixNo = String((index % 4 === 1 ? 0 : 3) * 10_000_000 + 1_480_000 + index * 731).padStart(8, '0');
  const detectedAt = NOW - spec.ago * MIN;
  const sentAt = spec.sent ? NOW - spec.sent * MIN : null;
  const closedAt = spec.closed ? NOW - spec.closed * MIN : null;
  const built = buildGroups(spec, customer.code, r);

  const activity: Activity[] = [
    { id: `${id}-a0`, at: detectedAt + 20_000, actor: 'System', text: `Created incident automatically from ${spec.src} under Auto Incident Policy` },
  ];
  if (spec.a) activity.push({ id: `${id}-a1`, at: detectedAt + 90_000, actor: spec.a, text: 'Assigned to self' });
  if (spec.aiDown) activity.push({ id: `${id}-a2`, at: detectedAt + 40_000, actor: 'System', text: 'AI did not respond. Use the SOP for this incident.' });

  const recipients = customer.departments.filter((d) => d.autoSend).map((d) => d.name);
  if (!recipients.includes(department.name)) recipients.push(department.name);
  /* A customer that does not ask for a check gets its mail straight from the Auto Incident Policy. */
  const sender = customer.reviewBeforeSend || spec.reopened ? spec.a : 'System';
  const deliveries = sentAt && spec.a && sender
    ? [{ at: sentAt, by: sender, recipients, file: `${id}.pdf`, encrypted: customer.encryption.enabled, manual: false }]
    : [];
  if (sentAt && spec.a && sender) {
    activity.push({
      id: `${id}-a3`,
      at: sentAt,
      actor: sender,
      text: sender === 'System' ? `Sent PDF automatically to ${recipients.join(', ')}` : `Sent PDF to ${recipients.join(', ')}`,
    });
  }
  if (closedAt && spec.a) activity.push({ id: `${id}-a4`, at: closedAt, actor: spec.a, text: 'Closed incident and on Securonix with the user token' });

  const comments: Comment[] = [];
  const customerContact = department.contacts[0]?.name ?? 'Customer';
  if (sentAt && spec.a) {
    comments.push({
      id: `${id}-c1`,
      author: spec.a,
      side: 'soc',
      internal: false,
      at: sentAt + 60_000,
      text: `ส่งรายงานแล้ว รบกวนยืนยันว่าเครื่อง ${built.hostname} เป็นการใช้งานปกติหรือไม่`,
      attachments: [],
    });
    comments.push({
      id: `${id}-c2`,
      author: customerContact,
      side: 'customer',
      internal: false,
      at: sentAt + 34 * MIN,
      text: 'ตรวจกับผู้ใช้แล้ว ไม่ได้ทำรายการนี้ แนบรายการเครื่องที่เกี่ยวข้องมาให้',
      attachments: [{ name: 'affected_hosts.xlsx', size: '48 KB' }],
    });
    comments.push({
      id: `${id}-c3`,
      author: spec.a,
      side: 'soc',
      internal: true,
      at: sentAt + 41 * MIN,
      text: 'ลูกค้ายืนยันว่าไม่ใช่การใช้งานปกติ ไล่ต่อเครื่องในไฟล์แนบ 3 เครื่องแรกก่อน',
      attachments: [],
    });
    if (spec.st === 'waiting') {
      comments.push({
        id: `${id}-c4`,
        author: spec.a,
        side: 'soc',
        internal: false,
        at: sentAt + 44 * MIN,
        text: 'รบกวนส่ง log ของเครื่องที่เกี่ยวข้องเพิ่มเติม เพื่อสรุปเคสต่อ',
        attachments: [],
      });
    }
  }

  const pausedAt = spec.st === 'waiting' && sentAt ? sentAt + 45 * MIN : null;
  if (pausedAt && spec.a) activity.push({ id: `${id}-a5`, at: pausedAt, actor: spec.a, text: 'Changed status to Waiting for customer. SLA paused' });

  return {
    id,
    customerId: spec.c,
    securonixNo,
    departmentId: department.id,
    title: spec.t,
    policy: spec.t,
    kind: spec.k,
    severity: spec.s,
    status: spec.st,
    assignee: spec.a,
    logSource: spec.src,
    detectedAt,
    sentAt,
    closedAt,
    reopened: spec.reopened ?? 0,
    pausedMs: 0,
    pausedAt,
    mttdPausedMs: 0,
    groups: built.groups,
    syncable: built.syncable,
    rawLog: JSON.stringify(
      {
        timestamp: new Date(detectedAt).toISOString(),
        source: spec.src,
        rule: spec.t,
        src_ip: built.internalIp,
        dst_ip: built.externalIp,
        user: built.username,
        host: built.hostname,
        action: 'detected',
      },
      null,
      2,
    ),
    parsedBy: index % 3 === 0 ? 'IM2' : 'SOAR',
    aiState: spec.aiDown ? 'down' : 'ok',
    sopApplied: false,
    pdf: spec.pdfFailed ? 'failed' : 'ready',
    comments,
    activity,
    deliveries,
  };
}

export const INCIDENTS: Incident[] = SPECS.map(buildIncident);

/* IoCs from all three channels. Values match fields on the mock incidents and Violations, so the detail finds real
   events; 203.0.113.36 is the rich one, seen at four Sites. Sightings stand in for a SIEM log search on the value. */
const HR = 60 * MIN;
export const IOCS: Ioc[] = [
  {
    id: 'ioc-1', type: 'IP', value: '203.0.113.36', customerId: 'mnr', incidentId: 'INC-26-04806', by: 'กร ว.', at: NOW - 18 * MIN, channel: 'incident',
    sightings: [
      { at: NOW - 23 * MIN, customerId: 'mnr', source: 'Palo Alto', event: 'Outbound TLS to 203.0.113.36:443 from MNR-WS-0469', action: 'allowed', incidentId: 'INC-26-04806' },
      { at: NOW - 3 * HR, customerId: 'snk', source: 'Palo Alto', event: 'Outbound HTTPS 1.2 GB to 203.0.113.36 after hours', action: 'allowed', incidentId: 'INC-26-04755' },
      { at: NOW - 40 * MIN, customerId: 'tlt', source: 'Securonix', event: 'POS beacon every 60 s to 203.0.113.36', action: 'allowed', incidentId: 'INC-26-04761' },
      { at: NOW - 9 * HR, customerId: 'ppe', source: 'FortiGate', event: 'Deny outbound to 203.0.113.36:443 (C2 blocklist)', action: 'blocked', incidentId: null },
      { at: NOW - 30 * HR, customerId: 'kkf', source: 'FortiGate', event: 'Deny outbound to 203.0.113.36:8443', action: 'blocked', incidentId: null },
    ],
    impacts: [
      { id: 'imp-1', customerId: 'mnr', text: 'MNR-WS-0469 ติดต่อ C2 ต่อเนื่อง 25 นาที แยกเครื่องออกจากเครือข่ายแล้ว ยังไม่พบการส่งข้อมูลออก', by: 'กร ว.', at: NOW - 9 * MIN },
      { id: 'imp-2', customerId: 'snk', text: 'ส่งข้อมูลออก 1.2 GB ช่วง 02:00 รอลูกค้ายืนยันว่าเป็นข้อมูลอะไร', by: 'อรทัย ม.', at: NOW - 150 * MIN },
      { id: 'imp-3', customerId: 'ppe', text: 'FortiGate บล็อกได้ทั้งหมด ไม่มีผลกระทบ', by: 'ธนพล ร.', at: NOW - 8 * HR },
    ],
  },
  {
    id: 'ioc-2', type: 'Hash', value: '0e93a545b3e192b2cdf94bb5c6d8cdfedf5ede741061434f9027821282c46186', customerId: 'snk', incidentId: 'INC-26-04800', by: ME, at: NOW - 410 * MIN, channel: 'incident',
    sightings: [{ at: NOW - 22 * HR, customerId: 'kkf', source: 'Microsoft Defender', event: 'svchost32.exe quarantined on KKF-WS-0388', action: 'blocked', incidentId: null }],
    impacts: [{ id: 'imp-4', customerId: 'snk', text: 'พบไฟล์บน SNK-WS-0058 เครื่องเดียว Defender ลบแล้ว', by: ME, at: NOW - 400 * MIN }],
  },
  { id: 'ioc-3', type: 'Host', value: 'WRI-WS-0202', customerId: 'wri', incidentId: 'INC-26-04782', by: 'ภาคิน ท.', at: NOW - 280 * MIN, channel: 'incident' },
  { id: 'ioc-4', type: 'IP', value: '198.51.100.147', customerId: 'tlt', incidentId: 'INC-26-04791', by: 'อรทัย ม.', at: NOW - 610 * MIN, channel: 'incident' },
  {
    id: 'ioc-5', type: 'URL', value: 'http://203.0.113.51/login/o365.php', customerId: 'tlt', incidentId: 'INC-26-04791', by: 'อรทัย ม.', at: NOW - 600 * MIN, channel: 'manual',
    note: 'ลิงก์ในอีเมลฟิชชิ่ง ผู้ใช้คลิกแล้ว 1 คน',
  },
  { id: 'ioc-6', type: 'Email', value: 'billing@invoice-th.example.com', customerId: 'kkf', incidentId: 'INC-26-04749', by: 'ภาคิน ท.', at: NOW - 395 * MIN, channel: 'manual', note: 'ผู้ส่งอีเมลแนบ invoice_0811.docm' },
  { id: 'ioc-7', type: 'Domain', value: 'cdn-sync.example.net', customerId: null, incidentId: null, by: 'ธนพล ร.', at: NOW - 2 * 24 * HR - 35 * MIN, channel: 'manual', note: 'จาก advisory ของ ThaiCERT เฝ้าทุก Site' },
  { id: 'ioc-8', type: 'IP', value: '203.0.113.232', customerId: null, incidentId: null, by: 'ธนพล ร.', at: NOW - 3 * 24 * HR - 2 * HR, channel: 'import', file: 'cyware-weekly-49.csv', note: 'Cyware: C2 infrastructure' },
  { id: 'ioc-9', type: 'IP', value: '198.51.100.30', customerId: null, incidentId: null, by: 'ธนพล ร.', at: NOW - 3 * 24 * HR - 2 * HR, channel: 'import', file: 'cyware-weekly-49.csv', note: 'Cyware: scanner' },
  { id: 'ioc-10', type: 'Domain', value: 'files.example-share.org', customerId: null, incidentId: null, by: 'ธนพล ร.', at: NOW - 3 * 24 * HR - 2 * HR, channel: 'import', file: 'cyware-weekly-49.csv' },
  { id: 'ioc-11', type: 'Hash', value: 'a3c9e4f1b27d6508c91e3f7a4b2d8e60', customerId: null, incidentId: null, by: 'ธนพล ร.', at: NOW - 3 * 24 * HR - 2 * HR, channel: 'import', file: 'cyware-weekly-49.csv' },
  { id: 'ioc-12', type: 'IP', value: '198.51.100.165', customerId: 'kkf', incidentId: null, by: 'กร ว.', at: NOW - 26 * HR, channel: 'import', file: 'kkf-blocklist.txt' },
  { id: 'ioc-13', type: 'IP', value: '203.0.113.201', customerId: 'kkf', incidentId: null, by: 'กร ว.', at: NOW - 26 * HR, channel: 'import', file: 'kkf-blocklist.txt' },
  { id: 'ioc-14', type: 'IP', value: '2001:db8:4f1::23', customerId: 'kkf', incidentId: null, by: 'กร ว.', at: NOW - 26 * HR, channel: 'import', file: 'kkf-blocklist.txt' },
];

/* Event rate leading up to detection, for the waveform on the case summary. */
export function eventWave(id: string, bars = 56): number[] {
  const seed = id.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const r = seeded(seed);
  const peak = bars - 6 - Math.floor(r() * 8);
  return Array.from({ length: bars }, (_, i) => {
    const distance = Math.abs(i - peak);
    return Math.min(1, 0.06 + r() * 0.16 + Math.exp(-(distance * distance) / 18) * (0.55 + r() * 0.35));
  });
}

/* Cases per hour over the last 24 hours, one row per customer. */
export function hourlyLoad(customerIds: string[]): { customerId: string; hours: number[] }[] {
  const hour = new Date(NOW).getHours();
  return customerIds.map((customerId, c) => ({
    customerId,
    hours: Array.from({ length: 24 }, (_, i) => {
      const clock = (hour - 23 + i + 24) % 24;
      const r = seeded(c * 97 + clock * 13 + 3);
      const office = clock >= 8 && clock <= 19 ? 1 : 0.35;
      return Math.round((1 + r() * 4) * office + (r() > 0.88 ? 3 : 0));
    }),
  }));
}

export interface WeekPoint {
  start: number;
  counts: Record<Severity, number>;
}

export function weeklyCounts(customerIds: string[], weeks = 8): WeekPoint[] {
  const points: WeekPoint[] = [];
  const weekMs = 7 * 86400000;
  for (let i = weeks - 1; i >= 0; i--) {
    const r = seeded(i * 71 + customerIds.length * 13 + 5);
    const scale = Math.max(1, customerIds.length);
    const n = (base: number) => Math.round(base * scale * (0.6 + r() * 0.8));
    const start = new Date(NOW - i * weekMs);
    points.push({ start: start.getTime(), counts: { critical: n(1), high: n(3), medium: n(5), low: n(4) } });
  }
  return points;
}

/* Daily averages per customer for the KPI chart. */
export interface DayPoint {
  day: number;
  mttd: number;
  mttr: number;
  mttdTarget: number;
  mttrTarget: number;
}

export function trendFor(customerIds: string[], days: number): DayPoint[] {
  const picked = CUSTOMERS.filter((c) => customerIds.includes(c.id));
  const dayMs = 86400000;
  const today = new Date(NOW);
  today.setHours(0, 0, 0, 0);
  const points: DayPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    let mttd = 0;
    let mttr = 0;
    let mttdTarget = 0;
    let mttrTarget = 0;
    /* Busy days hit every customer at once, so the combined line still shows them. */
    const dayRandom = seeded(i * 53 + 7);
    const load = 1 + Math.sin(i / 2.6) * 0.16 + (dayRandom() > 0.82 ? 0.42 : 0);
    for (const customer of picked) {
      const r = seeded(i * 31 + customer.code.charCodeAt(0) * 7 + customer.code.charCodeAt(2));
      mttd += customer.kpi.mttd * load * (0.86 + r() * 0.28);
      mttr += customer.kpi.mttr * load * (0.84 + r() * 0.32);
      mttdTarget += (customer.sla.critical.mttd + customer.sla.high.mttd) / 2;
      mttrTarget += (customer.sla.critical.mttr + customer.sla.high.mttr) / 2;
    }
    const count = Math.max(1, picked.length);
    points.push({
      day: today.getTime() - i * dayMs,
      mttd: mttd / count,
      mttr: mttr / count,
      mttdTarget: mttdTarget / count,
      mttrTarget: mttrTarget / count,
    });
  }
  return points;
}

/* ---------- Violations: raw SIEM detections waiting for triage ---------- */

/* Tenant and Resource Group names as the SIEM spells them, from the Log Source list (src/sources.ts). Only groups that
   send all day: no retired POS collectors, no nightly batch. */
export const TENANTS: Record<string, { tenant: string; groups: string[] }> = {
  snk: { tenant: 'SRINAKORN LOGISTICS', groups: ['SNK-WinSec', 'SNK-Proofpoint', 'SNK-EDR'] },
  ppe: { tenant: 'PHUPHA ENERGY', groups: ['PPE-FortiGate', 'PPE-EDR'] },
  tlt: { tenant: 'TALAYTAI RETAIL', groups: ['TLT-PaloAlto', 'TLT-Proofpoint'] },
  wri: { tenant: 'WAREE INSURANCE', groups: ['WRI-AD', 'WRI-O365', 'WRI-VPN'] },
  mnr: { tenant: 'MANEERAT HOSPITAL', groups: ['MNR-PaloAlto', 'MNR-EDR', 'MNR-WinSec'] },
  kkf: { tenant: 'KLANGKHAO FOODS', groups: ['KKF-FortiGate', 'KKF-EDR'] },
};

/* A burst is one policy firing many times in a short window: one decision covers all of it. */
interface Burst {
  c: string;
  policy: string;
  threat: string;
  sev: ViolationSeverity;
  attack?: 'DDoS' | 'DoS';
  count: number;
  /* Minutes ago of the newest event, and how many minutes the burst spans. */
  ago: number;
  span: number;
  src?: 'AlienVault';
  acked?: string;
  caseIdx?: number;
  action?: 'allowed' | 'blocked';
}

const BURSTS: Burst[] = [
  { c: 'ppe', policy: 'DDoS SYN flood on edge firewall', threat: 'Volumetric DDoS', sev: 'high', attack: 'DDoS', count: 26, ago: 38, span: 42, action: 'blocked' },
  { c: 'ppe', policy: 'DDoS SYN flood on edge firewall', threat: 'Volumetric DDoS', sev: 'high', attack: 'DDoS', count: 8, ago: 560, span: 18, action: 'blocked', acked: 'ถูกบล็อกที่ edge ทั้งหมด ไม่มีผลต่อบริการ' },
  { c: 'snk', policy: 'Multiple failed logins followed by success', threat: 'Brute force', sev: 'critical', count: 3, ago: 690, span: 14, caseIdx: 1 },
  { c: 'wri', policy: 'Privileged account used outside working hours', threat: 'Privilege misuse', sev: 'critical', count: 1, ago: 488, span: 0, caseIdx: 3 },
  { c: 'tlt', policy: 'DNS tunnelling to newly registered domain', threat: 'Data exfiltration', sev: 'critical', count: 4, ago: 612, span: 25 },
  { c: 'kkf', policy: 'Office macro spawned PowerShell', threat: 'Malicious document', sev: 'high', count: 2, ago: 845, span: 3 },
  { c: 'mnr', policy: 'Impossible travel sign-in', threat: 'Account takeover', sev: 'high', count: 1, ago: 21, span: 0 },
  { c: 'snk', policy: 'Mailbox forwarding rule to external domain', threat: 'Business email compromise', sev: 'high', count: 2, ago: 9, span: 4 },
  { c: 'wri', policy: 'LSASS memory access by unsigned binary', threat: 'Credential dumping', sev: 'critical', count: 1, ago: 4, span: 0 },
  { c: 'mnr', policy: 'DoS against patient portal', threat: 'Application DoS', sev: 'medium', attack: 'DoS', count: 12, ago: 310, span: 50, acked: 'Rate limit ของ WAF ทำงานแล้ว ไม่มีผลต่อบริการ', action: 'blocked' },
  { c: 'tlt', policy: 'Port scan from internal host', threat: 'Reconnaissance', sev: 'medium', count: 7, ago: 140, span: 35 },
  { c: 'ppe', policy: 'VPN login from unusual country', threat: 'Suspicious access', sev: 'high', count: 1, ago: 950, span: 0, caseIdx: 5 },
  { c: 'kkf', policy: 'Scheduled vulnerability scan', threat: 'Authorised scanning', sev: 'low', count: 18, ago: 520, span: 55, acked: 'สแกนตามรอบของทีม IT ลูกค้าแจ้งไว้แล้ว' },
  { c: 'snk', policy: 'USB mass storage connected', threat: 'Removable media', sev: 'low', count: 5, ago: 230, span: 120 },
  { c: 'wri', policy: 'Legacy protocol authentication (NTLMv1)', threat: 'Weak authentication', sev: 'info', count: 9, ago: 400, span: 180 },
  { c: 'tlt', policy: 'POS terminal outbound to unknown IP', threat: 'Command and control', sev: 'high', count: 3, ago: 75, span: 12, src: 'AlienVault' },
  { c: 'mnr', policy: 'Ransomware canary file modified', threat: 'Ransomware', sev: 'critical', count: 1, ago: 13, span: 0, src: 'AlienVault' },
  { c: 'ppe', policy: 'SCADA protocol from IT network', threat: 'Lateral movement', sev: 'high', count: 2, ago: 560, span: 8, src: 'AlienVault', acked: 'วิศวกรทดสอบระบบตามใบงานที่ลูกค้าอนุมัติ' },
  { c: 'kkf', policy: 'Disabled account sign-in attempt', threat: 'Suspicious access', sev: 'low', count: 4, ago: 180, span: 90, acked: 'บัญชีของพนักงานที่ลาออก ลูกค้ายืนยันว่าปิดแล้ว' },
  { c: 'snk', policy: 'Defender real-time protection turned off', threat: 'Defense evasion', sev: 'medium', count: 1, ago: 52, span: 0 },
  { c: 'wri', policy: 'Large file upload to personal cloud', threat: 'Data exfiltration', sev: 'medium', count: 2, ago: 265, span: 30 },
  { c: 'tlt', policy: 'Certificate expiring on web gateway', threat: 'Hygiene', sev: 'info', count: 1, ago: 720, span: 0, acked: 'แจ้งทีมลูกค้าแล้ว ต่ออายุภายในสัปดาห์นี้' },
];

const VIOLATION_ACCOUNTS = ['s.kittipong', 'n.warisa', 'p.chaiwat', 'a.supansa', 't.anucha', 'k.pimchanok', 'svc_backup', 'admin.local'];

function buildViolation(b: Burst, bi: number, k: number, at: number, r: () => number): Violation {
  const n = (a: number, z: number) => Math.floor(r() * (z - a + 1)) + a;
  const t = TENANTS[b.c];
  const id = b.src === 'AlienVault' ? `av-${(bi * 131 + k * 17).toString(16).padStart(4, '0')}-${n(4096, 65535).toString(16)}` : `${n(1000000, 9999999)}${String(bi).padStart(2, '0')}${k}`;
  const inbound = b.attack !== undefined || b.policy.includes('login') || b.policy.includes('sign-in');
  const external = r() > 0.5 ? `203.0.113.${n(2, 250)}` : `198.51.100.${n(2, 250)}`;
  const internal = `10.${n(10, 60)}.${n(1, 40)}.${n(2, 250)}`;
  const account = b.attack ? null : VIOLATION_ACCOUNTS[n(0, VIOLATION_ACCOUNTS.length - 1)];
  const sourceIp = inbound ? external : internal;
  const destination = inbound ? internal : external;
  const resourceGroup = t.groups[n(0, t.groups.length - 1)];
  const action = b.action ?? (r() > 0.6 ? 'blocked' : 'allowed');
  return {
    id,
    source: b.src ?? 'Securonix',
    customerId: b.c,
    tenant: t.tenant,
    resourceGroup,
    policy: b.policy,
    threat: b.threat,
    severity: b.sev,
    attack: b.attack ?? 'Other',
    account,
    sourceIp,
    destination,
    deviceAction: b.attack || b.src ? action : null,
    at,
    ack: b.acked ? { by: ANALYSTS[(bi + 1) % ANALYSTS.length], at: at + n(4, 40) * MIN, note: b.acked } : null,
    caseId: b.caseIdx !== undefined ? `INC-26-${String(4812 - b.caseIdx * 3).padStart(5, '0')}` : null,
    raw: {
      eventid: id,
      tenantname: t.tenant,
      resourcegroupname: resourceGroup,
      policyname: b.policy,
      threatname: b.threat,
      categoryseverity: b.sev === 'info' ? 'Info' : b.sev[0].toUpperCase() + b.sev.slice(1),
      accountname: account ?? '',
      sourceaddress: sourceIp,
      destinationaddress: destination,
      destinationport: String(inbound ? [443, 22, 3389, 80][n(0, 3)] : [53, 443, 8443, 4444][n(0, 3)]),
      deviceaction: action,
      deviceeventcategory: b.attack ? 'Network' : 'Endpoint',
      eventtime: new Date(at).toISOString(),
      rg_vendor: resourceGroup.split('-')[1] ?? 'Unknown',
      baseeventcount: String(n(1, 40)),
    },
  };
}

export const VIOLATIONS: Violation[] = BURSTS.flatMap((b, bi) => {
  const r = seeded(bi * 53 + 7);
  return Array.from({ length: b.count }, (_, k) => {
    const offset = b.count === 1 ? 0 : (b.span * k) / (b.count - 1);
    return buildViolation(b, bi, k, NOW - (b.ago + offset) * MIN - Math.floor(r() * 50_000), r);
  });
}).sort((a, z) => z.at - a.at);

/* New detections keep arriving while the page is open; each call gives the next one. */
let incomingSeq = 0;
export function nextViolation(): Violation {
  const pool = BURSTS.filter((b) => !b.acked && !b.caseIdx);
  const b = pool[incomingSeq % pool.length];
  const r = seeded(9000 + incomingSeq);
  incomingSeq += 1;
  return buildViolation(b, BURSTS.indexOf(b), 100 + incomingSeq, Date.now(), r);
}

const VIOLATION_KIND: Record<string, SopKind> = {
  'Brute force': 'auth',
  'Account takeover': 'auth',
  'Suspicious access': 'auth',
  'Privilege misuse': 'priv',
  'Credential dumping': 'priv',
  'Malicious document': 'malware',
  Ransomware: 'malware',
  'Business email compromise': 'phish',
};

/* One case for one or more violations of the same customer. The case keeps the first violation's time,
   so MTTD counts from when the SIEM saw it, not from when someone opened the case. */
export function incidentFromViolations(list: Violation[], customer: Customer, by: string, id: string): Incident {
  const first = [...list].sort((a, z) => a.at - z.at)[0];
  const top = list.reduce<ViolationSeverity>((best, v) => (SEV_RANK[v.severity] < SEV_RANK[best] ? v.severity : best), 'info');
  const template = INCIDENTS[0];
  const title = `${first.policy} - ${first.threat}`;
  const source = first.source === 'AlienVault' ? 'AlienVault' : 'Securonix';
  const values: Record<string, string | null> = {
    rule_name: title,
    log_source: source,
    violation_id: list.map((v) => v.id).join(', '),
    event_count: String(list.length),
    src_ip: first.sourceIp,
    dst_ip: first.destination,
    username: first.account,
    category: null,
  };
  const now = Date.now();
  return {
    ...template,
    id,
    customerId: customer.id,
    departmentId: customer.departments[0].id,
    title,
    policy: first.policy,
    kind: VIOLATION_KIND[first.threat] ?? (first.attack === 'Other' ? 'policy' : 'network'),
    severity: top === 'info' ? 'low' : top,
    status: 'new',
    assignee: by,
    logSource: source,
    securonixNo: null,
    detectedAt: first.at,
    sentAt: null,
    closedAt: null,
    reopened: 0,
    pausedMs: 0,
    pausedAt: null,
    mttdPausedMs: 0,
    pdf: 'ready',
    groups: template.groups.map((g) => ({ ...g, items: g.items.map((f) => ({ ...f, value: f.key in values ? values[f.key] : null })) })),
    syncable: {},
    rawLog: JSON.stringify(first.raw, null, 2),
    comments: [],
    deliveries: [],
    activity: [{ id: `${id}-a0`, at: now, actor: by, text: `Opened incident from ${plural(list.length, 'violation')} for ${first.tenant}` }],
  };
}

const SEV_RANK: Record<ViolationSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
/* ---------- Customer connections and device actions (IM-35 … IM-38) ---------- */

const CONN_DAY = 24 * HR;
/* Secrets are never kept: only the last 4 characters, to tell two tokens apart. */
export const CONNECTIONS: import('./types').Connection[] = [
  {
    id: 'conn-snk-s1', customerId: 'snk', kind: 's1', name: 'SentinelOne ศรีนคร', url: 'https://srinakorn.sentinelone.net', auth: 'token', clientId: '',
    secretHint: 'f3a9', secretSetAt: NOW - 41 * CONN_DAY, secretSetBy: 'นิดา ส.', secretExpiresAt: NOW + 139 * CONN_DAY,
    isolate: true, matchField: 'hostname', blockField: 'sha256',
    lastTest: { at: NOW - 2 * HR, by: 'อรทัย ม.', result: 'ok', text: 'SentinelOne answered with Management API v2.1.' },
    updatedAt: NOW - 41 * CONN_DAY, updatedBy: 'นิดา ส.',
  },
  {
    id: 'conn-snk-cs', customerId: 'snk', kind: 'crowdsec', name: 'CrowdSec Edge', url: 'https://crowdsec.srinakorn.example:8080', auth: 'token', clientId: '',
    secretHint: '7c21', secretSetAt: NOW - 20 * CONN_DAY, secretSetBy: 'นิดา ส.', secretExpiresAt: null,
    isolate: false, matchField: 'hostname', blockField: 'src_ip',
    lastTest: { at: NOW - CONN_DAY, by: 'นิดา ส.', result: 'ok', text: 'CrowdSec answered with Local API v1.' },
    updatedAt: NOW - 20 * CONN_DAY, updatedBy: 'นิดา ส.',
  },
  {
    id: 'conn-ppe-s1', customerId: 'ppe', kind: 's1', name: 'SentinelOne ภูผา', url: 'https://phupha.sentinelone.net', auth: 'token', clientId: '',
    secretHint: '0b5e', secretSetAt: NOW - 183 * CONN_DAY, secretSetBy: 'นิดา ส.', secretExpiresAt: NOW - 3 * CONN_DAY,
    isolate: true, matchField: 'hostname', blockField: 'sha256',
    lastTest: { at: NOW - 5 * HR, by: 'อรทัย ม.', result: 'expired', text: '401 Unauthorized: the API token has expired. Replace it to use this connection.' },
    updatedAt: NOW - 183 * CONN_DAY, updatedBy: 'นิดา ส.',
  },
  {
    id: 'conn-wri-rest', customerId: 'wri', kind: 'rest', name: 'Waree SOAR gateway', url: 'https://soar.waree.example/api/v1', auth: 'oauth', clientId: 'im2-soc-waree',
    secretHint: 'K2pd', secretSetAt: NOW - 64 * CONN_DAY, secretSetBy: 'นิดา ส.', secretExpiresAt: NOW + 301 * CONN_DAY,
    isolate: true, matchField: 'ip', blockField: 'username',
    lastTest: { at: NOW - 9 * HR, by: 'นิดา ส.', result: 'ok', text: 'Other (REST API) answered with Generic REST.' },
    updatedAt: NOW - 12 * CONN_DAY, updatedBy: 'นิดา ส.',
  },
  {
    id: 'conn-mnr-cs', customerId: 'mnr', kind: 'crowdsec', name: 'CrowdSec โรงพยาบาล', url: 'https://crowdsec.maneerat.invalid:8080', auth: 'token', clientId: '',
    secretHint: '91de', secretSetAt: NOW - 6 * CONN_DAY, secretSetBy: 'นิดา ส.', secretExpiresAt: null,
    isolate: false, matchField: 'hostname', blockField: 'src_ip',
    lastTest: { at: NOW - 6 * CONN_DAY, by: 'นิดา ส.', result: 'unreachable', text: 'No answer from crowdsec.maneerat.invalid after 10 s. Check the URL and that the customer allows IM2\'s address.' },
    updatedAt: NOW - 6 * CONN_DAY, updatedBy: 'นิดา ส.',
  },
];

/* The oldest incident with a host for the customer, so the commands below happen after it was opened. */
const hostIn = (customerId: string) => {
  const inc = INCIDENTS.filter((i) => i.customerId === customerId && i.groups.some((g) => g.items.some((f) => f.key === 'hostname' && f.value))).sort((a, b) => a.detectedAt - b.detectedAt)[0];
  const det = inc?.detectedAt ?? NOW - 3 * CONN_DAY;
  /* A moment part of the way from when the incident was opened to now. */
  const when = (share: number) => Math.round(det + (NOW - det) * share);
  return { id: inc?.id ?? null, host: inc?.groups.flatMap((g) => g.items).find((f) => f.key === 'hostname')?.value ?? `${customerId.toUpperCase()}-WS-0101`, when };
};
const SNK_HOST = hostIn('snk');
const PPE_HOST = hostIn('ppe');

/* Newest first, as the log shows it. */
export const DEVICE_LOG: import('./types').DeviceLogEntry[] = [
  {
    id: 'dl-6', at: SNK_HOST.when(0.8), customerId: 'snk', incidentId: SNK_HOST.id, connectionId: 'conn-snk-s1', connectionName: 'SentinelOne ศรีนคร', kind: 'isolate',
    target: SNK_HOST.host, targetId: null, by: 'อรทัย ม.', state: 'done', detail: 'SentinelOne reports the device is isolated from the network.', doneAt: SNK_HOST.when(0.8) + 4000,
  },
  {
    id: 'dl-5', at: PPE_HOST.when(0.6), customerId: 'ppe', incidentId: PPE_HOST.id, connectionId: 'conn-ppe-s1', connectionName: 'SentinelOne ภูผา', kind: 'isolate',
    target: PPE_HOST.host, targetId: null, by: 'อรทัย ม.', state: 'failed', detail: '401 Unauthorized: the API token has expired. Replace it to use this connection.', doneAt: PPE_HOST.when(0.6) + 3000,
  },
  {
    id: 'dl-4', at: PPE_HOST.when(0.6) + 60_000, customerId: 'ppe', incidentId: null, connectionId: 'conn-ppe-s1', connectionName: 'SentinelOne ภูผา', kind: 'test',
    target: null, targetId: null, by: 'อรทัย ม.', state: 'failed', detail: '401 Unauthorized: the API token has expired. Replace it to use this connection.', doneAt: PPE_HOST.when(0.6) + 60_000,
  },
  {
    id: 'dl-3', at: SNK_HOST.when(0.5), customerId: 'snk', incidentId: SNK_HOST.id, connectionId: 'conn-snk-s1', connectionName: 'SentinelOne ศรีนคร', kind: 'isolate',
    target: 'PPE-WS-0311', targetId: null, by: 'ธนพล ร.', state: 'refused',
    detail: 'PPE-WS-0311 belongs to ภูผา พลังงาน. Commands can only go to devices of this incident\'s customer, ศรีนคร โลจิสติกส์.', doneAt: SNK_HOST.when(0.5),
  },
  {
    id: 'dl-2', at: SNK_HOST.when(0.3), customerId: 'snk', incidentId: SNK_HOST.id, connectionId: 'conn-snk-s1', connectionName: 'SentinelOne ศรีนคร', kind: 'isolate',
    target: SNK_HOST.host, targetId: null, by: 'กร ว.', state: 'refused', detail: 'Your account does not have Edit permission for Device actions.', doneAt: SNK_HOST.when(0.3),
  },
  {
    id: 'dl-1', at: NOW - 20 * CONN_DAY, customerId: 'snk', incidentId: null, connectionId: 'conn-snk-cs', connectionName: 'CrowdSec Edge', kind: 'connection',
    target: null, targetId: null, by: 'นิดา ส.', state: 'done', detail: 'Added CrowdSec connection · Token ending ••••7c21', doneAt: NOW - 20 * CONN_DAY,
  },
  {
    id: 'dl-0', at: NOW - 41 * CONN_DAY, customerId: 'snk', incidentId: null, connectionId: 'conn-snk-s1', connectionName: 'SentinelOne ศรีนคร', kind: 'connection',
    target: null, targetId: null, by: 'นิดา ส.', state: 'done', detail: 'Added SentinelOne connection · Token ending ••••f3a9', doneAt: NOW - 41 * CONN_DAY,
  },
];

/* The same commands, as the incident timelines tell them. */
for (const e of DEVICE_LOG) {
  const inc = e.incidentId ? INCIDENTS.find((i) => i.id === e.incidentId) : undefined;
  if (!inc || e.kind === 'connection' || e.kind === 'test') continue;
  const verb = e.kind === 'isolate' ? 'Isolate device' : e.kind === 'release' ? 'Release device' : 'Block';
  if (e.state === 'refused') inc.activity.push({ id: `${inc.id}-${e.id}`, at: e.at, actor: e.by, text: `${verb} ${e.target}: refused. ${e.detail}` });
  else {
    inc.activity.push({ id: `${inc.id}-${e.id}-a`, at: e.at, actor: e.by, text: `${verb} ${e.target} requested via ${e.connectionName}` });
    inc.activity.push({ id: `${inc.id}-${e.id}-b`, at: e.doneAt ?? e.at, actor: 'System', text: `${verb} ${e.target}: ${e.state}. ${e.detail}` });
  }
}
