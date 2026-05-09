import { describe, expect, it } from 'vitest'
import { dispatchApi } from './api'
import { createMemorySshProbe, type SshProbe } from './ssh'
import { createPamStore, type PamState } from './store'

const binding = {
  name: 'QA Linux SSH',
  address: '127.0.0.1',
  port: 2222,
  username: 'qauser',
  privateKeyPath: '/tmp/jumpserver-qa-ssh/id_ed25519',
  org: 'R&D Team',
}

describe('real SSH asset binding', () => {
  it('binds a Linux SSH asset only after a successful SSH probe', async () => {
    const store = createPamStore(createPamStore().getState(), {
      sshProbe: createMemorySshProbe({
        hostname: 'jumpserver-qa-ssh',
        kernel: 'Linux jumpserver-qa-ssh 6.12.76-linuxkit aarch64',
        sudo: true,
      }),
    })

    const state = await store.bindSshAsset(binding)
    const asset = state.assets.find((item) => item.name === 'QA Linux SSH')

    expect(asset).toMatchObject({
      address: '127.0.0.1:2222',
      platform: 'Linux',
      category: 'SSH',
      connectivity: 'Ok',
      accounts: 1,
      risk: '低',
    })
    expect(state.workbench.selectedAssetId).toBe(asset?.id)
    expect(state.workbench.syncStatus).toContain('jumpserver-qa-ssh')
    expect(state.auditLogs[0].result).toBe('SSH 探测成功')
    expect(JSON.stringify(state)).not.toContain('/tmp/jumpserver-qa-ssh/id_ed25519')
  })

  it('does not add an asset when SSH probing fails', async () => {
    const failingProbe: SshProbe = {
      probe: async () => ({ ok: false, error: 'Permission denied' }),
    }
    const store = createPamStore(createPamStore().getState(), { sshProbe: failingProbe })
    const beforeCount = store.getState().assets.length

    const state = await store.bindSshAsset(binding)

    expect(state.assets.length).toBe(beforeCount)
    expect(state.workbench.syncStatus).toContain('SSH 探测失败')
    expect(state.auditLogs[0].result).toBe('SSH 探测失败')
    expect(JSON.stringify(state)).not.toContain('Permission denied')
  })

  it('binds a real SSH asset through HTTP API', async () => {
    const store = createPamStore(createPamStore().getState(), {
      sshProbe: createMemorySshProbe({
        hostname: 'jumpserver-qa-ssh',
        kernel: 'Linux jumpserver-qa-ssh 6.12.76-linuxkit aarch64',
        sudo: true,
      }),
    })

    const response = await dispatchApi(store, 'POST', '/api/assets/ssh/bind', binding)
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.assets.some((asset) => asset.name === 'QA Linux SSH')).toBe(true)
    expect(body.auditLogs[0].action).toBe('绑定 SSH 资产')
  })
})
