# Marketplace and Enhanced Profile Implementation

This document describes the Marketplace feature currently implemented on the `MArket-place` branch, including the latest profile enhancements.

## Product behavior

### Marketplace

- Adds a Marketplace entry to the authenticated app navigation.
- Shows project listings with search/filtering and listing detail pages.
- Lets signed-in members create listings with a title, summary, requirements, skills, project type, budget, timeline, optional location, and attachments.
- Listing owners can edit and open/close their listings.
- Members can apply with a proposal and optional suggested changes. Duplicate applications are rejected.
- Listing owners can review applications, request changes, accept, or decline.
- An application opens a private conversation between that applicant and the listing owner. Messages are polled for updates while the conversation is open.
- Listing attachments are served only to signed-in members who can access the listing under the current listing access rules.

### Enhanced personal profile

- The app-wide three-dot account menu links to **Enhance profile**.
- Members can edit their professional headline, role/specialty, experience, availability, optional location, bio, and skills.
- Members can add LinkedIn, Instagram, GitHub, and up to 12 personal project/portfolio links. These are URL fields only; profile image or file uploads are not part of this feature.
- Only HTTP and HTTPS URLs are accepted by the server.
- **Allow client to see profile** defaults to off. When enabled, the applicant's profile details are returned only to the owner of the specific listing they applied to and to the applicant themselves. Other signed-in members do not receive those details.
- When profile sharing is off, the listing owner still sees the proposal and can chat, but enhanced profile fields and links are redacted by the API.
- **Also share my BriefReady projects** remains a separate, independent preference. Previously created BriefReady projects are shown only when that preference is enabled.
- Profile text explains that clients inspect linked pages themselves; GitHub/LinkedIn verification is not automated.

## Main implementation areas

### Frontend

- `src/pages/app/MarketplacePage.tsx` — Marketplace listing discovery and listing creation entry point.
- `src/pages/app/MarketplaceListingPage.tsx` — listing details, applications, applicant profiles, client controls, and edit flow.
- `src/pages/app/MarketplaceChatPage.tsx` — private application chat and project/profile summary.
- `src/pages/app/MarketplaceProfilePage.tsx` — enhanced profile editor and preview.
- `src/components/app/AppShell.tsx` — Marketplace navigation and account-menu link to Enhance profile.
- `src/lib/api.ts` — Marketplace types and frontend REST API calls.

### Backend and persistence

- `server/routes/marketplace.ts` — authenticated Marketplace API, validation, listing/application/chat operations, URL sanitization, profile serialization, and profile privacy redaction.
- `server/index.ts` — API/server setup and Marketplace data cleanup in account deletion handling.
- `server/cloudSync.ts` — shared Postgres schema/synchronization support for Marketplace records.
- `server/migrations/009_marketplace.sql` — Marketplace core schema.
- `server/migrations/010_marketplace_storage.sql` — attachment storage metadata.
- `server/migrations/011_marketplace_enhanced_profile.sql` — enhanced profile fields and opt-in visibility flag.
- `server/marketplace.test.ts` — focused integration coverage for listing access, profile visibility, applications, chat, and owner controls.

The app's configured local database is SQLite. Cloud synchronization uses PostgreSQL when configured; private attachment object storage uses Supabase Storage when configured. Cloud services require the corresponding environment configuration and were not exercised in this local run.

## Technology used

- React 19 and TypeScript for the web UI.
- Vite for local development and production bundling.
- Tailwind CSS and the existing BriefReady component/style system for visuals.
- React Router for in-app routes.
- Lucide React for icons.
- Express 5 and TypeScript for the API.
- SQLite for local persistence, with PostgreSQL cloud sync support.
- Multer for listing attachment uploads; Supabase Storage private buckets and signed access are used when configured.
- Node's built-in test runner through `tsx` for the focused Marketplace integration test.

## Checks run

- `npx tsx --test server/marketplace.test.ts` — passed.
- `npm run build` — passed. Vite reports the existing large main JavaScript chunk warning.
- Focused TypeScript check for `server/routes/marketplace.ts` and `server/cloudSync.ts` — passed.
- `git diff --check` — passed.
- Local development frontend and API returned HTTP 200 at `http://localhost:5173` and `http://localhost:4000` respectively.

## Not included

- Payments and notifications.
- Automated identity, GitHub, or LinkedIn verification.
- Profile image or document upload.
- User-to-user chat before an application is submitted.
