'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { Locale } from '@/data/runStore';
import { HUB_COPY } from './hubCopy';
import { useHubStore } from './hubStore';

/**
 * next/dynamic renders `loading` without the panel's props, so HubShell hands
 * the route locale down through this context.
 */
export const HubLocaleContext = createContext<Locale>('en');

type PanelKey = keyof (typeof HUB_COPY)['en']['panelLoading'];

function SkeletonFrame({
  panel,
  className,
  children,
}: {
  panel: PanelKey;
  className: string;
  children: ReactNode;
}) {
  const locale = useContext(HubLocaleContext);
  return (
    <div className={`${className} hub-skel-panel`} role="status">
      <span className="sr-only">{HUB_COPY[locale].panelLoading[panel]}</span>
      {children}
    </div>
  );
}

function Bar({ className }: { className: string }) {
  return <span className={`hub-skel-bar ${className}`} aria-hidden="true" />;
}

function FieldBars({ wide = false }: { wide?: boolean }) {
  return (
    <div className={`hub-field ${wide ? 'hub-field-wide' : ''}`}>
      <Bar className="hub-skel-label hub-skel-w45" />
      <Bar className="hub-skel-control" />
    </div>
  );
}

const SHEET_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

export function RaceSkeleton() {
  const hasRace = useHubStore((s) => s.selectedRace !== null);

  if (!hasRace) {
    return (
      <SkeletonFrame panel="RACE" className="hub-panel">
        <div className="hub-state-box">
          <Bar className="hub-skel-line hub-skel-w80" />
          <Bar className="hub-skel-line hub-skel-w45 hub-skel-mobile-only" />
          <div className="hub-empty-actions">
            <Bar className="hub-skel-btn" />
            <Bar className="hub-skel-btn is-wide" />
          </div>
        </div>
      </SkeletonFrame>
    );
  }

  return (
    <SkeletonFrame panel="RACE" className="hub-panel hub-race-panel">
      <div className="hub-skel-stack">
        <Bar className="hub-skel-h14 hub-skel-w35" />
        <Bar className="hub-skel-h20 hub-skel-w80" />
      </div>
      <Bar className="hub-skel-control" />
      <div className="hub-skel-rows">
        {SHEET_ROWS.map((row) => (
          <div key={row} className="hub-skel-row">
            <Bar className="hub-skel-h16 hub-skel-w10" />
            <Bar className="hub-skel-h16 hub-skel-w45" />
            <Bar className="hub-skel-h16 hub-skel-w20" />
          </div>
        ))}
      </div>
    </SkeletonFrame>
  );
}

export function CalcSkeleton() {
  return (
    <SkeletonFrame panel="CALC" className="hub-panel hub-calc-suite">
      <Bar className="hub-skel-control" />
      <div className="hub-instrument-panel">
        <div className="hub-instrument-head">
          <Bar className="hub-skel-h20 hub-skel-w45" />
        </div>
        <div className="hub-calc-split">
          <div className="hub-calc-controls">
            <div className="hub-form-grid">
              <FieldBars />
              <FieldBars />
              <FieldBars />
              <FieldBars />
              <FieldBars wide />
            </div>
          </div>
          <div className="hub-calc-readout">
            <div className="hub-hero-readout-grid">
              {[0, 1].map((kpi) => (
                <div key={kpi} className="hub-hero-kpi">
                  <Bar className="hub-skel-h14 hub-skel-w45" />
                  <Bar className="hub-skel-kpi hub-skel-w80" />
                  <Bar className="hub-skel-h16 hub-skel-w80" />
                </div>
              ))}
            </div>
            <Bar className="hub-skel-slider" />
          </div>
        </div>
      </div>
    </SkeletonFrame>
  );
}

export function AthletesSkeleton() {
  return (
    <SkeletonFrame panel="ATHLETES" className="hub-panel hub-athletes-panel">
      <div className="hub-toolbar hub-athlete-toolbar">
        <div className="hub-field hub-field-grow">
          <Bar className="hub-skel-label hub-skel-w45" />
          <Bar className="hub-skel-control" />
        </div>
        <Bar className="hub-skel-btn" />
      </div>
      <Bar className="hub-skel-note" />
    </SkeletonFrame>
  );
}

export function RosterSkeleton() {
  return (
    <SkeletonFrame panel="ROSTERS" className="hub-roster-bar">
      <div className="hub-roster-bar-head">
        <Bar className="hub-skel-h20 hub-skel-w45" />
        <Bar className="hub-skel-btn" />
      </div>
      <Bar className="hub-skel-h16 hub-skel-w80" />
      <div className="hub-roster-form">
        <FieldBars />
        <FieldBars />
        <FieldBars />
        <FieldBars />
        <Bar className="hub-skel-btn" />
      </div>
    </SkeletonFrame>
  );
}
