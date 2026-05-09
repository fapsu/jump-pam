import { describe, expect, it } from 'vitest'
import { createMemoryMfaVerifier } from './mfa'
import { createMemoryRecordingSink } from './recording'
import { createMemorySecretVault, type SecretVaultClient } from './secrets'
import { createPamStore } from './store'
import { withReadyAdapters } from './test-helpers'

describe('production fail-closed boundaries', () => {
  it('denies backup secret access after MFA when Vault is not production-ready', async () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['sms']), {
      mfaVerifier: createMemoryMfaVerifier({ acceptedCode: '654321', method: 'sms' }),
    })
    await store.verifyMfa('654321')

    const state = await store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('denied')
    expect(state.workbench.lastSecretRequest.reason).toBe('VAULT_NOT_READY')
    expect(state.workbench.lastSecretRequest.maskedSecret).toBe('')
    expect(state.auditLogs[0].result).toBe('Vault 未就绪')
  })

  it('grants backup secret access only when Vault is production-ready and MFA passed', async () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['vault', 'sms']), {
      mfaVerifier: createMemoryMfaVerifier({ acceptedCode: '654321', method: 'sms' }),
      secretVault: createMemorySecretVault({ backup: 'backup-key-20260507' }),
    })
    await store.verifyMfa('654321')

    const state = await store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('granted')
    expect(state.workbench.lastSecretRequest.reason).toBe('MFA_OK')
    expect(state.workbench.lastSecretRequest.maskedSecret).toBe('vault:backup:****-0507')
    expect(state.auditLogs[0].result).toBe('成功')
  })

  it('denies backup secret access when Vault secret read fails', async () => {
    const failingVault: SecretVaultClient = {
      readSecret: async () => ({ ok: false, error: 'permission denied' }),
    }
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['vault', 'sms']), {
      mfaVerifier: createMemoryMfaVerifier({ acceptedCode: '654321', method: 'sms' }),
      secretVault: failingVault,
    })
    await store.verifyMfa('654321')

    const state = await store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('denied')
    expect(state.workbench.lastSecretRequest.reason).toBe('VAULT_SECRET_READ_FAILED')
    expect(state.workbench.lastSecretRequest.maskedSecret).toBe('')
    expect(state.auditLogs[0].result).toBe('Vault 密文读取失败')
  })

  it('fails asset connection when protocol connector is not production-ready', () => {
    const store = createPamStore()
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!

    const state = store.connectAsset(oracle.id)

    expect(state.workbench.connectorSession?.status).toBe('连接失败')
    expect(state.workbench.connectorSession?.message).toContain('协议连接器未就绪')
    expect(state.workbench.policyDecision).toBeNull()
    expect(state.auditLogs[0].result).toBe('连接器未就绪')
  })

  it('evaluates asset ACL only after protocol connector is production-ready', () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['protocol']), {
      recordingSink: createMemoryRecordingSink(),
    })
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!

    const state = store.connectAsset(oracle.id)

    expect(state.workbench.connectorSession?.status).toBe('等待审批')
    expect(state.workbench.policyDecision?.matchedRuleId).toBe('acl-02')
    expect(state.auditLogs[0].result).toBe('审批中')
  })
})
