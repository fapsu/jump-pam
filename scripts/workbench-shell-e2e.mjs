import { chromium } from 'playwright'

const appUrl = process.env.PAM_E2E_URL ?? 'http://127.0.0.1:5173/'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function clickUnique(locator, label) {
  const count = await locator.count()
  assert(count === 1, `${label} expected 1 element, got ${count}`)
  await locator.click()
}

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
  await page.getByRole('button', { name: '添加资产', exact: true }).waitFor({ state: 'visible', timeout: 5000 })

  for (const name of ['文件管理', '视图', '语言', '设置', '帮助', '窗口列表']) {
    assert(await page.getByRole('button', { name, exact: true }).count() === 1, `${name} menu should be a real button`)
  }

  await clickUnique(page.getByRole('button', { name: '搜索我的资产', exact: true }), 'asset search button')
  await page.getByRole('textbox', { name: '搜索我的资产', exact: true }).fill('Windows')
  await page.getByText('Windows 2022', { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  assert(await page.getByText('DB-PostgreSQL', { exact: true }).count() === 0, 'asset search should filter unrelated assets')

  await clickUnique(page.getByRole('button', { name: '刷新我的资产', exact: true }), 'asset refresh button')
  await page.getByText('已从后端刷新资产树', { exact: false }).waitFor({ state: 'visible', timeout: 5000 })

  await clickUnique(page.getByRole('button', { name: '类型树', exact: true }), 'type tree button')
  await page.getByRole('button', { name: /RDP \(/ }).waitFor({ state: 'visible', timeout: 5000 })

  await clickUnique(page.getByRole('button', { name: '添加资产', exact: true }), 'add asset button')
  await page.getByLabel('资产名称').waitFor({ state: 'visible', timeout: 5000 })
  await page.getByLabel('主机地址').waitFor({ state: 'visible', timeout: 5000 })
  await page.getByLabel('SSH 用户').waitFor({ state: 'visible', timeout: 5000 })
  await page.getByLabel('SSH 私钥路径').waitFor({ state: 'visible', timeout: 5000 })
  for (const name of ['SSH Web CLI', 'SFTP 文件管理', 'RDP Web GUI', 'VNC Web GUI']) {
    assert(await page.getByRole('button', { name, exact: true }).count() === 1, `${name} entrance should be visible`)
  }

  await clickUnique(page.getByRole('button', { name: '视图', exact: true }), 'view menu')
  await clickUnique(page.getByRole('menuitem', { name: '折叠资产树', exact: true }), 'collapse asset tree')
  await page.getByText('资产树已折叠', { exact: false }).waitFor({ state: 'visible', timeout: 5000 })

  await clickUnique(page.getByRole('button', { name: '帮助', exact: true }), 'help menu')
  await clickUnique(page.getByRole('menuitem', { name: '快捷键与操作说明', exact: true }), 'help panel item')
  await page.getByRole('dialog', { name: '工作台帮助' }).waitFor({ state: 'visible', timeout: 5000 })

  await clickUnique(page.getByRole('button', { name: '窗口列表', exact: true }), 'window list menu')
  await page.getByRole('menuitem', { name: 'SSH Web CLI', exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  await page.getByRole('menuitem', { name: 'SFTP 文件管理', exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  await page.getByRole('menuitem', { name: 'RDP Web GUI', exact: true }).waitFor({ state: 'visible', timeout: 5000 })
  await page.getByRole('menuitem', { name: 'VNC Web GUI', exact: true }).waitFor({ state: 'visible', timeout: 5000 })

  assert(consoleErrors.length === 0, `console errors: ${consoleErrors.join('\n')}`)
  console.log(JSON.stringify({ ok: true }))
} finally {
  await browser.close()
}
