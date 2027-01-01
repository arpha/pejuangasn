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

  const { data: pkg, error } = await supabase
    .from('packages')
    .select('*')
    .eq('id', packageId)
    .maybeSingle();

  if (error || !pkg) return null;

  const { data: sessions } = await supabase
    .from('package_sessions')
    .select('*')
    .eq('package_id', packageId)
    .order('sort_order', { ascending: true })
    .order('start_time', { ascending: true });

  return {
    pkg: pkg as Package,
    sessions: (sessions || []) as PackageSession[],
  };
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
