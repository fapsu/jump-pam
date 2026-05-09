import { chromium } from 'playwright'

const appUrl = process.env.PAM_E2E_URL ?? 'http://127.0.0.1:5173/'
const apiUrl = process.env.PAM_E2E_API_URL ?? 'http://127.0.0.1:4174'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function post(path, body) {
  const response = await fetch(`${apiUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${path} failed: ${response.status} ${await response.text()}`)
  return response.json()
}

async function seedReplayEvidence() {
  const state = await post('/api/assets/ssh/bind', {
    name: process.env.PAM_ACCOUNT_SSH_NAME ?? 'QA Linux SSH',
    address: process.env.PAM_ACCOUNT_SSH_HOST ?? '127.0.0.1',
    port: Number(process.env.PAM_ACCOUNT_SSH_PORT ?? 2222),
    username: process.env.PAM_ACCOUNT_SSH_USER ?? 'qauser',
    privateKeyPath: process.env.PAM_ACCOUNT_SSH_KEY_PATH ?? '/tmp/jumpserver-qa-ssh/id_ed25519',
    org: process.env.PAM_ACCOUNT_SSH_ORG ?? 'R&D Team',
  })
  const asset = state.assets.find((item) => item.name === 'QA Linux SSH')
  assert(asset, 'QA Linux SSH asset should exist')
  const connected = await post('/api/workbench/connect', { assetId: asset.id })
  await post('/api/workbench/terminal/exec', { command: 'whoami' })
  return connected.workbench.connectorSession.sessionId
}

const replaySessionId = await seedReplayEvidence()

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(error.message))

try {
  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '审计中心', exact: true }).click()
  await page.getByRole('button', { name: new RegExp(replaySessionId) }).click()
  await page.getByRole('button', { name: '回放', exact: true }).first().click()
  const player = page.getByRole('region', { name: '录像回放播放器' })
  await player.waitFor({ state: 'visible', timeout: 5000 })
  await player.getByText('录像画面').waitFor({ state: 'visible', timeout: 5000 })
  await player.getByText('QA Linux SSH', { exact: false }).waitFor({ state: 'visible', timeout: 5000 })
  await player.getByText('whoami', { exact: false }).waitFor({ state: 'visible', timeout: 5000 })
  assert(consoleErrors.length === 0, `console errors: ${consoleErrors.join('\n')}`)
  console.log(JSON.stringify({ ok: true }))
} finally {
  await browser.close()
}
