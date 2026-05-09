import { describe, expect, it, vi } from 'vitest'
import {
  createMemorySecretVault,
  createVaultSecretClient,
  maskSecretValue,
  type SecretVaultFetch,
} from './secrets'

describe('vault secret read boundary', () => {
  it('masks secret values without exposing raw material', () => {
    const masked = maskSecretValue('backup', 'super-secret-backup-key-20260507')

    expect(masked).toBe('vault:backup:****-0507')
    expect(masked).not.toContain('super-secret')
  })

  it('reads secrets from an injected memory vault', async () => {
    const vault = createMemorySecretVault({
      backup: 'backup-key-20260507',
    })

    const result = await vault.readSecret('backup')

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.error)
    expect(result.maskedSecret).toBe('vault:backup:****-0507')
    expect(JSON.stringify(result)).not.toContain('backup-key-20260507')
  })

  it('reads HashiCorp Vault KV responses without serializing the token', async () => {
    const fetcher: SecretVaultFetch = vi.fn(async () => new Response(JSON.stringify({
      data: {
        data: {
          value: 'real-vault-secret-20260507',
        },
      },
    }), { status: 200 }))
    const vault = createVaultSecretClient({
      addr: 'https://vault.example.com',
      token: 'vault-token',
      fetcher,
    })

    const result = await vault.readSecret('backup')

    expect(fetcher).toHaveBeenCalledWith(
      'https://vault.example.com/v1/secret/data/pam/backup',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Vault-Token': 'vault-token' }),
      }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.error)
    expect(result.maskedSecret).toBe('vault:backup:****-0507')
    expect(JSON.stringify(result)).not.toContain('vault-token')
    expect(JSON.stringify(result)).not.toContain('real-vault-secret')
  })
})
