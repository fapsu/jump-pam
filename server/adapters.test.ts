import { describe, expect, it, vi } from 'vitest'
import {
  createAdapterCatalog,
  probeAdapter,
  readProductionAdapterConfig,
  type AdapterProbeFetch,
} from './adapters'
import { createPamStore, type PamState } from './store'
import { dispatchApi } from './api'

describe('production adapter readiness', () => {
  it('marks external adapters as production risks when required config is missing', () => {
    const config = readProductionAdapterConfig({})
    const adapters = createAdapterCatalog(config)
    const vault = adapters.find((adapter) => adapter.id === 'vault')!

    expect(vault.configured).toBe(false)
    expect(vault.status).toBe('待配置')
    expect(vault.risk).toBe('缺少生产配置')
    expect(vault.missing).toEqual(['PAM_VAULT_ADDR', 'PAM_VAULT_TOKEN'])
  })

  it('redacts production secrets while showing safe endpoints', () => {
    const config = readProductionAdapterConfig({
      PAM_VAULT_ADDR: 'https://vault.example.com',
      PAM_VAULT_TOKEN: 'super-secret-token',
      PAM_PROTOCOL_CONNECTOR_URL: 'https://connector.example.com',
      PAM_PROTOCOL_CONNECTOR_TOKEN: 'connector-token',
    })
    const serialized = JSON.stringify(createAdapterCatalog(config))

    expect(serialized).toContain('https://vault.example.com')
    expect(serialized).toContain('https://connector.example.com')
    expect(serialized).not.toContain('super-secret-token')
    expect(serialized).not.toContain('connector-token')
  })

  it('probes configured HTTP adapters with injected fetch and records latency', async () => {
    const config = readProductionAdapterConfig({
      PAM_VAULT_ADDR: 'https://vault.example.com',
      PAM_VAULT_TOKEN: 'token',
    })
    const vault = createAdapterCatalog(config).find((adapter) => adapter.id === 'vault')!
    const fetcher: AdapterProbeFetch = vi.fn(async () => new Response('{}', { status: 200 }))

    const result = await probeAdapter(vault, { fetcher, now: () => 1000 })

    expect(fetcher).toHaveBeenCalledWith(
      'https://vault.example.com/v1/sys/health',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Vault-Token': 'token' }),
      }),
    )
    expect(result.status).toBe('已连接')
    expect(result.risk).toBe('生产连接正常')
    expect(result.lastChecked).toBe('刚刚')
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
  })

  it('records failed probes without exposing secrets', async () => {
    const config = readProductionAdapterConfig({
      PAM_PROTOCOL_CONNECTOR_URL: 'https://connector.example.com',
      PAM_PROTOCOL_CONNECTOR_TOKEN: 'connector-token',
    })
    const protocol = createAdapterCatalog(config).find((adapter) => adapter.id === 'protocol')!
    const fetcher: AdapterProbeFetch = vi.fn(async () => new Response('down', { status: 503 }))

    const result = await probeAdapter(protocol, { fetcher, now: () => 1000 })

    expect(result.status).toBe('连接失败')
    expect(result.risk).toBe('生产连接失败')
    expect(result.lastError).toContain('HTTP 503')
    expect(JSON.stringify(result)).not.toContain('connector-token')
  })

  it('updates store adapter status and audit through HTTP API', async () => {
    const initialState = {
      ...createPamStore().getState(),
      adapters: createAdapterCatalog(
        readProductionAdapterConfig({
          PAM_VAULT_ADDR: 'https://vault.example.com',
          PAM_VAULT_TOKEN: 'token',
        }),
      ),
    } satisfies PamState
    const store = createPamStore(initialState, {
      probeAdapter: async (adapter) => ({
        ...adapter,
        status: '已连接',
        risk: '生产连接正常',
        lastChecked: '刚刚',
        latencyMs: 12,
      }),
    })

    const response = await dispatchApi(store, 'POST', '/api/adapters/vault/test')
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.adapters.find((adapter) => adapter.id === 'vault')?.latencyMs).toBe(12)
    expect(body.auditLogs[0].action).toBe('适配器健康检查')
    expect(body.auditLogs[0].result).toBe('生产连接正常')
  })
})
