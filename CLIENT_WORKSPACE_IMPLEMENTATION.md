# Client Workspace and Freelancer Navigation Implementation

This document describes the Client Workspace implemented on the `main` branch, along with the role-aware authentication updates and the Freelancer workspace navigation updates (`My Freelancer Profile` promotion and account menu alignment).

## Product behavior

### Dual-role authentication and route isolation

- BriefReady supports two database-authoritative roles on `public.profiles`: `freelancer` and `client`.
- On `/signup` (and `/client/signup`), new users can choose **Freelancer** or **Client**. Email signups pass `signup_role` in user metadata for the `handle_new_freelancer_user` trigger; Google and GitHub OAuth signups complete new client role assignment through `POST /api/auth/complete-oauth-role` only for brand-new accounts with no prior activity. Existing users retain their database role.
- `RequireAuth` enforces `allowedRoles` on the frontend: `/app/*` is restricted to `freelancer` accounts and `/client/*` is restricted to `client` accounts, redirecting across workspaces cleanly.
- Express middleware (`requireUser`, `requireFreelancer`, `requireClient`) enforces role access on `/api/projects*`, `/api/analysis/history`, and `/api/client/*`.

### Client Dashboard and Opportunity Management

- Clients land on `/client/dashboard`, showing database-backed counts (total, active, draft, paused, and closed opportunities, applications received, pending review, shortlisted freelancers, active projects, and unread conversations), recommended next actions, recent applications, active opportunities, active projects, and recent conversations.
- Clients manage project briefs in `/client/opportunities`, `/client/opportunities/new`, `/client/opportunities/:id`, and `/client/opportunities/:id/edit`, reusing `marketplace_listings` and `marketplace_attachments`.
- Opportunities support `draft`, `open`, `paused`, and `closed` lifecycle states (`open` maps to `status = 'open'` for freelancer visibility; `draft`, `paused`, and `closed` map to `status = 'closed'` so they stay hidden from freelancers), structured budget/category/deadline/experience/work-mode fields, and up to 5 validated attachments (`.pdf`, `.docx`, `.txt`, `.png`, `.jpg`, `.jpeg`, 10 MB max each). Drafts with zero applications can be deleted safely.

### Freelancer Discovery Marketplace and Privacy

- Clients discover talent in `/client/marketplace` and inspect profiles in `/client/freelancers/:id`.
- Discovery returns only freelancer accounts (`account_role = 'freelancer'`) with `allow_client_view_profile = 1`, supporting search and filtering by keyword, skill, specialization, experience, availability, location, and shared BriefReady projects.
- Shared BriefReady projects appear only when `show_briefready_projects = 1`. No fabricated ratings, reviews, earnings, completed job counts, or verification badges are displayed.
- Clients can shortlist freelancers (`/client/shortlisted`), open private chat when an application already exists, or invite freelancers to open opportunities (`POST /api/client/freelancers/:id/invite`).

### Application Review, Projects, Conversations, and Client Profile

- `/client/applications` and `/client/applications/:id` provide a client evaluation inbox (`all`, `pending`, `shortlisted`, `changes_requested`, `accepted`, `declined`) with matched skills, permitted profile details, status history, and confirmation dialogs.
- Server-side state guards block invalid transitions (`declined` applications cannot be reopened or shortlisted; `accepted` applications cannot revert). Accepting an application creates a linked `client_projects` record in `pending_start` status.
- `/client/projects` and `/client/projects/:id` manage client-owned projects across `pending_start`, `active`, `on_hold`, `completed`, and `cancelled` states with chronological `client_project_activity` updates. Assigned freelancers can view their assigned client projects and post progress updates via `/api/marketplace/assigned-projects*`.
- `/client/conversations` reuses `marketplace_applications` and `marketplace_messages` with `client_last_read_at` unread counts and 5-second polling.
- `/client/profile` and `/client/settings` manage organization/client details (`client_profiles`), Supabase display settings, password updates, and full account deletion without allowing role self-modification.

### Freelancer Workspace Navigation & Account Menu Updates

- **My Freelancer Profile** is now a top-level item under `WORKSPACE` in the Freelancer sidebar at `/app/profile` (reusing `MarketplaceProfilePage`), positioned between **Marketplace** and **Collaboration & Members**.
- Marketplace (`/app/marketplace`) no longer includes the **My profile** button or profile hierarchy in its header, keeping Marketplace focused on opportunity discovery, listings, and applications. `/app/marketplace/profile` redirects to `/app/profile` for backward compatibility.
- The Freelancer top-right header in `AppShell.tsx` now matches `ClientShell.tsx` with a `FREELANCER ACCOUNT` badge and an account dropdown containing **Freelancer Profile** (`/app/profile`), **Account Settings** (`/app/settings`), **Sign Out**, and **Exit to Marketing Website**.

## Main implementation areas

### Frontend

- `src/components/client/clientNavigationConfig.ts`, `ClientSidebar.tsx`, `ClientShell.tsx`, `ClientStatusBadge.tsx`, `ConfirmActionModal.tsx`, `OpportunityForm.tsx` — Client workspace navigation, layout shell, status badges, confirmation modal, and opportunity form.
- `src/pages/client/ClientDashboardPage.tsx` — Client dashboard with live metrics, recent applications, opportunities, projects, and conversations.
- `src/pages/client/ClientOpportunitiesPage.tsx`, `ClientCreateOpportunityPage.tsx`, `ClientOpportunityDetailPage.tsx` — Opportunity listing, creation/editing, attachment management, and lifecycle controls.
- `src/pages/client/ClientFreelancerMarketplacePage.tsx`, `ClientFreelancerProfilePage.tsx`, `ClientShortlistedPage.tsx` — Freelancer discovery, privacy-aware profile viewer, invitations, and shortlist management.
- `src/pages/client/ClientApplicationsPage.tsx`, `ClientApplicationDetailPage.tsx` — Application review inbox and evaluation detail workspace.
- `src/pages/client/ClientConversationsPage.tsx` — Client applicant inbox and live-polled messaging threads.
- `src/pages/client/ClientProjectsPage.tsx`, `ClientProjectDetailPage.tsx` — Client project portfolio, lifecycle management, and activity timeline.
- `src/pages/client/ClientProfilePage.tsx`, `ClientSettingsPage.tsx` — Client organization profile and account settings.
- `src/components/app/navigationConfig.ts`, `src/components/app/AppShell.tsx`, `src/pages/app/MarketplacePage.tsx`, `src/pages/app/MarketplaceProfilePage.tsx` — Top-level `My Freelancer Profile` navigation, Marketplace cleanup, and Freelancer account menu parity.
- `src/App.tsx`, `src/components/auth/RequireAuth.tsx`, `src/pages/auth/AuthPage.tsx`, `src/pages/auth/AuthCallbackPage.tsx`, `src/lib/authSessionManager.ts`, `src/lib/routeGuardHelpers.ts`, `src/lib/supabaseAuth.ts`, `src/lib/api.ts`, `src/data/appTypes.ts` — Dual-role routing, auth state hydration, OAuth role completion, and Client API client.

### Backend and persistence

- `server/routes/client.ts` — Authenticated, client-role-enforced REST API for dashboard, opportunities, attachments, freelancer discovery/invitations, shortlisting, application evaluation, client projects, conversations, and client profiles.
- `server/routes/marketplaceHelpers.ts` — Shared Marketplace/Client serialization, Multer MIME/extension upload validation, URL sanitization, and `profileForClient` privacy redaction.
- `server/routes/marketplace.ts` — Transition guards, `lifecycle_status` filtering, read-timestamp tracking, and freelancer endpoints for assigned client projects and invitations.
- `server/auth.ts`, `server/supabase.ts`, `server/index.ts` — Dual-role token verification, `requireClient`/`requireFreelancer` guards, `/api/auth/complete-oauth-role`, and expanded `DELETE /api/auth/account` cleanup.
- `server/cloudSync.ts` — Cloud Postgres schema/sync support and targeted deletion helpers for all client and extended marketplace tables.
- `server/migrations/013_client_workspace.sql` — Additive SQLite migration for Client Workspace tables and columns.
- `supabase/migrations/202612070006_client_workspace_schema_and_rls.sql` — Applied PostgreSQL migration enabling dual-role profiles, trigger updates, new client tables, and strict RLS policies.
- `server/client-workspace.test.ts` & `server/sidebar.test.ts` — End-to-end Client Workspace/RLS suite and updated Freelancer sidebar navigation test.

Local persistence runs in SQLite, cloud synchronization mirrors to Supabase PostgreSQL when `DATABASE_URL` is configured, and private attachments use Supabase Storage (`briefready-originals`).

## Technology used

- React 19, TypeScript, Vite 6, Tailwind CSS, React Router DOM 7, and Lucide React for the UI.
- Express 5, Multer, and `node:sqlite` on the API server.
- Supabase Auth (PKCE), PostgreSQL with Row Level Security (`pg`), and private Supabase Storage buckets.
- Node's built-in test runner via `tsx` for backend, auth, and RLS integration tests.

## Checks run

- `npx tsx server/scripts/apply-supabase-migrations.ts` — applied `202612070006_client_workspace_schema_and_rls.sql` cleanly.
- `npx tsc --noEmit` — passed (exit `0`).
- `npm run build` — passed (exit `0`, 2,190 modules transformed).
- `npx tsx --test server/client-workspace.test.ts` — passed (`1/1`).
- `npx tsx --test server/sidebar.test.ts` — passed (`1/1`).
- `npx tsx --test server/marketplace.test.ts` — passed (`1/1`).
- `npx tsx --test server/post-merge-audit.test.ts` — passed (`5/5`).
- `npx tsx --test server/auth-phase1.test.ts` (`3/3`), `server/auth-context.test.ts` (`5/5`), `server/auth-ui.test.ts` (`4/4`), `server/frontend-auth-foundation.test.ts` (`5/5`), `server/phase2-routes-and-api.test.ts` (`4/4`), `server/cloudSync.test.ts` (`1/1`), `server/supabase.test.ts` (`1/1`), and `server/clarifications.test.ts` (`1/1`) — all passed after Client Workspace implementation.

## Not included

- Payment processing, escrow, milestone payouts, or invoicing.
- Email/push notification delivery and WebSocket/Realtime chat subscriptions (chat uses 5-second polling).
- Freelancer-side UI panel on `/app/marketplace` for viewing `GET /api/marketplace/invitations` and `GET /api/marketplace/assigned-projects`.
- Automated browser UI click-through tests for the new React pages and third-party Google/GitHub OAuth consent screens.
