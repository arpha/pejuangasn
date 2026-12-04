import type { PayoutMethod, WithdrawalStatus } from '@/types';

export const MIN_WITHDRAWAL_AMOUNT = 50000;
export const WITHDRAWAL_ADMIN_FEE = 6500;

export const BANK_OPTIONS = ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'CIMB Niaga', 'Bank Lainnya'] as const;
export const EWALLET_OPTIONS = ['DANA', 'GoPay', 'OVO', 'ShopeePay', 'LinkAja'] as const;

export interface WithdrawalBreakdown {
  grossAmount: number;
  adminFee: number;
  netAmount: number;
  isValidAmount: boolean;
}

/**
 * Computes gross withdrawal, flat admin fee, and net transfer amount consistently across UI and API.
 */
export function calculateWithdrawalBreakdown(rawAmount: number): WithdrawalBreakdown {
  const grossAmount = Number.isFinite(rawAmount) ? Math.floor(rawAmount) : 0;
  const adminFee = WITHDRAWAL_ADMIN_FEE;
  const netAmount = Math.max(0, grossAmount - adminFee);
  const isValidAmount = grossAmount >= MIN_WITHDRAWAL_AMOUNT && netAmount > 0;

  return {
    grossAmount,
    adminFee,
    netAmount,
    isValidAmount,
  };
}

export function getPayoutMethodLabel(method: PayoutMethod | string): string {
  return method === 'EWALLET' ? 'E-Wallet' : 'Transfer Bank';
}

export function getWithdrawalStatusMeta(status: WithdrawalStatus | string): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'PROCESSING':
      return {
        label: 'Sedang Diproses',
        badgeClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
      };
    case 'PAID':
      return {
        label: 'Selesai Ditransfer',
        badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
      };
    case 'REJECTED':
      return {
        label: 'Ditolak (Saldo Kembali)',
        badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
      };
    case 'PENDING':
    default:
      return {
        label: 'Menunggu Admin',
        badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      };
  }
}
