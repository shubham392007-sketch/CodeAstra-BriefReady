-- BriefReady Phase 1 Migration 1:
-- Freelancer Profiles Table, Constraints, Indexes, Protections & Auto-Creation Trigger
-- Forward-only migration (does not modify historical 202612060001).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. public.profiles table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NULL,
  role TEXT NOT NULL DEFAULT 'freelancer' CHECK (role = 'freelancer'),
  auth_provider TEXT NOT NULL DEFAULT 'email' CHECK (auth_provider IN ('email', 'google', 'github')),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'deleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes: partial unique index on non-empty lower(email) so nullable OAuth emails never collide
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_unique
  ON public.profiles (LOWER(email))
  WHERE email IS NOT NULL AND email <> '';

CREATE INDEX IF NOT EXISTS idx_profiles_account_status
  ON public.profiles (account_status);

CREATE INDEX IF NOT EXISTS idx_profiles_auth_provider
  ON public.profiles (auth_provider);

-- 2. updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_profiles_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_set_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_profiles_updated_at();

-- 3. Protect immutable/server-controlled profile fields against authenticated client updates
CREATE OR REPLACE FUNCTION public.protect_profiles_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.role() = 'authenticated' OR current_user = 'authenticated' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile id cannot be modified.' USING ERRCODE = '42501';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Profile email is managed by Supabase Auth.' USING ERRCODE = '42501';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Profile role cannot be modified by client.' USING ERRCODE = '42501';
    END IF;
    IF NEW.auth_provider IS DISTINCT FROM OLD.auth_provider THEN
      RAISE EXCEPTION 'Profile auth_provider cannot be modified by client.' USING ERRCODE = '42501';
    END IF;
    IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
      RAISE EXCEPTION 'Profile account_status cannot be modified by client.' USING ERRCODE = '42501';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Profile created_at cannot be modified.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_fields ON public.profiles;
CREATE TRIGGER trg_profiles_protect_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profiles_immutable_fields();

-- 4. Trusted SECURITY DEFINER trigger to auto-create freelancer profile on auth.users INSERT
CREATE OR REPLACE FUNCTION public.handle_new_freelancer_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT;
  v_provider TEXT;
  v_full_name TEXT;
  v_avatar_url TEXT;
  v_meta JSONB;
BEGIN
  v_meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_email := NULLIF(TRIM(LOWER(COALESCE(NEW.email, ''))), '');

  v_provider := LOWER(
    COALESCE(
      NULLIF(TRIM(COALESCE(NEW.raw_app_meta_data, '{}'::jsonb) ->> 'provider'), ''),
      'email'
    )
  );
  IF v_provider NOT IN ('email', 'google', 'github') THEN
    v_provider := 'email';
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
    'Freelancer'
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
    'freelancer',
    v_provider,
    FALSE,
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_freelancer_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_briefready ON auth.users;
CREATE TRIGGER on_auth_user_created_briefready
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_freelancer_user();

-- 5. Backfill existing auth.users into public.profiles idempotently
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
SELECT
  u.id,
  NULLIF(TRIM(LOWER(COALESCE(u.email, ''))), ''),
  COALESCE(
    NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'full_name', '')), ''),
    NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'name', '')), ''),
    NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'user_name', '')), ''),
    NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'preferred_username', '')), ''),
    CASE
      WHEN NULLIF(TRIM(LOWER(COALESCE(u.email, ''))), '') IS NOT NULL
           AND POSITION('@' IN u.email) > 1
        THEN NULLIF(TRIM(SPLIT_PART(LOWER(u.email), '@', 1)), '')
      ELSE NULL
    END,
    'Freelancer'
  ),
  COALESCE(
    NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'avatar_url', '')), ''),
    NULLIF(TRIM(COALESCE(u.raw_user_meta_data ->> 'picture', '')), ''),
    NULL
  ),
  'freelancer',
  CASE
    WHEN LOWER(COALESCE(u.raw_app_meta_data ->> 'provider', 'email')) IN ('email', 'google', 'github')
      THEN LOWER(COALESCE(u.raw_app_meta_data ->> 'provider', 'email'))
    ELSE 'email'
  END,
  FALSE,
  'active'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 6. Column-level privileges & Row Level Security on public.profiles
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url, onboarding_completed) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = 'freelancer'
    AND account_status = 'active'
  );

-- Note: No INSERT or DELETE policy or grant for authenticated/anon.
-- Profile creation occurs exclusively via on_auth_user_created_briefready;
-- deletion cascades from auth.users via controlled backend account deletion.

-- ============================================================================
-- ROLLBACK GUIDANCE (Manual execution only if reverting Phase 1):
--   DROP TRIGGER IF EXISTS on_auth_user_created_briefready ON auth.users;
--   DROP FUNCTION IF EXISTS public.handle_new_freelancer_user();
--   DROP TRIGGER IF EXISTS trg_profiles_protect_fields ON public.profiles;
--   DROP FUNCTION IF EXISTS public.protect_profiles_immutable_fields();
--   DROP TRIGGER IF EXISTS trg_profiles_set_updated_at ON public.profiles;
--   DROP FUNCTION IF EXISTS public.set_profiles_updated_at();
--   DROP TABLE IF EXISTS public.profiles;
-- ============================================================================
