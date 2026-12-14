import { NextResponse } from 'next/server';
import { simulateNextList, type ListSimInput } from '@/lib/fis/math';

export async function POST(request: Request) {
  let body: ListSimInput;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
    }
    body = parsed as ListSimInput;
  } catch {
    return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
  }

  try {
    const result = simulateNextList(body);
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Invalid list simulation input' },
      { status: 422 }
    );
  }
}
