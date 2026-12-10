'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import AdminPaymentModeCard from '@/components/AdminPaymentModeCard';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Transaction, TransactionStatus } from '@/types';

interface AdminPaymentItem extends Transaction {
  proof_signed_url?: string | null;
  profiles?:
    | { full_name?: string | null; email?: string | null; whatsapp?: string | null }
    | Array<{ full_name?: string | null; email?: string | null; whatsapp?: string | null }>
    | null;
}

type StatusFilter = 'ALL' | TransactionStatus;

export default function AdminVerifikasiPembayaranPage() {
  const router = useRouter();
  const { profile, loading } = useAuthStore();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('WAITING_CONFIRMATION');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewTx, setPreviewTx] = useState<AdminPaymentItem | null>(null);
  const [activeAction, setActiveAction] = useState<{
    id: string;
    action: 'REJECT' | 'REQUEST_REUPLOAD';
  } | null>(null);
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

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
    data: transactions = [],
    isLoading,
    isError,
    error: queryError,
    refetch,
  } = useQuery<AdminPaymentItem[]>({
    queryKey: ['admin-payments'],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Sesi tidak ditemukan');

      const res = await fetch('/api/admin/payments', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat daftar pembayaran');
      }
      return (json.transactions || []) as AdminPaymentItem[];
    },
    enabled: !!profile && profile.role === 'admin',
  });

  const stats = useMemo(() => {
    const summary = {
      waitingCount: 0,
      waitingAmount: 0,
      pendingCount: 0,
      successCount: 0,
      successAmount: 0,
      failedCount: 0,
    };

    for (const tx of transactions) {
      if (tx.status === 'WAITING_CONFIRMATION') {
        summary.waitingCount += 1;
        summary.waitingAmount += tx.amount || 0;
      } else if (tx.status === 'PENDING') {
        summary.pendingCount += 1;
      } else if (tx.status === 'SUCCESS') {
        summary.successCount += 1;
        summary.successAmount += tx.amount || 0;
      } else if (tx.status === 'FAILED') {
        summary.failedCount += 1;
      }
    }

    return summary;
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;
      if (!q) return true;

      const userProfile = Array.isArray(tx.profiles) ? tx.profiles[0] : tx.profiles;
      const haystack = [
        tx.id,
        tx.title,
        tx.sender_name,
        tx.sender_bank,
        String(tx.amount),
        userProfile?.full_name,
        userProfile?.email,
        userProfile?.whatsapp,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [transactions, statusFilter, searchQuery]);

  const handleReviewAction = async (
    id: string,
    action: 'APPROVE' | 'REJECT' | 'REQUEST_REUPLOAD',
    adminNote?: string
  ) => {
    if ((action === 'REJECT' || action === 'REQUEST_REUPLOAD') && !adminNote?.trim()) {
      toast.error('Harap isi catatan/alasan untuk peserta.');
      return;
    }

    setProcessingId(id);
    const toastId = toast.loading(
      action === 'APPROVE'
        ? 'Menyetujui pembayaran & mengaktifkan paket...'
        : action === 'REQUEST_REUPLOAD'
        ? 'Mengirim permintaan unggah ulang...'
        : 'Menolak transaksi...'
    );

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Sesi login tidak ditemukan', { id: toastId });
        return;
      }

      const res = await fetch(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action,
          adminNote: adminNote?.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memproses pembayaran');
      }

      setActiveAction(null);
      setAdminNoteInput('');
      setPreviewTx(null);
      await refetch();

      toast.success(
        action === 'APPROVE'
          ? 'Pembayaran disetujui! Paket/tiket peserta telah aktif otomatis.'
          : action === 'REQUEST_REUPLOAD'
          ? 'Status dikembalikan agar peserta mengunggah ulang bukti.'
          : 'Transaksi ditolak.',
        { id: toastId }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan';
      toast.error(msg, { id: toastId });
    } finally {
      setProcessingId(null);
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
            <Banknote className="h-7 w-7 text-indigo-600 dark:text-indigo-400" />
            Verifikasi Pembayaran Manual
          </h1>
          <p className="text-muted-foreground text-sm">
            Cocokkan mutasi Bank Mandiri (1320021316535) dan setujui bukti transfer untuk mengaktifkan paket peserta secara otomatis.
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

      {/* Payment Mode Switch */}
      <AdminPaymentModeCard />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-sky-500/30 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Menunggu Verifikasi</p>
              <h3 className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">{stats.waitingCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Rp {new Intl.NumberFormat('id-ID').format(stats.waitingAmount)}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Belum Upload Bukti</p>
              <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{stats.pendingCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Tagihan aktif</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Wallet className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Pembayaran Sukses</p>
              <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{stats.successCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Rp {new Intl.NumberFormat('id-ID').format(stats.successAmount)}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Ditolak / Batal</p>
              <h3 className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">{stats.failedCount}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Transaksi gagal</p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <XCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="bg-card border-border shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-bold">Daftar Transaksi</CardTitle>
          <CardDescription>Filter berdasarkan status atau cari nama/email/nominal/ID tagihan.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
            <div className="flex flex-wrap gap-1.5 bg-muted/50 p-1 rounded-xl border border-border">
              {(
                [
                  { key: 'WAITING_CONFIRMATION', label: `Perlu Verifikasi (${stats.waitingCount})` },
                  { key: 'PENDING', label: `Belum Upload (${stats.pendingCount})` },
                  { key: 'SUCCESS', label: 'Sukses' },
                  { key: 'FAILED', label: 'Gagal/Tolak' },
                  { key: 'ALL', label: 'Semua' },
                ] as Array<{ key: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    statusFilter === tab.key
                      ? 'bg-card text-foreground shadow-sm border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, nominal, atau ID..."
                className="pl-9 h-10 bg-muted/30 border-border"
              />
            </div>
          </div>

          {isError ? (
            <div className="p-5 rounded-xl border border-rose-500/30 bg-rose-500/5 text-center space-y-2">
              <p className="text-sm font-bold text-rose-500">
                Gagal memuat daftar transaksi: {queryError instanceof Error ? queryError.message : 'Terjadi kesalahan'}
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Coba Lagi
              </Button>
            </div>
          ) : isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-border rounded-xl text-muted-foreground text-sm">
              Tidak ada transaksi pada filter ini.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredTransactions.map((tx) => {
                const userProfile = Array.isArray(tx.profiles) ? tx.profiles[0] : tx.profiles;
                const uniqueCode = tx.discount_detail?.unique_code;
                const canReview = tx.status === 'WAITING_CONFIRMATION' || tx.status === 'PENDING';
                const isBusy = processingId === tx.id;
                const isNoteBoxOpen = activeAction?.id === tx.id;

                return (
                  <div
                    key={tx.id}
                    className="p-4 sm:p-5 rounded-2xl border border-border bg-card hover:bg-muted/10 transition-colors space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'px-2.5 py-0.5 text-[10px] font-extrabold rounded-full border uppercase',
                              tx.status === 'SUCCESS'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : tx.status === 'WAITING_CONFIRMATION'
                                ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
                                : tx.status === 'PENDING'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            )}
                          >
                            {tx.status === 'WAITING_CONFIRMATION'
                              ? 'MENUNGGU VERIFIKASI'
                              : tx.status === 'PENDING'
                              ? 'BELUM BAYAR'
                              : tx.status}
                          </span>
                          <span className="text-[11px] font-mono text-muted-foreground">
                            {tx.payment_method}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            • {new Date(tx.created_at).toLocaleString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <h3 className="text-base font-extrabold text-foreground">{tx.title}</h3>
                        <p className="text-xs text-muted-foreground">
                          Peserta: <strong className="text-foreground">{userProfile?.full_name || 'Tanpa Nama'}</strong> ({userProfile?.email || '-'})
                          {userProfile?.whatsapp && <> • WA: {userProfile.whatsapp}</>}
                        </p>
                        {tx.sender_name && (
                          <p className="text-xs text-muted-foreground">
                            Pengirim Transfer: <strong className="text-foreground">{tx.sender_name}</strong> ({tx.sender_bank || '-'})
                            {tx.transfer_note && <> • Catatan: &ldquo;{tx.transfer_note}&rdquo;</>}
                          </p>
                        )}
                        {tx.admin_note && (
                          <p className="text-xs text-rose-500 font-medium">Catatan admin: {tx.admin_note}</p>
                        )}
                        <p className="text-[11px] font-mono text-muted-foreground/80">ID: {tx.id}</p>
                      </div>

                      <div className="flex flex-col sm:items-end gap-2 shrink-0">
                        <div className="sm:text-right">
                          <p className="text-xl font-black font-mono text-foreground">
                            Rp {new Intl.NumberFormat('id-ID').format(tx.amount)}
                          </p>
                          {typeof uniqueCode === 'number' && uniqueCode > 0 && (
                            <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                              Termasuk kode unik +{uniqueCode}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {tx.proof_signed_url && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setPreviewTx(tx)}
                              className="h-9 px-3 font-bold border-border"
                            >
                              <Eye className="h-4 w-4 mr-1.5" /> Lihat Bukti
                            </Button>
                          )}

                          {canReview && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => {
                                  if (
                                    confirm(
                                      `Setujui pembayaran Rp ${new Intl.NumberFormat('id-ID').format(tx.amount)} untuk ${userProfile?.full_name || 'peserta'} dan aktifkan akses?`
                                    )
                                  ) {
                                    handleReviewAction(tx.id, 'APPROVE');
                                  }
                                }}
                                className="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                              >
                                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Setujui & Aktifkan'}
                              </Button>

                              {tx.status === 'WAITING_CONFIRMATION' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setActiveAction({ id: tx.id, action: 'REQUEST_REUPLOAD' });
                                    setAdminNoteInput('');
                                  }}
                                  className="h-9 px-3 border-amber-500/40 text-amber-600 dark:text-amber-400 font-bold"
                                >
                                  Minta Upload Ulang
                                </Button>
                              )}

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => {
                                  setActiveAction({ id: tx.id, action: 'REJECT' });
                                  setAdminNoteInput('');
                                }}
                                className="h-9 px-3 border-rose-500/40 text-rose-500 hover:bg-rose-500/10 font-bold"
                              >
                                Tolak
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {isNoteBoxOpen && activeAction && (
                      <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3">
                        <Label className="text-xs font-bold uppercase text-foreground">
                          {activeAction.action === 'REQUEST_REUPLOAD'
                            ? 'Alasan Permintaan Upload Ulang (ditampilkan ke peserta)'
                            : 'Alasan Penolakan (ditampilkan ke peserta)'}
                        </Label>
                        <Input
                          type="text"
                          value={adminNoteInput}
                          onChange={(e) => setAdminNoteInput(e.target.value)}
                          placeholder={
                            activeAction.action === 'REQUEST_REUPLOAD'
                              ? 'Contoh: Foto bukti buram atau nominal transfer kurang Rp 300'
                              : 'Contoh: Mutasi tidak ditemukan / bukti transfer tidak valid'
                          }
                          className="h-10 bg-card border-border"
                        />
                        <div className="flex justify-end gap-2">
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
                            disabled={isBusy || !adminNoteInput.trim()}
                            onClick={() => handleReviewAction(tx.id, activeAction.action, adminNoteInput)}
                            className={
                              activeAction.action === 'REQUEST_REUPLOAD'
                                ? 'bg-amber-600 hover:bg-amber-700 text-white font-bold'
                                : 'bg-rose-600 hover:bg-rose-700 text-white font-bold'
                            }
                          >
                            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Kirim Keputusan'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Proof Lightbox Modal */}
      {previewTx && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewTx(null)}
        >
          <div
            className="bg-card border border-border rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 className="font-extrabold text-base text-foreground">Bukti Transfer Peserta</h3>
                <p className="text-xs text-muted-foreground">
                  {previewTx.title} • Rp {new Intl.NumberFormat('id-ID').format(previewTx.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTx(null)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {previewTx.proof_signed_url ? (
              <div className="bg-muted/30 rounded-xl p-2 border border-border flex justify-center">
                <img
                  src={previewTx.proof_signed_url}
                  alt="Bukti Transfer"
                  className="max-h-[65vh] object-contain rounded-lg"
                />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">Gambar bukti tidak tersedia.</p>
            )}

            <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-border">
              <div className="text-xs text-muted-foreground">
                Pengirim: <strong className="text-foreground">{previewTx.sender_name || '-'}</strong> ({previewTx.sender_bank || '-'})
              </div>
              <div className="flex gap-2">
                {(previewTx.status === 'WAITING_CONFIRMATION' || previewTx.status === 'PENDING') && (
                  <Button
                    type="button"
                    disabled={processingId === previewTx.id}
                    onClick={() => handleReviewAction(previewTx.id, 'APPROVE')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    Setujui & Aktifkan
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => setPreviewTx(null)}>
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
