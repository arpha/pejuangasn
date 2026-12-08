export type PaymentMode = 'manual' | 'duitku' | 'simulation';

export interface ManualBankAccount {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export const MANUAL_MANDIRI_ACCOUNT: ManualBankAccount = {
  bankCode: 'MANDIRI',
  bankName: 'Bank Mandiri',
  accountNumber: '1320021316535',
  accountHolder: 'AHMAD RUPIAWAN PURNAMAHADI',
};

export const ADMIN_WHATSAPP_NUMBER = '6287825916326';
export const ADMIN_WHATSAPP_DISPLAY = '087825916326';

export const PAYMENT_PROOF_BUCKET = 'payment-proofs';

/**
 * Resolves the active payment mode from environment variables.
 * Defaults to 'manual' while the payment gateway is in verification.
 */
export function getPaymentMode(): PaymentMode {
  const configured = (process.env.NEXT_PUBLIC_PAYMENT_MODE || 'manual').toLowerCase().trim();
  if (configured === 'duitku') return 'duitku';
  if (configured === 'simulation') return 'simulation';
  return 'manual';
}

/**
 * Generates a 3-digit unique transfer suffix (101..999) avoiding active colliding totals.
 */
export function generateUniqueTransferCode(
  baseProductPrice: number,
  activePendingAmounts: number[] = []
): number {
  if (baseProductPrice <= 0) return 0;

  const existingSet = new Set(activePendingAmounts);
  const candidates: number[] = [];

  for (let attempt = 0; attempt < 40; attempt++) {
    const code = Math.floor(101 + Math.random() * 899); // 101..999
    if (!existingSet.has(baseProductPrice + code)) {
      return code;
    }
    candidates.push(code);
  }

  for (let code = 101; code <= 999; code++) {
    if (!existingSet.has(baseProductPrice + code)) {
      return code;
    }
  }

  return candidates[0] || 101;
}

/**
 * Builds a pre-filled WhatsApp confirmation link to the admin.
 */
export function buildAdminWhatsAppConfirmUrl(params: {
  transactionId: string;
  title: string;
  amount: number;
  senderName?: string | null;
  userEmail?: string | null;
}): string {
  const formattedAmount = new Intl.NumberFormat('id-ID').format(params.amount);
  const lines = [
    'Halo Admin KelasKuy, saya sudah melakukan transfer pembayaran:',
    `- ID Tagihan: ${params.transactionId}`,
    `- Produk: ${params.title}`,
    `- Total Transfer: Rp ${formattedAmount}`,
  ];
  if (params.senderName) {
    lines.push(`- Nama Pengirim: ${params.senderName}`);
  }
  if (params.userEmail) {
    lines.push(`- Email Akun: ${params.userEmail}`);
  }
  lines.push('Mohon bantuannya untuk verifikasi. Terima kasih.');

  return `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}
