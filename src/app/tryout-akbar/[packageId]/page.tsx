'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  LogIn,
  Share2,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { shareTryoutInvite, fetchTryoutInviteContext } from '@/lib/tryout-auto-enroll';
import type { Package, PackageSession } from '@/types';

export default function TryoutAkbarInvitePage() {
  const params = useParams();
  const router = useRouter();
  const packageId = params.packageId as string;
  const profile = useAuthStore((state) => state.profile);

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [isEnrolling, setIsEnrolling] = useState(false);

  const { data: inviteCtx, isLoading: isLoadingPkg } = useQuery<{
    pkg: Package;
    sessions: PackageSession[];
  } | null>({
    queryKey: ['public-tryout-akbar', packageId],
    queryFn: () => fetchTryoutInviteContext(packageId),
    enabled: Boolean(packageId),
  });

  const pkg = inviteCtx?.pkg || null;
  const sessions = inviteCtx?.sessions || [];

  const { data: countsData } = useQuery<{
    counts: Record<string, number>;
    sessionCounts?: Record<string, number>;
  }>({
    queryKey: ['kelompok-enrollment-counts'],
    queryFn: async () => {
      const res = await fetch('/api/tryout/kelompok-counts', { cache: 'no-store' });
      if (!res.ok) return { counts: {}, sessionCounts: {} };
      return res.json();
    },
    staleTime: 15000,
  });

  const { data: isAlreadyEnrolled = false } = useQuery<boolean>({
    queryKey: ['public-invite-enrolled', profile?.id, packageId],
    queryFn: async () => {
      if (!profile?.id) return false;
      const { data } = await supabase
        .from('package_enrollments')
        .select('id')
        .eq('user_id', profile.id)
        .eq('package_id', packageId)
        .maybeSingle();
      return Boolean(data);
    },
    enabled: Boolean(profile?.id && packageId),
  });

  const counts = countsData?.counts || {};
  const sessionCounts = countsData?.sessionCounts || {};
  const now = new Date();

  useEffect(() => {
    if (sessions.length === 0 || selectedSessionId) return;
    const firstAvailable = sessions.find((s) => {
      const sCount = sessionCounts[s.id] || 0;
      const sMax = Number(s.max_participants || 0);
      const sFull = sMax > 0 && sCount >= sMax;
      const sEnded = s.end_time ? now > new Date(s.end_time) : false;
      return !sFull && !sEnded;
    });
    if (firstAvailable) {
      setSelectedSessionId(firstAvailable.id);
    }
  }, [sessions, selectedSessionId, sessionCounts]);

  const buildAuthQuery = () => {
    const qs = new URLSearchParams();
    qs.set('tryout', packageId);
    if (selectedSessionId) qs.set('session', selectedSessionId);
    return qs.toString();
  };

  const handleLoggedInEnroll = async () => {
    if (!pkg || isEnrolling) return;
    if (sessions.length > 0 && !selectedSessionId) {
      toast.error('Silakan pilih salah satu sesi jadwal ujian terlebih dahulu.');
      return;
    }

    const isFree =
      !pkg.price ||
      pkg.price <= 0 ||
      pkg.group_access_mode === 'FREE_ALL_USERS';

    if (!isFree) {
      const sessionParam = selectedSessionId
        ? `&checkoutSessionId=${encodeURIComponent(selectedSessionId)}`
        : '';
      router.push(`/profil?tab=paket&checkoutPackageId=${pkg.id}${sessionParam}`);
      return;
    }

    setIsEnrolling(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        router.push(`/login?${buildAuthQuery()}`);
        return;
      }

      const res = await fetch('/api/tryout/enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          packageId: pkg.id,
          sessionId: selectedSessionId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mendaftar Tryout Akbar');
      }

      toast.success('Berhasil terdaftar! Tiket Tryout Akbar Anda sudah aktif.');
      router.push('/tryout?tab=kelompok');
    } catch (err) {
      const error = err as Error;
      toast.error(error.message || 'Gagal mendaftar tryout');
    } finally {
      setIsEnrolling(false);
    }
  };

  if (isLoadingPkg) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
        <p className="text-sm text-muted-foreground mt-3 font-medium">
          Memuat informasi Tryout Akbar...
        </p>
      </div>
    );
  }

  if (!pkg) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center space-y-4">
        <HelpCircle className="h-12 w-12 text-rose-500" />
        <h1 className="text-xl font-extrabold text-foreground">Event Tryout Tidak Ditemukan</h1>
        <p className="text-sm text-muted-foreground max-w-md">
          Tautan undangan Tryout Akbar tidak valid atau paket sudah tidak tersedia.
        </p>
        <Link href="/">
          <Button className="font-bold">Kembali ke Beranda</Button>
        </Link>
      </div>
    );
  }

  const maxQuota = Number(pkg.max_participants || 0);
  const enrolledCount = counts[pkg.id] || 0;
  const isOverallFull = maxQuota > 0 && enrolledCount >= maxQuota;
  const isFreeLabel =
    pkg.group_access_mode === 'FREE_ALL_USERS' || !pkg.price || pkg.price <= 0;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card/85 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/">
            <Logo size={30} />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {profile ? (
              <Link href="/tryout?tab=kelompok">
                <Button size="sm" variant="outline" className="font-bold text-xs">
                  Buka Dashboard Tryout
                </Button>
              </Link>
            ) : (
              <Link href={`/login?${buildAuthQuery()}`}>
                <Button size="sm" variant="outline" className="font-bold text-xs">
                  Masuk
                </Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Card */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <Card className="bg-card border-border rounded-3xl shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#101B33] to-[#182645] text-white p-6 sm:p-8 border-b border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-amber-400 text-slate-950">
                  <Award className="h-3.5 w-3.5" /> Tryout Akbar KelasKuy
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-white/10 text-amber-300 border border-white/15">
                  {isFreeLabel
                    ? 'Gratis (Cukup Daftar Akun)'
                    : `Tiket Rp ${new Intl.NumberFormat('id-ID').format(pkg.price || 0)}`}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    const result = await shareTryoutInvite({
                      packageId: pkg.id,
                      title: pkg.title,
                      sessionId: selectedSessionId || undefined,
                    });
                    if (result === 'copied') {
                      toast.success('Link undangan Tryout Akbar berhasil disalin!');
                    }
                  } catch {
                    toast.error('Gagal membagikan link undangan.');
                  }
                }}
                className="bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold text-xs gap-1.5 rounded-xl"
              >
                <Share2 className="h-3.5 w-3.5" /> Bagikan
              </Button>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">{pkg.title}</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {pkg.description ||
                'Ikuti simulasi Tryout Akbar CAT resmi dan bandingkan peringkat Anda secara nasional bersama peserta lainnya.'}
            </p>
          </div>

          <CardContent className="p-6 sm:p-8 space-y-6">
            {/* Key Specs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl border border-border bg-muted/20">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Durasi</p>
                <p className="text-base font-black text-foreground flex items-center gap-1.5 mt-0.5">
                  <Clock className="h-4 w-4 text-amber-500" /> {pkg.duration_minutes} Menit
                </p>
              </div>
              <div className="p-3.5 rounded-2xl border border-border bg-muted/20">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Jumlah Soal</p>
                <p className="text-base font-black text-foreground flex items-center gap-1.5 mt-0.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" /> {pkg.total_questions} Butir
                </p>
              </div>
              <div className="p-3.5 rounded-2xl border border-border bg-muted/20 col-span-2 sm:col-span-1">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Peserta</p>
                <p className="text-base font-black text-foreground flex items-center gap-1.5 mt-0.5">
                  <Users className="h-4 w-4 text-indigo-500" />
                  {maxQuota > 0 ? `${enrolledCount} / ${maxQuota}` : `${enrolledCount} Terdaftar`}
                </p>
              </div>
            </div>

            {/* Session Picker (Multi-Session) or Single Schedule */}
            {sessions.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-amber-500" /> Pilih Gelombang / Sesi Ujian
                </p>
                <div className="space-y-2.5">
                  {sessions.map((sess) => {
                    const sCount = sessionCounts[sess.id] || 0;
                    const sMax = Number(sess.max_participants || 0);
                    const sFull = sMax > 0 && sCount >= sMax;
                    const sEnded = sess.end_time ? now > new Date(sess.end_time) : false;
                    const isDisabled = sFull || sEnded;
                    const isPicked = selectedSessionId === sess.id;

                    return (
                      <button
                        key={sess.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setSelectedSessionId(sess.id)}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                          isDisabled
                            ? 'opacity-50 cursor-not-allowed bg-muted/30 border-border'
                            : isPicked
                              ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40 cursor-pointer'
                              : 'border-border bg-background hover:border-amber-500/50 cursor-pointer'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-extrabold text-foreground">{sess.name}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {new Date(sess.start_time).toLocaleString('id-ID', {
                              dateStyle: 'full',
                              timeStyle: 'short',
                            })}{' '}
                            —{' '}
                            {new Date(sess.end_time).toLocaleString('id-ID', {
                              timeStyle: 'short',
                            })}{' '}
                            WIB
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-black px-2.5 py-1 rounded-full shrink-0 ${
                            sFull || sEnded
                              ? 'bg-rose-500/15 text-rose-500'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {sEnded
                            ? 'Berakhir'
                            : sFull
                              ? 'Penuh'
                              : sMax > 0
                                ? `Sisa ${Math.max(0, sMax - sCount)}`
                                : 'Tersedia'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : pkg.start_time && pkg.end_time ? (
              <div className="p-4 rounded-2xl border border-border bg-muted/20 text-xs space-y-1">
                <p className="font-extrabold uppercase tracking-wider text-muted-foreground">
                  Jadwal Pelaksanaan
                </p>
                <p className="text-sm font-bold text-foreground">
                  {new Date(pkg.start_time).toLocaleString('id-ID', {
                    dateStyle: 'full',
                    timeStyle: 'short',
                  })}{' '}
                  —{' '}
                  {new Date(pkg.end_time).toLocaleString('id-ID', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}{' '}
                  WIB
                </p>
              </div>
            ) : null}

            {/* Action Buttons */}
            {isAlreadyEnrolled ? (
              <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>Anda sudah terdaftar di Tryout Akbar ini!</span>
                </div>
                <Link href="/tryout?tab=kelompok">
                  <Button className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                    Buka Halaman Tryout <ArrowRight className="h-4 w-4 ml-1.5" />
                  </Button>
                </Link>
              </div>
            ) : profile ? (
              <Button
                type="button"
                disabled={isEnrolling || isOverallFull}
                onClick={handleLoggedInEnroll}
                className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm shadow-lg"
              >
                {isEnrolling ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" /> Memproses Pendaftaran...
                  </>
                ) : isOverallFull ? (
                  'Kuota Peserta Sudah Penuh'
                ) : (
                  <>
                    Daftar Tryout Sekarang <ArrowRight className="h-4 w-4 ml-2" />
                  </>
                )}
              </Button>
            ) : (
              <div className="space-y-3 pt-2">
                <p className="text-xs text-center text-muted-foreground">
                  Buat akun 1 langkah di bawah ini (atau masuk dengan akun yang sudah ada) untuk langsung mengamankan tiket Tryout Akbar Anda.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link href={`/register?${buildAuthQuery()}`} className="w-full">
                    <Button
                      disabled={isOverallFull}
                      className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm shadow-md"
                    >
                      <UserPlus className="h-4 w-4 mr-2" />
                      {isOverallFull ? 'Kuota Penuh' : 'Daftar Akun & Ikut Tryout'}
                    </Button>
                  </Link>
                  <Link href={`/login?${buildAuthQuery()}`} className="w-full">
                    <Button
                      variant="outline"
                      className="w-full h-12 rounded-xl font-bold text-sm border-border"
                    >
                      <LogIn className="h-4 w-4 mr-2" /> Sudah Punya Akun? Masuk
                    </Button>
                  </Link>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
