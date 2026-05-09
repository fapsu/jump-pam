import type { PamState } from '../server/store'
import type { SectionId } from './data'
import type { TopbarTone } from './topbarActions'

export type UserSettingItem = {
  id: string
  title: string
  value: string
  detail: string
  section: SectionId
  tone: TopbarTone
}

export type UserSettingsModel = {
  profile: {
    user: string
    avatar: string
    organization: string
    role: string
  }
  items: UserSettingItem[]
}

export function buildUserSettings(state: PamState, organization: string): UserSettingsModel {
  const user = state.auth?.currentUser || 'Administrator'
  const mfaVerified = state.workbench?.mfaVerified === true
  const themeMode = state.appearance?.themeMode === 'dark' ? 'dark' : 'light'
  const sessionStatus = state.workbench?.connectorSession?.status ?? '未连接'
  const recordingRisk = state.recordingStorage?.risk ?? '缺少会话录像存储'

  return {
    profile: {
      user,
      avatar: user.slice(0, 1).toUpperCase() || 'A',
      organization,
      role: user === 'Administrator' ? '系统管理员' : '普通用户',
    },
    items: [
      {
        id: 'profile',
        title: '个人资料',
        value: `${organization} · ${user}`,
        detail: '查看当前身份、组织上下文和角色授权。',
        section: 'organizations',
        tone: 'blue',
      },
      {
        id: 'security',
        title: 'MFA 与登录安全',
        value: mfaVerified ? '已验证' : '待验证',
        detail: '管理 SSO、RADIUS、短信 MFA 与登录复核。',
        section: 'identity',
        tone: mfaVerified ? 'green' : 'amber',
      },
      {
        id: 'theme',
        title: '主题偏好',
        value: themeMode === 'dark' ? '深色主题' : '浅色主题',
        detail: '管理个人界面主题、品牌色和显示偏好。',
        section: 'appearance',
        tone: 'violet',
      },
      {
        id: 'sessions',
        title: '会话与审计',
        value: `${sessionStatus} · ${recordingRisk}`,
        detail: '查看资产会话、录像证据和操作审计。',
        section: 'audit',
        tone: recordingRisk === '会话证据完整' ? 'green' : 'amber',
      },
    ],
  }
}
