/// <reference types="node" />

import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'

export type AuditEventInput = {
  time: string
  user: string
  action: string
  target: string
  result: string
}

export type AuditEvent = AuditEventInput & {
  sequence: number
  previousHash: string
  hash: string
  persisted: boolean
}

export type AuditStorageState = {
  status: '内存模式' | '持久化正常' | '写入失败'
  risk: '缺少持久审计存储' | '审计链完整' | '审计写入失败'
  sink: string
  lastHash: string
  lastError: string
  persistedEvents: number
  sequence: number
}

export type AuditSinkWriteResult = {
  ok: boolean
  error?: string
}

export type AuditSink = {
  id: string
  write: (event: AuditEvent) => AuditSinkWriteResult
}

export type MemoryAuditSink = AuditSink & {
  records: AuditEvent[]
}

const GENESIS_HASH = 'GENESIS'

export function createAuditStorageState(sink: AuditSink | null): AuditStorageState {
  return {
    status: sink ? '持久化正常' : '内存模式',
    risk: sink ? '审计链完整' : '缺少持久审计存储',
    sink: sink?.id ?? 'memory',
    lastHash: GENESIS_HASH,
    lastError: '',
    persistedEvents: 0,
    sequence: 0,
  }
}

export function createAuditEvent(
  input: AuditEventInput,
  chain: { sequence: number; previousHash: string },
): AuditEvent {
  const payload = {
    sequence: chain.sequence,
    previousHash: chain.previousHash,
    time: input.time,
    user: input.user,
    action: input.action,
    target: input.target,
    result: input.result,
  }
  const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex')

  return {
    ...payload,
    hash,
    persisted: false,
  }
}

export function applyAuditWrite(
  storage: AuditStorageState,
  sink: AuditSink | null,
  event: AuditEvent,
): { event: AuditEvent; storage: AuditStorageState } {
  if (!sink) {
    return {
      event,
      storage: {
        ...storage,
        status: '内存模式',
        risk: '缺少持久审计存储',
        sink: 'memory',
        lastHash: event.hash,
        sequence: event.sequence,
      },
    }
  }

  const result = sink.write(event)
  if (!result.ok) {
    return {
      event: {
        ...event,
        persisted: false,
      },
      storage: {
        ...storage,
        status: '写入失败',
        risk: '审计写入失败',
        sink: sink.id,
        lastHash: event.hash,
        lastError: result.error ?? '审计写入失败',
        sequence: event.sequence,
      },
    }
  }

  return {
    event: {
      ...event,
      persisted: true,
    },
    storage: {
      ...storage,
      status: '持久化正常',
      risk: '审计链完整',
      sink: sink.id,
      lastHash: event.hash,
      lastError: '',
      persistedEvents: storage.persistedEvents + 1,
      sequence: event.sequence,
    },
  }
}

export function createMemoryAuditSink(id = 'memory://audit'): MemoryAuditSink {
  const sink: MemoryAuditSink = {
    id,
    records: [],
    write: (event) => {
      sink.records.push(event)
      return { ok: true }
    },
  }

  return sink
}

export function createFileAuditSink(path = runtimeEnv().PAM_AUDIT_LOG_PATH): AuditSink | null {
  if (!path) return null

  return {
    id: path,
    write: (event) => {
      try {
        mkdirSync(dirname(path), { recursive: true })
        appendFileSync(path, `${JSON.stringify(event)}\n`, { encoding: 'utf8' })
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '审计写入失败',
        }
      }
    },
  }
}

function runtimeEnv(): Record<string, string | undefined> {
  const runtime = globalThis as typeof globalThis & {
    process?: {
      env?: Record<string, string | undefined>
    }
  }

  return runtime.process?.env ?? {}
}
