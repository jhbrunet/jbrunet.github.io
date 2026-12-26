import { create } from 'zustand';

export type Locale = 'en' | 'fr';
export type HubTheme = 'dark' | 'snow';

const LOCALE_STORAGE_KEY = 'jb_locale_v1';
const HUB_THEME_STORAGE_KEY = 'jb_hub_theme_v1';
const SHORTCUTS_STORAGE_KEY = 'jb_shortcuts_v1';

/* --------------------------------------------------------------------------
 * Zero-Re-Render High-Frequency Scroll Telemetry Channel
 * Scroll progress & run clock tick at 60–120Hz via DOM refs and CSS custom
 * properties (--course-progress) instead of triggering React tree renders.
 * -------------------------------------------------------------------------- */
export interface RunTelemetrySnapshot {
  progress: number;
  elapsedSeconds: number;
  velocity: number;
}

type TelemetryListener = (snapshot: RunTelemetrySnapshot) => void;

const telemetryState: RunTelemetrySnapshot = {
  progress: 0,
  elapsedSeconds: 0,
  velocity: 0,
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

export function publishRunTelemetry(
  progress: number,
  elapsedSeconds: number,
  velocity?: number
): void {
  const clamped = Math.min(1, Math.max(0, progress));
  const clampedSec = Math.max(0, elapsedSeconds);
  telemetryState.progress = clamped;
  telemetryState.elapsedSeconds = clampedSec;
  if (typeof velocity === 'number') {
    telemetryState.velocity = Math.min(1, Math.max(0, velocity));
  }

  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty(
      '--course-progress',
      clamped.toFixed(4)
    );
    document.documentElement.style.setProperty(
      '--carve-speed',
      telemetryState.velocity.toFixed(3)
    );
  }

  telemetryListeners.forEach((fn) => fn(telemetryState));
}

export function publishCarveVelocity(velocity: number): void {
  const clampedVel = Math.min(1, Math.max(0, velocity));
  telemetryState.velocity = clampedVel;
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty(
      '--carve-speed',
      clampedVel.toFixed(3)
    );
  }
  telemetryListeners.forEach((fn) => fn(telemetryState));
}

const VALID_COURSE_GATES = new Set(['01', '02', '03', '04', '05', '06', '07', '08']);

interface RunState {
  locale: Locale;
  hubTheme: HubTheme;
  activeGate: string;
  mobileNavOpen: boolean;
  mobileCurveOpen: boolean;
  soundEnabled: boolean;
  shortcutsEnabled: boolean;
  visitedGates: string[];
  runStartMs: number | null;
  runFinishSec: number | null;
  hoveredDlsSeason: string | null;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  hydrateLocale: () => void;
  setHubTheme: (theme: HubTheme) => void;
  toggleHubTheme: () => void;
  hydrateHubTheme: () => void;
  setActiveGate: (gate: string) => void;
  setMobileNavOpen: (open: boolean) => void;
  setMobileCurveOpen: (open: boolean) => void;
  toggleSound: () => boolean;
  toggleShortcuts: () => boolean;
  hydrateShortcuts: () => void;
  markGateVisited: (gate: string) => void;
  recordRunStart: () => void;
  recordRunFinish: () => void;
  resetCourseRun: () => void;
  setHoveredDlsSeason: (seasonId: string | null) => void;
}

function persistLocale(locale: Locale) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore private mode storage errors
  }
}

function persistHubTheme(theme: HubTheme) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HUB_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore private mode storage errors
  }
}

function persistShortcuts(enabled: boolean) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore private mode storage errors
  }
}

export const useRunStore = create<RunState>((set, get) => ({
  locale: 'en',
  hubTheme: 'dark',
  activeGate: '00',
  mobileNavOpen: false,
  mobileCurveOpen: false,
  soundEnabled: false,
  shortcutsEnabled: true,
  visitedGates: [],
  runStartMs: null,
  runFinishSec: null,
  hoveredDlsSeason: null,
  setLocale: (locale) => {
    persistLocale(locale);
    set((state) => (state.locale === locale ? state : { locale }));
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
        set((state) => (state.locale === stored ? state : { locale: stored }));
      }
    } catch {
      // Ignore storage failures
    }
  },
  setHubTheme: (hubTheme) => {
    persistHubTheme(hubTheme);
    set((state) => (state.hubTheme === hubTheme ? state : { hubTheme }));
  },
  toggleHubTheme: () =>
    set((state) => {
      const next: HubTheme = state.hubTheme === 'snow' ? 'dark' : 'snow';
      persistHubTheme(next);
      return { hubTheme: next };
    }),
  hydrateHubTheme: () => {
    if (typeof window === 'undefined') return;
    try {
      const stored = window.localStorage.getItem(HUB_THEME_STORAGE_KEY);
      if (stored === 'dark' || stored === 'snow') {
        set((state) => (state.hubTheme === stored ? state : { hubTheme: stored }));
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
  toggleSound: () => {
    const next = !get().soundEnabled;
    set({ soundEnabled: next });
    return next;
  },
  toggleShortcuts: () => {
    const next = !get().shortcutsEnabled;
    persistShortcuts(next);
    set({ shortcutsEnabled: next });
    return next;
  },
  hydrateShortcuts: () => {
    if (typeof window === 'undefined') return;
    try {
      const stored = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      if (stored === '0') {
        set({ shortcutsEnabled: false });
      } else if (stored === '1') {
        set({ shortcutsEnabled: true });
      }
    } catch {
      // Ignore storage failures
    }
  },
  markGateVisited: (gate) => {
    if (!VALID_COURSE_GATES.has(gate)) return;
    set((state) => {
      if (state.visitedGates.includes(gate)) return state;
      const nextVisited = [...state.visitedGates, gate];
      const started = state.runStartMs ?? performance.now();
      return {
        visitedGates: nextVisited,
        runStartMs: started,
      };
    });
  },
  recordRunStart: () =>
    set((state) =>
      state.runStartMs !== null ? state : { runStartMs: performance.now() }
    ),
  recordRunFinish: () =>
    set((state) => {
      if (state.runFinishSec !== null) return state;
      const start = state.runStartMs ?? performance.now();
      const elapsed = Math.max(0.5, (performance.now() - start) / 1000);
      return {
        runStartMs: start,
        runFinishSec: Number(elapsed.toFixed(2)),
      };
    }),
  resetCourseRun: () =>
    set({
      visitedGates: [],
      runStartMs: null,
      runFinishSec: null,
    }),
  setHoveredDlsSeason: (hoveredDlsSeason) =>
    set((state) =>
      state.hoveredDlsSeason === hoveredDlsSeason ? state : { hoveredDlsSeason }
    ),
}));

export function formatRunClock(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
