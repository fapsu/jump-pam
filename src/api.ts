import type { AppearanceState, PamState, WorkbenchState } from '../server/store'
import type { ReadinessReport } from '../server/readiness'
import type { RemoteProtocol } from '../server/remote-workspace'
import type { SshAssetBinding } from '../server/ssh'
import type { Ticket } from './data'

async function requestState(path: string, options: RequestInit = {}): Promise<PamState> {
  const response = await fetch(path, {
    headers: {
      'content-type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `API request failed: ${response.status}`)
  }

  return response.json() as Promise<PamState>
}

const jsonBody = (body: unknown) => JSON.stringify(body)

export const pamApi = {
  getState: () => requestState('/api/state'),
  getReadiness: async (): Promise<ReadinessReport> => {
    const response = await fetch('/api/readiness-report')
    const report = (await response.json()) as ReadinessReport
    if (!('ready' in report)) {
      throw new Error(`Readiness request failed: ${response.status}`)
    }
    return report
  },
  toggleIdentityProvider: (id: string) =>
    requestState(`/api/identity-providers/${id}/toggle`, { method: 'PATCH' }),
  toggleAccessRule: (id: string) => requestState(`/api/access-rules/${id}/toggle`, { method: 'PATCH' }),
  runAccountTask: (id: string) => requestState(`/api/account-tasks/${id}/run`, { method: 'POST' }),
  runAssetSync: () => requestState('/api/assets/sync', { method: 'POST' }),
  bindSshAsset: (binding: SshAssetBinding) =>
    requestState('/api/assets/ssh/bind', {
      method: 'POST',
      body: jsonBody(binding),
    }),
  transitionTicket: (id: string, state: Ticket['state']) =>
    requestState(`/api/tickets/${id}/transition`, {
      method: 'PATCH',
      body: jsonBody({ state }),
    }),
  updateCommandState: (commandState: WorkbenchState['commandState']) =>
    requestState('/api/workbench/command', {
      method: 'PATCH',
      body: jsonBody({ commandState }),
    }),
  updateSelectedAsset: (assetId: string) =>
    requestState('/api/workbench/asset', {
      method: 'PATCH',
      body: jsonBody({ assetId }),
    }),
  connectAsset: (assetId: string) =>
    requestState('/api/workbench/connect', {
      method: 'POST',
      body: jsonBody({ assetId }),
    }),
  openAssetFiles: (assetId: string) =>
    requestState('/api/workbench/files', {
      method: 'POST',
      body: jsonBody({ assetId }),
    }),
  openRemoteWorkspaceSession: (assetId: string, protocol: RemoteProtocol) =>
    requestState('/api/remote-workspace/open', {
      method: 'POST',
      body: jsonBody({ assetId, protocol }),
    }),
  closeRemoteWorkspaceSession: (sessionId: string) =>
    requestState('/api/remote-workspace/close', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  activateRemoteWorkspaceTab: (sessionId: string) =>
    requestState('/api/remote-workspace/activate', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  runRemoteWorkspaceActivity: (sessionId: string, action: string) =>
    requestState('/api/remote-workspace/activity', {
      method: 'POST',
      body: jsonBody({ sessionId, action }),
    }),
  listSessionFiles: (path: string) =>
    requestState('/api/workbench/files/list', {
      method: 'POST',
      body: jsonBody({ path }),
    }),
  uploadSessionFile: (fileName: string, contentBase64: string) =>
    requestState('/api/workbench/files/upload', {
      method: 'POST',
      body: jsonBody({ fileName, contentBase64 }),
    }),
  downloadSessionFile: (path: string) =>
    requestState('/api/workbench/files/download', {
      method: 'POST',
      body: jsonBody({ path }),
    }),
  createSessionFile: (fileName: string, contentBase64 = '') =>
    requestState('/api/workbench/files/create-file', {
      method: 'POST',
      body: jsonBody({ fileName, contentBase64 }),
    }),
  createSessionDirectory: (folderName: string) =>
    requestState('/api/workbench/files/create-folder', {
      method: 'POST',
      body: jsonBody({ folderName }),
    }),
  renameSessionPath: (path: string, newName: string) =>
    requestState('/api/workbench/files/rename', {
      method: 'POST',
      body: jsonBody({ path, newName }),
    }),
  deleteSessionPaths: (paths: string[]) =>
    requestState('/api/workbench/files/delete', {
      method: 'POST',
      body: jsonBody({ paths }),
    }),
  executeSessionCommand: (command: string) =>
    requestState('/api/workbench/terminal/exec', {
      method: 'POST',
      body: jsonBody({ command }),
    }),
  evaluateCommand: (command: string) =>
    requestState('/api/workbench/evaluate-command', {
      method: 'POST',
      body: jsonBody({ command }),
    }),
  verifyMfa: (code: string) =>
    requestState('/api/mfa/verify', {
      method: 'POST',
      body: jsonBody({ code }),
    }),
  completeSsoCallback: (code: string, state: string, redirectUri: string) =>
    requestState('/api/sso/oidc/callback', {
      method: 'POST',
      body: jsonBody({ code, state, redirectUri }),
    }),
  requestBackupSecretAccess: () =>
    requestState('/api/accounts/backup/secret-access', {
      method: 'POST',
      body: jsonBody({ kind: 'backup' }),
    }),
  testAdapter: (id: string) => requestState(`/api/adapters/${id}/test`, { method: 'POST' }),
  replayAuditRecording: (sessionId: string) =>
    requestState('/api/audit-center/replay', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  monitorAuditSession: (sessionId: string) =>
    requestState('/api/audit-center/monitor', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  disconnectAuditSession: (sessionId: string) =>
    requestState('/api/audit-center/disconnect', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  toggleRolePermission: (roleId: string, permission: string) =>
    requestState(`/api/roles/${roleId}/permissions`, {
      method: 'PATCH',
      body: jsonBody({ permission }),
    }),
  updateAppearance: (appearance: AppearanceState) =>
    requestState('/api/appearance', {
      method: 'PATCH',
      body: jsonBody(appearance),
    }),
}
