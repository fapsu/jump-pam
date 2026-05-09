import type { AccountTask } from './data'

export type AccountBackupSummary = {
  fileName: string
  detail: string
}

export function buildAccountBackupSummary(tasks: AccountTask[]): AccountBackupSummary {
  const task = tasks.find((item) => item.type === '账号备份')
  const backupPath = getBackupPath(task?.evidence)
  const fileName = backupPath ? basename(backupPath) : '等待账号备份任务'
  const total = task?.total ?? 0
  const success = task?.success ?? 0
  const channel = backupPath ? '本地备份文件' : '等待任务完成'

  return {
    fileName,
    detail: `${success}/${total} 个账号 · ${channel}`,
  }
}

function getBackupPath(evidence?: string) {
  const prefix = '备份文件：'
  if (!evidence?.startsWith(prefix)) return undefined
  return evidence.slice(prefix.length).trim()
}

function basename(path: string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
}
