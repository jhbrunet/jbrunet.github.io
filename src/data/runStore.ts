import { create } from 'zustand';

export type Locale = 'en' | 'fr';

const LOCALE_STORAGE_KEY = 'jb_locale_v1';

/* --------------------------------------------------------------------------
 * Zero-Re-Render High-Frequency Scroll Telemetry Channel
 * Scroll progress & run clock tick at 60–120Hz via DOM refs and CSS custom
 * properties (--course-progress) instead of triggering React tree renders.
 * -------------------------------------------------------------------------- */
export interface RunTelemetrySnapshot {
  progress: number;
  elapsedSeconds: number;
}

type TelemetryListener = (snapshot: RunTelemetrySnapshot) => void;

const telemetryState: RunTelemetrySnapshot = {
  progress: 0,
  elapsedSeconds: 0,
};

const telemetryListeners = new Set<TelemetryListener>();

export function getRunTelemetry(): RunTelemetrySnapshot {
  return telemetryState;
}

export function subscribeRunTelemetry(listener: TelemetryListener): () => void {
  telemetryListeners.add(listener);
  listener(telemetryState);
  return () => {
    telemetryListeners.delete(listener);
  };
}

export function publishRunTelemetry(progress: number, elapsedSeconds: number): void {
  const clamped = Math.min(1, Math.max(0, progress));
  const clampedSec = Math.max(0, elapsedSeconds);
  telemetryState.progress = clamped;
  telemetryState.elapsedSeconds = clampedSec;

  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty(
      '--course-progress',
      clamped.toFixed(4)
    );
  }

  telemetryListeners.forEach((fn) => fn(telemetryState));
}

interface RunState {
  locale: Locale;
  activeGate: string;
  mobileNavOpen: boolean;
  mobileCurveOpen: boolean;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  hydrateLocale: () => void;
  setActiveGate: (gate: string) => void;
  setMobileNavOpen: (open: boolean) => void;
  setMobileCurveOpen: (open: boolean) => void;
}

function persistLocale(locale: Locale) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore private mode storage errors
  }
}

export const useRunStore = create<RunState>((set) => ({
  locale: 'en',
  activeGate: '00',
  mobileNavOpen: false,
  mobileCurveOpen: false,
  setLocale: (locale) => {
    persistLocale(locale);
    set({ locale });
  },
  toggleLocale: () =>
    set((state) => {
      const next: Locale = state.locale === 'en' ? 'fr' : 'en';
      persistLocale(next);
      return { locale: next };
    }),
  hydrateLocale: () => {
    if (typeof window === 'undefined') return;
    try {
      const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (stored === 'en' || stored === 'fr') {
        set({ locale: stored });
      }
    } catch {
      // Ignore storage failures
    }
  },
  setActiveGate: (activeGate) =>
    set((state) => (state.activeGate === activeGate ? state : { activeGate })),
  setMobileNavOpen: (mobileNavOpen) =>
    set((state) => ({
      mobileNavOpen,
      mobileCurveOpen: mobileNavOpen ? false : state.mobileCurveOpen,
    })),
  setMobileCurveOpen: (mobileCurveOpen) =>
    set((state) => ({
      mobileCurveOpen,
      mobileNavOpen: mobileCurveOpen ? false : state.mobileNavOpen,
    })),
}));

export function formatRunClock(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
