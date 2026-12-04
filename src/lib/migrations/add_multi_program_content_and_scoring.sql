-- ============================================================================
-- MIGRATION TAHAP 2: MULTI-PROGRAM CONTENT, DYNAMIC SCORING & TRYOUT ACCESS
-- Aman dijalankan pada database existing (NON-DESTRUKTIF):
-- - TIDAK menghapus tabel, kolom, atau data yang sudah ada.
-- - Semua data materials, questions, dan packages lama otomatis ditautkan ke
--   program default 'SKD' jika program_id-nya masih NULL.
-- ============================================================================

-- 1. Tambah program_id ke materials, questions, dan packages
ALTER TABLE public.materials
    ADD COLUMN IF NOT EXISTS program_id UUID REFERENCES public.programs(id) ON DELETE SET NULL;

ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS program_id UUID REFERENCES public.programs(id) ON DELETE SET NULL;

ALTER TABLE public.packages
    ADD COLUMN IF NOT EXISTS program_id UUID REFERENCES public.programs(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS scoring_mode TEXT DEFAULT 'SKD_BKN',
    ADD COLUMN IF NOT EXISTS scoring_config JSONB DEFAULT '{}'::jsonb NOT NULL,
    ADD COLUMN IF NOT EXISTS group_access_mode TEXT DEFAULT 'TICKET_ONLY',
    ADD COLUMN IF NOT EXISTS member_price INTEGER DEFAULT 0 NOT NULL;

ALTER TABLE public.exam_attempts
    ADD COLUMN IF NOT EXISTS section_scores JSONB DEFAULT '{}'::jsonb NOT NULL;

CREATE INDEX IF NOT EXISTS idx_materials_program_id ON public.materials(program_id);
CREATE INDEX IF NOT EXISTS idx_questions_program_id ON public.questions(program_id);
CREATE INDEX IF NOT EXISTS idx_packages_program_id ON public.packages(program_id);

-- 2. Relaksasi CHECK constraint kategori agar mendukung SKB, PPPK, dan program lain
-- (Hanya memperluas aturan validasi kolom category; TIDAK menyentuh baris data)
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT c.conname, t.relname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname IN ('materials', 'questions')
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%category%'
    LOOP
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.relname, r.conname);
    END LOOP;
END $$;

ALTER TABLE public.materials
    ADD CONSTRAINT materials_category_not_empty CHECK (char_length(trim(category)) > 0);

ALTER TABLE public.questions
    ADD CONSTRAINT questions_category_not_empty CHECK (char_length(trim(category)) > 0);

-- Pastikan check constraint baru pada packages aman & idempoten
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'packages_scoring_mode_check' AND conrelid = 'public.packages'::regclass
    ) THEN
        ALTER TABLE public.packages
            ADD CONSTRAINT packages_scoring_mode_check
            CHECK (scoring_mode IN ('SKD_BKN', 'TOTAL_SCORE', 'CUSTOM_SECTIONS'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'packages_group_access_mode_check' AND conrelid = 'public.packages'::regclass
    ) THEN
        ALTER TABLE public.packages
            ADD CONSTRAINT packages_group_access_mode_check
            CHECK (group_access_mode IN ('TICKET_ONLY', 'INCLUDED_IN_MEMBERSHIP', 'MEMBER_DISCOUNT'));
    END IF;
END $$;

-- 3. Backfill aman: tautkan seluruh data lama ke program SKD
UPDATE public.materials
SET program_id = (SELECT id FROM public.programs WHERE code = 'SKD' LIMIT 1)
WHERE program_id IS NULL;

UPDATE public.questions
SET program_id = (SELECT id FROM public.programs WHERE code = 'SKD' LIMIT 1)
WHERE program_id IS NULL;

UPDATE public.packages
SET program_id = (SELECT id FROM public.programs WHERE code = 'SKD' LIMIT 1)
WHERE program_id IS NULL;

-- 4. Fungsi RPC Penarikan Soal Acak Multi-Program & Kategori Dinamis
-- Format p_category_counts: [{"category": "KEBIDANAN", "difficulty": "ALL", "count": 25}, ...]
CREATE OR REPLACE FUNCTION public.get_random_program_questions(
    p_program_id UUID,
    p_category_counts JSONB,
    p_only_free BOOLEAN DEFAULT false
)
RETURNS SETOF public.questions
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    item JSONB;
    v_cat TEXT;
    v_diff TEXT;
    v_cnt INTEGER;
BEGIN
    IF p_category_counts IS NULL OR jsonb_typeof(p_category_counts) <> 'array' THEN
        RETURN;
    END IF;

    FOR item IN SELECT * FROM jsonb_array_elements(p_category_counts)
    LOOP
        v_cat := item->>'category';
        v_diff := COALESCE(NULLIF(item->>'difficulty', ''), 'ALL');
        v_cnt := GREATEST(0, COALESCE((item->>'count')::integer, 0));

        IF v_cnt > 0 THEN
            RETURN QUERY
            SELECT q.*
            FROM public.questions q
            WHERE (p_program_id IS NULL OR q.program_id = p_program_id)
              AND (v_cat IS NULL OR v_cat = '' OR q.category = v_cat)
              AND (v_diff = 'ALL' OR q.difficulty = v_diff)
              AND (NOT p_only_free OR COALESCE(q.type, 'FREE') = 'FREE')
            ORDER BY random()
            LIMIT v_cnt;
        END IF;
    END LOOP;
END;
$$;
