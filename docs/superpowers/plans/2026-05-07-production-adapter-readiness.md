# Production Adapter Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace static enterprise adapter status with production-aware configuration checks, safe health probes, secret redaction, risk reporting, and frontend visibility.

**Architecture:** Keep the in-memory store but make adapter state derived from a typed production config layer. `server/adapters.ts` owns config mapping and probe logic; `server/store.ts` records probe results and audit events; `src/App.tsx` displays production readiness instead of static "connected" claims.

**Tech Stack:** TypeScript, Node fetch, React, Vitest, Playwright.

---

### Task 1: Production Adapter Tests

**Files:**
- Create: `server/adapters.test.ts`

- [ ] **Step 1: Write failing tests**

Add tests for missing config, redacted config, successful HTTP probe, failed HTTP probe, and store-level audit.

- [ ] **Step 2: Run red test**

Run: `npm run test -- server/adapters.test.ts`

Expected: fail because config readers, probe functions, and adapter risk fields do not exist.

### Task 2: Adapter Config and Health Probe

**Files:**
- Modify: `server/adapters.ts`
- Modify: `server/store.ts`
- Modify: `server/api.ts`

- [ ] **Step 1: Add env-derived config**

Support `PAM_VAULT_ADDR`, `PAM_VAULT_TOKEN`, `PAM_SMS_GATEWAY_URL`, `PAM_SMS_API_KEY`, `PAM_SSO_ISSUER_URL`, `PAM_SSO_CLIENT_ID`, `PAM_RADIUS_HOST`, `PAM_RADIUS_PORT`, `PAM_RADIUS_SHARED_SECRET`, `PAM_PROTOCOL_CONNECTOR_URL`, `PAM_PROTOCOL_CONNECTOR_TOKEN`.

- [ ] **Step 2: Add redacted adapter status**

Adapter rows must expose missing required variables and safe endpoint information but never expose tokens/secrets.

- [ ] **Step 3: Add health probe**

HTTP adapters use `fetch` with a timeout; RADIUS validates config readiness without pretending to complete UDP authentication. Store probe results with `lastChecked`, `lastError`, and `latencyMs`.

- [ ] **Step 4: Update API dispatcher**

Make `POST /api/adapters/:id/test` await the async store action.

### Task 3: Frontend Readiness Visibility

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Update initial adapter fallback**

Use backend adapter fields for `configured`, `missing`, `lastError`, and `latencyMs`.

- [ ] **Step 2: Show production risks**

In enterprise integrations, show a concise readiness summary and per-adapter missing config/last error.

### Task 4: Docs and Verification

**Files:**
- Add: `.env.example`
- Modify: `README.md`
- Modify: `docs/jumpserver-analysis.md`

- [ ] **Step 1: Document env variables**

Explain which variables are required for each real integration and what remains out of scope without infrastructure.

- [ ] **Step 2: Full verification**

Run `npm run test`, `npm run lint`, `npm run build`, and Playwright smoke testing.
