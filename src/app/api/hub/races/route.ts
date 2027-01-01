import { NextResponse } from 'next/server';
import { fetchLiveTimingDailyBoard } from '@/lib/feeds/adapters/liveTimingCom';
import { autoLinkBoardRaces } from '@/lib/feeds/enrichment';
import {
  FEED_PROVIDER_META,
  getAllFeedKillSwitchStates,
} from '@/lib/feeds/killSwitches';
import type { DailyRaceItem } from '@/lib/feeds/schemas';
import { defaultLivePoller } from '@/lib/feeds/singleFlightLive';
import { isFisPointsRace, isHubRace } from '@/lib/fis/math';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import { buildAttributionUrl, type TimingFeedProvider } from '@/lib/server/feedUrlValidator';
import type { RaceFeedLinkSummary, RaceFreezeState } from '@/components/hub/types';

function getTodayIsoEastern(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

interface JoinedDailyRaceDbRow {
  race_id: string;
  season_code: number;
  codex: string;
  race_date: string;
  place: string;
  nation: string;
  discipline: string;
  gender: string;
  category: string;
  category_level: string;
  is_cancelled: boolean;
  freeze_state: RaceFreezeState;
  fis_results_url: string;
  link_provider: TimingFeedProvider | null;
  link_external_race_id: string | null;
  link_external_url: string | null;
  link_match_tier: number | null;
  link_confidence_score: string | number | null;
  startlist_starter_count: number | null;
  startlist_verified_fis_pct: string | number | null;
  startlist_source_kind: string | null;
  startlist_codex: string | null;
}

const DISC_LABELS: Record<string, string> = {
  SL: 'Slalom',
  GS: 'Giant Slalom',
  SG: 'Super G',
  DH: 'Downhill',
  AC: 'Alpine Combined',
};

function parseFisRaceIdFromUrl(fisResultsUrl: string, codex: string): number | null {
  const urlMatch = /[?&]raceid=(\d{4,9})\b/i.exec(fisResultsUrl || '');
  if (urlMatch) return Number.parseInt(urlMatch[1], 10);
  const codexMatch = /^R(\d{4,9})$/.exec(codex || '');
  return codexMatch ? Number.parseInt(codexMatch[1], 10) : null;
}

interface CachedDailyBoardPayload {
  date: string;
  sources: {
    live_timing_ok: boolean;
    fis_calendar_ok: boolean;
    fis_live_ok: boolean;
    aca_live_ok: boolean;
    vola_ussa_ok: boolean;
  };
  attribution: Array<{
    provider: TimingFeedProvider;
    label: string;
    official_name: string;
    url: string;
    enabled: boolean;
  }>;
  races: DailyRaceItem[];
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedDate = (url.searchParams.get('date') || '').trim();
  if (requestedDate && !isValidIsoCalendarDate(requestedDate)) {
    return NextResponse.json(
      { ok: false, error: 'invalid_date', detail: 'date must be a valid YYYY-MM-DD date' },
      {
        status: 400,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }
  const fisOnly =
    url.searchParams.get('fis_only') === '1' ||
    url.searchParams.get('fis_only') === 'true';
  const bypassCache =
    url.searchParams.get('refresh') === '1' ||
    url.searchParams.get('refresh') === 'true';

  const targetDate = requestedDate || getTodayIsoEastern();

  const boardResult = await defaultLivePoller.execute<CachedDailyBoardPayload>({
    raceId: `daily-board:${targetDate}`,
    cacheKey: `live:daily-board:${targetDate}`,
    lockKey: `lock:live:daily-board:${targetDate}`,
    bypassCache,
    fetcher: async () => {
      const dbPromise = isDatabaseConfigured()
        ? dbQuery<JoinedDailyRaceDbRow>(
            `SELECT
               dr.race_id, dr.season_code, dr.codex,
               TO_CHAR(dr.race_date, 'YYYY-MM-DD') AS race_date,
               dr.place, dr.nation, dr.discipline, dr.gender, dr.category,
               dr.category_level, dr.is_cancelled, dr.freeze_state, dr.fis_results_url,
               rfl.provider AS link_provider,
               rfl.external_race_id AS link_external_race_id,
               rfl.external_url AS link_external_url,
               rfl.match_tier AS link_match_tier,
               rfl.confidence_score AS link_confidence_score,
               rs.starter_count AS startlist_starter_count,
               rs.verified_fis_pct AS startlist_verified_fis_pct,
               rs.source_kind AS startlist_source_kind,
               rs.codex AS startlist_codex
             FROM daily_races dr
             LEFT JOIN race_feed_links rfl ON rfl.race_id = dr.race_id
             LEFT JOIN race_startlists rs
               ON rs.race_id = dr.race_id AND rs.expires_at > NOW()
             WHERE dr.race_date = $1::date
             ORDER BY dr.is_cancelled ASC, dr.nation ASC, dr.place ASC,
                      dr.discipline ASC, dr.gender ASC, rfl.match_tier ASC NULLS LAST
             LIMIT 500`,
            [targetDate]
          )
            .then((res) => ({ ok: true as const, rows: res?.rows ?? [] }))
            .catch(() => ({ ok: false as const, rows: [] as JoinedDailyRaceDbRow[] }))
        : Promise.resolve({ ok: true as const, rows: [] as JoinedDailyRaceDbRow[] });

      const killSwitches = await getAllFeedKillSwitchStates();
      const ltBoardPromise = killSwitches.livetiming_com.enabled
        ? fetchLiveTimingDailyBoard({
            date: targetDate,
            provider: 'livetiming_com',
            bypassCache,
          })
            .then((boardRes) => ({ ok: true as const, races: boardRes.data.races }))
            .catch(() => ({ ok: false as const, races: [] as DailyRaceItem[] }))
        : Promise.resolve({ ok: false as const, races: [] as DailyRaceItem[] });

      const [dbOutcome, ltOutcome] = await Promise.all([dbPromise, ltBoardPromise]);

      const combined: DailyRaceItem[] = [];
      const seenLtIds = new Set<number>();

      for (const item of ltOutcome.races) {
        if (item.lt_id !== null) {
          if (seenLtIds.has(item.lt_id)) continue;
          seenLtIds.add(item.lt_id);
        }
        combined.push(item);
      }

      const alreadyLinkedLtIds = new Set<number>();
      for (const row of dbOutcome.rows) {
        if (
          row.link_provider === 'livetiming_com' &&
          row.link_external_race_id &&
          /^\d{4,10}$/.test(row.link_external_race_id)
        ) {
          alreadyLinkedLtIds.add(Number.parseInt(row.link_external_race_id, 10));
        }
      }

      const unlinkedLtRaces = combined.filter(
        (item) =>
          item.lt_id !== null &&
          item.is_fis_points_race &&
          !alreadyLinkedLtIds.has(item.lt_id)
      );
      const newlyLinkedBoard =
        dbOutcome.ok && dbOutcome.rows.length > 0 && unlinkedLtRaces.length > 0
          ? await autoLinkBoardRaces({ races: unlinkedLtRaces, date: targetDate })
          : new Map();
      const newlyLinkedByRaceId = new Map<
        string,
        { ltId: number; matchTier: 1 | 2 | 3; confidence: number; externalUrl: string }
      >();
      for (const [ltIdKey, info] of newlyLinkedBoard.entries()) {
        newlyLinkedByRaceId.set(info.raceId, {
          ltId: ltIdKey,
          matchTier: info.matchTier,
          confidence: info.confidence,
          externalUrl: info.externalUrl,
        });
      }

      if (dbOutcome.rows.length > 0) {
        const grouped = new Map<string, JoinedDailyRaceDbRow[]>();
        for (const row of dbOutcome.rows) {
          const list = grouped.get(row.race_id);
          if (list) list.push(row);
          else grouped.set(row.race_id, [row]);
        }

        for (const rows of grouped.values()) {
          const first = rows[0];
          const links: RaceFeedLinkSummary[] = [];
          for (const r of rows) {
            if (
              r.link_provider &&
              r.link_external_race_id &&
              r.link_external_url &&
              r.link_match_tier
            ) {
              links.push({
                provider: r.link_provider,
                external_race_id: r.link_external_race_id,
                external_url: r.link_external_url,
                match_tier: r.link_match_tier === 1 || r.link_match_tier === 2 ? r.link_match_tier : 3,
                confidence_score: Number(r.link_confidence_score ?? 1),
              });
            }
          }

          const newlyLinkedInfo = newlyLinkedByRaceId.get(first.race_id);
          if (
            newlyLinkedInfo &&
            !links.some(
              (l) =>
                l.provider === 'livetiming_com' &&
                l.external_race_id === String(newlyLinkedInfo.ltId)
            )
          ) {
            links.push({
              provider: 'livetiming_com',
              external_race_id: String(newlyLinkedInfo.ltId),
              external_url: newlyLinkedInfo.externalUrl,
              match_tier: newlyLinkedInfo.matchTier,
              confidence_score: newlyLinkedInfo.confidence,
            });
          }

          const ltLink = links.find((l) => l.provider === 'livetiming_com');
          const fisLiveLink = links.find((l) => l.provider === 'fis_live');
          const ltId =
            ltLink && /^\d{4,10}$/.test(ltLink.external_race_id)
              ? Number.parseInt(ltLink.external_race_id, 10)
              : null;
          const fisLiveCodex = fisLiveLink ? fisLiveLink.external_race_id : null;
          const primaryProvider = links[0]?.provider ?? undefined;

          if (ltId !== null && seenLtIds.has(ltId)) {
            const existing = combined.find((c) => c.lt_id === ltId);
            if (existing) {
              existing.daily_race_id = first.race_id;
              existing.fis_codex = /^\d{4}$/.test(first.codex) ? first.codex : existing.fis_codex;
              existing.fis_results_url = first.fis_results_url;
              existing.freeze_state = first.freeze_state;
              existing.feed_links = links;
              existing.community_startlist = undefined;
            }
            continue;
          }

          const hasLiveTiming =
            links.length > 0 ||
            ltId !== null ||
            Boolean(fisLiveCodex) ||
            first.freeze_state !== 'scheduled';

          const communityStartList =
            !hasLiveTiming &&
            !first.is_cancelled &&
            first.startlist_starter_count !== null &&
            Number(first.startlist_starter_count) > 0
              ? {
                  starter_count: Number(first.startlist_starter_count),
                  verified_fis_pct: Number(first.startlist_verified_fis_pct ?? 100),
                  source_kind: (first.startlist_source_kind === 'csv' ? 'csv' : 'pdf') as 'pdf' | 'csv',
                  codex: first.startlist_codex ?? first.codex,
                }
              : undefined;

          const parsedFisRaceId = parseFisRaceIdFromUrl(first.fis_results_url, first.codex);
          const canOpenFis =
            first.freeze_state === 'provisional_complete' ||
            first.freeze_state === 'official_frozen';
          const fisRaceId = canOpenFis ? parsedFisRaceId : null;
          const zoneStatus = first.is_cancelled
            ? 'X'
            : canOpenFis
            ? 'R'
            : first.freeze_state === 'live'
            ? 'L'
            : communityStartList
            ? 'C'
            : 'S';
          const runPhase = first.is_cancelled
            ? 'CANCELLED'
            : canOpenFis
            ? 'OFFICIAL'
            : first.freeze_state === 'live'
            ? 'RUN_1'
            : communityStartList
            ? 'START_LIST'
            : 'SCHEDULED';

          const discLabel = DISC_LABELS[first.discipline] ?? first.discipline;
          const sourceType =
            ltId !== null
              ? 'U'
              : fisLiveCodex
              ? 'FIS_LIVE'
              : primaryProvider === 'alpinecanadalive'
              ? 'ACA_LIVE'
              : primaryProvider === 'vola_ussa'
              ? 'VOLA_USSA'
              : 'FIS_CALENDAR';

          combined.push({
            lt_id: ltId,
            fis_race_id: fisRaceId,
            fis_live_codex: fisLiveCodex,
            source_type: sourceType,
            live_source:
              ltId !== null
                ? 'live-timing'
                : fisLiveCodex
                ? 'fis-live'
                : primaryProvider ?? 'fis-calendar',
            provider: primaryProvider,
            name: `${first.place} · ${first.category} ${discLabel}`,
            discipline: discLabel,
            discipline_code: first.discipline,
            gender: first.gender.trim().toUpperCase(),
            country: first.nation.trim().toUpperCase(),
            region: '',
            resort: first.place,
            category: first.category,
            fis_category: first.category,
            codex: first.codex,
            fis_codex: /^\d{4}$/.test(first.codex) ? first.codex : null,
            national_codex: null,
            event_id: null,
            hide_times_mode: 0,
            has_pdf_report: false,
            pdf_reports: [],
            message: '',
            zone_status: zoneStatus,
            run_phase: runPhase,
            status: runPhase,
            start_time: first.race_date,
            online: first.freeze_state === 'live',
            race_date: first.race_date,
            is_fis_points_race: true,
            daily_race_id: first.race_id,
            freeze_state: first.freeze_state,
            fis_results_url: first.fis_results_url,
            feed_links: links,
            awaiting_timing_link:
              !first.is_cancelled &&
              first.freeze_state !== 'official_frozen' &&
              links.length === 0,
            community_startlist: communityStartList,
            attribution_url:
              links[0]?.external_url ??
              (primaryProvider
                ? buildAttributionUrl(primaryProvider, links[0]?.external_race_id)
                : first.fis_results_url),
          });
        }
      }

      return {
        date: targetDate,
        sources: {
          live_timing_ok: ltOutcome.ok,
          fis_calendar_ok: dbOutcome.ok,
          fis_live_ok: killSwitches.fis_live.enabled,
          aca_live_ok: killSwitches.alpinecanadalive.enabled,
          vola_ussa_ok: killSwitches.vola_ussa.enabled,
        },
        attribution: Object.values(FEED_PROVIDER_META).map((m) => ({
          provider: m.provider,
          label: m.label,
          official_name: m.attributionName,
          url: buildAttributionUrl(m.provider),
          enabled: killSwitches[m.provider].enabled,
        })),
        races: combined,
      };
    },
  });

  const payload = boardResult.data;
  const coveredRaces = payload.races.filter((r) => {
    const coverageInput = {
      category: r.fis_category ?? r.category,
      raceName: r.name,
      discipline: r.discipline,
      gender: r.gender,
      fisCodex: r.fis_codex,
      fisLiveCodex: r.fis_live_codex,
      fisRaceId: r.fis_race_id,
      nationalCodex: r.national_codex,
      sourceType: r.source_type,
      eventId: r.event_id,
    };
    return fisOnly ? isFisPointsRace(coverageInput) : isHubRace(coverageInput);
  });
  const races = coveredRaces;

  return NextResponse.json(
    {
      date: payload.date,
      count: races.length,
      sources: payload.sources,
      attribution: payload.attribution,
      races,
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=20, stale-while-revalidate=60',
        'X-Cache-Status': boardResult.cacheStatus,
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
