# Remote Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Luna-style remote workspace with real SSH/SFTP support and audit-complete simulated RDP, VNC, Kubernetes, Database, and RemoteApp sessions.

**Architecture:** Add a backend `RemoteWorkspace` model that owns sessions, tabs, protocol activity, and per-session replay events. Keep SSH/SFTP on the existing local bridge, route non-SSH protocols through explicit development connectors, and have the React workspace render only backend state. Audit Center reads the same session and recording state so online monitoring and replay are consistent with the workspace.

**Tech Stack:** TypeScript, React, Vite, Node HTTP API, Vitest, Playwright, existing `server/store.ts`, `server/recording.ts`, `server/audit-center.ts`, `src/App.tsx`, `src/api.ts`.

---

## File Structure

- Create `server/remote-workspace.ts`: protocol/session/tab/activity types plus pure helpers for opening, closing, and appending protocol activity.
- Create `server/remote-workspace.test.ts`: backend tests for all protocol session types and close behavior.
- Modify `server/store.ts`: add `remoteWorkspace` state, wire open/close/activity methods, preserve existing SSH/SFTP behavior.
- Modify `server/api.ts`: expose workspace endpoints for open, close, activity, tab activation, and settings.
- Modify `server/audit-center.ts`: include remote workspace sessions in online monitoring and replay lists.
- Modify `server/audit-center.test.ts`: verify replay and online monitoring include simulated protocols.
- Modify `src/api.ts`: add typed API client methods for remote workspace endpoints.
- Create `src/remoteWorkspace.ts`: frontend helpers for assets, tabs, protocol labels, and menu actions.
- Create `src/remoteWorkspace.test.ts`: unit tests for frontend workspace helpers.
- Modify `src/App.tsx`: refactor `WorkbenchSection` into a Luna-style shell consuming `remoteWorkspace`.
- Modify `src/App.css`: Luna layout, protocol panes, tabbar, desktop canvas, K8s explorer, DB explorer.
- Modify `tests/e2e/pages/PamApp.ts`: page object helpers for multi-protocol tabs and audit replay.
- Modify `tests/e2e/workbench/workbench-shell.spec.ts`: assert menu and tab behavior.
- Add `tests/e2e/workbench/protocol-workspace.spec.ts`: RDP, VNC, Kubernetes, Database, RemoteApp audit-closed E2E.
- Modify `tests/e2e/audit/audit-replay.spec.ts`: assert replay can display protocol-specific event details.

The current workspace is not a Git repository. Commit steps below should be run only after the project is placed in a Git worktree. Until then, record changed files after each task with `find . -type f -newermt '<task start time>'`.

---

### Task 1: Backend Remote Workspace Domain

**Files:**
- Create: `server/remote-workspace.ts`
- Create: `server/remote-workspace.test.ts`
- Modify: `server/store.ts`

- [ ] **Step 1: Write failing tests for session creation and tab state**

Add `server/remote-workspace.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { Asset } from '../src/data'
import {
  appendRemoteActivity,
  closeRemoteSession,
  createDefaultRemoteWorkspace,
  openRemoteSession,
} from './remote-workspace'

const linuxAsset: Asset = {
  id: 'ssh-qa',
  name: 'QA Linux SSH',
  address: '127.0.0.1:2222',
  platform: 'Linux',
  category: 'SSH',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 1,
  risk: '低',
}

const windowsAsset: Asset = {
  id: 'rdp-win',
  name: 'Windows 2022',
  address: '172.17.200.59',
  platform: 'Windows',
  category: 'RDP',
  org: 'R&D Team',
  connectivity: 'Ok',
  accounts: 4,
  risk: '中',
}

describe('remote workspace domain', () => {
  it('opens protocol sessions with an active tab and connector disclosure', () => {
    const workspace = createDefaultRemoteWorkspace()
    const next = openRemoteSession(workspace, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000001-rdp-win',
      now: '10:01:00',
      connectorKind: 'development',
    })

    expect(next.activeSessionId).toBe('S-000001-rdp-win')
    expect(next.tabs).toEqual([
      {
        id: 'S-000001-rdp-win',
        sessionId: 'S-000001-rdp-win',
        title: 'Windows 2022',
        protocol: 'RDP',
        assetId: 'rdp-win',
        active: true,
        closed: false,
      },
    ])
    expect(next.sessions[0]).toMatchObject({
      sessionId: 'S-000001-rdp-win',
      protocol: 'RDP',
      connectorKind: 'development',
      connectorLabel: '开发模拟连接器',
      status: '已连接',
    })
  })

  it('keeps only one active tab after opening multiple sessions', () => {
    const first = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: linuxAsset,
      protocol: 'SSH',
      sessionId: 'S-000001-ssh',
      now: '10:01:00',
      connectorKind: 'native',
    })
    const second = openRemoteSession(first, {
      asset: windowsAsset,
      protocol: 'RDP',
      sessionId: 'S-000002-rdp',
      now: '10:02:00',
      connectorKind: 'development',
    })

    expect(second.tabs.map((tab) => [tab.id, tab.active])).toEqual([
      ['S-000001-ssh', false],
      ['S-000002-rdp', true],
    ])
  })

  it('appends activity and closes a session without deleting replay evidence', () => {
    const opened = openRemoteSession(createDefaultRemoteWorkspace(), {
      asset: windowsAsset,
      protocol: 'VNC',
      sessionId: 'S-000003-vnc',
      now: '10:03:00',
      connectorKind: 'development',
    })
    const withActivity = appendRemoteActivity(opened, 'S-000003-vnc', {
      id: 'A-1',
      type: 'desktop',
      title: '窗口切换',
      detail: 'Settings window focused',
      at: '10:04:00',
    })
    const closed = closeRemoteSession(withActivity, 'S-000003-vnc', '10:05:00')

    expect(closed.sessions[0].status).toBe('已关闭')
    expect(closed.tabs[0].closed).toBe(true)
    expect(closed.activities['S-000003-vnc']).toHaveLength(2)
    expect(closed.activities['S-000003-vnc'][1]).toMatchObject({ type: 'lifecycle', title: '会话关闭' })
  })
})
```

- [ ] **Step 2: Run the failing test**

Run:

```bash
npm test -- server/remote-workspace.test.ts
```

Expected: FAIL because `server/remote-workspace.ts` does not exist.

- [ ] **Step 3: Create the domain module**

Create `server/remote-workspace.ts`:

```ts
import type { Asset } from '../src/data'

export type RemoteProtocol = 'SSH' | 'SFTP' | 'RDP' | 'VNC' | 'Kubernetes' | 'Database' | 'RemoteApp'
export type RemoteConnectorKind = 'native' | 'development'
export type RemoteSessionStatus = '已连接' | '等待审批' | '连接失败' | '已关闭'
export type RemoteActivityType = 'lifecycle' | 'terminal' | 'file' | 'desktop' | 'kubernetes' | 'database' | 'remote-app' | 'settings'

export type RemoteSession = {
  sessionId: string
  assetId: string
  assetName: string
  protocol: RemoteProtocol
  connectorKind: RemoteConnectorKind
  connectorLabel: string
  status: RemoteSessionStatus
  startedAt: string
  closedAt: string
  user: string
  gateway: string
  message: string
}

export type RemoteTab = {
  id: string
  sessionId: string
  title: string
  protocol: RemoteProtocol
  assetId: string
  active: boolean
  closed: boolean
}

export type RemoteActivity = {
  id: string
  type: RemoteActivityType
  title: string
  detail: string
  at: string
}

export type RemoteWorkspaceState = {
  activeSessionId: string
  sessions: RemoteSession[]
  tabs: RemoteTab[]
  activities: Record<string, RemoteActivity[]>
  settings: {
    language: 'zh' | 'en'
    theme: 'dark' | 'light' | 'contrast'
    density: 'normal' | 'compact'
    watermark: boolean
    recording: boolean
    resolution: '1366x768' | '1600x900' | '1920x1080'
  }
}

export type OpenRemoteSessionInput = {
  asset: Asset
  protocol: RemoteProtocol
  sessionId: string
  now: string
  connectorKind: RemoteConnectorKind
  status?: RemoteSessionStatus
  message?: string
}

export function createDefaultRemoteWorkspace(): RemoteWorkspaceState {
  return {
    activeSessionId: '',
    sessions: [],
    tabs: [],
    activities: {},
    settings: {
      language: 'zh',
      theme: 'dark',
      density: 'normal',
      watermark: true,
      recording: true,
      resolution: '1600x900',
    },
  }
}

export function normalizeRemoteWorkspace(value: Partial<RemoteWorkspaceState> | undefined): RemoteWorkspaceState {
  const fallback = createDefaultRemoteWorkspace()
  return {
    ...fallback,
    ...(value ?? {}),
    settings: {
      ...fallback.settings,
      ...(value?.settings ?? {}),
    },
    sessions: value?.sessions ?? fallback.sessions,
    tabs: value?.tabs ?? fallback.tabs,
    activities: value?.activities ?? fallback.activities,
  }
}

export function openRemoteSession(workspace: RemoteWorkspaceState, input: OpenRemoteSessionInput): RemoteWorkspaceState {
  const connectorLabel = input.connectorKind === 'native' ? '本地真实连接器' : '开发模拟连接器'
  const session: RemoteSession = {
    sessionId: input.sessionId,
    assetId: input.asset.id,
    assetName: input.asset.name,
    protocol: input.protocol,
    connectorKind: input.connectorKind,
    connectorLabel,
    status: input.status ?? '已连接',
    startedAt: input.now,
    closedAt: '',
    user: 'Administrator',
    gateway: remoteGateway(input.protocol),
    message: input.message ?? `${connectorLabel}已建立：${input.asset.name}`,
  }
  const tab: RemoteTab = {
    id: input.sessionId,
    sessionId: input.sessionId,
    title: input.asset.name,
    protocol: input.protocol,
    assetId: input.asset.id,
    active: true,
    closed: false,
  }
  const initialActivity: RemoteActivity = {
    id: `${input.sessionId}-open`,
    type: 'lifecycle',
    title: '会话开始',
    detail: `${session.gateway} · ${session.message}`,
    at: input.now,
  }

  return {
    ...workspace,
    activeSessionId: input.sessionId,
    sessions: [session, ...workspace.sessions.filter((item) => item.sessionId !== input.sessionId)],
    tabs: [tab, ...workspace.tabs.filter((item) => item.sessionId !== input.sessionId)]
      .map((item) => ({ ...item, active: item.sessionId === input.sessionId })),
    activities: {
      ...workspace.activities,
      [input.sessionId]: [initialActivity, ...(workspace.activities[input.sessionId] ?? [])],
    },
  }
}

export function activateRemoteTab(workspace: RemoteWorkspaceState, sessionId: string): RemoteWorkspaceState {
  if (!workspace.tabs.some((tab) => tab.sessionId === sessionId && !tab.closed)) return workspace
  return {
    ...workspace,
    activeSessionId: sessionId,
    tabs: workspace.tabs.map((tab) => ({ ...tab, active: tab.sessionId === sessionId && !tab.closed })),
  }
}

export function closeRemoteSession(workspace: RemoteWorkspaceState, sessionId: string, now: string): RemoteWorkspaceState {
  const closingActivity: RemoteActivity = {
    id: `${sessionId}-close-${workspace.activities[sessionId]?.length ?? 0}`,
    type: 'lifecycle',
    title: '会话关闭',
    detail: '用户关闭远程工作台标签页',
    at: now,
  }
  const nextTabs = workspace.tabs.map((tab) => tab.sessionId === sessionId ? { ...tab, active: false, closed: true } : tab)
  const nextActive = nextTabs.find((tab) => !tab.closed)?.sessionId ?? ''
  return {
    ...workspace,
    activeSessionId: nextActive,
    sessions: workspace.sessions.map((session) =>
      session.sessionId === sessionId ? { ...session, status: '已关闭', closedAt: now } : session,
    ),
    tabs: nextTabs.map((tab) => ({ ...tab, active: tab.sessionId === nextActive })),
    activities: {
      ...workspace.activities,
      [sessionId]: [...(workspace.activities[sessionId] ?? []), closingActivity],
    },
  }
}

export function appendRemoteActivity(
  workspace: RemoteWorkspaceState,
  sessionId: string,
  activity: RemoteActivity,
): RemoteWorkspaceState {
  return {
    ...workspace,
    activities: {
      ...workspace.activities,
      [sessionId]: [...(workspace.activities[sessionId] ?? []), activity],
    },
  }
}

export function remoteGateway(protocol: RemoteProtocol) {
  const gateways: Record<RemoteProtocol, string> = {
    SSH: 'KoKo / Luna Web SSH',
    SFTP: 'KoKo Web SFTP',
    RDP: 'Lion Web RDP',
    VNC: 'Lion Web VNC',
    Kubernetes: 'KoKo Kubernetes Proxy',
    Database: 'Chen Database Proxy',
    RemoteApp: 'RemoteApp Gateway',
  }
  return gateways[protocol]
}
```

- [ ] **Step 4: Add remote workspace to store state**

Modify `server/store.ts` imports:

```ts
import {
  activateRemoteTab,
  appendRemoteActivity,
  closeRemoteSession,
  createDefaultRemoteWorkspace,
  normalizeRemoteWorkspace,
  openRemoteSession,
  type RemoteActivity,
  type RemoteProtocol,
  type RemoteWorkspaceState,
} from './remote-workspace'
```

Modify `PamState`:

```ts
  remoteWorkspace: RemoteWorkspaceState
```

Modify `createInitialState()`:

```ts
    remoteWorkspace: createDefaultRemoteWorkspace(),
```

Modify `createRestoredInitialState()` after `fileBrowser` normalization:

```ts
      remoteWorkspace: normalizeRemoteWorkspace(payload.remoteWorkspace),
```

- [ ] **Step 5: Run tests**

Run:

```bash
npm test -- server/remote-workspace.test.ts
```

Expected: PASS, 3 tests pass.

- [ ] **Step 6: Commit or record files**

Run in a Git worktree:

```bash
git add server/remote-workspace.ts server/remote-workspace.test.ts server/store.ts
git commit -m "feat: add remote workspace domain"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 2: Backend Workspace Open, Close, Activate, and Protocol Activity

**Files:**
- Modify: `server/store.ts`
- Modify: `server/api.ts`
- Test: `server/store.test.ts`
- Test: `server/api.test.ts`

- [ ] **Step 1: Write store tests for simulated protocols**

Append to `server/store.test.ts`:

```ts
import type { RemoteProtocol } from './remote-workspace'

describe('remote workspace store actions', () => {
  it.each([
    ['RDP', 'Windows 2022'],
    ['VNC', 'Windows 2022'],
    ['Kubernetes', 'Kubernetes'],
    ['Database', 'DB-PostgreSQL'],
    ['RemoteApp', 'Navicat Premium 16'],
  ] satisfies Array<[RemoteProtocol, string]>)('opens %s with a development connector and audit event', (protocol, assetName) => {
    const store = createPamStore()
    const asset = store.getState().assets.find((item) => item.name === assetName)
    expect(asset).toBeDefined()
    if (!asset) throw new Error(`asset missing: ${assetName}`)

    const state = store.openRemoteWorkspaceSession(asset.id, protocol)

    expect(state.remoteWorkspace.activeSessionId).toMatch(/^S-/)
    expect(state.remoteWorkspace.sessions[0]).toMatchObject({
      assetId: asset.id,
      protocol,
      connectorKind: 'development',
      connectorLabel: '开发模拟连接器',
      status: '已连接',
    })
    expect(state.auditLogs[0]).toMatchObject({
      action: '打开远程工作台会话',
      target: `${asset.name} / ${protocol}`,
      result: '开发模拟连接器',
    })
  })

  it('closes an active remote workspace session and removes it from online state', () => {
    const store = createPamStore()
    const asset = store.getState().assets.find((item) => item.name === 'Windows 2022')
    expect(asset).toBeDefined()
    if (!asset) throw new Error('Windows 2022 asset missing')
    const opened = store.openRemoteWorkspaceSession(asset.id, 'RDP')
    const sessionId = opened.remoteWorkspace.activeSessionId

    const closed = store.closeRemoteWorkspaceSession(sessionId)

    expect(closed.remoteWorkspace.sessions.find((session) => session.sessionId === sessionId)?.status).toBe('已关闭')
    expect(closed.remoteWorkspace.tabs.find((tab) => tab.sessionId === sessionId)?.closed).toBe(true)
    expect(closed.auditCenter.onlineSessions.some((session) => session.sessionId === sessionId)).toBe(false)
    expect(closed.auditLogs[0]).toMatchObject({ action: '关闭远程工作台会话', result: '成功' })
  })

  it('appends protocol-specific activity for Kubernetes and Database sessions', () => {
    const store = createPamStore()
    const k8s = store.getState().assets.find((item) => item.name === 'Kubernetes')
    const db = store.getState().assets.find((item) => item.name === 'DB-PostgreSQL')
    expect(k8s).toBeDefined()
    expect(db).toBeDefined()
    if (!k8s || !db) throw new Error('protocol assets missing')

    const k8sOpened = store.openRemoteWorkspaceSession(k8s.id, 'Kubernetes')
    const k8sState = store.runRemoteWorkspaceActivity(k8sOpened.remoteWorkspace.activeSessionId, 'kubectl-get-pods')
    expect(k8sState.remoteWorkspace.activities[k8sOpened.remoteWorkspace.activeSessionId].at(-1)).toMatchObject({
      type: 'kubernetes',
      title: 'kubectl get pods',
    })

    const dbOpened = store.openRemoteWorkspaceSession(db.id, 'Database')
    const dbState = store.runRemoteWorkspaceActivity(dbOpened.remoteWorkspace.activeSessionId, 'db-select')
    expect(dbState.remoteWorkspace.activities[dbOpened.remoteWorkspace.activeSessionId].at(-1)).toMatchObject({
      type: 'database',
      title: 'SELECT 查询',
    })
  })
})
```

- [ ] **Step 2: Write API tests**

Append to `server/api.test.ts`:

```ts
import type { RemoteProtocol } from './remote-workspace'

describe('remote workspace API', () => {
  it('opens, activates, appends activity, and closes a remote workspace session', async () => {
    const store = createPamStore()
    const asset = store.getState().assets.find((item) => item.name === 'Windows 2022')
    expect(asset).toBeDefined()
    if (!asset) throw new Error('Windows 2022 asset missing')

    const opened = await dispatchApi(store, 'POST', '/api/remote-workspace/open', {
      assetId: asset.id,
      protocol: 'RDP' satisfies RemoteProtocol,
    })
    expect(opened.status).toBe(200)
    const openedBody = opened.body as ReturnType<typeof store.getState>
    const sessionId = openedBody.remoteWorkspace.activeSessionId
    expect(sessionId).toMatch(/^S-/)

    const activity = await dispatchApi(store, 'POST', '/api/remote-workspace/activity', {
      sessionId,
      action: 'desktop-window-switch',
    })
    expect(activity.status).toBe(200)
    const activityBody = activity.body as ReturnType<typeof store.getState>
    expect(activityBody.remoteWorkspace.activities[sessionId].at(-1)?.title).toBe('窗口切换')

    const closed = await dispatchApi(store, 'POST', '/api/remote-workspace/close', { sessionId })
    expect(closed.status).toBe(200)
    const closedBody = closed.body as ReturnType<typeof store.getState>
    expect(closedBody.remoteWorkspace.tabs.find((tab) => tab.sessionId === sessionId)?.closed).toBe(true)
  })
})
```

- [ ] **Step 3: Run failing backend tests**

Run:

```bash
npm test -- server/store.test.ts server/api.test.ts
```

Expected: FAIL because store/API methods do not exist.

- [ ] **Step 4: Add store methods**

Inside `createPamStore()` in `server/store.ts`, add:

```ts
  const openRemoteWorkspaceSession = (assetId: string, protocol: RemoteProtocol) => {
    const asset = state.assets.find((item) => item.id === assetId)
    if (!asset) return getState()
    const connectorKind = protocol === 'SSH' || protocol === 'SFTP' ? 'native' : 'development'
    const sessionId = createSessionId(state.recordingStorage.sequence + 1, `${protocol.toLowerCase()}-${assetId}`)
    const workspace = openRemoteSession(state.remoteWorkspace, {
      asset,
      protocol,
      sessionId,
      now: currentTime(),
      connectorKind,
      message: connectorKind === 'development'
        ? `开发模拟连接器已建立：${asset.name}`
        : `本地真实连接器已建立：${asset.name}`,
    })
    const nextState = {
      ...state,
      remoteWorkspace: workspace,
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: state.auth.currentUser,
        action: '打开远程工作台会话',
        target: `${asset.name} / ${protocol}`,
        result: connectorKind === 'development' ? '开发模拟连接器' : '真实连接器',
      }),
    )
  }

  const closeRemoteWorkspaceSession = (sessionId: string) => {
    const session = state.remoteWorkspace.sessions.find((item) => item.sessionId === sessionId)
    const workspace = closeRemoteSession(state.remoteWorkspace, sessionId, currentTime())
    const nextState = {
      ...state,
      remoteWorkspace: workspace,
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: state.auth.currentUser,
        action: '关闭远程工作台会话',
        target: session ? `${session.assetName} / ${session.protocol}` : sessionId,
        result: '成功',
      }),
    )
  }

  const activateRemoteWorkspaceTab = (sessionId: string) => {
    return commit({
      ...state,
      remoteWorkspace: activateRemoteTab(state.remoteWorkspace, sessionId),
    })
  }

  const runRemoteWorkspaceActivity = (sessionId: string, action: string) => {
    const session = state.remoteWorkspace.sessions.find((item) => item.sessionId === sessionId)
    if (!session) return getState()
    const activity = createProtocolActivity(session, action, currentTime(), state.remoteWorkspace.activities[sessionId]?.length ?? 0)
    const nextState = {
      ...state,
      remoteWorkspace: appendRemoteActivity(state.remoteWorkspace, sessionId, activity),
    } satisfies PamState

    return commit(
      withAudit(nextState, {
        user: state.auth.currentUser,
        action: remoteActivityAuditAction(activity.type),
        target: `${session.assetName} / ${activity.title}`,
        result: '成功',
      }),
    )
  }
```

Add helper functions near the bottom of `server/store.ts`:

```ts
function createProtocolActivity(session: { sessionId: string; protocol: RemoteProtocol }, action: string, at: string, index: number): RemoteActivity {
  const id = `${session.sessionId}-${action}-${index + 1}`
  const table: Record<string, RemoteActivity> = {
    'desktop-window-switch': { id, type: 'desktop', title: '窗口切换', detail: 'Settings window focused', at },
    'desktop-resolution': { id, type: 'desktop', title: '分辨率调整', detail: 'Resolution changed to 1600x900', at },
    'kubectl-get-pods': { id, type: 'kubernetes', title: 'kubectl get pods', detail: 'coredns 1/1 Running\\nkube-apiserver 1/1 Running', at },
    'kubectl-describe-pod': { id, type: 'kubernetes', title: 'kubectl describe pod', detail: 'Name: coredns\\nNamespace: kube-system\\nStatus: Running', at },
    'db-select': { id, type: 'database', title: 'SELECT 查询', detail: 'SELECT * FROM information_schema.sql_parts LIMIT 10; rows=10', at },
    'db-dangerous-sql': { id, type: 'database', title: '危险 SQL 复核', detail: 'DROP TABLE matched command review policy', at },
    'remote-app-window': { id, type: 'remote-app', title: '应用窗口激活', detail: 'Navicat Premium 16 activated', at },
  }
  return table[action] ?? {
    id,
    type: session.protocol === 'Database' ? 'database' : session.protocol === 'Kubernetes' ? 'kubernetes' : 'desktop',
    title: '协议活动',
    detail: `${session.protocol} activity: ${action}`,
    at,
  }
}

function remoteActivityAuditAction(type: RemoteActivity['type']) {
  if (type === 'database') return '数据库查询'
  if (type === 'kubernetes') return 'Kubernetes 命令'
  if (type === 'desktop') return '图形会话操作'
  if (type === 'file') return '文件传输'
  if (type === 'terminal') return '执行终端命令'
  return '远程会话操作'
}
```

Expose methods in the returned store object:

```ts
    openRemoteWorkspaceSession,
    closeRemoteWorkspaceSession,
    activateRemoteWorkspaceTab,
    runRemoteWorkspaceActivity,
```

- [ ] **Step 5: Add API routes**

Modify `server/api.ts` imports:

```ts
import type { RemoteProtocol } from './remote-workspace'
```

Add routes before audit-center routes:

```ts
  if (method === 'POST' && pathname === '/api/remote-workspace/open') {
    return json(200, store.openRemoteWorkspaceSession(String(body.assetId ?? ''), body.protocol as RemoteProtocol))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/close') {
    return json(200, store.closeRemoteWorkspaceSession(String(body.sessionId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/activate') {
    return json(200, store.activateRemoteWorkspaceTab(String(body.sessionId ?? '')))
  }

  if (method === 'POST' && pathname === '/api/remote-workspace/activity') {
    return json(200, store.runRemoteWorkspaceActivity(String(body.sessionId ?? ''), String(body.action ?? '')))
  }
```

- [ ] **Step 6: Run backend tests**

Run:

```bash
npm test -- server/remote-workspace.test.ts server/store.test.ts server/api.test.ts
```

Expected: PASS for new and existing tests.

- [ ] **Step 7: Commit or record files**

Run in a Git worktree:

```bash
git add server/store.ts server/api.ts server/store.test.ts server/api.test.ts
git commit -m "feat: expose remote workspace session actions"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 3: Audit Center Integration for Remote Workspace

**Files:**
- Modify: `server/audit-center.ts`
- Modify: `server/audit-center.test.ts`

- [ ] **Step 1: Write audit center tests**

Append to `server/audit-center.test.ts`:

```ts
describe('remote workspace audit center integration', () => {
  it('shows simulated protocol sessions in online monitoring and replay', () => {
    const store = createPamStore()
    const asset = store.getState().assets.find((item) => item.name === 'Windows 2022')
    expect(asset).toBeDefined()
    if (!asset) throw new Error('Windows 2022 asset missing')
    const opened = store.openRemoteWorkspaceSession(asset.id, 'RDP')
    const sessionId = opened.remoteWorkspace.activeSessionId
    store.runRemoteWorkspaceActivity(sessionId, 'desktop-window-switch')

    const view = store.getAuditCenter()

    expect(view.onlineSessions.some((session) => session.sessionId === sessionId && session.gateway === 'Lion Web RDP')).toBe(true)
    const replay = view.recordingReplay.find((session) => session.sessionId === sessionId)
    expect(replay).toBeDefined()
    expect(replay?.events.map((event) => event.detail)).toContain('窗口切换：Settings window focused')
  })

  it('removes closed remote workspace sessions from online monitoring but keeps replay', () => {
    const store = createPamStore()
    const asset = store.getState().assets.find((item) => item.name === 'DB-PostgreSQL')
    expect(asset).toBeDefined()
    if (!asset) throw new Error('DB asset missing')
    const opened = store.openRemoteWorkspaceSession(asset.id, 'Database')
    const sessionId = opened.remoteWorkspace.activeSessionId
    store.runRemoteWorkspaceActivity(sessionId, 'db-select')
    store.closeRemoteWorkspaceSession(sessionId)

    const view = store.getAuditCenter()

    expect(view.onlineSessions.some((session) => session.sessionId === sessionId)).toBe(false)
    expect(view.recordingReplay.some((session) => session.sessionId === sessionId)).toBe(true)
  })
})
```

- [ ] **Step 2: Run failing audit tests**

Run:

```bash
npm test -- server/audit-center.test.ts
```

Expected: FAIL because `buildAuditCenterView()` ignores `remoteWorkspace`.

- [ ] **Step 3: Include remote sessions in online monitoring**

Modify `buildOnlineSessions()` in `server/audit-center.ts` to append remote workspace sessions:

```ts
  const remoteOnline = state.remoteWorkspace.sessions
    .filter((session) => session.status === '已连接' || session.status === '等待审批')
    .map((session) => {
      const events = state.remoteWorkspace.activities[session.sessionId] ?? []
      return {
        sessionId: session.sessionId,
        assetId: session.assetId,
        assetName: session.assetName,
        user: session.user,
        gateway: session.gateway,
        mode: session.protocol === 'SFTP' ? 'file' as const : 'terminal' as const,
        status: session.status === '已关闭' ? '连接失败' as const : session.status,
        startedAt: session.startedAt,
        lastActivity: events.at(-1)?.at ?? session.startedAt,
        commands: events.filter((event) => event.type === 'terminal' || event.type === 'kubernetes' || event.type === 'database').length,
        fileEvents: events.filter((event) => event.type === 'file').length,
        recordingHash: events.at(-1)?.id ?? '',
        monitored: monitoredSessionId === session.sessionId,
      }
    })

  return [...legacyOnline, ...remoteOnline]
```

Use the existing single-session result as `legacyOnline`:

```ts
  const legacyOnline = !session || (session.status !== '已连接' && session.status !== '等待审批') ? [] : [{
    sessionId: session.sessionId,
    assetId: session.assetId,
    assetName: assetName(state, session.assetId),
    user: state.auth.currentUser,
    gateway: session.gateway,
    mode: session.mode,
    status: session.status,
    startedAt: session.startedAt,
    lastActivity: lastEvent ? recordingTime(lastEvent) : session.startedAt,
    commands: events.filter(isCommandRecording).length,
    fileEvents: events.filter((event) => isFileTransferRecording(event) || isFileListRecording(event)).length,
    recordingHash: lastEvent?.integrityHash ?? '',
    monitored: monitoredSessionId === session.sessionId,
  }]
```

- [ ] **Step 4: Include remote activity in replay sessions**

Modify `buildReplaySessions()` to merge remote sessions:

```ts
  const remoteReplay = state.remoteWorkspace.sessions.map((session) => {
    const events = state.remoteWorkspace.activities[session.sessionId] ?? []
    return {
      sessionId: session.sessionId,
      assetId: session.assetId,
      assetName: session.assetName,
      gateway: session.gateway,
      startedAt: session.startedAt,
      eventCount: events.length,
      replayable: events.length > 0,
      status: events.length > 0 ? '内存证据' : '证据缺失',
      lastHash: events.at(-1)?.id ?? '',
      events: events.map((event) => ({
        type: event.type,
        time: event.at,
        detail: `${event.title}：${event.detail}`,
        hash: event.id,
        persisted: false,
      })),
    }
  })

  return [...recordingReplay, ...remoteReplay]
```

Name the existing return value `recordingReplay` before appending remote sessions.

- [ ] **Step 5: Run audit tests**

Run:

```bash
npm test -- server/audit-center.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit or record files**

Run in a Git worktree:

```bash
git add server/audit-center.ts server/audit-center.test.ts
git commit -m "feat: surface remote workspace sessions in audit center"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 4: Frontend API Client and Workspace Helpers

**Files:**
- Modify: `src/api.ts`
- Create: `src/remoteWorkspace.ts`
- Create: `src/remoteWorkspace.test.ts`

- [ ] **Step 1: Write frontend helper tests**

Create `src/remoteWorkspace.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { Asset } from './data'
import {
  buildProtocolEntrances,
  buildRemoteAssetGroups,
  remoteProtocolLabel,
  remoteTabTitle,
} from './remoteWorkspace'

const assets: Asset[] = [
  { id: 'ssh', name: 'Ubuntu 22.04', address: '10.0.0.1', platform: 'Linux', category: 'SSH', org: 'R&D Team', connectivity: 'Ok', accounts: 1, risk: '低' },
  { id: 'win', name: 'Windows 2022', address: '10.0.0.2', platform: 'Windows', category: 'RDP', org: 'R&D Team', connectivity: 'Ok', accounts: 1, risk: '中' },
  { id: 'db', name: 'DB-PostgreSQL', address: '10.0.0.3', platform: 'PostgreSQL', category: 'Database', org: 'R&D Team', connectivity: 'Ok', accounts: 1, risk: '中' },
]

describe('remote workspace frontend helpers', () => {
  it('builds asset groups for the Luna tree', () => {
    const groups = buildRemoteAssetGroups(assets)

    expect(groups.map((group) => [group.label, group.assets.map((asset) => asset.name)])).toEqual([
      ['SSH (1)', ['Ubuntu 22.04']],
      ['RDP (1)', ['Windows 2022']],
      ['Database (1)', ['DB-PostgreSQL']],
    ])
  })

  it('maps asset categories to protocol entrances', () => {
    expect(buildProtocolEntrances(assets[0]).map((item) => item.protocol)).toEqual(['SSH', 'SFTP'])
    expect(buildProtocolEntrances(assets[1]).map((item) => item.protocol)).toEqual(['RDP', 'VNC'])
    expect(buildProtocolEntrances(assets[2]).map((item) => item.protocol)).toEqual(['Database'])
  })

  it('formats protocol labels and tab titles', () => {
    expect(remoteProtocolLabel('Kubernetes')).toBe('Kubernetes')
    expect(remoteProtocolLabel('Database')).toBe('Database Explorer')
    expect(remoteTabTitle({ title: 'DB-PostgreSQL', protocol: 'Database' })).toBe('DB-PostgreSQL · Database Explorer')
  })
})
```

- [ ] **Step 2: Run failing frontend helper tests**

Run:

```bash
npm test -- src/remoteWorkspace.test.ts
```

Expected: FAIL because `src/remoteWorkspace.ts` does not exist.

- [ ] **Step 3: Create frontend helpers**

Create `src/remoteWorkspace.ts`:

```ts
import type { Asset } from './data'
import type { RemoteProtocol } from '../server/remote-workspace'

export type RemoteProtocolEntrance = {
  protocol: RemoteProtocol
  label: string
  description: string
}

export type RemoteAssetGroup = {
  label: string
  category: Asset['category']
  assets: Asset[]
}

export function buildRemoteAssetGroups(assets: Asset[]): RemoteAssetGroup[] {
  const order: Asset['category'][] = ['SSH', 'RDP', 'Database', 'Kubernetes', 'RemoteApp', 'Web']
  return order
    .map((category) => {
      const grouped = assets.filter((asset) => asset.category === category)
      return { label: `${category} (${grouped.length})`, category, assets: grouped }
    })
    .filter((group) => group.assets.length > 0)
}

export function buildProtocolEntrances(asset: Asset): RemoteProtocolEntrance[] {
  if (asset.category === 'SSH') {
    return [
      { protocol: 'SSH', label: 'SSH Web CLI', description: '交互命令与命令复核' },
      { protocol: 'SFTP', label: 'SFTP 文件管理', description: '上传、下载与目录管理' },
    ]
  }
  if (asset.category === 'RDP') {
    return [
      { protocol: 'RDP', label: 'RDP Web GUI', description: '开发模拟桌面连接器' },
      { protocol: 'VNC', label: 'VNC Web GUI', description: '开发模拟 VNC 连接器' },
    ]
  }
  if (asset.category === 'Kubernetes') {
    return [{ protocol: 'Kubernetes', label: 'Kubernetes', description: '资源树、kubectl 输出与事件列表' }]
  }
  if (asset.category === 'Database') {
    return [{ protocol: 'Database', label: 'Database Explorer', description: 'Schema、SQL 查询与结果表格' }]
  }
  if (asset.category === 'RemoteApp') {
    return [{ protocol: 'RemoteApp', label: 'RemoteApp', description: '远程应用窗口工作区' }]
  }
  return []
}

export function remoteProtocolLabel(protocol: RemoteProtocol) {
  const labels: Record<RemoteProtocol, string> = {
    SSH: 'SSH Web CLI',
    SFTP: 'SFTP 文件管理',
    RDP: 'RDP Web GUI',
    VNC: 'VNC Web GUI',
    Kubernetes: 'Kubernetes',
    Database: 'Database Explorer',
    RemoteApp: 'RemoteApp',
  }
  return labels[protocol]
}

export function remoteTabTitle(tab: { title: string; protocol: RemoteProtocol }) {
  return `${tab.title} · ${remoteProtocolLabel(tab.protocol)}`
}
```

- [ ] **Step 4: Add API client methods**

Modify `src/api.ts` imports:

```ts
import type { RemoteProtocol } from '../server/remote-workspace'
```

Add methods inside `pamApi`:

```ts
  openRemoteWorkspaceSession: (assetId: string, protocol: RemoteProtocol) =>
    requestState('/api/remote-workspace/open', {
      method: 'POST',
      body: jsonBody({ assetId, protocol }),
    }),
  closeRemoteWorkspaceSession: (sessionId: string) =>
    requestState('/api/remote-workspace/close', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  activateRemoteWorkspaceTab: (sessionId: string) =>
    requestState('/api/remote-workspace/activate', {
      method: 'POST',
      body: jsonBody({ sessionId }),
    }),
  runRemoteWorkspaceActivity: (sessionId: string, action: string) =>
    requestState('/api/remote-workspace/activity', {
      method: 'POST',
      body: jsonBody({ sessionId, action }),
    }),
```

- [ ] **Step 5: Run frontend tests**

Run:

```bash
npm test -- src/remoteWorkspace.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit or record files**

Run in a Git worktree:

```bash
git add src/api.ts src/remoteWorkspace.ts src/remoteWorkspace.test.ts
git commit -m "feat: add remote workspace frontend helpers"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 5: Luna Shell Tabs, Menus, and Asset Tree

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`
- Modify: `tests/e2e/pages/PamApp.ts`
- Modify: `tests/e2e/workbench/workbench-shell.spec.ts`

- [ ] **Step 1: Write E2E expectations for real tabs and menu actions**

Modify `tests/e2e/workbench/workbench-shell.spec.ts` to add:

```ts
  await page.getByRole('button', { name: 'Windows 2022', exact: true }).click()
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await page.getByRole('button', { name: 'RDP Web GUI', exact: true }).click()
  await page.getByRole('button', { name: '连接', exact: true }).last().click()
  await expect(page.getByRole('tab', { name: /Windows 2022 .*RDP/ })).toBeVisible()
  await expect(page.getByText('开发模拟连接器')).toBeVisible()

  await page.getByRole('button', { name: '窗口列表', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: /Windows 2022/ })).toBeVisible()

  await page.getByRole('button', { name: 'Theme', exact: true }).click()
  await page.getByRole('menuitem', { name: '高对比远程主题', exact: true }).click()
  await expect(page.locator('.luna-shell.contrast')).toBeVisible()
```

- [ ] **Step 2: Run failing E2E spec**

Run:

```bash
npm run test:e2e -- tests/e2e/workbench/workbench-shell.spec.ts
```

Expected: FAIL because role `tab`, `Theme`, and simulated RDP connection are not implemented.

- [ ] **Step 3: Wire remote workspace state into `WorkbenchSection`**

Modify `WorkbenchSection` props in `src/App.tsx`:

```ts
  remoteWorkspace,
  onOpenRemoteSession,
  onCloseRemoteSession,
  onActivateRemoteTab,
  onRunRemoteActivity,
}: {
  remoteWorkspace: PamState['remoteWorkspace']
  onOpenRemoteSession: (assetId: string, protocol: RemoteProtocol) => void
  onCloseRemoteSession: (sessionId: string) => void
  onActivateRemoteTab: (sessionId: string) => void
  onRunRemoteActivity: (sessionId: string, action: string) => void
```

Pass props from the parent:

```tsx
            remoteWorkspace={pamState.remoteWorkspace}
            onOpenRemoteSession={(assetId, protocol) => void applyRemote(() => pamApi.openRemoteWorkspaceSession(assetId, protocol))}
            onCloseRemoteSession={(sessionId) => void applyRemote(() => pamApi.closeRemoteWorkspaceSession(sessionId))}
            onActivateRemoteTab={(sessionId) => void applyRemote(() => pamApi.activateRemoteWorkspaceTab(sessionId))}
            onRunRemoteActivity={(sessionId, action) => void applyRemote(() => pamApi.runRemoteWorkspaceActivity(sessionId, action))}
```

- [ ] **Step 4: Render backend tabs**

Replace the single `luna-session-tab` block with:

```tsx
<div className="luna-tabs" role="tablist" aria-label="远程会话标签">
  {remoteWorkspace.tabs.filter((tab) => !tab.closed).map((tab) => (
    <button
      aria-selected={tab.active}
      className={`luna-tab ${tab.active ? 'active' : ''}`}
      key={tab.id}
      role="tab"
      type="button"
      onClick={() => onActivateRemoteTab(tab.sessionId)}
    >
      <Terminal size={14} />
      {remoteTabTitle(tab)}
      <span
        aria-label={`关闭 ${tab.title}`}
        className="luna-tab-close"
        role="button"
        tabIndex={0}
        onClick={(event) => {
          event.stopPropagation()
          onCloseRemoteSession(tab.sessionId)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onCloseRemoteSession(tab.sessionId)
          }
        }}
      >
        ×
      </span>
    </button>
  ))}
  {remoteWorkspace.tabs.filter((tab) => !tab.closed).length === 0 && (
    <span className="luna-session-placeholder">未打开会话</span>
  )}
</div>
```

Import helpers:

```ts
import { buildProtocolEntrances, buildRemoteAssetGroups, remoteTabTitle } from './remoteWorkspace'
import type { RemoteProtocol } from '../server/remote-workspace'
```

- [ ] **Step 5: Add Theme and Tabs menus**

Change menu definitions:

```ts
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
```

Extend `activeMenu` union:

```ts
const [activeMenu, setActiveMenu] = useState<'files' | 'view' | 'language' | 'settings' | 'tabs' | 'theme' | 'help' | 'windows' | null>(null)
```

Add local class state:

```ts
const [remoteTheme, setRemoteTheme] = useState<'dark' | 'light' | 'contrast'>('dark')
```

Add menu bodies:

```tsx
{menu.id === 'tabs' && (
  <>
    <button role="menuitem" type="button" onClick={() => runMenuAction(() => openConnectionDialog('SSH'))}>新建 SSH 标签</button>
    <button role="menuitem" type="button" onClick={() => runMenuAction(() => remoteWorkspace.activeSessionId && onCloseRemoteSession(remoteWorkspace.activeSessionId))}>关闭当前标签</button>
  </>
)}
{menu.id === 'theme' && (
  <>
    <button role="menuitem" type="button" onClick={() => runMenuAction(() => setRemoteTheme('dark'))}>深色远程主题</button>
    <button role="menuitem" type="button" onClick={() => runMenuAction(() => setRemoteTheme('light'))}>浅色远程主题</button>
    <button role="menuitem" type="button" onClick={() => runMenuAction(() => setRemoteTheme('contrast'))}>高对比远程主题</button>
  </>
)}
```

Include theme class:

```tsx
<section className={`panel luna-shell ${remoteTheme} ${assetTreeCollapsed ? 'asset-tree-collapsed' : ''} ${workspaceDensity === 'compact' ? 'compact' : ''}`}>
```

- [ ] **Step 6: Run shell E2E**

Run:

```bash
npm run test:e2e -- tests/e2e/workbench/workbench-shell.spec.ts
```

Expected: PASS.

- [ ] **Step 7: Commit or record files**

Run in a Git worktree:

```bash
git add src/App.tsx src/App.css tests/e2e/pages/PamApp.ts tests/e2e/workbench/workbench-shell.spec.ts
git commit -m "feat: render Luna remote workspace shell"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 6: Protocol Workspaces for RDP, VNC, Kubernetes, Database, and RemoteApp

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`
- Add: `tests/e2e/workbench/protocol-workspace.spec.ts`

- [ ] **Step 1: Write multi-protocol E2E**

Create `tests/e2e/workbench/protocol-workspace.spec.ts`:

```ts
import { expect, test } from '../fixtures/pam'
import { WorkbenchPage } from '../pages/PamApp'

test('RDP, VNC, Kubernetes, Database, and RemoteApp workspaces create audit-complete simulated sessions', async ({
  page,
  consoleErrors,
}, testInfo) => {
  const workbench = new WorkbenchPage(page)
  await workbench.goto()
  await workbench.open()

  const cases = [
    { asset: 'Windows 2022', protocol: 'RDP Web GUI', marker: 'Windows Settings', action: '窗口切换' },
    { asset: 'Windows 2022', protocol: 'VNC Web GUI', marker: 'VNC Console', action: '分辨率调整' },
    { asset: 'Kubernetes', protocol: 'Kubernetes', marker: 'kubectl get pods', action: 'kubectl get pods' },
    { asset: 'DB-PostgreSQL', protocol: 'Database Explorer', marker: 'information_schema.sql_parts', action: 'SELECT 查询' },
    { asset: 'Navicat Premium 16', protocol: 'RemoteApp', marker: 'Navicat Premium 16', action: '应用窗口激活' },
  ]

  for (const item of cases) {
    await page.getByRole('button', { name: item.asset, exact: true }).click()
    await page.getByRole('button', { name: '连接', exact: true }).first().click()
    await page.getByRole('button', { name: item.protocol, exact: true }).click()
    await page.getByRole('button', { name: '连接', exact: true }).last().click()
    await expect(page.getByText('开发模拟连接器')).toBeVisible()
    await expect(page.getByText(item.marker, { exact: false })).toBeVisible()
    await page.getByRole('button', { name: item.action, exact: true }).click()
    await expect(page.getByText(`${item.action} 已记录`, { exact: false })).toBeVisible()
  }

  await page.screenshot({ path: testInfo.outputPath('protocol-workspace.png'), fullPage: false })
  expect(consoleErrors).toEqual([])
})
```

- [ ] **Step 2: Run failing protocol E2E**

Run:

```bash
npm run test:e2e -- tests/e2e/workbench/protocol-workspace.spec.ts
```

Expected: FAIL because protocol panes and action buttons do not exist.

- [ ] **Step 3: Add protocol pane routing**

In `src/App.tsx`, derive active remote session:

```ts
const activeRemoteSession = remoteWorkspace.sessions.find((session) => session.sessionId === remoteWorkspace.activeSessionId) ?? null
const activeRemoteActivities = activeRemoteSession ? remoteWorkspace.activities[activeRemoteSession.sessionId] ?? [] : []
```

Replace protocol pane routing with:

```tsx
{activeRemoteSession ? (
  <RemoteProtocolWorkspace
    activities={activeRemoteActivities}
    session={activeRemoteSession}
    settings={remoteWorkspace.settings}
    onRunActivity={(action) => onRunRemoteActivity(activeRemoteSession.sessionId, action)}
  />
) : (
  <WorkbenchSessionPane
    key={`${selectedAsset.id}-${activeSession?.sessionId ?? 'empty'}-${activeMode}`}
    activeMode={activeMode}
    activeSession={activeSession}
    commandState={commandState}
    fileBrowser={fileBrowser}
    selectedAsset={selectedAsset}
    terminalTranscript={terminalTranscript}
    onExecuteSessionCommand={onExecuteSessionCommand}
    onOpenFilePath={onOpenFilePath}
    onUploadFile={onUploadFile}
    onDownloadFile={onDownloadFile}
    onCreateFile={onCreateFile}
    onCreateFolder={onCreateFolder}
    onRenamePath={onRenamePath}
    onDeletePaths={onDeletePaths}
    onEvaluateCommand={onEvaluateCommand}
  />
)}
```

- [ ] **Step 4: Add protocol workspace component**

Add below `WorkbenchSessionPane` in `src/App.tsx`:

```tsx
function RemoteProtocolWorkspace({
  session,
  activities,
  settings,
  onRunActivity,
}: {
  session: PamState['remoteWorkspace']['sessions'][number]
  activities: PamState['remoteWorkspace']['activities'][string]
  settings: PamState['remoteWorkspace']['settings']
  onRunActivity: (action: string) => void
}) {
  const watermark = settings.watermark ? `${session.user} · ${session.assetName}` : ''
  if (session.protocol === 'RDP' || session.protocol === 'VNC') {
    const isVnc = session.protocol === 'VNC'
    return (
      <section className="remote-protocol-pane desktop-pane" aria-label={`${session.protocol} 工作区`}>
        <div className="protocol-head">
          <div>
            <strong>{session.assetName}</strong>
            <span>{session.gateway} · {session.connectorLabel}</span>
          </div>
          <Badge tone="amber">开发模拟连接器</Badge>
        </div>
        <div className="desktop-canvas">
          <div className="desktop-watermark">{watermark}</div>
          <div className="desktop-icon">Recycle Bin</div>
          <div className="desktop-icon browser">Microsoft Edge</div>
          <div className="desktop-window">
            <div className="desktop-window-title">{isVnc ? 'VNC Console' : 'Windows Settings'}</div>
            <div className="settings-grid">
              <span>System</span><span>Devices</span><span>Network & Internet</span><span>Accounts</span>
            </div>
          </div>
          <div className="desktop-taskbar">{settings.resolution} · Clipboard audit enabled</div>
        </div>
        <div className="protocol-actions">
          <button type="button" onClick={() => onRunActivity('desktop-window-switch')}>窗口切换</button>
          <button type="button" onClick={() => onRunActivity('desktop-resolution')}>分辨率调整</button>
        </div>
        <ActivityTimeline activities={activities} />
      </section>
    )
  }

  if (session.protocol === 'Kubernetes') {
    return (
      <section className="remote-protocol-pane k8s-pane" aria-label="Kubernetes 工作区">
        <div className="protocol-head">
          <div><strong>Kubernetes</strong><span>{session.connectorLabel}</span></div>
          <Badge tone="amber">开发模拟连接器</Badge>
        </div>
        <div className="split-console">
          <aside><strong>kube-system</strong><span>coredns</span><span>kube-apiserver</span><span>metrics-server</span></aside>
          <pre>Kubernetes# kubectl get pods -n kube-system{'\n'}coredns 1/1 Running{'\n'}kube-apiserver 1/1 Running</pre>
        </div>
        <div className="protocol-actions">
          <button type="button" onClick={() => onRunActivity('kubectl-get-pods')}>kubectl get pods</button>
          <button type="button" onClick={() => onRunActivity('kubectl-describe-pod')}>kubectl describe pod</button>
        </div>
        <ActivityTimeline activities={activities} />
      </section>
    )
  }

  if (session.protocol === 'Database') {
    return (
      <section className="remote-protocol-pane db-pane" aria-label="Database 工作区">
        <div className="protocol-head">
          <div><strong>Database Explorer</strong><span>{session.assetName} · {session.connectorLabel}</span></div>
          <Badge tone="amber">开发模拟连接器</Badge>
        </div>
        <div className="db-workspace">
          <aside><strong>DB-PostgreSQL</strong><span>information_schema</span><span>tables</span><span>sql_parts</span></aside>
          <div>
            <pre>SELECT * FROM information_schema.sql_parts LIMIT 10</pre>
            <table><tbody><tr><th>feature_id</th><th>feature_name</th><th>is_supported</th></tr><tr><td>1</td><td>Framework SQL</td><td>NO</td></tr></tbody></table>
          </div>
        </div>
        <div className="protocol-actions">
          <button type="button" onClick={() => onRunActivity('db-select')}>SELECT 查询</button>
          <button type="button" onClick={() => onRunActivity('db-dangerous-sql')}>危险 SQL 复核</button>
        </div>
        <ActivityTimeline activities={activities} />
      </section>
    )
  }

  return (
    <section className="remote-protocol-pane remote-app-pane" aria-label="RemoteApp 工作区">
      <div className="protocol-head">
        <div><strong>{session.assetName}</strong><span>{session.connectorLabel}</span></div>
        <Badge tone="amber">开发模拟连接器</Badge>
      </div>
      <div className="remote-app-window">Navicat Premium 16</div>
      <button type="button" onClick={() => onRunActivity('remote-app-window')}>应用窗口激活</button>
      <ActivityTimeline activities={activities} />
    </section>
  )
}

function ActivityTimeline({ activities }: { activities: PamState['remoteWorkspace']['activities'][string] }) {
  return (
    <div className="activity-timeline" aria-label="会话活动">
      {activities.map((activity) => (
        <div key={activity.id}>
          <span>{activity.at}</span>
          <strong>{activity.title}</strong>
          <em>{activity.detail}</em>
        </div>
      ))}
      {activities.at(-1) && <p>{activities.at(-1)?.title} 已记录</p>}
    </div>
  )
}
```

- [ ] **Step 5: Add protocol pane CSS**

Append to `src/App.css`:

```css
.remote-protocol-pane {
  min-height: 520px;
  padding: 14px;
  background: #141111;
  color: #f7f1ed;
}

.protocol-head,
.protocol-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.protocol-head span {
  display: block;
  color: #9f9692;
  font-size: 12px;
}

.desktop-canvas {
  position: relative;
  min-height: 390px;
  background: #050505;
  border: 1px solid #372f2c;
  overflow: hidden;
}

.desktop-watermark {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgba(255, 255, 255, 0.12);
  transform: rotate(-32deg);
  pointer-events: none;
}

.desktop-icon {
  position: absolute;
  left: 24px;
  top: 28px;
  font-size: 12px;
}

.desktop-icon.browser {
  top: 92px;
}

.desktop-window {
  position: absolute;
  left: 26%;
  top: 16%;
  width: 46%;
  min-height: 240px;
  background: #fff;
  color: #20242a;
  border: 1px solid #d8dee7;
}

.desktop-window-title {
  padding: 10px 14px;
  border-bottom: 1px solid #e5e7eb;
  text-align: center;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  padding: 30px;
}

.desktop-taskbar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 8px 12px;
  background: #111827;
}

.split-console,
.db-workspace {
  display: grid;
  grid-template-columns: 260px 1fr;
  min-height: 390px;
  border: 1px solid #36302d;
}

.split-console aside,
.db-workspace aside {
  display: grid;
  align-content: start;
  gap: 8px;
  padding: 12px;
  background: #252120;
}

.split-console pre,
.db-workspace pre {
  margin: 0;
  padding: 14px;
  color: #f7f7f7;
  white-space: pre-wrap;
}

.db-workspace table {
  width: 100%;
  border-collapse: collapse;
  color: #f7f7f7;
}

.db-workspace th,
.db-workspace td {
  border: 1px solid #3f3836;
  padding: 8px;
  text-align: left;
}

.remote-app-window {
  display: grid;
  place-items: center;
  min-height: 390px;
  border: 1px solid #36302d;
  background: #222;
  font-size: 28px;
}

.activity-timeline {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}

.activity-timeline div {
  display: grid;
  grid-template-columns: 80px 160px 1fr;
  gap: 8px;
  padding: 8px;
  background: #211d1b;
  border: 1px solid #39322f;
}
```

- [ ] **Step 6: Run protocol E2E**

Run:

```bash
npm run test:e2e -- tests/e2e/workbench/protocol-workspace.spec.ts
```

Expected: PASS.

- [ ] **Step 7: Commit or record files**

Run in a Git worktree:

```bash
git add src/App.tsx src/App.css tests/e2e/workbench/protocol-workspace.spec.ts
git commit -m "feat: add simulated protocol workspaces"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 7: Audit Replay E2E for Protocol-Specific Events

**Files:**
- Modify: `tests/e2e/audit/audit-replay.spec.ts`
- Modify: `tests/e2e/pages/PamApp.ts`

- [ ] **Step 1: Add replay page object helper**

Modify `tests/e2e/pages/PamApp.ts`:

```ts
  async expectReplayContains(text: string | RegExp) {
    const player = this.page.getByRole('region', { name: '录像回放播放器' })
    await expect(player.getByText(text, { exact: false })).toBeVisible()
  }
```

Place it inside `AuditCenterPage`.

- [ ] **Step 2: Add protocol replay E2E**

Append to `tests/e2e/audit/audit-replay.spec.ts`:

```ts
test('审计中心可以回放 RDP、Kubernetes 和 Database 工作台事件', async ({
  page,
  request,
  apiBaseURL,
  consoleErrors,
}, testInfo) => {
  const stateResponse = await request.get(`${apiBaseURL}/api/state`)
  expect(stateResponse.ok(), await stateResponse.text()).toBe(true)
  const state = await stateResponse.json() as { assets: Array<{ id: string; name: string }> }
  const windows = state.assets.find((asset) => asset.name === 'Windows 2022')
  const k8s = state.assets.find((asset) => asset.name === 'Kubernetes')
  const db = state.assets.find((asset) => asset.name === 'DB-PostgreSQL')
  expect(windows).toBeTruthy()
  expect(k8s).toBeTruthy()
  expect(db).toBeTruthy()
  if (!windows || !k8s || !db) throw new Error('required assets missing')

  const openRdp = await request.post(`${apiBaseURL}/api/remote-workspace/open`, { data: { assetId: windows.id, protocol: 'RDP' } })
  const rdpBody = await openRdp.json() as { remoteWorkspace: { activeSessionId: string } }
  await request.post(`${apiBaseURL}/api/remote-workspace/activity`, { data: { sessionId: rdpBody.remoteWorkspace.activeSessionId, action: 'desktop-window-switch' } })

  const openK8s = await request.post(`${apiBaseURL}/api/remote-workspace/open`, { data: { assetId: k8s.id, protocol: 'Kubernetes' } })
  const k8sBody = await openK8s.json() as { remoteWorkspace: { activeSessionId: string } }
  await request.post(`${apiBaseURL}/api/remote-workspace/activity`, { data: { sessionId: k8sBody.remoteWorkspace.activeSessionId, action: 'kubectl-get-pods' } })

  const openDb = await request.post(`${apiBaseURL}/api/remote-workspace/open`, { data: { assetId: db.id, protocol: 'Database' } })
  const dbBody = await openDb.json() as { remoteWorkspace: { activeSessionId: string } }
  await request.post(`${apiBaseURL}/api/remote-workspace/activity`, { data: { sessionId: dbBody.remoteWorkspace.activeSessionId, action: 'db-select' } })

  const app = new PamApp(page)
  await app.goto()
  const audit = new AuditCenterPage(page)
  await audit.open()

  for (const expected of [
    { sessionId: rdpBody.remoteWorkspace.activeSessionId, text: '窗口切换' },
    { sessionId: k8sBody.remoteWorkspace.activeSessionId, text: 'kubectl get pods' },
    { sessionId: dbBody.remoteWorkspace.activeSessionId, text: 'SELECT 查询' },
  ]) {
    await audit.playReplay(expected.sessionId)
    await audit.expectReplayContains(expected.text)
  }

  await page.screenshot({ path: testInfo.outputPath('protocol-audit-replay.png'), fullPage: false })
  expect(consoleErrors).toEqual([])
})
```

- [ ] **Step 3: Run replay E2E**

Run:

```bash
npm run test:e2e -- tests/e2e/audit/audit-replay.spec.ts
```

Expected: PASS after Task 3 and Task 6.

- [ ] **Step 4: Commit or record files**

Run in a Git worktree:

```bash
git add tests/e2e/audit/audit-replay.spec.ts tests/e2e/pages/PamApp.ts
git commit -m "test: cover remote workspace audit replay"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record changed files manually.

---

### Task 8: Full Verification and Cleanup

**Files:**
- Review: `server/remote-workspace.ts`
- Review: `server/store.ts`
- Review: `server/audit-center.ts`
- Review: `src/App.tsx`
- Review: `src/App.css`
- Review: `tests/e2e/**`

- [ ] **Step 1: Run TypeScript build**

Run:

```bash
npm run build
```

Expected: PASS. The existing Vite large chunk warning may remain.

- [ ] **Step 2: Run lint**

Run:

```bash
npm run lint
```

Expected: PASS with 0 errors.

- [ ] **Step 3: Run unit tests**

Run:

```bash
npm test
```

Expected: PASS. Test count should be greater than the current 87 because this plan adds backend and frontend tests.

- [ ] **Step 4: Run full E2E**

Run:

```bash
npm run test:e2e
```

Expected: PASS. E2E count should include existing SSH/SFTP/audit tests plus the new protocol workspace test.

- [ ] **Step 5: Run security scans**

Run:

```bash
rg -n "sk-[A-Za-z0-9_-]{20,}" --glob "*.ts" --glob "*.tsx" --glob "*.js" --glob "*.mjs" . || true
rg -n "api_key" --glob "*.ts" --glob "*.tsx" --glob "*.js" --glob "*.mjs" . || true
rg -n "console\\.log" src server tests scripts --glob "*.ts" --glob "*.tsx" --glob "*.js" --glob "*.mjs" || true
```

Expected: no `sk-*` or `api_key` secrets. `console.log` may remain in `server/index.ts` and standalone E2E scripts.

- [ ] **Step 6: Manual browser smoke check**

Run dev server with the QA SSH environment:

```bash
PAM_ACCOUNT_SSH_HOST=127.0.0.1 PAM_ACCOUNT_SSH_PORT=2222 PAM_ACCOUNT_SSH_USER=qauser PAM_ACCOUNT_SSH_KEY_PATH=/tmp/jumpserver-qa-ssh/id_ed25519 PAM_ACCOUNT_SSH_NAME='QA Linux SSH' PAM_ACCOUNT_SSH_ORG='R&D Team' PAM_RECORDING_MANIFEST_PATH=.gstack/recordings/session-manifest.jsonl npm run dev
```

Expected:

- `http://127.0.0.1:5173/` loads.
- Workbench shows Luna shell with menus, tree, tabs, main protocol pane, and status bar.
- RDP, VNC, Kubernetes, Database, and RemoteApp show “开发模拟连接器”.
- Audit Center replay includes protocol activity events.

- [ ] **Step 7: Commit or record verification**

Run in a Git worktree:

```bash
git add server src tests docs package.json playwright.config.ts vite.config.ts
git commit -m "feat: complete remote workspace audit loop"
```

Expected in current non-Git workspace: `fatal: not a git repository`. Record final verification output manually.

---

## Self-Review

Spec coverage:

- Luna shell menus, tree, tabs, panes, and status bar are covered by Tasks 5 and 6.
- Unified backend session/tab/activity model is covered by Tasks 1 and 2.
- SSH/SFTP preservation is covered by Task 2, existing tests, and Task 8 verification.
- Simulated RDP/VNC/Kubernetes/Database/RemoteApp with explicit connector disclosure is covered by Tasks 2 and 6.
- Audit online monitoring and replay are covered by Tasks 3 and 7.
- E2E coverage is covered by Tasks 5, 6, 7, and 8.

Placeholder scan:

- This plan contains no TBD, TODO, “fill in details”, or undefined feature names.
- Each code-changing task includes exact files, code snippets, commands, and expected results.

Type consistency:

- Backend protocol type is `RemoteProtocol`.
- Backend state key is `remoteWorkspace`.
- Store methods are `openRemoteWorkspaceSession`, `closeRemoteWorkspaceSession`, `activateRemoteWorkspaceTab`, and `runRemoteWorkspaceActivity`.
- API client methods use the same names and payload fields.
