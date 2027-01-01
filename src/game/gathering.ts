/**
 * Equipes no Mapa do Mundo: uma equipe sai do reino, trabalha numa roça (comida) ou num
 * garimpo (ouro), ou ataca uma base Bot, e volta com a carga. As mesmas regras valem na
 * web e no Roblox (o Roblox recebe estes números pelo módulo de dados do mundo).
 */
import { TROOP_SPECS, type KingdomState, type TroopType } from './kingdomState';

export type GatherKind = 'roca' | 'garimpo';
export type MarchKind = GatherKind | 'bot';
export type GatherResource = 'food' | 'gold';

export const GATHER_RULES = {
  /** Carga por nível do lugar. */
  perLevel: { roca: 60, garimpo: 80 } as Record<GatherKind, number>,
  /** Tempo de trabalho no lugar: base + nível × porNivel (segundos). */
  workBaseSeconds: 40,
  workPerLevelSeconds: 20,
  /** Viagem (ida ou volta): base + distância ÷ velocidade (segundos). */
  travelBaseSeconds: 10,
  travelStudsPerSecond: 12,
  /** Depois da equipe voltar, o lugar descansa antes de render de novo. */
  restSeconds: 300,
} as const;

/**
 * Bases Bot: a força cresce mais rápido que o saque, para as distantes pedirem um exército
 * de verdade. O ataque só sai se as tropas forem tão fortes quanto a base: sem sorte e sem
 * perder soldados nesta primeira versão.
 */
export const BOT_RULES = {
  /** Força = base + (nível-1) × linear + (nível-1)² × curva. */
  powerBase: 150,
  powerLinear: 120,
  powerCurve: 10,
  goldPerLevel: 60,
  foodPerLevel: 40,
  battleBaseSeconds: 20,
  battlePerLevelSeconds: 4,
  /** Tempo para a base se recompor depois de vencida. */
  restSeconds: 600,
  /** Quem você ataca continua inimigo por este tempo depois da última batalha. */
  rivalSeconds: 24 * 60 * 60,
  /** Ataque entre jogadores (só no Roblox): parte levada, no máximo o saque do Bot do mesmo nível. */
  raidShare: 0.1,
  /** Quem foi saqueado fica protegido por este tempo. */
  shieldSeconds: 8 * 60 * 60,
  /** Castelos abaixo deste nível não podem ser atacados por jogadores. */
  beginnerLevel: 5,
} as const;

/** Aliança de cada base Bot (`bot-1` é a primeira). */
export const BOT_ALLIANCES: Array<[string, string]> = [
  ['GVN', 'Bando do Gavião'],
  ['ZBR', 'Tropa do Zeca'],
  ['CPR', 'Guardas da Capoeira'],
  ['PLC', 'Clã Pedra Lascada'],
  ['TBR', 'Ordem do Tibúrcio'],
  ['CRC', 'Asas do Carcará'],
  ['JRD', 'Casa de Jurandir'],
  ['SNR', 'Legião Serra Negra'],
  ['SVR', 'Frota de Severino'],
  ['RVM', 'Trono Vermelho'],
  ['BLM', 'Arraial do Belmiro'],
  ['JRM', 'Vigias da Jurema'],
  ['TNH', 'Compadres do Curral'],
  ['BNC', 'Guarda da Bonança'],
  ['AUR', 'Sítio do Aurélio'],
  ['AMC', 'Moenda do Amâncio'],
  ['IRC', 'Bastião de Iracema'],
  ['FRZ', 'Porteira Ferraz'],
  ['NRB', 'Vigia de Norberto'],
  ['ZLM', 'Rancho da Zulmira'],
  ['BNT', 'Casa do Bento'],
  ['LSB', 'Tropa do Lisboa'],
  ['ARC', 'Forte Araçá'],
  ['PTG', 'Alto Potiguara'],
  ['PAI', 'Paiol do Juvenal'],
  ['RSA', 'Sentinela da Rosa'],
  ['PIT', 'Cercado Pitanga'],
  ['DND', 'Bivaque da Dandara'],
  ['NQM', 'Chácara Nhô Quim'],
  ['LEN', 'Lenhadores do Tião'],
  ['MQA', 'Torreão da Marquesa'],
  ['JNR', 'Posto Januário'],
  ['JOC', 'Reduto do Joca'],
  ['LIA', 'Atalaia da Lia'],
  ['DQJ', 'Guarda da Duquesa'],
  ['UBI', 'Império Ubirajara'],
  ['LRD', 'Arraial da Lurdes'],
  ['GRC', 'Porto Graciliano'],
  ['FIR', 'Cercado da Firmina'],
  ['ANA', 'Reduto Anacleto'],
  ['JQN', 'Forte Sá Joaquina'],
  ['NVD', 'Vigia do Nivaldo'],
  ['JTB', 'Paliçada Jatobá'],
  ['VSP', 'Engenho Vespasiano'],
  ['LDF', 'Rancho do Lindolfo'],
  ['QTR', 'Torre da Quitéria'],
  ['VDM', 'Bastião Valdomiro'],
  ['PRP', 'Casarão da Perpétua'],
  ['SBI', 'Toca do Sabiá'],
  ['IOL', 'Sítio da Iolanda'],
  ['TTU', 'Paiol do Tatu'],
  ['NBR', 'Mirante Buriti'],
  ['ARO', 'Curral Aroeira'],
  ['CAJ', 'Fortim do Cajá'],
  ['UBD', 'Atalaia do Ubaldo'],
  ['SCP', 'Porteira Sucupira'],
  ['MOE', 'Trincheira Moema'],
  ['BLR', 'Ducado Belarmino'],
  ['JCI', 'Rainha Jaci'],
  ['TOB', 'Almirantado Tobias'],
];

export function botAllianceTag(placeId: string): string | null {
  const m = /^bot-(\d+)$/.exec(placeId);
  return m ? (BOT_ALLIANCES[Number(m[1]) - 1]?.[0] ?? null) : null;
}

export function botPower(level: number): number {
  const n = level - 1;
  return BOT_RULES.powerBase + n * BOT_RULES.powerLinear + n * n * BOT_RULES.powerCurve;
}

/** Força do exército: só as tropas contam num ataque. */
export function armyPower(troops: Partial<Record<TroopType, number>> | undefined): number {
  return (Object.keys(TROOP_SPECS) as TroopType[]).reduce(
    (sum, type) => sum + (troops?.[type] ?? 0) * TROOP_SPECS[type].power,
    0
  );
}

/** Onde fica o seu Castelo no Mundo (sorteado): as viagens contam a partir dele. */
let home = { x: 0, z: 0 };
export function setWorldHome(x: number, z: number): void {
  home = { x, z };
}
export function getWorldHome(): { x: number; z: number } {
  return home;
}

export function attackPlan(level: number, x: number, z: number) {
  const travelSeconds = Math.round(
    GATHER_RULES.travelBaseSeconds + Math.hypot(x - home.x, z - home.z) / GATHER_RULES.travelStudsPerSecond
  );
  const workSeconds = BOT_RULES.battleBaseSeconds + level * BOT_RULES.battlePerLevelSeconds;
  return {
    power: botPower(level),
    gold: BOT_RULES.goldPerLevel * level,
    food: BOT_RULES.foodPerLevel * level,
    travelSeconds,
    workSeconds,
    totalSeconds: travelSeconds * 2 + workSeconds,
  };
}

export interface GatherMarch {
  placeId: string;
  kind: MarchKind;
  level: number;
  /** Carga da coleta; num ataque, o Ouro do saque. */
  amount: number;
  /** Comida do saque (só em ataque). */
  food?: number;
  /** Momentos em milissegundos: saída, chegada no lugar, saída do lugar e volta ao reino. */
  startedAt: number;
  arriveAt: number;
  leaveAt: number;
  returnAt: number;
}

export type MarchPhase = 'ida' | 'coletando' | 'volta';

export interface GatherSpot {
  id: string;
  kind: string;
  level: number;
  x: number;
  z: number;
}

export function isGatherKind(kind: unknown): kind is GatherKind {
  return kind === 'roca' || kind === 'garimpo';
}

export function isMarchKind(kind: unknown): kind is MarchKind {
  return kind === 'bot' || isGatherKind(kind);
}

export function gatherResource(kind: GatherKind): GatherResource {
  return kind === 'roca' ? 'food' : 'gold';
}

export function resourceLabel(kind: GatherKind): 'Comida' | 'Ouro' {
  return kind === 'roca' ? 'Comida' : 'Ouro';
}

/** Equipes de coleta ao mesmo tempo, conforme o nível do Castelo. */
export function maxGatherTeams(keepLevel: number): number {
  if (keepLevel >= 15) return 3;
  return keepLevel >= 5 ? 2 : 1;
}

export function gatherPlan(kind: GatherKind, level: number, x: number, z: number) {
  const travelSeconds = Math.round(
    GATHER_RULES.travelBaseSeconds + Math.hypot(x - home.x, z - home.z) / GATHER_RULES.travelStudsPerSecond
  );
  const workSeconds = GATHER_RULES.workBaseSeconds + level * GATHER_RULES.workPerLevelSeconds;
  return {
    amount: GATHER_RULES.perLevel[kind] * level,
    travelSeconds,
    workSeconds,
    totalSeconds: travelSeconds * 2 + workSeconds,
  };
}

export function marchPhase(march: GatherMarch, nowMs: number): MarchPhase {
  if (nowMs < march.arriveAt) return 'ida';
  return nowMs < march.leaveAt ? 'coletando' : 'volta';
}

/** Posição da equipe no caminho: 0 = no reino, 1 = no lugar. */
export function marchProgress(march: GatherMarch, nowMs: number): number {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const phase = marchPhase(march, nowMs);
  if (phase === 'ida') {
    return clamp((nowMs - march.startedAt) / Math.max(1, march.arriveAt - march.startedAt));
  }
  if (phase === 'coletando') return 1;
  return 1 - clamp((nowMs - march.leaveAt) / Math.max(1, march.returnAt - march.leaveAt));
}

export function startGathering(
  state: KingdomState,
  spot: GatherSpot,
  nowMs: number
): { ok: boolean; state: KingdomState; message: string } {
  const fail = (message: string) => ({ ok: false, state, message });
  if (!isGatherKind(spot.kind)) return fail('Este lugar não tem o que coletar.');
  const marches = state.marches ?? [];
  if (marches.some((m) => m.placeId === spot.id)) return fail('Já há uma equipe neste lugar.');
  const teams = maxGatherTeams(state.plots.centro?.level ?? 1);
  if (marches.length >= teams) return fail('Todas as equipes estão fora. Espere uma voltar.');
  if ((state.restingNodes?.[spot.id] ?? 0) > nowMs) return fail('Este lugar ainda está se recuperando.');

  const plan = gatherPlan(spot.kind, spot.level, spot.x, spot.z);
  const arriveAt = nowMs + plan.travelSeconds * 1000;
  const leaveAt = arriveAt + plan.workSeconds * 1000;
  const march: GatherMarch = {
    placeId: spot.id,
    kind: spot.kind,
    level: spot.level,
    amount: plan.amount,
    startedAt: nowMs,
    arriveAt,
    leaveAt,
    returnAt: leaveAt + plan.travelSeconds * 1000,
  };
  return {
    ok: true,
    state: { ...state, marches: [...marches, march] },
    message: 'Equipe a caminho.',
  };
}

export function startAttack(
  state: KingdomState,
  spot: GatherSpot,
  nowMs: number
): { ok: boolean; state: KingdomState; message: string } {
  const fail = (message: string) => ({ ok: false, state, message });
  if (spot.kind !== 'bot') return fail('Só dá para atacar uma base Bot.');
  const marches = state.marches ?? [];
  const allyTag = state.alliance?.tag;
  if (allyTag && botAllianceTag(spot.id) === allyTag) {
    return fail('Este reino é da sua aliança. Não dá para atacar um aliado.');
  }
  if (marches.some((m) => m.kind === 'bot')) return fail('Seu exército já está em um ataque.');
  const teams = maxGatherTeams(state.plots.centro?.level ?? 1);
  if (marches.length >= teams) return fail('Todas as equipes estão fora. Espere uma voltar.');
  if ((state.restingNodes?.[spot.id] ?? 0) > nowMs) return fail('Esta base ainda está se recompondo.');

  const plan = attackPlan(spot.level, spot.x, spot.z);
  const power = armyPower(state.troops);
  if (power < plan.power) {
    return fail(`Força insuficiente: ${power} de ${plan.power}. Treine mais tropas.`);
  }
  const arriveAt = nowMs + plan.travelSeconds * 1000;
  const leaveAt = arriveAt + plan.workSeconds * 1000;
  const march: GatherMarch = {
    placeId: spot.id,
    kind: 'bot',
    level: spot.level,
    amount: plan.gold,
    food: plan.food,
    startedAt: nowMs,
    arriveAt,
    leaveAt,
    returnAt: leaveAt + plan.travelSeconds * 1000,
  };
  return {
    ok: true,
    state: {
      ...state,
      marches: [...marches, march],
      rivals: { ...state.rivals, [spot.id]: leaveAt + BOT_RULES.rivalSeconds * 1000 },
    },
    message: 'Exército a caminho.',
  };
}

/** Manda a equipe certa para o lugar: coleta ou ataque. */
export function startMarch(state: KingdomState, spot: GatherSpot, nowMs: number) {
  return spot.kind === 'bot' ? startAttack(state, spot, nowMs) : startGathering(state, spot, nowMs);
}

/** Entrega a carga das equipes que já voltaram (também vale para quem ficou fora do jogo). */
export function finishGathering(
  state: KingdomState,
  nowMs: number
): { state: KingdomState; gold: number; food: number; messages: string[] } {
  const marches = state.marches ?? [];
  const back = marches.filter((m) => m.returnAt <= nowMs);
  if (back.length === 0) return { state, gold: 0, food: 0, messages: [] };

  let gold = 0;
  let food = 0;
  const messages: string[] = [];
  const restingNodes: Record<string, number> = {};
  for (const [id, until] of Object.entries(state.restingNodes ?? {})) {
    if (until > nowMs) restingNodes[id] = until;
  }
  for (const march of back) {
    if (march.kind === 'bot') {
      gold += march.amount;
      food += march.food ?? 0;
      messages.push(`Vitória! Saque: +${march.amount} Ouro e +${march.food ?? 0} Comida.`);
    } else {
      if (gatherResource(march.kind) === 'gold') gold += march.amount;
      else food += march.amount;
      messages.push(`Equipe de volta: +${march.amount} ${resourceLabel(march.kind)}.`);
    }
    const rest = march.kind === 'bot' ? BOT_RULES.restSeconds : GATHER_RULES.restSeconds;
    const restUntil = march.returnAt + rest * 1000;
    if (restUntil > nowMs) restingNodes[march.placeId] = restUntil;
  }
  return {
    state: {
      ...state,
      gold: state.gold + gold,
      food: state.food + food,
      marches: marches.filter((m) => m.returnAt > nowMs),
      restingNodes,
    },
    gold,
    food,
    messages,
  };
}

/** Limpa o que vier do arquivo salvo: só passa marcha completa e com números válidos. */
export function sanitizeGathering(
  rawMarches: unknown,
  rawResting: unknown,
  rawRivals?: unknown
): { marches: GatherMarch[]; restingNodes: Record<string, number>; rivals: Record<string, number> } {
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const marches: GatherMarch[] = [];
  for (const raw of Array.isArray(rawMarches) ? rawMarches.slice(0, 3) : []) {
    const m = raw as Partial<GatherMarch> | null;
    if (!m || typeof m.placeId !== 'string' || !isMarchKind(m.kind)) continue;
    if (![m.level, m.amount, m.startedAt, m.arriveAt, m.leaveAt, m.returnAt].every(num)) continue;
    marches.push({
      placeId: m.placeId,
      kind: m.kind,
      level: m.level!,
      amount: Math.min(
        Math.floor(m.amount!),
        (m.kind === 'bot' ? BOT_RULES.goldPerLevel : GATHER_RULES.perLevel[m.kind]) * 25
      ),
      ...(m.kind === 'bot' && num(m.food)
        ? { food: Math.min(Math.floor(m.food), BOT_RULES.foodPerLevel * 25) }
        : {}),
      startedAt: m.startedAt!,
      arriveAt: m.arriveAt!,
      leaveAt: m.leaveAt!,
      returnAt: m.returnAt!,
    });
  }
  const restingNodes: Record<string, number> = {};
  if (rawResting && typeof rawResting === 'object') {
    for (const [id, until] of Object.entries(rawResting as Record<string, unknown>)) {
      if (num(until)) restingNodes[id] = until;
    }
  }
  const rivals: Record<string, number> = {};
  if (rawRivals && typeof rawRivals === 'object') {
    for (const [id, until] of Object.entries(rawRivals as Record<string, unknown>)) {
      if (num(until)) rivals[id] = until;
    }
  }
  return { marches, restingNodes, rivals };
}
