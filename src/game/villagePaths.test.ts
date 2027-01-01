import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialKingdomState, PLOT_DEFINITIONS, type KingdomState } from './kingdomState';
import { PLOT_FOUNDATIONS, plotDoor, plotPathPoints, type PlotFoundationDef } from './kingdomTerrainSpec';
import { asColumn, isMountainRock, solidsOverlap, toSolid, type Solid } from './overlap';
import { buildKingdomSceneSpec } from './sceneSpec';
import type { ScenePartSpec } from './sceneTypes';

const isWall = (name: string) => /^(CastleWall|CastleMerlon|CastleButtress|Bastion|GateTower|GatePost|LowWall|WoodFence)/.test(name);
const kind = (name: string) => name.replace(/_\d+$/, '');

/** Retângulo no chão, girado, como coluna (para comparar só a pegada). */
function ground(x: number, z: number, w: number, d: number, yaw: number): Solid {
  const part = { name: 'Pegada', size: [w, 1, d], position: [x, 0.5, z], rotation: [0, yaw, 0] } as unknown as ScenePartSpec;
  return toSolid(asColumn(part));
}
const lotGround = (f: PlotFoundationDef) => ground(f.x, f.z, f.w, f.d, f.yaw);

function villages(): Array<[number, KingdomState]> {
  return [1, 5, 10, 15, 25].map((level) => {
    const state = createInitialKingdomState('expanded');
    for (const plot of Object.values(state.plots)) if (plot.level > 0) plot.level = level;
    state.wallBuilt = level > 1;
    state.wallLevel = level;
    return [level, state];
  });
}

/** Peças de rua (a borda é a camada mais larga), fora as dos terrenos. */
const roadParts = (parts: ScenePartSpec[]) =>
  parts.filter((p) => /(Curb|Joint)_\d+$/.test(p.name) && !/Found|KeepPlaza/.test(p.name));

function report(title: string, found: Set<string>): void {
  assert.equal(found.size, 0, `${title}:\n${[...found].sort().slice(0, 60).join('\n')}`);
}

test('Vila: as construções não olham todas para o mesmo lado, e cada porta da frente olha para a rua dela', () => {
  const yaws = new Set(PLOT_DEFINITIONS.map((d) => (d.yaw ?? 0).toFixed(2)));
  assert.ok(yaws.size >= 12, `só ${yaws.size} direções diferentes`);
  for (const f of PLOT_FOUNDATIONS) {
    assert.equal(f.yaw, PLOT_DEFINITIONS.find((d) => d.id === f.id)?.yaw ?? 0, `${f.id}: giro do terreno`);
    const { at, out } = plotDoor(f);
    const ahead = out[0] * (f.road[0] - at[0]) + out[1] * (f.road[1] - at[1]);
    assert.ok(ahead > 0, `${f.id}: a porta do caminho está de costas para a rua`);
  }
});

test('Vila: todo caminho sai da porta e chega numa rua ligada ao resto', () => {
  const { parts } = buildKingdomSceneSpec(createInitialKingdomState('expanded'));
  const roads = roadParts(parts);
  const pathNames = new Set(PLOT_FOUNDATIONS.map((f) => f.path));
  const streets = roads.filter((p) => !pathNames.has(kind(p.name).replace(/(Curb|Joint)$/, '')));
  const solids = streets.map((p) => toSolid(asColumn(p)));
  const found = new Set<string>();
  for (const f of PLOT_FOUNDATIONS) {
    const [x, z] = f.road;
    const end = ground(x, z, 0.4, 0.4, 0);
    if (!solids.some((s) => solidsOverlap(end, s))) found.add(`${f.id}: o caminho não chega a uma rua em ${x}, ${z}`);
    const points = plotPathPoints(f);
    const last = points[points.length - 1];
    assert.ok(Math.hypot(last[0] - x, last[1] - z) < 1e-6, `${f.id}: o traçado não termina na rua`);
    assert.ok(parts.some((p) => p.name.startsWith(`${f.path}Surface`)), `${f.id}: caminho sem peças`);
  }
  report('caminhos soltos', found);
});

test('Vila: terrenos não entram em rua nem em outro terreno, e caminho não atravessa terreno', () => {
  const { parts } = buildKingdomSceneSpec(createInitialKingdomState('expanded'));
  const roads = roadParts(parts);
  const found = new Set<string>();
  for (const f of PLOT_FOUNDATIONS) {
    const lot = lotGround(f);
    const ownOnly = f.path !== 'OuterSpur' && f.path !== 'GlobaisSpur';
    for (const road of roads) {
      if (ownOnly && road.name.startsWith(f.path)) continue;
      // Os cantos da praça do castelo sempre encostaram no anel de dentro
      if (f.id === 'centro' && road.name.startsWith('InnerRing')) continue;
      if (solidsOverlap(lot, toSolid(asColumn(road)))) found.add(`terreno ${f.id} x ${kind(road.name)}`);
    }
    for (const other of PLOT_FOUNDATIONS) {
      if (other.id > f.id && solidsOverlap(lot, lotGround(other))) found.add(`terreno ${f.id} x terreno ${other.id}`);
    }
    const points = plotPathPoints(f);
    for (let i = 0; i < points.length - 1; i++) {
      const [x1, z1] = points[i];
      const [x2, z2] = points[i + 1];
      const piece = ground((x1 + x2) / 2, (z1 + z2) / 2, Math.hypot(x2 - x1, z2 - z1), 2.8, -Math.atan2(z2 - z1, x2 - x1));
      for (const other of PLOT_FOUNDATIONS) {
        if (other.id !== f.id && solidsOverlap(piece, lotGround(other))) found.add(`caminho ${f.id} atravessa ${other.id}`);
      }
    }
  }
  report('ruas e terrenos sobrepostos', found);
});

test('Vila: construção girada não entra na montanha, na muralha nem num poste, em nenhum nível', () => {
  const found = new Set<string>();
  for (const [level, state] of villages()) {
    const { parts } = buildKingdomSceneSpec(state);
    const fixed = parts.filter((p) => isMountainRock(p.name) || isWall(p.name) || /^Lamp(Base|Post)/.test(p.name)).map(toSolid);
    for (const part of parts) {
      if (part.plotId === undefined || part.name === 'PlotHit') continue;
      const solid = toSolid(part);
      const hit = fixed.find((other) => solidsOverlap(solid, other));
      if (hit) found.add(`nível ${level}: ${part.plotId} ${kind(part.name)} x ${kind(hit.part.name)}`);
    }
  }
  report('construções atravessando', found);
});
