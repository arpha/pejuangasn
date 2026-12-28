-- Add optional registration quota (max_participants) for KELOMPOK tryout packages
ALTER TABLE public.packages
  ADD COLUMN IF NOT EXISTS max_participants INTEGER DEFAULT NULL;
