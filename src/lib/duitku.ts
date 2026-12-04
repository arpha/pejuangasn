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
