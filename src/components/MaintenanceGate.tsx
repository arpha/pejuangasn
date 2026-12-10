'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Clock, RefreshCw, Shield, Wrench } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';

export interface MaintenanceSettings {
  id: string;
  maintenance_enabled: boolean;
  maintenance_title: string;
  maintenance_message: string;
  estimated_end_at: string | null;
  updated_at: string | null;
}

export default function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const profile = useAuthStore((state) => state.profile);

  const { data: settings, refetch, isFetching } = useQuery<MaintenanceSettings>({
    queryKey: ['site-maintenance'],
    queryFn: async () => {
      const res = await fetch('/api/maintenance', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Failed to fetch maintenance state');
      }
      return res.json();
    },
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    staleTime: 10000,
  });

  const isMaintenanceEnabled = Boolean(settings?.maintenance_enabled);
  const isAdmin = profile?.role === 'admin';
  const isLoginRoute = pathname === '/login';

  if (isMaintenanceEnabled && isAdmin) {
    return (
      <>
        <div className="sticky top-0 z-[60] bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-center gap-3 shadow-sm">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Mode Maintenance Aktif — Hanya Admin yang dapat mengakses website saat ini.
          </span>
          <Link
            href="/admin"
            className="underline underline-offset-2 hover:opacity-80 inline-flex items-center gap-1"
          >
            <Shield className="h-3 w-3" /> Kelola di Panel Admin
          </Link>
        </div>
        {children}
      </>
    );
  }

  if (isMaintenanceEnabled && !isAdmin && !isLoginRoute) {
    const formattedEstimate = settings?.estimated_end_at
      ? new Intl.DateTimeFormat('id-ID', {
          dateStyle: 'long',
          timeStyle: 'short',
        }).format(new Date(settings.estimated_end_at))
      : null;

    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-xl text-center space-y-6">
          <div className="flex justify-center">
            <Logo size={36} />
          </div>

          <div className="mx-auto h-16 w-16 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-500 flex items-center justify-center">
            <Wrench className="h-8 w-8" />
          </div>

          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-amber-400/15 text-amber-600 dark:text-amber-400 border border-amber-400/30">
              Maintenance Mode
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              {settings?.maintenance_title || 'Sedang Dalam Pemeliharaan'}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              {settings?.maintenance_message ||
                'Kami sedang melakukan pembaruan sistem untuk meningkatkan kualitas layanan. Silakan kembali beberapa saat lagi.'}
            </p>
          </div>

          {formattedEstimate && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-muted/50 border border-border text-xs sm:text-sm font-semibold text-foreground">
              <Clock className="h-4 w-4 text-amber-500 shrink-0" />
              <span>Estimasi selesai: {formattedEstimate}</span>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="w-full sm:w-auto font-bold rounded-xl px-6"
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
              {isFetching ? 'Memeriksa...' : 'Muat Ulang Status'}
            </Button>
            <Link
              href="/login"
              className="text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              Login Admin
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
