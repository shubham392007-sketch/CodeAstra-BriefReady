-- BriefReady Post-Merge Audit Migration 5:
-- Break mutual RLS recursion between marketplace_listings and marketplace_applications
-- using least-privilege SECURITY DEFINER predicates scoped strictly to auth.uid().

CREATE OR REPLACE FUNCTION public.is_marketplace_listing_owner(p_listing_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_listings l
    WHERE l.id = p_listing_id
      AND l.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_marketplace_listing_open_for_applicant(p_listing_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_listings l
    WHERE l.id = p_listing_id
      AND l.status = 'open'
      AND l.owner_id <> auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_applied_to_marketplace_listing(p_listing_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_applications a
    WHERE a.listing_id = p_listing_id
      AND a.applicant_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_marketplace_applicant_profile(p_applicant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_applications a
    JOIN public.marketplace_listings l ON l.id = a.listing_id
    WHERE a.applicant_id = p_applicant_id
      AND l.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_marketplace_listing(p_listing_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_listings l
    WHERE l.id = p_listing_id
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
  );
$$;

CREATE OR REPLACE FUNCTION public.is_marketplace_application_participant(p_application_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_applications a
    JOIN public.marketplace_listings l ON l.id = a.listing_id
    WHERE a.id = p_application_id
      AND (a.applicant_id = auth.uid() OR l.owner_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_marketplace_listing_owner(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_marketplace_listing_open_for_applicant(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_applied_to_marketplace_listing(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_marketplace_applicant_profile(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_marketplace_listing(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_marketplace_application_participant(TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_marketplace_listing_owner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_marketplace_listing_open_for_applicant(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_applied_to_marketplace_listing(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_marketplace_applicant_profile(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_marketplace_listing(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_marketplace_application_participant(TEXT) TO authenticated;

-- Rebuild Marketplace RLS policies with recursion-free predicates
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
  );

DROP POLICY IF EXISTS "marketplace_listings_select" ON public.marketplace_listings;
CREATE POLICY "marketplace_listings_select"
  ON public.marketplace_listings FOR SELECT
  TO authenticated
  USING (
    status = 'open'
    OR owner_id = auth.uid()
    OR public.has_applied_to_marketplace_listing(id)
  );

DROP POLICY IF EXISTS "marketplace_attachments_select" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_select"
  ON public.marketplace_attachments FOR SELECT
  TO authenticated
  USING (public.can_view_marketplace_listing(listing_id));

DROP POLICY IF EXISTS "marketplace_attachments_owner_insert" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_owner_insert"
  ON public.marketplace_attachments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_marketplace_listing_owner(listing_id));

DROP POLICY IF EXISTS "marketplace_attachments_owner_update" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_owner_update"
  ON public.marketplace_attachments FOR UPDATE
  TO authenticated
  USING (public.is_marketplace_listing_owner(listing_id))
  WITH CHECK (public.is_marketplace_listing_owner(listing_id));

DROP POLICY IF EXISTS "marketplace_attachments_owner_delete" ON public.marketplace_attachments;
CREATE POLICY "marketplace_attachments_owner_delete"
  ON public.marketplace_attachments FOR DELETE
  TO authenticated
  USING (public.is_marketplace_listing_owner(listing_id));

DROP POLICY IF EXISTS "marketplace_applications_select" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_select"
  ON public.marketplace_applications FOR SELECT
  TO authenticated
  USING (
    applicant_id = auth.uid()
    OR public.is_marketplace_listing_owner(listing_id)
  );

DROP POLICY IF EXISTS "marketplace_applications_insert" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_insert"
  ON public.marketplace_applications FOR INSERT
  TO authenticated
  WITH CHECK (
    applicant_id = auth.uid()
    AND public.is_marketplace_listing_open_for_applicant(listing_id)
  );

DROP POLICY IF EXISTS "marketplace_applications_update" ON public.marketplace_applications;
CREATE POLICY "marketplace_applications_update"
  ON public.marketplace_applications FOR UPDATE
  TO authenticated
  USING (
    applicant_id = auth.uid()
    OR public.is_marketplace_listing_owner(listing_id)
  )
  WITH CHECK (
    applicant_id = auth.uid()
    OR public.is_marketplace_listing_owner(listing_id)
  );

DROP POLICY IF EXISTS "marketplace_messages_select" ON public.marketplace_messages;
CREATE POLICY "marketplace_messages_select"
  ON public.marketplace_messages FOR SELECT
  TO authenticated
  USING (public.is_marketplace_application_participant(application_id));

DROP POLICY IF EXISTS "marketplace_messages_insert" ON public.marketplace_messages;
CREATE POLICY "marketplace_messages_insert"
  ON public.marketplace_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_marketplace_application_participant(application_id)
  );
