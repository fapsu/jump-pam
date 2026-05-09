# Fail-Closed Production Boundaries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make sensitive secret access and asset connection fail closed unless the required production adapter is configured and healthy.

**Architecture:** Keep adapter readiness in `PamState.adapters`. `server/store.ts` checks Vault readiness before secret access and protocol connector readiness before asset sessions. The frontend renders the backend rejection reason; it does not infer production readiness locally.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: Fail-Closed Tests

**Files:**
- Create: `server/fail-closed.test.ts`
- Modify: `server/risk-closure.test.ts`

- [ ] **Step 1: Write failing tests**

Add tests for:
- MFA passing is not enough when Vault is missing or failed.
- Secret access is granted only when Vault adapter has `risk: "生产连接正常"`.
- Asset connection fails when protocol connector is missing or failed.
- Asset connection proceeds to ACL review only when protocol connector is healthy.

- [ ] **Step 2: Run red tests**

Run: `npm run test -- server/fail-closed.test.ts server/risk-closure.test.ts`

Expected: fail because store currently grants secrets after MFA and creates sessions without checking adapter readiness.

### Task 2: Backend Enforcement

**Files:**
- Modify: `server/store.ts`

- [ ] **Step 1: Extend secret reasons**

Add `VAULT_NOT_READY` to secret access reasons.

- [ ] **Step 2: Add adapter readiness helper**

Implement a store-local helper that returns ready only when the relevant adapter risk is `生产连接正常` or `本地 API`.

- [ ] **Step 3: Enforce Vault readiness**

`requestSecretAccess` must deny with `VAULT_NOT_READY` and audit `Vault 未就绪` when Vault is not healthy.

- [ ] **Step 4: Enforce protocol connector readiness**

`connectAsset` must create a `连接失败` connector session and audit rejection when the protocol adapter is not healthy.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [ ] **Step 1: Render production denial copy**

Show `Vault 未就绪` separately from `MFA_REQUIRED`.

- [ ] **Step 2: Document fail-closed boundaries**

Make it explicit that backup secret access and asset sessions refuse to continue until adapters are healthy.

### Task 4: Verification

**Files:**
- none

- [ ] **Step 1: Full command verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [ ] **Step 2: Browser smoke test**

Restart dev server, open `http://127.0.0.1:5173`, verify account secret denial and asset connection failure with zero console errors.
