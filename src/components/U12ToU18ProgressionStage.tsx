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
  type ProgressionSeasonNode,
  type ZoomDetailTier,
} from './u12ToU18ProgressionData';

interface U12ToU18ProgressionStageProps {
  routeLocale: Locale;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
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
  bg: string;
  surface: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  accent: string;
  gold: string;
  danger: string;
  line: string;
  lineStrong: string;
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
  yaw: -0.46,
  pitch: 0.34,
  zoom: 1.0,
  panX: 0,
  panY: 0,
};

const ZOOM_MIN = 0.85;
const ZOOM_MAX = 3.25;
const TIER1_THRESHOLD = 1.38;
const TIER2_THRESHOLD = 2.2;
const SEASON_X_START = -3.85;
const SEASON_X_STEP = 1.1;
const MAX_PILLAR_HEIGHT = 2.45;

// Deterministic 3D alpine atmospheric motes (reproducible, zero hydration mismatch)
const ALPINE_MOTES: ReadonlyArray<{ x: number; y: number; z: number; size: number; speed: number; phase: number }> =
  Array.from({ length: 34 }, (_, idx) => {
    const a = ((idx * 73 + 19) % 100) / 100;
    const b = ((idx * 41 + 7) % 100) / 100;
    const c = ((idx * 89 + 31) % 100) / 100;
    return {
      x: (a - 0.5) * 10.6,
      y: 0.15 + b * 3.1,
      z: (c - 0.5) * 4.8,
      size: 0.9 + (idx % 3) * 0.55,
      speed: 0.15 + (idx % 5) * 0.05,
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

function easeOutCubic(t: number): number {
  const clamped = clamp(t, 0, 1);
  return 1 - Math.pow(1 - clamped, 3);
}

function easeOutBack(t: number): number {
  const c = clamp(t, 0, 1);
  const c1 = 1.18;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function seasonWorldPos(season: ProgressionSeasonNode): Vec3 {
  const x = SEASON_X_START + season.index * SEASON_X_STEP;
  const y = season.elevation * MAX_PILLAR_HEIGHT;
  const z = season.isYr2Crest ? 0.34 : season.isCovidGap ? 0.0 : -0.08;
  return { x, y, z };
}

function cohortWorldPos(season: ProgressionSeasonNode): Vec3 | null {
  if (season.cohortElevation === null) return null;
  const x = SEASON_X_START + season.index * SEASON_X_STEP;
  const y = season.cohortElevation * MAX_PILLAR_HEIGHT;
  return { x, y, z: -0.78 };
}

function parseColorToRgb(colorStr: string, fallback: [number, number, number]): [number, number, number] {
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
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function readThemePalette(): ThemePalette {
  const root = document.documentElement;
  const isSnow = root.dataset.theme === 'snow';
  const cs = getComputedStyle(root);
  const pick = (prop: string, fallback: string) => cs.getPropertyValue(prop).trim() || fallback;
  return {
    isSnow,
    bg: pick('--color-bg', isSnow ? '#ffffff' : '#08090b'),
    surface: pick('--color-surface', isSnow ? '#f6f8fa' : '#151920'),
    ink: pick('--color-ink', isSnow ? '#0a0c0e' : '#f5f3ee'),
    inkMuted: pick('--color-ink-muted', isSnow ? '#15191e' : '#d5d2cc'),
    inkFaint: pick('--color-ink-faint', isSnow ? '#2c333c' : '#a8a6a0'),
    accent: pick('--color-accent', isSnow ? '#8c2f00' : '#f06d22'),
    gold: pick('--color-accent-secondary', isSnow ? '#633b00' : '#d4a64a'),
    danger: pick('--color-signal-danger', isSnow ? '#941111' : '#f57373'),
    line: pick('--color-line', isSnow ? '#b8bec6' : '#3a3d42'),
    lineStrong: pick('--color-line-strong', isSnow ? '#737a84' : '#676b72'),
  };
}

function catmullRom3D(points: Vec3[], segmentsPerSpan: number): Vec3[] {
  if (points.length < 2) return points;
  const result: Vec3[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < segmentsPerSpan; s += 1) {
      const t = s / segmentsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      result.push({ x, y: Math.max(0.06, y), z });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

export function U12ToU18ProgressionStage({
  routeLocale,
}: U12ToU18ProgressionStageProps) {
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = routeLocale ?? storeLocale;
  const copy = PROGRESSION_SECTION_COPY[locale];

  const runwayRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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

  // Mutable animation & camera refs (60fps render loop with zero React re-renders)
  const currentCamRef = useRef<CameraState>({ ...DEFAULT_CAMERA });
  const targetCamRef = useRef<CameraState>({ ...DEFAULT_CAMERA });
  const parallaxRef = useRef<{ x: number; y: number; tx: number; ty: number }>({
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
  });
  const scrollProgressRef = useRef<number>(0);
  const userEngagedCamRef = useRef<boolean>(false);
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

  // Pointer & pinch gesture tracking refs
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
      const clamped = clamp(idx, 0, U12_TO_U18_SEASONS.length - 1);
      const season = U12_TO_U18_SEASONS[clamped];
      setSelectedIndex(clamped);
      userEngagedCamRef.current = true;
      setAutoOrbit(false);
      playSplitTick(useRunStore.getState().soundEnabled);

      const pos = seasonWorldPos(season);
      const nextZoom =
        minZoom !== undefined
          ? Math.max(targetCamRef.current.zoom, minZoom)
          : targetCamRef.current.zoom;
      targetCamRef.current = {
        ...targetCamRef.current,
        zoom: clamp(nextZoom, ZOOM_MIN, ZOOM_MAX),
        panX: clamp(-pos.x * 0.78, -3.9, 3.9),
        panY: clamp(-(pos.y - 1.15) * 0.34, -1.25, 1.25),
      };
    },
    []
  );

  const setTierZoom = useCallback((tier: ZoomDetailTier) => {
    userEngagedCamRef.current = true;
    const tierSpec = PROGRESSION_SECTION_COPY.en.tiers.find((t) => t.id === tier);
    const targetZoom = tierSpec ? tierSpec.zoomTarget : 1.0;
    const season = U12_TO_U18_SEASONS[selectedIndexRef.current] ?? U12_TO_U18_SEASONS[7];
    const pos = seasonWorldPos(season);

    if (tier === 0) {
      targetCamRef.current = {
        ...targetCamRef.current,
        zoom: 1.0,
        panX: 0,
        panY: 0,
      };
    } else {
      targetCamRef.current = {
        ...targetCamRef.current,
        zoom: targetZoom,
        panX: clamp(-pos.x * (tier === 2 ? 0.86 : 0.72), -3.9, 3.9),
        panY: clamp(-(pos.y - 1.2) * 0.3, -1.2, 1.2),
      };
    }
    playSplitTick(useRunStore.getState().soundEnabled);
  }, []);

  const adjustZoom = useCallback((delta: number) => {
    userEngagedCamRef.current = true;
    const nextZoom = clamp(targetCamRef.current.zoom + delta, ZOOM_MIN, ZOOM_MAX);
    const season = U12_TO_U18_SEASONS[selectedIndexRef.current] ?? U12_TO_U18_SEASONS[7];
    const pos = seasonWorldPos(season);
    const focusWeight = clamp((nextZoom - 1.15) / 1.35, 0, 1);

    targetCamRef.current = {
      ...targetCamRef.current,
      zoom: nextZoom,
      panX: clamp(-pos.x * 0.82 * focusWeight, -3.9, 3.9),
      panY: clamp(-(pos.y - 1.2) * 0.28 * focusWeight, -1.2, 1.2),
    };
  }, []);

  const adjustElevation = useCallback((deltaY: number) => {
    userEngagedCamRef.current = true;
    targetCamRef.current = {
      ...targetCamRef.current,
      panY: clamp(targetCamRef.current.panY + deltaY, -1.55, 1.55),
    };
  }, []);

  const resetCamera = useCallback(() => {
    userEngagedCamRef.current = false;
    setAutoOrbit(false);
    setTouchOrbitLocked(false);
    targetCamRef.current = { ...DEFAULT_CAMERA };
    playSplitTick(useRunStore.getState().soundEnabled);
  }, []);

  // Track prefers-reduced-motion & theme palette changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncRm = (matches: boolean) => {
      reducedMotionRef.current = matches;
      setReducedMotion(matches);
      if (matches) {
        hasAssembledRef.current = true;
        setIsLoaded(true);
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

  // Observe section visibility (triggers smooth 3D assembly animation & pauses rAF offscreen)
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
            setIsLoaded(true);
          } else if (assemblyStartRef.current === null) {
            assemblyStartRef.current = performance.now();
          }
        }
      },
      { rootMargin: '120px 0px 120px 0px', threshold: 0.02 }
    );
    io.observe(runway);
    return () => io.disconnect();
  }, []);

  // Passive scroll progress through the sticky full-viewport runway (zero React re-renders!)
  useEffect(() => {
    const updateScroll = () => {
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const headerH = 60;
      const usableRunway = Math.max(1, rect.height - (vh - headerH));
      const raw = (-rect.top + headerH) / usableRunway;
      const progress = clamp(raw, 0, 1);
      scrollProgressRef.current = progress;

      if (scrollBarFillRef.current) {
        scrollBarFillRef.current.style.setProperty(
          '--u18-scroll-scale',
          progress.toFixed(3)
        );
      }
      if (stageRef.current) {
        const isPinned = rect.top <= headerH + 2 && rect.bottom >= vh - 2;
        stageRef.current.dataset.pinned = isPinned ? 'true' : 'false';
      }

      // Subtle scroll-choreographed camera arc while user hasn't manually overridden camera
      if (!userEngagedCamRef.current && !reducedMotionRef.current && !autoOrbitRef.current) {
        const arcYaw = -0.52 + progress * 0.88;
        const arcPitch = 0.36 - Math.sin(progress * Math.PI) * 0.08;
        const arcPanY = (0.5 - progress) * 0.24;
        targetCamRef.current.yaw = arcYaw;
        targetCamRef.current.pitch = arcPitch;
        targetCamRef.current.panY = arcPanY;
      }
    };

    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, []);

  // Handle Ctrl/Trackpad pinch-to-zoom on canvas without hijacking normal page scroll
  useEffect(() => {
    const canvas = canvasRef.current;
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

  // Main 60fps 3D Canvas Render Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Precompute spline samples in 3D world space
    const dlsControlPts = U12_TO_U18_SEASONS.slice(0, 6).map(seasonWorldPos);
    const dlsSpline = catmullRom3D(dlsControlPts, 10);

    const crestControlPts = U12_TO_U18_SEASONS.filter((s) => s.isYr2Crest).map(seasonWorldPos);
    const crestSpline = catmullRom3D(crestControlPts, 14);

    const cohortControlPts = U12_TO_U18_SEASONS.slice(0, 6)
      .map(cohortWorldPos)
      .filter((p): p is Vec3 => p !== null);
    const cohortSpline = catmullRom3D(cohortControlPts, 8);

    const covidBridgePts = [
      seasonWorldPos(U12_TO_U18_SEASONS[5]),
      seasonWorldPos(U12_TO_U18_SEASONS[6]),
      seasonWorldPos(U12_TO_U18_SEASONS[7]),
    ];

    const u18CohortPos = cohortWorldPos(U12_TO_U18_SEASONS[7]);

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame);
      if (!inViewRef.current && hasAssembledRef.current) return;
      if (width <= 1 || height <= 1) return;

      const palette = paletteRef.current ?? readThemePalette();
      const rgbInk = parseColorToRgb(palette.ink, palette.isSnow ? [10, 12, 14] : [245, 243, 238]);
      const rgbFaint = parseColorToRgb(palette.inkFaint, palette.isSnow ? [44, 51, 60] : [168, 166, 160]);
      const rgbAccent = parseColorToRgb(palette.accent, palette.isSnow ? [140, 47, 0] : [240, 109, 34]);
      const rgbGold = parseColorToRgb(palette.gold, palette.isSnow ? [99, 59, 0] : [212, 166, 74]);
      const rgbDanger = parseColorToRgb(palette.danger, palette.isSnow ? [148, 17, 17] : [245, 115, 115]);
      const rgbBg = parseColorToRgb(palette.bg, palette.isSnow ? [255, 255, 255] : [8, 9, 11]);
      const rgbSurface = parseColorToRgb(palette.surface, palette.isSnow ? [246, 248, 250] : [21, 25, 32]);

      // Assembly loading progress (0 -> 1 over 1450ms)
      let assembly = 1;
      if (!hasAssembledRef.current) {
        if (reducedMotionRef.current) {
          assembly = 1;
          hasAssembledRef.current = true;
          setIsLoaded(true);
        } else {
          if (assemblyStartRef.current === null) {
            assemblyStartRef.current = now;
          }
          const elapsed = now - assemblyStartRef.current;
          assembly = clamp(elapsed / 1450, 0, 1);
          if (assembly >= 0.42 && !isLoadedRef.current) {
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

      // Auto 360° gentle rotation
      if (autoOrbitRef.current && !dragStateRef.current.active && !reducedMotionRef.current) {
        targetCamRef.current.yaw += 0.0042;
      }

      // Smooth critically-damped camera interpolation
      const lerpAmt = reducedMotionRef.current ? 1 : 0.11;
      const cam = currentCamRef.current;
      const tgt = targetCamRef.current;
      cam.yaw += (tgt.yaw - cam.yaw) * lerpAmt;
      cam.pitch += (tgt.pitch - cam.pitch) * lerpAmt;
      cam.zoom += (tgt.zoom - cam.zoom) * lerpAmt;
      cam.panX += (tgt.panX - cam.panX) * lerpAmt;
      cam.panY += (tgt.panY - cam.panY) * lerpAmt;

      // Subtle pointer parallax sway
      const plx = parallaxRef.current;
      plx.x += (plx.tx - plx.x) * 0.08;
      plx.y += (plx.ty - plx.y) * 0.08;

      syncZoomIndicator(cam.zoom);

      const effectiveYaw = cam.yaw + (reducedMotionRef.current ? 0 : plx.x * 0.065);
      const effectivePitch = clamp(
        cam.pitch + (reducedMotionRef.current ? 0 : plx.y * 0.045),
        -0.42,
        1.12
      );

      const cosY = Math.cos(effectiveYaw);
      const sinY = Math.sin(effectiveYaw);
      const cosP = Math.cos(effectivePitch);
      const sinP = Math.sin(effectivePitch);

      const isCompact = width < 720;
      const baseScale = Math.min(width * (isCompact ? 0.105 : 0.095), height * (isCompact ? 0.18 : 0.205));
      const fovDist = 11.4;
      const centerShiftX =
        detailTierRef.current === 2 && !isCompact
          ? -width * 0.19
          : detailTierRef.current === 1 && !isCompact
          ? -width * 0.16
          : 0;
      const originX = width * 0.5 + centerShiftX;
      const originY = isCompact
        ? detailTierRef.current >= 1
          ? height * 0.29
          : height * 0.55
        : height * 0.58;
      const camLiftY = 1.02;

      const project = (pt: Vec3): ProjectedPoint => {
        const tx = pt.x + cam.panX;
        const ty = pt.y - camLiftY + cam.panY;
        const tz = pt.z;

        // Rotate around Y (360° yaw)
        const rx = tx * cosY - tz * sinY;
        const rz1 = tx * sinY + tz * cosY;

        // Rotate around X (pitch)
        const ry = ty * cosP - rz1 * sinP;
        const rz = ty * sinP + rz1 * cosP;

        const zCam = fovDist - rz;
        if (zCam <= 1.2) {
          return { sx: originX, sy: originY, depth: rz, scale: 0, visible: false };
        }
        const scale = (fovDist / zCam) * baseScale * cam.zoom;
        return {
          sx: originX + rx * scale,
          sy: originY - ry * scale,
          depth: rz,
          scale,
          visible: true,
        };
      };

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Soft architectural radial depth glow behind the 3D model
      const glow = ctx.createRadialGradient(
        originX,
        originY - height * 0.04,
        10,
        originX,
        originY,
        Math.max(width, height) * 0.54
      );
      glow.addColorStop(
        0,
        palette.isSnow ? withAlpha(rgbAccent, 0.055) : withAlpha(rgbAccent, 0.09)
      );
      glow.addColorStop(
        0.48,
        palette.isSnow ? withAlpha(rgbInk, 0.025) : withAlpha(rgbSurface, 0.35)
      );
      glow.addColorStop(1, withAlpha(rgbBg, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // 1. Subtle 3D Atmospheric Alpine Motes (Parallax Depth)
      const moteAlphaBase = easeOutCubic(assembly) * (palette.isSnow ? 0.22 : 0.32);
      for (let i = 0; i < ALPINE_MOTES.length; i += 1) {
        const m = ALPINE_MOTES[i];
        const driftY = reducedMotionRef.current
          ? 0
          : Math.sin(now * 0.00055 * m.speed + m.phase) * 0.14;
        const p = project({ x: m.x, y: m.y + driftY, z: m.z });
        if (!p.visible) continue;
        const depthFade = clamp((p.depth + 4.5) / 8.5, 0.15, 1);
        ctx.fillStyle = withAlpha(rgbInk, moteAlphaBase * depthFade * 0.75);
        ctx.fillRect(p.sx, p.sy, m.size, m.size);
      }

      // 2. Alpine Coordinate Floor & Topographic Grid (Unfurls radially during loading)
      const gridReveal = easeOutCubic(assembly / 0.42);
      if (gridReveal > 0.01) {
        const floorMinX = -4.65 * gridReveal;
        const floorMaxX = 4.65 * gridReveal;
        const floorMinZ = -1.65 * gridReveal;
        const floorMaxZ = 1.35 * gridReveal;

        // Subtle translucent snow/obsidian ground plate
        const plateCorners = [
          project({ x: floorMinX, y: 0, z: floorMinZ }),
          project({ x: floorMaxX, y: 0, z: floorMinZ }),
          project({ x: floorMaxX, y: 0, z: floorMaxZ }),
          project({ x: floorMinX, y: 0, z: floorMaxZ }),
        ];
        if (plateCorners.every((c) => c.visible)) {
          ctx.beginPath();
          ctx.moveTo(plateCorners[0].sx, plateCorners[0].sy);
          for (let i = 1; i < 4; i += 1) {
            ctx.lineTo(plateCorners[i].sx, plateCorners[i].sy);
          }
          ctx.closePath();
          ctx.fillStyle = palette.isSnow
            ? withAlpha(rgbInk, 0.025)
            : withAlpha(rgbInk, 0.024);
          ctx.fill();
          ctx.strokeStyle = withAlpha(rgbInk, palette.isSnow ? 0.18 : 0.14);
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Longitudinal grid hairlines (Z slices)
        const zSlices = [-1.4, -0.78, -0.08, 0.34, 1.05];
        for (const zLine of zSlices) {
          if (Math.abs(zLine) > Math.max(Math.abs(floorMinZ), Math.abs(floorMaxZ))) continue;
          const a = project({ x: floorMinX, y: 0, z: zLine });
          const b = project({ x: floorMaxX, y: 0, z: zLine });
          if (!a.visible || !b.visible) continue;
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.strokeStyle =
            zLine === 0.34
              ? withAlpha(rgbAccent, palette.isSnow ? 0.28 : 0.24)
              : withAlpha(rgbInk, palette.isSnow ? 0.12 : 0.085);
          ctx.lineWidth = zLine === 0.34 ? 1.1 : 0.75;
          ctx.stroke();
        }

        // Cross-section season tick lines (X slices)
        for (let i = 0; i < U12_TO_U18_SEASONS.length; i += 1) {
          const xLine = SEASON_X_START + i * SEASON_X_STEP;
          if (Math.abs(xLine) > floorMaxX) continue;
          const a = project({ x: xLine, y: 0, z: floorMinZ });
          const b = project({ x: xLine, y: 0, z: floorMaxZ });
          if (!a.visible || !b.visible) continue;
          const isFocusedCol = i === selectedIndexRef.current;
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.strokeStyle = isFocusedCol
            ? withAlpha(rgbAccent, palette.isSnow ? 0.42 : 0.34)
            : withAlpha(rgbInk, palette.isSnow ? 0.12 : 0.085);
          ctx.lineWidth = isFocusedCol ? 1.2 : 0.75;
          ctx.stroke();
        }

        // Subtle Alpine Topographic Back Ridge Contour Waves (sculptural architectural context)
        const ridgeAlpha = gridReveal * (palette.isSnow ? 0.14 : 0.12);
        for (let r = 0; r < 3; r += 1) {
          const zBack = -1.65 - r * 0.48;
          ctx.beginPath();
          let started = false;
          for (let step = 0; step <= 26; step += 1) {
            const u = step / 26;
            const wx = -4.65 + u * 9.3;
            const wy =
              (0.18 + r * 0.24) *
              (0.55 +
                0.45 * Math.sin(u * Math.PI * 2.1 + r * 1.1) +
                0.28 * Math.cos(u * Math.PI * 4.4 - r)) *
              gridReveal;
            const p = project({ x: wx, y: Math.max(0, wy), z: zBack });
            if (!p.visible) continue;
            if (!started) {
              ctx.moveTo(p.sx, p.sy);
              started = true;
            } else {
              ctx.lineTo(p.sx, p.sy);
            }
          }
          ctx.strokeStyle = withAlpha(rgbInk, ridgeAlpha * (1 - r * 0.24));
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        // Age-Bracket Floor Terraces (U12, U14, U16, U18) + Minimalist Floor Labels
        const brackets: Array<{ code: 'U12' | 'U14' | 'U16' | 'U18'; i0: number; i1: number }> = [
          { code: 'U12', i0: 0, i1: 1 },
          { code: 'U14', i0: 2, i1: 3 },
          { code: 'U16', i0: 4, i1: 5 },
          { code: 'U18', i0: 6, i1: 7 },
        ];
        const focusedBracket = U12_TO_U18_SEASONS[selectedIndexRef.current]?.bracket;
        for (const br of brackets) {
          const x0 = SEASON_X_START + br.i0 * SEASON_X_STEP - 0.42;
          const x1 = SEASON_X_START + br.i1 * SEASON_X_STEP + 0.42;
          const isCurrentBracket = br.code === focusedBracket && detailTierRef.current >= 1;
          const q = [
            project({ x: x0, y: 0.01, z: -0.35 }),
            project({ x: x1, y: 0.01, z: -0.35 }),
            project({ x: x1, y: 0.01, z: 0.72 }),
            project({ x: x0, y: 0.01, z: 0.72 }),
          ];
          if (q.every((c) => c.visible)) {
            ctx.beginPath();
            ctx.moveTo(q[0].sx, q[0].sy);
            for (let k = 1; k < 4; k += 1) ctx.lineTo(q[k].sx, q[k].sy);
            ctx.closePath();
            ctx.fillStyle = isCurrentBracket
              ? withAlpha(rgbAccent, palette.isSnow ? 0.11 : 0.1)
              : withAlpha(rgbInk, palette.isSnow ? 0.03 : 0.025);
            ctx.fill();
            ctx.strokeStyle = isCurrentBracket
              ? withAlpha(rgbAccent, palette.isSnow ? 0.55 : 0.5)
              : withAlpha(rgbInk, palette.isSnow ? 0.16 : 0.11);
            ctx.lineWidth = isCurrentBracket ? 1.2 : 0.75;
            ctx.stroke();
          }

          // At Tier 2 (Official Rules zoom), draw miniature official gate-rhythm markers on the active terrace
          if (isCurrentBracket && detailTierRef.current === 2) {
            const gateCount = br.code === 'U18' ? 7 : br.code === 'U16' ? 6 : 5;
            for (let g = 0; g < gateCount; g += 1) {
              const gx = x0 + 0.16 + (g / Math.max(1, gateCount - 1)) * (x1 - x0 - 0.32);
              const gz = g % 2 === 0 ? 0.58 : 0.82;
              const gBase = project({ x: gx, y: 0.01, z: gz });
              const gTop = project({ x: gx, y: 0.24, z: gz });
              if (gBase.visible && gTop.visible) {
                ctx.beginPath();
                ctx.moveTo(gBase.sx, gBase.sy);
                ctx.lineTo(gTop.sx, gTop.sy);
                ctx.strokeStyle =
                  g % 2 === 0
                    ? withAlpha(rgbAccent, 0.78)
                    : withAlpha(rgbGold, 0.75);
                ctx.lineWidth = 1.6;
                ctx.stroke();
              }
            }
          }

          // Bracket floor label (Always legible, intentional minimalism)
          const labelPt = project({ x: (x0 + x1) * 0.5, y: 0.02, z: 1.02 });
          if (labelPt.visible) {
            ctx.font = `700 ${Math.round(clamp(10.5 * Math.sqrt(cam.zoom), 10, 15))}px "IBM Plex Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle =
              br.code === 'U18' || isCurrentBracket
                ? withAlpha(rgbAccent, 0.96 * gridReveal)
                : withAlpha(rgbInk, (palette.isSnow ? 0.82 : 0.72) * gridReveal);
            ctx.fillText(br.code === 'U18' ? 'U18 FIS' : br.code, labelPt.sx, labelPt.sy);
          }
        }

        // Translucent Vertical Boundary Plane: DLS Laurentians | FIS U18
        const boundaryX = SEASON_X_START + 5.5 * SEASON_X_STEP;
        const bCorners = [
          project({ x: boundaryX, y: 0, z: -1.15 }),
          project({ x: boundaryX, y: 0, z: 0.95 }),
          project({ x: boundaryX, y: 2.55 * gridReveal, z: 0.95 }),
          project({ x: boundaryX, y: 2.55 * gridReveal, z: -1.15 }),
        ];
        if (bCorners.every((c) => c.visible)) {
          ctx.beginPath();
          ctx.moveTo(bCorners[0].sx, bCorners[0].sy);
          for (let k = 1; k < 4; k += 1) ctx.lineTo(bCorners[k].sx, bCorners[k].sy);
          ctx.closePath();
          ctx.fillStyle = withAlpha(rgbAccent, palette.isSnow ? 0.05 : 0.045);
          ctx.fill();

          ctx.save();
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          ctx.moveTo(bCorners[1].sx, bCorners[1].sy);
          ctx.lineTo(bCorners[2].sx, bCorners[2].sy);
          ctx.strokeStyle = withAlpha(rgbAccent, palette.isSnow ? 0.52 : 0.45);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();

          if (detailTierRef.current >= 1 || !isCompact) {
            const topMid = project({ x: boundaryX, y: 2.66 * gridReveal, z: 0.1 });
            if (topMid.visible) {
              ctx.font = `600 9.5px "IBM Plex Mono", monospace`;
              ctx.textAlign = 'center';
              ctx.fillStyle = withAlpha(rgbAccent, 0.78 * gridReveal);
              ctx.fillText('FIS U18', topMid.sx, topMid.sy);
            }
          }
        }
      }

      // 3. Back Depth Layer: 2004 Birth-Year Cohort Spine (z = -0.78)
      const splineReveal = easeOutCubic((assembly - 0.36) / 0.48);
      if (splineReveal > 0.02) {
        const cohortOpacity =
          (detailTierRef.current >= 1 ? 0.72 : 0.28) * splineReveal;
        const maxCohortIdx = Math.max(1, Math.floor((cohortSpline.length - 1) * splineReveal));
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= maxCohortIdx; i += 1) {
          const p = project(cohortSpline[i]);
          if (!p.visible) continue;
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
        ctx.strokeStyle = withAlpha(rgbGold, cohortOpacity);
        ctx.lineWidth = detailTierRef.current >= 1 ? 1.7 : 1.1;
        ctx.stroke();

        // Bridge cohort across COVID gap to U18 #1
        if (splineReveal > 0.85 && u18CohortPos) {
          const cLast = project(cohortControlPts[cohortControlPts.length - 1]);
          const cEnd = project(u18CohortPos);
          if (cLast.visible && cEnd.visible) {
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(cLast.sx, cLast.sy);
            ctx.lineTo(cEnd.sx, cEnd.sy);
            ctx.strokeStyle = withAlpha(rgbGold, cohortOpacity * 0.85);
            ctx.lineWidth = 1.25;
            ctx.stroke();
            ctx.restore();
          }
        }

        // Cohort small gold nodes
        if (detailTierRef.current >= 1) {
          for (const season of U12_TO_U18_SEASONS) {
            const cPos = cohortWorldPos(season);
            if (!cPos) continue;
            const p = project(cPos);
            const floorP = project({ x: cPos.x, y: 0, z: cPos.z });
            if (!p.visible || !floorP.visible) continue;
            ctx.beginPath();
            ctx.moveTo(floorP.sx, floorP.sy);
            ctx.lineTo(p.sx, p.sy);
            ctx.strokeStyle = withAlpha(rgbGold, 0.16 * splineReveal);
            ctx.lineWidth = 0.8;
            ctx.stroke();

            ctx.fillStyle = withAlpha(rgbGold, 0.85 * splineReveal);
            ctx.fillRect(p.sx - 2.2, p.sy - 2.2, 4.4, 4.4);
          }
        }
      }

      // 4. Volumetric Curtain Under Primary DLS Trajectory (gives unmistakable 3D spatial solidity)
      if (splineReveal > 0.05) {
        const maxDlsIdx = Math.max(1, Math.floor((dlsSpline.length - 1) * splineReveal));
        const topPts: ProjectedPoint[] = [];
        const basePts: ProjectedPoint[] = [];
        for (let i = 0; i <= maxDlsIdx; i += 1) {
          const pt = dlsSpline[i];
          const pTop = project(pt);
          const pBase = project({ x: pt.x, y: 0, z: pt.z });
          if (pTop.visible && pBase.visible) {
            topPts.push(pTop);
            basePts.push(pBase);
          }
        }
        if (topPts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(topPts[0].sx, topPts[0].sy);
          for (let i = 1; i < topPts.length; i += 1) {
            ctx.lineTo(topPts[i].sx, topPts[i].sy);
          }
          for (let i = basePts.length - 1; i >= 0; i -= 1) {
            ctx.lineTo(basePts[i].sx, basePts[i].sy);
          }
          ctx.closePath();
          const curtainGrad = ctx.createLinearGradient(0, originY - height * 0.35, 0, originY + height * 0.25);
          curtainGrad.addColorStop(0, withAlpha(rgbInk, palette.isSnow ? 0.11 : 0.13));
          curtainGrad.addColorStop(1, withAlpha(rgbInk, 0.01));
          ctx.fillStyle = curtainGrad;
          ctx.fill();

          // Primary DLS Spine Line
          ctx.beginPath();
          ctx.moveTo(topPts[0].sx, topPts[0].sy);
          for (let i = 1; i < topPts.length; i += 1) {
            ctx.lineTo(topPts[i].sx, topPts[i].sy);
          }
          ctx.strokeStyle = withAlpha(rgbInk, palette.isSnow ? 0.56 : 0.48);
          ctx.lineWidth = 1.65;
          ctx.stroke();
        }

        // Dashed bridge across 2020-21 COVID chasm to 2021-22 #1 U18
        if (splineReveal > 0.72) {
          const p5 = project(covidBridgePts[0]);
          const p6 = project(covidBridgePts[1]);
          const p7 = project(covidBridgePts[2]);
          if (p5.visible && p6.visible && p7.visible) {
            ctx.save();
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(p5.sx, p5.sy);
            ctx.lineTo(p6.sx, p6.sy);
            ctx.lineTo(p7.sx, p7.sy);
            ctx.strokeStyle = withAlpha(rgbDanger, palette.isSnow ? 0.65 : 0.6);
            ctx.lineWidth = 1.35;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 5. Depth-Sorted 3D Elevation Pillars (Painter's Algorithm per Pillar)
      const pillarOrder = U12_TO_U18_SEASONS.map((season) => {
        const pos = seasonWorldPos(season);
        const centerProj = project({ x: pos.x, y: pos.y * 0.5, z: pos.z });
        return { season, pos, depth: centerProj.depth };
      }).sort((a, b) => a.depth - b.depth);

      const nextHitNodes: HitNode[] = [];

      for (const entry of pillarOrder) {
        const { season, pos } = entry;
        const staggerStart = 0.14 + season.index * 0.055;
        const pillarAnim = easeOutBack((assembly - staggerStart) / 0.44);
        if (pillarAnim <= 0.01) continue;

        const curHeight = pos.y * clamp(pillarAnim, 0, 1.03);
        const isSelected = season.index === selectedIndexRef.current;
        const isHovered = season.index === hoveredIndexRef.current;
        const halfW = season.isYr2Crest ? 0.145 : season.isCovidGap ? 0.12 : 0.105;

        const drawPrism = (h: number) => {
          const b0 = project({ x: pos.x - halfW, y: 0, z: pos.z - halfW });
          const b1 = project({ x: pos.x + halfW, y: 0, z: pos.z - halfW });
          const b2 = project({ x: pos.x + halfW, y: 0, z: pos.z + halfW });
          const b3 = project({ x: pos.x - halfW, y: 0, z: pos.z + halfW });
          const t0 = project({ x: pos.x - halfW, y: h, z: pos.z - halfW });
          const t1 = project({ x: pos.x + halfW, y: h, z: pos.z - halfW });
          const t2 = project({ x: pos.x + halfW, y: h, z: pos.z + halfW });
          const t3 = project({ x: pos.x - halfW, y: h, z: pos.z + halfW });

          const verts = [b0, b1, b2, b3, t0, t1, t2, t3];
          if (!verts.every((v) => v.visible)) return;

          const faces = [
            { pts: [b0, b1, t1, t0], shade: 0.72 },
            { pts: [b1, b2, t2, t1], shade: 0.86 },
            { pts: [b2, b3, t3, t2], shade: 1.0 },
            { pts: [b3, b0, t0, t3], shade: 0.78 },
            { pts: [t0, t1, t2, t3], shade: 1.15 },
          ]
            .map((face) => ({
              ...face,
              avgDepth:
                (face.pts[0].depth +
                  face.pts[1].depth +
                  face.pts[2].depth +
                  face.pts[3].depth) *
                0.25,
            }))
            .sort((a, b) => a.avgDepth - b.avgDepth);

          const baseRgb = season.isCovidGap
            ? rgbDanger
            : season.isYr2Crest
            ? rgbAccent
            : rgbInk;

          for (const face of faces) {
            ctx.beginPath();
            ctx.moveTo(face.pts[0].sx, face.pts[0].sy);
            ctx.lineTo(face.pts[1].sx, face.pts[1].sy);
            ctx.lineTo(face.pts[2].sx, face.pts[2].sy);
            ctx.lineTo(face.pts[3].sx, face.pts[3].sy);
            ctx.closePath();

            if (season.isCovidGap) {
              ctx.fillStyle = withAlpha(baseRgb, isSelected ? 0.16 : 0.08);
              ctx.fill();
              ctx.save();
              ctx.setLineDash([3, 3]);
              ctx.strokeStyle = withAlpha(baseRgb, isSelected || isHovered ? 0.92 : 0.58);
              ctx.lineWidth = isSelected ? 1.4 : 1;
              ctx.stroke();
              ctx.restore();
            } else {
              const fillAlpha = season.isYr2Crest
                ? (isSelected ? 0.42 : isHovered ? 0.34 : 0.24) * face.shade
                : (isSelected ? 0.26 : isHovered ? 0.2 : 0.12) * face.shade;
              ctx.fillStyle = withAlpha(baseRgb, clamp(fillAlpha, 0.05, 0.65));
              ctx.fill();

              const strokeAlpha = season.isYr2Crest
                ? isSelected || isHovered
                  ? 0.95
                  : 0.62
                : isSelected || isHovered
                ? 0.85
                : palette.isSnow
                ? 0.36
                : 0.28;
              ctx.strokeStyle = withAlpha(baseRgb, strokeAlpha);
              ctx.lineWidth = isSelected ? 1.4 : 0.9;
              ctx.stroke();
            }
          }
        };

        drawPrism(curHeight);

        // Apex Swiss Timing Beacon & Interactive Hit Node
        const apex = project({ x: pos.x, y: curHeight, z: pos.z });
        if (apex.visible) {
          const hitR = clamp(18 * Math.sqrt(cam.zoom), 16, 30);
          nextHitNodes.push({
            seasonIndex: season.index,
            sx: apex.sx,
            sy: apex.sy,
            radius: hitR,
            depth: apex.depth,
          });

          // Soft beacon halo on crests & selected season
          if (season.isYr2Crest || isSelected || isHovered) {
            const pulse = reducedMotionRef.current
              ? 1
              : 1 + Math.sin(now * 0.0032 + season.index) * 0.14;
            const ringR = (isSelected ? 13 : season.isYr2Crest ? 8.5 : 7) * pulse;
            ctx.beginPath();
            ctx.arc(apex.sx, apex.sy, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = withAlpha(
              season.isCovidGap ? rgbDanger : rgbAccent,
              isSelected ? 0.82 : 0.42
            );
            ctx.lineWidth = isSelected ? 1.5 : 1;
            ctx.stroke();
          }

          // Crisp diamond/square marker
          const sz = isSelected ? 5.2 : season.isYr2Crest ? 4.2 : 3.0;
          ctx.fillStyle = season.isCovidGap
            ? withAlpha(rgbDanger, 0.95)
            : season.isYr2Crest
            ? withAlpha(rgbAccent, 1)
            : withAlpha(rgbInk, isSelected ? 1 : 0.82);
          ctx.fillRect(apex.sx - sz, apex.sy - sz, sz * 2, sz * 2);

          // INTENTIONAL MINIMALISM LABELING:
          // Tier 0 (Overview): Show ONLY the 4 iconic Yr-2 crest numbers (#4, #3, #2, #1) & COVID 0 + hovered/selected
          // Tier 1+ (Zoomed in): Show ALL season ranks + season codes cleanly
          const showNum =
            detailTierRef.current >= 1 ||
            season.isYr2Crest ||
            season.isCovidGap ||
            isSelected ||
            isHovered;

          if (showNum && assembly > 0.72) {
            const labelAlpha = clamp((assembly - 0.72) / 0.25, 0, 1);
            const rankStr = season.isCovidGap
              ? '0'
              : `#${season.overallRank}`;
            const fontSize = Math.round(
              clamp(
                (season.isYr2Crest || isSelected ? 13 : 11) * Math.pow(cam.zoom, 0.25),
                11,
                16
              )
            );
            ctx.font = `700 ${fontSize}px "IBM Plex Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';

            const labelY = apex.sy - (isSelected ? 16 : 11);
            ctx.fillStyle = season.isCovidGap
              ? withAlpha(rgbDanger, 0.95 * labelAlpha)
              : season.isYr2Crest || isSelected
              ? withAlpha(rgbAccent, 0.98 * labelAlpha)
              : withAlpha(rgbInk, 0.84 * labelAlpha);
            ctx.fillText(rankStr, apex.sx, labelY);

            // Secondary season micro-tag only when zoomed in (Tier 1+) or hovered/selected
            if (detailTierRef.current >= 1 || isSelected || isHovered) {
              ctx.font = `500 9.5px "IBM Plex Mono", monospace`;
              ctx.fillStyle = withAlpha(rgbFaint, 0.9 * labelAlpha);
              ctx.fillText(season.seasonShort, apex.sx, labelY - fontSize - 1);
            }
          }
        }
      }

      hitNodesRef.current = nextHitNodes;

      // 6. Luminous Second-Year Crest Envelope Ribbon (#4 -> #3 -> #2 -> #1)
      const crestReveal = easeOutCubic((assembly - 0.45) / 0.48);
      if (crestReveal > 0.02) {
        const maxCrestIdx = Math.max(1, Math.floor((crestSpline.length - 1) * crestReveal));
        ctx.beginPath();
        let started = false;
        const projCrest: ProjectedPoint[] = [];
        for (let i = 0; i <= maxCrestIdx; i += 1) {
          const p = project(crestSpline[i]);
          if (!p.visible) continue;
          projCrest.push(p);
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
        // Soft glow pass
        ctx.strokeStyle = withAlpha(rgbAccent, palette.isSnow ? 0.24 : 0.34);
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Crisp core spline
        ctx.strokeStyle = withAlpha(rgbAccent, 0.98);
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // Subtle traveling telemetry pulse along crest ribbon
        if (!reducedMotionRef.current && projCrest.length > 4 && assembly >= 0.98) {
          const pulseT = (now * 0.00028) % 1;
          const pulseIdx = Math.min(
            projCrest.length - 1,
            Math.floor(pulseT * (projCrest.length - 1))
          );
          const pulsePt = projCrest[pulseIdx];
          ctx.beginPath();
          ctx.arc(pulsePt.sx, pulsePt.sy, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = palette.isSnow ? withAlpha(rgbAccent, 0.95) : withAlpha(rgbInk, 0.95);
          ctx.fill();
        }
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [syncZoomIndicator]);

  // Hit-testing helper in canvas coordinates
  const findHitSeason = useCallback((clientX: number, clientY: number): number | null => {
    const canvas = canvasRef.current;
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

  // Desktop / Mouse Pointer Handlers (360° orbit + Shift/Right vertical pan + node click)
  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return; // Handled by dedicated touch gesture controller
    if (e.button !== 0 && e.button !== 2) return;
    userEngagedCamRef.current = true;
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
    const canvas = canvasRef.current;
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
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
      drag.moved = true;
    }

    if (drag.mode === 'pan') {
      targetCamRef.current.panX = clamp(targetCamRef.current.panX + dx * 0.008, -2.5, 2.5);
      targetCamRef.current.panY = clamp(targetCamRef.current.panY - dy * 0.008, -1.6, 1.6);
    } else {
      targetCamRef.current.yaw += dx * 0.0085;
      targetCamRef.current.pitch = clamp(
        targetCamRef.current.pitch + dy * 0.0068,
        -0.38,
        1.08
      );
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const drag = dragStateRef.current;
    const wasTap = drag.active && !drag.moved;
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
        // Clicking a pillar smoothly focuses & zooms into Telemetry if currently at Overview
        const targetZoom = detailTierRef.current === 0 ? 1.72 : undefined;
        focusSeason(hit, targetZoom);
      }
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

  // Mobile Touch Gesture Controller (360° orbit + 2-finger pinch zoom + scroll-safe vertical pass-through)
  const handleTouchStart = (e: TouchEvent<HTMLCanvasElement>) => {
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
      userEngagedCamRef.current = true;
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
      targetCamRef.current.zoom = clamp(g.startZoom * ratio, ZOOM_MIN, ZOOM_MAX);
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

      if (Math.hypot(totalDx, totalDy) > 6) {
        g.moved = true;
      }

      if (g.mode === 'single-pending' && Math.hypot(totalDx, totalDy) > 8) {
        if (Math.abs(totalDx) >= Math.abs(totalDy) * 0.85) {
          g.mode = 'single-orbit';
          userEngagedCamRef.current = true;
          setAutoOrbit(false);
        } else {
          // Let native vertical page scroll carry the user cleanly past the section
          g.mode = 'single-scroll';
        }
      }

      if (g.mode === 'single-orbit') {
        targetCamRef.current.yaw += dx * 0.011;
        targetCamRef.current.pitch = clamp(
          targetCamRef.current.pitch + dy * 0.0085,
          -0.38,
          1.08
        );
      }
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLCanvasElement>) => {
    const g = touchGestureRef.current;
    if (!g.moved && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const hit = findHitSeason(t.clientX, t.clientY);
      if (hit !== null) {
        const targetZoom = detailTierRef.current === 0 ? 1.72 : undefined;
        focusSeason(hit, targetZoom);
      }
    }
    if (e.touches.length === 0) {
      g.mode = 'none';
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

        {/* Full-Bleed Centered 3D Canvas Viewport */}
        <div className="u18-prog-viewport">
          <canvas
            ref={canvasRef}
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

          {/* Subtle Assembly Loading Cue (fades out cleanly once 3D columns rise) */}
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

          {/* Progressive Detail HUD Panel (Reveals smoothly at Tier 1 Telemetry & expands at Tier 2 Official Rules) */}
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

                {/* Compact Season Benchmark Recap below Official Rules */}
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

                {/* Tier 1 Core Metrics Grid */}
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

                {/* Tier 1 Competitive Context: Against Who, Best Benchmark & Regulation Note */}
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

        {/* Bottom Architectural Control Bar (Zoom Tiers, Season Scrubber, 360° & Vertical Lift) */}
        <div className="u18-prog-dock">
          {/* Season Selector Strip */}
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
                  onClick={() => focusSeason(s.index, detailTier === 0 ? 1.72 : undefined)}
                >
                  <span className="u18-chip-bracket">{s.bracket}</span>
                  <span className="u18-chip-yr">{s.seasonShort}</span>
                </button>
              );
            })}
          </div>

          {/* Progressive Detail Depth Tiers + Camera Controls */}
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
                  userEngagedCamRef.current = true;
                  setAutoOrbit((prev) => !prev);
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

      {/* Accessible SEO & Screen-Reader Semantic Ledger (Zero visual clutter) */}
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
