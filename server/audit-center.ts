import type { SessionRecordingRecord } from './recording'
import type { ConnectorSession, PamState } from './store'

export type AuditSummaryId =
  | 'login'
  | 'operation'
  | 'password-change'
  | 'session'
  | 'command'
  | 'file-transfer'
  | 'recording'
  | 'online'

export type AuditCenterSummary = {
  id: AuditSummaryId
  label: string
  total: number
  status: '正常' | '关注' | '风险'
  description: string
  lastEvent: string
}

export type AuditCenterLogRow = {
  id: string
  time: string
  user: string
  action: string
  target: string
  result: string
  hash: string
  persisted: boolean
}

export type AuditCenterSessionRow = {
  id: string
  sessionId: string
  assetId: string
  assetName: string
  gateway: string
  protocol: string
  user: string
  startedAt: string
  status: string
  hash: string
  persisted: boolean
}

export type AuditCenterCommandRow = {
  id: string
  sessionId: string
  assetId: string
  assetName: string
  user: string
  command: string
  exitCode: number | null
  stdout: string
  stderr: string
  recordedAt: string
  hash: string
  persisted: boolean
}

export type AuditCenterFileTransferRow = {
  id: string
  sessionId: string
  assetId: string
  assetName: string
  user: string
  direction: 'upload' | 'download'
  path: string
  size: number
  recordedAt: string
  hash: string
  persisted: boolean
}

export type AuditCenterReplayEvent = {
  type: string
  time: string
  detail: string
  hash: string
  persisted: boolean
}

export type AuditCenterReplaySession = {
  sessionId: string
  assetId: string
  assetName: string
  gateway: string
  startedAt: string
  eventCount: number
  replayable: boolean
  status: '证据完整' | '内存证据' | '证据缺失'
  lastHash: string
  events: AuditCenterReplayEvent[]
}

export type AuditCenterOnlineSession = {
  sessionId: string
  assetId: string
  assetName: string
  user: string
  gateway: string
  mode: ConnectorSession['mode']
  status: ConnectorSession['status']
  startedAt: string
  lastActivity: string
  commands: number
  fileEvents: number
  recordingHash: string
  monitored: boolean
}

export type AuditCenterView = {
  selectedReplaySessionId: string
  monitoredSessionId: string
  generatedAt: string
  summary: AuditCenterSummary[]
  loginLogs: AuditCenterLogRow[]
  operationLogs: AuditCenterLogRow[]
  passwordChangeLogs: AuditCenterLogRow[]
  sessionAudits: AuditCenterSessionRow[]
  commandAudits: AuditCenterCommandRow[]
  fileTransferAudits: AuditCenterFileTransferRow[]
  recordingReplay: AuditCenterReplaySession[]
  onlineSessions: AuditCenterOnlineSession[]
}

export function createEmptyAuditCenterView(): AuditCenterView {
  return {
    selectedReplaySessionId: '',
    monitoredSessionId: '',
    generatedAt: '',
    summary: createSummary({
      login: 0,
      operation: 0,
      passwordChange: 0,
      session: 0,
      command: 0,
      fileTransfer: 0,
      recording: 0,
      online: 0,
    }, '初始化'),
    loginLogs: [],
    operationLogs: [],
    passwordChangeLogs: [],
    sessionAudits: [],
    commandAudits: [],
    fileTransferAudits: [],
    recordingReplay: [],
    onlineSessions: [],
  }
}

export function buildAuditCenterView(state: PamState): AuditCenterView {
  const selectedReplaySessionId = state.auditCenter?.selectedReplaySessionId ?? ''
  const monitoredSessionId = state.auditCenter?.monitoredSessionId ?? ''
  const auditRows = state.auditLogs.map(toAuditLogRow)
  const loginLogs = auditRows.filter((log) => isLoginAction(log.action))
  const passwordChangeLogs = auditRows.filter((log) => isPasswordChangeAction(log.action))
  const operationLogs = auditRows.filter((log) => !isLoginAction(log.action) && !isPasswordChangeAction(log.action))
  const recordingRowIds = buildRecordingRowIds(state.recordingEvents)
  const sessionAudits = state.recordingEvents.filter(isSessionManifest).map((event) => ({
    id: recordingRowIds.get(event) ?? recordingEventFingerprint(event),
    sessionId: event.sessionId,
    assetId: event.assetId,
    assetName: assetName(state, event.assetId),
    gateway: event.gateway,
    protocol: event.protocol,
    user: event.user,
    startedAt: event.startedAt,
    status: event.persisted ? '已持久化' : '未持久化',
    hash: event.integrityHash,
    persisted: event.persisted,
  }))
  const commandAudits = state.recordingEvents.filter(isCommandRecording).map((event) => ({
    id: recordingRowIds.get(event) ?? recordingEventFingerprint(event),
    sessionId: event.sessionId,
    assetId: event.assetId,
    assetName: assetName(state, event.assetId),
    user: event.user,
    command: event.command,
    exitCode: event.exitCode,
    stdout: event.stdout,
    stderr: event.stderr,
    recordedAt: event.recordedAt,
    hash: event.integrityHash,
    persisted: event.persisted,
  }))
  const fileTransferAudits = state.recordingEvents.filter(isFileTransferRecording).map((event) => ({
    id: recordingRowIds.get(event) ?? recordingEventFingerprint(event),
    sessionId: event.sessionId,
    assetId: event.assetId,
    assetName: assetName(state, event.assetId),
    user: event.user,
    direction: event.direction,
    path: event.path,
    size: event.size,
    recordedAt: event.recordedAt,
    hash: event.integrityHash,
    persisted: event.persisted,
  }))
  const recordingReplay = buildReplaySessions(state)
  const onlineSessions = buildOnlineSessions(state, monitoredSessionId)

  return {
    selectedReplaySessionId,
    monitoredSessionId,
    generatedAt: currentTime(),
    summary: createSummary({
      login: loginLogs.length,
      operation: operationLogs.length,
      passwordChange: passwordChangeLogs.length,
      session: sessionAudits.length,
      command: commandAudits.length,
      fileTransfer: fileTransferAudits.length,
      recording: recordingReplay.length,
      online: onlineSessions.length,
    }, recordingReplay[0]?.lastHash.slice(0, 12) ?? auditRows[0]?.hash.slice(0, 12) ?? '无事件'),
    loginLogs,
    operationLogs,
    passwordChangeLogs,
    sessionAudits,
    commandAudits,
    fileTransferAudits,
    recordingReplay,
    onlineSessions,
  }
}

function createSummary(counts: {
  login: number
  operation: number
  passwordChange: number
  session: number
  command: number
  fileTransfer: number
  recording: number
  online: number
}, lastEvent: string): AuditCenterSummary[] {
  return [
    { id: 'login', label: '登录日志', total: counts.login, status: '正常', description: 'SSO、MFA、登录复核事件', lastEvent },
    { id: 'operation', label: '操作日志', total: counts.operation, status: '正常', description: '配置、工单、适配器与管理动作', lastEvent },
    { id: 'password-change', label: '改密日志', total: counts.passwordChange, status: counts.passwordChange > 0 ? '正常' : '关注', description: '账号改密与密文访问审计', lastEvent },
    { id: 'session', label: '会话审计', total: counts.session, status: counts.session > 0 ? '正常' : '关注', description: '资产连接和会话开始记录', lastEvent },
    { id: 'command', label: '命令审计', total: counts.command, status: counts.command > 0 ? '正常' : '关注', description: '命令、退出码和输出摘要', lastEvent },
    { id: 'file-transfer', label: '文件传输审计', total: counts.fileTransfer, status: counts.fileTransfer > 0 ? '正常' : '关注', description: '上传、下载和文件大小', lastEvent },
    { id: 'recording', label: '录像回放', total: counts.recording, status: counts.recording > 0 ? '正常' : '关注', description: '会话录像证据时间线', lastEvent },
    { id: 'online', label: '在线监控', total: counts.online, status: counts.online > 0 ? '正常' : '关注', description: '当前在线会话和监控动作', lastEvent },
  ]
}

function toAuditLogRow(log: PamState['auditLogs'][number], index: number): AuditCenterLogRow {
  if ('sequence' in log) {
    return {
      id: `audit-${log.sequence}`,
      time: log.time,
      user: log.user,
      action: log.action,
      target: log.target,
      result: log.result,
      hash: log.hash,
      persisted: log.persisted,
    }
  }

  return {
    id: `seed-${index}-${log.time}-${log.action}`,
    time: log.time,
    user: log.user,
    action: log.action,
    target: log.target,
    result: log.result,
    hash: 'seed',
    persisted: false,
  }
}

function buildReplaySessions(state: PamState): AuditCenterReplaySession[] {
  const groups = new Map<string, SessionRecordingRecord[]>()
  for (const event of state.recordingEvents) {
    groups.set(event.sessionId, [...(groups.get(event.sessionId) ?? []), event])
  }

  const recordingReplay: AuditCenterReplaySession[] = [...groups.entries()].map(([sessionId, events]) => {
    const manifest = events.find(isSessionManifest)
    const first = events[events.length - 1]
    const last = events[0]
    const assetId = manifest?.assetId ?? first?.assetId ?? ''
    const persisted = events.every((event) => event.persisted)
    return {
      sessionId,
      assetId,
      assetName: assetName(state, assetId),
      gateway: manifest?.gateway ?? '会话录像',
      startedAt: manifest?.startedAt ?? recordingTime(first),
      eventCount: events.length,
      replayable: events.length > 0 && events.some((event) => event.persisted),
      status: persisted ? '证据完整' : events.length > 0 ? '内存证据' : '证据缺失',
      lastHash: last?.integrityHash ?? '',
      events: events.map((event) => ({
        type: recordingKind(event),
        time: recordingTime(event),
        detail: recordingDetail(event),
        hash: event.integrityHash,
        persisted: event.persisted,
      })),
    }
  })

  return sortReplaySessions([...recordingReplay, ...buildRemoteReplaySessions(state)])
}

function buildOnlineSessions(state: PamState, monitoredSessionId: string): AuditCenterOnlineSession[] {
  const session = state.workbench.connectorSession
  const workbenchSession = !session || (session.status !== '已连接' && session.status !== '等待审批')
    ? []
    : [buildWorkbenchOnlineSession(state, session, monitoredSessionId)]

  return [...workbenchSession, ...buildRemoteOnlineSessions(state, monitoredSessionId)]
}

function buildWorkbenchOnlineSession(
  state: PamState,
  session: ConnectorSession,
  monitoredSessionId: string,
): AuditCenterOnlineSession {
  const events = state.recordingEvents.filter((event) => event.sessionId === session.sessionId)
  const lastEvent = events[0]
  return {
    sessionId: session.sessionId,
    assetId: session.assetId,
    assetName: assetName(state, session.assetId),
    user: state.auth.currentUser,
    gateway: session.gateway,
    mode: session.mode,
    status: session.status,
    startedAt: session.startedAt,
    lastActivity: lastEvent ? recordingTime(lastEvent) : session.startedAt,
    commands: events.filter(isCommandRecording).length,
    fileEvents: events.filter((event) => isFileTransferRecording(event) || isFileListRecording(event)).length,
    recordingHash: lastEvent?.integrityHash ?? '',
    monitored: monitoredSessionId === session.sessionId,
  }
}

function buildRemoteReplaySessions(state: PamState): AuditCenterReplaySession[] {
  return state.remoteWorkspace.sessions.flatMap((session): AuditCenterReplaySession[] => {
    const activities = state.remoteWorkspace.activities.filter((activity) => activity.sessionId === session.sessionId)
    if (activities.length === 0) return []

    const events = activities.map((activity, index): AuditCenterReplayEvent => ({
      type: activity.type,
      time: activity.time,
      detail: remoteActivityDetail(activity),
      hash: remoteActivityHash(activity, index),
      persisted: false,
    })).reverse()
    const newestEvent = events[0]

    return [{
      sessionId: session.sessionId,
      assetId: session.assetId,
      assetName: session.assetName || assetName(state, session.assetId),
      gateway: session.gateway,
      startedAt: session.startedAt,
      eventCount: events.length,
      replayable: true,
      status: '内存证据',
      lastHash: newestEvent?.hash ?? '',
      events,
    }]
  })
}

function buildRemoteOnlineSessions(state: PamState, monitoredSessionId: string): AuditCenterOnlineSession[] {
  return state.remoteWorkspace.sessions.flatMap((session): AuditCenterOnlineSession[] => {
    if (!isOnlineRemoteSessionStatus(session.status)) return []

    const activities = state.remoteWorkspace.activities.filter((activity) => activity.sessionId === session.sessionId)
    const lastActivity = activities[activities.length - 1]

    return [{
      sessionId: session.sessionId,
      assetId: session.assetId,
      assetName: session.assetName || assetName(state, session.assetId),
      user: state.auth.currentUser,
      gateway: session.gateway,
      mode: remoteSessionMode(session.protocol),
      status: session.status,
      startedAt: session.startedAt,
      lastActivity: lastActivity?.time || session.startedAt,
      commands: activities.filter(isRemoteCommandActivity).length,
      fileEvents: activities.filter(isRemoteFileActivity).length,
      recordingHash: lastActivity ? remoteActivityHash(lastActivity, activities.length - 1) : '',
      monitored: monitoredSessionId === session.sessionId,
    }]
  })
}

function assetName(state: PamState, assetId: string) {
  return state.assets.find((asset) => asset.id === assetId)?.name ?? assetId
}

function isLoginAction(action: string) {
  return action.includes('登录') || action.includes('MFA') || action.includes('认证')
}

function isPasswordChangeAction(action: string) {
  return action.includes('改密') || action.includes('密文') || action.includes('备份密钥')
}

function isSessionManifest(event: SessionRecordingRecord): event is Extract<SessionRecordingRecord, { gateway: string }> {
  return !('kind' in event)
}

function isCommandRecording(event: SessionRecordingRecord): event is Extract<SessionRecordingRecord, { kind: 'command' }> {
  return 'kind' in event && event.kind === 'command'
}

function isFileListRecording(event: SessionRecordingRecord): event is Extract<SessionRecordingRecord, { kind: 'file-list' }> {
  return 'kind' in event && event.kind === 'file-list'
}

function isFileTransferRecording(event: SessionRecordingRecord): event is Extract<SessionRecordingRecord, { kind: 'file-transfer' }> {
  return 'kind' in event && event.kind === 'file-transfer'
}

function recordingKind(event: SessionRecordingRecord) {
  if (isSessionManifest(event)) return '会话开始'
  if (isCommandRecording(event)) return '命令执行'
  if (isFileTransferRecording(event)) return '文件传输'
  return '文件列表'
}

function recordingTime(event: SessionRecordingRecord) {
  return 'recordedAt' in event ? event.recordedAt : event.startedAt
}

function recordingDetail(event: SessionRecordingRecord) {
  if (isSessionManifest(event)) return `${event.gateway} · ${event.protocol}`
  if (isCommandRecording(event)) return `${event.command} · exit=${event.exitCode ?? '-'}`
  if (isFileTransferRecording(event)) return `${event.direction === 'upload' ? '上传' : '下载'} ${event.path} · ${event.size} B`
  return `${event.path} · ${event.entryCount} 项`
}

function buildRecordingRowIds(events: SessionRecordingRecord[]) {
  const occurrences = new Map<string, number>()
  const ids = new Map<SessionRecordingRecord, string>()

  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    const fingerprint = recordingEventFingerprint(event)
    const occurrence = (occurrences.get(fingerprint) ?? 0) + 1
    occurrences.set(fingerprint, occurrence)
    ids.set(event, `${fingerprint}-${occurrence}`)
  }

  return ids
}

function recordingEventFingerprint(event: SessionRecordingRecord) {
  const payload = isSessionManifest(event)
    ? ['session', event.sessionId, event.assetId, event.gateway, event.protocol, event.user, event.startedAt, event.integrityHash]
    : isCommandRecording(event)
      ? [
          'command',
          event.sessionId,
          event.assetId,
          event.user,
          event.recordedAt,
          event.integrityHash,
          event.command,
          event.exitCode,
          event.stdout,
          event.stderr,
        ]
      : isFileTransferRecording(event)
        ? [
            'file-transfer',
            event.sessionId,
            event.assetId,
            event.user,
            event.recordedAt,
            event.integrityHash,
            event.direction,
            event.path,
            event.size,
          ]
        : [
            'file-list',
            event.sessionId,
            event.assetId,
            event.user,
            event.recordedAt,
            event.integrityHash,
            event.path,
            event.entryCount,
            event.entries,
          ]

  return `recording-${encodeURIComponent(JSON.stringify(payload))}`
}

function sortReplaySessions(sessions: AuditCenterReplaySession[]) {
  return [...sessions].sort((left, right) => {
    const latest = replaySessionLatestTime(right).localeCompare(replaySessionLatestTime(left))
    if (latest !== 0) return latest

    const startedAt = right.startedAt.localeCompare(left.startedAt)
    if (startedAt !== 0) return startedAt

    return right.sessionId.localeCompare(left.sessionId)
  })
}

function replaySessionLatestTime(session: AuditCenterReplaySession) {
  return [session.startedAt, ...session.events.map((event) => event.time)]
    .filter(Boolean)
    .sort()
    .at(-1) ?? ''
}

function isOnlineRemoteSessionStatus(status: PamState['remoteWorkspace']['sessions'][number]['status']): status is ConnectorSession['status'] {
  return status === '已连接' || status === '等待审批'
}

function remoteSessionMode(protocol: PamState['remoteWorkspace']['sessions'][number]['protocol']): ConnectorSession['mode'] {
  return protocol === 'SFTP' ? 'file' : 'terminal'
}

function isRemoteCommandActivity(activity: PamState['remoteWorkspace']['activities'][number]) {
  return activity.type === 'terminal' || activity.type === 'kubernetes' || activity.type === 'database'
}

function isRemoteFileActivity(activity: PamState['remoteWorkspace']['activities'][number]) {
  return activity.type === 'file'
}

function remoteActivityDetail(activity: PamState['remoteWorkspace']['activities'][number]) {
  return `${remoteActivityTitle(activity)}：${activity.detail}`
}

function remoteActivityTitle(activity: PamState['remoteWorkspace']['activities'][number]) {
  if (activity.type === 'desktop' && activity.title === '切换窗口') return '窗口切换'
  return activity.title
}

function remoteActivityHash(activity: PamState['remoteWorkspace']['activities'][number], index: number) {
  return `remote-${activity.sessionId}-${index + 1}`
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
