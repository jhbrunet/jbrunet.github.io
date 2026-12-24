'use client';

import { useEffect, useRef } from 'react';
import {
  BIB_IDENTITY,
  COURSE_GATE_STATUSES,
  HERO_COPY,
  RUN_EXPERIENCE_COPY,
} from '@/data/siteChromeData';
import {
  formatRunClock,
  subscribeRunTelemetry,
  useRunStore,
  type Locale,
} from '@/data/runStore';
import { playSplitTick, playStartWand } from '@/lib/alpineAudio';

interface CourseTelemetryDeckProps {
  locale: Locale;
  activeGate: string;
  visitedGates: string[];
  onJumpGate: (gateId: string) => void;
  onInspectGate?: (gateId: string) => void;
}

export function CourseTelemetryDeck({
  locale,
  activeGate,
  visitedGates,
  onJumpGate,
  onInspectGate,
}: CourseTelemetryDeckProps) {
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const edgeBarsRef = useRef<HTMLDivElement | null>(null);

  const soundEnabled = useRunStore((s) => s.soundEnabled);
  const shortcutsEnabled = useRunStore((s) => s.shortcutsEnabled);
  const toggleSound = useRunStore((s) => s.toggleSound);
  const toggleShortcuts = useRunStore((s) => s.toggleShortcuts);

  const heroCopy = HERO_COPY[locale];
  const runCopy = RUN_EXPERIENCE_COPY[locale];
  const currentGateStatus =
    COURSE_GATE_STATUSES.find((g) => g.gate === activeGate) ??
    COURSE_GATE_STATUSES[0];

  useEffect(() => {
    return subscribeRunTelemetry(({ elapsedSeconds, velocity }) => {
      if (clockRef.current) {
        clockRef.current.textContent = formatRunClock(elapsedSeconds);
      }
      if (edgeBarsRef.current) {
        const litCount = Math.round(velocity * 5);
        const bars = edgeBarsRef.current.children;
        for (let i = 0; i < bars.length; i += 1) {
          bars[i].classList.toggle('is-lit', i < litCount);
        }
      }
    });
  }, []);

  const handleToggleSound = () => {
    const next = toggleSound();
    if (next) playStartWand(true);
  };

  return (
    <div className="course-telemetry-deck" aria-label={heroCopy.railAria}>
      <div className="deck-top-row">
        <div className="deck-identity-group">
          <div className="deck-bib-row">
            <span className="rail-bib-code" translate="no">
              {BIB_IDENTITY.nation}{' '}
              <span aria-hidden="true">·</span>{' '}
              FIS {BIB_IDENTITY.fisCode}
            </span>{' '}
            <span className="site-legal-sep" aria-hidden="true">
              ·
            </span>{' '}
            <span className="rail-bib-role">
              {BIB_IDENTITY.disciplineRole[locale]}
            </span>
          </div>

          <div className="deck-metrics-cluster tabular-nums">
            <span className="rail-clock-label">{heroCopy.runTimeLabel}</span>{' '}
            <span
              ref={clockRef}
              className="rail-clock-digits run-clock"
              aria-live="off"
            >
              00:00.00
            </span>{' '}
            <span
              key={activeGate}
              className={`rail-split-delta ${
                activeGate === '07' || activeGate === '08' ? 'is-peak' : ''
              }`}
            >
              {currentGateStatus.splitDelta[locale]}
            </span>{' '}
            <span className="deck-edge-cluster">
              <span className="rail-edge-label">{runCopy.edgeLoad}</span>{' '}
              <span ref={edgeBarsRef} className="rail-edge-bars" aria-hidden="true">
                <span className="rail-edge-bar" />
                <span className="rail-edge-bar" />
                <span className="rail-edge-bar" />
                <span className="rail-edge-bar" />
                <span className="rail-edge-bar" />
              </span>
            </span>{' '}
            <span className="rail-gates-tally">
              {visitedGates.length}/8 {runCopy.gatesUnit}
            </span>
          </div>
        </div>

        <div className="deck-controls-row">
          <button
            type="button"
            className={`rail-sfx-btn ${soundEnabled ? 'is-sound-on' : ''}`}
            aria-pressed={soundEnabled}
            onClick={handleToggleSound}
          >
            <span className="audio-dot" aria-hidden="true" />{' '}
            {soundEnabled ? runCopy.sfxOn : runCopy.sfxOff}
          </button>{' '}
          <button
            type="button"
            data-shortcuts-toggle="true"
            className={`rail-keys-hint rail-keys-toggle ${
              shortcutsEnabled ? 'is-on' : 'is-off'
            }`}
            aria-pressed={shortcutsEnabled}
            aria-label={`${
              shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint
            } — ${runCopy.keysToggleAria}`}
            onClick={() => toggleShortcuts()}
          >
            {shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint}
          </button>{' '}
          <span className="kbd-chip" aria-hidden="true">
            ⌘K / 0–8
          </span>
        </div>
      </div>

      <div className="deck-scrubber-row">
        <span className="rail-gate-status">{currentGateStatus.label[locale]}</span>
        <ul
          className="rail-gate-pips is-stage-row"
          aria-label={heroCopy.scrubberTitle}
        >
          {COURSE_GATE_STATUSES.slice(1).map((g) => {
            const isCurrent = activeGate === g.gate;
            const isVisited = visitedGates.includes(g.gate);
            const shortText = g.mobileShort[locale].replace(/^[GP]\d{2}\s*·\s*/, '');
            return (
              <li key={g.gate} className="rail-gate-pip-li">
                <button
                  type="button"
                  data-gate-pip={g.gate}
                  className={`rail-gate-pip ${
                    isCurrent ? 'is-active' : isVisited ? 'is-visited' : ''
                  }`}
                  title={g.label[locale]}
                  aria-label={g.label[locale]}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => {
                    playSplitTick(soundEnabled);
                    if (onInspectGate) {
                      onInspectGate(g.gate);
                    } else {
                      onJumpGate(g.gate);
                    }
                  }}
                >
                  <span className="pip-num tabular-nums">{g.gate}</span>
                  <span className="pip-sub">{shortText}</span>
                </button>{' '}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rail-progress-bar" aria-hidden="true">
        <span className="rail-progress-bar-fill" />
      </div>
    </div>
  );
}
