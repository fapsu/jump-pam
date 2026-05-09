export type AdapterKind = 'vault' | 'sms' | 'identity' | 'protocol' | 'api'

export type AdapterStatus = {
  id: string
  name: string
  kind: AdapterKind
  status: '已连接' | '待配置' | '连接失败' | '配置就绪'
  endpoint: string
  capabilities: string[]
  lastChecked: string
  configured: boolean
  missing: string[]
  risk: '生产连接正常' | '缺少生产配置' | '生产连接失败' | '等待生产探测' | '本地 API'
  lastError: string
  latencyMs: number | null
  probeUrl: string
}

export type ProductionAdapterEnv = Record<string, string | undefined>

export type ProductionAdapterConfig = {
  vault: {
    addr: string
    token: string
  }
  sms: {
    gatewayUrl: string
    apiKey: string
  }
  sso: {
    issuerUrl: string
    clientId: string
    clientSecret: string
  }
  radius: {
    host: string
    port: string
    sharedSecret: string
  }
  protocol: {
    connectorUrl: string
    token: string
  }
}

export type AdapterProbeFetch = (url: string, init?: RequestInit) => Promise<Response>

export type AdapterProbeOptions = {
  fetcher?: AdapterProbeFetch
  now?: () => number
}

type AdapterPrivateAuth = {
  authHeader?: Record<string, string>
}

export function readProductionAdapterConfig(env: ProductionAdapterEnv = runtimeEnv()): ProductionAdapterConfig {
  return {
    vault: {
      addr: env.PAM_VAULT_ADDR ?? '',
      token: env.PAM_VAULT_TOKEN ?? '',
    },
    sms: {
      gatewayUrl: env.PAM_SMS_GATEWAY_URL ?? '',
      apiKey: env.PAM_SMS_API_KEY ?? '',
    },
    sso: {
      issuerUrl: env.PAM_SSO_ISSUER_URL ?? '',
      clientId: env.PAM_SSO_CLIENT_ID ?? '',
      clientSecret: env.PAM_SSO_CLIENT_SECRET ?? '',
    },
    radius: {
      host: env.PAM_RADIUS_HOST ?? '',
      port: env.PAM_RADIUS_PORT ?? '',
      sharedSecret: env.PAM_RADIUS_SHARED_SECRET ?? '',
    },
    protocol: {
      connectorUrl: env.PAM_PROTOCOL_CONNECTOR_URL ?? '',
      token: env.PAM_PROTOCOL_CONNECTOR_TOKEN ?? '',
    },
  }
}

export function createAdapterCatalog(config: ProductionAdapterConfig = readProductionAdapterConfig()): AdapterStatus[] {
  return [
    createAdapter({
      id: 'vault',
      name: 'HashiCorp Vault',
      kind: 'vault',
      endpoint: config.vault.addr || '未配置',
      probeUrl: config.vault.addr ? joinUrl(config.vault.addr, '/v1/sys/health') : '',
      required: [
        ['PAM_VAULT_ADDR', config.vault.addr],
        ['PAM_VAULT_TOKEN', config.vault.token],
      ],
      authHeader: config.vault.token ? { 'X-Vault-Token': config.vault.token } : {},
      capabilities: ['账号密文存储', '备份密钥托管', '密钥元数据同步'],
    }),
    createAdapter({
      id: 'sms',
      name: '短信认证网关',
      kind: 'sms',
      endpoint: config.sms.gatewayUrl || '未配置',
      probeUrl: config.sms.gatewayUrl ? joinUrl(config.sms.gatewayUrl, '/health') : '',
      required: [
        ['PAM_SMS_GATEWAY_URL', config.sms.gatewayUrl],
        ['PAM_SMS_API_KEY', config.sms.apiKey],
      ],
      authHeader: config.sms.apiKey ? { authorization: `Bearer ${config.sms.apiKey}` } : {},
      capabilities: ['登录二次认证', '关键操作验证码', '工单通知'],
    }),
    createAdapter({
      id: 'sso',
      name: '企业 SSO Broker',
      kind: 'identity',
      endpoint: config.sso.issuerUrl || '未配置',
      probeUrl: config.sso.issuerUrl ? joinUrl(config.sso.issuerUrl, '/.well-known/openid-configuration') : '',
      required: [
        ['PAM_SSO_ISSUER_URL', config.sso.issuerUrl],
        ['PAM_SSO_CLIENT_ID', config.sso.clientId],
        ['PAM_SSO_CLIENT_SECRET', config.sso.clientSecret],
      ],
      capabilities: ['OIDC', 'OAuth2', 'SAML2', '企业 IM 扫码'],
    }),
    createAdapter({
      id: 'radius',
      name: 'RADIUS MFA',
      kind: 'identity',
      endpoint: config.radius.host ? `${config.radius.host}:${config.radius.port || '1812'}` : '未配置',
      probeUrl: '',
      required: [
        ['PAM_RADIUS_HOST', config.radius.host],
        ['PAM_RADIUS_PORT', config.radius.port],
        ['PAM_RADIUS_SHARED_SECRET', config.radius.sharedSecret],
      ],
      capabilities: ['登录 Challenge', '命令复核前 MFA', '备份密钥查看 MFA'],
    }),
    createAdapter({
      id: 'protocol',
      name: '协议连接器池',
      kind: 'protocol',
      endpoint: config.protocol.connectorUrl || '未配置',
      probeUrl: config.protocol.connectorUrl ? joinUrl(config.protocol.connectorUrl, '/health') : '',
      required: [
        ['PAM_PROTOCOL_CONNECTOR_URL', config.protocol.connectorUrl],
        ['PAM_PROTOCOL_CONNECTOR_TOKEN', config.protocol.token],
      ],
      authHeader: config.protocol.token ? { authorization: `Bearer ${config.protocol.token}` } : {},
      capabilities: ['SSH', 'RDP', 'VNC', 'Database', 'Kubernetes', 'RemoteApp'],
    }),
    {
      id: 'rest-api',
      name: 'REST API',
      kind: 'api',
      status: '已连接',
      endpoint: '/api',
      capabilities: ['状态查询', '任务触发', '审计写入', '策略决策'],
      lastChecked: '刚刚',
      configured: true,
      missing: [],
      risk: '本地 API',
      lastError: '',
      latencyMs: 0,
      probeUrl: '/api/health',
    },
  ]
}

export function markAdapterTested(adapters: AdapterStatus[], id: string) {
  return adapters.map((adapter) =>
    adapter.id === id
      ? {
          ...adapter,
          lastChecked: '刚刚',
        }
      : adapter,
  )
}

export async function probeAdapter(
  adapter: AdapterStatus,
  options: AdapterProbeOptions = {},
): Promise<AdapterStatus> {
  if (!adapter.configured) {
    return {
      ...adapter,
      status: '待配置',
      risk: '缺少生产配置',
      lastChecked: '刚刚',
      lastError: `缺少环境变量：${adapter.missing.join(', ')}`,
      latencyMs: null,
    }
  }

  if (adapter.id === 'radius') {
    return {
      ...adapter,
      status: '配置就绪',
      risk: '等待生产探测',
      lastChecked: '刚刚',
      lastError: 'RADIUS 需要生产网络中的 Access-Request 探测，当前仅验证配置完整性。',
      latencyMs: null,
    }
  }

  if (adapter.id === 'rest-api') {
    return {
      ...adapter,
      status: '已连接',
      risk: '本地 API',
      lastChecked: '刚刚',
      lastError: '',
      latencyMs: 0,
    }
  }

  const fetcher = options.fetcher ?? fetch
  const startedAt = options.now?.() ?? Date.now()

  try {
    const response = await fetcher(adapter.probeUrl, {
      method: 'GET',
      headers: probeHeaders(adapter),
      signal: AbortSignal.timeout(2500),
    })
    const latencyMs = Math.max(0, (options.now?.() ?? Date.now()) - startedAt)

    if (!response.ok) {
      return {
        ...adapter,
        status: '连接失败',
        risk: '生产连接失败',
        lastChecked: '刚刚',
        lastError: `HTTP ${response.status}`,
        latencyMs,
      }
    }

    return {
      ...adapter,
      status: '已连接',
      risk: '生产连接正常',
      lastChecked: '刚刚',
      lastError: '',
      latencyMs,
    }
  } catch (error) {
    return {
      ...adapter,
      status: '连接失败',
      risk: '生产连接失败',
      lastChecked: '刚刚',
      lastError: error instanceof Error ? error.message : '探测失败',
      latencyMs: null,
    }
  }
}

function createAdapter(input: {
  id: AdapterStatus['id']
  name: string
  kind: AdapterKind
  endpoint: string
  probeUrl: string
  required: Array<[string, string]>
  authHeader?: Record<string, string>
  capabilities: string[]
}): AdapterStatus {
  const missing = input.required.filter(([, value]) => !value).map(([key]) => key)
  const configured = missing.length === 0

  const adapter: AdapterStatus = {
    id: input.id,
    name: input.name,
    kind: input.kind,
    status: configured ? '配置就绪' : '待配置',
    endpoint: input.endpoint,
    capabilities: input.capabilities,
    lastChecked: '未探测',
    configured,
    missing,
    risk: configured ? '等待生产探测' : '缺少生产配置',
    lastError: configured ? '' : `缺少环境变量：${missing.join(', ')}`,
    latencyMs: null,
    probeUrl: input.probeUrl,
  }

  Object.defineProperty(adapter, 'authHeader', {
    value: input.authHeader ?? {},
    enumerable: false,
  })

  return adapter
}

function joinUrl(base: string, path: string) {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

function probeHeaders(adapter: AdapterStatus): Record<string, string> {
  const privateAuth = (adapter as AdapterStatus & AdapterPrivateAuth).authHeader
  if (privateAuth) return privateAuth

  if (adapter.id === 'vault') {
    return {
      'X-Vault-Token': readProductionAdapterConfig().vault.token,
    }
  }

  if (adapter.id === 'sms') {
    return {
      authorization: `Bearer ${readProductionAdapterConfig().sms.apiKey}`,
    }
  }

  if (adapter.id === 'protocol') {
    return {
      authorization: `Bearer ${readProductionAdapterConfig().protocol.token}`,
    }
  }

  return {}
}

function runtimeEnv(): ProductionAdapterEnv {
  const runtime = globalThis as typeof globalThis & {
    process?: {
      env?: ProductionAdapterEnv
    }
  }

  return runtime.process?.env ?? {}
}
