/**
 * Shared types, Kingshot sunlit stylized palette, deterministic PRNG/noise helpers,
 * and PartBuilder for 1:1 Web 3D + Roblox (.rbxlx) parity.
 */

export type PartMaterial = 'smoothPlastic' | 'neon' | 'grass' | 'leafyGrass';

export type RGB = [number, number, number];

/**
 * Forma além do bloco, com o mesmo resultado na web e no Roblox:
 * wedge = rampa (WedgePart: alta em +Z, desce para -Z);
 * cylinder = cilindro em pé, size = [diâmetro, altura, diâmetro];
 * ball = esfera, size = [d, d, d].
 */
export type PartShape = 'wedge' | 'cylinder' | 'ball';

export interface ScenePartSpec {
  name: string;
  className: 'Part' | 'SpawnLocation';
  size: [number, number, number]; // Roblox studs [sx, sy, sz]
  position: [number, number, number]; // Roblox studs [x, y, z]
  rotation?: [number, number, number]; // Euler radians [rx, ry, rz]
  color: RGB; // sRGB floats 0..1 (matches Roblox Color3.new)
  material: PartMaterial;
  anchored: boolean;
  canCollide: boolean;
  transparency?: number;
  plotId?: string; // Optional interactive plot tag for 3D raycast selection in Web preview
  shape?: PartShape; // Ausente = bloco
  /** Folha de nuvem (textura macia, variante 0..2); a opacidade dela é 1 - transparency. */
  cloud?: number;
  /** Objeto a que a peça pertence (só para o teste de sobreposição). */
  group?: number;
}

export interface SceneLightingSpec {
  clockTime: number;
  brightness: number;
  ambient: RGB;
  outdoorAmbient: RGB;
  skyTop: RGB;
  skyHorizon: RGB;
  atmosphereDensity: number;
  atmosphereColor: RGB;
  atmosphereDecay: RGB;
  atmosphereOffset: number;
  globalShadows: boolean;
}

export interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface SceneSpec {
  name: string;
  parts: ScenePartSpec[];
  lighting: SceneLightingSpec;
  defaultCamera: {
    position: [number, number, number];
    target: [number, number, number];
  };
  cameraPresets: CameraPreset[];
}

export function hex(h: string): RGB {
  const n = parseInt(h.replace('#', ''), 16);
  return [
    Math.round((((n >> 16) & 255) / 255) * 1000) / 1000,
    Math.round((((n >> 8) & 255) / 255) * 1000) / 1000,
    Math.round(((n & 255) / 255) * 1000) / 1000,
  ];
}

/** Deterministic integer hash in [0, 1). */
export function hash2(ix: number, iz: number, seed = 0): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise. */
export function noise2(x: number, z: number, scale: number, seed = 0): number {
  const sx = x / scale;
  const sz = z / scale;
  const x0 = Math.floor(sx);
  const z0 = Math.floor(sz);
  const fx = sx - x0;
  const fz = sz - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

/**
 * Curated Kingshot stylized medieval palette:
 * sunlit emerald meadow, sandy beige trails, layered slate mountains,
 * warm golden thatched roofs, weathered oak, limestone fortress walls & diverse forest foliage.
 */
export const KPAL = {
  // Lush stylized sunlit meadow
  grassBase: hex('#72bd4e'),
  // Chão em 4 verdes: claro nas áreas abertas, médio dentro da vila,
  // escuro perto de árvores e montanhas, oliva em volta das roças
  grassOpen: hex('#79b54b'),
  grassVillage: hex('#649f42'),
  grassForest: hex('#4e873a'),
  grassFarm: hex('#8f9942'),
  grassMid: hex('#7fc956'),
  grassLight: hex('#93d663'),
  grassBright: hex('#a6e072'),
  grassShade: hex('#5aa646'),
  grassBank: hex('#62a94a'),
  grassDistant: hex('#4f9a55'),

  // Sandy dirt roads & stone plaza aprons
  pathBase: hex('#dcb87c'),
  pathMid: hex('#c49c62'),
  pathLight: hex('#e0bf86'),
  pathEdge: hex('#9ea972'),
  apronStone: hex('#d3b583'),
  apronDark: hex('#b89864'),

  // Winding turquoise river & whitewater foam
  waterDeep: hex('#2d8fa8'),
  waterMid: hex('#42b1c4'),
  waterLight: hex('#6ad0dc'),
  waterFoam: hex('#e5f8fb'),
  riverBed: hex('#6b9c8d'),

  // Mountains, cliffs & river boulders
  mtnFar: hex('#b7a98f'),
  mtnMid: hex('#9c8a72'),
  cliffDark: hex('#7a6a58'),
  cliffMid: hex('#94836b'),
  cliffLight: hex('#c4b597'),
  rockWarm: hex('#9c9689'),
  rockDark: hex('#6d6960'),
  rockLight: hex('#b8b2a5'),

  // Trees, forests & foliage
  pineDark: hex('#1f7043'),
  pineMid: hex('#2b8a4c'),
  pineLight: hex('#3fa755'),
  oakCanopyDark: hex('#3c8f34'),
  oakCanopyMid: hex('#55ab3c'),
  oakCanopyLight: hex('#7cc94a'),
  birchBark: hex('#d9d1c3'),
  birchGoldDark: hex('#e09a2c'),
  birchGoldLight: hex('#f3bd3c'),
  cypressDark: hex('#244f39'),
  cypressMid: hex('#2f6649'),
  shrubDark: hex('#35823a'),
  shrubMid: hex('#56a945'),
  mossPatch: hex('#588746'),
  mtnForestEdge: hex('#4a7356'),
  trunkDark: hex('#5a3720'),
  trunkMid: hex('#7c4d2b'),
  trunkLight: hex('#8c6646'),
  flowerGold: hex('#f2cf4e'),
  flowerWhite: hex('#f7f2e6'),
  flowerCoral: hex('#e07358'),
  flowerLavender: hex('#a88ec2'),
  flowerLeaf: hex('#3a7a3e'),
  soilFarm: hex('#6e5135'),
  wheatGold: hex('#e6bc47'),
  wheatLight: hex('#f5d567'),

  // Neutral straw & weathered reed thatch (starter buildings — calm, earthy, non-garish)
  thatchBright: hex('#efbd4a'),
  thatchMid: hex('#d69d34'),
  thatchDark: hex('#bd8328'),
  thatchShade: hex('#8f5f1f'),

  // Warm clay-terracotta roof (Kitchen hearth tone)
  clayLight: hex('#e0734a'),
  clayMid: hex('#c25535'),
  clayDark: hex('#9a3d28'),

  // Upgraded weathered cedar & walnut wood shingle roofs
  shingleLight: hex('#c2693c'),
  shingleMid: hex('#a4522d'),
  shingleDark: hex('#853f23'),

  // Upgraded Castle / Barracks / Hall neutral slate roofs
  citadelRoofLight: hex('#3f93ad'),
  citadelRoofMid: hex('#2c7590'),
  citadelRoofDark: hex('#1f5a74'),

  // Grounded oak, walnut, parchment plaster & limestone masonry
  oakLight: hex('#b07a46'),
  oakMid: hex('#8a5a30'),
  oakDark: hex('#5e3a1f'),
  plaster: hex('#f2efe7'),
  plasterShade: hex('#e2ded3'),
  stoneLight: hex('#d7d3ca'),
  stoneMid: hex('#bcb7ad'),
  stoneDark: hex('#948f86'),
  stoneDeep: hex('#68645d'),

  // Restrained heraldic accents, brushed iron/steel, antique brass & warm hearth glow
  royalBlue: hex('#3d546e'),
  royalBlueLight: hex('#54708f'),
  royalBlueDark: hex('#2b3c50'),
  gold: hex('#c49e52'),
  goldBright: hex('#d9b970'),
  iron: hex('#393e44'),
  steel: hex('#7b838c'),
  steelLight: hex('#a6adb5'),
  lavaOrange: hex('#c95d28'),
  lavaGold: hex('#e09644'),
  flameCore: hex('#f0c46c'),
  smoke: hex('#d9dee0'),
  canvasCream: hex('#e4dccb'),
  canvasGreen: hex('#5e7058'),
  windowWarm: hex('#edd18a'),
  windowDark: hex('#373e47'),
  cloudWhite: hex('#f7fbff'),
  bellBronze: hex('#807764'),
  ropeTan: hex('#b09972'),
  signWood: hex('#967c58'),
  raiderRed: hex('#8a3c3c'),
  raiderDark: hex('#542626'),
} as const;

export interface BoxOptions {
  canCollide?: boolean;
  transparency?: number;
  rotation?: [number, number, number];
  plotId?: string;
  shape?: PartShape;
  cloud?: number;
}

export class PartBuilder {
  readonly parts: ScenePartSpec[] = [];
  private seq = 0;
  private activePlotId: string | undefined;
  private activeGroup: number | undefined;
  private groups = 0;

  /** Peças de um mesmo objeto (uma árvore, um bloco de pedras) saem ou ficam juntas. */
  group(fn: () => void): void {
    const prev = this.activeGroup;
    this.activeGroup = prev ?? (this.groups += 1);
    try {
      fn();
    } finally {
      this.activeGroup = prev;
    }
  }

  withPlot(plotId: string | undefined, fn: () => void): void {
    const prev = this.activePlotId;
    this.activePlotId = plotId;
    try {
      fn();
    } finally {
      this.activePlotId = prev;
    }
  }

  box(
    name: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: RGB,
    material: PartMaterial = 'smoothPlastic',
    opts?: BoxOptions
  ): void {
    this.seq += 1;
    this.parts.push({
      name: `${name}_${this.seq}`,
      className: 'Part',
      size: [sx, sy, sz],
      position: [x, y, z],
      rotation: opts?.rotation,
      color,
      material,
      anchored: true,
      canCollide: opts?.canCollide ?? true,
      transparency: opts?.transparency ?? 0,
      plotId: opts?.plotId ?? this.activePlotId,
      ...(opts?.shape ? { shape: opts.shape } : {}),
      ...(opts?.cloud === undefined ? {} : { cloud: opts.cloud }),
      ...(this.activeGroup === undefined ? {} : { group: this.activeGroup }),
    });
  }

  boxOn(
    name: string,
    x: number,
    baseY: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: RGB,
    material: PartMaterial = 'smoothPlastic',
    opts?: BoxOptions
  ): void {
    this.box(name, x, baseY + sy / 2, z, sx, sy, sz, color, material, opts);
  }

  raw(spec: ScenePartSpec): void {
    this.parts.push(spec);
  }
}
