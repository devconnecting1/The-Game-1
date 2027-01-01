/**
 * Pure decoupled game state & balance rules for the Kingshot-style kingdom builder
 * and tower-defense game (shared by Web preview + unit tests + Roblox Luau design).
 */

import {
  DEFAULT_MAX_BUILDERS,
  formatCountdownClock,
  formatDurationCompact,
  getConstructionDurationSeconds,
} from './constructionTimers';
import {
  getEffectiveFurnitureLevels,
  getFurnitureUpgradeCostGold,
  getFurnitureCapacityBonus,
  getInteriorItems,
  hasCutawayInterior,
} from './buildingInteriors';
import { finishGathering, sanitizeGathering, type GatherMarch } from './gathering';

export type KingdomStage = 'starter' | 'expanded';

export type BuildingKind =
  | 'keep'
  | 'kitchen'
  | 'cottage'
  | 'windmill'
  | 'greathall'
  | 'sawmill'
  | 'smelter'
  | 'barracks'
  | 'tower'
  | 'leaderboard'
  | 'alliance';

export type TowerType = 'arrow' | 'ballista' | 'cannon';

export type ResourceBuildingKind = 'windmill' | 'sawmill' | 'smelter';

export type ViewZone = 'base' | 'terreno' | 'globais';

export type TroopType = 'archer' | 'shield' | 'knight';

export interface ResourceBuildingSpec {
  kind: ResourceBuildingKind;
  name: string;
  role: string;
  cost: { gold: number; food: number };
  baseProduction: { food: number; gold: number; popCap: number; power: number };
}

export const RESOURCE_PLOT_SPECS: Record<ResourceBuildingKind, ResourceBuildingSpec> = {
  windmill: {
    kind: 'windmill',
    name: 'Moinho de Trigo',
    role: 'Fazenda que expande lavouras e silos a cada 5 níveis',
    cost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
  },
  sawmill: {
    kind: 'sawmill',
    name: 'Serraria da Floresta',
    role: 'Pátio madeireiro que amplia toras e tábuas a cada 5 níveis',
    cost: { gold: 280, food: 60 },
    baseProduction: { food: 0, gold: 78, popCap: 2, power: 460 },
  },
  smelter: {
    kind: 'smelter',
    name: 'Fundição Real',
    role: 'Forja que expande fornalhas e lingotes a cada 5 níveis',
    cost: { gold: 360, food: 80 },
    baseProduction: { food: 0, gold: 92, popCap: 2, power: 680 },
  },
};

export interface TroopSpec {
  type: TroopType;
  name: string;
  cost: { gold: number; food: number };
  power: number;
  dps: number;
}

export const TROOP_SPECS: Record<TroopType, TroopSpec> = {
  archer: {
    type: 'archer',
    name: 'Arqueiro',
    cost: { gold: 60, food: 25 },
    power: 90,
    dps: 10,
  },
  shield: {
    type: 'shield',
    name: 'Escudeiro',
    cost: { gold: 90, food: 35 },
    power: 140,
    dps: 14,
  },
  knight: {
    type: 'knight',
    name: 'Cavaleiro',
    cost: { gold: 160, food: 60 },
    power: 260,
    dps: 26,
  },
};

export const MAX_BUILDING_LEVEL = 25;

export const TERRENO_UNLOCK_KEEP_LEVEL = 10;
export const GLOBAL_AREA_UNLOCK_KEEP_LEVEL = 5;
export const ALLIANCE_UNLOCK_KEEP_LEVEL = 10;
/** Mapa do Mundo: abaixo deste nível do Castelo o botão fica trancado, na web e no Roblox. */
export const WORLD_UNLOCK_KEEP_LEVEL = 5;

/** Automatic passive resource generation period (1 cycle = 60 seconds). */
export const INCOME_INTERVAL_SECONDS = 60;
/** Maximum offline/AFK progression window (12 hours = 43,200 seconds). */
export const MAX_AFK_SECONDS = 12 * 3600;

/** Returns true when the outer "Terreno" district (6 customizable resource plots) is unlocked. */
export function isTerrenoUnlocked(state: KingdomState): boolean {
  return (state.plots.centro?.level ?? 1) >= TERRENO_UNLOCK_KEEP_LEVEL;
}

/** Returns true when the "Globais" district (Leaderboards) is unlocked (Keep Lv 5). */
export function isGlobaisUnlocked(state: KingdomState): boolean {
  return (state.plots.centro?.level ?? 1) >= GLOBAL_AREA_UNLOCK_KEEP_LEVEL;
}

/** Returns true when the Alliance Hall ("Aliança") is unlocked (Keep Lv 10). */
export function isAllianceUnlocked(state: KingdomState): boolean {
  return (state.plots.centro?.level ?? 1) >= ALLIANCE_UNLOCK_KEEP_LEVEL;
}

export function isWorldUnlocked(state: KingdomState): boolean {
  return (state.plots.centro?.level ?? 1) >= WORLD_UNLOCK_KEEP_LEVEL;
}

/** Maps level 0 -> 0 (empty), 1..4 -> 1, 5..9 -> 2, 10..14 -> 3, 15..19 -> 4, 20..25 -> 5. */
export function getVisualTier(level: number): number {
  if (level <= 0) return 0;
  if (level < 5) return 1;
  if (level < 10) return 2;
  if (level < 15) return 3;
  if (level < 20) return 4;
  return 5;
}

export interface PlotDefinition {
  id: string;
  label: string;
  kind: BuildingKind;
  x: number;
  z: number;
  yaw?: number;
  zone?: ViewZone;
  customizableResource?: boolean;
  description: string;
  buildCost: { gold: number; food: number };
  baseProduction: { food: number; gold: number; popCap: number; power: number };
  maxLevel: number;
}

export interface TowerSpec {
  type: TowerType;
  name: string;
  role: string;
  cost: { gold: number; food: number };
  dps: number;
  range: number;
  fireRate: string;
  power: number;
}

export const TOWER_SPECS: Record<TowerType, TowerSpec> = {
  arrow: {
    type: 'arrow',
    name: 'Torre de Flecha',
    role: 'Disparos rápidos contra grupos leves',
    cost: { gold: 120, food: 40 },
    dps: 24,
    range: 42,
    fireRate: 'Rápida',
    power: 180,
  },
  ballista: {
    type: 'ballista',
    name: 'Torre da Besta',
    role: 'Virotes pesados perfurantes de longo alcance',
    cost: { gold: 220, food: 60 },
    dps: 46,
    range: 56,
    fireRate: 'Média',
    power: 340,
  },
  cannon: {
    type: 'cannon',
    name: 'Torre de Canhão',
    role: 'Explosão em área contra hordas blindadas',
    cost: { gold: 380, food: 100 },
    dps: 72,
    range: 48,
    fireRate: 'Pesada',
    power: 560,
  },
};

/**
 * `yaw` é para onde a frente de cada construção olha, em radianos (0 = sul, de frente para a
 * câmera; positivo gira para leste). Cada uma olha para a rua que a serve, nunca todas para o
 * mesmo lado. O mesmo número fica em `PLOT_DEFS` no Luau.
 */
export const PLOT_DEFINITIONS: PlotDefinition[] = [
  {
    id: 'centro',
    label: 'Centro da Vila',
    kind: 'keep',
    x: 0,
    z: 0,
    description: 'Núcleo do reino. Libera novos edifícios e a muralha fortificada.',
    buildCost: { gold: 0, food: 0 },
    baseProduction: { food: 12, gold: 45, popCap: 10, power: 900 },
    maxLevel: 25,
  },
  {
    id: 'cozinha',
    label: 'Cozinha Real',
    kind: 'kitchen',
    x: -36,
    z: -19,
    yaw: 0.42,
    description: 'Alimenta os moradores e mantém a vila crescendo.',
    buildCost: { gold: 140, food: 0 },
    baseProduction: { food: 38, gold: 10, popCap: 4, power: 260 },
    maxLevel: 25,
  },
  {
    id: 'casa1',
    label: 'Abrigo 1',
    kind: 'cottage',
    x: 10,
    z: -38,
    yaw: -0.5,
    description: 'Abrigo dos moradores com beliche e espaço para mobília.',
    buildCost: { gold: 100, food: 30 },
    baseProduction: { food: 0, gold: 18, popCap: 8, power: 190 },
    maxLevel: 25,
  },
  {
    id: 'casa2',
    label: 'Abrigo 2',
    kind: 'cottage',
    x: 40,
    z: -22,
    yaw: -0.38,
    description: 'Abrigo acolhedor próximo à praça central.',
    buildCost: { gold: 100, food: 30 },
    baseProduction: { food: 0, gold: 18, popCap: 8, power: 190 },
    maxLevel: 25,
  },
  {
    id: 'moinho',
    label: 'Moinho de Trigo',
    kind: 'windmill',
    x: -56,
    z: -62,
    yaw: 0.55,
    description: 'Grande fazenda de trigo que expande lavouras e silos a cada 5 níveis.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  {
    id: 'salao',
    label: 'Salão Real',
    kind: 'greathall',
    x: 0,
    z: -68,
    yaw: 0,
    description: 'Ponto de encontro dos heróis e centro de comando do norte.',
    buildCost: { gold: 320, food: 80 },
    baseProduction: { food: 10, gold: 45, popCap: 6, power: 780 },
    maxLevel: 25,
  },
  {
    id: 'serraria',
    label: 'Serraria da Floresta',
    kind: 'sawmill',
    x: 54,
    z: -66,
    yaw: -0.45,
    description: 'Serraria que amplia pátio de toras, tábuas e guindaste a cada 5 níveis.',
    buildCost: { gold: 280, food: 60 },
    baseProduction: { food: 0, gold: 78, popCap: 2, power: 460 },
    maxLevel: 25,
  },
  {
    id: 'fundicao',
    label: 'Fundição Real',
    kind: 'smelter',
    x: 80,
    z: -30,
    yaw: -0.55,
    description: 'Forja aço e expande fornalhas, minério e lingotes a cada 5 níveis.',
    buildCost: { gold: 360, food: 80 },
    baseProduction: { food: 0, gold: 92, popCap: 2, power: 680 },
    maxLevel: 25,
  },
  {
    id: 'quartel',
    label: 'Quartel',
    kind: 'barracks',
    x: -68,
    z: -20,
    yaw: 0.5,
    description: 'Treina soldados reais para proteger os portões.',
    buildCost: { gold: 260, food: 90 },
    baseProduction: { food: 0, gold: 20, popCap: 4, power: 820 },
    maxLevel: 25,
  },
  {
    id: 'casa3',
    label: 'Abrigo 3',
    kind: 'cottage',
    x: -66,
    z: 22,
    yaw: 0.95,
    description: 'Abrigo residencial no setor oeste do vale.',
    buildCost: { gold: 130, food: 40 },
    baseProduction: { food: 0, gold: 24, popCap: 8, power: 220 },
    maxLevel: 25,
  },
  {
    id: 'casa4',
    label: 'Abrigo 4',
    kind: 'cottage',
    x: -40,
    z: 52,
    yaw: 1.85,
    description: 'Abrigo sul próximo aos bastiões de defesa.',
    buildCost: { gold: 130, food: 40 },
    baseProduction: { food: 0, gold: 24, popCap: 8, power: 220 },
    maxLevel: 25,
  },
  {
    id: 'torre1',
    label: 'Torre Sul',
    kind: 'tower',
    x: 6,
    z: 54,
    yaw: 0.2,
    description: 'Vigia a estrada sul contra invasores.',
    buildCost: { gold: 120, food: 40 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 180 },
    maxLevel: 25,
  },
  {
    id: 'torre2',
    label: 'Torre Oeste',
    kind: 'tower',
    x: -32,
    z: 22,
    yaw: -0.7,
    description: 'Escolha entre Torre de Flecha, Besta ou Canhão.',
    buildCost: { gold: 120, food: 40 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 180 },
    maxLevel: 25,
  },
  {
    id: 'torre3',
    label: 'Torre Leste',
    kind: 'tower',
    x: 42.8,
    z: 28,
    yaw: 0.08,
    description: 'Defende o flanco leste junto à muralha.',
    buildCost: { gold: 120, food: 40 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 180 },
    maxLevel: 25,
  },
  {
    id: 'torre4',
    label: 'Torre Noroeste',
    kind: 'tower',
    x: -28,
    z: -68,
    yaw: -0.9,
    description: 'Protege a retaguarda noroeste do castelo e o Salão Real.',
    buildCost: { gold: 120, food: 40 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 180 },
    maxLevel: 25,
  },
  {
    id: 'torre5',
    label: 'Torre Nordeste',
    kind: 'tower',
    x: 28,
    z: -68,
    yaw: 0.9,
    description: 'Protege a retaguarda nordeste do castelo e o Salão Real.',
    buildCost: { gold: 120, food: 40 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 180 },
    maxLevel: 25,
  },
  // === 6 OUTER RESOURCE PLOTS ("Terreno") OUTSIDE THE FRONTIER WALL ===
  {
    id: 'terreno1',
    label: 'Lote Oeste I',
    kind: 'windmill',
    x: 2,
    z: 118,
    yaw: 0.14,
    zone: 'terreno',
    customizableResource: true,
    description: 'Terreno externo: escolha Moinho de Trigo, Serraria ou Fundição.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  {
    id: 'terreno2',
    label: 'Lote Oeste II',
    kind: 'smelter',
    x: 26,
    z: 118,
    yaw: -0.1,
    zone: 'terreno',
    customizableResource: true,
    description: 'Terreno externo: escolha Moinho de Trigo, Serraria ou Fundição.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  {
    id: 'terreno3',
    label: 'Lote Sul Oeste',
    kind: 'sawmill',
    x: 14,
    z: 148,
    yaw: 3.02,
    zone: 'terreno',
    customizableResource: true,
    description: 'Terreno externo: escolha Moinho de Trigo, Serraria ou Fundição.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  {
    id: 'terreno4',
    label: 'Lote Leste I',
    kind: 'sawmill',
    x: 82,
    z: 118,
    yaw: 0.08,
    zone: 'terreno',
    customizableResource: true,
    description: 'Terreno externo: escolha Moinho de Trigo, Serraria ou Fundição.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  {
    id: 'terreno5',
    label: 'Lote Leste II',
    kind: 'windmill',
    x: 106,
    z: 118,
    yaw: -0.16,
    zone: 'terreno',
    customizableResource: true,
    description: 'Terreno externo: escolha Moinho de Trigo, Serraria ou Fundição.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  {
    id: 'terreno6',
    label: 'Lote Sul Leste',
    kind: 'smelter',
    x: 94,
    z: 148,
    yaw: 3.28,
    zone: 'terreno',
    customizableResource: true,
    description: 'Terreno externo: escolha Moinho de Trigo, Serraria ou Fundição.',
    buildCost: { gold: 240, food: 40 },
    baseProduction: { food: 65, gold: 15, popCap: 2, power: 420 },
    maxLevel: 25,
  },
  // === 2 GLOBAL LANDMARKS ("Globais") WEST OF TERRENO ===
  {
    id: 'placar',
    label: 'Praça dos Líderes',
    kind: 'leaderboard',
    x: -96,
    z: 118,
    yaw: 0.14,
    zone: 'globais',
    description: 'Classificação global dos reinos por Poder, Castelo e Ouro. Sua estrela dourada brilha à noite (Castelo Nv 5).',
    buildCost: { gold: 0, food: 0 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 0 },
    maxLevel: 25,
  },
  {
    id: 'alianca',
    label: 'Sede da Aliança',
    kind: 'alliance',
    x: -54,
    z: 118,
    yaw: -0.12,
    zone: 'globais',
    description: 'Salão de 2 andares com conselho e cofre/depósito anexo para doações e bônus coletivos (Castelo Nv 10).',
    buildCost: { gold: 0, food: 0 },
    baseProduction: { food: 0, gold: 0, popCap: 0, power: 0 },
    maxLevel: 25,
  },
];

export interface PlotConstructionState {
  targetLevel: number;
  startedAt: number; // unix epoch ms
  endsAt: number; // unix epoch ms
  durationSeconds: number;
  costGold: number;
  costFood: number;
  pendingTowerType?: TowerType;
  pendingResourceKind?: ResourceBuildingKind;
}

export interface PlotRuntimeState {
  level: number; // 0 = staked construction plot, 1..25 = built & upgraded (5 visual tiers)
  towerType?: TowerType;
  resourceKind?: ResourceBuildingKind;
  construction?: PlotConstructionState;
  /** Interior furniture upgrade levels for cutaway buildings (Cozinha Real, Abrigo 1–4 e Quartel). */
  furnitureLevels?: Record<string, number>;
}

export interface AllianceState {
  name: string;
  tag: string;
  level: number;
  exp: number;
  expNeeded: number;
  members: number;
}

export interface KingdomState {
  stage: KingdomStage;
  gold: number;
  food: number;
  keepHp: number;
  maxKeepHp: number;
  wallBuilt: boolean;
  wallLevel: number;
  troops: Record<TroopType, number>;
  plots: Record<string, PlotRuntimeState>;
  alliance: AllianceState | null;
  /** Concurrent builder slots (default 1; ready for future 2-builder Gamepass). */
  maxBuilders?: number;
  /** Fractional carry for smooth per-second automatic income without rounding loss. */
  incomeCarryGold?: number;
  incomeCarryFood?: number;
  /** Equipes de coleta fora do reino (Mapa do Mundo). */
  marches?: GatherMarch[];
  /** Lugares já coletados e até quando descansam (ms). */
  restingNodes?: Record<string, number>;
  /** Quem você atacou: id da base -> até quando continua inimigo (ms). */
  rivals?: Record<string, number>;
  lastLog: string;
}

export interface KingdomTotals {
  foodPerTick: number;
  goldPerTick: number;
  populationCap: number;
  population: number;
  power: number;
  defenseDps: number;
  builtCount: number;
  towerCount: number;
}

export function getPlotDef(plotId: string): PlotDefinition | undefined {
  return PLOT_DEFINITIONS.find((p) => p.id === plotId);
}

export function createInitialKingdomState(stage: KingdomStage = 'starter'): KingdomState {
  if (stage === 'expanded') {
    return {
      stage: 'expanded',
      gold: 213760,
      food: 1386,
      keepHp: 100,
      maxKeepHp: 100,
      wallBuilt: true,
      wallLevel: 22,
      troops: { archer: 8, shield: 6, knight: 4 },
      plots: {
        centro: { level: 22 },
        cozinha: { level: 16 },
        casa1: { level: 15 },
        casa2: { level: 15 },
        moinho: { level: 12 },
        salao: { level: 20 },
        serraria: { level: 12 },
        fundicao: { level: 18 },
        quartel: { level: 18 },
        casa3: { level: 10 },
        casa4: { level: 10 },
        torre1: { level: 20, towerType: 'cannon' },
        torre2: { level: 15, towerType: 'ballista' },
        torre3: { level: 10, towerType: 'arrow' },
        torre4: { level: 15, towerType: 'ballista' },
        torre5: { level: 12, towerType: 'arrow' },
        terreno1: { level: 12, resourceKind: 'windmill' },
        terreno2: { level: 10, resourceKind: 'smelter' },
        terreno3: { level: 0 },
        terreno4: { level: 12, resourceKind: 'sawmill' },
        terreno5: { level: 0 },
        terreno6: { level: 0 },
        placar: { level: 1 },
        alianca: { level: 1 },
      },
      alliance: null,
      lastLog: 'Reino fortificado no Estágio 5: Castelo, Muralha, Torres, Terreno e Globais ativos.',
    };
  }

  return {
    stage: 'starter',
    gold: 900,
    food: 240,
    keepHp: 100,
    maxKeepHp: 100,
    wallBuilt: false,
    wallLevel: 1,
    troops: { archer: 2, shield: 1, knight: 0 },
    plots: {
      centro: { level: 1 },
      cozinha: { level: 1 },
      casa1: { level: 1 },
      casa2: { level: 1 },
      moinho: { level: 0 },
      salao: { level: 0 },
      serraria: { level: 0 },
      fundicao: { level: 0 },
      quartel: { level: 0 },
      casa3: { level: 0 },
      casa4: { level: 0 },
      torre1: { level: 1, towerType: 'arrow' },
      torre2: { level: 0 },
      torre3: { level: 0 },
      torre4: { level: 0 },
      torre5: { level: 0 },
      terreno1: { level: 0 },
      terreno2: { level: 0 },
      terreno3: { level: 0 },
      terreno4: { level: 0 },
      terreno5: { level: 0 },
      terreno6: { level: 0 },
      placar: { level: 1 },
      alianca: { level: 0 },
    },
    alliance: null,
    lastLog: 'Clique em um terreno demarcado para construir ou evoluir até o Nível 25.',
  };
}

export function getEffectivePlotKind(def: PlotDefinition, rt?: PlotRuntimeState): BuildingKind {
  if (def.customizableResource && rt?.resourceKind) return rt.resourceKind;
  return def.kind;
}

export function getEffectiveBuildCost(
  def: PlotDefinition,
  rt?: PlotRuntimeState
): { gold: number; food: number } {
  if (def.customizableResource && rt?.resourceKind) {
    return RESOURCE_PLOT_SPECS[rt.resourceKind].cost;
  }
  return def.buildCost;
}

export function getEffectiveBaseProduction(def: PlotDefinition, rt?: PlotRuntimeState) {
  if (def.customizableResource && rt?.resourceKind) {
    return RESOURCE_PLOT_SPECS[rt.resourceKind].baseProduction;
  }
  return def.baseProduction;
}

export function getUpgradeCost(
  def: PlotDefinition,
  currentLevel: number,
  rt?: PlotRuntimeState
): { gold: number; food: number } {
  const lv = Math.max(0, currentLevel);
  const mult = 1 + lv * 0.28 + Math.pow(lv, 1.25) * 0.06;
  if (def.kind === 'keep') {
    return {
      gold: Math.round(220 * mult),
      food: Math.round(75 * mult),
    };
  }
  const base = getEffectiveBuildCost(def, rt);
  return {
    gold: Math.round((base.gold || 120) * mult),
    food: Math.round((base.food || 40) * mult),
  };
}

/** Calculates total gold + food invested in a built tower (initial build + all upgrades). */
export function getTowerTotalInvested(
  def: PlotDefinition,
  towerType: TowerType,
  level: number
): { gold: number; food: number } {
  if (def.kind !== 'tower' || level <= 0) return { gold: 0, food: 0 };
  const base = TOWER_SPECS[towerType].cost;
  let gold = base.gold;
  let food = base.food;
  for (let lv = 1; lv < level; lv++) {
    const step = getUpgradeCost(def, lv);
    gold += step.gold;
    food += step.food;
  }
  return { gold, food };
}

/** Returns exact 50% sell refund for built defense towers only. */
export function getTowerSellRefund(
  def: PlotDefinition,
  rt?: PlotRuntimeState
): { gold: number; food: number } {
  if (def.kind !== 'tower' || !rt || rt.level <= 0 || !rt.towerType) {
    return { gold: 0, food: 0 };
  }
  const invested = getTowerTotalInvested(def, rt.towerType, rt.level);
  return {
    gold: Math.floor(invested.gold * 0.5),
    food: Math.floor(invested.food * 0.5),
  };
}

/** Returns the effective resource building kind for core Base resource plots. */
function isCoreResourceKind(kind: PlotDefinition['kind']): kind is ResourceBuildingKind {
  return kind === 'windmill' || kind === 'sawmill' || kind === 'smelter';
}

/**
 * Returns a human-readable lock reason when a built resource building in the "Base" area
 * is protected from being sold (Moinho de Trigo, Serraria da Floresta, Fundição Real).
 * Outer "Terreno" customizable plots remain freely sellable for 50% refund.
 */
export function getPlotSellLockReason(state: KingdomState, plotId: string): string | null {
  const def = getPlotDef(plotId);
  const rt = def ? state.plots[plotId] : undefined;
  if (!def || !rt || rt.level <= 0) return null;

  const zone = def.zone ?? 'base';
  if (zone === 'base' && !def.customizableResource && isCoreResourceKind(def.kind)) {
    return 'Venda bloqueada · Construção essencial de recursos (garante renda contínua).';
  }
  return null;
}

/** True for built defense towers and built customizable outer Terreno resource buildings. */
export function isSellablePlot(def: PlotDefinition, rt?: PlotRuntimeState): boolean {
  if (!rt || rt.level <= 0) return false;
  if (def.kind === 'tower') return Boolean(rt.towerType);
  if (def.customizableResource) return Boolean(rt.resourceKind);
  return false;
}

/** Calculates total gold + food invested in a sellable plot (build cost + all upgrades). */
export function getPlotTotalInvested(
  def: PlotDefinition,
  rt?: PlotRuntimeState
): { gold: number; food: number } {
  if (!isSellablePlot(def, rt) || !rt) return { gold: 0, food: 0 };
  if (def.kind === 'tower' && rt.towerType) {
    return getTowerTotalInvested(def, rt.towerType, rt.level);
  }
  if (def.customizableResource && rt.resourceKind) {
    const base = RESOURCE_PLOT_SPECS[rt.resourceKind].cost;
    let gold = base.gold;
    let food = base.food;
    for (let lv = 1; lv < rt.level; lv++) {
      const step = getUpgradeCost(def, lv, rt);
      gold += step.gold;
      food += step.food;
    }
    return { gold, food };
  }
  return { gold: 0, food: 0 };
}

/** Returns exact 50% refund for built defense towers and customizable Terreno resource buildings. */
export function getPlotSellRefund(
  def: PlotDefinition,
  rt?: PlotRuntimeState
): { gold: number; food: number } {
  if (!isSellablePlot(def, rt)) return { gold: 0, food: 0 };
  const invested = getPlotTotalInvested(def, rt);
  return {
    gold: Math.floor(invested.gold * 0.5),
    food: Math.floor(invested.food * 0.5),
  };
}

/**
 * O que uma construção paga por minuto no nível atual, já com os móveis evoluídos.
 * Sem nível (ainda não construída) devolve a prévia do nível 1.
 */
export function getPlotProductionPerMinute(
  def: PlotDefinition,
  rt: PlotRuntimeState
): { food: number; gold: number } {
  const base = getEffectiveBaseProduction(def, rt);
  const lvScale = 1 + (Math.max(1, rt.level) - 1) * 0.22;
  let food = Math.round(base.food * lvScale);
  let gold = Math.round(base.gold * lvScale);
  if (rt.level > 0 && hasCutawayInterior(def.kind)) {
    const levels = getEffectiveFurnitureLevels(def.kind, rt);
    for (const item of getInteriorItems(def.kind)) {
      const extra = Math.max(0, (levels[item.id] ?? item.startLevel) - item.startLevel);
      food += extra * item.foodPerMinPerLv;
      gold += extra * item.goldPerMinPerLv;
    }
  }
  return { food, gold };
}

export function computeKingdomTotals(state: KingdomState): KingdomTotals {
  let foodPerTick = 0;
  let goldPerTick = 0;
  let populationCap = 0;
  const wallTier = getVisualTier(state.wallLevel || state.plots.centro?.level || 1);
  let power = state.wallBuilt ? 600 + wallTier * 450 : 0;
  let defenseDps = state.wallBuilt ? 10 + wallTier * 8 : 0;
  let builtCount = 0;
  let towerCount = 0;

  for (const def of PLOT_DEFINITIONS) {
    if (def.kind === 'leaderboard' || def.kind === 'alliance') continue;
    const rt = state.plots[def.id];
    if (!rt || rt.level <= 0) continue;
    builtCount += 1;
    const lvScale = 1 + (rt.level - 1) * 0.22;
    if (def.kind === 'tower' && rt.towerType) {
      const ts = TOWER_SPECS[rt.towerType];
      towerCount += 1;
      power += Math.round(ts.power * lvScale);
      defenseDps += Math.round(ts.dps * lvScale);
    } else {
      const prod = getEffectiveBaseProduction(def, rt);
      const perMinute = getPlotProductionPerMinute(def, rt);
      foodPerTick += perMinute.food;
      goldPerTick += perMinute.gold;
      populationCap += Math.round(prod.popCap * (1 + (rt.level - 1) * 0.16));
      power += Math.round(prod.power * lvScale);
      if (hasCutawayInterior(def.kind)) {
        const items = getInteriorItems(def.kind);
        const fLevels = getEffectiveFurnitureLevels(def.kind, rt);
        for (const item of items) {
          const flv = fLevels[item.id] ?? item.startLevel;
          if (flv > item.startLevel) {
            const extra = flv - item.startLevel;
            power += extra * item.powerPerLv;
          } else if (item.startLevel === 0 && flv > 0) {
            power += flv * item.powerPerLv;
          }
        }
      }
    }
  }

  const troopPower =
    (state.troops?.archer ?? 0) * TROOP_SPECS.archer.power +
    (state.troops?.shield ?? 0) * TROOP_SPECS.shield.power +
    (state.troops?.knight ?? 0) * TROOP_SPECS.knight.power;
  const troopDps =
    (state.troops?.archer ?? 0) * TROOP_SPECS.archer.dps +
    (state.troops?.shield ?? 0) * TROOP_SPECS.shield.dps +
    (state.troops?.knight ?? 0) * TROOP_SPECS.knight.dps;

  return {
    foodPerTick,
    goldPerTick,
    populationCap,
    population: populationCap,
    power: power + troopPower,
    defenseDps: defenseDps + troopDps,
    builtCount,
    towerCount,
  };
}

export function trainTroopBatch(
  state: KingdomState,
  troopType: TroopType,
  quantity: number,
  options?: { requireBarracks?: boolean }
): { ok: boolean; state: KingdomState; message: string; trained: number } {
  const spec = TROOP_SPECS[troopType];
  const qty = Math.floor(Number.isFinite(quantity) ? quantity : 0);
  if (qty <= 0) {
    return {
      ok: false,
      state,
      message: 'Escolha pelo menos 1 soldado para treinar.',
      trained: 0,
    };
  }
  const barracksLv = state.plots.quartel?.level ?? 0;
  if (options?.requireBarracks && barracksLv <= 0) {
    return {
      ok: false,
      state,
      message: 'Construa o Quartel para liberar o treinamento de tropas.',
      trained: 0,
    };
  }
  if (options?.requireBarracks && barracksLv > 0) {
    const capacity =
      Math.round(13 + barracksLv * 4.4) + getFurnitureCapacityBonus(state.plots.quartel);
    if (qty > capacity) {
      return {
        ok: false,
        state,
        message: `Capacidade do Quartel Nv ${barracksLv}: máximo de ${capacity} soldados por lote.`,
        trained: 0,
      };
    }
  }
  const totalGold = spec.cost.gold * qty;
  const totalFood = spec.cost.food * qty;
  if (state.gold < totalGold || state.food < totalFood) {
    return {
      ok: false,
      state,
      message: `Precisa de ${totalGold} ouro e ${totalFood} comida para treinar ${qty}x ${spec.name}.`,
      trained: 0,
    };
  }
  const totalPower = spec.power * qty;
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - totalGold,
      food: state.food - totalFood,
      troops: {
        ...state.troops,
        [troopType]: (state.troops?.[troopType] ?? 0) + qty,
      },
      lastLog:
        qty === 1
          ? `${spec.name} treinado! (+${totalPower} Poder)`
          : `${qty}x ${spec.name} treinados no Quartel! (+${totalPower} Poder)`,
    },
    message:
      qty === 1
        ? `${spec.name} recrutado!`
        : `${qty}x ${spec.name} recrutados no Quartel!`,
    trained: qty,
  };
}

export function trainTroop(
  state: KingdomState,
  troopType: TroopType
): { ok: boolean; state: KingdomState; message: string } {
  const res = trainTroopBatch(state, troopType, 1, { requireBarracks: false });
  return { ok: res.ok, state: res.state, message: res.message };
}

export function buildOnPlot(
  state: KingdomState,
  plotId: string,
  towerType?: TowerType,
  resourceKind?: ResourceBuildingKind
): { ok: boolean; state: KingdomState; message: string } {
  const def = getPlotDef(plotId);
  if (!def) return { ok: false, state, message: 'Terreno inválido.' };
  if (def.zone === 'terreno' && !isTerrenoUnlocked(state)) {
    return {
      ok: false,
      state,
      message: `Evolua o Centro da Vila até o Nível ${TERRENO_UNLOCK_KEEP_LEVEL} para liberar o Terreno externo.`,
    };
  }
  const rt = state.plots[plotId] ?? { level: 0 };
  if (rt.level > 0) return upgradePlot(state, plotId);

  const chosenTower: TowerType | undefined =
    def.kind === 'tower' ? (towerType ?? 'arrow') : undefined;
  const chosenResource: ResourceBuildingKind | undefined = def.customizableResource
    ? (resourceKind ?? 'windmill')
    : undefined;
  const cost = chosenTower
    ? TOWER_SPECS[chosenTower].cost
    : chosenResource
      ? RESOURCE_PLOT_SPECS[chosenResource].cost
      : def.buildCost;
  if (state.gold < cost.gold || state.food < cost.food) {
    return {
      ok: false,
      state,
      message: `Recursos insuficientes (${cost.gold} ouro, ${cost.food} comida).`,
    };
  }

  const label = chosenTower
    ? TOWER_SPECS[chosenTower].name
    : chosenResource
      ? RESOURCE_PLOT_SPECS[chosenResource].name
      : def.label;
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      food: state.food - cost.food,
      plots: {
        ...state.plots,
        [plotId]: {
          level: 1,
          towerType: chosenTower,
          resourceKind: chosenResource,
        },
      },
      lastLog: `${label} construído com sucesso!`,
    },
    message: `${label} construído!`,
  };
}

/**
 * Sells/demolishes a built defense tower or customizable Terreno resource building
 * for 50% of its total invested gold & food, freeing the plot to build another option.
 */
export function sellPlot(
  state: KingdomState,
  plotId: string
): {
  ok: boolean;
  state: KingdomState;
  refund: { gold: number; food: number };
  message: string;
} {
  const def = getPlotDef(plotId);
  if (!def || (def.kind !== 'tower' && !def.customizableResource)) {
    return {
      ok: false,
      state,
      refund: { gold: 0, food: 0 },
      message: 'Apenas torres de defesa e construções do Terreno podem ser excluídas.',
    };
  }
  if (def.kind === 'tower') {
    return sellTower(state, plotId);
  }
  const lockReason = getPlotSellLockReason(state, plotId);
  if (lockReason) {
    return {
      ok: false,
      state,
      refund: { gold: 0, food: 0 },
      message: lockReason,
    };
  }
  const rt = state.plots[plotId];
  if (!rt || rt.level <= 0 || !rt.resourceKind) {
    return {
      ok: false,
      state,
      refund: { gold: 0, food: 0 },
      message: 'Não há construção neste lote do Terreno.',
    };
  }
  const buildingName = RESOURCE_PLOT_SPECS[rt.resourceKind].name;
  const refund = getPlotSellRefund(def, rt);
  return {
    ok: true,
    refund,
    state: {
      ...state,
      gold: state.gold + refund.gold,
      food: state.food + refund.food,
      plots: {
        ...state.plots,
        [plotId]: { level: 0 },
      },
      lastLog: `${buildingName} excluída! +${refund.gold} ouro e +${refund.food} comida (50%).`,
    },
    message: `${buildingName} excluída (+${refund.gold} ouro, +${refund.food} comida)!`,
  };
}

/** Sells a built defense tower for 50% of its total invested gold & food. */
export function sellTower(
  state: KingdomState,
  plotId: string
): {
  ok: boolean;
  state: KingdomState;
  refund: { gold: number; food: number };
  message: string;
} {
  const def = getPlotDef(plotId);
  if (!def || def.kind !== 'tower') {
    return {
      ok: false,
      state,
      refund: { gold: 0, food: 0 },
      message: 'Apenas torres de defesa podem ser vendidas.',
    };
  }
  const rt = state.plots[plotId];
  if (!rt || rt.level <= 0 || !rt.towerType) {
    return {
      ok: false,
      state,
      refund: { gold: 0, food: 0 },
      message: 'Não há torre construída neste terreno.',
    };
  }
  const towerName = TOWER_SPECS[rt.towerType].name;
  const refund = getTowerSellRefund(def, rt);
  return {
    ok: true,
    refund,
    state: {
      ...state,
      gold: state.gold + refund.gold,
      food: state.food + refund.food,
      plots: {
        ...state.plots,
        [plotId]: { level: 0 },
      },
      lastLog: `${towerName} vendida! +${refund.gold} ouro e +${refund.food} comida (50%).`,
    },
    message: `${towerName} vendida (+${refund.gold} ouro, +${refund.food} comida)!`,
  };
}

export function upgradePlot(
  state: KingdomState,
  plotId: string
): { ok: boolean; state: KingdomState; message: string } {
  const def = getPlotDef(plotId);
  if (!def) return { ok: false, state, message: 'Terreno inválido.' };
  const rt = state.plots[plotId] ?? { level: 0 };
  if (rt.level >= def.maxLevel) {
    return { ok: false, state, message: `${def.label} já está no nível máximo.` };
  }
  const cost = getUpgradeCost(def, rt.level, rt);
  if (state.gold < cost.gold || state.food < cost.food) {
    return {
      ok: false,
      state,
      message: `Precisa de ${cost.gold} ouro e ${cost.food} comida para melhorar.`,
    };
  }
  const nextLv = rt.level + 1;
  const prevTier = getVisualTier(rt.level);
  const nextTier = getVisualTier(nextLv);
  const isKeep = def.kind === 'keep';
  const nextWallLevel = isKeep ? nextLv : state.wallLevel;
  const nextWallBuilt = isKeep ? nextLv >= 2 : state.wallBuilt;
  const tierChanged = nextTier > prevTier;
  const displayLabel =
    def.customizableResource && rt.resourceKind
      ? RESOURCE_PLOT_SPECS[rt.resourceKind].name
      : def.kind === 'tower' && rt.towerType
        ? TOWER_SPECS[rt.towerType].name
        : def.label;
  const justUnlockedTerreno = isKeep && nextLv === TERRENO_UNLOCK_KEEP_LEVEL;
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      food: state.food - cost.food,
      wallBuilt: nextWallBuilt,
      wallLevel: nextWallLevel,
      plots: {
        ...state.plots,
        [plotId]: { ...rt, level: nextLv },
      },
      lastLog: justUnlockedTerreno
        ? `${displayLabel} Nível ${nextLv}! Terreno externo liberado (6 lotes fora da muralha)!`
        : isKeep && tierChanged
          ? `${displayLabel} e Muralha evoluíram para o Estágio ${nextTier}/5 (Nível ${nextLv})!`
          : isKeep
            ? `${displayLabel} e Muralha evoluídos para o Nível ${nextLv}!`
            : tierChanged
              ? `${displayLabel} atingiu o Estágio Visual ${nextTier}/5 (Nível ${nextLv})!`
              : `${displayLabel} melhorado para Nível ${nextLv}.`,
    },
    message: justUnlockedTerreno
      ? `${displayLabel} Nível ${nextLv}! Terreno externo liberado!`
      : isKeep
        ? `${displayLabel} + Muralha Nível ${nextLv}!`
        : `${displayLabel} Nível ${nextLv}!`,
  };
}

/** Returns exact tiered-geometric build/upgrade time in seconds for a plot step. */
export function getPlotConstructionDurationSeconds(
  def: PlotDefinition,
  targetLevel: number,
  rt?: PlotRuntimeState,
  towerTypeOverride?: TowerType,
  resourceKindOverride?: ResourceBuildingKind
): number {
  const effectiveKind =
    def.customizableResource && (resourceKindOverride ?? rt?.resourceKind)
      ? (resourceKindOverride ?? rt!.resourceKind!)
      : def.kind;
  const effectiveTower =
    def.kind === 'tower' ? (towerTypeOverride ?? rt?.towerType ?? 'arrow') : undefined;
  return getConstructionDurationSeconds(effectiveKind, targetLevel, effectiveTower);
}

export interface ActiveConstructionSummary {
  plotId: string;
  label: string;
  targetLevel: number;
  startedAt: number;
  endsAt: number;
}

/** Max simultaneous constructions/upgrades allowed (default 1; future Gamepass unlocks 2). */
export function getMaxBuilders(state: KingdomState): number {
  return Math.max(1, Math.floor(state.maxBuilders ?? DEFAULT_MAX_BUILDERS));
}

/** Sorted list of all active builds/upgrades (soonest completion first). */
export function getActiveConstructionsList(state: KingdomState): ActiveConstructionSummary[] {
  const list: ActiveConstructionSummary[] = [];
  for (const def of PLOT_DEFINITIONS) {
    const rt = state.plots[def.id];
    const c = rt?.construction;
    if (!rt || !c) continue;
    const towerSpec =
      def.kind === 'tower' && (rt.towerType ?? c.pendingTowerType)
        ? TOWER_SPECS[(rt.towerType ?? c.pendingTowerType)!]
        : null;
    const resSpec =
      def.customizableResource && (rt.resourceKind ?? c.pendingResourceKind)
        ? RESOURCE_PLOT_SPECS[(rt.resourceKind ?? c.pendingResourceKind)!]
        : null;
    list.push({
      plotId: def.id,
      label: towerSpec ? towerSpec.name : resSpec ? resSpec.name : def.label,
      targetLevel: c.targetLevel,
      startedAt: c.startedAt,
      endsAt: c.endsAt,
    });
  }
  return list.sort((a, b) => a.endsAt - b.endsAt);
}

/** Count of plots currently under construction or upgrade. */
export function getActiveConstructionCount(state: KingdomState): number {
  return getActiveConstructionsList(state).length;
}

/** True when at least one plot currently has an active build or upgrade timer. */
export function hasActiveConstructions(state: KingdomState): boolean {
  return getActiveConstructionCount(state) > 0;
}

function getBuilderBusyMessage(state: KingdomState, nowMs: number): string | null {
  const active = getActiveConstructionsList(state);
  const max = getMaxBuilders(state);
  if (active.length < max) return null;
  const first = active[0];
  const remSec = Math.max(0, (first.endsAt - nowMs) / 1000);
  return `Construtor ocupado (${active.length}/${max}): ${first.label} (${formatCountdownClock(remSec)}). Aguarde ou cancele a obra atual.`;
}

/** Ordered list of the 3 mandatory core resource buildings in the "Base" area. */
export const REQUIRED_BASE_RESOURCE_PLOTS = ['moinho', 'serraria', 'fundicao'] as const;
export type RequiredBaseResourcePlotId = (typeof REQUIRED_BASE_RESOURCE_PLOTS)[number];

export interface MandatoryOnboardingState {
  active: boolean;
  requiredIds: readonly RequiredBaseResourcePlotId[];
  completedIds: RequiredBaseResourcePlotId[];
  buildingIds: RequiredBaseResourcePlotId[];
  completedCount: number;
  totalCount: number;
  /** Next required plot the player must click & start building (null while building or when complete). */
  nextTargetId: RequiredBaseResourcePlotId | null;
  /** Required plot currently under construction from Lv 0 -> 1 (if any). */
  activeBuildId: RequiredBaseResourcePlotId | null;
  /** Best plot to highlight/focus (prefers ready nextTargetId, else activeBuildId). */
  focusPlotId: RequiredBaseResourcePlotId | null;
  /** 1-based step indicator (1..3). */
  stepNumber: number;
}

/**
 * Computes mandatory onboarding progress requiring new players to build all 3 core
 * resource buildings in the "Base" area (Moinho, Serraria, Fundição) before
 * constructing or upgrading any other building.
 */
export function getMandatoryResourceOnboarding(state: KingdomState): MandatoryOnboardingState {
  const completedIds: RequiredBaseResourcePlotId[] = [];
  const buildingIds: RequiredBaseResourcePlotId[] = [];
  let nextReady: RequiredBaseResourcePlotId | null = null;

  for (const id of REQUIRED_BASE_RESOURCE_PLOTS) {
    const rt = state.plots[id];
    if ((rt?.level ?? 0) >= 1) {
      completedIds.push(id);
    } else if (rt?.construction) {
      buildingIds.push(id);
    } else if (!nextReady) {
      nextReady = id;
    }
  }

  const totalCount = REQUIRED_BASE_RESOURCE_PLOTS.length;
  const completedCount = completedIds.length;
  const active = completedCount < totalCount;
  const activeBuildId = buildingIds[0] ?? null;
  const nextTargetId = active && !activeBuildId ? nextReady : null;
  const focusPlotId = active ? (nextTargetId ?? activeBuildId) : null;
  const stepNumber = Math.min(totalCount, completedCount + 1);

  return {
    active,
    requiredIds: REQUIRED_BASE_RESOURCE_PLOTS,
    completedIds,
    buildingIds,
    completedCount,
    totalCount,
    nextTargetId,
    activeBuildId,
    focusPlotId,
    stepNumber,
  };
}

/**
 * Returns a human-readable warning when mandatory Base resource onboarding blocks
 * building or upgrading `plotId`. Returns null once all 3 Base resource buildings reach Lv 1.
 */
export function getOnboardingBlockReason(
  state: KingdomState,
  plotId: string,
  action: 'build' | 'upgrade'
): string | null {
  const ob = getMandatoryResourceOnboarding(state);
  if (!ob.active) return null;

  const focusDef = ob.focusPlotId ? getPlotDef(ob.focusPlotId) : undefined;
  const focusLabel = focusDef?.label ?? 'Moinho de Trigo';
  const progressTag = `${ob.completedCount}/${ob.totalCount}`;

  if (action === 'upgrade') {
    if (ob.activeBuildId) {
      return `Primeiros passos (${progressTag}): aguarde a conclusão de ${focusLabel} antes de evoluir construções.`;
    }
    return `Primeiros passos (${progressTag}): construa primeiro ${focusLabel} na Base antes de evoluir outras construções.`;
  }

  if (ob.activeBuildId && plotId !== ob.activeBuildId) {
    return `Primeiros passos (${progressTag}): aguarde a conclusão de ${focusLabel} antes de construir outro local.`;
  }
  if (ob.nextTargetId && plotId !== ob.nextTargetId) {
    return `Primeiros passos (${progressTag}): siga o indicador brilhante e construa ${focusLabel} primeiro.`;
  }
  return null;
}

/** Starts a timed construction (level 0 -> 1) with scaffolding and live countdown. */
export function startPlotBuild(
  state: KingdomState,
  plotId: string,
  towerType?: TowerType,
  resourceKind?: ResourceBuildingKind,
  nowMs = Date.now()
): { ok: boolean; state: KingdomState; message: string } {
  const def = getPlotDef(plotId);
  if (!def) return { ok: false, state, message: 'Terreno inválido.' };
  if (def.zone === 'globais') {
    return { ok: false, state, message: 'Monumentos globais não entram em obra.' };
  }
  if (def.zone === 'terreno' && !isTerrenoUnlocked(state)) {
    return {
      ok: false,
      state,
      message: `Evolua o Centro da Vila até o Nível ${TERRENO_UNLOCK_KEEP_LEVEL} para liberar o Terreno externo.`,
    };
  }
  const rt = state.plots[plotId] ?? { level: 0 };
  if (rt.construction) {
    return { ok: false, state, message: `${def.label} já está em obra.` };
  }
  if (rt.level > 0) return startPlotUpgrade(state, plotId, nowMs);
  const busyMsg = getBuilderBusyMessage(state, nowMs);
  if (busyMsg) {
    return { ok: false, state, message: busyMsg };
  }
  const onboardingMsg = getOnboardingBlockReason(state, plotId, 'build');
  if (onboardingMsg) {
    return { ok: false, state, message: onboardingMsg };
  }

  const chosenTower: TowerType | undefined =
    def.kind === 'tower' ? (towerType ?? 'arrow') : undefined;
  const chosenResource: ResourceBuildingKind | undefined = def.customizableResource
    ? (resourceKind ?? 'windmill')
    : undefined;
  const cost = chosenTower
    ? TOWER_SPECS[chosenTower].cost
    : chosenResource
      ? RESOURCE_PLOT_SPECS[chosenResource].cost
      : def.buildCost;
  if (state.gold < cost.gold || state.food < cost.food) {
    return {
      ok: false,
      state,
      message: `Recursos insuficientes (${cost.gold} ouro, ${cost.food} comida).`,
    };
  }

  const durationSeconds = getPlotConstructionDurationSeconds(
    def,
    1,
    rt,
    chosenTower,
    chosenResource
  );
  const label = chosenTower
    ? TOWER_SPECS[chosenTower].name
    : chosenResource
      ? RESOURCE_PLOT_SPECS[chosenResource].name
      : def.label;

  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      food: state.food - cost.food,
      plots: {
        ...state.plots,
        [plotId]: {
          ...rt,
          level: 0,
          construction: {
            targetLevel: 1,
            startedAt: nowMs,
            endsAt: nowMs + durationSeconds * 1000,
            durationSeconds,
            costGold: cost.gold,
            costFood: cost.food,
            pendingTowerType: chosenTower,
            pendingResourceKind: chosenResource,
          },
        },
      },
      lastLog: `Obra iniciada: ${label} (${formatDurationCompact(durationSeconds)}).`,
    },
    message: `Construindo ${label} (${formatDurationCompact(durationSeconds)})!`,
  };
}

/** Starts a timed upgrade (level N -> N+1) keeping the building visible inside scaffolding. */
export function startPlotUpgrade(
  state: KingdomState,
  plotId: string,
  nowMs = Date.now()
): { ok: boolean; state: KingdomState; message: string } {
  const def = getPlotDef(plotId);
  if (!def) return { ok: false, state, message: 'Terreno inválido.' };
  if (def.zone === 'globais') {
    return { ok: false, state, message: 'Monumentos globais não entram em obra.' };
  }
  const rt = state.plots[plotId] ?? { level: 0 };
  if (rt.construction) {
    return { ok: false, state, message: `${def.label} já está em evolução.` };
  }
  if (rt.level <= 0) return startPlotBuild(state, plotId, undefined, undefined, nowMs);
  if (rt.level >= def.maxLevel) {
    return { ok: false, state, message: `${def.label} já está no nível máximo.` };
  }
  const busyMsg = getBuilderBusyMessage(state, nowMs);
  if (busyMsg) {
    return { ok: false, state, message: busyMsg };
  }
  const onboardingMsg = getOnboardingBlockReason(state, plotId, 'upgrade');
  if (onboardingMsg) {
    return { ok: false, state, message: onboardingMsg };
  }

  const cost = getUpgradeCost(def, rt.level, rt);
  if (state.gold < cost.gold || state.food < cost.food) {
    return {
      ok: false,
      state,
      message: `Precisa de ${cost.gold} ouro e ${cost.food} comida para melhorar.`,
    };
  }

  const nextLv = rt.level + 1;
  const durationSeconds = getPlotConstructionDurationSeconds(def, nextLv, rt);
  const label =
    def.customizableResource && rt.resourceKind
      ? RESOURCE_PLOT_SPECS[rt.resourceKind].name
      : def.kind === 'tower' && rt.towerType
        ? TOWER_SPECS[rt.towerType].name
        : def.label;

  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      food: state.food - cost.food,
      plots: {
        ...state.plots,
        [plotId]: {
          ...rt,
          construction: {
            targetLevel: nextLv,
            startedAt: nowMs,
            endsAt: nowMs + durationSeconds * 1000,
            durationSeconds,
            costGold: cost.gold,
            costFood: cost.food,
            pendingTowerType: rt.towerType,
            pendingResourceKind: rt.resourceKind,
          },
        },
      },
      lastLog: `Evolução iniciada: ${label} Nv ${nextLv} (${formatDurationCompact(durationSeconds)}).`,
    },
    message: `Evoluindo ${label} para Nv ${nextLv} (${formatDurationCompact(durationSeconds)})!`,
  };
}

/** Cancels an active construction and refunds 100% of the invested gold & food. */
export function cancelPlotConstruction(
  state: KingdomState,
  plotId: string
): { ok: boolean; state: KingdomState; message: string } {
  const def = getPlotDef(plotId);
  const rt = state.plots[plotId];
  if (!def || !rt || !rt.construction) {
    return { ok: false, state, message: 'Não há obra ativa neste terreno.' };
  }
  const c = rt.construction;
  const cleanPlot: PlotRuntimeState = {
    level: rt.level,
    ...(rt.towerType ? { towerType: rt.towerType } : {}),
    ...(rt.resourceKind ? { resourceKind: rt.resourceKind } : {}),
  };
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold + c.costGold,
      food: state.food + c.costFood,
      plots: {
        ...state.plots,
        [plotId]: cleanPlot,
      },
      lastLog: `Obra cancelada em ${def.label}. Recursos devolvidos.`,
    },
    message: `Obra cancelada (+${c.costGold} Ouro, +${c.costFood} Comida).`,
  };
}

/** Completes every construction whose timer has expired at `nowMs`. */
export function completeFinishedConstructions(
  state: KingdomState,
  nowMs = Date.now()
): { state: KingdomState; completed: string[]; messages: string[] } {
  const completed: string[] = [];
  const messages: string[] = [];
  let nextPlots: Record<string, PlotRuntimeState> | null = null;
  let nextWallLevel = state.wallLevel;
  let nextWallBuilt = state.wallBuilt;

  for (const def of PLOT_DEFINITIONS) {
    const rt = state.plots[def.id];
    const c = rt?.construction;
    if (!rt || !c || nowMs < c.endsAt) continue;

    if (!nextPlots) nextPlots = { ...state.plots };
    const nextLv = Math.min(def.maxLevel, c.targetLevel);
    const prevTier = getVisualTier(rt.level);
    const nextTier = getVisualTier(nextLv);
    const isKeep = def.kind === 'keep';

    if (isKeep) {
      nextWallLevel = nextLv;
      nextWallBuilt = nextLv >= 2 ? true : nextWallBuilt;
    }

    const finalTower = def.kind === 'tower' ? (c.pendingTowerType ?? rt.towerType) : undefined;
    const finalRes = def.customizableResource
      ? (c.pendingResourceKind ?? rt.resourceKind)
      : undefined;

    nextPlots[def.id] = {
      level: nextLv,
      ...(finalTower ? { towerType: finalTower } : {}),
      ...(finalRes ? { resourceKind: finalRes } : {}),
    };

    const label = finalTower
      ? TOWER_SPECS[finalTower].name
      : finalRes
        ? RESOURCE_PLOT_SPECS[finalRes].name
        : def.label;
    const msg =
      isKeep && nextLv === TERRENO_UNLOCK_KEEP_LEVEL
        ? `${label} Nv ${nextLv} concluído! Terreno externo liberado!`
        : isKeep && nextTier > prevTier
          ? `${label} e Muralha concluídos (Estágio ${nextTier}/5)!`
          : rt.level === 0
            ? `${label} construído!`
            : `${label} Nv ${nextLv} concluído!`;

    completed.push(def.id);
    messages.push(msg);
  }

  if (!nextPlots) return { state, completed, messages };

  return {
    completed,
    messages,
    state: {
      ...state,
      wallLevel: nextWallLevel,
      wallBuilt: nextWallBuilt,
      plots: nextPlots,
      lastLog: messages[messages.length - 1],
    },
  };
}

export function collectKingdomIncome(state: KingdomState): KingdomState {
  const t = computeKingdomTotals(state);
  return {
    ...state,
    gold: state.gold + t.goldPerTick,
    food: state.food + t.foodPerTick,
    lastLog: `Colhido +${t.goldPerTick} ouro e +${t.foodPerTick} comida.`,
  };
}

/**
 * Pure per-minute passive production rates derived strictly from built plots
 * (`level > 0`). Unbuilt plots, towers, and global landmarks contribute 0.
 */
export function computeResourceRatesPerMinute(state: KingdomState): {
  foodPerMin: number;
  goldPerMin: number;
} {
  const totals = computeKingdomTotals(state);
  return {
    foodPerMin: totals.foodPerTick,
    goldPerMin: totals.goldPerTick,
  };
}

/**
 * Applies smooth automatic resource production over `elapsedSeconds`.
 * Uses fractional carry so 1s ticks accumulate accurately against per-minute rates
 * and never grant resources when no resource-producing buildings are built.
 */
export function applyAutomaticIncome(
  state: KingdomState,
  elapsedSeconds: number
): { state: KingdomState; goldEarned: number; foodEarned: number } {
  const dt = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  if (dt <= 0) return { state, goldEarned: 0, foodEarned: 0 };

  const { foodPerMin, goldPerMin } = computeResourceRatesPerMinute(state);
  if (foodPerMin <= 0 && goldPerMin <= 0) {
    return { state, goldEarned: 0, foodEarned: 0 };
  }

  const nextCarryGold = (state.incomeCarryGold ?? 0) + (goldPerMin * dt) / INCOME_INTERVAL_SECONDS;
  const nextCarryFood = (state.incomeCarryFood ?? 0) + (foodPerMin * dt) / INCOME_INTERVAL_SECONDS;

  const goldEarned = Math.floor(nextCarryGold + 1e-9);
  const foodEarned = Math.floor(nextCarryFood + 1e-9);

  return {
    goldEarned,
    foodEarned,
    state: {
      ...state,
      gold: state.gold + goldEarned,
      food: state.food + foodEarned,
      incomeCarryGold: Math.max(0, nextCarryGold - goldEarned),
      incomeCarryFood: Math.max(0, nextCarryFood - foodEarned),
    },
  };
}

export interface AfkProgressReport {
  state: KingdomState;
  elapsedSeconds: number;
  cappedSeconds: number;
  wasCapped: boolean;
  goldEarned: number;
  foodEarned: number;
  gatherGoldEarned: number;
  gatherFoodEarned: number;
  gatherCount: number;
  gatherMessages: string[];
  completedPlots: string[];
  completedMessages: string[];
}

/**
 * Applies offline / AFK progression between `savedAtMs` and `nowMs`:
 *  1. Computes automatic resource income ONLY from built resource buildings, capped at 12h.
 *  2. Completes any constructions whose timer finished while offline.
 *  3. Delivers loot from gathering/attack teams that returned while offline.
 */
export function applyOfflineAfkProgress(
  state: KingdomState,
  savedAtMs: number,
  nowMs = Date.now()
): AfkProgressReport {
  const rawElapsedSec = Math.max(0, (nowMs - savedAtMs) / 1000);
  const cappedSeconds = Math.min(rawElapsedSec, MAX_AFK_SECONDS);
  const wasCapped = rawElapsedSec > MAX_AFK_SECONDS;

  // Complete expired constructions first, then apply AFK production capped at 12h
  const finished = completeFinishedConstructions(state, nowMs);
  const income = applyAutomaticIncome(finished.state, cappedSeconds);
  // Equipes de coleta que voltaram enquanto o jogo estava fechado
  const gathered = finishGathering(income.state, nowMs);

  const summaryParts: string[] = [];
  if (income.goldEarned > 0) summaryParts.push(`+${income.goldEarned} Ouro`);
  if (income.foodEarned > 0) summaryParts.push(`+${income.foodEarned} Comida`);
  if (gathered.gold > 0) summaryParts.push(`+${gathered.gold} Ouro da coleta`);
  if (gathered.food > 0) summaryParts.push(`+${gathered.food} Comida da coleta`);
  if (finished.completed.length > 0) {
    summaryParts.push(
      finished.completed.length === 1
        ? '1 obra concluída'
        : `${finished.completed.length} obras concluídas`
    );
  }

  const nextState: KingdomState =
    summaryParts.length > 0
      ? {
          ...gathered.state,
          lastLog: `AFK ${formatDurationCompact(cappedSeconds)}: ${summaryParts.join(' · ')}.`,
        }
      : gathered.state;

  return {
    state: nextState,
    elapsedSeconds: rawElapsedSec,
    cappedSeconds,
    wasCapped,
    goldEarned: income.goldEarned,
    foodEarned: income.foodEarned,
    gatherGoldEarned: gathered.gold,
    gatherFoodEarned: gathered.food,
    gatherCount: gathered.messages.length,
    gatherMessages: gathered.messages,
    completedPlots: finished.completed,
    completedMessages: finished.messages,
  };
}

export interface SerializedKingdomSave {
  version: 1;
  savedAt: number;
  state: KingdomState;
}

export function serializeKingdomSave(
  state: KingdomState,
  savedAt = Date.now()
): SerializedKingdomSave {
  return {
    version: 1,
    savedAt,
    state: {
      ...state,
      gold: Math.max(0, Math.floor(state.gold)),
      food: Math.max(0, Math.floor(state.food)),
      incomeCarryGold: Number.isFinite(state.incomeCarryGold) ? Math.max(0, state.incomeCarryGold!) : 0,
      incomeCarryFood: Number.isFinite(state.incomeCarryFood) ? Math.max(0, state.incomeCarryFood!) : 0,
    },
  };
}

function isTowerType(v: unknown): v is TowerType {
  return v === 'arrow' || v === 'ballista' || v === 'cannon';
}

function isResourceKind(v: unknown): v is ResourceBuildingKind {
  return v === 'windmill' || v === 'sawmill' || v === 'smelter';
}

export function deserializeKingdomSave(raw: unknown): SerializedKingdomSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || typeof obj.savedAt !== 'number' || !Number.isFinite(obj.savedAt)) {
    return null;
  }
  const s = obj.state as Record<string, unknown> | undefined;
  if (!s || typeof s !== 'object' || !s.plots || typeof s.plots !== 'object') {
    return null;
  }

  const base = createInitialKingdomState(s.stage === 'expanded' ? 'expanded' : 'starter');
  const rawPlots = s.plots as Record<string, unknown>;
  const plots: Record<string, PlotRuntimeState> = {};

  for (const def of PLOT_DEFINITIONS) {
    const fallback = base.plots[def.id] ?? { level: 0 };
    const rp = rawPlots[def.id] as Record<string, unknown> | undefined;
    if (!rp || typeof rp !== 'object') {
      plots[def.id] = fallback;
      continue;
    }
    const level =
      typeof rp.level === 'number' && Number.isFinite(rp.level)
        ? Math.max(0, Math.min(def.maxLevel, Math.floor(rp.level)))
        : fallback.level;
    const towerType = isTowerType(rp.towerType) ? rp.towerType : undefined;
    const resourceKind = isResourceKind(rp.resourceKind) ? rp.resourceKind : undefined;

    let construction: PlotConstructionState | undefined;
    const rc = rp.construction as Record<string, unknown> | undefined;
    if (
      rc &&
      typeof rc === 'object' &&
      typeof rc.targetLevel === 'number' &&
      typeof rc.startedAt === 'number' &&
      typeof rc.endsAt === 'number' &&
      Number.isFinite(rc.startedAt) &&
      Number.isFinite(rc.endsAt)
    ) {
      construction = {
        targetLevel: Math.max(1, Math.min(def.maxLevel, Math.floor(rc.targetLevel))),
        startedAt: rc.startedAt,
        endsAt: rc.endsAt,
        durationSeconds:
          typeof rc.durationSeconds === 'number' && Number.isFinite(rc.durationSeconds)
            ? Math.max(1, Math.floor(rc.durationSeconds))
            : Math.max(1, Math.round((rc.endsAt - rc.startedAt) / 1000)),
        costGold: typeof rc.costGold === 'number' && Number.isFinite(rc.costGold) ? Math.max(0, Math.floor(rc.costGold)) : 0,
        costFood: typeof rc.costFood === 'number' && Number.isFinite(rc.costFood) ? Math.max(0, Math.floor(rc.costFood)) : 0,
        ...(isTowerType(rc.pendingTowerType) ? { pendingTowerType: rc.pendingTowerType } : {}),
        ...(isResourceKind(rc.pendingResourceKind) ? { pendingResourceKind: rc.pendingResourceKind } : {}),
      };
    }

    let furnitureLevels: Record<string, number> | undefined;
    if (rp.furnitureLevels && typeof rp.furnitureLevels === 'object') {
      const cleaned: Record<string, number> = {};
      for (const [fk, fv] of Object.entries(rp.furnitureLevels as Record<string, unknown>)) {
        if (typeof fv === 'number' && Number.isFinite(fv) && fv >= 0) {
          cleaned[fk] = Math.min(10, Math.floor(fv));
        }
      }
      if (Object.keys(cleaned).length > 0) {
        furnitureLevels = cleaned;
      }
    }

    plots[def.id] = {
      level,
      ...(towerType ? { towerType } : {}),
      ...(resourceKind ? { resourceKind } : {}),
      ...(construction ? { construction } : {}),
      ...(furnitureLevels ? { furnitureLevels } : {}),
    };
  }

  const rtTroops = (s.troops && typeof s.troops === 'object' ? s.troops : {}) as Record<string, unknown>;
  const safeNum = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fb;

  const rawAl = s.alliance as Record<string, unknown> | null | undefined;
  let alliance: AllianceState | null = null;
  if (
    rawAl &&
    typeof rawAl === 'object' &&
    typeof rawAl.name === 'string' &&
    typeof rawAl.tag === 'string'
  ) {
    alliance = {
      name: rawAl.name.slice(0, 24),
      tag: rawAl.tag.slice(0, 4),
      level: Math.max(1, Math.min(25, safeNum(rawAl.level, 1))),
      exp: safeNum(rawAl.exp, 0),
      expNeeded: Math.max(1, safeNum(rawAl.expNeeded, 200)),
      members: Math.max(1, safeNum(rawAl.members, 1)),
    };
  }

  const keepLv = plots.centro?.level ?? 1;
  return {
    version: 1,
    savedAt: obj.savedAt,
    state: {
      stage: s.stage === 'expanded' ? 'expanded' : 'starter',
      gold: safeNum(s.gold, base.gold),
      food: safeNum(s.food, base.food),
      incomeCarryGold: typeof s.incomeCarryGold === 'number' && Number.isFinite(s.incomeCarryGold) ? Math.max(0, s.incomeCarryGold) : 0,
      incomeCarryFood: typeof s.incomeCarryFood === 'number' && Number.isFinite(s.incomeCarryFood) ? Math.max(0, s.incomeCarryFood) : 0,
      keepHp: Math.max(1, Math.min(100, safeNum(s.keepHp, 100))),
      maxKeepHp: Math.max(1, safeNum(s.maxKeepHp, 100)),
      wallBuilt: Boolean(s.wallBuilt) || keepLv >= 2,
      wallLevel: Math.max(1, Math.min(MAX_BUILDING_LEVEL, safeNum(s.wallLevel, keepLv))),
      troops: {
        archer: safeNum(rtTroops.archer, base.troops.archer),
        shield: safeNum(rtTroops.shield, base.troops.shield),
        knight: safeNum(rtTroops.knight, base.troops.knight),
      },
      plots,
      alliance,
      ...sanitizeGathering(s.marches, s.restingNodes, s.rivals),
      maxBuilders:
        typeof s.maxBuilders === 'number' && Number.isFinite(s.maxBuilders)
          ? Math.max(1, Math.floor(s.maxBuilders))
          : DEFAULT_MAX_BUILDERS,
      lastLog: typeof s.lastLog === 'string' ? s.lastLog : base.lastLog,
    },
  };
}

export function toggleWall(state: KingdomState): {
  ok: boolean;
  state: KingdomState;
  message: string;
} {
  if (state.wallBuilt) return { ok: false, state, message: 'A muralha já está construída.' };
  const costGold = 250;
  const costFood = 60;
  if (state.gold < costGold || state.food < costFood) {
    return { ok: false, state, message: `Precisa de ${costGold} ouro e ${costFood} comida.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - costGold,
      food: state.food - costFood,
      wallBuilt: true,
      wallLevel: Math.max(5, state.wallLevel || 5),
      lastLog: 'Muralha de pedra e portão erguidos no flanco sul!',
    },
    message: 'Muralha erguida!',
  };
}

export function getAllianceBonusPercent(alliance: AllianceState | null): number {
  if (!alliance) return 0;
  return alliance.level * 5;
}

export function createAlliance(
  state: KingdomState,
  rawName: string,
  rawTag: string
): { ok: boolean; state: KingdomState; message: string } {
  if (!isAllianceUnlocked(state)) {
    return {
      ok: false,
      state,
      message: `Evolua o Castelo até o Nível ${ALLIANCE_UNLOCK_KEEP_LEVEL} para fundar uma Aliança.`,
    };
  }
  const name = rawName.trim().slice(0, 24);
  const tag = rawTag
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  if (name.length < 3) {
    return { ok: false, state, message: 'O nome da Aliança precisa ter pelo menos 3 letras.' };
  }
  if (tag.length < 2) {
    return { ok: false, state, message: 'A sigla precisa ter entre 2 e 4 letras ou números.' };
  }
  const alliance: AllianceState = {
    name,
    tag,
    level: 1,
    exp: 0,
    expNeeded: 200,
    members: 1,
  };
  return {
    ok: true,
    state: {
      ...state,
      alliance,
      plots: {
        ...state.plots,
        alianca: { level: Math.max(1, state.plots.alianca?.level ?? 1) },
      },
      lastLog: `Aliança [${tag}] ${name} fundada com sucesso!`,
    },
    message: `Aliança [${tag}] ${name} fundada!`,
  };
}

export function leaveAlliance(state: KingdomState): {
  ok: boolean;
  state: KingdomState;
  message: string;
} {
  if (!state.alliance) {
    return { ok: false, state, message: 'Você não está em nenhuma Aliança.' };
  }
  const prevName = state.alliance.name;
  return {
    ok: true,
    state: {
      ...state,
      alliance: null,
      lastLog: `Você saiu da Aliança ${prevName}.`,
    },
    message: `Você saiu da Aliança ${prevName}.`,
  };
}

export function donateToAlliance(
  state: KingdomState,
  resource: 'gold' | 'food',
  amount: number
): { ok: boolean; state: KingdomState; message: string } {
  if (!isAllianceUnlocked(state) || !state.alliance) {
    return { ok: false, state, message: 'Funde uma Aliança primeiro (Castelo Nv 10).' };
  }
  const amt = Math.max(1, Math.floor(amount));
  if (resource === 'gold' && state.gold < amt) {
    return { ok: false, state, message: `Precisa de ${amt} Ouro para doar.` };
  }
  if (resource === 'food' && state.food < amt) {
    return { ok: false, state, message: `Precisa de ${amt} Comida para doar.` };
  }

  let level = state.alliance.level;
  let exp = state.alliance.exp + (resource === 'gold' ? Math.round(amt * 0.5) : Math.round(amt * 0.8));
  let expNeeded = state.alliance.expNeeded;
  let leveled = false;
  while (exp >= expNeeded && level < 25) {
    exp -= expNeeded;
    level += 1;
    expNeeded = Math.round(200 * (1 + (level - 1) * 0.45));
    leveled = true;
  }
  const resLabel = resource === 'gold' ? 'Ouro' : 'Comida';
  return {
    ok: true,
    state: {
      ...state,
      gold: resource === 'gold' ? state.gold - amt : state.gold,
      food: resource === 'food' ? state.food - amt : state.food,
      alliance: {
        ...state.alliance,
        level,
        exp,
        expNeeded,
      },
      plots: {
        ...state.plots,
        alianca: { level: Math.max(1, level) },
      },
      lastLog: leveled
        ? `Doou ${amt} ${resLabel}! Aliança subiu para o Nível ${level}!`
        : `Doou ${amt} ${resLabel} para [${state.alliance.tag}] ${state.alliance.name}!`,
    },
    message: leveled
      ? `Aliança evoluiu para o Nível ${level}!`
      : `Doação de ${amt} ${resLabel} concluída!`,
  };
}

/** Upgrades or constructs an interior furniture item inside a built cutaway building (Cozinha / Abrigo / Quartel). */
export function upgradePlotFurniture(
  state: KingdomState,
  plotId: string,
  furnitureId: string
): { ok: boolean; state: KingdomState; message: string } {
  const def = getPlotDef(plotId);
  const rt = state.plots[plotId];
  if (!def || !rt || rt.level <= 0 || !hasCutawayInterior(def.kind)) {
    return { ok: false, state, message: 'Construção não possui interior disponível.' };
  }
  const items = getInteriorItems(def.kind);
  const item = items.find((i) => i.id === furnitureId);
  if (!item) {
    return { ok: false, state, message: 'Mobília inválida.' };
  }
  const currentLevels = getEffectiveFurnitureLevels(def.kind, rt);
  const curLv = currentLevels[item.id] ?? item.startLevel;
  if (curLv >= item.maxLevel) {
    return { ok: false, state, message: `${item.name} já está no nível máximo.` };
  }
  const costGold = getFurnitureUpgradeCostGold(item, curLv);
  if (state.gold < costGold) {
    return {
      ok: false,
      state,
      message: `Ouro insuficiente: precisa de ${costGold} ouro para ${curLv === 0 ? 'construir' : 'aprimorar'} ${item.name}.`,
    };
  }
  const nextLv = curLv + 1;
  const nextLevels: Record<string, number> = {
    ...currentLevels,
    [item.id]: nextLv,
  };
  const verb = curLv === 0 ? 'construído' : `aprimorado para Nv. ${nextLv}`;
  const msg = `${item.name} (${def.label}) ${verb}!`;
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - costGold,
      plots: {
        ...state.plots,
        [plotId]: {
          ...rt,
          furnitureLevels: nextLevels,
        },
      },
      lastLog: msg,
    },
    message: msg,
  };
}
