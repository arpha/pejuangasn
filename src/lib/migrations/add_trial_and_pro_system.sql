-- ============================================================================
-- MIGRATION: Trial (3 Hari All Access) & Pro (Per Paket) System + Auto-Expire
-- Non-destructive & Idempotent: aman dijalankan pada database production.
-- ============================================================================

-- 1. Tambah kolom trial_ends_at di profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;

-- 2. Perbarui CHECK constraint subscription_status agar mendukung TRIAL, PRO, EXPIRED (+ legacy FREE/PREMIUM)
DO $$
DECLARE
    v_constraint RECORD;
BEGIN
    FOR v_constraint IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.profiles'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%subscription_status%'
    LOOP
        EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', v_constraint.conname);
    END LOOP;
END $$;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_subscription_status_check
    CHECK (subscription_status IN ('TRIAL', 'PRO', 'EXPIRED', 'FREE', 'PREMIUM'));

ALTER TABLE public.profiles
    ALTER COLUMN subscription_status SET DEFAULT 'TRIAL';

-- 3. Trigger pendaftaran user baru: otomatis mulai masa TRIAL 3 hari
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, subscription_status, trial_ends_at)
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data->>'full_name', new.email),
    'user',
    'TRIAL',
    TIMEZONE('utc'::text, NOW()) + INTERVAL '3 days'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. RPC Sinkronisasi Status Kadaluwarsa Trial & Pro (Otomatis Turun ke EXPIRED Saat Habis)
CREATE OR REPLACE FUNCTION public.sync_user_membership_status(p_user_id UUID DEFAULT NULL)
RETURNS TABLE (
    user_id UUID,
    new_status TEXT,
    trial_ends_at TIMESTAMP WITH TIME ZONE
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Tandai paket user_memberships yang sudah melewati expires_at menjadi EXPIRED
    UPDATE public.user_memberships um
    SET status = 'EXPIRED'
    WHERE um.status = 'ACTIVE'
      AND um.expires_at IS NOT NULL
      AND um.expires_at <= TIMEZONE('utc'::text, NOW())
      AND (p_user_id IS NULL OR um.user_id = p_user_id);

    -- Sinkronkan profiles.subscription_status berdasarkan kepemilikan aktif & trial_ends_at
    RETURN QUERY
    WITH target_users AS (
        SELECT
            p.id,
            p.subscription_status AS current_status,
            p.trial_ends_at,
            EXISTS (
                SELECT 1
                FROM public.user_memberships um
                WHERE um.user_id = p.id
            ) AS has_membership_history,
            EXISTS (
                SELECT 1
                FROM public.user_memberships um
                WHERE um.user_id = p.id
                  AND um.status = 'ACTIVE'
                  AND (um.expires_at IS NULL OR um.expires_at > TIMEZONE('utc'::text, NOW()))
            ) AS has_active_pro
        FROM public.profiles p
        WHERE p_user_id IS NULL OR p.id = p_user_id
    ),
    computed AS (
        SELECT
            tu.id,
            tu.trial_ends_at,
            CASE
                WHEN tu.has_active_pro THEN 'PRO'
                WHEN tu.trial_ends_at IS NOT NULL AND tu.trial_ends_at > TIMEZONE('utc'::text, NOW()) THEN 'TRIAL'
                WHEN tu.has_membership_history THEN 'EXPIRED'
                WHEN tu.current_status IN ('PRO', 'PREMIUM') AND tu.trial_ends_at IS NULL THEN 'PRO'
                ELSE 'EXPIRED'
            END AS resolved_status
        FROM target_users tu
    ),
    updated AS (
        UPDATE public.profiles p
        SET subscription_status = c.resolved_status
        FROM computed c
        WHERE p.id = c.id
          AND p.subscription_status IS DISTINCT FROM c.resolved_status
        RETURNING p.id, p.subscription_status, p.trial_ends_at
    )
    SELECT c.id, c.resolved_status, c.trial_ends_at
    FROM computed c;
END;
$$;

-- 5. Backfill non-destruktif untuk data eksisting
SELECT * FROM public.sync_user_membership_status(NULL);

-- 6. Update fungsi cek akses program (Trial aktif = semua program, selain itu hanya paket aktif)
CREATE OR REPLACE FUNCTION public.user_has_program_access(p_user_id UUID, p_program_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles prof
        WHERE prof.id = p_user_id
          AND prof.trial_ends_at IS NOT NULL
          AND prof.trial_ends_at > TIMEZONE('utc'::text, NOW())
    )
    OR EXISTS (
        SELECT 1
        FROM public.user_memberships um
        JOIN public.membership_plans mp ON mp.id = um.plan_id
        JOIN public.programs p ON p.code = p_program_code
        WHERE um.user_id = p_user_id
          AND um.status = 'ACTIVE'
          AND (um.expires_at IS NULL OR um.expires_at > TIMEZONE('utc'::text, NOW()))
          AND (
              mp.scope_type = 'ALL_PROGRAMS'
              OR (mp.scope_type = 'GROUP_ALL_SKB' AND p.group_type = 'SKB')
              OR EXISTS (
                  SELECT 1
                  FROM public.membership_plan_programs mpp
                  WHERE mpp.plan_id = mp.id AND mpp.program_id = p.id
              )
          )
    )
    OR EXISTS (
        SELECT 1
        FROM public.profiles prof
        WHERE prof.id = p_user_id
          AND prof.subscription_status IN ('PRO', 'PREMIUM')
          AND p_program_code = 'SKD'
          AND NOT EXISTS (
              SELECT 1 FROM public.user_memberships um WHERE um.user_id = prof.id
          )
    );
$$;
