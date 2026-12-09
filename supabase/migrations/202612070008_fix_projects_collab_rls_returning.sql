-- BriefReady Forward Fix (202612070008):
-- Evaluate direct owner_id = auth.uid() in projects SELECT/UPDATE RLS policies
-- so INSERT ... RETURNING * (which runs before statement-level snapshot visibility)
-- passes cleanly for project owners alongside collaborator access.

DROP POLICY IF EXISTS "projects_collab_select" ON public.projects;
CREATE POLICY "projects_collab_select"
  ON public.projects FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR public.can_read_project(id));

DROP POLICY IF EXISTS "projects_collab_update" ON public.projects;
CREATE POLICY "projects_collab_update"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid() OR public.can_edit_project(id))
  WITH CHECK (owner_id = auth.uid() OR public.can_edit_project(id));

DROP POLICY IF EXISTS "source_documents_collab_select" ON public.source_documents;
CREATE POLICY "source_documents_collab_select"
  ON public.source_documents FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR public.can_read_project(project_id));
