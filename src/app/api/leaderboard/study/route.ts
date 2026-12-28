import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

type StudyPeriod = 'all' | 'month' | 'week';

function getDurationSeconds(startedAt?: string | null, completedAt?: string | null): number {
  if (!startedAt || !completedAt) return 0;
  const diffMs = new Date(completedAt).getTime() - new Date(startedAt).getTime();
  return diffMs > 0 ? Math.round(diffMs / 1000) : 0;
}

export async function GET(req: NextRequest) {
  try {
    const periodParam = (req.nextUrl.searchParams.get('period') || 'all').toLowerCase();
    const period: StudyPeriod =
      periodParam === 'month' || periodParam === 'week' ? periodParam : 'all';

    const supabaseAdmin = createSupabaseAdminClient();

    let logsQuery = supabaseAdmin
      .from('study_logs')
      .select('user_id, activity_type, duration_seconds, created_at');

    let attemptsQuery = supabaseAdmin
      .from('exam_attempts')
      .select('user_id, started_at, completed_at')
      .eq('status', 'COMPLETED');

    if (period === 'week') {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      logsQuery = logsQuery.gte('created_at', since);
      attemptsQuery = attemptsQuery.gte('completed_at', since);
    } else if (period === 'month') {
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      logsQuery = logsQuery.gte('created_at', startOfMonth);
      attemptsQuery = attemptsQuery.gte('completed_at', startOfMonth);
    }

    const [{ data: logs, error: logsError }, { data: profiles, error: profError }, { data: completedAttempts }] =
      await Promise.all([
        logsQuery,
        supabaseAdmin.from('profiles').select('id, full_name, province, regency'),
        attemptsQuery,
      ]);

    if (logsError) {
      return NextResponse.json(
        { error: 'Gagal memuat log belajar: ' + logsError.message },
        { status: 500 }
      );
    }

    if (profError) {
      return NextResponse.json(
        { error: 'Gagal memuat profil peserta: ' + profError.message },
        { status: 500 }
      );
    }

    const profileMap = new Map<
      string,
      { full_name: string | null; province: string | null; regency: string | null }
    >();
    for (const p of profiles || []) {
      profileMap.set(p.id, {
        full_name: p.full_name || null,
        province: p.province || null,
        regency: p.regency || null,
      });
    }

    const byUser = new Map<
      string,
      {
        user_id: string;
        full_name: string;
        province: string | null;
        regency: string | null;
        total_seconds: number;
        total_sessions: number;
        breakdown: { MATERI: number; LATIHAN: number; TRYOUT: number };
        last_study_at: string | null;
      }
    >();

    for (const log of logs || []) {
      const secs = Number(log.duration_seconds || 0);
      if (secs <= 0) continue;

      const prof = profileMap.get(log.user_id);
      const current = byUser.get(log.user_id) || {
        user_id: log.user_id,
        full_name: prof?.full_name || 'Peserta Anonim',
        province: prof?.province || null,
        regency: prof?.regency || null,
        total_seconds: 0,
        total_sessions: 0,
        breakdown: { MATERI: 0, LATIHAN: 0, TRYOUT: 0 },
        last_study_at: null,
      };

      current.total_seconds += secs;
      current.total_sessions += 1;
      if (log.activity_type === 'MATERI' || log.activity_type === 'LATIHAN' || log.activity_type === 'TRYOUT') {
        const act: 'MATERI' | 'LATIHAN' | 'TRYOUT' = log.activity_type;
        current.breakdown[act] += secs;
      }
      if (!current.last_study_at || new Date(log.created_at) > new Date(current.last_study_at)) {
        current.last_study_at = log.created_at;
      }

      byUser.set(log.user_id, current);
    }

    // Align TRYOUT duration with completed exam_attempts (completed_at - started_at)
    const attemptTryoutByUser = new Map<
      string,
      { seconds: number; count: number; lastAt: string | null }
    >();

    for (const att of completedAttempts || []) {
      const secs = getDurationSeconds(att.started_at, att.completed_at);
      if (secs <= 0) continue;
      const existing = attemptTryoutByUser.get(att.user_id) || {
        seconds: 0,
        count: 0,
        lastAt: null,
      };
      existing.seconds += secs;
      existing.count += 1;
      if (att.completed_at && (!existing.lastAt || new Date(att.completed_at) > new Date(existing.lastAt))) {
        existing.lastAt = att.completed_at;
      }
      attemptTryoutByUser.set(att.user_id, existing);
    }

    for (const [userId, attStats] of attemptTryoutByUser.entries()) {
      const prof = profileMap.get(userId);
      const current = byUser.get(userId) || {
        user_id: userId,
        full_name: prof?.full_name || 'Peserta Anonim',
        province: prof?.province || null,
        regency: prof?.regency || null,
        total_seconds: 0,
        total_sessions: 0,
        breakdown: { MATERI: 0, LATIHAN: 0, TRYOUT: 0 },
        last_study_at: null,
      };

      if (attStats.seconds > current.breakdown.TRYOUT) {
        current.breakdown.TRYOUT = attStats.seconds;
      }
      current.total_seconds =
        current.breakdown.MATERI + current.breakdown.LATIHAN + current.breakdown.TRYOUT;
      if (current.total_sessions < attStats.count) {
        current.total_sessions = attStats.count;
      }
      if (attStats.lastAt && (!current.last_study_at || new Date(attStats.lastAt) > new Date(current.last_study_at))) {
        current.last_study_at = attStats.lastAt;
      }

      byUser.set(userId, current);
    }

    const entries = Array.from(byUser.values())
      .sort((a, b) => {
        if (b.total_seconds !== a.total_seconds) {
          return b.total_seconds - a.total_seconds;
        }
        return b.total_sessions - a.total_sessions;
      })
      .map((entry, idx) => ({
        ...entry,
        rank: idx + 1,
      }));

    const totalLearners = entries.length;
    const totalSecondsAll = entries.reduce((sum, e) => sum + e.total_seconds, 0);
    const highestSeconds = totalLearners > 0 ? entries[0].total_seconds : 0;
    const averageSeconds = totalLearners > 0 ? Math.round(totalSecondsAll / totalLearners) : 0;

    return NextResponse.json({
      period,
      stats: {
        totalLearners,
        totalSecondsAll,
        highestSeconds,
        averageSeconds,
      },
      entries,
    });
  } catch (err: unknown) {
    console.error('Error fetching study leaderboard:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
