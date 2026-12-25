import type { HighResAlpineTerrain } from './u12ToU18MountainTerrain';

export interface WebGLRenderUniforms {
  width: number;
  height: number;
  dpr: number;
  cosY: number;
  sinY: number;
  cosP: number;
  sinP: number;
  cosR: number;
  sinR: number;
  panX: number;
  panY: number;
  camLiftY: number;
  fovDist: number;
  kScale: number;
  originX: number;
  originY: number;
  terrainGrow: number;
  dofStrength: number;
  selectedIndex: number;
  hoveredIndex: number;
  isSnow: boolean;
  bgRgb: [number, number, number];
  surfaceRgb: [number, number, number];
  inkRgb: [number, number, number];
  accentRgb: [number, number, number];
  dangerRgb: [number, number, number];
}

const QUAD_VERTEX_SHADER = `
precision highp float;
attribute vec2 aQuad;
varying vec2 vUv;
void main() {
  vUv = aQuad * 0.5 + 0.5;
  gl_Position = vec4(aQuad, 0.0, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;

uniform float uIsSnow;
uniform vec3 uBgColor;
uniform vec3 uSurfaceColor;
uniform vec3 uAccentColor;

void main() {
  vec3 sky;
  if (uIsSnow > 0.5) {
    // Crisp high-altitude Swiss alpine winter morning sky
    vec3 zenith = vec3(0.76, 0.845, 0.935);
    vec3 midSky = vec3(0.875, 0.918, 0.962);
    vec3 horizon = mix(uBgColor, vec3(0.955, 0.968, 0.985), 0.72);
    float h = clamp(vUv.y, 0.0, 1.0);
    sky = mix(horizon, midSky, smoothstep(0.18, 0.62, h));
    sky = mix(sky, zenith, smoothstep(0.55, 1.0, h));
    // Soft winter sunlight atmospheric glow toward upper-left sun azimuth
    float sunGlow = exp(-length((vUv - vec2(0.18, 0.84)) * vec2(1.15, 1.6)) * 2.1);
    sky += vec3(1.0, 0.96, 0.89) * sunGlow * 0.14;
  } else {
    // Dramatic obsidian alpine blue-hour sky with subtle glacial indigo horizon mist
    vec3 zenith = mix(uBgColor, vec3(0.025, 0.036, 0.062), 0.75);
    vec3 midSky = vec3(0.055, 0.082, 0.128);
    vec3 horizon = vec3(0.115, 0.155, 0.218);
    float h = clamp(vUv.y, 0.0, 1.0);
    sky = mix(horizon, midSky, smoothstep(0.24, 0.66, h));
    sky = mix(sky, zenith, smoothstep(0.58, 0.98, h));
    // Subtle crisp sunrise horizon glow toward upper-left sun direction (matches sunDir!)
    float dawn = exp(-length((vUv - vec2(0.16, 0.68)) * vec2(0.95, 1.65)) * 2.3);
    sky += mix(vec3(0.32, 0.44, 0.62), uAccentColor, 0.28) * dawn * 0.2;
  }
  // Alpha = 0.0 signals sky pixels to Pass-2 DOF compositor
  gl_FragColor = vec4(sky, 0.0);
}
`;

const TERRAIN_VERTEX_SHADER = `
precision highp float;

attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec4 aMeta;  // x: cavity, y: heroFocus, z: crestGlow, w: peakTag
attribute vec2 aLight; // x: sunVis (ray-marched cast shadow), y: multi-scale AO

uniform vec2 uCosSinY;
uniform vec2 uCosSinP;
uniform vec2 uCosSinR;
uniform vec3 uPanLift;    // x: panX, y: panY, z: camLiftY
uniform vec2 uFovK;       // x: fovDist, y: kScale (fovDist * baseScale * zoom)
uniform vec2 uOrigin;     // x: originX, y: originY
uniform vec2 uResolution; // x: width, y: height
uniform float uTerrainGrow;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vMeta;
varying vec2 vLight;
varying float vCamDist;

void main() {
  vec3 worldP = vec3(aPos.x, aPos.y * uTerrainGrow, aPos.z);
  vWorldPos = worldP;

  vec3 scaledN = normalize(vec3(aNormal.x * uTerrainGrow, max(0.08, aNormal.y), aNormal.z * uTerrainGrow));
  vNormal = scaledN;
  vMeta = aMeta;
  vLight = aLight;

  float tx = worldP.x + uPanLift.x;
  float ty = worldP.y - uPanLift.z + uPanLift.y;
  float tz = worldP.z;

  // 360-degree Yaw rotation around Y
  float rx = tx * uCosSinY.x - tz * uCosSinY.y;
  float rz1 = tx * uCosSinY.y + tz * uCosSinY.x;

  // Pitch rotation around X
  float ry = ty * uCosSinP.x - rz1 * uCosSinP.y;
  float rz = ty * uCosSinP.y + rz1 * uCosSinP.x;

  float zCam = uFovK.x - rz;
  vCamDist = zCam;

  float K = uFovK.y;
  float w = max(1.0, uResolution.x);
  float h = max(1.0, uResolution.y);

  // Exact match to 2D HUD screen projection + bird banking roll
  float rotX = rx * uCosSinR.x + ry * uCosSinR.y;
  float rotY = rx * uCosSinR.y - ry * uCosSinR.x;

  float clipX = (2.0 * uOrigin.x / w - 1.0) * zCam + (2.0 * K / w) * rotX;
  float clipY = (1.0 - 2.0 * uOrigin.y / h) * zCam - (2.0 * K / h) * rotY;

  float zNear = 0.8;
  float zFar = 78.0;
  float clipZ = ((zFar + zNear) * zCam - 2.0 * zFar * zNear) / (zFar - zNear);

  gl_Position = vec4(clipX, clipY, clipZ, zCam);
}
`;

const TERRAIN_FRAGMENT_SHADER = `
precision highp float;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vMeta;
varying vec2 vLight;
varying float vCamDist;

uniform float uIsSnow;
uniform float uSelectedIdx;
uniform float uHoveredIdx;
uniform float uDofStrength;
uniform vec3 uBgColor;
uniform vec3 uSurfaceColor;
uniform vec3 uInkColor;
uniform vec3 uAccentColor;
uniform vec3 uDangerColor;

// Fast procedural 2D hash & analytical quintic value noise: returns vec3(value, d/dx, d/dy) in ONE lookup!
float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec3 vnoiseD(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);

  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));

  float k0 = a;
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;

  float val = k0 + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
  vec2 grad = du * vec2(k1 + k3 * u.y, k2 + k3 * u.x);
  return vec3(val, grad);
}

// 2-octave analytical ridged multifractal: returns vec3(value, d/dx, d/dy)
vec3 ridgedD2(vec2 p) {
  vec3 n1 = vnoiseD(p);
  float s1 = n1.x * 2.0 - 1.0;
  float t1 = 1.0 - abs(s1);
  float r1 = t1 * t1;
  vec2 dr1 = -4.0 * t1 * sign(s1) * n1.yz;

  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  mat2 rotT = mat2(0.80, 0.60, -0.60, 0.80);
  vec2 p2 = rot * p * 2.13 + vec2(7.3, 15.2);
  vec3 n2 = vnoiseD(p2);
  float s2 = n2.x * 2.0 - 1.0;
  float t2 = 1.0 - abs(s2);
  float r2 = t2 * t2;
  vec2 dr2 = (rotT * (-4.0 * t2 * sign(s2) * n2.yz)) * 2.13;

  return vec3(r1 * 0.66 + r2 * 0.34, dr1 * 0.66 + dr2 * 0.34);
}

void main() {
  vec3 baseN = normalize(vNormal);
  float cavity = vMeta.x;
  float heroFocus = vMeta.y;
  float crestGlow = vMeta.z;
  float peakTag = vMeta.w;
  float sunVis = clamp(vLight.x, 0.0, 1.0);
  float vertAo = clamp(vLight.y, 0.35, 1.0);

  vec3 wp3 = vWorldPos;
  vec2 wp = wp3.xz;

  // 7 total analytical noise lookups per pixel (down from 63!) -> crisp geological strata, crags & snow chutes at 60fps
  vec3 macroN = vnoiseD(wp * 0.92 + vec2(3.2, -5.1));
  vec3 midCrag = ridgedD2(wp * 3.1 + vec2(wp3.y * 1.15, -wp3.y * 0.85));
  vec3 snowDrift = vnoiseD(wp * 5.4 + vec2(2.4, -3.1));

  // Downhill tangent basis for organic forked alpine snow couloirs & rock ribs flowing downhill!
  vec2 horizN = baseN.xz;
  float hLen = length(horizN);
  vec2 downDir = hLen > 0.01 ? horizN / hLen : vec2(0.0, 1.0);
  vec2 acrossDir = vec2(-downDir.y, downDir.x);
  vec2 chuteUv = vec2(
    dot(wp, acrossDir) * 3.1 + macroN.x * 2.25 + midCrag.x * 0.65,
    dot(wp, downDir) * 1.15 - wp3.y * 0.58 + macroN.y * 0.25
  );
  vec3 chuteD = ridgedD2(chuteUv);

  // Analytical tilted sedimentary granite strata
  float strataPhase = wp3.y * 17.5 + macroN.x * 4.8 + wp.x * 0.85 - wp.y * 0.65;
  float strata = sin(strataPhase) * 0.5 + 0.5;
  float dStrata = cos(strataPhase) * 0.5;

  float slopeRaw = 1.0 - clamp(baseN.y, 0.0, 1.0);
  float altNorm = clamp(wp3.y / 2.28, 0.0, 1.5);

  // =========================================================================
  // PHYSICALLY AUTHENTIC ALPINE SNOW ACCUMULATION (ZERO COW-PRINT BLOBS!)
  // =========================================================================
  float snowline = 0.115 + (macroN.x - 0.5) * 0.12 - cavity * 0.22;
  float altRamp = smoothstep(snowline, snowline + 0.23, altNorm);

  float slopeLimit = 0.45 + altNorm * 0.15 + cavity * 0.28 + (chuteD.x - 0.5) * 0.15;
  float slopeHold = smoothstep(slopeLimit + 0.14, slopeLimit - 0.14, slopeRaw);

  float gullyTrapping =
    smoothstep(0.04, 0.38, cavity + (chuteD.x - 0.5) * 0.34) *
    smoothstep(0.72, 0.30, slopeRaw) *
    smoothstep(0.10, 0.28, altNorm);

  float summitGlacier = smoothstep(0.42, 0.90, altNorm) * smoothstep(0.66, 0.28, slopeRaw);

  float ledgeSnow =
    smoothstep(0.62, 0.88, strata) *
    smoothstep(0.22, 0.54, altNorm) *
    smoothstep(0.66, 0.35, slopeRaw) *
    0.70;

  float rawSnow = max(
    max(altRamp * slopeHold, gullyTrapping * 0.94),
    max(summitGlacier * 0.94, ledgeSnow)
  );

  float edgeDetail = (midCrag.x - 0.46) * 0.24 + (chuteD.x - 0.48) * 0.16 + (snowDrift.x - 0.5) * 0.10;
  float snowMask = smoothstep(0.25, 0.63, rawSnow + edgeDetail);
  float valleyFrost = smoothstep(0.05, 0.20, altNorm);
  snowMask *= mix(0.16, 1.0, valleyFrost);

  // =========================================================================
  // EXACT ANALYTICAL MICRO-NORMAL PERTURBATION (RAZOR-SHARP AT ANY ZOOM!)
  // =========================================================================
  vec2 chuteGradXZ = acrossDir * (chuteD.y * 3.1) + downDir * (chuteD.z * 1.15);
  vec3 rockGrad = vec3(
    midCrag.y * 0.42 + chuteGradXZ.x * 0.18 + dStrata * 0.55,
    dStrata * 2.25,
    midCrag.z * 0.42 + chuteGradXZ.y * 0.18 - dStrata * 0.45
  );
  vec3 snowGrad = vec3(snowDrift.y * 0.48 + chuteGradXZ.x * 0.06, 0.0, snowDrift.z * 0.48 + chuteGradXZ.y * 0.06);

  vec3 rockBump = rockGrad - baseN * dot(rockGrad, baseN);
  vec3 snowBump = snowGrad - baseN * dot(snowGrad, baseN);
  float distFade = 1.0 - smoothstep(14.0, 38.0, vCamDist) * 0.65;
  vec3 N = normalize(
    baseN -
    rockBump * (0.145 * (1.0 - snowMask * 0.82) * distFade) -
    snowBump * (0.045 * snowMask * distFade)
  );

  // =========================================================================
  // PHOTOGRAPHIC ALPINE LIGHTING: GOLDEN SUN + CAST SHADOWS + GLACIAL SKY
  // =========================================================================
  vec3 sunDir = normalize(vec3(-0.64, 0.52, 0.44));
  vec3 skyFillDir = normalize(vec3(0.58, 0.52, -0.62));
  vec3 viewDir = normalize(vec3(0.0, 0.34, 1.0));
  vec3 halfVec = normalize(sunDir + viewDir);

  float rawNdotL = dot(N, sunDir);
  float directSun = max(0.0, rawNdotL);
  float litSun = directSun * mix(0.14, 1.0, sunVis);
  float snowWrap = smoothstep(-0.20, 0.86, rawNdotL) * mix(0.22, 1.0, sunVis);
  float skyBounce = max(0.0, dot(N, skyFillDir));
  float upHemisphere = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);

  float ao = clamp(vertAo * mix(0.84, 1.04, midCrag.x) - max(0.0, cavity) * 0.14, 0.34, 1.0);

  float sparkleCell = hash21(floor(wp * 46.0 + wp3.y * 22.0));
  float sparkle = smoothstep(0.82, 0.99, sparkleCell);
  float specBase = pow(max(0.0, dot(N, halfVec)), 42.0);
  float snowSpec = (specBase * 0.24 + specBase * sparkle * 0.58) * snowMask * litSun;
  float grazingRim = pow(1.0 - max(0.0, dot(N, viewDir)), 3.4) * smoothstep(0.22, 0.85, altNorm);

  float isCovid = step(peakTag, -1.5);
  float isSelected = step(abs(peakTag - uSelectedIdx), 0.35) * step(-0.5, peakTag);
  float isHovered = step(abs(peakTag - uHoveredIdx), 0.35) * step(-0.5, peakTag);

  vec3 col;

  if (uIsSnow > 0.5) {
    // HIGH-GLARE SNOW LIGHT MODE: SWISS ALPS DAYLIGHT PHOTOGRAPHY
    vec3 rockDark = vec3(0.13, 0.16, 0.21);
    vec3 rockMid = vec3(0.27, 0.31, 0.37);
    vec3 rockLight = vec3(0.45, 0.48, 0.53);
    vec3 rockAlbedo = mix(rockDark, rockMid, strata * 0.58 + macroN.x * 0.42);
    rockAlbedo = mix(rockAlbedo, rockLight, midCrag.x * 0.46);

    vec3 rockShaded = rockAlbedo * (0.34 + litSun * 0.88) * ao;
    rockShaded += vec3(0.18, 0.24, 0.33) * (skyBounce * 0.34 + upHemisphere * 0.16) * ao;

    vec3 snowShadow = vec3(0.55, 0.67, 0.83);
    vec3 snowAmbient = vec3(0.76, 0.84, 0.93);
    vec3 snowLit = vec3(0.995, 0.996, 1.0);
    vec3 snowShaded = mix(snowShadow, snowAmbient, clamp(upHemisphere * 0.55 + skyBounce * 0.35, 0.0, 1.0));
    snowShaded = mix(snowShaded, snowLit, snowWrap);
    snowShaded *= mix(0.86, 1.02, ao);
    snowShaded += vec3(1.0, 0.98, 0.95) * snowSpec * 0.55;

    col = mix(rockShaded, snowShaded, snowMask);

    float alpenSun = smoothstep(0.18, 0.86, litSun);
    float alpenMask = crestGlow * snowMask * alpenSun;
    col = mix(col, vec3(1.0, 0.84, 0.72), alpenMask * 0.30);

    col = mix(col, mix(col, vec3(1.0, 0.95, 0.90), 0.22), (isSelected * 0.28 + isHovered * 0.16) * heroFocus * alpenSun);
    col = mix(col, mix(col, uDangerColor, 0.24), isCovid * (1.0 - snowMask) * 0.42);

    float valleyMist = exp(-max(0.0, wp3.y - 0.04) * 1.85) * smoothstep(1.2, 6.2, abs(wp3.z) + abs(wp3.x) * 0.15);
    float depthHaze = smoothstep(13.5, 42.0, vCamDist) * (1.0 - heroFocus * 0.78);
    vec3 mistCol = vec3(0.91, 0.945, 0.98);
    col = mix(col, mistCol, clamp(valleyMist * 0.38, 0.0, 0.46));
    col = mix(col, vec3(0.85, 0.90, 0.96), clamp(depthHaze * 0.54, 0.0, 0.58));
  } else {
    // OBSIDIAN DARK MODE: DRAMATIC GOLDEN-HOUR / TWILIGHT HIGH-ALPINE ALPS
    vec3 rockCrevice = vec3(0.045, 0.058, 0.082);
    vec3 rockSlate = vec3(0.125, 0.152, 0.195);
    vec3 rockGraniteEdge = vec3(0.245, 0.268, 0.305);
    vec3 rockAlbedo = mix(rockCrevice, rockSlate, strata * 0.55 + macroN.x * 0.45);
    rockAlbedo = mix(rockAlbedo, rockGraniteEdge, midCrag.x * 0.48);

    vec3 rockShaded = rockAlbedo * (0.28 + litSun * 1.28) * ao;
    rockShaded += vec3(0.055, 0.088, 0.145) * (skyBounce * 0.55 + upHemisphere * 0.28) * ao;

    vec3 snowDeepShadow = vec3(0.15, 0.225, 0.355);
    vec3 snowMidShade = vec3(0.42, 0.515, 0.645);
    vec3 snowSunlit = vec3(0.96, 0.972, 0.99);
    vec3 snowShaded = mix(snowDeepShadow, snowMidShade, clamp(upHemisphere * 0.48 + skyBounce * 0.42, 0.0, 1.0));
    snowShaded = mix(snowShaded, snowSunlit, snowWrap);
    snowShaded *= mix(0.76, 1.03, ao);
    snowShaded += vec3(1.0, 0.93, 0.84) * (snowSpec * 0.78 + litSun * snowMask * 0.045);
    snowShaded += vec3(0.55, 0.72, 0.92) * grazingRim * 0.20 * (1.0 - snowWrap * 0.5);

    col = mix(rockShaded, snowShaded, snowMask);

    // Delicate rose-gold alpenglow kissing ONLY sunlit upper snow edges of Yr-2 peaks (#4, #3, #2, #1)
    float alpenSun = smoothstep(0.14, 0.85, litSun);
    float alpenMask = crestGlow * snowMask * alpenSun;
    vec3 alpenglow = mix(vec3(1.0, 0.78, 0.58), uAccentColor, 0.34);
    col = mix(col, alpenglow, alpenMask * 0.34);
    col += vec3(1.0, 0.74, 0.50) * (grazingRim * crestGlow * alpenSun * 0.12);

    float focusLift = (isSelected * 0.16 + isHovered * 0.09) * heroFocus * (0.4 + 0.6 * alpenSun);
    col *= 1.0 + focusLift;

    col = mix(col, mix(col, uDangerColor * 0.65, 0.26), isCovid * (1.0 - snowMask) * 0.48);

    float bgDim = mix(0.74, 1.0, heroFocus);
    col *= mix(1.0, bgDim, clamp(uDofStrength * 0.42 + 0.14, 0.0, 0.65));

    float valleyMist = exp(-max(0.0, wp3.y - 0.04) * 1.78) * smoothstep(1.1, 6.2, abs(wp3.z) + abs(wp3.x) * 0.16);
    float depthHaze = smoothstep(13.5, 42.0, vCamDist) * (1.0 - heroFocus * 0.80);
    vec3 twilightMist = vec3(0.095, 0.135, 0.205);
    vec3 farHorizonHaze = vec3(0.075, 0.108, 0.168);
    col = mix(col, twilightMist, clamp(valleyMist * 0.44, 0.0, 0.54));
    col = mix(col, farHorizonHaze, clamp(depthHaze * 0.56, 0.0, 0.60));
  }

  col = col / (vec3(1.0) + col * 0.14) * 1.12;

  float focusAlpha = clamp(0.05 + heroFocus * 0.95, 0.05, 1.0);
  gl_FragColor = vec4(col, focusAlpha);
}
`;

const DOF_FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uSceneTex;
uniform vec2 uTexelSize;
uniform float uDofStrength;
uniform float uIsSnow;
uniform vec3 uBgColor;

void main() {
  vec4 center = texture2D(uSceneTex, vUv);

  float heroFocus = clamp((center.a - 0.05) / 0.95, 0.0, 1.0);
  float coc = (1.0 - heroFocus) * uDofStrength;

  vec3 accum = center.rgb;
  float totalW = 1.0;

  if (coc > 0.22 && center.a > 0.01) {
    // 8-tap golden-angle optical telephoto bokeh (fast & silky with zero foreground halo bleed!)
    vec2 taps[8];
    taps[0] = vec2( 1.000,  0.000);
    taps[1] = vec2( 0.000,  1.000);
    taps[2] = vec2(-1.000,  0.000);
    taps[3] = vec2( 0.000, -1.000);
    taps[4] = vec2( 0.440,  0.440);
    taps[5] = vec2(-0.440,  0.440);
    taps[6] = vec2(-0.440, -0.440);
    taps[7] = vec2( 0.440, -0.440);

    vec2 radius = uTexelSize * coc;
    for (int i = 0; i < 8; i++) {
      vec2 sampleUv = clamp(vUv + taps[i] * radius, vec2(0.001), vec2(0.999));
      vec4 s = texture2D(uSceneTex, sampleUv);
      float sFocus = clamp((s.a - 0.05) / 0.95, 0.0, 1.0);
      float blurWeight = (1.0 - smoothstep(0.62, 0.92, sFocus)) * (i < 4 ? 0.68 : 1.0);
      accum += s.rgb * blurWeight;
      totalW += blurWeight;
    }
  }

  vec3 finalCol = accum / totalW;

  float bottomFade = smoothstep(0.0, 0.14, vUv.y);
  finalCol = mix(uBgColor, finalCol, mix(0.16, 1.0, bottomFade));

  float topEdge = smoothstep(1.0, 0.92, vUv.y);
  finalCol = mix(mix(uBgColor, finalCol, uIsSnow > 0.5 ? 0.85 : 0.72), finalCol, topEdge);

  gl_FragColor = vec4(finalCol, 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export class AlpineWebGLRenderer {
  private gl: WebGLRenderingContext;
  private skyProg: WebGLProgram;
  private terrainProg: WebGLProgram;
  private dofProg: WebGLProgram;
  private vbo: WebGLBuffer;
  private ibo: WebGLBuffer;
  private quadVbo: WebGLBuffer;
  private indexCount: number;

  // Offscreen FBO resources for Pass-2 Optical Depth-of-Field
  private fbo: WebGLFramebuffer | null = null;
  private fboTex: WebGLTexture | null = null;
  private depthRb: WebGLRenderbuffer | null = null;
  private fboW = 0;
  private fboH = 0;

  // Cached attribute & uniform locations
  private aSkyQuadLoc: number;
  private sUniforms: Record<string, WebGLUniformLocation | null>;
  private aPosLoc: number;
  private aNormalLoc: number;
  private aMetaLoc: number;
  private aLightLoc: number;
  private tUniforms: Record<string, WebGLUniformLocation | null>;
  private aQuadLoc: number;
  private dUniforms: Record<string, WebGLUniformLocation | null>;

  private constructor(
    gl: WebGLRenderingContext,
    skyProg: WebGLProgram,
    terrainProg: WebGLProgram,
    dofProg: WebGLProgram,
    vbo: WebGLBuffer,
    ibo: WebGLBuffer,
    quadVbo: WebGLBuffer,
    indexCount: number
  ) {
    this.gl = gl;
    this.skyProg = skyProg;
    this.terrainProg = terrainProg;
    this.dofProg = dofProg;
    this.vbo = vbo;
    this.ibo = ibo;
    this.quadVbo = quadVbo;
    this.indexCount = indexCount;

    this.aSkyQuadLoc = gl.getAttribLocation(skyProg, 'aQuad');
    this.sUniforms = {
      uIsSnow: gl.getUniformLocation(skyProg, 'uIsSnow'),
      uBgColor: gl.getUniformLocation(skyProg, 'uBgColor'),
      uSurfaceColor: gl.getUniformLocation(skyProg, 'uSurfaceColor'),
      uAccentColor: gl.getUniformLocation(skyProg, 'uAccentColor'),
    };

    this.aPosLoc = gl.getAttribLocation(terrainProg, 'aPos');
    this.aNormalLoc = gl.getAttribLocation(terrainProg, 'aNormal');
    this.aMetaLoc = gl.getAttribLocation(terrainProg, 'aMeta');
    this.aLightLoc = gl.getAttribLocation(terrainProg, 'aLight');
    this.tUniforms = {
      uCosSinY: gl.getUniformLocation(terrainProg, 'uCosSinY'),
      uCosSinP: gl.getUniformLocation(terrainProg, 'uCosSinP'),
      uCosSinR: gl.getUniformLocation(terrainProg, 'uCosSinR'),
      uPanLift: gl.getUniformLocation(terrainProg, 'uPanLift'),
      uFovK: gl.getUniformLocation(terrainProg, 'uFovK'),
      uOrigin: gl.getUniformLocation(terrainProg, 'uOrigin'),
      uResolution: gl.getUniformLocation(terrainProg, 'uResolution'),
      uTerrainGrow: gl.getUniformLocation(terrainProg, 'uTerrainGrow'),
      uIsSnow: gl.getUniformLocation(terrainProg, 'uIsSnow'),
      uSelectedIdx: gl.getUniformLocation(terrainProg, 'uSelectedIdx'),
      uHoveredIdx: gl.getUniformLocation(terrainProg, 'uHoveredIdx'),
      uDofStrength: gl.getUniformLocation(terrainProg, 'uDofStrength'),
      uBgColor: gl.getUniformLocation(terrainProg, 'uBgColor'),
      uSurfaceColor: gl.getUniformLocation(terrainProg, 'uSurfaceColor'),
      uInkColor: gl.getUniformLocation(terrainProg, 'uInkColor'),
      uAccentColor: gl.getUniformLocation(terrainProg, 'uAccentColor'),
      uDangerColor: gl.getUniformLocation(terrainProg, 'uDangerColor'),
    };

    this.aQuadLoc = gl.getAttribLocation(dofProg, 'aQuad');
    this.dUniforms = {
      uSceneTex: gl.getUniformLocation(dofProg, 'uSceneTex'),
      uTexelSize: gl.getUniformLocation(dofProg, 'uTexelSize'),
      uDofStrength: gl.getUniformLocation(dofProg, 'uDofStrength'),
      uIsSnow: gl.getUniformLocation(dofProg, 'uIsSnow'),
      uBgColor: gl.getUniformLocation(dofProg, 'uBgColor'),
    };
  }

  static create(
    canvas: HTMLCanvasElement,
    terrain: HighResAlpineTerrain
  ): AlpineWebGLRenderer | null {
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: true,
      depth: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    };
    const gl =
      (canvas.getContext('webgl', attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl', attrs) as WebGLRenderingContext | null);
    if (!gl) return null;

    const skyProg = createProgram(gl, QUAD_VERTEX_SHADER, SKY_FRAGMENT_SHADER);
    const terrainProg = createProgram(gl, TERRAIN_VERTEX_SHADER, TERRAIN_FRAGMENT_SHADER);
    const dofProg = createProgram(gl, QUAD_VERTEX_SHADER, DOF_FRAGMENT_SHADER);
    if (!skyProg || !terrainProg || !dofProg) {
      if (skyProg) gl.deleteProgram(skyProg);
      if (terrainProg) gl.deleteProgram(terrainProg);
      if (dofProg) gl.deleteProgram(dofProg);
      return null;
    }

    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    const quadVbo = gl.createBuffer();
    if (!vbo || !ibo || !quadVbo) {
      if (vbo) gl.deleteBuffer(vbo);
      if (ibo) gl.deleteBuffer(ibo);
      if (quadVbo) gl.deleteBuffer(quadVbo);
      gl.deleteProgram(skyProg);
      gl.deleteProgram(terrainProg);
      gl.deleteProgram(dofProg);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, terrain.vertices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, terrain.indices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    return new AlpineWebGLRenderer(
      gl,
      skyProg,
      terrainProg,
      dofProg,
      vbo,
      ibo,
      quadVbo,
      terrain.indexCount
    );
  }

  private ensureFbo(pixelW: number, pixelH: number): boolean {
    const gl = this.gl;
    if (this.fbo && this.fboW === pixelW && this.fboH === pixelH) {
      return true;
    }

    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);

    const tex = gl.createTexture();
    const rb = gl.createRenderbuffer();
    const fbo = gl.createFramebuffer();
    if (!tex || !rb || !fbo) {
      this.fbo = null;
      return false;
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      pixelW,
      pixelH,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );

    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, pixelW, pixelH);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      tex,
      0
    );
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      rb
    );

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteTexture(tex);
      gl.deleteRenderbuffer(rb);
      gl.deleteFramebuffer(fbo);
      this.fbo = null;
      this.fboTex = null;
      this.depthRb = null;
      return false;
    }

    this.fbo = fbo;
    this.fboTex = tex;
    this.depthRb = rb;
    this.fboW = pixelW;
    this.fboH = pixelH;
    return true;
  }

  render(u: WebGLRenderUniforms): void {
    const gl = this.gl;
    const pixelW = Math.max(2, Math.round(u.width * u.dpr));
    const pixelH = Math.max(2, Math.round(u.height * u.dpr));
    const useDofFbo = this.ensureFbo(pixelW, pixelH);

    const bgR = u.bgRgb[0] / 255;
    const bgG = u.bgRgb[1] / 255;
    const bgB = u.bgRgb[2] / 255;
    const surfR = u.surfaceRgb[0] / 255;
    const surfG = u.surfaceRgb[1] / 255;
    const surfB = u.surfaceRgb[2] / 255;
    const inkR = u.inkRgb[0] / 255;
    const inkG = u.inkRgb[1] / 255;
    const inkB = u.inkRgb[2] / 255;
    const accR = u.accentRgb[0] / 255;
    const accG = u.accentRgb[1] / 255;
    const accB = u.accentRgb[2] / 255;
    const dngR = u.dangerRgb[0] / 255;
    const dngG = u.dangerRgb[1] / 255;
    const dngB = u.dangerRgb[2] / 255;

    gl.bindFramebuffer(gl.FRAMEBUFFER, useDofFbo ? this.fbo : null);
    gl.viewport(0, 0, pixelW, pixelH);
    gl.clearColor(bgR, bgG, bgB, 0.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);

    // PASS 1A: Atmospheric High-Altitude Alpine Sky Gradient
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.skyProg);
    gl.uniform1f(this.sUniforms.uIsSnow, u.isSnow ? 1.0 : 0.0);
    gl.uniform3f(this.sUniforms.uBgColor, bgR, bgG, bgB);
    gl.uniform3f(this.sUniforms.uSurfaceColor, surfR, surfG, surfB);
    gl.uniform3f(this.sUniforms.uAccentColor, accR, accG, accB);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    if (this.aSkyQuadLoc >= 0) {
      gl.enableVertexAttribArray(this.aSkyQuadLoc);
      gl.vertexAttribPointer(this.aSkyQuadLoc, 2, gl.FLOAT, false, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (this.aSkyQuadLoc >= 0) gl.disableVertexAttribArray(this.aSkyQuadLoc);

    // PASS 1B: Render ~80,800-triangle photographic snow-capped alpine mountain range
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);

    gl.useProgram(this.terrainProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);

    const stride = 12 * 4;
    if (this.aPosLoc >= 0) {
      gl.enableVertexAttribArray(this.aPosLoc);
      gl.vertexAttribPointer(this.aPosLoc, 3, gl.FLOAT, false, stride, 0);
    }
    if (this.aNormalLoc >= 0) {
      gl.enableVertexAttribArray(this.aNormalLoc);
      gl.vertexAttribPointer(this.aNormalLoc, 3, gl.FLOAT, false, stride, 3 * 4);
    }
    if (this.aMetaLoc >= 0) {
      gl.enableVertexAttribArray(this.aMetaLoc);
      gl.vertexAttribPointer(this.aMetaLoc, 4, gl.FLOAT, false, stride, 6 * 4);
    }
    if (this.aLightLoc >= 0) {
      gl.enableVertexAttribArray(this.aLightLoc);
      gl.vertexAttribPointer(this.aLightLoc, 2, gl.FLOAT, false, stride, 10 * 4);
    }

    gl.uniform2f(this.tUniforms.uCosSinY, u.cosY, u.sinY);
    gl.uniform2f(this.tUniforms.uCosSinP, u.cosP, u.sinP);
    gl.uniform2f(this.tUniforms.uCosSinR, u.cosR, u.sinR);
    gl.uniform3f(this.tUniforms.uPanLift, u.panX, u.panY, u.camLiftY);
    gl.uniform2f(this.tUniforms.uFovK, u.fovDist, u.kScale);
    gl.uniform2f(this.tUniforms.uOrigin, u.originX, u.originY);
    gl.uniform2f(this.tUniforms.uResolution, u.width, u.height);
    gl.uniform1f(this.tUniforms.uTerrainGrow, u.terrainGrow);
    gl.uniform1f(this.tUniforms.uIsSnow, u.isSnow ? 1.0 : 0.0);
    gl.uniform1f(this.tUniforms.uSelectedIdx, u.selectedIndex);
    gl.uniform1f(this.tUniforms.uHoveredIdx, u.hoveredIndex);
    gl.uniform1f(this.tUniforms.uDofStrength, u.dofStrength);
    gl.uniform3f(this.tUniforms.uBgColor, bgR, bgG, bgB);
    gl.uniform3f(this.tUniforms.uSurfaceColor, surfR, surfG, surfB);
    gl.uniform3f(this.tUniforms.uInkColor, inkR, inkG, inkB);
    gl.uniform3f(this.tUniforms.uAccentColor, accR, accG, accB);
    gl.uniform3f(this.tUniforms.uDangerColor, dngR, dngG, dngB);

    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);

    if (this.aPosLoc >= 0) gl.disableVertexAttribArray(this.aPosLoc);
    if (this.aNormalLoc >= 0) gl.disableVertexAttribArray(this.aNormalLoc);
    if (this.aMetaLoc >= 0) gl.disableVertexAttribArray(this.aMetaLoc);
    if (this.aLightLoc >= 0) gl.disableVertexAttribArray(this.aLightLoc);

    if (!useDofFbo || !this.fboTex) return;

    // PASS 2: Fullscreen Telephoto Optical Depth-of-Field Bokeh Compositor
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pixelW, pixelH);
    gl.disable(gl.DEPTH_TEST);

    gl.useProgram(this.dofProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(this.dUniforms.uSceneTex, 0);
    gl.uniform2f(this.dUniforms.uTexelSize, 1.0 / pixelW, 1.0 / pixelH);
    gl.uniform1f(this.dUniforms.uDofStrength, u.dofStrength * u.dpr);
    gl.uniform1f(this.dUniforms.uIsSnow, u.isSnow ? 1.0 : 0.0);
    gl.uniform3f(this.dUniforms.uBgColor, bgR, bgG, bgB);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    if (this.aQuadLoc >= 0) {
      gl.enableVertexAttribArray(this.aQuadLoc);
      gl.vertexAttribPointer(this.aQuadLoc, 2, gl.FLOAT, false, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (this.aQuadLoc >= 0) gl.disableVertexAttribArray(this.aQuadLoc);
  }

  dispose(): void {
    const gl = this.gl;
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    gl.deleteBuffer(this.vbo);
    gl.deleteBuffer(this.ibo);
    gl.deleteBuffer(this.quadVbo);
    gl.deleteProgram(this.skyProg);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.dofProg);
  }
}
