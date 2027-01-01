import { getFurnitureCapacityBonus } from './buildingInteriors';
import { armyPower, botPower } from './gathering';
import {
  MAX_BUILDING_LEVEL,
  TROOP_SPECS,
  type KingdomState,
  type TroopType,
} from './kingdomState';

export interface BarracksLevelStats {
  level: number;
  /** Maximum soldiers trained in a single batch. */
  trainingCapacity: number;
  /** Bonus training speed percentage from the Quartel building itself. */
  trainingSpeedPct: number;
  /** Building power contribution displayed in the Quartel table. */
  power: number;
  /** Highest troop rank (Grau I–VII) unlocked at this level. */
  unlockedTier: number;
}

export interface TroopTierMilestone {
  tier: number;
  roman: string;
  unlockLevel: number;
  label: string;
  powerBonusPct: number;
}

export interface TroopAttributesSummary {
  power: number;
  attack: number;
  defense: number;
  hp: number;
  lethality: number;
  speed: number;
  carry: number;
  unlockedTier: number;
}

export interface BarracksRecommendation {
  id: string;
  tone: 'good' | 'warn' | 'tip';
  title: string;
  detail: string;
}

export const BARRACKS_TIER_MILESTONES: readonly TroopTierMilestone[] = [
  { tier: 1, roman: 'I', unlockLevel: 1, label: 'Novata', powerBonusPct: 0 },
  { tier: 2, roman: 'II', unlockLevel: 4, label: 'Treinada', powerBonusPct: 12 },
  { tier: 3, roman: 'III', unlockLevel: 7, label: 'Veterana', powerBonusPct: 26 },
  { tier: 4, roman: 'IV', unlockLevel: 10, label: 'Guarda Real', powerBonusPct: 42 },
  { tier: 5, roman: 'V', unlockLevel: 14, label: 'Elite', powerBonusPct: 60 },
  { tier: 6, roman: 'VI', unlockLevel: 18, label: 'Campeã', powerBonusPct: 82 },
  { tier: 7, roman: 'VII', unlockLevel: 22, label: 'Lendária', powerBonusPct: 110 },
];

const BARRACKS_POWER_CURVE = [
  400, 760, 1300, 2020, 3100,
  4720, 7060, 9400, 11740, 15140,
  18540, 22400, 26700, 31400, 36600,
  42300, 48500, 55300, 62800, 71000,
  80200, 90400, 101800, 114600, 130000,
] as const;

const UNIT_BASE_TIME_SECONDS: Record<TroopType, number> = {
  archer: 10,
  shield: 12,
  knight: 16,
};

const UNIT_BASE_ATTRS: Record<
  TroopType,
  { attack: number; defense: number; hp: number; lethality: number; speed: number; carry: number }
> = {
  archer: { attack: 10, defense: 3, hp: 5, lethality: 9, speed: 12, carry: 92 },
  shield: { attack: 6, defense: 11, hp: 14, lethality: 5, speed: 10, carry: 128 },
  knight: { attack: 16, defense: 8, hp: 11, lethality: 13, speed: 16, carry: 165 },
};

const UNIT_RECOMMENDED_ROLE: Record<TroopType, string> = {
  archer: 'Dano alto à distância — ótimo contra tropas pesadas.',
  shield: 'Alta defesa e vida — segura a linha de frente e carrega mais recursos.',
  knight: 'Ataque veloz e letalidade máxima — ideal para saques e rivais fortes.',
};

export function getUnitRoleSummary(type: TroopType): string {
  return UNIT_RECOMMENDED_ROLE[type];
}

/** Returns unlocked troop rank (1..7) for a given Quartel level. */
export function getBarracksUnlockedTroopTier(level: number): number {
  const lv = Math.max(0, Math.min(MAX_BUILDING_LEVEL, Math.floor(level)));
  let unlocked = 1;
  for (const m of BARRACKS_TIER_MILESTONES) {
    if (lv >= m.unlockLevel) unlocked = m.tier;
  }
  return unlocked;
}

/**
 * Exact Quartel stats by level (1..25), calibrated to match the reference
 * progression table: Lv 1 → 17 cap / 0.3% / 400 poder, Lv 5 → 35 / 1.3% / 3.100,
 * Lv 11 → 61 / 2.9% / 18.540.
 */
export function getBarracksStats(level: number): BarracksLevelStats {
  const lv = Math.max(1, Math.min(MAX_BUILDING_LEVEL, Math.floor(level)));
  const trainingCapacity = Math.round(13 + lv * 4.4);
  const trainingSpeedPct = Number((lv * 0.26).toFixed(1));
  const power = BARRACKS_POWER_CURVE[lv - 1] ?? BARRACKS_POWER_CURVE[BARRACKS_POWER_CURVE.length - 1];
  const unlockedTier = getBarracksUnlockedTroopTier(lv);

  return {
    level: lv,
    trainingCapacity,
    trainingSpeedPct,
    power,
    unlockedTier,
  };
}

/** Full 1..25 table for the Quartel "Detalhes" modal. */
export function getBarracksLevelTable(): BarracksLevelStats[] {
  return Array.from({ length: MAX_BUILDING_LEVEL }, (_, i) => getBarracksStats(i + 1));
}

/** Soldados por lote: o nível do Quartel mais os móveis do interior. */
export function getBarracksBatchCapacity(
  level: number,
  rt?: { furnitureLevels?: Record<string, number> }
): number {
  return getBarracksStats(level).trainingCapacity + getFurnitureCapacityBonus(rt);
}

/** Passive training speed bonus from player's alliance/keep context (always honest & real). */
export function getBonusTrainingSpeedPct(state: KingdomState): number {
  const keepLv = state.plots.centro?.level ?? 1;
  const keepBonus = Math.min(35, keepLv * 2);
  const allianceBonus = state.alliance ? 20 : 0;
  return keepBonus + allianceBonus;
}

/** Troop attributes shown inside the Quartel "Atributos" panel. */
export function getTroopAttributes(type: TroopType, barracksLevel: number): TroopAttributesSummary {
  const spec = TROOP_SPECS[type];
  const base = UNIT_BASE_ATTRS[type];
  const unlockedTier = getBarracksUnlockedTroopTier(Math.max(1, barracksLevel));
  const milestone =
    BARRACKS_TIER_MILESTONES.find((m) => m.tier === unlockedTier) ?? BARRACKS_TIER_MILESTONES[0];
  const mult = 1 + milestone.powerBonusPct / 100;

  return {
    power: Math.round(spec.power * mult),
    attack: Math.round(base.attack * mult),
    defense: Math.round(base.defense * mult),
    hp: Math.round(base.hp * mult),
    lethality: Math.round(base.lethality * mult),
    speed: base.speed,
    carry: Math.round(base.carry * (1 + (unlockedTier - 1) * 0.08)),
    unlockedTier,
  };
}

/** Computes how many soldiers of `type` can be trained right now. */
export function getMaxTrainableBatch(
  state: KingdomState,
  type: TroopType
): { capacity: number; byResources: number; maxBatch: number } {
  const barracksLv = state.plots.quartel?.level ?? 0;
  if (barracksLv <= 0) {
    return { capacity: 0, byResources: 0, maxBatch: 0 };
  }
  const capacity = getBarracksBatchCapacity(barracksLv, state.plots.quartel);
  const spec = TROOP_SPECS[type];
  const byGold = Math.floor(Math.max(0, state.gold) / spec.cost.gold);
  const byFood = Math.floor(Math.max(0, state.food) / spec.cost.food);
  const byResources = Math.min(byGold, byFood);
  return {
    capacity,
    byResources,
    maxBatch: Math.max(0, Math.min(capacity, byResources)),
  };
}

/** Formats duration in HH:MM:SS for the Quartel batch training preview. */
export function formatTrainingClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** Original vs speed-boosted batch training time preview. */
export function getBatchTrainingSeconds(
  type: TroopType,
  qty: number,
  barracksLevel: number,
  bonusSpeedPct = 0
): { rawSeconds: number; boostedSeconds: number; totalSpeedPct: number } {
  const count = Math.max(1, Math.floor(qty));
  const baseSpeed = barracksLevel > 0 ? getBarracksStats(barracksLevel).trainingSpeedPct : 0;
  const totalSpeedPct = Number((baseSpeed + Math.max(0, bonusSpeedPct)).toFixed(1));
  const rawSeconds = UNIT_BASE_TIME_SECONDS[type] * count;
  const boostedSeconds = Math.max(1, Math.round(rawSeconds / (1 + totalSpeedPct / 100)));
  return { rawSeconds, boostedSeconds, totalSpeedPct };
}

/** Contextual recommendations tailored to the player's current Quartel level & army balance. */
export function getBarracksRecommendations(
  state: KingdomState,
  selectedType: TroopType
): BarracksRecommendation[] {
  const recs: BarracksRecommendation[] = [];
  const barracksLv = state.plots.quartel?.level ?? 0;
  const keepLv = state.plots.centro?.level ?? 1;
  const troops = state.troops ?? { archer: 0, shield: 0, knight: 0 };
  const totalArmy = troops.archer + troops.shield + troops.knight;
  const myPower = armyPower(troops);
  const targetPower = botPower(Math.max(1, Math.min(25, keepLv)));

  if (barracksLv <= 0) {
    recs.push({
      id: 'build-barracks',
      tone: 'warn',
      title: 'Construa o Quartel para treinar tropas',
      detail: 'Sem o Quartel ativo, não é possível recrutar Arqueiros, Escudeiros ou Cavaleiros em lotes.',
    });
    return recs;
  }

  // Army composition tip
  const shieldRatio = totalArmy > 0 ? troops.shield / totalArmy : 0;
  const archerRatio = totalArmy > 0 ? troops.archer / totalArmy : 0;
  if (shieldRatio < 0.25 && selectedType !== 'shield') {
    recs.push({
      id: 'need-shields',
      tone: 'tip',
      title: 'Poucos Escudeiros na linha de frente',
      detail: 'Mantenha ao menos 25% de Escudeiros para proteger seus Arqueiros e aumentar a carga nas coletas.',
    });
  } else if (archerRatio < 0.25 && selectedType !== 'archer') {
    recs.push({
      id: 'need-archers',
      tone: 'tip',
      title: 'Reforce seus Arqueiros',
      detail: 'Arqueiros entregam ótimo custo-benefício em dano por recurso gasto nas batalhas.',
    });
  }

  // Next troop tier milestone
  const currentTier = getBarracksUnlockedTroopTier(barracksLv);
  const nextMilestone = BARRACKS_TIER_MILESTONES.find((m) => m.tier === currentTier + 1);
  if (nextMilestone) {
    recs.push({
      id: 'next-tier',
      tone: 'good',
      title: `Próximo grau: ${nextMilestone.label} (Grau ${nextMilestone.roman})`,
      detail: `Evolua o Quartel para o Nv ${nextMilestone.unlockLevel} para ganhar +${nextMilestone.powerBonusPct}% de atributos base e ampliar a capacidade de lote.`,
    });
  }

  // Power vs world enemies
  if (myPower < targetPower) {
    recs.push({
      id: 'power-gap',
      tone: 'warn',
      title: `Poder militar abaixo do esperado (${myPower.toLocaleString('pt-BR')} / ${targetPower.toLocaleString('pt-BR')})`,
      detail: 'Treine um lote agora para vencer castelos do seu nível no Mapa do Mundo com segurança.',
    });
  }

  return recs.slice(0, 2);
}
