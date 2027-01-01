'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, BellRing, CalendarClock, Play, X } from 'lucide-react';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { formatWIBDateTime, formatWIBTime } from '@/lib/tryout-reminders';
import { Button } from '@/components/ui/button';

interface ReminderItem {
  packageId: string;
  title: string;
  sessionName: string | null;
  startTime: string;
  endTime: string;
  status: 'LIVE' | 'UPCOMING';
}

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours} jam ${minutes} menit`;
  }
  if (minutes > 0) {
    return `${minutes} menit ${seconds} detik`;
  }
  return `${seconds} detik`;
}

export function TryoutReminderBanner() {
  const pathname = usePathname();
  const profile = useAuthStore((state) => state.profile);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [showModal, setShowModal] = useState(false);

  const isExamRoute = pathname.includes('/exam');

  const { data: items = [] } = useQuery<ReminderItem[]>({
    queryKey: ['tryout-inapp-reminders', profile?.id],
    enabled: Boolean(profile?.id) && !isExamRoute,
    staleTime: 30000,
    queryFn: async () => {
      if (!profile?.id) return [];

      const [{ data: enrollments }, { data: attempts }] = await Promise.all([
        supabase
          .from('package_enrollments')
          .select(
            'package_id, session_id, packages(id, title, category, start_time, end_time), package_sessions(id, name, start_time, end_time)'
          )
          .eq('user_id', profile.id),
        supabase
          .from('exam_attempts')
          .select('exam_id')
          .eq('user_id', profile.id),
      ]);

      // Users who already started/exited an exam are considered finished (no resume reminder)
      const attemptedPackageIds = new Set<string>(
        (attempts || []).map((a: { exam_id: string }) => a.exam_id)
      );

      const now = Date.now();
      const window24h = 24 * 60 * 60 * 1000;
      const reminders: ReminderItem[] = [];

      for (const row of enrollments || []) {
        const pkg = Array.isArray(row.packages) ? row.packages[0] : row.packages;
        if (!pkg || pkg.category !== 'KELOMPOK') continue;
        if (attemptedPackageIds.has(pkg.id)) continue;

        const sess = Array.isArray(row.package_sessions)
          ? row.package_sessions[0]
          : row.package_sessions;

        const startIso = sess?.start_time || pkg.start_time;
        const endIso = sess?.end_time || pkg.end_time;
        if (!startIso || !endIso) continue;

        const startMs = new Date(startIso).getTime();
        const endMs = new Date(endIso).getTime();
        if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

        if (now >= startMs && now < endMs) {
          reminders.push({
            packageId: pkg.id,
            title: pkg.title,
            sessionName: sess?.name || null,
            startTime: startIso,
            endTime: endIso,
            status: 'LIVE',
          });
        } else if (startMs > now && startMs - now <= window24h) {
          reminders.push({
            packageId: pkg.id,
            title: pkg.title,
            sessionName: sess?.name || null,
            startTime: startIso,
            endTime: endIso,
            status: 'UPCOMING',
          });
        }
      }

      reminders.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'LIVE' ? -1 : 1;
        return new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
      });

      return reminders;
    },
  });

  useEffect(() => {
    if (items.length === 0 || isExamRoute) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [items.length, isExamRoute]);

  const activeItem = useMemo(() => {
    return items.find((item) => {
      if (item.status === 'LIVE') return true;
      return !dismissedIds.includes(item.packageId);
    });
  }, [items, dismissedIds]);

  useEffect(() => {
    if (!activeItem || isExamRoute || typeof window === 'undefined') return;
    const startMs = new Date(activeItem.startTime).getTime();
    const isUrgent = activeItem.status === 'LIVE' || startMs - Date.now() <= 2 * 60 * 60 * 1000;
    if (!isUrgent) return;

    const storageKey = `tryout_modal_seen_${activeItem.packageId}_${activeItem.status}`;
    if (!sessionStorage.getItem(storageKey)) {
      sessionStorage.setItem(storageKey, '1');
      setShowModal(true);
    }
  }, [activeItem, isExamRoute]);

  if (isExamRoute || !activeItem) return null;

  const isLive = activeItem.status === 'LIVE';
  const targetMs = isLive
    ? new Date(activeItem.endTime).getTime()
    : new Date(activeItem.startTime).getTime();
  const diffMs = Math.max(0, targetMs - nowMs);
  const scheduleWib = `${formatWIBDateTime(activeItem.startTime)} – ${formatWIBTime(activeItem.endTime)}`;

  return (
    <>
      {/* Top Reminder Banner */}
      <div
        className={`mb-6 rounded-2xl border p-4 sm:p-5 shadow-sm transition-all ${
          isLive
            ? 'bg-rose-500/10 border-rose-500/30 text-foreground'
            : 'bg-amber-500/10 border-amber-500/30 text-foreground'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`p-2.5 rounded-xl shrink-0 ${
                isLive
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              {isLive ? <BellRing className="h-5 w-5" /> : <AlarmClock className="h-5 w-5" />}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    isLive
                      ? 'bg-rose-500 text-white'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {isLive ? 'Sedang Berlangsung' : 'Segera Dimulai'}
                </span>
                {activeItem.sessionName && (
                  <span className="text-xs font-bold text-muted-foreground">
                    • {activeItem.sessionName}
                  </span>
                )}
              </div>
              <p className="text-sm sm:text-base font-extrabold text-foreground">
                {isLive
                  ? `Tryout Akbar "${activeItem.title}" sudah dibuka! Segera masuk dan mulai kerjakan.`
                  : `Jangan lupa! Tryout Akbar "${activeItem.title}" dimulai dalam ${formatCountdown(diffMs)}.`}
              </p>
              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5" /> {scheduleWib}
                </span>
                {isLive && (
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    • Sisa waktu akses: {formatCountdown(diffMs)}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link href={isLive ? `/tryout/${activeItem.packageId}/exam` : '/tryout?tab=kelompok'}>
              <Button
                className={`font-bold rounded-xl h-10 px-4 gap-2 ${
                  isLive
                    ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-500/20'
                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                }`}
              >
                {isLive ? (
                  <>
                    <Play className="h-4 w-4 fill-current" /> Mulai Ujian Sekarang
                  </>
                ) : (
                  <>
                    Lihat Jadwal Tryout <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </Link>
            {!isLive && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup pengingat"
                onClick={() => setDismissedIds((prev) => [...prev, activeItem.packageId])}
                className="h-10 w-10 rounded-xl text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Once-per-session Pop-up Reminder Modal for LIVE or < 2h upcoming */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`p-3 rounded-2xl ${
                    isLive ? 'bg-rose-500/15 text-rose-500' : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  <BellRing className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                    {isLive ? 'Tryout Akbar Sedang Dibuka' : 'Pengingat Jadwal Tryout'}
                  </p>
                  <h3 className="text-lg font-black text-foreground leading-snug">
                    {activeItem.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-muted/40 border border-border p-4 space-y-1.5 text-sm">
              {activeItem.sessionName && (
                <p className="font-bold text-foreground">Sesi: {activeItem.sessionName}</p>
              )}
              <p className="text-muted-foreground text-xs">Jadwal: {scheduleWib}</p>
              <p className={`text-xs font-bold ${isLive ? 'text-rose-500' : 'text-amber-500'}`}>
                {isLive
                  ? `Batas waktu masuk tersisa ${formatCountdown(diffMs)}`
                  : `Dimulai dalam ${formatCountdown(diffMs)}`}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowModal(false)}
                className="sm:flex-1 h-11 rounded-xl font-bold"
              >
                Nanti Saja
              </Button>
              <Link
                href={isLive ? `/tryout/${activeItem.packageId}/exam` : '/tryout?tab=kelompok'}
                onClick={() => setShowModal(false)}
                className="sm:flex-1"
              >
                <Button
                  className={`w-full h-11 rounded-xl font-bold gap-2 ${
                    isLive
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  }`}
                >
                  {isLive ? 'Masuk Ruang Ujian' : 'Lihat Jadwal'} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
