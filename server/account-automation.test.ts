import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AccountTask } from '../src/data'
import { createLocalAccountAutomationWorker, createMemoryAccountAutomationWorker } from './accounts'
import { createPamStore } from './store'

const accountSshEnvKeys = [
  'PAM_ACCOUNT_SSH_NAME',
  'PAM_ACCOUNT_SSH_HOST',
  'PAM_ACCOUNT_SSH_PORT',
  'PAM_ACCOUNT_SSH_USER',
  'PAM_ACCOUNT_SSH_KEY_PATH',
  'PAM_ACCOUNT_SSH_ORG',
]

const originalAccountSshEnv = new Map<string, string | undefined>()

function accountTask(type: AccountTask['type']): AccountTask {
  return {
    id: `task-${type}`,
    name: type,
    type,
    schedule: '手动',
    scope: 'QA',
    status: '待执行',
    lastRun: '-',
    total: 0,
    success: 0,
  }
}

function configureAccountSshEnv(overrides: Partial<NodeJS.ProcessEnv> = {}) {
  process.env.PAM_ACCOUNT_SSH_HOST = overrides.PAM_ACCOUNT_SSH_HOST ?? '10.0.0.8'
  process.env.PAM_ACCOUNT_SSH_PORT = overrides.PAM_ACCOUNT_SSH_PORT ?? '22'
  process.env.PAM_ACCOUNT_SSH_USER = overrides.PAM_ACCOUNT_SSH_USER ?? 'deploy'
  process.env.PAM_ACCOUNT_SSH_KEY_PATH = overrides.PAM_ACCOUNT_SSH_KEY_PATH ?? '/tmp/deploy-key'
}

describe('real account automation tasks', () => {
  beforeEach(() => {
    accountSshEnvKeys.forEach((key) => {
      originalAccountSshEnv.set(key, process.env[key])
      delete process.env[key]
    })
  })

  afterEach(() => {
    accountSshEnvKeys.forEach((key) => {
      const value = originalAccountSshEnv.get(key)
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    })
    originalAccountSshEnv.clear()
  })

  it('fails closed when the account SSH asset is not explicitly configured', async () => {
    let commandRan = false
    const worker = createLocalAccountAutomationWorker({
      runSshCommand: async () => {
        commandRan = true
        return { ok: true, stdout: '' }
      },
    })

    const result = await worker.run(accountTask('账号收集'))

    expect(commandRan).toBe(false)
    expect(result).toMatchObject({
      ok: false,
      total: 0,
      success: 0,
    })
    expect(result.evidence).toContain('账号自动化 SSH 资产未配置')
    expect(result.evidence).toContain('PAM_ACCOUNT_SSH_HOST')
    expect(result.evidence).not.toContain('/tmp/jumpserver-qa-ssh/id_ed25519')
  })

  it('collects the configured Linux account instead of a hard-coded QA user', async () => {
    configureAccountSshEnv({ PAM_ACCOUNT_SSH_USER: 'deploy' })
    const commands: string[] = []
    const worker = createLocalAccountAutomationWorker({
      runSshCommand: async (_binding, command) => {
        commands.push(command)
        return { ok: true, stdout: 'root:0:/bin/bash\ndeploy:1001:/bin/bash\n' }
      },
    })

    const result = await worker.run(accountTask('账号收集'))

    expect(commands).toHaveLength(1)
    expect(commands[0]).toContain("-v user='deploy'")
    expect(commands[0]).not.toContain('qauser')
    expect(result).toMatchObject({
      ok: true,
      total: 2,
      success: 2,
      evidence: '发现账号：root, deploy',
    })
  })

  it('writes a sanitized account inventory into backup files', async () => {
    configureAccountSshEnv({ PAM_ACCOUNT_SSH_USER: 'deploy' })
    const backupDir = mkdtempSync(join(tmpdir(), 'jumpserver-account-backup-'))
    const worker = createLocalAccountAutomationWorker({
      backupDir,
      now: () => 1778175000000,
      runSshCommand: async () => ({ ok: true, stdout: 'root:0:/bin/bash\ndeploy:1001:/bin/bash\n' }),
    })

    try {
      const result = await worker.run(accountTask('账号备份'))
      const backupPath = result.evidence.replace('备份文件：', '')
      const backup = JSON.parse(readFileSync(backupPath, 'utf8'))

      expect(result).toMatchObject({
        ok: true,
        total: 2,
        success: 2,
      })
      expect(backup).toMatchObject({
        asset: 'deploy@10.0.0.8:22',
        total: 2,
        accounts: [
          { name: 'root', uid: 0, shell: '/bin/bash' },
          { name: 'deploy', uid: 1001, shell: '/bin/bash' },
        ],
      })
      expect(JSON.stringify(backup)).not.toContain('password')
      expect(JSON.stringify(backup)).not.toContain('/tmp/deploy-key')
    } finally {
      rmSync(backupDir, { recursive: true, force: true })
    }
  })

  it('records real account collection evidence from the account worker', async () => {
    const store = createPamStore(undefined, {
      accountAutomation: createMemoryAccountAutomationWorker({
        collect: { ok: true, total: 2, success: 2, evidence: '发现账号：root, qauser' },
      }),
    })
    const task = store.getState().accountTasks.find((item) => item.type === '账号收集')!

    const state = await store.runAccountTask(task.id)
    const updated = state.accountTasks.find((item) => item.id === task.id)

    expect(updated).toMatchObject({
      status: '成功',
      total: 2,
      success: 2,
      evidence: '发现账号：root, qauser',
    })
    expect(state.auditLogs[0]).toMatchObject({
      action: '账号收集',
      result: '成功',
    })
  })

  it('rotates account passwords without persisting the generated password', async () => {
    const store = createPamStore(undefined, {
      accountAutomation: createMemoryAccountAutomationWorker({
        rotate: {
          ok: true,
          total: 1,
          success: 1,
          evidence: 'qauser 密码已轮换，新密码未持久化',
          secret: 'Plaintext-Password-Must-Not-Leak',
        },
      }),
    })
    const task = store.getState().accountTasks.find((item) => item.type === '账号改密')!

    const state = await store.runAccountTask(task.id)
    const updated = state.accountTasks.find((item) => item.id === task.id)

    expect(updated?.status).toBe('成功')
    expect(updated?.evidence).toBe('qauser 密码已轮换，新密码未持久化')
    expect(JSON.stringify(state)).not.toContain('Plaintext-Password-Must-Not-Leak')
  })

  it('writes backup evidence without storing account secrets in state', async () => {
    const store = createPamStore(undefined, {
      accountAutomation: createMemoryAccountAutomationWorker({
        backup: {
          ok: true,
          total: 2,
          success: 2,
          evidence: '备份文件：.gstack/account-backups/account-backup-test.json',
          secret: 'root-password',
        },
      }),
    })
    const task = store.getState().accountTasks.find((item) => item.type === '账号备份')!

    const state = await store.runAccountTask(task.id)
    const updated = state.accountTasks.find((item) => item.id === task.id)

    expect(updated).toMatchObject({
      status: '成功',
      total: 2,
      success: 2,
      evidence: '备份文件：.gstack/account-backups/account-backup-test.json',
    })
    expect(JSON.stringify(state)).not.toContain('root-password')
  })
})
