import type { ReadinessReport } from '../server/readiness'
import type { AppearanceState, PamState } from '../server/store'

export type AdapterFilter = 'all' | 'risk' | 'ready'

export type IntegrationGroup = {
  id: string
  title: string
  description: string
  adapterIds: string[]
  total: number
  ready: number
  risk: number
  status: '正常' | '阻断' | '待配置'
}

export type ThemePreset = {
  name: string
  brandName: string
  accentColor: string
  themeMode: AppearanceState['themeMode']
}

export type AppearanceChecklistItem = {
  title: string
  detail: string
  ready: boolean
}

const integrationDefinitions = [
  {
    id: 'identity',
    title: '身份与 MFA',
    description: 'SSO、企业身份源、短信认证、RADIUS 二次认证。',
    adapterIds: ['sso', 'sms', 'radius'],
  },
  {
    id: 'secrets',
    title: '账号密文与通知',
    description: 'Vault、邮件、账号备份密钥和任务通知链路。',
    adapterIds: ['vault', 'sms'],
  },
  {
    id: 'protocol',
    title: '协议与应用',
    description: 'KoKo/Lion/Chen/Tinker 协议连接器和 RemoteApp 目录。',
    adapterIds: ['protocol'],
  },
  {
    id: 'api',
    title: '平台 API',
    description: 'REST API、自动化触发和外部系统调用入口。',
    adapterIds: ['rest-api'],
  },
]

export function buildIntegrationGroups(
  adapters: PamState['adapters'],
  readiness: ReadinessReport,
): IntegrationGroup[] {
  const blockerIds = new Set(readiness.blockers.map((blocker) => blocker.id.replace(/^adapter:/, '')))

  return integrationDefinitions.map((definition) => {
    const related = adapters.filter((adapter) => definition.adapterIds.includes(adapter.id))
    const ready = related.filter((adapter) => adapter.risk === '生产连接正常' || adapter.risk === '本地 API').length
    const risk = related.filter((adapter) => blockerIds.has(adapter.id) || adapter.risk.includes('缺少') || adapter.risk.includes('失败')).length

    return {
      ...definition,
      total: related.length,
      ready,
      risk,
      status: risk > 0 ? '阻断' : ready === related.length && related.length > 0 ? '正常' : '待配置',
    }
  })
}

export function filterAdapters(
  adapters: PamState['adapters'],
  filter: AdapterFilter,
  query: string,
): PamState['adapters'] {
  const normalizedQuery = query.trim().toLowerCase()

  return adapters.filter((adapter) => {
    const matchesFilter =
      filter === 'all' ||
      (filter === 'risk' && (adapter.risk.includes('缺少') || adapter.risk.includes('失败'))) ||
      (filter === 'ready' && (adapter.risk === '生产连接正常' || adapter.risk === '本地 API'))
    const matchesQuery =
      !normalizedQuery ||
      `${adapter.name} ${adapter.kind} ${adapter.endpoint} ${adapter.capabilities.join(' ')}`
        .toLowerCase()
        .includes(normalizedQuery)

    return matchesFilter && matchesQuery
  })
}

export function buildThemePresets(): ThemePreset[] {
  return [
    {
      name: 'JumpServer 绿',
      brandName: 'JumpServer PAM',
      accentColor: '#0a9b83',
      themeMode: 'light',
    },
    {
      name: '企业蓝',
      brandName: 'Enterprise PAM',
      accentColor: '#2563eb',
      themeMode: 'light',
    },
    {
      name: '审计深色',
      brandName: 'Audit PAM',
      accentColor: '#7665d8',
      themeMode: 'dark',
    },
  ]
}

export function buildAppearanceChecklist(appearance: AppearanceState): AppearanceChecklistItem[] {
  return [
    {
      title: '品牌名称',
      detail: appearance.brandName.trim() ? appearance.brandName : '未设置产品名称',
      ready: appearance.brandName.trim().length >= 2,
    },
    {
      title: '主题色',
      detail: appearance.accentColor,
      ready: /^#[0-9a-f]{6}$/i.test(appearance.accentColor),
    },
    {
      title: '主题模式',
      detail: appearance.themeMode === 'dark' ? '深色主题' : '浅色主题',
      ready: appearance.themeMode === 'light' || appearance.themeMode === 'dark',
    },
  ]
}
