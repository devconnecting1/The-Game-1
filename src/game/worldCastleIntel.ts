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
  getWorldHome,
  BOT_RULES,
  botPower,
  GATHER_RULES,
  maxGatherTeams,
  BOT_ALLIANCES,
  botAllianceTag,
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
    reason: 'Ataque recente entre vocês.',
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
  'Juvenal_71',
  'Rosinha_22',
  'Pitanga_88',
  'Dandara_07',
  'NhoQuim_51',
  'TiaoLenha_9',
  'Aurora_Vix',
  'Januario_45',
  'Peixoto_63',
  'LiaAndrade8',
  'Jandira_90',
  'Ubirajara_1',
  'Lurdinha_33',
  'Graciliano8',
  'Firmina_72',
  'Anacleto_55',
  'Joaquina_19',
  'Nivaldo_rj',
  'Jatoba_64',
  'Vespasiano7',
  'Lindolfo_3x',
  'Quiteria_90',
  'Valdomiro_4',
  'Perpetua_26',
  'ZeSabia_12',
  'Iolanda_48',
  'ChicoTatu_5',
  'NairBuriti8',
  'Aroeira_31',
  'JoanaCaja_2',
  'Ubaldo_77',
  'Sucupira_14',
  'Moema_68',
  'Belarmino_9',
  'RainhaJaci7',
  'Tobias_Mar',
];

/** Retorna o username fictício do jogador para um lugar do mapa. */
export function getBotUsername(place: WorldPlace): string {
  return BOT_GOVERNORS[botIndex(place)] ?? 'Valen_0091';
}

/**
 * Na web não há amigos do Roblox: esta base faz o papel de amigo, para a cor amarela aparecer.
 * No Roblox, amigo é só jogador de verdade.
 */
export const WEB_DEMO_FRIEND_ID = 'bot-2';

/**
 * A relação sai sozinha do que acontece, nesta ordem:
 * 1. Mesma aliança → aliado (azul claro), não dá para atacar
 * 2. Ataque em andamento ou nas últimas 24 h → inimigo (vermelho)
 * 3. Amigo do Roblox → amarelo
 * 4. Nada disso → neutro (cinza)
 */
export function resolveCastleRelation(
  place: WorldPlace,
  state: KingdomState,
  nowMs = Date.now(),
  isFriend = place.id === WEB_DEMO_FRIEND_ID
): CastleRelation {
  if (place.kind === 'cidade') return 'ally';
  const tag = state.alliance?.tag;
  if (tag && botAllianceTag(place.id) === tag) return 'ally';
  const fighting = (state.marches ?? []).some((m) => m.placeId === place.id);
  if (fighting || (state.rivals?.[place.id] ?? 0) > nowMs) return 'enemy';
  return isFriend ? 'friend' : 'neutral';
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
    regionName: REGION_NAMES[getRegion(getWorldHome().x, getWorldHome().z)],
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
    relation: relation ?? 'neutral',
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

/** Textos das recomendações. O Roblox usa os mesmos (ver `worldLuau.ts`). */
export const CASTLE_REC_TEXT = {
  friendTitle: 'Amigo do Roblox',
  friendDetail: 'Recomendado manter a paz: atacar transforma em inimigo por 24 h.',
  allyTitle: 'Aliado da sua aliança',
  allyDetail: 'Mesma aliança: não dá para atacar. Use a espionagem para comparar forças.',
  enemyTitle: 'Inimigo',
  enemyDetail: 'Houve ataque entre vocês. Volta a neutro em {tempo} sem novos ataques.',
  neutralTitle: 'Reino neutro e tranquilo',
  neutralDetail: 'Sem guerra nem aliança. Se atacar, vira inimigo por 24 h.',
  scoutAction: 'Espionar',
  activeTitle: 'Exército já em operação',
  activeDetail: 'Aguarde o retorno para receber +{ouro} Ouro e +{comida} Comida.',
  restingTitle: 'Castelo em recuperação',
  restingDetail: 'Este reino já foi saqueado e volta em {tempo}. Escolha outro alvo.',
  peaceTitle: 'Comparação de força ({pct}%)',
  peaceAbove: 'O reino dele está {falta} de poder acima do seu exército.',
  peaceBelow: 'Seu exército está no nível ou acima deste reino.',
  trainTitle: 'Faltam {falta} de poder',
  trainDetail: 'Treine +{arqueiros} Arqueiros ou +{cavaleiros} Cavaleiros para vencer sem perdas.',
  trainAction: 'Treinar tropas',
  busyTitle: 'Exército ocupado em outro ataque',
  busyDetail: 'Você já tem poder suficiente aqui. Assim que a marcha atual voltar, ataque.',
  teamsTitle: 'Todas as {equipes} equipes estão fora',
  teamsSecond: 'Evolua o Castelo até o Nível 5 para liberar a 2ª equipe.',
  teamsThird: 'Evolua o Castelo até o Nível 15 para liberar a 3ª equipe.',
  teamsWait: 'Aguarde uma equipe retornar ao reino.',
  keepAction: 'Ir ao Castelo',
  easyTitle: 'Vitória fácil recomendada',
  readyTitle: 'Ataque viável agora',
  readyAdvantage: 'Suas tropas têm +{pct}% de vantagem. Saque: {ouro} Ouro e {comida} Comida.',
  readyExact: 'Força exata para vencer. Saque: {ouro} Ouro e {comida} Comida.',
  longTitle: 'Marcha longa ({tempo})',
  longDetail: 'Espione antes de sair para conferir defesas e garantir o melhor custo-benefício.',
  shortTitle: 'Alvo próximo ({tempo})',
  shortDetail: 'Retorno rápido em {regiao}.',
  gapTitle: 'Base {niveis} níveis acima do seu Castelo',
  gapDetail: 'Evolua o Quartel e o Castelo para aumentar seu limite e ritmo de treino.',
  villageAction: 'Voltar à vila',
  onboardingTitle: 'Primeiros passos ({feitos}/{total})',
  onboardingDetail: 'Conclua as obras básicas da vila para acelerar sua produção automática.',
  idleOneTitle: '{n} equipe parada',
  idleManyTitle: '{n} equipes paradas',
  idleDetail: 'Envie para uma roça ou garimpo próximo (descanso de {min} min).',
  targetTitle: 'Pronto para atacar {nome}',
  targetEnemy: 'Rival ativo · Saque de +{ouro} Ouro e +{comida} Comida.',
  targetNeutral: 'Reino neutro · Saque de +{ouro} Ouro e +{comida} Comida.',
  weakTitle: 'Faltam {falta} de força p/ {nome}',
  weakDetail: 'Treine +{arqueiros} Arqueiros ou +{cavaleiros} Cavaleiros.',
  builderTitle: 'Construtor livre ({ativos}/{max})',
  builderGlobal: 'Evolua ao Nv {nivel} para liberar 2ª equipe e Globais.',
  builderTerrain: 'Evolua ao Nv {nivel} para liberar Terreno e Aliança.',
  builderThird: 'Evolua ao Nv 15 para liberar a 3ª equipe de coleta.',
  builderGold: 'Evolua ao Nv 20 para liberar o visual Dourado (Est. 5).',
  builderMax: 'Mantenha seus edifícios e torres evoluindo.',
  cityAction: 'Ir à cidade',
  allianceTitle: 'Aliança disponível',
  allianceDetail: 'Crie ou entre em uma aliança para ganhar bônus permanente de produção.',
};

const T = CASTLE_REC_TEXT;

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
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
  const rel = relation ?? resolveCastleRelation(place, state, nowMs);

  // Orientação diplomática prioritária (cor do username no Mapa)
  if (rel === 'friend') {
    recs.push({ id: 'rel-friend', tone: 'ok', title: T.friendTitle, detail: T.friendDetail });
  } else if (rel === 'ally') {
    recs.push({ id: 'rel-ally', tone: 'info', title: T.allyTitle, detail: T.allyDetail });
  } else if (rel === 'enemy') {
    const rivalMs = Math.max(0, (state.rivals?.[place.id] ?? 0) - nowMs);
    recs.push({
      id: 'rel-enemy',
      tone: 'warn',
      title: T.enemyTitle,
      detail: fill(T.enemyDetail, { tempo: formatShortDuration(rivalMs / 1000) }),
    });
  } else {
    recs.push({
      id: 'rel-neutral',
      tone: 'tip',
      title: T.neutralTitle,
      detail: T.neutralDetail,
      actionLabel: T.scoutAction,
      actionTarget: 'scout',
    });
  }

  const loot = { ouro: plan.gold, comida: plan.food };
  if (activeOnThis) {
    recs.push({ id: 'active-march', tone: 'info', title: T.activeTitle, detail: fill(T.activeDetail, loot) });
  } else if (restMs > 0) {
    recs.push({
      id: 'resting',
      tone: 'info',
      title: T.restingTitle,
      detail: fill(T.restingDetail, { tempo: formatShortDuration(restMs / 1000) }),
    });
  } else if (rel === 'friend' || rel === 'ally') {
    // Não pressionar o jogador a atacar amigos/aliados
    recs.push({
      id: 'peace-power',
      tone: 'tip',
      title: fill(T.peaceTitle, { pct: Math.round(ratio * 100) }),
      detail: gap > 0 ? fill(T.peaceAbove, { falta: gap.toLocaleString('pt-BR') }) : T.peaceBelow,
    });
  } else if (gap > 0) {
    const knights = Math.ceil(gap / TROOP_SPECS.knight.power);
    const archers = Math.ceil(gap / TROOP_SPECS.archer.power);
    recs.push({
      id: 'train-more',
      tone: 'warn',
      title: fill(T.trainTitle, { falta: gap.toLocaleString('pt-BR') }),
      detail: fill(T.trainDetail, { arqueiros: archers, cavaleiros: knights }),
      actionLabel: T.trainAction,
      actionTarget: 'troops',
    });
  } else if (busyAttacking) {
    recs.push({ id: 'busy-army', tone: 'info', title: T.busyTitle, detail: T.busyDetail });
  } else if (marches.length >= teamTotal) {
    recs.push({
      id: 'teams-full',
      tone: 'warn',
      title: fill(T.teamsTitle, { equipes: teamTotal }),
      detail: keepLv < 5 ? T.teamsSecond : keepLv < 15 ? T.teamsThird : T.teamsWait,
      actionLabel: keepLv < 15 ? T.keepAction : undefined,
      actionTarget: keepLv < 15 ? 'city' : undefined,
    });
  } else {
    const advantage = Math.round((ratio - 1) * 100);
    recs.push({
      id: 'ready-attack',
      tone: 'ok',
      title: advantage >= 25 ? T.easyTitle : T.readyTitle,
      detail: fill(advantage > 0 ? T.readyAdvantage : T.readyExact, { pct: advantage, ...loot }),
    });
  }

  // Dica de logística / distância
  const trip = formatShortDuration(plan.totalSeconds);
  if (plan.travelSeconds >= 45) {
    recs.push({
      id: 'long-trip',
      tone: 'tip',
      title: fill(T.longTitle, { tempo: trip }),
      detail: T.longDetail,
      actionLabel: T.scoutAction,
      actionTarget: 'scout',
    });
  } else {
    recs.push({
      id: 'short-trip',
      tone: 'tip',
      title: fill(T.shortTitle, { tempo: trip }),
      detail: fill(T.shortDetail, { regiao: REGION_NAMES[getRegion(place.x, place.z)] }),
    });
  }

  // Recomendação sobre nível de castelo
  if (place.level >= keepLv + 4 && gap > 0) {
    recs.push({
      id: 'castle-gap',
      tone: 'tip',
      title: fill(T.gapTitle, { niveis: place.level - keepLv }),
      detail: T.gapDetail,
      actionLabel: T.villageAction,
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
  nowMs: number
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
      title: fill(T.onboardingTitle, { feitos: onboarding.completedCount, total: onboarding.totalCount }),
      detail: T.onboardingDetail,
      actionLabel: T.villageAction,
      actionTarget: 'city',
    });
  }

  // 2. Equipes ociosas no Mapa do Mundo
  if (marches.length < teamTotal) {
    const idle = teamTotal - marches.length;
    recs.push({
      id: 'idle-teams',
      tone: 'ok',
      title: fill(idle > 1 ? T.idleManyTitle : T.idleOneTitle, { n: idle }),
      detail: fill(T.idleDetail, { min: Math.round(GATHER_RULES.restSeconds / 60) }),
    });
  }

  // 3. Próximo alvo recomendado (apenas inimigos/neutros — nunca amigos nem aliados!)
  const attackable = botPlaces
    .filter((b) => {
      if ((state.restingNodes?.[b.id] ?? 0) > nowMs) return false;
      const rel = resolveCastleRelation(b, state, nowMs);
      return rel === 'enemy' || rel === 'neutral';
    })
    .sort((a, b) => a.level - b.level);
  const winnable = attackable.find((b) => myArmyPower >= botPower(b.level));
  const nextTarget = attackable.find((b) => myArmyPower < botPower(b.level));
  if (winnable) {
    const plan = attackPlan(winnable.level, winnable.x, winnable.z);
    const rel = resolveCastleRelation(winnable, state, nowMs);
    recs.push({
      id: 'target-bot',
      tone: 'ok',
      title: fill(T.targetTitle, { nome: getBotUsername(winnable) }),
      detail: fill(rel === 'enemy' ? T.targetEnemy : T.targetNeutral, { ouro: plan.gold, comida: plan.food }),
    });
  } else if (nextTarget) {
    const gap = botPower(nextTarget.level) - myArmyPower;
    recs.push({
      id: 'weak-vs-bot',
      tone: 'warn',
      title: fill(T.weakTitle, { falta: gap.toLocaleString('pt-BR'), nome: getBotUsername(nextTarget) }),
      detail: fill(T.weakDetail, {
        arqueiros: Math.ceil(gap / TROOP_SPECS.archer.power),
        cavaleiros: Math.ceil(gap / TROOP_SPECS.knight.power),
      }),
      actionLabel: T.trainAction,
      actionTarget: 'troops',
    });
  }

  // 4. Construtores livres ou marcos de desbloqueio do Castelo
  if (activeBuilders < maxBuilders) {
    const nextMilestone =
      keepLv < GLOBAL_AREA_UNLOCK_KEEP_LEVEL
        ? fill(T.builderGlobal, { nivel: GLOBAL_AREA_UNLOCK_KEEP_LEVEL })
        : keepLv < TERRENO_UNLOCK_KEEP_LEVEL
          ? fill(T.builderTerrain, { nivel: TERRENO_UNLOCK_KEEP_LEVEL })
          : keepLv < 15
            ? T.builderThird
            : keepLv < 20
              ? T.builderGold
              : T.builderMax;
    recs.push({
      id: 'idle-builder',
      tone: 'tip',
      title: fill(T.builderTitle, { ativos: activeBuilders, max: maxBuilders }),
      detail: nextMilestone,
      actionLabel: T.cityAction,
      actionTarget: 'city',
    });
  }

  // 5. Aliança desbloqueada mas sem aliança
  if (keepLv >= ALLIANCE_UNLOCK_KEEP_LEVEL && !state.alliance) {
    recs.push({ id: 'alliance-tip', tone: 'info', title: T.allianceTitle, detail: T.allianceDetail });
  }

  return recs.slice(0, 3);
}

/** Preferências sociais locais do Mapa do Mundo (favoritos e curtidas). */
export function loadWorldSocialPrefs(): WorldSocialPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { favorites: [], likes: {} };
    const parsed = JSON.parse(raw) as Partial<WorldSocialPrefs>;
    return {
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.filter((x): x is string => typeof x === 'string')
        : [],
      likes:
        parsed.likes && typeof parsed.likes === 'object'
          ? (parsed.likes as Record<string, boolean>)
          : {},
    };
  } catch {
    return { favorites: [], likes: {} };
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
