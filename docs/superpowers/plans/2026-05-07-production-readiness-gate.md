# Production Readiness Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a production readiness gate so deployments do not route traffic to instances with missing adapters or non-durable evidence/state storage.

**Architecture:** Add `server/readiness.ts` to evaluate adapter and platform storage blockers from `PamState`. Keep `/api/health` as a liveness check, and add `/api/readiness` that returns 503 when blockers exist. Frontend Integration page displays the same readiness summary so operators see exactly why the instance is not production-ready.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: Readiness Tests

**Files:**
- Create: `server/readiness.test.ts`
- Modify: `server/api.test.ts`

- [x] **Step 1: Write failing tests**

Add tests for:
- default state is not production-ready and lists missing adapters/storage blockers;
- a fully healthy state returns `ready: true`;
- `GET /api/readiness` returns HTTP 503 when blockers exist;
- `GET /api/health` remains HTTP 200 liveness.

- [x] **Step 2: Run red test**

Run: `npm run test -- server/readiness.test.ts server/api.test.ts`

Expected: fail because `server/readiness.ts` and `/api/readiness` do not exist.

### Task 2: Backend Readiness Gate

**Files:**
- Create: `server/readiness.ts`
- Modify: `server/api.ts`

- [x] **Step 1: Add readiness report types**

Define `ReadinessReport` with `ready`, `mode`, `blockers`, `warnings`, and `checkedAt`.

- [x] **Step 2: Aggregate blockers**

Adapters with `缺少生产配置` or `生产连接失败`, storage risks containing `缺少`/`失败`, and RADIUS `等待生产探测` become readiness blockers.

- [x] **Step 3: Expose `/api/readiness`**

Return 200 when ready; return 503 with the full report when blocked.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/api.ts`
- Modify: `src/App.tsx`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [x] **Step 1: Add readiness fetch**

Frontend fetches `/api/readiness` independently from `/api/state`; 503 is parsed as a report instead of thrown away.

- [x] **Step 2: Render readiness gate**

Integration page shows `生产就绪门禁`, status, blocker count, and first blockers.

- [x] **Step 3: Document liveness vs readiness**

Document `/api/health` for process liveness and `/api/readiness` for production traffic gating.

### Task 4: Verification

**Files:**
- none

- [x] **Step 1: Run full verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [x] **Step 2: Browser/API smoke test**

Restart dev server and verify `/api/readiness` returns 503 with blockers, `/api/health` returns 200, and Integration page renders the readiness gate with zero console errors.
