-- ============================================================================
-- MIGRATION: WHATSAPP BROADCAST & LOGS (NON-DESTRUCTIVE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wa_broadcasts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    target_filter TEXT NOT NULL DEFAULT 'ALL',
    total_targets INTEGER NOT NULL DEFAULT 0,
    sent_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PROCESSING' CHECK (status IN ('PROCESSING', 'COMPLETED', 'FAILED')),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.wa_broadcast_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    broadcast_id UUID REFERENCES public.wa_broadcasts(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    recipient_name TEXT,
    whatsapp_number TEXT NOT NULL,
    rendered_message TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('SENT', 'FAILED')),
    error_message TEXT,
    provider_response JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wa_broadcasts_created_at
    ON public.wa_broadcasts(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wa_broadcast_logs_broadcast_id
    ON public.wa_broadcast_logs(broadcast_id);

ALTER TABLE public.wa_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_broadcast_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage wa_broadcasts" ON public.wa_broadcasts;
CREATE POLICY "Admins can manage wa_broadcasts" ON public.wa_broadcasts
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

DROP POLICY IF EXISTS "Admins can manage wa_broadcast_logs" ON public.wa_broadcast_logs;
CREATE POLICY "Admins can manage wa_broadcast_logs" ON public.wa_broadcast_logs
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );
