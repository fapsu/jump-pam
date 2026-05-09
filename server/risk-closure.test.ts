import { describe, expect, it } from 'vitest'
import { dispatchApi } from './api'
import { createMemoryMfaVerifier } from './mfa'
import { createMemoryRecordingSink } from './recording'
import { createMemorySecretVault } from './secrets'
import { createPamStore, type PamState } from './store'
import { withReadyAdapters } from './test-helpers'

describe('PAM risk closure', () => {
  it('denies backup secret access before MFA and records the denial', async () => {
    const store = createPamStore()
    const state = await store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('denied')
    expect(state.workbench.lastSecretRequest.reason).toBe('MFA_REQUIRED')
    expect(state.auditLogs[0].action).toBe('查看账号备份密钥')
    expect(state.auditLogs[0].result).toBe('拒绝')
  })

  it('allows backup secret access after MFA and records the access', async () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['vault', 'sms']), {
      mfaVerifier: createMemoryMfaVerifier({ acceptedCode: '654321', method: 'sms' }),
      secretVault: createMemorySecretVault({ backup: 'backup-key-20260507' }),
    })
    await store.verifyMfa('654321')
    const state = await store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('granted')
    expect(state.workbench.lastSecretRequest.maskedSecret).toBe('vault:backup:****-0507')
    expect(state.auditLogs[0].result).toBe('成功')
  })

  it('evaluates high-risk command through backend policy engine', () => {
    const store = createPamStore()
    const state = store.evaluateCommand('rm -rf /tmp/build-cache')

    expect(state.workbench.commandState).toBe('待复核')
    expect(state.workbench.policyDecision?.action).toBe('审批')
    expect(state.workbench.policyDecision?.matchedRuleId).toBe('acl-04')
    expect(state.tickets[0].type).toBe('命令复核')
  })

  it('connects assets through backend connector policy and audit', () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['protocol']), {
      recordingSink: createMemoryRecordingSink(),
    })
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!
    const state = store.connectAsset(oracle.id)

    expect(state.workbench.selectedAssetId).toBe(oracle.id)
    expect(state.workbench.connectorSession?.assetId).toBe(oracle.id)
    expect(state.workbench.policyDecision?.matchedRuleId).toBe('acl-02')
    expect(state.auditLogs[0].action).toBe('连接资产')
  })

  it('tests external adapters through HTTP API', async () => {
    const store = createPamStore()
    const response = await dispatchApi(store, 'POST', '/api/adapters/vault/test')
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.adapters.find((adapter) => adapter.id === 'vault')?.lastChecked).toBe('刚刚')
  })
})
