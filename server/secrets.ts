import { readProductionAdapterConfig } from './adapters'
import type { SecretAccessKind } from './store'

export type SecretReadResult =
  | {
      ok: true
      maskedSecret: string
    }
  | {
      ok: false
      error: string
    }

export type SecretVaultClient = {
  readSecret: (kind: SecretAccessKind) => Promise<SecretReadResult>
}

export type SecretVaultFetch = (url: string, init?: RequestInit) => Promise<Response>

export function maskSecretValue(kind: SecretAccessKind, value: string) {
  const tail = value.slice(-4).padStart(4, '*')
  return `vault:${kind}:****-${tail}`
}

export function createMemorySecretVault(secrets: Partial<Record<SecretAccessKind, string>>): SecretVaultClient {
  return {
    readSecret: async (kind) => {
      const value = secrets[kind]
      if (!value) {
        return {
          ok: false,
          error: `Vault secret not found: ${kind}`,
        }
      }

      return {
        ok: true,
        maskedSecret: maskSecretValue(kind, value),
      }
    },
  }
}

export function createVaultSecretClient(options: {
  addr?: string
  token?: string
  fetcher?: SecretVaultFetch
} = {}): SecretVaultClient {
  const config = readProductionAdapterConfig()
  const addr = options.addr ?? config.vault.addr
  const token = options.token ?? config.vault.token
  const fetcher = options.fetcher ?? fetch

  return {
    readSecret: async (kind) => {
      if (!addr || !token) {
        return {
          ok: false,
          error: '缺少 Vault 读取配置',
        }
      }

      try {
        const response = await fetcher(`${addr.replace(/\/+$/, '')}/v1/secret/data/pam/${kind}`, {
          method: 'GET',
          headers: {
            'X-Vault-Token': token,
          },
          signal: AbortSignal.timeout(2500),
        })

        if (!response.ok) {
          return {
            ok: false,
            error: `Vault HTTP ${response.status}`,
          }
        }

        const payload = await response.json() as {
          data?: {
            data?: {
              value?: unknown
            }
            value?: unknown
          }
        }
        const rawSecret = payload.data?.data?.value ?? payload.data?.value
        if (typeof rawSecret !== 'string' || rawSecret.length === 0) {
          return {
            ok: false,
            error: 'Vault 响应缺少密文 value',
          }
        }

        return {
          ok: true,
          maskedSecret: maskSecretValue(kind, rawSecret),
        }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Vault 密文读取失败',
        }
      }
    },
  }
}
