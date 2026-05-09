import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  createFileStateSink,
  createMemoryStateSink,
  createStateSnapshot,
  createStateStorageState,
  loadStateSnapshot,
  type StateSink,
} from './state-persistence'
import { createInitialState, createPamStore, createRestoredInitialState } from './store'

describe('state snapshot persistence readiness', () => {
  it('reports production risk when no state snapshot sink is configured', () => {
    const state = createStateStorageState(null)

    expect(state.status).toBe('内存模式')
    expect(state.risk).toBe('缺少状态持久化')
    expect(state.sink).toBe('memory')
  })

  it('creates integrity-hashed snapshots without self-referencing state storage', () => {
    const snapshot = createStateSnapshot(
      {
        appearance: { brandName: 'JumpServer PAM' },
        stateStorage: { lastHash: 'previous-self-reference' },
      },
      {
        sequence: 1,
        savedAt: '21:30:00',
      },
    )

    expect(snapshot.hash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(snapshot.payload)).toContain('JumpServer PAM')
    expect(JSON.stringify(snapshot.payload)).not.toContain('previous-self-reference')
  })

  it('writes a state snapshot for backend mutations when a sink is configured', () => {
    const stateSink = createMemoryStateSink('memory://state')
    const store = createPamStore(undefined, { stateSink })

    const state = store.updateAppearance({
      brandName: 'Acme PAM',
      accentColor: '#2563eb',
      themeMode: 'dark',
    })
    const payload = stateSink.records[0].payload as { appearance: { brandName: string } }

    expect(stateSink.records).toHaveLength(1)
    expect(payload.appearance.brandName).toBe('Acme PAM')
    expect(state.stateStorage.status).toBe('快照正常')
    expect(state.stateStorage.risk).toBe('状态快照完整')
    expect(state.stateStorage.persistedSnapshots).toBe(1)
  })

  it('returns state snapshot write failure risk in authoritative state', () => {
    const failingSink: StateSink = {
      id: 'failing://state',
      write: () => ({ ok: false, error: 'disk read-only' }),
    }
    const store = createPamStore(undefined, { stateSink: failingSink })

    const state = store.toggleAccessRule(store.getState().accessRules[0].id)

    expect(state.stateStorage.status).toBe('写入失败')
    expect(state.stateStorage.risk).toBe('状态快照写入失败')
    expect(state.stateStorage.lastError).toBe('disk read-only')
  })

  it('loads and verifies a state snapshot from disk', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pam-state-')), 'snapshot.json')
    const sink = createFileStateSink(path)!
    const snapshot = createStateSnapshot(
      {
        ...createInitialState(),
        appearance: {
          brandName: 'Restored PAM',
          accentColor: '#2563eb',
          themeMode: 'dark',
        },
      },
      {
        sequence: 7,
        savedAt: '21:40:00',
      },
    )

    expect(sink.write(snapshot).ok).toBe(true)
    const result = loadStateSnapshot(path)

    expect(result.ok).toBe(true)
    expect(result.snapshot?.hash).toBe(snapshot.hash)
    expect(result.storage.status).toBe('已恢复')
    expect(result.storage.risk).toBe('状态快照完整')
  })

  it('detects a tampered state snapshot on load', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pam-state-')), 'snapshot.json')
    const snapshot = createStateSnapshot(
      {
        ...createInitialState(),
        appearance: {
          brandName: 'Trusted PAM',
          accentColor: '#0a9b83',
          themeMode: 'light',
        },
      },
      {
        sequence: 3,
        savedAt: '21:45:00',
      },
    )
    const tampered = {
      ...snapshot,
      payload: {
        ...snapshot.payload,
        appearance: {
          brandName: 'Tampered PAM',
          accentColor: '#dc2626',
          themeMode: 'dark',
        },
      },
    }
    writeFileSync(path, `${JSON.stringify(tampered, null, 2)}\n`, { encoding: 'utf8' })

    const result = loadStateSnapshot(path)

    expect(result.ok).toBe(false)
    expect(result.storage.status).toBe('校验失败')
    expect(result.storage.risk).toBe('状态快照校验失败')
  })

  it('keeps configured state storage ready when no snapshot has been written yet', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pam-state-')), 'missing-snapshot.json')

    const result = loadStateSnapshot(path)

    expect(result.ok).toBe(false)
    expect(result.snapshot).toBeNull()
    expect(result.storage.status).toBe('快照正常')
    expect(result.storage.risk).toBe('状态快照完整')
    expect(result.storage.sink).toBe(path)
  })

  it('restores initial store state from a verified snapshot', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pam-state-')), 'snapshot.json')
    const sink = createFileStateSink(path)!
    const snapshot = createStateSnapshot(
      {
        ...createInitialState(),
        appearance: {
          brandName: 'Restored From Disk',
          accentColor: '#2563eb',
          themeMode: 'dark',
        },
      },
      {
        sequence: 5,
        savedAt: '21:50:00',
      },
    )
    sink.write(snapshot)

    const state = createRestoredInitialState(path)

    expect(state.appearance.brandName).toBe('Restored From Disk')
    expect(state.stateStorage.status).toBe('已恢复')
    expect(state.stateStorage.sequence).toBe(5)
  })
})
