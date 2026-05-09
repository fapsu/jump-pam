# State Snapshot Restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore business state from a verified snapshot at API startup and expose tampered or unreadable snapshots as production risks.

**Architecture:** Extend `server/state-persistence.ts` with file snapshot loading, SHA-256 verification, and restore result metadata. `server/store.ts` adds `createRestoredInitialState()` so the default HTTP server boots from `PAM_STATE_SNAPSHOT_PATH` when a valid snapshot exists. Frontend state storage badges already render `stateStorage`, so only risk tone/docs need updates for restore verification failures.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: Restore Tests

**Files:**
- Modify: `server/state-persistence.test.ts`
- Modify: `server/store.test.ts`

- [x] **Step 1: Write failing tests**

Add tests for:
- loading a valid snapshot from a JSON file and verifying its hash;
- detecting a tampered snapshot as `状态快照校验失败`;
- `createRestoredInitialState(path)` restoring a changed brand name from a verified snapshot.

- [x] **Step 2: Run red test**

Run: `npm run test -- server/state-persistence.test.ts server/store.test.ts`

Expected: fail because snapshot file loading, hash verification, and restored initial state do not exist yet.

### Task 2: Backend Restore Boundary

**Files:**
- Modify: `server/state-persistence.ts`
- Modify: `server/store.ts`

- [x] **Step 1: Add restore result types**

Add `StateSnapshotRestoreResult` and extend `StateStorageState.status/risk` with `已恢复` and `状态快照校验失败`.

- [x] **Step 2: Verify snapshot hashes**

Hash `version + sequence + savedAt + payload` exactly as `createStateSnapshot()` does and reject any mismatch.

- [x] **Step 3: Restore initial state**

Add `createRestoredInitialState(path)` that merges verified snapshot payload with fresh runtime sink states and falls back to defaults with explicit risk on invalid snapshots.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [x] **Step 1: Render restore failure tone**

Make `状态快照校验失败` render as red in the existing state storage badge and platform risk count.

- [x] **Step 2: Document restore behavior**

Document startup restore, tamper detection, and the remaining database requirement.

### Task 4: Verification

**Files:**
- none

- [x] **Step 1: Run full verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [x] **Step 2: Browser/API smoke test**

Start the API with `PAM_STATE_SNAPSHOT_PATH` pointing to a generated valid snapshot and verify `/api/state` restores the changed brand. Then restart default dev server for the user.
