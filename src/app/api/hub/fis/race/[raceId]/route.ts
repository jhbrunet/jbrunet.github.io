import { NextResponse } from 'next/server';
import { isFisPointsRace } from '@/lib/fis/math';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import { getFrozenRacePayload } from '@/lib/server/raceFreeze';

interface DailyRaceArchiveRow {
  race_id: string;
  codex: string;
  place: string;
  nation: string;
  discipline: string;
  gender: string;
  category: string;
  race_date: string;
  freeze_state: string;
  frozen_payload: Record<string, unknown> | null;
  fis_results_url: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ raceId: string }> }
) {
  const { raceId } = await context.params;
  const cleanId = raceId.trim();
  const fisResultsUrl = `https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&raceid=${encodeURIComponent(cleanId)}`;

  if (!/^\d{1,10}$/.test(cleanId)) {
    return NextResponse.json(
      { detail: `Invalid FIS race id: ${raceId}`, fis_results_url: fisResultsUrl },
      { status: 400 }
    );
  }

  // Zero on-demand scraping of fis-ski.com: check local Postgres archived payload only.
  if (isDatabaseConfigured()) {
    try {
      const res = await dbQuery<DailyRaceArchiveRow>(
        `SELECT race_id, codex, place, nation, discipline, gender, category,
                TO_CHAR(race_date, 'YYYY-MM-DD') AS race_date,
                freeze_state, frozen_payload, fis_results_url
         FROM daily_races
         WHERE race_id = $1
            OR codex = $1
            OR fis_results_url LIKE $2
         ORDER BY synced_at DESC
         LIMIT 1`,
        [cleanId, `%raceid=${cleanId}%`]
      );
      const row = res?.rows[0];
      if (row) {
        if (
          !isFisPointsRace({
            sourceType: 'FIS_CALENDAR',
            fisRaceId: cleanId,
            category: row.category,
            discipline: row.discipline,
          })
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: 'race_not_covered',
              detail: `FIS race ${cleanId} is not covered`,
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
        const snapshot =
          row.frozen_payload ||
          (await getFrozenRacePayload(row.race_id))?.payload ||
          null;
        if (snapshot) {
          return NextResponse.json(
            {
              race_id: cleanId,
              daily_race_id: row.race_id,
              fis_codex: row.codex,
              discipline: row.discipline,
              gender: row.gender,
              category: row.category,
              resort: row.place,
              nation: row.nation,
              date: row.race_date,
              freeze_state: row.freeze_state,
              fis_results_url: row.fis_results_url || fisResultsUrl,
              ...snapshot,
            },
            {
              headers: {
                'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
                'X-Robots-Tag': 'noindex, nofollow, noarchive',
              },
            }
          );
        }
      }
    } catch {
      // Fall through gracefully to attribution 404 when DB unavailable
    }
  }

  return NextResponse.json(
    {
      detail: `Official archived FIS race ${cleanId} not stored locally. View official results on fis-ski.com.`,
      race_id: cleanId,
      fis_results_url: fisResultsUrl,
      scraping_disabled: true,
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
