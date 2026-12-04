import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import {
  activateTransactionFulfillment,
  calculatePlanCheckoutPricing,
  incrementVoucherUsage,
  isMembershipCurrentlyActive,
} from '@/lib/membership';
import type { MembershipPlan, PlanUpgradeDiscount } from '@/types';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export async function POST(req: NextRequest) {
  try {
    // 1. Authenticate user from Bearer Token
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized: Missing authorization header' }, { status: 401 });
    }
    const token = authHeader.split(' ')[1];

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
    }

    // 2. Fetch user profile for metadata (full name, WhatsApp/phone)
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Failed to retrieve user profile' }, { status: 400 });
    }

    // 3. Parse payment choices from request body
    const body = await req.json().catch(() => ({}));
    const { paymentType, bank, voucherCode, packageId, planId } = body;

    if (!paymentType || (paymentType === 'bank_transfer' && !bank)) {
      return NextResponse.json({ error: 'Invalid request: Missing paymentType or bank choice' }, { status: 400 });
    }

    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    let baseAmount = 149000;
    let transactionTitle = 'Upgrade Keanggotaan PREMIUM';
    let resolvedPlan: MembershipPlan | null = null;
    let isLegacyFallback = false;

    // Fetch user's active memberships (safe if table not migrated yet)
    let activePlanIds: string[] = [];
    let activeGroupTypes: string[] = [];
    let hasActiveMembership = profile.subscription_status === 'PREMIUM';

    const { data: userMemberships, error: umError } = await supabaseAdmin
      .from('user_memberships')
      .select('id, plan_id, status, expires_at')
      .eq('user_id', user.id)
      .eq('status', 'ACTIVE');

    if (!umError && userMemberships) {
      const validMemberships = userMemberships.filter((m) =>
        isMembershipCurrentlyActive({ status: m.status, expires_at: m.expires_at })
      );
      activePlanIds = validMemberships.map((m) => m.plan_id);
      if (validMemberships.length > 0) {
        hasActiveMembership = true;
      }

      if (activePlanIds.length > 0) {
        const { data: planPrograms } = await supabaseAdmin
          .from('membership_plan_programs')
          .select('program_id, programs(group_type)')
          .in('plan_id', activePlanIds);

        const groupSet = new Set<string>();
        (planPrograms || []).forEach((pp: { programs?: { group_type?: string } | { group_type?: string }[] | null }) => {
          const prog = Array.isArray(pp.programs) ? pp.programs[0] : pp.programs;
          if (prog?.group_type) groupSet.add(prog.group_type);
        });
        activeGroupTypes = Array.from(groupSet);
      }
    }

    // 4. Resolve target product: Tryout Package Ticket vs Membership Plan
    if (packageId) {
      const { data: pkg, error: pkgError } = await supabaseAdmin
        .from('packages')
        .select('*')
        .eq('id', packageId)
        .single();

      if (pkgError || !pkg) {
        return NextResponse.json({ error: 'Package not found' }, { status: 404 });
      }

      if (!pkg.price || pkg.price <= 0) {
        return NextResponse.json({ error: 'This package is free and does not require payment' }, { status: 400 });
      }

      baseAmount = pkg.price;
      transactionTitle = `Tiket: ${pkg.title}`;
    } else if (planId) {
      const { data: plan, error: planError } = await supabaseAdmin
        .from('membership_plans')
        .select('*')
        .eq('id', planId)
        .eq('is_active', true)
        .single();

      if (planError || !plan) {
        return NextResponse.json({ error: 'Paket keanggotaan tidak ditemukan atau tidak aktif' }, { status: 404 });
      }

      resolvedPlan = plan as MembershipPlan;
      baseAmount = resolvedPlan.price;
      transactionTitle = `Keanggotaan: ${resolvedPlan.name}`;

      // Block duplicate purchase ONLY if the user already owns this exact plan as lifetime
      if (resolvedPlan.duration_days === null && activePlanIds.includes(resolvedPlan.id)) {
        return NextResponse.json({ error: 'Anda sudah memiliki akses permanen untuk paket ini' }, { status: 400 });
      }
    } else {
      // No planId & no packageId: try default 'skd-premium' plan, else legacy fallback
      const { data: defaultPlan, error: defaultPlanError } = await supabaseAdmin
        .from('membership_plans')
        .select('*')
        .eq('slug', 'skd-premium')
        .eq('is_active', true)
        .maybeSingle();

      if (!defaultPlanError && defaultPlan) {
        resolvedPlan = defaultPlan as MembershipPlan;
        baseAmount = resolvedPlan.price;
        transactionTitle = `Keanggotaan: ${resolvedPlan.name}`;
      } else {
        isLegacyFallback = true;
        if (profile.subscription_status === 'PREMIUM') {
          return NextResponse.json({ error: 'User is already a PREMIUM subscriber' }, { status: 400 });
        }
      }
    }

    // 5. Cancel any existing PENDING transactions of the same target to prevent duplicates
    if (packageId) {
      await supabaseAdmin
        .from('transactions')
        .update({ status: 'FAILED' })
        .eq('user_id', user.id)
        .eq('status', 'PENDING')
        .eq('package_id', packageId);
    } else if (resolvedPlan) {
      await supabaseAdmin
        .from('transactions')
        .update({ status: 'FAILED' })
        .eq('user_id', user.id)
        .eq('status', 'PENDING')
        .eq('plan_id', resolvedPlan.id);
    } else {
      await supabaseAdmin
        .from('transactions')
        .update({ status: 'FAILED' })
        .eq('user_id', user.id)
        .eq('status', 'PENDING')
        .eq('title', 'Upgrade Keanggotaan PREMIUM');
    }

    // 6. Load upgrade discount rules & validate voucher
    let upgradeDiscounts: PlanUpgradeDiscount[] = [];
    if (resolvedPlan && hasActiveMembership) {
      const { data: rules } = await supabaseAdmin
        .from('plan_upgrade_discounts')
        .select('*')
        .eq('target_plan_id', resolvedPlan.id)
        .eq('is_active', true);
      upgradeDiscounts = (rules || []) as PlanUpgradeDiscount[];
    }

    let validVoucher: {
      code: string;
      discount_percent: number;
      discount_nominal: number;
      applicable_plan_ids?: string[] | null;
    } | null = null;
    let appliedVoucherCode: string | null = null;

    if (voucherCode) {
      const { data: voucher, error: voucherError } = await supabaseAdmin
        .from('vouchers')
        .select('*')
        .eq('code', voucherCode.trim().toUpperCase())
        .eq('is_active', true)
        .maybeSingle();

      if (!voucherError && voucher) {
        const isExpired = voucher.valid_until && new Date() > new Date(voucher.valid_until);
        const isLimitReached = voucher.max_usages !== null && voucher.used_count >= voucher.max_usages;
        const allowedPlans: string[] | null = voucher.applicable_plan_ids || null;
        const isPlanEligible =
          !allowedPlans ||
          allowedPlans.length === 0 ||
          (resolvedPlan ? allowedPlans.includes(resolvedPlan.id) : false);

        if (!isExpired && !isLimitReached && isPlanEligible) {
          validVoucher = voucher;
          appliedVoucherCode = voucher.code;
        }
      }
    }

    // 7. Compute final pricing consistently
    const pricing = calculatePlanCheckoutPricing({
      basePrice: baseAmount,
      memberPrice: resolvedPlan?.member_price ?? null,
      hasActiveMembership: Boolean(resolvedPlan && hasActiveMembership && !activePlanIds.includes(resolvedPlan.id)),
      activePlanIds,
      activeGroupTypes,
      upgradeDiscounts,
      planId: resolvedPlan?.id ?? null,
      voucher: validVoucher,
      paymentType,
    });

    const transactionId = crypto.randomUUID();
    const paymentMethodLabel =
      pricing.totalAmount === 0
        ? 'FREE_PROMO'
        : paymentType === 'qris'
          ? 'QRIS'
          : (bank || 'bank_transfer').toUpperCase();

    const insertPayload: Record<string, unknown> = {
      id: transactionId,
      user_id: user.id,
      package_id: packageId || null,
      title: transactionTitle,
      amount: pricing.totalAmount,
      status: pricing.totalAmount === 0 ? 'SUCCESS' : 'PENDING',
      payment_method: paymentMethodLabel,
      voucher_code: appliedVoucherCode,
    };

    if (!isLegacyFallback && resolvedPlan) {
      insertPayload.plan_id = resolvedPlan.id;
      insertPayload.discount_detail = {
        base_price: pricing.basePrice,
        member_discount: pricing.memberDiscount,
        voucher_discount: pricing.voucherDiscount,
        final_product_price: pricing.finalProductPrice,
        transaction_fee: pricing.transactionFee,
      };
    }

    const { error: dbError } = await supabase.from('transactions').insert(insertPayload);

    if (dbError) {
      console.error('Error creating transaction in DB:', dbError);
      return NextResponse.json({ error: 'Gagal membuat rekam transaksi' }, { status: 500 });
    }

    // Immediate fulfillment when 100% discounted
    if (pricing.totalAmount === 0) {
      await activateTransactionFulfillment({
        supabaseAdmin,
        transaction: {
          id: transactionId,
          user_id: user.id,
          package_id: packageId || null,
          plan_id: resolvedPlan?.id || null,
          amount: 0,
          discount_detail: { final_product_price: 0 },
        },
      });
      await incrementVoucherUsage(supabaseAdmin, appliedVoucherCode);

      return NextResponse.json({
        transactionId,
        isFreePromo: true,
        isSimulation: false,
        paymentType,
      });
    }

    // 8. Charge payment via Midtrans Core API
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    const isProduction =
      process.env.MIDTRANS_IS_PRODUCTION === 'true' ||
      process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION === 'true';
    const midtransBaseUrl = isProduction
      ? 'https://api.midtrans.com/v2/charge'
      : 'https://api.sandbox.midtrans.com/v2/charge';

    if (!serverKey) {
      console.warn('Warning: MIDTRANS_SERVER_KEY is not defined in env. Falling back to Simulation Mode.');

      let paymentDetail = '991234567890';
      const bankNameStr = bank || '';
      if (paymentType === 'qris') {
        paymentDetail = 'https://api.sandbox.midtrans.com/v2/qris/simulated-qr.png';
      }

      await supabaseAdmin
        .from('transactions')
        .update({
          payment_detail: paymentDetail,
          bank_name: bankNameStr,
        })
        .eq('id', transactionId);

      return NextResponse.json({
        token: 'simulated-token',
        redirect_url: '#',
        transactionId,
        isSimulation: true,
        paymentDetail,
        bankName: bankNameStr,
        paymentType,
      });
    }

    const authString = Buffer.from(`${serverKey}:`).toString('base64');

    const itemDetails: Array<{ id: string; price: number; quantity: number; name: string }> = [
      {
        id: packageId ? `PKG_${packageId.substring(0, 8)}` : resolvedPlan ? `PLAN_${resolvedPlan.slug}` : 'PREMIUM_UPGRADE',
        price: pricing.basePrice,
        quantity: 1,
        name: transactionTitle.substring(0, 50),
      },
    ];

    if (pricing.memberDiscount > 0) {
      itemDetails.push({
        id: 'MEMBER_DISCOUNT',
        price: -pricing.memberDiscount,
        quantity: 1,
        name: 'Diskon Harga Khusus Member',
      });
    }

    if (pricing.voucherDiscount > 0) {
      itemDetails.push({
        id: `DISCOUNT_${appliedVoucherCode}`,
        price: -pricing.voucherDiscount,
        quantity: 1,
        name: `Diskon Voucher: ${appliedVoucherCode}`.substring(0, 50),
      });
    }

    if (pricing.transactionFee > 0) {
      itemDetails.push({
        id: 'TRANSACTION_FEE',
        price: pricing.transactionFee,
        quantity: 1,
        name: paymentType === 'qris' ? 'Biaya Transaksi QRIS' : `Biaya Transaksi VA ${(bank || '').toUpperCase()}`,
      });
    }

    const chargePayload: {
      payment_type: string;
      transaction_details: { order_id: string; gross_amount: number };
      item_details: Array<{ id: string; price: number; quantity: number; name: string }>;
      customer_details: { first_name: string; email?: string; phone: string };
      bank_transfer?: { bank: string };
    } = {
      payment_type: paymentType === 'qris' ? 'qris' : 'bank_transfer',
      transaction_details: {
        order_id: transactionId,
        gross_amount: pricing.totalAmount,
      },
      item_details: itemDetails,
      customer_details: {
        first_name: profile.full_name || 'Peserta',
        email: user.email,
        phone: profile.whatsapp || '',
      },
    };

    if (paymentType === 'bank_transfer') {
      chargePayload.bank_transfer = {
        bank,
      };
    }

    const midtransResponse = await fetch(midtransBaseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${authString}`,
      },
      body: JSON.stringify(chargePayload),
    });

    const midtransData = await midtransResponse.json();

    if (!midtransResponse.ok) {
      console.error('Midtrans Core API Error:', midtransData);
      return NextResponse.json({ error: 'Failed to create payment transaction with Midtrans' }, { status: 502 });
    }

    let paymentDetail = '';
    let bankNameStr = '';

    if (paymentType === 'bank_transfer' && midtransData.va_numbers?.[0]) {
      paymentDetail = midtransData.va_numbers[0].va_number;
      bankNameStr = midtransData.va_numbers[0].bank;
    } else if (paymentType === 'qris' && midtransData.actions) {
      const qrAction = (midtransData.actions as Array<{ name: string; url: string }>).find(
        (action) => action.name === 'generate-qr-code'
      );
      if (qrAction) {
        paymentDetail = qrAction.url;
      }
    }

    const { error: updateError } = await supabaseAdmin
      .from('transactions')
      .update({
        payment_detail: paymentDetail,
        bank_name: bankNameStr,
      })
      .eq('id', transactionId);

    if (updateError) {
      console.error('Failed to update payment details in database:', updateError);
    }

    return NextResponse.json({
      transactionId,
      paymentDetail,
      bankName: bankNameStr,
      paymentType,
      isSimulation: false,
    });
  } catch (err: unknown) {
    console.error('Checkout API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
