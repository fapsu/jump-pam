import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const appUrl = process.env.PAM_E2E_URL ?? 'http://127.0.0.1:5173/'
const apiUrl = process.env.PAM_E2E_API_URL ?? 'http://127.0.0.1:4174'
const outDir = resolve(process.env.PAM_E2E_OUT ?? '/tmp/jumpserver-sftp-transfer')
const uploadToken = Date.now()
const uploadFileName = `browser-upload-${uploadToken}.txt`
const createdFileName = `browser-created-${uploadToken}.txt`
const renamedFileName = `browser-renamed-${uploadToken}.txt`
const createdFolderName = `browser-folder-${uploadToken}`
const uploadFile = resolve(outDir, uploadFileName)
const expectedContent = `uploaded from browser ${uploadToken}`

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function clickUnique(locator, label) {
  const count = await locator.count()
  assert(count === 1, `${label} expected 1 element, got ${count}`)
  await locator.click()
}

async function ensureQaSshAsset() {
  const response = await fetch(`${apiUrl}/api/assets/ssh/bind`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: process.env.PAM_ACCOUNT_SSH_NAME ?? 'QA Linux SSH',
      address: process.env.PAM_ACCOUNT_SSH_HOST ?? '127.0.0.1',
      port: Number(process.env.PAM_ACCOUNT_SSH_PORT ?? 2222),
      username: process.env.PAM_ACCOUNT_SSH_USER ?? 'qauser',
      privateKeyPath: process.env.PAM_ACCOUNT_SSH_KEY_PATH ?? '/tmp/jumpserver-qa-ssh/id_ed25519',
      org: process.env.PAM_ACCOUNT_SSH_ORG ?? 'R&D Team',
    }),
  })
  if (!response.ok) {
    throw new Error(`failed to bind QA SSH asset: ${response.status} ${await response.text()}`)
  }
  const state = await response.json()
  assert(
    state.assets.some((asset) => asset.name === 'QA Linux SSH' && asset.address === '127.0.0.1:2222'),
    'QA Linux SSH asset should be present after binding',
  )
}

await mkdir(outDir, { recursive: true })
await writeFile(uploadFile, expectedContent)
await ensureQaSshAsset()

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(error.message))

try {
  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await clickUnique(page.getByRole('button', { name: '资产登录 / 命令复核', exact: true }), 'workbench nav')
  const qaAsset = page.locator('.luna-sidebar .tree-item').filter({ hasText: 'QA Linux SSH' })
  await qaAsset.waitFor({ state: 'visible', timeout: 7000 })
  await clickUnique(qaAsset, 'qa linux ssh asset')
  await clickUnique(page.locator('.luna-actions .luna-button').filter({ hasText: '文件' }), 'file button')
  await page.getByText('Web SFTP', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  await clickUnique(page.locator('.terminal-connect-button'), 'launch sftp')
  await page.getByTestId('sftp-file-manager').waitFor({ state: 'visible', timeout: 7000 })

  const uploadButton = page.getByRole('button', { name: '上传文件', exact: true })
  assert(await uploadButton.count() === 1, 'upload button should be visible')
  const downloadButton = page.getByRole('button', { name: '下载选中文件', exact: true })
  assert(await downloadButton.count() === 1, 'download selected button should be visible')
  assert(await page.getByRole('button', { name: '单选', exact: true }).count() === 1, 'single-select button should be visible')
  assert(await page.getByRole('button', { name: '多选', exact: true }).count() === 1, 'multi-select button should be visible')
  assert(await page.getByRole('button', { name: '新增文件', exact: true }).count() === 1, 'create-file button should be visible')
  assert(await page.getByRole('button', { name: '新建文件夹', exact: true }).count() === 1, 'create-folder button should be visible')
  assert(await page.getByRole('button', { name: '重命名', exact: true }).count() === 1, 'rename button should be visible')
  assert(await page.getByRole('button', { name: '删除', exact: true }).count() === 1, 'delete button should be visible')

  await page.getByRole('button', { name: '新增文件', exact: true }).click()
  await page.getByLabel('文件名').fill(createdFileName)
  await page.getByLabel('文件内容').fill(`created from browser ${uploadToken}`)
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await page.getByText(`已新建文件：${createdFileName}`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 })
  await page.getByRole('row', { name: `${createdFileName} 文件`, exact: false }).click()
  await page.getByRole('button', { name: '重命名', exact: true }).click()
  await page.getByLabel('新名称').fill(renamedFileName)
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await page.getByText(`已重命名为：${renamedFileName}`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 })
  await page.getByRole('button', { name: '新建文件夹', exact: true }).click()
  await page.getByLabel('文件夹名').fill(createdFolderName)
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await page.getByText(`已新建文件夹：${createdFolderName}`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 })

  const chooserPromise = page.waitForEvent('filechooser')
  await uploadButton.click()
  const chooser = await chooserPromise
  await chooser.setFiles(uploadFile)
  await page.getByText(`上传成功：${uploadFileName}`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 })
  await page.getByRole('row', { name: `${uploadFileName} 文件`, exact: false }).click()
  const downloadPromise = page.waitForEvent('download')
  await downloadButton.click()
  const download = await downloadPromise
  const downloadPath = await download.path()
  assert(downloadPath, 'download should produce a local file path')
  const downloaded = await readFile(downloadPath, 'utf8')
  assert(downloaded === expectedContent, 'downloaded content should match uploaded file')

  await page.getByRole('button', { name: '多选', exact: true }).click()
  await page.getByLabel(`选择 ${uploadFileName}`).check()
  await page.getByLabel(`选择 ${renamedFileName}`).check()
  await page.getByLabel(`选择 ${createdFolderName}`).check()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByText('已删除 3 项', { exact: false }).waitFor({ state: 'visible', timeout: 10000 })
  assert(await page.getByRole('row', { name: uploadFileName, exact: false }).count() === 0, 'uploaded file should be deleted')
  assert(await page.getByRole('row', { name: renamedFileName, exact: false }).count() === 0, 'renamed file should be deleted')
  assert(await page.getByRole('row', { name: createdFolderName, exact: false }).count() === 0, 'created folder should be deleted')
  await page.screenshot({ path: resolve(outDir, 'sftp-transfer.png'), fullPage: false })
  assert(consoleErrors.length === 0, `console errors: ${consoleErrors.join('\n')}`)
  console.log(JSON.stringify({ ok: true, outDir, uploadFile, downloaded }))
} finally {
  await browser.close()
}
