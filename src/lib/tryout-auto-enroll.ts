import { supabase } from '@/lib/supabase';
import type { Package, PackageSession } from '@/types';

export interface TryoutInviteContext {
  pkg: Package;
  sessions: PackageSession[];
}

export async function fetchTryoutInviteContext(
  packageId: string
): Promise<TryoutInviteContext | null> {
  if (!packageId) return null;

  try {
    const res = await fetch(`/api/tryout/invite/${encodeURIComponent(packageId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.pkg) return null;
    return {
      pkg: json.pkg as Package,
      sessions: (json.sessions || []) as PackageSession[],
    };
  } catch {
    return null;
  }
}

/**
 * Completes Tryout Kelompok enrollment right after login/register and returns
 * the target path to redirect the user to.
 */
export async function completeTryoutAutoEnroll(params: {
  pkg: Package;
  sessionId?: string | null;
  accessToken?: string | null;
}): Promise<{ redirectTo: string; enrolled: boolean; message?: string }> {
  const { pkg, sessionId, accessToken } = params;
  const sessionParam = sessionId
    ? `&checkoutSessionId=${encodeURIComponent(sessionId)}`
    : '';

  const isFreeOrIncluded =
    !pkg.price ||
    pkg.price <= 0 ||
    pkg.group_access_mode === 'FREE_ALL_USERS' ||
    pkg.group_access_mode === 'INCLUDED_IN_MEMBERSHIP';

  if (!isFreeOrIncluded) {
    return {
      redirectTo: `/profil?tab=paket&checkoutPackageId=${pkg.id}${sessionParam}`,
      enrolled: false,
      message: 'Akun siap! Silakan selesaikan pembayaran tiket Tryout Akbar.',
    };
  }

  let token = accessToken;
  if (!token) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    token = session?.access_token || null;
  }

  if (!token) {
    return {
      redirectTo: '/tryout?tab=kelompok',
      enrolled: false,
    };
  }

  try {
    const res = await fetch('/api/tryout/enroll', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        packageId: pkg.id,
        sessionId: sessionId || undefined,
      }),
    });

    if (res.ok) {
      return {
        redirectTo: '/tryout?tab=kelompok',
        enrolled: true,
        message: `Akun aktif & Anda langsung terdaftar di "${pkg.title}"!`,
      };
    }

    const json = await res.json().catch(() => ({}));
    if (pkg.group_access_mode === 'INCLUDED_IN_MEMBERSHIP' && (pkg.price || 0) > 0) {
      return {
        redirectTo: `/profil?tab=paket&checkoutPackageId=${pkg.id}${sessionParam}`,
        enrolled: false,
        message: 'Akun aktif! Silakan lanjutkan pembelian tiket Tryout.',
      };
    }

    return {
      redirectTo: '/tryout?tab=kelompok',
      enrolled: false,
      message: json.error || undefined,
    };
  } catch {
    return {
      redirectTo: '/tryout?tab=kelompok',
      enrolled: false,
    };
  }
}

/**
 * Shares a Tryout Akbar invite link via the Web Share API when supported,
 * falling back to copying the invite URL to the clipboard.
 */
export async function shareTryoutInvite(params: {
  packageId: string;
  title: string;
  sessionId?: string | null;
}): Promise<'shared' | 'copied' | 'cancelled'> {
  if (typeof window === 'undefined') return 'cancelled';

  const sessionQuery = params.sessionId
    ? `?session=${encodeURIComponent(params.sessionId)}`
    : '';
  const url = `${window.location.origin}/tryout-akbar/${params.packageId}${sessionQuery}`;
  const shareText = `Yuk ikut "${params.title}" di KelasKuy! Daftar & langsung dapat tiket tryout di sini:`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title,
        text: shareText,
        url,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  await navigator.clipboard.writeText(url);
  return 'copied';
}
