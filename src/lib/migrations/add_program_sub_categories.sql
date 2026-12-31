-- ============================================================================
-- MIGRATION: DYNAMIC PROGRAM SUB-CATEGORIES (NON-DESTRUCTIVE)
-- Aman dijalankan pada database existing:
-- - TIDAK ada DROP TABLE, TRUNCATE, DELETE, atau DROP COLUMN.
-- - Mengisi otomatis sub-kategori bawaan SKD + seluruh sub_category yang sudah ada
--   di tabel questions & materials sehingga tidak ada data existing yang hilang.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.program_sub_categories (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    category_id UUID REFERENCES public.program_categories(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE (category_id, name)
);

CREATE INDEX IF NOT EXISTS idx_program_sub_categories_category_sort
    ON public.program_sub_categories(category_id, sort_order, name);

ALTER TABLE public.program_sub_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Program sub categories are readable by everyone" ON public.program_sub_categories;
CREATE POLICY "Program sub categories are readable by everyone" ON public.program_sub_categories
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Only admins can modify program sub categories" ON public.program_sub_categories;
CREATE POLICY "Only admins can modify program sub categories" ON public.program_sub_categories
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- 1. Seed sub-kategori standar SKD (TWK, TIU, TKP) secara aman
INSERT INTO public.program_sub_categories (category_id, name, sort_order)
SELECT pc.id, v.name, v.sort_order
FROM public.program_categories pc
JOIN (
    VALUES
        ('TWK', 'Pilar Negara', 1),
        ('TWK', 'Nasionalisme', 2),
        ('TWK', 'Integritas', 3),
        ('TWK', 'Bela Negara', 4),
        ('TWK', 'Bahasa Indonesia', 5),
        ('TIU', 'Analogi', 1),
        ('TIU', 'Silogisme', 2),
        ('TIU', 'Analitis', 3),
        ('TIU', 'Berhitung', 4),
        ('TIU', 'Deret', 5),
        ('TIU', 'Perbandingan', 6),
        ('TIU', 'Soal Cerita', 7),
        ('TIU', 'Analogi Figural', 8),
        ('TIU', 'Ketidaksamaan Figural', 9),
        ('TIU', 'Serial Figural', 10),
        ('TKP', 'Pelayanan Publik', 1),
        ('TKP', 'Jejaring Kerja', 2),
        ('TKP', 'Sosial Budaya', 3),
        ('TKP', 'TIK', 4),
        ('TKP', 'Profesionalisme', 5),
        ('TKP', 'Anti Radikalisme', 6)
) AS v(cat_code, name, sort_order)
    ON UPPER(pc.code) = v.cat_code
ON CONFLICT (category_id, name) DO NOTHING;

-- 2. Seed otomatis seluruh sub_category unik yang sudah ada di questions & materials
WITH existing_subs AS (
    SELECT DISTINCT
        q.program_id,
        q.category,
        TRIM(q.sub_category) AS sub_name
    FROM public.questions q
    WHERE q.sub_category IS NOT NULL AND TRIM(q.sub_category) <> ''
    UNION
    SELECT DISTINCT
        m.program_id,
        m.category,
        TRIM(m.sub_category) AS sub_name
    FROM public.materials m
    WHERE m.sub_category IS NOT NULL AND TRIM(m.sub_category) <> ''
)
INSERT INTO public.program_sub_categories (category_id, name, sort_order)
SELECT pc.id, es.sub_name, 100
FROM existing_subs es
JOIN public.program_categories pc
  ON UPPER(pc.code) = UPPER(es.category)
 AND (es.program_id IS NULL OR pc.program_id = es.program_id)
ON CONFLICT (category_id, name) DO NOTHING;
