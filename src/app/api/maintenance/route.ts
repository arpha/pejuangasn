import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authenticateRequestUser } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const DEFAULT_MAINTENANCE = {
  id: 'global',
  maintenance_enabled: false,
  maintenance_title: 'Sedang Dalam Pemeliharaan',
  maintenance_message:
    'Kami sedang melakukan pembaruan sistem untuk meningkatkan kualitas layanan. Silakan kembali beberapa saat lagi.',
  estimated_end_at: null as string | null,
  updated_at: null as string | null,
};

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json(DEFAULT_MAINTENANCE);
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase
      .from('site_settings')
      .select('id, maintenance_enabled, maintenance_title, maintenance_message, estimated_end_at, updated_at')
      .eq('id', 'global')
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(DEFAULT_MAINTENANCE);
    }

    return NextResponse.json({
      ...DEFAULT_MAINTENANCE,
      ...data,
    });
  } catch {
    return NextResponse.json(DEFAULT_MAINTENANCE);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json();
    const maintenance_enabled = Boolean(body.maintenance_enabled);
    const maintenance_title =
      typeof body.maintenance_title === 'string' && body.maintenance_title.trim()
        ? body.maintenance_title.trim()
        : DEFAULT_MAINTENANCE.maintenance_title;
    const maintenance_message =
      typeof body.maintenance_message === 'string' && body.maintenance_message.trim()
        ? body.maintenance_message.trim()
        : DEFAULT_MAINTENANCE.maintenance_message;
    const estimated_end_at =
      typeof body.estimated_end_at === 'string' && body.estimated_end_at.trim()
        ? new Date(body.estimated_end_at).toISOString()
        : null;

    const { data, error } = await auth.supabaseAdmin
      .from('site_settings')
      .upsert(
        {
          id: 'global',
          maintenance_enabled,
          maintenance_title,
          maintenance_message,
          estimated_end_at,
          updated_at: new Date().toISOString(),
          updated_by: auth.user.id,
        },
        { onConflict: 'id' }
      )
      .select('id, maintenance_enabled, maintenance_title, maintenance_message, estimated_end_at, updated_at')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Gagal menyimpan pengaturan maintenance: ' + error.message },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    const error = err as Error;
    return NextResponse.json(
      { error: error.message || 'Terjadi kesalahan server' },
      { status: 500 }
    );
  }
}
