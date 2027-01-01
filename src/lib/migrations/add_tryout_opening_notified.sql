-- Track whether automatic WhatsApp opening notification has been sent
-- Prevents duplicate broadcasts when cron runs repeatedly

ALTER TABLE public.packages
  ADD COLUMN IF NOT EXISTS opening_notified_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.package_sessions
  ADD COLUMN IF NOT EXISTS opening_notified_at TIMESTAMPTZ DEFAULT NULL;
