import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ packageId: string }> }
) {
  try {
    const { packageId } = await context.params;
    if (!packageId) {
      return NextResponse.json({ error: 'packageId wajib diisi' }, { status: 400 });
    }

    const supabaseAdmin = createSupabaseAdminClient();
    const { data: pkg, error } = await supabaseAdmin
      .from('packages')
      .select('*')
      .eq('id', packageId)
      .maybeSingle();

    if (error || !pkg) {
      return NextResponse.json({ error: 'Paket tryout tidak ditemukan' }, { status: 404 });
    }

    const { data: sessions } = await supabaseAdmin
      .from('package_sessions')
      .select('*')
      .eq('package_id', packageId)
      .order('sort_order', { ascending: true })
      .order('start_time', { ascending: true });

    return NextResponse.json({
      pkg,
      sessions: sessions || [],
    });
  } catch (err) {
    console.error('Public tryout invite fetch error:', err);
    return NextResponse.json({ error: 'Gagal memuat data undangan tryout' }, { status: 500 });
  }
}
