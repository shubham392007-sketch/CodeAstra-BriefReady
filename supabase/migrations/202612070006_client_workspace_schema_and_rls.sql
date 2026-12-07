-- BriefReady Client Workspace Migration (Supabase PostgreSQL 202612070006)
-- Adds dual-role ('freelancer' | 'client') support, extends Marketplace tables additively,
-- creates Client Workspace domain tables with strict RLS, and updates profile trigger safely.
-- Forward-only, idempotent, preserves all existing Freelancer and Marketplace rows.

-- 1. Create the 5 new Client Workspace tables (NOT prefixed marketplace_)
CREATE TABLE IF NOT EXISTS public.client_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  organization_name TEXT NOT NULL DEFAULT '',
  client_type TEXT NOT NULL DEFAULT 'individual',
  industry TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  contact_preferences_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.client_shortlisted_freelancers (
  id TEXT PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  freelancer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_id TEXT REFERENCES public.marketplace_listings(id) ON DELETE SET NULL,
  application_id TEXT REFERENCES public.marketplace_applications(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (client_id, freelancer_id)
);

CREATE INDEX IF NOT EXISTS idx_pg_client_shortlisted_client
  ON public.client_shortlisted_freelancers(client_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.client_projects (
  id TEXT PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  freelancer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  listing_id TEXT REFERENCES public.marketplace_listings(id) ON DELETE SET NULL,
  application_id TEXT UNIQUE REFERENCES public.marketplace_applications(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  requirements TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_start'
    CHECK (status IN ('pending_start', 'active', 'on_hold', 'completed', 'cancelled')),
  start_date TEXT,
  expected_deadline TEXT,
  budget TEXT NOT NULL DEFAULT '',
  timeline TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_client_projects_client
  ON public.client_projects(client_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_client_projects_freelancer
  ON public.client_projects(freelancer_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.client_project_activity (
  id TEXT PRIMARY KEY,
  client_project_id TEXT NOT NULL REFERENCES public.client_projects(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'client',
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_client_project_activity_project
  ON public.client_project_activity(client_project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.opportunity_invitations (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES public.marketplace_listings(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  freelancer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent'
    CHECK (status IN ('sent', 'viewed', 'applied', 'declined')),
  created_at TEXT NOT NULL,
  UNIQUE (listing_id, freelancer_id)
);

CREATE INDEX IF NOT EXISTS idx_pg_opportunity_invitations_client
  ON public.opportunity_invitations(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_opportunity_invitations_freelancer
  ON public.opportunity_invitations(freelancer_id, created_at DESC);

-- 2. Revoke PUBLIC/anon, grant authenticated/service_role, and enable RLS on all 5 new tables
DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'client_profiles',
    'client_shortlisted_freelancers',
    'client_projects',
    'client_project_activity',
    'opportunity_invitations'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon;', v_tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
  END LOOP;
END $$;

-- 3. Extend public.profiles to allow ('freelancer', 'client') while keeping role immutable to clients
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I;', v_con.conname);
  END LOOP;

  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check CHECK (role IN ('freelancer', 'client'));
END $$;

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role IN ('freelancer', 'client')
    AND account_status = 'active'
  );

-- 4. Update auth.users signup trigger to honor explicit signup_role = 'client' (defaulting safely to 'freelancer')
CREATE OR REPLACE FUNCTION public.handle_new_freelancer_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT;
  v_provider TEXT;
  v_role TEXT;
  v_full_name TEXT;
  v_avatar_url TEXT;
  v_meta JSONB;
  v_now TEXT;
BEGIN
  v_meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_email := NULLIF(TRIM(LOWER(COALESCE(NEW.email, ''))), '');
  v_now := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  v_provider := LOWER(
    COALESCE(
      NULLIF(TRIM(COALESCE(NEW.raw_app_meta_data, '{}'::jsonb) ->> 'provider'), ''),
      'email'
    )
  );
  IF v_provider NOT IN ('email', 'google', 'github') THEN
    v_provider := 'email';
  END IF;

  IF LOWER(TRIM(COALESCE(v_meta ->> 'signup_role', ''))) = 'client' THEN
    v_role := 'client';
  ELSE
    v_role := 'freelancer';
  END IF;

  v_full_name := COALESCE(
    NULLIF(TRIM(COALESCE(v_meta ->> 'full_name', '')), ''),
    NULLIF(TRIM(COALESCE(v_meta ->> 'name', '')), ''),
    NULLIF(TRIM(COALESCE(v_meta ->> 'user_name', '')), ''),
    NULLIF(TRIM(COALESCE(v_meta ->> 'preferred_username', '')), ''),
    CASE
      WHEN v_email IS NOT NULL AND POSITION('@' IN v_email) > 1
        THEN NULLIF(TRIM(SPLIT_PART(v_email, '@', 1)), '')
      ELSE NULL
    END,
    CASE WHEN v_role = 'client' THEN 'Client' ELSE 'Freelancer' END
  );

  v_avatar_url := COALESCE(
    NULLIF(TRIM(COALESCE(v_meta ->> 'avatar_url', '')), ''),
    NULLIF(TRIM(COALESCE(v_meta ->> 'picture', '')), ''),
    NULL
  );

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    role,
    auth_provider,
    onboarding_completed,
    account_status
  )
  VALUES (
    NEW.id,
    v_email,
    v_full_name,
    v_avatar_url,
    v_role,
    v_provider,
    FALSE,
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_role = 'client' THEN
    INSERT INTO public.client_profiles (
      user_id,
      full_name,
      created_at,
      updated_at
    )
    VALUES (
      NEW.id,
      v_full_name,
      v_now,
      v_now
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_freelancer_user() FROM PUBLIC, anon, authenticated;

-- 5. Extend existing Marketplace tables additively
ALTER TABLE public.marketplace_profiles
  ADD COLUMN IF NOT EXISTS account_role TEXT NOT NULL DEFAULT 'freelancer';

ALTER TABLE public.marketplace_listings
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS budget_type TEXT NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS budget_min DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS budget_max DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS deadline TEXT,
  ADD COLUMN IF NOT EXISTS experience_level TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS work_mode TEXT NOT NULL DEFAULT 'remote';

UPDATE public.marketplace_listings
SET lifecycle_status = status
WHERE lifecycle_status IS NULL OR lifecycle_status = '';

ALTER TABLE public.marketplace_applications
  ADD COLUMN IF NOT EXISTS is_shortlisted INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shortlisted_at TEXT,
  ADD COLUMN IF NOT EXISTS client_feedback TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS client_last_read_at TEXT,
  ADD COLUMN IF NOT EXISTS applicant_last_read_at TEXT,
  ADD COLUMN IF NOT EXISTS status_history_json TEXT NOT NULL DEFAULT '[]';

-- 6. Recursion-free SECURITY DEFINER RLS helper predicates
CREATE OR REPLACE FUNCTION public.is_authenticated_client()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'client'
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_freelancer_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.role = 'freelancer'
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_client_project(p_project_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_projects cp
    WHERE cp.id = p_project_id
      AND (cp.client_id = auth.uid() OR cp.freelancer_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_client_project_owner(p_project_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.client_projects cp
    WHERE cp.id = p_project_id
      AND cp.client_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_authenticated_client() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_freelancer_account(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_client_project(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_client_project_owner(TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_authenticated_client() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_freelancer_account(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_client_project(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_client_project_owner(TEXT) TO authenticated;

-- 7. Update marketplace_profiles_select so authenticated clients can discover opt-in freelancers
DROP POLICY IF EXISTS "marketplace_profiles_select" ON public.marketplace_profiles;
CREATE POLICY "marketplace_profiles_select"
  ON public.marketplace_profiles FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      allow_client_view_profile = 1
      AND public.can_view_marketplace_applicant_profile(user_id)
    )
    OR (
      allow_client_view_profile = 1
      AND public.is_authenticated_client()
      AND public.is_freelancer_account(user_id)
    )
  );

-- 8. Strict RLS Policies on the 5 new Client Workspace tables

-- 8.1 client_profiles
DROP POLICY IF EXISTS "client_profiles_select" ON public.client_profiles;
CREATE POLICY "client_profiles_select"
  ON public.client_profiles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "client_profiles_insert" ON public.client_profiles;
CREATE POLICY "client_profiles_insert"
  ON public.client_profiles FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "client_profiles_update" ON public.client_profiles;
CREATE POLICY "client_profiles_update"
  ON public.client_profiles FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "client_profiles_delete" ON public.client_profiles;
CREATE POLICY "client_profiles_delete"
  ON public.client_profiles FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- 8.2 client_shortlisted_freelancers
DROP POLICY IF EXISTS "client_shortlisted_select" ON public.client_shortlisted_freelancers;
CREATE POLICY "client_shortlisted_select"
  ON public.client_shortlisted_freelancers FOR SELECT
  TO authenticated
  USING (client_id = auth.uid());

DROP POLICY IF EXISTS "client_shortlisted_insert" ON public.client_shortlisted_freelancers;
CREATE POLICY "client_shortlisted_insert"
  ON public.client_shortlisted_freelancers FOR INSERT
  TO authenticated
  WITH CHECK (client_id = auth.uid());

DROP POLICY IF EXISTS "client_shortlisted_update" ON public.client_shortlisted_freelancers;
CREATE POLICY "client_shortlisted_update"
  ON public.client_shortlisted_freelancers FOR UPDATE
  TO authenticated
  USING (client_id = auth.uid())
  WITH CHECK (client_id = auth.uid());

DROP POLICY IF EXISTS "client_shortlisted_delete" ON public.client_shortlisted_freelancers;
CREATE POLICY "client_shortlisted_delete"
  ON public.client_shortlisted_freelancers FOR DELETE
  TO authenticated
  USING (client_id = auth.uid());

-- 8.3 client_projects
DROP POLICY IF EXISTS "client_projects_select" ON public.client_projects;
CREATE POLICY "client_projects_select"
  ON public.client_projects FOR SELECT
  TO authenticated
  USING (client_id = auth.uid() OR freelancer_id = auth.uid());

DROP POLICY IF EXISTS "client_projects_insert" ON public.client_projects;
CREATE POLICY "client_projects_insert"
  ON public.client_projects FOR INSERT
  TO authenticated
  WITH CHECK (client_id = auth.uid());

DROP POLICY IF EXISTS "client_projects_update" ON public.client_projects;
CREATE POLICY "client_projects_update"
  ON public.client_projects FOR UPDATE
  TO authenticated
  USING (client_id = auth.uid())
  WITH CHECK (client_id = auth.uid());

DROP POLICY IF EXISTS "client_projects_delete" ON public.client_projects;
CREATE POLICY "client_projects_delete"
  ON public.client_projects FOR DELETE
  TO authenticated
  USING (client_id = auth.uid());

-- 8.4 client_project_activity
DROP POLICY IF EXISTS "client_project_activity_select" ON public.client_project_activity;
CREATE POLICY "client_project_activity_select"
  ON public.client_project_activity FOR SELECT
  TO authenticated
  USING (public.can_access_client_project(client_project_id));

DROP POLICY IF EXISTS "client_project_activity_insert" ON public.client_project_activity;
CREATE POLICY "client_project_activity_insert"
  ON public.client_project_activity FOR INSERT
  TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND public.can_access_client_project(client_project_id)
  );

DROP POLICY IF EXISTS "client_project_activity_delete" ON public.client_project_activity;
CREATE POLICY "client_project_activity_delete"
  ON public.client_project_activity FOR DELETE
  TO authenticated
  USING (public.is_client_project_owner(client_project_id));

-- 8.5 opportunity_invitations
DROP POLICY IF EXISTS "opportunity_invitations_select" ON public.opportunity_invitations;
CREATE POLICY "opportunity_invitations_select"
  ON public.opportunity_invitations FOR SELECT
  TO authenticated
  USING (client_id = auth.uid() OR freelancer_id = auth.uid());

DROP POLICY IF EXISTS "opportunity_invitations_insert" ON public.opportunity_invitations;
CREATE POLICY "opportunity_invitations_insert"
  ON public.opportunity_invitations FOR INSERT
  TO authenticated
  WITH CHECK (
    client_id = auth.uid()
    AND public.is_marketplace_listing_owner(listing_id)
  );

DROP POLICY IF EXISTS "opportunity_invitations_update" ON public.opportunity_invitations;
CREATE POLICY "opportunity_invitations_update"
  ON public.opportunity_invitations FOR UPDATE
  TO authenticated
  USING (client_id = auth.uid() OR freelancer_id = auth.uid())
  WITH CHECK (client_id = auth.uid() OR freelancer_id = auth.uid());

DROP POLICY IF EXISTS "opportunity_invitations_delete" ON public.opportunity_invitations;
CREATE POLICY "opportunity_invitations_delete"
  ON public.opportunity_invitations FOR DELETE
  TO authenticated
  USING (client_id = auth.uid());
