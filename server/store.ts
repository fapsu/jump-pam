import {
  accessRules,
  accountRisk,
  accountTasks,
  assetTypeShare,
  assets,
  auditLogs,
  dashboardTrend,
  identityProviders,
  integrationTiles,
  organizations,
  roles,
  syncProviders,
  tickets,
  type AccessRule,
  type AccountTask,
  type Asset,
  type IdentityProvider,
  type Role,
  type Ticket,
} from '../src/data'
import {
  createLocalAccountAutomationWorker,
  type AccountAutomationWorker,
} from './accounts'
import {
  applyAuditWrite,
  createAuditEvent,
  createAuditStorageState,
  createFileAuditSink,
  type AuditEvent,
  type AuditSink,
  type AuditStorageState,
} from './audit'
import { buildAuditCenterView, createEmptyAuditCenterView, type AuditCenterView } from './audit-center'
import { createAdapterCatalog, probeAdapter, type AdapterStatus } from './adapters'
import { createProductionMfaVerifier, type MfaMethod, type MfaVerifier } from './mfa'
import { evaluateAssetConnectionPolicy, evaluateCommandPolicy, type PolicyDecision } from './policy'
import {
  applyRecordingWrite,
  createFileRecordingSink,
  createRecordingStorageState,
  createSessionCommandRecording,
  createSessionFileListRecording,
  createSessionFileTransferRecording,
  createSessionManifest,
  type RecordingSink,
  type RecordingStorageState,
  type SessionRecordingRecord,
} from './recording'
import {
  activateRemoteSession,
  appendRemoteActivity,
  closeRemoteSession,
  createDefaultRemoteWorkspaceState,
  getProtocolGateway,
  normalizeRemoteWorkspace,
  openRemoteSession,
  type RemoteActivity,
  type RemoteConnectorKind,
  type RemoteProtocol,
  type RemoteWorkspaceState,
} from './remote-workspace'
import {
  applyStateSnapshotWrite,
  createFileStateSink,
  createStateSnapshot,
  createStateStorageState,
  loadStateSnapshot,
  type StateSink,
  type StateStorageState,
} from './state-persistence'
import { createVaultSecretClient, type SecretVaultClient } from './secrets'
import { readConfiguredSshBinding } from './ssh-config'
import {
  createLocalSshProbe,
  createLocalSshSessionBridge,
  type SshAssetBinding,
  type SshFileEntry,
  type SshProbe,
  type SshSessionBridge,
} from './ssh'
import { createProductionOidcVerifier, type SsoProvider, type SsoVerifier } from './sso'

export type AppearanceState = {
  brandName: string
  accentColor: string
  themeMode: 'light' | 'dark'
}

export type SecretAccessKind = 'backup' | 'application' | 'rotation'
type FileOperationAction = '上传文件' | '下载文件' | '新建文件' | '新建文件夹' | '重命名文件' | '删除文件'
type RemoteWorkspaceActivityAction =
  | 'desktop-window-switch'
  | 'desktop-resolution'
  | 'kubectl-get-pods'
  | 'kubectl-describe-pod'
  | 'db-select'
  | 'db-dangerous-sql'
  | 'remote-app-window'

type RemoteActivitySpec = {
  type: RemoteActivity['type']
  title: string
  detail: string
  auditAction: string
  result: string
  protocols: RemoteProtocol[]
}

export type SecretAccessRequest = {
  status: 'idle' | 'denied' | 'granted'
  reason: 'WAITING' | 'MFA_REQUIRED' | 'VAULT_NOT_READY' | 'VAULT_SECRET_READ_FAILED' | 'MFA_OK'
  maskedSecret: string
  requestedAt: string
}

export type MfaAttempt = {
  status: 'idle' | 'denied' | 'verified'
  reason: 'WAITING' | 'MFA_ADAPTER_NOT_READY' | 'MFA_CHALLENGE_FAILED' | 'MFA_OK'
  method: MfaMethod | 'none'
  checkedAt: string
}

export type SsoAttempt = {
  status: 'idle' | 'denied' | 'authenticated'
  reason: 'WAITING' | 'SSO_ADAPTER_NOT_READY' | 'SSO_CALLBACK_FAILED' | 'SSO_OK'
  provider: SsoProvider | 'none'
  user: string
  checkedAt: string
}

export type AuthState = {
  currentUser: string
  lastSsoAttempt: SsoAttempt
}

export type ConnectorSession = {
  sessionId: string
  assetId: string
  protocol: Asset['category']
  mode: 'terminal' | 'file'
  status: '已连接' | '等待审批' | '连接失败'
  gateway: string
  startedAt: string
  message: string
}

export type RemoteFileEntry = {
  name: string
  path: string
  type: '目录' | '文件'
  size: string
  owner: string
  modified: string
}

export type FileBrowserState = {
  path: string
  entries: RemoteFileEntry[]
  status: 'idle' | 'loaded' | 'failed'
  error: string
  transferStatus: 'idle' | 'uploading' | 'downloading' | 'success' | 'failed'
  transferMessage: string
  lastDownload: {
    path: string
    fileName: string
    size: number
    contentBase64: string
  } | null
}

export type WorkbenchState = {
  selectedAssetId: string
  commandState: '待复核' | '已放行' | '已拒绝'
  mfaVerified: boolean
  lastMfaAttempt: MfaAttempt
  syncStatus: string
  lastSecretRequest: SecretAccessRequest
  policyDecision: PolicyDecision | null
  connectorSession: ConnectorSession | null
  terminalTranscript: string[]
  fileBrowser: FileBrowserState
}

export type PamState = {
  organizations: typeof organizations
  assets: Asset[]
  identityProviders: IdentityProvider[]
  accessRules: AccessRule[]
  accountTasks: AccountTask[]
  tickets: Ticket[]
  roles: Role[]
  dashboardTrend: typeof dashboardTrend
  accountRisk: typeof accountRisk
  assetTypeShare: typeof assetTypeShare
  auditLogs: Array<(typeof auditLogs)[number] | AuditEvent>
  auditStorage: AuditStorageState
  recordingStorage: RecordingStorageState
  recordingEvents: SessionRecordingRecord[]
  stateStorage: StateStorageState
  auditCenter: AuditCenterView
  syncProviders: Array<Omit<(typeof syncProviders)[number], 'icon'>>
  integrationTiles: Array<Omit<(typeof integrationTiles)[number], 'icon'> & { status: string }>
  adapters: AdapterStatus[]
  auth: AuthState
  appearance: AppearanceState
  remoteWorkspace: RemoteWorkspaceState
  workbench: WorkbenchState
}

export type PamStore = ReturnType<typeof createPamStore>

function createDefaultFileBrowserState(): FileBrowserState {
  return {
    path: '/',
    entries: [],
    status: 'idle',
    error: '',
    transferStatus: 'idle',
    transferMessage: '',
    lastDownload: null,
  }
}

function normalizeFileBrowserState(value: Partial<FileBrowserState> | undefined, fallback = createDefaultFileBrowserState()): FileBrowserState {
  return {
    ...fallback,
    ...(value ?? {}),
    transferStatus: value?.transferStatus ?? fallback.transferStatus,
    transferMessage: value?.transferMessage ?? fallback.transferMessage,
    lastDownload: value?.lastDownload ?? fallback.lastDownload,
  }
}

export type PamStoreDependencies = {
  probeAdapter?: typeof probeAdapter
  auditSink?: AuditSink | null
  recordingSink?: RecordingSink | null
  stateSink?: StateSink | null
  secretVault?: SecretVaultClient
  mfaVerifier?: MfaVerifier
  ssoVerifier?: SsoVerifier
  sshProbe?: SshProbe
  sshSessionBridge?: SshSessionBridge
  accountAutomation?: AccountAutomationWorker
  localSshBinding?: SshAssetBinding | null
}

const clone = <T>(value: T): T => structuredClone(value)

export function createInitialState(): PamState {
  return {
    organizations: clone(organizations),
    assets: clone(assets),
    identityProviders: clone(identityProviders),
    accessRules: clone(accessRules),
    accountTasks: clone(accountTasks),
    tickets: clone(tickets),
    roles: clone(roles),
    dashboardTrend: clone(dashboardTrend),
    accountRisk: clone(accountRisk),
    assetTypeShare: clone(assetTypeShare),
    auditLogs: clone(auditLogs),
    auditStorage: createAuditStorageState(createFileAuditSink()),
    recordingStorage: createRecordingStorageState(createFileRecordingSink()),
    recordingEvents: [],
    stateStorage: createStateStorageState(createFileStateSink()),
    auditCenter: createEmptyAuditCenterView(),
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
    adapters: createAdapterCatalog(),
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
      fileBrowser: createDefaultFileBrowserState(),
    },
  }
}

export function createRestoredInitialState(path?: string): PamState {
  const restored = loadStateSnapshot(path)
  const baseState = createInitialState()
  if (!restored.ok || !restored.snapshot) {
    return {
      ...baseState,
      stateStorage: restored.storage,
    }
  }

  const payload = restored.snapshot.payload as Partial<PamState>
  return {
    ...baseState,
    ...payload,
    workbench: {
      ...baseState.workbench,
      ...(payload.workbench ?? {}),
      mfaVerified: false,
      lastMfaAttempt: baseState.workbench.lastMfaAttempt,
      terminalTranscript: payload.workbench?.terminalTranscript ?? baseState.workbench.terminalTranscript,
      fileBrowser: normalizeFileBrowserState(payload.workbench?.fileBrowser, baseState.workbench.fileBrowser),
    },
    auth: baseState.auth,
    remoteWorkspace: normalizeRemoteWorkspace(payload.remoteWorkspace),
    recordingEvents: payload.recordingEvents ?? baseState.recordingEvents,
    stateStorage: restored.storage,
    auditCenter: {
      ...baseState.auditCenter,
      ...(payload.auditCenter ?? {}),
    },
  } as PamState
}

export function createPamStore(initialState: PamState = createRestoredInitialState(), dependencies: PamStoreDependencies = {}) {
  let state = clone(initialState)
  const probeProductionAdapter = dependencies.probeAdapter ?? probeAdapter
  const auditSink = dependencies.auditSink === undefined ? createFileAuditSink() : dependencies.auditSink
  const recordingSink = dependencies.recordingSink === undefined ? createFileRecordingSink() : dependencies.recordingSink
  const stateSink = dependencies.stateSink === undefined ? createFileStateSink() : dependencies.stateSink
  const secretVault = dependencies.secretVault ?? createVaultSecretClient()
  const mfaVerifier = dependencies.mfaVerifier ?? createProductionMfaVerifier()
  const ssoVerifier = dependencies.ssoVerifier ?? createProductionOidcVerifier()
  const sshProbe = dependencies.sshProbe ?? createLocalSshProbe()
  const sshSessionBridge = dependencies.sshSessionBridge ?? createLocalSshSessionBridge()
  const accountAutomation = dependencies.accountAutomation ?? createLocalAccountAutomationWorker()
  const configuredLocalSshBinding = readConfiguredSshBinding()
  let localSshBinding =
    dependencies.localSshBinding === undefined
      ? configuredLocalSshBinding.ok
        ? configuredLocalSshBinding.binding
        : null
      : dependencies.localSshBinding

  const commit = (nextState: PamState) => {
    const snapshot = createStateSnapshot(nextState, {
      sequence: nextState.stateStorage.sequence + 1,
      savedAt: currentTime(),
    })
    const stateWrite = applyStateSnapshotWrite(nextState.stateStorage, stateSink, snapshot)
    state = {
      ...nextState,
      stateStorage: stateWrite.storage,
    }
    return getState()
  }

  const getState = () => clone(withAuditCenter(state))

  const withAudit = (nextState: PamState, event: { user: string; action: string; target: string; result: string }) => {
    const auditEvent = createAuditEvent(
      {
        time: currentTime(),
        ...event,
      },
      {
        sequence: state.auditStorage.sequence + 1,
        previousHash: state.auditStorage.lastHash,
      },
    )
    const auditWrite = applyAuditWrite(state.auditStorage, auditSink, auditEvent)

    return {
      ...nextState,
      auditStorage: auditWrite.storage,
      auditLogs: [auditWrite.event, ...nextState.auditLogs].slice(0, 20),
    }
  }

  const updateIdentityProvider = (id: string) => {
    return commit({
      ...state,
      identityProviders: state.identityProviders.map((provider) =>
        provider.id === id
          ? {
              ...provider,
              status: provider.status === 'enabled' ? 'ready' : 'enabled',
            }
          : provider,
      ),
    })
  }

  const toggleAccessRule = (id: string) => {
    return commit({
      ...state,
      accessRules: state.accessRules.map((rule) =>
        rule.id === id ? { ...rule, enabled: !rule.enabled } : rule,
      ),
    })
  }

  const runAccountTask = async (id: string) => {
    const task = state.accountTasks.find((item) => item.id === id)
    if (!task) return getState()

    const result = await accountAutomation.run(task)
    const nextState = {
      ...state,
      accountTasks: state.accountTasks.map((task) =>
        task.id === id
          ? {
              ...task,
              status: result.ok ? '成功' as AccountTask['status'] : '失败' as AccountTask['status'],
              lastRun: '刚刚',
              total: result.total,
              success: result.success,
              evidence: result.evidence,
            }
          : task,
      ),
    }
    return commit(
      withAudit(nextState, {
        user: 'PAM 自动化',
        action: task.type,
        target: task.scope,
        result: result.ok ? '成功' : '失败',
      }),
    )
  }

  const runAssetSync = () => {
    return commit(
      withAudit(
        {
          ...state,
          workbench: {
            ...state.workbench,
            syncStatus: '云资产同步任务已触发：正在拉取阿里云、VMware、Kubernetes 资产',
          },
          accountTasks: state.accountTasks.map((task) =>
            task.type === '账号收集' ? { ...task, status: '运行中' as AccountTask['status'], lastRun: '刚刚' } : task,
          ),
        },
        {
          user: 'PAM 自动化',
          action: '云资产同步',
          target: '阿里云 / VMware / Kubernetes',
          result: '运行中',
        },
      ),
    )
  }

  const bindSshAsset = async (binding: SshAssetBinding) => {
    const target = `${binding.username}@${binding.address}:${binding.port}`
    const result = await sshProbe.probe(binding)

    if (!result.ok) {
      return commit(
        withAudit(
          {
            ...state,
            workbench: {
              ...state.workbench,
              syncStatus: 'SSH 探测失败：请检查主机、端口、用户名、密钥和网络连通性',
            },
          },
          {
            user: 'Administrator',
            action: '绑定 SSH 资产',
            target,
            result: 'SSH 探测失败',
          },
        ),
      )
    }

    const asset: Asset = {
      id: createSshAssetId(binding),
      name: binding.name.trim() || result.hostname,
      address: `${binding.address}:${binding.port}`,
      platform: sshPlatformFromKernel(result.kernel),
      category: 'SSH',
      org: binding.org.trim() || 'R&D Team',
      connectivity: 'Ok',
      accounts: 1,
      risk: result.sudo ? '低' : '中',
    }
    localSshBinding = {
      ...binding,
      name: asset.name,
      org: asset.org,
    }
    const nextAssets = state.assets.some((item) => item.id === asset.id)
      ? state.assets.map((item) => (item.id === asset.id ? asset : item))
      : [asset, ...state.assets]

    return commit(
      withAudit(
        {
          ...state,
          assets: nextAssets,
          accountTasks: state.accountTasks.map((task) =>
            task.type === '账号收集'
              ? {
                  ...task,
                  status: '成功' as AccountTask['status'],
                  lastRun: '刚刚',
                  total: Math.max(task.total, task.success + 1),
                  success: task.success + 1,
                }
              : task,
          ),
          workbench: {
            ...state.workbench,
            selectedAssetId: asset.id,
            syncStatus: `真实 SSH 资产已绑定：${result.hostname} / ${result.user} / ${result.kernel}`,
          },
        },
        {
          user: 'Administrator',
          action: '绑定 SSH 资产',
          target,
          result: 'SSH 探测成功',
        },
      ),
    )
  }

  const transitionTicket = (id: string, ticketState: Ticket['state']) => {
    const target = state.tickets.find((ticket) => ticket.id === id)
    const commandState =
      target?.type === '命令复核'
        ? ticketState === '已批准'
          ? '已放行'
          : ticketState === '已拒绝'
            ? '已拒绝'
            : '待复核'
        : state.workbench.commandState

    return commit(withAudit({
      ...state,
      tickets: state.tickets.map((ticket) => (ticket.id === id ? { ...ticket, state: ticketState } : ticket)),
      workbench: {
        ...state.workbench,
        commandState,
      },
    }, {
      user: '审批人',
      action: '处理工单',
      target: target?.target ?? id,
      result: ticketState,
    }))
  }

  const updateCommandState = (commandState: WorkbenchState['commandState']) => {
    return commit({
      ...state,
      workbench: {
        ...state.workbench,
        commandState,
      },
    })
  }

  const updateSelectedAsset = (selectedAssetId: string) => {
    return commit({
      ...state,
      workbench: {
        ...state.workbench,
        selectedAssetId,
      },
    })
  }

  const completeSsoCallback = async (provider: SsoProvider, input: {
    code: string
    state: string
    redirectUri: string
  }) => {
    if (!isAdapterReady('sso')) {
      const nextState = {
        ...state,
        auth: {
          ...state.auth,
          lastSsoAttempt: {
            status: 'denied',
            reason: 'SSO_ADAPTER_NOT_READY',
            provider,
            user: '',
            checkedAt: '刚刚',
          },
        },
      } satisfies PamState

      return commit(
        withAudit(nextState, {
          user: 'Anonymous',
          action: 'SSO 登录回调',
          target: provider,
          result: 'SSO 适配器未就绪',
        }),
      )
    }

    const result = await ssoVerifier.verify({
      provider,
      code: input.code,
      state: input.state,
      redirectUri: input.redirectUri,
    })
    const authenticated = result.ok === true
    const user = authenticated ? result.user : state.auth.currentUser
    const nextState = {
      ...state,
      auth: {
        currentUser: user,
        lastSsoAttempt: {
          status: authenticated ? 'authenticated' : 'denied',
          reason: authenticated ? 'SSO_OK' : 'SSO_CALLBACK_FAILED',
          provider,
          user: authenticated ? result.user : '',
          checkedAt: '刚刚',
        },
      },
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: authenticated ? user : 'Anonymous',
        action: 'SSO 登录回调',
        target: provider,
        result: authenticated ? '成功' : 'SSO 回调验证失败',
      }),
    )
  }

  const verifyMfa = async (code = '') => {
    const method = selectMfaMethod()
    if (!method) {
      const nextState = {
        ...state,
        workbench: {
          ...state.workbench,
          mfaVerified: false,
          lastMfaAttempt: {
            status: 'denied',
            reason: 'MFA_ADAPTER_NOT_READY',
            method: 'none',
            checkedAt: '刚刚',
          },
        },
      } satisfies PamState

      return commit(
        withAudit(nextState, {
          user: 'Administrator',
          action: 'MFA 二次认证',
          target: '账号备份密钥',
          result: 'MFA 适配器未就绪',
        }),
      )
    }

    const result = await mfaVerifier.verify({
      user: 'Administrator',
      purpose: 'backup-secret',
      code,
      method,
    })
    const verified = result.ok === true
    const nextState = {
      ...state,
      adapters:
        method === 'radius' && verified
          ? state.adapters.map((adapter) =>
              adapter.id === 'radius'
                ? {
                    ...adapter,
                    status: '已连接',
                    risk: '生产连接正常',
                    lastChecked: '刚刚',
                    lastError: '',
                  }
                : adapter,
            )
          : state.adapters,
      workbench: {
        ...state.workbench,
        mfaVerified: verified,
        lastMfaAttempt: {
          status: verified ? 'verified' : 'denied',
          reason: verified ? 'MFA_OK' : 'MFA_CHALLENGE_FAILED',
          method,
          checkedAt: '刚刚',
        },
      },
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: 'Administrator',
        action: 'MFA 二次认证',
        target: method === 'sms' ? '短信认证' : 'RADIUS MFA',
        result: verified ? '成功' : 'MFA 验证失败',
      }),
    )
  }

  const requestSecretAccess = async (kind: SecretAccessKind) => {
    const target = kind === 'backup' ? 'backup-20260507-0100.zip' : kind
    const vaultReady = isAdapterReady('vault')
    const secretRead = state.workbench.mfaVerified && vaultReady ? await secretVault.readSecret(kind) : null
    const isAllowed = secretRead?.ok === true
    const deniedReason: SecretAccessRequest['reason'] =
      !state.workbench.mfaVerified
        ? 'MFA_REQUIRED'
        : !vaultReady
          ? 'VAULT_NOT_READY'
          : 'VAULT_SECRET_READ_FAILED'
    const auditResult = isAllowed
      ? '成功'
      : state.workbench.mfaVerified && vaultReady
        ? 'Vault 密文读取失败'
        : state.workbench.mfaVerified
          ? 'Vault 未就绪'
          : '拒绝'
    const nextState = {
      ...state,
      workbench: {
        ...state.workbench,
        mfaVerified: false,
        lastSecretRequest: {
          status: isAllowed ? 'granted' : 'denied',
          reason: isAllowed ? 'MFA_OK' : deniedReason,
          maskedSecret: isAllowed ? secretRead.maskedSecret : '',
          requestedAt: '刚刚',
        },
      },
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: 'Administrator',
        action: kind === 'backup' ? '查看账号备份密钥' : '查看账号密文',
        target,
        result: auditResult,
      }),
    )
  }

  const evaluateCommand = (command: string) => {
    const decision = evaluateCommandPolicy(state.accessRules, command)
    const commandState: WorkbenchState['commandState'] = decision.ticketRequired ? '待复核' : '已放行'
    const selectedAsset = state.assets.find((asset) => asset.id === state.workbench.selectedAssetId)
    const nextTicket: Ticket = {
      id: `T-${2049 + state.tickets.length}`,
      type: '命令复核',
      applicant: 'chen.dev',
      target: `${selectedAsset?.name ?? '当前资产'} / ${command}`,
      state: '待审批',
      level: '二级审批',
      assignee: decision.reviewers[0] ?? '值班 SRE',
      createdAt: currentTime(),
    }

    const nextState = {
      ...state,
      tickets: decision.ticketRequired ? [nextTicket, ...state.tickets] : state.tickets,
      workbench: {
        ...state.workbench,
        commandState,
        policyDecision: decision,
      },
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: 'chen.dev',
        action: '执行命令',
        target: selectedAsset?.name ?? '当前资产',
        result: decision.ticketRequired ? '待复核' : '成功',
      }),
    )
  }

  const connectAsset = (assetId: string) => {
    return openConnectorSession(assetId, 'terminal')
  }

  const openAssetFiles = async (assetId: string) => {
    const opened = openConnectorSession(assetId, 'file')
    const asset = state.assets.find((item) => item.id === assetId)
    const localSsh = asset ? localSshSession(asset) : null
    if (!asset || !localSsh || state.workbench.connectorSession?.status !== '已连接') return opened
    return listSessionFiles(`/home/${localSsh.username}`)
  }

  const executeSessionCommand = async (rawCommand: string) => {
    const command = rawCommand.trim()
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? '当前资产'

    if (!session || session.mode !== 'terminal' || session.status !== '已连接' || !asset || !localSsh) {
      const transcript = appendTranscript(state.workbench.terminalTranscript, ['终端会话不可用：请先连接已配置的 SSH 资产'])
      return commit(
        withAudit(
          {
            ...state,
            workbench: {
              ...state.workbench,
              terminalTranscript: transcript,
            },
          },
          {
            user: 'Administrator',
            action: '执行终端命令',
            target,
            result: '终端会话不可用',
          },
        ),
      )
    }

    const prompt = sessionPrompt(asset, localSsh)
    const decision = evaluateCommandPolicy(state.accessRules, command)
    if (decision.ticketRequired && state.workbench.commandState !== '已放行') {
      const nextTicket: Ticket = {
        id: `T-${2049 + state.tickets.length}`,
        type: '命令复核',
        applicant: 'chen.dev',
        target: `${asset.name} / ${command}`,
        state: '待审批',
        level: '二级审批',
        assignee: decision.reviewers[0] ?? '值班 SRE',
        createdAt: currentTime(),
      }
      const transcript = appendTranscript(state.workbench.terminalTranscript, [
        `${prompt} ${command}`,
        `等待命令复核：${decision.reason}`,
      ])
      return commit(
        withAudit(
          {
            ...state,
            tickets: [nextTicket, ...state.tickets],
            workbench: {
              ...state.workbench,
              commandState: '待复核',
              policyDecision: decision,
              terminalTranscript: transcript,
            },
          },
          {
            user: 'chen.dev',
            action: '执行终端命令',
            target: asset.name,
            result: '待复核',
          },
        ),
      )
    }

    const result = await sshSessionBridge.exec(localSsh, command)
    const commandRecording = createSessionCommandRecording({
      sessionId: session.sessionId,
      assetId: asset.id,
      user: 'chen.dev',
      command,
      stdout: result.ok ? result.stdout : '',
      stderr: result.ok ? result.stderr : result.error,
      exitCode: result.ok ? result.exitCode : null,
      recordedAt: currentTime(),
    })
    const recordingWrite = applyRecordingWrite(state.recordingStorage, recordingSink, commandRecording)
    const output = result.ok
      ? [
          result.stdout.trimEnd(),
          result.stderr.trimEnd(),
          result.exitCode === 0 ? '' : `exit=${result.exitCode}`,
        ].filter(Boolean)
      : [`SSH 执行失败：${result.error}`]
    const recordingNotice = recordingWrite.manifest.persisted ? [] : [`会话录像证据写入失败：${recordingWrite.storage.risk}`]
    const transcript = appendTranscript(state.workbench.terminalTranscript, [`${prompt} ${command}`, ...output, ...recordingNotice])

    return commit(
      withAudit(
        {
          ...state,
          recordingStorage: recordingWrite.storage,
          recordingEvents: [recordingWrite.manifest, ...state.recordingEvents].slice(0, 20),
          workbench: {
            ...state.workbench,
            commandState: decision.ticketRequired ? '待复核' : '已放行',
            policyDecision: decision,
            terminalTranscript: transcript,
          },
        },
        {
          user: 'chen.dev',
          action: '执行终端命令',
          target: asset.name,
          result: result.ok && result.exitCode === 0
            ? recordingWrite.manifest.persisted
              ? '成功'
              : recordingWrite.storage.risk
            : '失败',
        },
      ),
    )
  }

  const listSessionFiles = async (path: string) => {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? path

    if (!session || session.mode !== 'file' || session.status !== '已连接' || !asset || !localSsh) {
      return commit(
        withAudit(
          {
            ...state,
          workbench: {
            ...state.workbench,
            fileBrowser: {
              ...state.workbench.fileBrowser,
              path,
              entries: [],
              status: 'failed',
              error: '文件会话不可用：请先打开已配置 SSH 资产的文件管理',
              transferStatus: 'failed',
              transferMessage: '文件会话不可用：请先打开已配置 SSH 资产的文件管理',
              lastDownload: null,
            },
          },
          },
          {
            user: 'Administrator',
            action: '列出文件目录',
            target,
            result: '文件会话不可用',
          },
        ),
      )
    }

    let result = await sshSessionBridge.listFiles(localSsh, path)
    if (!result.ok && path === `/home/${localSsh.username}`) {
      result = await sshSessionBridge.listFiles(localSsh, '~')
    }
    const fileBrowser: FileBrowserState = result.ok
      ? {
          ...state.workbench.fileBrowser,
          path: result.path,
          entries: result.entries.map(toRemoteFileEntry),
          status: 'loaded',
          error: '',
        }
      : {
          ...state.workbench.fileBrowser,
          path: result.path,
          entries: [],
          status: 'failed',
          error: result.error,
          transferStatus: 'failed',
          transferMessage: result.error,
          lastDownload: null,
        }
    const recordingWrite = result.ok
      ? applyRecordingWrite(
          state.recordingStorage,
          recordingSink,
          createSessionFileListRecording({
            sessionId: session.sessionId,
            assetId: asset.id,
            user: 'Administrator',
            path: result.path,
            entryCount: result.entries.length,
            entries: result.entries.map((entry) => `${entry.type}:${entry.path}`),
            recordedAt: currentTime(),
          }),
        )
      : null

    return commit(
      withAudit(
        {
          ...state,
          recordingStorage: recordingWrite?.storage ?? state.recordingStorage,
          recordingEvents: recordingWrite ? [recordingWrite.manifest, ...state.recordingEvents].slice(0, 20) : state.recordingEvents,
          workbench: {
            ...state.workbench,
            fileBrowser,
          },
        },
        {
          user: 'Administrator',
          action: '列出文件目录',
          target,
          result: result.ok
            ? recordingWrite?.manifest.persisted
              ? '成功'
              : recordingWrite?.storage.risk ?? '录像写入失败'
            : '失败',
        },
      ),
    )
  }

  const uploadSessionFile = async (fileName: string, contentBase64: string) => {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? fileName
    const currentPath = state.workbench.fileBrowser.path || (localSsh ? `/home/${localSsh.username}` : '/')

    if (!session || session.mode !== 'file' || session.status !== '已连接' || !asset || !localSsh) {
      return commitFileTransferFailure('上传文件', target, currentPath, '文件会话不可用：请先打开已配置 SSH 资产的文件管理')
    }

    const uploadDirectory = await resolveUploadDirectory(localSsh, currentPath)
    if (!uploadDirectory.ok) {
      return commitFileTransferFailure('上传文件', target, currentPath, uploadDirectory.error)
    }

    const remotePath = buildRemoteFilePath(uploadDirectory.path, fileName)
    if (!remotePath.ok) {
      return commitFileTransferFailure('上传文件', target, uploadDirectory.path, remotePath.error)
    }

    const writeResult = await sshSessionBridge.writeFile(localSsh, remotePath.path, contentBase64)
    if (!writeResult.ok) {
      return commitFileTransferFailure('上传文件', target, uploadDirectory.path, writeResult.error)
    }

    const listResult = await sshSessionBridge.listFiles(localSsh, uploadDirectory.path)
    const transferRecording = createSessionFileTransferRecording({
      sessionId: session.sessionId,
      assetId: asset.id,
      user: 'Administrator',
      direction: 'upload',
      path: writeResult.path,
      size: writeResult.size,
      recordedAt: currentTime(),
    })
    const recordingWrite = applyRecordingWrite(state.recordingStorage, recordingSink, transferRecording)
    const fileBrowser: FileBrowserState = listResult.ok
      ? {
          ...state.workbench.fileBrowser,
          path: listResult.path,
          entries: listResult.entries.map(toRemoteFileEntry),
          status: 'loaded',
          error: '',
          transferStatus: 'success',
          transferMessage: `上传成功：${fileName}`,
          lastDownload: null,
        }
      : {
          ...state.workbench.fileBrowser,
          path: uploadDirectory.path,
          entries: [],
          status: 'failed',
          error: listResult.error,
          transferStatus: 'success',
          transferMessage: `上传成功：${fileName}，但刷新目录失败：${listResult.error}`,
          lastDownload: null,
        }

    return commit(
      withAudit(
        {
          ...state,
          recordingStorage: recordingWrite.storage,
          recordingEvents: [recordingWrite.manifest, ...state.recordingEvents].slice(0, 20),
          workbench: {
            ...state.workbench,
            fileBrowser,
          },
        },
        {
          user: 'Administrator',
          action: '上传文件',
          target,
          result: recordingWrite.manifest.persisted ? '成功' : recordingWrite.storage.risk,
        },
      ),
    )
  }

  const downloadSessionFile = async (path: string) => {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? path

    if (!session || session.mode !== 'file' || session.status !== '已连接' || !asset || !localSsh) {
      return commitFileTransferFailure('下载文件', target, state.workbench.fileBrowser.path || '/', '文件会话不可用：请先打开已配置 SSH 资产的文件管理')
    }

    const readResult = await sshSessionBridge.readFile(localSsh, path)
    if (!readResult.ok) {
      return commitFileTransferFailure('下载文件', target, state.workbench.fileBrowser.path || '/', readResult.error)
    }

    const transferRecording = createSessionFileTransferRecording({
      sessionId: session.sessionId,
      assetId: asset.id,
      user: 'Administrator',
      direction: 'download',
      path: readResult.path,
      size: readResult.size,
      recordedAt: currentTime(),
    })
    const recordingWrite = applyRecordingWrite(state.recordingStorage, recordingSink, transferRecording)

    return commit(
      withAudit(
        {
          ...state,
          recordingStorage: recordingWrite.storage,
          recordingEvents: [recordingWrite.manifest, ...state.recordingEvents].slice(0, 20),
          workbench: {
            ...state.workbench,
            fileBrowser: {
              ...state.workbench.fileBrowser,
              transferStatus: 'success',
              transferMessage: `下载就绪：${readResult.fileName}`,
              lastDownload: {
                path: readResult.path,
                fileName: readResult.fileName,
                size: readResult.size,
                contentBase64: readResult.contentBase64,
              },
            },
          },
        },
        {
          user: 'Administrator',
          action: '下载文件',
          target,
          result: recordingWrite.manifest.persisted ? '成功' : recordingWrite.storage.risk,
        },
      ),
    )
  }

  const createSessionFile = async (fileName: string, contentBase64 = '') => {
    const context = await prepareFileMutation('新建文件', fileName)
    if (!context.ok) return context.state

    const remotePath = buildRemoteFilePath(context.directory, fileName)
    if (!remotePath.ok) {
      return commitFileTransferFailure('新建文件', context.target, context.directory, remotePath.error)
    }

    const writeResult = await sshSessionBridge.writeFile(context.localSsh, remotePath.path, contentBase64 || Buffer.from('').toString('base64'))
    if (!writeResult.ok) {
      return commitFileTransferFailure('新建文件', context.target, context.directory, writeResult.error)
    }

    return commitFileOperationSuccess('新建文件', context.target, context.directory, `已新建文件：${fileName}`)
  }

  const createSessionDirectory = async (folderName: string) => {
    const context = await prepareFileMutation('新建文件夹', folderName)
    if (!context.ok) return context.state
    if (!sshSessionBridge.createDirectory) {
      return commitFileTransferFailure('新建文件夹', context.target, context.directory, '当前协议连接器不支持新建文件夹')
    }

    const remotePath = buildRemoteFilePath(context.directory, folderName)
    if (!remotePath.ok) {
      return commitFileTransferFailure('新建文件夹', context.target, context.directory, remotePath.error)
    }

    const result = await sshSessionBridge.createDirectory(context.localSsh, remotePath.path)
    if (!result.ok) {
      return commitFileTransferFailure('新建文件夹', context.target, context.directory, result.error)
    }

    return commitFileOperationSuccess('新建文件夹', context.target, context.directory, `已新建文件夹：${folderName}`)
  }

  const renameSessionPath = async (path: string, newName: string) => {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? path
    const currentPath = state.workbench.fileBrowser.path || '/'
    if (!session || session.mode !== 'file' || session.status !== '已连接' || !asset || !localSsh) {
      return commitFileTransferFailure('重命名文件', target, currentPath, '文件会话不可用：请先打开已配置 SSH 资产的文件管理')
    }
    if (!sshSessionBridge.renamePath) {
      return commitFileTransferFailure('重命名文件', target, currentPath, '当前协议连接器不支持重命名')
    }

    const parent = remoteParentPath(path)
    const remotePath = buildRemoteFilePath(parent, newName)
    if (!remotePath.ok) {
      return commitFileTransferFailure('重命名文件', target, parent, remotePath.error)
    }

    const result = await sshSessionBridge.renamePath(localSsh, path, remotePath.path)
    if (!result.ok) {
      return commitFileTransferFailure('重命名文件', target, parent, result.error)
    }

    return commitFileOperationSuccess('重命名文件', target, parent, `已重命名为：${newName}`)
  }

  const deleteSessionPaths = async (paths: string[]) => {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? '选中文件'
    const currentPath = state.workbench.fileBrowser.path || '/'
    const uniquePaths = [...new Set(paths.map((path) => path.trim()).filter(Boolean))]
    if (!session || session.mode !== 'file' || session.status !== '已连接' || !asset || !localSsh) {
      return commitFileTransferFailure('删除文件', target, currentPath, '文件会话不可用：请先打开已配置 SSH 资产的文件管理')
    }
    if (uniquePaths.length === 0) {
      return commitFileTransferFailure('删除文件', target, currentPath, '请选择要删除的文件或文件夹')
    }
    if (!sshSessionBridge.deletePaths) {
      return commitFileTransferFailure('删除文件', target, currentPath, '当前协议连接器不支持删除')
    }

    const result = await sshSessionBridge.deletePaths(localSsh, uniquePaths)
    if (!result.ok) {
      return commitFileTransferFailure('删除文件', target, currentPath, result.error)
    }

    return commitFileOperationSuccess('删除文件', target, currentPath, `已删除 ${uniquePaths.length} 项`)
  }

  const commitFileOperationSuccess = async (action: FileOperationAction, target: string, path: string, message: string) => {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const listResult = localSsh ? await sshSessionBridge.listFiles(localSsh, path) : null
    const fileBrowser: FileBrowserState = listResult?.ok
      ? {
          ...state.workbench.fileBrowser,
          path: listResult.path,
          entries: listResult.entries.map(toRemoteFileEntry),
          status: 'loaded',
          error: '',
          transferStatus: 'success',
          transferMessage: message,
          lastDownload: null,
        }
      : {
          ...state.workbench.fileBrowser,
          path,
          status: 'failed',
          error: listResult && !listResult.ok ? listResult.error : '文件会话不可用',
          transferStatus: 'success',
          transferMessage: `${message}，但刷新目录失败`,
          lastDownload: null,
        }

    return commit(
      withAudit(
        {
          ...state,
          workbench: {
            ...state.workbench,
            fileBrowser,
          },
        },
        {
          user: 'Administrator',
          action,
          target,
          result: '成功',
        },
      ),
    )
  }

  const commitFileTransferFailure = (action: FileOperationAction, target: string, path: string, error: string) => {
    return commit(
      withAudit(
        {
          ...state,
          workbench: {
            ...state.workbench,
            fileBrowser: {
              ...state.workbench.fileBrowser,
              path,
              transferStatus: 'failed',
              transferMessage: error,
              lastDownload: null,
            },
          },
        },
        {
          user: 'Administrator',
          action,
          target,
          result: '失败',
        },
      ),
    )
  }

  const openConnectorSession = (assetId: string, mode: 'terminal' | 'file') => {
    const asset = state.assets.find((item) => item.id === assetId)
    if (!asset) return getState()

    const localSsh = localSshSession(asset)
    if (!isAdapterReady('protocol') && !localSsh) {
      const protocolAdapter = state.adapters.find((adapter) => adapter.id === 'protocol')
      const nextState = {
        ...state,
        workbench: {
          ...state.workbench,
          selectedAssetId: assetId,
          policyDecision: null,
          connectorSession: {
            sessionId: createSessionId(state.recordingStorage.sequence + 1, assetId),
            assetId,
            protocol: asset.category,
            mode,
            status: '连接失败',
            gateway: connectorGateway(asset.category, mode),
            startedAt: '刚刚',
            message: `协议连接器未就绪：${protocolAdapter?.risk ?? '未配置'}`,
          },
        },
      } satisfies PamState

      return commit(
        withAudit(nextState, {
          user: 'Administrator',
          action: '连接资产',
          target: asset.name,
          result: '连接器未就绪',
        }),
      )
    }

    const sessionId = createSessionId(state.recordingStorage.sequence + 1, assetId)
    const manifest = createSessionManifest({
      sessionId,
      assetId,
      protocol: asset.category,
      gateway: connectorGateway(asset.category, mode),
      user: 'Administrator',
      startedAt: currentTime(),
    })
    const recordingWrite = applyRecordingWrite(state.recordingStorage, recordingSink, manifest)

    if (!recordingWrite.manifest.persisted) {
      const result = recordingWrite.storage.risk === '录像写入失败' ? '录像写入失败' : '录像存储未就绪'
      const messagePrefix = result === '录像写入失败' ? '录像写入失败' : '会话录像存储未就绪'
      const nextState = {
        ...state,
        recordingStorage: recordingWrite.storage,
        recordingEvents: [recordingWrite.manifest, ...state.recordingEvents].slice(0, 20),
        workbench: {
          ...state.workbench,
          selectedAssetId: assetId,
          policyDecision: null,
          connectorSession: {
            sessionId,
            assetId,
            protocol: asset.category,
            mode,
            status: '连接失败',
            gateway: connectorGateway(asset.category, mode),
            startedAt: '刚刚',
            message: `${messagePrefix}：${recordingWrite.storage.risk}`,
          },
        },
      } satisfies PamState

      return commit(
        withAudit(nextState, {
          user: 'Administrator',
          action: mode === 'file' ? '打开文件管理' : '连接资产',
          target: asset.name,
          result,
        }),
      )
    }

    const decision = evaluateAssetConnectionPolicy(state.accessRules, asset)
    const sessionStatus: ConnectorSession['status'] =
      decision.action === '拒绝' ? '连接失败' : decision.ticketRequired ? '等待审批' : '已连接'
    const connectorSession: ConnectorSession = {
      sessionId,
      assetId,
      protocol: asset.category,
      mode,
      status: sessionStatus,
      gateway: connectorGateway(asset.category, mode),
      startedAt: '刚刚',
      message: connectorSessionMessage(asset, decision.reason, mode, localSsh),
    }
    const nextState = {
      ...state,
      recordingStorage: recordingWrite.storage,
      recordingEvents: [recordingWrite.manifest, ...state.recordingEvents].slice(0, 20),
      workbench: {
        ...state.workbench,
        selectedAssetId: assetId,
        policyDecision: decision,
        connectorSession,
        terminalTranscript: mode === 'terminal' && sessionStatus === '已连接'
          ? createSessionTranscript(asset, connectorSession, localSsh)
          : state.workbench.terminalTranscript,
        fileBrowser: mode === 'file'
          ? {
              ...createDefaultFileBrowserState(),
              path: localSsh ? `/home/${localSsh.username}` : '/',
              entries: [],
              status: sessionStatus === '已连接' ? 'idle' : 'failed',
              error: sessionStatus === '已连接' ? '' : decision.reason,
            }
          : state.workbench.fileBrowser,
      },
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: 'Administrator',
        action: mode === 'file' ? '打开文件管理' : '连接资产',
        target: asset.name,
        result: sessionStatus === '等待审批' ? '审批中' : sessionStatus === '连接失败' ? '拒绝' : '成功',
      }),
    )
  }

  const openRemoteWorkspace = (assetId: string, protocolInput: unknown) => {
    const asset = state.assets.find((item) => item.id === assetId)
    if (!asset || !isRemoteProtocol(protocolInput)) return getState()

    const protocol = protocolInput
    const existingSession = state.remoteWorkspace.sessions.find(
      (item) => item.assetId === assetId && item.protocol === protocol && item.status !== '已关闭',
    )
    const existingTab = existingSession
      ? state.remoteWorkspace.tabs.find((item) => item.sessionId === existingSession.sessionId && !item.closed)
      : undefined
    if (existingSession && existingTab) {
      if (state.remoteWorkspace.activeSessionId === existingSession.sessionId && existingTab.active) return getState()

      return commit({
        ...state,
        remoteWorkspace: activateRemoteSession(state.remoteWorkspace, existingSession.sessionId),
      })
    }

    const connectorKind = remoteConnectorKind(protocol)
    const nextWorkspace = openRemoteSession(state.remoteWorkspace, {
      asset,
      protocol,
      sessionId: createSessionId(
        state.remoteWorkspace.sessions.length + 1,
        safeAssetId(`${assetId}-${protocol.toLowerCase()}`),
      ),
      now: currentTime(),
      connectorKind,
    })

    if (nextWorkspace === state.remoteWorkspace) return getState()

    return commit(
      withAudit(
        {
          ...state,
          remoteWorkspace: nextWorkspace,
        },
        {
          user: 'Administrator',
          action: '打开远程工作台',
          target: remoteAuditTarget(asset.name, protocol),
          result: remoteOpenAuditResult(connectorKind),
        },
      ),
    )
  }

  const closeRemoteWorkspaceSession = (sessionId: string) => {
    const session = state.remoteWorkspace.sessions.find((item) => item.sessionId === sessionId)
    const tab = state.remoteWorkspace.tabs.find((item) => item.sessionId === sessionId)
    if (!session || !tab || tab.closed || session.status === '已关闭') return getState()

    const nextWorkspace = closeRemoteSession(state.remoteWorkspace, sessionId, currentTime())
    if (nextWorkspace === state.remoteWorkspace) return getState()

    return commit(
      withAudit(
        {
          ...state,
          remoteWorkspace: nextWorkspace,
        },
        {
          user: 'Administrator',
          action: '关闭远程工作台',
          target: remoteAuditTarget(session.assetName, session.protocol),
          result: '成功',
        },
      ),
    )
  }

  const activateRemoteWorkspaceSession = (sessionId: string) => {
    const session = state.remoteWorkspace.sessions.find((item) => item.sessionId === sessionId)
    const tab = state.remoteWorkspace.tabs.find((item) => item.sessionId === sessionId)
    if (!session || !tab || tab.closed || session.status === '已关闭') return getState()

    const nextWorkspace = activateRemoteSession(state.remoteWorkspace, sessionId)
    if (nextWorkspace === state.remoteWorkspace) return getState()

    return commit({
      ...state,
      remoteWorkspace: nextWorkspace,
    })
  }

  const runRemoteWorkspaceActivity = (
    sessionId: string,
    actionInput: unknown,
    payload: Record<string, unknown> = {},
  ) => {
    const session = state.remoteWorkspace.sessions.find((item) => item.sessionId === sessionId)
    const tab = state.remoteWorkspace.tabs.find((item) => item.sessionId === sessionId)
    const activity = remoteActivityForAction(actionInput, payload, state.remoteWorkspace.settings)
    if (!session || !tab || tab.closed || session.status === '已关闭' || !activity) return getState()
    if (!activity.protocols.includes(session.protocol)) return getState()

    const nextWorkspace = appendRemoteActivity(state.remoteWorkspace, sessionId, {
      type: activity.type,
      title: activity.title,
      detail: activity.detail,
      time: currentTime(),
    })

    return commit(
      withAudit(
        {
          ...state,
          remoteWorkspace: nextWorkspace,
        },
        {
          user: 'Administrator',
          action: activity.auditAction,
          target: remoteAuditTarget(session.assetName, session.protocol),
          result: activity.result,
        },
      ),
    )
  }

  const testAdapter = async (id: string) => {
    const adapter = state.adapters.find((item) => item.id === id)
    if (!adapter) return getState()

    const testedAdapter = await probeProductionAdapter(adapter)
    const nextAdapters = state.adapters.map((item) => (item.id === id ? testedAdapter : item))
    const nextState = {
      ...state,
      adapters: nextAdapters,
      integrationTiles: state.integrationTiles.map((tile) =>
        tile.name === adapter.name || (adapter.id === 'rest-api' && tile.name === 'REST API')
          ? { ...tile, status: '适配器健康' }
          : tile,
      ),
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: 'system',
        action: '适配器健康检查',
        target: adapter.name,
        result: testedAdapter.risk,
      }),
    )
  }

  const toggleRolePermission = (roleId: string, permission: string) => {
    return commit({
      ...state,
      roles: state.roles.map((role) => {
        if (role.id !== roleId) return role
        const hasPermission = role.permissions.includes(permission)
        return {
          ...role,
          permissions: hasPermission
            ? role.permissions.filter((item) => item !== permission)
            : [...role.permissions, permission],
        }
      }),
    })
  }

  const updateAppearance = (appearance: AppearanceState) => {
    return commit({
      ...state,
      appearance,
    })
  }

  const getAuditCenter = () => buildAuditCenterView(state)

  const replayAuditRecording = (sessionId: string) => {
    const replay = buildAuditCenterView(state).recordingReplay.find((session) => session.sessionId === sessionId)
    return commit(
      withAudit(
        {
          ...state,
          auditCenter: {
            ...state.auditCenter,
            selectedReplaySessionId: sessionId,
          },
        },
        {
          user: '审计员',
          action: '录像回放',
          target: replay?.assetName ?? sessionId,
          result: replay ? '成功' : '录像不存在',
        },
      ),
    )
  }

  const monitorAuditSession = (sessionId: string) => {
    const onlineSession = buildAuditCenterView(state).onlineSessions.find((session) => session.sessionId === sessionId)
    return commit(
      withAudit(
        {
          ...state,
          auditCenter: {
            ...state.auditCenter,
            monitoredSessionId: onlineSession ? sessionId : state.auditCenter.monitoredSessionId,
          },
        },
        {
          user: '审计员',
          action: '在线会话监控',
          target: onlineSession?.assetName ?? sessionId,
          result: onlineSession ? '成功' : '会话不存在',
        },
      ),
    )
  }

  const disconnectAuditSession = (sessionId: string) => {
    const onlineSession = buildAuditCenterView(state).onlineSessions.find((session) => session.sessionId === sessionId)
    const isActiveSession = state.workbench.connectorSession?.sessionId === sessionId
    const remoteSession = state.remoteWorkspace.sessions.find((session) => session.sessionId === sessionId)
    const nextRemoteWorkspace = remoteSession && remoteSession.status !== '已关闭'
      ? closeRemoteSession(state.remoteWorkspace, sessionId, currentTime())
      : state.remoteWorkspace
    const remoteDisconnected = nextRemoteWorkspace !== state.remoteWorkspace
    return commit(
      withAudit(
        {
          ...state,
          auditCenter: {
            ...state.auditCenter,
            monitoredSessionId: state.auditCenter.monitoredSessionId === sessionId ? '' : state.auditCenter.monitoredSessionId,
          },
          workbench: {
            ...state.workbench,
            connectorSession: isActiveSession ? null : state.workbench.connectorSession,
          },
          remoteWorkspace: nextRemoteWorkspace,
        },
        {
          user: '审计员',
          action: '强制断开在线会话',
          target: onlineSession?.assetName ?? sessionId,
          result: isActiveSession || remoteDisconnected ? '成功' : '会话不存在',
        },
      ),
    )
  }

  return {
    getState,
    getAuditCenter,
    updateIdentityProvider,
    toggleAccessRule,
    runAccountTask,
    runAssetSync,
    bindSshAsset,
    transitionTicket,
    updateCommandState,
    updateSelectedAsset,
    completeSsoCallback,
    verifyMfa,
    requestSecretAccess,
    evaluateCommand,
    connectAsset,
    openAssetFiles,
    openRemoteWorkspace,
    closeRemoteWorkspaceSession,
    activateRemoteWorkspaceSession,
    runRemoteWorkspaceActivity,
    executeSessionCommand,
    listSessionFiles,
    uploadSessionFile,
    downloadSessionFile,
    createSessionFile,
    createSessionDirectory,
    renameSessionPath,
    deleteSessionPaths,
    testAdapter,
    toggleRolePermission,
    updateAppearance,
    replayAuditRecording,
    monitorAuditSession,
    disconnectAuditSession,
  }

  function withAuditCenter(nextState: PamState): PamState {
    return {
      ...nextState,
      auditCenter: buildAuditCenterView(nextState),
    }
  }

  function isAdapterReady(id: string) {
    const adapter = state.adapters.find((item) => item.id === id)
    return adapter?.risk === '生产连接正常' || adapter?.risk === '本地 API'
  }

  function localSshSession(asset: Asset) {
    if (!localSshBinding || asset.category !== 'SSH') return null
    if (asset.address !== `${localSshBinding.address}:${localSshBinding.port}`) return null
    return localSshBinding
  }

  async function resolveUploadDirectory(
    binding: SshAssetBinding,
    currentPath: string,
  ): Promise<{ ok: true; path: string } | { ok: false; path: string; error: string }> {
    if (currentPath !== `/home/${binding.username}`) {
      return { ok: true, path: currentPath }
    }

    const home = await sshSessionBridge.listFiles(binding, currentPath)
    if (home.ok) {
      return { ok: true, path: home.path }
    }

    const resolvedHome = await sshSessionBridge.listFiles(binding, '~')
    if (resolvedHome.ok) {
      return { ok: true, path: resolvedHome.path }
    }

    return { ok: false, path: currentPath, error: home.error }
  }

  async function prepareFileMutation(
    action: FileOperationAction,
    subject: string,
  ): Promise<{
    ok: true
    session: ConnectorSession
    asset: Asset
    localSsh: SshAssetBinding
    target: string
    directory: string
  } | {
    ok: false
    state: PamState
  }> {
    const session = state.workbench.connectorSession
    const asset = session ? state.assets.find((item) => item.id === session.assetId) : null
    const localSsh = asset ? localSshSession(asset) : null
    const target = asset?.name ?? subject
    const currentPath = state.workbench.fileBrowser.path || (localSsh ? `/home/${localSsh.username}` : '/')

    if (!session || session.mode !== 'file' || session.status !== '已连接' || !asset || !localSsh) {
      return {
        ok: false,
        state: commitFileTransferFailure(action, target, currentPath, '文件会话不可用：请先打开已配置 SSH 资产的文件管理'),
      }
    }

    const uploadDirectory = await resolveUploadDirectory(localSsh, currentPath)
    if (!uploadDirectory.ok) {
      return {
        ok: false,
        state: commitFileTransferFailure(action, target, currentPath, uploadDirectory.error),
      }
    }

    return {
      ok: true,
      session,
      asset,
      localSsh,
      target,
      directory: uploadDirectory.path,
    }
  }

  function selectMfaMethod(): MfaMethod | null {
    if (isAdapterReady('sms')) return 'sms'
    if (isRadiusConfiguredForChallenge()) return 'radius'
    if (isAdapterReady('radius')) return 'radius'
    return null
  }

  function isRadiusConfiguredForChallenge() {
    const adapter = state.adapters.find((item) => item.id === 'radius')
    return adapter?.configured === true && adapter.risk === '等待生产探测'
  }
}

const REMOTE_PROTOCOLS = ['SSH', 'SFTP', 'RDP', 'VNC', 'Kubernetes', 'Database', 'RemoteApp'] as const
const REMOTE_DESKTOP_PROTOCOLS: RemoteProtocol[] = ['RDP', 'VNC']

function isRemoteProtocol(value: unknown): value is RemoteProtocol {
  return typeof value === 'string' && (REMOTE_PROTOCOLS as readonly string[]).includes(value)
}

function isRemoteWorkspaceActivityAction(value: unknown): value is RemoteWorkspaceActivityAction {
  return (
    value === 'desktop-window-switch' ||
    value === 'desktop-resolution' ||
    value === 'kubectl-get-pods' ||
    value === 'kubectl-describe-pod' ||
    value === 'db-select' ||
    value === 'db-dangerous-sql' ||
    value === 'remote-app-window'
  )
}

function remoteConnectorKind(protocol: RemoteProtocol): RemoteConnectorKind {
  return protocol === 'SSH' || protocol === 'SFTP' ? 'native' : 'development'
}

function remoteOpenAuditResult(kind: RemoteConnectorKind) {
  return kind === 'development' ? '开发模拟连接器' : '真实连接器'
}

function remoteAuditTarget(assetName: string, protocol: RemoteProtocol) {
  return `${assetName} / ${protocol}`
}

function remoteActivityForAction(
  actionInput: unknown,
  payload: Record<string, unknown>,
  settings: RemoteWorkspaceState['settings'],
): RemoteActivitySpec | null {
  if (!isRemoteWorkspaceActivityAction(actionInput)) return null

  switch (actionInput) {
    case 'desktop-window-switch':
      return {
        type: 'desktop',
        title: '切换窗口',
        detail: remotePayloadText(payload, 'windowTitle', '切换到远程桌面窗口'),
        auditAction: '切换远程窗口',
        result: '成功',
        protocols: REMOTE_DESKTOP_PROTOCOLS,
      }
    case 'desktop-resolution':
      return {
        type: 'settings',
        title: '调整分辨率',
        detail: `分辨率切换为 ${remotePayloadText(payload, 'resolution', settings.resolution)}`,
        auditAction: '调整远程分辨率',
        result: '成功',
        protocols: REMOTE_DESKTOP_PROTOCOLS,
      }
    case 'kubectl-get-pods':
      return {
        type: 'kubernetes',
        title: 'kubectl get pods',
        detail: `namespace=${remotePayloadText(payload, 'namespace', 'default')}`,
        auditAction: 'kubectl get pods',
        result: '成功',
        protocols: ['Kubernetes'],
      }
    case 'kubectl-describe-pod':
      return {
        type: 'kubernetes',
        title: 'kubectl describe pod',
        detail: remotePayloadText(payload, 'podName', '查看 Pod 详情'),
        auditAction: 'kubectl describe pod',
        result: '成功',
        protocols: ['Kubernetes'],
      }
    case 'db-select':
      return {
        type: 'database',
        title: 'SELECT 查询',
        detail: remotePayloadText(payload, 'sql', 'select * from business_table limit 20'),
        auditAction: '执行数据库查询',
        result: '成功',
        protocols: ['Database'],
      }
    case 'db-dangerous-sql':
      return {
        type: 'database',
        title: '高危 SQL 阻断',
        detail: remotePayloadText(payload, 'sql', 'DROP/TRUNCATE/DELETE 操作触发复核'),
        auditAction: '阻断高危 SQL',
        result: '已阻断',
        protocols: ['Database'],
      }
    case 'remote-app-window':
      return {
        type: 'remote-app',
        title: 'RemoteApp 窗口',
        detail: remotePayloadText(payload, 'windowTitle', '切换远程应用窗口'),
        auditAction: '切换 RemoteApp 窗口',
        result: '成功',
        protocols: ['RemoteApp'],
      }
  }
}

function remotePayloadText(payload: Record<string, unknown>, key: string, fallback: string) {
  const value = payload[key]
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function currentTime() {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Shanghai',
  }).format(new Date())
}

function connectorGateway(category: Asset['category'], mode: 'terminal' | 'file' = 'terminal') {
  if (mode === 'file' && category === 'SSH') return 'KoKo Web SFTP'
  if (category !== 'Web') return getProtocolGateway(category)

  return 'Web Proxy Connector'
}

function connectorSessionMessage(
  asset: Asset,
  policyMessage: string,
  mode: 'terminal' | 'file',
  localSsh: SshAssetBinding | null,
) {
  if (!localSsh || asset.category !== 'SSH') return policyMessage
  const target = `${localSsh.username}@${localSsh.address}:${localSsh.port}`
  return mode === 'file' ? `文件管理已打开：${target}` : `本地 SSH 直连已建立：${target}`
}

function sessionTarget(asset: Asset, localSsh: SshAssetBinding | null) {
  if (localSsh && asset.category === 'SSH') return `${localSsh.username}@${localSsh.address}:${localSsh.port}`
  return asset.address
}

function sessionPrompt(asset: Asset, localSsh: SshAssetBinding | null) {
  if (asset.category === 'SSH') return `${sessionTarget(asset, localSsh)}:~$`
  if (asset.category === 'Database') return `${asset.name}>`
  if (asset.category === 'Kubernetes') return 'Kubernetes#'
  return `${asset.name}>`
}

function createSessionTranscript(asset: Asset, session: ConnectorSession, localSsh: SshAssetBinding | null) {
  const target = sessionTarget(asset, localSsh)
  const prompt = sessionPrompt(asset, localSsh)
  return [
    `Connecting to ${target}`,
    `${session.gateway} session ${session.sessionId} established.`,
    'Recording manifest: active',
    `${prompt} pwd`,
    localSsh ? `/home/${localSsh.username}` : '/',
    `${prompt} whoami`,
    localSsh?.username ?? 'jumpserver',
  ]
}

function appendTranscript(current: string[], next: string[]) {
  return [...current, ...next].filter(Boolean).slice(-200)
}

function toRemoteFileEntry(entry: SshFileEntry): RemoteFileEntry {
  return {
    name: entry.name,
    path: entry.path,
    type: entry.type === 'directory' ? '目录' : '文件',
    size: entry.type === 'directory' ? '-' : formatByteSize(entry.size),
    owner: entry.owner,
    modified: entry.modified,
  }
}

function buildRemoteFilePath(directory: string, fileName: string): { ok: true; path: string } | { ok: false; error: string } {
  const name = fileName.trim()
  if (!name || name.length > 120 || /[/\0\r\n]/.test(name)) {
    return { ok: false, error: '文件名不合法' }
  }
  if (!directory.startsWith('/') || /[\0\r\n]/.test(directory)) {
    return { ok: false, error: '当前目录不合法' }
  }
  return {
    ok: true,
    path: `${directory.replace(/\/+$/g, '')}/${name}`,
  }
}

function remoteParentPath(path: string) {
  const normalized = path.replace(/\/+$/g, '') || '/'
  const separator = normalized.lastIndexOf('/')
  if (separator <= 0) return '/'
  return normalized.slice(0, separator)
}

function formatByteSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function createSessionId(sequence: number, assetId: string) {
  return `S-${String(sequence).padStart(6, '0')}-${assetId}`
}

function createSshAssetId(binding: SshAssetBinding) {
  return `ssh-${safeAssetId(binding.address)}-${binding.port}-${safeAssetId(binding.username)}`
}

function safeAssetId(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset'
}

function sshPlatformFromKernel(kernel: string) {
  if (kernel.toLowerCase().includes('linux')) return 'Linux'
  return kernel.split(/\s+/).find(Boolean) ?? 'Linux'
}
