import {
  type CSSProperties,
  cloneElement,
  type FormEvent,
  useEffect,
  type ReactElement,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CircleSlash,
  Clock3,
  Database,
  Eye,
  FileArchive,
  FilePlus,
  FolderPlus,
  KeyRound,
  Laptop,
  LockKeyhole,
  Pencil,
  Play,
  RefreshCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Trash2,
  UploadCloud,
  UserCheck,
  XCircle,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import './App.css'
import {
  type AccessRule,
  type AccountTask,
  type Asset,
  type IdentityProvider,
  type Role,
  type SectionId,
  type Ticket,
  accessRules,
  accountRisk,
  accountTasks,
  assetTypeShare,
  assets,
  auditLogs,
  dashboardTrend,
  identityProviders,
  integrationTiles,
  navItems,
  organizations,
  roles,
  syncProviders,
  tickets,
} from './data'
import { pamApi } from './api'
import { buildAccountBackupSummary } from './accountBackup'
import {
  buildGlobalSearchResults,
  buildTopbarNotifications,
  type GlobalSearchResult,
  type TopbarNotification,
} from './topbarActions'
import { buildUserSettings, type UserSettingItem } from './userSettings'
import {
  buildAppearanceChecklist,
  buildIntegrationGroups,
  buildThemePresets,
  filterAdapters,
  type AdapterFilter,
  type ThemePreset,
} from './enterpriseModules'
import {
  buildWebTerminalProtocols,
  webTerminalSessionTitle,
  type WebTerminalProtocolId,
} from './webTerminal'
import {
  buildProtocolEntrances,
  buildRemoteAssetGroups,
  remoteActivityLabel,
  remoteProtocolActions,
  remoteProtocolLabel,
  remoteTabTitle,
  type RemoteProtocol,
} from './remoteWorkspace'
import type { AppearanceState, PamState, WorkbenchState } from '../server/store'
import { createDefaultRemoteWorkspaceState } from '../server/remote-workspace'
import type { ReadinessReport } from '../server/readiness'

type Tone = 'green' | 'blue' | 'amber' | 'red' | 'slate' | 'violet'
type ActiveConnectorSession = NonNullable<WorkbenchState['connectorSession']>
type AuditStreamId = 'login' | 'operation' | 'password-change' | 'session' | 'command' | 'file-transfer'

type SshBindingForm = {
  name: string
  address: string
  port: string
  username: string
  privateKeyPath: string
  org: string
}

type WorkbenchSessionOptions = {
  recording: boolean
  commandReview: boolean
  watermark: boolean
}

type WorkbenchWorkspaceMode = 'remote' | 'legacy'

const permissionColumns = ['控制台', '工作台', '资产管理', '账号管理', '访问控制', '工单审批', '审计台', '系统设置']

const defaultSshBinding: SshBindingForm = {
  name: 'QA Linux SSH',
  address: '127.0.0.1',
  port: '2222',
  username: 'qauser',
  privateKeyPath: '/tmp/jumpserver-qa-ssh/id_ed25519',
  org: 'R&D Team',
}

const initialReadinessReport: ReadinessReport = {
  ready: false,
  mode: 'production',
  checkedAt: '未检查',
  blockers: [],
  warnings: [],
}

const providerStatusText: Record<IdentityProvider['status'], string> = {
  enabled: '已启用',
  ready: '待配置',
  disabled: '已停用',
}

const statusTone = {
  Ok: 'green',
  Warning: 'amber',
  Offline: 'red',
  成功: 'green',
  运行中: 'blue',
  待执行: 'amber',
  失败: 'red',
  待审批: 'amber',
  已批准: 'green',
  已拒绝: 'red',
  已关闭: 'slate',
} as const

const initialAuditCenter: PamState['auditCenter'] = {
  selectedReplaySessionId: '',
  monitoredSessionId: '',
  generatedAt: '',
  summary: [
    { id: 'login', label: '登录日志', total: 0, status: '关注', description: 'SSO、MFA、登录复核事件', lastEvent: '初始化' },
    { id: 'operation', label: '操作日志', total: 0, status: '关注', description: '配置、工单、适配器与管理动作', lastEvent: '初始化' },
    { id: 'password-change', label: '改密日志', total: 0, status: '关注', description: '账号改密与密文访问审计', lastEvent: '初始化' },
    { id: 'session', label: '会话审计', total: 0, status: '关注', description: '资产连接和会话开始记录', lastEvent: '初始化' },
    { id: 'command', label: '命令审计', total: 0, status: '关注', description: '命令、退出码和输出摘要', lastEvent: '初始化' },
    { id: 'file-transfer', label: '文件传输审计', total: 0, status: '关注', description: '上传、下载和文件大小', lastEvent: '初始化' },
    { id: 'recording', label: '录像回放', total: 0, status: '关注', description: '会话录像证据时间线', lastEvent: '初始化' },
    { id: 'online', label: '在线监控', total: 0, status: '关注', description: '当前在线会话和监控动作', lastEvent: '初始化' },
  ],
  loginLogs: [],
  operationLogs: [],
  passwordChangeLogs: [],
  sessionAudits: [],
  commandAudits: [],
  fileTransferAudits: [],
  recordingReplay: [],
  onlineSessions: [],
}

const initialPamState: PamState = {
  organizations,
  assets,
  identityProviders,
  accessRules,
  accountTasks,
  tickets,
  roles,
  dashboardTrend,
  accountRisk,
  assetTypeShare,
  auditLogs,
  auditStorage: {
    status: '内存模式',
    risk: '缺少持久审计存储',
    sink: 'memory',
    lastHash: 'GENESIS',
    lastError: '',
    persistedEvents: 0,
    sequence: 0,
  },
  recordingStorage: {
    status: '未配置',
    risk: '缺少会话录像存储',
    sink: 'memory',
    lastSessionId: '',
    lastHash: 'GENESIS',
    lastError: '',
    recordedSessions: 0,
    sequence: 0,
  },
  recordingEvents: [],
  stateStorage: {
    status: '内存模式',
    risk: '缺少状态持久化',
    sink: 'memory',
    lastVersion: 'pam-state-v1',
    lastHash: 'GENESIS',
    lastError: '',
    persistedSnapshots: 0,
    sequence: 0,
  },
  auditCenter: initialAuditCenter,
  syncProviders: syncProviders.map((provider) => ({
    name: provider.name,
    type: provider.type,
    assets: provider.assets,
    status: provider.status,
  })),
  integrationTiles: integrationTiles.map((tile) => ({
    name: tile.name,
    description: tile.description,
    status: tile.name === 'REST API' || tile.name === 'HashiCorp Vault' ? '已接入后端适配器' : '待接入适配器',
  })),
  adapters: [
    {
      id: 'vault',
      name: 'HashiCorp Vault',
      kind: 'vault',
      status: '待配置',
      endpoint: '未配置',
      capabilities: ['账号密文存储', '备份密钥托管', '密钥元数据同步'],
      lastChecked: '未探测',
      configured: false,
      missing: ['PAM_VAULT_ADDR', 'PAM_VAULT_TOKEN'],
      risk: '缺少生产配置',
      lastError: '缺少环境变量：PAM_VAULT_ADDR, PAM_VAULT_TOKEN',
      latencyMs: null,
      probeUrl: '',
    },
    {
      id: 'sms',
      name: '短信认证网关',
      kind: 'sms',
      status: '待配置',
      endpoint: '未配置',
      capabilities: ['登录二次认证', '关键操作验证码', '工单通知'],
      lastChecked: '未探测',
      configured: false,
      missing: ['PAM_SMS_GATEWAY_URL', 'PAM_SMS_API_KEY'],
      risk: '缺少生产配置',
      lastError: '缺少环境变量：PAM_SMS_GATEWAY_URL, PAM_SMS_API_KEY',
      latencyMs: null,
      probeUrl: '',
    },
    {
      id: 'sso',
      name: '企业 SSO Broker',
      kind: 'identity',
      status: '待配置',
      endpoint: '未配置',
      capabilities: ['OIDC', 'OAuth2', 'SAML2', '企业 IM 扫码'],
      lastChecked: '未探测',
      configured: false,
      missing: ['PAM_SSO_ISSUER_URL', 'PAM_SSO_CLIENT_ID', 'PAM_SSO_CLIENT_SECRET'],
      risk: '缺少生产配置',
      lastError: '缺少环境变量：PAM_SSO_ISSUER_URL, PAM_SSO_CLIENT_ID, PAM_SSO_CLIENT_SECRET',
      latencyMs: null,
      probeUrl: '',
    },
    {
      id: 'radius',
      name: 'RADIUS MFA',
      kind: 'identity',
      status: '待配置',
      endpoint: '未配置',
      capabilities: ['登录 Challenge', '命令复核前 MFA', '备份密钥查看 MFA'],
      lastChecked: '未探测',
      configured: false,
      missing: ['PAM_RADIUS_HOST', 'PAM_RADIUS_PORT', 'PAM_RADIUS_SHARED_SECRET'],
      risk: '缺少生产配置',
      lastError: '缺少环境变量：PAM_RADIUS_HOST, PAM_RADIUS_PORT, PAM_RADIUS_SHARED_SECRET',
      latencyMs: null,
      probeUrl: '',
    },
    {
      id: 'protocol',
      name: '协议连接器池',
      kind: 'protocol',
      status: '待配置',
      endpoint: '未配置',
      capabilities: ['SSH', 'RDP', 'VNC', 'Database', 'Kubernetes', 'RemoteApp'],
      lastChecked: '未探测',
      configured: false,
      missing: ['PAM_PROTOCOL_CONNECTOR_URL', 'PAM_PROTOCOL_CONNECTOR_TOKEN'],
      risk: '缺少生产配置',
      lastError: '缺少环境变量：PAM_PROTOCOL_CONNECTOR_URL, PAM_PROTOCOL_CONNECTOR_TOKEN',
      latencyMs: null,
      probeUrl: '',
    },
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
  ],
  auth: {
    currentUser: 'Administrator',
    lastSsoAttempt: {
      status: 'idle',
      reason: 'WAITING',
      provider: 'none',
      user: '',
      checkedAt: '未登录',
    },
  },
  appearance: {
    brandName: 'JumpServer PAM',
    accentColor: '#0a9b83',
    themeMode: 'light',
  },
  remoteWorkspace: createDefaultRemoteWorkspaceState(),
  workbench: {
    selectedAssetId: assets[0]?.id ?? '',
    commandState: '待复核',
    mfaVerified: false,
    lastMfaAttempt: {
      status: 'idle',
      reason: 'WAITING',
      method: 'none',
      checkedAt: '未验证',
    },
    syncStatus: '等待下一次同步',
    lastSecretRequest: {
      status: 'idle',
      reason: 'WAITING',
      maskedSecret: '',
      requestedAt: '未请求',
    },
    policyDecision: null,
    connectorSession: null,
    terminalTranscript: [],
    fileBrowser: {
      path: '/',
      entries: [],
      status: 'idle',
      error: '',
      transferStatus: 'idle',
      transferMessage: '',
      lastDownload: null,
    },
  },
}

function App() {
  const [activeSection, setActiveSection] = useState<SectionId>('dashboard')
  const [activeOrgId, setActiveOrgId] = useState('global')
  const [pamState, setPamState] = useState<PamState>(initialPamState)
  const [readinessReport, setReadinessReport] = useState<ReadinessReport>(initialReadinessReport)
  const [apiError, setApiError] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [ssoCode, setSsoCode] = useState('')
  const [sshBinding, setSshBinding] = useState<SshBindingForm>(defaultSshBinding)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [userSettingsOpen, setUserSettingsOpen] = useState(false)
  const [integrationFilter, setIntegrationFilter] = useState<AdapterFilter>('all')
  const [integrationQuery, setIntegrationQuery] = useState('')
  const [selectedAdapterId, setSelectedAdapterId] = useState('sso')

  useEffect(() => {
    void applyRemote(() => pamApi.getState())
  }, [])

  async function applyRemote(action: () => Promise<PamState>) {
    try {
      setApiError('')
      setPamState(await action())
      setReadinessReport(await pamApi.getReadiness())
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'API 请求失败')
    }
  }

  async function submitMfaCode() {
    await applyRemote(() => pamApi.verifyMfa(mfaCode))
    setMfaCode('')
  }

  async function submitSsoCallback() {
    const redirectUri = `${window.location.origin}/api/sso/oidc/callback`
    await applyRemote(() => pamApi.completeSsoCallback(ssoCode, 'console-login', redirectUri))
    setSsoCode('')
  }

  async function submitSshBinding() {
    await applyRemote(() =>
      pamApi.bindSshAsset({
        ...sshBinding,
        port: Number(sshBinding.port || 22),
      }),
    )
  }

  const activeOrg = pamState.organizations.find((org) => org.id === activeOrgId) ?? pamState.organizations[0]
  const selectedAsset =
    pamState.assets.find((asset) => asset.id === pamState.workbench.selectedAssetId) ?? pamState.assets[0]

  const shellStyle = {
    '--accent': pamState.appearance.accentColor,
  } as CSSProperties

  const moduleTitle = navItems.find((item) => item.id === activeSection)?.label ?? '仪表盘'
  const searchResults = useMemo(
    () => buildGlobalSearchResults(pamState, navItems, searchQuery),
    [pamState, searchQuery],
  )
  const notifications = useMemo(
    () => buildTopbarNotifications(pamState, readinessReport),
    [pamState, readinessReport],
  )
  const userSettings = useMemo(
    () => buildUserSettings(pamState, activeOrg.name),
    [pamState, activeOrg.name],
  )
  const notificationCount = notifications.length > 99 ? '99+' : String(notifications.length)

  function openSearch() {
    setSearchOpen((open) => !open)
    setNotificationsOpen(false)
    setUserSettingsOpen(false)
  }

  function openNotifications() {
    setNotificationsOpen((open) => !open)
    setSearchOpen(false)
    setUserSettingsOpen(false)
  }

  function openUserSettings() {
    setUserSettingsOpen((open) => !open)
    setSearchOpen(false)
    setNotificationsOpen(false)
  }

  function selectSearchResult(result: GlobalSearchResult) {
    setActiveSection(result.section)
    setSearchOpen(false)
    setSearchQuery('')
    if (result.assetId) {
      void applyRemote(() => pamApi.updateSelectedAsset(result.assetId!))
    }
  }

  function selectNotification(notification: TopbarNotification) {
    setActiveSection(notification.section)
    setNotificationsOpen(false)
    if (notification.assetId) {
      void applyRemote(() => pamApi.updateSelectedAsset(notification.assetId!))
    }
  }

  function selectUserSetting(item: UserSettingItem) {
    setActiveSection(item.section)
    setUserSettingsOpen(false)
  }

  function toggleThemeMode() {
    const nextMode = pamState.appearance.themeMode === 'light' ? 'dark' : 'light'
    void applyRemote(() => pamApi.updateAppearance({ ...pamState.appearance, themeMode: nextMode }))
  }

  return (
    <div className={`app-shell ${pamState.appearance.themeMode}`} style={shellStyle}>
      <aside className="sidebar">
        <button className="brand" type="button" onClick={() => setActiveSection('dashboard')}>
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck size={22} />
          </span>
          <span>{pamState.appearance.brandName}</span>
        </button>

        <div className="org-switcher" aria-label="当前组织">
          <BuildingIcon />
          <select value={activeOrgId} onChange={(event) => setActiveOrgId(event.target.value)}>
            {pamState.organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>

        <nav className="nav">
          {groupedNavItems.map(([group, items]) => (
            <div className="nav-group" key={group}>
              <p>{group}</p>
              {items.map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    className={item.id === activeSection ? 'nav-item active' : 'nav-item'}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="breadcrumb">控制台 / {moduleTitle}</p>
            <h1>{moduleTitle}</h1>
          </div>
          <div className="topbar-actions">
            {apiError && <Badge tone="red">API 异常</Badge>}
            <button
              aria-expanded={searchOpen}
              className="icon-button"
              type="button"
              aria-label="全局搜索"
              onClick={openSearch}
            >
              <Search size={17} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="刷新"
              onClick={() => void applyRemote(() => pamApi.getState())}
            >
              <RefreshCcw size={17} />
            </button>
            <button
              aria-expanded={notificationsOpen}
              aria-label="查看通知"
              className="notification-button"
              type="button"
              onClick={openNotifications}
            >
              <Badge tone={notifications.length > 0 ? 'green' : 'slate'}>{notificationCount} 通知</Badge>
            </button>
            <button
              aria-expanded={userSettingsOpen}
              aria-label="用户设置"
              className="user-chip"
              type="button"
              onClick={openUserSettings}
            >
              <span>{userSettings.profile.user}</span>
              <span className="avatar">{userSettings.profile.avatar}</span>
            </button>
            {searchOpen && (
              <GlobalSearchPanel
                query={searchQuery}
                results={searchResults}
                onClose={() => setSearchOpen(false)}
                onQueryChange={setSearchQuery}
                onSelect={selectSearchResult}
              />
            )}
            {notificationsOpen && (
              <NotificationPanel
                notifications={notifications}
                onClose={() => setNotificationsOpen(false)}
                onSelect={selectNotification}
              />
            )}
            {userSettingsOpen && (
              <UserSettingsPanel
                settings={userSettings}
                themeMode={pamState.appearance.themeMode}
                onClose={() => setUserSettingsOpen(false)}
                onSelect={selectUserSetting}
                onToggleTheme={toggleThemeMode}
              />
            )}
          </div>
        </header>

        {activeSection === 'dashboard' && (
          <Dashboard
            activeOrg={activeOrg.name}
            pendingTickets={pamState.tickets.filter((ticket) => ticket.state === '待审批').length}
            runningTasks={pamState.accountTasks.filter((task) => task.status === '运行中').length}
            organizations={pamState.organizations}
            dashboardTrend={pamState.dashboardTrend}
            accountRisk={pamState.accountRisk}
            assetTypeShare={pamState.assetTypeShare}
            onOpen={setActiveSection}
          />
        )}

        {activeSection === 'identity' && (
          <IdentitySecurity
            providers={pamState.identityProviders}
            auth={pamState.auth ?? initialPamState.auth}
            ssoCode={ssoCode}
            onToggle={(id) => void applyRemote(() => pamApi.toggleIdentityProvider(id))}
            onSsoCodeChange={setSsoCode}
            onCompleteSsoCallback={() => void submitSsoCallback()}
          />
        )}

        {activeSection === 'organizations' && (
          <OrganizationManagement organizations={pamState.organizations} activeOrgId={activeOrgId} />
        )}

        {activeSection === 'rbac' && (
          <Rbac roles={pamState.roles} onTogglePermission={(roleId, permission) => void applyRemote(() => pamApi.toggleRolePermission(roleId, permission))} />
        )}

        {activeSection === 'assets' && (
          <AssetsAndSync
            assets={pamState.assets}
            syncProviders={pamState.syncProviders}
            syncStatus={pamState.workbench.syncStatus}
            sshBinding={sshBinding}
            onRunSync={() => void applyRemote(() => pamApi.runAssetSync())}
            onSshBindingChange={(field, value) => setSshBinding((current) => ({ ...current, [field]: value }))}
            onBindSshAsset={() => void submitSshBinding()}
          />
        )}

        {activeSection === 'accounts' && (
          <AccountAutomation
            tasks={pamState.accountTasks}
            mfaVerified={pamState.workbench.mfaVerified}
            lastMfaAttempt={pamState.workbench.lastMfaAttempt ?? initialPamState.workbench.lastMfaAttempt}
            lastSecretRequest={pamState.workbench.lastSecretRequest ?? initialPamState.workbench.lastSecretRequest}
            mfaCode={mfaCode}
            onRunTask={(taskId) => void applyRemote(() => pamApi.runAccountTask(taskId))}
            onMfaCodeChange={setMfaCode}
            onVerifyMfa={() => void submitMfaCode()}
            onRequestSecret={() => void applyRemote(() => pamApi.requestBackupSecretAccess())}
          />
        )}

        {activeSection === 'access' && (
          <AccessControl rules={pamState.accessRules} onToggleRule={(id) => void applyRemote(() => pamApi.toggleAccessRule(id))} />
        )}

        {activeSection === 'tickets' && (
          <Tickets tickets={pamState.tickets} onTransition={(id, state) => void applyRemote(() => pamApi.transitionTicket(id, state))} />
        )}

        {activeSection === 'workbench' && (
          <Workbench
            selectedAsset={selectedAsset}
            selectedAssetId={pamState.workbench.selectedAssetId}
            commandState={pamState.workbench.commandState}
            policyDecision={pamState.workbench.policyDecision ?? null}
            connectorSession={pamState.workbench.connectorSession ?? null}
            terminalTranscript={pamState.workbench.terminalTranscript ?? []}
            fileBrowser={pamState.workbench.fileBrowser ?? initialPamState.workbench.fileBrowser}
            recordingStorage={pamState.recordingStorage ?? initialPamState.recordingStorage}
            remoteWorkspace={pamState.remoteWorkspace ?? initialPamState.remoteWorkspace}
            assets={pamState.assets}
            onSelectAsset={(assetId) => void applyRemote(() => pamApi.updateSelectedAsset(assetId))}
            onConnectAsset={(assetId) => applyRemote(() => pamApi.connectAsset(assetId))}
            onOpenAssetFiles={(assetId) => applyRemote(() => pamApi.openAssetFiles(assetId))}
            onOpenRemoteSession={(assetId, protocol) => applyRemote(() => pamApi.openRemoteWorkspaceSession(assetId, protocol))}
            onCloseRemoteSession={(sessionId) => applyRemote(() => pamApi.closeRemoteWorkspaceSession(sessionId))}
            onActivateRemoteTab={(sessionId) => applyRemote(() => pamApi.activateRemoteWorkspaceTab(sessionId))}
            onRunRemoteActivity={(sessionId, action) => applyRemote(() => pamApi.runRemoteWorkspaceActivity(sessionId, action))}
            onExecuteSessionCommand={(command) => void applyRemote(() => pamApi.executeSessionCommand(command))}
            onOpenFilePath={(path) => void applyRemote(() => pamApi.listSessionFiles(path))}
            onUploadFile={(fileName, contentBase64) => void applyRemote(() => pamApi.uploadSessionFile(fileName, contentBase64))}
            onDownloadFile={(path) => void applyRemote(() => pamApi.downloadSessionFile(path))}
            onCreateFile={(fileName, contentBase64) => void applyRemote(() => pamApi.createSessionFile(fileName, contentBase64))}
            onCreateFolder={(folderName) => void applyRemote(() => pamApi.createSessionDirectory(folderName))}
            onRenamePath={(path, newName) => void applyRemote(() => pamApi.renameSessionPath(path, newName))}
            onDeletePaths={(paths) => void applyRemote(() => pamApi.deleteSessionPaths(paths))}
            onBindSshAsset={(binding) => void applyRemote(() => pamApi.bindSshAsset({
              name: binding.name,
              address: binding.address,
              port: Number(binding.port),
              username: binding.username,
              privateKeyPath: binding.privateKeyPath,
              org: binding.org,
            }))}
            onRefreshWorkbench={() => void applyRemote(() => pamApi.getState())}
            onEvaluateCommand={(command) => void applyRemote(() => pamApi.evaluateCommand(command))}
            onCommandChange={(state) => void applyRemote(() => pamApi.updateCommandState(state))}
          />
        )}

        {activeSection === 'audit' && (
          <AuditCenter
            auditCenter={pamState.auditCenter ?? initialAuditCenter}
            dashboardTrend={pamState.dashboardTrend}
            auditStorage={pamState.auditStorage ?? initialPamState.auditStorage}
            recordingStorage={pamState.recordingStorage ?? initialPamState.recordingStorage}
            stateStorage={pamState.stateStorage ?? initialPamState.stateStorage}
            onDisconnectSession={(sessionId) => void applyRemote(() => pamApi.disconnectAuditSession(sessionId))}
            onMonitorSession={(sessionId) => void applyRemote(() => pamApi.monitorAuditSession(sessionId))}
            onReplaySession={(sessionId) => void applyRemote(() => pamApi.replayAuditRecording(sessionId))}
          />
        )}

        {activeSection === 'integrations' && (
          <Integrations
            providers={pamState.identityProviders}
            integrationTiles={pamState.integrationTiles}
            adapters={pamState.adapters ?? initialPamState.adapters}
            auditStorage={pamState.auditStorage ?? initialPamState.auditStorage}
            recordingStorage={pamState.recordingStorage ?? initialPamState.recordingStorage}
            stateStorage={pamState.stateStorage ?? initialPamState.stateStorage}
            readinessReport={readinessReport}
            filter={integrationFilter}
            query={integrationQuery}
            selectedAdapterId={selectedAdapterId}
            onFilterChange={setIntegrationFilter}
            onQueryChange={setIntegrationQuery}
            onSelectAdapter={setSelectedAdapterId}
            onTestAdapter={(id) => void applyRemote(() => pamApi.testAdapter(id))}
          />
        )}

        {activeSection === 'appearance' && (
          <Appearance
            appearance={pamState.appearance}
            onAppearanceChange={(appearance) => void applyRemote(() => pamApi.updateAppearance(appearance))}
          />
        )}
      </main>
    </div>
  )
}

function GlobalSearchPanel({
  query,
  results,
  onClose,
  onQueryChange,
  onSelect,
}: {
  query: string
  results: GlobalSearchResult[]
  onClose: () => void
  onQueryChange: (query: string) => void
  onSelect: (result: GlobalSearchResult) => void
}) {
  return (
    <div aria-label="全局搜索面板" className="topbar-popover search-popover" role="dialog">
      <div className="popover-head">
        <strong>全局搜索</strong>
        <button className="text-button" type="button" onClick={onClose}>
          <XCircle size={16} /> 关闭
        </button>
      </div>
      <div className="search-input-wrap">
        <Search size={16} />
        <input
          autoFocus
          aria-label="搜索关键词"
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索模块、资产、工单、账号任务"
          value={query}
        />
      </div>
      <div className="popover-list">
        {results.length > 0 ? (
          results.map((result) => (
            <button className="popover-item" key={result.id} type="button" onClick={() => onSelect(result)}>
              <span>
                <strong>{result.title}</strong>
                <small>{result.detail}</small>
              </span>
              <Badge tone="slate">{result.kind}</Badge>
            </button>
          ))
        ) : (
          <p className="empty-state">没有匹配结果</p>
        )}
      </div>
    </div>
  )
}

function NotificationPanel({
  notifications,
  onClose,
  onSelect,
}: {
  notifications: TopbarNotification[]
  onClose: () => void
  onSelect: (notification: TopbarNotification) => void
}) {
  return (
    <div aria-label="通知面板" className="topbar-popover notification-popover" role="dialog">
      <div className="popover-head">
        <strong>通知</strong>
        <button className="text-button" type="button" onClick={onClose}>
          <XCircle size={16} /> 关闭
        </button>
      </div>
      <div className="popover-list">
        {notifications.length > 0 ? (
          notifications.map((notification) => (
            <button
              className="popover-item"
              key={notification.id}
              type="button"
              onClick={() => onSelect(notification)}
            >
              <span>
                <strong>{notification.title}</strong>
                <small>{notification.detail}</small>
              </span>
              <Badge tone={notification.tone}>{notification.section}</Badge>
            </button>
          ))
        ) : (
          <p className="empty-state">暂无通知</p>
        )}
      </div>
    </div>
  )
}

function UserSettingsPanel({
  settings,
  themeMode,
  onClose,
  onSelect,
  onToggleTheme,
}: {
  settings: ReturnType<typeof buildUserSettings>
  themeMode: AppearanceState['themeMode']
  onClose: () => void
  onSelect: (item: UserSettingItem) => void
  onToggleTheme: () => void
}) {
  return (
    <div aria-label="用户设置面板" className="topbar-popover user-settings-popover" role="dialog">
      <div className="popover-head">
        <strong>用户设置</strong>
        <button className="text-button" type="button" onClick={onClose}>
          <XCircle size={16} /> 关闭
        </button>
      </div>
      <div className="user-profile-card">
        <span className="avatar large">{settings.profile.avatar}</span>
        <div>
          <strong>{settings.profile.user}</strong>
          <small>
            {settings.profile.role} · {settings.profile.organization}
          </small>
        </div>
      </div>
      <div className="popover-list">
        {settings.items.map((item) => (
          <button className="popover-item" key={item.id} type="button" onClick={() => onSelect(item)}>
            <span>
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </span>
            <Badge tone={item.tone}>{item.value}</Badge>
          </button>
        ))}
      </div>
      <div className="user-settings-actions">
        <button className="secondary-button" type="button" onClick={onToggleTheme}>
          <SlidersHorizontal size={16} /> {themeMode === 'light' ? '切换深色主题' : '切换浅色主题'}
        </button>
        <button className="secondary-button" type="button" onClick={() => onSelect(settings.items[1])}>
          <LockKeyhole size={16} /> 登录安全
        </button>
      </div>
    </div>
  )
}

function Dashboard({
  activeOrg,
  pendingTickets,
  runningTasks,
  organizations,
  dashboardTrend,
  accountRisk,
  assetTypeShare,
  onOpen,
}: {
  activeOrg: string
  pendingTickets: number
  runningTasks: number
  organizations: PamState['organizations']
  dashboardTrend: PamState['dashboardTrend']
  accountRisk: PamState['accountRisk']
  assetTypeShare: PamState['assetTypeShare']
  onOpen: (section: SectionId) => void
}) {
  const totalAssets = organizations.reduce((sum, org) => sum + org.assets, 0)
  const totalUsers = organizations.reduce((sum, org) => sum + org.users, 0)

  return (
    <div className="content-grid">
      <section className="notice-panel">
        <div>
          <p>公告：PAM 重新开发计划</p>
          <h2>企业级堡垒机控制面</h2>
          <span>
            当前组织为 {activeOrg}。本版本覆盖身份源、MFA、资产同步、账号自动化、工单审批、审计与 Web
            资产访问的主流程。
          </span>
        </div>
        <button className="primary-button" type="button" onClick={() => onOpen('workbench')}>
          打开工作台 <ArrowRight size={16} />
        </button>
      </section>

      <div className="stat-row">
        <StatCard icon={<Activity />} label="在线会话数" value="192" delta="实时监控" tone="green" />
        <StatCard icon={<UsersRoundIcon />} label="用户总数" value={formatNumber(totalUsers)} delta="本周新增 4" tone="blue" />
        <StatCard icon={<Database />} label="资产总数" value={formatNumber(totalAssets)} delta="本周新增 12" tone="violet" />
        <StatCard icon={<BriefcaseIcon />} label="待审批工单" value={pendingTickets} delta="命令/登录复核" tone="amber" />
        <StatCard icon={<KeyRound />} label="运行中任务" value={runningTasks} delta="改密/收集/备份" tone="red" />
      </div>

      <section className="panel wide">
        <PanelTitle
          title="用户 / 资产活跃趋势"
          description="参考 JumpServer 控制台的数据视图，展示会话、命令与资产活跃情况。"
        />
        <ChartFrame height={260} width={760}>
          <AreaChart data={dashboardTrend}>
            <defs>
              <linearGradient id="activeAssets" x1="0" x2="0" y1="0" y2="1">
                <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.32} />
                <stop offset="95%" stopColor="var(--accent)" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="sessions" x1="0" x2="0" y1="0" y2="1">
                <stop offset="5%" stopColor="#f2b64d" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#f2b64d" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
            <XAxis dataKey="day" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} width={36} />
            <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid var(--border)' }} />
            <Area
              type="monotone"
              dataKey="activeAssets"
              name="活跃资产"
              stroke="var(--accent)"
              fill="url(#activeAssets)"
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="sessions"
              name="会话"
              stroke="#f2b64d"
              fill="url(#sessions)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ChartFrame>
      </section>

      <section className="panel">
        <PanelTitle title="账号风险" description="弱口令、重复密码、长期未登录和新账号发现。" />
        <ChartFrame height={260} width={420}>
          <BarChart data={accountRisk} layout="vertical" margin={{ left: 8, right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
            <XAxis type="number" tickLine={false} axisLine={false} />
            <YAxis dataKey="name" type="category" width={82} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid var(--border)' }} />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} fill="var(--accent)" isAnimationActive={false} />
          </BarChart>
        </ChartFrame>
      </section>

      <section className="panel">
        <PanelTitle title="核心能力地图" description="认证、账号、授权、审计四个基础能力贯穿全部资产类型。" />
        <div className="capability-map">
          {['SSH', 'Windows', 'Kubernetes', 'Database', 'RemoteApp'].map((asset) => (
            <div className="asset-pill" key={asset}>
              <Laptop size={18} />
              {asset}
            </div>
          ))}
          <div className="core-box">
            {['Authentication', 'Account', 'Authorization', 'Audit'].map((capability) => (
              <span key={capability}>{capability}</span>
            ))}
          </div>
          <div className="persona-row">
            {['Admin', 'DBA', 'Developer', 'QA', 'Other'].map((persona) => (
              <span key={persona}>{persona}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="panel wide">
        <PanelTitle title="资产类型占比" description="主机、数据库、Kubernetes、RemoteApp 与 Web 资产分布。" />
        <div className="stacked-bar" aria-label="资产类型占比">
          {assetTypeShare.map((item) => (
            <span key={item.name} style={{ width: `${item.value}%`, background: item.color }} title={`${item.name}: ${item.value}%`} />
          ))}
        </div>
        <div className="legend">
          {assetTypeShare.map((item) => (
            <span key={item.name}>
              <i style={{ background: item.color }} /> {item.name}
            </span>
          ))}
        </div>
      </section>
    </div>
  )
}

function IdentitySecurity({
  providers,
  auth,
  ssoCode,
  onToggle,
  onSsoCodeChange,
  onCompleteSsoCallback,
}: {
  providers: IdentityProvider[]
  auth: PamState['auth']
  ssoCode: string
  onToggle: (id: string) => void
  onSsoCodeChange: (code: string) => void
  onCompleteSsoCallback: () => void
}) {
  const enabledCount = providers.filter((item) => item.status === 'enabled').length
  const ssoTone = ssoAttemptTone(auth.lastSsoAttempt.status)
  const ssoText = ssoAttemptText(auth.lastSsoAttempt)

  return (
    <div className="content-grid">
      <SectionIntro
        title="企业身份源与二次认证"
        description="覆盖 LDAP HA、OIDC、OAuth2、SAML2、SSO、RADIUS、短信以及企业 IM 扫码登录。RADIUS 与短信认证可用于登录和关键操作二次校验。"
        actions={<Badge tone="green">{enabledCount} 项已启用</Badge>}
      />

      <section className="panel wide">
        <PanelTitle title="认证方式" description="每个卡片都可切换启用状态，用于系统设置页的身份源配置。" />
        <div className="feature-grid">
          {providers.map((provider) => (
            <FeatureCard
              key={provider.id}
              title={provider.name}
              description={provider.description}
              meta={provider.fields.join(' / ')}
              badge={providerStatusText[provider.status]}
              tone={provider.status === 'enabled' ? 'green' : 'slate'}
              enabled={provider.status === 'enabled'}
              onToggle={() => onToggle(provider.id)}
            />
          ))}
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="登录安全策略" description="登录审批、MFA 顺序、失败锁定和人脸识别预留入口。" />
        <div className="setting-list">
          <SettingRow title="RADIUS 二次认证" text="密码校验后触发 RADIUS Challenge。" enabled />
          <SettingRow title="短信认证" text="支持阿里云、腾讯云、华为云、CMPP v2.0。" enabled />
          <SettingRow title="用户登录审批" text="外部 IP 或非登录时段进入审批工单。" enabled />
          <SettingRow title="人脸识别 MFA" text="旗舰版能力，HTTPS 环境下登录和连接前验证。" />
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="SSO 对接状态" description="企业统一身份入口、属性映射和组织绑定。" />
        <div className="timeline">
          <TimelineItem title="OIDC Issuer 已验证" detail="https://idp.example.com/.well-known/openid-configuration" tone="green" />
          <TimelineItem title="SAML2 元数据待上传" detail="等待上传 IdP metadata.xml" tone="amber" />
          <TimelineItem title="企业微信扫码回调" detail="https://pam.example.com/core/auth/wecom/callback" tone="blue" />
        </div>
        <div className="auth-callback-action">
          <input
            aria-label="OIDC 回调 Code"
            className="auth-code-input"
            onChange={(event) => onSsoCodeChange(event.target.value)}
            placeholder="OIDC code"
            type="password"
            value={ssoCode}
          />
          <button className="secondary-button" type="button" onClick={onCompleteSsoCallback}>
            <UserCheck size={16} /> 验证 SSO 回调
          </button>
          <Badge tone={ssoTone}>{ssoText}</Badge>
        </div>
      </section>
    </div>
  )
}

function OrganizationManagement({
  organizations,
  activeOrgId,
}: {
  organizations: PamState['organizations']
  activeOrgId: string
}) {
  return (
    <div className="content-grid">
      <SectionIntro
        title="多组织与权限隔离"
        description="上游源码中的 orgs 模块提供组织上下文，RBAC、资产、账号、工单与 ACL 都需要带组织边界。"
      />
      <section className="panel wide">
        <PanelTitle title="组织列表" description="展示全局组织、独立租户和共享审计组织的管理视图。" />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>组织</th>
                <th>代码</th>
                <th>用户数</th>
                <th>资产数</th>
                <th>管理员</th>
                <th>隔离模式</th>
              </tr>
            </thead>
            <tbody>
              {organizations.map((org) => (
                <tr key={org.id} className={org.id === activeOrgId ? 'selected-row' : undefined}>
                  <td>
                    <strong>{org.name}</strong>
                    <span>{org.region}</span>
                  </td>
                  <td>{org.code}</td>
                  <td>{org.users}</td>
                  <td>{formatNumber(org.assets)}</td>
                  <td>{org.admins.join(', ')}</td>
                  <td>
                    <Badge tone={org.isolation === '全局组织' ? 'blue' : org.isolation === '独立租户' ? 'green' : 'violet'}>
                      {org.isolation}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="组织能力" description="组织管理员、组织审计员、资产与账号范围全部独立配置。" />
        <div className="checklist">
          {['组织管理员授权', '组织审计员授权', '组织资产树', '组织账号模板', '组织工单流程', '全局组织继承'].map((item) => (
            <span key={item}>
              <CheckCircle2 size={16} /> {item}
            </span>
          ))}
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="成员同步" description="LDAP / SSO 属性映射到组织和用户组。" />
        <div className="metric-list">
          <MetricLine label="LDAP 同步用户" value="183" />
          <MetricLine label="SSO 自动绑定" value="71" />
          <MetricLine label="待确认成员" value="9" />
        </div>
      </section>
    </div>
  )
}

function Rbac({
  roles,
  onTogglePermission,
}: {
  roles: Role[]
  onTogglePermission: (roleId: string, permission: string) => void
}) {
  return (
    <div className="content-grid">
      <SectionIntro
        title="角色管理 RBAC"
        description="参考上游 rbac 模块的系统角色、组织角色、菜单权限和模型权限，将权限位做成可勾选矩阵。"
      />
      <section className="panel wide">
        <PanelTitle title="角色权限矩阵" description="内置角色展示为只读语义，权限位仍可在原型中切换以验证交互。" />
        <div className="role-matrix">
          <div className="role-grid header">
            <span>角色</span>
            {permissionColumns.map((permission) => (
              <span key={permission}>{permission}</span>
            ))}
          </div>
          {roles.map((role) => (
            <div className="role-grid" key={role.id}>
              <div className="role-name">
                <strong>{role.name}</strong>
                <span>
                  {role.scope} · {role.users} 用户 · {role.builtin ? 'Builtin' : 'Custom'}
                </span>
              </div>
              {permissionColumns.map((permission) => (
                <label className="matrix-checkbox" key={permission}>
                  <input
                    type="checkbox"
                    checked={role.permissions.includes(permission)}
                    onChange={() => onTogglePermission(role.id, permission)}
                  />
                  <span />
                </label>
              ))}
            </div>
          ))}
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="工作平面" description="系统管理员、审计员、运维人员和普通用户进入不同视图。" />
        <div className="plane-map">
          <span>系统管理员</span>
          <span>组织管理员</span>
          <span>系统审计员</span>
          <span>组织审计员</span>
          <span>运维人员</span>
          <span>普通用户</span>
          <b>控制台</b>
          <b>审计台</b>
          <b>工作台</b>
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="权限审计" description="角色变更写入操作日志并可追溯。" />
        <div className="timeline">
          <TimelineItem title="DBA Reviewer 增加命令复核权限" detail="18:02 / system-admin" tone="blue" />
          <TimelineItem title="Organization Admin 继承资产管理权限" detail="17:45 / builtin role" tone="green" />
          <TimelineItem title="普通用户禁止访问控制台" detail="17:18 / policy sync" tone="amber" />
        </div>
      </section>
    </div>
  )
}

function AssetsAndSync({
  assets,
  syncProviders: syncProviderRows,
  syncStatus,
  sshBinding,
  onRunSync,
  onSshBindingChange,
  onBindSshAsset,
}: {
  assets: Asset[]
  syncProviders: PamState['syncProviders']
  syncStatus: string
  sshBinding: SshBindingForm
  onRunSync: () => void
  onSshBindingChange: (field: keyof SshBindingForm, value: string) => void
  onBindSshAsset: () => void
}) {
  return (
    <div className="content-grid">
      <SectionIntro
        title="资产管理与云同步"
        description="覆盖主机、Windows、数据库、Kubernetes、RemoteApp、Web 和云资产同步策略。"
        actions={
          <button className="primary-button" type="button" onClick={onRunSync}>
            <RefreshCcw size={16} /> 执行同步
          </button>
        }
      />

      <section className="panel wide">
        <PanelTitle title="资产列表" description={syncStatus} />
        <AssetTable assets={assets} compact={false} />
      </section>

      <section className="panel">
        <PanelTitle title="真实 SSH 容器绑定" description="服务端 SSH 探测成功后才写入资产与审计日志。" />
        <div className="form-stack">
          <label>
            资产名称
            <input value={sshBinding.name} onChange={(event) => onSshBindingChange('name', event.target.value)} />
          </label>
          <label>
            地址
            <input value={sshBinding.address} onChange={(event) => onSshBindingChange('address', event.target.value)} />
          </label>
          <label>
            端口
            <input
              inputMode="numeric"
              value={sshBinding.port}
              onChange={(event) => onSshBindingChange('port', event.target.value)}
            />
          </label>
          <label>
            用户名
            <input
              autoComplete="username"
              value={sshBinding.username}
              onChange={(event) => onSshBindingChange('username', event.target.value)}
            />
          </label>
          <label>
            服务端密钥路径
            <input
              value={sshBinding.privateKeyPath}
              onChange={(event) => onSshBindingChange('privateKeyPath', event.target.value)}
            />
          </label>
          <label>
            组织
            <input value={sshBinding.org} onChange={(event) => onSshBindingChange('org', event.target.value)} />
          </label>
          <button className="secondary-button" type="button" onClick={onBindSshAsset}>
            <Terminal size={16} /> 探测并绑定
          </button>
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="同步源" description="官方文档列出的云平台抽象为同步提供方和策略。" />
        <div className="provider-list">
          {syncProviderRows.map((provider) => {
            const Icon = syncProviders.find((item) => item.name === provider.name)?.icon ?? RefreshCcw
            return (
              <div className="provider-row" key={provider.name}>
                <Icon size={18} />
                <div>
                  <strong>{provider.name}</strong>
                  <span>
                    {provider.type} · {provider.assets} 资产
                  </span>
                </div>
                <Badge tone={provider.status === '已启用' ? 'green' : 'slate'}>{provider.status}</Badge>
              </div>
            )
          })}
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="资产树" description="按类型树、组织树和平台树聚合资产。" />
        <TreePreview />
      </section>
    </div>
  )
}

function AccountAutomation({
  tasks,
  mfaVerified,
  lastMfaAttempt,
  lastSecretRequest,
  mfaCode,
  onRunTask,
  onMfaCodeChange,
  onVerifyMfa,
  onRequestSecret,
}: {
  tasks: AccountTask[]
  mfaVerified: boolean
  lastMfaAttempt: WorkbenchState['lastMfaAttempt']
  lastSecretRequest: WorkbenchState['lastSecretRequest']
  mfaCode: string
  onRunTask: (taskId: string) => void
  onMfaCodeChange: (code: string) => void
  onVerifyMfa: () => void
  onRequestSecret: () => void
}) {
  const secretTone: Tone =
    lastSecretRequest.status === 'granted' ? 'green' : lastSecretRequest.status === 'denied' ? 'red' : 'slate'
  const mfaTone = mfaAttemptTone(lastMfaAttempt.status)
  const mfaText = mfaAttemptText(lastMfaAttempt)
  const secretText =
    lastSecretRequest.status === 'granted'
      ? lastSecretRequest.maskedSecret
      : lastSecretRequest.status === 'denied'
        ? secretDeniedText(lastSecretRequest.reason)
        : '等待敏感信息访问请求'
  const backupSummary = buildAccountBackupSummary(tasks)

  return (
    <div className="content-grid">
      <SectionIntro
        title="账号收集、改密与备份"
        description="参考上游 accounts 模块的 gather/change_secret/backup/check/push 自动化任务，提供任务执行、结果进度和 MFA 查看敏感信息。"
        actions={
          <div className="mfa-action">
            <input
              aria-label="MFA 验证码"
              autoComplete="one-time-code"
              className="mfa-code-input"
              inputMode="numeric"
              onChange={(event) => onMfaCodeChange(event.target.value)}
              placeholder="验证码"
              type="password"
              value={mfaCode}
            />
            <button className="secondary-button" type="button" onClick={onVerifyMfa}>
              <LockKeyhole size={16} /> {mfaVerified ? 'MFA 已验证' : '验证 MFA'}
            </button>
            <Badge tone={mfaTone}>{mfaText}</Badge>
          </div>
        }
      />

      <section className="panel wide">
        <PanelTitle title="自动化任务" description="账号收集、账号改密、账号备份、风险检测均可手动触发。" />
        <div className="task-grid">
          {tasks.map((task) => (
            <div className="task-card" key={task.id}>
              <div className="task-head">
                <Badge tone={statusTone[task.status]}>{task.status}</Badge>
                <span>{task.type}</span>
              </div>
              <h3>{task.name}</h3>
              <p>
                {task.scope} · {task.schedule}
              </p>
              {task.evidence && <p className="task-evidence">{task.evidence}</p>}
              <Progress value={task.total ? Math.round((task.success / task.total) * 100) : 0} />
              <div className="task-foot">
                <span>上次执行：{task.lastRun}</span>
                <button className="text-button" type="button" onClick={() => onRunTask(task.id)}>
                  <Play size={14} /> 执行
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="账号备份" description="支持即时/定时备份，通过邮件或 SFTP 存储，可拆分密钥文件。" />
        <div className="backup-box">
          <FileArchive size={34} />
          <strong>{backupSummary.fileName}</strong>
          <span>{backupSummary.detail}</span>
          <Badge tone={secretTone}>{secretText}</Badge>
          <button className="secondary-button" type="button" onClick={onRequestSecret}>
            <Eye size={16} /> {mfaVerified ? '查看备份密钥' : '请求查看密钥'}
          </button>
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="账号密文服务" description="为外部系统提供资产账户和密码的统一调用与检索服务。" />
        <div className="code-card">
          <code>GET /api/v1/accounts/applications/secrets</code>
          <span>OAuth2 client credential · Vault metadata sync</span>
        </div>
      </section>
    </div>
  )
}

function AccessControl({
  rules,
  onToggleRule,
}: {
  rules: AccessRule[]
  onToggleRule: (id: string) => void
}) {
  return (
    <div className="content-grid">
      <SectionIntro
        title="访问控制策略"
        description="覆盖用户登录审批、资产连接复核、连接方式控制、命令复核、连接后改密和数据库脱敏。规则按优先级从小到大匹配。"
      />
      <section className="panel wide">
        <PanelTitle title="ACL 规则" description="动作包含拒绝、接受、审批、通知和连接后自动改密。" />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>优先级</th>
                <th>规则</th>
                <th>目标</th>
                <th>条件</th>
                <th>动作</th>
                <th>审批人</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {rules
                .slice()
                .sort((a, b) => a.priority - b.priority)
                .map((rule) => (
                  <tr key={rule.id}>
                    <td>{rule.priority}</td>
                    <td>
                      <strong>{rule.name}</strong>
                    </td>
                    <td>{rule.target}</td>
                    <td>{rule.condition}</td>
                    <td>
                      <Badge tone={rule.action === '拒绝' ? 'red' : rule.action === '审批' ? 'amber' : 'green'}>
                        {rule.action}
                      </Badge>
                    </td>
                    <td>{rule.reviewers.join(', ')}</td>
                    <td>
                      <button className={rule.enabled ? 'switch on' : 'switch'} type="button" onClick={() => onToggleRule(rule.id)}>
                        <span />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="连接方式控制" description="按资产、账号、用户和时段限制 Web CLI、SFTP、SSH、GUI、数据库客户端。" />
        <div className="method-grid">
          {['Web CLI', 'Web SFTP', 'SSH Client', 'Web GUI', 'DB Client', 'RemoteApp'].map((method) => (
            <span key={method}>
              <CheckCircle2 size={16} /> {method}
            </span>
          ))}
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="命令组" description="命令过滤支持命令列表和正则表达式。" />
        <div className="command-groups">
          <code>rm -rf</code>
          <code>dd if=</code>
          <code>shutdown</code>
          <code>DROP DATABASE</code>
          <code>kubectl delete namespace</code>
        </div>
      </section>
    </div>
  )
}

function Tickets({
  tickets,
  onTransition,
}: {
  tickets: Ticket[]
  onTransition: (id: string, state: Ticket['state']) => void
}) {
  return (
    <div className="content-grid">
      <SectionIntro
        title="工单管理 / JIT 审批"
        description="覆盖资产授权申请、用户登录审批、资产连接复核、命令复核和二级审批流程。审批结果会联动工作台命令状态。"
      />
      <section className="panel wide">
        <PanelTitle title="工单队列" description="操作按钮会写入后端审批状态并同步工作台策略结果。" />
        <div className="ticket-list">
          {tickets.map((ticket) => (
            <article className="ticket-card" key={ticket.id}>
              <div>
                <div className="ticket-meta">
                  <Badge tone={statusTone[ticket.state]}>{ticket.state}</Badge>
                  <span>{ticket.type}</span>
                  <span>{ticket.level}</span>
                </div>
                <h3>{ticket.target}</h3>
                <p>
                  {ticket.id} · 申请人 {ticket.applicant} · 审批人 {ticket.assignee} · {ticket.createdAt}
                </p>
              </div>
              <div className="button-row">
                <button className="secondary-button" type="button" onClick={() => onTransition(ticket.id, '已拒绝')}>
                  <XCircle size={16} /> 拒绝
                </button>
                <button className="primary-button" type="button" onClick={() => onTransition(ticket.id, '已批准')}>
                  <CheckCircle2 size={16} /> 批准
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="审批流程" description="支持一级审批与二级审批，按组织继承全局流程。" />
        <div className="approval-flow">
          <span>申请提交</span>
          <ArrowRight size={16} />
          <span>规则匹配</span>
          <ArrowRight size={16} />
          <span>一级审批</span>
          <ArrowRight size={16} />
          <span>二级审批</span>
          <ArrowRight size={16} />
          <span>授权生效</span>
        </div>
      </section>

      <section className="panel">
        <PanelTitle title="JIT 授权" description="审批通过后创建临时资产授权，到期自动回收。" />
        <div className="metric-list">
          <MetricLine label="平均审批时长" value="4m 12s" />
          <MetricLine label="临时授权" value="18" />
          <MetricLine label="到期回收" value="100%" />
        </div>
      </section>
    </div>
  )
}

function Workbench({
  selectedAsset,
  selectedAssetId,
  commandState,
  policyDecision,
  connectorSession,
  terminalTranscript,
  fileBrowser,
  recordingStorage,
  remoteWorkspace,
  assets,
  onSelectAsset,
  onConnectAsset,
  onOpenAssetFiles,
  onOpenRemoteSession,
  onCloseRemoteSession,
  onActivateRemoteTab,
  onRunRemoteActivity,
  onExecuteSessionCommand,
  onOpenFilePath,
  onUploadFile,
  onDownloadFile,
  onCreateFile,
  onCreateFolder,
  onRenamePath,
  onDeletePaths,
  onBindSshAsset,
  onRefreshWorkbench,
  onEvaluateCommand,
  onCommandChange,
}: {
  selectedAsset: Asset
  selectedAssetId: string
  commandState: WorkbenchState['commandState']
  policyDecision: WorkbenchState['policyDecision']
  connectorSession: WorkbenchState['connectorSession']
  terminalTranscript: WorkbenchState['terminalTranscript']
  fileBrowser: WorkbenchState['fileBrowser']
  recordingStorage: PamState['recordingStorage']
  remoteWorkspace: PamState['remoteWorkspace']
  assets: Asset[]
  onSelectAsset: (id: string) => void
  onConnectAsset: (id: string) => void
  onOpenAssetFiles: (id: string) => void
  onOpenRemoteSession: (assetId: string, protocol: RemoteProtocol) => void
  onCloseRemoteSession: (sessionId: string) => void
  onActivateRemoteTab: (sessionId: string) => void
  onRunRemoteActivity: (sessionId: string, action: string) => void
  onExecuteSessionCommand: (command: string) => void
  onOpenFilePath: (path: string) => void
  onUploadFile: (fileName: string, contentBase64: string) => void
  onDownloadFile: (path: string) => void
  onCreateFile: (fileName: string, contentBase64: string) => void
  onCreateFolder: (folderName: string) => void
  onRenamePath: (path: string, newName: string) => void
  onDeletePaths: (paths: string[]) => void
  onBindSshAsset: (binding: SshBindingForm) => void
  onRefreshWorkbench: () => void
  onEvaluateCommand: (command: string) => void
  onCommandChange: (state: WorkbenchState['commandState']) => void
}) {
  const [optimisticSelectedAssetId, setOptimisticSelectedAssetId] = useState('')
  const localSelectedAssetId = optimisticSelectedAssetId || selectedAssetId
  const selectedWorkbenchAsset = assets.find((asset) => asset.id === localSelectedAssetId) ?? selectedAsset
  const commandTone: Tone = commandState === '已放行' ? 'green' : commandState === '已拒绝' ? 'red' : 'amber'
  const connectorTone: Tone =
    connectorSession?.status === '已连接' ? 'green' : connectorSession?.status === '连接失败' ? 'red' : 'amber'
  const activeSession = connectorSession?.assetId === selectedWorkbenchAsset.id ? connectorSession : null
  const activeMode = activeSession ? connectorSessionMode(activeSession) : 'terminal'
  const [legacyConnectionDialogOpen, setLegacyConnectionDialogOpen] = useState(false)
  const [legacyConnectionProtocol, setLegacyConnectionProtocol] = useState<WebTerminalProtocolId>('SSH')
  const [remoteConnectionDialogOpen, setRemoteConnectionDialogOpen] = useState(false)
  const [remoteConnectionProtocol, setRemoteConnectionProtocol] = useState<RemoteProtocol>('SSH')
  const [workspaceMode, setWorkspaceMode] = useState<WorkbenchWorkspaceMode>('remote')
  const [activeMenu, setActiveMenu] = useState<'files' | 'view' | 'language' | 'settings' | 'tabs' | 'theme' | 'help' | 'windows' | null>(null)
  const [assetQuery, setAssetQuery] = useState('')
  const [assetSearchOpen, setAssetSearchOpen] = useState(false)
  const [assetCategoryFilter, setAssetCategoryFilter] = useState('all')
  const [assetTreeCollapsed, setAssetTreeCollapsed] = useState(false)
  const [typeTreeOpen, setTypeTreeOpen] = useState(false)
  const [utilityPanel, setUtilityPanel] = useState<'help' | 'onboarding' | null>(null)
  const [workspaceNotice, setWorkspaceNotice] = useState('工作台已就绪')
  const [workspaceLanguage, setWorkspaceLanguage] = useState<'zh' | 'en'>('zh')
  const [workspaceDensity, setWorkspaceDensity] = useState<'normal' | 'compact'>('normal')
  const [remoteContrastTheme, setRemoteContrastTheme] = useState(false)
  const [sessionOptions, setSessionOptions] = useState({
    recording: true,
    commandReview: true,
    watermark: true,
  })
  const [assetForm, setAssetForm] = useState<SshBindingForm>(defaultSshBinding)
  const legacyProtocols = buildWebTerminalProtocols(selectedWorkbenchAsset)
  const selectedLegacyProtocol = legacyProtocols.find((protocol) => protocol.id === legacyConnectionProtocol) ?? legacyProtocols[0]
  const remoteProtocolEntrances = buildProtocolEntrances(selectedWorkbenchAsset)
  const selectedRemoteProtocol = remoteProtocolEntrances.includes(remoteConnectionProtocol)
    ? remoteConnectionProtocol
    : remoteProtocolEntrances[0]
  const openRemoteTabs = remoteWorkspace.tabs.filter((tab) => !tab.closed)
  const activeRemoteTab =
    openRemoteTabs.find((tab) => tab.active) ??
    openRemoteTabs.find((tab) => tab.sessionId === remoteWorkspace.activeSessionId) ??
    null
  const activeRemoteSession = activeRemoteTab
    ? remoteWorkspace.sessions.find((session) => session.sessionId === activeRemoteTab.sessionId && session.status !== '已关闭') ?? null
    : null
  const activeRemoteActivities = activeRemoteSession
    ? remoteWorkspace.activities.filter((activity) => activity.sessionId === activeRemoteSession.sessionId)
    : []
  const showRemoteWorkspace = workspaceMode === 'remote'
  const showLegacyWorkspace = workspaceMode === 'legacy'
  const typeTreeRows = useMemo(() => {
    return buildRemoteAssetGroups(assets).map((group) => [group.category, group.assets.length] as const)
  }, [assets])
  const filteredAssets = useMemo(() => {
    const query = assetQuery.trim().toLowerCase()
    return assets.filter((asset) => {
      const matchesCategory = assetCategoryFilter === 'all' || asset.category === assetCategoryFilter
      const matchesQuery =
        !query ||
        [asset.name, asset.address, asset.platform, asset.category, asset.org]
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesCategory && matchesQuery
    })
  }, [assetCategoryFilter, assetQuery, assets])

  function selectAsset(assetId: string) {
    setOptimisticSelectedAssetId(assetId)
    onSelectAsset(assetId)
  }

  function openLegacyConnectionDialog(protocol: WebTerminalProtocolId) {
    setLegacyConnectionProtocol(protocol)
    setLegacyConnectionDialogOpen(true)
    setRemoteConnectionDialogOpen(false)
    setUtilityPanel(null)
    setActiveMenu(null)
  }

  function openRemoteConnectionDialog(protocol?: RemoteProtocol) {
    const entrances = buildProtocolEntrances(selectedWorkbenchAsset)
    setRemoteConnectionProtocol(protocol ?? entrances[0] ?? 'SSH')
    setRemoteConnectionDialogOpen(true)
    setLegacyConnectionDialogOpen(false)
    setUtilityPanel(null)
    setActiveMenu(null)
  }

  async function launchLegacyConnection() {
    if (!selectedLegacyProtocol.supported) return
    setWorkspaceMode('legacy')
    if (selectedLegacyProtocol.id === 'SFTP') {
      await onOpenAssetFiles(selectedWorkbenchAsset.id)
    } else {
      await onConnectAsset(selectedWorkbenchAsset.id)
    }
    setLegacyConnectionDialogOpen(false)
  }

  async function launchRemoteConnection() {
    if (!selectedRemoteProtocol) return
    setWorkspaceMode('remote')
    await onOpenRemoteSession(selectedWorkbenchAsset.id, selectedRemoteProtocol)
    setRemoteConnectionDialogOpen(false)
  }

  function activateRemoteTab(sessionId: string) {
    setWorkspaceMode('remote')
    onActivateRemoteTab(sessionId)
  }

  function closeRemoteTab(sessionId: string) {
    setWorkspaceMode('remote')
    onCloseRemoteSession(sessionId)
  }

  function runMenuAction(action: () => void) {
    action()
    setActiveMenu(null)
  }

  function refreshAssets() {
    onRefreshWorkbench()
    setWorkspaceNotice('已从后端刷新资产树')
  }

  function submitAssetForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onBindSshAsset(assetForm)
    setWorkspaceNotice(`已提交 SSH/SFTP 资产绑定：${assetForm.username}@${assetForm.address}:${assetForm.port}`)
    setUtilityPanel(null)
  }

  const menuDefinitions = [
    { id: 'files' as const, label: 'File Manager' },
    { id: 'view' as const, label: 'View' },
    { id: 'language' as const, label: 'Language' },
    { id: 'settings' as const, label: 'Setting' },
    { id: 'tabs' as const, label: 'Tabs' },
    { id: 'theme' as const, label: 'Theme' },
    { id: 'help' as const, label: 'Help' },
    { id: 'windows' as const, label: '窗口列表' },
  ]

  return (
    <div className="content-grid workbench-grid">
      <SectionIntro
        title="资产登录与命令复核"
        description="Luna 风格 Web 终端工作区，支持资产树、SSH Web CLI、SFTP 文件管理、VNC/RDP 入口、会话录像和命令复核。"
      />

      <section className={`panel luna-shell ${assetTreeCollapsed ? 'asset-tree-collapsed' : ''} ${workspaceDensity === 'compact' ? 'compact' : ''} ${remoteContrastTheme ? 'contrast' : ''}`}>
        <div className="luna-menu">
          <div className="luna-logo">
            <ShieldCheck size={18} />
          </div>
          {menuDefinitions.map((menu) => (
            <div className="luna-menu-item" key={menu.id}>
              <button
                aria-expanded={activeMenu === menu.id}
                className="luna-menu-button"
                type="button"
                onClick={() => setActiveMenu((current) => current === menu.id ? null : menu.id)}
              >
                {menu.label}
              </button>
              {activeMenu === menu.id && (
                <div className="luna-menu-popover" role="menu" aria-label={`${menu.label}菜单`}>
                  {menu.id === 'files' && (
                    <>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => openLegacyConnectionDialog('SFTP'))}>
                        打开 SFTP 文件管理
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => openLegacyConnectionDialog('SSH'))}>
                        打开 SSH Web CLI
                      </button>
                      <button
                        disabled={!showLegacyWorkspace || activeMode !== 'file'}
                        role="menuitem"
                        type="button"
                        onClick={() => runMenuAction(() => {
                          onOpenFilePath(fileBrowser.path || sessionDefaultPath(selectedWorkbenchAsset, activeSession ?? connectorSession!))
                          setWorkspaceNotice('已刷新当前文件目录')
                        })}
                      >
                        刷新当前目录
                      </button>
                    </>
                  )}
                  {menu.id === 'view' && (
                    <>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setAssetTreeCollapsed((value) => !value)
                        setWorkspaceNotice(assetTreeCollapsed ? '资产树已展开' : '资产树已折叠')
                      })}>
                        {assetTreeCollapsed ? '展开资产树' : '折叠资产树'}
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setTypeTreeOpen((value) => !value)
                        setWorkspaceNotice(typeTreeOpen ? '类型树已收起' : '类型树已展开')
                      })}>
                        {typeTreeOpen ? '收起类型树' : '展开类型树'}
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setWorkspaceDensity((value) => value === 'normal' ? 'compact' : 'normal')
                        setWorkspaceNotice(workspaceDensity === 'normal' ? '已切换为紧凑视图' : '已切换为标准视图')
                      })}>
                        {workspaceDensity === 'normal' ? '紧凑视图' : '标准视图'}
                      </button>
                    </>
                  )}
                  {menu.id === 'language' && (
                    <>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setWorkspaceLanguage('zh')
                        setWorkspaceNotice('语言已切换为中文')
                      })}>
                        中文（简体）{workspaceLanguage === 'zh' ? ' ✓' : ''}
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setWorkspaceLanguage('en')
                        setWorkspaceNotice('Language switched to English')
                      })}>
                        English{workspaceLanguage === 'en' ? ' ✓' : ''}
                      </button>
                    </>
                  )}
                  {menu.id === 'settings' && (
                    <>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setSessionOptions((current) => ({ ...current, recording: !current.recording }))
                        setWorkspaceNotice(sessionOptions.recording ? '会话录像已关闭' : '会话录像已开启')
                      })}>
                        会话录像：{sessionOptions.recording ? '开启' : '关闭'}
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setSessionOptions((current) => ({ ...current, commandReview: !current.commandReview }))
                        setWorkspaceNotice(sessionOptions.commandReview ? '命令复核已关闭' : '命令复核已开启')
                      })}>
                        命令复核：{sessionOptions.commandReview ? '开启' : '关闭'}
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setSessionOptions((current) => ({ ...current, watermark: !current.watermark }))
                        setWorkspaceNotice(sessionOptions.watermark ? '屏幕水印已关闭' : '屏幕水印已开启')
                      })}>
                        屏幕水印：{sessionOptions.watermark ? '开启' : '关闭'}
                      </button>
                    </>
                  )}
                  {menu.id === 'tabs' && (
                    <>
                      <button
                        disabled={!activeRemoteSession}
                        role="menuitem"
                        type="button"
                        onClick={() => runMenuAction(() => {
                          if (activeRemoteSession) {
                            closeRemoteTab(activeRemoteSession.sessionId)
                            setWorkspaceNotice(`已关闭 ${activeRemoteSession.assetName}`)
                          }
                        })}
                      >
                        关闭当前标签页
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => openRemoteConnectionDialog())}>
                        新建远程标签页
                      </button>
                    </>
                  )}
                  {menu.id === 'theme' && (
                    <>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setRemoteContrastTheme((value) => !value)
                        setWorkspaceNotice(remoteContrastTheme ? '已恢复标准远程主题' : '已启用高对比远程主题')
                      })}>
                        高对比远程主题
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => {
                        setWorkspaceDensity((value) => value === 'normal' ? 'compact' : 'normal')
                        setWorkspaceNotice(workspaceDensity === 'normal' ? '已切换为紧凑视图' : '已切换为标准视图')
                      })}>
                        {workspaceDensity === 'normal' ? '紧凑主题密度' : '标准主题密度'}
                      </button>
                    </>
                  )}
                  {menu.id === 'help' && (
                    <>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => setUtilityPanel('help'))}>
                        快捷键与操作说明
                      </button>
                      <button role="menuitem" type="button" onClick={() => runMenuAction(() => setWorkspaceNotice('帮助：双击资产打开连接弹窗，Enter 打开目录，空格选择文件'))}>
                        显示操作提示
                      </button>
                    </>
                  )}
                  {menu.id === 'windows' && (
                    <>
                      <span className="luna-menu-caption">
                        {openRemoteTabs.length > 0 ? `已打开 ${openRemoteTabs.length} 个远程窗口` : '当前没有打开的会话窗口'}
                      </span>
                      {openRemoteTabs.map((tab) => (
                        <button
                          key={tab.sessionId}
                          role="menuitem"
                          type="button"
                          onClick={() => runMenuAction(() => activateRemoteTab(tab.sessionId))}
                        >
                          {remoteTabTitle(tab)}
                        </button>
                      ))}
                      {openRemoteTabs.length === 0 && (
                        <button disabled role="menuitem" type="button">
                          未打开会话
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
          <strong>Administrator</strong>
        </div>
        <div className="luna-body">
          <aside className="luna-sidebar">
            <div className="luna-sidebar-head">
              <strong>我的资产</strong>
              <div>
                <button aria-label="搜索我的资产" type="button" onClick={() => setAssetSearchOpen((value) => !value)}>
                  <Search size={15} />
                </button>
                <button aria-label="刷新我的资产" type="button" onClick={refreshAssets}>
                  <RefreshCcw size={15} />
                </button>
              </div>
            </div>
            {assetSearchOpen && (
              <label className="luna-asset-search">
                <span>搜索我的资产</span>
                <input
                  autoFocus
                  aria-label="搜索我的资产"
                  value={assetQuery}
                  onChange={(event) => setAssetQuery(event.target.value)}
                />
              </label>
            )}
            <AssetTree
              assets={filteredAssets}
              selectedId={localSelectedAssetId}
              onSelect={selectAsset}
              onOpen={(assetId) => {
                selectAsset(assetId)
                const asset = assets.find((item) => item.id === assetId)
                const protocol = asset ? buildProtocolEntrances(asset)[0] : undefined
                openRemoteConnectionDialog(protocol)
              }}
            />
            {typeTreeOpen && (
              <div className="luna-type-tree" aria-label="类型树">
                <button
                  className={assetCategoryFilter === 'all' ? 'active' : ''}
                  type="button"
                  onClick={() => setAssetCategoryFilter('all')}
                >
                  全部 ({assets.length})
                </button>
                {typeTreeRows.map(([category, total]) => (
                  <button
                    className={assetCategoryFilter === category ? 'active' : ''}
                    key={category}
                    type="button"
                    onClick={() => setAssetCategoryFilter(category)}
                  >
                    {category} ({total})
                  </button>
                ))}
              </div>
            )}
            <div className="luna-sidebar-foot">
              <button type="button" onClick={() => setTypeTreeOpen((value) => !value)}>类型树</button>
              <span>Version v4.0.0</span>
            </div>
          </aside>
          <main className="luna-main">
            <div className="luna-tabbar">
              <button
                type="button"
                aria-label={assetTreeCollapsed ? '展开资产树' : '折叠资产树'}
                onClick={() => {
                  setAssetTreeCollapsed((value) => !value)
                  setWorkspaceNotice(assetTreeCollapsed ? '资产树已展开' : '资产树已折叠')
                }}
              >
                ◀▶
              </button>
              <div className="luna-tabs" role="tablist" aria-label="远程会话标签">
                {openRemoteTabs.length > 0 ? (
                  openRemoteTabs.map((tab) => {
                    const title = remoteTabTitle(tab)
                    return (
                      <span className={tab.active ? 'luna-tab active' : 'luna-tab'} key={tab.sessionId}>
                        <button
                          aria-selected={tab.active}
                          role="tab"
                          type="button"
                          onClick={() => activateRemoteTab(tab.sessionId)}
                        >
                          <Terminal size={14} />
                          {title}
                        </button>
                        <button
                          aria-label={`关闭 ${title}`}
                          className="luna-tab-close"
                          type="button"
                          onClick={() => closeRemoteTab(tab.sessionId)}
                        >
                          ×
                        </button>
                      </span>
                    )
                  })
                ) : showLegacyWorkspace && activeSession ? (
                  <span className="luna-session-tab">
                    <Terminal size={14} />
                    {webTerminalSessionTitle(selectedWorkbenchAsset, sessionTarget(selectedWorkbenchAsset, activeSession))}
                  </span>
                ) : (
                  <span className="luna-session-placeholder">未打开会话</span>
                )}
              </div>
              <div className="luna-actions">
                <Badge tone={selectedWorkbenchAsset.connectivity === 'Ok' ? 'green' : 'amber'}>{selectedWorkbenchAsset.connectivity}</Badge>
                <button className="luna-button" type="button" onClick={() => setUtilityPanel((value) => value === 'onboarding' ? null : 'onboarding')}>
                  <FilePlus size={15} /> 添加资产
                </button>
                <button className="luna-button" type="button" onClick={() => openLegacyConnectionDialog('SFTP')}>
                  <UploadCloud size={15} /> 文件
                </button>
                <button className="luna-button primary" type="button" onClick={() => openRemoteConnectionDialog()}>
                  <Terminal size={15} /> 连接
                </button>
              </div>
            </div>
            <div className="luna-status-strip">
              <span>
                {workspaceNotice}
                <Badge tone="blue">{workspaceLanguage === 'zh' ? '中文' : 'English'}</Badge>
                <Badge tone="slate">{workspaceDensity === 'compact' ? '紧凑' : '标准'}</Badge>
              </span>
              <span>
                会话配置
                {sessionOptionLabels(sessionOptions).map((label) => (
                  <Badge key={label} tone={label.endsWith('开启') ? 'green' : 'slate'}>{label}</Badge>
                ))}
              </span>
              {showLegacyWorkspace && connectorSession && (
                <span>
                  {connectorSession.gateway} · {connectorSession.startedAt} · {connectorSession.message}
                  <Badge tone={connectorTone}>{connectorSession.status}</Badge>
                </span>
              )}
              <span>
                会话录像：{recordingStorage.sink} · {recordingStorage.risk}
                {recordingStorage.lastSessionId ? ` · ${recordingStorage.lastSessionId}` : ''}
                <Badge tone={recordingRiskTone(recordingStorage.risk)}>{recordingStorage.status}</Badge>
              </span>
            </div>
            {utilityPanel === 'onboarding' && (
              <section className="luna-utility-panel asset-onboarding-panel" role="dialog" aria-label="添加资产">
                <div className="utility-panel-head">
                  <div>
                    <strong>添加资产机器</strong>
                    <span>SSH/SFTP 使用同一台 Linux 主机绑定；RDP/VNC 入口会进入对应 Web GUI 连接流程。</span>
                  </div>
                  <button className="text-button" type="button" onClick={() => setUtilityPanel(null)}>
                    <XCircle size={15} /> 关闭
                  </button>
                </div>
                <div className="protocol-entrance-grid">
                  {([
                    'SSH',
                    'SFTP',
                    'RDP',
                    'VNC',
                  ] satisfies RemoteProtocol[]).map((protocol) => {
                    const label = remoteProtocolLabel(protocol)
                    return (
                    <button aria-label={label} key={protocol} type="button" onClick={() => openRemoteConnectionDialog(protocol)}>
                      <strong>{label}</strong>
                      <span>{protocol === 'SFTP' ? '文件上传、下载与目录管理' : protocol === 'SSH' ? '交互命令与命令复核' : '远程桌面连接入口'}</span>
                    </button>
                    )
                  })}
                </div>
                <form className="asset-bind-form" onSubmit={submitAssetForm}>
                  <label>
                    <span>资产名称</span>
                    <input value={assetForm.name} onChange={(event) => setAssetForm((current) => ({ ...current, name: event.target.value }))} />
                  </label>
                  <label>
                    <span>主机地址</span>
                    <input value={assetForm.address} onChange={(event) => setAssetForm((current) => ({ ...current, address: event.target.value }))} />
                  </label>
                  <label>
                    <span>端口</span>
                    <input value={assetForm.port} onChange={(event) => setAssetForm((current) => ({ ...current, port: event.target.value }))} />
                  </label>
                  <label>
                    <span>SSH 用户</span>
                    <input value={assetForm.username} onChange={(event) => setAssetForm((current) => ({ ...current, username: event.target.value }))} />
                  </label>
                  <label>
                    <span>SSH 私钥路径</span>
                    <input value={assetForm.privateKeyPath} onChange={(event) => setAssetForm((current) => ({ ...current, privateKeyPath: event.target.value }))} />
                  </label>
                  <label>
                    <span>组织</span>
                    <input value={assetForm.org} onChange={(event) => setAssetForm((current) => ({ ...current, org: event.target.value }))} />
                  </label>
                  <div className="asset-bind-actions">
                    <button className="secondary-button" type="button" onClick={() => setAssetForm(defaultSshBinding)}>
                      重置
                    </button>
                    <button className="primary-button" type="submit">
                      绑定 SSH/SFTP 资产
                    </button>
                  </div>
                </form>
              </section>
            )}
            {utilityPanel === 'help' && (
              <section className="luna-utility-panel" role="dialog" aria-label="工作台帮助">
                <div className="utility-panel-head">
                  <div>
                    <strong>工作台帮助</strong>
                    <span>这里的每个入口都会改变当前工作台状态或发起真实后端动作。</span>
                  </div>
                  <button className="text-button" type="button" onClick={() => setUtilityPanel(null)}>
                    <XCircle size={15} /> 关闭
                  </button>
                </div>
                <div className="help-grid">
                  <span>双击资产：打开连接弹窗</span>
                  <span>搜索我的资产：按名称、地址、平台和组织过滤</span>
                  <span>类型树：按 SSH、RDP、Database、Kubernetes 等分类过滤</span>
                  <span>文件管理：进入 Web SFTP 后支持增删改查和上传下载</span>
                </div>
              </section>
            )}
            {showRemoteWorkspace ? (
              activeRemoteSession ? (
              <RemoteWorkspacePane
                activities={activeRemoteActivities}
                capabilities={remoteWorkspace.protocolCapabilities[activeRemoteSession.protocol]}
                sessionOptions={sessionOptions}
                settings={remoteWorkspace.settings}
                session={activeRemoteSession}
                onRunActivity={(action) => onRunRemoteActivity(activeRemoteSession.sessionId, action)}
              />
              ) : (
                <RemoteWorkspaceEmptyState />
              )
            ) : (
              <WorkbenchSessionPane
                key={`${selectedWorkbenchAsset.id}-${activeSession?.sessionId ?? 'empty'}-${activeMode}`}
                activeMode={activeMode}
                activeSession={activeSession}
                commandState={commandState}
                fileBrowser={fileBrowser}
                selectedAsset={selectedWorkbenchAsset}
                terminalTranscript={terminalTranscript}
                onExecuteSessionCommand={onExecuteSessionCommand}
                onOpenFilePath={onOpenFilePath}
                onUploadFile={onUploadFile}
                onDownloadFile={onDownloadFile}
                onCreateFile={onCreateFile}
                onCreateFolder={onCreateFolder}
                onRenamePath={onRenamePath}
                onDeletePaths={onDeletePaths}
              />
            )}
          </main>
        </div>
        {legacyConnectionDialogOpen && (
          <WebTerminalConnectDialog
            asset={selectedWorkbenchAsset}
            protocols={legacyProtocols}
            sessionOptions={sessionOptions}
            selectedProtocolId={legacyConnectionProtocol}
            onClose={() => setLegacyConnectionDialogOpen(false)}
            onLaunch={launchLegacyConnection}
            onProtocolChange={setLegacyConnectionProtocol}
          />
        )}
        {remoteConnectionDialogOpen && (
          <RemoteProtocolConnectDialog
            asset={selectedWorkbenchAsset}
            protocols={remoteProtocolEntrances}
            sessionOptions={sessionOptions}
            selectedProtocolId={selectedRemoteProtocol}
            onClose={() => setRemoteConnectionDialogOpen(false)}
            onLaunch={launchRemoteConnection}
            onProtocolChange={setRemoteConnectionProtocol}
          />
        )}
      </section>

      <section className="panel review-pane">
        <PanelTitle title="命令复核" description="命令先提交后端策略引擎；命中高危命令组时创建工单并暂停执行。" />
        <div className="command-review">
          <Badge tone={commandTone}>{commandState}</Badge>
          <code>rm -rf /tmp/build-cache</code>
          <span>
            申请人：chen.dev · 资产：{selectedWorkbenchAsset.name} · 匹配规则：{policyDecision?.reason ?? '等待策略评估'}
          </span>
          <div className="button-row">
            <button className="secondary-button" type="button" onClick={() => onEvaluateCommand('rm -rf /tmp/build-cache')}>
              <ShieldAlert size={16} /> 提交复核
            </button>
            <button className="secondary-button" type="button" onClick={() => onCommandChange('已拒绝')}>
              <CircleSlash size={16} /> 拒绝
            </button>
            <button className="primary-button" type="button" onClick={() => onCommandChange('已放行')}>
              <CheckCircle2 size={16} /> 放行
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

function WebTerminalConnectDialog({
  asset,
  protocols,
  sessionOptions,
  selectedProtocolId,
  onProtocolChange,
  onLaunch,
  onClose,
}: {
  asset: Asset
  protocols: ReturnType<typeof buildWebTerminalProtocols>
  sessionOptions: WorkbenchSessionOptions
  selectedProtocolId: WebTerminalProtocolId
  onProtocolChange: (protocol: WebTerminalProtocolId) => void
  onLaunch: () => void | Promise<void>
  onClose: () => void
}) {
  const selectedProtocol = protocols.find((protocol) => protocol.id === selectedProtocolId) ?? protocols[0]

  return (
    <div className="terminal-modal-backdrop" role="presentation">
      <section className="terminal-connect-modal" role="dialog" aria-modal="true" aria-label={`${asset.name} 连接方式`}>
        <div className="terminal-modal-title">
          <h2>连接 - {asset.name}（{asset.address}）</h2>
          <button type="button" aria-label="关闭连接弹窗" onClick={onClose}>
            <XCircle size={22} />
          </button>
        </div>
        <div className="terminal-protocol-tabs" role="tablist" aria-label="协议">
          {protocols.map((protocol) => (
            <button
              aria-selected={selectedProtocolId === protocol.id}
              className={selectedProtocolId === protocol.id ? 'active' : ''}
              key={protocol.id}
              role="tab"
              type="button"
              onClick={() => onProtocolChange(protocol.id)}
            >
              {protocol.id}
            </button>
          ))}
        </div>
        <label className="terminal-select-row">
          <span>选择账号</span>
          <strong>{selectedProtocol.accountLabel}</strong>
          <ChevronDown size={16} />
        </label>
        <div className="terminal-method-box">
          <span>连接方式</span>
          <div className="terminal-method-tabs">
            <button className="active" type="button">
              <Activity size={15} /> Web
            </button>
            <button type="button" disabled>
              <Laptop size={15} /> 客户端
            </button>
          </div>
          <div className="terminal-radio-line">
            <i />
            <strong>{selectedProtocol.method}</strong>
            {!selectedProtocol.supported && <span>{selectedProtocol.disabledReason}</span>}
          </div>
        </div>
        <details className="terminal-advanced">
          <summary>高级选项</summary>
          <div>
            {sessionOptionLabels(sessionOptions).map((label) => (
              <span key={label}>{label}</span>
            ))}
            {sessionOptions.watermark && <span>水印内容：Administrator / {asset.name}</span>}
          </div>
        </details>
        <label className="terminal-checkbox">
          <input type="checkbox" />
          <span>下次自动登录（右击资产连接可以重新选择）</span>
        </label>
        <button className="terminal-connect-button" type="button" disabled={!selectedProtocol.supported} onClick={() => void onLaunch()}>
          {selectedProtocol.supported ? '连接' : selectedProtocol.disabledReason}
        </button>
      </section>
    </div>
  )
}

function RemoteProtocolConnectDialog({
  asset,
  protocols,
  sessionOptions,
  selectedProtocolId,
  onProtocolChange,
  onLaunch,
  onClose,
}: {
  asset: Asset
  protocols: RemoteProtocol[]
  sessionOptions: WorkbenchSessionOptions
  selectedProtocolId: RemoteProtocol | undefined
  onProtocolChange: (protocol: RemoteProtocol) => void
  onLaunch: () => void | Promise<void>
  onClose: () => void
}) {
  const selectedProtocol = selectedProtocolId && protocols.includes(selectedProtocolId) ? selectedProtocolId : protocols[0]

  return (
    <div className="terminal-modal-backdrop" role="presentation">
      <section className="terminal-connect-modal" role="dialog" aria-modal="true" aria-label={`${asset.name} 远程连接`}>
        <div className="terminal-modal-title">
          <h2>连接 - {asset.name}（{asset.address}）</h2>
          <button type="button" aria-label="关闭连接弹窗" onClick={onClose}>
            <XCircle size={22} />
          </button>
        </div>
        <div className="remote-protocol-entrances" aria-label="协议入口">
          {protocols.map((protocol) => {
            const label = remoteProtocolLabel(protocol)
            return (
              <button
                aria-label={label}
                aria-pressed={selectedProtocol === protocol}
                className={selectedProtocol === protocol ? 'active' : ''}
                key={protocol}
                type="button"
                onClick={() => onProtocolChange(protocol)}
              >
                {label}
              </button>
            )
          })}
          {protocols.length === 0 && <p className="empty-state">当前资产没有可用远程协议入口</p>}
        </div>
        <label className="terminal-select-row">
          <span>选择账号</span>
          <strong>{remoteAccountLabel(asset, selectedProtocol)}</strong>
          <ChevronDown size={16} />
        </label>
        <div className="terminal-method-box">
          <span>连接方式</span>
          <div className="terminal-method-tabs">
            <button className="active" type="button">
              <Activity size={15} /> Web
            </button>
            <button type="button" disabled>
              <Laptop size={15} /> 客户端
            </button>
          </div>
          <div className="terminal-radio-line">
            <i />
            <strong>{selectedProtocol ? remoteProtocolLabel(selectedProtocol) : '无可用协议'}</strong>
            {selectedProtocol && <span>{remoteProtocolConnectionHint(selectedProtocol)}</span>}
          </div>
        </div>
        <details className="terminal-advanced">
          <summary>高级选项</summary>
          <div>
            {sessionOptionLabels(sessionOptions).map((label) => (
              <span key={label}>{label}</span>
            ))}
            {sessionOptions.watermark && <span>水印内容：Administrator / {asset.name}</span>}
          </div>
        </details>
        <button
          className="terminal-connect-button"
          type="button"
          disabled={!selectedProtocol}
          onClick={() => void onLaunch()}
        >
          连接
        </button>
      </section>
    </div>
  )
}

function RemoteWorkspaceEmptyState() {
  return (
    <section className="remote-empty-state" aria-label="远程工作台空状态">
      <Terminal size={28} />
      <strong>远程工作台未打开会话</strong>
      <span>请选择资产并通过连接远程工作台打开 SSH、SFTP、RDP 或其他协议标签页。</span>
    </section>
  )
}

function RemoteWorkspacePane({
  session,
  capabilities,
  sessionOptions,
  settings,
  activities,
  onRunActivity,
}: {
  session: PamState['remoteWorkspace']['sessions'][number]
  capabilities: PamState['remoteWorkspace']['protocolCapabilities'][RemoteProtocol] | undefined
  sessionOptions: WorkbenchSessionOptions
  settings: PamState['remoteWorkspace']['settings']
  activities: PamState['remoteWorkspace']['activities']
  onRunActivity: (action: string) => void
}) {
  const actions = remoteProtocolActions(session.protocol)
  const capabilityLabels = remoteCapabilityLabels(capabilities)
  const optionLabels = sessionOptionLabels(sessionOptions)

  return (
    <section className="remote-workspace-panel" aria-label={`${session.assetName} 远程工作台`}>
      <div className="remote-session-head">
        <div>
          <strong>{session.assetName}</strong>
          <span>{remoteProtocolLabel(session.protocol)} · {session.gateway} · {session.assetAddress}</span>
        </div>
        <div>
          <Badge tone={session.connectorKind === 'development' ? 'amber' : 'green'}>{session.connectorLabel}</Badge>
          <Badge tone={session.status === '已连接' ? 'green' : session.status === '连接失败' ? 'red' : 'amber'}>
            {session.status}
          </Badge>
        </div>
      </div>
      <div className="remote-session-summary" aria-label="远程会话摘要">
        <div>
          <span>Gateway</span>
          <strong>{session.gateway}</strong>
        </div>
        <div>
          <span>Connector</span>
          <strong>{remoteConnectorSummary(session)}</strong>
        </div>
        <div>
          <span>Session</span>
          <strong>{session.sessionId}</strong>
        </div>
        <div>
          <span>Asset</span>
          <strong>{session.assetAddress}</strong>
        </div>
      </div>
      <RemoteProtocolWorkspace
        capabilityLabels={capabilityLabels}
        optionLabels={optionLabels}
        session={session}
        sessionOptions={sessionOptions}
        settings={settings}
      />
      <div className="remote-capability-strip">
        {capabilityLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="remote-option-strip" aria-label="远程会话配置">
        {optionLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      {actions.length > 0 && (
        <div className="remote-action-row" aria-label={`${session.assetName} 远程操作`}>
          {actions.map((action) => (
            <button key={action.id} type="button" onClick={() => onRunActivity(action.id)}>
              {action.label}
            </button>
          ))}
        </div>
      )}
      <ActivityTimeline activities={activities} session={session} />
    </section>
  )
}

function RemoteProtocolWorkspace({
  session,
  settings,
  sessionOptions,
  capabilityLabels,
  optionLabels,
}: {
  session: PamState['remoteWorkspace']['sessions'][number]
  settings: PamState['remoteWorkspace']['settings']
  sessionOptions: WorkbenchSessionOptions
  capabilityLabels: string[]
  optionLabels: string[]
}) {
  if (session.protocol === 'RDP' || session.protocol === 'VNC') {
    return <RemoteDesktopWorkspace session={session} settings={settings} sessionOptions={sessionOptions} />
  }

  if (session.protocol === 'Kubernetes') return <KubernetesWorkspace session={session} />
  if (session.protocol === 'Database') return <DatabaseWorkspace session={session} />
  if (session.protocol === 'RemoteApp') return <RemoteAppWorkspace session={session} />

  return (
    <div className={`remote-protocol-workspace remote-session-screen ${session.protocol.toLowerCase()}`}>
      <div className="remote-screen-title">
        <span>{remoteProtocolSurface(session.protocol)}</span>
        <Badge tone="blue">{remoteProtocolLabel(session.protocol)}</Badge>
      </div>
      <pre>{remoteWorkspacePreviewText(session, capabilityLabels, optionLabels)}</pre>
    </div>
  )
}

function RemoteDesktopWorkspace({
  session,
  settings,
  sessionOptions,
}: {
  session: PamState['remoteWorkspace']['sessions'][number]
  settings: PamState['remoteWorkspace']['settings']
  sessionOptions: WorkbenchSessionOptions
}) {
  const showWatermark = settings.watermark && sessionOptions.watermark

  return (
    <div className={`remote-protocol-workspace remote-desktop-workspace ${session.protocol.toLowerCase()}`}>
      <div className="remote-screen-title">
        <span>{remoteProtocolSurface(session.protocol)}</span>
        <Badge tone="blue">{remoteProtocolLabel(session.protocol)}</Badge>
      </div>
      <div className="remote-desktop-stage">
        {session.protocol === 'RDP' ? (
          <div className="windows-desktop">
            <div className="windows-taskbar">
              <span>Start</span>
              <strong>Windows Server 2022</strong>
              <span>{settings.resolution}</span>
            </div>
            <div className="windows-settings-window">
              <aside>
                <strong>Settings</strong>
                <span>System</span>
                <span>Network</span>
                <span>Apps</span>
                <span>Accounts</span>
              </aside>
              <section>
                <h3>Windows Settings</h3>
                <div className="settings-card-grid">
                  <span>Display · {settings.resolution}</span>
                  <span>Remote Desktop · Enabled</span>
                  <span>Clipboard · Synced</span>
                  <span>Session · {session.sessionId}</span>
                </div>
              </section>
            </div>
          </div>
        ) : (
          <div className="vnc-desktop">
            <div className="vnc-console-window">
              <div className="vnc-console-title">
                <strong>VNC Console</strong>
                <span>{settings.resolution}</span>
              </div>
              <div className="vnc-console-grid">
                <span>Display 0</span>
                <span>Framebuffer ready</span>
                <span>Keyboard captured</span>
                <span>Pointer absolute</span>
              </div>
              <pre>{`connected to ${session.assetAddress}
desktop-size ${settings.resolution}
session ${session.sessionId}`}</pre>
            </div>
          </div>
        )}
        {showWatermark && (
          <span className="remote-screen-watermark">
            Administrator / {session.assetName} / {session.sessionId}
          </span>
        )}
      </div>
    </div>
  )
}

function KubernetesWorkspace({ session }: { session: PamState['remoteWorkspace']['sessions'][number] }) {
  return (
    <div className="remote-protocol-workspace remote-kubernetes-workspace">
      <aside className="remote-resource-tree" aria-label="Kubernetes 资源树">
        <strong>Cluster</strong>
        <span>namespaces/default</span>
        <span>deployments/jumpserver-web</span>
        <span>services/koko</span>
        <span>pods/web-7f6c9d</span>
        <span>pods/lion-5c92f8</span>
      </aside>
      <section className="remote-console-pane">
        <div className="remote-screen-title">
          <span>Kubernetes 控制台</span>
          <Badge tone="blue">{session.gateway}</Badge>
        </div>
        <strong>kubectl get pods</strong>
        <pre>{`$ kubectl get pods -n default
NAME                         READY   STATUS    RESTARTS   AGE
jumpserver-web-7f6c9d        1/1     Running   0          3d
koko-68b8dc5c46              1/1     Running   0          3d
lion-5c92f8f77               1/1     Running   1          2d`}</pre>
      </section>
    </div>
  )
}

function DatabaseWorkspace({ session }: { session: PamState['remoteWorkspace']['sessions'][number] }) {
  return (
    <div className="remote-protocol-workspace remote-database-workspace">
      <aside className="remote-resource-tree" aria-label="Database schema tree">
        <strong>DB-PostgreSQL</strong>
        <span>public.audit_log</span>
        <span>public.assets</span>
        <span>information_schema.columns</span>
        <span>information_schema.sql_parts</span>
        <span>pg_catalog.pg_tables</span>
      </aside>
      <section className="remote-query-pane">
        <div className="remote-screen-title">
          <span>Database Explorer</span>
          <Badge tone="blue">{session.gateway}</Badge>
        </div>
        <pre>{`SELECT *
FROM information_schema.sql_parts
LIMIT 20;`}</pre>
        <table>
          <thead>
            <tr>
              <th>schema</th>
              <th>table</th>
              <th>rows</th>
              <th>owner</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>information_schema</td>
              <td>sql_parts</td>
              <td>128</td>
              <td>postgres</td>
            </tr>
            <tr>
              <td>public</td>
              <td>assets</td>
              <td>42</td>
              <td>jumpserver</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  )
}

function RemoteAppWorkspace({ session }: { session: PamState['remoteWorkspace']['sessions'][number] }) {
  return (
    <div className="remote-protocol-workspace remote-app-workspace">
      <aside className="remote-app-dock" aria-label="RemoteApp 应用栏">
        <span>Navicat</span>
        <span>Query</span>
        <span>Console</span>
      </aside>
      <section className="remote-app-window">
        <div className="remote-app-titlebar">
          <strong>Navicat Premium 16</strong>
          <span>{session.gateway}</span>
        </div>
        <div className="navicat-layout">
          <aside>
            <strong>Connections</strong>
            <span>DB-PostgreSQL</span>
            <span>Finance Ops</span>
            <span>Analytics</span>
          </aside>
          <main>
            <h3>Navicat Premium 16</h3>
            <p>RemoteApp window is active for {session.assetAddress}</p>
            <div className="navicat-tabs">
              <span>Query 1</span>
              <span>Table Design</span>
              <span>Backup</span>
            </div>
          </main>
        </div>
      </section>
    </div>
  )
}

function ActivityTimeline({
  activities,
  session,
}: {
  activities: PamState['remoteWorkspace']['activities']
  session: PamState['remoteWorkspace']['sessions'][number]
}) {
  const timeline = activities.length > 0
    ? activities.map((activity, index) => ({ activity, index })).slice(-5).reverse()
    : [{
      activity: {
        sessionId: session.sessionId,
        type: 'lifecycle' as const,
        title: '等待活动',
        detail: '远程连接已建立，等待操作事件。',
        time: session.startedAt,
      },
      index: 0,
    }]

  return (
    <div className="remote-activity-feed" aria-label="远程活动">
      {timeline.map(({ activity, index }) => {
        const title = remoteActivityDisplayTitle(activity, session.protocol)
        const recorded = activity.type !== 'lifecycle' && activity.title !== '等待活动'

        return (
        <div
          className={`remote-activity-item ${activity.type}`}
          key={`${activity.sessionId}-${activity.time}-${activity.title}-${activity.detail}-${index}`}
        >
          <span>{activity.time}</span>
          <strong>{recorded ? `${title} 已记录` : title}</strong>
          <p>{activity.detail}</p>
        </div>
        )
      })}
    </div>
  )
}

function WorkbenchSessionPane({
  selectedAsset,
  activeSession,
  activeMode,
  commandState,
  terminalTranscript,
  fileBrowser,
  onExecuteSessionCommand,
  onOpenFilePath,
  onUploadFile,
  onDownloadFile,
  onCreateFile,
  onCreateFolder,
  onRenamePath,
  onDeletePaths,
}: {
  selectedAsset: Asset
  activeSession: WorkbenchState['connectorSession']
  activeMode: 'terminal' | 'file'
  commandState: WorkbenchState['commandState']
  terminalTranscript: WorkbenchState['terminalTranscript']
  fileBrowser: WorkbenchState['fileBrowser']
  onExecuteSessionCommand: (command: string) => void
  onOpenFilePath: (path: string) => void
  onUploadFile: (fileName: string, contentBase64: string) => void
  onDownloadFile: (path: string) => void
  onCreateFile: (fileName: string, contentBase64: string) => void
  onCreateFolder: (folderName: string) => void
  onRenamePath: (path: string, newName: string) => void
  onDeletePaths: (paths: string[]) => void
}) {
  const [terminalCommand, setTerminalCommand] = useState('')
  const terminalPrompt = activeSession ? sessionPrompt(selectedAsset, activeSession) : ''
  const terminalOutput =
    activeSession?.status === '已连接' && activeMode === 'terminal'
      ? connectedTerminalText(selectedAsset, activeSession, terminalTranscript, commandState)
      : terminalText(selectedAsset)

  function submitTerminalCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const command = terminalCommand.trim()
    if (!command || !activeSession || activeMode !== 'terminal') return
    onExecuteSessionCommand(command)
    setTerminalCommand('')
  }

  if (activeSession?.status === '已连接' && activeMode === 'file') {
    return (
      <FileManager
        asset={selectedAsset}
        fileBrowser={fileBrowser}
        session={activeSession}
        onPathChange={onOpenFilePath}
        onUploadFile={onUploadFile}
        onDownloadFile={onDownloadFile}
        onCreateFile={onCreateFile}
        onCreateFolder={onCreateFolder}
        onRenamePath={onRenamePath}
        onDeletePaths={onDeletePaths}
      />
    )
  }

  return (
    <div className={`terminal-window ${activeSession?.status === '已连接' ? 'interactive' : ''}`} data-testid="ssh-terminal">
      <pre>{terminalOutput}</pre>
      {activeSession?.status === '已连接' && activeMode === 'terminal' && (
        <form className="terminal-input" onSubmit={submitTerminalCommand}>
          <span>{terminalPrompt}</span>
          <input
            aria-label="SSH 命令输入"
            autoComplete="off"
            placeholder="输入命令后回车"
            value={terminalCommand}
            onChange={(event) => setTerminalCommand(event.target.value)}
          />
          <button type="submit">执行</button>
        </form>
      )}
    </div>
  )
}

function FileManager({
  asset,
  fileBrowser,
  session,
  onPathChange,
  onUploadFile,
  onDownloadFile,
  onCreateFile,
  onCreateFolder,
  onRenamePath,
  onDeletePaths,
}: {
  asset: Asset
  fileBrowser: WorkbenchState['fileBrowser']
  session: ActiveConnectorSession
  onPathChange: (path: string) => void
  onUploadFile: (fileName: string, contentBase64: string) => void
  onDownloadFile: (path: string) => void
  onCreateFile: (fileName: string, contentBase64: string) => void
  onCreateFolder: (folderName: string) => void
  onRenamePath: (path: string, newName: string) => void
  onDeletePaths: (paths: string[]) => void
}) {
  const currentPath = fileBrowser.path || sessionDefaultPath(asset, session)
  const rows = fileBrowser.entries
  const pathParts = currentPath.split('/').filter(Boolean)
  const uploadInputRef = useRef<HTMLInputElement | null>(null)
  const lastDownloadKey = useRef('')
  const [selectionMode, setSelectionMode] = useState<'single' | 'multiple'>('single')
  const [selectedPaths, setSelectedPaths] = useState<string[]>([])
  const [operationForm, setOperationForm] = useState<{
    mode: 'create-file' | 'create-folder' | 'rename'
    name: string
    content: string
  } | null>(null)
  const selectedRows = rows.filter((row) => selectedPaths.includes(row.path))
  const selectedFile = selectedRows.length === 1 && selectedRows[0].type === '文件' ? selectedRows[0] : null
  const selectedCount = selectedRows.length

  useEffect(() => {
    const download = fileBrowser.lastDownload
    if (!download) return
    const key = `${download.path}:${download.contentBase64}`
    if (lastDownloadKey.current === key) return
    lastDownloadKey.current = key
    saveBase64Download(download.fileName, download.contentBase64)
  }, [fileBrowser.lastDownload])

  async function handleUploadFile(event: FormEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const contentBase64 = await fileToBase64(file)
    onUploadFile(file.name, contentBase64)
  }

  function handleSelectionModeChange(mode: 'single' | 'multiple') {
    setSelectionMode(mode)
    setSelectedPaths((current) => (mode === 'single' ? current.slice(0, 1) : current))
  }

  function toggleRowSelection(rowPath: string) {
    setSelectedPaths((current) => {
      if (selectionMode === 'single') return [rowPath]
      return current.includes(rowPath)
        ? current.filter((path) => path !== rowPath)
        : [...current, rowPath]
    })
  }

  function toggleAllRows() {
    if (selectionMode === 'single') {
      setSelectedPaths(rows[0] ? [rows[0].path] : [])
      return
    }
    setSelectedPaths((current) => (current.length === rows.length ? [] : rows.map((row) => row.path)))
  }

  function openOperation(mode: 'create-file' | 'create-folder' | 'rename') {
    const selected = selectedRows[0]
    setOperationForm({
      mode,
      name:
        mode === 'create-file'
          ? 'new-file.txt'
          : mode === 'create-folder'
            ? 'new-folder'
            : selected?.name ?? '',
      content: '',
    })
  }

  function submitOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!operationForm) return
    const name = operationForm.name.trim()
    if (!name) return

    if (operationForm.mode === 'create-file') {
      onCreateFile(name, textToBase64(operationForm.content))
      setSelectedPaths([])
    } else if (operationForm.mode === 'create-folder') {
      onCreateFolder(name)
      setSelectedPaths([])
    } else {
      const selected = selectedRows[0]
      if (!selected) return
      onRenamePath(selected.path, name)
      setSelectedPaths([])
    }
    setOperationForm(null)
  }

  function deleteSelectedRows() {
    const paths = selectedRows.map((row) => row.path)
    if (paths.length === 0) return
    if (!window.confirm(`确认删除选中的 ${paths.length} 项文件或文件夹？`)) return
    onDeletePaths(paths)
    setSelectedPaths([])
    setOperationForm(null)
  }

  return (
    <div className="file-manager" data-testid="sftp-file-manager">
      <div className="file-manager-head">
        <div>
          <strong>{session.gateway}</strong>
          <span>{sessionTarget(asset, session)} · {currentPath}</span>
        </div>
        <Badge tone="green">Web SFTP 已打开</Badge>
      </div>
      <div className="file-transfer-toolbar" aria-label={`${asset.name} SFTP 文件操作`}>
        <div className="segmented-control compact" aria-label="文件选择模式">
          <button
            className={selectionMode === 'single' ? 'active' : ''}
            type="button"
            onClick={() => handleSelectionModeChange('single')}
          >
            单选
          </button>
          <button
            className={selectionMode === 'multiple' ? 'active' : ''}
            type="button"
            onClick={() => handleSelectionModeChange('multiple')}
          >
            多选
          </button>
        </div>
        <button className="secondary-button" type="button" onClick={() => onPathChange(currentPath)}>
          <RefreshCcw size={15} /> 刷新
        </button>
        <button className="secondary-button" type="button" onClick={() => openOperation('create-file')}>
          <FilePlus size={15} /> 新增文件
        </button>
        <button className="secondary-button" type="button" onClick={() => openOperation('create-folder')}>
          <FolderPlus size={15} /> 新建文件夹
        </button>
        <button className="primary-button" type="button" onClick={() => uploadInputRef.current?.click()}>
          <UploadCloud size={15} /> 上传文件
        </button>
        <button
          className="secondary-button"
          disabled={!selectedFile}
          type="button"
          onClick={() => selectedFile && onDownloadFile(selectedFile.path)}
        >
          <FileArchive size={15} /> 下载选中文件
        </button>
        <button
          className="secondary-button"
          disabled={selectedCount !== 1}
          type="button"
          onClick={() => openOperation('rename')}
        >
          <Pencil size={15} /> 重命名
        </button>
        <button
          className="secondary-button danger"
          disabled={selectedCount === 0}
          type="button"
          onClick={deleteSelectedRows}
        >
          <Trash2 size={15} /> 删除
        </button>
        <input
          ref={uploadInputRef}
          aria-label="选择上传文件"
          className="visually-hidden"
          type="file"
          onChange={(event) => void handleUploadFile(event)}
        />
        <span className={`transfer-status ${fileBrowser.transferStatus}`}>
          {fileBrowser.transferMessage || (selectedCount > 0 ? `已选择 ${selectedCount} 项` : '当前目录支持新建、上传、下载、重命名和删除。')}
        </span>
      </div>
      {operationForm && (
        <form className="file-operation-panel" onSubmit={submitOperation}>
          <label>
            <span>{operationForm.mode === 'rename' ? '新名称' : operationForm.mode === 'create-file' ? '文件名' : '文件夹名'}</span>
            <input
              autoFocus
              value={operationForm.name}
              onChange={(event) => setOperationForm((current) => current ? { ...current, name: event.target.value } : current)}
            />
          </label>
          {operationForm.mode === 'create-file' && (
            <label>
              <span>文件内容</span>
              <textarea
                rows={3}
                value={operationForm.content}
                onChange={(event) => setOperationForm((current) => current ? { ...current, content: event.target.value } : current)}
              />
            </label>
          )}
          <div className="file-operation-actions">
            <button className="secondary-button" type="button" onClick={() => setOperationForm(null)}>
              <XCircle size={15} /> 取消
            </button>
            <button className="primary-button" type="submit">
              <CheckCircle2 size={15} /> 确认
            </button>
          </div>
        </form>
      )}
      {fileBrowser.status === 'failed' && (
        <div className="notice-small">
          <AlertTriangle size={16} />
          <span>{fileBrowser.error}</span>
          <Badge tone="red">读取失败</Badge>
        </div>
      )}
      <div className="file-breadcrumb">
        <button type="button" aria-label="打开根目录" onClick={() => onPathChange('/')}>/</button>
        {pathParts.map((part, index) => {
          const path = `/${pathParts.slice(0, index + 1).join('/')}`
          return (
            <button type="button" aria-label={`打开目录 ${path}`} key={path} onClick={() => onPathChange(path)}>
              {part}
            </button>
          )
        })}
      </div>
      <div className="file-table" role="table" aria-label={`${asset.name} 文件管理`}>
        <div className="file-row file-row-head" role="row">
          <span className="file-select-cell">
            <input
              aria-label="选择全部文件"
              checked={selectionMode === 'multiple' && rows.length > 0 && selectedCount === rows.length}
              disabled={rows.length === 0}
              type={selectionMode === 'multiple' ? 'checkbox' : 'radio'}
              onChange={toggleAllRows}
            />
          </span>
          <span>名称</span>
          <span>类型</span>
          <span>大小</span>
          <span>属主</span>
          <span>修改时间</span>
        </div>
        {rows.map((row) => {
          const selected = selectedPaths.includes(row.path)
          return (
          <div
            aria-selected={selected}
            className={selected ? 'file-row selected' : 'file-row'}
            key={row.path}
            role="row"
            tabIndex={0}
            onClick={() => toggleRowSelection(row.path)}
            onDoubleClick={() => row.type === '目录' && onPathChange(row.path)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && row.type === '目录') {
                onPathChange(row.path)
              } else if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault()
                toggleRowSelection(row.path)
              }
            }}
          >
            <span className="file-select-cell">
              <input
                aria-label={`选择 ${row.name}`}
                checked={selected}
                name="file-row-selection"
                type={selectionMode === 'single' ? 'radio' : 'checkbox'}
                onChange={() => toggleRowSelection(row.path)}
                onClick={(event) => event.stopPropagation()}
              />
            </span>
            <span>{row.type === '目录' ? '▸ ' : ''}{row.name}</span>
            <span>{row.type}</span>
            <span>{row.size}</span>
            <span>{row.owner}</span>
            <span>{row.modified}</span>
          </div>
          )
        })}
        {rows.length === 0 && fileBrowser.status !== 'failed' && (
          <div className="file-empty">当前目录为空或正在等待后端返回文件列表</div>
        )}
      </div>
    </div>
  )
}

async function fileToBase64(file: File) {
  const buffer = await file.arrayBuffer()
  let binary = ''
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

function textToBase64(value: string) {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

function replayFrameText(
  session: PamState['auditCenter']['recordingReplay'][number],
  event: PamState['auditCenter']['recordingReplay'][number]['events'][number],
  frameIndex: number,
  frameCount: number,
) {
  const header = [
    `JumpServer Luna Replay`,
    `Asset: ${session.assetName}`,
    `Session: ${session.sessionId}`,
    `Gateway: ${session.gateway}`,
    `Frame: ${frameIndex + 1}/${frameCount} · ${event.time} · ${event.type}`,
    '',
  ]

  const body = replayFrameBody(event)
  const footer = [
    '',
    `Integrity: ${event.hash.slice(0, 16)} · ${event.persisted ? 'persisted' : 'memory'}`,
  ]
  return [...header, ...body, ...footer].join('\n')
}

function replayFrameBody(event: PamState['auditCenter']['recordingReplay'][number]['events'][number]) {
  if (event.type.includes('命令')) {
    return [
      '$ command replay',
      event.detail,
      '$ stdout / stderr captured in audit evidence',
    ]
  }
  if (event.type.includes('文件')) {
    return [
      'KoKo Web SFTP',
      event.detail,
      'File operation evidence rendered from session manifest.',
    ]
  }
  return [
    'KoKo / Luna Web SSH',
    event.detail,
    'Secure session canvas restored from recording manifest.',
  ]
}

function saveBase64Download(fileName: string, contentBase64: string) {
  const binary = atob(contentBase64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function AuditCenter({
  auditCenter,
  dashboardTrend,
  auditStorage,
  recordingStorage,
  stateStorage,
  onReplaySession,
  onMonitorSession,
  onDisconnectSession,
}: {
  auditCenter: PamState['auditCenter']
  dashboardTrend: PamState['dashboardTrend']
  auditStorage: PamState['auditStorage']
  recordingStorage: PamState['recordingStorage']
  stateStorage: PamState['stateStorage']
  onReplaySession: (sessionId: string) => void
  onMonitorSession: (sessionId: string) => void
  onDisconnectSession: (sessionId: string) => void
}) {
  const [activeStream, setActiveStream] = useState<AuditStreamId>('operation')
  const [replayPlayer, setReplayPlayer] = useState<{
    sessionId: string
    frameIndex: number
    playing: boolean
  } | null>(null)
  const streamRows = auditStreamRows(auditCenter, activeStream)
  const selectedReplay =
    auditCenter.recordingReplay.find((session) => session.sessionId === auditCenter.selectedReplaySessionId) ??
    auditCenter.recordingReplay[0]
  const playerReplay =
    auditCenter.recordingReplay.find((session) => session.sessionId === replayPlayer?.sessionId) ??
    selectedReplay
  const playerEvents = useMemo(() => [...(playerReplay?.events ?? [])].reverse(), [playerReplay])
  const currentReplayFrame =
    playerEvents.length > 0
      ? playerEvents[Math.min(replayPlayer?.frameIndex ?? 0, playerEvents.length - 1)]
      : null

  useEffect(() => {
    if (!replayPlayer?.playing || playerEvents.length <= 1) return undefined
    const timer = window.setInterval(() => {
      setReplayPlayer((current) => {
        if (!current || current.sessionId !== replayPlayer.sessionId) return current
        const nextFrame = current.frameIndex + 1
        if (nextFrame >= playerEvents.length) {
          return {
            ...current,
            frameIndex: playerEvents.length - 1,
            playing: false,
          }
        }
        return {
          ...current,
          frameIndex: nextFrame,
        }
      })
    }, 900)
    return () => window.clearInterval(timer)
  }, [playerEvents.length, replayPlayer?.playing, replayPlayer?.sessionId])

  function startReplay(sessionId: string) {
    onReplaySession(sessionId)
    setReplayPlayer({
      sessionId,
      frameIndex: 0,
      playing: true,
    })
  }

  return (
    <div className="content-grid audit-center-view">
      <SectionIntro
        title="审计中心"
        description="覆盖登录日志、操作日志、改密日志、会话审计、命令审计、文件传输审计、录像回放和在线监控。"
        actions={<Badge tone="blue">生成时间 {auditCenter.generatedAt || '等待后端状态'}</Badge>}
      />
      <section className="panel wide audit-summary-panel">
        <PanelTitle title="审计覆盖矩阵" description="后端按审计类别聚合真实事件，前端不再显示静态计数。" />
        <div className="audit-summary-grid">
          {auditCenter.summary.map((item) => (
            <button
              className="audit-summary-card"
              key={item.id}
              type="button"
              onClick={() => {
                if (isAuditStreamId(item.id)) setActiveStream(item.id)
              }}
            >
              <span>
                <Badge tone={auditSummaryTone(item.status)}>{item.status}</Badge>
                {item.label}
              </span>
              <strong>{item.total}</strong>
              <small>{item.description}</small>
              <em>最新证据 {item.lastEvent}</em>
            </button>
          ))}
        </div>
      </section>
      <section className="panel wide">
        <PanelTitle title="会话趋势" description="实时会话、历史会话、命令和文件传输趋势。" />
        <ChartFrame height={260} width={760}>
          <LineChart data={dashboardTrend}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
            <XAxis dataKey="day" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} width={36} />
            <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid var(--border)' }} />
            <Line type="monotone" dataKey="sessions" name="会话" stroke="#f2b64d" strokeWidth={2} dot isAnimationActive={false} />
            <Line type="monotone" dataKey="commands" name="命令" stroke="var(--accent)" strokeWidth={2} dot isAnimationActive={false} />
          </LineChart>
        </ChartFrame>
      </section>
      <section className="panel wide audit-online-panel">
        <PanelTitle title="在线监控" description="当前连接会话、命令数、文件事件和强制断开都走后端审计动作。" />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>会话</th>
                <th>资产</th>
                <th>网关</th>
                <th>模式</th>
                <th>状态</th>
                <th>命令</th>
                <th>文件</th>
                <th>最近活动</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {auditCenter.onlineSessions.map((session) => (
                <tr key={session.sessionId}>
                  <td>{session.sessionId}</td>
                  <td>{session.assetName}</td>
                  <td>{session.gateway}</td>
                  <td>{session.mode === 'file' ? 'SFTP 文件' : '终端'}</td>
                  <td>
                    <Badge tone={session.status === '已连接' ? 'green' : 'amber'}>{session.status}</Badge>
                  </td>
                  <td>{session.commands}</td>
                  <td>{session.fileEvents}</td>
                  <td>{session.lastActivity}</td>
                  <td>
                    <div className="table-actions">
                      <button className="text-button" type="button" onClick={() => onMonitorSession(session.sessionId)}>
                        <Eye size={14} /> {session.monitored ? '监控中' : '监控'}
                      </button>
                      <button className="text-button danger" type="button" onClick={() => onDisconnectSession(session.sessionId)}>
                        <CircleSlash size={14} /> 断开
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {auditCenter.onlineSessions.length === 0 && (
                <tr>
                  <td colSpan={9}>暂无在线会话。连接资产后会出现在在线监控列表。</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="审计存储完整性" description="生产环境要求持久化、追加写入和哈希链校验。" />
        <div className="metric-list">
          <MetricLine label="存储状态" value={<Badge tone={auditStorage.risk === '审计链完整' ? 'green' : auditStorage.risk === '审计写入失败' ? 'red' : 'amber'}>{auditStorage.status}</Badge>} />
          <MetricLine label="生产风险" value={auditStorage.risk} />
          <MetricLine label="Sink" value={auditStorage.sink} />
          <MetricLine label="已持久化事件" value={auditStorage.persistedEvents} />
          <MetricLine label="最新哈希" value={auditStorage.lastHash.slice(0, 12)} />
          {auditStorage.lastError && <MetricLine label="错误" value={auditStorage.lastError} />}
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="会话录像证据" description="资产会话必须可持久化录像 manifest，否则连接 fail-closed。" />
        <div className="metric-list">
          <MetricLine label="录像状态" value={<Badge tone={recordingRiskTone(recordingStorage.risk)}>{recordingStorage.status}</Badge>} />
          <MetricLine label="生产风险" value={recordingStorage.risk} />
          <MetricLine label="Sink" value={recordingStorage.sink} />
          <MetricLine label="已记录事件" value={recordingStorage.recordedSessions} />
          <MetricLine label="最新会话" value={recordingStorage.lastSessionId || '-'} />
          <MetricLine label="最新哈希" value={recordingStorage.lastHash.slice(0, 12)} />
          {recordingStorage.lastError && <MetricLine label="错误" value={recordingStorage.lastError} />}
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="业务状态快照" description="ACL、RBAC、工单和品牌变更需要持久化快照，避免重启后权限漂移。" />
        <div className="metric-list">
          <MetricLine label="快照状态" value={<Badge tone={stateStorageRiskTone(stateStorage.risk)}>{stateStorage.status}</Badge>} />
          <MetricLine label="生产风险" value={stateStorage.risk} />
          <MetricLine label="Sink" value={stateStorage.sink} />
          <MetricLine label="版本" value={stateStorage.lastVersion} />
          <MetricLine label="已保存快照" value={stateStorage.persistedSnapshots} />
          <MetricLine label="最新哈希" value={stateStorage.lastHash.slice(0, 12)} />
          {stateStorage.lastError && <MetricLine label="错误" value={stateStorage.lastError} />}
        </div>
      </section>
      <section className="panel wide">
        <PanelTitle title="录像回放" description="按会话聚合连接、命令、文件列表和文件传输证据。" />
        <div className="replay-layout">
          <div className="replay-list">
            {auditCenter.recordingReplay.map((session) => (
              <button
                className={selectedReplay?.sessionId === session.sessionId ? 'replay-item active' : 'replay-item'}
                key={session.sessionId}
                type="button"
                onClick={() => onReplaySession(session.sessionId)}
              >
                <span>
                  <strong>{session.assetName}</strong>
                  <small>{session.sessionId} · {session.gateway}</small>
                </span>
                <Badge tone={session.replayable ? 'green' : 'amber'}>{session.status}</Badge>
              </button>
            ))}
            {auditCenter.recordingReplay.length === 0 && <p className="empty-state">暂无录像回放会话。</p>}
          </div>
          <article className="replay-detail">
            {selectedReplay ? (
              <>
                <div className="replay-detail-head">
                  <div>
                    <strong>{selectedReplay.assetName}</strong>
                    <span>{selectedReplay.sessionId} · {selectedReplay.eventCount} 条证据 · {selectedReplay.lastHash.slice(0, 12)}</span>
                  </div>
                  <button className="secondary-button" type="button" onClick={() => startReplay(selectedReplay.sessionId)}>
                    <Play size={16} /> 回放
                  </button>
                </div>
                {replayPlayer && playerReplay && currentReplayFrame && (
                  <section className="replay-player" role="region" aria-label="录像回放播放器">
                    <div className="replay-screen">
                      <div className="replay-screen-title">
                        <span>录像画面</span>
                        <Badge tone={currentReplayFrame.persisted ? 'green' : 'amber'}>
                          {currentReplayFrame.persisted ? '持久化证据' : '内存证据'}
                        </Badge>
                      </div>
                      <pre>{replayFrameText(playerReplay, currentReplayFrame, replayPlayer.frameIndex, playerEvents.length)}</pre>
                    </div>
                    <div className="replay-controls">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => setReplayPlayer((current) => current ? { ...current, playing: !current.playing } : current)}
                      >
                        <Play size={15} /> {replayPlayer.playing ? '暂停' : '播放'}
                      </button>
                      <input
                        aria-label="录像进度"
                        max={Math.max(playerEvents.length - 1, 0)}
                        min={0}
                        type="range"
                        value={Math.min(replayPlayer.frameIndex, Math.max(playerEvents.length - 1, 0))}
                        onChange={(event) => setReplayPlayer((current) => current ? {
                          ...current,
                          frameIndex: Number(event.target.value),
                          playing: false,
                        } : current)}
                      />
                      <span>{Math.min(replayPlayer.frameIndex + 1, playerEvents.length)} / {playerEvents.length}</span>
                    </div>
                  </section>
                )}
                <div className="replay-timeline">
                  {selectedReplay.events.map((event) => (
                    <div className="replay-event" key={`${event.hash}-${event.time}`}>
                      <Clock3 size={15} />
                      <span>{event.time}</span>
                      <strong>{event.type}</strong>
                      <p>{event.detail}</p>
                      <Badge tone={event.persisted ? 'green' : 'amber'}>{event.persisted ? '已持久化' : '内存证据'}</Badge>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="empty-state">选择会话后查看录像回放时间线。</p>
            )}
          </article>
        </div>
      </section>
      <section className="panel wide">
        <PanelTitle title="分类审计日志" description="登录、操作、改密、会话、命令和文件传输各自可独立审计。" />
        <div className="segmented-control audit-tabs" aria-label="审计类型">
          {([
            ['login', '登录日志'],
            ['operation', '操作日志'],
            ['password-change', '改密日志'],
            ['session', '会话审计'],
            ['command', '命令审计'],
            ['file-transfer', '文件传输'],
          ] as const).map(([id, label]) => (
            <button className={activeStream === id ? 'active' : ''} key={id} type="button" onClick={() => setActiveStream(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="audit-stream-table">
            <thead>
              {auditStreamHeader(activeStream)}
            </thead>
            <tbody>
              {streamRows.map((row) => auditStreamRow(activeStream, row))}
              {streamRows.length === 0 && (
                <tr>
                  <td colSpan={activeStream === 'command' ? 8 : 7}>暂无{auditStreamName(activeStream)}。</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function Integrations({
  providers,
  integrationTiles: integrationRows,
  adapters,
  auditStorage,
  recordingStorage,
  stateStorage,
  readinessReport,
  filter,
  query,
  selectedAdapterId,
  onFilterChange,
  onQueryChange,
  onSelectAdapter,
  onTestAdapter,
}: {
  providers: IdentityProvider[]
  integrationTiles: PamState['integrationTiles']
  adapters: PamState['adapters']
  auditStorage: PamState['auditStorage']
  recordingStorage: PamState['recordingStorage']
  stateStorage: PamState['stateStorage']
  readinessReport: ReadinessReport
  filter: AdapterFilter
  query: string
  selectedAdapterId: string
  onFilterChange: (filter: AdapterFilter) => void
  onQueryChange: (query: string) => void
  onSelectAdapter: (id: string) => void
  onTestAdapter: (id: string) => void
}) {
  const platformRiskCount = [
    auditStorage.risk,
    recordingStorage.risk,
    stateStorage.risk,
  ].filter((risk) => risk.includes('缺少') || risk.includes('失败')).length
  const productionRiskCount =
    adapters.filter((adapter) => adapter.risk === '缺少生产配置' || adapter.risk === '生产连接失败').length +
    platformRiskCount
  const configuredCount = adapters.filter((adapter) => adapter.configured).length
  const groups = buildIntegrationGroups(adapters, readinessReport)
  const filteredAdapters = filterAdapters(adapters, filter, query)
  const selectedAdapter = adapters.find((adapter) => adapter.id === selectedAdapterId) ?? filteredAdapters[0] ?? adapters[0]
  const healthyAdapters = adapters.filter((adapter) => adapter.risk === '生产连接正常' || adapter.risk === '本地 API').length

  return (
    <div className="content-grid integrations-view">
      <SectionIntro
        title="单点登录与企业集成"
        description="SSO、企业 IM、短信平台、邮箱、Vault、REST API、RemoteApp 应用目录和客户端连接统一在系统集成层管理。"
        actions={
          <div className="toolbar-actions">
            <Badge tone={readinessReport.ready ? 'green' : 'red'}>
              {readinessReport.ready ? '生产就绪' : `${readinessReport.blockers.length} 个阻断项`}
            </Badge>
            <button className="secondary-button" type="button" onClick={() => onTestAdapter(selectedAdapter?.id ?? 'rest-api')}>
              <RefreshCcw size={16} /> 探测当前适配器
            </button>
          </div>
        }
      />
      <section className="panel wide integration-hero">
        <PanelTitle title="企业接入态势" description="/api/readiness 作为流量接入门禁；阻断项必须闭环后才能进入生产流量。" />
        <div className="stat-row compact">
          <StatCard
            icon={<ShieldAlert />}
            label="门禁状态"
            value={<Badge tone={readinessReport.ready ? 'green' : 'red'}>{readinessReport.ready ? 'Ready' : 'Blocked'}</Badge>}
            delta={`检查时间 ${readinessReport.checkedAt}`}
            tone={readinessReport.ready ? 'green' : 'red'}
          />
          <StatCard
            icon={<AlertTriangle />}
            label="阻断项"
            value={readinessReport.blockers.length}
            delta="适配器 / 存储 / 生产探测"
            tone={readinessReport.blockers.length > 0 ? 'red' : 'green'}
          />
          <StatCard
            icon={<SlidersHorizontal />}
            label="配置完整"
            value={`${configuredCount}/${adapters.length}`}
            delta="环境变量完整的适配器"
            tone={configuredCount === adapters.length ? 'green' : 'amber'}
          />
          <StatCard
            icon={<AlertTriangle />}
            label="未闭合风险"
            value={productionRiskCount}
            delta="缺配置 / 连接失败 / 存储风险"
            tone={productionRiskCount > 0 ? 'red' : 'green'}
          />
          <StatCard
            icon={<CheckCircle2 />}
            label="健康适配器"
            value={`${healthyAdapters}/${adapters.length}`}
            delta="生产连接正常 / 本地 API"
            tone={healthyAdapters === adapters.length ? 'green' : 'amber'}
          />
        </div>
        <div className="integration-domain-grid">
          {groups.map((group) => (
            <article className={`domain-card ${group.status === '阻断' ? 'danger' : group.status === '正常' ? 'ready' : ''}`} key={group.id}>
              <div>
                <Badge tone={group.status === '正常' ? 'green' : group.status === '阻断' ? 'red' : 'amber'}>{group.status}</Badge>
                <strong>{group.title}</strong>
              </div>
              <p>{group.description}</p>
              <span>{group.ready}/{group.total} 就绪 · {group.risk} 风险</span>
            </article>
          ))}
        </div>
        <div className="checklist compact-list">
          {(readinessReport.blockers.length > 0 ? readinessReport.blockers.slice(0, 6) : [{
            id: 'ready',
            name: '生产门禁',
            risk: '无阻断项',
          }]).map((blocker) => (
            <span key={blocker.id}>
              {readinessReport.ready ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              {blocker.name}：{blocker.risk}
            </span>
          ))}
        </div>
      </section>

      <section className="panel integration-sidebar">
        <PanelTitle title="集成能力目录" description="按企业部署链路查看能力覆盖。" />
        <div className="integration-grid dense">
          {integrationRows.map((tile) => {
            const Icon = integrationTiles.find((item) => item.name === tile.name)?.icon ?? Database
            return (
              <article className="integration-card compact" key={tile.name}>
                <Icon size={20} />
                <div>
                  <h3>{tile.name}</h3>
                  <p>{tile.description}</p>
                </div>
                <Badge tone={tile.status === '已接入后端适配器' || tile.status === '适配器健康' ? 'green' : 'slate'}>
                  {tile.status}
                </Badge>
              </article>
            )
          })}
        </div>
      </section>

      <section className="panel integration-main">
        <PanelTitle title="后端适配器" description="真实基础设施通过后端适配器边界接入；健康检查结果会写入审计。" />
        <div className="adapter-toolbar">
          <div className="segmented-control" aria-label="适配器筛选">
            {([
              ['all', '全部'],
              ['risk', '风险'],
              ['ready', '就绪'],
            ] as const).map(([value, label]) => (
              <button
                className={filter === value ? 'active' : ''}
                key={value}
                type="button"
                onClick={() => onFilterChange(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="search-input-wrap inline-search">
            <Search size={16} />
            <input
              aria-label="筛选适配器"
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="搜索 SSO、Vault、协议连接器"
              value={query}
            />
          </div>
        </div>
        <div className="adapter-layout">
          <div className="adapter-list">
            {filteredAdapters.map((adapter) => (
              <button
                className={selectedAdapter?.id === adapter.id ? 'adapter-list-item active' : 'adapter-list-item'}
                key={adapter.id}
                type="button"
                onClick={() => onSelectAdapter(adapter.id)}
              >
                <span>
                  <strong>{adapter.name}</strong>
                  <small>{adapter.kind} · {adapter.endpoint}</small>
                </span>
                <Badge tone={adapterRiskTone(adapter.risk)}>{adapter.risk}</Badge>
              </button>
            ))}
            {filteredAdapters.length === 0 && <p className="empty-state">没有匹配的适配器</p>}
          </div>
          {selectedAdapter && (
            <article className="adapter-detail">
              <div className="adapter-detail-head">
                <div>
                  <strong>{selectedAdapter.name}</strong>
                  <span>{selectedAdapter.endpoint}</span>
                </div>
                <button className="secondary-button" type="button" onClick={() => onTestAdapter(selectedAdapter.id)}>
                  <RefreshCcw size={16} /> 立即探测
                </button>
              </div>
              <div className="metric-list">
                <MetricLine label="状态" value={<Badge tone={adapterStatusTone(selectedAdapter.status)}>{selectedAdapter.status}</Badge>} />
                <MetricLine label="生产风险" value={<Badge tone={adapterRiskTone(selectedAdapter.risk)}>{selectedAdapter.risk}</Badge>} />
                <MetricLine label="最近检查" value={selectedAdapter.lastChecked} />
                <MetricLine label="探测延迟" value={selectedAdapter.latencyMs === null ? '-' : `${selectedAdapter.latencyMs}ms`} />
              </div>
              <div className="capability-tags">
                {selectedAdapter.capabilities.map((capability) => (
                  <span key={capability}>{capability}</span>
                ))}
              </div>
              <div className="env-list">
                <strong>配置缺口</strong>
                {(selectedAdapter.missing.length > 0 ? selectedAdapter.missing : [selectedAdapter.lastError || '无缺失配置']).map((item) => (
                  <code key={item}>{item}</code>
                ))}
              </div>
            </article>
          )}
        </div>
        <details className="adapter-table-details">
          <summary>查看原始适配器表格</summary>
          <table>
            <thead>
              <tr>
                <th>适配器</th>
                <th>类型</th>
                <th>Endpoint</th>
                <th>能力</th>
                <th>状态</th>
                <th>风险</th>
                <th>缺失配置 / 错误</th>
                <th>最近检查</th>
                <th>延迟</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredAdapters.map((adapter) => (
                <tr key={adapter.id}>
                  <td>
                    <strong>{adapter.name}</strong>
                  </td>
                  <td>{adapter.kind}</td>
                  <td>{adapter.endpoint}</td>
                  <td>{adapter.capabilities.join(' / ')}</td>
                  <td>
                    <Badge tone={adapterStatusTone(adapter.status)}>{adapter.status}</Badge>
                  </td>
                  <td>
                    <Badge tone={adapterRiskTone(adapter.risk)}>{adapter.risk}</Badge>
                  </td>
                  <td>
                    <span>{adapter.missing.length > 0 ? adapter.missing.join(', ') : adapter.lastError || '-'}</span>
                  </td>
                  <td>{adapter.lastChecked}</td>
                  <td>{adapter.latencyMs === null ? '-' : `${adapter.latencyMs}ms`}</td>
                  <td>
                    <button className="text-button" type="button" onClick={() => onTestAdapter(adapter.id)}>
                      <RefreshCcw size={14} /> 测试
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
      <section className="panel">
        <PanelTitle title="SSO Provider" description="当前已启用的企业身份源。" />
        <div className="provider-list">
          {providers
            .filter((provider) => provider.type === 'SSO' || provider.type === 'Social')
            .map((provider) => (
              <div className="provider-row" key={provider.id}>
                <UserCheck size={18} />
                <div>
                  <strong>{provider.name}</strong>
                  <span>{provider.description}</span>
                </div>
                <Badge tone={provider.status === 'enabled' ? 'green' : 'slate'}>{providerStatusText[provider.status]}</Badge>
              </div>
            ))}
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="部署与支持" description="主备、HA 集群、Kubernetes 部署和 SLA 支持入口。" />
        <div className="checklist">
          {['Active-Standby', 'HA Cluster', 'K8S 部署', '短信通知', '专属 SLA'].map((item) => (
            <span key={item}>
              <CheckCircle2 size={16} /> {item}
            </span>
          ))}
        </div>
      </section>
    </div>
  )
}

function adapterStatusTone(status: PamState['adapters'][number]['status']): Tone {
  if (status === '已连接') return 'green'
  if (status === '连接失败') return 'red'
  if (status === '配置就绪') return 'blue'
  return 'amber'
}

function adapterRiskTone(risk: PamState['adapters'][number]['risk']): Tone {
  if (risk === '生产连接正常' || risk === '本地 API') return 'green'
  if (risk === '生产连接失败' || risk === '缺少生产配置') return 'red'
  return 'amber'
}

function recordingRiskTone(risk: PamState['recordingStorage']['risk']): Tone {
  if (risk === '会话证据完整') return 'green'
  if (risk === '录像写入失败') return 'red'
  return 'amber'
}

function stateStorageRiskTone(risk: PamState['stateStorage']['risk']): Tone {
  if (risk === '状态快照完整') return 'green'
  if (risk === '状态快照写入失败' || risk === '状态快照校验失败') return 'red'
  return 'amber'
}

function formatByteSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function isAuditStreamId(id: PamState['auditCenter']['summary'][number]['id']): id is AuditStreamId {
  return id === 'login' || id === 'operation' || id === 'password-change' || id === 'session' || id === 'command' || id === 'file-transfer'
}

function auditSummaryTone(status: PamState['auditCenter']['summary'][number]['status']): Tone {
  if (status === '正常') return 'green'
  if (status === '风险') return 'red'
  return 'amber'
}

type AuditStreamRow =
  | PamState['auditCenter']['loginLogs'][number]
  | PamState['auditCenter']['operationLogs'][number]
  | PamState['auditCenter']['passwordChangeLogs'][number]
  | PamState['auditCenter']['sessionAudits'][number]
  | PamState['auditCenter']['commandAudits'][number]
  | PamState['auditCenter']['fileTransferAudits'][number]

function auditStreamRows(auditCenter: PamState['auditCenter'], stream: AuditStreamId): AuditStreamRow[] {
  if (stream === 'login') return auditCenter.loginLogs
  if (stream === 'operation') return auditCenter.operationLogs
  if (stream === 'password-change') return auditCenter.passwordChangeLogs
  if (stream === 'session') return auditCenter.sessionAudits
  if (stream === 'command') return auditCenter.commandAudits
  return auditCenter.fileTransferAudits
}

function auditStreamName(stream: AuditStreamId) {
  if (stream === 'login') return '登录日志'
  if (stream === 'operation') return '操作日志'
  if (stream === 'password-change') return '改密日志'
  if (stream === 'session') return '会话审计'
  if (stream === 'command') return '命令审计'
  return '文件传输审计'
}

function auditStreamHeader(stream: AuditStreamId) {
  if (stream === 'command') {
    return (
      <tr>
        <th>时间</th>
        <th>会话</th>
        <th>资产</th>
        <th>用户</th>
        <th>命令</th>
        <th>退出码</th>
        <th>哈希</th>
        <th>状态</th>
      </tr>
    )
  }
  if (stream === 'file-transfer') {
    return (
      <tr>
        <th>时间</th>
        <th>会话</th>
        <th>资产</th>
        <th>方向</th>
        <th>路径</th>
        <th>大小</th>
        <th>状态</th>
      </tr>
    )
  }
  if (stream === 'session') {
    return (
      <tr>
        <th>开始时间</th>
        <th>会话</th>
        <th>资产</th>
        <th>网关</th>
        <th>协议</th>
        <th>哈希</th>
        <th>状态</th>
      </tr>
    )
  }
  return (
    <tr>
      <th>时间</th>
      <th>用户</th>
      <th>操作</th>
      <th>目标</th>
      <th>结果</th>
      <th>哈希</th>
      <th>状态</th>
    </tr>
  )
}

function auditStreamRow(stream: AuditStreamId, row: AuditStreamRow) {
  if (stream === 'command' && 'command' in row) {
    return (
      <tr key={row.id}>
        <td>{row.recordedAt}</td>
        <td>{row.sessionId}</td>
        <td>{row.assetName}</td>
        <td>{row.user}</td>
        <td><code>{row.command}</code></td>
        <td>{row.exitCode ?? '-'}</td>
        <td>{row.hash.slice(0, 12)}</td>
        <td><Badge tone={row.persisted ? 'green' : 'amber'}>{row.persisted ? '已持久化' : '内存证据'}</Badge></td>
      </tr>
    )
  }
  if (stream === 'file-transfer' && 'direction' in row) {
    return (
      <tr key={row.id}>
        <td>{row.recordedAt}</td>
        <td>{row.sessionId}</td>
        <td>{row.assetName}</td>
        <td>{row.direction === 'upload' ? '上传' : '下载'}</td>
        <td>{row.path}</td>
        <td>{formatByteSize(row.size)}</td>
        <td><Badge tone={row.persisted ? 'green' : 'amber'}>{row.persisted ? '已持久化' : '内存证据'}</Badge></td>
      </tr>
    )
  }
  if (stream === 'session' && 'gateway' in row) {
    return (
      <tr key={row.id}>
        <td>{row.startedAt}</td>
        <td>{row.sessionId}</td>
        <td>{row.assetName}</td>
        <td>{row.gateway}</td>
        <td>{row.protocol}</td>
        <td>{row.hash.slice(0, 12)}</td>
        <td><Badge tone={row.persisted ? 'green' : 'amber'}>{row.status}</Badge></td>
      </tr>
    )
  }
  if ('action' in row) {
    return (
      <tr key={row.id}>
        <td>{row.time}</td>
        <td>{row.user}</td>
        <td>{row.action}</td>
        <td>{row.target}</td>
        <td><Badge tone={auditResultTone(row.result)}>{row.result}</Badge></td>
        <td>{row.hash.slice(0, 12)}</td>
        <td><Badge tone={row.persisted ? 'green' : 'amber'}>{row.persisted ? '已持久化' : '内存事件'}</Badge></td>
      </tr>
    )
  }
  return null
}

function auditResultTone(result: string): Tone {
  if (result === '成功' || result === '生产连接正常') return 'green'
  if (result === '运行中' || result === '审批中') return 'blue'
  if (result.includes('失败') || result.includes('拒绝') || result.includes('未就绪') || result.includes('不存在')) return 'red'
  return 'amber'
}

function secretDeniedText(reason: WorkbenchState['lastSecretRequest']['reason']) {
  if (reason === 'VAULT_NOT_READY') return '后端拒绝：Vault 未就绪'
  if (reason === 'VAULT_SECRET_READ_FAILED') return '后端拒绝：Vault 密文读取失败'
  if (reason === 'MFA_REQUIRED') return '后端拒绝：需要先完成 MFA'
  return '后端拒绝：生产边界未满足'
}

function mfaAttemptTone(status: WorkbenchState['lastMfaAttempt']['status']): Tone {
  if (status === 'verified') return 'green'
  if (status === 'denied') return 'red'
  return 'slate'
}

function mfaAttemptText(attempt: WorkbenchState['lastMfaAttempt']) {
  if (attempt.reason === 'MFA_OK') return `MFA 通过：${attempt.method}`
  if (attempt.reason === 'MFA_ADAPTER_NOT_READY') return 'MFA 适配器未就绪'
  if (attempt.reason === 'MFA_CHALLENGE_FAILED') return 'MFA 验证失败'
  return 'MFA 待验证'
}

function ssoAttemptTone(status: PamState['auth']['lastSsoAttempt']['status']): Tone {
  if (status === 'authenticated') return 'green'
  if (status === 'denied') return 'red'
  return 'slate'
}

function ssoAttemptText(attempt: PamState['auth']['lastSsoAttempt']) {
  if (attempt.reason === 'SSO_OK') return `SSO 已认证：${attempt.user}`
  if (attempt.reason === 'SSO_ADAPTER_NOT_READY') return 'SSO 适配器未就绪'
  if (attempt.reason === 'SSO_CALLBACK_FAILED') return 'SSO 回调验证失败'
  return 'SSO 待验证'
}

function Appearance({
  appearance,
  onAppearanceChange,
}: {
  appearance: AppearanceState
  onAppearanceChange: (appearance: AppearanceState) => void
}) {
  const presets = buildThemePresets()
  const checklist = buildAppearanceChecklist(appearance)

  function applyPreset(preset: ThemePreset) {
    onAppearanceChange({
      brandName: preset.brandName,
      accentColor: preset.accentColor,
      themeMode: preset.themeMode,
    })
  }

  return (
    <div className="content-grid appearance-view">
      <SectionIntro
        title="自定义 LOGO 与主题"
        description="企业版品牌化能力：自定义产品名、LOGO、主题色、明暗主题和登录页文案。"
        actions={
          <div className="toolbar-actions">
            <Badge tone={checklist.every((item) => item.ready) ? 'green' : 'amber'}>
              {checklist.every((item) => item.ready) ? '可发布' : '待完善'}
            </Badge>
            <button className="secondary-button" type="button" onClick={() => applyPreset(presets[0])}>
              恢复默认
            </button>
          </div>
        }
      />
      <section className="panel brand-control-panel">
        <PanelTitle title="品牌控制台" description="修改后立即作用于左上角品牌、管理端预览和登录页预览。" />
        <div className="form-stack">
          <label>
            产品名称
            <input
              value={appearance.brandName}
              onChange={(event) => onAppearanceChange({ ...appearance, brandName: event.target.value })}
            />
          </label>
          <label>
            LOGO 样式
            <div className="logo-picker" aria-label="LOGO 样式">
              {['立方体', '盾牌', '六边形'].map((item) => (
                <button className={item === '盾牌' ? 'active' : ''} key={item} type="button">
                  <ShieldCheck size={16} /> {item}
                </button>
              ))}
            </div>
          </label>
          <label>
            主题色
            <input
              type="color"
              value={appearance.accentColor}
              onChange={(event) => onAppearanceChange({ ...appearance, accentColor: event.target.value })}
            />
          </label>
          <div className="color-swatches" aria-label="主题色预设">
            {presets.map((preset) => (
              <button
                aria-label={preset.name}
                key={preset.name}
                style={{ backgroundColor: preset.accentColor }}
                type="button"
                onClick={() => onAppearanceChange({ ...appearance, accentColor: preset.accentColor })}
              />
            ))}
          </div>
          <label>
            主题模式
            <div className="segmented-control">
              {([
                ['light', '浅色'],
                ['dark', '深色'],
              ] as const).map(([mode, label]) => (
                <button
                  className={appearance.themeMode === mode ? 'active' : ''}
                  key={mode}
                  type="button"
                  onClick={() => onAppearanceChange({ ...appearance, themeMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          </label>
          <div className="theme-preset-grid">
            {presets.map((preset) => (
              <button className="theme-preset" key={preset.name} type="button" onClick={() => applyPreset(preset)}>
                <span style={{ background: preset.accentColor }} />
                <strong>{preset.name}</strong>
                <small>{preset.brandName} · {preset.themeMode === 'dark' ? '深色' : '浅色'}</small>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="panel wide brand-preview-panel">
        <PanelTitle title="管理端预览" description="品牌化预览遵循 JumpServer 管理端的窄侧边栏、顶部状态栏和表格密度。" />
        <div className={`brand-preview rich ${appearance.themeMode}`}>
          <aside>
            <div className="preview-brand">
              <span className="brand-mark" style={{ background: appearance.accentColor }}>
                <ShieldCheck size={18} />
              </span>
              <strong>{appearance.brandName}</strong>
            </div>
            <span className="active">仪表盘</span>
            <span>资产管理</span>
            <span>账号自动化</span>
            <span>审计中心</span>
          </aside>
          <main>
            <div className="preview-top">
              <strong>控制台 / 仪表盘</strong>
              <Badge tone="green">在线</Badge>
            </div>
            <div className="preview-cards">
              <span />
              <span />
              <span />
            </div>
            <div className="preview-table">
              <span />
              <span />
              <span />
              <span />
            </div>
          </main>
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="登录页预览" description="面向企业用户的登录入口、合规提示和 MFA 引导。" />
        <div className={`login-preview ${appearance.themeMode}`}>
          <div className="login-preview-card">
            <span className="brand-mark" style={{ background: appearance.accentColor }}>
              <ShieldCheck size={18} />
            </span>
            <strong>{appearance.brandName}</strong>
            <p>企业身份登录 · MFA 二次认证</p>
            <button className="primary-button" type="button">SSO 登录</button>
          </div>
        </div>
      </section>
      <section className="panel">
        <PanelTitle title="发布检查" description="发布前检查品牌名称、主题色和主题模式是否完整。" />
        <div className="publish-checklist">
          {checklist.map((item) => (
            <div className="publish-check-item" key={item.title}>
              {item.ready ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              <span>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </span>
              <Badge tone={item.ready ? 'green' : 'amber'}>{item.ready ? '通过' : '待完善'}</Badge>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function AssetTable({ assets: rows, compact }: { assets: Asset[]; compact: boolean }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>名称</th>
            <th>地址</th>
            <th>平台</th>
            <th>类型</th>
            {!compact && <th>组织</th>}
            <th>账号</th>
            <th>连接性</th>
            {!compact && <th>风险</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((asset) => (
            <tr key={asset.id}>
              <td>
                <strong>{asset.name}</strong>
              </td>
              <td>{asset.address}</td>
              <td>{asset.platform}</td>
              <td>{asset.category}</td>
              {!compact && <td>{asset.org}</td>}
              <td>{asset.accounts}</td>
              <td>
                <Badge tone={statusTone[asset.connectivity]}>{asset.connectivity}</Badge>
              </td>
              {!compact && (
                <td>
                  <Badge tone={asset.risk === '高' ? 'red' : asset.risk === '中' ? 'amber' : 'green'}>{asset.risk}</Badge>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AssetTree({
  assets,
  selectedId,
  onSelect,
  onOpen,
}: {
  assets: Asset[]
  selectedId: string
  onSelect: (id: string) => void
  onOpen?: (id: string) => void
}) {
  const grouped = useMemo(() => buildRemoteAssetGroups(assets), [assets])

  return (
    <div className="asset-tree">
      {grouped.map((group) => (
        <div key={group.category}>
          <strong>{group.label}</strong>
          {group.assets.map((asset) => (
            <button
              key={asset.id}
              className={selectedId === asset.id ? 'tree-item selected' : 'tree-item'}
              type="button"
              onClick={() => onSelect(asset.id)}
              onDoubleClick={() => onOpen?.(asset.id)}
            >
              {asset.name}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

function TreePreview() {
  return (
    <div className="asset-tree preview">
      <div>
        <strong>All types (6)</strong>
        <span>Host / Linux (1)</span>
        <span>Host / Windows (1)</span>
        <span>Database (2)</span>
        <span>Kubernetes (1)</span>
        <span>RemoteApp (1)</span>
      </div>
      <div>
        <strong>Cloud (3)</strong>
        <span>Public cloud</span>
        <span>Private cloud</span>
        <span>Kubernetes</span>
      </div>
    </div>
  )
}

function FeatureCard({
  title,
  description,
  meta,
  badge,
  tone,
  enabled,
  onToggle,
}: {
  title: string
  description: string
  meta: string
  badge: string
  tone: Tone
  enabled: boolean
  onToggle: () => void
}) {
  return (
    <article className="feature-card">
      <div>
        <Badge tone={tone}>{badge}</Badge>
        <button className={enabled ? 'switch on' : 'switch'} type="button" onClick={onToggle}>
          <span />
        </button>
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      <small>{meta}</small>
    </article>
  )
}

function SettingRow({ title, text, enabled = false }: { title: string; text: string; enabled?: boolean }) {
  return (
    <div className="setting-row">
      {enabled ? <CheckCircle2 size={18} /> : <Clock3 size={18} />}
      <div>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      <Badge tone={enabled ? 'green' : 'slate'}>{enabled ? '已启用' : '规划中'}</Badge>
    </div>
  )
}

function TimelineItem({ title, detail, tone }: { title: string; detail: string; tone: Tone }) {
  return (
    <div className="timeline-item">
      <i className={`dot ${tone}`} />
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
    </div>
  )
}

function SectionIntro({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <section className="section-intro">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {actions && <div className="intro-actions">{actions}</div>}
    </section>
  )
}

function PanelTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="panel-title">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, delta, tone }: { icon: ReactNode; label: string; value: ReactNode; delta: string; tone: Tone }) {
  return (
    <article className={`stat-card ${tone}`}>
      <span className="stat-icon">{icon}</span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        <small>{delta}</small>
      </div>
    </article>
  )
}

function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

function Progress({ value }: { value: number }) {
  return (
    <div className="progress">
      <span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  )
}

function MetricLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="metric-line">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function ChartFrame({ height, width, children }: { height: number; width: number; children: ReactNode }) {
  return (
    <div className="chart-frame" style={{ height }}>
      {cloneElement(children as ReactElement<{ width?: number; height?: number }>, { width, height })}
    </div>
  )
}

function remoteAccountLabel(asset: Asset, protocol: RemoteProtocol | undefined) {
  if (protocol === 'RDP' || protocol === 'VNC') return `${protocol} 账号`
  if (protocol === 'Database') return `${asset.platform} 账号`
  if (protocol === 'Kubernetes') return 'Kubernetes ServiceAccount'
  if (protocol === 'RemoteApp') return 'RemoteApp 应用账号'
  if (protocol === 'SSH' || protocol === 'SFTP') return asset.platform === 'Windows' ? 'SSH 密码(administrator)' : 'SSH 密码(root)'
  return '资产账号'
}

function remoteProtocolConnectionHint(protocol: RemoteProtocol) {
  if (protocol === 'RDP' || protocol === 'VNC') return '通过 Lion Web GUI 打开远程桌面'
  if (protocol === 'SFTP') return '通过 KoKo Web SFTP 打开文件管理'
  if (protocol === 'SSH') return '通过 KoKo / Luna Web SSH 打开终端'
  if (protocol === 'Database') return '通过 Chen Database Proxy 打开数据库入口'
  if (protocol === 'Kubernetes') return '通过 KoKo Kubernetes Proxy 打开集群入口'
  return '通过 Tinker RemoteApp Connector 打开远程应用'
}

function remoteProtocolSurface(protocol: RemoteProtocol) {
  if (protocol === 'RDP' || protocol === 'VNC') return '远程桌面画布'
  if (protocol === 'SFTP') return '远程文件管理'
  if (protocol === 'SSH') return '远程终端'
  if (protocol === 'Database') return '数据库会话'
  if (protocol === 'Kubernetes') return 'Kubernetes 控制台'
  return 'RemoteApp 窗口'
}

function remoteConnectorSummary(session: PamState['remoteWorkspace']['sessions'][number]) {
  return `${session.connectorKind} · ${session.protocol}`
}

function remoteActivityDisplayTitle(
  activity: PamState['remoteWorkspace']['activities'][number],
  protocol: RemoteProtocol,
) {
  return remoteActivityLabel(activity.title) || remoteProtocolSurface(protocol)
}

function remoteCapabilityLabels(capabilities: PamState['remoteWorkspace']['protocolCapabilities'][RemoteProtocol] | undefined) {
  if (!capabilities) return ['录像', '水印']
  return [
    capabilities.terminal ? '终端' : '',
    capabilities.file ? '文件' : '',
    capabilities.desktop ? '桌面' : '',
    capabilities.kubernetes ? 'Kubernetes' : '',
    capabilities.database ? '数据库' : '',
    capabilities.remoteApp ? 'RemoteApp' : '',
    capabilities.recording ? '录像' : '',
    capabilities.watermark ? '水印' : '',
  ].filter(Boolean)
}

function sessionOptionLabels(options: WorkbenchSessionOptions) {
  return [
    `会话录像：${options.recording ? '开启' : '关闭'}`,
    `命令复核：${options.commandReview ? '开启' : '关闭'}`,
    `屏幕水印：${options.watermark ? '开启' : '关闭'}`,
  ]
}

function remoteWorkspacePreviewText(
  session: PamState['remoteWorkspace']['sessions'][number],
  capabilityLabels: string[],
  optionLabels: string[],
) {
  return [
    `Session: ${session.sessionId}`,
    `Asset: ${session.assetName} (${session.assetAddress})`,
    `Protocol: ${remoteProtocolLabel(session.protocol)}`,
    `Gateway: ${session.gateway}`,
    `Connector: ${session.connectorKind}`,
    `Capabilities: ${capabilityLabels.join(' / ') || '基础连接'}`,
    `Options: ${optionLabels.join(' / ')}`,
    '',
    `${remoteProtocolSurface(session.protocol)} 已建立。协议具体画面将在后续任务接入。`,
  ].join('\n')
}

function connectorSessionMode(session: ActiveConnectorSession) {
  return session.mode ?? (session.gateway.includes('SFTP') ? 'file' : 'terminal')
}

function sessionTarget(asset: Asset, session: ActiveConnectorSession) {
  const separator = session.message.lastIndexOf('：')
  if (separator >= 0) return session.message.slice(separator + 1)
  return asset.category === 'SSH' ? `root@${asset.address}` : asset.address
}

function sessionUsername(asset: Asset, session: ActiveConnectorSession) {
  const target = sessionTarget(asset, session)
  if (target.includes('@')) return target.split('@')[0]
  return asset.category === 'SSH' ? 'root' : 'jumpserver'
}

function sessionPrompt(asset: Asset, session: ActiveConnectorSession) {
  const target = sessionTarget(asset, session)
  if (asset.category === 'SSH') return `${target}:~$`
  if (asset.category === 'Database') return `${asset.name}>`
  if (asset.category === 'Kubernetes') return 'Kubernetes#'
  return `${asset.name}>`
}

function connectedTerminalText(
  asset: Asset,
  session: ActiveConnectorSession,
  transcript: string[],
  commandState: WorkbenchState['commandState'],
) {
  if (transcript.length > 0) return transcript.join('\n')
  const target = sessionTarget(asset, session)
  const base = [
    `Connecting to ${target}`,
    `${session.gateway} session ${session.sessionId} established.`,
    `Recording manifest: active · Command review: ${commandState}`,
    `${sessionPrompt(asset, session)} pwd`,
    asset.category === 'SSH' ? `/home/${sessionUsername(asset, session)}` : '/',
    `${sessionPrompt(asset, session)} whoami`,
    sessionUsername(asset, session),
  ]
  return base.join('\n')
}

function sessionDefaultPath(asset: Asset, session: ActiveConnectorSession) {
  if (asset.category === 'SSH') return `/home/${sessionUsername(asset, session)}`
  if (asset.category === 'Database') return '/database/export'
  if (asset.category === 'Kubernetes') return '/kubernetes/manifests'
  return '/'
}

function terminalText(asset: Asset) {
  if (asset.category === 'RDP') {
    return `Windows ${asset.name}\n> Opening secure RDP session through web gateway\n> Watermark: Administrator / ${asset.name}\n> Clipboard policy: audit enabled\n> File transfer: controlled`
  }
  if (asset.category === 'Database') {
    return `Database Explorer: ${asset.name}\npostgres=> select table_schema, table_name from information_schema.tables limit 5;\n public | assets\n public | accounts\n audit  | session_commands\n\nQuery executed, 5 rows returned. Data masking: phone, salary_*`
  }
  if (asset.category === 'Kubernetes') {
    return `Kubernetes# kubectl get pods -n kube-system\ncoredns-598c94845b   1/1 Running\nkube-apiserver        1/1 Running\nmetrics-server        1/1 Running\n\nKubernetes# kubectl describe pod coredns -n kube-system`
  }
  if (asset.category === 'RemoteApp') {
    return `RemoteApp: ${asset.name}\nApplication provider connected.\nLaunching isolated application session...\nDatabase client policy: command and file audit enabled.`
  }
  return `Connecting to root@${asset.address}\nWelcome to Ubuntu 22.04.2 LTS\nLast login: Thu May 7 18:12:04 2026 from 192.168.20.22\nroot@localhost:~# pwd\n/root\nroot@localhost:~# rm -rf /tmp/build-cache\nCommand matched review rule: high risk command. Waiting for approval.`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function BuildingIcon() {
  return <SlidersHorizontal size={15} />
}

function UsersRoundIcon() {
  return <UserCheck />
}

function BriefcaseIcon() {
  return <ShieldAlert />
}

const groupedNavItems = navItems.reduce<Array<[string, typeof navItems]>>((groups, item) => {
  const current = groups.find(([group]) => group === item.group)
  if (current) {
    current[1].push(item)
  } else {
    groups.push([item.group, [item]])
  }
  return groups
}, [])

export default App
