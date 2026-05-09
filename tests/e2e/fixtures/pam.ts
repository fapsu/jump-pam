import { expect, test as base } from 'playwright/test'

type PamFixtures = {
  apiBaseURL: string
  bindQaSshAsset: () => Promise<Record<string, unknown>>
  consoleErrors: string[]
}

export const qaSshBinding = {
  name: process.env.PAM_ACCOUNT_SSH_NAME ?? 'QA Linux SSH',
  address: process.env.PAM_ACCOUNT_SSH_HOST ?? '127.0.0.1',
  port: Number(process.env.PAM_ACCOUNT_SSH_PORT ?? 2222),
  username: process.env.PAM_ACCOUNT_SSH_USER ?? 'qauser',
  privateKeyPath: process.env.PAM_ACCOUNT_SSH_KEY_PATH ?? '/tmp/jumpserver-qa-ssh/id_ed25519',
  org: process.env.PAM_ACCOUNT_SSH_ORG ?? 'R&D Team',
}

export const test = base.extend<PamFixtures>({
  apiBaseURL: [process.env.PAM_E2E_API_URL ?? 'http://127.0.0.1:4174', { option: true }],
  bindQaSshAsset: async ({ request, apiBaseURL }, provide) => {
    await provide(async () => {
      const response = await request.post(`${apiBaseURL}/api/assets/ssh/bind`, {
        data: qaSshBinding,
      })
      expect(response.ok(), await response.text()).toBe(true)
      return response.json() as Promise<Record<string, unknown>>
    })
  },
  consoleErrors: async ({ page }, provide) => {
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', (error) => errors.push(error.message))
    await provide(errors)
    expect(errors).toEqual([])
  },
})

export { expect } from 'playwright/test'
