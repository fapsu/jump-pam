import { describe, expect, it } from 'vitest'
import { createMemoryAuditSink, createAuditStorageState } from './audit'
import { createMemoryRecordingSink, createRecordingStorageState } from './recording'
import { createMemoryStateSink, createStateStorageState } from './state-persistence'
import { evaluateProductionReadiness } from './readiness'
import { createPamStore } from './store'
import { withReadyAdapters } from './test-helpers'

describe('production readiness gate', () => {
  it('blocks production readiness when adapters or durable storage are not ready', () => {
    const report = evaluateProductionReadiness(createPamStore().getState(), { now: () => '22:20:00' })

    expect(report.ready).toBe(false)
    expect(report.checkedAt).toBe('22:20:00')
    expect(report.blockers.some((blocker) => blocker.id === 'adapter:vault')).toBe(true)
    expect(report.blockers.some((blocker) => blocker.id === 'storage:audit')).toBe(true)
    expect(report.blockers.some((blocker) => blocker.id === 'storage:recording')).toBe(true)
    expect(report.blockers.some((blocker) => blocker.id === 'storage:state')).toBe(true)
  })

  it('reports ready when adapters and platform evidence storage are healthy', () => {
    const baseState = createPamStore().getState()
    const state = {
      ...withReadyAdapters(baseState, ['vault', 'sms', 'sso', 'radius', 'protocol']),
      auditStorage: createAuditStorageState(createMemoryAuditSink()),
      recordingStorage: createRecordingStorageState(createMemoryRecordingSink()),
      stateStorage: createStateStorageState(createMemoryStateSink()),
    }

    const report = evaluateProductionReadiness(state, { now: () => '22:21:00' })

    expect(report.ready).toBe(true)
    expect(report.blockers).toEqual([])
    expect(report.mode).toBe('production')
  })
})
