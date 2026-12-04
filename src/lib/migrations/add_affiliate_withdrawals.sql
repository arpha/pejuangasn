-- ============================================================================
-- MIGRATION: Affiliate Commission Withdrawals (Penarikan Komisi Afiliasi)
-- Non-destructive & Idempotent: aman dijalankan pada database production.
-- ============================================================================

-- 1. Tabel Pengajuan Penarikan Komisi
CREATE TABLE IF NOT EXISTS public.affiliate_withdrawals (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    affiliate_id UUID REFERENCES public.affiliates(id) ON DELETE CASCADE NOT NULL,
    amount INTEGER NOT NULL CHECK (amount >= 50000),
    admin_fee INTEGER NOT NULL DEFAULT 6500 CHECK (admin_fee >= 0),
    net_amount INTEGER NOT NULL CHECK (net_amount > 0),
    payout_method TEXT NOT NULL CHECK (payout_method IN ('BANK_TRANSFER', 'EWALLET')),
    bank_or_provider TEXT NOT NULL,
    account_number TEXT NOT NULL,
    account_holder_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'PAID', 'REJECTED')),
    admin_note TEXT,
    processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_affiliate_withdrawals_user
    ON public.affiliate_withdrawals(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_affiliate_withdrawals_status
    ON public.affiliate_withdrawals(status, created_at ASC);

-- 2. RLS Policies
ALTER TABLE public.affiliate_withdrawals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own affiliate withdrawals" ON public.affiliate_withdrawals;
CREATE POLICY "Users can view own affiliate withdrawals" ON public.affiliate_withdrawals
    FOR SELECT TO authenticated USING (
        auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

DROP POLICY IF EXISTS "Admins can manage affiliate withdrawals" ON public.affiliate_withdrawals;
CREATE POLICY "Admins can manage affiliate withdrawals" ON public.affiliate_withdrawals
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- 3. RPC Atomik: Ajukan Penarikan Komisi (Memotong Saldo secara Aman dengan Row Lock)
CREATE OR REPLACE FUNCTION public.request_affiliate_withdrawal(
    p_user_id UUID,
    p_amount INTEGER,
    p_admin_fee INTEGER,
    p_payout_method TEXT,
    p_bank_or_provider TEXT,
    p_account_number TEXT,
    p_account_holder_name TEXT
)
RETURNS public.affiliate_withdrawals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_affiliate public.affiliates%ROWTYPE;
    v_net_amount INTEGER;
    v_created public.affiliate_withdrawals%ROWTYPE;
BEGIN
    IF p_amount IS NULL OR p_amount < 50000 THEN
        RAISE EXCEPTION 'Minimal penarikan adalah Rp 50.000';
    END IF;

    IF p_admin_fee IS NULL OR p_admin_fee < 0 OR p_amount <= p_admin_fee THEN
        RAISE EXCEPTION 'Nominal penarikan tidak valid terhadap biaya admin';
    END IF;

    IF p_payout_method NOT IN ('BANK_TRANSFER', 'EWALLET') THEN
        RAISE EXCEPTION 'Metode penarikan tidak valid';
    END IF;

    IF COALESCE(TRIM(p_bank_or_provider), '') = ''
       OR COALESCE(TRIM(p_account_number), '') = ''
       OR COALESCE(TRIM(p_account_holder_name), '') = '' THEN
        RAISE EXCEPTION 'Detail rekening atau akun tujuan wajib diisi lengkap';
    END IF;

    -- Lock affiliate row to prevent concurrent over-withdrawal race conditions
    SELECT * INTO v_affiliate
    FROM public.affiliates
    WHERE user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Akun afiliasi tidak ditemukan';
    END IF;

    IF v_affiliate.balance < p_amount THEN
        RAISE EXCEPTION 'Saldo afiliasi tidak mencukupi';
    END IF;

    v_net_amount := p_amount - p_admin_fee;

    UPDATE public.affiliates
    SET balance = balance - p_amount
    WHERE id = v_affiliate.id;

    INSERT INTO public.affiliate_withdrawals (
        user_id,
        affiliate_id,
        amount,
        admin_fee,
        net_amount,
        payout_method,
        bank_or_provider,
        account_number,
        account_holder_name,
        status
    )
    VALUES (
        p_user_id,
        v_affiliate.id,
        p_amount,
        p_admin_fee,
        v_net_amount,
        p_payout_method,
        TRIM(p_bank_or_provider),
        TRIM(p_account_number),
        TRIM(p_account_holder_name),
        'PENDING'
    )
    RETURNING * INTO v_created;

    RETURN v_created;
END;
$$;

-- 4. RPC Atomik: Proses Status Penarikan oleh Admin (Refund Otomatis Jika Ditolak)
CREATE OR REPLACE FUNCTION public.process_affiliate_withdrawal(
    p_withdrawal_id UUID,
    p_admin_id UUID,
    p_new_status TEXT,
    p_admin_note TEXT DEFAULT NULL
)
RETURNS public.affiliate_withdrawals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_admin BOOLEAN;
    v_withdrawal public.affiliate_withdrawals%ROWTYPE;
    v_updated public.affiliate_withdrawals%ROWTYPE;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = p_admin_id AND role = 'admin'
    ) INTO v_is_admin;

    IF NOT v_is_admin THEN
        RAISE EXCEPTION 'Hanya admin yang dapat memproses penarikan';
    END IF;

    IF p_new_status NOT IN ('PROCESSING', 'PAID', 'REJECTED') THEN
        RAISE EXCEPTION 'Status tujuan tidak valid';
    END IF;

    SELECT * INTO v_withdrawal
    FROM public.affiliate_withdrawals
    WHERE id = p_withdrawal_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data pengajuan penarikan tidak ditemukan';
    END IF;

    IF v_withdrawal.status IN ('PAID', 'REJECTED') THEN
        RAISE EXCEPTION 'Pengajuan dengan status % sudah final dan tidak dapat diubah', v_withdrawal.status;
    END IF;

    IF v_withdrawal.status = p_new_status THEN
        RAISE EXCEPTION 'Pengajuan sudah berstatus %', p_new_status;
    END IF;

    IF p_new_status = 'REJECTED' AND COALESCE(TRIM(p_admin_note), '') = '' THEN
        RAISE EXCEPTION 'Alasan penolakan wajib diisi';
    END IF;

    -- Refund gross amount back to affiliate balance if rejected
    IF p_new_status = 'REJECTED' THEN
        UPDATE public.affiliates
        SET balance = balance + v_withdrawal.amount
        WHERE id = v_withdrawal.affiliate_id;
    END IF;

    UPDATE public.affiliate_withdrawals
    SET
        status = p_new_status,
        admin_note = COALESCE(NULLIF(TRIM(p_admin_note), ''), admin_note),
        processed_by = p_admin_id,
        processed_at = CASE
            WHEN p_new_status IN ('PAID', 'REJECTED') THEN TIMEZONE('utc'::text, NOW())
            ELSE processed_at
        END,
        updated_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_updated;

    RETURN v_updated;
END;
$$;
