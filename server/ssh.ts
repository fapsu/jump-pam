import { execFile } from 'node:child_process'

export type SshAssetBinding = {
  name: string
  address: string
  port: number
  username: string
  privateKeyPath: string
  org: string
}

export type SshProbeResult =
  | {
      ok: true
      hostname: string
      user: string
      kernel: string
      sudo: boolean
    }
  | {
      ok: false
      error: string
    }

export type SshProbe = {
  probe: (binding: SshAssetBinding) => Promise<SshProbeResult>
}

export type SshCommandResult =
  | {
      ok: true
      stdout: string
      stderr: string
      exitCode: number
    }
  | {
      ok: false
      error: string
    }

export type SshFileEntry = {
  name: string
  path: string
  type: 'directory' | 'file'
  size: number
  owner: string
  modified: string
}

export type SshListResult =
  | {
      ok: true
      path: string
      entries: SshFileEntry[]
    }
  | {
      ok: false
      path: string
      error: string
    }

export type SshReadFileResult =
  | {
      ok: true
      path: string
      fileName: string
      size: number
      contentBase64: string
    }
  | {
      ok: false
      path: string
      error: string
    }

export type SshWriteFileResult =
  | {
      ok: true
      path: string
      size: number
    }
  | {
      ok: false
      path: string
      error: string
    }

export type SshCreateDirectoryResult =
  | {
      ok: true
      path: string
    }
  | {
      ok: false
      path: string
      error: string
    }

export type SshRenamePathResult =
  | {
      ok: true
      fromPath: string
      toPath: string
    }
  | {
      ok: false
      path: string
      error: string
    }

export type SshDeletePathsResult =
  | {
      ok: true
      paths: string[]
    }
  | {
      ok: false
      paths: string[]
      error: string
    }

export type SshSessionBridge = {
  exec: (binding: SshAssetBinding, command: string) => Promise<SshCommandResult>
  listFiles: (binding: SshAssetBinding, path: string) => Promise<SshListResult>
  readFile: (binding: SshAssetBinding, path: string) => Promise<SshReadFileResult>
  writeFile: (binding: SshAssetBinding, path: string, contentBase64: string) => Promise<SshWriteFileResult>
  createDirectory?: (binding: SshAssetBinding, path: string) => Promise<SshCreateDirectoryResult>
  renamePath?: (binding: SshAssetBinding, fromPath: string, toPath: string) => Promise<SshRenamePathResult>
  deletePaths?: (binding: SshAssetBinding, paths: string[]) => Promise<SshDeletePathsResult>
}

export function createMemorySshProbe(result: Omit<Extract<SshProbeResult, { ok: true }>, 'ok' | 'user'> & {
  user?: string
}): SshProbe {
  return {
    async probe(binding) {
      return {
        ok: true,
        hostname: result.hostname,
        user: result.user ?? binding.username,
        kernel: result.kernel,
        sudo: result.sudo,
      }
    },
  }
}

export function createLocalSshSessionBridge(): SshSessionBridge {
  return {
    async exec(binding, command) {
      if (!isSafeInteractiveCommand(command)) {
        return { ok: false, error: '命令包含不允许的控制字符或长度超限' }
      }
      const result = await runSshCommand(binding, command, 15000)
      if (!result.ok) return result
      return {
        ok: true,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
      }
    },
    async listFiles(binding, path) {
      if (!isSafeRemotePath(path)) {
        return { ok: false, path, error: '目录路径不合法' }
      }
      const command = [
        `requested=${quotePosix(path)}`,
        'if [ "$requested" = "~" ]; then target="$HOME"; else target="$requested"; fi',
        'if [ ! -d "$target" ]; then printf "NOT_DIRECTORY\\n" >&2; exit 3; fi',
        'actual=$(cd "$target" && pwd -P) || exit 4',
        'printf "__JMS_PATH__\\t%s\\n" "$actual"',
        'find "$target" -maxdepth 1 -mindepth 1 -printf "%f\\t%p\\t%y\\t%s\\t%u\\t%TY-%Tm-%Td %TH:%TM\\n" | sort',
      ].join('; ')
      const result = await runSshCommand(binding, command, 10000)
      if (!result.ok) return { ok: false, path, error: result.error }
      if (result.exitCode !== 0) {
        return { ok: false, path, error: sanitizedSshError(result.stderr || `远端目录读取失败：${result.exitCode}`) }
      }
      const listing = parseFindOutput(result.stdout, path)
      return {
        ok: true,
        path: listing.path,
        entries: listing.entries,
      }
    },
    async readFile(binding, path) {
      if (!isSafeRemotePath(path)) {
        return { ok: false, path, error: '文件路径不合法' }
      }
      const command = [
        `requested=${quotePosix(path)}`,
        'if [ ! -f "$requested" ]; then printf "NOT_FILE\\n" >&2; exit 3; fi',
        `size=$(wc -c < "$requested") || exit 4`,
        `if [ "$size" -gt ${1024 * 1024} ]; then printf "FILE_TOO_LARGE\\n" >&2; exit 5; fi`,
        'dir=$(dirname "$requested")',
        'name=$(basename "$requested")',
        'actual_dir=$(cd "$dir" && pwd -P) || exit 6',
        'actual="$actual_dir/$name"',
        'printf "__JMS_FILE__\\t%s\\t%s\\t%s\\n" "$actual" "$name" "$size"',
        'base64 "$requested"',
      ].join('; ')
      const result = await runSshCommand(binding, command, 10000)
      if (!result.ok) return { ok: false, path, error: result.error }
      if (result.exitCode !== 0) {
        return { ok: false, path, error: sanitizedSshError(result.stderr || `远端文件读取失败：${result.exitCode}`) }
      }
      return parseReadFileOutput(result.stdout, path)
    },
    async writeFile(binding, path, contentBase64) {
      if (!isSafeRemotePath(path)) {
        return { ok: false, path, error: '文件路径不合法' }
      }
      if (!isSafeBase64Payload(contentBase64)) {
        return { ok: false, path, error: '上传内容不合法或超过 1MB 限制' }
      }
      const command = [
        `target=${quotePosix(path)}`,
        `payload=${quotePosix(contentBase64)}`,
        'dir=$(dirname "$target")',
        'name=$(basename "$target")',
        'if [ ! -d "$dir" ]; then printf "PARENT_NOT_DIRECTORY\\n" >&2; exit 3; fi',
        'actual_dir=$(cd "$dir" && pwd -P) || exit 4',
        'actual="$actual_dir/$name"',
        'umask 077',
        'printf "%s" "$payload" | base64 -d > "$actual" || exit 5',
        'size=$(wc -c < "$actual") || exit 6',
        'printf "__JMS_WRITE__\\t%s\\t%s\\n" "$actual" "$size"',
      ].join('; ')
      const result = await runSshCommand(binding, command, 15000)
      if (!result.ok) return { ok: false, path, error: result.error }
      if (result.exitCode !== 0) {
        return { ok: false, path, error: sanitizedSshError(result.stderr || `远端文件写入失败：${result.exitCode}`) }
      }
      return parseWriteFileOutput(result.stdout, path)
    },
    async createDirectory(binding, path) {
      if (!isSafeRemotePath(path)) {
        return { ok: false, path, error: '目录路径不合法' }
      }
      const command = [
        `target=${quotePosix(path)}`,
        'parent=$(dirname "$target")',
        'if [ ! -d "$parent" ]; then printf "PARENT_NOT_DIRECTORY\\n" >&2; exit 3; fi',
        'mkdir -- "$target" || exit 4',
        'actual=$(cd "$target" && pwd -P) || exit 5',
        'printf "__JMS_MKDIR__\\t%s\\n" "$actual"',
      ].join('; ')
      const result = await runSshCommand(binding, command, 10000)
      if (!result.ok) return { ok: false, path, error: result.error }
      if (result.exitCode !== 0) {
        return { ok: false, path, error: sanitizedSshError(result.stderr || `远端目录创建失败：${result.exitCode}`) }
      }
      return parseCreateDirectoryOutput(result.stdout, path)
    },
    async renamePath(binding, fromPath, toPath) {
      if (!isSafeRemotePath(fromPath) || !isSafeRemotePath(toPath)) {
        return { ok: false, path: fromPath, error: '路径不合法' }
      }
      const command = [
        `source=${quotePosix(fromPath)}`,
        `target=${quotePosix(toPath)}`,
        'parent=$(dirname "$target")',
        'if [ ! -e "$source" ]; then printf "SOURCE_NOT_FOUND\\n" >&2; exit 3; fi',
        'if [ ! -d "$parent" ]; then printf "PARENT_NOT_DIRECTORY\\n" >&2; exit 4; fi',
        'mv -- "$source" "$target" || exit 5',
        'actual_parent=$(cd "$parent" && pwd -P) || exit 6',
        'actual="$actual_parent/$(basename "$target")"',
        'printf "__JMS_RENAME__\\t%s\\t%s\\n" "$source" "$actual"',
      ].join('; ')
      const result = await runSshCommand(binding, command, 10000)
      if (!result.ok) return { ok: false, path: fromPath, error: result.error }
      if (result.exitCode !== 0) {
        return { ok: false, path: fromPath, error: sanitizedSshError(result.stderr || `远端路径重命名失败：${result.exitCode}`) }
      }
      return parseRenamePathOutput(result.stdout, fromPath)
    },
    async deletePaths(binding, paths) {
      if (paths.length === 0 || paths.length > 50 || paths.some((path) => !isSafeRemotePath(path) || isProtectedDeletePath(binding, path))) {
        return { ok: false, paths, error: '删除路径不合法' }
      }
      const command = [
        `set -- ${paths.map(quotePosix).join(' ')}`,
        'for target; do if [ ! -e "$target" ]; then printf "TARGET_NOT_FOUND %s\\n" "$target" >&2; exit 3; fi; rm -rf -- "$target" || exit 4; done',
        'printf "__JMS_DELETE__\\t%s\\n" "$#"',
      ].join('; ')
      const result = await runSshCommand(binding, command, 15000)
      if (!result.ok) return { ok: false, paths, error: result.error }
      if (result.exitCode !== 0) {
        return { ok: false, paths, error: sanitizedSshError(result.stderr || `远端路径删除失败：${result.exitCode}`) }
      }
      return { ok: true, paths }
    },
  }
}

export function createLocalSshProbe(): SshProbe {
  return {
    probe(binding) {
      const remote = `${binding.username}@${binding.address}`
      const command = [
        'printf "hostname=%s\\n" "$(hostname)"',
        'printf "user=%s\\n" "$(whoami)"',
        'printf "kernel=%s\\n" "$(uname -srm)"',
        'if sudo -n true >/dev/null 2>&1; then printf "sudo=true\\n"; else printf "sudo=false\\n"; fi',
      ].join('; ')

      return new Promise<SshProbeResult>((resolve) => {
        execFile(
          'ssh',
          [
            '-i',
            binding.privateKeyPath,
            '-p',
            String(binding.port),
            '-o',
            'BatchMode=yes',
            '-o',
            'ConnectTimeout=5',
            '-o',
            'StrictHostKeyChecking=no',
            '-o',
            'UserKnownHostsFile=/tmp/jumpserver-qa-ssh/known_hosts',
            remote,
            command,
          ],
          { timeout: 7000 },
          (error, stdout, stderr) => {
            if (error) {
              resolve({ ok: false, error: sanitizedSshError(stderr || error.message) })
              return
            }
            resolve(parseProbeOutput(stdout))
          },
        )
      })
    },
  }
}

function runSshCommand(binding: SshAssetBinding, command: string, timeout: number) {
  const remote = `${binding.username}@${binding.address}`
  return new Promise<SshCommandResult>((resolve) => {
    execFile(
      'ssh',
      [
        '-i',
        binding.privateKeyPath,
        '-p',
        String(binding.port),
        '-o',
        'BatchMode=yes',
        '-o',
        'ConnectTimeout=5',
        '-o',
        'StrictHostKeyChecking=no',
        '-o',
        'UserKnownHostsFile=/tmp/jumpserver-qa-ssh/known_hosts',
        remote,
        command,
      ],
      { timeout },
      (error, stdout, stderr) => {
        const exitCode = typeof error === 'object' && error && 'code' in error && typeof error.code === 'number'
          ? error.code
          : 0
        if (error && exitCode === 0) {
          resolve({ ok: false, error: sanitizedSshError(stderr || error.message) })
          return
        }
        resolve({
          ok: true,
          stdout,
          stderr,
          exitCode,
        })
      },
    )
  })
}

function parseProbeOutput(stdout: string): SshProbeResult {
  const fields = Object.fromEntries(
    stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf('=')
        return separator === -1 ? [line, ''] : [line.slice(0, separator), line.slice(separator + 1)]
      }),
  )

  if (!fields.hostname || !fields.user || !fields.kernel) {
    return { ok: false, error: 'SSH 探测输出缺少主机信息' }
  }

  return {
    ok: true,
    hostname: fields.hostname,
    user: fields.user,
    kernel: fields.kernel,
    sudo: fields.sudo === 'true',
  }
}

function sanitizedSshError(error: string) {
  const line = error.split('\n').find(Boolean) ?? 'SSH 探测失败'
  return line.replace(/\/[^\s]*id_[a-z0-9_/-]+/gi, '[key]')
}

function parseFindOutput(stdout: string, requestedPath: string): { path: string; entries: SshFileEntry[] } {
  const lines = stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const pathLine = lines.find((line) => line.startsWith('__JMS_PATH__\t'))
  const path = pathLine?.split('\t')[1] || requestedPath
  const entries = lines
    .filter((line) => !line.startsWith('__JMS_PATH__\t'))
    .map((line) => {
      const [name, path, type, size, owner, modified] = line.split('\t')
      const entryType: SshFileEntry['type'] = type === 'd' ? 'directory' : 'file'
      return {
        name,
        path,
        type: entryType,
        size: Number(size || 0),
        owner: owner || '-',
        modified: modified || '-',
      }
    })
  return { path, entries }
}

function parseReadFileOutput(stdout: string, requestedPath: string): SshReadFileResult {
  const separator = stdout.indexOf('\n')
  const header = separator === -1 ? stdout.trim() : stdout.slice(0, separator).trim()
  const [prefix, path, fileName, size] = header.split('\t')
  if (prefix !== '__JMS_FILE__' || !path || !fileName) {
    return { ok: false, path: requestedPath, error: '远端文件读取输出不完整' }
  }
  const contentBase64 = (separator === -1 ? '' : stdout.slice(separator + 1)).replace(/\s+/g, '')
  return {
    ok: true,
    path,
    fileName,
    size: Number(size || 0),
    contentBase64,
  }
}

function parseWriteFileOutput(stdout: string, requestedPath: string): SshWriteFileResult {
  const line = stdout
    .split('\n')
    .map((item) => item.trim())
    .find((item) => item.startsWith('__JMS_WRITE__\t'))
  const [, path, size] = line?.split('\t') ?? []
  if (!path) {
    return { ok: false, path: requestedPath, error: '远端文件写入输出不完整' }
  }
  return {
    ok: true,
    path,
    size: Number(size || 0),
  }
}

function parseCreateDirectoryOutput(stdout: string, requestedPath: string): SshCreateDirectoryResult {
  const line = stdout
    .split('\n')
    .map((item) => item.trim())
    .find((item) => item.startsWith('__JMS_MKDIR__\t'))
  const [, path] = line?.split('\t') ?? []
  return path ? { ok: true, path } : { ok: false, path: requestedPath, error: '远端目录创建输出不完整' }
}

function parseRenamePathOutput(stdout: string, requestedPath: string): SshRenamePathResult {
  const line = stdout
    .split('\n')
    .map((item) => item.trim())
    .find((item) => item.startsWith('__JMS_RENAME__\t'))
  const [, fromPath, toPath] = line?.split('\t') ?? []
  return toPath ? { ok: true, fromPath: fromPath || requestedPath, toPath } : { ok: false, path: requestedPath, error: '远端重命名输出不完整' }
}

function isSafeInteractiveCommand(command: string) {
  return command.length > 0 && command.length <= 500 && !/[\0\r]/.test(command)
}

function isSafeRemotePath(path: string) {
  return (path === '~' || path.startsWith('/')) && path.length <= 256 && !/[\0\r\n]/.test(path)
}

function isProtectedDeletePath(binding: SshAssetBinding, path: string) {
  return path === '/' || path === '~' || path === `/home/${binding.username}` || path.split('/').filter(Boolean).length < 2
}

function isSafeBase64Payload(value: string) {
  return value.length <= 1024 * 1024 * 2 && (value === '' || /^[A-Za-z0-9+/=]+$/.test(value))
}

function quotePosix(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`
}
