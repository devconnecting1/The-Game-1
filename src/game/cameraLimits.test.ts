import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUseFreeCamera,
  clampCameraTarget,
  clampFreeCameraAngles,
  computeFreeCameraPosition,
  FREE_CAM_BOUNDS,
  FREE_CAM_MAX_DIST,
  FREE_CAM_MAX_POLAR_RAD,
  FREE_CAM_MAX_YAW_RAD,
  FREE_CAM_MIN_DIST,
  FREE_CAM_MIN_POLAR_RAD,
  getAzimuthFromVectors,
  getPolarFromVectors,
  getZoneFromCameraTarget,
} from './cameraLimits';

test('Bounded free camera covers Base, Terreno, and Globais with strict angle, zoom, and XZ limits', () => {
  assert.equal(canUseFreeCamera(false), true);
  assert.equal(canUseFreeCamera(true), false);

  // Starting Geral preset fits cleanly inside free camera bounds & distance limit
  const geralPos: [number, number, number] = [-2, 118, 128];
  const geralTgt: [number, number, number] = [2, 2, -16];
  const geralDist = Math.hypot(
    geralPos[0] - geralTgt[0],
    geralPos[1] - geralTgt[1],
    geralPos[2] - geralTgt[2]
  );
  const geralAz = getAzimuthFromVectors(geralPos, geralTgt);
  const geralPolar = getPolarFromVectors(geralPos, geralTgt);
  assert.ok(geralDist >= FREE_CAM_MIN_DIST && geralDist <= FREE_CAM_MAX_DIST);
  assert.ok(Math.abs(geralAz) <= FREE_CAM_MAX_YAW_RAD);
  assert.ok(geralPolar >= FREE_CAM_MIN_POLAR_RAD && geralPolar <= FREE_CAM_MAX_POLAR_RAD);

  // XZ target clamping keeps the camera inside the connected valley
  assert.deepEqual(clampCameraTarget(0, 0), { x: 0, z: 0 });
  assert.deepEqual(clampCameraTarget(-500, -500), {
    x: FREE_CAM_BOUNDS.minX,
    z: FREE_CAM_BOUNDS.minZ,
  });
  assert.deepEqual(clampCameraTarget(500, 500), {
    x: FREE_CAM_BOUNDS.maxX,
    z: FREE_CAM_BOUNDS.maxZ,
  });
  assert.deepEqual(clampCameraTarget(Number.NaN, Number.POSITIVE_INFINITY), { x: 0, z: 0 });

  // Angle & distance clamping
  assert.deepEqual(clampFreeCameraAngles(2.5, 0.1, 5), {
    yaw: FREE_CAM_MAX_YAW_RAD,
    polar: FREE_CAM_MIN_POLAR_RAD,
    dist: FREE_CAM_MIN_DIST,
  });
  assert.deepEqual(clampFreeCameraAngles(-2.5, 2.0, 999), {
    yaw: -FREE_CAM_MAX_YAW_RAD,
    polar: FREE_CAM_MAX_POLAR_RAD,
    dist: FREE_CAM_MAX_DIST,
  });

  // Auto-zone detection follows the camera target across all 3 regions
  assert.equal(getZoneFromCameraTarget(2, -16), 'base');
  assert.equal(getZoneFromCameraTarget(54, 124), 'terreno');
  assert.equal(getZoneFromCameraTarget(-75, 124), 'globais');

  // Computed free camera positions always respect distance, yaw, and polar limits
  for (const yaw of [-1.5, -0.49, 0, 0.49, 2.0]) {
    const out = computeFreeCameraPosition([54, FREE_CAM_BOUNDS.targetY, 124], yaw, 0.8, 138);
    const dist = Math.hypot(out[0] - 54, out[1] - FREE_CAM_BOUNDS.targetY, out[2] - 124);
    assert.ok(Math.abs(dist - 138) < 1e-6);
    const az = getAzimuthFromVectors(out, [54, FREE_CAM_BOUNDS.targetY, 124]);
    assert.ok(Math.abs(az) <= FREE_CAM_MAX_YAW_RAD + 1e-6);
  }
});

