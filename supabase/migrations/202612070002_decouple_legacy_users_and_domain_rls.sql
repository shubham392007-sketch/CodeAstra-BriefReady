-- BriefReady Phase 1 Migration 2:
-- Decouple Legacy public.users, Migrate owner_id FKs to auth.users(id),
-- and Enable Ownership-Enforced RLS Across All 16 Domain Tables.
-- Preserves all existing projects, sources, analyses, briefs, and exports.

-- 1. Pre-flight verification: ensure every existing owner_id in projects & source_documents
--    is a valid UUID present in auth.users(id) before modifying constraints.
DO $$
DECLARE
  v_bad_projects INTEGER;
  v_bad_sources INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_bad_projects
  FROM public.projects p
  WHERE p.owner_id IS NULL
     OR p.owner_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.owner_id::uuid);

  IF v_bad_projects > 0 THEN
    RAISE EXCEPTION 'Aborting migration: % project(s) have owner_id not present in auth.users.', v_bad_projects;
  END IF;

  SELECT COUNT(*) INTO v_bad_sources
  FROM public.source_documents s
  WHERE s.owner_id IS NULL
     OR s.owner_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = s.owner_id::uuid);

  IF v_bad_sources > 0 THEN
    RAISE EXCEPTION 'Aborting migration: % source_document(s) have owner_id not present in auth.users.', v_bad_sources;
  END IF;
END $$;

-- 2. Drop legacy FKs referencing public.users(id)
ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_owner_id_fkey;

ALTER TABLE public.source_documents
  DROP CONSTRAINT IF EXISTS source_documents_owner_id_fkey;

-- 3. Convert owner_id columns from TEXT to UUID cleanly (idempotent)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'projects'
      AND column_name = 'owner_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.projects
      ALTER COLUMN owner_id TYPE UUID USING owner_id::uuid;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'source_documents'
      AND column_name = 'owner_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.source_documents
      ALTER COLUMN owner_id TYPE UUID USING owner_id::uuid;
  END IF;
END $$;

-- 4. Attach FKs referencing auth.users(id) with ON DELETE CASCADE
ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_owner_id_auth_fkey;
ALTER TABLE public.projects
  ADD CONSTRAINT projects_owner_id_auth_fkey
  FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.source_documents
  DROP CONSTRAINT IF EXISTS source_documents_owner_id_auth_fkey;
ALTER TABLE public.source_documents
  ADD CONSTRAINT source_documents_owner_id_auth_fkey
  FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- Indexes on owner_id columns
CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON public.projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_source_documents_owner_id ON public.source_documents(owner_id);

-- 5. Remove legacy public.users table (stored password_hash and legacy IDs)
DROP TABLE IF EXISTS public.users;

-- 6. Revoke public/anon access & grant least-privilege authenticated/service_role access on all 16 domain tables
DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'projects',
    'project_processing_config',
    'source_documents',
    'source_extractions',
    'content_blocks',
    'evidence_units',
    'evidence_chunks',
    'analyses',
    'requirements',
    'requirement_revisions',
    'clarifications',
    'clarification_revisions',
    'brief_drafts',
    'brief_versions',
    'brief_checklist_items',
    'brief_exports'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon;', v_tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
  END LOOP;
END $$;

-- 7. Ownership-enforced RLS policies on all 16 domain tables

-- 7.1 projects (direct owner_id = auth.uid())
DROP POLICY IF EXISTS "projects_owner_all" ON public.projects;
CREATE POLICY "projects_owner_all"
  ON public.projects FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 7.2 source_documents (owner_id = auth.uid() AND parent project owned by auth.uid())
DROP POLICY IF EXISTS "source_documents_owner_all" ON public.source_documents;
CREATE POLICY "source_documents_owner_all"
  ON public.source_documents FOR ALL
  TO authenticated
  USING (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = source_documents.project_id AND p.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = source_documents.project_id AND p.owner_id = auth.uid()
    )
  );

-- 7.3 All 14 project-scoped child tables (verified via projects.owner_id = auth.uid())
DO $$
DECLARE
  v_tbl TEXT;
  v_child_tables TEXT[] := ARRAY[
    'project_processing_config',
    'source_extractions',
    'content_blocks',
    'evidence_units',
    'evidence_chunks',
    'analyses',
    'requirements',
    'requirement_revisions',
    'clarifications',
    'clarification_revisions',
    'brief_drafts',
    'brief_versions',
    'brief_checklist_items',
    'brief_exports'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_child_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%I_owner_all" ON public.%I;', v_tbl, v_tbl);
    EXECUTE format(
      'CREATE POLICY "%I_owner_all" ON public.%I FOR ALL TO authenticated ' ||
      'USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = %I.project_id AND p.owner_id = auth.uid())) ' ||
      'WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = %I.project_id AND p.owner_id = auth.uid()));',
      v_tbl, v_tbl, v_tbl, v_tbl
    );
  END LOOP;
END $$;

-- ============================================================================
-- ROLLBACK GUIDANCE:
--   Re-creating legacy public.users is NOT recommended. To inspect or temporarily
--   adjust policies, drop specific policies on public.<table_name> without
--   disabling RLS in production.
-- ============================================================================
