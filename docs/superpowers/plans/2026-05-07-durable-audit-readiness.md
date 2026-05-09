# Durable Audit Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make audit logging production-aware by adding append-only persistence, hash-chain integrity metadata, and explicit risk state when no durable audit sink is configured.

**Architecture:** Keep the existing audit table shape for the UI, but enrich new audit events with sequence/hash/persistence fields. `server/audit.ts` owns event hashing and optional JSONL file sink. `server/store.ts` uses a sink dependency for every `withAudit` call and updates `PamState.auditStorage`. The frontend displays audit storage risk in the Audit Center.

**Tech Stack:** TypeScript, Node HTTP API, React, Vitest, Playwright.

---

### Task 1: Audit Persistence Tests

**Files:**
- Create: `server/audit.test.ts`

- [ ] **Step 1: Write failing tests**

Add tests for:
- missing `PAM_AUDIT_LOG_PATH` exposes `缺少持久审计存储`;
- audit events include `sequence`, `previousHash`, `hash`;
- store audit events are marked not persisted when no sink exists;
- injected sink writes events and updates `auditStorage` to `审计链完整`;
- sink failure marks `审计写入失败` without dropping the in-memory event.

- [ ] **Step 2: Run red test**

Run: `npm run test -- server/audit.test.ts`

Expected: fail because audit module, storage state, and sink dependency do not exist.

### Task 2: Backend Audit Chain

**Files:**
- Create: `server/audit.ts`
- Modify: `server/store.ts`

- [ ] **Step 1: Implement audit hash chain**

Add deterministic SHA-256 event hashing with sequence and previous hash.

- [ ] **Step 2: Implement optional JSONL sink**

Use `PAM_AUDIT_LOG_PATH` for append-only JSONL writes. Do not write secrets.

- [ ] **Step 3: Wire store withAudit**

Every audit-producing action must produce hash-chain metadata and update `auditStorage`.

### Task 3: Frontend and Docs

**Files:**
- Modify: `src/App.tsx`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [ ] **Step 1: Render audit storage readiness**

Show audit storage status, risk, sink, last hash, persisted count, and last error.

- [ ] **Step 2: Document audit sink**

Document `PAM_AUDIT_LOG_PATH` and the remaining production requirement for object storage / ES / OpenSearch.

### Task 4: Verification

**Files:**
- none

- [ ] **Step 1: Full command verification**

Run `npm run test`, `npm run lint`, `npm run build`.

- [ ] **Step 2: Browser smoke test**

Restart dev server and verify Audit Center shows audit storage risk with zero console errors.
