# BriefReady Stage 3 Production Readiness Report

**Date:** 2026-12-09  
**Branch:** `main` (pre-existing uncommitted work in `server/cloudSync.ts` and `BriefReady_Round2_PDF_Resources/`, plus Stage 1 & Stage 2 edits, preserved intact)  
**Baselines:** [PRODUCTION_READINESS_AUDIT.md](file:///e:/Projects/BriefReady/PRODUCTION_READINESS_AUDIT.md), [STAGE_1_IMPLEMENTATION_REPORT.md](file:///e:/Projects/BriefReady/STAGE_1_IMPLEMENTATION_REPORT.md), [STAGE_2_IMPLEMENTATION_REPORT.md](file:///e:/Projects/BriefReady/STAGE_2_IMPLEMENTATION_REPORT.md)

---

## 1. Executive Summary & Launch Recommendation

### Recommendation: **NO-GO for immediate public launch** (Conditional GO after closing 3 pre-launch blockers)

Stage 1, Stage 2, and Stage 3 architectural remediations are implemented and verified across frontend compilation/build, containerization, persistent disk layout, private Supabase Storage isolation, job recovery, CORS/rate-limiting/proxy-trust enforcement, and Online vs. Offline AI separation. However, **this audit surfaced 3 release blockers** that prevent a green-light launch until resolved:

1. **CRITICAL BLOCKER — Missing `SUPABASE_DB_CA_CERT` for Strict Postgres TLS Verification:**  
   - Direct Postgres host `db.pepwlefcuawgxoxdmlyo.supabase.co` fails DNS resolution (`ENOTFOUND`) on IPv4-only environments, routing traffic through Supabase's session pooler (`aws-1-ap-northeast-2.pooler.supabase.com:5432`).  
   - A live read-only connection test against that pooler with strict TLS (`ssl: { rejectUnauthorized: true }`) failed with **`SELF_SIGNED_CERT_IN_CHAIN`** because Supabase uses its project Database CA certificate, which is absent from Node's default trust store and currently unset in `.env`.  
   - Stage 3 fixed `buildPgSslConfig()` in [server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts) so production runtimes (`NODE_ENV=production` or `RENDER=true`) **always** enforce `rejectUnauthorized: true` and never silently disable TLS verification. **Action required:** Download Supabase's CA certificate (`prod-ca-2021.crt`) from Supabase Dashboard and configure `SUPABASE_DB_CA_CERT` in Render before launch.
2. **BLOCKER — Unapplied Supabase Database Migration (`processing_jobs` & `analysis_jobs`):**  
   - [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) passed schema, RLS, index, and rerun-idempotency review, but has **not** been applied to the production Supabase Postgres database (excluded from auto-execution per audit safety rules).
3. **BLOCKER — Production Origin & Live Runtime Gaps:**  
   - Local `.env` still has `APP_BASE_URL=http://localhost:5173` and omits `BRIEFREADY_ALLOWED_ORIGIN`, `VITE_APP_ORIGIN`, and `VITE_API_BASE_URL` (must be populated with the real Render/Vercel HTTPS domains before deploy).  
   - **Live Local Ollama Unverified on Host:** `ollama` v`0.40.21` failed to initialize on the audit host (`Unable to init instance: Unspecified error`; port `11434` unreachable). Mock-backed Offline tests passed, while live local Ollama (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`) remains unverified on this host.
   - **Staging Post-Deploy Smoke Checks Still Required:** Live Resend inbox delivery, live Google/GitHub OAuth browser consent flow, and live Vercel↔Render cross-origin API traffic must be smoke-tested after deploying to Render + Vercel.

---

## 2. Stage 3 Integration Fixes Implemented

Stage 3 fixed the genuine production-integration defects discovered during auditing without redesigning the architecture:

1. **Enforced Strict Postgres TLS in Production ([server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts)):**
   - Exported `buildPgSslConfig()` and updated it so `NODE_ENV=production` or `RENDER=true` always sets `rejectUnauthorized: true` (even if `BRIEFREADY_DB_SSL_STRICT` is unset or `"false"`), normalizing `SUPABASE_DB_CA_CERT` escaped newlines (`\\n` → `\n`) when provided.
2. **Backend Provider & RAG Capability Endpoint ([server/routes/projects.ts](file:///e:/Projects/BriefReady/server/routes/projects.ts)):**
   - Added `GET /api/projects/capabilities` (registered before `/:id`) returning `cloud_deployment`, `online` availability plus explicit `rag_status: "cloud_embedding_not_configured"` and `retrieval_mode: "keyword_only"`, and `offline` availability / `"Unavailable"` detail / `base_url_loopback`.
3. **Frontend Capability & RAG Visibility ([src/data/appTypes.ts](file:///e:/Projects/BriefReady/src/data/appTypes.ts), [src/lib/api.ts](file:///e:/Projects/BriefReady/src/lib/api.ts), [src/components/app/real/CreateProjectModal.tsx](file:///e:/Projects/BriefReady/src/components/app/real/CreateProjectModal.tsx), [src/components/app/real/ProjectProviderConfigPanel.tsx](file:///e:/Projects/BriefReady/src/components/app/real/ProjectProviderConfigPanel.tsx), [src/pages/app/WorkspacePage.tsx](file:///e:/Projects/BriefReady/src/pages/app/WorkspacePage.tsx)):**
   - Added `ProcessingCapabilities` and `getProcessingCapabilitiesApi()`.
   - Disabled selecting/switching to Offline Mode in `CreateProjectModal` and `ProjectProviderConfigPanel` when `cloud_deployment === true && !offline.available`, displaying `"Unavailable in Cloud"` and server diagnostics.
   - Surfaced Online Mode's keyword-only SQLite evidence matching (`cloud_embedding_not_configured`) in `CreateProjectModal`, `ProjectProviderConfigPanel`, and the `WorkspacePage` Sources panel.
4. **Stage 3 Integration Test Suite ([server/stage3-integration.test.ts](file:///e:/Projects/BriefReady/server/stage3-integration.test.ts)):**
   - Added 5 targeted integration/regression tests covering strict production TLS enforcement, `/api/projects/capabilities`, CORS/security headers, signed URL TTL bounds + missing storage object HTTP `503` + unauthorized user denial, and migration `202612090001` policy/RLS completeness.

---

## 3. Audit Findings by Area

### 3.1 Render Persistent Disk & Storage Paths
Verified directly against [server/db.ts](file:///e:/Projects/BriefReady/server/db.ts), [server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts), [server/briefs/exporter.ts](file:///e:/Projects/BriefReady/server/briefs/exporter.ts), and Docker runtime inspection of `/var/data`:
- **Required Render Persistent Disk Mount Path:** `/var/data` (**single Web Service instance only**; Render persistent disks do not support horizontal multi-instance scaling).
- **Configured Persistent Paths:**
  - `BRIEFREADY_DATA_DIR=/var/data` → `DATA_DIR=/var/data`, `STORAGE_DIR=/var/data/storage/sources`, `EXPORTS_ROOT=/var/data/exports`
  - `BRIEFREADY_DB_PATH=/var/data/briefready.db` → SQLite WAL database (`briefready.db`, `-shm`, `-wal` observed created cleanly inside container `/var/data`)
  - `BRIEFREADY_CHROMA_DIR=/var/data/chroma` → ChromaDB local persistence directory
- **Ephemeral vs. Persistent Behavior:** Uploads are temporarily materialized in multer staging / `os.tmpdir()`, uploaded to private Supabase Storage, and unlinked in `finally` when the Supabase object exists. Generated exports follow the same pattern (`briefready-generated` + temp unlink). ChromaDB remains disk-local initially (for Offline Mode / local dev); migrating Online vector RAG to pgvector or managed vector DB is cleanly decoupled behind `searchProjectEvidence()` ([server/intelligence/rag.ts](file:///e:/Projects/BriefReady/server/intelligence/rag.ts)).

### 3.2 Supabase Storage Private Buckets
Live read-only check via `getSupabaseAdminClient().storage.listBuckets()` and `validateSupabaseEnv()` ([server/supabase.ts](file:///e:/Projects/BriefReady/server/supabase.ts)):
- **Bucket Verification:** Both required buckets exist and are **private**:
  - `briefready-originals` (`public: false`, `file_size_limit: 26214400` / 25 MiB)
  - `briefready-generated` (`public: false`, `file_size_limit: 52428800` / 50 MiB)
- **Behavioral Verification (`stage2-readiness.test.ts` + `stage3-integration.test.ts` + `supabase.test.ts`):**
  - Signed URLs clamp TTL cleanly to `[30s, 900s]` (default `120s`).
  - Missing local file + missing storage object returns clean HTTP `503` (upstream retrieval failure), absent storage metadata returns `404`, unauthorized users receive `403`/`404`.
  - Temporary files are cleaned up on success, failure, and cancellation without removing authoritative Supabase copies.

### 3.3 PostgreSQL Synchronization & Migration Review
- **Cloud Sync Isolation Fix Verified:** Setting `BRIEFREADY_DB_PATH` no longer disables Postgres synchronization; only `BRIEFREADY_DISABLE_CLOUD_SYNC="true"` disables sync (note: local offline test runs against dev machines with `.env` `DATABASE_URL` populated must pass `BRIEFREADY_DISABLE_CLOUD_SYNC=true` to avoid touching remote Postgres).
- **Non-Cascading Hydration Verified:** `upsertSqliteRows()` uses `ON CONFLICT(...) DO UPDATE SET ...`, preventing child `analysis_jobs` / `processing_jobs` cascade wipes during project hydration.
- **Migration Review ([202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql)):**
  - Uses `TEXT` IDs matching [202612070007_team_collaboration_schema_and_rls.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612070007_team_collaboration_schema_and_rls.sql) and `can_read_project(project_id)` / `can_edit_project(project_id)` RLS functions.
  - Idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP POLICY IF EXISTS`), revokes `PUBLIC`/`anon`, and grants `authenticated` + `service_role`.
  - Column definitions match `TABLE_SPECS` and `ensureCloudSchema()` in [server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts). Not applied to live Supabase yet.

### 3.4 Interrupted Job Recovery
Verified in [server/stage2-readiness.test.ts](file:///e:/Projects/BriefReady/server/stage2-readiness.test.ts):
- On startup inside `createApp()`, `recoverInterruptedSourceJobs()` and `recoverInterruptedAnalysisJobs()` reset non-terminal in-flight rows (`Extracting`, `Normalizing`, `Indexing`, `analyzing`, etc.) back to `Queued`/`queued`, supersede duplicates, honor cancellations (`cancelledAnalysisJobIds`), and avoid duplicate scheduling (`scheduledSourceJobIds`, `scheduledAnalysisJobIds`).

### 3.5 Security Hardening (Keys, TLS, Proxy Trust, CORS, Rate Limiting)
- **Encryption Master Key:** `validateEncryptionKeyConfig()` enforces `BRIEFREADY_ENCRYPTION_KEY` ≥ 32 non-placeholder characters whenever `NODE_ENV=production` or `RENDER=true`.
- **Database TLS:** Enforced `rejectUnauthorized: true` in production ([server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts)); requires `SUPABASE_DB_CA_CERT` against Supabase pooler.
- **Reverse Proxy & Rate Limiting ([server/index.ts](file:///e:/Projects/BriefReady/server/index.ts)):** `trust proxy` defaults to `1` hop (capped at `3`), preventing arbitrary left-most `X-Forwarded-For` spoofing. Rate limits enforce `40/min` on `/api/auth/*` and `600/min` on `/api/*`.
- **CORS & Headers:** Allows configured `BRIEFREADY_ALLOWED_ORIGIN` entries and localhost/LAN dev origins; blocks disallowed mutating origins with `403`. Sets `nosniff`, `DENY`, `strict-origin-when-cross-origin`, and `same-origin` headers.
- **Frontend Secret Scan:** Scanning built `dist/` found zero backend keys, zero hardcoded demo credentials (`AuthPage.tsx` clean), and no privileged secrets (`sb_secret_` appears solely as a validation prefix check in `supabaseClient.ts`).

### 3.6 AI Processing Architecture & RAG
- **Online Mode (Sarvam AI):** Live `testSarvamConnection` against `https://api.sarvam.ai/v2/models` returned **`Connected`**. During [server/ai-routing.test.ts](file:///e:/Projects/BriefReady/server/ai-routing.test.ts), live `sarvam-105b` JSON analysis executed end-to-end (`14,205 ms`, `json_parse_ok: true`, `final_status: "completed"`), though one existing test assertion on line 170 (`clarifications.length >= 1`) failed because Sarvam produced `0` clarifications on that stochastic prompt. Online Mode uses SQLite keyword-only retrieval (`cloud_embedding_not_configured`) with zero dependency on local Ollama and is now clearly disclosed in UI and `/api/projects/capabilities`.
- **Offline Mode (Local Ollama):** Decoupled from Online Mode; refuses execution in cloud deployments with loopback URLs and displays `"Unavailable in Cloud"` in both `CreateProjectModal` and `ProjectProviderConfigPanel`. Local live Ollama daemon could not start on this host (`ollama` `0.40.21` init error).

### 3.7 Auth, OAuth, Invitations, Resend Email & Vercel Build
- **OAuth / SPA Fallback:** [vercel.json](file:///e:/Projects/BriefReady/vercel.json) routes `/auth/callback`, `/invite/:token`, `/reset-password`, `/verify-email`, and app routes to `/index.html` while excluding `/api/*`, `/assets/*`, and file extensions. [src/lib/authRedirect.ts](file:///e:/Projects/BriefReady/src/lib/authRedirect.ts) prioritizes `VITE_APP_ORIGIN` (no hardcoded production localhost).
- **Email Service ([server/services/emailService.ts](file:///e:/Projects/BriefReady/server/services/emailService.ts)):** Local `.env` passes `validateEmailServiceConfig()`, but `APP_BASE_URL` is currently `http://localhost:5173` (must be switched to production Vercel URL on Render).
- **Vite Production Build:** Built `dist/` cleanly (`12.55s`), `dist/index.html` `1.24 kB`; route chunks split properly; main entry chunk `dist/assets/index-zfU7-Zh4.js` is `897.86 kB` (`256.04 kB` gzip) triggering Vite's >500 kB advisory warning (non-blocking optimization item).

---

## 4. Verification & Test Matrix

| Check | Command | Outcome | Notes / Scope |
| :--- | :--- | :--- | :--- |
| **Frontend Typecheck** | `npx tsc --noEmit` | **PASS** (`exit 0`) | Covers `src/` (`tsconfig.json` `include: ["src"]`) |
| **Backend Strict `tsc`** | `npx tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --skipLibCheck server/index.ts ...` | **FAIL** (`exit 2`, pre-existing) | Pre-existing Express 5 `req.params` (`string \| string[]`) & Node 26 `node:sqlite` (`Record<string, SQLOutputValue>`) errors; runtime uses `tsx` cleanly; zero errors in Stage 3 edits |
| **Frontend Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** (`exit 0`, `12.55s`) | Non-blocking Vite >500 kB chunk warning (`index-*.js` 897.86 kB); zero secret values in `dist/` |
| **Core + Stage 1–3 Test Suite (10 files)** | `$env:BRIEFREADY_DISABLE_CLOUD_SYNC="true"; npx tsx --test server/stage1-readiness.test.ts server/stage2-readiness.test.ts server/stage3-integration.test.ts server/supabase.test.ts server/cloudSync.test.ts server/frontend-auth-foundation.test.ts server/auth-phase1.test.ts server/team-collaboration.test.ts server/marketplace.test.ts server/client-workspace.test.ts` | **PASS** (**31/31**, `34.23s`) | Covers Stage 1–3 regressions, live Supabase Auth/RLS/Storage isolation (`supabase.test.ts`, `team-collaboration.test.ts`), non-cascading `cloudSync`, job recovery, encryption, CORS, signed URLs, and mock-backed AI/email checks |
| **AI Routing Integration Test** | `$env:BRIEFREADY_DISABLE_CLOUD_SYNC="true"; npx tsx --test server/ai-routing.test.ts` | **FAIL** (stochastic assertion, `16.82s`) | Live Sarvam `sarvam-105b` JSON call succeeded (`14.2s`, `json_parse_ok: true`); failed line 170 `clarifications.length >= 1` because live model returned 0 clarifications |
| **Postgres Pooler Strict TLS Check** | Read-only scratch script `rejectUnauthorized: true` against `aws-1-ap-northeast-2.pooler.supabase.com:5432` | **FAIL** (`SELF_SIGNED_CERT_IN_CHAIN`) | Confirms `SUPABASE_DB_CA_CERT` must be configured on Render (`db.<ref>.supabase.co` also `ENOTFOUND` on IPv4) |
| **Supabase Env & Buckets Check** | Read-only `validateSupabaseEnv()` & `storage.listBuckets()` | **PASS** | `briefready-originals` (private, 25 MiB) & `briefready-generated` (private, 50 MiB) verified |
| **Sarvam Live Connectivity** | `testSarvamConnection(getCentralSarvamApiKey())` | **PASS** | Returned `Connected` via `/v2/models` |
| **Local Ollama Live Daemon** | `ollama list` & `http://127.0.0.1:11434/api/tags` | **BLOCKED** | Host `ollama` `0.40.21` failed to initialize (`Unable to init instance: Unspecified error`) |
| **Python 3.11 Dependencies (Host & Container)** | `python -c "import fitz, docx, chardet, PIL, chromadb; ..."` | **PASS** | Host & `/opt/venv` inside Docker container (`Python 3.11.2`, `Node v22.23.5`) |
| **Docker Build & Health Smoke** | `docker build -t briefready-api-stage1-check .` + `docker run ...` → `GET /api/health` | **PASS** (`HTTP 200`, `exit 0`) | Returned `{"ok":true,"service":"briefready-api"}` with `NODE_ENV=production`, `RENDER=true`, and `/var/data` SQLite WAL initialized |

---

## 5. Production Environment Matrix (Names Only — No Secret Values)

### 5.1 Vercel (Frontend Static SPA)
| Variable | Secret? | Required Value / Purpose |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | No (Public) | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | No (Public) | Supabase browser-safe publishable/anon key (never secret key) |
| `VITE_APP_ORIGIN` | No (Public) | Canonical HTTPS frontend origin (e.g. `https://app.briefready.com`) |
| `VITE_API_BASE_URL` | No (Public) | Canonical HTTPS Render backend origin (e.g. `https://api.briefready.com`) |

### 5.2 Render (Single Docker Web Service + Persistent Disk `/var/data`)
| Variable | Secret? | Required Value / Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | No | `production` |
| `HOST` | No | `0.0.0.0` |
| `PORT` | No | Render-injected port (Dockerfile default `4000`) |
| `BRIEFREADY_CLOUD_DEPLOYMENT` | No | `true` (Render also sets `RENDER=true`) |
| `BRIEFREADY_ENCRYPTION_KEY` | **Yes (Mandatory)** | High-entropy key ≥ 32 chars (must NOT contain placeholder strings) |
| `BRIEFREADY_ALLOWED_ORIGIN` | No | Comma-separated Vercel origins (e.g. `https://app.briefready.com`) |
| `BRIEFREADY_TRUST_PROXY_HOPS` | No | `1` for direct Render proxy (`2` behind CDN/Cloudflare) |
| `BRIEFREADY_DATA_DIR` | No | `/var/data` |
| `BRIEFREADY_DB_PATH` | No | `/var/data/briefready.db` |
| `BRIEFREADY_CHROMA_DIR` | No | `/var/data/chroma` |
| `SUPABASE_URL` | No | `https://<project-ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | No | Supabase publishable/anon key |
| `SUPABASE_SECRET_KEY` | **Yes** | Supabase service-role/secret key (`SUPABASE_SERVICE_ROLE_KEY` fallback supported) |
| `DATABASE_URL` | **Yes** | Supabase Postgres connection URI |
| `SUPABASE_DB_CA_CERT` | **Yes (Required for Strict TLS)** | PEM contents of Supabase Database CA cert (`prod-ca-2021.crt`) |
| `SUPABASE_DB_POOLER_HOST` | No (Optional) | Pooler host override (default `aws-1-ap-northeast-2.pooler.supabase.com`) |
| `SUPABASE_DB_POOLER_PORT` | No (Optional) | `5432` (session mode) |
| `BRIEFREADY_DB_SSL_STRICT` | No | `true` (enforced automatically in production) |
| `SARVAM_API_KEY` | **Yes** | Sarvam AI subscription key |
| `SARVAM_API_BASE_URL` | No | `https://api.sarvam.ai` |
| `SARVAM_CHAT_MODEL` | No | `sarvam-105b` |
| `RESEND_API_KEY` | **Yes** | Resend API key |
| `RESEND_FROM_EMAIL` | No | Verified sender identity (`BriefReady <noreply@verified-domain>`) |
| `APP_BASE_URL` | No | Canonical Vercel frontend HTTPS URL (`https://app.briefready.com`) |
| `OLLAMA_BASE_URL` | No (Optional) | Unset or remote HTTPS Ollama only if ever hosted remotely; loopback disabled in cloud |

---

## 6. Manual Supabase & Deployment Pre-Flight Checklist (Required Before Launch)

1. **Apply Migration in Supabase Postgres:** Review and apply [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) via Supabase CLI or SQL Editor and confirm `processing_jobs` and `analysis_jobs` RLS policies are active.
2. **Download Supabase Database CA Certificate:** In Supabase Dashboard → *Project Settings* → *Database* → *SSL Configuration*, download the CA cert and set its contents in Render `SUPABASE_DB_CA_CERT`.
3. **Configure Supabase Auth URLs & OAuth Callbacks:** In Supabase Dashboard → *Authentication* → *URL Configuration*:
   - **Site URL:** `https://<vercel-domain>`
   - **Redirect URLs:** `https://<vercel-domain>/auth/callback`, `https://<vercel-domain>/login`, `https://<vercel-domain>/reset-password`, `https://<vercel-domain>/verify-email`, `https://<vercel-domain>/app/dashboard`
   - Ensure Google & GitHub OAuth provider callback URLs point to `https://<project-ref>.supabase.co/auth/v1/callback`.
4. **Verify Private Storage Bucket Policies:** Confirm `briefready-originals` and `briefready-generated` remain **private** and enforce existing workspace collaborator RLS/storage policies.
5. **Provision Render Single-Instance Web Service + Disk:** Attach Persistent Disk at `/var/data` on a single instance (`min=1, max=1`), configure Docker runtime (`Dockerfile`), and set `/api/health` as healthcheck path.
6. **Post-Deploy Live Smoke Verification:** Verify `/api/health` (`200`), Vercel SPA routes (`/auth/callback`, `/invite/:token`, `/reset-password`), real Google/GitHub OAuth login, Resend invitation email delivery to a real inbox, Online source upload + `sarvam-105b` analysis + brief export download, and UI disabled state on Offline Mode in cloud.
