import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { activateTransactionFulfillment, incrementVoucherUsage } from '@/lib/membership';
import { getPaymentMode } from '@/lib/manual-payment';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;

export async function POST(req: NextRequest) {
  try {
    if (process.env.NODE_ENV === 'production' || getPaymentMode() !== 'simulation') {
      return NextResponse.json(
        { error: 'Mode simulasi dinonaktifkan. Gunakan transfer bank manual atau verifikasi admin.' },
        { status: 403 }
      );
    }
    // 1. Authenticate user from Bearer Token
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized: Missing authorization header' }, { status: 401 });
    }
    const token = authHeader.split(' ')[1];

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
    }

    // 2. Parse transaction ID
    const body = await req.json().catch(() => ({}));
    const { transactionId } = body;

    if (!transactionId) {
      return NextResponse.json({ error: 'Missing transactionId' }, { status: 400 });
    }

    // 3. Fetch transaction to confirm ownership
    const { data: transaction, error: txError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', transactionId)
      .eq('user_id', user.id)
      .single();

    if (txError || !transaction) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    if (transaction.status !== 'PENDING') {
      return NextResponse.json({ error: 'Only pending transactions can be simulated' }, { status: 400 });
    }

    // 4. Initialize Supabase Admin client to bypass RLS
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 5. Update transaction locally to SUCCESS
    const { error: updateTxError } = await supabaseAdmin
      .from('transactions')
      .update({ status: 'SUCCESS' })
      .eq('id', transactionId);

    if (updateTxError) {
      console.error('Failed to update transaction in simulation:', updateTxError);
      return NextResponse.json({ error: 'Failed to update transaction' }, { status: 500 });
    }

    // 6. Fulfill package enrollment or multi-plan membership & referral commission
    await activateTransactionFulfillment({
      supabaseAdmin,
      transaction,
    });
    await incrementVoucherUsage(supabaseAdmin, transaction.voucher_code);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('Simulation API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
