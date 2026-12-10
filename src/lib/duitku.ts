import crypto from 'crypto';

export function getDuitkuConfig() {
  const merchantCode = process.env.DUITKU_MERCHANT_CODE || '';
  const apiKey = process.env.DUITKU_API_KEY || '';
  const isProduction =
    process.env.DUITKU_IS_PRODUCTION === 'true' ||
    process.env.NEXT_PUBLIC_DUITKU_IS_PRODUCTION === 'true';

  const baseUrl = isProduction
    ? 'https://passport.duitku.com/webapi/api/merchant'
    : 'https://sandbox.duitku.com/webapi/api/merchant';

  const popBaseUrl = isProduction
    ? 'https://api-prod.duitku.com/api/merchant'
    : 'https://api-sandbox.duitku.com/api/merchant';

  return {
    merchantCode,
    apiKey,
    isProduction,
    baseUrl,
    popBaseUrl,
  };
}

/**
 * Generates Duitku POP createInvoice SHA-256 signature: SHA256(merchantCode + timestamp + apiKey)
 */
export function createDuitkuPopSignature(params: {
  merchantCode: string;
  timestamp: string;
  apiKey: string;
}): string {
  const raw = `${params.merchantCode}${params.timestamp}${params.apiKey}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

/**
 * Generates Duitku v2 inquiry MD5 signature: MD5(merchantCode + merchantOrderId + paymentAmount + apiKey)
 */
export function createDuitkuInquirySignature(params: {
  merchantCode: string;
  merchantOrderId: string;
  paymentAmount: number;
  apiKey: string;
}): string {
  const raw = `${params.merchantCode}${params.merchantOrderId}${params.paymentAmount}${params.apiKey}`;
  return crypto.createHash('md5').update(raw).digest('hex');
}

/**
 * Verifies Duitku callback MD5 signature: MD5(merchantCode + amount + merchantOrderId + apiKey)
 */
export function verifyDuitkuCallbackSignature(params: {
  merchantCode: string;
  amount: string;
  merchantOrderId: string;
  apiKey: string;
  signature: string;
}): boolean {
  const raw = `${params.merchantCode}${params.amount}${params.merchantOrderId}${params.apiKey}`;
  const expected = crypto.createHash('md5').update(raw).digest('hex');
  return expected.toLowerCase() === String(params.signature || '').toLowerCase();
}

/**
 * Generates Duitku GetPaymentMethod SHA-256 signature: SHA256(merchantCode + amount + datetime + apiKey) or SHA256(merchantCode + amount + apiKey)
 */
export function createDuitkuGetPaymentMethodSignature(params: {
  merchantCode: string;
  amount: number;
  datetime: string;
  apiKey: string;
}): string {
  const raw = `${params.merchantCode}${params.amount}${params.datetime}${params.apiKey}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export interface DuitkuPaymentMethodItem {
  paymentMethod: string;
  paymentName: string;
  paymentImage?: string;
  totalFee: number;
  category: 'va' | 'qris' | 'ewallet' | 'retail' | 'card' | 'other';
}

export function categorizeDuitkuMethod(
  code: string,
  name = ''
): DuitkuPaymentMethodItem['category'] {
  const upper = code.toUpperCase();
  const lowerName = name.toLowerCase();
  if (['SP', 'NQ', 'DQ', 'GQ', 'SQ'].includes(upper) || lowerName.includes('qris')) {
    return 'qris';
  }
  if (
    ['BC', 'M2', 'VA', 'I1', 'B1', 'BT', 'A1', 'AG', 'NC', 'BR', 'BV', 'DM', 'S1'].includes(upper) ||
    lowerName.includes('virtual account') ||
    lowerName.includes(' va')
  ) {
    return 'va';
  }
  if (
    ['OV', 'SA', 'LF', 'LA', 'DA', 'SL', 'OL', 'JP', 'LK'].includes(upper) ||
    lowerName.includes('ovo') ||
    lowerName.includes('dana') ||
    lowerName.includes('shopeepay') ||
    lowerName.includes('linkaja') ||
    lowerName.includes('jenius')
  ) {
    return 'ewallet';
  }
  if (
    ['FT', 'IR', 'A2'].includes(upper) ||
    lowerName.includes('alfamart') ||
    lowerName.includes('indomaret') ||
    lowerName.includes('retail')
  ) {
    return 'retail';
  }
  if (upper === 'VC' || lowerName.includes('credit card') || lowerName.includes('kartu kredit')) {
    return 'card';
  }
  return 'other';
}

function formatJakartaDatetime(date = new Date()): string {
  const jakartaMs = date.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(jakartaMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function getDuitkuExpiryMinutes(code: string, name = ''): number {
  const category = categorizeDuitkuMethod(code, name);
  if (category === 'qris' || category === 'ewallet' || category === 'card') {
    return 60; // 1 hour for QRIS, E-Wallet, and Card
  }
  return 1440; // 24 hours for Virtual Account and Retail
}

export function computeDuitkuFallbackFee(code: string, amount: number): number {
  if (amount <= 0) return 0;
  const upper = code.toUpperCase();
  if (['SP', 'NQ', 'DQ', 'GQ', 'SQ'].includes(upper)) {
    return Math.round(amount * 0.007);
  }
  if (['BC', 'M2'].includes(upper)) return 4500;
  if (['I1', 'BR', 'VA', 'B1', 'BT', 'A1', 'AG', 'NC', 'BV'].includes(upper)) return 4000;
  if (['OV', 'DA', 'SA', 'LF', 'LA', 'SL', 'OL'].includes(upper)) {
    return Math.round(amount * 0.0167);
  }
  if (['FT', 'IR', 'A2'].includes(upper)) return 5000;
  if (upper === 'VC') return Math.round(amount * 0.029) + 2000;
  return 4500;
}

export function getFallbackDuitkuMethods(amount: number): DuitkuPaymentMethodItem[] {
  const catalog: Array<{ paymentMethod: string; paymentName: string }> = [
    { paymentMethod: 'BC', paymentName: 'BCA Virtual Account' },
    { paymentMethod: 'M2', paymentName: 'Mandiri Virtual Account' },
    { paymentMethod: 'I1', paymentName: 'BNI Virtual Account' },
    { paymentMethod: 'BR', paymentName: 'BRI Virtual Account' },
    { paymentMethod: 'VA', paymentName: 'Maybank Virtual Account' },
    { paymentMethod: 'BT', paymentName: 'Permata Bank Virtual Account' },
    { paymentMethod: 'B1', paymentName: 'CIMB Niaga Virtual Account' },
    { paymentMethod: 'BV', paymentName: 'BSI Virtual Account' },
    { paymentMethod: 'NQ', paymentName: 'QRIS (Nobu / Semua E-Wallet & M-Banking)' },
    { paymentMethod: 'OV', paymentName: 'OVO' },
    { paymentMethod: 'DA', paymentName: 'DANA' },
    { paymentMethod: 'SA', paymentName: 'ShopeePay Apps' },
    { paymentMethod: 'LA', paymentName: 'LinkAja' },
    { paymentMethod: 'FT', paymentName: 'Alfamart / Pegadaian / Pos' },
    { paymentMethod: 'IR', paymentName: 'Indomaret' },
    { paymentMethod: 'VC', paymentName: 'Kartu Kredit (Visa / Mastercard)' },
  ];

  return catalog.map((item) => ({
    paymentMethod: item.paymentMethod,
    paymentName: item.paymentName,
    totalFee: computeDuitkuFallbackFee(item.paymentMethod, amount),
    category: categorizeDuitkuMethod(item.paymentMethod, item.paymentName),
  }));
}

export async function fetchDuitkuPaymentMethods(amount: number): Promise<{
  methods: DuitkuPaymentMethodItem[];
  source: 'duitku_api' | 'fallback';
}> {
  const safeAmount = Math.max(10000, Math.floor(amount || 0));
  const duitku = getDuitkuConfig();

  if (!duitku.merchantCode || !duitku.apiKey) {
    return {
      methods: getFallbackDuitkuMethods(amount),
      source: 'fallback',
    };
  }

  try {
    const datetime = formatJakartaDatetime();
    const signature = createDuitkuGetPaymentMethodSignature({
      merchantCode: duitku.merchantCode,
      amount: safeAmount,
      datetime,
      apiKey: duitku.apiKey,
    });

    const response = await fetch(`${duitku.baseUrl}/paymentmethod/getpaymentmethod`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantcode: duitku.merchantCode,
        amount: safeAmount,
        datetime,
        signature,
      }),
      cache: 'no-store',
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data || !Array.isArray(data.paymentFee) || data.paymentFee.length === 0) {
      return {
        methods: getFallbackDuitkuMethods(amount),
        source: 'fallback',
      };
    }

    const methods: DuitkuPaymentMethodItem[] = data.paymentFee.map(
      (item: {
        paymentMethod?: string;
        paymentName?: string;
        paymentImage?: string;
        totalFee?: string | number;
      }) => {
        const code = String(item.paymentMethod || '').trim();
        const name = String(item.paymentName || code).trim();
        const feeNum = Math.max(0, Math.round(Number(item.totalFee || 0)));
        return {
          paymentMethod: code,
          paymentName: name,
          paymentImage: item.paymentImage ? String(item.paymentImage) : undefined,
          totalFee: amount <= 0 ? 0 : feeNum,
          category: categorizeDuitkuMethod(code, name),
        };
      }
    );

    return {
      methods,
      source: 'duitku_api',
    };
  } catch {
    return {
      methods: getFallbackDuitkuMethods(amount),
      source: 'fallback',
    };
  }
}

export const DUITKU_QRIS_FALLBACK_ORDER = ['NQ', 'SP'] as const;

/**
 * Maps internal payment choice (bank_transfer + bca/bni/bri or qris) to Duitku paymentMethod codes.
 */
export function resolveDuitkuPaymentMethod(params: {
  paymentType: 'bank_transfer' | 'qris';
  bank?: string;
}): string {
  if (params.paymentType === 'qris') {
    return process.env.DUITKU_QRIS_METHOD || 'NQ';
  }

  switch ((params.bank || '').toLowerCase()) {
    case 'bca':
      return 'BC';
    case 'bni':
      return 'I1';
    case 'bri':
      return 'BR';
    case 'mandiri':
      return 'M2';
    default:
      return 'BC';
  }
}

/**
 * Returns ordered unique QRIS channel candidates to try in Duitku v2 inquiry.
 */
export function getDuitkuQrisCandidates(): string[] {
  const configured = process.env.DUITKU_QRIS_METHOD?.trim();
  const list = configured
    ? [configured, ...DUITKU_QRIS_FALLBACK_ORDER]
    : [...DUITKU_QRIS_FALLBACK_ORDER];
  return Array.from(new Set(list));
}
