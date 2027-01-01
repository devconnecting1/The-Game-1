/**
 * Pure decoupled definitions & balance rules for Kingshot-style cutaway interior buildings
 * (Cozinha Real + Abrigo 1–4) and the Centro da Vila overview panel.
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

/** Returns true for buildings that open a cutaway roof interior when selected. */
export function hasCutawayInterior(kind: BuildingKind): boolean {
  return kind === 'kitchen' || kind === 'cottage';
}

/** Returns true when a 3D/Roblox Part name belongs to the removable roof/chimney cutaway shell. */
export function isCutawayRoofPartName(kind: BuildingKind, partName: string): boolean {
  if (kind === 'kitchen') {
    return (
      partName.startsWith('KitRoof') ||
      partName.startsWith('KitChimney') ||
      partName.startsWith('KitChimCap') ||
      partName.startsWith('KitSmoke') ||
      partName.startsWith('KitAwning') ||
      partName.startsWith('KitLantern')
    );
  }
  if (kind === 'cottage') {
    return (
      partName.startsWith('CotRoof') ||
      partName.startsWith('CotChim') ||
      partName.startsWith('CotSmoke')
    );
  }
  return false;
}

/** Returns true when an Abrigo furniture part belongs to an optional item that stays hidden until built (lv > 0). */
export function isHiddenUnbuiltFurniturePart(
  kind: BuildingKind,
  partName: string,
  levels: Record<string, number>
): boolean {
  if (kind !== 'cottage') return false;
  if ((levels.suporte ?? 0) <= 0) {
    if (
      partName.startsWith('CotDisplay') ||
      partName.startsWith('CotShelf')
    ) {
      return true;
    }
  }
  if ((levels.armario ?? 0) <= 0) {
    if (
      partName.startsWith('CotChest') ||
      partName.startsWith('CotBucket') ||
      partName.startsWith('CotBroom')
    ) {
      return true;
    }
  }
  return false;
}

function fmtComma(num: number, decimals = 1): string {
  const fixed = num.toFixed(decimals);
  return fixed.replace(/\.0+$/, '').replace('.', ',');
}

export const INTERIOR_FURNITURE: Record<'kitchen' | 'cottage', FurnitureItemSpec[]> = {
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
};

export function getInteriorItems(kind: BuildingKind): FurnitureItemSpec[] {
  if (kind === 'kitchen') return INTERIOR_FURNITURE.kitchen;
  if (kind === 'cottage') return INTERIOR_FURNITURE.cottage;
  return [];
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
