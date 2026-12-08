# BriefReady Stage 5 Staging Deployment Checklist & Playbook

**Date:** 2026-12-09  
**Branch:** `main` (pre-existing uncommitted work in [cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts), Stage 1–4 edits, and `BriefReady_Round2_PDF_Resources/` preserved intact)  
**Baseline:** [STAGE_4_RELEASE_CANDIDATE_REPORT.md](file:///e:/Projects/BriefReady/STAGE_4_RELEASE_CANDIDATE_REPORT.md)

---

## 1. Deployment Readiness & Architecture Summary

- **Frontend (Vercel):** React 19 / Vite 6 SPA (`npm run build` -> `dist/`). [vercel.json](file:///e:/Projects/BriefReady/vercel.json) rewrites all client routes (`/auth/callback`, `/invite/:token`, `/invitations/accept`, `/reset-password`, `/verify-email`, `/app/*`, `/client/*`) to `/index.html` while excluding `/api/*`, `/assets/*`, and static file extensions (`.js`, `.css`, `.png`, `.pdf`, etc.). [apiClientCore.ts](file:///e:/Projects/BriefReady/src/lib/apiClientCore.ts) routes every API call through `resolveApiUrl()`, targeting `VITE_API_BASE_URL` cleanly in production without depending on the Vite dev proxy.
- **Backend (Render Docker Web Service):** Multi-stage [Dockerfile](file:///e:/Projects/BriefReady/Dockerfile) compiles TypeScript (`npm run build:server` -> `dist-server/index.js`), installs only production Node packages + Python 3.11 runtime (`/opt/venv`) with `pymupdf`, `python-docx`, `chardet`, `pillow`, and `chromadb`, runs `node dist-server/index.js` directly as **PID 1**, mounts a single-instance Render Persistent Disk at `/var/data`, exposes `GET /api/health` (`HTTP 200`), and handles `SIGTERM`/`SIGINT` cleanly (SQLite WAL `PRAGMA wal_checkpoint(TRUNCATE)` + DB/PG pool close).
- **Supabase & Resend:** Private storage buckets (`briefready-originals`, `briefready-generated`), project-scoped RLS, PKCE Auth + auto session refresh (`SUPABASE_AUTH_OPTIONS`), and Resend invitation links (`APP_BASE_URL/invite/:token`).
- **Launch Gate:** Codebase & container are **READY for staging deploy**. Live launch remains blocked until manual provider setup, `SUPABASE_DB_CA_CERT` configuration, migration `202612090001` execution, and post-deploy smoke tests below pass.

---

## 2. Exact Staging Deployment Sequence

Execute strictly in this order so DNS, CORS, OAuth redirects, TLS, and schema exist before live traffic hits the app:

1. **Supabase Backup & Migration:** Back up production/staging Supabase database and run [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) (Section 5 checklist). Download Supabase's Database CA certificate (`prod-ca-2021.crt`).
2. **Resend Domain Verification:** Confirm sender domain in `RESEND_FROM_EMAIL` has verified SPF/DKIM records in Resend Dashboard.
3. **Render Docker Web Service:** Create a single-instance Docker Web Service (`min=1, max=1`), attach Persistent Disk mounted at `/var/data`, configure Health Check Path `/api/health`, set all Render env variables (Section 3.1) including `SUPABASE_DB_CA_CERT`, and deploy. Confirm `/api/health` returns `200` (`{"ok":true,"service":"briefready-api"}`).
4. **Vercel Frontend SPA:** Connect repo (`framework: vite`, `buildCommand: npm run build`, `outputDirectory: dist`), set all Vercel public env variables (Section 3.2) pointing `VITE_API_BASE_URL` to the Render HTTPS URL, and deploy.
5. **Cross-Origin & Auth Alignment:** Update `VITE_APP_ORIGIN` (Vercel), `BRIEFREADY_ALLOWED_ORIGIN` + `APP_BASE_URL` (Render), and Supabase Auth Site URL + Redirect URLs (Section 6) with the final Vercel HTTPS domain. Run `npm run preflight` against exported staging env values (`"ok": true`, `0` errors).
6. **Staging Smoke Execution:** Complete all 15 checks in Section 8.

---

## 3. Exact Environment Variable Checklists (No Secret Values)

### 3.1 Render (Docker Web Service)
| Variable | Classification | Required Value / Format | Verification Status |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Non-secret | `production` | Set in `Dockerfile` |
| `HOST` | Non-secret | `0.0.0.0` | Set in `Dockerfile` |
| `PORT` | Non-secret | Render-injected (`4000` default in container) | Bound via `process.env.PORT \|\| 4000` |
| `RENDER` | Non-secret | `true` (auto-injected by Render) | Also supports `BRIEFREADY_CLOUD_DEPLOYMENT=true` |
| `BRIEFREADY_CLOUD_DEPLOYMENT` | Non-secret | `true` | Marks Offline loopback URLs `Unavailable` |
| `BRIEFREADY_DATA_DIR` | Non-secret | `/var/data` | Matches Render disk mount |
| `BRIEFREADY_DB_PATH` | Non-secret | `/var/data/briefready.db` | SQLite WAL verified on `/var/data` |
| `BRIEFREADY_CHROMA_DIR` | Non-secret | `/var/data/chroma` | Persistent local disk path |
| `BRIEFREADY_ENCRYPTION_KEY` | **Secret** | Random string ≥ 32 chars (no placeholder words) | Enforced fail-fast at startup |
| `BRIEFREADY_ALLOWED_ORIGIN` | Non-secret | Exact Vercel HTTPS origin (`https://<app>.vercel.app`), comma-separated if multiple | Enforced on mutating CORS requests |
| `BRIEFREADY_TRUST_PROXY_HOPS` | Non-secret | `1` (direct Render proxy) or `2` (behind Cloudflare/CDN) | Bounds IP rate-limiting safely |
| `SUPABASE_URL` | Non-secret | `https://<project-ref>.supabase.co` | Must match `VITE_SUPABASE_URL` |
| `SUPABASE_PUBLISHABLE_KEY` | Non-secret | Supabase publishable/anon key | Read-only checked in `validateSupabaseEnv` |
| `SUPABASE_SECRET_KEY` | **Secret** | Supabase service-role/secret key (`SUPABASE_SERVICE_ROLE_KEY` fallback) | Never exposed to Vercel |
| `DATABASE_URL` | **Secret** | `postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres` (or pooler URI) | Direct hostname falls back to pooler if `ENOTFOUND` |
| `SUPABASE_DB_CA_CERT` | **Secret / CA** | Inline PEM (`-----BEGIN CERTIFICATE-----...`) or Render Secret File path (`/etc/secrets/prod-ca-2021.crt`) | **Required:** strict TLS fails without it (`SELF_SIGNED_CERT_IN_CHAIN`) |
| `SUPABASE_DB_POOLER_HOST` | Non-secret (Opt) | Default `aws-1-ap-northeast-2.pooler.supabase.com` | Set only if project pooler region differs |
| `SUPABASE_DB_POOLER_PORT` | Non-secret (Opt) | `5432` | Session mode port |
| `SARVAM_API_KEY` | **Secret** | Sarvam AI subscription key | Required for Online Mode |
| `SARVAM_API_BASE_URL` | Non-secret | `https://api.sarvam.ai` | HTTPS endpoint |
| `SARVAM_CHAT_MODEL` | Non-secret | `sarvam-105b` | Default Online chat model |
| `RESEND_API_KEY` | **Secret** | Resend API key (`re_...`) | Required for team invitations |
| `RESEND_FROM_EMAIL` | Non-secret | Verified sender identity (`BriefReady <noreply@verified-domain>`) | Domain must be verified in Resend |
| `APP_BASE_URL` | Non-secret | `https://<app>.vercel.app` (HTTPS Vercel frontend origin) | Used by `buildInvitationAcceptUrl()` (`/invite/<token>`) |
| `OLLAMA_BASE_URL` | Non-secret | **Leave unset in Render** | Cloud Offline Mode must remain `Unavailable` |

### 3.2 Vercel (Frontend Static Build — Zero Secrets Permitted)
| Variable | Classification | Required Value / Format | Rule |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Public | `https://<backend>.onrender.com` | Never localhost or trailing slash |
| `VITE_SUPABASE_URL` | Public | `https://<project-ref>.supabase.co` | Must match backend `SUPABASE_URL` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase browser publishable/anon key | **NEVER** place `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `SARVAM_API_KEY`, `RESEND_API_KEY`, or `BRIEFREADY_ENCRYPTION_KEY` in Vercel |
| `VITE_APP_ORIGIN` | Public | `https://<app>.vercel.app` | Must use `https://` for OAuth/email redirects |

---

## 4. Strict Postgres TLS & `SUPABASE_DB_CA_CERT` Verification

- [cloudSync.ts](file:///e:/Projects/BriefReady/server/cloudSync.ts) (`buildPgSslConfig` & `resolveSupabaseCaCert`) enforces `rejectUnauthorized: true` unconditionally whenever `NODE_ENV=production` or `RENDER=true`.
- Setting an invalid file path, unreadable directory, or malformed PEM in `SUPABASE_DB_CA_CERT` throws immediately at connect time rather than falling back to `rejectUnauthorized: false`.
- **Action Required Before Booting Render Cloud Sync:** Download Supabase's Database CA certificate (`prod-ca-2021.crt`) from Supabase Dashboard → *Project Settings* → *Database* → *SSL Configuration* and mount it as a Render Secret File (e.g. `SUPABASE_DB_CA_CERT=/etc/secrets/prod-ca-2021.crt`) or paste the single-line escaped PEM value. Do not embed certificates in git.

---

## 5. Pending Migration Execution Checklist (`202612090001`)

Review file: [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql)

1. **Target Project Verification:** Confirm target Supabase project ref (`pepwlefcuawgxoxdmlyo` in local `SUPABASE_URL` / `DATABASE_URL`) matches intended staging/production environment before opening SQL Editor or running CLI.
2. **Existing Migration History Check:**
   - Run `SELECT version, applied_at FROM supabase_migrations.schema_migrations ORDER BY version;`
   - Expect forward migrations `202612070001` through `202612070008` applied (`202612060001` intentionally superseded by `MIN_FORWARD_VERSION` in [apply-supabase-migrations.ts](file:///e:/Projects/BriefReady/server/scripts/apply-supabase-migrations.ts)), and `public.projects.id` typed as `TEXT` alongside functions `public.can_read_project(TEXT)` and `public.can_edit_project(TEXT)`.
3. **Backup First:** Take a manual Supabase backup / PITR checkpoint before running DDL.
4. **Execute Migration:** Run [202612090001_sync_processing_and_analysis_jobs.sql](file:///e:/Projects/BriefReady/supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql) inside Supabase SQL Editor (safe and idempotent even if `ensureCloudSchema()` previously created the tables).
5. **Post-Execution Verification Queries:**
   ```sql
   SELECT tablename, rowsecurity
   FROM pg_tables
   WHERE schemaname = 'public' AND tablename IN ('processing_jobs', 'analysis_jobs');

   SELECT tablename, policyname, cmd, roles
   FROM pg_policies
   WHERE schemaname = 'public' AND tablename IN ('processing_jobs', 'analysis_jobs')
   ORDER BY tablename, policyname;

   SELECT table_name, grantee, privilege_type
   FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name IN ('processing_jobs', 'analysis_jobs');
   ```
   Confirm `rowsecurity = true`, 4 policies per table, zero `anon`/`PUBLIC` privileges, and `authenticated` + `service_role` grants. Record version `202612090001` in `supabase_migrations.schema_migrations` if applied manually via SQL Editor.
6. **Rollback Considerations:**
   - Before live traffic creates job rows in Postgres, rollback is clean via `DROP POLICY IF EXISTS ...` and `DROP TABLE IF EXISTS public.analysis_jobs, public.processing_jobs CASCADE;` (existing projects/sources/analyses/briefs remain untouched because references point only outward to `projects(id)` and `source_documents(id)`). After live traffic begins, prefer forward-fix SQL migrations over dropping tables.

---

## 6. Manual Supabase Auth, Storage & Resend Settings

- **Supabase Dashboard → Authentication → URL Configuration:**
  - **Site URL:** `https://<vercel-domain>`
  - **Redirect URLs:**
    - `https://<vercel-domain>/auth/callback`
    - `https://<vercel-domain>/login`
    - `https://<vercel-domain>/reset-password`
    - `https://<vercel-domain>/verify-email`
    - `https://<vercel-domain>/app/dashboard`
  - *(Note: Invitation accept links use `APP_BASE_URL/invite/<token>` and resolve via `vercel.json` SPA rewrite directly to `AcceptInvitationPage`, which inspects the token via `VITE_API_BASE_URL` and routes unauthenticated users to `/login?next=/invite/<token>`.)*
- **Supabase Dashboard → Authentication → Providers (Google & GitHub):**
  - Authorized Callback URI in Google Cloud Console & GitHub OAuth App: `https://<project-ref>.supabase.co/auth/v1/callback`
- **Supabase Storage Buckets:** Confirm `briefready-originals` (`25 MiB` max) and `briefready-generated` (`50 MiB` max) remain **private** (`public = false`).
- **Session Refresh:** Verified in [supabaseClient.ts](file:///e:/Projects/BriefReady/src/lib/supabaseClient.ts) (`flowType: "pkce"`, `persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true`) and [apiClientCore.ts](file:///e:/Projects/BriefReady/src/lib/apiClientCore.ts) (401 single refresh retry).
- **Resend Sender Verification:** Verify sending domain DNS records for `RESEND_FROM_EMAIL` in Resend Dashboard. Ensure `APP_BASE_URL` matches `https://<vercel-domain>` (never `http://localhost:5173`). API acceptance (`messageId` returned) confirms handoff to Resend only—verify actual inbox/spam placement during smoke testing.

---

## 7. Verification Status (Stage 5 — Separated by Dependency Type)

| Scope / Category | Exact Command / Check | Result | Honest Dependency Scope & Notes |
| :--- | :--- | :--- | :--- |
| **Backend Strict Typecheck** | `npm run typecheck:server` (`tsc -p tsconfig.server.json --noEmit`) | **PASS** (`exit 0`) | Zero errors after graceful-shutdown additions |
| **Backend Production Build** | `npm run build:server` | **PASS** (`exit 0`) | Emits `dist-server/index.js` cleanly |
| **Frontend Typecheck** | `npx tsc --noEmit` | **PASS** (`exit 0`) | Zero errors in `src/` |
| **Vite Production Build** | `npm run build` | **PASS** (`exit 0`, `13.66s`) | Clean `dist/` (non-blocking chunk advisory `897.86 kB` on `index-*.js`) |
| **Deterministic Local Tests (17 files)** | `BRIEFREADY_DISABLE_CLOUD_SYNC=true` on `stage1-readiness`, `stage2-readiness`, `stage3-integration`, `stage4-release-candidate`, `ai-routing`, `cloudSync`, `frontend-auth-foundation`, `auth-phase1`, `phase2-routes-and-api`, `auth-context`, `auth-ui`, `sidebar`, `clarifications`, `multisource`, `marketplace`, `client-workspace`, `phase2` | **PASS** (**45/45**, `66.69s`) | Uses local SQLite temp dirs, local mock HTTP servers (`Sarvam`/`Ollama`), `setTokenVerifierOverrideForTest`, and `setStorageTransportOverrideForTest`; tests Online (`Sarvam` keyword-only RAG, zero Ollama), cloud Offline `Unavailable` + UI state, strict CA validation, preflight zero-secret checks, cors/rate-limits/trust-proxy, and deterministic clarification contracts |
| **Live Supabase Auth / RLS / Private Storage Suite (2 files)** | `BRIEFREADY_DISABLE_CLOUD_SYNC=true` on `supabase.test.ts` + `team-collaboration.test.ts` | **PASS** (**6/6**, `31.30s`) | Exercises **live Supabase Auth**, Postgres RLS collaborator/outsider policies, `briefready-originals`/`briefready-generated` bucket RLS & signed URLs (uses `setEmailSendOverrideForTest` in `team-collaboration.test.ts`) |
| **Pre-Deployment Preflight Script** | `npm run preflight` against current local `.env` | **FAIL (expected)** (`exit 1`) | Zero secrets printed; flags missing `BRIEFREADY_ALLOWED_ORIGIN`, `VITE_APP_ORIGIN`, `VITE_API_BASE_URL`, `SUPABASE_DB_CA_CERT`, `/var/data` paths, and non-HTTPS `APP_BASE_URL` |
| **Python Worker Dependencies** | `python -c "import fitz, docx, chardet, PIL, chromadb; ..."` | **PASS** | Verified on host and inside Stage 5 Docker `/opt/venv` (`CONTAINER_PYTHON_OK`) |
| **Docker Multi-Stage Build & Graceful Shutdown Smoke** | `docker build -t briefready-api-stage5-rc .` + `docker run` (`NODE_ENV=production`, `RENDER=true`, `/var/data`) → `GET /api/health` + `docker stop -t 10` | **PASS** (`exit 0`, `HTTP 200`) | Node ran as PID 1 (`node dist-server/index.js`), `/api/health` returned `200`, `docker stop` logged `[BriefReady] Received SIGTERM; starting graceful shutdown...` → `[BriefReady] Shutdown complete.` |
| **Live Local Ollama Tests (`phase3`–`phase6`)** | Previously observed (`127.0.0.1:11434`) | **UNAVAILABLE / BLOCKED ON HOST** | `ollama` `0.40.21` fails to initialize on this Windows workstation (`Unable to init instance: Unspecified error`); excluded cleanly rather than misreported |
| **Live External End-to-End Post-Deploy (Resend Inbox, Browser OAuth Consent, Deployed Vercel↔Render)** | Not run locally | **PENDING STAGING** | Live Sarvam `/v2/models` previously verified `Connected`; Resend actual inbox deliverability & Google/GitHub browser redirects require deployed HTTPS staging URLs |

---

## 8. Staging Smoke-Test Checklist (Execute After Deploy)

Run every item sequentially on the deployed Vercel + Render URLs and check off results:

- [ ] **1. Direct Route & Asset Load:** Visit `/login`, `/signup`, `/invite/test-token`, `/reset-password` and hard-refresh each (`F5`); confirm HTTP `200` SPA load with zero broken PNG/JS/CSS assets and confirm API requests go directly to `VITE_API_BASE_URL`.
- [ ] **2. Email Registration & Verification:** Sign up as a new freelancer; confirm Supabase verification email arrives, `/verify-email` flow succeeds, and profile hydrates.
- [ ] **3. Email/Password Login & Session Refresh:** Sign in, reload `/app/dashboard`, and confirm persisted session refreshes seamlessly without kicking back to `/login`.
- [ ] **4. Google OAuth Login:** Sign in via Google; verify redirect to `https://<project-ref>.supabase.co/auth/v1/callback` -> `https://<vercel-domain>/auth/callback` -> `/app/dashboard`.
- [ ] **5. GitHub OAuth Login:** Sign in via GitHub; verify `/auth/callback` -> `/app/dashboard` (or role onboarding if applicable).
- [ ] **6. Project Creation & Cloud Offline Guard:** Open `Create Project`; confirm **Offline Processing** shows **"Unavailable in Cloud"** and is disabled, then create an **Online** project cleanly.
- [ ] **7. Source Upload & Processing:** Upload PDF/DOCX + pasted client message; confirm extraction completes on Render without calling local Ollama, and verify Online Mode shows keyword-only RAG notice.
- [ ] **8. Evidence Retrieval (`Search` / `POST /rag/search`):** Confirm keyword-only SQLite evidence results return with `capability_status: "cloud_embedding_not_configured"` and zero errors.
- [ ] **9. AI Analysis & Requirement Inspection:** Run analysis (`sarvam-105b`); inspect Workspace requirements and citations; simulate/test Open Original File retrieval after container restart.
- [ ] **10. Clarifications Flow:** Review, edit, or resolve an unclear requirement in `/app/clarifications/:id`; confirm `progress_counts` syncs to Postgres.
- [ ] **11. Document Generation (`/app/brief/:id`):** Generate 13-section brief and confirm content + evidence links persist.
- [ ] **12. PDF & DOCX Export + Private Download:** Export PDF and DOCX via Export Centre; confirm objects land in private `briefready-generated` bucket, signed URL / authenticated download works, and an unauthorized account receives `403`/`404`.
- [ ] **13. Team Invitation & Live Resend Inbox Delivery:** Invite an external email from `/app/team`; verify Resend API succeeds, check real **Inbox & Spam** delivery, verify link uses `https://<vercel-domain>/invite/<token>`, accept invitation under recipient account, and verify project access.
- [ ] **14. Cloud Persistence Across Restart:** Trigger a Render manual restart/deploy; verify SQLite `/var/data/briefready.db` + Postgres sync + Supabase Storage preserve projects, sources, jobs, and exports cleanly.
- [ ] **15. Logout:** Click Sign Out; verify local session cleared and `/app/dashboard` redirects cleanly to `/login`.

---

## 9. Rollback Procedure

1. **Frontend (Vercel):** In Vercel Dashboard → *Deployments*, click **Instant Rollback** on the previous healthy production/staging deployment (zero build latency).
2. **Backend (Render):** In Render Dashboard → *Deploys*, click **Rollback** to the prior Docker image digest; if SQLite data corruption occurred on `/var/data`, restore the `/var/data` disk snapshot and verify `/api/health` returns `200` + `[BriefReady] Shutdown complete.` in logs on roll.
3. **Database (Supabase Postgres):**
   - If `202612090001` needs reversal before live traffic, execute cleanup of `processing_jobs` and `analysis_jobs` policies/tables or restore from the pre-migration Supabase snapshot.
   - If OAuth redirects fail immediately after URL edits, revert Supabase Auth *Site URL* and *Redirect URLs* to the last known good domain.
