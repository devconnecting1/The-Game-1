import { armyPower, botPower, maxGatherTeams } from './gathering';
import {
  MAX_AFK_SECONDS,
  isWorldUnlocked,
  PLOT_DEFINITIONS,
  TROOP_SPECS,
  computeResourceRatesPerMinute,
  getActiveConstructionCount,
  getMandatoryResourceOnboarding,
  getMaxBuilders,
  getPlotDef,
  getUpgradeCost,
  type AfkProgressReport,
  type KingdomState,
} from './kingdomState';

export type AfkRecommendationTone = 'good' | 'warn' | 'tip';
export type AfkActionTarget = 'onboarding' | 'city' | 'world' | 'troops';

export interface AfkRecommendation {
  id: string;
  tone: AfkRecommendationTone;
  title: string;
  detail: string;
  actionLabel?: string;
  actionTarget?: AfkActionTarget;
  /** Optional plot id to focus when navigating to 'city' or 'onboarding'. */
  focusPlotId?: string;
}

export interface AfkTotalsSummary {
  totalGold: number;
  totalFood: number;
  passiveGold: number;
  passiveFood: number;
  gatherGold: number;
  gatherFood: number;
  gatherCount: number;
  completedCount: number;
  completedLabels: string[];
  goldPerHour: number;
  foodPerHour: number;
}

/** Formats offline duration strictly as HH:MM:SS (e.g. 00:21:26 or 12:00:00). */
export function formatAfkClock(seconds: number): string {
  const clamped = Math.max(0, Math.min(MAX_AFK_SECONDS, Math.floor(Number.isFinite(seconds) ? seconds : 0)));
  const hh = Math.floor(clamped / 3600);
  const mm = Math.floor((clamped % 3600) / 60);
  const ss = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** Returns progress ratio in [0, 1] relative to the 12-hour offline cap. */
export function getAfkProgressRatio(cappedSeconds: number): number {
  if (!Number.isFinite(cappedSeconds) || cappedSeconds <= 0) return 0;
  return Math.min(1, cappedSeconds / MAX_AFK_SECONDS);
}

/** Aggregates real passive + gather/attack gains from an AFK report. */
export function summarizeAfkTotals(report: AfkProgressReport, state: KingdomState): AfkTotalsSummary {
  const rates = computeResourceRatesPerMinute(state);
  const passiveGold = Math.max(0, Math.floor(report.goldEarned || 0));
  const passiveFood = Math.max(0, Math.floor(report.foodEarned || 0));
  const gatherGold = Math.max(0, Math.floor(report.gatherGoldEarned || 0));
  const gatherFood = Math.max(0, Math.floor(report.gatherFoodEarned || 0));
  const completedLabels = (report.completedPlots ?? []).map((plotId) => getPlotDef(plotId)?.label ?? plotId);

  return {
    totalGold: passiveGold + gatherGold,
    totalFood: passiveFood + gatherFood,
    passiveGold,
    passiveFood,
    gatherGold,
    gatherFood,
    gatherCount: Math.max(0, Math.floor(report.gatherCount || 0)),
    completedCount: completedLabels.length,
    completedLabels,
    goldPerHour: Math.round(rates.goldPerMin * 60),
    foodPerHour: Math.round(rates.foodPerMin * 60),
  };
}

/** Builds up to 3 contextual, actionable recommendations from AFK earnings & current kingdom state. */
export function buildAfkRecommendations(
  report: AfkProgressReport,
  state: KingdomState
): AfkRecommendation[] {
  const recs: AfkRecommendation[] = [];
  const rates = computeResourceRatesPerMinute(state);
  const onboarding = getMandatoryResourceOnboarding(state);
  const maxBuilders = getMaxBuilders(state);
  const activeBuilds = getActiveConstructionCount(state);
  const freeBuilders = Math.max(0, maxBuilders - activeBuilds);
  const keepLv = state.plots.centro?.level ?? 1;
  const worldOpen = isWorldUnlocked(state);
  const totalTeams = maxGatherTeams(keepLv);
  const activeMarches = (state.marches ?? []).length;
  const idleTeams = Math.max(0, totalTeams - activeMarches);
  const totalEarned =
    (report.goldEarned || 0) +
    (report.foodEarned || 0) +
    (report.gatherGoldEarned || 0) +
    (report.gatherFoodEarned || 0);

  // 1. Warn if the kingdom produces nothing passively yet
  if (rates.goldPerMin <= 0 && rates.foodPerMin <= 0) {
    const focusId = onboarding.focusPlotId ?? 'moinho';
    recs.push({
      id: 'zero-production',
      tone: 'warn',
      title: 'Produção automática zerada',
      detail: 'Construa um Moinho, Serraria ou Fundição para acumular Ouro e Comida enquanto estiver fora.',
      actionLabel: 'Construir',
      actionTarget: onboarding.active ? 'onboarding' : 'city',
      focusPlotId: focusId,
    });
  } else if (onboarding.active && onboarding.focusPlotId) {
    const nextDef = getPlotDef(onboarding.focusPlotId);
    recs.push({
      id: 'onboarding-next',
      tone: 'tip',
      title: `Conclua os primeiros passos (${onboarding.completedCount}/${onboarding.totalCount})`,
      detail: onboarding.activeBuildId
        ? 'Há uma obra essencial em andamento. Acompanhe o término para liberar o restante da vila.'
        : `Construa ${nextDef?.label ?? 'a próxima obra'} para turbinar sua renda passiva nas próximas 12h.`,
      actionLabel: onboarding.activeBuildId ? 'Ver obra' : 'Construir',
      actionTarget: 'onboarding',
      focusPlotId: onboarding.activeBuildId ?? onboarding.focusPlotId,
    });
  }

  // 2. Highlight 12h cap reached
  if (report.wasCapped) {
    recs.push({
      id: 'afk-cap-hit',
      tone: 'warn',
      title: 'Limite de 12h off-line atingido',
      detail: 'O lucro automático parou em 12h. Volte antes desse prazo e evolua seus prédios de recurso para render mais por hora.',
    });
  }

  // 3. Free builder ready to spend earned resources
  if (freeBuilders > 0 && !onboarding.active) {
    const keepDef = getPlotDef('centro');
    const keepRt = state.plots.centro;
    const keepCost = keepDef && keepRt && keepRt.level < keepDef.maxLevel ? getUpgradeCost(keepDef, keepRt.level, keepRt) : null;

    if (keepDef && keepCost && state.gold >= keepCost.gold && state.food >= keepCost.food) {
      recs.push({
        id: 'upgrade-keep',
        tone: 'good',
        title: `Castelo pronto para Nível ${(keepRt?.level ?? 1) + 1}`,
        detail: `Construtor livre (${freeBuilders}/${maxBuilders}). Com o lucro acumulado, você já pode evoluir o Centro da Vila e liberar melhorias.`,
        actionLabel: 'Ver Castelo',
        actionTarget: 'city',
        focusPlotId: 'centro',
      });
    } else {
      const upgradeCandidate = PLOT_DEFINITIONS.find((def) => {
        const rt = state.plots[def.id];
        if (!rt || rt.level <= 0 || rt.level >= def.maxLevel || rt.construction) return false;
        if (def.kind !== 'windmill' && def.kind !== 'sawmill' && def.kind !== 'smelter' && def.kind !== 'kitchen') return false;
        const cost = getUpgradeCost(def, rt.level, rt);
        return state.gold >= cost.gold && state.food >= cost.food;
      });
      if (upgradeCandidate) {
        const nextLv = (state.plots[upgradeCandidate.id]?.level ?? 1) + 1;
        recs.push({
          id: `upgrade-${upgradeCandidate.id}`,
          tone: 'good',
          title: `Construtor livre (${freeBuilders}/${maxBuilders})`,
          detail: `Aproveite os recursos para evoluir ${upgradeCandidate.label} ao Nv ${nextLv} e aumentar sua renda off-line.`,
          actionLabel: 'Melhorar',
          actionTarget: 'city',
          focusPlotId: upgradeCandidate.id,
        });
      }
    }
  }

  // 4. Idle gather/attack teams on World Map
  if (worldOpen && idleTeams > 0 && recs.length < 3) {
    recs.push({
      id: 'idle-teams',
      tone: totalEarned > 0 ? 'tip' : 'good',
      title: `${idleTeams}/${totalTeams} ${idleTeams === 1 ? 'equipe livre' : 'equipes livres'} no Mundo`,
      detail: 'Envie equipes para coletar Ouro ou Comida antes de sair — elas continuam voltando mesmo off-line.',
      actionLabel: 'Abrir Mundo',
      actionTarget: 'world',
    });
  }

  // 5. Troop training suggestion if player can afford knights/shields and power is modest
  if (recs.length < 3) {
    const myPower = armyPower(state.troops);
    const affordableKnight = state.gold >= TROOP_SPECS.knight.cost.gold && state.food >= TROOP_SPECS.knight.cost.food;
    const affordableArcher = state.gold >= TROOP_SPECS.archer.cost.gold && state.food >= TROOP_SPECS.archer.cost.food;
    const targetLv = Math.max(1, Math.min(25, keepLv));
    if ((affordableKnight || affordableArcher) && myPower < botPower(targetLv) * 1.1) {
      const troopName = affordableKnight ? TROOP_SPECS.knight.name : TROOP_SPECS.archer.name;
      recs.push({
        id: 'train-troops',
        tone: 'tip',
        title: `Reforce seu exército (${myPower.toLocaleString('pt-BR')} poder)`,
        detail: worldOpen
          ? `Você já tem recursos para treinar ${troopName} e enfrentar castelos rivais no Mapa do Mundo.`
          : `Você já tem recursos para treinar ${troopName} e reforçar a defesa do reino.`,
        actionLabel: 'Treinar tropas',
        actionTarget: 'troops',
      });
    }
  }

  // 6. Fallback encouragement if everything is busy and healthy
  if (recs.length === 0) {
    recs.push({
      id: 'steady-growth',
      tone: 'good',
      title: 'Reino operando a todo vapor',
      detail: 'Suas construções e equipes estão em andamento. Volte em menos de 12h para recolher o próximo ciclo completo.',
    });
  }

  return recs.slice(0, 3);
}
