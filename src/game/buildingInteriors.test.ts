import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEffectiveFurnitureLevels,
  getFurnitureUpgradeCostGold,
  getInteriorCompletionPct,
  getInteriorItems,
  getInteriorResidents,
  getKeepOverviewStats,
  hasCutawayInterior,
  isCutawayRoofPartName,
  isHiddenUnbuiltFurniturePart,
} from './buildingInteriors';
import {
  computeKingdomTotals,
  computeResourceRatesPerMinute,
  createInitialKingdomState,
  deserializeKingdomSave,
  PLOT_DEFINITIONS,
  serializeKingdomSave,
  trainTroopBatch,
  upgradePlotFurniture,
} from './kingdomState';
import { getMaxTrainableBatch } from './barracksSystem';
import { addBarracks } from './kingdomBuildingsSpec';
import { buildKingshotClientLuau } from './kingshotLuau';
import { PLOT_FOUNDATIONS } from './kingdomTerrainSpec';
import { buildKingdomSceneSpec } from './sceneSpec';
import { PartBuilder } from './sceneTypes';

test('buildingInteriors exposes Kingshot cutaway metadata, recommendations, and residents', () => {
  assert.equal(hasCutawayInterior('kitchen'), true);
  assert.equal(hasCutawayInterior('cottage'), true);
  assert.equal(hasCutawayInterior('keep'), true);
  assert.equal(hasCutawayInterior('tower'), false);

  assert.equal(isCutawayRoofPartName('kitchen', 'KitRoof0'), true);
  assert.equal(isCutawayRoofPartName('kitchen', 'KitChimney'), true);
  assert.equal(isCutawayRoofPartName('kitchen', 'KitAwning'), true);
  assert.equal(isCutawayRoofPartName('kitchen', 'KitOven'), false);
  assert.equal(isCutawayRoofPartName('cottage', 'CotRoofRidge'), true);
  assert.equal(isCutawayRoofPartName('cottage', 'CotChim'), true);
  assert.equal(isCutawayRoofPartName('cottage', 'CotChimCap'), true);
  assert.equal(isCutawayRoofPartName('cottage', 'CotBedFrame'), false);
  assert.equal(isCutawayRoofPartName('cottage', 'CotTableTop'), false);

  // Cozinha starts 4/8 (50%), Abrigo starts 2/8 (25%) with 4 stations each
  const kitItems = getInteriorItems('kitchen');
  const cotItems = getInteriorItems('cottage');
  assert.equal(kitItems.length, 4);
  assert.equal(cotItems.length, 4);
  assert.equal(getInteriorCompletionPct('kitchen'), 50);
  assert.equal(getInteriorCompletionPct('cottage'), 25);

  // Recommendations are explicitly marked on key stations
  assert.equal(kitItems.find((i) => i.id === 'forno')?.recommended, true);
  assert.equal(cotItems.find((i) => i.id === 'beliche')?.recommended, true);
  assert.equal(cotItems.find((i) => i.id === 'suporte')?.recommended, true);

  const lv = getEffectiveFurnitureLevels('cottage');
  assert.equal(lv.beliche, 1);
  assert.equal(lv.mesa_abrigo, 1);
  assert.equal(lv.suporte, 0);
  assert.equal(lv.armario, 0);

  // Optional unbuilt Abrigo stations stay hidden during cutaway until built (lv > 0)
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotDisplayStand', lv), true);
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotShelfBarA', lv), true);
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotChest', lv), true);
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotBucket', lv), true);
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotBroomHandle', lv), true);
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotBedFrame', lv), false);
  assert.equal(isHiddenUnbuiltFurniturePart('cottage', 'CotTableTop', lv), false);
  assert.equal(
    isHiddenUnbuiltFurniturePart('cottage', 'CotDisplayStand', { ...lv, suporte: 1 }),
    false
  );
  assert.equal(
    isHiddenUnbuiltFurniturePart('cottage', 'CotChest', { ...lv, armario: 1 }),
    false
  );

  // Residents exist for both Cozinha and Abrigo
  assert.equal(getInteriorResidents('cozinha', 'kitchen').length, 2);
  assert.equal(getInteriorResidents('casa1', 'cottage').length, 2);
  assert.equal(getInteriorResidents('centro', 'keep').length, 2);
  assert.equal(getInteriorResidents('torre1', 'tower').length, 0);
});

test('enlarged Abrigo geometry stays strictly inside all 4 casa foundations and keeps cutaway parts clean', () => {
  const spec = buildKingdomSceneSpec(createInitialKingdomState('starter'));
  const parts = spec.parts.filter((p) => p.plotId === 'casa1');
  const kitParts = spec.parts.filter((p) => p.plotId === 'cozinha');

  const pad = parts.find((p) => p.name.startsWith('CotPad_'));
  assert.ok(pad, 'CotPad must exist');
  assert.ok(pad.size[0] >= 14.0 && pad.size[2] >= 11.0, 'Abrigo must be enlarged for spacious cutaway');

  for (const id of ['casa1', 'casa2', 'casa3', 'casa4']) {
    const f = PLOT_FOUNDATIONS.find((pf) => pf.id === id);
    assert.ok(f, `Foundation ${id} must exist`);
    assert.ok(pad.size[0] < f.w, `CotPad width (${pad.size[0]}) must fit inside ${id} (${f.w})`);
    assert.ok(pad.size[2] < f.d, `CotPad depth (${pad.size[2]}) must fit inside ${id} (${f.d})`);
    const def = PLOT_DEFINITIONS.find((d) => d.id === id);
    assert.ok(def?.label.startsWith('Abrigo '), `${id} must be labeled as Abrigo`);
  }

  // Every required Abrigo interior station part exists in the generated model
  for (const expectedPrefix of [
    'CotCornerPost',
    'CotFloor',
    'CotRug',
    'CotBedFrame',
    'CotBunkTop',
    'CotBunkLadder',
    'CotTableTop',
    'CotStool',
    'CotDisplayStand',
    'CotShelfBarA',
    'CotChest',
    'CotBucket',
    'CotBroomHandle',
  ]) {
    assert.ok(
      parts.some((p) => p.name === expectedPrefix || p.name.startsWith(`${expectedPrefix}_`)),
      `Enlarged Abrigo must include ${expectedPrefix}`
    );
  }

  // Real suffixed roof/chimney/smoke parts must be stripped during cutaway!
  const cotChim = parts.find((p) => p.name.startsWith('CotChim_'));
  const cotRoof = parts.find((p) => p.name.startsWith('CotRoof'));
  const kitChim = kitParts.find((p) => p.name.startsWith('KitChimney_'));
  const kitRoof = kitParts.find((p) => p.name.startsWith('KitRoof'));
  assert.ok(cotChim && isCutawayRoofPartName('cottage', cotChim.name));
  assert.ok(cotRoof && isCutawayRoofPartName('cottage', cotRoof.name));
  assert.ok(kitChim && isCutawayRoofPartName('kitchen', kitChim.name));
  assert.ok(kitRoof && isCutawayRoofPartName('kitchen', kitRoof.name));
});

test('o Quartel tem interior: corte, quatro móveis e vagas a mais no lote', () => {
  assert.equal(hasCutawayInterior('barracks'), true);
  assert.equal(getInteriorItems('barracks').length, 4);
  assert.equal(getInteriorCompletionPct('barracks'), 25);
  assert.equal(getInteriorResidents('quartel', 'barracks').length, 2);

  const pb = new PartBuilder();
  addBarracks(pb, 0, 0, 10);
  const names = pb.parts.map((p) => p.name);
  const visible = names.filter((n) => !isCutawayRoofPartName('barracks', n));
  // Sai o 2º andar, a torre e a fachada alta; ficam as paredes, a mureta e os móveis
  assert.ok(!visible.some((n) => /^Bar(F2|Tow|Cornice|Gate|F1Front)/.test(n)));
  for (const prefix of ['BarF1CoreBack', 'BarF1CoreSide', 'BarF1CoreLow', 'BarHallFloor']) {
    assert.ok(visible.some((n) => n.startsWith(prefix)), `falta ${prefix}`);
  }
  for (const prefix of ['BarBunk', 'BarArm', 'BarDummy', 'BarMesa']) {
    assert.ok(visible.some((n) => n.startsWith(prefix)), `falta o móvel ${prefix}`);
  }

  const levels = getEffectiveFurnitureLevels('barracks');
  assert.equal(isHiddenUnbuiltFurniturePart('barracks', 'BarDummyPost', levels), true);
  assert.equal(isHiddenUnbuiltFurniturePart('barracks', 'BarMesaTop', levels), true);
  assert.equal(isHiddenUnbuiltFurniturePart('barracks', 'BarBunkFrame', levels), false);

  // As miniaturas do Roblox saem do prefab do próprio Quartel, não do da Cozinha
  assert.ok(buildKingshotClientLuau().includes('kind == "barracks" and "quartel"'));

  const base = createInitialKingdomState('starter');
  const start = {
    ...base,
    gold: 100000,
    food: 100000,
    plots: { ...base.plots, quartel: { ...base.plots.quartel, level: 5 } },
  };
  const built = upgradePlotFurniture(start, 'quartel', 'mesa_comando');
  assert.equal(built.ok, true);
  const before = getMaxTrainableBatch(start, 'archer').capacity;
  assert.equal(getMaxTrainableBatch(built.state, 'archer').capacity, before + 2);
  assert.equal(trainTroopBatch(built.state, 'archer', before + 2, { requireBarracks: true }).ok, true);
  assert.equal(trainTroopBatch(built.state, 'archer', before + 3, { requireBarracks: true }).ok, false);
});

test('o Castelo tem Salão do Trono: corte, quatro móveis e o Cofre rende ouro', () => {
  assert.equal(getInteriorItems('keep').length, 4);
  assert.equal(getInteriorCompletionPct('keep'), 25);

  const spec = buildKingdomSceneSpec(createInitialKingdomState('starter'));
  const names = spec.parts.filter((p) => p.plotId === 'centro').map((p) => p.name);
  const visible = names.filter((n) => !isCutawayRoofPartName('keep', n));
  // Sai o terraço, a torre, o telhado e a fachada alta; ficam o salão, a mureta e os móveis
  assert.ok(!visible.some((n) => /^Keep(Deck|Upper|Roof|Flag|FrontWall|FrontTop|Door)/.test(n)));
  for (const prefix of ['KeepFloor', 'KeepWallN', 'KeepLowWall', 'KeepThrone', 'KeepMap', 'KeepVault', 'KeepFeast']) {
    assert.ok(visible.some((n) => n.startsWith(prefix)), `falta ${prefix}`);
  }

  const levels = getEffectiveFurnitureLevels('keep');
  assert.equal(isHiddenUnbuiltFurniturePart('keep', 'KeepVaultChest', levels), true);
  assert.equal(isHiddenUnbuiltFurniturePart('keep', 'KeepFeastTop', levels), true);
  assert.equal(isHiddenUnbuiltFurniturePart('keep', 'KeepThroneSeat', levels), false);

  assert.ok(buildKingshotClientLuau().includes('kind == "keep" and "centro"'));

  const base = createInitialKingdomState('starter');
  const start = { ...base, gold: 100000 };
  const built = upgradePlotFurniture(start, 'centro', 'cofre');
  assert.equal(built.ok, true);
  assert.equal(
    computeResourceRatesPerMinute(built.state).goldPerMin,
    computeResourceRatesPerMinute(start).goldPerMin + 6
  );
});

test('upgradePlotFurniture constructs optional stations, updates economy/power, enforces guards, and persists via save', () => {
  const start = createInitialKingdomState('starter');
  const baseTotals = computeKingdomTotals(start);
  const baseRates = computeResourceRatesPerMinute(start);
  const cotItems = getInteriorItems('cottage');
  const suporteSpec = cotItems.find((i) => i.id === 'suporte')!;
  const armarioSpec = cotItems.find((i) => i.id === 'armario')!;

  // Build Suporte de exposição
  const suporteCost = getFurnitureUpgradeCostGold(suporteSpec, 0);
  const res1 = upgradePlotFurniture(start, 'casa1', 'suporte');
  assert.equal(res1.ok, true);
  assert.equal(res1.state.gold, start.gold - suporteCost);
  assert.equal(res1.state.plots.casa1.furnitureLevels?.suporte, 1);
  assert.equal(getInteriorCompletionPct('cottage', res1.state.plots.casa1), 38);

  // Build Baú & Despensa
  const armarioCost = getFurnitureUpgradeCostGold(armarioSpec, 0);
  const res2 = upgradePlotFurniture(res1.state, 'casa1', 'armario');
  assert.equal(res2.ok, true);
  assert.equal(res2.state.gold, res1.state.gold - armarioCost);
  assert.equal(res2.state.plots.casa1.furnitureLevels?.armario, 1);
  assert.equal(getInteriorCompletionPct('cottage', res2.state.plots.casa1), 50);

  // Economy & power bonuses must reflect both newly built Abrigo stations
  const afterTotals = computeKingdomTotals(res2.state);
  const afterRates = computeResourceRatesPerMinute(res2.state);
  assert.equal(
    afterRates.goldPerMin,
    baseRates.goldPerMin + suporteSpec.goldPerMinPerLv + armarioSpec.goldPerMinPerLv
  );
  assert.equal(
    afterRates.foodPerMin,
    baseRates.foodPerMin + suporteSpec.foodPerMinPerLv + armarioSpec.foodPerMinPerLv
  );
  assert.equal(
    afterTotals.power,
    baseTotals.power + suporteSpec.powerPerLv + armarioSpec.powerPerLv
  );

  // Reject invalid / unbuilt / non-interior / broke / max-level attempts
  assert.equal(upgradePlotFurniture(res2.state, 'casa3', 'beliche').ok, false); // unbuilt
  assert.equal(upgradePlotFurniture(res2.state, 'centro', 'forno').ok, false); // non-interior
  assert.equal(upgradePlotFurniture(res2.state, 'casa1', 'inexistente').ok, false); // invalid id
  assert.equal(upgradePlotFurniture({ ...res2.state, gold: 0 }, 'casa1', 'beliche').ok, false); // broke

  const maxedState = {
    ...res2.state,
    gold: 5000,
    plots: {
      ...res2.state.plots,
      casa1: {
        ...res2.state.plots.casa1,
        furnitureLevels: { beliche: 10, mesa_abrigo: 10, suporte: 10, armario: 10 },
      },
    },
  };
  assert.equal(getInteriorCompletionPct('cottage', maxedState.plots.casa1), 100);
  assert.equal(upgradePlotFurniture(maxedState, 'casa1', 'beliche').ok, false);

  // Save/load round-trip preserves furnitureLevels cleanly
  const saved = serializeKingdomSave(res2.state, 1_750_000_000_000);
  const loaded = deserializeKingdomSave(JSON.parse(JSON.stringify(saved)));
  assert.ok(loaded);
  assert.deepEqual(loaded.state.plots.casa1.furnitureLevels, {
    beliche: 1,
    mesa_abrigo: 1,
    suporte: 1,
    armario: 1,
  });

  // Keep overview stat progression & unlock thresholds
  const keepStats1 = getKeepOverviewStats(1);
  assert.equal(keepStats1.attack, 20);
  assert.equal(keepStats1.defense, 50);
  assert.equal(keepStats1.hp, 800);
  assert.equal(keepStats1.perks.find((p) => p.id === 'globais')?.unlocked, false);
  assert.equal(keepStats1.perks.find((p) => p.id === 'terreno')?.unlocked, false);
  const keepStats5 = getKeepOverviewStats(5);
  assert.equal(keepStats5.perks.find((p) => p.id === 'globais')?.unlocked, true);
  assert.equal(keepStats5.perks.find((p) => p.id === 'terreno')?.unlocked, false);
  const keepStats10 = getKeepOverviewStats(10);
  assert.equal(keepStats10.perks.find((p) => p.id === 'terreno')?.unlocked, true);
});
