export interface FonnteSendResult {
  ok: boolean;
  reason?: string;
  raw?: unknown;
}

/**
 * Normalizes Indonesian WhatsApp numbers into 628xxxx format.
 * Returns null if the number is empty or clearly invalid.
 */
export function normalizeWhatsAppNumber(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

/**
 * Replaces personalization placeholders ({nama}, {status}, {paket}) in a broadcast template.
 */
export function renderBroadcastMessage(
  template: string,
  vars: {
    nama?: string | null;
    status?: string | null;
    paket?: string | null;
  }
): string {
  const safeName = (vars.nama || 'Pejuang ASN').trim() || 'Pejuang ASN';
  const safeStatus = (vars.status || '-').trim();
  const safePaket = (vars.paket || 'Belum Berlangganan').trim();

  return template
    .replace(/\{nama\}/gi, safeName)
    .replace(/\{status\}/gi, safeStatus)
    .replace(/\{paket\}/gi, safePaket);
}

/**
 * Sends a single WhatsApp message through Fonnte API (https://api.fonnte.com/send).
 */
export async function sendFonnteMessage(params: {
  token: string;
  target: string;
  message: string;
  delaySeconds?: string;
}): Promise<FonnteSendResult> {
  try {
    const form = new URLSearchParams();
    form.set('target', params.target);
    form.set('message', params.message);
    form.set('countryCode', '62');
    if (params.delaySeconds) {
      form.set('delay', params.delaySeconds);
    }

    const res = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: {
        Authorization: params.token,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const json = await res.json().catch(() => ({}));
    const isSuccess = res.ok && json?.status === true;

    return {
      ok: Boolean(isSuccess),
      reason:
        typeof json?.reason === 'string'
          ? json.reason
          : typeof json?.detail === 'string'
          ? json.detail
          : !res.ok
          ? `HTTP ${res.status}`
          : undefined,
      raw: json,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Network error calling Fonnte API',
    };
  }
}
