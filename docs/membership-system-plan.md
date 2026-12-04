# Rencana Arsitektur & Sistem Paket Keanggotaan Multi-Program (KelasKuy)

Dokumen ini menjadi blueprint pengembangan sistem **Paket Keanggotaan** pada platform **KelasKuy** agar mampu mendukung banyak jalur/program belajar di masa depan (seperti **SKD CPNS**, **SKB per Formasi/Rumpun**, **PPPK**, **Bundling**, serta **Tiket Tryout Akbar**).

---

## 1. Latar Belakang & Gap Sistem Saat Ini

Berdasarkan struktur kode saat ini (`database.sql`, `src/app/api/payment/checkout/route.ts`, `src/app/api/payment/webhook/route.ts`, dan `src/lib/migrations/add_referral_commission_triggers.sql`):

| Aspek | Kondisi Saat Ini | Keterbatasan untuk Pengembangan SKB & Banyak Paket |
|---|---|---|
| **Status Keanggotaan** | Biner di `profiles.subscription_status` (`FREE` \| `PREMIUM`), tanpa tanggal kadaluarsa | User yang membeli *SKD Premium* otomatis dianggap premium di semua konten; tidak bisa membedakan akses SKD vs SKB Kesehatan vs SKB IT |
| **Checkout & Harga** | Harga upgrade hardcoded `Rp 149.000`, title `'Upgrade Keanggotaan PREMIUM'`, diblokir jika sudah `PREMIUM` | Tidak bisa menjual banyak varian paket, paket berdurasi, atau membolehkan member SKD membeli paket SKB |
| **Kategori Materi & Soal** | Constraint `CHECK (category IN ('TWK', 'TIU', 'TKP'))` | Tidak bisa menampung kategori khusus SKB, PPPK (Teknis/Manajerial/Sosiokultural/Wawancara), atau Psikotes |
| **Penilaian Tryout** | Tabel `packages` & `exam_attempts` mengandalkan `passing_twk`, `passing_tiu`, `passing_tkp` | SKB dan ujian non-SKD memiliki struktur sub-tes dan bobot nilai berbeda |
| **Komisi Afiliasi** | Flat `Rp 10.000`, hanya 1x per `referee_id` (`UNIQUE(referee_id)` di tabel `referrals`) | Tidak mendukung komisi berulang saat user membeli paket baru (misal beli SKD lalu beli SKB) atau komisi berbeda tiap paket |

---

## 2. Keputusan Bisnis & Model Produk

1. **Model Penjualan Hybrid (SKD + SKB per Rumpun + Bundling)**
   - **Paket SKD**: berdiri sendiri untuk persiapan SKD (TWK, TIU, TKP).
   - **Paket SKB per Rumpun/Formasi**: misal *SKB Kesehatan*, *SKB Pendidik*, *SKB Pranata Komputer (IT)*, *SKB Hukum*, dll.
   - **Paket Bundling**:
     - *Bundling All-SKB* (membuka seluruh program SKB).
     - *Bundling All-Access / SKD + SKB* (membuka SKD sekaligus SKB pilihan / seluruh SKB).
   - **Tiket Tryout Kelompok (Event Akbar)**: tetap dapat dijual satuan via `packages` + `package_enrollments`.

2. **Masa Aktif Berbasis Durasi Tetap (`duration_days`)**
   - Setiap paket memiliki durasi aktif sejak pembayaran sukses (contoh: `90` hari / 3 bulan, `180` hari / 6 bulan, `365` hari / 1 tahun).
   - **Perpanjangan Paket Sama**: jika user membeli ulang paket yang masih `ACTIVE`, masa berlaku ditambahkan dari `expires_at` yang berjalan (`GREATEST(expires_at, NOW()) + duration_days`).
   - **Pembelian Paket Berbeda**: berjalan **paralel** (satu user bisa memiliki beberapa keanggotaan aktif sekaligus, misalnya *SKD Premium* + *SKB Kesehatan*).

3. **Harga Khusus Member Aktif**
   - User yang sudah memiliki keanggotaan aktif (misal *SKD Premium*) otomatis mendapatkan **harga khusus member** (atau potongan harga otomatis yang dihitung di backend) saat membeli paket lain seperti *SKB* atau *Bundling*.

4. **Komisi Afiliasi Per Transaksi Paket**
   - Komisi diberikan **setiap transaksi pembelian paket keanggotaan yang berhasil** (bukan hanya 1x seumur hidup per user).
   - Besaran komisi dapat dikonfigurasi per paket (`FIXED` nominal atau `PERCENT` dari harga bayar aktual setelah diskon).

5. **Akses Tryout Kelompok Berbayar (Fleksibel Per Event)**
   - Admin dapat menentukan mode akses tiap Tryout Kelompok:
     - `TICKET_ONLY`: semua peserta wajib membeli tiket satuan.
     - `INCLUDED_IN_MEMBERSHIP`: gratis bagi pemegang paket keanggotaan program terkait.
     - `MEMBER_DISCOUNT`: berbayar untuk umum, diskon/harga khusus bagi member aktif.

---

## 3. Konsep Arsitektur: *Program × Plan × Entitlement*

```mermaid
flowchart LR
    P["programs<br/>(SKD, SKB_KESEHATAN, SKB_IT, PPPK...)"]
    C["Konten Belajar & Ujian<br/>(materials, questions, packages)"]
    MP["membership_plans<br/>(SKD 6 Bln, SKB IT 3 Bln, Bundling All-SKB)"]
    UM["user_memberships<br/>(status, starts_at, expires_at)"]
    U["User / Peserta"]

    C -->|terhubung via program_id| P
    MP -->|scope / membership_plan_programs| P
    U -->|membeli| MP
    MP -->|menghasilkan record aktif| UM
    U -->|akses konten jika program tercakup| C
```

### Tiga Lapisan Utama
1. **`programs` (Domain Konten)**: menentukan kelompok besar materi, bank soal, dan tryout (misal `SKD`, `SKB_KESEHATAN`, `SKB_IT`).
2. **`membership_plans` (Produk yang Dijual)**: menentukan harga, durasi hari, cakupan program, fitur, dan komisi afiliasi.
3. **`user_memberships` (Hak Akses Aktif User)**: mencatat paket apa saja yang dimiliki user beserta masa berlakunya.

---

## 4. Rancangan Skema Database (Blueprint SQL)

### 4.1. Tabel Baru

```sql
-- 1. Program / Jalur Belajar
CREATE TABLE IF NOT EXISTS public.programs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,           -- contoh: 'SKD', 'SKB_KESEHATAN', 'SKB_IT'
    name TEXT NOT NULL,                  -- contoh: 'SKD CPNS', 'SKB Tenaga Kesehatan'
    group_type TEXT NOT NULL CHECK (group_type IN ('SKD', 'SKB', 'PPPK', 'LAINNYA')),
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 2. Kategori Soal/Materi Dinamis per Program (menggantikan hardcode TWK/TIU/TKP)
CREATE TABLE IF NOT EXISTS public.program_categories (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    program_id UUID REFERENCES public.programs(id) ON DELETE CASCADE NOT NULL,
    code TEXT NOT NULL,                  -- contoh: 'TWK', 'TIU', 'TKP', 'KEBIDANAN', 'MANAJERIAL'
    name TEXT NOT NULL,
    scoring_type TEXT DEFAULT 'CORRECT_WRONG' CHECK (scoring_type IN ('CORRECT_WRONG', 'SCALE_POINTS')),
    default_passing_score INTEGER DEFAULT 0,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    UNIQUE (program_id, code)
);

-- 3. Katalog Paket Keanggotaan
CREATE TABLE IF NOT EXISTS public.membership_plans (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,           -- contoh: 'skd-premium-6m', 'skb-kesehatan-3m', 'bundle-all-skb'
    name TEXT NOT NULL,
    badge_text TEXT,                     -- contoh: 'Terlaris', 'Hemat 30%'
    description TEXT,
    price INTEGER NOT NULL,
    original_price INTEGER,
    member_price INTEGER,                -- harga khusus jika user sudah punya keanggotaan aktif (opsional)
    duration_days INTEGER,               -- NULL = lifetime, misal 90 / 180 / 365
    scope_type TEXT DEFAULT 'SELECTED_PROGRAMS' CHECK (
        scope_type IN ('SELECTED_PROGRAMS', 'GROUP_ALL_SKB', 'ALL_PROGRAMS')
    ),
    features JSONB DEFAULT '{}'::jsonb NOT NULL, -- list teks UI & capability flags
    commission_type TEXT DEFAULT 'FIXED' CHECK (commission_type IN ('FIXED', 'PERCENT')),
    commission_value INTEGER DEFAULT 10000 NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    sort_order INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 4. Relasi Paket Keanggotaan <-> Program (untuk scope_type = 'SELECTED_PROGRAMS')
CREATE TABLE IF NOT EXISTS public.membership_plan_programs (
    plan_id UUID REFERENCES public.membership_plans(id) ON DELETE CASCADE NOT NULL,
    program_id UUID REFERENCES public.programs(id) ON DELETE CASCADE NOT NULL,
    PRIMARY KEY (plan_id, program_id)
);

-- 5. Aturan Diskon Khusus Member / Upgrade
CREATE TABLE IF NOT EXISTS public.plan_upgrade_discounts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    required_group_type TEXT CHECK (required_group_type IN ('SKD', 'SKB', 'PPPK', 'ANY')),
    required_plan_id UUID REFERENCES public.membership_plans(id) ON DELETE CASCADE,
    target_plan_id UUID REFERENCES public.membership_plans(id) ON DELETE CASCADE NOT NULL,
    discount_percent INTEGER DEFAULT 0 NOT NULL,
    discount_nominal INTEGER DEFAULT 0 NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL
);

-- 6. Kepemilikan Paket Keanggotaan User
CREATE TABLE IF NOT EXISTS public.user_memberships (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    plan_id UUID REFERENCES public.membership_plans(id) ON DELETE RESTRICT NOT NULL,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
    status TEXT DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'CANCELLED')),
    starts_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    expires_at TIMESTAMPTZ,              -- NULL = selamanya
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_memberships_user_active
    ON public.user_memberships(user_id, status, expires_at);

-- 7. Log Komisi Afiliasi per Transaksi (menggantikan batasan 1x per referee)
CREATE TABLE IF NOT EXISTS public.affiliate_commissions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    referrer_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    referee_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE UNIQUE NOT NULL,
    plan_id UUID REFERENCES public.membership_plans(id) ON DELETE SET NULL,
    amount INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);
```

### 4.2. Penyesuaian Tabel Existing

- **`materials` & `questions`**:
  - Tambahkan `program_id UUID REFERENCES public.programs(id)`.
  - Relaksasi constraint `category` agar menerima kategori dinamis sesuai `program_categories`.
- **`packages` (Tryout)**:
  - Tambahkan `program_id UUID REFERENCES public.programs(id)`.
  - Tambahkan `scoring_mode` (`'SKD_BKN' | 'TOTAL_SCORE' | 'CUSTOM_SECTIONS'`) dan `scoring_config JSONB`.
  - Tambahkan `group_access_mode` (`'TICKET_ONLY' | 'INCLUDED_IN_MEMBERSHIP' | 'MEMBER_DISCOUNT'`) serta `member_price INTEGER DEFAULT 0`.
- **`exam_attempts`**:
  - Tambahkan `section_scores JSONB DEFAULT '{}'::jsonb` untuk menyimpan rincian skor dinamis (tetap mempertahankan `score_twk`, `score_tiu`, `score_tkp` untuk kompatibilitas SKD).
- **`transactions`**:
  - Tambahkan `plan_id UUID REFERENCES public.membership_plans(id) ON DELETE SET NULL`.
  - Tambahkan `discount_detail JSONB` (mencatat `base_price`, `member_discount`, `voucher_discount`, `final_product_price`).
- **`vouchers`**:
  - Tambahkan `applicable_plan_ids UUID[] DEFAULT NULL` (jika `NULL` berlaku untuk semua paket).

---

## 5. Alur Pembayaran, Aktivasi, & Hak Akses

```mermaid
sequenceDiagram
    participant U as User
    participant API as /api/payment/checkout
    participant MT as Midtrans Core API
    participant WH as /api/payment/webhook
    participant DB as Supabase DB

    U->>API: POST { planId, voucherCode, paymentType, bank }
    API->>DB: Ambil plan & cek user_memberships aktif
    API->>API: Hitung harga (base - diskon member - voucher + fee)
    API->>DB: Insert transactions (status = PENDING, plan_id)
    API->>MT: Charge transaksi
    MT-->>U: Nomor VA / QRIS
    MT->>WH: Webhook settlement / capture
    WH->>WH: Verifikasi signature SHA-512
    WH->>DB: Update transactions -> SUCCESS
    WH->>DB: Insert / Extend user_memberships (+ duration_days)
    WH->>DB: Hitung komisi plan -> Insert affiliate_commissions & tambah balance
```

### Aturan Kunci di Backend
1. **Validasi Harga di Server**: diskon member dan voucher wajib dihitung ulang di server (`/api/payment/checkout`), bukan dikirim dari client.
2. **Idempotensi Webhook**: gunakan pengecekan status transaksi sebelumnya (`status !== 'SUCCESS'`) serta `UNIQUE(transaction_id)` di `affiliate_commissions` agar webhook berulang dari Midtrans tidak menambah masa aktif atau komisi dua kali.
3. **Helper Hak Akses Terpusat (`user_has_program_access`)**:
   - Konten bertipe `FREE` → terbuka untuk semua user login.
   - Konten berbayar pada `program_id` → terbuka jika ada baris `user_memberships` dengan `status = 'ACTIVE'` dan `(expires_at IS NULL OR expires_at > NOW())`, di mana `plan` terkait mencakup `program_id` melalui:
     - `scope_type = 'ALL_PROGRAMS'`, **atau**
     - `scope_type = 'GROUP_ALL_SKB'` dan `programs.group_type = 'SKB'`, **atau**
     - terdaftar di `membership_plan_programs`.
4. **Kompatibilitas Mundur (`profiles.subscription_status`)**:
   - Selama user punya minimal 1 `user_memberships` aktif, `profiles.subscription_status` tetap disinkronkan `'PREMIUM'` agar badge/komponen lama tidak rusak selama masa transisi.

---

## 6. Perubahan UI / UX yang Diperlukan

### Halaman User
1. **Halaman Katalog / Pilih Paket (`/upgrade` & Landing Page)**:
   - Tab kategori: **SKD CPNS**, **SKB Formasi**, **Bundling Hemat** (dan **PPPK** saat tersedia).
   - Kartu paket otomatis menampilkan harga coret + label **"Harga Khusus Member"** jika user sudah punya paket aktif.
   - Modal checkout menerima `planId` dinamis dari database (menggantikan 1 tombol statis Rp 149.000).
2. **Dashboard & Profil (`/dashboard`, `/profil`)**:
   - Widget **"Keanggotaan Saya"**: daftar seluruh paket aktif beserta tanggal berakhir / sisa hari dan tombol **Perpanjang** atau **Tambah Paket SKB**.
3. **Materi, Latihan Soal, & Tryout**:
   - Filter/tab **Program** di bagian atas halaman agar konten SKD, SKB per formasi, dan program lainnya tidak tercampur.
   - Konten milik program yang belum dimiliki tetap tampil dengan badge gembok + tombol CTA langsung menuju paket yang relevan.

### Panel Admin (`/admin`)
1. **Menu Kelola Program & Kategori**: CRUD `programs` (`SKD`, `SKB_*`, `PPPK_*`) beserta kategori soalnya (`program_categories`).
2. **Menu Kelola Paket Keanggotaan**: CRUD `membership_plans` (atur harga normal, harga member, durasi hari, cakupan program / All-SKB, daftar fitur, dan komisi afiliasi) + aturan diskon upgrade.
3. **Filter Program di Admin Konten**: Admin Materi, Admin Soal, dan Admin Tryout dilengkapi dropdown pilihan **Program** dan kategori dinamis sesuai program yang dipilih.

---

## 7. Roadmap Implementasi Bertahap

### Tahap 1 — Fondasi Multi-Plan (Aman untuk Data SKD Existing)
- [ ] Buat tabel `programs`, `program_categories`, `membership_plans`, `membership_plan_programs`, `plan_upgrade_discounts`, `user_memberships`, dan `affiliate_commissions`.
- [ ] Seed program default `SKD` beserta kategori `TWK`, `TIU`, `TKP`, dan 1 plan default `SKD Premium` (`Rp 149.000`, misal `180` hari).
- [ ] Migrasi seluruh user yang saat ini `profiles.subscription_status = 'PREMIUM'` ke tabel `user_memberships`.
- [ ] Perbarui `/api/payment/checkout`, `/api/payment/webhook`, dan `/api/payment/simulate` agar mendukung `planId`, perhitungan harga member aktif, perpanjangan durasi, serta komisi per transaksi.

### Tahap 2 — Dukungan Konten & Penilaian Multi-Program (SKB / PPPK)
- [ ] Tambahkan `program_id` pada `materials`, `questions`, dan `packages` (default diarahkan ke `SKD`).
- [ ] Relaksasi constraint kategori dan buat helper `hasProgramAccess()` (frontend + RLS Supabase).
- [ ] Tambahkan dukungan `scoring_mode` & `section_scores` di halaman ujian CAT (`/tryout/[packageId]/exam`) dan halaman hasil (`/tryout/[packageId]/result`), serta update RPC `get_random_exam_questions`.

### Tahap 3 — Etalase Multi-Paket, Admin Builder, & Dashboard Member
- [ ] Bangun halaman katalog multi-paket (tab SKD, SKB Formasi, Bundling) dengan tampilan otomatis **Harga Khusus Member**.
- [ ] Tambahkan kartu **Keanggotaan Saya** (masa aktif & perpanjangan) di `/profil` dan `/dashboard`.
- [ ] Tambahkan menu Admin untuk mengelola Program, Kategori, Paket Keanggotaan, dan Aturan Diskon Member.
