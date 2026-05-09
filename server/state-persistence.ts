/// <reference types="node" />

import { readFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'

export type StateStorageState = {
  status: '内存模式' | '快照正常' | '已恢复' | '写入失败' | '校验失败'
  risk: '缺少状态持久化' | '状态快照完整' | '状态快照写入失败' | '状态快照校验失败'
  sink: string
  lastVersion: string
  lastHash: string
  lastError: string
  persistedSnapshots: number
  sequence: number
}

export type StateSnapshot = {
  version: string
  sequence: number
  savedAt: string
  payload: Record<string, unknown>
  hash: string
  persisted: boolean
}

export type StateSinkWriteResult = {
  ok: boolean
  error?: string
}

export type StateSink = {
  id: string
  write: (snapshot: StateSnapshot) => StateSinkWriteResult
}

export type MemoryStateSink = StateSink & {
  records: StateSnapshot[]
}

export type StateSnapshotRestoreResult = {
  ok: boolean
  snapshot: StateSnapshot | null
  storage: StateStorageState
}

const SNAPSHOT_VERSION = 'pam-state-v1'

export function createStateStorageState(sink: StateSink | null): StateStorageState {
  return {
    status: sink ? '快照正常' : '内存模式',
    risk: sink ? '状态快照完整' : '缺少状态持久化',
    sink: sink?.id ?? 'memory',
    lastVersion: SNAPSHOT_VERSION,
    lastHash: 'GENESIS',
    lastError: '',
    persistedSnapshots: 0,
    sequence: 0,
  }
}

export function createStateSnapshot(
  state: unknown,
  chain: { sequence: number; savedAt: string },
): StateSnapshot {
  const payload = sanitizeState(state)
  const input = {
    version: SNAPSHOT_VERSION,
    sequence: chain.sequence,
    savedAt: chain.savedAt,
    payload,
  }

  return {
    ...input,
    hash: hashStateSnapshotInput(input),
    persisted: false,
  }
}

export function loadStateSnapshot(path = runtimeEnv().PAM_STATE_SNAPSHOT_PATH): StateSnapshotRestoreResult {
  const sink = createFileStateSink(path)
  const storage = createStateStorageState(sink)
  if (!path || !sink) {
    return {
      ok: false,
      snapshot: null,
      storage,
    }
  }

  try {
    const snapshot = JSON.parse(readFileSync(path, 'utf8')) as StateSnapshot
    const expectedHash = hashStateSnapshotInput({
      version: snapshot.version,
      sequence: snapshot.sequence,
      savedAt: snapshot.savedAt,
      payload: snapshot.payload,
    })

    if (snapshot.version !== SNAPSHOT_VERSION || snapshot.hash !== expectedHash) {
      return {
        ok: false,
        snapshot: null,
        storage: {
          ...storage,
          status: '校验失败',
          risk: '状态快照校验失败',
          lastVersion: snapshot.version ?? SNAPSHOT_VERSION,
          lastHash: snapshot.hash ?? 'INVALID',
          lastError: '状态快照 hash 校验失败',
          sequence: Number(snapshot.sequence ?? 0),
        },
      }
    }

    return {
      ok: true,
      snapshot: {
        ...snapshot,
        persisted: true,
      },
      storage: {
        ...storage,
        status: '已恢复',
        risk: '状态快照完整',
        lastVersion: snapshot.version,
        lastHash: snapshot.hash,
        lastError: '',
        persistedSnapshots: Number(snapshot.sequence ?? 0),
        sequence: Number(snapshot.sequence ?? 0),
      },
    }
  } catch (error) {
    if (isMissingSnapshot(error)) {
      return {
        ok: false,
        snapshot: null,
        storage,
      }
    }

    return {
      ok: false,
      snapshot: null,
      storage: {
        ...storage,
        status: '校验失败',
        risk: '状态快照校验失败',
        lastError: error instanceof Error ? error.message : '状态快照读取失败',
      },
    }
  }
}

export function applyStateSnapshotWrite(
  storage: StateStorageState,
  sink: StateSink | null,
  snapshot: StateSnapshot,
): { snapshot: StateSnapshot; storage: StateStorageState } {
  if (!sink) {
    return {
      snapshot,
      storage: {
        ...storage,
        status: '内存模式',
        risk: '缺少状态持久化',
        sink: 'memory',
        lastVersion: snapshot.version,
        lastHash: snapshot.hash,
        sequence: snapshot.sequence,
      },
    }
  }

  const result = sink.write(snapshot)
  if (!result.ok) {
    return {
      snapshot,
      storage: {
        ...storage,
        status: '写入失败',
        risk: '状态快照写入失败',
        sink: sink.id,
        lastVersion: snapshot.version,
        lastHash: snapshot.hash,
        lastError: result.error ?? '状态快照写入失败',
        sequence: snapshot.sequence,
      },
    }
  }

  return {
    snapshot: {
      ...snapshot,
      persisted: true,
    },
    storage: {
      ...storage,
      status: '快照正常',
      risk: '状态快照完整',
      sink: sink.id,
      lastVersion: snapshot.version,
      lastHash: snapshot.hash,
      lastError: '',
      persistedSnapshots: storage.persistedSnapshots + 1,
      sequence: snapshot.sequence,
    },
  }
}

export function createMemoryStateSink(id = 'memory://state'): MemoryStateSink {
  const sink: MemoryStateSink = {
    id,
    records: [],
    write: (snapshot) => {
      sink.records.push(snapshot)
      return { ok: true }
    },
  }

  return sink
}

export function createFileStateSink(path = runtimeEnv().PAM_STATE_SNAPSHOT_PATH): StateSink | null {
  if (!path) return null

  return {
    id: path,
    write: (snapshot) => {
      try {
        mkdirSync(dirname(path), { recursive: true })
        const tmpPath = `${path}.tmp`
        writeFileSync(tmpPath, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: 'utf8' })
        renameSync(tmpPath, path)
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '状态快照写入失败',
        }
      }
    },
  }
}

function sanitizeState(state: unknown): Record<string, unknown> {
  const payload = JSON.parse(JSON.stringify(state)) as Record<string, unknown>
  delete payload.stateStorage
  return payload
}

function hashStateSnapshotInput(input: {
  version: string
  sequence: number
  savedAt: string
  payload: Record<string, unknown>
}) {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex')
}

function isMissingSnapshot(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

function runtimeEnv(): Record<string, string | undefined> {
  const runtime = globalThis as typeof globalThis & {
    process?: {
      env?: Record<string, string | undefined>
    }
  }

  return runtime.process?.env ?? {}
}
