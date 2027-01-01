import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildGatherServerLuau } from './gatherLuau';
import { WORLD_UNLOCK_KEEP_LEVEL } from './kingdomState';
import { buildKingshotClientLuau, buildKingshotServerLuau } from './kingshotLuau';
import { CASTLE_REC_TEXT, CITY_BONUS_LABELS } from './worldCastleIntel';
import { buildWorldClientLuau, buildWorldDataLuau } from './worldLuau';

/**
 * Telas iguais na web e no Roblox. Quando uma linha entra num painel da web,
 * estes testes acusam se ela não chegou ao Roblox.
 */

const world = buildWorldClientLuau();
const client = buildKingshotClientLuau();
const server = buildKingshotServerLuau();

test('Bônus da Cidade tem as mesmas linhas da web, com os números publicados pelo jogo', () => {
  for (const label of Object.values(CITY_BONUS_LABELS)) {
    assert.ok(world.includes(`"${label}"`), `falta no Roblox: ${label}`);
  }
  const publishers = server + client;
  for (const attr of [
    'ProducaoComida',
    'ProducaoOuro',
    'PopulacaoReino',
    'ForcaTropas',
    'DpsTropas',
    'DpsTorres',
    'AliancaTag',
    'AliancaBonus',
  ]) {
    assert.ok(publishers.includes(`SetAttribute("${attr}"`), `ninguém publica ${attr}`);
    assert.ok(world.includes(`"${attr}"`), `o Mundo não mostra ${attr}`);
  }
});

test('o Mundo mostra a mesma barra do topo da vila, sem linha solta de recursos', () => {
  assert.ok(client.includes('barGui.Name = "KingshotBarra"'));
  assert.ok(!world.includes('"Ouro %d · Comida %d'));
});

test('nenhum contorno risca as letras', () => {
  for (const [name, src] of [
    ['KingshotMundo', world],
    ['KingshotClient', client],
  ] as const) {
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('Instance.new("UIStroke")')) return;
      assert.ok(
        lines.slice(i, i + 7).some((next) => next.includes('ApplyStrokeMode')),
        `${name}, linha ${i + 1}: UIStroke sem ApplyStrokeMode contorna o texto`
      );
    });
  }
});

test('o "Ouro/h" da volta ao jogo usa a mesma produção da web', () => {
  assert.ok(server.includes('local _, goldPerMin = computeResourceRatesPerMinute(pState)'));
});

test('o Mundo fica trancado até o mesmo nível do Castelo na web e no Roblox', () => {
  assert.ok(buildWorldDataLuau().includes(`nivelMundo = ${WORLD_UNLOCK_KEEP_LEVEL},`));
  assert.ok(world.includes('if isOpen or refuseLockedWorld() then return end'));
  assert.ok(buildGatherServerLuau().includes('< DATA.nivelMundo then'), 'o servidor não confere o nível');
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('if (!worldUnlocked) {'));
});

test('o cartão de cada reino tem as linhas e os textos da web', () => {
  for (const row of ['Poder', 'Aliança', 'Saque', 'Sua força', 'RECOMENDAÇÕES']) {
    assert.ok(world.includes(`"${row}"`), `falta no cartão do Roblox: ${row}`);
  }
  for (const key of Object.keys(CASTLE_REC_TEXT)) {
    assert.ok(world.includes(`T.${key}`), `o Roblox não usa o texto ${key}`);
  }
});

test('no Roblox a relação também sai sozinha', () => {
  assert.ok(!world.includes('Relação alterada'), 'ainda dá para escolher a relação à mão');
  const gather = buildGatherServerLuau();
  assert.ok(gather.includes('state.rivals[alvo and ("u:" .. tostring(alvo.UserId)) or placeId] = leaveAt + ATTACK.rival'));
  assert.ok(gather.includes('local theirs = place.alianca'));
  assert.ok(gather.includes('theirs == tag'), 'o servidor deixa atacar um aliado');
});

test('os jogadores do servidor aparecem no Mundo e o servidor decide o ataque', () => {
  assert.ok(world.includes('other:GetAttribute("MundoLugar") == place.id'));
  assert.ok(world.includes('IsFriendsWith'), 'sem amigo em amarelo');
  const gather = buildGatherServerLuau();
  assert.ok(gather.includes('player:SetAttribute("MundoLugar", spot)'));
  assert.ok(gather.includes('local alvo = place.kind == "vaga" and ownerOf(placeId, player) or nil'));
  assert.ok(gather.includes('"vaga-1", "vaga-2"') && gather.includes('"vaga-12" }'), 'são 12 vagas');
  assert.ok(world.includes('function Casa.sync()'), 'o meu Castelo não vai para a minha vaga');
  assert.ok(gather.includes('Workspace:SetAttribute("MundoBases"'), 'o servidor não sorteia as bases');
  assert.ok(world.includes('Workspace:GetAttribute("MundoBases")'), 'o aparelho não usa o sorteio do servidor');
  assert.ok(gather.includes('theirs.shield = time + ATTACK.escudo'));
});
