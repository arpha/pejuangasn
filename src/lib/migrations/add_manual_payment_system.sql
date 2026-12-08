-- ============================================================================
-- MIGRATION: MANUAL BANK TRANSFER PAYMENT SYSTEM (NON-DESTRUCTIVE)
-- Aman dijalankan pada database existing:
-- - Memperluas constraint status pada public.transactions agar mendukung WAITING_CONFIRMATION
-- - Menambahkan kolom bukti transfer & audit verifikasi admin
-- ============================================================================

-- 1. Hapus constraint CHECK lama pada kolom status (apapun nama auto-generated-nya)
DO $$
DECLARE
    constraint_record RECORD;
BEGIN
    FOR constraint_record IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.transactions'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%status%'
    LOOP
        EXECUTE format('ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS %I', constraint_record.conname);
    END LOOP;
END $$;

-- 2. Tambah constraint CHECK status yang baru
ALTER TABLE public.transactions
    ADD CONSTRAINT transactions_status_check
    CHECK (status IN ('PENDING', 'WAITING_CONFIRMATION', 'SUCCESS', 'FAILED'));

-- 3. Tambah kolom pendukung transfer manual & verifikasi admin
ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS payment_proof_url TEXT,
    ADD COLUMN IF NOT EXISTS sender_name TEXT,
    ADD COLUMN IF NOT EXISTS sender_bank TEXT,
    ADD COLUMN IF NOT EXISTS transfer_note TEXT,
    ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS admin_note TEXT;

-- 4. Index untuk daftar verifikasi admin (prioritas status & urutan terbaru)
CREATE INDEX IF NOT EXISTS idx_transactions_status_created
    ON public.transactions(status, created_at DESC);

-- 5. Policy agar Admin dapat membaca seluruh transaksi via client/server
DROP POLICY IF EXISTS "Admins can view all transactions" ON public.transactions;
CREATE POLICY "Admins can view all transactions" ON public.transactions
    FOR SELECT TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );
