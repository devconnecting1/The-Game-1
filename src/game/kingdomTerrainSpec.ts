import { CLOUD_CLUSTERS, cloudPuffs, computeCloudOpacity, REGION_STREET_LAMPS } from './dayNightCycle';
import { addFrontierWall } from './kingdomBuildingsSpec';
import {
  addHighlands,
  addValleyMountains,
  backRidgeMassifs,
  EAST_MTNS,
  HIGHLAND_TOP,
  isOnHighland,
  NORTH_MTNS,
  VALLEY_EDGE,
  WEST_MTNS,
} from './kingdomMountains';
import { findClippingParts } from './overlap';
import { addRoadSign, addVillageProps, FARM_FIELDS, villagePropFootprints } from './kingdomVillageProps';
import { hash2, KPAL, PartBuilder, type RGB, type ScenePartSpec } from './sceneTypes';

interface RoadTrim {
  curb: number;
  surf: number;
  cent: number;
}

const ZERO_TRIM: RoadTrim = { curb: 0, surf: 0, cent: 0 };
/** Exact edge-to-edge trim matching addPlotFoundation's 0.7-step layers (curb/base/top). */
const FOUND_JOIN_TRIM: RoadTrim = { curb: 0, surf: -0.7, cent: -1.4 };

export interface PlotFoundationDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  entranceSide: 'south' | 'north' | 'east' | 'west';
}

/**
 * Single source of truth for stepped stone foundation courtyards under ALL 22 plots
 * (matches KeepPlaza y = 0.05..0.11..0.17..0.20 layer stack & road curb width 0.7).
 */
export const PLOT_FOUNDATIONS: PlotFoundationDef[] = [
  { id: 'centro', x: 0, z: 0, w: 25.0, d: 27.6, entranceSide: 'south' },
  { id: 'cozinha', x: -36, z: -19, w: 17.4, d: 14.6, entranceSide: 'south' },
  { id: 'casa1', x: 10, z: -38, w: 15.6, d: 12.2, entranceSide: 'south' },
  { id: 'casa2', x: 40, z: -22, w: 15.6, d: 12.8, entranceSide: 'south' },
  { id: 'moinho', x: -56, z: -62, w: 15.6, d: 12.6, entranceSide: 'south' },
  { id: 'salao', x: 0, z: -68, w: 25.6, d: 18.2, entranceSide: 'south' },
  { id: 'serraria', x: 54, z: -66, w: 17.4, d: 15.0, entranceSide: 'south' },
  { id: 'fundicao', x: 80, z: -30, w: 20.6, d: 17.2, entranceSide: 'south' },
  { id: 'quartel', x: -68, z: -20, w: 17.0, d: 14.6, entranceSide: 'south' },
  { id: 'casa3', x: -62, z: 22, w: 15.6, d: 13.0, entranceSide: 'south' },
  { id: 'casa4', x: -40, z: 52, w: 15.6, d: 13.0, entranceSide: 'north' },
  { id: 'torre1', x: 6, z: 54, w: 11.0, d: 11.0, entranceSide: 'east' },
  { id: 'torre2', x: -32, z: 22, w: 11.0, d: 11.0, entranceSide: 'north' },
  { id: 'torre3', x: 44, z: 28, w: 11.0, d: 11.0, entranceSide: 'west' },
  { id: 'torre4', x: -28, z: -68, w: 11.0, d: 11.0, entranceSide: 'south' },
  { id: 'torre5', x: 28, z: -68, w: 11.0, d: 11.0, entranceSide: 'south' },
  { id: 'terreno1', x: 2, z: 118, w: 20.8, d: 17.6, entranceSide: 'south' },
  { id: 'terreno2', x: 26, z: 118, w: 20.8, d: 17.6, entranceSide: 'south' },
  { id: 'terreno3', x: 14, z: 148, w: 20.8, d: 17.6, entranceSide: 'north' },
  { id: 'terreno4', x: 82, z: 118, w: 20.8, d: 17.6, entranceSide: 'south' },
  { id: 'terreno5', x: 106, z: 118, w: 20.8, d: 17.6, entranceSide: 'south' },
  { id: 'terreno6', x: 94, z: 148, w: 20.8, d: 17.6, entranceSide: 'north' },
  { id: 'placar', x: -96, z: 118, w: 20.0, d: 17.6, entranceSide: 'south' },
  { id: 'alianca', x: -54, z: 118, w: 22.0, d: 17.6, entranceSide: 'south' },
];

function addPlotFoundation(b: PartBuilder, f: PlotFoundationDef): void {
  if (f.id === 'centro') return; // emitted explicitly as KeepPlaza with 1.0 step framing
  b.boxOn(`${f.id}FoundCurb`, f.x, 0.05, f.z, f.w, 0.06, f.d, KPAL.pathMid, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn(
    `${f.id}FoundBase`,
    f.x,
    0.11,
    f.z,
    f.w - 1.4,
    0.06,
    f.d - 1.4,
    KPAL.apronDark,
    'smoothPlastic',
    { canCollide: false }
  );
  b.boxOn(
    `${f.id}FoundTop`,
    f.x,
    0.17,
    f.z,
    f.w - 2.8,
    0.03,
    f.d - 2.8,
    KPAL.apronStone,
    'smoothPlastic',
    { canCollide: false }
  );
}

function halfSizes(width: number): RoadTrim {
  return {
    curb: width / 2 + 0.7,
    surf: width / 2,
    cent: Math.max(1.2, width * 0.56) / 2,
  };
}

/**
 * Flush-trimmed 3-layer zero-Z-fighting axis-aligned road segment:
 *   Layer 0 (y 0.05..0.11): soft dirt curb shoulder (width + 1.4)
 *   Layer 1 (y 0.11..0.17): main packed sandy-earth surface (width)
 *   Layer 2 (y 0.17..0.20): continuous sunlit center track (width * 0.56)
 * Positive start/end trim values shorten a layer flush against a perpendicular main road;
 * negative trim values extend a layer around a 90° L-corner cleanly with ZERO overlap!
 */
function addAxisRoad(
  b: PartBuilder,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width: number,
  name = 'Road',
  opts?: {
    cobblestone?: boolean;
    startTrim?: RoadTrim;
    endTrim?: RoadTrim;
  }
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const rawLen = Math.hypot(dx, dz);
  if (rawLen < 0.2) return;
  const ux = dx / rawLen;
  const uz = dz / rawLen;
  const horiz = Math.abs(dx) >= Math.abs(dz);
  const st = opts?.startTrim ?? ZERO_TRIM;
  const et = opts?.endTrim ?? ZERO_TRIM;

  const emitLayer = (
    suffix: string,
    yBottom: number,
    height: number,
    layerWidth: number,
    color: RGB,
    tStart: number,
    tEnd: number
  ) => {
    const len = rawLen - tStart - tEnd;
    if (len < 0.05) return;
    const mid = tStart + len / 2;
    const cx = x1 + ux * mid;
    const cz = z1 + uz * mid;
    const sx = horiz ? len : layerWidth;
    const sz = horiz ? layerWidth : len;
    b.boxOn(`${name}${suffix}`, cx, yBottom, cz, sx, height, sz, color, 'smoothPlastic', {
      canCollide: false,
    });
  };

  const h = halfSizes(width);
  emitLayer('Curb', 0.05, 0.06, h.curb * 2, KPAL.pathMid, st.curb, et.curb);
  emitLayer('Surface', 0.11, 0.06, h.surf * 2, KPAL.pathBase, st.surf, et.surf);
  emitLayer('Center', 0.17, 0.03, h.cent * 2, KPAL.pathLight, st.cent, et.cent);

  if (opts?.cobblestone) {
    const usableStart = st.cent + 1.5;
    const usableEnd = rawLen - et.cent - 1.5;
    const usableLen = usableEnd - usableStart;
    if (usableLen >= 4) {
      const px = -uz;
      const pz = ux;
      const count = Math.floor(usableLen / 4.8);
      for (let i = 1; i <= count; i++) {
        const dist = usableStart + (i / (count + 1)) * usableLen;
        const side = i % 2 === 0 ? 0.72 : -0.72;
        const sx = x1 + ux * dist + px * side;
        const sz = z1 + uz * dist + pz * side;
        b.boxOn(
          'RoadStone',
          sx,
          0.2,
          sz,
          horiz ? 2.0 : 1.35,
          0.025,
          horiz ? 1.35 : 2.0,
          i % 3 === 0 ? KPAL.apronDark : KPAL.apronStone,
          'smoothPlastic',
          { canCollide: false }
        );
      }
    }
  }
}

/**
 * Clean 3-layer angled road segment (with optional tiny yLift to eliminate coplanar Z-fighting
 * at non-orthogonal diagonal bends without visible stepping from strategy camera height).
 */
function addRoadSegment(
  b: PartBuilder,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width: number,
  name = 'Road',
  cobblestone = false,
  yLift = 0
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.4) return;
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;
  const yaw = -Math.atan2(dz, dx);

  b.boxOn(`${name}Curb`, cx, 0.05 + yLift, cz, len, 0.055, width + 1.4, KPAL.pathMid, 'smoothPlastic', {
    rotation: [0, yaw, 0],
    canCollide: false,
  });
  b.boxOn(`${name}Surface`, cx, 0.11 + yLift, cz, len, 0.055, width, KPAL.pathBase, 'smoothPlastic', {
    rotation: [0, yaw, 0],
    canCollide: false,
  });
  b.boxOn(
    `${name}Center`,
    cx,
    0.17 + yLift,
    cz,
    len,
    0.026,
    Math.max(1.2, width * 0.56),
    KPAL.pathLight,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
      canCollide: false,
    }
  );

  if (cobblestone && len >= 6) {
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    const count = Math.floor(len / 4.8);
    for (let i = 1; i <= count; i++) {
      const dist = (i / (count + 1)) * len;
      const side = i % 2 === 0 ? 0.72 : -0.72;
      const sx = x1 + ux * dist + px * side;
      const sz = z1 + uz * dist + pz * side;
      b.boxOn(
        'RoadStone',
        sx,
        0.2 + yLift,
        sz,
        2.0,
        0.024,
        1.35,
        i % 3 === 0 ? KPAL.apronDark : KPAL.apronStone,
        'smoothPlastic',
        { rotation: [0, yaw, 0], canCollide: false }
      );
    }
  }
}

/** Junta redonda entre dois trechos de caminho (um disco por camada). */
function addSingleRoadCap(
  b: PartBuilder,
  name: string,
  x: number,
  z: number,
  width: number,
  yaw: number,
  yLift = 0
): void {
  const h = halfSizes(width);
  const disc = (suffix: string, y: number, height: number, d: number, color: RGB) =>
    b.boxOn(`${name}${suffix}`, x, y + yLift, z, d, height, d, color, 'smoothPlastic', {
      rotation: [0, yaw, 0],
      canCollide: false,
      shape: 'cylinder',
    });
  disc('Joint', 0.05, 0.055, h.curb * 2, KPAL.pathMid);
  disc('JointTop', 0.11, 0.055, h.surf * 2, KPAL.pathBase);
  disc('JointHi', 0.17, 0.026, h.cent * 2, KPAL.pathLight);
}

/** Diagonal polyline using non-competing micro-staggered caps & segments (zero Z-fighting!). */
function addRoadPolyline(
  b: PartBuilder,
  pts: Array<[number, number]>,
  width: number,
  name: string,
  cobblestone = false
): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const lift = i % 2 === 0 ? 0 : 0.004;
    addRoadSegment(b, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width, name, cobblestone, lift);
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const [vx, vz] = pts[i];
    const [px, pz] = pts[i - 1];
    const [nx, nz] = pts[i + 1];
    const a1 = Math.atan2(vz - pz, vx - px);
    const a2 = Math.atan2(nz - vz, nx - vx);
    const avgYaw = -(a1 + a2) / 2;
    addSingleRoadCap(b, name, vx, vz, width, avgYaw, 0.006);
  }
}

type FoliageTier = [name: string, y: number, width: number, height: number, color: RGB];

/** Árvore de desenho: peça redonda (tronco ou copa). */
function addRound(
  b: PartBuilder,
  name: string,
  x: number,
  baseY: number,
  z: number,
  d: number,
  h: number,
  color: RGB,
  shape: 'cylinder' | 'ball' = 'ball'
): void {
  b.boxOn(name, x, baseY, z, d, h, d, color, 'smoothPlastic', { shape });
}

/** Camada de pinheiro: duas cumeeiras cruzadas (4 rampas) fazem a ponta em estrela. */
function addPineTier(b: PartBuilder, x: number, z: number, tier: FoliageTier, yaw: number): void {
  const [name, y, width, height, color] = tier;
  const depth = width * 0.34;
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i * Math.PI) / 2;
    b.boxOn(
      name,
      x - Math.sin(a) * (depth / 2),
      y,
      z - Math.cos(a) * (depth / 2),
      width * 0.62,
      height,
      depth,
      color,
      'smoothPlastic',
      { rotation: [0, a, 0], shape: 'wedge' }
    );
  }
}

/** Pinheiro cônico em três camadas. */
export function addPineTree(
  b: PartBuilder,
  x: number,
  z: number,
  scale = 1,
  baseY = 0,
  yaw = 0
): void {
  b.group(() => {
    const s = scale;
    addRound(b, 'PineRoot', x, baseY, z, 1.9 * s, 0.7 * s, KPAL.trunkDark, 'cylinder');
    addRound(b, 'PineTrunk', x, baseY + 0.4 * s, z, 1.2 * s, 3.6 * s, KPAL.trunkMid, 'cylinder');
    addPineTier(b, x, z, ['PineT1', baseY + 2.8 * s, 7.4 * s, 4.6 * s, KPAL.pineDark], yaw);
    addPineTier(b, x, z, ['PineT2', baseY + 5.4 * s, 5.8 * s, 4.2 * s, KPAL.pineMid], yaw + 0.78);
    addPineTier(b, x, z, ['PineT3', baseY + 8.0 * s, 4.0 * s, 3.8 * s, KPAL.pineLight], yaw);
  });
}

/** Carvalho de copa redonda. */
function addOakTree(b: PartBuilder, x: number, z: number, scale = 1, baseY = 0, yaw = 0): void {
  b.group(() => {
    const s = scale;
    const lx = (ox: number, oz: number) => x + ox * Math.cos(yaw) + oz * Math.sin(yaw);
    const lz = (ox: number, oz: number) => z - ox * Math.sin(yaw) + oz * Math.cos(yaw);
    addRound(b, 'OakRoot', x, baseY, z, 2.2 * s, 0.8 * s, KPAL.trunkDark, 'cylinder');
    addRound(b, 'OakTrunk', x, baseY + 0.5 * s, z, 1.4 * s, 4.6 * s, KPAL.trunkMid, 'cylinder');
    addRound(b, 'OakCanopyMain', x, baseY + 3.8 * s, z, 6.2 * s, 6.2 * s, KPAL.oakCanopyMid);
    addRound(b, 'OakCanopyTop', lx(0.5 * s, -0.4 * s), baseY + 7.2 * s, lz(0.5 * s, -0.4 * s), 4.0 * s, 4.0 * s, KPAL.oakCanopyLight);
    addRound(b, 'OakLobeA', lx(-2.1 * s, 1.1 * s), baseY + 3.6 * s, lz(-2.1 * s, 1.1 * s), 4.0 * s, 4.0 * s, KPAL.oakCanopyDark);
    addRound(b, 'OakLobeB', lx(2.0 * s, 1.0 * s), baseY + 4.4 * s, lz(2.0 * s, 1.0 * s), 3.8 * s, 3.8 * s, KPAL.oakCanopyDark);
  });
}

/** Bétula de outono: tronco claro e copa dourada. */
function addBirchTree(b: PartBuilder, x: number, z: number, scale = 1, baseY = 0, yaw = 0): void {
  b.group(() => {
    const s = scale;
    addRound(b, 'BirchTrunk', x, baseY, z, 1.45 * s, 5.4 * s, KPAL.birchBark, 'cylinder');
    addRound(b, 'BirchBarkBand', x, baseY + 2.3 * s, z, 1.56 * s, 0.4 * s, KPAL.rockDark, 'cylinder');
    addRound(b, 'BirchCrownLow', x, baseY + 4.0 * s, z, 4.6 * s, 4.6 * s, KPAL.birchGoldDark);
    addRound(b, 'BirchCrownMid', x + 0.4 * Math.cos(yaw) * s, baseY + 6.7 * s, z - 0.3 * s, 3.4 * s, 3.4 * s, KPAL.birchGoldLight);
    addRound(b, 'BirchCrownTip', x, baseY + 8.9 * s, z, 2.0 * s, 2.0 * s, KPAL.wheatLight);
  });
}

/** Cipreste esguio: três copas empilhadas. */
function addCypressTree(b: PartBuilder, x: number, z: number, scale = 1, baseY = 0): void {
  b.group(() => {
    const s = scale;
    addRound(b, 'CypressTrunk', x, baseY, z, 0.9 * s, 2.2 * s, KPAL.trunkDark, 'cylinder');
    addRound(b, 'CypressLow', x, baseY + 1.6 * s, z, 3.0 * s, 3.0 * s, KPAL.cypressDark);
    addRound(b, 'CypressMid', x, baseY + 3.9 * s, z, 2.6 * s, 2.6 * s, KPAL.cypressMid);
    addRound(b, 'CypressTall', x, baseY + 5.9 * s, z, 2.1 * s, 2.1 * s, KPAL.cypressMid);
    addRound(b, 'CypressTip', x, baseY + 7.5 * s, z, 1.5 * s, 1.5 * s, KPAL.pineMid);
  });
}

/** Multi-bump garden shrub / wild hedge with optional subtle blossoms. */
function addShrub(
  b: PartBuilder,
  x: number,
  z: number,
  scale = 1,
  baseY = 0,
  flowerColor?: RGB
): void {
  b.group(() => {
    const s = scale;
    addRound(b, 'ShrubBase', x, baseY - 0.7 * s, z, 2.8 * s, 2.8 * s, KPAL.shrubDark);
    addRound(b, 'ShrubTop', x + 1.1 * s, baseY - 0.3 * s, z - 0.4 * s, 2.0 * s, 2.0 * s, KPAL.shrubMid);
    if (flowerColor) {
      b.boxOn(
        'ShrubBloomA',
        x - 0.6 * s,
        baseY + 1.35 * s,
        z + 0.4 * s,
        0.55 * s,
        0.45 * s,
        0.55 * s,
        flowerColor,
        'smoothPlastic',
        { canCollide: false }
      );
      b.boxOn(
        'ShrubBloomB',
        x + 0.8 * s,
        baseY + 1.65 * s,
        z - 0.35 * s,
        0.5 * s,
        0.4 * s,
        0.5 * s,
        flowerColor,
        'smoothPlastic',
        { canCollide: false }
      );
    }
  });
}

/** Lightweight multi-blade low-poly grass tuft (uncollidable, unshadowed, varied heights & greens). */
function addGrassTuft(
  b: PartBuilder,
  x: number,
  z: number,
  scale = 1,
  baseY = 0.04,
  yaw = 0,
  seed = 1
): void {
  b.group(() => {
    const s = scale;
    const tones: RGB[] = [
      [0.34, 0.56, 0.25],
      [0.41, 0.62, 0.28],
      [0.3, 0.5, 0.24],
      [0.48, 0.65, 0.3],
    ];
    const colA = tones[Math.abs(seed) % tones.length];
    const colB = tones[Math.abs(seed + 1) % tones.length];
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const lx = (ox: number, oz: number) => x + ox * c + oz * sn;
    const lz = (ox: number, oz: number) => z - ox * sn + oz * c;

    b.boxOn('GrassTuftA', lx(-0.38 * s, 0.04 * s), baseY, lz(-0.38 * s, 0.04 * s), 0.34 * s, 1.32 * s, 0.3 * s, colA, 'smoothPlastic', {
      rotation: [0.18, yaw + 0.25, -0.26],
      canCollide: false,
    });
    b.boxOn('GrassTuftB', lx(0.34 * s, -0.22 * s), baseY, lz(0.34 * s, -0.22 * s), 0.32 * s, 1.62 * s, 0.3 * s, colB, 'smoothPlastic', {
      rotation: [-0.16, yaw - 0.32, 0.22],
      canCollide: false,
    });
    b.boxOn('GrassTuftC', lx(0.06 * s, 0.38 * s), baseY, lz(0.06 * s, 0.38 * s), 0.3 * s, 1.1 * s, 0.28 * s, colA, 'smoothPlastic', {
      rotation: [0.24, yaw + 0.72, 0.1],
      canCollide: false,
    });
    b.boxOn('GrassTuftD', lx(-0.08 * s, -0.34 * s), baseY, lz(-0.08 * s, -0.34 * s), 0.28 * s, 1.24 * s, 0.26 * s, colB, 'smoothPlastic', {
      rotation: [-0.22, yaw + 1.1, -0.14],
      canCollide: false,
    });
    b.boxOn('GrassTuftE', lx(0.02 * s, 0.02 * s), baseY, lz(0.02 * s, 0.02 * s), 0.32 * s, 1.48 * s, 0.28 * s, colB, 'smoothPlastic', {
      rotation: [0.06, yaw - 0.1, 0.05],
      canCollide: false,
    });
  });
}

/** Layered low-poly woodland fern rosette framing rocks, trees, and lawn edges. */
function addMeadowFern(
  b: PartBuilder,
  x: number,
  z: number,
  scale = 1,
  baseY = 0.04,
  yaw = 0
): void {
  b.group(() => {
    const s = scale;
    const colDark: RGB = [0.24, 0.45, 0.22];
    const colMid: RGB = [0.32, 0.56, 0.26];
    const colLight: RGB = [0.42, 0.64, 0.3];
    for (let i = 0; i < 5; i++) {
      const ang = yaw + (i * Math.PI * 2) / 5 + (i % 2) * 0.14;
      const dx = Math.cos(ang) * 0.68 * s;
      const dz = Math.sin(ang) * 0.68 * s;
      b.boxOn(
        'MeadowFern',
        x + dx,
        baseY + 0.14 * s,
        z + dz,
        1.55 * s,
        0.24 * s,
        0.62 * s,
        i % 2 === 0 ? colDark : colMid,
        'smoothPlastic',
        {
          rotation: [0, -ang, -0.22],
          canCollide: false,
        }
      );
    }
    b.boxOn('MeadowFern', x, baseY + 0.16 * s, z, 0.68 * s, 0.42 * s, 0.68 * s, colLight, 'smoothPlastic', {
      rotation: [0, yaw + 0.4, 0],
      canCollide: false,
    });
  });
}

/** Organic multi-lobe clover & moss cluster (no boxy single rectangles) breaking up flat lawns. */
function addCloverMat(
  b: PartBuilder,
  x: number,
  z: number,
  w: number,
  d: number,
  baseY = 0.04,
  yaw = 0,
  seed = 1
): void {
  b.group(() => {
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const lx = (ox: number, oz: number) => x + ox * c + oz * sn;
    const lz = (ox: number, oz: number) => z - ox * sn + oz * c;
    const tones: RGB[] = [
      [0.33, 0.56, 0.25],
      [0.39, 0.62, 0.28],
      [0.29, 0.5, 0.24],
    ];
    const colMain = tones[Math.abs(seed) % tones.length];
    const colSub = tones[(Math.abs(seed) + 1) % tones.length];
    const s = Math.min(w, d) / 3.2;

    // Three stepped irregular moss/clover lobes (vertical offsets prevent Z-fighting)
    b.boxOn('CloverMat', lx(-0.3 * s, 0.1 * s), baseY, lz(-0.3 * s, 0.1 * s), 2.1 * s, 0.14, 1.8 * s, colMain, 'smoothPlastic', {
      rotation: [0, yaw + 0.35, 0],
      canCollide: false,
    });
    b.boxOn('CloverMat', lx(0.65 * s, -0.35 * s), baseY + 0.03, lz(0.65 * s, -0.35 * s), 1.55 * s, 0.14, 1.35 * s, colSub, 'smoothPlastic', {
      rotation: [0, yaw - 0.5, 0],
      canCollide: false,
    });
    b.boxOn('CloverMat', lx(0.15 * s, 0.72 * s), baseY + 0.05, lz(0.15 * s, 0.72 * s), 1.3 * s, 0.14, 1.15 * s, colMain, 'smoothPlastic', {
      rotation: [0, yaw + 0.9, 0],
      canCollide: false,
    });
    // Tiny upright grass sprig tucked inside each clover cluster so it reads leafy from overhead
    b.boxOn('GrassTuftA', lx(0.18 * s, -0.05 * s), baseY + 0.1, lz(0.18 * s, -0.05 * s), 0.28 * s, 0.92 * s, 0.28 * s, [0.46, 0.68, 0.3], 'smoothPlastic', {
      rotation: [0.15, yaw, -0.18],
      canCollide: false,
    });
    if (seed % 2 === 0) {
      b.boxOn('CloverMat', lx(-0.45 * s, -0.25 * s), baseY + 0.14, lz(-0.45 * s, -0.25 * s), 0.34 * s, 0.22 * s, 0.34 * s, [0.95, 0.94, 0.84], 'smoothPlastic', {
        rotation: [0, yaw + 0.3, 0],
        canCollide: false,
      });
    }
  });
}

interface RockPalette {
  dark: RGB;
  mid: RGB;
  light: RGB;
  moss: RGB;
}

const ROCK_PALETTES: RockPalette[] = [
  // Granite Warm
  { dark: KPAL.rockDark, mid: KPAL.rockWarm, light: KPAL.rockLight, moss: KPAL.mossPatch },
  // Cool Slate
  { dark: [0.36, 0.39, 0.43], mid: [0.49, 0.52, 0.56], light: [0.64, 0.67, 0.71], moss: [0.38, 0.53, 0.34] },
  // Mossy Limestone
  { dark: [0.45, 0.45, 0.41], mid: [0.58, 0.58, 0.52], light: [0.71, 0.70, 0.63], moss: [0.47, 0.55, 0.34] },
  // Sandstone Dusk
  { dark: [0.49, 0.43, 0.38], mid: [0.64, 0.57, 0.49], light: [0.76, 0.69, 0.61], moss: [0.46, 0.54, 0.33] },
];

/**
 * Diversified natural rock outcrops with 5 distinct geological silhouettes
 * (spire, slab, twin, scatter, crag), 4 stone tones, subtle tilt, and optional moss/lichen.
 */
function addRockCluster(
  b: PartBuilder,
  x: number,
  z: number,
  scale = 1,
  baseY = 0,
  yaw = 0,
  seed = 1
): void {
  b.group(() => {
    const s = scale;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const lx = (ox: number, oz: number) => x + ox * c + oz * sn;
    const lz = (ox: number, oz: number) => z - ox * sn + oz * c;

    const variant = Math.abs(seed) % 5;
    const pal = ROCK_PALETTES[Math.abs(Math.floor(hash2(seed, 3, 17) * ROCK_PALETTES.length)) % ROCK_PALETTES.length];
    const jitter = (salt: number) => (hash2(seed, salt, 31) - 0.5) * 2;
    const hasMoss = hash2(seed, 7, 53) > 0.32;
    const tiltX = jitter(11) * 0.09;
    const tiltZ = jitter(13) * 0.09;

    if (variant === 0) {
      // Spire / tall angled rocky outcrop with shoulder & wedge shard
      b.boxOn('RockMain', x, baseY - 0.28, z, 3.8 * s, 4.9 * s, 3.4 * s, pal.dark, 'smoothPlastic', {
        rotation: [tiltX * 1.1, yaw, tiltZ * 1.2],
      });
      b.boxOn(
        'RockCap',
        lx(-0.25 * s, 0.15 * s),
        baseY + 4.05 * s,
        lz(-0.25 * s, 0.15 * s),
        2.65 * s,
        1.65 * s,
        2.4 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [-0.08 + tiltX, yaw + 0.52, 0.09 + tiltZ] }
      );
      b.boxOn(
        'RockSide',
        lx(2.15 * s, 0.65 * s),
        baseY - 0.22,
        lz(2.15 * s, 0.65 * s),
        2.6 * s,
        2.85 * s,
        2.7 * s,
        pal.mid,
        'smoothPlastic',
        { rotation: [0.06, yaw - 0.42, -0.14] }
      );
      b.boxOn(
        'RockShard',
        lx(-2.05 * s, -1.1 * s),
        baseY - 0.2,
        lz(-2.05 * s, -1.1 * s),
        1.9 * s,
        1.5 * s,
        1.8 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.12, yaw + 0.78, 0.1] }
      );
      if (hasMoss) {
        b.boxOn(
          'RockMoss',
          lx(1.9 * s, 0.4 * s),
          baseY + 2.35 * s,
          lz(1.9 * s, 0.4 * s),
          1.75 * s,
          0.42 * s,
          1.85 * s,
          pal.moss,
          'smoothPlastic',
          { rotation: [0.04, yaw - 0.3, -0.06], canCollide: false }
        );
      }
    } else if (variant === 1) {
      // Slab / layered horizontal sedimentary shelf
      b.boxOn('RockMain', x, baseY - 0.2, z, 6.2 * s, 1.95 * s, 4.9 * s, pal.dark, 'smoothPlastic', {
        rotation: [tiltX * 0.45, yaw, tiltZ * 0.45],
      });
      b.boxOn(
        'RockCap',
        lx(-0.65 * s, -0.35 * s),
        baseY + 1.4 * s,
        lz(-0.65 * s, -0.35 * s),
        4.4 * s,
        0.95 * s,
        3.5 * s,
        pal.mid,
        'smoothPlastic',
        { rotation: [0.02, yaw + 0.22, -0.03] }
      );
      b.boxOn(
        'RockShard',
        lx(-1.2 * s, -0.45 * s),
        baseY + 2.15 * s,
        lz(-1.2 * s, -0.45 * s),
        2.6 * s,
        0.65 * s,
        2.2 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.03, yaw - 0.18, 0.02] }
      );
      b.boxOn(
        'RockSide',
        lx(2.85 * s, 1.65 * s),
        baseY - 0.18,
        lz(2.85 * s, 1.65 * s),
        2.2 * s,
        1.15 * s,
        2.05 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.04, yaw - 0.65, -0.05] }
      );
      if (hasMoss) {
        b.boxOn(
          'RockMoss',
          lx(0.95 * s, 0.85 * s),
          baseY + 1.55 * s,
          lz(0.95 * s, 0.85 * s),
          2.5 * s,
          0.38 * s,
          2.1 * s,
          pal.moss,
          'smoothPlastic',
          { rotation: [0, yaw + 0.15, 0], canCollide: false }
        );
      }
    } else if (variant === 2) {
      // Twin / split monoliths with shaded crevice & front wedge
      b.boxOn('RockMain', lx(-1.15 * s, 0), baseY - 0.25, lz(-1.15 * s, 0), 3.3 * s, 3.85 * s, 3.6 * s, pal.dark, 'smoothPlastic', {
        rotation: [0.05, yaw + 0.14, 0.12],
      });
      b.boxOn(
        'RockSide',
        lx(1.85 * s, 0.55 * s),
        baseY - 0.25,
        lz(1.85 * s, 0.55 * s),
        2.85 * s,
        2.95 * s,
        3.1 * s,
        pal.mid,
        'smoothPlastic',
        { rotation: [-0.07, yaw - 0.36, -0.14] }
      );
      b.boxOn(
        'RockCap',
        lx(-1.05 * s, -0.15 * s),
        baseY + 3.2 * s,
        lz(-1.05 * s, -0.15 * s),
        2.2 * s,
        0.95 * s,
        2.4 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.08, yaw + 0.42, 0.08] }
      );
      b.boxOn(
        'RockShard',
        lx(0.35 * s, 2.05 * s),
        baseY - 0.18,
        lz(0.35 * s, 2.05 * s),
        1.95 * s,
        1.25 * s,
        1.65 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.14, yaw + 0.88, -0.06] }
      );
      if (hasMoss) {
        b.boxOn(
          'RockMoss',
          lx(0.35 * s, -0.35 * s),
          baseY - 0.08,
          lz(0.35 * s, -0.35 * s),
          1.7 * s,
          0.55 * s,
          2.3 * s,
          pal.moss,
          'smoothPlastic',
          { rotation: [0, yaw + 0.1, 0], canCollide: false }
        );
      }
    } else if (variant === 3) {
      // Scatter / weathered low boulder surrounded by distinct cobbles & pebbles
      b.boxOn('RockMain', x, baseY - 0.22, z, 4.1 * s, 2.45 * s, 3.6 * s, pal.mid, 'smoothPlastic', {
        rotation: [tiltX, yaw + 0.28, tiltZ],
      });
      b.boxOn(
        'RockSide',
        lx(2.85 * s, -0.95 * s),
        baseY - 0.2,
        lz(2.85 * s, -0.95 * s),
        2.15 * s,
        1.65 * s,
        1.95 * s,
        pal.dark,
        'smoothPlastic',
        { rotation: [-0.08, yaw - 0.72, 0.1] }
      );
      b.boxOn(
        'RockPebble',
        lx(-2.65 * s, 1.45 * s),
        baseY - 0.16,
        lz(-2.65 * s, 1.45 * s),
        1.65 * s,
        1.15 * s,
        1.45 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.1, yaw + 1.05, -0.08] }
      );
      b.boxOn(
        'RockPebble',
        lx(1.5 * s, 2.5 * s),
        baseY - 0.14,
        lz(1.5 * s, 2.5 * s),
        1.25 * s,
        0.85 * s,
        1.15 * s,
        pal.dark,
        'smoothPlastic',
        { rotation: [-0.06, yaw + 0.45, 0.12] }
      );
      b.boxOn(
        'RockPebble',
        lx(-1.9 * s, -2.05 * s),
        baseY - 0.15,
        lz(-1.9 * s, -2.05 * s),
        1.35 * s,
        0.92 * s,
        1.2 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.05, yaw - 0.55, -0.1] }
      );
      if (hasMoss) {
        b.boxOn(
          'RockMoss',
          lx(-0.4 * s, 0.35 * s),
          baseY + 1.95 * s,
          lz(-0.4 * s, 0.35 * s),
          2.1 * s,
          0.38 * s,
          1.75 * s,
          pal.moss,
          'smoothPlastic',
          { rotation: [tiltX, yaw + 0.35, tiltZ], canCollide: false }
        );
      }
    } else {
      // Crag / fractured angular ridge block with sharp flank buttress
      b.boxOn('RockMain', x, baseY - 0.25, z, 4.8 * s, 3.2 * s, 3.9 * s, pal.dark, 'smoothPlastic', {
        rotation: [0.09 + tiltX * 0.5, yaw, -0.1 + tiltZ * 0.5],
      });
      b.boxOn(
        'RockCap',
        lx(0.45 * s, -0.55 * s),
        baseY + 2.45 * s,
        lz(0.45 * s, -0.55 * s),
        3.1 * s,
        1.35 * s,
        2.2 * s,
        pal.light,
        'smoothPlastic',
        { rotation: [0.16, yaw + 0.28, -0.14] }
      );
      b.boxOn(
        'RockSide',
        lx(-2.45 * s, 1.15 * s),
        baseY - 0.22,
        lz(-2.45 * s, 1.15 * s),
        2.55 * s,
        2.1 * s,
        2.4 * s,
        pal.mid,
        'smoothPlastic',
        { rotation: [-0.1, yaw + 0.62, 0.14] }
      );
      b.boxOn(
        'RockShard',
        lx(2.55 * s, 1.1 * s),
        baseY - 0.18,
        lz(2.55 * s, 1.1 * s),
        1.75 * s,
        1.45 * s,
        2.15 * s,
        pal.mid,
        'smoothPlastic',
        { rotation: [0.08, yaw - 0.48, -0.12] }
      );
    }
  });
}

/** Intentional wildflower bed cluster (leafy base + staggered colored blossoms). */
function addFlowerCluster(
  b: PartBuilder,
  x: number,
  z: number,
  primary: RGB,
  secondary: RGB,
  baseY = 0.04,
  seed = 1
): void {
  b.group(() => {
    b.boxOn('FlowerBed', x, baseY, z, 3.4, 0.16, 2.6, KPAL.flowerLeaf, 'smoothPlastic', {
      rotation: [0, (hash2(seed, 1, 91) - 0.5) * 1.4, 0],
      canCollide: false,
    });
    const offsets: Array<[number, number, number, boolean]> = [
      [-0.95, -0.55, 0.58, true],
      [0.15, -0.35, 0.72, false],
      [1.05, 0.35, 0.55, true],
      [-0.45, 0.65, 0.64, false],
      [0.45, 0.75, 0.5, true],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oz, h, usePrimary] = offsets[i];
      b.boxOn(
        'FlowerBloom',
        x + ox,
        baseY + 0.14,
        z + oz,
        0.58,
        h,
        0.58,
        usePrimary ? primary : secondary,
        'smoothPlastic',
        { rotation: [0, i * 0.4, 0], canCollide: false }
      );
    }
  });
}

/** Fallen mossy timber log nestled inside woodland groves. */
function addFallenLog(b: PartBuilder, x: number, z: number, yaw = 0, baseY = 0): void {
  b.group(() => {
    b.boxOn('LogFallen', x, baseY, z, 6.2, 1.15, 1.25, KPAL.trunkMid, 'smoothPlastic', {
      rotation: [0, yaw, 0],
    });
    b.boxOn('LogMoss', x - 0.8, baseY + 0.95, z, 2.4, 0.42, 1.05, KPAL.mossPatch, 'smoothPlastic', {
      rotation: [0, yaw, 0],
      canCollide: false,
    });
  });
}

/**
 * Mancha de chão: um disco no meio e quatro menores em volta, todos na mesma
 * altura e na mesma cor, para o contorno ficar irregular sem piscar.
 */
function addGroundPatch(b: PartBuilder, x: number, z: number, r: number, top: number, color: RGB, seed: number): void {
  const disc = (cx: number, cz: number, d: number) =>
    b.box('ValleyFloorMancha', cx, top - 0.03, cz, d, 0.06, d, color, 'smoothPlastic', {
      shape: 'cylinder',
      canCollide: false,
    });
  disc(x, z, r * 1.7);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4 + hash2(seed, i, 141) * 0.2) * Math.PI * 2;
    const d = r * (0.8 + hash2(seed, i, 142) * 0.5);
    disc(x + Math.cos(a) * r * 0.7, z + Math.sin(a) * r * 0.7, d);
  }
}

/** Os três verdes que vão por cima do verde claro do vale. Todos abaixo das estradas (y 0.05). */
function addGroundTones(b: PartBuilder): void {
  // Médio: dentro da vila
  const village: Array<[number, number, number]> = [
    [0, -8, 34], [-28, 14, 20], [30, 12, 20], [0, 28, 17], [-24, -34, 19], [26, -34, 20],
  ];
  village.forEach(([x, z, r], i) => addGroundPatch(b, x, z, r, 0.014, KPAL.grassVillage, 200 + i));

  // Escuro: debaixo das matas, uma mancha por grupo de árvores
  const cells = new Map<string, { x: number; z: number; n: number }>();
  for (const p of b.parts) {
    if (!/^(PineT1|OakCanopyMain|BirchCrownLow|CypressLow)/.test(p.name)) continue;
    const [x, , z] = p.position;
    if (Math.hypot(x, z) < 66) continue;
    const key = `${Math.round(x / 22)},${Math.round(z / 22)}`;
    const cell = cells.get(key) ?? { x: 0, z: 0, n: 0 };
    cell.x += x;
    cell.z += z;
    cell.n += 1;
    cells.set(key, cell);
  }
  let seed = 300;
  for (const c of cells.values()) {
    if (c.n < 2) continue;
    addGroundPatch(b, c.x / c.n, c.z / c.n, 9 + Math.min(c.n, 6), 0.026, KPAL.grassForest, seed++);
  }

  // Escuro: ao pé das montanhas, ao longo da borda do vale
  const e = VALLEY_EDGE;
  const foot: Array<[number, number]> = [];
  for (let x = e.westUpper; x <= e.eastUpper; x += 32) foot.push([x, e.north + 8]);
  for (let z = e.north + 30; z <= e.step; z += 32) foot.push([e.westUpper + 8, z], [e.eastUpper - 8, z]);
  for (let z = e.step + 28; z <= e.south; z += 32) foot.push([e.westLower + 8, z], [e.eastLower - 8, z]);
  for (let x = e.westLower + 28; x <= e.eastLower - 20; x += 32) foot.push([x, e.south - 8]);
  foot.forEach(([x, z], i) => addGroundPatch(b, x, z, 15 + hash2(i, 3, 143) * 7, 0.026, KPAL.grassForest, 500 + i));

  // Oliva: em volta das roças
  FARM_FIELDS.forEach((f, i) => addGroundPatch(b, f.x, f.z, Math.max(f.w, f.d) * 0.68, 0.038, KPAL.grassFarm, 700 + i));
}

/** A muralha em todos os formatos: nada nasce onde qualquer um deles passa. */
function wallFootprints(): ScenePartSpec[] {
  const walls = new PartBuilder();
  addFrontierWall(walls, false, 1);
  addFrontierWall(walls, true, 5);
  addFrontierWall(walls, true, 25);
  return walls.parts;
}

/** O terreno é sempre o mesmo: a conta é feita uma vez e reaproveitada pelos nomes das peças. */
let clippedNames: Set<string> | undefined;

function removeClipping(b: PartBuilder): void {
  clippedNames ??= new Set([...findClippingParts(b.parts, wallFootprints())].map((p) => p.name));
  const kept = b.parts.filter((p) => !clippedNames!.has(p.name));
  b.parts.length = 0;
  b.parts.push(...kept);
}

export function buildKingdomTerrain(b: PartBuilder): void {
  // === WIDE SEAMLESS MEADOW VALLEY FLOOR (single unified lawn across Base, Terreno & Globais — zero ugly square zone mats!) ===
  const valleyBaseCol: RGB = KPAL.grassOpen;
  const valleyOuterCol: RGB = KPAL.grassDistant;
  b.boxOn('ValleyFloor', 0, -4.0, 24, 620, 4.0, 560, valleyBaseCol, 'smoothPlastic');
  b.boxOn('ValleyHorizon', 0, -6.5, 18, 980, 2.5, 900, valleyOuterCol, 'smoothPlastic');

  // Pés de colina rentes ao chão e na cor da grama: antes eram degraus escuros
  // que apareciam como retângulos no gramado.
  const foothillMain: RGB = valleyBaseCol;
  const foothillDeep: RGB = valleyBaseCol;
  const foothills: Array<[number, number, number, number, number, number, RGB]> = [
    // North highland woodland shelf
    [-86, -112, 118, 2.4, 56, -0.1, foothillMain],
    [0, -116, 132, 3.1, 58, 0.04, foothillDeep],
    [88, -112, 118, 2.7, 56, 0.1, foothillMain],
    [-48, -98, 72, 1.2, 32, 0.14, foothillDeep],
    [46, -98, 76, 1.5, 34, -0.12, foothillDeep],
    // West flank rising shelves tucked cleanly behind mountains & west of Globais
    [-124, -32, 52, 2.8, 118, 0.18, foothillMain],
    [-144, 14, 38, 1.8, 72, -0.14, foothillDeep],
    [-226, 86, 76, 1.6, 86, 0.16, foothillMain],
    [-204, 148, 72, 1.4, 96, -0.12, foothillDeep],
    [-222, 152, 74, 2.5, 112, 0.14, foothillDeep],
    [-148, 224, 96, 1.2, 58, 0.22, foothillMain],
    // East flank rising shelves stepped gently beyond Terreno & east ridge
    [132, -34, 52, 2.9, 122, -0.18, foothillMain],
    [124, 16, 40, 1.9, 72, 0.14, foothillDeep],
    [206, 86, 92, 1.7, 88, -0.16, foothillMain],
    [214, 148, 88, 1.4, 98, 0.14, foothillDeep],
    [234, 150, 78, 2.6, 114, -0.12, foothillDeep],
    [204, 224, 96, 1.25, 62, -0.22, foothillMain],
  ];
  for (const [fx, fz, sx, , sz, yaw, col] of foothills) {
    b.boxOn('FoothillShelf', fx, -0.47, fz, sx, 0.44, sz, col, 'smoothPlastic', {
      rotation: [0, yaw, 0],
    });
  }

  // === CLEAN MEDIEVAL ROAD NETWORK (Zero Z-fighting, flush T-junctions & L-corners, clear of all PlotPads!) ===
  // === UNIFIED STEPPED STONE FOUNDATIONS UNDER ALL 22 PLOTS (matches KeepPlaza y=0.05..0.20) ===
  b.boxOn('KeepPlazaCurb', 0, 0.05, 0, 25.0, 0.06, 27.6, KPAL.pathMid, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KeepPlazaBase', 0, 0.11, 0, 23.0, 0.06, 25.6, KPAL.apronDark, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KeepPlazaOct', 0, 0.17, 0, 21.0, 0.03, 23.6, KPAL.apronStone, 'smoothPlastic', {
    canCollide: false,
  });
  for (const pf of PLOT_FOUNDATIONS) {
    addPlotFoundation(b, pf);
  }
  // Anel de dentro (volta do castelo) e anel de fora (entre as casas e as oficinas).
  // Trilhas curvas de terra, como um vilarejo, no lugar da grade reta.
  const ringW = 3.2;
  const inner: Array<[number, number]> = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    inner.push([Math.sin(a) * 20, -Math.cos(a) * 20]);
  }
  addRoadPolyline(b, inner, ringW, 'InnerRing');
  addRoadPolyline(
    b,
    [
      [0, -51], [22, -52], [40, -50], [52, -42], [58, -24], [58.6, -8], [58, 8], [56, 22],
      [50, 36], [36, 40], [20, 40], [0, 38], [-20, 39], [-40, 39], [-50, 30], [-52, 12],
      [-52.6, -6], [-52, -24], [-48, -44], [-36, -52], [-20, -52], [0, -51],
    ],
    ringW,
    'OuterRing'
  );

  // Ligações curvas entre os anéis
  const lane = 3.0;
  addRoadPolyline(b, [[0, -20], [-3, -34], [0, -51]], lane, 'NorthProm');
  addRoadPolyline(b, [[-20, 0], [-28, -2], [-36, -3], [-52.6, -6]], lane, 'WestNorthLane');
  addRoadPolyline(b, [[20, 0], [30, -5], [40, -5], [58, -8]], lane, 'EastLane');
  addRoadPolyline(b, [[-14, 14], [-24, 10], [-32, 10], [-52, 12]], lane, 'SWLane');
  addRoadPolyline(b, [[14, 14], [26, 26], [34, 28], [36, 40]], lane, 'SELane');
  addRoadPolyline(b, [[-56, -50], [-48, -44]], lane, 'MillLane');
  addRoadPolyline(b, [[54, -48], [52, -42]], lane, 'SawLane');
  addRoadPolyline(b, [[80, -12], [70, -8], [58, -8]], lane, 'SmeltLane');
  addRoadPolyline(b, [[-68, -6], [-60, -5], [-52.6, -6]], lane, 'BarracksLane');
  addRoadPolyline(b, [[-62, 34], [-56, 34], [-50, 30]], lane, 'Casa3Lane');
  addRoadPolyline(b, [[16, 54], [20.4, 50.8]], lane, 'TowerLaneS');

  // Ramais retos que encostam na entrada de cada terreno
  const spurW = 2.8;
  const spur = (x1: number, z1: number, x2: number, z2: number, name: string) =>
    addAxisRoad(b, x1, z1, x2, z2, spurW, name);
  spur(0, 13.8, 0, 20, 'KeepSpur');
  spur(10, -31.9, 10, -18, 'Casa1Spur');
  spur(-36, -11.7, -36, -3, 'KitchenSpur');
  spur(40, -15.6, 40, -5, 'Casa2Spur');
  spur(-56, -55.7, -56, -50, 'MillSpur');
  spur(0, -58.9, 0, -51, 'HallSpur');
  spur(54, -58.5, 54, -48, 'SawmillSpur');
  spur(80, -21.4, 80, -12, 'SmeltSpur');
  spur(-68, -12.7, -68, -6, 'BarracksSpur');
  spur(-62, 28.5, -62, 34, 'Casa3Spur');
  spur(-40, 45.5, -40, 39, 'Casa4Spur');
  spur(11.5, 54, 16, 54, 'TowerSpurS');
  spur(-32, 16.5, -32, 10, 'TowerSpurW');
  spur(38.5, 28, 34, 28, 'TowerSpurE');
  spur(-28, -62.5, -28, -52, 'TowerSpurNW');
  spur(28, -62.5, 28, -51, 'TowerSpurNE');

  // Onde o ramal reto encontra a ligação curva faltava a junta: a estrada parecia cortada
  for (const [name, jx, jz] of [
    ['MillLane', -56, -50],
    ['SawLane', 54, -48],
    ['SmeltLane', 80, -12],
    ['BarracksLane', -68, -6],
    ['Casa3Lane', -62, 34],
    ['TowerLaneS', 16, 54],
  ] as Array<[string, number, number]>) {
    addSingleRoadCap(b, name, jx, jz, lane, 0, 0.008);
  }

  // Estrada real: sai do anel, passa pelo portão e chega à avenida do Terreno
  const outerW = 5.2;
  const outerH = halfSizes(outerW);
  const royalW = 5.0;
  addAxisRoad(b, 0, 20, 0, 38, royalW, 'RoyalRoad');
  addRoadPolyline(b, [[0, 38], [13, 43], [20.4, 50.8], [54, 98]], royalW, 'RoyalRoad', true);
  addSingleRoadCap(b, 'RoyalRoad', 0, 38, royalW, 0, 0.002);
  addSingleRoadCap(b, 'RoyalRoad', 54, 98, royalW, 0, 0.002);
  addAxisRoad(b, 54, 98, 54, 132, royalW, 'RoyalRoad', {
    startTrim: ZERO_TRIM,
    endTrim: outerH,
  });

  // Continuous East-West cobblestone avenue seamlessly linking Globais (west) <-> Terreno (east)
  addAxisRoad(b, -116, 132, 122, 132, outerW, 'OuterAve', { cobblestone: true });
  // As pontas terminam numa pracinha com placa, em vez de cortar no meio do gramado
  // Encostada na ponta, sem sobrepor a avenida (sem faces brigando)
  for (const [end, dir] of [[-116, -1], [122, 1]]) {
    const layer = (part: string, y: number, h: number, len: number, w: number, color: RGB) =>
      b.boxOn(`OuterAveEnd${part}`, end + (dir * len) / 2, y, 132, len, h, w, color, 'smoothPlastic', {
        canCollide: false,
      });
    layer('Curb', 0.05, 0.06, 10, 11, KPAL.pathMid);
    layer('Surface', 0.11, 0.06, 9.3, 9.6, KPAL.pathBase);
    layer('Center', 0.17, 0.03, 8.4, 6.2, KPAL.pathLight);
    addRoadSign(b, end + dir * 6.6, 125.4, -dir * 0.5);
  }

  // 6 crisp flush T-junction spurs connecting straight from OuterAve directly into each Terreno plot foundation entrance
  for (const [sx, endZ] of [
    [2, 126.8], // terreno1 (yaw=0 -> south entrance at z=126.8)
    [26, 126.8], // terreno2 (yaw=0 -> south entrance at z=126.8)
    [14, 139.2], // terreno3 (yaw=π -> north entrance at z=139.2)
    [82, 126.8], // terreno4 (yaw=0 -> south entrance at z=126.8)
    [106, 126.8], // terreno5 (yaw=0 -> south entrance at z=126.8)
    [94, 139.2], // terreno6 (yaw=π -> north entrance at z=139.2)
  ]) {
    addAxisRoad(b, sx, 132, sx, endZ, 3.8, 'OuterSpur', {
      startTrim: outerH,
      endTrim: FOUND_JOIN_TRIM,
    });
  }

  // 2 flush T-junction spurs connecting straight from OuterAve north into Globais landmarks (placar & alianca)
  for (const sx of [-96, -54]) {
    addAxisRoad(b, sx, 132, sx, 126.8, 3.8, 'GlobaisSpur', {
      startTrim: outerH,
      endTrim: FOUND_JOIN_TRIM,
    });
  }

  // === MOUNTAIN AMPHITHEATER DEFINITIONS (shared with nature placement to guarantee ZERO clipping!) ===
  // Pegadas de montanhas, plantações e barracas: nada nasce em cima delas
  type RotBox2D = { cx: number; cz: number; hx: number; hz: number; yaw: number };
  const mountainObs: RotBox2D[] = [];
  for (const [mx, mz, sx, , sz, yaw] of [...NORTH_MTNS, ...WEST_MTNS, ...EAST_MTNS, ...backRidgeMassifs().map((r) => r.massif)]) {
    mountainObs.push({ cx: mx, cz: mz, hx: sx / 2, hz: sz / 2, yaw });
  }
  for (const [px, pz, pw, pd] of villagePropFootprints()) {
    mountainObs.push({ cx: px, cz: pz, hx: pw / 2, hz: pd / 2, yaw: 0 });
  }

  const isInsideRotBox = (x: number, z: number, box: RotBox2D, pad: number): boolean => {
    const dx = x - box.cx;
    const dz = z - box.cz;
    const c = Math.cos(box.yaw);
    const s = Math.sin(box.yaw);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    return Math.abs(lx) < box.hx + pad && Math.abs(lz) < box.hz + pad;
  };

  const isClearOfMountains = (x: number, z: number, pad: number): boolean =>
    !mountainObs.some((ob) => isInsideRotBox(x, z, ob, pad));

  // Guarantee zero nature props clip into Globais foundations, OuterAve west link, or GlobaisSpur roads
  const isClearOfGlobaisCorridor = (x: number, z: number, pad: number): boolean => {
    // Connecting cobblestone avenue & southern shoulder from x=-112 to x=-8
    if (x >= -112 - pad && x <= -8 + pad && z >= 127 - pad && z <= 137 + pad) return false;
    // placar & alianca foundations (including Alliance East Annex up to x=-33.6)
    if (x >= -106.5 - pad && x <= -85.5 + pad && z >= 109 - pad && z <= 128 + pad) return false;
    if (x >= -65.5 - pad && x <= -32.0 + pad && z >= 109 - pad && z <= 128 + pad) return false;
    return true;
  };

  // Compute exact foothill shelf top elevation at (x, z) so trunks & rocks stand cleanly on top (never sunk!)
  const groundTopAt = (x: number, z: number, _pad = 1.6): number =>
    isOnHighland(x, z) ? HIGHLAND_TOP : 0;

  // Folga 2D contra caminhos e terrenos (o que já foi emitido até aqui)
  const townParts = b.parts.filter((p) => /Curb|Surface|Center|Joint|Found|KeepPlaza/.test(p.name));
  const isClearOfTown = (cx: number, cz: number, radius: number): boolean =>
    townParts.every((p) => {
      // Caixa alinhada aos eixos do trecho girado: a mesma que a checagem de geometria usa
      const yaw = p.rotation?.[1] ?? 0;
      const c = Math.abs(Math.cos(yaw));
      const s = Math.abs(Math.sin(yaw));
      const halfX = (c * p.size[0] + s * p.size[2]) / 2;
      const halfZ = (s * p.size[0] + c * p.size[2]) / 2;
      const ex = Math.max(0, Math.abs(cx - p.position[0]) - halfX);
      const ez = Math.max(0, Math.abs(cz - p.position[2]) - halfZ);
      return ex * ex + ez * ez > radius * radius;
    });

  addVillageProps(b);

  // === DIVERSE MIXED WOODLAND FOREST (Pine, Oak, Golden Birch, Cypress) ===
  type TreeKind = 'pine' | 'oak' | 'birch' | 'cypress';
  const forestTrees: Array<[TreeKind, number, number, number, number, number?]> = [
    // Northern highland forest behind Salão Real, Moinho & Serraria
    ['pine', -98, -74, 1.25, 0.2],
    ['oak', -84, -80, 1.18, 0.6],
    ['birch', -72, -74, 1.05, 1.1],
    ['pine', -60, -82, 1.32, 0.4],
    ['cypress', -48, -72, 1.1, 0],
    ['oak', -34, -76, 1.15, 1.3],
    ['birch', -22, -71, 1.0, 0.3],
    ['pine', -10, -78, 1.28, 0.8],
    ['oak', 6, -80, 1.22, -0.4],
    ['cypress', 18, -74, 1.12, 0],
    ['birch', 30, -79, 1.08, 0.9],
    ['pine', 46, -78, 1.35, 0.2],
    ['oak', 62, -74, 1.16, -0.7],
    ['birch', 76, -80, 1.1, 0.5],
    ['pine', 92, -74, 1.28, -0.2],
    ['cypress', 106, -68, 1.15, 0],

    // Dense upper northern woodland shelf (z ~ -96..-122)
    ['pine', -108, -98, 1.4, 0.3],
    ['oak', -92, -106, 1.35, -0.5],
    ['pine', -76, -102, 1.45, 0.7],
    ['birch', -60, -108, 1.2, 0.2],
    ['cypress', -44, -98, 1.3, 0],
    ['oak', -28, -106, 1.35, 1.0],
    ['pine', -12, -100, 1.5, -0.3],
    ['birch', 4, -108, 1.25, 0.6],
    ['pine', 22, -102, 1.42, 0.4],
    ['oak', 38, -110, 1.3, -0.6],
    ['cypress', 54, -98, 1.28, 0],
    ['pine', 68, -106, 1.46, 0.9],
    ['birch', 84, -102, 1.22, -0.4],
    ['oak', 98, -108, 1.32, 0.3],
    ['pine', 112, -96, 1.38, 0.5],

    // West woodland flank (strictly clear of the West Curtain Wall & NW anchor bastion!)
    ['pine', -84, -56, 1.22, 0.4],
    ['birch', -76, -42, 1.05, -0.3],
    ['oak', -82, -26, 1.18, 0.8],
    ['cypress', -74, -12, 1.05, 0],
    ['pine', -88, -38, 1.32, -0.5],
    ['oak', -116, 24, 1.22, 0.3],
    ['pine', -108, 42, 1.24, 0.9],
    ['birch', -84, 62, 1.08, -0.4],
    ['pine', -72, 82, 1.26, 0.2],
    ['oak', -94, 74, 1.2, 0.6],
    ['cypress', -64, 96, 1.05, 0],
    ['pine', -48, 102, 1.2, -0.3],

    // East woodland flank (strictly clear of East Wall & East anchor bastion!)
    ['pine', 78, -56, 1.28, -0.4],
    ['birch', 84, -40, 1.12, 0.7],
    ['oak', 102, -26, 1.22, -0.6],
    ['pine', 98, -42, 1.34, 0.3],
    ['cypress', 84, -14, 1.08, 0],
    ['oak', 112, 32, 1.18, 0.5],
    ['pine', 102, 46, 1.26, -0.2],
    ['birch', 92, 56, 1.08, 0.9],
    ['pine', 82, 64, 1.22, 0.4],
    ['oak', 66, 70, 1.16, -0.5],
    ['cypress', 98, 66, 1.18, 0],
    ['pine', 110, 58, 1.3, 0.2],

    // Outer "Terreno" district framing woodlands (West, East & South perimeter)
    ['pine', -22, 118, 1.24, 0.3],
    ['oak', -24, 138, 1.2, -0.4],
    ['birch', -14, 158, 1.1, 0.6],
    ['pine', -32, 154, 1.32, 0.1],
    ['cypress', -18, 106, 1.05, 0],
    ['pine', -28, 174, 1.28, -0.3],
    ['oak', -4, 176, 1.2, 0.4],
    ['birch', 16, 174, 1.08, -0.5],
    ['cypress', 34, 176, 1.12, 0],
    ['oak', 74, 174, 1.2, 0.2],
    ['birch', 92, 176, 1.12, -0.4],
    ['pine', 114, 172, 1.3, 0.5],
    ['pine', 128, 114, 1.26, -0.2],
    ['oak', 132, 134, 1.24, 0.7],
    ['birch', 126, 154, 1.1, -0.6],
    ['cypress', 122, 102, 1.12, 0],
    ['pine', 138, 156, 1.34, 0.3],
    ['pine', 134, 174, 1.28, -0.4],
    ['birch', 38, 106, 1.0, 0.4],
    ['oak', 64, 96, 1.12, -0.3],
    ['pine', 12, 98, 1.12, 0.2],

    // === DEEP SURROUNDING WEST FOREST & FOOTHILLS (fills left side beside Base & Terreno) ===
    ['pine', -132, 58, 1.35, 0.2],
    ['oak', -116, 72, 1.28, -0.4],
    ['birch', -138, 86, 1.18, 0.5],
    ['pine', -102, 98, 1.38, -0.2],
    ['cypress', -84, 118, 1.24, 0],
    ['pine', -58, 118, 1.34, 0.4],
    ['oak', -46, 136, 1.32, -0.3],
    ['birch', -66, 138, 1.2, 0.6],
    ['pine', -88, 146, 1.44, 0.1],
    ['oak', -114, 128, 1.36, -0.5],
    ['pine', -126, 158, 1.46, 0.3],
    ['birch', -144, 132, 1.24, -0.4],
    ['cypress', -108, 172, 1.28, 0],
    ['pine', -76, 176, 1.38, 0.2],
    ['oak', -50, 168, 1.3, -0.6],
    ['birch', -36, 196, 1.18, 0.4],
    ['pine', -62, 202, 1.42, -0.3],
    ['oak', -94, 198, 1.34, 0.5],
    ['pine', -164, 96, 1.48, 0.2],
    ['oak', -172, 46, 1.42, -0.4],
    ['birch', -154, 18, 1.26, 0.3],
    ['pine', -182, -24, 1.5, -0.2],
    ['pine', -176, -86, 1.48, 0.5],
    ['oak', -156, 184, 1.4, -0.3],

    // === DEEP SURROUNDING EAST FOREST & FOOTHILLS (fills right side beside Base & Terreno) ===
    ['pine', 142, 72, 1.34, -0.2],
    ['oak', 132, 88, 1.26, 0.4],
    ['birch', 154, 96, 1.18, -0.5],
    ['cypress', 178, 76, 1.28, 0],
    ['pine', 188, 108, 1.46, 0.3],
    ['oak', 162, 126, 1.34, -0.4],
    ['birch', 152, 146, 1.22, 0.6],
    ['pine', 178, 146, 1.44, -0.2],
    ['oak', 202, 134, 1.38, 0.5],
    ['pine', 214, 162, 1.5, -0.3],
    ['birch', 228, 124, 1.28, 0.4],
    ['cypress', 194, 174, 1.3, 0],
    ['pine', 168, 182, 1.4, -0.4],
    ['oak', 154, 200, 1.32, 0.3],
    ['birch', 184, 206, 1.22, -0.5],
    ['pine', 202, 198, 1.46, 0.2],
    ['pine', 168, 48, 1.38, -0.3],
    ['oak', 184, 12, 1.4, 0.4],
    ['birch', 164, -18, 1.26, -0.2],
    ['pine', 196, -54, 1.52, 0.5],
    ['pine', 186, -108, 1.46, -0.4],
    ['oak', 224, 62, 1.44, 0.2],
    ['pine', 236, 12, 1.5, -0.3],

    // Gentle low edge grove framing the far south-west & south-east corners (leaves camera center wide open!)
    ['pine', -18, 204, 1.28, 0.3],
    ['oak', -6, 218, 1.2, -0.4],
    ['birch', 120, 204, 1.18, 0.4],
    ['pine', 132, 218, 1.26, -0.2],

    // Foreground corner accents (far from camera center sightline & Royal Road!)
    ['pine', -92, 92, 1.25, 0.4],
    ['oak', -78, 108, 1.15, -0.6],
    ['pine', 102, 86, 1.28, -0.3],
  ];

  const treeClearPad = (kind: TreeKind, ts: number): number => {
    if (kind === 'pine') return 6.4 * ts;
    if (kind === 'oak') return 6.2 * ts;
    if (kind === 'birch') return 4.6 * ts;
    return 3.8 * ts;
  };

  // Bosques fechados nas bordas (como nas referências): [x, z, quantidade]
  const groves: Array<[number, number, number]> = [
    [-96, 48, 5], [-82, 72, 6], [-100, 88, 5], [-62, 90, 4], [102, 66, 6], [118, 96, 5],
    [82, 84, 3], [98, 44, 4], [-6, 192, 5], [34, 200, 4], [112, 192, 5], [-132, 96, 6],
    [152, 108, 6], [30, 176, 3], [80, 180, 3], [-92, -46, 3], [106, -52, 4], [-62, -88, 4], [66, -90, 4], [8, -94, 4],
    [-140, 104, 4], [-130, 152, 4], [-108, 206, 4], [-58, 214, 4], [-8, 224, 4], [48, 226, 4],
    [96, 220, 4], [146, 200, 4], [166, 90, 4], [-146, 56, 3], [128, 58, 3], [-112, -104, 3], [118, -108, 3],
  ];
  groves.forEach(([gx, gz, count], g) => {
    for (let i = 0; i < count; i++) {
      const a = hash2(g, i, 211) * Math.PI * 2;
      const r = i === 0 ? 0 : 5 + hash2(g, i, 223) * 7;
      forestTrees.push([
        i % 5 === 4 ? 'oak' : 'pine',
        gx + Math.cos(a) * r,
        gz + Math.sin(a) * r,
        0.9 + hash2(g, i, 227) * 0.45,
        hash2(g, i, 229) * 3,
      ]);
    }
  });

  for (const [kind, tx, treeZ, ts, yaw, explicitBaseY] of forestTrees) {
    // A vila cresceu para o norte: a mata de trás recua na mesma medida
    const tz = treeZ <= -68 && treeZ > -90 ? treeZ - 14 : treeZ;
    const pad = treeClearPad(kind, ts);
    if (!isClearOfTown(tx, tz, pad * 0.55)) continue;
    if (!isClearOfMountains(tx, tz, pad) || !isClearOfGlobaisCorridor(tx, tz, pad * 0.72)) continue;
    const baseY = explicitBaseY !== undefined ? explicitBaseY : groundTopAt(tx, tz, 0.2);
    if (kind === 'pine') addPineTree(b, tx, tz, ts, baseY, yaw);
    else if (kind === 'oak') addOakTree(b, tx, tz, ts, baseY, yaw);
    else if (kind === 'birch') addBirchTree(b, tx, tz, ts, baseY, yaw);
    else addCypressTree(b, tx, tz, ts, baseY);
  }

  // Árvores pequenas e arbustos nos gramados entre as construções da Base,
  // sempre fora dos caminhos, dos terrenos e dos postes
  const villageGreens: Array<[number, number, 'oak' | 'birch' | 'cypress' | 'shrub']> = [
    [-28, -35, 'oak'], [-42, -36, 'cypress'], [-12, -41, 'shrub'], [-16, -33, 'birch'],
    [27, -40, 'oak'], [44, -41, 'cypress'], [20, -33, 'shrub'], [33, -34, 'birch'],
    [-43, 4, 'birch'], [-44, 18, 'oak'], [-40, 30, 'shrub'], [-22, 30, 'oak'],
    [-8, 30, 'cypress'], [-18, 24, 'shrub'], [12, 29, 'birch'], [24, 33, 'shrub'],
    [27, 12, 'oak'], [45, 11, 'birch'], [48, -2, 'shrub'], [42, 18, 'cypress'],
    [-61, 4, 'cypress'], [48, 31, 'oak'], [-28, -14, 'shrub'], [30, -14, 'shrub'],
    [-20, 14, 'birch'], [20, 14, 'cypress'], [-30, 2, 'shrub'], [30, 3, 'oak'],
    [-44, -12, 'birch'], [46, -14, 'oak'], [-24, -44, 'cypress'], [40, 34, 'birch'],
    [-36, 33, 'cypress'], [-46, 28, 'birch'], [24, -44, 'birch'], [50, 24, 'shrub'],
  ];
  villageGreens.forEach(([gx, gz, kind], i) => {
    const s = 0.62 + hash2(i, 1, 601) * 0.14;
    const radius = kind === 'oak' ? 4.2 * s : kind === 'birch' ? 3.2 * s : 2.4;
    if (!isClearOfTown(gx, gz, radius)) return;
    if (REGION_STREET_LAMPS.some((l) => Math.hypot(l.x - gx, l.z - gz) < radius + 1.5)) return;
    const yaw = hash2(i, 2, 601) * 3;
    if (kind === 'oak') addOakTree(b, gx, gz, s, 0, yaw);
    else if (kind === 'birch') addBirchTree(b, gx, gz, s, 0, yaw);
    else if (kind === 'cypress') addCypressTree(b, gx, gz, s);
    else addShrub(b, gx, gz, 0.9, 0, i % 2 ? KPAL.flowerWhite : KPAL.flowerGold);
  });

  // Natural shrubs / flowering bushes framing roads, corners & forest edges
  const shrubs: Array<[number, number, number, RGB | undefined]> = [
    [-64, -56, 1.1, KPAL.flowerWhite],
    [-30, -68, 1.0, KPAL.flowerGold],
    [16, -64, 1.15, KPAL.flowerLavender],
    [60, -56, 1.05, KPAL.flowerCoral],
    [-70, -2, 0.95, KPAL.flowerGold],
    [-70, 32, 1.05, KPAL.flowerWhite],
    [-54, 48, 1.0, KPAL.flowerCoral],
    [76, -12, 1.05, KPAL.flowerWhite],
    [52, 22, 0.95, KPAL.flowerGold],
    [12, 62, 1.05, KPAL.flowerWhite],
    [60, 62, 1.05, KPAL.flowerGold],
    [-12, 68, 1.1, undefined],
    [-46, 60, 1.15, undefined],
    [60, 28, 1.1, undefined],
    [-34, -84, 1.25, undefined],
    [28, -86, 1.25, undefined],
    // Outer "Terreno" district shrubs framing the plaza & woodland edges
    [40, 122, 1.0, KPAL.flowerGold],
    [68, 122, 1.0, KPAL.flowerWhite],
    [-8, 146, 1.1, KPAL.flowerLavender],
    [116, 146, 1.1, KPAL.flowerCoral],
    [40, 144, 1.0, KPAL.flowerWhite],
    [68, 144, 1.0, KPAL.flowerGold],
  ];
  for (const [sx, sz, ss, fc] of shrubs) {
    if (!isClearOfMountains(sx, sz, 2.8 * ss) || !isClearOfGlobaisCorridor(sx, sz, 2.2 * ss)) continue;
    if (!isClearOfTown(sx, sz, 2.8 * ss)) continue;
    addShrub(b, sx, sz, ss, groundTopAt(sx, sz, 0.2), fc);
  }

  // Clustered mossy boulder outcrops at mountain bases, forest clearings & wall outer flanks
  const rockClusters: Array<[number, number, number, number, number?]> = [
    [-86, -68, 1.15, 0.4],
    [-28, -82, 1.0, -0.5],
    [24, -84, 1.2, 0.3],
    [82, -66, 1.1, -0.25],
    [-86, -12, 1.05, 0.7],
    [-106, 14, 1.35, -0.4],
    [92, -20, 1.15, 0.55],
    [110, 22, 1.4, -0.3],
    [-70, 64, 1.05, 0.6],
    [76, 58, 1.1, -0.65],
    [-14, 82, 0.9, 0.25],
    // Outer district framing boulders (kept well clear of terreno1..6 even at Tier 5!)
    [-42, 148, 0.95, 0.45],
    [138, 108, 1.1, -0.35],
    [-22, 168, 1.15, 0.2],
    [128, 168, 1.1, -0.5],
    // Deep valley border boulder outcrops
    [-58, 152, 1.35, 0.4],
    [-104, 114, 1.45, -0.35],
    [-156, 78, 1.5, 0.6],
    [172, 112, 1.42, 0.25],
    [198, 160, 1.5, -0.45],
    [158, 192, 1.3, 0.5],
    [-46, 192, 1.3, -0.25],
    // Pedras no meio do campo, onde as montanhas do fundo não chegam
    [-116, 82, 1.0, 0.3],
    [-92, 122, 0.9, -0.4],
    [-124, 140, 1.15, 0.5],
    [-112, 178, 1.0, -0.2],
    [-84, 198, 1.2, 0.35],
    [-22, 214, 0.9, -0.5],
    [20, 210, 1.1, 0.25],
    [78, 208, 1.0, -0.3],
    [128, 186, 1.2, 0.45],
    [152, 66, 1.0, -0.35],
    [136, 82, 0.9, 0.55],
    [-120, -88, 1.0, 0.2],
    [126, -84, 1.1, -0.45],
  ];
  for (let i = 0; i < rockClusters.length; i++) {
    const [rx, rz, rs, ryaw, rBaseY] = rockClusters[i];
    if (!isClearOfMountains(rx, rz, 4.8 * rs) || !isClearOfGlobaisCorridor(rx, rz, 4.5 * rs)) continue;
    if (!isClearOfTown(rx, rz, 4.5 * rs)) continue;
    const baseY = rBaseY !== undefined ? rBaseY : groundTopAt(rx, rz, 0.2);
    addRockCluster(b, rx, rz, rs, baseY, ryaw, i + 1);
  }

  // Fallen mossy woodland logs safely deep inside the northern, flanking & outer forests
  const fallenLogs: Array<[number, number, number]> = [
    [-44, -82, 0.35],
    [56, -86, -0.42],
    [-92, -52, 0.95],
    [98, -48, -0.88],
    [-20, 164, 0.42],
    [126, 162, -0.38],
    [-68, 128, 0.62],
    [166, 158, -0.55],
  ];
  for (const [lx, lz, lyaw] of fallenLogs) {
    if (!isClearOfMountains(lx, lz, 4.2) || !isClearOfGlobaisCorridor(lx, lz, 3.8)) continue;
    if (!isClearOfTown(lx, lz, 3.6)) continue;
    addFallenLog(b, lx, lz, lyaw, groundTopAt(lx, lz, 0.2));
  }

  // Curated wildflower beds tucked cleanly beside cottages, plazas & meadow bends (zero road overlap!)
  const flowerBeds: Array<[number, number, RGB, RGB]> = [
    [-18, -28, KPAL.flowerGold, KPAL.flowerWhite],
    [18, -26, KPAL.flowerCoral, KPAL.flowerWhite],
    [-30, -26, KPAL.flowerLavender, KPAL.flowerWhite],
    [16, -66, KPAL.flowerGold, KPAL.flowerCoral],
    [-16, -66, KPAL.flowerWhite, KPAL.flowerLavender],
    [-66, -34, KPAL.flowerCoral, KPAL.flowerGold],
    [-64, 14, KPAL.flowerGold, KPAL.flowerWhite],
    [-46, 38, KPAL.flowerLavender, KPAL.flowerCoral],
    [-20, 44, KPAL.flowerWhite, KPAL.flowerGold],
    [44, 10, KPAL.flowerCoral, KPAL.flowerWhite],
    [68, -46, KPAL.flowerGold, KPAL.flowerLavender],
    [79, -32, KPAL.flowerWhite, KPAL.flowerCoral],
    [-58, -68, KPAL.flowerGold, KPAL.flowerWhite],
    [62, -68, KPAL.flowerLavender, KPAL.flowerWhite],
    [11, 66, KPAL.flowerWhite, KPAL.flowerGold],
    [62, 72, KPAL.flowerCoral, KPAL.flowerGold],
    // Outer "Terreno" district flower beds flanking the crossroads plaza & plots
    [40, 118, KPAL.flowerGold, KPAL.flowerWhite],
    [68, 118, KPAL.flowerCoral, KPAL.flowerWhite],
    [32, 148, KPAL.flowerLavender, KPAL.flowerWhite],
    [76, 148, KPAL.flowerGold, KPAL.flowerCoral],
    [-4, 142, KPAL.flowerCoral, KPAL.flowerGold],
    [110, 142, KPAL.flowerWhite, KPAL.flowerLavender],
  ];
  for (let i = 0; i < flowerBeds.length; i++) {
    const [fx, fz, pCol, sCol] = flowerBeds[i];
    if (!isClearOfMountains(fx, fz, 2.5) || !isClearOfGlobaisCorridor(fx, fz, 2.5)) continue;
    if (!isClearOfTown(fx, fz, 2.4)) continue;
    addFlowerCluster(b, fx, fz, pCol, sCol, Math.max(0.04, groundTopAt(fx, fz, 0.2)), i + 1);
  }

  // === LUSH GROUNDCOVER (grass tufts, woodland ferns & clover mats across Base, Terreno & Globais) ===
  const isClearOfRoadsAndPlots = (x: number, z: number, pad: number): boolean =>
    isClearOfGlobaisCorridor(x, z, pad) && isClearOfTown(x, z, pad);

  // Curated grass tufts & meadow ferns distributed naturally across Base, Terreno & Globais
  const groundcoverPoints: Array<[number, number, 'grass' | 'fern' | 'clover', number]> = [
    // Base lawns (inner open green pockets)
    [-16, -42, 'grass', 1.1],
    [-20, -4, 'grass', 1.0],
    [-14, 28, 'grass', 1.05],
    [16, 18, 'grass', 1.1],
    [22, 34, 'fern', 1.0],
    [48, 4, 'grass', 1.15],
    [54, 18, 'fern', 1.05],
    [58, 36, 'grass', 1.1],
    [44, -36, 'grass', 0.95],
    [26, -44, 'clover', 1.2],
    [-40, -34, 'grass', 1.05],
    [-64, 0, 'fern', 1.1],
    [-62, 28, 'grass', 1.15],
    [-44, 52, 'grass', 1.0],
    [-16, 56, 'fern', 1.05],
    [22, 54, 'grass', 1.05],
    [-38, 4, 'grass', 1.0],
    [-36, 28, 'clover', 1.1],
    [16, -4, 'clover', 1.0],
    [44, -6, 'grass', 0.95],
    [-16, -68, 'fern', 1.1],
    [18, -68, 'fern', 1.1],
    [-58, -62, 'grass', 1.2],
    [60, -64, 'grass', 1.2],
    [-74, -22, 'fern', 1.15],
    [78, -8, 'fern', 1.15],
    // Outer "Terreno" district lawns (breaking up the wide flat outer clearing!)
    [48, 108, 'grass', 1.15],
    [60, 108, 'fern', 1.05],
    [44, 140, 'grass', 1.15],
    [64, 140, 'grass', 1.15],
    [54, 152, 'fern', 1.15],
    [38, 158, 'grass', 1.1],
    [70, 158, 'grass', 1.1],
    [-14, 124, 'grass', 1.2],
    [-12, 148, 'fern', 1.15],
    [-4, 162, 'grass', 1.2],
    [14, 164, 'clover', 1.3],
    [32, 164, 'grass', 1.15],
    [76, 164, 'grass', 1.15],
    [94, 164, 'clover', 1.3],
    [114, 162, 'grass', 1.2],
    [122, 144, 'fern', 1.15],
    [124, 120, 'grass', 1.2],
    [14, 102, 'grass', 1.15],
    [34, 100, 'fern', 1.05],
    [72, 100, 'grass', 1.15],
    [92, 102, 'fern', 1.05],
    // Outer "Globais" district lawns (framing Leaderboards & Alliance Hall!)
    [-114, 118, 'fern', 1.2],
    [-112, 134, 'grass', 1.2],
    [-108, 148, 'grass', 1.15],
    [-96, 146, 'clover', 1.4],
    [-82, 148, 'grass', 1.15],
    [-70, 146, 'fern', 1.15],
    [-54, 148, 'clover', 1.4],
    [-40, 146, 'grass', 1.15],
    [-34, 116, 'grass', 1.1],
    [-76, 114, 'fern', 1.1],
    [-76, 124, 'grass', 1.05],
    [-88, 100, 'grass', 1.15],
    [-64, 98, 'fern', 1.1],
    [-44, 100, 'grass', 1.15],
    [-108, 102, 'fern', 1.15],
    // Additional low-profile clover/moss patches in open pockets across all three regions
    [48, 28, 'clover', 1.2],
    [-58, 40, 'clover', 1.25],
    [-46, -68, 'clover', 1.2],
    [48, -68, 'clover', 1.2],
    [54, 162, 'clover', 1.35],
    [38, 144, 'clover', 1.15],
    [70, 144, 'clover', 1.15],
    [-108, 158, 'clover', 1.3],
    [-76, 158, 'clover', 1.3],
    [-38, 158, 'clover', 1.2],
  ];

  // Add subtle organic scatter ring across the broader meadow clearings (deterministic hash)
  for (let i = 0; i < 190; i++) {
    const gx = -168 + hash2(i, 1, 71) * 346;
    const gz = -108 + hash2(i, 2, 83) * 338;
    const pick = hash2(i, 3, 97);
    const kind: 'grass' | 'fern' | 'clover' =
      pick < 0.55 ? 'grass' : pick < 0.8 ? 'fern' : 'clover';
    const sc = 0.85 + hash2(i, 4, 101) * 0.45;
    groundcoverPoints.push([gx, gz, kind, sc]);
  }

  // Pre-index ALL already-emitted obstacles (roads, lanes, spurs, foundations, walls,
  // rocks, trees, shrubs, lamps, flowerbeds) for exact 2D SAT clearance checks so zero
  // grass tufts, ferns, or clover mats ever sit on a road or clip a prop.
  const obstacleParts = b.parts.filter((p) => {
    const n = p.name;
    if (n.startsWith('GrassTuft') || n === 'MeadowFern' || n === 'CloverMat') return false;
    if (/(Baseplate|Ground|Lawn|Meadow|Slab|Hill|Terrain|Cloud|Shadow|Border|Rim|Shelf|Mtn|Sky|ValleyFloor|ValleyHorizon)/i.test(n)) {
      return false;
    }
    if (p.position[1] + p.size[1] / 2 <= 0.04) return false;
    return true;
  });

  const isFootprintClear = (cx: number, cz: number, radius: number): boolean => {
    for (const p of obstacleParts) {
      const py = p.rotation?.[1] ?? 0;
      const c = Math.cos(py);
      const s = Math.sin(py);
      const dx = cx - p.position[0];
      const dz = cz - p.position[2];
      // Transform circle center into obstacle local XZ space
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const hx = p.size[0] / 2;
      const hz = p.size[2] / 2;
      const clx = Math.max(-hx, Math.min(hx, lx));
      const clz = Math.max(-hz, Math.min(hz, lz));
      const ex = lx - clx;
      const ez = lz - clz;
      if (ex * ex + ez * ez < radius * radius) return false;
    }
    return true;
  };

  for (let i = 0; i < groundcoverPoints.length; i++) {
    const [gx, gz, kind, sc] = groundcoverPoints[i];
    if (!isClearOfMountains(gx, gz, 2.2) || !isClearOfRoadsAndPlots(gx, gz, 1.4)) continue;
    // Exact bounding radius covering rotated blades/fronds/lobes + generous curb margin
    const coverRadius = kind === 'clover' ? 1.85 * sc + 0.35 : kind === 'fern' ? 1.55 * sc + 0.25 : 0.9 * sc + 0.25;
    if (!isFootprintClear(gx, gz, coverRadius)) continue;
    const gy = Math.max(0.04, groundTopAt(gx, gz, 0.2));
    const yaw = hash2(i, 9, 127) * Math.PI * 2;
    if (kind === 'grass') {
      addGrassTuft(b, gx, gz, sc, gy, yaw, i + 1);
    } else if (kind === 'fern') {
      addMeadowFern(b, gx, gz, sc, gy, yaw);
    } else {
      addCloverMat(b, gx, gz, 3.6 * sc, 2.8 * sc, gy, yaw, i + 1);
    }
  }

  // === MOUNTAIN AMPHITHEATER (North Horizon + West & East Flanks anchored right to the Wall!) ===
  addValleyMountains(b);
  addHighlands(b);

  // Lowered soft translucent sky clouds that drift slowly & fade over built regions
  for (const c of CLOUD_CLUSTERS) {
    const tr = Math.round((1 - computeCloudOpacity(c.x, c.z)) * 100) / 100;
    cloudPuffs(c).forEach((puff, i) => {
      b.box(
        `${i === 0 ? 'SkyCloud' : 'SkyCloudTop'}_${c.id}`,
        c.x + puff.dx,
        c.y + puff.dy,
        c.z,
        puff.d,
        puff.h,
        puff.d,
        KPAL.cloudWhite,
        'smoothPlastic',
        { canCollide: false, transparency: tr, shape: 'cylinder' }
      );
    });
  }

  // === REGION STREET LAMPS (auto dusk-to-dawn weak globalized lighting across Base & Terreno) ===
  for (const lamp of REGION_STREET_LAMPS) {
    b.boxOn(`LampBase_${lamp.id}`, lamp.x, 0.02, lamp.z, 1.15, 0.65, 1.15, KPAL.stoneDark);
    b.boxOn(`LampPost_${lamp.id}`, lamp.x, 0.67, lamp.z, 0.34, 4.35, 0.34, KPAL.iron);
    b.boxOn(`LampCollar_${lamp.id}`, lamp.x, 5.02, lamp.z, 0.85, 0.18, 0.85, KPAL.iron);
    b.boxOn(
      `LampBulb_${lamp.id}`,
      lamp.x,
      5.2,
      lamp.z,
      0.66,
      0.78,
      0.66,
      [0.82, 0.78, 0.68],
      'smoothPlastic',
      {
        canCollide: false,
        transparency: 0.22,
      }
    );
    b.boxOn(`LampCap_${lamp.id}`, lamp.x, 5.98, lamp.z, 1.05, 0.26, 1.05, KPAL.stoneDeep);
    b.boxOn(`LampFinial_${lamp.id}`, lamp.x, 6.24, lamp.z, 0.34, 0.28, 0.34, KPAL.gold);
  }

  removeClipping(b);
  addGroundTones(b);
}
