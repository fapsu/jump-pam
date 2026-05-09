import type { SshAssetBinding } from './ssh'

export function readConfiguredSshBinding(
  env: Record<string, string | undefined> = runtimeEnv(),
): { ok: true; binding: SshAssetBinding } | { ok: false; error: string } {
  const requiredKeys = [
    'PAM_ACCOUNT_SSH_HOST',
    'PAM_ACCOUNT_SSH_PORT',
    'PAM_ACCOUNT_SSH_USER',
    'PAM_ACCOUNT_SSH_KEY_PATH',
  ] as const
  const missing = requiredKeys.filter((key) => !env[key]?.trim())
  if (missing.length > 0) {
    return {
      ok: false,
      error: `账号自动化 SSH 资产未配置：缺少 ${missing.join(', ')}`,
    }
  }

  const port = Number(env.PAM_ACCOUNT_SSH_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      ok: false,
      error: '账号自动化 SSH 资产未配置：PAM_ACCOUNT_SSH_PORT 必须是 1-65535 的整数',
    }
  }

  return {
    ok: true,
    binding: {
      name: env.PAM_ACCOUNT_SSH_NAME?.trim() || '配置化 Linux SSH',
      address: env.PAM_ACCOUNT_SSH_HOST!,
      port,
      username: env.PAM_ACCOUNT_SSH_USER!,
      privateKeyPath: env.PAM_ACCOUNT_SSH_KEY_PATH!,
      org: env.PAM_ACCOUNT_SSH_ORG?.trim() || '全局组织',
    },
  }
}

function runtimeEnv(): Record<string, string | undefined> {
  const runtime = globalThis as typeof globalThis & {
    process?: {
      env?: Record<string, string | undefined>
    }
  }

  return runtime.process?.env ?? {}
}
