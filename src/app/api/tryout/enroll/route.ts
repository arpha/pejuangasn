import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { hasProgramAccess, resolveAccountPlanState, type MembershipWithPlanPrograms } from '@/lib/membership';

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const packageId = typeof body.packageId === 'string' ? body.packageId.trim() : '';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    if (!packageId) {
      return NextResponse.json({ error: 'Package ID wajib diisi' }, { status: 400 });
    }

    const client = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? auth.supabaseAdmin
      : auth.supabaseUserClient || auth.supabaseAdmin;

    const { data: pkg, error: pkgErr } = await client
      .from('packages')
      .select('*')
      .eq('id', packageId)
      .single();

    if (pkgErr || !pkg) {
      return NextResponse.json({ error: 'Paket tryout tidak ditemukan' }, { status: 404 });
    }

    if (pkg.category !== 'KELOMPOK') {
      return NextResponse.json({ error: 'Pendaftaran tiket hanya berlaku untuk Tryout Kelompok' }, { status: 400 });
    }

    // Check if user is already enrolled
    const { data: existingEnrollment } = await client
      .from('package_enrollments')
      .select('id')
      .eq('user_id', auth.user.id)
      .eq('package_id', packageId)
      .maybeSingle();

    if (existingEnrollment) {
      return NextResponse.json({ success: true, alreadyEnrolled: true });
    }

    // Verify free or INCLUDED_IN_MEMBERSHIP eligibility
    const { data: profileRow } = await client
      .from('profiles')
      .select('subscription_status, trial_ends_at')
      .eq('id', auth.user.id)
      .maybeSingle();

    const { data: memberships } = await client
      .from('user_memberships')
      .select('*, membership_plans(*, membership_plan_programs(program_id))')
      .eq('user_id', auth.user.id);

    const planState = resolveAccountPlanState({
      allMemberships: (memberships || []) as MembershipWithPlanPrograms[],
      trialEndsAt: profileRow?.trial_ends_at || null,
      legacySubscriptionStatus: profileRow?.subscription_status || null,
    });

    const includedInMembership =
      pkg.group_access_mode === 'INCLUDED_IN_MEMBERSHIP' &&
      hasProgramAccess({
        programId: pkg.program_id,
        activeMemberships: planState.activeMemberships,
        trialEndsAt: profileRow?.trial_ends_at || null,
        legacySubscriptionStatus: profileRow?.subscription_status || null,
        hasMembershipHistory: planState.hasMembershipHistory,
      });

    const isFree = !pkg.price || pkg.price <= 0 || pkg.group_access_mode === 'FREE_ALL_USERS';
    if (!isFree && !includedInMembership) {
      return NextResponse.json(
        { error: 'Paket ini berbayar. Silakan selesaikan pembayaran tiket terlebih dahulu.' },
        { status: 400 }
      );
    }

    // Check if package uses multi-session schedule
    let validSessionId: string | null = null;
    try {
      const { data: pkgSessions } = await client
        .from('package_sessions')
        .select('id, name, end_time, max_participants')
        .eq('package_id', packageId);

      if (pkgSessions && pkgSessions.length > 0) {
        if (!sessionId) {
          return NextResponse.json(
            { error: 'Silakan pilih sesi jadwal ujian terlebih dahulu.' },
            { status: 400 }
          );
        }
        const chosenSession = pkgSessions.find((s) => s.id === sessionId);
        if (!chosenSession) {
          return NextResponse.json(
            { error: 'Sesi ujian yang dipilih tidak valid.' },
            { status: 400 }
          );
        }
        if (chosenSession.end_time && new Date() > new Date(chosenSession.end_time)) {
          return NextResponse.json(
            { error: `Pendaftaran untuk ${chosenSession.name} sudah ditutup karena sesi telah berakhir.` },
            { status: 400 }
          );
        }
        const sessMax = Number(chosenSession.max_participants || 0);
        if (sessMax > 0) {
          const { count: sessCount } = await auth.supabaseAdmin
            .from('package_enrollments')
            .select('*', { count: 'exact', head: true })
            .eq('session_id', chosenSession.id);
          if ((sessCount || 0) >= sessMax) {
            return NextResponse.json(
              { error: `Maaf, kuota peserta untuk ${chosenSession.name} (${sessMax} orang) sudah penuh.` },
              { status: 400 }
            );
          }
        }
        validSessionId = chosenSession.id;
      }
    } catch {
      // Ignore silently if package_sessions table has not been migrated yet
    }

    // Enforce overall registration quota if max_participants is set
    const maxParticipants = Number(pkg.max_participants || 0);
    if (maxParticipants > 0) {
      const { count } = await auth.supabaseAdmin
        .from('package_enrollments')
        .select('*', { count: 'exact', head: true })
        .eq('package_id', packageId);

      if ((count || 0) >= maxParticipants) {
        return NextResponse.json(
          { error: `Maaf, kuota peserta (${maxParticipants} orang) untuk tryout kelompok ini sudah penuh.` },
          { status: 400 }
        );
      }
    }

    const insertPayload: Record<string, unknown> = {
      user_id: auth.user.id,
      package_id: packageId,
    };
    if (validSessionId) {
      insertPayload.session_id = validSessionId;
    }

    const { error: insertErr } = await client
      .from('package_enrollments')
      .insert(insertPayload);

    if (insertErr) {
      return NextResponse.json(
        { error: 'Gagal mendaftarkan peserta: ' + insertErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const error = err as Error;
    return NextResponse.json(
      { error: error.message || 'Terjadi kesalahan server' },
      { status: 500 }
    );
  }
}
