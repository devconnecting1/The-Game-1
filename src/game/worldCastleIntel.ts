/**
 * Informações detalhadas de castelos no Mapa do Mundo (web-only):
 * perfis de governador, relatório de espionagem, bônus da cidade,
 * prévia visitável de bases Bot e recomendações contextuais baseadas
 * nas regras reais de kingdomState.ts e gathering.ts.
 */
import { CASTLE_THEMES, type CastleTier } from './castleTheme';
import {
  armyPower,
  attackPlan,
  BOT_RULES,
  botPower,
  GATHER_RULES,
  maxGatherTeams,
} from './gathering';
import {
  ALLIANCE_UNLOCK_KEEP_LEVEL,
  computeKingdomTotals,
  computeResourceRatesPerMinute,
  getAllianceBonusPercent,
  getMandatoryResourceOnboarding,
  getMaxBuilders,
  getVisualTier,
  GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  TERRENO_UNLOCK_KEEP_LEVEL,
  TOWER_SPECS,
  TROOP_SPECS,
  type KingdomState,
  type TowerType,
  type TroopType,
} from './kingdomState';
import { hash2 } from './sceneTypes';
import {
  cityTier,
  getRegion,
  getWorldCoords,
  REGION_NAMES,
  type WorldPlace,
} from './worldMapSpec';

export interface CastleEquipmentSlot {
  id: 'elmo' | 'colar' | 'armadura' | 'calca' | 'anel' | 'arma';
  label: string;
  tier: CastleTier;
  stars: number;
  gems: number;
  accent: 'azul' | 'verde' | 'amarelo';
}

export type CastleRelation = 'enemy' | 'neutral' | 'ally' | 'friend';

export interface CastleRelationStyle {
  id: CastleRelation;
  label: string;
  shortLabel: string;
  reason: string;
  badgeBg: [number, number, number];
  tagBg: [number, number, number];
  text: [number, number, number];
  border: [number, number, number];
}

/**
 * Paleta única compartilhada entre Web e Roblox para a cor de fundo do username
 * dos castelos no Mapa do Mundo:
 * - Vermelho: inimigo/rival (atacou você, você atacou ou aliança rival)
 * - Cinza: neutro (tranquilo, nem aliado nem inimigo)
 * - Azul claro: aliado da mesma aliança
 * - Amarelo: amigo do Roblox
 */
export const CASTLE_RELATION_STYLES: Record<CastleRelation, CastleRelationStyle> = {
  enemy: {
    id: 'enemy',
    label: 'Inimigo / Rival',
    shortLabel: 'Inimigo',
    reason: 'Combate recente ou aliança rival.',
    badgeBg: [168, 50, 42],
    tagBg: [122, 34, 28],
    text: [255, 232, 228],
    border: [240, 198, 192],
  },
  neutral: {
    id: 'neutral',
    label: 'Neutro',
    shortLabel: 'Neutro',
    reason: 'Sem guerra nem aliança. Situação tranquila.',
    badgeBg: [92, 99, 108],
    tagBg: [72, 79, 88],
    text: [244, 246, 248],
    border: [220, 226, 232],
  },
  ally: {
    id: 'ally',
    label: 'Aliado da Aliança',
    shortLabel: 'Aliado',
    reason: 'Aliado da mesma aliança.',
    badgeBg: [43, 122, 176],
    tagBg: [104, 194, 239],
    text: [15, 46, 70],
    border: [220, 244, 255],
  },
  friend: {
    id: 'friend',
    label: 'Amigo do Roblox',
    shortLabel: 'Amigo',
    reason: 'Seu amigo no Roblox.',
    badgeBg: [198, 144, 14],
    tagBg: [248, 207, 72],
    text: [68, 42, 4],
    border: [255, 246, 200],
  },
};

export interface CastleProfile {
  placeId: string;
  isOwn: boolean;
  governorName: string;
  castleName: string;
  governorId: string;
  allianceTag: string | null;
  allianceName: string;
  kingdomNumber: number;
  level: number;
  tier: CastleTier;
  tierName: string;
  power: number;
  kills: number;
  baseLikes: number;
  coords: { x: number; y: number };
  regionName: string;
  equipment: CastleEquipmentSlot[];
  paletteSeed: number;
  relation: CastleRelation;
}

export interface CastleRecommendation {
  id: string;
  tone: 'ok' | 'warn' | 'info' | 'tip';
  title: string;
  detail: string;
  actionLabel?: string;
  actionTarget?: 'troops' | 'city' | 'keep' | 'scout' | 'visuals' | 'gather' | 'bonuses';
}

export interface CastleScoutReport {
  placeId: string;
  castleName: string;
  level: number;
  tier: CastleTier;
  enemyPower: number;
  playerArmyPower: number;
  powerGap: number;
  canWin: boolean;
  winRatio: number;
  wallTier: CastleTier;
  estimatedTroops: Record<TroopType, number>;
  towerSummary: Array<{ type: TowerType; name: string; count: number; level: number }>;
  lootGold: number;
  lootFood: number;
  travelRoundTripSeconds: number;
  battleSeconds: number;
  totalSeconds: number;
  restSeconds: number;
  recommendedTraining: Array<{ type: TroopType; name: string; count: number; goldCost: number; foodCost: number }>;
  restingRemainingMs: number;
  recommendations: CastleRecommendation[];
}

export interface CityBonusSummary {
  keepLevel: number;
  tier: CastleTier;
  tierName: string;
  wallTier: CastleTier;
  foodPerMin: number;
  goldPerMin: number;
  population: number;
  populationCap: number;
  totalPower: number;
  armyPower: number;
  armyDps: number;
  towerDps: number;
  activeBuilders: number;
  maxBuilders: number;
  activeTeams: number;
  maxTeams: number;
  allianceName: string | null;
  allianceTag: string | null;
  allianceBonusPct: number;
  keepHp: number;
  maxKeepHp: number;
}

export interface WorldSocialPrefs {
  favorites: string[];
  likes: Record<string, boolean>;
  relations: Record<string, CastleRelation>;
}

const STORAGE_KEY = 'kingshot_world_social_v1';

/**
 * Valida usernames fictícios no estilo Roblox:
 * - 8 a 20 caracteres
 * - Apenas letras ASCII, números e no máximo 1 sublinhado (_)
 * - Não pode conter apenas números
 * - Sem espaços, pontos ou emojis
 */
export function isValidRobloxStyleUsername(username: string): boolean {
  if (!/^[A-Za-z0-9_]{8,20}$/.test(username)) return false;
  const underscores = (username.match(/_/g) ?? []).length;
  if (underscores > 1) return false;
  if (/^[0-9_]+$/.test(username)) return false;
  return true;
}

const BOT_ALLIANCES: Array<[string, string]> = [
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
];

/** Usernames fictícios (8–20 caracteres, sem nomes reais, máx. 1 underscore). */
const BOT_GOVERNORS = [
  'Kaelen_V94',
  'Torvald88x',
  'Zephira_21',
  'Bravusk_77',
  'Solarys42k',
  'Mirella_9K',
  'VaelorX194',
  'Nyxion_703',
  'Aldric55rz',
  'Drakmor_99',
  'Belmiro_07',
  'Jurema88sp',
  'Tonho99rj',
  'Bonanca_33',
  'Aurelio_RJ',
  'Amancio72x',
  'Iracema_55',
  'ChicoFerraz1',
  'Norberto_84',
  'Zulmira_63',
  'VeioBento22',
  'Major_Lisboa',
  'Araca_Forte9',
  'Potiguar_41',
];

/** Estado diplomático inicial (determinístico e idêntico no Web e Roblox). */
const BOT_BASE_RELATIONS: CastleRelation[] = [
  'neutral', // Kaelen_V94 (Lv 2) — tranquilo (cinza)
  'friend',  // Torvald88x (Lv 4) — amigo do Roblox (amarelo)
  'ally',    // Zephira_21 (Lv 6) — aliado da aliança (azul claro)
  'enemy',   // Bravusk_77 (Lv 9) — aliança rival (vermelho)
  'neutral', // Solarys42k (Lv 11)
  'neutral', // Mirella_9K (Lv 14)
  'enemy',   // VaelorX194 (Lv 16) — rival (vermelho)
  'ally',    // Nyxion_703 (Lv 19) — aliado (azul claro)
  'neutral', // Aldric55rz (Lv 22)
  'enemy',   // Drakmor_99 (Lv 25) — rival (vermelho)
];

/** Retorna o username fictício do jogador para um lugar do mapa. */
export function getBotUsername(place: WorldPlace): string {
  return BOT_GOVERNORS[botIndex(place)] ?? 'Valen_0091';
}

/** Retorna o status diplomático padrão (antes de combates ou escolhas manuais). */
export function getDefaultBotRelation(place: WorldPlace): CastleRelation {
  return BOT_BASE_RELATIONS[botIndex(place)] ?? 'neutral';
}

/**
 * Resolve o status diplomático real do castelo levando em conta:
 * 1. Amizade no Roblox ou marcação manual como amigo → amarelo
 * 2. Combate ativo / ataque recente / rivalidade manual → vermelho
 * 3. Mesma aliança do jogador ou aliado manual → azul claro
 * 4. Marcação manual neutra ou padrão do mapa → cinza
 */
export function resolveCastleRelation(
  place: WorldPlace,
  state: KingdomState,
  overrides?: Record<string, CastleRelation>,
  nowMs = Date.now(),
  isRobloxFriend = false
): CastleRelation {
  if (place.kind === 'cidade') return 'ally';
  if (isRobloxFriend) return 'friend';
  const manual = overrides?.[place.id];
  if (manual === 'friend') return 'friend';
  const attackedRecently =
    (state.marches ?? []).some((m) => m.placeId === place.id) ||
    (state.restingNodes?.[place.id] ?? 0) > nowMs;
  if (attackedRecently || manual === 'enemy') return 'enemy';
  const botTag = BOT_ALLIANCES[botIndex(place)][0];
  if ((state.alliance && state.alliance.tag === botTag) || manual === 'ally') {
    return 'ally';
  }
  if (manual === 'neutral') return 'neutral';
  return getDefaultBotRelation(place);
}

function botIndex(place: WorldPlace): number {
  const m = /^bot-(\d+)$/.exec(place.id);
  if (m) {
    const idx = Number(m[1]) - 1;
    if (idx >= 0 && idx < BOT_ALLIANCES.length) return idx;
  }
  return Math.abs(Math.round(place.x * 7 + place.z * 13)) % BOT_ALLIANCES.length;
}

function buildEquipmentForLevel(level: number, seed: number): CastleEquipmentSlot[] {
  const baseTier = cityTier(level);
  const slotDefs: Array<{
    id: CastleEquipmentSlot['id'];
    label: string;
    accent: CastleEquipmentSlot['accent'];
  }> = [
    { id: 'elmo', label: 'Elmo', accent: 'azul' },
    { id: 'colar', label: 'Amuleto', accent: 'azul' },
    { id: 'armadura', label: 'Armadura', accent: 'verde' },
    { id: 'calca', label: 'Grevas', accent: 'verde' },
    { id: 'anel', label: 'Anel', accent: 'amarelo' },
    { id: 'arma', label: 'Arma', accent: 'amarelo' },
  ];
  return slotDefs.map((slot, i) => {
    const roll = hash2(seed + i * 11, level, 71);
    const tierOffset = roll > 0.78 && baseTier < 5 ? 1 : roll < 0.14 && baseTier > 1 ? -1 : 0;
    const tier = Math.min(5, Math.max(1, baseTier + tierOffset)) as CastleTier;
    const stars = Math.min(5, Math.max(1, Math.ceil(level / 5)));
    const gems = Math.min(3, Math.max(1, Math.ceil((level + i) / 9)));
    return {
      id: slot.id,
      label: slot.label,
      tier,
      stars,
      gems,
      accent: slot.accent,
    };
  });
}

function formatNumericId(seedA: number, seedB: number): string {
  const raw = Math.floor(10_000_000 + hash2(seedA, seedB, 99) * 89_000_000);
  return String(raw);
}

/** Constrói o perfil de governador do seu próprio reino. */
export function buildOwnCastleProfile(state: KingdomState): CastleProfile {
  const level = state.plots.centro?.level ?? 1;
  const tier = cityTier(level);
  const totals = computeKingdomTotals(state);
  const allianceTag = state.alliance?.tag ?? null;
  const allianceName = state.alliance
    ? `[${state.alliance.tag}] ${state.alliance.name}`
    : 'Nenhuma';
  const botPowerHint = Math.floor(totals.power * 0.4 + level * 120);
  return {
    placeId: 'cidade',
    isOwn: true,
    governorName: 'Governador',
    castleName: 'Seu reino',
    governorId: '10000191',
    allianceTag,
    allianceName,
    kingdomNumber: 1,
    level,
    tier,
    tierName: CASTLE_THEMES[tier].name,
    power: totals.power,
    kills: botPowerHint,
    baseLikes: 12 + level * 3,
    coords: getWorldCoords(0, 0),
    regionName: REGION_NAMES[getRegion(0, 0)],
    equipment: buildEquipmentForLevel(level, 191),
    paletteSeed: 0,
    relation: 'ally',
  };
}

/** Constrói um perfil determinístico para qualquer castelo de jogador fictício no Mapa do Mundo. */
export function buildBotCastleProfile(
  place: WorldPlace,
  relation?: CastleRelation
): CastleProfile {
  const idx = botIndex(place);
  const tier = cityTier(place.level);
  const [tag, rawAlliance] = BOT_ALLIANCES[idx];
  const governorName = BOT_GOVERNORS[idx] ?? 'Valen_0091';
  const power = botPower(place.level);
  const likes = Math.floor(18 + place.level * 11 + hash2(idx, place.level, 53) * 40);
  const kills = Math.floor(power * 2.4 + place.level * 380);
  return {
    placeId: place.id,
    isOwn: false,
    governorName,
    castleName: place.name ?? governorName,
    governorId: formatNumericId(idx + 17, place.level * 13),
    allianceTag: tag,
    allianceName: `[${tag}] ${rawAlliance}`,
    kingdomNumber: 1,
    level: place.level,
    tier,
    tierName: CASTLE_THEMES[tier].name,
    power,
    kills,
    baseLikes: likes,
    coords: getWorldCoords(place.x, place.z),
    regionName: REGION_NAMES[getRegion(place.x, place.z)],
    equipment: buildEquipmentForLevel(place.level, idx * 17 + 7),
    paletteSeed: idx + 1,
    relation: relation ?? getDefaultBotRelation(place),
  };
}

/** Reparte a força de uma base Bot em tropas coerentes para o relatório de espionagem. */
function estimateBotTroops(level: number, targetPower: number): Record<TroopType, number> {
  const knightShare = level >= 12 ? 0.36 : level >= 6 ? 0.22 : 0.08;
  const shieldShare = level >= 8 ? 0.34 : 0.38;
  const knight = Math.floor((targetPower * knightShare) / TROOP_SPECS.knight.power);
  const shield = Math.floor((targetPower * shieldShare) / TROOP_SPECS.shield.power);
  const used = knight * TROOP_SPECS.knight.power + shield * TROOP_SPECS.shield.power;
  const remaining = Math.max(0, targetPower - used);
  const archer = Math.max(1, Math.ceil(remaining / TROOP_SPECS.archer.power));
  return { archer, shield, knight };
}

function recommendedTrainingForGap(gap: number): CastleScoutReport['recommendedTraining'] {
  if (gap <= 0) return [];
  const options: TroopType[] = ['archer', 'shield', 'knight'];
  return options.map((type) => {
    const spec = TROOP_SPECS[type];
    const count = Math.ceil(gap / spec.power);
    return {
      type,
      name: spec.name,
      count,
      goldCost: count * spec.cost.gold,
      foodCost: count * spec.cost.food,
    };
  });
}

function buildTowerSummaryForLevel(level: number): CastleScoutReport['towerSummary'] {
  const count = Math.min(5, Math.max(1, Math.ceil(level / 5)));
  const towerLv = Math.max(1, Math.round(level * 0.8));
  const result: CastleScoutReport['towerSummary'] = [];
  const types: TowerType[] =
    level >= 15 ? ['cannon', 'ballista', 'arrow'] : level >= 6 ? ['ballista', 'arrow'] : ['arrow'];
  types.forEach((type, i) => {
    const share = i === 0 ? Math.ceil(count / types.length) : Math.floor(count / types.length);
    if (share > 0) {
      result.push({
        type,
        name: TOWER_SPECS[type].name,
        count: share,
        level: towerLv,
      });
    }
  });
  return result;
}

/** Formata segundos em m:ss ou h:mm. */
export function formatShortDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h${String(m).padStart(2, '0')}`;
  }
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Gera recomendações específicas e acionáveis considerando o status diplomático. */
export function buildBotRecommendations(
  place: WorldPlace,
  state: KingdomState,
  nowMs: number,
  relation?: CastleRelation
): CastleRecommendation[] {
  const recs: CastleRecommendation[] = [];
  const plan = attackPlan(place.level, place.x, place.z);
  const myPower = armyPower(state.troops);
  const keepLv = state.plots.centro?.level ?? 1;
  const marches = state.marches ?? [];
  const teamTotal = maxGatherTeams(keepLv);
  const restMs = Math.max(0, (state.restingNodes?.[place.id] ?? 0) - nowMs);
  const gap = plan.power - myPower;
  const ratio = plan.power > 0 ? myPower / plan.power : 1;
  const activeOnThis = marches.find((m) => m.placeId === place.id);
  const busyAttacking = marches.some((m) => m.kind === 'bot' && m.placeId !== place.id);
  const rel = relation ?? resolveCastleRelation(place, state, undefined, nowMs);

  // Orientação diplomática prioritária (cor do username no Mapa)
  if (rel === 'friend') {
    recs.push({
      id: 'rel-friend',
      tone: 'ok',
      title: 'Amigo do Roblox',
      detail: 'Recomendado manter a paz: visite a ilha ou curta o perfil em vez de atacar.',
    });
  } else if (rel === 'ally') {
    recs.push({
      id: 'rel-ally',
      tone: 'info',
      title: 'Aliado da sua aliança',
      detail: 'Evite atacar aliados. Use a espionagem apenas para comparar forças.',
    });
  } else if (rel === 'enemy') {
    recs.push({
      id: 'rel-enemy',
      tone: 'warn',
      title: 'Inimigo / Aliança rival',
      detail: 'Hostilidade ativa ou recente. Reforce sua muralha ou planeje o contra-ataque.',
    });
  } else {
    recs.push({
      id: 'rel-neutral',
      tone: 'tip',
      title: 'Reino neutro e tranquilo',
      detail: 'Sem guerra nem aliança. Espione antes de decidir atacar ou fazer amizade.',
      actionLabel: 'Espionar',
      actionTarget: 'scout',
    });
  }

  if (activeOnThis) {
    recs.push({
      id: 'active-march',
      tone: 'info',
      title: 'Exército já em operação',
      detail: `Aguarde o retorno para receber +${plan.gold} Ouro e +${plan.food} Comida.`,
    });
  } else if (restMs > 0) {
    recs.push({
      id: 'resting',
      tone: 'info',
      title: 'Castelo em recuperação',
      detail: `Este reino já foi saqueado e volta em ${formatShortDuration(restMs / 1000)}. Escolha outro alvo.`,
    });
  } else if (rel === 'friend' || rel === 'ally') {
    // Não pressionar o jogador a atacar amigos/aliados
    recs.push({
      id: 'peace-power',
      tone: 'tip',
      title: `Comparação de força (${Math.round(ratio * 100)}%)`,
      detail:
        gap > 0
          ? `O reino dele está ${gap.toLocaleString('pt-BR')} de poder acima do seu exército.`
          : 'Seu exército está no nível ou acima deste aliado.',
    });
  } else if (gap > 0) {
    const knights = Math.ceil(gap / TROOP_SPECS.knight.power);
    const archers = Math.ceil(gap / TROOP_SPECS.archer.power);
    recs.push({
      id: 'train-more',
      tone: 'warn',
      title: `Faltam ${gap.toLocaleString('pt-BR')} de poder`,
      detail: `Treine +${archers} Arqueiros ou +${knights} Cavaleiros para vencer sem perdas.`,
      actionLabel: 'Treinar tropas',
      actionTarget: 'troops',
    });
  } else if (busyAttacking) {
    recs.push({
      id: 'busy-army',
      tone: 'info',
      title: 'Exército ocupado em outro ataque',
      detail: 'Você já tem poder suficiente aqui. Assim que a marcha atual voltar, ataque.',
    });
  } else if (marches.length >= teamTotal) {
    recs.push({
      id: 'teams-full',
      tone: 'warn',
      title: `Todas as ${teamTotal} equipes estão fora`,
      detail:
        keepLv < 5
          ? 'Evolua o Castelo até o Nível 5 para liberar a 2ª equipe.'
          : keepLv < 15
            ? 'Evolua o Castelo até o Nível 15 para liberar a 3ª equipe.'
            : 'Aguarde uma equipe retornar ao reino.',
      actionLabel: keepLv < 15 ? 'Ir ao Castelo' : undefined,
      actionTarget: keepLv < 15 ? 'city' : undefined,
    });
  } else {
    const advantage = Math.round((ratio - 1) * 100);
    recs.push({
      id: 'ready-attack',
      tone: 'ok',
      title: advantage >= 25 ? 'Vitória fácil recomendada' : 'Ataque viável agora',
      detail:
        advantage > 0
          ? `Suas tropas têm +${advantage}% de vantagem. Saque: ${plan.gold} Ouro e ${plan.food} Comida.`
          : `Força exata para vencer. Saque: ${plan.gold} Ouro e ${plan.food} Comida.`,
    });
  }

  // Dica de logística / distância
  if (plan.travelSeconds >= 45) {
    recs.push({
      id: 'long-trip',
      tone: 'tip',
      title: `Marcha longa (${formatShortDuration(plan.totalSeconds)})`,
      detail: 'Espione antes de sair para conferir defesas e garantir o melhor custo-benefício.',
      actionLabel: 'Espionar',
      actionTarget: 'scout',
    });
  } else {
    recs.push({
      id: 'short-trip',
      tone: 'tip',
      title: `Alvo próximo (${formatShortDuration(plan.totalSeconds)})`,
      detail: `Retorno rápido em ${getRegion(place.x, place.z) === 'campo' ? 'Campos Gerais' : REGION_NAMES[getRegion(place.x, place.z)]}.`,
    });
  }

  // Recomendação sobre nível de castelo
  if (place.level >= keepLv + 4 && gap > 0) {
    recs.push({
      id: 'castle-gap',
      tone: 'tip',
      title: `Base ${place.level - keepLv} níveis acima do seu Castelo`,
      detail: 'Evolua o Quartel e o Castelo para aumentar seu limite e ritmo de treino.',
      actionLabel: 'Voltar à vila',
      actionTarget: 'city',
    });
  }

  return recs.slice(0, 3);
}

/** Relatório completo de espionagem de um castelo rival ou neutro. */
export function buildBotScoutReport(
  place: WorldPlace,
  state: KingdomState,
  nowMs: number,
  relation?: CastleRelation
): CastleScoutReport {
  const plan = attackPlan(place.level, place.x, place.z);
  const playerPower = armyPower(state.troops);
  const gap = Math.max(0, plan.power - playerPower);
  const restMs = Math.max(0, (state.restingNodes?.[place.id] ?? 0) - nowMs);
  const username = getBotUsername(place);
  return {
    placeId: place.id,
    castleName: place.name ?? username,
    level: place.level,
    tier: cityTier(place.level),
    enemyPower: plan.power,
    playerArmyPower: playerPower,
    powerGap: gap,
    canWin: playerPower >= plan.power,
    winRatio: plan.power > 0 ? playerPower / plan.power : 1,
    wallTier: cityTier(place.level),
    estimatedTroops: estimateBotTroops(place.level, plan.power),
    towerSummary: buildTowerSummaryForLevel(place.level),
    lootGold: plan.gold,
    lootFood: plan.food,
    travelRoundTripSeconds: plan.travelSeconds * 2,
    battleSeconds: plan.workSeconds,
    totalSeconds: plan.totalSeconds,
    restSeconds: BOT_RULES.restSeconds,
    recommendedTraining: recommendedTrainingForGap(gap),
    restingRemainingMs: restMs,
    recommendations: buildBotRecommendations(place, state, nowMs, relation),
  };
}

/** Gera um estado de reino somente leitura escalado ao nível da base Bot para "Visitar a Ilha". */
export function buildBotPreviewKingdom(place: WorldPlace): KingdomState {
  const lv = Math.max(1, Math.min(25, Math.round(place.level)));
  const idx = botIndex(place);
  const [tag, rawAlliance] = BOT_ALLIANCES[idx];
  const troops = estimateBotTroops(lv, botPower(lv));
  const sub = (delta: number) => Math.max(0, lv - delta);
  const unlockedTerreno = lv >= TERRENO_UNLOCK_KEEP_LEVEL;
  const unlockedGlobais = lv >= GLOBAL_AREA_UNLOCK_KEEP_LEVEL;
  const towerLv = Math.max(1, Math.round(lv * 0.8));

  return {
    stage: lv >= 10 ? 'expanded' : 'starter',
    gold: BOT_RULES.goldPerLevel * lv * 3,
    food: BOT_RULES.foodPerLevel * lv * 3,
    keepHp: 100,
    maxKeepHp: 100,
    wallBuilt: true,
    wallLevel: lv,
    troops,
    plots: {
      centro: { level: lv },
      cozinha: { level: Math.max(1, sub(1)) },
      casa1: { level: Math.max(1, sub(2)) },
      casa2: { level: lv >= 3 ? Math.max(1, sub(3)) : 0 },
      moinho: { level: Math.max(1, sub(1)) },
      salao: { level: lv >= 4 ? Math.max(1, sub(2)) : 0 },
      serraria: { level: Math.max(1, sub(2)) },
      fundicao: { level: lv >= 3 ? Math.max(1, sub(2)) : 0 },
      quartel: { level: Math.max(1, sub(1)) },
      casa3: { level: lv >= 7 ? sub(4) : 0 },
      casa4: { level: lv >= 11 ? sub(6) : 0 },
      torre1: { level: towerLv, towerType: lv >= 15 ? 'cannon' : lv >= 6 ? 'ballista' : 'arrow' },
      torre2: { level: lv >= 4 ? Math.max(1, towerLv - 1) : 0, towerType: lv >= 8 ? 'ballista' : 'arrow' },
      torre3: { level: lv >= 8 ? Math.max(1, towerLv - 2) : 0, towerType: 'arrow' },
      torre4: { level: lv >= 14 ? Math.max(1, towerLv - 2) : 0, towerType: 'ballista' },
      torre5: { level: lv >= 18 ? Math.max(1, towerLv - 3) : 0, towerType: 'cannon' },
      terreno1: { level: unlockedTerreno ? Math.max(1, sub(4)) : 0, resourceKind: 'windmill' },
      terreno2: { level: unlockedTerreno ? Math.max(1, sub(5)) : 0, resourceKind: 'smelter' },
      terreno3: { level: unlockedTerreno ? Math.max(1, sub(6)) : 0, resourceKind: 'sawmill' },
      terreno4: { level: lv >= 15 ? Math.max(1, sub(7)) : 0, resourceKind: 'windmill' },
      terreno5: { level: lv >= 19 ? Math.max(1, sub(9)) : 0, resourceKind: 'smelter' },
      terreno6: { level: lv >= 23 ? Math.max(1, sub(11)) : 0, resourceKind: 'sawmill' },
      placar: { level: unlockedGlobais ? 1 : 0 },
      alianca: { level: unlockedTerreno ? 1 : 0 },
    },
    alliance: {
      name: rawAlliance,
      tag,
      level: Math.min(5, Math.max(1, cityTier(lv))),
      exp: 60 + lv * 10,
      expNeeded: 300,
      members: 4 + Math.min(18, lv),
    },
    lastLog: `Inspecionando ${place.name ?? 'Base Bot'} (somente leitura).`,
  };
}

/** Resumo real de bônus e produção da sua cidade. */
/** Linhas do painel "Bônus da Cidade", na mesma ordem na web e no Roblox */
export const CITY_BONUS_LABELS = {
  food: 'Produção de Comida',
  gold: 'Produção de Ouro',
  population: 'População',
  army: 'Força do Exército',
  towers: 'Defesa das Torres',
  teams: 'Equipes no Mundo',
  builders: 'Construtores',
  alliance: 'Bônus de Aliança',
} as const;

export function buildOwnCityBonuses(state: KingdomState): CityBonusSummary {
  const keepLevel = state.plots.centro?.level ?? 1;
  const tier = cityTier(keepLevel);
  const wallTier = Math.max(1, getVisualTier(state.wallLevel || keepLevel)) as CastleTier;
  const totals = computeKingdomTotals(state);
  const rates = computeResourceRatesPerMinute(state);
  const activeBuilders = Object.values(state.plots).filter((p) => Boolean(p?.construction)).length;
  const myArmyPower = armyPower(state.troops);
  const armyDps = (Object.keys(TROOP_SPECS) as TroopType[]).reduce(
    (sum, type) => sum + (state.troops?.[type] ?? 0) * TROOP_SPECS[type].dps,
    0
  );
  const towerDps = Object.values(state.plots).reduce((sum, p) => {
    if (!p?.towerType || p.level <= 0) return sum;
    return sum + Math.round(TOWER_SPECS[p.towerType].dps * (1 + (p.level - 1) * 0.25));
  }, 0);
  return {
    keepLevel,
    tier,
    tierName: CASTLE_THEMES[tier].name,
    wallTier,
    foodPerMin: rates.foodPerMin,
    goldPerMin: rates.goldPerMin,
    population: totals.population,
    populationCap: totals.populationCap,
    totalPower: totals.power,
    armyPower: myArmyPower,
    armyDps,
    towerDps,
    activeBuilders,
    maxBuilders: getMaxBuilders(state),
    activeTeams: (state.marches ?? []).length,
    maxTeams: maxGatherTeams(keepLevel),
    allianceName: state.alliance?.name ?? null,
    allianceTag: state.alliance?.tag ?? null,
    allianceBonusPct: getAllianceBonusPercent(state.alliance),
    keepHp: state.keepHp,
    maxKeepHp: state.maxKeepHp,
  };
}

/** Gera recomendações inteligentes e contextuais para o seu próprio castelo. */
export function buildOwnCastleRecommendations(
  state: KingdomState,
  botPlaces: WorldPlace[],
  nowMs: number,
  relationOverrides?: Record<string, CastleRelation>
): CastleRecommendation[] {
  const recs: CastleRecommendation[] = [];
  const keepLv = state.plots.centro?.level ?? 1;
  const teamTotal = maxGatherTeams(keepLv);
  const marches = state.marches ?? [];
  const activeBuilders = Object.values(state.plots).filter((p) => Boolean(p?.construction)).length;
  const maxBuilders = getMaxBuilders(state);
  const myArmyPower = armyPower(state.troops);
  const onboarding = getMandatoryResourceOnboarding(state);

  // 1. Primeiros passos pendentes
  if (onboarding.active && onboarding.nextTargetId) {
    recs.push({
      id: 'onboarding',
      tone: 'warn',
      title: `Primeiros passos (${onboarding.completedCount}/${onboarding.totalCount})`,
      detail: 'Conclua as obras básicas da vila para acelerar sua produção automática.',
      actionLabel: 'Voltar à vila',
      actionTarget: 'city',
    });
  }

  // 2. Equipes ociosas no Mapa do Mundo
  if (marches.length < teamTotal) {
    const idle = teamTotal - marches.length;
    recs.push({
      id: 'idle-teams',
      tone: 'ok',
      title: `${idle} equipe${idle > 1 ? 's' : ''} parada${idle > 1 ? 's' : ''}`,
      detail: `Envie para uma roça ou garimpo próximo (descanso de ${Math.round(GATHER_RULES.restSeconds / 60)} min).`,
    });
  }

  // 3. Próximo alvo recomendado (apenas inimigos/neutros — nunca amigos nem aliados!)
  const attackable = botPlaces
    .filter((b) => {
      if ((state.restingNodes?.[b.id] ?? 0) > nowMs) return false;
      const rel = resolveCastleRelation(b, state, relationOverrides, nowMs);
      return rel === 'enemy' || rel === 'neutral';
    })
    .sort((a, b) => a.level - b.level);
  const winnable = attackable.find((b) => myArmyPower >= botPower(b.level));
  const nextTarget = attackable.find((b) => myArmyPower < botPower(b.level));
  if (winnable) {
    const plan = attackPlan(winnable.level, winnable.x, winnable.z);
    const rel = resolveCastleRelation(winnable, state, relationOverrides, nowMs);
    recs.push({
      id: 'target-bot',
      tone: 'ok',
      title: `Pronto para atacar ${getBotUsername(winnable)}`,
      detail: `${rel === 'enemy' ? 'Rival ativo' : 'Reino neutro'} · Saque de +${plan.gold} Ouro e +${plan.food} Comida.`,
    });
  } else if (nextTarget) {
    const gap = botPower(nextTarget.level) - myArmyPower;
    recs.push({
      id: 'weak-vs-bot',
      tone: 'warn',
      title: `Faltam ${gap.toLocaleString('pt-BR')} de força p/ ${getBotUsername(nextTarget)}`,
      detail: `Treine +${Math.ceil(gap / TROOP_SPECS.archer.power)} Arqueiros ou +${Math.ceil(gap / TROOP_SPECS.knight.power)} Cavaleiros.`,
      actionLabel: 'Treinar tropas',
      actionTarget: 'troops',
    });
  }

  // 4. Construtores livres ou marcos de desbloqueio do Castelo
  if (activeBuilders < maxBuilders) {
    const nextMilestone =
      keepLv < GLOBAL_AREA_UNLOCK_KEEP_LEVEL
        ? `Evolua ao Nv ${GLOBAL_AREA_UNLOCK_KEEP_LEVEL} para liberar 2ª equipe e Globais.`
        : keepLv < TERRENO_UNLOCK_KEEP_LEVEL
          ? `Evolua ao Nv ${TERRENO_UNLOCK_KEEP_LEVEL} para liberar Terreno e Aliança.`
          : keepLv < 15
            ? 'Evolua ao Nv 15 para liberar a 3ª equipe de coleta.'
            : keepLv < 20
              ? 'Evolua ao Nv 20 para liberar o visual Dourado (Est. 5).'
              : 'Mantenha seus edifícios e torres evoluindo.';
    recs.push({
      id: 'idle-builder',
      tone: 'tip',
      title: `Construtor livre (${activeBuilders}/${maxBuilders})`,
      detail: nextMilestone,
      actionLabel: 'Ir à cidade',
      actionTarget: 'city',
    });
  }

  // 5. Aliança desbloqueada mas sem aliança
  if (keepLv >= ALLIANCE_UNLOCK_KEEP_LEVEL && !state.alliance) {
    recs.push({
      id: 'alliance-tip',
      tone: 'info',
      title: 'Aliança disponível',
      detail: 'Crie ou entre em uma aliança para ganhar bônus permanente de produção.',
    });
  }

  return recs.slice(0, 3);
}

/** Preferências sociais locais do Mapa do Mundo (favoritos, curtidas e relações). */
export function loadWorldSocialPrefs(): WorldSocialPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { favorites: [], likes: {}, relations: {} };
    const parsed = JSON.parse(raw) as Partial<WorldSocialPrefs>;
    const validRels: Record<string, CastleRelation> = {};
    if (parsed.relations && typeof parsed.relations === 'object') {
      for (const [k, v] of Object.entries(parsed.relations)) {
        if (v === 'enemy' || v === 'neutral' || v === 'ally' || v === 'friend') {
          validRels[k] = v;
        }
      }
    }
    return {
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.filter((x): x is string => typeof x === 'string')
        : [],
      likes:
        parsed.likes && typeof parsed.likes === 'object'
          ? (parsed.likes as Record<string, boolean>)
          : {},
      relations: validRels,
    };
  } catch {
    return { favorites: [], likes: {}, relations: {} };
  }
}

export function saveWorldSocialPrefs(prefs: WorldSocialPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Sem acesso a localStorage (modo privado, etc.)
  }
}

export function toggleFavoriteId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}
