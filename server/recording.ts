/// <reference types="node" />

import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
import type { Asset } from '../src/data'

export type SessionManifestInput = {
  sessionId: string
  assetId: string
  protocol: Asset['category']
  gateway: string
  user: string
  startedAt: string
}

export type SessionManifest = SessionManifestInput & {
  integrityHash: string
  persisted: boolean
}

export type SessionCommandRecording = {
  kind: 'command'
  sessionId: string
  assetId: string
  user: string
  command: string
  stdout: string
  stderr: string
  exitCode: number | null
  recordedAt: string
  integrityHash: string
  persisted: boolean
}

export type SessionFileListRecording = {
  kind: 'file-list'
  sessionId: string
  assetId: string
  user: string
  path: string
  entryCount: number
  entries: string[]
  recordedAt: string
  integrityHash: string
  persisted: boolean
}

export type SessionFileTransferRecording = {
  kind: 'file-transfer'
  sessionId: string
  assetId: string
  user: string
  direction: 'upload' | 'download'
  path: string
  size: number
  recordedAt: string
  integrityHash: string
  persisted: boolean
}

export type SessionRecordingRecord =
  | SessionManifest
  | SessionCommandRecording
  | SessionFileListRecording
  | SessionFileTransferRecording

export type RecordingStorageState = {
  status: '未配置' | '录像存储正常' | '写入失败'
  risk: '缺少会话录像存储' | '会话证据完整' | '录像写入失败'
  sink: string
  lastSessionId: string
  lastHash: string
  lastError: string
  recordedSessions: number
  sequence: number
}

export type RecordingSinkWriteResult = {
  ok: boolean
  error?: string
}

export type RecordingSink = {
  id: string
  write: (record: SessionRecordingRecord) => RecordingSinkWriteResult
}

export type MemoryRecordingSink = RecordingSink & {
  records: SessionRecordingRecord[]
}

export function createRecordingStorageState(sink: RecordingSink | null): RecordingStorageState {
  return {
    status: sink ? '录像存储正常' : '未配置',
    risk: sink ? '会话证据完整' : '缺少会话录像存储',
    sink: sink?.id ?? 'memory',
    lastSessionId: '',
    lastHash: 'GENESIS',
    lastError: '',
    recordedSessions: 0,
    sequence: 0,
  }
}

export function createSessionManifest(input: SessionManifestInput): SessionManifest {
  const integrityHash = createHash('sha256').update(JSON.stringify(input)).digest('hex')

  return {
    ...input,
    integrityHash,
    persisted: false,
  }
}

export function createSessionCommandRecording(input: Omit<SessionCommandRecording, 'kind' | 'integrityHash' | 'persisted'>): SessionCommandRecording {
  return {
    kind: 'command',
    ...input,
    integrityHash: createHash('sha256').update(JSON.stringify({ kind: 'command', ...input })).digest('hex'),
    persisted: false,
  }
}

export function createSessionFileListRecording(input: Omit<SessionFileListRecording, 'kind' | 'integrityHash' | 'persisted'>): SessionFileListRecording {
  return {
    kind: 'file-list',
    ...input,
    integrityHash: createHash('sha256').update(JSON.stringify({ kind: 'file-list', ...input })).digest('hex'),
    persisted: false,
  }
}

export function createSessionFileTransferRecording(
  input: Omit<SessionFileTransferRecording, 'kind' | 'integrityHash' | 'persisted'>,
): SessionFileTransferRecording {
  return {
    kind: 'file-transfer',
    ...input,
    integrityHash: createHash('sha256').update(JSON.stringify({ kind: 'file-transfer', ...input })).digest('hex'),
    persisted: false,
  }
}

export function applyRecordingWrite(
  storage: RecordingStorageState,
  sink: RecordingSink | null,
  record: SessionRecordingRecord,
): { manifest: SessionRecordingRecord; storage: RecordingStorageState } {
  if (!sink) {
    return {
      manifest: record,
      storage: {
        ...storage,
        status: '未配置',
        risk: '缺少会话录像存储',
        sink: 'memory',
        lastSessionId: record.sessionId,
        lastHash: record.integrityHash,
        sequence: storage.sequence + 1,
      },
    }
  }

  const persistedRecord = {
    ...record,
    persisted: true,
  }
  const result = sink.write(persistedRecord)
  if (!result.ok) {
    return {
      manifest: record,
      storage: {
        ...storage,
        status: '写入失败',
        risk: '录像写入失败',
        sink: sink.id,
        lastSessionId: record.sessionId,
        lastHash: record.integrityHash,
        lastError: result.error ?? '录像写入失败',
        sequence: storage.sequence + 1,
      },
    }
  }

  return {
    manifest: persistedRecord,
    storage: {
      ...storage,
      status: '录像存储正常',
      risk: '会话证据完整',
      sink: sink.id,
      lastSessionId: record.sessionId,
      lastHash: record.integrityHash,
      lastError: '',
      recordedSessions: storage.recordedSessions + 1,
      sequence: storage.sequence + 1,
    },
  }
}

export function createMemoryRecordingSink(id = 'memory://recording'): MemoryRecordingSink {
  const sink: MemoryRecordingSink = {
    id,
    records: [],
    write: (manifest) => {
      sink.records.push(manifest)
      return { ok: true }
    },
  }

  return sink
}

export function createFileRecordingSink(path = runtimeEnv().PAM_RECORDING_MANIFEST_PATH): RecordingSink | null {
  if (!path) return null

  return {
    id: path,
    write: (manifest) => {
      try {
        mkdirSync(dirname(path), { recursive: true })
        appendFileSync(path, `${JSON.stringify(manifest)}\n`, { encoding: 'utf8' })
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '录像写入失败',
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
