import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import {
  calculateWithdrawalBreakdown,
  MIN_WITHDRAWAL_AMOUNT,
  WITHDRAWAL_ADMIN_FEE,
} from '@/lib/affiliate-withdrawal';
import type { PayoutMethod } from '@/types';

const VALID_METHODS: PayoutMethod[] = ['BANK_TRANSFER', 'EWALLET'];

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const rawAmount = Number(body.amount);
    const payoutMethod = String(body.payoutMethod || '').toUpperCase() as PayoutMethod;
    const bankOrProvider = String(body.bankOrProvider || '').trim();
    const accountNumber = String(body.accountNumber || '').trim();
    const accountHolderName = String(body.accountHolderName || '').trim();

    const breakdown = calculateWithdrawalBreakdown(rawAmount);
    if (!breakdown.isValidAmount) {
      return NextResponse.json(
        { error: `Minimal penarikan adalah Rp ${new Intl.NumberFormat('id-ID').format(MIN_WITHDRAWAL_AMOUNT)}` },
        { status: 400 }
      );
    }

    if (!VALID_METHODS.includes(payoutMethod)) {
      return NextResponse.json({ error: 'Pilih metode penarikan Transfer Bank atau E-Wallet' }, { status: 400 });
    }

    if (!bankOrProvider || !accountNumber || !accountHolderName) {
      return NextResponse.json(
        { error: 'Nama bank/e-wallet, nomor rekening/HP, dan nama pemilik rekening wajib diisi' },
        { status: 400 }
      );
    }

    if (accountNumber.length < 5 || accountHolderName.length < 2) {
      return NextResponse.json(
        { error: 'Nomor rekening/HP atau nama pemilik akun tidak valid' },
        { status: 400 }
      );
    }

    const { data: withdrawal, error: rpcError } = await auth.supabaseAdmin.rpc('request_affiliate_withdrawal', {
      p_user_id: auth.user.id,
      p_amount: breakdown.grossAmount,
      p_admin_fee: WITHDRAWAL_ADMIN_FEE,
      p_payout_method: payoutMethod,
      p_bank_or_provider: bankOrProvider,
      p_account_number: accountNumber,
      p_account_holder_name: accountHolderName,
    });

    if (rpcError) {
      return NextResponse.json(
        { error: rpcError.message || 'Gagal mengajukan penarikan komisi' },
        { status: 400 }
      );
    }

    const { data: updatedAffiliate } = await auth.supabaseAdmin
      .from('affiliates')
      .select('balance')
      .eq('user_id', auth.user.id)
      .maybeSingle();

    return NextResponse.json({
      withdrawal,
      remainingBalance: updatedAffiliate?.balance ?? null,
    });
  } catch (err: unknown) {
    console.error('Error submitting affiliate withdrawal:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
