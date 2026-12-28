'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Loader2, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import type { PackageSession } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface AdminPackageSessionsCardProps {
  packageId: string;
  onSessionsChanged?: () => void;
}

export default function AdminPackageSessionsCard({
  packageId,
  onSessionsChanged,
}: AdminPackageSessionsCardProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const { data: sessions = [], isLoading, refetch } = useQuery<PackageSession[]>({
    queryKey: ['admin-package-sessions', packageId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('package_sessions')
        .select('*')
        .eq('package_id', packageId)
        .order('sort_order', { ascending: true })
        .order('start_time', { ascending: true });
      if (error) return [];
      return (data || []) as PackageSession[];
    },
    enabled: Boolean(packageId),
  });

  const { data: countsData } = useQuery<{ sessionCounts: Record<string, number> }>({
    queryKey: ['kelompok-enrollment-counts'],
    queryFn: async () => {
      const res = await fetch('/api/tryout/kelompok-counts', { cache: 'no-store' });
      if (!res.ok) return { sessionCounts: {} };
      return res.json();
    },
  });
  const sessionCounts = countsData?.sessionCounts || {};

  const syncParentPackageWindow = async (latestSessions: PackageSession[]) => {
    if (latestSessions.length === 0) return;
    const startMs = Math.min(...latestSessions.map((s) => new Date(s.start_time).getTime()));
    const endMs = Math.max(...latestSessions.map((s) => new Date(s.end_time).getTime()));
    const allHaveQuota = latestSessions.every((s) => Number(s.max_participants || 0) > 0);
    const totalQuota = allHaveQuota
      ? latestSessions.reduce((sum, s) => sum + Number(s.max_participants || 0), 0)
      : null;

    await supabase
      .from('packages')
      .update({
        start_time: new Date(startMs).toISOString(),
        end_time: new Date(endMs).toISOString(),
        max_participants: totalQuota,
      })
      .eq('id', packageId);
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !startTime || !endTime) {
      toast.error('Nama sesi, waktu mulai, dan waktu selesai wajib diisi.');
      return;
    }
    const startDate = new Date(startTime);
    const endDate = new Date(endTime);
    if (endDate <= startDate) {
      toast.error('Waktu selesai harus lebih akhir dari waktu mulai.');
      return;
    }

    setIsSaving(true);
    try {
      const { error } = await supabase.from('package_sessions').insert({
        package_id: packageId,
        name: name.trim(),
        start_time: startDate.toISOString(),
        end_time: endDate.toISOString(),
        max_participants:
          Number(maxParticipants) > 0 ? Math.floor(Number(maxParticipants)) : null,
        sort_order: sessions.length + 1,
      });

      if (error) throw error;

      const { data: refreshed } = await supabase
        .from('package_sessions')
        .select('*')
        .eq('package_id', packageId)
        .order('sort_order', { ascending: true })
        .order('start_time', { ascending: true });

      if (refreshed) {
        await syncParentPackageWindow(refreshed as PackageSession[]);
      }

      setName('');
      setStartTime('');
      setEndTime('');
      setMaxParticipants('');
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['admin-packages'] });
      onSessionsChanged?.();
      toast.success('Sesi jadwal ujian berhasil ditambahkan.');
    } catch (err) {
      const error = err as Error;
      toast.error('Gagal menambah sesi: ' + error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!window.confirm('Hapus sesi jadwal ini?')) return;
    try {
      const { error } = await supabase
        .from('package_sessions')
        .delete()
        .eq('id', sessionId);
      if (error) throw error;

      const remaining = sessions.filter((s) => s.id !== sessionId);
      if (remaining.length > 0) {
        await syncParentPackageWindow(remaining);
      }

      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['admin-packages'] });
      onSessionsChanged?.();
      toast.success('Sesi dihapus.');
    } catch (err) {
      const error = err as Error;
      toast.error('Gagal menghapus sesi: ' + error.message);
    }
  };

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader className="pb-3 border-b border-border">
        <CardTitle className="text-base font-extrabold flex items-center gap-2">
          <Calendar className="h-4 w-4 text-amber-500" /> Pengaturan Multi-Sesi &amp; Kuota per Sesi
        </CardTitle>
        <CardDescription className="text-xs">
          Bagi Tryout Kelompok menjadi beberapa gelombang jadwal. Kuota dihitung per sesi, sedangkan peringkat peserta otomatis digabung menjadi 1 leaderboard nasional.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-4 space-y-5">
        {isLoading ? (
          <div className="py-6 flex justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : sessions.length > 0 ? (
          <div className="space-y-2.5">
            {sessions.map((s) => {
              const count = sessionCounts[s.id] || 0;
              const quota = Number(s.max_participants || 0);
              return (
                <div
                  key={s.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-muted/20"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-foreground">{s.name}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                        <Users className="h-3 w-3" />
                        {quota > 0 ? `${count} / ${quota} Peserta` : `${count} Peserta (Tanpa Batas)`}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {new Date(s.start_time).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}{' '}
                      —{' '}
                      {new Date(s.end_time).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleDeleteSession(s.id)}
                    className="border-rose-500/30 text-rose-500 hover:bg-rose-500/10 h-8 px-3 self-start sm:self-center"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" /> Hapus
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">
            Belum ada sub-sesi. Saat ini paket menggunakan 1 jadwal tunggal di atas. Tambahkan sesi di bawah jika ingin membagi ke beberapa gelombang.
          </p>
        )}

        <form onSubmit={handleAddSession} className="p-4 rounded-xl border border-dashed border-border bg-muted/10 space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-foreground">
            Tambah Sesi Baru
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Nama Sesi *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sesi 1 (Pagi)"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Waktu Mulai *</Label>
              <Input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Waktu Selesai *</Label>
              <Input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Kuota Sesi (Opsional)</Label>
              <Input
                type="number"
                min="1"
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(e.target.value)}
                placeholder="Mis. 100"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={isSaving} className="font-bold">
              {isSaving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
              Tambah Sesi
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
