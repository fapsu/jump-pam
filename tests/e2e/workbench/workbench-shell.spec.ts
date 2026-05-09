import { expect, test } from '../fixtures/pam'
import { WorkbenchPage } from '../pages/PamApp'

test('工作台菜单、资产树、搜索、刷新和添加资产入口均可交互', async ({
  page,
  bindQaSshAsset,
  consoleErrors,
}, testInfo) => {
  await bindQaSshAsset()

  const workbench = new WorkbenchPage(page)
  await workbench.goto()
  await workbench.open()

  for (const name of ['File Manager', 'View', 'Language', 'Setting', 'Tabs', 'Theme', 'Help', '窗口列表']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }
  const addAssetBox = await workbench.addAssetButton.boundingBox()
  expect(addAssetBox?.width ?? 0).toBeGreaterThan(addAssetBox?.height ?? 0)

  await workbench.openAssetSearch('Windows')
  const assetSidebar = page.locator('.luna-sidebar')
  await expect(assetSidebar.getByText('Windows 2022', { exact: true })).toBeVisible()
  await expect(assetSidebar.getByText('DB-PostgreSQL', { exact: true })).toHaveCount(0)

  await workbench.refreshAssets()
  await workbench.openTypeTree()

  await workbench.openAddAssetPanel()
  await expect(page.getByLabel('资产名称')).toBeVisible()
  await expect(page.getByLabel('主机地址')).toBeVisible()
  await expect(page.getByLabel('SSH 用户')).toBeVisible()
  await expect(page.getByLabel('SSH 私钥路径')).toBeVisible()
  for (const name of ['SSH Web CLI', 'SFTP 文件管理', 'RDP Web GUI', 'VNC Web GUI']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }

  for (const name of ['会话录像：开启', '命令复核：开启', '屏幕水印：开启']) {
    await page.getByRole('button', { name: 'Setting', exact: true }).click()
    await page.getByRole('menuitem', { name, exact: true }).click()
  }

  await workbench.openWindowsRdpDialog()
  const windowsDialog = page.getByRole('dialog', { name: 'Windows 2022 远程连接' })
  await page.getByText('高级选项', { exact: true }).click()
  for (const name of ['会话录像：关闭', '命令复核：关闭', '屏幕水印：关闭']) {
    await expect(windowsDialog.getByText(name, { exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'RDP Web GUI', exact: true }).click()
  await page.locator('.terminal-connect-button').click()
  await expect(page.getByRole('tab', { name: /Windows 2022 · RDP Web GUI/ })).toBeVisible()
  await expect(page.getByText('开发模拟连接器')).toBeVisible()
  const remotePanel = page.locator('.remote-workspace-panel')
  for (const name of ['会话录像：关闭', '命令复核：关闭', '屏幕水印：关闭']) {
    await expect(remotePanel.getByText(name, { exact: true })).toBeVisible()
  }

  await page.getByRole('button', { name: '窗口列表', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: /Windows 2022 · RDP Web GUI/ })).toBeVisible()
  await page.getByRole('button', { name: '窗口列表', exact: true }).click()

  await workbench.closeRemoteTab(/Windows 2022 · RDP Web GUI/)
  await expect(page.getByRole('tab', { name: /Windows 2022 · RDP Web GUI/ })).toHaveCount(0)
  await expect(page.locator('.remote-workspace-panel')).toHaveCount(0)
  await expect(page.getByTestId('sftp-file-manager')).toHaveCount(0)
  await expect(page.getByLabel('SSH 命令输入')).toHaveCount(0)

  await page.getByRole('textbox', { name: '搜索我的资产', exact: true }).fill('Ubuntu')
  await expect(assetSidebar.getByText('Ubuntu 22.04', { exact: true })).toBeVisible()
  await workbench.openRemoteSession('Ubuntu 22.04', 'SSH Web CLI', /Ubuntu 22.04 · SSH Web CLI/)
  await workbench.closeRemoteTab(/Ubuntu 22.04 · SSH Web CLI/)
  await expect(page.getByRole('tab', { name: /Ubuntu 22.04 · SSH Web CLI/ })).toHaveCount(0)
  await expect(page.getByTestId('sftp-file-manager')).toHaveCount(0)
  await expect(page.getByLabel('SSH 命令输入')).toHaveCount(0)

  await page.getByRole('textbox', { name: '搜索我的资产', exact: true }).fill('QA')
  await workbench.openSftpForQaAsset()
  await expect(page.getByTestId('sftp-file-manager')).toBeVisible()
  await workbench.openRemoteSession('QA Linux SSH', 'SSH Web CLI', /QA Linux SSH · SSH Web CLI/)
  await workbench.closeRemoteTab(/QA Linux SSH · SSH Web CLI/)
  await expect(page.getByRole('tab', { name: /QA Linux SSH · SSH Web CLI/ })).toHaveCount(0)
  await expect(page.getByText('未打开会话', { exact: true })).toBeVisible()
  await expect(page.getByTestId('sftp-file-manager')).toHaveCount(0)
  await expect(page.getByLabel('SSH 命令输入')).toHaveCount(0)
  await workbench.openSftpForQaAsset()
  await expect(page.getByTestId('sftp-file-manager')).toBeVisible()

  await page.getByRole('button', { name: 'Theme', exact: true }).click()
  await page.getByRole('menuitem', { name: '高对比远程主题', exact: true }).click()
  await expect(page.locator('.luna-shell.contrast')).toBeVisible()

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: '折叠资产树', exact: true }).click()
  await expect(page.getByText('资产树已折叠')).toBeVisible()

  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByRole('menuitem', { name: '快捷键与操作说明', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '工作台帮助' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: '窗口列表', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: '未打开会话', exact: true })).toBeVisible()

  await page.screenshot({ path: testInfo.outputPath('workbench-shell.png'), fullPage: false })
  expect(consoleErrors).toEqual([])
})
