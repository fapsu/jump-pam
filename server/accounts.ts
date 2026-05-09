import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { AccountTask } from '../src/data'
import type { SshAssetBinding } from './ssh'
import { readConfiguredSshBinding } from './ssh-config'

export type AccountAutomationResult = {
  ok: boolean
  total: number
  success: number
  evidence: string
  secret?: string
}

export type AccountAutomationWorker = {
  run: (task: AccountTask) => Promise<AccountAutomationResult>
}

type SshCommandResult = Promise<{ ok: true; stdout: string } | { ok: false; error: string }>

type SshCommandRunner = (binding: SshAssetBinding, command: string) => SshCommandResult

type LocalAccountAutomationOptions = {
  backupDir?: string
  env?: NodeJS.ProcessEnv
  now?: () => number
  runSshCommand?: SshCommandRunner
}

type LinuxAccount = {
  name: string
  uid: number
  shell: string
}

type AccountCollectionResult = AccountAutomationResult & {
  accounts: LinuxAccount[]
}

type MemoryResults = {
  collect?: AccountAutomationResult
  rotate?: AccountAutomationResult
  backup?: AccountAutomationResult
}

export function createMemoryAccountAutomationWorker(results: MemoryResults): AccountAutomationWorker {
  return {
    async run(task) {
      if (task.type === '账号收集' && results.collect) return results.collect
      if (task.type === '账号改密' && results.rotate) return results.rotate
      if (task.type === '账号备份' && results.backup) return results.backup
      return {
        ok: true,
        total: task.total,
        success: task.success,
        evidence: `${task.type} 已完成`,
      }
    },
  }
}

export function createLocalAccountAutomationWorker(options: LocalAccountAutomationOptions = {}): AccountAutomationWorker {
  const runner = options.runSshCommand ?? runSshCommand
  const backupDir = options.backupDir ?? '.gstack/account-backups'
  const now = options.now ?? Date.now
  const env = options.env ?? process.env

  return {
    async run(task) {
      if (task.type === '账号收集' || task.type === '账号改密' || task.type === '账号备份') {
        const configured = readConfiguredSshBinding(env)
        if (!configured.ok) return failedResult(configured.error)

        if (task.type === '账号收集') return collectLinuxAccounts(configured.binding, runner)
        if (task.type === '账号改密') return rotateLinuxAccount(configured.binding, runner)
        return backupLinuxAccounts(configured.binding, { backupDir, now, runner })
      }

      return {
        ok: true,
        total: task.total,
        success: task.success,
        evidence: `${task.type} 已触发`,
      }
    },
  }
}

async function collectLinuxAccounts(
  binding: SshAssetBinding,
  runner: SshCommandRunner,
): Promise<AccountCollectionResult> {
  const output = await runner(binding, createCollectAccountsCommand(binding.username))
  if (!output.ok) return { ...failedResult(output.error), accounts: [] }

  const accounts = parseAccountLines(output.stdout)
  return {
    ok: accounts.length > 0,
    total: accounts.length,
    success: accounts.length,
    evidence: accounts.length > 0 ? `发现账号：${accounts.map((item) => item.name).join(', ')}` : '未发现可管理账号',
    accounts,
  }
}

async function rotateLinuxAccount(binding: SshAssetBinding, runner: SshCommandRunner): Promise<AccountAutomationResult> {
  const newPassword = `Qa-${randomBytes(12).toString('base64url')}-2026!`
  const command = [
    `printf '%s:%s\\n' ${shellQuote(binding.username)} ${shellQuote(newPassword)} | sudo chpasswd`,
    `passwd -S ${shellQuote(binding.username)} | awk '{print $1":"$2}'`,
  ].join(' && ')
  const output = await runner(binding, command)
  if (!output.ok) return failedResult(output.error)

  return {
    ok: true,
    total: 1,
    success: 1,
    evidence: `${binding.username} 密码已轮换，新密码未持久化`,
    secret: newPassword,
  }
}

async function backupLinuxAccounts(
  binding: SshAssetBinding,
  options: { backupDir: string; now: () => number; runner: SshCommandRunner },
): Promise<AccountAutomationResult> {
  const collected = await collectLinuxAccounts(binding, options.runner)
  if (!collected.ok) return collected

  const timestamp = options.now()
  const backupPath = join(options.backupDir, `account-backup-${timestamp}.json`)
  mkdirSync(options.backupDir, { recursive: true })
  writeFileSync(
    backupPath,
    JSON.stringify(
      {
        asset: `${binding.username}@${binding.address}:${binding.port}`,
        backedUpAt: new Date(timestamp).toISOString(),
        accountSummary: collected.evidence,
        accounts: collected.accounts,
        total: collected.total,
      },
      null,
      2,
    ),
  )

  return {
    ok: true,
    total: collected.total,
    success: collected.success,
    evidence: `备份文件：${backupPath}`,
  }
}

function runSshCommand(binding: SshAssetBinding, command: string): SshCommandResult {
  return new Promise((resolve) => {
    execFile(
      'ssh',
      [
        '-i',
        binding.privateKeyPath,
        '-p',
        String(binding.port),
        '-o',
        'BatchMode=yes',
        '-o',
        'ConnectTimeout=5',
        '-o',
        'StrictHostKeyChecking=no',
        '-o',
        'UserKnownHostsFile=/tmp/jumpserver-qa-ssh/known_hosts',
        `${binding.username}@${binding.address}`,
        command,
      ],
      { timeout: 10000 },
      (error, stdout, stderr) => {
        if (error) {
          resolve({ ok: false, error: sanitizedAccountError(stderr || error.message) })
          return
        }
        resolve({ ok: true, stdout })
      },
    )
  })
}

function createCollectAccountsCommand(username: string) {
  return `getent passwd | awk -F: -v user=${shellQuote(username)} '$3 == 0 || $1 == user {print $1":"$3":"$7}'`
}

function parseAccountLines(output: string): LinuxAccount[] {
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, uid, shell] = line.split(':')
      return { name, uid: Number(uid), shell }
    })
}

function failedResult(error: string): AccountAutomationResult {
  return {
    ok: false,
    total: 0,
    success: 0,
    evidence: `执行失败：${error}`,
  }
}

function shellQuote(value: string) {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function sanitizedAccountError(error: string) {
  const line = error.split('\n').find(Boolean) ?? '账号任务执行失败'
  return line.replace(/\/[^\s]*id_[a-z0-9_/-]+/gi, '[key]')
}
