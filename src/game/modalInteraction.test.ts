import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPlotClick,
  MODAL_BACKDROP_CLOSE_GUARD_MS,
  PLOT_CLICK_DRAG_THRESHOLD_PX,
  ROBLOX_REOPEN_GUARD_MS,
  shouldAcceptRobloxPlotClick,
  shouldCloseOnBackdropClick,
} from './modalInteraction';

test('isPlotClick accepts primary stationary taps and rejects drags, non-primary, multi-touch, and open modals', () => {
  assert.equal(
    isPlotClick({ dx: 0, dy: 0, button: 0, isMultiTouch: false, isModalOpen: false }),
    true
  );
  assert.equal(
    isPlotClick({
      dx: PLOT_CLICK_DRAG_THRESHOLD_PX,
      dy: 0,
      button: 0,
      isMultiTouch: false,
      isModalOpen: false,
    }),
    true
  );
  // Dragging past 6px orbits the camera instead of selecting a building
  assert.equal(
    isPlotClick({ dx: 5, dy: 5, button: 0, isMultiTouch: false, isModalOpen: false }),
    false
  );
  // Right/middle mouse buttons must never open a plot modal
  assert.equal(
    isPlotClick({ dx: 0, dy: 0, button: 2, isMultiTouch: false, isModalOpen: false }),
    false
  );
  assert.equal(
    isPlotClick({ dx: 0, dy: 0, button: 1, isMultiTouch: false, isModalOpen: false }),
    false
  );
  // Multi-touch pinch zoom must never open a plot modal
  assert.equal(
    isPlotClick({ dx: 0, dy: 0, button: 0, isMultiTouch: true, isModalOpen: false }),
    false
  );
  // Already open modal blocks background picking
  assert.equal(
    isPlotClick({ dx: 0, dy: 0, button: 0, isMultiTouch: false, isModalOpen: true }),
    false
  );
});

test('shouldCloseOnBackdropClick blocks ghost clicks from canvas taps and drags from inside modal', () => {
  // Mobile Chrome synthesized ghost click right after canvas tap -> pointerdown was NOT on backdrop
  assert.equal(
    shouldCloseOnBackdropClick({
      targetIsBackdrop: true,
      pointerDownOnBackdrop: false,
      elapsedSinceOpenMs: 500,
    }),
    false
  );
  // Click inside the parchment card must never close the modal
  assert.equal(
    shouldCloseOnBackdropClick({
      targetIsBackdrop: false,
      pointerDownOnBackdrop: true,
      elapsedSinceOpenMs: 500,
    }),
    false
  );
  // Click arriving immediately after open (within guard window) must not dismiss modal
  assert.equal(
    shouldCloseOnBackdropClick({
      targetIsBackdrop: true,
      pointerDownOnBackdrop: true,
      elapsedSinceOpenMs: MODAL_BACKDROP_CLOSE_GUARD_MS - 1,
    }),
    false
  );
  // Deliberate click starting and ending on backdrop after guard window closes modal
  assert.equal(
    shouldCloseOnBackdropClick({
      targetIsBackdrop: true,
      pointerDownOnBackdrop: true,
      elapsedSinceOpenMs: MODAL_BACKDROP_CLOSE_GUARD_MS,
    }),
    true
  );
});

test('shouldAcceptRobloxPlotClick blocks click-through when modal is open or just closed', () => {
  assert.equal(
    shouldAcceptRobloxPlotClick({ isModalOpen: true, elapsedSinceCloseMs: 1000 }),
    false
  );
  assert.equal(
    shouldAcceptRobloxPlotClick({
      isModalOpen: false,
      elapsedSinceCloseMs: ROBLOX_REOPEN_GUARD_MS - 1,
    }),
    false
  );
  assert.equal(
    shouldAcceptRobloxPlotClick({
      isModalOpen: false,
      elapsedSinceCloseMs: ROBLOX_REOPEN_GUARD_MS,
    }),
    true
  );
});
