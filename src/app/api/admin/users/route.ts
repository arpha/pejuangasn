import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { resolveAccountPlanState, type MembershipWithPlanPrograms } from '@/lib/membership';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const [
      profilesRes,
      membershipsRes,
      enrollmentsRes,
      studyLogsRes,
      attemptsRes,
    ] = await Promise.all([
      auth.supabaseAdmin
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false }),
      auth.supabaseAdmin
        .from('user_memberships')
        .select('id, user_id, plan_id, status, starts_at, expires_at, created_at, membership_plans(id, name, slug, duration_days, scope_type)')
        .order('created_at', { ascending: false }),
      auth.supabaseAdmin
        .from('package_enrollments')
        .select('id, user_id, package_id, packages(id, title, category)'),
      auth.supabaseAdmin
        .from('study_logs')
        .select('id, user_id, activity_type, title, duration_seconds, created_at')
        .order('created_at', { ascending: false }),
      auth.supabaseAdmin
        .from('exam_attempts')
        .select('id, user_id, exam_id, status, score_twk, score_tiu, score_tkp, score_total, is_passed, section_scores, started_at, completed_at, packages(id, title, category, scoring_mode)')
        .eq('status', 'COMPLETED')
        .order('completed_at', { ascending: false }),
    ]);

    if (profilesRes.error) {
      return NextResponse.json(
        { error: 'Gagal memuat data pengguna: ' + profilesRes.error.message },
        { status: 500 }
      );
    }

    // Optional auth.users metadata lookup (for whatsapp / last_sign_in_at)
    const authMetaMap = new Map<string, { whatsapp?: string | null; lastSignInAt?: string | null }>();
    try {
      const { data: authUsersData } = await auth.supabaseAdmin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      for (const u of authUsersData?.users || []) {
        authMetaMap.set(u.id, {
          whatsapp: typeof u.user_metadata?.whatsapp === 'string' ? u.user_metadata.whatsapp : null,
          lastSignInAt: u.last_sign_in_at || null,
        });
      }
    } catch {
      // Safe fallback if auth admin listing is unavailable
    }

    // Group memberships by user_id
    const membershipsByUser = new Map<string, any[]>();
    for (const m of membershipsRes.data || []) {
      const list = membershipsByUser.get(m.user_id) || [];
      list.push(m);
      membershipsByUser.set(m.user_id, list);
    }

    // Group package enrollments by user_id
    const enrollmentsByUser = new Map<string, any[]>();
    for (const e of enrollmentsRes.data || []) {
      const list = enrollmentsByUser.get(e.user_id) || [];
      const pkg = Array.isArray(e.packages) ? e.packages[0] : e.packages;
      list.push({
        id: e.id,
        package_id: e.package_id,
        title: pkg?.title || 'Paket Tryout',
        category: pkg?.category || null,
      });
      enrollmentsByUser.set(e.user_id, list);
    }

    // Group & aggregate study logs by user_id
    const studyByUser = new Map<
      string,
      {
        totalSeconds: number;
        totalSessions: number;
        breakdown: { MATERI: number; LATIHAN: number; TRYOUT: number };
        lastStudyAt: string | null;
        recentLogs: Array<{
          id: string;
          activity_type: string;
          title: string | null;
          duration_seconds: number;
          created_at: string;
        }>;
      }
    >();

    for (const log of studyLogsRes.data || []) {
      const existing = studyByUser.get(log.user_id) || {
        totalSeconds: 0,
        totalSessions: 0,
        breakdown: { MATERI: 0, LATIHAN: 0, TRYOUT: 0 },
        lastStudyAt: null,
        recentLogs: [],
      };
      const secs = Number(log.duration_seconds || 0);
      existing.totalSeconds += secs;
      existing.totalSessions += 1;
      if (log.activity_type === 'MATERI' || log.activity_type === 'LATIHAN' || log.activity_type === 'TRYOUT') {
        const actType: 'MATERI' | 'LATIHAN' | 'TRYOUT' = log.activity_type;
        existing.breakdown[actType] += secs;
      }
      if (!existing.lastStudyAt) {
        existing.lastStudyAt = log.created_at;
      }
      if (existing.recentLogs.length < 15) {
        existing.recentLogs.push({
          id: log.id,
          activity_type: log.activity_type,
          title: log.title,
          duration_seconds: secs,
          created_at: log.created_at,
        });
      }
      studyByUser.set(log.user_id, existing);
    }

    // Aggregate completed exam attempts & scores by user_id
    const attemptsByUser = new Map<
      string,
      {
        completed: number;
        passed: number;
        bestScore: number | null;
        results: Array<{
          id: string;
          exam_id: string;
          package_title: string;
          package_category: string | null;
          scoring_mode: string;
          score_twk: number;
          score_tiu: number;
          score_tkp: number;
          score_total: number;
          is_passed: boolean;
          section_scores: Record<string, any> | null;
          completed_at: string | null;
        }>;
      }
    >();
    for (const att of attemptsRes.data || []) {
      const cur = attemptsByUser.get(att.user_id) || {
        completed: 0,
        passed: 0,
        bestScore: null,
        results: [],
      };
      const total = Number(att.score_total || 0);
      cur.completed += 1;
      if (att.is_passed) cur.passed += 1;
      if (cur.bestScore === null || total > cur.bestScore) {
        cur.bestScore = total;
      }
      const pkg = Array.isArray(att.packages) ? att.packages[0] : att.packages;
      if (cur.results.length < 30) {
        cur.results.push({
          id: att.id,
          exam_id: att.exam_id,
          package_title: pkg?.title || 'Paket Tryout',
          package_category: pkg?.category || null,
          scoring_mode: pkg?.scoring_mode || 'SKD_BKN',
          score_twk: Number(att.score_twk || 0),
          score_tiu: Number(att.score_tiu || 0),
          score_tkp: Number(att.score_tkp || 0),
          score_total: total,
          is_passed: Boolean(att.is_passed),
          section_scores: att.section_scores || null,
          completed_at: att.completed_at || att.started_at || null,
        });
      }
      attemptsByUser.set(att.user_id, cur);
    }

    const users = (profilesRes.data || []).map((p: any) => {
      const rawMemberships = membershipsByUser.get(p.id) || [];
      const planState = resolveAccountPlanState({
        allMemberships: rawMemberships as unknown as MembershipWithPlanPrograms[],
        trialEndsAt: p.trial_ends_at || null,
        legacySubscriptionStatus: p.subscription_status,
      });

      const formatMembership = (m: any) => {
        const plan = Array.isArray(m.membership_plans) ? m.membership_plans[0] : m.membership_plans;
        return {
          id: m.id,
          plan_id: m.plan_id,
          plan_name: plan?.name || 'Paket Keanggotaan',
          status: m.status,
          starts_at: m.starts_at,
          expires_at: m.expires_at,
        };
      };

      const study = studyByUser.get(p.id) || {
        totalSeconds: 0,
        totalSessions: 0,
        breakdown: { MATERI: 0, LATIHAN: 0, TRYOUT: 0 },
        lastStudyAt: null,
        recentLogs: [],
      };
      const attemptStats = attemptsByUser.get(p.id) || {
        completed: 0,
        passed: 0,
        bestScore: null,
        results: [],
      };
      const authMeta = authMetaMap.get(p.id);

      return {
        id: p.id,
        email: p.email,
        full_name: p.full_name || '',
        whatsapp: p.whatsapp || authMeta?.whatsapp || null,
        role: p.role || 'user',
        gender: p.gender || null,
        province: p.province || null,
        regency: p.regency || null,
        address: p.address || null,
        subscription_status: p.subscription_status,
        tier: planState.tier,
        trial_ends_at: planState.trialEndsAt,
        trial_days_remaining: planState.trialDaysRemaining,
        active_memberships: planState.activeMemberships.map(formatMembership),
        expired_memberships: planState.expiredMemberships.map(formatMembership),
        enrolled_packages: enrollmentsByUser.get(p.id) || [],
        total_study_seconds: study.totalSeconds,
        total_study_sessions: study.totalSessions,
        study_breakdown: study.breakdown,
        last_study_at: study.lastStudyAt,
        recent_study_logs: study.recentLogs,
        completed_tryouts: attemptStats.completed,
        passed_tryouts: attemptStats.passed,
        best_tryout_score: attemptStats.bestScore,
        tryout_results: attemptStats.results,
        created_at: p.created_at,
        last_login_at: p.last_login_at || authMeta?.lastSignInAt || null,
      };
    });

    return NextResponse.json({ users });
  } catch (err: unknown) {
    console.error('Error fetching admin users:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
