import { normalizeWhatsAppNumber, sendFonnteMessage } from '@/lib/fonnte';

const WIB_TIME_ZONE = 'Asia/Jakarta';

export function formatWIBDateTime(isoString?: string | null): string {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted.replace(',', '')} WIB`;
}

export function formatWIBTime(isoString?: string | null): string {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted} WIB`;
}

export interface SendTryoutReminderParams {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any;
  fonnteToken: string;
  baseUrl: string;
  packageId: string;
  packageTitle: string;
  sessionId?: string | null;
  sessionName?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  createdBy?: string | null;
  customMessage?: string;
}

export interface SendTryoutReminderResult {
  packageId: string;
  sessionId: string | null;
  totalTargets: number;
  sentCount: number;
  failedCount: number;
  broadcastId: string | null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendTryoutOpeningReminder(
  params: SendTryoutReminderParams
): Promise<SendTryoutReminderResult> {
  const {
    supabaseAdmin,
    fonnteToken,
    baseUrl,
    packageId,
    packageTitle,
    sessionId = null,
    sessionName = null,
    startTime = null,
    endTime = null,
    createdBy = null,
    customMessage,
  } = params;

  // 1. Load enrollments for this package (and session if specified)
  let enrollQuery = supabaseAdmin
    .from('package_enrollments')
    .select('user_id, session_id')
    .eq('package_id', packageId);

  if (sessionId) {
    enrollQuery = enrollQuery.eq('session_id', sessionId);
  }

  const [{ data: enrollments }, { data: attempts }] = await Promise.all([
    enrollQuery,
    supabaseAdmin
      .from('exam_attempts')
      .select('user_id')
      .eq('exam_id', packageId),
  ]);

  const startedUsers = new Set<string>(
    (attempts || []).map((a: { user_id: string }) => a.user_id)
  );
  const pendingUserIds = Array.from(
    new Set<string>(
      (enrollments || [])
        .map((e: { user_id: string }) => e.user_id)
        .filter((uid: string) => uid && !startedUsers.has(uid))
    )
  );

  if (pendingUserIds.length === 0) {
    return {
      packageId,
      sessionId,
      totalTargets: 0,
      sentCount: 0,
      failedCount: 0,
      broadcastId: null,
    };
  }

  // 2. Load profiles & auth user_metadata for WhatsApp numbers
  const { data: profiles } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name')
    .in('id', pendingUserIds);

  const authWaMap = new Map<string, string | null>();
  try {
    const { data: authUsersData } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    for (const u of authUsersData?.users || []) {
      const wa =
        typeof u.user_metadata?.whatsapp === 'string'
          ? u.user_metadata.whatsapp
          : null;
      authWaMap.set(u.id, wa);
    }
  } catch {
    // Safe fallback
  }

  const targets: Array<{
    userId: string;
    fullName: string;
    whatsapp: string;
  }> = [];

  for (const p of profiles || []) {
    const normalized = normalizeWhatsAppNumber(
      (p as { whatsapp?: string | null }).whatsapp || authWaMap.get(p.id) || null
    );
    if (!normalized) continue;
    targets.push({
      userId: p.id,
      fullName: (p.full_name || 'Pejuang ASN').trim() || 'Pejuang ASN',
      whatsapp: normalized,
    });
  }

  if (targets.length === 0) {
    return {
      packageId,
      sessionId,
      totalTargets: 0,
      sentCount: 0,
      failedCount: 0,
      broadcastId: null,
    };
  }

  const directExamUrl = `${baseUrl.replace(/\/$/, '')}/tryout/${packageId}/exam`;
  const scheduleLabel =
    startTime && endTime
      ? `${formatWIBDateTime(startTime)} – ${formatWIBTime(endTime)}`
      : startTime
      ? formatWIBDateTime(startTime)
      : 'Sedang berlangsung (WIB)';
  const sessionLine = sessionName ? `\n📌 Sesi: *${sessionName}*` : '';

  const defaultTemplate =
    `Halo *{nama}*! 👋\n\n` +
    `⏰ *TRYOUT AKBAR SUDAH DIBUKA!*\n` +
    `📝 Paket: *${packageTitle}*${sessionLine}\n` +
    `🕒 Jadwal: ${scheduleLabel}\n\n` +
    `Yuk segera masuk dan mulai kerjakan sekarang agar tidak ketinggalan:\n` +
    `👉 ${directExamUrl}\n\n` +
    `Semangat berjuang, Pejuang ASN! 💪`;

  const messageTemplate = customMessage?.trim() || defaultTemplate;

  // 3. Create broadcast record for auditability
  const { data: broadcastRow } = await supabaseAdmin
    .from('wa_broadcasts')
    .insert({
      title: `Pengingat Tryout: ${packageTitle}${sessionName ? ` (${sessionName})` : ''}`,
      message: messageTemplate,
      target_filter: sessionId ? `TRYOUT_SESSION:${sessionId}` : `TRYOUT:${packageId}`,
      total_targets: targets.length,
      sent_count: 0,
      failed_count: 0,
      status: 'PROCESSING',
      created_by: createdBy,
    })
    .select('id')
    .single();

  const broadcastId = broadcastRow?.id || null;
  let sentCount = 0;
  let failedCount = 0;
  const logs: Array<Record<string, unknown>> = [];

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const rendered = messageTemplate
      .replace(/\{nama\}/gi, t.fullName)
      .replace(/\{nama_tryout\}/gi, packageTitle)
      .replace(/\{nama_sesi\}/gi, sessionName || '-')
      .replace(/\{jadwal\}/gi, scheduleLabel)
      .replace(/\{link_tryout\}/gi, directExamUrl);

    const res = await sendFonnteMessage({
      token: fonnteToken,
      target: t.whatsapp,
      message: rendered,
    });

    if (res.ok) sentCount++;
    else failedCount++;

    if (broadcastId) {
      logs.push({
        broadcast_id: broadcastId,
        user_id: t.userId,
        recipient_name: t.fullName,
        whatsapp_number: t.whatsapp,
        rendered_message: rendered,
        status: res.ok ? 'SENT' : 'FAILED',
        error_message: res.ok ? null : res.reason || 'Gagal mengirim pesan',
        provider_response: res.raw ?? null,
      });
    }

    if (i < targets.length - 1) {
      await sleep(300);
    }
  }

  if (broadcastId) {
    if (logs.length > 0) {
      await supabaseAdmin.from('wa_broadcast_logs').insert(logs);
    }
    await supabaseAdmin
      .from('wa_broadcasts')
      .update({
        sent_count: sentCount,
        failed_count: failedCount,
        status: sentCount > 0 ? 'COMPLETED' : 'FAILED',
      })
      .eq('id', broadcastId);
  }

  return {
    packageId,
    sessionId,
    totalTargets: targets.length,
    sentCount,
    failedCount,
    broadcastId,
  };
}
