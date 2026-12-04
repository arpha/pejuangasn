import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import type { WithdrawalStatus } from '@/types';

const ALLOWED_TARGET_STATUSES: WithdrawalStatus[] = ['PROCESSING', 'PAID', 'REJECTED'];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'ID pengajuan penarikan tidak valid' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const newStatus = String(body.status || '').toUpperCase() as WithdrawalStatus;
    const adminNote = typeof body.adminNote === 'string' ? body.adminNote.trim() : '';

    if (!ALLOWED_TARGET_STATUSES.includes(newStatus)) {
      return NextResponse.json(
        { error: 'Status tujuan harus salah satu dari PROCESSING, PAID, atau REJECTED' },
        { status: 400 }
      );
    }

    if (newStatus === 'REJECTED' && !adminNote) {
      return NextResponse.json(
        { error: 'Alasan penolakan wajib diisi agar user mengetahui penyebabnya' },
        { status: 400 }
      );
    }

    const { data: updatedWithdrawal, error: rpcError } = await auth.supabaseAdmin.rpc(
      'process_affiliate_withdrawal',
      {
        p_withdrawal_id: id,
        p_admin_id: auth.user.id,
        p_new_status: newStatus,
        p_admin_note: adminNote || null,
      }
    );

    if (rpcError) {
      return NextResponse.json(
        { error: rpcError.message || 'Gagal memperbarui status penarikan' },
        { status: 400 }
      );
    }

    return NextResponse.json({ withdrawal: updatedWithdrawal });
  } catch (err: unknown) {
    console.error('Error processing admin withdrawal:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
