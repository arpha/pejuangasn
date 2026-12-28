'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  Clock,
  Crown,
  Eye,
  HelpCircle,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Shield,
  Ticket,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface AdminUserMembershipItem {
  id: string;
  plan_id: string;
  plan_name: string;
  status: string;
  starts_at: string;
  expires_at: string | null;
}

interface AdminUserEnrolledPackage {
  id: string;
  package_id: string;
  title: string;
  category: string | null;
}

interface AdminStudyLogItem {
  id: string;
  activity_type: 'MATERI' | 'LATIHAN' | 'TRYOUT' | string;
  title: string | null;
  duration_seconds: number;
  created_at: string;
}

interface AdminTryoutResultItem {
  id: string;
  exam_id: string;
  package_title: string;
  package_category: string | null;
  scoring_mode: string;
  score_twk: number;
  score_tiu: number;
  score_tkp: number;
  score_total: number;
  is_passed: boolean;
  section_scores: Record<
    string,
    {
      category: string;
      label: string;
      score: number;
      max_score: number;
      passing_score: number;
      passed: boolean;
    }
  > | null;
  completed_at: string | null;
}

interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  whatsapp: string | null;
  role: 'user' | 'admin' | string;
  gender: string | null;
  province: string | null;
  regency: string | null;
  address: string | null;
  subscription_status: string;
  tier: 'PRO' | 'TRIAL' | 'EXPIRED';
  trial_ends_at: string | null;
  trial_days_remaining: number;
  active_memberships: AdminUserMembershipItem[];
  expired_memberships: AdminUserMembershipItem[];
  enrolled_packages: AdminUserEnrolledPackage[];
  total_study_seconds: number;
  total_study_sessions: number;
  study_breakdown: {
    MATERI: number;
    LATIHAN: number;
    TRYOUT: number;
  };
  last_study_at: string | null;
  recent_study_logs: AdminStudyLogItem[];
  completed_tryouts: number;
  passed_tryouts: number;
  best_tryout_score: number | null;
  tryout_results: AdminTryoutResultItem[];
  created_at: string;
  last_login_at: string | null;
}

type TierFilter = 'ALL' | 'PRO' | 'TRIAL' | 'EXPIRED';
type SortBy = 'newest' | 'study_desc' | 'name_asc';

function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds || 0));
  if (secs === 0) return '0 mnt';
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours} jam ${minutes} mnt`;
  if (hours > 0) return `${hours} jam`;
  if (minutes > 0) return `${minutes} mnt`;
  return `${secs} dtk`;
}

function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '-';
  return (
    new Date(dateStr).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB'
  );
}

export default function AdminPenggunaPage() {
  const router = useRouter();
  const { profile, loading } = useAuthStore();

  const [tierFilter, setTierFilter] = useState<TierFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);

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

  const {
    data: users = [],
    isLoading,
    isError,
    error: queryError,
    refetch,
  } = useQuery<AdminUserItem[]>({
    queryKey: ['admin-users-full'],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Sesi tidak ditemukan');

      const res = await fetch('/api/admin/users', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat data pengguna');
      }
      return (json.users || []) as AdminUserItem[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const stats = useMemo(() => {
    let proCount = 0;
    let trialCount = 0;
    let expiredCount = 0;
    let totalStudySeconds = 0;

    for (const u of users) {
      if (u.tier === 'PRO') proCount += 1;
      else if (u.tier === 'TRIAL') trialCount += 1;
      else expiredCount += 1;
      totalStudySeconds += u.total_study_seconds || 0;
    }

    return {
      total: users.length,
      proCount,
      trialCount,
      expiredCount,
      totalStudySeconds,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = users.filter((u) => {
      if (tierFilter !== 'ALL' && u.tier !== tierFilter) return false;
      if (!q) return true;

      const activePlanNames = u.active_memberships.map((m) => m.plan_name).join(' ');
      const haystack = [
        u.full_name,
        u.email,
        u.whatsapp,
        u.province,
        u.regency,
        u.address,
        activePlanNames,
        u.id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'study_desc') {
        return (b.total_study_seconds || 0) - (a.total_study_seconds || 0);
      }
      if (sortBy === 'name_asc') {
        return (a.full_name || a.email).localeCompare(b.full_name || b.email, 'id');
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [users, tierFilter, searchQuery, sortBy]);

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
            <Users className="h-7 w-7 text-indigo-600 dark:text-indigo-400" />
            Data Lengkap Pengguna
          </h1>
          <p className="text-muted-foreground text-sm">
            Pantau profil peserta terdaftar, status paket langganan aktif/trial, tiket tryout, dan total jam belajar.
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

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Total Pengguna</p>
              <h3 className="text-2xl font-black text-foreground mt-1">{stats.total}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Akun terdaftar</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-amber-500/30 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Member PRO Aktif</p>
              <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{stats.proCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Berlangganan aktif</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Crown className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-sky-500/30 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Masa Trial</p>
              <h3 className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">{stats.trialCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Non-PRO: {stats.expiredCount}</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <UserCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-emerald-500/30 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Akumulasi Jam Belajar</p>
              <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {formatDuration(stats.totalStudySeconds)}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Seluruh pengguna</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Directory Card */}
      <Card className="bg-card border-border shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-bold">Daftar Pengguna Terdaftar</CardTitle>
          <CardDescription>
            Menampilkan {filteredUsers.length} dari {users.length} pengguna. Klik &ldquo;Detail&rdquo; untuk melihat profil lengkap, daftar paket, dan log sesi belajar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Filters & Search */}
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
            <div className="flex flex-wrap gap-1.5 bg-muted/50 p-1 rounded-xl border border-border">
              {(
                [
                  { key: 'ALL', label: `Semua (${stats.total})` },
                  { key: 'PRO', label: `PRO (${stats.proCount})` },
                  { key: 'TRIAL', label: `Trial (${stats.trialCount})` },
                  { key: 'EXPIRED', label: `Non-PRO (${stats.expiredCount})` },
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

            <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="h-10 rounded-lg border border-border bg-muted/30 px-3 text-xs font-bold text-foreground outline-none"
              >
                <option value="newest">Urutkan: Terbaru Daftar</option>
                <option value="study_desc">Urutkan: Jam Belajar Terbanyak</option>
                <option value="name_asc">Urutkan: Nama A–Z</option>
              </select>

              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, email, WA, kota, paket..."
                  className="pl-9 h-10 bg-muted/30 border-border"
                />
              </div>
            </div>
          </div>

          {isError ? (
            <div className="p-5 rounded-xl border border-rose-500/30 bg-rose-500/5 text-center space-y-2">
              <p className="text-sm font-bold text-rose-500">
                Gagal memuat data pengguna: {queryError instanceof Error ? queryError.message : 'Terjadi kesalahan'}
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Coba Lagi
              </Button>
            </div>
          ) : isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-border rounded-xl text-muted-foreground text-sm">
              Tidak ada pengguna yang cocok dengan filter atau pencarian Anda.
            </div>
          ) : (
            <div className="border border-border rounded-xl overflow-hidden divide-y divide-border">
              {filteredUsers.map((u) => {
                const displayName = u.full_name || 'Tanpa Nama';
                const initial = displayName.charAt(0).toUpperCase();
                const primaryPlan = u.active_memberships[0];

                return (
                  <div
                    key={u.id}
                    className="p-4 sm:p-5 hover:bg-muted/10 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    {/* Left: Profile */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="h-11 w-11 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center font-black text-base shrink-0">
                        {initial}
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-extrabold text-foreground truncate">
                            {displayName}
                          </h3>
                          {u.role === 'admin' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 uppercase">
                              <Shield className="h-2.5 w-2.5" /> Admin
                            </span>
                          )}
                          <span
                            className={cn(
                              'px-2 py-0.5 text-[10px] font-extrabold rounded-full border uppercase',
                              u.tier === 'PRO'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                : u.tier === 'TRIAL'
                                ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30'
                                : 'bg-muted text-muted-foreground border-border'
                            )}
                          >
                            {u.tier === 'PRO'
                              ? 'PRO AKTIF'
                              : u.tier === 'TRIAL'
                              ? `TRIAL (${u.trial_days_remaining}H)`
                              : 'NON-PRO'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1 truncate">
                            <Mail className="h-3.5 w-3.5 shrink-0" /> {u.email}
                          </span>
                          {u.whatsapp && (
                            <span className="flex items-center gap-1">
                              <Phone className="h-3.5 w-3.5 shrink-0" /> {u.whatsapp}
                            </span>
                          )}
                          {(u.regency || u.province) && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 shrink-0" />
                              {[u.regency, u.province].filter(Boolean).join(', ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" /> Daftar: {formatShortDate(u.created_at)}
                          </span>
                          {u.active_memberships.length > 0 ? (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              Paket: {primaryPlan.plan_name}
                              {u.active_memberships.length > 1 && ` (+${u.active_memberships.length - 1} lainnya)`}
                              {primaryPlan.expires_at
                                ? ` • s.d. ${formatShortDate(primaryPlan.expires_at)}`
                                : ' • Selamanya'}
                            </span>
                          ) : u.tier === 'PRO' ? (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              Paket: PRO (Legacy)
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Right: Study Hours & Action */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-border shrink-0">
                      <div className="sm:text-right space-y-0.5">
                        <p className="text-[11px] font-semibold text-muted-foreground flex items-center lg:justify-end gap-1">
                          <Clock className="h-3.5 w-3.5 text-emerald-500" />
                          Jam Belajar ({u.total_study_sessions} sesi)
                        </p>
                        <p className="text-sm sm:text-base font-black text-foreground">
                          {formatDuration(u.total_study_seconds)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Tryout selesai: <strong className="text-foreground">{u.completed_tryouts}</strong>
                          {u.best_tryout_score !== null && (
                            <> • Skor tertinggi: <strong className="text-indigo-600 dark:text-indigo-400">{u.best_tryout_score}</strong></>
                          )}
                        </p>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedUser(u)}
                        className="h-9 px-3.5 font-bold border-border rounded-xl shrink-0"
                      >
                        <Eye className="h-4 w-4 mr-1.5" /> Detail
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* User Full Detail Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="bg-card border border-border rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 sm:p-6 border-b border-border flex items-start justify-between gap-4 bg-muted/20">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-black text-foreground truncate">
                    {selectedUser.full_name || 'Tanpa Nama'}
                  </h2>
                  <span
                    className={cn(
                      'px-2.5 py-0.5 text-[10px] font-extrabold rounded-full border uppercase',
                      selectedUser.tier === 'PRO'
                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                        : selectedUser.tier === 'TRIAL'
                        ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30'
                        : 'bg-muted text-muted-foreground border-border'
                    )}
                  >
                    {selectedUser.tier === 'PRO'
                      ? 'PRO AKTIF'
                      : selectedUser.tier === 'TRIAL'
                      ? `TRIAL (${selectedUser.trial_days_remaining} hari lagi)`
                      : 'NON-PRO'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground font-mono truncate">ID: {selectedUser.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
              {/* 1. Profile Info */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  1. Data Profil
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-muted/20 border border-border rounded-xl p-4">
                  <div>
                    <span className="text-muted-foreground">Email:</span>
                    <p className="font-bold text-foreground mt-0.5">{selectedUser.email}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">No. WhatsApp:</span>
                    <p className="font-bold text-foreground mt-0.5">{selectedUser.whatsapp || '-'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Jenis Kelamin:</span>
                    <p className="font-bold text-foreground mt-0.5">
                      {selectedUser.gender === 'LAKI_LAKI'
                        ? 'Laki-laki'
                        : selectedUser.gender === 'PEREMPUAN'
                        ? 'Perempuan'
                        : '-'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Wilayah (Kota / Provinsi):</span>
                    <p className="font-bold text-foreground mt-0.5">
                      {[selectedUser.regency, selectedUser.province].filter(Boolean).join(', ') || '-'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground">Alamat Lengkap:</span>
                    <p className="font-bold text-foreground mt-0.5">{selectedUser.address || '-'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Tanggal Daftar:</span>
                    <p className="font-bold text-foreground mt-0.5">{formatDateTime(selectedUser.created_at)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Login Terakhir:</span>
                    <p className="font-bold text-foreground mt-0.5">{formatDateTime(selectedUser.last_login_at)}</p>
                  </div>
                </div>
              </div>

              {/* 2. Membership & Packages */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  2. Paket Langganan &amp; Tiket Tryout
                </h3>
                <div className="space-y-3 bg-muted/20 border border-border rounded-xl p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                    <span className="text-muted-foreground">
                      Status DB: <strong className="text-foreground">{selectedUser.subscription_status}</strong>
                    </span>
                    {selectedUser.trial_ends_at && (
                      <span className="text-muted-foreground">
                        Batas Trial: <strong className="text-foreground">{formatDateTime(selectedUser.trial_ends_at)}</strong>
                      </span>
                    )}
                  </div>

                  {selectedUser.active_memberships.length > 0 ? (
                    <div className="space-y-2">
                      <p className="font-bold text-amber-600 dark:text-amber-400">Paket Keanggotaan Aktif:</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedUser.active_memberships.map((m) => (
                          <div
                            key={m.id}
                            className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.05] space-y-0.5"
                          >
                            <p className="font-extrabold text-foreground">{m.plan_name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Mulai: {formatShortDate(m.starts_at)} •{' '}
                              {m.expires_at ? `Berakhir: ${formatShortDate(m.expires_at)}` : 'Selamanya'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Tidak memiliki paket langganan aktif di tabel keanggotaan.</p>
                  )}

                  {selectedUser.expired_memberships.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border/60">
                      <p className="font-bold text-rose-500">Riwayat Paket Berakhir:</p>
                      <div className="flex flex-wrap gap-2">
                        {selectedUser.expired_memberships.map((m) => (
                          <span
                            key={m.id}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold"
                          >
                            {m.plan_name} (Berakhir {formatShortDate(m.expires_at)})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedUser.enrolled_packages.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border/60">
                      <p className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                        <Ticket className="h-3.5 w-3.5" /> Tiket Tryout Dimiliki ({selectedUser.enrolled_packages.length}):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {selectedUser.enrolled_packages.map((ep) => (
                          <span
                            key={ep.id}
                            className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold"
                          >
                            {ep.title}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Study Hours & Logs */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  3. Statistik &amp; Jam Belajar
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
                    <p className="text-muted-foreground">Total Belajar</p>
                    <p className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {formatDuration(selectedUser.total_study_seconds)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{selectedUser.total_study_sessions} sesi</p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <p className="text-muted-foreground flex items-center gap-1">
                      <BookOpen className="h-3 w-3 text-indigo-500" /> Materi
                    </p>
                    <p className="text-base font-black text-foreground mt-0.5">
                      {formatDuration(selectedUser.study_breakdown.MATERI)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <p className="text-muted-foreground flex items-center gap-1">
                      <HelpCircle className="h-3 w-3 text-amber-500" /> Latihan
                    </p>
                    <p className="text-base font-black text-foreground mt-0.5">
                      {formatDuration(selectedUser.study_breakdown.LATIHAN)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <p className="text-muted-foreground flex items-center gap-1">
                      <Award className="h-3 w-3 text-rose-500" /> Tryout
                    </p>
                    <p className="text-base font-black text-foreground mt-0.5">
                      {formatDuration(selectedUser.study_breakdown.TRYOUT)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {selectedUser.completed_tryouts} selesai ({selectedUser.passed_tryouts} lulus)
                    </p>
                  </div>
                </div>

                {selectedUser.recent_study_logs.length > 0 ? (
                  <div className="border border-border rounded-xl overflow-hidden divide-y divide-border text-xs">
                    {selectedUser.recent_study_logs.map((log) => (
                      <div key={log.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-muted border border-border">
                              {log.activity_type}
                            </span>
                            <span className="font-semibold text-foreground truncate">
                              {log.title || 'Aktivitas Belajar'}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {formatDateTime(log.created_at)}
                          </p>
                        </div>
                        <span className="font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                          {formatDuration(log.duration_seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground italic">
                    Belum ada riwayat jam belajar yang tercatat (minimal 1 menit per sesi).
                  </p>
                )}
              </div>
              {/* 4. Tryout Results */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  4. Riwayat Nilai Tryout ({selectedUser.tryout_results.length})
                </h3>
                {selectedUser.tryout_results.length > 0 ? (
                  <div className="space-y-2.5">
                    {selectedUser.tryout_results.map((res) => {
                      const sectionList = res.section_scores ? Object.values(res.section_scores) : [];
                      return (
                        <div
                          key={res.id}
                          className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5 text-xs"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-sm text-foreground truncate">
                                  {res.package_title}
                                </span>
                                {res.package_category && (
                                  <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-muted border border-border text-muted-foreground">
                                    {res.package_category}
                                  </span>
                                )}
                                <span
                                  className={cn(
                                    'px-2 py-0.5 text-[10px] font-extrabold rounded-full border',
                                    res.is_passed
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                  )}
                                >
                                  {res.is_passed ? 'LULUS' : 'TIDAK LULUS'}
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                Selesai: {formatDateTime(res.completed_at)}
                              </p>
                            </div>
                            <div className="sm:text-right shrink-0">
                              <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                                Total Skor
                              </span>
                              <span className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400">
                                {res.score_total}
                              </span>
                            </div>
                          </div>

                          {sectionList.length > 0 ? (
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                              {sectionList.map((sec) => (
                                <div
                                  key={sec.category}
                                  className={cn(
                                    'px-2.5 py-1 rounded-lg border text-[11px] font-bold',
                                    sec.passed
                                      ? 'bg-emerald-500/5 border-emerald-500/20 text-foreground'
                                      : 'bg-rose-500/5 border-rose-500/20 text-foreground'
                                  )}
                                >
                                  <span className="text-muted-foreground mr-1">{sec.label || sec.category}:</span>
                                  <span>{sec.score}</span>
                                  {sec.passing_score > 0 && (
                                    <span className="text-[10px] text-muted-foreground ml-1">
                                      (PG {sec.passing_score})
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                              <span className="px-2.5 py-1 rounded-lg border border-border bg-card text-[11px] font-bold">
                                <span className="text-muted-foreground mr-1">TWK:</span>
                                {res.score_twk}
                              </span>
                              <span className="px-2.5 py-1 rounded-lg border border-border bg-card text-[11px] font-bold">
                                <span className="text-muted-foreground mr-1">TIU:</span>
                                {res.score_tiu}
                              </span>
                              <span className="px-2.5 py-1 rounded-lg border border-border bg-card text-[11px] font-bold">
                                <span className="text-muted-foreground mr-1">TKP:</span>
                                {res.score_tkp}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground italic">
                    Pengguna ini belum menyelesaikan paket tryout apapun.
                  </p>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-border flex justify-end bg-muted/10">
              <Button type="button" variant="outline" onClick={() => setSelectedUser(null)}>
                Tutup
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
