import { NextResponse } from 'next/server';
import { calculatePenalty, type PenaltyCalculationInput } from '@/lib/fis/math';

export async function POST(request: Request) {
  let body: PenaltyCalculationInput;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
    }
    body = parsed as PenaltyCalculationInput;
  } catch {
    return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
  }

  try {
    const result = calculatePenalty(body);
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Invalid penalty calculation input' },
      { status: 422 }
    );
  }
}
