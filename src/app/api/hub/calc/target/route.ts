import { NextResponse } from 'next/server';
import { calculateTargetTime, type TargetTimeInput } from '@/lib/fis/math';

export async function POST(request: Request) {
  let body: TargetTimeInput;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
    }
    body = parsed as TargetTimeInput;
  } catch {
    return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
  }

  try {
    const result = calculateTargetTime(body);
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Invalid target time calculation input' },
      { status: 422 }
    );
  }
}
