import type { ReadinessReport } from '../server/readiness'
import type { PamState } from '../server/store'
import type { NavItem, SectionId } from './data'

export type TopbarTone = 'green' | 'blue' | 'amber' | 'red' | 'slate' | 'violet'

export type GlobalSearchResult = {
  id: string
  title: string
  detail: string
  kind: string
  section: SectionId
  assetId?: string
}

export type TopbarNotification = {
  id: string
  title: string
  detail: string
  tone: TopbarTone
  section: SectionId
  assetId?: string
}

export function buildGlobalSearchResults(
  state: PamState,
  nav: NavItem[],
  query: string,
): GlobalSearchResult[] {
  const normalizedQuery = normalize(query)
  const moduleResults = nav.map((item) => ({
    id: `nav-${item.id}`,
    title: item.label,
    detail: `${item.group} · 打开模块`,
    kind: '模块',
    section: item.id,
  }))

  if (!normalizedQuery) return moduleResults.slice(0, 6)

  const candidates: GlobalSearchResult[] = [
    ...moduleResults,
    ...state.assets.map((asset) => ({
      id: `asset-${asset.id}`,
      title: asset.name,
      detail: `${asset.platform} · ${asset.address} · ${asset.org}`,
      kind: '资产',
      section: 'workbench' as const,
      assetId: asset.id,
    })),
    ...state.tickets.map((ticket) => ({
      id: `ticket-${ticket.id}`,
      title: `${ticket.id} ${ticket.type}`,
      detail: `${ticket.applicant} · ${ticket.target} · ${ticket.state}`,
      kind: '工单',
      section: 'tickets' as const,
    })),
    ...state.accountTasks.map((task) => ({
      id: `task-${task.id}`,
      title: task.name,
      detail: `${task.type} · ${task.scope} · ${task.status}`,
      kind: '账号任务',
      section: 'accounts' as const,
    })),
    ...state.organizations.map((org) => ({
      id: `org-${org.id}`,
      title: org.name,
      detail: `${org.code} · ${org.region} · ${org.isolation}`,
      kind: '组织',
      section: 'organizations' as const,
    })),
    ...state.roles.map((role) => ({
      id: `role-${role.id}`,
      title: role.name,
      detail: `${role.scope} · ${role.users} 用户`,
      kind: '角色',
      section: 'rbac' as const,
    })),
  ]

  return candidates
    .filter((item) => matches(item, normalizedQuery))
    .slice(0, 10)
}

export function buildTopbarNotifications(
  state: PamState,
  readiness: ReadinessReport,
): TopbarNotification[] {
  const pendingTickets = state.tickets.filter((ticket) => ticket.state === '待审批')
  const failedTasks = state.accountTasks.filter((task) => task.status === '失败')
  const runningTasks = state.accountTasks.filter((task) => task.status === '运行中')
  const notifications: TopbarNotification[] = []

  if (pendingTickets.length > 0) {
    notifications.push({
      id: 'pending-tickets',
      title: `${pendingTickets.length} 个工单待审批`,
      detail: pendingTickets.map((ticket) => ticket.id).join(', '),
      tone: 'amber',
      section: 'tickets',
    })
  }

  failedTasks.forEach((task) => {
    notifications.push({
      id: `failed-task-${task.id}`,
      title: `账号任务失败：${task.name}`,
      detail: task.evidence ?? `${task.success}/${task.total} 已完成`,
      tone: 'red',
      section: 'accounts',
    })
  })

  runningTasks.forEach((task) => {
    notifications.push({
      id: `running-task-${task.id}`,
      title: `账号任务运行中：${task.name}`,
      detail: `${task.success}/${task.total} · ${task.scope}`,
      tone: 'blue',
      section: 'accounts',
    })
  })

  readiness.blockers.slice(0, 4).forEach((blocker) => {
    notifications.push({
      id: `readiness-${blocker.id}`,
      title: `生产风险：${blocker.name}`,
      detail: `${blocker.risk} · ${blocker.detail}`,
      tone: blocker.risk.includes('失败') ? 'red' : 'amber',
      section: blocker.scope === 'storage' ? 'audit' : 'integrations',
    })
  })

  if (state.workbench.connectorSession) {
    notifications.push({
      id: `connector-${state.workbench.connectorSession.sessionId}`,
      title:
        state.workbench.connectorSession.status === '连接失败'
          ? '资产会话连接失败'
          : `资产会话${state.workbench.connectorSession.status}`,
      detail: state.workbench.connectorSession.message,
      tone: state.workbench.connectorSession.status === '连接失败' ? 'red' : 'green',
      section: 'workbench',
      assetId: state.workbench.connectorSession.assetId,
    })
  }

  return notifications.slice(0, 12)
}

function matches(item: GlobalSearchResult, query: string) {
  return normalize(`${item.title} ${item.detail} ${item.kind}`).includes(query)
}

function normalize(value: string) {
  return value.trim().toLowerCase()
}
