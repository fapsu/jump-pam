import type { Asset } from './data'

export type WebTerminalProtocolId = 'SSH' | 'SFTP' | 'RDP' | 'VNC'

export type WebTerminalProtocol = {
  id: WebTerminalProtocolId
  method: 'Web CLI' | 'Web SFTP' | 'Web GUI'
  accountLabel: string
  supported: boolean
  disabledReason: string
}

export function buildWebTerminalProtocols(asset: Asset): WebTerminalProtocol[] {
  const isSsh = asset.category === 'SSH'
  const isGui = asset.category === 'RDP'

  return [
    {
      id: 'SSH',
      method: 'Web CLI',
      accountLabel: defaultAccountLabel(asset),
      supported: isSsh,
      disabledReason: isSsh ? '' : '当前资产不支持 Web CLI',
    },
    {
      id: 'SFTP',
      method: 'Web SFTP',
      accountLabel: defaultAccountLabel(asset),
      supported: isSsh,
      disabledReason: isSsh ? '' : '当前资产不支持 Web SFTP',
    },
    {
      id: 'RDP',
      method: 'Web GUI',
      accountLabel: isGui ? 'RDP 账号' : defaultAccountLabel(asset),
      supported: isGui,
      disabledReason: isGui ? '' : webGuiDisabledReason(asset),
    },
    {
      id: 'VNC',
      method: 'Web GUI',
      accountLabel: isGui ? 'VNC 账号' : defaultAccountLabel(asset),
      supported: isGui,
      disabledReason: isGui ? '' : webGuiDisabledReason(asset),
    },
  ]
}

export function webTerminalSessionTitle(asset: Asset, target: string) {
  return `${asset.name} · ${target}`
}

function defaultAccountLabel(asset: Asset) {
  if (asset.category === 'SSH') return asset.platform === 'Windows' ? 'SSH 密码(administrator)' : 'SSH 密码(root)'
  return '资产账号'
}

function webGuiDisabledReason(asset: Asset) {
  if (asset.category === 'SSH') return `${asset.platform} SSH 资产不支持 VNC/RDP Web GUI`
  return `${asset.category} 资产不支持 VNC/RDP Web GUI`
}
