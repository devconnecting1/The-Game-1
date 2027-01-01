import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGatherServerLuau } from './gatherLuau';
import {
  armyPower,
  attackPlan,
  BOT_RULES,
  botPower,
  finishGathering,
  GATHER_RULES,
  gatherPlan,
  marchPhase,
  marchProgress,
  maxGatherTeams,
  sanitizeGathering,
  startAttack,
  startGathering,
} from './gathering';
import {
  createInitialKingdomState,
  deserializeKingdomSave,
  serializeKingdomSave,
} from './kingdomState';
import { buildKingshotRbxlx } from './rbxlxBuilder';
import { buildWorldDataLuau } from './worldLuau';
import { buildWorldMap } from './worldMapSpec';

const places = buildWorldMap().places;
const roca = places.find((p) => p.kind === 'roca')!;
const garimpo = places.find((p) => p.kind === 'garimpo')!;
const t0 = 1_800_000_000_000;

test('Coleta: a equipe vai, trabalha, volta e entrega a carga', () => {
  const state = createInitialKingdomState('starter');
  const sent = startGathering(state, roca, t0);
  assert.ok(sent.ok, sent.message);
  const march = sent.state.marches![0];
  const plan = gatherPlan('roca', roca.level, roca.x, roca.z);
  assert.equal(march.returnAt, t0 + plan.totalSeconds * 1000);
  assert.equal(marchPhase(march, t0 + 1), 'ida');
  assert.equal(marchPhase(march, march.arriveAt), 'coletando');
  assert.equal(marchPhase(march, march.leaveAt), 'volta');
  assert.equal(marchProgress(march, march.arriveAt), 1);
  assert.equal(marchProgress(march, march.returnAt), 0);

  assert.equal(finishGathering(sent.state, march.returnAt - 1).food, 0);
  const done = finishGathering(sent.state, march.returnAt);
  assert.equal(done.food, plan.amount);
  assert.equal(done.state.food, state.food + plan.amount);
  assert.equal(done.state.gold, state.gold);
  assert.equal(done.state.marches!.length, 0);
});

test('Coleta: equipes limitadas pelo Castelo e lugar descansa depois', () => {
  assert.deepEqual([1, 4, 5, 14, 15, 25].map(maxGatherTeams), [1, 1, 2, 2, 3, 3]);
  const state = createInitialKingdomState('starter');
  const first = startGathering(state, roca, t0);
  assert.ok(!startGathering(first.state, roca, t0).ok, 'duas equipes no mesmo lugar');
  assert.ok(!startGathering(first.state, garimpo, t0).ok, 'passou do limite de equipes');

  const back = first.state.marches![0].returnAt;
  const done = finishGathering(first.state, back).state;
  assert.ok(!startGathering(done, roca, back).ok, 'lugar ainda descansando');
  assert.ok(startGathering(done, roca, back + GATHER_RULES.restSeconds * 1000).ok);
  assert.ok(!startGathering(state, places[0], t0).ok, 'o reino não é lugar de coleta');
});

test('Coleta: fica no arquivo salvo e dados estragados são descartados', () => {
  const sent = startGathering(createInitialKingdomState('starter'), garimpo, t0).state;
  const loaded = deserializeKingdomSave(JSON.parse(JSON.stringify(serializeKingdomSave(sent, t0))));
  assert.deepEqual(loaded!.state.marches, sent.marches);
  const dirty = sanitizeGathering([{ placeId: 'x', kind: 'roca' }, null, 3], { a: 'b' });
  assert.deepEqual(dirty, { marches: [], restingNodes: {}, rivals: {} });
});

test('Coleta no Roblox: o servidor entra no arquivo com as mesmas regras', () => {
  const server = buildGatherServerLuau();
  assert.ok(server.includes('OnServerEvent') && server.includes('DadosCarregados'));
  assert.ok(buildWorldDataLuau().includes(`porNivel = {roca=${GATHER_RULES.perLevel.roca},`));
  const xml = buildKingshotRbxlx();
  assert.ok(xml.includes('<string name="Name">KingshotColeta</string>'));
  assert.ok(xml.includes('SetAttribute(&quot;CasteloNivel&quot;'));
});

test('Ataque: só sai com força suficiente, um por vez, e traz o saque', () => {
  const bots = places.filter((p) => p.kind === 'bot');
  const weak = bots.find((p) => p.level === 2)!;
  const strong = bots.find((p) => p.level === 25)!;
  assert.ok(botPower(25) > botPower(2) * 10);

  const starter = createInitialKingdomState('starter');
  assert.equal(armyPower(starter.troops), 320);
  assert.ok(!startAttack(starter, strong, t0).ok, 'atacou uma base forte demais');
  assert.ok(!startAttack(starter, roca, t0).ok, 'atacou uma roça');

  const grown = createInitialKingdomState('expanded');
  const sent = startAttack(grown, weak, t0);
  assert.ok(sent.ok, sent.message);
  assert.ok(!startAttack(sent.state, bots.find((p) => p.level === 4)!, t0).ok, 'dois ataques juntos');

  const plan = attackPlan(weak.level, weak.x, weak.z);
  const back = sent.state.marches![0].returnAt;
  const done = finishGathering(sent.state, back);
  assert.equal(done.gold, plan.gold);
  assert.equal(done.food, plan.food);
  assert.deepEqual(done.state.troops, grown.troops);
  assert.ok(!startAttack(done.state, weak, back).ok, 'base ainda se recompondo');
  assert.ok(startAttack(done.state, weak, back + BOT_RULES.restSeconds * 1000).ok);

  const loaded = deserializeKingdomSave(
    JSON.parse(JSON.stringify(serializeKingdomSave(sent.state, t0)))
  );
  assert.deepEqual(loaded!.state.marches, sent.state.marches);
});

test('atacar deixa a base inimiga por 24 h; aliado não pode ser atacado', () => {
  const bot = getWorldMap().places.find((p) => p.id === 'bot-1')!;
  const grown = createInitialKingdomState('starter');
  grown.troops = { archer: 500, shield: 500, knight: 500 };
  const sent = startAttack(grown, bot, 1_000);
  assert.ok(sent.ok);
  const leaveAt = sent.state.marches![0].leaveAt;
  assert.equal(sent.state.rivals?.[bot.id], leaveAt + BOT_RULES.rivalSeconds * 1000);

  grown.alliance = { name: 'Bando do Gavião', tag: 'GVN', level: 1, exp: 0, expNeeded: 200, members: 1 };
  assert.ok(!startAttack(grown, bot, 1_000).ok, 'atacou um aliado');
});
