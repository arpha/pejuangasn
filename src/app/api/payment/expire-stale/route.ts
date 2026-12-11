import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { expireStalePendingTransactions } from '@/lib/payment-expiry';

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const expiredCount = await expireStalePendingTransactions(
      auth.supabaseAdmin,
      auth.user.id,
      auth.supabaseUserClient
    );
    return NextResponse.json({ expiredCount });
  } catch (err) {
    const error = err as Error;
    return NextResponse.json(
      { error: error.message || 'Gagal memperbarui status transaksi kedaluwarsa' },
      { status: 500 }
    );
  }
}
