import { cacheLife, cacheTag } from 'next/cache';
import type {
  CommunityStartListSummary,
  InitialDailyBoardSnapshot,
  RaceFeedLinkSummary,
  RaceFreezeState,
  RacesListResponse,
  RaceSummary,
  TimingFeedProvider,
} from '@/components/hub/types';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

interface JoinedDailyRaceRow {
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

function getTorontoTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function shiftIsoDateUtc(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function createEmptyBoard(dateIso: string): RacesListResponse {
  return {
    date: dateIso,
    count: 0,
    sources: {
      live_timing_ok: true,
      fis_calendar_ok: true,
      fis_live_ok: true,
    },
    races: [],
  };
}

function extractFisRaceId(
  fisResultsUrl: string,
  codex: string
): number | null {
  const urlMatch = /[?&]raceid=(\d{4,9})\b/i.exec(fisResultsUrl);
  if (urlMatch) {
    return Number.parseInt(urlMatch[1], 10);
  }
  const codexMatch = /^R(\d{4,9})$/.exec(codex);
  if (codexMatch) {
    return Number.parseInt(codexMatch[1], 10);
  }
  return null;
}

function mapGroupToRaceSummary(rows: JoinedDailyRaceRow[]): RaceSummary {
  const first = rows[0];
  const links: RaceFeedLinkSummary[] = [];

  for (const row of rows) {
    if (
      row.link_provider &&
      row.link_external_race_id &&
      row.link_external_url &&
      row.link_match_tier
    ) {
      links.push({
        provider: row.link_provider,
        external_race_id: row.link_external_race_id,
        external_url: row.link_external_url,
        match_tier:
          row.link_match_tier === 1 || row.link_match_tier === 2
            ? row.link_match_tier
            : 3,
        confidence_score: Number(row.link_confidence_score ?? 1),
      });
    }
  }

  const ltLink = links.find((l) => l.provider === 'livetiming_com');
  const fisLiveLink = links.find((l) => l.provider === 'fis_live');
  const ltId =
    ltLink && /^\d{4,10}$/.test(ltLink.external_race_id)
      ? Number.parseInt(ltLink.external_race_id, 10)
      : null;
  const fisLiveCodex = fisLiveLink ? fisLiveLink.external_race_id : null;
  const parsedFisRaceId = extractFisRaceId(first.fis_results_url, first.codex);

  // Only surface fis_race_id as directly openable once results/freeze exist;
  // pre-race unlinked rows show AWAITING TIMING LINK + outbound fis-ski.com link
  const canOpenFisResults =
    first.freeze_state === 'provisional_complete' ||
    first.freeze_state === 'official_frozen';
  const fisRaceId = canOpenFisResults ? parsedFisRaceId : null;

  const hasLiveTiming =
    links.length > 0 ||
    ltId !== null ||
    Boolean(fisLiveCodex) ||
    first.freeze_state !== 'scheduled';

  const communityStartList: CommunityStartListSummary | undefined =
    !hasLiveTiming &&
    !first.is_cancelled &&
    first.startlist_starter_count !== null &&
    Number(first.startlist_starter_count) > 0
      ? {
          starter_count: Number(first.startlist_starter_count),
          verified_fis_pct: Number(first.startlist_verified_fis_pct ?? 100),
          source_kind: first.startlist_source_kind === 'csv' ? 'csv' : 'pdf',
          codex: first.startlist_codex ?? first.codex,
        }
      : undefined;

  const isFourDigitCodex = /^\d{4}$/.test(first.codex);
  const discLabel = DISC_LABELS[first.discipline] ?? first.discipline;
  const genderClean = first.gender.trim().toUpperCase();
  const nationClean = first.nation.trim().toUpperCase();

  let zoneStatus = 'S';
  let runPhase = 'SCHEDULED';
  if (first.is_cancelled) {
    zoneStatus = 'X';
    runPhase = 'CANCELLED';
  } else if (
    first.freeze_state === 'official_frozen' ||
    first.freeze_state === 'provisional_complete'
  ) {
    zoneStatus = 'R';
    runPhase = 'OFFICIAL';
  } else if (first.freeze_state === 'live') {
    zoneStatus = 'L';
    runPhase = 'RUN_1';
  } else if (communityStartList) {
    zoneStatus = 'C';
    runPhase = 'START_LIST';
  }

  const primaryProvider = links[0]?.provider ?? null;
  const liveSource =
    ltId !== null
      ? 'live-timing'
      : fisLiveCodex
      ? 'fis-live'
      : primaryProvider ?? 'fis-calendar';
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

  return {
    lt_id: ltId,
    source_type: sourceType,
    name: `${first.place} · ${first.category} ${discLabel}`,
    discipline: discLabel,
    discipline_code: first.discipline,
    gender: genderClean,
    country: nationClean,
    region: '',
    resort: first.place,
    race_date: first.race_date,
    start_time: first.race_date,
    zone_status: zoneStatus,
    run_phase: runPhase,
    fis_codex: isFourDigitCodex ? first.codex : null,
    national_codex: null,
    fis_race_id: fisRaceId,
    fis_live_codex: fisLiveCodex,
    live_source: liveSource,
    fis_category: first.category,
    event_id: null,
    hide_times_mode: 0,
    has_pdf_report: false,
    pdf_reports: [],
    message: '',
    is_fis_points_race: true,
    db_lifecycle: first.freeze_state,
    db_cached: true,
    daily_race_id: first.race_id,
    freeze_state: first.freeze_state,
    fis_results_url: first.fis_results_url,
    feed_links: links,
    awaiting_timing_link:
      !first.is_cancelled &&
      first.freeze_state !== 'official_frozen' &&
      links.length === 0,
    community_startlist: communityStartList,
  };
}

export async function getInitialDailyRacesBoard(): Promise<InitialDailyBoardSnapshot> {
  'use cache';
  cacheLife('minutes');
  cacheTag('daily-races');

  const todayIso = getTorontoTodayIso();
  const minIso = shiftIsoDateUtc(todayIso, -1);
  const maxIso = shiftIsoDateUtc(todayIso, 2);

  const emptyDefault = createEmptyBoard(todayIso);
  const windowDates = [
    minIso,
    todayIso,
    shiftIsoDateUtc(todayIso, 1),
    maxIso,
  ];

  const racesByDate: Record<string, RacesListResponse> = {};
  for (const d of windowDates) {
    racesByDate[d] = createEmptyBoard(d);
  }

  if (!isDatabaseConfigured()) {
    return {
      date: todayIso,
      source: 'fallback',
      cachedAtIso: new Date().toISOString(),
      racesByDate,
      defaultBoard: emptyDefault,
    };
  }

  try {
    const res = await dbQuery<JoinedDailyRaceRow>(
      `
      SELECT
        dr.race_id,
        dr.season_code,
        dr.codex,
        TO_CHAR(dr.race_date, 'YYYY-MM-DD') AS race_date,
        dr.place,
        dr.nation,
        dr.discipline,
        dr.gender,
        dr.category,
        dr.category_level,
        dr.is_cancelled,
        dr.freeze_state,
        dr.fis_results_url,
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
      WHERE dr.race_date BETWEEN $1::date AND $2::date
      ORDER BY
        dr.race_date ASC,
        dr.is_cancelled ASC,
        dr.nation ASC,
        dr.place ASC,
        dr.discipline ASC,
        dr.gender ASC,
        rfl.match_tier ASC NULLS LAST
      `,
      [minIso, maxIso]
    );

    if (!res) {
      return {
        date: todayIso,
        source: 'fallback',
        cachedAtIso: new Date().toISOString(),
        racesByDate,
        defaultBoard: emptyDefault,
      };
    }

    const groupedByRaceId = new Map<string, JoinedDailyRaceRow[]>();
    for (const row of res.rows) {
      const bucket = groupedByRaceId.get(row.race_id);
      if (bucket) {
        bucket.push(row);
      } else {
        groupedByRaceId.set(row.race_id, [row]);
      }
    }

    for (const rows of groupedByRaceId.values()) {
      const summary = mapGroupToRaceSummary(rows);
      const raceDate = summary.race_date || todayIso;
      if (!racesByDate[raceDate]) {
        racesByDate[raceDate] = createEmptyBoard(raceDate);
      }
      racesByDate[raceDate].races.push(summary);
      racesByDate[raceDate].count = racesByDate[raceDate].races.length;
    }

    return {
      date: todayIso,
      source: 'postgres',
      cachedAtIso: new Date().toISOString(),
      racesByDate,
      defaultBoard: racesByDate[todayIso] ?? emptyDefault,
    };
  } catch {
    return {
      date: todayIso,
      source: 'fallback',
      cachedAtIso: new Date().toISOString(),
      racesByDate,
      defaultBoard: emptyDefault,
    };
  }
}
