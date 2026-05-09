import type { PamState } from './store'

export type ReadinessBlocker = {
  id: string
  scope: 'adapter' | 'storage'
  name: string
  risk: string
  detail: string
}

export type ReadinessReport = {
  ready: boolean
  mode: 'production'
  checkedAt: string
  blockers: ReadinessBlocker[]
  warnings: ReadinessBlocker[]
}

export type ReadinessOptions = {
  now?: () => string
}

export function evaluateProductionReadiness(
  state: PamState,
  options: ReadinessOptions = {},
): ReadinessReport {
  const blockers = [
    ...adapterBlockers(state),
    ...storageBlockers(state),
  ]

  return {
    ready: blockers.length === 0,
    mode: 'production',
    checkedAt: options.now?.() ?? currentTime(),
    blockers,
    warnings: [],
  }
}

function adapterBlockers(state: PamState): ReadinessBlocker[] {
  return state.adapters
    .filter((adapter) => adapter.id !== 'rest-api')
    .filter((adapter) =>
      adapter.risk === '缺少生产配置' ||
      adapter.risk === '生产连接失败' ||
      adapter.risk === '等待生产探测',
    )
    .map((adapter) => ({
      id: `adapter:${adapter.id}`,
      scope: 'adapter' as const,
      name: adapter.name,
      risk: adapter.risk,
      detail: adapter.missing.length > 0 ? adapter.missing.join(', ') : adapter.lastError || adapter.endpoint,
    }))
}

function storageBlockers(state: PamState): ReadinessBlocker[] {
  return [
    {
      id: 'storage:audit',
      name: '审计持久化',
      risk: state.auditStorage.risk,
      detail: state.auditStorage.lastError || state.auditStorage.sink,
    },
    {
      id: 'storage:recording',
      name: '会话录像证据',
      risk: state.recordingStorage.risk,
      detail: state.recordingStorage.lastError || state.recordingStorage.sink,
    },
    {
      id: 'storage:state',
      name: '业务状态快照',
      risk: state.stateStorage.risk,
      detail: state.stateStorage.lastError || state.stateStorage.sink,
    },
  ]
    .filter((storage) => isBlockingRisk(storage.risk))
    .map((storage) => ({
      ...storage,
      scope: 'storage' as const,
    }))
}

function isBlockingRisk(risk: string) {
  return risk.includes('缺少') || risk.includes('失败')
}

function currentTime() {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Shanghai',
  }).format(new Date())
}
