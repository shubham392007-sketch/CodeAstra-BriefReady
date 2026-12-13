# BriefReady — Round 2 Master Technical Documentation

**Repository:** `e:\Projects\BriefReady`  
**Document Purpose:** Complete, evidence-backed technical resource package for preparing the **BriefReady Round 2 Technical Project Report (PDF)**.  
**Inspection Policy:** Strictly read-only inspection of the repository, SQLite/Supabase schemas, test suite, and running application (`http://localhost:5173` + Express API on port `4000`). No source code, database schemas, migrations, environment variables, or project data were modified.

---

## Verification & Implementation Status Legend

Throughout this document, every capability is explicitly classified using the following verification labels:

- **Implemented and verified**: Code inspected and runtime behavior verified via live application execution, browser inspection, or executed automated checks in this session.
- **Implemented, runtime verification incomplete**: Code and/or test suites exist and were inspected in the repository, but end-to-end runtime execution (e.g., populated Client hiring workflows, live external Sarvam/Ollama inference, or Supabase Admin integration tests) was not executed during this read-only audit.
- **Partially implemented**: Backend endpoints or UI shells exist, but end-to-end user-facing integration is incomplete.
- **Planned / Round 3 scope**: Stubbed, mocked, or explicitly deferred to Round 3 (e.g., native Document Studio, Template Gallery editing, Advanced PDF Editor).

---

## 1. Executive Project Overview

**BriefReady** is a two-sided freelancer–client collaboration platform coupled with an evidence-grounded AI Requirement Intelligence Engine. Unlike generic AI chatbots or standalone document generators, BriefReady bridges the pre-project hiring workflow (Client Workspace and Freelancer Marketplace) with a structured requirement-engineering studio designed to turn fragmented client communications into verifiable, auditable project briefs.

At the core of the platform is a non-negotiable engineering rule enforced across system prompts, deterministic validation guards, database schemas, and UI workflows:

> **"Extract what is stated. Expose what is uncertain. Never invent what is missing."**

In Round 2, BriefReady operates as a full-stack web application consisting of:
1. **A Dual-Role SaaS Platform (React 19 + TypeScript + Vite 6 + Tailwind CSS)** separating role-protected **Freelancer Workspace** (`/app/*`) and **Client Workspace** (`/client/*`) routes, bridged by a shared **Marketplace** (`/app/marketplace`, `/client/marketplace`).
2. **An Express 5 + Node.js API Backend (`server/index.ts`)** handling dual-role authorization (`requireUser`, `requireFreelancer`, `requireClient`), workspace collaboration RBAC, multi-source file ingestion, asynchronous job orchestration, AI provider routing, brief generation, and multi-format export.
3. **A Python Intelligence & Export Worker (`server/python/intelligence_worker.py`, `export_worker.py`)** handling format-specific extraction (PyMuPDF, `python-docx`, `chardet`, Pillow), local OCR (`glm-ocr:latest`), vector indexing/querying (ChromaDB + `nomic-embed-text`), and binary PDF/DOCX brief exports.
4. **Dual-Layer Persistence & Security**: Operational local SQLite (`node:sqlite`, `server/data/briefready.db`) synchronized with Supabase PostgreSQL (`pg` via `server/cloudSync.ts`) and private Supabase Storage buckets (`briefready-originals`, `briefready-generated`), protected by Supabase Auth (PKCE, Email, Google/GitHub OAuth) and Postgres Row Level Security (RLS).

---

## 2. Problem Statement and Objectives

### 2.1 The Problem BriefReady Solves

Freelancers, agencies, and clients rarely start software or creative engagements with clean specifications. Instead, initial project requirements arrive fragmented across:
- Casual WhatsApp/chat threads containing subjective phrases (*"make it modern"*, *"launch before the festival"*, *"sort content later"*).
- Partial PDFs, Word proposals, plain-text notes, and UI screenshots.
- Contradictory revisions across messages (e.g., different page counts, conflicting payment rules, shifting delivery dates).

Traditional LLM wrappers compound this problem by **hallucinating missing decisions**—fabricating timelines, budgets, tech stacks, or unstated pages to make a brief look "complete." Conversely, pure hiring marketplaces treat job posting and chatting separately from requirement clarity.

### 2.2 Round 2 Product Objectives

1. **Two-Sided Discovery & Engagement**: Enable Clients to publish structured opportunities, discover opt-in freelancers, review and shortlist proposals, communicate in private threads, and track engagements—while enabling Freelancers to browse opportunities, manage public profiles, apply, and collaborate.
2. **Multi-Source Evidence Consolidation**: Ingest pasted messages, PDFs, DOCX files, TXT files, and PNG/JPEG screenshots into a single project, normalizing every source into traceable `content_blocks`, `evidence_units`, and `evidence_chunks`.
3. **Evidence-Grounded Requirement Classification**: Classify every extracted requirement into four explicit states—**Confirmed**, **Unclear**, **Missing**, and **Conflicting**—backed by verbatim source quotes or explicit empty-evidence rules for missing decisions.
4. **Per-Project Online & Offline AI Routing**: Allow freelancers to choose **Online Mode** (centralized Sarvam AI `sarvam-105b` + Sarvam Document AI) or **Offline Mode** (local Ollama `qwen3:8b` + `glm-ocr:latest` + `nomic-embed-text`) per project without entering API keys on the frontend or silently falling back across modes.
5. **Structured Clarification & Brief Generation**: Convert unresolved requirements into an auditable **Clarification Centre** workflow and synthesize a 13-section, versioned, exportable Project Brief (`PDF`, `DOCX`, `MD`, `TXT`) where unresolved items remain explicitly marked **"To be confirmed"**.

---

## 3. Round 2 Scope and Feature Inventory

| Domain | Implemented Round 2 Capabilities | Status |
|---|---|---|
| **Authentication & Role Isolation** | Supabase Auth (PKCE, Email, Google/GitHub OAuth), DB-authoritative `profiles.role` (`freelancer` \| `client`), immutable field triggers, `RequireAuth` route guard, Express `requireFreelancer` / `requireClient` | Implemented and verified |
| **Client Workspace (14 Pages)** | Dashboard, Freelancer Discovery Marketplace, Freelancer Profile & Invite, Opportunities CRUD & Lifecycle (`draft`/`open`/`paused`/`closed`), Attachments, Applications Inbox & Detail, Shortlist, Conversations, Client Projects & Activity Timeline, Client Profile, Settings | Implemented, runtime verification incomplete (dashboard verified live with empty state; populated mutations verified in code/tests) |
| **Freelancer Workspace** | Dashboard, All Projects, Project Overview, 3-Pane Requirement Workspace, Clarification Centre, Brief Studio (13 sections + checklist + autosave + versions), Export Centre, Version History, Global Analysis History, Team Collaboration & Members, My Freelancer Profile, Settings | Implemented and verified |
| **Freelancer Marketplace** | Explore open opportunities, search & filter by project type, view listing details & attachments, submit/revise applications, private application chat, post/manage own listings | Implemented and verified |
| **Multi-Source Ingestion & OCR** | Pasted messages, PDF, DOCX, TXT, PNG/JPG/JPEG; Sarvam Document AI (Online) and PyMuPDF + `python-docx` + `chardet` + Pillow + Ollama `glm-ocr:latest` (Offline) | Implemented, runtime verification incomplete (message ingestion verified live; binary OCR/DocAI paths verified in code) |
| **RAG & Evidence Intelligence** | Statement segmentation (`evidence_units`), 480-char overlapping chunks (`evidence_chunks`), ChromaDB (`br_proj_*`) + Ollama `nomic-embed-text` semantic search fused with SQLite keyword search | Implemented, runtime verification incomplete |
| **Requirement Intelligence Engine** | `SarvamReasoningAdapter` (`sarvam-105b`) & `OllamaReasoningAdapter` (`qwen3:8b` NDJSON streaming), hierarchical multi-source batching, deterministic `validateAndGuardAnalysis` hallucination/vague-term guards, manual edit preservation | Implemented and verified (16 persisted analyses verified in live UI; adapter logic inspected & unit-tested) |
| **Clarification Centre** | 2-stage generation (LLM + focused recovery + deterministic templates), 6-state workflow, client response recording, AI response analysis (`analyze-response`), `apply-proposal`, revision audit log | Implemented and verified (live UI & backend routes inspected) |
| **Brief Generation & Export** | Deterministic 13-section generator, evidence warning check, actionable checklist, immutable `brief_versions` snapshots + restore, exports to `PDF`, `DOCX`, `MD`, `TXT` + Supabase signed URLs | Implemented and verified |
| **Workspace Team Collaboration** | Workspaces, `owner`/`admin`/`editor`/`viewer` roles, project-scoped `editor`/`viewer` grants, Resend email invitations (`workspace_invitations`), activity audit log | Implemented, runtime verification incomplete |
| **Round 3 Document Studio** | Native Document Studio (`/app/documents/:id`), Advanced PDF Editor (`/app/pdf-editor/:id`), Template Gallery (`/app/templates`) | Planned / Round 3 scope (placeholder stubs / static `mockPhase3.ts` catalog) |

---

## 4. Target Users and User Journeys

BriefReady serves three primary user personas across its dual-role architecture:

### 4.1 Freelancers & Agencies (`role = 'freelancer'`)
- **Responsibilities**: Configure public Freelancer Marketplace profile (opt-in visibility), discover client opportunities, submit and revise proposals, communicate with clients, create AI requirement projects, ingest client artifacts, verify extracted requirements against evidence, manage client clarifications, generate and export structured project briefs, and invite studio collaborators (`Admin`, `Editor`, `Viewer`).
- **Primary Routes**: `/app/dashboard`, `/app/marketplace`, `/app/profile`, `/app/projects/:id`, `/app/workspace/:id`, `/app/clarifications/:id`, `/app/brief/:id`, `/app/team`.

### 4.2 Clients & Organizations (`role = 'client'`)
- **Responsibilities**: Maintain Client organization profile, draft/publish/pause/close project opportunities with structured budgets and attachments, search opt-in freelancers in the Freelancer Marketplace, shortlist candidates, invite freelancers to open opportunities, evaluate applications (`request changes`, `accept`, `decline`), communicate via application threads, and track accepted `client_projects` across lifecycle stages.
- **Primary Routes**: `/client/dashboard`, `/client/marketplace`, `/client/opportunities/*`, `/client/applications/*`, `/client/shortlisted`, `/client/conversations/*`, `/client/projects/*`, `/client/profile`, `/client/settings`.

### 4.3 Workspace Collaborators (`workspace_members`: `admin`, `editor`, `viewer`)
- **Responsibilities**: Freelancers invited via single-use SHA-256 hashed email tokens (`/invite/:token`). `Admin` manages members/invitations and AI provider config on permitted projects; `Editor` modifies sources, requirements, clarifications, and briefs on granted projects; `Viewer` has read-only access to granted projects.

---

## 5. BriefReady Product and Workspace Overview

BriefReady divides its authenticated experience into two mutually isolated workspaces governed by `public.profiles.role`:
- **Public Marketing & Trust Surface**: `/` (`LandingPage.tsx`), `/about`, `/mission`, `/security`, `/privacy-data-protection`, `/data-handling`, `/ai-transparency`, `/data-retention`, `/status`, and `/legal/*` pages.
- **Authentication & Invitation Entry**: `/login`, `/signup`, `/client/signup` (redirects to `/signup?type=client`), `/auth/callback`, `/forgot-password`, `/reset-password`, `/verify-email`, and `/invite/:token`.
- **Freelancer Workspace (`AppShell.tsx` + `AppSidebar.tsx`)**: 5 navigation groups (`MAIN WORKSPACE`, `CURRENT PROJECT`, `DOCUMENTS`, `WORKSPACE`, `PREFERENCES`) totaling 16 sidebar items (`APP_NAVIGATION_CONFIG`), verified by `server/sidebar.test.ts`.
- **Client Workspace (`ClientShell.tsx` + `ClientSidebar.tsx`)**: 4 navigation groups (`OVERVIEW`, `HIRING & TALENT`, `COLLABORATION`, `ACCOUNT`) totaling 10 sidebar items plus a `+ New Opportunity` primary button (`CLIENT_NAVIGATION_CONFIG`).

---

## 6. Client Workspace — Architecture and Implementation

All Client Workspace routes are wrapped in `<RequireAuth allowedRoles={["client"]}>` on the frontend (`src/App.tsx`) and `clientRouter.use(requireUser, requireClient, ...)` on the backend (`server/routes/client.ts`). Every mutating Client API request (`POST`, `PUT`, `PATCH`, `DELETE`) triggers `syncMarketplaceToCloud()` on HTTP `2xx` completion.

### 6.1 Navigation & Feature Breakdown

1. **New Opportunity & Create/Edit Opportunity**
   - **Purpose**: Draft, publish, or edit structured project opportunities with up to 5 attachments.
   - **Frontend**: `ClientCreateOpportunityPage.tsx` (`/client/opportunities/new`, `/client/opportunities/:id/edit`), `OpportunityForm.tsx`.
   - **Backend**: `POST /api/client/opportunities`, `PATCH /api/client/opportunities/:id`, `POST /api/client/opportunities/:id/attachments`, `DELETE /api/client/opportunities/:id/attachments/:attachmentId`.
   - **Validation & Business Logic**: Uses Multer (`createMarketplaceUpload()` in `marketplaceHelpers.ts`) limiting uploads to 5 files, 10 MB each, extensions `.pdf/.docx/.txt/.png/.jpg/.jpeg`. Published (`open`) opportunities require `title` (≤120 chars), `summary` (≤260 chars), `description` (≤12,000 chars), `project_type`, `budget`, and `timeline`; `draft` opportunities require only `title`. `lifecycle_status = 'open'` sets `status = 'open'`; `draft`, `paused`, and `closed` set `status = 'closed'` so unpublished/paused briefs remain invisible to freelancers.
   - **Status**: Implemented, runtime verification incomplete.

2. **Client Dashboard**
   - **Purpose**: Aggregated hiring KPIs, actionable next steps, recent applications, active opportunities, projects, and unread conversations.
   - **Frontend**: `ClientDashboardPage.tsx` (`/client/dashboard`).
   - **Backend**: `GET /api/client/dashboard` (`server/routes/client.ts#L270-L454`). Computes database-backed counts (`totalOpportunities`, `activeOpportunities`, `draftOpportunities`, `pausedOpportunities`, `closedOpportunities`, `totalApplicationsReceived`, `pendingReviewApplications`, `shortlistedFreelancers`, `activeProjects`, `unreadConversations`) and deterministic `nextActions`.
   - **Status**: Implemented and verified (rendered live in `03_client_workspace.png` with empty-state metrics).

3. **Freelancer Marketplace (Client Discovery)**
   - **Purpose**: Discover opt-in freelancers, inspect portfolios, shortlist talent, or invite freelancers to open opportunities.
   - **Frontend**: `ClientFreelancerMarketplacePage.tsx` (`/client/marketplace`), `ClientFreelancerProfilePage.tsx` (`/client/freelancers/:id`).
   - **Backend**: `GET /api/client/freelancers` (`client.ts#L1135-L1265`), `GET /api/client/freelancers/:id`, `POST /api/client/freelancers/:id/invite`.
   - **Privacy & Filtering**: Strictly filters `account_role = 'freelancer' AND allow_client_view_profile = 1 AND user_id != clientId`. Supports `q`, `skill`, `specialization`, `experience`, `availability`, `location`, `hasSharedProjects`, `sort` (`recent`/`name`/`skills`), and pagination. `profileForClient()` redacts enhanced fields if `allow_client_view_profile = 0` (even when inspecting an applicant), and `briefReadyProjects` are exposed only if `show_briefready_projects = 1`.
   - **Status**: Implemented, runtime verification incomplete.

4. **My Opportunities & Opportunity Detail**
   - **Purpose**: Filter, search, sort, pause/reopen/close, delete empty drafts, and inspect per-opportunity applications.
   - **Frontend**: `ClientOpportunitiesPage.tsx` (`/client/opportunities`), `ClientOpportunityDetailPage.tsx` (`/client/opportunities/:id`).
   - **Backend**: `GET /api/client/opportunities`, `GET /api/client/opportunities/:id`, `DELETE /api/client/opportunities/:id` (only permitted when `lifecycleStatus === 'draft'` and `applicationCount === 0`; returns `409 Conflict` otherwise).
   - **Status**: Implemented, runtime verification incomplete.

5. **Applications & Application Evaluation**
   - **Purpose**: Review incoming proposals, compare matched skills, request changes, shortlist, accept, or decline.
   - **Frontend**: `ClientApplicationsPage.tsx` (`/client/applications`), `ClientApplicationDetailPage.tsx` (`/client/applications/:id`), `ConfirmActionModal.tsx`.
   - **Backend**: `GET /api/client/applications`, `GET /api/client/applications/:id`, `PATCH /api/client/applications/:id` (`client.ts#L1692-L1846`).
   - **State Machine Guards**: Server rejects reopening `declined` applications (`400`) and reverting `accepted` applications (`400`). Appends chronological entries to `status_history_json`. **Automatic Project Creation**: When `status === 'accepted'` (unless `createProject === false`), backend automatically inserts a linked `client_projects` row in `pending_start` status and records a `client_project_activity` entry.
   - **Status**: Implemented, runtime verification incomplete.

6. **Shortlisted Freelancers**
   - **Purpose**: Maintain a curated shortlist of freelancers (from discovery or applications) with optional client notes.
   - **Frontend**: `ClientShortlistedPage.tsx` (`/client/shortlisted`).
   - **Backend**: `GET /api/client/shortlisted`, `POST /api/client/shortlisted`, `DELETE /api/client/shortlisted/:freelancerId` (synchronizes `client_shortlisted_freelancers` and `marketplace_applications.is_shortlisted`).
   - **Status**: Implemented, runtime verification incomplete.

7. **Conversations**
   - **Purpose**: Private per-application messaging inbox between the client and applicant freelancers.
   - **Frontend**: `ClientConversationsPage.tsx` (`/client/conversations`, `/client/conversations/:id`).
   - **Backend**: `GET /api/client/conversations`, `GET /api/client/conversations/:applicationId/messages` (updates `client_last_read_at`), `POST /api/client/conversations/:applicationId/messages` (max 5,000 chars). Uses 5-second polling on the frontend.
   - **Status**: Implemented, runtime verification incomplete.

8. **My Projects (Client Project Portfolio)**
   - **Purpose**: Track accepted engagements or manually created client projects across `pending_start`, `active`, `on_hold`, `completed`, and `cancelled` states with a chronological activity log.
   - **Frontend**: `ClientProjectsPage.tsx` (`/client/projects`), `ClientProjectDetailPage.tsx` (`/client/projects/:id`).
   - **Backend**: `GET /api/client/projects`, `POST /api/client/projects`, `GET /api/client/projects/:id`, `PATCH /api/client/projects/:id`, `POST /api/client/projects/:id/activity`.
   - **Important Boundary**: `client_projects` is the engagement-tracking table between Client and Freelancer; it does **not** automatically provision a Freelancer AI BriefReady `projects` workspace record.
   - **Status**: Implemented, runtime verification incomplete.

9. **Client Profile & Settings**
   - **Purpose**: Manage client organization metadata (`client_profiles`: `fullName`, `organizationName`, `clientType`, `industry`, `location`, `description`, `website`, `contactPreferences`) and account lifecycle (display name/avatar update on `public.profiles`, password change, sign-out, and `DELETE /api/auth/account`).
   - **Frontend**: `ClientProfilePage.tsx` (`/client/profile`), `ClientSettingsPage.tsx` (`/client/settings`).
   - **Backend**: `GET /api/client/profile`, `PUT /api/client/profile`, `DELETE /api/auth/account`.
   - **Status**: Implemented, runtime verification incomplete.

---

## 7. Freelancer Workspace — Architecture and Implementation

All Freelancer routes (`/app/*`) are guarded by `<RequireAuth allowedRoles={["freelancer"]}>` and Express `requireUser` + `requireFreelancer` middleware.

1. **Freelancer Dashboard & All Projects** (`/app/dashboard`, `/app/projects`): Implemented in `DashboardPage.tsx` and `AllProjectsPage.tsx`. Displays live project counts, stored source counts, Online/Offline mode distribution, core philosophy banner, search/mode filters, and `CreateProjectModal.tsx`. Clicking a project remembers its ID in `sessionStorage` (`briefready_active_project_id`) inside `AppShell.tsx` to unlock `CURRENT PROJECT` sidebar links.
2. **Project Overview** (`/app/projects/:id`): Implemented in `ProjectOverviewPage.tsx`. Displays project metadata, `ProjectProviderConfigPanel.tsx` (Online Sarvam AI vs. Offline Local Ollama switcher + `Check Availability` test button), 4-state requirement/clarification progress counters, and the `PROJECT SOURCES` list with Source Viewer and delete controls.
3. **Requirement Workspace** (`/app/workspace/:id`): Implemented in `WorkspacePage.tsx` (1,452 lines). Three-pane workbench:
   - **Pane 1 (`1. ORIGINAL SOURCES`)**: Source switcher, `+ ADD` (`InputCollectionPanel.tsx`), `SourceListPanel.tsx`, and raw/extracted text viewer with green highlight (`<mark className="ev-mark-confirmed">`) when clicking a supporting evidence card.
   - **Pane 2 (`2. EXTRACTED REQUIREMENTS`)**: Search, classification tabs (`ALL`, `CONFIRMED`, `UNCLEAR`, `MISSING`, `CONFLICTING`), category/priority filters, and sort controls (`ID`, `Priority`, `Status`).
   - **Pane 3 (`3. REQUIREMENT INSPECTOR`)**: Editable `title`, `description`, `classification`, `priority`, `SUPPORTING EVIDENCE` cards (click to jump to exact quote in Pane 1), `PRIVATE FREELANCER NOTE`, `Save Edits`, `Mark Reviewed`, `Accept`, `Reject`, and `REVISIONS` modal (`GET /api/projects/:id/analysis/requirements/:reqId/revisions`).
4. **Clarification Centre** (`/app/clarifications/:id`): Implemented in `ClarificationsPage.tsx`. Displays 8 summary KPI cards, workflow/priority/classification filters, `Copy All Questions`, editable client questions, `client_reply` recording, AI response analysis (`analyze-response`), `apply-proposal`, `Mark Resolved`, and revision history modal.
5. **Brief Studio, Export Centre & Version History** (`/app/brief/:id`, `/app/exports`, `/app/documents/:id/versions`): Implemented in `BriefStudioPage.tsx`, `ExportCentrePage.tsx`, and `DocumentVersionHistoryPage.tsx`. Supports 13-section editing, section reordering/visibility toggling, single-section regeneration, custom sections, evidence warnings, debounced autosave, actionable checklist CRUD, immutable version snapshots/restore, and binary exports (`PDF`, `DOCX`, `MD`, `TXT`).
6. **Analysis History** (`/app/history`): Implemented in `AnalysisHistoryPage.tsx` backed by `GET /api/analysis/history`. Lists all analyses across accessible projects with version numbers, provider/model identifiers, and 4-state counts.
7. **My Freelancer Profile** (`/app/profile`): Implemented in `MarketplaceProfilePage.tsx`, promoted to a top-level `WORKSPACE` sidebar item (separate from `/app/marketplace`; `/app/marketplace/profile` redirects to `/app/profile`). Manages headline, role, experience, availability, location, bio, skills, GitHub/LinkedIn/Instagram/portfolio links, `allowClientViewProfile` opt-in, and `showBriefReadyProjects` toggle.
8. **Collaboration & Members** (`/app/team`): Implemented in `TeamMembersPage.tsx` + `server/routes/workspaces.ts` + `server/routes/invitations.ts`. Full RBAC workspace collaboration (`owner`, `admin`, `editor`, `viewer`), project-level access matrix (`all`/`selected`/`none`), Resend email invitations, and activity feed.
9. **Settings** (`/app/settings`): Implemented in `SettingsPage.tsx`. Manages Supabase `profiles` display name/avatar, local UI density/notification preferences, password reset, sign-out, and full cascade account deletion (`DELETE /api/auth/account` requiring `"DELETE"` confirmation).

---

## 8. Freelancer Marketplace — Architecture and Implementation

BriefReady implements **two distinct marketplace experiences** sharing underlying `marketplace_*` tables:

### 8.1 Opportunity Discovery (Freelancer-Side: `/app/marketplace`)
- **UI**: `MarketplacePage.tsx` (3 tabs: `Explore projects`, `My listings`, `My applications`), `MarketplaceListingPage.tsx` (`/app/marketplace/:id`), and `MarketplaceChatPage.tsx` (`/app/marketplace/chat/:id`).
- **Search & Filtering**: Server-side SQL `LIKE` keyword search (`?q=`) across `title`, `summary`, `description`, and `skills_json`, plus exact `project_type` filter (`?type=`). No automated matching, algorithmic ranking, or AI recommendation engine exists.
- **Visibility Rule**: `GET /api/marketplace/listings` returns up to 100 rows where `status = 'open' AND COALESCE(lifecycle_status, status) = 'open' AND owner_id != req.user.id`.
- **Applications & Messaging**: Freelancers submit a proposal (`POST /api/marketplace/listings/:id/applications`, 1 per listing per applicant enforced by `UNIQUE (listing_id, applicant_id)`). If the client sets status to `changes_requested`, the freelancer can revise and resubmit (`PATCH /api/marketplace/applications/:id`). Both parties exchange messages via `/api/marketplace/applications/:id/messages`.
- **Freelancers Posting Listings**: Note that `MarketplacePage.tsx` also includes a `"Post a project"` button calling `POST /api/marketplace/listings`, allowing freelancers to post collaborative listings to other users (`owner_id != req.user.id`).

### 8.2 Talent Discovery (Client-Side: `/client/marketplace`)
- **UI**: `ClientFreelancerMarketplacePage.tsx` and `ClientFreelancerProfilePage.tsx`.
- **Opt-In Privacy Rule**: Only lists users with `account_role = 'freelancer'` and `allow_client_view_profile = 1`. Profiles explicitly omit fabricated ratings, reviews, earnings, or badges.
- **Engagement Actions**: Clients can shortlist a freelancer (`POST /api/client/shortlisted`), invite them to an open opportunity (`POST /api/client/freelancers/:id/invite`), or open an existing application conversation.
- **Implemented Backend / Missing UI Gap**: `server/routes/marketplace.ts` implements `GET /api/marketplace/invitations` and `GET /api/marketplace/assigned-projects*`, and `src/lib/api.ts` exports `listAssignedClientProjects`, but **no React UI page currently renders received invitations or assigned client projects in `/app/marketplace`**.

---

## 9. Two-Sided Opportunity and Project Lifecycle

Tracing the complete end-to-end lifecycle across verified code:

1. **Opportunity Creation (Client)**: Client creates draft or open opportunity (`POST /api/client/opportunities`) in `marketplace_listings` + `marketplace_attachments`.
2. **Visibility & Discovery**: Only `lifecycle_status = 'open'` (`status = 'open'`) listings appear in `GET /api/marketplace/listings`. Drafts, paused, and closed opportunities are excluded both by SQL query and Supabase RLS.
3. **Optional Direct Invitation**: Client discovers opt-in freelancer (`/client/marketplace`) and sends an invitation (`POST /api/client/freelancers/:id/invite` -> `opportunity_invitations` row with `status = 'sent'`). *(Gap: no freelancer UI panel currently displays `GET /api/marketplace/invitations`; freelancer discovers the open opportunity in `/app/marketplace`.)*
4. **Application Submission (Freelancer)**: Freelancer reviews `/app/marketplace/:id` and submits proposal (`POST /api/marketplace/listings/:id/applications` -> `status = 'submitted'`). Backend automatically marks any matching `opportunity_invitations` row as `'applied'`.
5. **Client Review & Shortlisting**: Client evaluates proposal in `/client/applications/:id`, optionally toggles shortlist (`is_shortlisted = 1` + `client_shortlisted_freelancers`), or requests changes (`status = 'changes_requested'`).
6. **Private Communication**: Client (`/client/conversations/:id`) and Freelancer (`/app/marketplace/chat/:applicationId`) exchange messages in `marketplace_messages` with independent read watermarks (`client_last_read_at`, `applicant_last_read_at`) polled every 5 seconds.
7. **Acceptance & Client Project Creation**: Client accepts (`PATCH /api/client/applications/:id` with `status: 'accepted'`). Backend locks against reverting accepted applications and **automatically creates a `client_projects` row** (`status = 'pending_start'`) plus an initial `client_project_activity` event.
8. **Manual Handoff to Freelancer AI Workspace (Manual Transition)**: There is **no automated database link** converting a `client_projects` engagement into a BriefReady AI `projects` workspace. The freelancer manually creates a project in `/app/dashboard` (`POST /api/projects`), selects `online` or `offline` mode, and ingests the client's opportunity text, attachments, or chat logs.
9. **AI Requirement Intelligence & Brief Delivery**: Freelancer runs extraction, RAG indexing, AI analysis (`POST /api/projects/:id/analysis/run`), resolves uncertainties in Clarification Centre, and generates/exports the 13-section Project Brief (`PDF`/`DOCX`/`MD`/`TXT`) to share back with the client.

---

## 10. Frontend Architecture and User Interface

- **Stack**: React `19.0.0`, TypeScript `~5.7.2` (`strict: true`, `noUnusedLocals`, `noUnusedParameters`), Vite `6.2.0` (`@/*` alias to `./src/*`, dev proxy `/api` → `http://127.0.0.1:4000`), React Router DOM `7.18.7`, Tailwind CSS `3.4.17` (`tailwindcss-animate`), Framer Motion `12.4.7`, Lucide React `0.475.0`.
- **Visual System**: Neo-brutalist studio design system featuring cream dot-grid canvas (`GlobalDotGrid.tsx`), `2px` ink borders, hard offset sticker shadows (`shadow-card`, `shadow-sticker`), haldi yellow (`#F5C542`), neem green, mor blue, and kesari orange accents, plus custom cursor overlay (`CustomCursorProvider.tsx`).
- **Route Code-Splitting**: `src/App.tsx` lazy-loads all workspace, client, auth, trust, and legal pages via `React.lazy()` and `<Suspense fallback={<RouteFallback />}>`.
- **Authentication & State Management**:
  - `AuthContext.tsx` wraps `createAuthSessionController` (`src/lib/authSessionManager.ts`), subscribing to `supabase.auth.onAuthStateChange`, hydrating canonical `public.profiles` rows via RLS, and distinguishing `initializing`, `hydrating_profile`, `authenticated`, `unauthenticated`, `account_error`, and `service_error` states.
  - Workspace pages manage local React state with explicit loading/error/notice banners; `api.ts` wraps `createAuthenticatedExecutor` (`src/lib/apiClientCore.ts`) to automatically attach `Authorization: Bearer <access_token>`, deduplicate single-flight token refreshes on `401`, and map HTTP errors via `mapHttpError` without logging out on `403`.
- **Binary Downloads & Previews**: Protected file endpoints (`/api/projects/:id/sources/:sourceId/file`, `/api/projects/:id/brief/exports/:exportId/download`) are fetched via authenticated `fetch()` blobs (`openSourceFileApi`, `downloadBriefExportApi`) rather than bare unauthenticated `<a>` links, verified by `phase2-routes-and-api.test.ts`.

---

## 11. End-to-End Application Workflow

1. **Entry & Signup**: User visits `/` (`LandingPage.tsx`), clicks `START A BRIEF` → `/app/dashboard` → redirected by `RequireAuth` to `/login?next=%2Fapp%2Fdashboard`. Users sign in via Email/Password, Google/GitHub OAuth (PKCE), or the header `DEMO` button (`AuthPage.tsx`). New signups choose `Freelancer` or `Client` (`/client/signup` pre-selects `Client`).
2. **Project Setup**: Freelancer creates a project in `CreateProjectModal.tsx` (`POST /api/projects`), selecting `online` (`sarvam-105b`) or `offline` (`qwen3:8b`).
3. **Source Ingestion**: In `WorkspacePage.tsx` (`InputCollectionPanel.tsx`), user pastes WhatsApp/email messages (`POST /api/projects/:id/sources/message`) and/or uploads `.pdf`, `.docx`, `.txt`, `.png`, `.jpg`, `.jpeg` files (`POST /api/projects/:id/sources/upload`).
4. **Background Extraction & Indexing**: `enqueueSourcePipeline` runs extraction (Sarvam Doc AI or Python local/GLM OCR), segments statements into `evidence_units`, chunks into `evidence_chunks`, and indexes embeddings into ChromaDB.
5. **Requirement Analysis**: User clicks `RE-RUN AI ANALYSIS` (`POST /api/projects/:id/analysis/run` with `async: true` or sync). `runProjectAnalysis` polls source readiness, executes hybrid RAG retrieval (`searchProjectEvidence`), invokes `SarvamReasoningAdapter` or `OllamaReasoningAdapter`, validates outputs (`validateAndGuardAnalysis`), generates clarifications (`generateValidatedClarifications`), persists `analyses`, `requirements`, `clarifications`, and generates the initial 13-section `brief_drafts` + `brief_versions` v1.
6. **Review & Clarification**: User inspects/edits requirements in `WorkspacePage.tsx` (creating `requirement_revisions`), manages open questions and records client replies in `ClarificationsPage.tsx` (creating `clarification_revisions` and optionally running `analyze-response` + `apply-proposal`).
7. **Brief Editing & Export**: User refines sections, toggles visibility, adds checklist tasks, saves snapshots in `BriefStudioPage.tsx`, and exports `PDF`, `DOCX`, `MD`, or `TXT` via `ExportCentrePage.tsx` or Brief Studio toolbar.

---

## 12. Backend Architecture and API Design

- **Runtime**: Node.js + Express `5.3.0` (`server/index.ts`), compiled/executed via `tsx`.
- **Middleware Stack**:
  1. Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`).
  2. Origin/CORS guard: permits localhost/LAN origins and `BRIEFREADY_ALLOWED_ORIGIN`; blocks disallowed cross-origin mutating requests (`POST/PUT/PATCH/DELETE`) with `403`.
  3. Sliding-window rate limiter on `/api`: `40 req/min` for `/api/auth/*`, `600 req/min` for all other `/api/*` routes.
  4. `express.json({ limit: "2mb" })`.
  5. Safe global error handler suppressing stack traces and secrets.
- **Route Groups (`server/routes/*.ts`)**:

| Method & Path | Purpose | Auth & Role Guard | Service / Handler |
|---|---|---|---|
| `GET /api/health` | Health check | Public | `server/index.ts` |
| `GET /api/auth/me` | Return verified Supabase user & DB role | `requireUser` | `server/index.ts` |
| `POST /api/auth/complete-oauth-role` | Assign `client` role to brand-new OAuth signup (<5 min old, zero activity) | `requireUser` | `server/index.ts` |
| `DELETE /api/auth/account` | Cascade delete Storage, local files, SQLite, Postgres cloud mirror, Supabase Auth user | `requireUser` + `"DELETE"` body | `server/index.ts` |
| `GET/POST /api/projects` | List accessible projects / Create project + config | `requireUser`, `requireFreelancer` | `projects.ts` |
| `GET/PATCH/DELETE /api/projects/:id` | Get/update/delete project (owner-only delete) | `requireUser`, `requireFreelancer`, `assertProjectAccess` | `projects.ts` |
| `PUT/POST /api/projects/:id/config`, `/config/test` | Switch Online/Offline mode & test Sarvam/Ollama connectivity | `requireFreelancer`, `assertProjectAccess("config")` | `projects.ts`, `providers.ts` |
| `GET/POST /api/projects/:id/sources/*` | List, add message, upload files (≤10, ≤25 MB), stream file, signed URL, retry, details, delete | `requireFreelancer`, `assertProjectAccess` | `sources.ts`, `pipeline.ts` |
| `POST /api/projects/:id/rag/search` | Hybrid ChromaDB semantic + SQLite keyword evidence search | `requireFreelancer`, `assertProjectAccess("read")` | `rag.ts` |
| `GET /api/projects/:id/analysis/latest`, `/history` | Fetch latest analysis bundle or version history | `requireFreelancer`, `assertProjectAccess("read")` | `analysis.ts`, `engine.ts` |
| `POST /api/projects/:id/analysis/run` | Run requirement analysis (sync or async job) | `requireFreelancer`, `assertProjectAccess("edit")` | `analysis.ts`, `engine.ts` |
| `GET/POST /api/projects/:id/analysis/jobs/*` | Poll active/specific analysis job or cancel running job | `requireFreelancer`, `assertProjectAccess` | `analysis.ts`, `engine.ts` |
| `GET/PATCH /api/projects/:id/analysis/requirements/:reqId*` | Inspect revisions or update requirement & sync clarifications | `requireFreelancer`, `assertProjectAccess` | `analysis.ts` |
| `GET/PATCH/POST /api/projects/:id/analysis/clarifications/:clarId*` | Revisions, workflow update/record response, `analyze-response`, `apply-proposal` | `requireFreelancer`, `assertProjectAccess` | `analysis.ts` |
| `GET /api/analysis/history` | Global analysis history across accessible projects | `requireUser`, `requireFreelancer` | `analysis.ts` (`globalHistoryRouter`) |
| `GET/POST/PUT /api/projects/:id/brief*` | Get full brief state, generate 13-section brief, regenerate section, save/autosave, manage versions & checklist, export `pdf`/`docx`/`md`/`txt`, signed URL, download | `requireFreelancer`, `assertProjectAccess` | `briefs.ts`, `generator.ts`, `exporter.ts` |
| `GET/PATCH/POST/PUT/DELETE /api/workspaces/*` | Workspace dashboard, member roles, project grants, invitations (create/resend/revoke) | `requireFreelancer` + workspace role checks | `workspaces.ts`, `emailService.ts` |
| `POST /api/invitations/inspect`, `/accept` | Inspect masked invite / Accept single-use invite token | `/inspect` public; `/accept` `requireFreelancer` + email match | `invitations.ts` |
| `GET/POST/PATCH /api/marketplace/*` | Browse open listings, create/edit listings, attachments, apply/revise, chat, profile, assigned-projects, invitations | `requireUser` | `marketplace.ts` |
| `GET/POST/PATCH/PUT/DELETE /api/client/*` | Client dashboard, opportunities CRUD + attachments, freelancer discovery + invite, shortlist, applications review, client projects + activity, conversations, client profile | `requireUser`, `requireClient` | `client.ts` |

---

## 13. Project and Opportunity Management

BriefReady maintains a clean separation between **Client Hiring Entities** and **Freelancer AI Workspace Entities**:
- **Opportunities (`marketplace_listings`)**: Owned by a Client (or Marketplace user), carrying `lifecycle_status` (`draft`, `open`, `paused`, `closed`), `category`, `budget_type` (`fixed`/`hourly`/`range`), `budget_min`/`budget_max`, `currency`, `timeline`, `deadline`, `experience_level`, `work_mode` (`remote`/`onsite`/`hybrid`), `skills_json`, and `marketplace_attachments`.
- **Client Projects (`client_projects`)**: Engagement tracking records created either automatically upon application acceptance or manually via `POST /api/client/projects`. Tracks `status` (`pending_start`, `active`, `on_hold`, `completed`, `cancelled`), `start_date`, `expected_deadline`, `budget`, `timeline`, and `client_project_activity`.
- **BriefReady AI Projects (`projects`)**: Freelancer workspace projects scoped to a `workspace_id`, linked 1:1 with `project_processing_config`, and owning `source_documents`, `analyses`, `requirements`, `clarifications`, and `brief_drafts`. Status labels update dynamically (`Needs Input` → `Needs Clarification` / `Brief Ready`).

---

## 14. Multi-Source Ingestion

Implemented in `server/routes/sources.ts`, `server/intelligence/pipeline.ts`, and `src/components/app/real/InputCollectionPanel.tsx`:

- **Supported Input Methods**:
  1. **Pasted Text / WhatsApp Conversations / Emails (`source_type = 'message'`)**: Submitted via `POST /api/projects/:id/sources/message` with `content`, optional `source_label`, and optional `sender_name`. Stored directly in `source_documents.raw_text` (`mime_type = 'text/plain'`). Note: WhatsApp chats are ingested either by pasting text or uploading `.txt` exports or screenshots—there is no proprietary `.zip` WhatsApp archive parser.
  2. **PDF Documents (`source_type = 'pdf'`)**: `.pdf` (`application/pdf`).
  3. **DOCX Documents (`source_type = 'docx'`)**: `.docx` (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
  4. **Plain Text Files (`source_type = 'txt'`)**: `.txt` (`text/plain`), with UTF-8 `raw_text` pre-read on upload plus `chardet` encoding detection during extraction.
  5. **Images & Screenshots (`source_type = 'image'`)**: `.png`, `.jpg`, `.jpeg` (`image/png`, `image/jpeg`).
- **Validation & Storage**: Multer enforces a **25 MB per-file limit** and **maximum 10 files per upload request**, validating both extension and MIME type. Files are saved locally under `server/storage/sources/<projectId>/<uuid><ext>` and, when Supabase is configured, uploaded to private bucket `briefready-originals` at `{owner_id}/{project_id}/{source_id}/{sanitized_filename}` via user JWT (`uploadPrivateStorageObject`).
- **Multi-Source Consolidation**: A single project can hold arbitrarily many sources across mixed types (verified in `server/multisource.test.ts` and live project `prj_c09071b8-501` with 3 sources). Every source is processed sequentially via `enqueueSourcePipeline()` (`pipelineQueue`), tagged with `source_id` and `source_label`, and analyzed together in `runProjectAnalysis()`.
- **Status Lifecycle & Retry**: Sources transition through `Queued` → `Extracting` → `Normalizing` → `Indexing` → `Completed` / `Partially Completed` / `Failed`. Failed or stalled sources can be retried via `POST /api/projects/:id/sources/:sourceId/retry`, which re-queues the source using the project's current `processing_mode`.
- **Duplicate Handling**: No content-hash deduplication is applied at upload time (multiple uploads with identical content create distinct `source_documents` rows); downstream `rag.ts` deduplicates identical normalized `chunk_text` per `source_id` during retrieval, and `validator.ts` deduplicates requirements with matching normalized titles across sources.

---

## 15. Document Processing and OCR

Document extraction follows **strictly distinct execution paths** depending on format and the project's `processing_mode` (`server/intelligence/pipeline.ts#L272-L351`):

1. **Pasted Messages (`source_type === 'message'`)**: Bypass external/Python extractors entirely; `extractPastedMessageBlocks()` splits text on blank lines into `NormalizedBlock` items with `line_start`, `line_end`, `paragraph_number`, and `extraction_method = 'direct_message_preserve'`.
2. **Online Mode (`processing_mode === 'online'`)**:
   - **`txt`**: Executed locally via `python server/python/intelligence_worker.py extract --source-type txt` (`chardet` encoding detection) so plain text is not sent unnecessarily to Document AI.
   - **`pdf`, `docx`, `image`**: Sent exclusively to **Sarvam Document AI** (`parseWithSarvamDocAi()` in `server/intelligence/sarvamDocAi.ts`). Submits multipart form (`language = "en-IN"`, `output_format = "json"`) to `POST https://api.sarvam.ai/doc-ai/v1/job/parse`, stores `external_job_id`, polls `/job/{job_id}/status` up to 20 times with bounded backoff (`1.2s + 0.4s*i`, capped at `4s`), fetches `/job/{job_id}/results`, and normalizes pages/blocks (`heading`, `table`, `list_item`, `paragraph`, bounding box, confidence) with `extraction_method = 'sarvam_doc_ai_parse'`. Never falls back silently to Ollama.
3. **Offline Mode (`processing_mode === 'offline'`)**:
   - Invokes `python server/python/intelligence_worker.py extract` (`maxBuffer: 10 MB`) passing `--ollama-url`. Never calls Sarvam.
   - **PDF (`extract_pdf`)**: Uses **PyMuPDF (`fitz` 2.2)** per page. Pages with embedded text blocks (`page.get_text("blocks")`) are sorted top-to-bottom/left-to-right (`extraction_method = 'pymupdf_text'`) and scanned for tables (`page.find_tables()` → `pymupdf_table`). **Scanned/image-only pages** (zero text blocks) are rasterized at `160 DPI` PNG (`page.get_pixmap(dpi=160)`) and sent to **Ollama `glm-ocr:latest`** (`run_ollama_ocr()`). Partial OCR failures across pages yield `status = "Partially Completed"` with per-page warnings.
   - **DOCX (`extract_docx`)**: Uses **`python-docx` 1.2.0** to extract paragraphs (preserving `heading`, `list_item`, `paragraph` from style names), tables (`python_docx_table`), and deduplicated section headers/footers (`python_docx_header_footer`).
   - **TXT (`extract_txt`)**: Uses **`chardet` 7.7.0** to detect byte encoding and groups non-empty lines into paragraphs with exact `line_start`/`line_end` metadata.
   - **Image (`extract_image`)**: Validates image integrity and dimensions using **Pillow (`PIL` 13.0.0)**, then executes **Ollama `glm-ocr:latest`** (`POST {ollama_url}/api/generate` with `prompt: "Text Recognition:"`, `stream: false`, `num_predict: 256`, 90s timeout), producing an `ocr_text` block with `[0, 0, width, height]` bounding box and verification warning.
4. **Normalization & Evidence Segmentation**: Stage 2 (`pipeline.ts#L365-L476`) writes `content_blocks`, splits each block into individual sentence/line statements (`segmentBlockIntoStatements`), and inserts `evidence_units` storing `exact_quote`, lowercase whitespace-normalized `normalized_text`, and JSON `location_metadata` (`source_id`, `source_label`, `source_type`, `page_number`, `paragraph_number`, `line_start`, `line_end`, `bounding_box`).

---

## 16. RAG and Evidence Intelligence

Implemented across `server/intelligence/pipeline.ts`, `server/intelligence/rag.ts`, and `server/python/intelligence_worker.py`:

1. **Chunking (`pipeline.ts#L486-L552`)**: `evidence_units` are grouped sequentially into `evidence_chunks` up to **480 characters** per chunk, retaining a **1-statement overlap** across chunk boundaries so cross-sentence context is preserved. Each chunk records `evidence_ids` (array of `ev_*` IDs) and `location_metadata` in SQLite `evidence_chunks`.
2. **Vector Storage & Embeddings**:
   - **Vector Store**: **ChromaDB `1.5.9`** (`chromadb.PersistentClient(path="server/data/chroma")`).
   - **Collection Naming**: Strictly isolated per project: `br_proj_${projectId.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(0, 63).
   - **Embedding Model**: Local Ollama **`nomic-embed-text`** invoked via `POST {ollama_url}/api/embeddings` (`get_ollama_embedding()`).
   - **Chunk Metadata in ChromaDB**: `project_id`, `source_id`, `evidence_ids` (JSON string), `location_metadata` (JSON string), `chunk_index` (int).
   - **Graceful Degradation**: If Ollama embedding generation fails during ingestion, `pipeline.ts` catches the exception, keeps the SQLite `evidence_chunks` intact, appends a warning, and completes the source as `"Partially Completed"` so keyword retrieval remains operational.
3. **Hybrid Retrieval (`searchProjectEvidence()` in `server/intelligence/rag.ts`)**:
   - **Semantic Path**: Queries ChromaDB (`top_k * 2`) with `where: { project_id }` (or `$and` with `source_id`). Converts distance to similarity score `max(0.0, 1.0 / (1.0 + dist))`.
   - **Keyword Path**: Queries SQLite `evidence_chunks` scoped strictly to `project_id` (plus optional `source_id` and `content_type`), scoring exact phrase match (`+0.9`) and term-overlap ratio (`+0.6 * matched/terms`).
   - **Hybrid Fusion & Multi-Source Coverage**: Combines scores via `semScore * 0.65 + keywordScore * 0.55`, tags `match_type` (`"hybrid"` | `"semantic"` | `"keyword"`), deduplicates identical normalized texts per `source_id`, and **selects the highest-scoring chunk from each distinct `source_id` first** before filling remaining `topK` slots—preventing one verbose document from crowding out shorter messages.
4. **Traceability & UI Rendering**: Retrieved `ragPassages` plus all `evidenceUnits` (with `[ev_...]` IDs and `SOURCE src_...` labels) are injected into `buildAnalysisUserPrompt()`. In the frontend, `WorkspacePage.tsx` and `BriefStudioPage.tsx` render clickable evidence cards linking `ev_*` quotes back to the exact `source_id` and highlighting matching verbatim text in Pane 1.

---

## 17. Online and Offline AI Processing

Provider routing is centralized in `server/providers.ts` and `server/reasoning/router.ts` (`resolveProjectProvider()`, `resolveReasoningAdapter()`).

### 17.1 Verification of Product Requirements

1. **Frontend Selects Mode Only (Zero API Keys Entered in UI)**: Verified in `CreateProjectModal.tsx` and `ProjectProviderConfigPanel.tsx`. The UI offers only `Online Mode` (`online`) and `Offline Mode` (`offline`) plus a `Check Availability` button (`POST /api/projects/:id/config/test`); it never prompts the freelancer for an API key.
2. **Centralized Backend Credentials**: `getCentralSarvamApiKey()` reads `process.env.SARVAM_API_KEY` on the backend. *(Note: `projects.ts` and `router.ts` still retain legacy AES-256-GCM per-project `encrypted_api_key` decryption fallback if `SARVAM_API_KEY` is unset and legacy rows exist, though the Round 2 UI never sends `sarvam_api_key`.)*
3. **Strict Mode-to-Provider Binding & Zero Silent Fallback**: `resolveProjectProvider()` routes `online` strictly to `SarvamReasoningAdapter` (`sarvam-105b`) and `offline` strictly to `OllamaReasoningAdapter` (`qwen3:8b`). Neither `router.ts` nor `pipeline.ts` ever silently falls back from Sarvam to Ollama or vice versa.
4. **Genuine Error Reporting**: `SarvamReasoningAdapter` surfaces explicit errors for `401/403` (`"Sarvam API subscription key is invalid"`), `429` rate limits, HTTP errors, and missing `SARVAM_API_KEY`. `OllamaReasoningAdapter` surfaces TCP connection failures, HTTP `>=400` errors, stream errors, and premature stream termination (`!sawDone`).
5. **Long-Running Offline Inference Behavior**: Verified in `server/routes/analysis.ts#L84-L85` (`req.setTimeout(0); res.setTimeout(0);`), `server/reasoning/engine.ts` (`startProjectAnalysisJob` background execution + `reconcileOrphanedJobs`), and `server/reasoning/ollamaAdapter.ts#L50-L260`:
   - `OllamaReasoningAdapter.chatJson()` uses `node:http`/`https` streaming NDJSON (`/api/chat` with `stream: true, think: false, format: "json", keep_alive: "10m", num_ctx: 8192, num_predict: 6144`).
   - Socket inactivity timeouts are disabled (`req.setTimeout(0)`, `res.setTimeout(0)`, `socket.setTimeout(0)`). Only initial TCP connection establishment is guarded (`15,000 ms`) or explicit user cancellation (`AbortController` via `POST /api/projects/:id/analysis/jobs/:jobId/cancel`).
   - **Important Runtime Nuance Observed**: Even in **Online Mode**, `pipeline.ts` (`cmd_index`) and `rag.ts` (`cmd_query`) attempt to call local Ollama (`nomic-embed-text`) for vector embeddings; if Ollama is offline, vector indexing logs a warning and degrades gracefully to SQLite keyword search rather than failing Online extraction/analysis.

### 17.2 Online vs. Offline Processing Comparison

| Dimension | Online Mode (`processing_mode = 'online'`) | Offline Mode (`processing_mode = 'offline'`) |
|---|---|---|
| **Reasoning Provider & Model** | Sarvam AI (`SARVAM_CHAT_MODEL`, default `sarvam-105b`) | Local Ollama (`OLLAMA_MODEL`, default `qwen3:8b`) |
| **Document / OCR Engine** | Sarvam Document AI (`/doc-ai/v1/job/parse`, `.pdf`, `.docx`, `.png`, `.jpg`) + local `chardet` for `.txt` | Local Python worker: PyMuPDF (`fitz`), `python-docx`, `chardet`, Pillow + Ollama `glm-ocr:latest` |
| **Credential Management** | Backend env `SARVAM_API_KEY` (`api-subscription-key` header) | No external API key; connects to `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`) |
| **Invocation Pattern** | HTTPS `POST /v1/chat/completions` (`response_format: { type: "json_object" }`, `temperature: 0.1`, `max_tokens: 8192`, `reasoning_effort: "low"`, 120s fetch timeout) | Streaming NDJSON `POST /api/chat` (`stream: true`, `think: false`, `format: "json"`, `num_ctx: 8192`, `num_predict: 6144`, no generation timeout) |
| **Availability Check** | `GET https://api.sarvam.ai/v2/models` (8s timeout) | `GET {ollama_base_url}/api/tags` verifying `qwen3:8b` is installed (5s timeout) |
| **Vector Embeddings (RAG)** | Local Ollama `nomic-embed-text` + ChromaDB (graceful fallback to SQLite keyword search if Ollama unavailable) | Local Ollama `nomic-embed-text` + ChromaDB (graceful fallback to SQLite keyword search if Ollama unavailable) |
| **Data Residency** | Sends source files/text to Sarvam AI cloud API | 100% local inference and OCR on host machine |

---

## 18. Requirement Intelligence Engine

Implemented in `server/reasoning/engine.ts`, `prompts.ts`, `validator.ts`, and `sarvamAdapter.ts` (`extractJsonObject`, `repairTruncatedJson`).

### 18.1 Deterministic vs. AI-Generated Responsibilities

| Stage | Responsibility | Execution Type |
|---|---|---|
| **1. Source Readiness Wait** | Poll `source_documents` up to 60s until extraction/indexing finishes; reject if any source `Failed` or has empty text | Deterministic (`engine.ts#L310-L388`) |
| **2. Hybrid Evidence Retrieval** | Fetch top-8 `ragPassages` balancing coverage across all project sources | Deterministic + Ollama Embeddings (`rag.ts`) |
| **3. Batching Strategy** | Single pass if `<= 30` evidence units and `<= 3,500` chars; otherwise hierarchical batches (`<= 30` units / `<= 3,500` chars) | Deterministic (`engine.ts#L463-L549`) |
| **4. Requirement Extraction & Classification** | Extract `summary`, `requirements` (`confirmed`, `unclear`, `missing`, `conflicting`), `vague_terms`, `missing_information`, `conflicts`, `open_decisions` | **AI LLM** (`SarvamReasoningAdapter` / `OllamaReasoningAdapter` via `ANALYSIS_SYSTEM_PROMPT`) |
| **5. JSON Sanitization & Repair** | Strip `<think>` blocks/fences, repair trailing commas or truncated JSON containers; retry once on `SyntaxError` | Deterministic (`sarvamAdapter.ts#L22-L97`) |
| **6. Hallucination & Grounding Guard** | Verify every quote against `combinedSourceNorm`; strip evidence from `missing` items; downgrade `confirmed` → `unclear` if 0 verified quotes OR quote contains any of 15 `VAGUE_TERMS_LEXICON` phrases; scan evidence for unflagged vague phrases; merge/deduplicate batches | Deterministic (`validator.ts#L139-L551`) |
| **7. Multi-Source Coverage Recovery** | Re-run targeted analysis for any eligible source missing from `coveredSources` and merge via `mergeValidatedAnalyses` | Deterministic orchestration + **AI LLM** (`engine.ts#L551-L601`) |
| **8. Manual Edit Protection & Diffing** | Preserve `manually_edited` / `user_approved` requirements across re-analyses unless `confirm_replace_approved = true`; compute `AnalysisDiff` | Deterministic (`engine.ts#L639-L776`) |

*Note on Budget, Timeline, Scope, Constraints*: BriefReady does not use rigid separate extractors for budget or timeline during AI analysis—instead, the LLM assigns free-form `category` strings (e.g., `Core Functionality`, `Timeline`, `Budget`, `Scope Conflict`, `Missing Information`) and `priority` (`high`, `medium`, `low`), and the Brief Generator later maps requirements into the 13 brief sections using keyword regexes. No numeric confidence score is assigned to requirements.

---

## 19. Clarification Centre

Implemented in `server/reasoning/clarifications.ts`, `server/routes/analysis.ts#L429-L965`, and `src/pages/app/ClarificationsPage.tsx`:

1. **Two-Stage Question Generation (`generateValidatedClarifications`)**:
   - **Stage A**: Filters `requirements` where `status !== 'confirmed'`, validates LLM-supplied `clarification_question` (`length >= 12`, non-filler via `isUsableQuestion()`), and deduplicates normalized questions.
   - **Stage B Recovery**: Any unresolved requirement lacking a valid question is sent to `adapter.generate_clarification_questions_focused()` (`FOCUSED_CLARIFICATION_SYSTEM_PROMPT`); any remaining gaps receive deterministic evidence-grounded templates (`buildDeterministicFallbackQuestion()`).
   - Previously resolved clarifications matching by normalized title carry forward `status: 'resolved'` and `client_reply`.
2. **6-State Clarification Workflow**: `clarifications` rows track `workflow_status` (`open`, `ready_to_send`, `sent`, `response_received`, `resolved`, `closed_without_answer`), `freelancer_review_status` (`not_reviewed`, `reviewed`, `addressed`, `deferred`), `user_edited_question`, `sent_question_snapshot` (auto-snapshotted when marked `sent`), and `client_reply`.
3. **Client Response Recording & AI Proposal Analysis**:
   - Freelancer pastes actual client reply (`PATCH .../clarifications/:clarId` with `record_response: true`, rejecting empty replies with `400`).
   - Clicking AI Response Analysis invokes `POST .../clarifications/:clarId/analyze-response` (`adapter.analyze_client_response()`), returning a `ClientResponseProposal` (`summary`, `confirms`, `changes`, `still_unresolved`, `contradictions`, `suggested_status`, `suggested_title`, `suggested_description`, `resolves_clarification`) stored in `proposed_update_json`.
   - Clicking Apply invokes `POST .../clarifications/:clarId/apply-proposal`, updating the linked `requirements` row (appending `ev_reply_<clarId>` as verified evidence, setting `manually_edited = 1`, logging to `requirement_revisions`) and optionally resolving the clarification (logging to `clarification_revisions`).
4. **Workspace Bidirectional Sync**: Manually editing a requirement status in `WorkspacePage.tsx` (`PATCH .../requirements/:reqId`) automatically resolves (`confirmed` or `rejected`) or reopens/inserts (`unclear`/`missing`/`conflicting`) its linked `clarifications` row and updates `projects.status_label`.

---

## 20. Structured Project Brief Generation

Implemented in `server/briefs/generator.ts`, `server/briefs/exporter.ts`, `server/python/export_worker.py`, `server/routes/briefs.ts`, and `src/pages/app/BriefStudioPage.tsx`.

- **Deterministic 13-Section Synthesis (`build13Sections`)**: Although `SarvamReasoningAdapter` and `OllamaReasoningAdapter` expose `generate_brief_sections()` (returning 4 summary sections during `runProjectAnalysis`), the persisted brief in `brief_drafts` is built **deterministically** by `generateOrUpdateProjectBrief()` from the latest `analyses`, active (non-rejected) `requirements`, `clarifications`, and `source_documents`:
  1. `Project Overview`
  2. `Executive Summary`
  3. `Confirmed Scope`
  4. `Design and Content Requirements` (regex-filtered requirements)
  5. `Technical Requirements` (regex-filtered requirements)
  6. `Timeline and Milestones` (regex-filtered requirements)
  7. `Roles and Responsibilities` (regex-filtered requirements)
  8. `Budget and Commercial Details` (regex-filtered requirements)
  9. `Unclear Requirements` (plus `vague_terms`)
  10. `Conflicting Requirements` (presents both statements neutrally without auto-picking a winner)
  11. `Missing Information` (explicitly marked `"To be confirmed"`)
  12. `Clarification Checklist` (all open clarifications)
  13. `Evidence Appendix` (all project sources + deduplicated verbatim evidence quotes)
- **Manual Edit Preservation & Evidence Warnings**: Re-generating a brief (`preserveManualEdits = true`) preserves any section with `manually_edited = true` and custom sections (`is_custom = true`). Editing content beyond `generated_content` or stored `evidence_refs` triggers `computeSectionEvidenceWarning()` (`"Edited text may go beyond the original source evidence..."`).
- **Actionable Checklist, Versioning & Multi-Format Export**: Generates `brief_checklist_items` (`Confirmed Deliverable`, `Unresolved Decision`, `Client Clarification`, plus custom tasks), creates immutable `brief_versions` snapshots (`POST .../versions`, `POST .../versions/:versionId/restore`), supports 500ms debounced autosave (`PUT /api/projects/:id/brief`), and exports to `MD`, `TXT` (Node.js), `DOCX` (`python-docx`), and `PDF` (`PyMuPDF` A4 layout) stored in `server/data/exports/` and uploaded to `briefready-generated`.
- **Scope Boundary**: Round 2 Brief Studio covers structured 13-section briefs and exports; Round 3's native template-driven `DocumentStudioPage` and `PdfEditorPage` remain non-functional placeholder screens.

---

## 21. Database Architecture and Storage

BriefReady uses a **dual-database persistence model**:
1. **Local SQLite (`server/db.ts`, `node:sqlite` `DatabaseSync`)** at `server/data/briefready.db` (WAL mode, `PRAGMA foreign_keys = ON`, 16 ordered SQL migrations `001_initial.sql` through `016_marketplace_drop_legacy_users_fk.sql`).
2. **Supabase PostgreSQL (`server/cloudSync.ts`, `pg.Pool`)** synchronized automatically via `syncProjectToCloud()`, `syncWorkspaceToCloud()`, `syncMarketplaceToCloud()`, and hydrated lazily via `hydrateUserFromCloud()`, `hydrateWorkspacesForUser()`, and `hydrateMarketplaceFromCloud()`.
3. **Supabase Private Object Storage (`server/supabase.ts`)**: Two private buckets (`briefready-originals` max 25 MB; `briefready-generated` max 50 MB) accessed via user-JWT RLS or signed URLs (`expiresInSeconds` clamped `30–900`, default `120`).

### 21.1 Core Tables & Relationships

- **Auth & Profiles (Supabase Postgres)**: `auth.users` → `public.profiles` (`id`, `email`, `full_name`, `avatar_url`, `role` ∈ `{'freelancer','client'}`, `auth_provider`, `onboarding_completed`, `account_status`). Legacy SQLite `users` and `sessions` tables were dropped by `009_remove_legacy_sqlite_auth.sql`.
- **Collaboration**: `workspaces` (`owner_id`) → `workspace_members` (`workspace_id`, `user_id`, `role`, `status`, `project_scope`), `workspace_invitations` (`token_hash` SHA-256, `status`, `delivery_status`, `expires_at`), `workspace_project_access` (`project_id`, `user_id`, `permission`), `workspace_activity`.
- **Project Intelligence**: `projects` (`owner_id`, `workspace_id`) → `project_processing_config` (1:1), `source_documents` (`storage_bucket`, `storage_object_path`), `source_extractions`, `processing_jobs`, `content_blocks`, `evidence_units`, `evidence_chunks`, `analyses`, `analysis_jobs`, `requirements`, `requirement_revisions`, `clarifications`, `clarification_revisions`, `brief_drafts`, `brief_versions`, `brief_checklist_items`, `brief_exports`.
- **Client & Marketplace**: `marketplace_profiles` (`user_id`, `account_role`, `allow_client_view_profile`, `show_briefready_projects`), `marketplace_listings` (`owner_id`, `status`, `lifecycle_status`, budget/timeline fields), `marketplace_attachments`, `marketplace_applications` (`UNIQUE(listing_id, applicant_id)`, `is_shortlisted`, `status_history_json`), `marketplace_messages`, `client_profiles`, `client_shortlisted_freelancers` (`UNIQUE(client_id, freelancer_id)`), `client_projects` (`client_id`, `freelancer_id`, `listing_id`, `application_id` UNIQUE), `client_project_activity`, `opportunity_invitations` (`UNIQUE(listing_id, freelancer_id)`).
- **Schema Evolution Note**: `supabase/migrations/202612060001_briefready_schema_and_rls.sql` initially defined early table names (`project_processing_configs`, `evidence_items`, `requirement_evidence`, `briefs`, `generated_documents`), whereas the active runtime and `cloudSync.ts` / `202612070002` / `202612070007` operate on `project_processing_config`, `content_blocks`, `evidence_units`, `evidence_chunks`, `brief_drafts`, `brief_checklist_items`, and `brief_exports`.

---

## 22. Security, Privacy and Access Control

- **Authentication**: Supabase Auth (PKCE flow, `persistSession: true`, `autoRefreshToken: true`) supporting Email/Password, Google OAuth, and GitHub OAuth. No guest accounts are ever issued.
- **JWT Verification (`server/supabase.ts#L223-L311`)**: `verifySupabaseAccessToken()` rejects expired JWTs immediately, hashes tokens (SHA-256) for a bounded 60-second in-memory cache (`max 1000`), verifies signature via `client.auth.getUser(token)`, and hydrates canonical `public.profiles` via user-scoped RLS client—rejecting any user whose `account_status !== 'active'` or `role` is invalid.
- **Role Immutability & Privilege Separation**:
  - Postgres trigger `trg_profiles_protect_fields` (`protect_profiles_immutable_fields()`) raises SQLSTATE `42501` if an authenticated user attempts to alter `id`, `email`, `role`, `auth_provider`, `account_status`, or `created_at` directly.
  - `POST /api/auth/complete-oauth-role` permits switching from `freelancer` to `client` **only** for Google/GitHub OAuth users created `< 5 minutes` ago with zero existing activity and `onboarding_completed = false`.
  - Express `requireFreelancer` / `requireClient` and frontend `RequireAuth` enforce workspace isolation.
- **Row Level Security (Supabase Postgres)**: `supabase/migrations/202612070001`–`202612070008` revoke `PUBLIC`/`anon` access and enable RLS across all domain, collaboration, marketplace, and client tables using `SECURITY DEFINER` helpers (`can_read_project`, `can_edit_project`, `is_workspace_member`, `is_workspace_manager`, `is_listing_owner`, `is_application_participant`) to prevent infinite RLS recursion (`202612070005`).
- **Private Storage RLS**: `storage.objects` policies on `briefready-originals` and `briefready-generated` enforce `{user_id}/{project_id}/...` path prefixes, reject `..` / `//` / `\`, and check `auth.uid()` or `can_read_project()` / `can_edit_project()`.
- **Backend-Only Secrets**: `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `BRIEFREADY_ENCRYPTION_KEY`, `SARVAM_API_KEY`, and `RESEND_API_KEY` are never prefixed with `VITE_`. `sanitizeConfig()` strips `encrypted_api_key`, `key_iv`, and `key_auth_tag` before returning project config JSON.
- **Identified Security Limitations**:
  1. Operational API reads/writes hit local SQLite via Express `assertProjectAccess` / `assertOwnedListing` / `assertOwnedProject` middleware rather than querying Supabase Postgres directly with the user JWT, so backend authorization correctness relies on Express guards + Postgres RLS as defense-in-depth for cloud sync.
  2. `POST /api/client/opportunities` attachment downloads via `GET /api/marketplace/attachments/:id` use `useAdmin: true` in `createPrivateSignedUrl` after Express verifies listing status/ownership (`marketplace.ts#L293-L297`).
  3. Sliding-window rate limiters (`server/index.ts`, `workspaces.ts`) are in-memory `Map`s, so limits are per-process and reset on restart.

---

## 23. Testing, Integration and Validation

### 23.1 Checks Executed in This Read-Only Audit

| Check / Test File | Scope & Scenarios Validated | Execution Status in Audit | Result |
|---|---|---|---|
| `npx tsc --noEmit` | Strict TypeScript type-checking across `src/` | Executed | **Passed** (exit `0`) |
| `server/auth-context.test.ts` | 5 tests: unauthenticated init, DB profile hydration, suspended/deleted/wrong-role rejection, network error distinction, `SIGNED_OUT` race condition | Executed (`npx tsx --test`) | **5/5 Passed** |
| `server/auth-ui.test.ts` | 4 tests: login/signup/forgot/reset form validation, safe error mapping, OAuth/email utilities, `AuthPage` source audit | Executed (`npx tsx --test`) | **4/4 Passed** |
| `server/cloudSync.test.ts` | 1 test: SQLite legacy `users`/`sessions` dropped, `BRIEFREADY_DB_PATH` disables cloud sync, expired/malformed JWT rejection | Executed (`npx tsx --test`) | **1/1 Passed** |
| `server/frontend-auth-foundation.test.ts` | 5 tests: Vite Supabase env validation, PKCE config, redirect allowlist, OAuth utilities, listener cleanup | Executed (`npx tsx --test`) | **5/5 Passed** |
| `server/phase2-routes-and-api.test.ts` | 4 tests: `evaluateRouteAccess`, open-redirect guard, single-flight `401` refresh executor, authenticated blob download helpers | Executed (`npx tsx --test`) | **4/4 Passed** |
| `server/sidebar.test.ts` | 1 test: `APP_NAVIGATION_CONFIG` 5 sections, 16 items, route builder behavior | Executed (`npx tsx --test`) | **1/1 Passed** |

### 23.2 Integration Test Suites Present in Repository (Not Executed Here)

The following **16 test files** in `server/` were inspected (`Select-String` + header inspection) and **not executed** during this read-only audit because they provision live users in Supabase Auth via `supabaseAdmin.auth.admin.createUser` (`server/testAuthHelper.ts`) and/or invoke external Sarvam AI / local Ollama services:

- `acceptance.test.ts`: Phase 1 project creation, processing config, and source ingestion acceptance suite.
- `ai-routing.test.ts`: Online vs. Offline AI routing and centralized credential resolution.
- `auth-phase1.test.ts`: Environment secret isolation, Supabase auth enforcement, and RLS boundary checks.
- `clarifications.test.ts`: Clarification lifecycle, response recording, AI response analysis, and proposal application.
- `client-workspace.test.ts`: End-to-end Client Workspace API, opportunity lifecycle, shortlisting, applications, client projects, conversations, and RLS tests.
- `marketplace.test.ts`: Marketplace listings, profiles, applications, private chat, and owner controls.
- `multisource.test.ts`: Multi-source consolidation, coverage recovery, and cross-source conflict detection.
- `phase2.test.ts`: Document intelligence, PyMuPDF/DOCX/TXT/OCR extraction, and RAG search.
- `phase3.test.ts`: Requirement validation/hallucination guard, Sarvam error handling, streaming Ollama resilience, and 2-stage clarification recovery.
- `phase4.test.ts`: Requirement revisions, manual edit protection, and re-analysis diffs.
- `phase5.test.ts`: 13-section Brief Studio generation, checklist CRUD, version snapshots/restore, and PDF/DOCX/MD/TXT export.
- `phase6.test.ts`: Security headers, cross-origin guard, ownership isolation, secret redaction, and upload validation.
- `post-merge-audit.test.ts`: 5-part post-merge integration audit across auth, workspaces, marketplace, client workspace, and intelligence.
- `supabase.test.ts`: Supabase storage buckets, signed URLs, and path-traversal guards.
- `sweet-crumbs.test.ts`: Long-running offline Ollama lifecycle, orphaned job recovery, and polling.
- `team-collaboration.test.ts`: 5 suites covering workspace creation, invitations, RBAC roles, project grants, and activity logs.

---

## 24. Deployment and Runtime Architecture

- **Local Development**: `npm run dev` runs `concurrently` launching Vite dev server (`vite`, port `5173`, proxying `/api` → `http://127.0.0.1:4000`) and Express API (`tsx watch server/index.ts`, `PORT` default `4000`, `HOST` default `0.0.0.0`).
- **Build & Preview**: `npm run build` (`tsc -b && vite build` outputting static assets to `dist/`); `npm run preview` (`vite preview`). Note: No `Dockerfile`, `vercel.json`, `render.yaml`, or CI/CD workflow file exists in the repository root.
- **Database & Storage**: Local SQLite (`server/data/briefready.db`) + local ChromaDB (`server/data/chroma/chroma.sqlite3`) + local file storage (`server/storage/sources`, `server/data/exports`) paired with hosted Supabase project (`pepwlefcuawgxoxdmlyo` in `supabase/config.toml`), Postgres connection via `DATABASE_URL` (with automatic fallback to Supabase pooler host `aws-1-ap-northeast-2.pooler.supabase.com:5432` on DNS/network errors in `cloudSync.ts`), and private Storage buckets.
- **Local AI Services**: Ollama HTTP server (`OLLAMA_BASE_URL`, default `http://localhost:11434`) hosting `qwen3:8b`, `glm-ocr:latest`, and `nomic-embed-text`. Python `3.11` runtime (`python` on `PATH`) invoked via `execFile`/`spawn` for `intelligence_worker.py` and `export_worker.py`.
- **External Cloud Services**: Sarvam AI (`https://api.sarvam.ai`, `SARVAM_API_KEY`, `sarvam-105b` + Document AI), Supabase Auth/Postgres/Storage, and Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_BASE_URL`) for workspace team invitations.
- **Health Check**: `GET /api/health` returns `{ ok: true, service: "briefready-api" }`.
- **Known Deployment Limitations**: Express does not serve `dist/` static frontend assets in production; local SQLite and ChromaDB require persistent disk on the API host; Python `3.11` with `PyMuPDF`, `python-docx`, `chromadb`, `chardet`, and `Pillow` must be installed on the API host; and `cloudSync.ts` suppresses cloud sync when `BRIEFREADY_DB_PATH` is set or `BRIEFREADY_DISABLE_CLOUD_SYNC=true`.

---

## 25. Technology Stack and Dependencies

| Layer | Technology | Verified Version | Purpose | Implementation Evidence |
|---|---|---|---|---|
| **Frontend UI** | React + React DOM | `19.0.0` | Component rendering & SPA | `package.json`, `src/App.tsx` |
| **Language** | TypeScript | `~5.7.2` | Strict static typing (frontend & backend) | `package.json`, `tsconfig.json` |
| **Build & Dev** | Vite + `@vitejs/plugin-react` | `6.2.0` / `4.3.4` | Bundling, HMR, `/api` dev proxy | `package.json`, `vite.config.ts` |
| **Routing** | `react-router-dom` | `7.18.7` | Client-side routing & role guards | `src/App.tsx`, `RequireAuth.tsx` |
| **Styling & Motion** | Tailwind CSS + `framer-motion` + `lucide-react` | `3.4.17` / `12.4.7` / `0.475.0` | Design system, animations, iconography | `tailwind.config.ts`, `src/components/` |
| **Backend API** | Express + `tsx` | `5.3.0` / `4.23.15` | REST API & TypeScript runtime | `server/index.ts`, `package.json` |
| **File Uploads** | `multer` | `2.5.0` | Multipart upload validation & disk storage | `server/routes/sources.ts`, `marketplaceHelpers.ts` |
| **Local DB** | Node.js `node:sqlite` (`DatabaseSync`) | Built-in | Primary local operational SQLite DB | `server/db.ts` |
| **Cloud DB** | PostgreSQL (`pg`) + Supabase | `8.23.1` | Cloud mirror, hydration, and RLS tables | `server/cloudSync.ts`, `supabase/migrations/` |
| **Auth & Storage** | `@supabase/supabase-js` | `2.120.0` | PKCE Auth, JWT validation, private buckets | `src/lib/supabaseClient.ts`, `server/supabase.ts` |
| **Email** | Resend (`resend`) | `6.42.0` | Workspace team invitation emails | `server/services/emailService.ts` |
| **Online AI & Doc AI** | Sarvam AI (`sarvam-105b`, `/doc-ai/v1`) | REST v1 / v2 | Cloud reasoning & PDF/DOCX/image parsing | `server/reasoning/sarvamAdapter.ts`, `sarvamDocAi.ts` |
| **Offline AI & OCR** | Ollama (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`) | Local HTTP API | Local reasoning, scanned PDF/image OCR, embeddings | `ollamaAdapter.ts`, `intelligence_worker.py` |
| **Document Parsing & Export** | PyMuPDF (`fitz`), `python-docx`, `chardet`, Pillow | `2.2` / `1.2.0` / `7.7.0` / `13.0.0` | Extraction & PDF/DOCX export generation | `intelligence_worker.py`, `export_worker.py` |
| **Vector Database** | ChromaDB (`chromadb`) | `1.5.9` | Persistent per-project vector collections | `intelligence_worker.py`, `server/data/chroma/` |
| **Testing** | Node `node:test` + `tsx --test` | Built-in | Unit and integration test execution | `server/*.test.ts` |

---

## 26. Implementation Status, Limitations and Round 3 Roadmap

### 26.1 Round 2 Implementation Matrix

| Feature Area | Status | Notes / Evidence |
|---|---|---|
| Dual-Role Auth (`freelancer` / `client`) & Route Guards | **Implemented and verified** | Verified via `auth-context.test.ts`, `auth-ui.test.ts`, `RequireAuth`, and live redirect tests |
| Freelancer Dashboard, Projects, Overview, History | **Implemented and verified** | Live screenshots `02`, `05`, `08`; 15 projects and 16 analyses observed |
| Multi-Source Ingestion & Background Pipeline | **Implemented and verified** | `sources.ts` + `pipeline.ts` inspected; multi-source project `prj_c09071b8-501` verified live |
| Document Extraction & OCR (Sarvam Doc AI & PyMuPDF/GLM-OCR) | **Implemented, runtime verification incomplete** | Code & Python libs verified (`2.2`, `1.2.0`, `7.7.0`, `13.0.0`); live OCR/DocAI run not executed in audit |
| Hybrid RAG (ChromaDB + `nomic-embed-text` + SQLite keyword) | **Implemented, runtime verification incomplete** | Code & `server/data/chroma/chroma.sqlite3` verified; live query not executed |
| Requirement Intelligence Engine & Hallucination Guard | **Implemented and verified** | Live 45 requirements + evidence quotes verified in `06`; `validator.ts` inspected |
| Clarification Centre & AI Response Analysis | **Implemented and verified** | Live `/app/clarifications/prj_c09071b8-501` verified (19 open items); routes inspected |
| 13-Section Brief Studio, Versioning & Export (`PDF/DOCX/MD/TXT`) | **Implemented and verified** | Live `07_clarification_and_project_brief.png` verified; `server/data/exports/` artifacts present |
| Freelancer Marketplace (Opportunity Discovery & Chat) | **Implemented and verified** | Live `04_freelancer_marketplace.png` verified; `marketplace.ts` inspected |
| Client Workspace (14 Pages + `/api/client/*`) | **Implemented, runtime verification incomplete** | `03_client_workspace.png` verified live on empty Client account; populated mutations verified in code/`client-workspace.test.ts` |
| Freelancer UI for Received Invitations & Assigned Client Projects | **Partially implemented** | Backend `/api/marketplace/invitations` & `/assigned-projects*` exist; no React UI renders them yet |
| Automated Client Project → Freelancer AI Workspace Bridge | **Not implemented** | `client_projects` and `projects` are decoupled; freelancer manually creates AI workspace project |
| Real-Time WebSockets & Payment/Escrow Processing | **Not implemented** | Messaging uses 5-second HTTP polling; no payment/escrow/invoicing exists |

### 26.2 Round 3 Future Scope (Strictly Separate from Round 2)

The following capabilities exist only as placeholder stubs or static mock catalogs in Round 2 and belong to **Round 3**:
- **Native Template-Driven Document Studio** (`/app/documents/:id`, `DocumentStudioPage.tsx` stub).
- **Template Gallery Editing Integration** (`/app/templates`, `TemplateGalleryPage.tsx` using static `DOCUMENT_TEMPLATES` in `src/data/mockPhase3.ts`).
- **Editable Professional Document Layouts & Rich Document Editing** (`src/components/app/phase3/DocumentCanvas.tsx`, `DocumentToolbar.tsx`, `DocumentPropertiesPanel.tsx` are unused in active routes).
- **Advanced PDF Editor for Imported PDFs** (`/app/pdf-editor/:id`, `PdfEditorPage.tsx` stub; `PDFCanvas.tsx`, `PDFToolbar.tsx`, `AnnotationPanel.tsx` unmounted).
- **Unified Multi-Document Versioning & Export Workflows** beyond the Round 2 Brief Studio (`brief_versions`).

---

## 27. Technical Diagram Specifications

### Diagram 1 — Overall BriefReady System Architecture
- **Purpose**: Illustrate the full-stack topology connecting the React SPA, Express API, authentication, dual databases, object storage, Python intelligence/export workers, vector database, and Online/Offline AI engines.
- **Exact Components & Entities**: Browser Client (React 19 SPA: Marketing Site, Client Workspace `/client/*`, Freelancer Workspace `/app/*`, Marketplace), Vite/Express Gateway (`/api`), Auth Middleware (`requireUser`, `requireFreelancer`, `requireClient`), Express Routers, SQLite (`briefready.db`), Supabase Postgres (`cloudSync.ts`), Supabase Auth & Private Storage (`briefready-originals`, `briefready-generated`), Python Workers (`intelligence_worker.py`, `export_worker.py`), ChromaDB (`server/data/chroma`), Sarvam AI (`sarvam-105b`, Document AI), Ollama (`qwen3:8b`, `glm-ocr:latest`, `nomic-embed-text`), Resend Email API.
- **Trust & Authorization Boundaries**: Browser only holds `VITE_SUPABASE_PUBLISHABLE_KEY` and user JWT; all secret keys (`SARVAM_API_KEY`, `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `DATABASE_URL`) remain strictly behind the Express backend boundary.
- **Major Connections**: Browser calls Express with `Bearer <JWT>`; Express validates JWT against Supabase Auth + `public.profiles`, enforces role/project access, reads/writes local SQLite, mirrors asynchronously to Supabase Postgres, invokes Python workers via stdin/CLI, and routes AI calls strictly by `project_processing_config.processing_mode`.

```mermaid
flowchart TB
  subgraph Browser["Browser Client (React 19 + Vite 6)"]
    Landing["Public Marketing & Auth (/ , /login, /signup)"]
    ClientUI["Client Workspace (/client/*)"]
    FreelancerUI["Freelancer Workspace (/app/*)"]
    MarketUI["Marketplace (/app/marketplace, /client/marketplace)"]
  end

  subgraph Backend["Express 5 Backend (server/index.ts :4000)"]
    AuthMW["Auth & Role Guards (requireUser, requireFreelancer, requireClient)"]
    Routers["API Routers (projects, sources, rag, analysis, briefs, workspaces, client, marketplace)"]
    RouterAI["AI Provider Router (server/reasoning/router.ts)"]
    CloudSync["Cloud Mirror (server/cloudSync.ts)"]
  end

  subgraph LocalData["Local Persistence & Python Workers"]
    SQLite["SQLite WAL (server/data/briefready.db)"]
    LocalFiles["Local Files (storage/sources, data/exports)"]
    PyWorker["Python Worker (intelligence_worker.py, export_worker.py)"]
    Chroma["ChromaDB (server/data/chroma/br_proj_*)"]
  end

  subgraph External["Cloud & Local AI Services"]
    SupaAuth["Supabase Auth (PKCE + OAuth)"]
    SupaPG["Supabase PostgreSQL (RLS)"]
    SupaStorage["Supabase Private Storage (originals, generated)"]
    Sarvam["Sarvam AI Cloud (sarvam-105b & Doc AI)"]
    Ollama["Local Ollama (qwen3:8b, glm-ocr:latest, nomic-embed-text)"]
    Resend["Resend Email API"]
  end

  Browser -->|"HTTPS + Bearer JWT"| AuthMW
  Browser <-->|"PKCE Auth"| SupaAuth
  AuthMW --> Routers
  Routers --> SQLite
  Routers --> LocalFiles
  Routers --> RouterAI
  Routers --> PyWorker
  Routers --> Resend
  PyWorker --> Chroma
  PyWorker -->|"Embeddings & GLM OCR"| Ollama
  RouterAI -->|"Online Mode"| Sarvam
  RouterAI -->|"Offline Mode"| Ollama
  Routers -->|"Upload / Signed URL"| SupaStorage
  CloudSync <-->|"pg Mirror & Hydrate"| SupaPG
  SQLite --- CloudSync
```

### Diagram 2 — Complete Two-Sided Platform Architecture
- **Purpose**: Show separation and shared data touchpoints between Client Workspace, Freelancer Workspace, Marketplace, and Team Collaboration under dual-role guards.
- **Exact Components**: `ClientShell` (`/client/*`), `AppShell` (`/app/*`), `clientRouter`, `marketplaceRouter`, `workspacesRouter`, `projectsRouter`, `marketplace_profiles`, `marketplace_listings`, `marketplace_applications`, `marketplace_messages`, `client_shortlisted_freelancers`, `client_projects`, `opportunity_invitations`, `projects`.
- **Trust Boundaries**: Role-enforced boundary (`role = 'client'` vs `role = 'freelancer'`); `profileForClient()` privacy filter (`allow_client_view_profile`, `show_briefready_projects`); workspace RBAC (`owner`/`admin`/`editor`/`viewer`).

```mermaid
flowchart LR
  subgraph ClientSide["Client Side (role = 'client')"]
    CShell["ClientShell (14 Pages)"]
    CRouter["/api/client/* (requireClient)"]
  end

  subgraph SharedMarket["Shared Marketplace & Hiring Data"]
    MListings["marketplace_listings & attachments"]
    MProfiles["marketplace_profiles (opt-in privacy)"]
    MApps["marketplace_applications & messages"]
    CShortlist["client_shortlisted_freelancers & invitations"]
    CProjects["client_projects & activity"]
  end

  subgraph FreelancerSide["Freelancer Side (role = 'freelancer')"]
    FShell["AppShell (/app/*)"]
    MRouter["/api/marketplace/* (requireUser)"]
    PRouter["/api/projects/* & /api/workspaces/* (requireFreelancer)"]
    AIProjects["BriefReady AI Projects (projects, sources, analyses, briefs)"]
  end

  CShell --> CRouter
  CRouter --> MListings
  CRouter -->|"allow_client_view_profile = 1"| MProfiles
  CRouter --> MApps
  CRouter --> CShortlist
  CRouter --> CProjects

  FShell --> MRouter
  FShell --> PRouter
  MRouter -->|"status = 'open'"| MListings
  MRouter --> MProfiles
  MRouter --> MApps
  MRouter -.->|"Backend only (no UI panel yet)"| CProjects
  PRouter --> AIProjects
```

### Diagram 3 — Client-to-Freelancer Opportunity Lifecycle
- **Purpose**: Trace transitions from opportunity creation through application, shortlisting, chat, project creation, and the manual handoff boundary to the AI Workspace.
- **Exact States & Transitions**: `draft` → `open` (`paused` / `closed` toggles); `opportunity_invitations` (`sent` → `applied`); `marketplace_applications` (`submitted` ↔ `changes_requested` → `accepted` | `declined`); `client_projects` (`pending_start` → `active` → `on_hold` / `completed` / `cancelled`); manual jump to `projects`.

```mermaid
sequenceDiagram
  actor Client
  participant ClientAPI as "/api/client/*"
  participant DB as "SQLite / Postgres"
  participant MarketAPI as "/api/marketplace/*"
  actor Freelancer

  Client->>ClientAPI: POST /opportunities (draft or open)
  ClientAPI->>DB: Insert marketplace_listings (lifecycle_status='open', status='open')
  opt Optional Talent Invite
    Client->>ClientAPI: POST /freelancers/:id/invite
    ClientAPI->>DB: Insert opportunity_invitations (status='sent')
  end
  Freelancer->>MarketAPI: GET /listings?q=...&type=...
  MarketAPI-->>Freelancer: Open listings (status='open')
  Freelancer->>MarketAPI: POST /listings/:id/applications
  MarketAPI->>DB: Insert marketplace_applications ('submitted') & mark invite 'applied'
  opt Client Requests Changes
    Client->>ClientAPI: PATCH /applications/:id (changes_requested)
    Freelancer->>MarketAPI: PATCH /applications/:id (resubmit -> submitted)
  end
  opt Shortlist & Messaging
    Client->>ClientAPI: POST /shortlisted
    Client->>ClientAPI: POST /conversations/:appId/messages
    Freelancer->>MarketAPI: POST /applications/:appId/messages
  end
  Client->>ClientAPI: PATCH /applications/:id (status='accepted')
  ClientAPI->>DB: Lock status='accepted' & auto-create client_projects ('pending_start')
  Note over Freelancer,DB: Manual transition: Freelancer manually creates AI Workspace project in /app/dashboard
```

### Diagram 4 — End-to-End Freelancer Project Workflow
- **Purpose**: Show the complete freelancer journey inside BriefReady's requirement intelligence workspace.
- **Connections**: Project creation + mode selection → multi-source ingestion → background extraction/indexing → AI requirement analysis → Clarification Centre → 13-section Brief Studio → multi-format export.

```mermaid
flowchart LR
  P1["1. Create Project + Select Online/Offline Mode (POST /api/projects)"] --> P2["2. Ingest Multi-Source Inputs (/sources/message, /upload)"]
  P2 --> P3["3. Extract, Normalize & Index ChromaDB (pipeline.ts)"]
  P3 --> P4["4. Run AI Analysis (POST /analysis/run)"]
  P4 --> P5["5. Review 4-State Requirements & Evidence (/app/workspace/:id)"]
  P5 --> P6["6. Resolve Uncertainties (/app/clarifications/:id)"]
  P6 -->|"Optional Re-Run"| P4
  P6 --> P7["7. Edit & Version 13-Section Brief (/app/brief/:id)"]
  P7 --> P8["8. Export PDF / DOCX / MD / TXT (/exports)"]
```

### Diagram 5 — Multi-Source Ingestion Architecture
- **Purpose**: Detail all 5 supported input types, validation gates, storage destinations, and queueing.
- **Components**: `InputCollectionPanel.tsx`, `sourcesRouter`, Multer validator (10 files, 25 MB, `.pdf/.docx/.txt/.png/.jpg/.jpeg`), `briefready-originals` Supabase bucket, local `storage/sources/`, `source_documents`, `source_extractions`, `processing_jobs`, `enqueueSourcePipeline`.

```mermaid
flowchart TD
  UI["InputCollectionPanel.tsx"]
  UI -->|"Paste Text / WhatsApp / Email"| MsgRoute["POST /sources/message"]
  UI -->|"Files: PDF, DOCX, TXT, PNG, JPG, JPEG"| UpRoute["POST /sources/upload (Multer <=10 files, <=25MB)"]

  MsgRoute -->|"source_type='message', raw_text"| DBInsert["Insert source_documents + source_extractions + processing_jobs ('Queued')"]
  UpRoute -->|"Valid Ext & MIME"| LocalDisk["Save server/storage/sources/{projectId}/{uuid}{ext}"]
  UpRoute -->|"If Supabase Configured"| SupaOrig["Upload briefready-originals/{ownerId}/{projectId}/{sourceId}/{file}"]
  LocalDisk --> DBInsert
  SupaOrig --> DBInsert
  DBInsert --> Queue["enqueueSourcePipeline(sourceId, jobId)"]
```

### Diagram 6 — Document Processing and OCR Pipeline
- **Purpose**: Depict format-specific and mode-specific extraction branches, normalization into `content_blocks` and `evidence_units`, and error handling.
- **Connections**: `message` → `extractPastedMessageBlocks`; `online` (`pdf`/`docx`/`image` → Sarvam Doc AI, `txt` → `chardet`); `offline` (`pdf` → PyMuPDF text/tables + `glm-ocr:latest` on image-only pages, `docx` → `python-docx`, `txt` → `chardet`, `image` → Pillow + `glm-ocr:latest`).

```mermaid
flowchart TD
  Start["runSourceIntelligencePipeline(sourceId, jobId)"] --> CheckType{"source_type & mode?"}

  CheckType -->|"message"| DirectMsg["extractPastedMessageBlocks() -> line_start/end"]
  CheckType -->|"online + txt"| PyTxt1["intelligence_worker.py extract --source-type txt (chardet)"]
  CheckType -->|"online + pdf/docx/image"| SarvamDoc["parseWithSarvamDocAi() (/doc-ai/v1/job/parse -> poll -> results)"]
  CheckType -->|"offline + pdf"| PyPdf["extract_pdf(): PyMuPDF text & tables; image-only pages -> 160 DPI PNG -> Ollama glm-ocr:latest"]
  CheckType -->|"offline + docx"| PyDocx["extract_docx(): python-docx paragraphs, tables, headers/footers"]
  CheckType -->|"offline + txt"| PyTxt2["extract_txt(): chardet encoding + line ranges"]
  CheckType -->|"offline + image"| PyImg["extract_image(): Pillow verify + Ollama glm-ocr:latest"]

  DirectMsg --> Blocks["Stage 2: Persist content_blocks"]
  PyTxt1 --> Blocks
  SarvamDoc --> Blocks
  PyPdf --> Blocks
  PyDocx --> Blocks
  PyTxt2 --> Blocks
  PyImg --> Blocks

  Blocks --> EvUnits["segmentBlockIntoStatements() -> Persist evidence_units (exact_quote, location_metadata)"]
```

### Diagram 7 — RAG and Evidence Intelligence Architecture
- **Purpose**: Illustrate chunking, ChromaDB embedding storage, hybrid retrieval, multi-source balancing, and prompt/UI grounding.
- **Components**: `evidence_units`, 480-char overlapping chunker (1-statement overlap), `evidence_chunks` (SQLite), `cmd_index` (ChromaDB `br_proj_<project_id>` + `nomic-embed-text`), `searchProjectEvidence()` (semantic + keyword fusion), `buildAnalysisUserPrompt()`, `WorkspacePage` Evidence Inspector.

```mermaid
flowchart LR
  EvUnits["evidence_units"] --> Chunker["Chunker (<=480 chars, 1-statement overlap)"]
  Chunker --> SQLChunks["SQLite evidence_chunks (project_id scoped)"]
  Chunker -->|"Ollama nomic-embed-text"| ChromaIdx["ChromaDB br_proj_{project_id}"]

  Query["Analysis / POST /rag/search"] --> Sem["ChromaDB Vector Query (topK * 2)"]
  Query --> Kw["SQLite Keyword & Phrase Match"]
  Sem -->|"0.65 * semScore"| Fusion["Hybrid Fusion & Deduplication (rag.ts)"]
  Kw -->|"0.55 * keywordScore"| Fusion
  SQLChunks --> Kw
  ChromaIdx --> Sem

  Fusion -->|"1 top chunk per source first"| Context["buildAnalysisUserPrompt() + [ev_...] & [src_...]"]
  Context --> UIEv["Workspace & Brief Studio Evidence Inspector (exact quote highlight)"]
```

### Diagram 8 — Online and Offline AI Processing Architecture
- **Purpose**: Show strict provider resolution without silent fallback, streaming NDJSON for Ollama, REST JSON for Sarvam, and error/status persistence.

```mermaid
flowchart TD
  Req["Analysis / Clarify / Response Check"] --> Router["resolveReasoningAdapter(projectId)"]
  Router -->|"Read project_processing_config"| Mode{"processing_mode?"}

  Mode -->|"online (never falls back)"| SarvamKey{"SARVAM_API_KEY present?"}
  SarvamKey -->|"Missing"| Err1["Throw explicit error (Online Mode unavailable)"]
  SarvamKey -->|"Present"| SarvamAdp["SarvamReasoningAdapter (POST /v1/chat/completions, sarvam-105b, 120s timeout)"]

  Mode -->|"offline (never calls Sarvam)"| OllamaAdp["OllamaReasoningAdapter (POST /api/chat stream:true, qwen3:8b, 15s connect guard, 0s generation timeout)"]

  SarvamAdp --> Parse["extractJsonObject() + repairTruncatedJson()"]
  OllamaAdp -->|"Stream NDJSON until done=true"| Parse
  Parse --> Persist["Update analysis_jobs & persist analyses/requirements"]
```

### Diagram 9 — Requirement Intelligence Engine
- **Purpose**: Depict how raw sources and RAG passages pass through LLM reasoning, deterministic validation/hallucination guards, multi-source recovery, and manual edit preservation.

```mermaid
flowchart TD
  Inputs["All Project Sources + evidenceUnits + RAG Passages + Approved Reqs"] --> SizeCheck{"<=30 units & <=3500 chars?"}
  SizeCheck -->|"Yes"| SinglePass["Single AI call (analyze_requirements)"]
  SizeCheck -->|"No"| BatchLoop["Hierarchical Batching (<=30 units / <=3500 chars)"]

  SinglePass --> Guard["validateAndGuardAnalysis(): quote match, strip missing evidence, downgrade unquoted/vague confirmed, lexicon scan"]
  BatchLoop --> Guard
  Guard --> Merge["mergeValidatedAnalyses()"]
  Merge --> CovCheck{"Uncovered sources?"}
  CovCheck -->|"Yes"| RecPass["Targeted per-source recovery + re-merge"]
  CovCheck -->|"No"| Diff["Compute AnalysisDiff & preserve manually_edited / user_approved reqs"]
  RecPass --> Diff
  Diff --> Save["Persist analyses + requirements + original_llm_json"]
```

### Diagram 10 — Clarification Lifecycle
- **Purpose**: Show uncertainty detection, 2-stage question generation, user workflow states, AI response analysis, proposal application, and requirement synchronization.

```mermaid
stateDiagram-v2
  [*] --> Open: Generated for unclear/missing/conflicting req (2-stage LLM + template recovery)
  Open --> ReadyToSend: Freelancer edits/reviews question
  ReadyToSend --> Sent: Marked sent (snapshots sent_question_snapshot)
  Sent --> ResponseReceived: Client reply recorded (record_response=true)
  Open --> ResponseReceived: Client reply recorded directly
  ResponseReceived --> ProposalReady: POST /analyze-response (AI ClientResponseProposal)
  ProposalReady --> Resolved: POST /apply-proposal (updates requirement + attaches ev_reply_* + logs revisions)
  Open --> Resolved: Marked resolved or requirement confirmed
  Open --> ClosedWithoutAnswer: Closed without client answer
  Resolved --> Open: Reopened or requirement set unclear
```

### Diagram 11 — Database Entity Relationship Diagram
- **Purpose**: Represent actual tables and foreign-key relationships across Auth, Team Collaboration, Project Intelligence, Marketplace, and Client Workspace.

```mermaid
erDiagram
  PROFILES ||--o| WORKSPACES : owns
  PROFILES ||--o| CLIENT_PROFILES : has
  PROFILES ||--o| MARKETPLACE_PROFILES : has
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
  WORKSPACES ||--o{ WORKSPACE_INVITATIONS : issues
  WORKSPACES ||--o{ PROJECTS : scopes
  WORKSPACE_MEMBERS ||--o{ WORKSPACE_PROJECT_ACCESS : grants
  PROJECTS ||--|| PROJECT_PROCESSING_CONFIG : configures
  PROJECTS ||--o{ SOURCE_DOCUMENTS : ingests
  SOURCE_DOCUMENTS ||--o{ CONTENT_BLOCKS : parses
  CONTENT_BLOCKS ||--o{ EVIDENCE_UNITS : segments
  SOURCE_DOCUMENTS ||--o{ EVIDENCE_CHUNKS : chunks
  PROJECTS ||--o{ ANALYSES : versions
  ANALYSES ||--o{ REQUIREMENTS : extracts
  REQUIREMENTS ||--o{ REQUIREMENT_REVISIONS : audits
  ANALYSES ||--o{ CLARIFICATIONS : tracks
  CLARIFICATIONS ||--o{ CLARIFICATION_REVISIONS : audits
  PROJECTS ||--o{ BRIEF_DRAFTS : synthesizes
  BRIEF_DRAFTS ||--o{ BRIEF_VERSIONS : snapshots
  BRIEF_DRAFTS ||--o{ BRIEF_CHECKLIST_ITEMS : tracks
  BRIEF_DRAFTS ||--o{ BRIEF_EXPORTS : outputs

  PROFILES ||--o{ MARKETPLACE_LISTINGS : posts
  MARKETPLACE_LISTINGS ||--o{ MARKETPLACE_ATTACHMENTS : attaches
  MARKETPLACE_LISTINGS ||--o{ MARKETPLACE_APPLICATIONS : receives
  MARKETPLACE_APPLICATIONS ||--o{ MARKETPLACE_MESSAGES : threads
  MARKETPLACE_LISTINGS ||--o{ OPPORTUNITY_INVITATIONS : invites
  PROFILES ||--o{ CLIENT_SHORTLISTED_FREELANCERS : shortlists
  MARKETPLACE_APPLICATIONS ||--o| CLIENT_PROJECTS : creates
  CLIENT_PROJECTS ||--o{ CLIENT_PROJECT_ACTIVITY : logs
```

### Diagram 12 — Security and Deployment Architecture
- **Purpose**: Illustrate authentication boundaries, RLS enforcement, private Storage isolation, backend-only secret confinement, and deployment runtime separation.

```mermaid
flowchart TB
  subgraph Untrusted["Public Internet / Browser Zone"]
    User["User Browser (VITE_SUPABASE_PUBLISHABLE_KEY only)"]
  end

  subgraph AuthZone["Supabase Auth & Storage Plane"]
    AuthSvc["Supabase Auth (PKCE, Google/GitHub OAuth, Email)"]
    StorageSvc["Private Storage Buckets (RLS foldername[1]=uid or can_read_project)"]
    PostgresRLS["Supabase Postgres (RLS enabled, trg_profiles_protect_fields)"]
  end

  subgraph ServerZone["Trusted Backend Host (Express + Python + Local Stores)"]
    Express["Express API (Headers, Origin Guard, Rate Limiter, Bearer JWT Verify)"]
    Secrets["Backend-Only Env (SARVAM_API_KEY, SUPABASE_SECRET_KEY, DATABASE_URL, RESEND_API_KEY, ENCRYPTION_KEY)"]
    LocalStores["SQLite + ChromaDB + Local Disk"]
    LocalOllama["Local Ollama (127.0.0.1:11434)"]
  end

  User -->|"PKCE Login"| AuthSvc
  User -->|"HTTPS + JWT (No API Keys)"| Express
  Express -->|"Verify JWT & RLS Profile"| AuthSvc
  Express --- Secrets
  Express --> LocalStores
  Express -->|"Signed URL / Upload via User JWT"| StorageSvc
  Express -->|"Pool Sync (pg)"| PostgresRLS
  Express -->|"Offline Mode / Embeddings"| LocalOllama
```

---

## 28. Application Screenshot Index

All 8 screenshots were captured directly from the running BriefReady application at `1440×900` without DevTools overlays or mockups.

| # | Exact Filename | Workspace / Module | What Is Visible | Functionality Demonstrated | Report Section | Evidence Limitations |
|---|---|---|---|---|---|---|
| 01 | `01_landing_and_product_entry.png` | Public Landing Page (`/`) | Header (`HOW IT WORKS`, `ABOUT`, `AI TRANSPARENCY`, `SECURITY`, `STATUS`, `START A BRIEF`), hero headline, CTAs, `client_whatsapp.txt` and `Requirement Intelligence` preview | Product identity, core positioning, and entry flow | §1, §5, §10 | Captures above-the-fold hero; lower landing sections inspected separately |
| 02 | `02_freelancer_workspace.png` | Freelancer Dashboard (`/app/dashboard`) | Left sidebar (16 items), `FREELANCER ACCOUNT` badge, philosophy card, KPI cards (`15` projects, `25` sources, `4` Online, `11` Offline), mode filters, RouteFlow & MediSphere cards | Freelancer Workspace navigation, project stats, Online/Offline distribution | §5, §7, §10 | Captured using Demo Account (`Shubham Pokale`) |
| 03 | `03_client_workspace.png` | Client Hiring Dashboard (`/client/dashboard`) | Client sidebar (`+ NEW OPPORTUNITY`, 10 nav items), `CLIENT ACCOUNT` badge, 6 KPI cards (`0` counts), `RECOMMENDED NEXT ACTIONS`, empty panels for Applications, Opportunities, Conversations | Dual-role isolation, Client Workspace navigation, dashboard layout | §4, §6, §9 | Captured on a freshly registered Client account (`Aarav Sharma`); populated opportunity/application/shortlist states verified via code/tests |
| 04 | `04_freelancer_marketplace.png` | Freelancer Marketplace (`/app/marketplace`) | Tabs (`Explore projects`, `My listings`, `My applications`), search & project-type filter, `POST A PROJECT` CTA, open listings (`Open RLS Listing`, `Smart Wardrobe`) | Opportunity discovery, keyword/type filtering, status visibility | §8, §9 | Shows Demo Account view of open listings |
| 05 | `05_project_creation_and_sources.png` | Project Overview (`/app/projects/prj_c09071b8-501`) | `PROCESSING MODE` (`Online Mode` Sarvam AI vs `Offline Mode` Ollama, `Ready`, `Check Availability`), 4-state counts (`26/6/12/1`, `19 open`), `PROJECT SOURCES (3)` | Per-project Online/Offline routing, progress tracking, multi-source ingestion | §11, §14, §17 | Shows 3 `message` sources; binary PDF/DOCX/image extraction verified via code/worker |
| 06 | `06_requirement_workspace_and_evidence.png` | Requirement Workspace (`/app/workspace/prj_c09071b8-501`) | 3-pane UI: Pane 1 source text with green highlighted quote; Pane 2 45 requirements + status filters; Pane 3 Inspector (`REQ-01`, editable fields, 2 evidence cards) | Evidence-backed extraction, source-to-requirement traceability, manual inspection | §7, §16, §18 | `Clarifications` (`/app/clarifications/:id`) also verified live (19 open items) but omitted from 8-file cap in favor of Brief Studio |
| 07 | `07_clarification_and_project_brief.png` | Brief Studio (`/app/brief/prj_c09071b8-501`) | `BRIEF STUDIO`, `v1`, `PDF/DOCX/MD/TXT` export buttons, `EXECUTIVE SUMMARY`, 13-section editor (`Evidence-Backed`), `EVIDENCE INSPECTOR` (`REQ-01`..`REQ-45`), Actionable Checklist (`0/64`) | Deterministic 13-section brief synthesis, evidence inspection, versioning, multi-format export | §7, §19, §20 | Represents brief output & checklist; Clarification Centre tested live separately |
| 08 | `08_project_history_and_status.png` | Analysis History (`/app/history`) | Global table across 16 analyses (`sarvam (sarvam-105b)` and `ollama (qwen3:8b)`), version numbers, 4-state requirement counts, `OPEN WORKSPACE` links | Project continuity, multi-version analysis history, both Online & Offline execution proof | §7, §17, §18 | Demonstrates persisted outputs from both Sarvam AI and Ollama Qwen 3 8B |

---

## 29. Repository File and Function Reference

| Subsystem | Exact File Path | Key Symbols / Routes | Implements | Report Relevance |
|---|---|---|---|---|
| **Frontend Router** | `src/App.tsx` | `App`, route table (`/app/*`, `/client/*`, `/invite/:token`) | Role-protected SPA routing & lazy loading | §5, §10 |
| **Route & Auth Guards** | `src/components/auth/RequireAuth.tsx`, `src/lib/routeGuardHelpers.ts` | `RequireAuth`, `evaluateRouteAccess`, `sanitizeReturnToPath` | Role isolation (`freelancer`/`client`), open-redirect prevention | §6, §7, §22 |
| **Auth Context & UI** | `src/context/AuthContext.tsx`, `src/pages/auth/AuthPage.tsx`, `src/lib/authSessionManager.ts` | `AuthProvider`, `AuthPage`, `handleDemoLogin`, `createAuthSessionController` | PKCE auth, profile hydration, Client/Freelancer signup | §4, §10, §22 |
| **Client Workspace UI** | `src/pages/client/Client*.tsx`, `src/components/client/ClientShell.tsx`, `OpportunityForm.tsx` | 14 Client pages, `CLIENT_NAVIGATION_CONFIG`, `ConfirmActionModal` | Client dashboard, discovery, opportunities, review, chat, projects | §6, §9 |
| **Freelancer Workspace UI** | `src/pages/app/DashboardPage.tsx`, `WorkspacePage.tsx`, `ClarificationsPage.tsx`, `BriefStudioPage.tsx`, `AnalysisHistoryPage.tsx`, `TeamMembersPage.tsx` | `AppShell`, `APP_NAVIGATION_CONFIG`, `InputCollectionPanel`, `ProjectProviderConfigPanel` | Project intelligence workflow, team collaboration, brief editing | §7, §10, §11 |
| **Marketplace UI** | `src/pages/app/MarketplacePage.tsx`, `MarketplaceListingPage.tsx`, `MarketplaceProfilePage.tsx`, `MarketplaceChatPage.tsx` | `MarketplacePage`, `MarketplaceProfilePage` | Opportunity browsing, application submission, private chat, opt-in profile | §8, §9 |
| **Server Entry & Security** | `server/index.ts`, `server/auth.ts`, `server/supabase.ts`, `server/crypto.ts` | `createApp`, `requireUser`, `requireClient`, `requireFreelancer`, `verifySupabaseAccessToken`, `encryptSecret` | Middleware, CORS/headers, rate limits, JWT/RLS verification, account deletion | §12, §22 |
| **Client & Marketplace API** | `server/routes/client.ts`, `server/routes/marketplace.ts`, `server/routes/marketplaceHelpers.ts` | `clientRouter`, `marketplaceRouter`, `profileForClient`, `serializeListing`, `assertOwnedListing` | Dual-sided marketplace, shortlisting, invitations, `client_projects`, chat | §6, §8, §9, §12 |
| **Projects & Workspaces API** | `server/routes/projects.ts`, `server/routes/workspaces.ts`, `server/routes/invitations.ts`, `server/services/workspaceService.ts`, `emailService.ts` | `projectsRouter`, `workspacesRouter`, `invitationsRouter`, `assertProjectAccess`, `sendTeamInvitationEmail` | Per-project config, team RBAC, project grants, Resend invites | §7, §12, §17, §22 |
| **Sources, OCR & RAG** | `server/routes/sources.ts`, `rag.ts`, `server/intelligence/pipeline.ts`, `rag.ts`, `sarvamDocAi.ts`, `server/python/intelligence_worker.py` | `sourcesRouter`, `enqueueSourcePipeline`, `runSourceIntelligencePipeline`, `parseWithSarvamDocAi`, `searchProjectEvidence`, `extract_pdf`, `cmd_index`, `cmd_query` | Multi-source upload, Doc AI / PyMuPDF / GLM OCR, ChromaDB + SQLite hybrid RAG | §14, §15, §16 |
| **AI Routing & Reasoning** | `server/providers.ts`, `server/reasoning/router.ts`, `engine.ts`, `sarvamAdapter.ts`, `ollamaAdapter.ts`, `prompts.ts`, `validator.ts`, `clarifications.ts` | `resolveProjectProvider`, `runProjectAnalysis`, `SarvamReasoningAdapter`, `OllamaReasoningAdapter`, `validateAndGuardAnalysis`, `generateValidatedClarifications` | Online/Offline AI routing, streaming Ollama, hallucination guard, clarifications | §17, §18, §19 |
| **Brief Generation & Export** | `server/routes/briefs.ts`, `server/briefs/generator.ts`, `exporter.ts`, `server/python/export_worker.py` | `briefsRouter`, `generateOrUpdateProjectBrief`, `generateBriefExportFile`, `export_pdf`, `export_docx` | 13-section synthesis, checklist, versioning, PDF/DOCX/MD/TXT export | §20 |
| **Database & Cloud Sync** | `server/db.ts`, `server/cloudSync.ts`, `server/migrations/*.sql`, `supabase/migrations/*.sql` | `getDb`, `ensureCloudSchema`, `syncProjectToCloud`, `syncMarketplaceToCloud`, `handle_new_freelancer_user`, `protect_profiles_immutable_fields` | SQLite WAL + Supabase Postgres mirroring, RLS policies, Storage rules | §21, §22 |

---

## 30. References and Evidence Sources

1. **Repository Source Files**: Direct inspection of `package.json`, `vite.config.ts`, `tsconfig.json`, `.env.example`, `supabase/config.toml`, `src/**/*.tsx`, `src/**/*.ts`, `server/**/*.ts`, `server/python/*.py`, `server/migrations/*.sql`, and `supabase/migrations/*.sql`.
2. **Existing Project Audit Reports** (cross-checked against code): [BRIEFREADY_CLIENT_WORKSPACE_IMPLEMENTATION_REPORT.md](file:///e:/Projects/BriefReady/BRIEFREADY_CLIENT_WORKSPACE_IMPLEMENTATION_REPORT.md), [CLIENT_WORKSPACE_IMPLEMENTATION.md](file:///e:/Projects/BriefReady/CLIENT_WORKSPACE_IMPLEMENTATION.md), [BRIEFREADY_POST_MERGE_INTEGRATION_AUDIT.md](file:///e:/Projects/BriefReady/BRIEFREADY_POST_MERGE_INTEGRATION_AUDIT.md), [BRIEFREADY_TEAM_MEMBERS_IMPLEMENTATION_REPORT.md](file:///e:/Projects/BriefReady/BRIEFREADY_TEAM_MEMBERS_IMPLEMENTATION_REPORT.md), [MARKETPLACE_IMPLEMENTATION.md](file:///e:/Projects/BriefReady/MARKETPLACE_IMPLEMENTATION.md).
3. **Runtime & Verification Commands Executed**:
   - `npx tsc --noEmit` (exit `0`).
   - `npx tsx --test server/auth-context.test.ts server/auth-ui.test.ts server/cloudSync.test.ts server/frontend-auth-foundation.test.ts server/phase2-routes-and-api.test.ts server/sidebar.test.ts` (`20/20` tests passed).
   - Python dependency verification: `PyMuPDF 2.2`, `python-docx 1.2.0`, `chromadb 1.5.9`, `chardet 7.7.0`, `Pillow 13.0.0`.
   - Read-only SQLite & Supabase profile count checks (`15` projects, `16` analyses, `3` listings, `2` applications, `1` `client_profiles` row; Supabase `public.profiles`: `125` freelancer, `1` client).
4. **Live Browser Captures**: 8 screenshots captured from `http://localhost:5173` (`01`–`08` in `BriefReady_Round2_PDF_Resources/screenshots/`), plus runtime verification of `/app/clarifications/prj_c09071b8-501`.

---

## 31. Open Questions and Verification Gaps

1. **Populated Client Workspace Runtime Evidence**: Screenshot `03_client_workspace.png` was captured on a freshly created Client account (`Aarav Sharma`) with zero opportunities/applications. End-to-end populated Client workflows (creating opportunities with attachments, shortlisting, accepting applications, auto-creating `client_projects`, and client–freelancer chat) were verified via code inspection (`server/routes/client.ts`, `src/pages/client/*`) and review of `server/client-workspace.test.ts`, not via live populated UI clicks in this session.
2. **External Integration Test Execution**: 16 backend integration suites (`client-workspace.test.ts`, `marketplace.test.ts`, `team-collaboration.test.ts`, `phase2.test.ts`–`phase6.test.ts`, etc.) were not executed in this session because they mutate live Supabase Auth (`createSupabaseTestUser`) or invoke external Sarvam AI / local Ollama instances.
3. **Live Binary OCR / Sarvam Document AI / Ollama Execution**: Although persisted analysis results for both `sarvam-105b` and `qwen3:8b` were observed in `08_project_history_and_status.png`, no new live file upload or live inference job was triggered during this read-only audit; thus live Sarvam Document AI polling, PyMuPDF + `glm-ocr:latest` scanned-PDF fallback, and `nomic-embed-text` ChromaDB query latency remain verified by code inspection rather than live run.
4. **Freelancer UI Gap for Received Invitations & Assigned Projects**: `GET /api/marketplace/invitations` and `GET /api/marketplace/assigned-projects*` exist on the server, but no Freelancer UI screen exposes them yet.
5. **Production Hosting Configuration**: No deployment manifest (`vercel.json`, `Dockerfile`, or CI workflow) exists in the repository; deployment architecture beyond local Vite + Express + Supabase is not configured in repo files.
