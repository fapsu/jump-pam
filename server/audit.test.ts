import { describe, expect, it } from 'vitest'
import {
  createAuditEvent,
  createAuditStorageState,
  createMemoryAuditSink,
  type AuditEvent,
  type AuditSink,
} from './audit'
import { createMemoryAccountAutomationWorker } from './accounts'
import { createPamStore } from './store'

const backupWorker = createMemoryAccountAutomationWorker({
  backup: {
    ok: true,
    total: 2,
    success: 2,
    evidence: '备份文件：memory://backup.json',
  },
})

describe('durable audit readiness', () => {
  it('reports production risk when no durable audit sink is configured', () => {
    const state = createAuditStorageState(null)

    expect(state.status).toBe('内存模式')
    expect(state.risk).toBe('缺少持久审计存储')
    expect(state.sink).toBe('memory')
  })

  it('creates hash-chained audit events', () => {
    const first = createAuditEvent(
      { time: '20:00:00', user: 'system', action: '账号备份', target: '全局组织', result: '成功' },
      { sequence: 1, previousHash: 'GENESIS' },
    )
    const second = createAuditEvent(
      { time: '20:00:01', user: 'system', action: '账号改密', target: '生产账号', result: '运行中' },
      { sequence: 2, previousHash: first.hash },
    )

    expect(first.sequence).toBe(1)
    expect(first.previousHash).toBe('GENESIS')
    expect(first.hash).toMatch(/^[a-f0-9]{64}$/)
    expect(second.previousHash).toBe(first.hash)
    expect(second.hash).not.toBe(first.hash)
  })

  it('marks store audit events as not persisted when no sink exists', async () => {
    const store = createPamStore(undefined, { accountAutomation: backupWorker })
    const task = store.getState().accountTasks.find((item) => item.type === '账号备份')!

    const state = await store.runAccountTask(task.id)

    const auditEvent = expectAuditEvent(state.auditLogs[0])
    expect(auditEvent.persisted).toBe(false)
    expect(auditEvent.hash).toMatch(/^[a-f0-9]{64}$/)
    expect(state.auditStorage.risk).toBe('缺少持久审计存储')
  })

  it('persists store audit events through an injected sink and updates integrity state', async () => {
    const sink = createMemoryAuditSink('memory://audit-jsonl')
    const store = createPamStore(undefined, { auditSink: sink, accountAutomation: backupWorker })
    const task = store.getState().accountTasks.find((item) => item.type === '账号备份')!

    const state = await store.runAccountTask(task.id)

    expect(sink.records).toHaveLength(1)
    const auditEvent = expectAuditEvent(state.auditLogs[0])
    expect(auditEvent.persisted).toBe(true)
    expect(state.auditStorage.status).toBe('持久化正常')
    expect(state.auditStorage.risk).toBe('审计链完整')
    expect(state.auditStorage.lastHash).toBe(auditEvent.hash)
    expect(state.auditStorage.persistedEvents).toBe(1)
  })

  it('keeps in-memory audit and marks write failure when sink fails', async () => {
    const failingSink: AuditSink = {
      id: 'failing://audit',
      write: () => ({ ok: false, error: 'disk full' }),
    }
    const store = createPamStore(undefined, { auditSink: failingSink, accountAutomation: backupWorker })
    const task = store.getState().accountTasks.find((item) => item.type === '账号备份')!

    const state = await store.runAccountTask(task.id)

    const auditEvent = expectAuditEvent(state.auditLogs[0])
    expect(auditEvent.persisted).toBe(false)
    expect(state.auditStorage.status).toBe('写入失败')
    expect(state.auditStorage.risk).toBe('审计写入失败')
    expect(state.auditStorage.lastError).toBe('disk full')
  })
})

function expectAuditEvent(event: unknown): AuditEvent {
  expect(event).toEqual(
    expect.objectContaining({
      sequence: expect.any(Number),
      previousHash: expect.any(String),
      hash: expect.any(String),
      persisted: expect.any(Boolean),
    }),
  )

  return event as AuditEvent
}
