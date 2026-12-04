import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { activateTransactionFulfillment, incrementVoucherUsage } from '@/lib/membership';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export async function POST(req: NextRequest) {
  try {
    const payload = await req.json();
    console.log('Received Midtrans Webhook Notification:', payload);

    const {
      order_id,
      status_code,
      gross_amount,
      signature_key,
      transaction_status,
      fraud_status,
      payment_type,
    } = payload;

    // 1. Verify Signature Key with multiple formatting fallbacks
    const serverKey = process.env.MIDTRANS_SERVER_KEY || '';

    const rawGross = String(gross_amount);
    const parsedNum = Number(gross_amount);
    const formattedGross = !isNaN(parsedNum) ? parsedNum.toFixed(2) : rawGross;
    const integerGross = !isNaN(parsedNum) ? String(Math.floor(parsedNum)) : rawGross;

    const signatureSources = [
      `${order_id}${status_code}${rawGross}${serverKey}`,
      `${order_id}${status_code}${formattedGross}${serverKey}`,
      `${order_id}${status_code}${integerGross}${serverKey}`,
    ];

    const isSignatureValid = signatureSources.some((source) => {
      const calculated = crypto.createHash('sha512').update(source).digest('hex');
      return calculated === signature_key;
    });

    if (!isSignatureValid) {
      console.error('Invalid Midtrans Webhook Signature Key:', {
        receivedSignature: signature_key,
        orderId: order_id,
        statusCode: status_code,
        grossAmountReceived: gross_amount,
      });

      return NextResponse.json(
        {
          error: 'Unauthorized: Invalid signature',
          debug: {
            message: 'Server Key or Gross Amount format mismatch. Check your MIDTRANS_SERVER_KEY in .env.local.',
          },
        },
        { status: 401 }
      );
    }

    // 2. Initialize Supabase Client with Service Role Key
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 3. Find target transaction
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(order_id)) {
      return NextResponse.json({ success: true, message: 'Valid request received for non-UUID order format' });
    }

    const { data: transaction, error: txError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', order_id)
      .maybeSingle();

    if (txError || !transaction) {
      console.error('Transaction not found in database:', order_id, txError);
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    // Idempotency guard: do not re-apply fulfillment if already marked SUCCESS
    if (transaction.status === 'SUCCESS') {
      return NextResponse.json({ success: true, message: 'Transaction already processed' });
    }

    // 4. Map Midtrans transaction status
    let newStatus: 'SUCCESS' | 'PENDING' | 'FAILED' = 'PENDING';
    let activateMembership = false;

    if (transaction_status === 'capture') {
      if (fraud_status === 'challenge') {
        newStatus = 'PENDING';
      } else if (fraud_status === 'accept') {
        newStatus = 'SUCCESS';
        activateMembership = true;
      }
    } else if (transaction_status === 'settlement') {
      newStatus = 'SUCCESS';
      activateMembership = true;
    } else if (transaction_status === 'pending') {
      newStatus = 'PENDING';
    } else if (
      transaction_status === 'deny' ||
      transaction_status === 'expire' ||
      transaction_status === 'cancel'
    ) {
      newStatus = 'FAILED';
    }

    // 5. Update transaction record status and payment method
    const { error: updateTxError } = await supabase
      .from('transactions')
      .update({
        status: newStatus,
        payment_method: payment_type || 'MIDTRANS',
      })
      .eq('id', order_id);

    if (updateTxError) {
      console.error('Failed to update transaction status:', updateTxError);
      return NextResponse.json({ error: 'Failed to update transaction status' }, { status: 500 });
    }

    // 6. Fulfill package enrollment, membership plan activation/extension, & referral commission
    if (activateMembership) {
      await activateTransactionFulfillment({
        supabaseAdmin: supabase,
        transaction,
      });
      await incrementVoucherUsage(supabase, transaction.voucher_code);
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('Webhook processing error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
