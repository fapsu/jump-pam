import { describe, expect, it } from 'vitest'
import {
  createMemoryRecordingSink,
  createRecordingStorageState,
  createSessionManifest,
  type RecordingSink,
} from './recording'
import { createPamStore } from './store'
import { withReadyAdapters } from './test-helpers'

describe('session recording readiness', () => {
  it('reports production risk when no session recording sink is configured', () => {
    const state = createRecordingStorageState(null)

    expect(state.status).toBe('未配置')
    expect(state.risk).toBe('缺少会话录像存储')
    expect(state.sink).toBe('memory')
  })

  it('creates integrity-hashed session manifests', () => {
    const manifest = createSessionManifest({
      sessionId: 'S-1',
      assetId: 'a-06',
      protocol: 'Database',
      gateway: 'Chen Database Proxy',
      user: 'Administrator',
      startedAt: '20:00:00',
    })

    expect(manifest.integrityHash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(manifest)).toContain('S-1')
  })

  it('fails asset connection when protocol is ready but recording storage is missing', () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['protocol']))
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!

    const state = store.connectAsset(oracle.id)

    expect(state.workbench.connectorSession?.status).toBe('连接失败')
    expect(state.workbench.connectorSession?.message).toContain('会话录像存储未就绪')
    expect(state.workbench.policyDecision).toBeNull()
    expect(state.recordingStorage.risk).toBe('缺少会话录像存储')
    expect(state.auditLogs[0].result).toBe('录像存储未就绪')
  })

  it('evaluates asset ACL only after protocol and recording sinks are healthy', () => {
    const recordingSink = createMemoryRecordingSink('memory://recording')
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['protocol']), {
      recordingSink,
    })
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!

    const state = store.connectAsset(oracle.id)

    expect(state.workbench.connectorSession?.status).toBe('等待审批')
    expect(state.workbench.connectorSession?.sessionId).toMatch(/^S-/)
    expect(state.workbench.policyDecision?.matchedRuleId).toBe('acl-02')
    expect(recordingSink.records).toHaveLength(1)
    expect(state.recordingStorage.status).toBe('录像存储正常')
    expect(state.recordingStorage.risk).toBe('会话证据完整')
    expect(state.recordingStorage.recordedSessions).toBe(1)
  })

  it('fails asset connection when recording sink write fails', () => {
    const failingSink: RecordingSink = {
      id: 'failing://recording',
      write: () => ({ ok: false, error: 'object storage unavailable' }),
    }
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['protocol']), {
      recordingSink: failingSink,
    })
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!

    const state = store.connectAsset(oracle.id)

    expect(state.workbench.connectorSession?.status).toBe('连接失败')
    expect(state.workbench.connectorSession?.message).toContain('录像写入失败')
    expect(state.recordingStorage.status).toBe('写入失败')
    expect(state.recordingStorage.risk).toBe('录像写入失败')
    expect(state.recordingStorage.lastError).toBe('object storage unavailable')
  })
})
