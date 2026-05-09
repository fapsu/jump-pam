import { describe, expect, it } from 'vitest'
import type { Asset } from '../src/data'
import { createMemoryRecordingSink } from './recording'
import type { SshAssetBinding, SshSessionBridge } from './ssh'
import { createPamStore } from './store'

const localBinding: SshAssetBinding = {
  name: 'QA Linux SSH',
  address: '127.0.0.1',
  port: 2222,
  username: 'qauser',
  privateKeyPath: '/tmp/jumpserver-qa-ssh/id_ed25519',
  org: 'R&D Team',
}

const localAsset: Asset = {
  id: 'ssh-127-0-0-1-2222-qauser',
  name: 'QA Linux SSH',
  address: '127.0.0.1:2222',
  platform: 'Linux',
  category: 'SSH',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 1,
  risk: '低',
}

describe('session IO bridge', () => {
  it('executes terminal commands through the configured SSH bridge and stores transcript evidence', async () => {
    const executed: string[] = []
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        executed.push(command)
        return { ok: true, stdout: `remote:${command}\n`, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return { ok: true, path, entries: [] }
      },
      async readFile(_binding, path) {
        return { ok: false, path, error: 'not implemented in this test' }
      },
      async writeFile(_binding, path, contentBase64) {
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
    }
    const recordingSink = createMemoryRecordingSink('memory://recording')
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink,
        sshSessionBridge: bridge,
      },
    )

    store.connectAsset(localAsset.id)
    const state = await store.executeSessionCommand('whoami')

    expect(executed).toEqual(['whoami'])
    expect(state.workbench.terminalTranscript.join('\n')).toContain('remote:whoami')
    expect(state.auditLogs[0]).toMatchObject({
      action: '执行终端命令',
      result: '成功',
    })
    expect(recordingSink.records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'command',
          command: 'whoami',
          stdout: 'remote:whoami\n',
        }),
      ]),
    )
    expect(state.recordingEvents[0]).toMatchObject({
      kind: 'command',
      command: 'whoami',
    })
  })

  it('blocks high-risk commands before SSH execution when command review is not approved', async () => {
    const executed: string[] = []
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        executed.push(command)
        return { ok: true, stdout: 'should-not-run', stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return { ok: true, path, entries: [] }
      },
      async readFile(_binding, path) {
        return { ok: false, path, error: 'not implemented in this test' }
      },
      async writeFile(_binding, path, contentBase64) {
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
    }
    const recordingSink = createMemoryRecordingSink('memory://recording')
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink,
        sshSessionBridge: bridge,
      },
    )

    store.connectAsset(localAsset.id)
    const state = await store.executeSessionCommand('rm -rf /tmp/build-cache')

    expect(executed).toEqual([])
    expect(state.workbench.terminalTranscript.join('\n')).toContain('等待命令复核')
    expect(state.tickets[0]).toMatchObject({
      type: '命令复核',
      state: '待审批',
    })
    expect(recordingSink.records).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'command',
          command: 'rm -rf /tmp/build-cache',
        }),
      ]),
    )
  })

  it('lists remote files through the configured SSH bridge for SFTP sessions', async () => {
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return {
          ok: true,
          path,
          entries: [
            {
              name: '.ssh',
              path: `${path}/.ssh`,
              type: 'directory',
              size: 0,
              owner: 'qauser',
              modified: '2026-05-08 03:10',
            },
          ],
        }
      },
      async readFile(_binding, path) {
        return { ok: false, path, error: 'not implemented in this test' }
      },
      async writeFile(_binding, path, contentBase64) {
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
    }
    const recordingSink = createMemoryRecordingSink('memory://recording')
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink,
        sshSessionBridge: bridge,
      },
    )

    const state = await store.openAssetFiles(localAsset.id)

    expect(state.workbench.fileBrowser).toMatchObject({
      status: 'loaded',
      path: '/home/qauser',
      entries: [
        {
          name: '.ssh',
          path: '/home/qauser/.ssh',
          type: '目录',
          owner: 'qauser',
        },
      ],
    })
    expect(state.auditLogs[0]).toMatchObject({
      action: '列出文件目录',
      result: '成功',
    })
    expect(recordingSink.records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'file-list',
          path: '/home/qauser',
          entryCount: 1,
        }),
      ]),
    )
    expect(state.recordingEvents[0]).toMatchObject({
      kind: 'file-list',
      path: '/home/qauser',
    })
  })

  it('uploads a local file into the active SFTP directory and refreshes the remote listing', async () => {
    const writes: Array<{ path: string; contentBase64: string }> = []
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return {
          ok: true,
          path,
          entries: writes.map((write) => ({
            name: write.path.split('/').pop() ?? write.path,
            path: write.path,
            type: 'file',
            size: Buffer.from(write.contentBase64, 'base64').length,
            owner: 'qauser',
            modified: '2026-05-08 03:12',
          })),
        }
      },
      async readFile(_binding, path) {
        const write = writes.find((item) => item.path === path)
        return write
          ? { ok: true, path, fileName: path.split('/').pop() ?? path, size: Buffer.from(write.contentBase64, 'base64').length, contentBase64: write.contentBase64 }
          : { ok: false, path, error: 'not found' }
      },
      async writeFile(_binding, path, contentBase64) {
        writes.push({ path, contentBase64 })
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
    }
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink: createMemoryRecordingSink('memory://recording'),
        sshSessionBridge: bridge,
      },
    )

    await store.openAssetFiles(localAsset.id)
    const state = await store.uploadSessionFile('hello.txt', Buffer.from('hello from browser').toString('base64'))

    expect(writes).toEqual([
      {
        path: '/home/qauser/hello.txt',
        contentBase64: Buffer.from('hello from browser').toString('base64'),
      },
    ])
    expect(state.workbench.fileBrowser).toMatchObject({
      status: 'loaded',
      transferStatus: 'success',
      transferMessage: '上传成功：hello.txt',
      entries: [
        {
          name: 'hello.txt',
          type: '文件',
        },
      ],
    })
    expect(state.auditLogs[0]).toMatchObject({
      action: '上传文件',
      result: '成功',
    })
  })

  it('falls back to the resolved SSH home directory when uploading before the initial SFTP listing settles', async () => {
    const writes: Array<{ path: string; contentBase64: string }> = []
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        if (path === '/home/qauser') {
          return { ok: false, path, error: 'No such file or directory' }
        }
        const resolvedPath = path === '~' ? '/config' : path
        return {
          ok: true,
          path: resolvedPath,
          entries: writes.map((write) => ({
            name: write.path.split('/').pop() ?? write.path,
            path: write.path,
            type: 'file',
            size: Buffer.from(write.contentBase64, 'base64').length,
            owner: 'qauser',
            modified: '2026-05-08 03:14',
          })),
        }
      },
      async readFile(_binding, path) {
        return { ok: false, path, error: 'not implemented in this test' }
      },
      async writeFile(_binding, path, contentBase64) {
        if (path.startsWith('/home/qauser/')) {
          return { ok: false, path, error: 'PARENT_NOT_DIRECTORY' }
        }
        writes.push({ path, contentBase64 })
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
    }
    const baseState = createPamStore().getState()
    const store = createPamStore(
      {
        ...baseState,
        assets: [localAsset],
        workbench: {
          ...baseState.workbench,
          selectedAssetId: localAsset.id,
          connectorSession: {
            sessionId: 'S-race',
            assetId: localAsset.id,
            protocol: 'SSH',
            mode: 'file',
            status: '已连接',
            gateway: 'KoKo Web SFTP',
            startedAt: '刚刚',
            message: '文件管理已打开：qauser@127.0.0.1:2222',
          },
          fileBrowser: {
            ...baseState.workbench.fileBrowser,
            path: '/home/qauser',
            status: 'idle',
          },
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink: createMemoryRecordingSink('memory://recording'),
        sshSessionBridge: bridge,
      },
    )

    const contentBase64 = Buffer.from('race upload').toString('base64')
    const state = await store.uploadSessionFile('race.txt', contentBase64)

    expect(writes).toEqual([{ path: '/config/race.txt', contentBase64 }])
    expect(state.workbench.fileBrowser).toMatchObject({
      path: '/config',
      transferStatus: 'success',
      transferMessage: '上传成功：race.txt',
      entries: [{ name: 'race.txt', path: '/config/race.txt', type: '文件' }],
    })
  })

  it('downloads a selected remote file from the active SFTP session', async () => {
    const contentBase64 = Buffer.from('download evidence').toString('base64')
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return {
          ok: true,
          path,
          entries: [
            {
              name: 'evidence.txt',
              path: `${path}/evidence.txt`,
              type: 'file',
              size: 17,
              owner: 'qauser',
              modified: '2026-05-08 03:13',
            },
          ],
        }
      },
      async readFile(_binding, path) {
        return { ok: true, path, fileName: 'evidence.txt', size: 17, contentBase64 }
      },
      async writeFile(_binding, path, content) {
        return { ok: true, path, size: Buffer.from(content, 'base64').length }
      },
    }
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink: createMemoryRecordingSink('memory://recording'),
        sshSessionBridge: bridge,
      },
    )

    await store.openAssetFiles(localAsset.id)
    const state = await store.downloadSessionFile('/home/qauser/evidence.txt')

    expect(state.workbench.fileBrowser).toMatchObject({
      transferStatus: 'success',
      transferMessage: '下载就绪：evidence.txt',
      lastDownload: {
        path: '/home/qauser/evidence.txt',
        fileName: 'evidence.txt',
        contentBase64,
      },
    })
    expect(state.auditLogs[0]).toMatchObject({
      action: '下载文件',
      result: '成功',
    })
  })

  it('creates, renames, and deletes remote files and folders through the active SFTP session', async () => {
    const entries = new Map<string, { type: 'directory' | 'file'; contentBase64: string }>()
    const bridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
      },
      async listFiles(_binding, path) {
        return {
          ok: true,
          path,
          entries: [...entries.entries()].map(([entryPath, entry]) => ({
            name: entryPath.split('/').pop() ?? entryPath,
            path: entryPath,
            type: entry.type,
            size: entry.type === 'file' ? Buffer.from(entry.contentBase64, 'base64').length : 0,
            owner: 'qauser',
            modified: '2026-05-08 12:10',
          })),
        }
      },
      async readFile(_binding, path) {
        const entry = entries.get(path)
        return entry && entry.type === 'file'
          ? { ok: true, path, fileName: path.split('/').pop() ?? path, size: Buffer.from(entry.contentBase64, 'base64').length, contentBase64: entry.contentBase64 }
          : { ok: false, path, error: 'not found' }
      },
      async writeFile(_binding, path, contentBase64) {
        entries.set(path, { type: 'file', contentBase64 })
        return { ok: true, path, size: Buffer.from(contentBase64, 'base64').length }
      },
      async createDirectory(_binding, path) {
        entries.set(path, { type: 'directory', contentBase64: '' })
        return { ok: true, path }
      },
      async renamePath(_binding, fromPath, toPath) {
        const entry = entries.get(fromPath)
        if (!entry) return { ok: false, path: fromPath, error: 'not found' }
        entries.delete(fromPath)
        entries.set(toPath, entry)
        return { ok: true, fromPath, toPath }
      },
      async deletePaths(_binding, paths) {
        paths.forEach((path) => entries.delete(path))
        return { ok: true, paths }
      },
    }
    const store = createPamStore(
      {
        ...createPamStore().getState(),
        assets: [localAsset],
        workbench: {
          ...createPamStore().getState().workbench,
          selectedAssetId: localAsset.id,
        },
      },
      {
        localSshBinding: localBinding,
        recordingSink: createMemoryRecordingSink('memory://recording'),
        sshSessionBridge: bridge,
      },
    )

    await store.openAssetFiles(localAsset.id)
    await store.createSessionFile('notes.txt', Buffer.from('draft').toString('base64'))
    await store.createSessionDirectory('reports')
    await store.renameSessionPath('/home/qauser/notes.txt', 'notes-renamed.txt')
    const state = await store.deleteSessionPaths(['/home/qauser/notes-renamed.txt', '/home/qauser/reports'])

    expect(entries.size).toBe(0)
    expect(state.workbench.fileBrowser).toMatchObject({
      status: 'loaded',
      transferStatus: 'success',
      transferMessage: '已删除 2 项',
      entries: [],
    })
    expect(state.auditLogs[0]).toMatchObject({
      action: '删除文件',
      result: '成功',
    })
    expect(state.auditLogs.map((log) => log.action)).toEqual(
      expect.arrayContaining(['新建文件', '新建文件夹', '重命名文件', '删除文件']),
    )
  })
})
