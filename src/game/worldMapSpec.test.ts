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
  buildWorldMap,
  cityTier,
  expandBlock,
  PLAYER_SLOTS,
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
      // A vaga 1 é o próprio centro: quem está nela vê o seu Castelo ali, não o lote
      if (a.kind === 'cidade' && b.id === 'vaga-1') continue;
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

test('Mapa do Mundo: 36 bases Bot e 12 vagas de jogadores, cada vaga com uma base fácil por perto', () => {
  const map = buildWorldMap();
  const bots = map.places.filter((p) => p.kind === 'bot');
  assert.equal(bots.length, 36);
  const slots = map.places.filter((p) => p.kind === 'vaga');
  assert.equal(slots.length, 12);
  assert.deepEqual(
    slots.map((p) => [p.id, p.x, p.z]),
    PLAYER_SLOTS.map(([x, z], i) => [`vaga-${i + 1}`, x, z])
  );
  const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  // As dez do centro sobem de nível a cada passo para longe
  const near = bots.slice(0, 10).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  for (let i = 1; i < near.length; i++) {
    assert.ok(near[i].level > near[i - 1].level, `${near[i].name} fora de ordem`);
  }
  for (const slot of slots) {
    assert.ok(
      bots.some((b) => b.level <= 6 && distance(b, slot) <= 500),
      `${slot.id} sem base fácil por perto`
    );
    for (const other of slots) {
      if (other !== slot) assert.ok(distance(slot, other) >= 900, `${slot.id} perto demais de ${other.id}`);
    }
  }
  assert.deepEqual([...new Set(bots.map((b) => cityTier(b.level)))].sort(), [1, 2, 3, 4, 5]);
  assert.ok(bots.every((b) => b.name && Math.max(Math.abs(b.x), Math.abs(b.z)) <= WORLD_CAMERA_LIMIT));
  // Nada em cima de uma base ou de uma vaga
  for (const base of [...bots, ...slots]) {
    for (const m of map.landmarks) {
      assert.ok(distance(m, base) >= 30, `${m.prefab} em cima de ${base.id}`);
    }
  }
  assert.ok(map.props.every((p) => p.prefab !== ('laje' as string)), 'sem trilhas de pedra');
});

test('Mapa do Mundo: a vegetação é a soma dos blocos prontos reaproveitados', () => {
  const map = buildWorldMap();
  assert.ok(map.tiles.length < map.blocks.length / 20, 'os blocos prontos não estão sendo reaproveitados');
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
