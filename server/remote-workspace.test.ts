import { describe, expect, it } from 'vitest'
import type { Asset } from '../src/data'
import {
  REMOTE_ACTIVITY_LIMIT,
  activateRemoteSession,
  appendRemoteActivity,
  closeRemoteSession,
  createDefaultRemoteWorkspace,
  createDefaultRemoteWorkspaceState,
  getProtocolGateway,
  normalizeRemoteWorkspace,
  openRemoteSession,
} from './remote-workspace'

const windowsAsset: Asset = {
  id: 'asset-windows-01',
  name: 'Windows 2022',
  address: '172.17.200.59',
  platform: 'Windows',
  category: 'RDP',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 4,
  risk: '中',
}

const linuxAsset: Asset = {
  id: 'asset-linux-01',
  name: 'Ubuntu 22.04',
  address: '172.17.200.27',
  platform: 'Linux',
  category: 'SSH',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 8,
  risk: '低',
}

const databaseAsset: Asset = {
  id: 'asset-db-01',
  name: 'PostgreSQL',
  address: '172.17.200.88',
  platform: 'PostgreSQL',
  category: 'Database',
  org: 'DBA Team',
  connectivity: 'Ok',
  accounts: 5,
  risk: '高',
}

describe('remote workspace domain', () => {
  it('creates default state with protocol gateways and capabilities', () => {
    const workspace = createDefaultRemoteWorkspaceState()

    expect(workspace).toMatchObject({
      activeSessionId: '',
      sessions: [],
      tabs: [],
      activities: [],
      settings: {
        language: 'zh',
        theme: 'dark',
        density: 'normal',
        watermark: true,
        recording: true,
        resolution: '1600x900',
      },
    })
    expect(Object.keys(workspace.protocolGateways)).toEqual([
      'SSH',
      'SFTP',
      'RDP',
      'VNC',
      'Kubernetes',
      'Database',
      'RemoteApp',
    ])
    expect(workspace.protocolCapabilities).toMatchObject({
      SSH: { terminal: true, file: false, desktop: false },
      SFTP: { terminal: false, file: true, desktop: false },
      RDP: { terminal: false, file: false, desktop: true },
      VNC: { terminal: false, file: false, desktop: true },
      Kubernetes: { kubernetes: true },
      Database: { database: true },
      RemoteApp: { remoteApp: true },
    })
  })

  it('normalizes restored workspace with nested defaults', () => {
    const workspace = normalizeRemoteWorkspace({
      activeSessionId: 'S-restored',
      settings: {
        resolution: '1920x1080',
        watermark: false,
      },
      protocolGateways: {
        SSH: 'Custom SSH Gateway',
      },
      protocolCapabilities: {
        SSH: {
          terminal: true,
          file: true,
        },
      },
    })

    expect(workspace.activeSessionId).toBe('')
    expect(workspace.settings).toMatchObject({
      language: 'zh',
      theme: 'dark',
      density: 'normal',
      watermark: false,
      recording: true,
      resolution: '1920x1080',
    })
    expect(workspace.protocolGateways).toMatchObject({
      SSH: 'Custom SSH Gateway',
      RDP: 'Lion Web RDP',
      RemoteApp: 'Tinker RemoteApp Connector',
    })
    expect(workspace.protocolCapabilities.SSH).toMatchObject({
      terminal: true,
      file: true,
      desktop: false,
      recording: true,
    })
    expect(workspace.protocolCapabilities.RDP).toMatchObject({ desktop: true })
  })

  it('normalizes malformed restored values defensively', () => {
    const workspace = normalizeRemoteWorkspace({
      activeSessionId: 42,
      sessions: 'bad sessions',
      tabs: { bad: true },
      activities: 'bad activities',
      settings: 'bad settings',
      protocolGateways: 'bad gateways',
      protocolCapabilities: {
        SSH: 'bad ssh capabilities',
        RDP: {
          desktop: false,
          unknown: true,
        },
        BadProtocol: {
          terminal: true,
        },
      },
    })

    expect(workspace.activeSessionId).toBe('')
    expect(workspace.sessions).toEqual([])
    expect(workspace.tabs).toEqual([])
    expect(workspace.activities).toEqual([])
    expect(Object.keys(workspace.settings)).toEqual(['language', 'theme', 'density', 'watermark', 'recording', 'resolution'])
    expect(Object.keys(workspace.protocolGateways)).toEqual([
      'SSH',
      'SFTP',
      'RDP',
      'VNC',
      'Kubernetes',
      'Database',
      'RemoteApp',
    ])
    expect(workspace.protocolCapabilities.SSH).toMatchObject({ terminal: true, file: false })
    expect(workspace.protocolCapabilities.RDP).toMatchObject({ desktop: false, terminal: false })
    expect('unknown' in workspace.protocolCapabilities.RDP).toBe(false)
    expect('BadProtocol' in workspace.protocolCapabilities).toBe(false)
  })

  it('normalizes malformed array elements and remains usable', () => {
    const workspace = normalizeRemoteWorkspace({
      activeSessionId: 'missing-active-session',
      sessions: [
        null,
        'bad session',
        {
          sessionId: 'S-valid',
          assetId: 'asset-linux-01',
          assetName: 42,
          assetAddress: false,
          protocol: 'SSH',
          connectorKind: 'bad-kind',
          connectorLabel: 99,
          status: 'bad-status',
          gateway: 100,
          startedAt: null,
          closedAt: undefined,
          unknown: 'drop me',
        },
        {
          sessionId: 'S-bad-protocol',
          assetId: 'asset-bad',
          protocol: 'Telnet',
        },
        {
          sessionId: '',
          assetId: 'asset-empty-id',
          protocol: 'RDP',
        },
      ],
      tabs: [
        null,
        {
          sessionId: 'S-valid',
          title: 123,
          protocol: 'BadProtocol',
          active: 'yes',
          closed: 'no',
          openedAt: false,
          unknown: 'drop me',
        },
        {
          sessionId: 'S-orphan',
          title: 'Orphan',
          protocol: 'SSH',
        },
      ],
      activities: [
        null,
        {
          sessionId: 'S-valid',
          type: 'bad-type',
          title: 123,
          detail: false,
          time: null,
          unknown: 'drop me',
        },
        {
          sessionId: 'S-orphan',
          type: 'terminal',
          title: 'orphan',
          detail: 'drop',
          time: '10:00:00',
        },
      ],
    })

    expect(workspace.activeSessionId).toBe('')
    expect(workspace.sessions).toEqual([
      {
        sessionId: 'S-valid',
        assetId: 'asset-linux-01',
        assetName: '',
        assetAddress: '',
        protocol: 'SSH',
        connectorKind: 'native',
        connectorLabel: '原生连接器',
        status: '已连接',
        gateway: 'KoKo / Luna Web SSH',
        startedAt: '',
        closedAt: '',
      },
    ])
    expect(workspace.tabs).toEqual([
      {
        sessionId: 'S-valid',
        title: '',
        protocol: 'SSH',
        active: false,
        closed: false,
        openedAt: '',
      },
    ])
    expect(workspace.activities).toEqual([
      {
        sessionId: 'S-valid',
        type: 'lifecycle',
        title: '',
        detail: '',
        time: '',
      },
    ])

    expect(() =>
      openRemoteSession(workspace, {
        asset: windowsAsset,
        protocol: 'RDP',
        sessionId: 'S-000002-rdp-win',
        now: '10:01:00',
        connectorKind: 'development',
      }),
    ).not.toThrow()
  })

  it('opens an RDP session through the development connector', () => {
    const workspace = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000001-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    expect(workspace.activeSessionId).toBe('S-000001-rdp-win')
    expect(workspace.tabs).toHaveLength(1)
    expect(workspace.tabs[0]).toMatchObject({
      sessionId: 'S-000001-rdp-win',
      title: 'Windows 2022',
      protocol: 'RDP',
      active: true,
      closed: false,
    })
    expect(workspace.sessions[0]).toMatchObject({
      sessionId: 'S-000001-rdp-win',
      assetId: 'asset-windows-01',
      assetName: 'Windows 2022',
      protocol: 'RDP',
      connectorKind: 'development',
      connectorLabel: '开发模拟连接器',
      status: '已连接',
      gateway: 'Lion Web RDP',
      startedAt: '10:01:00',
    })
    expect(workspace.activities[0]).toMatchObject({
      sessionId: 'S-000001-rdp-win',
      type: 'lifecycle',
      title: '会话创建',
      detail: '通过 Lion Web RDP 打开 Windows 2022',
      time: '10:01:00',
    })
  })

  it('keeps only the newly opened tab active', () => {
    const sshWorkspace = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })

    const workspace = openRemoteSession(sshWorkspace, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000002-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    expect(workspace.activeSessionId).toBe('S-000002-rdp-win')
    expect(workspace.tabs).toEqual([
      expect.objectContaining({ sessionId: 'S-000001-ssh-linux', active: false, closed: false }),
      expect.objectContaining({ sessionId: 'S-000002-rdp-win', active: true, closed: false }),
    ])
  })

  it('activates an existing non-closed remote session', () => {
    const sshWorkspace = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })
    const rdpWorkspace = openRemoteSession(sshWorkspace, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000002-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    const workspace = activateRemoteSession(rdpWorkspace, 'S-000001-ssh-linux')

    expect(workspace.activeSessionId).toBe('S-000001-ssh-linux')
    expect(workspace.tabs).toEqual([
      expect.objectContaining({ sessionId: 'S-000001-ssh-linux', active: true }),
      expect.objectContaining({ sessionId: 'S-000002-rdp-win', active: false }),
    ])
  })

  it('reuses an open tab for the same asset and protocol', () => {
    const opened = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000001-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    const workspace = openRemoteSession(opened, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000002-rdp-win',
      now: '10:02:00',
      connectorKind: 'development',
    })

    expect(workspace.activeSessionId).toBe('S-000001-rdp-win')
    expect(workspace.sessions).toHaveLength(1)
    expect(workspace.tabs).toEqual([
      expect.objectContaining({
        sessionId: 'S-000001-rdp-win',
        title: 'Windows 2022',
        active: true,
        closed: false,
      }),
    ])
  })

  it('uses a unique title when opening a different protocol for the same asset name', () => {
    const rdpWorkspace = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000001-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    const workspace = openRemoteSession(rdpWorkspace, {
      asset: windowsAsset,
      protocol: 'VNC',
      sessionId: 'S-000002-vnc-win',
      now: '10:02:00',
      connectorKind: 'development',
    })

    expect(workspace.tabs.map((tab) => tab.title)).toEqual(['Windows 2022', 'Windows 2022 · VNC'])
  })

  it('switches to the adjacent tab when closing the active session', () => {
    const first = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })
    const second = openRemoteSession(first, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000002-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })
    const third = openRemoteSession(second, {
      asset: databaseAsset,
      protocol: 'Database',
      sessionId: 'S-000003-db',
      now: '10:02:00',
      connectorKind: 'development',
    })
    const activeMiddle = activateRemoteSession(third, 'S-000002-rdp-win')

    const workspace = closeRemoteSession(activeMiddle, 'S-000002-rdp-win', '10:03:00')

    expect(workspace.activeSessionId).toBe('S-000003-db')
    expect(workspace.tabs).toEqual([
      expect.objectContaining({ sessionId: 'S-000001-ssh-linux', active: false, closed: false }),
      expect.objectContaining({ sessionId: 'S-000002-rdp-win', active: false, closed: true }),
      expect.objectContaining({ sessionId: 'S-000003-db', active: true, closed: false }),
    ])
  })

  it('keeps the current active session when closing a non-active tab', () => {
    const first = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })
    const second = openRemoteSession(first, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000002-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    const workspace = closeRemoteSession(second, 'S-000001-ssh-linux', '10:02:00')

    expect(workspace.activeSessionId).toBe('S-000002-rdp-win')
    expect(workspace.tabs).toEqual([
      expect.objectContaining({ sessionId: 'S-000001-ssh-linux', active: false, closed: true }),
      expect.objectContaining({ sessionId: 'S-000002-rdp-win', active: true, closed: false }),
    ])
  })

  it('does not append close activity for an unknown session', () => {
    const workspace = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })

    const unchanged = closeRemoteSession(workspace, 'missing-session', '10:01:00')

    expect(unchanged).toEqual(workspace)
  })

  it('does not close when a session exists without a tab', () => {
    const workspace = normalizeRemoteWorkspace({
      activeSessionId: '',
      sessions: [
        {
          sessionId: 'S-valid',
          assetId: 'asset-linux-01',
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
      tabs: [],
      activities: [],
    })

    const unchanged = closeRemoteSession(workspace, 'S-valid', '10:01:00')

    expect(unchanged).toEqual(workspace)
  })

  it('appends activity and closes a session with lifecycle state', () => {
    const opened = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })
    const active = appendRemoteActivity(opened, 'S-000001-ssh-linux', {
      type: 'terminal',
      title: '执行命令',
      detail: 'whoami',
      time: '10:00:30',
    })

    const workspace = closeRemoteSession(active, 'S-000001-ssh-linux', '10:02:00')

    expect(workspace.activeSessionId).toBe('')
    expect(workspace.sessions[0]).toMatchObject({
      sessionId: 'S-000001-ssh-linux',
      status: '已关闭',
    })
    expect(workspace.tabs[0]).toMatchObject({
      sessionId: 'S-000001-ssh-linux',
      active: false,
      closed: true,
    })
    expect(workspace.activities).toEqual([
      expect.objectContaining({ title: '会话创建', type: 'lifecycle' }),
      expect.objectContaining({ title: '执行命令', type: 'terminal', detail: 'whoami' }),
      expect.objectContaining({
        sessionId: 'S-000001-ssh-linux',
        type: 'lifecycle',
        title: '会话关闭',
        detail: '用户关闭远程工作台标签页',
        time: '10:02:00',
      }),
    ])
  })

  it('returns gateways for every supported protocol', () => {
    expect(getProtocolGateway('SSH')).toBe('KoKo / Luna Web SSH')
    expect(getProtocolGateway('SFTP')).toBe('KoKo Web SFTP')
    expect(getProtocolGateway('RDP')).toBe('Lion Web RDP')
    expect(getProtocolGateway('VNC')).toBe('Lion Web VNC')
    expect(getProtocolGateway('Kubernetes')).toBe('KoKo Kubernetes Proxy')
    expect(getProtocolGateway('Database')).toBe('Chen Database Proxy')
    expect(getProtocolGateway('RemoteApp')).toBe('Tinker RemoteApp Connector')
  })

  it('keeps only the most recent remote activities', () => {
    const opened = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh-linux',
      now: '10:00:00',
      connectorKind: 'native',
    })

    const workspace = Array.from({ length: REMOTE_ACTIVITY_LIMIT + 3 }, (_, index) => index).reduce(
      (current, index) =>
        appendRemoteActivity(current, 'S-000001-ssh-linux', {
          type: 'terminal',
          title: `命令 ${index}`,
          detail: `echo ${index}`,
          time: `10:${String(index).padStart(2, '0')}:00`,
        }),
      opened,
    )

    expect(workspace.activities).toHaveLength(REMOTE_ACTIVITY_LIMIT)
    expect(workspace.activities[0]).toMatchObject({ title: '命令 3' })
    expect(workspace.activities.at(-1)).toMatchObject({ title: `命令 ${REMOTE_ACTIVITY_LIMIT + 2}` })
  })
})
