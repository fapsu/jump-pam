import { describe, expect, it } from 'vitest'
import type { PamState } from '../server/store'
import type { ReadinessReport } from '../server/readiness'
import {
  buildAppearanceChecklist,
  buildIntegrationGroups,
  buildThemePresets,
  filterAdapters,
} from './enterpriseModules'

const adapters = [
  {
    id: 'sso',
    name: '企业 SSO Broker',
    kind: 'identity',
    status: '待配置',
    endpoint: '未配置',
    capabilities: ['OIDC', 'OAuth2', 'SAML2'],
    lastChecked: '未探测',
    configured: false,
    missing: ['PAM_SSO_ISSUER_URL'],
    risk: '缺少生产配置',
    lastError: '缺少环境变量',
    latencyMs: null,
    probeUrl: '',
  },
  {
    id: 'rest-api',
    name: 'REST API',
    kind: 'api',
    status: '已连接',
    endpoint: '/api',
    capabilities: ['状态查询'],
    lastChecked: '刚刚',
    configured: true,
    missing: [],
    risk: '本地 API',
    lastError: '',
    latencyMs: 0,
    probeUrl: '/api/health',
  },
] as PamState['adapters']

const readiness = {
  ready: false,
  mode: 'production',
  checkedAt: '02:30:00',
  blockers: [
    {
      id: 'adapter:sso',
      scope: 'adapter',
      name: '企业 SSO Broker',
      risk: '缺少生产配置',
      detail: 'PAM_SSO_ISSUER_URL',
    },
  ],
  warnings: [],
} satisfies ReadinessReport

describe('enterprise module models', () => {
  it('groups enterprise integrations by operational domain', () => {
    const groups = buildIntegrationGroups(adapters, readiness)

    expect(groups.map((group) => group.title)).toEqual(['身份与 MFA', '账号密文与通知', '协议与应用', '平台 API'])
    expect(groups.find((group) => group.title === '身份与 MFA')).toMatchObject({
      total: 1,
      risk: 1,
      status: '阻断',
    })
    expect(groups.find((group) => group.title === '平台 API')).toMatchObject({
      total: 1,
      ready: 1,
      status: '正常',
    })
  })

  it('filters adapters by risk and query', () => {
    expect(filterAdapters(adapters, 'risk', '')).toHaveLength(1)
    expect(filterAdapters(adapters, 'all', 'sso')[0].name).toBe('企业 SSO Broker')
    expect(filterAdapters(adapters, 'ready', '')[0].id).toBe('rest-api')
  })

  it('builds theme presets and branding checklist', () => {
    const presets = buildThemePresets()
    const checklist = buildAppearanceChecklist({
      brandName: 'Acme PAM',
      accentColor: '#2563eb',
      themeMode: 'dark',
    })

    expect(presets.map((preset) => preset.name)).toEqual(['JumpServer 绿', '企业蓝', '审计深色'])
    expect(checklist.every((item) => item.ready)).toBe(true)
    expect(checklist.map((item) => item.title)).toContain('品牌名称')
  })
})
