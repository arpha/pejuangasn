import type { SupabaseClient } from '@supabase/supabase-js';
import type { MembershipPlan, PlanUpgradeDiscount, UserMembership, Voucher } from '@/types';

export interface PricingCalculationInput {
  basePrice: number;
  memberPrice?: number | null;
  hasActiveMembership?: boolean;
  activePlanIds?: string[];
  activeGroupTypes?: string[];
  upgradeDiscounts?: PlanUpgradeDiscount[];
  planId?: string | null;
  voucher?: Pick<Voucher, 'discount_percent' | 'discount_nominal' | 'applicable_plan_ids'> | null;
  paymentType: 'bank_transfer' | 'qris' | 'manual_transfer' | 'duitku';
  uniqueCode?: number;
  overrideTransactionFee?: number;
}

export interface PricingCalculationResult {
  basePrice: number;
  memberDiscount: number;
  voucherDiscount: number;
  finalProductPrice: number;
  transactionFee: number;
  totalAmount: number;
  isMemberPriceApplied: boolean;
}

export type AccountPlanTier = 'PRO' | 'TRIAL' | 'EXPIRED';

/**
 * Checks whether a user membership record is currently active and not expired.
 */
export function isMembershipCurrentlyActive(membership: Pick<UserMembership, 'status' | 'expires_at'>): boolean {
  if (membership.status !== 'ACTIVE') return false;
  if (!membership.expires_at) return true;
  return new Date(membership.expires_at).getTime() > Date.now();
}

/**
 * Checks whether the 3-day account trial window is currently active.
 */
export function isTrialCurrentlyActive(trialEndsAt?: string | null): boolean {
  if (!trialEndsAt) return false;
  return new Date(trialEndsAt).getTime() > Date.now();
}

export interface MembershipWithPlanPrograms {
  id?: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  expires_at: string | null;
  plan_id: string;
  membership_plans?: {
    id: string;
    name?: string;
    scope_type?: 'SELECTED_PROGRAMS' | 'GROUP_ALL_SKB' | 'ALL_PROGRAMS';
    membership_plan_programs?: Array<{
      program_id: string;
      programs?: { group_type?: string | null } | Array<{ group_type?: string | null }> | null;
    }>;
  } | null;
}

export interface AccountPlanState<T extends Pick<UserMembership, 'status' | 'expires_at'> = MembershipWithPlanPrograms> {
  tier: AccountPlanTier;
  isTrialActive: boolean;
  trialEndsAt: string | null;
  trialDaysRemaining: number;
  hasMembershipHistory: boolean;
  hasProMembership: boolean;
  hasAnyAccess: boolean;
  activeMemberships: T[];
  expiredMemberships: T[];
}

/**
 * Resolves the authoritative plan state (PRO vs TRIAL vs EXPIRED) from user_memberships and trial window.
 */
export function resolveAccountPlanState<T extends Pick<UserMembership, 'status' | 'expires_at'>>(params: {
  allMemberships: T[];
  trialEndsAt?: string | null;
  legacySubscriptionStatus?: string | null;
}): AccountPlanState<T> {
  const { allMemberships, trialEndsAt = null, legacySubscriptionStatus } = params;
  const activeMemberships = allMemberships.filter((m) =>
    isMembershipCurrentlyActive({ status: m.status, expires_at: m.expires_at })
  );
  const expiredMemberships = allMemberships.filter(
    (m) => !isMembershipCurrentlyActive({ status: m.status, expires_at: m.expires_at })
  );

  const hasMembershipHistory = allMemberships.length > 0;
  const isTrialActive = isTrialCurrentlyActive(trialEndsAt);
  const trialMsRemaining = isTrialActive && trialEndsAt ? new Date(trialEndsAt).getTime() - Date.now() : 0;
  const trialDaysRemaining = isTrialActive ? Math.max(1, Math.ceil(trialMsRemaining / 86400000)) : 0;

  const hasLegacyManualPro =
    !hasMembershipHistory && (legacySubscriptionStatus === 'PRO' || legacySubscriptionStatus === 'PREMIUM');

  const hasProMembership = activeMemberships.length > 0 || hasLegacyManualPro;
  const tier: AccountPlanTier = hasProMembership ? 'PRO' : isTrialActive ? 'TRIAL' : 'EXPIRED';

  return {
    tier,
    isTrialActive,
    trialEndsAt,
    trialDaysRemaining,
    hasMembershipHistory,
    hasProMembership,
    hasAnyAccess: hasProMembership || isTrialActive,
    activeMemberships,
    expiredMemberships,
  };
}

/**
 * Extracts active program group types (e.g. SKD, SKB, PPPK) from valid paid PRO memberships.
 */
export function extractActiveGroupTypes(params: {
  activeMemberships: MembershipWithPlanPrograms[];
  legacySubscriptionStatus?: string | null;
  hasMembershipHistory?: boolean;
}): string[] {
  const { activeMemberships, legacySubscriptionStatus, hasMembershipHistory } = params;
  const groupSet = new Set<string>();

  for (const membership of activeMemberships) {
    if (!isMembershipCurrentlyActive({ status: membership.status, expires_at: membership.expires_at })) {
      continue;
    }

    const plan = membership.membership_plans;
    if (!plan) continue;

    if (plan.scope_type === 'ALL_PROGRAMS') {
      groupSet.add('SKD');
      groupSet.add('SKB');
      groupSet.add('PPPK');
    } else if (plan.scope_type === 'GROUP_ALL_SKB') {
      groupSet.add('SKB');
    }

    for (const pp of plan.membership_plan_programs || []) {
      const prog = Array.isArray(pp.programs) ? pp.programs[0] : pp.programs;
      if (prog?.group_type) {
        groupSet.add(prog.group_type);
      }
    }
  }

  // Only fallback to legacy status when user has no user_memberships records
  if (!hasMembershipHistory && (legacySubscriptionStatus === 'PRO' || legacySubscriptionStatus === 'PREMIUM')) {
    groupSet.add('SKD');
  }

  return Array.from(groupSet);
}

/**
 * Determines whether a user currently has access to a given program:
 * - Active 3-day TRIAL grants full access across all programs
 * - Otherwise, only active PRO plans covering the target program grant access
 */
export function hasProgramAccess(params: {
  programId?: string | null;
  programCode?: string | null;
  programGroupType?: string | null;
  activeMemberships: MembershipWithPlanPrograms[];
  trialEndsAt?: string | null;
  legacySubscriptionStatus?: string | null;
  hasMembershipHistory?: boolean;
}): boolean {
  const {
    programId,
    programCode,
    programGroupType,
    activeMemberships,
    trialEndsAt,
    legacySubscriptionStatus,
    hasMembershipHistory,
  } = params;

  // 1. 3-day All-Access Trial
  if (isTrialCurrentlyActive(trialEndsAt)) {
    return true;
  }

  // 2. Active paid PRO memberships scoped to bought plans
  const valid = activeMemberships.filter((m) =>
    isMembershipCurrentlyActive({ status: m.status, expires_at: m.expires_at })
  );

  for (const membership of valid) {
    const plan = membership.membership_plans;
    if (!plan) continue;
    if (plan.scope_type === 'ALL_PROGRAMS') return true;
    if (plan.scope_type === 'GROUP_ALL_SKB' && programGroupType === 'SKB') return true;
    if (programId && plan.membership_plan_programs?.some((pp) => pp.program_id === programId)) {
      return true;
    }
  }

  // 3. Legacy manual PRO/PREMIUM accounts without user_memberships history
  const isSkdOrUnassigned = !programId || programCode === 'SKD' || programGroupType === 'SKD';
  if (
    !hasMembershipHistory &&
    isSkdOrUnassigned &&
    (legacySubscriptionStatus === 'PRO' || legacySubscriptionStatus === 'PREMIUM')
  ) {
    return true;
  }

  return false;
}

/**
 * Calculates member discount, voucher discount, gateway fee, and final total consistently across UI and API.
 */
export function calculatePlanCheckoutPricing(input: PricingCalculationInput): PricingCalculationResult {
  const basePrice = Math.max(0, Math.floor(input.basePrice));
  let memberDiscount = 0;

  if (input.hasActiveMembership) {
    // 1. Direct member_price override on the plan if lower than basePrice
    if (typeof input.memberPrice === 'number' && input.memberPrice >= 0 && input.memberPrice < basePrice) {
      memberDiscount = basePrice - input.memberPrice;
    }

    // 2. Check plan_upgrade_discounts table rules and pick the best eligible discount
    if (input.planId && input.upgradeDiscounts && input.upgradeDiscounts.length > 0) {
      const activePlanSet = new Set(input.activePlanIds || []);
      const activeGroupSet = new Set(input.activeGroupTypes || []);

      for (const rule of input.upgradeDiscounts) {
        if (!rule.is_active || rule.target_plan_id !== input.planId) continue;

        const matchesPlan = !rule.required_plan_id || activePlanSet.has(rule.required_plan_id);
        const matchesGroup =
          !rule.required_group_type ||
          rule.required_group_type === 'ANY' ||
          activeGroupSet.has(rule.required_group_type);

        if (!matchesPlan || !matchesGroup) continue;

        let ruleDiscount = 0;
        if (rule.discount_percent > 0) {
          ruleDiscount = Math.floor((basePrice * rule.discount_percent) / 100);
        } else if (rule.discount_nominal > 0) {
          ruleDiscount = rule.discount_nominal;
        }
        if (ruleDiscount > memberDiscount) {
          memberDiscount = ruleDiscount;
        }
      }
    }
  }

  memberDiscount = Math.min(basePrice, Math.max(0, memberDiscount));
  const priceAfterMember = basePrice - memberDiscount;

  let voucherDiscount = 0;
  if (input.voucher) {
    const allowedPlans = input.voucher.applicable_plan_ids;
    const isPlanAllowed = !allowedPlans || allowedPlans.length === 0 || (input.planId ? allowedPlans.includes(input.planId) : false);

    if (isPlanAllowed) {
      if (input.voucher.discount_percent > 0) {
        voucherDiscount = Math.floor((priceAfterMember * input.voucher.discount_percent) / 100);
      } else if (input.voucher.discount_nominal > 0) {
        voucherDiscount = input.voucher.discount_nominal;
      }
    }
  }

  voucherDiscount = Math.min(priceAfterMember, Math.max(0, voucherDiscount));
  const finalProductPrice = Math.max(0, priceAfterMember - voucherDiscount);
  const transactionFee =
    finalProductPrice === 0 || input.paymentType === 'manual_transfer'
      ? 0
      : typeof input.overrideTransactionFee === 'number' && input.overrideTransactionFee >= 0
        ? Math.floor(input.overrideTransactionFee)
        : input.paymentType === 'qris'
          ? Math.floor(finalProductPrice * 0.007)
          : 4500;
  const uniqueCode =
    finalProductPrice > 0 && input.paymentType === 'manual_transfer'
      ? Math.max(0, Math.floor(input.uniqueCode || 0))
      : 0;

  return {
    basePrice,
    memberDiscount,
    voucherDiscount,
    finalProductPrice,
    transactionFee,
    totalAmount: finalProductPrice + transactionFee + uniqueCode,
    isMemberPriceApplied: memberDiscount > 0,
  };
}

/**
 * Grants or extends a user membership and awards per-transaction referral commission if eligible.
 */
async function grantOrExtendMembership(
  supabaseAdmin: SupabaseClient,
  userId: string,
  plan: Pick<MembershipPlan, 'id' | 'duration_days' | 'commission_type' | 'commission_value'>,
  transactionId: string | null,
  paidProductAmount: number
) {
  const now = new Date();

  const { data: existingMemberships, error: fetchError } = await supabaseAdmin
    .from('user_memberships')
    .select('*')
    .eq('user_id', userId)
    .eq('plan_id', plan.id)
    .eq('status', 'ACTIVE')
    .order('created_at', { ascending: false });

  if (fetchError) {
    throw new Error(`Failed checking existing memberships: ${fetchError.message}`);
  }

  const activeMatch = (existingMemberships || []).find((m) =>
    isMembershipCurrentlyActive({ status: m.status, expires_at: m.expires_at })
  );

  if (activeMatch) {
    // Lifetime plan stays lifetime; fixed-duration plan extends from current expiry
    if (activeMatch.expires_at !== null && plan.duration_days && plan.duration_days > 0) {
      const baseExpiry = new Date(activeMatch.expires_at);
      const extendedExpiry = new Date(Math.max(baseExpiry.getTime(), now.getTime()) + plan.duration_days * 86400000);

      const { error: extendError } = await supabaseAdmin
        .from('user_memberships')
        .update({
          expires_at: extendedExpiry.toISOString(),
          transaction_id: transactionId || activeMatch.transaction_id,
        })
        .eq('id', activeMatch.id);

      if (extendError) {
        throw new Error(`Failed extending membership: ${extendError.message}`);
      }
    }
  } else {
    const expiresAt =
      plan.duration_days && plan.duration_days > 0
        ? new Date(now.getTime() + plan.duration_days * 86400000).toISOString()
        : null;

    const { error: insertError } = await supabaseAdmin
      .from('user_memberships')
      .insert({
        user_id: userId,
        plan_id: plan.id,
        transaction_id: transactionId,
        status: 'ACTIVE',
        starts_at: now.toISOString(),
        expires_at: expiresAt,
      });

    if (insertError) {
      throw new Error(`Failed creating user membership: ${insertError.message}`);
    }
  }

  // Keep profiles.subscription_status synced as PRO for active membership badges
  const { error: profileSyncError } = await supabaseAdmin
    .from('profiles')
    .update({ subscription_status: 'PRO' })
    .eq('id', userId);

  if (profileSyncError) {
    throw new Error(`Failed syncing profile status: ${profileSyncError.message}`);
  }

  // Award per-transaction affiliate commission if user was referred
  if (transactionId) {
    await awardAffiliateCommissionForTransaction(supabaseAdmin, {
      userId,
      transactionId,
      plan,
      paidProductAmount,
    });
  }
}

/**
 * Awards affiliate commission once per transaction_id using the plan's commission settings.
 */
async function awardAffiliateCommissionForTransaction(
  supabaseAdmin: SupabaseClient,
  params: {
    userId: string;
    transactionId: string;
    plan: Pick<MembershipPlan, 'id' | 'commission_type' | 'commission_value'>;
    paidProductAmount: number;
  }
) {
  const { data: referral } = await supabaseAdmin
    .from('referrals')
    .select('referrer_id')
    .eq('referee_id', params.userId)
    .maybeSingle();

  if (!referral?.referrer_id) return;

  const commissionAmount =
    params.plan.commission_type === 'PERCENT'
      ? Math.floor((Math.max(0, params.paidProductAmount) * params.plan.commission_value) / 100)
      : Math.max(0, params.plan.commission_value);

  if (commissionAmount <= 0) return;

  // Idempotent insert guarded by UNIQUE(transaction_id)
  const { error: commError } = await supabaseAdmin
    .from('affiliate_commissions')
    .insert({
      referrer_id: referral.referrer_id,
      referee_id: params.userId,
      transaction_id: params.transactionId,
      plan_id: params.plan.id,
      amount: commissionAmount,
    });

  if (commError) {
    // 23505 = unique_violation (commission already awarded for this transaction)
    if (commError.code === '23505') return;
    console.error('Error recording affiliate commission:', commError);
    return;
  }

  const { data: existingAff } = await supabaseAdmin
    .from('affiliates')
    .select('id, balance')
    .eq('user_id', referral.referrer_id)
    .maybeSingle();

  if (existingAff) {
    await supabaseAdmin
      .from('affiliates')
      .update({ balance: (existingAff.balance || 0) + commissionAmount })
      .eq('id', existingAff.id);
  } else {
    const generatedCode = `REF${referral.referrer_id.replace(/-/g, '').substring(0, 6).toUpperCase()}`;
    await supabaseAdmin.from('affiliates').insert({
      user_id: referral.referrer_id,
      referral_code: generatedCode,
      balance: commissionAmount,
    });
  }
}

/**
 * Activates purchased package enrollment or membership plan after a successful payment.
 */
export async function activateTransactionFulfillment(params: {
  supabaseAdmin: SupabaseClient;
  transaction: {
    id: string;
    user_id: string;
    package_id?: string | null;
    plan_id?: string | null;
    amount?: number;
    discount_detail?: { final_product_price?: number; session_id?: string | null } | null;
  };
}) {
  const { supabaseAdmin, transaction } = params;

  if (transaction.package_id) {
    const { data: existingEnroll } = await supabaseAdmin
      .from('package_enrollments')
      .select('id')
      .eq('user_id', transaction.user_id)
      .eq('package_id', transaction.package_id)
      .maybeSingle();

    if (!existingEnroll) {
      const sessionId =
        typeof transaction.discount_detail?.session_id === 'string' && transaction.discount_detail.session_id
          ? transaction.discount_detail.session_id
          : null;
      const enrollPayload: Record<string, unknown> = {
        user_id: transaction.user_id,
        package_id: transaction.package_id,
      };
      if (sessionId) {
        enrollPayload.session_id = sessionId;
      }

      const { error: enrollError } = await supabaseAdmin
        .from('package_enrollments')
        .insert(enrollPayload);

      if (enrollError) {
        throw new Error(`Failed to enroll user in package: ${enrollError.message}`);
      }
    }
    return { mode: 'package' as const };
  }

  if (transaction.plan_id) {
    const { data: plan, error: planError } = await supabaseAdmin
      .from('membership_plans')
      .select('id, duration_days, commission_type, commission_value')
      .eq('id', transaction.plan_id)
      .single();

    if (planError || !plan) {
      throw new Error(`Membership plan not found: ${transaction.plan_id}`);
    }

    const paidProductAmount =
      transaction.discount_detail?.final_product_price ?? transaction.amount ?? 0;

    await grantOrExtendMembership(supabaseAdmin, transaction.user_id, plan, transaction.id, paidProductAmount);
    return { mode: 'plan' as const };
  }

  // Legacy upgrade fallback (transactions created before plan_id existed)
  const { error: updateProfileError } = await supabaseAdmin
    .from('profiles')
    .update({ subscription_status: 'PRO' })
    .eq('id', transaction.user_id);

  if (updateProfileError) {
    throw new Error(`Failed to upgrade profile subscription_status: ${updateProfileError.message}`);
  }

  // Also sync into user_memberships if default 'skd-premium' plan exists
  const { data: defaultPlan } = await supabaseAdmin
    .from('membership_plans')
    .select('id, duration_days, commission_type, commission_value')
    .eq('slug', 'skd-premium')
    .maybeSingle();

  if (defaultPlan) {
    const paidProductAmount = transaction.amount ?? 0;
    await grantOrExtendMembership(supabaseAdmin, transaction.user_id, defaultPlan, transaction.id, paidProductAmount);
  }

  return { mode: 'legacy' as const };
}

/**
 * Increments voucher used_count if voucherCode is set.
 */
export async function incrementVoucherUsage(supabaseAdmin: SupabaseClient, voucherCode?: string | null) {
  if (!voucherCode) return;

  try {
    const { data: vData } = await supabaseAdmin
      .from('vouchers')
      .select('id, used_count')
      .eq('code', voucherCode)
      .maybeSingle();

    if (vData) {
      await supabaseAdmin
        .from('vouchers')
        .update({ used_count: (vData.used_count || 0) + 1 })
        .eq('id', vData.id);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Error incrementing voucher count:', message);
  }
}
