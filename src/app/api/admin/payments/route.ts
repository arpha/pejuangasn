import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { PAYMENT_PROOF_BUCKET } from '@/lib/manual-payment';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const statusParam = req.nextUrl.searchParams.get('status');

    let query = auth.supabaseAdmin
      .from('transactions')
      .select('*, profiles:user_id(full_name, email, whatsapp)')
      .order('created_at', { ascending: false });

    if (statusParam && statusParam !== 'ALL') {
      query = query.eq('status', statusParam);
    }

    const { data: transactions, error } = await query;

    if (error) {
      return NextResponse.json(
        { error: 'Gagal memuat daftar pembayaran: ' + error.message },
        { status: 500 }
      );
    }

    const rows = transactions || [];
    const proofPaths = rows
      .map((tx) => tx.payment_proof_url)
      .filter((p): p is string => Boolean(p && !p.startsWith('http://') && !p.startsWith('https://')));

    const signedUrlMap = new Map<string, string>();
    if (proofPaths.length > 0) {
      const { data: signedList } = await auth.supabaseAdmin.storage
        .from(PAYMENT_PROOF_BUCKET)
        .createSignedUrls(proofPaths, 3600);

      if (signedList) {
        for (const item of signedList) {
          if (item.path && item.signedUrl) {
            signedUrlMap.set(item.path, item.signedUrl);
          }
        }
      }
    }

    const enriched = rows.map((tx) => ({
      ...tx,
      proof_signed_url: tx.payment_proof_url
        ? tx.payment_proof_url.startsWith('http://') || tx.payment_proof_url.startsWith('https://')
          ? tx.payment_proof_url
          : signedUrlMap.get(tx.payment_proof_url) || null
        : null,
    }));

    return NextResponse.json({ transactions: enriched });
  } catch (err: unknown) {
    console.error('Error fetching admin payments:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
