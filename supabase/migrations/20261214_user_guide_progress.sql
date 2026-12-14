-- Additive role-isolated onboarding guide progress persistence.
-- Preserves separate per-user, per-role guide state and never mixes Freelancer and Client progress.

CREATE TABLE IF NOT EXISTS public.user_guide_progress (
  user_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('freelancer', 'client')),
  current_step_index integer NOT NULL DEFAULT 0,
  completed_step_ids text NOT NULL DEFAULT '[]',
  is_completed integer NOT NULL DEFAULT 0,
  updated_at text NOT NULL,
  PRIMARY KEY (user_id, role)
);

ALTER TABLE public.user_guide_progress ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_guide_progress'
      AND policyname = 'user_guide_progress_own_records'
  ) THEN
    CREATE POLICY user_guide_progress_own_records
      ON public.user_guide_progress
      FOR ALL
      TO authenticated
      USING (auth.uid()::text = user_id)
      WITH CHECK (auth.uid()::text = user_id);
  END IF;
END $$;
