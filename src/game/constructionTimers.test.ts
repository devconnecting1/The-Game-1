import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDING_TIMER_CURVES,
  formatCountdownClock,
  formatDurationCompact,
  getBandLabelForTargetLevel,
  getBandRateForTargetLevel,
  getBuildingScaffoldBox,
  getConstructionDurationSeconds,
  getConstructionProgress,
  getTotalBuildTimeSeconds,
  type TimerBuildingKind,
} from './constructionTimers';
import { addPlotStructure } from './kingdomBuildingsSpec';
import {
  cancelPlotConstruction,
  completeFinishedConstructions,
  createInitialKingdomState,
  getPlotConstructionDurationSeconds,
  hasActiveConstructions,
  PLOT_DEFINITIONS,
  startPlotBuild,
  startPlotUpgrade,
} from './kingdomState';
import { buildKingdomSceneSpec } from './sceneSpec';
import { PartBuilder } from './sceneTypes';

test('Tiered geometric progression follows band rates and expected building hierarchy', () => {
  const buildable: TimerBuildingKind[] = [
    'keep',
    'greathall',
    'barracks',
    'smelter',
    'tower',
    'sawmill',
    'windmill',
    'kitchen',
    'cottage',
  ];

  // Verify every band rate stays within the Lords Mobile-inspired recommended ranges
  for (const kind of buildable) {
    const curve = BUILDING_TIMER_CURVES[kind];
    assert.ok(curve.baseSeconds > 0);
    assert.ok(curve.bandRates[0] >= 0.8 && curve.bandRates[0] <= 1.0, `${kind} Lv 1-5 rate`);
    assert.ok(curve.bandRates[1] >= 0.4 && curve.bandRates[1] <= 0.6, `${kind} Lv 6-10 rate`);
    assert.ok(curve.bandRates[2] >= 0.18 && curve.bandRates[2] <= 0.3, `${kind} Lv 11-15 rate`);
    assert.ok(curve.bandRates[3] >= 0.3 && curve.bandRates[3] <= 0.5, `${kind} Lv 16-20 rate`);
    assert.ok(curve.bandRates[4] >= 0.5 && curve.bandRates[4] <= 0.8, `${kind} Lv 21-24 rate`);
    assert.ok(curve.bandRates[5] >= 1.0 && curve.bandRates[5] <= 2.5, `${kind} Lv 25 spike`);

    // Strictly monotonic duration from Lv 1 to Lv 25
    let prev = getConstructionDurationSeconds(kind, 1);
    for (let lv = 2; lv <= 25; lv++) {
      const next = getConstructionDurationSeconds(kind, lv);
      assert.ok(next > prev, `${kind} Lv ${lv} (${next}s) must exceed Lv ${lv - 1} (${prev}s)`);
      prev = next;
    }
  }

  // Band helper boundaries
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 1), 0);
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 5), 0.95);
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 10), 0.55);
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 15), 0.25);
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 20), 0.45);
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 24), 0.72);
  assert.equal(getBandRateForTargetLevel(BUILDING_TIMER_CURVES.keep, 25), 2.0);
  assert.equal(getBandLabelForTargetLevel(1), 'Construção inicial');
  assert.equal(getBandLabelForTargetLevel(3), 'Faixa Nv 1–5');
  assert.equal(getBandLabelForTargetLevel(8), 'Faixa Nv 6–10');
  assert.equal(getBandLabelForTargetLevel(12), 'Faixa Nv 11–15');
  assert.equal(getBandLabelForTargetLevel(18), 'Faixa Nv 16–20');
  assert.equal(getBandLabelForTargetLevel(22), 'Faixa Nv 21–24');
  assert.equal(getBandLabelForTargetLevel(25), 'Marco Nv 25');

  // Overall cumulative hierarchy: keep > greathall > barracks > smelter > tower(arrow) > windmill > cottage
  const totals = {
    keep: getTotalBuildTimeSeconds('keep'),
    greathall: getTotalBuildTimeSeconds('greathall'),
    barracks: getTotalBuildTimeSeconds('barracks'),
    smelter: getTotalBuildTimeSeconds('smelter'),
    towerArrow: getTotalBuildTimeSeconds('tower', 25, 'arrow'),
    towerCannon: getTotalBuildTimeSeconds('tower', 25, 'cannon'),
    windmill: getTotalBuildTimeSeconds('windmill'),
    cottage: getTotalBuildTimeSeconds('cottage'),
  };
  assert.ok(totals.keep > totals.greathall);
  assert.ok(totals.greathall > totals.barracks);
  assert.ok(totals.barracks > totals.smelter);
  assert.ok(totals.smelter > totals.towerArrow);
  assert.ok(totals.towerCannon > totals.towerArrow);
  assert.ok(totals.towerArrow > totals.windmill);
  assert.ok(totals.windmill > totals.cottage);

  // Formatting & progress helpers
  assert.equal(formatDurationCompact(15), '15s');
  assert.equal(formatDurationCompact(95), '1m 35s');
  assert.equal(formatDurationCompact(3720), '1h 2m');
  assert.equal(formatDurationCompact(90000), '1d 1h');
  assert.equal(formatCountdownClock(0), '00:00');
  assert.equal(formatCountdownClock(65), '01:05');
  assert.equal(formatCountdownClock(3661), '01:01:01');
  assert.equal(formatCountdownClock(90061), '1d 01h 01m');
  assert.equal(getConstructionProgress(1000, 11000, 6000), 0.5);
  assert.equal(getConstructionProgress(1000, 11000, 99999), 1);
  assert.equal(getConstructionProgress(1000, 11000, 0), 0);
});

test('Construction lifecycle: start build/upgrade, duplicate guard, 100% cancel refund, scaffolding render & auto-complete', () => {
  let state = { ...createInitialKingdomState('starter'), gold: 5000, food: 5000 };
  const t0 = 1_700_000_000_000;
  const moinhoDef = PLOT_DEFINITIONS.find((d) => d.id === 'moinho')!;
  const centroDef = PLOT_DEFINITIONS.find((d) => d.id === 'centro')!;

  assert.equal(hasActiveConstructions(state), false);

  // Start building empty moinho (Lv 0 -> 1)
  const buildDur = getPlotConstructionDurationSeconds(moinhoDef, 1);
  assert.equal(buildDur, 7);
  const startB = startPlotBuild(state, 'moinho', undefined, undefined, t0);
  assert.equal(startB.ok, true);
  state = startB.state;
  assert.equal(hasActiveConstructions(state), true);
  assert.equal(state.plots.moinho.level, 0);
  assert.equal(state.plots.moinho.construction?.targetLevel, 1);
  assert.equal(state.plots.moinho.construction?.endsAt, t0 + buildDur * 1000);
  assert.equal(state.gold, 5000 - 240);
  assert.equal(state.food, 5000 - 40);

  // Duplicate build while under construction must be rejected
  assert.equal(startPlotBuild(state, 'moinho', undefined, undefined, t0 + 1000).ok, false);

  // Scene spec renders timber scaffolding, amber barrier, crane & rising core
  const spec = buildKingdomSceneSpec(state);
  const moinhoParts = spec.parts.filter((p) => p.plotId === 'moinho');
  assert.ok(moinhoParts.some((p) => p.name.startsWith('ConstrPole_0')));
  assert.ok(moinhoParts.some((p) => p.name.startsWith('ConstrBarrierBar')));
  assert.ok(moinhoParts.some((p) => p.name.startsWith('ConstrCraneArm')));
  assert.ok(moinhoParts.some((p) => p.name.startsWith('ConstrPad')));
  assert.ok(moinhoParts.some((p) => p.name.startsWith('ConstrFrameCore')));

  // Cancel gives exact 100% refund and clears construction
  const cancelled = cancelPlotConstruction(state, 'moinho');
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state.gold, 5000);
  assert.equal(cancelled.state.food, 5000);
  assert.equal(cancelled.state.plots.moinho.construction, undefined);
  assert.equal(hasActiveConstructions(cancelled.state), false);

  // Start upgrading keep (centro Lv 1 -> 2) post-onboarding and verify auto-completion evolves wall
  const keepReadyState = {
    ...cancelled.state,
    plots: {
      ...cancelled.state.plots,
      moinho: { level: 1 },
      serraria: { level: 1 },
      fundicao: { level: 1 },
    },
  };
  const keepDur = getPlotConstructionDurationSeconds(centroDef, 2);
  const startU = startPlotUpgrade(keepReadyState, 'centro', t0);
  assert.equal(startU.ok, true);
  assert.equal(startU.state.plots.centro.level, 1);
  assert.equal(startU.state.plots.centro.construction?.targetLevel, 2);

  // Halfway through: still constructing
  const mid = completeFinishedConstructions(startU.state, t0 + Math.floor(keepDur * 500));
  assert.equal(mid.completed.length, 0);
  assert.equal(mid.state.plots.centro.level, 1);

  // At expiry: completes, promotes level, evolves wall, clears scaffolding
  const done = completeFinishedConstructions(startU.state, t0 + keepDur * 1000);
  assert.deepEqual(done.completed, ['centro']);
  assert.equal(done.state.plots.centro.level, 2);
  assert.equal(done.state.wallLevel, 2);
  assert.equal(done.state.wallBuilt, true);
  assert.equal(done.state.plots.centro.construction, undefined);

  const afterSpec = buildKingdomSceneSpec(done.state);
  assert.equal(
    afterSpec.parts.some((p) => p.plotId === 'centro' && p.name.startsWith('ConstrPole_')),
    false
  );
});

test('Scaffold poles clear actual building walls, eaves, and wings across all 9 kinds & tiers (Lv 1–25)', () => {
  const ignore = /Smoke|Flag|Vane|Yard|Fence|Lava|Planks|Target|Bell|Lamp|Brazier|Pad|Barrel|Finial|Awning|Sack|Crate|Bench|Log|Cart|Rock|Coal|Ore|Beam|Well|Chain|Spark|Ember|Flame|Anvil|Bush|Flower/i;
  const satOverlap = (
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
      if (d >= rp + rq - 0.02) return false;
    }
    return true;
  };

  for (const kind of ['keep', 'kitchen', 'cottage', 'windmill', 'greathall', 'sawmill', 'smelter', 'barracks', 'tower'] as const) {
    const sampleDef = PLOT_DEFINITIONS.find((d) => d.kind === kind || (kind === 'windmill' && d.customizableResource));
    assert.ok(sampleDef, `Missing plot definition for ${kind}`);
    const def = { ...sampleDef, yaw: 0 };
    for (const lv of [1, 5, 10, 15, 20, 25]) {
      const sb = getBuildingScaffoldBox(kind, lv);
      const b = new PartBuilder();
      const resKind = kind === 'windmill' || kind === 'sawmill' || kind === 'smelter' ? kind : undefined;
      addPlotStructure(b, def, lv, kind === 'tower' ? 'cannon' : undefined, resKind, { constructing: false });
      const poles = [
        [sb.minX, sb.minZ],
        [sb.maxX, sb.minZ],
        [sb.minX, sb.maxZ],
        [sb.maxX, sb.maxZ],
      ].map(([ox, oz]) => ({
        position: [def.x + ox, 0.2 + sb.poleH / 2, def.z + oz] as [number, number, number],
        size: [0.54, sb.poleH, 0.54] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      }));
      for (const part of b.parts) {
        if (ignore.test(part.name)) continue;
        for (const pole of poles) {
          assert.equal(
            satOverlap(pole, part),
            false,
            `Scaffold pole clips ${kind} Lv${lv} part ${part.name}`
          );
        }
      }
    }
  }
});
