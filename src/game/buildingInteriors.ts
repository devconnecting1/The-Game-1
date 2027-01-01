/**
 * Pure decoupled definitions & balance rules for Kingshot-style cutaway interior buildings
 * (Cozinha Real, Abrigo 1–4, Quartel e o Salão do Trono do Centro da Vila) and the
 * Centro da Vila overview panel.
 * Shared across Web UI, 3D cutaway rendering, unit tests, and Roblox Luau parity.
 */

import type { BuildingKind, PlotRuntimeState } from './kingdomState';

export interface FurnitureStatRow {
  kind: 'time' | 'attr' | 'prod' | 'cost';
  label: string;
  value: string;
  delta?: string;
}

export interface FurnitureItemSpec {
  id: string;
  name: string;
  description: string;
  startLevel: number;
  maxLevel: number;
  baseCostGold: number;
  costStepGold: number;
  hasWorkerBadge?: boolean;
  recommended?: boolean;
  /** Optional bonus added per level above 0 to kingdom economy/power. */
  goldPerMinPerLv: number;
  foodPerMinPerLv: number;
  powerPerLv: number;
  /** Vagas a mais por lote de treino a cada nível acima do inicial (só no Quartel). */
  capacityPerLv?: number;
  buildStatRows: (level: number, currentGold: number, nextCost: number) => FurnitureStatRow[];
}

export interface InteriorResident {
  id: string;
  name: string;
  role: string;
  station: string;
  status: string;
}

export interface KeepPerkSpec {
  id: string;
  name: string;
  unlockKeepLv: number;
  description: string;
}

export interface KeepOverviewStats {
  attack: number;
  defense: number;
  hp: number;
  perks: Array<KeepPerkSpec & { unlocked: boolean }>;
}

export type InteriorKind = 'kitchen' | 'cottage' | 'barracks' | 'keep';

/** Prefixos das peças que somem quando o prédio abre para mostrar o interior.
 *  O Roblox recebe esta mesma lista (kingshotLuau.ts). */
export const CUTAWAY_PART_PREFIXES: Record<InteriorKind, string[]> = {
  kitchen: ['KitRoof', 'KitChimney', 'KitChimCap', 'KitSmoke', 'KitAwning', 'KitLantern'],
  cottage: ['CotRoof', 'CotChim', 'CotSmoke'],
  // Quartel: sai tudo do 2º andar para cima e a fachada alta do térreo
  barracks: [
    'BarCornice',
    'BarBal',
    'BarF2',
    'BarTow',
    'BarMerlon',
    'BarPole',
    'BarFlag',
    'BarFinial',
    'BarBanner',
    'BarGate',
    'BarF1Win',
    'BarF1Front',
    // Cavalete e caixotes do pátio, que tampariam o salão
    'BarRack',
    'BarSword',
    'BarCrate',
  ],
  // Castelo: sai tudo acima das paredes do salão (terraço, torre, telhado, bandeira) e a
  // fachada alta. Ficam o piso, as paredes, a mureta da frente e os móveis
  keep: [
    'KeepRoof',
    'KeepDeck',
    'KeepMerlon',
    'KeepUpper',
    'KeepWin',
    'KeepPilaster',
    'KeepCornice',
    'KeepCrown',
    'KeepFinial',
    'KeepFlag',
    'KeepFront',
    'KeepDoor',
    'KeepBanner',
    'KeepSideSill',
  ],
};

/** Peças dos móveis opcionais, escondidas no corte enquanto o móvel não foi construído. */
export const OPTIONAL_FURNITURE_PARTS: Record<InteriorKind, Record<string, string[]>> = {
  kitchen: {},
  cottage: {
    suporte: ['CotDisplay', 'CotShelf'],
    armario: ['CotChest', 'CotBucket', 'CotBroom'],
  },
  barracks: {
    boneco: ['BarDummy'],
    mesa_comando: ['BarMesa'],
  },
  keep: {
    cofre: ['KeepVault'],
    banquete: ['KeepFeast'],
  },
};

/** Returns true for buildings that open a cutaway roof interior when selected. */
export function hasCutawayInterior(kind: BuildingKind): kind is InteriorKind {
  return kind === 'kitchen' || kind === 'cottage' || kind === 'barracks' || kind === 'keep';
}

/** Returns true when a 3D/Roblox Part name belongs to the removable roof/chimney cutaway shell. */
export function isCutawayRoofPartName(kind: BuildingKind, partName: string): boolean {
  if (!hasCutawayInterior(kind)) return false;
  return CUTAWAY_PART_PREFIXES[kind].some((prefix) => partName.startsWith(prefix));
}

/** Returns true when a furniture part belongs to an optional item that stays hidden until built (lv > 0). */
export function isHiddenUnbuiltFurniturePart(
  kind: BuildingKind,
  partName: string,
  levels: Record<string, number>
): boolean {
  if (!hasCutawayInterior(kind)) return false;
  return Object.entries(OPTIONAL_FURNITURE_PARTS[kind]).some(
    ([furnId, prefixes]) =>
      (levels[furnId] ?? 0) <= 0 && prefixes.some((prefix) => partName.startsWith(prefix))
  );
}

function fmtComma(num: number, decimals = 1): string {
  const fixed = num.toFixed(decimals);
  return fixed.replace(/\.0+$/, '').replace('.', ',');
}

/** Linhas do painel do Quartel: o que o móvel já dá e o que o próximo nível soma. */
function barracksStatRows(startLevel: number, capacityPerLv: number, powerPerLv: number) {
  return (level: number): FurnitureStatRow[] => {
    const gained = Math.max(0, level - startLevel);
    const next = level < 10;
    const rows: FurnitureStatRow[] = [];
    if (capacityPerLv > 0) {
      rows.push({
        kind: 'attr',
        label: 'Vagas no lote',
        value: `+${gained * capacityPerLv}`,
        delta: next ? `+${capacityPerLv}` : undefined,
      });
    }
    rows.push({
      kind: 'prod',
      label: 'Poder',
      value: `+${gained * powerPerLv}`,
      delta: next ? `+${powerPerLv}` : undefined,
    });
    return rows;
  };
}

/** Linhas do painel do Salão do Trono: o que o móvel já somou e o que o próximo nível dá. */
function keepStatRows(startLevel: number, gold: number, food: number, power: number) {
  return (level: number): FurnitureStatRow[] => {
    const gained = Math.max(0, level - startLevel);
    const next = level < 10;
    const row = (kind: FurnitureStatRow['kind'], label: string, per: number): FurnitureStatRow => ({
      kind,
      label,
      value: `+${gained * per}`,
      delta: next ? `+${per}` : undefined,
    });
    const rows: FurnitureStatRow[] = [];
    if (gold > 0) rows.push(row('cost', 'Ouro/min', gold));
    if (food > 0) rows.push(row('prod', 'Comida/min', food));
    rows.push(row('attr', 'Poder', power));
    return rows;
  };
}

export const INTERIOR_FURNITURE: Record<InteriorKind, FurnitureItemSpec[]> = {
  kitchen: [
    {
      id: 'forno',
      name: 'Forno',
      description: 'Um lugar para preparar e cozinhar comida.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 10,
      costStepGold: 12,
      hasWorkerBadge: true,
      recommended: true,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 4,
      powerPerLv: 35,
      buildStatRows: (lv, _gold, _cost) => {
        const curLv = Math.max(1, lv);
        const cookTime = Math.max(3.5, 8.0 - (curLv - 1) * 0.2);
        return [
          { kind: 'prod', label: 'Produção', value: String(curLv), delta: curLv < 10 ? '+1' : undefined },
          { kind: 'cost', label: 'Custo', value: `${50 + (curLv - 1) * 5}` },
          { kind: 'attr', label: 'Atributos', value: String(40 + (curLv - 1) * 4), delta: curLv < 10 ? '+4' : undefined },
          {
            kind: 'time',
            label: 'Tempo',
            value: `${fmtComma(cookTime)}s`,
            delta: curLv < 10 ? '-0,2s' : undefined,
          },
        ];
      },
    },
    {
      id: 'aparador',
      name: 'Aparador',
      description: 'Organiza os moradores para que fiquem em fila para receber comida.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 10,
      costStepGold: 10,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 2,
      powerPerLv: 25,
      buildStatRows: (lv) => {
        const curLv = Math.max(1, lv);
        const queueTime = Math.max(0.2, 0.8 - (curLv - 1) * 0.1);
        return [
          {
            kind: 'time',
            label: 'Tempo',
            value: `${fmtComma(queueTime)}s`,
            delta: curLv < 10 ? '-0,1s' : undefined,
          },
        ];
      },
    },
    {
      id: 'mesa',
      name: 'Mesa de Jantar',
      description: 'Cria um ambiente de alimentação eficiente, acelerando o horário das refeições.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 10,
      costStepGold: 12,
      goldPerMinPerLv: 1,
      foodPerMinPerLv: 2,
      powerPerLv: 30,
      buildStatRows: (lv) => {
        const curLv = Math.max(1, lv);
        const mealTime = Math.max(2.0, 6.5 - (curLv - 1) * 0.5);
        return [
          {
            kind: 'time',
            label: 'Tempo',
            value: `${fmtComma(mealTime)}s`,
            delta: curLv < 10 ? '-0,5s' : undefined,
          },
        ];
      },
    },
    {
      id: 'despensa',
      name: 'Despensa',
      description: 'Um armário para armazenar alimentos e mantê-los frescos.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 30,
      costStepGold: 18,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 3,
      powerPerLv: 40,
      buildStatRows: (lv) => {
        const curLv = Math.max(1, lv);
        const cap = 2.2 + (curLv - 1) * 0.2;
        return [
          {
            kind: 'attr',
            label: 'Atributos',
            value: fmtComma(cap),
            delta: curLv < 10 ? '+0,2' : undefined,
          },
        ];
      },
    },
  ],
  cottage: [
    {
      id: 'beliche',
      name: 'Beliche',
      description: 'Dormitório aconchegante para descanso dos moradores.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 15,
      costStepGold: 14,
      hasWorkerBadge: true,
      recommended: true,
      goldPerMinPerLv: 4,
      foodPerMinPerLv: 0,
      powerPerLv: 30,
      buildStatRows: (lv) => {
        const curLv = Math.max(1, lv);
        const rest = 15 + (curLv - 1) * 0.5;
        const goldVal = 4.2 + (curLv - 1) * 0.2;
        return [
          { kind: 'time', label: 'Tempo', value: `${Math.max(30, 60 - (curLv - 1) * 3)}s`, delta: curLv < 10 ? '-3s' : undefined },
          {
            kind: 'attr',
            label: 'Atributos',
            value: fmtComma(rest),
            delta: curLv < 10 ? '+0,5' : undefined,
          },
          {
            kind: 'prod',
            label: 'Produção',
            value: fmtComma(goldVal),
            delta: curLv < 10 ? '+0,2' : undefined,
          },
          { kind: 'cost', label: 'Moradores', value: `${2 + Math.floor((curLv - 1) / 3)}` },
        ];
      },
    },
    {
      id: 'mesa_abrigo',
      name: 'Mesa Comunitária',
      description: 'Espaço central para refeições e convivência dos moradores.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 12,
      costStepGold: 12,
      goldPerMinPerLv: 2,
      foodPerMinPerLv: 1,
      powerPerLv: 25,
      buildStatRows: (lv) => {
        const curLv = Math.max(1, lv);
        const conv = 6.0 + (curLv - 1) * 0.6;
        return [
          { kind: 'time', label: 'Tempo', value: `${fmtComma(Math.max(2.5, 6.0 - (curLv - 1) * 0.3))}s`, delta: curLv < 10 ? '-0,3s' : undefined },
          {
            kind: 'attr',
            label: 'Atributos',
            value: fmtComma(conv),
            delta: curLv < 10 ? '+0,6' : undefined,
          },
        ];
      },
    },
    {
      id: 'suporte',
      name: 'Suporte de exposição',
      description: 'Estante para provisões e utensílios. Também serve como banquinho.',
      startLevel: 0,
      maxLevel: 10,
      baseCostGold: 10,
      costStepGold: 12,
      recommended: true,
      goldPerMinPerLv: 2,
      foodPerMinPerLv: 0,
      powerPerLv: 25,
      buildStatRows: (lv) => {
        const built = lv > 0;
        const val = built ? 5 + (lv - 1) * 0.5 : 5;
        return [
          { kind: 'time', label: 'Tempo', value: '6s' },
          {
            kind: 'attr',
            label: 'Atributos',
            value: fmtComma(val),
            delta: built && lv < 10 ? '+0,5' : undefined,
          },
        ];
      },
    },
    {
      id: 'armario',
      name: 'Baú & Despensa',
      description: 'Guarda ferramentas, balde e reservas para manter o abrigo organizado.',
      startLevel: 0,
      maxLevel: 10,
      baseCostGold: 20,
      costStepGold: 16,
      goldPerMinPerLv: 3,
      foodPerMinPerLv: 1,
      powerPerLv: 35,
      buildStatRows: (lv) => {
        const built = lv > 0;
        const cap = built ? 10 + (lv - 1) * 2 : 10;
        return [
          { kind: 'prod', label: 'Reserva', value: `${cap}`, delta: built && lv < 10 ? '+2' : undefined },
          {
            kind: 'attr',
            label: 'Atributos',
            value: fmtComma(built ? 8 + (lv - 1) * 0.8 : 8),
            delta: built && lv < 10 ? '+0,8' : undefined,
          },
        ];
      },
    },
  ],
  barracks: [
    {
      id: 'beliche_tropa',
      name: 'Beliche da Tropa',
      description: 'Mais camas para a guarnição: cabem mais soldados em cada lote.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 30,
      costStepGold: 25,
      hasWorkerBadge: true,
      recommended: true,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 0,
      powerPerLv: 20,
      capacityPerLv: 3,
      buildStatRows: barracksStatRows(1, 3, 20),
    },
    {
      id: 'suporte_armas',
      name: 'Suporte de Armas',
      description: 'Lâminas e escudos em ordem aumentam o poder do reino.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 30,
      costStepGold: 25,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 0,
      powerPerLv: 60,
      buildStatRows: barracksStatRows(1, 0, 60),
    },
    {
      id: 'boneco',
      name: 'Boneco de Treino',
      description: 'Treino diário deixa a guarnição mais forte.',
      startLevel: 0,
      maxLevel: 10,
      baseCostGold: 25,
      costStepGold: 20,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 0,
      powerPerLv: 45,
      buildStatRows: barracksStatRows(0, 0, 45),
    },
    {
      id: 'mesa_comando',
      name: 'Mesa de Comando',
      description: 'Com o mapa na mesa, cada lote sai mais organizado e maior.',
      startLevel: 0,
      maxLevel: 10,
      baseCostGold: 40,
      costStepGold: 30,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 0,
      powerPerLv: 15,
      capacityPerLv: 2,
      buildStatRows: barracksStatRows(0, 2, 15),
    },
  ],
  keep: [
    {
      id: 'trono',
      name: 'Trono Real',
      description: 'Um trono à altura do reino impõe respeito e aumenta o poder.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 40,
      costStepGold: 35,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 0,
      powerPerLv: 80,
      buildStatRows: keepStatRows(1, 0, 0, 80),
    },
    {
      id: 'mesa_guerra',
      name: 'Mesa de Guerra',
      description: 'Com o mapa aberto, o conselho cuida melhor das rotas e da defesa.',
      startLevel: 1,
      maxLevel: 10,
      baseCostGold: 35,
      costStepGold: 30,
      goldPerMinPerLv: 2,
      foodPerMinPerLv: 0,
      powerPerLv: 40,
      buildStatRows: keepStatRows(1, 2, 0, 40),
    },
    {
      id: 'cofre',
      name: 'Cofre Real',
      description: 'Guarda os impostos com segurança e faz o ouro render mais.',
      startLevel: 0,
      maxLevel: 10,
      baseCostGold: 50,
      costStepGold: 40,
      hasWorkerBadge: true,
      recommended: true,
      goldPerMinPerLv: 6,
      foodPerMinPerLv: 0,
      powerPerLv: 20,
      buildStatRows: keepStatRows(0, 6, 0, 20),
    },
    {
      id: 'banquete',
      name: 'Mesa de Banquete',
      description: 'Banquetes organizados aproveitam melhor a comida do reino.',
      startLevel: 0,
      maxLevel: 10,
      baseCostGold: 35,
      costStepGold: 30,
      goldPerMinPerLv: 0,
      foodPerMinPerLv: 5,
      powerPerLv: 20,
      buildStatRows: keepStatRows(0, 0, 5, 20),
    },
  ],
};

export function getInteriorItems(kind: BuildingKind): FurnitureItemSpec[] {
  return hasCutawayInterior(kind) ? INTERIOR_FURNITURE[kind] : [];
}

/** Vagas a mais por lote de treino dadas pelos móveis do Quartel. */
export function getFurnitureCapacityBonus(
  rt?: Pick<PlotRuntimeState, 'furnitureLevels'>
): number {
  const levels = getEffectiveFurnitureLevels('barracks', rt);
  return INTERIOR_FURNITURE.barracks.reduce(
    (total, item) => total + (levels[item.id] - item.startLevel) * (item.capacityPerLv ?? 0),
    0
  );
}

export function getEffectiveFurnitureLevels(
  kind: BuildingKind,
  rt?: Pick<PlotRuntimeState, 'furnitureLevels'>
): Record<string, number> {
  const items = getInteriorItems(kind);
  const out: Record<string, number> = {};
  for (const item of items) {
    const saved = rt?.furnitureLevels?.[item.id];
    out[item.id] =
      typeof saved === 'number' && Number.isFinite(saved)
        ? Math.max(item.startLevel, Math.min(item.maxLevel, Math.floor(saved)))
        : item.startLevel;
  }
  return out;
}

/**
 * Matches Kingshot's visual completion bar:
 * - Cozinha Real (4/4 items at Lv 1) starts at 50%
 * - Abrigo (2/4 items at Lv 1) starts at 25%
 * Scales smoothly to 100% as items are constructed & upgraded.
 */
export function getInteriorCompletionPct(
  kind: BuildingKind,
  rt?: Pick<PlotRuntimeState, 'furnitureLevels'>
): number {
  const items = getInteriorItems(kind);
  if (items.length === 0) return 0;
  const levels = getEffectiveFurnitureLevels(kind, rt);
  const total = items.reduce((acc, it) => acc + levels[it.id], 0);
  // Both Cozinha (4/8 = 50%) and Abrigo (2/8 = 25%) scale smoothly to 100%
  return Math.min(100, Math.round((total / 8) * 100));
}

export function getFurnitureUpgradeCostGold(item: FurnitureItemSpec, currentLv: number): number {
  const clamped = Math.max(0, Math.floor(currentLv));
  if (clamped === 0) return item.baseCostGold;
  return item.baseCostGold + clamped * item.costStepGold;
}

export function getInteriorResidents(plotId: string, kind: BuildingKind): InteriorResident[] {
  if (kind === 'kitchen') {
    return [
      {
        id: `${plotId}-chef`,
        name: 'Alden',
        role: 'Cozinheiro',
        station: 'Forno',
        status: 'Preparando refeições',
      },
      {
        id: `${plotId}-helper`,
        name: 'Marta',
        role: 'Ajudante',
        station: 'Aparador',
        status: 'Organizando a fila',
      },
    ];
  }
  if (kind === 'cottage') {
    return [
      {
        id: `${plotId}-res1`,
        name: 'Bento',
        role: 'Morador',
        station: 'Beliche',
        status: 'Descansando no abrigo',
      },
      {
        id: `${plotId}-res2`,
        name: 'Lívia',
        role: 'Artesã',
        station: 'Mesa Comunitária',
        status: 'Organizando suprimentos',
      },
    ];
  }
  if (kind === 'barracks') {
    return [
      {
        id: `${plotId}-instrutor`,
        name: 'Sargento Nunes',
        role: 'Instrutor',
        station: 'Boneco de Treino',
        status: 'Treinando recrutas',
      },
      {
        id: `${plotId}-armeira`,
        name: 'Iara',
        role: 'Armeira',
        station: 'Suporte de Armas',
        status: 'Afiando as lâminas',
      },
    ];
  }
  if (kind === 'keep') {
    return [
      {
        id: `${plotId}-conselheira`,
        name: 'Helena',
        role: 'Conselheira',
        station: 'Mesa de Guerra',
        status: 'Planejando a defesa',
      },
      {
        id: `${plotId}-tesoureiro`,
        name: 'Otávio',
        role: 'Tesoureiro',
        station: 'Cofre Real',
        status: 'Contando os impostos',
      },
    ];
  }
  return [];
}

const KEEP_PERK_SPECS: KeepPerkSpec[] = [
  {
    id: 'arrows',
    name: 'Rajada de Flechas',
    unlockKeepLv: 1,
    description: 'Defesa automática contra invasores.',
  },
  {
    id: 'wall',
    name: 'Muralha Real',
    unlockKeepLv: 1,
    description: 'A muralha evolui junto com o Centro da Vila.',
  },
  {
    id: 'globais',
    name: 'Praça dos Líderes',
    unlockKeepLv: 5,
    description: 'Libera o Placar Global e do Servidor.',
  },
  {
    id: 'terreno',
    name: 'Área de Terreno',
    unlockKeepLv: 10,
    description: 'Libera 6 lotes externos personalizáveis.',
  },
];

export function getKeepOverviewStats(keepLevel: number): KeepOverviewStats {
  const lv = Math.max(1, Math.min(25, Math.floor(keepLevel)));
  return {
    attack: 20 + (lv - 1) * 14,
    defense: 50 + (lv - 1) * 28,
    hp: 800 + (lv - 1) * 240,
    perks: KEEP_PERK_SPECS.map((p) => ({
      ...p,
      unlocked: lv >= p.unlockKeepLv,
    })),
  };
}
