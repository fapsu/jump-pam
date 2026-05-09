import { Buffer } from 'node:buffer'

import { expect, type Locator, type Page } from 'playwright/test'

export class PamApp {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
  }

  async goto() {
    await this.page.goto('/')
    await this.page.waitForLoadState('networkidle')
  }

  async nav(label: string) {
    await this.page.getByRole('button', { name: label, exact: true }).click()
    await this.page.waitForLoadState('networkidle')
  }

  async expectVisibleText(text: string | RegExp) {
    await expect(this.page.getByText(text).first()).toBeVisible()
  }

  async screenshot(path: string) {
    await this.page.screenshot({ path, fullPage: false })
  }
}

export class WorkbenchPage extends PamApp {
  readonly addAssetButton: Locator
  readonly fileButton: Locator
  readonly connectButton: Locator

  constructor(page: Page) {
    super(page)
    this.addAssetButton = page.getByRole('button', { name: '添加资产', exact: true })
    this.fileButton = page.locator('.luna-actions .luna-button').filter({ hasText: '文件' })
    this.connectButton = page.locator('.luna-actions .luna-button.primary')
  }

  async open() {
    await this.nav('资产登录 / 命令复核')
    await expect(this.addAssetButton).toBeVisible()
  }

  async openAssetSearch(query: string) {
    await this.page.getByRole('button', { name: '搜索我的资产', exact: true }).click()
    await this.page.getByRole('textbox', { name: '搜索我的资产', exact: true }).fill(query)
  }

  async refreshAssets() {
    await this.page.getByRole('button', { name: '刷新我的资产', exact: true }).click()
    await expect(this.page.getByText('已从后端刷新资产树')).toBeVisible()
  }

  async openTypeTree() {
    await this.page.getByRole('button', { name: '类型树', exact: true }).click()
    await expect(this.page.getByRole('button', { name: /RDP \(/ })).toBeVisible()
  }

  async openWindowsRdpSession() {
    await this.openRemoteSession('Windows 2022', 'RDP Web GUI', /Windows 2022 · RDP Web GUI/)
  }

  async openRemoteSession(assetName: string, protocolLabel: string, tabName: RegExp) {
    await this.page.getByRole('button', { name: assetName, exact: true }).click()
    await this.connectButton.click()
    await this.page.getByRole('button', { name: protocolLabel, exact: true }).click()
    await this.page.locator('.terminal-connect-button').click()
    await expect(this.page.getByRole('tab', { name: tabName })).toBeVisible()
  }

  async openWindowsRdpDialog() {
    await this.page.getByRole('button', { name: 'Windows 2022', exact: true }).click()
    await this.connectButton.click()
    await expect(this.page.getByRole('dialog', { name: 'Windows 2022 远程连接' })).toBeVisible()
  }

  async closeRemoteTab(label: string | RegExp) {
    await this.page.getByLabel(label instanceof RegExp ? label : `关闭 ${label}`).click()
  }

  async openAddAssetPanel() {
    await this.addAssetButton.click()
    await expect(this.page.getByRole('dialog', { name: '添加资产' })).toBeVisible()
  }

  async openSftpForQaAsset() {
    const qaAsset = this.page.locator('.luna-sidebar .tree-item').filter({ hasText: 'QA Linux SSH' })
    await expect(qaAsset).toBeVisible()
    await qaAsset.click()
    await this.fileButton.click()
    await expect(this.page.getByText('Web SFTP', { exact: true })).toBeVisible()
    await this.page.locator('.terminal-connect-button').click()
    await expect(this.page.getByTestId('sftp-file-manager')).toBeVisible()
  }
}

export class SftpFileManagerPage extends PamApp {
  async createFile(name: string, content: string) {
    await this.page.getByRole('button', { name: '新增文件', exact: true }).click()
    await this.page.getByLabel('文件名').fill(name)
    await this.page.getByLabel('文件内容').fill(content)
    await this.page.getByRole('button', { name: '确认', exact: true }).click()
    await expect(this.page.getByText(`已新建文件：${name}`)).toBeVisible()
  }

  async renameSelected(newName: string) {
    await this.page.getByRole('button', { name: '重命名', exact: true }).click()
    await this.page.getByLabel('新名称').fill(newName)
    await this.page.getByRole('button', { name: '确认', exact: true }).click()
    await expect(this.page.getByText(`已重命名为：${newName}`)).toBeVisible()
  }

  async createFolder(name: string) {
    await this.page.getByRole('button', { name: '新建文件夹', exact: true }).click()
    await this.page.getByLabel('文件夹名').fill(name)
    await this.page.getByRole('button', { name: '确认', exact: true }).click()
    await expect(this.page.getByText(`已新建文件夹：${name}`)).toBeVisible()
  }

  async uploadFile(path: string, fileName: string) {
    const chooserPromise = this.page.waitForEvent('filechooser')
    await this.page.getByRole('button', { name: '上传文件', exact: true }).click()
    const chooser = await chooserPromise
    await chooser.setFiles(path)
    await expect(this.page.getByText(`上传成功：${fileName}`)).toBeVisible()
  }

  async downloadSelected(expectedContent: string) {
    const downloadPromise = this.page.waitForEvent('download')
    await this.page.getByRole('button', { name: '下载选中文件', exact: true }).click()
    const download = await downloadPromise
    const stream = await download.createReadStream()
    expect(stream).not.toBeNull()
    if (!stream) throw new Error('download stream is unavailable')
    const chunks: Buffer[] = []
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe(expectedContent)
  }

  async deleteByNames(names: string[]) {
    await this.page.getByRole('button', { name: '多选', exact: true }).click()
    for (const name of names) {
      await this.page.getByLabel(`选择 ${name}`).check()
    }
    this.page.once('dialog', (dialog) => dialog.accept())
    await this.page.getByRole('button', { name: '删除', exact: true }).click()
    await expect(this.page.getByText(`已删除 ${names.length} 项`)).toBeVisible()
  }
}

export class AuditCenterPage extends PamApp {
  async open() {
    await this.nav('审计中心')
    await expect(this.page.getByRole('heading', { name: '录像回放', exact: true })).toBeVisible()
  }

  async playReplay(sessionId: string) {
    const sessionName = new RegExp(`${escapeRegExp(sessionId)}\\s*·`)
    const replayList = this.page.locator('.replay-list')
    const replayDetail = this.page.locator('.replay-detail')

    const replayItem = replayList.getByRole('button', { name: sessionName })
    await expect(replayItem).toBeVisible()
    await replayItem.click()
    await expect(replayDetail.getByText(sessionName)).toBeVisible()

    await replayDetail.getByRole('button', { name: '回放', exact: true }).click()
    await expect(this.page.getByRole('region', { name: '录像回放播放器' })).toBeVisible()
  }

  async expectReplayContains(text: string | RegExp) {
    const player = this.page.getByRole('region', { name: '录像回放播放器' })
    await expect(player).toBeVisible()
    await expect(player.getByText(text)).toBeVisible()
  }
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
