import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { activateTransactionFulfillment, incrementVoucherUsage } from '@/lib/membership';

type PaymentReviewAction = 'APPROVE' | 'REJECT' | 'REQUEST_REUPLOAD';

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
      return NextResponse.json({ error: 'ID transaksi tidak valid' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '').toUpperCase() as PaymentReviewAction;
    const adminNote = typeof body.adminNote === 'string' ? body.adminNote.trim() : '';

    if (!['APPROVE', 'REJECT', 'REQUEST_REUPLOAD'].includes(action)) {
      return NextResponse.json(
        { error: 'Aksi harus salah satu dari APPROVE, REJECT, atau REQUEST_REUPLOAD' },
        { status: 400 }
      );
    }

    if ((action === 'REJECT' || action === 'REQUEST_REUPLOAD') && !adminNote) {
      return NextResponse.json(
        { error: 'Catatan/alasan wajib diisi agar peserta mengetahui tindak lanjutnya.' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();

    if (action === 'APPROVE') {
      const { data: updatedTx, error: updateError } = await auth.supabaseAdmin
        .from('transactions')
        .update({
          status: 'SUCCESS',
          verified_by: auth.user.id,
          verified_at: now,
          admin_note: adminNote || null,
        })
        .eq('id', id)
        .in('status', ['PENDING', 'WAITING_CONFIRMATION'])
        .select('*')
        .maybeSingle();

      if (updateError) {
        return NextResponse.json(
          { error: 'Gagal memperbarui status transaksi: ' + updateError.message },
          { status: 500 }
        );
      }

      if (!updatedTx) {
        return NextResponse.json(
          { error: 'Transaksi tidak ditemukan atau sudah diproses sebelumnya.' },
          { status: 409 }
        );
      }

      const fulfillment = await activateTransactionFulfillment({
        supabaseAdmin: auth.supabaseAdmin,
        transaction: {
          id: updatedTx.id,
          user_id: updatedTx.user_id,
          package_id: updatedTx.package_id,
          plan_id: updatedTx.plan_id,
          amount: updatedTx.amount,
          discount_detail: updatedTx.discount_detail,
        },
      });

      await incrementVoucherUsage(auth.supabaseAdmin, updatedTx.voucher_code);

      return NextResponse.json({
        success: true,
        transaction: updatedTx,
        fulfillment,
      });
    }

    const targetStatus = action === 'REQUEST_REUPLOAD' ? 'PENDING' : 'FAILED';
    const allowedFromStatuses =
      action === 'REQUEST_REUPLOAD' ? ['WAITING_CONFIRMATION'] : ['PENDING', 'WAITING_CONFIRMATION'];

    const { data: updatedTx, error: updateError } = await auth.supabaseAdmin
      .from('transactions')
      .update({
        status: targetStatus,
        verified_by: auth.user.id,
        verified_at: now,
        admin_note: adminNote,
      })
      .eq('id', id)
      .in('status', allowedFromStatuses)
      .select('*')
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        { error: 'Gagal memperbarui transaksi: ' + updateError.message },
        { status: 500 }
      );
    }

    if (!updatedTx) {
      return NextResponse.json(
        { error: 'Transaksi tidak ditemukan atau statusnya sudah berubah.' },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      transaction: updatedTx,
    });
  } catch (err: unknown) {
    console.error('Error processing admin payment review:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
