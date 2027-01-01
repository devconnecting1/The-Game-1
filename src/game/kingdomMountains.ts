/**
 * Montanhas de desenho, o planalto que fecha o vale e a neblina atrás dele.
 *
 * Cada montanha é feita de poucas rochas grandes com contorno irregular (caixas
 * mais rampas deitadas nos cantos), paredes de pedra cinza quente, topo quase branco chanfrado e
 * contrafortes inclinados. Quanto mais longe do vale, mais a cor some na névoa.
 * Tudo usa caixas, rampas e discos, que existem igual na web e no Roblox.
 */
import { isMountainRock, SolidGrid, toSolid } from './overlap';
import { addPineTier } from './pineTrees';
import { CLOUD_VARIANTS } from './clouds';
import { hash2, KPAL, type PartBuilder, type RGB } from './sceneTypes';

export type Massif = [x: number, z: number, sx: number, sy: number, sz: number, yaw: number];
export type MassifKind = 'peak' | 'mesa' | 'crags';

/** Área jogável; fora dela o chão sobe e vira planalto com montanhas. */
export const VALLEY_EDGE = {
  north: -135,
  south: 245,
  step: 40,
  westUpper: -140,
  eastUpper: 148,
  westLower: -175,
  eastLower: 190,
} as const;

export const HIGHLAND_TOP = 8;
const MTN_BASE_Y = -2.5;

export function isOnHighland(x: number, z: number): boolean {
  const e = VALLEY_EDGE;
  if (z < e.north || z > e.south) return true;
  if (z <= e.step) return x < e.westUpper || x > e.eastUpper;
  return x < e.westLower || x > e.eastLower;
}

interface RockTones {
  side: RGB;
  sideAlt: RGB;
  top: RGB;
  bevel: RGB;
}

const TONES: RockTones[] = [
  { side: [0.55, 0.52, 0.48], sideAlt: [0.64, 0.61, 0.56], top: [0.87, 0.85, 0.81], bevel: [0.75, 0.73, 0.68] },
  { side: [0.58, 0.56, 0.53], sideAlt: [0.67, 0.65, 0.61], top: [0.84, 0.83, 0.8], bevel: [0.73, 0.72, 0.68] },
  { side: [0.51, 0.48, 0.44], sideAlt: [0.6, 0.57, 0.52], top: [0.89, 0.87, 0.82], bevel: [0.77, 0.74, 0.69] },
];

const MIST_COLOR: RGB = [0.79, 0.82, 0.84];

/** 0 na beira do vale, perto de 1 lá no horizonte: quanto a névoa apaga a cor. */
function haze(x: number, z: number): number {
  const e = VALLEY_EDGE;
  const west = z <= e.step ? e.westUpper : e.westLower;
  const east = z <= e.step ? e.eastUpper : e.eastLower;
  const out = Math.max(west - x, x - east, e.north - z, z - e.south, 0);
  return Math.min(0.9, Math.max(0, (out - 22) / 130));
}

function fade(color: RGB, k: number): RGB {
  return [
    color[0] + (MIST_COLOR[0] - color[0]) * k,
    color[1] + (MIST_COLOR[1] - color[1]) * k,
    color[2] + (MIST_COLOR[2] - color[2]) * k,
  ];
}

function localFrame(x: number, z: number, yaw: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return (u: number, v: number): [number, number] => [x + u * c + v * s, z - u * s + v * c];
}

type Point = [number, number];

/** Pegada da montanha no chão. Nada dela passa daqui: árvores e pedras nascem logo fora. */
interface Footprint {
  x: number;
  z: number;
  sx: number;
  sz: number;
  yaw: number;
}

/** Coordenadas de um ponto (ou direção) vistas de dentro da pegada. */
function toFoot(f: Footprint, dx: number, dz: number): Point {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Traz um ponto para dentro da pegada, deixando uma folga `r`. */
function clampToFoot(f: Footprint, px: number, pz: number, r: number): Point {
  const [u, v] = toFoot(f, px - f.x, pz - f.z);
  const hu = Math.max(0, f.sx / 2 - r);
  const hv = Math.max(0, f.sz / 2 - r);
  return localFrame(f.x, f.z, f.yaw)(Math.min(hu, Math.max(-hu, u)), Math.min(hv, Math.max(-hv, v)));
}

/** Quanto dá para andar de `p` na direção `n` sem sair da pegada. */
function roomInFoot(f: Footprint, p: Point, n: Point): number {
  const at = toFoot(f, p[0] - f.x, p[1] - f.z);
  const dir = toFoot(f, n[0], n[1]);
  const half = [f.sx / 2, f.sz / 2];
  let room = Infinity;
  for (let i = 0; i < 2; i++) {
    if (Math.abs(at[i]) > half[i]) return 0;
    if (Math.abs(dir[i]) > 1e-6) room = Math.min(room, (Math.sign(dir[i]) * half[i] - at[i]) / dir[i]);
  }
  return room;
}

/**
 * Canto triangular deitado: uma rampa virada de lado. `d` é o ângulo reto e
 * `a` e `c` são as outras duas pontas, todas no plano do chão.
 */
function addCorner(
  b: PartBuilder,
  name: string,
  d: Point,
  a: Point,
  c: Point,
  y0: number,
  h: number,
  color: RGB
): void {
  const ax = a[0] - d[0];
  const az = a[1] - d[1];
  const cx = c[0] - d[0];
  const cz = c[1] - d[1];
  const la = Math.hypot(ax, az);
  const lc = Math.hypot(cx, cz);
  const s = ax * cz - az * cx >= 0 ? 1 : -1;
  b.box(name, d[0] + (ax + cx) / 2, y0 + h / 2, d[1] + (az + cz) / 2, h, la, lc, color, 'smoothPlastic', {
    rotation: [Math.atan2(az / la, (-s * ax) / la), 0, (s * Math.PI) / 2],
    shape: 'wedge',
    canCollide: false,
  });
}

/** Contorno de oito lados: os quatro cantos são cortados em tamanhos diferentes. */
interface Outline {
  hw: number;
  hd: number;
  front: number;
  back: number;
  cuts: [number, number, number, number];
}

function rockOutline(w: number, d: number, seed: number): Outline {
  const r = (i: number) => hash2(seed, i, 509);
  return {
    hw: w / 2,
    hd: d / 2,
    front: d * (0.12 + r(1) * 0.33),
    back: d * (0.12 + r(2) * 0.33),
    cuts: [0, 1, 2, 3].map((i) => w * Math.max(0.02, r(3 + i) * 0.48 - 0.04)) as Outline['cuts'],
  };
}

/** Um bloco de rocha com o contorno irregular, do chão `y0` até `y0 + h`. */
function addPrism(
  b: PartBuilder,
  name: string,
  x: number,
  z: number,
  yaw: number,
  o: Outline,
  scale: number,
  y0: number,
  h: number,
  color: RGB,
  canCollide: boolean
): void {
  const at = localFrame(x, z, yaw);
  const hw = o.hw * scale;
  const hd = o.hd * scale;
  const f = o.front * scale;
  const g = o.back * scale;
  const [fl, fr, bl, br] = o.cuts.map((c) => c * scale);
  const slab = (u1: number, u2: number, v1: number, v2: number) => {
    const [px, pz] = at((u1 + u2) / 2, (v1 + v2) / 2);
    b.boxOn(name, px, y0, pz, u2 - u1, h, v2 - v1, color, 'smoothPlastic', { rotation: [0, yaw, 0], canCollide });
  };
  slab(-hw, hw, -hd + f, hd - g);
  slab(-hw + fl, hw - fr, -hd, -hd + f);
  slab(-hw + bl, hw - br, hd - g, hd);
  addCorner(b, name, at(-hw + fl, -hd + f), at(-hw, -hd + f), at(-hw + fl, -hd), y0, h, color);
  addCorner(b, name, at(hw - fr, -hd + f), at(hw, -hd + f), at(hw - fr, -hd), y0, h, color);
  addCorner(b, name, at(-hw + bl, hd - g), at(-hw, hd - g), at(-hw + bl, hd), y0, h, color);
  addCorner(b, name, at(hw - br, hd - g), at(hw, hd - g), at(hw - br, hd), y0, h, color);
}

/** Face inclinada encostada num dos lados da rocha. */
function addButtress(
  b: PartBuilder,
  name: string,
  x: number,
  z: number,
  yaw: number,
  o: Outline,
  side: number,
  height: number,
  color: RGB,
  foot?: Footprint
): void {
  const [fl, fr] = o.cuts;
  const front = side % 4 === 0;
  const backSide = side % 4 === 2;
  const along = front || backSide;
  const length = (along ? o.hw * 2 - fl - fr : o.hd * 2 - o.front - o.back) * 0.8;
  const sign = along ? (front ? -1 : 1) : side % 4 === 1 ? -1 : 1;
  const cu = along ? (fl - fr) / 2 : sign * o.hw;
  const cv = along ? sign * o.hd : (o.front - o.back) / 2;
  let depth = Math.min(o.hw, o.hd) * 0.55;
  if (foot) {
    // as duas pontas do lado precisam caber na pegada
    const at = localFrame(x, z, yaw);
    const [ox, oz] = at(cu, cv);
    const [nx, nz] = at(cu + (along ? 0 : sign), cv + (along ? sign : 0));
    for (const t of [-0.5, 0.5]) {
      const corner = at(cu + (along ? length * t : 0), cv + (along ? 0 : length * t));
      depth = Math.min(depth, roomInFoot(foot, corner, [nx - ox, nz - oz]));
    }
    if (depth < 1.5) return;
  }
  const u = along ? cu : cu + (sign * depth) / 2;
  const v = along ? cv + (sign * depth) / 2 : cv;
  // o lado alto da rampa fica encostado na rocha
  const turn = front ? 0 : backSide ? Math.PI : side % 4 === 1 ? Math.PI / 2 : -Math.PI / 2;
  const [px, pz] = localFrame(x, z, yaw)(u, v);
  b.boxOn(name, px, MTN_BASE_Y, pz, length, height, depth, color, 'smoothPlastic', {
    rotation: [0, yaw + turn, 0],
    shape: 'wedge',
    canCollide: false,
  });
}

/** Uma rocha grande: paredes irregulares, topo claro com a beirada em dois níveis. */
function addCrag(
  b: PartBuilder,
  name: string,
  x: number,
  z: number,
  w: number,
  d: number,
  top: number,
  yaw: number,
  side: RGB,
  t: RockTones,
  detailed = true,
  foot?: Footprint
): void {
  const seed = Math.round(x * 31 + z * 17);
  const k = haze(x, z);
  const o = rockOutline(w, d, seed);
  addPrism(b, name, x, z, yaw, o, 1, MTN_BASE_Y, top - MTN_BASE_Y, fade(side, k), true);
  if (!detailed) {
    addPrism(b, `${name}Top`, x, z, yaw, o, 0.95, top, 1.8, fade(t.top, k), false);
    return;
  }
  addPrism(b, `${name}Bevel`, x, z, yaw, o, 0.97, top, 1.3, fade(t.bevel, k), false);
  addPrism(b, `${name}Top`, x, z, yaw, o, 0.86, top + 1.3, 1, fade(t.top, k), false);
  const first = Math.floor(hash2(seed, 7, 509) * 4);
  for (let i = 0; i < 2; i++) {
    const height = (top - MTN_BASE_Y) * (0.5 + hash2(seed, 8 + i, 509) * 0.42);
    addButtress(b, `${name}Facet`, x, z, yaw, o, first + i * (seed % 2 ? 1 : 2), height, fade(t.sideAlt, k), foot);
  }
}

/** Pedra solta caída no pé da montanha. */
function addBoulder(
  b: PartBuilder,
  name: string,
  x: number,
  ground: number,
  z: number,
  size: number,
  seed: number,
  color: RGB
): void {
  b.boxOn(name, x, ground - size * 0.25, z, size, size * 0.8, size * 0.9, color, 'smoothPlastic', {
    rotation: [
      (hash2(seed, 1, 5) - 0.5) * 0.6,
      hash2(seed, 2, 5) * Math.PI,
      (hash2(seed, 3, 5) - 0.5) * 0.6,
    ],
    canCollide: false,
  });
}

/** Pinheiro em três camadas, igual aos da vila, para o alto e o pé das rochas. */
function addRockPine(
  b: PartBuilder,
  name: string,
  x: number,
  baseY: number,
  z: number,
  scale: number,
  yaw: number
): void {
  b.group(() => {
    b.boxOn(`${name}Trunk`, x, baseY, z, 1.2 * scale, 3 * scale, 1.2 * scale, KPAL.trunkDark, 'smoothPlastic', {
      canCollide: false,
    });
    // [altura do pé, largura, altura, cor]
    const tiers: Array<[number, number, number, RGB]> = [
      [2.4, 7.4, 4.6, KPAL.pineDark],
      [5.0, 5.8, 4.2, KPAL.pineMid],
      [7.6, 4.0, 3.8, KPAL.pineLight],
    ];
    tiers.forEach(([y, width, height, color], t) => {
      const depth = width * 0.34 * scale;
      for (let i = 0; i < 4; i++) {
        const a = yaw + t * 0.78 + (i * Math.PI) / 2;
        b.boxOn(
          name,
          x - Math.sin(a) * (depth / 2),
          baseY + y * scale,
          z - Math.cos(a) * (depth / 2),
          width * 0.62 * scale,
          height * scale,
          depth,
          color,
          'smoothPlastic',
          { rotation: [0, a, 0], shape: 'wedge', canCollide: false }
        );
      }
    });
  });
}

/** [u, v, largura, fundo, altura, giro] em fração da pegada */
type Block = [number, number, number, number, number, number];

const LAYOUTS: Record<MassifKind, Block[]> = {
  peak: [
    [-0.06, -0.06, 0.76, 0.72, 1.0, 0.1],
    [0.17, 0.15, 0.48, 0.5, 0.52, -0.45],
  ],
  mesa: [
    [0.0, -0.02, 0.82, 0.74, 0.62, -0.15],
    [-0.14, -0.1, 0.48, 0.46, 0.96, 0.5],
  ],
  crags: [
    [-0.15, -0.03, 0.56, 0.78, 0.9, 0.25],
    [0.14, 0.06, 0.52, 0.62, 0.56, -0.35],
  ],
};

/** Uma montanha inteira, sempre dentro da pegada sx × sz (usada para afastar árvores). */
export function addMassif(
  b: PartBuilder,
  prefix: string,
  [x, z, sx, sy, sz, yaw]: Massif,
  kind: MassifKind,
  tone: number
): void {
  const t = TONES[tone % TONES.length];
  const at = localFrame(x, z, yaw);
  const seed = Math.round(x * 13 + z * 7);

  const foot: Footprint = { x, z, sx, sz, yaw };

  const start = b.parts.length;
  LAYOUTS[kind].forEach(([u, v, w, d, h, turn], i) => {
    const [cx, cz] = at(sx * u, sz * v);
    const vary = 0.82 + hash2(seed, i, 17) * 0.36;
    const top = sy * h * vary * 0.76;
    const name = `${prefix}${i === 0 ? 'Base' : 'Mid'}`;
    addCrag(b, name, cx, cz, sx * w, sz * d, top, yaw + turn, i % 2 ? t.sideAlt : t.side, t, true, foot);
    // Um ou outro topo tem pinheiros, para quebrar a repetição
    if (i === 0 && tone % 3 === 1) {
      const gap = Math.min(sx, sz) * 0.09;
      addRockPine(b, `${prefix}Tree`, cx - gap, top + 2.3, cz, 0.62, yaw);
      addRockPine(b, `${prefix}Tree`, cx + gap * 0.7, top + 2.3, cz + gap * 0.5, 0.45, yaw + 0.6);
    }
  });

  addFoot(b, prefix, foot, t, seed, start);
}

/** Anda para fora, rumo ao vale, até a peça solta não entrar mais na rocha da própria montanha. */
function outOfRock(rocks: SolidGrid, spot: Point, dir: Point, size: number): Point {
  let [x, z] = spot;
  for (let i = 0; i < 40; i++) {
    const y = isOnHighland(x, z) ? HIGHLAND_TOP : 0;
    const probe = toSolid({ name: 'Probe', className: 'Part', size: [size, 12, size], position: [x, y + 6.1, z], color: [0, 0, 0], material: 'smoothPlastic', anchored: true, canCollide: false, transparency: 0 });
    if (!rocks.hit(probe)) break;
    x += dir[0] * 0.8;
    z += dir[1] * 0.8;
  }
  return [x, z];
}

// Northern horizon peaks (widened across full panorama!)
export const NORTH_MTNS: Massif[] = [
  [-212, -142, 82, 40, 56, -0.22],
  [-136, -148, 72, 42, 48, 0.0],
  [-78, -154, 78, 52, 52, 0.22],
  [-20, -156, 70, 46, 48, -0.22],
  [38, -152, 82, 58, 54, 0.0],
  [96, -154, 74, 48, 50, 0.22],
  [146, -146, 70, 42, 48, -0.22],
  [216, -138, 86, 42, 56, 0.0],
];

// West Mountain Ridge — solidly anchors the West Curtain Wall & frames outer Terreno!
export const WEST_MTNS: Massif[] = [
  [-112, -8, 46, 36, 46, 0.18], // Direct stone anchor massif wrapping West Bastion (-98, -6)
  [-106, -24, 30, 24, 30, -0.35], // Cliff shoulder wrapping behind wall joint
  [-126, -54, 54, 40, 54, -0.14],
  [-132, -100, 60, 46, 58, 0.2],
  [-118, 28, 38, 26, 42, 0.3], // Outer south-west framing shoulder
  [-194, 72, 62, 30, 58, -0.2], // Sweeping valley ridge past west meadow & Globais
  [-214, 128, 68, 34, 64, 0.22], // Framing massif west of Globais
  [-206, 186, 62, 26, 58, -0.18], // Low south-west closing ridge
  [-214, -40, 74, 38, 68, 0.14], // Far west horizon range
  [-228, 28, 78, 32, 72, -0.24],
];

// East Mountain Ridge — solidly anchors the East Curtain Wall & frames outer Terreno!
export const EAST_MTNS: Massif[] = [
  [120, 6, 46, 36, 48, -0.2], // Direct stone anchor massif wrapping East Bastion (107.5, 8)
  [116, -12, 32, 24, 30, 0.32], // Cliff shoulder wrapping behind wall joint
  [134, -44, 56, 42, 56, 0.14],
  [138, -94, 62, 48, 60, -0.18],
  [126, 42, 38, 26, 42, -0.28], // Outer south-east framing shoulder
  [224, 88, 66, 32, 62, 0.18], // Sweeping valley ridge past east meadow
  [248, 146, 72, 36, 66, -0.22], // Framing massif east of Terreno
  [232, 202, 64, 28, 58, 0.2], // Low south-east closing ridge
  [222, -32, 76, 40, 68, -0.15], // Far east horizon range
  [244, 34, 80, 34, 72, 0.24],
];

/** Formatos e tons alternados; os dois que seguram a muralha são picos. */
export function addValleyMountains(b: PartBuilder): void {
  const kinds: MassifKind[] = ['peak', 'mesa', 'crags', 'peak', 'crags', 'mesa'];
  const sides: Array<[string, Massif[], number]> = [
    ['HorizonMtn', NORTH_MTNS, 1],
    ['FlankMtnW', WEST_MTNS, 0],
    ['FlankMtnE', EAST_MTNS, 3],
  ];
  for (const [prefix, list, offset] of sides) {
    list.forEach((massif, i) => {
      addMassif(b, prefix, massif, kinds[(i + offset) % kinds.length], prefix === 'HorizonMtn' ? i + 1 : i);
    });
  }
}

/** Pedras caídas e pinheiros no pé, do lado que olha para o vale. */
function addFoot(
  b: PartBuilder,
  prefix: string,
  foot: Footprint,
  t: RockTones,
  seed: number,
  start: number
): void {
  const { x, z, sx, sz } = foot;
  const rocks = new SolidGrid();
  for (const part of b.parts.slice(start)) {
    if (isMountainRock(part.name)) rocks.add(toSolid(part));
  }
  const dx = 7.5 - x;
  const dz = 50 - z;
  const len = Math.hypot(dx, dz) || 1;
  const reach = Math.min(sx, sz) * 0.47;
  const place = (side: number, out: number): [number, number] => [
    x + (dx / len) * reach * out - (dz / len) * reach * side,
    z + (dz / len) * reach * out + (dx / len) * reach * side,
  ];
  for (let i = 0; i < 4; i++) {
    const size = Math.min(sx, sz) * (0.07 + hash2(seed, i, 47) * 0.11);
    const spot = place(-0.7 + i * 0.46 + (hash2(seed, i, 41) - 0.5) * 0.2, 0.92 + hash2(seed, i, 43) * 0.2);
    const [px, pz] = outOfRock(rocks, clampToFoot(foot, spot[0], spot[1], size * 0.75), [dx / len, dz / len], size * 1.2);
    const ground = isOnHighland(px, pz) ? HIGHLAND_TOP : 0;
    addBoulder(b, `${prefix}Rock`, px, ground, pz, size, seed + i, fade(i % 2 ? t.bevel : t.top, haze(px, pz)));
  }
  for (let i = 0; i < 2; i++) {
    const scale = 0.75 + hash2(seed, i, 59) * 0.35;
    const spot = place(-0.35 + i * 0.6, 1.02 + hash2(seed, i, 53) * 0.14);
    const [px, pz] = outOfRock(rocks, clampToFoot(foot, spot[0], spot[1], 4 * scale), [dx / len, dz / len], 6 * scale);
    const ground = isOnHighland(px, pz) ? HIGHLAND_TOP : 0;
    addRockPine(b, `${prefix}Tree`, px, ground, pz, scale, seed + i);
  }
}

interface RidgeRow {
  from: [number, number];
  to: [number, number];
  spacing: number;
  width: number;
  height: number;
  bevel: boolean;
}

/** Fileiras de fundo: fecham o vale e escondem o fim do mapa. */
const RIDGE_ROWS: RidgeRow[] = (() => {
  const e = VALLEY_EDGE;
  const row = (
    from: [number, number],
    to: [number, number],
    spacing: number,
    width: number,
    height: number,
    bevel = false
  ): RidgeRow => ({ from, to, spacing, width, height, bevel });
  return [
    // Borda do planalto (colada no vale). O sul é baixo para não tapar a câmera.
    row([e.westUpper - 22, -124], [e.westUpper - 22, 30], 52, 62, 30, true),
    row([e.westLower - 18, 60], [e.westLower - 18, 234], 54, 62, 28, true),
    row([e.eastUpper + 22, -124], [e.eastUpper + 22, 30], 52, 62, 30, true),
    row([e.eastLower + 18, 60], [e.eastLower + 18, 234], 54, 62, 28, true),
    row([-168, e.south + 20], [184, e.south + 20], 50, 58, 16, true),
    // Segunda fileira, mais alta
    row([-250, -208], [260, -208], 74, 100, 32),
    row([-268, -166], [-268, 260], 76, 96, 30),
    row([278, -166], [278, 260], 76, 96, 30),
    row([-250, e.south + 76], [260, e.south + 76], 76, 92, 18),
    // Horizonte
    row([-420, -310], [430, -310], 118, 156, 36),
    row([-394, -230], [-394, 330], 126, 142, 32),
    row([404, -230], [404, 330], 126, 142, 32),
  ];
})();

export function backRidgeMassifs(): Array<{ massif: Massif; bevel: boolean; tone: number }> {
  const out: Array<{ massif: Massif; bevel: boolean; tone: number }> = [];
  RIDGE_ROWS.forEach((row, r) => {
    const dx = row.to[0] - row.from[0];
    const dz = row.to[1] - row.from[1];
    const count = Math.max(1, Math.round(Math.hypot(dx, dz) / row.spacing));
    for (let i = 0; i <= count; i++) {
      const k = i / count;
      const vary = 0.62 + hash2(r, i, 311) * 0.78;
      const jx = (hash2(r, i, 313) - 0.5) * row.spacing * 0.3;
      const jz = (hash2(r, i, 317) - 0.5) * 20;
      // o tremor lateral não pode empurrar a borda para dentro do vale
      const along = Math.abs(dx) >= Math.abs(dz);
      out.push({
        massif: [
          row.from[0] + dx * k + (along ? jx : jz * 0.3),
          row.from[1] + dz * k + (along ? jz * 0.3 : jx),
          row.width * (0.85 + hash2(r, i, 331) * 0.3),
          row.height * vary,
          row.width * (0.85 + hash2(r, i, 337) * 0.3),
          hash2(r, i, 347) * Math.PI,
        ],
        bevel: row.bevel,
        tone: Math.floor(hash2(r, i, 349) * 3),
      });
    }
  });
  return out;
}

/** Planalto, fileiras de montanhas ao fundo e a mata distante. */
export function addHighlands(b: PartBuilder): void {
  const e = VALLEY_EDGE;
  const green: RGB = [0.27, 0.47, 0.29];
  const slab = (x1: number, x2: number, z1: number, z2: number) =>
    b.boxOn(
      'HighlandShelf',
      (x1 + x2) / 2,
      -4,
      (z1 + z2) / 2,
      x2 - x1,
      4 + HIGHLAND_TOP,
      z2 - z1,
      green,
      'smoothPlastic',
      { canCollide: false }
    );
  slab(-600, 600, -600, e.north);
  slab(-600, 600, e.south, 520);
  slab(-600, e.westUpper, e.north, e.step);
  slab(e.eastUpper, 600, e.north, e.step);
  slab(-600, e.westLower, e.step, e.south);
  slab(e.eastLower, 600, e.step, e.south);

  // Barranco inclinado na beira: (meio x, meio z, comprimento, direção para fora)
  const lip = 7;
  const edges: Array<[number, number, number, number]> = [
    [(e.westUpper + e.eastUpper) / 2, e.north, e.eastUpper - e.westUpper, Math.PI],
    [(e.westLower + e.eastLower) / 2, e.south, e.eastLower - e.westLower, 0],
    [e.westUpper, (e.north + e.step) / 2, e.step - e.north, -Math.PI / 2],
    [e.eastUpper, (e.north + e.step) / 2, e.step - e.north, Math.PI / 2],
    [e.westLower, (e.step + e.south) / 2, e.south - e.step, -Math.PI / 2],
    [e.eastLower, (e.step + e.south) / 2, e.south - e.step, Math.PI / 2],
    [(e.westLower + e.westUpper) / 2, e.step, e.westUpper - e.westLower, Math.PI],
    [(e.eastUpper + e.eastLower) / 2, e.step, e.eastLower - e.eastUpper, Math.PI],
  ];
  for (const [x, z, len, a] of edges) {
    b.boxOn(
      'HighlandShelf',
      x - (Math.sin(a) * lip) / 2,
      0,
      z - (Math.cos(a) * lip) / 2,
      len,
      HIGHLAND_TOP,
      lip,
      KPAL.grassShade,
      'smoothPlastic',
      { rotation: [0, a, 0], shape: 'wedge', canCollide: false }
    );
  }

  for (const { massif, bevel, tone } of backRidgeMassifs()) {
    const [x, z, sx, sy, sz, yaw] = massif;
    const t = TONES[tone];
    const [ox, oz] = [x + sx * 0.16, z - sz * 0.13];
    const start = b.parts.length;
    addCrag(b, 'BackRidge', x, z, sx * 0.76, sz * 0.7, sy * 0.66, yaw, t.side, t, bevel);
    addCrag(b, 'BackRidge', ox, oz, sx * 0.46, sz * 0.48, sy * 0.9 + HIGHLAND_TOP, yaw + 0.75, t.sideAlt, t, bevel);
    if (bevel) addFoot(b, 'BackRidge', { x, z, sx, sz, yaw }, t, Math.round(x * 13 + z * 7), start);
  }

  // Mata distante de pinheiros
  const canopy: RGB[] = [KPAL.pineDark, KPAL.pineMid, [0.24, 0.48, 0.25]];
  for (let i = 0; i < 260; i++) {
    const x = -270 + hash2(i, 1, 401) * 560;
    const z = -215 + hash2(i, 2, 401) * 510;
    if (!isOnHighland(x, z)) continue;
    const d = 7 + hash2(i, 3, 401) * 7;
    // Pinheirinho distante: um andar só, barato para celular
    b.group(() =>
      addPineTier(b, 'FarTree', x, HIGHLAND_TOP - 0.4, z, d, d * 1.15, fade(canopy[i % 3], haze(x, z)), hash2(i, 4, 401) * 3)
    );
  }

  addMist(b);
}

/**
 * Neblina atrás das montanhas: camadas cada vez mais fechadas até não se ver o
 * fim do mapa. A névoa do Roblox (Atmosphere) vale pela distância até a câmera e
 * deixaria a vila esbranquiçada, por isso aqui são peças com transparência.
 */
function addMist(b: PartBuilder): void {
  const e = VALLEY_EDGE;
  const far = 900;
  // [recuo a partir da borda, altura, transparência]
  const layers: Array<[number, number, number]> = [
    [14, 13, 0.8],
    [26, 18, 0.74],
    [40, 23, 0.68],
    [56, 28, 0.62],
    [74, 34, 0.54],
    [96, 40, 0.44],
    [122, 46, 0.14],
  ];
  layers.forEach(([off, y, transparency], i) => {
    const name = `Mist${i + 1}`;
    const opts = { canCollide: false, transparency };
    const north = e.north - off;
    const south = e.south + off * 0.6;
    const wu = e.westUpper - off;
    const wl = e.westLower - off;
    const eu = e.eastUpper + off;
    const el = e.eastLower + off;
    const slab = (ax: number, bx: number, az: number, bz: number) =>
      b.boxOn(name, (ax + bx) / 2, y, (az + bz) / 2, bx - ax, 0.1, bz - az, MIST_COLOR, 'smoothPlastic', opts);
    slab(-far, far, -far, north);
    slab(-far, far, south, far);
    slab(-far, wu, north, e.step);
    slab(eu, far, north, e.step);
    slab(-far, wl, e.step, south);
    slab(el, far, e.step, south);
    // Borda em tufos de nuvem, para não aparecer uma linha reta
    const outline: Point[] = [
      [wu, north],
      [eu, north],
      [eu, e.step],
      [el, e.step],
      [el, south],
      [wl, south],
      [wl, e.step],
      [wu, e.step],
    ];
    const alpha = Math.min(1, (1 - transparency) * 1.5);
    outline.forEach((from, side) => {
      const to = outline[(side + 1) % outline.length];
      const count = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 34));
      const heading = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);
      for (let k = 0; k <= count; k++) {
        const d = 34 + hash2(i * 9 + side, k, 701) * 36;
        b.box(
          name,
          from[0] + ((to[0] - from[0]) * k) / count,
          y + 0.5 + (k % 3) * 0.6,
          from[1] + ((to[1] - from[1]) * k) / count,
          d * 2,
          0.1,
          d * 1.4,
          MIST_COLOR,
          'smoothPlastic',
          {
            canCollide: false,
            transparency: Math.round((1 - alpha) * 100) / 100,
            rotation: [0, heading + (hash2(k, side, 703) - 0.5) * 0.7, 0],
            cloud: (i + side + k) % CLOUD_VARIANTS,
          }
        );
      }
    });
  });
}
