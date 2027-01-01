/**
 * Espaço próprio: árvore, arbusto, pedra, muralha, casa e estrada não se atravessam.
 * Cada peça vira um prisma (contorno no chão + faixa de altura), com a rotação inteira,
 * e o que é solto e encosta dentro de algo fixo é retirado do cenário.
 */
import type { ScenePartSpec } from './sceneTypes';

type Point = [number, number];

export interface Solid {
  part: ScenePartSpec;
  hull: Point[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Folga: peças que só se encostam não contam. */
const TOUCH = 0.05;

function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-9) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Rampas entram com os 6 cantos (lado alto em +Z); o resto, como caixa. */
export function toSolid(part: ScenePartSpec): Solid {
  const [rx, ry, rz] = part.rotation ?? [0, 0, 0];
  const [hx, hy, hz] = [part.size[0] / 2, part.size[1] / 2, part.size[2] / 2];
  const points: Point[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (part.shape === 'wedge' && sy > 0 && sz < 0) continue;
        const [x0, y0, z0] = [sx * hx, sy * hy, sz * hz];
        // Rz · Ry · Rx, a mesma ordem da web e do .rbxlx
        const y1 = y0 * Math.cos(rx) - z0 * Math.sin(rx);
        const z1 = y0 * Math.sin(rx) + z0 * Math.cos(rx);
        const x2 = x0 * Math.cos(ry) + z1 * Math.sin(ry);
        const z2 = -x0 * Math.sin(ry) + z1 * Math.cos(ry);
        const x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
        const y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
        points.push([part.position[0] + x3, part.position[2] + z2]);
        minY = Math.min(minY, part.position[1] + y3);
        maxY = Math.max(maxY, part.position[1] + y3);
      }
    }
  }
  const hull = convexHull(points);
  const xs = hull.map((p) => p[0]);
  const zs = hull.map((p) => p[1]);
  return { part, hull, minX: Math.min(...xs), maxX: Math.max(...xs), minY, maxY, minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

function separated(a: Point[], b: Point[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const [x1, z1] = a[i];
    const [x2, z2] = a[(i + 1) % a.length];
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 1e-6) continue;
    const nx = (z2 - z1) / len;
    const nz = (x1 - x2) / len;
    let minA = Infinity;
    let maxA = -Infinity;
    let minB = Infinity;
    let maxB = -Infinity;
    for (const [x, z] of a) {
      const d = x * nx + z * nz;
      minA = Math.min(minA, d);
      maxA = Math.max(maxA, d);
    }
    for (const [x, z] of b) {
      const d = x * nx + z * nz;
      minB = Math.min(minB, d);
      maxB = Math.max(maxB, d);
    }
    if (maxA <= minB + TOUCH || maxB <= minA + TOUCH) return true;
  }
  return false;
}

export function solidsOverlap(a: Solid, b: Solid): boolean {
  if (a.maxX <= b.minX + TOUCH || b.maxX <= a.minX + TOUCH) return false;
  if (a.maxZ <= b.minZ + TOUCH || b.maxZ <= a.minZ + TOUCH) return false;
  if (a.maxY <= b.minY + TOUCH || b.maxY <= a.minY + TOUCH) return false;
  return !separated(a.hull, b.hull) && !separated(b.hull, a.hull);
}

/** Grade no chão para comparar só o que está perto. */
export class SolidGrid {
  private readonly cells = new Map<string, Solid[]>();

  constructor(private readonly size = 16) {}

  private keys(s: Solid): string[] {
    const out: string[] = [];
    for (let i = Math.floor(s.minX / this.size); i <= Math.floor(s.maxX / this.size); i++) {
      for (let j = Math.floor(s.minZ / this.size); j <= Math.floor(s.maxZ / this.size); j++) out.push(`${i},${j}`);
    }
    return out;
  }

  add(solid: Solid): void {
    for (const key of this.keys(solid)) {
      const list = this.cells.get(key);
      if (list) list.push(solid);
      else this.cells.set(key, [solid]);
    }
  }

  hit(solid: Solid): Solid | undefined {
    for (const key of this.keys(solid)) {
      const found = this.cells.get(key)?.find((other) => solidsOverlap(solid, other));
      if (found) return found;
    }
    return undefined;
  }
}

/** Rocha de montanha (os pinheiros e as pedras soltas dela não contam). */
export const isMountainRock = (name: string): boolean => /^(HorizonMtn|FlankMtn[WE]|BackRidge)(?!Tree|Rock)/.test(name);
export const isTree = (name: string): boolean => /^(Pine|Oak|Birch|Cypress|FarTree|(HorizonMtn|FlankMtn[WE]|BackRidge)Tree)/.test(name);
export const isStone = (name: string): boolean => /^(Rock|Log|(HorizonMtn|FlankMtn[WE]|BackRidge)Rock)/.test(name);
export const isPlant = (name: string): boolean => /^(Shrub|Flower|GrassTuft|MeadowFern|CloverMat)/.test(name);
export const isLoose = (name: string): boolean => isTree(name) || isStone(name) || isPlant(name);
/** Estradas, cercas, roças, barracas, feno, lenha, placas e postes. */
export const isFixedScenery = (name: string): boolean =>
  /(Curb|Surface|Center)(_\d+)?$|^(Farm(Soil|Post|Rail|Crop)|Hay|Camp|WoodStack|Sign|Lamp(Base|Post))/.test(name);
/** Terreno de construção: vira uma coluna, porque o prédio cresce com o nível. */
export const isPlotGround = (name: string): boolean => /FoundCurb_|^KeepPlazaCurb/.test(name);

export function asColumn(part: ScenePartSpec): ScenePartSpec {
  return { ...part, position: [part.position[0], 20, part.position[2]], size: [part.size[0], 40, part.size[2]] };
}

/**
 * Peças a retirar: árvores, pedras e plantas (o conjunto inteiro) que atravessam
 * montanha, muralha, estrada, terreno de construção, roça ou outro tronco ou pedra.
 */
export function findClippingParts(parts: ScenePartSpec[], walls: ScenePartSpec[]): Set<ScenePartSpec> {
  const fixed = new SolidGrid();
  for (const part of parts) {
    if (isPlotGround(part.name)) fixed.add(toSolid(asColumn(part)));
    else if (isMountainRock(part.name) || isFixedScenery(part.name)) fixed.add(toSolid(part));
  }
  for (const part of walls) fixed.add(toSolid(part));

  const groups = new Map<number | ScenePartSpec, ScenePartSpec[]>();
  for (const part of parts) {
    if (!isLoose(part.name)) continue;
    const key = part.group ?? part;
    const list = groups.get(key);
    if (list) list.push(part);
    else groups.set(key, [part]);
  }

  // Árvores primeiro, depois pedras, depois plantas: quem chega depois cede o lugar
  const rank = (list: ScenePartSpec[]) => (isTree(list[0].name) ? 0 : isStone(list[0].name) ? 1 : 2);
  const taken = new SolidGrid();
  const removed = new Set<ScenePartSpec>();
  for (const list of [...groups.values()].sort((a, b) => rank(a) - rank(b))) {
    const solids = list.map(toSolid);
    // Copas podem se misturar; tronco, pedra e planta não
    const core = rank(list) === 0 ? solids.filter((s) => /Trunk|Root/.test(s.part.name)) : solids;
    if (solids.some((s) => fixed.hit(s)) || core.some((s) => taken.hit(s))) {
      list.forEach((part) => removed.add(part));
    } else if (rank(list) < 2) {
      core.forEach((s) => taken.add(s));
    }
  }
  return removed;
}
