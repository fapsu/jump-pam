# State Snapshot Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make backend business-state durability an explicit production boundary by writing every mutation to a configurable state snapshot sink and surfacing missing or failed persistence as a production risk.

**Architecture:** Add `server/state-persistence.ts` for deterministic snapshot hashing and optional atomic JSON file persistence. `server/store.ts` writes a snapshot inside every commit, returns `stateStorage` in authoritative state, and keeps UI/API behavior consistent when the sink is missing or failing. Frontend renders state snapshot readiness beside audit and recording evidence.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: State Snapshot Tests

**Files:**
- Create: `server/state-persistence.test.ts`
- Modify: `server/store.test.ts`

- [x] **Step 1: Write failing tests**

Add tests for:
- missing state snapshot sink reports `缺少状态持久化`;
- snapshot has a stable SHA-256 hash and strips `stateStorage` from the hashed payload;
- a backend mutation writes one state snapshot when a sink is configured;
- a failing state sink returns `状态快照写入失败` in authoritative state.

- [x] **Step 2: Run red test**

Run: `npm run test -- server/state-persistence.test.ts server/store.test.ts`

Expected: fail because `server/state-persistence.ts`, `PamState.stateStorage`, and store snapshot writes do not exist yet.

### Task 2: Backend Snapshot Boundary

**Files:**
- Create: `server/state-persistence.ts`
- Modify: `server/store.ts`

- [x] **Step 1: Add state storage types and sink**

Support `PAM_STATE_SNAPSHOT_PATH` as an atomic JSON snapshot file sink.

- [x] **Step 2: Add snapshot hashing**

Every committed mutation creates a snapshot with `sequence`, `savedAt`, sanitized state payload, and `hash`.

- [x] **Step 3: Persist on commit**

`createPamStore().commit()` writes the snapshot and updates `stateStorage` before returning state.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [x] **Step 1: Render state storage readiness**

Show `stateStorage` in Audit Center and include it in the production risk summary.

- [x] **Step 2: Document snapshot sink**

Document `PAM_STATE_SNAPSHOT_PATH` and the remaining database migration requirement.

### Task 4: Verification

**Files:**
- none

- [x] **Step 1: Run full verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [x] **Step 2: Browser smoke test**

Restart dev server and verify Audit Center shows `业务状态快照` with `缺少状态持久化`, and Integration risk count includes the storage risk with zero console errors.
