/**
 * Shared pure bounded free-camera limits across Base, Terreno & Globais (Web + Roblox parity).
 * Players can freely pan, zoom, and gently rotate inside the connected playable valley
 * while angle, distance, and XZ target bounds prevent clipping underground or seeing outer void.
 */

export type CameraZoneId = 'base' | 'terreno' | 'globais';

export const FREE_CAM_BOUNDS = {
  minX: -98,
  maxX: 108,
  minZ: -68,
  maxZ: 152,
  targetY: 2,
} as const;

export const FREE_CAM_MAX_YAW_RAD = 0.49; // ~28 degrees left/right
export const FREE_CAM_MIN_POLAR_RAD = 0.42; // ~24 degrees from vertical (66° elevation)
export const FREE_CAM_MAX_POLAR_RAD = 1.01; // ~58 degrees from vertical (32° elevation)
export const FREE_CAM_MIN_DIST = 44; // close-up without clipping inside walls
export const FREE_CAM_MAX_DIST = 195; // wide valley view covering starting Geral preset (184.95)
export const FREE_CAM_PAN_SPEED = 0.16; // world units per px drag (scaled by dist / 140)
export const FREE_CAM_KEY_SPEED = 110; // world units per second (WASD / arrows)
export const FREE_CAM_ORBIT_SENS = 0.0046; // radians per px drag
export const FREE_CAM_ZOOM_STEP = 14; // world units per wheel notch
export const FREE_CAM_SMOOTH_RATE = 7.5;

export function clampCameraTarget(x: number, z: number): { x: number; z: number } {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  return {
    x: Math.max(FREE_CAM_BOUNDS.minX, Math.min(FREE_CAM_BOUNDS.maxX, safeX)),
    z: Math.max(FREE_CAM_BOUNDS.minZ, Math.min(FREE_CAM_BOUNDS.maxZ, safeZ)),
  };
}

export function clampFreeCameraAngles(
  yaw: number,
  polar: number,
  dist: number
): { yaw: number; polar: number; dist: number } {
  const safeYaw = Number.isFinite(yaw) ? yaw : 0;
  const safePolar = Number.isFinite(polar) ? polar : 0.85;
  const safeDist = Number.isFinite(dist) ? dist : 140;
  return {
    yaw: Math.max(-FREE_CAM_MAX_YAW_RAD, Math.min(FREE_CAM_MAX_YAW_RAD, safeYaw)),
    polar: Math.max(FREE_CAM_MIN_POLAR_RAD, Math.min(FREE_CAM_MAX_POLAR_RAD, safePolar)),
    dist: Math.max(FREE_CAM_MIN_DIST, Math.min(FREE_CAM_MAX_DIST, safeDist)),
  };
}

export function getZoneFromCameraTarget(x: number, z: number): CameraZoneId {
  if (z < 76) return 'base';
  if (x < -18) return 'globais';
  return 'terreno';
}

export function canUseFreeCamera(isModalOpen: boolean): boolean {
  return !isModalOpen;
}

export function getAzimuthFromVectors(
  pos: [number, number, number],
  target: [number, number, number]
): number {
  return Math.atan2(pos[0] - target[0], pos[2] - target[2]);
}

export function getPolarFromVectors(
  pos: [number, number, number],
  target: [number, number, number]
): number {
  const dx = pos[0] - target[0];
  const dy = pos[1] - target[1];
  const dz = pos[2] - target[2];
  const r = Math.hypot(dx, dy, dz);
  if (r <= 1e-6) return Math.PI / 4;
  return Math.acos(Math.max(-1, Math.min(1, dy / r)));
}

export function computeFreeCameraPosition(
  target: [number, number, number],
  yaw: number,
  polar: number,
  dist: number
): [number, number, number] {
  const c = clampFreeCameraAngles(yaw, polar, dist);
  const sinP = Math.sin(c.polar);
  return [
    target[0] + Math.sin(c.yaw) * sinP * c.dist,
    target[1] + Math.cos(c.polar) * c.dist,
    target[2] + Math.cos(c.yaw) * sinP * c.dist,
  ];
}

