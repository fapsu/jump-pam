import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { createPamHttpServer, dispatchApi } from './api'
import { createPamStore, type PamState } from './store'

describe('PAM HTTP API dispatcher', () => {
  it('returns state through GET /api/state', async () => {
    const response = await dispatchApi(createPamStore(), 'GET', '/api/state')
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.appearance.brandName).toBe('JumpServer PAM')
    expect(body.assets.length).toBeGreaterThan(0)
  })

  it('keeps liveness green but blocks production readiness when risks exist', async () => {
    const store = createPamStore()

    const health = await dispatchApi(store, 'GET', '/api/health')
    const readiness = await dispatchApi(store, 'GET', '/api/readiness')
    const readinessReport = await dispatchApi(store, 'GET', '/api/readiness-report')
    const body = readiness.body as { ready: boolean; blockers: Array<{ id: string }> }
    const reportBody = readinessReport.body as { ready: boolean; blockers: Array<{ id: string }> }

    expect(health.status).toBe(200)
    expect(health.body).toEqual({ ok: true })
    expect(readiness.status).toBe(503)
    expect(body.ready).toBe(false)
    expect(body.blockers.length).toBeGreaterThan(0)
    expect(readinessReport.status).toBe(200)
    expect(reportBody.ready).toBe(false)
    expect(reportBody.blockers.length).toBeGreaterThan(0)
  })

  it('updates tickets and returns the full authoritative state', async () => {
    const store = createPamStore()
    const ticket = store.getState().tickets.find((item) => item.type === '命令复核')

    const response = await dispatchApi(store, 'PATCH', `/api/tickets/${ticket!.id}/transition`, {
      state: '已批准',
    })
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.workbench.commandState).toBe('已放行')
    expect(body.tickets.find((item) => item.id === ticket!.id)?.state).toBe('已批准')
  })

  it('rejects non-object direct dispatch bodies without mutating state', async () => {
    const store = createPamStore()
    const before = store.getState()

    const nullBody = await dispatchApi(store, 'POST', '/api/remote-workspace/open', null)
    const arrayBody = await dispatchApi(store, 'POST', '/api/remote-workspace/open', [])
    const stringBody = await dispatchApi(store, 'POST', '/api/remote-workspace/open', 'x')
    const numberBody = await dispatchApi(store, 'POST', '/api/remote-workspace/open', 42)
    const after = store.getState()

    expect(nullBody.status).toBe(400)
    expect(arrayBody.status).toBe(400)
    expect(stringBody.status).toBe(400)
    expect(numberBody.status).toBe(400)
    expect(after.remoteWorkspace).toEqual(before.remoteWorkspace)
    expect(after.auditLogs).toEqual(before.auditLogs)
  })

  it('returns 400 for invalid or non-object JSON request bodies before dispatch', async () => {
    const store = createPamStore()
    const before = store.getState()
    const server = createPamHttpServer(store)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo

    try {
      const invalidJson = await fetch(`http://127.0.0.1:${port}/api/remote-workspace/open`, {
        method: 'POST',
        body: '{',
      })
      const nullJson = await fetch(`http://127.0.0.1:${port}/api/remote-workspace/open`, {
        method: 'POST',
        body: 'null',
      })
      const arrayJson = await fetch(`http://127.0.0.1:${port}/api/remote-workspace/open`, {
        method: 'POST',
        body: '[]',
      })
      const stringJson = await fetch(`http://127.0.0.1:${port}/api/remote-workspace/open`, {
        method: 'POST',
        body: '"x"',
      })

      expect(invalidJson.status).toBe(400)
      expect(await invalidJson.json()).toMatchObject({ error: expect.any(String) })
      expect(nullJson.status).toBe(400)
      expect(await nullJson.json()).toMatchObject({ error: expect.any(String) })
      expect(arrayJson.status).toBe(400)
      expect(await arrayJson.json()).toMatchObject({ error: expect.any(String) })
      expect(stringJson.status).toBe(400)
      expect(await stringJson.json()).toMatchObject({ error: expect.any(String) })
      expect(store.getState().remoteWorkspace).toEqual(before.remoteWorkspace)
      expect(store.getState().auditLogs).toEqual(before.auditLogs)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('runs remote workspace open, activity, activate, and close through API state responses', async () => {
    const store = createPamStore()

    const open = await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: 'a-02',
      protocol: 'RDP',
    })
    const opened = open.body as PamState
    const sessionId = opened.remoteWorkspace.activeSessionId

    expect(open.status).toBe(200)
    expect(opened.remoteWorkspace.sessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      assetId: 'a-02',
      protocol: 'RDP',
      connectorKind: 'development',
    })

    const activity = await dispatchApi(store, 'POST', '/api/remote-workspace/activity', {
      sessionId,
      action: 'desktop-window-switch',
    })
    const activityState = activity.body as PamState

    expect(activity.status).toBe(200)
    expect(activityState.remoteWorkspace.activities.at(-1)).toMatchObject({
      sessionId,
      type: 'desktop',
      title: '切换窗口',
    })

    const activate = await dispatchApi(store, 'POST', '/api/remote-workspace/activate', {
      sessionId,
    })
    const activated = activate.body as PamState

    expect(activate.status).toBe(200)
    expect(activated.remoteWorkspace.activeSessionId).toBe(sessionId)

    const close = await dispatchApi(store, 'POST', '/api/remote-workspace/close', {
      sessionId,
    })
    const closed = close.body as PamState

    expect(close.status).toBe(200)
    expect(closed.remoteWorkspace.activeSessionId).toBe('')
    expect(closed.remoteWorkspace.sessions.find((session) => session.sessionId === sessionId)).toMatchObject({
      status: '已关闭',
    })
    expect(closed.auditLogs[0]).toMatchObject({
      action: '关闭远程工作台',
      target: 'Windows 2022 / RDP',
      result: '成功',
    })
  })

  it('reuses an existing remote workspace session through API without a fake open audit', async () => {
    const store = createPamStore()
    const firstOpen = await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: 'a-02',
      protocol: 'RDP',
    })
    const firstState = firstOpen.body as PamState
    const firstSessionId = firstState.remoteWorkspace.activeSessionId
    await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: 'a-01',
      protocol: 'SSH',
    })
    const beforeRepeat = store.getState()
    const openAuditCount = beforeRepeat.auditLogs.filter((log) => log.action === '打开远程工作台').length

    const repeatedOpen = await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: 'a-02',
      protocol: 'RDP',
    })
    const repeated = repeatedOpen.body as PamState

    expect(repeatedOpen.status).toBe(200)
    expect(repeated.remoteWorkspace.activeSessionId).toBe(firstSessionId)
    expect(repeated.remoteWorkspace.sessions.filter((session) => session.assetId === 'a-02' && session.protocol === 'RDP')).toHaveLength(1)
    expect(repeated.auditLogs.filter((log) => log.action === '打开远程工作台')).toHaveLength(openAuditCount)
    expect(repeated.auditLogs[0]).toEqual(beforeRepeat.auditLogs[0])
  })

  it('fails closed for invalid remote workspace input without fake audit success', async () => {
    const store = createPamStore()
    const before = store.getState()

    const invalidAsset = await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: 'missing-asset',
      protocol: 'RDP',
    })
    const invalidProtocol = await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: 'a-02',
      protocol: 'Telnet',
    })
    const invalidSession = await dispatchApi(store, 'POST', '/api/remote-workspace/activity', {
      sessionId: 'missing-session',
      action: 'kubectl-get-pods',
    })
    const after = store.getState()

    expect(invalidAsset.status).toBe(200)
    expect(invalidProtocol.status).toBe(200)
    expect(invalidSession.status).toBe(200)
    expect(after.remoteWorkspace).toEqual(before.remoteWorkspace)
    expect(after.auditLogs).toEqual(before.auditLogs)
  })

  it('fails closed when activating a missing, orphan, or closed remote workspace session', async () => {
    const baseState = createPamStore().getState()
    const orphanState: PamState = {
      ...baseState,
      remoteWorkspace: {
        ...baseState.remoteWorkspace,
        activeSessionId: 'S-valid',
        sessions: [
          {
            sessionId: 'S-valid',
            assetId: 'a-01',
            assetName: 'Ubuntu 22.04',
            assetAddress: '172.17.200.27',
            protocol: 'SSH',
            connectorKind: 'native',
            connectorLabel: '原生连接器',
            status: '已连接',
            gateway: 'KoKo / Luna Web SSH',
            startedAt: '10:00:00',
            closedAt: '',
          },
        ],
        tabs: [
          {
            sessionId: 'S-valid',
            title: 'Ubuntu 22.04',
            protocol: 'SSH',
            active: true,
            closed: false,
            openedAt: '10:00:00',
          },
          {
            sessionId: 'S-orphan',
            title: 'Orphan',
            protocol: 'SSH',
            active: false,
            closed: false,
            openedAt: '10:01:00',
          },
        ],
      },
    }
    const missingStore = createPamStore(orphanState)
    const missingResponse = await dispatchApi(missingStore, 'POST', '/api/remote-workspace/activate', {
      sessionId: 'missing-session',
    })
    const missingBody = missingResponse.body as PamState

    expect(missingResponse.status).toBe(200)
    expect(missingBody.remoteWorkspace).toEqual(orphanState.remoteWorkspace)
    expect(missingBody.auditLogs).toEqual(orphanState.auditLogs)

    const orphanStore = createPamStore(orphanState)
    const orphanResponse = await dispatchApi(orphanStore, 'POST', '/api/remote-workspace/activate', {
      sessionId: 'S-orphan',
    })
    const orphanBody = orphanResponse.body as PamState

    expect(orphanResponse.status).toBe(200)
    expect(orphanBody.remoteWorkspace).toEqual(orphanState.remoteWorkspace)
    expect(orphanBody.auditLogs).toEqual(orphanState.auditLogs)

    const closedState: PamState = {
      ...baseState,
      remoteWorkspace: {
        ...baseState.remoteWorkspace,
        activeSessionId: 'S-valid',
        sessions: [
          {
            sessionId: 'S-valid',
            assetId: 'a-01',
            assetName: 'Ubuntu 22.04',
            assetAddress: '172.17.200.27',
            protocol: 'SSH',
            connectorKind: 'native',
            connectorLabel: '原生连接器',
            status: '已连接',
            gateway: 'KoKo / Luna Web SSH',
            startedAt: '10:00:00',
            closedAt: '',
          },
          {
            sessionId: 'S-closed',
            assetId: 'a-02',
            assetName: 'Windows 2022',
            assetAddress: '172.17.200.59',
            protocol: 'RDP',
            connectorKind: 'development',
            connectorLabel: '开发模拟连接器',
            status: '已关闭',
            gateway: 'Lion Web RDP',
            startedAt: '10:01:00',
            closedAt: '10:02:00',
          },
        ],
        tabs: [
          {
            sessionId: 'S-valid',
            title: 'Ubuntu 22.04',
            protocol: 'SSH',
            active: true,
            closed: false,
            openedAt: '10:00:00',
          },
          {
            sessionId: 'S-closed',
            title: 'Windows 2022',
            protocol: 'RDP',
            active: false,
            closed: false,
            openedAt: '10:01:00',
          },
        ],
      },
    }
    const closedStore = createPamStore(closedState)

    const closedResponse = await dispatchApi(closedStore, 'POST', '/api/remote-workspace/activate', {
      sessionId: 'S-closed',
    })
    const closedBody = closedResponse.body as PamState

    expect(closedResponse.status).toBe(200)
    expect(closedBody.remoteWorkspace).toEqual(closedState.remoteWorkspace)
    expect(closedBody.auditLogs).toEqual(closedState.auditLogs)
  })

  it('rejects unknown routes with a structured error', async () => {
    const response = await dispatchApi(createPamStore(), 'POST', '/api/unknown')
    const body = response.body as { error: string }

    expect(response.status).toBe(404)
    expect(body.error).toBe('Not found')
  })
})
