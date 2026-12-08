import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { PAYMENT_PROOF_BUCKET } from '@/lib/manual-payment';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const transactionId = req.nextUrl.searchParams.get('transactionId');
    if (!transactionId) {
      return NextResponse.json({ error: 'Missing transactionId' }, { status: 400 });
    }

    const { data: tx, error: txError } = await auth.supabaseAdmin
      .from('transactions')
      .select('id, user_id, payment_proof_url')
      .eq('id', transactionId)
      .maybeSingle();

    if (txError || !tx) {
      return NextResponse.json({ error: 'Transaksi tidak ditemukan' }, { status: 404 });
    }

    if (auth.role !== 'admin' && tx.user_id !== auth.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!tx.payment_proof_url) {
      return NextResponse.json({ signedUrl: null });
    }

    if (tx.payment_proof_url.startsWith('http://') || tx.payment_proof_url.startsWith('https://')) {
      return NextResponse.json({ signedUrl: tx.payment_proof_url });
    }

    const { data: signedData, error: signedError } = await auth.supabaseAdmin.storage
      .from(PAYMENT_PROOF_BUCKET)
      .createSignedUrl(tx.payment_proof_url, 3600);

    if (signedError) {
      return NextResponse.json(
        { error: 'Gagal membuat tautan bukti transfer: ' + signedError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ signedUrl: signedData?.signedUrl || null });
  } catch (err: unknown) {
    console.error('Manual proof GET error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const formData = await req.formData();
    const transactionId = String(formData.get('transactionId') || '').trim();
    const senderName = String(formData.get('senderName') || '').trim();
    const senderBank = String(formData.get('senderBank') || '').trim();
    const transferNote = String(formData.get('transferNote') || '').trim();
    const file = formData.get('file') as File | null;

    if (!transactionId) {
      return NextResponse.json({ error: 'ID tagihan wajib disertakan.' }, { status: 400 });
    }
    if (!senderName) {
      return NextResponse.json({ error: 'Nama pengirim rekening wajib diisi.' }, { status: 400 });
    }
    if (!file) {
      return NextResponse.json({ error: 'File bukti transfer wajib diunggah.' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'Format file tidak didukung. Gunakan JPG, PNG, atau WebP.' },
        { status: 400 }
      );
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'Ukuran file maksimal 5MB.' },
        { status: 400 }
      );
    }

    // Verify ownership & current status
    const { data: tx, error: txError } = await auth.supabaseAdmin
      .from('transactions')
      .select('*')
      .eq('id', transactionId)
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (txError || !tx) {
      return NextResponse.json({ error: 'Tagihan transaksi tidak ditemukan.' }, { status: 404 });
    }

    if (tx.status !== 'PENDING' && tx.status !== 'WAITING_CONFIRMATION') {
      return NextResponse.json(
        { error: 'Bukti transfer hanya dapat diunggah untuk tagihan yang masih menunggu pembayaran.' },
        { status: 400 }
      );
    }

    // Ensure private bucket exists
    const { data: buckets } = await auth.supabaseAdmin.storage.listBuckets();
    const bucketExists = buckets?.some((b) => b.name === PAYMENT_PROOF_BUCKET);

    if (!bucketExists) {
      const { error: createError } = await auth.supabaseAdmin.storage.createBucket(PAYMENT_PROOF_BUCKET, {
        public: false,
        fileSizeLimit: MAX_FILE_SIZE,
        allowedMimeTypes: ALLOWED_TYPES,
      });
      if (createError) {
        console.error('Error creating payment-proofs bucket:', createError);
        return NextResponse.json(
          { error: 'Gagal menyiapkan penyimpanan bukti transfer: ' + createError.message },
          { status: 500 }
        );
      }
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const storagePath = `proofs/${auth.user.id}/${transactionId}-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await auth.supabaseAdmin.storage
      .from(PAYMENT_PROOF_BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: true,
      });

    if (uploadError) {
      console.error('Error uploading payment proof:', uploadError);
      return NextResponse.json(
        { error: 'Gagal mengunggah bukti transfer: ' + uploadError.message },
        { status: 500 }
      );
    }

    const { data: updatedTx, error: updateError } = await auth.supabaseAdmin
      .from('transactions')
      .update({
        status: 'WAITING_CONFIRMATION',
        payment_proof_url: storagePath,
        sender_name: senderName,
        sender_bank: senderBank || 'Bank Mandiri',
        transfer_note: transferNote || null,
        submitted_at: new Date().toISOString(),
        admin_note: null,
      })
      .eq('id', transactionId)
      .eq('user_id', auth.user.id)
      .in('status', ['PENDING', 'WAITING_CONFIRMATION'])
      .select('*')
      .single();

    if (updateError) {
      console.error('Error updating transaction proof:', updateError);
      return NextResponse.json(
        { error: 'Gagal menyimpan konfirmasi transfer: ' + updateError.message },
        { status: 500 }
      );
    }

    const { data: signedData } = await auth.supabaseAdmin.storage
      .from(PAYMENT_PROOF_BUCKET)
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json({
      success: true,
      transaction: updatedTx,
      signedUrl: signedData?.signedUrl || null,
    });
  } catch (err: unknown) {
    console.error('Manual proof POST error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
