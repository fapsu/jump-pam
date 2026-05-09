import { describe, expect, it } from 'vitest'
import type { Asset } from '../src/data'
import { dispatchApi } from './api'
import { createMemoryAccountAutomationWorker } from './accounts'
import { createMemoryAuditSink } from './audit'
import type { AuditCenterView } from './audit-center'
import { createMemoryRecordingSink, type SessionRecordingRecord } from './recording'
import { createMemorySsoVerifier } from './sso'
import type { SshAssetBinding, SshSessionBridge } from './ssh'
import { createInitialState, createPamStore, type PamState } from './store'
import { withReadyAdapters } from './test-helpers'

const localBinding: SshAssetBinding = {
  name: 'QA Linux SSH',
  address: '127.0.0.1',
  port: 2222,
  username: 'qauser',
  privateKeyPath: '/tmp/jumpserver-qa-ssh/id_ed25519',
  org: 'R&D Team',
}

const localAsset: Asset = {
  id: 'ssh-127-0-0-1-2222-qauser',
  name: 'QA Linux SSH',
  address: '127.0.0.1:2222',
  platform: 'Linux',
  category: 'SSH',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 1,
  risk: '低',
}

function createAuditCenterTestStore() {
  return createPamStore(createInitialState(), {
    auditSink: createMemoryAuditSink(),
    recordingSink: createMemoryRecordingSink(),
    stateSink: null,
  })
}

describe('audit center backend view', () => {
  it('exposes complete audit streams, recording replay, and online session monitoring state', async () => {
    const files = new Map<string, string>()
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: `qauser\n${command}\n`, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return {
          ok: true,
          path,
          entries: [...files.entries()].map(([filePath, contentBase64]) => ({
            name: filePath.split('/').pop() ?? filePath,
            path: filePath,
            type: 'file',
            size: Buffer.from(contentBase64, 'base64').length,
            owner: 'qauser',
            modified: '2026-05-08 11:20',
          })),
        }
      },
      async readFile(_binding, path) {
        const contentBase64 = files.get(path)
        return contentBase64
          ? { ok: true, path, fileName: path.split('/').pop() ?? path, size: Buffer.from(contentBase64, 'base64').length, contentBase64 }
          : { ok: false, path, error: 'not found' }
      },
      async writeFile(_binding, path, contentBase64) {
        files.set(path, contentBase64)
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
    }
    const baseState = withReadyAdapters(createPamStore().getState(), ['sso'])
    const store = createPamStore(
      {
        ...baseState,
        assets: [localAsset, ...baseState.assets],
        workbench: {
          ...baseState.workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        accountAutomation: createMemoryAccountAutomationWorker({
          rotate: { ok: true, total: 1, success: 1, evidence: 'qauser 密码已轮换' },
        }),
        auditSink: createMemoryAuditSink(),
        localSshBinding: localBinding,
        recordingSink: createMemoryRecordingSink(),
        sshSessionBridge: bridge,
        ssoVerifier: createMemorySsoVerifier({ acceptedCode: 'oidc-code', user: 'lin.yang' }),
      },
    )

    await store.completeSsoCallback('oidc', {
      code: 'oidc-code',
      state: 'state-1',
      redirectUri: 'https://pam.example.com/api/sso/oidc/callback',
    })
    const rotateTask = store.getState().accountTasks.find((task) => task.type === '账号改密')!
    await store.runAccountTask(rotateTask.id)
    store.connectAsset(localAsset.id)
    await store.executeSessionCommand('whoami')
    await store.openAssetFiles(localAsset.id)
    await store.uploadSessionFile('audit-upload.txt', Buffer.from('audit file').toString('base64'))
    await store.downloadSessionFile('/home/qauser/audit-upload.txt')

    const response = await dispatchApi(store, 'GET', '/api/audit-center')
    const body = response.body as AuditCenterView

    expect(response.status).toBe(200)
    expect(body.summary.map((item) => item.id)).toEqual([
      'login',
      'operation',
      'password-change',
      'session',
      'command',
      'file-transfer',
      'recording',
      'online',
    ])
    expect(body.loginLogs[0]).toMatchObject({ action: 'SSO 登录回调', result: '成功' })
    expect(body.passwordChangeLogs[0]).toMatchObject({ action: '账号改密', result: '成功' })
    expect(body.sessionAudits.length).toBeGreaterThanOrEqual(2)
    expect(body.commandAudits[0]).toMatchObject({ command: 'whoami', exitCode: 0 })
    expect(body.fileTransferAudits.map((event: { direction: string }) => event.direction)).toEqual(['download', 'upload'])
    expect(body.recordingReplay[0]).toMatchObject({
      sessionId: expect.stringMatching(/^S-/),
      eventCount: expect.any(Number),
      replayable: true,
    })
    expect(body.onlineSessions[0]).toMatchObject({
      assetId: localAsset.id,
      assetName: localAsset.name,
      mode: 'file',
      status: '已连接',
      monitored: false,
    })
  })

  it('allows replay, live monitoring, and forced disconnect through audit center actions', async () => {
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        auditSink: createMemoryAuditSink(),
        localSshBinding: localBinding,
        recordingSink: createMemoryRecordingSink(),
        sshSessionBridge: {
          async exec(_binding, command) {
            return { ok: true, stdout: command, stderr: '', exitCode: 0 }
          },
          async listFiles(_binding, path) {
            return { ok: true, path, entries: [] }
          },
          async readFile(_binding, path) {
            return { ok: false, path, error: 'not found' }
          },
          async writeFile(_binding, path, contentBase64) {
            return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
          },
        },
      },
    )

    const connected = store.connectAsset(localAsset.id)
    const sessionId = connected.workbench.connectorSession!.sessionId

    const replay = await dispatchApi(store, 'POST', '/api/audit-center/replay', { sessionId })
    const replayBody = replay.body as PamState
    expect(replayBody.auditCenter.selectedReplaySessionId).toBe(sessionId)
    expect(replayBody.auditLogs[0]).toMatchObject({ action: '录像回放', result: '成功' })

    const monitor = await dispatchApi(store, 'POST', '/api/audit-center/monitor', { sessionId })
    const monitorBody = monitor.body as PamState
    expect(monitorBody.auditCenter.monitoredSessionId).toBe(sessionId)
    expect(monitorBody.auditCenter.onlineSessions[0].monitored).toBe(true)

    const disconnect = await dispatchApi(store, 'POST', '/api/audit-center/disconnect', { sessionId })
    const disconnectBody = disconnect.body as PamState
    expect(disconnectBody.workbench.connectorSession).toBeNull()
    expect(disconnectBody.auditCenter.onlineSessions).toEqual([])
    expect(disconnectBody.auditLogs[0]).toMatchObject({ action: '强制断开在线会话', result: '成功' })
  })

  it('lists RDP remote workspace sessions in online monitoring and replay events', async () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-02', 'RDP')
    const sessionId = opened.remoteWorkspace.activeSessionId

    store.runRemoteWorkspaceActivity(sessionId, 'desktop-window-switch', {
      windowTitle: 'Settings window focused',
    })

    const view = store.getAuditCenter()
    const onlineSession = view.onlineSessions.find((session) => session.sessionId === sessionId)
    const replaySession = view.recordingReplay.find((session) => session.sessionId === sessionId)

    expect(onlineSession).toMatchObject({
      sessionId,
      assetId: 'a-02',
      assetName: 'Windows 2022',
      gateway: 'Lion Web RDP',
      mode: 'terminal',
      status: '已连接',
      commands: 0,
      fileEvents: 0,
      monitored: false,
    })
    expect(replaySession).toMatchObject({
      sessionId,
      assetId: 'a-02',
      assetName: 'Windows 2022',
      gateway: 'Lion Web RDP',
      eventCount: 2,
      replayable: true,
    })
    expect(replaySession?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'desktop',
        detail: '窗口切换：Settings window focused',
      }),
    ]))

    const response = await dispatchApi(store, 'GET', '/api/audit-center')
    const body = response.body as AuditCenterView

    expect(response.status).toBe(200)
    expect(body.onlineSessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      gateway: 'Lion Web RDP',
    })
    expect(body.recordingReplay.find((session) => session.sessionId === sessionId)?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ detail: '窗口切换：Settings window focused' }),
    ]))
  })

  it('removes closed database remote workspace sessions from online monitoring but keeps replay', () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-03', 'Database')
    const sessionId = opened.remoteWorkspace.activeSessionId

    store.runRemoteWorkspaceActivity(sessionId, 'db-select', { sql: 'select * from audit_log limit 1' })
    expect(store.getAuditCenter().onlineSessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      gateway: 'Chen Database Proxy',
      commands: 1,
      fileEvents: 0,
    })

    store.closeRemoteWorkspaceSession(sessionId)
    const view = store.getAuditCenter()

    expect(view.onlineSessions.find((session) => session.sessionId === sessionId)).toBeUndefined()
    expect(view.recordingReplay.find((session) => session.sessionId === sessionId)).toMatchObject({
      sessionId,
      assetId: 'a-03',
      assetName: 'DB-PostgreSQL',
      gateway: 'Chen Database Proxy',
      replayable: true,
    })
  })

  it('selects a remote workspace replay session through the audit center replay API', async () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-02', 'RDP')
    const sessionId = opened.remoteWorkspace.activeSessionId

    store.runRemoteWorkspaceActivity(sessionId, 'desktop-window-switch', {
      windowTitle: 'Settings window focused',
    })

    const replay = await dispatchApi(store, 'POST', '/api/audit-center/replay', { sessionId })
    const replayBody = replay.body as PamState
    const replaySession = replayBody.auditCenter.recordingReplay.find((session) => session.sessionId === sessionId)

    expect(replay.status).toBe(200)
    expect(replayBody.auditCenter.selectedReplaySessionId).toBe(sessionId)
    expect(replayBody.auditLogs[0]).toMatchObject({ action: '录像回放', target: 'Windows 2022', result: '成功' })
    expect(replaySession).toMatchObject({
      sessionId,
      gateway: 'Lion Web RDP',
      replayable: true,
    })
    expect(replaySession?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'desktop', detail: '窗口切换：Settings window focused' }),
    ]))
  })

  it('marks a remote workspace session as monitored through the audit center monitor API', async () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-02', 'RDP')
    const sessionId = opened.remoteWorkspace.activeSessionId

    const monitor = await dispatchApi(store, 'POST', '/api/audit-center/monitor', { sessionId })
    const monitorBody = monitor.body as PamState

    expect(monitor.status).toBe(200)
    expect(monitorBody.auditCenter.monitoredSessionId).toBe(sessionId)
    expect(monitorBody.auditCenter.onlineSessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      monitored: true,
    })
    expect(store.getAuditCenter().onlineSessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      monitored: true,
    })
  })

  it('does not leave fake monitor state when audit center monitor targets a missing online session', async () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-02', 'RDP')
    const monitoredSessionId = opened.remoteWorkspace.activeSessionId

    await dispatchApi(store, 'POST', '/api/audit-center/monitor', { sessionId: monitoredSessionId })
    const missing = await dispatchApi(store, 'POST', '/api/audit-center/monitor', { sessionId: 'S-missing-session' })
    const missingBody = missing.body as PamState

    expect(missing.status).toBe(200)
    expect(missingBody.auditCenter.monitoredSessionId).toBe(monitoredSessionId)
    expect(missingBody.auditCenter.onlineSessions.find((session) => session.sessionId === monitoredSessionId)).toMatchObject({
      monitored: true,
    })
    expect(missingBody.auditLogs[0]).toMatchObject({
      action: '在线会话监控',
      target: 'S-missing-session',
      result: '会话不存在',
    })
  })

  it('orders remote replay events so frontend reverse playback starts from lifecycle evidence', () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-02', 'RDP')
    const sessionId = opened.remoteWorkspace.activeSessionId

    store.runRemoteWorkspaceActivity(sessionId, 'desktop-window-switch', {
      windowTitle: 'Settings window focused',
    })

    const replaySession = store.getAuditCenter().recordingReplay.find((session) => session.sessionId === sessionId)!
    const frontendPlaybackDetails = [...replaySession.events].reverse().map((event) => event.detail)

    expect(replaySession.events.map((event) => event.detail)).toEqual([
      '窗口切换：Settings window focused',
      '会话创建：通过 Lion Web RDP 打开 Windows 2022',
    ])
    expect(frontendPlaybackDetails).toEqual([
      '会话创建：通过 Lion Web RDP 打开 Windows 2022',
      '窗口切换：Settings window focused',
    ])
  })

  it('sorts mixed legacy and remote replay sessions by latest evidence first', () => {
    const baseState = createInitialState()
    const legacyEvent: SessionRecordingRecord = {
      sessionId: 'S-legacy-old',
      assetId: 'a-01',
      protocol: 'SSH',
      gateway: 'KoKo / Luna Web SSH',
      user: 'Administrator',
      startedAt: '09:00:00',
      integrityHash: 'legacy-old-hash',
      persisted: true,
    }
    const store = createPamStore({
      ...baseState,
      recordingEvents: [legacyEvent],
      remoteWorkspace: {
        ...baseState.remoteWorkspace,
        sessions: [
          {
            sessionId: 'S-remote-new',
            assetId: 'a-02',
            assetName: 'Windows 2022',
            assetAddress: '172.17.200.59',
            protocol: 'RDP',
            connectorKind: 'development',
            connectorLabel: '开发模拟连接器',
            status: '已关闭',
            gateway: 'Lion Web RDP',
            startedAt: '09:30:00',
            closedAt: '10:06:00',
          },
          {
            sessionId: 'S-remote-middle',
            assetId: 'a-03',
            assetName: 'DB-PostgreSQL',
            assetAddress: '172.17.200.88',
            protocol: 'Database',
            connectorKind: 'development',
            connectorLabel: '开发模拟连接器',
            status: '已关闭',
            gateway: 'Chen Database Proxy',
            startedAt: '09:10:00',
            closedAt: '10:02:00',
          },
        ],
        activities: [
          {
            sessionId: 'S-remote-middle',
            type: 'lifecycle',
            title: '会话创建',
            detail: '通过 Chen Database Proxy 打开 DB-PostgreSQL',
            time: '10:02:00',
          },
          {
            sessionId: 'S-remote-new',
            type: 'lifecycle',
            title: '会话创建',
            detail: '通过 Lion Web RDP 打开 Windows 2022',
            time: '10:05:00',
          },
        ],
      },
    }, {
      auditSink: createMemoryAuditSink(),
      recordingSink: createMemoryRecordingSink(),
      stateSink: null,
    })

    const view = store.getAuditCenter()

    expect(view.recordingReplay.map((session) => session.sessionId)).toEqual([
      'S-remote-new',
      'S-remote-middle',
      'S-legacy-old',
    ])
    expect(view.summary.find((item) => item.id === 'recording')?.lastEvent).toBe(
      view.recordingReplay[0].lastHash.slice(0, 12),
    )
  })

  it('assigns unique stable ids to command and file transfer audit rows even when session and hash repeat', () => {
    const baseState = createInitialState()
    const duplicateRecordings: SessionRecordingRecord[] = [
      {
        kind: 'command',
        sessionId: 'S-duplicate',
        assetId: 'a-01',
        user: 'Administrator',
        command: 'whoami',
        stdout: 'root',
        stderr: '',
        exitCode: 0,
        recordedAt: '11:00:00',
        integrityHash: 'same-hash',
        persisted: false,
      },
      {
        kind: 'command',
        sessionId: 'S-duplicate',
        assetId: 'a-01',
        user: 'Administrator',
        command: 'pwd',
        stdout: '/',
        stderr: '',
        exitCode: 0,
        recordedAt: '11:00:00',
        integrityHash: 'same-hash',
        persisted: false,
      },
      {
        kind: 'file-transfer',
        sessionId: 'S-duplicate',
        assetId: 'a-01',
        user: 'Administrator',
        direction: 'upload',
        path: '/tmp/a.txt',
        size: 1,
        recordedAt: '11:00:00',
        integrityHash: 'same-hash',
        persisted: false,
      },
      {
        kind: 'file-transfer',
        sessionId: 'S-duplicate',
        assetId: 'a-01',
        user: 'Administrator',
        direction: 'download',
        path: '/tmp/b.txt',
        size: 2,
        recordedAt: '11:00:00',
        integrityHash: 'same-hash',
        persisted: false,
      },
    ]
    const store = createPamStore({
      ...baseState,
      recordingEvents: duplicateRecordings,
    }, {
      auditSink: createMemoryAuditSink(),
      recordingSink: createMemoryRecordingSink(),
      stateSink: null,
    })
    const view = store.getAuditCenter()

    expect(view.commandAudits.map((row) => row.id)).toHaveLength(2)
    expect(new Set(view.commandAudits.map((row) => row.id)).size).toBe(2)
    expect(view.fileTransferAudits.map((row) => row.id)).toHaveLength(2)
    expect(new Set(view.fileTransferAudits.map((row) => row.id)).size).toBe(2)

    const originalCommandId = view.commandAudits.find((row) => row.command === 'whoami')?.id
    const originalFileId = view.fileTransferAudits.find((row) => row.path === '/tmp/a.txt')?.id
    const withNewerEvents = createPamStore({
      ...baseState,
      recordingEvents: [
        {
          kind: 'command',
          sessionId: 'S-duplicate',
          assetId: 'a-01',
          user: 'Administrator',
          command: 'date',
          stdout: '2026-05-10',
          stderr: '',
          exitCode: 0,
          recordedAt: '11:01:00',
          integrityHash: 'newer-command-hash',
          persisted: false,
        },
        {
          kind: 'file-transfer',
          sessionId: 'S-duplicate',
          assetId: 'a-01',
          user: 'Administrator',
          direction: 'upload',
          path: '/tmp/newer.txt',
          size: 3,
          recordedAt: '11:01:00',
          integrityHash: 'newer-file-hash',
          persisted: false,
        },
        ...duplicateRecordings,
      ],
    }, {
      auditSink: createMemoryAuditSink(),
      recordingSink: createMemoryRecordingSink(),
      stateSink: null,
    })
    const updatedView = withNewerEvents.getAuditCenter()

    expect(updatedView.commandAudits.find((row) => row.command === 'whoami')?.id).toBe(originalCommandId)
    expect(updatedView.fileTransferAudits.find((row) => row.path === '/tmp/a.txt')?.id).toBe(originalFileId)
  })

  it('disconnects remote workspace sessions through the audit center and keeps replay evidence', async () => {
    const store = createAuditCenterTestStore()
    const opened = store.openRemoteWorkspace('a-03', 'Database')
    const sessionId = opened.remoteWorkspace.activeSessionId

    store.runRemoteWorkspaceActivity(sessionId, 'db-select', { sql: 'select 1' })

    const disconnect = await dispatchApi(store, 'POST', '/api/audit-center/disconnect', { sessionId })
    const disconnectBody = disconnect.body as PamState

    expect(disconnect.status).toBe(200)
    expect(disconnectBody.remoteWorkspace.sessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      status: '已关闭',
    })
    expect(disconnectBody.remoteWorkspace.tabs.find((tab) => tab.sessionId === sessionId)).toMatchObject({
      closed: true,
      active: false,
    })
    expect(disconnectBody.auditCenter.onlineSessions.find((session) => session.sessionId === sessionId)).toBeUndefined()
    expect(disconnectBody.auditCenter.recordingReplay.find((session) => session.sessionId === sessionId)).toMatchObject({
      sessionId,
      gateway: 'Chen Database Proxy',
      replayable: true,
    })
    expect(disconnectBody.auditLogs[0]).toMatchObject({ action: '强制断开在线会话', result: '成功' })
  })
})
