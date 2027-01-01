/**
 * Pure decoupled timing & easing math for the smooth cloud wipe transition
 * when visiting another player's kingdom from the Leaderboard or returning home.
 * Shared across Web preview, unit tests, and Roblox Luau timing constants.
 */

export const CLOUD_TRANSITION_TIMINGS = {
  enterMs: 1150,
  holdMs: 750,
  exitMs: 1250,
} as const;

export const CLOUD_TRANSITION_TOTAL_MS =
  CLOUD_TRANSITION_TIMINGS.enterMs +
  CLOUD_TRANSITION_TIMINGS.holdMs +
  CLOUD_TRANSITION_TIMINGS.exitMs;

export type CloudTransitionPhase = 'idle' | 'entering' | 'holding' | 'exiting' | 'done';

export interface CloudTransitionFrame {
  phase: CloudTransitionPhase;
  /** 0 = completely open (sky clear), 1 = completely covered by clouds */
  coverage: number;
  /** Normalized slide offset for left cloud bank (0 = covering center, -1.15 = offscreen left) */
  leftOffset: number;
  /** Normalized slide offset for right cloud bank (0 = covering center, +1.15 = offscreen right) */
  rightOffset: number;
  /** Sky veil opacity behind clouds (0..0.96) */
  veilOpacity: number;
  /** True once the screen is fully blanketed so scene swap happens invisibly */
  shouldSwap: boolean;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function getCloudTransitionFrame(elapsedMs: number): CloudTransitionFrame {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const { enterMs, holdMs, exitMs } = CLOUD_TRANSITION_TIMINGS;
  const holdEnd = enterMs + holdMs;
  const total = holdEnd + exitMs;

  if (t >= total) {
    return {
      phase: 'done',
      coverage: 0,
      leftOffset: -1.15,
      rightOffset: 1.15,
      veilOpacity: 0,
      shouldSwap: true,
    };
  }

  let phase: CloudTransitionPhase;
  let coverage: number;
  let shouldSwap = false;

  if (t < enterMs) {
    phase = 'entering';
    coverage = easeInOutCubic(t / enterMs);
  } else if (t < holdEnd) {
    phase = 'holding';
    coverage = 1;
    shouldSwap = true;
  } else {
    phase = 'exiting';
    coverage = 1 - easeInOutCubic((t - holdEnd) / exitMs);
    shouldSwap = true;
  }

  const dist = (1 - coverage) * 1.15;
  return {
    phase,
    coverage,
    leftOffset: dist === 0 ? 0 : -dist,
    rightOffset: dist,
    veilOpacity: coverage * 0.94,
    shouldSwap,
  };
}
