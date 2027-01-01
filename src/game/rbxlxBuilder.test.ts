import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLIANCE_UNLOCK_KEEP_LEVEL,
  buildOnPlot,
  collectKingdomIncome,
  computeKingdomTotals,
  createAlliance,
  createInitialKingdomState,
  donateToAlliance,
  getPlotSellRefund,
  getPlotTotalInvested,
  getTowerSellRefund,
  getTowerTotalInvested,
  getVisualTier,
  GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  isAllianceUnlocked,
  isGlobaisUnlocked,
  isSellablePlot,
  isTerrenoUnlocked,
  leaveAlliance,
  PLOT_DEFINITIONS,
  sellPlot,
  sellTower,
  TERRENO_UNLOCK_KEEP_LEVEL,
  trainTroop,
  upgradePlot,
} from './kingdomState';
import { addSawmill, addSmelter, addWindmill } from './kingdomBuildingsSpec';
import { PLOT_FOUNDATIONS } from './kingdomTerrainSpec';
import { buildKingshotRbxlx } from './rbxlxBuilder';
import { buildKingdomSceneSpec, getPlotFocusCamera } from './sceneSpec';
import { PartBuilder, type ScenePartSpec } from './sceneTypes';

test('Kingshot starter & expanded .rbxlx support 25 levels, 5 visual tiers, Castle-linked Wall & clean Roblox HUD', () => {
  const starterState = createInitialKingdomState('starter');
  const starterSpec = buildKingdomSceneSpec(starterState);
  const starterXml = buildKingshotRbxlx(starterState);

  assert.ok(
    starterSpec.parts.length >= 250,
    `Expected rich starter kingdom, got ${starterSpec.parts.length} parts`
  );
  assert.ok(starterXml.includes('KingshotServer'));
  assert.ok(starterXml.includes('KingshotClient'));
  assert.ok(starterXml.includes('SpawnLocation'));

  // Strategy mode locks + NO bottom camera buttons in Roblox + return to Geral on "X"
  assert.ok(starterXml.includes('Players.CharacterAutoLoads = false'));
  assert.ok(starterXml.includes('Enum.CameraType.Scriptable'));
  assert.ok(starterXml.includes('Vector3.new(-2, 118, 128)'));
  assert.ok(starterXml.includes('TouchControlsEnabled = false'));
  assert.ok(starterXml.includes('ClickDetector'));
  assert.ok(starterXml.includes('Capacidade de Treinamento'));
  assert.ok(starterXml.includes('curPos:Lerp(goalPos, alpha)'));
  assert.ok(starterXml.includes('returnToZone()'));
  assert.ok(starterXml.includes('applyRenderedKingdom(localPlotState, latestKeepLv)'));
  assert.ok(starterXml.includes('rebuildCastleWall(keepLv or 1)'));
  assert.ok(starterXml.includes('FREE_CAM_MAX_YAW_RAD = 0.49'));
  assert.ok(starterXml.includes('FREE_CAM_MIN_DIST = 44'));
  assert.ok(starterXml.includes('FREE_CAM_MAX_DIST = 195'));
  assert.ok(starterXml.includes('CAM_MIN_X = -98'));
  assert.ok(starterXml.includes('CAM_MAX_Z = 152'));
  assert.ok(starterXml.includes('freeCamApi.pan'));
  assert.ok(starterXml.includes('freeCamApi.orbit'));
  assert.ok(starterXml.includes('freeCamApi.zoom'));
  // Zoom de dois dedos próprio: o ponto entre os dedos fica parado (o TouchPinch antigo saltava)
  assert.ok(starterXml.includes('freeCamApi.pinch'));
  // A barra do topo começa depois dos botões do Roblox, e o jogo fica travado deitado
  assert.ok(starterXml.includes('Enum.ScreenInsets.TopbarSafeInsets'));
  assert.ok(starterXml.includes('<token name="ScreenOrientation">2</token>'));
  assert.ok(starterXml.includes('Enum.ScreenOrientation.LandscapeSensor'));
  assert.ok(
    starterXml.includes('modalBg.Active = true'),
    'Modal backdrop must sink clicks in Roblox'
  );
  assert.ok(starterXml.includes('modal.Active = true'), 'Modal card must sink clicks in Roblox');
  assert.ok(
    starterXml.includes(
      'if modalBg.Visible or (os.clock() - lastModalClosedAt) &lt; 0.18 then return end'
    ),
    'OpenPlotModal must guard against open modal and rapid reopen after closing X'
  );
  assert.ok(
    starterXml.includes('if clicked then return end'),
    'Modal action buttons must guard against double-taps'
  );
  assert.ok(!starterXml.includes('camBar'), 'Bottom camera bar must be removed from Roblox HUD');
  assert.ok(
    !starterXml.includes('ScrollingFrame'),
    'Bottom scrolling camera strip must not appear in Roblox'
  );
  assert.ok(!starterXml.includes('ProximityPrompt'));

  // Max level 25 & 5 distinct visual tier prefabs embedded in ServerStorage.KingshotPrefabs
  for (const def of PLOT_DEFINITIONS) {
    assert.equal(def.maxLevel, 25, `${def.id} must have maxLevel = 25`);
  }
  assert.ok(starterXml.includes('KingshotPrefabs'));
  assert.ok(starterXml.includes('SellTower'));
  assert.ok(starterXml.includes('TERRENO_UNLOCK_LV'));
  assert.ok(starterXml.includes('GLOBAL_AREA_UNLOCK_LV'));
  assert.ok(starterXml.includes('ALLIANCE_UNLOCK_LV'));
  assert.ok(!starterXml.includes('zoneBar'), 'Old bottom zoneBar must be removed');
  assert.ok(!starterXml.includes('arrowTerreno'), '2D floating HUD arrows must be removed');
  assert.ok(!starterXml.includes('ZoneNavArrows'), '3D ZoneNavArrows folder must be removed');
  assert.ok(!starterXml.includes('ZoneArrow_BaseToTerreno'), '3D ZoneArrow parts must be removed');
  assert.ok(!starterXml.includes('ZoneNavHit_'), 'ZoneNavHit click detectors must be removed');
  assert.ok(!starterXml.includes('TerrenoToGlobais'), 'Zone arrow transition IDs must be removed');
  assert.ok(!starterXml.includes('GlobaisToTerreno'), 'Zone arrow transition IDs must be removed');
  assert.ok(!starterXml.includes('GlobaisToBase'), 'GlobaisToBase arrow must be removed');
  assert.ok(!starterXml.includes('ZoneNavLabel_'), 'Floating text labels above arrows must be removed in Roblox');
  assert.ok(!starterXml.includes('ZoneNavBillboard'), 'No BillboardGui pills above zone arrows in Roblox');
  assert.ok(!starterXml.includes('ToEulerAnglesZYX'), 'ToEulerAnglesZYX does not exist in Roblox CFrame API');
  assert.ok(starterXml.includes('baseRotCF'));
  assert.ok(starterXml.includes('^LeaderStarMain'));
  assert.ok(!starterXml.includes('syncZoneArrowVisibility'), 'syncZoneArrowVisibility must be removed');
  assert.ok(!starterXml.includes('zonePadParts'), 'zonePadParts must be removed');
  assert.ok(starterXml.includes('Vector3.new(54, 98, 224)'));
  assert.ok(starterXml.includes('Vector3.new(-75, 96, 222)'));
  assert.ok(starterXml.includes('Vender Torre'));
  assert.ok(starterXml.includes('Excluir '));
  assert.ok(starterXml.includes('st.resourceKind = nil'));
  assert.ok(starterXml.includes('elseif def.kind == &quot;tower&quot; or def.customizableResource then'));
  for (const key of [
    'centro:t1',
    'centro:t5',
    'cozinha:t3',
    'moinho:t4',
    'torre1:empty',
    'torre2:ballista:t2',
    'torre1:cannon:t5',
    'terreno1:empty',
    'terreno1:windmill:t1',
    'terreno3:sawmill:t5',
    'terreno6:smelter:t3',
    'placar:t1',
    'placar:t5',
    'alianca:empty',
    'alianca:t1',
    'alianca:t5',
    'wall:t1',
    'wall:t2',
    'wall:t3',
    'wall:t4',
    'wall:t5',
  ]) {
    assert.ok(starterXml.includes(`[&quot;${key}&quot;]`), `Missing tiered prefab key: ${key}`);
  }
  for (const prefabDetail of [
    'KitSignBoard',
    'MillSailCloth',
    'MillSiloBase',
    'SawLumberRack',
    'SawBench',
    'SmeltFurnace2',
    'SmeltLava',
    'BalBowL',
    'CanBarrel',
    'CastleMerlon',
    'WagonCover',
    'KeepThroneSeat',
    'KeepMapTop',
    'KeepPilaster',
    'KeepCornice',
    'KitOven',
    'CotBedBlanket',
    'HallTable',
    'SmeltAnvilTop',
    'BarRack',
    'BarSword',
    'GateFinial',
  ]) {
    assert.ok(
      starterXml.includes(prefabDetail),
      `Missing 1:1 prefab detail in XML: ${prefabDetail}`
    );
  }
  for (const removedWheel of ['WaterWheelHub', 'WheelSpoke', 'WheelPaddle']) {
    assert.ok(
      !starterXml.includes(removedWheel),
      `Removed river wheel part must not remain: ${removedWheel}`
    );
  }
  assert.ok(
    !starterXml.includes('KitFork'),
    'Clipping white roof fork (KitFork*) must be removed from Cozinha Real'
  );
  for (const renamed of ['Moinho de Trigo', 'Serraria da Floresta', 'Fundição Real']) {
    assert.ok(starterXml.includes(renamed), `Missing renamed building in XML: ${renamed}`);
  }
  assert.ok(!starterXml.includes('Serraria do Rio'), 'Old river name must be removed');

  // Zero legacy assets / forbidden instances
  for (const forbidden of [
    'rbxassetid://',
    'class="Texture"',
    'class="Decal"',
    'class="PointLight"',
    'PortalDungeonSystem',
    'ShopPad',
    'InnRoof',
    'CampFlame',
    'FarmWall',
  ]) {
    assert.ok(!starterXml.includes(forbidden), `Forbidden legacy token found: ${forbidden}`);
  }

  // Balanced <Item> tags
  const opens = (starterXml.match(/<Item /g) ?? []).length;
  const closes = (starterXml.match(/<\/Item>/g) ?? []).length;
  assert.equal(opens, closes, 'Unbalanced <Item> XML tags');

  // Expanded fortified kingdom elements (Tier 5 Keep + Wall!)
  const expandedState = createInitialKingdomState('expanded');
  const expandedSpec = buildKingdomSceneSpec(expandedState);
  for (const required of [
    'KeepCrownTip',
    'KeepPilaster',
    'KeepCornice',
    'CastleWall',
    'GateTower',
    'GateFinial',
    'BastionFinial',
    'WagonCover',
    'MillSailCloth',
    'MillSiloBase',
    'HallBanner',
    'SawLumberRack',
    'SmeltFurnace2',
    'SmeltLava',
    'BarBanner',
    'BalBowL',
    'CanBarrel',
  ]) {
    assert.ok(
      expandedSpec.parts.some((p) => p.name.startsWith(required)),
      `Missing expanded Tier-5 Kingshot element: ${required}`
    );
  }

  // Clean layered road network elements (no Z-fighting coplanar paths)
  for (const roadEl of [
    'KeepPlazaOct',
    'InnerRingSurface',
    'InnerRingJoint',
    'RoyalRoadSurface',
    'RoadStone',
    'NorthPromSurface',
    'WestNorthLaneSurface',
    'KeepSpurSurface',
    'OuterAveSurface',
    'OuterSpurSurface',
  ]) {
    assert.ok(
      starterSpec.parts.some((p) => p.name.startsWith(roadEl)),
      `Missing clean road network element: ${roadEl}`
    );
  }

  // River, bridge, dock & old scattered confetti dots must be removed
  for (const removed of ['River', 'LogBridge', 'LogPlank', 'DockDeck', 'DockRoof', 'BridgePath']) {
    assert.equal(
      starterSpec.parts.some((p) => p.name.startsWith(removed)),
      false,
      `Removed river/bridge element still present: ${removed}`
    );
  }

  // Diverse forests, polished meadow terrain, shrubs, rock clusters, flower beds & flanking mountains
  for (const landscapeEl of [
    'ValleyFloor',
    'FoothillShelf',
    'PineT1',
    'OakCanopyMain',
    'BirchCrownLow',
    'CypressLow',
    'ShrubBase',
    'RockMain',
    'FlowerBed',
    'FlowerBloom',
    'LogFallen',
    'FlankMtnWBase',
    'FlankMtnEBase',
  ]) {
    assert.ok(
      starterSpec.parts.some((p) => p.name.startsWith(landscapeEl)),
      `Missing polished landscape/forest element: ${landscapeEl}`
    );
  }

  // Frontier wall/fence must span mountain-to-mountain in both starter (T1) and expanded (T5);
  // overlap.test.ts confere que as pontas encostam na rocha sem entrar
  const starterWallXs = starterSpec.parts
    .filter((p) => p.name.startsWith('WoodFencePost'))
    .map((p) => p.position[0]);
  assert.ok(
    Math.min(...starterWallXs) <= -85 && Math.max(...starterWallXs) >= 90,
    `Starter fence must reach both mountains, got [${Math.min(...starterWallXs)}, ${Math.max(...starterWallXs)}]`
  );
  const expandedWallXs = expandedSpec.parts
    .filter((p) => p.name.startsWith('Bastion'))
    .map((p) => p.position[0]);
  assert.ok(
    Math.min(...expandedWallXs) <= -85 && Math.max(...expandedWallXs) >= 90,
    `Expanded fortress wall must reach both mountains, got [${Math.min(...expandedWallXs)}, ${Math.max(...expandedWallXs)}]`
  );

  // Ensure wall-evolution cleanup never matches road, terrain, forest or mountain parts
  assert.ok(
    !starterXml.includes('n:match("^Gate")'),
    'Wall cleanup regex must not use overly broad "^Gate"'
  );
  const cleanupPrefixes = [
    'WoodFence',
    'LowWall',
    'CastleWall',
    'GatePost',
    'GateTorch',
    'GateArch',
    'GatePortcullis',
    'GateBanner',
    'GateTower',
    'GateSpire',
    'GateFinial',
    'GateLantern',
    'Bastion',
    'Wagon',
    'Caravan',
    'WallTorch',
  ];
  const nonWallPrefixes = [
    'RoyalRoad',
    'InnerRing',
    'NorthAve',
    'NorthProm',
    'MillSpur',
    'HallSpur',
    'SawmillSpur',
    'WestAve',
    'KitchenSpur',
    'BarracksSpur',
    'WestNorthLane',
    'SWLoop',
    'TowerSpur',
    'Casa',
    'EastAve',
    'EastNorthLane',
    'EastTowerLane',
    'TowerSpur',
    'OuterPlaza',
    'OuterAve',
    'OuterSpur',
    'GlobaisSpur',
    'DoorApron',
    'KeepPlaza',
    'RoadStone',
    'Valley',
    'MeadowContour',
    'Foothill',
    'Pine',
    'Oak',
    'Birch',
    'Cypress',
    'Shrub',
    'Rock',
    'Flower',
    'LogFallen',
    'LogMoss',
    'HorizonMtn',
    'FlankMtn',
    'SkyCloud',
  ];
  for (const part of starterSpec.parts) {
    if (!nonWallPrefixes.some((rp) => part.name.startsWith(rp))) continue;
    for (const cp of cleanupPrefixes) {
      assert.equal(
        part.name.startsWith(cp),
        false,
        `Non-wall part ${part.name} collides with wall cleanup prefix ^${cp}`
      );
    }
  }

  // Building entrance orientations match road connections
  const byId = new Map(PLOT_DEFINITIONS.map((d) => [d.id, d]));
  assert.equal(byId.get('casa4')?.yaw, Math.PI, 'Casa Sul must face North toward SWLoop');
  for (const id of [
    'casa1',
    'casa2',
    'casa3',
    'cozinha',
    'moinho',
    'serraria',
    'fundicao',
    'quartel',
    'torre2',
    'torre3',
  ]) {
    assert.equal(byId.get(id)?.yaw ?? 0, 0, `${id} should be axis-aligned (yaw = 0)`);
  }

  // Focus camera clearance: NO plot focus camera may ever sit inside the Castle volume!
  for (const def of PLOT_DEFINITIONS) {
    const cam = getPlotFocusCamera(def.id, def.x, def.z, def.kind);
    const [px, py, pz] = cam.position;
    const insideCastle = Math.abs(px) < 12 && Math.abs(pz) < 12 && py < 36;
    assert.equal(
      insideCastle,
      false,
      `Focus camera for ${def.id} placed inside Castle at (${px}, ${py}, ${pz})`
    );
  }
  assert.ok(
    starterXml.includes('def.z &lt; -10 and math.abs(def.x) &lt; 28'),
    'Missing Luau north-plot camera guard'
  );
});

test('5 visual tiers map cleanly across Lv 1–25 and Wall evolves automatically with Castle', () => {
  assert.equal(getVisualTier(0), 0);
  assert.equal(getVisualTier(1), 1);
  assert.equal(getVisualTier(4), 1);
  assert.equal(getVisualTier(5), 2);
  assert.equal(getVisualTier(9), 2);
  assert.equal(getVisualTier(10), 3);
  assert.equal(getVisualTier(14), 3);
  assert.equal(getVisualTier(15), 4);
  assert.equal(getVisualTier(19), 4);
  assert.equal(getVisualTier(20), 5);
  assert.equal(getVisualTier(25), 5);

  let state = createInitialKingdomState('starter');
  state = { ...state, gold: 50000, food: 20000 };
  const t0 = computeKingdomTotals(state);
  assert.equal(t0.towerCount, 1);

  // Build Ballista tower on torre2
  const buildRes = buildOnPlot(state, 'torre2', 'ballista');
  assert.equal(buildRes.ok, true);
  state = buildRes.state;
  assert.ok(computeKingdomTotals(state).defenseDps > t0.defenseDps);

  // Collect income increases gold and food
  const collected = collectKingdomIncome(state);
  assert.ok(collected.gold > state.gold);
  assert.ok(collected.food > state.food);
  state = collected;

  // Upgrading Keep evolves wallLevel right alongside the Castle up to Tier 5!
  for (let i = 0; i < 9; i++) {
    const res = upgradePlot(state, 'centro');
    assert.equal(res.ok, true);
    state = res.state;
    assert.equal(state.wallLevel, state.plots.centro.level);
    assert.equal(state.wallBuilt, state.plots.centro.level >= 2);
  }
  assert.equal(state.plots.centro.level, 10);
  assert.equal(getVisualTier(state.wallLevel), 3);

  // Train troop increases power & deducts resources
  const trainRes = trainTroop(state, 'knight');
  assert.equal(trainRes.ok, true);
  assert.equal(trainRes.state.troops.knight, 1);
  assert.ok(computeKingdomTotals(trainRes.state).power > computeKingdomTotals(state).power);
});

test('Tower selling refunds exact 50%, rejects non-towers, and Terreno unlocks automatically at Keep Lv 10', () => {
  let state = createInitialKingdomState('starter');
  state = { ...state, gold: 80000, food: 30000 };

  // Outer Terreno has 6 customizable plots and starts locked below Keep Lv 10
  const terrenoPlots = PLOT_DEFINITIONS.filter((d) => d.zone === 'terreno');
  assert.equal(terrenoPlots.length, 6);
  for (const tp of terrenoPlots) {
    assert.equal(tp.customizableResource, true);
  }
  assert.equal(isTerrenoUnlocked(state), false);
  const lockedAttempt = buildOnPlot(state, 'terreno1', undefined, 'windmill');
  assert.equal(lockedAttempt.ok, false);

  // Selling non-towers or unbuilt towers must be rejected
  assert.equal(sellTower(state, 'centro').ok, false);
  assert.equal(sellTower(state, 'moinho').ok, false);
  assert.equal(sellTower(state, 'terreno1').ok, false);
  assert.equal(sellTower(state, 'torre2').ok, false);

  // Build Ballista on torre2, upgrade to Lv 3, then sell for exact 50% of invested gold & food
  const bRes = buildOnPlot(state, 'torre2', 'ballista');
  assert.equal(bRes.ok, true);
  state = bRes.state;
  state = upgradePlot(state, 'torre2').state;
  state = upgradePlot(state, 'torre2').state;
  assert.equal(state.plots.torre2.level, 3);

  const torre2Def = PLOT_DEFINITIONS.find((d) => d.id === 'torre2')!;
  const invested = getTowerTotalInvested(torre2Def, 'ballista', 3);
  const expectedRefund = getTowerSellRefund(torre2Def, state.plots.torre2);
  assert.equal(expectedRefund.gold, Math.floor(invested.gold * 0.5));
  assert.equal(expectedRefund.food, Math.floor(invested.food * 0.5));

  const goldBefore = state.gold;
  const foodBefore = state.food;
  const sRes = sellTower(state, 'torre2');
  assert.equal(sRes.ok, true);
  assert.equal(sRes.refund.gold, expectedRefund.gold);
  assert.equal(sRes.refund.food, expectedRefund.food);
  assert.equal(sRes.state.gold, goldBefore + expectedRefund.gold);
  assert.equal(sRes.state.food, foodBefore + expectedRefund.food);
  assert.equal(sRes.state.plots.torre2.level, 0);
  assert.equal(sRes.state.plots.torre2.towerType, undefined);

  // Rebuilding a different tower type on the sold plot works cleanly
  const rebuildRes = buildOnPlot(sRes.state, 'torre2', 'cannon');
  assert.equal(rebuildRes.ok, true);
  assert.equal(rebuildRes.state.plots.torre2.towerType, 'cannon');
  state = rebuildRes.state;

  // Upgrade Keep to Lv 9 -> still locked; Lv 10 -> automatically unlocked!
  for (let lv = 1; lv < TERRENO_UNLOCK_KEEP_LEVEL - 1; lv++) {
    state = upgradePlot(state, 'centro').state;
  }
  assert.equal(state.plots.centro.level, 9);
  assert.equal(isTerrenoUnlocked(state), false);
  const keep10Res = upgradePlot(state, 'centro');
  assert.equal(keep10Res.ok, true);
  state = keep10Res.state;
  assert.equal(state.plots.centro.level, 10);
  assert.equal(isTerrenoUnlocked(state), true);

  // Player can choose windmill, sawmill, or smelter on unlocked outer plots
  const beforeTotals = computeKingdomTotals(state);
  const t1 = buildOnPlot(state, 'terreno1', undefined, 'windmill');
  assert.equal(t1.ok, true);
  assert.equal(t1.state.plots.terreno1.resourceKind, 'windmill');
  const t2 = buildOnPlot(t1.state, 'terreno2', undefined, 'sawmill');
  assert.equal(t2.ok, true);
  assert.equal(t2.state.plots.terreno2.resourceKind, 'sawmill');
  const t3 = buildOnPlot(t2.state, 'terreno3', undefined, 'smelter');
  assert.equal(t3.ok, true);
  assert.equal(t3.state.plots.terreno3.resourceKind, 'smelter');
  const afterTotals = computeKingdomTotals(t3.state);
  assert.ok(afterTotals.foodPerTick > beforeTotals.foodPerTick);
  assert.ok(afterTotals.goldPerTick > beforeTotals.goldPerTick);

  // Demolishing customizable Terreno buildings (windmill, sawmill, smelter) refunds exact 50%
  // while core base buildings remain non-deletable.
  assert.equal(sellPlot(t3.state, 'centro').ok, false);
  assert.equal(sellPlot(t3.state, 'cozinha').ok, false);
  assert.equal(sellPlot(t3.state, 'moinho').ok, false);
  assert.equal(sellPlot(t3.state, 'serraria').ok, false);
  assert.equal(sellPlot(t3.state, 'fundicao').ok, false);
  assert.equal(sellPlot(t3.state, 'terreno5').ok, false);

  let terrenoState = upgradePlot(t3.state, 'terreno2').state;
  terrenoState = upgradePlot(terrenoState, 'terreno2').state;
  assert.equal(terrenoState.plots.terreno2.level, 3);

  for (const [plotId, expectedKind] of [
    ['terreno1', 'windmill'],
    ['terreno2', 'sawmill'],
    ['terreno3', 'smelter'],
  ] as const) {
    const pDef = PLOT_DEFINITIONS.find((d) => d.id === plotId)!;
    const pRt = terrenoState.plots[plotId];
    assert.equal(pRt.resourceKind, expectedKind);
    assert.equal(isSellablePlot(pDef, pRt), true);
    const inv = getPlotTotalInvested(pDef, pRt);
    const exp = getPlotSellRefund(pDef, pRt);
    assert.equal(exp.gold, Math.floor(inv.gold * 0.5));
    assert.equal(exp.food, Math.floor(inv.food * 0.5));

    const g0 = terrenoState.gold;
    const f0 = terrenoState.food;
    const delRes = sellPlot(terrenoState, plotId);
    assert.equal(delRes.ok, true);
    assert.equal(delRes.refund.gold, exp.gold);
    assert.equal(delRes.refund.food, exp.food);
    assert.equal(delRes.state.gold, g0 + exp.gold);
    assert.equal(delRes.state.food, f0 + exp.food);
    assert.equal(delRes.state.plots[plotId].level, 0);
    assert.equal(delRes.state.plots[plotId].resourceKind, undefined);
    terrenoState = delRes.state;
  }

  // Cleared Terreno plot can immediately be rebuilt with a different resource building
  const rebuiltTerreno = buildOnPlot(terrenoState, 'terreno1', undefined, 'smelter');
  assert.equal(rebuiltTerreno.ok, true);
  assert.equal(rebuiltTerreno.state.plots.terreno1.resourceKind, 'smelter');
  assert.equal(rebuiltTerreno.state.plots.terreno1.level, 1);

  // Northern towers behind Castle (torre4 & torre5) exist, are buildable, and sell for 50%
  assert.equal(PLOT_DEFINITIONS.find((d) => d.id === 'torre4')?.kind, 'tower');
  assert.equal(PLOT_DEFINITIONS.find((d) => d.id === 'torre5')?.kind, 'tower');
  const t4Build = buildOnPlot(state, 'torre4', 'ballista');
  assert.equal(t4Build.ok, true);
  assert.equal(sellTower(t4Build.state, 'torre4').ok, true);
  const t5Build = buildOnPlot(state, 'torre5', 'arrow');
  assert.equal(t5Build.ok, true);
  assert.equal(sellTower(t5Build.state, 'torre5').ok, true);

  // Zero terrain boulders may overlap any outer Terreno plot even at Tier 5 mega expansion
  const expandedSpec = buildKingdomSceneSpec(createInitialKingdomState('expanded'));
  const rocks = expandedSpec.parts.filter((p) => p.name.startsWith('RockMain'));
  for (const tp of terrenoPlots) {
    for (const r of rocks) {
      const dist = Math.hypot(r.position[0] - tp.x, r.position[2] - tp.z);
      assert.ok(
        dist >= 16,
        `Rock ${r.name} at (${r.position[0]}, ${r.position[2]}) too close to ${tp.id} (${dist.toFixed(1)} studs)`
      );
    }
  }
});

test('Zero unintended Part Intersections & clipping in resource buildings and maxed-out map', () => {
  type Box = {
    p: ScenePartSpec;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  const toBox = (p: ScenePartSpec): Box => {
    const [x, y, z] = p.position;
    const [sx, sy, sz] = p.size;
    const ry = p.rotation?.[1] ?? 0;
    const c = Math.abs(Math.cos(ry));
    const s = Math.abs(Math.sin(ry));
    const rx = c * sx + s * sz;
    const rz = s * sx + c * sz;
    return {
      p,
      minX: x - rx / 2,
      maxX: x + rx / 2,
      minY: y - sy / 2,
      maxY: y + sy / 2,
      minZ: z - rz / 2,
      maxZ: z + rz / 2,
    };
  };
  const overlap = (a: Box, b: Box) => {
    const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
    const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
    const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
    if (ox <= 0.001 || oy <= 0.001 || oz <= 0.001) return null;
    return { ox, oy, oz };
  };

  for (const lv of [1, 5, 10, 15, 25]) {
    for (const [label, fn] of [
      ['Moinho de Trigo', (b: PartBuilder) => addWindmill(b, 0, 0, lv)],
      ['Serraria da Floresta', (b: PartBuilder) => addSawmill(b, 0, 0, lv)],
      ['Fundição Real', (b: PartBuilder) => addSmelter(b, 0, 0, lv)],
    ] as const) {
      const b = new PartBuilder();
      fn(b);
      const boxes = b.parts.map(toBox);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const c = boxes[j];
          if (a.p.name === c.p.name) continue;
          if (a.p.name.includes('Roof') && c.p.name.includes('Roof')) continue;
          if (a.p.name.includes('Sail') && c.p.name.includes('Sail')) continue;
          const ov = overlap(a, c);
          assert.equal(
            ov,
            null,
            `${label} Lv${lv}: ${a.p.name} intersects ${c.p.name} (${JSON.stringify(ov)})`
          );
        }
      }
    }
  }

  // Max EVERY plot including all 6 customizable Terreno plots to Lv 25 (Tier 5)
  const maxState = createInitialKingdomState('expanded');
  for (const plot of Object.values(maxState.plots)) {
    if (plot.level > 0) plot.level = 25;
  }
  maxState.plots.terreno1 = { level: 25, resourceKind: 'windmill' };
  maxState.plots.terreno2 = { level: 25, resourceKind: 'smelter' };
  maxState.plots.terreno3 = { level: 25, resourceKind: 'sawmill' };
  maxState.plots.terreno4 = { level: 25, resourceKind: 'sawmill' };
  maxState.plots.terreno5 = { level: 25, resourceKind: 'windmill' };
  maxState.plots.terreno6 = { level: 25, resourceKind: 'smelter' };

  const spec = buildKingdomSceneSpec(maxState);
  const plotBoxes = spec.parts.filter((p) => p.plotId && p.name !== 'PlotHit').map(toBox);
  const envProps = spec.parts
    .filter(
      (p) =>
        !p.plotId &&
        /^(Pine|Oak|Birch|Cyp|RockMain|Shrub|FlowerBed|FallenLog|CartBody)/.test(p.name)
    )
    .map(toBox);
  const roads = spec.parts
    .filter((p) => /Curb|Surface|Center|Apron|Plaza|Joint/.test(p.name) && p.position[1] < 0.3)
    .map(toBox);
  const trunks = spec.parts
    .filter((p) => /^(PineRoot|OakRoot|BirchRoot|CypRoot)/.test(p.name))
    .map(toBox);
  const rockMasses = spec.parts.filter((p) => /^(RockMain|RockSide)/.test(p.name)).map(toBox);

  for (let i = 0; i < plotBoxes.length; i++) {
    for (let j = i + 1; j < plotBoxes.length; j++) {
      if (plotBoxes[i].p.plotId === plotBoxes[j].p.plotId) continue;
      const ov = overlap(plotBoxes[i], plotBoxes[j]);
      assert.equal(
        ov,
        null,
        `Cross-plot overlap: ${plotBoxes[i].p.plotId}:${plotBoxes[i].p.name} <-> ${plotBoxes[j].p.plotId}:${plotBoxes[j].p.name}`
      );
    }
  }
  for (const pb of plotBoxes) {
    for (const ep of envProps) {
      const ov = overlap(pb, ep);
      assert.ok(
        !ov || ov.oy <= 0.04,
        `Prop overlap: ${pb.p.plotId}:${pb.p.name} <-> ${ep.p.name}@${ep.p.position[0]},${ep.p.position[2]}`
      );
    }
  }
  for (const ep of envProps) {
    if (ep.p.position[1] - ep.p.size[1] / 2 > 0.35) continue;
    for (const r of roads) {
      assert.equal(
        overlap(ep, r),
        null,
        `Prop on road: ${ep.p.name}@${ep.p.position[0]},${ep.p.position[2]} <-> ${r.p.name}`
      );
    }
  }
  for (const t of trunks) {
    for (const r of rockMasses) {
      assert.equal(
        overlap(t, r),
        null,
        `Tree inside rock: ${t.p.name}@${t.p.position[0]},${t.p.position[2]} <-> ${r.p.name}@${r.p.position[0]},${r.p.position[2]}`
      );
    }
  }
});

test('terrain meadow slabs, lowered clouds, castle flag, and a tower-free Tier-5 castle have zero clipping or Z-fighting', () => {
  const starter = buildKingdomSceneSpec(createInitialKingdomState('starter'));
  const expanded = buildKingdomSceneSpec(createInitialKingdomState('expanded'));

  // 1. Zero harsh rectangular MeadowContour zone slabs; seamless untextured SmoothPlastic valley floor & hills
  assert.equal(
    starter.parts.filter((p) => p.name.startsWith('MeadowContour')).length,
    0,
    'Ugly rectangular MeadowContour zone slabs must stay removed'
  );
  const valleyFloor = starter.parts.find((p) => p.name.startsWith('ValleyFloor'));
  const valleyHorizon = starter.parts.find((p) => p.name.startsWith('ValleyHorizon'));
  assert.equal(valleyFloor?.material, 'smoothPlastic');
  assert.equal(valleyHorizon?.material, 'smoothPlastic');
  const foothills = starter.parts.filter((p) => p.name.startsWith('FoothillShelf'));
  assert.ok(foothills.length >= 12);
  for (const fh of foothills) {
    assert.equal(fh.material, 'smoothPlastic');
  }
  const exportedXml = buildKingshotRbxlx(createInitialKingdomState('starter'));
  assert.ok(!exportedXml.includes('<token name="Material">1280</token>'), 'Must not export textured Grass material (1280)');
  assert.ok(!exportedXml.includes('<token name="Material">1284</token>'), 'Must not export textured LeafyGrass material (1284)');

  // 2. Clouds lowered to y=42..56 with zero internal clipping between base & top
  const clouds = starter.parts.filter((p) => p.name.startsWith('SkyCloud'));
  assert.ok(clouds.length >= 12);
  for (const c of clouds) {
    assert.ok(
      c.position[1] >= 42 && c.position[1] <= 56,
      `Cloud ${c.name} out of lowered band: ${c.position[1]}`
    );
    assert.equal(c.canCollide, false);
  }
  const cloudBases = clouds.filter((p) => p.name.startsWith('SkyCloud_'));
  for (const base of cloudBases) {
    const idMatch = base.name.match(/^SkyCloud_(c\d+)/);
    assert.ok(idMatch, `Unexpected cloud name: ${base.name}`);
    const id = idMatch[1];
    const top = clouds.find((p) => p.name.startsWith(`SkyCloudTop_${id}_`));
    assert.ok(top, `Missing top cap for ${base.name}`);
    const gap = top.position[1] - top.size[1] / 2 - (base.position[1] + base.size[1] / 2);
    assert.ok(Math.abs(gap) < 0.02, `Cloud ${id} base/top overlap or gap: ${gap}`);
  }

  // 3. No shrub overlaps starter torre4
  const shrubs = starter.parts.filter((p) => p.name.startsWith('Shrub'));
  const torre4 = starter.parts.filter((p) => p.plotId === 'torre4');
  for (const s of shrubs) {
    for (const t of torre4) {
      const ox =
        Math.min(s.position[0] + s.size[0] / 2, t.position[0] + t.size[0] / 2) -
        Math.max(s.position[0] - s.size[0] / 2, t.position[0] - t.size[0] / 2);
      const oy =
        Math.min(s.position[1] + s.size[1] / 2, t.position[1] + t.size[1] / 2) -
        Math.max(s.position[1] - s.size[1] / 2, t.position[1] - t.size[1] / 2);
      const oz =
        Math.min(s.position[2] + s.size[2] / 2, t.position[2] + t.size[2] / 2) -
        Math.max(s.position[2] - s.size[2] / 2, t.position[2] - t.size[2] / 2);
      assert.ok(
        !(ox > 0.01 && oy > 0.01 && oz > 0.01),
        `Shrub ${s.name} clips torre4:${t.name}`
      );
    }
  }

  // 4. O castelo não tem mais torres nos cantos (pedido do dono do jogo)
  assert.equal(expanded.parts.filter((p) => p.name.startsWith('KeepTurret')).length, 0);

  // 5. Castle flag parts never overlap each other or KeepRoofRidge
  const flagParts = expanded.parts.filter(
    (p) => p.name.startsWith('KeepFlag') || p.name === 'KeepRoofRidge'
  );
  for (let i = 0; i < flagParts.length; i++) {
    for (let j = i + 1; j < flagParts.length; j++) {
      const a = flagParts[i];
      const b = flagParts[j];
      const ox =
        Math.min(a.position[0] + a.size[0] / 2, b.position[0] + b.size[0] / 2) -
        Math.max(a.position[0] - a.size[0] / 2, b.position[0] - b.size[0] / 2);
      const oy =
        Math.min(a.position[1] + a.size[1] / 2, b.position[1] + b.size[1] / 2) -
        Math.max(a.position[1] - a.size[1] / 2, b.position[1] - b.size[1] / 2);
      const oz =
        Math.min(a.position[2] + a.size[2] / 2, b.position[2] + b.size[2] / 2) -
        Math.max(a.position[2] - a.size[2] / 2, b.position[2] - b.size[2] / 2);
      assert.ok(
        !(ox > 0.01 && oy > 0.01 && oz > 0.01),
        `Flag clip: ${a.name} vs ${b.name} (${ox.toFixed(2)}, ${oy.toFixed(2)}, ${oz.toFixed(2)})`
      );
    }
  }

  // 6. Exported Roblox XML has 1200s day/night cycle, cloud drift/fade, CastShadow=false, CanQuery=false
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
  assert.ok(xml.includes('DAY_NIGHT_CYCLE_SECONDS = 1200'));
  assert.ok(xml.includes('CLOUD_OUTER_OPACITY = 0.52'));
  assert.ok(xml.includes('CLOUD_REGION_OPACITY = 0.14'));
  assert.ok(xml.includes('<bool name="CastShadow">false</bool>'));
  assert.ok(xml.includes('<bool name="CanQuery">false</bool>'));

  // 7. Zero architectural windows use neon material (both starter and expanded!)
  for (const spec of [starter, expanded]) {
    const neonWindows = spec.parts.filter(
      (p) => /Win/i.test(p.name) && p.material === 'neon'
    );
    assert.equal(
      neonWindows.length,
      0,
      `Found neon windows: ${neonWindows.map((p) => p.name).join(', ')}`
    );
  }

  // 8. Region street lamps present across Base, Terreno & Globais and daytime bulbs are non-neon frosted glass
  const lampBulbs = starter.parts.filter((p) => p.name.startsWith('LampBulb_'));
  assert.equal(lampBulbs.length, 20);
  for (const lb of lampBulbs) {
    assert.equal(lb.material, 'smoothPlastic');
    assert.equal(lb.canCollide, false);
  }

  // 9. Roblox Luau has automatic dusk-to-dawn weak PointLights and clean text (no UIStroke glyph outlines!)
  assert.ok(xml.includes('getLampFactor'));
  assert.ok(xml.includes('AutoLampLight'));
  assert.ok(xml.includes('ApplyStrokeMode = Enum.ApplyStrokeMode.Border'));
  assert.ok(xml.includes('TextStrokeTransparency = 1'));
  assert.ok(!xml.includes('local stroke = Instance.new("UIStroke")'));

  // 10. Wave button & mechanics completely removed (Web state + Roblox Luau)
  assert.ok(!xml.includes('StartWave'));
  assert.ok(!xml.includes('Iniciar Onda'));
  assert.ok(!xml.includes('Onda '));
  assert.ok(!('wave' in createInitialKingdomState('starter')));

  // 11. Zero neon anywhere in Castle (centro) and strictly 2 symmetric upper keep windows
  for (const spec of [starter, expanded]) {
    const castleNeon = spec.parts.filter((p) => p.plotId === 'centro' && p.material === 'neon');
    assert.equal(castleNeon.length, 0, `Castle has neon parts: ${castleNeon.map((p) => p.name).join(', ')}`);
    const castleWins = spec.parts.filter((p) => p.plotId === 'centro' && p.name.startsWith('KeepWinGlass'));
    assert.equal(castleWins.length, 2, `Expected 2 KeepWinGlass windows, got ${castleWins.length}`);
  }

  // 12. Terreno crossroads has NO OuterPlaza square and ZERO coplanar road/pad overlaps
  for (const spec of [starter, expanded]) {
    assert.equal(spec.parts.filter((p) => p.name.startsWith('OuterPlaza')).length, 0);
    const terrenoRoads = spec.parts.filter(
      (p) => (p.name.startsWith('OuterAve') || p.name.startsWith('OuterSpur') || p.name.startsWith('RoyalRoad')) && p.position[2] > 100
    );
    const terrenoPads = spec.parts.filter((p) => p.plotId?.startsWith('terreno') && p.name.startsWith('PlotPad'));
    const allT = [...terrenoRoads, ...terrenoPads];
    for (let i = 0; i < allT.length; i++) {
      for (let j = i + 1; j < allT.length; j++) {
        const a = allT[i];
        const b = allT[j];
        const ox =
          Math.min(a.position[0] + a.size[0] / 2, b.position[0] + b.size[0] / 2) -
          Math.max(a.position[0] - a.size[0] / 2, b.position[0] - b.size[0] / 2);
        const oy =
          Math.min(a.position[1] + a.size[1] / 2, b.position[1] + b.size[1] / 2) -
          Math.max(a.position[1] - a.size[1] / 2, b.position[1] - b.size[1] / 2);
        const oz =
          Math.min(a.position[2] + a.size[2] / 2, b.position[2] + b.size[2] / 2) -
          Math.max(a.position[2] - a.size[2] / 2, b.position[2] - b.size[2] / 2);
        assert.ok(
          !(ox > 0.05 && oy > 0.005 && oz > 0.05),
          `Terreno road/pad overlap: ${a.name} <-> ${b.name} (${ox.toFixed(2)}x${oy.toFixed(3)}x${oz.toFixed(2)})`
        );
      }
    }
  }

  // 13. Roblox plot upgrade keeps modal & camera focused and refreshes in-place
  assert.ok(xml.includes('renderPlotModal(activePlotId, plots[activePlotId], activePlotDef)'));
  assert.ok(xml.includes('if keepOpen then'));
});

test('Roblox exports strictly isolated per-player kingdoms with zero shared mutable Workspace plots or walls', () => {
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));

  // Server stores state strictly per player.UserId, cleans up on PlayerRemoving, never FireAllClients
  assert.ok(xml.includes('local playerStates = {}'));
  assert.ok(xml.includes('playerStates[player.UserId]'));
  assert.ok(xml.includes('Players.PlayerRemoving:Connect'));
  assert.ok(xml.includes('SyncStateRE:FireClient(player,'));
  assert.ok(!xml.includes('FireAllClients'));

  // Prefabs live in ReplicatedStorage so each client renders ONLY its own private Workspace.LocalKingdom
  const rsStart = xml.indexOf('<string name="Name">ReplicatedStorage</string>');
  const sssStart = xml.indexOf('<string name="Name">ServerScriptService</string>');
  assert.ok(rsStart > 0 && sssStart > rsStart);
  assert.ok(
    xml.slice(rsStart, sssStart).includes('KingshotPrefabs'),
    'KingshotPrefabs must live inside ReplicatedStorage for private per-player rendering'
  );
  assert.ok(xml.includes('ReplicatedStorage:WaitForChild(&quot;KingshotPrefabs&quot;)'));
  assert.ok(xml.includes('localKingdom.Name = &quot;LocalKingdom&quot;'));
  assert.ok(xml.includes('remotes.RequestSync:FireServer()'));

  // Shared Workspace XML must contain ZERO mutable Plot_ folders or frontier wall parts
  const wsStart = xml.indexOf('<string name="Name">Workspace</string>');
  const lightingStart = xml.indexOf('<string name="Name">Lighting</string>');
  const wsSlice = xml.slice(wsStart, lightingStart);
  assert.ok(!wsSlice.includes('Name">Plot_'), 'Shared Workspace must not contain mutable Plot_ folders');
  for (const mutableWall of ['WoodFencePost', 'CastleWall', 'GateTower', 'Bastion']) {
    assert.ok(
      !wsSlice.includes(`<string name="Name">${mutableWall}`),
      `Shared Workspace must not contain mutable wall part: ${mutableWall}`
    );
  }
});

test('All 24 plots have stepped stone foundations connected flush to entrance roads with grounded plinths', () => {
  assert.equal(PLOT_FOUNDATIONS.length, PLOT_DEFINITIONS.length);

  for (const stage of ['starter', 'expanded'] as const) {
    const spec = buildKingdomSceneSpec(createInitialKingdomState(stage));
    const foundCurbs = spec.parts.filter((p) => /FoundCurb_|KeepPlazaCurb/.test(p.name));
    const roadCurbs = spec.parts.filter(
      (p) => /Curb_/.test(p.name) && !p.name.includes('Found') && !p.name.startsWith('KeepPlaza')
    );
    const pads = spec.parts.filter(
      (p) =>
        p.plotId &&
        /^(Plot|Kit|Cot|Mill|Hall|Saw|Smelt|Bar|Arr|Bal|Can|Leader|Alianca)Pad|KeepBase/.test(p.name)
    );

    // Every plot has a foundation matching its PLOT_DEFINITIONS center
    for (const def of PLOT_DEFINITIONS) {
      const pf = PLOT_FOUNDATIONS.find((f) => f.id === def.id);
      assert.ok(pf, `Missing foundation def for ${def.id}`);
      assert.equal(pf.x, def.x, `${def.id} foundation x mismatch`);
      assert.equal(pf.z, def.z, `${def.id} foundation z mismatch`);

      // Non-tower plots with yaw=0 face south (+Z); yaw=π face north (-Z)
      if (def.kind !== 'tower') {
        const expectedSide = Math.abs(def.yaw ?? 0) > 2 ? 'north' : 'south';
        assert.equal(pf.entranceSide, expectedSide, `${def.id} entranceSide must match yaw`);
      }

      // Entrance road curb must meet the foundation entrance edge flush (gap <= 0.05)
      let ex = pf.x;
      let ez = pf.z;
      if (pf.entranceSide === 'south') ez += pf.d / 2;
      if (pf.entranceSide === 'north') ez -= pf.d / 2;
      if (pf.entranceSide === 'east') ex += pf.w / 2;
      if (pf.entranceSide === 'west') ex -= pf.w / 2;

      let bestDist = Infinity;
      for (const r of roadCurbs) {
        const ry = Math.abs(r.rotation?.[1] ?? 0);
        if (ry > 0.01 && Math.abs(ry - Math.PI / 2) > 0.01) continue;
        const rMinX = r.position[0] - r.size[0] / 2;
        const rMaxX = r.position[0] + r.size[0] / 2;
        const rMinZ = r.position[2] - r.size[2] / 2;
        const rMaxZ = r.position[2] + r.size[2] / 2;
        const dx = Math.max(0, ex - rMaxX, rMinX - ex);
        const dz = Math.max(0, ez - rMaxZ, rMinZ - ez);
        const dist = Math.hypot(dx, dz);
        if (dist < bestDist) bestDist = dist;
      }
      assert.ok(
        bestDist <= 0.05,
        `${stage} ${pf.id} (${pf.entranceSide}) entrance road gap=${bestDist.toFixed(3)} exceeds 0.05`
      );

      // Building plinth / PlotPad rests flush at top of foundation deck (y = 0.20)
      const pad = pads.find((p) => p.plotId === def.id);
      assert.ok(pad, `Missing plinth/PlotPad for ${def.id}`);
      const bottomY = pad.position[1] - pad.size[1] / 2;
      assert.ok(
        Math.abs(bottomY - 0.2) < 0.01,
        `${stage} ${def.id}:${pad.name} bottomY=${bottomY.toFixed(3)} must sit on foundation y=0.20`
      );
    }

    // Zero foundation <-> foundation overlaps and zero axis road <-> foundation overlaps
    for (let i = 0; i < foundCurbs.length; i++) {
      for (let j = i + 1; j < foundCurbs.length; j++) {
        const a = foundCurbs[i];
        const b = foundCurbs[j];
        const ox =
          Math.min(a.position[0] + a.size[0] / 2, b.position[0] + b.size[0] / 2) -
          Math.max(a.position[0] - a.size[0] / 2, b.position[0] - b.size[0] / 2);
        const oz =
          Math.min(a.position[2] + a.size[2] / 2, b.position[2] + b.size[2] / 2) -
          Math.max(a.position[2] - a.size[2] / 2, b.position[2] - b.size[2] / 2);
        assert.ok(!(ox > 0.05 && oz > 0.05), `Foundation overlap: ${a.name} <-> ${b.name}`);
      }
    }
    for (const f of foundCurbs) {
      for (const r of roadCurbs) {
        const ry = Math.abs(r.rotation?.[1] ?? 0);
        if (ry > 0.01 && Math.abs(ry - Math.PI / 2) > 0.01) continue;
        const ox =
          Math.min(f.position[0] + f.size[0] / 2, r.position[0] + r.size[0] / 2) -
          Math.max(f.position[0] - f.size[0] / 2, r.position[0] - r.size[0] / 2);
        const oz =
          Math.min(f.position[2] + f.size[2] / 2, r.position[2] + r.size[2] / 2) -
          Math.max(f.position[2] - f.size[2] / 2, r.position[2] - r.size[2] / 2);
        assert.ok(
          !(ox > 0.05 && oz > 0.05),
          `Foundation/road overlap: ${f.name} <-> ${r.name} (${ox.toFixed(2)}x${oz.toFixed(2)})`
        );
      }
    }
  }
});

test('Zero trees, canopies, shrubs, rocks, fallen logs, or flowers clip into mountains or walls', () => {
  // Pegada no chão levando em conta a rotação inteira (as rochas usam rampas deitadas)
  const obb = (p: ScenePartSpec) => {
    const [rx, ry, rz] = p.rotation ?? [0, 0, 0];
    const axes = (
      [
        [p.size[0] / 2, 0, 0],
        [0, p.size[1] / 2, 0],
        [0, 0, p.size[2] / 2],
      ] as Array<[number, number, number]>
    ).map(([x0, y0, z0]) => {
      // Rz · Ry · Rx, a mesma ordem da web e do .rbxlx
      const y1 = y0 * Math.cos(rx) - z0 * Math.sin(rx);
      const z1 = y0 * Math.sin(rx) + z0 * Math.cos(rx);
      const x2 = x0 * Math.cos(ry) + z1 * Math.sin(ry);
      const z2 = -x0 * Math.sin(ry) + z1 * Math.cos(ry);
      return [x2 * Math.cos(rz) - y1 * Math.sin(rz), x2 * Math.sin(rz) + y1 * Math.cos(rz), z2];
    });
    const vertical = [...axes].sort((m, n) => Math.abs(n[1]) / Math.hypot(...n) - Math.abs(m[1]) / Math.hypot(...m))[0];
    const [first, second] = axes.filter((axis) => axis !== vertical);
    const h1 = Math.hypot(first[0], first[2]);
    const h2 = Math.hypot(second[0], second[2]);
    const half = Math.abs(vertical[1]);
    return {
      p,
      cx: p.position[0],
      cz: p.position[2],
      hx: h1,
      hz: h2,
      ux: first[0] / h1,
      uz: first[2] / h1,
      vx: second[0] / h2,
      vz: second[2] / h2,
      minY: p.position[1] - half,
      maxY: p.position[1] + half,
    };
  };
  const overlap = (a: ReturnType<typeof obb>, b: ReturnType<typeof obb>) => {
    if (a.maxY <= b.minY + 0.01 || b.maxY <= a.minY + 0.01) return false;
    const axes: Array<[number, number]> = [
      [a.ux, a.uz],
      [a.vx, a.vz],
      [b.ux, b.uz],
      [b.vx, b.vz],
    ];
    const dx = b.cx - a.cx;
    const dz = b.cz - a.cz;
    for (const [ax, az] of axes) {
      const dist = Math.abs(dx * ax + dz * az);
      const ra =
        a.hx * Math.abs(a.ux * ax + a.uz * az) + a.hz * Math.abs(a.vx * ax + a.vz * az);
      const rb =
        b.hx * Math.abs(b.ux * ax + b.uz * az) + b.hz * Math.abs(b.vx * ax + b.vz * az);
      if (dist >= ra + rb - 0.02) return false;
    }
    return true;
  };

  for (const stage of ['starter', 'expanded'] as const) {
    const spec = buildKingdomSceneSpec(createInitialKingdomState(stage));
    const mtns = spec.parts.filter((p) => /^(HorizonMtn|FlankMtn[WE])(?!Tree|Rock)/.test(p.name)).map(obb);
    const walls = spec.parts
      .filter((p) => /^(CastleWall|Bastion|GateTower|LowWall|WoodFence)/.test(p.name))
      .map(obb);
    const props = spec.parts
      .filter((p) => /^(Pine|Oak|Birch|Cyp|Shrub|Rock|FallenLog|Flower)/.test(p.name))
      .map(obb);

    for (const prop of props) {
      for (const mtn of mtns) {
        assert.equal(
          overlap(prop, mtn),
          false,
          `${stage}: ${prop.p.name}@(${Math.round(prop.cx)},${Math.round(prop.cz)}) clips ${mtn.p.name}@(${Math.round(mtn.cx)},${Math.round(mtn.cz)})`
        );
      }
      for (const wall of walls) {
        assert.equal(
          overlap(prop, wall),
          false,
          `${stage}: ${prop.p.name}@(${Math.round(prop.cx)},${Math.round(prop.cz)}) clips ${wall.p.name}@(${Math.round(wall.cx)},${Math.round(wall.cz)})`
        );
      }
    }
  }
});

test('Globais area connects seamlessly west of Terreno with Keep Lv 5/10 unlocks, zero neon, and real Alliance & Leaderboard parity', () => {
  assert.equal(GLOBAL_AREA_UNLOCK_KEEP_LEVEL, 5);
  assert.equal(ALLIANCE_UNLOCK_KEEP_LEVEL, 10);

  const starter = createInitialKingdomState('starter');
  assert.equal(isGlobaisUnlocked(starter), false);
  assert.equal(isAllianceUnlocked(starter), false);
  assert.equal(createAlliance(starter, 'Ordem do Vale', 'VALE').ok, false);

  const expanded = createInitialKingdomState('expanded');
  assert.equal(isGlobaisUnlocked(expanded), true);
  assert.equal(isAllianceUnlocked(expanded), true);

  // Real alliance lifecycle: create -> donate -> level up -> leave
  const created = createAlliance(expanded, 'Ordem do Vale', 'vale');
  assert.equal(created.ok, true);
  assert.equal(created.state.alliance?.tag, 'VALE');
  assert.equal(created.state.alliance?.level, 1);
  const d1 = donateToAlliance(created.state, 'gold', 200);
  assert.equal(d1.ok, true);
  assert.equal(d1.state.gold, expanded.gold - 200);
  assert.equal(d1.state.alliance?.exp, 100);
  const d2 = donateToAlliance(d1.state, 'gold', 200);
  assert.equal(d2.ok, true);
  assert.equal(d2.state.alliance?.level, 2);
  const left = leaveAlliance(d2.state);
  assert.equal(left.ok, true);
  assert.equal(left.state.alliance, null);

  // Continuous OuterAve connects Globais (placar x=-96, alianca x=-54) seamlessly to Terreno (x=114)
  const spec = buildKingdomSceneSpec(expanded);
  const outerAveSurface = spec.parts.find((p) => p.name.startsWith('OuterAveSurface'));
  assert.ok(outerAveSurface, 'OuterAveSurface must exist');
  const minX = outerAveSurface.position[0] - outerAveSurface.size[0] / 2;
  const maxX = outerAveSurface.position[0] + outerAveSurface.size[0] / 2;
  assert.ok(minX <= -100, `OuterAve must reach west past placar (-96), got minX=${minX}`);
  assert.ok(maxX >= 106, `OuterAve must reach east past terreno5 (106), got maxX=${maxX}`);

  // Zero neon in placar or alianca across both stages
  for (const s of [starter, expanded]) {
    const sp = buildKingdomSceneSpec(s);
    const badNeon = sp.parts.filter(
      (p) => (p.plotId === 'placar' || p.plotId === 'alianca') && p.material === 'neon'
    );
    assert.equal(badNeon.length, 0, `Global landmarks must not use neon: ${badNeon.map((p) => p.name).join(', ')}`);
  }

  // Leaderboard floating 3D star hovers cleanly above LeaderFinial & never uses static neon
  const placarParts = spec.parts.filter((p) => p.plotId === 'placar');
  const finial = placarParts.find((p) => p.name.startsWith('LeaderFinial'));
  const starParts = placarParts.filter((p) => p.name.startsWith('LeaderStar'));
  assert.ok(finial, 'LeaderFinial must exist');
  assert.equal(starParts.length, 3, 'Expected 3-part sculpted floating LeaderStar');
  const finialTopY = finial.position[1] + finial.size[1] / 2;
  for (const st of starParts) {
    assert.equal(st.material, 'smoothPlastic');
    assert.equal(st.canCollide, false);
    const starBottomY = st.position[1] - Math.max(st.size[0], st.size[1], st.size[2]) / 2;
    assert.ok(
      starBottomY > finialTopY + 1.0,
      `Floating star (${starBottomY.toFixed(2)}) must hover clearly above finial (${finialTopY.toFixed(2)})`
    );
  }

  // Alliance Hall features ground interior, stairs, 2nd floor, balcony, bridge & East Treasury/Supply Annex
  const aliancaParts = spec.parts.filter((p) => p.plotId === 'alianca');
  const hasPart = (prefix: string) => aliancaParts.some((p) => p.name.startsWith(prefix));
  for (const req of [
    'AliancaTableTop',
    'AliancaStair',
    'AliancaFloor2Main',
    'AliancaMezzRailE',
    'AliancaBalconyDeck',
    'AliancaUpDesk',
    'AliancaBridgeFloor',
    'AliancaAnexoPad',
    'AliancaAnexoChest',
    'AliancaAnexoSackA',
  ]) {
    assert.ok(hasPart(req), `Alliance building missing required part: ${req}`);
  }
  const annexPad = aliancaParts.find((p) => p.name.startsWith('AliancaAnexoPad'))!;
  const annexBottomY = annexPad.position[1] - annexPad.size[1] / 2;
  assert.ok(Math.abs(annexBottomY - 0.2) < 0.01, `Annex pad must sit at y=0.20, got ${annexBottomY}`);

  // Roblox XML wires OrderedDataStore Leaderboards, server-shared Alliances & floating star night glow
  const xml = buildKingshotRbxlx(starter);
  assert.ok(xml.includes('GetOrderedDataStore'));
  assert.ok(xml.includes('RequestLeaderboard'));
  assert.ok(xml.includes('LeaderboardData'));
  assert.ok(xml.includes('AllianceAction'));
  assert.ok(xml.includes('AllianceState'));
  assert.ok(xml.includes('registerLocalStar'));
  assert.ok(xml.includes('LeaderStarLight'));

  // Leaderboard read-only player visit mode + DataStore snapshots + cloud wipe transition
  assert.ok(xml.includes('RequestVisitKingdom'));
  assert.ok(xml.includes('VisitKingdomData'));
  assert.ok(xml.includes('KingshotKingdomSnap_v1'));
  assert.ok(xml.includes('CloudTransitionOverlay'));
  assert.ok(xml.includes('VisitModeBanner'));
  assert.ok(xml.includes('playCloudTransition'));
  assert.ok(xml.includes('snapCameraToZone'));
  assert.ok(xml.includes('userId = uid'));

  // Global synchronized server lighting + Local (Servidor) leaderboard ranking scope
  assert.ok(xml.includes('GetServerTimeNow'));
  assert.ok(xml.includes('getGlobalServerClockHour'));
  assert.ok(xml.includes('GlobalLightingMode'));
  assert.ok(xml.includes('buildLocalServerRows'));
  assert.ok(xml.includes('rankScope'));
  assert.ok(xml.includes('Placar do Servidor'));
  assert.ok(xml.includes('isOnline'));

  // Self-visit warning (Global + Local) & slow cinematic cloud wipe transition
  assert.ok(xml.includes('TweenInfo.new(1.15'));
  assert.ok(xml.includes('TweenInfo.new(1.25'));
  assert.ok(xml.includes('task.wait(0.75)'));
  assert.ok(xml.includes('visitNoticeIsWarn'));
  assert.ok(xml.includes('Você já está na sua própria base'));
  assert.ok(xml.includes('reason = &quot;self&quot;'));

  // 16-player mobile/tablet/desktop optimizations
  assert.ok(xml.includes('<bool name="CanTouch">false</bool>'));
  assert.ok(xml.includes('p.CanTouch = false'));
  assert.ok(xml.includes('p.CanQuery = false'));
  assert.ok(xml.includes('prefabTemplateCache'));
  assert.ok(xml.includes('clonePrefabFolder'));
  assert.ok(xml.includes('shouldPartCastShadow'));
  assert.ok(xml.includes('SNAPSHOT_CACHE_TTL = 60'));
  assert.ok(xml.includes('getCachedSnapshot'));
  assert.ok(xml.includes('lastServerLampFactor'));
  assert.ok(xml.includes('envFadeAccum'));
  assert.ok(xml.includes('task.wait(0.5)'));
});

test('Web-only visit demo stays out of Roblox export, transition covers top bar, and leaderboard light is softened', async () => {
  const { WEB_DEMO_PLAYER_KINGDOM, WEB_DEMO_PLAYER_NAME } = await import('./webVisitDemo');
  const starter = createInitialKingdomState('starter');
  const expanded = createInitialKingdomState('expanded');
  const demoTotals = computeKingdomTotals(WEB_DEMO_PLAYER_KINGDOM);
  assert.ok(demoTotals.power > computeKingdomTotals(starter).power);
  assert.notEqual(
    WEB_DEMO_PLAYER_KINGDOM.plots.centro?.level,
    expanded.plots.centro?.level,
    'Demo player base should be visibly distinct from expanded preview'
  );
  assert.ok(WEB_DEMO_PLAYER_KINGDOM.plots.terreno1?.level! > 0);
  assert.ok(WEB_DEMO_PLAYER_KINGDOM.alliance !== null);

  const xml = buildKingshotRbxlx(starter);
  // Zero leak of Web-only demo player into Roblox export
  assert.equal(xml.includes(WEB_DEMO_PLAYER_NAME), false);
  assert.equal(xml.includes('Ordem do Sol'), false);
  assert.equal(xml.includes('web-demo-solaris'), false);

  // Fullscreen cloud transition ScreenGui & HUD both cover behind Roblox official top-bar buttons via TopbarInset layout
  assert.ok(xml.includes('KingshotTransitionGui'));
  assert.ok(xml.includes('transitionGui.IgnoreGuiInset = true'));
  assert.ok(xml.includes('transitionGui.DisplayOrder = 100'));
  assert.ok(xml.includes('Enum.ScreenInsets.None'));
  assert.ok(xml.includes('transitionGui.ClipToDeviceSafeArea = false'));
  assert.ok(xml.includes('cloudOverlay.Parent = transitionGui'));
  assert.ok(xml.includes('gui.IgnoreGuiInset = true'));
  assert.ok(xml.includes('gui.ClipToDeviceSafeArea = false'));
  assert.ok(xml.includes('BackgroundTransparency = 0 }):Play()'));

  // Softened LeaderStarLight matching other monument/building lamps (no blowout)
  assert.equal(xml.includes('1.4 * lampFactor'), false);
  assert.ok(xml.includes('0.28 * lampFactor'));
  assert.ok(xml.includes('light.Range = 18'));
  assert.ok(xml.includes('Color3.fromRGB(255, 214, 154)'));
});

test('Roblox exports realistic Future lighting, soft shadows, post-processing, and diverse rock outcrops', () => {
  const starter = createInitialKingdomState('starter');
  const xml = buildKingshotRbxlx(starter);

  // Realistic Lighting XML settings
  assert.ok(xml.includes('<token name="Technology">4</token>'));
  assert.ok(xml.includes('<float name="ShadowSoftness">0.28</float>'));
  assert.ok(xml.includes('<float name="EnvironmentDiffuseScale">0.6</float>'));
  assert.ok(xml.includes('<float name="EnvironmentSpecularScale">0.32</float>'));
  assert.ok(xml.includes('<float name="ExposureCompensation">-0.18</float>'));
  assert.ok(xml.includes('<Color3 name="ColorShift_Top">'));
  assert.ok(xml.includes('<Color3 name="ColorShift_Bottom">'));
  assert.ok(xml.includes('<float name="Glare">0.08</float>'));
  assert.ok(xml.includes('<float name="Haze">0.75</float>'));
  assert.ok(xml.includes('<Item class="ColorCorrectionEffect"'));
  assert.ok(xml.includes('KingshotColorGrade'));
  assert.ok(xml.includes('<Item class="BloomEffect"'));
  assert.ok(xml.includes('KingshotBloom'));
  assert.ok(xml.includes('<Item class="SunRaysEffect"'));
  assert.ok(xml.includes('KingshotSunRays'));

  // Dynamic server cycle updates realistic lighting properties
  assert.ok(xml.includes('Lighting.EnvironmentSpecularScale'));
  assert.ok(xml.includes('Lighting.ShadowSoftness'));
  assert.ok(xml.includes('Lighting.ExposureCompensation'));
  assert.ok(xml.includes('Lighting.ColorShift_Top'));
  assert.ok(xml.includes('atm.Haze ='));
  assert.ok(xml.includes('atm.Glare ='));
  assert.ok(xml.includes('FindFirstChild(&quot;KingshotColorGrade&quot;)'));
  assert.ok(xml.includes('FindFirstChild(&quot;KingshotSunRays&quot;)'));

  // Rock outcrops are genuinely diverse (multiple silhouettes, aspect ratios, tones, shards & pebbles)
  const spec = buildKingdomSceneSpec(starter);
  const rockMains = spec.parts.filter((p) => p.name.startsWith('RockMain'));
  assert.ok(rockMains.length >= 15, `Expected at least 15 rock outcrops, got ${rockMains.length}`);

  const uniqueAspectRatios = new Set(
    rockMains.map((r) => Math.round((r.size[1] / r.size[0]) * 10) / 10)
  );
  assert.ok(
    uniqueAspectRatios.size >= 4,
    `Expected >=4 distinct rock silhouette ratios, got ${uniqueAspectRatios.size}`
  );

  const uniqueColors = new Set(
    rockMains.map((r) => r.color.map((c) => c.toFixed(2)).join(','))
  );
  assert.ok(
    uniqueColors.size >= 3,
    `Expected >=3 distinct rock stone palettes, got ${uniqueColors.size}`
  );

  assert.ok(
    spec.parts.some((p) => p.name.startsWith('RockShard')),
    'Expected angular RockShard detail pieces'
  );
  assert.ok(
    spec.parts.some((p) => p.name.startsWith('RockPebble')),
    'Expected scattered RockPebble detail pieces'
  );
});

test('Groundcover plants fill Base, Terreno & Globais cleanly and Roblox exports construction timers & scaffolding', () => {
  const starter = createInitialKingdomState('starter');
  const spec = buildKingdomSceneSpec(starter);

  const grassTufts = spec.parts.filter((p) => p.name.startsWith('GrassTuft'));
  const ferns = spec.parts.filter((p) => p.name.startsWith('MeadowFern'));
  const cloverMats = spec.parts.filter((p) => p.name.startsWith('CloverMat'));

  assert.ok(grassTufts.length >= 60, `Expected lush grass tufts, got ${grassTufts.length}`);
  assert.ok(ferns.length >= 12, `Expected meadow ferns, got ${ferns.length}`);
  assert.ok(cloverMats.length >= 12, `Expected clover/moss mats, got ${cloverMats.length}`);

  // All small groundcover must be non-collidable across Base, Terreno, and Globais
  const allCover = [...grassTufts, ...ferns, ...cloverMats];
  for (const p of allCover) {
    assert.equal(p.canCollide, false, `${p.name} must not collide`);
  }
  assert.ok(allCover.some((p) => p.position[2] < 70), 'Base region needs groundcover');
  assert.ok(
    allCover.some((p) => p.position[2] >= 95 && p.position[0] >= -10),
    'Terreno region needs groundcover'
  );
  assert.ok(
    allCover.some((p) => p.position[2] >= 95 && p.position[0] < -25),
    'Globais region needs groundcover'
  );
  // Zero groundcover sitting on ANY road, lane, spur, loop, curb, foundation, or prop (exact 2D SAT)
  const sat2d = (
    p: { position: [number, number, number]; size: [number, number, number]; rotation?: [number, number, number] },
    q: { position: [number, number, number]; size: [number, number, number]; rotation?: [number, number, number] }
  ): boolean => {
    const py = p.rotation?.[1] ?? 0;
    const qy = q.rotation?.[1] ?? 0;
    const gA = (y: number) => [
      [Math.cos(y), -Math.sin(y)],
      [Math.sin(y), Math.cos(y)],
    ];
    const pA = gA(py);
    const qA = gA(qy);
    const dx = q.position[0] - p.position[0];
    const dz = q.position[2] - p.position[2];
    for (const [ax, az] of [...pA, ...qA]) {
      const d = Math.abs(dx * ax + dz * az);
      const rp =
        Math.abs(pA[0][0] * ax + pA[0][1] * az) * (p.size[0] / 2) +
        Math.abs(pA[1][0] * ax + pA[1][1] * az) * (p.size[2] / 2);
      const rq =
        Math.abs(qA[0][0] * ax + qA[0][1] * az) * (q.size[0] / 2) +
        Math.abs(qA[1][0] * ax + qA[1][1] * az) * (q.size[2] / 2);
      if (d >= rp + rq - 0.05) return false;
    }
    return true;
  };
  const allRoadsAndFoundations = spec.parts.filter(
    (p) =>
      /(Road|Ave|Spine|Path|Connector|Lane|Spur|Walk|Cross|Ring|Loop|GatePath|Apron)(Curb|Surface|Center)?(_\d+)?$/i.test(p.name) ||
      /^RoadStone/.test(p.name) ||
      /Found(Curb|Base|Top)(_\d+)?$/.test(p.name) ||
      /^KeepPlaza/.test(p.name)
  );
  for (const p of allCover) {
    for (const r of allRoadsAndFoundations) {
      assert.equal(
        sat2d(p, r),
        false,
        `${p.name} @ (${p.position[0].toFixed(1)}, ${p.position[2].toFixed(1)}) overlaps ${r.name} @ (${r.position[0].toFixed(1)}, ${r.position[2].toFixed(1)})`
      );
    }
  }

  // Roblox export includes exact shared timer curves, server completion loop, cancel remote, scaffolding & BillboardGui timer
  const xml = buildKingshotRbxlx(starter);
  assert.ok(xml.includes('BUILDING_TIMER_CURVES'));
  assert.ok(xml.includes('TOWER_TIMER_MULTIPLIERS'));
  assert.ok(xml.includes('SCAFFOLD_BOXES'));
  assert.ok(xml.includes('getConstructionDurationSeconds'));
  assert.ok(xml.includes('CancelConstruction'));
  assert.ok(xml.includes('processExpiredConstructions'));
  assert.ok(xml.includes('PlotScaffolding'));
  assert.ok(xml.includes('syncPlotScaffolding'));
  assert.ok(xml.includes('CFrame.Angles(0, yaw, 0)'));
  assert.ok(xml.includes('yaw = math.pi'));
  assert.ok(xml.includes('ConstrStripe_'));
  assert.equal(xml.includes('ConstrRailS_'), false, 'South scaffold rail must stay open for entrance');
  assert.ok(xml.includes('ConstrTimerGui'));
  assert.ok(xml.includes('Em obra · Nv '));
  assert.ok(xml.includes('ActiveBuildsStrip'));
  assert.ok(xml.includes('Cancelar obra (reembolso 100%'));
  assert.ok(xml.includes('GrassTuft'));
  assert.ok(xml.includes('MeadowFern'));
  assert.ok(xml.includes('CloverMat'));
});


