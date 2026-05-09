# PAM Risk Closure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the remaining product risks by moving policy decisions, adapter health, MFA-protected secret access, connector launch state, and audit writes into backend-verifiable behavior.

**Architecture:** Keep `server/store.ts` as the authoritative in-memory domain store and expose new `/api/*` actions through `server/api.ts`. Add focused backend modules for policy evaluation and adapter catalog, then make `src/App.tsx` render those backend decisions instead of local-only copy.

**Tech Stack:** React, TypeScript, Vite, Node HTTP server, Vitest, Playwright.

---

### Task 1: Backend Risk Tests

**Files:**
- Create: `server/risk-closure.test.ts`
- Modify: none

- [ ] **Step 1: Write failing tests**

```ts
import { describe, expect, it } from 'vitest'
import { dispatchApi } from './api'
import { createPamStore, type PamState } from './store'

describe('PAM risk closure', () => {
  it('denies backup secret access before MFA and records the denial', () => {
    const store = createPamStore()
    const state = store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('denied')
    expect(state.workbench.lastSecretRequest.reason).toBe('MFA_REQUIRED')
    expect(state.auditLogs[0].action).toBe('查看账号备份密钥')
    expect(state.auditLogs[0].result).toBe('拒绝')
  })

  it('allows backup secret access after MFA and records the access', () => {
    const store = createPamStore()
    store.verifyMfa()
    const state = store.requestSecretAccess('backup')

    expect(state.workbench.lastSecretRequest.status).toBe('granted')
    expect(state.workbench.lastSecretRequest.maskedSecret).toMatch(/^vault:backup:/)
    expect(state.auditLogs[0].result).toBe('成功')
  })

  it('evaluates high-risk command through backend policy engine', () => {
    const store = createPamStore()
    const state = store.evaluateCommand('rm -rf /tmp/build-cache')

    expect(state.workbench.commandState).toBe('待复核')
    expect(state.workbench.policyDecision?.action).toBe('审批')
    expect(state.workbench.policyDecision?.matchedRuleId).toBe('acl-04')
    expect(state.tickets[0].type).toBe('命令复核')
  })

  it('connects assets through backend connector policy and audit', () => {
    const store = createPamStore()
    const oracle = store.getState().assets.find((asset) => asset.name === 'Oracle 19c')!
    const state = store.connectAsset(oracle.id)

    expect(state.workbench.selectedAssetId).toBe(oracle.id)
    expect(state.workbench.connectorSession?.assetId).toBe(oracle.id)
    expect(state.workbench.policyDecision?.matchedRuleId).toBe('acl-02')
    expect(state.auditLogs[0].action).toBe('连接资产')
  })

  it('tests external adapters through HTTP API', async () => {
    const store = createPamStore()
    const response = await dispatchApi(store, 'POST', '/api/adapters/vault/test')
    const body = response.body as PamState

    expect(response.status).toBe(200)
    expect(body.adapters.find((adapter) => adapter.id === 'vault')?.lastChecked).toBe('刚刚')
  })
})
```

- [ ] **Step 2: Run red test**

Run: `npm run test -- server/risk-closure.test.ts`

Expected: fail because new store methods and state fields do not exist.

### Task 2: Backend Implementation

**Files:**
- Create: `server/policy.ts`
- Create: `server/adapters.ts`
- Modify: `server/store.ts`
- Modify: `server/api.ts`

- [ ] **Step 1: Add policy and adapter modules**

Implement pure policy functions that return structured decisions and a serializable adapter catalog with test results.

- [ ] **Step 2: Extend store actions**

Add `adapters`, `lastSecretRequest`, `policyDecision`, and `connectorSession` state. Add actions for `requestSecretAccess`, `evaluateCommand`, `connectAsset`, and `testAdapter`. Each action writes an audit event.

- [ ] **Step 3: Extend HTTP routes**

Add routes for `/api/accounts/backup/secret-access`, `/api/workbench/evaluate-command`, `/api/workbench/connect`, and `/api/adapters/:id/test`.

- [ ] **Step 4: Run green test**

Run: `npm run test -- server/risk-closure.test.ts`

Expected: pass.

### Task 3: Frontend API and Screens

**Files:**
- Modify: `src/api.ts`
- Modify: `src/App.tsx`

- [ ] **Step 1: Add API client methods**

Expose methods for adapter test, backup secret access, command evaluation, and asset connection.

- [ ] **Step 2: Connect account automation, workbench, and integrations**

Render backend secret-access status, connector session status, policy decision, and adapter health. Replace local-only copy such as "本地审批状态" with backend-backed wording.

- [ ] **Step 3: Verify TypeScript**

Run: `npm run build`

Expected: build succeeds.

### Task 4: Documentation and Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [ ] **Step 1: Update docs**

Document the new API routes and clarify that protocol/Vault/SMS/IdP remain adapter boundaries with testable health state.

- [ ] **Step 2: Full verification**

Run: `npm run test`, `npm run lint`, `npm run build`, and a Playwright smoke test against `http://127.0.0.1:5173/`.

Expected: commands exit 0; browser smoke test shows zero console errors for the covered flows.
