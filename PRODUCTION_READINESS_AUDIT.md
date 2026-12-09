# BriefReady Production Readiness Audit

**Audit Date:** 2026-12-08  
**Git Branch:** `main` (`b447439` — dirty working tree: modified `server/cloudSync.ts`, untracked `BriefReady_Round2_PDF_Resources/`)  
**Overall Verdict:** **NOT READY FOR PRODUCTION DEPLOYMENT** — Critical architectural, security, runtime, and persistence blockers remain.

---

## 1. Verified Repository Structure & Tooling

- **Repository Layout (Monorepo at Root):**
  - **Frontend Root:** `.` (repository root) — `index.html`, `vite.config.ts`, `tsconfig.json`, `src/`
  - **Backend Root:** `server/` (shares root `package.json`) — `server/index.ts` plus Python subprocess workers in `server/python/`
  - **Supabase Config & Migrations:** `supabase/config.toml`, `supabase/migrations/` (9 SQL files, `202612060001`–`202612070008`), plus SQLite migrations in `server/migrations/` (17 SQL files, `001`–`016`).
- **Package Manager & Runtimes (Verified Locally):**
  - `npm` `11.19.1` (`package-lock.json` present)
  - Node.js `v26.13.0` (required: `>= 22.5` because `server/db.ts` uses built-in `node:sqlite` `DatabaseSync`)
  - Python `3.11.9` (used by `server/python/intelligence_worker.py` and `server/python/export_worker.py`)
- **Framework Versions (`package.json`):**
  - **Frontend:** React `^19.0.0`, Vite `^6.2.0`, TypeScript `~5.7.2`, React Router DOM `^7.18.7`, Tailwind CSS `^3.4.17`, `@supabase/supabase-js` `^2.120.0`.
  - **Backend:** **Node.js + Express 5 (`express@^5.3.0`) + TypeScript (`tsx@^4.23.15`)**, `pg@^8.23.1`, `multer@^2.5.0`, `resend@^6.42.0`.
  - **Important Framework Discrepancy:** **No FastAPI, Uvicorn, ASGI, `requirements.txt`, or `pyproject.toml` exists in this repository.** The backend is an Express 5 Node.js application that spawns Python CLI workers (`intelligence_worker.py`, `export_worker.py`).
- **Existing Scripts & Deployment Configs:**
  - `package.json` scripts: `dev`, `dev:client` (`vite`), `dev:server` (`tsx watch server/index.ts`), `build` (`tsc -b && vite build`), `preview` (`vite preview`).
  - **Missing:** No `start` script, no backend build script, no `engines.node`, no `vercel.json`, no `render.yaml`, no `Dockerfile`, no `requirements.txt`.

---

## 2. Exact Frontend & Backend Deployment Roots

| Target | Service | Root Directory | Current State |
| :--- | :--- | :--- | :--- |
| **Vercel** | Frontend SPA | `.` (repo root) | Buildable via `npm run build` → `dist/`, missing `vercel.json` & API base URL |
| **Render** | Backend API | `.` (repo root, entry `server/index.ts`) | Shares root `package.json`; missing `start` script, Python manifest, & persistent storage architecture |

---

## 3. Frontend Audit & Required Vercel Configuration

### Findings
1. **API Base URL Hardcoded to Relative `/api/...` (Critical Blocker):**
   - `vite.config.ts` proxies `/api` to `http://127.0.0.1:4000` only in local Vite dev mode.
   - `src/lib/api.ts` sends all requests (`authenticatedFetch` and `fetch("/api/invitations/inspect")` at line 1820) to relative `"/api/..."` paths with **no `VITE_API_BASE_URL` support** and **no `vercel.json` rewrite**. In production on Vercel, every API call hits Vercel itself and fails.
2. **SPA Client-Side Routing Fallback Missing (Critical Blocker):**
   - `src/App.tsx` uses `BrowserRouter` for `/app/*`, `/client/*`, `/auth/callback`, `/invite/:token`, `/verify-email`, `/reset-password`, etc. Without a rewrite to `/index.html`, refreshing or opening deep links (including OAuth `/auth/callback`) on Vercel returns `404`.
3. **Hardcoded Demo Credentials in Frontend Bundle (Critical Security Blocker):**
   - `src/pages/auth/AuthPage.tsx` (lines 65–66) hardcodes `DEMO_ACCOUNT_EMAIL` and `DEMO_ACCOUNT_PASSWORD` directly in client-side source code, compiling real account credentials into the public `dist/assets/AuthPage-*.js` bundle.
4. **Assets & Bundle Size (Warning):**
   - Root PNG cursor assets (`Coffee Mug.png`, etc.) are imported as ES modules in `src/components/cursor/cursorConfig.ts` and emitted to `dist/assets/` (~6.19 MB across 11 PNGs). `dist/assets/index-*.js` is `897.86 kB` (>500 kB Vite warning).
5. **Frontend Env Exposure:**
   - Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and optional `VITE_APP_ORIGIN` are read in `src/`. No backend secrets appear in `src/`.

### Required Vercel Configuration
- **Framework Preset:** Vite | **Root Directory:** `.` | **Build Command:** `npm run build` | **Output Directory:** `dist`
- **SPA Routing (`vercel.json`):** Rewrite non-asset, non-API routes to `/index.html`.
- **API Routing Decision:** Update `src/lib/api.ts` to support `VITE_API_BASE_URL` pointing directly to the Render/Cloudflare API origin (recommended over Vercel `/api` rewrites, which impose serverless proxy timeouts on uploads and AI requests), and configure `BRIEFREADY_ALLOWED_ORIGIN` on the backend.
- **Environment Variables on Vercel:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ORIGIN` (canonical `https://...` frontend origin), and `VITE_API_BASE_URL` (once implemented).

---

## 4. Backend Audit & Required Render Configuration

*(Audited against the actual Node/Express 5 + Python-worker architecture rather than FastAPI.)*

### Findings
1. **No Production Start / Build Pipeline & Server `tsc` Fails (Critical Blocker):**
   - `package.json` has no `"start"` script and no `"build:server"` script.
   - `tsx` is in `devDependencies` (unavailable if production installs omit dev dependencies).
   - Running `npx tsc --noEmit` on `server/index.ts` fails (`exit 2`) due to `@types/express` v5 `req.params` (`string | string[]`) and `node:sqlite` type mismatches, so compiling `server/` to JS fails without code fixes.
2. **Missing Python Manifest for Subprocess Workers (Critical Blocker):**
   - `server/intelligence/pipeline.ts` and `server/briefs/exporter.ts` spawn `python` (`intelligence_worker.py`, `export_worker.py`), requiring `pymupdf` (`fitz`), `python-docx`, `chardet`, `Pillow`, and `chromadb`.
   - A standard Render Node Web Service does not install Python packages, and no `requirements.txt` or `pyproject.toml` exists.
3. **Node.js Version Requirement (`node:sqlite`) (Blocker if unpinned):**
   - `server/db.ts` uses `node:sqlite` (`DatabaseSync`), requiring Node.js `>= 22.5` (not pinned in `package.json` `engines` or `.node-version`).
4. **Ephemeral Render Disk Breaks SQLite, Files, Exports, Keys, & ChromaDB (Critical Blocker):**
   - **Primary DB (`server/data/briefready.db`):** SQLite is the primary operational store. `server/cloudSync.ts` syncs most domain tables to Postgres (`DATABASE_URL`), **excluding `analysis_jobs` and `processing_jobs`**, and relies on `hydrateUserFromCloud` on cold start. Worse, `cloudSync.ts:27` **disables cloud sync completely whenever `BRIEFREADY_DB_PATH` is set** (intended for tests), so pointing `BRIEFREADY_DB_PATH` to a Render Persistent Disk silently turns off Supabase Postgres sync.
   - **Exports (`server/data/exports/`):** `downloadBriefExportApi` (`src/lib/api.ts:791`) fetches `/api/projects/:id/brief/exports/:exportId/download`, which streams `record.file_path` from local disk (`server/routes/briefs.ts:573`) instead of using Supabase signed URLs (`BUCKET_GENERATED`). On Render restarts, downloads `404`.
   - **Source Files (`server/storage/sources/` & `server/data/marketplace/`):** `pipeline.ts` (Sarvam Doc AI & Python extraction) and `/retry` read `src.storage_path` from local disk with no fallback download from Supabase Storage (`BUCKET_ORIGINALS`), and uploaded temp files are never cleaned up after Supabase upload.
   - **Encryption Master Key (`server/crypto.ts`):** If `BRIEFREADY_ENCRYPTION_KEY` is missing or `< 32` chars, a `.master.key` is generated in `server/data/.master.key` on ephemeral disk, making stored per-project encrypted keys undecryptable after restart.
   - **ChromaDB (`server/data/chroma/`):** Local `PersistentClient` on ephemeral disk; wiped on every deploy/restart and not synced to Supabase.
5. **In-Memory Background Queues & Reverse-Proxy Rate Limiter (Blockers/Warnings):**
   - `enqueueSourcePipeline` (`pipeline.ts:595`) is a single in-memory sequential Promise chain, and `startProjectAnalysisJob` (`engine.ts:165`) tracks jobs in an in-memory `Map` (`activeJobAbortControllers`). Render restarts, deploys, free-tier sleep (15 min), or multi-instance scaling terminate active jobs (`reconcileOrphanedJobs` marks them `failed`).
   - `POST /api/projects/:id/analysis/run` without `async: true` disables Node timeouts (`req.setTimeout(0)`), which will still hit Render/Cloudflare HTTP proxy timeouts (e.g., Cloudflare 100s timeout `524`).
   - No WebSockets or SSE (`EventSource`/`text/event-stream`) are used; status updates use REST polling.
   - `server/index.ts:83-103` rate-limits by `req.ip` without `app.set("trust proxy", 1)`. Behind Render/Cloudflare, clients may share a single proxy IP rate-limit bucket.
6. **Port Binding & Health Check (Verified Compatible):**
   - `server/index.ts:419-424` binds `HOST` (default `0.0.0.0`) and `PORT` (default `4000`).
   - `GET /api/health` returns `200` `{ ok: true, service: "briefready-api" }`.

### Required Render Configuration
- **Service Type:** **Docker Web Service** (recommended so Node `>= 22.5` + Python `3.11` + `requirements.txt` packages coexist cleanly) OR Node `>= 22.5` runtime with Python toolchain + `tsx` moved to `dependencies` and `"start": "tsx server/index.ts"` added.
- **Health Check Path:** `/api/health`
- **Persistent Disk / Architecture:** Either eliminate local SQLite/disk dependency (query Postgres + Supabase Storage directly) OR attach a Render Persistent Disk (`single instance only`) and remove the `BRIEFREADY_DB_PATH` guard that disables `cloudSync.ts`.
- **Plan Sizing:** Paid always-on instance (avoid Free tier 15-min spin-down killing in-flight jobs and cold-start latency).

---

## 5. Supabase & Cloudflare Requirements

### Supabase Integration Findings
- **Auth & JWT Verification:** Frontend uses `@supabase/supabase-js` with `flowType: "pkce"`. Backend (`server/supabase.ts`, `server/auth.ts`) verifies Bearer tokens via `client.auth.getUser(token)` and checks `profiles` via user-scoped RLS (60s SHA-256 in-memory cache).
- **PostgreSQL Connectivity:** `server/cloudSync.ts` uses `pg.Pool` (`max: 5`) against `DATABASE_URL` with fallback to a hardcoded pooler host (`aws-1-ap-northeast-2.pooler.supabase.com:5432`) and `ssl: { rejectUnauthorized: false }` (disables TLS certificate verification — security warning).
- **Storage Buckets & RLS:** Private buckets `briefready-originals` (25 MB) and `briefready-generated` (50 MB) with traversal-safe RLS (`202612070003`). Account deletion (`DELETE /api/auth/account`) cleans storage, local files, Postgres, and Supabase Auth.
- **OAuth & Email Redirects (`supabase/config.toml`):** Currently configured for `http://localhost:5173` plus placeholder `https://your-production-domain.com/auth/callback`.

### Required Supabase & Cloudflare Configuration
- **Supabase Dashboard > Authentication > URL Configuration:**
  - Set **Site URL** to production Vercel URL (`https://<frontend-domain>`).
  - Add **Redirect URLs:** `https://<frontend-domain>/auth/callback`, `https://<frontend-domain>/verify-email`, `https://<frontend-domain>/reset-password`.
- **Google & GitHub OAuth Providers:** Authorized redirect URI in Google Cloud / GitHub OAuth Apps must point to `https://<project-ref>.supabase.co/auth/v1/callback`, with client ID/secret configured in Supabase Dashboard.
- **Database Migrations:** Ensure all 9 migrations in `supabase/migrations/` (`202612060001`–`202612070008`) are applied to the production Supabase Postgres instance.
- **Backend CORS:** Set `BRIEFREADY_ALLOWED_ORIGIN` to the exact comma-separated Vercel production/custom domain origin(s) (no trailing slash).
- **Cloudflare Requirements (if fronting frontend/API):**
  - Enable **SSL/TLS Full (strict)** for Vercel/Render origins.
  - Keep `POST /api/projects/:id/analysis/run` using `async: true` + polling (`GET /jobs/:jobId`), because Cloudflare's HTTP proxy times out synchronous requests around 100s (`HTTP 524`).
  - Do not cache `/api/*` or `/auth/callback*` responses at Cloudflare edge (`Cache-Control: bypass` / Page Rule or Cache Rule).
  - Set `app.set("trust proxy", 1)` on Express so Cloudflare/Render `X-Forwarded-For` IP headers work with rate limiting.

---

## 6. AI Processing Deployment Limitations

- **Online Mode (`server/reasoning/router.ts`, `sarvamAdapter.ts`, `sarvamDocAi.ts`):**
  - Uses Sarvam AI (`SARVAM_API_KEY`, `SARVAM_API_BASE_URL=https://api.sarvam.ai`, `SARVAM_CHAT_MODEL=sarvam-105b`) and Sarvam Document AI (`/doc-ai/v1/job/parse` for PDF/DOCX/images). Never falls back to Ollama.
  - **Limitation 1 (Hidden Ollama/ChromaDB Coupling):** Even in Online Mode, `server/intelligence/pipeline.ts:557-565` unconditionally calls `intelligence_worker.py index` using `OLLAMA_BASE_URL` + `nomic-embed-text` into local `CHROMA_DIR`. On Render where local Ollama is unreachable, every Online source upload degrades to `"Partially Completed"` with a vector-indexing warning, and `server/intelligence/rag.ts` falls back to SQLite keyword matching.
  - **Limitation 2 (Local Disk & Python Coupling):** Online `.txt` extraction (`pipeline.ts:284`) and PDF/DOCX export (`exporter.ts:194`) still require Python, and Sarvam Doc AI reads from local `storage_path` rather than Supabase Storage.
- **Offline Mode (`ollamaAdapter.ts`, `intelligence_worker.py`):**
  - Uses Ollama (`OLLAMA_BASE_URL` defaulting to `http://127.0.0.1:11434`, `OLLAMA_MODEL=qwen3:8b`, plus `glm-ocr:latest` for image/scanned-PDF OCR and `nomic-embed-text` for embeddings). Never falls back to Sarvam.
  - **Deployment Blocker:** Render cannot access a developer's `localhost:11434` / `127.0.0.1:11434` Ollama instance. Offline Mode is completely non-functional in cloud Render deployment unless pointed at a remotely hosted/tunneled Ollama GPU endpoint (with authentication/network security) or disabled in cloud builds.

---

## 7. Categorized Environment Variable Inventory (Names Only — No Secret Values)

### Frontend Public Variables (`VITE_*`)
- `VITE_SUPABASE_URL` (Required) — Supabase project URL (`https://<ref>.supabase.co`)
- `VITE_SUPABASE_PUBLISHABLE_KEY` (Required) — Browser-safe Supabase publishable/anon key
- `VITE_APP_ORIGIN` (Recommended in production) — Canonical frontend origin for OAuth/email redirects
- *(Missing / Needed)* `VITE_API_BASE_URL` — Not yet implemented in `src/lib/api.ts`

### Backend Secrets
- `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) (Required) — Admin operations (`deleteUser`, OAuth role completion)
- `DATABASE_URL` (Required for Postgres sync) — Supabase Postgres connection string
- `BRIEFREADY_ENCRYPTION_KEY` (Required in production, `>= 32` chars) — AES-256-GCM key for per-project encrypted API keys (avoids ephemeral `.master.key`)

### Supabase Configuration
- `SUPABASE_URL` (Required) — Backend Supabase project URL (must match `VITE_SUPABASE_URL`)
- `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`) (Required) — User-scoped RLS client & JWT verification
- `SUPABASE_DB_POOLER_HOST` (Optional) — Override Postgres pooler fallback host (currently defaults to `aws-1-ap-northeast-2.pooler.supabase.com`)
- `SUPABASE_DB_POOLER_PORT` (Optional, default `5432`) — Pooler port
- `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, `SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET` — Local `supabase/config.toml` only (hosted OAuth secrets live in Supabase Dashboard)

### AI Provider Configuration (Backend-Only)
- `SARVAM_API_KEY` (Required for Online Mode) — Central Sarvam AI subscription key
- `SARVAM_API_BASE_URL` (Optional, default `https://api.sarvam.ai`)
- `SARVAM_CHAT_MODEL` (Optional, default `sarvam-105b`)
- `OLLAMA_BASE_URL` (Optional, default `http://127.0.0.1:11434`) — Offline Mode / Chroma embeddings only
- `OLLAMA_MODEL` (Optional, default `qwen3:8b`)
- `OLLAMA_EMBEDDING_MODEL` (Optional, default `nomic-embed-text`)

### Email Delivery Configuration (Backend-Only)
- `RESEND_API_KEY` (Required for team invitations) — Resend API key
- `RESEND_FROM_EMAIL` (Required for team invitations) — Verified sender address (`Name <email@domain>`)
- `APP_BASE_URL` (Required for team invitations) — Production frontend URL for `/invite/:token` links (falls back to `http://localhost:5173` only if unvalidated)

### Storage, Infrastructure & Runtime Configuration
- `PORT` (Provided by Render, default `4000`)
- `HOST` (Optional, default `0.0.0.0`)
- `BRIEFREADY_ALLOWED_ORIGIN` (Required in production) — Comma-separated allowed CORS origins (missing from current `.env`)
- `BRIEFREADY_DB_PATH` (Test/Disk override — **Warning:** setting this currently disables `cloudSync.ts`)
- `BRIEFREADY_DISABLE_CLOUD_SYNC` (Optional `"true"` flag to disable Postgres sync)
- `BRIEFREADY_INVITE_RATE_LIMIT` (Optional, default `25` per workspace/hour)

---

## 8. Security & Secret Hygiene Check

- **Git Tracking:** `.env`, `server/data/`, and `server/storage/` are properly gitignored and **not** tracked in git (`git ls-files` confirmed). `.env.example` contains placeholders only.
- **CRITICAL — Hardcoded Demo Credentials:** `src/pages/auth/AuthPage.tsx:65-66` embeds a live email and password in client-side source (`DEMO_ACCOUNT_EMAIL` / `DEMO_ACCOUNT_PASSWORD`). Must be removed or replaced with an isolated server-issued/non-privileged sandbox before deployment.
- **CORS (`server/index.ts:53-73`):** Blocks unauthorized cross-origin mutating requests (`POST/PUT/PATCH/DELETE` → `403`), allows localhost/LAN regexes (`localhost`, `127.0.0.1`, RFC1918, `*.local`), and requires `BRIEFREADY_ALLOWED_ORIGIN` in production (currently unset in `.env`).
- **TLS Verification (`server/cloudSync.ts:48,108`):** `pg.Pool` sets `ssl: { rejectUnauthorized: false }`. Should validate Supabase CA / TLS in production.
- **Rate Limiting (`server/index.ts:83-103`):** In-memory IP bucket without `app.set("trust proxy", 1)`; vulnerable to shared-IP throttling behind Render/Cloudflare proxies.
- **Error Handling & Auth:** `server/index.ts:396-408` suppresses stack traces in 500 responses; `server/auth.ts` enforces Supabase JWT verification without legacy guest bypass.

---

## 9. Build, Typecheck & Test Results (Executed 2026-12-08)

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Frontend Typecheck** | `npx tsc --noEmit` | **PASS** (`exit 0`) | Covers `src/` only (`tsconfig.json`) |
| **Frontend Prod Build** | `npm run build` (`tsc -b && vite build`) | **PASS** (`exit 0`, `24.69s`) | Outputs `dist/`; warning on `index-*.js` (`897.86 kB`) |
| **Backend Typecheck** | `npx tsc --noEmit --module nodenext --moduleResolution nodenext --target es2022 --skipLibCheck --esModuleInterop --strict server/index.ts` | **FAIL** (`exit 2`) | Express 5 `req.params` (`string \| string[]`) & `node:sqlite` strict cast errors |
| **Backend Health Smoke** | `npx tsx -e "process.env.BRIEFREADY_DB_PATH=':memory:'; ... /api/health"` | **PASS** (`200`) | `{ ok: true, service: 'briefready-api' }` |
| **Python Worker Deps** | `python -c "import fitz, docx, chardet, PIL, chromadb"` & CLI help | **PASS** locally | `fitz` deprecation warning; no `requirements.txt` exists for Render |
| **Offline Unit/Route Suites (6 files)** | `npx tsx --test server/auth-context.test.ts server/auth-ui.test.ts server/cloudSync.test.ts server/frontend-auth-foundation.test.ts server/phase2-routes-and-api.test.ts server/sidebar.test.ts` | **PASS** (`20/20`, `9.62s`) | All 20 offline tests passed |
| **Live Supabase/AI Test Suites (16 files)** | `acceptance`, `ai-routing`, `auth-phase1`, `clarifications`, `client-workspace`, `marketplace`, `multisource`, `phase2`–`6`, `post-merge-audit`, `supabase`, `sweet-crumbs`, `team-collaboration` | **NOT RUN** | Intentionally skipped to avoid creating/deleting live Supabase Auth users or hitting external paid/local AI APIs |

---

## 10. Critical Blockers, Warnings & Recommended Resolution Order

### Critical Blockers (Must Fix Before Production Deploy)
1. **Remove Hardcoded Demo Credentials** in `src/pages/auth/AuthPage.tsx:65-66`.
2. **Fix Frontend API Routing for Vercel:** Add `VITE_API_BASE_URL` support in `src/lib/api.ts` (including `/api/invitations/inspect`) and add `vercel.json` SPA fallback rewrite (`/(.*) -> /index.html`).
3. **Add Backend Production Build/Start & Python Runtime Packaging:** Fix `server/` TypeScript errors (or move `tsx` to `dependencies`), add `"start"` & `"engines": { "node": ">=22.5.0" }` to `package.json`, add `server/requirements.txt`, and define Render config (`render.yaml` / `Dockerfile` combining Node `>=22.5` + Python 3.11).
4. **Eliminate Ephemeral Local Disk Dependencies on Render:**
   - Serve brief export downloads via Supabase Storage signed URLs (`BUCKET_GENERATED`) instead of local disk `record.file_path`.
   - Download source files from Supabase Storage (`BUCKET_ORIGINALS`) when missing on local disk during extraction/retries, and clean up temp uploads after processing.
   - Do not disable `cloudSync` when `BRIEFREADY_DB_PATH` is set (or migrate runtime persistence fully to Postgres, including `analysis_jobs` / `processing_jobs`).
   - Require `BRIEFREADY_ENCRYPTION_KEY` (`>= 32` chars) in production so `.master.key` is never written to ephemeral disk.
5. **Decouple Online Mode from Local Ollama/ChromaDB:** Skip or replace local `nomic-embed-text` + local `CHROMA_DIR` indexing in Online Mode (or use cloud embeddings + pgvector in Supabase) and guard/disable localhost Offline Mode in cloud environments.

### Warnings (Should Fix Before / At Launch)
1. Enable `app.set("trust proxy", 1)` in `server/index.ts` for accurate rate-limiting behind Render/Cloudflare.
2. Configure `BRIEFREADY_ALLOWED_ORIGIN`, `VITE_APP_ORIGIN`, `APP_BASE_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and Supabase Auth redirect URLs for the production Vercel domain.
3. Move background source extraction and analysis jobs off in-memory queues (`pipelineQueue`, `activeJobAbortControllers`) onto a durable queue/worker if scaling beyond 1 Render instance or tolerating deploys without job failure.
4. Configure `pg.Pool` TLS verification properly instead of `rejectUnauthorized: false` and remove the hardcoded `ap-northeast-2` pooler host assumption.
5. Optimize cursor PNG sizes (~6.2 MB) and split the `897.86 kB` main JS bundle for faster initial page load.

### Recommended Resolution Order
1. **Security & Frontend Routing:** Remove hardcoded demo credentials in `AuthPage.tsx`; add `VITE_API_BASE_URL` in `src/lib/api.ts` and `vercel.json` SPA rewrite.
2. **Storage & DB Durability:** Fix `briefs` export downloads to use Supabase Storage signed URLs, add Supabase Storage fetch fallback in `pipeline.ts`/source downloads, fix `BRIEFREADY_DB_PATH` vs `cloudSync` interaction, and enforce `BRIEFREADY_ENCRYPTION_KEY`.
3. **AI & RAG Decoupling:** Decouple Online Mode from local Ollama `nomic-embed-text` + ephemeral `CHROMA_DIR`, and explicitly gate Offline Mode (`localhost:11434`) when running in cloud production.
4. **Backend Packaging & Proxy Hardening:** Fix `server/` TypeScript compilation (`tsc`), add `package.json` `start` + `engines.node`, add `requirements.txt` + `Dockerfile`/`render.yaml`, and enable `app.set("trust proxy", 1)`.
5. **Infrastructure & Auth Wiring:** Set all Vercel, Render, Resend, and Supabase Dashboard URL/OAuth/CORS environment variables, verify `supabase/migrations/` are applied, then deploy Render → Vercel → configure Cloudflare & run end-to-end smoke tests (`async: true` analysis + OAuth + export download).
