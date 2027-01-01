/**
 * Teste de diferença entre a web (Three.js) e o Roblox.
 *
 * Lê o que o gerador realmente escreve (.rbxlx e scripts Luau) e compara com os dados que a web
 * usa. Falha quando posição, tamanho, cor, nível, custo, produção ou câmera ficam diferentes.
 * Não executa Luau: confere dados e constantes, não o comportamento dos scripts. Ver CLAUDE.md.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { INTERIOR_FURNITURE } from './buildingInteriors';
import {
  FREE_CAM_BOUNDS,
  FREE_CAM_KEY_SPEED,
  FREE_CAM_MAX_DIST,
  FREE_CAM_MAX_POLAR_RAD,
  FREE_CAM_MAX_YAW_RAD,
  FREE_CAM_MIN_DIST,
  FREE_CAM_MIN_POLAR_RAD,
  FREE_CAM_ORBIT_SENS,
  FREE_CAM_PAN_SPEED,
  FREE_CAM_SMOOTH_RATE,
  FREE_CAM_ZOOM_STEP,
} from './cameraLimits';
import {
  CLOUD_FADE_FEATHER,
  CLOUD_OUTER_OPACITY,
  CLOUD_REGION_OPACITY,
  CLOUD_WRAP_MAX_X,
  CLOUD_WRAP_MIN_X,
  FULL_CYCLE_SECONDS,
  getLampFactor,
  INITIAL_CLOCK_TIME,
  STAR_BOB_AMPLITUDE,
  STAR_BOB_SPEED,
  STAR_ROTATE_SPEED,
} from './dayNightCycle';
import { CASTLE_THEMES, THEME_ROLES, themeRole } from './castleTheme';
import { BOT_RULES, botPower, GATHER_RULES, maxGatherTeams } from './gathering';
import { addFrontierWall, addPlotStructure } from './kingdomBuildingsSpec';
import {
  ALLIANCE_UNLOCK_KEEP_LEVEL,
  computeKingdomTotals,
  createInitialKingdomState,
  getUpgradeCost,
  getVisualTier,
  GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  INCOME_INTERVAL_SECONDS,
  MAX_AFK_SECONDS,
  PLOT_DEFINITIONS,
  REQUIRED_BASE_RESOURCE_PLOTS,
  RESOURCE_PLOT_SPECS,
  TERRENO_UNLOCK_KEEP_LEVEL,
  TOWER_SPECS,
  TROOP_SPECS,
  type KingdomState,
  type PlotDefinition,
  type PlotRuntimeState,
  type ResourceBuildingKind,
  type TowerType,
} from './kingdomState';
import { buildKingshotClientLuau, buildKingshotServerLuau } from './kingshotLuau';
import { buildKingshotPrefabsLuau } from './kingshotPrefabs';
import { buildKingshotRbxlx, toRobloxGeometry } from './rbxlxBuilder';
import { buildKingdomSceneSpec } from './sceneSpec';
import { PartBuilder, type ScenePartSpec } from './sceneTypes';
import {
  buildWorldClientLuau,
  buildWorldDataLuau,
  buildWorldGroundModules,
  buildWorldSceneryModules,
} from './worldLuau';
import { getWorldMap, WORLD_CHUNK, WORLD_PREFABS, type PrefabKey } from './worldMapSpec';
import { buildBotCastleProfile, buildBotScoutReport } from './worldCastleIntel';

/**
 * Diferenças que já existiam quando este teste foi criado, como [valor na web, valor no Roblox].
 * O teste aceita exatamente esse par ou os dois lados iguais. Ao corrigir uma, apague a linha.
 * Não acrescente linhas para fazer o teste passar: corrija o lado errado.
 */
const KNOWN_DIFFERENCES: Record<string, [unknown, unknown]> = {
  // Alcance das torres (só dado; nenhum dos dois lados usa no jogo ainda).
  'torre arrow: alcance': [42, 52],
  'torre ballista: alcance': [56, 66],
  'torre cannon: alcance': [48, 58],
};

/** Junta as diferenças para a falha mostrar todas de uma vez. */
function createComparer() {
  const failures: string[] = [];
  return {
    same(key: string, web: unknown, roblox: unknown): void {
      if (isDeepStrictEqual(web, roblox)) return;
      const known = KNOWN_DIFFERENCES[key];
      if (known && isDeepStrictEqual(known, [web, roblox])) return;
      failures.push(`${key}: web=${JSON.stringify(web)} roblox=${JSON.stringify(roblox)}`);
    },
    fail(message: string): void {
      failures.push(message);
    },
    done(): void {
      assert.deepEqual(failures.slice(0, 20), [], 'Web e Roblox ficaram diferentes (ver CLAUDE.md)');
    },
  };
}

// ---------- Leitura de tabelas Luau (só literais, que é o que o gerador escreve) ----------

type LuaValue = number | string | boolean | null | LuaValue[] | { [key: string]: LuaValue };
type LuaRecord = { [key: string]: LuaValue };

function parseLuaValue(source: string, start: number): LuaValue {
  let pos = start;
  const read = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = pos;
    const match = pattern.exec(source);
    if (match) pos = pattern.lastIndex;
    return match;
  };
  const skip = () => read(/(?:\s+|--[^\n]*)*/y);

  const value = (): LuaValue => {
    skip();
    if (read(/\{/y)) return table();
    const text = read(/"((?:\\.|[^"\\])*)"/y);
    if (text) return text[1].replace(/\\(.)/g, '$1');
    const color = read(/Color3\.fromRGB\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/y);
    if (color) return [Number(color[1]), Number(color[2]), Number(color[3])];
    if (read(/math\.pi/y)) return Math.PI;
    const number = read(/-?\d+(?:\.\d+)?(?:e-?\d+)?/y);
    if (number) return Number(number[0]);
    const word = read(/true|false|nil/y);
    if (word) return word[0] === 'nil' ? null : word[0] === 'true';
    throw new Error(`Luau que o teste não sabe ler: ${source.slice(pos, pos + 60)}`);
  };

  const table = (): LuaValue => {
    const list: LuaValue[] = [];
    const record: LuaRecord = {};
    for (;;) {
      skip();
      if (read(/\}/y)) break;
      const key = read(/\["((?:\\.|[^"\\])*)"\]\s*=/y) ?? read(/([A-Za-z_]\w*)\s*=(?!=)/y);
      if (key) record[key[1]] = value();
      else list.push(value());
      skip();
      read(/[,;]/y);
    }
    // Linha de prefab com papel de tema: lista e chave na mesma tabela ({..., t=2})
    if (list.length > 0 && Object.keys(record).length > 0) return Object.assign(list, record);
    return Object.keys(record).length > 0 ? record : list;
  };

  return value();
}

/** Tabela `local NOME = { ... }` de um script. */
function luaLocal(source: string, name: string): LuaValue {
  const match = new RegExp(`local ${name} = \\{`).exec(source);
  assert.ok(match, `Não achei "local ${name}" no Luau (mudou de nome? atualize o teste)`);
  return parseLuaValue(source, match.index + match[0].length - 1);
}

/** Tabela devolvida por um ModuleScript (`return { ... }`). */
function luaReturn(source: string): LuaRecord {
  const match = /^return \{/m.exec(source);
  assert.ok(match, 'Não achei "return {" no módulo Luau');
  return parseLuaValue(source, match.index + match[0].length - 1) as LuaRecord;
}

function capture(source: string, pattern: RegExp): number[] {
  const match = pattern.exec(source);
  assert.ok(match, `Não achei ${pattern} (o código mudou? atualize o teste)`);
  return match.slice(1).map(Number);
}

const luaNumber = (source: string, name: string): number =>
  capture(source, new RegExp(`local ${name} = (-?[\\d.]+)`))[0];

const serverLuau = buildKingshotServerLuau();
const clientLuau = buildKingshotClientLuau();

// ---------- Cenário: posições, tamanhos e cores ----------

const baseName = (name: string): string => name.replace(/_\d+$/, '');

function close(a: readonly number[], b: readonly number[], tolerance = 0.002): boolean {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tolerance);
}

/** Posição, tamanho (como o Roblox usa) e cor de uma peça da web. */
function signature(part: ScenePartSpec): number[] {
  return [...toRobloxGeometry(part).size, ...part.position, ...part.color];
}

test('paridade: o cenário fixo do .rbxlx tem as mesmas peças, posições, tamanhos e cores da web', () => {
  const state = createInitialKingdomState('starter');
  const wall = new PartBuilder();
  addFrontierWall(wall, state.wallBuilt, state.wallLevel);
  const wallNames = new Set(wall.parts.map((p) => baseName(p.name)));
  const expected = buildKingdomSceneSpec(state).parts.filter(
    (p) => !p.plotId && !wallNames.has(baseName(p.name))
  );

  const xml = buildKingshotRbxlx(state);
  const workspace = xml.slice(0, xml.indexOf('<Item class="Lighting"'));
  const items = workspace.match(/<Item class="(?:Part|WedgePart|SpawnLocation)"[\s\S]*?<\/Item>/g);
  assert.ok(items, 'O .rbxlx não tem peças no Workspace');

  const byName = new Map<string, number[][]>();
  for (const item of items) {
    const name = /<string name="Name">([^<]*)<\/string>/.exec(item)?.[1] ?? '';
    const sig = [
      ...capture(item, /<Vector3 name="size">\s*<X>(.*?)<\/X><Y>(.*?)<\/Y><Z>(.*?)<\/Z>/),
      ...capture(item, /<CoordinateFrame name="CFrame">\s*<X>(.*?)<\/X><Y>(.*?)<\/Y><Z>(.*?)<\/Z>/),
      ...capture(item, /<Color3 name="Color">\s*<R>(.*?)<\/R><G>(.*?)<\/G><B>(.*?)<\/B>/),
    ];
    byName.set(name, [...(byName.get(name) ?? []), sig]);
  }

  const compare = createComparer();
  compare.same('cenario fixo: quantidade de pecas', expected.length, items.length);
  for (const part of expected) {
    const candidates = byName.get(part.name) ?? [];
    const index = candidates.findIndex((sig) => close(sig, signature(part)));
    if (index < 0) compare.fail(`cenario fixo: ${part.name} falta ou mudou no Roblox`);
    else candidates.splice(index, 1);
  }
  compare.done();
});

const SHAPE_CODE = { wedge: 1, cylinder: 2, ball: 3 } as const;

/** Uma linha do KingshotPrefabs: {nome,sx,sy,sz,x,y,z,r,g,b,neon,colide,giro|0,forma}. */
function comparePrefab(
  compare: ReturnType<typeof createComparer>,
  key: string,
  webParts: ScenePartSpec[],
  rows: LuaValue | undefined
): void {
  if (!Array.isArray(rows)) {
    compare.fail(`${key}: falta no KingshotPrefabs`);
    return;
  }
  if (rows.length !== webParts.length) {
    compare.fail(`${key}: web tem ${webParts.length} peças e o Roblox, ${rows.length}`);
    return;
  }
  for (let i = 0; i < webParts.length; i += 1) {
    const part = webParts[i];
    const row = rows[i] as LuaValue[];
    const rotation = Array.isArray(row[12]) ? (row[12] as number[]) : [0, 0, 0];
    const equal =
      baseName(String(row[0])) === baseName(part.name) &&
      close(row.slice(1, 10) as number[], signature(part)) &&
      row[10] === (part.material === 'neon' ? 1 : 0) &&
      row[11] === (part.canCollide ? 1 : 0) &&
      close(rotation, toRobloxGeometry(part).rotation ?? [0, 0, 0]) &&
      row[13] === (part.shape ? SHAPE_CODE[part.shape] : undefined);
    if (!equal) {
      compare.fail(`${key}: peça ${i + 1} (${part.name}) diferente`);
      return;
    }
  }
}

const prefabs = luaReturn(buildKingshotPrefabsLuau());

function prefabKey(
  def: PlotDefinition,
  level: number,
  towerType?: TowerType,
  resourceKind?: ResourceBuildingKind
): string {
  const tier = Math.max(1, getVisualTier(level));
  if (def.customizableResource) return `${def.id}:${resourceKind ?? 'windmill'}:t${tier}`;
  if (def.kind === 'tower') return `${def.id}:${towerType ?? 'arrow'}:t${tier}`;
  return `${def.id}:t${tier}`;
}

test('paridade: cada construção em qualquer nível (1 a 25) é igual na web e nos prefabs do Roblox', () => {
  const compare = createComparer();
  for (const def of PLOT_DEFINITIONS) {
    const variants: Array<[TowerType?, ResourceBuildingKind?]> =
      def.kind === 'tower'
        ? [['arrow'], ['ballista'], ['cannon']]
        : def.customizableResource
          ? [
              [undefined, 'windmill'],
              [undefined, 'sawmill'],
              [undefined, 'smelter'],
            ]
          : [[]];
    for (const [towerType, resourceKind] of variants) {
      for (let level = 1; level <= def.maxLevel; level += 1) {
        const web = new PartBuilder();
        addPlotStructure(web, def, level, towerType, resourceKind);
        const key = prefabKey(def, level, towerType, resourceKind);
        comparePrefab(compare, `${key} (nível ${level})`, web.parts, prefabs[key]);
      }
    }
  }
  compare.done();
});

test('paridade: a muralha que evolui com o Castelo é a mesma na web e no Roblox', () => {
  // Regra do cliente Roblox para escolher o desenho; se mudar, o teste precisa acompanhar.
  assert.ok(
    clientLuau.includes('local targetTier = keepLevel >= 2 and math.max(2, getVisualTier(keepLevel)) or 1'),
    'rebuildCastleWall mudou: atualize o teste da muralha'
  );
  // A cor por nível do Castelo muda mesmo quando o desenho não muda (níveis 2 a 4 e 5).
  assert.ok(clientLuau.includes('local wallKey = targetTier * 10 + PREFABS._tier'));
  const different: number[] = [];
  for (let level = 1; level <= 25; level += 1) {
    // A web marca a muralha como construída a partir do Castelo nível 2 (upgradePlot).
    const web = new PartBuilder();
    addFrontierWall(web, level >= 2, level);
    const probe = createComparer();
    const tier = level >= 2 ? Math.max(2, getVisualTier(level)) : 1;
    comparePrefab(probe, `wall:t${tier}`, web.parts, prefabs[`wall:t${tier}`]);
    try {
      probe.done();
    } catch {
      different.push(level);
    }
  }
  const compare = createComparer();
  compare.same('muralha: niveis do Castelo com desenho diferente', [], different);
  compare.done();
});

test('paridade: a cor de telhado e bandeira por nível do Castelo é a mesma na web e no Roblox', () => {
  const compare = createComparer();
  const themes = prefabs._themes as unknown as number[][][];
  for (const tier of [1, 2, 3, 4, 5] as const) {
    THEME_ROLES.forEach((role, i) => {
      if (!close(CASTLE_THEMES[tier][role], themes[tier - 1]?.[i] ?? [])) compare.fail(`tema ${tier}: cor ${role} diferente`);
    });
  }
  for (const def of PLOT_DEFINITIONS) {
    if (def.kind === 'tower' || def.customizableResource) continue;
    const web = new PartBuilder();
    addPlotStructure(web, def, 10);
    const rows = prefabs[prefabKey(def, 10)] as unknown as Array<{ t?: number }>;
    web.parts.forEach((part, i) => {
      const role = themeRole(part.name, part.color);
      const expected = role ? THEME_ROLES.indexOf(role) + 1 : undefined;
      if (rows[i]?.t !== expected) compare.fail(`${def.id}: peça ${part.name} com papel de tema diferente`);
    });
  }
  assert.ok(
    clientLuau.includes('PREFABS._tier = math.clamp(getVisualTier(keepLv or 1), 1, 5)'),
    'o cliente precisa escolher o tema pelo nível do Castelo'
  );
  compare.done();
});

// ---------- Regras copiadas à mão no Luau ----------

test('paridade: torres, recursos, tropas e móveis têm os mesmos números na web e no Roblox', () => {
  const compare = createComparer();

  for (const [label, script] of [
    ['servidor', serverLuau],
    ['cliente', clientLuau],
  ]) {
    const towers = luaLocal(script, 'TOWER_STATS') as Record<string, LuaRecord>;
    const resources = luaLocal(script, 'RESOURCE_STATS') as Record<string, LuaRecord>;
    compare.same(`${label}: torres`, Object.keys(TOWER_SPECS), Object.keys(towers));
    compare.same(`${label}: recursos`, Object.keys(RESOURCE_PLOT_SPECS), Object.keys(resources));
    for (const spec of Object.values(TOWER_SPECS)) {
      const lua: LuaRecord = towers[spec.type] ?? {};
      compare.same(`${label} torre ${spec.type}: nome`, spec.name, lua.name);
      compare.same(`${label} torre ${spec.type}: ouro`, spec.cost.gold, lua.cost);
      compare.same(`${label} torre ${spec.type}: comida`, spec.cost.food, lua.food);
    }
    for (const spec of Object.values(RESOURCE_PLOT_SPECS)) {
      const lua: LuaRecord = resources[spec.kind] ?? {};
      compare.same(`${label} ${spec.kind}: nome`, spec.name, lua.name);
      compare.same(`${label} ${spec.kind}: ouro`, spec.cost.gold, lua.cost);
      compare.same(`${label} ${spec.kind}: comida`, spec.cost.food, lua.food);
    }
  }

  const towers = luaLocal(serverLuau, 'TOWER_STATS') as Record<string, LuaRecord>;
  for (const spec of Object.values(TOWER_SPECS)) {
    const lua: LuaRecord = towers[spec.type] ?? {};
    compare.same(`torre ${spec.type}: dano`, spec.dps, lua.dps);
    compare.same(`torre ${spec.type}: alcance`, spec.range, lua.range);
    compare.same(`torre ${spec.type}: poder`, spec.power, lua.power);
  }
  const resources = luaLocal(serverLuau, 'RESOURCE_STATS') as Record<string, LuaRecord>;
  for (const spec of Object.values(RESOURCE_PLOT_SPECS)) {
    const lua: LuaRecord = resources[spec.kind] ?? {};
    compare.same(`${spec.kind}: poder`, spec.baseProduction.power, lua.power);
    compare.same(`${spec.kind}: comida/min`, spec.baseProduction.food, lua.prodFood);
    compare.same(`${spec.kind}: ouro/min`, spec.baseProduction.gold, lua.prodGold);
  }

  const troops = luaLocal(serverLuau, 'TROOP_STATS') as Record<string, LuaRecord>;
  compare.same('tropas', Object.keys(TROOP_SPECS), Object.keys(troops));
  for (const spec of Object.values(TROOP_SPECS)) {
    compare.same(
      `tropa ${spec.type}`,
      {
        name: spec.name,
        cost: spec.cost.gold,
        food: spec.cost.food,
        power: spec.power,
        dps: spec.dps,
      },
      troops[spec.type]
    );
  }

  const serverFurniture = luaLocal(serverLuau, 'INTERIOR_FURNITURE') as Record<string, LuaRecord[]>;
  const clientFurniture = luaLocal(clientLuau, 'CLIENT_INTERIOR_FURNITURE') as Record<
    string,
    LuaRecord[]
  >;
  for (const [kind, items] of Object.entries(INTERIOR_FURNITURE)) {
    compare.same(`móveis ${kind}: quantidade no servidor`, items.length, serverFurniture[kind]?.length);
    compare.same(`móveis ${kind}: quantidade no cliente`, items.length, clientFurniture[kind]?.length);
    for (const item of items) {
      const shared = {
        id: item.id,
        name: item.name,
        startLv: item.startLevel,
        maxLv: item.maxLevel,
        baseGold: item.baseCostGold,
        stepGold: item.costStepGold,
      };
      compare.same(
        `móvel ${item.id} no servidor`,
        {
          ...shared,
          foodPerLv: item.foodPerMinPerLv,
          goldPerLv: item.goldPerMinPerLv,
          powerPerLv: item.powerPerLv,
          ...(item.capacityPerLv ? { capPerLv: item.capacityPerLv } : {}),
        },
        serverFurniture[kind]?.find((f) => f.id === item.id)
      );
      const client: LuaRecord = clientFurniture[kind]?.find((f) => f.id === item.id) ?? {};
      // Os painéis do Quartel e do Castelo mostram o que o móvel soma, então o cliente também copia
      const shown =
        kind === 'barracks'
          ? {
              ...shared,
              powerPerLv: item.powerPerLv,
              ...(item.capacityPerLv ? { capPerLv: item.capacityPerLv } : {}),
            }
          : kind === 'keep'
            ? {
                ...shared,
                foodPerLv: item.foodPerMinPerLv,
                goldPerLv: item.goldPerMinPerLv,
                powerPerLv: item.powerPerLv,
              }
            : shared;
      compare.same(
        `móvel ${item.id} no cliente`,
        shown,
        Object.fromEntries(Object.keys(shown).map((k) => [k, client[k]]))
      );
    }
  }
  compare.done();
});

test('paridade: terrenos, custos, produção e níveis têm os mesmos valores na web e no Roblox', () => {
  const compare = createComparer();
  const starter = createInitialKingdomState('starter');

  for (const [label, script] of [
    ['servidor', serverLuau],
    ['cliente', clientLuau],
  ]) {
    const plots = luaLocal(script, 'PLOT_DEFS') as Record<string, LuaRecord>;
    compare.same(
      `${label}: lista de terrenos`,
      PLOT_DEFINITIONS.map((d) => d.id).sort(),
      Object.keys(plots).sort()
    );
    for (const def of PLOT_DEFINITIONS) {
      const lua: LuaRecord = plots[def.id] ?? {};
      const key = `${label} ${def.id}`;
      compare.same(`${key}: nome`, def.label, lua.label);
      compare.same(`${key}: tipo`, def.kind, lua.kind);
      compare.same(`${key}: posição`, [def.x, def.z], [lua.x, lua.z]);
      compare.same(`${key}: zona`, def.zone ?? 'base', lua.zone ?? 'base');
      compare.same(`${key}: ouro`, def.buildCost.gold, lua.cost);
      compare.same(`${key}: comida`, def.buildCost.food, lua.food);
      compare.same(`${key}: nível máximo`, def.maxLevel, lua.maxLv);
      compare.same(
        `${key}: recurso à escolha`,
        def.customizableResource ?? false,
        lua.customizableResource ?? false
      );
      // Só o cliente desenha o giro.
      if (label === 'cliente') compare.same(`${key}: giro`, def.yaw ?? 0, lua.yaw ?? 0);
    }
  }

  const plots = luaLocal(serverLuau, 'PLOT_DEFS') as Record<string, LuaRecord>;
  for (const def of PLOT_DEFINITIONS) {
    const lua: LuaRecord = plots[def.id] ?? {};
    compare.same(`${def.id}: poder`, def.baseProduction.power, lua.power);
    compare.same(`${def.id}: nível inicial`, starter.plots[def.id]?.level ?? 0, lua.startLv);
    compare.same(`${def.id}: torre inicial`, starter.plots[def.id]?.towerType, lua.towerType);
    // Nos lotes de recurso à escolha a produção vem do recurso escolhido.
    if (def.customizableResource) continue;
    compare.same(`${def.id}: comida/min`, def.baseProduction.food, lua.prodFood);
    compare.same(`${def.id}: ouro/min`, def.baseProduction.gold, lua.prodGold);
  }

  compare.same('nível do Terreno', TERRENO_UNLOCK_KEEP_LEVEL, luaNumber(serverLuau, 'TERRENO_UNLOCK_LV'));
  compare.same('nível dos Globais', GLOBAL_AREA_UNLOCK_KEEP_LEVEL, luaNumber(serverLuau, 'GLOBAL_AREA_UNLOCK_LV'));
  compare.same('nível da Aliança', ALLIANCE_UNLOCK_KEEP_LEVEL, luaNumber(serverLuau, 'ALLIANCE_UNLOCK_LV'));
  compare.same('intervalo da renda', INCOME_INTERVAL_SECONDS, luaNumber(serverLuau, 'INCOME_INTERVAL_SECONDS'));
  const [hours, seconds] = capture(serverLuau, /local MAX_AFK_SECONDS = (\d+) \* (\d+)/);
  compare.same('limite ausente', MAX_AFK_SECONDS, hours * seconds);
  compare.same(
    'primeiros passos',
    [...REQUIRED_BASE_RESOURCE_PLOTS],
    luaLocal(serverLuau, 'REQUIRED_BASE_RESOURCES')
  );

  for (const [maxLevel, tier] of [
    ...serverLuau
      .slice(serverLuau.indexOf('local function getVisualTier'))
      .matchAll(/if lv < (\d+) then return (\d+) end/g),
  ]
    .slice(0, 4)
    .map((m) => [Number(m[1]), Number(m[2])])) {
    compare.same(`estágio visual antes do nível ${maxLevel}`, getVisualTier(maxLevel - 1), tier);
    compare.same(`estágio visual no nível ${maxLevel}`, getVisualTier(maxLevel), tier + 1);
  }

  const [perLevel, exponent, curve] = capture(
    serverLuau,
    /local mult = 1 \+ lv \* ([\d.]+) \+ math\.pow\(lv, ([\d.]+)\) \* ([\d.]+)/
  );
  const [keepGold] = capture(serverLuau, /local baseGold = def\.kind == "keep" and (\d+)/);
  const [keepFood] = capture(serverLuau, /local baseFood = def\.kind == "keep" and (\d+)/);
  const keep = PLOT_DEFINITIONS.find((d) => d.kind === 'keep')!;
  for (let level = 1; level < 25; level += 1) {
    const mult = 1 + level * perLevel + Math.pow(level, exponent) * curve;
    compare.same(`custo de evoluir o Castelo do nível ${level}`, getUpgradeCost(keep, level), {
      gold: Math.floor(keepGold * mult + 0.5),
      food: Math.floor(keepFood * mult + 0.5),
    });
  }

  const [startGold] = capture(serverLuau, /gold\.Value = (\d+)/);
  const [startFood] = capture(serverLuau, /food\.Value = (\d+)/);
  const [startPower] = capture(serverLuau, /power\.Value = (\d+)/);
  compare.same('ouro inicial', starter.gold, startGold);
  compare.same('comida inicial', starter.food, startFood);
  compare.same('poder inicial', computeKingdomTotals(starter).power, startPower);
  const [archer, shield, knight] = capture(
    serverLuau,
    /troops = \{ archer = (\d+), shield = (\d+), knight = (\d+) \}/
  );
  compare.same('tropas iniciais', starter.troops, { archer, shield, knight });
  compare.done();
});

/** Produção que a web calcula para um reino com só aquela construção. */
function webProduction(
  plotId: string,
  level: number,
  extra: Partial<PlotRuntimeState> = {}
): { food: number; gold: number } {
  const state: KingdomState = createInitialKingdomState('starter');
  for (const id of Object.keys(state.plots)) state.plots[id] = { level: 0 };
  state.plots[plotId] = { level, ...extra };
  const totals = computeKingdomTotals(state);
  return { food: totals.foodPerTick, gold: totals.goldPerTick };
}

test('paridade: a produção mostrada e paga no Roblox é a que a web calcula', () => {
  const compare = createComparer();
  const [serverPerLevel] = capture(serverLuau, /local mult = 1 \+ \(st\.level - 1\) \* ([\d.]+)/);
  const moinho = PLOT_DEFINITIONS.find((d) => d.id === 'moinho')!.baseProduction;
  compare.same('produção paga no nível 11: comida', webProduction('moinho', 11).food, Math.floor(moinho.food * (1 + 10 * serverPerLevel) + 0.5));
  compare.same('produção paga no nível 11: ouro', webProduction('moinho', 11).gold, Math.floor(moinho.gold * (1 + 10 * serverPerLevel) + 0.5));

  // O cartão "Produção automática" usa as mesmas bases, o mesmo ganho por nível e os móveis.
  const [cardPerLevel] = capture(clientLuau, /local mult = 1 \+ \(lv - 1\) \* ([\d.]+)/);
  compare.same('cartao de producao: por nivel', serverPerLevel, cardPerLevel);

  const plots = luaLocal(clientLuau, 'PLOT_PROD') as Record<string, LuaValue>;
  for (const def of PLOT_DEFINITIONS) {
    if (def.customizableResource) continue;
    compare.same(`cartao de producao: ${def.id}`, webProduction(def.id, 1), plots[def.id]);
  }

  const resources = luaLocal(clientLuau, 'RESOURCE_PROD') as Record<string, LuaValue>;
  for (const kind of Object.keys(RESOURCE_PLOT_SPECS) as ResourceBuildingKind[]) {
    compare.same(
      `cartao de producao: lote com ${kind}`,
      webProduction('terreno1', 1, { resourceKind: kind }),
      resources[kind]
    );
  }

  const furniture = luaLocal(clientLuau, 'FURNITURE_PROD') as Record<string, LuaRecord[]>;
  const paid = luaLocal(serverLuau, 'INTERIOR_FURNITURE') as Record<string, LuaRecord[]>;
  const pick = (f: LuaRecord, food: string, gold: string) => [f.id, f.startLv, f.maxLv, f[food], f[gold]];
  compare.same(
    'cartao de producao: moveis',
    Object.entries(paid).map(([kind, items]) => [kind, items.map((f) => pick(f, 'foodPerLv', 'goldPerLv'))]),
    Object.entries(furniture).map(([kind, items]) => [kind, items.map((f) => pick(f, 'food', 'gold'))])
  );
  compare.done();
});

// ---------- Câmera, dia e noite, nuvens ----------

test('paridade: câmera, dia e noite, luzes e nuvens usam as mesmas constantes', () => {
  const compare = createComparer();
  const villageCamera: Record<string, number> = {
    CAM_MIN_X: FREE_CAM_BOUNDS.minX,
    CAM_MAX_X: FREE_CAM_BOUNDS.maxX,
    CAM_MIN_Z: FREE_CAM_BOUNDS.minZ,
    CAM_MAX_Z: FREE_CAM_BOUNDS.maxZ,
    CAM_TARGET_Y: FREE_CAM_BOUNDS.targetY,
    FREE_CAM_MAX_YAW_RAD,
    FREE_CAM_MIN_POLAR_RAD,
    FREE_CAM_MAX_POLAR_RAD,
    FREE_CAM_MIN_DIST,
    FREE_CAM_MAX_DIST,
    FREE_CAM_PAN_SPEED,
    FREE_CAM_KEY_SPEED,
    FREE_CAM_ORBIT_SENS,
    FREE_CAM_SMOOTH_RATE,
    FREE_CAM_ZOOM_STEP,
  };
  for (const [name, value] of Object.entries(villageCamera)) {
    compare.same(`camera da vila: ${name}`, value, luaNumber(clientLuau, name));
  }

  const worldWeb = readFileSync(new URL('../components/WorldViewport.tsx', import.meta.url), 'utf8');
  const worldLua = buildWorldClientLuau();
  const [minDist, maxDist, startDist] = capture(
    worldLua,
    /local MIN_DIST, MAX_DIST, START_DIST = (\d+), (\d+), (\d+)/
  );
  compare.same('camera do mundo: distância mínima', capture(worldWeb, /CAMERA_MIN_DIST = (\d+)/)[0], minDist);
  compare.same('camera do mundo: distância máxima', capture(worldWeb, /CAMERA_MAX_DIST = (\d+)/)[0], maxDist);
  compare.same('camera do mundo: distância inicial', capture(worldWeb, /CAMERA_START_DIST = (\d+)/)[0], startDist);
  compare.same(
    'camera do mundo: inclinação',
    capture(worldWeb, /CAMERA_POLAR = THREE\.MathUtils\.degToRad\((\d+)\)/)[0],
    capture(worldLua, /local PITCH_FROM_VERTICAL = math\.rad\((\d+)\)/)[0]
  );
  compare.same(
    'camera do mundo: campo de visão',
    capture(worldWeb, /new THREE\.PerspectiveCamera\(\s*(\d+),/)[0],
    luaNumber(worldLua, 'FOV')
  );

  compare.same('ciclo de dia e noite', FULL_CYCLE_SECONDS, luaNumber(serverLuau, 'DAY_NIGHT_CYCLE_SECONDS'));
  compare.same('hora inicial', INITIAL_CLOCK_TIME, luaNumber(serverLuau, 'INITIAL_CLOCK_TIME'));
  const dayNightWeb = readFileSync(new URL('./dayNightCycle.ts', import.meta.url), 'utf8');
  const webHours = [
    ...dayNightWeb.slice(dayNightWeb.indexOf('const KEYFRAMES')).matchAll(/^ {4}h: ([\d.]+),/gm),
  ].map((m) => Number(m[1]));
  const skyKeys = luaLocal(serverLuau, 'SKY_KEYS') as LuaRecord[];
  compare.same('horários das cores do céu', webHours, skyKeys.map((k) => k.h));

  for (const script of [serverLuau, clientLuau]) {
    const [dayStart, dayEnd] = capture(script, /if h >= ([\d.]+) and h <= ([\d.]+) then return 0 end/);
    compare.same('postes apagados de dia', [0, 0], [getLampFactor(dayStart), getLampFactor(dayEnd)]);
    compare.same(
      'postes começam a apagar e acender nas mesmas horas',
      [true, true],
      [getLampFactor(dayStart - 0.05) > 0, getLampFactor(dayEnd + 0.05) > 0]
    );
    const ramps = [...script.matchAll(/if h > ([\d.]+) and h < ([\d.]+) then return/g)];
    compare.same('rampas dos postes', 2, ramps.length);
    if (ramps.length === 2) {
      const [dusk, dawn] = ramps.map((m) => [Number(m[1]), Number(m[2])]);
      compare.same('postes ao entardecer', [0, 1], dusk.map(getLampFactor));
      compare.same('postes ao amanhecer', [1, 0], dawn.map(getLampFactor));
    }
  }

  const effects: Record<string, number> = {
    CLOUD_OUTER_OPACITY,
    CLOUD_REGION_OPACITY,
    CLOUD_FADE_FEATHER,
    CLOUD_WRAP_MIN_X,
    CLOUD_WRAP_MAX_X,
    STAR_BOB_AMPLITUDE,
    STAR_BOB_SPEED,
    STAR_ROTATE_SPEED,
  };
  for (const [name, value] of Object.entries(effects)) {
    compare.same(name, value, luaNumber(clientLuau, name));
  }
  compare.done();
});

// ---------- Mapa do Mundo e coleta ----------

test('paridade: o Mapa do Mundo e a coleta do Roblox saem iguais aos da web', () => {
  const compare = createComparer();
  const data = luaReturn(buildWorldDataLuau());
  const map = getWorldMap();

  const palette = data.palette as number[][];
  const worldPrefabs = data.prefabs as Record<string, number[][]>;
  const checkRows = (key: string, web: ScenePartSpec[], rows: number[][] = []) => {
    compare.same(`${key}: quantidade de peças`, web.length, rows.length);
    for (let i = 0; i < Math.min(web.length, rows.length); i += 1) {
      const [sx, sy, sz, x, y, z, color] = rows[i];
      // Tamanhos com 2 casas no Luau; posições e cores com 3.
      if (!close([sx, sy, sz, x, y, z, ...(palette[color - 1] ?? [])], signature(web[i]), 0.006)) {
        compare.fail(`${key}: peça ${i + 1} (${web[i].name}) diferente`);
        return;
      }
    }
  };
  for (const key of Object.keys(WORLD_PREFABS) as PrefabKey[]) {
    checkRows(`modelo ${key}`, WORLD_PREFABS[key], worldPrefabs[key]);
  }
  const isBase = (p: ScenePartSpec) => p.name.startsWith('ValleyFloorMundo');
  checkRows('chão base do mundo', map.ground.filter(isBase), data.baseGround as number[][]);
  const groundModules = buildWorldGroundModules();
  compare.same('módulos do chão', groundModules.length, Number(data.groundModules));
  const patches = groundModules.flatMap((source) =>
    Object.entries(luaReturn(source) as unknown as Record<string, number[][]>)
  );
  const webPatches = new Map<string, ScenePartSpec[]>();
  for (const p of map.ground.filter((g) => !isBase(g))) {
    const key = `${Math.floor(p.position[0] / WORLD_CHUNK)}_${Math.floor(p.position[2] / WORLD_CHUNK)}`;
    webPatches.set(key, [...(webPatches.get(key) ?? []), p]);
  }
  compare.same('blocos com manchas', webPatches.size, patches.length);
  for (const [key, rows] of patches) checkRows(`manchas do bloco ${key}`, webPatches.get(key) ?? [], rows);

  const places = data.places as LuaRecord[];
  compare.same(
    'lugares do mundo',
    map.places.map((p) => [p.id, p.kind, p.level]),
    places.map((p) => [p.id, p.kind, p.level])
  );
  map.places.forEach((place, i) => {
    const lua: LuaRecord = places[i] ?? {};
    if (!close([place.x, place.z], [Number(lua.x), Number(lua.z)], 0.06)) {
      compare.fail(`lugar ${place.id}: posição diferente`);
    }
  });

  const sceneryModules = buildWorldSceneryModules();
  compare.same('módulos do cenário', sceneryModules.length, Number(data.sceneryModules));
  // Refaz o que o Roblox monta: montanhas por bloco mais o bloco pronto girado, sem os tirados
  const scenery = Object.assign(
    {},
    ...sceneryModules.map((source) => luaReturn(source) as unknown as Record<string, number[]>)
  ) as Record<string, number[]>;
  const keys = data.prefabKeys as string[];
  // Os dados do Roblox têm 1 casa: a web é arredondada do mesmo jeito antes de comparar
  const round = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
  const spot = (index: number, x: number, z: number) => `${keys[index - 1]}|${round(x)}|${round(z)}`;
  const roblox: string[] = [];
  for (const [name, values] of Object.entries(scenery)) {
    if (/^-?\d+_-?\d+$/.test(name)) {
      for (let i = 0; i < values.length; i += 5) roblox.push(spot(values[i], values[i + 1], values[i + 2]));
    }
    const block = /^b(-?\d+)_(-?\d+)$/.exec(name);
    if (!block) continue;
    const [tileIndex, turn, ...removed] = values;
    const tile = scenery[`t${tileIndex}`] ?? [];
    const skip = new Set(removed);
    const ox = (Number(block[1]) + 0.5) * WORLD_CHUNK;
    const oz = (Number(block[2]) + 0.5) * WORLD_CHUNK;
    for (let i = 0; i < tile.length; i += 5) {
      if (skip.has(i / 5 + 1)) continue;
      let [x, z] = [turn >= 4 ? -tile[i + 1] : tile[i + 1], tile[i + 2]];
      for (let t = 0; t < turn % 4; t++) [x, z] = [z, -x];
      roblox.push(spot(tile[i], ox + x, oz + z));
    }
  }
  const web = [...map.landmarks, ...map.props].map((p) => `${p.prefab}|${round(p.x)}|${round(p.z)}`);
  compare.same('objetos espalhados no mundo', web.length, roblox.length);
  const sortedWeb = web.sort();
  const sortedRoblox = roblox.sort();
  const off = sortedWeb.findIndex((v, i) => v !== sortedRoblox[i]);
  if (off >= 0) compare.fail(`cenário do mundo diferente: web ${sortedWeb[off]}, Roblox ${sortedRoblox[off]}`);

  compare.same(
    'regras da coleta',
    {
      porNivel: GATHER_RULES.perLevel,
      base: GATHER_RULES.workBaseSeconds,
      porNivelSegundos: GATHER_RULES.workPerLevelSeconds,
      viagemBase: GATHER_RULES.travelBaseSeconds,
      velocidade: GATHER_RULES.travelStudsPerSecond,
      descanso: GATHER_RULES.restSeconds,
      equipes: Array.from({ length: 25 }, (_, i) => maxGatherTeams(i + 1)),
    },
    data.coleta
  );
  compare.same(
    'regras do ataque às bases Bot',
    {
      forca: Array.from({ length: 25 }, (_, i) => botPower(i + 1)),
      ouro: BOT_RULES.goldPerLevel,
      comida: BOT_RULES.foodPerLevel,
      base: BOT_RULES.battleBaseSeconds,
      porNivelSegundos: BOT_RULES.battlePerLevelSeconds,
      descanso: BOT_RULES.restSeconds,
      rival: BOT_RULES.rivalSeconds,
      fatia: BOT_RULES.raidShare,
      escudo: BOT_RULES.shieldSeconds,
      iniciante: BOT_RULES.beginnerLevel,
    },
    data.ataque
  );
  compare.done();
});

test('paridade: perfis de castelo, equipamentos, torres e temas do Mapa do Mundo coincidem entre Web e Roblox', () => {
  const compare = createComparer();
  const client = buildWorldClientLuau();
  const intel = luaLocal(client, 'CASTLE_INTEL') as LuaRecord;
  const botsTable = intel.bots as Record<string, LuaRecord>;
  const themesTable = intel.themes as LuaRecord[];
  const troopsTable = intel.troops as LuaRecord[];
  const map = getWorldMap();
  const baseState = createInitialKingdomState('starter');

  for (const place of map.places.filter((p) => p.kind === 'bot')) {
    const profile = buildBotCastleProfile(place);
    const scout = buildBotScoutReport(place, baseState, 0);
    const luaBot = botsTable[place.id];
    assert.ok(luaBot, `Bot ${place.id} ausente em CASTLE_INTEL`);
    compare.same(`${place.id}: governador`, profile.governorName, luaBot.governor);
    compare.same(`${place.id}: id`, profile.governorId, luaBot.id);
    compare.same(`${place.id}: aliança`, profile.allianceName, luaBot.alliance);
    compare.same(`${place.id}: poder`, profile.power, luaBot.power);
    compare.same(`${place.id}: abates`, profile.kills, luaBot.kills);
    compare.same(`${place.id}: curtidas`, profile.baseLikes, luaBot.likes);
    assert.equal(luaBot.relation, undefined, 'a relação não pode ser fixa por base');
    compare.same(`${place.id}: tropas`, scout.estimatedTroops, luaBot.troops);
    compare.same(`${place.id}: torres`, scout.towerSummary.map((t) => ({ name: t.name, count: t.count, level: t.level })), luaBot.towers);
  }

  const relTable = intel.relations as Record<string, LuaRecord>;
  assert.ok(relTable, 'CASTLE_INTEL.relations ausente no Lua');
  for (const rel of ['enemy', 'neutral', 'ally', 'friend'] as const) {
    assert.ok(relTable[rel], `Relação ${rel} ausente em CASTLE_INTEL.relations`);
  }
  assert.equal(client.includes('tag.Text = "Bot"'), false, 'Lua ainda exibe tag hardcoded "Bot"');

  for (let i = 0; i < 5; i += 1) {
    const tier = (i + 1) as 1 | 2 | 3 | 4 | 5;
    compare.same(`tema ${tier}`, CASTLE_THEMES[tier].name, themesTable[i]?.name);
  }

  compare.same(
    'tropas no mundo',
    (['archer', 'shield', 'knight'] as const).map((id) => ({
      id,
      name: TROOP_SPECS[id].name,
      power: TROOP_SPECS[id].power,
      dps: TROOP_SPECS[id].dps,
      gold: TROOP_SPECS[id].cost.gold,
      food: TROOP_SPECS[id].cost.food,
    })),
    troopsTable
  );
  compare.done();
});
