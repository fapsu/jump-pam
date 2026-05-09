import { describe, expect, it } from 'vitest'
import type { Asset } from './data'
import {
  buildProtocolEntrances,
  buildRemoteAssetGroups,
  remoteActivityLabel,
  remoteProtocolActions,
  remoteProtocolLabel,
  remoteTabTitle,
} from './remoteWorkspace'

const baseAsset = {
  address: '127.0.0.1',
  platform: 'Linux',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 1,
  risk: '低',
} satisfies Omit<Asset, 'id' | 'name' | 'category'>

function asset(id: string, name: string, category: Asset['category']): Asset {
  return {
    ...baseAsset,
    id,
    name,
    category,
  }
}

describe('remote workspace helpers', () => {
  it('groups remote assets by fixed non-empty category order with counts', () => {
    const assets = [
      asset('db-1', 'PostgreSQL', 'Database'),
      asset('ssh-1', 'Ubuntu', 'SSH'),
      asset('rdp-1', 'Windows', 'RDP'),
      asset('ssh-2', 'CentOS', 'SSH'),
      asset('k8s-1', 'Production', 'Kubernetes'),
      asset('app-1', 'Navicat', 'RemoteApp'),
      asset('web-1', 'JumpServer', 'Web'),
    ]

    const groups = buildRemoteAssetGroups(assets)

    expect(groups.map((group) => group.category)).toEqual([
      'SSH',
      'RDP',
      'Database',
      'Kubernetes',
      'RemoteApp',
      'Web',
    ])
    expect(groups.map((group) => group.label)).toEqual([
      'SSH (2)',
      'RDP (1)',
      'Database (1)',
      'Kubernetes (1)',
      'RemoteApp (1)',
      'Web (1)',
    ])
    expect(groups[0].assets.map((item) => item.id)).toEqual(['ssh-1', 'ssh-2'])
  })

  it('builds protocol entrances for supported asset categories', () => {
    expect(buildProtocolEntrances(asset('ssh-1', 'Ubuntu', 'SSH'))).toEqual(['SSH', 'SFTP'])
    expect(buildProtocolEntrances(asset('rdp-1', 'Windows', 'RDP'))).toEqual(['RDP', 'VNC'])
    expect(buildProtocolEntrances(asset('k8s-1', 'Production', 'Kubernetes'))).toEqual(['Kubernetes'])
    expect(buildProtocolEntrances(asset('db-1', 'PostgreSQL', 'Database'))).toEqual(['Database'])
    expect(buildProtocolEntrances(asset('app-1', 'Navicat', 'RemoteApp'))).toEqual(['RemoteApp'])
  })

  it('formats protocol labels and tab titles', () => {
    expect(remoteProtocolLabel('SSH')).toBe('SSH Web CLI')
    expect(remoteProtocolLabel('SFTP')).toBe('SFTP 文件管理')
    expect(remoteProtocolLabel('Kubernetes')).toBe('Kubernetes')
    expect(remoteProtocolLabel('Database')).toBe('Database Explorer')
    expect(remoteTabTitle({ title: 'Ubuntu', protocol: 'SSH' })).toBe('Ubuntu · SSH Web CLI')
  })

  it('does not mutate input assets while grouping', () => {
    const assets = [
      asset('ssh-1', 'Ubuntu', 'SSH'),
      asset('db-1', 'PostgreSQL', 'Database'),
    ]
    const before = structuredClone(assets)

    const groups = buildRemoteAssetGroups(assets)

    expect(assets).toEqual(before)
    expect(groups[0].assets).not.toBe(assets)
  })

  it('does not create protocol entrances for Web or unknown categories', () => {
    expect(buildProtocolEntrances(asset('web-1', 'JumpServer', 'Web'))).toEqual([])
    expect(buildProtocolEntrances({ category: 'Telnet' })).toEqual([])
  })

  it('keeps category sorting fixed for duplicate and unordered assets', () => {
    const groups = buildRemoteAssetGroups([
      asset('web-1', 'JumpServer', 'Web'),
      asset('rdp-1', 'Windows A', 'RDP'),
      asset('ssh-1', 'Linux A', 'SSH'),
      asset('rdp-2', 'Windows B', 'RDP'),
      asset('ssh-2', 'Linux B', 'SSH'),
    ])

    expect(groups.map((group) => group.category)).toEqual(['SSH', 'RDP', 'Web'])
    expect(groups.map((group) => group.assets.map((item) => item.id))).toEqual([
      ['ssh-1', 'ssh-2'],
      ['rdp-1', 'rdp-2'],
      ['web-1'],
    ])
  })

  it('labels RemoteApp, RDP, and VNC protocols', () => {
    expect(remoteProtocolLabel('RemoteApp')).toBe('RemoteApp')
    expect(remoteProtocolLabel('RDP')).toBe('RDP Web GUI')
    expect(remoteProtocolLabel('VNC')).toBe('VNC Web GUI')
  })

  it('maps protocol-scoped remote workspace actions', () => {
    expect(remoteProtocolActions('RDP').map((action) => [action.id, action.label])).toEqual([
      ['desktop-window-switch', '窗口切换'],
      ['desktop-resolution', '分辨率调整'],
    ])
    expect(remoteProtocolActions('RemoteApp').map((action) => [action.id, action.label])).toEqual([
      ['remote-app-window', '应用窗口激活'],
    ])
    expect(remoteActivityLabel('切换窗口')).toBe('窗口切换')
    expect(remoteActivityLabel('RemoteApp 窗口')).toBe('应用窗口激活')
  })
})
