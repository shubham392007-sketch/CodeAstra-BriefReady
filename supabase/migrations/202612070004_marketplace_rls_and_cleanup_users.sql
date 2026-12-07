-- BriefReady Post-Merge Audit Migration 4:
-- Clean up re-created legacy public.users, migrate Marketplace user FKs to auth.users(id),
-- backfill empty marketplace display names, and enable strict RLS across all 5 Marketplace tables.
-- Forward-only, idempotent, preserves all existing Marketplace and user rows.

-- 1. Pre-flight verification: ensure every existing user reference across all Marketplace tables
--    is a valid UUID present in auth.users(id) before modifying constraints or converting types.
DO $$
DECLARE
  v_bad_profiles INTEGER;
  v_bad_listings INTEGER;
  v_bad_apps INTEGER;
  v_bad_msgs INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_bad_profiles
  FROM public.marketplace_profiles mp
  WHERE mp.user_id IS NULL
     OR mp.user_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = mp.user_id::uuid);

  IF v_bad_profiles > 0 THEN
    RAISE EXCEPTION 'Aborting migration: % marketplace_profiles row(s) have user_id not present in auth.users.', v_bad_profiles;
  END IF;

  SELECT COUNT(*) INTO v_bad_listings
  FROM public.marketplace_listings ml
  WHERE ml.owner_id IS NULL
     OR ml.owner_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = ml.owner_id::uuid);

  IF v_bad_listings > 0 THEN
    RAISE EXCEPTION 'Aborting migration: % marketplace_listings row(s) have owner_id not present in auth.users.', v_bad_listings;
  END IF;

  SELECT COUNT(*) INTO v_bad_apps
  FROM public.marketplace_applications ma
  WHERE ma.applicant_id IS NULL
     OR ma.applicant_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = ma.applicant_id::uuid);

  IF v_bad_apps > 0 THEN
    RAISE EXCEPTION 'Aborting migration: % marketplace_applications row(s) have applicant_id not present in auth.users.', v_bad_apps;
  END IF;

  SELECT COUNT(*) INTO v_bad_msgs
  FROM public.marketplace_messages mm
  WHERE mm.sender_id IS NULL
     OR mm.sender_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = mm.sender_id::uuid);

  IF v_bad_msgs > 0 THEN
    RAISE EXCEPTION 'Aborting migration: % marketplace_messages row(s) have sender_id not present in auth.users.', v_bad_msgs;
  END IF;
END $$;

-- 2. Backfill empty marketplace_profiles.display_name from public.profiles.full_name
UPDATE public.marketplace_profiles mp
SET display_name = p.full_name
FROM public.profiles p
WHERE p.id::text = mp.user_id::text
  AND NULLIF(TRIM(mp.display_name), '') IS NULL
  AND NULLIF(TRIM(p.full_name), '') IS NOT NULL;

-- 3. Drop legacy FKs referencing public.users(id)
ALTER TABLE public.marketplace_profiles
  DROP CONSTRAINT IF EXISTS marketplace_profiles_user_id_fkey;

ALTER TABLE public.marketplace_listings
  DROP CONSTRAINT IF EXISTS marketplace_listings_owner_id_fkey;

ALTER TABLE public.marketplace_applications
  DROP CONSTRAINT IF EXISTS marketplace_applications_applicant_id_fkey;

ALTER TABLE public.marketplace_messages
  DROP CONSTRAINT IF EXISTS marketplace_messages_sender_id_fkey;

-- 4. Convert Marketplace user-ID columns from TEXT to UUID cleanly (idempotent)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'marketplace_profiles'
      AND column_name = 'user_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.marketplace_profiles
      ALTER COLUMN user_id TYPE UUID USING user_id::uuid;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'marketplace_listings'
      AND column_name = 'owner_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.marketplace_listings
      ALTER COLUMN owner_id TYPE UUID USING owner_id::uuid;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'marketplace_applications'
      AND column_name = 'applicant_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.marketplace_applications
      ALTER COLUMN applicant_id TYPE UUID USING applicant_id::uuid;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'marketplace_messages'
      AND column_name = 'sender_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.marketplace_messages
      ALTER COLUMN sender_id TYPE UUID USING sender_id::uuid;
  END IF;
END $$;

-- 5. Attach FKs referencing auth.users(id) with ON DELETE CASCADE
ALTER TABLE public.marketplace_profiles
  DROP CONSTRAINT IF EXISTS marketplace_profiles_user_id_auth_fkey;
ALTER TABLE public.marketplace_profiles
  ADD CONSTRAINT marketplace_profiles_user_id_auth_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.marketplace_listings
  DROP CONSTRAINT IF EXISTS marketplace_listings_owner_id_auth_fkey;
ALTER TABLE public.marketplace_listings
  ADD CONSTRAINT marketplace_listings_owner_id_auth_fkey
  FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.marketplace_applications
  DROP CONSTRAINT IF EXISTS marketplace_applications_applicant_id_auth_fkey;
ALTER TABLE public.marketplace_applications
  ADD CONSTRAINT marketplace_applications_applicant_id_auth_fkey
  FOREIGN KEY (applicant_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.marketplace_messages
  DROP CONSTRAINT IF EXISTS marketplace_messages_sender_id_auth_fkey;
ALTER TABLE public.marketplace_messages
  ADD CONSTRAINT marketplace_messages_sender_id_auth_fkey
  FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- Supporting indexes on foreign key columns
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_owner_id
  ON public.marketplace_listings(owner_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_applications_applicant_id
  ON public.marketplace_applications(applicant_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_messages_sender_id
  ON public.marketplace_messages(sender_id);

-- 6. Remove legacy public.users table (stored password_hash and legacy auth state)
DROP TABLE IF EXISTS public.users;

-- 7. Revoke public/anon privileges, grant authenticated/service_role, and enable RLS on all 5 Marketplace tables
DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'marketplace_profiles',
    'marketplace_listings',
    'marketplace_attachments',
    'marketplace_applications',
    'marketplace_messages'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon;', v_tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
  END LOOP;
END $$;

-- 8. Strict Marketplace RLS Policies

-- 8.1 marketplace_profiles: owner full access; listing owner can view applicant profile ONLY when allow_client_view_profile = 1
DROP POLICY IF EXISTS "marketplace_profiles_select" ON public.marketplace_profiles;
CREATE POLICY "marketplace_profiles_select"
  ON public.marketplace_profiles FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      allow_client_view_profile = 1
      AND EXISTS (
        SELECT 1
        FROM public.marketplace_applications a
        JOIN public.marketplace_listings l ON l.id = a.listing_id
        WHERE a.applicant_id = marketplace_profiles.user_id
          AND l.owner_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "marketplace_profiles_insert" ON public.marketplace_profiles;
CREATE POLICY "marketplace_profiles_insert"
  ON public.marketplace_profiles FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "marketplace_profiles_update" ON public.marketplace_profiles;
CREATE POLICY "marketplace_profiles_update"
  ON public.marketplace_profiles FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "marketplace_profiles_delete" ON public.marketplace_profiles;
CREATE POLICY "marketplace_profiles_delete"
  ON public.marketplace_profiles FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- 8.2 marketplace_listings: open listings readable by authenticated members; closed readable only by owner or applicant; writes owner-only
DROP POLICY IF EXISTS "marketplace_listings_select" ON public.marketplace_listings;
CREATE POLICY "marketplace_listings_select"
  ON public.marketplace_listings FOR SELECT
  TO authenticated
  USING (
    status = 'open'
    OR owner_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.marketplace_applications a
      WHERE a.listing_id = marketplace_listings.id
        AND a.applicant_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "marketplace_listings_insert" ON public.marketplace_listings;
CREATE POLICY "marketplace_listings_insert"
  ON public.marketplace_listings FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "marketplace_listings_update" ON public.marketplace_listings;
CREATE POLICY "marketplace_listings_update"
  ON public.marketplace_listings FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "marketplace_listings_delete" ON public.marketplace_listings;
CREATE POLICY "marketplace_listings_delete"
  ON public.marketplace_listings FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- 8.3 marketplace_attachments: readable when parent listing is visible; writable only by listing owner
DROP POLICY IF EXISTS "marketplace_attachments_select" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_select"
  ON public.marketplace_attachments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_attachments.listing_id
        AND (
          l.status = 'open'
          OR l.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1
            FROM public.marketplace_applications a
            WHERE a.listing_id = l.id
              AND a.applicant_id = auth.uid()
          )
        )
    )
  );

DROP POLICY IF EXISTS "marketplace_attachments_owner_insert" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_owner_insert"
  ON public.marketplace_attachments FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_attachments.listing_id
        AND l.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "marketplace_attachments_owner_update" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_owner_update"
  ON public.marketplace_attachments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_attachments.listing_id
        AND l.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_attachments.listing_id
        AND l.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "marketplace_attachments_owner_delete" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_owner_delete"
  ON public.marketplace_attachments FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_attachments.listing_id
        AND l.owner_id = auth.uid()
    )
  );

-- 8.4 marketplace_applications: readable/updatable only by applicant or listing owner; insert only by non-owner on open listing
DROP POLICY IF EXISTS "marketplace_applications_select" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_select"
  ON public.marketplace_applications FOR SELECT
  TO authenticated
  USING (
    applicant_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_applications.listing_id
        AND l.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "marketplace_applications_insert" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_insert"
  ON public.marketplace_applications FOR INSERT
  TO authenticated
  WITH CHECK (
    applicant_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_applications.listing_id
        AND l.status = 'open'
        AND l.owner_id <> auth.uid()
    )
  );

DROP POLICY IF EXISTS "marketplace_applications_update" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_update"
  ON public.marketplace_applications FOR UPDATE
  TO authenticated
  USING (
    applicant_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_applications.listing_id
        AND l.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    applicant_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.marketplace_listings l
      WHERE l.id = marketplace_applications.listing_id
        AND l.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "marketplace_applications_delete" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_delete"
  ON public.marketplace_applications FOR DELETE
  TO authenticated
  USING (applicant_id = auth.uid());

-- 8.5 marketplace_messages: strictly scoped to applicant and listing owner of the application
DROP POLICY IF EXISTS "marketplace_messages_select" ON public.marketplace_messages;
CREATE POLICY "marketplace_messages_select"
  ON public.marketplace_messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.marketplace_applications a
      JOIN public.marketplace_listings l ON l.id = a.listing_id
      WHERE a.id = marketplace_messages.application_id
        AND (a.applicant_id = auth.uid() OR l.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "marketplace_messages_insert" ON public.marketplace_messages;
CREATE POLICY "marketplace_messages_insert"
  ON public.marketplace_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.marketplace_applications a
      JOIN public.marketplace_listings l ON l.id = a.listing_id
      WHERE a.id = marketplace_messages.application_id
        AND (a.applicant_id = auth.uid() OR l.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "marketplace_messages_delete" ON public.marketplace_messages;
CREATE POLICY "marketplace_messages_delete"
  ON public.marketplace_messages FOR DELETE
  TO authenticated
  USING (sender_id = auth.uid());
