import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { activateTransactionFulfillment, incrementVoucherUsage } from '@/lib/membership';
import { getDuitkuConfig, verifyDuitkuCallbackSignature } from '@/lib/duitku';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

async function parseDuitkuCallbackBody(req: NextRequest): Promise<Record<string, string>> {
  const contentType = req.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    const json = await req.json().catch(() => ({}));
    const normalized: Record<string, string> = {};
    for (const [key, val] of Object.entries(json || {})) {
      normalized[key] = val !== null && val !== undefined ? String(val) : '';
    }
    return normalized;
  }

  const rawBody = await req.text();
  const params = new URLSearchParams(rawBody);
  const normalized: Record<string, string> = {};
  params.forEach((value, key) => {
    normalized[key] = value;
  });
  return normalized;
}

export async function POST(req: NextRequest) {
  try {
    const payload = await parseDuitkuCallbackBody(req);
    console.log('Received Duitku Callback Notification:', {
      merchantCode: payload.merchantCode,
      merchantOrderId: payload.merchantOrderId,
      amount: payload.amount,
      resultCode: payload.resultCode,
      paymentCode: payload.paymentCode,
      reference: payload.reference,
    });

    const {
      merchantCode = '',
      amount = '',
      merchantOrderId = '',
      paymentCode = '',
      resultCode = '',
      signature = '',
    } = payload;

    const duitku = getDuitkuConfig();

    if (!duitku.apiKey) {
      console.error('DUITKU_API_KEY is missing in environment variables.');
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 });
    }

    if (duitku.merchantCode && merchantCode !== duitku.merchantCode) {
      console.error('Duitku merchantCode mismatch:', { received: merchantCode, expected: duitku.merchantCode });
      return NextResponse.json({ error: 'Unauthorized: Invalid merchantCode' }, { status: 401 });
    }

    // 1. Verify Duitku MD5 Signature: MD5(merchantCode + amount + merchantOrderId + apiKey)
    const isSignatureValid = verifyDuitkuCallbackSignature({
      merchantCode,
      amount,
      merchantOrderId,
      apiKey: duitku.apiKey,
      signature,
    });

    if (!isSignatureValid) {
      console.error('Invalid Duitku Callback Signature:', {
        merchantOrderId,
        amount,
        receivedSignature: signature,
      });
      return NextResponse.json({ error: 'Unauthorized: Invalid signature' }, { status: 401 });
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
    if (!uuidRegex.test(merchantOrderId)) {
      return NextResponse.json({ success: true, message: 'Valid callback received for non-UUID order format' });
    }

    const { data: transaction, error: txError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', merchantOrderId)
      .maybeSingle();

    if (txError || !transaction) {
      console.error('Transaction not found in database:', merchantOrderId, txError);
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    // Idempotency guard: do not re-apply fulfillment if already marked SUCCESS
    if (transaction.status === 'SUCCESS') {
      return NextResponse.json({ success: true, message: 'Transaction already processed' });
    }

    // 4. Map Duitku resultCode ('00' = Success, '01' = Failed, '02' = Expired)
    const isSuccess = resultCode === '00';
    const newStatus: 'SUCCESS' | 'FAILED' = isSuccess ? 'SUCCESS' : 'FAILED';

    const updatePayload: Record<string, unknown> = {
      status: newStatus,
      payment_method: transaction.payment_method || paymentCode || 'DUITKU',
    };

    if (!isSuccess) {
      updatePayload.discount_detail = {
        ...(transaction.discount_detail || {}),
        expired_reason: resultCode === '02' ? 'PAYMENT_TIMEOUT' : 'GATEWAY_FAILED',
        expired_at: new Date().toISOString(),
      };
    }

    const { error: updateTxError } = await supabase
      .from('transactions')
      .update(updatePayload)
      .eq('id', merchantOrderId);

    if (updateTxError) {
      console.error('Failed to update transaction status:', updateTxError);
      return NextResponse.json({ error: 'Failed to update transaction status' }, { status: 500 });
    }

    // 5. Fulfill package enrollment, membership plan activation/extension, & referral commission
    if (isSuccess) {
      await activateTransactionFulfillment({
        supabaseAdmin: supabase,
        transaction,
      });
      await incrementVoucherUsage(supabase, transaction.voucher_code);
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('Duitku webhook processing error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
