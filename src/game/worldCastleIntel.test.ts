import test from 'node:test';
import assert from 'node:assert/strict';
import { botPower, armyPower } from './gathering';
import { createInitialKingdomState } from './kingdomState';
import { getWorldMap } from './worldMapSpec';
import {
  buildBotCastleProfile,
  buildBotPreviewKingdom,
  buildBotRecommendations,
  buildBotScoutReport,
  buildOwnCastleProfile,
  buildOwnCastleRecommendations,
  buildOwnCityBonuses,
  getBotUsername,
  getDefaultBotRelation,
  isValidRobloxStyleUsername,
  resolveCastleRelation,
  toggleFavoriteId,
} from './worldCastleIntel';

test('perfis de castelo Bot são determinísticos e escalam com o nível', () => {
  const map = getWorldMap();
  const bots = map.places.filter((p) => p.kind === 'bot');
  assert.equal(bots.length, 10);

  const first = buildBotCastleProfile(bots[0]);
  const firstAgain = buildBotCastleProfile(bots[0]);
  assert.deepEqual(first, firstAgain);
  assert.equal(first.isOwn, false);
  assert.equal(first.power, botPower(bots[0].level));
  assert.equal(first.equipment.length, 6);
  assert.ok(first.allianceTag && first.allianceName.includes(first.allianceTag));

  const last = buildBotCastleProfile(bots[bots.length - 1]);
  assert.ok(last.power > first.power);
  assert.ok(last.tier > first.tier);
  assert.ok(last.kills > first.kills);
  const firstAvgTier = first.equipment.reduce((s, e) => s + e.tier, 0) / 6;
  const lastAvgTier = last.equipment.reduce((s, e) => s + e.tier, 0) / 6;
  assert.ok(lastAvgTier > firstAvgTier);
});

test('relatório de espionagem calcula falta de força, tropas e saque reais', () => {
  const map = getWorldMap();
  const rivalBot = map.places.find((p) => p.id === 'bot-4')!;
  const starter = createInitialKingdomState('starter');
  const weakReport = buildBotScoutReport(rivalBot, starter, 10_000, 'enemy');

  assert.equal(weakReport.enemyPower, botPower(rivalBot.level));
  assert.equal(weakReport.playerArmyPower, armyPower(starter.troops));
  assert.equal(weakReport.canWin, false);
  assert.ok(weakReport.powerGap > 0);
  assert.equal(weakReport.recommendedTraining.length, 3);
  assert.ok(weakReport.lootGold > 0 && weakReport.lootFood > 0);
  assert.ok(
    weakReport.estimatedTroops.archer +
      weakReport.estimatedTroops.shield +
      weakReport.estimatedTroops.knight >
      0
  );
  assert.ok(weakReport.recommendations.some((r) => r.actionTarget === 'troops'));

  const strongState = {
    ...starter,
    troops: { archer: 10, shield: 5, knight: 4 },
  };
  const strongReport = buildBotScoutReport(rivalBot, strongState, 10_000, 'enemy');
  assert.equal(strongReport.canWin, true);
  assert.equal(strongReport.powerGap, 0);
  assert.equal(strongReport.recommendedTraining.length, 0);
  assert.ok(strongReport.recommendations.some((r) => r.tone === 'ok'));
});

test('recomendações de Bot respeitam descanso e marcha ativa', () => {
  const map = getWorldMap();
  const bot = map.places.find((p) => p.id === 'bot-1')!;
  const state = createInitialKingdomState('starter');
  state.restingNodes = { [bot.id]: 120_000 };

  const restingRecs = buildBotRecommendations(bot, state, 10_000);
  assert.ok(restingRecs.some((r) => r.id === 'resting' && /recuperação/i.test(r.title)));
  assert.equal(resolveCastleRelation(bot, state, undefined, 10_000), 'enemy');
});

test('usernames fictícios seguem regras do Roblox e usam as 4 cores de relação', () => {
  const map = getWorldMap();
  const bots = map.places.filter((p) => p.kind === 'bot');
  const seenNames = new Set<string>();
  const seenRelations = new Set<string>();

  for (const bot of bots) {
    const username = getBotUsername(bot);
    assert.ok(isValidRobloxStyleUsername(username), `Username inválido: ${username}`);
    assert.equal(username.toLowerCase().includes('bot'), false);
    assert.equal(seenNames.has(username), false, `Username duplicado: ${username}`);
    seenNames.add(username);
    seenRelations.add(getDefaultBotRelation(bot));
  }

  assert.equal(seenRelations.has('enemy'), true);
  assert.equal(seenRelations.has('neutral'), true);
  assert.equal(seenRelations.has('ally'), true);
  assert.equal(seenRelations.has('friend'), true);

  // Validador rejeita casos inválidos
  assert.equal(isValidRobloxStyleUsername('curto1'), false);
  assert.equal(isValidRobloxStyleUsername('1234567890'), false);
  assert.equal(isValidRobloxStyleUsername('a_b_c_defg'), false);
  assert.equal(isValidRobloxStyleUsername('nome com espaco'), false);
  assert.equal(isValidRobloxStyleUsername('Nome.ComPonto'), false);
  assert.equal(isValidRobloxStyleUsername('A'.repeat(21)), false);

  // Amigo do Roblox e Aliado recebem orientação pacífica e não são recomendados para ataque
  const state = createInitialKingdomState('starter');
  const friendBot = bots.find((b) => getDefaultBotRelation(b) === 'friend')!;
  const friendRecs = buildBotRecommendations(friendBot, state, 0, 'friend');
  assert.equal(friendRecs[0].id, 'rel-friend');
  assert.equal(friendRecs.some((r) => r.id === 'train-more'), false);
  assert.equal(
    resolveCastleRelation(bots[0], state, undefined, 0, true),
    'friend'
  );
  assert.equal(
    resolveCastleRelation(bots[0], state, { [bots[0].id]: 'ally' }, 0, false),
    'ally'
  );
});

test('prévia visitável de Bot gera reino coerente com o nível', () => {
  const map = getWorldMap();
  const bot = map.places.find((p) => p.id === 'bot-5')!;
  const preview = buildBotPreviewKingdom(bot);

  assert.equal(preview.plots.centro.level, bot.level);
  assert.equal(preview.wallLevel, bot.level);
  assert.ok(preview.alliance);
  assert.ok(preview.plots.torre1.level >= 1);
});

test('perfil e bônus do próprio reino refletem os dados reais', () => {
  const state = createInitialKingdomState('starter');
  const map = getWorldMap();
  const bots = map.places.filter((p) => p.kind === 'bot');

  const profile = buildOwnCastleProfile(state);
  assert.equal(profile.isOwn, true);
  assert.equal(profile.level, state.plots.centro.level);
  assert.equal(profile.equipment.length, 6);

  const bonuses = buildOwnCityBonuses(state);
  assert.equal(bonuses.keepLevel, 1);
  assert.equal(bonuses.maxTeams, 1);
  assert.equal(bonuses.activeTeams, 0);
  assert.ok(bonuses.foodPerMin > 0 && bonuses.goldPerMin > 0);

  const recs = buildOwnCastleRecommendations(state, bots, 10_000);
  assert.ok(recs.length >= 1);
  assert.ok(recs.some((r) => r.id === 'onboarding'));
  assert.ok(recs.some((r) => r.id === 'idle-teams'));
});

test('toggleFavoriteId alterna favoritos sem duplicar', () => {
  assert.deepEqual(toggleFavoriteId([], 'bot-1'), ['bot-1']);
  assert.deepEqual(toggleFavoriteId(['bot-1'], 'bot-1'), []);
  assert.deepEqual(toggleFavoriteId(['bot-1', 'cidade'], 'bot-1'), ['cidade']);
});
