import type { SupabaseClient } from '@supabase/supabase-js';
import { getDuitkuExpiryMinutes } from '@/lib/duitku';

export interface TransactionExpirySource {
  id: string;
  status?: string;
  created_at: string;
  payment_method?: string | null;
  bank_name?: string | null;
  discount_detail?: Record<string, unknown> | null;
}

export interface TransactionExpiryInfo {
  expiresAtMs: number;
  label: string;
  isExpired: boolean;
}

export function resolveTransactionExpiry(
  tx: TransactionExpirySource | null | undefined,
  nowMs = Date.now()
): TransactionExpiryInfo {
  if (!tx) {
    return { expiresAtMs: nowMs + 86400000, label: '24 Jam', isExpired: false };
  }

  const createdMs = new Date(tx.created_at).getTime();
  let expiresAtMs: number;
  let mins: number;

  const explicitExpiresAt = tx.discount_detail?.expires_at;
  if (typeof explicitExpiresAt === 'string' && explicitExpiresAt) {
    expiresAtMs = new Date(explicitExpiresAt).getTime();
    mins = Number(
      tx.discount_detail?.expiry_minutes || Math.max(1, Math.round((expiresAtMs - createdMs) / 60000))
    );
  } else if (tx.payment_method === 'MANUAL_TRANSFER') {
    mins = 1440;
    expiresAtMs = createdMs + 24 * 60 * 60 * 1000;
  } else {
    mins = getDuitkuExpiryMinutes(tx.bank_name || '', tx.payment_method || '');
    expiresAtMs = createdMs + mins * 60 * 1000;
  }

  const label = mins >= 60 && mins % 60 === 0 ? `${mins / 60} Jam` : `${mins} Menit`;
  const isExpired = tx.status === 'PENDING' && nowMs >= expiresAtMs;

  return { expiresAtMs, label, isExpired };
}

export async function expireStalePendingTransactions(
  supabaseAdmin: SupabaseClient,
  userId: string,
  supabaseFallback?: SupabaseClient | null
): Promise<{ expiredCount: number; errors: string[] }> {
  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const client = hasServiceRole ? supabaseAdmin : supabaseFallback || supabaseAdmin;
  const errors: string[] = [];

  const { data: pendingRows, error } = await client
    .from('transactions')
    .select('id, status, created_at, payment_method, bank_name, discount_detail')
    .eq('user_id', userId)
    .eq('status', 'PENDING');

  if (error) {
    errors.push(error.message);
    return { expiredCount: 0, errors };
  }

  if (!pendingRows || pendingRows.length === 0) {
    return { expiredCount: 0, errors };
  }

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  let expiredCount = 0;

  for (const row of pendingRows as TransactionExpirySource[]) {
    const expiry = resolveTransactionExpiry(row, nowMs);
    if (!expiry.isExpired) continue;

    const updatedDetail = {
      ...(row.discount_detail || {}),
      expired_reason: 'PAYMENT_TIMEOUT',
      expired_at: nowIso,
    };

    const { data: updatedRows, error: updateErr } = await client
      .from('transactions')
      .update({
        status: 'FAILED',
        discount_detail: updatedDetail,
      })
      .eq('id', row.id)
      .eq('status', 'PENDING')
      .select('id');

    if (!updateErr && updatedRows && updatedRows.length > 0) {
      expiredCount += 1;
    } else {
      if (updateErr) errors.push(updateErr.message);
      if (supabaseFallback && client !== supabaseFallback) {
        const { data: fallbackRows, error: fallbackErr } = await supabaseFallback
          .from('transactions')
          .update({
            status: 'FAILED',
            discount_detail: updatedDetail,
          })
          .eq('id', row.id)
          .eq('status', 'PENDING')
          .select('id');
        if (!fallbackErr && fallbackRows && fallbackRows.length > 0) {
          expiredCount += 1;
        } else if (fallbackErr) {
          errors.push(fallbackErr.message);
        }
      }
    }
  }

  return { expiredCount, errors };
}
