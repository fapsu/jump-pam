import { describe, expect, it } from 'vitest'
import type { AccountTask } from './data'
import { buildAccountBackupSummary } from './accountBackup'

function task(overrides: Partial<AccountTask>): AccountTask {
  return {
    id: 'task-backup',
    name: '资产账号备份',
    type: '账号备份',
    schedule: '手动',
    scope: '全局组织',
    status: '成功',
    lastRun: '刚刚',
    total: 2,
    success: 2,
    ...overrides,
  }
}

describe('account backup summary', () => {
  it('uses the latest backup task evidence and counts instead of static sample data', () => {
    const summary = buildAccountBackupSummary([
      task({
        evidence: '备份文件：.gstack/account-backups/account-backup-1778175000000.json',
        total: 2,
        success: 2,
      }),
    ])

    expect(summary.fileName).toBe('account-backup-1778175000000.json')
    expect(summary.detail).toBe('2/2 个账号 · 本地备份文件')
    expect(`${summary.fileName} ${summary.detail}`).not.toContain('backup-20260507-0100.zip')
    expect(summary.detail).not.toContain('597 个账号')
  })

  it('shows a waiting state before a real backup file exists', () => {
    const summary = buildAccountBackupSummary([task({ evidence: undefined, status: '待执行', total: 0, success: 0 })])

    expect(summary.fileName).toBe('等待账号备份任务')
    expect(summary.detail).toBe('0/0 个账号 · 等待任务完成')
  })
})
