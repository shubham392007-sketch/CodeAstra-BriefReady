# BRIEFREADY — MARKETPLACE BUG FIXES, DRAFT PERSISTENCE & COLD-START DEMO REPORT

## 1. Confirmed Root Cause of Missing Freelancer Profiles
1. **Default Hidden Visibility & Unclear Publication UX (`src/pages/app/MarketplaceProfilePage.tsx`, `server/routes/marketplace.ts`):**
   - `allow_client_view_profile` defaulted to `0` (`false`), and the profile page framed the checkbox as *"Visible only to clients whose listings you apply to"* with no explicit **Publish to Client Marketplace** / **Unpublish** lifecycle or validation feedback.
2. **Incomplete `PUT /api/marketplace/profile` Persistence (`server/routes/marketplace.ts`):**
   - `PUT /api/marketplace/profile` did not update `display_name`, did not store `hourly_rate`, `categories_json`, `languages_json`, or `published_at`, and did not validate required public fields before publishing.
3. **Missing Active-Account Filtering in Client Discovery (`server/routes/client.ts`):**
   - `GET /api/client/freelancers` queried `marketplace_profiles` without joining `public.profiles` in PostgreSQL to enforce `pr.account_status = 'active'` and `pr.role = 'freelancer'`.

---

## 2. Confirmed Root Cause of Failed Draft Persistence
1. **Strict Title Validation Blocked Partial Drafts (`src/components/client/OpportunityForm.tsx`, `server/routes/client.ts`):**
   - Both the frontend form (`required` on `#opp-title` and `triggerSubmit`) and backend (`POST /api/client/opportunities` and `PATCH /api/client/opportunities/:id`) rejected draft saves whenever `title` was empty (`"Opportunity title is required."`).
2. **Missing Autosave, Duplicate Protection & Concurrency Control (`src/pages/client/ClientCreateOpportunityPage.tsx`):**
   - Clicking **Save as Draft** immediately navigated away from the editor, had no debounced autosave, no `idempotencyKey` to prevent duplicate draft creation on retries, and no `expectedRevision` check to prevent stale overwrites.

---

## 3. Actual Fixes Implemented
- **Freelancer Profile Publication & Discovery:**
  - Added explicit **Publish to Client Marketplace** / **Unpublish Profile** actions, discoverability status badge (`Published · Discoverable` vs `Private · Not Listed`), `displayName`, `hourlyRate`, `categories`, and `languages` fields in `MarketplaceProfilePage.tsx`.
  - Updated `PUT /api/marketplace/profile` to validate required fields (`headline`/`role`, `bio >= 10 chars`, `skills >= 1`) when publishing and persist `display_name`, `hourly_rate`, `categories_json`, `languages_json`, and `published_at`.
  - Updated `GET /api/client/freelancers` to enforce `pr.account_status = 'active'` and `pr.role = 'freelancer'` in PostgreSQL, support `category` and `hourlyRateMax` filters, and exclude private emails/auth fields.
- **Opportunity Draft Lifecycle & Autosave:**
  - Removed title-required blocking for `lifecycleStatus: "draft"` on both `OpportunityForm.tsx` and `client.ts` (`POST /opportunities`, `PATCH /opportunities/:id`), while keeping full mandatory field validation on publish (`open`).
  - Added `idempotencyKey` deduplication on `POST /api/client/opportunities` and `expectedRevision` optimistic concurrency (`409 Conflict` on stale write) + `revision` increment on `PATCH /api/client/opportunities/:id`.
  - Added 1.5s debounced autosave, explicit save states (`Unsaved changes`, `Saving draft...`, `Saved at ...`, `Autosave failed`), `beforeunload` guard, and `"Untitled draft"` display fallback in `ClientOpportunitiesPage.tsx`.
- **Cold-Start Demonstration System:**
  - Implemented `server/data/marketplaceDemoCatalog.ts` with 24 fictional opportunities and 24 fictional freelancer profiles, strictly tagged with `isDemo: true`, `demoCatalogId`, `demoCategory`, and `demoVersion`.
  - Implemented `MARKETPLACE_DEMO_MODE` (`off | auto | showcase`, default `auto`) and `MARKETPLACE_DEMO_THRESHOLD` (default `12`) with genuine-first ranking and strict backend blocking of fake transactions.

---

## 4. Files Created and Modified
### Created
- `supabase/migrations/202612120002_marketplace_visibility_drafts_demo.sql`
- `server/migrations/018_marketplace_visibility_and_drafts.sql`
- `server/data/marketplaceDemoCatalog.ts`
- `scripts/seedMarketplaceDemo.ts`
- `server/marketplace-fixes-demo.test.ts`
- `BRIEFREADY_MARKETPLACE_FIX_AND_DEMO_REPORT.md`

### Modified
- `server/routes/marketplaceHelpers.ts` (added `hourlyRate`, `categories`, `languages`, `publishedAt`, `revision`, `scope`, `deliverables`, `screeningQuestions`)
- `server/cloudSync.ts` (added new columns to `MARKETPLACE_SPECS` & `ensureCloudSchema()`)
- `server/routes/marketplace.ts` (profile publish validation/fields, demo opportunity catalog merge & demo application blocking)
- `server/routes/client.ts` (active-profile PostgreSQL discovery join, draft partial saves, idempotency, `expectedRevision`, demo freelancer merge & demo invite/shortlist blocking)
- `server/services/messagingService.ts` (blocked `demo_fl_*` in `resolveConversation`)
- `src/lib/api.ts` (updated marketplace/draft/demo types and `listMarketplaceListingsWithMeta`)
- `src/pages/app/MarketplaceProfilePage.tsx` (publish/unpublish workflow, status badge, rate/categories/languages)
- `src/components/client/OpportunityForm.tsx` (partial draft support, autosave hook, save status indicator, `beforeunload` warning)
- `src/pages/client/ClientCreateOpportunityPage.tsx` (debounced autosave, idempotency key, `expectedRevision` tracking)
- `src/pages/client/ClientOpportunitiesPage.tsx` (`"Untitled draft"` fallback and `"No saved drafts yet."` empty state)
- `src/pages/app/MarketplacePage.tsx` & `src/pages/app/MarketplaceListingPage.tsx` (`Demo Opportunity` badges, counts, read-only detail notice, empty/error states)
- `src/pages/client/ClientFreelancerMarketplacePage.tsx` & `src/pages/client/ClientFreelancerProfilePage.tsx` (`Demo Freelancer` badges, counts, read-only detail notice, empty/error states)

---

## 5. Database Changes
- **Supabase Migration (`supabase/migrations/202612120002_marketplace_visibility_drafts_demo.sql`):**
  - `marketplace_profiles`: `hourly_rate`, `categories_json`, `languages_json`, `published_at`, index `idx_marketplace_profiles_discoverable`.
  - `marketplace_listings`: `revision`, `idempotency_key`, `scope`, `deliverables_json`, `screening_questions_json`, unique index `idx_marketplace_listings_owner_idempotency`.
  - `marketplace_demo_catalog`: versioned demo catalog table with RLS (`SELECT` for `authenticated` where `is_demo = TRUE`).
- **SQLite Migration (`server/migrations/018_marketplace_visibility_and_drafts.sql`):** Matching columns and unique index for local/test SQLite parity.

---

## 6. RLS and Authorization Changes
- Existing `marketplace_profiles_select` RLS (`202612070006_client_workspace_schema_and_rls.sql`) remains enabled and enforced (`allow_client_view_profile = 1` + `is_freelancer_account` active check).
- `GET /api/client/freelancers` explicitly joins `profiles` in PostgreSQL mode to exclude suspended/deleted/non-freelancer accounts.
- `marketplace_demo_catalog` has RLS enabled with read-only `SELECT` for authenticated users and no `INSERT`/`UPDATE`/`DELETE` grants for `anon` or `authenticated`.
- Cross-client draft access returns `403`; freelancers querying draft IDs receive `404`.
- Demo IDs (`demo_opp_*`, `demo_fl_*`) are rejected (`400`) on applications, invitations, shortlists, and conversation resolution.

---

## 7. Draft Lifecycle Implementation
1. **Partial Create:** `POST /api/client/opportunities` with `lifecycleStatus: "draft"` accepts partial fields (even empty title) and uses `idempotencyKey` to prevent duplicate rows.
2. **Autosave & Manual Save:** `OpportunityForm` debounces meaningful edits by 1.5s and calls `onAutosave`, updating `revision` via `PATCH /api/client/opportunities/:id` with `expectedRevision` (`409` on conflict).
3. **Retrieval & Edit:** `GET /api/client/opportunities?status=draft` lists drafts with `"Untitled draft"` fallback; reopening populates all fields and attachments.
4. **Delete & Publish:** Drafts with 0 applications can be deleted; publishing (`lifecycleStatus: "open"`) enforces all mandatory fields and transitions the same record ID.

---

## 8. Freelancer Profile Publication Lifecycle
1. Create/edit profile on `/app/profile`.
2. Save privately (`allowClientViewProfile: false`) without appearing in client discovery.
3. Click **Publish to Client Marketplace** -> validates required fields (`headline`/`role`, `bio`, `skills`) -> sets `allow_client_view_profile = 1` and `published_at`.
4. Click **Unpublish Profile** -> sets `allow_client_view_profile = 0` and immediately removes from client discovery.

---

## 9. Demonstration Catalog Architecture
- Implemented as a deterministic, versioned server-side catalog (`server/data/marketplaceDemoCatalog.ts`, `v1.0.0`) with optional PostgreSQL sync (`scripts/seedMarketplaceDemo.ts` -> `marketplace_demo_catalog`).
- Zero fake Supabase Auth users, zero fake reviews/ratings, and zero fake transactional records.

---

## 10. Number of Sample Opportunities
- **24** fictional opportunities (`demo_opp_01` – `demo_opp_24`): 4 Web Development, 3 Mobile Applications, 3 AI & Machine Learning, 3 UI/UX Design, 2 Graphic Design & Branding, 2 Data Analytics, 2 Cloud & DevOps, 2 Digital Marketing, 2 E-Commerce, 1 Automation.

---

## 11. Number of Sample Freelancer Profiles
- **24** fictional freelancer profiles (`demo_fl_01` – `demo_fl_24`): 4 Full-Stack Developers, 3 Frontend Developers, 3 Backend Developers, 3 UI/UX Designers, 3 AI/ML Engineers, 2 Mobile App Developers, 2 Graphic Designers, 2 DevOps Engineers, 1 Data Analyst, 1 Digital Marketing Specialist.

---

## 12. Demo Mode Configuration
- `MARKETPLACE_DEMO_MODE`: `"off" | "auto" | "showcase"` (default: `"auto"`).
- `MARKETPLACE_DEMO_THRESHOLD`: integer threshold of genuine live items (default: `12`).
- In `off`, only genuine records are returned. In `auto`, demo records supplement until genuine inventory reaches `threshold`. In `showcase`, both are shown with genuine records prioritized first.

---

## 13. Genuine Content Prioritization Strategy
- Live database records are always queried, ranked, and returned **before** any demo records.
- `liveCount` and `demoCount` are tracked and displayed separately.
- In `auto` mode, if `liveCount > 0` and a search/filter returns 0 genuine matches, unrelated demo records are **not** injected.

---

## 14. Empty-State Improvements
- **Freelancer Marketplace:** Shows `"No live opportunities yet."` with actions to explore sample opportunities, complete profile, or return to dashboard.
- **Client Freelancer Marketplace:** Shows `"No live freelancer profiles yet."` with actions to explore sample profiles, create an opportunity, or manage opportunities.
- **Client Drafts:** Shows `"No saved drafts yet."` with `"Create Opportunity"` CTA (never injects fake drafts).
- **Error States:** Distinct error banners with `Retry` / `Try again` buttons; failed API fetches never masquerade as empty marketplaces or demo results.

---

## 15. Performance Considerations
- Demo catalog is loaded in-memory on the server only during marketplace listing/discovery requests (never during auth/login).
- Pagination (`limit=12`, max `48`) and bounded listing queries (`LIMIT 100`) are preserved.
- Debounced autosave (`1500ms`) + `savingLockRef` prevent keystroke-flooding and overlapping saves.

---

## 16. Security Verification
- Verified via `server/marketplace-fixes-demo.test.ts`: unpublished profile exclusion, cross-client draft `403`, freelancer draft `404`, stale revision `409`, idempotent draft deduplication, and `400` rejection of demo applications, demo invitations, and demo shortlisting.

---

## 17. Test Results
- `npm run typecheck:server`: **Passed** (exit code `0`).
- `node --import tsx --test server/marketplace-fixes-demo.test.ts`: **Passed** (`4/4` tests passing: 24+24 demo catalog integrity, freelancer profile publish/discover/update/unpublish lifecycle & privacy, partial draft persistence/idempotency/revision-conflict/isolation/publish/delete, and demo mode `off`/`auto`/threshold + demo transaction blocking).
- **Not executed:** Live PostgreSQL migration verification for `202612120002_marketplace_visibility_drafts_demo.sql` (awaiting user authorization to apply to live DB).

---

## 18. Build Results
- `npm run build` (`tsc -b && vite build`): **Passed** (exit code `0`, `2204 modules transformed`).

---

## 19. Remaining Blockers
- **Live Supabase Migration:** `supabase/migrations/202612120002_marketplace_visibility_drafts_demo.sql` (and `202612120001_messaging_system_and_rls.sql` if not yet run) must be applied to the live Supabase PostgreSQL database before production use of the new columns (`hourly_rate`, `categories_json`, `languages_json`, `revision`, `idempotency_key`, etc.).

---

## 20. Required Deployment or Migration Steps
1. Apply `supabase/migrations/202612120002_marketplace_visibility_drafts_demo.sql` in **Supabase Dashboard → SQL Editor**.
2. Optionally run `npx tsx scripts/seedMarketplaceDemo.ts` if you want the `marketplace_demo_catalog` table populated in PostgreSQL.
3. Configure `MARKETPLACE_DEMO_MODE=auto` and `MARKETPLACE_DEMO_THRESHOLD=12` in backend environment variables if overriding defaults.
4. Restart/redeploy the Express backend and Vite frontend.
