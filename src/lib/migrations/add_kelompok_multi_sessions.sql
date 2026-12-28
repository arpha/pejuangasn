-- Multi-Session support for Tryout Kelompok (1 package -> many scheduled sessions with per-session quota)
CREATE TABLE IF NOT EXISTS public.package_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES public.packages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  max_participants INTEGER DEFAULT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_package_sessions_package_id
  ON public.package_sessions(package_id, sort_order, start_time);

ALTER TABLE public.package_enrollments
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.package_sessions(id) ON DELETE SET NULL;

ALTER TABLE public.exam_attempts
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.package_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_package_enrollments_session_id
  ON public.package_enrollments(session_id);

ALTER TABLE public.package_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read package_sessions" ON public.package_sessions;
CREATE POLICY "Anyone can read package_sessions"
  ON public.package_sessions
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins can manage package_sessions" ON public.package_sessions;
CREATE POLICY "Admins can manage package_sessions"
  ON public.package_sessions
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
    )
  );
