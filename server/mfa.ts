import { createHash, randomBytes } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { readProductionAdapterConfig } from './adapters'

export type MfaMethod = 'sms' | 'radius'
export type MfaPurpose = 'backup-secret'

export type MfaVerificationRequest = {
  user: string
  purpose: MfaPurpose
  code: string
  method: MfaMethod
}

export type MfaVerificationResult =
  | {
      ok: true
      method: MfaMethod
    }
  | {
      ok: false
      error: string
    }

export type MfaVerifier = {
  verify: (request: MfaVerificationRequest) => Promise<MfaVerificationResult>
}

export type MfaVerifierFetch = (url: string, init?: RequestInit) => Promise<Response>

type RadiusClient = {
  verify: (request: MfaVerificationRequest) => Promise<boolean>
}

export function createMemoryMfaVerifier({
  acceptedCode,
  method,
}: {
  acceptedCode: string
  method: MfaMethod
}): MfaVerifier {
  return {
    async verify(request) {
      if (request.method !== method) return { ok: false, error: 'MFA 方法不匹配' }
      if (!request.code || request.code !== acceptedCode) return { ok: false, error: 'MFA 验证失败' }
      return { ok: true, method }
    },
  }
}

export function createProductionMfaVerifier(options: {
  smsGatewayUrl?: string
  smsApiKey?: string
  radiusHost?: string
  radiusPort?: string
  radiusSharedSecret?: string
  fetcher?: MfaVerifierFetch
  radiusClient?: RadiusClient
} = {}): MfaVerifier {
  const config = readProductionAdapterConfig()
  const smsGatewayUrl = options.smsGatewayUrl ?? config.sms.gatewayUrl
  const smsApiKey = options.smsApiKey ?? config.sms.apiKey
  const radiusClient = options.radiusClient ?? createRadiusClient({
    host: options.radiusHost ?? config.radius.host,
    port: options.radiusPort ?? config.radius.port,
    sharedSecret: options.radiusSharedSecret ?? config.radius.sharedSecret,
  })
  const fetcher = options.fetcher ?? fetch

  return {
    async verify(request) {
      if (!request.code.trim()) {
        return { ok: false, error: 'MFA 验证码为空' }
      }

      if (request.method === 'sms') {
        return verifySms(request, smsGatewayUrl, smsApiKey, fetcher)
      }

      return verifyRadius(request, radiusClient)
    },
  }
}

async function verifySms(
  request: MfaVerificationRequest,
  smsGatewayUrl: string,
  smsApiKey: string,
  fetcher: MfaVerifierFetch,
): Promise<MfaVerificationResult> {
  if (!smsGatewayUrl || !smsApiKey) {
    return { ok: false, error: '短信 MFA 生产配置缺失' }
  }

  try {
    const response = await fetcher(`${smsGatewayUrl.replace(/\/+$/, '')}/mfa/verify`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${smsApiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        user: request.user,
        purpose: request.purpose,
        code: request.code,
      }),
      signal: AbortSignal.timeout(2500),
    })

    if (!response.ok) {
      return { ok: false, error: `短信 MFA 网关拒绝：HTTP ${response.status}` }
    }

    const payload = (await response.json().catch(() => ({}))) as { ok?: boolean }
    if (payload.ok !== true) {
      return { ok: false, error: '短信 MFA 网关返回未通过' }
    }

    return { ok: true, method: 'sms' }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '短信 MFA 网关调用失败' }
  }
}

async function verifyRadius(
  request: MfaVerificationRequest,
  radiusClient: RadiusClient,
): Promise<MfaVerificationResult> {
  try {
    const accepted = await radiusClient.verify(request)
    return accepted ? { ok: true, method: 'radius' } : { ok: false, error: 'RADIUS MFA 拒绝' }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'RADIUS MFA 调用失败' }
  }
}

function createRadiusClient({
  host,
  port,
  sharedSecret,
}: {
  host: string
  port: string
  sharedSecret: string
}): RadiusClient {
  return {
    verify(request) {
      if (!host || !sharedSecret) {
        return Promise.resolve(false)
      }

      return new Promise<boolean>((resolve, reject) => {
        const socket = createSocket('udp4')
        const identifier = randomBytes(1)[0]
        const requestAuthenticator = randomBytes(16)
        const packet = createRadiusAccessRequest({
          identifier,
          requestAuthenticator,
          sharedSecret,
          user: request.user,
          password: request.code,
        })
        const timeout = setTimeout(() => {
          socket.close()
          reject(new Error('RADIUS MFA 请求超时'))
        }, 2500)

        socket.once('message', (message) => {
          clearTimeout(timeout)
          socket.close()
          resolve(isRadiusAccept(message, identifier, requestAuthenticator, sharedSecret))
        })
        socket.once('error', (error) => {
          clearTimeout(timeout)
          socket.close()
          reject(error)
        })
        socket.send(packet, Number(port || 1812), host)
      })
    },
  }
}

function createRadiusAccessRequest({
  identifier,
  requestAuthenticator,
  sharedSecret,
  user,
  password,
}: {
  identifier: number
  requestAuthenticator: Buffer
  sharedSecret: string
  user: string
  password: string
}) {
  const attributes = Buffer.concat([
    radiusAttribute(1, Buffer.from(user, 'utf8')),
    radiusAttribute(2, encodeRadiusPassword(password, sharedSecret, requestAuthenticator)),
  ])
  const header = Buffer.alloc(20)
  header[0] = 1
  header[1] = identifier
  header.writeUInt16BE(header.length + attributes.length, 2)
  requestAuthenticator.copy(header, 4)
  return Buffer.concat([header, attributes])
}

function radiusAttribute(type: number, value: Buffer) {
  return Buffer.concat([Buffer.from([type, value.length + 2]), value])
}

function encodeRadiusPassword(password: string, sharedSecret: string, requestAuthenticator: Buffer) {
  const raw = Buffer.from(password, 'utf8')
  const paddedLength = Math.max(16, Math.ceil(raw.length / 16) * 16)
  const padded = Buffer.alloc(paddedLength)
  raw.copy(padded)

  const encrypted: Buffer[] = []
  let previous = requestAuthenticator
  for (let offset = 0; offset < padded.length; offset += 16) {
    const digest = md5(Buffer.concat([Buffer.from(sharedSecret), previous]))
    const block = padded.subarray(offset, offset + 16)
    const encryptedBlock = Buffer.alloc(16)
    for (let index = 0; index < 16; index += 1) {
      encryptedBlock[index] = block[index] ^ digest[index]
    }
    encrypted.push(encryptedBlock)
    previous = encryptedBlock
  }

  return Buffer.concat(encrypted)
}

function isRadiusAccept(
  message: Buffer,
  identifier: number,
  requestAuthenticator: Buffer,
  sharedSecret: string,
) {
  if (message.length < 20) return false
  const code = message[0]
  const responseIdentifier = message[1]
  const length = message.readUInt16BE(2)
  if (responseIdentifier !== identifier || length > message.length) return false

  const responseAuthenticator = message.subarray(4, 20)
  const attributes = message.subarray(20, length)
  const expectedAuthenticator = md5(Buffer.concat([
    Buffer.from([code, responseIdentifier]),
    uint16(length),
    requestAuthenticator,
    attributes,
    Buffer.from(sharedSecret),
  ]))

  return code === 2 && responseAuthenticator.equals(expectedAuthenticator)
}

function uint16(value: number) {
  const buffer = Buffer.alloc(2)
  buffer.writeUInt16BE(value, 0)
  return buffer
}

function md5(value: Buffer) {
  return createHash('md5').update(value).digest()
}
