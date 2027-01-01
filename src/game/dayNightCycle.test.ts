import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceClockTime,
  advanceCloudX,
  CLOUD_CLUSTERS,
  CLOUD_OUTER_OPACITY,
  CLOUD_REGION_OPACITY,
  CLOUD_WRAP_MAX_X,
  CLOUD_WRAP_MIN_X,
  computeCloudOpacity,
  DAY_DURATION_SECONDS,
  formatClockTime,
  FULL_CYCLE_SECONDS,
  getDayNightLighting,
  getDayPhase,
  getGlobalSyncedClockTime,
  getLampFactor,
  getLeaderboardStarGlow,
  getLeaderboardStarTransform,
  INITIAL_CLOCK_TIME,
  NIGHT_DURATION_SECONDS,
  REGION_LIGHT_ANCHORS,
  REGION_STREET_LAMPS,
  STAR_BOB_AMPLITUDE,
  STAR_BOB_SPEED,
  wrapClockTime,
} from './dayNightCycle';

test('day/night cycle lasts exactly 10 minutes of day and 10 minutes of night', () => {
  assert.equal(DAY_DURATION_SECONDS, 600);
  assert.equal(NIGHT_DURATION_SECONDS, 600);
  assert.equal(FULL_CYCLE_SECONDS, 1200);

  // Starting at 06:00, after 600s it should reach 18:00 (end of day)
  const sunset = advanceClockTime(6, 600);
  assert.ok(Math.abs(sunset - 18) < 1e-9, `expected 18:00, got ${sunset}`);

  // After another 600s it wraps cleanly back to 06:00 (end of night)
  const nextDawn = advanceClockTime(sunset, 600);
  assert.ok(Math.abs(nextDawn - 6) < 1e-9, `expected 06:00, got ${nextDawn}`);

  // Full 1200s loop preserves exact hour
  assert.ok(Math.abs(advanceClockTime(13.4, 1200) - 13.4) < 1e-9);
});

test('wrapClockTime, formatClockTime, and getDayPhase stay consistent across 24h', () => {
  assert.equal(wrapClockTime(-2), 22);
  assert.equal(wrapClockTime(26.5), 2.5);
  assert.equal(formatClockTime(6.5), '06:30');
  assert.equal(formatClockTime(23.75), '23:45');

  assert.equal(getDayPhase(6.2), 'amanhecer');
  assert.equal(getDayPhase(13.4), 'dia');
  assert.equal(getDayPhase(17.5), 'entardecer');
  assert.equal(getDayPhase(23.5), 'noite');
  assert.equal(getDayPhase(2.0), 'noite');
});

test('night lighting stays moonlit and clearly readable for strategy gameplay', () => {
  const day = getDayNightLighting(13.4);
  const night = getDayNightLighting(0);
  const dusk = getDayNightLighting(17.5);

  assert.equal(day.isDay, true);
  assert.equal(day.starOpacity, 0);
  assert.equal(day.nightGlowFactor, 0);

  assert.equal(night.isDay, false);
  assert.ok(night.starOpacity > 0.8, 'stars should be visible at midnight');
  assert.ok(night.moonDiscOpacity > 0.7, 'moon disc should glow at midnight');
  assert.ok(night.sunIntensity >= 0.7, 'moonlight must stay readable');
  assert.ok(night.hemiIntensity >= 0.7, 'ambient fill must stay readable at night');
  assert.ok(night.exposure >= 0.9, 'exposure must never crush shadows to black');
  assert.ok(night.nightGlowFactor > 0.9, 'windows and braziers should glow warmer at night');

  assert.ok(dusk.sunColor[0] > dusk.sunColor[2], 'golden hour sun should be warm');
  assert.ok(dusk.skyHorizon[0] > dusk.skyTop[0], 'sunset horizon should glow warm');
});

test('clouds stay low, drift slowly, wrap cleanly, and fade over Base & Terreno', () => {
  assert.ok(CLOUD_CLUSTERS.length >= 6);
  for (const c of CLOUD_CLUSTERS) {
    assert.ok(c.y >= 42 && c.y <= 56, `cloud ${c.id} height ${c.y} should be lowered to 42..56`);
    assert.ok(c.speed > 1.5 && c.speed <= 4.0, `cloud ${c.id} should drift slowly`);
  }

  // Wrapping along +X
  const wrapped = advanceCloudX(CLOUD_WRAP_MAX_X - 1, 5, 1);
  assert.ok(wrapped >= CLOUD_WRAP_MIN_X && wrapped < CLOUD_WRAP_MIN_X + 10);

  // Fade behavior over Base (0, 0), Terreno (54, 134), and outside valley (-180, -140)
  const overBase = computeCloudOpacity(0, 0);
  const overTerreno = computeCloudOpacity(54, 134);
  const outside = computeCloudOpacity(-180, -140);

  assert.ok(Math.abs(overBase - CLOUD_REGION_OPACITY) < 1e-6);
  assert.ok(Math.abs(overTerreno - CLOUD_REGION_OPACITY) < 1e-6);
  assert.ok(Math.abs(outside - CLOUD_OUTER_OPACITY) < 1e-6);
  assert.ok(Math.abs(computeCloudOpacity(-75, 124) - CLOUD_REGION_OPACITY) < 1e-6);
  assert.ok(overBase < 0.4, 'clouds over buildings must stay see-through so roofs remain readable');
  assert.ok(outside > overBase * 2.2, 'clouds outside village should be noticeably more visible');
});

test('region street lamps turn off during day, ramp smoothly at dusk/dawn, and stay softly lit at night', () => {
  assert.equal(REGION_STREET_LAMPS.length, 20);
  assert.ok(REGION_LIGHT_ANCHORS.length <= 8, 'keep WebGL light count low and globalized');

  assert.equal(getLampFactor(12.0), 0);
  assert.equal(getLampFactor(17.25), 0);
  const duskMid = getLampFactor(18.0);
  assert.ok(duskMid > 0.3 && duskMid < 0.7, `expected mid dusk ramp, got ${duskMid}`);
  assert.equal(getLampFactor(18.75), 1);
  assert.equal(getLampFactor(0.0), 1);
  assert.equal(getLampFactor(5.25), 1);
  const dawnMid = getLampFactor(6.0);
  assert.ok(dawnMid > 0.3 && dawnMid < 0.7, `expected mid dawn ramp, got ${dawnMid}`);
  assert.equal(getLampFactor(6.75), 0);
});

test('Leaderboard floating star bobs and rotates smoothly in loop and glows only at night', () => {
  const period = (Math.PI * 2) / STAR_BOB_SPEED;
  const t0 = getLeaderboardStarTransform(0);
  const tQuarter = getLeaderboardStarTransform(period / 4);
  const tHalf = getLeaderboardStarTransform(period / 2);
  const tFull = getLeaderboardStarTransform(period);

  assert.ok(Math.abs(t0.offsetY) < 1e-6);
  assert.ok(Math.abs(tQuarter.offsetY - STAR_BOB_AMPLITUDE) < 1e-4);
  assert.ok(Math.abs(tHalf.offsetY) < 1e-4);
  assert.ok(Math.abs(tFull.offsetY - t0.offsetY) < 1e-4, 'bob loop must close seamlessly');
  assert.ok(tQuarter.yawRad > t0.yawRad && tFull.yawRad > tQuarter.yawRad);
  assert.ok(tFull.yawRad >= 0 && tFull.yawRad < Math.PI * 2);

  // Strictly zero glow in daylight, full glow at night, smooth transitions at dusk/dawn
  assert.equal(getLeaderboardStarGlow(10.0), 0);
  assert.equal(getLeaderboardStarGlow(13.4), 0);
  assert.equal(getLeaderboardStarGlow(17.25), 0);
  assert.ok(getLeaderboardStarGlow(18.0) > 0.3 && getLeaderboardStarGlow(18.0) < 0.7);
  assert.equal(getLeaderboardStarGlow(22.0), 1);
  assert.equal(getLeaderboardStarGlow(2.0), 1);
  assert.ok(getLeaderboardStarGlow(6.0) > 0.3 && getLeaderboardStarGlow(6.0) < 0.7);
  assert.equal(getLeaderboardStarGlow(6.75), 0);
});

test('getGlobalSyncedClockTime syncs identically across servers/players and wraps cleanly every 1200s', () => {
  const epochA = 1798765432;
  const t1 = getGlobalSyncedClockTime(epochA);
  const t2 = getGlobalSyncedClockTime(epochA);
  assert.equal(t1, t2, 'same UTC epoch must produce identical lighting hour across servers');
  assert.ok(t1 >= 0 && t1 < 24);

  // 600s later advances exactly 12 game hours (day <-> night)
  const halfCycle = getGlobalSyncedClockTime(epochA + DAY_DURATION_SECONDS);
  assert.ok(Math.abs(wrapClockTime(halfCycle - t1) - 12) < 1e-9);

  // 1200s later returns to identical time
  const fullCycle = getGlobalSyncedClockTime(epochA + FULL_CYCLE_SECONDS);
  assert.ok(Math.abs(fullCycle - t1) < 1e-9);

  // Zero and non-finite inputs remain safe
  assert.equal(getGlobalSyncedClockTime(0), INITIAL_CLOCK_TIME);
  assert.equal(getGlobalSyncedClockTime(Number.NaN), INITIAL_CLOCK_TIME);
});
