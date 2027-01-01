import type { InteriorKind } from './buildingInteriors';
import { addPlotStructure } from './kingdomBuildingsSpec';
import type {
  BuildingKind,
  PlotDefinition,
  ResourceBuildingKind,
  TowerType,
} from './kingdomState';
import { PartBuilder, type RGB, type ScenePartSpec } from './sceneTypes';

export interface BuildingPreviewRequest {
  kind: BuildingKind;
  level: number;
  towerType?: TowerType;
  resourceKind?: ResourceBuildingKind;
  size?: number;
}

const previewCache = new Map<string, string>();

function makeSyntheticDef(
  kind: BuildingKind,
  resourceKind?: ResourceBuildingKind
): PlotDefinition {
  return {
    id: `preview-${kind}`,
    label: kind,
    kind: resourceKind ?? kind,
    x: 0,
    z: 0,
    yaw: 0,
    customizableResource: false,
    description: '',
    buildCost: { gold: 0, food: 0 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 0 },
    maxLevel: 25,
  };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

function shadeRgb(c: RGB, factor: number): string {
  return `rgb(${clampByte(c[0] * factor)}, ${clampByte(c[1] * factor)}, ${clampByte(c[2] * factor)})`;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface QuadFace {
  pts: Vec3[];
  normal: Vec3;
  color: string;
  depth: number;
  isShadowOverlay: boolean;
  alpha: number;
}

function rotatePoint(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  let { x, y, z } = p;
  if (rx !== 0) {
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const ny = y * cx - z * sx;
    const nz = y * sx + z * cx;
    y = ny;
    z = nz;
  }
  if (rz !== 0) {
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    const nx = x * cz - y * sz;
    const ny = x * sz + y * cz;
    x = nx;
    y = ny;
  }
  if (ry !== 0) {
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const nx = x * cy + z * sy;
    const nz = -x * sy + z * cy;
    x = nx;
    z = nz;
  }
  return { x, y, z };
}

function buildBoxFaces(part: ScenePartSpec, camDir: Vec3): QuadFace[] {
  const [sx, sy, sz] = part.size;
  const [px, py, pz] = part.position;
  const [rx, ry, rz] = part.rotation ?? [0, 0, 0];
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const alpha = part.transparency !== undefined ? Math.max(0, Math.min(1, 1 - part.transparency)) : 1;
  if (alpha <= 0.05) return [];

  let localVerts: Vec3[] = [
    { x: -hx, y: -hy, z: -hz },
    { x: hx, y: -hy, z: -hz },
    { x: hx, y: hy, z: -hz },
    { x: -hx, y: hy, z: -hz },
    { x: -hx, y: -hy, z: hz },
    { x: hx, y: -hy, z: hz },
    { x: hx, y: hy, z: hz },
    { x: -hx, y: hy, z: hz },
  ];

  let defs: Array<{ idx: number[]; n: Vec3 }> = [
    { idx: [3, 2, 6, 7], n: { x: 0, y: 1, z: 0 } }, // top
    { idx: [4, 5, 6, 7], n: { x: 0, y: 0, z: 1 } }, // +z (front)
    { idx: [1, 5, 6, 2], n: { x: 1, y: 0, z: 0 } }, // +x (right)
    { idx: [0, 4, 7, 3], n: { x: -1, y: 0, z: 0 } }, // -x (left)
    { idx: [0, 1, 2, 3], n: { x: 0, y: 0, z: -1 } }, // -z (back)
    { idx: [0, 1, 5, 4], n: { x: 0, y: -1, z: 0 } }, // bottom
  ];

  if (part.shape === 'wedge') {
    // Rampa: sem os dois vértices de cima em -z, como a WedgePart do Roblox
    const slope = Math.hypot(sy, sz) || 1;
    defs = [
      { idx: [0, 1, 6, 7], n: { x: 0, y: sz / slope, z: -sy / slope } },
      { idx: [4, 5, 6, 7], n: { x: 0, y: 0, z: 1 } },
      { idx: [1, 5, 6], n: { x: 1, y: 0, z: 0 } },
      { idx: [0, 4, 7], n: { x: -1, y: 0, z: 0 } },
      { idx: [0, 1, 5, 4], n: { x: 0, y: -1, z: 0 } },
    ];
  } else if (part.shape === 'cylinder' || part.shape === 'ball') {
    const sides = 10;
    const ring = (y: number) =>
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return { x: Math.cos(a) * hx, y, z: Math.sin(a) * hz };
      });
    localVerts = [...ring(-hy), ...ring(hy)];
    defs = Array.from({ length: sides }, (_, i) => {
      const j = (i + 1) % sides;
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      return { idx: [i, j, j + sides, i + sides], n: { x: Math.cos(a), y: 0, z: Math.sin(a) } };
    });
    defs.push({ idx: Array.from({ length: sides }, (_, i) => i + sides), n: { x: 0, y: 1, z: 0 } });
  }

  const worldVerts = localVerts.map((v) => {
    const r = rotatePoint(v, rx, ry, rz);
    return { x: r.x + px, y: r.y + py, z: r.z + pz };
  });

  // Key sunlight from upper-right-front matching reference cel-shaded illustration
  const sunDir = { x: 0.36, y: 0.82, z: 0.44 };
  const sunLen = Math.hypot(sunDir.x, sunDir.y, sunDir.z);
  const lx = sunDir.x / sunLen;
  const ly = sunDir.y / sunLen;
  const lz = sunDir.z / sunLen;

  const isShadowOverlay = /Shadow/i.test(part.name);
  const isDetailOverlay =
    part.material === 'neon' ||
    /(OvenFire|Bread|Plate|Bowl|Jar|Latch|BucketWater|ShelfBar|BunkLadder)/i.test(part.name);
  const faces: QuadFace[] = [];

  for (const fd of defs) {
    const rn = rotatePoint(fd.n, rx, ry, rz);
    const viewDot = rn.x * camDir.x + rn.y * camDir.y + rn.z * camDir.z;
    if (viewDot <= -0.02) continue;

    const pts = fd.idx.map((i) => worldVerts[i]);
    const cx = pts.reduce((sum, v) => sum + v.x, 0) / pts.length;
    const cy = pts.reduce((sum, v) => sum + v.y, 0) / pts.length;
    const cz = pts.reduce((sum, v) => sum + v.z, 0) / pts.length;
    const depth = cx * camDir.x + cy * camDir.y + cz * camDir.z + (isDetailOverlay ? 1.1 : 0);

    const ndl = Math.max(0, rn.x * lx + rn.y * ly + rn.z * lz);
    // Warm crisp 3-step cel shading matching the illustrated reference cards
    const shade =
      part.material === 'neon'
        ? 1.18
        : rn.y > 0.65
          ? 1.12
          : 0.68 + ndl * 0.42;

    faces.push({
      pts,
      normal: rn,
      color: shadeRgb(part.color, Math.min(1.22, shade)),
      depth,
      isShadowOverlay,
      alpha,
    });
  }

  return faces;
}

export interface FurniturePreviewRequest {
  kind: InteriorKind;
  level: number;
  furnId: string;
  size?: number;
}

export const FURNITURE_PART_MATCHERS: Record<string, string[]> = {
  // Cozinha Real (kitchen)
  forno: ['KitOven'],
  aparador: ['KitCounter', 'KitBread'],
  mesa: ['KitTable'],
  despensa: ['KitPantry'],
  // Abrigo 1–4 (cottage)
  beliche: ['CotBed', 'CotBunk', 'CotPillow'],
  mesa_abrigo: ['CotTable', 'CotStool'],
  suporte: ['CotDisplay', 'CotShelf'],
  armario: ['CotChest', 'CotBucket', 'CotBroom'],
  // Quartel
  beliche_tropa: ['BarBunk'],
  suporte_armas: ['BarArmBase', 'BarArmPost', 'BarArmRail', 'BarArmBlade', 'BarArmGrip', 'BarArmGuard'],
  boneco: ['BarDummy'],
  mesa_comando: ['BarMesa'],
  // Salão do Trono (Castelo)
  trono: ['KeepThrone', 'KeepDais'],
  mesa_guerra: ['KeepMap'],
  cofre: ['KeepVault'],
  banquete: ['KeepFeast'],
};

export const FURNITURE_CAMERA_ANGLES: Record<string, { yaw: number; pitch: number }> = {
  beliche_tropa: { yaw: -0.62, pitch: 0.46 },
  suporte_armas: { yaw: -0.35, pitch: 0.3 },
  boneco: { yaw: -0.5, pitch: 0.38 },
  mesa_comando: { yaw: -0.62, pitch: 0.6 },
  trono: { yaw: -0.4, pitch: 0.36 },
  mesa_guerra: { yaw: -0.62, pitch: 0.62 },
  cofre: { yaw: -0.5, pitch: 0.46 },
  banquete: { yaw: -0.75, pitch: 0.56 },
  forno: { yaw: 0.72, pitch: 0.44 },
  aparador: { yaw: -0.52, pitch: 0.50 },
  mesa: { yaw: -0.62, pitch: 0.56 },
  despensa: { yaw: -0.45, pitch: 0.38 },
  beliche: { yaw: -0.62, pitch: 0.46 },
  mesa_abrigo: { yaw: -0.62, pitch: 0.54 },
  suporte: { yaw: -0.42, pitch: 0.34 },
  armario: { yaw: -0.52, pitch: 0.44 },
};

/** Returns the real 3D voxel parts belonging to a single interior furniture station. */
export function getFurniturePreviewParts(
  kind: InteriorKind,
  level: number,
  furnId: string
): ScenePartSpec[] {
  const prefixes = FURNITURE_PART_MATCHERS[furnId];
  if (!prefixes || prefixes.length === 0) return [];
  const pb = new PartBuilder();
  const def = makeSyntheticDef(kind);
  addPlotStructure(pb, def, Math.max(1, level));
  return pb.parts.filter(
    (p) =>
      p.className !== 'SpawnLocation' &&
      !p.name.startsWith('Hit_') &&
      (p.transparency ?? 0) < 0.88 &&
      prefixes.some((pref) => p.name.startsWith(pref))
  );
}

interface ComicRenderOptions {
  size: number;
  yaw: number;
  pitch: number;
  padRatio: number;
  strokeRatio: number;
  ovalRadiusX: number;
  ovalRadiusY: number;
  ovalCenterY: number;
}

function renderComicPartsToDataUrl(parts: ScenePartSpec[], opts: ComicRenderOptions): string {
  if (parts.length === 0 || typeof document === 'undefined') return '';
  const { size, yaw, pitch } = opts;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const camDir: Vec3 = {
    x: -sy * cp,
    y: sp,
    z: cy * cp,
  };
  const rightAxis: Vec3 = { x: cy, y: 0, z: sy };
  const upAxis: Vec3 = { x: sy * sp, y: cp, z: -cy * sp };

  const project = (v: Vec3): { x: number; y: number } => ({
    x: v.x * rightAxis.x + v.y * rightAxis.y + v.z * rightAxis.z,
    y: -(v.x * upAxis.x + v.y * upAxis.y + v.z * upAxis.z),
  });

  const faces: QuadFace[] = [];
  for (const part of parts) {
    faces.push(...buildBoxFaces(part, camDir));
  }
  faces.sort((a, b) => a.depth - b.depth);

  // Compute exact tight 2D bounding box (ignoring invisible/ground shadow overlays)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const f of faces) {
    if (f.isShadowOverlay) continue;
    for (const v of f.pts) {
      const p = project(v);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX)) return '';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const spanX = Math.max(0.25, maxX - minX);
  const spanY = Math.max(0.25, maxY - minY);
  const pad = size * opts.padRatio;
  const scale = Math.min((size - pad * 2) / spanX, (size - pad * 2) / spanY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Soft warm ground contact oval underneath the isometric 3D subject
  ctx.save();
  ctx.fillStyle = 'rgba(42, 34, 24, 0.16)';
  ctx.beginPath();
  ctx.ellipse(
    size / 2,
    size * opts.ovalCenterY,
    size * opts.ovalRadiusX,
    size * opts.ovalRadiusY,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  for (const f of faces) {
    if (f.isShadowOverlay) continue;
    ctx.beginPath();
    f.pts.forEach((v, i) => {
      const q = project(v);
      const x = size / 2 + (q.x - midX) * scale;
      const y = size / 2 + (q.y - midY) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();

    ctx.globalAlpha = f.alpha;
    ctx.fillStyle = f.color;
    ctx.fill();
    // Crisp dark ink cel-shading stroke matching the reference Kingshot illustrations
    ctx.strokeStyle = 'rgba(42, 34, 24, 0.78)';
    ctx.lineWidth = Math.max(1.0, size * opts.strokeRatio);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  return canvas.toDataURL('image/png');
}

/**
 * Generates an authentic comic-outlined isometric 3D preview thumbnail (PNG data URL)
 * straight from the real kingdom voxel building geometry — zero extra WebGL contexts!
 */
export function renderBuildingPreviewDataUrl(req: BuildingPreviewRequest): string {
  const size = req.size ?? 240;
  const key = `${req.kind}:${req.towerType ?? ''}:${req.resourceKind ?? ''}:${req.level}:${size}`;
  const cached = previewCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const pb = new PartBuilder();
  const effKind = req.resourceKind ?? req.kind;
  const def = makeSyntheticDef(effKind, req.resourceKind);
  addPlotStructure(pb, def, Math.max(1, req.level), req.towerType, req.resourceKind);

  // Filter out invisible hitboxes or huge flat base slabs that hide the silhouette
  const parts = pb.parts.filter(
    (p) =>
      p.className !== 'SpawnLocation' &&
      !p.name.startsWith('Hit_') &&
      !/(FoundCurb|FoundBase|FoundTop|Shadow|LightAnchor)/i.test(p.name) &&
      (p.transparency ?? 0) < 0.88
  );
  const url = renderComicPartsToDataUrl(parts, {
    size,
    yaw: -0.62,
    pitch: 0.56,
    padRatio: 0.055,
    strokeRatio: 0.0075,
    ovalRadiusX: 0.34,
    ovalRadiusY: 0.09,
    ovalCenterY: 0.84,
  });
  if (url) previewCache.set(key, url);
  return url;
}

/**
 * Generates a cached comic-outlined isometric 3D preview thumbnail (PNG data URL)
 * straight from the real interior furniture parts of Cozinha Real or Abrigo 1–4.
 */
export function renderFurniturePreviewDataUrl(req: FurniturePreviewRequest): string {
  const size = req.size ?? 160;
  const tierLv = Math.max(1, Math.min(25, req.level));
  const key = `furn:${req.kind}:${tierLv >= 20 ? 5 : tierLv >= 15 ? 4 : tierLv >= 10 ? 3 : tierLv >= 5 ? 2 : 1}:${req.furnId}:${size}`;
  const cached = previewCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const parts = getFurniturePreviewParts(req.kind, tierLv, req.furnId);
  const ang = FURNITURE_CAMERA_ANGLES[req.furnId] ?? { yaw: -0.62, pitch: 0.52 };
  const url = renderComicPartsToDataUrl(parts, {
    size,
    yaw: ang.yaw,
    pitch: ang.pitch,
    padRatio: 0.08,
    strokeRatio: 0.011,
    ovalRadiusX: 0.31,
    ovalRadiusY: 0.085,
    ovalCenterY: 0.83,
  });
  if (url) previewCache.set(key, url);
  return url;
}
