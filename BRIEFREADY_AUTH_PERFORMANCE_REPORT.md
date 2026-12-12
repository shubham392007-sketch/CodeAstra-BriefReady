# BriefReady — Post-Authentication Performance Optimization Report

## 1. Confirmed Root Causes

Targeted instrumentation and code inspection across the frontend auth lifecycle, Express API, Supabase PostgreSQL pool, and Vite bundle identified the following confirmed bottlenecks:

1. **Sequential Frontend Hydration Waterfall (`src/lib/authSessionManager.ts`)**: `hydrateForSession` awaited `getCurrentUser(client)` (`540 ms`) and then sequentially awaited `fetchProfile(client, userId)` (`970 ms`), adding `1,510 ms` of blocking latency before `AuthContext` resolved.
2. **Duplicate `/api/auth/me` Requests on Every Route Change (`src/components/app/AppShell.tsx`)**: `AppShell` invoked `fetchSessionUser()` (`GET /api/auth/me`) inside a `useEffect` keyed on `location.pathname`, duplicating user/profile hydration already held in `AuthContext` on every navigation.
3. **Eager Notification & Realtime Startup (`src/hooks/useNotifications.ts`)**: `useNotifications` immediately fired `/api/notifications` (`1,276 ms`) and opened a Supabase Realtime subscription on shell mount, competing with critical dashboard data fetching.
4. **Sequential Backend JWT + Profile Verification (`server/supabase.ts`)**: On a `verifiedTokenCache` miss, `verifySupabaseAccessToken` awaited `client.auth.getUser(token)` and then sequentially awaited the `public.profiles` query (`567 ms` total).
5. **Redundant Cloud Hydration & Sequential Project/Client Queries (`server/routes/projects.ts`, `server/routes/client.ts`)**:
   - `GET /api/projects` ran `hydrateWorkspacesForUser` / `hydrateUserFromCloud` even when `isPostgresAuthoritative()` was `true`, and queried per-project config, document counts, and progress counts sequentially.
   - `GET /api/client/dashboard` executed 4 independent top-level queries sequentially (`ownedListings`, `applications`, `shortlistedRow`, `projects`) and per-conversation unread/last-message lookups sequentially.
6. **Oversized Initial Vite Entry Bundle (`vite.config.ts`)**: All vendor dependencies (`react`, `@supabase/supabase-js`, `framer-motion`, `lucide-react`) were bundled into a single `890.33 kB` (`254.47 kB` gzip) `index-*.js` entry chunk.
7. **Database Geography & DNS Fallback (`server/db.ts` / `PGPool`)**: `db.pepwlefcuawgxoxdmlyo.supabase.co` fails with `ENOTFOUND` on IPv4, triggering fallback to the Supabase Session Pooler in `aws-1-ap-northeast-2` (`~1,144–1,153 ms` initial pool init and `~330–1,400 ms` remote RTT per DB round trip from local development).

---

## 2. Original Authentication Lifecycle

1. User completes sign-in (`941 ms` measured) or OAuth callback.
2. `AuthContext` calls `hydrateForSession` -> sequentially awaits `getCurrentUser` (`540 ms`) -> awaits `fetchProfile` (`970 ms`) (`1,510 ms` combined).
3. `RequireAuth` renders `AuthLoadingScreen` until hydration completes.
4. Workspace shell (`AppShell` or `ClientShell`) mounts:
   - `AppShell` fires a redundant `GET /api/auth/me` (`567 ms` on cache miss) on mount and on every `pathname` change.
   - `useNotifications` immediately fires `GET /api/notifications` (`1,276 ms`) + Realtime channel setup.
   - Dashboard fires `GET /api/projects` (`1,519 ms`) or `GET /api/client/dashboard`, running sequential DB queries and unnecessary SQLite cloud-sync hydration.
5. Browser downloads an `890.33 kB` initial JS entry chunk before hydrating React.

---

## 3. Optimized Authentication Lifecycle

1. User completes sign-in (`590 ms` measured) or OAuth PKCE callback (`AuthCallbackPage` instrumented with `perfMark`/`perfMeasure`, single code exchange).
2. `AuthContext` calls `hydrateForSession` -> runs `getCurrentUser(client)` and `fetchProfile(client, userId)` in parallel via `Promise.all` (`457 ms` total), still failing closed if `verifiedUser.id !== userId` or `account_status !== 'active'`.
3. `RequireAuth` unblocks immediately once `AuthContext` validates the profile/role and renders `AppShell` or `ClientShell` without waiting for dashboard stats, notifications, or AI services.
4. `AppShell` reads `profile` and `authUser` directly from `useAuth()` (zero `/api/auth/me` calls on navigation).
5. `DashboardPage` / `ClientDashboardPage` render localized skeleton/placeholder UI immediately, serve cached data via user-scoped `swrCache` (`fetchWithDedupe`), and revalidate in the background.
6. `useNotifications` defers noncritical `fetchNotificationsForUser` and Realtime subscription by `120 ms` so critical workspace shell and dashboard requests are prioritized.
7. Backend `verifySupabaseAccessToken` runs `client.auth.getUser(token)` and RLS-scoped `profiles` lookup in parallel on cache miss (`333 ms`), `GET /api/projects` skips redundant SQLite hydration when Postgres is authoritative and parallelizes per-project queries, and `GET /api/client/dashboard` parallelizes all 4 top-level queries and per-conversation queries.

---

## 4. Files Modified

### Created
- `src/lib/perfInstrumentation.ts` — Dev-only `perfMark` and `perfMeasure` wrappers using `performance.mark()` / `performance.measure()`.
- `src/lib/swrCache.ts` — User-scoped in-memory SWR cache (`getCachedValue`, `setCachedValue`, `invalidateUserCache`, `fetchWithDedupe`).

### Modified
- `src/lib/authSessionManager.ts` — Parallelized `getCurrentUser` + `fetchProfile` via `Promise.all` with fail-closed UUID verification and dev perf marks.
- `src/context/AuthContext.tsx` — Added `invalidateUserCache()` on `signOut()` to clear user-scoped cached data.
- `src/components/app/AppShell.tsx` — Removed redundant `fetchSessionUser()` (`/api/auth/me`) effect on every `pathname` change; consumes `useAuth()` directly.
- `src/pages/auth/AuthCallbackPage.tsx` — Added `perfMark`/`perfMeasure` for `auth:oauth_callback` and `auth:pkce_exchange`.
- `src/pages/app/DashboardPage.tsx` — Added `swrCache` deduplication/caching, `invalidateUserCache` on mutations, perf marks, and `"—"` loading placeholders on KPI cards.
- `src/pages/client/ClientDashboardPage.tsx` — Added `swrCache` deduplication/caching, `invalidateUserCache` on mutations, and perf marks.
- `src/hooks/useNotifications.ts` — Deferred noncritical notification fetch + Realtime subscription by `120 ms` with timer cleanup.
- `vite.config.ts` — Added `build.rollupOptions.output.manualChunks` (`react-vendor`, `supabase-vendor`, `motion-vendor`, `icons-vendor`).
- `server/supabase.ts` — Replaced `getJwtExpMs` with `getJwtSubAndExpMs` and parallelized `client.auth.getUser(token)` + `public.profiles` query on cache miss (never trusting `speculativeSub` unless `authUser.id === speculativeSub`).
- `server/routes/projects.ts` — Skipped `hydrateWorkspacesForUser`/`hydrateUserFromCloud`/`syncWorkspaceToCloud` when `isPostgresAuthoritative()` is `true`; parallelized per-project config, document count, and progress queries.
- `server/routes/client.ts` — Parallelized the 4 top-level queries and per-conversation unread/last-message queries in `GET /api/client/dashboard`.

---

## 5. Redundant Requests Eliminated

1. **`GET /api/auth/me` on every route navigation**: Eliminated from `AppShell.tsx` (previously triggered on initial workspace mount and every `pathname` change).
2. **Duplicate concurrent dashboard fetches**: Deduplicated via `fetchWithDedupe` in `swrCache.ts` for both `DashboardPage` and `ClientDashboardPage`.
3. **Redundant SQLite cloud-sync hydration**: Eliminated `hydrateWorkspacesForUser` / `hydrateUserFromCloud` / `syncWorkspaceToCloud` in `GET /api/projects` when `isPostgresAuthoritative()` is `true`.

---

## 6. Backend Optimizations

- **Parallel JWT + Profile Verification (`server/supabase.ts`)**: Extracts `sub` only as a speculative key to run the RLS-scoped `public.profiles` query concurrently with `client.auth.getUser(token)`, then verifies `authUser.id === speculativeSub` before accepting the speculative profile result. Preserves `verifiedTokenCache` (`5 ms` hit) and `account_status` / role validation.
- **No AI Dependencies in Sign-In**: Verified neither `server/auth.ts`, `server/supabase.ts`, nor `server/index.ts` startup blocks authentication on Ollama, Sarvam, Python workers, or embeddings.

---

## 7. Database Optimizations

- **Parallelized `GET /api/projects` (`server/routes/projects.ts`)**: Per-project `cfg`, `countRow`, and `computeProjectProgressCounts` run concurrently via `Promise.all` instead of sequentially.
- **Parallelized `GET /api/client/dashboard` (`server/routes/client.ts`)**: Top-level `ownedListings`, `applications`, `shortlistedRow`, and `projects` queries run concurrently via `Promise.all`, as do per-conversation `lastMsg` and `countUnreadForApplication` lookups.
- **Zero Destructive Schema Changes**: Preserved all existing tables, RLS policies, and domain data; no live migrations were applied.

---

## 8. Frontend Bundle Optimizations

Configured `manualChunks` in `vite.config.ts` and ran `npm run build` (`✓ built in 15.26s`):

| Chunk | Before | After |
|---|---|---|
| Entry (`index-*.js`) | `890.33 kB` (`254.47 kB` gzip) | `456.41 kB` (`127.78 kB` gzip) — **-48.7% raw / -49.8% gzip** |
| `supabase-vendor` | Bundled in entry | `232.04 kB` (`60.57 kB` gzip) |
| `motion-vendor` | Bundled in entry | `140.64 kB` (`46.69 kB` gzip) |
| `react-vendor` | Bundled in entry | `52.48 kB` (`18.51 kB` gzip) |
| `icons-vendor` | Bundled in entry | `48.65 kB` (`9.38 kB` gzip) |

---

## 9. Before-and-After Timing Measurements

Measured locally against the live Supabase project (`pepwlefcuawgxoxdmlyo`) and local Express backend using `npx tsx` instrumentation scripts (`BASELINE_METRICS` vs `AFTER_METRICS`):

| Operation | Before (ms) | After (ms) | Change |
|---|---:|---:|---|
| Postgres Pool Init (`dbInitMs`) | 1,153 | 1,144 | -9 ms (-0.8%, remote pooler init) |
| Email/Password Sign-In (`signInMs`) | 941 | 590 | -351 ms (-37.3%) |
| Initial Session + Profile Hydration | 1,510 (`540 + 970` sequential) | 457 (`parallelHydrateMs`) | **-1,053 ms (-69.7%)** |
| `GET /api/auth/me` (cache miss) | 567 | 333 | **-234 ms (-41.3%)** |
| `GET /api/auth/me` (cache hit) | 9 | 5 | -4 ms (-44.4%) |
| `GET /api/projects` (0 projects) | 1,519 | 1,402 | -117 ms (-7.7%, remote DB RTT floor) |
| `GET /api/notifications` | 1,276 | 1,458 | +182 ms (now deferred 120 ms off critical path) |
| `AppShell` `/api/auth/me` per navigation | 1 per route change | 0 | **Eliminated** |

*Note on `GET /api/client/dashboard`*: Baseline measurement returned HTTP `403` in `682 ms` because the temporary benchmark user created via `admin.auth.admin.createUser({ user_metadata: { role: 'client' } })` was provisioned as `freelancer` by the DB trigger (which reads `account_type`). Live authenticated client dashboard timing with an `account_type: 'client'` user was not re-measured separately.

---

## 10. Warm and Cold Start Comparison

- **Local Warm Express + Remote Supabase Pooler**: `GET /api/auth/me` takes `5 ms` on JWT cache hit and `333 ms` on cache miss; initial `PGPool` initialization takes `~1,144–1,153 ms` at server startup (outside request path).
- **Production Cold Start (Render/Vercel)**: `vercel.json` is present (`render.yaml` is not). Hosted Render cold-start latency was not directly measured in this local audit; however, decoupling `AppShell` and `AuthContext` from Express (`useAuth()` hydrates directly from Supabase Auth + `public.profiles`) ensures the workspace shell renders without waiting for Express cold starts, while backend-dependent widgets show localized loading states.

---

## 11. Security Preservation Confirmation

- **Fail-Closed Authorization**: `authSessionManager.ts` verifies `verifiedUser.id === userId` and `account_status === 'active'`; `server/supabase.ts` verifies `authUser.id === speculativeSub` before accepting parallel `public.profiles` data.
- **No Weakened RLS or Token Cache**: `verifiedTokenCache` still respects JWT `exp`, `account_status`, and role checks; `signOut()` calls `invalidateUserCache()` to clear user-scoped SWR data.
- **Zero Secret Exposure**: No `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` added to frontend code.

---

## 12. Tests Executed and Results

Executed after the final edit:

1. **TypeScript Check (`npx tsc --noEmit`)**: **Passed** (exit code `0`).
2. **Targeted Auth, Route, API, Supabase & CloudSync Suite**:
   `npx tsx --test server/frontend-auth-foundation.test.ts server/auth-context.test.ts server/auth-ui.test.ts server/phase2-routes-and-api.test.ts server/cloudSync.test.ts server/auth-phase1.test.ts server/supabase.test.ts`
   - **23 passed, 0 failed, 0 skipped** (`38.79 s`).
3. **Production Frontend Build (`npm run build`)**: **Passed** (`✓ built in 15.26 s`).

---

## 13. Tests Not Executed and Reasons

- **Full 18-file Backend Regression Suite & Live Ollama/Sarvam Tests**: Intentionally skipped per task constraints to avoid unnecessary CPU contention and Sarvam API credit consumption.
- **Live Browser OAuth Consent (Google / GitHub) & Production Render Cold-Start Probe**: External OAuth provider consent and hosted Render wake-up latency require interactive browser/production execution and were not run in this automated pass.
- **Live Client-Role `/api/client/dashboard` Benchmark**: Not re-run after baseline `403` (`role` vs `account_type` metadata mismatch).

---

## 14. Remaining Infrastructure Limitations

1. **Cross-Region Database Latency**: Local development connects to Supabase PostgreSQL in `aws-1-ap-northeast-2` (Seoul) via the Session Pooler because direct IPv4 resolution of `db.pepwlefcuawgxoxdmlyo.supabase.co` fails (`ENOTFOUND`). Each uncached backend DB round trip incurs `~300–1,400 ms` WAN RTT.
2. **Hosting Plan Cold Starts**: Any free/sleep-enabled backend hosting tier (e.g., Render) will still incur container wake-up latency on the first backend API call after inactivity; frontend shell rendering is decoupled from it, but data widgets must wait for the backend to wake.

---

## 15. Required Deployment or Migration Actions

- **No database migrations required**: Zero schema changes were made.
- **Deploy updated frontend & backend**: Deploy the updated `vite.config.ts` chunked frontend build and updated Express backend routes/middleware (`server/supabase.ts`, `server/routes/projects.ts`, `server/routes/client.ts`).
- **Verify production region co-location**: Ensure the production Express host (e.g., Render) is deployed in or near `ap-northeast-2` (or co-located with the Supabase project region) to minimize DB round-trip latency.
