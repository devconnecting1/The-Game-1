/**
 * Nuvens vistas de cima, iguais na web e no Roblox.
 *
 * Cada nuvem é um punhado de folhas deitadas com textura macia e borda irregular: a barriga
 * azulada por baixo, o corpo por cima e os capelos claros do lado do sol. Nenhuma tem forma de
 * disco. A web desenha a textura a partir de ruído (`cloudTextureData`); o Roblox usa a textura
 * de fumaça que já vem no programa (`ROBLOX_CLOUD_TEXTURE`), sem precisar enviar imagem.
 */

import { noise2, type RGB } from './sceneTypes';

export const CLOUD_VARIANTS = 3;
export const ROBLOX_CLOUD_TEXTURE = 'rbxasset://textures/particles/smoke_main.dds';

export const CLOUD_SHADE: RGB = [0.76, 0.81, 0.89];
export const CLOUD_BODY: RGB = [0.94, 0.96, 0.99];
export const CLOUD_LIGHT: RGB = [1, 1, 1];
export const CLOUD_SHADOW: RGB = [0.07, 0.12, 0.11];

export interface CloudSprite {
  dx: number;
  dy: number;
  dz: number;
  w: number;
  d: number;
  yaw: number;
  /** Opacidade da folha (0..1), antes de multiplicar pela opacidade da nuvem. */
  alpha: number;
  variant: number;
  color: RGB;
}

/** Sorteio repetível, com a mesma conta no Luau. */
export function cloudRandom(k: number, n: number): number {
  const v = Math.sin(k * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** [dx, dy, dz, largura, fundo, opacidade, cor]; medidas em fração da nuvem. */
type Layout = Array<[number, number, number, number, number, number, RGB]>;

const CUMULUS: Layout = [
  [0, 0, 0.08, 1.08, 1.18, 0.62, CLOUD_SHADE], // barriga (é a âncora: fica no centro)
  [-0.26, 0.8, 0.02, 0.7, 0.98, 0.94, CLOUD_BODY],
  [0.24, 1.2, 0.06, 0.66, 0.9, 0.94, CLOUD_BODY],
  [0, 2, -0.16, 0.6, 0.84, 0.97, CLOUD_LIGHT], // capelo do lado do sol
  [-0.54, 0.4, 0.16, 0.42, 0.52, 0.66, CLOUD_BODY], // tufos soltos nas pontas
  [0.57, 0.5, -0.1, 0.38, 0.48, 0.6, CLOUD_LIGHT],
];

function fromLayout(layout: Layout, seed: number, width: number, depth: number): CloudSprite[] {
  return layout.map(([dx, dy, dz, w, d, alpha, color], i) => {
    const anchor = i === 0;
    const jx = anchor ? 0 : (cloudRandom(seed, i * 4 + 1) - 0.5) * 0.12;
    const jz = anchor ? 0 : (cloudRandom(seed, i * 4 + 2) - 0.5) * 0.18;
    const size = 0.9 + cloudRandom(seed, i * 4 + 3) * 0.22;
    return {
      dx: anchor ? 0 : (dx + jx) * width,
      dy,
      dz: anchor ? 0 : (dz + jz) * depth,
      w: w * width * size,
      d: d * depth * size,
      yaw: (cloudRandom(seed, i * 4 + 4) - 0.5) * 0.7 + (i % 2 === 0 ? 0 : Math.PI),
      alpha,
      variant: (seed + i) % CLOUD_VARIANTS,
      color,
    };
  });
}

export function cumulusSprites(seed: number, width: number, depth: number): CloudSprite[] {
  return fromLayout(CUMULUS, seed, width, depth);
}

/** Sombra da nuvem no chão: o que faz ela parecer no alto, e não uma mancha no gramado. */
export const CLOUD_SHADOW_OFFSET = { x: 11, z: 9 } as const;
export const CLOUD_SHADOW_ALPHA = 0.22;

// ---------- Nuvens que passam pelo Mapa do Mundo ----------

/**
 * O Mundo não guarda uma nuvem por lugar: um padrão de poucas nuvens se repete ao redor de onde
 * a câmera está. Serve para qualquer tamanho de mapa e, como o relógio é o do servidor, todos os
 * jogadores veem as mesmas nuvens nos mesmos pontos.
 */
export const WORLD_CLOUDS = {
  count: 10,
  windowX: 900,
  windowZ: 820,
  /** A câmera olha para o norte: a janela é empurrada para lá. */
  offsetZ: -60,
  height: 66,
  speed: 3.2,
  width: 78,
  depth: 50,
  opacity: 0.74,
  /** Perto do centro da tela a nuvem fica mais transparente. */
  clearNear: 40,
  clearFar: 190,
  clearMin: 0.35,
  /** Some antes de dar a volta na janela. */
  edge: 90,
  /** Com o zoom perto, as nuvens quase somem. */
  zoomNear: 110,
  zoomFar: 210,
  zoomMin: 0.3,
} as const;

const mod = (v: number, size: number) => ((v % size) + size) % size;
const ramp = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ponto da nuvem `i` dentro do padrão. Qualquer quantidade fica bem espalhada (toque usa menos). */
export function worldCloudBase(i: number): [number, number] {
  const c = WORLD_CLOUDS;
  return [
    mod(0.07 + i * 0.618034 + cloudRandom(i + 1, 91) * 0.06, 1) * c.windowX,
    mod(0.31 + i * 0.414214 + cloudRandom(i + 1, 92) * 0.06, 1) * c.windowZ,
  ];
}

/** Quantas nuvens soltas em tela de toque. */
export const WORLD_CLOUDS_TOUCH = 7;

/** Onde está a nuvem `i` agora, e quão visível, para quem olha o ponto (cx, cz). */
export function worldCloudAt(
  i: number,
  seconds: number,
  cx: number,
  cz: number,
  dist: number
): { x: number; z: number; opacity: number } {
  const c = WORLD_CLOUDS;
  const [baseX, baseZ] = worldCloudBase(i);
  const left = cx - c.windowX / 2;
  const top = cz + c.offsetZ - c.windowZ / 2;
  const x = left + mod(baseX + seconds * c.speed - left, c.windowX);
  const z = top + mod(baseZ - top, c.windowZ);
  const edge = Math.min(
    ramp(0, c.edge, Math.min(x - left, left + c.windowX - x)),
    ramp(0, c.edge, Math.min(z - top, top + c.windowZ - z))
  );
  const clear = c.clearMin + (1 - c.clearMin) * ramp(c.clearNear, c.clearFar, Math.hypot(x - cx, z - cz));
  const zoom = c.zoomMin + (1 - c.zoomMin) * ramp(c.zoomNear, c.zoomFar, dist);
  return { x, z, opacity: c.opacity * edge * clear * zoom };
}

// ---------- Bancos de nuvem na borda do Mundo ----------

export const BORDER_CLOUDS = {
  spacing: 92,
  /** Quanto os bancos ficam para fora do começo da névoa. */
  out: 28,
  jitter: 52,
  /** Um banco sim, outro não, fica mais para fora: a fileira não vira uma linha reta. */
  stagger: 30,
  height: 44,
  heightJitter: 14,
  width: 112,
  depth: 88,
  opacity: 0.96,
} as const;

const BORDER_BANK: Layout = [
  [0, 0, 0, 1.06, 1.08, 0.86, CLOUD_SHADE],
  [-0.34, 2.5, -0.14, 0.62, 0.82, 0.96, CLOUD_BODY],
  [0.3, 4, 0.08, 0.66, 0.86, 0.96, CLOUD_LIGHT],
  [0.02, 5, -0.3, 0.46, 0.62, 0.94, CLOUD_LIGHT],
];

export function borderBankSprites(): CloudSprite[] {
  return fromLayout(BORDER_BANK, 5, BORDER_CLOUDS.width, BORDER_CLOUDS.depth);
}

/** Quantos vãos entre bancos cada lado tem. */
export const borderBankCount = (mistStart: number): number =>
  Math.floor((2 * (mistStart + BORDER_CLOUDS.out)) / BORDER_CLOUDS.spacing);

/** Banco `i` do lado 1..4 (norte, sul, oeste, leste). O Luau repete esta conta. */
export function borderBankAt(i: number, side: number, mistStart: number) {
  const c = BORDER_CLOUDS;
  const edge = mistStart + c.out;
  const along = -edge + (2 * edge * i) / borderBankCount(mistStart);
  const k = i * 4 + side;
  const e = edge + (cloudRandom(k, 1) - 0.5) * c.jitter + (i % 2) * c.stagger;
  const turned = side > 2;
  return {
    x: turned ? (side === 3 ? -e : e) : along,
    y: c.height + cloudRandom(k, 2) * c.heightJitter,
    z: turned ? along : side === 1 ? -e : e,
    scale: 0.7 + cloudRandom(k, 3) * 0.75,
    turned,
  };
}

/** Folhas em coordenadas do mundo, ao redor do quadrado que começa em `mistStart`. */
export function borderCloudSprites(mistStart: number): Array<CloudSprite & { x: number; y: number; z: number }> {
  const bank = borderBankSprites();
  const out: Array<CloudSprite & { x: number; y: number; z: number }> = [];
  for (let i = 0; i <= borderBankCount(mistStart); i++) {
    for (let side = 1; side <= 4; side++) {
      const at = borderBankAt(i, side, mistStart);
      for (const s of bank) {
        out.push({
          ...s,
          x: at.x + (at.turned ? s.dz : s.dx) * at.scale,
          y: at.y + s.dy,
          z: at.z + (at.turned ? s.dx : s.dz) * at.scale,
          w: s.w * at.scale,
          d: s.d * at.scale,
          yaw: at.turned ? s.yaw + Math.PI / 2 : s.yaw,
        });
      }
    }
  }
  return out;
}

// ---------- Textura da web ----------

const smooth = (a: number, b: number, v: number) => ramp(a, b, v);

/**
 * Textura RGBA de um cúmulo visto de cima: um monte de gomos de tamanhos diferentes, com a
 * borda desfiada por ruído e o relevo iluminado do noroeste (claro de um lado, azulado do outro).
 */
export function cloudTextureData(variant: number, size = 128): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const seed = 40 + variant * 17;
  const fbm = (u: number, v: number, s: number) =>
    noise2(u, v, 0.21, s) * 0.5 + noise2(u, v, 0.105, s + 1) * 0.28 + noise2(u, v, 0.052, s + 2) * 0.15 +
    noise2(u, v, 0.026, s + 3) * 0.07;
  // Gomos: os grandes no meio, os pequenos em volta, mais largo que fundo
  const lobes = Array.from({ length: 22 }, (_, i) => {
    const far = i < 5 ? 0.12 : 0.27;
    const angle = i * 2.399963 + cloudRandom(seed, i) * 1.2;
    const out = Math.sqrt(cloudRandom(seed, i + 40)) * far;
    return {
      u: 0.5 + Math.cos(angle) * out * 1.15,
      v: 0.5 + Math.sin(angle) * out * 0.85,
      r: (i < 5 ? 0.16 : 0.07) + cloudRandom(seed, i + 80) * (i < 5 ? 0.07 : 0.08),
    };
  });
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size + (fbm((x + 0.5) / size, (y + 0.5) / size, seed + 5) - 0.5) * 0.11;
      const v = (y + 0.5) / size + (fbm((x + 0.5) / size, (y + 0.5) / size, seed + 11) - 0.5) * 0.11;
      let h = 0;
      for (const l of lobes) {
        const d2 = ((u - l.u) ** 2 + (v - l.v) ** 2) / (l.r * l.r);
        if (d2 < 1) h = Math.max(h, Math.sqrt(1 - d2) * l.r);
      }
      height[y * size + x] = h;
    }
  }
  const at = (x: number, y: number) =>
    height[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))];
  const step = Math.max(1, Math.round(size / 32));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const grain = fbm(u, v, seed + 23) - 0.5;
      const h = at(x, y);
      // Borda da folha sempre vazia, para não aparecer o quadrado
      const frame = smooth(0, 0.08, Math.min(u, v, 1 - u, 1 - v));
      const alpha = smooth(0.004, 0.11, h + grain * 0.12) * smooth(0, 0.03, h) * frame;
      const slope = at(x + step, y + step) - at(x - step, y - step);
      const lit = Math.min(1, Math.max(0, 0.62 + slope * 5.5 + grain * 0.5));
      const o = (y * size + x) * 4;
      data[o] = Math.round(190 + 65 * lit);
      data[o + 1] = Math.round(202 + 53 * lit);
      data[o + 2] = Math.round(224 + 31 * lit);
      data[o + 3] = Math.round(alpha * 255);
    }
  }
  return data;
}
