'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  Clock,
  Flame,
  HelpCircle,
  Loader2,
  Search,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';

import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Package } from '@/types';

type StudyPeriod = 'all' | 'month' | 'week';

interface StudyLeaderboardEntry {
  rank: number;
  user_id: string;
  full_name: string;
  province: string | null;
  regency: string | null;
  total_seconds: number;
  total_sessions: number;
  breakdown: {
    MATERI: number;
    LATIHAN: number;
    TRYOUT: number;
  };
  last_study_at: string | null;
}

interface StudyLeaderboardResponse {
  period: StudyPeriod;
  stats: {
    totalLearners: number;
    totalSecondsAll: number;
    highestSeconds: number;
    averageSeconds: number;
  };
  entries: StudyLeaderboardEntry[];
}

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

function formatRegion(province?: string | null, regency?: string | null): string {
  if (province && regency) return `${province} - ${regency}`;
  return province || regency || 'Indonesia';
}

export default function LeaderboardHubPage() {
  const { profile } = useAuthStore();
  const [period, setPeriod] = useState<StudyPeriod>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tryoutFilter, setTryoutFilter] = useState<'ALL' | 'MANDIRI' | 'KELOMPOK'>('ALL');
  const [tryoutSearch, setTryoutSearch] = useState('');

  const { data: studyData, isLoading: isStudyLoading } = useQuery<StudyLeaderboardResponse>({
    queryKey: ['leaderboard-study', period],
    queryFn: async () => {
      const res = await fetch(`/api/leaderboard/study?period=${period}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat leaderboard belajar');
      }
      return json as StudyLeaderboardResponse;
    },
  });

  const { data: tryoutPackages = [], isLoading: isPackagesLoading } = useQuery<Package[]>({
    queryKey: ['leaderboard-tryout-packages'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('packages')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as Package[];
    },
  });

  const studyEntries = studyData?.entries || [];
  const studyStats = studyData?.stats || {
    totalLearners: 0,
    totalSecondsAll: 0,
    highestSeconds: 0,
    averageSeconds: 0,
  };

  const myStudyEntry = useMemo(
    () => (profile ? studyEntries.find((e) => e.user_id === profile.id) || null : null),
    [studyEntries, profile]
  );

  const filteredStudyEntries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return studyEntries;
    return studyEntries.filter(
      (e) =>
        e.full_name.toLowerCase().includes(q) ||
        (e.province || '').toLowerCase().includes(q) ||
        (e.regency || '').toLowerCase().includes(q)
    );
  }, [studyEntries, searchQuery]);

  const filteredPackages = useMemo(() => {
    const q = tryoutSearch.toLowerCase().trim();
    return tryoutPackages.filter((pkg) => {
      const cat = pkg.category || 'MANDIRI';
      if (tryoutFilter !== 'ALL' && cat !== tryoutFilter) return false;
      if (!q) return true;
      return (
        pkg.title.toLowerCase().includes(q) ||
        (pkg.description || '').toLowerCase().includes(q)
      );
    });
  }, [tryoutPackages, tryoutFilter, tryoutSearch]);

  const top3Study = studyEntries.slice(0, 3);

  return (
    <div className="space-y-8 pb-12">
      {/* Page Header */}
      <div className="space-y-2 border-b border-border pb-6">
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs uppercase tracking-widest">
          <Trophy className="h-4 w-4" /> Papan Peringkat Nasional
        </div>
        <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Leaderboard KelasKuy</h1>
        <p className="text-muted-foreground text-sm">
          Lihat peringkat peserta dengan durasi belajar terlama serta hasil nilai tertinggi di setiap paket Tryout Mandiri maupun Kelompok.
        </p>
      </div>

      <Tabs defaultValue="study" className="space-y-6">
        <TabsList className="bg-muted p-1 rounded-xl border border-border h-auto">
          <TabsTrigger value="study" className="rounded-lg px-4 py-2 text-xs sm:text-sm font-bold gap-2">
            <Flame className="h-4 w-4 text-emerald-500" />
            Belajar Paling Lama
          </TabsTrigger>
          <TabsTrigger value="tryout" className="rounded-lg px-4 py-2 text-xs sm:text-sm font-bold gap-2">
            <Award className="h-4 w-4 text-indigo-500" />
            Peringkat Tryout
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: STUDY HOURS LEADERBOARD */}
        <TabsContent value="study" className="space-y-6 outline-none">
          {/* Period Filter & My Rank */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-1.5 bg-muted/60 p-1 rounded-xl border border-border w-fit">
              {(
                [
                  { key: 'all', label: 'Semua Waktu' },
                  { key: 'month', label: 'Bulan Ini' },
                  { key: 'week', label: '7 Hari Terakhir' },
                ] as Array<{ key: StudyPeriod; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPeriod(tab.key)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    period === tab.key
                      ? 'bg-card text-foreground shadow-sm border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {myStudyEntry && (
              <div className="px-4 py-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-xs font-bold text-foreground flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500 shrink-0" />
                <span>
                  Peringkat Anda: <strong className="text-indigo-600 dark:text-indigo-400">#{myStudyEntry.rank}</strong> ({formatDuration(myStudyEntry.total_seconds)})
                </span>
              </div>
            )}
          </div>

          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-4.5 flex items-center gap-3">
                <div className="h-10.5 w-10.5 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-2xl flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Peserta Aktif</p>
                  <h4 className="text-lg font-extrabold text-foreground">{studyStats.totalLearners} Orang</h4>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-4.5 flex items-center gap-3">
                <div className="h-10.5 w-10.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center shrink-0">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Durasi Tertinggi</p>
                  <h4 className="text-lg font-extrabold text-foreground">{formatDuration(studyStats.highestSeconds)}</h4>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-4.5 flex items-center gap-3">
                <div className="h-10.5 w-10.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center shrink-0">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Rata-Rata Belajar</p>
                  <h4 className="text-lg font-extrabold text-foreground">{formatDuration(studyStats.averageSeconds)}</h4>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-4.5 flex items-center gap-3">
                <div className="h-10.5 w-10.5 bg-sky-500/10 text-sky-600 dark:text-sky-400 rounded-2xl flex items-center justify-center shrink-0">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Total Akumulasi</p>
                  <h4 className="text-lg font-extrabold text-foreground">{formatDuration(studyStats.totalSecondsAll)}</h4>
                </div>
              </CardContent>
            </Card>
          </div>

          {isStudyLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : studyEntries.length === 0 ? (
            <Card className="border border-dashed border-border py-14 text-center">
              <Clock className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
              <h3 className="font-bold text-foreground">Belum Ada Catatan Belajar</h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Sesi belajar minimal 1 menit di Materi, Latihan, atau Tryout akan otomatis tercatat di leaderboard ini.
              </p>
            </Card>
          ) : (
            <>
              {/* Podium Top 3 */}
              <div className="flex flex-col md:flex-row gap-6 justify-center items-end py-6 max-w-3xl mx-auto">
                {top3Study[1] && (
                  <div className="order-2 md:order-1 flex-1 w-full flex flex-col items-center">
                    <div className="h-10 w-10 rounded-full bg-slate-300 dark:bg-slate-700 border border-slate-400 flex items-center justify-center font-bold text-slate-800 dark:text-slate-100 text-sm z-10">
                      2
                    </div>
                    <Card className="w-full bg-card border-slate-400/40 bg-gradient-to-b from-slate-500/[0.04] to-transparent mt-[-16px] text-center pt-7 pb-5 px-4 flex flex-col justify-between h-44 rounded-2xl">
                      <div>
                        <h4 className="font-extrabold text-foreground truncate text-sm">{top3Study[1].full_name}</h4>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {formatRegion(top3Study[1].province, top3Study[1].regency)}
                        </p>
                      </div>
                      <div>
                        <span className="text-2xl font-black text-slate-500">
                          {formatDuration(top3Study[1].total_seconds)}
                        </span>
                        <span className="text-[10px] text-muted-foreground block mt-1">
                          {top3Study[1].total_sessions} sesi belajar
                        </span>
                      </div>
                      <div className="text-[10px] font-black text-slate-500">🥈 PERINGKAT 2</div>
                    </Card>
                  </div>
                )}

                {top3Study[0] && (
                  <div className="order-1 md:order-2 flex-1 w-full flex flex-col items-center scale-105">
                    <div className="h-12 w-12 rounded-full bg-amber-400 border-2 border-amber-300 flex items-center justify-center font-black text-amber-950 text-base shadow-[0_0_15px_rgba(245,158,11,0.4)] z-10">
                      👑
                    </div>
                    <Card className="w-full bg-card border-amber-400 bg-gradient-to-b from-amber-500/[0.06] to-transparent mt-[-20px] text-center pt-9 pb-6 px-4 flex flex-col justify-between h-50 rounded-2xl">
                      <div>
                        <h4 className="font-black text-foreground truncate text-sm">{top3Study[0].full_name}</h4>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {formatRegion(top3Study[0].province, top3Study[0].regency)}
                        </p>
                      </div>
                      <div>
                        <span className="text-3xl font-black text-amber-500">
                          {formatDuration(top3Study[0].total_seconds)}
                        </span>
                        <span className="text-[10px] text-muted-foreground block mt-1">
                          {top3Study[0].total_sessions} sesi belajar
                        </span>
                      </div>
                      <div className="text-[10px] font-black text-amber-600">🏆 JUARA BELAJAR</div>
                    </Card>
                  </div>
                )}

                {top3Study[2] && (
                  <div className="order-3 flex-1 w-full flex flex-col items-center">
                    <div className="h-10 w-10 rounded-full bg-amber-700/20 border border-amber-800/40 flex items-center justify-center font-bold text-amber-800 dark:text-amber-500 text-sm z-10">
                      3
                    </div>
                    <Card className="w-full bg-card border-amber-800/40 bg-gradient-to-b from-amber-700/[0.04] to-transparent mt-[-16px] text-center pt-7 pb-5 px-4 flex flex-col justify-between h-44 rounded-2xl">
                      <div>
                        <h4 className="font-bold text-foreground truncate text-sm">{top3Study[2].full_name}</h4>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {formatRegion(top3Study[2].province, top3Study[2].regency)}
                        </p>
                      </div>
                      <div>
                        <span className="text-2xl font-black text-amber-700">
                          {formatDuration(top3Study[2].total_seconds)}
                        </span>
                        <span className="text-[10px] text-muted-foreground block mt-1">
                          {top3Study[2].total_sessions} sesi belajar
                        </span>
                      </div>
                      <div className="text-[10px] font-black text-amber-700">🥉 PERINGKAT 3</div>
                    </Card>
                  </div>
                )}
              </div>

              {/* Study Leaderboard Table */}
              <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg font-bold">Peringkat Belajar Terlama</CardTitle>
                  <CardDescription>
                    Akumulasi durasi belajar peserta dari membaca materi, latihan soal, dan mengerjakan tryout.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="relative max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="text"
                      placeholder="Cari nama atau daerah peserta..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 h-10 bg-muted/30 border-border text-sm rounded-xl"
                    />
                  </div>

                  <div className="overflow-x-auto border border-border rounded-2xl">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-muted text-muted-foreground uppercase font-black text-[10px] tracking-wider border-b border-border/80">
                        <tr>
                          <th className="p-4 text-center w-20">Peringkat</th>
                          <th className="p-4">Nama Peserta</th>
                          <th className="p-4 text-center">Materi</th>
                          <th className="p-4 text-center">Latihan</th>
                          <th className="p-4 text-center">Tryout</th>
                          <th className="p-4 text-center">Sesi</th>
                          <th className="p-4 text-center">Total Belajar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {filteredStudyEntries.length > 0 ? (
                          filteredStudyEntries.map((entry) => {
                            const isCurrentUser = profile && entry.user_id === profile.id;
                            return (
                              <tr
                                key={entry.user_id}
                                className={cn(
                                  'transition-colors',
                                  isCurrentUser
                                    ? 'bg-indigo-500/5 hover:bg-indigo-500/10 dark:bg-indigo-500/10 font-semibold border-l-4 border-l-indigo-600'
                                    : 'hover:bg-muted/40 bg-card'
                                )}
                              >
                                <td className="p-4 text-center font-bold">
                                  {entry.rank === 1 ? (
                                    <span className="text-xl">🥇</span>
                                  ) : entry.rank === 2 ? (
                                    <span className="text-xl">🥈</span>
                                  ) : entry.rank === 3 ? (
                                    <span className="text-xl">🥉</span>
                                  ) : (
                                    <span className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground font-black">
                                      {entry.rank}
                                    </span>
                                  )}
                                </td>
                                <td className="p-4">
                                  <div className="flex flex-col min-w-0">
                                    <span className="font-bold text-foreground truncate text-sm">
                                      {entry.full_name}
                                      {isCurrentUser && (
                                        <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold">
                                          Anda
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground truncate">
                                      {formatRegion(entry.province, entry.regency)}
                                    </span>
                                  </div>
                                </td>
                                <td className="p-4 text-center text-xs font-semibold text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <BookOpen className="h-3 w-3 text-indigo-500" />
                                    {formatDuration(entry.breakdown.MATERI)}
                                  </span>
                                </td>
                                <td className="p-4 text-center text-xs font-semibold text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <HelpCircle className="h-3 w-3 text-amber-500" />
                                    {formatDuration(entry.breakdown.LATIHAN)}
                                  </span>
                                </td>
                                <td className="p-4 text-center text-xs font-semibold text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <Award className="h-3 w-3 text-rose-500" />
                                    {formatDuration(entry.breakdown.TRYOUT)}
                                  </span>
                                </td>
                                <td className="p-4 text-center text-xs font-bold text-muted-foreground">
                                  {entry.total_sessions}x
                                </td>
                                <td className="p-4 text-center font-black text-emerald-600 dark:text-emerald-400">
                                  {formatDuration(entry.total_seconds)}
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={7} className="p-8 text-center text-sm text-muted-foreground">
                              Tidak ditemukan peserta yang cocok dengan pencarian Anda.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* TAB 2: TRYOUT LEADERBOARD DIRECTORY */}
        <TabsContent value="tryout" className="space-y-6 outline-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5 bg-muted/60 p-1 rounded-xl border border-border w-fit">
              {(
                [
                  { key: 'ALL', label: 'Semua Paket' },
                  { key: 'MANDIRI', label: 'Tryout Mandiri' },
                  { key: 'KELOMPOK', label: 'Tryout Kelompok' },
                ] as Array<{ key: 'ALL' | 'MANDIRI' | 'KELOMPOK'; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTryoutFilter(tab.key)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    tryoutFilter === tab.key
                      ? 'bg-card text-foreground shadow-sm border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Cari paket tryout..."
                value={tryoutSearch}
                onChange={(e) => setTryoutSearch(e.target.value)}
                className="pl-9 h-10 bg-muted/30 border-border text-sm rounded-xl"
              />
            </div>
          </div>

          {isPackagesLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : filteredPackages.length === 0 ? (
            <Card className="border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
              Tidak ada paket tryout yang cocok.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPackages.map((pkg) => {
                const isKelompok = pkg.category === 'KELOMPOK';
                return (
                  <Card
                    key={pkg.id}
                    className="bg-card border-border hover:border-indigo-500/40 transition-all rounded-2xl flex flex-col justify-between"
                  >
                    <CardHeader className="space-y-2 pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'px-2.5 py-0.5 text-[10px] font-extrabold rounded-full border uppercase',
                            isKelompok
                              ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          )}
                        >
                          {isKelompok ? 'Tryout Kelompok' : 'Tryout Mandiri'}
                        </span>
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          {pkg.total_questions} Soal • {pkg.duration_minutes} mnt
                        </span>
                      </div>
                      <CardTitle className="text-base font-extrabold text-foreground line-clamp-2">
                        {pkg.title}
                      </CardTitle>
                      {pkg.description && (
                        <CardDescription className="text-xs line-clamp-2">
                          {pkg.description}
                        </CardDescription>
                      )}
                    </CardHeader>
                    <CardContent className="pt-0">
                      <Link href={`/tryout/${pkg.id}/leaderboard`}>
                        <Button className="w-full h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl gap-2">
                          <Trophy className="h-4 w-4" /> Lihat Papan Peringkat
                        </Button>
                      </Link>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
