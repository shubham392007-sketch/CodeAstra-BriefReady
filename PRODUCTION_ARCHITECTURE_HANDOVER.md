# BriefReady Production Architecture & Deployment Handover

## 1. Fixed Production Architecture

- **Frontend:** Vercel (React + Vite SPA, `vercel.json` fallback rewrite). Requests route to the Render backend through `resolveApiUrl` in `src/lib/api.ts` using `VITE_API_BASE_URL`.
- **Backend:** Render Free Web Service running `Dockerfile` (`node dist-server/index.js` + Python 3.11 workers in `/opt/venv`). Stateless container: no Render Persistent Disk is required or assumed.
- **Authoritative Database:** Existing Supabase PostgreSQL (`DATABASE_URL`) via `server/db.ts` (`AppDb` + `withTransaction` using `AsyncLocalStorage` and `pg` connection pooling from `server/pgPool.ts`).
  - In production (`NODE_ENV=production`, `RENDER=true`, or `BRIEFREADY_CLOUD_DEPLOYMENT=true`), startup fails fast if `DATABASE_URL` is missing, if `BRIEFREADY_USE_SQLITE=true` is set, or if `BRIEFREADY_DISABLE_CLOUD_SYNC=true` is set.
  - Legacy SQLite↔PostgreSQL sync/hydration helpers in `server/cloudSync.ts` short-circuit as no-ops when Postgres is authoritative (`isPostgresAuthoritative()`).
  - SQLite (`better-sqlite3`) + ChromaDB are preserved strictly for local development and automated test suites.
- **Authentication:** Existing Supabase Auth (email/password + Google and GitHub OAuth).
- **File Storage:** Existing private Supabase Storage buckets:
  - `briefready-originals` (source documents uploaded via `multer` in `os.tmpdir()` and immediately deleted from local temp disk after bucket upload).
  - `briefready-generated` (exported PDF/Markdown/JSON briefs staged in `os.tmpdir()` and uploaded/signed via Supabase Storage).
- **Vector Retrieval (`pgvector`):** Supabase PostgreSQL `evidence_chunk_embeddings` table (`vector(768)` + HNSW cosine index + project-scoped RLS) via `server/intelligence/embeddings.ts` and `server/intelligence/rag.ts`.
- **AI Providers (Strictly Separated):**
  - **Online Mode:** Central Sarvam AI (`SARVAM_API_KEY`, server-side only). Uses keyword-only PostgreSQL evidence matching (`cloud_embedding_not_configured`); never embeds or silently falls back to Ollama.
  - **Offline Mode:** External authenticated HTTPS Ollama endpoint (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`) configured centrally (`OLLAMA_BASE_URL`, optional `OLLAMA_API_KEY`) or per project (encrypted `ollama_api_key` stored in `project_processing_config`). Never falls back silently to Sarvam.

---

## 2. Database Migrations (Forward-Only, Safe Execution)

Do **not** enable or re-run `supabase/migrations/202612060001_briefready_schema_and_rls.sql.disabled` on the live database unless establishing a brand-new database from scratch. Startup (`initializeDatabase()`) does **not** run DDL auto-migrations against production PostgreSQL.

Before deploying this backend build, apply the additive forward-only migration cleanly against the target Supabase PostgreSQL database:

- Migration file: `supabase/migrations/202612090002_authoritative_pgvector_and_job_leases.sql`
- What it adds:
  1. `CREATE EXTENSION IF NOT EXISTS vector;`
  2. `evidence_chunk_embeddings` table (`embedding vector(768)`), HNSW cosine index (`idx_pg_ev_chunk_emb_cosine`), and project-scoped RLS policies (`evidence_chunk_embeddings_collab_*`).
  3. Lease, heartbeat, attempt-count, and checkpoint columns on `processing_jobs` and `analysis_jobs` (`claim_token`, `claimed_by`, `lease_expires_at`, `last_heartbeat_at`, `attempt_count`, `max_attempts`, `checkpoint_json`) plus partial/lease indexes for recovery queries.
  4. Compatibility columns (`analyses.included_source_ids_json`, `analyses.source_coverage_json`, `marketplace_attachments.storage_bucket`, `marketplace_attachments.storage_object_path`).

Apply using Supabase CLI (`supabase db push`) or the Supabase SQL Editor against staging first, then production. Verify `SELECT COUNT(*) FROM pg_extension WHERE extname = 'vector';` returns `1`.

---

## 3. Environment Variables

### Vercel (Frontend)

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key (never secret key) |
| `VITE_API_BASE_URL` | Render backend origin (e.g. `https://api.briefready.the-sapiens.xyz`) |
| `VITE_APP_ORIGIN` | Frontend canonical origin for OAuth/invite redirects |

### Render Free Web Service (Backend Docker)

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `RENDER` | Yes | Automatically injected (`true`) by Render |
| `DATABASE_URL` | Yes | Supabase PostgreSQL connection URI |
| `SUPABASE_DB_CA_CERT` | Yes | Supabase CA PEM content or file path for strict TLS |
| `SUPABASE_URL` | Yes | Matching Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable/anon key |
| `SUPABASE_SECRET_KEY` | Yes | Backend service role key |
| `BRIEFREADY_ENCRYPTION_KEY` | Yes | Random secret >= 32 chars (never placeholder) |
| `BRIEFREADY_ALLOWED_ORIGIN` | Yes | Comma-separated frontend HTTPS origin(s) |
| `SARVAM_API_KEY` | Yes | Server-side Sarvam API key |
| `RESEND_API_KEY` | Yes | Resend email API key |
| `RESEND_FROM_EMAIL` | Yes | Verified sender identity |
| `APP_BASE_URL` | Yes | Canonical frontend URL |
| `OLLAMA_BASE_URL` | Optional | Leave unset/loopback if Offline Mode is per-project external URL only |
| `OLLAMA_API_KEY` | Optional | Central Bearer token if hosting a shared authenticated Ollama proxy |

Run preflight validation with:

```bash
npm run preflight
```

Note that `BRIEFREADY_DATA_DIR`, `BRIEFREADY_DB_PATH`, and `BRIEFREADY_CHROMA_DIR` are **not required** in Render Free authoritative PostgreSQL mode.

---

## 4. Background Job Recovery & Render Free Sleep Behavior

Render Free containers spin down after ~15 minutes of inactivity and may restart mid-request:

- **Lease Claim & Heartbeat:** `server/intelligence/pipeline.ts` and `server/reasoning/engine.ts` atomically claim queued jobs with a `claim_token`, `claimed_by`, and 90s `lease_expires_at`, renewing every 30s (`last_heartbeat_at`). Duplicate workers cannot claim an already-leased running job.
- **Stage Checkpoints:** `checkpoint_json` records completed extraction/normalization/validation stages so re-queued jobs resume from the last durable checkpoint instead of restarting all LLM work.
- **Stale Lease Recovery:** Both `bootProductionServer()` (at startup) and a 45s background sweep call `recoverInterruptedSourceJobs()` and `recoverInterruptedAnalysisJobs()`. Expired active leases increment `attempt_count` and re-queue until `max_attempts` (`3`), after which the job transitions cleanly to `Failed` with a clear retry message.
- **Health Check:** `GET /api/health` executes `checkDatabaseHealth()` (`SELECT 1`) and returns HTTP `200` with `{ ok: true, service: "briefready-api", database: { ok: true, dialect: "postgres", latencyMs } }` when healthy, or HTTP `503` if PostgreSQL is unreachable.

---

## 5. External Authenticated Ollama Setup (Offline Mode)

1. Expose Ollama (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`) behind an HTTPS reverse proxy (e.g., Caddy, Nginx, or Cloudflare Tunnel) enforcing TLS and a `Bearer <token>` header check.
2. In cloud deployments, `validateOllamaEndpointUrl()` rejects `http://` (non-HTTPS), `localhost`/`127.0.0.1`, RFC1918 private IPs (`10.x`, `172.16-31.x`, `192.168.x`), and cloud metadata IPs (`169.254.169.254`).
3. Configure the HTTPS URL + Bearer API Key in the project's **Processing Mode** panel (`ProjectProviderConfigPanel`) or via `OLLAMA_BASE_URL` + `OLLAMA_API_KEY` on Render, then click **Check Availability**.
4. To populate or refresh `pgvector` embeddings after connecting an external Ollama instance to existing sources, call `POST /api/projects/:id/rag/reindex` (or `POST /api/projects/:id/sources/:sourceId/reindex`).

---

## 6. Verification & Troubleshooting

- **Build & Typecheck:**
  - `npm run typecheck:server`
  - `npm run build:server`
  - `npx tsc --noEmit`
  - `npm run build`
- **Container Check:** `docker build -t briefready-api .`
- **Common Failure Modes:**
  - **503 on `/api/health`:** Verify `DATABASE_URL` and `SUPABASE_DB_CA_CERT` match Supabase TLS settings.
  - **Offline Mode SSRF/URL error:** Ensure external Ollama endpoint uses public `https://` DNS rather than `localhost` or private LAN IPs.
  - **`Online Mode` retrieval notice:** Expected behavior; Online Mode intentionally runs `keyword_only` PostgreSQL retrieval (`cloud_embedding_not_configured`) because Sarvam does not configure embeddings.
  - **Playwright `Executable doesn't exist` / missing Linux libraries:**
    - **Recommended (Docker runtime):** Use `Dockerfile` + `render.yaml` (`runtime: docker`), which runs `npx playwright install --with-deps chromium` inside the container image so both the Chromium binary (`PLAYWRIGHT_BROWSERS_PATH=/opt/render/.cache/ms-playwright`) and OS shared libraries (`libnss3`, `libgbm1`, `libasound2`, etc.) are baked into the runtime image.
    - **Native Node runtime on Render:** `postinstall` (`scripts/prepare-render-playwright.mjs`) installs Chromium using `PLAYWRIGHT_BROWSERS_PATH=0` (`node_modules/playwright-core/.local-browsers`), which carries over into Render's runtime slug, and `server/playwrightEnv.ts` (loaded before Playwright via `server/documents/playwrightBrowser.ts` and `server/index.ts`) resolves `PLAYWRIGHT_BROWSERS_PATH=0` when `/opt/render/.cache/ms-playwright` is absent. If Native Node runtime lacks Linux shared libraries (`error while loading shared libraries: ...`), switch the Render Web Service runtime to **Docker** (`Dockerfile`).
