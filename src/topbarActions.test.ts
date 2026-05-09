import { describe, expect, it } from 'vitest'
import type { PamState } from '../server/store'
import type { ReadinessReport } from '../server/readiness'
import { assets, navItems, tickets } from './data'
import { buildGlobalSearchResults, buildTopbarNotifications } from './topbarActions'

const baseState = {
  assets,
  tickets,
  accountTasks: [
    {
      id: 'task-rotate',
      name: '生产账号改密',
      type: '账号改密',
      schedule: '手动',
      scope: 'DB + root',
      status: '失败',
      lastRun: '刚刚',
      total: 4,
      success: 2,
      evidence: '执行失败：密码策略不满足',
    },
  ],
  roles: [],
  organizations: [],
  adapters: [],
  auditLogs: [],
  workbench: {
    connectorSession: {
      sessionId: 'S-1',
      assetId: 'a-01',
      protocol: 'SSH',
      status: '已连接',
      gateway: 'KoKo / Luna Web SSH',
      startedAt: '刚刚',
      message: '本地 SSH 直连已建立：qauser@127.0.0.1:2222',
    },
  },
} as unknown as PamState

const readiness = {
  ready: false,
  mode: 'production',
  checkedAt: '02:15:00',
  blockers: [
    {
      id: 'adapter:vault',
      scope: 'adapter',
      name: 'HashiCorp Vault',
      risk: '缺少生产配置',
      detail: 'PAM_VAULT_ADDR',
    },
  ],
  warnings: [],
} satisfies ReadinessReport

describe('topbar actions', () => {
  it('builds global search results across modules and assets', () => {
    const results = buildGlobalSearchResults(baseState, navItems, 'linux')

    expect(results.some((item) => item.title === 'Ubuntu 22.04')).toBe(true)
    expect(results.find((item) => item.title === 'Ubuntu 22.04')).toMatchObject({
      section: 'workbench',
      assetId: 'a-01',
      kind: '资产',
    })
  })

  it('limits empty global search to primary modules', () => {
    const results = buildGlobalSearchResults(baseState, navItems, '')

    expect(results).toHaveLength(6)
    expect(results[0]).toMatchObject({
      title: '仪表盘',
      section: 'dashboard',
      kind: '模块',
    })
  })

  it('builds actionable topbar notifications from tickets, tasks, readiness, and sessions', () => {
    const notifications = buildTopbarNotifications(baseState, readiness)

    expect(notifications.map((item) => item.title)).toEqual(
      expect.arrayContaining([
        '2 个工单待审批',
        '账号任务失败：生产账号改密',
        '生产风险：HashiCorp Vault',
        '资产会话已连接',
      ]),
    )
    expect(notifications.find((item) => item.title === '2 个工单待审批')).toMatchObject({
      section: 'tickets',
      tone: 'amber',
    })
  })
})
