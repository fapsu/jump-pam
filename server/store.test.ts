import { describe, expect, it } from 'vitest'
import { createMemoryAccountAutomationWorker } from './accounts'
import { createPamStore, type PamState } from './store'
import type { RemoteProtocol } from './remote-workspace'

describe('PAM backend store', () => {
  it('exposes a serializable state shared by frontend and backend', () => {
    const store = createPamStore(undefined, {
      accountAutomation: createMemoryAccountAutomationWorker({
        collect: { ok: true, total: 2, success: 2, evidence: '发现账号：root, qauser' },
      }),
    })
    const state = store.getState()

    expect(state.organizations.length).toBeGreaterThan(0)
    expect(state.assets.length).toBeGreaterThan(0)
    expect(state.appearance.brandName).toBe('JumpServer PAM')
    expect(state.stateStorage.risk).toBe('缺少状态持久化')
    expect(() => JSON.stringify(state)).not.toThrow()
    expect(JSON.stringify(state)).not.toContain('function')
  })

  it('keeps command review state consistent when a command ticket is approved or rejected', () => {
    const store = createPamStore()
    const commandTicket = store.getState().tickets.find((ticket) => ticket.type === '命令复核')

    expect(commandTicket).toBeDefined()
    expect(store.transitionTicket(commandTicket!.id, '已批准').workbench.commandState).toBe('已放行')
    expect(store.transitionTicket(commandTicket!.id, '已拒绝').workbench.commandState).toBe('已拒绝')
  })

  it('runs account automation tasks through backend state, not frontend-only state', async () => {
    const store = createPamStore(undefined, {
      accountAutomation: createMemoryAccountAutomationWorker({
        collect: { ok: true, total: 2, success: 2, evidence: '发现账号：root, deploy' },
      }),
    })
    const collectTask = store.getState().accountTasks.find((task) => task.type === '账号收集')

    expect(collectTask).toBeDefined()
    const state = await store.runAccountTask(collectTask!.id)
    const updated = state.accountTasks.find((task) => task.id === collectTask!.id)

    expect(updated?.status).toBe('成功')
    expect(updated?.lastRun).toBe('刚刚')
    expect(updated?.success).toBeGreaterThan(0)
    expect(updated?.evidence).toBe('发现账号：root, deploy')
  })

  it('updates branding and access rules through explicit backend actions', () => {
    const store = createPamStore()
    const rule = store.getState().accessRules[0]

    expect(store.toggleAccessRule(rule.id).accessRules[0].enabled).toBe(!rule.enabled)

    const state = store.updateAppearance({
      brandName: 'Acme PAM',
      accentColor: '#2563eb',
      themeMode: 'dark',
    })

    expect(state.appearance).toEqual({
      brandName: 'Acme PAM',
      accentColor: '#2563eb',
      themeMode: 'dark',
    })
  })

  it('opens non-SSH remote protocols through the development connector and audits each open', () => {
    const store = createPamStore()
    const cases: Array<{ assetId: string; protocol: RemoteProtocol }> = [
      { assetId: 'a-02', protocol: 'RDP' },
      { assetId: 'a-02', protocol: 'VNC' },
      { assetId: 'a-04', protocol: 'Kubernetes' },
      { assetId: 'a-03', protocol: 'Database' },
      { assetId: 'a-05', protocol: 'RemoteApp' },
    ]

    for (const item of cases) {
      const state = store.openRemoteWorkspace(item.assetId, item.protocol)
      const asset = state.assets.find((candidate) => candidate.id === item.assetId)!
      const session = state.remoteWorkspace.sessions.find(
        (candidate) => candidate.assetId === item.assetId && candidate.protocol === item.protocol,
      )

      expect(session).toMatchObject({
        assetId: item.assetId,
        protocol: item.protocol,
        connectorKind: 'development',
        connectorLabel: '开发模拟连接器',
        status: '已连接',
      })
      expect(state.auditLogs[0]).toMatchObject({
        user: 'Administrator',
        action: '打开远程工作台',
        target: `${asset.name} / ${item.protocol}`,
        result: '开发模拟连接器',
      })
    }
  })

  it('opens SSH and SFTP remote protocols through the native connector', () => {
    const store = createPamStore()

    const sshState = store.openRemoteWorkspace('a-01', 'SSH')
    const sftpState = store.openRemoteWorkspace('a-01', 'SFTP')

    expect(sshState.remoteWorkspace.sessions.find((session) => session.protocol === 'SSH')).toMatchObject({
      assetId: 'a-01',
      protocol: 'SSH',
      connectorKind: 'native',
      connectorLabel: '原生连接器',
    })
    expect(sftpState.remoteWorkspace.sessions.find((session) => session.protocol === 'SFTP')).toMatchObject({
      assetId: 'a-01',
      protocol: 'SFTP',
      connectorKind: 'native',
      connectorLabel: '原生连接器',
    })
    expect(sftpState.auditLogs[0]).toMatchObject({
      action: '打开远程工作台',
      target: 'Ubuntu 22.04 / SFTP',
      result: '真实连接器',
    })
  })

  it('reuses an existing remote workspace session without a fake open audit', () => {
    const store = createPamStore()
    const firstState = store.openRemoteWorkspace('a-02', 'RDP')
    const firstSessionId = firstState.remoteWorkspace.activeSessionId
    store.openRemoteWorkspace('a-01', 'SSH')
    const beforeRepeat = store.getState()
    const openAuditCount = beforeRepeat.auditLogs.filter((log) => log.action === '打开远程工作台').length

    const repeated = store.openRemoteWorkspace('a-02', 'RDP')

    expect(repeated.remoteWorkspace.activeSessionId).toBe(firstSessionId)
    expect(repeated.remoteWorkspace.sessions.filter((session) => session.assetId === 'a-02' && session.protocol === 'RDP')).toHaveLength(1)
    expect(repeated.auditLogs.filter((log) => log.action === '打开远程工作台')).toHaveLength(openAuditCount)
    expect(repeated.auditLogs[0]).toEqual(beforeRepeat.auditLogs[0])
  })

  it('closes the active remote session, switches active tab, and writes close audit', () => {
    const store = createPamStore()
    const first = store.openRemoteWorkspace('a-01', 'SSH').remoteWorkspace.activeSessionId
    const secondState = store.openRemoteWorkspace('a-02', 'RDP')
    const second = secondState.remoteWorkspace.activeSessionId

    const state = store.closeRemoteWorkspaceSession(second)

    expect(state.remoteWorkspace.activeSessionId).toBe(first)
    expect(state.remoteWorkspace.sessions.find((session) => session.sessionId === second)).toMatchObject({
      status: '已关闭',
    })
    expect(state.remoteWorkspace.tabs.find((tab) => tab.sessionId === second)).toMatchObject({
      active: false,
      closed: true,
    })
    expect(state.remoteWorkspace.tabs.find((tab) => tab.sessionId === first)).toMatchObject({
      active: true,
      closed: false,
    })
    expect(state.auditLogs[0]).toMatchObject({
      user: 'Administrator',
      action: '关闭远程工作台',
      target: 'Windows 2022 / RDP',
      result: '成功',
    })
  })

  it('does not audit close for invalid sessions or orphan tabs', () => {
    const store = createPamStore()
    const opened = store.openRemoteWorkspace('a-01', 'SSH')
    const auditCount = opened.auditLogs.length

    const invalidClose = store.closeRemoteWorkspaceSession('missing-session')

    expect(invalidClose.remoteWorkspace).toEqual(opened.remoteWorkspace)
    expect(invalidClose.auditLogs).toHaveLength(auditCount)
    expect(invalidClose.auditLogs[0]).toEqual(opened.auditLogs[0])

    const baseState = createPamStore().getState()
    const orphanState: PamState = {
      ...baseState,
      remoteWorkspace: {
        ...baseState.remoteWorkspace,
        activeSessionId: 'S-orphan',
        sessions: [],
        tabs: [
          {
            sessionId: 'S-orphan',
            title: 'Orphan',
            protocol: 'SSH',
            active: true,
            closed: false,
            openedAt: '10:00:00',
          },
        ],
      },
    }
    const orphanStore = createPamStore(orphanState)
    const orphanClosed = orphanStore.closeRemoteWorkspaceSession('S-orphan')

    expect(orphanClosed.remoteWorkspace).toEqual(orphanState.remoteWorkspace)
    expect(orphanClosed.auditLogs).toHaveLength(orphanState.auditLogs.length)
  })

  it('appends Kubernetes and database protocol activity with matching audit actions', () => {
    const store = createPamStore()
    const kubeSessionId = store.openRemoteWorkspace('a-04', 'Kubernetes').remoteWorkspace.activeSessionId
    const kubeState = store.runRemoteWorkspaceActivity(kubeSessionId, 'kubectl-get-pods')

    expect(kubeState.remoteWorkspace.activities.at(-1)).toMatchObject({
      sessionId: kubeSessionId,
      type: 'kubernetes',
      title: 'kubectl get pods',
    })
    expect(kubeState.auditLogs[0]).toMatchObject({
      action: 'kubectl get pods',
      target: 'Kubernetes / Kubernetes',
      result: '成功',
    })

    const dbSessionId = store.openRemoteWorkspace('a-03', 'Database').remoteWorkspace.activeSessionId
    const dbState = store.runRemoteWorkspaceActivity(dbSessionId, 'db-select')

    expect(dbState.remoteWorkspace.activities.at(-1)).toMatchObject({
      sessionId: dbSessionId,
      type: 'database',
      title: 'SELECT 查询',
    })
    expect(dbState.auditLogs[0]).toMatchObject({
      action: '执行数据库查询',
      target: 'DB-PostgreSQL / Database',
      result: '成功',
    })
  })

  it('activates an existing remote workspace tab through the store method', () => {
    const store = createPamStore()
    const first = store.openRemoteWorkspace('a-01', 'SSH').remoteWorkspace.activeSessionId
    store.openRemoteWorkspace('a-02', 'RDP')

    const state = store.activateRemoteWorkspaceSession(first)

    expect(state.remoteWorkspace.activeSessionId).toBe(first)
    expect(state.remoteWorkspace.tabs.find((tab) => tab.sessionId === first)).toMatchObject({ active: true })
    expect(state.remoteWorkspace.tabs.filter((tab) => tab.active)).toHaveLength(1)
  })

  it('does not activate invalid, orphan, or closed remote sessions', () => {
    const invalidStore = createPamStore()
    const opened = invalidStore.openRemoteWorkspace('a-01', 'SSH')
    const invalidActivated = invalidStore.activateRemoteWorkspaceSession('missing-session')

    expect(invalidActivated.remoteWorkspace).toEqual(opened.remoteWorkspace)
    expect(invalidActivated.auditLogs).toEqual(opened.auditLogs)

    const baseState = createPamStore().getState()
    const activeSession = {
      sessionId: 'S-valid',
      assetId: 'a-01',
      assetName: 'Ubuntu 22.04',
      assetAddress: '172.17.200.27',
      protocol: 'SSH' as const,
      connectorKind: 'native' as const,
      connectorLabel: '原生连接器',
      status: '已连接' as const,
      gateway: 'KoKo / Luna Web SSH',
      startedAt: '10:00:00',
      closedAt: '',
    }
    const orphanState: PamState = {
      ...baseState,
      remoteWorkspace: {
        ...baseState.remoteWorkspace,
        activeSessionId: 'S-valid',
        sessions: [activeSession],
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
    const orphanStore = createPamStore(orphanState)
    const orphanActivated = orphanStore.activateRemoteWorkspaceSession('S-orphan')

    expect(orphanActivated.remoteWorkspace).toEqual(orphanState.remoteWorkspace)
    expect(orphanActivated.auditLogs).toEqual(orphanState.auditLogs)

    const closedState: PamState = {
      ...baseState,
      remoteWorkspace: {
        ...baseState.remoteWorkspace,
        activeSessionId: 'S-valid',
        sessions: [
          activeSession,
          {
            ...activeSession,
            sessionId: 'S-closed',
            status: '已关闭',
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
            title: 'Closed',
            protocol: 'SSH',
            active: false,
            closed: false,
            openedAt: '10:01:00',
          },
        ],
      },
    }
    const closedStore = createPamStore(closedState)
    const closedActivated = closedStore.activateRemoteWorkspaceSession('S-closed')

    expect(closedActivated.remoteWorkspace).toEqual(closedState.remoteWorkspace)
    expect(closedActivated.auditLogs).toEqual(closedState.auditLogs)
  })
})
