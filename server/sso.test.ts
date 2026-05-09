import { describe, expect, it, vi } from 'vitest'
import { dispatchApi } from './api'
import {
  createMemorySsoVerifier,
  createProductionOidcVerifier,
  type SsoVerifierFetch,
} from './sso'
import { createPamStore, type PamState } from './store'
import { withReadyAdapters } from './test-helpers'

describe('SSO callback boundary', () => {
  it('memory verifier accepts only the configured callback code', async () => {
    const verifier = createMemorySsoVerifier({ acceptedCode: 'oidc-code', user: 'lin.yang' })

    await expect(verifier.verify({
      code: 'wrong',
      provider: 'oidc',
      redirectUri: 'https://pam.example.com/api/sso/oidc/callback',
      state: 'state-1',
    })).resolves.toMatchObject({ ok: false })

    await expect(verifier.verify({
      code: 'oidc-code',
      provider: 'oidc',
      redirectUri: 'https://pam.example.com/api/sso/oidc/callback',
      state: 'state-1',
    })).resolves.toEqual({ ok: true, provider: 'oidc', user: 'lin.yang' })
  })

  it('production OIDC verifier exchanges the callback code without exposing secrets in results', async () => {
    const fetcher: SsoVerifierFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'idp-token' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ preferred_username: 'lin.yang' }), { status: 200 }))
    const verifier = createProductionOidcVerifier({
      issuerUrl: 'https://idp.example.com',
      clientId: 'pam-client',
      clientSecret: 'client-secret',
      fetcher,
    })

    const result = await verifier.verify({
      code: 'oidc-code',
      provider: 'oidc',
      redirectUri: 'https://pam.example.com/api/sso/oidc/callback',
      state: 'state-1',
    })

    expect(fetcher).toHaveBeenCalledWith(
      'https://idp.example.com/oauth/token',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'content-type': 'application/json' }),
      }),
    )
    expect(fetcher).toHaveBeenCalledWith(
      'https://idp.example.com/userinfo',
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: 'Bearer idp-token' }),
      }),
    )
    expect(result).toEqual({ ok: true, provider: 'oidc', user: 'lin.yang' })
    expect(JSON.stringify(result)).not.toContain('oidc-code')
    expect(JSON.stringify(result)).not.toContain('client-secret')
    expect(JSON.stringify(result)).not.toContain('idp-token')
  })

  it('denies OIDC callback when SSO adapter is not production-ready', async () => {
    const store = createPamStore()

    const response = await dispatchApi(store, 'POST', '/api/sso/oidc/callback', {
      code: 'oidc-code',
      state: 'state-1',
      redirectUri: 'https://pam.example.com/api/sso/oidc/callback',
    })
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.auth.lastSsoAttempt.status).toBe('denied')
    expect(body.auth.lastSsoAttempt.reason).toBe('SSO_ADAPTER_NOT_READY')
    expect(body.auth.currentUser).toBe('Administrator')
    expect(body.auditLogs[0].result).toBe('SSO 适配器未就绪')
  })

  it('authenticates OIDC callback only through a ready adapter and successful verifier', async () => {
    const store = createPamStore(withReadyAdapters(createPamStore().getState(), ['sso']), {
      ssoVerifier: createMemorySsoVerifier({ acceptedCode: 'oidc-code', user: 'lin.yang' }),
    })

    const response = await dispatchApi(store, 'POST', '/api/sso/oidc/callback', {
      code: 'oidc-code',
      state: 'state-1',
      redirectUri: 'https://pam.example.com/api/sso/oidc/callback',
    })
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.auth.currentUser).toBe('lin.yang')
    expect(body.auth.lastSsoAttempt.status).toBe('authenticated')
    expect(body.auth.lastSsoAttempt.reason).toBe('SSO_OK')
    expect(body.auditLogs[0].result).toBe('成功')
  })
})
