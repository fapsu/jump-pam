import { describe, expect, it } from 'vitest'
import type { Asset } from './data'
import {
  buildWebTerminalProtocols,
  webTerminalSessionTitle,
} from './webTerminal'

const linuxAsset = {
  id: 'ssh-qa',
  name: 'QA Linux SSH',
  address: '127.0.0.1:2222',
  platform: 'Linux',
  category: 'SSH',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 1,
  risk: '低',
} satisfies Asset

describe('web terminal model', () => {
  it('exposes SSH, SFTP, RDP and VNC protocol tabs with real Linux SSH capabilities', () => {
    const protocols = buildWebTerminalProtocols(linuxAsset)

    expect(protocols.map((protocol) => protocol.id)).toEqual(['SSH', 'SFTP', 'RDP', 'VNC'])
    expect(protocols.find((protocol) => protocol.id === 'SSH')).toMatchObject({
      method: 'Web CLI',
      supported: true,
    })
    expect(protocols.find((protocol) => protocol.id === 'SFTP')).toMatchObject({
      method: 'Web SFTP',
      supported: true,
    })
    expect(protocols.find((protocol) => protocol.id === 'VNC')).toMatchObject({
      method: 'Web GUI',
      supported: false,
      disabledReason: 'Linux SSH 资产不支持 VNC/RDP Web GUI',
    })
    expect(protocols.find((protocol) => protocol.id === 'RDP')).toMatchObject({
      method: 'Web GUI',
      supported: false,
      disabledReason: 'Linux SSH 资产不支持 VNC/RDP Web GUI',
    })
  })

  it('formats connected terminal tabs with asset name and target endpoint', () => {
    expect(webTerminalSessionTitle(linuxAsset, 'qauser@127.0.0.1:2222')).toBe('QA Linux SSH · qauser@127.0.0.1:2222')
  })
})
