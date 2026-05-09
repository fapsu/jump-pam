import type { APIRequestContext, APIResponse } from 'playwright/test'

import { expect, qaSshBinding, test } from '../fixtures/pam'
import { AuditCenterPage, PamApp } from '../pages/PamApp'

type AssetBindingState = {
  assets: Array<{
    id: string
    name: string
  }>
}

type RemoteProtocol = 'RDP' | 'Kubernetes' | 'Database'

type PamStateSnapshot = {
  assets: Array<{
    id: string
    name: string
  }>
  remoteWorkspace?: {
    activeSessionId?: string
    sessions?: Array<{
      sessionId?: string
      assetId?: string
      protocol?: string
      status?: string
    }>
    tabs?: Array<{
      sessionId?: string
      closed?: boolean
    }>
  }
}

type ConnectResponse = {
  workbench: {
    connectorSession: {
      sessionId: string
    }
  }
}

const protocolReplayCases = [
  {
    assetName: 'Windows 2022',
    protocol: 'RDP',
    action: 'desktop-window-switch',
    payload: { windowTitle: 'Windows Settings' },
    expectedReplayText: '窗口切换',
    screenshotName: 'rdp',
  },
  {
    assetName: 'Kubernetes',
    protocol: 'Kubernetes',
    action: 'kubectl-get-pods',
    payload: { namespace: 'kube-system' },
    expectedReplayText: 'kubectl get pods',
    screenshotName: 'kubernetes',
  },
  {
    assetName: 'DB-PostgreSQL',
    protocol: 'Database',
    action: 'db-select',
    payload: { sql: 'SELECT * FROM audit_log LIMIT 5' },
    expectedReplayText: 'SELECT 查询',
    screenshotName: 'database',
  },
] as const satisfies Array<{
  assetName: string
  protocol: RemoteProtocol
  action: string
  payload: Record<string, string>
  expectedReplayText: string
  screenshotName: string
}>

async function expectApiOk(response: APIResponse) {
  if (!response.ok()) {
    expect(response.ok(), await response.text()).toBe(true)
  }
}

async function fetchPamState(request: APIRequestContext, apiBaseURL: string) {
  const response = await request.get(`${apiBaseURL}/api/state`)
  await expectApiOk(response)
  return response.json() as Promise<PamStateSnapshot>
}

async function closeOpenRemoteWorkspaceTabs(request: APIRequestContext, apiBaseURL: string) {
  const state = await fetchPamState(request, apiBaseURL)
  const sessionIds = Array.from(new Set(
    (state.remoteWorkspace?.tabs ?? [])
      .filter((tab): tab is { sessionId: string; closed?: boolean } => typeof tab.sessionId === 'string' && tab.sessionId.length > 0 && !tab.closed)
      .map((tab) => tab.sessionId),
  ))

  for (const sessionId of sessionIds) {
    const response = await request.post(`${apiBaseURL}/api/remote-workspace/close`, {
      data: { sessionId },
    })
    await expectApiOk(response)
  }
}

async function openRemoteSession(
  request: APIRequestContext,
  apiBaseURL: string,
  state: PamStateSnapshot,
  assetName: string,
  protocol: RemoteProtocol,
) {
  const asset = state.assets.find((item) => item.name === assetName)
  expect(asset, `${assetName} asset should be present`).toBeTruthy()
  if (!asset) throw new Error(`${assetName} asset is missing from /api/state`)

  const response = await request.post(`${apiBaseURL}/api/remote-workspace/open`, {
    data: { assetId: asset.id, protocol },
  })
  await expectApiOk(response)
  const opened = (await response.json()) as PamStateSnapshot
  const sessionId = opened.remoteWorkspace?.activeSessionId
  expect(sessionId, `${assetName} ${protocol} session should be active`).toBeTruthy()
  if (!sessionId) throw new Error(`${assetName} ${protocol} session was not opened`)

  const session = opened.remoteWorkspace?.sessions?.find((item) =>
    item.sessionId === sessionId &&
    item.assetId === asset.id &&
    item.protocol === protocol &&
    item.status !== '已关闭',
  )
  expect(session, `${assetName} ${protocol} session should be in remote workspace`).toBeTruthy()
  return sessionId
}

async function recordRemoteActivity(
  request: APIRequestContext,
  apiBaseURL: string,
  sessionId: string,
  action: string,
  payload: Record<string, string>,
) {
  const response = await request.post(`${apiBaseURL}/api/remote-workspace/activity`, {
    data: { sessionId, action, ...payload },
  })
  await expectApiOk(response)
}

test.beforeEach(async ({ request, apiBaseURL }) => {
  await closeOpenRemoteWorkspaceTabs(request, apiBaseURL)
})

test.afterEach(async ({ request, apiBaseURL }) => {
  await closeOpenRemoteWorkspaceTabs(request, apiBaseURL)
})

test('审计中心可以打开会话录像回放并展示命令证据', async ({
  page,
  request,
  apiBaseURL,
  consoleErrors,
}, testInfo) => {
  const bindResponse = await request.post(`${apiBaseURL}/api/assets/ssh/bind`, {
    data: qaSshBinding,
  })
  expect(bindResponse.ok(), await bindResponse.text()).toBe(true)
  const state = (await bindResponse.json()) as AssetBindingState
  const qaAsset = state.assets.find((asset) => asset.name === qaSshBinding.name)
  expect(qaAsset, `${qaSshBinding.name} asset should be present`).toBeTruthy()

  const connectResponse = await request.post(`${apiBaseURL}/api/workbench/connect`, {
    data: { assetId: qaAsset?.id },
  })
  expect(connectResponse.ok(), await connectResponse.text()).toBe(true)
  const connected = (await connectResponse.json()) as ConnectResponse

  const commandResponse = await request.post(`${apiBaseURL}/api/workbench/terminal/exec`, {
    data: { command: 'whoami' },
  })
  expect(commandResponse.ok(), await commandResponse.text()).toBe(true)

  const app = new PamApp(page)
  await app.goto()
  const audit = new AuditCenterPage(page)
  await audit.open()
  await audit.playReplay(connected.workbench.connectorSession.sessionId)

  const player = page.getByRole('region', { name: '录像回放播放器' })
  await expect(player.getByText('录像画面')).toBeVisible()
  await expect(player.getByText(qaSshBinding.name, { exact: false })).toBeVisible()
  await expect(player.getByText('whoami', { exact: false })).toBeVisible()

  await page.screenshot({ path: testInfo.outputPath('audit-replay.png'), fullPage: false })
  expect(consoleErrors).toEqual([])
})

test('审计中心可以回放远程工作台协议事件', async ({
  page,
  request,
  apiBaseURL,
  consoleErrors,
}, testInfo) => {
  const initialState = await fetchPamState(request, apiBaseURL)
  const sessionIds = new Map<string, string>()

  for (const item of protocolReplayCases) {
    const sessionId = await openRemoteSession(request, apiBaseURL, initialState, item.assetName, item.protocol)
    await recordRemoteActivity(request, apiBaseURL, sessionId, item.action, item.payload)
    sessionIds.set(item.screenshotName, sessionId)
  }

  const app = new PamApp(page)
  await app.goto()
  const audit = new AuditCenterPage(page)
  await audit.open()

  for (const item of protocolReplayCases) {
    const sessionId = sessionIds.get(item.screenshotName)
    expect(sessionId, `${item.assetName} replay session should be recorded`).toBeTruthy()
    if (!sessionId) throw new Error(`${item.assetName} replay session was not recorded`)

    await audit.playReplay(sessionId)
    await audit.expectReplayContains(item.expectedReplayText)
    await page.screenshot({
      path: testInfo.outputPath(`audit-replay-${item.screenshotName}.png`),
      fullPage: false,
    })
  }

  expect(consoleErrors).toEqual([])
})
