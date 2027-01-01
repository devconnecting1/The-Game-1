/**
 * As árvores do jogo: pinheiros facetados em blocos e rampas, iguais na vila, nas montanhas
 * e no Mundo. Quatro formatos e três tons de verde, para as matas não ficarem repetidas.
 * Nada redondo: tronco é bloco e cada andar são quatro rampas (WedgePart).
 */
import { hex, KPAL, type PartBuilder, type RGB } from './sceneTypes';

export type PineShape = 'classico' | 'alto' | 'cheio' | 'jovem';
/** 0 = verde de sempre, 1 = mata fechada (escuro), 2 = broto (claro). */
export type PineTone = 0 | 1 | 2;

export const PINE_SHAPES: PineShape[] = ['classico', 'alto', 'cheio', 'jovem'];
export const PINE_TONES: PineTone[] = [0, 1, 2];

const TONES: Record<PineTone, [RGB, RGB, RGB]> = {
  0: [KPAL.pineDark, KPAL.pineMid, KPAL.pineLight],
  1: [hex('#185a38'), hex('#216c40'), hex('#2d8449')],
  2: [hex('#378645'), hex('#4a9c4a'), hex('#64b355')],
};

interface PineForm {
  /** [largura, altura] do tronco. */
  trunk: [number, number];
  /** [altura do pé, largura, altura] de cada andar, de baixo para cima. */
  tiers: Array<[number, number, number]>;
}

export const PINE_FORMS: Record<PineShape, PineForm> = {
  classico: {
    trunk: [1.2, 3.6],
    tiers: [
      [2.8, 7.4, 4.6],
      [5.4, 5.8, 4.2],
      [8.0, 4.0, 3.8],
    ],
  },
  // Alto e fino
  alto: {
    trunk: [1.1, 4.4],
    tiers: [
      [3.2, 5.2, 5.6],
      [6.6, 4.2, 5.2],
      [10.0, 3.0, 4.8],
    ],
  },
  // Largo, com mais andares
  cheio: {
    trunk: [1.7, 2.8],
    tiers: [
      [1.8, 8.8, 3.6],
      [3.7, 7.4, 3.5],
      [5.6, 5.8, 3.4],
      [7.5, 4.2, 3.4],
    ],
  },
  // Pequeno e novo
  jovem: {
    trunk: [0.9, 2.2],
    tiers: [
      [1.4, 4.8, 3.4],
      [3.4, 3.4, 3.2],
    ],
  },
};

/** Andar de pinheiro: quatro rampas em cruz fazem a ponta em estrela. */
export function addPineTier(
  b: PartBuilder,
  name: string,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  color: RGB,
  yaw: number
): void {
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

/** Pinheiro inteiro (um objeto só: sai ou fica junto no teste de espaço). */
export function addPine(
  b: PartBuilder,
  x: number,
  z: number,
  scale = 1,
  baseY = 0,
  yaw = 0,
  shape: PineShape = 'classico',
  tone: PineTone = 0
): void {
  const form = PINE_FORMS[shape];
  const colors = TONES[tone];
  const [trunkWidth, trunkHeight] = form.trunk;
  const s = scale;
  b.group(() => {
    const turned = { rotation: [0, yaw + 0.4, 0] as [number, number, number] };
    b.boxOn('PineRoot', x, baseY, z, 1.6 * trunkWidth * s, 0.7 * s, 1.6 * trunkWidth * s, KPAL.trunkDark, 'smoothPlastic', turned);
    b.boxOn('PineTrunk', x, baseY + 0.4 * s, z, trunkWidth * s, trunkHeight * s, trunkWidth * s, KPAL.trunkMid, 'smoothPlastic', turned);
    form.tiers.forEach(([y, width, height], i) => {
      // De baixo para cima: escuro, médio, claro
      const color = colors[Math.min(2, Math.floor((i * 3) / form.tiers.length))];
      addPineTier(b, `PineT${i + 1}`, x, baseY + y * s, z, width * s, height * s, color, yaw + i * 0.78);
    });
  });
}
