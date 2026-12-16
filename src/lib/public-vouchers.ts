import { createClient } from '@supabase/supabase-js';
import type { MembershipPlan } from '@/types';

export interface PublicPromoVoucher {
  id: string;
  code: string;
  discount_percent: number;
  discount_nominal: number;
  valid_until: string | null;
  remaining_quota: number | null;
  plan_names: string[];
}

/**
 * Fetches currently active, non-expired, and quota-available promo vouchers for the public landing page.
 */
export async function getActivePublicVouchers(
  plans: Pick<MembershipPlan, 'id' | 'name'>[] = []
): Promise<PublicPromoVoucher[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceOrAnonKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !serviceOrAnonKey) {
    return [];
  }

  try {
    const supabase = createClient(url, serviceOrAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error } = await supabase
      .from('vouchers')
      .select('id, code, discount_percent, discount_nominal, valid_until, max_usages, used_count, applicable_plan_ids, is_active')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error || !data) {
      return [];
    }

    const nowMs = Date.now();
    const planNameMap = new Map(plans.map((p) => [p.id, p.name]));

    return data
      .filter((v) => {
        if (!v.is_active) return false;
        if (v.valid_until && new Date(v.valid_until).getTime() <= nowMs) return false;
        if (v.max_usages !== null && v.max_usages !== undefined) {
          if ((v.used_count || 0) >= v.max_usages) return false;
        }
        return (v.discount_percent || 0) > 0 || (v.discount_nominal || 0) > 0;
      })
      .map((v) => {
        const remainingQuota =
          v.max_usages !== null && v.max_usages !== undefined
            ? Math.max(0, v.max_usages - (v.used_count || 0))
            : null;

        const planIds: string[] = Array.isArray(v.applicable_plan_ids)
          ? v.applicable_plan_ids
          : [];
        const planNames = planIds
          .map((id) => planNameMap.get(id))
          .filter((name): name is string => Boolean(name));

        return {
          id: v.id,
          code: v.code,
          discount_percent: v.discount_percent || 0,
          discount_nominal: v.discount_nominal || 0,
          valid_until: v.valid_until || null,
          remaining_quota: remainingQuota,
          plan_names: planNames,
        };
      });
  } catch {
    return [];
  }
}
