/**
 * Pure interaction guards for plot picking, modal backdrop dismissal, and
 * Roblox ClickDetector debounce — shared between UI components and unit tests.
 */

export const PLOT_CLICK_DRAG_THRESHOLD_PX = 6;
export const MODAL_BACKDROP_CLOSE_GUARD_MS = 280;
export const ROBLOX_REOPEN_GUARD_MS = 180;

export interface PlotClickCheckInput {
  dx: number;
  dy: number;
  button: number;
  isMultiTouch: boolean;
  isModalOpen: boolean;
  dragThresholdPx?: number;
}

export function isPlotClick({
  dx,
  dy,
  button,
  isMultiTouch,
  isModalOpen,
  dragThresholdPx = PLOT_CLICK_DRAG_THRESHOLD_PX,
}: PlotClickCheckInput): boolean {
  if (button !== 0) return false;
  if (isMultiTouch) return false;
  if (isModalOpen) return false;
  return Math.hypot(dx, dy) <= dragThresholdPx;
}

export interface BackdropClickCheckInput {
  targetIsBackdrop: boolean;
  pointerDownOnBackdrop: boolean;
  elapsedSinceOpenMs: number;
  guardMs?: number;
}

/**
 * Only dismiss a modal when the click both started and ended on the backdrop
 * AND after a short mount guard so synthesized mobile ghost clicks emitted
 * after a canvas tap cannot immediately close the newly opened modal.
 */
export function shouldCloseOnBackdropClick({
  targetIsBackdrop,
  pointerDownOnBackdrop,
  elapsedSinceOpenMs,
  guardMs = MODAL_BACKDROP_CLOSE_GUARD_MS,
}: BackdropClickCheckInput): boolean {
  if (!targetIsBackdrop) return false;
  if (!pointerDownOnBackdrop) return false;
  return elapsedSinceOpenMs >= guardMs;
}

export interface RobloxPlotClickCheckInput {
  isModalOpen: boolean;
  elapsedSinceCloseMs: number;
  guardMs?: number;
}

export function shouldAcceptRobloxPlotClick({
  isModalOpen,
  elapsedSinceCloseMs,
  guardMs = ROBLOX_REOPEN_GUARD_MS,
}: RobloxPlotClickCheckInput): boolean {
  if (isModalOpen) return false;
  return elapsedSinceCloseMs >= guardMs;
}
