import type { LucideIcon } from 'lucide-react'
import {
  BadgeCheck,
  BellRing,
  Blocks,
  BriefcaseBusiness,
  Building2,
  CloudCog,
  Database,
  Fingerprint,
  FolderSync,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  MonitorUp,
  Network,
  Palette,
  ScrollText,
  ShieldCheck,
  TerminalSquare,
} from 'lucide-react'

export type SectionId =
  | 'dashboard'
  | 'identity'
  | 'organizations'
  | 'assets'
  | 'access'
  | 'accounts'
  | 'tickets'
  | 'rbac'
  | 'workbench'
  | 'audit'
  | 'integrations'
  | 'appearance'

export type NavItem = {
  id: SectionId
  label: string
  group: string
  icon: LucideIcon
}

export const navItems: NavItem[] = [
  { id: 'dashboard', label: '仪表盘', group: '控制台', icon: LayoutDashboard },
  { id: 'identity', label: '身份认证 / MFA', group: '身份安全', icon: Fingerprint },
  { id: 'organizations', label: '组织管理', group: '身份安全', icon: Building2 },
  { id: 'rbac', label: '角色管理 RBAC', group: '身份安全', icon: ShieldCheck },
  { id: 'assets', label: '资产与同步', group: '资产管理', icon: CloudCog },
  { id: 'accounts', label: '账号自动化', group: '资产管理', icon: KeyRound },
  { id: 'access', label: '访问控制', group: '权限策略', icon: ListChecks },
  { id: 'tickets', label: '工单管理', group: '权限策略', icon: BriefcaseBusiness },
  { id: 'workbench', label: '资产登录 / 命令复核', group: '工作台', icon: TerminalSquare },
  { id: 'audit', label: '审计中心', group: '审计', icon: ScrollText },
  { id: 'integrations', label: '企业集成', group: '系统', icon: Blocks },
  { id: 'appearance', label: 'LOGO 与主题', group: '系统', icon: Palette },
]

export type Organization = {
  id: string
  name: string
  code: string
  users: number
  assets: number
  admins: string[]
  region: string
  isolation: '全局组织' | '独立租户' | '共享审计'
}

export const organizations: Organization[] = [
  {
    id: 'global',
    name: '全局组织',
    code: 'GLOBAL',
    users: 217,
    assets: 158681,
    admins: ['system-admin', 'system-auditor'],
    region: 'Global',
    isolation: '全局组织',
  },
  {
    id: 'rd',
    name: 'R&D Team',
    code: 'RD',
    users: 68,
    assets: 2358,
    admins: ['lin.yang', 'helen.zhou'],
    region: 'Shanghai',
    isolation: '独立租户',
  },
  {
    id: 'finance',
    name: 'Finance Ops',
    code: 'FIN',
    users: 31,
    assets: 842,
    admins: ['may.chen'],
    region: 'Singapore',
    isolation: '独立租户',
  },
  {
    id: 'audit',
    name: 'Audit Center',
    code: 'AUDIT',
    users: 12,
    assets: 0,
    admins: ['audit.lead'],
    region: 'Beijing',
    isolation: '共享审计',
  },
]

export type Asset = {
  id: string
  name: string
  address: string
  platform: string
  category: 'SSH' | 'RDP' | 'Database' | 'Kubernetes' | 'RemoteApp' | 'Web'
  org: string
  connectivity: 'Ok' | 'Warning' | 'Offline'
  accounts: number
  risk: '低' | '中' | '高'
}

export const assets: Asset[] = [
  {
    id: 'a-01',
    name: 'Ubuntu 22.04',
    address: '172.17.200.27',
    platform: 'Linux',
    category: 'SSH',
    org: 'R&D Team',
    connectivity: 'Ok',
    accounts: 8,
    risk: '低',
  },
  {
    id: 'a-02',
    name: 'Windows 2022',
    address: '172.17.200.59',
    platform: 'Windows',
    category: 'RDP',
    org: 'R&D Team',
    connectivity: 'Ok',
    accounts: 4,
    risk: '中',
  },
  {
    id: 'a-03',
    name: 'DB-PostgreSQL',
    address: '172.16.10.180',
    platform: 'PostgreSQL',
    category: 'Database',
    org: 'R&D Team',
    connectivity: 'Ok',
    accounts: 6,
    risk: '中',
  },
  {
    id: 'a-04',
    name: 'Kubernetes',
    address: 'https://172.16.10.200:6443',
    platform: 'Kubernetes',
    category: 'Kubernetes',
    org: 'R&D Team',
    connectivity: 'Warning',
    accounts: 3,
    risk: '高',
  },
  {
    id: 'a-05',
    name: 'Navicat Premium 16',
    address: 'remoteapp://navicat',
    platform: 'RemoteApp',
    category: 'RemoteApp',
    org: 'Finance Ops',
    connectivity: 'Ok',
    accounts: 12,
    risk: '低',
  },
  {
    id: 'a-06',
    name: 'Oracle 19c',
    address: '172.16.200.35',
    platform: 'Oracle',
    category: 'Database',
    org: 'Finance Ops',
    connectivity: 'Ok',
    accounts: 7,
    risk: '高',
  },
]

export type IdentityProvider = {
  id: string
  name: string
  type: 'SSO' | 'MFA' | 'Directory' | 'Social'
  description: string
  status: 'enabled' | 'ready' | 'disabled'
  fields: string[]
}

export const identityProviders: IdentityProvider[] = [
  {
    id: 'ldap-ha',
    name: 'LDAP HA',
    type: 'Directory',
    description: '主备 LDAP 健康检查与自动切换。',
    status: 'enabled',
    fields: ['主 LDAP', '备 LDAP', '同步周期'],
  },
  {
    id: 'oidc',
    name: 'OpenID / OIDC',
    type: 'SSO',
    description: '对接标准 OIDC 身份提供方。',
    status: 'enabled',
    fields: ['Issuer', 'Client ID', 'Scopes'],
  },
  {
    id: 'oauth2',
    name: 'OAuth2',
    type: 'SSO',
    description: '对接 GitHub、Google 等 OAuth2 服务商。',
    status: 'ready',
    fields: ['Provider', 'Client Secret'],
  },
  {
    id: 'saml2',
    name: 'SAML2',
    type: 'SSO',
    description: '企业 IdP 元数据与断言映射。',
    status: 'ready',
    fields: ['Metadata URL', 'Entity ID'],
  },
  {
    id: 'radius',
    name: 'RADIUS 二次认证',
    type: 'MFA',
    description: '登录和关键操作触发 RADIUS Challenge。',
    status: 'enabled',
    fields: ['Server', 'Shared Secret', 'Timeout'],
  },
  {
    id: 'sms',
    name: '短信认证',
    type: 'MFA',
    description: '阿里云、腾讯云、华为云、CMPP v2.0 短信验证码。',
    status: 'enabled',
    fields: ['Provider', '签名', '模板 ID'],
  },
  {
    id: 'wecom',
    name: '企业微信 / 钉钉 / 飞书',
    type: 'Social',
    description: '扫码登录、企业身份绑定与通知回调。',
    status: 'ready',
    fields: ['Corp ID', 'Agent ID', 'Callback'],
  },
]

export type AccessRule = {
  id: string
  name: string
  target: string
  condition: string
  action: '接受' | '拒绝' | '审批' | '通知' | '连接后改密'
  reviewers: string[]
  priority: number
  enabled: boolean
}

export const accessRules: AccessRule[] = [
  {
    id: 'acl-01',
    name: '外网登录审批',
    target: '用户登录',
    condition: 'IP 不在办公网段 / 非工作时间',
    action: '审批',
    reviewers: ['组织管理员', '安全审计员'],
    priority: 10,
    enabled: true,
  },
  {
    id: 'acl-02',
    name: '生产库连接复核',
    target: '资产连接',
    condition: 'Database + privileged account',
    action: '审批',
    reviewers: ['DBA Lead'],
    priority: 18,
    enabled: true,
  },
  {
    id: 'acl-03',
    name: '连接后密码轮换',
    target: '资产账号',
    condition: 'root / administrator',
    action: '连接后改密',
    reviewers: ['PAM 自动化'],
    priority: 25,
    enabled: true,
  },
  {
    id: 'acl-04',
    name: '高危命令复核',
    target: '命令执行',
    condition: 'rm -rf, dd, shutdown, DROP DATABASE',
    action: '审批',
    reviewers: ['值班 SRE'],
    priority: 8,
    enabled: true,
  },
  {
    id: 'acl-05',
    name: '数据库脱敏',
    target: '查询结果',
    condition: 'phone, id_card, salary_*',
    action: '接受',
    reviewers: ['规则引擎'],
    priority: 40,
    enabled: true,
  },
]

export type AccountTask = {
  id: string
  name: string
  type: '账号收集' | '账号改密' | '账号备份' | '账号推送' | '风险检测'
  schedule: string
  scope: string
  status: '成功' | '运行中' | '待执行' | '失败'
  lastRun: string
  total: number
  success: number
  evidence?: string
}

export const accountTasks: AccountTask[] = [
  {
    id: 'task-collect',
    name: 'Linux 特权账号收集',
    type: '账号收集',
    schedule: '每天 02:10',
    scope: 'R&D/SSH',
    status: '成功',
    lastRun: '2026-05-07 02:11',
    total: 126,
    success: 122,
  },
  {
    id: 'task-rotate',
    name: '生产账号改密',
    type: '账号改密',
    schedule: '每周日 03:00',
    scope: 'DB + root',
    status: '运行中',
    lastRun: '2026-05-07 18:03',
    total: 44,
    success: 39,
  },
  {
    id: 'task-backup',
    name: '资产账号备份',
    type: '账号备份',
    schedule: '每天 01:00',
    scope: '全局组织',
    status: '成功',
    lastRun: '2026-05-07 01:00',
    total: 597,
    success: 597,
  },
  {
    id: 'task-risk',
    name: '弱口令与重复密码检测',
    type: '风险检测',
    schedule: '每 6 小时',
    scope: '全部账号',
    status: '待执行',
    lastRun: '2026-05-07 12:00',
    total: 597,
    success: 0,
  },
]

export type Ticket = {
  id: string
  type: '资产授权' | '用户登录复核' | '命令复核' | '资产连接复核'
  applicant: string
  target: string
  state: '待审批' | '已批准' | '已拒绝' | '已关闭'
  level: '一级审批' | '二级审批'
  assignee: string
  createdAt: string
}

export const tickets: Ticket[] = [
  {
    id: 'T-2048',
    type: '命令复核',
    applicant: 'chen.dev',
    target: 'Ubuntu 22.04 / rm -rf /tmp/build',
    state: '待审批',
    level: '二级审批',
    assignee: '值班 SRE',
    createdAt: '18:14',
  },
  {
    id: 'T-2047',
    type: '资产连接复核',
    applicant: 'may.chen',
    target: 'Oracle 19c / sysdba',
    state: '待审批',
    level: '一级审批',
    assignee: 'DBA Lead',
    createdAt: '17:58',
  },
  {
    id: 'T-2046',
    type: '用户登录复核',
    applicant: 'ops.vendor',
    target: '登录 JumpServer / 外部 IP',
    state: '已批准',
    level: '一级审批',
    assignee: '组织管理员',
    createdAt: '17:31',
  },
  {
    id: 'T-2045',
    type: '资产授权',
    applicant: 'qa.lin',
    target: 'Kubernetes / default namespace',
    state: '已拒绝',
    level: '二级审批',
    assignee: '平台负责人',
    createdAt: '16:44',
  },
]

export type Role = {
  id: string
  name: string
  scope: '系统角色' | '组织角色'
  users: number
  builtin: boolean
  permissions: string[]
}

export const roles: Role[] = [
  {
    id: 'role-system-admin',
    name: 'System Admin',
    scope: '系统角色',
    users: 102,
    builtin: true,
    permissions: ['控制台', '系统设置', '组织管理', '许可证'],
  },
  {
    id: 'role-org-admin',
    name: 'Organization Admin',
    scope: '组织角色',
    users: 31,
    builtin: true,
    permissions: ['用户管理', '资产管理', '账号自动化', '授权管理'],
  },
  {
    id: 'role-auditor',
    name: 'Auditor',
    scope: '系统角色',
    users: 8,
    builtin: true,
    permissions: ['审计台', '会话审计', '命令审计', '日志审计'],
  },
  {
    id: 'role-dba',
    name: 'DBA Reviewer',
    scope: '组织角色',
    users: 12,
    builtin: false,
    permissions: ['数据库资产', '资产连接复核', '命令复核'],
  },
]

export const dashboardTrend = [
  { day: '05-01', activeUsers: 18, activeAssets: 26, sessions: 41, commands: 122 },
  { day: '05-02', activeUsers: 22, activeAssets: 30, sessions: 58, commands: 188 },
  { day: '05-03', activeUsers: 20, activeAssets: 34, sessions: 62, commands: 211 },
  { day: '05-04', activeUsers: 29, activeAssets: 42, sessions: 77, commands: 260 },
  { day: '05-05', activeUsers: 25, activeAssets: 39, sessions: 65, commands: 242 },
  { day: '05-06', activeUsers: 31, activeAssets: 46, sessions: 88, commands: 317 },
  { day: '05-07', activeUsers: 27, activeAssets: 44, sessions: 72, commands: 284 },
]

export const accountRisk = [
  { name: '新账号发现', value: 377 },
  { name: '长期未登录', value: 121 },
  { name: '密码过期', value: 45 },
  { name: '重复密码', value: 32 },
  { name: '弱密码', value: 14 },
]

export const assetTypeShare = [
  { name: 'Linux', value: 34, color: '#2e3192' },
  { name: 'Windows', value: 18, color: '#4584df' },
  { name: 'Database', value: 22, color: '#9fd8ce' },
  { name: 'Kubernetes', value: 7, color: '#ef4b31' },
  { name: 'RemoteApp', value: 11, color: '#b48961' },
  { name: 'Web', value: 8, color: '#6ec879' },
]

export const syncProviders = [
  { name: '阿里云', type: '公有云', assets: 816, status: '已启用', icon: CloudCog },
  { name: '腾讯云', type: '公有云', assets: 512, status: '已启用', icon: CloudCog },
  { name: 'AWS', type: '公有云', assets: 204, status: '待配置', icon: CloudCog },
  { name: 'VMware vSphere', type: '私有云', assets: 426, status: '已启用', icon: MonitorUp },
  { name: 'OpenStack', type: '私有云', assets: 188, status: '待配置', icon: Network },
  { name: 'Kubernetes', type: '集群', assets: 73, status: '已启用', icon: FolderSync },
]

export const auditLogs = [
  { time: '18:16:22', user: 'chen.dev', action: '执行命令', target: 'Ubuntu 22.04', result: '待复核' },
  { time: '18:15:08', user: 'may.chen', action: '连接资产', target: 'Oracle 19c', result: '审批中' },
  { time: '18:12:44', user: 'qa.lin', action: '文件上传', target: 'Windows 2022', result: '成功' },
  { time: '18:08:21', user: 'system', action: '账号备份', target: '全局组织', result: '成功' },
  { time: '18:03:19', user: 'PAM 自动化', action: '账号改密', target: '生产账号', result: '运行中' },
]

export const integrationTiles = [
  { name: 'REST API', description: '资产账号密文检索、审计查询、自动化任务触发。', icon: Blocks },
  { name: '邮件系统', description: '工单、账号备份、风险检测报告通知。', icon: BellRing },
  { name: 'HashiCorp Vault', description: '外部账号密文存储，支持元数据同步。', icon: KeyRound },
  { name: '应用商店 / RemoteApp', description: 'Chrome、MSTSC、Navicat、SSMS、vSphere 等应用目录。', icon: Database },
  { name: '人脸识别 MFA', description: '登录与资产连接前验证，支持在线监控联动。', icon: BadgeCheck },
]
