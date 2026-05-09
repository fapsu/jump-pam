import type { AccessRule, Asset } from '../src/data'

export type PolicyDecision = {
  target: string
  action: AccessRule['action']
  matchedRuleId?: string
  ticketRequired: boolean
  reviewers: string[]
  reason: string
}

const dangerousCommands = ['rm -rf', 'dd if=', 'shutdown', 'drop database', 'kubectl delete namespace']

export function evaluateCommandPolicy(rules: AccessRule[], command: string): PolicyDecision {
  const normalizedCommand = command.toLowerCase()
  const rule = rules
    .filter((item) => item.enabled && item.target === '命令执行')
    .sort((a, b) => a.priority - b.priority)
    .find(() => dangerousCommands.some((pattern) => normalizedCommand.includes(pattern)))

  if (!rule) {
    return {
      target: '命令执行',
      action: '接受',
      ticketRequired: false,
      reviewers: [],
      reason: '未命中高危命令组，允许执行。',
    }
  }

  return {
    target: '命令执行',
    action: rule.action,
    matchedRuleId: rule.id,
    ticketRequired: rule.action === '审批',
    reviewers: rule.reviewers,
    reason: `命中策略：${rule.name}`,
  }
}

export function evaluateAssetConnectionPolicy(rules: AccessRule[], asset: Asset): PolicyDecision {
  if (asset.connectivity === 'Offline') {
    return {
      target: '资产连接',
      action: '拒绝',
      ticketRequired: false,
      reviewers: [],
      reason: '资产连接性为 Offline，拒绝创建会话。',
    }
  }

  const rule = rules
    .filter((item) => item.enabled && item.target === '资产连接')
    .sort((a, b) => a.priority - b.priority)
    .find((item) => asset.category === 'Database' && asset.risk === '高' && item.action === '审批')

  if (!rule) {
    return {
      target: '资产连接',
      action: '接受',
      ticketRequired: false,
      reviewers: [],
      reason: '未命中资产连接复核策略，允许创建会话。',
    }
  }

  return {
    target: '资产连接',
    action: rule.action,
    matchedRuleId: rule.id,
    ticketRequired: rule.action === '审批',
    reviewers: rule.reviewers,
    reason: `命中策略：${rule.name}`,
  }
}
