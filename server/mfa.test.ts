import { describe, expect, it, vi } from 'vitest'
import {
  createMemoryMfaVerifier,
  createProductionMfaVerifier,
  type MfaVerifierFetch,
} from './mfa'
import { createPamStore } from './store'
import { withReadyAdapters } from './test-helpers'

describe('MFA verification boundary', () => {
  it('memory verifier accepts only the configured challenge code', async () => {
    const verifier = createMemoryMfaVerifier({ acceptedCode: '654321', method: 'sms' })

    await expect(verifier.verify({
      code: '000000',
      method: 'sms',
      purpose: 'backup-secret',
      user: 'Administrator',
    })).resolves.toMatchObject({ ok: false })

    await expect(verifier.verify({
      code: '654321',
      method: 'sms',
      purpose: 'backup-secret',
      user: 'Administrator',
    })).resolves.toEqual({ ok: true, method: 'sms' })
  })

  it('production SMS verifier calls the gateway without exposing the code in results', async () => {
    const fetcher: MfaVerifierFetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    const verifier = createProductionMfaVerifier({
      smsGatewayUrl: 'https://sms.example.com',
      smsApiKey: 'sms-token',
      fetcher,
    })

    const result = await verifier.verify({
      code: '654321',
      method: 'sms',
      purpose: 'backup-secret',
      user: 'Administrator',
    })

    expect(fetcher).toHaveBeenCalledWith(
      'https://sms.example.com/mfa/verify',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ authorization: 'Bearer sms-token' }),
      }),
    )
    expect(result).toEqual({ ok: true, method: 'sms' })
    expect(JSON.stringify(result)).not.toContain('654321')
    expect(JSON.stringify(result)).not.toContain('sms-token')
  })

  it('denies MFA verification when no production MFA adapter is ready', async () => {
    const store = createPamStore()

    const state = await store.verifyMfa('654321')

    expect(state.workbench.mfaVerified).toBe(false)
    expect(state.workbench.lastMfaAttempt.status).toBe('denied')
    expect(state.workbench.lastMfaAttempt.reason).toBe('MFA_ADAPTER_NOT_READY')
    expect(state.auditLogs[0].result).toBe('MFA 适配器未就绪')
  })

  it('verifies MFA only through a ready adapter and successful verifier', async () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['sms']), {
      mfaVerifier: createMemoryMfaVerifier({ acceptedCode: '654321', method: 'sms' }),
    })

    const state = await store.verifyMfa('654321')

    expect(state.workbench.mfaVerified).toBe(true)
    expect(state.workbench.lastMfaAttempt.status).toBe('verified')
    expect(state.workbench.lastMfaAttempt.reason).toBe('MFA_OK')
    expect(state.auditLogs[0].result).toBe('成功')
  })

  it('allows configured RADIUS to be proven by the production challenge', async () => {
    const initialState = createPamStore().getState()
    const store = createPamStore({
      ...initialState,
      adapters: initialState.adapters.map((adapter) =>
        adapter.id === 'radius'
          ? {
              ...adapter,
              status: '配置就绪',
              configured: true,
              missing: [],
              risk: '等待生产探测',
              lastError: '',
            }
          : adapter,
      ),
    }, {
      mfaVerifier: createMemoryMfaVerifier({ acceptedCode: '654321', method: 'radius' }),
    })

    const state = await store.verifyMfa('654321')

    expect(state.workbench.mfaVerified).toBe(true)
    expect(state.workbench.lastMfaAttempt.method).toBe('radius')
    expect(state.adapters.find((adapter) => adapter.id === 'radius')?.risk).toBe('生产连接正常')
  })
})
