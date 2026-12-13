# BriefReady — Phase 0: Complete Client–Freelancer Messaging System Audit

**Audit Date:** 2026-12-12  
**Scope:** Strictly read-only codebase audit and architecture plan (no production code, environment variables, dependencies, or database schemas were modified).  
**Status Verification Policy:** Every claim below about existing functionality is strictly grounded in verified files, line ranges, and schemas inspected during this audit. Proposed target architecture is explicitly separated from verified current state.

---

## 1. Executive Summary

BriefReady is a full-stack TypeScript/React + Express + Supabase PostgreSQL application (`package.json:16-47`) with dual-role workspaces (`freelancer` under `/app/*` and `client` under `/client/*`), Supabase Auth (Email, Google, GitHub), private Supabase Storage (`briefready-originals`, `briefready-generated`), Resend transactional email, and per-project AI processing (Sarvam online / Ollama offline).

**Key Finding:** BriefReady **already contains a functional, database-backed, application-scoped 1:1 messaging MVP** built on the `marketplace_messages` table (`server/migrations/009_marketplace.sql:62-72`, `supabase/migrations/202612070004_marketplace_rls_and_cleanup_users.sql:377-411`) and read-cursor columns on `marketplace_applications` (`client_last_read_at`, `applicant_last_read_at`). However, it is **not yet a complete real-time, production-oriented messaging system** and suffers from **asymmetric UI/API exposure, 5-second HTTP polling, lack of project/clarification/brief integration, and dual-DB sync friction**:

1. **Client vs. Freelancer Asymmetry:** The Client Workspace has a dedicated inbox + thread view (`ClientConversationsPage.tsx`), sidebar link (`Conversations`), dashboard unread summary, and unread counters (`clientRouter` `/api/client/conversations`). The Freelancer Workspace has **no** sidebar link for Messages/Conversations, **no** conversations inbox endpoint, **no** unread badge/counter anywhere in the UI, and only exposes per-application chat (`MarketplaceChatPage.tsx`) via deep links from Marketplace listings.
2. **Polling instead of Real-Time:** Both `MarketplaceChatPage.tsx:40` and `ClientConversationsPage.tsx:99-102` poll Express REST endpoints every `5000ms` via `window.setInterval`. Supabase Realtime (`postgres_changes`, `Broadcast`, `Presence`) is **not** configured in migrations (`supabase_realtime` publication has zero messaging tables) or used in frontend code (`@supabase/supabase-js` v2.120.0 is already installed).
3. **Plain-Text, Application-Only Scope:** `marketplace_messages` supports only `(id, application_id, sender_id, body, created_at)` — max 5,000 chars plain text. There is no support for `client_projects` / `projects`-scoped conversations, pre-application inquiry threads (e.g., from opportunity invitations or freelancer discovery), attachments/media/voice notes, replies, edits, soft-deletes, reactions, pinned messages, message search, archiving/muting, or typing/presence indicators.
4. **Disconnected Intelligence & Project Lifecycle:** There is no bridge from live chat messages/attachments into Project Sources (`source_documents`), Clarification Centre (`clarifications`), Requirement Workspace (`requirements`), or Brief Studio (`brief_drafts` / `brief_exports`), nor any foreign key linking client-side `client_projects` (`cprj_...`) to freelancer intelligence `projects` (`prj_...`).
5. **Cloud Sync vs. Authoritative Postgres:** While production (`isPostgresAuthoritative() === true`) enforces Supabase PostgreSQL, local dev modes using SQLite + `cloudSync.ts` (`hydrateMarketplaceFromCloud` / `syncMarketplaceToCloud`) perform full-table 5-second cached syncs that conflict with real-time messaging semantics.

---

## 2. Existing Messaging Implementation Inventory

| Area / Feature | Current Implementation | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **Application-scoped 1:1 chat DB** | `marketplace_messages` table (`id`, `application_id`, `sender_id`, `body`, `created_at`) | **Partially Implemented** (text-only, application-locked) | `server/migrations/009_marketplace.sql:62-72`, `supabase/migrations/202612070004:107-148,377-411` |
| **Unread read-cursor tracking** | `client_last_read_at` and `applicant_last_read_at` columns on `marketplace_applications`; updated on GET/POST messages; unread count computed only for Client endpoints | **Partially Implemented** (Client-only exposure; freelancer unread count never surfaced) | `supabase/migrations/202612070006:263-264`, `server/routes/client.ts:195-216,2318,2346-2348`, `server/routes/marketplace.ts:528-532,559-563` |
| **Client Conversations Inbox & Thread UI** | `ClientConversationsPage.tsx` with thread list + active thread + unread badge + linked project button | **Functional** (polling every 5s; text-only) | `src/pages/client/ClientConversationsPage.tsx:1-330`, `src/App.tsx:303-304` |
| **Freelancer Chat Thread UI** | `MarketplaceChatPage.tsx` single-thread view at `/app/marketplace/chat/:id` | **Functional** (polling every 5s; no inbox list; no unread badge) | `src/pages/app/MarketplaceChatPage.tsx:1-77`, `src/App.tsx:288` |
| **Freelancer Conversations Inbox / Sidebar Nav** | Missing from `navigationConfig.ts` and `MarketplacePage.tsx` (only per-application "Open chat" button) | **Completely Missing** | `src/components/app/navigationConfig.ts:52-188`, `src/pages/app/MarketplacePage.tsx:155-163` |
| **Assigned Client Projects UI (Freelancer)** | Backend `/api/marketplace/assigned-projects*` & `listAssignedClientProjects()` exist, but unused by any UI page | **Backend-Only / Orphaned** | `server/routes/marketplace.ts:569-726`, `src/lib/api.ts:1692-1699` |
| **Client Opportunity Invitations** | `opportunity_invitations` table with `message` field on invite; freelancer can view via `GET /api/marketplace/invitations` (no chat thread before applying) | **Partially Implemented** (one-way invite message, no reply thread) | `supabase/migrations/202612070006:74-89`, `server/routes/client.ts:1390-1449`, `server/routes/marketplace.ts:728-758` |
| **Supabase Realtime Subscriptions** | Zero `.channel()` / `postgres_changes` / `supabase_realtime` references in codebase | **Completely Missing** | `src/lib/supabaseClient.ts:1-88`, `supabase/migrations/*` |
| **WebSocket / Socket Server** | No `ws`, `socket.io`, or custom WebSocket upgrade server | **Completely Missing** | `package.json:16-47`, `server/index.ts:528-530` |
| **Presence & Typing Indicators** | None | **Completely Missing** | Codebase search |
| **Message Replies, Edits, Deletes, Reactions, Pins** | None (note: `marketplace_messages_delete` RLS policy exists for `sender_id = auth.uid()` at `202612070004:407-411`, but no API or UI exposes edit/delete) | **Completely Missing** (except unused delete RLS) | `supabase/migrations/202612070004:407-411` |
| **Chat Attachments / Media / Voice Messages** | Listing-level attachments only (`marketplace_attachments`); zero message-level attachments | **Completely Missing** | `server/routes/marketplace.ts:284-316`, `supabase/migrations/202612070003:5-23` |
| **In-App Notifications Table / Bell** | No `notifications` table or global notification bell; only `SettingsPage.tsx:476-489` UI-only `notifActivity` state toggle and `ClientDashboardPage` unread count card | **UI-Only / Missing** | `src/pages/app/SettingsPage.tsx:25,476-489`, `src/pages/client/ClientDashboardPage.tsx:195` |
| **Resend Email Notifications for Chat** | `emailService.ts` implements Resend only for workspace team invitations (`sendTeamInvitationEmail`) | **Infrastructure Ready, Not Wired to Chat** | `server/services/emailService.ts:310-408` |
| **Mock / Hardcoded Conversations** | Only static sample client WhatsApp message text in `src/data/mockProjects.ts` (for demo/seed reference, not rendered in live chat pages) | **None in Live Chat** | `src/data/mockProjects.ts:77-100,269,345` |

---

## 3. Relevant Files with Exact Paths and Line References

### Backend Core, Auth, DB & Storage
- `server/index.ts:38-158` — CORS origin allowlist, security headers, sliding-window `/api` rate limiter, JSON limit (`2mb`).
- `server/index.ts:189-282` — `GET /api/auth/me` and `POST /api/auth/complete-oauth-role`.
- `server/index.ts:285-477` — `DELETE /api/auth/account` (deletes Storage objects, domain rows including `marketplace_messages`, and Supabase Auth user).
- `server/index.ts:479-488` — Express router mounts (`/api/workspaces`, `/api/invitations`, `/api/projects`, `/api/client`, `/api/marketplace`, `/api/projects/:id/{sources,rag,analysis,brief}`, `/api/analysis/history`).
- `server/auth.ts:9-116` — `AuthenticatedUser`, `extractBearerToken`, `resolveUserFromRequestAsync`, `requireUser`, `requireRole`, `requireClient`, `requireFreelancer`.
- `server/supabase.ts:18-45` — `BUCKET_ORIGINALS`, `BUCKET_GENERATED`, `BUCKET_LIMITS` (file size & MIME allowlists).
- `server/supabase.ts:106-140` — `createSupabaseUserClient(accessToken)` and `getSupabaseAdminClient()`.
- `server/supabase.ts:233-324` — `verifySupabaseAccessToken(token)` with SHA-256 60s token cache + RLS profile hydration from `public.profiles`.
- `server/supabase.ts:326-633` — Path sanitization (`assertSafeStoragePath`, `buildOriginalObjectPath`, `buildGeneratedObjectPath`) and Storage helpers (`uploadPrivateStorageObject`, `downloadPrivateStorageObject`, `createPrivateSignedUrl`, `deletePrivateStorageObjects`).
- `server/db.ts:67-108` — `isPostgresAuthoritative()` enforcing Supabase PostgreSQL in production (`NODE_ENV=production`, `RENDER=true`, `BRIEFREADY_CLOUD_DEPLOYMENT=true`).
- `server/db.ts:114-218,339-472` — `?` -> `$1` query translator and `withTransaction()`.
- `server/pgPool.ts:104-252` — PostgreSQL pool, strict TLS (`SUPABASE_DB_CA_CERT`), and Supabase pooler fallback.
- `server/cloudSync.ts:33-38,1290-1408` — Legacy local SQLite <-> PostgreSQL sync (`MARKETPLACE_SPECS`, `hydrateMarketplaceFromCloud`, `syncMarketplaceToCloud`).
- `server/services/emailService.ts:56-408` — Resend email infrastructure (`validateEmailServiceConfig`, `sendTeamInvitationEmail`, HTML escaping, error classification).
- `server/services/workspaceService.ts:279-472` — Team collaboration RBAC (`resolveProjectAccess`, `assertProjectAccess`, `listAccessibleProjectsForUser`).

### Backend Marketplace, Client & Intelligence Routes
- `server/routes/marketplace.ts:47-68` — `marketplaceRouter` auth + cloud hydration + identity sync middleware (note: uses `requireUser` only, not role-gated).
- `server/routes/marketplace.ts:380-495` — Application submit (`POST /listings/:id/applications`) and status/proposal update (`PATCH /applications/:id`).
- `server/routes/marketplace.ts:497-566` — Application detail (`GET /applications/:id`), message history (`GET /applications/:id/messages`), send message (`POST /applications/:id/messages`).
- `server/routes/marketplace.ts:569-726` — Freelancer `assigned-projects` (`client_projects`) read & activity endpoints.
- `server/routes/marketplace.ts:728-758` — Freelancer `GET /invitations`.
- `server/routes/marketplaceHelpers.ts:13-71` — `createMarketplaceUpload` (multer, 5 files, 10 MB, ext/MIME filter).
- `server/routes/marketplaceHelpers.ts:336-401` — `isParticipant`, `serializeApplication`, `syncMarketplaceIdentity`.
- `server/routes/client.ts:195-216` — `countUnreadForApplication` helper.
- `server/routes/client.ts:276-290` — `clientRouter` middleware (`requireUser`, `requireClient`).
- `server/routes/client.ts:293-485` — Client dashboard including `unreadConversations` & `recentConversations`.
- `server/routes/client.ts:1390-1449` — `POST /api/client/freelancers/:id/invite`.
- `server/routes/client.ts:1601-1918` — Client applications review & `client_projects` auto-creation on accept.
- `server/routes/client.ts:2275-2431` — Client conversations (`GET /conversations`, `GET /conversations/:applicationId/messages`, `POST /conversations/:applicationId/messages`).
- `server/routes/sources.ts:194-486` — Project source ingestion (`POST /message`, `POST /upload`) -> triggers `enqueueSourcePipeline`.
- `server/routes/analysis.ts:488-970` — Clarification lifecycle (`PATCH /clarifications/:clarId`, `POST /clarifications/:clarId/analyze-response`, `POST /clarifications/:clarId/apply-proposal`) and requirement updates (`PATCH /requirements/:reqId`).
- `server/routes/briefs.ts:45-647` — Brief generation, versioning, and exports (`POST /exports`, `GET /exports/:exportId/signed-url`, `GET /exports/:exportId/download`).
- `server/reasoning/router.ts:31-131` — Per-project AI provider resolution (`resolveProjectProvider`, `resolveReasoningAdapter` for Sarvam/Ollama).

### Database Migrations
- `supabase/migrations/202612070001_auth_profiles_and_trigger.sql:1-248` — `public.profiles`, immutability trigger, `handle_new_freelancer_user` auth trigger, RLS.
- `supabase/migrations/202612070002_decouple_legacy_users_and_domain_rls.sql:1-181` — 16 freelancer project domain tables + RLS.
- `supabase/migrations/202612070003_private_storage_buckets_and_policies.sql:1-126` — Private buckets + `storage.objects` RLS.
- `supabase/migrations/202612070004_marketplace_rls_and_cleanup_users.sql:1-411` — Marketplace FKs to `auth.users` + RLS (`marketplace_messages` lines 377-411).
- `supabase/migrations/202612070005_fix_marketplace_rls_recursion.sql:1-213` — `SECURITY DEFINER` predicates (`is_marketplace_application_participant` lines 91-105).
- `supabase/migrations/202612070006_client_workspace_schema_and_rls.sql:1-487` — `client_profiles`, `client_shortlisted_freelancers`, `client_projects`, `client_project_activity`, `opportunity_invitations`, `profiles.role` dual-role extension, `client_last_read_at` / `applicant_last_read_at`.
- `supabase/migrations/202612070007_team_collaboration_schema_and_rls.sql:1-688` — `workspaces`, `workspace_members`, `workspace_invitations`, `workspace_project_access`, `workspace_activity`, `can_read_project` / `can_edit_project` RLS.
- `supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql:1-100` — `processing_jobs` & `analysis_jobs`.
- `supabase/migrations/202612090002_authoritative_pgvector_and_job_leases.sql:1-105` — `pgvector`, `evidence_chunk_embeddings`, job leases.
- `server/migrations/001_initial.sql` through `017_job_leases_and_checkpoints.sql` — SQLite/local schema migrations.

### Frontend Auth, Layouts, Navigation & Pages
- `src/App.tsx:264-309` — Role-protected route tree (`/app/*` freelancer vs `/client/*` client).
- `src/context/AuthContext.tsx:1-112` & `src/lib/authSessionManager.ts:1-436` — Session state, `profiles` hydration, `AuthSnapshot`.
- `src/lib/supabaseClient.ts:1-88` — Browser Supabase singleton (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, PKCE auth).
- `src/components/auth/RequireAuth.tsx:20-94` — Role-gated route guard (`allowedRoles`).
- `src/components/app/AppShell.tsx:37-439`, `AppSidebar.tsx:1-253`, `navigationConfig.ts:21-188` — Freelancer layout & sidebar.
- `src/components/client/ClientShell.tsx:29-327`, `ClientSidebar.tsx:25-150`, `clientNavigationConfig.ts:15-120` — Client layout & sidebar.
- `src/pages/app/MarketplaceChatPage.tsx:10-77` — Freelancer application chat page.
- `src/pages/client/ClientConversationsPage.tsx:23-330` — Client conversations inbox + thread page.
- `src/pages/app/MarketplacePage.tsx:28-209`, `MarketplaceListingPage.tsx:30-170` — Freelancer marketplace & chat entry points.
- `src/pages/client/{ClientDashboardPage,ClientApplicationsPage,ClientApplicationDetailPage,ClientOpportunityDetailPage,ClientShortlistedPage,ClientFreelancerMarketplacePage,ClientFreelancerProfilePage,ClientProjectDetailPage}.tsx` — Client chat links & unread indicators.
- `src/pages/app/{WorkspacePage,ClarificationsPage,BriefStudioPage}.tsx` & `src/components/app/real/InputCollectionPanel.tsx` — Intelligence & brief pages.
- `src/lib/api.ts:40-1062,1068-1700` & `src/lib/apiClientCore.ts:1-157` — Authenticated fetch wrapper with 401 refresh retry.

---

## 4. Existing Database Tables and Relationships

All user identities canonically reference `auth.users(id)` (UUID in PostgreSQL; TEXT in SQLite) and hydrate via `public.profiles(id, email, full_name, avatar_url, role, auth_provider, onboarding_completed, account_status)`.

### A. Identity & Workspace Collaboration Tables (PostgreSQL + SQLite)
- `public.profiles`: `id UUID PK -> auth.users(id)`, `role IN ('freelancer', 'client')`, `account_status IN ('active', 'suspended', 'deleted')`.
- `public.workspaces`: `id TEXT PK`, `owner_id UUID UNIQUE -> auth.users(id)`.
- `public.workspace_members`: `(workspace_id, user_id)` UNIQUE, `role IN ('owner', 'admin', 'editor', 'viewer')`, `status IN ('active', 'suspended', 'removed')`, `project_scope IN ('all', 'selected', 'none')`.
- `public.workspace_invitations`: `token_hash`, `email`, `role`, `delivery_status`, `email_message_id`.
- `public.workspace_project_access`: `(project_id, user_id)` UNIQUE, `permission IN ('viewer', 'editor')`.
- `public.workspace_activity`: Audit trail for workspace actions.

### B. Marketplace & Client Hiring Tables (PostgreSQL + SQLite)
- `marketplace_profiles`: `user_id UUID PK -> auth.users(id)`, `display_name`, `account_role`, `allow_client_view_profile`, `show_briefready_projects`, `skills_json`, social/portfolio links.
- `client_profiles`: `user_id UUID PK -> auth.users(id)`, `full_name`, `organization_name`, `client_type`, `contact_preferences_json` (stores `preferredChannel: 'in_app' | 'email'`, `contactEmail`, `timezone`).
- `marketplace_listings`: `id TEXT PK (mkt_...)`, `owner_id UUID -> auth.users(id)`, `status ('open'|'closed')`, `lifecycle_status ('draft'|'open'|'paused'|'closed')`, `title`, `summary`, `description`, `budget`, `timeline`.
- `marketplace_attachments`: `id TEXT PK (att_...)`, `listing_id -> marketplace_listings(id)`, `storage_bucket`, `storage_object_path`.
- `marketplace_applications`: `id TEXT PK (app_...)`, `listing_id -> marketplace_listings(id)`, `applicant_id UUID -> auth.users(id)`, `UNIQUE(listing_id, applicant_id)`, `status ('submitted'|'changes_requested'|'accepted'|'declined')`, `is_shortlisted`, **`client_last_read_at`**, **`applicant_last_read_at`**.
- `marketplace_messages`: `id TEXT PK (msg_...)`, `application_id -> marketplace_applications(id) ON DELETE CASCADE`, `sender_id UUID -> auth.users(id) ON DELETE CASCADE`, `body TEXT`, `created_at TEXT`.
- `client_shortlisted_freelancers`: `UNIQUE(client_id, freelancer_id)`, optional `listing_id`, `application_id`.
- `opportunity_invitations`: `UNIQUE(listing_id, freelancer_id)`, `client_id`, `freelancer_id`, `message`, `status ('sent'|'viewed'|'applied'|'declined')`.
- `client_projects`: `id TEXT PK (cprj_...)`, `client_id UUID -> auth.users(id)`, `freelancer_id UUID -> auth.users(id)`, `listing_id`, `application_id UNIQUE`, `status ('pending_start'|'active'|'on_hold'|'completed'|'cancelled')`. **Note: No FK to `projects(id)`.**
- `client_project_activity`: `id TEXT PK (cpa_...)`, `client_project_id -> client_projects(id)`, `actor_id`, `actor_role`, `event_type`, `title`, `body`.

### C. Freelancer Intelligence & Brief Tables (PostgreSQL + SQLite)
- `projects` (`prj_...`): `owner_id -> auth.users(id)`, `workspace_id -> workspaces(id)`, `name`, `client_name`, `status_label`. **Note: No FK to `client_projects`, `marketplace_listings`, or `marketplace_applications`.**
- `project_processing_config`: 1:1 with `projects`, stores `processing_mode ('online'|'offline')`, `provider ('sarvam'|'ollama')`, encrypted optional API key, `ollama_base_url`.
- `source_documents` (`src_...`): `project_id`, `owner_id`, `source_type ('message'|'pdf'|'docx'|'txt'|'image')`, `sender_name`, `source_label`, `raw_text`, `storage_bucket`, `storage_object_path`.
- `source_extractions`, `content_blocks`, `evidence_units`, `evidence_chunks`, `evidence_chunk_embeddings` (pgvector 768-dim).
- `analyses`, `requirements`, `requirement_revisions`.
- `clarifications`, `clarification_revisions`: `question`, `user_edited_question`, `workflow_status`, `sent_question_snapshot`, `client_reply`, `proposed_update_json`.
- `brief_drafts`, `brief_versions`, `brief_checklist_items`, `brief_exports` (with `storage_bucket`, `storage_object_path`).
- `processing_jobs`, `analysis_jobs`.

### D. Authoritative Database Assessment (PostgreSQL vs. SQLite)
- Production deployments (`isPostgresAuthoritative() === true` in `server/db.ts:67-108`) use Supabase PostgreSQL exclusively; SQLite is forbidden.
- Local dev can still fall back to SQLite + `cloudSync.ts`. `cloudSync.ts:1370-1408` caches marketplace hydration for 5 seconds and `upsertPgRows` (`server/cloudSync.ts:632-634`) relies on `updated_at` for conflict guards (which `marketplace_messages` lacks).
- **Recommendation:** Supabase PostgreSQL MUST be the **sole** authoritative store for all messaging tables (`conversations`, `conversation_participants`, `messages`, `message_attachments`, `message_reactions`, `notifications`). Do **not** mirror chat tables in `cloudSync.ts` or local SQLite; chat endpoints and Supabase Realtime must read/write Postgres directly. (For offline unit tests without Postgres, `getDb()` already abstracts SQL against in-memory/temp SQLite when `BRIEFREADY_USE_SQLITE=true`, provided tests use identical table DDL or test against PG pool mocks, while production/Realtime never touches SQLite.)

---

## 5. Existing API Endpoints

### Messaging-Related Endpoints
| Method & Path | Auth Middleware | Behavior | Limitations |
| :--- | :--- | :--- | :--- |
| `GET /api/marketplace/applications/:id` | `requireUser` | Returns application, listing, permitted profile, `viewerIsApplicant`. | Does not enforce role; application-only. |
| `GET /api/marketplace/applications/:id/messages` | `requireUser` | Updates `client_last_read_at` or `applicant_last_read_at` and returns all messages ascending. | No pagination (loads entire thread); no attachments/reactions/search; no real-time push. |
| `POST /api/marketplace/applications/:id/messages` | `requireUser` | Inserts plain-text `marketplace_messages` row (1–5000 chars) and updates sender's `*_last_read_at`. | No idempotency key/client-msg-id; no attachments; no email/push notification. |
| `GET /api/client/conversations` | `requireUser`, `requireClient` | Lists all applications on client's listings with `lastMessage`, `lastMessageAt`, `messageCount`, `unreadCount`. | N+1 query per application (`lastMsg`, `msgCount`, `unreadCount`); client-only; no cursor/archive/search. |
| `GET /api/client/conversations/:applicationId/messages` | `requireUser`, `requireClient` | Updates `client_last_read_at`, returns thread + `linkedProjectId` (`client_projects`). | Client-only; no pagination; N+1/redundant with `/api/marketplace/applications/:id/messages`. |
| `POST /api/client/conversations/:applicationId/messages` | `requireUser`, `requireClient` | Inserts into `marketplace_messages`, updates `client_last_read_at`. | Duplicates `POST /api/marketplace/applications/:id/messages`. |

### Adjacent Communication / Project Endpoints
- `POST /api/client/freelancers/:id/invite` (`server/routes/client.ts:1390-1449`) — Creates `opportunity_invitations` row with `message`.
- `GET /api/marketplace/invitations` (`server/routes/marketplace.ts:728-758`) — Lists invitations received by freelancer.
- `GET /api/marketplace/assigned-projects`, `GET /api/marketplace/assigned-projects/:id`, `POST /api/marketplace/assigned-projects/:id/activity` (`server/routes/marketplace.ts:569-726`) — Freelancer view/notes on `client_projects`.
- `GET /api/marketplace/attachments/:id` (`server/routes/marketplace.ts:284-316`) — Serves listing attachments via signed URL (`useAdmin: true`).

---

## 6. Existing Frontend Components and Navigation

### Freelancer Shell (`AppShell` + `AppSidebar` + `APP_NAVIGATION_CONFIG`)
- **Sidebar Groups (`src/components/app/navigationConfig.ts:52-188`):**
  1. `MAIN WORKSPACE`: Dashboard, All Projects, Analysis History
  2. `CURRENT PROJECT`: Project Overview, Requirement Workspace, Clarification Centre, Brief Studio
  3. `DOCUMENTS`: Document Studio, Template Gallery, Advanced PDF Editor, Export Centre, Version History
  4. `WORKSPACE`: Marketplace (`/app/marketplace`), My Freelancer Profile (`/app/profile`), Collaboration & Members (`/app/team`)
  5. `PREFERENCES`: Settings (`/app/settings`)
- **Missing:** No `"Messages"` / `"Conversations"` nav item in `WORKSPACE` (or `MAIN WORKSPACE`), no unread badge in `AppSidebar` or `AppShell` header.
- **Chat UI:** `MarketplaceChatPage.tsx` renders inside `AppShell activeSection="marketplace"` with a 2-column layout (message thread + snapshot/profile sidebar).

### Client Shell (`ClientShell` + `ClientSidebar` + `CLIENT_NAVIGATION_CONFIG`)
- **Sidebar Groups (`src/components/client/clientNavigationConfig.ts:39-120`):**
  1. `OVERVIEW`: Dashboard
  2. `HIRING & TALENT`: Freelancer Marketplace, My Opportunities, Create Opportunity, Applications, Shortlisted
  3. `COLLABORATION`: **Conversations** (`/client/conversations`), My Projects (`/client/projects`)
  4. `ACCOUNT`: Client Profile, Settings
- **Chat UI:** `ClientConversationsPage.tsx` renders inside `ClientShell activeSection="conversations"` with a 12-col split view (`lg:col-span-4` inbox list + `lg:col-span-8` active thread).
- **Existing Client Chat Entry Points:**
  - `ClientDashboardPage.tsx:514-563` ("Recent Conversations" widget + unread hint).
  - `ClientApplicationsPage.tsx:239-245` (`Chat (N)` button).
  - `ClientApplicationDetailPage.tsx:200-205,485-516` ("Open Conversation" + "Recent Messages" preview).
  - `ClientOpportunityDetailPage.tsx:289-293` (`Chat` button per applicant).
  - `ClientShortlistedPage.tsx:179-183` (`Message` button if `item.applicationId` exists).
  - `ClientFreelancerMarketplacePage.tsx:499-503` & `ClientFreelancerProfilePage.tsx:377-381` (`Message` / `Open Chat` when `existingApplicationId` exists).
  - `ClientProjectDetailPage.tsx:416-420` (`Open Chat` when `application.id` exists).

### Reusable UI & Utility Components
- **Shells & Sidebars:** `AppShell`, `AppSidebar`, `ClientShell`, `ClientSidebar` (both already support mobile drawer, collapsible desktop rail, header actions, user initials avatar badge, and neo-brutalist Cream/Haldi/Mor/Ink design tokens in `src/styles/tokens.css`).
- **Modals & Controls:** `ConfirmActionModal` (`src/components/client/ConfirmActionModal.tsx`), `PreferenceToggle` (`src/components/app/phase2/PreferenceToggle.tsx`), `SettingsSection`, `ClientStatusBadge`, `StatusPill`, `RequirementBadge`.
- **No dedicated global Avatar component, Dropdown menu component, Notification Drawer, or File Dropzone component exists** — currently `InputCollectionPanel.tsx` has a drag-and-drop file upload pattern and `AppShell`/`ClientShell` have inline initials avatars and profile dropdowns that can be extracted or mirrored cleanly without changing workspace layouts.

---

## 7. Reusable Infrastructure

1. **Authentication & JWT Verification:** `server/auth.ts` (`requireUser`, `requireClient`, `requireFreelancer`), `server/supabase.ts` (`verifySupabaseAccessToken`, `createSupabaseUserClient`), `src/lib/apiClientCore.ts` (`createAuthenticatedExecutor` with single-flight token refresh retry on 401), `src/context/AuthContext.tsx`.
2. **Supabase Client SDK:** `@supabase/supabase-js` `^2.120.0` is already installed on both client and server, providing `supabase.channel(...)` (Realtime Postgres Changes, Broadcast, Presence) and Storage signed URLs.
3. **Private Storage Transport & Validation:** `server/supabase.ts` (`uploadPrivateStorageObject`, `downloadPrivateStorageObject`, `createPrivateSignedUrl`, `deletePrivateStorageObjects`, `assertSafeStoragePath`, `sanitizeStorageFilename`).
4. **Resend Transactional Email:** `server/services/emailService.ts` (`validateEmailServiceConfig`, `Resend`, HTML escaping, error classification, test override hook).
5. **Project RBAC:** `server/services/workspaceService.ts` (`resolveProjectAccess`, `assertProjectAccess`) and PostgreSQL `SECURITY DEFINER` helpers (`can_read_project`, `can_edit_project`, `is_marketplace_application_participant`, `can_access_client_project`).
6. **AI & Intelligence Pipelines:** `server/routes/sources.ts` (`POST /message`, `POST /upload`, `enqueueSourcePipeline`), `server/reasoning/router.ts` (`resolveReasoningAdapter` for Sarvam/Ollama), `server/routes/analysis.ts` (`clarifications`, `requirements`), `server/routes/briefs.ts` (`brief_exports`).

---

## 8. Missing Functionality (Relative to Future Requirements)

| Requirement | Current Gap |
| :--- | :--- |
| **Unified Private Conversations** | Conversations only exist implicitly per `marketplace_application`. Cannot start direct/inquiry chats from `client_projects`, invitations, shortlisted freelancers, or discoverable freelancers without an application. |
| **Freelancer Messages Hub & Nav** | Missing `/app/messages` (or `/app/conversations`) route, sidebar item, inbox list, and unread count. |
| **Real-Time Transport** | No Supabase Realtime publication, no Realtime subscriptions, no Broadcast/Presence; relies on 5s polling. |
| **Presence & Typing Indicators** | Completely missing. |
| **Delivery & Read Receipts** | Only coarse `client_last_read_at` / `applicant_last_read_at` timestamps; no per-message delivery state (`sent`/`delivered`/`read`), no read-receipt display in UI, and freelancer unread counts are not computed/returned. |
| **Rich Message Interactions** | No replies (`reply_to_message_id`), message editing (`edited_at`, edit history), soft deletion (`deleted_at`), emoji reactions, or pinned messages. |
| **Conversation & Message Search** | No full-text or ILIKE search across conversations or messages. |
| **File, Image, Doc & Voice Attachments** | No chat attachments table, no voice recorder/audio MIME support in Storage, no signed-URL message attachment rendering. |
| **Archiving & Muting** | No per-participant `archived_at` or `muted_until` / `is_muted` state. |
| **Reconnection & Deduplication** | `MarketplaceChatPage` and `ClientConversationsPage` append sent messages naively and replace the full array on 5s poll; no `client_message_id` idempotency key or missed-message gap sync on WebSocket reconnect. |
| **In-App & Email Notifications** | No `notifications` table, no unread bell/badge in `AppShell`/`ClientShell`, no debounced Resend email notifications for offline recipients (respecting `client_profiles.contact_preferences_json`). |
| **BriefReady Intelligence Integration** | No 1-click import of chat messages/attachments to `source_documents`; no "Send clarification via chat" or reply linking in `ClarificationsPage`; no explicit requirement evidence extraction from chat; no "Share brief/export to chat" in `BriefStudioPage`; no explicit AI conversation summary. |

---

## 9. Duplicate or Conflicting Implementations

1. **Duplicate Chat API Surfaces:**
   - `server/routes/marketplace.ts:520-566` (`/api/marketplace/applications/:id/messages`) AND `server/routes/client.ts:2327-2431` (`/api/client/conversations/:applicationId/messages`) both read/write `marketplace_messages` and update `*_last_read_at`, with subtly different response shapes and different side-effects (only `client.ts` returns `linkedProjectId` and unread counts).
2. **Duplicate Marketplace Listing Creation Paths:**
   - `MarketplacePage.tsx:76-78,172-207` and `server/routes/marketplace.ts:121-205` still allow freelancers to create/edit listings inside `/app/marketplace`, duplicating `ClientCreateOpportunityPage.tsx` and `/api/client/opportunities` (`client.ts:568-774`). Because `marketplaceRouter` does not enforce `requireFreelancer` and `MarketplaceListingPage` has owner controls (`isOwner`), role boundaries in `/api/marketplace/*` are weaker than in `/api/client/*`.
3. **Disconnected Project Entities (`projects` vs `client_projects`):**
   - `projects` (`prj_...`, freelancer BriefReady workspace) and `client_projects` (`cprj_...`, client hiring workspace) have zero relational link. An accepted Marketplace application creates a `client_projects` row (`client.ts:1851-1872`), while freelancers manually create `projects` rows for BriefReady intelligence.
4. **SQLite / `cloudSync.ts` vs. Authoritative Postgres:**
   - `cloudSync.ts` (`hydrateMarketplaceFromCloud`, 5s TTL) mirrors `marketplace_messages` into local SQLite when `isCloudSyncEnabled()` is true (`!isPostgresAuthoritative()`). Using SQLite + `cloudSync.ts` for real-time messaging causes split-brain state, dropped deletes, and incompatibility with Supabase Realtime.

---

## 10. Authentication and Authorization Assessment

### How Identity & Roles Work Today
- **Frontend:** `supabaseClient.ts` uses `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` (PKCE). `AuthContext` -> `authSessionManager.ts:74-88,251-293` fetches canonical role from `public.profiles` (`id`, `role`, `account_status`). `RequireAuth` (`src/components/auth/RequireAuth.tsx:37-56`) enforces `allowedRoles={["freelancer"]}` or `["client"]`.
- **Database Role Integrity:** `public.profiles.role` (`'freelancer' | 'client'`) is protected by `trg_profiles_protect_fields` (`202612070001:51-85`), preventing authenticated users from mutating `role` or `account_status` via PostgREST. Only `POST /api/auth/complete-oauth-role` (`server/index.ts:208-282`) can flip a brand-new (<5 min, zero-activity) OAuth signup to `'client'` via `service_role`.
- **Backend:** `requireUser` (`server/auth.ts:70-96`) extracts the `Authorization: Bearer <jwt>` token and calls `verifySupabaseAccessToken(token)` (`server/supabase.ts:233-324`), which verifies the JWT with Supabase Auth and hydrates `id`, `role`, `displayName`, `accountStatus` from `public.profiles`.
  - **Important Caveat:** `verifiedTokenCache` (`server/supabase.ts:196-207,320`) caches verified tokens for up to **60 seconds**. Account suspension/deletion clears cache on `DELETE /api/auth/account`, but external suspensions could lag up to 60s.
  - **Important Caveat on `marketplaceRouter`:** `server/index.ts:483` mounts `marketplaceRouter` WITHOUT `requireFreelancer`, unlike `projectsRouter`/`workspacesRouter`. Any authenticated user (even a client) can hit `/api/marketplace/*` if they have the JWT.

### Server-Side Authorization Rules Required for Messaging
Never trust `senderId`, `recipientId`, `role`, `conversationId`, or `projectId` from the frontend:
- **Sender:** Always `req.user!.id` (API) and `sender_id = auth.uid()` (Postgres RLS).
- **Direct/Application/Project Conversation Participants:** Derived server-side from:
  1. `conversation_participants` table (`user_id = req.user!.id AND left_at IS NULL`), validated by backend when creating/resolving conversations:
     - *Application thread:* `applicant_id === userId || listing.owner_id === userId`.
     - *Client-Project thread:* `client_project.client_id === userId || client_project.freelancer_id === userId`.
     - *Direct inquiry thread:* Verified `client` <-> discoverable `freelancer` (`allow_client_view_profile = 1` or prior application/invitation/project relationship), preventing arbitrary cold-spam to private freelancers.
  2. **BriefReady Workspace Collaborator Access (for Intelligence Integration):** Reuse `assertProjectAccess(projectId, req.user!.id, res, "edit" | "read")` (`server/services/workspaceService.ts:392-434`). Note: team members (`editor`/`viewer` in a freelancer's `workspace`) must **not** automatically gain access to the freelancer's private 1:1 client conversations unless explicitly added or explicitly permitted; intelligence imports (`sources`, `clarifications`, `briefs`) must verify BOTH conversation participation AND `assertProjectAccess(..., "edit")`.

---

## 11. Supabase Realtime Readiness

- **Installed SDK:** `@supabase/supabase-js` `^2.120.0` is installed (`package.json:17`) and initialized in `src/lib/supabaseClient.ts:79-81`.
- **Gaps Identified:**
  1. **No `supabase_realtime` Publication:** None of the migrations in `supabase/migrations/` execute `ALTER PUBLICATION supabase_realtime ADD TABLE ...`. Without adding `messages`, `conversations`, `conversation_participants`, `message_reactions`, and `notifications` to `supabase_realtime`, `postgres_changes` events will not fire.
  2. **RLS & Realtime Interaction:** Supabase Realtime `postgres_changes` evaluates `SELECT` RLS policies for the authenticated JWT on each subscribed socket. Therefore, RLS policies on `messages` and `conversation_participants` **must be fast, recursion-free (`SECURITY DEFINER` predicates with indexed lookups)** and strictly scoped to `auth.uid()`.
  3. **Token Refresh on Realtime Socket:** `supabaseClient.ts` has `autoRefreshToken: true`, which updates Realtime's auth token automatically; however, explicit channel lifecycle management (unsubscribe on logout/unmount, `visibilitychange` + reconnect catch-up fetch via `GET .../messages?after=<lastCursor>`) is required to guarantee zero message loss.
  4. **Ephemeral Presence & Typing:** Use Supabase Realtime **Channels (`Presence` + `Broadcast`)** keyed by `conversation:<conversationId>` (or private authorization-checked broadcast), rather than writing typing/online status to PostgreSQL tables! This avoids DB write amplification and works seamlessly behind Render stateless deployments.
  5. **Vercel / Render Deployment Compatibility:** Backend runs on Express (Render) and frontend on Vite SPA (Vercel, `vercel.json`). Using Supabase Realtime directly from the browser via authenticated Supabase JWT avoids stateful WebSocket connections on Render/Vercel serverless, while Express handles validated mutations, Storage signing, AI intelligence, and Resend email triggers!

---

## 12. Storage and Attachment Readiness

- **Current Buckets (`202612070003_private_storage_buckets_and_policies.sql:5-42`):**
  - `briefready-originals`: private (`public = FALSE`), 25 MB limit, MIME allowlist: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `text/plain`, `image/png`, `image/jpeg`.
  - `briefready-generated`: private (`public = FALSE`), 50 MB limit, MIME allowlist: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `text/markdown`, `text/plain`, `application/json`.
- **Current Storage RLS (`202612070007:614-688`):**
  - Requires `array_length(storage.foldername(name), 1) >= 3`, traversal checks (`..`, `//`, `\`), and `(foldername[1] = auth.uid()::text OR can_read_project(foldername[2]))`.
- **Gaps for Chat Attachments & Voice Messages:**
  1. **Missing Bucket / MIME Types:** Voice messages (`audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg`, `audio/wav`) and modern images (`image/webp`) are **not** allowed in `briefready-originals`. Adding a dedicated private bucket **`briefready-chat`** (e.g., 25 MB limit, explicit allowlist of safe document/image/audio MIME types, explicitly **excluding** `text/html`, `image/svg+xml`, executables, JS) keeps chat media isolated from project evidence originals.
  2. **Participant-Scoped Signed URLs:** Both sender and recipient (and not only uploader) must be able to download/preview chat attachments. Rather than exposing raw Storage paths or long-lived URLs, the backend should authorize `is_conversation_participant(conversation_id, req.user!.id)` and mint short-lived (60–120s) signed URLs (`createPrivateSignedUrl` using `useAdmin: true` after strict app-level + DB-level participant check) or proxy with `Content-Disposition: attachment` / `X-Content-Type-Options: nosniff`.
  3. **Client-Side Staging:** `server/routes/marketplaceHelpers.ts` uses disk staging via `multer`. In stateless cloud deployments (`isPostgresAuthoritative()`), `multer.memoryStorage()` (with strict size/file-count caps) or temp dir cleanup is safer than local `MARKETPLACE_UPLOAD_DIR` persistence.

---

## 13. Marketplace Integration Points

1. **Opportunity Listing (`MarketplaceListingPage` / `ClientOpportunityDetailPage`):**
   - Applying creates/resolves an application-linked conversation (`context_type = 'application'`, `application_id`).
   - Listing owner clicking "Message" or "Chat" on an applicant opens the same canonical conversation (rather than creating duplicates).
2. **Freelancer Discovery (`ClientFreelancerMarketplacePage`, `ClientFreelancerProfilePage`) & Shortlist (`ClientShortlistedPage`):**
   - Currently shows "Message" *only* if `existingApplicationId` is present (`ClientFreelancerMarketplacePage.tsx:499`, `ClientShortlistedPage.tsx:179`).
   - With a generalized `conversations` model (`context_type = 'direct_inquiry'` or `'invitation'`), a client can initiate a pre-application inquiry conversation with an opt-in discoverable freelancer (`allow_client_view_profile = 1`) or linked to an `opportunity_invitations` record—without forcing the freelancer to submit a dummy application first.
3. **Applications (`ClientApplicationsPage`, `ClientApplicationDetailPage`, `MarketplacePage`):**
   - Display real-time unread counts on both Client and Freelancer sides.
   - Surface application status transitions (`submitted`, `changes_requested`, `accepted`, `declined`) as structured system event messages inside the conversation timeline.

---

## 14. Project Integration Points

1. **Bridging `client_projects` (`cprj_...`) and `projects` (`prj_...`):**
   - Currently disconnected (`client_projects` has `client_id`, `freelancer_id`, `listing_id`, `application_id`, while `projects` is freelancer-owned with `workspace_id`).
   - **Recommended Additive Link:** Add a nullable `linked_workspace_project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL` column on `client_projects` (or `client_project_id TEXT REFERENCES public.client_projects(id) ON DELETE SET NULL` on `projects` / `conversations`). When an application is accepted or a freelancer links an existing BriefReady workspace project to an assigned `client_project`, the conversation carries `client_project_id` and (for the assigned freelancer) `linked_project_id`.
2. **Client Project Detail (`ClientProjectDetailPage.tsx:416-420`):**
   - Already links to `/client/conversations/:applicationId` if `application` exists, but fails for manually created `client_projects` without an application! Linking `conversations.client_project_id` solves this cleanly.
3. **Freelancer Project Workspace (`AllProjectsPage.tsx`, `ProjectOverviewPage.tsx`, `WorkspacePage.tsx`):**
   - Freelancer needs access to project-linked conversations directly from `ProjectOverviewPage` / `WorkspacePage` and a dedicated **Messages** section in `AppSidebar` without redesigning the existing 3-panel `WorkspacePage` or sidebar structure.
   - Also surface `assignedClientProjects` (`GET /api/marketplace/assigned-projects`) or link them to `projects` so freelancers can see client-assigned engagements and jump straight to their chat.

---

## 15. BriefReady Intelligence Integration Points

All intelligence integrations **must remain explicit, user-triggered, auditable, and strictly authorized** (verified conversation participant + `assertProjectAccess(projectId, userId, res, "edit")`):

1. **Project Sources (`server/routes/sources.ts`):**
   - Reuse `POST /api/projects/:id/sources/message` and `upload` ingestion pipeline (`enqueueSourcePipeline`) via a dedicated backend bridge endpoint (e.g., `POST /api/projects/:id/sources/from-chat`).
   - Preserve provenance in `source_documents`: set `source_type = 'message'` (or attachment file type), `sender_name = <author display name>`, `source_label = "Chat: <conversation title> (<timestamp>)"`, and store provenance metadata (`conversation_id`, `message_ids[]`, `attachment_id`, `original_timestamps`) in a new nullable `metadata_json` column (or structured header + `raw_text`) so `evidence_units` retain exact message IDs, authors, and timestamps.
   - For chat file attachments, copy/stream from `briefready-chat` to `briefready-originals` under the project's storage namespace (`{project.owner_id}/{project.id}/{sourceId}/{filename}`) before calling `enqueueSourcePipeline` so existing project deletion & collaborator RLS work identically.
2. **Clarification Centre (`server/routes/analysis.ts:488-970`, `src/pages/app/ClarificationsPage.tsx`):**
   - Add `"Send to Client via Chat"` on clarification cards (`ClarificationsPage.tsx`): posts a structured message (`message_type = 'clarification_request'`, `metadata_json = { project_id, clarification_id, req_code, question_snapshot }`) into the linked conversation, sets `clarifications.workflow_status = 'sent'`, populates `sent_question_snapshot`, and logs a `clarification_revisions` entry.
   - When the client replies (either via a "Reply to Clarification" UI action quoting/referencing the clarification message or when the freelancer clicks "Link Client Reply to Clarification" on a client chat message), call the existing `PATCH /api/projects/:id/clarifications/:clarId` (`record_response: true`, `client_reply`, plus provenance `source_message_id`) so the freelancer can run `"Analyze Response"` (`POST .../analyze-response`) and `"Approve & Apply"` (`POST .../apply-proposal`) using the exact existing human-in-the-loop workflow.
3. **Requirement Workspace (`WorkspacePage.tsx`, `server/routes/analysis.ts`):**
   - Explicitly selected client messages (or bundles of messages) are imported into `source_documents` (`processing_status: 'Queued'`) or sent to a targeted evidence-extraction check—**never** auto-confirming requirements (`status = 'confirmed'`, `user_approved = 1`) and **never** silently overwriting existing `user_approved` / `manually_edited` requirements (reuse `confirm_replace_approved` and `requirement_revisions` guardrails in `server/reasoning/engine.ts` and `analysis.ts:285-385`).
4. **Brief Studio (`BriefStudioPage.tsx`, `server/routes/briefs.ts`):**
   - Add `"Share Brief / Export in Chat"` action: allows sharing an existing `brief_exports` record (or generating a fresh PDF/DOCX/MD snapshot) into the linked client conversation as a structured `brief_share` message (`metadata_json = { project_id, brief_id, export_id, version_number, format, filename }`).
   - **Security Note:** Copy the shared export artifact or grant scoped download authorization strictly for that `export_id` inside that conversation (do **not** expose all project internal drafts or unshared exports to the client!).
5. **AI Processing (`server/reasoning/router.ts`, `server/reasoning/sarvamAdapter.ts`, `ollamaAdapter.ts`):**
   - Explicitly triggered actions (`"Summarize Conversation"` or `"Extract New Requirements from Selected Messages"`) must resolve the adapter via `resolveReasoningAdapter(projectId)` (`server/reasoning/router.ts:116-131`), honoring the project's `online` (Sarvam) or `offline` (Ollama) configuration.
   - **Never** run automatic/background AI processing on private chats without explicit user action, **never** add third-party AI SDKs, and **never** prompt users for API keys in chat UI.

---

## 16. Proposed Messaging Architecture

```
+-----------------------------------------------------------------------------+
|                        FRONTEND (React + Vite SPA)                          |
|                                                                             |
|  Freelancer Shell (/app/messages, /app/messages/:id)                        |
|  Client Shell     (/client/conversations, /client/conversations/:id)        |
|    └── Shared Messaging Components (ThreadList, MessageStream, Composer,    |
|        AttachmentPicker, VoiceRecorder, SearchBar, PinnedBar,               |
|        IntelligenceActionMenu, NotificationBell)                            |
|                                                                             |
|  1. Initial Load / Mutations / Reconnect Catch-up ──▶ Express REST API      |
|  2. Live Events (INSERT/UPDATE/DELETE, Notifications) ◀─ Supabase Realtime  |
|     (postgres_changes scoped by auth.uid() RLS)                             |
|  3. Typing / Online Status ◀──▶ Supabase Realtime Presence & Broadcast      |
|     (ephemeral channel: conv:<conversation_id>)                             |
+-----------------------------------------------------------------------------+
               │                                           ▲
               ▼                                           │
+------------------------------+            +---------------------------------+
|   EXPRESS API (Render)       |            |  SUPABASE (Authoritative Cloud) |
|   /api/messages/*            |            |                                 |
|   - JWT verify (requireUser) |───────────▶|  1. PostgreSQL (Single Source   |
|   - Role & participant checks|            |     of Truth + Strict RLS +     |
|   - Idempotency (client_msg_id)           |     supabase_realtime pub)      |
|   - XSS / payload validation |            |  2. Private Storage             |
|   - Attachment MIME/magic    |───────────▶|     (briefready-chat bucket)    |
|   - Short-lived signed URLs  |            |  3. Auth (auth.users, profiles) |
|   - Intelligence Bridge      |            +---------------------------------+
|     (Sources/Clarif/Brief/AI)|
|   - Debounced Resend Emails  |───────────▶ Resend API
+------------------------------+
```

### Architectural Principles
1. **Single Unified Messaging Backend (`/api/conversations/*` / `/api/notifications/*`):** Consolidate client and freelancer messaging behind one role-aware, participant-verified REST surface (preserving backward-compatible routes or thin wrappers for `/api/marketplace/applications/:id/messages` and `/api/client/conversations*` until migration completes).
2. **PostgreSQL as Single Source of Truth:** Zero SQLite chat writes in production or Realtime; no `cloudSync.ts` syncing for new messaging tables.
3. **Hybrid Realtime + REST:**
   - **Writes** go through Express REST (`POST /api/conversations/:id/messages`) so server-side validation, idempotency (`client_message_id`), attachment verification, rate limiting, activity hooks, and debounced Resend notifications are strictly enforced.
   - **Reads / Live Updates** combine REST cursor-paginated history (`?before=<cursor>&limit=50`, `?after=<cursor>` on reconnect) with Supabase Realtime `postgres_changes` for instant UI updates without polling.
   - **Presence & Typing** run solely over Supabase Realtime Presence/Broadcast channels (`conv:<conversationId>`), zero DB writes.

---

## 17. Proposed Database Schema and RLS Strategy

All new tables live in `public` in Supabase PostgreSQL (with matching test schema compatibility if needed), `REVOKE ALL FROM PUBLIC, anon`, `GRANT` to `authenticated` / `service_role`, and `ENABLE ROW LEVEL SECURITY`.

### Core Tables
1. **`conversations`**:
   - `id TEXT PRIMARY KEY` (`conv_<uuid>`)
   - `context_type TEXT NOT NULL CHECK (context_type IN ('application', 'client_project', 'direct_inquiry', 'invitation'))`
   - `listing_id TEXT REFERENCES public.marketplace_listings(id) ON DELETE SET NULL`
   - `application_id TEXT UNIQUE REFERENCES public.marketplace_applications(id) ON DELETE CASCADE`
   - `client_project_id TEXT UNIQUE REFERENCES public.client_projects(id) ON DELETE SET NULL`
   - `workspace_project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL` *(optional freelancer-side BriefReady project link)*
   - `client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `freelancer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `title TEXT NOT NULL DEFAULT ''`
   - `last_message_id TEXT`, `last_message_preview TEXT`, `last_message_at TIMESTAMPTZ`, `last_sender_id UUID`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Partial unique index on `(client_id, freelancer_id) WHERE context_type = 'direct_inquiry'` to prevent duplicate direct threads.

2. **`conversation_participants`**:
   - `id TEXT PRIMARY KEY` (`cpart_<uuid>`)
   - `conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE`
   - `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `role TEXT NOT NULL CHECK (role IN ('client', 'freelancer'))`
   - `last_delivered_at TIMESTAMPTZ`
   - `last_read_at TIMESTAMPTZ`
   - `last_read_message_id TEXT`
   - `unread_count INTEGER NOT NULL DEFAULT 0` *(maintained atomically on insert/read or derived reliably)*
   - `archived_at TIMESTAMPTZ`
   - `muted_until TIMESTAMPTZ`
   - `is_muted BOOLEAN NOT NULL DEFAULT FALSE`
   - `last_notified_at TIMESTAMPTZ` *(for email notification debouncing)*
   - `joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `UNIQUE (conversation_id, user_id)`

3. **`messages`**:
   - `id TEXT PRIMARY KEY` (`msg_<uuid>`)
   - `conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE`
   - `sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `client_message_id TEXT` *(nullable idempotency key; `UNIQUE (conversation_id, sender_id, client_message_id) WHERE client_message_id IS NOT NULL`)*
   - `message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'system', 'clarification_request', 'clarification_reply', 'brief_share', 'voice', 'attachment'))`
   - `body TEXT NOT NULL DEFAULT ''` *(max 5000 chars)*
   - `reply_to_message_id TEXT REFERENCES public.messages(id) ON DELETE SET NULL`
   - `metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb` *(stores `clarification_id`, `project_id`, `export_id`, `system_event`, etc.)*
   - `is_pinned BOOLEAN NOT NULL DEFAULT FALSE`, `pinned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL`, `pinned_at TIMESTAMPTZ`
   - `edited_at TIMESTAMPTZ`, `deleted_at TIMESTAMPTZ`, `deleted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Indexes: `(conversation_id, created_at DESC)`, GIN index on `to_tsvector('english', body)` for search, partial index on `(conversation_id) WHERE is_pinned = TRUE AND deleted_at IS NULL`.

4. **`message_attachments`**:
   - `id TEXT PRIMARY KEY` (`matt_<uuid>`)
   - `message_id TEXT NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE`
   - `conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE`
   - `uploader_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `original_name TEXT NOT NULL`, `mime_type TEXT NOT NULL`, `file_size INTEGER NOT NULL`
   - `attachment_kind TEXT NOT NULL CHECK (attachment_kind IN ('image', 'document', 'voice'))`
   - `duration_ms INTEGER` *(for voice notes)*
   - `storage_bucket TEXT NOT NULL DEFAULT 'briefready-chat'`, `storage_object_path TEXT NOT NULL`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

5. **`message_reactions`**:
   - `id TEXT PRIMARY KEY` (`mrx_<uuid>`)
   - `message_id TEXT NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE`
   - `conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE`
   - `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `emoji TEXT NOT NULL` *(validated allowlist / bounded length <= 16)*
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `UNIQUE (message_id, user_id, emoji)`

6. **`notifications`**:
   - `id TEXT PRIMARY KEY` (`ntf_<uuid>`)
   - `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `type TEXT NOT NULL CHECK (type IN ('new_message', 'application_status', 'clarification_request', 'brief_shared', 'invitation'))`
   - `title TEXT NOT NULL`, `body TEXT NOT NULL DEFAULT ''`
   - `conversation_id TEXT REFERENCES public.conversations(id) ON DELETE CASCADE`
   - `message_id TEXT REFERENCES public.messages(id) ON DELETE CASCADE`
   - `link_path TEXT NOT NULL DEFAULT ''`
   - `read_at TIMESTAMPTZ`, `emailed_at TIMESTAMPTZ`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Index: `(user_id, read_at, created_at DESC)`.

### RLS Strategy
- Helper `SECURITY DEFINER` predicate `public.is_conversation_participant(p_conversation_id TEXT)` checking `EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = p_conversation_id AND cp.user_id = auth.uid())` (with `SET search_path = pg_catalog, public`, `STABLE`).
- `conversations`: `SELECT` where `public.is_conversation_participant(id)`. Creation/mutation controlled by backend Express (using `service_role` or verified checks) to prevent users from forging arbitrary conversations.
- `conversation_participants`: `SELECT` where `public.is_conversation_participant(conversation_id)`; `UPDATE` limited to own row (`user_id = auth.uid()`) for read/archive/mute preferences (and protected trigger or column grants so users cannot alter `role`, `conversation_id`, or `user_id`).
- `messages`: `SELECT` where `public.is_conversation_participant(conversation_id)`; `INSERT` where `sender_id = auth.uid() AND public.is_conversation_participant(conversation_id)`; `UPDATE` scoped to `sender_id = auth.uid()` (edit/soft-delete) or participant pin toggle via backend.
- `message_attachments` / `message_reactions`: `SELECT` where `public.is_conversation_participant(conversation_id)`; mutations enforced via participant + owner checks.
- `notifications`: `SELECT` and `UPDATE` (`read_at`) strictly where `user_id = auth.uid()`.
- **Realtime Publication:** `ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations, public.conversation_participants, public.messages, public.message_reactions, public.notifications;`
- **Backfill Strategy:** Migrate existing `marketplace_applications` (plus `marketplace_messages`) idempotently into `conversations` (with `application_id`), `conversation_participants` (preserving `client_last_read_at` and `applicant_last_read_at`), and `messages` (preserving original `id`, `sender_id`, `body`, `created_at`). Keep `marketplace_messages` read-only or synced during transition before deprecation.

---

## 18. Security and Reliability Risks & Mitigations

| Risk | Vector / Current Weakness | Required Prevention Mechanism |
| :--- | :--- | :--- |
| **Unauthorized conversation access & IDOR** | Client supplies `:applicationId` or `:conversationId`; currently `marketplaceRouter` lacks role enforcement (`requireFreelancer`) and uses inconsistent 403/404 handling. | Enforce `conversation_participants` membership server-side on every endpoint **and** via Postgres `is_conversation_participant()` RLS; return uniform `404` for unauthorized IDs to avoid enumeration. |
| **Cross-user / cross-project leakage** | Freelancer workspace team members (`editors`/`viewers`) have access to `projects` (`prj_...`). If a chat is attached to a project, team members could inadvertently read private client DMs, or clients could access internal freelancer drafts. | Strictly separate **Conversation Membership** (`client_id`, `freelancer_id`) from **Workspace Project Access** (`workspace_members`). Clients NEVER get `can_read_project()` access; they only see explicitly shared `brief_share` snapshots/exports. Team members NEVER see freelancer 1:1 chats unless explicitly made participants. |
| **Impersonation / Role Spoofing** | Frontend sending `senderId` or `senderRole` or `accountType`. | Ignore client-supplied sender/role fields; derive `sender_id = req.user!.id` and `role = req.user!.role` strictly from `verifySupabaseAccessToken` + `public.profiles`. |
| **Unauthorized Realtime subscriptions** | Subscribing to unfiltered `messages` channel or forging client-side `Broadcast` channels. | Enable strict RLS on all Realtime-published tables (`postgres_changes` filters by `auth.uid()` server-side in Supabase Realtime); validate channel participation before subscribing; never trust `Broadcast` payloads for persisted state. |
| **Public attachment exposure & Malicious uploads** | Guessing file paths, uploading `.html`/`.svg`/`.exe` with spoofed MIME types, or rendering active content inline. | Use private bucket `briefready-chat`; validate **both** extension, MIME type, and file magic bytes; block SVG/HTML/scripts; serve via short-lived (60–120s) signed URLs or download proxy with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. |
| **Stored XSS** | Malicious scripts in `body`, filenames, `displayName`, or `metadata_json` rendered via `dangerouslySetInnerHTML` or unsafe `href` (`javascript:`). | Render all message text as React text nodes (never `dangerouslySetInnerHTML`); sanitize/validate URLs (`safeHttpUrl` allowing only `http:`/`https:`); escape HTML in Resend email templates (`escapeHtml`). |
| **Duplicate conversations** | Clicking "Message" from Shortlisted, Opportunity, Freelancer Profile, and Project Detail could create multiple threads for the same context. | Enforce DB `UNIQUE` constraints (`application_id UNIQUE`, `client_project_id UNIQUE`, partial unique `(client_id, freelancer_id) WHERE context_type = 'direct_inquiry'`) and use idempotent `POST /api/conversations/resolve` upsert logic. |
| **Duplicate messages & Reconnection loss** | Double-click send, retry on network blip, or WebSocket disconnect while offline drops/duplicates messages (`MarketplaceChatPage` currently does `[...old, message]`). | Require `client_message_id` (UUID v4) per outbound message with DB unique index `(conversation_id, sender_id, client_message_id)`; deduplicate incoming Realtime events by `msg.id` / `client_message_id`; run catch-up fetch (`after=<lastCreatedAt>`) on Realtime `SUBSCRIBED` / `online` / `visibilitychange`. |
| **Race conditions (Read / Unread)** | Out-of-order `markRead` calls or `cloudSync.ts` overwriting newer Postgres rows. | Advance `last_read_at` monotonically (`GREATEST(last_read_at, $now)`); remove `cloudSync` from messaging; recompute unread counts atomically in Postgres. |
| **Notification duplication & Email spam** | Sending a Resend email for every rapid chat message. | Debounce offline email notifications (e.g., send only if recipient is offline in Presence AND `last_notified_at` is older than 5–10 minutes AND recipient preferences allow email) + record `notifications.emailed_at` atomically. |
| **Excessive DB polling** | Current 5s `setInterval` polls across `ClientConversationsPage` and `MarketplaceChatPage` multiply DB load. | Replace 5s polling with Supabase Realtime + event-driven reconnect catch-up. |
| **Unauthorized AI processing of private chats** | Running Sarvam/Ollama implicitly on private conversations. | AI summarization/extraction must ONLY run on explicit user action, scoped strictly to selected message IDs, authorized via `assertProjectAccess(projectId, userId, res, "edit")`, using the project's configured Sarvam/Ollama adapter. |

---

## 19. Recommended Phase-Wise Implementation Plan

### Phase 1: Authoritative Messaging Schema, RLS & Backfill Migration
- Create forward-only Supabase migration (`supabase/migrations/202612120001_messaging_core_and_rls.sql`):
  - Create `conversations`, `conversation_participants`, `messages`, `message_attachments`, `message_reactions`, `notifications`.
  - Add nullable `client_projects.linked_workspace_project_id` and `source_documents.provenance_json` (additive only).
  - Create `briefready-chat` private Storage bucket (25 MB, images + docs + audio MIME allowlist, no SVG/HTML).
  - Implement recursion-free `SECURITY DEFINER` predicates (`is_conversation_participant`) and strict RLS.
  - Enable `supabase_realtime` publication on messaging tables.
  - Idempotently backfill existing `marketplace_applications` and `marketplace_messages` into the new tables.

### Phase 2: Unified Backend Messaging, Attachments & Notifications API
- Add `server/routes/conversations.ts` and `server/routes/notifications.ts` (mounted at `/api/conversations` and `/api/notifications`):
  - `POST /api/conversations/resolve` (idempotent create/get for `application`, `client_project`, `direct_inquiry`, `invitation`).
  - `GET /api/conversations` (inbox with unread counts, search, archived filter, cursor pagination).
  - `GET /api/conversations/:id/messages` (cursor pagination `?before=`, `?after=`, `?q=`), `POST /api/conversations/:id/messages` (with `client_message_id` idempotency + attachments).
  - `PATCH /api/conversations/:id/messages/:msgId` (edit / soft-delete / pin), `POST .../reactions` (toggle), `POST .../read` (monotonic read cursor), `PATCH /api/conversations/:id/preferences` (archive / mute).
  - `GET /api/conversations/:id/attachments/:attId/signed-url` (participant-verified short-lived URL).
  - `GET /api/notifications`, `POST /api/notifications/read`.
  - Extend `server/services/emailService.ts` with debounced offline new-message notification emails (`sendChatNotificationEmail`).
  - Keep `/api/marketplace/applications/:id/messages` and `/api/client/conversations*` working via shared service layer or thin deprecation-safe adapters so zero existing tests/flows break.

### Phase 3: Frontend Real-Time Messaging UI & Shell Integration
- Create shared messaging hook (`src/hooks/useRealtimeChat.ts`) handling Supabase Realtime `postgres_changes`, Presence (online/typing), reconnect gap-sync, and deduplication.
- Build shared neo-brutalist UI components (`src/components/messaging/*`) reused identically inside both `AppShell` and `ClientShell`.
- **Freelancer Integration:** Add `"Messages"` item (`activeSection="messages"`) to `navigationConfig.ts` (`/app/messages` and `/app/messages/:id`), add unread badge + `NotificationBell` in `AppShell` / `AppSidebar` without altering sidebar layout. Redirect `/app/marketplace/chat/:id` cleanly or render unified thread view.
- **Client Integration:** Upgrade `ClientConversationsPage.tsx` (`/client/conversations`, `/client/conversations/:id`) to use the shared real-time components, search, attachments, voice notes, reactions, replies, archiving, and add `NotificationBell` to `ClientShell` / `ClientSidebar`.
- Wire "Message" buttons on `ClientShortlistedPage`, `ClientFreelancerMarketplacePage`, `ClientFreelancerProfilePage`, `ClientProjectDetailPage`, and `MarketplaceListingPage` to resolve/open conversations seamlessly.

### Phase 4: BriefReady Intelligence & Project Lifecycle Integration
- Add `server/routes/chatIntelligence.ts` (mounted under `/api/projects/:id/chat-bridge`):
  - `POST /import-sources`: converts selected `messages` & `message_attachments` into `source_documents` (`enqueueSourcePipeline`) preserving `message_id`, author, and timestamp provenance.
  - `POST /send-clarification`: dispatches a clarification question from `ClarificationsPage` into the linked conversation and transitions `workflow_status` to `'sent'`.
  - `POST /link-clarification-reply`: attaches a client's message reply to `clarifications.client_reply` (`record_response: true`).
  - `POST /share-brief`: shares a selected `brief_exports` artifact into the linked conversation (`brief_share`) with scoped client download authorization.
  - `POST /summarize` & `POST /extract-requirements`: runs explicitly via `resolveReasoningAdapter(projectId)` (Sarvam/Ollama) on selected message IDs, staging candidate requirements as unconfirmed (`unclear`) without overwriting approved requirements.
- Integrate triggers cleanly into `ClarificationsPage.tsx`, `BriefStudioPage.tsx`, `WorkspacePage.tsx`, and the chat thread contextual drawer.

### Phase 5: Security Hardening, Account Deletion & Automated Verification
- Update `DELETE /api/auth/account` (`server/index.ts:285-477`) and `deleteUserFromCloud` (`server/cloudSync.ts`) to clean up `briefready-chat` Storage objects and new messaging rows.
- Add comprehensive integration & security tests (IDOR, cross-role isolation, RLS verification, XSS sanitization, idempotent `client_message_id`, signed URL expiry, intelligence RBAC, Playwright/API E2E checks).

---

## 20. Explicit List of Files That May Require Modification During Subsequent Phases

*(No files in this list were modified during Phase 0.)*

### New Files Anticipated
- `supabase/migrations/202612120001_messaging_core_and_rls.sql` *(and corresponding `server/migrations/` parity only if offline SQLite test mode requires it)*
- `server/services/messagingService.ts`
- `server/routes/conversations.ts`
- `server/routes/notifications.ts`
- `server/routes/chatIntelligence.ts`
- `src/hooks/useRealtimeChat.ts`
- `src/hooks/useNotifications.ts`
- `src/components/messaging/*` (ConversationList, ChatThread, MessageBubble, MessageComposer, VoiceRecorder, AttachmentPreview, NotificationBell, ChatIntelligenceDrawer)
- `src/pages/app/MessagesPage.tsx` (Freelancer inbox + thread page)
- `server/messaging.test.ts`

### Existing Files Anticipated for Modification
- `server/index.ts` — Mount `/api/conversations`, `/api/notifications`, `/api/projects/:id/chat-bridge`; update `DELETE /api/auth/account` cleanup for `briefready-chat` Storage objects.
- `server/supabase.ts` — Add `BUCKET_CHAT = "briefready-chat"` and MIME/size limits + path builder.
- `server/services/emailService.ts` — Add `sendChatNotificationEmail` template and debounced sender.
- `server/routes/marketplace.ts` & `server/routes/client.ts` — Bridge/delegate legacy `/applications/:id/messages` and `/client/conversations*` handlers to `messagingService.ts`, and expose `linkedWorkspaceProjectId` / direct-inquiry conversation links.
- `server/routes/sources.ts` & `server/routes/briefs.ts` — Allow authorized client download of explicitly `brief_share`-linked export IDs and provenance-tagged message ingestion.
- `server/cloudSync.ts` — Update `deleteUserFromCloud` cleanup (do **not** add messaging tables to `MARKETPLACE_SPECS`).
- `src/App.tsx` — Add `/app/messages` and `/app/messages/:id` routes inside `RequireAuth allowedRoles={["freelancer"]}`.
- `src/components/app/navigationConfig.ts` & `src/components/app/AppSidebar.tsx` & `src/components/app/AppShell.tsx` — Add `"Messages"` nav item + unread badge + `NotificationBell`.
- `src/components/client/ClientSidebar.tsx` & `src/components/client/ClientShell.tsx` — Add unread badge on `"Conversations"` + `NotificationBell`.
- `src/pages/app/MarketplaceChatPage.tsx` — Wrap/delegate to unified `MessagesPage` or redirect cleanly.
- `src/pages/client/ClientConversationsPage.tsx` — Upgrade to shared real-time messaging components.
- `src/pages/client/{ClientShortlistedPage,ClientFreelancerMarketplacePage,ClientFreelancerProfilePage,ClientProjectDetailPage}.tsx` — Wire pre-application direct inquiry and project-linked chat buttons.
- `src/pages/app/{ClarificationsPage,BriefStudioPage,WorkspacePage,ProjectOverviewPage}.tsx` — Add BriefReady intelligence <-> chat triggers.
- `src/lib/api.ts` — Add typed client API functions for `/api/conversations/*`, `/api/notifications/*`, and `/api/projects/:id/chat-bridge/*`.

---

## Blockers & Prerequisites Identified Before Phase 1
1. **Supabase Realtime & Storage Bucket Provisioning:** Production Supabase project (`pepwlefcuawgxoxdmlyo`) must have `supabase_realtime` enabled and the migration creating `briefready-chat` applied via explicit approval before frontend Realtime/voice/attachment features can work end-to-end.
2. **Legacy Marketplace Freelancer Listing Overlap:** Decide in Phase 1 whether freelancers should still be permitted to create listings in `/app/marketplace` (`MarketplacePage.tsx`) or whether `marketplaceRouter` should restrict listing creation to clients while keeping application/chat endpoints intact.
3. **Production Deployment Verification:** Confirm `SUPABASE_URL`, `VITE_SUPABASE_URL`, `DATABASE_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `APP_BASE_URL` are populated in target environments before testing email notifications and Realtime.
