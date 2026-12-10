'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, Wrench } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import type { MaintenanceSettings } from '@/components/MaintenanceGate';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function toLocalDateTimeInput(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export default function AdminMaintenanceCard() {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const [title, setTitle] = useState('Sedang Dalam Pemeliharaan');
  const [message, setMessage] = useState(
    'Kami sedang melakukan pembaruan sistem untuk meningkatkan kualitas layanan. Silakan kembali beberapa saat lagi.'
  );
  const [estimatedEnd, setEstimatedEnd] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const { data: settings, isLoading } = useQuery<MaintenanceSettings>({
    queryKey: ['site-maintenance'],
    queryFn: async () => {
      const res = await fetch('/api/maintenance', { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal memuat status maintenance');
      return res.json();
    },
  });

  useEffect(() => {
    if (!settings) return;
    setEnabled(Boolean(settings.maintenance_enabled));
    setTitle(settings.maintenance_title || 'Sedang Dalam Pemeliharaan');
    setMessage(settings.maintenance_message || '');
    setEstimatedEnd(toLocalDateTimeInput(settings.estimated_end_at));
  }, [settings]);

  const handleSave = async (nextEnabled?: boolean) => {
    setIsSaving(true);
    const targetEnabled = typeof nextEnabled === 'boolean' ? nextEnabled : enabled;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        toast.error('Sesi login tidak ditemukan, silakan login ulang.');
        return;
      }

      const res = await fetch('/api/maintenance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          maintenance_enabled: targetEnabled,
          maintenance_title: title,
          maintenance_message: message,
          estimated_end_at: estimatedEnd ? new Date(estimatedEnd).toISOString() : null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan maintenance');
      }

      setEnabled(Boolean(data.maintenance_enabled));
      await queryClient.invalidateQueries({ queryKey: ['site-maintenance'] });
      toast.success(
        data.maintenance_enabled
          ? 'Mode Maintenance Website DIAKTIFKAN. Pengunjung non-admin akan melihat halaman pemeliharaan.'
          : 'Mode Maintenance Website DINONAKTIFKAN. Website kembali normal.'
      );
    } catch (err) {
      const error = err as Error;
      toast.error(error.message || 'Gagal memperbarui status maintenance');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Wrench className="h-5 w-5 text-amber-500" /> Mode Maintenance Website
            </CardTitle>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider border ${
                enabled
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
              }`}
            >
              {enabled ? 'Aktif (Maintenance)' : 'Online Normal'}
            </span>
          </div>
          <CardDescription className="text-xs sm:text-sm">
            Saat aktif, pengunjung dan pengguna biasa akan melihat halaman pemeliharaan, sedangkan Admin tetap bisa mengakses website dan panel admin.
          </CardDescription>
        </div>

        <Button
          type="button"
          size="sm"
          disabled={isLoading || isSaving}
          variant={enabled ? 'outline' : 'default'}
          onClick={() => handleSave(!enabled)}
          className={
            enabled
              ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold shrink-0'
              : 'bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold shrink-0'
          }
        >
          {isSaving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : null}
          {enabled ? 'Matikan Maintenance' : 'Aktifkan Maintenance'}
        </Button>
      </CardHeader>

      <CardContent className="pt-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="maintenance-title" className="text-xs font-bold">
              Judul Halaman Maintenance
            </Label>
            <Input
              id="maintenance-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Sedang Dalam Pemeliharaan"
              disabled={isLoading || isSaving}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="maintenance-estimate" className="text-xs font-bold">
              Estimasi Selesai (Opsional)
            </Label>
            <Input
              id="maintenance-estimate"
              type="datetime-local"
              value={estimatedEnd}
              onChange={(e) => setEstimatedEnd(e.target.value)}
              disabled={isLoading || isSaving}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="maintenance-message" className="text-xs font-bold">
            Pesan untuk Pengguna
          </Label>
          <textarea
            id="maintenance-message"
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={isLoading || isSaving}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-amber-500"
            placeholder="Kami sedang melakukan pembaruan sistem..."
          />
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isLoading || isSaving}
            onClick={() => handleSave()}
            className="font-bold"
          >
            {isSaving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
            Simpan Teks Maintenance
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
