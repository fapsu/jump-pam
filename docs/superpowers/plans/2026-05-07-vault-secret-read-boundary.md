# Vault Secret Read Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require actual Vault secret retrieval before granting sensitive account backup/application secret access.

**Architecture:** Add `server/secrets.ts` with an injectable Vault secret reader, masking helper, and default HTTP Vault client. `server/store.ts` keeps the existing MFA and Vault adapter readiness checks, then reads the requested secret and fails closed when the read fails. Frontend gets a distinct denial reason for Vault secret read failures.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest.

---

### Task 1: Secret Read Tests

**Files:**
- Create: `server/secrets.test.ts`
- Modify: `server/fail-closed.test.ts`
- Modify: `server/risk-closure.test.ts`

- [x] **Step 1: Write failing tests**

Add tests for:
- masking a Vault secret without exposing the raw value;
- granting backup secret access only from an injected Vault reader result;
- denying access when the Vault adapter is healthy but secret read fails;
- existing MFA and Vault-not-ready denials still work.

- [x] **Step 2: Run red test**

Run: `npm run test -- server/secrets.test.ts server/fail-closed.test.ts server/risk-closure.test.ts`

Expected: fail because `server/secrets.ts`, `PamStoreDependencies.secretVault`, and `VAULT_SECRET_READ_FAILED` do not exist yet.

### Task 2: Backend Secret Boundary

**Files:**
- Create: `server/secrets.ts`
- Modify: `server/store.ts`

- [x] **Step 1: Add secret client types**

Define `SecretVaultClient`, `SecretReadResult`, `createMemorySecretVault`, and `createVaultSecretClient`.

- [x] **Step 2: Mask secrets**

Return `vault:<kind>:****-<tail>` style masked values and never serialize the raw secret.

- [x] **Step 3: Enforce fail-closed reads**

`requestSecretAccess()` grants only when MFA passed, Vault adapter is production-ready, and `secretVault.readSecret(kind)` returns ok.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [x] **Step 1: Render read failure reason**

Show `后端拒绝：Vault 密文读取失败` for read failures.

- [x] **Step 2: Document Vault read boundary**

Document that Vault health is necessary but not sufficient; secret read failure blocks sensitive access.

### Task 4: Verification

**Files:**
- none

- [x] **Step 1: Run full verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [x] **Step 2: API/UI smoke test**

Restart dev server and verify default secret access still denies before MFA/Vault readiness, with API and page remaining clean.
