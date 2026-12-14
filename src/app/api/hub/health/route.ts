import { NextResponse } from 'next/server';
import { getUnifiedFeedsHealth } from '@/lib/feeds';
import { FEED_PROVIDER_META } from '@/lib/feeds/killSwitches';
import { getRedisCredentials } from '@/lib/redis';
import { isDatabaseConfigured } from '@/lib/server/db';

export async function GET() {
  const feedsHealth = await getUnifiedFeedsHealth();
  return NextResponse.json(
    {
      ok: true,
      status: 'ok',
      service: 'jbrunet-timing-hub',
      runtime: 'nextjs-typescript',
      legacy_python_retired: true,
      allowed_providers: Object.keys(FEED_PROVIDER_META),
      db_configured: isDatabaseConfigured(),
      redis_configured: Boolean(getRedisCredentials()),
      ...feedsHealth,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
