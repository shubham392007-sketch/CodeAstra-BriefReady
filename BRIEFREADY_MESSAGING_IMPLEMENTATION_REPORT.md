# BRIEFREADY — CLIENT–FREELANCER MESSAGING SYSTEM IMPLEMENTATION REPORT

## 1. Executive Summary
BriefReady's real-time, production-oriented client–freelancer messaging system has been implemented across database schema/RLS, unified Express backend APIs, shared React/TypeScript frontend workspaces, and BriefReady intelligence bridges (Project Sources, Clarification Centre, Requirement Workspace, Brief Studio, and Sarvam/Ollama analysis).

**Status:**
- **Code implementation:** Complete across Phases 1–5 (`supabase/migrations/202612120001_messaging_system_and_rls.sql`, unified `messagingService.ts`, REST routers, shared `MessagingWorkspace.tsx`, `useRealtimeChat.ts`, `useNotifications.ts`, `NotificationBell.tsx`, `VoiceRecorder.tsx`, client & freelancer workspace integrations, and intelligence bridges).
- **Build & static checks:** `npm run typecheck:server` and `npm run build` (`tsc -b && vite build`) pass with 0 errors.
- **Live DB migration:** Prepared in `supabase/migrations/202612120001_messaging_system_and_rls.sql`, **not yet applied** to the live Supabase PostgreSQL database (awaiting user authorization). Because the live migration is not yet applied, opening `/app/marketplace/chat/:id` or `/app/messages` against the live DB will fail with missing-relation errors (`42P01`, now surfaced as HTTP `503` with migration instructions) until the migration is executed.

---

## 2. Final Architecture
- **Authoritative Write Path:** `Frontend (React + Vite) → Express Authenticated API → Supabase PostgreSQL`
- **Real-time Delivery:** `Supabase Realtime` (`postgres_changes` on `conversations`, `conversation_participants`, `messages`, `message_reactions`, `notifications`, plus private conversation-scoped `Presence` and `Broadcast` channels for online status and throttled typing indicators).
- **Attachments & Voice Notes:** `Express API (multer memory storage + magic-byte/ZIP validation) → Private Supabase Storage bucket (briefready-chat) → Participant-authorized short-lived signed URLs`.
- **Notifications:** Durable PostgreSQL `notifications` table + Realtime updates + debounced `Resend` email notifications via `server/services/emailService.ts` (never exposing private message bodies).
- **BriefReady Intelligence Bridges:** `Express /api/projects/:id/chat-bridge/*` reusing `resolveReasoningAdapter(projectId)` (Sarvam online / Ollama offline), existing source ingestion, clarification workflow, and brief export snapshots.
- **No prohibited dependencies:** No Socket.IO, Firebase, separate WebSocket server, or SQLite chat sync added.

---

## 3. Features Implemented
- Authoritative PostgreSQL messaging schema (`conversations`, `conversation_participants`, `messages`, `message_attachments`, `message_reactions`, `notifications`) + additive intelligence columns (`client_projects.linked_workspace_project_id`, `source_documents.provenance_json`, `clarifications.chat_conversation_id`, `clarifications.chat_message_id`).
- Context-aware conversation resolution (`application`, `direct_inquiry`, `invitation`, `client_project`) with concurrency-safe deduplication and application-to-project continuity.
- Real-time messaging with optimistic UI, client-generated idempotency keys, deterministic server `seq` / `conversation_revision` ordering, and reconnection catch-up.
- Monotonic delivery and read receipts (`sending`, `sent`, `delivered`, `read`, `failed` with retry), plus unread counts.
- Replies, editing (own text messages), soft deletion (tombstone), pinning, emoji reactions, message search, conversation search, and personal archive/mute preferences.
- Private file, image, archive, and voice-note (`MediaRecorder`) sharing with magic-byte & ZIP central-directory traversal/bomb validation.
- Global `NotificationBell` in both `AppShell` and `ClientShell`, plus unread `Messages` / `Conversations` sidebar badges.
- Marketplace direct inquiry buttons on `ClientFreelancerProfilePage`, `ClientFreelancerMarketplacePage`, `ClientShortlistedPage`, and project chat on `ClientProjectDetailPage`.
- Intelligence bridges: Freelancer project linking, Chat-to-Project-Sources import, Clarification Centre `"Send to Client via Chat"` + reply linking, Brief Studio `"Share Brief via Chat"` (immutable export snapshot), and explicit Sarvam/Ollama summarize & candidate requirement extraction.
- Account deletion cleanup in `server/index.ts` (`BUCKET_CHAT` storage objects) and `server/cloudSync.ts` (`deleteUserFromCloud`).

---

## 4. Files Created and Modified
### Created
- `supabase/migrations/202612120001_messaging_system_and_rls.sql`
- `server/services/messagingService.ts`
- `server/routes/conversations.ts`
- `server/routes/notifications.ts`
- `server/routes/chatIntelligence.ts`
- `server/messaging.test.ts`
- `src/hooks/useNotifications.ts`
- `src/hooks/useRealtimeChat.ts`
- `src/components/messaging/NotificationBell.tsx`
- `src/components/messaging/VoiceRecorder.tsx`
- `src/components/messaging/MessagingWorkspace.tsx`
- `src/pages/app/MessagesPage.tsx`
- `BRIEFREADY_MESSAGING_IMPLEMENTATION_REPORT.md`

### Modified
- `server/supabase.ts` (`BUCKET_CHAT`, `BUCKET_LIMITS`, `buildChatObjectPath`)
- `server/services/emailService.ts` (`ChatNotificationEmailParams`, `sendChatNotificationEmail`)
- `server/routes/marketplace.ts` (delegation to `messagingService.ts` in PG mode, `POST /api/marketplace/assigned-projects/:id/link-project`, application lifecycle system events)
- `server/routes/client.ts` (delegation of `/api/client/conversations*` to `messagingService.ts` in PG mode)
- `server/index.ts` (mounted `/api/conversations`, `/api/notifications`, `/api/projects/:id/chat-bridge`, `BUCKET_CHAT` cleanup in `DELETE /api/auth/account`)
- `server/cloudSync.ts` (messaging table cleanup in `deleteUserFromCloud`)
- `src/lib/api.ts` (messaging, notification, project-linking, and intelligence bridge types/APIs)
- `src/App.tsx` (`/app/messages`, `/app/messages/:conversationId`)
- `src/components/app/navigationConfig.ts` (added `messages` in `WORKSPACE` group)
- `src/components/app/AppSidebar.tsx` & `src/components/client/ClientSidebar.tsx` (unread message badges)
- `src/components/app/AppShell.tsx` & `src/components/client/ClientShell.tsx` (mounted `NotificationBell`)
- `src/pages/app/MarketplaceChatPage.tsx` & `src/pages/client/ClientConversationsPage.tsx` (upgraded to resolve legacy IDs into `MessagingWorkspace`)
- `src/pages/client/ClientFreelancerProfilePage.tsx`, `src/pages/client/ClientFreelancerMarketplacePage.tsx`, `src/pages/client/ClientShortlistedPage.tsx`, `src/pages/client/ClientProjectDetailPage.tsx` (direct inquiry & project chat triggers)
- `src/pages/app/ClarificationsPage.tsx` (`"Send to Client via Chat"`)
- `src/pages/app/BriefStudioPage.tsx` (`"Share Brief via Chat"`)

---

## 5. Database Migrations
Prepared in `supabase/migrations/202612120001_messaging_system_and_rls.sql`:
- Tables: `conversations`, `conversation_participants`, `messages`, `message_attachments`, `message_reactions`, `notifications`.
- Additive columns on `client_projects`, `source_documents`, `clarifications`.
- RLS enabled on all 6 messaging tables with `SELECT` granted to `authenticated` using recursion-free `is_conversation_participant(TEXT)` and `account_status = 'active'` checks; all writes restricted to Express `service_role`.
- `supabase_realtime` publication configured for `conversations`, `conversation_participants`, `messages`, `message_reactions`, `notifications`.
- Private Storage bucket `briefready-chat` (25 MB limit, allowed MIME types) + participant-scoped RLS.

---

## 6. Historical Data Migration and Cutover Strategy
- `202612120001_messaging_system_and_rls.sql` includes an idempotent backfill (`ON CONFLICT DO NOTHING` / `COALESCE`) migrating `marketplace_applications` and `marketplace_messages` while preserving message IDs, sender IDs, bodies, timestamps, read cursors, and application/project links.
- Legacy `marketplace_messages` table is preserved (not dropped).
- Legacy endpoints (`/api/marketplace/applications/:id/messages`, `/api/client/conversations*`) delegate to `messagingService.ts` when `isPostgresAuthoritative()` is true, while retaining SQLite fallback for isolated SQLite test suites.

---

## 7. API Endpoint Summary
- `POST /api/conversations/resolve`
- `GET /api/conversations`
- `GET /api/conversations/:id`
- `GET /api/conversations/:id/messages`
- `POST /api/conversations/:id/messages` (JSON or `multipart/form-data` up to 5 files / 25 MB each)
- `PATCH /api/conversations/:id/messages/:messageId`
- `DELETE /api/conversations/:id/messages/:messageId`
- `POST /api/conversations/:id/messages/:messageId/pin`
- `POST /api/conversations/:id/messages/:messageId/reactions`
- `POST /api/conversations/:id/delivered`
- `POST /api/conversations/:id/read`
- `PATCH /api/conversations/:id/preferences`
- `GET /api/conversations/:id/attachments/:attachmentId/url`
- `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`
- `POST /api/marketplace/assigned-projects/:id/link-project`
- `POST /api/projects/:id/chat-bridge/import-sources`
- `POST /api/projects/:id/chat-bridge/send-clarification`
- `POST /api/projects/:id/chat-bridge/link-clarification-reply`
- `POST /api/projects/:id/chat-bridge/share-brief`
- `POST /api/projects/:id/chat-bridge/analyze`

---

## 8. Frontend Routes and Navigation Changes
- Added `/app/messages` and `/app/messages/:conversationId` (`MessagesPage.tsx`) under Freelancer `AppShell` and `WORKSPACE` sidebar group.
- Upgraded `/app/marketplace/chat/:id` (`MarketplaceChatPage.tsx`) to resolve legacy application IDs to `/app/messages/:conversationId`.
- Upgraded `/client/conversations` and `/client/conversations/:id` (`ClientConversationsPage.tsx`) to render shared `MessagingWorkspace` and resolve legacy application IDs.
- Mounted `NotificationBell` in `AppShell` and `ClientShell` and unread message badges in `AppSidebar` and `ClientSidebar`.

---

## 9. Realtime Implementation
- `useRealtimeChat.ts`: Subscribes to user-scoped `conversation_participants` updates and active-conversation `postgres_changes` (`messages`, `message_reactions`, `conversation_participants`), plus private `conversation:{id}` Presence (online state) and Broadcast (throttled typing indicators). Reconciles optimistic sends via `clientMessageId` and catches up missed revisions on reconnect/visibility restore.
- `useNotifications.ts`: Ref-counted module-level store per user so `NotificationBell`, `AppSidebar`, and `ClientSidebar` share one `postgres_changes` channel on `notifications` without duplicate-subscribe errors.

---

## 10. Storage and Attachment Implementation
- Private bucket `briefready-chat` (25 MB per file, max 5 files/message).
- Server-side `validateChatAttachmentFile` verifies extension, MIME type, magic bytes (PDF, PNG, JPEG, WebP, OGG, WAV, WebM), text null-byte/HTML/script rejection, and ZIP/DOCX central-directory inspection (rejecting `..` traversal, >2000 entries, >150 MB uncompressed size, and missing `[Content_Types].xml` in DOCX).
- Object namespace: `{conversationId}/{messageId}/{attachmentId}/{sanitizedFilename}`.
- Compensating cleanup deletes uploaded Storage objects if the DB transaction fails.
- Short-lived signed URLs issued only after `assertConversationParticipant` passes.

---

## 11. Notification Implementation
- Durable `notifications` records created transactionally for `new_message`, `application_status`, `invitation`, `clarification`, and `brief_share` events.
- `useNotifications` suppresses redundant increments when the user is actively viewing that conversation.
- `sendChatNotificationEmail` in `server/services/emailService.ts` sends debounced, HTML-escaped emails via Resend without exposing private message bodies and rejects `localhost` links in `NODE_ENV=production`.

---

## 12. BriefReady Intelligence Integration
- **Project Linking:** Freelancers explicitly link or create a workspace project via `POST /api/marketplace/assigned-projects/:id/link-project` or the `MessagingWorkspace` Intelligence Drawer. Clients never gain access to private freelancer workspace data.
- **Project Sources:** Selected messages/attachments imported via `/api/projects/:id/chat-bridge/import-sources` with full provenance (`provenance_json`).
- **Clarification Centre:** `"Send to Client via Chat"` sends a `clarification_request` card; client replies can be linked back without auto-approving requirements.
- **Brief Studio:** `"Share Brief via Chat"` generates an immutable export snapshot and shares only that artifact via a `brief_share` message.
- **AI Analysis:** Explicit `"Summarize Selected"` / `"Extract Candidate Requirements"` actions route through `resolveReasoningAdapter(projectId)` (Sarvam or Ollama) and keep results in human-review state.

---

## 13. Security Protections
- Server-derived `req.user.id` and canonical `profiles.account_status = 'active'` verification on all messaging operations.
- Recursion-free RLS + no direct `authenticated` table writes (all mutations go through Express validation, rate limiting, and idempotency checks).
- 5,000-character message limit, forged `system` / privileged message-type rejection, sender-only edit/delete.
- Safe React text rendering with `http:`/`https:` link validation (no `dangerouslySetInnerHTML`).
- Return `503` with clear migration status when `conversations` tables are not yet migrated (`42P01`/`42703`).

---

## 14. Verification Results
- `npm run typecheck:server`: Passed (exit code 0).
- `npx tsc --noEmit` & `npm run build` (`tsc -b && vite build`): Passed (exit code 0, 2202 modules transformed).
- `node --import tsx --test server/messaging.test.ts`: Passed (5/5 tests passing: attachment magic-byte/ZIP traversal/MIME validation, `buildChatObjectPath`, `sendChatNotificationEmail` localhost/config checks, Express auth & role boundaries, and `messagingService` length/forged-system/sender-only/idempotency/monotonic-read via PG pool override).
- `node --import tsx --test server/auth-context.test.ts server/marketplace.test.ts server/client-workspace.test.ts`: Passed (7/7 tests passing).

---

## 15. Tests Executed
- `npm run typecheck:server`
- `npm run build`
- `node --import tsx --test server/messaging.test.ts`
- `node --import tsx --test server/auth-context.test.ts server/marketplace.test.ts server/client-workspace.test.ts` (results verified in terminal task output).

---

## 16. Tests Not Executed and Reasons
- **Live PostgreSQL RLS, Realtime `postgres_changes`, Presence, and `briefready-chat` Storage integration tests:** Not executed because `supabase/migrations/202612120001_messaging_system_and_rls.sql` has not yet been applied to the live Supabase instance.
- **Live Ollama / Sarvam AI inference inside `chat-bridge/analyze`:** Not executed to avoid multi-minute CPU inference and unnecessary Sarvam API credit consumption.
- **Live Resend email delivery:** Verified via unit tests (`sendChatNotificationEmail` config/localhost checks); live Resend delivery was not triggered to avoid sending test emails externally.

---

## 17. Remaining Limitations
- Until `supabase/migrations/202612120001_messaging_system_and_rls.sql` is applied to Supabase PostgreSQL, live messaging API routes return HTTP `503` (missing schema).
- Running the backend against the updated code requires restarting the local/deployed Express server process if an older server instance is still running.

---

## 18. Live Database Migration Instructions
1. Open the **Supabase Dashboard → SQL Editor** for the BriefReady project (or run `supabase db push` if using Supabase CLI linked to the project).
2. Execute the full contents of `supabase/migrations/202612120001_messaging_system_and_rls.sql`.
3. Verify the migration succeeded:
   - Check that tables `conversations`, `conversation_participants`, `messages`, `message_attachments`, `message_reactions`, and `notifications` exist.
   - Check that `storage.buckets` contains private bucket `briefready-chat`.
   - Check that `supabase_realtime` publication includes `conversations`, `conversation_participants`, `messages`, `message_reactions`, and `notifications`.

---

## 19. Required Supabase Dashboard Configuration
- Confirm **Realtime** is enabled for the project and the `supabase_realtime` publication includes the messaging tables (handled by the migration SQL).
- Confirm **Storage** bucket `briefready-chat` remains **Private** (`public = false`) with 25 MB file size limit.

---

## 20. Deployment Requirements
- Deploy updated Express backend (`server/`) and Vite frontend (`dist/`).
- Ensure `APP_BASE_URL` in production points to the HTTPS production frontend URL (not `localhost`), and `RESEND_API_KEY` / `RESEND_FROM_EMAIL` are configured for debounced chat notification emails.

---

## 21. Manual Verification Steps (After Applying Migration)
1. Sign in as a **Client** and **Freelancer** in two separate browser sessions.
2. Client opens a discoverable freelancer profile and clicks **Send Direct Inquiry**; verify redirect to `/client/conversations/:conversationId`.
3. Freelancer opens **Messages** (`/app/messages`) from the sidebar and verifies the conversation appears with unread badge and global `NotificationBell` update.
4. Exchange text messages, replies, edits, soft deletes, emoji reactions, pins, an image/PDF attachment, and a voice note; verify real-time delivery, typing indicator, online dot, and delivery/read checkmarks.
5. Refresh both browsers and verify full history, attachments, and read states persist.
6. Freelancer links an assigned client project in the Intelligence Drawer, imports selected messages to **Project Sources**, sends a question from **Clarifications**, and shares a brief export from **Brief Studio**; verify client sees only the shared brief artifact.
