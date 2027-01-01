/**
 * Mapa do Mundo no Roblox: um ModuleScript com os dados (os mesmos da web) e um
 * LocalScript próprio. Tudo é criado só no aparelho do jogador, por blocos em volta
 * da câmera, então o mundo grande não pesa no servidor nem no celular.
 */
import { toRobloxGeometry } from './rbxlxBuilder';
import type { RGB, ScenePartSpec } from './sceneTypes';
import {
  BASE_CLEAR,
  CITY_LABEL_HEIGHT,
  cityTier,
  getWorldMap,
  PLACE_INFO,
  placeLabelHeight,
  PLACE_SCALE,
  REGION_NAMES,
  WORLD_CAMERA_LIMIT,
  WORLD_CHUNK,
  WORLD_HALF,
  WORLD_MIST_FULL,
  WORLD_MIST_START,
  WORLD_MIUDEZAS,
  WORLD_PREFABS,
  WORLD_TILE,
  WORLD_TOUCH_SKIP,
  type PrefabKey,
  type PropInstance,
  type WorldPart,
} from './worldMapSpec';
import { BOT_RULES, botAllianceTag, botPower, GATHER_RULES, maxGatherTeams } from './gathering';
import { CASTLE_THEMES, type CastleTier } from './castleTheme';
import {
  ALLIANCE_UNLOCK_KEEP_LEVEL,
  createInitialKingdomState,
  GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  REQUIRED_BASE_RESOURCE_PLOTS,
  TERRENO_UNLOCK_KEEP_LEVEL,
  TROOP_SPECS,
  type TroopType,
  WORLD_UNLOCK_KEEP_LEVEL,
} from './kingdomState';
import {
  buildBotCastleProfile,
  buildBotScoutReport,
  CASTLE_REC_TEXT,
  CASTLE_RELATION_STYLES,
  CITY_BONUS_LABELS,
  type CastleRelation,
} from './worldCastleIntel';

/** O mundo fica longe da vila, no eixo X, para um nunca aparecer no outro. */
export const WORLD_ROBLOX_ORIGIN_X = 6000;

const SHAPE_CODE = { wedge: 1, cylinder: 2, ball: 3 } as const;

function num(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '0';
  const f = 10 ** digits;
  const r = Math.round(v * f) / f;
  return r === 0 ? '0' : String(r);
}

function lua(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** O Source de um script do Roblox tem limite de tamanho: os dados grandes vão em vários módulos. */
const MODULE_LIMIT = 180_000;

function splitModules(title: string, rows: string[]): string[] {
  const modules: string[] = [];
  let block: string[] = [];
  let size = 0;
  const close = () => {
    if (block.length === 0) return;
    modules.push(`-- ${title} (gerado a partir de worldMapSpec.ts)\nreturn {\n${block.join('\n')}\n}\n`);
    block = [];
    size = 0;
  };
  for (const row of rows) {
    if (size + row.length > MODULE_LIMIT) close();
    block.push(row);
    size += row.length + 1;
  }
  close();
  return modules;
}

/**
 * Cenário do mapa sem repetir dados: as montanhas por bloco, os blocos prontos de cada
 * região uma vez só ("t1", "t2"...) e, para cada bloco do mapa ("b3_-2"), qual pronto ele
 * usa, o giro e o que fica de fora.
 */
export function buildWorldSceneryModules(): string[] {
  const map = getWorldMap();
  const prefabKeys = Object.keys(WORLD_PREFABS) as PrefabKey[];
  // Sequência plana: índice do modelo, x, z, giro, escala
  const flat = (p: PropInstance) =>
    `${prefabKeys.indexOf(p.prefab) + 1},${num(p.x, 1)},${num(p.z, 1)},${num(p.yaw, 2)},${num(p.scale, 2)}`;
  const chunks = new Map<string, string[]>();
  for (const p of map.landmarks) {
    const key = chunkKey(p.x, p.z);
    let list = chunks.get(key);
    if (!list) {
      list = [];
      chunks.set(key, list);
    }
    list.push(flat(p));
  }
  const rows = [...chunks.entries()].map(([key, list]) => `\t[${lua(key)}] = {${list.join(',')}},`);
  map.tiles.forEach((tile, i) => rows.push(`\t["t${i + 1}"] = {${tile.map(flat).join(',')}},`));
  for (const block of map.blocks) {
    if (block.removed.length >= map.tiles[block.tile].length) continue;
    const values = [block.tile + 1, block.turn, ...block.removed.map((i) => i + 1)];
    rows.push(`\t["b${block.cx}_${block.cz}"] = {${values.join(',')}},`);
  }
  return splitModules('Cenário do Mapa do Mundo', rows);
}

const chunkKey = (x: number, z: number) => `${Math.floor(x / WORLD_CHUNK)}_${Math.floor(z / WORLD_CHUNK)}`;

/** Ladrilhos do chão base ficam sempre carregados; as manchas vão por bloco. */
const isBaseGround = (p: ScenePartSpec) => p.name.startsWith('ValleyFloorMundo');

function buildWorldTables(): { data: string; ground: string[] } {
  const map = getWorldMap();
  const palette: string[] = [];
  const colorIndex = (c: RGB): number => {
    const key = `{${num(c[0], 3)},${num(c[1], 3)},${num(c[2], 3)}}`;
    let i = palette.indexOf(key);
    if (i < 0) {
      palette.push(key);
      i = palette.length - 1;
    }
    return i + 1;
  };

  // {sx,sy,sz,x,y,z,cor,forma,giro,rolo,brilho}
  const row = (p: WorldPart): string => {
    const geo = toRobloxGeometry(p);
    const [sx, sy, sz] = geo.size;
    const [x, y, z] = p.position;
    const shape = p.corner ? 4 : p.shape ? SHAPE_CODE[p.shape] : 0;
    const yaw = p.shape === 'cylinder' ? 0 : (p.rotation?.[1] ?? 0);
    const roll = geo.rotation?.[2] ?? 0;
    const glow = p.name.startsWith('Fogo') ? 1 : p.name.startsWith('Janela') ? 2 : 0;
    return `{${num(sx)},${num(sy)},${num(sz)},${num(x, 3)},${num(y, 3)},${num(z, 3)},${colorIndex(p.color)},${shape},${num(yaw, 3)},${num(roll, 4)},${glow}}`;
  };

  const prefabKeys = Object.keys(WORLD_PREFABS) as PrefabKey[];
  const prefabs = prefabKeys
    .map((key) => `\t\t${key} = {${WORLD_PREFABS[key].map(row).join(',')}},`)
    .join('\n');

  const info = Object.entries(PLACE_INFO)
    .map(([kind, i]) => `${kind}={name=${lua(i.name)},about=${lua(i.description)}}`)
    .join(',');
  const places = map.places.map((p) => {
    // Nome próprio só nas bases Bot: o resto sai da tabela por tipo
    const name = p.name ? `name=${lua(p.name)},` : '';
    const model =
      p.kind === 'bot'
        ? `model=${lua(`bot${cityTier(p.level)}`)},alianca=${lua(botAllianceTag(p.id) ?? '')},`
        : '';
    return `\t\t{id=${lua(p.id)},kind=${lua(p.kind)},${model}${name}level=${p.level},x=${num(p.x, 1)},z=${num(p.z, 1)},yaw=${num(p.yaw, 3)},scale=${PLACE_SCALE[p.kind]},label=${placeLabelHeight(p, 1)},chunk=${lua(chunkKey(p.x, p.z))}},`;
  });

  const baseGround = map.ground.filter(isBaseGround).map((p) => `\t\t${row(p)},`).join('\n');
  const patches = new Map<string, string[]>();
  for (const p of map.ground) {
    if (isBaseGround(p)) continue;
    const key = chunkKey(p.position[0], p.position[2]);
    let list = patches.get(key);
    if (!list) {
      list = [];
      patches.set(key, list);
    }
    list.push(row(p));
  }
  const ground = splitModules(
    'Manchas do chão do Mapa do Mundo',
    [...patches.entries()].map(([key, list]) => `\t[${lua(key)}] = {${list.join(',')}},`)
  );

  const data = `-- Mapa do Mundo (gerado a partir de worldMapSpec.ts)
return {
	sceneryModules = ${buildWorldSceneryModules().length},
	groundModules = ${ground.length},
	originX = ${WORLD_ROBLOX_ORIGIN_X},
	half = ${WORLD_HALF},
	cameraLimit = ${WORLD_CAMERA_LIMIT},
	nivelMundo = ${WORLD_UNLOCK_KEEP_LEVEL},
	chunk = ${WORLD_CHUNK},
	tile = ${WORLD_TILE},
	cityLabel = {${CITY_LABEL_HEIGHT.join(',')}},
	mistStart = ${WORLD_MIST_START},
	mistFull = ${WORLD_MIST_FULL},
	coleta = {
		porNivel = {roca=${GATHER_RULES.perLevel.roca},garimpo=${GATHER_RULES.perLevel.garimpo}},
		base = ${GATHER_RULES.workBaseSeconds},
		porNivelSegundos = ${GATHER_RULES.workPerLevelSeconds},
		viagemBase = ${GATHER_RULES.travelBaseSeconds},
		velocidade = ${GATHER_RULES.travelStudsPerSecond},
		descanso = ${GATHER_RULES.restSeconds},
		-- Equipes por nível do Castelo (posição = nível)
		equipes = {${Array.from({ length: 25 }, (_, i) => maxGatherTeams(i + 1)).join(',')}},
	},
	ataque = {
		-- Força de uma base Bot por nível (posição = nível)
		forca = {${Array.from({ length: 25 }, (_, i) => botPower(i + 1)).join(',')}},
		ouro = ${BOT_RULES.goldPerLevel},
		comida = ${BOT_RULES.foodPerLevel},
		base = ${BOT_RULES.battleBaseSeconds},
		porNivelSegundos = ${BOT_RULES.battlePerLevelSeconds},
		descanso = ${BOT_RULES.restSeconds},
		rival = ${BOT_RULES.rivalSeconds},
		fatia = ${BOT_RULES.raidShare},
		escudo = ${BOT_RULES.shieldSeconds},
		iniciante = ${BOT_RULES.beginnerLevel},
	},
	regions = {${Object.entries(REGION_NAMES)
    .map(([id, name]) => `${id}=${lua(name)}`)
    .join(',')}},
	palette = {${palette.join(',')}},
	prefabKeys = {${prefabKeys.map(lua).join(',')}},
	prefabs = {
${prefabs}
	},
	baseGround = {
${baseGround}
	},
	-- Modelos do chão miúdo: sem contorno e sem sombra
	miudezas = {${WORLD_MIUDEZAS.map((key) => `${key}=true`).join(',')}},
	info = {${info}},
	-- Sorteio das bases: pontos por setor, setores por pedaço do mapa e Bots por força
	sorteio = {
		pontos = {${map.spots.map((list) => `{${list.map(([x, z]) => `${x},${z}`).join(',')}}`).join(',')}},
		grupos = {${map.groups.map((g) => `{${g.map((i) => i + 1).join(',')}}`).join(',')}},
		faixas = {${map.tiers.map((t) => `{${t.map(lua).join(',')}}`).join(',')}},
	},
	limpaBase = ${BASE_CLEAR},
	-- Celular e tablet não montam estes modelos
	touchSkip = {${WORLD_TOUCH_SKIP.map((key) => `${key}=true`).join(',')}},
	places = {
${places.join('\n')}
	},
}
`;
  return { data, ground };
}

export const buildWorldDataLuau = (): string => buildWorldTables().data;
export const buildWorldGroundModules = (): string[] => buildWorldTables().ground;

function buildCastleIntelLuau(): string {
  const map = getWorldMap();
  const baseState = createInitialKingdomState('starter');
  const bots = map.places
    .filter((p) => p.kind === 'bot')
    .map((p) => {
      const profile = buildBotCastleProfile(p);
      const scout = buildBotScoutReport(p, baseState, 0);
      const eq = profile.equipment
        .map((e) => `{id=${lua(e.id)},label=${lua(e.label)},tier=${e.tier},stars=${e.stars},gems=${e.gems},accent=${lua(e.accent)}}`)
        .join(',');
      const towers = scout.towerSummary
        .map((t) => `{name=${lua(t.name)},count=${t.count},level=${t.level}}`)
        .join(',');
      return `\t[${lua(p.id)}] = {governor=${lua(profile.governorName)},id=${lua(profile.governorId)},tag=${lua(profile.allianceTag ?? '')},alliance=${lua(profile.allianceName)},power=${profile.power},kills=${profile.kills},likes=${profile.baseLikes},tier=${profile.tier},tierName=${lua(profile.tierName)},troops={archer=${scout.estimatedTroops.archer},shield=${scout.estimatedTroops.shield},knight=${scout.estimatedTroops.knight}},towers={${towers}},eq={${eq}}},`;
    })
    .join('\n');

  const themes = ([1, 2, 3, 4, 5] as CastleTier[])
    .map((tier) => {
      const t = CASTLE_THEMES[tier];
      const minLv = tier === 1 ? 1 : (tier - 1) * 5;
      const maxLv = tier === 5 ? 25 : tier * 5 - 1;
      const rgb = (c: [number, number, number]) =>
        `{${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)}}`;
      return `\t{tier=${tier},name=${lua(t.name)},minLv=${minLv},maxLv=${maxLv},roof=${rgb(t.light)},flag=${rgb(t.flag)}},`;
    })
    .join('\n');

  const troops = (['archer', 'shield', 'knight'] as TroopType[])
    .map((type) => {
      const s = TROOP_SPECS[type];
      return `\t{id=${lua(type)},name=${lua(s.name)},power=${s.power},dps=${s.dps},gold=${s.cost.gold},food=${s.cost.food}},`;
    })
    .join('\n');

  const relOrder: CastleRelation[] = ['enemy', 'neutral', 'ally', 'friend'];
  const relations = relOrder
    .map((key) => {
      const r = CASTLE_RELATION_STYLES[key];
      return `\t${key} = {label=${lua(r.label)},short=${lua(r.shortLabel)},badgeBg={${r.badgeBg.join(',')}},tagBg={${r.tagBg.join(',')}},text={${r.text.join(',')}},border={${r.border.join(',')}}},`;
    })
    .join('\n');

  return `local CASTLE_INTEL = {
	bots = {
${bots}
	},
	themes = {
${themes}
	},
	troops = {
${troops}
	},
	relations = {
${relations}
	},
	required = {${REQUIRED_BASE_RESOURCE_PLOTS.map(lua).join(',')}},
	unlock = {global=${GLOBAL_AREA_UNLOCK_KEEP_LEVEL},terrain=${TERRENO_UNLOCK_KEEP_LEVEL},alliance=${ALLIANCE_UNLOCK_KEEP_LEVEL}},
	text = {
${Object.entries(CASTLE_REC_TEXT)
  .map(([key, value]) => `\t\t${key}=${lua(value)},`)
  .join('\n')}
	},
}`;
}

export function buildWorldClientLuau(): string {
  const castleIntelTable = buildCastleIntelLuau();
  return `-- Mapa do Mundo: botão "Mundo", câmera de cima e blocos carregados em volta dela
${castleIntelTable}
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local Workspace = game:GetService("Workspace")
local Lighting = game:GetService("Lighting")
local HttpService = game:GetService("HttpService")

local player = Players.LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")
local Tela = require(game:GetService("ReplicatedFirst"):WaitForChild("KingshotTela"))
local DATA = require(ReplicatedStorage:WaitForChild("KingshotMundoDados"))
-- Junta os módulos numerados numa tabela só
local function juntar(prefixo, quantos)
	local tudo = {}
	for i = 1, quantos do
		for key, value in pairs(require(ReplicatedStorage:WaitForChild(prefixo .. i))) do
			tudo[key] = value
		end
	end
	return tudo
end
DATA.chunks = juntar("KingshotMundoCenario", DATA.sceneryModules)
DATA.groundChunks = juntar("KingshotMundoChao", DATA.groundModules)
for _, place in ipairs(DATA.places) do
	local info = DATA.info[place.kind]
	place.name = place.name or info.name
	place.about = info.about
	-- Vaga de jogador: vira reino quando alguém do servidor está nela
	place.vaga = place.kind == "vaga" or nil
end
-- Onde cada base está neste servidor (o servidor sorteia) e que blocos cada uma limpa
do
	local raw = Workspace:GetAttribute("MundoBases")
	local limite = os.clock() + 10
	while not raw and os.clock() < limite do
		task.wait(0.1)
		raw = Workspace:GetAttribute("MundoBases")
	end
	local pos = {}
	for id, x, z in string.gmatch(raw or "", "(%a+%-%d+)=(%-?%d+),(%-?%d+)") do
		pos[id] = { tonumber(x), tonumber(z) }
	end
	DATA.basesNoBloco = {}
	for _, place in ipairs(DATA.places) do
		local p = pos[place.id]
		if p then
			place.x, place.z = p[1], p[2]
			place.chunk = math.floor(p[1] / DATA.chunk) .. "_" .. math.floor(p[2] / DATA.chunk)
		end
		if place.kind == "bot" or place.kind == "vaga" then
			-- 70 cobre o raio da base mais o da maior peça
			for cx = math.floor((place.x - 70) / DATA.chunk), math.floor((place.x + 70) / DATA.chunk) do
				for cz = math.floor((place.z - 70) / DATA.chunk), math.floor((place.z + 70) / DATA.chunk) do
					local key = cx .. "_" .. cz
					DATA.basesNoBloco[key] = DATA.basesNoBloco[key] or {}
					table.insert(DATA.basesNoBloco[key], { place.x, place.z })
				end
			end
		end
	end
end
-- Celular e tablet: menos peças
local isTouch = UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled
local remotes = ReplicatedStorage:WaitForChild("KingshotRemotes")
local syncState = remotes:WaitForChild("SyncState")
local requestSync = remotes:WaitForChild("RequestSync")
local visitWorldRemote = remotes:WaitForChild("VisitWorldCastle", 10)
local villageHud = playerGui:WaitForChild("KingshotHUD")
local villageModal = villageHud:WaitForChild("ModalFullscreenBackdrop")
local visitBanner = villageHud:WaitForChild("VisitModeBanner")

local ORIGIN = Vector3.new(DATA.originX, 0, 0)
local PITCH_FROM_VERTICAL = math.rad(38)
local FOV = 46
local MIN_DIST, MAX_DIST, START_DIST = 110, 300, 205

local isOpen = false
local cityLevel = 1
local builtTier = 1
local cityLabel = nil
local syncTroops = { archer = 0, shield = 0, knight = 0 }
local syncWallTier = 1
local syncMaxBuilders = 2
local syncPlots = {}
local target = Vector3.new(0, 0, 0)
local goal = Vector3.new(0, 0, 0)
local dist, goalDist = START_DIST, START_DIST

syncState.OnClientEvent:Connect(function(plots, troops, wallTier, maxBuilders)
	if typeof(plots) == "table" then syncPlots = plots end
	if typeof(troops) == "table" then syncTroops = troops end
	if typeof(wallTier) == "number" then syncWallTier = math.clamp(wallTier, 1, 5) end
	if typeof(maxBuilders) == "number" then syncMaxBuilders = math.max(1, maxBuilders) end
	local keep = plots and plots.centro
	if keep and keep.level then
		cityLevel = math.max(1, keep.level)
		if cityLabel then cityLabel.Text = tostring(cityLevel) end
	end
end)

-- Cinco versões do reino no mapa, uma a cada 5 níveis do Castelo
local function cityTier()
	return math.clamp(math.floor(cityLevel / 5) + 1, 1, 5)
end

-- ---------------------------------------------------------------- Peças

local function makePart(row, parent, offset)
	local shape = row[8]
	local part
	if shape == 1 then
		part = Instance.new("WedgePart")
	elseif shape == 4 then
		part = Instance.new("CornerWedgePart")
	else
		part = Instance.new("Part")
		if shape == 2 then
			part.Shape = Enum.PartType.Cylinder
		elseif shape == 3 then
			part.Shape = Enum.PartType.Ball
		end
	end
	part.Anchored = true
	part.CanCollide = false
	part.CanTouch = false
	part.CanQuery = false
	part.Material = row[11] == 1 and Enum.Material.Neon or Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Size = Vector3.new(row[1], row[2], row[3])
	local color = DATA.palette[row[7]]
	part.Color = Color3.new(color[1], color[2], color[3])
	local frame = CFrame.new(offset + Vector3.new(row[4], row[5], row[6]))
	if row[9] ~= 0 then frame = frame * CFrame.Angles(0, row[9], 0) end
	if row[10] ~= 0 then frame = frame * CFrame.Angles(0, 0, row[10]) end
	part.CFrame = frame
	-- Sombra só no que tem volume: pedrinhas, capim e chão ficam sem
	part.CastShadow = math.max(row[1], row[2], row[3]) > 3 and row[2] > 0.9
	if row[11] == 2 then
		part.Name = "Janela"
		part:SetAttribute("CorDia", part.Color)
	end
	part.Parent = parent
	return part
end

-- (em blocos "do" por causa do limite de 200 variáveis locais do Luau)
local getPrefab
do
local prefabModels = {}
getPrefab = function(key)
	local model = prefabModels[key]
	if model then return model end
	model = Instance.new("Model")
	model.Name = key
	for _, row in ipairs(DATA.prefabs[key]) do
		local part = makePart(row, model, Vector3.zero)
		-- A mancha das matas é chão: mesma correção de verde das outras manchas
		if string.sub(key, 1, 6) == "mancha" then
			local c = part.Color
			part.Color = Color3.new(c.R, c.G * 0.95, math.min(1, c.B + 0.11))
		end
	end
	model.WorldPivot = CFrame.new()
	prefabModels[key] = model
	return model
end
end

local function spawnModel(key, x, z, yaw, scale, parent)
	local model = getPrefab(key):Clone()
	if scale ~= 1 then model:ScaleTo(scale) end
	model:PivotTo(CFrame.new(ORIGIN + Vector3.new(x, 0, z)) * CFrame.Angles(0, yaw, 0))
	model.Parent = parent
	return model
end

-- ---------------------------------------------------------------- Mundo

local worldFolder, scenery, placeRoot, details
local mistParts = {}
local placesByChunk = {}
for index, place in ipairs(DATA.places) do
	placesByChunk[place.chunk] = placesByChunk[place.chunk] or {}
	table.insert(placesByChunk[place.chunk], index)
end

-- O meu Castelo fica na minha vaga, o mesmo ponto em que os outros me veem
local Casa = { pos = Vector3.zero, vaga = nil }
do
	local function chunkOf(x, z)
		return math.floor(x / DATA.chunk) .. "_" .. math.floor(z / DATA.chunk)
	end

	function Casa.distance(place)
		return (Vector3.new(place.x, 0, place.z) - Casa.pos).Magnitude
	end

	-- Devolve os blocos a redesenhar quando a minha vaga muda
	function Casa.sync()
		local id = player:GetAttribute("MundoLugar")
		local spot = nil
		for _, place in ipairs(DATA.places) do
			if place.vaga and place.id == id then spot = place end
		end
		-- Sem vaga (ainda carregando): o centro
		local mine = spot and spot.id or "vaga-1"
		if Casa.vaga == mine then return nil end
		Casa.vaga = mine
		local changed = {}
		for _, place in ipairs(DATA.places) do
			if place.vaga and (place.oculto or place.id == mine) then
				place.oculto = place.id == mine
				changed[place.chunk] = true
				if place.oculto then
					place.kind, place.dono, place.level, place.name = "vaga", nil, 1, DATA.info.vaga.name
					Casa.pos = Vector3.new(place.x, 0, place.z)
				end
			end
		end
		local city = DATA.places[1]
		local old = placesByChunk[city.chunk]
		table.remove(old, table.find(old, 1))
		changed[city.chunk] = true
		city.x, city.z = Casa.pos.X, Casa.pos.Z
		city.chunk = chunkOf(city.x, city.z)
		placesByChunk[city.chunk] = placesByChunk[city.chunk] or {}
		table.insert(placesByChunk[city.chunk], 1)
		changed[city.chunk] = true
		return changed
	end
end
Casa.sync()


local function makeOutline(parent)
	local outline = Instance.new("Highlight")
	outline.Name = "ContornoDesenho"
	outline.DepthMode = Enum.HighlightDepthMode.Occluded
	outline.FillTransparency = 1
	outline.OutlineColor = Color3.fromRGB(48, 36, 30)
	outline.OutlineTransparency = 0.15
	outline.Parent = parent
end

-- O Roblox não aceita shader: a névoa da borda são camadas transparentes em anel,
-- cada vez mais altas e fechadas para fora, e bolas de névoa que quebram a linha reta
local buildMist, paintMist
do
local MIST_REACH = DATA.mistFull + 930
-- Uma peça do Roblox vai até 2048 studs: faixas maiores são divididas
local MAX_PART = 2000

local function mistPart(parent, position, size, transparency, shape)
	local nx, nz = math.ceil(size.X / MAX_PART), math.ceil(size.Z / MAX_PART)
	local piece = Vector3.new(size.X / nx, size.Y, size.Z / nz)
	for i = 1, nx do
		for j = 1, nz do
			local part = Instance.new("Part")
			part.Anchored = true
			part.CanCollide = false
			part.CanTouch = false
			part.CanQuery = false
			part.CastShadow = false
			part.Material = Enum.Material.SmoothPlastic
			if shape then part.Shape = shape end
			part.Size = piece
			part.Position = ORIGIN + position
				+ Vector3.new((i - (nx + 1) / 2) * piece.X, 0, (j - (nz + 1) / 2) * piece.Z)
			part.Transparency = transparency
			part.Parent = parent
			table.insert(mistParts, part)
		end
	end
end

buildMist = function(parent)
	local start, full = DATA.mistStart, DATA.mistFull
	-- {distância do centro, altura, transparência}
	local layers = {
		{ start, 4, 0.82 },
		{ start + (full - start) * 0.25, 14, 0.74 },
		{ start + (full - start) * 0.5, 28, 0.62 },
		{ start + (full - start) * 0.75, 42, 0.45 },
		{ full, 56, 0 },
	}
	for _, layer in ipairs(layers) do
		local inner, height, transparency = layer[1], layer[2], layer[3]
		local band = MIST_REACH - inner
		local mid = inner + band / 2
		for _, side in ipairs({ -1, 1 }) do
			-- Faixas de cima e de baixo pegam os cantos; as dos lados preenchem o meio
			for _, half in ipairs({ -1, 1 }) do
				mistPart(parent, Vector3.new(half * MIST_REACH / 2, height, side * mid),
					Vector3.new(MIST_REACH, 0.2, band), transparency)
			end
			mistPart(parent, Vector3.new(side * mid, height, 0), Vector3.new(band, 0.2, inner * 2), transparency)
		end
	end
	local random = Random.new(7)
	for along = -start, start, 46 do
		for _, spot in ipairs({
			Vector3.new(along, 0, -start), Vector3.new(along, 0, start),
			Vector3.new(-start, 0, along), Vector3.new(start, 0, along),
		}) do
			local size = random:NextNumber(46, 84)
			local jitter = Vector3.new(random:NextNumber(-22, 22), random:NextNumber(-12, 2), random:NextNumber(-22, 22))
			mistPart(parent, spot + jitter, Vector3.new(size, size, size), 0.8, Enum.PartType.Ball)
		end
	end
end

local mistTint = nil
paintMist = function()
	-- Clara de dia, azul escura de noite, para nunca brilhar no escuro
	local hour = Lighting.ClockTime
	local night = hour < 6.2 or hour > 18.2
	local color = night and Color3.fromRGB(126, 138, 168) or Color3.fromRGB(228, 230, 230)
	if color == mistTint then return end
	mistTint = color
	for _, part in ipairs(mistParts) do
		part.Color = color
	end
end
end

-- A correção de cor do Roblox apaga o azul do gramado e o deixa mais claro que na web.
-- Só o chão verde é compensado aqui; os dados continuam com as mesmas cores da web.
local function makeGroundPart(row, parent)
	local part = makePart(row, parent, ORIGIN)
	part.CastShadow = false
	local c = part.Color
	if c.G > c.R and c.G > c.B then
		part.Color = Color3.new(c.R, c.G * 0.95, math.min(1, c.B + 0.11))
	end
end

local groundFolder
local loadedGround = {}

local function ensureWorld()
	if worldFolder then return end
	worldFolder = Instance.new("Folder")
	worldFolder.Name = "KingshotMundo"
	local ground = Instance.new("Folder")
	ground.Name = "Chao"
	ground.Parent = worldFolder
	groundFolder = ground
	for _, row in ipairs(DATA.baseGround) do
		makeGroundPart(row, ground)
	end
	scenery = Instance.new("Model")
	scenery.Name = "Cenario"
	scenery.Parent = worldFolder
	makeOutline(scenery)
	details = Instance.new("Folder")
	details.Name = "Detalhes"
	details.Parent = worldFolder
	placeRoot = Instance.new("Model")
	placeRoot.Name = "Lugares"
	placeRoot.Parent = worldFolder
	makeOutline(placeRoot)
	local mist = Instance.new("Folder")
	mist.Name = "Neblina"
	mist.Parent = worldFolder
	buildMist(mist)
	paintMist()
end

local botLabels = {}
local function rgbOf(t) return Color3.fromRGB(t[1], t[2], t[3]) end
local function relStyleOf(rel) return CASTLE_INTEL.relations[rel] or CASTLE_INTEL.relations.neutral end

local function addBillboard(folder, place)
	local anchor = Instance.new("Part")
	anchor.Name = "Placa"
	anchor.Anchored = true
	anchor.CanCollide = false
	anchor.CanQuery = false
	anchor.CanTouch = false
	anchor.Transparency = 1
	anchor.Size = Vector3.new(0.2, 0.2, 0.2)
	local height = place.kind == "cidade" and DATA.cityLabel[cityTier()] or place.label
	anchor.Position = ORIGIN + Vector3.new(place.x, height, place.z)
	anchor.Parent = folder

	local isCity = place.kind == "cidade"
	local isBot = place.kind == "bot"
	local other = isBot and place.dono and Players:GetPlayerByUserId(place.dono) or nil
	local info = isBot and CASTLE_INTEL.bots[place.id] or nil
	local botName = other and other.DisplayName or info and info.governor or place.name or "Reino"
	local tagW = isBot and math.max(66, #botName * 7 + 14) or 0
	local isFree = place.kind == "vaga"
	local board = Instance.new("BillboardGui")
	board.Size = UDim2.fromOffset(isCity and 112 or isBot and (26 + tagW) or isFree and 44 or 24, 22)
	board.AlwaysOnTop = true
	board.MaxDistance = 900
	board.LightInfluence = 0
	board.Parent = anchor

	-- A cor certa chega em paintBotLabels
	local st = isBot and relStyleOf("neutral") or nil
	local badge = Instance.new("TextLabel")
	badge.Size = UDim2.fromOffset(22, 22)
	badge.BackgroundColor3 = st and rgbOf(st.badgeBg) or Color3.fromRGB(59, 49, 36)
	badge.BorderSizePixel = 0
	badge.TextColor3 = Color3.fromRGB(251, 248, 239)
	badge.Font = Enum.Font.GothamBlack
	badge.TextSize = 12
	badge.Text = tostring(isCity and cityLevel or place.level)
	if isFree then
		badge.Size = UDim2.fromOffset(44, 20)
		badge.Text = "Livre"
	end
	badge.Parent = board
	Instance.new("UICorner", badge).CornerRadius = UDim.new(1, 0)

	if isCity then
		cityLabel = badge
		local title = Instance.new("TextLabel")
		title.Position = UDim2.fromOffset(26, 1)
		title.Size = UDim2.fromOffset(86, 20)
		title.BackgroundColor3 = Color3.fromRGB(43, 60, 80)
		title.BorderSizePixel = 0
		title.TextColor3 = Color3.fromRGB(201, 240, 168)
		title.Font = Enum.Font.GothamBlack
		title.TextSize = 11
		title.Text = "Seu reino"
		title.Parent = board
		Instance.new("UICorner", title).CornerRadius = UDim.new(0, 6)
	elseif isBot then
		local tag = Instance.new("TextLabel")
		tag.Position = UDim2.fromOffset(26, 2)
		tag.Size = UDim2.fromOffset(tagW, 18)
		tag.BackgroundColor3 = rgbOf(st.tagBg)
		tag.BorderSizePixel = 0
		tag.TextColor3 = rgbOf(st.text)
		tag.Font = Enum.Font.GothamBlack
		tag.TextSize = 11
		tag.Text = botName
		tag.Parent = board
		Instance.new("UICorner", tag).CornerRadius = UDim.new(0, 6)
		local tagStroke = Instance.new("UIStroke")
		tagStroke.Color = rgbOf(st.border)
		tagStroke.Thickness = 1
		tagStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		tagStroke.Parent = tag
		botLabels[place.id] = { badge = badge, tag = tag, stroke = tagStroke }
	end
end

local loaded = {}
local nightOn = false

local function paintWindows(root, on)
	for _, item in ipairs(root:GetDescendants()) do
		if item:IsA("BasePart") and item.Name == "Janela" then
			item.Material = on and Enum.Material.Neon or Enum.Material.SmoothPlastic
			item.Color = on and Color3.fromRGB(255, 196, 94) or item:GetAttribute("CorDia")
		end
	end
end

local redrawPlaces, streamGround, streamChunks
do
local function spawnScenery(index, x, z, yaw, scale, props, small)
	local prefab = DATA.prefabKeys[index]
	if isTouch and DATA.touchSkip[prefab] then return end
	local model = spawnModel(prefab, x, z, yaw, scale, DATA.miudezas[prefab] and small or props)
	if DATA.miudezas[prefab] then
		for _, part in ipairs(model:GetChildren()) do
			if part:IsA("BasePart") then part.CastShadow = false end
		end
	end
end

-- Montanhas do bloco e o bloco pronto da região, girado, sem o que fica de fora
-- (a mesma conta de expandBlock em worldMapSpec.ts)
local function buildScenery(key)
	local props = Instance.new("Model")
	props.Name = key
	local small = Instance.new("Folder")
	small.Name = key
	local flat = DATA.chunks[key]
	if flat then
		for i = 1, #flat, 5 do
			spawnScenery(flat[i], flat[i + 1], flat[i + 2], flat[i + 3], flat[i + 4], props, small)
		end
	end
	local block = DATA.chunks["b" .. key]
	if block then
		local tile, turn = DATA.chunks["t" .. block[1]], block[2]
		local skip = {}
		for i = 3, #block do skip[block[i]] = true end
		local cx, cz = string.match(key, "^(%-?%d+)_(%-?%d+)$")
		local ox, oz = (tonumber(cx) + 0.5) * DATA.chunk, (tonumber(cz) + 0.5) * DATA.chunk
		local bases = DATA.basesNoBloco[key]
		for i = 1, #tile, 5 do
			if not skip[(i + 4) / 5] then
				local x, z, yaw = tile[i + 1], tile[i + 2], tile[i + 3]
				-- turn de 4 a 7: o bloco também é espelhado (mesma conta de expandBlock na web)
				if turn >= 4 then x, yaw = -x, -yaw end
				for _ = 1, turn % 4 do x, z = z, -x end
				x, z = ox + x, oz + z
				-- Nada de mato em cima de uma base (mesmas folgas de clearAroundBases na web)
				local coberto = false
				if bases then
					local model = DATA.prefabKeys[tile[i]]
					local raio = string.sub(model, 1, 6) == "mancha" and 31
						or string.sub(model, 1, 8) == "pinheiro" and 5
						or model == "pedrao" and 7
						or model == "tronco" and 4
						or 2
					raio += DATA.limpaBase
					for _, base in ipairs(bases) do
						if (x - base[1]) ^ 2 + (z - base[2]) ^ 2 < raio * raio then coberto = true end
					end
				end
				if not coberto then
					spawnScenery(tile[i], x, z, yaw + (turn % 4) * math.pi / 2, tile[i + 4], props, small)
				end
			end
		end
	end
	return props, small
end

local function buildPlaces(key)
	local places = Instance.new("Model")
	places.Name = key
	for _, index in ipairs(placesByChunk[key] or {}) do
		local place = DATA.places[index]
		if not place.oculto then
			local modelKey = place.model or place.kind
			if modelKey == "cidade" then
				builtTier = cityTier()
				modelKey = "cidade" .. builtTier
			elseif place.dono then
				modelKey = "cidade" .. math.clamp(math.floor(place.level / 5) + 1, 1, 5)
			elseif place.vaga then
				modelKey = "lote"
			end
			spawnModel(modelKey, place.x, place.z, place.yaw, place.scale, places)
			addBillboard(places, place)
		end
	end
	if nightOn then paintWindows(places, true) end
	return places
end

local function dropPlaces(key, model)
	if DATA.places[1].chunk == key then cityLabel = nil end
	for _, index in ipairs(placesByChunk[key] or {}) do
		local place = DATA.places[index]
		if place then botLabels[place.id] = nil end
	end
	model:Destroy()
end

-- O que não muda (árvores, pedras, montanhas) fica guardado ao sair da tela e volta pronto.
-- Aparelhos de toque guardam menos blocos, para não gastar memória.
local KEEP_LIMIT = isTouch and 12 or 40
local kept, keptOrder = {}, {}

local function loadChunk(key)
	local saved = kept[key]
	local props, small
	if saved then
		props, small = saved[1], saved[2]
		kept[key] = nil
		table.remove(keptOrder, table.find(keptOrder, key))
	else
		props, small = buildScenery(key)
	end
	local places = buildPlaces(key)
	props.Parent = scenery
	places.Parent = placeRoot
	small.Parent = details
	loaded[key] = { props, places, small }
end

local function unloadChunk(key)
	local pair = loaded[key]
	if not pair then return end
	dropPlaces(key, pair[2])
	pair[1].Parent = nil
	pair[3].Parent = nil
	kept[key] = { pair[1], pair[3] }
	table.insert(keptOrder, key)
	while #keptOrder > KEEP_LIMIT do
		local oldest = table.remove(keptOrder, 1)
		kept[oldest][1]:Destroy()
		kept[oldest][2]:Destroy()
		kept[oldest] = nil
	end
	loaded[key] = nil
end

-- Só os reinos e lugares mudam (jogador que entra ou sai, Castelo que sobe): o resto fica
redrawPlaces = function(key)
	local pair = loaded[key]
	if not pair then return end
	dropPlaces(key, pair[2])
	pair[2] = buildPlaces(key)
	pair[2].Parent = placeRoot
end

-- As manchas do chão têm o próprio carregamento, com mais folga: um disco grande
-- aparece antes de o centro dele entrar na tela
local GROUND_MARGIN = 170

-- Retângulo de blocos que a câmera enxerga (ela olha para -Z)
local function visibleRange(margin)
	local cam = Workspace.CurrentCamera
	local aspect = cam and cam.ViewportSize.X / math.max(1, cam.ViewportSize.Y) or 1.8
	local halfW = dist * 0.65 * aspect + margin
	local size = DATA.chunk
	return math.floor((target.X - halfW) / size), math.floor((target.X + halfW) / size),
		math.floor((target.Z - dist * 0.9 - margin) / size), math.floor((target.Z + dist * 0.55 + margin) / size)
end

streamGround = function(budget)
	local x0, x1, z0, z1 = visibleRange(GROUND_MARGIN)
	local made = 0
	for cx = x0, x1 do
		for cz = z0, z1 do
			local key = cx .. "_" .. cz
			local rows = DATA.groundChunks[key]
			if rows and not loadedGround[key] and made < budget then
				local folder = Instance.new("Folder")
				folder.Name = key
				for _, row in ipairs(rows) do
					makeGroundPart(row, folder)
				end
				folder.Parent = groundFolder
				loadedGround[key] = { folder, cx, cz }
				made += 1
			end
		end
	end
	local ux0, ux1, uz0, uz1 = visibleRange(GROUND_MARGIN + DATA.chunk)
	for key, entry in pairs(loadedGround) do
		local cx, cz = entry[2], entry[3]
		if cx < ux0 or cx > ux1 or cz < uz0 or cz > uz1 then
			entry[1]:Destroy()
			loadedGround[key] = nil
		end
	end
end

streamChunks = function(budget)
	local x0, x1, z0, z1 = visibleRange(50)
	local wanted = {}
	local centerX, centerZ = target.X / DATA.chunk - 0.5, target.Z / DATA.chunk - 0.5
	for cx = x0, x1 do
		for cz = z0, z1 do
			local key = cx .. "_" .. cz
			if not loaded[key] and (DATA.chunks[key] or DATA.chunks["b" .. key] or placesByChunk[key]) then
				table.insert(wanted, { key = key, d = (cx - centerX) ^ 2 + (cz - centerZ) ^ 2 })
			end
		end
	end
	table.sort(wanted, function(a, b) return a.d < b.d end)
	for i = 1, math.min(budget, #wanted) do
		loadChunk(wanted[i].key)
	end
	-- Descarrega só o que saiu com folga, para não ficar criando e apagando na borda
	local ux0, ux1, uz0, uz1 = visibleRange(50 + DATA.chunk)
	local drop = {}
	for key in pairs(loaded) do
		local cx, cz = string.match(key, "^(%-?%d+)_(%-?%d+)$")
		cx, cz = tonumber(cx), tonumber(cz)
		if cx < ux0 or cx > ux1 or cz < uz0 or cz > uz1 then
			table.insert(drop, key)
		end
	end
	for _, key in ipairs(drop) do unloadChunk(key) end
end
end

-- ---------------------------------------------------------------- Interface

local function corner(obj, radius)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, radius or 9)
	c.Parent = obj
end

local function border(obj)
	local s = Instance.new("UIStroke")
	s.Color = Color3.fromRGB(61, 52, 40)
	s.Thickness = 2
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Parent = obj
end

local gui = Instance.new("ScreenGui")
gui.Name = "KingshotMundoGui"
gui.ResetOnSpawn = false
gui.DisplayOrder = 5
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
gui.Parent = playerGui

local function makeButton(text, position, anchor, size, color)
	local btn = Instance.new("TextButton")
	btn.AnchorPoint = anchor
	btn.Position = position
	btn.Size = size
	btn.BackgroundColor3 = color
	btn.BorderSizePixel = 0
	btn.TextColor3 = Color3.fromRGB(44, 35, 24)
	btn.Font = Enum.Font.GothamBlack
	btn.TextSize = 15
	btn.Text = text
	btn.Parent = gui
	corner(btn)
	border(btn)
	return btn
end

local TAN = Color3.fromRGB(214, 201, 165)
local PARCHMENT = Color3.fromRGB(242, 237, 224)
local openBtn = makeButton("Mundo", UDim2.new(1, -12, 1, -12), Vector2.new(1, 1), UDim2.fromOffset(112, 52), TAN)
local exitBtn = makeButton("Castelo", UDim2.new(1, -12, 1, -12), Vector2.new(1, 1), UDim2.fromOffset(112, 52), TAN)
local homeBtn = makeButton("Meu reino", UDim2.new(0, 12, 1, -12), Vector2.new(0, 1), UDim2.fromOffset(108, 40), PARCHMENT)
homeBtn.TextSize = 12

local coords = Instance.new("TextLabel")
coords.AnchorPoint = Vector2.new(0.5, 1)
coords.Position = UDim2.new(0.5, 0, 1, -12)
coords.Size = UDim2.fromOffset(250, 28)
coords.BackgroundColor3 = Color3.fromRGB(59, 49, 36)
coords.BackgroundTransparency = 0.08
coords.BorderSizePixel = 0
coords.TextColor3 = Color3.fromRGB(251, 248, 239)
coords.Font = Enum.Font.GothamBold
coords.TextSize = 12
coords.Parent = gui
corner(coords, 14)

local card = Instance.new("Frame")
card.AnchorPoint = Vector2.new(1, 0)
card.Position = UDim2.new(1, -12, 0, 12)
card.Size = UDim2.fromOffset(234, 118)
card.BackgroundColor3 = PARCHMENT
card.BorderSizePixel = 0
card.Visible = false
card.Active = true
card.Parent = gui
corner(card, 11)
border(card)

local function cardText(y, height, size, font)
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Position = UDim2.fromOffset(12, y)
	label.Size = UDim2.new(1, -48, 0, height)
	label.TextColor3 = Color3.fromRGB(58, 49, 36)
	label.Font = font
	label.TextSize = size
	label.TextWrapped = true
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.TextYAlignment = Enum.TextYAlignment.Top
	label.Parent = card
	return label
end

local cardTitle = cardText(8, 34, 13, Enum.Font.GothamBlack)
local cardMeta = cardText(44, 16, 11, Enum.Font.GothamBold)
local cardAbout = cardText(62, 50, 11, Enum.Font.GothamMedium)
cardAbout.Size = UDim2.new(1, -24, 0, 50)

local closeBtn = Instance.new("TextButton")
closeBtn.AnchorPoint = Vector2.new(1, 0)
closeBtn.Position = UDim2.new(1, -6, 0, 6)
closeBtn.Size = UDim2.fromOffset(30, 30)
closeBtn.BackgroundColor3 = TAN
closeBtn.BorderSizePixel = 0
closeBtn.Font = Enum.Font.GothamBlack
closeBtn.TextSize = 14
closeBtn.TextColor3 = Color3.fromRGB(44, 35, 24)
closeBtn.Text = "X"
closeBtn.Parent = card
corner(closeBtn, 6)

local gatherBtn = Instance.new("TextButton")
gatherBtn.Position = UDim2.fromOffset(12, 118)
gatherBtn.Size = UDim2.new(1, -24, 0, 36)
gatherBtn.BorderSizePixel = 0
gatherBtn.Font = Enum.Font.GothamBlack
gatherBtn.TextSize = 13
gatherBtn.Visible = false
gatherBtn.Parent = card
corner(gatherBtn, 8)
border(gatherBtn)

local selectedPlace = nil
-- Criados mais abaixo; declarados aqui para refreshButtons enxergar
local resources, toast, castleCard, castleModal, refreshCastleCard, hideCastleUI, closeWorld, modalActionCb
local entrarNoMundo, sairDoMundo

local function refreshButtons()
	openBtn.Visible = not isOpen and not villageModal.Visible and not visitBanner.Visible
	exitBtn.Visible = isOpen
	homeBtn.Visible = isOpen
	coords.Visible = isOpen
	if resources then resources.Visible = isOpen end
	if not isOpen then
		card.Visible = false
		if hideCastleUI then hideCastleUI() end
		if toast then toast.Visible = false end
	end
end
villageModal:GetPropertyChangedSignal("Visible"):Connect(refreshButtons)
visitBanner:GetPropertyChangedSignal("Visible"):Connect(refreshButtons)
refreshButtons()

-- ---------------------------------------------------------------- Câmera

local function clampGoal(x, z)
	local limit = DATA.cameraLimit
	return Vector3.new(math.clamp(x, -limit, limit), 0, math.clamp(z, -limit, limit))
end

-- Mesma conta de getRegion (worldMapSpec.ts)
local function regionAt(x, z)
	local wx = x + math.sin(z / 590 + 1.7) * 240 + math.sin(z / 233 + x / 517) * 130 + math.sin(z / 89 - x / 151) * 55
	local wz = z + math.sin(x / 570 + 0.4) * 260 + math.sin(x / 247 - z / 463) * 120 + math.sin(x / 97 + z / 139) * 55
	if math.sqrt(wx * wx + wz * wz) < 620 then return DATA.regions.campo end
	local rx = wx * 0.94 - wz * 0.34
	local rz = wx * 0.34 + wz * 0.94
	if math.abs(rz) >= math.abs(rx) then
		return rz < 0 and DATA.regions.serra or DATA.regions.chapada
	end
	return rx < 0 and DATA.regions.mata or DATA.regions.cerrado
end

-- ---------------------------------------------------------------- Coleta

local coletaRemote = nil
task.spawn(function()
	coletaRemote = remotes:WaitForChild("ColetaPedido", 60)
end)

local placeById = {}
for _, place in ipairs(DATA.places) do
	placeById[place.id] = place
end

local coleta = { marches = {}, rest = {}, rivals = {} }
local function readColeta()
	local raw = player:GetAttribute("Coleta")
	if not raw then return end
	local ok, value = pcall(HttpService.JSONDecode, HttpService, raw)
	if ok and typeof(value) == "table" then
		coleta = { marches = value.marches or {}, rest = value.rest or {}, rivals = value.rivals or {} }
	end
end
player:GetAttributeChangedSignal("Coleta"):Connect(readColeta)
readColeta()

local function teamLimit()
	local list = DATA.coleta.equipes
	return list[math.clamp(cityLevel, 1, #list)]
end

local function clockText(seconds)
	local total = math.max(0, math.ceil(seconds))
	return string.format("%d:%02d", math.floor(total / 60), total % 60)
end

local function phaseText(march, time)
	local attack = march.kind == "bot"
	if time < march.arriveAt then return attack and "Marchando" or "Indo" end
	if time < march.leaveAt then return attack and "Atacando" or "Coletando" end
	return "Voltando"
end

local function marchAt(placeId)
	for _, march in ipairs(coleta.marches) do
		if march.placeId == placeId then return march end
	end
	return nil
end

-- Força, saque e tempo de uma base Bot (os mesmos números que o servidor usa)
local function attackText(place)
	local rules, travel = DATA.ataque, DATA.coleta
	local way = math.floor(travel.viagemBase + Casa.distance(place) / travel.velocidade + 0.5)
	local total = way * 2 + rules.base + place.level * rules.porNivelSegundos
	return string.format("Força deles %d · sua %d\\nSaque: %d Ouro e %d Comida · %s",
		rules.forca[place.level], player:GetAttribute("ForcaTropas") or 0,
		rules.ouro * place.level, rules.comida * place.level, clockText(total))
end

local function refreshCard()
	local place = selectedPlace
	if castleCard and castleCard.Visible and place and (place.kind == "cidade" or place.kind == "bot") then
		if refreshCastleCard then refreshCastleCard() end
		return
	end
	local isBot = place ~= nil and place.kind == "bot"
	if not card.Visible or not place or not (isBot or DATA.coleta.porNivel[place.kind]) then
		gatherBtn.Visible = false
		card.Size = UDim2.fromOffset(234, 118)
		return
	end
	card.Size = UDim2.fromOffset(234, 166)
	gatherBtn.Visible = true
	if isBot then cardAbout.Text = attackText(place) end
	local time = Workspace:GetServerTimeNow()
	local march = marchAt(place.id)
	local rest = (coleta.rest[place.id] or 0) - time
	local blocked = nil
	local armyOut = false
	for _, other in ipairs(coleta.marches) do
		if other.kind == "bot" then armyOut = true end
	end
	if march then
		blocked = phaseText(march, time) .. ": volta em " .. clockText(march.returnAt - time)
	elseif rest > 0 then
		blocked = (isBot and "Se recompondo: " or "Se recuperando: ") .. clockText(rest)
	elseif isBot and armyOut then
		blocked = "Exército em outro ataque"
	elseif #coleta.marches >= teamLimit() then
		blocked = "Todas as equipes estão fora"
	elseif isBot and (player:GetAttribute("ForcaTropas") or 0) < DATA.ataque.forca[place.level] then
		blocked = "Treine mais tropas"
	end
	gatherBtn.Text = blocked or (isBot and "Atacar" or "Enviar equipe")
	gatherBtn.Active = blocked == nil
	gatherBtn.AutoButtonColor = blocked == nil
	local ready = isBot and Color3.fromRGB(216, 87, 74) or Color3.fromRGB(143, 191, 79)
	gatherBtn.BackgroundColor3 = blocked and Color3.fromRGB(216, 210, 194) or ready
	gatherBtn.TextColor3 = blocked and Color3.fromRGB(107, 99, 84) or Color3.fromRGB(34, 48, 26)
end

gatherBtn.MouseButton1Click:Connect(function()
	if coletaRemote and selectedPlace and gatherBtn.Active then
		coletaRemote:FireServer(selectedPlace.id)
	end
end)

-- ---------------------------------------------------------------- Cartão de Castelo sincronizado (Web + Roblox)

local castleFavorites = {}
local castleLikes = {}

-- ---------------------------------------------------------------- Bases dos jogadores do servidor
-- Cada jogador do servidor tem a sua vaga no mapa, a mesma para todos verem; quando sai,
-- a vaga volta a ser um lote livre.
local Vizinho = {}
do
	local friends = {}

	function Vizinho.owner(place)
		if not place or not place.vaga or place.oculto then return nil end
		for _, other in ipairs(Players:GetPlayers()) do
			if other ~= player and other:GetAttribute("MundoLugar") == place.id then return other end
		end
		return nil
	end

	function Vizinho.isFriend(other)
		local id = other.UserId
		if friends[id] == nil then
			friends[id] = false
			task.spawn(function()
				local ok, result = pcall(player.IsFriendsWith, player, id)
				if ok then friends[id] = result == true end
			end)
		end
		return friends[id]
	end

	function Vizinho.key(place)
		local other = Vizinho.owner(place)
		return other and ("u:" .. tostring(other.UserId)) or place.id
	end

	-- Força para vencer: a de um Bot do mesmo nível ou a do exército do dono, a maior
	function Vizinho.needed(place)
		local other = Vizinho.owner(place)
		local bot = DATA.ataque.forca[place.level]
		return other and math.max(bot, other:GetAttribute("ForcaTropas") or 0) or bot
	end

	function Vizinho.loot(place)
		local rules = DATA.ataque
		local gold, food = rules.ouro * place.level, rules.comida * place.level
		local other = Vizinho.owner(place)
		if not other then return gold, food end
		local stats = other:FindFirstChild("leaderstats")
		local o = stats and stats:FindFirstChild("Ouro")
		local f = stats and stats:FindFirstChild("Comida")
		return math.min(gold, math.floor((o and o.Value or 0) * rules.fatia)),
			math.min(food, math.floor((f and f.Value or 0) * rules.fatia))
	end

	function Vizinho.info(place)
		local other = Vizinho.owner(place)
		if not other then return CASTLE_INTEL.bots[place.id] end
		local tag = other:GetAttribute("AliancaTag") or ""
		return {
			governor = other.DisplayName,
			id = tostring(other.UserId),
			tag = tag,
			alliance = tag ~= "" and ("[" .. tag .. "] " .. tostring(other:GetAttribute("AliancaNome") or "")) or "Nenhuma",
			power = Vizinho.needed(place),
			kills = 0,
			likes = 0,
			jogador = other,
		}
	end

	-- Por que não dá para atacar este jogador agora (nil = pode)
	function Vizinho.protected(place)
		local other = Vizinho.owner(place)
		if not other then return nil end
		if (other:GetAttribute("CasteloNivel") or 1) < DATA.ataque.iniciante then return "Iniciante protegido" end
		local left = (other:GetAttribute("EscudoAte") or 0) - Workspace:GetServerTimeNow()
		if left > 0 then
			return string.format("Protegido: %dh%02d", math.floor(left / 3600), math.floor(left % 3600 / 60))
		end
		return nil
	end

	-- Troca lote por jogador (e volta) nos dados do mapa; devolve os blocos a redesenhar
	function Vizinho.sync()
		local changed = {}
		for _, place in ipairs(DATA.places) do
			if place.vaga then
				local other = Vizinho.owner(place)
				local level = 1
				local name = DATA.info.vaga.name
				local dono = nil
				if other then
					dono = other.UserId
					level = math.clamp(other:GetAttribute("CasteloNivel") or 1, 1, 25)
					name = "Reino de " .. other.DisplayName
				end
				if place.dono ~= dono or place.level ~= level then
					place.kind = dono and "bot" or "vaga"
					place.dono, place.level, place.name = dono, level, name
					changed[place.chunk] = true
				end
			end
		end
		return changed
	end
end

-- A relação sai sozinha, na mesma ordem da web: aliança, ataque (24 h), amigo, neutro
local function liveRelationOf(place)
	if place.kind ~= "bot" then return "ally" end
	local other = Vizinho.owner(place)
	local info = Vizinho.info(place)
	local tag = player:GetAttribute("AliancaTag")
	if info and typeof(tag) == "string" and tag ~= "" and info.tag == tag then return "ally" end
	local march = marchAt(place.id)
	local fighting = march ~= nil and march.alvo == (other and other.UserId or nil)
	if fighting or (coleta.rivals[Vizinho.key(place)] or 0) > Workspace:GetServerTimeNow() then
		return "enemy"
	end
	if other and Vizinho.isFriend(other) then return "friend" end
	return "neutral"
end

local function paintBotLabels()
	for id, ui in pairs(botLabels) do
		local place = placeById[id]
		if place and ui.tag and ui.tag.Parent then
			local st = relStyleOf(liveRelationOf(place))
			ui.badge.BackgroundColor3 = rgbOf(st.badgeBg)
			ui.tag.BackgroundColor3 = rgbOf(st.tagBg)
			ui.tag.TextColor3 = rgbOf(st.text)
			ui.stroke.Color = rgbOf(st.border)
		end
	end
end

local function showWorldNotice(text)
	toast.Text = tostring(text)
	toast.Visible = true
	task.delay(3, function()
		if toast.Text == tostring(text) then toast.Visible = false end
	end)
end

local function formatPtInt(n)
	local s = tostring(math.floor(math.max(0, tonumber(n) or 0)))
	return s:reverse():gsub("(%d%d%d)", "%1."):reverse():gsub("^%.", "")
end

local function themeNameFor(level)
	local tier = math.clamp(math.floor((tonumber(level) or 1) / 5) + 1, 1, 5)
	return CASTLE_INTEL.themes[tier] and CASTLE_INTEL.themes[tier].name or "Palha"
end

local function activeBuilderCount()
	local count = 0
	for _, st in pairs(syncPlots) do
		if typeof(st) == "table" and st.construction then count += 1 end
	end
	return count
end

do
local GEAR_COLORS = {
	[1] = { bg = Color3.fromRGB(201, 230, 199), brd = Color3.fromRGB(85, 140, 79), txt = Color3.fromRGB(36, 77, 32) },
	[2] = { bg = Color3.fromRGB(200, 224, 247), brd = Color3.fromRGB(62, 125, 184), txt = Color3.fromRGB(27, 71, 112) },
	[3] = { bg = Color3.fromRGB(224, 207, 247), brd = Color3.fromRGB(123, 78, 184), txt = Color3.fromRGB(62, 31, 107) },
	[4] = { bg = Color3.fromRGB(250, 224, 190), brd = Color3.fromRGB(204, 123, 41), txt = Color3.fromRGB(110, 61, 10) },
	[5] = { bg = Color3.fromRGB(255, 240, 179), brd = Color3.fromRGB(207, 160, 23), txt = Color3.fromRGB(105, 78, 3) },
}
local GEM_COLORS = {
	azul = Color3.fromRGB(57, 167, 223),
	verde = Color3.fromRGB(75, 193, 92),
	amarelo = Color3.fromRGB(230, 183, 49),
}

local function buildPortrait(parent, isOwn, relKey, sizePx, showHeadshot, dono)
	for _, ch in ipairs(parent:GetChildren()) do
		if ch.Name == "PortraitArt" then ch:Destroy() end
	end
	local art = Instance.new("Frame")
	art.Name = "PortraitArt"
	art.Size = UDim2.fromScale(1, 1)
	art.BorderSizePixel = 0
	art.ClipsDescendants = true
	art.Parent = parent
	corner(art, 8)
	local bgMap = {
		own = Color3.fromRGB(191, 224, 247),
		enemy = Color3.fromRGB(236, 190, 184),
		ally = Color3.fromRGB(192, 224, 242),
		friend = Color3.fromRGB(246, 232, 178),
		neutral = Color3.fromRGB(220, 214, 198),
	}
	art.BackgroundColor3 = isOwn and bgMap.own or (bgMap[relKey] or bgMap.neutral)

	if (isOwn or dono) and showHeadshot then
		local img = Instance.new("ImageLabel")
		img.Size = UDim2.fromScale(1, 1)
		img.BackgroundTransparency = 1
		img.Image = "rbxthumb://type=AvatarHeadShot&id=" .. tostring(dono or player.UserId) .. "&w=150&h=150"
		img.Parent = art
		return art
	end

	-- Stylized medieval king/governor portrait drawn with crisp UI shapes
	local sc = sizePx / 64
	local tunic = Instance.new("Frame")
	tunic.Size = UDim2.fromOffset(math.round(44 * sc), math.round(24 * sc))
	tunic.Position = UDim2.new(0.5, -math.round(22 * sc), 1, -math.round(16 * sc))
	tunic.BackgroundColor3 = isOwn and Color3.fromRGB(44, 78, 116) or (relKey == "enemy" and Color3.fromRGB(130, 48, 42) or (relKey == "friend" and Color3.fromRGB(148, 108, 22) or (relKey == "ally" and Color3.fromRGB(54, 96, 128) or Color3.fromRGB(88, 78, 62))))
	tunic.BorderSizePixel = 0
	tunic.Parent = art
	corner(tunic, math.round(10 * sc))

	local face = Instance.new("Frame")
	face.Size = UDim2.fromOffset(math.round(28 * sc), math.round(28 * sc))
	face.Position = UDim2.new(0.5, -math.round(14 * sc), 0, math.round(18 * sc))
	face.BackgroundColor3 = Color3.fromRGB(238, 192, 154)
	face.BorderSizePixel = 0
	face.Parent = art
	corner(face, math.round(9 * sc))

	local beard = Instance.new("Frame")
	beard.Size = UDim2.fromOffset(math.round(28 * sc), math.round(12 * sc))
	beard.Position = UDim2.new(0.5, -math.round(14 * sc), 0, math.round(35 * sc))
	beard.BackgroundColor3 = isOwn and Color3.fromRGB(112, 71, 44) or Color3.fromRGB(76, 62, 48)
	beard.BorderSizePixel = 0
	beard.Parent = art
	corner(beard, math.round(5 * sc))

	for _, ex in ipairs({ -5, 5 }) do
		local eye = Instance.new("Frame")
		eye.Size = UDim2.fromOffset(math.max(2, math.round(3.5 * sc)), math.max(2, math.round(3.5 * sc)))
		eye.Position = UDim2.new(0.5, math.round(ex * sc) - 1, 0, math.round(28 * sc))
		eye.BackgroundColor3 = Color3.fromRGB(36, 28, 20)
		eye.BorderSizePixel = 0
		eye.Parent = art
		corner(eye, 9)
	end

	local crown = Instance.new("Frame")
	crown.Size = UDim2.fromOffset(math.round(32 * sc), math.round(10 * sc))
	crown.Position = UDim2.new(0.5, -math.round(16 * sc), 0, math.round(11 * sc))
	crown.BackgroundColor3 = Color3.fromRGB(244, 196, 56)
	crown.BorderSizePixel = 0
	crown.Parent = art
	corner(crown, math.round(3 * sc))
	for _, px in ipairs({ -12, -2, 8 }) do
		local peak = Instance.new("Frame")
		peak.Size = UDim2.fromOffset(math.max(3, math.round(6 * sc)), math.max(4, math.round(7 * sc)))
		peak.Position = UDim2.new(0.5, math.round(px * sc), 0, math.round(6 * sc))
		peak.BackgroundColor3 = Color3.fromRGB(244, 196, 56)
		peak.BorderSizePixel = 0
		peak.Parent = art
		corner(peak, 2)
	end
	local gem = Instance.new("Frame")
	gem.Size = UDim2.fromOffset(math.max(3, math.round(5 * sc)), math.max(3, math.round(5 * sc)))
	gem.Position = UDim2.new(0.5, -math.round(2.5 * sc), 0, math.round(13.5 * sc))
	gem.BackgroundColor3 = isOwn and Color3.fromRGB(70, 163, 219) or (relKey == "enemy" and Color3.fromRGB(186, 58, 48) or Color3.fromRGB(110, 152, 62))
	gem.BorderSizePixel = 0
	gem.Parent = art
	corner(gem, 9)
	return art
end

local function makeStyledBtn(parent, text, pos, size, bg, fg, strokeColor)
	local btn = Instance.new("TextButton")
	btn.Position = pos
	btn.Size = size
	btn.BackgroundColor3 = bg
	btn.BorderSizePixel = 0
	btn.TextColor3 = fg
	btn.Font = Enum.Font.GothamBlack
	btn.TextSize = 11
	btn.TextWrapped = true
	btn.Text = text
	btn.Parent = parent
	corner(btn, 8)
	local st = Instance.new("UIStroke")
	st.Color = strokeColor
	st.Thickness = 1.5
	st.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	st.Parent = btn
	return btn
end

local TEAL = Color3.fromRGB(141, 156, 72) -- Verde-oliva nativo (ação principal)
local TEAL_DARK = Color3.fromRGB(79, 88, 39)
local SLATE = Color3.fromRGB(110, 96, 67) -- Pedra/madeira nativa (ação secundária)
local ORANGE = Color3.fromRGB(160, 65, 54) -- Terracota nativa (atacar)
local CREAM = Color3.fromRGB(242, 237, 224) -- Pergaminho nativo
local PARCH_CARD = Color3.fromRGB(250, 247, 238)
local PARCH_LINE = Color3.fromRGB(199, 186, 160)
local ESPRESSO = Color3.fromRGB(59, 49, 36)
local GOLD_BTN = Color3.fromRGB(217, 164, 46) -- Ouro nativo

castleCard = Instance.new("Frame")
castleCard.Name = "CastleInfoCard"
castleCard.AnchorPoint = Vector2.new(1, 0)
castleCard.Position = UDim2.new(1, -12, 0, 16)
castleCard.Size = UDim2.fromOffset(304, 420)
castleCard.BackgroundColor3 = CREAM
castleCard.BorderSizePixel = 0
castleCard.Visible = false
castleCard.Active = true
castleCard.Parent = gui
corner(castleCard, 12)
border(castleCard)

-- Cartão igual ao da web: cabeçalho, nome, relação, tabela, recomendações e botões
local Cartao = {}
local cCoords, cAvatarBtn, cLikeBtn, cFavBtn, cShareBtn, cCloseBtn, cName, cSub, cBtnA, cBtnB, cBtnC
do
local body = Instance.new("Frame")
body.Size = UDim2.fromScale(1, 1)
body.BackgroundTransparency = 1
body.BorderSizePixel = 0
body.Parent = castleCard
local list = Instance.new("UIListLayout")
list.SortOrder = Enum.SortOrder.LayoutOrder
list.Parent = body

local function section(order, height)
	local f = Instance.new("Frame")
	f.LayoutOrder = order
	f.Size = UDim2.new(1, 0, 0, height)
	f.BackgroundTransparency = 1
	f.BorderSizePixel = 0
	f.Parent = body
	return f
end

local function label(parent, pos, size, textSize, color, font)
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Position = pos
	l.Size = size
	l.TextSize = textSize
	l.TextColor3 = color
	l.Font = font or Enum.Font.GothamBlack
	l.Text = ""
	l.Parent = parent
	return l
end

local function outline(obj, color, thickness)
	local s = Instance.new("UIStroke")
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Color = color
	s.Thickness = thickness or 1
	s.Parent = obj
	return s
end

local function dot(parent, size, pos, color, radius)
	local f = Instance.new("Frame")
	f.Size = size
	f.Position = pos
	f.BackgroundColor3 = color
	f.BorderSizePixel = 0
	f.Parent = parent
	corner(f, radius or 12)
	return f
end

local header = section(1, 78)
header.BackgroundTransparency = 0
header.BackgroundColor3 = Color3.fromRGB(180, 166, 136)
corner(header, 12)
cCoords = label(header, UDim2.fromOffset(10, 22), UDim2.fromOffset(96, 36), 11, Color3.fromRGB(47, 39, 27))
cCoords.TextXAlignment = Enum.TextXAlignment.Left
cCoords.TextWrapped = true
cAvatarBtn = makeStyledBtn(header, "", UDim2.new(0.5, -30, 0, 10), UDim2.fromOffset(60, 60), Color3.fromRGB(241, 236, 222), ESPRESSO, ESPRESSO)
do
-- Lupa no canto do retrato: abre o Perfil do Governador
local lupa = dot(cAvatarBtn, UDim2.fromOffset(20, 20), UDim2.new(1, -21, 1, -21), ESPRESSO, 10)
lupa.ZIndex = 5
local lente = dot(lupa, UDim2.fromOffset(8, 8), UDim2.fromOffset(4, 4), ESPRESSO, 4)
lente.ZIndex = 6
outline(lente, CREAM, 1.5)
local cabo = dot(lupa, UDim2.fromOffset(6, 2), UDim2.fromOffset(11, 13), CREAM, 1)
cabo.Rotation = 45
cabo.ZIndex = 6
end
cLikeBtn = Instance.new("TextButton")
cLikeBtn.AnchorPoint = Vector2.new(1, 0)
cLikeBtn.Position = UDim2.new(1, -10, 0, 22)
cLikeBtn.Size = UDim2.fromOffset(48, 44)
cLikeBtn.BackgroundTransparency = 1
cLikeBtn.BorderSizePixel = 0
cLikeBtn.RichText = true
cLikeBtn.TextColor3 = Color3.fromRGB(47, 39, 27)
cLikeBtn.Font = Enum.Font.GothamBlack
cLikeBtn.TextSize = 11
cLikeBtn.Parent = header

local names = section(2, 44)
cName = label(names, UDim2.fromOffset(10, 8), UDim2.new(1, -20, 0, 18), 15, Color3.fromRGB(42, 33, 23))
cSub = label(names, UDim2.fromOffset(10, 27), UDim2.new(1, -20, 0, 15), 11, Color3.fromRGB(110, 96, 75), Enum.Font.GothamBold)
cSub.TextTruncate = Enum.TextTruncate.AtEnd

local relation = section(3, 26)
local badge = label(relation, UDim2.new(0.5, 0, 0, 4), UDim2.fromOffset(0, 18), 10, Color3.new(1, 1, 1))
badge.AnchorPoint = Vector2.new(0.5, 0)
badge.AutomaticSize = Enum.AutomaticSize.X
badge.BackgroundTransparency = 0
corner(badge, 6)
do
local badgePad = Instance.new("UIPadding")
badgePad.PaddingLeft = UDim.new(0, 8)
badgePad.PaddingRight = UDim.new(0, 8)
badgePad.Parent = badge
end
local badgeLine = outline(badge, Color3.new(1, 1, 1))

-- Tabela Poder / Aliança / Saque / Sua força
local rows = {}
do
local tableWrap = section(4, 0)
tableWrap.AutomaticSize = Enum.AutomaticSize.Y
local tablePad = Instance.new("UIPadding")
tablePad.PaddingTop = UDim.new(0, 8)
tablePad.Parent = tableWrap
local tbl = Instance.new("Frame")
tbl.Position = UDim2.fromOffset(12, 0)
tbl.Size = UDim2.new(1, -24, 0, 0)
tbl.AutomaticSize = Enum.AutomaticSize.Y
tbl.BackgroundColor3 = PARCH_CARD
tbl.BorderSizePixel = 0
tbl.Parent = tableWrap
corner(tbl, 9)
outline(tbl, PARCH_LINE)
local tblList = Instance.new("UIListLayout")
tblList.SortOrder = Enum.SortOrder.LayoutOrder
tblList.Parent = tbl

for i, name in ipairs({ "Poder", "Aliança", "Saque", "Sua força" }) do
	local row = Instance.new("Frame")
	row.LayoutOrder = i
	row.Size = UDim2.new(1, 0, 0, 24)
	row.BackgroundTransparency = 1
	row.Parent = tbl
	if i > 1 then
		local line = dot(row, UDim2.new(1, -16, 0, 1), UDim2.fromOffset(8, 0), Color3.fromRGB(236, 229, 213), 0)
		line.ZIndex = 2
	end
	local left = label(row, UDim2.fromOffset(10, 0), UDim2.new(0, 70, 1, 0), 12, Color3.fromRGB(107, 93, 71), Enum.Font.GothamBold)
	left.TextXAlignment = Enum.TextXAlignment.Left
	left.Text = name
	local value = label(row, UDim2.fromOffset(82, 0), UDim2.new(1, -92, 1, 0), 12, Color3.fromRGB(36, 28, 20))
	value.TextXAlignment = Enum.TextXAlignment.Right
	value.TextTruncate = Enum.TextTruncate.AtEnd
	rows[i] = { frame = row, value = value }
end
end

local titleWrap = section(5, 22)
local recTitle = label(titleWrap, UDim2.fromOffset(12, 7), UDim2.new(1, -24, 0, 12), 10, Color3.fromRGB(114, 100, 78))
recTitle.TextXAlignment = Enum.TextXAlignment.Left
recTitle.Text = "RECOMENDAÇÕES"

local TONES = {
	ok = { bg = Color3.fromRGB(234, 246, 228), line = Color3.fromRGB(143, 191, 79), text = Color3.fromRGB(40, 69, 22), icon = "✓" },
	warn = { bg = Color3.fromRGB(252, 240, 226), line = Color3.fromRGB(216, 140, 58), text = Color3.fromRGB(94, 52, 12), icon = "!" },
	info = { bg = Color3.fromRGB(230, 241, 248), line = Color3.fromRGB(78, 144, 181), text = Color3.fromRGB(26, 67, 90), icon = "i" },
	tip = { bg = Color3.fromRGB(244, 239, 225), line = Color3.fromRGB(183, 165, 130), text = Color3.fromRGB(71, 59, 41), icon = "?" },
}

local recs = {}
for i = 1, 3 do
	local holder = section(5 + i, 0)
	holder.AutomaticSize = Enum.AutomaticSize.Y
	local holderPad = Instance.new("UIPadding")
	holderPad.PaddingBottom = UDim.new(0, 6)
	holderPad.Parent = holder
	local box = Instance.new("Frame")
	box.Position = UDim2.fromOffset(12, 0)
	box.Size = UDim2.new(1, -24, 0, 0)
	box.AutomaticSize = Enum.AutomaticSize.Y
	box.BorderSizePixel = 0
	box.Parent = holder
	corner(box, 8)
	local line = outline(box, PARCH_LINE)
	local pad = Instance.new("UIPadding")
	pad.PaddingTop = UDim.new(0, 6)
	pad.PaddingBottom = UDim.new(0, 6)
	pad.Parent = box
	local icon = label(box, UDim2.fromOffset(8, 0), UDim2.fromOffset(15, 15), 10, Color3.new(1, 1, 1))
	icon.BackgroundTransparency = 0
	corner(icon, 8)
	local body = Instance.new("Frame")
	body.Position = UDim2.fromOffset(29, 0)
	body.Size = UDim2.new(1, -36, 0, 0)
	body.AutomaticSize = Enum.AutomaticSize.Y
	body.BackgroundTransparency = 1
	body.Parent = box
	local bodyList = Instance.new("UIListLayout")
	bodyList.SortOrder = Enum.SortOrder.LayoutOrder
	bodyList.Padding = UDim.new(0, 2)
	bodyList.Parent = body
	local function line_(order, textSize, font)
		local l = label(body, UDim2.new(), UDim2.new(1, 0, 0, 0), textSize, ESPRESSO, font)
		l.LayoutOrder = order
		l.AutomaticSize = Enum.AutomaticSize.Y
		l.TextWrapped = true
		l.TextXAlignment = Enum.TextXAlignment.Left
		return l
	end
	local title = line_(1, 11, Enum.Font.GothamBlack)
	local detail = line_(2, 10, Enum.Font.GothamBold)
	local action = makeStyledBtn(body, "", UDim2.new(), UDim2.fromOffset(0, 20), ESPRESSO, Color3.fromRGB(251, 248, 239), ESPRESSO)
	action.LayoutOrder = 3
	action.AutomaticSize = Enum.AutomaticSize.X
	action.TextWrapped = false
	action.TextSize = 10
	local actionPad = Instance.new("UIPadding")
	actionPad.PaddingLeft = UDim.new(0, 8)
	actionPad.PaddingRight = UDim.new(0, 8)
	actionPad.Parent = action
	recs[i] = { holder = holder, box = box, line = line, icon = icon, title = title, detail = detail, action = action }
	action.MouseButton1Click:Connect(function()
		if recs[i].target and Cartao.onAction then Cartao.onAction(recs[i].target) end
	end)
end

local buttons = section(12, 92)
cBtnA = makeStyledBtn(buttons, "", UDim2.fromOffset(12, 6), UDim2.fromOffset(136, 38), TEAL, Color3.fromRGB(255, 255, 255), TEAL_DARK)
cBtnB = makeStyledBtn(buttons, "", UDim2.fromOffset(156, 6), UDim2.fromOffset(136, 38), SLATE, Color3.fromRGB(255, 255, 255), Color3.fromRGB(63, 53, 36))
cBtnC = makeStyledBtn(buttons, "", UDim2.fromOffset(12, 50), UDim2.fromOffset(280, 38), ORANGE, Color3.fromRGB(255, 255, 255), Color3.fromRGB(92, 34, 27))

cFavBtn = makeStyledBtn(castleCard, "★", UDim2.new(1, -98, 0, -11), UDim2.fromOffset(28, 28), GOLD_BTN, Color3.fromRGB(124, 64, 0), ESPRESSO)
cShareBtn = makeStyledBtn(castleCard, "ID", UDim2.new(1, -66, 0, -11), UDim2.fromOffset(28, 28), Color3.fromRGB(236, 132, 71), Color3.fromRGB(255, 255, 255), ESPRESSO)
cShareBtn.TextSize = 10
cCloseBtn = makeStyledBtn(castleCard, "X", UDim2.new(1, -34, 0, -11), UDim2.fromOffset(28, 28), CREAM, ESPRESSO, ESPRESSO)
cFavBtn.ZIndex, cShareBtn.ZIndex, cCloseBtn.ZIndex = 3, 3, 3

-- O cartão cresce com o conteúdo e, em tela baixa, encolhe inteiro para caber
local scale = Instance.new("UIScale")
scale.Parent = castleCard
local function fit()
	local want = list.AbsoluteContentSize.Y / scale.Scale
	if want <= 0 then return end
	castleCard.Size = UDim2.fromOffset(304, want)
	local room = gui.AbsoluteSize.Y - 32
	scale.Scale = room > 120 and math.min(1, room / want) or 1
end
list:GetPropertyChangedSignal("AbsoluteContentSize"):Connect(fit)
gui:GetPropertyChangedSignal("AbsoluteSize"):Connect(fit)

function Cartao.relation(style)
	relation.Visible = style ~= nil
	if not style then return end
	badge.Text = style.label
	badge.BackgroundColor3 = rgbOf(style.tagBg)
	badge.TextColor3 = rgbOf(style.text)
	badgeLine.Color = rgbOf(style.border)
end

function Cartao.row(i, value, color)
	rows[i].frame.Visible = value ~= nil
	rows[i].value.Text = value or ""
	rows[i].value.TextColor3 = color or Color3.fromRGB(36, 28, 20)
end

function Cartao.recs(items)
	titleWrap.Visible = #items > 0
	for i, ui in ipairs(recs) do
		local item = items[i]
		ui.holder.Visible = item ~= nil
		if item then
			local tone = TONES[item.tone] or TONES.tip
			ui.box.BackgroundColor3 = tone.bg
			ui.line.Color = tone.line
			ui.icon.Text = tone.icon
			ui.icon.BackgroundColor3 = tone.line
			ui.title.Text = item.title
			ui.title.TextColor3 = tone.text
			ui.detail.Text = item.detail
			ui.detail.TextColor3 = tone.text
			ui.target = item.target
			ui.action.Visible = item.action ~= nil
			ui.action.Text = item.action or ""
		end
	end
end
end

-- Modal secundário estruturado (Perfil do Governador / Espionar / Bônus / Visuais)
castleModal = Instance.new("Frame")
castleModal.Name = "CastleDetailModal"
castleModal.AnchorPoint = Vector2.new(0.5, 0.5)
castleModal.Position = UDim2.fromScale(0.5, 0.5)
castleModal.Size = UDim2.fromOffset(406, 434)
castleModal.BackgroundColor3 = CREAM
castleModal.BorderSizePixel = 0
castleModal.Visible = false
castleModal.Active = true
castleModal.Parent = gui
corner(castleModal, 14)
border(castleModal)

local mHead = Instance.new("Frame")
mHead.Size = UDim2.new(1, 0, 0, 42)
mHead.BackgroundColor3 = Color3.fromRGB(180, 166, 136)
mHead.BorderSizePixel = 0
mHead.Parent = castleModal
corner(mHead, 12)

local mTitle = Instance.new("TextLabel")
mTitle.BackgroundTransparency = 1
mTitle.Position = UDim2.fromOffset(14, 0)
mTitle.Size = UDim2.new(1, -56, 1, 0)
mTitle.TextColor3 = Color3.fromRGB(47, 39, 27)
mTitle.Font = Enum.Font.GothamBlack
mTitle.TextSize = 14
mTitle.TextXAlignment = Enum.TextXAlignment.Left
mTitle.Parent = mHead

local mClose = makeStyledBtn(mHead, "X", UDim2.new(1, -34, 0, 8), UDim2.fromOffset(26, 26), Color3.fromRGB(152, 138, 109), Color3.fromRGB(255, 255, 255), Color3.fromRGB(90, 78, 60))

local mContent = Instance.new("Frame")
mContent.Name = "ModalContent"
mContent.BackgroundTransparency = 1
mContent.Position = UDim2.fromOffset(10, 48)
mContent.Size = UDim2.new(1, -20, 1, -56)
mContent.Parent = castleModal

local function clearModalContent()
	for _, ch in ipairs(mContent:GetChildren()) do
		ch:Destroy()
	end
end

hideCastleUI = function()
	castleCard.Visible = false
	castleModal.Visible = false
end

mClose.MouseButton1Click:Connect(function() castleModal.Visible = false end)

local function leaveWorldForVisit(place)
	if not place or place.kind ~= "bot" then return end
	if not visitWorldRemote then
		showWorldNotice("Serviço de visita indisponível.")
		return
	end
	local info = Vizinho.info(place)
	local gov = info and info.governor or place.name
	local tag = info and info.tag or ""
	if Tela.ocupada() then return end
	hideCastleUI()
	-- Onde o jogador estava, para voltar ao mesmo ponto quando sair da base
	local ponto = { x = goal.X, z = goal.Z, dist = goalDist }
	-- A tela cobre primeiro; a base própria nunca aparece, porque o Mundo só sai depois da resposta
	Tela.cobrir("Visitando " .. tostring(gov) .. "...", function()
		Tela.visita = {
			sairDoMundo = sairDoMundo,
			voltarAoMundo = function()
				entrarNoMundo(ponto)
				selectedPlace = place
				castleCard.Visible = true
				refreshCastleCard()
			end,
			falhou = function()
				showWorldNotice("Base ainda indisponível para visita. Tente de novo.")
			end,
		}
		if info and info.jogador then
			Tela.visita.userId = info.jogador.UserId
			remotes:WaitForChild("RequestVisitKingdom"):FireServer(info.jogador.UserId)
		else
			visitWorldRemote:FireServer(place.id, gov, tag)
		end
	end)
end

-- Recomendações com os mesmos textos e a mesma ordem da web (worldCastleIntel.ts)
local function fill(text, values)
	return (text:gsub("{(%w+)}", function(key) return tostring(values[key] or "") end))
end

local function shortDuration(seconds)
	local s = math.max(0, math.floor(seconds + 0.5))
	if s >= 3600 then
		return string.format("%dh%02d", math.floor(s / 3600), math.floor((s % 3600) / 60))
	end
	return string.format("%d:%02d", math.floor(s / 60), s % 60)
end

local function tripOf(place)
	local rules, travel = DATA.ataque, DATA.coleta
	local way = math.floor(travel.viagemBase + Casa.distance(place) / travel.velocidade + 0.5)
	return way, way * 2 + rules.base + place.level * rules.porNivelSegundos
end

local function armyBusy()
	for _, march in ipairs(coleta.marches) do
		if march.kind == "bot" then return true end
	end
	return false
end

local function botRecs(place)
	local T = CASTLE_INTEL.text
	local recs = {}
	local function add(tone, title, detail, action, target)
		table.insert(recs, { tone = tone, title = title, detail = detail, action = action, target = target })
	end
	local rel = liveRelationOf(place)
	local needed = Vizinho.needed(place)
	local myPower = player:GetAttribute("ForcaTropas") or 0
	local time = Workspace:GetServerTimeNow()
	local rest = (coleta.rest[place.id] or 0) - time
	local gap = needed - myPower
	local ratio = needed > 0 and myPower / needed or 1
	local teams = teamLimit()
	local gold, food = Vizinho.loot(place)
	local loot = { ouro = gold, comida = food }
	local protected = Vizinho.protected(place)

	if rel == "friend" then
		add("ok", T.friendTitle, T.friendDetail)
	elseif rel == "ally" then
		add("info", T.allyTitle, T.allyDetail)
	elseif rel == "enemy" then
		local left = math.max(0, (coleta.rivals[Vizinho.key(place)] or 0) - time)
		add("warn", T.enemyTitle, fill(T.enemyDetail, { tempo = shortDuration(left) }))
	else
		add("tip", T.neutralTitle, T.neutralDetail, T.scoutAction, "scout")
	end

	if marchAt(place.id) then
		add("info", T.activeTitle, fill(T.activeDetail, loot))
	elseif protected and rel ~= "ally" then
		add("info", "Reino protegido", "Jogador do servidor: ataque liberado a partir do Castelo Nv 5 e fora do escudo de 8 h.")
	elseif rest > 0 then
		add("info", T.restingTitle, fill(T.restingDetail, { tempo = shortDuration(rest) }))
	elseif rel == "friend" or rel == "ally" then
		add("tip", fill(T.peaceTitle, { pct = math.floor(ratio * 100 + 0.5) }),
			gap > 0 and fill(T.peaceAbove, { falta = formatPtInt(gap) }) or T.peaceBelow)
	elseif gap > 0 then
		add("warn", fill(T.trainTitle, { falta = formatPtInt(gap) }), fill(T.trainDetail, {
			arqueiros = math.ceil(gap / CASTLE_INTEL.troops[1].power),
			cavaleiros = math.ceil(gap / CASTLE_INTEL.troops[3].power),
		}), T.trainAction, "troops")
	elseif armyBusy() then
		add("info", T.busyTitle, T.busyDetail)
	elseif #coleta.marches >= teams then
		add("warn", fill(T.teamsTitle, { equipes = teams }),
			cityLevel < 5 and T.teamsSecond or cityLevel < 15 and T.teamsThird or T.teamsWait,
			cityLevel < 15 and T.keepAction or nil, cityLevel < 15 and "city" or nil)
	else
		local advantage = math.floor((ratio - 1) * 100 + 0.5)
		loot.pct = advantage
		add("ok", advantage >= 25 and T.easyTitle or T.readyTitle,
			fill(advantage > 0 and T.readyAdvantage or T.readyExact, loot))
	end

	local way, total = tripOf(place)
	if way >= 45 then
		add("tip", fill(T.longTitle, { tempo = shortDuration(total) }), T.longDetail, T.scoutAction, "scout")
	else
		add("tip", fill(T.shortTitle, { tempo = shortDuration(total) }), fill(T.shortDetail, { regiao = regionAt(place.x, place.z) }))
	end

	if place.level >= cityLevel + 4 and gap > 0 then
		add("tip", fill(T.gapTitle, { niveis = place.level - cityLevel }), T.gapDetail, T.villageAction, "city")
	end
	return recs
end

local function ownRecs()
	local T = CASTLE_INTEL.text
	local recs = {}
	local function add(tone, title, detail, action, target)
		table.insert(recs, { tone = tone, title = title, detail = detail, action = action, target = target })
	end
	local myPower = player:GetAttribute("ForcaTropas") or 0

	-- Primeiros passos pendentes
	local done, building, ready = 0, false, false
	for _, id in ipairs(CASTLE_INTEL.required) do
		local plot = syncPlots[id]
		if typeof(plot) == "table" and (plot.level or 0) >= 1 then
			done += 1
		elseif typeof(plot) == "table" and plot.construction then
			building = true
		else
			ready = true
		end
	end
	if next(syncPlots) and done < #CASTLE_INTEL.required and ready and not building then
		add("warn", fill(T.onboardingTitle, { feitos = done, total = #CASTLE_INTEL.required }), T.onboardingDetail, T.villageAction, "city")
	end

	local idle = teamLimit() - #coleta.marches
	if idle > 0 then
		add("ok", fill(idle > 1 and T.idleManyTitle or T.idleOneTitle, { n = idle }),
			fill(T.idleDetail, { min = math.floor(DATA.coleta.descanso / 60 + 0.5) }))
	end

	-- Próximo alvo: só inimigo ou neutro, nunca amigo nem aliado
	local time = Workspace:GetServerTimeNow()
	local winnable, weak = nil, nil
	for _, other in ipairs(DATA.places) do
		if other.kind == "bot" and (coleta.rest[other.id] or 0) <= time and not Vizinho.protected(other) then
			local rel = liveRelationOf(other)
			if rel == "enemy" or rel == "neutral" then
				if myPower >= Vizinho.needed(other) then
					if not winnable or other.level < winnable.level then winnable = other end
				elseif not weak or other.level < weak.level then
					weak = other
				end
			end
		end
	end
	local function governor(p)
		local info = Vizinho.info(p)
		return info and info.governor or p.name
	end
	if winnable then
		local gold, food = Vizinho.loot(winnable)
		local loot = { ouro = gold, comida = food }
		add("ok", fill(T.targetTitle, { nome = governor(winnable) }),
			fill(liveRelationOf(winnable) == "enemy" and T.targetEnemy or T.targetNeutral, loot))
	elseif weak then
		local gap = Vizinho.needed(weak) - myPower
		add("warn", fill(T.weakTitle, { falta = formatPtInt(gap), nome = governor(weak) }), fill(T.weakDetail, {
			arqueiros = math.ceil(gap / CASTLE_INTEL.troops[1].power),
			cavaleiros = math.ceil(gap / CASTLE_INTEL.troops[3].power),
		}), T.trainAction, "troops")
	end

	local builders = activeBuilderCount()
	local unlock = CASTLE_INTEL.unlock
	if builders < syncMaxBuilders then
		local nextGoal = cityLevel < unlock.global and fill(T.builderGlobal, { nivel = unlock.global })
			or cityLevel < unlock.terrain and fill(T.builderTerrain, { nivel = unlock.terrain })
			or cityLevel < 15 and T.builderThird
			or cityLevel < 20 and T.builderGold
			or T.builderMax
		add("tip", fill(T.builderTitle, { ativos = builders, max = syncMaxBuilders }), nextGoal, T.cityAction, "city")
	end

	local tag = player:GetAttribute("AliancaTag")
	if cityLevel >= unlock.alliance and (typeof(tag) ~= "string" or tag == "") then
		add("info", T.allianceTitle, T.allianceDetail)
	end
	return recs
end

local function makeGearCard(parent, pos, slot)
	local gc = GEAR_COLORS[slot.tier] or GEAR_COLORS[1]
	local gemC = GEM_COLORS[slot.accent] or GEM_COLORS.azul
	local wrap = Instance.new("Frame")
	wrap.Position = pos
	wrap.Size = UDim2.fromOffset(78, 68)
	wrap.BackgroundTransparency = 1
	wrap.Parent = parent

	local cardF = Instance.new("Frame")
	cardF.Size = UDim2.fromOffset(78, 54)
	cardF.BackgroundColor3 = gc.bg
	cardF.BorderSizePixel = 0
	cardF.Parent = wrap
	corner(cardF, 8)
	local st = Instance.new("UIStroke")
	st.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	st.Color = gc.brd
	st.Thickness = 2
	st.Parent = cardF

	local tLbl = Instance.new("TextLabel")
	tLbl.BackgroundTransparency = 1
	tLbl.Position = UDim2.fromOffset(5, 3)
	tLbl.Size = UDim2.fromOffset(26, 12)
	tLbl.TextXAlignment = Enum.TextXAlignment.Left
	tLbl.TextColor3 = gc.txt
	tLbl.Font = Enum.Font.GothamBlack
	tLbl.TextSize = 9
	tLbl.Text = "T" .. tostring(slot.tier)
	tLbl.Parent = cardF

	local starLbl = Instance.new("TextLabel")
	starLbl.BackgroundTransparency = 1
	starLbl.Position = UDim2.new(1, -34, 0, 2)
	starLbl.Size = UDim2.fromOffset(30, 12)
	starLbl.TextXAlignment = Enum.TextXAlignment.Right
	starLbl.TextColor3 = Color3.fromRGB(168, 108, 0)
	starLbl.Font = Enum.Font.GothamBlack
	starLbl.TextSize = 9
	starLbl.Text = string.rep("★", math.min(3, slot.stars or 1))
	starLbl.Parent = cardF

	local nLbl = Instance.new("TextLabel")
	nLbl.BackgroundTransparency = 1
	nLbl.Position = UDim2.fromOffset(2, 22)
	nLbl.Size = UDim2.new(1, -4, 0, 24)
	nLbl.TextColor3 = gc.txt
	nLbl.Font = Enum.Font.GothamBlack
	nLbl.TextSize = 11
	nLbl.Text = slot.label
	nLbl.Parent = cardF

	for i = 1, 3 do
		local g = Instance.new("Frame")
		g.Size = UDim2.fromOffset(10, 8)
		g.Position = UDim2.fromOffset(20 + (i - 1) * 14, 58)
		g.BackgroundColor3 = i <= (slot.gems or 0) and gemC or Color3.fromRGB(203, 216, 220)
		g.BorderSizePixel = 0
		g.Parent = wrap
		corner(g, 3)
		local gst = Instance.new("UIStroke")
		gst.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		gst.Color = Color3.fromRGB(61, 52, 40)
		gst.Thickness = 1
		gst.Parent = g
	end
end

local openBonuses, openScoutFor

local function openProfileFor(place)
	clearModalContent()
	local isOwn = place.kind == "cidade"
	local stats = player:FindFirstChild("leaderstats")
	local powerVal = stats and stats:FindFirstChild("Poder") and stats.Poder.Value or 0
	castleModal.Size = UDim2.fromOffset(406, 444)
	mTitle.Text = "Perfil do Governador"
	castleModal:SetAttribute("Mode", "Perfil do Governador")

	local info = not isOwn and Vizinho.info(place) or nil
	local relKey = isOwn and "own" or liveRelationOf(place)
	local lv = isOwn and cityLevel or place.level
	local tier = math.clamp(math.floor(lv / 5) + 1, 1, 5)
	local govName = isOwn and player.DisplayName or (info and info.governor or place.name)
	local govId = isOwn and tostring(player.UserId) or (info and tostring(info.id) or "0")
	local tag = isOwn and "REINO" or (info and info.tag or "")
	local allianceName = isOwn and "Reino #1 · Próprio" or (info and info.alliance or "Sem aliança")
	local kills = isOwn and 0 or (info and info.kills or 0)
	local dispPower = isOwn and powerVal or (info and info.power or DATA.ataque.forca[lv])
	local eqList = (info and info.eq) or {
		{ label = "Elmo", tier = tier, stars = math.min(3, math.max(1, tier - 1)), gems = math.min(3, tier), accent = "azul" },
		{ label = "Amuleto", tier = tier, stars = math.min(3, math.max(1, tier - 1)), gems = math.min(3, tier), accent = "verde" },
		{ label = "Armadura", tier = tier, stars = math.min(3, math.max(1, tier - 1)), gems = math.min(3, tier), accent = "amarelo" },
		{ label = "Grevas", tier = tier, stars = math.min(3, math.max(1, tier - 1)), gems = math.min(3, tier), accent = "azul" },
		{ label = "Anel", tier = tier, stars = math.min(3, math.max(1, tier - 1)), gems = math.min(3, tier), accent = "verde" },
		{ label = "Arma", tier = tier, stars = math.min(3, math.max(1, tier - 1)), gems = math.min(3, tier), accent = "amarelo" },
	}

	-- Stage: 3 gear left, avatar center, 3 gear right
	for i = 1, 3 do
		makeGearCard(mContent, UDim2.fromOffset(6, 4 + (i - 1) * 74), eqList[(i - 1) * 2 + 1])
		makeGearCard(mContent, UDim2.new(1, -84, 0, 4 + (i - 1) * 74), eqList[i * 2])
	end

	local portFrame = Instance.new("Frame")
	portFrame.AnchorPoint = Vector2.new(0.5, 0)
	portFrame.Position = UDim2.new(0.5, 0, 0, 14)
	portFrame.Size = UDim2.fromOffset(132, 132)
	portFrame.BackgroundColor3 = Color3.fromRGB(241, 236, 222)
	portFrame.BorderSizePixel = 0
	portFrame.Parent = mContent
	corner(portFrame, 14)
	local pStr = Instance.new("UIStroke")
	pStr.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	pStr.Color = Color3.fromRGB(61, 52, 40)
	pStr.Thickness = 3
	pStr.Parent = portFrame
	buildPortrait(portFrame, isOwn, relKey, 132, true)

	local lvPill = Instance.new("TextLabel")
	lvPill.AnchorPoint = Vector2.new(0.5, 0)
	lvPill.Position = UDim2.new(0.5, 0, 0, 154)
	lvPill.Size = UDim2.fromOffset(162, 24)
	lvPill.BackgroundColor3 = ESPRESSO
	lvPill.TextColor3 = Color3.fromRGB(244, 216, 124)
	lvPill.Font = Enum.Font.GothamBlack
	lvPill.TextSize = 11
	lvPill.Text = string.format("Castelo Nv %d · %s", lv, themeNameFor(lv))
	lvPill.Parent = mContent
	corner(lvPill, 7)

	if not isOwn then
		local rSt = relStyleOf(relKey)
		local rPill = Instance.new("TextLabel")
		rPill.AnchorPoint = Vector2.new(0.5, 0)
		rPill.Position = UDim2.new(0.5, 0, 0, 184)
		rPill.Size = UDim2.fromOffset(130, 20)
		rPill.BackgroundColor3 = rgbOf(rSt.tagBg)
		rPill.TextColor3 = rgbOf(rSt.text)
		rPill.Font = Enum.Font.GothamBlack
		rPill.TextSize = 10
		rPill.Text = rSt.label
		rPill.Parent = mContent
		corner(rPill, 6)
	end

	-- Dark wood bottom card (matches Web GovernorProfileModal!)
	local infoBox = Instance.new("Frame")
	infoBox.Position = UDim2.fromOffset(4, 232)
	infoBox.Size = UDim2.new(1, -8, 0, 108)
	infoBox.BackgroundColor3 = ESPRESSO
	infoBox.BorderSizePixel = 0
	infoBox.Parent = mContent
	corner(infoBox, 10)
	local ibStr = Instance.new("UIStroke")
	ibStr.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	ibStr.Color = Color3.fromRGB(140, 127, 98)
	ibStr.Thickness = 2
	ibStr.Parent = infoBox

	local miniPort = Instance.new("Frame")
	miniPort.Position = UDim2.fromOffset(10, 14)
	miniPort.Size = UDim2.fromOffset(58, 58)
	miniPort.BackgroundColor3 = Color3.fromRGB(241, 236, 222)
	miniPort.BorderSizePixel = 0
	miniPort.Parent = infoBox
	corner(miniPort, 9)
	buildPortrait(miniPort, isOwn, relKey, 58, true)

	local idTxt = Instance.new("TextLabel")
	idTxt.Position = UDim2.fromOffset(78, 8)
	idTxt.Size = UDim2.new(1, -86, 0, 92)
	idTxt.BackgroundTransparency = 1
	idTxt.TextXAlignment = Enum.TextXAlignment.Left
	idTxt.TextYAlignment = Enum.TextYAlignment.Top
	idTxt.TextWrapped = true
	idTxt.RichText = true
	idTxt.Font = Enum.Font.GothamBold
	idTxt.TextSize = 11
	idTxt.TextColor3 = Color3.fromRGB(242, 237, 224)
	idTxt.Text = string.format(
		"<font size='14' color='#FBF8EF'><b>%s%s</b></font>\\n<font color='#D8CCB2'>ID: %s</font>\\n<font color='#F0C75E'><b>Poder: %s</b></font>\\nAbates: %s\\nAliança: %s\\n<font color='#D8CCB2'>Reino #1 · %s</font>",
		tag ~= "" and ("[" .. tag .. "] ") or "",
		govName, govId, formatPtInt(dispPower), formatPtInt(kills), allianceName, regionAt(place.x, place.z)
	)
	idTxt.Parent = infoBox

	-- Footer 3 buttons matching Web
	local bw = 122
	if isOwn then
		local b1 = makeStyledBtn(mContent, "Ir à Cidade", UDim2.new(0, 4, 1, -40), UDim2.fromOffset(bw, 36), TEAL, Color3.new(1, 1, 1), TEAL_DARK)
		local b2 = makeStyledBtn(mContent, "Bônus", UDim2.new(0.5, -61, 1, -40), UDim2.fromOffset(bw, 36), Color3.fromRGB(164, 147, 96), Color3.new(1, 1, 1), Color3.fromRGB(94, 82, 50))
		local b3 = makeStyledBtn(mContent, castleFavorites[place.id] and "Favorito" or "Favoritar", UDim2.new(1, -126, 1, -40), UDim2.fromOffset(bw, 36), GOLD_BTN, Color3.fromRGB(43, 32, 10), Color3.fromRGB(110, 79, 16))
		b1.MouseButton1Click:Connect(function()
			castleModal.Visible = false
			closeWorld()
		end)
		b2.MouseButton1Click:Connect(function() openBonuses() end)
		b3.MouseButton1Click:Connect(function()
			castleFavorites[place.id] = not castleFavorites[place.id]
			b3.Text = castleFavorites[place.id] and "Favorito" or "Favoritar"
			refreshCastleCard()
		end)
	else
		local b1 = makeStyledBtn(mContent, "Visitar a Ilha", UDim2.new(0, 4, 1, -40), UDim2.fromOffset(bw, 36), TEAL, Color3.new(1, 1, 1), TEAL_DARK)
		local b2 = makeStyledBtn(mContent, "Espionar", UDim2.new(0.5, -61, 1, -40), UDim2.fromOffset(bw, 36), SLATE, Color3.new(1, 1, 1), Color3.fromRGB(63, 53, 36))
		local b3 = makeStyledBtn(mContent, castleFavorites[place.id] and "Favorito" or "Favoritar", UDim2.new(1, -126, 1, -40), UDim2.fromOffset(bw, 36), GOLD_BTN, Color3.fromRGB(43, 32, 10), Color3.fromRGB(110, 79, 16))
		b1.MouseButton1Click:Connect(function() leaveWorldForVisit(place) end)
		b2.MouseButton1Click:Connect(function() openScoutFor(place) end)
		b3.MouseButton1Click:Connect(function()
			castleFavorites[place.id] = not castleFavorites[place.id]
			b3.Text = castleFavorites[place.id] and "Favorito" or "Favoritar"
			refreshCastleCard()
		end)
	end
	castleModal.Visible = true
end

openScoutFor = function(place)
	if Vizinho.owner(place) then
		local gold, food = Vizinho.loot(place)
		showWorldNotice(string.format("Força %s · Saque até %s Ouro e %s Comida",
			formatPtInt(Vizinho.needed(place)), formatPtInt(gold), formatPtInt(food)))
		return
	end
	clearModalContent()
	local info = CASTLE_INTEL.bots[place.id]
	if not info then return end
	local rules, travel = DATA.ataque, DATA.coleta
	local myPower = player:GetAttribute("ForcaTropas") or 0
	local needed = rules.forca[place.level]
	local gap = math.max(0, needed - myPower)
	local way = math.floor(travel.viagemBase + Casa.distance(place) / travel.velocidade + 0.5)
	local total = way * 2 + rules.base + place.level * rules.porNivelSegundos
	castleModal.Size = UDim2.fromOffset(396, 372)
	mTitle.Text = "Relatório de Espionagem"
	castleModal:SetAttribute("Mode", "Relatório de Espionagem")

	-- Power comparison bar
	local cmpBox = Instance.new("Frame")
	cmpBox.Position = UDim2.fromOffset(4, 4)
	cmpBox.Size = UDim2.new(1, -8, 0, 58)
	cmpBox.BackgroundColor3 = PARCH_CARD
	cmpBox.Parent = mContent
	corner(cmpBox, 8)
	local cs = Instance.new("UIStroke")
	cs.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	cs.Color = PARCH_LINE
	cs.Thickness = 1.2
	cs.Parent = cmpBox

	local cmpLbl = Instance.new("TextLabel")
	cmpLbl.BackgroundTransparency = 1
	cmpLbl.Position = UDim2.fromOffset(10, 6)
	cmpLbl.Size = UDim2.new(1, -20, 0, 20)
	cmpLbl.TextColor3 = ESPRESSO
	cmpLbl.Font = Enum.Font.GothamBlack
	cmpLbl.TextSize = 12
	cmpLbl.Text = string.format("Sua força: %s  vs  %s (%s)", formatPtInt(myPower), info.governor, formatPtInt(needed))
	cmpLbl.Parent = cmpBox

	local barBg = Instance.new("Frame")
	barBg.Position = UDim2.fromOffset(10, 32)
	barBg.Size = UDim2.new(1, -20, 0, 14)
	barBg.BackgroundColor3 = Color3.fromRGB(205, 194, 170)
	barBg.BorderSizePixel = 0
	barBg.Parent = cmpBox
	corner(barBg, 7)
	local barFill = Instance.new("Frame")
	barFill.Size = UDim2.new(math.clamp(myPower / math.max(1, needed), 0.06, 1), 0, 1, 0)
	barFill.BackgroundColor3 = gap > 0 and ORANGE or TEAL
	barFill.BorderSizePixel = 0
	barFill.Parent = barBg
	corner(barFill, 7)

	-- 3 troop estimate cards
	local tCards = {
		{ "Arqueiros", info.troops.archer },
		{ "Escudeiros", info.troops.shield },
		{ "Cavaleiros", info.troops.knight },
	}
	for i, tc in ipairs(tCards) do
		local f = Instance.new("Frame")
		f.Position = UDim2.new((i - 1) / 3, 4, 0, 70)
		f.Size = UDim2.new(1 / 3, -8, 0, 52)
		f.BackgroundColor3 = PARCH_CARD
		f.Parent = mContent
		corner(f, 8)
		local st = Instance.new("UIStroke")
		st.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		st.Color = PARCH_LINE
		st.Thickness = 1.2
		st.Parent = f
		local tl = Instance.new("TextLabel")
		tl.BackgroundTransparency = 1
		tl.Size = UDim2.fromScale(1, 1)
		tl.TextColor3 = ESPRESSO
		tl.Font = Enum.Font.GothamBlack
		tl.TextSize = 12
		tl.Text = tc[1] .. "\\n" .. tostring(tc[2]) .. " un."
		tl.Parent = f
	end

	local towers = {}
	for _, t in ipairs(info.towers) do
		table.insert(towers, string.format("%dx %s (Nv %d)", t.count, t.name, t.level))
	end
	local defBox = Instance.new("TextLabel")
	defBox.Position = UDim2.fromOffset(4, 130)
	defBox.Size = UDim2.new(1, -8, 0, 68)
	defBox.BackgroundColor3 = PARCH_CARD
	defBox.TextColor3 = Color3.fromRGB(58, 49, 36)
	defBox.Font = Enum.Font.GothamBold
	defBox.TextSize = 11
	defBox.TextWrapped = true
	defBox.Text = string.format(
		"Torres: %s\\nSaque garantido: +%d Ouro · +%d Comida\\nViagem total: %s",
		table.concat(towers, ", "), rules.ouro * place.level, rules.comida * place.level, clockText(total)
	)
	defBox.Parent = mContent
	corner(defBox, 8)
	local ds = Instance.new("UIStroke")
	ds.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	ds.Color = PARCH_LINE
	ds.Thickness = 1.2
	ds.Parent = defBox

	local recBox = Instance.new("TextLabel")
	recBox.Position = UDim2.fromOffset(4, 206)
	recBox.Size = UDim2.new(1, -8, 0, 52)
	recBox.BackgroundColor3 = gap > 0 and Color3.fromRGB(248, 236, 218) or Color3.fromRGB(237, 242, 220)
	recBox.TextColor3 = ESPRESSO
	recBox.Font = Enum.Font.GothamBlack
	recBox.TextSize = 11
	recBox.TextWrapped = true
	recBox.Text = gap > 0
		and string.format("Recomendação: treine +%d Arqueiros ou +%d Cavaleiros no Quartel antes de atacar.", math.ceil(gap / CASTLE_INTEL.troops[1].power), math.ceil(gap / CASTLE_INTEL.troops[3].power))
		or "Recomendação: Vitória viável! Seu exército supera a defesa deste castelo."
	recBox.Parent = mContent
	corner(recBox, 8)
	local rs = Instance.new("UIStroke")
	rs.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	rs.Color = gap > 0 and Color3.fromRGB(200, 141, 58) or Color3.fromRGB(150, 171, 84)
	rs.Thickness = 1.4
	rs.Parent = recBox

	local actBtn = makeStyledBtn(
		mContent,
		gap > 0 and "Fechar" or "Atacar agora",
		UDim2.new(0, 4, 1, -42),
		UDim2.new(1, -8, 0, 38),
		gap > 0 and SLATE or ORANGE,
		Color3.new(1, 1, 1),
		gap > 0 and ESPRESSO or Color3.fromRGB(102, 36, 28)
	)
	actBtn.MouseButton1Click:Connect(function()
		castleModal.Visible = false
		if gap <= 0 and coletaRemote then
			coletaRemote:FireServer(place.id)
		end
	end)
	castleModal.Visible = true
end

openBonuses = function()
	clearModalContent()
	castleModal.Size = UDim2.fromOffset(396, 362)
	mTitle.Text = "Bônus da Cidade"
	castleModal:SetAttribute("Mode", "Bônus da Cidade")

	local function attr(name)
		return tonumber(player:GetAttribute(name)) or 0
	end
	local population = formatPtInt(attr("PopulacaoReino"))
	local allianceTag = player:GetAttribute("AliancaTag")
	local labels = {
${Object.entries(CITY_BONUS_LABELS).map(([k, v]) => `\t\t${k} = "${v}",`).join('\n')}
	}
	local rows = {
		{ labels.food, "+" .. formatPtInt(attr("ProducaoComida")) .. "/min" },
		{ labels.gold, "+" .. formatPtInt(attr("ProducaoOuro")) .. "/min" },
		{ labels.population, population .. "/" .. population },
		{ labels.army, formatPtInt(attr("ForcaTropas")) .. " (" .. formatPtInt(attr("DpsTropas")) .. " DPS)" },
		{ labels.towers, formatPtInt(attr("DpsTorres")) .. " DPS · Muralha " .. tostring(syncWallTier) .. "/5" },
		{ labels.teams, tostring(#coleta.marches) .. "/" .. tostring(teamLimit()) },
		{ labels.builders, tostring(activeBuilderCount()) .. "/" .. tostring(syncMaxBuilders) },
		{ labels.alliance, (typeof(allianceTag) == "string" and allianceTag ~= "")
			and ("+" .. tostring(attr("AliancaBonus")) .. "% ([" .. allianceTag .. "])") or "Sem aliança (0%)" },
	}

	local sub = Instance.new("TextLabel")
	sub.BackgroundTransparency = 1
	sub.Position = UDim2.fromOffset(6, 0)
	sub.Size = UDim2.new(1, -12, 0, 14)
	sub.TextXAlignment = Enum.TextXAlignment.Left
	sub.TextColor3 = ESPRESSO
	sub.Font = Enum.Font.GothamBold
	sub.TextSize = 11
	sub.Text = string.format("Castelo Nv %d · %s", cityLevel, themeNameFor(cityLevel))
	sub.Parent = mContent

	for i, item in ipairs(rows) do
		local f = Instance.new("Frame")
		f.Position = UDim2.fromOffset(4, 18 + (i - 1) * 31)
		f.Size = UDim2.new(1, -8, 0, 28)
		f.BackgroundColor3 = PARCH_CARD
		f.Parent = mContent
		corner(f, 8)
		local st = Instance.new("UIStroke")
		st.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		st.Color = PARCH_LINE
		st.Thickness = 1.2
		st.Parent = f
		for side, text in ipairs(item) do
			local l = Instance.new("TextLabel")
			l.BackgroundTransparency = 1
			l.Position = UDim2.fromOffset(10, 0)
			l.Size = UDim2.new(1, -20, 1, 0)
			l.TextColor3 = ESPRESSO
			l.Font = side == 1 and Enum.Font.GothamBold or Enum.Font.GothamBlack
			l.TextSize = 12
			l.TextXAlignment = side == 1 and Enum.TextXAlignment.Left or Enum.TextXAlignment.Right
			l.Text = text
			l.Parent = f
		end
	end

	local closeB = makeStyledBtn(mContent, "Retornar à Cidade", UDim2.new(0, 4, 1, -38), UDim2.new(1, -8, 0, 34), TEAL, Color3.new(1, 1, 1), TEAL_DARK)
	closeB.MouseButton1Click:Connect(function()
		castleModal.Visible = false
		closeWorld()
	end)
	castleModal.Visible = true
end

local function openVisuals()
	clearModalContent()
	castleModal.Size = UDim2.fromOffset(396, 368)
	mTitle.Text = "Visuais do Castelo"
	castleModal:SetAttribute("Mode", "Visuais do Castelo")

	for i, t in ipairs(CASTLE_INTEL.themes) do
		local isAct = cityLevel >= t.minLv and cityLevel <= t.maxLv
		local isUn = cityLevel >= t.minLv
		local row = Instance.new("Frame")
		row.Position = UDim2.fromOffset(4, 4 + (i - 1) * 48)
		row.Size = UDim2.new(1, -8, 0, 42)
		row.BackgroundColor3 = isAct and Color3.fromRGB(244, 216, 124) or PARCH_CARD
		row.Parent = mContent
		corner(row, 8)
		local rs = Instance.new("UIStroke")
		rs.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
		rs.Color = isAct and Color3.fromRGB(183, 137, 46) or PARCH_LINE
		rs.Thickness = isAct and 2 or 1.2
		rs.Parent = row

		local sw = Instance.new("Frame")
		sw.Position = UDim2.fromOffset(8, 8)
		sw.Size = UDim2.fromOffset(26, 26)
		sw.BackgroundColor3 = Color3.fromRGB(t.roof[1], t.roof[2], t.roof[3])
		sw.Parent = row
		corner(sw, 6)

		local lbl = Instance.new("TextLabel")
		lbl.BackgroundTransparency = 1
		lbl.Position = UDim2.fromOffset(42, 0)
		lbl.Size = UDim2.new(1, -140, 1, 0)
		lbl.TextXAlignment = Enum.TextXAlignment.Left
		lbl.TextColor3 = ESPRESSO
		lbl.Font = Enum.Font.GothamBlack
		lbl.TextSize = 12
		lbl.Text = string.format("Est. %d · %s (Nv %d–%d)", t.tier, t.name, t.minLv, t.maxLv)
		lbl.Parent = row

		local badge = Instance.new("TextLabel")
		badge.Position = UDim2.new(1, -94, 0.5, -11)
		badge.Size = UDim2.fromOffset(86, 22)
		badge.BackgroundColor3 = isAct and TEAL or (isUn and Color3.fromRGB(164, 147, 96) or Color3.fromRGB(205, 196, 178))
		badge.TextColor3 = isUn and Color3.new(1, 1, 1) or Color3.fromRGB(92, 82, 66)
		badge.Font = Enum.Font.GothamBlack
		badge.TextSize = 10
		badge.Text = isAct and "ATIVO" or (isUn and "Liberado" or ("Bloq. Nv " .. tostring(t.minLv)))
		badge.Parent = row
		corner(badge, 6)
	end

	local closeB = makeStyledBtn(mContent, "Fechar", UDim2.new(0, 4, 1, -40), UDim2.new(1, -8, 0, 36), SLATE, Color3.new(1, 1, 1), ESPRESSO)
	closeB.MouseButton1Click:Connect(function() castleModal.Visible = false end)
	castleModal.Visible = true
end

refreshCastleCard = function()
	local place = selectedPlace
	if not place or (place.kind ~= "cidade" and place.kind ~= "bot") then
		castleCard.Visible = false
		return
	end
	local isOwn = place.kind == "cidade"
	local relKey = isOwn and "own" or liveRelationOf(place)
	local cx = math.round((place.x + DATA.half) / DATA.tile)
	local cy = math.round((place.z + DATA.half) / DATA.tile)
	cCoords.Text = string.format("X:%d Y:%d\\n%s", cx, cy, regionAt(place.x, place.z))
	cFavBtn.Text = castleFavorites[place.id] and "★" or "☆"
	-- O retrato só é redesenhado quando muda
	local portrait = place.id .. relKey .. tostring(place.dono)
	if cAvatarBtn:GetAttribute("Retrato") ~= portrait then
		cAvatarBtn:SetAttribute("Retrato", portrait)
		buildPortrait(cAvatarBtn, isOwn, relKey, 60, true, place.dono)
	end

	local items = isOwn and ownRecs() or botRecs(place)
	while #items > 3 do table.remove(items) end
	Cartao.recs(items)

	if isOwn then
		Cartao.relation(nil)
		local stats = player:FindFirstChild("leaderstats")
		local powerVal = stats and stats:FindFirstChild("Poder") and stats.Poder.Value or 0
		cLikeBtn.Text = "<font size='22' color='#D9A42E'>☺</font>\\nAtivo"
		cName.Text = "Seu reino"
		cSub.Text = string.format("Castelo Nv %d · %s", cityLevel, themeNameFor(cityLevel))
		local tag = player:GetAttribute("AliancaTag")
		local alliance = (typeof(tag) == "string" and tag ~= "")
			and ("[" .. tag .. "] " .. tostring(player:GetAttribute("AliancaNome") or "")) or "Nenhuma"
		Cartao.row(1, formatPtInt(powerVal))
		Cartao.row(2, alliance)
		Cartao.row(3, nil)
		Cartao.row(4, nil)
		cBtnA.Text = "Bônus da Cidade"
		cBtnA.BackgroundColor3 = Color3.fromRGB(164, 147, 96)
		cBtnB.Text = "Retornar à Cidade"
		cBtnB.BackgroundColor3 = TEAL
		cBtnC.Text = "Visuais"
		cBtnC.BackgroundColor3 = SLATE
		cBtnC.TextColor3 = Color3.fromRGB(255, 255, 255)
		cBtnC.Active = true
	else
		local info = Vizinho.info(place)
		Cartao.relation(relStyleOf(relKey))
		local likes = (info and info.likes or 20) + (castleLikes[place.id] and 1 or 0)
		cLikeBtn.Text = "<font size='22' color='" .. (castleLikes[place.id] and "#A04136" or "#C9563C") .. "'>♥</font>\\n" .. tostring(likes)
		cName.Text = info and info.governor or place.name
		cSub.Text = string.format("%s · Castelo Nv %d · %s", place.name, place.level, themeNameFor(place.level))
		local rules = DATA.ataque
		local myPower = player:GetAttribute("ForcaTropas") or 0
		local needed = Vizinho.needed(place)
		local gold, food = Vizinho.loot(place)
		Cartao.row(1, formatPtInt(info and info.power or needed))
		Cartao.row(2, info and info.alliance or "Nenhuma")
		Cartao.row(3, string.format("+%s Ouro · +%s Comida", formatPtInt(gold), formatPtInt(food)), Color3.fromRGB(126, 84, 16))
		Cartao.row(4, formatPtInt(myPower) .. " / " .. formatPtInt(needed),
			myPower < needed and Color3.fromRGB(168, 50, 42) or Color3.fromRGB(57, 110, 25))
		cBtnA.Text = "Visitar a Ilha"
		cBtnA.BackgroundColor3 = TEAL
		cBtnB.Text = "Espionar"
		cBtnB.BackgroundColor3 = SLATE
		local time = Workspace:GetServerTimeNow()
		local march = marchAt(place.id)
		local rest = (coleta.rest[place.id] or 0) - time
		local blocked = nil
		if relKey == "ally" then blocked = "Aliado: sem ataque"
		elseif Vizinho.protected(place) then blocked = Vizinho.protected(place)
		elseif march then blocked = phaseText(march, time) .. ": " .. clockText(march.returnAt - time)
		elseif rest > 0 then blocked = "Se recompondo: " .. clockText(rest)
		elseif armyBusy() then blocked = "Exército em outro ataque"
		elseif #coleta.marches >= teamLimit() then blocked = "Todas as equipes fora"
		elseif myPower < needed then blocked = "Treine mais tropas"
		end
		cBtnC.Text = blocked or "Atacar"
		cBtnC.Active = blocked == nil
		cBtnC.BackgroundColor3 = blocked and Color3.fromRGB(216, 210, 194) or ORANGE
		cBtnC.TextColor3 = blocked and Color3.fromRGB(107, 99, 84) or Color3.fromRGB(255, 255, 255)
	end
end

-- Botões dentro das recomendações
Cartao.onAction = function(target)
	local place = selectedPlace
	if not place then return end
	if target == "scout" then
		openScoutFor(place)
	else
		-- Quartel e obras ficam na vila
		closeWorld()
	end
end

cCloseBtn.MouseButton1Click:Connect(hideCastleUI)
cFavBtn.MouseButton1Click:Connect(function()
	if not selectedPlace then return end
	castleFavorites[selectedPlace.id] = not castleFavorites[selectedPlace.id]
	showWorldNotice(castleFavorites[selectedPlace.id] and (selectedPlace.name .. " favoritado!") or "Removido dos favoritos.")
	refreshCastleCard()
end)
cShareBtn.MouseButton1Click:Connect(function()
	if not selectedPlace then return end
	local cx = math.round((selectedPlace.x + DATA.half) / DATA.tile)
	local cy = math.round((selectedPlace.z + DATA.half) / DATA.tile)
	showWorldNotice(string.format("%s · X:%d Y:%d", selectedPlace.name, cx, cy))
end)
cLikeBtn.MouseButton1Click:Connect(function()
	if not selectedPlace or selectedPlace.kind == "cidade" then return end
	castleLikes[selectedPlace.id] = not castleLikes[selectedPlace.id]
	refreshCastleCard()
end)
cAvatarBtn.MouseButton1Click:Connect(function()
	if selectedPlace then openProfileFor(selectedPlace) end
end)
cBtnA.MouseButton1Click:Connect(function()
	if not selectedPlace then return end
	if selectedPlace.kind == "cidade" then
		openBonuses()
	else
		leaveWorldForVisit(selectedPlace)
	end
end)
cBtnB.MouseButton1Click:Connect(function()
	if not selectedPlace then return end
	if selectedPlace.kind == "cidade" then
		closeWorld()
	else
		openScoutFor(selectedPlace)
	end
end)
cBtnC.MouseButton1Click:Connect(function()
	if not selectedPlace then return end
	if selectedPlace.kind == "cidade" then
		openVisuals()
	elseif coletaRemote and cBtnC.Active then
		coletaRemote:FireServer(selectedPlace.id)
	end
end)
end

-- Carroças da coleta, o caminho tracejado e o relógio de cada uma
local teams = {}
local teamsRoot = nil

local function createTeam(place, kind)
	if not teamsRoot then
		teamsRoot = Instance.new("Model")
		teamsRoot.Name = "Equipes"
		teamsRoot.Parent = worldFolder
		makeOutline(teamsRoot)
	end
	local dir = (Vector3.new(place.x, 0, place.z) - Casa.pos).Unit
	-- Na base Bot o exército para antes das muralhas
	local team = { from = Casa.pos + dir * 13, to = Vector3.new(place.x, 0, place.z) - dir * (kind == "bot" and 20 or 9), dir = dir }
	team.folder = Instance.new("Folder")
	team.folder.Parent = teamsRoot
	team.model = spawnModel(kind == "bot" and "tropa" or "equipe", 0, 0, 0, 1.5, team.folder)
	local length = (team.to - team.from).Magnitude
	for along = 3, length, 7 do
		local dash = Instance.new("Part")
		dash.Anchored = true
		dash.CanCollide = false
		dash.CanTouch = false
		dash.CanQuery = false
		dash.CastShadow = false
		dash.Material = Enum.Material.SmoothPlastic
		dash.Color = Color3.fromRGB(255, 242, 196)
		dash.Size = Vector3.new(0.5, 0.1, 3.5)
		local at = ORIGIN + team.from + dir * along + Vector3.new(0, 0.5, 0)
		dash.CFrame = CFrame.lookAt(at, at + dir)
		dash.Parent = team.folder
	end
	local anchor = Instance.new("Part")
	anchor.Anchored = true
	anchor.CanCollide = false
	anchor.CanQuery = false
	anchor.Transparency = 1
	anchor.Size = Vector3.new(0.2, 0.2, 0.2)
	anchor.Parent = team.folder
	local board = Instance.new("BillboardGui")
	board.Size = UDim2.fromOffset(104, 18)
	board.AlwaysOnTop = true
	board.MaxDistance = 900
	board.LightInfluence = 0
	board.Parent = anchor
	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundColor3 = Color3.fromRGB(47, 99, 184)
	label.BorderSizePixel = 0
	label.TextColor3 = Color3.fromRGB(255, 255, 255)
	label.Font = Enum.Font.GothamBlack
	label.TextSize = 11
	label.Parent = board
	Instance.new("UICorner", label).CornerRadius = UDim.new(0, 6)
	team.anchor, team.label = anchor, label
	return team
end

local function stepTeams()
	if not worldFolder then return end
	local time = Workspace:GetServerTimeNow()
	local active = {}
	for _, march in ipairs(coleta.marches) do
		local place = placeById[march.placeId]
		if place then
			local key = march.placeId .. ":" .. tostring(march.startedAt)
			active[key] = true
			local team = teams[key]
			if not team then
				team = createTeam(place, march.kind)
				teams[key] = team
			end
			local phase = phaseText(march, time)
			local progress = 1
			if phase == "Indo" then
				progress = math.clamp((time - march.startedAt) / math.max(0.1, march.arriveAt - march.startedAt), 0, 1)
			elseif phase == "Voltando" then
				progress = 1 - math.clamp((time - march.leaveAt) / math.max(0.1, march.returnAt - march.leaveAt), 0, 1)
			end
			local position = team.from:Lerp(team.to, progress)
			local yaw = math.atan2(team.dir.X, team.dir.Z)
			if phase == "Voltando" then yaw += math.pi end
			team.model:PivotTo(CFrame.new(ORIGIN + position) * CFrame.Angles(0, yaw, 0))
			team.anchor.Position = ORIGIN + position + Vector3.new(0, 11, 0)
			team.label.Text = phase .. " " .. clockText(march.returnAt - time)
		end
	end
	for key, team in pairs(teams) do
		if not active[key] then
			team.folder:Destroy()
			teams[key] = nil
		end
	end
end

-- O painel da vila fica escondido no Mundo: recursos, equipes e avisos aparecem aqui
resources = Instance.new("TextLabel")
resources.Position = UDim2.fromOffset(12, 64)
resources.Size = UDim2.fromOffset(112, 28)
resources.BackgroundColor3 = Color3.fromRGB(59, 49, 36)
resources.BackgroundTransparency = 0.08
resources.BorderSizePixel = 0
resources.TextColor3 = Color3.fromRGB(251, 248, 239)
resources.Font = Enum.Font.GothamBold
resources.TextSize = 12
resources.Visible = false
resources.Parent = gui
corner(resources, 14)

toast = Instance.new("TextLabel")
toast.AnchorPoint = Vector2.new(0.5, 0)
toast.Position = UDim2.new(0.5, 0, 0, 48)
toast.Size = UDim2.fromOffset(300, 30)
toast.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
toast.BorderSizePixel = 0
toast.TextColor3 = Color3.fromRGB(58, 49, 36)
toast.Font = Enum.Font.GothamBold
toast.TextSize = 12
toast.TextWrapped = true
toast.Visible = false
toast.Parent = gui
corner(toast, 10)
border(toast)

local toastId = 0
remotes:WaitForChild("ActionNotice").OnClientEvent:Connect(function(_, message)
	if not isOpen then return end
	toastId += 1
	local id = toastId
	toast.Text = tostring(message)
	toast.Visible = true
	task.delay(3, function()
		if id == toastId then toast.Visible = false end
	end)
end)

local function refreshResources()
	resources.Text = string.format("Equipes %d/%d", #coleta.marches, teamLimit())
end

local lastSlow = 0
local function step(dt)
	local cam = Workspace.CurrentCamera
	if not cam then return end
	dt = math.clamp(dt or 0.016, 0, 0.05)

	if not UserInputService:GetFocusedTextBox() then
		local right, down = 0, 0
		if UserInputService:IsKeyDown(Enum.KeyCode.D) or UserInputService:IsKeyDown(Enum.KeyCode.Right) then right += 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.A) or UserInputService:IsKeyDown(Enum.KeyCode.Left) then right -= 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.S) or UserInputService:IsKeyDown(Enum.KeyCode.Down) then down += 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.W) or UserInputService:IsKeyDown(Enum.KeyCode.Up) then down -= 1 end
		if right ~= 0 or down ~= 0 then
			goal = clampGoal(goal.X + right * 160 * dt, goal.Z + down * 160 * dt)
		end
	end

	local alpha = 1 - math.exp(-dt * 10)
	target = target:Lerp(goal, alpha)
	dist += (goalDist - dist) * alpha
	local look = ORIGIN + target
	cam.CameraType = Enum.CameraType.Scriptable
	cam.FieldOfView = FOV
	cam.CFrame = CFrame.lookAt(look + Vector3.new(0, math.cos(PITCH_FROM_VERTICAL) * dist, math.sin(PITCH_FROM_VERTICAL) * dist), look)

	-- O Castelo subiu de faixa: refaz só o seu reino
	if loaded[DATA.places[1].chunk] and builtTier ~= cityTier() then redrawPlaces(DATA.places[1].chunk) end
	streamGround(6)
	streamChunks(2)
	stepTeams()

	if os.clock() - lastSlow > 0.4 then
		lastSlow = os.clock()
		local moved = Casa.sync()
		if moved then
			for key in pairs(moved) do redrawPlaces(key) end
			goal, target = Casa.pos, Casa.pos
			-- As rotas das equipes saíam do ponto antigo
			for _, team in pairs(teams) do team.folder:Destroy() end
			table.clear(teams)
		end
		for key in pairs(Vizinho.sync()) do
			redrawPlaces(key)
		end
		paintBotLabels()
		refreshCard()
		refreshResources()
		coords.Text = string.format("X:%d Y:%d · %s",
			math.round((target.X + DATA.half) / DATA.tile),
			math.round((target.Z + DATA.half) / DATA.tile),
			regionAt(target.X, target.Z))
		paintMist()
		-- De noite as janelas acendem; a luz do céu já é a mesma da vila
		local night = Lighting.ClockTime < 6.2 or Lighting.ClockTime > 18.2
		if night ~= nightOn then
			nightOn = night
			paintWindows(placeRoot, night)
		end
	end
end

-- Troca de cena sem animação: quem chama já cobriu a tela
entrarNoMundo = function(ponto)
	ensureWorld()
	isOpen = true
	player:SetAttribute("NoMundo", true)
	villageHud.Enabled = false
	for key in pairs(Casa.sync() or {}) do redrawPlaces(key) end
	local onde = ponto and Vector3.new(ponto.x, 0, ponto.z) or Casa.pos
	target, goal = onde, onde
	dist = ponto and ponto.dist or START_DIST
	goalDist = dist
	worldFolder.Parent = Workspace
	streamGround(1000)
	streamChunks(64)
	requestSync:FireServer()
	refreshButtons()
	RunService:BindToRenderStep("KingshotMundoCam", Enum.RenderPriority.Camera.Value + 2, step)
end

sairDoMundo = function()
	isOpen = false
	RunService:UnbindFromRenderStep("KingshotMundoCam")
	worldFolder.Parent = nil
	villageHud.Enabled = true
	player:SetAttribute("NoMundo", false)
	refreshButtons()
end

-- O Mundo abre a partir do Castelo 5; antes disso o botão fica trancado
local refuseLockedWorld
do
	local function worldLocked()
		return (player:GetAttribute("CasteloNivel") or 1) < DATA.nivelMundo
	end

	local toastBox = Instance.new("TextLabel")
	toastBox.AnchorPoint = Vector2.new(1, 1)
	toastBox.Position = UDim2.new(1, -12, 1, -72)
	toastBox.Size = UDim2.fromOffset(240, 46)
	toastBox.BackgroundColor3 = PARCHMENT
	toastBox.BorderSizePixel = 0
	toastBox.TextColor3 = Color3.fromRGB(58, 49, 36)
	toastBox.Font = Enum.Font.GothamBold
	toastBox.TextSize = 12
	toastBox.TextWrapped = true
	toastBox.Visible = false
	toastBox.Parent = gui
	corner(toastBox, 10)
	border(toastBox)

	local function paintOpenBtn()
		local locked = worldLocked()
		openBtn.Text = locked and ("Mundo\\nCastelo Nv " .. DATA.nivelMundo) or "Mundo"
		openBtn.TextSize = locked and 13 or 15
		openBtn.BackgroundColor3 = locked and Color3.fromRGB(172, 165, 148) or TAN
		if not locked then toastBox.Visible = false end
	end
	player:GetAttributeChangedSignal("CasteloNivel"):Connect(paintOpenBtn)
	paintOpenBtn()

	local shown = 0
	refuseLockedWorld = function()
		if not worldLocked() then return false end
		shown += 1
		local id = shown
		toastBox.Text = "Evolua o Castelo até o Nv " .. DATA.nivelMundo .. " para abrir o Mundo."
		toastBox.Visible = true
		task.delay(3, function()
			if id == shown then toastBox.Visible = false end
		end)
		return true
	end
end

local function openWorld()
	if isOpen or refuseLockedWorld() then return end
	Tela.trocar("Saindo para o Mundo...", function()
		entrarNoMundo(nil)
	end)
end

closeWorld = function()
	if not isOpen then return end
	Tela.trocar("Voltando para o Castelo...", sairDoMundo)
end

openBtn.MouseButton1Click:Connect(openWorld)
exitBtn.MouseButton1Click:Connect(closeWorld)
closeBtn.MouseButton1Click:Connect(function() card.Visible = false end)
homeBtn.MouseButton1Click:Connect(function() goal = Casa.pos end)

-- ---------------------------------------------------------------- Toque, mouse e roda

local function selectAt(screenPos)
	local cam = Workspace.CurrentCamera
	if not cam then return end
	local best, bestDist = nil, 44
	for key in pairs(loaded) do
		for _, index in ipairs(placesByChunk[key] or {}) do
			local place = DATA.places[index]
			local labelHeight = place.kind == "cidade" and DATA.cityLabel[cityTier()] or place.label
			for _, height in ipairs(place.oculto and {} or { 3, labelHeight }) do
				local point, visible = cam:WorldToScreenPoint(ORIGIN + Vector3.new(place.x, height, place.z))
				local d = (Vector2.new(point.X, point.Y) - screenPos).Magnitude
				if visible and d < bestDist then best, bestDist = place, d end
			end
		end
	end
	if not best then
		card.Visible = false
		hideCastleUI()
		return
	end
	selectedPlace = best
	if best.kind == "cidade" or best.kind == "bot" then
		card.Visible = false
		castleModal.Visible = false
		castleCard.Visible = true
		refreshCastleCard()
		return
	end
	hideCastleUI()
	cardTitle.Text = best.name
	cardMeta.Text = string.format("Nível %d · X:%d Y:%d",
		best.level,
		math.round((best.x + DATA.half) / DATA.tile),
		math.round((best.z + DATA.half) / DATA.tile))
	if best.kind == "vaga" then cardMeta.Text = string.gsub(cardMeta.Text, "^Nível %d+ · ", "") end
	local per = DATA.coleta.porNivel[best.kind]
	if per then
		local rules = DATA.coleta
		local travel = math.floor(rules.viagemBase + Casa.distance(best) / rules.velocidade + 0.5)
		local total = travel * 2 + rules.base + best.level * rules.porNivelSegundos
		cardAbout.Text = string.format("%s Carga de %d %s · %d:%02d.", best.about, per * best.level,
			best.kind == "roca" and "Comida" or "Ouro", math.floor(total / 60), total % 60)
	else
		cardAbout.Text = best.about .. (best.kind == "vaga" and "" or " Aqui ainda não dá para atacar.")
	end
	card.Visible = true
	refreshCard()
end

local pointers = {}
local pointerOrder = {}
local pointerCount = 0
local multiTouch = false

-- Ponto do chão (em coordenadas do Mundo) sob um ponto da tela
local function groundAt(cam, screen)
	local ray = cam:ScreenPointToRay(screen.X, screen.Y)
	if ray.Direction.Y > -0.05 then return nil end
	return ray.Origin + ray.Direction * ((ORIGIN.Y - ray.Origin.Y) / ray.Direction.Y) - ORIGIN
end

-- A câmera vai direto ao destino durante o gesto, sem suavizar
local function placeCamera(cam)
	target, dist = goal, goalDist
	local look = ORIGIN + target
	cam.CFrame = CFrame.lookAt(look + Vector3.new(0, math.cos(PITCH_FROM_VERTICAL) * dist, math.sin(PITCH_FROM_VERTICAL) * dist), look)
end

-- Dois dedos: o ponto do chão entre eles fica parado sob os dedos, sem saltar nem sair das bordas
local function pinch(cam, prevA, prevB, curA, curB)
	placeCamera(cam)
	local anchor = groundAt(cam, (prevA + prevB) / 2)
	if not anchor then return end
	local before, after = (prevA - prevB).Magnitude, (curA - curB).Magnitude
	local factor = (before > 20 and after > 20) and math.clamp(before / after, 0.75, 1.33) or 1
	local newDist = math.clamp(goalDist * factor, MIN_DIST, MAX_DIST)
	local k = newDist / goalDist
	goalDist = newDist
	goal = clampGoal(anchor.X + (goal.X - anchor.X) * k, anchor.Z + (goal.Z - anchor.Z) * k)
	placeCamera(cam)
	local under = groundAt(cam, (curA + curB) / 2)
	if under then
		goal = clampGoal(goal.X + anchor.X - under.X, goal.Z + anchor.Z - under.Z)
		placeCamera(cam)
	end
end

local function forgetPointer(key)
	if not pointers[key] then return false end
	pointers[key] = nil
	local index = table.find(pointerOrder, key)
	if index then table.remove(pointerOrder, index) end
	pointerCount -= 1
	if pointerCount <= 0 then
		pointerCount = 0
		multiTouch = false
	end
	return true
end

local function isPointer(input)
	return input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch
end

-- O mouse é um só; cada dedo tem o seu próprio InputObject
local function pointerKey(input)
	if input.UserInputType == Enum.UserInputType.Touch then return input end
	return "mouse"
end

UserInputService.InputBegan:Connect(function(input, processed)
	if not isOpen or processed or not isPointer(input) then return end
	-- Dedo que sumiu sem avisar (gesto do sistema) não pode ficar preso
	for i = #pointerOrder, 1, -1 do
		local key = pointerOrder[i]
		if typeof(key) == "Instance" and (key.UserInputState == Enum.UserInputState.End or key.UserInputState == Enum.UserInputState.Cancel) then
			forgetPointer(key)
		end
	end
	local position = Vector2.new(input.Position.X, input.Position.Y)
	local key = pointerKey(input)
	forgetPointer(key)
	pointers[key] = { start = position, last = position, moved = false }
	table.insert(pointerOrder, key)
	pointerCount += 1
	if pointerCount > 1 then multiTouch = true end
end)

UserInputService.InputChanged:Connect(function(input, processed)
	if not isOpen then return end
	if input.UserInputType == Enum.UserInputType.MouseWheel then
		if not processed then
			goalDist = math.clamp(goalDist - input.Position.Z * 18, MIN_DIST, MAX_DIST)
		end
		return
	end
	local state = pointers[pointerKey(input)]
	if not state then return end
	local position = Vector2.new(input.Position.X, input.Position.Y)
	local previous = state.last
	local delta = position - previous
	state.last = position
	if (position - state.start).Magnitude > 8 then state.moved = true end
	local cam = Workspace.CurrentCamera
	if not cam then return end
	if pointerCount >= 2 then
		local a, b = pointers[pointerOrder[1]], pointers[pointerOrder[2]]
		if a and b and (state == a or state == b) then
			pinch(cam, state == a and previous or a.last, state == b and previous or b.last, a.last, b.last)
		end
		return
	end
	if not state.moved then return end
	-- Arraste 1 para 1 com o chão, em qualquer tamanho de tela
	local perPixel = 2 * dist * math.tan(math.rad(FOV) / 2) / math.max(1, cam.ViewportSize.Y)
	goal = clampGoal(goal.X - delta.X * perPixel, goal.Z - delta.Y * perPixel / math.cos(PITCH_FROM_VERTICAL))
end)

UserInputService.InputEnded:Connect(function(input)
	if not isPointer(input) then return end
	local state = pointers[pointerKey(input)]
	if not state then return end
	local wasMulti = multiTouch
	forgetPointer(pointerKey(input))
	if isOpen and not wasMulti and not state.moved then selectAt(state.start) end
end)
`;
}
