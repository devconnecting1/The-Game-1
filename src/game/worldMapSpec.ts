/**
 * Mapa do Mundo (fora do Castelo): dados puros, iguais na web e no Roblox.
 *
 * O mapa é uma lista de modelos prontos (WORLD_PREFABS) e de onde cada um fica.
 * Tudo sai de sorteios determinísticos (hash2), então todo jogador vê o mesmo mundo.
 */
import { applyCastleTheme, type CastleTier } from './castleTheme';
import { addPine, PINE_SHAPES, PINE_TONES, type PineShape, type PineTone } from './pineTrees';
import { SolidGrid, toSolid } from './overlap';
import { getVisualTier } from './kingdomState';
import { hash2, hex, KPAL, noise2, PartBuilder, type RGB, type ScenePartSpec } from './sceneTypes';

/** Área que dá para explorar: de -WORLD_HALF a +WORLD_HALF em X e Z (studs). */
export const WORLD_HALF = 3200;
/** Metade do chão (vai além da área explorável para a câmera nunca ver o vazio). */
export const WORLD_GROUND_HALF = WORLD_HALF + 224;
/** Até onde o centro da câmera pode ir. */
export const WORLD_CAMERA_LIMIT = WORLD_HALF - 160;
/**
 * Neblina da borda (distância do centro em X ou Z): começa em START, cobre tudo em FULL.
 * Ela fecha o horizonte: o jogador nunca vê onde o chão acaba nem o vazio em volta.
 */
export const WORLD_MIST_START = WORLD_HALF - 100;
export const WORLD_MIST_FULL = WORLD_HALF + 70;
/** Lado do bloco que o Roblox carrega e descarrega conforme a câmera anda. */
export const WORLD_CHUNK = 128;
/** Studs por unidade de coordenada mostrada na tela (o centro fica em X:800 Y:800). */
export const WORLD_TILE = 4;

/**
 * `hash2` e `noise2` só devolvem de 0 a 0,5 (o bit do sinal se cancela na conta), o que
 * enfileirava árvores e montanhas. No Mundo a faixa é a cheia, de 0 a 1. A vila continua
 * usando as originais, para não mudar de desenho.
 */
const roll = (ix: number, iz: number, seed: number) => {
  // Duas contas misturadas: uma só repetia o mesmo valor em blocos vizinhos
  const v = hash2(ix, iz, seed) * 2 + hash2(iz * 31 + seed, ix * 17 - seed, seed + 7) * 38;
  return v - Math.floor(v);
};
const field = (x: number, z: number, scale: number, seed: number) => noise2(x, z, scale, seed) * 2;

/** Quantos jogadores cabem num mesmo Mundo. */
export const WORLD_PLAYERS = 12;
/** Quantas bases Bot o Mundo tem. */
export const WORLD_BOTS = 60;

/**
 * As bases (jogadores e Bots) são sorteadas em cada servidor. O mapa é dividido em
 * 8 × 9 setores, um por base, para nenhuma região ficar vazia; cada setor tem alguns
 * pontos já conferidos (longe de montanha e de lugar) e a folga da borda do setor impede
 * duas bases de ficarem coladas.
 */
const SECTOR_COLS = 8;
const SECTOR_ROWS = 9;
/** Até onde uma base pode nascer (o anel de montanhas fica depois). */
export const BASE_REACH = WORLD_HALF - 280;
/** Folga até a borda do setor: duas bases nunca ficam a menos do dobro disto. */
export const BASE_INSET = 150;
const SPOTS_PER_SECTOR = 4;
/** Raio que fica sem montanha e sem lugar em volta de cada ponto. */
const SPOT_CLEAR = 48;
/** Raio que a base limpa de árvores e pedras. */
export const BASE_CLEAR = 36;

/**
 * Chão reaproveitado: em vez de guardar cada árvore do mapa, há alguns blocos prontos por
 * região, e cada bloco do mapa usa um deles, girado, sem o que ficaria em cima de algo fixo.
 */
export const WORLD_TILE_VARIANTS = 12;

/** Pinheiros: formato e tom de verde (veja pineTrees.ts). */
export type PineKey = `pinheiro_${PineShape}_${PineTone}`;

export type PrefabKey =
  | PineKey
  | 'moita'
  | 'capim'
  | 'capimSeco'
  | 'pedra'
  | 'pedrao'
  | 'flores'
  | 'toco'
  | 'tronco'
  | 'cogumelo'
  | 'montanha'
  | 'picoAzul'
  | 'falesia'
  | 'plato'
  | 'agulhas'
  | 'penedos'
  | 'morro'
  | 'equipe'
  | 'tropa'
  | 'cidade1'
  | 'cidade2'
  | 'cidade3'
  | 'cidade4'
  | 'cidade5'
  | 'bot1'
  | 'bot2'
  | 'bot3'
  | 'bot4'
  | 'bot5'
  | 'ruina'
  | 'roca'
  | 'garimpo'
  | 'acampamento'
  | 'anta'
  | 'queixada'
  | 'loboGuara'
  | 'onca'
  | 'lote'
  | 'manchaMata'
  | 'manchaMataG';

export type PlaceKind =
  | 'cidade'
  | 'ruina'
  | 'roca'
  | 'garimpo'
  | 'acampamento'
  | 'anta'
  | 'queixada'
  | 'loboGuara'
  | 'onca'
  | 'bot'
  | 'vaga';

/** Peça do mundo: além das formas da cena, o canto inclinado (CornerWedgePart). */
export type WorldPart = ScenePartSpec & { corner?: boolean; miudeza?: boolean };

/** Detalhes miúdos do chão: sem contorno (viraria risco preto) e sem sombra. */
export const WORLD_MIUDEZAS: PrefabKey[] = ['capim', 'capimSeco', 'flores', 'cogumelo', 'manchaMata', 'manchaMataG'];
/** O que celular e tablet não montam (a vila já tira o capim miúdo nesses aparelhos). */
export const WORLD_TOUCH_SKIP: PrefabKey[] = ['capim', 'capimSeco', 'flores', 'cogumelo'];
/** Manchas escuras das matas: são chão. */
const isGroundPatch = (prefab: PrefabKey) => prefab === 'manchaMata' || prefab === 'manchaMataG';

export interface PropInstance {
  prefab: PrefabKey;
  x: number;
  z: number;
  /** Giro em torno de Y, em radianos. */
  yaw: number;
  scale: number;
}

export interface WorldPlace {
  id: string;
  kind: PlaceKind;
  level: number;
  x: number;
  z: number;
  yaw: number;
  /** Nome próprio (bases Bot). */
  name?: string;
}

export interface WorldBlock {
  cx: number;
  cz: number;
  /** Índice em `tiles`. */
  tile: number;
  /** Quartos de volta (0 a 3); somando 4, o bloco também é espelhado. */
  turn: number;
  /** Índices do bloco pronto que ficam de fora aqui, em ordem. */
  removed: number[];
}

export interface WorldMap {
  /** Chão e manchas de terreno: sempre carregados. */
  ground: ScenePartSpec[];
  /** Montanhas: sempre carregadas (são poucas e fecham o horizonte). */
  landmarks: PropInstance[];
  /** Árvores, pedras, caminhos: carregados por bloco. */
  props: PropInstance[];
  /** Os blocos prontos (posições a partir do centro do bloco). */
  tiles: PropInstance[][];
  /** Qual bloco pronto cada bloco do mapa usa; `props` é a soma deles. */
  blocks: WorldBlock[];
  /** Cidade, recursos, ruínas e criaturas: carregados por bloco, com placa de nível. */
  places: WorldPlace[];
  /** Pontos conferidos onde uma base pode nascer, por setor. */
  spots: Array<Array<[number, number]>>;
  /** Setores de cada um dos 12 pedaços do mapa: um jogador e cinco Bots em cada. */
  groups: number[][];
  /** Bots em cinco faixas de força: cada pedaço do mapa recebe um de cada. */
  tiers: string[][];
}

export const PLACE_INFO: Record<PlaceKind, { name: string; description: string }> = {
  cidade: { name: 'Seu reino', description: 'O seu Castelo visto do mundo.' },
  ruina: { name: 'Ruínas antigas', description: 'Restos de um reino esquecido.' },
  roca: { name: 'Roça abandonada', description: 'Fonte de Comida.' },
  garimpo: { name: 'Garimpo de ouro', description: 'Fonte de Ouro.' },
  acampamento: { name: 'Acampamento de saqueadores', description: 'Saqueadores de olho nos viajantes.' },
  anta: { name: 'Anta', description: 'Criatura mansa dos campos.' },
  queixada: { name: 'Queixada', description: 'Anda em bando e não foge.' },
  loboGuara: { name: 'Lobo-guará', description: 'Caçador solitário do cerrado.' },
  onca: { name: 'Onça-pintada', description: 'A fera mais forte destas terras.' },
  bot: { name: 'Base inimiga', description: 'Base inimiga (Bot).' },
  vaga: { name: 'Lote livre', description: 'Um jogador do servidor aparece aqui quando entrar.' },
};

export type RegionId = 'campo' | 'serra' | 'mata' | 'cerrado' | 'chapada';

export const REGION_NAMES: Record<RegionId, string> = {
  campo: 'Campos Gerais',
  serra: 'Serra da Pedra Alta',
  mata: 'Mata das Araucárias',
  cerrado: 'Cerrado do Ipê',
  chapada: 'Chapada Seca',
};

/**
 * Região de um ponto. As divisas são onduladas e irregulares (a mesma conta roda no
 * Roblox, em worldLuau.ts): um campo no meio e, em volta, serra, cerrado, chapada e mata.
 */
export function getRegion(x: number, z: number): RegionId {
  const wx = x + Math.sin(z / 590 + 1.7) * 240 + Math.sin(z / 233 + x / 517) * 130 + Math.sin(z / 89 - x / 151) * 55;
  const wz = z + Math.sin(x / 570 + 0.4) * 260 + Math.sin(x / 247 - z / 463) * 120 + Math.sin(x / 97 + z / 139) * 55;
  if (Math.hypot(wx, wz) < 620) return 'campo';
  // Girado, para as divisas não formarem um X certinho
  const rx = wx * 0.94 - wz * 0.34;
  const rz = wx * 0.34 + wz * 0.94;
  if (Math.abs(rz) >= Math.abs(rx)) return rz < 0 ? 'serra' : 'chapada';
  return rx < 0 ? 'mata' : 'cerrado';
}

/** Largura da faixa em que duas regiões se misturam. */
const REGION_BAND = 380;

/** Região "sorteada" perto de uma divisa: é o que mistura o chão e o mato dos dois lados. */
function mixedRegion(x: number, z: number, a: number, b: number): RegionId {
  return getRegion(x + (a - 0.5) * REGION_BAND, z + (b - 0.5) * REGION_BAND);
}

export function getWorldCoords(x: number, z: number): { x: number; y: number } {
  return {
    x: Math.round((x + WORLD_HALF) / WORLD_TILE),
    y: Math.round((z + WORLD_HALF) / WORLD_TILE),
  };
}

export const WORLD_GROUND_COLOR: RGB = KPAL.grassOpen;

const GROUND_TONES: Record<RegionId, RGB[]> = {
  campo: [KPAL.grassVillage, KPAL.grassVillage],
  serra: [KPAL.grassVillage, hex('#6ca446')],
  // O tom escuro é o mesmo das manchas redondas dos bosques: em pouca área, para elas aparecerem
  mata: [KPAL.grassVillage, KPAL.grassForest],
  cerrado: [hex('#97bd52'), hex('#a6bd55')],
  chapada: [hex('#b3b15c'), hex('#bfae62')],
};

const TONE_PATCH: Partial<Record<RegionId, RGB>> = {
  campo: hex('#86c255'),
  cerrado: hex('#c2a862'),
  chapada: hex('#c9a566'),
};

// ---------------------------------------------------------------------------
// Modelos (construídos na origem, apoiados em y = 0, frente para +Z)
// ---------------------------------------------------------------------------

/** Peças em pé: cilindro (size = [d, h, d]). */
function round(
  b: PartBuilder,
  name: string,
  x: number,
  baseY: number,
  z: number,
  d: number,
  h: number,
  color: RGB
): void {
  b.boxOn(name, x, baseY, z, d, h, d, color, 'smoothPlastic', { shape: 'cylinder' });
}

function ball(b: PartBuilder, name: string, x: number, y: number, z: number, d: number, color: RGB): void {
  b.box(name, x, y, z, d, d, d, color, 'smoothPlastic', { shape: 'ball' });
}

function block(
  b: PartBuilder,
  name: string,
  x: number,
  baseY: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: RGB,
  yaw = 0
): void {
  b.boxOn(name, x, baseY, z, sx, sy, sz, color, 'smoothPlastic', yaw ? { rotation: [0, yaw, 0] } : undefined);
}

function wedge(
  b: PartBuilder,
  name: string,
  x: number,
  baseY: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: RGB,
  yaw = 0
): void {
  b.boxOn(name, x, baseY, z, sx, sy, sz, color, 'smoothPlastic', {
    shape: 'wedge',
    rotation: yaw ? [0, yaw, 0] : undefined,
  });
}

/**
 * Pirâmide de quatro CornerWedgeParts (ponta no canto +X, -Z de cada uma),
 * cada quadrante girado 90° em volta do mesmo topo.
 */
function pyramid(
  b: PartBuilder,
  name: string,
  x: number,
  baseY: number,
  z: number,
  halfSize: number,
  height: number,
  color: RGB,
  turn: number
): void {
  for (let i = 0; i < 4; i++) {
    const a = turn + (i * Math.PI) / 2;
    const ox = -halfSize / 2;
    const oz = halfSize / 2;
    b.boxOn(
      name,
      x + ox * Math.cos(a) + oz * Math.sin(a),
      baseY,
      z - ox * Math.sin(a) + oz * Math.cos(a),
      halfSize,
      height,
      halfSize,
      color,
      'smoothPlastic',
      { rotation: [0, a, 0] }
    );
    (b.parts[b.parts.length - 1] as WorldPart).corner = true;
  }
}

/** Tons das montanhas: pedra cinza quente (mais fria na serra, mais quente na chapada) e topo quase branco. */
const PEDRA = {
  azul: hex('#8b867f'),
  azulClara: hex('#a6a199'),
  quente: hex('#ab9b88'),
  quenteClara: hex('#c4b6a2'),
  quenteEscura: hex('#928272'),
  creme: hex('#d8d4ca'),
  cremeClaro: hex('#e4e1d8'),
  neve: hex('#eae8e1'),
};

/**
 * Bloco de rocha com o topo claro chanfrado: corpo, tampa, tampa girada (o contorno
 * vira um polígono, não um quadrado) e um contraforte inclinado na frente.
 */
function crag(
  b: PartBuilder,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  yaw: number,
  side: RGB,
  sideLight: RGB
): void {
  const small = Math.min(w, d);
  block(b, 'MtnBloco', x, -1, z, w, h, d, side, yaw);
  block(b, 'MtnTopo', x, h - 1, z, w + 0.8, 2.4, d + 0.8, PEDRA.creme, yaw);
  block(b, 'MtnTopo', x, h - 1.1, z, small * 0.86, 2.3, small * 0.86, PEDRA.creme, yaw + Math.PI / 4);
  block(b, 'MtnTopo', x, h + 1.4, z, w * 0.74, 1.1, d * 0.74, PEDRA.cremeClaro, yaw);
  const out = d / 2 + 1.6;
  wedge(
    b,
    'MtnEncosta',
    x + Math.sin(yaw) * out,
    -1,
    z + Math.cos(yaw) * out,
    w * 0.55,
    h * 0.55,
    3.4,
    sideLight,
    yaw + Math.PI
  );
}

/** Montanha de picos em pirâmide, com a ponta clara nos mais altos. */
function peaks(b: PartBuilder, rock: RGB, light: RGB, dark: RGB): void {
  block(b, 'MtnPe', 0, -0.45, 0, 37.8, 0.7, 37.8, hex('#7bb04f'), 0.5);
  block(b, 'MtnPe', 2, -0.3, -1, 29.2, 0.8, 29.2, hex('#93a95a'), 0.15);
  pyramid(b, 'MtnCrista', 0, -1, 0, 17, 25, rock, 0.3);
  pyramid(b, 'MtnCrista', -11, -1, 6, 11, 14, dark, -0.4);
  pyramid(b, 'MtnCrista', 11, -1, 5, 10, 12, light, 0.9);
  pyramid(b, 'MtnCrista', 6, -1, -9, 13, 18, dark, 0.1);
  // A ponta é a mesma pirâmide reduzida ao terço de cima, um pouco maior para não piscar
  const tip = 0.3;
  pyramid(b, 'MtnPico', 0, -1 + 25 * (1 - tip), 0, 17 * tip + 0.25, 25 * tip + 0.3, PEDRA.neve, 0.3);
  pyramid(b, 'MtnPico', 6, -1 + 18 * (1 - tip), -9, 13 * tip + 0.2, 18 * tip + 0.25, PEDRA.neve, 0.1);
}

/** Telhado de duas águas (duas rampas), com a água da frente mais clara. */
function gable(
  b: PartBuilder,
  x: number,
  baseY: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  front: RGB,
  back: RGB
): void {
  wedge(b, 'Telhado', x, baseY, z + depth / 4, width, height, depth / 2, front, Math.PI);
  wedge(b, 'Telhado', x, baseY, z - depth / 4, width, height, depth / 2, back);
}

/** Janelas na face da frente (acendem de noite). */
function windowRow(b: PartBuilder, xs: number[], baseY: number, z: number): void {
  for (const x of xs) block(b, 'Janela', x, baseY, z, 1.5, 2.2, 0.3, KPAL.windowDark);
}

function flag(b: PartBuilder, x: number, baseY: number, z: number, height: number, color: RGB): void {
  round(b, 'Mastro', x, baseY, z, 0.5, height, KPAL.oakDark);
  block(b, 'Bandeira', x + 2.2, baseY + height - 2.8, z, 4, 2.6, 0.35, color);
}

function banner(b: PartBuilder, x: number, top: number, z: number): void {
  block(b, 'Estandarte', x, top - 4.4, z, 2.2, 4.4, 0.25, KPAL.royalBlue);
  block(b, 'Estandarte', x, top, z, 2.7, 0.45, 0.4, KPAL.gold);
}

function crown(b: PartBuilder, x: number, baseY: number, z: number, width: number): void {
  block(b, 'Coroa', x, baseY, z, width, 0.9, 0.5, KPAL.gold);
  for (const side of [-0.4, 0, 0.4]) {
    block(b, 'Coroa', x + side * width, baseY + 0.9, z, width * 0.18, side ? 1.1 : 1.6, 0.5, KPAL.goldBright);
  }
}

/** Ameias em volta do topo de um corpo de pedra. */
function merlons(
  b: PartBuilder,
  x: number,
  baseY: number,
  z: number,
  width: number,
  depth: number,
  color: RGB
): void {
  for (const k of [-0.5, -0.17, 0.17, 0.5]) {
    for (const side of [-1, 1]) {
      block(b, 'Ameia', x + k * (width - 1.4), baseY, z + (side * (depth - 0.8)) / 2, 1.4, 1.2, 0.8, color);
    }
  }
  for (const side of [-1, 1]) {
    block(b, 'Ameia', x + (side * (width - 0.8)) / 2, baseY, z, 0.8, 1.2, 1.6, color);
  }
}

/** Bicho de quatro patas, olhando para +Z. */
function legs(
  b: PartBuilder,
  halfW: number,
  halfL: number,
  h: number,
  thick: number,
  color: RGB
): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      block(b, 'Perna', sx * halfW, 0, sz * halfL, thick, h, thick, color);
    }
  }
}

/** Tufo de capim: três lâminas em bloco. */
function tuft(b: PartBuilder, blade: RGB, tip: RGB): void {
  block(b, 'Capim', 0, 0, 0, 0.6, 1.7, 0.6, blade, 0.3);
  block(b, 'Capim', 0.8, 0, 0.3, 0.5, 1.2, 0.5, tip, 1.9);
  block(b, 'Capim', -0.6, 0, 0.6, 0.5, 1.4, 0.5, blade, 4.1);
}

/** Os doze pinheiros: quatro formatos em três tons. */
const PINE_BUILDERS = Object.fromEntries(
  PINE_SHAPES.flatMap((shape) =>
    PINE_TONES.map(
      (tone) => [`pinheiro_${shape}_${tone}`, (b: PartBuilder) => addPine(b, 0, 0, 1, 0, 0, shape, tone)] as const
    )
  )
) as Record<PineKey, (b: PartBuilder) => void>;

const EYE = hex('#1d1712');
const WHITE = hex('#f7f2e6');

const PREFAB_BUILDERS: Record<PrefabKey, (b: PartBuilder) => void> = {
  ...PINE_BUILDERS,
  capim(b) {
    tuft(b, hex('#5da843'), KPAL.grassBright);
  },
  capimSeco(b) {
    tuft(b, hex('#c2a64e'), hex('#d9c26a'));
  },
  moita(b) {
    block(b, 'Moita', 0, 0, 0, 2.6, 1.6, 2.4, KPAL.shrubDark, 0.4);
    block(b, 'Moita', 1.5, 0, 0.5, 1.6, 1.1, 1.6, KPAL.shrubMid, -0.3);
    block(b, 'Moita', -0.2, 1.6, 0.1, 1.5, 0.8, 1.5, KPAL.shrubMid, 0.9);
  },
  pedra(b) {
    block(b, 'Pedra', 0, -0.3, 0, 2.6, 1.8, 2.2, KPAL.rockWarm, 0.6);
    block(b, 'Pedra', 2, -0.3, 0.8, 1.4, 1.1, 1.4, KPAL.rockLight, 1.1);
  },
  pedrao(b) {
    block(b, 'Pedra', 0, -0.5, 0, 6, 4.2, 5, KPAL.rockWarm, 0.4);
    block(b, 'Pedra', 0.6, 3.2, -0.4, 3.8, 2.4, 3.2, KPAL.rockLight, 0.9);
    wedge(b, 'Pedra', -0.4, -0.3, 3.4, 4.2, 2.8, 2.4, KPAL.rockDark, Math.PI);
    block(b, 'Pedra', 4.4, -0.3, 1.2, 2.4, 1.8, 2.4, KPAL.rockLight, 0.2);
  },
  flores(b) {
    block(b, 'Folha', 0, 0, 0, 3.6, 0.25, 3, KPAL.flowerLeaf, 0.3);
    block(b, 'Flor', -0.9, 0.2, 0.2, 0.7, 0.75, 0.7, KPAL.flowerGold);
    block(b, 'Flor', 0.8, 0.2, -0.7, 0.65, 0.65, 0.65, KPAL.flowerWhite, 0.5);
    block(b, 'Flor', 0.5, 0.2, 1, 0.65, 0.65, 0.65, KPAL.flowerCoral, 0.9);
  },
  toco(b) {
    block(b, 'Toco', 0, 0, 0, 1.9, 1.5, 1.9, KPAL.trunkMid, 0.3);
    block(b, 'Toco', 0, 1.5, 0, 1.5, 0.3, 1.5, KPAL.oakLight, 0.3);
    block(b, 'Toco', 1.2, 0, 0.5, 0.9, 0.6, 0.8, KPAL.trunkDark, -0.5);
  },
  tronco(b) {
    block(b, 'Tora', 0, 0, 0, 6, 1.4, 1.4, KPAL.trunkMid);
    for (const x of [-3.1, 3.1]) block(b, 'Tora', x, 0.1, 0, 0.3, 1.2, 1.2, KPAL.oakLight);
    block(b, 'Musgo', -0.8, 1.4, 0, 2.2, 0.4, 1.1, KPAL.mossPatch);
  },
  cogumelo(b) {
    for (const [x, z, k] of [
      [0, 0, 1],
      [1.5, 0.7, 0.65],
    ]) {
      block(b, 'Cogumelo', x, 0, z, 0.6 * k, 1.1 * k, 0.6 * k, KPAL.plaster);
      block(b, 'Cogumelo', x, 1.1 * k, z, 1.8 * k, 0.7 * k, 1.8 * k, KPAL.flowerCoral, 0.6);
    }
  },
  montanha(b) {
    peaks(b, PEDRA.quente, PEDRA.quenteClara, PEDRA.quenteEscura);
  },
  picoAzul(b) {
    peaks(b, PEDRA.azulClara, hex('#b8b3aa'), PEDRA.azul);
  },
  falesia(b) {
    block(b, 'MtnPe', 0, -0.45, 0, 37.8, 0.7, 37.8, hex('#7bb04f'), 0.5);
    crag(b, -10, 2, 17, 15, 17, 0.25, PEDRA.azul, PEDRA.azulClara);
    crag(b, 6, -4, 19, 17, 27, -0.15, PEDRA.azul, PEDRA.azulClara);
    crag(b, 14, 8, 11, 11, 11, 0.6, PEDRA.azulClara, hex('#b8b3aa'));
    crag(b, -4, -13, 15, 13, 22, 0.5, PEDRA.azulClara, hex('#b8b3aa'));
  },
  plato(b) {
    block(b, 'MtnPe', 0, -0.45, 0, 32.7, 0.7, 32.7, hex('#7bb04f'), 0.5);
    crag(b, 1, 1, 24, 19, 12, 0.1, PEDRA.quente, PEDRA.quenteClara);
    crag(b, -5, -4, 15, 13, 19, -0.35, PEDRA.quenteEscura, PEDRA.quente);
    crag(b, 13, 8, 9, 9, 7, 0.7, PEDRA.quenteClara, hex('#d5c8b4'));
    // Pinheirinhos no alto
    for (const [px, pz, base] of [
      [-7, -5, 21],
      [-2, -2, 21],
      [7, 4, 14],
    ] as const) {
      addPine(b, px, pz, 0.75, base, px, 'jovem');
    }
  },
  agulhas(b) {
    block(b, 'MtnPe', 0, -0.45, 0, 25.8, 0.7, 25.8, hex('#93a95a'), 0.15);
    pyramid(b, 'MtnCrista', 0, -1, 0, 8, 32, PEDRA.azul, 0.2);
    pyramid(b, 'MtnCrista', -8, -1, 5, 6, 21, PEDRA.azulClara, -0.5);
    pyramid(b, 'MtnCrista', 8, -1, 3, 5.5, 17, PEDRA.azul, 0.8);
    pyramid(b, 'MtnCrista', 4, -1, -8, 7, 25, PEDRA.azulClara, 0.5);
    pyramid(b, 'MtnPico', 0, -1 + 32 * 0.68, 0, 8 * 0.32 + 0.2, 32 * 0.32 + 0.25, PEDRA.cremeClaro, 0.2);
    pyramid(b, 'MtnPico', 4, -1 + 25 * 0.68, -8, 7 * 0.32 + 0.2, 25 * 0.32 + 0.25, PEDRA.cremeClaro, 0.5);
  },
  penedos(b) {
    crag(b, 0, 0, 7, 6, 4.5, 0.4, PEDRA.azulClara, hex('#b8b3aa'));
    crag(b, 6.5, 3, 4.2, 4, 2.4, 1.1, PEDRA.azul, PEDRA.azulClara);
    block(b, 'MtnSeixo', -5, -0.3, 3.5, 3.2, 2.2, 3, PEDRA.cremeClaro, 0.7);
  },
  morro(b) {
    // Morro em degraus de blocos: cada andar é um quadrado e outro girado (polígono, não disco)
    const layers: Array<[number, number, number, number, RGB]> = [
      [0, 0, -0.4, 25, hex('#8cb556')],
      [1.5, -1, 2, 17, hex('#a3bd5c')],
      [3, -1.5, 4.4, 10, hex('#c2b56a')],
    ];
    for (const [x, z, y, side, color] of layers) {
      block(b, 'MtnMorro', x, y, z, side, 2.4, side, color, 0.2);
      block(b, 'MtnMorro', x, y, z, side * 0.92, 2.3, side * 0.92, color, 0.2 + Math.PI / 4);
    }
  },
  equipe(b) {
    // Carroça de coleta com dois aldeões e a bandeira do reino (frente para +Z)
    block(b, 'Carroca', 0, 1.1, -1.2, 3.4, 0.6, 4.2, KPAL.oakMid);
    block(b, 'Carroca', -1.55, 1.7, -1.2, 0.3, 0.9, 4.2, hex('#8a5a34'));
    block(b, 'Carroca', 1.55, 1.7, -1.2, 0.3, 0.9, 4.2, hex('#8a5a34'));
    block(b, 'Carga', 0, 1.7, -1.6, 2.4, 1.3, 2.6, hex('#d9b45a'));
    for (const x of [-1.95, 1.95]) block(b, 'Roda', x, 0, -1.6, 0.5, 1.9, 1.9, hex('#3d3428'));
    for (const x of [-1, 1]) {
      block(b, 'Aldeao', x, 0, 2.3, 1.1, 2, 0.9, hex('#c94f3d'));
      ball(b, 'Aldeao', x, 2.65, 2.3, 1.15, hex('#e6b48a'));
      round(b, 'Aldeao', x, 3.05, 2.3, 1.7, 0.3, hex('#d9b45a'));
    }
    block(b, 'Mastro', 0, 1.7, -3, 0.25, 4, 0.25, hex('#5a4630'));
    block(b, 'Bandeira', 0.85, 4.4, -3, 1.7, 1.2, 0.18, hex('#2f63b8'));
  },
  tropa(b) {
    // Três soldados com lança e a bandeira do reino (frente para +Z)
    for (const [x, z] of [
      [-1.5, 1.6],
      [1.5, 1.6],
      [0, -0.6],
    ]) {
      block(b, 'Soldado', x, 0, z, 1.1, 2.1, 0.9, hex('#2f63b8'));
      ball(b, 'Soldado', x, 2.75, z, 1.15, hex('#e6b48a'));
      round(b, 'Soldado', x, 3.15, z, 1.35, 0.55, hex('#aeb6bd'));
      block(b, 'Lanca', x + 0.75, 0, z, 0.18, 4.4, 0.18, hex('#5a4630'));
      pyramid(b, 'Lanca', x + 0.75, 4.4, z, 0.45, 0.8, hex('#cfd6dc'), 0);
    }
    block(b, 'Mastro', 0, 0, -2.8, 0.25, 5.8, 0.25, hex('#5a4630'));
    block(b, 'Bandeira', 0.95, 4.3, -2.8, 1.9, 1.4, 0.18, hex('#2f63b8'));
  },
  // Bases Bot: os mesmos cinco castelos, em vermelho e ferro, para ler como inimigo
  bot1(b) {
    enemyCastle(b, 'cidade1');
  },
  bot2(b) {
    enemyCastle(b, 'cidade2');
  },
  bot3(b) {
    enemyCastle(b, 'cidade3');
  },
  bot4(b) {
    enemyCastle(b, 'cidade4');
  },
  bot5(b) {
    enemyCastle(b, 'cidade5');
  },
  // O seu reino: cinco versões, uma a cada 5 níveis, sem torres nos cantos.
  // Mesma família do Castelo da vila: paredes claras e telhado palha, telha, azul, verde e dourado.
  cidade1(b) {
    round(b, 'Patio', 0, -0.2, 0, 20, 0.6, KPAL.pathBase);
    block(b, 'Casa', 0, 0.4, -0.5, 11, 5.6, 8, KPAL.plaster);
    for (const sx of [-5.4, 5.4]) block(b, 'Esteio', sx, 0.4, 3.6, 0.9, 5.8, 0.9, KPAL.oakDark);
    gable(b, 0, 6, -0.5, 13, 10.4, 5.4, KPAL.thatchBright, KPAL.thatchDark);
    block(b, 'Cumeeira', 0, 11, -0.5, 13.4, 0.6, 0.8, KPAL.thatchShade);
    block(b, 'Porta', 0, 0.4, 3.6, 2.6, 3.8, 0.3, KPAL.oakDark);
    windowRow(b, [-3.4, 3.4], 2.4, 3.55);
    block(b, 'Chamine', 3.6, 6, -2.4, 1.6, 5.4, 1.6, KPAL.stoneDark);
    flag(b, -9, 0.4, 0.5, 10, KPAL.royalBlueLight);
    block(b, 'Lenha', 7.2, 0.4, 1.4, 1.6, 1.4, 3.6, KPAL.trunkMid);
  },
  cidade2(b) {
    round(b, 'Patio', 0, -0.2, 0, 25, 0.6, KPAL.apronStone);
    block(b, 'Base', -1.5, 0.4, -0.5, 14, 4.4, 10, KPAL.stoneLight);
    block(b, 'Andar', -1.5, 4.8, -0.5, 13.4, 5, 9.4, KPAL.plasterShade);
    block(b, 'Friso', -1.5, 4.6, -0.5, 14.4, 0.6, 10.4, KPAL.oakDark);
    gable(b, -1.5, 9.8, -0.5, 15.6, 12, 6.2, KPAL.shingleLight, KPAL.shingleDark);
    block(b, 'Cumeeira', -1.5, 15.6, -0.5, 16, 0.7, 0.9, KPAL.oakDark);
    block(b, 'Anexo', 7.8, 0.4, -1.2, 5.6, 5, 7, KPAL.plasterShade);
    gable(b, 7.8, 5.4, -1.2, 6.8, 8.4, 3.6, KPAL.shingleLight, KPAL.shingleDark);
    block(b, 'Porta', -1.5, 0.4, 4.6, 3, 4, 0.3, KPAL.oakDark);
    block(b, 'Toldo', -1.5, 4.4, 5.6, 4.6, 0.5, 2, KPAL.shingleDark);
    for (const sx of [-3.5, 0.5]) block(b, 'Esteio', sx, 0.4, 6.3, 0.5, 4, 0.5, KPAL.oakDark);
    windowRow(b, [-5.6, 2.6], 1.8, 4.55);
    windowRow(b, [-5.4, -1.5, 2.4], 6.4, 4.25);
    windowRow(b, [7.8], 2.2, 2.35);
    block(b, 'Chamine', 2.6, 9.8, -3.4, 1.8, 6, 1.8, KPAL.stoneDark);
    flag(b, -11, 0.4, 1.5, 13, KPAL.royalBlueLight);
  },
  cidade3(b) {
    round(b, 'Patio', 0, -0.2, 0, 31, 0.8, KPAL.apronStone);
    block(b, 'Base', 0, 0.6, -1, 25, 1.8, 15, KPAL.stoneDark);
    block(b, 'Corpo', 0, 2.4, -1.5, 13, 10, 11, KPAL.stoneLight);
    merlons(b, 0, 12.4, -1.5, 13, 11, KPAL.stoneLight);
    block(b, 'Andar', 0, 12.4, -1.8, 9.4, 4.6, 7.6, KPAL.plaster);
    gable(b, 0, 17, -1.8, 11.4, 10, 6.4, KPAL.citadelRoofLight, KPAL.citadelRoofMid);
    block(b, 'Cumeeira', 0, 23, -1.8, 11.8, 0.7, 0.9, KPAL.gold);
    for (const sx of [-9, 9]) {
      block(b, 'Ala', sx, 2.4, -1.5, 6, 6.4, 9, KPAL.stoneLight);
      block(b, 'Friso', sx, 8.8, -1.5, 6.6, 0.6, 9.6, KPAL.stoneDark);
      gable(b, sx, 9.4, -1.5, 6.6, 10.4, 4.4, KPAL.citadelRoofLight, KPAL.citadelRoofMid);
      windowRow(b, [sx], 4.6, 3.05);
    }
    block(b, 'Escada', 0, 0.6, 7.4, 5.6, 1, 2.4, KPAL.stoneLight);
    block(b, 'Porta', 0, 2.4, 4.1, 4, 5.4, 0.4, KPAL.oakDark);
    block(b, 'Arco', 0, 7.8, 4.2, 5.2, 0.8, 0.6, KPAL.stoneDeep);
    crown(b, 0, 9.2, 4.3, 3.4);
    windowRow(b, [-4.4, 4.4], 6.4, 4.05);
    windowRow(b, [-2.4, 2.4], 13.6, 2.05);
    flag(b, 0, 23, -1.8, 8, KPAL.royalBlueLight);
  },
  cidade4(b) {
    round(b, 'Patio', 0, -0.2, 0, 36, 0.9, KPAL.stoneMid);
    round(b, 'Patio', 0, 0.7, -0.5, 32, 0.9, KPAL.apronStone);
    block(b, 'Base', 0, 1.6, -1.5, 28, 2.2, 16, KPAL.stoneDeep);
    block(b, 'Corpo', 0, 3.8, -2, 15, 11.6, 12, KPAL.stoneLight);
    block(b, 'Friso', 0, 15.4, -2, 16.2, 0.8, 13.2, KPAL.gold);
    block(b, 'Andar', 0, 16.2, -2.2, 12, 5.6, 9.6, KPAL.plaster);
    gable(b, 0, 21.8, -2.2, 14.4, 12, 6.8, KPAL.citadelRoofLight, KPAL.citadelRoofMid);
    // Lanterna central com telhado de quatro águas
    block(b, 'Lanterna', 0, 25.4, -2.2, 5, 6, 5, KPAL.plaster);
    windowRow(b, [0], 28.6, 0.35);
    block(b, 'Friso', 0, 31.4, -2.2, 6, 0.6, 6, KPAL.gold);
    pyramid(b, 'Telhado', 0, 32, -2.2, 3.6, 6, KPAL.citadelRoofMid, 0);
    for (const sx of [-10.6, 10.6]) {
      block(b, 'Ala', sx, 3.8, -2, 7, 8.4, 10.4, KPAL.stoneLight);
      block(b, 'Friso', sx, 12.2, -2, 7.8, 0.7, 11.2, KPAL.stoneDark);
      gable(b, sx, 12.9, -2, 7.8, 12, 5.6, KPAL.citadelRoofLight, KPAL.citadelRoofMid);
      ball(b, 'Remate', sx, 19, -2, 1.2, KPAL.goldBright);
      windowRow(b, [sx], 6.6, 3.25);
      banner(b, sx, 10.6, 3.3);
    }
    for (const [y, z] of [
      [0.7, 14.6],
      [1.6, 12.4],
      [2.6, 10.2],
    ]) {
      block(b, 'Escada', 0, y, z - 3, 7, 1.1, 2.4, KPAL.stoneLight);
    }
    block(b, 'Porta', 0, 3.8, 4.1, 4.8, 6.4, 0.4, KPAL.oakDark);
    block(b, 'Arco', 0, 10.2, 4.2, 6.2, 0.9, 0.6, KPAL.gold);
    crown(b, 0, 11.6, 4.3, 4);
    windowRow(b, [-5.2, 5.2], 8, 4.05);
    windowRow(b, [-3.4, 3.4], 17.8, 2.65);
    flag(b, 0, 38, -2.2, 6, KPAL.royalBlueLight);
  },
  cidade5(b) {
    const white = hex('#e9e2d2');
    round(b, 'Patio', 0, -0.2, 0, 42, 1, KPAL.stoneDark);
    round(b, 'Patio', 0, 0.8, -0.5, 37, 1.1, KPAL.stoneLight);
    round(b, 'Patio', 0, 1.9, -1, 33, 0.5, KPAL.apronStone);
    block(b, 'Base', 0, 2.4, -2.5, 31, 2.4, 17, KPAL.stoneDeep);
    block(b, 'Friso', 0, 4.8, -2.5, 31.6, 0.5, 17.6, KPAL.gold);
    block(b, 'Corpo', 0, 5.3, -3.5, 17, 12.6, 13, white);
    block(b, 'Friso', 0, 17.9, -3.5, 18.4, 0.9, 14.4, KPAL.gold);
    merlons(b, 0, 18.8, -3.5, 17.6, 13.6, white);
    block(b, 'Andar', 0, 18.8, -3.8, 13, 7, 10, white);
    gable(b, 0, 25.8, -3.8, 15.6, 12.6, 7.4, KPAL.citadelRoofMid, KPAL.citadelRoofDark);
    // Grande agulha central: dois corpos e telhado alto
    block(b, 'Lanterna', 0, 29.4, -3.8, 7, 8, 7, white);
    block(b, 'Friso', 0, 37.4, -3.8, 8.2, 0.8, 8.2, KPAL.gold);
    windowRow(b, [-1.6, 1.6], 33.6, -0.25);
    pyramid(b, 'Telhado', 0, 38.2, -3.8, 4.8, 9, KPAL.citadelRoofMid, 0);
    ball(b, 'Remate', 0, 47.6, -3.8, 1.8, KPAL.goldBright);
    for (const sx of [-12, 12]) {
      block(b, 'Ala', sx, 5.3, -3.5, 7.6, 10, 11.4, white);
      block(b, 'Friso', sx, 15.3, -3.5, 8.6, 0.8, 12.4, KPAL.gold);
      gable(b, sx, 16.1, -3.5, 8.6, 13.4, 6.4, KPAL.citadelRoofMid, KPAL.citadelRoofDark);
      flag(b, sx, 22.5, -3.5, 7, KPAL.royalBlueLight);
      windowRow(b, [sx - 1.8, sx + 1.8], 9, 2.25);
      banner(b, sx, 13.8, 2.3);
      // Braseiros na entrada: acesos de noite
      round(b, 'Braseiro', sx * 0.6, 2.4, 11.5, 1.4, 3, KPAL.iron);
      ball(b, 'Fogo', sx * 0.6, 6, 11.5, 1.8, KPAL.lavaOrange);
      ball(b, 'Fogo', sx * 0.6, 7, 11.5, 0.9, KPAL.flameCore);
    }
    for (const [y, z] of [
      [0.8, 16.4],
      [1.9, 14],
      [3, 11.6],
      [4.1, 9.2],
    ]) {
      block(b, 'Escada', 0, y, z - 1.5, 8.4, 1.2, 2.6, white);
    }
    block(b, 'Portico', 0, 5.3, 4.2, 9, 8.6, 2.2, KPAL.stoneLight);
    block(b, 'Porta', 0, 5.3, 5.45, 5, 6.6, 0.4, KPAL.oakDark);
    block(b, 'Arco', 0, 11.9, 5.5, 6.4, 0.9, 0.5, KPAL.gold);
    gable(b, 0, 13.9, 4.2, 10.4, 3.6, 3, KPAL.citadelRoofMid, KPAL.citadelRoofDark);
    crown(b, 0, 19.6, 3.4, 4.6);
    windowRow(b, [-6.2, 6.2], 10, 3.05);
    windowRow(b, [-3.8, 0, 3.8], 21, 1.25);
  },
  // Lote de um jogador que ainda não entrou: terra batida cercada de estacas
  lote(b) {
    block(b, 'LoteChao', 0, -0.35, 0, 20, 0.6, 20, KPAL.pathBase, 0.1);
    for (const x of [-9, 9]) {
      for (const z of [-9, 9]) block(b, 'Estaca', x, 0, z, 0.9, 3.2, 0.9, KPAL.oakMid);
      block(b, 'Corda', x, 2.2, 0, 0.3, 0.3, 17, KPAL.thatchBright);
    }
    block(b, 'Corda', 0, 2.2, -9, 17, 0.3, 0.3, KPAL.thatchBright);
    flag(b, 0, 0, 0, 7, KPAL.plaster);
  },
  manchaMata(b) {
    b.box('ValleyFloorMancha', 0, 0.07, 0, 50, 0.1, 50, KPAL.grassForest, 'smoothPlastic', {
      shape: 'cylinder',
      canCollide: false,
    });
  },
  manchaMataG(b) {
    b.box('ValleyFloorMancha', 0, 0.07, 0, 62, 0.1, 62, KPAL.grassForest, 'smoothPlastic', {
      shape: 'cylinder',
      canCollide: false,
    });
  },
  ruina(b) {
    block(b, 'Ruina', -4, 0, -3, 7, 5.4, 2, KPAL.stoneMid);
    block(b, 'Ruina', -6.4, 5.4, -3, 2.2, 2.2, 2, KPAL.stoneLight);
    block(b, 'Ruina', 3.6, 0, -3.4, 4, 2.6, 2, KPAL.stoneDark);
    block(b, 'Ruina', -7, 0, 1.4, 2, 3.4, 6, KPAL.stoneMid);
    round(b, 'Coluna', 5.6, 0, 2, 2.2, 7.4, KPAL.stoneLight);
    round(b, 'Coluna', 5.6, 7.4, 2, 3, 0.8, KPAL.stoneMid);
    round(b, 'Coluna', 0.4, 0, 3.6, 2.2, 3.2, KPAL.stoneLight);
    block(b, 'Entulho', -1.6, -0.2, 0.6, 2.6, 1.6, 2, KPAL.stoneDark, 0.7);
    block(b, 'Entulho', 2.6, -0.2, 0, 1.6, 1.1, 1.6, KPAL.stoneLight, 0.3);
    block(b, 'Musgo', -4, 5.3, -3, 2.4, 0.5, 2.2, KPAL.mossPatch);
  },
  roca(b) {
    block(b, 'Terra', 2, -0.2, 2, 14, 0.5, 11, KPAL.soilFarm);
    for (let row = 0; row < 4; row++) {
      block(b, 'Trigo', 2, 0.3, -2 + row * 2.6, 12, 1.5, 1, row % 2 ? KPAL.wheatLight : KPAL.wheatGold);
    }
    block(b, 'Casa', -7.5, 0, -2, 6, 4.6, 6, KPAL.plasterShade);
    wedge(b, 'Telhado', -7.5, 4.6, -0.3, 7, 3, 3.4, KPAL.clayMid, Math.PI);
    wedge(b, 'Telhado', -7.5, 4.6, -3.7, 7, 3, 3.4, KPAL.clayDark);
    block(b, 'Porta', -7.5, 0, 1.1, 1.8, 2.8, 0.3, KPAL.oakDark);
    for (const [fx, fz] of [
      [-5, 7.8],
      [0, 7.8],
      [5, 7.8],
      [9.2, 7.8],
      [9.2, 2],
      [9.2, -3.6],
    ]) {
      block(b, 'Cerca', fx, 0, fz, 0.7, 2.2, 0.7, KPAL.oakMid);
    }
  },
  garimpo(b) {
    block(b, 'Rocha', -3, -0.4, -4, 11, 6.6, 7, KPAL.rockDark, 0.3);
    block(b, 'Rocha', -3.6, 6, -4.4, 6.4, 3.2, 5, KPAL.rockWarm, 0.7);
    block(b, 'Boca', -3, 0, -0.6, 4.4, 4.2, 0.8, EYE, 0.3);
    block(b, 'Viga', -5.6, 0, 0.4, 0.9, 5, 0.9, KPAL.oakMid);
    block(b, 'Viga', -0.4, 0, -1.2, 0.9, 5, 0.9, KPAL.oakMid);
    block(b, 'Viga', -3, 5, -0.4, 7.2, 0.9, 1.1, KPAL.oakDark, 0.3);
    block(b, 'Carrinho', 4.6, 1, 2.6, 4.2, 2, 3, KPAL.oakLight);
    round(b, 'Roda', 3.2, 0, 4.2, 1.6, 1.2, KPAL.iron);
    round(b, 'Roda', 6, 0, 4.2, 1.6, 1.2, KPAL.iron);
    block(b, 'Ouro', 3.8, 2.8, 2.4, 1.4, 1.2, 1.4, hex('#f4c534'), 0.4);
    block(b, 'Ouro', 5.4, 2.8, 3, 1.2, 1, 1.2, hex('#ffdb58'), 1);
    block(b, 'Ouro', 4.8, 3.1, 1.8, 1, 0.9, 1, hex('#e8b020'), 0.2);
    block(b, 'Ouro', 8.4, 0, -0.6, 1.4, 1.2, 1.4, hex('#f4c534'), 0.7);
  },
  acampamento(b) {
    for (const [cx, cz, tone] of [
      [-5, -2, KPAL.raiderRed],
      [5, -3, KPAL.canvasCream],
    ] as const) {
      wedge(b, 'Tenda', cx, 0, cz + 2.4, 6.4, 5.4, 4.8, tone, Math.PI);
      wedge(b, 'Tenda', cx, 0, cz - 2.4, 6.4, 5.4, 4.8, tone);
    }
    round(b, 'Fogueira', 0, 0, 4, 4, 0.6, KPAL.stoneDark);
    ball(b, 'Fogo', 0, 1.4, 4, 2, KPAL.lavaOrange);
    ball(b, 'Fogo', 0, 2.6, 4, 1.1, KPAL.flameCore);
    round(b, 'Mastro', 0, 0, -5, 0.6, 10, KPAL.oakDark);
    block(b, 'Bandeira', 2.2, 7, -5, 3.8, 2.8, 0.4, KPAL.raiderDark);
  },
  anta(b) {
    const fur = hex('#7b6a5c');
    const furDark = hex('#57493f');
    legs(b, 1.5, 2.4, 2.4, 1.3, furDark);
    block(b, 'Corpo', 0, 2, 0, 4.8, 3.8, 7.2, fur);
    block(b, 'Cabeca', 0, 3.6, 4.4, 3, 3, 3, fur);
    block(b, 'Focinho', 0, 3.2, 6.4, 1.8, 1.8, 1.6, furDark);
    block(b, 'Focinho', 0, 2.4, 7.3, 1.2, 1.4, 1, furDark);
    for (const s of [-1, 1]) {
      block(b, 'Orelha', s * 1.1, 6.4, 3.8, 0.7, 1.2, 0.5, WHITE);
      block(b, 'Olho', s * 1.52, 5.2, 5, 0.2, 0.5, 0.5, EYE);
    }
  },
  queixada(b) {
    const fur = hex('#4a3b34');
    const furDark = hex('#2f2521');
    legs(b, 1.4, 2, 1.8, 1, furDark);
    block(b, 'Corpo', 0, 1.6, 0, 4.4, 3.6, 6, fur);
    block(b, 'Crina', 0, 5, -0.2, 1.1, 1, 5.4, furDark);
    block(b, 'Cabeca', 0, 2, 4, 3.2, 2.8, 2.8, fur);
    block(b, 'Focinho', 0, 2, 5.9, 2, 1.6, 1.2, hex('#a98a7c'));
    block(b, 'Queixo', 0, 1.6, 5.4, 2.4, 0.6, 1.2, WHITE);
    for (const s of [-1, 1]) {
      block(b, 'Presa', s * 1.2, 2, 6.2, 0.4, 1.4, 0.4, WHITE);
      block(b, 'Orelha', s * 1.2, 4.7, 3.4, 0.8, 1.1, 0.6, furDark);
      block(b, 'Olho', s * 1.62, 3.8, 4.6, 0.2, 0.5, 0.5, EYE);
    }
  },
  loboGuara(b) {
    const fur = hex('#d9712e');
    const dark = hex('#2e2420');
    legs(b, 1.1, 2.1, 4.4, 0.75, dark);
    block(b, 'Corpo', 0, 4.2, 0, 3, 2.8, 6.2, fur);
    block(b, 'Crina', 0, 6.6, 1.6, 1, 1.1, 2.6, dark);
    block(b, 'Pescoco', 0, 5.6, 3.2, 2, 2.6, 1.8, fur);
    block(b, 'Cabeca', 0, 7.4, 4, 2.6, 2.3, 2.4, fur);
    block(b, 'Focinho', 0, 7.4, 5.9, 1.2, 1.1, 1.6, dark);
    block(b, 'Papo', 0, 5.8, 4.2, 1.8, 1.4, 0.4, WHITE);
    for (const s of [-1, 1]) {
      block(b, 'Orelha', s * 0.95, 9.6, 3.6, 0.8, 2.1, 0.5, fur);
      block(b, 'Olho', s * 1.32, 8.6, 4.6, 0.2, 0.45, 0.45, EYE);
    }
    block(b, 'Rabo', 0, 4.6, -4, 1.2, 1.2, 2.2, fur);
    block(b, 'Rabo', 0, 3.9, -5.4, 1.1, 1.1, 1.4, WHITE);
  },
  onca(b) {
    const fur = hex('#e8a532');
    const spot = hex('#3a2a18');
    legs(b, 1.6, 2.6, 2.8, 1.4, fur);
    block(b, 'Corpo', 0, 2.6, 0, 4.6, 3.4, 8, fur);
    block(b, 'Cabeca', 0, 4.4, 5, 3.8, 3.4, 3.2, fur);
    block(b, 'Focinho', 0, 4.4, 6.9, 2.2, 1.5, 0.8, WHITE);
    block(b, 'Nariz', 0, 5.6, 7.35, 0.9, 0.5, 0.3, spot);
    for (const s of [-1, 1]) {
      block(b, 'Orelha', s * 1.4, 7.8, 4.4, 1.1, 1.1, 0.7, spot);
      block(b, 'Olho', s * 0.95, 6.4, 6.65, 0.6, 0.45, 0.2, EYE);
      for (const [sz, sy] of [
        [-2.6, 3.6],
        [-0.8, 4.8],
        [1.2, 3.8],
        [2.8, 4.9],
      ]) {
        block(b, 'Pinta', s * 2.32, sy, sz, 0.12, 0.9, 0.9, spot);
      }
    }
    for (const [sx, sz] of [
      [-1, -2.8],
      [0.9, -1],
      [-0.7, 0.9],
      [1.1, 2.6],
    ]) {
      block(b, 'Pinta', sx, 6, sz, 0.9, 0.12, 0.9, spot);
    }
    block(b, 'Rabo', 0, 4.6, -5, 1.1, 1.1, 2.4, fur);
    block(b, 'Rabo', 0, 5.4, -6.6, 1, 1, 1.6, fur);
    block(b, 'Rabo', 0, 6.2, -7.6, 0.9, 1.4, 0.9, spot);
  },
};

/** Cores do seu reino trocadas pelas dos Bots. */
const ENEMY_COLORS = new Map<string, RGB>(
  (
    [
      [KPAL.royalBlue, hex('#9e2b25')],
      [KPAL.royalBlueLight, hex('#d8453a')],
      [KPAL.citadelRoofLight, hex('#b5443a')],
      [KPAL.citadelRoofMid, hex('#93302a')],
      [KPAL.citadelRoofDark, hex('#6d221f')],
      [KPAL.shingleLight, hex('#8e3a30')],
      [KPAL.shingleDark, hex('#672a25')],
      [KPAL.thatchBright, hex('#8a4a36')],
      [KPAL.thatchDark, hex('#6e3426')],
      [KPAL.thatchShade, hex('#452119')],
      [KPAL.gold, hex('#3b3431')],
      [KPAL.goldBright, hex('#575049')],
      [KPAL.pathBase, hex('#8f6f4c')],
      [KPAL.apronStone, hex('#8d8378')],
      [KPAL.stoneLight, hex('#9d9488')],
      [KPAL.plaster, hex('#a99c90')],
      [KPAL.plasterShade, hex('#968a80')],
      [hex('#e9e2d2'), hex('#b3a695')],
    ] as Array<[RGB, RGB]>
  ).map(([from, to]) => [from.join(','), to])
);

function enemyCastle(b: PartBuilder, model: 'cidade1' | 'cidade2' | 'cidade3' | 'cidade4' | 'cidade5'): void {
  const start = b.parts.length;
  PREFAB_BUILDERS[model](b);
  for (const part of b.parts.slice(start)) {
    part.color = ENEMY_COLORS.get(part.color.join(',')) ?? part.color;
  }
}

export const WORLD_PREFABS = Object.fromEntries(
  (Object.keys(PREFAB_BUILDERS) as PrefabKey[]).map((key) => {
    const b = new PartBuilder();
    PREFAB_BUILDERS[key](b);
    // O seu castelo usa a cor de telhado e bandeira da faixa de nível
    const tier = /^cidade([1-5])$/.exec(key)?.[1];
    if (tier) applyCastleTheme(b.parts, Number(tier) as CastleTier);
    if (WORLD_MIUDEZAS.includes(key)) for (const part of b.parts as WorldPart[]) part.miudeza = true;
    return [key, b.parts];
  })
) as Record<PrefabKey, WorldPart[]>;

/** Escala em que cada lugar aparece (criaturas maiores para ler bem de cima). */
export const PLACE_SCALE: Record<PlaceKind, number> = {
  cidade: 1,
  ruina: 1,
  roca: 1,
  garimpo: 1,
  acampamento: 1,
  anta: 1.25,
  queixada: 1.25,
  loboGuara: 1.25,
  onca: 1.3,
  bot: 0.85,
  vaga: 1,
};

/** Altura da placa de nível acima do chão. */
export const PLACE_LABEL_HEIGHT: Record<PlaceKind, number> = {
  cidade: 33, // o seu reino usa CITY_LABEL_HEIGHT, que cresce com o nível
  ruina: 11,
  roca: 11,
  garimpo: 13,
  acampamento: 13,
  anta: 10,
  queixada: 9,
  loboGuara: 15,
  onca: 12,
  bot: 17, // cresce com o castelo da base: use placeLabelHeight
  vaga: 10,
};

/** Altura da placa do seu reino em cada uma das cinco versões. */
export const CITY_LABEL_HEIGHT = [17, 22, 33, 46, 55];

/** Versão do reino no mapa: 1 (nível 1–4) a 5 (nível 20–25). */
export function cityTier(level: number): 1 | 2 | 3 | 4 | 5 {
  return Math.max(1, getVisualTier(level)) as 1 | 2 | 3 | 4 | 5;
}

/** Modelo, posição e tamanho de um lugar; o seu reino depende do nível do Castelo. */
export function placeInstance(place: WorldPlace, cityLevel: number): PropInstance {
  return {
    prefab:
      place.kind === 'cidade'
        ? `cidade${cityTier(cityLevel)}`
        : place.kind === 'bot'
          ? `bot${cityTier(place.level)}`
          : place.kind === 'vaga'
            ? 'lote'
            : place.kind,
    x: place.x,
    z: place.z,
    yaw: place.yaw,
    scale: PLACE_SCALE[place.kind],
  };
}

/** Altura da placa: nos castelos (o seu e os dos Bots) depende do tamanho do modelo. */
export function placeLabelHeight(place: WorldPlace, cityLevel: number): number {
  if (place.kind === 'cidade') return CITY_LABEL_HEIGHT[cityTier(cityLevel) - 1];
  if (place.kind === 'bot') {
    return Math.round(CITY_LABEL_HEIGHT[cityTier(place.level) - 1] * PLACE_SCALE.bot);
  }
  return PLACE_LABEL_HEIGHT[place.kind];
}

/** Modelo já posicionado, girado e escalado (usado na web). */
export function placePrefab(instance: PropInstance): WorldPart[] {
  const { x, z, yaw, scale } = instance;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return WORLD_PREFABS[instance.prefab].map((p) => {
    const [px, py, pz] = p.position;
    const [rx, ry, rz] = p.rotation ?? [0, 0, 0];
    return {
      ...p,
      size: [p.size[0] * scale, p.size[1] * scale, p.size[2] * scale],
      position: [x + (px * cos + pz * sin) * scale, py * scale, z + (-px * sin + pz * cos) * scale],
      rotation: [rx, ry + yaw, rz],
    };
  });
}

/** O que nasce em cada região. */
interface Wood {
  /** Bosques por bloco e árvores em cada um (mais até 4). */
  groves: number;
  size: number;
  /** Árvores soltas por bloco. */
  lone: number;
  /** Detalhes de chão por bloco. */
  details: number;
  shapes: PineShape[];
  tones: PineTone[];
  ground: PrefabKey[];
}

const WOODS: Record<RegionId, Wood> = {
  // Campos abertos e claros, muita flor
  campo: {
    groves: 3, size: 3, lone: 4, details: 25,
    shapes: ['classico', 'classico', 'cheio', 'jovem'], tones: [0, 0, 2],
    ground: ['flores', 'capim', 'capim', 'moita', 'flores', 'capim', 'pedra', 'toco'],
  },
  // Mata fechada e escura, com troncos caídos e cogumelos
  mata: {
    groves: 5, size: 5, lone: 3, details: 24,
    shapes: ['cheio', 'cheio', 'alto', 'classico'], tones: [1, 1, 0],
    ground: ['toco', 'tronco', 'cogumelo', 'capim', 'moita', 'cogumelo', 'capim'],
  },
  // Serra: pinheiros altos e muita pedra
  serra: {
    groves: 3, size: 4, lone: 2, details: 20,
    shapes: ['alto', 'alto', 'classico'], tones: [1, 0],
    ground: ['pedra', 'pedrao', 'capim', 'pedra', 'toco', 'pedra'],
  },
  // Cerrado: árvores claras e esparsas no capim dourado
  cerrado: {
    groves: 2, size: 2, lone: 3, details: 25,
    shapes: ['jovem', 'jovem', 'cheio'], tones: [2, 2, 0],
    ground: ['capimSeco', 'capimSeco', 'moita', 'capimSeco', 'pedra', 'tronco', 'flores'],
  },
  // Chapada seca: pouca árvore, pedra e capim seco
  chapada: {
    groves: 1, size: 2, lone: 2, details: 24,
    shapes: ['jovem', 'alto'], tones: [2],
    ground: ['capimSeco', 'pedra', 'pedrao', 'capimSeco', 'capimSeco', 'toco'],
  },
};

// ---------------------------------------------------------------------------
// Geração do mapa
// ---------------------------------------------------------------------------

interface Keepout {
  x: number;
  z: number;
  r: number;
}

/** Folgas já ocupadas, guardadas em grade: o mapa tem dezenas de milhares delas. */
class KeepGrid {
  private cells = new Map<number, Keepout[]>();

  private visit(x: number, z: number, r: number, fn: (key: number) => boolean): boolean {
    const size = 96;
    for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) {
      for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) {
        if (!fn((i + 512) * 1024 + (j + 512))) return false;
      }
    }
    return true;
  }

  push(k: Keepout): void {
    this.visit(k.x, k.z, k.r, (key) => {
      const list = this.cells.get(key);
      if (list) list.push(k);
      else this.cells.set(key, [k]);
      return true;
    });
  }

  isFree(x: number, z: number, radius: number): boolean {
    return this.visit(x, z, radius, (key) => {
      for (const k of this.cells.get(key) ?? []) {
        const dx = k.x - x;
        const dz = k.z - z;
        const min = k.r + radius;
        if (dx * dx + dz * dz < min * min) return false;
      }
      return true;
    });
  }
}

const PLACE_RADIUS = 18;
const CITY_RADIUS = 34;

/** As bases Bot (`bot-1` é a primeira): nome e nível. O lugar de cada uma é sorteado. */
const BOT_BASES: Array<[string, number]> = [
  ['Toca do Gavião', 2],
  ['Paliçada do Zeca Brabo', 4],
  ['Reduto da Capoeira', 6],
  ['Forte Pedra Lascada', 9],
  ['Vila do Coronel Tibúrcio', 11],
  ['Fortim do Carcará', 14],
  ['Castelo do Barão Jurandir', 16],
  ['Cidadela da Serra Negra', 19],
  ['Fortaleza do Capitão Severino', 22],
  ['Trono do Rei Vermelho', 25],
  ['Arraial do Sargento Belmiro', 2],
  ['Vigia da Dona Jurema', 11],
  ['Curral do Compadre Tonho', 3],
  ['Torre da Capitã Bonança', 13],
  ['Sítio do Mestre Aurélio', 4],
  ['Engenho do Amâncio', 15],
  ['Bastião da Comandante Iracema', 5],
  ['Porteira do Chico Ferraz', 12],
  ['Mirante do Cabo Norberto', 6],
  ['Rancho da Tia Zulmira', 14],
  ['Casarão do Velho Bento', 2],
  ['Cruzeiro do Major Lisboa', 16],
  ['Forte do Araçá', 3],
  ['Alto da Potiguara', 17],
  ['Paiol do Juvenal', 4],
  ['Sentinela da Rosa', 19],
  ['Cercado do Mané Pitanga', 5],
  ['Bivaque da Dandara', 21],
  ['Chácara do Nhô Quim', 6],
  ['Casebre do Tião Lenhador', 18],
  ['Torreão da Marquesa Aurora', 3],
  ['Posto do Cabo Januário', 20],
  ['Reduto do Joca Peixoto', 23],
  ['Atalaia da Lia Andrade', 24],
  ['Fortaleza da Duquesa Jandira', 25],
  ['Cidadela do Imperador Ubirajara', 25],
  ['Arraial da Comadre Lurdes', 3],
  ['Porto do Capitão Graciliano', 8],
  ['Cercado da Dona Firmina', 12],
  ['Reduto do Velho Anacleto', 17],
  ['Forte da Sá Joaquina', 22],
  ['Vigia do Compadre Nivaldo', 4],
  ['Paliçada da Tereza Jatobá', 7],
  ['Engenho do Coronel Vespasiano', 10],
  ['Rancho do Tio Lindolfo', 13],
  ['Torre da Baronesa Quitéria', 15],
  ['Bastião do Sargento Valdomiro', 18],
  ['Casarão da Viúva Perpétua', 20],
  ['Toca do Zé Sabiá', 2],
  ['Sítio da Mestra Iolanda', 5],
  ['Paiol do Chico Tatu', 8],
  ['Mirante da Nair Buriti', 9],
  ['Curral do Bento Aroeira', 11],
  ['Fortim da Joana Cajá', 14],
  ['Atalaia do Cabo Ubaldo', 16],
  ['Porteira do Neco Sucupira', 19],
  ['Trincheira da Capitã Moema', 21],
  ['Cidadela do Duque Belarmino', 23],
  ['Fortaleza da Rainha Jaci', 24],
  ['Bastião do Almirante Tobias', 24],
];

/** Primeira tela ao abrir o Mundo, montada à mão em volta do Castelo. */
const STARTER_PLACES: Array<[PlaceKind, number, number, number]> = [
  // tipo, x, z, nível
  ['ruina', 6, 74, 1],
  ['roca', -104, -18, 1],
  ['garimpo', 112, 40, 1],
  ['anta', -62, 82, 1],
  ['queixada', 70, -66, 1],
  ['loboGuara', -96, -82, 2],
  ['acampamento', -150, 60, 2],
  ['onca', 66, 112, 3],
];

type MountainKey = 'montanha' | 'picoAzul' | 'falesia' | 'plato' | 'agulhas' | 'penedos' | 'morro';

/** Raio que cada formato ocupa, para nada nascer em cima. */
const MOUNTAIN_RADIUS: Record<MountainKey, number> = {
  montanha: 24,
  picoAzul: 24,
  falesia: 24,
  plato: 20,
  agulhas: 16,
  penedos: 9,
  morro: 15,
};

const ROCKY_MOUNTAINS: MountainKey[] = ['montanha', 'falesia', 'plato', 'agulhas', 'picoAzul'];
const RING_FRONT: MountainKey[] = ['falesia', 'plato', 'falesia', 'montanha', 'agulhas', 'falesia', 'picoAzul'];
const RING_BACK: MountainKey[] = ['montanha', 'picoAzul', 'falesia', 'picoAzul', 'montanha'];

const STARTER_MOUNTAINS: Array<[MountainKey, number, number, number]> = [
  ['falesia', -168, -36, 1.2],
  ['plato', 168, -56, 1.4],
  ['montanha', -30, -150, 1.5],
];

function randomKind(region: RegionId, r: number): PlaceKind {
  const table: Record<RegionId, PlaceKind[]> = {
    campo: ['anta', 'queixada', 'roca', 'garimpo', 'ruina', 'anta', 'queixada', 'acampamento'],
    serra: ['garimpo', 'garimpo', 'onca', 'ruina', 'acampamento', 'queixada'],
    mata: ['queixada', 'anta', 'onca', 'ruina', 'roca', 'acampamento'],
    cerrado: ['loboGuara', 'loboGuara', 'roca', 'anta', 'garimpo', 'onca'],
    chapada: ['loboGuara', 'acampamento', 'ruina', 'garimpo', 'onca', 'roca'],
  };
  const list = table[region];
  return list[Math.floor(r * list.length) % list.length];
}

function levelAt(x: number, z: number, kind: PlaceKind, r: number): number {
  const base = 1 + Math.floor(Math.hypot(x, z) / 170) + (r > 0.7 ? 1 : 0);
  const [min, max] =
    kind === 'anta' ? [1, 3] : kind === 'onca' ? [3, 6] : kind === 'loboGuara' ? [2, 5] : [1, 6];
  return Math.max(min, Math.min(max, base));
}

function buildGround(places: WorldPlace[], landmarks: PropInstance[]): ScenePartSpec[] {
  const b = new PartBuilder();
  // Uma peça do Roblox vai até 2048 studs: o chão é feito de ladrilhos
  const side = WORLD_GROUND_HALF * 2;
  const tiles = Math.ceil(side / 2000);
  const tile = side / tiles;
  for (let i = 0; i < tiles; i++) {
    for (let j = 0; j < tiles; j++) {
      const x = -WORLD_GROUND_HALF + tile * (i + 0.5);
      const z = -WORLD_GROUND_HALF + tile * (j + 0.5);
      b.box('ValleyFloorMundo', x, -1, z, tile, 2, tile, WORLD_GROUND_COLOR);
    }
  }
  // Manchas de chão são discos: o dono gosta dos círculos no terreno
  const spot = (x: number, z: number, d: number, top: number, color: RGB) =>
    b.box('ValleyFloorMancha', x, top - 0.05, z, d, 0.1, d, color, 'smoothPlastic', {
      shape: 'cylinder',
      canCollide: false,
    });
  const step = 104;
  const n = Math.floor((WORLD_GROUND_HALF - 110) / step);
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      // Fora dos campos as manchas cobrem tudo: pouco desvio, para não sobrar losango do chão claro
      const jitter = getRegion(i * step, j * step) === 'campo' ? 70 : 30;
      const x = i * step + (roll(i, j, 11) - 0.5) * jitter;
      const z = j * step + (roll(i, j, 12) - 0.5) * jitter;
      // Perto de uma divisa o disco pode ser da região vizinha, e menor: as duas se misturam
      const region = mixedRegion(x, z, roll(i, j, 17), roll(i, j, 19));
      const tones = GROUND_TONES[region];
      const inMeadow = region === 'campo';
      if (inMeadow && roll(i, j, 13) < 0.6) continue;
      const size = inMeadow ? 44 + roll(i, j, 14) * 44 : 164 + roll(i, j, 14) * 40;
      const d = region === getRegion(x, z) ? size : size * 0.6;
      // Nove alturas em grade 3×3: duas manchas que se cruzam nunca ficam no mesmo nível (não piscam)
      // (i + 8) mantém as alturas das manchas do miolo, as mesmas de antes
      const level = (v: number) => (((v + 8) % 3) + 3) % 3;
      const top = 0.03 + (level(i) * 3 + level(j)) * 0.01;
      // O tom muda por manchas grandes, não disco a disco
      const shade = field(x, z, 330, 16) + (roll(i, j, 16) - 0.5) * 0.45;
      spot(x, z, d, top, tones[shade < 0.6 ? 0 : 1]);
    }
  }
  // Variação de tom nos lugares abertos: grama mais clara nos campos, terra no cerrado e na chapada
  const toneStep = 118;
  const m = Math.floor((WORLD_HALF - 140) / toneStep);
  for (let i = -m; i <= m; i++) {
    for (let j = -m; j <= m; j++) {
      const x = i * toneStep + (roll(i, j, 111) - 0.5) * 60;
      const z = j * toneStep + (roll(i, j, 112) - 0.5) * 60;
      const region = getRegion(x, z);
      const color = TONE_PATCH[region];
      // Os remendos se juntam em alguns cantos e somem em outros
      if (!color || field(x, z, 380, 113) < 0.48 || roll(i, j, 113) < 0.3) continue;
      const d = 16 + roll(i, j, 114) * 18;
      spot(x, z, d, 0.115, color);
      spot(x + d * 0.55, z + d * 0.3, d * 0.55, 0.115, color);
    }
  }
  // Manchas por cima das das regiões, cada cor numa altura para não piscar:
  // escuro nas matas e ao pé das montanhas, oliva nas roças, médio em volta do Castelo
  // Um disco e um menor ao lado: o contorno fica irregular, sem parecer alvo
  const lobed = (x: number, z: number, d: number) => {
    const a = roll(Math.round(x), Math.round(z), 18) * Math.PI * 2;
    spot(x, z, d, 0.12, KPAL.grassForest);
    spot(x + Math.cos(a) * d * 0.4, z + Math.sin(a) * d * 0.4, d * 0.66, 0.12, KPAL.grassForest);
  };
  for (const m of landmarks) {
    const radius = MOUNTAIN_RADIUS[m.prefab as MountainKey];
    if (radius) lobed(m.x, m.z, radius * m.scale * 2 + 12);
  }
  // Roças e garimpos têm a mesma mancha oliva em volta
  for (const p of places) {
    if (p.kind !== 'roca' && p.kind !== 'garimpo') continue;
    spot(p.x, p.z, 52, 0.13, KPAL.grassFarm);
    spot(p.x + 17, p.z + 11, 30, 0.13, KPAL.grassFarm);
    spot(p.x - 19, p.z - 8, 26, 0.13, KPAL.grassFarm);
  }
  const city: Array<[number, number, number]> = [[0, 0, 108], [-44, 26, 56], [46, -18, 52], [8, 46, 48]];
  for (const [x, z, d] of city) spot(x, z, d, 0.14, KPAL.grassVillage);
  return b.parts;
}

/** Árvore, pedra e moita saem quando atravessam montanha, castelo, roça ou outro lugar. */
function clearOfSolids(props: PropInstance[], landmarks: PropInstance[], places: WorldPlace[]): PropInstance[] {
  const fixed = new SolidGrid(32);
  // O seu castelo conta no maior tamanho: ele cresce com o nível
  const solid = [...landmarks, ...places.map((place) => placeInstance(place, 25))];
  // Só confere peça por peça quem está perto de algum volume: longe deles não há o que atravessar
  const near = new KeepGrid();
  for (const instance of solid) {
    let radius = 0;
    for (const part of placePrefab(instance)) {
      fixed.add(toSolid(part));
      const [x, , z] = part.position;
      const span = Math.hypot(part.size[0], part.size[2]) / 2;
      radius = Math.max(radius, Math.hypot(x - instance.x, z - instance.z) + span);
    }
    near.push({ x: instance.x, z: instance.z, r: radius });
  }
  // A mancha de mata é bem mais larga que uma árvore, e a conta a trata como quadrado (os
  // cantos vão até 44): confere de mais longe
  return props.filter(
    (prop) =>
      near.isFree(prop.x, prop.z, isGroundPatch(prop.prefab) ? 46 : 16) ||
      !placePrefab(prop).some((part) => fixed.hit(toSolid(part)))
  );
}

export function buildWorldMap(): WorldMap {
  const places: WorldPlace[] = [{ id: 'cidade', kind: 'cidade', level: 1, x: 0, z: 0, yaw: 0 }];
  const landmarks: PropInstance[] = [];
  const props: PropInstance[] = [];
  const keep = new KeepGrid();
  keep.push({ x: 0, z: 0, r: CITY_RADIUS });

  const addPlace = (kind: PlaceKind, x: number, z: number, level: number) => {
    const i = places.length;
    const creature = kind === 'anta' || kind === 'queixada' || kind === 'loboGuara' || kind === 'onca';
    // Criaturas de lado para a câmera, para a silhueta aparecer
    const side = roll(i, 3, 21) < 0.5 ? -1 : 1;
    const yaw = creature ? side * (0.75 + roll(i, 4, 22) * 0.6) : (roll(i, 5, 23) - 0.5) * 0.5;
    places.push({ id: `lugar-${i}`, kind, level, x, z, yaw });
    keep.push({ x, z, r: PLACE_RADIUS });
  };

  for (const [kind, x, z, level] of STARTER_PLACES) addPlace(kind, x, z, level);

  // Montanhas: as da primeira tela, algumas no interior e o anel que fecha o mapa
  const addMountain = (prefab: MountainKey, x: number, z: number, scale: number) => {
    const yaw = (roll(Math.round(x), Math.round(z), 31) - 0.5) * 0.9;
    landmarks.push({ prefab, x, z, yaw, scale });
    keep.push({ x, z, r: MOUNTAIN_RADIUS[prefab] * scale });
  };
  for (const [prefab, x, z, s] of STARTER_MOUNTAINS) addMountain(prefab, x, z, s);

  // Pontos de base: reservados antes do resto, para montanha e lugar não nascerem em cima
  const reserved = new KeepGrid();
  const spots: Array<Array<[number, number]>> = [];
  const sectorW = (BASE_REACH * 2) / SECTOR_COLS;
  const sectorH = (BASE_REACH * 2) / SECTOR_ROWS;
  for (let sector = 0; sector < SECTOR_COLS * SECTOR_ROWS; sector++) {
    const x0 = -BASE_REACH + (sector % SECTOR_COLS) * sectorW;
    const z0 = -BASE_REACH + Math.floor(sector / SECTOR_COLS) * sectorH;
    const list: Array<[number, number]> = [];
    for (let attempt = 0; attempt < 200 && list.length < SPOTS_PER_SECTOR; attempt++) {
      const x = Math.round(x0 + BASE_INSET + roll(sector, attempt, 201) * (sectorW - 2 * BASE_INSET));
      const z = Math.round(z0 + BASE_INSET + roll(sector, attempt, 202) * (sectorH - 2 * BASE_INSET));
      if (!keep.isFree(x, z, SPOT_CLEAR) || list.some(([px, pz]) => Math.hypot(x - px, z - pz) < 70)) continue;
      list.push([x, z]);
    }
    for (const [x, z] of list) reserved.push({ x, z, r: SPOT_CLEAR });
    spots.push(list);
  }
  const free = (x: number, z: number, radius: number) =>
    keep.isFree(x, z, radius) && reserved.isFree(x, z, radius);

  // Montanhas do interior em serras e grupos, com vales abertos entre eles
  const peakStep = 170;
  const peaks = Math.ceil((WORLD_HALF - 100) / peakStep);
  for (let i = -peaks; i <= peaks; i++) {
    for (let j = -peaks; j <= peaks; j++) {
      const x = i * peakStep + (roll(i, j, 41) - 0.5) * 150;
      const z = j * peakStep + (roll(i, j, 42) - 0.5) * 150;
      if (Math.hypot(x, z) < 250 || Math.abs(x) > WORLD_HALF - 100 || Math.abs(z) > WORLD_HALF - 100) continue;
      const rocky = getRegion(x, z) === 'serra';
      const range = field(x, z, 620, 47);
      if (range < (rocky ? 0.52 : 0.62) || roll(i, j, 43) > 0.8) continue;
      const pick = roll(i, j, 44);
      const prefab: MountainKey = rocky
        ? ROCKY_MOUNTAINS[Math.floor(pick * ROCKY_MOUNTAINS.length)]
        : pick < 0.5
          ? 'morro'
          : pick < 0.75
            ? 'plato'
            : 'montanha';
      const scale = 0.9 + roll(i, j, 45) * 0.6 + Math.max(0, range - 0.68);
      if (free(x, z, 30 * scale)) addMountain(prefab, x, z, scale);
    }
  }

  // Borda: o anel avança e recua, com vãos e tamanhos diferentes
  const rim = WORLD_HALF + 100;
  for (let side = 0; side < 4; side++) {
    let step = 0;
    for (let t = -rim; t <= rim; t += 46 + roll(step, side, 50) * 30, step++) {
      const bulge = Math.max(0, field(t, side * 1000, 420, 48) - 0.5) * 220;
      for (let row = 0; row < 2; row++) {
        const out = WORLD_HALF - 24 + row * 96 + roll(step, side, 51 + row) * 40 - (row === 0 ? bulge : 0);
        const along = t + (roll(step, side, 53 + row) - 0.5) * 36;
        const x = side === 0 ? along : side === 1 ? along : side === 2 ? -out : out;
        const z = side === 0 ? -out : side === 1 ? out : along;
        const scale = 1.55 + roll(step, side, 55 + row) * 0.7 + row * 0.35;
        // Rodízio de formatos: vizinhas não saem iguais
        const ring = row === 0 ? RING_FRONT : RING_BACK;
        addMountain(ring[(step * 3 + side + row * 2) % ring.length], x, z, scale);
      }
      // Pedras soltas no pé do anel da frente
      if (roll(step, side, 56) < 0.5) {
        const out = WORLD_HALF - 58 + roll(step, side, 57) * 16 - bulge;
        const along = t + (roll(step, side, 58) - 0.5) * 40;
        const x = side === 0 ? along : side === 1 ? along : side === 2 ? -out : out;
        const z = side === 0 ? -out : side === 1 ? out : along;
        addMountain('penedos', x, z, 1.2 + roll(step, side, 59) * 0.9);
      }
    }
  }

  // Lugares do resto do mundo: no máximo um por célula, sem se encostar
  const cell = 130;
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      const x = Math.round(i * cell + (roll(i, j, 61) - 0.5) * 84);
      const z = Math.round(j * cell + (roll(i, j, 62) - 0.5) * 84);
      if (Math.hypot(x, z) < 190 || Math.abs(x) > 660 || Math.abs(z) > 660) continue;
      if (roll(i, j, 63) < 0.1) continue;
      if (!free(x, z, PLACE_RADIUS)) continue;
      const kind = randomKind(getRegion(x, z), roll(i, j, 64));
      addPlace(kind, x, z, levelAt(x, z, kind, roll(i, j, 65)));
    }
  }

  // Fora do miolo antigo: células maiores. Entram depois, para os ids já salvos não mudarem
  const outer = 320;
  const reach = Math.ceil((WORLD_HALF - 140) / outer);
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const x = Math.round(i * outer + (roll(i, j, 161) - 0.5) * 150);
      const z = Math.round(j * outer + (roll(i, j, 162) - 0.5) * 150);
      const far = Math.max(Math.abs(x), Math.abs(z));
      if (far < 760 || far > WORLD_HALF - 140) continue;
      if (roll(i, j, 163) < 0.1 || !free(x, z, PLACE_RADIUS)) continue;
      const kind = randomKind(getRegion(x, z), roll(i, j, 164));
      addPlace(kind, x, z, levelAt(x, z, kind, roll(i, j, 165)));
    }
  }

  // Todo setor tem roça e garimpo, para nenhuma base nascer longe de tudo
  for (let sector = 0; sector < SECTOR_COLS * SECTOR_ROWS; sector++) {
    const x0 = -BASE_REACH + (sector % SECTOR_COLS) * sectorW;
    const z0 = -BASE_REACH + Math.floor(sector / SECTOR_COLS) * sectorH;
    for (const kind of ['roca', 'garimpo'] as const) {
      const has = places.some(
        (p) => p.kind === kind && p.x >= x0 && p.x < x0 + sectorW && p.z >= z0 && p.z < z0 + sectorH
      );
      if (has) continue;
      for (let attempt = 0; attempt < 60; attempt++) {
        const seed = kind === 'roca' ? 203 : 205;
        const x = Math.round(x0 + 60 + roll(sector, attempt, seed) * (sectorW - 120));
        const z = Math.round(z0 + 60 + roll(sector, attempt, seed + 1) * (sectorH - 120));
        if (!free(x, z, PLACE_RADIUS)) continue;
        addPlace(kind, x, z, levelAt(x, z, kind, roll(sector, attempt, 207)));
        break;
      }
    }
  }

  // 12 pedaços de 2 × 3 setores: um jogador e cinco Bots em cada
  const groups: number[][] = [];
  for (let row = 0; row < SECTOR_ROWS; row += 3) {
    for (let col = 0; col < SECTOR_COLS; col += 2) {
      groups.push([0, 1, 2, 3, 4, 5].map((k) => (row + Math.floor(k / 2)) * SECTOR_COLS + col + (k % 2)));
    }
  }
  const byLevel = BOT_BASES.map(([, level], i) => ({ id: `bot-${i + 1}`, level, i })).sort(
    (a, b) => a.level - b.level || a.i - b.i
  );
  const tiers = [0, 1, 2, 3, 4].map((t) => byLevel.slice(t * WORLD_PLAYERS, (t + 1) * WORLD_PLAYERS).map((b) => b.id));

  // As posições aqui são as de um sorteio padrão: cada servidor refaz o seu
  const layout = drawBases({ spots, groups, tiers }, 1);
  BOT_BASES.forEach(([name, level], i) => {
    const id = `bot-${i + 1}`;
    const [x, z] = layout[id];
    // Cada base olha um pouco para um lado, sem virar as costas para a câmera
    const yaw = (i % 2 === 0 ? 1 : -1) * (0.22 + hash2(i, 7, 91) * 0.4);
    places.push({ id, kind: 'bot', name, level, x, z, yaw });
  });
  // A vaga de quem está olhando fica escondida: ali vai o próprio Castelo
  for (let i = 1; i <= WORLD_PLAYERS; i++) {
    const [x, z] = layout[`vaga-${i}`];
    places.push({ id: `vaga-${i}`, kind: 'vaga', level: 1, x, z, yaw: 0 });
  }

  // Vegetação e pedras: cada bloco do mapa usa um bloco pronto da sua região, girado, e
  // tira o que ficaria em cima de montanha, base, vaga ou lugar
  const tiles = buildTiles();
  const edge = Math.ceil((WORLD_HALF - 40) / WORLD_CHUNK);
  const limit = WORLD_HALF - 44;
  const candidates: Array<{ block: WorldBlock; prop: PropInstance; index: number }> = [];
  const blocks: WorldBlock[] = [];
  for (let cx = -edge; cx < edge; cx++) {
    for (let cz = -edge; cz < edge; cz++) {
      const mx = (cx + 0.5) * WORLD_CHUNK;
      const mz = (cz + 0.5) * WORLD_CHUNK;
      const region = mixedRegion(mx, mz, roll(cx, cz, 175), roll(cx, cz, 176));
      // Manchas grandes de mata fechada, de mato médio e de clareira
      const density = field(mx, mz, 420, 173) + (roll(cx, cz, 174) - 0.5) * 0.2;
      const [first, count] = density > 0.56 ? [0, 4] : density > 0.42 ? [4, 3] : [7, 5];
      const tile = REGION_IDS.indexOf(region) * WORLD_TILE_VARIANTS + first + Math.floor(roll(cx, cz, 171) * count);
      const block: WorldBlock = { cx, cz, tile, turn: Math.floor(roll(cx, cz, 172) * 8), removed: [] };
      blocks.push(block);
      expandBlock(tiles[tile], block).forEach((prop, index) => {
        const ground = isGroundPatch(prop.prefab);
        const out = ground ? WORLD_HALF - 120 : limit;
        if (
          Math.abs(prop.x) > out ||
          Math.abs(prop.z) > out ||
          (!ground && !keep.isFree(prop.x, prop.z, propRadius(prop.prefab)))
        ) {
          block.removed.push(index);
        } else {
          candidates.push({ block, prop, index });
        }
      });
    }
  }
  // As bases mudam de lugar a cada sorteio: o mato embaixo delas sai depois (clearAroundBases)
  const still = places.filter((p) => p.kind !== 'bot' && p.kind !== 'vaga');
  const clear = new Set(clearOfSolids(candidates.map((c) => c.prop), landmarks, still));
  for (const { block, prop, index } of candidates) {
    if (clear.has(prop)) props.push(prop);
    else block.removed.push(index);
  }
  for (const block of blocks) block.removed.sort((a, b) => a - b);

  return { ground: buildGround(places, landmarks), landmarks, props, places, tiles, blocks, spots, groups, tiers };
}

const REGION_IDS = Object.keys(WOODS) as RegionId[];

/** Espaço que o modelo pede em volta para não encostar em algo fixo. */
function propRadius(prefab: PrefabKey): number {
  if (prefab.startsWith('pinheiro_')) return 5;
  return prefab === 'pedrao' ? 7 : prefab === 'tronco' ? 4 : 2;
}

/** Um bloco pronto de uma região, com as posições a partir do centro do bloco. */
function buildTile(region: RegionId, variant: number): PropInstance[] {
  const wood = WOODS[region];
  const props: PropInstance[] = [];
  const keep = new KeepGrid();
  const sx = REGION_IDS.indexOf(region) * 101 + variant;
  const sz = variant * 53 + REGION_IDS.indexOf(region) * 7;
  const half = WORLD_CHUNK / 2;
  /** Margem para a árvore não entrar no bloco vizinho. */
  const inner = half - 3;

  const add = (prefab: PrefabKey, x: number, z: number, radius: number, seed: number, tree: boolean) => {
    if (Math.abs(x) > inner || Math.abs(z) > inner || !keep.isFree(x, z, radius)) return;
    const yaw = roll(Math.round(x * 7) + sx, Math.round(z * 7) + sz, seed) * Math.PI * 2;
    // Detalhes de chão um pouco maiores, para aparecerem na vista de cima
    const boost = prefab.startsWith('pinheiro_') || prefab === 'pedrao' ? 1 : 1.25;
    const scale = (0.85 + roll(Math.round(x * 7) + sx, Math.round(z * 7) + sz, seed + 1) * 0.35) * boost;
    props.push({
      prefab,
      x: Math.round(x * 10) / 10,
      z: Math.round(z * 10) / 10,
      yaw: Math.round(yaw * 10) / 10,
      scale: Math.round(scale * 20) / 20,
    });
    if (tree) keep.push({ x, z, r: 2.4 });
  };

  const pick = <T,>(list: readonly T[], r: number): T => list[Math.floor(r * list.length) % list.length];
  const pine = (shapeRoll: number, toneRoll: number): PineKey =>
    `pinheiro_${pick(wood.shapes, shapeRoll)}_${pick(wood.tones, toneRoll)}`;

  // Variantes 0–3 são mata fechada, 4–6 mato médio, 7–11 clareira (cada uma com a sua fartura)
  const groves = variant < 4 ? wood.groves : variant < 7 ? Math.max(1, Math.round(wood.groves * 0.6)) : variant % 2;
  const details = Math.round(wood.details * (variant < 4 ? 1 : variant < 7 ? 0.7 : 0.25 + roll(sx, sz, 156) * 0.45));
  /** Um ponto qualquer do bloco (sem grade). */
  const anywhere = (k: number, seed: number): [number, number] => [
    (roll(sx + k * 23, sz, seed) - 0.5) * WORLD_CHUNK,
    (roll(sx, sz + k * 23, seed + 1) - 0.5) * WORLD_CHUNK,
  ];

  // Bosques: um formato e um tom dominam cada um, com alguns diferentes no meio
  for (let g = 0; g < groves; g++) {
    const seed = 100 + g * 7;
    const gx = (roll(sx, sz, seed) - 0.5) * (WORLD_CHUNK - 24);
    const gz = (roll(sx, sz, seed + 1) - 0.5) * (WORLD_CHUNK - 24);
    const trees = wood.size + Math.floor(roll(sx, sz, seed + 2) * 5);
    const main = pine(roll(sx, sz, seed + 3), roll(sx, sz, seed + 4));
    // Cada bosque tem um tamanho, um achatamento e um rumo
    const reach = 15 + roll(sx, sz, seed + 8) * 22;
    const squash = 0.4 + roll(sx, sz, seed + 9) * 0.5;
    const turn = roll(sx, sz, seed + 10) * Math.PI;
    const first = props.length;
    for (let t = 0; t < trees; t++) {
      const a = roll(sx * 31 + t, sz, seed + 4) * Math.PI * 2;
      const rad = Math.sqrt(roll(sx, sz * 31 + t, seed + 5)) * reach;
      const u = Math.cos(a) * rad;
      const v = Math.sin(a) * rad * squash;
      const mixed = roll(sx * 7 + t, sz * 11 + g, 131);
      const prefab = mixed < 0.35 ? pine(roll(sx + t, sz, 132), roll(sx, sz + t, 133)) : main;
      add(
        prefab,
        gx + u * Math.cos(turn) - v * Math.sin(turn),
        gz + u * Math.sin(turn) + v * Math.cos(turn),
        4.5,
        seed + 6,
        true
      );
    }
    // Mancha escura embaixo da mata
    if (props.length - first >= 3) {
      props.push({
        prefab: roll(sx, sz, seed + 7) < 0.5 ? 'manchaMata' : 'manchaMataG',
        x: Math.round(gx * 10) / 10,
        z: Math.round(gz * 10) / 10,
        yaw: 0,
        scale: 1,
      });
    }
  }
  // Pinheiros soltos nos lugares abertos
  for (let k = 0; k < wood.lone; k++) {
    const [x, z] = anywhere(k, 141);
    add(pine(roll(sx, sz + k, 143), roll(sx + k, sz, 144)), x, z, 6, 145, true);
  }
  // Pedras, moitas, capim, flores, tocos e troncos: em montinhos, com um ou outro solto
  const heaps = 3 + Math.floor(roll(sx, sz, 150) * 3);
  for (let k = 0; k < details; k++) {
    const heap = k % heaps;
    const alone = roll(sx + k, sz * 3, 151) < 0.18;
    const [hx, hz] = anywhere(heap, 91);
    const a = roll(sx * 17 + k, sz, 152) * Math.PI * 2;
    const rad = Math.sqrt(roll(sx, sz * 17 + k, 153)) * 16;
    const [x, z] = alone ? anywhere(k, 155) : [hx + Math.cos(a) * rad, hz + Math.sin(a) * rad];
    const same = !alone && roll(sx + k, sz + k, 154) < 0.7;
    const prefab = pick(wood.ground, same ? roll(sx * 13 + heap, sz * 7, 83) : roll(sx * 13 + k, sz * 7, 83));
    add(prefab, x, z, prefab === 'pedrao' ? 7 : prefab === 'tronco' ? 4 : 2, 84, false);
  }
  return props;
}

function buildTiles(): PropInstance[][] {
  return REGION_IDS.flatMap((region) =>
    Array.from({ length: WORLD_TILE_VARIANTS }, (_, variant) => buildTile(region, variant))
  );
}

/** Põe um bloco pronto no lugar: a mesma conta roda no Roblox (worldLuau.ts). */
export function expandBlock(tile: PropInstance[], block: Pick<WorldBlock, 'cx' | 'cz' | 'turn'>): PropInstance[] {
  const ox = (block.cx + 0.5) * WORLD_CHUNK;
  const oz = (block.cz + 0.5) * WORLD_CHUNK;
  const mirror = block.turn >= 4;
  const quarters = block.turn % 4;
  return tile.map((p) => {
    let [x, z] = [mirror ? -p.x : p.x, p.z];
    for (let i = 0; i < quarters; i++) [x, z] = [z, -x];
    const yaw = (mirror ? -p.yaw : p.yaw) + (quarters * Math.PI) / 2;
    return { prefab: p.prefab, x: ox + x, z: oz + z, yaw, scale: p.scale };
  });
}

/**
 * Sorteia onde cada base fica: um jogador e cinco Bots (um de cada faixa de força) em cada
 * um dos 12 pedaços do mapa. No Roblox a mesma regra roda no servidor (gatherLuau.ts).
 */
export function drawBases(
  map: Pick<WorldMap, 'spots' | 'groups' | 'tiers'>,
  seed: number
): Record<string, [number, number]> {
  let n = 0;
  const next = () => roll(seed % 1_000_003, n++, 977);
  const shuffle = <T,>(list: readonly T[]): T[] => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const layout: Record<string, [number, number]> = {};
  const put = (id: string, sector: number) => {
    const list = map.spots[sector];
    layout[id] = list[Math.floor(next() * list.length)];
  };
  const tiers = map.tiers.map(shuffle);
  shuffle(map.groups).forEach((group, g) => {
    const sectors = shuffle(group);
    put(`vaga-${g + 1}`, sectors[0]);
    tiers.forEach((bots, t) => put(bots[g], sectors[t + 1]));
  });
  return layout;
}

/** Os lugares com as bases nas posições de um sorteio. */
export function applyBases(places: WorldPlace[], layout: Record<string, [number, number]>): WorldPlace[] {
  return places.map((p) => (layout[p.id] ? { ...p, x: layout[p.id][0], z: layout[p.id][1] } : p));
}

/** Tira o mato de baixo das bases (no Roblox, worldLuau.ts faz a mesma conta). */
export function clearAroundBases(props: PropInstance[], places: WorldPlace[]): PropInstance[] {
  const bases = new KeepGrid();
  for (const p of places) {
    if (p.kind === 'bot' || p.kind === 'vaga') bases.push({ x: p.x, z: p.z, r: BASE_CLEAR });
  }
  return props.filter((p) => bases.isFree(p.x, p.z, isGroundPatch(p.prefab) ? 31 : propRadius(p.prefab)));
}

let cached: WorldMap | null = null;

/** O mapa é sempre o mesmo: monta uma vez só. */
export function getWorldMap(): WorldMap {
  cached ??= buildWorldMap();
  return cached;
}
