-- BriefReady Complete Document Ecosystem & Shared Catalogs (Supabase Postgres)
-- Preserves all existing tables, projects, and user data; idempotent forward migration.

-- 1. Shared Catalog Assets (content-addressed SHA-256 deduplication in briefready-catalog bucket)
CREATE TABLE IF NOT EXISTS public.catalog_assets (
  sha256 TEXT PRIMARY KEY,
  storage_bucket TEXT NOT NULL DEFAULT 'briefready-catalog',
  storage_path TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  license_info TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Visual Designs Registry (38 templates)
CREATE TABLE IF NOT EXISTS public.visual_designs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  source_type TEXT NOT NULL,
  creation_supported BOOLEAN NOT NULL DEFAULT FALSE,
  manifest_json JSONB NOT NULL,
  composition_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  provenance_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  license_info TEXT NOT NULL DEFAULT '',
  preview_asset_sha256 TEXT REFERENCES public.catalog_assets(sha256) ON DELETE SET NULL,
  layout_asset_sha256 TEXT REFERENCES public.catalog_assets(sha256) ON DELETE SET NULL,
  theme_css TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '1.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_visual_designs_category ON public.visual_designs(category, creation_supported);

-- 3. Design Graphics (40,306 icons stored in compressed collection shards)
CREATE TABLE IF NOT EXISTS public.design_graphics (
  id TEXT PRIMARY KEY,
  collection TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  license_info TEXT NOT NULL DEFAULT '',
  shard_key TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_design_graphics_collection ON public.design_graphics(collection, category);
CREATE INDEX IF NOT EXISTS idx_design_graphics_name ON public.design_graphics(name);

-- 4. Native Design Elements (415 element presets)
CREATE TABLE IF NOT EXISTS public.design_elements (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  keywords_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  definition_json JSONB NOT NULL,
  preview_svg TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_design_elements_category ON public.design_elements(category);

-- 5. Google Fonts Catalog (2,031 families, 3,743 faces; binaries cached on demand)
CREATE TABLE IF NOT EXISTS public.google_fonts_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  designer TEXT NOT NULL DEFAULT '',
  categories_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  scripts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  axes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  faces_count INTEGER NOT NULL DEFAULT 0,
  faces_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  notices_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  license TEXT NOT NULL DEFAULT 'OFL',
  revision TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_google_fonts_name ON public.google_fonts_catalog(name);

CREATE TABLE IF NOT EXISTS public.google_font_faces (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES public.google_fonts_catalog(id) ON DELETE CASCADE,
  style TEXT NOT NULL,
  weight INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_path TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_google_font_faces_family ON public.google_font_faces(family_id, style, weight);
CREATE INDEX IF NOT EXISTS idx_google_font_faces_sha ON public.google_font_faces(sha256);

-- 6. User Document Ecosystem Tables (authoritative persistent storage)
CREATE TABLE IF NOT EXISTS public.file_assets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  project_id TEXT REFERENCES public.projects(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'briefready-generated',
  storage_path TEXT,
  content_type TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_file_assets_owner_project ON public.file_assets(owner_id, project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_file_assets_sha256 ON public.file_assets(sha256);

CREATE TABLE IF NOT EXISTS public.templates (
  id TEXT PRIMARY KEY,
  owner_id TEXT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  kind TEXT NOT NULL,
  representation TEXT NOT NULL,
  current_version_id TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  import_warnings_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_templates_kind_category ON public.templates(kind, category, archived);

CREATE TABLE IF NOT EXISTS public.template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES public.templates(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  semantic_sections_json TEXT NOT NULL,
  native_template_json TEXT,
  field_definitions_json TEXT NOT NULL,
  theme_configuration_json TEXT NOT NULL,
  page_configuration_json TEXT NOT NULL,
  original_file_asset_id TEXT REFERENCES public.file_assets(id) ON DELETE SET NULL,
  fixed_pdf_field_mappings_json TEXT NOT NULL DEFAULT '[]',
  schema_version TEXT NOT NULL DEFAULT '1.0',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(template_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_template_versions_tpl ON public.template_versions(template_id, version_number DESC);

CREATE TABLE IF NOT EXISTS public.documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  document_type TEXT NOT NULL,
  editor_type TEXT NOT NULL,
  template_version_id TEXT REFERENCES public.template_versions(id) ON DELETE SET NULL,
  origin_document_id TEXT,
  origin_version_id TEXT,
  original_file_asset_id TEXT REFERENCES public.file_assets(id) ON DELETE SET NULL,
  current_version_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_documents_project ON public.documents(project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_owner ON public.documents(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.document_drafts (
  document_id TEXT PRIMARY KEY REFERENCES public.documents(id) ON DELETE CASCADE,
  base_version_id TEXT,
  revision_counter INTEGER NOT NULL DEFAULT 1,
  native_json TEXT,
  draft_pdf_asset_id TEXT REFERENCES public.file_assets(id) ON DELETE SET NULL,
  theme_configuration_json TEXT NOT NULL,
  page_configuration_json TEXT NOT NULL,
  evidence_mappings_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.document_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  parent_version_id TEXT,
  restored_from_version_id TEXT,
  change_type TEXT NOT NULL,
  change_summary TEXT NOT NULL,
  revision_instruction TEXT,
  native_json TEXT,
  pdf_asset_id TEXT REFERENCES public.file_assets(id) ON DELETE SET NULL,
  template_version_id TEXT,
  theme_snapshot_json TEXT NOT NULL,
  page_configuration_snapshot_json TEXT NOT NULL,
  evidence_snapshot_json TEXT NOT NULL DEFAULT '[]',
  referenced_asset_ids_json TEXT NOT NULL DEFAULT '[]',
  schema_version TEXT NOT NULL DEFAULT '1.0',
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  version_name TEXT,
  version_description TEXT,
  source_draft_revision INTEGER,
  document_title_snapshot TEXT,
  page_count_snapshot INTEGER,
  UNIQUE(document_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON public.document_versions(document_id, version_number DESC);

CREATE TABLE IF NOT EXISTS public.document_generation_jobs (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  document_id TEXT REFERENCES public.documents(id) ON DELETE CASCADE,
  operation TEXT NOT NULL,
  selected_template_version_id TEXT,
  base_version_id TEXT,
  base_draft_revision INTEGER,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  current_stage TEXT NOT NULL,
  candidate_result_json TEXT,
  diff_summary_json TEXT,
  sanitized_error TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_doc_gen_jobs_project ON public.document_generation_jobs(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.document_exports (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  document_version_id TEXT NOT NULL REFERENCES public.document_versions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  format TEXT NOT NULL,
  export_settings_json TEXT NOT NULL,
  settings_hash TEXT NOT NULL,
  file_asset_id TEXT NOT NULL REFERENCES public.file_assets(id) ON DELETE CASCADE,
  renderer_version TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_document_exports_doc ON public.document_exports(document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.visual_design_presets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  design_id TEXT NOT NULL,
  name TEXT NOT NULL,
  customization_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visual_design_presets_owner ON public.visual_design_presets(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.custom_visual_templates (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  schema_version TEXT NOT NULL,
  base_design_id TEXT NOT NULL,
  base_design_version TEXT NOT NULL,
  template_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_custom_visual_templates_owner ON public.custom_visual_templates(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.user_editor_preferences (
  user_id TEXT PRIMARY KEY,
  favourites_json TEXT NOT NULL DEFAULT '[]',
  recent_assets_json TEXT NOT NULL DEFAULT '[]',
  font_preferences_json TEXT NOT NULL DEFAULT '{}',
  editor_preferences_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

-- 7. Row Level Security (Shared Catalogs = Public/Auth Read; User Documents = Owner-Isolated)
ALTER TABLE public.catalog_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visual_designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.design_graphics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.design_elements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_fonts_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_font_faces ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.file_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visual_design_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_visual_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_editor_preferences ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'catalog_assets','visual_designs','design_graphics','design_elements','google_fonts_catalog','google_font_faces'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "catalog_read_%s" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "catalog_read_%s" ON public.%I FOR SELECT TO authenticated, anon USING (true)', tbl, tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "file_assets_owner_all" ON public.file_assets;
CREATE POLICY "file_assets_owner_all" ON public.file_assets FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "templates_read_all_write_owner" ON public.templates;
CREATE POLICY "templates_read_all_write_owner" ON public.templates FOR SELECT TO authenticated
  USING (owner_id IS NULL OR owner_id = auth.uid()::text);
DROP POLICY IF EXISTS "templates_owner_modify" ON public.templates;
CREATE POLICY "templates_owner_modify" ON public.templates FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "template_versions_select" ON public.template_versions;
CREATE POLICY "template_versions_select" ON public.template_versions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.templates t WHERE t.id = template_id AND (t.owner_id IS NULL OR t.owner_id = auth.uid()::text)));

DROP POLICY IF EXISTS "documents_owner_all" ON public.documents;
CREATE POLICY "documents_owner_all" ON public.documents FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "document_drafts_owner_all" ON public.document_drafts;
CREATE POLICY "document_drafts_owner_all" ON public.document_drafts FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.owner_id = auth.uid()::text))
  WITH CHECK (EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.owner_id = auth.uid()::text));

DROP POLICY IF EXISTS "document_versions_owner_all" ON public.document_versions;
CREATE POLICY "document_versions_owner_all" ON public.document_versions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.owner_id = auth.uid()::text))
  WITH CHECK (EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.owner_id = auth.uid()::text));

DROP POLICY IF EXISTS "document_jobs_owner_all" ON public.document_generation_jobs;
CREATE POLICY "document_jobs_owner_all" ON public.document_generation_jobs FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "document_exports_owner_all" ON public.document_exports;
CREATE POLICY "document_exports_owner_all" ON public.document_exports FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "visual_design_presets_owner_all" ON public.visual_design_presets;
CREATE POLICY "visual_design_presets_owner_all" ON public.visual_design_presets FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "custom_visual_templates_owner_all" ON public.custom_visual_templates;
CREATE POLICY "custom_visual_templates_owner_all" ON public.custom_visual_templates FOR ALL TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "user_editor_preferences_owner_all" ON public.user_editor_preferences;
CREATE POLICY "user_editor_preferences_owner_all" ON public.user_editor_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
