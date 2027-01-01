import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAfkRecommendations,
  formatAfkClock,
  getAfkProgressRatio,
  summarizeAfkTotals,
} from './afkRecommendations';
import {
  formatTrainingClock,
  getBarracksLevelTable,
  getBarracksRecommendations,
  getBarracksStats,
  getBarracksUnlockedTroopTier,
  getBatchTrainingSeconds,
  getMaxTrainableBatch,
  getTroopAttributes,
} from './barracksSystem';
import { addBarracks, addCottage, addKitchen } from './kingdomBuildingsSpec';
import {
  applyOfflineAfkProgress,
  createInitialKingdomState,
  MAX_AFK_SECONDS,
  PLOT_DEFINITIONS,
  trainTroopBatch,
  type KingdomState,
} from './kingdomState';
import { buildKingshotClientLuau, buildKingshotServerLuau } from './kingshotLuau';
import { PartBuilder } from './sceneTypes';

test('AFK clock formatting and 12h progress ratio clamp cleanly', () => {
  assert.equal(formatAfkClock(0), '00:00:00');
  assert.equal(formatAfkClock(21 * 60 + 26), '00:21:26');
  assert.equal(formatAfkClock(MAX_AFK_SECONDS), '12:00:00');
  assert.equal(formatAfkClock(MAX_AFK_SECONDS + 9999), '12:00:00');

  assert.equal(getAfkProgressRatio(0), 0);
  assert.equal(getAfkProgressRatio(MAX_AFK_SECONDS), 1);
  assert.equal(getAfkProgressRatio(MAX_AFK_SECONDS * 2), 1);
  assert.ok(getAfkProgressRatio(3600) > 0.08 && getAfkProgressRatio(3600) < 0.09);
});

test('applyOfflineAfkProgress exposes gather/attack loot separately from passive income', () => {
  const t0 = 1_750_000_000_000;
  const base = createInitialKingdomState('starter');
  const state: KingdomState = {
    ...base,
    marches: [
      {
        placeId: 'gold-1',
        kind: 'garimpo',
        level: 2,
        amount: 420,
        startedAt: t0 - 1000,
        arriveAt: t0 + 1000,
        leaveAt: t0 + 5000,
        returnAt: t0 + 10_000,
      },
    ],
  };

  const report = applyOfflineAfkProgress(state, t0, t0 + 1800 * 1000);
  assert.equal(report.gatherGoldEarned, 420);
  assert.equal(report.gatherFoodEarned, 0);
  assert.equal(report.gatherCount, 1);
  assert.ok(report.goldEarned > 0);
  const totals = summarizeAfkTotals(report, report.state);
  assert.equal(totals.totalGold, report.goldEarned + 420);
  assert.equal(totals.gatherCount, 1);
});

test('buildAfkRecommendations produces contextual actions for cap, onboarding, idle teams, and zero production', () => {
  const t0 = 1_750_000_000_000;
  // Zero production barren kingdom
  const emptyPlots = Object.fromEntries(PLOT_DEFINITIONS.map((d) => [d.id, { level: 0 }]));
  const barren: KingdomState = { ...createInitialKingdomState('starter'), plots: emptyPlots };
  const barrenReport = applyOfflineAfkProgress(barren, t0, t0 + 1800 * 1000);
  const barrenRecs = buildAfkRecommendations(barrenReport, barrenReport.state);
  assert.ok(barrenRecs.some((r) => r.id === 'zero-production'));

  // 14h capped post-onboarding kingdom with free builder & gold for keep upgrade
  const starter = createInitialKingdomState('starter');
  const postOb: KingdomState = {
    ...starter,
    gold: 5000,
    food: 2500,
    plots: {
      ...starter.plots,
      moinho: { level: 1 },
      serraria: { level: 1 },
      fundicao: { level: 1 },
      quartel: { level: 1 },
    },
  };
  const cappedReport = applyOfflineAfkProgress(postOb, t0, t0 + 14 * 3600 * 1000);
  assert.equal(cappedReport.wasCapped, true);
  const cappedRecs = buildAfkRecommendations(cappedReport, cappedReport.state);
  assert.ok(cappedRecs.some((r) => r.id === 'afk-cap-hit'));
  assert.ok(cappedRecs.some((r) => r.actionTarget === 'city' || r.actionTarget === 'world'));
});

test('Quartel stats table matches reference progression across Lv 1–25', () => {
  const lv1 = getBarracksStats(1);
  assert.equal(lv1.trainingCapacity, 17);
  assert.equal(lv1.trainingSpeedPct, 0.3);
  assert.equal(lv1.power, 400);

  const lv5 = getBarracksStats(5);
  assert.equal(lv5.trainingCapacity, 35);
  assert.equal(lv5.trainingSpeedPct, 1.3);
  assert.equal(lv5.power, 3100);

  const lv11 = getBarracksStats(11);
  assert.equal(lv11.trainingCapacity, 61);
  assert.equal(lv11.trainingSpeedPct, 2.9);
  assert.equal(lv11.power, 18540);

  const table = getBarracksLevelTable();
  assert.equal(table.length, 25);
  assert.equal(getBarracksUnlockedTroopTier(1), 1);
  assert.equal(getBarracksUnlockedTroopTier(4), 2);
  assert.equal(getBarracksUnlockedTroopTier(22), 7);
});

test('trainTroopBatch enforces built Quartel, training capacity, and real resources', () => {
  const starter = createInitialKingdomState('starter');
  const blocked = trainTroopBatch(starter, 'shield', 1, { requireBarracks: true });
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /Construa o Quartel/);

  const built: KingdomState = {
    ...starter,
    gold: 10000,
    food: 5000,
    plots: { ...starter.plots, quartel: { level: 1 } },
  };
  const cap = getBarracksStats(1).trainingCapacity;
  const tooMany = trainTroopBatch(built, 'archer', cap + 1, { requireBarracks: true });
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.message, /máximo/);

  const limits = getMaxTrainableBatch(built, 'shield');
  assert.equal(limits.capacity, cap);
  assert.equal(limits.maxBatch, cap);

  const ok = trainTroopBatch(built, 'shield', 5, { requireBarracks: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.trained, 5);
  assert.equal(ok.state.troops.shield, built.troops.shield + 5);
  assert.equal(ok.state.gold, built.gold - 90 * 5);
  assert.equal(ok.state.food, built.food - 35 * 5);

  const times = getBatchTrainingSeconds('shield', 5, 5, 55);
  assert.ok(times.boostedSeconds < times.rawSeconds);
  assert.equal(formatTrainingClock(420), '00:07:00');
  assert.ok(getTroopAttributes('knight', 10).power > getTroopAttributes('knight', 1).power);
  assert.ok(getBarracksRecommendations(built, 'knight').length > 0);
});

test('Recreated Quartel voxel model is visibly larger than Cottage & Kitchen and has 2 distinct floors', () => {
  function measureBounds(build: (b: PartBuilder) => void) {
    const b = new PartBuilder();
    build(b);
    let minX = Infinity, maxX = -Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of b.parts) {
      minX = Math.min(minX, p.position[0] - p.size[0] / 2);
      maxX = Math.max(maxX, p.position[0] + p.size[0] / 2);
      maxY = Math.max(maxY, p.position[1] + p.size[1] / 2);
      minZ = Math.min(minZ, p.position[2] - p.size[2] / 2);
      maxZ = Math.max(maxZ, p.position[2] + p.size[2] / 2);
    }
    return { width: maxX - minX, depth: maxZ - minZ, height: maxY, names: b.parts.map((p) => p.name) };
  }

  const bar1 = measureBounds((b) => addBarracks(b, 0, 0, 1));
  const bar20 = measureBounds((b) => addBarracks(b, 0, 0, 20));
  const cot1 = measureBounds((b) => addCottage(b, 0, 0, 1));
  const kit1 = measureBounds((b) => addKitchen(b, 0, 0, 1));

  assert.ok(bar1.names.some((n) => n.startsWith('BarF1Core')), 'Must contain 1st floor hall');
  assert.ok(bar1.names.some((n) => n.startsWith('BarF2Core')), 'Must contain 2nd floor hall');
  assert.ok(bar1.names.some((n) => n.startsWith('BarTowBody')), 'Must contain central watchtower');
  assert.ok(bar1.width * bar1.depth > cot1.width * cot1.depth * 1.6, 'Barracks footprint must be significantly larger than Cottage');
  assert.ok(bar1.width * bar1.depth > kit1.width * kit1.depth * 1.35, 'Barracks footprint must be significantly larger than Kitchen');
  assert.ok(bar1.height > cot1.height + 6, '2-story Barracks must tower well above Cottage');
  assert.ok(bar1.height > kit1.height + 3, '2-story Barracks must tower well above Kitchen');
  assert.ok(bar20.height > bar1.height, 'Tier 5 Barracks must grow taller than Tier 1');
});

test('Roblox Luau scripts sync AFK return modal, Quartel panel, and remove top-right Tropas button', () => {
  const srv = buildKingshotServerLuau();
  const cli = buildKingshotClientLuau();

  assert.ok(srv.includes('getRemote("AfkReturn")'));
  assert.ok(srv.includes('AfkReturnRE:FireClient'));
  assert.ok(srv.includes('Construa o Quartel para liberar o treinamento'));
  assert.ok(cli.includes('AfkReturnOverlay'));
  assert.ok(cli.includes('Bem-vindo(a) de volta!'));
  assert.ok(cli.includes('Capacidade de Treinamento'));
  assert.ok(cli.includes('Mais Detalhes (Nv 1–25)'));
  assert.ok(!cli.includes('local tropasBtn = makeActionBtn("Tropas"'));
});
