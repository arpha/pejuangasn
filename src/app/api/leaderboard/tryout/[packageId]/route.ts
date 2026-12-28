import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

function getDurationSeconds(startedAt?: string | null, completedAt?: string | null): number {
  if (!startedAt || !completedAt) return 0;
  const start = new Date(startedAt).getTime();
  const end = new Date(completedAt).getTime();
  return Math.max(0, Math.floor((end - start) / 1000));
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ packageId: string }> }
) {
  try {
    const { packageId } = await context.params;
    if (!packageId) {
      return NextResponse.json({ error: 'ID paket tidak valid' }, { status: 400 });
    }

    const filterSessionId = (req.nextUrl.searchParams.get('sessionId') || 'ALL').trim();
    const supabaseAdmin = createSupabaseAdminClient();

    const [{ data: examPackage, error: pkgError }, { data: attempts, error: attError }] =
      await Promise.all([
        supabaseAdmin
          .from('packages')
          .select('id, title, description, type, category, scoring_mode, total_questions, duration_minutes, passing_twk, passing_tiu, passing_tkp, end_time')
          .eq('id', packageId)
          .maybeSingle(),
        supabaseAdmin
          .from('exam_attempts')
          .select('id, user_id, score_twk, score_tiu, score_tkp, score_total, is_passed, section_scores, started_at, completed_at, profiles:user_id(full_name, province, regency)')
          .eq('exam_id', packageId)
          .eq('status', 'COMPLETED'),
      ]);

    let sessions: Array<{
      id: string;
      name: string;
      start_time: string;
      end_time: string;
      max_participants: number | null;
    }> = [];
    const userSessionMap = new Map<string, string>();
    const sessionNameMap = new Map<string, string>();

    try {
      const [{ data: sessionRows }, { data: enrollmentRows }] = await Promise.all([
        supabaseAdmin
          .from('package_sessions')
          .select('id, name, start_time, end_time, max_participants')
          .eq('package_id', packageId)
          .order('sort_order', { ascending: true })
          .order('start_time', { ascending: true }),
        supabaseAdmin
          .from('package_enrollments')
          .select('user_id, session_id')
          .eq('package_id', packageId),
      ]);
      sessions = sessionRows || [];
      for (const s of sessions) {
        sessionNameMap.set(s.id, s.name);
      }
      for (const e of enrollmentRows || []) {
        if (e.user_id && e.session_id) {
          userSessionMap.set(e.user_id, e.session_id);
        }
      }
    } catch {
      // Ignore silently if multi-session columns/table are not migrated yet
    }

    if (pkgError || !examPackage) {
      return NextResponse.json({ error: 'Paket tryout tidak ditemukan' }, { status: 404 });
    }

    if (attError) {
      return NextResponse.json(
        { error: 'Gagal memuat data peringkat: ' + attError.message },
        { status: 500 }
      );
    }

    // Deduplicate per user_id: keep the attempt with the highest score_total (tie-break: fastest duration)
    const bestByUser = new Map<
      string,
      {
        id: string;
        user_id: string;
        full_name: string;
        province: string | null;
        regency: string | null;
        score_twk: number;
        score_tiu: number;
        score_tkp: number;
        score_total: number;
        is_passed: boolean;
        section_scores: Record<string, unknown> | null;
        duration_seconds: number;
        completed_at: string | null;
        attempt_count: number;
        session_id: string | null;
        session_name: string | null;
      }
    >();

    for (const att of attempts || []) {
      const durationSeconds = getDurationSeconds(att.started_at, att.completed_at);
      const scoreTotal = Number(att.score_total || 0);
      const prof = Array.isArray(att.profiles) ? att.profiles[0] : att.profiles;
      const resolvedSessionId = userSessionMap.get(att.user_id) || null;
      const candidate = {
        id: att.id,
        user_id: att.user_id,
        full_name: prof?.full_name || 'Peserta Anonim',
        province: prof?.province || null,
        regency: prof?.regency || null,
        score_twk: Number(att.score_twk || 0),
        score_tiu: Number(att.score_tiu || 0),
        score_tkp: Number(att.score_tkp || 0),
        score_total: scoreTotal,
        is_passed: Boolean(att.is_passed),
        section_scores: att.section_scores || null,
        duration_seconds: durationSeconds,
        completed_at: att.completed_at || null,
        attempt_count: 1,
        session_id: resolvedSessionId,
        session_name: resolvedSessionId ? sessionNameMap.get(resolvedSessionId) || null : null,
      };

      const existing = bestByUser.get(att.user_id);
      if (!existing) {
        bestByUser.set(att.user_id, candidate);
        continue;
      }

      const nextCount = existing.attempt_count + 1;
      const isBetter =
        candidate.score_total > existing.score_total ||
        (candidate.score_total === existing.score_total &&
          candidate.duration_seconds < existing.duration_seconds);

      if (isBetter) {
        bestByUser.set(att.user_id, { ...candidate, attempt_count: nextCount });
      } else {
        existing.attempt_count = nextCount;
      }
    }

    const allEntries = Array.from(bestByUser.values()).sort((a, b) => {
      if (b.score_total !== a.score_total) {
        return b.score_total - a.score_total;
      }
      return a.duration_seconds - b.duration_seconds;
    });

    const entries =
      filterSessionId && filterSessionId !== 'ALL'
        ? allEntries.filter((e) => e.session_id === filterSessionId)
        : allEntries;

    const latestSessionEnd = sessions.reduce<number | null>((maxMs, s) => {
      const t = s.end_time ? new Date(s.end_time).getTime() : 0;
      return maxMs === null || t > maxMs ? t : maxMs;
    }, null);
    const pkgEndMs = examPackage.end_time ? new Date(examPackage.end_time).getTime() : null;
    const effectiveEndMs =
      latestSessionEnd !== null && pkgEndMs !== null
        ? Math.max(latestSessionEnd, pkgEndMs)
        : latestSessionEnd ?? pkgEndMs;
    const isFinal =
      examPackage.category !== 'KELOMPOK' ||
      effectiveEndMs === null ||
      Date.now() >= effectiveEndMs;

    const total = entries.length;
    const highest = total > 0 ? entries[0].score_total : 0;
    const average =
      total > 0
        ? Math.round(entries.reduce((sum, item) => sum + item.score_total, 0) / total)
        : 0;
    const passedCount = entries.filter((item) => item.is_passed).length;
    const passRate = total > 0 ? Math.round((passedCount / total) * 100) : 0;

    return NextResponse.json({
      package: examPackage,
      sessions,
      isFinal,
      latestEndTime: effectiveEndMs ? new Date(effectiveEndMs).toISOString() : null,
      stats: { total, highest, average, passRate },
      entries,
    });
  } catch (err: unknown) {
    console.error('Error fetching tryout leaderboard:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
