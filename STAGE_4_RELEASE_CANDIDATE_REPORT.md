# BriefReady Stage 4 Release Candidate Report

**Date:** 2026-12-09  
**Branch:** `main` (pre-existing uncommitted work in [cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts) and `BriefReady_Round2_PDF_Resources/`, plus Stage 1–3 edits, preserved intact)  
**Baseline:** [STAGE_3_PRODUCTION_READINESS_REPORT.md](file:///e:/Projects/BriefReady/STAGE_3_PRODUCTION_READINESS_REPORT.md)

---

## 1. Executive Summary & Release Candidate Recommendation

### Recommendation: **Codebase Release Candidate = PASS (Ready for Staging/Pre-Production); Production Launch = Conditional NO-GO until external manual actions below are completed**

All Stage 3 code-level verification defects and build blockers have been resolved:
- **Backend Strict TypeScript Check (`npm run typecheck:server`):** **PASS (`exit 0`)** across all backend runtime files with `strict: true` (zero compiler relaxations or suppressions).
- **Reproducible Production Backend Build & Multi-Stage Container:** `npm run build:server` compiles cleanly to `dist-server/index.js`; the multi-stage [Dockerfile](file:///e:/Projects/BriefReady/Dockerfile) compiles TypeScript in a builder stage, installs only production Node dependencies + Python 3.11 worker packages in the final image, resolves `server/python/` & `server/migrations/` cleanly, boots `node dist-server/index.js`, and serves `/api/health` (`HTTP 200`).
- **Deterministic AI Clarification Contract Tests (`server/ai-routing.test.ts`):** Rewritten with deterministic fixtures verifying both valid outcomes (`unresolved` → clarification questions; complete `confirmed` → `0` clarifications), malformed/missing LLM output failure handling (`HTTP 400`), key non-leakage, and zero fallback to Ollama.
- **`SUPABASE_DB_CA_CERT` Strict Validation (`server/cloudSync.ts`):** Supports inline PEM certificates (normalizing `\n` escapes) and `.crt`/`.pem` secret file paths, validates PEM structure and base64 payload, fails closed on missing files or malformed certificates, and never disables `rejectUnauthorized` in production.
- **Pre-Deployment Validation CLI (`npm run preflight`):** Verifies required production env vars, HTTPS origins, strict Postgres TLS/CA config, encryption key length, Render persistent disk paths, frontend API URL, Resend URLs, and cloud Offline unavailability without ever printing secret values.

**Remaining External Pre-Launch Actions (Why Production Go-Live Waits Until Applied):**
1. Apply [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) manually in Supabase Postgres.
2. Download Supabase's Database CA certificate (`prod-ca-2021.crt`) and configure `SUPABASE_DB_CA_CERT` in Render so strict TLS succeeds against Supabase's session pooler (`SELF_SIGNED_CERT_IN_CHAIN` observed when unset).
3. Populate real production HTTPS domains across Render (`BRIEFREADY_ALLOWED_ORIGIN`, `APP_BASE_URL`), Vercel (`VITE_APP_ORIGIN`, `VITE_API_BASE_URL`), and Supabase Auth URL/OAuth callback settings, then run post-deploy smoke tests.
4. *(Local dev host note)* On this Windows workstation, the local `ollama` v`0.40.21` daemon fails to initialize (`Unable to init instance: Unspecified error`), so live local Ollama tests in `phase3.test.ts`–`phase6.test.ts` failed with `ECONNREFUSED 127.0.0.1:11434`.

---

## 2. Exact Stage 4 Changes

### Modified Files
- [package.json](file:///e:/Projects/BriefReady/package.json): Added `"typecheck:server"`, `"build:server"`, `"start:prod"` (`node dist-server/index.js`), and `"preflight"` (`tsx server/scripts/preflight.ts`); preserved `"dev"`, `"dev:server"` (`tsx watch`), `"start"` (`tsx server/index.ts`), and `"build"`.
- [Dockerfile](file:///e:/Projects/BriefReady/Dockerfile): Converted to a clean multi-stage build (Stage 1 builds `dist-server/` via `npm ci && npm run build:server`; Stage 2 installs Python 3.11 + `server/requirements.txt` + `npm ci --omit=dev`, copies `dist-server`, `server/migrations`, `server/python`, and starts via `CMD ["npm", "run", "start:prod"]`).
- [.gitignore](file:///e:/Projects/BriefReady/.gitignore) & [.dockerignore](file:///e:/Projects/BriefReady/.dockerignore): Added `dist-server/` / `dist-server`.
- [server/db.ts](file:///e:/Projects/BriefReady/server/db.ts) & [server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts): Updated `MIGRATIONS_DIR`, default `DATA_DIR`/`STORAGE_DIR`, and `PYTHON_WORKER` to check local `__dirname` first and fall back to `process.cwd()/server/...` so both `tsx server/index.ts` and compiled `node dist-server/index.js` resolve Python workers and SQL migrations identically.
- **Strict TypeScript Fixes (zero weakened settings):**
  - Created [server/routes/routeParams.ts](file:///e:/Projects/BriefReady/server/routes/routeParams.ts) (`paramStr()` to narrow Express 5 `string | string[]` params cleanly).
  - Updated [analysis.ts](file:///e:/Projects/BriefReady/server/routes/analysis.ts), [briefs.ts](file:///e:/Projects/BriefReady/server/routes/briefs.ts), [projects.ts](file:///e:/Projects/BriefReady/server/routes/projects.ts), [rag.ts](file:///e:/Projects/BriefReady/server/routes/rag.ts), [sources.ts](file:///e:/Projects/BriefReady/server/routes/sources.ts), [workspaces.ts](file:///e:/Projects/BriefReady/server/routes/workspaces.ts), [client.ts](file:///e:/Projects/BriefReady/server/routes/client.ts), [marketplace.ts](file:///e:/Projects/BriefReady/server/routes/marketplace.ts), [workspaceService.ts](file:///e:/Projects/BriefReady/server/services/workspaceService.ts), [generator.ts](file:///e:/Projects/BriefReady/server/briefs/generator.ts), [engine.ts](file:///e:/Projects/BriefReady/server/reasoning/engine.ts), and [pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts) with explicit `SQLOutputValue` / `as unknown as` row typing and `paramStr()`.
- [server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts): Added and exported `resolveSupabaseCaCert(rawInput)` and parameterized `buildPgSslConfig(env)`.
- [server/ai-routing.test.ts](file:///e:/Projects/BriefReady/server/ai-routing.test.ts): Replaced live stochastic LLM call with deterministic HTTP mock scenarios covering unresolved clarifications, complete zero-clarification outcome, malformed JSON (`HTTP 400`), missing choices (`HTTP 400`), and missing `SARVAM_API_KEY` (`HTTP 400`, zero fallback).

### Created Files
- [tsconfig.server.json](file:///e:/Projects/BriefReady/tsconfig.server.json): Strict NodeNext backend TypeScript config targeting `ES2022` -> `dist-server/`.
- [server/scripts/preflight.ts](file:///e:/Projects/BriefReady/server/scripts/preflight.ts): Zero-secret production readiness validator (`runProductionPreflight()` + CLI).
- [server/stage4-release-candidate.test.ts](file:///e:/Projects/BriefReady/server/stage4-release-candidate.test.ts): Unit tests for CA PEM/file/malformed rejection and preflight validation + secret non-disclosure.
- [STAGE_4_RELEASE_CANDIDATE_REPORT.md](file:///e:/Projects/BriefReady/STAGE_4_RELEASE_CANDIDATE_REPORT.md): This release candidate report.

---

## 3. Verification Reviews (`SUPABASE_DB_CA_CERT` & Migration `202612090001`)

### 3.1 `SUPABASE_DB_CA_CERT` Behavior ([server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts))
- **Accepted Inputs:**
  1. **Inline PEM string:** Contains `-----BEGIN CERTIFICATE-----` and `-----END CERTIFICATE-----` (escaped `\n` sequences normalized automatically for single-line env UIs).
  2. **Filesystem path:** e.g. `/etc/secrets/prod-ca-2021.crt` (Render Secret Files) or a readable local `.crt`/`.pem` path.
- **Validation & Fail-Closed Guarantees:**
  - Missing file path, directory path, missing `BEGIN/END CERTIFICATE` markers, or invalid/empty base64 body throws immediately instead of falling back to insecure TLS.
  - When `NODE_ENV=production` or `RENDER=true` and `SUPABASE_DB_CA_CERT` is unset, `buildPgSslConfig()` still enforces `rejectUnauthorized: true`. No certificates are embedded in source control.

### 3.2 Migration Compatibility (`202612090001_sync_processing_and_analysis_jobs.sql`)
Reviewed against [supabase/migrations/](file:///e:/Projects/BriefReady/supabase/migrations), [server/scripts/apply-supabase-migrations.ts](file:///e:/Projects/BriefReady/server/scripts/apply-supabase-migrations.ts), and `cloudSync.ts`:
- **Schema & History Alignment:** `apply-supabase-migrations.ts` supersedes `202612060001` (`MIN_FORWARD_VERSION = "202612070001"`). From `202612070002` and `202612070007` onward, `public.projects.id` and `public.source_documents.id` are `TEXT`, matching `processing_jobs` and `analysis_jobs` in `202612090001` and `TABLE_SPECS` / `ensureCloudSchema()` in `cloudSync.ts`.
- **Foreign Keys & Existing Data Safety:** `project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` and `source_id TEXT REFERENCES public.source_documents(id) ON DELETE SET NULL` require no destructive alterations to existing records.
- **RLS & Privileges:** Calls `public.can_read_project(project_id)` / `public.can_edit_project(project_id)` (defined in `202612070007`), revokes `PUBLIC` and `anon`, grants `SELECT, INSERT, UPDATE, DELETE` to `authenticated` and `ALL` to `service_role`.
- **Idempotency:** Safe to re-run or apply even if `ensureCloudSchema()` previously created the base tables (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP POLICY IF EXISTS`). Not executed against live production.

---

## 4. Verification Results (Reported Separately After Final Edits)

| Check | Exact Command | Result | Details / Scope |
| :--- | :--- | :--- | :--- |
| **Backend Strict Typecheck** | `npm run typecheck:server` (`tsc -p tsconfig.server.json --noEmit`) | **PASS** (`exit 0`) | 0 errors across all server runtime modules under `strict: true` |
| **Preflight Script Strict Typecheck** | `npx tsc --noEmit --strict --target ES2022 --module NodeNext --moduleResolution NodeNext --skipLibCheck server/scripts/preflight.ts` | **PASS** (`exit 0`) | 0 errors |
| **Production Backend Build** | `npm run build:server` (`tsc -p tsconfig.server.json`) | **PASS** (`exit 0`) | Emitted `dist-server/` cleanly |
| **Frontend Typecheck** | `npx tsc --noEmit` | **PASS** (`exit 0`) | 0 errors across `src/` |
| **Vite Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** (`exit 0`, `12.19s`) | Clean `dist/`; non-blocking chunk size advisory (`index-*.js` 897.86 kB / 256.04 kB gzip) |
| **Stage 1–4 + Core Server Suite (12 files)** | `$env:BRIEFREADY_DISABLE_CLOUD_SYNC="true"; npx tsx --test server/stage1-readiness.test.ts server/stage2-readiness.test.ts server/stage3-integration.test.ts server/stage4-release-candidate.test.ts server/ai-routing.test.ts server/supabase.test.ts server/cloudSync.test.ts server/frontend-auth-foundation.test.ts server/auth-phase1.test.ts server/team-collaboration.test.ts server/marketplace.test.ts server/client-workspace.test.ts` | **PASS** (**34/34**, `31.90s`) | Zero failures/skips; includes live Supabase Auth/RLS/Storage isolation (`supabase.test.ts`, `team-collaboration.test.ts`) and deterministic AI routing/clarification contract tests |
| **Expanded Backend Suite (23 files)** | Same prefix + `phase2`, `phase2-routes-and-api`, `phase3`, `phase4`, `phase5`, `phase6`, `multisource`, `clarifications`, `auth-context`, `auth-ui`, `sidebar` | **56/60 PASS, 4 FAIL** (`69.83s`) | The 4 failures (`phase3:188`, `phase4:48`, `phase5:48`, `phase6:126`) require live local Ollama (`connect ECONNREFUSED 127.0.0.1:11434`); all non-Ollama tests (56/56) passed |
| **Pre-Deployment Preflight Script** | `npm run preflight` against current local `.env` | **FAIL (expected)** (`exit 1`) | Printed zero secrets; accurately flagged 8 missing/local-only production gaps (`BRIEFREADY_ALLOWED_ORIGIN`, `VITE_APP_ORIGIN`, `VITE_API_BASE_URL`, `SUPABASE_DB_CA_CERT`, `BRIEFREADY_DATA_DIR`, `BRIEFREADY_DB_PATH`, `BRIEFREADY_CHROMA_DIR`, `APP_BASE_URL` HTTPS) + 1 warning |
| **Host Python Imports** | `python -c "import fitz, docx, chardet, PIL, chromadb; print('HOST_PYTHON_IMPORTS_OK')"` | **PASS** (`exit 0`) | PyMuPDF, python-docx, chardet, Pillow, ChromaDB ready |
| **Docker Multi-Stage Build** | `docker build -t briefready-api-stage4-rc .` | **PASS** (`exit 0`) | Built `dist-server` cleanly and produced `npm ci --omit=dev` + `/opt/venv` runtime image |
| **Container `/api/health` & Paths Smoke** | `docker run ... -e NODE_ENV=production -e RENDER=true ... briefready-api-stage4-rc` → `GET /api/health` + `ls` + Python check | **PASS** (`HTTP 200`, `exit 0`) | Booted via `node dist-server/index.js`; `/api/health` returned `{"ok":true,"service":"briefready-api"}`; confirmed `CONTAINER_PYTHON_OK`, `/app/dist-server/index.js`, `/app/server/python/*.py`, `/app/server/migrations/001_initial.sql`, and `/var/data` SQLite WAL files |

---

## 5. Final Environment Configuration Matrix (Zero Secret Values Exposed)

### 5.1 Vercel (Frontend Static SPA)
| Variable | Visibility | Expected Format / Source | Setup Owner |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Public | `https://<project-ref>.supabase.co` | Manual (Vercel Env) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable/anon key (never `sb_secret_`) | Manual (Vercel Env) |
| `VITE_APP_ORIGIN` | Public | `https://<frontend-domain>` (e.g. `https://app.briefready.com`) | Manual (Vercel Env) |
| `VITE_API_BASE_URL` | Public | `https://<render-backend-domain>` (e.g. `https://api.briefready.com`) | Manual (Vercel Env) |

### 5.2 Render (Backend Docker Web Service, Single Instance + `/var/data` Disk)
| Variable | Visibility | Expected Format / Source | Setup Owner |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Non-secret | `production` | Dockerfile / Manual |
| `HOST` | Non-secret | `0.0.0.0` | Dockerfile |
| `PORT` | Non-secret | Render-assigned port (container exposes `4000`) | Render Auto |
| `RENDER` / `BRIEFREADY_CLOUD_DEPLOYMENT` | Non-secret | `true` (`RENDER=true` auto-injected by Render) | Render Auto / Manual |
| `BRIEFREADY_ENCRYPTION_KEY` | **Secret** | Random string ≥ 32 chars (no placeholder prefixes) | Manual (Render Env) |
| `BRIEFREADY_ALLOWED_ORIGIN` | Non-secret | Comma-separated Vercel origins (`https://<frontend-domain>`) | Manual (Render Env) |
| `BRIEFREADY_TRUST_PROXY_HOPS` | Non-secret | `1` direct Render proxy (`2` if behind Cloudflare/CDN) | Manual (Render Env) |
| `BRIEFREADY_DATA_DIR` | Non-secret | `/var/data` | Manual (Render Env) |
| `BRIEFREADY_DB_PATH` | Non-secret | `/var/data/briefready.db` | Manual (Render Env) |
| `BRIEFREADY_CHROMA_DIR` | Non-secret | `/var/data/chroma` | Manual (Render Env) |
| `SUPABASE_URL` | Non-secret | `https://<project-ref>.supabase.co` | Manual (Render Env) |
| `SUPABASE_PUBLISHABLE_KEY` | Non-secret | Supabase publishable/anon key | Manual (Render Env) |
| `SUPABASE_SECRET_KEY` | **Secret** | Supabase service-role/secret key (`SUPABASE_SERVICE_ROLE_KEY` fallback) | Manual (Render Env) |
| `DATABASE_URL` | **Secret** | `postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres` (or pooler URI) | Manual (Render Env) |
| `SUPABASE_DB_CA_CERT` | **Secret / Cert** | Inline PEM (`-----BEGIN CERTIFICATE-----...`) or Render Secret File path (`/etc/secrets/prod-ca-2021.crt`) | Manual (Render Secret/Env) |
| `SUPABASE_DB_POOLER_HOST` | Non-secret (Opt) | Override pooler host if different region (default `aws-1-ap-northeast-2.pooler.supabase.com`) | Optional |
| `SUPABASE_DB_POOLER_PORT` | Non-secret (Opt) | `5432` | Optional |
| `SARVAM_API_KEY` | **Secret** | Sarvam AI API subscription key | Manual (Render Env) |
| `SARVAM_API_BASE_URL` | Non-secret | `https://api.sarvam.ai` | Manual (Render Env) |
| `SARVAM_CHAT_MODEL` | Non-secret | `sarvam-105b` | Manual (Render Env) |
| `RESEND_API_KEY` | **Secret** | Resend API key (`re_...`) | Manual (Render Env) |
| `RESEND_FROM_EMAIL` | Non-secret | Verified sender identity (`BriefReady <noreply@verified-domain>`) | Manual (Render Env) |
| `APP_BASE_URL` | Non-secret | `https://<frontend-domain>` (must be HTTPS Vercel URL for email invite links) | Manual (Render Env) |
| `OLLAMA_BASE_URL` | Non-secret (Opt) | Leave unset in cloud so Offline Mode safely reports `Unavailable` | Do not set loopback |

### 5.3 Supabase Dashboard & Resend Manual Settings
- **Supabase Auth URL Configuration:**
  - Site URL: `https://<frontend-domain>`
  - Redirect URLs: `https://<frontend-domain>/auth/callback`, `https://<frontend-domain>/login`, `https://<frontend-domain>/reset-password`, `https://<frontend-domain>/verify-email`, `https://<frontend-domain>/app/dashboard`
  - OAuth Providers (Google / GitHub): callback URI `https://<project-ref>.supabase.co/auth/v1/callback`
- **Supabase Storage:** Confirm `briefready-originals` and `briefready-generated` remain **private**.
- **Supabase Database:** Apply [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) and export Supabase's CA certificate into `SUPABASE_DB_CA_CERT`.
- **Resend:** Ensure sender domain in `RESEND_FROM_EMAIL` has verified SPF/DKIM DNS records before inviting external users.

---

## 6. Pre-Deployment Runbook

1. Export production Render + Vercel env values and run `npm run preflight` (confirm `"ok": true` and `errors: 0`).
2. Apply Supabase migration `202612090001_sync_processing_and_analysis_jobs.sql` and verify RLS on `processing_jobs` and `analysis_jobs`.
3. Provision Render Web Service (single instance, Docker runtime, `/var/data` disk attached, `/api/health` healthcheck).
4. Deploy Vercel frontend with `vercel.json` SPA rewrites and production `VITE_*` variables.
5. Run live staging smoke verification: `/api/health`, `/api/projects/capabilities` (confirm Offline `Unavailable` in UI), OAuth callback login, team invitation email via Resend, and Online source upload → `sarvam-105b` analysis → brief export download.
