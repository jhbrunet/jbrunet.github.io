import type { StartListPenaltyFloorResult } from '@/lib/fis/math';

export type StartListSourceKind = 'pdf' | 'csv';

export interface StartListEntry {
  b: number;
  f: string;
}

export type StartListRejectCode =
  | 'empty_file'
  | 'file_too_large'
  | 'unsupported_format'
  | 'rejected_u14_u16_youth'
  | 'rejected_non_fis_category'
  | 'no_fis_codes_found'
  | 'pdf_parse_failed';

export interface ParsedStartListSuccess {
  ok: true;
  sourceKind: StartListSourceKind;
  codex: string | null;
  entries: StartListEntry[];
  /** Browser-only numeric points from the local sheet for offline Sum B floor previews; never uploaded. */
  localPointsByBib: Record<number, number>;
  stats: {
    rowsScanned: number;
    parsedCount: number;
    legacyFiveDigitCount: number;
    discardedPii: true;
  };
}

export interface ParsedStartListError {
  ok: false;
  code: StartListRejectCode;
  detail: string;
}

export type ParsedStartListResult =
  | ParsedStartListSuccess
  | ParsedStartListError;

export interface StartListPostPayload {
  raceId: string;
  codex: string | null;
  sourceKind: StartListSourceKind;
  entries: StartListEntry[];
}

export interface CommunityStartListStarter {
  b: number;
  f: string;
  full_name: string | null;
  nation: string | null;
  gender: string | null;
  fis_points: number | null;
  verified_u18: boolean;
}

export interface CommunityStartListRaceMeta {
  place: string;
  nation: string;
  discipline: string;
  gender: string;
  category: string;
  race_date: string;
  season_code: number;
  fis_results_url: string;
}

export interface CommunityStartListPayload {
  badge: 'COMMUNITY START LIST · UNVERIFIED';
  race_id: string;
  codex: string;
  source_kind: StartListSourceKind;
  starter_count: number;
  verified_fis_pct: number;
  matched_count: number;
  created_at: string;
  expires_at: string;
  race: CommunityStartListRaceMeta;
  penalty_floor: StartListPenaltyFloorResult;
  starters: CommunityStartListStarter[];
}

export interface StartListWorkerRequest {
  id: string;
  buffer: ArrayBuffer;
  fileKind: StartListSourceKind;
}

export interface StartListWorkerResponse {
  id: string;
  result: ParsedStartListResult;
}
