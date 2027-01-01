import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialKingdomState } from './kingdomState';
import { PLOT_FOUNDATIONS } from './kingdomTerrainSpec';
import { buildKingdomSceneSpec } from './sceneSpec';
import { PartBuilder } from './sceneTypes';
import {
  addZoneNavArrows,
  getZoneNavArrowTarget,
  getZoneNavArrowTransform,
  isZoneNavArrowVisible,
  ZONE_ARROW_BOB_AMP,
  ZONE_ARROW_BOB_SPEED,
  ZONE_NAV_ARROWS,
  ZONE_PAD_GROUND_Y,
} from './zoneNavSpec';

test('zone navigation arrows cover Base <-> Terreno <-> Globais chain with clear pixel-art voxel geometry', () => {
  assert.equal(ZONE_NAV_ARROWS.length, 4);
  const transitions = new Set(ZONE_NAV_ARROWS.map((a) => `${a.fromZone}->${a.targetZone}`));
  for (const req of [
    'base->terreno',
    'terreno->base',
    'terreno->globais',
    'globais->terreno',
  ]) {
    assert.ok(transitions.has(req), `Missing zone transition marker: ${req}`);
  }
  assert.equal(
    transitions.has('globais->base'),
    false,
    'Globais must not show a direct arrow back to Base'
  );

  assert.deepEqual(
    ZONE_NAV_ARROWS.filter((a) => isZoneNavArrowVisible(a, 'base')).map((a) => a.id),
    ['BaseToTerreno']
  );
  assert.deepEqual(
    ZONE_NAV_ARROWS.filter((a) => isZoneNavArrowVisible(a, 'terreno')).map((a) => a.id),
    ['TerrenoToBase', 'TerrenoToGlobais']
  );
  assert.deepEqual(
    ZONE_NAV_ARROWS.filter((a) => isZoneNavArrowVisible(a, 'globais')).map((a) => a.id),
    ['GlobaisToTerreno']
  );

  const b = new PartBuilder();
  addZoneNavArrows(b, 22);
  assert.ok(b.parts.length > 100);

  for (const def of ZONE_NAV_ARROWS) {
    const arrowParts = b.parts.filter((p) => p.name.startsWith(`ZoneArrow_${def.id}`));
    const padParts = b.parts.filter((p) => p.name.startsWith(`ZonePad_${def.id}`));
    assert.ok(arrowParts.length >= 25, `${def.id} should be a chunky pixel-art voxel arrow`);
    assert.equal(
      arrowParts.some((p) => p.name.includes('_Hi_')),
      false,
      `${def.id} must not include a white center highlight stripe`
    );
    assert.ok(padParts.length >= 20, `${def.id} should have hazard/notice border ground pad`);

    let maxPadTop = -Infinity;
    for (const pp of padParts) {
      assert.equal(pp.canCollide, false);
      assert.equal(pp.material, 'smoothPlastic');
      assert.equal(pp.plotId, undefined, 'zone pads must not masquerade as buildable plots');
      maxPadTop = Math.max(maxPadTop, pp.position[1] + pp.size[1] / 2);
      const minPadY = pp.position[1] - pp.size[1] / 2;
      assert.ok(minPadY >= ZONE_PAD_GROUND_Y - 0.001, `${pp.name} must sit cleanly above road top`);
    }

    for (const ap of arrowParts) {
      assert.equal(ap.canCollide, false);
      assert.equal(ap.material, 'smoothPlastic');
      assert.equal(ap.plotId, undefined);
      const minArrowY = ap.position[1] - ap.size[1] / 2;
      assert.ok(
        minArrowY > maxPadTop + 0.8,
        `${ap.name} (${minArrowY.toFixed(2)}) must float cleanly above pad (${maxPadTop.toFixed(2)})`
      );
    }

    // Target lookup works for both pad and arrow parts
    assert.equal(getZoneNavArrowTarget(arrowParts[0].name)?.id, def.id);
    assert.equal(getZoneNavArrowTarget(padParts[0].name)?.id, def.id);
  }

  assert.equal(getZoneNavArrowTarget('LeaderStarMain_12'), undefined);
  assert.equal(getZoneNavArrowTarget('AliancaPad_34'), undefined);
});

test('floating pixel-art arrows bob and pulse smoothly in their pointing direction without overlapping plot pads', () => {
  const period = (Math.PI * 2) / ZONE_ARROW_BOB_SPEED;
  const south = getZoneNavArrowTransform(0, Math.PI);
  const southQ = getZoneNavArrowTransform(period / 4, Math.PI);
  const southFull = getZoneNavArrowTransform(period, Math.PI);
  assert.ok(Math.abs(southQ.offsetY - ZONE_ARROW_BOB_AMP) < 1e-4);
  assert.ok(Math.abs(southFull.offsetY - south.offsetY) < 1e-4, 'loop must close cleanly');
  assert.ok(Math.abs(southQ.offsetX) < 1e-6, 'south arrow slides only along Z');

  const westQ = getZoneNavArrowTransform(period / 4 + 0.3, Math.PI / 2);
  assert.ok(Math.abs(westQ.offsetZ) < 1e-6, 'west arrow slides only along X');

  // Verify zone navigation arrows are no longer emitted into the live kingdom scene (bounded free camera replaced them)
  const spec = buildKingdomSceneSpec(createInitialKingdomState('expanded'));
  for (const def of ZONE_NAV_ARROWS) {
    assert.equal(spec.parts.some((p) => p.name.startsWith(`ZoneArrow_${def.id}`)), false);
    assert.equal(spec.parts.some((p) => p.name.startsWith(`ZonePad_${def.id}`)), false);
    for (const pf of PLOT_FOUNDATIONS) {
      const overlapsX = Math.abs(def.x - pf.x) < pf.w / 2 + 3.5;
      const overlapsZ = Math.abs(def.z - pf.z) < pf.d / 2 + 3.5;
      assert.equal(
        overlapsX && overlapsZ,
        false,
        `Zone nav arrow ${def.id}@(${def.x},${def.z}) overlaps plot foundation ${pf.id}`
      );
    }
  }
});
