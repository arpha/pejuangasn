'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Sparkles,
  Tag,
  Ticket,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PublicPromoVoucher } from '@/lib/public-vouchers';

const SESSION_STORAGE_KEY = 'kelaskuy-promo-dialog-seen';

interface PromoVoucherDialogProps {
  vouchers: PublicPromoVoucher[];
}

export default function PromoVoucherDialog({ vouchers }: PromoVoucherDialogProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const hasMultiple = vouchers.length > 1;

  // Auto-open once per browser session when at least 1 active voucher exists
  useEffect(() => {
    if (vouchers.length === 0) return;

    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem(SESSION_STORAGE_KEY) === '1';
    } catch {
      alreadySeen = false;
    }

    if (alreadySeen) return;

    const timer = setTimeout(() => {
      setOpen(true);
      try {
        sessionStorage.setItem(SESSION_STORAGE_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [vouchers.length]);

  // Auto-slide when there are multiple vouchers and dialog is open
  useEffect(() => {
    if (!open || !hasMultiple || isPaused) return;

    const interval = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % vouchers.length);
    }, 5000);

    return () => clearInterval(interval);
  }, [open, hasMultiple, isPaused, vouchers.length]);

  if (vouchers.length === 0) {
    return null;
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      try {
        sessionStorage.setItem(SESSION_STORAGE_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
    }
  };

  const handlePrev = () => {
    setIsPaused(true);
    setActiveIndex((prev) => (prev - 1 + vouchers.length) % vouchers.length);
  };

  const handleNext = () => {
    setIsPaused(true);
    setActiveIndex((prev) => (prev + 1) % vouchers.length);
  };

  const handleCopyCode = (code: string) => {
    setIsPaused(true);
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast.success(`Kode promo ${code} disalin!`);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <>
      {/* Floating trigger pill to re-open promo dialog anytime */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-extrabold text-xs sm:text-sm px-4 py-2.5 shadow-xl shadow-amber-500/25 border border-amber-300/50 transition-all duration-200 hover:scale-105 cursor-pointer"
        >
          <Ticket className="h-4 w-4" />
          <span>Promo Tersedia ({vouchers.length})</span>
        </button>
      )}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-md p-0 overflow-hidden border border-amber-500/30 bg-card rounded-2xl shadow-2xl"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          {/* Top Accent Header */}
          <div className="bg-gradient-to-r from-indigo-600 via-indigo-700 to-amber-600/90 px-6 pt-6 pb-5 text-white relative overflow-hidden">
            <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10 blur-xl pointer-events-none" />
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              aria-label="Tutup dialog promo"
              className="absolute top-3 right-3 p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer z-10"
            >
              <X className="h-4 w-4" />
            </button>
            <DialogHeader className="text-left space-y-1.5 relative">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-bold w-fit">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                Promo Spesial KelasKuy
              </div>
              <DialogTitle className="text-xl font-black text-white tracking-tight">
                {hasMultiple ? `${vouchers.length} Kode Promo Tersedia!` : 'Kode Promo Tersedia!'}
              </DialogTitle>
              <DialogDescription className="text-xs text-indigo-100/90">
                Salin kode voucher di bawah dan gunakan saat aktivasi paket keanggotaan.
              </DialogDescription>
            </DialogHeader>
          </div>

          {/* Slider Body */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="relative overflow-hidden rounded-xl">
              <div
                className="flex transition-transform duration-300 ease-out"
                style={{ transform: `translateX(-${activeIndex * 100}%)` }}
              >
                {vouchers.map((voucher) => {
                  const discountLabel =
                    voucher.discount_percent > 0
                      ? `DISKON ${voucher.discount_percent}%`
                      : `HEMAT Rp ${new Intl.NumberFormat('id-ID').format(voucher.discount_nominal)}`;

                  const scopeLabel =
                    voucher.plan_names.length > 0
                      ? `Khusus: ${voucher.plan_names.join(', ')}`
                      : 'Berlaku untuk semua paket keanggotaan';

                  return (
                    <div key={voucher.id} className="w-full shrink-0 px-0.5">
                      <div className="rounded-xl border-2 border-dashed border-amber-500/40 bg-amber-500/[0.04] p-4 sm:p-5 space-y-4">
                        {/* Discount Badge & Scope */}
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-black tracking-wide">
                            <Tag className="h-3.5 w-3.5" />
                            {discountLabel}
                          </span>
                          {voucher.remaining_quota !== null && (
                            <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 py-0.5 rounded-full">
                              Sisa {voucher.remaining_quota} kuota
                            </span>
                          )}
                        </div>

                        {/* Promo Code Box */}
                        <div className="flex items-center justify-between gap-2 bg-background border border-border rounded-xl p-2.5 pl-4">
                          <span className="font-mono text-base sm:text-lg font-black tracking-widest text-foreground select-all truncate">
                            {voucher.code}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleCopyCode(voucher.code)}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-9 px-3.5 rounded-lg shrink-0"
                          >
                            {copiedCode === voucher.code ? (
                              <>
                                <Check className="h-3.5 w-3.5 mr-1" /> Tersalin
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 mr-1" /> Salin
                              </>
                            )}
                          </Button>
                        </div>

                        {/* Scope & Validity Details */}
                        <div className="space-y-1.5 text-xs text-muted-foreground">
                          <p className="font-semibold text-foreground/90 leading-snug">{scopeLabel}</p>
                          {voucher.valid_until && (
                            <p className="flex items-center gap-1.5 text-[11px]">
                              <Calendar className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                              Berlaku s.d.{' '}
                              {new Date(voucher.valid_until).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'long',
                                year: 'numeric',
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Slider Controls when > 1 voucher */}
            {hasMultiple && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={handlePrev}
                  aria-label="Promo sebelumnya"
                  className="rounded-lg border-border"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>

                <div className="flex items-center gap-1.5">
                  {vouchers.map((v, idx) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setIsPaused(true);
                        setActiveIndex(idx);
                      }}
                      aria-label={`Lihat promo ${idx + 1}`}
                      className={cn(
                        'h-2 rounded-full transition-all duration-200 cursor-pointer',
                        idx === activeIndex
                          ? 'w-6 bg-indigo-600 dark:bg-indigo-400'
                          : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50'
                      )}
                    />
                  ))}
                  <span className="ml-2 text-[11px] font-bold text-muted-foreground">
                    {activeIndex + 1} / {vouchers.length}
                  </span>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={handleNext}
                  aria-label="Promo berikutnya"
                  className="rounded-lg border-border"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}

            {/* Footer CTA */}
            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <Link href="/register" className="flex-1" onClick={() => handleOpenChange(false)}>
                <Button className="w-full h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl">
                  Daftar &amp; Gunakan Promo
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </Link>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                className="h-10 rounded-xl border-border font-bold"
              >
                Tutup
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
