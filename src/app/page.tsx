import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import {
  BookOpen, GraduationCap, Award, CheckCircle2, ShieldCheck, ArrowRight,
  Users, Trophy, Star, BarChart3, Clock, Zap, Target, TrendingUp,
  FileText, Share2, Crown, BookMarked, Brain, MessageSquare, Lock,
  Briefcase, Wallet, Layers, MapPin, Mail, Phone
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { Logo } from '@/components/logo';
import PromoVoucherDialog from '@/components/PromoVoucherDialog';
import { getActivePublicVouchers, type PublicPromoVoucher } from '@/lib/public-vouchers';
import { getSiteUrl } from '@/lib/site-url';
import type { MembershipPlan, Program } from '@/types';

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
};

export default async function Home() {
  let dbPlans: MembershipPlan[] = [];
  let dbPrograms: Program[] = [];
  let activeVouchers: PublicPromoVoucher[] = [];
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) {
      const supabase = createClient(url, key);
      const [{ data: plansData }, { data: programsData }] = await Promise.all([
        supabase
          .from('membership_plans')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('programs')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
      ]);
      if (plansData && plansData.length > 0) {
        dbPlans = plansData as MembershipPlan[];
      }
      if (programsData && programsData.length > 0) {
        dbPrograms = programsData as Program[];
      }
    }
    activeVouchers = await getActivePublicVouchers(dbPlans);
  } catch {
    // Fallback to default pricing cards when DB isn't reachable at build time
  }
  const features = [
    {
      icon: BookOpen,
      title: 'Materi Belajar Terstruktur',
      description: 'Modul lengkap untuk CPNS/PPPK, Tes Kedinasan, Rekrutmen Perusahaan, dan TPA UTBK-SNBT dengan progress baca dan kuis interaktif per modul.',
      color: 'indigo',
    },
    {
      icon: Target,
      title: 'Simulasi CAT & CBT Resmi',
      description: 'Tryout dengan format ujian komputer standar seleksi resmi, timer otomatis, navigasi soal, penanda ragu-ragu, dan pembahasan lengkap.',
      color: 'sky',
    },
    {
      icon: BarChart3,
      title: 'Penilaian & Passing Grade Otomatis',
      description: 'Kalkulasi skor otomatis pecah per subtes dan kategori (TWK/TIU/TKP, SKB Formasi, TPA, SNBT, hingga Tes Kerja) sesuai bobot tiap program.',
      color: 'emerald',
    },
    {
      icon: Trophy,
      title: 'Papan Peringkat Nasional',
      description: 'Bandingkan pencapaian Anda dengan ribuan peserta lain secara real-time. Lihat posisi ranking dan skor tertinggi di setiap tryout.',
      color: 'amber',
    },
    {
      icon: Brain,
      title: 'Analisis & Rekomendasi Belajar',
      description: 'Analisis cerdas per program dari riwayat tryout untuk merekomendasikan topik dan sub-kategori yang paling perlu diperkuat.',
      color: 'purple',
    },
    {
      icon: FileText,
      title: 'Blog & Tips Lolos Seleksi',
      description: 'Kumpulan artikel, informasi rekrutmen terbaru, strategi belajar, dan trik menjawab soal dari mentor berpengalaman.',
      color: 'rose',
    },
  ];

  const stats = [
    { value: '5.000+', label: 'Bank Soal Terkurasi', sublabel: 'CPNS, Kedinasan, Rekrutmen & SNBT' },
    { value: '100+', label: 'Simulasi Tryout CAT/CBT', sublabel: 'Standar Seleksi Resmi' },
    { value: '10.000+', label: 'Pengguna Aktif', sublabel: 'Pejuang Karier & Kampus Impian' },
    { value: '100%', label: 'Akurat & Real-time', sublabel: 'Analisis Skor & Rekomendasi Belajar' },
  ];

  const examTracks = [
    {
      icon: Crown,
      title: 'CPNS & PPPK',
      subtitle: 'SKD & SKB Formasi',
      desc: 'Persiapan lengkap TWK, TIU, TKP standar BKN serta materi & tryout SKB spesifik sesuai formasi jabatan.',
      badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      iconClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    },
    {
      icon: ShieldCheck,
      title: 'Tes Kedinasan',
      subtitle: 'Sekolah Kedinasan',
      desc: 'Latihan intensif SKD kedinasan dan pemahaman tipe soal seleksi masuk sekolah kedinasan favorit.',
      badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
      iconClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      icon: Briefcase,
      title: 'Rekrutmen Perusahaan',
      subtitle: 'BUMN & Swasta',
      desc: 'Bank soal TKD, tes logika, numerik, verbal, serta psikotes adaptif untuk lolos seleksi kerja & BUMN.',
      badgeClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20',
      iconClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    },
    {
      icon: GraduationCap,
      title: 'TPA & UTBK-SNBT',
      subtitle: 'Perguruan Tinggi & Pascasarjana',
      desc: 'Latihan Penalaran Umum, Pengetahuan Kuantitatif, Literasi, dan Tes Potensi Akademik terstruktur.',
      badgeClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
      iconClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    },
  ];

  interface LandingPlanCard {
    name: string;
    price: string;
    originalPrice?: string;
    discount?: string;
    period?: string;
    description: string;
    features: Array<{ text: string; status: 'checked' | 'locked' }>;
    cta: string;
    highlighted: boolean;
    badge?: string;
  }

  const plans: LandingPlanCard[] = [
    {
      name: 'Trial 3 Hari',
      price: 'Rp 0',
      period: '/ 3 hari pertama',
      description: 'Coba seluruh fitur dan konten lengkap selama 3 hari pertama setelah mendaftar.',
      features: [
        { text: 'Semua materi belajar & kuis evaluasi (3 hari)', status: 'checked' },
        { text: 'Semua bank soal latihan & Drill Mode (3 hari)', status: 'checked' },
        { text: 'Tryout CAT Mandiri & analisis skor (3 hari)', status: 'checked' },
        { text: 'Statistik & rekomendasi belajar dashboard (3 hari)', status: 'checked' },
        { text: 'Setelah 3 hari, akses terkunci hingga upgrade Pro', status: 'locked' },
      ],
      cta: 'Daftar Trial 3 Hari',
      highlighted: false,
    },
    {
      name: 'Pro (Sesuai Paket Pilihan)',
      price: 'Mulai Rp 99.000',
      period: '/ paket',
      description: 'Buka akses penuh sesuai paket yang Anda pilih (CPNS, Kedinasan, Rekrutmen, TPA UTBK-SNBT, atau Bundling).',
      features: [
        { text: 'Akses penuh materi, kuis & drill program yang dibeli', status: 'checked' },
        { text: 'Tryout CAT Mandiri tanpa batas pada paket aktif', status: 'checked' },
        { text: 'Pembahasan soal & analisis performa real-time', status: 'checked' },
        { text: 'Harga khusus member untuk tambah paket lain', status: 'checked' },
        { text: 'Program Afiliasi & penarikan komisi', status: 'checked' },
      ],
      cta: 'Upgrade ke Pro',
      highlighted: true,
    },
  ];

  const dynamicPaidPlans: LandingPlanCard[] = dbPlans.map((p, idx) => {
    const discountPct =
      p.original_price && p.original_price > p.price
        ? Math.round(((p.original_price - p.price) / p.original_price) * 100)
        : 0;
    return {
      name: p.name,
      price: `Rp ${new Intl.NumberFormat('id-ID').format(p.price)}`,
      originalPrice: p.original_price && p.original_price > p.price ? `Rp ${new Intl.NumberFormat('id-ID').format(p.original_price)}` : undefined,
      discount: discountPct > 0 ? `${discountPct}%` : undefined,
      period: p.duration_days ? `/ ${p.duration_days} hari` : '/ selamanya',
      description: p.description || 'Akses penuh materi, latihan soal drill mode, dan tryout CAT.',
      features: (Array.isArray(p.features) ? p.features : []).map((text) => ({ text, status: 'checked' as const })),
      cta: `Pilih ${p.name}`,
      highlighted: idx === 0 || Boolean(p.badge_text),
      badge: p.badge_text || (idx === 0 ? 'Populer' : undefined),
    };
  });

  const displayPlans: LandingPlanCard[] =
    dynamicPaidPlans.length > 0
      ? [
        { ...plans[0], badge: 'Trial 3 Hari' },
        ...dynamicPaidPlans,
      ]
      : plans.map((p) => ({ ...p, badge: p.highlighted ? 'Pro' : 'Trial 3 Hari' }));

  const testimonials = [
    {
      name: 'Rina Sartika',
      role: 'Lolos CPNS Kemenkeu',
      text: 'KelasKuy membantu saya menguasai pola soal SKD & SKB. Simulasi tryoutnya mirip ujian asli dan analisis kelemahan per sub-materinya sangat membantu.',
      rating: 5,
    },
    {
      name: 'Ahmad Fauzi',
      role: 'Lolos Seleksi Kedinasan & BUMN',
      text: 'Enak karena ada Trial 3 hari untuk mencoba semua modul dan Drill Mode terlebih dulu, lalu tinggal lanjut paket Pro sesuai target tes yang saya butuhkan.',
      rating: 5,
    },
    {
      name: 'Dewi Lestari',
      role: 'Pejuang TPA & UTBK-SNBT',
      text: 'Latihan soal per sub-topik dan tingkat kesulitan bikin saya fokus memperbaiki bagian kuantitatif dan penalaran umum. Papan peringkatnya juga memacu semangat!',
      rating: 5,
    },
  ];

  const siteUrl = getSiteUrl();
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'KelasKuy',
        url: siteUrl,
        inLanguage: 'id-ID',
        description:
          'Platform belajar dan simulasi tryout CAT SKD CPNS, PPPK, Tes Kedinasan, Rekrutmen Perusahaan, dan UTBK-SNBT.',
      },
      {
        '@type': 'EducationalOrganization',
        name: 'KelasKuy',
        url: siteUrl,
        logo: `${siteUrl}/logo.png`,
        sameAs: [
          'https://www.youtube.com/channel/UCVidkTCtsuvV0ZPThHOH4tg',
          'https://www.instagram.com/kelas_kuy/',
          'https://t.me/gruppejuanasn',
        ],
      },
    ],
  };

  return (
    <div className="relative min-h-screen bg-white dark:bg-[#0B1324] text-foreground flex flex-col transition-colors duration-300 overflow-hidden">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      {/* Decorative ambient background */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-indigo-500/5 dark:bg-indigo-600/8 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute bottom-1/3 right-1/5 w-[500px] h-[500px] bg-purple-500/5 dark:bg-purple-600/6 rounded-full blur-[150px] pointer-events-none" />

      {/* Header */}
      <header className="border-b border-gray-200 dark:border-white/[0.08] bg-white/85 dark:bg-[#101B33]/90 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Logo />
          <nav className="flex items-center gap-4">
            <ThemeToggle />
            <Link href="/login" className="text-sm font-bold text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white transition-colors hidden sm:block">
              Masuk
            </Link>
            <Link href="/register">
              <Button className="h-9 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-lg shadow-lg shadow-indigo-500/15 transition-all duration-200">
                Daftar Sekarang
              </Button>
            </Link>
          </nav>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* HERO SECTION */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 md:py-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Left Text */}
          <div className="lg:col-span-7 flex flex-col space-y-6 text-center lg:text-left">
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight text-[#101B33] dark:text-white leading-[1.1]">
              Taklukkan Seleksi Impian dengan Simulasi CAT{' '}
              <span className="text-amber-500 dark:text-amber-400">
                KelasKuy
              </span>
            </h1>

            <p className="text-lg text-gray-500 dark:text-slate-400 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
              Platform simulasi tryout CAT/CBT lengkap untuk <strong>CPNS &amp; PPPK (SKD/SKB), Tes Kedinasan, Tes Rekrutmen Perusahaan, hingga TPA UTBK-SNBT</strong>. Nikmati <strong>Trial 3 Hari akses penuh</strong> setelah daftar, lalu lanjutkan paket Pro sesuai target Anda!
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center lg:justify-start pt-2">
              <Link href="/register">
                <Button size="lg" className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-base px-8 h-12 shadow-lg shadow-indigo-500/20 rounded-xl transition-all duration-300 hover:scale-[1.02]">
                  Mulai Trial 3 Hari Gratis <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="outline" className="w-full sm:w-auto border-gray-300 dark:border-white/10 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-white h-12 px-8 rounded-xl font-bold">
                  Masuk Akun
                </Button>
              </Link>
            </div>
          </div>

          {/* Right Card */}
          <div className="lg:col-span-5 relative group">
            {/* Glowing backdrop border effect */}
            <div className="absolute -inset-1 bg-indigo-500/10 rounded-[28px] blur-xl opacity-20 group-hover:opacity-30 transition duration-1000 pointer-events-none" />

            <div className="relative border border-slate-200/60 dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl rounded-[26px] p-6 sm:p-8 shadow-2xl space-y-6">
              <h3 className="font-black text-xl text-gray-900 dark:text-white flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-white/[0.06]">
                <ShieldCheck className="text-emerald-500 dark:text-emerald-400 h-6 w-6 shrink-0" /> Fitur Unggulan
              </h3>

              <div className="space-y-3">
                {[
                  { icon: BookOpen, label: 'Materi + Quiz Interaktif', desc: 'Modul terstruktur per program, kuis evaluasi & tracker progres.', color: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10' },
                  { icon: Award, label: 'CAT & CBT Simulator', desc: 'Simulasi CPNS, Kedinasan, Rekrutmen & TPA SNBT ber-timer.', color: 'text-sky-600 dark:text-sky-400 bg-sky-500/10' },
                  { icon: CheckCircle2, label: 'Penilaian & Passing Grade Otomatis', desc: 'Skor pecah otomatis per kategori & bobot nilai tiap tes.', color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10' },
                  { icon: Brain, label: 'Analisis & Rekomendasi Belajar', desc: 'Deteksi topik lemah & rekomendasi latihan personal per program.', color: 'text-rose-600 dark:text-rose-400 bg-rose-500/10' },
                  { icon: Trophy, label: 'Papan Peringkat', desc: 'Ranking nasional real-time per paket tryout.', color: 'text-amber-600 dark:text-amber-400 bg-amber-500/10' },
                  { icon: Share2, label: 'Program Afiliasi & Tarik Komisi', desc: 'Dapatkan komisi dari transaksi Pro & tarik ke Bank/E-Wallet.', color: 'text-purple-600 dark:text-purple-400 bg-purple-500/10' },
                ].map((item, i) => (
                  <div key={i} className="group/item flex items-start gap-4 p-2.5 rounded-2xl transition-all duration-300 hover:bg-slate-50/50 dark:hover:bg-white/[0.03] hover:translate-x-1.5">
                    <div className={`p-2.5 rounded-xl shrink-0 transition-transform duration-300 group-hover/item:scale-110 ${item.color}`}>
                      <item.icon className="h-5 w-5" />
                    </div>
                    <div className="space-y-0.5">
                      <h4 className="font-bold text-[14px] text-gray-900 dark:text-white transition-colors duration-200 group-hover/item:text-indigo-600 dark:group-hover/item:text-indigo-400">{item.label}</h4>
                      <p className="text-xs text-gray-500 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-16 pt-12 border-t border-gray-200 dark:border-white/[0.06]">
          {stats.map((stat, i) => (
            <div key={i} className="text-center lg:text-left">
              <p className="text-3xl md:text-4xl font-black text-gray-900 dark:text-white">{stat.value}</p>
              <p className="text-sm font-bold text-gray-600 dark:text-slate-300 mt-0.5">{stat.label}</p>
              <p className="text-xs text-gray-400 dark:text-slate-500">{stat.sublabel}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* EXAM TRACKS / CAKUPAN PROGRAM SECTION */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-16 border-t border-gray-100 dark:border-white/[0.04]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30 mb-4">
              <Layers className="h-3.5 w-3.5" /> Cakupan Seleksi Lengkap
            </div>
            <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white tracking-tight">
              Satu Platform untuk{' '}
              <span className="text-amber-500 dark:text-amber-400">Beragam Jalur Seleksi</span>
            </h2>
            <p className="text-gray-500 dark:text-slate-400 mt-3 text-sm sm:text-base">
              Pilih paket belajar sesuai target ujian Anda — mulai dari CPNS &amp; PPPK, Sekolah Kedinasan, Rekrutmen Perusahaan, hingga TPA UTBK-SNBT.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {examTracks.map((track, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-[#1E293B] border border-gray-200 dark:border-white/[0.08] rounded-2xl p-6 flex flex-col justify-between space-y-4 hover:border-indigo-500/30 transition-all duration-300"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className={`p-2.5 rounded-xl w-fit ${track.iconClass}`}>
                      <track.icon className="h-5 w-5" />
                    </div>
                    <span className={`px-2.5 py-0.5 text-[10px] font-bold rounded-full border ${track.badgeClass}`}>
                      {track.subtitle}
                    </span>
                  </div>
                  <h3 className="text-lg font-extrabold text-gray-900 dark:text-white">{track.title}</h3>
                  <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 leading-relaxed">{track.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {dbPrograms.length > 0 && (
            <div className="mt-8 pt-6 border-t border-gray-100 dark:border-white/[0.06] flex flex-wrap items-center justify-center gap-2.5">
              <span className="text-xs font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider mr-1">
                Program Tersedia Saat Ini:
              </span>
              {dbPrograms.map((prog) => (
                <span
                  key={prog.id}
                  className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                >
                  {prog.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* FEATURES SECTION */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-20 border-t border-gray-100 dark:border-white/[0.04] bg-gray-50/50 dark:bg-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30 mb-4">
              <Zap className="h-3.5 w-3.5" /> Fitur Lengkap
            </div>
            <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white tracking-tight">
              Semua yang Anda Butuhkan untuk{' '}
              <span className="text-amber-500 dark:text-amber-400">Lolos Seleksi</span>
            </h2>
            <p className="text-gray-500 dark:text-slate-400 mt-3 text-sm sm:text-base">
              Dari modul materi, latihan drill bertingkat, hingga simulasi CAT/CBT — KelasKuy menyediakan ekosistem persiapan seleksi yang terintegrasi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map((feature, i) => {
              const colorMap: Record<string, string> = {
                indigo: 'border-indigo-500/10 dark:border-indigo-500/20',
                sky: 'border-sky-500/10 dark:border-sky-500/20',
                emerald: 'border-emerald-500/10 dark:border-emerald-500/20',
                amber: 'border-amber-500/10 dark:border-amber-500/20',
                purple: 'border-purple-500/10 dark:border-purple-500/20',
                rose: 'border-rose-500/10 dark:border-rose-500/20',
              };
              const iconColorMap: Record<string, string> = {
                indigo: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
                sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
                emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
                purple: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
                rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
              };
              return (
                <div
                  key={i}
                  className={`bg-slate-50/50 dark:bg-white/[0.02] hover:bg-slate-50 dark:hover:bg-white/[0.03] ${colorMap[feature.color]} border rounded-2xl p-6 hover:scale-[1.02] transition-all duration-300`}
                >
                  <div className={`p-2.5 rounded-xl w-fit ${iconColorMap[feature.color]} mb-4`}>
                    <feature.icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-extrabold text-gray-900 dark:text-white mb-1.5">{feature.title}</h3>
                  <p className="text-sm text-gray-500 dark:text-slate-400 leading-relaxed">{feature.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* HOW IT WORKS */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-20 border-t border-gray-100 dark:border-white/[0.04]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30 mb-4">
              <TrendingUp className="h-3.5 w-3.5" /> Alur Belajar
            </div>
            <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white tracking-tight">
              4 Langkah Menuju{' '}
              <span className="text-amber-500 dark:text-amber-400">Target Kelulusan</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { step: '01', title: 'Daftar & Trial 3 Hari', desc: 'Buat akun dalam hitungan detik dan nikmati akses penuh ke seluruh program serta fitur selama 3 hari pertama.', icon: Users },
              { step: '02', title: 'Pelajari Materi & Drill', desc: 'Kuasai modul belajar terstruktur, kerjakan kuis evaluasi, dan latih soal sesuai tingkat kesulitan.', icon: BookMarked },
              { step: '03', title: 'Ikuti Tryout CAT/CBT', desc: 'Uji kesiapan Anda dengan simulasi tryout ber-timer otomatis, analisis skor, dan papan peringkat nasional.', icon: Clock },
              { step: '04', title: 'Pilih Paket Pro Anda', desc: 'Lanjutkan belajar dengan paket Pro sesuai target (CPNS, Kedinasan, Rekrutmen, atau TPA UTBK-SNBT).', icon: TrendingUp },
            ].map((item, i) => (
              <div key={i} className="relative bg-gray-50 dark:bg-[#1E293B] border border-gray-200 dark:border-white/[0.06] rounded-2xl p-6 text-center hover:border-indigo-500/30 dark:hover:border-indigo-500/20 transition-all duration-300">
                <div className="text-5xl font-black text-gray-100 dark:text-white/[0.04] absolute top-3 right-4">{item.step}</div>
                <div className="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 p-3 rounded-xl w-fit mx-auto mb-4">
                  <item.icon className="h-6 w-6" />
                </div>
                <h3 className="font-extrabold text-gray-900 dark:text-white mb-2">{item.title}</h3>
                <p className="text-sm text-gray-500 dark:text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* PRICING SECTION */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-20 border-t border-gray-100 dark:border-white/[0.04] bg-gray-50/50 dark:bg-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 mb-4">
              <Crown className="h-3.5 w-3.5" /> Paket Harga
            </div>
            <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white tracking-tight">
              Pilih Paket yang{' '}
              <span className="text-amber-500 dark:text-amber-400">Cocok untuk Anda</span>
            </h2>
            <p className="text-gray-500 dark:text-slate-400 mt-3 text-sm sm:text-base">
              Coba semua fitur gratis lewat Trial 3 hari setelah daftar, lalu lanjutkan dengan paket Pro sesuai target seleksi Anda.
            </p>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-2 ${displayPlans.length >= 3 ? 'lg:grid-cols-3 max-w-6xl' : 'max-w-3xl'} gap-6 mx-auto`}>
            {displayPlans.map((plan, i) => (
              <div
                key={i}
                className={`relative rounded-2xl p-7 border transition-all duration-300 flex flex-col justify-between ${plan.highlighted
                  ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-300 dark:border-indigo-500/30 shadow-xl shadow-indigo-500/5'
                  : 'bg-white dark:bg-[#1E293B] border-gray-200 dark:border-white/[0.08]'
                  }`}
              >
                {plan.badge && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest px-4 py-1 rounded-full whitespace-nowrap">
                    {plan.badge}
                  </div>
                )}
                <div>
                  <h3 className="text-xl font-black text-gray-900 dark:text-white">{plan.name}</h3>
                  {plan.originalPrice && (
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-sm text-gray-400 dark:text-slate-500 line-through font-bold">{plan.originalPrice}</span>
                      {plan.discount && (
                        <span className="text-[10px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded-full">Hemat {plan.discount}</span>
                      )}
                    </div>
                  )}
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-4xl font-black text-gray-900 dark:text-white">{plan.price}</span>
                    {plan.period && <span className="text-sm text-gray-500 dark:text-slate-400 font-bold">{plan.period}</span>}
                  </div>
                  <p className="text-sm text-gray-500 dark:text-slate-400 mt-2">{plan.description}</p>
                  <ul className="mt-6 space-y-3">
                    {plan.features.map((f, fi) => (
                      <li
                        key={fi}
                        className={`flex items-start gap-2.5 text-sm ${f.status === 'locked'
                          ? "text-gray-400 dark:text-slate-500 line-through decoration-gray-300 dark:decoration-slate-700"
                          : "text-gray-600 dark:text-slate-300"
                          }`}
                      >
                        {f.status === 'checked' ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-400 mt-0.5 shrink-0" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-gray-400 dark:text-slate-600 mt-0.5 shrink-0" />
                        )}
                        <span>{f.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href="/register" className="block mt-7">
                  <Button className={`w-full h-11 font-extrabold rounded-xl transition-all duration-200 ${plan.highlighted
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/15'
                    : 'bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-white border border-gray-300 dark:border-white/10'
                    }`}>
                    {plan.cta}
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* TESTIMONIALS */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-20 border-t border-gray-100 dark:border-white/[0.04]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30 mb-4">
              <MessageSquare className="h-3.5 w-3.5" /> Testimoni
            </div>
            <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white tracking-tight">
              Cerita Sukses{' '}
              <span className="text-amber-500 dark:text-amber-400">KelasKuy</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {testimonials.map((t, i) => (
              <div key={i} className="bg-gray-50 dark:bg-[#1E293B] border border-gray-200 dark:border-white/[0.06] rounded-2xl p-6 hover:border-indigo-500/30 dark:hover:border-indigo-500/20 transition-all duration-300">
                <div className="flex items-center gap-0.5 mb-4">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={`h-4 w-4 ${s <= t.rating ? 'fill-amber-400 text-amber-400' : 'text-gray-200 dark:text-slate-600'}`} />
                  ))}
                </div>
                <p className="text-sm text-gray-600 dark:text-slate-300 leading-relaxed italic mb-5">&ldquo;{t.text}&rdquo;</p>
                <div>
                  <p className="text-sm font-extrabold text-gray-900 dark:text-white">{t.name}</p>
                  <p className="text-xs text-gray-400 dark:text-slate-500">{t.role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* AFFILIATE SECTION */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-20 border-t border-gray-100 dark:border-white/[0.04]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative bg-indigo-50/50 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-500/15 rounded-3xl p-8 md:p-12 overflow-hidden">
            <div className="absolute top-0 right-0 w-[300px] h-[300px] bg-indigo-500/5 rounded-full blur-[80px] pointer-events-none" />
            <div className="relative grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
              <div className="space-y-5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30">
                  <Share2 className="h-3.5 w-3.5" /> Program Afiliasi
                </div>
                <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white leading-tight">
                  Ajak Teman, Dapatkan{' '}
                  <span className="text-amber-500 dark:text-amber-400">Komisi Setiap Transaksi</span>
                </h2>
                <p className="text-gray-500 dark:text-slate-400 leading-relaxed">
                  Bagikan kode referral unik Anda kepada teman-teman. Setiap teman yang mendaftar dan membeli paket Pro akan memberikan komisi langsung ke saldo yang dapat ditarik ke Bank atau E-Wallet.
                </p>
                <Link href="/register">
                  <Button className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold h-11 px-8 rounded-xl shadow-lg shadow-indigo-500/15 transition-all duration-200">
                    Mulai Sekarang <ArrowRight className="ml-2 h-4.5 w-4.5" />
                  </Button>
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { icon: Users, label: 'Ajak Teman Daftar', value: 'Kode Unik' },
                  { icon: Crown, label: 'Teman Beli Paket', value: 'Paket Pro' },
                  { icon: Zap, label: 'Komisi Otomatis', value: 'Per Transaksi' },
                  { icon: Wallet, label: 'Penarikan Mudah', value: 'Min. Rp 50.000' },
                ].map((item, i) => (
                  <div key={i} className="bg-white/60 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.06] rounded-xl p-4 text-center">
                    <item.icon className="h-6 w-6 text-indigo-600 dark:text-indigo-400 mx-auto mb-2" />
                    <p className="text-xs text-gray-400 dark:text-slate-500 font-bold">{item.label}</p>
                    <p className="text-sm font-extrabold text-gray-900 dark:text-white mt-0.5">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* CTA SECTION */}
      {/* ═══════════════════════════════════════════════════════ */}
      <section className="relative py-20 border-t border-gray-100 dark:border-white/[0.04] bg-gray-50/50 dark:bg-transparent">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-4xl font-black text-[#101B33] dark:text-white tracking-tight mb-4">
            Siap Raih Karier &amp; Kampus Impian?
          </h2>
          <p className="text-gray-500 dark:text-slate-400 mb-8 text-base max-w-lg mx-auto">
            Bergabung dengan ribuan pejuang CPNS, Kedinasan, Rekrutmen Perusahaan, dan UTBK-SNBT di KelasKuy. Mulai Trial 3 hari Anda hari ini!
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/register">
              <Button size="lg" className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-base px-10 h-12 shadow-lg shadow-indigo-500/20 rounded-xl transition-all duration-300">
                Mulai Trial 3 Hari <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </Link>
            <Link href="/login">
              <Button size="lg" variant="outline" className="w-full sm:w-auto border-gray-300 dark:border-white/10 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-white h-12 px-8 rounded-xl font-bold">
                Sudah Punya Akun? Masuk
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-100 dark:border-white/[0.04] py-16 bg-white dark:bg-[#070B12] transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-slate-100 dark:border-white/[0.04]">
            {/* Brand Section */}
            <div className="md:col-span-6 space-y-4">
              <Logo />
              <p className="text-sm text-gray-500 dark:text-slate-400 max-w-sm leading-relaxed">
                Platform simulasi tryout CAT &amp; CBT lengkap di Indonesia untuk CPNS, PPPK, Kedinasan, Rekrutmen Perusahaan, dan TPA UTBK-SNBT.
              </p>
              <div className="space-y-2 text-xs text-gray-500 dark:text-slate-400 max-w-sm leading-relaxed">
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 text-indigo-500 shrink-0 mt-0.5" />
                  <span>Komp. Bumi Panyawangan Jl. Garcinia No.25 Cileunyi Bandung</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-indigo-500 shrink-0" />
                  <a
                    href="mailto:halokelaskuy@gmail.com"
                    className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    halokelaskuy@gmail.com
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-indigo-500 shrink-0" />
                  <a
                    href="https://wa.me/6287825916326"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    0878-2591-6326
                  </a>
                </div>
              </div>
              {/* Social Media Links */}
              <div className="flex items-center gap-3 pt-2">
                <a
                  href="https://t.me/gruppejuanasn"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-full border border-slate-200 dark:border-white/10 hover:border-sky-500 text-slate-500 dark:text-slate-400 hover:text-sky-500 hover:bg-sky-500/5 transition-all duration-300 hover:-translate-y-1 shadow-sm"
                  title="Telegram"
                >
                  <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24">
                    <path d="M12 .5C5.648.5.5 5.648.5 12s5.148 11.5 11.5 11.5 11.5-5.148 11.5-11.5S18.352.5 12 .5zm5.56 7.604l-1.872 8.814c-.14.622-.51.776-1.034.484l-2.854-2.1c-.688.662-1.352 1.34-2.072 2.052-.162.164-.326.314-.492.314-.236 0-.276-.118-.328-.27L7.68 13.92 4.148 12.82c-.768-.24-.784-.768.16-.114l13.82-5.328c.64-.232 1.2.148 1.432.726z" />
                  </svg>
                </a>
                <a
                  href="https://www.instagram.com/kelas_kuy/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-full border border-slate-200 dark:border-white/10 hover:border-rose-500 text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:bg-rose-500/5 transition-all duration-300 hover:-translate-y-1 shadow-sm"
                  title="Instagram"
                >
                  <svg className="h-5 w-5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                  </svg>
                </a>
                <a
                  href="https://www.youtube.com/channel/UCVidkTCtsuvV0ZPThHOH4tg"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-full border border-slate-200 dark:border-white/10 hover:border-red-500 text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-500/5 transition-all duration-300 hover:-translate-y-1 shadow-sm"
                  title="YouTube"
                >
                  <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24">
                    <path d="M23.498 6.163a3.003 3.003 0 0 0-2.11-2.11C19.518 3.545 12 3.545 12 3.545s-7.518 0-9.388.507a3.003 3.003 0 0 0-2.11 2.11C0 8.033 0 12 0 12s0 3.967.502 5.837a3.003 3.003 0 0 0 2.11 2.11c1.87.507 9.388.507 9.388.507s7.518 0 9.388-.507a3.003 3.003 0 0 0 2.11-2.11C24 15.967 24 12 24 12s0-3.967-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                  </svg>
                </a>
              </div>
            </div>

            {/* Links Section */}
            <div className="md:col-span-3 space-y-4">
              <h4 className="font-bold text-sm text-gray-900 dark:text-white uppercase tracking-wider">Halaman</h4>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link href="/blog" className="text-gray-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-semibold">
                    Blog & Tips
                  </Link>
                </li>
                <li>
                  <Link href="/kontak" className="text-gray-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-semibold">
                    Hubungi Kami / Kontak
                  </Link>
                </li>
              </ul>
            </div>

            {/* Legal Section */}
            <div className="md:col-span-3 space-y-4">
              <h4 className="font-bold text-sm text-gray-900 dark:text-white uppercase tracking-wider">Legalitas</h4>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link href="/ketentuan-layanan" className="text-gray-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-semibold">
                    Ketentuan Layanan
                  </Link>
                </li>
                <li>
                  <Link href="/kebijakan-privasi" className="text-gray-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-semibold">
                    Kebijakan Privasi
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Copyright */}
          <div className="pt-8 text-center">
            <p className="text-xs text-gray-400 dark:text-slate-500">
              © {new Date().getFullYear()} KelasKuy. Hak Cipta Dilindungi.
            </p>
          </div>
        </div>
      </footer>

      <PromoVoucherDialog vouchers={activeVouchers} />
    </div>
  );
}
