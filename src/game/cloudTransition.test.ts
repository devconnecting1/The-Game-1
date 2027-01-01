import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOUD_TRANSITION_TIMINGS,
  CLOUD_TRANSITION_TOTAL_MS,
  getCloudTransitionFrame,
} from './cloudTransition';

test('cloud transition eases smoothly and slowly from open -> covered -> swap -> parted open', () => {
  assert.ok(CLOUD_TRANSITION_TIMINGS.enterMs >= 1000);
  assert.ok(CLOUD_TRANSITION_TIMINGS.holdMs >= 700);
  assert.ok(CLOUD_TRANSITION_TIMINGS.exitMs >= 1000);
  assert.ok(CLOUD_TRANSITION_TOTAL_MS >= 3000);

  const start = getCloudTransitionFrame(0);
  assert.equal(start.phase, 'entering');
  assert.equal(start.coverage, 0);
  assert.equal(start.shouldSwap, false);
  assert.ok(start.leftOffset < -1);
  assert.ok(start.rightOffset > 1);

  const midEnter = getCloudTransitionFrame(CLOUD_TRANSITION_TIMINGS.enterMs * 0.5);
  assert.equal(midEnter.phase, 'entering');
  assert.ok(midEnter.coverage > 0.3 && midEnter.coverage < 0.7);
  assert.equal(midEnter.shouldSwap, false);

  const hold = getCloudTransitionFrame(
    CLOUD_TRANSITION_TIMINGS.enterMs + CLOUD_TRANSITION_TIMINGS.holdMs * 0.5
  );
  assert.equal(hold.phase, 'holding');
  assert.equal(hold.coverage, 1);
  assert.equal(hold.leftOffset, 0);
  assert.equal(hold.rightOffset, 0);
  assert.equal(hold.shouldSwap, true);

  const midExit = getCloudTransitionFrame(
    CLOUD_TRANSITION_TIMINGS.enterMs +
      CLOUD_TRANSITION_TIMINGS.holdMs +
      CLOUD_TRANSITION_TIMINGS.exitMs * 0.5
  );
  assert.equal(midExit.phase, 'exiting');
  assert.ok(midExit.coverage > 0.3 && midExit.coverage < 0.7);
  assert.equal(midExit.shouldSwap, true);

  const done = getCloudTransitionFrame(CLOUD_TRANSITION_TOTAL_MS);
  assert.equal(done.phase, 'done');
  assert.equal(done.coverage, 0);
  assert.equal(done.veilOpacity, 0);
  assert.equal(done.shouldSwap, true);
});
