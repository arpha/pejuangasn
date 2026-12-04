'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { getPayoutMethodLabel, getWithdrawalStatusMeta } from '@/lib/affiliate-withdrawal';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AffiliateWithdrawal, WithdrawalStatus } from '@/types';

interface AdminWithdrawalItem extends AffiliateWithdrawal {
  profiles?: { full_name?: string | null; email?: string | null } | Array<{ full_name?: string | null; email?: string | null }> | null;
  affiliates?: { referral_code?: string | null; balance?: number | null } | Array<{ referral_code?: string | null; balance?: number | null }> | null;
}

type StatusFilter = 'ALL' | WithdrawalStatus;

export default function AdminPenarikanKomisiPage() {
  const router = useRouter();
  const { profile, loading } = useAuthStore();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeAction, setActiveAction] = useState<{
    id: string;
    targetStatus: 'PAID' | 'REJECTED';
  } | null>(null);
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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
    data: withdrawals = [],
    isLoading,
    refetch,
  } = useQuery<AdminWithdrawalItem[]>({
    queryKey: ['admin-affiliate-withdrawals'],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Sesi tidak ditemukan');

      const res = await fetch('/api/admin/withdrawals', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat daftar penarikan');
      }
      return (json.withdrawals || []) as AdminWithdrawalItem[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const stats = useMemo(() => {
    const summary = {
      pendingCount: 0,
      pendingNet: 0,
      processingCount: 0,
      processingNet: 0,
      paidCount: 0,
      paidNet: 0,
      rejectedCount: 0,
    };

    for (const wd of withdrawals) {
      if (wd.status === 'PENDING') {
        summary.pendingCount += 1;
        summary.pendingNet += wd.net_amount || 0;
      } else if (wd.status === 'PROCESSING') {
        summary.processingCount += 1;
        summary.processingNet += wd.net_amount || 0;
      } else if (wd.status === 'PAID') {
        summary.paidCount += 1;
        summary.paidNet += wd.net_amount || 0;
      } else if (wd.status === 'REJECTED') {
        summary.rejectedCount += 1;
      }
    }

    return summary;
  }, [withdrawals]);

  const filteredWithdrawals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return withdrawals.filter((wd) => {
      if (statusFilter !== 'ALL' && wd.status !== statusFilter) return false;
      if (!q) return true;

      const userProfile = Array.isArray(wd.profiles) ? wd.profiles[0] : wd.profiles;
      const affiliate = Array.isArray(wd.affiliates) ? wd.affiliates[0] : wd.affiliates;

      const haystack = [
        userProfile?.full_name,
        userProfile?.email,
        affiliate?.referral_code,
        wd.bank_or_provider,
        wd.account_number,
        wd.account_holder_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [withdrawals, statusFilter, searchQuery]);

  const handleCopy = (key: string, value: string, label: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    toast.success(`${label} disalin`);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleUpdateStatus = async (
    id: string,
    newStatus: 'PROCESSING' | 'PAID' | 'REJECTED',
    note?: string
  ) => {
    if (newStatus === 'REJECTED' && !note?.trim()) {
      toast.error('Alasan penolakan wajib diisi.');
      return;
    }

    setProcessingId(id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Sesi login tidak ditemukan.');
        return;
      }

      const res = await fetch(`/api/admin/withdrawals/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          status: newStatus,
          adminNote: note?.trim() || '',
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memperbarui status penarikan');
      }

      if (newStatus === 'PROCESSING') {
        toast.success('Status diubah menjadi Sedang Diproses.');
      } else if (newStatus === 'PAID') {
        toast.success('Penarikan ditandai Selesai Ditransfer!');
      } else {
        toast.success('Penarikan ditolak dan saldo telah dikembalikan ke user.');
      }

      setActiveAction(null);
      setAdminNoteInput('');
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui status');
    } finally {
      setProcessingId(null);
    }
  };

  if (loading || !profile || profile.role !== 'admin') {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Panel Admin
          </Link>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <Banknote className="h-7 w-7 text-emerald-500" />
            Penarikan Komisi Afiliasi
          </h1>
          <p className="text-muted-foreground text-sm">
            Kelola antrean pencairan komisi afiliasi (transfer manual oleh admin dengan potongan biaya Rp 6.500).
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">Menunggu Admin</p>
              <h3 className="text-2xl font-black text-foreground mt-0.5">{stats.pendingCount} Antrean</h3>
              <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                Transfer: Rp {new Intl.NumberFormat('id-ID').format(stats.pendingNet)}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">Sedang Diproses</p>
              <h3 className="text-2xl font-black text-foreground mt-0.5">{stats.processingCount} Pengajuan</h3>
              <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold mt-0.5">
                Transfer: Rp {new Intl.NumberFormat('id-ID').format(stats.processingNet)}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">Sudah Ditransfer</p>
              <h3 className="text-2xl font-black text-foreground mt-0.5">{stats.paidCount} Selesai</h3>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                Total: Rp {new Intl.NumberFormat('id-ID').format(stats.paidNet)}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">Ditolak & Refund</p>
              <h3 className="text-2xl font-black text-foreground mt-0.5">{stats.rejectedCount} Pengajuan</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Saldo otomatis dikembalikan</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <XCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & List */}
      <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
        <CardHeader className="p-6 border-b border-border/60 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-extrabold text-foreground">Daftar Pengajuan Penarikan</CardTitle>
              <CardDescription>Salin nomor rekening dan nominal transfer bersih sebelum menandai selesai.</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Cari nama, rekening, bank..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-10 rounded-xl"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: 'ALL', label: 'Semua' },
                { key: 'PENDING', label: 'Menunggu Admin' },
                { key: 'PROCESSING', label: 'Sedang Diproses' },
                { key: 'PAID', label: 'Selesai Ditransfer' },
                { key: 'REJECTED', label: 'Ditolak' },
              ] as Array<{ key: StatusFilter; label: string }>
            ).map((tab) => (
              <Button
                key={tab.key}
                type="button"
                size="sm"
                variant={statusFilter === tab.key ? 'default' : 'outline'}
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  'rounded-lg text-xs font-bold h-8',
                  statusFilter === tab.key && 'bg-indigo-600 hover:bg-indigo-700 text-white'
                )}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-6">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : filteredWithdrawals.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground bg-muted/15 border border-dashed border-border rounded-2xl p-8 space-y-2">
              <Banknote className="h-10 w-10 mx-auto text-muted-foreground/30" />
              <p className="text-sm font-bold text-foreground">Tidak ada pengajuan penarikan</p>
              <p className="text-xs text-muted-foreground">Belum ada pengajuan yang sesuai dengan filter saat ini.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredWithdrawals.map((wd) => {
                const userProfile = Array.isArray(wd.profiles) ? wd.profiles[0] : wd.profiles;
                const affiliate = Array.isArray(wd.affiliates) ? wd.affiliates[0] : wd.affiliates;
                const statusMeta = getWithdrawalStatusMeta(wd.status);
                const isActionable = wd.status === 'PENDING' || wd.status === 'PROCESSING';
                const isShowingConfirm = activeAction?.id === wd.id;

                return (
                  <div
                    key={wd.id}
                    className="p-5 rounded-2xl border border-border/80 bg-muted/15 space-y-4 transition-all"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-extrabold text-base text-foreground">
                            {userProfile?.full_name || 'Pengguna'}
                          </h4>
                          <span className={cn('px-2.5 py-0.5 text-[10px] font-bold rounded-full border', statusMeta.badgeClass)}>
                            {statusMeta.label}
                          </span>
                          {affiliate?.referral_code && (
                            <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-muted text-muted-foreground border border-border">
                              {affiliate.referral_code}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {userProfile?.email || '-'} • Diajukan{' '}
                          {new Date(wd.created_at).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>

                        <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                          <span className="font-bold text-foreground">
                            {getPayoutMethodLabel(wd.payout_method)} • {wd.bank_or_provider}
                          </span>
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-card border border-border font-mono text-xs font-bold">
                            <span>{wd.account_number}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`acc-${wd.id}`, wd.account_number, 'Nomor rekening')}
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                              title="Salin nomor rekening"
                            >
                              {copiedKey === `acc-${wd.id}` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            a.n. <strong className="text-foreground">{wd.account_holder_name}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="lg:text-right shrink-0 space-y-1 p-3.5 rounded-xl bg-card border border-border">
                        <p className="text-xs text-muted-foreground">Nominal Transfer Bersih</p>
                        <div className="flex lg:justify-end items-center gap-2">
                          <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                            Rp {new Intl.NumberFormat('id-ID').format(wd.net_amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(`amt-${wd.id}`, String(wd.net_amount), 'Nominal transfer')}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Salin nominal transfer"
                          >
                            {copiedKey === `amt-${wd.id}` ? (
                              <Check className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Bruto Rp {new Intl.NumberFormat('id-ID').format(wd.amount)} − Admin Rp{' '}
                          {new Intl.NumberFormat('id-ID').format(wd.admin_fee)}
                        </p>
                      </div>
                    </div>

                    {wd.admin_note && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-card border border-border text-xs text-muted-foreground">
                        <span className="font-bold text-foreground">Catatan Admin:</span> {wd.admin_note}
                      </div>
                    )}

                    {isActionable && (
                      <div className="pt-2 border-t border-border/60 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {wd.status === 'PENDING' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={processingId === wd.id}
                              onClick={() => handleUpdateStatus(wd.id, 'PROCESSING')}
                              className="h-9 rounded-xl font-bold border-indigo-500/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                            >
                              Tandai Diproses
                            </Button>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            disabled={processingId === wd.id}
                            onClick={() => {
                              setActiveAction({ id: wd.id, targetStatus: 'PAID' });
                              setAdminNoteInput('');
                            }}
                            className="h-9 rounded-xl font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <CheckCircle2 className="h-4 w-4 mr-1.5" />
                            Selesai Transfer (PAID)
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={processingId === wd.id}
                            onClick={() => {
                              setActiveAction({ id: wd.id, targetStatus: 'REJECTED' });
                              setAdminNoteInput('');
                            }}
                            className="h-9 rounded-xl font-bold border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          >
                            <XCircle className="h-4 w-4 mr-1.5" />
                            Tolak & Kembalikan Saldo
                          </Button>
                        </div>

                        {isShowingConfirm && activeAction && (
                          <div className="p-4 rounded-xl bg-card border border-border space-y-3">
                            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                              {activeAction.targetStatus === 'PAID'
                                ? 'Catatan / Nomor Referensi Transfer (Opsional)'
                                : 'Alasan Penolakan (Wajib diisi — saldo Rp ' +
                                  new Intl.NumberFormat('id-ID').format(wd.amount) +
                                  ' akan dikembalikan)'}
                            </Label>
                            <Input
                              value={adminNoteInput}
                              onChange={(e) => setAdminNoteInput(e.target.value)}
                              placeholder={
                                activeAction.targetStatus === 'PAID'
                                  ? 'Contoh: Transfer BCA Ref #123456'
                                  : 'Contoh: Nomor rekening tujuan tidak valid / tidak sesuai nama'
                              }
                              className="h-10 rounded-xl"
                            />
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setActiveAction(null);
                                  setAdminNoteInput('');
                                }}
                              >
                                Batal
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  processingId === wd.id ||
                                  (activeAction.targetStatus === 'REJECTED' && !adminNoteInput.trim())
                                }
                                onClick={() =>
                                  handleUpdateStatus(wd.id, activeAction.targetStatus, adminNoteInput)
                                }
                                className={cn(
                                  'font-bold text-white',
                                  activeAction.targetStatus === 'PAID'
                                    ? 'bg-emerald-600 hover:bg-emerald-700'
                                    : 'bg-rose-600 hover:bg-rose-700'
                                )}
                              >
                                {processingId === wd.id ? (
                                  <>
                                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Menyimpan...
                                  </>
                                ) : activeAction.targetStatus === 'PAID' ? (
                                  'Konfirmasi Sudah Transfer'
                                ) : (
                                  'Konfirmasi Tolak & Refund'
                                )}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
