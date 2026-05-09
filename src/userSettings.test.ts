import { describe, expect, it } from 'vitest'
import type { PamState } from '../server/store'
import { buildUserSettings } from './userSettings'

const state = {
  auth: {
    currentUser: 'Administrator',
  },
  appearance: {
    themeMode: 'light',
  },
  workbench: {
    mfaVerified: true,
    connectorSession: {
      sessionId: 'S-000001-a-01',
      assetId: 'a-01',
      protocol: 'SSH',
      status: '已连接',
      gateway: 'KoKo / Luna Web SSH',
      startedAt: '刚刚',
      message: '本地 SSH 直连已建立：qauser@127.0.0.1:2222',
    },
  },
  recordingStorage: {
    status: '录像存储正常',
    risk: '会话证据完整',
    sink: '.gstack/recordings/session-manifest.jsonl',
  },
} as unknown as PamState

describe('user settings model', () => {
  it('builds a manageable profile menu for the current administrator', () => {
    const settings = buildUserSettings(state, '全局组织')

    expect(settings.profile).toMatchObject({
      user: 'Administrator',
      avatar: 'A',
      organization: '全局组织',
      role: '系统管理员',
    })
    expect(settings.items.map((item) => item.title)).toEqual([
      '个人资料',
      'MFA 与登录安全',
      '主题偏好',
      '会话与审计',
    ])
    expect(settings.items.find((item) => item.title === 'MFA 与登录安全')).toMatchObject({
      value: '已验证',
      section: 'identity',
      tone: 'green',
    })
    expect(settings.items.find((item) => item.title === '主题偏好')).toMatchObject({
      value: '浅色主题',
      section: 'appearance',
    })
  })
})
