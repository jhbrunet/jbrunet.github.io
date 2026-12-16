import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

interface AthleteDetailRow {
  fis_code: string;
  full_name: string;
  gender: string;
  nation: string;
  sl_pts: number | string | null;
  sl_rank: number | null;
  gs_pts: number | string | null;
  gs_rank: number | null;
  sg_pts: number | string | null;
  sg_rank: number | null;
  dh_pts: number | string | null;
  dh_rank: number | null;
  ac_pts: number | string | null;
  ac_rank: number | null;
}

function toNumOrNull(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ competitorId: string }> }
) {
  const rl = await checkRateLimit(request, {
    prefix: 'rl:athletes-profile',
    limit: 30,
    window: '1 m',
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl);
  }

  const { competitorId } = await context.params;
  const cleanId = competitorId.trim();
  if (!/^\d{3,10}$/.test(cleanId)) {
    return NextResponse.json(
      { detail: `Invalid FIS athlete id: ${competitorId}` },
      { status: 400 }
    );
  }

  const fisProfileUrl = `https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=AL&competitorid=${encodeURIComponent(cleanId)}`;

  if (isDatabaseConfigured()) {
    try {
      const res = await dbQuery<AthleteDetailRow>(
        `SELECT fis_code, full_name, gender, nation,
                sl_pts, sl_rank, gs_pts, gs_rank, sg_pts, sg_rank,
                dh_pts, dh_rank, ac_pts, ac_rank
         FROM fis_athletes
         WHERE fis_code = $1
         LIMIT 1`,
        [cleanId]
      );
      const row = res?.rows[0];
      if (row) {
        const points = {
          DH: toNumOrNull(row.dh_pts),
          SL: toNumOrNull(row.sl_pts),
          GS: toNumOrNull(row.gs_pts),
          SG: toNumOrNull(row.sg_pts),
          AC: toNumOrNull(row.ac_pts),
        };
        const ranks = {
          DH: row.dh_rank,
          SL: row.sl_rank,
          GS: row.gs_rank,
          SG: row.sg_rank,
          AC: row.ac_rank,
        };
        return NextResponse.json(
          {
            profile: {
              competitor_id: row.fis_code,
              fis_code: row.fis_code,
              name: row.full_name,
              full_name: row.full_name,
              nation: row.nation,
              gender: row.gender,
              active: true,
              points,
              ranks,
            },
            current_points: points,
            current_ranks: ranks,
            recent_results: [],
            points_history: [],
            fis_profile_url: fisProfileUrl,
          },
          {
            headers: {
              'Cache-Control': 'no-store',
              'X-Robots-Tag': 'noindex, nofollow, noarchive',
            },
          }
        );
      }
    } catch {
      // Fall through cleanly to 404 with FIS attribution link
    }
  }

  return NextResponse.json(
    {
      detail: `Athlete ${cleanId} not found in local U18+ FIS points index.`,
      competitor_id: cleanId,
      fis_profile_url: fisProfileUrl,
    },
    {
      status: 404,
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
