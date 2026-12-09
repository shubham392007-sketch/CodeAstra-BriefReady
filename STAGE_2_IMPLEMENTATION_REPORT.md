# BriefReady Stage 2 Implementation Report

**Date:** 2026-12-09  
**Branch:** `main` (existing uncommitted work in `server/cloudSync.ts` and `BriefReady_Round2_PDF_Resources/` preserved intact)  
**Baselines:** [PRODUCTION_READINESS_AUDIT.md](file:///e:/Projects/BriefReady/PRODUCTION_READINESS_AUDIT.md), [STAGE_1_IMPLEMENTATION_REPORT.md](file:///e:/Projects/BriefReady/STAGE_1_IMPLEMENTATION_REPORT.md)

---

## 1. Architecture Changes

### 1.1 Production-Safe Persistent Storage & Supabase Storage Fallback
- **Configurable Persistent Disk Layout ([server/db.ts](file:///e:/Projects/BriefReady/server/db.ts), [server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts), [server/briefs/exporter.ts](file:///e:/Projects/BriefReady/server/briefs/exporter.ts)):**
  - `DATA_DIR` and `STORAGE_DIR` now honor `BRIEFREADY_DATA_DIR` (defaulting to `server/data` and `server/storage/sources`).
  - `getEffectiveDbPath()` resolves `BRIEFREADY_DB_PATH` (or `${DATA_DIR}/briefready.db`).
  - `resolveChromaDir()` resolves `BRIEFREADY_CHROMA_DIR`, or `<dirname(BRIEFREADY_DB_PATH)>/chroma` for file-backed SQLite, or `${DATA_DIR}/chroma`.
  - `EXPORTS_ROOT` resolves `${DATA_DIR}/exports` instead of `process.cwd()/server/data/exports`.
- **Supabase Storage Private Bucket Operations & Collaborator Auth ([server/supabase.ts](file:///e:/Projects/BriefReady/server/supabase.ts)):**
  - Added `downloadPrivateStorageObject()` with `assertSafeStoragePath()` and `BUCKET_LIMITS` validation.
  - Added `resolveProjectStorageAuth(projectOwnerId, user)` so project owners use their RLS user JWT while authorized workspace collaborators (already verified via `assertProjectAccess`) and background workers use `useAdmin: true`.
  - Added `setStorageTransportOverrideForTest()` and `setTokenVerifierOverrideForTest()` for deterministic offline testing.
- **Generated Exports ([server/routes/briefs.ts](file:///e:/Projects/BriefReady/server/routes/briefs.ts)):**
  - `POST /api/projects/:id/brief/exports` uploads generated exports to private bucket `briefready-generated`, records `storage_bucket` / `storage_object_path`, and deletes the temporary local export file immediately in `finally`.
  - `GET /api/projects/:id/brief/exports/:exportId/download` and `/signed-url` enforce `assertProjectAccess(..., "read")` and retrieve files from `briefready-generated` even when local disk files have been deleted (falling back to local `file_path` only when Supabase is unconfigured). No public URLs are exposed.
- **Original Sources & Temporary Upload Cleanup ([server/routes/sources.ts](file:///e:/Projects/BriefReady/server/routes/sources.ts), [server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts), [server/routes/marketplace.ts](file:///e:/Projects/BriefReady/server/routes/marketplace.ts), [server/routes/client.ts](file:///e:/Projects/BriefReady/server/routes/client.ts)):**
  - `runSourceIntelligencePipeline` retrieves original documents from `briefready-originals` into `os.tmpdir()` whenever local `storage_path` is absent (e.g., restarts or retries).
  - Temporary upload/materialized files are deleted in `finally` on completion, failure, or cancellation when an authoritative Supabase Storage copy exists—never deleting the Supabase object.
  - Upload error/rollback paths in `sources.ts`, `marketplace.ts`, and `client.ts` clean up local multer temp files, and `marketplace.ts` / `client.ts` remove temp files immediately after persisting attachments to `briefready-originals`.
  - `GET /api/projects/:id/sources/:sourceId/file` retrieves from `briefready-originals` when the local file is absent, and `sanitizeSource.has_file` checks `storage_path || (storage_bucket && storage_object_path)`.

### 1.2 PostgreSQL Synchronization & Non-Cascading Hydration ([server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts))
- Preserved `isCloudSyncEnabled()` fix (`BRIEFREADY_DB_PATH` does not disable Postgres sync; `BRIEFREADY_DISABLE_CLOUD_SYNC === "true"` still opts out).
- **Fixed SQLite Cascade Bug:** Replaced `INSERT OR REPLACE INTO` in `upsertSqliteRows()` with `INSERT INTO ... ON CONFLICT(conflictKey) DO UPDATE SET ...` so hydrating `projects` never triggers `ON DELETE CASCADE` on child tables (`analysis_jobs`, `processing_jobs`, `source_documents`, etc.).
- **Job State Sync:** Added `processing_jobs` and `analysis_jobs` to `TABLE_SPECS` and `ensureCloudSchema()`, and created reviewed Supabase migration [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) (not executed against live production).
- **Postgres TLS Hardening:** Added `buildPgSslConfig()` supporting `SUPABASE_DB_CA_CERT` and `BRIEFREADY_DB_SSL_STRICT=true` while preserving Supabase pooler compatibility when unset.

### 1.3 Restart-Safe Background Job Recovery ([server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts), [server/reasoning/engine.ts](file:///e:/Projects/BriefReady/server/reasoning/engine.ts), [server/index.ts](file:///e:/Projects/BriefReady/server/index.ts))
- Added `recoverInterruptedSourceJobs()` (`pipeline.ts`) and `recoverInterruptedAnalysisJobs()` (`engine.ts`), invoked on startup inside `createApp()`.
- Queued and interrupted in-flight jobs (`Extracting`, `Normalizing`, `Indexing`, `initializing`, `retrieving_evidence`, `analyzing`, `generating_clarifications`, `validating`) are reset to `Queued` / `queued` (never marked successful prematurely) and re-scheduled once per active source/project without duplication (`scheduledSourceJobIds`, `scheduledAnalysisJobIds`, `activeJobAbortControllers`).
- Duplicate active jobs on the same source/project are superseded (`Failed`/`failed`) and cancellation (`cancelAnalysisJob` / `cancelledAnalysisJobIds`) prevents cancelled jobs from being overwritten or recovered.
- All existing REST polling endpoints (`/api/projects/:id/sources`, `/api/projects/:id/analysis/jobs/active`, `/api/projects/:id/analysis/jobs/:jobId`) remain unchanged for the frontend.

### 1.4 Strict Online vs. Offline AI Separation & Cloud Readiness
- **Online Mode Decoupled from Local Ollama ([server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts), [server/intelligence/rag.ts](file:///e:/Projects/BriefReady/server/intelligence/rag.ts), [server/intelligence/sarvamDocAi.ts](file:///e:/Projects/BriefReady/server/intelligence/sarvamDocAi.ts)):**
  - Online Mode uses `SARVAM_API_KEY` (`sarvam-105b` + Sarvam Document AI, respecting `SARVAM_API_BASE_URL`) and no longer calls `intelligence_worker.py index` or `intelligence_worker.py query` against local Ollama/ChromaDB (`embedding_model = 'none'` in `evidence_chunks`).
  - **Cloud Embedding Capability State:** No cloud embedding provider or Sarvam embedding endpoint exists in this repository. Instead of inventing an endpoint or silently claiming vector RAG works, `searchProjectEvidence` (`server/intelligence/rag.ts`) returns explicit capability fields alongside `results`:
    - `semantic_available: false`
    - `retrieval_mode: "keyword_only"`
    - `embedding_provider: null`
    - `capability_status: "cloud_embedding_not_configured"`
    - `capability_detail`: explicit explanation while preserving project-scoped SQLite `evidence_chunks` keyword retrieval and `evidence_ids` citations.
- **Offline Mode & Cloud Unreachability Detection ([server/providers.ts](file:///e:/Projects/BriefReady/server/providers.ts), [server/reasoning/router.ts](file:///e:/Projects/BriefReady/server/reasoning/router.ts), [server/routes/projects.ts](file:///e:/Projects/BriefReady/server/routes/projects.ts), [src/components/app/real/ProjectProviderConfigPanel.tsx](file:///e:/Projects/BriefReady/src/components/app/real/ProjectProviderConfigPanel.tsx), [server/python/intelligence_worker.py](file:///e:/Projects/BriefReady/server/python/intelligence_worker.py)):**
  - Added `isCloudDeployment()` (`RENDER === "true" || BRIEFREADY_CLOUD_DEPLOYMENT === "true"`) and `isLoopbackUrl()`.
  - `testOllamaConnection()` and `PUT /api/projects/:id/config` immediately report `"Unavailable"` when a cloud deployment targets a loopback Ollama URL (or fails to reach Ollama), and `resolveProjectProvider()` refuses Offline execution in cloud deployments without falling back to Sarvam.
  - Local development retains full Offline Mode (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`, ChromaDB hybrid RAG), and `intelligence_worker.py` `http_json()` bypasses `HTTP_PROXY` for loopback Ollama hosts (`127.0.0.1`, `localhost`, `::1`).

---

## 2. Exact Modified and Created Files (Stage 2)

### Modified
- [server/db.ts](file:///e:/Projects/BriefReady/server/db.ts)
- [server/supabase.ts](file:///e:/Projects/BriefReady/server/supabase.ts)
- [server/cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts) *(pre-existing uncommitted error-handler edits preserved)*
- [server/index.ts](file:///e:/Projects/BriefReady/server/index.ts)
- [server/providers.ts](file:///e:/Projects/BriefReady/server/providers.ts)
- [server/briefs/exporter.ts](file:///e:/Projects/BriefReady/server/briefs/exporter.ts)
- [server/intelligence/pipeline.ts](file:///e:/Projects/BriefReady/server/intelligence/pipeline.ts)
- [server/intelligence/rag.ts](file:///e:/Projects/BriefReady/server/intelligence/rag.ts)
- [server/intelligence/sarvamDocAi.ts](file:///e:/Projects/BriefReady/server/intelligence/sarvamDocAi.ts)
- [server/python/intelligence_worker.py](file:///e:/Projects/BriefReady/server/python/intelligence_worker.py)
- [server/reasoning/engine.ts](file:///e:/Projects/BriefReady/server/reasoning/engine.ts)
- [server/reasoning/router.ts](file:///e:/Projects/BriefReady/server/reasoning/router.ts)
- [server/routes/briefs.ts](file:///e:/Projects/BriefReady/server/routes/briefs.ts)
- [server/routes/sources.ts](file:///e:/Projects/BriefReady/server/routes/sources.ts)
- [server/routes/projects.ts](file:///e:/Projects/BriefReady/server/routes/projects.ts)
- [server/routes/marketplace.ts](file:///e:/Projects/BriefReady/server/routes/marketplace.ts)
- [server/routes/client.ts](file:///e:/Projects/BriefReady/server/routes/client.ts)
- [src/lib/api.ts](file:///e:/Projects/BriefReady/src/lib/api.ts)
- [src/components/app/real/ProjectProviderConfigPanel.tsx](file:///e:/Projects/BriefReady/src/components/app/real/ProjectProviderConfigPanel.tsx)

### Created
- [supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql)
- [server/stage2-readiness.test.ts](file:///e:/Projects/BriefReady/server/stage2-readiness.test.ts)
- [STAGE_2_IMPLEMENTATION_REPORT.md](file:///e:/Projects/BriefReady/STAGE_2_IMPLEMENTATION_REPORT.md)

---

## 3. Verification & Test Results (Executed 2026-12-09)

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| **Frontend Typecheck** | `npx tsc --noEmit` | **PASS** (`exit 0`) | Zero TypeScript errors in `src/` |
| **Frontend Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** (`exit 0`, `14.06s`) | Built `dist/` cleanly |
| **Offline, Stage 1 & Stage 2 Suites (8 files)** | `npx tsx --test server/auth-context.test.ts server/auth-ui.test.ts server/cloudSync.test.ts server/frontend-auth-foundation.test.ts server/phase2-routes-and-api.test.ts server/sidebar.test.ts server/stage1-readiness.test.ts server/stage2-readiness.test.ts` | **PASS** (`29/29`, `15.34s`) | Covers Supabase original & export retrieval after local deletion, storage auth/denial, temp cleanup, non-cascading `cloudSync` upsert, interrupted job recovery & duplicate prevention, cancellation, encryption-key enforcement, Online without Ollama, Offline with Ollama, cloud Offline unavailability, missing cloud embedding capability state, and zero fallback |
| **Python Dependencies** | `python -c "import fitz, docx, chardet, PIL, chromadb; print('PYTHON_IMPORTS_OK')"` | **PASS** (`exit 0`) | All worker dependencies import cleanly |
| **Docker Image Build** | `docker build -t briefready-api-stage1-check .` | **PASS** (`exit 0`) | Rebuilt image with Stage 2 `server/` changes |
| **Docker Container `/api/health` Smoke** | `docker run -d --rm -p 14125:4000 -e NODE_ENV=production -e BRIEFREADY_DB_PATH=:memory: -e BRIEFREADY_DISABLE_CLOUD_SYNC=true -e BRIEFREADY_ENCRYPTION_KEY=... briefready-api-stage1-check` -> `GET http://127.0.0.1:14125/api/health` | **PASS** (`200`) | Returned `{"ok":true,"service":"briefready-api"}` |

*(Live production Supabase migrations and live external Supabase/Sarvam network tests were not executed, per audit rules.)*

---

## 4. Remaining Limitations & Blockers

1. **In-Memory Execution Queue Limitation:** While job state is persisted in SQLite/Postgres and interrupted jobs automatically recover to `Queued`/`queued` on startup, execution still runs inside the single Node.js process (`pipelineQueue` / `activeJobAbortControllers`). Render restarts or deploys interrupt in-flight runs and re-queue them from the beginning; horizontal scaling (`>1` instance) is not supported while SQLite + in-process queues are used.
2. **Online Vector RAG Embedding Provider Blocker:** No cloud embedding provider is configured in BriefReady (`SARVAM_API_KEY` covers chat & Document AI only). Online Mode explicitly reports `semantic_available: false` (`capability_status: "cloud_embedding_not_configured"`) and serves keyword/evidence-unit retrieval until a supported cloud embedding provider + pgvector/hosted vector store is integrated.
3. **Offline Mode Cloud Limitation:** Offline Mode (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`) requires a reachable Ollama instance and reports `"Unavailable"` in cloud deployments when configured for loopback `localhost` / `127.0.0.1`.
4. **Pending Supabase Migration:** [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) must be reviewed and applied to the production Supabase database before launch.
5. **Backend Strict `tsc` Errors:** `server/` still runs via `tsx` at runtime (`npm start`); strict `tsc` compilation on `server/index.ts` retains pre-existing Express 5 `req.params` and `node:sqlite` type annotations.

---

## 5. Required Render Persistent Disk Mount Paths

- **Mount Path:** `/var/data` (single Render Web Service instance; Render Persistent Disks do not support multi-instance horizontal scaling)
- **Associated Paths Controlled via Env:**
  - SQLite Database: `/var/data/briefready.db` (`BRIEFREADY_DB_PATH`)
  - ChromaDB Vector Store: `/var/data/chroma` (`BRIEFREADY_CHROMA_DIR`)
  - Transient Staging / Data Root: `/var/data` (`BRIEFREADY_DATA_DIR`)

---

## 6. Production Environment Variables (Names Only — No Secret Values)

### Vercel (Frontend)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Browser-safe Supabase publishable key
- `VITE_APP_ORIGIN` — Canonical Vercel HTTPS origin (e.g. `https://app.briefready.com`)
- `VITE_API_BASE_URL` — Render backend HTTPS origin (e.g. `https://api.briefready.com`)

### Render (Backend Web Service)
- `NODE_ENV=production`
- `PORT` (provided by Render; container exposes `4000`)
- `HOST=0.0.0.0`
- `BRIEFREADY_CLOUD_DEPLOYMENT=true` (Render also sets `RENDER=true`)
- `BRIEFREADY_ENCRYPTION_KEY` *(Secret, mandatory `>= 32` non-placeholder chars)*
- `BRIEFREADY_ALLOWED_ORIGIN` — Comma-separated Vercel frontend origins
- `BRIEFREADY_TRUST_PROXY_HOPS` — `1` for Render direct, `2` if fronted by Cloudflare -> Render
- `BRIEFREADY_DATA_DIR=/var/data`
- `BRIEFREADY_DB_PATH=/var/data/briefready.db`
- `BRIEFREADY_CHROMA_DIR=/var/data/chroma`
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` *(Secret)*
- `DATABASE_URL` *(Secret)*, optional `SUPABASE_DB_POOLER_HOST`, `SUPABASE_DB_POOLER_PORT`, `SUPABASE_DB_CA_CERT`, `BRIEFREADY_DB_SSL_STRICT`
- `SARVAM_API_KEY` *(Secret)*, `SARVAM_API_BASE_URL`, `SARVAM_CHAT_MODEL`
- `RESEND_API_KEY` *(Secret)*, `RESEND_FROM_EMAIL`, `APP_BASE_URL`
- Optional `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `OLLAMA_EMBEDDING_MODEL` (only if connecting to a secured remote Ollama server; localhost unavailable in cloud)
