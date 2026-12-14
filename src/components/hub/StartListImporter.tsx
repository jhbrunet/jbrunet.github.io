'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Locale } from '@/data/runStore';
import { buildStartListPostPayload } from '@/lib/startlist/parser';
import { parseStartListFileInWorker } from '@/lib/startlist/runStartListWorker';
import type {
  CommunityStartListPayload,
  ParsedStartListSuccess,
} from '@/lib/startlist/types';
import { HUB_COPY } from './hubCopy';
import type {
  RaceFeedLinkSummary,
  RaceSelection,
  RaceSummary,
} from './types';

interface StartListImporterProps {
  locale: Locale;
  races: RaceSummary[];
  initialRaceId: string | null;
  onClose: () => void;
  onSharedStartList: (
    raceId: string,
    payload: CommunityStartListPayload
  ) => void;
  onSelectRace: (selection: RaceSelection) => void;
}

interface StartListApiErrorState {
  code: string;
  detail: string;
  existingStartlist?: CommunityStartListPayload;
  feedLinks?: RaceFeedLinkSummary[];
}

export function StartListImporter({
  locale,
  races,
  initialRaceId,
  onClose,
  onSharedStartList,
  onSelectRace,
}: StartListImporterProps) {
  const t = HUB_COPY[locale].startlist;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const eligibleRaces = useMemo(
    () =>
      races.filter((r) => {
        if (!r.daily_race_id) return false;
        const zone = (r.zone_status || '').toUpperCase();
        if (zone === 'X') return false;
        const hasLive =
          (r.feed_links && r.feed_links.length > 0) ||
          r.lt_id !== null ||
          Boolean(r.fis_live_codex) ||
          (r.freeze_state && r.freeze_state !== 'scheduled');
        return !hasLive;
      }),
    [races]
  );

  const [targetRaceId, setTargetRaceId] = useState<string>(
    initialRaceId ?? eligibleRaces[0]?.daily_race_id ?? ''
  );
  const [shareOptIn, setShareOptIn] = useState<boolean>(false);
  const [parsing, setParsing] = useState<boolean>(false);
  const [sharing, setSharing] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [parsed, setParsed] = useState<ParsedStartListSuccess | null>(null);
  const [errorState, setErrorState] = useState<StartListApiErrorState | null>(
    null
  );
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const selectedRace = useMemo(
    () =>
      eligibleRaces.find((r) => r.daily_race_id === targetRaceId) ??
      races.find((r) => r.daily_race_id === targetRaceId) ??
      null,
    [eligibleRaces, races, targetRaceId]
  );

  const payloadPreviewBytes = useMemo(() => {
    if (!parsed) return 0;
    const bare = buildStartListPostPayload(
      targetRaceId || 'local',
      parsed
    );
    return new TextEncoder().encode(JSON.stringify(bare)).length;
  }, [parsed, targetRaceId]);

  const mapLocalizedError = (code: string, fallbackDetail: string): string => {
    const map = t.errors as Record<string, string>;
    return map[code] || fallbackDetail || map.generic;
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setParsing(true);
    setParsed(null);
    setErrorState(null);
    setStatusAnnouncement(t.parsingLabel);

    try {
      const result = await parseStartListFileInWorker(file);
      if (!result.ok) {
        const msg = mapLocalizedError(result.code, result.detail);
        setErrorState({ code: result.code, detail: msg });
        setStatusAnnouncement(msg);
        return;
      }

      setParsed(result);
      setStatusAnnouncement(
        `${t.parsedSummaryTitle}: ${result.stats.parsedCount} ${HUB_COPY[locale].live.startListStartersUnit}`
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const openLocalSelection = (data: ParsedStartListSuccess) => {
    const disc = selectedRace?.discipline_code || 'GS';
    const cat = selectedRace?.fis_category || 'FIS';
    const gender = selectedRace?.gender || 'M';
    const resort = selectedRace?.resort || 'LOCAL';
    const label = selectedRace?.name || t.badgeLocal;

    onSelectRace({
      kind: 'startlist',
      dailyRaceId: targetRaceId || 'local',
      codex: data.codex ?? selectedRace?.fis_codex ?? null,
      discipline: disc,
      category: cat,
      gender,
      resort,
      date: selectedRace?.race_date ?? null,
      fisResultsUrl: selectedRace?.fis_results_url,
      label,
      localPreview: {
        sourceKind: data.sourceKind,
        codex: data.codex,
        entries: data.entries,
        localPointsByBib: data.localPointsByBib,
      },
    });
    onClose();
  };

  const openServerCommunitySelection = (
    payload: CommunityStartListPayload
  ) => {
    onSelectRace({
      kind: 'startlist',
      dailyRaceId: payload.race_id,
      codex: payload.codex,
      discipline: payload.race.discipline,
      category: payload.race.category,
      gender: payload.race.gender,
      resort: payload.race.place,
      date: payload.race.race_date,
      fisResultsUrl: payload.race.fis_results_url,
      label: `${payload.race.place} · ${payload.race.category} ${payload.race.discipline}`,
    });
    onClose();
  };

  const openLiveOverrideSelection = (links: RaceFeedLinkSummary[]) => {
    const primary = links[0];
    if (!primary || !selectedRace) return;
    if (
      primary.provider === 'livetiming_com' &&
      /^\d{4,10}$/.test(primary.external_race_id)
    ) {
      onSelectRace({
        kind: 'live',
        ltId: Number.parseInt(primary.external_race_id, 10),
        sourceType: 'U',
        fisRaceId: selectedRace.fis_race_id,
        fisLiveCodex: selectedRace.fis_live_codex ?? null,
        label: selectedRace.name,
      });
      onClose();
      return;
    }
    if (primary.provider === 'fis_live') {
      onSelectRace({
        kind: 'fis-live',
        codex: primary.external_race_id,
        fisRaceId: selectedRace.fis_race_id,
        date: selectedRace.race_date ?? null,
        label: selectedRace.name,
      });
      onClose();
      return;
    }
    onSelectRace({
      kind: 'feed',
      provider: primary.provider,
      raceId: primary.external_race_id,
      fisRaceId: selectedRace.fis_race_id,
      date: selectedRace.race_date ?? null,
      label: selectedRace.name,
    });
    onClose();
  };

  const handleSubmit = async () => {
    if (!parsed) return;

    if (!shareOptIn || !targetRaceId) {
      openLocalSelection(parsed);
      return;
    }

    const barePayload = buildStartListPostPayload(targetRaceId, parsed);
    const bodyText = JSON.stringify(barePayload);
    if (new TextEncoder().encode(bodyText).length > 8192) {
      setErrorState({
        code: 'payload_too_large',
        detail: mapLocalizedError('generic', 'Payload exceeds 8 KB limit.'),
      });
      return;
    }

    setSharing(true);
    setErrorState(null);
    try {
      const res = await fetch('/api/internal/startlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyText,
      });

      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        detail?: string;
        startlist?: CommunityStartListPayload;
        feed_links?: RaceFeedLinkSummary[];
      };

      if (res.ok && json.ok && json.startlist) {
        onSharedStartList(targetRaceId, json.startlist);
        openServerCommunitySelection(json.startlist);
        return;
      }

      const errCode =
        res.status === 429 ? 'rate_limited' : json.error || 'generic';
      const detail = mapLocalizedError(errCode, json.detail || '');
      setErrorState({
        code: errCode,
        detail,
        existingStartlist: json.startlist,
        feedLinks: json.feed_links,
      });
      setStatusAnnouncement(detail);
    } catch {
      const msg = mapLocalizedError('generic', '');
      setErrorState({ code: 'generic', detail: msg });
      setStatusAnnouncement(msg);
    } finally {
      setSharing(false);
    }
  };

  const formattedPayloadBytes =
    locale === 'fr'
      ? `${payloadPreviewBytes.toLocaleString('fr-CA')} o`
      : `${payloadPreviewBytes.toLocaleString('en-CA')} B`;

  return (
    <div
      className="hub-startlist-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.dialogAria}
    >
      <div className="hub-startlist-modal">
        <div className="hub-startlist-modal-head">
          <div className="hub-startlist-title-wrap">
            <span className="hub-badge hub-badge-positive">
              {t.privacyBadge}
            </span>
            <h2 className="hub-startlist-title">{t.dialogTitle}</h2>
          </div>
          <button
            type="button"
            className="hub-btn hub-btn-secondary hub-btn-sm"
            aria-label={t.closeAria}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <p className="hub-startlist-privacy">{t.privacyNotice}</p>

        <div className="hub-startlist-field">
          <label htmlFor="hub-startlist-race-select" className="hub-field-label">
            {t.targetRaceLabel}
          </label>
          <select
            id="hub-startlist-race-select"
            className="hub-select"
            value={targetRaceId}
            onChange={(e) => {
              const nextId = e.target.value;
              setTargetRaceId(nextId);
              if (!nextId) setShareOptIn(false);
            }}
            disabled={parsing || sharing}
          >
            <option value="">{t.targetRaceLocalOnly}</option>
            {eligibleRaces.map((r) => (
              <option key={r.daily_race_id} value={r.daily_race_id}>
                {r.name}
                {r.fis_codex ? ` · CODEX ${r.fis_codex}` : ''}
              </option>
            ))}
          </select>
        </div>

        <div
          className={`hub-startlist-dropzone ${dragActive ? 'is-drag-active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFileSelected(e.dataTransfer.files?.[0]);
          }}
        >
          <input
            ref={fileInputRef}
            id="hub-startlist-file-input"
            type="file"
            accept=".pdf,.csv,.tsv,.txt,application/pdf,text/csv,text/tab-separated-values,text/plain"
            className="sr-only"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            disabled={parsing || sharing}
          />
          <p className="hub-startlist-drop-title">{t.dropPrompt}</p>
          <p className="hub-startlist-drop-hint">{t.dropHint}</p>
          <button
            type="button"
            className="hub-btn hub-btn-secondary"
            disabled={parsing || sharing}
            onClick={() => fileInputRef.current?.click()}
          >
            {parsing ? t.parsingLabel : t.chooseFileBtn}
          </button>
        </div>

        {errorState && (
          <div className="hub-state-box hub-state-error" role="alert">
            <p>{errorState.detail}</p>
            <div className="hub-empty-actions">
              {errorState.existingStartlist && (
                <button
                  type="button"
                  className="hub-btn hub-btn-accent hub-btn-sm"
                  onClick={() =>
                    openServerCommunitySelection(errorState.existingStartlist!)
                  }
                >
                  {t.openExistingBtn}
                </button>
              )}
              {errorState.feedLinks && errorState.feedLinks.length > 0 && (
                <button
                  type="button"
                  className="hub-btn hub-btn-accent hub-btn-sm"
                  onClick={() => openLiveOverrideSelection(errorState.feedLinks!)}
                >
                  {t.switchLiveBtn}
                </button>
              )}
              {parsed && (
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary hub-btn-sm"
                  onClick={() => openLocalSelection(parsed)}
                >
                  {t.openLocalBtn}
                </button>
              )}
            </div>
          </div>
        )}

        {parsed && (
          <div className="hub-startlist-parsed-card">
            <div className="hub-startlist-parsed-head">
              <span className="hub-field-label">{t.parsedSummaryTitle}</span>
              <span className="hub-badge hub-badge-positive">
                {t.parsedPiiStatus}
              </span>
            </div>

            <div className="hub-startlist-stats-grid tabular-nums">
              <div className="hub-stat-cell">
                <span className="hub-stat-label">{t.parsedStartersLabel}</span>{' '}
                <span className="hub-stat-value">{parsed.stats.parsedCount}</span>
              </div>
              <div className="hub-stat-cell">
                <span className="hub-stat-label">{t.parsedCodexLabel}</span>{' '}
                <span className="hub-stat-value">{parsed.codex ?? '—'}</span>
              </div>
              <div className="hub-stat-cell">
                <span className="hub-stat-label">{t.parsedFiveDigitLabel}</span>{' '}
                <span className="hub-stat-value">
                  {parsed.stats.legacyFiveDigitCount}
                </span>
              </div>
              <div className="hub-stat-cell">
                <span className="hub-stat-label">{t.parsedPayloadLabel}</span>{' '}
                <span className="hub-stat-value">{formattedPayloadBytes}</span>
              </div>
            </div>

            <label
              htmlFor="hub-startlist-optin"
              className={`hub-startlist-optin ${
                !targetRaceId ? 'is-disabled' : ''
              }`}
            >
              <input
                id="hub-startlist-optin"
                type="checkbox"
                checked={shareOptIn && Boolean(targetRaceId)}
                disabled={!targetRaceId || sharing}
                onChange={(e) => setShareOptIn(e.target.checked)}
              />
              <span className="hub-startlist-optin-copy">
                <span className="hub-startlist-optin-label">{t.optInLabel}</span>{' '}
                <span className="hub-startlist-optin-hint">
                  {t.optInHintPrefix}
                  {formattedPayloadBytes}
                  {t.optInHintSuffix}
                </span>
              </span>
            </label>

            <div className="hub-startlist-actions">
              <button
                type="button"
                className="hub-btn hub-btn-accent"
                disabled={sharing}
                onClick={() => void handleSubmit()}
              >
                {sharing
                  ? t.sharingBusy
                  : shareOptIn && targetRaceId
                  ? t.shareAndOpenBtn
                  : t.openLocalBtn}
              </button>
              {shareOptIn && targetRaceId && (
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary"
                  disabled={sharing}
                  onClick={() => openLocalSelection(parsed)}
                >
                  {t.openLocalBtn}
                </button>
              )}
            </div>
          </div>
        )}

        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {statusAnnouncement}
        </p>
      </div>
    </div>
  );
}
