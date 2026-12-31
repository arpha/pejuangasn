import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequestUser } from '@/lib/supabase-server';
import { resolveAccountPlanState, type MembershipWithPlanPrograms } from '@/lib/membership';
import {
  normalizeWhatsAppNumber,
  renderBroadcastMessage,
  sendFonnteMessage,
} from '@/lib/fonnte';

export const dynamic = 'force-dynamic';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadAdminBroadcastUsers(supabaseAdmin: any) {
  const [profilesRes, membershipsRes] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, role, subscription_status, trial_ends_at, created_at')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('user_memberships')
      .select('id, user_id, plan_id, status, expires_at, membership_plans(id, name, scope_type)'),
  ]);

  if (profilesRes.error) {
    throw new Error('Gagal memuat data profil user: ' + profilesRes.error.message);
  }

  const authMetaMap = new Map<string, string | null>();
  try {
    const { data: authUsersData } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    for (const u of authUsersData?.users || []) {
      const wa = typeof u.user_metadata?.whatsapp === 'string' ? u.user_metadata.whatsapp : null;
      authMetaMap.set(u.id, wa);
    }
  } catch {
    // Safe fallback
  }

  const membershipsByUser = new Map<string, any[]>();
  for (const m of membershipsRes.data || []) {
    const list = membershipsByUser.get(m.user_id) || [];
    list.push(m);
    membershipsByUser.set(m.user_id, list);
  }

  return (profilesRes.data || []).map((p: any) => {
    const rawMemberships = membershipsByUser.get(p.id) || [];
    const planState = resolveAccountPlanState({
      allMemberships: rawMemberships as unknown as MembershipWithPlanPrograms[],
      trialEndsAt: p.trial_ends_at || null,
      legacySubscriptionStatus: p.subscription_status,
    });

    const activePlanNames = planState.activeMemberships.map((m: any) => {
      const plan = Array.isArray(m.membership_plans) ? m.membership_plans[0] : m.membership_plans;
      return plan?.name || 'Paket Pro';
    });

    const rawWhatsapp = p.whatsapp || authMetaMap.get(p.id) || null;
    const normalizedWhatsapp = normalizeWhatsAppNumber(rawWhatsapp);

    return {
      id: p.id,
      email: p.email,
      full_name: p.full_name || 'Pejuang ASN',
      role: p.role || 'user',
      tier: planState.tier,
      active_plan_label:
        activePlanNames.length > 0
          ? activePlanNames.join(', ')
          : planState.tier === 'PRO'
          ? 'PRO Aktif'
          : planState.tier === 'TRIAL'
          ? 'Masa Trial'
          : 'Non-PRO',
      raw_whatsapp: rawWhatsapp,
      whatsapp: normalizedWhatsapp,
      created_at: p.created_at,
    };
  });
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequestUser(req);
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const [users, broadcastsRes] = await Promise.all([
      loadAdminBroadcastUsers(auth.supabaseAdmin),
      auth.supabaseAdmin
        .from('wa_broadcasts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    return NextResponse.json({
      isConfigured: Boolean(process.env.FONNTE_TOKEN?.trim()),
      users,
      history: broadcastsRes.error ? [] : broadcastsRes.data || [],
      migrationMissing: Boolean(broadcastsRes.error),
    });
  } catch (err: unknown) {
    console.error('Error loading WA broadcast data:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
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

    const fonnteToken = process.env.FONNTE_TOKEN?.trim();
    if (!fonnteToken) {
      return NextResponse.json(
        {
          error:
            'FONNTE_TOKEN belum dikonfigurasi di server (.env / Vercel). Tambahkan token Fonnte terlebih dahulu.',
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const messageTemplate = String(body.message || '').trim();
    const targetFilter = String(body.targetFilter || 'ALL').toUpperCase();
    const selectedUserIds: string[] = Array.isArray(body.selectedUserIds)
      ? body.selectedUserIds.map(String)
      : [];
    const testPhoneRaw = typeof body.testPhone === 'string' ? body.testPhone.trim() : '';

    if (!messageTemplate) {
      return NextResponse.json({ error: 'Isi pesan broadcast wajib diisi.' }, { status: 400 });
    }

    // 1. Test Send Mode (single message to admin/test number)
    if (testPhoneRaw) {
      const normalizedTest = normalizeWhatsAppNumber(testPhoneRaw);
      if (!normalizedTest) {
        return NextResponse.json(
          { error: 'Nomor WhatsApp uji coba tidak valid. Gunakan format 08xxx atau 628xxx.' },
          { status: 400 }
        );
      }

      const rendered = renderBroadcastMessage(messageTemplate, {
        nama: 'Admin KelasKuy (Uji Coba)',
        status: 'PRO',
        paket: 'Paket SKD CPNS',
      });

      const sendRes = await sendFonnteMessage({
        token: fonnteToken,
        target: normalizedTest,
        message: rendered,
      });

      if (!sendRes.ok) {
        return NextResponse.json(
          { error: 'Gagal mengirim pesan uji coba via Fonnte: ' + (sendRes.reason || 'Unknown error') },
          { status: 502 }
        );
      }

      return NextResponse.json({
        success: true,
        isTest: true,
        target: normalizedTest,
      });
    }

    // 2. Mass Broadcast Mode
    if (!title) {
      return NextResponse.json({ error: 'Judul campaign/pengumuman wajib diisi.' }, { status: 400 });
    }

    const allUsers = await loadAdminBroadcastUsers(auth.supabaseAdmin);
    const selectedSet = new Set(selectedUserIds);

    const recipients = allUsers.filter((u: any) => {
      if (!u.whatsapp) return false;
      if (selectedSet.size > 0) {
        return selectedSet.has(u.id);
      }
      if (targetFilter === 'PRO' || targetFilter === 'TRIAL' || targetFilter === 'EXPIRED') {
        return u.tier === targetFilter;
      }
      return true;
    });

    if (recipients.length === 0) {
      return NextResponse.json(
        { error: 'Tidak ada penerima dengan nomor WhatsApp valid yang dipilih.' },
        { status: 400 }
      );
    }

    const { data: broadcastRow, error: createErr } = await auth.supabaseAdmin
      .from('wa_broadcasts')
      .insert({
        title,
        message: messageTemplate,
        target_filter: selectedSet.size > 0 ? `${targetFilter}_SELECTED` : targetFilter,
        total_targets: recipients.length,
        sent_count: 0,
        failed_count: 0,
        status: 'PROCESSING',
        created_by: auth.user.id,
      })
      .select('*')
      .single();

    if (createErr || !broadcastRow) {
      return NextResponse.json(
        {
          error:
            'Gagal mencatat broadcast di database (pastikan migrasi add_wa_broadcasts.sql sudah dijalankan): ' +
            (createErr?.message || ''),
        },
        { status: 500 }
      );
    }

    let sentCount = 0;
    let failedCount = 0;
    const logsToInsert: any[] = [];

    for (let i = 0; i < recipients.length; i++) {
      const recipient = recipients[i];
      const rendered = renderBroadcastMessage(messageTemplate, {
        nama: recipient.full_name,
        status: recipient.tier,
        paket: recipient.active_plan_label,
      });

      const res = await sendFonnteMessage({
        token: fonnteToken,
        target: recipient.whatsapp,
        message: rendered,
        delaySeconds: '2',
      });

      if (res.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
      }

      logsToInsert.push({
        broadcast_id: broadcastRow.id,
        user_id: recipient.id,
        recipient_name: recipient.full_name,
        whatsapp_number: recipient.whatsapp,
        rendered_message: rendered,
        status: res.ok ? 'SENT' : 'FAILED',
        error_message: res.ok ? null : res.reason || 'Fonnte rejected request',
        provider_response: res.raw || null,
      });

      // Small pacing delay between API requests
      if (i < recipients.length - 1) {
        await sleep(400);
      }
    }

    if (logsToInsert.length > 0) {
      await auth.supabaseAdmin.from('wa_broadcast_logs').insert(logsToInsert);
    }

    const finalStatus = sentCount === 0 && failedCount > 0 ? 'FAILED' : 'COMPLETED';
    const { data: updatedBroadcast } = await auth.supabaseAdmin
      .from('wa_broadcasts')
      .update({
        sent_count: sentCount,
        failed_count: failedCount,
        status: finalStatus,
      })
      .eq('id', broadcastRow.id)
      .select('*')
      .single();

    return NextResponse.json({
      success: true,
      broadcast: updatedBroadcast || broadcastRow,
      sentCount,
      failedCount,
      totalTargets: recipients.length,
    });
  } catch (err: unknown) {
    console.error('Error sending WA broadcast:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
