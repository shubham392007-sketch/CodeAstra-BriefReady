-- BriefReady Supabase Postgres Schema, RLS Policies, Triggers & Storage Policies
-- Project ref: pepwlefcuawgxoxdmlyo
-- Note: Future team support (organizations, memberships, project_members, invitations)
-- can attach via project_id without altering the core project/evidence relationships.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. PROFILES (Freelancer-only for release 1)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  avatar_path TEXT NULL,
  account_type TEXT NOT NULL DEFAULT 'freelancer' CHECK (account_type = 'freelancer'),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND account_type = 'freelancer');

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND account_type = 'freelancer');

-- Idempotent auth.users -> public.profiles trigger (never grants elevated roles)
CREATE OR REPLACE FUNCTION public.handle_new_freelancer_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, account_type)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.email, ''),
    'freelancer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_briefready ON auth.users;
CREATE TRIGGER on_auth_user_created_briefready
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_freelancer_user();

-- 2. PROJECTS
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  client_name TEXT NULL,
  category TEXT NULL,
  description TEXT NULL,
  status TEXT NOT NULL DEFAULT 'Draft',
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('online', 'offline')),
  provider TEXT NOT NULL CHECK (provider IN ('sarvam', 'ollama')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ NULL,
  CONSTRAINT projects_mode_provider_consistency CHECK (
    (processing_mode = 'online' AND provider = 'sarvam') OR
    (processing_mode = 'offline' AND provider = 'ollama')
  )
);

CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.projects(owner_id, updated_at DESC);
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "projects_owner_all" ON public.projects;
CREATE POLICY "projects_owner_all"
  ON public.projects FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 3. PROJECT PROCESSING CONFIGS (No plain-text API keys)
CREATE TABLE IF NOT EXISTS public.project_processing_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('online', 'offline')),
  provider TEXT NOT NULL CHECK (provider IN ('sarvam', 'ollama')),
  model_identifier TEXT NULL,
  ollama_base_url TEXT NULL,
  encrypted_api_key TEXT NULL,
  key_iv TEXT NULL,
  key_auth_tag TEXT NULL,
  key_version INTEGER NOT NULL DEFAULT 1,
  has_api_key BOOLEAN NOT NULL DEFAULT FALSE,
  configuration_status TEXT NOT NULL DEFAULT 'Not Configured',
  last_error TEXT NULL,
  last_tested_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT config_mode_provider_consistency CHECK (
    (processing_mode = 'online' AND provider = 'sarvam') OR
    (processing_mode = 'offline' AND provider = 'ollama')
  )
);

ALTER TABLE public.project_processing_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "configs_owner_all" ON public.project_processing_configs;
CREATE POLICY "configs_owner_all"
  ON public.project_processing_configs FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_processing_configs.project_id AND p.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_processing_configs.project_id AND p.owner_id = auth.uid()
    )
  );

-- 4. SOURCE DOCUMENTS
CREATE TABLE IF NOT EXISTS public.source_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('pasted_text', 'pdf', 'docx', 'txt', 'image')),
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  storage_bucket TEXT NULL,
  storage_path TEXT NULL,
  original_text TEXT NULL,
  extraction_status TEXT NOT NULL DEFAULT 'Not Started',
  processing_status TEXT NOT NULL DEFAULT 'Uploaded',
  error_message TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_source_documents_project ON public.source_documents(project_id, created_at DESC);
ALTER TABLE public.source_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "source_documents_owner_all" ON public.source_documents;
CREATE POLICY "source_documents_owner_all"
  ON public.source_documents FOR ALL
  TO authenticated
  USING (
    owner_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = source_documents.project_id AND p.owner_id = auth.uid())
  )
  WITH CHECK (
    owner_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = source_documents.project_id AND p.owner_id = auth.uid())
  );

-- 5. SOURCE EXTRACTIONS
CREATE TABLE IF NOT EXISTS public.source_extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.source_documents(id) ON DELETE CASCADE,
  extracted_content TEXT NOT NULL,
  extraction_method TEXT NOT NULL,
  extraction_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  extraction_status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_source_extractions_source ON public.source_extractions(source_id);
ALTER TABLE public.source_extractions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "source_extractions_owner_all" ON public.source_extractions;
CREATE POLICY "source_extractions_owner_all"
  ON public.source_extractions FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = source_extractions.project_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = source_extractions.project_id AND p.owner_id = auth.uid()));

-- 6. EVIDENCE ITEMS
CREATE TABLE IF NOT EXISTS public.evidence_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.source_documents(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  exact_quote TEXT NOT NULL,
  normalized_text TEXT NOT NULL,
  page_number INTEGER NULL,
  paragraph_number INTEGER NULL,
  location_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  extraction_confidence DOUBLE PRECISION NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_items_project ON public.evidence_items(project_id, source_id);
ALTER TABLE public.evidence_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "evidence_items_owner_all" ON public.evidence_items;
CREATE POLICY "evidence_items_owner_all"
  ON public.evidence_items FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = evidence_items.project_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = evidence_items.project_id AND p.owner_id = auth.uid()));

-- 7. ANALYSES
CREATE TABLE IF NOT EXISTS public.analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model_identifier TEXT NOT NULL,
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('online', 'offline')),
  analysis_version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  summary TEXT NOT NULL,
  raw_response_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_results JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_analyses_project ON public.analyses(project_id, analysis_version DESC);
ALTER TABLE public.analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "analyses_owner_all" ON public.analyses;
CREATE POLICY "analyses_owner_all"
  ON public.analyses FOR ALL
  TO authenticated
  USING (
    owner_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = analyses.project_id AND p.owner_id = auth.uid())
  )
  WITH CHECK (
    owner_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = analyses.project_id AND p.owner_id = auth.uid())
  );

-- 8. REQUIREMENTS
CREATE TABLE IF NOT EXISTS public.requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_id UUID NOT NULL REFERENCES public.analyses(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  req_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'unclear', 'missing', 'conflicting')),
  priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  classification_rationale TEXT NULL,
  manually_edited BOOLEAN NOT NULL DEFAULT FALSE,
  review_status TEXT NOT NULL DEFAULT 'pending',
  freelancer_note TEXT NULL,
  original_llm_json JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_requirements_analysis ON public.requirements(analysis_id);
ALTER TABLE public.requirements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "requirements_owner_all" ON public.requirements;
CREATE POLICY "requirements_owner_all"
  ON public.requirements FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = requirements.project_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = requirements.project_id AND p.owner_id = auth.uid()));

-- 9. REQUIREMENT <-> EVIDENCE JUNCTION
CREATE TABLE IF NOT EXISTS public.requirement_evidence (
  requirement_id UUID NOT NULL REFERENCES public.requirements(id) ON DELETE CASCADE,
  evidence_id UUID NOT NULL REFERENCES public.evidence_items(id) ON DELETE CASCADE,
  PRIMARY KEY (requirement_id, evidence_id)
);

ALTER TABLE public.requirement_evidence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "requirement_evidence_owner_all" ON public.requirement_evidence;
CREATE POLICY "requirement_evidence_owner_all"
  ON public.requirement_evidence FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.requirements r
      JOIN public.projects p ON p.id = r.project_id
      WHERE r.id = requirement_evidence.requirement_id AND p.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.requirements r
      JOIN public.projects p ON p.id = r.project_id
      WHERE r.id = requirement_evidence.requirement_id AND p.owner_id = auth.uid()
    )
  );

-- 10. CLARIFICATIONS
CREATE TABLE IF NOT EXISTS public.clarifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  analysis_id UUID NOT NULL REFERENCES public.analyses(id) ON DELETE CASCADE,
  requirement_id UUID NULL REFERENCES public.requirements(id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  reason TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'addressed', 'resolved')),
  client_reply TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clarifications_project ON public.clarifications(project_id, analysis_id);
ALTER TABLE public.clarifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clarifications_owner_all" ON public.clarifications;
CREATE POLICY "clarifications_owner_all"
  ON public.clarifications FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = clarifications.project_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = clarifications.project_id AND p.owner_id = auth.uid()));

-- 11. ANALYSIS JOBS
CREATE TABLE IF NOT EXISTS public.analysis_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  analysis_id UUID NULL REFERENCES public.analyses(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  progress_stage TEXT NULL,
  error_message TEXT NULL,
  started_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_project ON public.analysis_jobs(project_id, created_at DESC);
ALTER TABLE public.analysis_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "analysis_jobs_owner_all" ON public.analysis_jobs;
CREATE POLICY "analysis_jobs_owner_all"
  ON public.analysis_jobs FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = analysis_jobs.project_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = analysis_jobs.project_id AND p.owner_id = auth.uid()));

-- 12. BRIEFS & BRIEF VERSIONS & GENERATED DOCUMENTS
CREATE TABLE IF NOT EXISTS public.briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  analysis_id UUID NOT NULL REFERENCES public.analyses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  document_status TEXT NOT NULL DEFAULT 'draft',
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.briefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "briefs_owner_all" ON public.briefs;
CREATE POLICY "briefs_owner_all"
  ON public.briefs FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = briefs.project_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = briefs.project_id AND p.owner_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.brief_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID NOT NULL REFERENCES public.briefs(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  content_snapshot JSONB NOT NULL,
  change_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.brief_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "brief_versions_owner_all" ON public.brief_versions;
CREATE POLICY "brief_versions_owner_all"
  ON public.brief_versions FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.briefs b
      JOIN public.projects p ON p.id = b.project_id
      WHERE b.id = brief_versions.brief_id AND p.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.briefs b
      JOIN public.projects p ON p.id = b.project_id
      WHERE b.id = brief_versions.brief_id AND p.owner_id = auth.uid()
    )
  );

CREATE TABLE IF NOT EXISTS public.generated_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  brief_id UUID NOT NULL REFERENCES public.briefs(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('pdf', 'docx', 'md', 'txt')),
  storage_bucket TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.generated_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "generated_documents_owner_all" ON public.generated_documents;
CREATE POLICY "generated_documents_owner_all"
  ON public.generated_documents FOR ALL
  TO authenticated
  USING (
    owner_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = generated_documents.project_id AND p.owner_id = auth.uid())
  )
  WITH CHECK (
    owner_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = generated_documents.project_id AND p.owner_id = auth.uid())
  );

-- 13. STORAGE POLICIES (Private Buckets: briefready-originals & briefready-generated)
DROP POLICY IF EXISTS "storage_originals_owner_select" ON storage.objects;
CREATE POLICY "storage_originals_owner_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "storage_originals_owner_insert" ON storage.objects;
CREATE POLICY "storage_originals_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "storage_originals_owner_update" ON storage.objects;
CREATE POLICY "storage_originals_owner_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "storage_originals_owner_delete" ON storage.objects;
CREATE POLICY "storage_originals_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
