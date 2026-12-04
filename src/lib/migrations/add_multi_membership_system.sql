-- ============================================================================
-- MIGRATION: MULTI-PROGRAM & MULTI-PLAN MEMBERSHIP SYSTEM (NON-DESTRUCTIVE)
-- Aman dijalankan pada database existing:
-- - TIDAK ada DROP TABLE, TRUNCATE, DELETE, atau DROP COLUMN.
-- - Semua tabel/kolom baru memakai IF NOT EXISTS.
-- - Data user PREMIUM existing dimigrasikan otomatis ke user_memberships
--   sambil tetap mempertahankan kolom profiles.subscription_status.
-- ============================================================================

-- 1. Tabel Programs (Domain Belajar: SKD, SKB per formasi, PPPK, dll.)
CREATE TABLE IF NOT EXISTS public.programs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    group_type TEXT NOT NULL CHECK (group_type IN ('SKD', 'SKB', 'PPPK', 'LAINNYA')),
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 2. Tabel Kategori Dinamis per Program
CREATE TABLE IF NOT EXISTS public.program_categories (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    program_id UUID REFERENCES public.programs(id) ON DELETE CASCADE NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    scoring_type TEXT DEFAULT 'CORRECT_WRONG' CHECK (scoring_type IN ('CORRECT_WRONG', 'SCALE_POINTS')),
    default_passing_score INTEGER DEFAULT 0 NOT NULL,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE (program_id, code)
);

-- 3. Tabel Katalog Paket Keanggotaan (Membership Plans)
CREATE TABLE IF NOT EXISTS public.membership_plans (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    badge_text TEXT,
    description TEXT,
    price INTEGER NOT NULL,
    original_price INTEGER,
    member_price INTEGER DEFAULT NULL,
    duration_days INTEGER DEFAULT 180, -- NULL = berlaku selamanya (lifetime)
    scope_type TEXT DEFAULT 'SELECTED_PROGRAMS' CHECK (
        scope_type IN ('SELECTED_PROGRAMS', 'GROUP_ALL_SKB', 'ALL_PROGRAMS')
    ),
    features JSONB DEFAULT '[]'::jsonb NOT NULL,
    commission_type TEXT DEFAULT 'FIXED' CHECK (commission_type IN ('FIXED', 'PERCENT')),
    commission_value INTEGER DEFAULT 10000 NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 4. Relasi Paket Keanggotaan <-> Program
CREATE TABLE IF NOT EXISTS public.membership_plan_programs (
    plan_id UUID REFERENCES public.membership_plans(id) ON DELETE CASCADE NOT NULL,
    program_id UUID REFERENCES public.programs(id) ON DELETE CASCADE NOT NULL,
    PRIMARY KEY (plan_id, program_id)
);

-- 5. Aturan Diskon Khusus Member / Upgrade Antar Paket
CREATE TABLE IF NOT EXISTS public.plan_upgrade_discounts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    required_group_type TEXT CHECK (required_group_type IN ('SKD', 'SKB', 'PPPK', 'ANY')),
    required_plan_id UUID REFERENCES public.membership_plans(id) ON DELETE CASCADE,
    target_plan_id UUID REFERENCES public.membership_plans(id) ON DELETE CASCADE NOT NULL,
    discount_percent INTEGER DEFAULT 0 NOT NULL,
    discount_nominal INTEGER DEFAULT 0 NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 6. Kepemilikan Paket Keanggotaan User
CREATE TABLE IF NOT EXISTS public.user_memberships (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    plan_id UUID REFERENCES public.membership_plans(id) ON DELETE RESTRICT NOT NULL,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
    status TEXT DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'CANCELLED')),
    starts_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_memberships_user_active
    ON public.user_memberships(user_id, status, expires_at);

-- 7. Log Komisi Afiliasi Per Transaksi Paket
CREATE TABLE IF NOT EXISTS public.affiliate_commissions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    referrer_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    referee_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE UNIQUE NOT NULL,
    plan_id UUID REFERENCES public.membership_plans(id) ON DELETE SET NULL,
    amount INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_affiliate_commissions_referrer
    ON public.affiliate_commissions(referrer_id, created_at DESC);

-- 8. Penambahan Kolom Non-Destruktif pada Tabel Existing
ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES public.membership_plans(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS discount_detail JSONB DEFAULT NULL;

ALTER TABLE public.vouchers
    ADD COLUMN IF NOT EXISTS applicable_plan_ids UUID[] DEFAULT NULL;

-- 9. Enable RLS & Policies untuk Tabel Baru
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_plan_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_upgrade_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_commissions ENABLE ROW LEVEL SECURITY;

-- Programs: dapat dibaca siapa saja (untuk landing page & katalog), hanya admin yang mengubah
DROP POLICY IF EXISTS "Programs are readable by everyone" ON public.programs;
CREATE POLICY "Programs are readable by everyone" ON public.programs
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Only admins can modify programs" ON public.programs;
CREATE POLICY "Only admins can modify programs" ON public.programs
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Program Categories
DROP POLICY IF EXISTS "Program categories are readable by everyone" ON public.program_categories;
CREATE POLICY "Program categories are readable by everyone" ON public.program_categories
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Only admins can modify program categories" ON public.program_categories;
CREATE POLICY "Only admins can modify program categories" ON public.program_categories
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Membership Plans: dapat dibaca siapa saja
DROP POLICY IF EXISTS "Membership plans are readable by everyone" ON public.membership_plans;
CREATE POLICY "Membership plans are readable by everyone" ON public.membership_plans
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Only admins can modify membership plans" ON public.membership_plans;
CREATE POLICY "Only admins can modify membership plans" ON public.membership_plans
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Membership Plan Programs
DROP POLICY IF EXISTS "Plan programs are readable by everyone" ON public.membership_plan_programs;
CREATE POLICY "Plan programs are readable by everyone" ON public.membership_plan_programs
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Only admins can modify plan programs" ON public.membership_plan_programs;
CREATE POLICY "Only admins can modify plan programs" ON public.membership_plan_programs
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Plan Upgrade Discounts
DROP POLICY IF EXISTS "Upgrade discounts are readable by authenticated users" ON public.plan_upgrade_discounts;
CREATE POLICY "Upgrade discounts are readable by authenticated users" ON public.plan_upgrade_discounts
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Only admins can modify upgrade discounts" ON public.plan_upgrade_discounts;
CREATE POLICY "Only admins can modify upgrade discounts" ON public.plan_upgrade_discounts
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- User Memberships: user melihat miliknya sendiri, admin melihat semua
DROP POLICY IF EXISTS "Users can view own memberships" ON public.user_memberships;
CREATE POLICY "Users can view own memberships" ON public.user_memberships
    FOR SELECT TO authenticated USING (
        auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

DROP POLICY IF EXISTS "Admins can manage user memberships" ON public.user_memberships;
CREATE POLICY "Admins can manage user memberships" ON public.user_memberships
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Affiliate Commissions: referrer melihat komisinya sendiri, admin melihat semua
DROP POLICY IF EXISTS "Referrers can view own commissions" ON public.affiliate_commissions;
CREATE POLICY "Referrers can view own commissions" ON public.affiliate_commissions
    FOR SELECT TO authenticated USING (
        auth.uid() = referrer_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

DROP POLICY IF EXISTS "Admins can manage affiliate commissions" ON public.affiliate_commissions;
CREATE POLICY "Admins can manage affiliate commissions" ON public.affiliate_commissions
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- 10. Helper Function Cek Hak Akses Program (untuk dipakai di RPC / RLS kedepannya)
CREATE OR REPLACE FUNCTION public.user_has_program_access(p_user_id UUID, p_program_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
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
    OR (
        p_program_code = 'SKD'
        AND EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = p_user_id AND pr.subscription_status = 'PREMIUM'
        )
    );
$$;

-- 11. Seed Program & Paket Default SKD (Idempoten, tidak menimpa data yang sudah ada)
INSERT INTO public.programs (id, code, name, group_type, description, is_active, sort_order)
VALUES (
    'd11d2c25-c1b1-44c5-aeb9-72bff9499701',
    'SKD',
    'SKD CPNS',
    'SKD',
    'Seleksi Kompetensi Dasar CPNS meliputi TWK, TIU, dan TKP standar CAT BKN.',
    true,
    1
)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.program_categories (program_id, code, name, scoring_type, default_passing_score, sort_order)
SELECT p.id, v.code, v.name, v.scoring_type, v.passing, v.sort_order
FROM public.programs p
CROSS JOIN (
    VALUES
        ('TWK', 'Tes Wawasan Kebangsaan', 'CORRECT_WRONG', 65, 1),
        ('TIU', 'Tes Intelegensia Umum', 'CORRECT_WRONG', 80, 2),
        ('TKP', 'Tes Karakteristik Pribadi', 'SCALE_POINTS', 166, 3)
) AS v(code, name, scoring_type, passing, sort_order)
WHERE p.code = 'SKD'
ON CONFLICT (program_id, code) DO NOTHING;

INSERT INTO public.membership_plans (
    id, slug, name, badge_text, description, price, original_price, member_price,
    duration_days, scope_type, features, commission_type, commission_value, is_active, sort_order
)
VALUES (
    'e11d2c25-c1b1-44c5-aeb9-72bff9499701',
    'skd-premium',
    'SKD Premium',
    'Terlaris',
    'Akses penuh ke materi SKD, latihan soal drill mode, pembahasan lengkap, dan tryout mandiri tanpa batas selama 6 bulan.',
    149000,
    298000,
    NULL,
    180,
    'SELECTED_PROGRAMS',
    '[
      "Materi belajar lengkap TWK, TIU, TKP",
      "Quiz interaktif per modul materi",
      "Tryout Mandiri Tanpa Batas (Unlimited Attempt)",
      "Latihan Soal Kustom (Semua bank soal + Drill Mode)",
      "Pembahasan Soal Lengkap",
      "Analisis Detail & Rekomendasi Belajar",
      "Program Afiliasi Komisi Rp 10.000"
    ]'::jsonb,
    'FIXED',
    10000,
    true,
    1
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.membership_plan_programs (plan_id, program_id)
SELECT mp.id, p.id
FROM public.membership_plans mp, public.programs p
WHERE mp.slug = 'skd-premium' AND p.code = 'SKD'
ON CONFLICT (plan_id, program_id) DO NOTHING;

-- 12. Migrasi Aman User PREMIUM Existing ke user_memberships
-- Memberikan akses SKD Premium (180 hari dari hari migrasi) kepada user lama yang sudah PREMIUM
-- tanpa mengubah atau menghapus data profiles mereka.
INSERT INTO public.user_memberships (user_id, plan_id, status, starts_at, expires_at)
SELECT
    pr.id,
    mp.id,
    'ACTIVE',
    TIMEZONE('utc'::text, NOW()),
    TIMEZONE('utc'::text, NOW()) + INTERVAL '180 days'
FROM public.profiles pr
JOIN public.membership_plans mp ON mp.slug = 'skd-premium'
WHERE pr.subscription_status = 'PREMIUM'
  AND NOT EXISTS (
      SELECT 1 FROM public.user_memberships um
      WHERE um.user_id = pr.id AND um.plan_id = mp.id AND um.status = 'ACTIVE'
  );

-- 13. Pastikan trigger referral lama tidak bentrok dengan transaksi plan_id baru
-- (Transaksi dengan plan_id akan diproses oleh API server / affiliate_commissions)
CREATE OR REPLACE FUNCTION public.handle_referral_commission()
RETURNS TRIGGER AS $$
DECLARE
  v_referrer_id UUID;
  v_is_referred BOOLEAN;
BEGIN
  -- Case 1: Triggered by public.profiles (legacy upgrade via profiles)
  IF TG_TABLE_NAME = 'profiles' THEN
    IF NEW.subscription_status = 'PREMIUM' AND (OLD.subscription_status IS DISTINCT FROM 'PREMIUM') THEN
      -- Lewati jika user sudah punya transaksi plan_id yang ditangani oleh affiliate_commissions
      IF EXISTS (
        SELECT 1 FROM public.affiliate_commissions ac WHERE ac.referee_id = NEW.id
      ) THEN
        RETURN NEW;
      END IF;

      SELECT EXISTS(
        SELECT 1 FROM public.referrals 
        WHERE referee_id = NEW.id AND commission_earned = 0
      ) INTO v_is_referred;
      
      IF v_is_referred THEN
        SELECT referrer_id INTO v_referrer_id 
        FROM public.referrals 
        WHERE referee_id = NEW.id;

        UPDATE public.referrals
        SET commission_earned = 10000
        WHERE referee_id = NEW.id;

        INSERT INTO public.affiliates (user_id, referral_code, balance)
        VALUES (
          v_referrer_id,
          'REF' || UPPER(SUBSTRING(REPLACE(v_referrer_id::text, '-', ''), 1, 6)),
          10000
        )
        ON CONFLICT (user_id) DO UPDATE
        SET balance = public.affiliates.balance + 10000;
      END IF;
    END IF;
    
  -- Case 2: Triggered by public.transactions (hanya untuk transaksi legacy tanpa plan_id & package_id)
  ELSIF TG_TABLE_NAME = 'transactions' THEN
    IF NEW.status = 'SUCCESS' AND (OLD.status IS DISTINCT FROM 'SUCCESS') 
       AND NEW.package_id IS NULL 
       AND NEW.plan_id IS NULL
       AND NEW.title = 'Upgrade Keanggotaan PREMIUM' THEN
      
      SELECT EXISTS(
        SELECT 1 FROM public.referrals 
        WHERE referee_id = NEW.user_id AND commission_earned = 0
      ) INTO v_is_referred;
      
      IF v_is_referred THEN
        SELECT referrer_id INTO v_referrer_id 
        FROM public.referrals 
        WHERE referee_id = NEW.user_id;

        UPDATE public.referrals
        SET commission_earned = 10000
        WHERE referee_id = NEW.user_id;

        INSERT INTO public.affiliates (user_id, referral_code, balance)
        VALUES (
          v_referrer_id,
          'REF' || UPPER(SUBSTRING(REPLACE(v_referrer_id::text, '-', ''), 1, 6)),
          10000
        )
        ON CONFLICT (user_id) DO UPDATE
        SET balance = public.affiliates.balance + 10000;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
