'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/image';
import {
  ADMIN_WHATSAPP_DISPLAY,
  MANUAL_MANDIRI_ACCOUNT,
  buildAdminWhatsAppConfirmUrl,
} from '@/lib/manual-payment';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Transaction } from '@/types';

interface ManualPaymentCardProps {
  transaction: Transaction;
  timeLeft: string;
  userFullName?: string | null;
  userEmail?: string | null;
  isCancelling: boolean;
  onCancel: (transactionId: string) => void;
  onProofSubmitted: () => Promise<void>;
}

export default function ManualPaymentCard({
  transaction,
  timeLeft,
  userFullName,
  userEmail,
  isCancelling,
  onCancel,
  onProofSubmitted,
}: ManualPaymentCardProps) {
  const manualAccount = transaction.discount_detail?.manual_account || MANUAL_MANDIRI_ACCOUNT;
  const uniqueCode = transaction.discount_detail?.unique_code || 0;
  const baseProductPrice = transaction.discount_detail?.final_product_price;
  const isWaitingConfirmation = transaction.status === 'WAITING_CONFIRMATION';

  const [senderName, setSenderName] = useState(transaction.sender_name || userFullName || '');
  const [senderBank, setSenderBank] = useState(transaction.sender_bank || 'Bank Mandiri');
  const [transferNote, setTransferNote] = useState(transaction.transfer_note || '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [savedProofUrl, setSavedProofUrl] = useState<string | null>(null);
  const [isLoadingSavedProof, setIsLoadingSavedProof] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showReuploadForm, setShowReuploadForm] = useState(false);
  const [copiedField, setCopiedField] = useState<'account' | 'amount' | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSenderName(transaction.sender_name || userFullName || '');
    setSenderBank(transaction.sender_bank || 'Bank Mandiri');
    setTransferNote(transaction.transfer_note || '');
    setShowReuploadForm(false);
    setSelectedFile(null);
    setPreviewUrl(null);
  }, [transaction.id, transaction.status, transaction.sender_name, transaction.sender_bank, transaction.transfer_note, userFullName]);

  useEffect(() => {
    let active = true;
    async function loadProofUrl() {
      if (!transaction.payment_proof_url) {
        setSavedProofUrl(null);
        return;
      }
      setIsLoadingSavedProof(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) return;

        const res = await fetch(`/api/payment/manual-proof?transactionId=${encodeURIComponent(transaction.id)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const json = await res.json();
        if (active && res.ok && json.signedUrl) {
          setSavedProofUrl(json.signedUrl);
        }
      } catch {
        // Ignore preview fetch error
      } finally {
        if (active) setIsLoadingSavedProof(false);
      }
    }

    loadProofUrl();
    return () => {
      active = false;
    };
  }, [transaction.id, transaction.payment_proof_url, transaction.submitted_at]);

  const handleCopy = (field: 'account' | 'amount', value: string, label: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    toast.success(`${label} disalin!`);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Format file harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ukuran file maksimal 5MB.');
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => setPreviewUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderName.trim()) {
      toast.error('Harap isi nama pengirim rekening.');
      return;
    }
    if (!selectedFile) {
      toast.error('Harap pilih foto/screenshot bukti transfer.');
      return;
    }

    setIsUploading(true);
    const toastId = toast.loading('Mengunggah bukti transfer...');
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Sesi login tidak ditemukan. Harap login kembali.', { id: toastId });
        return;
      }

      const compressedBlob = await compressImage(selectedFile, 1280, 1280, 0.82);
      const formData = new FormData();
      formData.append('transactionId', transaction.id);
      formData.append('senderName', senderName.trim());
      formData.append('senderBank', senderBank.trim() || 'Bank Mandiri');
      formData.append('transferNote', transferNote.trim());
      formData.append('file', compressedBlob, selectedFile.name);

      const res = await fetch('/api/payment/manual-proof', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal mengunggah bukti transfer.');
      }

      if (json.signedUrl) {
        setSavedProofUrl(json.signedUrl);
      }
      setSelectedFile(null);
      setPreviewUrl(null);
      setShowReuploadForm(false);
      await onProofSubmitted();
      toast.success('Bukti transfer berhasil dikirim! Admin akan segera memverifikasi pembayaran Anda.', {
        id: toastId,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim bukti transfer.';
      toast.error(msg, { id: toastId });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const whatsappConfirmUrl = buildAdminWhatsAppConfirmUrl({
    transactionId: transaction.id,
    title: transaction.title,
    amount: transaction.amount,
    senderName: transaction.sender_name || senderName,
    userEmail,
  });

  return (
    <Card className="bg-card border-amber-500/30 shadow-md overflow-hidden relative border-2 bg-gradient-to-br from-amber-500/[0.03] via-transparent to-indigo-500/[0.03]">
      <div className="absolute top-0 right-0 h-32 w-32 bg-gradient-to-bl from-amber-500/20 via-transparent to-transparent rounded-bl-full pointer-events-none" />
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-xl font-black text-foreground flex items-center gap-2">
              {isWaitingConfirmation ? (
                <>
                  <Clock className="h-6 w-6 text-sky-500 animate-pulse" /> Menunggu Verifikasi Admin
                </>
              ) : (
                <>
                  <AlertCircle className="h-6 w-6 text-amber-500 animate-pulse" /> Transfer Bank Manual
                </>
              )}
            </CardTitle>
            <CardDescription className="mt-1">
              {isWaitingConfirmation ? (
                <>
                  Bukti transfer untuk <strong>{transaction.title}</strong> sudah diterima dan sedang dicek oleh admin.
                </>
              ) : (
                <>
                  Lakukan transfer sesuai nominal persis ke rekening Mandiri di bawah untuk{' '}
                  <strong>{transaction.title}</strong>.
                </>
              )}
            </CardDescription>
          </div>
          <span
            className={
              isWaitingConfirmation
                ? 'px-3 py-1 text-xs font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/20 rounded-full shrink-0 w-fit'
                : 'px-3 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-full animate-pulse shrink-0 w-fit'
            }
          >
            {isWaitingConfirmation ? 'Menunggu Verifikasi' : 'Menunggu Pembayaran'}
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pb-6">
        {/* Admin note if previously asked to re-upload */}
        {transaction.admin_note && (
          <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 text-sm space-y-1">
            <p className="font-bold text-rose-600 dark:text-rose-400 text-xs uppercase tracking-wider">
              Catatan Admin
            </p>
            <p className="text-foreground text-xs leading-relaxed">{transaction.admin_note}</p>
          </div>
        )}

        {/* Amount & Unique Code Summary */}
        <div className="bg-muted/40 p-4 sm:p-5 border border-border rounded-xl space-y-3">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <p className="text-xs text-muted-foreground uppercase font-bold">Total Transfer (Persis Hingga 3 Digit Akhir)</p>
              <div className="flex items-center gap-2 mt-1">
                <h3 className="text-2xl sm:text-3xl font-black text-foreground font-mono">
                  Rp {new Intl.NumberFormat('id-ID').format(transaction.amount)}
                </h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy('amount', String(transaction.amount), 'Nominal transfer')}
                  className="h-8 px-2.5 text-xs font-bold border-border"
                >
                  {copiedField === 'amount' ? <Check className="h-3.5 w-3.5 text-emerald-500 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                  Salin
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">ID Tagihan: {transaction.id}</p>
            </div>
            {!isWaitingConfirmation && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-2 text-center shrink-0">
                <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Sisa Waktu</p>
                <p className="text-lg font-black font-mono text-amber-600 dark:text-amber-400">{timeLeft}</p>
              </div>
            )}
          </div>

          {uniqueCode > 0 && typeof baseProductPrice === 'number' && (
            <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Harga Paket: <strong className="text-foreground">Rp {new Intl.NumberFormat('id-ID').format(baseProductPrice)}</strong></span>
              <span>•</span>
              <span>Kode Unik: <strong className="text-amber-600 dark:text-amber-400">+Rp {uniqueCode}</strong></span>
              <span>•</span>
              <span>Biaya Admin: <strong className="text-emerald-600 dark:text-emerald-400">Rp 0</strong></span>
            </div>
          )}
        </div>

        {/* Bank Mandiri Destination Card */}
        <div className="p-4 sm:p-5 border border-indigo-500/20 rounded-xl bg-indigo-500/[0.03] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Rekening Tujuan Transfer</span>
            <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-black tracking-wider">
              {manualAccount.bankName}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground font-semibold">Nomor Rekening</p>
              <div className="flex gap-2">
                <span className="w-full bg-card border border-border rounded-lg h-10 px-3 text-sm sm:text-base font-black font-mono tracking-wider text-foreground flex items-center select-all">
                  {manualAccount.accountNumber}
                </span>
                <Button
                  type="button"
                  onClick={() => handleCopy('account', manualAccount.accountNumber, 'Nomor rekening')}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-10 px-4 shrink-0"
                >
                  {copiedField === 'account' ? <Check className="h-4 w-4" /> : 'Salin'}
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground font-semibold">Atas Nama</p>
              <div className="w-full bg-card border border-border rounded-lg h-10 px-3 text-xs sm:text-sm font-extrabold text-foreground flex items-center">
                {manualAccount.accountHolder}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Pastikan nominal transfer sesuai hingga <strong>3 digit terakhir</strong> agar mutasi cepat teridentifikasi, lalu unggah bukti transfer di bawah.
          </p>
        </div>

        {/* Waiting Confirmation State OR Proof Upload Form */}
        {isWaitingConfirmation && !showReuploadForm ? (
          <div className="p-5 rounded-xl border border-sky-500/25 bg-sky-500/[0.04] space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-sky-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">Konfirmasi Transfer Sudah Terkirim</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Pengirim: <strong className="text-foreground">{transaction.sender_name || '-'}</strong> ({transaction.sender_bank || 'Bank Mandiri'})
                  {transaction.submitted_at && (
                    <> • Dikirim {new Date(transaction.submitted_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} WIB</>
                  )}
                </p>
              </div>
            </div>

            {isLoadingSavedProof ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat pratinjau bukti transfer...
              </div>
            ) : savedProofUrl ? (
              <div className="w-fit rounded-xl overflow-hidden border border-border bg-card p-2">
                <img
                  src={savedProofUrl}
                  alt="Bukti Transfer"
                  className="max-h-56 rounded-lg object-contain"
                />
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a href={whatsappConfirmUrl} target="_blank" rel="noopener noreferrer">
                <Button type="button" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-10 rounded-xl px-5">
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Konfirmasi via WA Admin ({ADMIN_WHATSAPP_DISPLAY})
                </Button>
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowReuploadForm(true)}
                className="border-border text-foreground font-bold h-10 rounded-xl px-4"
              >
                <Upload className="h-4 w-4 mr-2" />
                Ganti Bukti Transfer
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitProof} className="p-4 sm:p-5 rounded-xl border border-border bg-muted/15 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-foreground flex items-center gap-2">
                <Upload className="h-4 w-4 text-indigo-500" />
                {isWaitingConfirmation ? 'Unggah Ulang Bukti Transfer' : 'Unggah Bukti Transfer'}
              </h4>
              {isWaitingConfirmation && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowReuploadForm(false)}
                  className="text-xs text-muted-foreground"
                >
                  Batal Ubah
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="senderName" className="text-xs font-bold text-muted-foreground uppercase">
                  Nama Pemilik Rekening Pengirim *
                </Label>
                <Input
                  id="senderName"
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="h-10 bg-card border-border"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="senderBank" className="text-xs font-bold text-muted-foreground uppercase">
                  Bank / E-Wallet Pengirim *
                </Label>
                <Input
                  id="senderBank"
                  type="text"
                  value={senderBank}
                  onChange={(e) => setSenderBank(e.target.value)}
                  placeholder="Contoh: Mandiri / BCA / SeaBank / GoPay"
                  className="h-10 bg-card border-border"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="transferNote" className="text-xs font-bold text-muted-foreground uppercase">
                Catatan (Opsional)
              </Label>
              <Input
                id="transferNote"
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="Misal: Transfer dari rekening istri/adik atau jam transfer"
                className="h-10 bg-card border-border"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-muted-foreground uppercase">
                Foto / Screenshot Bukti Transfer * (JPG, PNG, WebP maks 5MB)
              </Label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-border hover:border-indigo-500/50 rounded-xl p-4 text-center cursor-pointer transition-colors bg-card/60"
              >
                {previewUrl ? (
                  <div className="space-y-2">
                    <img
                      src={previewUrl}
                      alt="Pratinjau Bukti Transfer"
                      className="max-h-52 mx-auto rounded-lg object-contain border border-border"
                    />
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                      Klik untuk mengganti gambar ({selectedFile?.name})
                    </p>
                  </div>
                ) : (
                  <div className="py-3 space-y-1.5">
                    <ImageIcon className="h-8 w-8 mx-auto text-muted-foreground/60" />
                    <p className="text-xs font-bold text-foreground">Klik untuk pilih screenshot/foto struk transfer</p>
                    <p className="text-[11px] text-muted-foreground">Otomatis dikompresi sebelum dikirim</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-end items-center gap-3 pt-2">
              <a href={whatsappConfirmUrl} target="_blank" rel="noopener noreferrer" className="w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold h-10 rounded-xl px-4"
                >
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Tanya Admin WA
                </Button>
              </a>
              <Button
                type="submit"
                disabled={isUploading || !selectedFile}
                className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-10 rounded-xl px-6"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" /> Mengirim Bukti...
                  </>
                ) : (
                  'Kirim Bukti Transfer'
                )}
              </Button>
            </div>
          </form>
        )}

        {/* Cancel Invoice Button (only while PENDING before proof submission) */}
        {transaction.status === 'PENDING' && (
          <div className="pt-2 border-t border-border flex justify-end">
            <Button
              type="button"
              onClick={() => onCancel(transaction.id)}
              disabled={isCancelling}
              variant="outline"
              className="w-full sm:w-auto border-rose-500/30 text-rose-500 hover:bg-rose-500/5 font-bold h-10 rounded-xl px-6"
            >
              {isCancelling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" /> Membatalkan...
                </>
              ) : (
                'Batalkan Tagihan'
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
