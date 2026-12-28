import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabaseAdmin = createSupabaseAdminClient();
    const { data, error } = await supabaseAdmin
      .from('package_enrollments')
      .select('package_id, session_id');

    if (error) {
      return NextResponse.json({ counts: {}, sessionCounts: {} });
    }

    const counts: Record<string, number> = {};
    const sessionCounts: Record<string, number> = {};
    for (const row of data || []) {
      const pkgId = row.package_id as string | null;
      const sessId = row.session_id as string | null;
      if (pkgId) {
        counts[pkgId] = (counts[pkgId] || 0) + 1;
      }
      if (sessId) {
        sessionCounts[sessId] = (sessionCounts[sessId] || 0) + 1;
      }
    }

    return NextResponse.json({ counts, sessionCounts });
  } catch {
    return NextResponse.json({ counts: {}, sessionCounts: {} });
  }
}
