'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  Loader2,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { ADMIN_WHATSAPP_DISPLAY } from '@/lib/manual-payment';
import { renderBroadcastMessage } from '@/lib/fonnte';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface BroadcastUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  tier: 'PRO' | 'TRIAL' | 'EXPIRED';
  active_plan_label: string;
  raw_whatsapp: string | null;
  whatsapp: string | null;
  created_at: string;
}

interface BroadcastHistoryItem {
  id: string;
  title: string;
  message: string;
  target_filter: string;
  total_targets: number;
  sent_count: number;
  failed_count: number;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  created_at: string;
}

interface BroadcastApiResponse {
  isConfigured: boolean;
  users: BroadcastUser[];
  history: BroadcastHistoryItem[];
  migrationMissing: boolean;
}

type TierFilter = 'ALL' | 'PRO' | 'TRIAL' | 'EXPIRED';

const QUICK_TEMPLATES = [
  {
    label: 'Promo Voucher',
    title: 'Promo Spesial KelasKuy',
    message:
      'Halo {nama}! 👋\n\nAda promo spesial dari *KelasKuy* untuk Anda! Gunakan kode voucher promo aktif di halaman Paket untuk mendapatkan potongan harga spesial hari ini.\n\nYuk lanjut belajar & tryout sekarang di https://kelaskuy.com/profil?tab=paket',
  },
  {
    label: 'Pengumuman Tryout',
    title: 'Pengumuman Tryout Akbar KelasKuy',
    message:
      'Halo {nama}! 📢\n\nPendaftaran *Tryout Akbar KelasKuy* sudah dibuka! Uji kemampuan Anda dengan soal standar CAT BKN dan lihat peringkat nasional secara real-time.\n\nSegera daftar di https://kelaskuy.com/tryout',
  },
  {
    label: 'Pengingat Trial / Upgrade',
    title: 'Pengingat Belajar KelasKuy',
    message:
      'Halo {nama}! 💪\n\nStatus akun Anda saat ini: *{status}* ({paket}). Jangan lupa luangkan waktu 15–30 menit hari ini untuk mengerjakan latihan soal dan materi di KelasKuy.\n\nSemangat menuju kelulusan! 🚀\nhttps://kelaskuy.com/dashboard',
  },
];

export default function AdminWaBroadcastPage() {
  const router = useRouter();
  const { profile, loading } = useAuthStore();

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [tierFilter, setTierFilter] = useState<TierFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [testPhone, setTestPhone] = useState(ADMIN_WHATSAPP_DISPLAY);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  useEffect(() => {
    if (!loading) {
      if (!profile) {
        toast.error('Harap login terlebih dahulu');
        router.push('/login');
      } else if (profile.role !== 'admin') {
        toast.error('Akses ditolak. Halaman ini hanya untuk Administrator.');
        router.push('/dashboard');
      }
    }
  }, [profile, loading, router]);

  const { data, isLoading, isError, error: queryError, refetch } = useQuery<BroadcastApiResponse>({
    queryKey: ['admin-wa-broadcast'],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Sesi tidak ditemukan');

      const res = await fetch('/api/admin/wa-broadcast', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat data WA Broadcast');
      }
      return json as BroadcastApiResponse;
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const users = data?.users || [];
  const history = data?.history || [];
  const isConfigured = data?.isConfigured ?? false;
  const migrationMissing = data?.migrationMissing ?? false;

  const stats = useMemo(() => {
    let withWa = 0;
    let proWithWa = 0;
    let trialWithWa = 0;
    let expiredWithWa = 0;

    for (const u of users) {
      if (!u.whatsapp) continue;
      withWa += 1;
      if (u.tier === 'PRO') proWithWa += 1;
      else if (u.tier === 'TRIAL') trialWithWa += 1;
      else expiredWithWa += 1;
    }

    return {
      totalUsers: users.length,
      withWa,
      proWithWa,
      trialWithWa,
      expiredWithWa,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (tierFilter !== 'ALL' && u.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.whatsapp || '').includes(q) ||
        (u.raw_whatsapp || '').includes(q)
      );
    });
  }, [users, tierFilter, searchQuery]);

  const selectableFilteredIds = useMemo(
    () => filteredUsers.filter((u) => Boolean(u.whatsapp)).map((u) => u.id),
    [filteredUsers]
  );

  const selectedValidUsers = useMemo(() => {
    const set = new Set(selectedIds);
    return users.filter((u) => set.has(u.id) && Boolean(u.whatsapp));
  }, [users, selectedIds]);

  const previewText = useMemo(() => {
    const sampleUser = selectedValidUsers[0] || users.find((u) => u.whatsapp) || users[0];
    if (!message.trim()) return '';
    return renderBroadcastMessage(message, {
      nama: sampleUser?.full_name || 'Budi Santoso',
      status: sampleUser?.tier || 'TRIAL',
      paket: sampleUser?.active_plan_label || 'Paket SKD CPNS',
    });
  }, [message, selectedValidUsers, users]);

  const toggleUser = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const merged = new Set([...prev, ...selectableFilteredIds]);
      return Array.from(merged);
    });
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const insertVariable = (variable: string) => {
    setMessage((prev) => (prev ? `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${variable}` : variable));
  };

  const handleSendTest = async () => {
    if (!message.trim()) {
      toast.error('Isi pesan terlebih dahulu sebelum mengirim tes.');
      return;
    }
    if (!testPhone.trim()) {
      toast.error('Masukkan nomor WhatsApp tujuan tes.');
      return;
    }

    setIsSendingTest(true);
    const toastId = toast.loading('Mengirim pesan uji coba...');
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Sesi login tidak ditemukan.', { id: toastId });
        return;
      }

      const res = await fetch('/api/admin/wa-broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          message,
          testPhone: testPhone.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mengirim pesan uji coba');
      }

      toast.success(`Pesan tes berhasil dikirim ke ${json.target}!`, { id: toastId });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim tes';
      toast.error(msg, { id: toastId });
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Judul pengumuman / campaign wajib diisi.');
      return;
    }
    if (!message.trim()) {
      toast.error('Isi pesan broadcast wajib diisi.');
      return;
    }
    if (selectedValidUsers.length === 0) {
      toast.error('Pilih minimal 1 penerima yang memiliki nomor WhatsApp.');
      return;
    }

    if (
      !confirm(
        `Kirim WA Broadcast "${title.trim()}" ke ${selectedValidUsers.length} pengguna sekarang?`
      )
    ) {
      return;
    }

    setIsSendingBroadcast(true);
    const toastId = toast.loading(`Mengirim WA Broadcast ke ${selectedValidUsers.length} penerima...`);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Sesi login tidak ditemukan.', { id: toastId });
        return;
      }

      const res = await fetch('/api/admin/wa-broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          targetFilter: tierFilter,
          selectedUserIds: selectedValidUsers.map((u) => u.id),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mengirim WA Broadcast');
      }

      toast.success(
        `Broadcast selesai! Terkirim: ${json.sentCount}, Gagal: ${json.failedCount}.`,
        { id: toastId }
      );
      await refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim broadcast';
      toast.error(msg, { id: toastId });
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  if (loading || !profile || profile.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] py-12">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600 dark:text-indigo-400" />
        <p className="text-muted-foreground mt-4 text-sm font-medium">Memverifikasi hak akses...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Panel Admin
          </Link>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <Megaphone className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
            WhatsApp Broadcast
          </h1>
          <p className="text-muted-foreground text-sm">
            Kirim pengumuman, info tryout, dan promo voucher secara otomatis ke nomor WhatsApp pengguna terdaftar melalui Fonnte API.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => refetch()}
          disabled={isLoading}
          className="font-bold border-border h-10 px-4 rounded-xl self-start md:self-auto"
        >
          <RefreshCw className={cn('h-4 w-4 mr-2', isLoading && 'animate-spin')} />
          Muat Ulang
        </Button>
      </div>

      {/* Config / Migration Alerts */}
      {!isLoading && !isConfigured && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex items-start gap-3 text-xs sm:text-sm">
          <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-extrabold text-foreground">FONNTE_TOKEN Belum Dikonfigurasi</p>
            <p className="text-muted-foreground leading-relaxed">
              Untuk mengirim pesan otomatis, buat perangkat di{' '}
              <a
                href="https://fonnte.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 dark:text-indigo-400 underline font-semibold"
              >
                fonnte.com
              </a>
              , hubungkan WhatsApp Anda, lalu tambahkan environment variable{' '}
              <code className="px-1.5 py-0.5 rounded bg-muted font-mono text-foreground">FONNTE_TOKEN=token_anda</code> di{' '}
              <code className="px-1.5 py-0.5 rounded bg-muted font-mono text-foreground">.env.local</code> dan hosting (Vercel).
            </p>
          </div>
        </div>
      )}

      {!isLoading && migrationMissing && (
        <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 flex items-start gap-3 text-xs">
          <AlertTriangle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-foreground">Tabel Riwayat Broadcast Belum Dibuat</p>
            <p className="text-muted-foreground">
              Jalankan file migrasi <code className="font-mono">src/lib/migrations/add_wa_broadcasts.sql</code> di Supabase SQL Editor sebelum mengirim broadcast.
            </p>
          </div>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Kontak WA Siap Kirim</p>
              <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {stats.withWa}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">dari {stats.totalUsers} user</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <MessageCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Member PRO (WA)</p>
              <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {stats.proWithWa}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Akun berlangganan</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Trial / Non-PRO (WA)</p>
              <h3 className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
                {stats.trialWithWa + stats.expiredWithWa}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Trial {stats.trialWithWa} • Expired {stats.expiredWithWa}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Target Dipilih</p>
              <h3 className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {selectedValidUsers.length}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Penerima siap dikirim</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Send className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Composer & Recipient Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Composer */}
        <Card className="lg:col-span-6 bg-card border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg font-bold">1. Tulis Pesan Broadcast</CardTitle>
            <CardDescription>
              Gunakan template cepat atau tulis pesan sendiri dengan variabel personalisasi.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSendBroadcast} className="space-y-4">
              {/* Quick Templates */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-muted-foreground">Template Cepat</Label>
                <div className="flex flex-wrap gap-2">
                  {QUICK_TEMPLATES.map((tpl) => (
                    <Button
                      key={tpl.label}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setTitle(tpl.title);
                        setMessage(tpl.message);
                      }}
                      className="text-xs font-bold border-border rounded-lg h-8"
                    >
                      {tpl.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="broadcastTitle" className="text-xs font-bold uppercase text-muted-foreground">
                  Judul Pengumuman / Campaign *
                </Label>
                <Input
                  id="broadcastTitle"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Promo Akhir Tahun Diskon 50%"
                  className="h-10 bg-muted/30 border-border"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="broadcastMessage" className="text-xs font-bold uppercase text-muted-foreground">
                    Isi Pesan WhatsApp *
                  </Label>
                  <div className="flex items-center gap-1.5">
                    {['{nama}', '{status}', '{paket}'].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVariable(v)}
                        className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 hover:bg-indigo-500/20 cursor-pointer"
                      >
                        + {v}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  id="broadcastMessage"
                  rows={7}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tulis pengumuman atau promosi di sini..."
                  className="w-full rounded-xl border border-border bg-muted/20 p-3.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                  required
                />
              </div>

              {previewText && (
                <div className="p-3.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] space-y-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Pratinjau Pesan (Contoh Penerima)
                  </p>
                  <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">{previewText}</p>
                </div>
              )}

              {/* Test Send */}
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2">
                <Label htmlFor="testPhone" className="text-[11px] font-bold uppercase text-muted-foreground">
                  Uji Coba Kirim ke 1 Nomor (Opsional)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="testPhone"
                    type="text"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="087825916326"
                    className="h-9 bg-card border-border font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSendingTest || !isConfigured}
                    onClick={handleSendTest}
                    className="h-9 px-4 font-bold border-border shrink-0"
                  >
                    {isSendingTest ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Kirim Tes'}
                  </Button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSendingBroadcast || !isConfigured || selectedValidUsers.length === 0}
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl"
              >
                {isSendingBroadcast ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" /> Mengirim Broadcast...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" /> Kirim Broadcast ({selectedValidUsers.length} Penerima)
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right: Recipient Picker */}
        <Card className="lg:col-span-6 bg-card border-border shadow-sm flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-bold">2. Pilih Target Penerima</CardTitle>
            <CardDescription>
              Filter status akun lalu pilih semua user atau centang user tertentu secara manual.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 flex-1 flex flex-col">
            <div className="flex flex-wrap gap-1.5 bg-muted/50 p-1 rounded-xl border border-border">
              {(
                [
                  { key: 'ALL', label: 'Semua' },
                  { key: 'PRO', label: 'PRO' },
                  { key: 'TRIAL', label: 'Trial' },
                  { key: 'EXPIRED', label: 'Non-PRO' },
                ] as Array<{ key: TierFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTierFilter(tab.key)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    tierFilter === tab.key
                      ? 'bg-card text-foreground shadow-sm border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, email, atau nomor WA..."
                  className="pl-9 h-9 bg-muted/30 border-border text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleSelectAllFiltered}
                disabled={selectableFilteredIds.length === 0}
                className="h-9 text-xs font-bold border-border shrink-0"
              >
                <CheckSquare className="h-3.5 w-3.5 mr-1.5" /> Pilih Semua ({selectableFilteredIds.length})
              </Button>
              {selectedIds.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleClearSelection}
                  className="h-9 text-xs font-bold border-rose-500/30 text-rose-500 shrink-0"
                >
                  <Square className="h-3.5 w-3.5 mr-1.5" /> Reset
                </Button>
              )}
            </div>

            {isError ? (
              <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 text-xs text-rose-500 text-center">
                {queryError instanceof Error ? queryError.message : 'Gagal memuat data user'}
              </div>
            ) : isLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
              </div>
            ) : (
              <div className="border border-border rounded-xl overflow-y-auto max-h-[430px] divide-y divide-border">
                {filteredUsers.length === 0 ? (
                  <p className="text-center text-xs text-muted-foreground py-10">
                    Tidak ada user pada filter ini.
                  </p>
                ) : (
                  filteredUsers.map((u) => {
                    const hasWa = Boolean(u.whatsapp);
                    const checked = selectedIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={cn(
                          'p-3 flex items-center justify-between gap-3 text-xs transition-colors',
                          hasWa ? 'cursor-pointer hover:bg-muted/20' : 'opacity-55 cursor-not-allowed bg-muted/10',
                          checked && 'bg-indigo-500/[0.06]'
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            disabled={!hasWa}
                            checked={checked}
                            onChange={() => toggleUser(u.id)}
                            className="h-4 w-4 rounded border-border text-indigo-600 cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{u.full_name}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {u.whatsapp ? `+${u.whatsapp}` : 'Belum isi nomor WA'} • {u.email}
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            'px-2 py-0.5 text-[10px] font-extrabold rounded-full border shrink-0 uppercase',
                            u.tier === 'PRO'
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                              : u.tier === 'TRIAL'
                              ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30'
                              : 'bg-muted text-muted-foreground border-border'
                          )}
                        >
                          {u.tier === 'EXPIRED' ? 'NON-PRO' : u.tier}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Broadcast History */}
      <Card className="bg-card border-border shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-bold">Riwayat Broadcast</CardTitle>
          <CardDescription>Catatan 20 pengiriman WA Broadcast terakhir.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">
              Belum ada riwayat WA Broadcast yang dikirim.
            </p>
          ) : (
            <div className="border border-border rounded-xl overflow-hidden divide-y divide-border">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-foreground">{item.title}</span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full border',
                          item.status === 'COMPLETED'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                            : item.status === 'FAILED'
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                        )}
                      >
                        {item.status === 'COMPLETED' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : item.status === 'FAILED' ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        {item.status}
                      </span>
                    </div>
                    <p className="text-muted-foreground line-clamp-2">{item.message}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(item.created_at).toLocaleString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      WIB
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 font-bold">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Terkirim: {item.sent_count}/{item.total_targets}
                    </span>
                    {item.failed_count > 0 && (
                      <span className="text-rose-500">Gagal: {item.failed_count}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
