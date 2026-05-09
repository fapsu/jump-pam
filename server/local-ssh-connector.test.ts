import { describe, expect, it } from 'vitest'
import type { Asset } from '../src/data'
import { createMemoryRecordingSink } from './recording'
import { createMemorySshProbe, type SshAssetBinding, type SshSessionBridge } from './ssh'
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

describe('local SSH protocol connector', () => {
  it('connects an explicitly configured Linux SSH asset without requiring the production protocol pool', () => {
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
      },
    )

    const state = store.connectAsset(localAsset.id)

    expect(state.workbench.connectorSession).toMatchObject({
      assetId: localAsset.id,
      mode: 'terminal',
      status: '已连接',
      gateway: 'KoKo / Luna Web SSH',
      message: '本地 SSH 直连已建立：qauser@127.0.0.1:2222',
    })
    expect(state.recordingStorage.risk).toBe('会话证据完整')
    expect(recordingSink.records).toHaveLength(1)
    expect(state.auditLogs[0].result).toBe('成功')
  })

  it('opens file transfer for the configured Linux SSH asset through Web SFTP', async () => {
    const recordingSink = createMemoryRecordingSink('memory://recording')
    const sshSessionBridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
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
        sshSessionBridge,
      },
    )

    const state = await store.openAssetFiles(localAsset.id)

    expect(state.workbench.connectorSession).toMatchObject({
      assetId: localAsset.id,
      mode: 'file',
      status: '已连接',
      gateway: 'KoKo Web SFTP',
      message: '文件管理已打开：qauser@127.0.0.1:2222',
    })
    expect(state.recordingStorage.risk).toBe('会话证据完整')
    expect(state.auditLogs.some((log) => log.action === '打开文件管理' && log.result === '成功')).toBe(true)
    expect(state.auditLogs[0]).toMatchObject({
      action: '列出文件目录',
      result: '成功',
    })
  })

  it('uses a successfully bound SSH asset as the current local web terminal connector', async () => {
    const recordingSink = createMemoryRecordingSink('memory://recording')
    const sshSessionBridge: SshSessionBridge = {
      async exec(_binding, command) {
        return { ok: true, stdout: command, stderr: '', exitCode: 0 }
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
    const store = createPamStore(createPamStore().getState(), {
      localSshBinding: null,
      recordingSink,
      sshProbe: createMemorySshProbe({
        hostname: 'qa-linux',
        kernel: 'Linux qa-linux 6.8.0',
        sudo: true,
      }),
      sshSessionBridge,
    })

    const bound = await store.bindSshAsset(localBinding)
    const boundAsset = bound.assets.find((asset) => asset.id === localAsset.id)
    expect(boundAsset).toBeDefined()
    if (!boundAsset) throw new Error('bound SSH asset was not created')

    const terminalState = store.connectAsset(boundAsset.id)
    expect(terminalState.workbench.connectorSession).toMatchObject({
      assetId: boundAsset.id,
      mode: 'terminal',
      status: '已连接',
      gateway: 'KoKo / Luna Web SSH',
      message: '本地 SSH 直连已建立：qauser@127.0.0.1:2222',
    })

    const fileState = await store.openAssetFiles(boundAsset.id)
    expect(fileState.workbench.connectorSession).toMatchObject({
      assetId: boundAsset.id,
      mode: 'file',
      status: '已连接',
      gateway: 'KoKo Web SFTP',
      message: '文件管理已打开：qauser@127.0.0.1:2222',
    })
  })
})
