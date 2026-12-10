import { slaOf } from './lib';
import { CUSTOMERS, INCIDENTS } from './mock';
import { issueDueAt, issueOverdue, periodLabel, REPORT_ISSUES, REPORT_PLANS } from './reports';
import { SENDS } from './sends';
import type {
  AccessLevel,
  Account,
  AccountRole,
  AccountSession,
  AuthEvent,
  AuthEventKind,
  Comment,
  Incident,
  Notice,
  NoticeKind,
  NoticePrefs,
  ResourceId,
  RoleSide,
  SignInPolicy,
} from './types';

/* Accounts, roles, the sign-in log and notifications (round 6). Fixes from the old system (soc-dashboard A1–A4, ภ1–ภ2):
   - a level per area instead of loose View/Edit/Delete boxes, so a role cannot hold Edit without View;
   - "admin" is a role like any other with every area at จัดการ, never a name the code checks;
   - customers are picked from the customer list, never typed, and a customer role must name at least one;
   - Keycloak locks an account after wrong passwords or codes, and an admin can unlock it from IM2;
   - a person who leaves is suspended, not deleted, so their name on old cases still reads;
   - notifications reach only people who can see the customer. */

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/* ---------- Areas and levels ---------- */

export const LEVELS: AccessLevel[] = ['none', 'view', 'edit', 'manage'];
export const LEVEL_LABEL: Record<AccessLevel, string> = { none: 'ไม่เห็น', view: 'ดู', edit: 'แก้ไข', manage: 'จัดการ' };

/* Thai runs its words together, but an English area name inside a Thai sentence needs a space on the side that touches Thai. */
export const spaced = (name: string) => `${/^[A-Za-z]/.test(name) ? ' ' : ''}${name}${/[A-Za-z]$/.test(name) ? ' ' : ''}`;
const RANK: Record<AccessLevel, number> = { none: 0, view: 1, edit: 2, manage: 3 };
export const atLeast = (have: AccessLevel, need: AccessLevel) => RANK[have] >= RANK[need];

export interface ResourceDef {
  id: ResourceId;
  label: string;
  /* The sidebar group, so the role editor reads in the same order as the menu. */
  group: 'ทำงาน' | 'เฝ้าระวัง' | 'ส่งถึงลูกค้า' | 'ตั้งค่า';
  /* The levels this area has, lowest first. Not every area has every level: SLA can only be seen. */
  levels: AccessLevel[];
  /* What each level adds to the one below, in an analyst's words. */
  adds: Partial<Record<AccessLevel, string>>;
  /* The most a customer role can have here ('none': SOC only), and what it means for customer staff. */
  customerMax: AccessLevel;
  customerAdds?: Partial<Record<AccessLevel, string>>;
  /* The data is cut to the account's customers. */
  scoped: boolean;
}

export const RESOURCES: ResourceDef[] = [
  {
    id: 'cases',
    label: 'เคส',
    group: 'ทำงาน',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: {
      view: 'อ่านเคส ตัวบ่งชี้ สนทนา และไทม์ไลน์ ในหน้างานและเคส และ Export',
      edit: 'รับงาน เปลี่ยนสถานะ ตอบลูกค้า ส่งเมลแจ้งเหตุ และปิดเคส',
      manage: 'เพิ่มและนำเข้า Incident และเปิดเคสใหม่ (Re-Open)',
    },
    customerMax: 'edit',
    customerAdds: { view: 'อ่านเคสของลูกค้าตัวเอง ยกเว้นบันทึกภายใน SOC และ Export', edit: 'ตอบในเคสและแนบไฟล์' },
    scoped: true,
  },
  {
    id: 'violations',
    label: 'Violations',
    group: 'ทำงาน',
    levels: ['none', 'view', 'edit'],
    adds: { view: 'ดูคิว Violations และ Alarm', edit: 'Ack และเปิดเคสจาก Violation' },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'ioc',
    label: 'IoC',
    group: 'ทำงาน',
    levels: ['none', 'view', 'edit'],
    adds: { view: 'ดูรายการ IoC', edit: 'เพิ่มและลบ IoC และส่ง Isolate จากเคส' },
    customerMax: 'none',
    scoped: false,
  },
  {
    id: 'sla',
    label: 'SLA และ KPI',
    group: 'เฝ้าระวัง',
    levels: ['none', 'view'],
    adds: { view: 'ดู SLA, MTTD, MTTR และแนวโน้มเคส' },
    customerMax: 'view',
    customerAdds: { view: 'ดู SLA และแนวโน้มเคสของลูกค้าตัวเอง' },
    scoped: true,
  },
  {
    id: 'sources',
    label: 'Log Source',
    group: 'เฝ้าระวัง',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: {
      view: 'ดูสถานะ source และ EPS',
      edit: 'เพิ่มและแก้ source ผูก resource group และบันทึกว่าแจ้งลูกค้าแล้ว',
      manage: 'ลบ source และตั้งเกณฑ์หยุดส่ง',
    },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'flow',
    label: 'Flow Status',
    group: 'เฝ้าระวัง',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: {
      view: 'ดูสถานะช่องทางรับ event และ alert ที่ค้าง',
      edit: 'ลองใหม่ เปิดเคส หรือปล่อย alert ที่ค้าง และสั่งดึงทันที',
      manage: 'เปิดปิดช่องทาง และเปลี่ยนกุญแจของช่องทาง',
    },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'deliveries',
    label: 'ประวัติการส่ง',
    group: 'ส่งถึงลูกค้า',
    levels: ['none', 'view', 'edit'],
    adds: { view: 'ดูทุกการส่งเมลถึงลูกค้า', edit: 'ปล่อยหรือไม่ส่งเมลที่รอตรวจ ส่งใหม่ และยืนยันว่าลูกค้าได้รับ' },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'templates',
    label: 'Template',
    group: 'ส่งถึงลูกค้า',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: { view: 'ดู template เมลและรายงาน', edit: 'สร้างและแก้ template', manage: 'ลบ template และแก้กติกาการเลือก template' },
    customerMax: 'none',
    scoped: false,
  },
  {
    id: 'reports',
    label: 'รายงาน',
    group: 'ส่งถึงลูกค้า',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: { view: 'ดูฉบับรายงานและแผนรายงาน', edit: 'เขียน ตรวจ และส่งฉบับรายงาน', manage: 'ตั้งแผนรายงานของลูกค้า' },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'senders',
    label: 'ผู้ส่งเมล',
    group: 'ส่งถึงลูกค้า',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: { view: 'ดูผู้ส่งเมลและผลทดสอบ', edit: 'ทดสอบการเชื่อมต่อ', manage: 'เพิ่ม แก้ และลบผู้ส่ง และเปลี่ยนรหัสผ่านหรือ secret' },
    customerMax: 'none',
    scoped: false,
  },
  {
    id: 'customers',
    label: 'ลูกค้า',
    group: 'ตั้งค่า',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: { view: 'ดูการตั้งค่าลูกค้า', edit: 'แก้หน่วยงาน ผู้รับ SLA และการส่งเคส', manage: 'เพิ่มและลบลูกค้า' },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'policy',
    label: 'Auto Incident Policy',
    group: 'ตั้งค่า',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: { view: 'ดูกฎ Auto Incident Policy', edit: 'ตั้งและแก้กฎ', manage: 'ลบกฎ' },
    customerMax: 'none',
    scoped: true,
  },
  {
    id: 'accounts',
    label: 'บัญชีและสิทธิ์',
    group: 'ตั้งค่า',
    levels: ['none', 'view', 'edit', 'manage'],
    adds: {
      view: 'ดูผู้ใช้ บทบาท และบันทึกการเข้าสู่ระบบ',
      edit: 'เชิญ ระงับ ปลดล็อก รีเซ็ต 2FA และเปลี่ยนบทบาทหรือลูกค้าของผู้ใช้',
      manage: 'สร้าง แก้ และลบบทบาท และให้คนอื่นจัดการบัญชีได้',
    },
    customerMax: 'none',
    scoped: false,
  },
  {
    id: 'admin',
    label: 'Admin Console',
    group: 'ตั้งค่า',
    levels: ['none', 'view', 'manage'],
    adds: { view: 'ดูสถานะระบบ การเชื่อมต่อ การแจ้งทีม กุญแจของระบบอื่น และบันทึกการเปลี่ยนแปลง', manage: 'ตั้งการเชื่อมต่อและเส้นทางแจ้งทีม ออก หมุน และยกเลิกกุญแจให้ระบบอื่น' },
    customerMax: 'none',
    scoped: false,
  },
];

export const resourceOf = (id: ResourceId) => RESOURCES.find((r) => r.id === id) as ResourceDef;

/* Which area each route belongs to. A route that is not listed is open to everyone signed in (บัญชีของฉัน). */
export const PAGE_RESOURCE: Record<string, ResourceId> = {
  work: 'cases',
  cases: 'cases',
  case: 'cases',
  violations: 'violations',
  ioc: 'ioc',
  sla: 'sla',
  sources: 'sources',
  flow: 'flow',
  deliveries: 'deliveries',
  templates: 'templates',
  reports: 'reports',
  senders: 'senders',
  customers: 'customers',
  policy: 'policy',
  accounts: 'accounts',
  admin: 'admin',
};

export const levelIn = (role: AccountRole | undefined, resource: ResourceId): AccessLevel => role?.grants[resource] ?? 'none';

/* Where a role lands after signing in, or when it opens a page it does not reach: the first menu it can see. */
const HOMES: { to: string; label: string }[] = [
  { to: 'work', label: 'งาน' },
  { to: 'violations', label: 'Violations' },
  { to: 'sla', label: 'SLA และ KPI' },
  { to: 'sources', label: 'Log Source' },
  { to: 'deliveries', label: 'ประวัติการส่ง' },
  { to: 'reports', label: 'รายงาน' },
  { to: 'customers', label: 'ลูกค้า' },
  { to: 'accounts', label: 'บัญชีและสิทธิ์' },
  { to: 'admin', label: 'Admin Console' },
];
export const homeFor = (can: (resource: ResourceId, level?: AccessLevel) => boolean) => HOMES.find((h) => can(PAGE_RESOURCE[h.to])) ?? null;

/* The levels a role of this side may hold in an area. */
export function levelsFor(resource: ResourceId, side: RoleSide): AccessLevel[] {
  const def = resourceOf(resource);
  return side === 'soc' ? def.levels : def.levels.filter((l) => atLeast(def.customerMax, l));
}

/* Brings every grant inside what its area and the role's side allow, e.g. after a role is switched to customer. */
export function fitGrants(grants: Record<ResourceId, AccessLevel>, side: RoleSide): Record<ResourceId, AccessLevel> {
  const out = { ...grants };
  for (const def of RESOURCES) {
    const allowed = levelsFor(def.id, side);
    while (!allowed.includes(out[def.id])) out[def.id] = LEVELS[RANK[out[def.id]] - 1];
  }
  return out;
}

/* Why a role cannot be saved, in words; empty when it can. */
export function roleProblems(role: AccountRole, roles: AccountRole[]): string[] {
  const out: string[] = [];
  const name = role.name.trim();
  if (!name) out.push('ตั้งชื่อบทบาท');
  else if (roles.some((r) => r.id !== role.id && r.name.trim().toLowerCase() === name.toLowerCase())) out.push(`มีบทบาทชื่อ “${name}” แล้ว`);
  if (RESOURCES.every((def) => role.grants[def.id] === 'none')) out.push('บทบาทต้องเห็นอย่างน้อยหนึ่งเมนู');
  for (const def of RESOURCES) {
    if (!levelsFor(def.id, role.side).includes(role.grants[def.id])) out.push(`${def.label} ให้ระดับ “${LEVEL_LABEL[role.grants[def.id]]}” กับบทบาท${role.side === 'customer' ? 'ของลูกค้า' : ''}นี้ไม่ได้`);
  }
  return out;
}

/* Every area at full: the admin role. Used to make sure somebody can still manage accounts. */
export const canManageAccounts = (role: AccountRole | undefined) => atLeast(levelIn(role, 'accounts'), 'manage');

/* ---------- Roles ---------- */

const grants = (g: Partial<Record<ResourceId, AccessLevel>>): Record<ResourceId, AccessLevel> =>
  Object.fromEntries(RESOURCES.map((r) => [r.id, g[r.id] ?? 'none'])) as Record<ResourceId, AccessLevel>;

export const ROLES: AccountRole[] = [
  {
    id: 'admin',
    name: 'ผู้ดูแลระบบ',
    description: 'ทุกเมนูทุกระดับ รวมบัญชีและสิทธิ์ และ Admin Console',
    side: 'soc',
    builtIn: true,
    grants: grants(Object.fromEntries(RESOURCES.map((r) => [r.id, r.levels[r.levels.length - 1]]))),
    updatedAt: NOW - 400 * DAY,
    updatedBy: 'ระบบ',
  },
  {
    id: 'lead',
    name: 'หัวหน้ากะ',
    description: 'ทำงานทุกเมนู ตั้งกฎ Policy แผนรายงาน และ Log Source ดูผู้ใช้และบันทึกการเข้าสู่ระบบ',
    side: 'soc',
    builtIn: true,
    grants: grants({
      cases: 'manage',
      violations: 'edit',
      ioc: 'edit',
      sla: 'view',
      sources: 'manage',
      flow: 'manage',
      deliveries: 'edit',
      templates: 'manage',
      reports: 'manage',
      senders: 'edit',
      customers: 'edit',
      policy: 'manage',
      accounts: 'view',
    }),
    updatedAt: NOW - 400 * DAY,
    updatedBy: 'ระบบ',
  },
  {
    id: 'analyst',
    name: 'SOC analyst',
    description: 'ทำงานเคส Violations IoC รายงาน และการส่งถึงลูกค้า ดูการตั้งค่าได้แต่แก้ไม่ได้',
    side: 'soc',
    builtIn: true,
    grants: grants({
      cases: 'edit',
      violations: 'edit',
      ioc: 'edit',
      sla: 'view',
      sources: 'edit',
      flow: 'edit',
      deliveries: 'edit',
      templates: 'view',
      reports: 'edit',
      senders: 'view',
      customers: 'view',
      policy: 'view',
    }),
    updatedAt: NOW - 400 * DAY,
    updatedBy: 'ระบบ',
  },
  {
    id: 'auditor',
    name: 'ผู้ตรวจสอบ',
    description: 'ดูทุกเมนูแต่แก้ไม่ได้ ใช้ตรวจการทำงานและบันทึกการเข้าสู่ระบบ',
    side: 'soc',
    builtIn: false,
    grants: grants({
      cases: 'view',
      violations: 'view',
      ioc: 'view',
      sla: 'view',
      sources: 'view',
      flow: 'view',
      deliveries: 'view',
      templates: 'view',
      reports: 'view',
      senders: 'view',
      customers: 'view',
      policy: 'view',
      accounts: 'view',
      admin: 'view',
    }),
    updatedAt: NOW - 30 * DAY,
    updatedBy: 'นิดา ส.',
  },
  {
    id: 'customer',
    name: 'ลูกค้า',
    description: 'อ่านเคสของลูกค้าตัวเอง ตอบในเคส แนบไฟล์ และดู SLA',
    side: 'customer',
    builtIn: true,
    grants: grants({ cases: 'edit', sla: 'view' }),
    updatedAt: NOW - 400 * DAY,
    updatedBy: 'ระบบ',
  },
  {
    id: 'customer-exec',
    name: 'ผู้บริหารลูกค้า',
    description: 'อ่านเคสและ SLA ของลูกค้าตัวเองอย่างเดียว',
    side: 'customer',
    builtIn: false,
    grants: grants({ cases: 'view', sla: 'view' }),
    updatedAt: NOW - 12 * DAY,
    updatedBy: 'นิดา ส.',
  },
];

export const ROLE_SIDE_LABEL: Record<RoleSide, string> = { soc: 'ทีม SOC', customer: 'ลูกค้า' };

/* ---------- Accounts ---------- */

const OFFICE = 'Chrome · Windows 11';

export const ACCOUNTS: Account[] = [
  {
    id: 'a-nida',
    name: 'นิดา สุขใจ',
    short: 'นิดา ส.',
    email: 'nida.s@im2.example',
    title: 'SOC L2',
    roleId: 'admin',
    customers: null,
    status: 'active',
    createdAt: NOW - 400 * DAY,
    createdBy: 'ระบบ',
    twoFactorSince: NOW - 400 * DAY,
    passwordChangedAt: NOW - 61 * DAY,
    lastSignIn: { at: NOW - 3.2 * HOUR, ip: '10.20.1.15', device: OFFICE },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    id: 'a-orathai',
    name: 'อรทัย มณีวงศ์',
    short: 'อรทัย ม.',
    email: 'orathai.m@im2.example',
    title: 'หัวหน้ากะ',
    roleId: 'lead',
    customers: null,
    status: 'active',
    createdAt: NOW - 380 * DAY,
    createdBy: 'นิดา ส.',
    twoFactorSince: NOW - 380 * DAY,
    passwordChangedAt: NOW - 140 * DAY,
    lastSignIn: { at: NOW - 2 * HOUR, ip: '10.30.4.8', device: 'Chrome · macOS' },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    id: 'a-korn',
    name: 'กร วงศ์ใหญ่',
    short: 'กร ว.',
    email: 'korn.w@im2.example',
    title: 'SOC L1',
    roleId: 'analyst',
    customers: null,
    status: 'active',
    createdAt: NOW - 300 * DAY,
    createdBy: 'นิดา ส.',
    twoFactorSince: NOW - 300 * DAY,
    passwordChangedAt: NOW - 12 * DAY,
    lastSignIn: { at: NOW - 5 * HOUR, ip: '10.20.1.22', device: 'Edge · Windows 11' },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    /* Five wrong passwords a few minutes ago from a network outside the SOC: locked, and the admins are told. */
    id: 'a-pakin',
    name: 'ภาคิน ทองดี',
    short: 'ภาคิน ท.',
    email: 'pakin.t@im2.example',
    title: 'SOC L1',
    roleId: 'analyst',
    customers: null,
    status: 'active',
    createdAt: NOW - 210 * DAY,
    createdBy: 'อรทัย ม.',
    twoFactorSince: NOW - 210 * DAY,
    passwordChangedAt: NOW - 210 * DAY,
    lastSignIn: { at: NOW - 1.4 * DAY, ip: '10.20.1.31', device: OFFICE },
    failedSignIns: 5,
    lockedUntil: NOW + 11 * MIN,
  },
  {
    /* Works two customers only: he sees their cases and nobody else's. */
    id: 'a-thanaphon',
    name: 'ธนพล รักษ์ไทย',
    short: 'ธนพล ร.',
    email: 'thanaphon.r@im2.example',
    title: 'SOC L2',
    roleId: 'analyst',
    customers: ['mnr', 'tlt'],
    status: 'active',
    createdAt: NOW - 260 * DAY,
    createdBy: 'นิดา ส.',
    twoFactorSince: NOW - 260 * DAY,
    passwordChangedAt: NOW - 95 * DAY,
    lastSignIn: { at: NOW - 6 * HOUR, ip: '10.20.1.40', device: OFFICE },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    id: 'a-somsak',
    name: 'สมศักดิ์ ประเสริฐ',
    short: 'สมศักดิ์ ป.',
    email: 'somsak.p@im2.example',
    title: 'ผู้ตรวจสอบภายใน',
    roleId: 'auditor',
    customers: null,
    status: 'active',
    createdAt: NOW - 30 * DAY,
    createdBy: 'นิดา ส.',
    invite: { sentAt: NOW - 30 * DAY, expiresAt: NOW - 27 * DAY, by: 'นิดา ส.' },
    twoFactorSince: NOW - 29 * DAY,
    passwordChangedAt: NOW - 29 * DAY,
    lastSignIn: { at: NOW - 9 * DAY - 3 * HOUR, ip: '10.20.1.77', device: 'Edge · Windows 11' },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    /* Has not signed in for more than 90 days: a review finds it. */
    id: 'a-kittipong',
    name: 'กิตติพงษ์ แสงทอง',
    short: 'กิตติพงษ์ ส.',
    email: 'kittipong.s@im2.example',
    title: 'หัวหน้ากะ',
    roleId: 'lead',
    customers: null,
    status: 'active',
    createdAt: NOW - 390 * DAY,
    createdBy: 'นิดา ส.',
    twoFactorSince: NOW - 390 * DAY,
    passwordChangedAt: NOW - 390 * DAY,
    lastSignIn: { at: NOW - 97 * DAY, ip: '10.30.4.12', device: 'Firefox · Ubuntu' },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    id: 'a-jenjira',
    name: 'เจนจิรา กิตติกุล',
    short: 'เจนจิรา ก.',
    email: 'jenjira.k@im2.example',
    title: 'SOC L1',
    roleId: 'analyst',
    customers: null,
    status: 'invited',
    createdAt: NOW - 46 * HOUR,
    createdBy: 'อรทัย ม.',
    invite: { sentAt: NOW - 46 * HOUR, expiresAt: NOW + 26 * HOUR, by: 'อรทัย ม.' },
    twoFactorSince: null,
    passwordChangedAt: null,
    lastSignIn: null,
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    /* Left the team. Suspended, not deleted, so her name on old cases and logs still reads. */
    id: 'a-chonthicha',
    name: 'ชลธิชา วงศ์สวัสดิ์',
    short: 'ชลธิชา ว.',
    email: 'chonthicha.w@im2.example',
    title: 'SOC L1',
    roleId: 'analyst',
    customers: null,
    status: 'suspended',
    createdAt: NOW - 330 * DAY,
    createdBy: 'นิดา ส.',
    twoFactorSince: NOW - 330 * DAY,
    passwordChangedAt: NOW - 200 * DAY,
    lastSignIn: { at: NOW - 21 * DAY, ip: '10.20.1.18', device: OFFICE },
    failedSignIns: 0,
    lockedUntil: null,
    suspended: { at: NOW - 20 * DAY, by: 'นิดา ส.', note: 'ลาออก เก็บบัญชีไว้ให้ชื่อในเคสเดิมยังอ่านได้' },
  },
  {
    id: 'a-wipa',
    name: 'วิภา จันทร์เพ็ญ',
    short: 'วิภา จ.',
    email: 'wipa@srinakorn.example',
    title: 'ผู้จัดการ IT Security',
    roleId: 'customer',
    customers: ['snk'],
    status: 'active',
    createdAt: NOW - 200 * DAY,
    createdBy: 'นิดา ส.',
    twoFactorSince: NOW - 199 * DAY,
    passwordChangedAt: NOW - 5 * DAY,
    lastSignIn: { at: NOW - 40 * MIN, ip: '192.0.2.44', device: 'Edge · Windows 10' },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    /* Lost his phone; an admin reset his 2FA after calling him back, so he sets it up again at the next sign-in. */
    id: 'a-prawit',
    name: 'ประวิทย์ เรืองศรี',
    short: 'ประวิทย์ ร.',
    email: 'prawit@phupha.example',
    title: 'IT Security',
    roleId: 'customer',
    customers: ['ppe'],
    status: 'active',
    createdAt: NOW - 150 * DAY,
    createdBy: 'อรทัย ม.',
    twoFactorSince: null,
    passwordChangedAt: NOW - 150 * DAY,
    lastSignIn: { at: NOW - 3 * DAY, ip: '192.0.2.81', device: 'Chrome · Windows 11' },
    failedSignIns: 0,
    lockedUntil: null,
  },
  {
    id: 'a-wanna',
    name: 'วรรณา หอมจันทร์',
    short: 'วรรณา ห.',
    email: 'wanna@waree.example',
    title: 'ผู้อำนวยการ Risk และ Compliance',
    roleId: 'customer-exec',
    customers: ['wri'],
    status: 'active',
    createdAt: NOW - 12 * DAY,
    createdBy: 'นิดา ส.',
    invite: { sentAt: NOW - 12 * DAY, expiresAt: NOW - 9 * DAY, by: 'นิดา ส.' },
    twoFactorSince: NOW - 11 * DAY,
    passwordChangedAt: NOW - 11 * DAY,
    lastSignIn: { at: NOW - 2 * DAY - 5 * HOUR, ip: '192.0.2.120', device: 'Safari · iPhone' },
    failedSignIns: 0,
    lockedUntil: null,
  },
];

/* Signed in right now. Every one is younger than the policy's 12 hours and was used within its 60 idle minutes. */
export const SESSIONS: AccountSession[] = [
  { id: 'ss-nida', accountId: 'a-nida', device: OFFICE, ip: '10.20.1.15', startedAt: NOW - 3.2 * HOUR, lastSeenAt: NOW },
  { id: 'ss-orathai-1', accountId: 'a-orathai', device: 'Chrome · macOS', ip: '10.30.4.8', startedAt: NOW - 2 * HOUR, lastSeenAt: NOW - 12 * MIN },
  { id: 'ss-orathai-2', accountId: 'a-orathai', device: 'Safari · iPhone', ip: '10.30.4.31', startedAt: NOW - 1.5 * HOUR, lastSeenAt: NOW - 35 * MIN },
  { id: 'ss-korn', accountId: 'a-korn', device: 'Edge · Windows 11', ip: '10.20.1.22', startedAt: NOW - 5 * HOUR, lastSeenAt: NOW - 4 * MIN },
  { id: 'ss-thanaphon', accountId: 'a-thanaphon', device: OFFICE, ip: '10.20.1.40', startedAt: NOW - 6 * HOUR, lastSeenAt: NOW - 25 * MIN },
  { id: 'ss-wipa', accountId: 'a-wipa', device: 'Edge · Windows 10', ip: '192.0.2.44', startedAt: NOW - 40 * MIN, lastSeenAt: NOW - 6 * MIN },
];

/* Mirrors the Keycloak realm settings IM2 shows: invite link hours, lock minutes, idle minutes. Read-only here. */
export const SIGN_IN_POLICY: SignInPolicy = { idleMinutes: 60, lockMinutes: 15, inviteHours: 72 };

/* Password, 2FA and devices are managed on Keycloak's own account page. */
export const KEYCLOAK_ACCOUNT_URL = 'https://sso.im2.example/realms/im2/account';

/* ---------- State ---------- */

export type AccountState = 'active' | 'locked' | 'setup-2fa' | 'invited' | 'invite-expired' | 'suspended';

export const ACCOUNT_STATE_LABEL: Record<AccountState, string> = {
  active: 'ใช้งานได้',
  locked: 'ล็อกอยู่',
  'setup-2fa': 'รอตั้ง 2FA ใหม่',
  invited: 'รอตอบรับคำเชิญ',
  'invite-expired': 'คำเชิญหมดอายุ',
  suspended: 'ระงับแล้ว',
};

export function accountState(a: Account, now = Date.now()): AccountState {
  if (a.status === 'suspended') return 'suspended';
  if (a.status === 'invited') return a.invite && a.invite.expiresAt <= now ? 'invite-expired' : 'invited';
  if (a.lockedUntil && a.lockedUntil > now) return 'locked';
  if (a.twoFactorSince === null) return 'setup-2fa';
  return 'active';
}

/* An account nobody has used in this long should be looked at: suspended, or kept on purpose. */
export const DORMANT_DAYS = 90;
export const isDormant = (a: Account, now = Date.now()) => a.status === 'active' && (a.lastSignIn?.at ?? a.createdAt) < now - DORMANT_DAYS * DAY;

/* The sidebar number: accounts that cannot be used until a person acts. */
export const accountsToHandle = (accounts: Account[], now = Date.now()) =>
  accounts.filter((a) => {
    const s = accountState(a, now);
    return s === 'locked' || s === 'invite-expired';
  }).length;

/* "ทุกลูกค้า", one name, or a count with the names in the title. */
export function accessLabel(customers: string[] | null, names: (id: string) => string): string {
  if (customers === null) return 'ทุกลูกค้า';
  if (customers.length === 1) return names(customers[0]);
  return `${customers.length} ลูกค้า`;
}

/* Where an address is, as far as IM2 can tell. */
export function placeOf(ip: string): { label: string; known: boolean } {
  if (ip.startsWith('10.20.')) return { label: 'สำนักงาน SOC', known: true };
  if (ip.startsWith('10.30.')) return { label: 'VPN ของ SOC', known: true };
  if (ip.startsWith('192.0.2.')) return { label: 'เครือข่ายลูกค้า', known: true };
  return { label: 'เครือข่ายภายนอก', known: false };
}

/* ---------- Sign-in log ---------- */

export const AUTH_EVENT_LABEL: Record<AuthEventKind, string> = {
  'sign-in': 'เข้าสู่ระบบ',
  'password-wrong': 'รหัสผ่านผิด',
  'code-wrong': 'รหัส 2FA ผิด',
  locked: 'บัญชีถูกล็อก',
  unlocked: 'ปลดล็อก',
  'sign-out': 'ออกจากระบบ',
  'idle-timeout': 'ออกเองเพราะไม่ได้ใช้งาน',
  'session-expired': 'ออกเองเพราะครบเวลา',
  'session-revoked': 'ถูกให้ออกจากระบบ',
  'password-changed': 'เปลี่ยนรหัสผ่าน',
  'reset-asked': 'ขอลิงก์ตั้งรหัสผ่านใหม่',
  'password-reset': 'ตั้งรหัสผ่านใหม่จากลิงก์',
  'two-factor-set': 'ตั้ง 2FA',
  'two-factor-reset': 'รีเซ็ต 2FA',
  invited: 'เชิญเข้าใช้',
  'invite-accepted': 'ตอบรับคำเชิญ',
  'invite-cancelled': 'ยกเลิกคำเชิญ',
  'role-changed': 'เปลี่ยนบทบาท',
  'access-changed': 'เปลี่ยนลูกค้าที่เห็น',
  suspended: 'ระงับบัญชี',
  restored: 'เปิดใช้บัญชีอีกครั้ง',
  'role-saved': 'บันทึกบทบาท',
  'role-removed': 'ลบบทบาท',
  'policy-changed': 'แก้นโยบายใน Keycloak',
};

/* bad: someone may be trying to get in. warn: a single miss. quiet: the rest. */
export const authEventTone = (kind: AuthEventKind): 'bad' | 'warn' | 'quiet' =>
  kind === 'locked' ? 'bad' : kind === 'password-wrong' || kind === 'code-wrong' ? 'warn' : 'quiet';

/* Changes an admin made to someone else's account, roles or the policy. */
export const ADMIN_EVENTS: AuthEventKind[] = [
  'unlocked',
  'session-revoked',
  'two-factor-reset',
  'invited',
  'invite-cancelled',
  'role-changed',
  'access-changed',
  'suspended',
  'restored',
  'role-saved',
  'role-removed',
  'policy-changed',
];

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const byId = (id: string) => ACCOUNTS.find((a) => a.id === id) as Account;

function seedEvents(): AuthEvent[] {
  const r = seeded(6062);
  const out: Omit<AuthEvent, 'id'>[] = [];
  const add = (at: number, kind: AuthEventKind, account: Account | null, extra: { email?: string; actor?: string; ip?: string; device?: string; detail?: string } = {}) => {
    if (at > NOW) return;
    out.push({
      at,
      kind,
      accountId: account?.id ?? null,
      email: account?.email ?? extra.email ?? '',
      actor: extra.actor ?? account?.short ?? 'ระบบ',
      ip: extra.ip ?? account?.lastSignIn?.ip ?? '10.20.1.15',
      device: extra.device ?? account?.lastSignIn?.device ?? OFFICE,
      detail: extra.detail,
    });
  };
  const admin = { actor: 'นิดา ส.', ip: '10.20.1.15', device: OFFICE };
  const dayStart = (daysAgo: number) => {
    const d = new Date(NOW - daysAgo * DAY);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  /* Two weeks of shifts: day shift from 07:00, night shift from 19:00, twelve hours each. */
  const shifts: [string, number][] = [
    ['a-nida', 7],
    ['a-korn', 7],
    ['a-thanaphon', 7],
    ['a-orathai', 19],
    ['a-pakin', 19],
  ];
  for (let d = 13; d >= 1; d--) {
    for (const [id, hour] of shifts) {
      if (r() < 0.2) continue;
      const a = byId(id);
      const start = dayStart(d) + hour * HOUR + (r() * 24 - 12) * MIN;
      const ip = a.lastSignIn?.ip ?? '10.20.1.15';
      if (r() < 0.12) add(start - 70_000, 'password-wrong', a, { ip });
      add(start, 'sign-in', a, { ip });
      const end = start + 11.5 * HOUR + r() * 40 * MIN;
      add(end, r() < 0.65 ? 'sign-out' : 'idle-timeout', a, { ip, actor: 'ระบบ' });
    }
    if (d % 3 === 1) {
      const wipa = byId('a-wipa');
      const at = dayStart(d) + 9 * HOUR + r() * 90 * MIN;
      add(at, 'sign-in', wipa);
      add(at + 50 * MIN, 'sign-out', wipa);
    }
  }
  /* A sign-out by the system is said in the actor column: the session ended itself. */
  for (const e of out) if (e.kind === 'sign-out') e.actor = byId(e.accountId as string).short;

  /* Today's sign-ins behind the open sessions. */
  for (const s of SESSIONS) {
    const a = byId(s.accountId);
    add(s.startedAt, 'sign-in', a, { ip: s.ip, device: s.device });
  }

  /* Someone guessed ภาคิน's password from outside, five times in five minutes. */
  const pakin = byId('a-pakin');
  const attacker = { ip: '203.0.113.77', device: 'Chrome · Linux' };
  for (let i = 0; i < 5; i++) add(NOW - 9 * MIN + i * 62_000, 'password-wrong', pakin, attacker);
  add(NOW - 4 * MIN - 50_000, 'locked', pakin, { ...attacker, actor: 'ระบบ', detail: 'รหัสผ่านผิด 5 ครั้งติดกัน ล็อก 15 นาที' });

  /* Guesses on an email nobody has. */
  for (let i = 0; i < 3; i++) add(dayStart(2) + 3 * HOUR + (14 + i * 2) * MIN, 'password-wrong', null, { email: 'admin@im2.example', ip: '198.51.100.23', device: 'python-requests', actor: 'ไม่ทราบ' });

  /* Account work by the admins. */
  const prawit = byId('a-prawit');
  add(NOW - 21 * HOUR, 'code-wrong', prawit);
  add(NOW - 21 * HOUR + 40_000, 'code-wrong', prawit);
  add(NOW - 20 * HOUR, 'two-factor-reset', prawit, { ...admin, detail: 'เปลี่ยนโทรศัพท์ โทรกลับยืนยันตัวตนแล้ว' });
  add(NOW - 20 * HOUR + 5000, 'session-revoked', prawit, { ...admin, detail: 'ทุกอุปกรณ์ เพราะรีเซ็ต 2FA' });

  const jenjira = byId('a-jenjira');
  add(NOW - 46 * HOUR, 'invited', jenjira, { actor: 'อรทัย ม.', ip: '10.30.4.8', device: 'Chrome · macOS', detail: 'SOC analyst · ทุกลูกค้า' });

  add(NOW - 6 * DAY - 2 * HOUR, 'access-changed', byId('a-thanaphon'), { ...admin, detail: 'ทุกลูกค้า → มณีรัตน์ ฮอสปิทัล, ทะเลใต้ รีเทล' });

  const chon = byId('a-chonthicha');
  add(NOW - 20 * DAY, 'suspended', chon, { ...admin, detail: 'ลาออก เก็บบัญชีไว้ให้ชื่อในเคสเดิมยังอ่านได้' });
  add(NOW - 20 * DAY + 3000, 'session-revoked', chon, { ...admin, detail: 'ทุกอุปกรณ์ เพราะระงับบัญชี' });

  add(NOW - 30 * DAY - 2 * HOUR, 'policy-changed', null, { ...admin, email: '', detail: 'ล็อกหลังผิด 5 ครั้ง 15 นาที · รหัสผ่านอย่างน้อย 12 ตัวอักษร' });
  add(NOW - 30 * DAY - HOUR, 'role-saved', null, { ...admin, email: '', detail: 'สร้างบทบาท ผู้ตรวจสอบ' });
  const somsak = byId('a-somsak');
  add(NOW - 30 * DAY, 'invited', somsak, { ...admin, detail: 'ผู้ตรวจสอบ · ทุกลูกค้า' });
  add(NOW - 29 * DAY, 'invite-accepted', somsak, { ip: '10.20.1.77', device: 'Edge · Windows 11' });
  add(NOW - 29 * DAY + 2 * MIN, 'two-factor-set', somsak, { ip: '10.20.1.77', device: 'Edge · Windows 11' });
  add(NOW - 23 * DAY, 'sign-in', somsak);
  add(NOW - 9 * DAY - 3 * HOUR, 'sign-in', somsak);

  add(NOW - 12 * DAY - HOUR, 'role-saved', null, { ...admin, email: '', detail: 'สร้างบทบาท ผู้บริหารลูกค้า' });
  const wanna = byId('a-wanna');
  add(NOW - 12 * DAY, 'invited', wanna, { ...admin, detail: 'ผู้บริหารลูกค้า · วารี ประกันภัย' });
  add(NOW - 11 * DAY, 'invite-accepted', wanna);
  add(NOW - 11 * DAY + 3 * MIN, 'two-factor-set', wanna);
  add(NOW - 2 * DAY - 5 * HOUR, 'sign-in', wanna);

  add(NOW - 12 * DAY + 3 * HOUR, 'password-changed', byId('a-korn'));
  const wipa = byId('a-wipa');
  add(NOW - 5 * DAY - 20 * MIN, 'reset-asked', wipa, { actor: 'วิภา จ.' });
  add(NOW - 5 * DAY - 12 * MIN, 'password-reset', wipa);
  add(NOW - 3 * DAY, 'sign-in', prawit);

  out.sort((a, b) => a.at - b.at);
  return out.map((e, i) => ({ ...e, id: `AU-${String(i + 1).padStart(5, '0')}` })).reverse();
}

/* Newest first. */
export const AUTH_EVENTS: AuthEvent[] = seedEvents();

/* ---------- Notifications ---------- */

export const NOTICE_KIND_LABEL: Record<NoticeKind, string> = {
  'customer-reply': 'ลูกค้าตอบในเคส',
  'soc-reply': 'SOC ตอบในเคส',
  'sla-risk': 'เคสใกล้เกิน SLA',
  'mail-held': 'เมลรอตรวจก่อนส่ง',
  'mail-failed': 'ส่งเมลไม่สำเร็จ',
  'report-late': 'รายงานเลยกำหนด',
  'account-locked': 'บัญชีถูกล็อก',
};

/* Which kinds a side can receive, in the order the settings list them. */
export const NOTICE_KINDS: Record<RoleSide, NoticeKind[]> = {
  soc: ['customer-reply', 'sla-risk', 'mail-held', 'mail-failed', 'report-late', 'account-locked'],
  customer: ['soc-reply'],
};

/* Everything shows in the bell; mail only for what is about your own cases. */
export const DEFAULT_NOTICE_PREFS: NoticePrefs = {
  'customer-reply': { bell: true, email: true },
  'soc-reply': { bell: true, email: true },
  'sla-risk': { bell: true, email: true },
  'mail-held': { bell: true, email: false },
  'mail-failed': { bell: true, email: false },
  'report-late': { bell: true, email: false },
  'account-locked': { bell: true, email: true },
};

/* Does this notice reach this person? Named people get it; otherwise the area, the level and the customer decide. */
export function noticeReaches(n: Notice, account: Account, role: AccountRole | undefined): boolean {
  if (account.status !== 'active') return false;
  if (n.by && n.by === account.short) return false;
  if ('accountIds' in n.to) return n.to.accountIds.includes(account.id);
  if (!role || role.side !== 'soc') return false;
  if (!atLeast(levelIn(role, n.to.resource), n.to.level)) return false;
  return n.customerId === null || account.customers === null || account.customers.includes(n.customerId);
}

/* The bell's list for one person: newest first, kinds they turned off left out. */
export function noticesFor(notices: Notice[], account: Account, role: AccountRole | undefined, prefs: NoticePrefs): Notice[] {
  return notices.filter((n) => prefs[n.kind].bell && noticeReaches(n, account, role)).sort((a, b) => b.at - a.at);
}

/* A comment someone else should read. A customer's reply goes to the case's owner, or to everyone who works the
   customer's cases while nobody owns it. A SOC reply the customer can see goes to that customer's staff. */
export function commentNotice(inc: Incident, c: Comment, accounts: Account[], roles: AccountRole[], customerName: string): Notice | null {
  if (c.side === 'customer') {
    const owner = accounts.find((a) => a.short === inc.assignee)?.id;
    return {
      id: `nt-${c.id}`,
      at: c.at,
      kind: 'customer-reply',
      customerId: inc.customerId,
      title: `${customerName} ตอบในเคส ${inc.id}`,
      text: c.text,
      href: `#/case/${inc.id}`,
      to: owner ? { accountIds: [owner] } : { resource: 'cases', level: 'edit' },
      by: c.author,
      readBy: [],
    };
  }
  if (c.internal) return null;
  const readers = accounts.filter((a) => roles.find((r) => r.id === a.roleId)?.side === 'customer' && a.customers?.includes(inc.customerId)).map((a) => a.id);
  if (!readers.length) return null;
  return { id: `nt-${c.id}`, at: c.at, kind: 'soc-reply', customerId: inc.customerId, title: `ทีม SOC ตอบในเคส ${inc.id}`, text: c.text, href: `#/case/${inc.id}`, to: { accountIds: readers }, by: c.author, readBy: [] };
}

function seedNotices(): Notice[] {
  const out: Notice[] = [];
  const name = (id: string) => CUSTOMERS.find((c) => c.id === id)?.name ?? id;
  const idOfShort = (short: string | null) => ACCOUNTS.find((a) => a.short === short)?.id;

  for (const inc of INCIDENTS) {
    const owner = idOfShort(inc.assignee);
    for (const c of inc.comments) {
      const n = commentNotice(inc, c, ACCOUNTS, ROLES, name(inc.customerId));
      if (n) out.push(n);
    }
    const customer = CUSTOMERS.find((c) => c.id === inc.customerId);
    if (owner && customer && !inc.closedAt) {
      const sla = slaOf(inc, customer, NOW);
      if (sla.level !== 'ok' && !sla.paused) {
        const start = NOW - sla.elapsed;
        const over = sla.level === 'bad';
        const which = sla.phase === 'mttr' ? 'MTTR' : 'MTTD';
        out.push({
          id: `nt-sla-${inc.id}`,
          at: start + (over ? sla.target : sla.target * 0.75),
          kind: 'sla-risk',
          customerId: inc.customerId,
          title: over ? `เคส ${inc.id} เกิน ${which} แล้ว` : `เคส ${inc.id} เหลือเวลา ${which} ไม่ถึง 25%`,
          text: inc.title,
          href: `#/case/${inc.id}`,
          to: { accountIds: [owner] },
          by: null,
          readBy: [],
        });
      }
    }
  }

  for (const s of SENDS) {
    if (s.supersededBy || (s.state !== 'held' && s.state !== 'failed')) continue;
    const held = s.state === 'held';
    out.push({
      id: `nt-${s.id}`,
      at: s.at,
      kind: held ? 'mail-held' : 'mail-failed',
      customerId: s.customerId,
      title: held ? `เมลถึง ${name(s.customerId)} รอตรวจก่อนส่ง` : `ส่งเมลถึง ${name(s.customerId)} ไม่สำเร็จ`,
      text: held ? s.subject : (s.detail ?? s.subject),
      href: '#/deliveries',
      to: { resource: 'deliveries', level: 'edit' },
      by: null,
      readBy: [],
    });
  }

  for (const issue of REPORT_ISSUES) {
    const plan = REPORT_PLANS.find((p) => p.id === issue.planId);
    if (!plan || !issueOverdue(plan, issue, NOW)) continue;
    out.push({
      id: `nt-${issue.id}`,
      at: issueDueAt(plan, issue),
      kind: 'report-late',
      customerId: issue.customerId,
      title: `รายงานของ ${name(issue.customerId)} เลยกำหนด`,
      text: `${plan.name} · ${periodLabel(plan.cadence, issue.periodStart)}`,
      href: '#/reports',
      to: { resource: 'reports', level: 'edit' },
      by: null,
      readBy: [],
    });
  }

  for (const a of ACCOUNTS) {
    if (!a.lockedUntil || a.lockedUntil <= NOW) continue;
    const at = a.lockedUntil - SIGN_IN_POLICY.lockMinutes * MIN;
    const last = AUTH_EVENTS.find((e) => e.accountId === a.id && e.kind === 'password-wrong');
    out.push({
      id: `nt-lock-${a.id}`,
      at,
      kind: 'account-locked',
      customerId: null,
      title: `บัญชี ${a.short} ถูกล็อก`,
      text: `รหัสผ่านผิด ${a.failedSignIns} ครั้งติดกันจาก ${last?.ip ?? 'ไม่ทราบ'} (${placeOf(last?.ip ?? '').label})`,
      href: `#/accounts/${a.id}`,
      to: { resource: 'accounts', level: 'edit' },
      by: null,
      readBy: [],
    });
  }

  /* What happened more than two hours ago has been seen; the rest waits in the bell. */
  const everyone = ACCOUNTS.map((a) => a.id);
  return out.filter((n) => n.at <= NOW).map((n) => ({ ...n, readBy: n.at < NOW - 2 * HOUR ? everyone : [] }));
}

export const NOTICES: Notice[] = seedNotices();

/* "เจนจิรา กิตติกุล" → "เจนจิรา ก.": the first consonant of the surname, after a leading vowel sign. */
export function shortName(full: string): string {
  const [first, last] = full.trim().split(/\s+/);
  if (!last) return first ?? '';
  return `${first} ${last.replace(/^[เแโใไ]/, '').charAt(0)}.`;
}

/* Why this choice of customers does not fit the role; null when it does. */
export function accessProblem(role: AccountRole | undefined, customers: string[] | null): string | null {
  if (!role) return 'เลือกบทบาท';
  if (role.side === 'customer' && (customers === null || customers.length === 0)) return 'บทบาทของลูกค้าต้องเลือกลูกค้าอย่างน้อย 1 ราย';
  if (customers !== null && customers.length === 0) return 'เลือกลูกค้าอย่างน้อย 1 ราย หรือเลือกทุกลูกค้า';
  return null;
}
