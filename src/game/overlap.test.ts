import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialKingdomState, type KingdomState } from './kingdomState';
import {
  asColumn,
  isFixedScenery,
  isLoose,
  isMountainRock,
  isPlotGround,
  isTree,
  SolidGrid,
  solidsOverlap,
  toSolid,
  type Solid,
} from './overlap';
import { buildKingdomSceneSpec } from './sceneSpec';
import type { ScenePartSpec } from './sceneTypes';
import { applyBases, buildWorldMap, clearAroundBases, drawBases, placeInstance, placePrefab } from './worldMapSpec';

const isWall = (name: string) => /^(CastleWall|CastleMerlon|CastleButtress|Bastion|GateTower|GatePost|LowWall|WoodFence)/.test(name);

function label(a: ScenePartSpec, b: ScenePartSpec): string {
  const at = (p: ScenePartSpec) => `${p.name}(${Math.round(p.position[0])},${Math.round(p.position[2])})`;
  return `${at(a)} x ${at(b)}`;
}

/** Mostra de uma vez todos os pares (um por par de nomes), não só o primeiro. */
function report(title: string, found: Map<string, string>): void {
  assert.equal(found.size, 0, `${title}: ${found.size}\n${[...found.values()].slice(0, 60).join('\n')}`);
}

function collide(moving: ScenePartSpec[], fixed: SolidGrid, found: Map<string, string>): void {
  for (const part of moving) {
    const hit = fixed.hit(toSolid(part));
    if (!hit) continue;
    const kind = (p: ScenePartSpec) => p.name.replace(/_\d+$/, '');
    found.set(`${kind(part)}|${kind(hit.part)}`, label(part, hit.part));
  }
}

function grid(parts: ScenePartSpec[]): SolidGrid {
  const out = new SolidGrid();
  for (const part of parts) out.add(toSolid(isPlotGround(part.name) ? asColumn(part) : part));
  return out;
}

/** Vila no começo, toda construída e em cada faixa de nível da muralha. */
function villages(): Array<[string, KingdomState]> {
  const out: Array<[string, KingdomState]> = [['starter', createInitialKingdomState('starter')]];
  for (const level of [1, 5, 10, 15, 25]) {
    const state = createInitialKingdomState('expanded');
    for (const plot of Object.values(state.plots)) if (plot.level > 0) plot.level = level;
    state.wallBuilt = level > 1;
    state.wallLevel = level;
    out.push([`nível ${level}`, state]);
  }
  return out;
}

test('Vila: árvore, arbusto, pedra e planta não atravessam montanha, muralha, estrada, terreno ou roça', () => {
  const found = new Map<string, string>();
  for (const [, state] of villages()) {
    const { parts } = buildKingdomSceneSpec(state);
    const fixed = grid(
      parts.filter((p) => isMountainRock(p.name) || isFixedScenery(p.name) || isPlotGround(p.name) || isWall(p.name))
    );
    // Peça com plotId é do próprio prédio (a lenha da serraria, por exemplo)
    collide(parts.filter((p) => isLoose(p.name) && p.plotId === undefined), fixed, found);
  }
  report('peças soltas atravessando', found);
});

test('Vila: troncos, pedras e arbustos não nascem uns dentro dos outros', () => {
  const { parts } = buildKingdomSceneSpec(createInitialKingdomState('expanded'));
  const trunks = parts.filter((p) => isTree(p.name) && /Trunk|Root/.test(p.name));
  const found = new Map<string, string>();
  const solids: Solid[] = trunks.map(toSolid);
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      if (solids[i].part.group === solids[j].part.group) continue;
      if (solidsOverlap(solids[i], solids[j])) found.set(`${i}|${j}`, label(solids[i].part, solids[j].part));
    }
  }
  report('troncos sobrepostos', found);
});

test('Vila: a muralha e as casas não entram na montanha, e as pontas da muralha encostam na rocha', () => {
  const found = new Map<string, string>();
  for (const [name, state] of villages()) {
    const { parts } = buildKingdomSceneSpec(state);
    const rocks = grid(parts.filter((p) => isMountainRock(p.name)));
    collide(parts.filter((p) => isWall(p.name) || (p.plotId !== undefined && p.name !== 'PlotHit')), rocks, found);

    const ends = parts.filter((p) => /^(Bastion_|WoodFencePost|LowWallBase)/.test(p.name));
    if (ends.length === 0) continue;
    for (const end of [
      ends.reduce((a, b) => (b.position[0] < a.position[0] ? b : a)),
      ends.reduce((a, b) => (b.position[0] > a.position[0] ? b : a)),
    ]) {
      const near = { ...end, size: [end.size[0] + 3, end.size[1], end.size[2] + 3] as [number, number, number] };
      assert.ok(rocks.hit(toSolid(near)), `${name}: a ponta ${end.name} em ${end.position[0]} não chega à montanha`);
    }
  }
  report('muralha ou casa dentro da montanha', found);
});

test('Vila: roça, barraca, feno e lenha não atravessam montanha, muralha nem estrada', () => {
  const found = new Map<string, string>();
  const { parts } = buildKingdomSceneSpec(createInitialKingdomState('expanded'));
  const fixed = grid(parts.filter((p) => isMountainRock(p.name) || isWall(p.name) || /(Curb|Surface|Center)_\d+$/.test(p.name)));
  collide(parts.filter((p) => /^(Farm|Hay|Camp|WoodStack|Sign)/.test(p.name)), fixed, found);
  report('enfeites atravessando', found);
});

test('Mundo: árvore, pedra e moita não atravessam montanha, castelo, roça, base nem ruína', () => {
  const map = buildWorldMap();
  const found = new Map<string, string>();
  for (const seed of [1, 7, 42]) {
    const places = applyBases(map.places, drawBases(map, seed));
    const fixed = new SolidGrid(32);
    const solid = [...map.landmarks, ...places.map((place) => placeInstance(place, 25))];
    for (const instance of solid) for (const part of placePrefab(instance)) fixed.add(toSolid(part));
    for (const prop of clearAroundBases(map.props, places)) collide(placePrefab(prop), fixed, found);
  }
  report('peças do Mundo atravessando', found);
});

test('Mundo: nenhuma montanha entra num castelo, numa base ou noutro lugar', () => {
  const map = buildWorldMap();
  const fixed = new SolidGrid(32);
  for (const instance of map.landmarks) for (const part of placePrefab(instance)) fixed.add(toSolid(part));
  const found = new Map<string, string>();
  for (const place of map.places) collide(placePrefab(placeInstance(place, 25)), fixed, found);
  report('lugares dentro de montanhas', found);
});
