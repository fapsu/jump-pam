# Session Recording Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make asset sessions fail closed unless a production recording/evidence sink is configured and able to persist a session manifest.

**Architecture:** Add `server/recording.ts` for session manifest hashing and optional JSONL/file sink. `server/store.ts` checks both protocol connector readiness and recording storage readiness before evaluating asset ACL. Frontend shows recording storage risk in the Workbench and Audit Center.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: Recording Tests

**Files:**
- Create: `server/recording.test.ts`
- Modify: `server/fail-closed.test.ts`

- [x] **Step 1: Write failing tests**

Add tests for:
- missing recording sink reports `缺少会话录像存储`;
- session manifest has stable SHA-256 integrity hash;
- `connectAsset` fails when protocol is healthy but recording storage is missing;
- `connectAsset` evaluates ACL only after protocol and recording sinks are healthy;
- recording sink write failure returns `录像写入失败`.

- [x] **Step 2: Run red test**

Run: `npm run test -- server/recording.test.ts server/fail-closed.test.ts`

Expected: fail because recording module and store enforcement do not exist.

### Task 2: Backend Recording Boundary

**Files:**
- Create: `server/recording.ts`
- Modify: `server/store.ts`

- [x] **Step 1: Add recording state and sink**

Support `PAM_RECORDING_MANIFEST_PATH` for append-only session manifest JSONL.

- [x] **Step 2: Add manifest hashing**

Every successful session attempt writes a manifest with `sessionId`, `assetId`, `protocol`, `gateway`, `startedAt`, and `integrityHash`.

- [x] **Step 3: Enforce fail-closed**

Asset connection must fail before ACL evaluation when recording storage is not ready.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [x] **Step 1: Render recording readiness**

Show recording storage status/risk in Workbench and Audit Center.

- [x] **Step 2: Document recording sink**

Document `PAM_RECORDING_MANIFEST_PATH` and production object storage/SIEM requirements.

### Task 4: Verification

**Files:**
- none

- [x] **Step 1: Run full verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [x] **Step 2: Browser smoke test**

Restart dev server and verify Workbench shows recording fail-closed state with zero console errors.
