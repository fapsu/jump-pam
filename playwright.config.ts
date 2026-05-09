import { defineConfig, devices } from 'playwright/test'

const baseURL = process.env.PAM_E2E_URL ?? 'http://127.0.0.1:5173/'
const webServerEnv = {
  ...process.env,
  PAM_ACCOUNT_SSH_HOST: process.env.PAM_ACCOUNT_SSH_HOST ?? '127.0.0.1',
  PAM_ACCOUNT_SSH_PORT: process.env.PAM_ACCOUNT_SSH_PORT ?? '2222',
  PAM_ACCOUNT_SSH_USER: process.env.PAM_ACCOUNT_SSH_USER ?? 'qauser',
  PAM_ACCOUNT_SSH_KEY_PATH: process.env.PAM_ACCOUNT_SSH_KEY_PATH ?? '/tmp/jumpserver-qa-ssh/id_ed25519',
  PAM_ACCOUNT_SSH_NAME: process.env.PAM_ACCOUNT_SSH_NAME ?? 'QA Linux SSH',
  PAM_ACCOUNT_SSH_ORG: process.env.PAM_ACCOUNT_SSH_ORG ?? 'R&D Team',
  PAM_RECORDING_MANIFEST_PATH:
    process.env.PAM_RECORDING_MANIFEST_PATH ?? '.gstack/recordings/session-manifest.jsonl',
}

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 8_000,
  },
  outputDir: 'artifacts/test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'artifacts/playwright-report', open: 'never' }],
    ['json', { outputFile: 'artifacts/playwright-results.json' }],
    ['junit', { outputFile: 'artifacts/playwright-results.xml' }],
  ],
  use: {
    baseURL,
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev',
    env: webServerEnv,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
