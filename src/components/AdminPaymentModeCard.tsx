'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, CreditCard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type SelectablePaymentMode = 'manual' | 'duitku';

export default function AdminPaymentModeCard() {
  const queryClient = useQueryClient();
  const [isSaving, setIsSaving] = useState(false);

  const { data, isLoading } = useQuery<{ payment_mode: SelectablePaymentMode }>({
    queryKey: ['payment-mode'],
    queryFn: async () => {
      const res = await fetch('/api/payment/mode', { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal memuat mode pembayaran');
      return res.json();
    },
  });

  const activeMode: SelectablePaymentMode = data?.payment_mode === 'duitku' ? 'duitku' : 'manual';

  const handleSelectMode = async (mode: SelectablePaymentMode) => {
    if (mode === activeMode || isSaving) return;
    setIsSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        toast.error('Sesi login tidak ditemukan, silakan login ulang.');
        return;
      }

      const res = await fetch('/api/payment/mode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ payment_mode: mode }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal menyimpan mode pembayaran');
      }

      await queryClient.invalidateQueries({ queryKey: ['payment-mode'] });
      toast.success(
        mode === 'duitku'
          ? 'Mode pembayaran diubah ke Payment Gateway (Duitku).'
          : 'Mode pembayaran diubah ke Transfer Bank Manual.'
      );
    } catch (err) {
      const error = err as Error;
      toast.error(error.message || 'Gagal memperbarui mode pembayaran');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader className="pb-4 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-amber-500" /> Mode Pembayaran Checkout
            </CardTitle>
            <span
              className={cn(
                'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider border',
                activeMode === 'duitku'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40'
              )}
            >
              {activeMode === 'duitku' ? 'Payment Gateway (Duitku)' : 'Transfer Manual'}
            </span>
          </div>
          <CardDescription className="text-xs sm:text-sm">
            Pilih metode pembayaran yang ditampilkan ke pengguna saat checkout paket di halaman Profil.
          </CardDescription>
        </div>

        {isSaving && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Menyimpan...
          </span>
        )}
      </CardHeader>

      <CardContent className="pt-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={isLoading || isSaving}
            onClick={() => handleSelectMode('manual')}
            className={cn(
              'text-left p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer disabled:opacity-60',
              activeMode === 'manual'
                ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/30'
                : 'border-border bg-background/60 hover:border-amber-500/40'
            )}
          >
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-foreground flex items-center gap-2">
                <Banknote className="h-4 w-4 text-amber-500" />
                Transfer Bank Manual
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Biaya admin Rp 0 dengan kode unik 3 digit. Peserta unggah bukti transfer lalu Admin menyetujui di menu Pembayaran.
              </p>
            </div>
            {activeMode === 'manual' && (
              <CheckCircle2 className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            )}
          </button>

          <button
            type="button"
            disabled={isLoading || isSaving}
            onClick={() => handleSelectMode('duitku')}
            className={cn(
              'text-left p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer disabled:opacity-60',
              activeMode === 'duitku'
                ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                : 'border-border bg-background/60 hover:border-emerald-500/40'
            )}
          >
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-foreground flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-emerald-500" />
                Payment Gateway (Duitku)
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Virtual Account (BCA, BNI, BRI) &amp; QRIS otomatis dengan aktivasi paket instan melalui webhook Duitku.
              </p>
            </div>
            {activeMode === 'duitku' && (
              <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            )}
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
