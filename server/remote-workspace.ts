import type { Asset } from '../src/data'

export const REMOTE_ACTIVITY_LIMIT = 200

export type RemoteProtocol = 'SSH' | 'SFTP' | 'RDP' | 'VNC' | 'Kubernetes' | 'Database' | 'RemoteApp'
export type RemoteConnectorKind = 'native' | 'development'
export type RemoteSessionStatus = '已连接' | '等待审批' | '连接失败' | '已关闭'
export type RemoteActivityType =
  | 'lifecycle'
  | 'terminal'
  | 'file'
  | 'desktop'
  | 'kubernetes'
  | 'database'
  | 'remote-app'
  | 'settings'

export type RemoteSession = {
  sessionId: string
  assetId: string
  assetName: string
  assetAddress: string
  protocol: RemoteProtocol
  connectorKind: RemoteConnectorKind
  connectorLabel: string
  status: RemoteSessionStatus
  gateway: string
  startedAt: string
  closedAt: string
}

export type RemoteTab = {
  sessionId: string
  title: string
  protocol: RemoteProtocol
  active: boolean
  closed: boolean
  openedAt: string
}

export type RemoteActivity = {
  sessionId: string
  type: RemoteActivityType
  title: string
  detail: string
  time: string
}

export type RemoteProtocolCapabilities = {
  terminal: boolean
  file: boolean
  desktop: boolean
  kubernetes: boolean
  database: boolean
  remoteApp: boolean
  recording: boolean
  watermark: boolean
}

export type RemoteWorkspaceState = {
  activeSessionId: string
  sessions: RemoteSession[]
  tabs: RemoteTab[]
  activities: RemoteActivity[]
  protocolGateways: Record<RemoteProtocol, string>
  protocolCapabilities: Record<RemoteProtocol, RemoteProtocolCapabilities>
  settings: {
    language: 'zh'
    theme: 'dark'
    density: 'normal'
    watermark: boolean
    recording: boolean
    resolution: string
  }
}

export type OpenRemoteSessionInput = {
  asset: Asset
  protocol: RemoteProtocol
  sessionId: string
  now: string
  connectorKind: RemoteConnectorKind
}

export const REMOTE_PROTOCOL_GATEWAYS: Record<RemoteProtocol, string> = {
  SSH: 'KoKo / Luna Web SSH',
  SFTP: 'KoKo Web SFTP',
  RDP: 'Lion Web RDP',
  VNC: 'Lion Web VNC',
  Kubernetes: 'KoKo Kubernetes Proxy',
  Database: 'Chen Database Proxy',
  RemoteApp: 'Tinker RemoteApp Connector',
}

export function createDefaultRemoteWorkspaceState(): RemoteWorkspaceState {
  return {
    activeSessionId: '',
    sessions: [],
    tabs: [],
    activities: [],
    protocolGateways: createDefaultProtocolGateways(),
    protocolCapabilities: createDefaultProtocolCapabilities(),
    settings: {
      language: 'zh',
      theme: 'dark',
      density: 'normal',
      watermark: true,
      recording: true,
      resolution: '1600x900',
    },
  }
}

export function createDefaultRemoteWorkspace(): RemoteWorkspaceState {
  return createDefaultRemoteWorkspaceState()
}

export function normalizeRemoteWorkspace(value: unknown): RemoteWorkspaceState {
  const fallback = createDefaultRemoteWorkspaceState()
  const restored = isPlainObject(value) ? value : {}
  const sessions = normalizeRemoteSessions(restored.sessions)
  const sessionById = new Map(sessions.map((session) => [session.sessionId, session]))
  const tabs = normalizeRemoteTabs(restored.tabs, sessionById)
  const activities = normalizeRemoteActivities(restored.activities, sessionById)
  const activeSessionId = normalizeActiveSessionId(restored.activeSessionId, tabs)

  return {
    ...fallback,
    activeSessionId,
    sessions,
    tabs: tabs.map((tab) => ({
      ...tab,
      active: tab.sessionId === activeSessionId,
    })),
    activities,
    protocolGateways: mergeProtocolGateways(fallback.protocolGateways, restored.protocolGateways),
    protocolCapabilities: mergeProtocolCapabilities(fallback.protocolCapabilities, restored.protocolCapabilities),
    settings: mergeRemoteSettings(fallback.settings, restored.settings),
  }
}

export function openRemoteSession(workspace: RemoteWorkspaceState, input: OpenRemoteSessionInput): RemoteWorkspaceState {
  const existingSession = workspace.sessions.find(
    (item) => item.assetId === input.asset.id && item.protocol === input.protocol && item.status !== '已关闭',
  )
  const existingTab = existingSession
    ? workspace.tabs.find((item) => item.sessionId === existingSession.sessionId && !item.closed)
    : undefined

  if (existingSession && existingTab) {
    return activateRemoteSession(workspace, existingSession.sessionId)
  }

  const gateway = getProtocolGateway(input.protocol)
  const session: RemoteSession = {
    sessionId: input.sessionId,
    assetId: input.asset.id,
    assetName: input.asset.name,
    assetAddress: input.asset.address,
    protocol: input.protocol,
    connectorKind: input.connectorKind,
    connectorLabel: connectorLabel(input.connectorKind),
    status: '已连接',
    gateway,
    startedAt: input.now,
    closedAt: '',
  }
  const tab: RemoteTab = {
    sessionId: input.sessionId,
    title: uniqueTabTitle(workspace.tabs, input.asset.name, input.protocol),
    protocol: input.protocol,
    active: true,
    closed: false,
    openedAt: input.now,
  }
  const withoutSession = workspace.sessions.filter((item) => item.sessionId !== input.sessionId)
  const withoutTab = workspace.tabs.filter((item) => item.sessionId !== input.sessionId)

  return {
    ...workspace,
    activeSessionId: input.sessionId,
    sessions: [...withoutSession, session],
    tabs: [...withoutTab.map((item) => ({ ...item, active: false })), tab],
    activities: trimRemoteActivities([
      ...workspace.activities.filter((item) => item.sessionId !== input.sessionId),
      {
        sessionId: input.sessionId,
        type: 'lifecycle',
        title: '会话创建',
        detail: `通过 ${gateway} 打开 ${input.asset.name}`,
        time: input.now,
      },
    ]),
  }
}

export function activateRemoteSession(workspace: RemoteWorkspaceState, sessionId: string): RemoteWorkspaceState {
  const tab = workspace.tabs.find((item) => item.sessionId === sessionId)
  if (!tab || tab.closed) return workspace

  return {
    ...workspace,
    activeSessionId: sessionId,
    tabs: workspace.tabs.map((item) => ({
      ...item,
      active: item.sessionId === sessionId,
    })),
  }
}

export function activateRemoteTab(workspace: RemoteWorkspaceState, sessionId: string): RemoteWorkspaceState {
  return activateRemoteSession(workspace, sessionId)
}

export function closeRemoteSession(workspace: RemoteWorkspaceState, sessionId: string, now: string): RemoteWorkspaceState {
  const closingIndex = workspace.tabs.findIndex((item) => item.sessionId === sessionId)
  const closingTab = closingIndex >= 0 ? workspace.tabs[closingIndex] : undefined
  const closingSession = workspace.sessions.find((item) => item.sessionId === sessionId)
  if (!closingTab || !closingSession) return workspace

  const tabs = workspace.tabs.map((item) =>
    item.sessionId === sessionId ? { ...item, active: false, closed: true } : item,
  )
  const nextActiveSessionId = nextActiveSessionAfterClose(workspace, tabs, closingIndex, closingTab)

  return {
    ...workspace,
    activeSessionId: nextActiveSessionId,
    sessions: workspace.sessions.map((item) =>
      item.sessionId === sessionId ? { ...item, status: '已关闭', closedAt: now } : item,
    ),
    tabs: tabs.map((item) => ({
      ...item,
      active: item.sessionId === nextActiveSessionId,
    })),
    activities: trimRemoteActivities([
      ...workspace.activities,
      {
        sessionId,
        type: 'lifecycle',
        title: '会话关闭',
        detail: '用户关闭远程工作台标签页',
        time: now,
      },
    ]),
  }
}

export function appendRemoteActivity(
  workspace: RemoteWorkspaceState,
  sessionId: string,
  activity: Omit<RemoteActivity, 'sessionId'>,
): RemoteWorkspaceState {
  return {
    ...workspace,
    activities: trimRemoteActivities([
      ...workspace.activities,
      {
        sessionId,
        ...activity,
      },
    ]),
  }
}

export function getProtocolGateway(protocol: RemoteProtocol) {
  return createDefaultProtocolGateways()[protocol]
}

export function remoteGateway(protocol: RemoteProtocol) {
  return getProtocolGateway(protocol)
}

function createDefaultProtocolGateways(): Record<RemoteProtocol, string> {
  return { ...REMOTE_PROTOCOL_GATEWAYS }
}

function createDefaultProtocolCapabilities(): Record<RemoteProtocol, RemoteProtocolCapabilities> {
  const base = {
    terminal: false,
    file: false,
    desktop: false,
    kubernetes: false,
    database: false,
    remoteApp: false,
    recording: true,
    watermark: true,
  }

  return {
    SSH: { ...base, terminal: true },
    SFTP: { ...base, file: true },
    RDP: { ...base, desktop: true },
    VNC: { ...base, desktop: true },
    Kubernetes: { ...base, kubernetes: true },
    Database: { ...base, database: true },
    RemoteApp: { ...base, remoteApp: true },
  }
}

function mergeProtocolCapabilities(
  fallback: Record<RemoteProtocol, RemoteProtocolCapabilities>,
  value: unknown,
): Record<RemoteProtocol, RemoteProtocolCapabilities> {
  const restored = isPlainObject(value) ? value : {}

  return (Object.keys(fallback) as RemoteProtocol[]).reduce<Record<RemoteProtocol, RemoteProtocolCapabilities>>(
    (capabilities, protocol) => {
      const protocolValue = restored[protocol]
      const protocolCapabilities = isPlainObject(protocolValue) ? protocolValue : {}

      return {
        ...capabilities,
        [protocol]: mergeCapability(fallback[protocol], protocolCapabilities),
      }
    },
    {} as Record<RemoteProtocol, RemoteProtocolCapabilities>,
  )
}

function normalizeRemoteSessions(value: unknown): RemoteSession[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((item): RemoteSession[] => {
    if (!isPlainObject(item)) return []
    if (!isNonEmptyString(item.sessionId) || !isNonEmptyString(item.assetId)) return []
    if (!isRemoteProtocol(item.protocol)) return []

    const connectorKind = isRemoteConnectorKind(item.connectorKind) ? item.connectorKind : 'native'
    return [
      {
        sessionId: item.sessionId,
        assetId: item.assetId,
        assetName: typeof item.assetName === 'string' ? item.assetName : '',
        assetAddress: typeof item.assetAddress === 'string' ? item.assetAddress : '',
        protocol: item.protocol,
        connectorKind,
        connectorLabel: typeof item.connectorLabel === 'string' ? item.connectorLabel : connectorLabel(connectorKind),
        status: isRemoteSessionStatus(item.status) ? item.status : '已连接',
        gateway: typeof item.gateway === 'string' ? item.gateway : getProtocolGateway(item.protocol),
        startedAt: typeof item.startedAt === 'string' ? item.startedAt : '',
        closedAt: typeof item.closedAt === 'string' ? item.closedAt : '',
      },
    ]
  })
}

function normalizeRemoteTabs(value: unknown, sessionById: Map<string, RemoteSession>): RemoteTab[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((item): RemoteTab[] => {
    if (!isPlainObject(item) || !isNonEmptyString(item.sessionId)) return []

    const session = sessionById.get(item.sessionId)
    if (!session) return []

    return [
      {
        sessionId: item.sessionId,
        title: typeof item.title === 'string' ? item.title : session.assetName,
        protocol: isRemoteProtocol(item.protocol) ? item.protocol : session.protocol,
        active: typeof item.active === 'boolean' ? item.active : false,
        closed: typeof item.closed === 'boolean' ? item.closed : false,
        openedAt: typeof item.openedAt === 'string' ? item.openedAt : session.startedAt,
      },
    ]
  })
}

function normalizeRemoteActivities(value: unknown, sessionById: Map<string, RemoteSession>): RemoteActivity[] {
  if (!Array.isArray(value)) return []

  return trimRemoteActivities(
    value.flatMap((item): RemoteActivity[] => {
      if (!isPlainObject(item) || !isNonEmptyString(item.sessionId)) return []
      if (!sessionById.has(item.sessionId)) return []

      return [
        {
          sessionId: item.sessionId,
          type: isRemoteActivityType(item.type) ? item.type : 'lifecycle',
          title: typeof item.title === 'string' ? item.title : '',
          detail: typeof item.detail === 'string' ? item.detail : '',
          time: typeof item.time === 'string' ? item.time : '',
        },
      ]
    }),
  )
}

function normalizeActiveSessionId(value: unknown, tabs: RemoteTab[]) {
  if (typeof value === 'string' && tabs.some((tab) => tab.sessionId === value && !tab.closed)) return value
  return tabs.find((tab) => tab.active && !tab.closed)?.sessionId ?? ''
}

function mergeProtocolGateways(
  fallback: Record<RemoteProtocol, string>,
  value: unknown,
): Record<RemoteProtocol, string> {
  const restored = isPlainObject(value) ? value : {}

  return (Object.keys(fallback) as RemoteProtocol[]).reduce<Record<RemoteProtocol, string>>(
    (gateways, protocol) => ({
      ...gateways,
      [protocol]: typeof restored[protocol] === 'string' ? restored[protocol] : fallback[protocol],
    }),
    {} as Record<RemoteProtocol, string>,
  )
}

function mergeRemoteSettings(
  fallback: RemoteWorkspaceState['settings'],
  value: unknown,
): RemoteWorkspaceState['settings'] {
  const restored = isPlainObject(value) ? value : {}

  return {
    language: restored.language === 'zh' ? restored.language : fallback.language,
    theme: restored.theme === 'dark' ? restored.theme : fallback.theme,
    density: restored.density === 'normal' ? restored.density : fallback.density,
    watermark: typeof restored.watermark === 'boolean' ? restored.watermark : fallback.watermark,
    recording: typeof restored.recording === 'boolean' ? restored.recording : fallback.recording,
    resolution: typeof restored.resolution === 'string' ? restored.resolution : fallback.resolution,
  }
}

function mergeCapability(
  fallback: RemoteProtocolCapabilities,
  value: Record<string, unknown>,
): RemoteProtocolCapabilities {
  return {
    terminal: typeof value.terminal === 'boolean' ? value.terminal : fallback.terminal,
    file: typeof value.file === 'boolean' ? value.file : fallback.file,
    desktop: typeof value.desktop === 'boolean' ? value.desktop : fallback.desktop,
    kubernetes: typeof value.kubernetes === 'boolean' ? value.kubernetes : fallback.kubernetes,
    database: typeof value.database === 'boolean' ? value.database : fallback.database,
    remoteApp: typeof value.remoteApp === 'boolean' ? value.remoteApp : fallback.remoteApp,
    recording: typeof value.recording === 'boolean' ? value.recording : fallback.recording,
    watermark: typeof value.watermark === 'boolean' ? value.watermark : fallback.watermark,
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isRemoteProtocol(value: unknown): value is RemoteProtocol {
  return (
    value === 'SSH' ||
    value === 'SFTP' ||
    value === 'RDP' ||
    value === 'VNC' ||
    value === 'Kubernetes' ||
    value === 'Database' ||
    value === 'RemoteApp'
  )
}

function isRemoteConnectorKind(value: unknown): value is RemoteConnectorKind {
  return value === 'native' || value === 'development'
}

function isRemoteSessionStatus(value: unknown): value is RemoteSessionStatus {
  return value === '已连接' || value === '等待审批' || value === '连接失败' || value === '已关闭'
}

function isRemoteActivityType(value: unknown): value is RemoteActivityType {
  return (
    value === 'lifecycle' ||
    value === 'terminal' ||
    value === 'file' ||
    value === 'desktop' ||
    value === 'kubernetes' ||
    value === 'database' ||
    value === 'remote-app' ||
    value === 'settings'
  )
}

function trimRemoteActivities(activities: RemoteActivity[]) {
  return activities.slice(-REMOTE_ACTIVITY_LIMIT)
}

function nextActiveSessionAfterClose(
  workspace: RemoteWorkspaceState,
  tabs: RemoteTab[],
  closingIndex: number,
  closingTab: RemoteTab | undefined,
) {
  if (!closingTab) return workspace.activeSessionId
  if (!closingTab.active && workspace.activeSessionId && tabs.some((item) => item.sessionId === workspace.activeSessionId && !item.closed)) {
    return workspace.activeSessionId
  }

  const right = tabs.slice(closingIndex + 1).find((item) => !item.closed)
  const left = tabs
    .slice(0, closingIndex)
    .reverse()
    .find((item) => !item.closed)

  return right?.sessionId ?? left?.sessionId ?? ''
}

function uniqueTabTitle(tabs: RemoteTab[], assetName: string, protocol: RemoteProtocol) {
  const openTitles = new Set(tabs.filter((item) => !item.closed).map((item) => item.title))
  if (!openTitles.has(assetName)) return assetName

  const protocolTitle = `${assetName} · ${protocol}`
  if (!openTitles.has(protocolTitle)) return protocolTitle

  let index = 2
  while (openTitles.has(`${protocolTitle} (${index})`)) {
    index += 1
  }
  return `${protocolTitle} (${index})`
}

function connectorLabel(kind: RemoteConnectorKind) {
  return kind === 'development' ? '开发模拟连接器' : '原生连接器'
}
