-- Single Active Session: prevent concurrent multi-device account sharing
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_session_token TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_active_session_token
  ON public.profiles (id, active_session_token);
