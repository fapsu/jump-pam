import { readProductionAdapterConfig } from './adapters'

export type SsoProvider = 'oidc'

export type SsoVerificationRequest = {
  provider: SsoProvider
  code: string
  state: string
  redirectUri: string
}

export type SsoVerificationResult =
  | {
      ok: true
      provider: SsoProvider
      user: string
    }
  | {
      ok: false
      error: string
    }

export type SsoVerifier = {
  verify: (request: SsoVerificationRequest) => Promise<SsoVerificationResult>
}

export type SsoVerifierFetch = (url: string, init?: RequestInit) => Promise<Response>

export function createMemorySsoVerifier({
  acceptedCode,
  user,
}: {
  acceptedCode: string
  user: string
}): SsoVerifier {
  return {
    async verify(request) {
      if (request.provider !== 'oidc') return { ok: false, error: 'SSO Provider 不支持' }
      if (!request.code || request.code !== acceptedCode) return { ok: false, error: 'SSO 回调校验失败' }
      return { ok: true, provider: 'oidc', user }
    },
  }
}

export function createProductionOidcVerifier(options: {
  issuerUrl?: string
  clientId?: string
  clientSecret?: string
  fetcher?: SsoVerifierFetch
} = {}): SsoVerifier {
  const config = readProductionAdapterConfig()
  const issuerUrl = options.issuerUrl ?? config.sso.issuerUrl
  const clientId = options.clientId ?? config.sso.clientId
  const clientSecret = options.clientSecret ?? config.sso.clientSecret
  const fetcher = options.fetcher ?? fetch

  return {
    async verify(request) {
      if (request.provider !== 'oidc') return { ok: false, error: 'SSO Provider 不支持' }
      if (!issuerUrl || !clientId || !clientSecret) return { ok: false, error: 'OIDC 生产配置缺失' }
      if (!request.code.trim() || !request.state.trim()) return { ok: false, error: 'OIDC 回调参数缺失' }

      try {
        const tokenResponse = await fetcher(`${issuerUrl.replace(/\/+$/, '')}/oauth/token`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            grant_type: 'authorization_code',
            code: request.code,
            redirect_uri: request.redirectUri,
            client_id: clientId,
            client_secret: clientSecret,
          }),
          signal: AbortSignal.timeout(2500),
        })
        if (!tokenResponse.ok) return { ok: false, error: `OIDC token 交换失败：HTTP ${tokenResponse.status}` }

        const tokenPayload = (await tokenResponse.json().catch(() => ({}))) as { access_token?: string }
        if (!tokenPayload.access_token) return { ok: false, error: 'OIDC token 响应缺少 access_token' }

        const userResponse = await fetcher(`${issuerUrl.replace(/\/+$/, '')}/userinfo`, {
          method: 'GET',
          headers: {
            authorization: `Bearer ${tokenPayload.access_token}`,
          },
          signal: AbortSignal.timeout(2500),
        })
        if (!userResponse.ok) return { ok: false, error: `OIDC userinfo 读取失败：HTTP ${userResponse.status}` }

        const userPayload = (await userResponse.json().catch(() => ({}))) as {
          preferred_username?: string
          email?: string
          sub?: string
        }
        const user = userPayload.preferred_username ?? userPayload.email ?? userPayload.sub
        if (!user) return { ok: false, error: 'OIDC userinfo 缺少用户标识' }

        return { ok: true, provider: 'oidc', user }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'OIDC 回调校验失败' }
      }
    },
  }
}
