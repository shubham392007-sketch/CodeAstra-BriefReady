-- BriefReady Authoritative Client–Freelancer Messaging System Migration (202612120001)
-- Creates unified PostgreSQL messaging tables, strict RLS, Realtime publication,
-- private briefready-chat Storage bucket & policies, project provenance columns,
-- and idempotent historical backfill from marketplace_applications / marketplace_messages.
-- Forward-only, idempotent. Do NOT drop marketplace_messages.

-- ============================================================================
-- 1. Safe Timestamp Helper for Legacy TEXT ISO-8601 Values
-- ============================================================================
CREATE OR REPLACE FUNCTION public.safe_parse_timestamptz(p_raw TEXT, p_fallback TIMESTAMPTZ DEFAULT NULL)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_raw IS NULL OR BTRIM(p_raw) = '' THEN
    RETURN p_fallback;
  END IF;
  RETURN p_raw::timestamptz;
EXCEPTION WHEN OTHERS THEN
  RETURN p_fallback;
END;
$$;

-- ============================================================================
-- 2. Core Messaging Tables
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.conversations (
  id TEXT PRIMARY KEY,
  context_type TEXT NOT NULL
    CHECK (context_type IN ('application', 'direct_inquiry', 'invitation', 'client_project')),
  listing_id TEXT REFERENCES public.marketplace_listings(id) ON DELETE SET NULL,
  application_id TEXT UNIQUE REFERENCES public.marketplace_applications(id) ON DELETE CASCADE,
  invitation_id TEXT UNIQUE REFERENCES public.opportunity_invitations(id) ON DELETE SET NULL,
  client_project_id TEXT UNIQUE REFERENCES public.client_projects(id) ON DELETE SET NULL,
  linked_workspace_project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL,
  client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  freelancer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  last_message_id TEXT,
  last_message_preview TEXT,
  last_message_at TIMESTAMPTZ,
  last_sender_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT conversations_distinct_parties CHECK (client_id <> freelancer_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_direct_inquiry_pair
  ON public.conversations (client_id, freelancer_id)
  WHERE context_type = 'direct_inquiry';

CREATE INDEX IF NOT EXISTS idx_conversations_client_updated
  ON public.conversations (client_id, COALESCE(last_message_at, updated_at) DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_freelancer_updated
  ON public.conversations (freelancer_id, COALESCE(last_message_at, updated_at) DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_workspace_project
  ON public.conversations (linked_workspace_project_id)
  WHERE linked_workspace_project_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.conversation_participants (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('client', 'freelancer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left', 'removed')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_delivered_seq BIGINT NOT NULL DEFAULT 0,
  last_delivered_at TIMESTAMPTZ,
  last_read_seq BIGINT NOT NULL DEFAULT 0,
  last_read_message_id TEXT,
  last_read_at TIMESTAMPTZ,
  unread_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  archived_at TIMESTAMPTZ,
  is_muted BOOLEAN NOT NULL DEFAULT FALSE,
  muted_until TIMESTAMPTZ,
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_notified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_participants_user_active
  ON public.conversation_participants (user_id, status, archived_at, conversation_id);

CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_message_id TEXT,
  seq BIGINT NOT NULL,
  conversation_revision BIGINT NOT NULL DEFAULT 0,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN (
      'text',
      'system',
      'attachment',
      'voice',
      'clarification_request',
      'clarification_reply',
      'brief_share'
    )),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 5000),
  reply_to_message_id TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  pinned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  pinned_at TIMESTAMPTZ,
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  deleted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conversation_id, seq),
  UNIQUE (id, conversation_id),
  CONSTRAINT messages_reply_same_conversation_fkey
    FOREIGN KEY (reply_to_message_id, conversation_id)
    REFERENCES public.messages(id, conversation_id)
    ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_idempotency
  ON public.messages (conversation_id, sender_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_messages_conv_seq_desc
  ON public.messages (conversation_id, seq DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conv_rev
  ON public.messages (conversation_id, conversation_revision);

CREATE INDEX IF NOT EXISTS idx_messages_pinned
  ON public.messages (conversation_id, seq DESC)
  WHERE is_pinned = TRUE AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_messages_body_fts
  ON public.messages USING gin (to_tsvector('english', body))
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.message_attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  uploader_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0),
  attachment_kind TEXT NOT NULL CHECK (attachment_kind IN ('image', 'document', 'voice', 'archive')),
  storage_bucket TEXT NOT NULL DEFAULT 'briefready-chat',
  storage_object_path TEXT NOT NULL,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT message_attachments_message_conv_fkey
    FOREIGN KEY (message_id, conversation_id)
    REFERENCES public.messages(id, conversation_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_message_attachments_msg
  ON public.message_attachments (message_id);

CREATE INDEX IF NOT EXISTS idx_message_attachments_conv
  ON public.message_attachments (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.message_reactions (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, user_id, emoji),
  CONSTRAINT message_reactions_message_conv_fkey
    FOREIGN KEY (message_id, conversation_id)
    REFERENCES public.messages(id, conversation_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_message_reactions_msg
  ON public.message_reactions (message_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL
    CHECK (type IN ('new_message', 'application_status', 'invitation', 'clarification', 'brief_share')),
  title TEXT NOT NULL,
  preview TEXT NOT NULL DEFAULT '',
  conversation_id TEXT REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES public.messages(id) ON DELETE CASCADE,
  link_path TEXT NOT NULL DEFAULT '',
  dedupe_key TEXT,
  read_at TIMESTAMPTZ,
  email_status TEXT NOT NULL DEFAULT 'skipped'
    CHECK (email_status IN ('pending', 'sent', 'failed', 'skipped')),
  email_attempts INTEGER NOT NULL DEFAULT 0,
  emailed_at TIMESTAMPTZ,
  last_email_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe
  ON public.notifications (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_pending_email
  ON public.notifications (email_status, created_at ASC)
  WHERE email_status = 'pending';

-- ============================================================================
-- 3. Additive Project & Intelligence Provenance Columns
-- ============================================================================
ALTER TABLE public.client_projects
  ADD COLUMN IF NOT EXISTS linked_workspace_project_id TEXT
    REFERENCES public.projects(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_client_projects_linked_workspace_proj
  ON public.client_projects (linked_workspace_project_id)
  WHERE linked_workspace_project_id IS NOT NULL;

ALTER TABLE public.source_documents
  ADD COLUMN IF NOT EXISTS provenance_json JSONB;

ALTER TABLE public.clarifications
  ADD COLUMN IF NOT EXISTS chat_conversation_id TEXT
    REFERENCES public.conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS chat_message_id TEXT;

-- ============================================================================
-- 4. Least-Privilege Grants & Strict RLS
-- ============================================================================
-- Persistent writes go through the Express service (service_role).
-- Authenticated users receive SELECT (for Realtime postgres_changes) and
-- column-restricted read_at updates on their own notifications.
DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'conversations',
    'conversation_participants',
    'messages',
    'message_attachments',
    'message_reactions',
    'notifications'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', v_tbl);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
  END LOOP;
END $$;

GRANT UPDATE (read_at) ON TABLE public.notifications TO authenticated;

-- Recursion-free SECURITY DEFINER predicate enforcing active participation + active profile
CREATE OR REPLACE FUNCTION public.is_conversation_participant(p_conversation_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp
    JOIN public.profiles pr ON pr.id = cp.user_id
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = auth.uid()
      AND cp.status = 'active'
      AND pr.account_status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_conversation_participant(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(TEXT) TO authenticated;

-- RLS Policies
DROP POLICY IF EXISTS "conversations_participant_select" ON public.conversations;
CREATE POLICY "conversations_participant_select"
  ON public.conversations FOR SELECT
  TO authenticated
  USING (public.is_conversation_participant(id));

DROP POLICY IF EXISTS "conversation_participants_select" ON public.conversation_participants;
CREATE POLICY "conversation_participants_select"
  ON public.conversation_participants FOR SELECT
  TO authenticated
  USING (public.is_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "messages_participant_select" ON public.messages;
CREATE POLICY "messages_participant_select"
  ON public.messages FOR SELECT
  TO authenticated
  USING (public.is_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "message_attachments_participant_select" ON public.message_attachments;
CREATE POLICY "message_attachments_participant_select"
  ON public.message_attachments FOR SELECT
  TO authenticated
  USING (public.is_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "message_reactions_participant_select" ON public.message_reactions;
CREATE POLICY "message_reactions_participant_select"
  ON public.message_reactions FOR SELECT
  TO authenticated
  USING (public.is_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "notifications_own_select" ON public.notifications;
CREATE POLICY "notifications_own_select"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.id = auth.uid() AND pr.account_status = 'active'
    )
  );

DROP POLICY IF EXISTS "notifications_own_update_read" ON public.notifications;
CREATE POLICY "notifications_own_update_read"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- 5. Supabase Realtime Publication
-- ============================================================================
DO $$
DECLARE
  v_tbl TEXT;
  v_pub_tables TEXT[] := ARRAY[
    'conversations',
    'conversation_participants',
    'messages',
    'message_reactions',
    'notifications'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY v_pub_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', v_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

-- ============================================================================
-- 6. Private Chat Attachment Storage Bucket & RLS Policies
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'briefready-chat',
  'briefready-chat',
  FALSE,
  26214400, -- 25 MB
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/zip',
    'application/x-zip-compressed',
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/wav'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path convention: {conversationId}/{messageId}/{attachmentId}/{sanitizedFilename}
DROP POLICY IF EXISTS "briefready_chat_storage_select" ON storage.objects;
CREATE POLICY "briefready_chat_storage_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'briefready-chat'
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
    AND public.is_conversation_participant((storage.foldername(name))[1])
  );

-- ============================================================================
-- 7. Idempotent Historical Backfill (marketplace_applications & marketplace_messages)
-- ============================================================================
DO $$
DECLARE
  v_orphaned_msgs INTEGER := 0;
BEGIN
  SELECT COUNT(*) INTO v_orphaned_msgs
  FROM public.marketplace_messages mm
  LEFT JOIN public.marketplace_applications ma ON ma.id = mm.application_id
  LEFT JOIN public.marketplace_listings ml ON ml.id = ma.listing_id
  WHERE ma.id IS NULL OR ml.id IS NULL OR ma.applicant_id = ml.owner_id;

  IF v_orphaned_msgs > 0 THEN
    RAISE NOTICE 'Messaging backfill notice: % marketplace_messages rows lack valid distinct-party application/listing references and were skipped.', v_orphaned_msgs;
  END IF;
END $$;

-- 7.1 Backfill conversations for all existing marketplace_applications
INSERT INTO public.conversations (
  id,
  context_type,
  listing_id,
  application_id,
  client_project_id,
  client_id,
  freelancer_id,
  title,
  created_at,
  updated_at
)
SELECT
  'conv_' || ma.id,
  CASE WHEN cp.id IS NOT NULL THEN 'client_project' ELSE 'application' END,
  ml.id,
  ma.id,
  cp.id,
  ml.owner_id,
  ma.applicant_id,
  COALESCE(NULLIF(BTRIM(ml.title), ''), 'Project Conversation'),
  COALESCE(public.safe_parse_timestamptz(ma.created_at, NOW()), NOW()),
  COALESCE(public.safe_parse_timestamptz(ma.updated_at, NOW()), NOW())
FROM public.marketplace_applications ma
JOIN public.marketplace_listings ml ON ml.id = ma.listing_id
LEFT JOIN public.client_projects cp ON cp.application_id = ma.id
WHERE ml.owner_id <> ma.applicant_id
ON CONFLICT (application_id) DO UPDATE SET
  context_type = CASE
    WHEN EXCLUDED.client_project_id IS NOT NULL THEN 'client_project'
    ELSE public.conversations.context_type
  END,
  client_project_id = COALESCE(public.conversations.client_project_id, EXCLUDED.client_project_id),
  listing_id = COALESCE(public.conversations.listing_id, EXCLUDED.listing_id),
  title = CASE
    WHEN BTRIM(public.conversations.title) = '' THEN EXCLUDED.title
    ELSE public.conversations.title
  END;

-- 7.2 Backfill participants (client & freelancer)
INSERT INTO public.conversation_participants (
  id,
  conversation_id,
  user_id,
  role,
  status,
  joined_at,
  last_read_at,
  updated_at
)
SELECT
  'cpart_' || c.id || '_client',
  c.id,
  c.client_id,
  'client',
  'active',
  c.created_at,
  public.safe_parse_timestamptz(ma.client_last_read_at, NULL),
  NOW()
FROM public.conversations c
JOIN public.marketplace_applications ma ON ma.id = c.application_id
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (
  id,
  conversation_id,
  user_id,
  role,
  status,
  joined_at,
  last_read_at,
  updated_at
)
SELECT
  'cpart_' || c.id || '_freelancer',
  c.id,
  c.freelancer_id,
  'freelancer',
  'active',
  c.created_at,
  public.safe_parse_timestamptz(ma.applicant_last_read_at, NULL),
  NOW()
FROM public.conversations c
JOIN public.marketplace_applications ma ON ma.id = c.application_id
ON CONFLICT (conversation_id, user_id) DO NOTHING;

-- 7.3 Backfill historical marketplace_messages preserving original IDs, bodies, senders, timestamps
WITH ordered_legacy AS (
  SELECT
    mm.id,
    c.id AS conversation_id,
    mm.sender_id,
    mm.body,
    COALESCE(public.safe_parse_timestamptz(mm.created_at, NOW()), NOW()) AS created_ts,
    ROW_NUMBER() OVER (
      PARTITION BY c.id
      ORDER BY COALESCE(public.safe_parse_timestamptz(mm.created_at, NOW()), NOW()) ASC, mm.id ASC
    ) AS computed_seq
  FROM public.marketplace_messages mm
  JOIN public.conversations c ON c.application_id = mm.application_id
)
INSERT INTO public.messages (
  id,
  conversation_id,
  sender_id,
  client_message_id,
  seq,
  conversation_revision,
  message_type,
  body,
  created_at,
  updated_at
)
SELECT
  ol.id,
  ol.conversation_id,
  ol.sender_id,
  NULL,
  ol.computed_seq,
  ol.computed_seq,
  'text',
  LEFT(ol.body, 5000),
  ol.created_ts,
  ol.created_ts
FROM ordered_legacy ol
ON CONFLICT (id) DO NOTHING;

-- 7.4 Reconcile conversation last_message metadata & revision
WITH latest_msg AS (
  SELECT DISTINCT ON (m.conversation_id)
    m.conversation_id,
    m.id AS msg_id,
    LEFT(m.body, 160) AS preview,
    m.created_at,
    m.sender_id,
    m.seq
  FROM public.messages m
  WHERE m.deleted_at IS NULL
  ORDER BY m.conversation_id, m.seq DESC
),
max_rev AS (
  SELECT conversation_id, COALESCE(MAX(seq), 0) AS max_seq
  FROM public.messages
  GROUP BY conversation_id
)
UPDATE public.conversations c
SET
  last_message_id = COALESCE(lm.msg_id, c.last_message_id),
  last_message_preview = COALESCE(lm.preview, c.last_message_preview),
  last_message_at = COALESCE(lm.created_at, c.last_message_at),
  last_sender_id = COALESCE(lm.sender_id, c.last_sender_id),
  revision = GREATEST(c.revision, COALESCE(mr.max_seq, 0))
FROM max_rev mr
LEFT JOIN latest_msg lm ON lm.conversation_id = mr.conversation_id
WHERE c.id = mr.conversation_id;

-- 7.5 Reconcile participant last_read_seq, last_delivered_seq, and unread_count
UPDATE public.conversation_participants cp
SET
  last_read_seq = COALESCE((
    SELECT MAX(m.seq)
    FROM public.messages m
    WHERE m.conversation_id = cp.conversation_id
      AND cp.last_read_at IS NOT NULL
      AND m.created_at <= cp.last_read_at
  ), cp.last_read_seq),
  last_delivered_seq = GREATEST(
    cp.last_delivered_seq,
    COALESCE((
      SELECT MAX(m.seq)
      FROM public.messages m
      WHERE m.conversation_id = cp.conversation_id
    ), 0)
  ),
  unread_count = COALESCE((
    SELECT COUNT(*)::integer
    FROM public.messages m
    WHERE m.conversation_id = cp.conversation_id
      AND m.sender_id <> cp.user_id
      AND m.deleted_at IS NULL
      AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
  ), 0);
