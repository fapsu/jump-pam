import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createPamStore, type AppearanceState, type PamStore, type SecretAccessKind, type WorkbenchState } from './store'
import type { Ticket } from '../src/data'
import { evaluateProductionReadiness } from './readiness'
import type { SshAssetBinding } from './ssh'
import type { SsoProvider } from './sso'

export type ApiResponse = {
  status: number
  body: unknown
}

const json = (status: number, body: unknown): ApiResponse => ({ status, body })

class BadRequestError extends Error {
  readonly status = 400
}

export async function dispatchApi(
  store: PamStore,
  method: string,
  pathname: string,
  rawBody: unknown = {},
): Promise<ApiResponse> {
  const parts = pathname.split('/').filter(Boolean)
  const normalizedBody = normalizeRequestBody(rawBody)
  if (!normalizedBody.ok) return json(400, { error: normalizedBody.error })
  const body = normalizedBody.body

  if (method === 'GET' && pathname === '/api/health') {
    return json(200, { ok: true })
  }

  if (method === 'GET' && pathname === '/api/readiness') {
    const report = evaluateProductionReadiness(store.getState())
    return json(report.ready ? 200 : 503, report)
  }

  if (method === 'GET' && pathname === '/api/readiness-report') {
    return json(200, evaluateProductionReadiness(store.getState()))
  }

  if (method === 'GET' && pathname === '/api/state') {
    return json(200, store.getState())
  }

  if (method === 'GET' && pathname === '/api/audit-center') {
    return json(200, store.getAuditCenter())
  }

  if (method === 'PATCH' && parts[0] === 'api' && parts[1] === 'identity-providers' && parts[3] === 'toggle') {
    return json(200, store.updateIdentityProvider(parts[2]))
  }

  if (method === 'PATCH' && parts[0] === 'api' && parts[1] === 'access-rules' && parts[3] === 'toggle') {
    return json(200, store.toggleAccessRule(parts[2]))
  }

  if (method === 'POST' && parts[0] === 'api' && parts[1] === 'account-tasks' && parts[3] === 'run') {
    return json(200, await store.runAccountTask(parts[2]))
  }

  if (method === 'POST' && pathname === '/api/assets/sync') {
    return json(200, store.runAssetSync())
  }

  if (method === 'POST' && pathname === '/api/assets/ssh/bind') {
    const binding: SshAssetBinding = {
      name: String(body.name ?? ''),
      address: String(body.address ?? ''),
      port: Number(body.port ?? 22),
      username: String(body.username ?? ''),
      privateKeyPath: String(body.privateKeyPath ?? ''),
      org: String(body.org ?? 'R&D Team'),
    }
    return json(200, await store.bindSshAsset(binding))
  }

  if (method === 'PATCH' && parts[0] === 'api' && parts[1] === 'tickets' && parts[3] === 'transition') {
    return json(200, store.transitionTicket(parts[2], body.state as Ticket['state']))
  }

  if (method === 'PATCH' && pathname === '/api/workbench/command') {
    return json(200, store.updateCommandState(body.commandState as WorkbenchState['commandState']))
  }

  if (method === 'PATCH' && pathname === '/api/workbench/asset') {
    return json(200, store.updateSelectedAsset(String(body.assetId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/open') {
    return json(200, store.openRemoteWorkspace(String(body.assetId ?? ''), body.protocol))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/close') {
    return json(200, store.closeRemoteWorkspaceSession(String(body.sessionId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/activate') {
    return json(200, store.activateRemoteWorkspaceSession(String(body.sessionId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/activity') {
    return json(200, store.runRemoteWorkspaceActivity(String(body.sessionId ?? ''), body.action, body))
  }

  if (method === 'POST' && pathname === '/api/workbench/connect') {
    return json(200, store.connectAsset(String(body.assetId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files') {
    return json(200, await store.openAssetFiles(String(body.assetId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/list') {
    return json(200, await store.listSessionFiles(String(body.path ?? '/')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/upload') {
    return json(200, await store.uploadSessionFile(String(body.fileName ?? ''), String(body.contentBase64 ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/download') {
    return json(200, await store.downloadSessionFile(String(body.path ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/create-file') {
    return json(200, await store.createSessionFile(String(body.fileName ?? ''), String(body.contentBase64 ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/create-folder') {
    return json(200, await store.createSessionDirectory(String(body.folderName ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/rename') {
    return json(200, await store.renameSessionPath(String(body.path ?? ''), String(body.newName ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/files/delete') {
    const paths = Array.isArray(body.paths) ? body.paths.map((path) => String(path)) : []
    return json(200, await store.deleteSessionPaths(paths))
  }

  if (method === 'POST' && pathname === '/api/workbench/terminal/exec') {
    return json(200, await store.executeSessionCommand(String(body.command ?? '')))
  }

  if (method === 'POST' && pathname === '/api/workbench/evaluate-command') {
    return json(200, store.evaluateCommand(String(body.command ?? '')))
  }

  if (method === 'POST' && pathname === '/api/mfa/verify') {
    return json(200, await store.verifyMfa(String(body.code ?? '')))
  }

  if (method === 'POST' && parts[0] === 'api' && parts[1] === 'sso' && parts[3] === 'callback') {
    return json(200, await store.completeSsoCallback(parts[2] as SsoProvider, {
      code: String(body.code ?? ''),
      state: String(body.state ?? ''),
      redirectUri: String(body.redirectUri ?? ''),
    }))
  }

  if (method === 'POST' && pathname === '/api/accounts/backup/secret-access') {
    return json(200, await store.requestSecretAccess((body.kind as SecretAccessKind) ?? 'backup'))
  }

  if (method === 'POST' && parts[0] === 'api' && parts[1] === 'adapters' && parts[3] === 'test') {
    return json(200, await store.testAdapter(parts[2]))
  }

  if (method === 'POST' && pathname === '/api/audit-center/replay') {
    return json(200, store.replayAuditRecording(String(body.sessionId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/audit-center/monitor') {
    return json(200, store.monitorAuditSession(String(body.sessionId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/audit-center/disconnect') {
    return json(200, store.disconnectAuditSession(String(body.sessionId ?? '')))
  }

  if (method === 'PATCH' && parts[0] === 'api' && parts[1] === 'roles' && parts[3] === 'permissions') {
    return json(200, store.toggleRolePermission(parts[2], String(body.permission ?? '')))
  }

  if (method === 'PATCH' && pathname === '/api/appearance') {
    return json(200, store.updateAppearance(body as AppearanceState))
  }

  return json(404, { error: 'Not found' })
}

export function createPamHttpServer(store = createPamStore()) {
  return createServer(async (request, response) => {
    try {
      const body = await readJsonBody(request)
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`)
      const result = await dispatchApi(store, request.method ?? 'GET', url.pathname, body)
      sendJson(response, result.status, result.body)
    } catch (error) {
      const status = error instanceof BadRequestError ? error.status : 500
      sendJson(response, status, {
        error: error instanceof Error ? error.message : 'Internal server error',
      })
    }
  })
}

function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    request.on('error', reject)
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(raw)
        if (!isPlainObject(parsed)) {
          reject(new BadRequestError('Request body must be a JSON object'))
          return
        }
        resolve(parsed)
      } catch {
        reject(new BadRequestError('Invalid JSON request body'))
      }
    })
  })
}

function normalizeRequestBody(value: unknown): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  if (isPlainObject(value)) return { ok: true, body: value }
  return { ok: false, error: 'Request body must be a JSON object' }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'content-type',
  })
  response.end(JSON.stringify(body))
}
