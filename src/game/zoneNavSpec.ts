/**
 * Pure decoupled spec & animation math for in-world floating "pixel-art" directional
 * ground navigation markers ("área em forma de aviso") shared 1:1 across Web 3D,
 * Roblox (.rbxlx) export, and unit tests.
 */

import {
  GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  TERRENO_UNLOCK_KEEP_LEVEL,
} from './kingdomState';
import { hex, type PartBuilder, type RGB } from './sceneTypes';

export type NavZoneId = 'base' | 'terreno' | 'globais';

export interface ZoneNavArrowDef {
  id: 'BaseToTerreno' | 'TerrenoToBase' | 'TerrenoToGlobais' | 'GlobaisToTerreno';
  fromZone: NavZoneId;
  targetZone: NavZoneId;
  label: string;
  hint: string;
  x: number;
  z: number;
  yaw: number; // 0=North(-Z), PI=South(+Z), -PI/2=East(+X), PI/2=West(-X)
  unlockKeepLv?: number;
}

export const ZONE_NAV_ARROWS: ZoneNavArrowDef[] = [
  {
    id: 'BaseToTerreno',
    fromZone: 'base',
    targetZone: 'terreno',
    label: 'Terreno',
    hint: 'Lotes externos de produção',
    x: 19.6,
    z: 49.5,
    yaw: Math.PI, // South (+Z) toward South Gate & Terreno
    unlockKeepLv: TERRENO_UNLOCK_KEEP_LEVEL,
  },
  {
    id: 'TerrenoToBase',
    fromZone: 'terreno',
    targetZone: 'base',
    label: 'Base',
    hint: 'Voltar ao Castelo e Muralha',
    x: 54,
    z: 102,
    yaw: 0, // North (-Z) back toward Castle
  },
  {
    id: 'TerrenoToGlobais',
    fromZone: 'terreno',
    targetZone: 'globais',
    label: 'Globais',
    hint: 'Placar Global e Sede da Aliança',
    x: -13,
    z: 132,
    yaw: Math.PI / 2, // West (-X) along OuterAve to Globais
    unlockKeepLv: GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  },
  {
    id: 'GlobaisToTerreno',
    fromZone: 'globais',
    targetZone: 'terreno',
    label: 'Terreno',
    hint: 'Voltar aos lotes externos',
    x: -29,
    z: 132,
    yaw: -Math.PI / 2, // East (+X) along OuterAve to Terreno
    unlockKeepLv: TERRENO_UNLOCK_KEEP_LEVEL,
  },
];

/**
 * 9×9 voxel pixel-art arrow silhouette (tip at row 0 pointing local -Z North):
 *   # = dark slate 1px pixel outline
 *   G = solid royal gold fill (amber when locked)
 */
export const PIXEL_ARROW_GRID: readonly string[] = [
  '....#....',
  '...#G#...',
  '..#GGG#..',
  '.#GGGGG#.',
  '#GGGGGGG#',
  '###GGG###',
  '..#GGG#..',
  '..#GGG#..',
  '..#####..',
];

export const PIXEL_ARROW_CELL = 0.88; // individual voxel pixel width/depth
export const PIXEL_ARROW_THICKNESS = 0.78; // chunky 3D pixel depth (height)
export const ZONE_PAD_GROUND_Y = 0.18; // cleanly clears OuterAve/RoyalRoad top (0.165)
export const ZONE_PAD_SIZE = 10.2;
export const ZONE_ARROW_BASE_Y = 2.15; // hovers clearly above corner posts (0.60)
export const ZONE_ARROW_BOB_AMP = 0.42;
export const ZONE_ARROW_BOB_SPEED = 2.15;
export const ZONE_ARROW_SLIDE_AMP = 0.38;

const NAV_COLORS = {
  outline: hex('#1e2630'),
  matInner: hex('#2d3744'),
  matOuter: hex('#202832'),
  stripeDark: hex('#262f3b'),
  goldFill: hex('#ebb949'),
  goldLocked: hex('#a68b52'),
  chevronBase: hex('#516070'),
} as const;

export function getZoneNavArrowById(id: string): ZoneNavArrowDef | undefined {
  return ZONE_NAV_ARROWS.find((a) => a.id === id);
}

/** Parses `ZoneArrow_<id>_<role>_<seq>` or `ZonePad_<id>_<role>_<seq>` back to its ZoneNavArrowDef. */
export function getZoneNavArrowTarget(partName: string): ZoneNavArrowDef | undefined {
  const m = /^(?:ZoneArrow|ZonePad)_([A-Za-z]+)_/.exec(partName);
  if (!m) return undefined;
  return getZoneNavArrowById(m[1]);
}

/** True only when the arrow belongs to the zone the player is currently viewing. */
export function isZoneNavArrowVisible(def: ZoneNavArrowDef, activeZone: NavZoneId): boolean {
  return def.fromZone === activeZone;
}

export function isZoneArrowPartName(name: string): boolean {
  return name.startsWith('ZoneArrow_');
}

export function isZonePadPartName(name: string): boolean {
  return name.startsWith('ZonePad_');
}

/**
 * Pure looping hover transform for a floating pixel-art arrow:
 *   - Gentle vertical bobbing above the ground notice pad
 *   - Subtle forward directional pulse pointing toward the destination zone
 */
export function getZoneNavArrowTransform(
  elapsedSeconds: number,
  yaw: number
): { offsetX: number; offsetY: number; offsetZ: number } {
  const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
  const phase = t * ZONE_ARROW_BOB_SPEED;
  const offsetY = Math.sin(phase) * ZONE_ARROW_BOB_AMP;
  const slide = Math.sin(phase - 0.65) * ZONE_ARROW_SLIDE_AMP;
  return {
    offsetX: -Math.sin(yaw) * slide,
    offsetY,
    offsetZ: -Math.cos(yaw) * slide,
  };
}

function rotateXZ(lx: number, lz: number, yaw: number): [number, number] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [lx * c + lz * s, -lx * s + lz * c];
}

/**
 * Emits all in-world pixel-art zone transition arrows & hazard/notice ground pads.
 * Uses pure smoothPlastic Parts (zero static neon; zero plotId collision with buildable plots).
 */
export function addZoneNavArrows(b: PartBuilder, keepLevel = 1): void {
  const rows = PIXEL_ARROW_GRID.length;
  const cols = PIXEL_ARROW_GRID[0].length;
  const halfR = (rows - 1) / 2;
  const halfC = (cols - 1) / 2;

  for (const def of ZONE_NAV_ARROWS) {
    const locked = def.unlockKeepLv !== undefined && keepLevel < def.unlockKeepLv;
    const fillCol: RGB = locked ? NAV_COLORS.goldLocked : NAV_COLORS.goldFill;
    const borderCol: RGB = locked ? NAV_COLORS.goldLocked : NAV_COLORS.goldFill;
    const padPrefix = `ZonePad_${def.id}_`;
    const arrowPrefix = `ZoneArrow_${def.id}_`;

    // === NOTICE / WARNING GROUND PAD ("área em forma de aviso") ===
    const baseY = ZONE_PAD_GROUND_Y;
    const padH = ZONE_PAD_SIZE;
    // Stepped dark slate foundation mat
    b.boxOn(`${padPrefix}Base`, def.x, baseY, def.z, padH + 0.5, 0.14, padH + 0.5, NAV_COLORS.matOuter, 'smoothPlastic', {
      canCollide: false,
      rotation: [0, def.yaw, 0],
    });
    b.boxOn(`${padPrefix}Inner`, def.x, baseY + 0.14, def.z, padH - 1.5, 0.06, padH - 1.5, NAV_COLORS.matInner, 'smoothPlastic', {
      canCollide: false,
      rotation: [0, def.yaw, 0],
    });

    // Subtle directional chevron guide embedded into the dark mat
    for (const [cx, cz] of [
      [0, -2.5],
      [-1.0, -1.6],
      [1.0, -1.6],
      [-1.9, -0.7],
      [1.9, -0.7],
      [0, 1.3],
      [0, 2.3],
    ]) {
      const [wx, wz] = rotateXZ(cx, cz, def.yaw);
      b.boxOn(`${padPrefix}Chev`, def.x + wx, baseY + 0.2, def.z + wz, 0.85, 0.05, 0.85, NAV_COLORS.chevronBase, 'smoothPlastic', {
        canCollide: false,
        rotation: [0, def.yaw, 0],
      });
    }

    // Alternating hazard/notice perimeter warning stripes (gold & dark slate)
    const segCount = 5;
    const innerSpan = padH - 1.0;
    const segLen = innerSpan / segCount;
    const edgeOff = padH / 2 - 0.36;
    for (let i = 0; i < segCount; i++) {
      const along = -innerSpan / 2 + segLen * (i + 0.5);
      const col = i % 2 === 0 ? borderCol : NAV_COLORS.stripeDark;
      // North & South edges (local X varies)
      for (const sz of [-edgeOff, edgeOff]) {
        const [wx, wz] = rotateXZ(along, sz, def.yaw);
        b.boxOn(`${padPrefix}Stripe`, def.x + wx, baseY + 0.14, def.z + wz, segLen, 0.1, 0.72, col, 'smoothPlastic', {
          canCollide: false,
          rotation: [0, def.yaw, 0],
        });
      }
      // West & East edges (local Z varies)
      for (const sx of [-edgeOff, edgeOff]) {
        const [wx, wz] = rotateXZ(sx, along, def.yaw);
        b.boxOn(`${padPrefix}Stripe`, def.x + wx, baseY + 0.14, def.z + wz, 0.72, 0.1, segLen, col, 'smoothPlastic', {
          canCollide: false,
          rotation: [0, def.yaw, 0],
        });
      }
    }

    // 4 small corner marker blocks framing the notice area
    const cornerOff = padH / 2 - 0.12;
    for (const sx of [-cornerOff, cornerOff]) {
      for (const sz of [-cornerOff, cornerOff]) {
        const [wx, wz] = rotateXZ(sx, sz, def.yaw);
        b.boxOn(`${padPrefix}Corner`, def.x + wx, baseY + 0.14, def.z + wz, 0.88, 0.28, 0.88, borderCol, 'smoothPlastic', {
          canCollide: false,
          rotation: [0, def.yaw, 0],
        });
      }
    }

    // === FLOATING 3D PIXEL-ART ARROW (chunky voxel grid of individual Parts) ===
    for (let r = 0; r < rows; r++) {
      const line = PIXEL_ARROW_GRID[r];
      for (let c = 0; c < cols; c++) {
        const ch = line[c];
        if (ch === '.') continue;
        const lx = (c - halfC) * PIXEL_ARROW_CELL;
        const lz = (r - halfR) * PIXEL_ARROW_CELL;
        const [wx, wz] = rotateXZ(lx, lz, def.yaw);
        const col: RGB = ch === '#' ? NAV_COLORS.outline : fillCol;
        const nameTag = ch === '#' ? `${arrowPrefix}Out` : `${arrowPrefix}Fill`;
        b.box(
          nameTag,
          def.x + wx,
          ZONE_ARROW_BASE_Y,
          def.z + wz,
          PIXEL_ARROW_CELL,
          PIXEL_ARROW_THICKNESS,
          PIXEL_ARROW_CELL,
          col,
          'smoothPlastic',
          {
            canCollide: false,
            rotation: [0, def.yaw, 0],
          }
        );
      }
    }
  }
}
