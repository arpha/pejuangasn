import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateRequestUser,
  createSupabaseAdminClient,
} from '@/lib/supabase-server';
import { sendTryoutOpeningReminder } from '@/lib/tryout-reminders';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isAuthorizedCron(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const authHeader = req.headers.get('authorization');
  if (authHeader === `Bearer ${cronSecret}`) return true;
  const querySecret = req.nextUrl.searchParams.get('secret');
  return querySecret === cronSecret;
}

function resolveBaseUrl(req: NextRequest): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (envUrl) return envUrl.replace(/\/$/, '');
  const origin = req.nextUrl.origin;
  if (origin) return origin.replace(/\/$/, '');
  return 'https://kelaskuy.com';
}

/**
 * Automatic cron endpoint: checks Tryout Kelompok packages/sessions that have
 * just opened (start_time <= NOW() < end_time) and have not sent opening WA notifications yet.
 */
export async function GET(req: NextRequest) {
  try {
    let isAuthorized = isAuthorizedCron(req);
    let adminUserId: string | null = null;

    if (!isAuthorized) {
      const { user, profile, supabaseAdmin } = await authenticateRequestUser(req);
      if (user && profile?.role === 'admin') {
        isAuthorized = true;
        adminUserId = user.id;
      } else if (!process.env.CRON_SECRET && req.headers.get('x-vercel-cron') === '1') {
        isAuthorized = true;
      }
      if (!isAuthorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      void supabaseAdmin;
    }

    const fonnteToken = process.env.FONNTE_TOKEN;
    if (!fonnteToken) {
      return NextResponse.json(
        { error: 'FONNTE_TOKEN belum dikonfigurasi di environment server.' },
        { status: 500 }
      );
    }

    const supabaseAdmin = createSupabaseAdminClient();
    const baseUrl = resolveBaseUrl(req);
    const nowIso = new Date().toISOString();

    const results = [];

    // 1. Check multi-session Tryout Kelompok sessions that are currently open & unnotified
    const { data: openSessions } = await supabaseAdmin
      .from('package_sessions')
      .select('id, package_id, name, start_time, end_time, opening_notified_at, packages(id, title, category)')
      .lte('start_time', nowIso)
      .gt('end_time', nowIso)
      .is('opening_notified_at', null);

    const packagesWithSessions = new Set<string>();
    for (const sess of openSessions || []) {
      const pkg = Array.isArray(sess.packages) ? sess.packages[0] : sess.packages;
      if (!pkg || pkg.category !== 'KELOMPOK') continue;
      packagesWithSessions.add(pkg.id);

      const res = await sendTryoutOpeningReminder({
        supabaseAdmin,
        fonnteToken,
        baseUrl,
        packageId: pkg.id,
        packageTitle: pkg.title,
        sessionId: sess.id,
        sessionName: sess.name,
        startTime: sess.start_time,
        endTime: sess.end_time,
        createdBy: adminUserId,
      });

      await supabaseAdmin
        .from('package_sessions')
        .update({ opening_notified_at: new Date().toISOString() })
        .eq('id', sess.id);

      results.push({ type: 'session', ...res });
    }

    // 2. Check single-schedule KELOMPOK packages (those without package_sessions)
    const { data: openPackages } = await supabaseAdmin
      .from('packages')
      .select('id, title, category, start_time, end_time, opening_notified_at')
      .eq('category', 'KELOMPOK')
      .lte('start_time', nowIso)
      .gt('end_time', nowIso)
      .is('opening_notified_at', null);

    for (const pkg of openPackages || []) {
      if (packagesWithSessions.has(pkg.id)) continue;

      const { count: sessionCount } = await supabaseAdmin
        .from('package_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('package_id', pkg.id);

      if ((sessionCount || 0) > 0) continue;

      const res = await sendTryoutOpeningReminder({
        supabaseAdmin,
        fonnteToken,
        baseUrl,
        packageId: pkg.id,
        packageTitle: pkg.title,
        startTime: pkg.start_time,
        endTime: pkg.end_time,
        createdBy: adminUserId,
      });

      await supabaseAdmin
        .from('packages')
        .update({ opening_notified_at: new Date().toISOString() })
        .eq('id', pkg.id);

      results.push({ type: 'package', ...res });
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (err) {
    console.error('Cron tryout reminders error:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Gagal memproses pengingat tryout' },
      { status: 500 }
    );
  }
}

/**
 * Manual trigger from Admin Tryout page to send immediate WA reminder to enrolled
 * participants who haven't started yet.
 */
export async function POST(req: NextRequest) {
  try {
    const { user, profile, supabaseAdmin } = await authenticateRequestUser(req);
    if (!user || profile?.role !== 'admin') {
      return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
    }

    const fonnteToken = process.env.FONNTE_TOKEN;
    if (!fonnteToken) {
      return NextResponse.json(
        { error: 'FONNTE_TOKEN belum dikonfigurasi di environment server.' },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const packageId = body?.packageId as string | undefined;
    const sessionId = (body?.sessionId as string | undefined) || null;
    const customMessage = body?.message as string | undefined;

    if (!packageId) {
      return NextResponse.json({ error: 'packageId wajib diisi' }, { status: 400 });
    }

    const { data: pkg } = await supabaseAdmin
      .from('packages')
      .select('id, title, start_time, end_time')
      .eq('id', packageId)
      .maybeSingle();

    if (!pkg) {
      return NextResponse.json({ error: 'Paket tidak ditemukan' }, { status: 404 });
    }

    let sessionName: string | null = null;
    let startTime: string | null = pkg.start_time;
    let endTime: string | null = pkg.end_time;

    if (sessionId) {
      const { data: sess } = await supabaseAdmin
        .from('package_sessions')
        .select('id, name, start_time, end_time')
        .eq('id', sessionId)
        .maybeSingle();
      if (sess) {
        sessionName = sess.name;
        startTime = sess.start_time;
        endTime = sess.end_time;
      }
    }

    const result = await sendTryoutOpeningReminder({
      supabaseAdmin,
      fonnteToken,
      baseUrl: resolveBaseUrl(req),
      packageId: pkg.id,
      packageTitle: pkg.title,
      sessionId,
      sessionName,
      startTime,
      endTime,
      createdBy: user.id,
      customMessage,
    });

    return NextResponse.json({ success: true, result });
  } catch (err) {
    console.error('Manual tryout reminder error:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Gagal mengirim pengingat' },
      { status: 500 }
    );
  }
}
