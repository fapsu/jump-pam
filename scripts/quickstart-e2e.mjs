import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const appUrl = process.env.PAM_E2E_URL ?? 'http://127.0.0.1:5173/'
const outDir = resolve(process.env.PAM_E2E_OUT ?? '/tmp/jumpserver-quickstart-video')
const findings = []
const screenshots = []

function assert(condition, message, extra = {}) {
  if (!condition) {
    const error = new Error(message)
    Object.assign(error, extra)
    throw error
  }
}

function record(step, status, details = '') {
  findings.push({ step, status, details })
}

async function screenshot(page, name) {
  const file = resolve(outDir, `${String(screenshots.length + 1).padStart(2, '0')}-${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  screenshots.push(file)
  return file
}

async function clickUnique(locator, label) {
  const count = await locator.count()
  assert(count === 1, `${label} locator expected 1 element, got ${count}`)
  await locator.click()
}

async function nav(page, label) {
  const item = page.getByRole('button', { name: label, exact: true })
  await clickUnique(item, `nav:${label}`)
  await page.waitForTimeout(150)
}

async function ensureText(page, text, label = text) {
  await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout: 7000 })
  record(label, 'pass')
}

async function visibleText(locator) {
  return (await locator.innerText({ timeout: 5000 })).replace(/\s+/g, ' ').trim()
}

await mkdir(outDir, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(error.message))

try {
  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await ensureText(page, '企业级堡垒机控制面', 'dashboard-loaded')
  await screenshot(page, 'dashboard')

  await nav(page, '资产与同步')
  await ensureText(page, '资产管理与云同步', 'assets-page')
  await ensureText(page, 'QA Linux SSH', 'qa-linux-asset-bound')
  await clickUnique(page.getByRole('button', { name: '执行同步', exact: false }), 'run-sync')
  await ensureText(page, '资产列表', 'asset-list-visible')
  await screenshot(page, 'assets-sync')

  await nav(page, '访问控制')
  await ensureText(page, '访问控制策略', 'acl-page')
  await ensureText(page, '高危命令复核', 'danger-command-acl')
  await ensureText(page, '连接方式控制', 'connection-method-acl')
  await screenshot(page, 'access-control')

  await nav(page, '工单管理')
  await ensureText(page, '工单管理 / JIT 审批', 'ticket-page')
  await ensureText(page, '工单队列', 'ticket-queue-visible')
  await ensureText(page, '命令复核', 'command-review-ticket')
  await screenshot(page, 'tickets')

  await nav(page, '资产登录 / 命令复核')
  await ensureText(page, '资产登录与命令复核', 'workbench-page')
  await ensureText(page, '我的资产', 'luna-asset-tree')
  await clickUnique(page.locator('.luna-actions .luna-button.primary'), 'open-ssh-dialog')
  await ensureText(page, 'Web CLI', 'ssh-protocol-dialog')
  await clickUnique(page.locator('.terminal-protocol-tabs button').filter({ hasText: 'VNC' }), 'select-vnc')
  const vncButtonText = await visibleText(page.locator('.terminal-connect-button'))
  assert(vncButtonText.includes('Linux SSH 资产不支持 VNC/RDP Web GUI'), 'Linux VNC entry should be disabled')
  assert(await page.locator('.terminal-connect-button').isDisabled(), 'Linux VNC launch button should be disabled')
  record('linux-vnc-disabled', 'pass')
  await clickUnique(page.locator('.terminal-protocol-tabs button').filter({ hasText: 'SSH' }), 'select-ssh')
  await screenshot(page, 'connect-dialog')
  await clickUnique(page.locator('.terminal-connect-button'), 'launch-ssh')
  await ensureText(page, 'KoKo / Luna Web SSH', 'ssh-session-started')
  const commandInput = page.getByLabel('SSH 命令输入')
  await commandInput.fill('hostname')
  await commandInput.press('Enter')
  await ensureText(page, 'jumpserver-qa-ssh', 'real-ssh-command-output')
  await screenshot(page, 'ssh-command')

  await clickUnique(page.getByRole('button', { name: '提交复核', exact: false }), 'submit-command-review')
  await ensureText(page, '待复核', 'command-review-pending')
  await clickUnique(page.getByRole('button', { name: '放行', exact: false }), 'approve-command-review')
  await ensureText(page, '已放行', 'command-review-approved')

  await clickUnique(page.locator('.luna-actions .luna-button').filter({ hasText: '文件' }), 'open-sftp-dialog')
  await ensureText(page, 'Web SFTP', 'sftp-protocol-dialog')
  await clickUnique(page.locator('.terminal-connect-button'), 'launch-sftp')
  await ensureText(page, 'Web SFTP 已打开', 'sftp-opened')
  await ensureText(page, 'sshd.pid', 'sftp-real-file-list')
  await screenshot(page, 'sftp-file-manager')

  await nav(page, '审计中心')
  await ensureText(page, '会话录像回放事件', 'audit-recording-events')
  await ensureText(page, '命令执行', 'audit-command-event')
  await ensureText(page, '文件列表', 'audit-file-event')
  await ensureText(page, '已持久化', 'recording-persisted')
  await screenshot(page, 'audit-center')

  await nav(page, '企业集成')
  await ensureText(page, '单点登录与企业集成', 'integrations-page')
  await ensureText(page, '企业接入态势', 'integration-readiness')
  await clickUnique(page.getByRole('button', { name: '风险', exact: true }), 'filter-risk-adapters')
  await page.getByLabel('筛选适配器').fill('Vault')
  await ensureText(page, 'HashiCorp Vault', 'vault-filter-visible')
  await screenshot(page, 'integrations')

  await nav(page, 'LOGO 与主题')
  await ensureText(page, '自定义 LOGO 与主题', 'appearance-page')
  const brandInput = page.getByLabel('产品名称')
  await brandInput.fill('JumpServer Quickstart QA')
  await ensureText(page, 'JumpServer Quickstart QA', 'brand-updated')
  await clickUnique(page.getByRole('button', { name: '恢复默认', exact: true }), 'restore-brand-default')
  await ensureText(page, 'JumpServer PAM', 'brand-restored')
  await screenshot(page, 'appearance')

  assert(consoleErrors.length === 0, 'browser console contains errors', { consoleErrors })
  record('console-clean', 'pass')
} finally {
  await browser.close()
}

const report = {
  appUrl,
  outDir,
  checkedAt: new Date().toISOString(),
  findings,
  screenshots,
  consoleErrors,
}

await writeFile(resolve(outDir, 'quickstart-e2e-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
