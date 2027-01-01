/**
 * Pure decoupled construction & upgrade timer rules using Tiered Geometric Progression
 * (Progressão Geométrica por Faixas), inspired by Lords Mobile scaling recommendations:
 *   T_{n+1} = T_n * (1 + p_faixa)
 *
 * Each building kind defines its own base duration (Lv 0 -> 1) and per-band growth rates:
 *   - Levels 1–5:   +80% to +100% (fast onboarding)
 *   - Levels 6–10:  +40% to +60%  (early investment)
 *   - Levels 11–15: +20% to +30%  (mid-game steady climb)
 *   - Levels 16–20: +30% to +50%  (longer upgrades)
 *   - Levels 21–24: +50% to +80%  (advanced progression)
 *   - Level 25:     +100% to +250% (major milestone)
 */

export const DEFAULT_MAX_BUILDERS = 1;
export const GAMEPASS_MAX_BUILDERS = 2;

export type TimerBuildingKind =
  | 'keep'
  | 'kitchen'
  | 'cottage'
  | 'windmill'
  | 'greathall'
  | 'sawmill'
  | 'smelter'
  | 'barracks'
  | 'tower'
  | 'leaderboard'
  | 'alliance';

export type TimerTowerType = 'arrow' | 'ballista' | 'cannon';

export interface BuildingTimerCurve {
  /** Duration in seconds for initial build (level 0 -> 1). */
  baseSeconds: number;
  /** Growth percentage per level step [Lv 2–5, Lv 6–10, Lv 11–15, Lv 16–20, Lv 21–24, Lv 25]. */
  bandRates: readonly [number, number, number, number, number, number];
}

export const BUILDING_TIMER_CURVES: Record<TimerBuildingKind, BuildingTimerCurve> = {
  keep: { baseSeconds: 15, bandRates: [0.95, 0.55, 0.25, 0.45, 0.72, 2.0] },
  greathall: { baseSeconds: 12, bandRates: [0.92, 0.52, 0.24, 0.42, 0.68, 1.8] },
  barracks: { baseSeconds: 10, bandRates: [0.95, 0.5, 0.2, 0.4, 0.62, 2.2] },
  smelter: { baseSeconds: 9, bandRates: [0.9, 0.48, 0.2, 0.36, 0.58, 1.5] },
  tower: { baseSeconds: 8, bandRates: [0.88, 0.46, 0.22, 0.36, 0.55, 1.4] },
  sawmill: { baseSeconds: 7, bandRates: [0.86, 0.45, 0.2, 0.34, 0.55, 1.25] },
  windmill: { baseSeconds: 7, bandRates: [0.85, 0.44, 0.18, 0.34, 0.55, 1.2] },
  kitchen: { baseSeconds: 6, bandRates: [0.83, 0.42, 0.19, 0.32, 0.52, 1.15] },
  cottage: { baseSeconds: 5, bandRates: [0.8, 0.4, 0.18, 0.3, 0.5, 1.0] },
  leaderboard: { baseSeconds: 0, bandRates: [0, 0, 0, 0, 0, 0] },
  alliance: { baseSeconds: 0, bandRates: [0, 0, 0, 0, 0, 0] },
};

export const TOWER_TIMER_MULTIPLIERS: Record<TimerTowerType, number> = {
  arrow: 1.0,
  ballista: 1.15,
  cannon: 1.35,
};

/** Returns the growth rate p (0..2.5) for stepping into `targetLevel` (2..25). */
export function getBandRateForTargetLevel(
  curve: BuildingTimerCurve,
  targetLevel: number
): number {
  if (targetLevel <= 1) return 0;
  if (targetLevel <= 5) return curve.bandRates[0];
  if (targetLevel <= 10) return curve.bandRates[1];
  if (targetLevel <= 15) return curve.bandRates[2];
  if (targetLevel <= 20) return curve.bandRates[3];
  if (targetLevel <= 24) return curve.bandRates[4];
  return curve.bandRates[5];
}

/** Human-readable band label matching the Lords Mobile-inspired scaling table. */
export function getBandLabelForTargetLevel(targetLevel: number): string {
  if (targetLevel <= 1) return 'Construção inicial';
  if (targetLevel <= 5) return 'Faixa Nv 1–5';
  if (targetLevel <= 10) return 'Faixa Nv 6–10';
  if (targetLevel <= 15) return 'Faixa Nv 11–15';
  if (targetLevel <= 20) return 'Faixa Nv 16–20';
  if (targetLevel <= 24) return 'Faixa Nv 21–24';
  return 'Marco Nv 25';
}

/**
 * Calculates exact build/upgrade duration in seconds to reach `targetLevel` (1..25)
 * using iterative geometric progression per level band.
 */
export function getConstructionDurationSeconds(
  kind: TimerBuildingKind,
  targetLevel: number,
  towerType?: TimerTowerType
): number {
  const curve = BUILDING_TIMER_CURVES[kind];
  if (!curve || curve.baseSeconds <= 0) return 0;
  const lv = Math.max(1, Math.min(25, Math.floor(targetLevel)));
  const typeMult = kind === 'tower' && towerType ? TOWER_TIMER_MULTIPLIERS[towerType] : 1;

  let current = curve.baseSeconds * typeMult;
  for (let step = 2; step <= lv; step++) {
    const rate = getBandRateForTargetLevel(curve, step);
    current = Math.round(current * (1 + rate));
  }
  return Math.max(1, Math.round(current));
}

/** Total accumulated build time in seconds from level 0 through `maxLevel` (default 25). */
export function getTotalBuildTimeSeconds(
  kind: TimerBuildingKind,
  maxLevel = 25,
  towerType?: TimerTowerType
): number {
  let total = 0;
  for (let lv = 1; lv <= maxLevel; lv++) {
    total += getConstructionDurationSeconds(kind, lv, towerType);
  }
  return total;
}

/** Formats duration compactly for buttons, badges, and live countdown timers. */
export function formatDurationCompact(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const days = Math.floor(s / 86400);
  const remAfterDays = s % 86400;
  const hours = Math.floor(remAfterDays / 3600);
  const remAfterHours = remAfterDays % 3600;
  const minutes = Math.floor(remAfterHours / 60);
  const seconds = remAfterHours % 60;

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${seconds}s`;
}

/** Formats live remaining timer strictly as digital clock (`MM:SS`, `HH:MM:SS`, or `Xd HH:MM`). */
export function formatCountdownClock(remainingSeconds: number): string {
  const s = Math.max(0, Math.ceil(remainingSeconds));
  const days = Math.floor(s / 86400);
  const remAfterDays = s % 86400;
  const hours = Math.floor(remAfterDays / 3600);
  const remAfterHours = remAfterDays % 3600;
  const minutes = Math.floor(remAfterHours / 60);
  const seconds = remAfterHours % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

/** Computes clamped 0..1 progress fraction for an active construction timer. */
export function getConstructionProgress(
  startedAtMs: number,
  endsAtMs: number,
  nowMs: number
): number {
  const total = Math.max(1, endsAtMs - startedAtMs);
  return Math.max(0, Math.min(1, (nowMs - startedAtMs) / total));
}

export interface ScaffoldBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  poleH: number;
}

/**
 * Shared local-space scaffolding enclosure (relative to plot center, before plot yaw)
 * guaranteed to clear actual building masonry, eaves, chimneys, and side wings at
 * every tier (Lv 1–25) on both Web and Roblox.
 */
export function getBuildingScaffoldBox(
  kind: string,
  level: number
): ScaffoldBox {
  const lv = Math.max(1, Math.min(25, Math.floor(level)));
  const tier = lv >= 20 ? 5 : lv >= 15 ? 4 : lv >= 10 ? 3 : lv >= 5 ? 2 : 1;

  switch (kind) {
    case 'keep':
      if (tier >= 4) {
        return { minX: -11.6, maxX: 11.6, minZ: -13.6, maxZ: 13.6, poleH: 23.0 + (tier - 4) * 2.5 };
      }
      return { minX: -10.8, maxX: 10.8, minZ: -9.4, maxZ: 11.8, poleH: 19.5 + (tier - 1) * 1.4 };
    case 'greathall':
      return { minX: -12.3, maxX: 12.3, minZ: -8.5, maxZ: 8.5, poleH: 12.8 + (tier - 1) * 0.5 };
    case 'barracks':
      return { minX: -11.8, maxX: 12.8, minZ: -9.8, maxZ: 10.2, poleH: 19.6 + (tier - 1) * 1.1 };
    case 'kitchen':
      return { minX: -8.7, maxX: 8.7, minZ: -7.1, maxZ: 7.1, poleH: 11.6 + (tier - 1) * 1.1 };
    case 'windmill': {
      const zBack = tier >= 5 ? -13.8 : tier >= 3 ? -11.3 : -5.6;
      return { minX: -11.3, maxX: 11.3, minZ: zBack, maxZ: 6.2, poleH: 14.8 + (tier - 1) * 0.9 };
    }
    case 'sawmill': {
      const xLeft = tier >= 5 ? -11.4 : -9.4;
      const xRight = tier >= 5 ? 10.1 : 9.4;
      const zBack = tier >= 5 ? -15.4 : tier >= 4 ? -12.7 : tier >= 3 ? -11.0 : -7.2;
      return { minX: xLeft, maxX: xRight, minZ: zBack, maxZ: 8.0, poleH: 11.4 + (tier - 1) * 0.4 };
    }
    case 'smelter': {
      const zBack = tier >= 3 ? -14.1 : -6.1;
      return { minX: -8.7, maxX: 8.7, minZ: zBack, maxZ: 7.9, poleH: 13.0 + (tier - 1) * 1.2 };
    }
    case 'tower':
      return { minX: -4.9, maxX: 4.9, minZ: -4.9, maxZ: 5.1, poleH: 12.2 + (tier - 1) * 1.2 };
    case 'cottage':
    default:
      return {
        minX: -6.9,
        maxX: 6.9,
        minZ: -5.9,
        maxZ: tier >= 5 ? 6.8 : 5.9,
        poleH: 9.8 + (tier - 1) * 0.55,
      };
  }
}

