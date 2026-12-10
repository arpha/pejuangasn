import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { getPaymentMode } from '@/lib/manual-payment';

export const dynamic = 'force-dynamic';

type AdminSelectablePaymentMode = 'manual' | 'duitku';

function normalizePaymentMode(raw: unknown): AdminSelectablePaymentMode {
  if (typeof raw === 'string' && raw.toLowerCase().trim() === 'duitku') {
    return 'duitku';
  }
  return 'manual';
}

export async function GET() {
  const fallbackMode = getPaymentMode() === 'duitku' ? 'duitku' : 'manual';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ payment_mode: fallbackMode });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase
      .from('site_settings')
      .select('payment_mode, updated_at')
      .eq('id', 'global')
      .maybeSingle();

    if (error || !data || !data.payment_mode) {
      return NextResponse.json({ payment_mode: fallbackMode });
    }

    return NextResponse.json({
      payment_mode: normalizePaymentMode(data.payment_mode),
      updated_at: data.updated_at || null,
    });
  } catch {
    return NextResponse.json({ payment_mode: fallbackMode });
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
    const rawMode = typeof body.payment_mode === 'string' ? body.payment_mode.toLowerCase().trim() : '';
    if (rawMode !== 'manual' && rawMode !== 'duitku') {
      return NextResponse.json(
        { error: 'Mode pembayaran tidak valid. Pilih "manual" atau "duitku".' },
        { status: 400 }
      );
    }

    const { data, error } = await auth.supabaseAdmin
      .from('site_settings')
      .upsert(
        {
          id: 'global',
          payment_mode: rawMode,
          updated_at: new Date().toISOString(),
          updated_by: auth.user.id,
        },
        { onConflict: 'id' }
      )
      .select('payment_mode, updated_at')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Gagal menyimpan mode pembayaran: ' + error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      payment_mode: normalizePaymentMode(data?.payment_mode),
      updated_at: data?.updated_at || null,
    });
  } catch (err) {
    const error = err as Error;
    return NextResponse.json(
      { error: error.message || 'Terjadi kesalahan server' },
      { status: 500 }
    );
  }
}
