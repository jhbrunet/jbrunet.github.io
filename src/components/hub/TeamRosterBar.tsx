'use client';

import { useState, type FormEvent } from 'react';
import type { Locale } from '@/data/runStore';
import { getHubCopy } from './hubCopy';
import { useHubStore } from './hubStore';

interface TeamRosterBarProps {
  locale: Locale;
  onClose?: () => void;
}

export function TeamRosterBar({ locale, onClose }: TeamRosterBarProps) {
  const copy = getHubCopy(locale);
  const teamRosters = useHubStore((s) => s.teamRosters);
  const pinnedTokens = useHubStore((s) => s.pinnedTokens);
  const addTeamRoster = useHubStore((s) => s.addTeamRoster);
  const toggleTeamRosterActive = useHubStore((s) => s.toggleTeamRosterActive);
  const removeTeamRoster = useHubStore((s) => s.removeTeamRoster);
  const clearPinnedTokens = useHubStore((s) => s.clearPinnedTokens);

  const [name, setName] = useState('');
  const [tokensInput, setTokensInput] = useState('');
  const [clubMatch, setClubMatch] = useState('');
  const [nationMatch, setNationMatch] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const rawTokens = tokensInput
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const fisCodes = rawTokens.filter((t) => /^\d{5,8}$/.test(t));
    const textTokens = rawTokens.filter((t) => !/^\d{5,8}$/.test(t));

    let resolvedClub = clubMatch.trim();
    let resolvedNation = nationMatch.trim().toUpperCase();
    for (const tok of textTokens) {
      if (!resolvedNation && /^[A-Za-z]{3}$/.test(tok)) {
        resolvedNation = tok.toUpperCase();
      } else if (!resolvedClub) {
        resolvedClub = tok;
      }
    }

    if (
      !name.trim() &&
      fisCodes.length === 0 &&
      !resolvedClub &&
      !resolvedNation
    ) {
      return;
    }

    const fallbackName =
      resolvedClub || resolvedNation || fisCodes.join(', ') || 'TEAM';
    addTeamRoster({
      name: name.trim() || fallbackName,
      fisCodes,
      clubMatch: resolvedClub || undefined,
      nationMatch: resolvedNation || undefined,
    });

    setName('');
    setTokensInput('');
    setClubMatch('');
    setNationMatch('');
  };

  return (
    <section
      className="hub-roster-bar"
      aria-label={copy.teamRosters.title}
    >
      <div className="hub-roster-bar-head">
        <div>
          <span className="hub-field-label">{copy.teamRosters.title}</span>
          <span className="hub-race-subline"> · {copy.teamRosters.subtitle}</span>
        </div>
        <div className="hub-roster-form-actions">
          {pinnedTokens.length > 0 && (
            <button
              type="button"
              className="hub-btn hub-btn-secondary hub-btn-sm"
              onClick={clearPinnedTokens}
            >
              {copy.teamRosters.clearAllBtn} ({pinnedTokens.length})
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="hub-btn hub-btn-secondary hub-btn-sm"
              onClick={onClose}
            >
              {copy.teamRosters.closeBtn}
            </button>
          )}
        </div>
      </div>

      {teamRosters.length > 0 ? (
        <div className="hub-roster-list">
          {teamRosters.map((roster) => {
            const badgeMeta = [
              roster.fisCodes.length > 0
                ? `${roster.fisCodes.length} FIS`
                : null,
              roster.clubMatch || null,
              roster.nationMatch || null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <div
                key={roster.id}
                className={`hub-roster-chip-wrap ${
                  roster.active ? 'is-active' : ''
                }`}
              >
                <button
                  type="button"
                  className="hub-roster-chip-btn"
                  aria-pressed={roster.active}
                  aria-label={`${copy.teamRosters.toggleAriaPrefix}: ${roster.name}`}
                  onClick={() => toggleTeamRosterActive(roster.id)}
                >
                  <span>{roster.name}</span>
                  {badgeMeta && (
                    <span className="hub-race-subline">({badgeMeta})</span>
                  )}
                  <span>
                    {roster.active
                      ? copy.teamRosters.activeTag
                      : copy.teamRosters.inactiveTag}
                  </span>
                </button>
                <button
                  type="button"
                  className="hub-roster-remove-btn"
                  aria-label={`${copy.teamRosters.removeAriaPrefix}: ${roster.name}`}
                  onClick={() => removeTeamRoster(roster.id)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="hub-race-subline">{copy.teamRosters.empty}</p>
      )}

      <form className="hub-roster-form" onSubmit={handleSubmit}>
        <label className="hub-field-stack">
          <span className="hub-field-label">{copy.teamRosters.nameLabel}</span>
          <input
            type="text"
            className="hub-input hub-sheet-search"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={copy.teamRosters.namePlaceholder}
          />
        </label>
        <label className="hub-field-stack">
          <span className="hub-field-label">{copy.teamRosters.tokensLabel}</span>
          <input
            type="text"
            className="hub-input hub-sheet-search"
            value={tokensInput}
            onChange={(e) => setTokensInput(e.target.value)}
            placeholder={copy.teamRosters.tokensPlaceholder}
          />
        </label>
        <label className="hub-field-stack">
          <span className="hub-field-label">{copy.teamRosters.clubLabel}</span>
          <input
            type="text"
            className="hub-input hub-sheet-search"
            value={clubMatch}
            onChange={(e) => setClubMatch(e.target.value)}
            placeholder={copy.teamRosters.clubPlaceholder}
          />
        </label>
        <label className="hub-field-stack">
          <span className="hub-field-label">{copy.teamRosters.nationLabel}</span>
          <input
            type="text"
            className="hub-input hub-sheet-search"
            value={nationMatch}
            onChange={(e) => setNationMatch(e.target.value)}
            placeholder={copy.teamRosters.nationPlaceholder}
            maxLength={4}
          />
        </label>
        <div className="hub-roster-form-actions">
          <button type="submit" className="hub-btn hub-btn-accent hub-btn-sm">
            {copy.teamRosters.addBtn}
          </button>
        </div>
      </form>
    </section>
  );
}
