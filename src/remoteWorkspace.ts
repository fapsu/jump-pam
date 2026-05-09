import type { RemoteProtocol } from '../server/remote-workspace'
import type { Asset } from './data'

export type { RemoteProtocol } from '../server/remote-workspace'

export const REMOTE_ASSET_CATEGORY_ORDER = [
  'SSH',
  'RDP',
  'Database',
  'Kubernetes',
  'RemoteApp',
  'Web',
] as const satisfies readonly Asset['category'][]

export type RemoteAssetCategory = (typeof REMOTE_ASSET_CATEGORY_ORDER)[number]
export type RemoteAssetLike = {
  category: string
}

export type RemoteAssetGroup<T extends RemoteAssetLike = Asset> = {
  category: RemoteAssetCategory
  label: string
  assets: T[]
}

const PROTOCOL_ENTRANCES_BY_CATEGORY = {
  SSH: ['SSH', 'SFTP'],
  RDP: ['RDP', 'VNC'],
  Database: ['Database'],
  Kubernetes: ['Kubernetes'],
  RemoteApp: ['RemoteApp'],
  Web: [],
} as const satisfies Record<RemoteAssetCategory, readonly RemoteProtocol[]>

const REMOTE_PROTOCOL_LABELS = {
  SSH: 'SSH Web CLI',
  SFTP: 'SFTP 文件管理',
  RDP: 'RDP Web GUI',
  VNC: 'VNC Web GUI',
  Kubernetes: 'Kubernetes',
  Database: 'Database Explorer',
  RemoteApp: 'RemoteApp',
} as const satisfies Record<RemoteProtocol, string>

export const REMOTE_WORKSPACE_ACTIONS = [
  {
    id: 'desktop-window-switch',
    label: '窗口切换',
    protocols: ['RDP', 'VNC'],
  },
  {
    id: 'desktop-resolution',
    label: '分辨率调整',
    protocols: ['RDP', 'VNC'],
  },
  {
    id: 'kubectl-get-pods',
    label: 'kubectl get pods',
    protocols: ['Kubernetes'],
  },
  {
    id: 'kubectl-describe-pod',
    label: 'kubectl describe pod',
    protocols: ['Kubernetes'],
  },
  {
    id: 'db-select',
    label: 'SELECT 查询',
    protocols: ['Database'],
  },
  {
    id: 'db-dangerous-sql',
    label: '危险 SQL 复核',
    protocols: ['Database'],
  },
  {
    id: 'remote-app-window',
    label: '应用窗口激活',
    protocols: ['RemoteApp'],
  },
] as const satisfies readonly {
  id: string
  label: string
  protocols: readonly RemoteProtocol[]
}[]

export type RemoteWorkspaceAction = (typeof REMOTE_WORKSPACE_ACTIONS)[number]
export type RemoteWorkspaceActionId = RemoteWorkspaceAction['id']

export function buildRemoteAssetGroups<T extends RemoteAssetLike>(assets: readonly T[]): RemoteAssetGroup<T>[] {
  const groups: RemoteAssetGroup<T>[] = []

  for (const category of REMOTE_ASSET_CATEGORY_ORDER) {
    const groupAssets = assets.filter((asset) => asset.category === category)
    if (groupAssets.length > 0) {
      groups.push({
        category,
        label: `${category} (${groupAssets.length})`,
        assets: groupAssets,
      })
    }
  }

  return groups
}

export function buildProtocolEntrances(asset: RemoteAssetLike): RemoteProtocol[] {
  if (!isRemoteAssetCategory(asset.category)) return []
  return [...PROTOCOL_ENTRANCES_BY_CATEGORY[asset.category]]
}

export function remoteProtocolLabel(protocol: RemoteProtocol): string {
  return REMOTE_PROTOCOL_LABELS[protocol]
}

export function remoteTabTitle({ title, protocol }: { title: string; protocol: RemoteProtocol }): string {
  return `${title} · ${remoteProtocolLabel(protocol)}`
}

export function remoteProtocolActions(protocol: RemoteProtocol): RemoteWorkspaceAction[] {
  return REMOTE_WORKSPACE_ACTIONS.filter((action) => (action.protocols as readonly RemoteProtocol[]).includes(protocol))
}

export function remoteActivityLabel(title: string): string {
  if (title === '切换窗口') return '窗口切换'
  if (title === '调整分辨率') return '分辨率调整'
  if (title === 'RemoteApp 窗口') return '应用窗口激活'
  return title
}

function isRemoteAssetCategory(category: string): category is RemoteAssetCategory {
  return (REMOTE_ASSET_CATEGORY_ORDER as readonly string[]).includes(category)
}
