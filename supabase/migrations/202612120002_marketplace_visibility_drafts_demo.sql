-- ============================================================================
-- BriefReady Marketplace Visibility, Draft Persistence & Demo Catalog Support
-- Migration: 202612120002_marketplace_visibility_drafts_demo.sql
-- ============================================================================

-- 1. Freelancer profile discovery & publication metadata
ALTER TABLE public.marketplace_profiles
  ADD COLUMN IF NOT EXISTS hourly_rate INTEGER,
  ADD COLUMN IF NOT EXISTS categories_json TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS languages_json TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_marketplace_profiles_discoverable
  ON public.marketplace_profiles (allow_client_view_profile, account_role, updated_at DESC);

-- 2. Opportunity draft persistence, concurrency revision, & idempotency
ALTER TABLE public.marketplace_listings
  ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS deliverables_json TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS screening_questions_json TEXT NOT NULL DEFAULT '[]';

CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_listings_owner_idempotency
  ON public.marketplace_listings (owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_owner_lifecycle
  ON public.marketplace_listings (owner_id, lifecycle_status, updated_at DESC);

-- 3. Optional versioned demo catalog metadata table (strictly separate from live profiles/listings)
CREATE TABLE IF NOT EXISTS public.marketplace_demo_catalog (
  demo_catalog_id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('opportunity', 'freelancer')),
  demo_category TEXT NOT NULL,
  demo_version TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  payload_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.marketplace_demo_catalog ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.marketplace_demo_catalog FROM PUBLIC, anon;
GRANT SELECT ON public.marketplace_demo_catalog TO authenticated;

DROP POLICY IF EXISTS "marketplace_demo_catalog_select" ON public.marketplace_demo_catalog;
CREATE POLICY "marketplace_demo_catalog_select"
  ON public.marketplace_demo_catalog FOR SELECT
  TO authenticated
  USING (is_demo = TRUE);
