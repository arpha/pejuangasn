import { NextRequest, NextResponse } from 'next/server';
import { fetchDuitkuPaymentMethods } from '@/lib/duitku';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const rawAmount = Number(req.nextUrl.searchParams.get('amount') || '100000');
  const amount = Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.floor(rawAmount) : 100000;

  const result = await fetchDuitkuPaymentMethods(amount);
  return NextResponse.json(result);
}
