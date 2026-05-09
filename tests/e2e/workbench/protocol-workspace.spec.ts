import type { APIRequestContext } from 'playwright/test'

import { expect, test } from '../fixtures/pam'
import { WorkbenchPage } from '../pages/PamApp'

type RemoteWorkspaceSnapshot = {
  remoteWorkspace?: {
    tabs?: Array<{
      sessionId?: string
      closed?: boolean
    }>
  }
}

const protocolCases = [
  {
    assetName: 'Windows 2022',
    protocolLabel: 'RDP Web GUI',
    tabName: /Windows 2022(?: · RDP)? · RDP Web GUI/,
    surfaceText: 'Windows Settings',
    actionTitle: '窗口切换',
  },
  {
    assetName: 'Windows 2022',
    protocolLabel: 'VNC Web GUI',
    tabName: /Windows 2022(?: · VNC)? · VNC Web GUI/,
    surfaceText: 'VNC Console',
    actionTitle: '分辨率调整',
  },
  {
    assetName: 'Kubernetes',
    protocolLabel: 'Kubernetes',
    tabName: /Kubernetes · Kubernetes/,
    surfaceText: 'kubectl get pods',
    actionTitle: 'kubectl get pods',
  },
  {
    assetName: 'DB-PostgreSQL',
    protocolLabel: 'Database Explorer',
    tabName: /DB-PostgreSQL · Database Explorer/,
    surfaceText: 'information_schema.sql_parts',
    actionTitle: 'SELECT 查询',
  },
  {
    assetName: 'Navicat Premium 16',
    protocolLabel: 'RemoteApp',
    tabName: /Navicat Premium 16 · RemoteApp/,
    surfaceText: 'Navicat Premium 16',
    actionTitle: '应用窗口激活',
  },
] as const

async function closeOpenRemoteWorkspaceTabs(request: APIRequestContext, apiBaseURL: string) {
  const stateResponse = await request.get(`${apiBaseURL}/api/state`)
  if (!stateResponse.ok()) {
    expect(stateResponse.ok(), await stateResponse.text()).toBe(true)
  }
  const state = await stateResponse.json() as RemoteWorkspaceSnapshot
  const sessionIds = Array.from(new Set(
    (state.remoteWorkspace?.tabs ?? [])
      .filter((tab): tab is { sessionId: string; closed?: boolean } => typeof tab.sessionId === 'string' && tab.sessionId.length > 0 && !tab.closed)
      .map((tab) => tab.sessionId),
  ))

  for (const sessionId of sessionIds) {
    const closeResponse = await request.post(`${apiBaseURL}/api/remote-workspace/close`, {
      data: { sessionId },
    })
    if (!closeResponse.ok()) {
      expect(closeResponse.ok(), await closeResponse.text()).toBe(true)
    }
  }
}

test.beforeEach(async ({ request, apiBaseURL }) => {
  await closeOpenRemoteWorkspaceTabs(request, apiBaseURL)
})

test.afterEach(async ({ request, apiBaseURL }) => {
  await closeOpenRemoteWorkspaceTabs(request, apiBaseURL)
})

for (const item of protocolCases) {
  test(`${item.assetName} + ${item.protocolLabel} 渲染协议工作区并记录动作`, async ({ page, consoleErrors }) => {
    const workbench = new WorkbenchPage(page)
    await workbench.goto()
    await workbench.open()

    await page.getByRole('button', { name: item.assetName, exact: true }).click()
    await workbench.connectButton.click()
    const dialog = page.getByRole('dialog', { name: `${item.assetName} 远程连接` })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: item.protocolLabel, exact: true }).click()
    await dialog.locator('.terminal-connect-button').click()
    await expect(page.getByRole('tab', { name: item.tabName })).toBeVisible()

    const remotePanel = page.locator('.remote-workspace-panel')
    await expect(remotePanel.getByText('开发模拟连接器', { exact: true }).first()).toBeVisible()
    await expect(remotePanel.locator('.remote-protocol-workspace').getByText(item.surfaceText, { exact: true }).first()).toBeVisible()

    const actionButton = remotePanel.getByRole('button', { name: item.actionTitle, exact: true })
    await actionButton.click()
    await expect(remotePanel.getByText(`${item.actionTitle} 已记录`, { exact: true }).first()).toBeVisible()
    await actionButton.click()
    await expect(remotePanel.getByText(`${item.actionTitle} 已记录`, { exact: true }).first()).toBeVisible()

    expect(consoleErrors).toEqual([])
  })
}
