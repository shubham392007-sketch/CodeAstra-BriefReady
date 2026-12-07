-- BriefReady Team Members, Email Invitations & Project-Level Access Control
-- Forward-only, idempotent migration for Supabase PostgreSQL (202612070007).
-- Preserves all existing Freelancer, Client, and Marketplace rows and strengthens collaboration RLS.

-- 1. Core Workspace Collaboration Tables
CREATE TABLE IF NOT EXISTS public.workspaces (
  id TEXT PRIMARY KEY,
  owner_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  max_members INTEGER NOT NULL DEFAULT 25 CHECK (max_members >= 1 AND max_members <= 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_workspaces_owner ON public.workspaces(owner_id);

CREATE TABLE IF NOT EXISTS public.workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'removed')),
  project_scope TEXT NOT NULL DEFAULT 'selected' CHECK (project_scope IN ('all', 'selected', 'none')),
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_pg_ws_members_ws_status ON public.workspace_members(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_ws_members_user_status ON public.workspace_members(user_id, status);

CREATE TABLE IF NOT EXISTS public.workspace_invitations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  inviter_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  project_scope TEXT NOT NULL DEFAULT 'selected' CHECK (project_scope IN ('all', 'selected', 'none')),
  project_assignments_json TEXT NOT NULL DEFAULT '[]',
  message TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  delivery_error TEXT,
  email_message_id TEXT,
  expires_at TEXT NOT NULL,
  sent_at TEXT,
  accepted_at TEXT,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at TEXT,
  revoked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_ws_invitations_ws ON public.workspace_invitations(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_ws_invitations_token ON public.workspace_invitations(token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_ws_invitations_pending_email
  ON public.workspace_invitations(workspace_id, LOWER(email))
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.workspace_project_access (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES public.workspace_members(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('viewer', 'editor')),
  granted_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, user_id),
  UNIQUE (workspace_id, project_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_pg_wpa_workspace ON public.workspace_project_access(workspace_id);
CREATE INDEX IF NOT EXISTS idx_pg_wpa_user ON public.workspace_project_access(user_id);
CREATE INDEX IF NOT EXISTS idx_pg_wpa_project ON public.workspace_project_access(project_id);

CREATE TABLE IF NOT EXISTS public.workspace_activity (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  target_email TEXT,
  project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_ws_activity_ws ON public.workspace_activity(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_ws_activity_project ON public.workspace_activity(project_id, created_at DESC);

-- 2. Link projects to workspaces additively
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS workspace_id TEXT REFERENCES public.workspaces(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pg_projects_workspace ON public.projects(workspace_id);

-- 3. Backfill workspaces and owner memberships for existing freelancer profiles and project owners
INSERT INTO public.workspaces (id, owner_id, name, max_members, created_at, updated_at)
SELECT
  'ws_' || SUBSTRING(REPLACE(gen_random_uuid()::text, '-', '') FROM 1 FOR 12),
  p.id,
  CASE
    WHEN NULLIF(TRIM(p.full_name), '') IS NOT NULL THEN TRIM(p.full_name) || '''s Workspace'
    ELSE 'BriefReady Studio'
  END,
  25,
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM public.profiles p
WHERE p.role = 'freelancer'
ON CONFLICT (owner_id) DO NOTHING;

UPDATE public.projects pr
SET workspace_id = w.id
FROM public.workspaces w
WHERE pr.workspace_id IS NULL
  AND pr.owner_id = w.owner_id;

INSERT INTO public.workspace_members (
  id, workspace_id, user_id, email, display_name, avatar_url,
  role, status, project_scope, invited_by, joined_at, created_at, updated_at
)
SELECT
  'mem_' || SUBSTRING(REPLACE(gen_random_uuid()::text, '-', '') FROM 1 FOR 12),
  w.id,
  w.owner_id,
  COALESCE(p.email, ''),
  COALESCE(NULLIF(TRIM(p.full_name), ''), 'Workspace Owner'),
  p.avatar_url,
  'owner',
  'active',
  'all',
  w.owner_id,
  w.created_at,
  w.created_at,
  w.updated_at
FROM public.workspaces w
LEFT JOIN public.profiles p ON p.id = w.owner_id
ON CONFLICT (workspace_id, user_id) DO NOTHING;

-- 4. Revoke PUBLIC/anon & enable RLS on all 5 collaboration tables
DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'workspaces',
    'workspace_members',
    'workspace_invitations',
    'workspace_project_access',
    'workspace_activity'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon;', v_tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
  END LOOP;
END $$;

-- 5. Recursion-free SECURITY DEFINER RLS helper functions
CREATE OR REPLACE FUNCTION public.is_workspace_owner(p_workspace_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspaces w
    WHERE w.id = p_workspace_id AND w.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_workspace_member(p_workspace_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspaces w
    WHERE w.id = p_workspace_id AND w.owner_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin_or_owner(p_workspace_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspaces w
    WHERE w.id = p_workspace_id AND w.owner_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.status = 'active'
      AND wm.role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_project_owner(p_project_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND p.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_project(p_project_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    LEFT JOIN public.workspaces w ON (w.id = p.workspace_id OR (p.workspace_id IS NULL AND w.owner_id = p.owner_id))
    LEFT JOIN public.workspace_members wm ON (wm.workspace_id = w.id AND wm.user_id = auth.uid() AND wm.status = 'active')
    WHERE p.id = p_project_id
      AND (
        p.owner_id = auth.uid()
        OR (
          wm.id IS NOT NULL
          AND (
            wm.role = 'owner'
            OR wm.project_scope = 'all'
            OR (
              wm.project_scope = 'selected'
              AND EXISTS (
                SELECT 1 FROM public.workspace_project_access wpa
                WHERE wpa.project_id = p.id
                  AND wpa.user_id = auth.uid()
              )
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_edit_project(p_project_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    LEFT JOIN public.workspaces w ON (w.id = p.workspace_id OR (p.workspace_id IS NULL AND w.owner_id = p.owner_id))
    LEFT JOIN public.workspace_members wm ON (wm.workspace_id = w.id AND wm.user_id = auth.uid() AND wm.status = 'active')
    WHERE p.id = p_project_id
      AND (
        p.owner_id = auth.uid()
        OR (
          wm.id IS NOT NULL
          AND wm.role IN ('owner', 'admin', 'editor')
          AND (
            wm.role = 'owner'
            OR wm.project_scope = 'all'
            OR (
              wm.project_scope = 'selected'
              AND EXISTS (
                SELECT 1 FROM public.workspace_project_access wpa
                WHERE wpa.project_id = p.id
                  AND wpa.user_id = auth.uid()
                  AND wpa.permission = 'editor'
              )
            )
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_workspace_owner(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_workspace_member(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_workspace_admin_or_owner(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_project_owner(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_read_project(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_edit_project(TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_workspace_owner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_workspace_member(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin_or_owner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_project_owner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_project(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_edit_project(TEXT) TO authenticated;

-- 6. RLS Policies for Workspace Collaboration Tables

-- 6.1 workspaces
DROP POLICY IF EXISTS "workspaces_select" ON public.workspaces;
CREATE POLICY "workspaces_select"
  ON public.workspaces FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR public.is_active_workspace_member(id));

DROP POLICY IF EXISTS "workspaces_insert" ON public.workspaces;
CREATE POLICY "workspaces_insert"
  ON public.workspaces FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "workspaces_update" ON public.workspaces;
CREATE POLICY "workspaces_update"
  ON public.workspaces FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "workspaces_delete" ON public.workspaces;
CREATE POLICY "workspaces_delete"
  ON public.workspaces FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- 6.2 workspace_members (strictly prevents self-role escalation or unauthorized joins)
DROP POLICY IF EXISTS "workspace_members_select" ON public.workspace_members;
CREATE POLICY "workspace_members_select"
  ON public.workspace_members FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_active_workspace_member(workspace_id));

DROP POLICY IF EXISTS "workspace_members_insert" ON public.workspace_members;
CREATE POLICY "workspace_members_insert"
  ON public.workspace_members FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_workspace_owner(workspace_id)
    AND (role <> 'owner' OR user_id = auth.uid())
  );

DROP POLICY IF EXISTS "workspace_members_update" ON public.workspace_members;
CREATE POLICY "workspace_members_update"
  ON public.workspace_members FOR UPDATE
  TO authenticated
  USING (
    public.is_workspace_owner(workspace_id)
    AND user_id <> auth.uid()
  )
  WITH CHECK (
    public.is_workspace_owner(workspace_id)
    AND user_id <> auth.uid()
    AND role <> 'owner'
  );

DROP POLICY IF EXISTS "workspace_members_delete" ON public.workspace_members;
CREATE POLICY "workspace_members_delete"
  ON public.workspace_members FOR DELETE
  TO authenticated
  USING (
    public.is_workspace_owner(workspace_id)
    AND user_id <> auth.uid()
    AND role <> 'owner'
  );

-- 6.3 workspace_invitations (never readable by non-admin members or outsiders)
DROP POLICY IF EXISTS "workspace_invitations_select" ON public.workspace_invitations;
CREATE POLICY "workspace_invitations_select"
  ON public.workspace_invitations FOR SELECT
  TO authenticated
  USING (public.is_workspace_admin_or_owner(workspace_id));

DROP POLICY IF EXISTS "workspace_invitations_insert" ON public.workspace_invitations;
CREATE POLICY "workspace_invitations_insert"
  ON public.workspace_invitations FOR INSERT
  TO authenticated
  WITH CHECK (
    invited_by = auth.uid()
    AND (
      public.is_workspace_owner(workspace_id)
      OR (public.is_workspace_admin_or_owner(workspace_id) AND role IN ('editor', 'viewer'))
    )
  );

DROP POLICY IF EXISTS "workspace_invitations_update" ON public.workspace_invitations;
CREATE POLICY "workspace_invitations_update"
  ON public.workspace_invitations FOR UPDATE
  TO authenticated
  USING (
    public.is_workspace_owner(workspace_id)
    OR (public.is_workspace_admin_or_owner(workspace_id) AND role IN ('editor', 'viewer'))
  )
  WITH CHECK (
    public.is_workspace_owner(workspace_id)
    OR (public.is_workspace_admin_or_owner(workspace_id) AND role IN ('editor', 'viewer'))
  );

DROP POLICY IF EXISTS "workspace_invitations_delete" ON public.workspace_invitations;
CREATE POLICY "workspace_invitations_delete"
  ON public.workspace_invitations FOR DELETE
  TO authenticated
  USING (public.is_workspace_owner(workspace_id));

-- 6.4 workspace_project_access
DROP POLICY IF EXISTS "workspace_project_access_select" ON public.workspace_project_access;
CREATE POLICY "workspace_project_access_select"
  ON public.workspace_project_access FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_workspace_admin_or_owner(workspace_id));

DROP POLICY IF EXISTS "workspace_project_access_insert" ON public.workspace_project_access;
CREATE POLICY "workspace_project_access_insert"
  ON public.workspace_project_access FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_workspace_admin_or_owner(workspace_id)
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = workspace_project_access.project_id
        AND (p.workspace_id = workspace_project_access.workspace_id
             OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_project_access.workspace_id AND w.owner_id = p.owner_id))
    )
  );

DROP POLICY IF EXISTS "workspace_project_access_update" ON public.workspace_project_access;
CREATE POLICY "workspace_project_access_update"
  ON public.workspace_project_access FOR UPDATE
  TO authenticated
  USING (public.is_workspace_admin_or_owner(workspace_id))
  WITH CHECK (public.is_workspace_admin_or_owner(workspace_id));

DROP POLICY IF EXISTS "workspace_project_access_delete" ON public.workspace_project_access;
CREATE POLICY "workspace_project_access_delete"
  ON public.workspace_project_access FOR DELETE
  TO authenticated
  USING (public.is_workspace_admin_or_owner(workspace_id));

-- 6.5 workspace_activity
DROP POLICY IF EXISTS "workspace_activity_select" ON public.workspace_activity;
CREATE POLICY "workspace_activity_select"
  ON public.workspace_activity FOR SELECT
  TO authenticated
  USING (
    public.is_active_workspace_member(workspace_id)
    AND (
      project_id IS NULL
      OR public.is_workspace_admin_or_owner(workspace_id)
      OR public.can_read_project(project_id)
    )
  );

DROP POLICY IF EXISTS "workspace_activity_insert" ON public.workspace_activity;
CREATE POLICY "workspace_activity_insert"
  ON public.workspace_activity FOR INSERT
  TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND public.is_active_workspace_member(workspace_id)
  );

DROP POLICY IF EXISTS "workspace_activity_delete" ON public.workspace_activity;
CREATE POLICY "workspace_activity_delete"
  ON public.workspace_activity FOR DELETE
  TO authenticated
  USING (public.is_workspace_owner(workspace_id));

-- 7. Upgrade Project & Domain Child Table RLS Policies to Support Authorized Collaborators

-- 7.1 projects
DROP POLICY IF EXISTS "projects_owner_all" ON public.projects;
DROP POLICY IF EXISTS "projects_collab_select" ON public.projects;
DROP POLICY IF EXISTS "projects_collab_insert" ON public.projects;
DROP POLICY IF EXISTS "projects_collab_update" ON public.projects;
DROP POLICY IF EXISTS "projects_collab_delete" ON public.projects;

CREATE POLICY "projects_collab_select"
  ON public.projects FOR SELECT
  TO authenticated
  USING (public.can_read_project(id));

CREATE POLICY "projects_collab_insert"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "projects_collab_update"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (public.can_edit_project(id))
  WITH CHECK (public.can_edit_project(id));

CREATE POLICY "projects_collab_delete"
  ON public.projects FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- 7.2 project_processing_config (owner/admin read+manage, read-only for editors/viewers)
DROP POLICY IF EXISTS "project_processing_config_owner_all" ON public.project_processing_config;
CREATE POLICY "project_processing_config_collab_select"
  ON public.project_processing_config FOR SELECT
  TO authenticated
  USING (public.can_read_project(project_id));

CREATE POLICY "project_processing_config_collab_write"
  ON public.project_processing_config FOR ALL
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

-- 7.3 source_documents
DROP POLICY IF EXISTS "source_documents_owner_all" ON public.source_documents;
CREATE POLICY "source_documents_collab_select"
  ON public.source_documents FOR SELECT
  TO authenticated
  USING (public.can_read_project(project_id));

CREATE POLICY "source_documents_collab_insert"
  ON public.source_documents FOR INSERT
  TO authenticated
  WITH CHECK (public.can_edit_project(project_id));

CREATE POLICY "source_documents_collab_update"
  ON public.source_documents FOR UPDATE
  TO authenticated
  USING (public.can_edit_project(project_id))
  WITH CHECK (public.can_edit_project(project_id));

CREATE POLICY "source_documents_collab_delete"
  ON public.source_documents FOR DELETE
  TO authenticated
  USING (public.can_edit_project(project_id));

-- 7.4 Remaining 13 project-scoped child tables
DO $$
DECLARE
  v_tbl TEXT;
  v_child_tables TEXT[] := ARRAY[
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
    EXECUTE format('DROP POLICY IF EXISTS "%I_collab_select" ON public.%I;', v_tbl, v_tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%I_collab_insert" ON public.%I;', v_tbl, v_tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%I_collab_update" ON public.%I;', v_tbl, v_tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%I_collab_delete" ON public.%I;', v_tbl, v_tbl);

    EXECUTE format(
      'CREATE POLICY "%I_collab_select" ON public.%I FOR SELECT TO authenticated ' ||
      'USING (public.can_read_project(project_id));',
      v_tbl, v_tbl
    );
    EXECUTE format(
      'CREATE POLICY "%I_collab_insert" ON public.%I FOR INSERT TO authenticated ' ||
      'WITH CHECK (public.can_edit_project(project_id));',
      v_tbl, v_tbl
    );
    EXECUTE format(
      'CREATE POLICY "%I_collab_update" ON public.%I FOR UPDATE TO authenticated ' ||
      'USING (public.can_edit_project(project_id)) WITH CHECK (public.can_edit_project(project_id));',
      v_tbl, v_tbl
    );
    EXECUTE format(
      'CREATE POLICY "%I_collab_delete" ON public.%I FOR DELETE TO authenticated ' ||
      'USING (public.can_edit_project(project_id));',
      v_tbl, v_tbl
    );
  END LOOP;
END $$;

-- 8. Upgrade Private Storage RLS Policies for Project-Level Collaboration
-- Path convention: {owner_or_uploader_id}/{project_id}/{item_id}/.../{filename}
-- foldername[1] = user_id, foldername[2] = project_id
DROP POLICY IF EXISTS "briefready_private_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "briefready_private_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "briefready_private_storage_update" ON storage.objects;
DROP POLICY IF EXISTS "briefready_private_storage_delete" ON storage.objects;

CREATE POLICY "briefready_private_storage_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_read_project((storage.foldername(name))[2])
    )
  );

CREATE POLICY "briefready_private_storage_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_edit_project((storage.foldername(name))[2])
    )
  );

CREATE POLICY "briefready_private_storage_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_edit_project((storage.foldername(name))[2])
    )
  )
  WITH CHECK (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_edit_project((storage.foldername(name))[2])
    )
  );

CREATE POLICY "briefready_private_storage_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('briefready-originals', 'briefready-generated')
    AND array_length(storage.foldername(name), 1) >= 3
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '/%'
    AND name NOT LIKE '%//%'
    AND name NOT LIKE '%\\%'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_edit_project((storage.foldername(name))[2])
    )
  );
