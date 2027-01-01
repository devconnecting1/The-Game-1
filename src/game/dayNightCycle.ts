/**
 * Pure decoupled Day/Night cycle & dynamic Cloud drift/fade helpers
 * shared across Web Three.js viewport, Roblox Luau export parity, and unit tests.
 *
 * Timing:
 *   - 10 real minutes of Day   (06:00 -> 18:00, 600s)
 *   - 10 real minutes of Night (18:00 -> 06:00, 600s)
 *   - 20 real minutes full 24h cycle (1200s)
 */

import type { RGB } from './sceneTypes';

export const DAY_DURATION_SECONDS = 600;
export const NIGHT_DURATION_SECONDS = 600;
export const FULL_CYCLE_SECONDS = DAY_DURATION_SECONDS + NIGHT_DURATION_SECONDS; // 1200s = 20m
export const GAME_HOURS_PER_SECOND = 24 / FULL_CYCLE_SECONDS; // 0.02 h/s
export const INITIAL_CLOCK_TIME = 13.4;

export type DayPhase = 'amanhecer' | 'dia' | 'entardecer' | 'noite';

export interface DayNightLightingState {
  clockTime: number;
  phase: DayPhase;
  phaseLabel: string;
  isDay: boolean;
  formattedTime: string;
  sunPosition: [number, number, number];
  sunColor: RGB;
  sunIntensity: number;
  hemiSkyColor: RGB;
  hemiGroundColor: RGB;
  hemiIntensity: number;
  rimColor: RGB;
  rimIntensity: number;
  skyTop: RGB;
  skyHorizon: RGB;
  fogColor: RGB;
  fogDensity: number;
  exposure: number;
  starOpacity: number;
  sunDiscOpacity: number;
  moonDiscOpacity: number;
  cloudTint: RGB;
  nightGlowFactor: number;
}

export interface CloudRegionBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Built kingdom regions where clouds fade down to keep roofs & plots crystal clear. */
export const CLOUD_FADE_REGIONS: CloudRegionBounds[] = [
  { minX: -78, maxX: 84, minZ: -74, maxZ: 92 }, // Base & inner village
  { minX: -16, maxX: 126, minZ: 100, maxZ: 168 }, // Outer Terreno district
  { minX: -124, maxX: -26, minZ: 98, maxZ: 168 }, // Globais district (Leaderboards & Alliance)
];

export const CLOUD_OUTER_OPACITY = 0.52; // Soft translucent clouds outside built zones
export const CLOUD_REGION_OPACITY = 0.14; // Very subtle veil when passing over buildings
export const CLOUD_FADE_FEATHER = 26; // Smooth transition distance in studs
export const CLOUD_WRAP_MIN_X = -240;
export const CLOUD_WRAP_MAX_X = 240;

export interface CloudClusterDef {
  id: string;
  x: number;
  y: number;
  z: number;
  sx: number;
  sz: number;
  speed: number; // studs per real second along +X
}

/** Lowered drifting cloud clusters (y = 44..54, comfortably above Tier 5 flag tip ~38). */
export const CLOUD_CLUSTERS: CloudClusterDef[] = [
  { id: 'c1', x: -118, y: 46, z: -96, sx: 28, sz: 14, speed: 3.1 },
  { id: 'c2', x: -24, y: 52, z: -120, sx: 34, sz: 16, speed: 2.6 },
  { id: 'c3', x: 92, y: 48, z: -102, sx: 30, sz: 14, speed: 3.4 },
  { id: 'c4', x: 146, y: 44, z: -18, sx: 26, sz: 13, speed: 2.9 },
  { id: 'c5', x: -148, y: 45, z: -8, sx: 26, sz: 13, speed: 3.2 },
  { id: 'c6', x: -48, y: 50, z: 36, sx: 30, sz: 14, speed: 2.8 },
  { id: 'c7', x: 64, y: 47, z: 128, sx: 28, sz: 14, speed: 3.0 },
];

/** Discos que formam uma nuvem redonda (o primeiro é a base, o segundo o topo). */
export function cloudPuffs(c: CloudClusterDef): Array<{ dx: number; dy: number; d: number; h: number }> {
  return [
    { dx: 0, dy: 0, d: c.sz * 1.1, h: 3.2 },
    { dx: -c.sx * 0.1, dy: 2.8, d: c.sz * 0.7, h: 2.4 },
    { dx: -c.sx * 0.34, dy: -0.2, d: c.sz * 0.78, h: 2.6 },
    { dx: c.sx * 0.32, dy: -0.1, d: c.sz * 0.86, h: 2.7 },
  ];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export interface RegionLampDef {
  id: string;
  x: number;
  z: number;
}

/** 15 collision-free street lamp positions covering Base, Terreno & Globais districts. */
export const REGION_STREET_LAMPS: RegionLampDef[] = [
  // Base quarters (8 balanced lamps)
  { id: 'nw', x: -15, z: -46 },
  { id: 'ne', x: 22, z: -45 },
  { id: 'wn', x: -44, z: -38 },
  { id: 'wm', x: -57, z: 6 },
  { id: 'em', x: 63, z: 4 },
  { id: 'ws', x: -56, z: 41 },
  { id: 'sw', x: -14, z: 31 },
  { id: 'se', x: 31, z: 44 },
  // Outer Terreno district (4 balanced lamps)
  { id: 'tw', x: 14, z: 127 },
  { id: 'tnw', x: 44, z: 124 },
  { id: 'tse', x: 64, z: 144 },
  { id: 'te', x: 94, z: 127 },
  // Globais district & connecting avenue (3 balanced lamps)
  { id: 'gw', x: -96, z: 138 },
  { id: 'gm', x: -75, z: 125 },
  { id: 'ge', x: -30, z: 125 },
  // Plantações, acampamento e pontas da avenida
  { id: 'fs', x: 48, z: 176 },
  { id: 'fw', x: -56, z: 166 },
  { id: 'aw', x: -116, z: 123 },
  { id: 'ae', x: 122, z: 123 },
  { id: 'camp', x: 70, z: 80 },
];

/** Curated weak, wide-radius warm fill anchors (keeps WebGL light count low & lighting globalized). */
export const REGION_LIGHT_ANCHORS: Array<[number, number, number]> = [
  [0, 10, 10], // Central Keep plaza
  [-36, 9, -12], // West district (Kitchen / Barracks)
  [38, 9, -14], // East district (Houses / Sawmill / Smelter)
  [-6, 9, -42], // North Great Hall
  [-8, 9, 36], // South village & towers
  [24, 9, 130], // Terreno West
  [84, 9, 130], // Terreno East
  [-75, 9, 126], // Globais (Leaderboards & Alliance Hall)
];

/**
 * Automatic dusk-to-dawn lamp intensity factor (0..1):
 *   - 0.0 during bright day (06:45 -> 17:15)
 *   - Smoothly fades ON at dusk (17:15 -> 18:45)
 *   - 1.0 across night (18:45 -> 05:15)
 *   - Smoothly fades OFF at dawn (05:15 -> 06:45)
 */
export function getLampFactor(clockTime: number): number {
  const h = wrapClockTime(clockTime);
  if (h >= 6.75 && h <= 17.25) return 0;
  if (h > 17.25 && h < 18.75) return smoothstep(17.25, 18.75, h);
  if (h > 5.25 && h < 6.75) return 1 - smoothstep(5.25, 6.75, h);
  return 1;
}

export const STAR_BOB_AMPLITUDE = 0.65; // gentle vertical float in studs
export const STAR_BOB_SPEED = 1.25; // radians per second (~5s full loop)
export const STAR_ROTATE_SPEED = 0.52; // radians per second (~12s full spin)

/**
 * Pure looping motion transform for the floating Leaderboard star:
 *   - Smooth sinusoidal bobbing around the resting apex
 *   - Continuous slow Y-axis rotation
 */
export function getLeaderboardStarTransform(elapsedSeconds: number): {
  offsetY: number;
  yawRad: number;
} {
  const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
  return {
    offsetY: Math.sin(t * STAR_BOB_SPEED) * STAR_BOB_AMPLITUDE,
    yawRad: (t * STAR_ROTATE_SPEED) % (Math.PI * 2),
  };
}

/**
 * Glow factor for the special Leaderboard star:
 *   - Strictly 0 during bright day (never glows in daylight)
 *   - Smoothly fades ON at dusk, stays 1.0 across night, fades OFF at dawn
 */
export function getLeaderboardStarGlow(clockTime: number): number {
  return getLampFactor(clockTime);
}

/** Normalizes any clockTime into [0, 24). */
export function wrapClockTime(hours: number): number {
  const m = hours % 24;
  return m < 0 ? m + 24 : m;
}

/** Advances clockTime by real elapsed seconds (600s day + 600s night = 1200s full cycle). */
export function advanceClockTime(clockTime: number, deltaSeconds: number): number {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return wrapClockTime(clockTime);
  return wrapClockTime(clockTime + deltaSeconds * GAME_HOURS_PER_SECOND);
}

/**
 * Deterministic global clock time derived from UTC Unix epoch seconds.
 * Ensures every player and every server worldwide (and every visited base)
 * share the exact same lighting and time of day with zero drift.
 */
export function getGlobalSyncedClockTime(unixSeconds: number): number {
  if (!Number.isFinite(unixSeconds)) return INITIAL_CLOCK_TIME;
  const cycleSec = ((unixSeconds % FULL_CYCLE_SECONDS) + FULL_CYCLE_SECONDS) % FULL_CYCLE_SECONDS;
  return wrapClockTime(INITIAL_CLOCK_TIME + cycleSec * GAME_HOURS_PER_SECOND);
}

export function formatClockTime(clockTime: number): string {
  const wrapped = wrapClockTime(clockTime);
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDayPhase(clockTime: number): DayPhase {
  const h = wrapClockTime(clockTime);
  if (h >= 5 && h < 7.5) return 'amanhecer';
  if (h >= 7.5 && h < 16.5) return 'dia';
  if (h >= 16.5 && h < 19.25) return 'entardecer';
  return 'noite';
}

const PHASE_LABELS: Record<DayPhase, string> = {
  amanhecer: 'Amanhecer',
  dia: 'Dia',
  entardecer: 'Entardecer',
  noite: 'Noite',
};

interface Keyframe {
  h: number;
  skyTop: RGB;
  skyHorizon: RGB;
  fogColor: RGB;
  fogDensity: number;
  sunColor: RGB;
  sunIntensity: number;
  hemiSky: RGB;
  hemiGround: RGB;
  hemiIntensity: number;
  rimColor: RGB;
  rimIntensity: number;
  exposure: number;
  cloudTint: RGB;
  starOpacity: number;
  nightGlow: number;
}

const KEYFRAMES: Keyframe[] = [
  {
    // Midnight (moonlit & clearly readable for strategy play!)
    h: 0,
    skyTop: [0.055, 0.086, 0.165],
    skyHorizon: [0.21, 0.29, 0.46],
    fogColor: [0.19, 0.26, 0.42],
    fogDensity: 0.0015,
    sunColor: [0.68, 0.77, 0.97],
    sunIntensity: 1.65,
    hemiSky: [0.66, 0.73, 0.93],
    hemiGround: [0.43, 0.45, 0.55],
    hemiIntensity: 1.5,
    rimColor: [0.46, 0.58, 0.86],
    rimIntensity: 0.28,
    exposure: 1.04,
    cloudTint: [0.44, 0.52, 0.68],
    starOpacity: 0.92,
    nightGlow: 1.0,
  },
  {
    // Pre-dawn cool blue
    h: 5.0,
    skyTop: [0.11, 0.16, 0.31],
    skyHorizon: [0.44, 0.35, 0.42],
    fogColor: [0.38, 0.33, 0.38],
    fogDensity: 0.0019,
    sunColor: [0.92, 0.68, 0.58],
    sunIntensity: 1.3,
    hemiSky: [0.76, 0.69, 0.76],
    hemiGround: [0.5, 0.43, 0.39],
    hemiIntensity: 1.2,
    rimColor: [0.76, 0.66, 0.7],
    rimIntensity: 0.28,
    exposure: 0.98,
    cloudTint: [0.76, 0.64, 0.7],
    starOpacity: 0.5,
    nightGlow: 0.75,
  },
  {
    // Sunrise golden-peach
    h: 6.4,
    skyTop: [0.28, 0.49, 0.76],
    skyHorizon: [0.96, 0.72, 0.52],
    fogColor: [0.89, 0.72, 0.58],
    fogDensity: 0.0017,
    sunColor: [1.0, 0.76, 0.5],
    sunIntensity: 2.05,
    hemiSky: [0.76, 0.72, 0.76],
    hemiGround: [0.48, 0.42, 0.36],
    hemiIntensity: 1.0,
    rimColor: [0.95, 0.78, 0.62],
    rimIntensity: 0.32,
    exposure: 1.03,
    cloudTint: [1.0, 0.86, 0.76],
    starOpacity: 0.08,
    nightGlow: 0.25,
  },
  {
    // Bright Morning
    h: 9.0,
    skyTop: [0.337, 0.624, 0.831],
    skyHorizon: [0.784, 0.894, 0.941],
    fogColor: [0.784, 0.894, 0.941],
    fogDensity: 0.0014,
    sunColor: [1.0, 0.955, 0.875],
    sunIntensity: 2.55,
    hemiSky: [0.7, 0.79, 0.87],
    hemiGround: [0.51, 0.604, 0.69],
    hemiIntensity: 0.98,
    rimColor: [0.82, 0.88, 0.95],
    rimIntensity: 0.36,
    exposure: 1.06,
    cloudTint: [0.97, 0.984, 1.0],
    starOpacity: 0,
    nightGlow: 0,
  },
  {
    // Midday / Afternoon sunlit Kingshot baseline
    h: 13.4,
    skyTop: [0.337, 0.624, 0.831],
    skyHorizon: [0.784, 0.894, 0.941],
    fogColor: [0.784, 0.894, 0.941],
    fogDensity: 0.0014,
    sunColor: [1.0, 0.94, 0.82],
    sunIntensity: 2.7,
    hemiSky: [0.7, 0.79, 0.87],
    hemiGround: [0.51, 0.604, 0.69],
    hemiIntensity: 1.0,
    rimColor: [0.82, 0.88, 0.95],
    rimIntensity: 0.36,
    exposure: 1.06,
    cloudTint: [0.97, 0.984, 1.0],
    starOpacity: 0,
    nightGlow: 0,
  },
  {
    // Golden Hour / Sunset
    h: 17.5,
    skyTop: [0.28, 0.41, 0.66],
    skyHorizon: [0.97, 0.62, 0.4],
    fogColor: [0.89, 0.63, 0.47],
    fogDensity: 0.0018,
    sunColor: [1.0, 0.62, 0.34],
    sunIntensity: 2.15,
    hemiSky: [0.62, 0.56, 0.72],
    hemiGround: [0.46, 0.36, 0.32],
    hemiIntensity: 0.86,
    rimColor: [0.78, 0.58, 0.72],
    rimIntensity: 0.32,
    exposure: 1.03,
    cloudTint: [1.0, 0.78, 0.65],
    starOpacity: 0.08,
    nightGlow: 0.35,
  },
  {
    // Dusk twilight
    h: 19.2,
    skyTop: [0.09, 0.13, 0.25],
    skyHorizon: [0.31, 0.26, 0.39],
    fogColor: [0.22, 0.22, 0.35],
    fogDensity: 0.002,
    sunColor: [0.72, 0.66, 0.85],
    sunIntensity: 1.3,
    hemiSky: [0.5, 0.56, 0.84],
    hemiGround: [0.32, 0.34, 0.46],
    hemiIntensity: 1.15,
    rimColor: [0.48, 0.56, 0.82],
    rimIntensity: 0.28,
    exposure: 0.97,
    cloudTint: [0.58, 0.52, 0.68],
    starOpacity: 0.62,
    nightGlow: 0.85,
  },
  {
    // Wrap Midnight
    h: 24,
    skyTop: [0.055, 0.086, 0.165],
    skyHorizon: [0.21, 0.29, 0.46],
    fogColor: [0.19, 0.26, 0.42],
    fogDensity: 0.0015,
    sunColor: [0.68, 0.77, 0.97],
    sunIntensity: 1.65,
    hemiSky: [0.66, 0.73, 0.93],
    hemiGround: [0.43, 0.45, 0.55],
    hemiIntensity: 1.5,
    rimColor: [0.46, 0.58, 0.86],
    rimIntensity: 0.28,
    exposure: 1.04,
    cloudTint: [0.44, 0.52, 0.68],
    starOpacity: 0.92,
    nightGlow: 1.0,
  },
];

export function getDayNightLighting(clockTime: number): DayNightLightingState {
  const h = wrapClockTime(clockTime);
  let k0 = KEYFRAMES[0];
  let k1 = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (h >= KEYFRAMES[i].h && h <= KEYFRAMES[i + 1].h) {
      k0 = KEYFRAMES[i];
      k1 = KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, k1.h - k0.h);
  const t = smoothstep(0, 1, (h - k0.h) / span);
  const phase = getDayPhase(h);
  const isDay = h >= 6 && h < 18;

  // Smooth sun/moon orbital arc:
  // Day (6..18): sun rises East (+X) -> high South zenith (+Y, +Z) -> sets West (-X)
  // Night (18..6): moon arcs gently high overhead so shadows & relief remain crisp
  let sunPosition: [number, number, number];
  let sunDiscOpacity = 0;
  let moonDiscOpacity = 0;
  if (isDay) {
    const dayT = (h - 6) / 12; // 0..1
    const angle = dayT * Math.PI;
    sunPosition = [
      Math.cos(angle) * 200,
      Math.max(42, Math.sin(angle) * 220),
      105 + Math.sin(angle) * 25,
    ];
    sunDiscOpacity = Math.sin(angle) > 0.05 ? 1 : 0;
  } else {
    const nightH = h >= 18 ? h - 18 : h + 6; // 0..12
    const nightT = nightH / 12;
    const angle = nightT * Math.PI;
    sunPosition = [
      -Math.cos(angle) * 165,
      Math.max(70, Math.sin(angle) * 195),
      -85 + Math.cos(angle) * 20,
    ];
    moonDiscOpacity = 0.85;
  }

  return {
    clockTime: h,
    phase,
    phaseLabel: PHASE_LABELS[phase],
    isDay,
    formattedTime: formatClockTime(h),
    sunPosition,
    sunColor: lerpRgb(k0.sunColor, k1.sunColor, t),
    sunIntensity: lerp(k0.sunIntensity, k1.sunIntensity, t),
    hemiSkyColor: lerpRgb(k0.hemiSky, k1.hemiSky, t),
    hemiGroundColor: lerpRgb(k0.hemiGround, k1.hemiGround, t),
    hemiIntensity: lerp(k0.hemiIntensity, k1.hemiIntensity, t),
    rimColor: lerpRgb(k0.rimColor, k1.rimColor, t),
    rimIntensity: lerp(k0.rimIntensity, k1.rimIntensity, t),
    skyTop: lerpRgb(k0.skyTop, k1.skyTop, t),
    skyHorizon: lerpRgb(k0.skyHorizon, k1.skyHorizon, t),
    fogColor: lerpRgb(k0.fogColor, k1.fogColor, t),
    fogDensity: lerp(k0.fogDensity, k1.fogDensity, t),
    exposure: lerp(k0.exposure, k1.exposure, t),
    starOpacity: lerp(k0.starOpacity, k1.starOpacity, t),
    sunDiscOpacity,
    moonDiscOpacity,
    cloudTint: lerpRgb(k0.cloudTint, k1.cloudTint, t),
    nightGlowFactor: lerp(k0.nightGlow, k1.nightGlow, t),
  };
}

/** Distance from point (x, z) to an axis-aligned rectangle (0 if inside). */
function distanceToRegion(x: number, z: number, r: CloudRegionBounds): number {
  const dx = x < r.minX ? r.minX - x : x > r.maxX ? x - r.maxX : 0;
  const dz = z < r.minZ ? r.minZ - z : z > r.maxZ ? z - r.maxZ : 0;
  return Math.hypot(dx, dz);
}

/**
 * Returns the target WebGL opacity (0..1) for a drifting cloud at (x, z):
 *   - Softly visible (0.52) outside built regions
 *   - Very subtle (0.14) when passing over Base or Terreno buildings
 */
export function computeCloudOpacity(x: number, z: number): number {
  let minDist = Infinity;
  for (const r of CLOUD_FADE_REGIONS) {
    const d = distanceToRegion(x, z, r);
    if (d < minDist) minDist = d;
  }
  const f = smoothstep(0, CLOUD_FADE_FEATHER, minDist);
  return lerp(CLOUD_REGION_OPACITY, CLOUD_OUTER_OPACITY, f);
}

/** Advances a cloud's X position with smooth wrap-around across the valley horizon. */
export function advanceCloudX(x: number, speed: number, deltaSeconds: number): number {
  const span = CLOUD_WRAP_MAX_X - CLOUD_WRAP_MIN_X;
  const next = x + speed * deltaSeconds;
  if (next > CLOUD_WRAP_MAX_X) {
    return CLOUD_WRAP_MIN_X + ((next - CLOUD_WRAP_MIN_X) % span);
  }
  if (next < CLOUD_WRAP_MIN_X) {
    return CLOUD_WRAP_MAX_X - ((CLOUD_WRAP_MIN_X - next) % span);
  }
  return next;
}
