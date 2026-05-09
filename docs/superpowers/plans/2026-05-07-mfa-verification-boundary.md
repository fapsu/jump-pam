# MFA Verification Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the demo MFA toggle with a backend MFA verification boundary backed by production SMS/RADIUS readiness and an injectable verifier.

**Architecture:** Add `server/mfa.ts` with verifier interfaces and safe memory/production verifier implementations. `server/store.ts` changes `verifyMfa()` from a boolean toggle to an async fail-closed verification step, records the latest MFA attempt, and only sets `mfaVerified=true` after a verifier succeeds. Frontend adds an MFA code field and displays MFA denial reasons without granting access locally.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: MFA Boundary Tests

**Files:**
- Create: `server/mfa.test.ts`
- Modify: `server/fail-closed.test.ts`
- Modify: `server/risk-closure.test.ts`

- [x] **Step 1: Write failing tests**

Add tests for:
- memory MFA verifier accepts only the configured code;
- default MFA verification fails when SMS/RADIUS adapters are not production-ready;
- injected verifier plus ready MFA adapter sets `mfaVerified=true`;
- backup secret access tests must pass MFA through the verifier instead of toggling a boolean.

- [x] **Step 2: Run red test**

Run: `npm run test -- server/mfa.test.ts server/fail-closed.test.ts server/risk-closure.test.ts`

Expected: fail because `server/mfa.ts`, `PamStoreDependencies.mfaVerifier`, and `WorkbenchState.lastMfaAttempt` do not exist yet.

### Task 2: Backend MFA Boundary

**Files:**
- Create: `server/mfa.ts`
- Modify: `server/store.ts`
- Modify: `server/api.ts`

- [x] **Step 1: Add MFA verifier types**

Define `MfaVerifier`, `MfaVerificationRequest`, `MfaVerificationResult`, and `createMemoryMfaVerifier`.

- [x] **Step 2: Replace toggle with async verification**

`verifyMfa(code)` chooses a ready SMS or RADIUS adapter, calls the verifier, audits the result, and never flips MFA off.

- [x] **Step 3: Accept code through API**

`POST /api/mfa/verify` accepts `{ code }` and awaits store verification.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/api.ts`
- Modify: `src/App.tsx`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [x] **Step 1: Add MFA code UI**

Account automation page sends the MFA code to the backend and displays `lastMfaAttempt` status/reason.

- [x] **Step 2: Document MFA fail-closed behavior**

Document that button-only MFA is gone; SMS/RADIUS adapter readiness and verifier success are required.

### Task 4: Verification

**Files:**
- none

- [x] **Step 1: Run full verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [x] **Step 2: Browser/API smoke test**

Restart dev server and verify default MFA verification is denied with `MFA 适配器未就绪`, secret access remains denied, and the page has zero console errors.
