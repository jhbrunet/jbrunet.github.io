'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type TouchEvent,
} from 'react';
import { useRunStore, type Locale } from '@/home/data/runStore';
import { playSplitTick } from '@/lib/alpineAudio';
import type { RangeView, ScreenPoint, SkiRangeEngine } from './skiRange/engine';
import { SEASON_SITES } from './skiRange/layout';
import {
  BRACKET_OFFICIAL_RULES,
  PROGRESSION_SECTION_COPY,
  U12_TO_U18_SEASONS,
  type AgeBracketCode,
  type ZoomDetailTier,
} from './u12ToU18ProgressionData';
import { fitRange, type RangeFit } from './u12ToU18Fit';
import { ordinal, ordinalParts } from './u12ToU18Places';
import { RankPing } from './u12ToU18RankPing';

interface U12ToU18ProgressionStageProps {
  routeLocale: Locale;
}

interface ThemePalette {
  isSnow: boolean;
  bg: [number, number, number];
  surface: [number, number, number];
  ink: [number, number, number];
  inkMuted: [number, number, number];
  inkFaint: [number, number, number];
  accent: [number, number, number];
  gold: [number, number, number];
  danger: [number, number, number];
}

/** Orbit camera around a world-space target. zoom 1 = the full range overview. */
interface CameraState {
  yaw: number;
  pitch: number;
  zoom: number;
  x: number;
  y: number;
  z: number;
}

interface HitNode {
  seasonIndex: number;
  sx: number;
  sy: number;
  radius: number;
}

interface StageSize {
  width: number;
  height: number;
  compact: boolean;
}

const FOV_TAN = Math.tan((12 * Math.PI) / 180); // half of CAMERA_FOV (24 deg)

/** Centre and world width of the whole U12 -> U18 range */
const RANGE_CENTER_X = 1.6;
const RANGE_WIDTH = 87;

const ENTRY_ZOOM = 0.62;
const ENTRY_PITCH = 0.26;
const ENTRY_YAW = 0.3;
const REST_PITCH = 0.065;
const REST_YAW = 0.12;

const ZOOM_MIN = 0.62;
const ZOOM_MAX = 18;
const YAW_LIMIT = 0.85;
const PITCH_MIN = 0.05;
const PITCH_MAX = 0.95;
const DRAG_ZOOM_BOOST = 0.18;
const RELEASE_HOLD_MS = 500;

/** How the camera frames each resort: look-at point and the world width that must stay visible */
const RESORT_FRAMES: Record<
  AgeBracketCode,
  { x: number; y: number; z: number; width: number; yaw: number; pitch: number }
> = {
  U12: { x: -31.5, y: 4, z: 5, width: 17.5, yaw: 0.1, pitch: 0.16 },
  U14: { x: -11.5, y: 5.4, z: 4, width: 18, yaw: 0.12, pitch: 0.15 },
  U16: { x: 4, y: 6.4, z: 4, width: 20, yaw: -0.05, pitch: 0.14 },
  U18: { x: 27, y: 6.9, z: 5, width: 39, yaw: 0, pitch: 0.14 },
};

const BRACKETS: ReadonlyArray<{ code: AgeBracketCode; first: number; second: number }> = [
  { code: 'U12', first: 0, second: 1 },
  { code: 'U14', first: 2, second: 3 },
  { code: 'U16', first: 4, second: 5 },
  { code: 'U18', first: 6, second: 7 },
];

/** Second-year summits, whose finishing place glows in the sky behind them */
const PLACES = BRACKETS.map((b) => b.second);

/** The second-year summit closest to the middle of the screen */
function nearestSummit(cam: { x: number; z: number; yaw: number }): number {
  const off = (i: number) =>
    Math.abs((SEASON_SITES[i].x - cam.x) * Math.cos(cam.yaw) - (SEASON_SITES[i].z - cam.z) * Math.sin(cam.yaw));
  return PLACES.reduce((best, i) => (off(i) < off(best) ? i : best));
}

/** Smooth arc over the four second-year summits (#4 -> #3 -> #2 -> #1), shown from Telemetry zoom */
const CREST_ARC: ReadonlyArray<{ x: number; y: number; z: number }> = (() => {
  const pts = BRACKETS.map((b) => SEASON_SITES[b.second]);
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    for (let s = 0; s <= 14; s += 1) {
      const t = s / 14;
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * 1.4 + 0.2,
        z: a.z + (b.z - a.z) * t,
      });
    }
  }
  return out;
})();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Phones and small tablets: same breakpoint as the styles */
const COMPACT_BELOW = 960;
/** World size a picked resort needs there, valley to the top of its halo, and the middle of it */
const COMPACT_FRAMES: Record<AgeBracketCode, { height: number; width: number; y: number }> = {
  U12: { height: 15, width: 19, y: 6.6 },
  U14: { height: 17, width: 20, y: 7.8 },
  U16: { height: 19, width: 21, y: 9 },
  U18: { height: 28, width: 30, y: 12.5 },
};
/** Below this zoom a small screen is back at the whole range */
const COMPACT_SETTLE = 1.3;

let lastFit: { aspect: number; fit: RangeFit } | null = null;
function compactFit(size: StageSize): RangeFit {
  const aspect = size.width / size.height;
  if (!lastFit || lastFit.aspect !== aspect) lastFit = { aspect, fit: fitRange(aspect, FOV_TAN) };
  return lastFit.fit;
}

/** World width visible at zoom 1. Small screens always hold the whole range, first ranking to last. */
function overviewWidth(size: StageSize): number {
  if (size.compact) return compactFit(size).width;
  const aspect = size.width / size.height;
  // Desktop shapes pull back far enough to hold all four resorts
  return clamp(aspect * (32 + 5 * clamp(aspect - 1.2, 0, 1)), 23, RANGE_WIDTH);
}

function viewDistance(size: StageSize, zoom: number): number {
  return overviewWidth(size) / zoom / 2 / (FOV_TAN * (size.width / size.height));
}

function resortZoom(bracket: AgeBracketCode, size: StageSize): number {
  // The inspector panel covers the right side on desktop
  const zoom = size.compact
    ? Math.min(
        (overviewWidth(size) * size.height) / size.width / COMPACT_FRAMES[bracket].height,
        overviewWidth(size) / COMPACT_FRAMES[bracket].width
      )
    : (overviewWidth(size) * 0.6) / RESORT_FRAMES[bracket].width;
  return clamp(zoom, 1.45, 5);
}

function getZoomTier(zoom: number, bracket: AgeBracketCode, size: StageSize): ZoomDetailTier {
  if (zoom >= resortZoom(bracket, size) * 1.5) return 2;
  return zoom >= 1.36 ? 1 : 0;
}

function parseColorToRgb(
  colorStr: string,
  fallback: [number, number, number]
): [number, number, number] {
  const hex = colorStr.trim();
  if (hex.startsWith('#')) {
    const clean = hex.slice(1);
    if (clean.length === 3) {
      return [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ];
    }
    if (clean.length >= 6) {
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ];
    }
  }
  const match = colorStr.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (match) {
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  return fallback;
}

function withAlpha(rgb: [number, number, number], alpha: number): string {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(
    rgb[2]
  )}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function readThemePalette(): ThemePalette {
  const root = document.documentElement;
  const isSnow = root.dataset.theme === 'snow';
  const cs = getComputedStyle(root);
  const pick = (prop: string, fallback: string) =>
    cs.getPropertyValue(prop).trim() || fallback;

  return {
    isSnow,
    bg: parseColorToRgb(
      pick('--color-bg', isSnow ? '#ffffff' : '#08090b'),
      isSnow ? [255, 255, 255] : [8, 9, 11]
    ),
    surface: parseColorToRgb(
      pick('--color-surface', isSnow ? '#f6f8fa' : '#151920'),
      isSnow ? [246, 248, 250] : [21, 25, 32]
    ),
    ink: parseColorToRgb(
      pick('--color-ink', isSnow ? '#0a0c0e' : '#f5f3ee'),
      isSnow ? [10, 12, 14] : [245, 243, 238]
    ),
    inkMuted: parseColorToRgb(
      pick('--color-ink-muted', isSnow ? '#15191e' : '#d5d2cc'),
      isSnow ? [21, 25, 30] : [213, 210, 204]
    ),
    inkFaint: parseColorToRgb(
      pick('--color-ink-faint', isSnow ? '#2c333c' : '#a8a6a0'),
      isSnow ? [44, 51, 60] : [168, 166, 160]
    ),
    accent: parseColorToRgb(
      pick('--color-accent', isSnow ? '#8c2f00' : '#f06d22'),
      isSnow ? [140, 47, 0] : [240, 109, 34]
    ),
    gold: parseColorToRgb(
      pick('--color-accent-secondary', isSnow ? '#633b00' : '#d4a64a'),
      isSnow ? [99, 59, 0] : [212, 166, 74]
    ),
    danger: parseColorToRgb(
      pick('--color-signal-danger', isSnow ? '#941111' : '#f57373'),
      isSnow ? [148, 17, 17] : [245, 115, 115]
    ),
  };
}

/** Simple layered silhouette, only used when WebGL (or the terrain download) is unavailable */
function drawFallbackRange(
  ctx: CanvasRenderingContext2D,
  size: StageSize,
  palette: ThemePalette,
  points: ScreenPoint[]
) {
  const { width, height } = size;
  const base = height * 0.86;
  const unit = Math.min(width / RANGE_WIDTH, (height * 0.55) / 13);
  const cx = width / 2;
  for (let layer = 0; layer < 3; layer += 1) {
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, base);
    SEASON_SITES.forEach((s) => {
      const k = layer === 2 ? 1 : 0.62 + layer * 0.16;
      const px = cx + (s.x - RANGE_CENTER_X) * unit + (2 - layer) * 34;
      const spread = Math.max(3.4, s.y * 0.95) * unit;
      ctx.lineTo(px - spread * 0.5, base - s.y * unit * k * 0.42);
      ctx.lineTo(px, base - s.y * unit * k);
      ctx.lineTo(px + spread * 0.5, base - s.y * unit * k * 0.4);
    });
    ctx.lineTo(width, base);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = withAlpha(palette.inkFaint, 0.16 + layer * 0.14);
    ctx.fill();
  }
  SEASON_SITES.forEach((s, i) => {
    points[i].sx = cx + (s.x - RANGE_CENTER_X) * unit;
    points[i].sy = base - s.y * unit;
    points[i].visible = true;
  });
}

export function U12ToU18ProgressionStage({
  routeLocale,
}: U12ToU18ProgressionStageProps) {
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = routeLocale ?? storeLocale;
  const copy = PROGRESSION_SECTION_COPY[locale];

  const runwayRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomTrackFillRef = useRef<HTMLDivElement | null>(null);
  const scrollBarFillRef = useRef<HTMLDivElement | null>(null);

  const [selectedIndex, setSelectedIndex] = useState<number>(7); // Default focus: #1 Quebec U18
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [detailTier, setDetailTier] = useState<ZoomDetailTier>(0);
  const [zoomReadout, setZoomReadout] = useState<string>('1.0×');
  const [autoOrbit, setAutoOrbit] = useState<boolean>(false);
  const [touchOrbitLocked, setTouchOrbitLocked] = useState<boolean>(false);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  const sizeRef = useRef<StageSize>({ width: 1280, height: 560, compact: false });

  // Mutable camera & scroll refs (zero React re-renders during scroll/animation)
  const currentCamRef = useRef<CameraState>({
    yaw: ENTRY_YAW,
    pitch: ENTRY_PITCH,
    zoom: ENTRY_ZOOM,
    x: RANGE_CENTER_X,
    y: 5,
    z: 2,
  });
  const targetCamRef = useRef<CameraState>({ ...currentCamRef.current });
  const parallaxRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  // Scroll entry (0->1 fly-in) & pinned runway progress (0->1)
  const entryProgressRef = useRef<number>(1);
  const pinProgressRef = useRef<number>(0);

  const manualInspectRef = useRef<boolean>(false);
  const dragExploreActiveRef = useRef<boolean>(false);
  const isReturningToDefaultRef = useRef<boolean>(false);
  const releaseResetTimerRef = useRef<number | null>(null);
  const autoOrbitRef = useRef<boolean>(false);
  const reducedMotionRef = useRef<boolean>(false);

  const selectedIndexRef = useRef<number>(7);
  const hoveredIndexRef = useRef<number | null>(null);
  const detailTierRef = useRef<ZoomDetailTier>(0);
  const hitNodesRef = useRef<HitNode[]>([]);
  const paletteRef = useRef<ThemePalette | null>(null);
  const engineRef = useRef<SkiRangeEngine | null>(null);
  const inViewRef = useRef<boolean>(false);
  const localeRef = useRef<Locale>(locale);

  // Pointer & touch gesture tracking
  const dragStateRef = useRef<{
    active: boolean;
    mode: 'orbit' | 'pan';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    active: false,
    mode: 'orbit',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const touchGestureRef = useRef<{
    mode: 'none' | 'single-pending' | 'single-orbit' | 'single-scroll' | 'pinch';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startDist: 0,
    startZoom: 1,
    lastMidX: 0,
    lastMidY: 0,
    moved: false,
  });

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    selectedIndexRef.current = selectedIndex;
  }, [selectedIndex]);

  useEffect(() => {
    hoveredIndexRef.current = hoveredIndex;
  }, [hoveredIndex]);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  const focusedSeason = U12_TO_U18_SEASONS[selectedIndex] ?? U12_TO_U18_SEASONS[7];
  const focusedRules = BRACKET_OFFICIAL_RULES[focusedSeason.bracket];

  const clearReleaseTimer = useCallback(() => {
    if (releaseResetTimerRef.current !== null) {
      window.clearTimeout(releaseResetTimerRef.current);
      releaseResetTimerRef.current = null;
    }
  }, []);

  /** Scroll-driven pose: high panorama -> full range -> slow sweep (or travel, on narrow screens) */
  const computeNaturalScrollCamera = useCallback((): CameraState => {
    if (sizeRef.current.compact) {
      const q = reducedMotionRef.current ? 1 : clamp(entryProgressRef.current, 0, 1);
      const e = q * q * (3 - 2 * q);
      const fit = compactFit(sizeRef.current);
      return {
        yaw: fit.yaw + lerp(0.16, 0, e),
        pitch: fit.pitch + lerp(0.1, 0, e),
        zoom: lerp(0.8, 1, e),
        x: fit.x,
        y: fit.y,
        z: fit.z,
      };
    }
    const travel = Math.max(0, RANGE_WIDTH - 6 - overviewWidth(sizeRef.current)) / 2;
    if (reducedMotionRef.current) {
      return {
        yaw: REST_YAW,
        pitch: REST_PITCH,
        zoom: 1,
        x: RANGE_CENTER_X + travel,
        y: 7.4,
        z: 2,
      };
    }
    const p = clamp(entryProgressRef.current, 0, 1);
    const entry = p * p * (3 - 2 * p);
    const pin = pinProgressRef.current;
    const sweep = pin * pin * (3 - 2 * pin);

    return {
      yaw: lerp(ENTRY_YAW, REST_YAW, entry) - sweep * (travel > 0 ? 0.2 : 0.34),
      pitch: lerp(ENTRY_PITCH, REST_PITCH, entry) + Math.sin(pin * Math.PI) * 0.035,
      zoom: lerp(ENTRY_ZOOM, 1, Math.pow(entry, 1.15)) + (travel > 0 ? 0 : sweep * 0.08),
      x: RANGE_CENTER_X + (travel > 0 ? lerp(-travel, travel, sweep) : sweep * -2.4),
      y: lerp(5, 7.4, entry),
      z: 2,
    };
  }, []);

  /** Frames the resort of a season; tier 2 moves in closer on the selected mountain */
  const frameSeason = useCallback((idx: number, tier: ZoomDetailTier): CameraState => {
    const season = U12_TO_U18_SEASONS[idx];
    const frame = RESORT_FRAMES[season.bracket];
    const site = SEASON_SITES[idx];
    const pull = tier === 2 ? 0.6 : 0.12;
    return {
      yaw: frame.yaw,
      pitch: frame.pitch,
      zoom: resortZoom(season.bracket, sizeRef.current) * (tier === 2 ? 2.3 : 1),
      x: lerp(frame.x, site.x, pull),
      y: sizeRef.current.compact ? COMPACT_FRAMES[season.bracket].y : lerp(frame.y, site.y, pull),
      z: lerp(frame.z, site.z, pull),
    };
  }, []);

  const scheduleReturnToDefault = useCallback(() => {
    clearReleaseTimer();
    if (manualInspectRef.current || autoOrbitRef.current) return;
    releaseResetTimerRef.current = window.setTimeout(() => {
      releaseResetTimerRef.current = null;
      if (manualInspectRef.current || autoOrbitRef.current) return;
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = true;
      targetCamRef.current = computeNaturalScrollCamera();
    }, RELEASE_HOLD_MS);
  }, [clearReleaseTimer, computeNaturalScrollCamera]);

  /** Dragging in Overview glides along the range with a slight push-in */
  const applyDynamicPeakGlide = useCallback(
    (yawVal: number, dragBlend: number) => {
      const natural = computeNaturalScrollCamera();
      const blend = clamp(dragBlend, 0, 1);
      const sweep = clamp((yawVal - natural.yaw) / 0.6, -1, 1);
      targetCamRef.current.zoom = lerp(
        natural.zoom,
        Math.max(1, natural.zoom) + DRAG_ZOOM_BOOST,
        blend
      );
      targetCamRef.current.x = natural.x - sweep * (sizeRef.current.compact ? 4 : 13) * blend;
    },
    [computeNaturalScrollCamera]
  );

  const syncZoomIndicator = useCallback((zoomValue: number) => {
    const ratio = clamp(
      Math.log(zoomValue / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN),
      0.04,
      1
    );
    if (zoomTrackFillRef.current) {
      zoomTrackFillRef.current.style.setProperty('--u18-zoom-scale', ratio.toFixed(3));
    }
    const bracket = U12_TO_U18_SEASONS[selectedIndexRef.current].bracket;
    const nextTier = getZoomTier(zoomValue, bracket, sizeRef.current);
    if (nextTier !== detailTierRef.current) {
      detailTierRef.current = nextTier;
      setDetailTier(nextTier);
      playSplitTick(useRunStore.getState().soundEnabled);
    }
    const formatted =
      localeRef.current === 'fr'
        ? `${zoomValue.toFixed(1).replace('.', ',')}×`
        : `${zoomValue.toFixed(1)}×`;
    setZoomReadout((prev) => (prev === formatted ? prev : formatted));
  }, []);

  /** Selects a season and flies to its resort (keeps the current detail tier when already zoomed in) */
  const focusSeason = useCallback(
    (idx: number) => {
      clearReleaseTimer();
      const inRange = clamp(idx, 0, U12_TO_U18_SEASONS.length - 1);
      // Small screens pick a whole age group, told by its second-year result
      const clamped = sizeRef.current.compact ? inRange | 1 : inRange;
      setSelectedIndex(clamped);
      selectedIndexRef.current = clamped;
      manualInspectRef.current = true;
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = false;
      setAutoOrbit(false);
      playSplitTick(useRunStore.getState().soundEnabled);
      targetCamRef.current = frameSeason(clamped, detailTierRef.current === 2 ? 2 : 1);
    },
    [clearReleaseTimer, frameSeason]
  );

  const setTierZoom = useCallback(
    (tier: ZoomDetailTier) => {
      clearReleaseTimer();
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = false;
      setAutoOrbit(false);
      manualInspectRef.current = tier !== 0;
      targetCamRef.current =
        tier === 0 ? computeNaturalScrollCamera() : frameSeason(selectedIndexRef.current, tier);
      playSplitTick(useRunStore.getState().soundEnabled);
    },
    [clearReleaseTimer, computeNaturalScrollCamera, frameSeason]
  );

  const adjustZoom = useCallback(
    (factor: number) => {
      clearReleaseTimer();
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = false;

      const tgt = targetCamRef.current;
      const nextZoom = clamp(tgt.zoom * factor, ZOOM_MIN, ZOOM_MAX);
      const natural = computeNaturalScrollCamera();
      if (nextZoom <= 1.08 && factor < 1) {
        manualInspectRef.current = false;
        targetCamRef.current = { ...natural, zoom: nextZoom };
        return;
      }
      // Ease toward the selected resort while zooming in from the overview
      const framed = frameSeason(selectedIndexRef.current, 1);
      const t = manualInspectRef.current ? 0 : clamp((nextZoom - 1) / (framed.zoom - 1), 0.35, 1);
      manualInspectRef.current = true;
      targetCamRef.current = {
        ...tgt,
        zoom: nextZoom,
        x: lerp(tgt.x, framed.x, t),
        y: lerp(tgt.y, framed.y, t),
        z: lerp(tgt.z, framed.z, t),
      };
    },
    [clearReleaseTimer, computeNaturalScrollCamera, frameSeason]
  );

  const adjustElevation = useCallback(
    (steps: number) => {
      clearReleaseTimer();
      manualInspectRef.current = true;
      const tgt = targetCamRef.current;
      targetCamRef.current = { ...tgt, y: clamp(tgt.y - (steps * 2.4) / tgt.zoom, 0, 19) };
    },
    [clearReleaseTimer]
  );

  /** Slides the look-at point with the pointer (dx, dy in CSS px) */
  const panBy = useCallback((dx: number, dy: number) => {
    const tgt = targetCamRef.current;
    const unitsPerPx = overviewWidth(sizeRef.current) / tgt.zoom / sizeRef.current.width;
    if (sizeRef.current.compact) {
      // Follows the finger exactly, whatever direction the camera looks in
      tgt.x = clamp(tgt.x - dx * unitsPerPx * Math.cos(tgt.yaw), -42, 44);
      tgt.z = clamp(tgt.z + dx * unitsPerPx * Math.sin(tgt.yaw), -30, 34);
      tgt.y = clamp(tgt.y + dy * unitsPerPx, 0, 22);
      return;
    }
    tgt.x = clamp(tgt.x - dx * unitsPerPx, -42, 44);
    tgt.y = clamp(tgt.y + dy * unitsPerPx, 0, 19);
  }, []);

  /** Pinch on a small screen: grows toward the fingers (px from the centre), easing onto the nearest resort */
  const zoomToward = useCallback((nextZoom: number, fromX: number, fromY: number) => {
    const tgt = targetCamRef.current;
    const size = sizeRef.current;
    const gain = 1 - tgt.zoom / nextZoom;
    const unitsPerPx = overviewWidth(size) / tgt.zoom / size.width;
    const across = fromX * unitsPerPx * gain;
    const cos = Math.cos(tgt.yaw);
    const sin = Math.sin(tgt.yaw);
    tgt.x += across * cos;
    tgt.z -= across * sin;
    tgt.y = clamp(tgt.y - fromY * unitsPerPx * gain, 0, 22);
    if (gain > 0) {
      const near = SEASON_SITES[nearestSummit(tgt)];
      const depth = ((near.x - tgt.x) * sin + (near.z - tgt.z) * cos) * gain;
      tgt.x += sin * depth;
      tgt.z += cos * depth;
    }
    tgt.zoom = nextZoom;
  }, []);

  /** Small screens: the buttons and the line below follow whichever resort is being looked at */
  const followView = useCallback(() => {
    const tgt = targetCamRef.current;
    if (!sizeRef.current.compact || tgt.zoom < COMPACT_SETTLE) return;
    const seen = nearestSummit(tgt);
    if (seen === selectedIndexRef.current) return;
    selectedIndexRef.current = seen;
    setSelectedIndex(seen);
  }, []);

  const resetCamera = useCallback(() => {
    clearReleaseTimer();
    manualInspectRef.current = false;
    dragExploreActiveRef.current = false;
    isReturningToDefaultRef.current = true;
    setAutoOrbit(false);
    setTouchOrbitLocked(false);
    targetCamRef.current = computeNaturalScrollCamera();
    playSplitTick(useRunStore.getState().soundEnabled);
  }, [clearReleaseTimer, computeNaturalScrollCamera]);

  useEffect(() => {
    return () => clearReleaseTimer();
  }, [clearReleaseTimer]);

  // Track prefers-reduced-motion & live Dark/Snow theme palette
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncRm = (matches: boolean) => {
      reducedMotionRef.current = matches;
      setReducedMotion(matches);
      engineRef.current?.setMotion(!matches);
      if (matches && !manualInspectRef.current) {
        targetCamRef.current = computeNaturalScrollCamera();
        currentCamRef.current = { ...targetCamRef.current };
      }
    };
    syncRm(mq.matches);
    const onMq = (e: MediaQueryListEvent) => syncRm(e.matches);
    mq.addEventListener('change', onMq);

    const refreshPalette = () => {
      const palette = readThemePalette();
      paletteRef.current = palette;
      engineRef.current?.setTheme(palette.isSnow ? 'snow' : 'dark', withAlpha(palette.bg, 1));
    };
    refreshPalette();

    const themeObserver = new MutationObserver(refreshPalette);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    return () => {
      mq.removeEventListener('change', onMq);
      themeObserver.disconnect();
    };
  }, [computeNaturalScrollCamera]);

  // Passive scroll listener: high panorama -> full range fly-in -> pinned sweep
  useEffect(() => {
    const updateScroll = () => {
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const headerH = 60;

      const compact = window.innerWidth < COMPACT_BELOW;
      // Small screens don't pin: the range has settled by the time the whole section is on screen
      const entrySpan = compact ? Math.min(vh - headerH, rect.height * 0.92) : vh - headerH;
      entryProgressRef.current = clamp((vh - rect.top) / Math.max(1, entrySpan), 0, 1);
      const usableRunway = Math.max(1, rect.height - (vh - headerH));
      const pinProgress = compact ? 0 : clamp((-rect.top + headerH) / usableRunway, 0, 1);
      pinProgressRef.current = pinProgress;

      scrollBarFillRef.current?.style.setProperty('--u18-scroll-scale', pinProgress.toFixed(3));
      if (stageRef.current) {
        const isPinned = rect.top <= headerH + 2 && rect.bottom >= vh - 2;
        stageRef.current.dataset.pinned = isPinned ? 'true' : 'false';
      }

      if (
        !manualInspectRef.current &&
        !dragExploreActiveRef.current &&
        !autoOrbitRef.current &&
        !reducedMotionRef.current
      ) {
        targetCamRef.current = computeNaturalScrollCamera();
      }
    };

    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, [computeNaturalScrollCamera]);

  // Ctrl / Trackpad pinch-to-zoom without hijacking normal page scroll
  useEffect(() => {
    const canvas = hudCanvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        adjustZoom(Math.exp(clamp(-e.deltaY, -60, 60) * 0.0075));
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [adjustZoom]);

  // Two fingers always belong to the mountain, and so does one finger once it is moving the view: without
  // this the browser scrolls the page along with a pinch
  useEffect(() => {
    const canvas = hudCanvasRef.current;
    if (!canvas) return;
    const hold = (e: globalThis.TouchEvent) => {
      const mode = touchGestureRef.current.mode;
      if (e.cancelable && (e.touches.length > 1 || mode === 'pinch' || mode === 'single-orbit')) e.preventDefault();
    };
    const holdGesture = (e: Event) => e.preventDefault();
    canvas.addEventListener('touchstart', hold, { passive: false });
    canvas.addEventListener('touchmove', hold, { passive: false });
    canvas.addEventListener('gesturestart', holdGesture, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', hold);
      canvas.removeEventListener('touchmove', hold);
      canvas.removeEventListener('gesturestart', holdGesture);
    };
  }, []);

  // Engine lifecycle + render loop. three.js and the terrain download start shortly before the
  // section scrolls into view; nothing runs while it is off screen.
  useEffect(() => {
    const runway = runwayRef.current;
    const glCanvas = glCanvasRef.current;
    const hudCanvas = hudCanvasRef.current;
    const hudCtx = hudCanvas?.getContext('2d');
    if (!runway || !glCanvas || !hudCanvas || !hudCtx) return;

    let engine: SkiRangeEngine | null = null;
    let failed = false;
    let requested = false;
    let disposed = false;
    let rafId = 0;
    let lastTime = 0;
    let elapsed = 0;
    let shiftX = 0;
    let shiftY = 0;
    let hudDpr = 1;
    let placesFrom = -1;
    const ping = new RankPing(SEASON_SITES.length);
    const points: ScreenPoint[] = SEASON_SITES.map(() => ({ sx: 0, sy: 0, depth: 0, visible: false }));
    const scratch: ScreenPoint = { sx: 0, sy: 0, depth: 0, visible: false };
    const view: RangeView = {
      x: 0,
      y: 0,
      z: 0,
      distance: 80,
      yaw: 0,
      pitch: 0,
      roll: 0,
      shiftX: 0,
      shiftY: 0,
    };

    const resize = () => {
      const rect = hudCanvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      sizeRef.current = { width, height, compact: window.innerWidth < COMPACT_BELOW };
      hudDpr = Math.min(window.devicePixelRatio || 1, 2);
      hudCanvas.width = Math.round(width * hudDpr);
      hudCanvas.height = Math.round(height * hudDpr);
      engine?.resize(width, height, window.devicePixelRatio);
      if (!manualInspectRef.current) targetCamRef.current = computeNaturalScrollCamera();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(hudCanvas);

    const loadEngine = async () => {
      if (requested) return;
      requested = true;
      try {
        const { SkiRangeEngine: Engine } = await import('./skiRange/engine');
        if (disposed) return;
        const palette = paletteRef.current ?? readThemePalette();
        const lowPower =
          window.matchMedia('(pointer: coarse)').matches ||
          sizeRef.current.compact ||
          (navigator.hardwareConcurrency || 8) <= 4;
        const next = new Engine(glCanvas, {
          quality: lowPower ? 'low' : 'high',
          theme: palette.isSnow ? 'snow' : 'dark',
          pageColor: withAlpha(palette.bg, 1),
          places: PLACES.map((site) => {
            const place = U12_TO_U18_SEASONS[site].overallRank ?? 0;
            return { site, place, text: ordinalParts(place, localeRef.current) };
          }),
        });
        engine = next;
        next.setMotion(!reducedMotionRef.current);
        next.resize(sizeRef.current.width, sizeRef.current.height, window.devicePixelRatio);
        await next.load();
        if (disposed) return;
        engineRef.current = next;
        const latest = paletteRef.current ?? palette;
        next.setTheme(latest.isSnow ? 'snow' : 'dark', withAlpha(latest.bg, 1));
      } catch (err) {
        if (disposed) return;
        if (process.env.NODE_ENV !== 'production') console.error('[ski-range]', err);
        engine?.dispose();
        engine = null;
        failed = true;
      }
      setIsLoaded(true);
    };

    const drawHud = (now: number) => {
      const size = sizeRef.current;
      const { width, height, compact } = size;
      const palette = paletteRef.current ?? readThemePalette();
      const cam = currentCamRef.current;
      const tier = detailTierRef.current;
      const selected = selectedIndexRef.current;
      const hovered = hoveredIndexRef.current;
      const motionOff = reducedMotionRef.current;

      hudCtx.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
      hudCtx.clearRect(0, 0, width, height);
      if (failed) {
        drawFallbackRange(hudCtx, size, palette, points);
      } else if (engine) {
        for (let i = 0; i < points.length; i += 1) {
          const s = SEASON_SITES[i];
          engine.project(s.x, s.y, s.z, points[i]);
          // Small screens only label rankings, and the season without a start has none
          if (compact && U12_TO_U18_SEASONS[i].overallRank === null) points[i].visible = false;
        }
      }
      const vis = clamp((cam.zoom - 0.7) / 0.24, 0, 1);

      // Second-year ascent arc (#4 -> #3 -> #2 -> #1), only from Telemetry zoom
      const arcAlpha = failed ? 0 : clamp((cam.zoom - 1.2) / 0.5, 0, 1);
      if (engine && !compact && arcAlpha > 0.02) {
        hudCtx.beginPath();
        let started = false;
        for (const c of CREST_ARC) {
          engine.project(c.x, c.y, c.z, scratch);
          if (!scratch.visible) continue;
          if (started) hudCtx.lineTo(scratch.sx, scratch.sy);
          else hudCtx.moveTo(scratch.sx, scratch.sy);
          started = true;
        }
        hudCtx.strokeStyle = withAlpha(palette.accent, 0.5 * arcAlpha);
        hudCtx.lineWidth = 1.25;
        hudCtx.setLineDash([2, 5]);
        hudCtx.lineCap = 'round';
        hudCtx.stroke();
        hudCtx.setLineDash([]);
      }

      // First-year hills carry a small flag; second-year places glow in the sky behind their summit
      const hits: HitNode[] = [];
      const lang = localeRef.current;
      hudCtx.lineJoin = 'round';
      if (vis > 0.9 && placesFrom < 0) placesFrom = now;
      else if (vis < 0.3) placesFrom = -1;
      if (engine) {
        // Lit in finishing order as the range comes into view: 4th, 3rd, 2nd, then the win
        for (let k = 0; k < PLACES.length; k += 1) {
          const t = motionOff ? 1 : placesFrom < 0 ? 0 : clamp((now - placesFrom - k * 420) / 1500, 0, 1);
          engine.auras.reveal[k] = vis * t * t * (3 - 2 * t);
        }
      }
      // Once every place is lit, a light walks the rankings in order; it makes way for the detail views
      const pingAlpha = vis * (1 - arcAlpha);
      ping.update(now, points, width, !motionOff && placesFrom >= 0 && now - placesFrom > 2400 && pingAlpha > 0.5);
      if (engine) for (let k = 0; k < PLACES.length; k += 1) engine.auras.flash[k] = ping.flash[PLACES[k]];
      ping.draw(hudCtx, now, points, pingAlpha, palette.isSnow ? palette.ink.join(', ') : null);
      for (let i = 0; i < points.length; i += 1) {
        const pt = points[i];
        if (!pt.visible || vis <= 0.02) continue;
        const season = U12_TO_U18_SEASONS[i];
        const active = i === selected && tier > 0;
        const hot = active || i === hovered;
        const crest = season.isYr2Crest;
        const place = season.overallRank;
        const color = season.isCovidGap ? palette.danger : crest ? palette.accent : palette.ink;
        // The aura already names a summit's place, so a picked summit only gets the ring
        const flagged = !crest || !engine;
        const stem = compact ? 14 : 17;
        const topY = pt.sy - stem;
        hits.push({ seasonIndex: i, sx: pt.sx, sy: pt.sy - stem * 0.6, radius: crest ? 40 : 30 });
        if (hot) {
          const pulse = motionOff ? 1 : 1 + Math.sin(now * 0.003) * 0.12;
          hudCtx.beginPath();
          hudCtx.ellipse(pt.sx, pt.sy, 11 * pulse, 4.2 * pulse, 0, 0, Math.PI * 2);
          hudCtx.lineWidth = 1.5;
          hudCtx.strokeStyle = withAlpha(color, 0.85 * vis);
          hudCtx.stroke();
        }

        if (!flagged) continue;

        hudCtx.beginPath();
        hudCtx.moveTo(pt.sx, pt.sy - 1);
        hudCtx.lineTo(pt.sx, topY);
        hudCtx.lineWidth = 3;
        hudCtx.strokeStyle = withAlpha(palette.bg, 0.4 * vis);
        hudCtx.stroke();
        hudCtx.lineWidth = hot ? 1.75 : 1.25;
        hudCtx.strokeStyle = withAlpha(color, vis);
        hudCtx.stroke();

        const label = place === null ? season.rankLabel[lang].toUpperCase() : ordinal(place, lang);
        const detail = !compact && (hot || tier > 0) ? season.seasonShort : '';
        // A flag still on screen keeps its whole number on screen
        const labelX = pt.sx > 0 && pt.sx < width ? clamp(pt.sx, 24, width - 24) : pt.sx;
        const write = (text: string, y: number, font: string, fill: string, halo: number) => {
          hudCtx.font = font;
          hudCtx.lineWidth = halo;
          hudCtx.strokeStyle = withAlpha(palette.bg, 0.74 * vis);
          hudCtx.strokeText(text, labelX, y);
          hudCtx.fillStyle = fill;
          hudCtx.fillText(text, labelX, y);
        };
        hudCtx.textAlign = 'center';
        hudCtx.textBaseline = 'bottom';
        const size1 = 12 + (hot ? 2 : 0) + (compact ? -2 : 0) + ping.flash[i] * 5;
        write(label, topY - 2, `700 ${size1.toFixed(1)}px "IBM Plex Mono", monospace`, withAlpha(color, vis), 4);
        if (ping.flash[i] > 0.02 && !palette.isSnow) {
          hudCtx.fillStyle = `rgba(255, 255, 255, ${(ping.flash[i] * vis).toFixed(3)})`;
          hudCtx.fillText(label, labelX, topY - 2);
        }
        if (detail) write(detail, topY - size1 - 3, `500 10px "IBM Plex Mono", monospace`, withAlpha(palette.inkMuted, vis), 3);
      }
      hudCtx.textAlign = 'center';
      hitNodesRef.current = hits;

      // Zoomed in past a summit, its place stays pinned to the top edge instead of leaving with the halo
      if (engine && tier > 0) {
        const place = U12_TO_U18_SEASONS[selected].overallRank;
        const k = BRACKETS.findIndex((b) => b.code === U12_TO_U18_SEASONS[selected].bracket);
        const summit = points[PLACES[k]];
        engine.auras.centre(k, scratch, engine);
        const top = compact ? 82 : 10; // small screens keep the title up there
        const gone = Math.max(
          clamp((top + 16 - scratch.sy) / 34, 0, 1),
          clamp((-scratch.sx - 4) / 30, 0, 1),
          clamp((scratch.sx - width - 4) / 30, 0, 1)
        );
        if (place !== null && gone > 0.02) {
          const color = place === 1 ? palette.accent : palette.ink;
          const x = clamp(summit.sx, compact ? 92 : 40, width - 40);
          const text = ordinal(U12_TO_U18_SEASONS[PLACES[k]].overallRank ?? place, lang);
          hudCtx.beginPath();
          hudCtx.arc(x, top + 24, 24, 0, Math.PI * 2);
          hudCtx.fillStyle = withAlpha(palette.bg, 0.86 * gone);
          hudCtx.fill();
          hudCtx.lineWidth = 1.5;
          hudCtx.strokeStyle = withAlpha(color, 0.9 * gone);
          hudCtx.stroke();
          hudCtx.textBaseline = 'middle';
          hudCtx.font = '700 15px "IBM Plex Mono", monospace';
          hudCtx.fillStyle = withAlpha(color, gone);
          hudCtx.fillText(text, x, top + 25);
        }
      }

      // Resort names along the foot of the range
      if (engine && vis > 0.02) {
        const focusBracket = U12_TO_U18_SEASONS[selected].bracket;
        const footZ = compact ? 0 : 15.5;
        hudCtx.textBaseline = 'middle';
        for (const br of BRACKETS) {
          const frame = RESORT_FRAMES[br.code];
          engine.project(frame.x, 0.1, footZ, scratch);
          if (!scratch.visible || scratch.sx < -40 || scratch.sx > width + 40) continue;
          const labelX = clamp(scratch.sx, compact ? 20 : 34, width - (compact ? 20 : 44));
          const on = tier > 0 && br.code === focusBracket;
          const text = br.code;
          const y = height - (tier > 0 ? 16 : 38); // one shared baseline, just above the ranking axis
          hudCtx.font = `700 ${on ? 14 : 12}px "IBM Plex Mono", monospace`;
          hudCtx.lineWidth = 4;
          hudCtx.strokeStyle = withAlpha(palette.bg, 0.66 * vis);
          hudCtx.strokeText(text, labelX, y);
          hudCtx.fillStyle = withAlpha(on || br.code === 'U18' ? palette.accent : palette.ink, vis);
          hudCtx.fillText(text, labelX, y);
        }

        // Ranking axis: which standings each stretch of the range is measured in.
        // Zoomed in, the details panel names the ranking instead.
        if (tier > 0) return;
        const words = PROGRESSION_SECTION_COPY[lang];
        const axisY = height - 22;
        for (const [from, to, caption, color] of [
          ['U12', 'U16', words.footDls, palette.ink],
          ['U18', 'U18', words.footFis, palette.accent],
        ] as const) {
          const a = RESORT_FRAMES[from];
          const b = RESORT_FRAMES[to];
          engine.project(a.x - a.width * 0.36, 0.1, footZ, scratch);
          const left = scratch.sx;
          engine.project(b.x + b.width * 0.36, 0.1, footZ, scratch);
          const right = scratch.sx;
          const x0 = Math.max(left, 10);
          const x1 = Math.min(right, width - 10);
          hudCtx.font = `700 ${compact ? 10 : 12}px "IBM Plex Mono", monospace`;
          const half = hudCtx.measureText(caption).width / 2;
          if (x1 - x0 < half * 1.2) continue; // barely in frame: leave it to its neighbour
          hudCtx.beginPath();
          hudCtx.moveTo(x0, axisY);
          hudCtx.lineTo(x1, axisY);
          for (const end of [left, right]) {
            if (end < x0 || end > x1) continue; // it carries on past the edge of the screen
            hudCtx.moveTo(end, axisY - 5);
            hudCtx.lineTo(end, axisY + 5);
          }
          hudCtx.lineWidth = 4;
          hudCtx.strokeStyle = withAlpha(palette.bg, 0.5 * vis);
          hudCtx.stroke();
          hudCtx.lineWidth = 1.5;
          hudCtx.strokeStyle = withAlpha(color, 0.85 * vis);
          hudCtx.stroke();
          const captionX = clamp((x0 + x1) / 2, half + 8, width - half - 8);
          hudCtx.lineWidth = 4;
          hudCtx.strokeStyle = withAlpha(palette.bg, 0.74 * vis);
          hudCtx.strokeText(caption, captionX, height - 9);
          hudCtx.fillStyle = withAlpha(color, vis);
          hudCtx.fillText(caption, captionX, height - 9);
        }
      }
    };

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed || !inViewRef.current) return;
      rafId = requestAnimationFrame(renderFrame);
      const dt = lastTime > 0 ? (now - lastTime) / 1000 : 1 / 60;
      lastTime = now;
      const step = Math.min(dt, 0.1);
      elapsed += step;
      if (!engineRef.current && !failed) return;

      const size = sizeRef.current;
      const motionOff = reducedMotionRef.current;
      const cam = currentCamRef.current;
      const tgt = targetCamRef.current;
      if (autoOrbitRef.current && !dragStateRef.current.active && !motionOff) {
        tgt.yaw = Math.sin(elapsed * 0.16) * 0.6;
      }

      // Frame-rate independent easing
      const speed = motionOff
        ? Infinity
        : dragStateRef.current.active || touchGestureRef.current.mode === 'single-orbit'
        ? 11
        : manualInspectRef.current
        ? 3.4
        : isReturningToDefaultRef.current
        ? 4.5
        : 7;
      const k = 1 - Math.exp(-speed * step);
      cam.yaw += (tgt.yaw - cam.yaw) * k;
      cam.pitch += (tgt.pitch - cam.pitch) * k;
      cam.zoom = Math.exp(lerp(Math.log(cam.zoom), Math.log(tgt.zoom), k));
      cam.x += (tgt.x - cam.x) * k;
      cam.y += (tgt.y - cam.y) * k;
      cam.z += (tgt.z - cam.z) * k;
      if (isReturningToDefaultRef.current && Math.abs(tgt.zoom - cam.zoom) < 0.01) {
        isReturningToDefaultRef.current = false;
      }
      syncZoomIndicator(cam.zoom);

      const plx = parallaxRef.current;
      plx.x += (plx.tx - plx.x) * (1 - Math.exp(-4.5 * step));
      plx.y += (plx.ty - plx.y) * (1 - Math.exp(-4.5 * step));

      const tier = detailTierRef.current;
      const kShift = motionOff ? 1 : 1 - Math.exp(-4 * step);
      shiftX += ((tier > 0 && !size.compact ? -size.width * 0.17 : 0) - shiftX) * kShift;
      shiftY +=
        ((size.compact ? 0 : size.height * 0.07) -
          shiftY) *
        kShift;

      if (engine) {
        // Slow drifting "soaring" camera, calmer when inspecting
        const drift = motionOff ? 0 : tier === 0 ? 1 : 0.5;
        const px = motionOff ? 0 : plx.x;
        const py = motionOff ? 0 : plx.y;
        view.distance = viewDistance(size, cam.zoom);
        view.yaw = cam.yaw + Math.sin(elapsed * 0.21) * 0.022 * drift - px * 0.045;
        view.pitch = clamp(
          cam.pitch + Math.sin(elapsed * 0.27 + 1.6) * 0.01 * drift + py * 0.03,
          0.03,
          1.05
        );
        view.roll = Math.sin(elapsed * 0.19) * 0.004 * drift;
        view.x = cam.x + Math.sin(elapsed * 0.17 + 0.9) * view.distance * 0.006 * drift;
        view.y = cam.y + Math.sin(elapsed * 0.31) * view.distance * 0.003 * drift;
        view.z = cam.z;
        view.shiftX = shiftX;
        view.shiftY = shiftY;
        engine.auras.boost = size.compact ? 1.45 : 1;
        engine.render(view, elapsed, step);
      }
      drawHud(now);
    };

    const start = () => {
      if (rafId === 0 && !disposed) {
        lastTime = 0;
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const nearIo = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          nearIo.disconnect();
          void loadEngine();
        }
      },
      { rootMargin: '1100px 0px' }
    );
    nearIo.observe(runway);
    const viewIo = new IntersectionObserver(
      (entries) => {
        inViewRef.current = Boolean(entries[0]?.isIntersecting);
        if (inViewRef.current) start();
        else if (sizeRef.current.compact && manualInspectRef.current) {
          // Scrolled away while close up: the whole range is waiting on the way back
          manualInspectRef.current = false;
          targetCamRef.current = computeNaturalScrollCamera();
          currentCamRef.current = { ...targetCamRef.current };
          syncZoomIndicator(1);
        }
      },
      { rootMargin: '80px 0px' }
    );
    viewIo.observe(runway);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      nearIo.disconnect();
      viewIo.disconnect();
      engineRef.current = null;
      engine?.dispose();
    };
  }, [computeNaturalScrollCamera, syncZoomIndicator]);

  // Hit-testing helper in canvas coordinates
  const findHitSeason = useCallback((clientX: number, clientY: number): number | null => {
    const canvas = hudCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let bestIdx: number | null = null;
    let bestDist = Infinity;
    for (const node of hitNodesRef.current) {
      const dist = Math.hypot(node.sx - x, node.sy - y);
      if (dist <= node.radius && dist < bestDist) {
        bestDist = dist;
        bestIdx = node.seasonIndex;
      }
    }
    return bestIdx;
  }, []);

  const orbitBy = (dYaw: number, dPitch: number) => {
    const tgt = targetCamRef.current;
    tgt.yaw = clamp(tgt.yaw + dYaw, -YAW_LIMIT, YAW_LIMIT);
    tgt.pitch = clamp(tgt.pitch + dPitch, PITCH_MIN, PITCH_MAX);
  };

  // Desktop / Mouse Pointer Handlers
  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0 && e.button !== 2) return;
    clearReleaseTimer();
    isReturningToDefaultRef.current = false;
    setAutoOrbit(false);
    setIsDragging(true);
    dragStateRef.current = {
      active: true,
      mode: e.shiftKey || e.button === 2 ? 'pan' : 'orbit',
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      parallaxRef.current.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      parallaxRef.current.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    }

    const drag = dragStateRef.current;
    if (!drag.active) {
      const hit = findHitSeason(e.clientX, e.clientY);
      setHoveredIndex((prev) => (prev === hit ? prev : hit));
      return;
    }

    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    const dragDist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (dragDist > 4) drag.moved = true;

    if (drag.mode === 'pan') {
      manualInspectRef.current = true;
      panBy(dx, dy);
    } else {
      orbitBy(-dx * 0.0045, dy * 0.0035);
      if (!manualInspectRef.current && drag.moved) {
        dragExploreActiveRef.current = true;
        applyDynamicPeakGlide(targetCamRef.current.yaw, clamp(dragDist / 48, 0.15, 1));
      }
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const drag = dragStateRef.current;
    const wasTap = drag.active && !drag.moved;
    const hadMoved = drag.active && drag.moved;
    drag.active = false;
    setIsDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (wasTap) {
      const hit = findHitSeason(e.clientX, e.clientY);
      if (hit !== null) focusSeason(hit);
    } else if (hadMoved && !manualInspectRef.current) {
      scheduleReturnToDefault();
    }
  };

  const handlePointerLeave = () => {
    parallaxRef.current.tx = 0;
    parallaxRef.current.ty = 0;
    if (!dragStateRef.current.active) setHoveredIndex(null);
  };

  const handleDoubleClick = () => {
    setTierZoom(detailTierRef.current === 0 ? 1 : detailTierRef.current === 1 ? 2 : 0);
  };

  // Mobile Touch Gesture Controller
  const handleTouchStart = (e: TouchEvent<HTMLCanvasElement>) => {
    clearReleaseTimer();
    isReturningToDefaultRef.current = false;
    const g = touchGestureRef.current;

    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      g.mode = 'pinch';
      g.startDist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      g.startZoom = targetCamRef.current.zoom;
      g.lastMidX = (t0.clientX + t1.clientX) * 0.5;
      g.lastMidY = (t0.clientY + t1.clientY) * 0.5;
      g.moved = true;
      manualInspectRef.current = true;
      dragExploreActiveRef.current = false;
      setAutoOrbit(false);
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      g.mode = touchOrbitLocked ? 'single-orbit' : 'single-pending';
      g.startX = t.clientX;
      g.startY = t.clientY;
      g.lastX = t.clientX;
      g.lastY = t.clientY;
      g.moved = false;
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLCanvasElement>) => {
    const g = touchGestureRef.current;
    if (e.touches.length === 2 && g.mode === 'pinch') {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) * 0.5;
      const midY = (t0.clientY + t1.clientY) * 0.5;
      const nextZoom = clamp((g.startZoom * dist) / g.startDist, ZOOM_MIN, sizeRef.current.compact ? 9 : ZOOM_MAX);
      panBy(midX - g.lastMidX, midY - g.lastMidY);
      if (sizeRef.current.compact) {
        const rect = e.currentTarget.getBoundingClientRect();
        zoomToward(nextZoom, midX - rect.left - rect.width / 2, midY - rect.top - rect.height / 2);
        followView();
      } else {
        targetCamRef.current.zoom = nextZoom;
      }
      g.lastMidX = midX;
      g.lastMidY = midY;
      return;
    }
    if (e.touches.length !== 1) return;

    const t = e.touches[0];
    const totalDx = t.clientX - g.startX;
    const totalDy = t.clientY - g.startY;
    const dx = t.clientX - g.lastX;
    const dy = t.clientY - g.lastY;
    g.lastX = t.clientX;
    g.lastY = t.clientY;

    const touchDist = Math.hypot(totalDx, totalDy);
    if (touchDist > 6) g.moved = true;
    if (g.mode === 'single-pending' && touchDist > 8) {
      const closeUp = sizeRef.current.compact && detailTierRef.current > 0;
      if (closeUp || Math.abs(totalDx) >= Math.abs(totalDy) * 0.85) {
        g.mode = 'single-orbit';
        setAutoOrbit(false);
      } else {
        g.mode = 'single-scroll';
      }
    }

    if (g.mode === 'single-orbit') {
      if (sizeRef.current.compact && detailTierRef.current > 0) {
        // Close up on a small screen, one finger moves the mountain in any direction
        panBy(dx, dy);
        followView();
      } else {
        orbitBy(-dx * 0.006, dy * 0.0045);
        if (!manualInspectRef.current) {
          dragExploreActiveRef.current = true;
          applyDynamicPeakGlide(targetCamRef.current.yaw, clamp(touchDist / 42, 0.2, 1));
        }
      }
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLCanvasElement>) => {
    const g = touchGestureRef.current;
    const wasOrbit = g.mode === 'single-orbit' && g.moved;
    const wasPinch = g.mode === 'pinch';
    if (!g.moved && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const hit = findHitSeason(t.clientX, t.clientY);
      if (hit !== null) focusSeason(hit);
    }
    if (e.touches.length === 0) {
      g.mode = 'none';
      if ((wasPinch || wasOrbit) && targetCamRef.current.zoom <= (sizeRef.current.compact ? COMPACT_SETTLE : 1.08)) {
        // Back at overview scale: hand control back to the scroll-driven camera
        manualInspectRef.current = false;
      }
      if ((wasOrbit || wasPinch) && !manualInspectRef.current) scheduleReturnToDefault();
    }
  };

  const handleCanvasKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const actions: Record<string, () => void> = {
      ArrowRight: () => focusSeason(selectedIndex + (sizeRef.current.compact ? 2 : 1)),
      ArrowLeft: () => focusSeason(selectedIndex - (sizeRef.current.compact ? 2 : 1)),
      '+': () => adjustZoom(1.3),
      '=': () => adjustZoom(1.3),
      '-': () => adjustZoom(1 / 1.3),
      _: () => adjustZoom(1 / 1.3),
      ArrowUp: () => adjustElevation(1),
      ArrowDown: () => adjustElevation(-1),
      '0': resetCamera,
      r: resetCamera,
      R: resetCamera,
    };
    const action = actions[e.key];
    if (action && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      action();
    }
  };

  const hoveredSeason = useMemo(
    () => (hoveredIndex !== null ? U12_TO_U18_SEASONS[hoveredIndex] : null),
    [hoveredIndex]
  );

  const stageTierClass =
    detailTier === 2
      ? 'is-tier-2'
      : detailTier === 1
      ? 'is-tier-1'
      : 'is-tier-0';

  return (
    <section
      ref={runwayRef}
      id="u12-u18-progression"
      className={`u18-prog-runway ${reducedMotion ? 'is-reduced-motion' : ''}`}
      aria-labelledby="u12-u18-progression-heading"
    >
      <div
        ref={stageRef}
        className={`u18-prog-stage ${stageTierClass} ${isLoaded ? 'is-loaded' : 'is-loading'}`}
        data-pinned="false"
      >
        {/* Top Scroll-Hold Hairline Progress */}
        <div className="u18-prog-scroll-rail" aria-hidden="true">
          <div ref={scrollBarFillRef} className="u18-prog-scroll-fill" />
        </div>

        {/* Minimalist Editorial Header Overlay */}
        <header className="u18-prog-header">
          <div className="u18-prog-title-col">
            <span className="u18-prog-kicker">{copy.kicker}</span>
            <h2 id="u12-u18-progression-heading" className="u18-prog-title">
              <span className="u18-prog-title-sans">{copy.titleTop}</span>{' '}
              <span className="u18-prog-title-serif">{copy.titleSerif}</span>
            </h2>
          </div>

          <div className="u18-prog-meta-col">
            <span className="u18-prog-crest-line tabular-nums">
              {copy.crestSequence}
            </span>
            <span className="u18-prog-crest-line u18-prog-crest-fis tabular-nums">
              {copy.crestSequenceFis}
            </span>
            <p className="u18-prog-hint-desktop">{copy.subtitleMinimal}</p>
            <p className="u18-prog-hint-mobile">{copy.subtitleMobile}</p>
          </div>
        </header>

        {/* Full-Bleed Centered Dual-Canvas 3D Snow-Capped Mountain Range Viewport */}
        <div className="u18-prog-viewport">
          <canvas
            ref={glCanvasRef}
            className="u18-prog-gl-canvas"
            aria-hidden="true"
          />
          <canvas
            ref={hudCanvasRef}
            className={`u18-prog-canvas ${isDragging ? 'is-dragging' : ''} ${
              hoveredIndex !== null ? 'is-hover-node' : ''
            } ${touchOrbitLocked ? 'is-touch-locked' : ''} ${
              detailTier > 0 ? 'is-close-up' : ''
            }`}
            tabIndex={0}
            role="img"
            aria-label={copy.canvasAria}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            onDoubleClick={handleDoubleClick}
            onContextMenu={(e) => e.preventDefault()}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onKeyDown={handleCanvasKeyDown}
          />

          {/* Fast-Fading Alpine Range Calibration Pill */}
          <div className="u18-prog-loader" aria-hidden={isLoaded}>
            <span className="u18-prog-loader-pulse" aria-hidden="true" />
            <span className="u18-prog-loader-text">{copy.loadingLabel}</span>
          </div>

          {/* Whisper-Minimal Hover Pill at Tier 0 */}
          {detailTier === 0 && hoveredSeason && (
            <div className="u18-prog-hover-pill tabular-nums" aria-live="polite">
              <span className="u18-hover-season">{hoveredSeason.season}</span>
              <span className="u18-hover-role">{hoveredSeason.yearRole[locale]}</span>
              <span className="u18-hover-rank">{hoveredSeason.rankLabel[locale]}</span>
            </div>
          )}

          {/* Small screens: the only camera control, and only when there is something to go back to */}
          {detailTier > 0 && (
            <button type="button" className="u18-lite-back" aria-label={copy.lite.backAria} onClick={resetCamera}>
              ←
            </button>
          )}

          {/* Progressive Detail HUD Panel (Tier 1 Telemetry -> Tier 2 Official Rules) */}
          <aside
            className={`u18-prog-inspector ${detailTier >= 1 ? 'is-open' : ''} ${
              detailTier === 2 ? 'is-deep-rules' : ''
            }`}
            aria-live="polite"
            aria-label={
              detailTier === 2
                ? copy.labels.officialRulesHead
                : focusedSeason.yearRole[locale]
            }
            data-lenis-prevent
          >
            <div className="u18-insp-top">
              <div className="u18-insp-badges tabular-nums">
                <span className="u18-insp-bracket">{focusedSeason.bracket}</span>
                <span className="u18-insp-season">{focusedSeason.season}</span>
                <span
                  className={`u18-insp-yr-pill ${
                    focusedSeason.isYr2Crest
                      ? 'is-crest'
                      : focusedSeason.isCovidGap
                      ? 'is-gap'
                      : ''
                  }`}
                >
                  {focusedSeason.yearRole[locale]}
                </span>
              </div>
              <div className="u18-insp-nav-arrows">
                <button
                  type="button"
                  className="u18-insp-step-btn"
                  aria-label={copy.controls.prevSeason}
                  disabled={selectedIndex <= 0}
                  onClick={() => focusSeason(selectedIndex - 1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="u18-insp-step-btn"
                  aria-label={copy.controls.nextSeason}
                  disabled={selectedIndex >= U12_TO_U18_SEASONS.length - 1}
                  onClick={() => focusSeason(selectedIndex + 1)}
                >
                  →
                </button>
              </div>
            </div>

            {detailTier === 2 ? (
              <>
                <div className="u18-insp-rules-deep is-primary">
                  <div className="u18-rules-head">
                    <span className="u18-rules-kicker">
                      {copy.labels.officialRulesHead} · {focusedRules.code}
                    </span>
                    <span className="u18-rules-age">
                      {focusedRules.ageRange[locale]}
                    </span>
                  </div>
                  <p className="u18-rules-gov">{focusedRules.governingBody[locale]}</p>

                  <div className="u18-rules-grid tabular-nums">
                    <div className="u18-rules-block">
                      <span className="u18-insp-k">{copy.labels.skiLengths}</span>
                      <ul className="u18-rules-list">
                        <li>
                          <strong>SL</strong> — {focusedRules.skiSpecs.sl[locale]}
                        </li>
                        <li>
                          <strong>GS</strong> — {focusedRules.skiSpecs.gs[locale]}
                        </li>
                        <li>
                          <strong>SG</strong> — {focusedRules.skiSpecs.sg[locale]}
                        </li>
                      </ul>
                    </div>

                    <div className="u18-rules-block">
                      <span className="u18-insp-k">{copy.labels.gateDistances}</span>
                      <ul className="u18-rules-list">
                        <li>
                          <strong>SL</strong> — {focusedRules.courseDistances.slGate[locale]}
                        </li>
                        <li>
                          <strong>GS</strong> — {focusedRules.courseDistances.gsGate[locale]}
                        </li>
                        <li>
                          <strong>VD</strong> — {focusedRules.courseDistances.verticalDrop[locale]}
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="u18-insp-row">
                    <span className="u18-insp-k">{copy.labels.safetySpec}</span>
                    <p className="u18-insp-v">{focusedRules.equipmentMandates[locale]}</p>
                  </div>

                  <div className="u18-insp-row">
                    <span className="u18-insp-k">{copy.labels.skiingLike}</span>
                    <p className="u18-insp-v">{focusedRules.skiingReality[locale]}</p>
                  </div>
                </div>

                <dl className="u18-insp-metrics is-compact-recap tabular-nums">
                  <div className="u18-insp-metric">
                    <dt>{copy.labels.overall}</dt>
                    <dd className={focusedSeason.isYr2Crest ? 'is-accent' : ''}>
                      {focusedSeason.rankLabel[locale]}
                    </dd>
                    <dd className="u18-insp-sub">{focusedSeason.deltaLabel[locale]}</dd>
                  </div>
                  <div className="u18-insp-metric">
                    <dt>{copy.labels.points}</dt>
                    <dd>{focusedSeason.pointsPrimary[locale]}</dd>
                    <dd className="u18-insp-sub">{focusedSeason.cohortLabel[locale]}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <>
                <p className="u18-insp-headline">{focusedSeason.headline[locale]}</p>

                <dl className="u18-insp-metrics tabular-nums">
                  <div className="u18-insp-metric">
                    <dt>{copy.labels.overall}</dt>
                    <dd className={focusedSeason.isYr2Crest ? 'is-accent' : ''}>
                      {focusedSeason.rankLabel[locale]}
                    </dd>
                    <dd className="u18-insp-sub">{focusedSeason.deltaLabel[locale]}</dd>
                  </div>
                  <div className="u18-insp-metric">
                    <dt>{copy.labels.cohort}</dt>
                    <dd>{focusedSeason.cohortLabel[locale]}</dd>
                    <dd className="u18-insp-sub">{focusedSeason.circuit[locale]}</dd>
                  </div>
                  <div className="u18-insp-metric is-wide">
                    <dt>{copy.labels.points}</dt>
                    <dd>{focusedSeason.pointsPrimary[locale]}</dd>
                    <dd className="u18-insp-sub">{focusedSeason.pointsDetail[locale]}</dd>
                  </div>
                </dl>

                <div className="u18-insp-context">
                  <div className="u18-insp-row">
                    <span className="u18-insp-k">{copy.labels.againstWho}</span>
                    <p className="u18-insp-v">{focusedSeason.againstWho[locale]}</p>
                  </div>
                  <div className="u18-insp-row">
                    <span className="u18-insp-k">{copy.labels.benchmark}</span>
                    <p className="u18-insp-v">{focusedSeason.topBenchmark[locale]}</p>
                  </div>
                  <div className="u18-insp-row">
                    <span className="u18-insp-k">{copy.labels.rulesSummary}</span>
                    <p className="u18-insp-v">{focusedSeason.regulationHighlight[locale]}</p>
                  </div>
                </div>

                <button
                  type="button"
                  className="u18-insp-zoom-cta"
                  onClick={() => setTierZoom(2)}
                >
                  {locale === 'fr'
                    ? 'ZOOMER PLUS · RÈGLEMENTS & DISTANCES OFFICIELS +'
                    : 'ZOOM DEEPER · OFFICIAL SKI & GATE RULES +'}
                </button>
              </>
            )}
          </aside>
        </div>

        {/* Small screens: four age groups and one line about each, in place of the full dock */}
        <div className="u18-lite">
          <div className="u18-lite-groups tabular-nums" role="group" aria-label={copy.lite.groupsAria}>
            {BRACKETS.map((b) => {
              const from = U12_TO_U18_SEASONS[b.first].overallRank;
              const active = focusedSeason.bracket === b.code;
              return (
                <button
                  key={b.code}
                  type="button"
                  className={`u18-lite-group ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => (active && detailTier > 0 ? resetCamera() : focusSeason(b.second))}
                >
                  <span className="u18-lite-code">{b.code}</span>
                  <span className="u18-lite-move">
                    {from === null ? '' : `#${from} → `}#{U12_TO_U18_SEASONS[b.second].overallRank}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="u18-lite-line" aria-live="polite">
            <strong className="u18-lite-title">{copy.lite.groups[focusedSeason.bracket].title}</strong>
            <span className="u18-lite-detail tabular-nums">{copy.lite.groups[focusedSeason.bracket].detail}</span>
          </p>
        </div>

        {/* Bottom Architectural Control Bar */}
        <div className="u18-prog-dock">
          <div
            className="u18-prog-seasons tabular-nums"
            role="tablist"
            aria-label={locale === 'fr' ? 'Saisons U12 à U18' : 'U12 to U18 seasons'}
          >
            {U12_TO_U18_SEASONS.map((s) => {
              const active = s.index === selectedIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`u18-season-chip ${active ? 'is-active' : ''} ${
                    s.isYr2Crest ? 'is-crest' : ''
                  } ${s.isCovidGap ? 'is-gap' : ''}`}
                  onClick={() => focusSeason(s.index)}
                >
                  <span className="u18-chip-bracket">{s.bracket}</span>
                  <span className="u18-chip-yr">{s.seasonShort}</span>
                </button>
              );
            })}
          </div>

          <div className="u18-prog-controls-row">
            <div className="u18-tier-pills" role="group" aria-label={copy.tierHints[detailTier]}>
              {copy.tiers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`u18-tier-btn ${detailTier === t.id ? 'is-active' : ''}`}
                  aria-pressed={detailTier === t.id}
                  onClick={() => setTierZoom(t.id)}
                >
                  <span className="u18-tier-code tabular-nums">{t.code}</span>
                  <span className="u18-tier-label">{t.label}</span>
                </button>
              ))}
            </div>

            <div className="u18-cam-actions tabular-nums">
              <div className="u18-zoom-cluster">
                <button
                  type="button"
                  className="u18-cam-btn"
                  aria-label={copy.controls.zoomOut}
                  onClick={() => adjustZoom(1 / 1.35)}
                >
                  −
                </button>
                <div className="u18-zoom-meter" aria-hidden="true">
                  <div ref={zoomTrackFillRef} className="u18-zoom-meter-fill" />
                </div>
                <span className="u18-zoom-readout">{zoomReadout}</span>
                <button
                  type="button"
                  className="u18-cam-btn"
                  aria-label={copy.controls.zoomIn}
                  onClick={() => adjustZoom(1.35)}
                >
                  +
                </button>
              </div>

              <div className="u18-lift-cluster">
                <button
                  type="button"
                  className="u18-cam-btn"
                  aria-label={copy.controls.moveUp}
                  onClick={() => adjustElevation(1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="u18-cam-btn"
                  aria-label={copy.controls.moveDown}
                  onClick={() => adjustElevation(-1)}
                >
                  ↓
                </button>
              </div>

              <button
                type="button"
                className={`u18-cam-btn is-text ${autoOrbit ? 'is-active' : ''}`}
                aria-pressed={autoOrbit}
                aria-label={copy.controls.orbitAutoAria}
                onClick={() => {
                  clearReleaseTimer();
                  setAutoOrbit((prev) => {
                    const next = !prev;
                    manualInspectRef.current = next;
                    if (!next) {
                      isReturningToDefaultRef.current = true;
                      targetCamRef.current = computeNaturalScrollCamera();
                    }
                    return next;
                  });
                }}
              >
                {copy.controls.orbitAuto}
              </button>

              <button
                type="button"
                className={`u18-cam-btn is-text is-mobile-only ${
                  touchOrbitLocked ? 'is-active' : ''
                }`}
                aria-pressed={touchOrbitLocked}
                aria-label={copy.controls.touchLockAria}
                onClick={() => setTouchOrbitLocked((prev) => !prev)}
              >
                {touchOrbitLocked
                  ? copy.controls.touchLockOn
                  : copy.controls.touchLockOff}
              </button>

              <button
                type="button"
                className="u18-cam-btn"
                aria-label={copy.controls.resetView}
                onClick={resetCamera}
              >
                ↺
              </button>
            </div>
          </div>

          <div className="u18-prog-foot-strip">
            <span className="u18-foot-hint">{copy.tierHints[detailTier]}</span>
            <span className="u18-foot-scroll">{copy.labels.scrollContinue}</span>
          </div>
        </div>
      </div>

      {/* Accessible SEO & Screen-Reader Semantic Ledger */}
      {/* Wrapped: a table ignores the 1px sr-only width and would let phones scroll sideways */}
      <div className="sr-only">
        <table>
          <caption>{copy.srSummaryCaption}</caption>
          <thead>
            <tr>
              <th>{locale === 'fr' ? 'Saison' : 'Season'}</th>
              <th>{locale === 'fr' ? 'Catégorie' : 'Category'}</th>
              <th>{copy.labels.overall}</th>
              <th>{copy.labels.cohort}</th>
              <th>{copy.labels.points}</th>
            </tr>
          </thead>
          <tbody>
            {U12_TO_U18_SEASONS.map((s) => (
              <tr key={s.id}>
                <td>{s.season}</td>
                <td>{s.yearRole[locale]}</td>
                <td>{s.rankLabel[locale]}</td>
                <td>{s.cohortLabel[locale]}</td>
                <td>{s.pointsPrimary[locale]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
