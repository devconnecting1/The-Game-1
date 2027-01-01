/** Plantações, feno, lenha e barracas: enchem o vazio com coisas de vila. */
import { hash2, KPAL, type PartBuilder, type RGB } from './sceneTypes';

export type CropKind = 'wheat' | 'cabbage' | 'carrot';

export interface FarmFieldDef {
  x: number;
  z: number;
  w: number;
  d: number;
  crop: CropKind;
}

export const FARM_FIELDS: FarmFieldDef[] = [
  // Sul do Terreno
  { x: 30, z: 190, w: 30, d: 22, crop: 'wheat' },
  { x: 66, z: 190, w: 30, d: 22, crop: 'cabbage' },
  { x: 100, z: 188, w: 26, d: 20, crop: 'carrot' },
  // Sul das Globais
  { x: -74, z: 166, w: 32, d: 22, crop: 'wheat' },
  { x: -38, z: 184, w: 28, d: 20, crop: 'cabbage' },
  // Fora das muralhas
  { x: -74, z: 88, w: 26, d: 18, crop: 'carrot' },
  { x: -112, z: 62, w: 24, d: 18, crop: 'wheat' },
  { x: 92, z: 82, w: 28, d: 18, crop: 'wheat' },
  { x: 140, z: 108, w: 20, d: 24, crop: 'cabbage' },
];

export const HAY_SPOTS: Array<[number, number]> = [
  [48, 205], [53, 208], [12, 202], [-52, 148], [-92, 182], [-97, 176], [112, 84], [-92, 92], [150, 146],
];

export const CAMP_TENTS: Array<[number, number, number]> = [
  [64, 76, 0.5], [77, 68, 0.2], [72, 90, -0.3],
];

export const WOOD_STACKS: Array<[number, number, number]> = [
  [-50, 92, 0.4], [112, 68, -0.5], [-124, 108, 1.2], [8, 210, 0.1],
];

function addFarmField(b: PartBuilder, f: FarmFieldDef): void {
  const soil: RGB = [0.5, 0.35, 0.23];
  b.boxOn('FarmSoil', f.x, 0.02, f.z, f.w, 0.22, f.d, soil, 'smoothPlastic', { canCollide: false });
  const rows = Math.floor(f.d / 4);
  for (let i = 0; i < rows; i++) {
    const rz = f.z - f.d / 2 + (f.d / rows) * (i + 0.5);
    if (f.crop === 'wheat') {
      b.boxOn('FarmCrop', f.x, 0.24, rz, f.w - 2.4, 1.3, 2.2, i % 2 ? KPAL.wheatGold : KPAL.wheatLight, 'smoothPlastic', {
        canCollide: false,
      });
    } else {
      const step = 3.6;
      const count = Math.floor((f.w - 2.4) / step);
      for (let j = 0; j < count; j++) {
        const cx = f.x - ((count - 1) * step) / 2 + j * step;
        if (f.crop === 'cabbage') {
          // Repolho em blocos: folhas embaixo e o miolo mais claro em cima
          const yaw = (hash2(i, j, 507) - 0.5) * 0.9;
          b.boxOn('FarmCrop', cx, 0.24, rz, 2.2, 0.8, 2.2, j % 2 ? [0.36, 0.62, 0.3] : [0.45, 0.72, 0.35], 'smoothPlastic', {
            rotation: [0, yaw, 0],
            canCollide: false,
          });
          b.boxOn('FarmCrop', cx, 1.04, rz, 1.2, 0.6, 1.2, [0.58, 0.82, 0.45], 'smoothPlastic', {
            rotation: [0, yaw + 0.79, 0],
            canCollide: false,
          });
        } else {
          b.boxOn('FarmCrop', cx, 0.24, rz, 1.0, 1.5, 1.0, [0.3, 0.6, 0.27], 'smoothPlastic', {
            rotation: [0, hash2(i, j, 503) * 1.4, 0],
            canCollide: false,
          });
        }
      }
    }
  }
  // Cerca baixa nos quatro lados
  const hw = f.w / 2 + 0.8;
  const hd = f.d / 2 + 0.8;
  for (const [x, z] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, -hd], [0, hd]]) {
    b.boxOn('FarmPost', f.x + x, 0, f.z + z, 0.7, 2.2, 0.7, KPAL.trunkDark);
  }
  b.boxOn('FarmRail', f.x, 1.35, f.z - hd, hw * 2, 0.35, 0.3, KPAL.trunkLight, 'smoothPlastic', { canCollide: false });
  b.boxOn('FarmRail', f.x, 1.35, f.z + hd, hw * 2, 0.35, 0.3, KPAL.trunkLight, 'smoothPlastic', { canCollide: false });
  b.boxOn('FarmRail', f.x - hw, 1.35, f.z, 0.3, 0.35, hd * 2, KPAL.trunkLight, 'smoothPlastic', { canCollide: false });
  b.boxOn('FarmRail', f.x + hw, 1.35, f.z, 0.3, 0.35, hd * 2, KPAL.trunkLight, 'smoothPlastic', { canCollide: false });
}

/** Feno em fardos retangulares. */
function addHayStack(b: PartBuilder, x: number, z: number): void {
  b.boxOn('HayStack', x, 0, z, 4.2, 2.1, 3.0, KPAL.wheatGold);
  b.boxOn('HayCap', x, 2.1, z, 3.0, 1.5, 2.4, KPAL.wheatLight, 'smoothPlastic', { rotation: [0, 0.18, 0] });
  b.boxOn('HayCap', x, 0, z, 0.45, 2.2, 3.1, KPAL.thatchDark);
}

function addTent(b: PartBuilder, x: number, z: number, yaw: number): void {
  const cloth: RGB = [0.9, 0.84, 0.68];
  const trim: RGB = [0.62, 0.22, 0.2];
  for (let i = 0; i < 2; i++) {
    const a = yaw + i * Math.PI;
    b.boxOn('CampTent', x - Math.sin(a) * 2, 0, z - Math.cos(a) * 2, 6.4, 4.4, 4, i ? cloth : trim, 'smoothPlastic', {
      rotation: [0, a, 0],
      shape: 'wedge',
    });
  }
  b.boxOn('CampPole', x, 4.2, z, 6.8, 0.35, 0.35, KPAL.trunkDark, 'smoothPlastic', {
    rotation: [0, yaw, 0],
    canCollide: false,
  });
}

function addWoodStack(b: PartBuilder, x: number, z: number, yaw: number): void {
  for (const [off, y] of [[-1.3, 0], [0, 0], [1.3, 0], [-0.65, 1.1], [0.65, 1.1], [0, 2.2]]) {
    b.boxOn('WoodStack', x + Math.sin(yaw) * off, y, z + Math.cos(yaw) * off, 5.2, 1.15, 1.2, y > 1 ? KPAL.trunkLight : KPAL.trunkMid, 'smoothPlastic', {
      rotation: [0, yaw, 0],
    });
  }
}

/** Pegadas [x, z, largura, fundo] que árvores e pedras precisam respeitar. */
export function villagePropFootprints(): Array<[number, number, number, number]> {
  return [
    ...FARM_FIELDS.map((f): [number, number, number, number] => [f.x, f.z, f.w + 2.6, f.d + 2.6]),
    ...HAY_SPOTS.map(([x, z]): [number, number, number, number] => [x, z, 4.6, 4.6]),
    ...CAMP_TENTS.map(([x, z]): [number, number, number, number] => [x, z, 9, 9]),
    ...WOOD_STACKS.map(([x, z]): [number, number, number, number] => [x, z, 6.5, 6.5]),
  ];
}

export function addVillageProps(b: PartBuilder): void {
  for (const f of FARM_FIELDS) addFarmField(b, f);
  for (const [x, z] of HAY_SPOTS) addHayStack(b, x, z);
  for (const [x, z, yaw] of CAMP_TENTS) addTent(b, x, z, yaw);
  for (const [x, z, yaw] of WOOD_STACKS) addWoodStack(b, x, z, yaw);
}

/** Canteiro da Avenida: placa onde ela termina. */
export function addRoadSign(b: PartBuilder, x: number, z: number, yaw: number): void {
  b.boxOn('SignPost', x, 0, z, 0.8, 4.6, 0.8, KPAL.trunkDark);
  b.boxOn('SignBoard', x, 3.2, z, 4.4, 1.5, 0.5, KPAL.trunkLight, 'smoothPlastic', {
    rotation: [0, yaw, 0],
    canCollide: false,
  });
}
