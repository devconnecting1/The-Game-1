import test from 'node:test';
import assert from 'node:assert/strict';
import { buildKingshotRbxlx } from './rbxlxBuilder';
import {
  buildWorldClientLuau,
  buildWorldDataLuau,
  buildWorldGroundModules,
  buildWorldSceneryModules,
} from './worldLuau';
import {
  applyBases,
  BASE_INSET,
  BASE_REACH,
  buildWorldMap,
  cityTier,
  drawBases,
  expandBlock,
  getRegion,
  getWorldCoords,
  placePrefab,
  WORLD_CAMERA_LIMIT,
  WORLD_CHUNK,
  WORLD_GROUND_HALF,
  WORLD_HALF,
  WORLD_MIST_FULL,
  WORLD_MIST_START,
  WORLD_PREFABS,
} from './worldMapSpec';

test('Mapa do Mundo: grande, igual em toda execução e com o Castelo no centro', () => {
  const map = buildWorldMap();
  assert.deepEqual(map, buildWorldMap(), 'o mapa precisa ser o mesmo para todo jogador');
  assert.ok(WORLD_HALF * 2 >= 6400);
  assert.ok(WORLD_CAMERA_LIMIT < WORLD_HALF && WORLD_HALF < WORLD_GROUND_HALF);
  // A neblina fecha a borda antes de o chão acabar e depois do fim da área dos lugares
  assert.ok(WORLD_MIST_START > WORLD_CAMERA_LIMIT && WORLD_MIST_FULL < WORLD_GROUND_HALF);
  assert.ok(buildWorldMap().places.every((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < WORLD_MIST_START));

  const city = map.places[0];
  assert.deepEqual([city.kind, city.x, city.z], ['cidade', 0, 0]);
  assert.deepEqual(getWorldCoords(0, 0), { x: 800, y: 800 });

  assert.ok(map.places.length >= 50, `poucos lugares: ${map.places.length}`);
  for (const kind of ['ruina', 'roca', 'garimpo', 'acampamento', 'anta', 'queixada', 'loboGuara', 'onca']) {
    assert.ok(map.places.some((p) => p.kind === kind), `falta ${kind}`);
  }
  for (const p of map.places) {
    assert.ok(Math.abs(p.x) <= WORLD_HALF && Math.abs(p.z) <= WORLD_HALF, `${p.id} fora do mapa`);
    const max = p.kind === 'bot' ? 25 : 6;
    assert.ok(p.level >= 1 && p.level <= max, `${p.id} com nível ${p.level}`);
  }
  for (let i = 0; i < map.places.length; i++) {
    for (let j = i + 1; j < map.places.length; j++) {
      const a = map.places[i];
      const b = map.places[j];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 30, `${a.id} encosta em ${b.id}`);
    }
  }
});

test('Mapa do Mundo: a primeira tela do celular fica leve', () => {
  const map = buildWorldMap();
  const inView = (x: number, z: number) => Math.abs(x) < 320 && z > -260 && z < 190;
  const parts = [...map.landmarks, ...map.props]
    .filter((p) => inView(p.x, p.z))
    .reduce((sum, p) => sum + placePrefab(p).length, 0);
  assert.ok(parts < 4000, `peças demais em volta do Castelo: ${parts}`);
  assert.ok(WORLD_CHUNK <= 160);
});

test('Mapa do Mundo no Roblox: scripts no arquivo, dentro do limite de tamanho', () => {
  const data = buildWorldDataLuau();
  const client = buildWorldClientLuau();
  // O campo Source de um script do Roblox aceita menos de 200 mil caracteres
  assert.ok(data.length < 199_000, `dados do mundo grandes demais: ${data.length}`);
  assert.ok(client.length < 199_000);
  const scenery = buildWorldSceneryModules();
  const ground = buildWorldGroundModules();
  for (const source of [...scenery, ...ground]) {
    assert.ok(source.length < 199_000, `módulo do mundo grande demais: ${source.length}`);
    assert.ok(!source.includes('NaN') && !source.includes('undefined'));
  }
  assert.ok(!data.includes('NaN') && !data.includes('undefined'));
  assert.ok(client.includes('CornerWedgePart'));

  const xml = buildKingshotRbxlx();
  assert.ok(xml.includes('<string name="Name">KingshotMundoDados</string>'));
  scenery.forEach((_, i) => assert.ok(xml.includes(`<string name="Name">KingshotMundoCenario${i + 1}</string>`)));
  ground.forEach((_, i) => assert.ok(xml.includes(`<string name="Name">KingshotMundoChao${i + 1}</string>`)));
  assert.ok(xml.includes('<string name="Name">KingshotMundo</string>'));
  assert.ok(xml.includes('GetAttribute(&quot;NoMundo&quot;)'));
});

test('Mapa do Mundo: cinco versões do reino, cada uma maior, a cada 5 níveis', () => {
  assert.deepEqual(
    [1, 4, 5, 9, 10, 14, 15, 19, 20, 25].map(cityTier),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]
  );
  const sizes = ([1, 2, 3, 4, 5] as const).map((tier) => {
    const parts = WORLD_PREFABS[`cidade${tier}`];
    return {
      height: Math.max(...parts.map((p) => p.position[1] + p.size[1] / 2)),
      base: Math.max(...parts.filter((p) => p.name.startsWith('Patio')).map((p) => p.size[0])),
    };
  });
  for (let i = 1; i < sizes.length; i++) {
    assert.ok(sizes[i].height > sizes[i - 1].height, `versão ${i + 1} não ficou mais alta`);
    assert.ok(sizes[i].base > sizes[i - 1].base, `versão ${i + 1} não ficou maior`);
  }
});

test('Mapa do Mundo: 60 bases Bot e 12 vagas, sorteadas sem colar nem deixar região vazia', () => {
  const map = buildWorldMap();
  const bots = map.places.filter((p) => p.kind === 'bot');
  assert.equal(bots.length, 60);
  assert.equal(map.places.filter((p) => p.kind === 'vaga').length, 12);
  assert.deepEqual([...new Set(bots.map((b) => cityTier(b.level)))].sort(), [1, 2, 3, 4, 5]);
  assert.ok(bots.every((b) => b.name));
  assert.equal(new Set(bots.map((b) => b.name)).size, 60);
  assert.equal(map.spots.length, 72);
  assert.ok(map.spots.every((list) => list.length >= 1), 'setor sem ponto de base');
  assert.equal(new Set(map.groups.flat()).size, 72);

  // Nenhum ponto de base encosta em montanha ou em lugar
  const fixed = map.places.filter((p) => p.kind !== 'bot' && p.kind !== 'vaga');
  for (const [x, z] of map.spots.flat()) {
    assert.ok(map.landmarks.every((m) => Math.hypot(m.x - x, m.z - z) >= 48), `montanha no ponto ${x},${z}`);
    assert.ok(fixed.every((p) => Math.hypot(p.x - x, p.z - z) >= 48), `lugar no ponto ${x},${z}`);
  }

  assert.deepEqual(drawBases(map, 5), drawBases(map, 5), 'o mesmo sorteio tem de dar o mesmo Mundo');
  assert.notDeepEqual(drawBases(map, 5), drawBases(map, 6));
  const level = new Map(bots.map((b) => [b.id, b.level]));
  const sectorW = (BASE_REACH * 2) / 8;
  const sectorH = (BASE_REACH * 2) / 9;
  for (let seed = 1; seed <= 100; seed++) {
    const all = Object.entries(drawBases(map, seed));
    assert.equal(all.length, 72);
    const sectors = all.map(
      ([, [x, z]]) => Math.floor((x + BASE_REACH) / sectorW) + 8 * Math.floor((z + BASE_REACH) / sectorH)
    );
    assert.equal(new Set(sectors).size, 72, `sorteio ${seed}: região vazia`);
    for (const [id, [x, z]] of all) {
      const nearest = Math.min(
        ...all.filter(([other]) => other !== id).map(([, [ox, oz]]) => Math.hypot(x - ox, z - oz))
      );
      assert.ok(nearest >= BASE_INSET * 2 - 2, `sorteio ${seed}: ${id} colada (${nearest})`);
      assert.ok(nearest <= 1100, `sorteio ${seed}: ${id} isolada (${nearest})`);
      if (!id.startsWith('vaga-')) continue;
      assert.ok(
        all.some(([other, [ox, oz]]) => (level.get(other) ?? 99) <= 6 && Math.hypot(x - ox, z - oz) <= 2500),
        `sorteio ${seed}: ${id} sem base fácil por perto`
      );
    }
  }
  const moved = applyBases(map.places, drawBases(map, 9));
  assert.equal(moved.length, map.places.length);
});

test('Mapa do Mundo: as cinco regiões, com o campo no meio', () => {
  assert.equal(getRegion(0, 0), 'campo');
  const seen = new Set<string>();
  for (let x = -3000; x <= 3000; x += 200) {
    for (let z = -3000; z <= 3000; z += 200) seen.add(getRegion(x, z));
  }
  assert.deepEqual([...seen].sort(), ['campo', 'cerrado', 'chapada', 'mata', 'serra']);
});

test('Mapa do Mundo: a vegetação é a soma dos blocos prontos reaproveitados', () => {
  const map = buildWorldMap();
  assert.ok(map.tiles.length <= map.blocks.length / 20, 'os blocos prontos não estão sendo reaproveitados');
  const expanded = map.blocks.flatMap((block) => {
    const removed = new Set(block.removed);
    return expandBlock(map.tiles[block.tile], block).filter((_, i) => !removed.has(i));
  });
  const key = (p: { prefab: string; x: number; z: number }) => `${p.prefab}|${p.x.toFixed(2)}|${p.z.toFixed(2)}`;
  assert.deepEqual(expanded.map(key).sort(), map.props.map(key).sort());
});

test('Mapa do Mundo: o castelo inimigo é vermelho, não azul como o seu', () => {
  for (const tier of [1, 2, 3, 4, 5] as const) {
    const own = WORLD_PREFABS[`cidade${tier}`];
    const enemy = WORLD_PREFABS[`bot${tier}`];
    assert.equal(enemy.length, own.length);
    const flags = enemy.filter((p) => p.name.startsWith('Bandeira'));
    assert.ok(flags.length > 0 && flags.every((p) => p.color[0] > p.color[2]));
  }
});
