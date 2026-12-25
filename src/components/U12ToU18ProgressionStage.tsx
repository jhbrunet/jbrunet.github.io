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
import { useRunStore, type Locale } from '@/data/runStore';
import { playSplitTick } from '@/lib/alpineAudio';
import {
  BRACKET_OFFICIAL_RULES,
  PROGRESSION_SECTION_COPY,
  U12_TO_U18_SEASONS,
  type ZoomDetailTier,
} from './u12ToU18ProgressionData';
import {
  getHighResAlpineTerrain,
  SEASON_X_START,
  SEASON_X_STEP,
  seasonWorldPos,
  type HighResAlpineTerrain,
  type Vec3,
} from './u12ToU18MountainTerrain';
import { AlpineWebGLRenderer } from './u12ToU18WebGLRenderer';
import {
  getAlpineWorldGeometry,
  type MountainTriangle,
} from './u12ToU18MountainMesh';

interface U12ToU18ProgressionStageProps {
  routeLocale: Locale;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  scale: number;
  visible: boolean;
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

interface CameraState {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
}

interface HitNode {
  seasonIndex: number;
  sx: number;
  sy: number;
  radius: number;
  depth: number;
}

const DEFAULT_CAMERA: CameraState = {
  yaw: 0.14,
  pitch: 0.21,
  zoom: 1.0,
  panX: 0,
  panY: 0,
};

const ENTRY_PANORAMA_ZOOM = 0.38;
const ENTRY_PANORAMA_PITCH = 0.36;
const ENTRY_PANORAMA_YAW = 0.22;

const ZOOM_MIN = 0.38;
const ZOOM_MAX = 3.25;
// Drag-exploration boost reaches ~1.28x, staying cleanly below Tier 1 HUD reveal
const DRAG_ZOOM_BOOST = 0.28;
const TIER1_THRESHOLD = 1.48;
const TIER2_THRESHOLD = 2.24;
const RELEASE_HOLD_MS = 500;

// Deterministic 3D drifting alpine snow particles (zero hydration mismatch)
const ALPINE_SNOW_FLURRY: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
  size: number;
  speed: number;
  phase: number;
}> = Array.from({ length: 42 }, (_, idx) => {
  const a = ((idx * 73 + 19) % 100) / 100;
  const b = ((idx * 41 + 7) % 100) / 100;
  const c = ((idx * 89 + 31) % 100) / 100;
  return {
    x: (a - 0.5) * 16.5,
    y: 0.3 + b * 3.9,
    z: (c - 0.5) * 8.2,
    size: 0.9 + (idx % 3) * 0.55,
    speed: 0.15 + (idx % 5) * 0.045,
    phase: idx * 0.72,
  };
});

function getZoomTier(zoom: number): ZoomDetailTier {
  if (zoom >= TIER2_THRESHOLD) return 2;
  if (zoom >= TIER1_THRESHOLD) return 1;
  return 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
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

/** Fallback 2D mountain shading ONLY if WebGL context is disabled by browser */
function drawFallback2DTerrain(
  ctx: CanvasRenderingContext2D,
  project: (pt: Vec3, scaleY?: number) => ProjectedPoint,
  terrainGrow: number,
  palette: ThemePalette,
  width: number,
  height: number
) {
  const world = getAlpineWorldGeometry();
  const tris: Array<{
    tri: MountainTriangle;
    pa: ProjectedPoint;
    pb: ProjectedPoint;
    pc: ProjectedPoint;
    depth: number;
  }> = [];

  const collect = (list: MountainTriangle[]) => {
    for (let i = 0; i < list.length; i += 1) {
      const tri = list[i];
      const pa = project(tri.a, terrainGrow);
      const pb = project(tri.b, terrainGrow);
      const pc = project(tri.c, terrainGrow);
      if (!pa.visible || !pb.visible || !pc.visible) continue;
      if (
        Math.max(pa.sx, pb.sx, pc.sx) < -120 ||
        Math.min(pa.sx, pb.sx, pc.sx) > width + 120 ||
        Math.max(pa.sy, pb.sy, pc.sy) < -120 ||
        Math.min(pa.sy, pb.sy, pc.sy) > height + 120
      ) {
        continue;
      }
      tris.push({ tri, pa, pb, pc, depth: (pa.depth + pb.depth + pc.depth) / 3 });
    }
  };

  for (const grp of world.surroundingGroups) collect(grp.triangles);
  collect(world.heroGroup.triangles);
  tris.sort((a, b) => a.depth - b.depth);

  for (const item of tris) {
    const n = item.tri.normal;
    const sun = clamp(-0.58 * n.x + 0.72 * n.y + 0.38 * n.z, 0, 1);
    const isSnowCap = item.tri.altitude > 0.42 && n.y > 0.56;
    const base = item.tri.rangeBand === 'hero'
      ? isSnowCap
        ? mixRgb(palette.surface, palette.ink, palette.isSnow ? 0.08 : 0.78)
        : mixRgb(palette.bg, palette.surface, 0.7 + sun * 0.3)
      : mixRgb(palette.bg, palette.surface, 0.35 + sun * 0.25);

    const tinted = item.tri.isCrestPeak
      ? mixRgb(base, palette.accent, 0.22 * sun)
      : item.tri.isCovidPeak
      ? mixRgb(base, palette.danger, 0.22)
      : base;

    ctx.beginPath();
    ctx.moveTo(item.pa.sx, item.pa.sy);
    ctx.lineTo(item.pb.sx, item.pb.sy);
    ctx.lineTo(item.pc.sx, item.pc.sy);
    ctx.closePath();
    ctx.fillStyle = withAlpha(tinted, 0.96);
    ctx.fill();
  }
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

  // 60fps mutable camera & scroll refs (zero React re-renders during scroll/animation)
  const currentCamRef = useRef<CameraState>({
    yaw: ENTRY_PANORAMA_YAW,
    pitch: ENTRY_PANORAMA_PITCH,
    zoom: ENTRY_PANORAMA_ZOOM,
    panX: 0,
    panY: 0,
  });
  const targetCamRef = useRef<CameraState>({
    yaw: ENTRY_PANORAMA_YAW,
    pitch: ENTRY_PANORAMA_PITCH,
    zoom: ENTRY_PANORAMA_ZOOM,
    panX: 0,
    panY: 0,
  });
  const parallaxRef = useRef<{ x: number; y: number; tx: number; ty: number }>({
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
  });

  // Scroll entry (0->1 zoom-in from Proof of Work) & pinned runway progress (0->1)
  const entryProgressRef = useRef<number>(1);
  const pinProgressRef = useRef<number>(0);

  // Exploration & dynamic zoom-glide-return state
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
  const inViewRef = useRef<boolean>(false);
  const isLoadedRef = useRef<boolean>(false);
  const hasAssembledRef = useRef<boolean>(false);
  const assemblyStartRef = useRef<number | null>(null);
  const localeRef = useRef<Locale>(locale);

  // Pointer & touch gesture tracking
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    mode: 'orbit' | 'pan';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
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

  /** Computes the natural scroll-driven panoramic / full-range camera pose */
  const computeNaturalScrollCamera = useCallback((): CameraState => {
    if (reducedMotionRef.current) {
      return { ...DEFAULT_CAMERA };
    }
    const p = clamp(entryProgressRef.current, 0, 1);
    const entrySmooth = p * p * (3 - 2 * p);
    const zoomCurve = Math.pow(entrySmooth, 1.15);
    const pin = pinProgressRef.current;

    // Phase 1: Scroll-in from Proof of Work zooms in from vast panoramic alpine range (0.36x -> 1.0x)
    const baseZoom = lerp(ENTRY_PANORAMA_ZOOM, 1.0, zoomCurve);
    const entryPitch = lerp(ENTRY_PANORAMA_PITCH, DEFAULT_CAMERA.pitch, entrySmooth);
    const entryYaw = lerp(ENTRY_PANORAMA_YAW, 0.16, entrySmooth);

    // Phase 2: Opposite scroll rotation arc across pinned full-screen runway (+0.16 -> -0.36)
    const pinnedYaw = entryYaw - pin * 0.52;
    const pinnedPitch = entryPitch - Math.sin(pin * Math.PI) * 0.055;
    const pinnedPanY = (0.5 - pin) * 0.14 * entrySmooth;

    return {
      yaw: pinnedYaw,
      pitch: pinnedPitch,
      zoom: baseZoom,
      panX: 0,
      panY: pinnedPanY,
    };
  }, []);

  /** Schedules the ~0.5s hold after drag release, then smoothly glides back to the full mountain range */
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

  /** Applies left-to-right dynamic slight zoom & peak-following glide while dragging in Overview */
  const applyDynamicPeakGlide = useCallback(
    (yawVal: number, dragBlend: number) => {
      const natural = computeNaturalScrollCamera();
      const blend = clamp(dragBlend, 0, 1);
      // Sweep factor from -1 (facing U12 left) to +1 (facing U18 right)
      const sweep = clamp(Math.sin(yawVal) / 0.58, -1, 1);
      const exploreZoom = lerp(
        Math.max(1.0, natural.zoom),
        clamp(Math.max(1.0, natural.zoom) + DRAG_ZOOM_BOOST, 1.14, 1.3),
        blend
      );
      const explorePanX = -sweep * 3.1 * blend;
      const u01 = (sweep + 1) * 0.5;
      const explorePanY = lerp(natural.panY, lerp(0.05, -0.22, u01), blend);

      targetCamRef.current.zoom = exploreZoom;
      targetCamRef.current.panX = explorePanX;
      targetCamRef.current.panY = explorePanY;
    },
    [computeNaturalScrollCamera]
  );

  const syncZoomIndicator = useCallback((zoomValue: number) => {
    const ratio = clamp((zoomValue - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN), 0.04, 1);
    if (zoomTrackFillRef.current) {
      zoomTrackFillRef.current.style.setProperty('--u18-zoom-scale', ratio.toFixed(3));
    }
    const nextTier = getZoomTier(zoomValue);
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

  const focusSeason = useCallback(
    (idx: number, minZoom?: number) => {
      clearReleaseTimer();
      const clamped = clamp(idx, 0, U12_TO_U18_SEASONS.length - 1);
      const season = U12_TO_U18_SEASONS[clamped];
      setSelectedIndex(clamped);
      manualInspectRef.current = true;
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = false;
      setAutoOrbit(false);
      playSplitTick(useRunStore.getState().soundEnabled);

      const pos = seasonWorldPos(season);
      const nextZoom =
        minZoom !== undefined
          ? Math.max(targetCamRef.current.zoom, minZoom)
          : Math.max(targetCamRef.current.zoom, 1.0);
      targetCamRef.current = {
        ...targetCamRef.current,
        zoom: clamp(nextZoom, ZOOM_MIN, ZOOM_MAX),
        panX: clamp(-pos.x * 0.8, -5.2, 5.2),
        panY: clamp(-(pos.y - 0.96) * 0.34, -1.35, 1.25),
      };
    },
    [clearReleaseTimer]
  );

  const setTierZoom = useCallback(
    (tier: ZoomDetailTier) => {
      clearReleaseTimer();
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = false;

      if (tier === 0) {
        manualInspectRef.current = false;
        setAutoOrbit(false);
        targetCamRef.current = computeNaturalScrollCamera();
        playSplitTick(useRunStore.getState().soundEnabled);
        return;
      }

      manualInspectRef.current = true;
      const tierSpec = PROGRESSION_SECTION_COPY.en.tiers.find((t) => t.id === tier);
      const targetZoom = tierSpec ? tierSpec.zoomTarget : 1.76;
      const season = U12_TO_U18_SEASONS[selectedIndexRef.current] ?? U12_TO_U18_SEASONS[7];
      const pos = seasonWorldPos(season);

      targetCamRef.current = {
        ...targetCamRef.current,
        zoom: targetZoom,
        panX: clamp(-pos.x * (tier === 2 ? 0.86 : 0.74), -5.2, 5.2),
        panY: clamp(-(pos.y - 0.96) * 0.32, -1.35, 1.25),
      };
      playSplitTick(useRunStore.getState().soundEnabled);
    },
    [clearReleaseTimer, computeNaturalScrollCamera]
  );

  const adjustZoom = useCallback(
    (delta: number) => {
      clearReleaseTimer();
      dragExploreActiveRef.current = false;
      isReturningToDefaultRef.current = false;

      const nextZoom = clamp(targetCamRef.current.zoom + delta, ZOOM_MIN, ZOOM_MAX);
      if (nextZoom <= 1.08 && delta < 0) {
        manualInspectRef.current = false;
        const natural = computeNaturalScrollCamera();
        targetCamRef.current = { ...natural, zoom: clamp(nextZoom, ZOOM_MIN, 1.08) };
        return;
      }

      manualInspectRef.current = true;
      const season = U12_TO_U18_SEASONS[selectedIndexRef.current] ?? U12_TO_U18_SEASONS[7];
      const pos = seasonWorldPos(season);
      const focusWeight = clamp((nextZoom - 1.15) / 1.35, 0, 1);

      targetCamRef.current = {
        ...targetCamRef.current,
        zoom: nextZoom,
        panX: clamp(-pos.x * 0.84 * focusWeight, -5.2, 5.2),
        panY: clamp(-(pos.y - 0.96) * 0.3 * focusWeight, -1.35, 1.25),
      };
    },
    [clearReleaseTimer, computeNaturalScrollCamera]
  );

  const adjustElevation = useCallback(
    (deltaY: number) => {
      clearReleaseTimer();
      manualInspectRef.current = true;
      targetCamRef.current = {
        ...targetCamRef.current,
        panY: clamp(targetCamRef.current.panY + deltaY, -1.65, 1.55),
      };
    },
    [clearReleaseTimer]
  );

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
      if (matches) {
        hasAssembledRef.current = true;
        isLoadedRef.current = true;
        setIsLoaded(true);
        currentCamRef.current = { ...DEFAULT_CAMERA };
        targetCamRef.current = { ...DEFAULT_CAMERA };
      }
    };
    syncRm(mq.matches);
    const onMq = (e: MediaQueryListEvent) => syncRm(e.matches);
    mq.addEventListener('change', onMq);

    const refreshPalette = () => {
      paletteRef.current = readThemePalette();
    };
    refreshPalette();

    const themeObserver = new MutationObserver(() => {
      refreshPalette();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    return () => {
      mq.removeEventListener('change', onMq);
      themeObserver.disconnect();
    };
  }, []);

  // Observe section visibility (triggers smooth terrain rise right as range approaches viewport)
  useEffect(() => {
    const runway = runwayRef.current;
    if (!runway) return;

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const visible = entry.isIntersecting;
        inViewRef.current = visible;
        if (visible && !hasAssembledRef.current) {
          if (reducedMotionRef.current) {
            hasAssembledRef.current = true;
            isLoadedRef.current = true;
            setIsLoaded(true);
          } else if (assemblyStartRef.current === null) {
            assemblyStartRef.current = performance.now();
          }
        }
      },
      { rootMargin: '260px 0px 260px 0px', threshold: 0.01 }
    );
    io.observe(runway);
    return () => io.disconnect();
  }, []);

  // Passive scroll listener: drives zoomed-out panorama -> full-screen U12-U18 fly-in + opposite pinned sweep
  useEffect(() => {
    const updateScroll = () => {
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const headerH = 60;

      const entrySpan = Math.max(1, vh - headerH);
      const entryProgress = clamp((vh - rect.top) / entrySpan, 0, 1);
      entryProgressRef.current = entryProgress;

      const usableRunway = Math.max(1, rect.height - (vh - headerH));
      const pinProgress = clamp((-rect.top + headerH) / usableRunway, 0, 1);
      pinProgressRef.current = pinProgress;

      if (scrollBarFillRef.current) {
        scrollBarFillRef.current.style.setProperty(
          '--u18-scroll-scale',
          pinProgress.toFixed(3)
        );
      }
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
        const zoomStep = -e.deltaY * 0.0085;
        adjustZoom(zoomStep);
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [adjustZoom]);

  // Main 60fps Dual-Canvas Engine: WebGL High-Res Snow-Capped Mountain Range + Synchronized 2D HUD Overlay
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!glCanvas || !hudCanvas) return;
    const hudCtx = hudCanvas.getContext('2d');
    if (!hudCtx) return;

    let terrain: HighResAlpineTerrain | null = null;
    let glRenderer: AlpineWebGLRenderer | null = null;
    let disposed = false;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let glDpr = 1;
    let lastDrawTime = 0;
    let minFrameGapMs = 0;

    const resize = () => {
      const rect = hudCanvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      glDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      const gpw = Math.round(width * glDpr);
      const gph = Math.round(height * glDpr);
      if (hudCanvas.width !== pw || hudCanvas.height !== ph) {
        hudCanvas.width = pw;
        hudCanvas.height = ph;
      }
      if (glCanvas.width !== gpw || glCanvas.height !== gph) {
        glCanvas.width = gpw;
        glCanvas.height = gph;
      }
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(hudCanvas);

    // Initialize high-resolution ~80,800-triangle geological alpine terrain & WebGL GPU buffers
    const ensureEngine = () => {
      if (terrain || disposed) return;
      terrain = getHighResAlpineTerrain();
      glRenderer = AlpineWebGLRenderer.create(glCanvas, terrain);
    };

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame);
      if (!inViewRef.current && hasAssembledRef.current) return;
      if (width <= 1 || height <= 1) return;
      if (minFrameGapMs > 0 && now - lastDrawTime < minFrameGapMs && !dragStateRef.current.active) {
        return;
      }
      lastDrawTime = now;

      ensureEngine();
      if (!terrain) return;

      const palette = paletteRef.current ?? readThemePalette();
      const rgbInk = palette.ink;
      const rgbFaint = palette.inkFaint;
      const rgbAccent = palette.accent;
      const rgbGold = palette.gold;
      const rgbDanger = palette.danger;

      // Fast sleek mountain terrain unfurl (~880ms)
      let assembly = 1;
      if (!hasAssembledRef.current) {
        if (reducedMotionRef.current) {
          assembly = 1;
          hasAssembledRef.current = true;
          isLoadedRef.current = true;
          setIsLoaded(true);
        } else {
          if (assemblyStartRef.current === null) {
            assemblyStartRef.current = now;
          }
          const elapsed = now - assemblyStartRef.current;
          assembly = clamp(elapsed / 880, 0, 1);
          if (assembly >= 0.35 && !isLoadedRef.current) {
            isLoadedRef.current = true;
            setIsLoaded(true);
          }
          if (assembly >= 1) {
            hasAssembledRef.current = true;
            if (!isLoadedRef.current) {
              isLoadedRef.current = true;
              setIsLoaded(true);
            }
          }
        }
      }

      if (autoOrbitRef.current && !dragStateRef.current.active && !reducedMotionRef.current) {
        targetCamRef.current.yaw -= 0.0042;
      }

      const cam = currentCamRef.current;
      const tgt = targetCamRef.current;
      const lerpAmt = reducedMotionRef.current
        ? 1
        : dragStateRef.current.active || touchGestureRef.current.mode === 'single-orbit'
        ? 0.17
        : isReturningToDefaultRef.current
        ? 0.092
        : 0.13;

      cam.yaw += (tgt.yaw - cam.yaw) * lerpAmt;
      cam.pitch += (tgt.pitch - cam.pitch) * lerpAmt;
      cam.zoom += (tgt.zoom - cam.zoom) * lerpAmt;
      cam.panX += (tgt.panX - cam.panX) * lerpAmt;
      cam.panY += (tgt.panY - cam.panY) * lerpAmt;

      if (
        isReturningToDefaultRef.current &&
        Math.abs(tgt.zoom - cam.zoom) < 0.01 &&
        Math.abs(tgt.yaw - cam.yaw) < 0.01 &&
        Math.abs(tgt.panX - cam.panX) < 0.02
      ) {
        isReturningToDefaultRef.current = false;
      }

      const plx = parallaxRef.current;
      plx.x += (plx.tx - plx.x) * 0.075;
      plx.y += (plx.ty - plx.y) * 0.075;

      syncZoomIndicator(cam.zoom);

      // Serene "soaring bird" floating camera motion
      const tSec = now * 0.001;
      const birdAmp = reducedMotionRef.current
        ? 0
        : detailTierRef.current === 2
        ? 0.22
        : detailTierRef.current === 1
        ? 0.45
        : 1.0;

      const birdYaw =
        (Math.sin(tSec * 0.29 + 0.3) * 0.044 + Math.cos(tSec * 0.14) * 0.022) * birdAmp;
      const birdPitch =
        (Math.sin(tSec * 0.37 + 1.6) * 0.024 + Math.cos(tSec * 0.19 + 0.5) * 0.012) * birdAmp;
      const birdPanX =
        (Math.sin(tSec * 0.23 + 0.9) * 0.14 + Math.cos(tSec * 0.11) * 0.075) * birdAmp;
      const birdPanY =
        (Math.sin(tSec * 0.41 + 0.4) * 0.088 + Math.cos(tSec * 0.21 + 2.1) * 0.042) * birdAmp;
      const birdRoll =
        (Math.sin(tSec * 0.29 + 0.3) * 0.011 + Math.cos(tSec * 0.17) * 0.005) * birdAmp;

      const effectiveYaw =
        cam.yaw + birdYaw + (reducedMotionRef.current ? 0 : -plx.x * 0.055);
      const effectivePitch = clamp(
        cam.pitch + birdPitch + (reducedMotionRef.current ? 0 : plx.y * 0.04),
        -0.36,
        1.08
      );
      const effectivePanX = cam.panX + birdPanX;
      const effectivePanY = cam.panY + birdPanY;

      const cosY = Math.cos(effectiveYaw);
      const sinY = Math.sin(effectiveYaw);
      const cosP = Math.cos(effectivePitch);
      const sinP = Math.sin(effectivePitch);
      const cosR = Math.cos(birdRoll);
      const sinR = Math.sin(birdRoll);

      const isCompact = width < 720;
      const baseScale = Math.min(
        width * (isCompact ? 0.077 : 0.075),
        height * (isCompact ? 0.165 : 0.178)
      );
      const fovDist = 16.4;
      const kScale = fovDist * baseScale * cam.zoom;
      const centerShiftX =
        detailTierRef.current === 2 && !isCompact
          ? -width * 0.19
          : detailTierRef.current === 1 && !isCompact
          ? -width * 0.16
          : 0;
      const originX = width * 0.5 + centerShiftX;
      const originY = isCompact
        ? detailTierRef.current >= 1
          ? height * 0.34
          : height * 0.62
        : height * 0.67;
      const camLiftY = 0.88;
      const terrainGrow = easeOutCubic(assembly);

      // Refined telephoto optical Depth-of-Field blur radius: 0 in zoomed-out panorama, painterly subtle blur on surrounding ranges!
      const dofNorm = clamp((cam.zoom - 0.54) / 1.25, 0, 1);
      const dofStrength = dofNorm * 2.15;

      // Exact shared projection function matching TERRAIN_VERTEX_SHADER bit-for-bit
      const project = (pt: Vec3, scaleY = 1): ProjectedPoint => {
        const tx = pt.x + effectivePanX;
        const ty = pt.y * scaleY - camLiftY + effectivePanY;
        const tz = pt.z;

        const rx = tx * cosY - tz * sinY;
        const rz1 = tx * sinY + tz * cosY;

        const ry = ty * cosP - rz1 * sinP;
        const rz = ty * sinP + rz1 * cosP;

        const zCam = fovDist - rz;
        if (zCam <= 1.2) {
          return { sx: originX, sy: originY, depth: rz, scale: 0, visible: false };
        }
        const scale = kScale / zCam;
        const px = rx * scale;
        const py = -ry * scale;

        const sx = originX + (px * cosR - py * sinR);
        const sy = originY + (px * sinR + py * cosR);

        return { sx, sy, depth: rz, scale, visible: true };
      };

      // LAYER A: WebGL GPU ~80,800-Triangle Snow-Capped Alpine Mountain Range + Optical DOF Bokeh
      if (glRenderer) {
        const glStart = performance.now();
        glRenderer.render({
          width,
          height,
          dpr: glDpr,
          cosY,
          sinY,
          cosP,
          sinP,
          cosR,
          sinR,
          panX: effectivePanX,
          panY: effectivePanY,
          camLiftY,
          fovDist,
          kScale,
          originX,
          originY,
          terrainGrow,
          dofStrength,
          selectedIndex: selectedIndexRef.current,
          hoveredIndex: hoveredIndexRef.current ?? -99,
          isSnow: palette.isSnow,
          bgRgb: palette.bg,
          surfaceRgb: palette.surface,
          inkRgb: palette.ink,
          accentRgb: palette.accent,
          dangerRgb: palette.danger,
        });
        const glElapsed = performance.now() - glStart;
        if (glElapsed > 22) {
          minFrameGapMs = 45;
        } else if (glElapsed < 8 && minFrameGapMs > 0) {
          minFrameGapMs = 0;
        }
      }

      // LAYER B: Synchronized Crisp 2D Swiss Telemetry HUD Overlay (Trails, Summit Beacons, Labels, Snow Flurries)
      hudCtx.save();
      hudCtx.scale(dpr, dpr);
      hudCtx.clearRect(0, 0, width, height);

      if (!glRenderer) {
        drawFallback2DTerrain(hudCtx, project, terrainGrow, palette, width, height);
      }

      const gridAlpha = clamp((cam.zoom - 0.56) / 0.42, 0.0, 1) * terrainGrow;
      const brackets: Array<{ code: 'U12' | 'U14' | 'U16' | 'U18'; i0: number; i1: number }> = [
        { code: 'U12', i0: 0, i1: 1 },
        { code: 'U14', i0: 2, i1: 3 },
        { code: 'U16', i0: 4, i1: 5 },
        { code: 'U18', i0: 6, i1: 7 },
      ];
      const focusedBracket = U12_TO_U18_SEASONS[selectedIndexRef.current]?.bracket;

      // 1. Subtle FIS U18 Boundary Hairline
      const boundaryX = SEASON_X_START + 5.5 * SEASON_X_STEP;
      const bBot = project({ x: boundaryX, y: 0.04, z: 2.05 }, terrainGrow);
      const bTop = project({ x: boundaryX, y: 2.45, z: 0.2 }, terrainGrow);
      if (bBot.visible && bTop.visible && gridAlpha > 0.35) {
        hudCtx.save();
        hudCtx.setLineDash([4, 5]);
        hudCtx.beginPath();
        hudCtx.moveTo(bBot.sx, bBot.sy);
        hudCtx.lineTo(bTop.sx, bTop.sy);
        hudCtx.strokeStyle = withAlpha(rgbAccent, (palette.isSnow ? 0.52 : 0.44) * gridAlpha);
        hudCtx.lineWidth = 1;
        hudCtx.stroke();
        hudCtx.restore();

        if (detailTierRef.current >= 1 || (!isCompact && cam.zoom >= 0.85)) {
          hudCtx.font = `600 9.5px "IBM Plex Mono", monospace`;
          hudCtx.textAlign = 'center';
          hudCtx.lineWidth = 2.8;
          hudCtx.strokeStyle = withAlpha(palette.bg, 0.72 * gridAlpha);
          hudCtx.strokeText('FIS U18', bTop.sx, bTop.sy - 8);
          hudCtx.fillStyle = withAlpha(rgbAccent, 0.9 * gridAlpha);
          hudCtx.fillText('FIS U18', bTop.sx, bTop.sy - 8);
        }
      }

      // 2. Rear 2004 Cohort Consistency Contour Spine (revealed cleanly at Tier 1+)
      const cohortAlpha = (detailTierRef.current >= 1 ? 0.8 : 0.0) * gridAlpha;
      if (cohortAlpha > 0.04) {
        hudCtx.beginPath();
        let started = false;
        for (let i = 0; i < terrain.cohortSpine.length; i += 1) {
          const p = project(terrain.cohortSpine[i], terrainGrow);
          if (!p.visible) continue;
          if (!started) {
            hudCtx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            hudCtx.lineTo(p.sx, p.sy);
          }
        }
        hudCtx.strokeStyle = withAlpha(rgbGold, cohortAlpha);
        hudCtx.lineWidth = detailTierRef.current >= 1 ? 1.65 : 1.0;
        hudCtx.stroke();

        if (terrain.u18CohortSummit && terrain.cohortSpine.length > 0) {
          const cLast = project(
            terrain.cohortSpine[terrain.cohortSpine.length - 1],
            terrainGrow
          );
          const cEnd = project(terrain.u18CohortSummit, terrainGrow);
          if (cLast.visible && cEnd.visible) {
            hudCtx.save();
            hudCtx.setLineDash([3, 4]);
            hudCtx.beginPath();
            hudCtx.moveTo(cLast.sx, cLast.sy);
            hudCtx.lineTo(cEnd.sx, cEnd.sy);
            hudCtx.strokeStyle = withAlpha(rgbGold, cohortAlpha * 0.85);
            hudCtx.lineWidth = 1.15;
            hudCtx.stroke();
            hudCtx.restore();
          }
        }
      }

      // 3. Tier 2 Official Rules Miniature Race Gates on Active Bracket Slope
      if (detailTierRef.current === 2) {
        const activeBr = brackets.find((b) => b.code === focusedBracket);
        if (activeBr) {
          const x0 = SEASON_X_START + activeBr.i0 * SEASON_X_STEP - 0.32;
          const x1 = SEASON_X_START + activeBr.i1 * SEASON_X_STEP + 0.32;
          const gateCount = activeBr.code === 'U18' ? 7 : activeBr.code === 'U16' ? 6 : 5;
          for (let g = 0; g < gateCount; g += 1) {
            const gx = lerp(x0, x1, g / Math.max(1, gateCount - 1));
            const gz = g % 2 === 0 ? 1.38 : 1.72;
            const gBase = project({ x: gx, y: 0.14, z: gz }, terrainGrow);
            const gTop = project({ x: gx, y: 0.42, z: gz }, terrainGrow);
            if (gBase.visible && gTop.visible) {
              hudCtx.beginPath();
              hudCtx.moveTo(gBase.sx, gBase.sy);
              hudCtx.lineTo(gTop.sx, gTop.sy);
              hudCtx.strokeStyle =
                g % 2 === 0 ? withAlpha(rgbAccent, 0.9) : withAlpha(rgbGold, 0.86);
              hudCtx.lineWidth = 1.85;
              hudCtx.stroke();
            }
          }
        }
      }

      // 4. U12->U18 Telemetry Ridgeline (Tier 1+), Dashed COVID Bridge & Luminous Yr-2 Summit Arc (#4 -> #3 -> #2 -> #1)
      const pathAlpha = clamp((cam.zoom - 0.5) / 0.4, 0, 1) * clamp((terrainGrow - 0.35) / 0.5, 0, 1);
      if (pathAlpha > 0.04) {
        // Show fine surface contour trail only during deep Telemetry / Rules zoom so Overview stays pure alpine photography
        if (detailTierRef.current >= 1) {
          const dlsEndIdx = 5 * 8;
          hudCtx.beginPath();
          let started = false;
          for (let i = 0; i <= dlsEndIdx && i < terrain.heroRidgeline.length; i += 1) {
            const p = project(terrain.heroRidgeline[i], terrainGrow);
            if (!p.visible) continue;
            if (!started) {
              hudCtx.moveTo(p.sx, p.sy);
              started = true;
            } else {
              hudCtx.lineTo(p.sx, p.sy);
            }
          }
          hudCtx.strokeStyle = withAlpha(rgbInk, (palette.isSnow ? 0.48 : 0.38) * pathAlpha);
          hudCtx.lineWidth = 1.15;
          hudCtx.stroke();
        }

        // Dashed bridge dipping across the 2020-21 COVID 0 peak up to #1 U18
        const p5 = project(terrain.covidBridge[0], terrainGrow);
        const p6 = project(terrain.covidBridge[1], terrainGrow);
        const p7 = project(terrain.covidBridge[2], terrainGrow);
        if (p5.visible && p6.visible && p7.visible) {
          hudCtx.save();
          hudCtx.setLineDash([4, 4]);
          hudCtx.beginPath();
          hudCtx.moveTo(p5.sx, p5.sy);
          hudCtx.lineTo(p6.sx, p6.sy);
          hudCtx.lineTo(p7.sx, p7.sy);
          hudCtx.strokeStyle = withAlpha(rgbDanger, (palette.isSnow ? 0.78 : 0.72) * pathAlpha);
          hudCtx.lineWidth = 1.3;
          hudCtx.stroke();
          hudCtx.restore();
        }

        // Luminous copper Yr-2 summit ascent arc (#4 -> #3 -> #2 -> #1)
        const projCrest: ProjectedPoint[] = [];
        hudCtx.beginPath();
        let started = false;
        for (let i = 0; i < terrain.crestRibbon.length; i += 1) {
          const p = project(terrain.crestRibbon[i], terrainGrow);
          if (!p.visible) continue;
          projCrest.push(p);
          if (!started) {
            hudCtx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            hudCtx.lineTo(p.sx, p.sy);
          }
        }
        hudCtx.strokeStyle = withAlpha(rgbAccent, (palette.isSnow ? 0.22 : 0.3) * pathAlpha);
        hudCtx.lineWidth = 5.5;
        hudCtx.lineCap = 'round';
        hudCtx.stroke();

        hudCtx.strokeStyle = withAlpha(rgbAccent, 0.96 * pathAlpha);
        hudCtx.lineWidth = 1.9;
        hudCtx.stroke();

        if (!reducedMotionRef.current && projCrest.length > 4 && assembly >= 0.96) {
          const pulseT = (now * 0.00024) % 1;
          const pulseIdx = Math.min(
            projCrest.length - 1,
            Math.floor(pulseT * (projCrest.length - 1))
          );
          const pulsePt = projCrest[pulseIdx];
          hudCtx.beginPath();
          hudCtx.arc(pulsePt.sx, pulsePt.sy, 3.4, 0, Math.PI * 2);
          hudCtx.fillStyle = palette.isSnow
            ? withAlpha(rgbAccent, 0.96)
            : withAlpha(rgbInk, 0.96);
          hudCtx.fill();
        }
      }

      // 5. Interactive Summit Beacons & Intentional-Minimalist Peak Labels (with collision guard & crisp legibility)
      const nextHitNodes: HitNode[] = [];
      const placedLabels: Array<{ x: number; y: number }> = [];
      const labelVisibility =
        clamp((cam.zoom - 0.56) / 0.34, 0, 1) * clamp((assembly - 0.45) / 0.45, 0, 1);

      const labelDrawOrder = [...U12_TO_U18_SEASONS].sort((a, b) => {
        const prio = (s: (typeof U12_TO_U18_SEASONS)[number]) =>
          s.index === selectedIndexRef.current
            ? 3
            : s.isYr2Crest
            ? 2
            : s.isCovidGap
            ? 1
            : 0;
        return prio(b) - prio(a);
      });

      for (let idx = 0; idx < labelDrawOrder.length; idx += 1) {
        const season = labelDrawOrder[idx];
        const i = season.index;
        const summit = terrain.seasonSummits[i];
        const apex = project(summit, terrainGrow);
        if (!apex.visible) continue;

        const isSelected = i === selectedIndexRef.current;
        const isHovered = i === hoveredIndexRef.current;
        const hitR = clamp(20 * Math.sqrt(Math.max(0.6, cam.zoom)), 16, 32);

        nextHitNodes.push({
          seasonIndex: i,
          sx: apex.sx,
          sy: apex.sy,
          radius: hitR,
          depth: apex.depth,
        });

        if ((season.isYr2Crest || isSelected || isHovered) && labelVisibility > 0.15) {
          const pulse = reducedMotionRef.current
            ? 1
            : 1 + Math.sin(now * 0.003 + i) * 0.14;
          const ringR = (isSelected ? 12.5 : season.isYr2Crest ? 8.2 : 6.8) * pulse;
          hudCtx.beginPath();
          hudCtx.arc(apex.sx, apex.sy, ringR, 0, Math.PI * 2);
          hudCtx.strokeStyle = withAlpha(
            season.isCovidGap ? rgbDanger : rgbAccent,
            (isSelected ? 0.86 : 0.46) * labelVisibility
          );
          hudCtx.lineWidth = isSelected ? 1.5 : 1;
          hudCtx.stroke();
        }

        const sz = isSelected ? 4.8 : season.isYr2Crest ? 3.8 : 2.8;
        hudCtx.save();
        hudCtx.translate(apex.sx, apex.sy);
        hudCtx.rotate(Math.PI / 4);
        hudCtx.fillStyle = season.isCovidGap
          ? withAlpha(rgbDanger, 0.96)
          : season.isYr2Crest
          ? withAlpha(rgbAccent, 1)
          : withAlpha(rgbInk, isSelected ? 1 : 0.9);
        hudCtx.fillRect(-sz, -sz, sz * 2, sz * 2);
        hudCtx.restore();

        const isDragZoomed = dragExploreActiveRef.current && cam.zoom >= 1.14;
        const showRank =
          detailTierRef.current >= 1 ||
          isDragZoomed ||
          season.isYr2Crest ||
          season.isCovidGap ||
          season.index === 0 ||
          isSelected ||
          isHovered;

        if (showRank && labelVisibility > 0.08) {
          const labelY = apex.sy - (isSelected ? 15 : 10);
          const isMajor = season.isYr2Crest || isSelected || isHovered || season.isCovidGap;
          const collides =
            !isMajor &&
            placedLabels.some(
              (pl) => Math.abs(pl.x - apex.sx) < 54 && Math.abs(pl.y - labelY) < 34
            );
          if (!collides) {
            placedLabels.push({ x: apex.sx, y: labelY });
            const rankStr = season.isCovidGap ? '0' : `#${season.overallRank}`;
            const fontSize = Math.round(
              clamp(
                (season.isYr2Crest || isSelected ? 13 : 10.5) *
                  Math.pow(Math.max(0.85, cam.zoom), 0.22),
                10.5,
                16
              )
            );
            hudCtx.font = `700 ${fontSize}px "IBM Plex Mono", monospace`;
            hudCtx.textAlign = 'center';
            hudCtx.textBaseline = 'bottom';

            // Subtle halo stroke behind text so numbers stay tack-sharp over bright snow summits
            hudCtx.lineWidth = 3.2;
            hudCtx.strokeStyle = withAlpha(palette.bg, 0.78 * labelVisibility);
            hudCtx.strokeText(rankStr, apex.sx, labelY);

            hudCtx.fillStyle = season.isCovidGap
              ? withAlpha(rgbDanger, 0.98 * labelVisibility)
              : season.isYr2Crest || isSelected
              ? withAlpha(rgbAccent, 1.0 * labelVisibility)
              : withAlpha(
                  rgbInk,
                  (season.index === 0 && !isSelected && !isHovered && detailTierRef.current === 0
                    ? 0.78
                    : 0.94) * labelVisibility
                );
            hudCtx.fillText(rankStr, apex.sx, labelY);

            if (detailTierRef.current >= 1 || isDragZoomed || isSelected || isHovered) {
              hudCtx.font = `500 9.5px "IBM Plex Mono", monospace`;
              hudCtx.lineWidth = 2.6;
              hudCtx.strokeText(season.seasonShort, apex.sx, labelY - fontSize - 1);
              hudCtx.fillStyle = withAlpha(rgbFaint, 0.95 * labelVisibility);
              hudCtx.fillText(season.seasonShort, apex.sx, labelY - fontSize - 1);
            }
          }
        }
      }

      hitNodesRef.current = nextHitNodes;

      // 6. Crisp Unoccluded Foreground Age-Bracket Labels (U12, U14, U16, U18 FIS)
      if (gridAlpha > 0.24) {
        for (const br of brackets) {
          const x0 = SEASON_X_START + br.i0 * SEASON_X_STEP - 0.56;
          const x1 = SEASON_X_START + br.i1 * SEASON_X_STEP + 0.56;
          const isCurrentBracket = br.code === focusedBracket && detailTierRef.current >= 1;

          const tL = project({ x: x0, y: 0.02, z: 2.38 });
          const tR = project({ x: x1, y: 0.02, z: 2.38 });
          if (tL.visible && tR.visible) {
            hudCtx.beginPath();
            hudCtx.moveTo(tL.sx, clamp(tL.sy, 24, height - 24));
            hudCtx.lineTo(tR.sx, clamp(tR.sy, 24, height - 24));
            hudCtx.strokeStyle = isCurrentBracket
              ? withAlpha(rgbAccent, 0.9 * gridAlpha)
              : withAlpha(rgbInk, (palette.isSnow ? 0.38 : 0.3) * gridAlpha);
            hudCtx.lineWidth = isCurrentBracket ? 2.0 : 1.0;
            hudCtx.stroke();
          }

          const labelPt = project({ x: (x0 + x1) * 0.5, y: 0.02, z: 2.74 });
          if (labelPt.visible && labelPt.sx > -12 && labelPt.sx < width + 12) {
            const clampedX = clamp(labelPt.sx, isCompact ? 22 : 18, width - (isCompact ? 26 : 18));
            const clampedY = clamp(labelPt.sy, 32, height - 13);
            const fSize = Math.round(clamp(10.5 * Math.sqrt(Math.max(0.7, cam.zoom)), 9.5, 14.5));
            hudCtx.font = `700 ${fSize}px "IBM Plex Mono", monospace`;
            hudCtx.textAlign = 'center';
            hudCtx.textBaseline = 'middle';
            const text = br.code === 'U18' ? 'U18 FIS' : br.code;
            hudCtx.lineWidth = 3.0;
            hudCtx.strokeStyle = withAlpha(palette.bg, 0.72 * gridAlpha);
            hudCtx.strokeText(text, clampedX, clampedY);
            hudCtx.fillStyle =
              br.code === 'U18' || isCurrentBracket
                ? withAlpha(rgbAccent, 0.98 * gridAlpha)
                : withAlpha(rgbInk, (palette.isSnow ? 0.9 : 0.88) * gridAlpha);
            hudCtx.fillText(text, clampedX, clampedY);
          }
        }
      }

      // 7. Whisper-Soft Drifting 3D Alpine Snow Flurries (Parallax Depth)
      const flurryAlpha = terrainGrow * (palette.isSnow ? 0.24 : 0.36);
      for (let i = 0; i < ALPINE_SNOW_FLURRY.length; i += 1) {
        const m = ALPINE_SNOW_FLURRY[i];
        const driftX = reducedMotionRef.current
          ? 0
          : Math.sin(tSec * 0.25 * m.speed + m.phase) * 0.28;
        const driftY = reducedMotionRef.current
          ? 0
          : Math.cos(tSec * 0.34 * m.speed + m.phase) * 0.16;
        const p = project({ x: m.x + driftX, y: m.y + driftY, z: m.z });
        if (!p.visible) continue;
        const depthFade = clamp((p.depth + 6.5) / 11.5, 0.15, 1);
        hudCtx.fillStyle = withAlpha(rgbInk, flurryAlpha * depthFade * 0.72);
        hudCtx.fillRect(p.sx, p.sy, m.size, m.size);
      }

      hudCtx.restore();
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      glRenderer?.dispose();
    };
  }, [syncZoomIndicator]);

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
      pointerId: e.pointerId,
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
    const canvas = hudCanvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        parallaxRef.current.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        parallaxRef.current.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      }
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
    if (dragDist > 4) {
      drag.moved = true;
    }

    if (drag.mode === 'pan') {
      manualInspectRef.current = true;
      targetCamRef.current.panX = clamp(targetCamRef.current.panX + dx * 0.0085, -3.5, 3.5);
      targetCamRef.current.panY = clamp(targetCamRef.current.panY - dy * 0.0085, -1.65, 1.65);
    } else {
      targetCamRef.current.yaw -= dx * 0.0085;
      targetCamRef.current.pitch = clamp(
        targetCamRef.current.pitch + dy * 0.0065,
        -0.34,
        1.05
      );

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
    drag.pointerId = null;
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
      if (hit !== null) {
        const targetZoom = detailTierRef.current === 0 ? 1.76 : undefined;
        focusSeason(hit, targetZoom);
      }
    } else if (hadMoved && !manualInspectRef.current) {
      scheduleReturnToDefault();
    }
  };

  const handlePointerLeave = () => {
    parallaxRef.current.tx = 0;
    parallaxRef.current.ty = 0;
    if (!dragStateRef.current.active) {
      setHoveredIndex(null);
    }
  };

  const handleDoubleClick = () => {
    if (detailTierRef.current === 0) {
      setTierZoom(1);
    } else if (detailTierRef.current === 1) {
      setTierZoom(2);
    } else {
      setTierZoom(0);
    }
  };

  // Mobile Touch Gesture Controller
  const handleTouchStart = (e: TouchEvent<HTMLCanvasElement>) => {
    clearReleaseTimer();
    isReturningToDefaultRef.current = false;
    const g = touchGestureRef.current;

    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      g.mode = 'pinch';
      g.startDist = Math.max(10, dist);
      g.startZoom = targetCamRef.current.zoom;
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
      const midY = (t0.clientY + t1.clientY) * 0.5;
      const ratio = dist / g.startDist;
      const nextZoom = clamp(g.startZoom * ratio, ZOOM_MIN, ZOOM_MAX);
      targetCamRef.current.zoom = nextZoom;
      if (nextZoom <= 1.08) {
        manualInspectRef.current = false;
      }
      const dyMid = midY - g.lastMidY;
      g.lastMidY = midY;
      targetCamRef.current.panY = clamp(targetCamRef.current.panY - dyMid * 0.006, -1.5, 1.5);
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const totalDx = t.clientX - g.startX;
      const totalDy = t.clientY - g.startY;
      const dx = t.clientX - g.lastX;
      const dy = t.clientY - g.lastY;
      g.lastX = t.clientX;
      g.lastY = t.clientY;

      const touchDist = Math.hypot(totalDx, totalDy);
      if (touchDist > 6) {
        g.moved = true;
      }

      if (g.mode === 'single-pending' && touchDist > 8) {
        if (Math.abs(totalDx) >= Math.abs(totalDy) * 0.85) {
          g.mode = 'single-orbit';
          setAutoOrbit(false);
        } else {
          g.mode = 'single-scroll';
        }
      }

      if (g.mode === 'single-orbit') {
        targetCamRef.current.yaw -= dx * 0.011;
        targetCamRef.current.pitch = clamp(
          targetCamRef.current.pitch + dy * 0.008,
          -0.34,
          1.05
        );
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
    if (!g.moved && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const hit = findHitSeason(t.clientX, t.clientY);
      if (hit !== null) {
        const targetZoom = detailTierRef.current === 0 ? 1.76 : undefined;
        focusSeason(hit, targetZoom);
      }
    }
    if (e.touches.length === 0) {
      g.mode = 'none';
      if (wasOrbit && !manualInspectRef.current) {
        scheduleReturnToDefault();
      }
    }
  };

  const handleCanvasKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusSeason(selectedIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusSeason(selectedIndex - 1);
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      adjustZoom(0.35);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      adjustZoom(-0.35);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      adjustElevation(0.28);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      adjustElevation(-0.28);
    } else if (e.key === '0' || e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      resetCamera();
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
            } ${touchOrbitLocked ? 'is-touch-locked' : ''}`}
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
                  onClick={() => focusSeason(s.index, detailTier === 0 ? 1.76 : undefined)}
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
                  onClick={() => adjustZoom(-0.42)}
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
                  onClick={() => adjustZoom(0.42)}
                >
                  +
                </button>
              </div>

              <div className="u18-lift-cluster">
                <button
                  type="button"
                  className="u18-cam-btn"
                  aria-label={copy.controls.moveUp}
                  onClick={() => adjustElevation(0.28)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="u18-cam-btn"
                  aria-label={copy.controls.moveDown}
                  onClick={() => adjustElevation(-0.28)}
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
      <table className="sr-only">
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
    </section>
  );
}
