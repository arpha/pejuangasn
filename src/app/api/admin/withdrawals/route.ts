import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { data: withdrawals, error } = await auth.supabaseAdmin
      .from('affiliate_withdrawals')
      .select('*, profiles:user_id(full_name, email), affiliates:affiliate_id(referral_code, balance)')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: 'Gagal memuat data penarikan: ' + error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ withdrawals: withdrawals || [] });
  } catch (err: unknown) {
    console.error('Error fetching admin withdrawals:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
