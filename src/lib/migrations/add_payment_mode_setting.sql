-- Admin-configurable Payment Mode ('manual' | 'duitku') stored in site_settings
CREATE TABLE IF NOT EXISTS public.site_settings (
  id TEXT PRIMARY KEY DEFAULT 'global',
  maintenance_enabled BOOLEAN NOT NULL DEFAULT false,
  maintenance_title TEXT NOT NULL DEFAULT 'Sedang Dalam Pemeliharaan',
  maintenance_message TEXT NOT NULL DEFAULT 'Kami sedang melakukan pembaruan sistem untuk meningkatkan kualitas layanan. Silakan kembali beberapa saat lagi.',
  estimated_end_at TIMESTAMPTZ,
  payment_mode TEXT NOT NULL DEFAULT 'manual',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'manual';

INSERT INTO public.site_settings (id, payment_mode)
VALUES ('global', 'manual')
ON CONFLICT (id) DO NOTHING;
