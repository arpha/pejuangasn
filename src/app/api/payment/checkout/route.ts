import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import {
  activateTransactionFulfillment,
  calculatePlanCheckoutPricing,
  extractActiveGroupTypes,
  incrementVoucherUsage,
  resolveAccountPlanState,
  type MembershipWithPlanPrograms,
} from '@/lib/membership';
import {
  computeDuitkuFallbackFee,
  createDuitkuInquirySignature,
  createDuitkuPopSignature,
  fetchDuitkuPaymentMethods,
  getDuitkuConfig,
  getDuitkuExpiryMinutes,
  getDuitkuQrisCandidates,
  resolveDuitkuPaymentMethod,
} from '@/lib/duitku';
import {
  generateUniqueTransferCode,
  getPaymentMode,
  MANUAL_MANDIRI_ACCOUNT,
} from '@/lib/manual-payment';
import { expireStalePendingTransactions } from '@/lib/payment-expiry';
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

    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Clean up any stale expired PENDING transactions for this user before creating a new invoice
    await expireStalePendingTransactions(supabaseAdmin, user.id, supabase);

    // 3. Parse payment choices from request body & resolve admin-configured payment mode
    const body = await req.json().catch(() => ({}));
    const { paymentType: rawPaymentType, bank, duitkuMethod, voucherCode, packageId, planId, sessionId } = body;

    let paymentMode = getPaymentMode();
    try {
      const { data: siteSetting } = await supabaseAdmin
        .from('site_settings')
        .select('payment_mode')
        .eq('id', 'global')
        .maybeSingle();
      if (siteSetting?.payment_mode === 'duitku' || siteSetting?.payment_mode === 'manual') {
        paymentMode = siteSetting.payment_mode;
      }
    } catch {
      // Fallback to env-configured payment mode if site_settings is unavailable
    }

    const effectivePaymentType: 'bank_transfer' | 'qris' | 'manual_transfer' | 'duitku' =
      paymentMode === 'manual' || rawPaymentType === 'manual_transfer'
        ? 'manual_transfer'
        : typeof duitkuMethod === 'string' && duitkuMethod.trim()
          ? 'duitku'
          : rawPaymentType;

    if (
      !effectivePaymentType ||
      !['bank_transfer', 'qris', 'manual_transfer', 'duitku'].includes(effectivePaymentType) ||
      (effectivePaymentType === 'bank_transfer' && !bank)
    ) {
      return NextResponse.json({ error: 'Invalid request: Missing paymentType or bank choice' }, { status: 400 });
    }

    let baseAmount = 149000;
    let transactionTitle = 'Upgrade Keanggotaan PREMIUM';
    let resolvedPlan: MembershipPlan | null = null;
    let isLegacyFallback = false;

    // Sync expired Trial / Pro state before pricing checkout
    try {
      await supabaseAdmin.rpc('sync_user_membership_status', { p_user_id: user.id });
    } catch {
      // Safe fallback if migration has not been executed yet
    }

    // Fetch all user memberships to accurately determine active paid PRO status & member discounts
    let activePlanIds: string[] = [];
    let activeGroupTypes: string[] = [];
    let hasActiveMembership = false;

    const { data: userMemberships, error: umError } = await supabaseAdmin
      .from('user_memberships')
      .select('id, plan_id, status, expires_at, membership_plans(id, scope_type, membership_plan_programs(program_id, programs(group_type)))')
      .eq('user_id', user.id);

    if (!umError && userMemberships) {
      const typedMemberships = userMemberships as unknown as MembershipWithPlanPrograms[];
      const planState = resolveAccountPlanState({
        allMemberships: typedMemberships,
        trialEndsAt: profile.trial_ends_at || null,
        legacySubscriptionStatus: profile.subscription_status,
      });

      hasActiveMembership = planState.hasProMembership;
      activePlanIds = planState.activeMemberships.map((m) => m.plan_id);
      activeGroupTypes = extractActiveGroupTypes({
        activeMemberships: planState.activeMemberships,
        legacySubscriptionStatus: profile.subscription_status,
        hasMembershipHistory: planState.hasMembershipHistory,
      });
    } else if (profile.subscription_status === 'PRO' || profile.subscription_status === 'PREMIUM') {
      hasActiveMembership = true;
      activeGroupTypes = ['SKD'];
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

      const maxParticipants = Number(pkg.max_participants || 0);
      if (pkg.category === 'KELOMPOK') {
        const { data: alreadyEnrolled } = await supabaseAdmin
          .from('package_enrollments')
          .select('id')
          .eq('user_id', user.id)
          .eq('package_id', packageId)
          .maybeSingle();

        if (!alreadyEnrolled) {
          try {
            const { data: pkgSessions } = await supabaseAdmin
              .from('package_sessions')
              .select('id, name, end_time, max_participants')
              .eq('package_id', packageId);

            if (pkgSessions && pkgSessions.length > 0) {
              const targetSessId = typeof sessionId === 'string' ? sessionId.trim() : '';
              const chosenSession = pkgSessions.find((s) => s.id === targetSessId);
              if (!chosenSession) {
                return NextResponse.json(
                  { error: 'Silakan pilih sesi jadwal ujian yang valid sebelum checkout.' },
                  { status: 400 }
                );
              }
              if (chosenSession.end_time && new Date() > new Date(chosenSession.end_time)) {
                return NextResponse.json(
                  { error: `Pendaftaran untuk ${chosenSession.name} sudah ditutup.` },
                  { status: 400 }
                );
              }
              const sessMax = Number(chosenSession.max_participants || 0);
              if (sessMax > 0) {
                const { count: sessCount } = await supabaseAdmin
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
            }
          } catch {
            // Ignore silently if package_sessions table has not been migrated yet
          }

          if (maxParticipants > 0) {
            const { count: enrolledCount } = await supabaseAdmin
              .from('package_enrollments')
              .select('*', { count: 'exact', head: true })
              .eq('package_id', packageId);

            if ((enrolledCount || 0) >= maxParticipants) {
              return NextResponse.json(
                { error: `Maaf, kuota peserta (${maxParticipants} orang) untuk tryout kelompok ini sudah penuh.` },
                { status: 400 }
              );
            }
          }
        }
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
        if (hasActiveMembership) {
          return NextResponse.json({ error: 'Anda sudah memiliki paket Pro aktif' }, { status: 400 });
        }
      }
    }

    // 5. Prevent duplicate checkout if proof is already waiting admin confirmation;
    //    cancel older unpaid PENDING transactions for the same target.
    if (packageId) {
      const { data: waitingTx } = await supabaseAdmin
        .from('transactions')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'WAITING_CONFIRMATION')
        .eq('package_id', packageId)
        .maybeSingle();

      if (waitingTx) {
        return NextResponse.json(
          { error: 'Bukti transfer Anda untuk tiket ini sedang menunggu verifikasi admin.' },
          { status: 409 }
        );
      }

      await supabaseAdmin
        .from('transactions')
        .update({ status: 'FAILED' })
        .eq('user_id', user.id)
        .eq('status', 'PENDING')
        .eq('package_id', packageId);
    } else if (resolvedPlan) {
      const { data: waitingTx } = await supabaseAdmin
        .from('transactions')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'WAITING_CONFIRMATION')
        .eq('plan_id', resolvedPlan.id)
        .maybeSingle();

      if (waitingTx) {
        return NextResponse.json(
          { error: 'Bukti transfer Anda untuk paket ini sedang menunggu verifikasi admin.' },
          { status: 409 }
        );
      }

      await supabaseAdmin
        .from('transactions')
        .update({ status: 'FAILED' })
        .eq('user_id', user.id)
        .eq('status', 'PENDING')
        .eq('plan_id', resolvedPlan.id);
    } else {
      const { data: waitingTx } = await supabaseAdmin
        .from('transactions')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'WAITING_CONFIRMATION')
        .eq('title', 'Upgrade Keanggotaan PREMIUM')
        .maybeSingle();

      if (waitingTx) {
        return NextResponse.json(
          { error: 'Bukti transfer Anda sedang menunggu verifikasi admin.' },
          { status: 409 }
        );
      }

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
    const basePricing = calculatePlanCheckoutPricing({
      basePrice: baseAmount,
      memberPrice: resolvedPlan?.member_price ?? null,
      hasActiveMembership: Boolean(resolvedPlan && hasActiveMembership && !activePlanIds.includes(resolvedPlan.id)),
      activePlanIds,
      activeGroupTypes,
      upgradeDiscounts,
      planId: resolvedPlan?.id ?? null,
      voucher: validVoucher,
      paymentType: effectivePaymentType,
    });

    let uniqueCode = 0;
    if (effectivePaymentType === 'manual_transfer' && basePricing.finalProductPrice > 0) {
      const { data: activePendingRows } = await supabaseAdmin
        .from('transactions')
        .select('amount')
        .in('status', ['PENDING', 'WAITING_CONFIRMATION']);
      const activeAmounts = (activePendingRows || []).map((r) => Number(r.amount || 0));
      uniqueCode = generateUniqueTransferCode(basePricing.finalProductPrice, activeAmounts);
    }

    let resolvedDuitkuCode =
      typeof duitkuMethod === 'string' && duitkuMethod.trim()
        ? duitkuMethod.trim().toUpperCase()
        : effectivePaymentType !== 'manual_transfer'
          ? resolveDuitkuPaymentMethod({
              paymentType: effectivePaymentType === 'qris' ? 'qris' : 'bank_transfer',
              bank,
            })
          : '';
    let resolvedDuitkuName = '';
    let overrideTransactionFee: number | undefined;

    if (effectivePaymentType !== 'manual_transfer' && basePricing.finalProductPrice > 0) {
      const { methods } = await fetchDuitkuPaymentMethods(basePricing.finalProductPrice);
      const matched = methods.find(
        (m) => m.paymentMethod.toUpperCase() === resolvedDuitkuCode
      );
      if (matched) {
        resolvedDuitkuCode = matched.paymentMethod;
        resolvedDuitkuName = matched.paymentName;
        overrideTransactionFee = matched.totalFee;
      } else {
        overrideTransactionFee = computeDuitkuFallbackFee(
          resolvedDuitkuCode,
          basePricing.finalProductPrice
        );
      }
    }

    const pricing = calculatePlanCheckoutPricing({
      basePrice: baseAmount,
      memberPrice: resolvedPlan?.member_price ?? null,
      hasActiveMembership: Boolean(resolvedPlan && hasActiveMembership && !activePlanIds.includes(resolvedPlan.id)),
      activePlanIds,
      activeGroupTypes,
      upgradeDiscounts,
      planId: resolvedPlan?.id ?? null,
      voucher: validVoucher,
      paymentType: effectivePaymentType,
      uniqueCode,
      overrideTransactionFee,
    });

    const transactionId = crypto.randomUUID();
    const paymentMethodLabel =
      pricing.totalAmount === 0
        ? 'FREE_PROMO'
        : effectivePaymentType === 'manual_transfer'
          ? 'MANUAL_TRANSFER'
          : resolvedDuitkuName ||
            (effectivePaymentType === 'qris'
              ? 'QRIS'
              : (bank || resolvedDuitkuCode || 'DUITKU').toUpperCase());

    const baseDiscountDetail: Record<string, unknown> = {
      base_price: pricing.basePrice,
      member_discount: pricing.memberDiscount,
      voucher_discount: pricing.voucherDiscount,
      final_product_price: pricing.finalProductPrice,
      transaction_fee: pricing.transactionFee,
    };

    if (packageId && typeof sessionId === 'string' && sessionId.trim()) {
      baseDiscountDetail.session_id = sessionId.trim();
    }

    if (effectivePaymentType === 'manual_transfer' && pricing.totalAmount > 0) {
      baseDiscountDetail.unique_code = uniqueCode;
      baseDiscountDetail.manual_account = MANUAL_MANDIRI_ACCOUNT;
    }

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

    if (packageId && typeof sessionId === 'string' && sessionId.trim()) {
      baseDiscountDetail.session_id = sessionId.trim();
    }

    if (effectivePaymentType === 'manual_transfer' && pricing.totalAmount > 0) {
      insertPayload.payment_detail = MANUAL_MANDIRI_ACCOUNT.accountNumber;
      insertPayload.bank_name = MANUAL_MANDIRI_ACCOUNT.bankCode;
    }

    if (!isLegacyFallback) {
      if (resolvedPlan) {
        insertPayload.plan_id = resolvedPlan.id;
      }
      insertPayload.discount_detail = baseDiscountDetail;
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
        isManualTransfer: false,
        paymentType: effectivePaymentType,
      });
    }

    // Manual Transfer Mode: return Bank Mandiri details + unique code immediately
    if (effectivePaymentType === 'manual_transfer') {
      return NextResponse.json({
        transactionId,
        isManualTransfer: true,
        isSimulation: false,
        paymentType: 'manual_transfer',
        paymentDetail: MANUAL_MANDIRI_ACCOUNT.accountNumber,
        bankName: MANUAL_MANDIRI_ACCOUNT.bankCode,
        manualAccount: MANUAL_MANDIRI_ACCOUNT,
        uniqueCode,
        totalAmount: pricing.totalAmount,
      });
    }

    // 8. Charge payment via Duitku API v2 Inquiry
    const duitku = getDuitkuConfig();
    const paymentType = effectivePaymentType;

    if (!duitku.merchantCode || !duitku.apiKey) {
      console.warn('Warning: DUITKU_MERCHANT_CODE or DUITKU_API_KEY is not defined. Falling back to Simulation Mode.');

      let paymentDetail = '991234567890';
      const bankNameStr = bank || '';
      if (paymentType === 'qris') {
        paymentDetail = 'https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=DUITKU_SIMULATED_QRIS';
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

    const methodCandidates =
      typeof duitkuMethod === 'string' && duitkuMethod.trim()
        ? [resolvedDuitkuCode]
        : paymentType === 'qris'
          ? getDuitkuQrisCandidates()
          : [
              resolvedDuitkuCode ||
                resolveDuitkuPaymentMethod({
                  paymentType: 'bank_transfer',
                  bank,
                }),
            ];

    const signature = createDuitkuInquirySignature({
      merchantCode: duitku.merchantCode,
      merchantOrderId: transactionId,
      paymentAmount: pricing.totalAmount,
      apiKey: duitku.apiKey,
    });

    const requestOrigin = req.nextUrl.origin;
    const callbackUrl =
      process.env.DUITKU_CALLBACK_URL ||
      (requestOrigin && !requestOrigin.includes('localhost')
        ? `${requestOrigin}/api/payment/webhook`
        : 'https://kelaskuy.com/api/payment/webhook');
    const returnUrl =
      process.env.DUITKU_RETURN_URL || `${requestOrigin || 'https://kelaskuy.com'}/profil?tab=paket`;

    const duitkuItems: Array<{ name: string; price: number; quantity: number }> = [
      {
        name: transactionTitle.substring(0, 50),
        price: pricing.finalProductPrice,
        quantity: 1,
      },
    ];
    if (pricing.transactionFee > 0) {
      duitkuItems.push({
        name: (resolvedDuitkuName ? `Biaya ${resolvedDuitkuName}` : paymentType === 'qris' ? 'Biaya Layanan QRIS' : `Biaya Layanan VA ${(bank || '').toUpperCase()}`).substring(0, 50),
        price: pricing.transactionFee,
        quantity: 1,
      });
    }

    let usedPaymentMethod = methodCandidates[0];
    let duitkuData: {
      statusCode?: string;
      statusMessage?: string;
      Message?: string;
      vaNumber?: string;
      qrString?: string;
      paymentUrl?: string;
      reference?: string;
    } = {};
    let duitkuSucceeded = false;
    let isDuitkuPop = false;
    const forcePop = process.env.DUITKU_USE_POP === 'true';

    if (!forcePop) {
      for (const candidateMethod of methodCandidates) {
        usedPaymentMethod = candidateMethod;
        const duitkuPayload = {
          merchantCode: duitku.merchantCode,
          paymentAmount: pricing.totalAmount,
          paymentMethod: candidateMethod,
          merchantOrderId: transactionId,
          productDetails: transactionTitle.substring(0, 255),
          additionalParam: '',
          merchantUserInfo: (profile.full_name || user.email || 'Peserta').substring(0, 50),
          customerVaName: (profile.full_name || 'Peserta KelasKuy').substring(0, 20),
          email: user.email || 'user@kelaskuy.com',
          phoneNumber: profile.whatsapp || '081234567890',
          itemDetails: duitkuItems,
          customerDetail: {
            firstName: (profile.full_name || 'Peserta').substring(0, 50),
            email: user.email || 'user@kelaskuy.com',
            phoneNumber: profile.whatsapp || '081234567890',
          },
          callbackUrl,
          returnUrl,
          signature,
          // QRIS, E-Wallet, and Card enforce <= 60 minutes validity; VA & Retail support 24 hours (1440m)
          expiryPeriod:
            paymentType === 'qris'
              ? 60
              : getDuitkuExpiryMinutes(candidateMethod, resolvedDuitkuName),
        };

        const duitkuResponse = await fetch(`${duitku.baseUrl}/v2/inquiry`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(duitkuPayload),
        });

        const parsed = await duitkuResponse.json().catch(() => ({}));
        duitkuData = parsed;

        if (duitkuResponse.ok && (!parsed.statusCode || parsed.statusCode === '00')) {
          duitkuSucceeded = true;
          break;
        }

        console.warn(`Duitku Inquiry attempt failed for method ${candidateMethod}:`, parsed);
      }
    }

    // Fallback to Duitku POP (/api/merchant/createInvoice) if direct v2/inquiry fails or POP mode is enabled
    if (!duitkuSucceeded) {
      const popTimestamp = String(Date.now());
      const popSignature = createDuitkuPopSignature({
        merchantCode: duitku.merchantCode,
        timestamp: popTimestamp,
        apiKey: duitku.apiKey,
      });

      const popPayload = {
        paymentAmount: pricing.totalAmount,
        merchantOrderId: transactionId,
        productDetails: transactionTitle.substring(0, 255),
        additionalParam: '',
        merchantUserInfo: (profile.full_name || user.email || 'Peserta').substring(0, 50),
        customerVaName: (profile.full_name || 'Peserta KelasKuy').substring(0, 20),
        email: user.email || 'user@kelaskuy.com',
        phoneNumber: profile.whatsapp || '081234567890',
        itemDetails: duitkuItems,
        customerDetail: {
          firstName: (profile.full_name || 'Peserta').substring(0, 50),
          email: user.email || 'user@kelaskuy.com',
          phoneNumber: profile.whatsapp || '081234567890',
        },
        callbackUrl,
        returnUrl,
        expiryPeriod:
          paymentType === 'qris'
            ? 60
            : getDuitkuExpiryMinutes(usedPaymentMethod, resolvedDuitkuName),
      };

      const popResponse = await fetch(`${duitku.popBaseUrl}/createInvoice`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'x-duitku-signature': popSignature,
          'x-duitku-timestamp': popTimestamp,
          'x-duitku-merchantcode': duitku.merchantCode,
        },
        body: JSON.stringify(popPayload),
      });

      const popParsed = await popResponse.json().catch(() => ({}));
      if (popResponse.ok && popParsed.paymentUrl) {
        duitkuData = popParsed;
        duitkuSucceeded = true;
        isDuitkuPop = true;
      } else {
        console.error('Duitku POP createInvoice Error:', popParsed);
      }
    }

    if (!duitkuSucceeded) {
      console.error('Duitku Inquiry & POP API Error (all attempts failed):', duitkuData);
      await supabaseAdmin.from('transactions').update({ status: 'FAILED' }).eq('id', transactionId);
      return NextResponse.json(
        { error: duitkuData.statusMessage || duitkuData.Message || 'Gagal membuat transaksi pembayaran dengan Duitku' },
        { status: 502 }
      );
    }

    let paymentDetail = '';
    const bankNameStr = isDuitkuPop
      ? 'DUITKU'
      : paymentType === 'bank_transfer'
        ? (bank || usedPaymentMethod)
        : usedPaymentMethod;

    if (isDuitkuPop) {
      paymentDetail = duitkuData.paymentUrl || '';
    } else if (duitkuData.qrString) {
      paymentDetail = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(duitkuData.qrString)}`;
    } else {
      paymentDetail = duitkuData.vaNumber || duitkuData.paymentUrl || '';
    }

    const finalExpiryMinutes =
      paymentType === 'qris'
        ? 60
        : getDuitkuExpiryMinutes(usedPaymentMethod, resolvedDuitkuName);

    const updateFields: Record<string, unknown> = {
      payment_detail: paymentDetail,
      bank_name: bankNameStr,
      discount_detail: {
        ...baseDiscountDetail,
        expiry_minutes: finalExpiryMinutes,
        expires_at: new Date(Date.now() + finalExpiryMinutes * 60000).toISOString(),
        payment_url: duitkuData.paymentUrl || undefined,
        duitku_reference: duitkuData.reference || undefined,
      },
    };

    const { error: updateError } = await supabaseAdmin
      .from('transactions')
      .update(updateFields)
      .eq('id', transactionId);

    if (updateError) {
      console.error('Failed to update payment details in database:', updateError);
    }

    return NextResponse.json({
      transactionId,
      paymentDetail,
      paymentUrl: duitkuData.paymentUrl || null,
      reference: duitkuData.reference || null,
      bankName: bankNameStr,
      paymentType,
      isDuitkuPop,
      isSimulation: false,
    });
  } catch (err: unknown) {
    console.error('Checkout API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
