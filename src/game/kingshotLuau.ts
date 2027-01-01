/**
 * Self-contained Roblox Luau Server + Client scripts for the Kingshot strategy game:
 *  - ZERO player avatar control (CharacterAutoLoads = false, TouchControlsEnabled = false,
 *    Scriptable movement modes, zero joystick / jump button on mobile!)
 *  - STRICT PER-PLAYER ISOLATION:
 *      * Server stores state keyed strictly by player.UserId (cleaned on PlayerRemoving)
 *      * Every remote validates & mutates ONLY that player's state and calls FireClient ONLY
 *      * Client renders ONLY its own private Workspace.LocalKingdom (plots, ClickDetectors,
 *        and Castle-linked frontier wall) from ReplicatedStorage.KingshotPrefabs
 *      * No player can ever see or modify another player's Base or Terreno!
 *  - Smooth, short, tightly clamped horizontal camera orbit ONLY on Base (±20° / ±0.35 rad);
 *    Terreno stays locked straight ahead!
 *  - Max Level 25 on EVERY building with 5 distinct visual tiers (changing every 5 levels:
 *    Lv 1–4 = T1, 5–9 = T2, 10–14 = T3, 15–19 = T4, 20–25 = T5)
 *  - Frontier Wall evolves automatically together with the Castle (centro)!
 */

import {
  BUILDING_TIMER_CURVES,
  getBuildingScaffoldBox,
  TOWER_TIMER_MULTIPLIERS,
} from './constructionTimers';
import {
  CUTAWAY_PART_PREFIXES,
  INTERIOR_FURNITURE,
  OPTIONAL_FURNITURE_PARTS,
} from './buildingInteriors';
import { PLOT_DEFINITIONS, RESOURCE_PLOT_SPECS } from './kingdomState';

/** Tabelas do cartão "Produção automática", geradas dos mesmos dados que a web usa. */
function buildLuaProductionTables(): string {
  const prod = (p: { food: number; gold: number }) => `{ food = ${p.food}, gold = ${p.gold} }`;
  const plots = PLOT_DEFINITIONS.map((d) => `\t\t${d.id} = ${prod(d.baseProduction)},`);
  const resources = Object.values(RESOURCE_PLOT_SPECS).map(
    (r) => `\t\t${r.kind} = ${prod(r.baseProduction)},`
  );
  const furniture = Object.entries(INTERIOR_FURNITURE).map(([kind, items]) => {
    const rows = items.map(
      (i) =>
        `{ id = "${i.id}", startLv = ${i.startLevel}, maxLv = ${i.maxLevel}, food = ${i.foodPerMinPerLv}, gold = ${i.goldPerMinPerLv} }`
    );
    return `\t\t${kind} = { ${rows.join(', ')} },`;
  });
  return `local PLOT_PROD = {
${plots.join('\n')}
\t}
\tlocal RESOURCE_PROD = {
${resources.join('\n')}
\t}
\tlocal FURNITURE_PROD = {
${furniture.join('\n')}
\t}`;
}

/** Peças que o corte esconde, geradas das mesmas listas que a web usa. */
function buildLuaCutawayTables(): string {
  const list = (items: string[]) => `{ ${items.map((i) => `"${i}"`).join(', ')} }`;
  const prefixes = Object.entries(CUTAWAY_PART_PREFIXES).map(
    ([kind, items]) => `\t\t${kind} = ${list(items)},`
  );
  const optional = Object.entries(OPTIONAL_FURNITURE_PARTS).map(([kind, byId]) => {
    const rows = Object.entries(byId).map(([id, items]) => `${id} = ${list(items)}`);
    return `\t\t${kind} = { ${rows.join(', ')} },`;
  });
  return `local CUTAWAY_PART_PREFIXES = {
${prefixes.join('\n')}
\t}
\tlocal OPTIONAL_FURNITURE_PARTS = {
${optional.join('\n')}
\t}`;
}

function buildLuaScaffoldHelper(): string {
  const kinds = ['keep', 'greathall', 'barracks', 'kitchen', 'windmill', 'sawmill', 'smelter', 'tower', 'cottage'];
  const tierLvs = [1, 5, 10, 15, 20];
  const entries = kinds.map((kind) => {
    const tiers = tierLvs.map((lv, idx) => {
      const b = getBuildingScaffoldBox(kind, lv);
      return `[${idx + 1}] = { minX = ${b.minX}, maxX = ${b.maxX}, minZ = ${b.minZ}, maxZ = ${b.maxZ}, poleH = ${b.poleH} }`;
    });
    return `\t${kind} = { ${tiers.join(', ')} },`;
  });
  return `local SCAFFOLD_BOXES = {
${entries.join('\n')}
}`;
}

function buildLuaTimerHelpers(): string {
  const curveLines = Object.entries(BUILDING_TIMER_CURVES).map(([k, v]) => {
    const rates = v.bandRates.join(', ');
    return `\t${k} = { baseSeconds = ${v.baseSeconds}, bandRates = { ${rates} } },`;
  });
  const towerMultLines = Object.entries(TOWER_TIMER_MULTIPLIERS).map(
    ([k, v]) => `\t${k} = ${v},`
  );
  return `local getConstructionDurationSeconds
do
	local BUILDING_TIMER_CURVES = {
${curveLines.join('\n')}
	}

	local TOWER_TIMER_MULTIPLIERS = {
${towerMultLines.join('\n')}
	}

	local function getBandRateForTargetLevel(curve, targetLevel)
		if targetLevel <= 1 then return 0 end
		if targetLevel <= 5 then return curve.bandRates[1] end
		if targetLevel <= 10 then return curve.bandRates[2] end
		if targetLevel <= 15 then return curve.bandRates[3] end
		if targetLevel <= 20 then return curve.bandRates[4] end
		if targetLevel <= 24 then return curve.bandRates[5] end
		return curve.bandRates[6]
	end

	local function roundInt(n)
		return math.floor(n + 0.5)
	end

	getConstructionDurationSeconds = function(kind, targetLevel, towerType)
		local curve = BUILDING_TIMER_CURVES[kind]
		if not curve or curve.baseSeconds <= 0 then return 0 end
		local lv = math.clamp(math.floor(targetLevel), 1, 25)
		local typeMult = (kind == "tower" and towerType and TOWER_TIMER_MULTIPLIERS[towerType]) or 1
		local current = curve.baseSeconds * typeMult
		for step = 2, lv do
			local rate = getBandRateForTargetLevel(curve, step)
			current = roundInt(current * (1 + rate))
		end
		return math.max(1, roundInt(current))
	end
end

local function getBandLabelForTargetLevel(targetLevel)
	if targetLevel <= 1 then return "Construção inicial" end
	if targetLevel <= 5 then return "Faixa Nv 1–5" end
	if targetLevel <= 10 then return "Faixa Nv 6–10" end
	if targetLevel <= 15 then return "Faixa Nv 11–15" end
	if targetLevel <= 20 then return "Faixa Nv 16–20" end
	if targetLevel <= 24 then return "Faixa Nv 21–24" end
	return "Marco Nv 25"
end

local function formatDurationCompact(totalSeconds)
	local s = math.max(0, math.ceil(totalSeconds))
	local days = math.floor(s / 86400)
	local remAfterDays = s % 86400
	local hours = math.floor(remAfterDays / 3600)
	local remAfterHours = remAfterDays % 3600
	local minutes = math.floor(remAfterHours / 60)
	local seconds = remAfterHours % 60
	if days > 0 then
		return hours > 0 and (tostring(days) .. "d " .. tostring(hours) .. "h") or (tostring(days) .. "d")
	end
	if hours > 0 then
		return minutes > 0 and (tostring(hours) .. "h " .. tostring(minutes) .. "m") or (tostring(hours) .. "h")
	end
	if minutes > 0 then
		return string.format("%dm %02ds", minutes, seconds)
	end
	return tostring(seconds) .. "s"
end

local function formatCountdownClock(remainingSeconds)
	local s = math.max(0, math.ceil(remainingSeconds))
	local days = math.floor(s / 86400)
	local remAfterDays = s % 86400
	local hours = math.floor(remAfterDays / 3600)
	local remAfterHours = remAfterDays % 3600
	local minutes = math.floor(remAfterHours / 60)
	local seconds = remAfterHours % 60
	if days > 0 then
		return string.format("%dd %02dh %02dm", days, hours, minutes)
	end
	if hours > 0 then
		return string.format("%02d:%02d:%02d", hours, minutes, seconds)
	end
	return string.format("%02d:%02d", minutes, seconds)
end`;
}

export function buildKingshotServerLuau(): string {
  const timerHelpers = buildLuaTimerHelpers();
  return `-- KingshotServer: Per-player isolated kingdom builder (Lv 1–25, 5 visual tiers, Castle-linked Wall)
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")
local Workspace = game:GetService("Workspace")
local Lighting = game:GetService("Lighting")

Players.CharacterAutoLoads = false

local function logInfo(msg)
	print("[Kingshot][Server] " .. tostring(msg))
end
local function logWarn(msg)
	warn("[Kingshot][Server][WARN] " .. tostring(msg))
end
local function logError(ctx, err)
	warn("[Kingshot][Server][ERROR] " .. tostring(ctx) .. ": " .. tostring(err))
end
logInfo("Servidor iniciado (CharacterAutoLoads = false).")

local remotes = ReplicatedStorage:FindFirstChild("KingshotRemotes") or Instance.new("Folder")
remotes.Name = "KingshotRemotes"
remotes.Parent = ReplicatedStorage

local function getRemote(name)
	local r = remotes:FindFirstChild(name)
	if not r then
		r = Instance.new("RemoteEvent")
		r.Name = name
		r.Parent = remotes
	end
	return r
end

local BuildPlotRE = getRemote("BuildPlot")
local UpgradePlotRE = getRemote("UpgradePlot")
local UpgradeFurnitureRE = getRemote("UpgradeFurniture")
local CancelConstructionRE = getRemote("CancelConstruction")
local SellTowerRE = getRemote("SellTower")
local TrainTroopRE = getRemote("TrainTroop")
local CollectIncomeRE = getRemote("CollectIncome")
local RequestSyncRE = getRemote("RequestSync")
local SyncStateRE = getRemote("SyncState")
local RequestLeaderboardRE = getRemote("RequestLeaderboard")
local LeaderboardDataRE = getRemote("LeaderboardData")
local RequestVisitKingdomRE = getRemote("RequestVisitKingdom")
local VisitKingdomDataRE = getRemote("VisitKingdomData")
local AllianceActionRE = getRemote("AllianceAction")
local AllianceStateRE = getRemote("AllianceState")
local ActionNoticeRE = getRemote("ActionNotice")
local AfkReturnRE = getRemote("AfkReturn")
local VisitWorldCastleRE = getRemote("VisitWorldCastle")

-- Clean any legacy shared mutable plot/wall folders so Workspace stays strictly static terrain
for _, child in ipairs(Workspace:GetChildren()) do
	local n = child.Name
	if n:match("^Plot_") or n == "KingshotCastleWall" or n == "KingshotPlotHits"
		or n:match("^WoodFence") or n:match("^LowWall") or n:match("^CastleWall")
		or n:match("^GatePost") or n:match("^GateTorch") or n:match("^GateArch")
		or n:match("^GatePortcullis") or n:match("^GateBanner") or n:match("^GateTower")
		or n:match("^GateSpire") or n:match("^GateFinial") or n:match("^GateLantern")
		or n:match("^Bastion") or n:match("^Wagon") or n:match("^Caravan")
		or n:match("^WallTorch") then
		child:Destroy()
	end
end

local TERRENO_UNLOCK_LV = 10
local GLOBAL_AREA_UNLOCK_LV = 5
local ALLIANCE_UNLOCK_LV = 10
local DEFAULT_MAX_BUILDERS = 1
local GAMEPASS_MAX_BUILDERS = 2
local INCOME_INTERVAL_SECONDS = 60
local MAX_AFK_SECONDS = 12 * 3600
local AUTOSAVE_INTERVAL_SECONDS = 60
local RANK_SAVE_COOLDOWN_SECONDS = 30
local GLOBAL_RANK_CACHE_TTL = 45

local function getVisualTier(lv)
	if lv <= 0 then return 0 end
	if lv < 5 then return 1 end
	if lv < 10 then return 2 end
	if lv < 15 then return 3 end
	if lv < 20 then return 4 end
	return 5
end

local TOWER_STATS = {
	arrow = { name = "Torre de Flecha", cost = 120, food = 40, dps = 24, range = 52, power = 180 },
	ballista = { name = "Torre da Besta", cost = 220, food = 60, dps = 46, range = 66, power = 340 },
	cannon = { name = "Torre de Canhão", cost = 380, food = 100, dps = 72, range = 58, power = 560 },
}

local RESOURCE_STATS = {
	windmill = { name = "Moinho de Trigo",      cost = 240, food = 40, power = 420, prodFood = 65, prodGold = 15 },
	sawmill  = { name = "Serraria da Floresta", cost = 280, food = 60, power = 460, prodFood = 0,  prodGold = 78 },
	smelter  = { name = "Fundição Real",        cost = 360, food = 80, power = 680, prodFood = 0,  prodGold = 92 },
}

local function getUpgradeCost(def, currentLv, st)
	local lv = math.max(0, currentLv)
	local mult = 1 + lv * 0.28 + math.pow(lv, 1.25) * 0.06
	local baseGold = def.kind == "keep" and 220 or (def.cost > 0 and def.cost or 120)
	local baseFood = def.kind == "keep" and 75 or (def.food > 0 and def.food or 40)
	if def.customizableResource and st and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
		local rSpec = RESOURCE_STATS[st.resourceKind]
		baseGold = rSpec.cost
		baseFood = rSpec.food
	end
	return math.floor(baseGold * mult + 0.5), math.floor(baseFood * mult + 0.5)
end

local function getTowerSellRefund(def, st)
	if not def or not st or (st.level or 0) <= 0 then
		return 0, 0
	end
	local baseGold, baseFood = 0, 0
	if def.kind == "tower" then
		local tSpec = TOWER_STATS[st.towerType or "arrow"] or TOWER_STATS.arrow
		baseGold = tSpec.cost
		baseFood = tSpec.food
	elseif def.customizableResource and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
		local rSpec = RESOURCE_STATS[st.resourceKind]
		baseGold = rSpec.cost
		baseFood = rSpec.food
	else
		return 0, 0
	end
	local totalGold = baseGold
	local totalFood = baseFood
	for lv = 1, st.level - 1 do
		local g, f = getUpgradeCost(def, lv, st)
		totalGold += g
		totalFood += f
	end
	return math.floor(totalGold * 0.5), math.floor(totalFood * 0.5)
end

${timerHelpers}

local function getServerNowEpoch()
	local ok, srvNow = pcall(function()
		return Workspace:GetServerTimeNow()
	end)
	return (ok and type(srvNow) == "number") and srvNow or os.time()
end

local TROOP_STATS = {
	archer = { name = "Arqueiro", cost = 60, food = 25, power = 90, dps = 10 },
	shield = { name = "Escudeiro", cost = 90, food = 35, power = 140, dps = 14 },
	knight = { name = "Cavaleiro", cost = 160, food = 60, power = 260, dps = 26 },
}

local PLOT_DEFS = {
	centro   = { label = "Centro da Vila",       kind = "keep",      x = 0,   z = 0,   cost = 0,   food = 0,  power = 900, maxLv = 25, startLv = 1, prodFood = 12, prodGold = 45 },
	cozinha  = { label = "Cozinha Real",         kind = "kitchen",   x = -36, z = -19, cost = 140, food = 0,  power = 260, maxLv = 25, startLv = 1, prodFood = 38, prodGold = 10, yaw = 0.42 },
	casa1    = { label = "Abrigo 1",             kind = "cottage",   x = 10,   z = -38, cost = 100, food = 30, power = 190, maxLv = 25, startLv = 1, prodFood = 0, prodGold = 18, yaw = -0.5 },
	casa2    = { label = "Abrigo 2",             kind = "cottage",   x = 40,  z = -22, cost = 100, food = 30, power = 190, maxLv = 25, startLv = 1, prodFood = 0, prodGold = 18, yaw = -0.38 },
	moinho   = { label = "Moinho de Trigo",      kind = "windmill",  x = -56, z = -62, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, prodFood = 65, prodGold = 15, yaw = 0.55 },
	salao    = { label = "Salão Real",           kind = "greathall", x = 0,   z = -68, cost = 320, food = 80, power = 780, maxLv = 25, startLv = 0, prodFood = 10, prodGold = 45 },
	serraria = { label = "Serraria da Floresta", kind = "sawmill",   x = 54,  z = -66, cost = 280, food = 60, power = 460, maxLv = 25, startLv = 0, prodFood = 0,  prodGold = 78, yaw = -0.45 },
	fundicao = { label = "Fundição Real",        kind = "smelter",   x = 80,  z = -30, cost = 360, food = 80, power = 680, maxLv = 25, startLv = 0, prodFood = 0,  prodGold = 92, yaw = -0.55 },
	quartel  = { label = "Quartel",              kind = "barracks",  x = -68, z = -20, cost = 260, food = 90, power = 820, maxLv = 25, startLv = 0, prodFood = 0,  prodGold = 20, yaw = 0.5 },
	casa3    = { label = "Abrigo 3",             kind = "cottage",   x = -66, z = 22,  cost = 130, food = 40, power = 220, maxLv = 25, startLv = 0, prodFood = 0,  prodGold = 24, yaw = 0.95 },
	casa4    = { label = "Abrigo 4",             kind = "cottage",   x = -40, z = 52,  cost = 130, food = 40, power = 220, maxLv = 25, startLv = 0, prodFood = 0,  prodGold = 24, yaw = 1.85 },
	torre1   = { label = "Torre Sul",            kind = "tower",     x = 6,   z = 54,  cost = 120, food = 40, power = 180, maxLv = 25, startLv = 1, towerType = "arrow", prodFood = 0, prodGold = 0, yaw = 0.2 },
	torre2   = { label = "Torre Oeste",          kind = "tower",     x = -32, z = 22,  cost = 120, food = 40, power = 180, maxLv = 25, startLv = 0, prodFood = 0, prodGold = 0, yaw = -0.7 },
	torre3   = { label = "Torre Leste",          kind = "tower",     x = 42.8,  z = 28,  cost = 120, food = 40, power = 180, maxLv = 25, startLv = 0, prodFood = 0, prodGold = 0, yaw = 0.08 },
	torre4   = { label = "Torre Noroeste",       kind = "tower",     x = -28, z = -68, cost = 120, food = 40, power = 180, maxLv = 25, startLv = 0, prodFood = 0, prodGold = 0, yaw = -0.9 },
	torre5   = { label = "Torre Nordeste",       kind = "tower",     x = 28,  z = -68, cost = 120, food = 40, power = 180, maxLv = 25, startLv = 0, prodFood = 0, prodGold = 0, yaw = 0.9 },
	terreno1 = { label = "Lote Oeste I",         kind = "windmill",  x = 2,   z = 118, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, zone = "terreno", customizableResource = true, prodFood = 65, prodGold = 15, yaw = 0.14 },
	terreno2 = { label = "Lote Oeste II",        kind = "smelter",   x = 26,  z = 118, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, zone = "terreno", customizableResource = true, prodFood = 0, prodGold = 92, yaw = -0.1 },
	terreno3 = { label = "Lote Sul Oeste",       kind = "sawmill",   x = 14,  z = 148, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, zone = "terreno", customizableResource = true, prodFood = 0, prodGold = 78, yaw = 3.02 },
	terreno4 = { label = "Lote Leste I",         kind = "sawmill",   x = 82,  z = 118, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, zone = "terreno", customizableResource = true, prodFood = 0, prodGold = 78, yaw = 0.08 },
	terreno5 = { label = "Lote Leste II",        kind = "windmill",  x = 106, z = 118, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, zone = "terreno", customizableResource = true, prodFood = 65, prodGold = 15, yaw = -0.16 },
	terreno6 = { label = "Lote Sul Leste",       kind = "smelter",   x = 94,  z = 148, cost = 240, food = 40, power = 420, maxLv = 25, startLv = 0, zone = "terreno", customizableResource = true, prodFood = 0, prodGold = 92, yaw = 3.28 },
	placar   = { label = "Praça dos Líderes",    kind = "leaderboard", x = -96, z = 118, cost = 0, food = 0, power = 0, maxLv = 25, startLv = 1, zone = "globais", prodFood = 0, prodGold = 0, yaw = 0.14 },
	alianca  = { label = "Sede da Aliança",      kind = "alliance",    x = -54, z = 118, cost = 0, food = 0, power = 0, maxLv = 25, startLv = 0, zone = "globais", prodFood = 0, prodGold = 0, yaw = -0.12 },
}

local INTERIOR_FURNITURE = {
	kitchen = {
		{ id = "forno",    name = "Forno",                startLv = 1, maxLv = 10, baseGold = 10, stepGold = 12, foodPerLv = 4, goldPerLv = 0, powerPerLv = 35 },
		{ id = "aparador", name = "Aparador",             startLv = 1, maxLv = 10, baseGold = 10, stepGold = 10, foodPerLv = 2, goldPerLv = 0, powerPerLv = 25 },
		{ id = "mesa",     name = "Mesa de Jantar",       startLv = 1, maxLv = 10, baseGold = 10, stepGold = 12, foodPerLv = 2, goldPerLv = 1, powerPerLv = 30 },
		{ id = "despensa", name = "Despensa",             startLv = 1, maxLv = 10, baseGold = 30, stepGold = 18, foodPerLv = 3, goldPerLv = 0, powerPerLv = 40 },
	},
	cottage = {
		{ id = "beliche",     name = "Beliche",              startLv = 1, maxLv = 10, baseGold = 15, stepGold = 14, foodPerLv = 0, goldPerLv = 4, powerPerLv = 30 },
		{ id = "mesa_abrigo", name = "Mesa Comunitária",     startLv = 1, maxLv = 10, baseGold = 12, stepGold = 12, foodPerLv = 1, goldPerLv = 2, powerPerLv = 25 },
		{ id = "suporte",     name = "Suporte de exposição", startLv = 0, maxLv = 10, baseGold = 10, stepGold = 12, foodPerLv = 0, goldPerLv = 2, powerPerLv = 25 },
		{ id = "armario",     name = "Baú & Despensa",       startLv = 0, maxLv = 10, baseGold = 20, stepGold = 16, foodPerLv = 1, goldPerLv = 3, powerPerLv = 35 },
	},
	barracks = {
		{ id = "beliche_tropa", name = "Beliche da Tropa",  startLv = 1, maxLv = 10, baseGold = 30, stepGold = 25, foodPerLv = 0, goldPerLv = 0, powerPerLv = 20, capPerLv = 3 },
		{ id = "suporte_armas", name = "Suporte de Armas",  startLv = 1, maxLv = 10, baseGold = 30, stepGold = 25, foodPerLv = 0, goldPerLv = 0, powerPerLv = 60 },
		{ id = "boneco",        name = "Boneco de Treino",  startLv = 0, maxLv = 10, baseGold = 25, stepGold = 20, foodPerLv = 0, goldPerLv = 0, powerPerLv = 45 },
		{ id = "mesa_comando",  name = "Mesa de Comando",   startLv = 0, maxLv = 10, baseGold = 40, stepGold = 30, foodPerLv = 0, goldPerLv = 0, powerPerLv = 15, capPerLv = 2 },
	},
	keep = {
		{ id = "trono",       name = "Trono Real",       startLv = 1, maxLv = 10, baseGold = 40, stepGold = 35, foodPerLv = 0, goldPerLv = 0, powerPerLv = 80 },
		{ id = "mesa_guerra", name = "Mesa de Guerra",   startLv = 1, maxLv = 10, baseGold = 35, stepGold = 30, foodPerLv = 0, goldPerLv = 2, powerPerLv = 40 },
		{ id = "cofre",       name = "Cofre Real",       startLv = 0, maxLv = 10, baseGold = 50, stepGold = 40, foodPerLv = 0, goldPerLv = 6, powerPerLv = 20 },
		{ id = "banquete",    name = "Mesa de Banquete", startLv = 0, maxLv = 10, baseGold = 35, stepGold = 30, foodPerLv = 5, goldPerLv = 0, powerPerLv = 20 },
	},
}

local function getFurnitureSpec(kind, furnitureId)
	local list = INTERIOR_FURNITURE[kind]
	if not list then return nil end
	for _, spec in ipairs(list) do
		if spec.id == furnitureId then return spec end
	end
	return nil
end

local function getFurnitureCostGold(spec, currentLv)
	local lv = math.max(0, math.floor(currentLv or 0))
	if lv == 0 then return spec.baseGold end
	return spec.baseGold + lv * spec.stepGold
end

-- Strictly isolated per-player kingdom state (keyed by player.UserId)
local playerStates = {}
local playerDirty = {}
local lastRankSavedAt = {}

local function getPlayerSaveStore()
	local ok, store = pcall(function()
		return DataStoreService:GetDataStore("KingshotPlayerSave_v1")
	end)
	if not ok then
		logWarn("DataStore KingshotPlayerSave_v1 indisponível: " .. tostring(store))
		return nil
	end
	return store
end

local function createInitialPlayerState()
	local plots = {}
	for id, def in pairs(PLOT_DEFS) do
		plots[id] = { level = def.startLv, towerType = def.towerType, resourceKind = nil }
	end
	return {
		plots = plots,
		troops = { archer = 2, shield = 1, knight = 0 },
		wallTier = 1,
		maxBuilders = DEFAULT_MAX_BUILDERS,
		incomeCarryGold = 0,
		incomeCarryFood = 0,
	}
end

local function getPlayerMaxBuilders(pState)
	local m = pState and pState.maxBuilders or DEFAULT_MAX_BUILDERS
	return math.max(DEFAULT_MAX_BUILDERS, math.floor(m))
end

local function getPlotDisplayName(plotId, def, st)
	if not def then return tostring(plotId) end
	if def.customizableResource and st then
		local rKind = st.resourceKind or (st.construction and st.construction.pendingResourceKind)
		if rKind and RESOURCE_STATS[rKind] then return RESOURCE_STATS[rKind].name end
	elseif def.kind == "tower" and st then
		local tType = st.towerType or (st.construction and st.construction.pendingTowerType)
		if tType and TOWER_STATS[tType] then return TOWER_STATS[tType].name end
	end
	return def.label
end

local REQUIRED_BASE_RESOURCES = { "moinho", "serraria", "fundicao" }

local function getMandatoryOnboardingState(pState)
	local completed = 0
	local activeBuildId = nil
	local nextTargetId = nil
	for _, id in ipairs(REQUIRED_BASE_RESOURCES) do
		local st = pState and pState.plots and pState.plots[id]
		if st and (st.level or 0) >= 1 then
			completed += 1
		elseif st and st.construction then
			if not activeBuildId then activeBuildId = id end
		elseif not nextTargetId then
			nextTargetId = id
		end
	end
	local total = #REQUIRED_BASE_RESOURCES
	local active = completed < total
	local focusId = active and ((not activeBuildId and nextTargetId) or activeBuildId) or nil
	return {
		active = active,
		completed = completed,
		total = total,
		activeBuildId = activeBuildId,
		nextTargetId = active and not activeBuildId and nextTargetId or nil,
		focusId = focusId,
	}
end

local function getOnboardingBlockReason(pState, plotId, action)
	local ob = getMandatoryOnboardingState(pState)
	if not ob.active then return nil end
	local focusDef = ob.focusId and PLOT_DEFS[ob.focusId]
	local focusLabel = focusDef and focusDef.label or "Moinho de Trigo"
	local progTag = tostring(ob.completed) .. "/" .. tostring(ob.total)
	if action == "upgrade" then
		if ob.activeBuildId then
			return "Primeiros passos (" .. progTag .. "): aguarde a conclusão de " .. focusLabel .. " antes de evoluir construções."
		end
		return "Primeiros passos (" .. progTag .. "): construa primeiro " .. focusLabel .. " na Base antes de evoluir outras construções."
	end
	if ob.activeBuildId and plotId ~= ob.activeBuildId then
		return "Primeiros passos (" .. progTag .. "): aguarde a conclusão de " .. focusLabel .. " antes de construir outro local."
	end
	if ob.nextTargetId and plotId ~= ob.nextTargetId then
		return "Primeiros passos (" .. progTag .. "): siga o indicador brilhante e construa " .. focusLabel .. " primeiro."
	end
	return nil
end

local function countActiveConstructions(pState)
	if not pState or not pState.plots then return 0, nil end
	local count = 0
	local soonest = nil
	for id, st in pairs(pState.plots) do
		local c = st.construction
		if c then
			count += 1
			if not soonest or (c.endsAt or 0) < (soonest.endsAt or 0) then
				soonest = { plotId = id, def = PLOT_DEFS[id], st = st, c = c }
			end
		end
	end
	return count, soonest
end

local function computeResourceRatesPerMinute(pState)
	local foodPerMin, goldPerMin = 0, 0
	if not pState or not pState.plots then return 0, 0 end
	for id, st in pairs(pState.plots) do
		local def = PLOT_DEFS[id]
		if def and (st.level or 0) > 0 and def.kind ~= "leaderboard" and def.kind ~= "alliance" and def.kind ~= "tower" then
			local mult = 1 + (st.level - 1) * 0.22
			if def.customizableResource and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
				local rSpec = RESOURCE_STATS[st.resourceKind]
				foodPerMin += math.floor((rSpec.prodFood or 0) * mult + 0.5)
				goldPerMin += math.floor((rSpec.prodGold or 0) * mult + 0.5)
			else
				foodPerMin += math.floor((def.prodFood or 0) * mult + 0.5)
				goldPerMin += math.floor((def.prodGold or 0) * mult + 0.5)
			end
			local furnList = INTERIOR_FURNITURE[def.kind]
			if furnList and typeof(st.furnitureLevels) == "table" then
				for _, fSpec in ipairs(furnList) do
					local fLv = math.max(fSpec.startLv, math.min(fSpec.maxLv, math.floor(tonumber(st.furnitureLevels[fSpec.id]) or fSpec.startLv)))
					local extra = math.max(0, fLv - fSpec.startLv)
					if extra > 0 then
						foodPerMin += extra * (fSpec.foodPerLv or 0)
						goldPerMin += extra * (fSpec.goldPerLv or 0)
					end
				end
			end
		end
	end
	return foodPerMin, goldPerMin
end

local function applyPassiveIncome(player, pState, elapsedSeconds)
	local stats = player:FindFirstChild("leaderstats")
	if not stats or not pState then return 0, 0 end
	local dt = math.max(0, elapsedSeconds or 0)
	if dt <= 0 then return 0, 0 end
	local foodPerMin, goldPerMin = computeResourceRatesPerMinute(pState)
	if foodPerMin <= 0 and goldPerMin <= 0 then return 0, 0 end
	local carryG = (pState.incomeCarryGold or 0) + (goldPerMin * dt) / INCOME_INTERVAL_SECONDS
	local carryF = (pState.incomeCarryFood or 0) + (foodPerMin * dt) / INCOME_INTERVAL_SECONDS
	local gainG = math.floor(carryG + 1e-9)
	local gainF = math.floor(carryF + 1e-9)
	pState.incomeCarryGold = math.max(0, carryG - gainG)
	pState.incomeCarryFood = math.max(0, carryF - gainF)
	if gainG > 0 then stats.Ouro.Value += gainG end
	if gainF > 0 then stats.Comida.Value += gainF end
	return gainG, gainF
end

local function sendPlayerState(player)
	local pState = playerStates[player.UserId]
	if not pState then return end
	SyncStateRE:FireClient(player, pState.plots, pState.troops, pState.wallTier, getPlayerMaxBuilders(pState))
	-- Números do painel "Bônus da Cidade" (os mesmos da web)
	local foodPerMin, goldPerMin = computeResourceRatesPerMinute(pState)
	player:SetAttribute("ProducaoComida", foodPerMin)
	player:SetAttribute("ProducaoOuro", goldPerMin)
	local towerDps = 0
	for _, st in pairs(pState.plots) do
		local tower = st.towerType and TOWER_STATS[st.towerType]
		if tower and (st.level or 0) > 0 then
			towerDps += math.floor(tower.dps * (1 + (st.level - 1) * 0.25) + 0.5)
		end
	end
	player:SetAttribute("DpsTorres", towerDps)
	local army = pState.troops or {}
	player:SetAttribute("DpsTropas", (army.archer or 0) * TROOP_STATS.archer.dps
		+ (army.shield or 0) * TROOP_STATS.shield.dps
		+ (army.knight or 0) * TROOP_STATS.knight.dps)
	-- O Script da coleta lê o nível do Castelo por aqui
	player:SetAttribute("CasteloNivel", (pState.plots.centro and pState.plots.centro.level) or 1)
	-- Força das tropas para os ataques do Mundo (o Script KingshotColeta confere)
	local troops = pState.troops or {}
	player:SetAttribute("ForcaTropas", (troops.archer or 0) * TROOP_STATS.archer.power
		+ (troops.shield or 0) * TROOP_STATS.shield.power
		+ (troops.knight or 0) * TROOP_STATS.knight.power)
end

local function markPlayerDirty(player)
	if player then
		playerDirty[player.UserId] = true
	end
end

local function applyCompletedConstruction(player, pState, plotId, def, st, c)
	local stats = player:FindFirstChild("leaderstats")
	if not stats then return "" end
	local prevLv = st.level or 0
	local prevTier = getVisualTier(prevLv)
	local targetLv = math.clamp(c.targetLevel or (prevLv + 1), 1, def.maxLv)

	st.level = targetLv
	if prevLv <= 0 then
		st.towerType = c.pendingTowerType
		st.resourceKind = c.pendingResourceKind
		if c.pendingTowerType and TOWER_STATS[c.pendingTowerType] then
			stats.Poder.Value += TOWER_STATS[c.pendingTowerType].power
		elseif c.pendingResourceKind and RESOURCE_STATS[c.pendingResourceKind] then
			stats.Poder.Value += RESOURCE_STATS[c.pendingResourceKind].power
		else
			stats.Poder.Value += def.power
		end
	else
		local nextTier = getVisualTier(targetLv)
		local basePower = def.power
		if def.customizableResource and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
			basePower = RESOURCE_STATS[st.resourceKind].power
		elseif def.kind == "tower" and st.towerType and TOWER_STATS[st.towerType] then
			basePower = TOWER_STATS[st.towerType].power
		end
		stats.Poder.Value += math.floor(basePower * 0.22)
		if def.kind == "keep" then
			pState.wallTier = math.max(1, nextTier)
			if nextTier ~= prevTier then
				stats.Poder.Value += 450
			end
		end
	end
	st.construction = nil

	local displayName = getPlotDisplayName(plotId, def, st)
	if def.kind == "keep" and targetLv == TERRENO_UNLOCK_LV then
		return displayName .. " Nv " .. tostring(targetLv) .. " concluído! Terreno externo liberado!"
	elseif prevLv <= 0 then
		return displayName .. " construído!"
	else
		return displayName .. " Nv " .. tostring(targetLv) .. " concluído!"
	end
end

local function processExpiredConstructions()
	local nowEpoch = getServerNowEpoch()
	for _, player in ipairs(Players:GetPlayers()) do
		local pState = playerStates[player.UserId]
		if pState and pState.plots then
			local completedAny = false
			local lastMsg = nil
			for plotId, st in pairs(pState.plots) do
				local c = st.construction
				if c and nowEpoch >= (c.endsAt or 0) then
					local def = PLOT_DEFS[plotId]
					if def then
						lastMsg = applyCompletedConstruction(player, pState, plotId, def, st, c)
						completedAny = true
					else
						st.construction = nil
						completedAny = true
					end
				end
			end
			if completedAny then
				markPlayerDirty(player)
				sendPlayerState(player)
				if lastMsg and lastMsg ~= "" then
					ActionNoticeRE:FireClient(player, "info", lastMsg)
				end
			end
		end
	end
end

local function getPlayerState(player)
	if not player then return nil end
	local pState = playerStates[player.UserId]
	if not pState then
		pState = createInitialPlayerState()
		playerStates[player.UserId] = pState
	end
	return pState
end

local function savePlayerData(player)
	local pState = playerStates[player.UserId]
	local stats = player:FindFirstChild("leaderstats")
	if not pState or not stats then return false end
	local store = getPlayerSaveStore()
	if not store then return false end
	local payload = {
		version = 1,
		savedAt = os.time(),
		gold = math.max(0, math.floor(stats.Ouro.Value)),
		food = math.max(0, math.floor(stats.Comida.Value)),
		power = math.max(0, math.floor(stats.Poder.Value)),
		wallTier = math.max(1, math.floor(pState.wallTier or 1)),
		maxBuilders = getPlayerMaxBuilders(pState),
		incomeCarryGold = pState.incomeCarryGold or 0,
		incomeCarryFood = pState.incomeCarryFood or 0,
		troops = pState.troops,
		plots = pState.plots,
	}
	local ok, saveErr = pcall(function()
		store:SetAsync("u_" .. tostring(player.UserId), payload)
	end)
	if ok then
		playerDirty[player.UserId] = false
	else
		logError("savePlayerData(" .. tostring(player.UserId) .. ")", saveErr)
	end
	return ok
end

local function applyLoadedSaveAndAfk(player, pState, stats, saved)
	if typeof(saved) ~= "table" or typeof(saved.plots) ~= "table" then return end
	for id, def in pairs(PLOT_DEFS) do
		local rp = saved.plots[id]
		if typeof(rp) == "table" then
			local lv = math.clamp(math.floor(tonumber(rp.level) or def.startLv), 0, def.maxLv)
			local tType = (typeof(rp.towerType) == "string" and TOWER_STATS[rp.towerType]) and rp.towerType or nil
			local rKind = (typeof(rp.resourceKind) == "string" and RESOURCE_STATS[rp.resourceKind]) and rp.resourceKind or nil
			local cData = nil
			if typeof(rp.construction) == "table" and tonumber(rp.construction.endsAt) then
				cData = {
					targetLevel = math.clamp(math.floor(tonumber(rp.construction.targetLevel) or (lv + 1)), 1, def.maxLv),
					startedAt = tonumber(rp.construction.startedAt) or os.time(),
					endsAt = tonumber(rp.construction.endsAt) or os.time(),
					durationSeconds = math.max(1, math.floor(tonumber(rp.construction.durationSeconds) or 1)),
					costGold = math.max(0, math.floor(tonumber(rp.construction.costGold) or 0)),
					costFood = math.max(0, math.floor(tonumber(rp.construction.costFood) or 0)),
					pendingTowerType = (typeof(rp.construction.pendingTowerType) == "string" and TOWER_STATS[rp.construction.pendingTowerType]) and rp.construction.pendingTowerType or nil,
					pendingResourceKind = (typeof(rp.construction.pendingResourceKind) == "string" and RESOURCE_STATS[rp.construction.pendingResourceKind]) and rp.construction.pendingResourceKind or nil,
				}
			end
			local furnLevels = nil
			if typeof(rp.furnitureLevels) == "table" and INTERIOR_FURNITURE[def.kind] then
				furnLevels = {}
				for _, fSpec in ipairs(INTERIOR_FURNITURE[def.kind]) do
					local raw = tonumber(rp.furnitureLevels[fSpec.id])
					if raw then
						furnLevels[fSpec.id] = math.clamp(math.floor(raw), fSpec.startLv, fSpec.maxLv)
					end
				end
			end
			pState.plots[id] = {
				level = lv,
				towerType = tType,
				resourceKind = rKind,
				construction = cData,
				furnitureLevels = furnLevels,
			}
		end
	end
	if typeof(saved.troops) == "table" then
		pState.troops = {
			archer = math.max(0, math.floor(tonumber(saved.troops.archer) or 2)),
			shield = math.max(0, math.floor(tonumber(saved.troops.shield) or 1)),
			knight = math.max(0, math.floor(tonumber(saved.troops.knight) or 0)),
		}
	end
	pState.wallTier = math.max(1, math.floor(tonumber(saved.wallTier) or 1))
	pState.maxBuilders = math.max(DEFAULT_MAX_BUILDERS, math.floor(tonumber(saved.maxBuilders) or DEFAULT_MAX_BUILDERS))
	pState.incomeCarryGold = math.max(0, tonumber(saved.incomeCarryGold) or 0)
	pState.incomeCarryFood = math.max(0, tonumber(saved.incomeCarryFood) or 0)
	stats.Ouro.Value = math.max(0, math.floor(tonumber(saved.gold) or 900))
	stats.Comida.Value = math.max(0, math.floor(tonumber(saved.food) or 240))
	stats.Poder.Value = math.max(0, math.floor(tonumber(saved.power) or 2040))

	local nowEpoch = getServerNowEpoch()
	local savedAt = tonumber(saved.savedAt) or nowEpoch
	local rawElapsed = math.max(0, nowEpoch - savedAt)
	local cappedElapsed = math.min(rawElapsed, MAX_AFK_SECONDS)

	local completedCount = 0
	for plotId, st in pairs(pState.plots) do
		local c = st.construction
		if c and nowEpoch >= (c.endsAt or 0) then
			local def = PLOT_DEFS[plotId]
			if def then
				applyCompletedConstruction(player, pState, plotId, def, st, c)
				completedCount += 1
			else
				st.construction = nil
			end
		end
	end

	local gainG, gainF = applyPassiveIncome(player, pState, cappedElapsed)
	if (rawElapsed >= 30 and (gainG > 0 or gainF > 0)) or completedCount > 0 then
		local _, goldPerMin = computeResourceRatesPerMinute(pState)
		local payload = {
			elapsed = cappedElapsed,
			maxSeconds = MAX_AFK_SECONDS,
			capped = rawElapsed > MAX_AFK_SECONDS,
			gold = gainG,
			food = gainF,
			completed = completedCount,
			goldPerHour = math.floor(goldPerMin * 60 + 0.5),
			keepLv = (pState.plots.centro and pState.plots.centro.level) or 1,
		}
		task.delay(1.2, function()
			if player.Parent then
				AfkReturnRE:FireClient(player, payload)
			end
		end)
	end
end

local function setupPlayer(player)
	if not playerStates[player.UserId] then
		playerStates[player.UserId] = createInitialPlayerState()
	end

	local stats = player:FindFirstChild("leaderstats")
	if not stats then
		stats = Instance.new("Folder")
		stats.Name = "leaderstats"
		stats.Parent = player

		local gold = Instance.new("IntValue")
		gold.Name = "Ouro"
		gold.Value = 900
		gold.Parent = stats

		local food = Instance.new("IntValue")
		food.Name = "Comida"
		food.Value = 240
		food.Parent = stats

		local power = Instance.new("IntValue")
		power.Name = "Poder"
		power.Value = 2040
		power.Parent = stats
	end

	task.spawn(function()
		local store = getPlayerSaveStore()
		if store then
			local ok, saved = pcall(function()
				return store:GetAsync("u_" .. tostring(player.UserId))
			end)
			if not ok then
				logError("loadPlayerData(" .. tostring(player.UserId) .. ")", saved)
			elseif saved and player.Parent then
				applyLoadedSaveAndAfk(player, playerStates[player.UserId], stats, saved)
			end
			-- Ouro e comida já são os salvos: a coleta pode entregar a carga
			if ok and player.Parent then player:SetAttribute("DadosCarregados", true) end
		else
			player:SetAttribute("DadosCarregados", true)
		end
		if player.Parent then
			logInfo("Estado sincronizado para " .. tostring(player.Name) .. " (UserId=" .. tostring(player.UserId) .. ").")
			sendPlayerState(player)
		end
	end)
end

Players.PlayerAdded:Connect(setupPlayer)
for _, p in ipairs(Players:GetPlayers()) do
	setupPlayer(p)
end

RequestSyncRE.OnServerEvent:Connect(function(player)
	sendPlayerState(player)
end)

BuildPlotRE.OnServerEvent:Connect(function(player, plotId, choice)
	if typeof(plotId) ~= "string" then return end
	local def = PLOT_DEFS[plotId]
	local pState = getPlayerState(player)
	local st = pState and pState.plots[plotId]
	local stats = player:FindFirstChild("leaderstats")
	if not def or not st or not stats or st.level > 0 or st.construction then return end
	if def.zone == "terreno" and ((pState.plots.centro and pState.plots.centro.level) or 1) < TERRENO_UNLOCK_LV then
		logWarn("BuildPlot recusado (" .. plotId .. "): Terreno bloqueado para " .. player.Name)
		return
	end
	if def.zone == "globais" then
		logWarn("BuildPlot recusado (" .. plotId .. "): zona globais não construtível")
		return
	end

	local activeCount, busy = countActiveConstructions(pState)
	local maxBuilders = getPlayerMaxBuilders(pState)
	if activeCount >= maxBuilders then
		local busyLabel = busy and getPlotDisplayName(busy.plotId, busy.def, busy.st) or "Obra"
		local remSec = busy and math.max(0, (busy.c.endsAt or 0) - getServerNowEpoch()) or 0
		logWarn("BuildPlot recusado (" .. plotId .. "): construtor ocupado (" .. busyLabel .. ")")
		ActionNoticeRE:FireClient(
			player,
			"warn",
			"Construtor ocupado (" .. tostring(activeCount) .. "/" .. tostring(maxBuilders) .. "): " .. busyLabel .. " (" .. formatCountdownClock(remSec) .. "). Aguarde ou cancele a obra atual."
		)
		return
	end

	local obBlock = getOnboardingBlockReason(pState, plotId, "build")
	if obBlock then
		logWarn("BuildPlot bloqueado pelo tutorial (" .. plotId .. "): " .. tostring(obBlock))
		ActionNoticeRE:FireClient(player, "warn", obBlock)
		return
	end

	local costGold, costFood = def.cost, def.food
	local chosenTower = nil
	local chosenResource = nil
	local timerKind = def.kind
	if def.kind == "tower" then
		chosenTower = (typeof(choice) == "string" and TOWER_STATS[choice]) and choice or "arrow"
		costGold = TOWER_STATS[chosenTower].cost
		costFood = TOWER_STATS[chosenTower].food
	elseif def.customizableResource then
		chosenResource = (typeof(choice) == "string" and RESOURCE_STATS[choice]) and choice or "windmill"
		costGold = RESOURCE_STATS[chosenResource].cost
		costFood = RESOURCE_STATS[chosenResource].food
		timerKind = chosenResource
	end

	if stats.Ouro.Value < costGold or stats.Comida.Value < costFood then
		logWarn("BuildPlot recusado (" .. plotId .. "): recursos insuficientes (precisa " .. tostring(costGold) .. " ouro / " .. tostring(costFood) .. " comida)")
		ActionNoticeRE:FireClient(player, "warn", "Recursos insuficientes para construir " .. tostring(def.label) .. ".")
		return
	end
	stats.Ouro.Value -= costGold
	stats.Comida.Value -= costFood

	local duration = getConstructionDurationSeconds(timerKind, 1, chosenTower)
	local nowEpoch = getServerNowEpoch()
	local c = {
		targetLevel = 1,
		startedAt = nowEpoch,
		endsAt = nowEpoch + duration,
		durationSeconds = duration,
		costGold = costGold,
		costFood = costFood,
		pendingTowerType = chosenTower,
		pendingResourceKind = chosenResource,
	}
	if duration <= 0 then
		applyCompletedConstruction(player, pState, plotId, def, st, c)
	else
		st.construction = c
	end

	markPlayerDirty(player)
	sendPlayerState(player)
end)

UpgradeFurnitureRE.OnServerEvent:Connect(function(player, plotId, furnitureId)
	if typeof(plotId) ~= "string" or typeof(furnitureId) ~= "string" then return end
	local def = PLOT_DEFS[plotId]
	local pState = getPlayerState(player)
	local st = pState and pState.plots[plotId]
	local stats = player:FindFirstChild("leaderstats")
	if not def or not st or not stats or (st.level or 0) <= 0 or st.construction then return end
	local fSpec = getFurnitureSpec(def.kind, furnitureId)
	if not fSpec then
		logWarn("UpgradeFurniture recusado: mobília inválida (" .. tostring(furnitureId) .. ") em " .. tostring(plotId))
		return
	end
	st.furnitureLevels = (typeof(st.furnitureLevels) == "table") and st.furnitureLevels or {}
	local curLv = math.clamp(math.floor(tonumber(st.furnitureLevels[furnitureId]) or fSpec.startLv), fSpec.startLv, fSpec.maxLv)
	if curLv >= fSpec.maxLv then
		ActionNoticeRE:FireClient(player, "warn", fSpec.name .. " já está no nível máximo.")
		return
	end
	local costGold = getFurnitureCostGold(fSpec, curLv)
	if stats.Ouro.Value < costGold then
		logWarn("UpgradeFurniture recusado (" .. plotId .. "/" .. furnitureId .. "): ouro insuficiente (" .. tostring(stats.Ouro.Value) .. "/" .. tostring(costGold) .. ")")
		ActionNoticeRE:FireClient(player, "warn", "Ouro insuficiente para " .. fSpec.name .. " (" .. tostring(costGold) .. " Ouro).")
		return
	end
	stats.Ouro.Value -= costGold
	local nextLv = curLv + 1
	st.furnitureLevels[furnitureId] = nextLv
	stats.Poder.Value += fSpec.powerPerLv
	local verb = (curLv == 0) and "construído" or ("aprimorado para Nv. " .. tostring(nextLv))
	logInfo("Mobília " .. fSpec.name .. " (" .. plotId .. ") " .. verb .. " por " .. player.Name)
	markPlayerDirty(player)
	sendPlayerState(player)
	ActionNoticeRE:FireClient(player, "info", fSpec.name .. " " .. verb .. "!")
end)

UpgradePlotRE.OnServerEvent:Connect(function(player, plotId)
	if typeof(plotId) ~= "string" then return end
	local def = PLOT_DEFS[plotId]
	local pState = getPlayerState(player)
	local st = pState and pState.plots[plotId]
	local stats = player:FindFirstChild("leaderstats")
	if not def or not st or not stats or st.level <= 0 or st.level >= def.maxLv or st.construction then return end
	if def.zone == "globais" then return end

	local activeCount, busy = countActiveConstructions(pState)
	local maxBuilders = getPlayerMaxBuilders(pState)
	if activeCount >= maxBuilders then
		local busyLabel = busy and getPlotDisplayName(busy.plotId, busy.def, busy.st) or "Obra"
		local remSec = busy and math.max(0, (busy.c.endsAt or 0) - getServerNowEpoch()) or 0
		logWarn("UpgradePlot recusado (" .. plotId .. "): construtor ocupado (" .. busyLabel .. ")")
		ActionNoticeRE:FireClient(
			player,
			"warn",
			"Construtor ocupado (" .. tostring(activeCount) .. "/" .. tostring(maxBuilders) .. "): " .. busyLabel .. " (" .. formatCountdownClock(remSec) .. "). Aguarde ou cancele a obra atual."
		)
		return
	end

	local obBlock = getOnboardingBlockReason(pState, plotId, "upgrade")
	if obBlock then
		logWarn("UpgradePlot bloqueado pelo tutorial (" .. plotId .. "): " .. tostring(obBlock))
		ActionNoticeRE:FireClient(player, "warn", obBlock)
		return
	end

	local costGold, costFood = getUpgradeCost(def, st.level, st)
	if stats.Ouro.Value < costGold or stats.Comida.Value < costFood then
		logWarn("UpgradePlot recusado (" .. plotId .. "): recursos insuficientes (precisa " .. tostring(costGold) .. " ouro / " .. tostring(costFood) .. " comida)")
		ActionNoticeRE:FireClient(player, "warn", "Recursos insuficientes para melhorar " .. tostring(def.label) .. ".")
		return
	end

	stats.Ouro.Value -= costGold
	stats.Comida.Value -= costFood

	local timerKind = (def.customizableResource and st.resourceKind) and st.resourceKind or def.kind
	local targetLv = st.level + 1
	local duration = getConstructionDurationSeconds(timerKind, targetLv, st.towerType)
	local nowEpoch = getServerNowEpoch()
	local c = {
		targetLevel = targetLv,
		startedAt = nowEpoch,
		endsAt = nowEpoch + duration,
		durationSeconds = duration,
		costGold = costGold,
		costFood = costFood,
		pendingTowerType = st.towerType,
		pendingResourceKind = st.resourceKind,
	}
	if duration <= 0 then
		applyCompletedConstruction(player, pState, plotId, def, st, c)
	else
		st.construction = c
	end

	markPlayerDirty(player)
	sendPlayerState(player)
end)

CancelConstructionRE.OnServerEvent:Connect(function(player, plotId)
	if typeof(plotId) ~= "string" then return end
	local pState = getPlayerState(player)
	local st = pState and pState.plots[plotId]
	local stats = player:FindFirstChild("leaderstats")
	if not st or not stats or not st.construction then return end

	local c = st.construction
	stats.Ouro.Value += math.max(0, math.floor(c.costGold or 0))
	stats.Comida.Value += math.max(0, math.floor(c.costFood or 0))
	st.construction = nil
	markPlayerDirty(player)
	sendPlayerState(player)
	ActionNoticeRE:FireClient(player, "info", "Obra cancelada (reembolso 100%).")
end)

local function isCoreBaseResourceDef(def)
	if not def or def.customizableResource then return false end
	if (def.zone or "base") ~= "base" then return false end
	return def.kind == "windmill" or def.kind == "sawmill" or def.kind == "smelter"
end

SellTowerRE.OnServerEvent:Connect(function(player, plotId)
	if typeof(plotId) ~= "string" then return end
	local def = PLOT_DEFS[plotId]
	local pState = getPlayerState(player)
	local st = pState and pState.plots[plotId]
	local stats = player:FindFirstChild("leaderstats")
	if not def or not st or not stats or st.level <= 0 or st.construction then return end

	local isTower = (def.kind == "tower")
	local isCustomRes = (def.customizableResource == true and st.resourceKind ~= nil and RESOURCE_STATS[st.resourceKind] ~= nil)
	if not isTower and not isCustomRes then
		if isCoreBaseResourceDef(def) then
			logWarn("SellTower bloqueado (" .. plotId .. "): construção essencial da Base")
			ActionNoticeRE:FireClient(player, "warning", "Venda bloqueada: construção essencial de recursos da Base.")
		end
		return
	end

	local refundGold, refundFood = getTowerSellRefund(def, st)
	local basePower = 0
	if isTower then
		local tSpec = TOWER_STATS[st.towerType or "arrow"] or TOWER_STATS.arrow
		basePower = tSpec.power
	else
		basePower = RESOURCE_STATS[st.resourceKind].power
	end
	local powerLost = math.floor(basePower * (1 + (st.level - 1) * 0.22))

	stats.Ouro.Value += refundGold
	stats.Comida.Value += refundFood
	stats.Poder.Value = math.max(0, stats.Poder.Value - powerLost)

	st.level = 0
	st.towerType = nil
	st.resourceKind = nil

	markPlayerDirty(player)
	sendPlayerState(player)
end)

TrainTroopRE.OnServerEvent:Connect(function(player, troopType, rawQty)
	if typeof(troopType) ~= "string" then return end
	local spec = TROOP_STATS[troopType]
	local pState = getPlayerState(player)
	local stats = player:FindFirstChild("leaderstats")
	if not spec or not pState or not stats then return end
	local qSt = pState.plots.quartel
	local qLv = (qSt and qSt.level) or 0
	if qLv <= 0 then
		ActionNoticeRE:FireClient(player, "warn", "Construa o Quartel para liberar o treinamento de tropas.")
		return
	end
	local cap = math.floor(13 + qLv * 4.4 + 0.5)
	local furn = (typeof(qSt.furnitureLevels) == "table") and qSt.furnitureLevels or {}
	for _, fSpec in ipairs(INTERIOR_FURNITURE.barracks) do
		local fLv = math.clamp(math.floor(tonumber(furn[fSpec.id]) or fSpec.startLv), fSpec.startLv, fSpec.maxLv)
		cap += (fLv - fSpec.startLv) * (fSpec.capPerLv or 0)
	end
	local qty = math.clamp(math.floor(tonumber(rawQty) or 1), 1, cap)
	local totalGold = spec.cost * qty
	local totalFood = spec.food * qty
	if stats.Ouro.Value < totalGold or stats.Comida.Value < totalFood then
		ActionNoticeRE:FireClient(player, "warn", "Recursos insuficientes para treinar " .. tostring(qty) .. "x " .. spec.name .. ".")
		return
	end

	stats.Ouro.Value -= totalGold
	stats.Comida.Value -= totalFood
	stats.Poder.Value += spec.power * qty
	pState.troops[troopType] = (pState.troops[troopType] or 0) + qty
	ActionNoticeRE:FireClient(player, "info", tostring(qty) .. "x " .. spec.name .. " treinados no Quartel!")
	markPlayerDirty(player)
	sendPlayerState(player)
end)

-- Manual collect disabled: resources are produced automatically from built resource buildings (AFK up to 12h)
CollectIncomeRE.OnServerEvent:Connect(function() end)

-- === GLOBAL LEADERBOARDS (OrderedDataStore with live server-player fallback, zero fake bots) ===
local function getOrderedStore(cat)
	local ok, store = pcall(function()
		return DataStoreService:GetOrderedDataStore("KingshotRank_" .. cat)
	end)
	if not ok then
		logWarn("OrderedDataStore KingshotRank_" .. tostring(cat) .. " indisponível: " .. tostring(store))
		return nil
	end
	return store
end

local function getSnapshotStore()
	local ok, store = pcall(function()
		return DataStoreService:GetDataStore("KingshotKingdomSnap_v1")
	end)
	if not ok then
		logWarn("DataStore KingshotKingdomSnap_v1 indisponível: " .. tostring(store))
		return nil
	end
	return store
end

local function buildKingdomSnapshot(userId, displayName, pState, stats)
	local keepLv = (pState.plots.centro and pState.plots.centro.level) or 1
	return {
		userId = userId,
		name = displayName,
		keepLv = keepLv,
		wallLevel = pState.wallLevel or keepLv,
		wallBuilt = pState.wallBuilt and true or false,
		power = math.floor(stats.Poder.Value),
		plots = pState.plots,
	}
end

-- 60s in-memory snapshot cache prevents repeated DataStore reads when 16 players browse the Leaderboard
local SNAPSHOT_CACHE_TTL = 60
local SNAPSHOT_CACHE_MAX = 128
local snapshotCache = {}
local snapshotCacheCount = 0

local function setCachedSnapshot(userId, snap)
	local key = tostring(userId)
	if not snapshotCache[key] then
		if snapshotCacheCount >= SNAPSHOT_CACHE_MAX then
			local now = os.clock()
			for k, entry in pairs(snapshotCache) do
				if entry.expiresAt <= now then
					snapshotCache[k] = nil
					snapshotCacheCount -= 1
				end
			end
			if snapshotCacheCount >= SNAPSHOT_CACHE_MAX then
				local firstKey = next(snapshotCache)
				if firstKey then
					snapshotCache[firstKey] = nil
					snapshotCacheCount -= 1
				end
			end
		end
		snapshotCacheCount += 1
	end
	snapshotCache[key] = { data = snap, expiresAt = os.clock() + SNAPSHOT_CACHE_TTL }
end

local function getCachedSnapshot(userId)
	local key = tostring(userId)
	local entry = snapshotCache[key]
	if entry and entry.expiresAt > os.clock() then
		return entry.data
	end
	if entry then
		snapshotCache[key] = nil
		snapshotCacheCount -= 1
	end
	return nil
end

local function savePlayerRankings(player)
	local stats = player:FindFirstChild("leaderstats")
	local pState = playerStates[player.UserId]
	if not stats or not pState then return end
	local keepLv = (pState.plots.centro and pState.plots.centro.level) or 1
	local pairsToSave = {
		{ "poder", math.floor(stats.Poder.Value) },
		{ "castelo", math.floor(keepLv) },
	}
	for _, entry in ipairs(pairsToSave) do
		local store = getOrderedStore(entry[1])
		if store then
			local rOk, rErr = pcall(function()
				store:SetAsync(tostring(player.UserId), entry[2])
			end)
			if not rOk then
				logError("savePlayerRankings(" .. tostring(entry[1]) .. ")", rErr)
			end
		end
	end
	local snap = buildKingdomSnapshot(player.UserId, player.DisplayName, pState, stats)
	setCachedSnapshot(player.UserId, snap)
	local snapStore = getSnapshotStore()
	if snapStore then
		local sOk, sErr = pcall(function()
			snapStore:SetAsync(tostring(player.UserId), snap)
		end)
		if not sOk then
			logError("saveKingdomSnapshot(" .. tostring(player.UserId) .. ")", sErr)
		end
	end
end

RequestVisitKingdomRE.OnServerEvent:Connect(function(player, targetUserId)
	if typeof(targetUserId) ~= "number" or targetUserId <= 0 then
		VisitKingdomDataRE:FireClient(player, { ok = false, reason = "invalid" })
		return
	end
	if targetUserId == player.UserId then
		VisitKingdomDataRE:FireClient(player, { ok = false, reason = "self" })
		return
	end
	local liveP = Players:GetPlayerByUserId(targetUserId)
	if liveP then
		local ps = playerStates[liveP.UserId]
		local st = liveP:FindFirstChild("leaderstats")
		if ps and st then
			local snap = buildKingdomSnapshot(liveP.UserId, liveP.DisplayName, ps, st)
			setCachedSnapshot(liveP.UserId, snap)
			VisitKingdomDataRE:FireClient(player, { ok = true, snapshot = snap })
			return
		end
	end
	local cached = getCachedSnapshot(targetUserId)
	if cached then
		VisitKingdomDataRE:FireClient(player, { ok = true, snapshot = cached })
		return
	end
	local snapStore = getSnapshotStore()
	if snapStore then
		local ok, saved = pcall(function()
			return snapStore:GetAsync(tostring(targetUserId))
		end)
		if not ok then
			logError("visitSnapshot(" .. tostring(targetUserId) .. ")", saved)
		elseif saved and typeof(saved) == "table" and saved.plots then
			setCachedSnapshot(targetUserId, saved)
			VisitKingdomDataRE:FireClient(player, { ok = true, snapshot = saved })
			return
		end
	end
	VisitKingdomDataRE:FireClient(player, { ok = false, reason = "unavailable" })
end)

local function buildBotVisitSnapshot(place, displayName, allianceTag)
	local lv = math.clamp(math.floor(tonumber(place.level) or 1), 1, 25)
	local function sub(d) return math.max(0, lv - d) end
	local unT = lv >= 10
	local unG = lv >= 5
	local tLv = math.max(1, math.floor(lv * 0.8 + 0.5))
	local tagStr = (typeof(allianceTag) == "string" and allianceTag ~= "") and string.sub(allianceTag, 1, 6) or ""
	local govStr = (typeof(displayName) == "string" and displayName ~= "") and string.sub(displayName, 1, 24) or tostring(place.name or "Reino")
	local label = tagStr ~= "" and ("[" .. tagStr .. "] " .. govStr) or govStr
	local plots = {
		centro   = { level = lv },
		cozinha  = { level = math.max(1, sub(1)) },
		casa1    = { level = math.max(1, sub(2)) },
		casa2    = { level = lv >= 3 and math.max(1, sub(3)) or 0 },
		moinho   = { level = math.max(1, sub(1)) },
		salao    = { level = lv >= 4 and math.max(1, sub(2)) or 0 },
		serraria = { level = math.max(1, sub(2)) },
		fundicao = { level = lv >= 3 and math.max(1, sub(2)) or 0 },
		quartel  = { level = math.max(1, sub(1)) },
		casa3    = { level = lv >= 7 and sub(4) or 0 },
		casa4    = { level = lv >= 11 and sub(6) or 0 },
		torre1   = { level = tLv, towerType = lv >= 15 and "cannon" or (lv >= 6 and "ballista" or "arrow") },
		torre2   = { level = lv >= 4 and math.max(1, tLv - 1) or 0, towerType = lv >= 8 and "ballista" or "arrow" },
		torre3   = { level = lv >= 8 and math.max(1, tLv - 2) or 0, towerType = "arrow" },
		torre4   = { level = lv >= 14 and math.max(1, tLv - 2) or 0, towerType = "ballista" },
		torre5   = { level = lv >= 18 and math.max(1, tLv - 3) or 0, towerType = "cannon" },
		terreno1 = { level = unT and math.max(1, sub(4)) or 0, resourceKind = "windmill" },
		terreno2 = { level = unT and math.max(1, sub(5)) or 0, resourceKind = "smelter" },
		terreno3 = { level = unT and math.max(1, sub(6)) or 0, resourceKind = "sawmill" },
		terreno4 = { level = lv >= 15 and math.max(1, sub(7)) or 0, resourceKind = "windmill" },
		terreno5 = { level = lv >= 19 and math.max(1, sub(9)) or 0, resourceKind = "smelter" },
		terreno6 = { level = lv >= 23 and math.max(1, sub(11)) or 0, resourceKind = "sawmill" },
		placar   = { level = unG and 1 or 0 },
		alianca  = { level = unT and 1 or 0 },
	}
	return {
		userId = 0,
		name = label,
		keepLv = lv,
		wallLevel = lv,
		wallBuilt = true,
		power = math.floor(140 * lv * lv * 0.4 + lv * 140),
		plots = plots,
		isBot = true,
		readOnly = true,
	}
end

VisitWorldCastleRE.OnServerEvent:Connect(function(player, placeId, displayName, allianceTag)
	if typeof(placeId) ~= "string" or placeId == "" then
		VisitKingdomDataRE:FireClient(player, { ok = false, reason = "invalid" })
		return
	end
	local dataMod = ReplicatedStorage:FindFirstChild("KingshotMundoDados")
	if not dataMod then
		VisitKingdomDataRE:FireClient(player, { ok = false, reason = "unavailable" })
		return
	end
	local ok, worldData = pcall(require, dataMod)
	if not ok or typeof(worldData) ~= "table" or typeof(worldData.places) ~= "table" then
		VisitKingdomDataRE:FireClient(player, { ok = false, reason = "unavailable" })
		return
	end
	local found = nil
	for _, p in ipairs(worldData.places) do
		if p.id == placeId and p.kind == "bot" then
			found = p
			break
		end
	end
	if not found then
		VisitKingdomDataRE:FireClient(player, { ok = false, reason = "unavailable" })
		return
	end
	local snap = buildBotVisitSnapshot(found, displayName, allianceTag)
	VisitKingdomDataRE:FireClient(player, { ok = true, snapshot = snap })
end)

local function buildLocalServerRows(viewer, cat)
	local rows = {}
	for _, p in ipairs(Players:GetPlayers()) do
		local st = p:FindFirstChild("leaderstats")
		local ps = playerStates[p.UserId]
		if st and ps then
			local val = cat == "castelo"
				and ((ps.plots.centro and ps.plots.centro.level) or 1)
				or st.Poder.Value
			table.insert(rows, {
				userId = p.UserId,
				name = p.DisplayName,
				value = val,
				isSelf = (p == viewer),
				isOnline = true,
			})
		end
	end
	table.sort(rows, function(a, b) return a.value > b.value end)
	return rows
end

local nameCache = {}
local globalRankCache = {}
local globalRankRefreshing = {}
local globalRankWaiters = {}

local function savePlayerRankingsAsync(player)
	local uid = player.UserId
	local now = os.clock()
	if lastRankSavedAt[uid] and (now - lastRankSavedAt[uid]) < RANK_SAVE_COOLDOWN_SECONDS then
		return
	end
	lastRankSavedAt[uid] = now
	task.spawn(function()
		if player.Parent then
			savePlayerRankings(player)
		end
	end)
end

local function refreshGlobalRankingAsync(cat)
	if globalRankRefreshing[cat] then return end
	globalRankRefreshing[cat] = true
	task.spawn(function()
		local rows = {}
		local store = getOrderedStore(cat)
		if store then
			local ok, pages = pcall(function()
				return store:GetSortedAsync(false, 10)
			end)
			if not ok then
				logError("refreshGlobalRanking(" .. tostring(cat) .. ").GetSortedAsync", pages)
			elseif pages then
				local pageOk, pageData = pcall(function()
					return pages:GetCurrentPage()
				end)
				if not pageOk then
					logError("refreshGlobalRanking(" .. tostring(cat) .. ").GetCurrentPage", pageData)
				elseif pageData then
					local pendingLookups = 0
					for _, item in ipairs(pageData) do
						local uid = tonumber(item.key)
						local liveP = uid and Players:GetPlayerByUserId(uid)
						local isOnline = liveP ~= nil
						local key = uid and tostring(uid) or nil
						local cachedName = liveP and liveP.DisplayName or (key and nameCache[key]) or nil
						local entry = {
							userId = uid,
							name = cachedName or ("Reino #" .. tostring(item.key)),
							value = item.value,
							isOnline = isOnline,
						}
						table.insert(rows, entry)
						if not cachedName and uid then
							pendingLookups += 1
							task.spawn(function()
								local nOk, fetched = pcall(function()
									return Players:GetNameFromUserIdAsync(uid)
								end)
								if nOk and fetched then
									nameCache[key] = fetched
									entry.name = fetched
								elseif not nOk then
									logWarn("GetNameFromUserIdAsync(" .. tostring(uid) .. ") falhou: " .. tostring(fetched))
								end
								pendingLookups -= 1
							end)
						end
					end
					local deadline = os.clock() + 1.5
					while pendingLookups > 0 and os.clock() < deadline do
						task.wait(0.05)
					end
				end
			end
		end

		if #rows > 0 then
			globalRankCache[cat] = { rows = rows, fetchedAt = os.clock() }
		end
		globalRankRefreshing[cat] = false

		local waiters = globalRankWaiters[cat]
		globalRankWaiters[cat] = nil
		if waiters then
			local serverCount = #Players:GetPlayers()
			for p in pairs(waiters) do
				if p.Parent then
					local ps = playerStates[p.UserId]
					local kLv = (ps and ps.plots.centro and ps.plots.centro.level) or 1
					local out = {}
					local source = (#rows > 0) and rows or buildLocalServerRows(p, cat)
					for _, r in ipairs(source) do
						table.insert(out, {
							userId = r.userId,
							name = r.name,
							value = r.value,
							isSelf = (r.userId == p.UserId),
							isOnline = r.isOnline or (r.userId and Players:GetPlayerByUserId(r.userId) ~= nil) or false,
						})
					end
					LeaderboardDataRE:FireClient(p, cat, out, kLv, "global", serverCount, false)
				end
			end
		end
	end)
end

RequestLeaderboardRE.OnServerEvent:Connect(function(player, category, scope)
	local pState = getPlayerState(player)
	local keepLv = (pState and pState.plots.centro and pState.plots.centro.level) or 1
	if keepLv < GLOBAL_AREA_UNLOCK_LV then
		LeaderboardDataRE:FireClient(player, "locked", {}, keepLv, "global", #Players:GetPlayers(), false)
		return
	end
	local cat = (category == "castelo") and "castelo" or "poder"
	local rankScope = (scope == "local") and "local" or "global"
	local serverCount = #Players:GetPlayers()

	-- Non-blocking throttled ranking save so clicking tabs responds instantaneously
	savePlayerRankingsAsync(player)

	if rankScope == "local" then
		LeaderboardDataRE:FireClient(player, cat, buildLocalServerRows(player, cat), keepLv, "local", serverCount, false)
		return
	end

	local cached = globalRankCache[cat]
	local isFresh = cached and (os.clock() - cached.fetchedAt) <= GLOBAL_RANK_CACHE_TTL
	local out = {}
	local source = (cached and #cached.rows > 0) and cached.rows or buildLocalServerRows(player, cat)
	for _, r in ipairs(source) do
		table.insert(out, {
			userId = r.userId,
			name = r.name,
			value = r.value,
			isSelf = (r.userId == player.UserId),
			isOnline = r.isOnline or (r.userId and Players:GetPlayerByUserId(r.userId) ~= nil) or false,
		})
	end

	local needsRefresh = not isFresh
	LeaderboardDataRE:FireClient(player, cat, out, keepLv, "global", serverCount, needsRefresh)
	if needsRefresh then
		if not globalRankWaiters[cat] then globalRankWaiters[cat] = {} end
		globalRankWaiters[cat][player] = true
		refreshGlobalRankingAsync(cat)
	end
end)

-- === SERVER-SHARED ALLIANCES (real multiplayer create/join/leave/donate, requires Keep Lv 10) ===
local alliances = {}
local playerAllianceId = {}

local function countAllianceMembers(al)
	local count = 0
	for _ in pairs(al.members) do count += 1 end
	return count
end

local function buildAllianceDirectory()
	local dir = {}
	for id, al in pairs(alliances) do
		table.insert(dir, {
			id = id,
			name = al.name,
			tag = al.tag,
			level = al.level,
			memberCount = countAllianceMembers(al),
		})
	end
	table.sort(dir, function(a, b) return a.level > b.level end)
	return dir
end

local function sendAllianceState(player)
	local alId = playerAllianceId[player.UserId]
	local al = alId and alliances[alId] or nil
	local snapshot = nil
	if al then
		snapshot = {
			id = alId,
			name = al.name,
			tag = al.tag,
			level = al.level,
			exp = al.exp,
			expNeeded = al.expNeeded,
			memberCount = countAllianceMembers(al),
		}
		local pState = playerStates[player.UserId]
		if pState and pState.plots.alianca then
			pState.plots.alianca.level = math.max(1, al.level)
			sendPlayerState(player)
		end
	end
	player:SetAttribute("AliancaTag", snapshot and snapshot.tag or "")
	player:SetAttribute("AliancaNome", snapshot and snapshot.name or "")
	player:SetAttribute("AliancaBonus", snapshot and snapshot.level * 5 or 0)
	AllianceStateRE:FireClient(player, snapshot, buildAllianceDirectory())
end

local function broadcastAllianceDirectory()
	for _, p in ipairs(Players:GetPlayers()) do
		sendAllianceState(p)
	end
end

Players.PlayerRemoving:Connect(function(player)
	savePlayerData(player)
	savePlayerRankings(player)
	playerStates[player.UserId] = nil
	playerDirty[player.UserId] = nil
	lastRankSavedAt[player.UserId] = nil
	local alId = playerAllianceId[player.UserId]
	playerAllianceId[player.UserId] = nil
	if alId and alliances[alId] then
		alliances[alId].members[player.UserId] = nil
		if countAllianceMembers(alliances[alId]) == 0 then
			alliances[alId] = nil
		end
	end
end)

game:BindToClose(function()
	for _, p in ipairs(Players:GetPlayers()) do
		savePlayerData(p)
		savePlayerRankings(p)
	end
end)

AllianceActionRE.OnServerEvent:Connect(function(player, action, arg1, arg2)
	local pState = getPlayerState(player)
	local stats = player:FindFirstChild("leaderstats")
	if not pState or not stats then return end
	local keepLv = (pState.plots.centro and pState.plots.centro.level) or 1
	if action == "sync" then
		sendAllianceState(player)
		return
	end
	if keepLv < ALLIANCE_UNLOCK_LV then
		sendAllianceState(player)
		return
	end

	if action == "create" then
		if playerAllianceId[player.UserId] then return end
		if typeof(arg1) ~= "string" or typeof(arg2) ~= "string" then return end
		local name = string.sub(arg1:match("^%s*(.-)%s*$") or "", 1, 24)
		local tag = string.upper((arg2:gsub("[^%w]", "")))
		tag = string.sub(tag, 1, 4)
		if #name < 3 or #tag < 2 then return end
		local id = tag .. "_" .. tostring(player.UserId)
		alliances[id] = {
			name = name,
			tag = tag,
			level = 1,
			exp = 0,
			expNeeded = 200,
			members = { [player.UserId] = true },
		}
		playerAllianceId[player.UserId] = id
		broadcastAllianceDirectory()
	elseif action == "join" then
		if playerAllianceId[player.UserId] then return end
		if typeof(arg1) ~= "string" or not alliances[arg1] then return end
		alliances[arg1].members[player.UserId] = true
		playerAllianceId[player.UserId] = arg1
		broadcastAllianceDirectory()
	elseif action == "leave" then
		local alId = playerAllianceId[player.UserId]
		if not alId then return end
		playerAllianceId[player.UserId] = nil
		if alliances[alId] then
			alliances[alId].members[player.UserId] = nil
			if countAllianceMembers(alliances[alId]) == 0 then
				alliances[alId] = nil
			end
		end
		broadcastAllianceDirectory()
	elseif action == "donate" then
		local alId = playerAllianceId[player.UserId]
		local al = alId and alliances[alId]
		if not al then return end
		local res = arg1 == "food" and "food" or "gold"
		local amt = res == "gold" and 200 or 100
		if res == "gold" then
			if stats.Ouro.Value < amt then return end
			stats.Ouro.Value -= amt
			al.exp += math.floor(amt * 0.5)
		else
			if stats.Comida.Value < amt then return end
			stats.Comida.Value -= amt
			al.exp += math.floor(amt * 0.8)
		end
		while al.exp >= al.expNeeded and al.level < 25 do
			al.exp -= al.expNeeded
			al.level += 1
			al.expNeeded = math.floor(200 * (1 + (al.level - 1) * 0.45) + 0.5)
		end
		markPlayerDirty(player)
		broadcastAllianceDirectory()
	end
end)

-- Server-authoritative real-time 20-minute Day/Night cycle (10 min day + 10 min readable moonlit night)
local DAY_NIGHT_CYCLE_SECONDS = 1200
local INITIAL_CLOCK_TIME = 13.4
local HOURS_PER_SECOND = 24 / DAY_NIGHT_CYCLE_SECONDS

local SKY_KEYS = {
	{ h = 0.0,  br = 2.1, amb = Color3.fromRGB(146, 152, 182),    outAmb = Color3.fromRGB(180, 189, 221),   atm = Color3.fromRGB(112, 140, 198),    decay = Color3.fromRGB(72, 96, 154),   dens = 0.15, env = 0.5, spec = 0.22, soft = 0.56, exp = 0.3,  haze = 0.6, glare = 0.00, sr = 0.00, ccCon = 0.07, ccSat = 0.16, ccTint = Color3.fromRGB(228, 236, 255), topShift = Color3.fromRGB(170, 198, 255), botShift = Color3.fromRGB(134, 140, 166) },
	{ h = 5.0,  br = 2.05, amb = Color3.fromRGB(154, 142, 150),    outAmb = Color3.fromRGB(188, 172, 178),   atm = Color3.fromRGB(178, 150, 150),   decay = Color3.fromRGB(122, 102, 108),   dens = 0.17, env = 0.52, spec = 0.25, soft = 0.48, exp = 0.2,  haze = 1.05, glare = 0.08, sr = 0.02, ccCon = 0.09, ccSat = 0.22,  ccTint = Color3.fromRGB(238, 228, 238), topShift = Color3.fromRGB(212, 178, 176), botShift = Color3.fromRGB(150, 134, 132) },
	{ h = 6.4,  br = 1.85, amb = Color3.fromRGB(142, 132, 126), outAmb = Color3.fromRGB(178, 160, 144), atm = Color3.fromRGB(255, 180, 130), decay = Color3.fromRGB(190, 140, 112),dens = 0.18, env = 0.56, spec = 0.32, soft = 0.38, exp = -0.12, haze = 1.15, glare = 0.3, sr = 0.16, ccCon = 0.13, ccSat = 0.16,  ccTint = Color3.fromRGB(255, 236, 214), topShift = Color3.fromRGB(255, 204, 150), botShift = Color3.fromRGB(178, 164, 156) },
	{ h = 9.0,  br = 1.8, amb = Color3.fromRGB(112, 120, 130), outAmb = Color3.fromRGB(130, 138, 148), atm = Color3.fromRGB(200, 228, 240), decay = Color3.fromRGB(142, 188, 224),dens = 0.15, env = 0.6, spec = 0.34, soft = 0.28, exp = -0.17, haze = 0.72, glare = 0.03, sr = 0.06, ccCon = 0.08, ccSat = 0.1,  ccTint = Color3.fromRGB(255, 248, 232), topShift = Color3.fromRGB(255, 238, 206), botShift = Color3.fromRGB(170, 172, 174) },
	{ h = 13.4, br = 1.85, amb = Color3.fromRGB(112, 120, 130), outAmb = Color3.fromRGB(132, 140, 148), atm = Color3.fromRGB(200, 228, 240), decay = Color3.fromRGB(142, 188, 224),dens = 0.14, env = 0.6, spec = 0.32, soft = 0.26, exp = -0.18, haze = 0.65, glare = 0.02, sr = 0.05, ccCon = 0.08, ccSat = 0.1,  ccTint = Color3.fromRGB(255, 249, 236), topShift = Color3.fromRGB(232, 228, 218), botShift = Color3.fromRGB(170, 174, 176) },
	{ h = 17.5, br = 1.9, amb = Color3.fromRGB(128, 104, 102), outAmb = Color3.fromRGB(158, 118, 102), atm = Color3.fromRGB(255, 140, 92), decay = Color3.fromRGB(168, 112, 108),dens = 0.19, env = 0.56, spec = 0.34, soft = 0.42, exp = -0.1, haze = 1.15, glare = 0.34, sr = 0.18, ccCon = 0.13, ccSat = 0.18,  ccTint = Color3.fromRGB(255, 226, 200), topShift = Color3.fromRGB(255, 180, 118), botShift = Color3.fromRGB(150, 116, 160) },
	{ h = 19.2, br = 1.95, amb = Color3.fromRGB(134, 128, 178),    outAmb = Color3.fromRGB(166, 158, 218),   atm = Color3.fromRGB(138, 112, 166),    decay = Color3.fromRGB(68, 76, 122),   dens = 0.17, env = 0.46, spec = 0.24, soft = 0.52, exp = 0.24,  haze = 0.98, glare = 0.04, sr = 0.01, ccCon = 0.08, ccSat = 0.22,  ccTint = Color3.fromRGB(228, 226, 244), topShift = Color3.fromRGB(172, 168, 208), botShift = Color3.fromRGB(60, 68, 98) },
	{ h = 24.0, br = 2.1, amb = Color3.fromRGB(146, 152, 182),    outAmb = Color3.fromRGB(180, 189, 221),   atm = Color3.fromRGB(112, 140, 198),    decay = Color3.fromRGB(72, 96, 154),   dens = 0.15, env = 0.5, spec = 0.22, soft = 0.56, exp = 0.3,  haze = 0.6, glare = 0.00, sr = 0.00, ccCon = 0.07, ccSat = 0.16, ccTint = Color3.fromRGB(228, 236, 255), topShift = Color3.fromRGB(170, 198, 255), botShift = Color3.fromRGB(134, 140, 166) },
}

local function smoothstep(t)
	t = math.clamp(t, 0, 1)
	return t * t * (3 - 2 * t)
end

-- Automatic dusk-to-dawn lamp factor (0 = bright day, smooth ramp at 17:15..18:45 and 05:15..06:45, 1 = night)
local function getLampFactor(clockHour)
	local h = clockHour % 24
	if h < 0 then h += 24 end
	if h >= 6.75 and h <= 17.25 then return 0 end
	if h > 17.25 and h < 18.75 then return smoothstep((h - 17.25) / 1.5) end
	if h > 5.25 and h < 6.75 then return 1 - smoothstep((h - 5.25) / 1.5) end
	return 1
end

local function isAutoLampName(name)
	return name:match("^LampBulb_") ~= nil
		or name:match("^MillLampGlow") ~= nil
		or name:match("^SawLampGlow") ~= nil
		or name:match("^KitLantern") ~= nil
		or name:match("^GateLantern") ~= nil
end

local LAMP_OFF_COLOR = Color3.fromRGB(210, 200, 174)
local LAMP_ON_COLOR = Color3.fromRGB(255, 212, 146)
local LAMP_LIGHT_COLOR = Color3.fromRGB(255, 206, 138)
local autoLamps = {}
local lastServerLampFactor = -1

local function registerAutoLamp(inst)
	if not inst:IsA("BasePart") or autoLamps[inst] then return end
	-- Janelas acesas à noite: só brilho, sem luz extra para não pesar no celular
	if inst.Name:find("WinGlass") or inst.Name:find("WinBack") then
		autoLamps[inst] = { window = true, color = inst.Color, material = inst.Material }
		lastServerLampFactor = -1
		return
	end
	if not isAutoLampName(inst.Name) then return end
	lastServerLampFactor = -1
	local light = inst:FindFirstChild("AutoLampLight")
	if not light then
		light = Instance.new("PointLight")
		light.Name = "AutoLampLight"
		light.Color = LAMP_LIGHT_COLOR
		light.Range = inst.Name:match("^LampBulb_") and 52 or 36
		light.Shadows = false
		light.Brightness = 0
		light.Enabled = false
		light.Parent = inst
	end
	inst.CastShadow = false
	inst.CanQuery = false
	inst.CanTouch = false
	autoLamps[inst] = {
		light = light,
		maxBrightness = inst.Name:match("^LampBulb_") and 1.05 or 0.6,
	}
end

for _, inst in ipairs(Workspace:GetDescendants()) do
	registerAutoLamp(inst)
end
Workspace.DescendantAdded:Connect(registerAutoLamp)
Workspace.DescendantRemoving:Connect(function(inst)
	autoLamps[inst] = nil
end)

local function applyAutoLamps(clockHour)
	local factor = getLampFactor(clockHour)
	if math.abs(factor - lastServerLampFactor) <= 0.005 then return end
	lastServerLampFactor = factor
	local isLit = factor > 0.03
	local bulbCol = LAMP_OFF_COLOR:Lerp(LAMP_ON_COLOR, factor)
	for part, info in pairs(autoLamps) do
		if part.Parent then
			if info.window then
				part.Material = factor > 0.4 and Enum.Material.Neon or info.material
				part.Color = factor > 0.4 and Color3.fromRGB(255, 196, 110) or info.color
			elseif isLit then
				part.Material = Enum.Material.Neon
				part.Color = bulbCol
				part.Transparency = 0.08 + (1 - factor) * 0.14
				info.light.Enabled = true
				info.light.Brightness = info.maxBrightness * factor
			else
				part.Material = Enum.Material.SmoothPlastic
				part.Color = LAMP_OFF_COLOR
				part.Transparency = 0.22
				info.light.Enabled = false
				info.light.Brightness = 0
			end
		else
			autoLamps[part] = nil
		end
	end
end

local function applyDayNightLighting(clockHour)
	local h = clockHour % 24
	if h < 0 then h += 24 end
	local k0, k1 = SKY_KEYS[1], SKY_KEYS[#SKY_KEYS]
	for i = 1, #SKY_KEYS - 1 do
		if h >= SKY_KEYS[i].h and h <= SKY_KEYS[i + 1].h then
			k0 = SKY_KEYS[i]
			k1 = SKY_KEYS[i + 1]
			break
		end
	end
	local span = math.max(0.0001, k1.h - k0.h)
	local t = smoothstep((h - k0.h) / span)
	Lighting.ClockTime = h
	Lighting.Brightness = k0.br + (k1.br - k0.br) * t
	Lighting.Ambient = k0.amb:Lerp(k1.amb, t)
	Lighting.OutdoorAmbient = k0.outAmb:Lerp(k1.outAmb, t)
	Lighting.EnvironmentDiffuseScale = k0.env + (k1.env - k0.env) * t
	Lighting.EnvironmentSpecularScale = k0.spec + (k1.spec - k0.spec) * t
	Lighting.ShadowSoftness = k0.soft + (k1.soft - k0.soft) * t
	Lighting.ExposureCompensation = k0.exp + (k1.exp - k0.exp) * t
	Lighting.ColorShift_Top = k0.topShift:Lerp(k1.topShift, t)
	Lighting.ColorShift_Bottom = k0.botShift:Lerp(k1.botShift, t)
	local atm = Lighting:FindFirstChildOfClass("Atmosphere")
	if atm then
		atm.Color = k0.atm:Lerp(k1.atm, t)
		atm.Decay = k0.decay:Lerp(k1.decay, t)
		atm.Density = k0.dens + (k1.dens - k0.dens) * t
		atm.Haze = k0.haze + (k1.haze - k0.haze) * t
		atm.Glare = k0.glare + (k1.glare - k0.glare) * t
	end
	local cc = Lighting:FindFirstChild("KingshotColorGrade") or Lighting:FindFirstChildOfClass("ColorCorrectionEffect")
	if cc then
		cc.Contrast = k0.ccCon + (k1.ccCon - k0.ccCon) * t
		cc.Saturation = k0.ccSat + (k1.ccSat - k0.ccSat) * t
		cc.TintColor = k0.ccTint:Lerp(k1.ccTint, t)
	end
	local sr = Lighting:FindFirstChild("KingshotSunRays") or Lighting:FindFirstChildOfClass("SunRaysEffect")
	if sr then
		sr.Intensity = k0.sr + (k1.sr - k0.sr) * t
	end
	applyAutoLamps(h)
end

-- Global epoch-synchronized clock so all players & servers (and visited bases) share identical lighting
local function getGlobalServerClockHour()
	local ok, srvNow = pcall(function()
		return Workspace:GetServerTimeNow()
	end)
	local epochSec = (ok and type(srvNow) == "number") and srvNow or os.time()
	return (INITIAL_CLOCK_TIME + (epochSec % DAY_NIGHT_CYCLE_SECONDS) * HOURS_PER_SECOND) % 24
end

Workspace:SetAttribute("GlobalLightingMode", "SyncedServerEpoch")
local currentClock = getGlobalServerClockHour()
applyDayNightLighting(currentClock)

task.spawn(function()
	local autoSaveElapsed = 0
	local lastTickAt = os.clock()
	while true do
		-- 0.5s global sync: crisp build completion, day/night, passive income, throttled auto-save
		task.wait(0.5)
		local nowTick = os.clock()
		local dt = math.clamp(nowTick - lastTickAt, 0.1, 10.0)
		lastTickAt = nowTick
		autoSaveElapsed += dt

		local lightOk, lightErr = pcall(function()
			currentClock = getGlobalServerClockHour()
			applyDayNightLighting(currentClock)
		end)
		if not lightOk then
			logError("applyDayNightLighting", lightErr)
		end
		local expOk, expErr = pcall(processExpiredConstructions)
		if not expOk then
			logError("processExpiredConstructions", expErr)
		end
		local incOk, incErr = pcall(function()
			for _, p in ipairs(Players:GetPlayers()) do
				local ps = playerStates[p.UserId]
				if ps then
					applyPassiveIncome(p, ps, dt)
				end
			end
		end)
		if not incOk then
			logError("applyPassiveIncome", incErr)
		end
		if autoSaveElapsed >= AUTOSAVE_INTERVAL_SECONDS then
			autoSaveElapsed = 0
			for _, p in ipairs(Players:GetPlayers()) do
				if playerDirty[p.UserId] ~= false then
					task.spawn(function()
						savePlayerData(p)
					end)
				end
			end
		end
	end
end)
`;
}

export function buildKingshotLoadingScreenLuau(): string {
  return `-- KingshotLoadingScreen (ReplicatedFirst): Fullscreen matte charcoal pixel-art loading screen (min 5.0s)
local ReplicatedFirst = game:GetService("ReplicatedFirst")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local MIN_LOAD_DURATION = 5.0
local MAX_LOAD_WAIT = 18.0

local function loadLog(msg)
	print("[Kingshot][Load] " .. tostring(msg))
end
local function loadWarn(msg)
	warn("[Kingshot][Load][WARN] " .. tostring(msg))
end

do
	local okRemove, errRemove = pcall(function()
		ReplicatedFirst:RemoveDefaultLoadingScreen()
	end)
	if not okRemove then
		loadWarn("Falha ao remover tela padrão do Roblox: " .. tostring(errRemove))
	end
	-- Disable Reset Character ("Regenerar") and unused avatar-only CoreGui right away
	task.spawn(function()
		local starterGui = game:GetService("StarterGui")
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Health, false) end)
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, false) end)
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.EmotesMenu, false) end)
		-- Sem avatar, o "Self View" do chat de voz vira um quadrado vazio boiando na tela
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.SelfView, false) end)
		for _ = 1, 40 do
			local okReset = pcall(function()
				starterGui:SetCore("ResetButtonCallback", false)
			end)
			if okReset then break end
			task.wait(0.25)
		end
	end)
end

local player = Players.LocalPlayer or Players.PlayerAdded:Wait()
local playerGui = player:WaitForChild("PlayerGui")
loadLog("Iniciando tela de carregamento (duração mínima " .. tostring(MIN_LOAD_DURATION) .. "s)...")

-- Mesmo desenho das transições: fundo escuro, anel em pixel-art, texto e barra
local Tela = require(script.Parent:WaitForChild("KingshotTela"))
local view = Tela.montar("KingshotLoadingScreenGui", 999)
local loadGui = view.gui
local statusLbl = view.status
local barFill = view.fill
statusLbl.Text = "Inicializando Dados"

-- Timed 5-second visual sequence synchronized with real KingshotClient milestones
local startedAt = os.clock()
local readyAt = nil
local dismissed = false
local lastStage = ""

local function getTimedStage(elapsed)
	if elapsed < 1.0 then
		return "Inicializando Dados", 0.06 + (elapsed / 1.0) * 0.18
	elseif elapsed < 2.2 then
		return "Sincronizando Reino", 0.24 + ((elapsed - 1.0) / 1.2) * 0.24
	elseif elapsed < 3.6 then
		return "Construindo Vila", 0.48 + ((elapsed - 2.2) / 1.4) * 0.26
	elseif elapsed < 4.7 then
		return "Carregando Cenário", 0.74 + ((elapsed - 3.6) / 1.1) * 0.20
	else
		if readyAt == nil then
			return "Carregando Cenário", 0.94
		end
		local t = math.clamp((elapsed - 4.7) / 0.3, 0, 1)
		return "Pronto!", 0.94 + t * 0.06
	end
end

local attrConns = {}
local function checkReadyFlag()
	if player:GetAttribute("KingshotLoadReady") == true and readyAt == nil then
		readyAt = os.clock()
		loadLog(string.format("KingshotLoadReady recebido em %.2fs (aguardando mínimo %.1fs).", readyAt - startedAt, MIN_LOAD_DURATION))
	end
end
table.insert(attrConns, player:GetAttributeChangedSignal("KingshotLoadReady"):Connect(checkReadyFlag))

local hbConn = nil
local function dismissLoadingScreen(reason)
	if dismissed then return end
	dismissed = true
	statusLbl.Text = "Pronto!"
	barFill.Size = UDim2.new(1, 0, 1, 0)
	for _, c in ipairs(attrConns) do
		c:Disconnect()
	end
	if hbConn then hbConn:Disconnect() end
	loadLog(string.format("Encerrando tela de carregamento (%s) após %.2fs.", tostring(reason or "ok"), os.clock() - startedAt))

	view.esmaecer(false, 0.42)
	task.delay(0.48, function()
		if loadGui and loadGui.Parent then
			loadGui:Destroy()
		end
	end)
end

hbConn = RunService.Heartbeat:Connect(function(dt)
	if dismissed then return end
	view.girar(dt)

	local elapsed = os.clock() - startedAt
	local stageLabel, timedProg = getTimedStage(elapsed)
	-- Hold at 94% if 5s elapsed but KingshotClient still hasn't finished syncing
	if elapsed >= MIN_LOAD_DURATION and readyAt == nil then
		timedProg = 0.94
		stageLabel = "Carregando Cenário"
	end
	if stageLabel ~= lastStage then
		lastStage = stageLabel
		statusLbl.Text = stageLabel
		loadLog("Etapa: " .. stageLabel)
	end
	barFill.Size = UDim2.new(math.clamp(timedProg, 0.06, 1), 0, 1, 0)
end)

checkReadyFlag()

-- Enforce full 5.0s minimum duration AND wait for real client readiness (18s watchdog prevents softlock)
task.spawn(function()
	if not game:IsLoaded() then
		game.Loaded:Wait()
	end
	local deadline = startedAt + MAX_LOAD_WAIT
	while not dismissed and os.clock() < deadline do
		checkReadyFlag()
		local elapsed = os.clock() - startedAt
		if elapsed >= MIN_LOAD_DURATION and readyAt ~= nil then
			dismissLoadingScreen("ready")
			return
		end
		task.wait(0.1)
	end
	if not dismissed then
		loadWarn("Watchdog atingido (" .. tostring(MAX_LOAD_WAIT) .. "s) sem KingshotLoadReady — liberando jogo.")
		dismissLoadingScreen("timeout")
	end
end)
`;
}

export function buildKingshotClientLuau(): string {
  const timerHelpers = buildLuaTimerHelpers();
  return `-- KingshotClient: Private per-player LocalKingdom + clamped gentle Base camera orbit (±20°)
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local GuiService = game:GetService("GuiService")
local UserInputService = game:GetService("UserInputService")
local Workspace = game:GetService("Workspace")
local Lighting = game:GetService("Lighting")
local TweenService = game:GetService("TweenService")

local function logInfo(msg)
	print("[Kingshot][Client] " .. tostring(msg))
end
local function logWarn(msg)
	warn("[Kingshot][Client][WARN] " .. tostring(msg))
end
local function logError(ctx, err)
	warn("[Kingshot][Client][ERROR] " .. tostring(ctx) .. ": " .. tostring(err))
end

local player = Players.LocalPlayer
logInfo("Cliente iniciado para " .. tostring(player and player.Name or "desconhecido") .. ".")
do
	local okInitAttr, errInitAttr = pcall(function()
		player:SetAttribute("KingshotLoadStatus", "Inicializando Dados")
		player:SetAttribute("KingshotLoadProgress", 0.14)
	end)
	if not okInitAttr then
		logWarn("Falha ao definir atributos iniciais de loading: " .. tostring(errInitAttr))
	end
end
local remotes = ReplicatedStorage:WaitForChild("KingshotRemotes")
local Tela = require(game:GetService("ReplicatedFirst"):WaitForChild("KingshotTela"))
local PREFABS = require(ReplicatedStorage:WaitForChild("KingshotPrefabs"))
do
	local okSyncAttr, errSyncAttr = pcall(function()
		player:SetAttribute("KingshotLoadStatus", "Sincronizando Reino")
		player:SetAttribute("KingshotLoadProgress", 0.38)
	end)
	if not okSyncAttr then
		logWarn("Falha ao atualizar atributo de loading (Sincronizando): " .. tostring(errSyncAttr))
	end
	local okTouch, errTouch = pcall(function()
		GuiService.TouchControlsEnabled = false
		UserInputService.ModalEnabled = false
	end)
	if not okTouch then
		logWarn("Falha ao desativar controles de toque: " .. tostring(errTouch))
	end
	-- Disable Reset Character ("Regenerar") & unused avatar CoreGui (game has CharacterAutoLoads = false)
	task.spawn(function()
		local starterGui = game:GetService("StarterGui")
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Health, false) end)
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, false) end)
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.EmotesMenu, false) end)
		-- Sem avatar, o "Self View" do chat de voz vira um quadrado vazio boiando na tela
		pcall(function() starterGui:SetCoreGuiEnabled(Enum.CoreGuiType.SelfView, false) end)
		for _ = 1, 40 do
			local okReset = pcall(function()
				starterGui:SetCore("ResetButtonCallback", false)
			end)
			if okReset then break end
			task.wait(0.25)
		end
	end)
end

local function getVisualTier(lv)
	if lv <= 0 then return 0 end
	if lv < 5 then return 1 end
	if lv < 10 then return 2 end
	if lv < 15 then return 3 end
	if lv < 20 then return 4 end
	return 5
end

local TERRENO_UNLOCK_LV = 10
local GLOBAL_AREA_UNLOCK_LV = 5
local ALLIANCE_UNLOCK_LV = 10

local TOWER_STATS = {
	arrow = { name = "Torre de Flecha", cost = 120, food = 40 },
	ballista = { name = "Torre da Besta", cost = 220, food = 60 },
	cannon = { name = "Torre de Canhão", cost = 380, food = 100 },
}

local RESOURCE_STATS = {
	windmill = { name = "Moinho de Trigo",      cost = 240, food = 40 },
	sawmill  = { name = "Serraria da Floresta", cost = 280, food = 60 },
	smelter  = { name = "Fundição Real",        cost = 360, food = 80 },
}

local PLOT_DEFS = {
	centro   = { label = "Centro da Vila",       kind = "keep",      x = 0,   z = 0,   cost = 0,   food = 0,  maxLv = 25 },
	cozinha  = { label = "Cozinha Real",         kind = "kitchen",   x = -36, z = -19, cost = 140, food = 0,  maxLv = 25, yaw = 0.42 },
	casa1    = { label = "Abrigo 1",             kind = "cottage",   x = 10,   z = -38, cost = 100, food = 30, maxLv = 25, yaw = -0.5 },
	casa2    = { label = "Abrigo 2",             kind = "cottage",   x = 40,  z = -22, cost = 100, food = 30, maxLv = 25, yaw = -0.38 },
	moinho   = { label = "Moinho de Trigo",      kind = "windmill",  x = -56, z = -62, cost = 240, food = 40, maxLv = 25, yaw = 0.55 },
	salao    = { label = "Salão Real",           kind = "greathall", x = 0,   z = -68, cost = 320, food = 80, maxLv = 25 },
	serraria = { label = "Serraria da Floresta", kind = "sawmill",   x = 54,  z = -66, cost = 280, food = 60, maxLv = 25, yaw = -0.45 },
	fundicao = { label = "Fundição Real",        kind = "smelter",   x = 80,  z = -30, cost = 360, food = 80, maxLv = 25, yaw = -0.55 },
	quartel  = { label = "Quartel",              kind = "barracks",  x = -68, z = -20, cost = 260, food = 90, maxLv = 25, yaw = 0.5 },
	casa3    = { label = "Abrigo 3",             kind = "cottage",   x = -66, z = 22,  cost = 130, food = 40, maxLv = 25, yaw = 0.95 },
	casa4    = { label = "Abrigo 4",             kind = "cottage",   x = -40, z = 52,  cost = 130, food = 40, maxLv = 25, yaw = 1.85 },
	torre1   = { label = "Torre Sul",            kind = "tower",     x = 6,   z = 54,  cost = 120, food = 40, maxLv = 25, yaw = 0.2 },
	torre2   = { label = "Torre Oeste",          kind = "tower",     x = -32, z = 22,  cost = 120, food = 40, maxLv = 25, yaw = -0.7 },
	torre3   = { label = "Torre Leste",          kind = "tower",     x = 42.8,  z = 28,  cost = 120, food = 40, maxLv = 25, yaw = 0.08 },
	torre4   = { label = "Torre Noroeste",       kind = "tower",     x = -28, z = -68, cost = 120, food = 40, maxLv = 25, yaw = -0.9 },
	torre5   = { label = "Torre Nordeste",       kind = "tower",     x = 28,  z = -68, cost = 120, food = 40, maxLv = 25, yaw = 0.9 },
	terreno1 = { label = "Lote Oeste I",         kind = "windmill",  x = 2,   z = 118, cost = 240, food = 40, maxLv = 25, zone = "terreno", customizableResource = true, yaw = 0.14 },
	terreno2 = { label = "Lote Oeste II",        kind = "smelter",   x = 26,  z = 118, cost = 240, food = 40, maxLv = 25, zone = "terreno", customizableResource = true, yaw = -0.1 },
	terreno3 = { label = "Lote Sul Oeste",       kind = "sawmill",   x = 14,  z = 148, cost = 240, food = 40, maxLv = 25, zone = "terreno", customizableResource = true, yaw = 3.02 },
	terreno4 = { label = "Lote Leste I",         kind = "sawmill",   x = 82,  z = 118, cost = 240, food = 40, maxLv = 25, zone = "terreno", customizableResource = true, yaw = 0.08 },
	terreno5 = { label = "Lote Leste II",        kind = "windmill",  x = 106, z = 118, cost = 240, food = 40, maxLv = 25, zone = "terreno", customizableResource = true, yaw = -0.16 },
	terreno6 = { label = "Lote Sul Leste",       kind = "smelter",   x = 94,  z = 148, cost = 240, food = 40, maxLv = 25, zone = "terreno", customizableResource = true, yaw = 3.28 },
	placar   = { label = "Praça dos Líderes",    kind = "leaderboard", x = -96, z = 118, cost = 0, food = 0, maxLv = 25, zone = "globais", yaw = 0.14 },
	alianca  = { label = "Sede da Aliança",      kind = "alliance",    x = -54, z = 118, cost = 0, food = 0, maxLv = 25, zone = "globais", yaw = -0.12 },
}

local function getUpgradeCost(def, currentLv, st)
	local lv = math.max(0, currentLv)
	local mult = 1 + lv * 0.28 + math.pow(lv, 1.25) * 0.06
	local baseGold = def.kind == "keep" and 220 or (def.cost > 0 and def.cost or 120)
	local baseFood = def.kind == "keep" and 75 or (def.food > 0 and def.food or 40)
	if def.customizableResource and st and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
		local rSpec = RESOURCE_STATS[st.resourceKind]
		baseGold = rSpec.cost
		baseFood = rSpec.food
	end
	return math.floor(baseGold * mult + 0.5), math.floor(baseFood * mult + 0.5)
end

local function getTowerSellRefund(def, st)
	if not def or not st or (st.level or 0) <= 0 then
		return 0, 0
	end
	local baseGold, baseFood = 0, 0
	if def.kind == "tower" then
		local tSpec = TOWER_STATS[st.towerType or "arrow"] or TOWER_STATS.arrow
		baseGold = tSpec.cost
		baseFood = tSpec.food
	elseif def.customizableResource and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
		local rSpec = RESOURCE_STATS[st.resourceKind]
		baseGold = rSpec.cost
		baseFood = rSpec.food
	else
		return 0, 0
	end
	local totalGold = baseGold
	local totalFood = baseFood
	for lv = 1, st.level - 1 do
		local g, f = getUpgradeCost(def, lv, st)
		totalGold += g
		totalFood += f
	end
	return math.floor(totalGold * 0.5), math.floor(totalFood * 0.5)
end

${timerHelpers}

local function getClientNowEpoch()
	local ok, srvNow = pcall(function()
		return Workspace:GetServerTimeNow()
	end)
	return (ok and type(srvNow) == "number") and srvNow or os.time()
end

-- Bounded free camera across Base, Terreno & Globais (mirrors cameraLimits.ts 1:1)
local currentZone = "base"
local isModalFocused = false
local setCameraGoal, returnToZone, snapCameraToZone
local freeCamApi = {}
do
	local CAM_MIN_X = -98
	local CAM_MAX_X = 108
	local CAM_MIN_Z = -68
	local CAM_MAX_Z = 152
	local CAM_TARGET_Y = 2
	local FREE_CAM_MAX_YAW_RAD = 0.49
	local FREE_CAM_MIN_POLAR_RAD = 0.42
	local FREE_CAM_MAX_POLAR_RAD = 1.01
	local FREE_CAM_MIN_DIST = 44
	local FREE_CAM_MAX_DIST = 195
	local FREE_CAM_PAN_SPEED = 0.16
	local FREE_CAM_KEY_SPEED = 110
	local FREE_CAM_ORBIT_SENS = 0.0046
	local FREE_CAM_SMOOTH_RATE = 7.5

	local GERAL_POS = Vector3.new(-2, 118, 128)
	local GERAL_TARGET = Vector3.new(2, 2, -16)
	local TERRENO_POS = Vector3.new(54, 98, 224)
	local TERRENO_TARGET = Vector3.new(54, 2, 124)
	local GLOBAIS_POS = Vector3.new(-75, 96, 222)
	local GLOBAIS_TARGET = Vector3.new(-75, 2, 124)

	local function clampTarget(x, z)
		return Vector3.new(
			math.clamp(x, CAM_MIN_X, CAM_MAX_X),
			CAM_TARGET_Y,
			math.clamp(z, CAM_MIN_Z, CAM_MAX_Z)
		)
	end

	local function getZoneFromTarget(x, z)
		if z < 76 then return "base" end
		if x < -18 then return "globais" end
		return "terreno"
	end

	local function vecToSpherical(pos, target)
		local dx = pos.X - target.X
		local dy = pos.Y - target.Y
		local dz = pos.Z - target.Z
		local dist = math.sqrt(dx * dx + dy * dy + dz * dz)
		if dist < 1e-4 then dist = 140 end
		local polar = math.acos(math.clamp(dy / dist, -1, 1))
		local yaw = math.atan2(dx, dz)
		return math.clamp(yaw, -FREE_CAM_MAX_YAW_RAD, FREE_CAM_MAX_YAW_RAD),
			math.clamp(polar, FREE_CAM_MIN_POLAR_RAD, FREE_CAM_MAX_POLAR_RAD),
			math.clamp(dist, FREE_CAM_MIN_DIST, FREE_CAM_MAX_DIST)
	end

	local function computeFreePos(target, yaw, polar, dist)
		local cy = math.clamp(yaw, -FREE_CAM_MAX_YAW_RAD, FREE_CAM_MAX_YAW_RAD)
		local cp = math.clamp(polar, FREE_CAM_MIN_POLAR_RAD, FREE_CAM_MAX_POLAR_RAD)
		local cd = math.clamp(dist, FREE_CAM_MIN_DIST, FREE_CAM_MAX_DIST)
		local sinP = math.sin(cp)
		return Vector3.new(
			target.X + math.sin(cy) * sinP * cd,
			target.Y + math.cos(cp) * cd,
			target.Z + math.cos(cy) * sinP * cd
		)
	end

	local gYaw, gPolar, gDist = vecToSpherical(GERAL_POS, GERAL_TARGET)
	local freeTarget = GERAL_TARGET
	local goalFreeTarget = GERAL_TARGET
	local freeYaw, goalYaw = gYaw, gYaw
	local freePolar, goalPolar = gPolar, gPolar
	local freeDist, goalDist = gDist, gDist

	local curPos = GERAL_POS
	local curTarget = GERAL_TARGET
	local goalPos = GERAL_POS
	local goalTarget = GERAL_TARGET
	local returningFromModal = false

	local function cancelModalReturn()
		if returningFromModal then
			returningFromModal = false
			freeTarget = goalFreeTarget
			freeYaw = goalYaw
			freePolar = goalPolar
			freeDist = goalDist
		end
	end

	freeCamApi.pan = function(dx, dy)
		cancelModalReturn()
		local sinY = math.sin(goalYaw)
		local cosY = math.cos(goalYaw)
		local distScale = math.clamp(goalDist / 140, 0.5, 1.5)
		local scale = FREE_CAM_PAN_SPEED * distScale
		local moveX = (-dx * cosY - dy * sinY) * scale
		local moveZ = (dx * sinY - dy * cosY) * scale
		goalFreeTarget = clampTarget(goalFreeTarget.X + moveX, goalFreeTarget.Z + moveZ)
		currentZone = getZoneFromTarget(goalFreeTarget.X, goalFreeTarget.Z)
	end

	freeCamApi.orbit = function(dx, dy)
		cancelModalReturn()
		goalYaw = math.clamp(goalYaw - dx * FREE_CAM_ORBIT_SENS, -FREE_CAM_MAX_YAW_RAD, FREE_CAM_MAX_YAW_RAD)
		goalPolar = math.clamp(goalPolar - dy * FREE_CAM_ORBIT_SENS, FREE_CAM_MIN_POLAR_RAD, FREE_CAM_MAX_POLAR_RAD)
	end

	freeCamApi.zoom = function(zoomInAmount)
		cancelModalReturn()
		goalDist = math.clamp(goalDist - zoomInAmount, FREE_CAM_MIN_DIST, FREE_CAM_MAX_DIST)
	end

	-- Dois dedos: o ponto do chão entre eles fica parado sob os dedos, sem saltar
	freeCamApi.pinch = function(prevA, prevB, curA, curB)
		local cam = Workspace.CurrentCamera
		if not cam or isModalFocused then return end
		cancelModalReturn()
		-- A câmera vai direto ao destino, sem suavizar, para o ponto sob os dedos ser o certo
		local function place()
			freeTarget, freeYaw, freePolar, freeDist = goalFreeTarget, goalYaw, goalPolar, goalDist
			curTarget = freeTarget
			curPos = computeFreePos(freeTarget, freeYaw, freePolar, freeDist)
			cam.CFrame = CFrame.lookAt(curPos, curTarget)
		end
		local function ground(screen)
			local ray = cam:ScreenPointToRay(screen.X, screen.Y)
			if ray.Direction.Y > -0.05 then return nil end
			return ray.Origin + ray.Direction * ((CAM_TARGET_Y - ray.Origin.Y) / ray.Direction.Y)
		end
		place()
		local anchor = ground((prevA + prevB) / 2)
		if not anchor then return end
		local before, after = (prevA - prevB).Magnitude, (curA - curB).Magnitude
		local factor = (before > 20 and after > 20) and math.clamp(before / after, 0.75, 1.33) or 1
		local newDist = math.clamp(goalDist * factor, FREE_CAM_MIN_DIST, FREE_CAM_MAX_DIST)
		local k = newDist / goalDist
		goalDist = newDist
		goalFreeTarget = clampTarget(anchor.X + (goalFreeTarget.X - anchor.X) * k, anchor.Z + (goalFreeTarget.Z - anchor.Z) * k)
		place()
		local under = ground((curA + curB) / 2)
		if under then
			goalFreeTarget = clampTarget(goalFreeTarget.X + anchor.X - under.X, goalFreeTarget.Z + anchor.Z - under.Z)
			place()
		end
		currentZone = getZoneFromTarget(goalFreeTarget.X, goalFreeTarget.Z)
	end

	freeCamApi.focusZone = function(zone)
		local pos, tgt = GERAL_POS, GERAL_TARGET
		if zone == "terreno" then
			pos, tgt = TERRENO_POS, TERRENO_TARGET
		elseif zone == "globais" then
			pos, tgt = GLOBAIS_POS, GLOBAIS_TARGET
		end
		local y, p, d = vecToSpherical(pos, tgt)
		goalFreeTarget = clampTarget(tgt.X, tgt.Z)
		goalYaw, goalPolar, goalDist = y, p, d
		currentZone = zone
	end

	setCameraGoal = function(pos, target)
		returningFromModal = false
		goalPos = pos
		goalTarget = target
	end

	returnToZone = function()
		isModalFocused = false
		returningFromModal = true
		goalTarget = goalFreeTarget
		goalPos = computeFreePos(goalFreeTarget, goalYaw, goalPolar, goalDist)
	end

	snapCameraToZone = function(zone)
		isModalFocused = false
		returningFromModal = false
		freeCamApi.focusZone(zone)
		freeTarget = goalFreeTarget
		freeYaw = goalYaw
		freePolar = goalPolar
		freeDist = goalDist
		curTarget = freeTarget
		curPos = computeFreePos(freeTarget, freeYaw, freePolar, freeDist)
		goalTarget = curTarget
		goalPos = curPos
	end

	local function stepKeyboardFreeCam(dt)
		if isModalFocused or UserInputService:GetFocusedTextBox() then return end
		local fwd, right, rot = 0, 0, 0
		if UserInputService:IsKeyDown(Enum.KeyCode.W) or UserInputService:IsKeyDown(Enum.KeyCode.Up) then fwd += 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.S) or UserInputService:IsKeyDown(Enum.KeyCode.Down) then fwd -= 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.D) or UserInputService:IsKeyDown(Enum.KeyCode.Right) then right += 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.A) or UserInputService:IsKeyDown(Enum.KeyCode.Left) then right -= 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.Q) then rot -= 1 end
		if UserInputService:IsKeyDown(Enum.KeyCode.E) then rot += 1 end
		if fwd ~= 0 or right ~= 0 then
			cancelModalReturn()
			local len = math.sqrt(fwd * fwd + right * right)
			fwd /= len
			right /= len
			local distScale = math.clamp(goalDist / 140, 0.55, 1.45)
			local step = FREE_CAM_KEY_SPEED * distScale * dt
			local sinY = math.sin(goalYaw)
			local cosY = math.cos(goalYaw)
			local moveX = (right * cosY - fwd * sinY) * step
			local moveZ = (-right * sinY - fwd * cosY) * step
			goalFreeTarget = clampTarget(goalFreeTarget.X + moveX, goalFreeTarget.Z + moveZ)
			currentZone = getZoneFromTarget(goalFreeTarget.X, goalFreeTarget.Z)
		end
		if rot ~= 0 then
			cancelModalReturn()
			goalYaw = math.clamp(goalYaw + rot * 1.15 * dt, -FREE_CAM_MAX_YAW_RAD, FREE_CAM_MAX_YAW_RAD)
		end
	end

	local function stepCamera(dt)
		local cam = Workspace.CurrentCamera
		if not cam then return end
		-- No Mapa do Mundo quem move a câmera é o script KingshotMundo
		if player:GetAttribute("NoMundo") then return end
		if cam.CameraType ~= Enum.CameraType.Scriptable then
			cam.CameraType = Enum.CameraType.Scriptable
		end
		cam.FieldOfView = 46
		local clampedDt = math.clamp(dt or 0.016, 0, 0.05)
		local alpha = 1 - math.exp(-clampedDt * FREE_CAM_SMOOTH_RATE)

		if not isModalFocused then
			stepKeyboardFreeCam(clampedDt)
			if returningFromModal then
				curPos = curPos:Lerp(goalPos, alpha)
				curTarget = curTarget:Lerp(goalTarget, alpha)
				if (curPos - goalPos).Magnitude < 0.12 and (curTarget - goalTarget).Magnitude < 0.12 then
					curPos = goalPos
					curTarget = goalTarget
					freeTarget = goalFreeTarget
					freeYaw = goalYaw
					freePolar = goalPolar
					freeDist = goalDist
					returningFromModal = false
				end
			else
				freeTarget = freeTarget:Lerp(goalFreeTarget, alpha)
				freeYaw = freeYaw + (goalYaw - freeYaw) * alpha
				freePolar = freePolar + (goalPolar - freePolar) * alpha
				freeDist = freeDist + (goalDist - freeDist) * alpha
				if (freeTarget - goalFreeTarget).Magnitude < 0.05 then freeTarget = goalFreeTarget end
				if math.abs(freeYaw - goalYaw) < 0.0008 then freeYaw = goalYaw end
				if math.abs(freePolar - goalPolar) < 0.0008 then freePolar = goalPolar end
				if math.abs(freeDist - goalDist) < 0.05 then freeDist = goalDist end
				curTarget = freeTarget
				curPos = computeFreePos(freeTarget, freeYaw, freePolar, freeDist)
				currentZone = getZoneFromTarget(freeTarget.X, freeTarget.Z)
			end
		else
			curPos = curPos:Lerp(goalPos, alpha)
			curTarget = curTarget:Lerp(goalTarget, alpha)
			if (curPos - goalPos).Magnitude < 0.05 and (curTarget - goalTarget).Magnitude < 0.05 then
				curPos = goalPos
				curTarget = goalTarget
			end
		end
		cam.CFrame = CFrame.lookAt(curPos, curTarget)
	end

	stepCamera(1)
	RunService:BindToRenderStep("KingshotOverheadCam", Enum.RenderPriority.Camera.Value + 1, stepCamera)
end

-- Low drifting clouds that softly fade when passing over Base and Terreno buildings
local localLamps, localStars = {}, {}
local lastLampFactor = -1
local registerLocalLamp, registerLocalStar
do
local CLOUD_SPEEDS = { c1 = 3.1, c2 = 2.6, c3 = 3.4, c4 = 2.9, c5 = 3.2, c6 = 2.8, c7 = 3.0 }
local CLOUD_WRAP_MIN_X = -240
local CLOUD_WRAP_MAX_X = 240
local CLOUD_OUTER_OPACITY = 0.88
local CLOUD_REGION_OPACITY = 0.34
local CLOUD_FADE_FEATHER = 26
local CLOUD_REGIONS = {
	{ minX = -78,  maxX = 84,  minZ = -74, maxZ = 92  }, -- Base
	{ minX = -16,  maxX = 126, minZ = 100, maxZ = 168 }, -- Terreno
	{ minX = -124, maxX = -26, minZ = 98,  maxZ = 168 }, -- Globais
}

local function cloudOpacityAt(x, z)
	local minDist = 1e9
	for _, r in ipairs(CLOUD_REGIONS) do
		local dx = x < r.minX and (r.minX - x) or (x > r.maxX and (x - r.maxX) or 0)
		local dz = z < r.minZ and (r.minZ - z) or (z > r.maxZ and (z - r.maxZ) or 0)
		local d = math.sqrt(dx * dx + dz * dz)
		if d < minDist then minDist = d end
	end
	local t = math.clamp(minDist / CLOUD_FADE_FEATHER, 0, 1)
	local s = t * t * (3 - 2 * t)
	return CLOUD_REGION_OPACITY + (CLOUD_OUTER_OPACITY - CLOUD_REGION_OPACITY) * s
end

do
	-- O jogo é só na horizontal
	pcall(function()
		player:WaitForChild("PlayerGui").ScreenOrientation = Enum.ScreenOrientation.LandscapeSensor
	end)

	-- Celular e tablet: sem raios de sol, sem sombra no cenário e sem vegetação miúda.
	-- O contorno de desenho fica em todos os aparelhos.
	if UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled then
		local rays = Lighting:FindFirstChildOfClass("SunRaysEffect")
		if rays then rays.Enabled = false end
		local scenery = Workspace:FindFirstChild("CenarioDesenho")
		for _, child in ipairs(Workspace:GetChildren()) do
			local n = child.Name
			if n:match("^GrassTuft") or n:match("^MeadowFern") or n:match("^CloverMat") then
				child:Destroy()
			end
		end
		if scenery then
			for _, child in ipairs(scenery:GetChildren()) do
				if child:IsA("BasePart") then child.CastShadow = false end
			end
		end
	end
end

-- Cada nuvem é um grupo de placas invisíveis com textura (e a sombra dela no chão)
local cloudGroups = {}
for _, child in ipairs(Workspace:GetChildren()) do
	local id = child:IsA("BasePart") and child.Name:match("^Sky%a+_(c%d+)")
	if id then
		child.CanCollide = false
		child.CanQuery = false
		child.CastShadow = false
		if not cloudGroups[id] then
			cloudGroups[id] = { parts = {}, speed = CLOUD_SPEEDS[id] or 3.0 }
		end
		local texture = child:FindFirstChildOfClass("Texture")
		table.insert(cloudGroups[id].parts, { part = child, texture = texture, color = texture and texture.Color3 })
		if child.Name:match("^SkyCloud_") then
			cloudGroups[id].basePart = child
		end
	end
end
-- Quanto cada folha pesa na nuvem: sai da transparência gravada no lugar
for _, grp in pairs(cloudGroups) do
	if grp.basePart then
		local opacity = cloudOpacityAt(grp.basePart.Position.X, grp.basePart.Position.Z)
		for _, item in ipairs(grp.parts) do
			if item.texture then item.alpha = (1 - item.texture.Transparency) / opacity end
		end
	end
end

local function cloudTintForHour(h)
	if h >= 19.2 or h < 5.0 then return Color3.fromRGB(112, 132, 174) end
	if h >= 16.5 and h < 19.2 then return Color3.fromRGB(255, 200, 166) end
	if h >= 5.0 and h < 7.2 then return Color3.fromRGB(246, 214, 192) end
	return Color3.fromRGB(248, 251, 255)
end

-- Local dusk-to-dawn lantern sync for the player's own private buildings & gate
local LAMP_OFF_COLOR = Color3.fromRGB(210, 200, 174)
local LAMP_ON_COLOR = Color3.fromRGB(255, 212, 146)
local LAMP_LIGHT_COLOR = Color3.fromRGB(255, 206, 138)

local function smoothstep(t)
	t = math.clamp(t, 0, 1)
	return t * t * (3 - 2 * t)
end

local function getLampFactor(clockHour)
	local h = clockHour % 24
	if h < 0 then h += 24 end
	if h >= 6.75 and h <= 17.25 then return 0 end
	if h > 17.25 and h < 18.75 then return smoothstep((h - 17.25) / 1.5) end
	if h > 5.25 and h < 6.75 then return 1 - smoothstep((h - 5.25) / 1.5) end
	return 1
end

local function isLocalLampName(name)
	return name:match("^MillLampGlow") ~= nil
		or name:match("^SawLampGlow") ~= nil
		or name:match("^KitLantern") ~= nil
		or name:match("^GateLantern") ~= nil
end

registerLocalLamp = function(inst)
	if not inst:IsA("BasePart") or not isLocalLampName(inst.Name) then return end
	if localLamps[inst] then return end
	local light = Instance.new("PointLight")
	light.Name = "AutoLampLight"
	light.Color = LAMP_LIGHT_COLOR
	light.Range = 34
	light.Shadows = false
	light.Brightness = 0
	light.Enabled = false
	light.Parent = inst
	inst.CastShadow = false
	inst.CanQuery = false
	inst.CanTouch = false
	localLamps[inst] = light
end

-- Floating Global Leaderboard star animation & soft night-only glow matching other lamps
local localStars = {}
local STAR_DAY_COLOR = Color3.fromRGB(238, 194, 88)
local STAR_NIGHT_COLOR = Color3.fromRGB(216, 180, 112)
local STAR_BOB_AMPLITUDE = 0.65
local STAR_BOB_SPEED = 1.25
local STAR_ROTATE_SPEED = 0.52
local starElapsed = 0

registerLocalStar = function(inst)
	if not inst:IsA("BasePart") or inst.Name:match("^LeaderStar") == nil then return end
	if localStars[inst] then return end
	inst.CastShadow = false
	inst.CanQuery = false
	inst.CanTouch = false
	inst.CanCollide = false
	local light = nil
	if inst.Name:match("^LeaderStarMain") ~= nil then
		light = Instance.new("PointLight")
		light.Name = "LeaderStarLight"
		light.Color = Color3.fromRGB(255, 214, 154)
		light.Range = 18
		light.Shadows = false
		light.Brightness = 0
		light.Enabled = false
		light.Parent = inst
	end
	localStars[inst] = {
		basePos = inst.Position,
		baseRotCF = inst.CFrame - inst.CFrame.Position,
		light = light,
	}
end

-- Throttled environment loop keeps mobile/tablet frame times flat while motion stays silky smooth
local envFadeAccum = 1
local lampUpdateAccum = 1
-- lastLampFactor declared above
RunService.Heartbeat:Connect(function(dt)
	envFadeAccum += dt
	lampUpdateAccum += dt
	local clock = Lighting.ClockTime
	local updateCloudStyle = envFadeAccum >= 0.16
	local tint = updateCloudStyle and cloudTintForHour(clock) or nil
	if updateCloudStyle then envFadeAccum = 0 end

	local span = CLOUD_WRAP_MAX_X - CLOUD_WRAP_MIN_X
	for _, grp in pairs(cloudGroups) do
		local anchor = grp.basePart or (grp.parts[1] and grp.parts[1].part)
		if anchor and anchor.Parent then
			local prevX = anchor.Position.X
			local nextX = prevX + grp.speed * dt
			if nextX > CLOUD_WRAP_MAX_X then
				nextX = CLOUD_WRAP_MIN_X + ((nextX - CLOUD_WRAP_MIN_X) % span)
			end
			local shift = nextX - prevX
			local opacity = updateCloudStyle and cloudOpacityAt(nextX, anchor.Position.Z) or nil
			for _, item in ipairs(grp.parts) do
				if item.part.Parent then
					local p = item.part.Position
					item.part.Position = Vector3.new(p.X + shift, p.Y, p.Z)
					if updateCloudStyle and item.texture and item.alpha then
						item.texture.Transparency = 1 - math.min(1, opacity * item.alpha)
						local c = item.color
						item.texture.Color3 = Color3.new(c.R * tint.R, c.G * tint.G, c.B * tint.B)
					end
				end
			end
		end
	end

	local lampFactor = getLampFactor(clock)
	local isLit = lampFactor > 0.03
	if lampUpdateAccum >= 0.25 and math.abs(lampFactor - lastLampFactor) > 0.005 then
		lampUpdateAccum = 0
		lastLampFactor = lampFactor
		local bulbCol = LAMP_OFF_COLOR:Lerp(LAMP_ON_COLOR, lampFactor)
		for part, light in pairs(localLamps) do
			if part.Parent then
				if isLit then
					part.Material = Enum.Material.Neon
					part.Color = bulbCol
					part.Transparency = 0.08 + (1 - lampFactor) * 0.14
					light.Enabled = true
					light.Brightness = 0.36 * lampFactor
				else
					part.Material = Enum.Material.SmoothPlastic
					part.Color = LAMP_OFF_COLOR
					part.Transparency = 0.22
					light.Enabled = false
					light.Brightness = 0
				end
			else
				localLamps[part] = nil
			end
		end
	end

	-- Animate Leaderboard floating star smoothly only when viewing Globais (saves mobile GPU/CPU otherwise)
	starElapsed += dt
	if currentZone == "globais" then
		local starOffsetY = math.sin(starElapsed * STAR_BOB_SPEED) * STAR_BOB_AMPLITUDE
		local starYaw = (starElapsed * STAR_ROTATE_SPEED) % (math.pi * 2)
		local starCol = STAR_DAY_COLOR:Lerp(STAR_NIGHT_COLOR, lampFactor)
		for part, info in pairs(localStars) do
			if part.Parent then
				local bp = info.basePos
				part.CFrame = CFrame.new(bp.X, bp.Y + starOffsetY, bp.Z)
					* CFrame.Angles(0, starYaw, 0)
					* info.baseRotCF
				if isLit then
					part.Material = Enum.Material.Neon
					part.Color = starCol
				else
					part.Material = Enum.Material.SmoothPlastic
					part.Color = STAR_DAY_COLOR
				end
				if info.light then
					info.light.Enabled = isLit
					info.light.Brightness = isLit and (0.28 * lampFactor) or 0
				end
			else
				localStars[part] = nil
			end
		end
	end
end)
end

-- Private client-only kingdom folder (never visible to or editable by other players!)
local localPlotsFolder, localHitsFolder
local localPlotState = {}
local activeScaffolds = {}
local spawnPrefabParts, rebuildLocalPlot, rebuildCastleWall, syncPlotScaffolding
do
local localKingdom = Workspace:FindFirstChild("LocalKingdom")
if localKingdom then localKingdom:Destroy() end
localKingdom = Instance.new("Folder")
localKingdom.Name = "LocalKingdom"
localKingdom.Parent = Workspace

localPlotsFolder = Instance.new("Folder")
localPlotsFolder.Name = "Plots"
localPlotsFolder.Parent = localKingdom

localHitsFolder = Instance.new("Folder")
localHitsFolder.Name = "PlotHits"
localHitsFolder.Parent = localKingdom

local localScaffoldsFolder = Instance.new("Folder")
localScaffoldsFolder.Name = "PlotScaffolding"
localScaffoldsFolder.Parent = localKingdom

local localPlotVisualKeys = {}
local currentWallTier = 0

local prefabTemplateCache = {}

local function shouldPartCastShadow(name, sx, sy, sz)
	if math.max(sx, sy, sz) <= 2.4 then return false end
	if name:match("^Flower") or name:match("^Shrub") or name:match("^Lamp") or name:match("^KitLantern")
		or name:match("^GateLantern") or name:match("^LeaderStar") or name:match("WinGlass")
		or name:match("WinBack") or name:match("WinMull") or name:match("Banner") or name:match("Flag")
		or name:match("Merlon") or name:match("Trim") or name:match("Rail") or name:match("Sign") then
		return false
	end
	return true
end

spawnPrefabParts = function(parent, list)
	if not list then return end
	for _, row in ipairs(list) do
		local shape = row[14]
		local p = Instance.new(shape == 1 and "WedgePart" or "Part")
		local pName = row[1]
		local sx, sy, sz = row[2], row[3], row[4]
		p.Name = pName
		if shape == 2 then
			p.Shape = Enum.PartType.Cylinder
		elseif shape == 3 then
			p.Shape = Enum.PartType.Ball
		end
		p.Size = Vector3.new(sx, sy, sz)
		local cf = CFrame.new(row[5], row[6], row[7])
		local rot = row[13]
		if rot and rot ~= 0 then
			cf = cf * CFrame.Angles(0, 0, rot[3]) * CFrame.Angles(0, rot[2], 0) * CFrame.Angles(rot[1], 0, 0)
		end
		p.CFrame = cf
		local rgb = row.t and PREFABS._themes[PREFABS._tier][row.t]
		p.Color = rgb and Color3.new(rgb[1], rgb[2], rgb[3]) or Color3.new(row[8], row[9], row[10])
		p.Material = row[11] == 1 and Enum.Material.Neon or Enum.Material.SmoothPlastic
		p.CanCollide = row[12] == 1
		p.CanTouch = false
		p.CanQuery = false
		p.CastShadow = shouldPartCastShadow(pName, sx, sy, sz)
		p.Anchored = true
		p.TopSurface = Enum.SurfaceType.Smooth
		p.BottomSurface = Enum.SurfaceType.Smooth
		p.LeftSurface = Enum.SurfaceType.Smooth
		p.RightSurface = Enum.SurfaceType.Smooth
		p.FrontSurface = Enum.SurfaceType.Smooth
		p.BackSurface = Enum.SurfaceType.Smooth
		p.Parent = parent
	end
end

local function clonePrefabFolder(folderName, prefabKey)
	local cacheKey = prefabKey .. "@" .. PREFABS._tier
	local tpl = prefabTemplateCache[cacheKey]
	if not tpl then
		tpl = Instance.new("Model")
		tpl.Name = prefabKey
		spawnPrefabParts(tpl, PREFABS[prefabKey])
		-- Contorno de desenho: um Highlight por construção (o Roblox mostra até 255 ao mesmo tempo).
		-- Fica aqui dentro para não gastar mais uma variável local no topo do script (limite do Luau).
		local outline = Instance.new("Highlight")
		outline.Name = "ContornoDesenho"
		outline.FillTransparency = 1
		outline.OutlineColor = Color3.fromRGB(48, 36, 30)
		outline.OutlineTransparency = 0.1
		outline.DepthMode = Enum.HighlightDepthMode.Occluded
		outline.Parent = tpl
		prefabTemplateCache[cacheKey] = tpl
	end
	local clone = tpl:Clone()
	clone.Name = folderName
	for _, inst in ipairs(clone:GetChildren()) do
		registerLocalLamp(inst)
		registerLocalStar(inst)
	end
	return clone
end

local function cleanupFolderRefs(folder)
	if not folder then return end
	for _, inst in ipairs(folder:GetChildren()) do
		localLamps[inst] = nil
		localStars[inst] = nil
	end
end

local function computePlotPrefabKey(plotId, def, st)
	if not st or (st.level or 0) <= 0 then
		return plotId .. ":empty"
	elseif def.customizableResource then
		local tier = math.max(1, getVisualTier(st.level))
		return plotId .. ":" .. (st.resourceKind or "windmill") .. ":t" .. tostring(tier)
	elseif def.kind == "tower" then
		local tier = math.max(1, getVisualTier(st.level))
		return plotId .. ":" .. (st.towerType or "arrow") .. ":t" .. tostring(tier)
	else
		local tier = math.max(1, getVisualTier(st.level))
		return plotId .. ":t" .. tostring(tier)
	end
end

rebuildLocalPlot = function(plotId, st)
	local def = PLOT_DEFS[plotId]
	if not def then return end
	local key = computePlotPrefabKey(plotId, def, st)
	local visualKey = key .. "@" .. PREFABS._tier
	if localPlotVisualKeys[plotId] == visualKey and localPlotsFolder:FindFirstChild("Plot_" .. plotId) then
		return
	end
	localPlotVisualKeys[plotId] = visualKey
	local existing = localPlotsFolder:FindFirstChild("Plot_" .. plotId)
	if existing then
		cleanupFolderRefs(existing)
		existing:Destroy()
	end
	-- Stage cloned folder off-Workspace, then parent atomically to minimize frame spikes on mobile
	local folder = clonePrefabFolder("Plot_" .. plotId, key)
	lastLampFactor = -1
	folder.Parent = localPlotsFolder
end

-- Evolves the player's own frontier wall right alongside their Castle (centro)!
rebuildCastleWall = function(keepLevel)
	-- Como na web: cerca no nível 1 e muralha de pedra a partir do Castelo 2
	local targetTier = keepLevel >= 2 and math.max(2, getVisualTier(keepLevel)) or 1
	-- A cor por nível do Castelo também muda a muralha, mesmo com o mesmo desenho
	local wallKey = targetTier * 10 + PREFABS._tier
	if currentWallTier == wallKey and localKingdom:FindFirstChild("CastleWall") then
		return
	end
	currentWallTier = wallKey
	local existingWall = localKingdom:FindFirstChild("CastleWall")
	if existingWall then
		cleanupFolderRefs(existingWall)
		existingWall:Destroy()
	end
	local wallFolder = clonePrefabFolder("CastleWall", "wall:t" .. tostring(targetTier))
	lastLampFactor = -1
	wallFolder.Parent = localKingdom
end

${buildLuaScaffoldHelper()}

local function getScaffoldBox(def, level, resourceKind)
	local kind = (def.customizableResource and resourceKind) and resourceKind or def.kind
	local tier = math.max(1, math.min(5, getVisualTier(math.max(1, level))))
	local tbl = SCAFFOLD_BOXES[kind] or SCAFFOLD_BOXES.cottage
	return tbl[tier] or tbl[1]
end

local function makeScaffoldPart(parent, name, sx, sy, sz, plotX, plotZ, yaw, lx, py, lz, color)
	local p = Instance.new("Part")
	p.Name = name
	p.Size = Vector3.new(sx, sy, sz)
	local baseCf = CFrame.new(plotX, 0, plotZ) * CFrame.Angles(0, yaw, 0)
	p.CFrame = baseCf * CFrame.new(lx, py, lz)
	p.Color = color
	p.Material = Enum.Material.SmoothPlastic
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.CastShadow = math.max(sx, sy, sz) > 2.4
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.LeftSurface = Enum.SurfaceType.Smooth
	p.RightSurface = Enum.SurfaceType.Smooth
	p.FrontSurface = Enum.SurfaceType.Smooth
	p.BackSurface = Enum.SurfaceType.Smooth
	p.Parent = parent
	return p
end

syncPlotScaffolding = function(plotId, def, st)
	if not def then return end
	local c = st and st.construction or nil
	local existingEntry = activeScaffolds[plotId]
	if not c then
		if existingEntry then
			if existingEntry.folder and existingEntry.folder.Parent then
				existingEntry.folder:Destroy()
			end
			activeScaffolds[plotId] = nil
		end
		return
	end
	local key = tostring(c.startedAt or 0) .. ":" .. tostring(c.targetLevel or 1)
	if existingEntry and existingEntry.key == key and existingEntry.folder.Parent then
		existingEntry.c = c
		return
	end
	if existingEntry and existingEntry.folder and existingEntry.folder.Parent then
		existingEntry.folder:Destroy()
	end

	local folder = Instance.new("Folder")
	folder.Name = "Scaffold_" .. plotId
	local lv = (st and st.level) or 0
	local effLv = lv > 0 and lv or (c.targetLevel or 1)
	local rKind = lv > 0 and st.resourceKind or c.pendingResourceKind
	local sb = getScaffoldBox(def, effLv, rKind)
	local baseY = 0.20
	local cx = (sb.minX + sb.maxX) / 2
	local cz = (sb.minZ + sb.maxZ) / 2
	local spanW = sb.maxX - sb.minX
	local spanD = sb.maxZ - sb.minZ
	local h = sb.poleH
	local x, z = def.x, def.z
	local yaw = def.yaw or 0

	local woodCol = Color3.fromRGB(174, 133, 87)
	local darkWoodCol = Color3.fromRGB(110, 79, 48)
	local amberCol = Color3.fromRGB(227, 166, 59)
	local slateCol = Color3.fromRGB(54, 64, 77)
	local stonePadCol = Color3.fromRGB(148, 143, 130)
	local timberCoreCol = Color3.fromRGB(184, 148, 102)

	local function sp(name, sx, sy, sz, lx, py, lz, col)
		return makeScaffoldPart(folder, name, sx, sy, sz, x, z, yaw, lx, py, lz, col)
	end

	-- New building rising foundation core when starting from level 0
	if lv <= 0 then
		sp("ConstrBasePad", spanW * 0.84, 0.65, spanD * 0.84, cx, baseY + 0.325, cz, stonePadCol)
		local coreH = math.max(2.6, h * 0.42)
		sp("ConstrCoreWall", spanW * 0.58, coreH, spanD * 0.54, cx, baseY + 0.65 + coreH / 2, cz, timberCoreCol)
	end

	-- 4 corner vertical scaffold poles strictly outside building walls & eaves
	local corners = {
		{ sb.minX, sb.minZ },
		{ sb.maxX, sb.minZ },
		{ sb.minX, sb.maxZ },
		{ sb.maxX, sb.maxZ },
	}
	for i, pt in ipairs(corners) do
		sp("ConstrPole_" .. tostring(i - 1), 0.54, h, 0.54, pt[1], baseY + h / 2, pt[2], darkWoodCol)
	end

	-- Two levels of perimeter scaffold rails (open on south front for entrance, matching Web)
	local railHeights = { math.min(h - 1.2, 3.8), math.max(4.8, h * 0.72) }
	for rIdx, ryOff in ipairs(railHeights) do
		local ry = baseY + ryOff
		sp("ConstrRailN_" .. tostring(rIdx), spanW, 0.34, 0.36, cx, ry, sb.minZ, woodCol)
		sp("ConstrRailW_" .. tostring(rIdx), 0.36, 0.34, spanD, sb.minX, ry, cz, woodCol)
		sp("ConstrRailE_" .. tostring(rIdx), 0.36, 0.34, spanD, sb.maxX, ry, cz, woodCol)
		if rIdx == 2 then
			sp("ConstrDeckW", 1.15, 0.2, spanD * 0.94, sb.minX - 0.55, ry + 0.22, cz, amberCol)
			sp("ConstrDeckE", 1.15, 0.2, spanD * 0.94, sb.maxX + 0.55, ry + 0.22, cz, amberCol)
		end
	end

	-- Front safety sawhorse barrier with unmistakable amber/dark-slate stripes
	local bz = sb.maxZ + 0.9
	local bw = math.min(8.6, spanW * 0.62)
	sp("ConstrBarrierLegL", 0.44, 1.65, 0.44, cx - bw * 0.36, baseY + 0.825, bz, darkWoodCol)
	sp("ConstrBarrierLegR", 0.44, 1.65, 0.44, cx + bw * 0.36, baseY + 0.825, bz, darkWoodCol)
	sp("ConstrBarrierBar", bw, 0.74, 0.3, cx, baseY + 1.52, bz, amberCol)
	for s = -1, 1 do
		sp("ConstrStripe_" .. tostring(s + 1), bw * 0.12, 0.74, 0.08, cx + s * (bw * 0.26), baseY + 1.52, bz + 0.17, slateCol)
	end

	-- Side supply crate & timber stack
	sp("ConstrCrate", 1.65, 1.3, 1.5, sb.minX + 1.1, baseY + 0.65, bz - 0.2, woodCol)
	sp("ConstrBeamA", 2.5, 0.46, 0.7, sb.maxX - 1.4, baseY + 0.23, bz - 0.15, darkWoodCol)
	sp("ConstrBeamB", 2.1, 0.42, 0.6, sb.maxX - 1.4, baseY + 0.67, bz - 0.15, amberCol)

	-- Hoist crane jib rising cleanly above roof/right pole
	local craneH = h + 3.2
	local craneZ = sb.minZ + spanD * 0.4
	local mastH = craneH - h * 0.6
	sp("ConstrCraneMast", 0.58, mastH, 0.58, sb.maxX, baseY + h * 0.6 + mastH / 2, craneZ, darkWoodCol)
	sp("ConstrCraneArm", 5.2, 0.48, 0.48, sb.maxX - 2.3, baseY + craneH - 0.14, craneZ, amberCol)
	sp("ConstrCraneHook", 0.26, 2.15, 0.26, sb.maxX - 4.45, baseY + craneH - 1.32, craneZ, slateCol)

	-- Compact overhead countdown card directly above active scaffolding
	local anchor = sp("ConstrAnchor", 0.5, 0.5, 0.5, cx, baseY + craneH + 2.2, cz, amberCol)
	anchor.Transparency = 1
	anchor.CastShadow = false
	local bb = Instance.new("BillboardGui")
	bb.Name = "ConstrTimerGui"
	bb.Size = UDim2.new(0, 124, 0, 42)
	bb.StudsOffset = Vector3.new(0, 1.2, 0)
	bb.MaxDistance = math.huge
	bb.AlwaysOnTop = true
	bb.Active = false
	bb.ResetOnSpawn = false
	bb.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	bb.LightInfluence = 0
	bb.Adornee = anchor
	bb.Parent = anchor

	local card = Instance.new("Frame")
	card.Size = UDim2.new(1, 0, 1, 0)
	card.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
	card.BackgroundTransparency = 0.04
	card.BorderSizePixel = 0
	card.Parent = bb
	local cr = Instance.new("UICorner")
	cr.CornerRadius = UDim.new(0, 7)
	cr.Parent = card
	local stLine = Instance.new("UIStroke")
	stLine.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stLine.Color = Color3.fromRGB(61, 52, 40)
	stLine.Thickness = 1.6
	stLine.Transparency = 0.05
	stLine.Parent = card

	local titleLbl = Instance.new("TextLabel")
	titleLbl.Size = UDim2.new(1, -8, 0, 14)
	titleLbl.Position = UDim2.new(0, 4, 0, 3)
	titleLbl.BackgroundTransparency = 1
	titleLbl.TextColor3 = Color3.fromRGB(138, 96, 22)
	titleLbl.Font = Enum.Font.GothamBold
	titleLbl.TextSize = 9
	titleLbl.TextStrokeTransparency = 1
	titleLbl.Text = "Em obra · Nv " .. tostring(c.targetLevel or 1)
	titleLbl.Parent = card

	local remInit = math.max(0, (c.endsAt or 0) - getClientNowEpoch())
	local timerLbl = Instance.new("TextLabel")
	timerLbl.Size = UDim2.new(1, -8, 0, 15)
	timerLbl.Position = UDim2.new(0, 4, 0, 15)
	timerLbl.BackgroundTransparency = 1
	timerLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
	timerLbl.Font = Enum.Font.GothamBold
	timerLbl.TextSize = 11
	timerLbl.TextStrokeTransparency = 1
	timerLbl.Text = remInit <= 0 and "Concluindo..." or formatCountdownClock(remInit)
	timerLbl.Parent = card

	local pBg = Instance.new("Frame")
	pBg.Size = UDim2.new(1, -12, 0, 4)
	pBg.Position = UDim2.new(0, 6, 1, -8)
	pBg.BackgroundColor3 = Color3.fromRGB(207, 197, 170)
	pBg.BorderSizePixel = 0
	pBg.Parent = card
	local pBgC = Instance.new("UICorner")
	pBgC.CornerRadius = UDim.new(0, 2)
	pBgC.Parent = pBg

	local nowInit = getClientNowEpoch()
	local totalInit = math.max(1, c.durationSeconds or ((c.endsAt or 0) - (c.startedAt or 0)))
	local progInit = math.clamp((nowInit - (c.startedAt or 0)) / totalInit, 0, 1)

	local pFill = Instance.new("Frame")
	pFill.Size = UDim2.new(progInit, 0, 1, 0)
	pFill.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
	pFill.BorderSizePixel = 0
	pFill.Parent = pBg
	local pFillC = Instance.new("UICorner")
	pFillC.CornerRadius = UDim.new(0, 2)
	pFillC.Parent = pFill

	folder.Parent = localScaffoldsFolder
	activeScaffolds[plotId] = {
		key = key,
		folder = folder,
		timerLbl = timerLbl,
		barFill = pFill,
		c = c,
	}
end
end

-- Clean strategy HUD matching the Web UI 1:1 (no bottom camera buttons!)
local gui = Instance.new("ScreenGui")
gui.Name = "KingshotHUD"
gui.ResetOnSpawn = false
gui.IgnoreGuiInset = true
do
	local okGuiInset, errGuiInset = pcall(function() gui.ScreenInsets = Enum.ScreenInsets.None end)
	if not okGuiInset then
		logWarn("HUD ScreenInsets não aplicado: " .. tostring(errGuiInset))
	end
	local okGuiSafe, errGuiSafe = pcall(function() gui.ClipToDeviceSafeArea = false end)
	if not okGuiSafe then
		logWarn("HUD ClipToDeviceSafeArea não aplicado: " .. tostring(errGuiSafe))
	end
end
gui.Parent = player:WaitForChild("PlayerGui")

local function addCorner(obj, radius)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, radius or 8)
	c.Parent = obj
end

-- Always use ApplyStrokeMode.Border on UIStroke so Roblox never outlines text glyphs!
local function addBorderStroke(parent, color, thickness, transparency)
	local s = Instance.new("UIStroke")
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Color = color
	s.Thickness = thickness or 1
	s.Transparency = transparency or 0.5
	s.Parent = parent
	return s
end

-- Explicitly remove any text stroke/shadow on every TextLabel & TextButton for crisp flat typography
local function stripTextOutline(obj)
	if obj:IsA("TextLabel") or obj:IsA("TextButton") then
		obj.TextStrokeTransparency = 1
	end
end

-- Kingshot compact & grouped stat formatting helpers matching reference screenshot
local function formatCompactNum(n)
	local v = math.floor(math.max(0, tonumber(n) or 0))
	if v >= 1000000 then
		return string.gsub(string.format("%.2fM", v / 1000000), "%.", ",")
	elseif v >= 10000 then
		return string.gsub(string.format("%.2fK", v / 1000), "%.", ",")
	end
	local s = tostring(v)
	local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse()
	if out:sub(1, 1) == "," then out = out:sub(2) end
	return out
end

local function formatGroupedNum(n)
	local s = tostring(math.floor(math.max(0, tonumber(n) or 0)))
	local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse()
	if out:sub(1, 1) == "," then out = out:sub(2) end
	return out
end

-- Dark umber-espresso Kingshot top HUD bar (illustrated medieval King portrait + HP bar + icon stats)
local bar = Instance.new("Frame")
bar.Size = UDim2.new(0, 560, 0, 44)
bar.Position = UDim2.new(0, 196, 0, 12)
bar.BackgroundColor3 = Color3.fromRGB(59, 49, 36)
bar.BackgroundTransparency = 0.04
bar.BorderSizePixel = 0
bar.ZIndex = 20
-- Barra em uma ScreenGui própria: continua visível no Mundo, como na web
do
	local barGui = Instance.new("ScreenGui")
	barGui.Name = "KingshotBarra"
	barGui.ResetOnSpawn = false
	barGui.IgnoreGuiInset = true
	barGui.DisplayOrder = -1
	pcall(function() barGui.ScreenInsets = Enum.ScreenInsets.None end)
	pcall(function() barGui.ClipToDeviceSafeArea = false end)
	barGui.Parent = player:WaitForChild("PlayerGui")
	bar.Parent = barGui
end
local barScale = Instance.new("UIScale")
barScale.Scale = 1
barScale.Parent = bar
addCorner(bar, 10)
addBorderStroke(bar, Color3.fromRGB(36, 29, 21), 2, 0)

-- Layered illustrated medieval bearded King portrait (zero external asset IDs — crisp everywhere!)
local foodHudLbl, popHudLbl, goldHudLbl, powerHudLbl
do
local crest = Instance.new("Frame")
crest.Name = "KingProfileAvatar"
crest.Size = UDim2.new(0, 42, 0, 42)
crest.Position = UDim2.new(0, 5, 0, 4)
crest.BackgroundColor3 = Color3.fromRGB(191, 224, 247)
crest.ClipsDescendants = true
crest.BorderSizePixel = 0
crest.ZIndex = 21
crest.Parent = bar
local crestScale = Instance.new("UIScale")
crestScale.Scale = 0.86
crestScale.Parent = crest
addCorner(crest, 8)
addBorderStroke(crest, Color3.fromRGB(244, 239, 225), 2, 0)

-- Soft angled sky glint
local skyGlint = Instance.new("Frame")
skyGlint.Size = UDim2.new(0, 62, 0, 22)
skyGlint.Position = UDim2.new(0, -10, 0, 22)
skyGlint.Rotation = -16
skyGlint.BackgroundColor3 = Color3.fromRGB(159, 208, 240)
skyGlint.BackgroundTransparency = 0.45
skyGlint.BorderSizePixel = 0
skyGlint.ZIndex = 21
skyGlint.Parent = crest

-- Royal navy shoulders / tunic + cream inner collar
local tunic = Instance.new("Frame")
tunic.Size = UDim2.new(0, 36, 0, 16)
tunic.Position = UDim2.new(0.5, -18, 1, -11)
tunic.BackgroundColor3 = Color3.fromRGB(44, 78, 116)
tunic.BorderSizePixel = 0
tunic.ZIndex = 22
tunic.Parent = crest
addCorner(tunic, 8)
addBorderStroke(tunic, Color3.fromRGB(36, 28, 20), 1.4, 0)

local collar = Instance.new("Frame")
collar.Size = UDim2.new(0, 14, 0, 9)
collar.Position = UDim2.new(0.5, -7, 1, -11)
collar.BackgroundColor3 = Color3.fromRGB(229, 215, 184)
collar.BorderSizePixel = 0
collar.ZIndex = 23
collar.Parent = crest
addCorner(collar, 4)

-- Hair sideburns
local hairL = Instance.new("Frame")
hairL.Size = UDim2.new(0, 6, 0, 14)
hairL.Position = UDim2.new(0.5, -14, 0, 15)
hairL.BackgroundColor3 = Color3.fromRGB(107, 68, 42)
hairL.BorderSizePixel = 0
hairL.ZIndex = 23
hairL.Parent = crest
addCorner(hairL, 3)

local hairR = Instance.new("Frame")
hairR.Size = UDim2.new(0, 6, 0, 14)
hairR.Position = UDim2.new(0.5, 8, 0, 15)
hairR.BackgroundColor3 = Color3.fromRGB(107, 68, 42)
hairR.BorderSizePixel = 0
hairR.ZIndex = 23
hairR.Parent = crest
addCorner(hairR, 3)

-- King face
local face = Instance.new("Frame")
face.Size = UDim2.new(0, 22, 0, 22)
face.Position = UDim2.new(0.5, -11, 0, 12)
face.BackgroundColor3 = Color3.fromRGB(238, 192, 154)
face.BorderSizePixel = 0
face.ZIndex = 24
face.Parent = crest
addCorner(face, 8)
addBorderStroke(face, Color3.fromRGB(36, 28, 20), 1.4, 0)

-- Royal beard & mustache
local beard = Instance.new("Frame")
beard.Size = UDim2.new(0, 22, 0, 13)
beard.Position = UDim2.new(0.5, -11, 0, 23)
beard.BackgroundColor3 = Color3.fromRGB(112, 71, 44)
beard.BorderSizePixel = 0
beard.ZIndex = 25
beard.Parent = crest
addCorner(beard, 6)
addBorderStroke(beard, Color3.fromRGB(36, 28, 20), 1.2, 0)

local stacheL = Instance.new("Frame")
stacheL.Size = UDim2.new(0, 9, 0, 4)
stacheL.Position = UDim2.new(0.5, -8, 0, 24)
stacheL.Rotation = -10
stacheL.BackgroundColor3 = Color3.fromRGB(130, 84, 52)
stacheL.BorderSizePixel = 0
stacheL.ZIndex = 26
stacheL.Parent = crest
addCorner(stacheL, 2)

local stacheR = Instance.new("Frame")
stacheR.Size = UDim2.new(0, 9, 0, 4)
stacheR.Position = UDim2.new(0.5, -1, 0, 24)
stacheR.Rotation = 10
stacheR.BackgroundColor3 = Color3.fromRGB(130, 84, 52)
stacheR.BorderSizePixel = 0
stacheR.ZIndex = 26
stacheR.Parent = crest
addCorner(stacheR, 2)

-- Eyes & stern brows
local browL = Instance.new("Frame")
browL.Size = UDim2.new(0, 6, 0, 2)
browL.Position = UDim2.new(0.5, -8, 0, 17)
browL.Rotation = 12
browL.BackgroundColor3 = Color3.fromRGB(36, 28, 20)
browL.BorderSizePixel = 0
browL.ZIndex = 26
browL.Parent = crest

local browR = Instance.new("Frame")
browR.Size = UDim2.new(0, 6, 0, 2)
browR.Position = UDim2.new(0.5, 2, 0, 17)
browR.Rotation = -12
browR.BackgroundColor3 = Color3.fromRGB(36, 28, 20)
browR.BorderSizePixel = 0
browR.ZIndex = 26
browR.Parent = crest

local eyeL = Instance.new("Frame")
eyeL.Size = UDim2.new(0, 3, 0, 3)
eyeL.Position = UDim2.new(0.5, -6, 0, 19)
eyeL.BackgroundColor3 = Color3.fromRGB(36, 28, 20)
eyeL.BorderSizePixel = 0
eyeL.ZIndex = 26
eyeL.Parent = crest
addCorner(eyeL, 2)

local eyeR = Instance.new("Frame")
eyeR.Size = UDim2.new(0, 3, 0, 3)
eyeR.Position = UDim2.new(0.5, 3, 0, 19)
eyeR.BackgroundColor3 = Color3.fromRGB(36, 28, 20)
eyeR.BorderSizePixel = 0
eyeR.ZIndex = 26
eyeR.Parent = crest
addCorner(eyeR, 2)

-- Golden 3-point Crown with 3 blue sapphire gems
local crownC = Instance.new("Frame")
crownC.Size = UDim2.new(0, 10, 0, 10)
crownC.Position = UDim2.new(0.5, -5, 0, 4)
crownC.Rotation = 45
crownC.BackgroundColor3 = Color3.fromRGB(244, 196, 56)
crownC.BorderSizePixel = 0
crownC.ZIndex = 25
crownC.Parent = crest
addBorderStroke(crownC, Color3.fromRGB(36, 28, 20), 1.3, 0)

local crownL = Instance.new("Frame")
crownL.Size = UDim2.new(0, 8, 0, 9)
crownL.Position = UDim2.new(0.5, -13, 0, 6)
crownL.Rotation = -14
crownL.BackgroundColor3 = Color3.fromRGB(244, 196, 56)
crownL.BorderSizePixel = 0
crownL.ZIndex = 25
crownL.Parent = crest
addBorderStroke(crownL, Color3.fromRGB(36, 28, 20), 1.2, 0)

local crownR = Instance.new("Frame")
crownR.Size = UDim2.new(0, 8, 0, 9)
crownR.Position = UDim2.new(0.5, 5, 0, 6)
crownR.Rotation = 14
crownR.BackgroundColor3 = Color3.fromRGB(244, 196, 56)
crownR.BorderSizePixel = 0
crownR.ZIndex = 25
crownR.Parent = crest
addBorderStroke(crownR, Color3.fromRGB(36, 28, 20), 1.2, 0)

local crownBand = Instance.new("Frame")
crownBand.Size = UDim2.new(0, 26, 0, 6)
crownBand.Position = UDim2.new(0.5, -13, 0, 10)
crownBand.BackgroundColor3 = Color3.fromRGB(223, 168, 36)
crownBand.BorderSizePixel = 0
crownBand.ZIndex = 26
crownBand.Parent = crest
addCorner(crownBand, 2)
addBorderStroke(crownBand, Color3.fromRGB(36, 28, 20), 1.2, 0)

for _, gx in ipairs({ -7, 0, 7 }) do
	local gem = Instance.new("Frame")
	gem.Size = UDim2.new(0, gx == 0 and 4 or 3, 0, gx == 0 and 4 or 3)
	gem.Position = UDim2.new(0.5, gx - (gx == 0 and 2 or 1), 0, gx == 0 and 11 or 12)
	gem.BackgroundColor3 = Color3.fromRGB(70, 163, 219)
	gem.BorderSizePixel = 0
	gem.ZIndex = 27
	gem.Parent = crest
	addCorner(gem, 2)
	addBorderStroke(gem, Color3.fromRGB(36, 28, 20), 0.9, 0)
end

-- Tiny green HP bar tucked neatly underneath the King avatar frame
local hpBg = Instance.new("Frame")
hpBg.Size = UDim2.new(0, 34, 0, 4)
hpBg.Position = UDim2.new(0, 6, 1, -3)
hpBg.BackgroundColor3 = Color3.fromRGB(36, 29, 21)
hpBg.BorderSizePixel = 0
hpBg.ZIndex = 28
hpBg.Parent = bar
addCorner(hpBg, 3)
addBorderStroke(hpBg, Color3.fromRGB(90, 78, 60), 1, 0.15)

local hpFill = Instance.new("Frame")
hpFill.Size = UDim2.new(1, 0, 1, 0)
hpFill.BackgroundColor3 = Color3.fromRGB(77, 194, 91)
hpFill.BorderSizePixel = 0
hpFill.ZIndex = 29
hpFill.Parent = hpBg
addCorner(hpFill, 3)

-- Helper to create crisp compact HUD stat blocks with matching Kingshot mini-icons
local function makeHudStatSlot(xPos, width, iconBuilder)
	local wrap = Instance.new("Frame")
	wrap.Size = UDim2.new(0, width, 1, 0)
	wrap.Position = UDim2.new(0, xPos, 0, 0)
	wrap.BackgroundTransparency = 1
	wrap.ZIndex = 21
	wrap.Parent = bar

	local iconBox = Instance.new("Frame")
	iconBox.Size = UDim2.new(0, 18, 0, 18)
	iconBox.Position = UDim2.new(0, 0, 0.5, -9)
	iconBox.BackgroundTransparency = 1
	iconBox.ZIndex = 22
	iconBox.Parent = wrap
	iconBuilder(iconBox)

	local valLbl = Instance.new("TextLabel")
	valLbl.Size = UDim2.new(1, -22, 1, 0)
	valLbl.Position = UDim2.new(0, 22, 0, 0)
	valLbl.BackgroundTransparency = 1
	valLbl.TextColor3 = Color3.fromRGB(251, 248, 239)
	valLbl.Font = Enum.Font.GothamBlack
	valLbl.TextSize = 13
	valLbl.TextXAlignment = Enum.TextXAlignment.Left
	valLbl.Text = "0"
	valLbl.ZIndex = 22
	valLbl.Parent = wrap
	stripTextOutline(valLbl)
	return valLbl
end

-- Comida icon (cream fork + knife)
foodHudLbl = makeHudStatSlot(58, 78, function(b)
	local f1 = Instance.new("Frame")
	f1.Size = UDim2.new(0, 3, 0, 13); f1.Position = UDim2.new(0, 4, 0, 3)
	f1.BackgroundColor3 = Color3.fromRGB(239, 230, 201); f1.BorderSizePixel = 0; f1.ZIndex = 23; f1.Parent = b
	addCorner(f1, 1)
	local fTop = Instance.new("Frame")
	fTop.Size = UDim2.new(0, 7, 0, 5); fTop.Position = UDim2.new(0, 2, 0, 2)
	fTop.BackgroundColor3 = Color3.fromRGB(239, 230, 201); fTop.BorderSizePixel = 0; fTop.ZIndex = 23; fTop.Parent = b
	addCorner(fTop, 2)
	local k1 = Instance.new("Frame")
	k1.Size = UDim2.new(0, 4, 0, 14); k1.Position = UDim2.new(0, 12, 0, 2)
	k1.BackgroundColor3 = Color3.fromRGB(239, 230, 201); k1.BorderSizePixel = 0; k1.ZIndex = 23; k1.Parent = b
	addCorner(k1, 2)
end)

-- População icon (bearded villager bust)
popHudLbl = makeHudStatSlot(140, 68, function(b)
	local sh = Instance.new("Frame")
	sh.Size = UDim2.new(0, 14, 0, 7); sh.Position = UDim2.new(0, 2, 0, 10)
	sh.BackgroundColor3 = Color3.fromRGB(107, 81, 57); sh.BorderSizePixel = 0; sh.ZIndex = 22; sh.Parent = b
	addCorner(sh, 4); addBorderStroke(sh, Color3.fromRGB(36, 28, 20), 1, 0)
	local hd = Instance.new("Frame")
	hd.Size = UDim2.new(0, 10, 0, 10); hd.Position = UDim2.new(0, 4, 0, 1)
	hd.BackgroundColor3 = Color3.fromRGB(229, 179, 140); hd.BorderSizePixel = 0; hd.ZIndex = 23; hd.Parent = b
	addCorner(hd, 5); addBorderStroke(hd, Color3.fromRGB(36, 28, 20), 1, 0)
	local br = Instance.new("Frame")
	br.Size = UDim2.new(0, 10, 0, 5); br.Position = UDim2.new(0, 4, 0, 6)
	br.BackgroundColor3 = Color3.fromRGB(112, 73, 47); br.BorderSizePixel = 0; br.ZIndex = 24; br.Parent = b
	addCorner(br, 3)
end)

-- Ouro icon (gold coin disc with glint)
goldHudLbl = makeHudStatSlot(212, 82, function(b)
	local cn = Instance.new("Frame")
	cn.Size = UDim2.new(0, 15, 0, 16); cn.Position = UDim2.new(0, 2, 0, 1)
	cn.BackgroundColor3 = Color3.fromRGB(224, 164, 34); cn.BorderSizePixel = 0; cn.ZIndex = 22; cn.Parent = b
	addCorner(cn, 8); addBorderStroke(cn, Color3.fromRGB(43, 33, 23), 1.3, 0)
	local inCn = Instance.new("Frame")
	inCn.Size = UDim2.new(0, 9, 0, 10); inCn.Position = UDim2.new(0, 3, 0, 3)
	inCn.BackgroundColor3 = Color3.fromRGB(247, 207, 72); inCn.BorderSizePixel = 0; inCn.ZIndex = 23; inCn.Parent = cn
	addCorner(inCn, 5)
end)

-- Poder icon (crisp medieval clenched fist with thumb & knuckle creases)
powerHudLbl = makeHudStatSlot(298, 92, function(b)
	local wrist = Instance.new("Frame")
	wrist.Size = UDim2.new(0, 10, 0, 5); wrist.Position = UDim2.new(0, 3, 0, 12)
	wrist.BackgroundColor3 = Color3.fromRGB(224, 211, 178); wrist.BorderSizePixel = 0; wrist.ZIndex = 22; wrist.Parent = b
	addCorner(wrist, 2); addBorderStroke(wrist, Color3.fromRGB(43, 33, 23), 1.1, 0)
	local fist = Instance.new("Frame")
	fist.Size = UDim2.new(0, 14, 0, 10); fist.Position = UDim2.new(0, 2, 0, 3)
	fist.BackgroundColor3 = Color3.fromRGB(244, 234, 208); fist.BorderSizePixel = 0; fist.ZIndex = 23; fist.Parent = b
	addCorner(fist, 3); addBorderStroke(fist, Color3.fromRGB(43, 33, 23), 1.2, 0)
	for _, kx in ipairs({ 5, 9, 13 }) do
		local sep = Instance.new("Frame")
		sep.Size = UDim2.new(0, 1, 0, 5); sep.Position = UDim2.new(0, kx, 0, 4)
		sep.BackgroundColor3 = Color3.fromRGB(94, 76, 52); sep.BorderSizePixel = 0; sep.ZIndex = 24; sep.Parent = b
	end
	local thumb = Instance.new("Frame")
	thumb.Size = UDim2.new(0, 7, 0, 4); thumb.Position = UDim2.new(0, 1, 0, 8)
	thumb.Rotation = -18
	thumb.BackgroundColor3 = Color3.fromRGB(232, 220, 190); thumb.BorderSizePixel = 0; thumb.ZIndex = 25; thumb.Parent = b
	addCorner(thumb, 2); addBorderStroke(thumb, Color3.fromRGB(43, 33, 23), 1, 0)
end)

local divider = Instance.new("Frame")
divider.Size = UDim2.new(0, 1, 0, 22)
divider.Position = UDim2.new(0, 394, 0, 11)
divider.BackgroundColor3 = Color3.fromRGB(107, 91, 67)
divider.BackgroundTransparency = 0.25
divider.BorderSizePixel = 0
divider.ZIndex = 21
divider.Parent = bar
end

local label = Instance.new("TextLabel")
label.Size = UDim2.new(1, -408, 1, 0)
label.Position = UDim2.new(0, 404, 0, 0)
label.BackgroundTransparency = 1
label.TextColor3 = Color3.fromRGB(228, 217, 190)
label.Font = Enum.Font.GothamBold
label.TextSize = 11
label.TextXAlignment = Enum.TextXAlignment.Left
label.Text = "Castelo 1 · Muralha 1/5"
label.ZIndex = 21
label.Parent = bar
stripTextOutline(label)

local computeClientPopCap
do
	local CLIENT_POP_CAPS = {
		keep = 10, kitchen = 4, cottage = 8, windmill = 2,
		greathall = 6, sawmill = 2, smelter = 2, barracks = 4,
	}
	computeClientPopCap = function()
		local total = 0
		for id, def in pairs(PLOT_DEFS) do
			local st = localPlotState and localPlotState[id]
			if st and (st.level or 0) > 0 then
				local effKind = (def.customizableResource and st.resourceKind) or def.kind
				local base = CLIENT_POP_CAPS[effKind] or 0
				if base > 0 then
					total += math.floor(base * (1 + (st.level - 1) * 0.16) + 0.5)
				end
			end
		end
		return total
	end
end

-- Compact warm parchment active-builds strip directly below the top-left HUD bar
local activeBuildsBtn = Instance.new("TextButton")
activeBuildsBtn.Name = "ActiveBuildsStrip"
activeBuildsBtn.Size = UDim2.new(0, 276, 0, 32)
activeBuildsBtn.Position = UDim2.new(0, 12, 0, 64)
activeBuildsBtn.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
activeBuildsBtn.BackgroundTransparency = 0.04
activeBuildsBtn.TextColor3 = Color3.fromRGB(58, 49, 36)
activeBuildsBtn.Font = Enum.Font.GothamBold
activeBuildsBtn.TextSize = 11
activeBuildsBtn.TextXAlignment = Enum.TextXAlignment.Left
activeBuildsBtn.Text = ""
activeBuildsBtn.Visible = false
activeBuildsBtn.BorderSizePixel = 0
activeBuildsBtn.Parent = gui
addCorner(activeBuildsBtn, 8)
addBorderStroke(activeBuildsBtn, Color3.fromRGB(61, 52, 40), 1.8, 0.05)
stripTextOutline(activeBuildsBtn)

local activeBuildsBarFill
do
	local activeBuildsBarBg = Instance.new("Frame")
	activeBuildsBarBg.Size = UDim2.new(1, -16, 0, 5)
	activeBuildsBarBg.Position = UDim2.new(0, 8, 1, -7)
	activeBuildsBarBg.BackgroundColor3 = Color3.fromRGB(207, 197, 170)
	activeBuildsBarBg.BorderSizePixel = 0
	activeBuildsBarBg.Parent = activeBuildsBtn
	addCorner(activeBuildsBarBg, 3)

	activeBuildsBarFill = Instance.new("Frame")
	activeBuildsBarFill.Size = UDim2.new(0, 0, 1, 0)
	activeBuildsBarFill.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
	activeBuildsBarFill.BorderSizePixel = 0
	activeBuildsBarFill.Parent = activeBuildsBarBg
	addCorner(activeBuildsBarFill, 3)
end

-- Compact parchment mandatory onboarding strip directly below top bar
local onboardingStrip = Instance.new("Frame")
onboardingStrip.Name = "OnboardingBanner"
onboardingStrip.Size = UDim2.new(0, 408, 0, 36)
onboardingStrip.Position = UDim2.new(0.5, -204, 0, 62)
onboardingStrip.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
onboardingStrip.BackgroundTransparency = 0.03
onboardingStrip.Visible = false
onboardingStrip.ZIndex = 18
onboardingStrip.BorderSizePixel = 0
onboardingStrip.Parent = gui
addCorner(onboardingStrip, 9)
addBorderStroke(onboardingStrip, Color3.fromRGB(61, 52, 40), 2, 0)

local onboardingDot = Instance.new("Frame")
onboardingDot.Size = UDim2.new(0, 10, 0, 10)
onboardingDot.Position = UDim2.new(0, 11, 0.5, -5)
onboardingDot.BackgroundColor3 = Color3.fromRGB(227, 163, 30)
onboardingDot.BorderSizePixel = 0
onboardingDot.ZIndex = 19
onboardingDot.Parent = onboardingStrip
addCorner(onboardingDot, 5)

local onboardingLbl = Instance.new("TextLabel")
onboardingLbl.Size = UDim2.new(1, -120, 1, 0)
onboardingLbl.Position = UDim2.new(0, 27, 0, 0)
onboardingLbl.BackgroundTransparency = 1
onboardingLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
onboardingLbl.Font = Enum.Font.GothamBold
onboardingLbl.TextSize = 11
onboardingLbl.TextXAlignment = Enum.TextXAlignment.Left
onboardingLbl.TextTruncate = Enum.TextTruncate.AtEnd
onboardingLbl.Text = ""
onboardingLbl.ZIndex = 19
onboardingLbl.Parent = onboardingStrip
stripTextOutline(onboardingLbl)

local onboardingFocusBtn = Instance.new("TextButton")
onboardingFocusBtn.Name = "OnboardingFocusButton"
onboardingFocusBtn.Size = UDim2.new(0, 80, 0, 24)
onboardingFocusBtn.Position = UDim2.new(1, -88, 0.5, -12)
onboardingFocusBtn.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
onboardingFocusBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
onboardingFocusBtn.Font = Enum.Font.GothamBlack
onboardingFocusBtn.TextSize = 11
onboardingFocusBtn.Text = "Construir"
onboardingFocusBtn.BorderSizePixel = 0
onboardingFocusBtn.ZIndex = 19
onboardingFocusBtn.Parent = onboardingStrip
addCorner(onboardingFocusBtn, 6)
addBorderStroke(onboardingFocusBtn, Color3.fromRGB(74, 84, 34), 1.2, 0.1)
stripTextOutline(onboardingFocusBtn)

-- Non-blocking parchment toast banner for builder warnings & AFK return summaries
local noticeToast = Instance.new("Frame")
noticeToast.Name = "ActionNoticeToast"
noticeToast.Size = UDim2.new(0, 434, 0, 36)
noticeToast.Position = UDim2.new(0.5, -217, 0, 102)
noticeToast.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
noticeToast.BackgroundTransparency = 0.03
noticeToast.Visible = false
noticeToast.ZIndex = 20
noticeToast.BorderSizePixel = 0
noticeToast.Parent = gui
addCorner(noticeToast, 9)
local showActionNotice
do
	local noticeStroke = addBorderStroke(noticeToast, Color3.fromRGB(61, 52, 40), 1.8, 0)

	local noticeLbl = Instance.new("TextLabel")
	noticeLbl.Size = UDim2.new(1, -18, 1, 0)
	noticeLbl.Position = UDim2.new(0, 9, 0, 0)
	noticeLbl.BackgroundTransparency = 1
	noticeLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
	noticeLbl.Font = Enum.Font.GothamBold
	noticeLbl.TextSize = 11
	noticeLbl.TextWrapped = true
	noticeLbl.Text = ""
	noticeLbl.ZIndex = 21
	noticeLbl.Parent = noticeToast
	stripTextOutline(noticeLbl)

	local noticeToken = 0
	showActionNotice = function(kind, text)
		noticeToken += 1
		local myTok = noticeToken
		noticeLbl.Text = tostring(text or "")
		if kind == "warn" or kind == "warning" then
			logWarn(text)
			noticeToast.BackgroundColor3 = Color3.fromRGB(248, 236, 206)
			noticeStroke.Color = Color3.fromRGB(168, 118, 32)
			noticeLbl.TextColor3 = Color3.fromRGB(84, 54, 12)
		elseif kind == "error" then
			logError("Aviso", text)
			noticeToast.BackgroundColor3 = Color3.fromRGB(247, 225, 223)
			noticeStroke.Color = Color3.fromRGB(139, 48, 43)
			noticeLbl.TextColor3 = Color3.fromRGB(106, 31, 27)
		else
			logInfo(text)
			noticeToast.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
			noticeStroke.Color = Color3.fromRGB(61, 52, 40)
			noticeLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
		end
		noticeToast.Visible = true
		task.delay(4.2, function()
			if noticeToken == myTok and noticeToast.Parent then
				noticeToast.Visible = false
			end
		end)
	end
end

local activeBuildsTargetPlotId = nil
local activeModalCountdownLbl = nil
local activeModalProgressFill = nil

local function makeActionBtn(text, bg, fg, rightOffset, width, onClick)
	local btn = Instance.new("TextButton")
	btn.Size = UDim2.new(0, width, 0, 44)
	btn.AnchorPoint = Vector2.new(1, 0)
	btn.Position = UDim2.new(1, rightOffset, 0, 12)
	btn.BackgroundColor3 = bg
	btn.TextColor3 = fg
	btn.Font = Enum.Font.GothamBlack
	btn.TextSize = 13
	btn.Text = text
	btn.AutoButtonColor = true
	btn.BorderSizePixel = 0
	btn.ZIndex = 20
	btn.Parent = gui
	addCorner(btn, 9)
	stripTextOutline(btn)
	addBorderStroke(btn, Color3.fromRGB(61, 52, 40), 2, 0)
	btn.MouseButton1Click:Connect(onClick)
	return btn
end

-- Kingshot parchment modal shell with taupe-olive header strip matching reference screenshot 1:1
local modalBg = Instance.new("Frame")
modalBg.Name = "ModalFullscreenBackdrop"
modalBg.Position = UDim2.new(0, 0, 0, 0)
modalBg.Size = UDim2.new(1, 0, 1, 0)
modalBg.BackgroundColor3 = Color3.fromRGB(28, 23, 16)
modalBg.BackgroundTransparency = 0.66
modalBg.Active = true
modalBg.Visible = false
modalBg.ZIndex = 10
modalBg.Parent = gui

local modal = Instance.new("Frame")
modal.Size = UDim2.new(0, 492, 0, 266)
modal.Position = UDim2.new(0.5, -246, 0, 72)
modal.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
modal.Active = true
modal.ZIndex = 11
modal.ClipsDescendants = true
modal.Parent = modalBg
addCorner(modal, 11)
addBorderStroke(modal, Color3.fromRGB(61, 52, 40), 2.5, 0)

local modalHeader = Instance.new("Frame")
modalHeader.Name = "ModalHeader"
modalHeader.Size = UDim2.new(1, 0, 0, 42)
modalHeader.Position = UDim2.new(0, 0, 0, 0)
modalHeader.BackgroundColor3 = Color3.fromRGB(180, 166, 136)
modalHeader.BorderSizePixel = 0
modalHeader.ZIndex = 12
modalHeader.Parent = modal
addCorner(modalHeader, 11)

-- Keep header bottom seam crisp and flat while top corners match modal's rounded 11px radius
do
	local modalHeaderBottomFill = Instance.new("Frame")
	modalHeaderBottomFill.Name = "HeaderFlatBottom"
	modalHeaderBottomFill.Size = UDim2.new(1, 0, 0, 12)
	modalHeaderBottomFill.Position = UDim2.new(0, 0, 1, -12)
	modalHeaderBottomFill.BackgroundColor3 = Color3.fromRGB(180, 166, 136)
	modalHeaderBottomFill.BorderSizePixel = 0
	modalHeaderBottomFill.ZIndex = 12
	modalHeaderBottomFill.Parent = modalHeader

	local modalHeaderLine = Instance.new("Frame")
	modalHeaderLine.Size = UDim2.new(1, 0, 0, 2)
	modalHeaderLine.Position = UDim2.new(0, 0, 1, -2)
	modalHeaderLine.BackgroundColor3 = Color3.fromRGB(140, 127, 98)
	modalHeaderLine.BorderSizePixel = 0
	modalHeaderLine.ZIndex = 13
	modalHeaderLine.Parent = modalHeader
end

local modalTitle = Instance.new("TextLabel")
modalTitle.Size = UDim2.new(1, -88, 1, -2)
modalTitle.Position = UDim2.new(0, 44, 0, 0)
modalTitle.BackgroundTransparency = 1
modalTitle.TextColor3 = Color3.fromRGB(47, 39, 27)
modalTitle.TextStrokeTransparency = 1
modalTitle.Font = Enum.Font.GothamBlack
modalTitle.TextSize = 15
modalTitle.TextXAlignment = Enum.TextXAlignment.Center
modalTitle.ZIndex = 13
modalTitle.Parent = modalHeader

local closeBtn = Instance.new("TextButton")
closeBtn.Size = UDim2.new(0, 28, 0, 28)
closeBtn.Position = UDim2.new(1, -36, 0, 7)
closeBtn.BackgroundColor3 = Color3.fromRGB(152, 138, 109)
closeBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
closeBtn.Font = Enum.Font.GothamBlack
closeBtn.TextSize = 13
closeBtn.Text = "X"
closeBtn.ZIndex = 14
closeBtn.Parent = modalHeader
stripTextOutline(closeBtn)
addCorner(closeBtn, 6)
addBorderStroke(closeBtn, Color3.fromRGB(90, 78, 60), 1.4, 0.1)

local latestTroops = { archer = 2, shield = 1, knight = 0 }
local latestKeepLv = 1
local latestWallTier = 1
local localMaxBuilders = 1
local latestRankCategory = "poder"
local latestRankScope = "global"
local latestRankRows = {}
local latestRankPage = 1
local latestServerPlayerCount = 1
local rankCache = {}
local rankLoading = false
local latestAlliance = nil
local latestAllianceDir = {}

-- Bounded free-camera input controls across Base, Terreno & Globais
-- Left-drag / 1-finger touch: PAN | Right-drag / Q-E: ORBIT | Wheel / Pinch: ZOOM | WASD/Arrows: PAN
local dragMovedPx = 0
do
	local isPanning = false
	local isOrbiting = false
	local lastX = 0
	local lastY = 0
	local FREE_CAM_ZOOM_STEP = 14
	-- Cada dedo é seguido pelo seu InputObject: misturar a posição de um com a do outro
	-- fazia a câmera saltar para o outro lado
	local fingers = {}

	local function liveFingers()
		for i = #fingers, 1, -1 do
			local state = fingers[i].input.UserInputState
			if state == Enum.UserInputState.End or state == Enum.UserInputState.Cancel then
				table.remove(fingers, i)
			end
		end
		return fingers
	end

	local function findFinger(input)
		for i, finger in ipairs(fingers) do
			if finger.input == input then return finger, i end
		end
		return nil
	end

	UserInputService.InputBegan:Connect(function(input, gameProcessed)
		if gameProcessed or modalBg.Visible or player:GetAttribute("NoMundo") then return end
		if input.UserInputType == Enum.UserInputType.Touch then
			liveFingers()
			table.insert(fingers, { input = input, last = Vector2.new(input.Position.X, input.Position.Y) })
			if #fingers == 1 then
				dragMovedPx = 0
			else
				dragMovedPx += 100 -- gesto de dois dedos nunca conta como toque num terreno
			end
		elseif input.UserInputType == Enum.UserInputType.MouseButton1 then
			isPanning = true
			lastX = input.Position.X
			lastY = input.Position.Y
			dragMovedPx = 0
		elseif input.UserInputType == Enum.UserInputType.MouseButton2
			or input.UserInputType == Enum.UserInputType.MouseButton3 then
			isOrbiting = true
			lastX = input.Position.X
			lastY = input.Position.Y
		end
	end)

	UserInputService.InputChanged:Connect(function(input, gameProcessed)
		if modalBg.Visible or player:GetAttribute("NoMundo") then return end
		if input.UserInputType == Enum.UserInputType.MouseWheel then
			if not gameProcessed then
				freeCamApi.zoom(input.Position.Z * FREE_CAM_ZOOM_STEP)
			end
			return
		end
		if input.UserInputType == Enum.UserInputType.Touch then
			local finger, index = findFinger(input)
			if not finger then return end
			local previous = finger.last
			local position = Vector2.new(input.Position.X, input.Position.Y)
			finger.last = position
			if #liveFingers() >= 2 then
				if index > 2 then return end
				local a, b = fingers[1], fingers[2]
				freeCamApi.pinch(a == finger and previous or a.last, b == finger and previous or b.last, a.last, b.last)
			else
				local delta = position - previous
				dragMovedPx += math.abs(delta.X) + math.abs(delta.Y)
				if dragMovedPx > 6 then
					freeCamApi.pan(delta.X, delta.Y)
				end
			end
			return
		end
		if not isPanning and not isOrbiting then return end
		if input.UserInputType == Enum.UserInputType.MouseMovement then
			local dx = input.Position.X - lastX
			local dy = input.Position.Y - lastY
			lastX = input.Position.X
			lastY = input.Position.Y
			if isOrbiting then
				freeCamApi.orbit(dx, dy)
			elseif isPanning then
				dragMovedPx += math.abs(dx) + math.abs(dy)
				if dragMovedPx > 6 then
					freeCamApi.pan(dx, dy)
				end
			end
		end
	end)

	UserInputService.InputEnded:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.Touch then
			local _, index = findFinger(input)
			if index then table.remove(fingers, index) end
		elseif input.UserInputType == Enum.UserInputType.MouseButton1 then
			isPanning = false
		elseif input.UserInputType == Enum.UserInputType.MouseButton2
			or input.UserInputType == Enum.UserInputType.MouseButton3 then
			isOrbiting = false
		end
	end)
end

local activePlotId = nil
local activePlotDef = nil

-- Live translucent 3D building preview ghost in Workspace (sits right on the staked plot beneath the modal!)
local localPreviewGhostParts = {}
local clearLocalPreviewGhost, isPreviewStructuralPart, setLocalPreviewGhost
do
	local localPreviewGhostFolder = nil

	clearLocalPreviewGhost = function()
		localPreviewGhostParts = {}
		if localPreviewGhostFolder then
			localPreviewGhostFolder:Destroy()
			localPreviewGhostFolder = nil
		end
	end

	isPreviewStructuralPart = function(pName)
		local s = tostring(pName or "")
		if s:match("^Hit_") or s:match("FoundCurb") or s:match("FoundBase") or s:match("FoundTop")
			or s:match("Shadow") or s:match("LightAnchor") then
			return false
		end
		return true
	end

	setLocalPreviewGhost = function(prefabKey)
		clearLocalPreviewGhost()
		if not prefabKey or not PREFABS[prefabKey] then return end
		local filtered = {}
		for _, row in ipairs(PREFABS[prefabKey]) do
			if isPreviewStructuralPart(row[1]) then
				table.insert(filtered, row)
			end
		end
		if #filtered == 0 then return end
		local folder = Instance.new("Folder")
		folder.Name = "LocalPreviewGhost"
		spawnPrefabParts(folder, filtered)
		for _, p in ipairs(folder:GetDescendants()) do
			if p:IsA("BasePart") then
				p.CanCollide = false
				p.CanTouch = false
				p.CanQuery = false
				p.CastShadow = false
				p.Transparency = math.clamp((p.Transparency or 0) + 0.30, 0.28, 0.78)
				table.insert(localPreviewGhostParts, { part = p, baseT = p.Transparency })
			end
		end
		folder.Parent = Workspace
		localPreviewGhostFolder = folder
	end
end

-- Illustrated comic-outlined 3D ViewportFrame preview matching the Web drawn canvas 1:1
-- (4-offset dark-espresso outer ink contour + selective structural edge ink bars + exact 8-corner perspective fit!)
local getClientProductionSummary
do
	-- Produção por minuto igual à que o servidor paga (gerada de kingdomState.ts)
	${buildLuaProductionTables()}
	getClientProductionSummary = function(def, st, level)
		local lv = math.max(1, level or 1)
		local base = def.prod
		if def.customizableResource and st and st.resourceKind then
			base = RESOURCE_PROD[st.resourceKind] or base
		end
		if base and (base.food > 0 or base.gold > 0) then
			local mult = 1 + (lv - 1) * 0.22
			local f = math.floor(base.food * mult + 0.5)
			local g = math.floor(base.gold * mult + 0.5)
			-- Móveis evoluídos também pagam (só na construção já pronta)
			local furniture = FURNITURE_PROD[def.kind]
			if furniture and st and (st.level or 0) > 0 and typeof(st.furnitureLevels) == "table" then
				for _, fs in ipairs(furniture) do
					local fLv = math.max(fs.startLv, math.min(fs.maxLv, math.floor(tonumber(st.furnitureLevels[fs.id]) or fs.startLv)))
					f += (fLv - fs.startLv) * fs.food
					g += (fLv - fs.startLv) * fs.gold
				end
			end
			local parts = {}
			if f > 0 then table.insert(parts, "+" .. tostring(f) .. " Comida/m") end
			if g > 0 then table.insert(parts, "+" .. tostring(g) .. " Ouro/m") end
			return "Produção automática (AFK 12h): " .. table.concat(parts, " · ")
		elseif def.kind == "tower" then
			local tName = (st and st.towerType and TOWER_STATS[st.towerType] and TOWER_STATS[st.towerType].name) or "Torre"
			return "Defesa ativa · " .. tName .. " · Alcance e dano melhoram por nível"
		end
		return "Evolução do reino · Faixa Nv " .. getBandLabelForTargetLevel(lv)
	end
	for id, prod in pairs(PLOT_PROD) do
		if PLOT_DEFS[id] then PLOT_DEFS[id].prod = prod end
	end
end

local renderComicPreviewFromRows, makePreviewViewport, makeFurniturePreviewViewport, rescueCachedFurniturePreviews
do
	local FURNITURE_PART_MATCHERS = {
		-- Cozinha Real (kitchen)
		forno       = { "KitOven" },
		aparador    = { "KitCounter", "KitBread" },
		mesa        = { "KitTable" },
		despensa    = { "KitPantry" },
		-- Abrigo 1–4 (cottage)
		beliche     = { "CotBed", "CotBunk", "CotPillow" },
		mesa_abrigo = { "CotTable", "CotStool" },
		suporte     = { "CotDisplay", "CotShelf" },
		armario     = { "CotChest", "CotBucket", "CotBroom" },
		-- Quartel
		beliche_tropa = { "BarBunk" },
		suporte_armas = { "BarArmBase", "BarArmPost", "BarArmRail", "BarArmBlade", "BarArmGrip", "BarArmGuard" },
		boneco        = { "BarDummy" },
		mesa_comando  = { "BarMesa" },
		-- Salão do Trono (Castelo)
		trono       = { "KeepThrone", "KeepDais" },
		mesa_guerra = { "KeepMap" },
		cofre       = { "KeepVault" },
		banquete    = { "KeepFeast" },
	}

	local FURNITURE_CAMERA_ANGLES = {
		beliche_tropa = { yaw = -0.62, pitch = 0.46 },
		suporte_armas = { yaw = -0.35, pitch = 0.3 },
		boneco        = { yaw = -0.5,  pitch = 0.38 },
		mesa_comando  = { yaw = -0.62, pitch = 0.6 },
		trono       = { yaw = -0.4,  pitch = 0.36 },
		mesa_guerra = { yaw = -0.62, pitch = 0.62 },
		cofre       = { yaw = -0.5,  pitch = 0.46 },
		banquete    = { yaw = -0.75, pitch = 0.56 },
		forno       = { yaw = 0.72,  pitch = 0.44 },
		aparador    = { yaw = -0.52, pitch = 0.50 },
		mesa        = { yaw = -0.62, pitch = 0.56 },
		despensa    = { yaw = -0.45, pitch = 0.38 },
		beliche     = { yaw = -0.62, pitch = 0.46 },
		mesa_abrigo = { yaw = -0.62, pitch = 0.54 },
		suporte     = { yaw = -0.42, pitch = 0.34 },
		armario     = { yaw = -0.52, pitch = 0.44 },
	}

	local function matchesAnyPrefix(name, prefixes)
		for _, pref in ipairs(prefixes) do
			if string.sub(name, 1, #pref) == pref then
				return true
			end
		end
		return false
	end

	renderComicPreviewFromRows = function(rows, parent, pos, size, zIndex, opts)
		local o = opts or {}
		local baseZ = zIndex or 14
		local isFurn = (o.isFurniture == true)
		local isDimmed = (o.isDimmed == true)

		local holder = Instance.new("Frame")
		holder.Name = o.wrapName or "DrawnPreviewWrap"
		holder.Size = size
		holder.Position = pos
		holder.BackgroundTransparency = 1
		holder.ZIndex = baseZ
		holder.Parent = parent

		if not rows or #rows == 0 then return holder end

		-- Soft warm ground contact oval underneath the 3D subject (matching Web drawn card)
		local oval = Instance.new("Frame")
		oval.Name = "PreviewShadowOval"
		oval.Size = UDim2.new(isFurn and 0.66 or 0.62, 0, isFurn and 0.12 or 0.11, 0)
		oval.Position = UDim2.new(isFurn and 0.17 or 0.19, 0, isFurn and 0.80 or 0.81, 0)
		oval.BackgroundColor3 = Color3.fromRGB(42, 34, 24)
		oval.BackgroundTransparency = isDimmed and 0.94 or 0.89
		oval.BorderSizePixel = 0
		oval.ZIndex = baseZ
		oval.Parent = holder
		addCorner(oval, 999)

		-- Isometric camera direction matching Web buildingPreviewRenderer.ts (yaw=-0.62, pitch=0.56)
		local yaw = o.yaw or -0.62
		local pitch = o.pitch or 0.56
		local cy, sy = math.cos(yaw), math.sin(yaw)
		local cp, sp = math.cos(pitch), math.sin(pitch)
		local back = Vector3.new(-sy * cp, sp, cy * cp).Unit
		local right = Vector3.new(0, 1, 0):Cross(back).Unit
		local up = back:Cross(right).Unit

		-- Spawn foreground model first so we can measure every exact rotated corner in camera space
		local mainVp = Instance.new("ViewportFrame")
		mainVp.Name = "PreviewMainVP"
		mainVp.Size = UDim2.new(1, 0, 1, 0)
		mainVp.Position = UDim2.new(0, 0, 0, 0)
		mainVp.BackgroundTransparency = 1
		mainVp.Ambient = isFurn and Color3.fromRGB(205, 194, 174) or Color3.fromRGB(186, 174, 154)
		mainVp.LightColor = Color3.fromRGB(255, 246, 224)
		mainVp.LightDirection = Vector3.new(-0.36, -0.82, -0.44)
		if isDimmed then
			mainVp.ImageColor3 = Color3.fromRGB(205, 198, 186)
			mainVp.ImageTransparency = 0.44
		end
		mainVp.ZIndex = baseZ + 2
		mainVp.Parent = holder

		local model = Instance.new("Model")
		spawnPrefabParts(model, rows)
		model.Parent = mainVp

		-- Collect all structural BaseParts and compute exact tight camera-space bounds across all 8 corners
		local allParts = {}
		local minX, maxX = math.huge, -math.huge
		local minY, maxY = math.huge, -math.huge
		local minZ, maxZ = math.huge, -math.huge
		local edgeCandidates = {}
		local minEdgeMid = isFurn and 0.32 or 0.72
		local minEdgeLong = isFurn and 0.50 or 1.1
		for _, p in ipairs(model:GetDescendants()) do
			if p:IsA("BasePart") then
				p.CastShadow = false
				table.insert(allParts, p)
				local cf = p.CFrame
				local hx, hy, hz = p.Size.X * 0.5, p.Size.Y * 0.5, p.Size.Z * 0.5
				for sx = -1, 1, 2 do
					for sy = -1, 1, 2 do
						for sz = -1, 1, 2 do
							local wc = cf:PointToWorldSpace(Vector3.new(sx * hx, sy * hy, sz * hz))
							local px = wc:Dot(right)
							local py = wc:Dot(up)
							local pz = wc:Dot(back)
							if px < minX then minX = px end
							if px > maxX then maxX = px end
							if py < minY then minY = py end
							if py > maxY then maxY = py end
							if pz < minZ then minZ = pz end
							if pz > maxZ then maxZ = pz end
						end
					end
				end
				-- Eligible for hand-drawn dark-espresso comic crease edge lines (skip smoke, neon glow & tiny strips)
				local nm = tostring(p.Name)
				local dSorted = { p.Size.X, p.Size.Y, p.Size.Z }
				table.sort(dSorted)
				if p:IsA("Part") and p.Shape == Enum.PartType.Block and p.Material ~= Enum.Material.Neon and not nm:match("Smoke") and dSorted[2] >= minEdgeMid and dSorted[3] >= minEdgeLong then
					table.insert(edgeCandidates, { part = p, area = dSorted[2] * dSorted[3] })
				end
			end
		end

		if minX == math.huge then return holder end

		local midX = (minX + maxX) * 0.5
		local midY = (minY + maxY) * 0.5
		local midZ = (minZ + maxZ) * 0.5
		local spanX = math.max(0.25, maxX - minX)
		local spanY = math.max(0.25, maxY - minY)
		local spanZ = math.max(0.25, maxZ - minZ)
		local maxSpan = math.max(spanX, spanY, spanZ)

		-- Add crisp comic crease ink edge lines along the 12 edges of major structural boxes
		table.sort(edgeCandidates, function(a, b) return a.area > b.area end)
		local inkCol = Color3.fromRGB(42, 34, 24)
		local edgeThk = isFurn and math.clamp(maxSpan * 0.017, 0.032, 0.085) or math.clamp(maxSpan * 0.0115, 0.07, 0.24)
		local edgeFolder = Instance.new("Folder")
		edgeFolder.Name = "ComicInkEdges"
		local maxEdges = math.min(#edgeCandidates, isFurn and 16 or 32)
		for i = 1, maxEdges do
			local p = edgeCandidates[i].part
			local cf = p.CFrame
			local sx, sy, sz = p.Size.X, p.Size.Y, p.Size.Z
			local hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
			local offs = edgeThk * 0.22
			local function addEdge(ex, ey, ez, ox, oy, oz)
				local e = Instance.new("Part")
				e.Size = Vector3.new(ex, ey, ez)
				e.CFrame = cf * CFrame.new(ox, oy, oz)
				e.Color = inkCol
				e.Material = Enum.Material.SmoothPlastic
				e.Anchored = true
				e.CanCollide = false
				e.CastShadow = false
				e.TopSurface = Enum.SurfaceType.Smooth
				e.BottomSurface = Enum.SurfaceType.Smooth
				e.Parent = edgeFolder
			end
			for s1 = -1, 1, 2 do
				for s2 = -1, 1, 2 do
					addEdge(sx + edgeThk, edgeThk, edgeThk, 0, s1 * (hy + offs), s2 * (hz + offs))
					addEdge(edgeThk, sy + edgeThk, edgeThk, s1 * (hx + offs), 0, s2 * (hz + offs))
					addEdge(edgeThk, edgeThk, sz + edgeThk, s1 * (hx + offs), s2 * (hy + offs), 0)
				end
			end
		end
		edgeFolder.Parent = model

		-- Exact closed-form perspective fit so zero corners ever clip
		local fovDeg = 26
		local tanV = math.tan(math.rad(fovDeg * 0.5))
		local wPx = math.max(24, size.X.Offset > 0 and size.X.Offset or 120)
		local hPx = math.max(24, size.Y.Offset > 0 and size.Y.Offset or 100)
		local aspect = wPx / hPx
		local tanH = tanV * aspect
		local pad = isFurn and 0.84 or 0.80
		local dist = maxSpan * 0.8
		for _, p in ipairs(allParts) do
			local cf = p.CFrame
			local hx, hy, hz = p.Size.X * 0.5, p.Size.Y * 0.5, p.Size.Z * 0.5
			for sx = -1, 1, 2 do
				for sy = -1, 1, 2 do
					for sz = -1, 1, 2 do
						local wc = cf:PointToWorldSpace(Vector3.new(sx * hx, sy * hy, sz * hz))
						local rx = math.abs(wc:Dot(right) - midX)
						local ry = math.abs(wc:Dot(up) - midY)
						local dz = wc:Dot(back) - midZ
						local needX = dz + rx / (tanH * pad)
						local needY = dz + ry / (tanV * pad)
						if needX > dist then dist = needX end
						if needY > dist then dist = needY end
					end
				end
			end
		end
		local centerWorld = right * midX + up * midY + back * midZ
		local camCF = CFrame.lookAt(centerWorld + back * dist, centerWorld, up)

		local cam = Instance.new("Camera")
		cam.FieldOfView = fovDeg
		cam.CFrame = camCF
		cam.Parent = mainVp
		mainVp.CurrentCamera = cam

		-- 4 diagonal offset ink silhouette ViewportFrames behind foreground for bold hand-drawn contour
		local sOff = isFurn and 1.05 or 1.4
		local silOffsets = { { -sOff, -sOff }, { sOff, -sOff }, { -sOff, sOff }, { sOff, sOff } }
		for _, off in ipairs(silOffsets) do
			local svp = Instance.new("ViewportFrame")
			svp.Size = UDim2.new(1, 0, 1, 0)
			svp.Position = UDim2.new(0, off[1], 0, off[2])
			svp.BackgroundTransparency = 1
			svp.Ambient = Color3.fromRGB(255, 255, 255)
			svp.LightColor = Color3.fromRGB(255, 255, 255)
			svp.LightDirection = Vector3.new(0, -1, 0)
			svp.ImageColor3 = inkCol
			svp.ImageTransparency = isDimmed and 0.64 or 0.06
			svp.ZIndex = baseZ + 1
			svp.Parent = holder

			local sModel = Instance.new("Model")
			for _, p in ipairs(allParts) do
				local sp = p:Clone() -- mantém a forma (rampa, cilindro, esfera) na silhueta
				sp.Color = Color3.fromRGB(255, 255, 255)
				sp.Material = Enum.Material.SmoothPlastic
				sp.Anchored = true
				sp.CanCollide = false
				sp.CastShadow = false
				sp.TopSurface = Enum.SurfaceType.Smooth
				sp.BottomSurface = Enum.SurfaceType.Smooth
				sp.Parent = sModel
			end
			sModel.Parent = svp

			local sCam = Instance.new("Camera")
			sCam.FieldOfView = fovDeg
			sCam.CFrame = camCF
			sCam.Parent = svp
			svp.CurrentCamera = sCam
		end

		return holder
	end

	makePreviewViewport = function(prefabKey, parent, pos, size, zIndex)
		if not prefabKey or not PREFABS[prefabKey] then
			return renderComicPreviewFromRows(nil, parent, pos, size, zIndex)
		end
		local filtered = {}
		for _, row in ipairs(PREFABS[prefabKey]) do
			if isPreviewStructuralPart(row[1]) then
				table.insert(filtered, row)
			end
		end
		-- A peça vem girada como está na vila; a câmera da miniatura gira junto
		local def = PLOT_DEFS[string.match(prefabKey, "^[^:]+")]
		return renderComicPreviewFromRows(filtered, parent, pos, size, zIndex, { yaw = -0.62 - (def and def.yaw or 0) })
	end

	local furnCacheStore = Instance.new("Frame")
	furnCacheStore.Name = "FurnPreviewCache"
	furnCacheStore.Visible = false
	furnCacheStore.BackgroundTransparency = 1
	furnCacheStore.Size = UDim2.new(0, 0, 0, 0)
	furnCacheStore.Parent = modal

	local furnPreviewCache = {}
	local activeTierByKind = {}

	local function evictOldKindTier(kind, newTier)
		local prevTier = activeTierByKind[kind]
		if prevTier and prevTier ~= newTier then
			local staleTag = ":" .. kind .. ":t" .. tostring(prevTier) .. ":"
			for k, holder in pairs(furnPreviewCache) do
				if string.find(k, staleTag, 1, true) then
					if holder and holder.Parent then holder:Destroy() end
					furnPreviewCache[k] = nil
				end
			end
		end
		activeTierByKind[kind] = newTier
	end

	rescueCachedFurniturePreviews = function()
		for _, holder in pairs(furnPreviewCache) do
			if holder and holder.Parent and holder.Parent ~= furnCacheStore then
				holder.Parent = furnCacheStore
			end
		end
	end

	makeFurniturePreviewViewport = function(plotId, def, st, furnId, parent, pos, size, zIndex, isDimmed, slotName)
		local lv = math.max(1, (st and st.level) or 1)
		local tier = math.max(1, getVisualTier(lv))
		local kind = (def and def.kind) or "cottage"
		local slot = slotName or "card"
		evictOldKindTier(kind, tier)

		local cacheKey = slot .. ":" .. kind .. ":t" .. tostring(tier) .. ":" .. tostring(furnId) .. ":" .. (isDimmed and "d" or "b")
		local cached = furnPreviewCache[cacheKey]
		if cached and cached.Parent then
			cached.Position = pos
			cached.Size = size
			cached.ZIndex = zIndex or 14
			cached.Parent = parent
			return cached
		end

		-- Canonical yaw=0 prefab lets all 4 Abrigos (casa1..4) share identical cached 3D furniture previews
		local canonicalPlot = (kind == "cottage" and "casa1") or (kind == "barracks" and "quartel") or (kind == "keep" and "centro") or "cozinha"
		local srcRows = PREFABS[canonicalPlot .. ":t" .. tostring(tier)] or PREFABS[canonicalPlot .. ":t1"] or PREFABS[plotId .. ":t1"]
		local prefixes = FURNITURE_PART_MATCHERS[furnId]
		local filtered = {}
		if srcRows and prefixes then
			for _, row in ipairs(srcRows) do
				if matchesAnyPrefix(row[1], prefixes) then
					table.insert(filtered, row)
				end
			end
		end
		local ang = FURNITURE_CAMERA_ANGLES[furnId] or { yaw = -0.62, pitch = 0.52 }
		local holder = renderComicPreviewFromRows(filtered, parent, pos, size, zIndex, {
			wrapName = "FurnPreview_" .. tostring(furnId),
			isFurniture = true,
			isDimmed = isDimmed,
			-- O prefab vem girado como na vila: a câmera gira junto e o móvel aparece de frente
			yaw = ang.yaw - ((PLOT_DEFS[canonicalPlot] or {}).yaw or 0),
			pitch = ang.pitch,
		})
		furnPreviewCache[cacheKey] = holder
		return holder
	end
end

-- 4 iconic L-shaped corner brackets (steel-blue by default, golden-amber for interior furniture)
local function addSelectionBrackets(parent, zIndex, colOverride, edgeOverride)
	local bCol = colOverride or Color3.fromRGB(91, 166, 202)
	local bEdge = edgeOverride or Color3.fromRGB(38, 56, 68)
	local len, thk = 13, 4
	local corners = {
		{ UDim2.new(0, -3, 0, -3), UDim2.new(0, len, 0, thk), UDim2.new(0, -3, 0, -3), UDim2.new(0, thk, 0, len) },
		{ UDim2.new(1, -len + 3, 0, -3), UDim2.new(0, len, 0, thk), UDim2.new(1, -thk + 3, 0, -3), UDim2.new(0, thk, 0, len) },
		{ UDim2.new(0, -3, 1, -thk + 3), UDim2.new(0, len, 0, thk), UDim2.new(0, -3, 1, -len + 3), UDim2.new(0, thk, 0, len) },
		{ UDim2.new(1, -len + 3, 1, -thk + 3), UDim2.new(0, len, 0, thk), UDim2.new(1, -thk + 3, 1, -len + 3), UDim2.new(0, thk, 0, len) },
	}
	local holder = Instance.new("Frame")
	holder.Name = "SelectionBrackets"
	holder.Size = UDim2.new(1, 0, 1, 0)
	holder.BackgroundTransparency = 1
	holder.ZIndex = zIndex or 16
	holder.Parent = parent
	for _, spec in ipairs(corners) do
		local hBar = Instance.new("Frame")
		hBar.Position = spec[1]
		hBar.Size = spec[2]
		hBar.BackgroundColor3 = bCol
		hBar.BorderSizePixel = 0
		hBar.ZIndex = zIndex or 16
		hBar.Parent = holder
		addBorderStroke(hBar, bEdge, 1, 0.15)
		local vBar = Instance.new("Frame")
		vBar.Position = spec[3]
		vBar.Size = spec[4]
		vBar.BackgroundColor3 = bCol
		vBar.BorderSizePixel = 0
		vBar.ZIndex = zIndex or 16
		vBar.Parent = holder
		addBorderStroke(vBar, bEdge, 1, 0.15)
	end
	return holder
end

-- Cutaway roof state & Kingshot interior furniture definitions
local CLIENT_INTERIOR_FURNITURE = {
	kitchen = {
		{ id = "forno",    name = "Forno",                desc = "Um lugar para preparar e cozinhar comida.", startLv = 1, maxLv = 10, baseGold = 10, stepGold = 12, worker = true, recommended = true },
		{ id = "aparador", name = "Aparador",             desc = "Organiza os moradores em fila para receber comida.", startLv = 1, maxLv = 10, baseGold = 10, stepGold = 10 },
		{ id = "mesa",     name = "Mesa de Jantar",       desc = "Acelera o horário das refeições na cozinha.", startLv = 1, maxLv = 10, baseGold = 10, stepGold = 12 },
		{ id = "despensa", name = "Despensa",             desc = "Um armário para armazenar alimentos frescos.", startLv = 1, maxLv = 10, baseGold = 30, stepGold = 18 },
	},
	cottage = {
		{ id = "beliche",     name = "Beliche",              desc = "Dormitório aconchegante para descanso dos moradores.", startLv = 1, maxLv = 10, baseGold = 15, stepGold = 14, worker = true, recommended = true },
		{ id = "mesa_abrigo", name = "Mesa Comunitária",     desc = "Espaço central para refeições e convivência dos moradores.", startLv = 1, maxLv = 10, baseGold = 12, stepGold = 12 },
		{ id = "suporte",     name = "Suporte de exposição", desc = "Estante para provisões e utensílios. Também serve como banquinho.", startLv = 0, maxLv = 10, baseGold = 10, stepGold = 12 },
		{ id = "armario",     name = "Baú & Despensa",       desc = "Guarda ferramentas, balde e reservas para manter o abrigo organizado.", startLv = 0, maxLv = 10, baseGold = 20, stepGold = 16 },
	},
	barracks = {
		{ id = "beliche_tropa", name = "Beliche da Tropa",  desc = "Mais camas para a guarnição: cabem mais soldados em cada lote.", startLv = 1, maxLv = 10, baseGold = 30, stepGold = 25, capPerLv = 3, powerPerLv = 20, worker = true, recommended = true },
		{ id = "suporte_armas", name = "Suporte de Armas",  desc = "Lâminas e escudos em ordem aumentam o poder do reino.", startLv = 1, maxLv = 10, baseGold = 30, stepGold = 25, powerPerLv = 60 },
		{ id = "boneco",        name = "Boneco de Treino",  desc = "Treino diário deixa a guarnição mais forte.", startLv = 0, maxLv = 10, baseGold = 25, stepGold = 20, powerPerLv = 45 },
		{ id = "mesa_comando",  name = "Mesa de Comando",   desc = "Com o mapa na mesa, cada lote sai mais organizado e maior.", startLv = 0, maxLv = 10, baseGold = 40, stepGold = 30, capPerLv = 2, powerPerLv = 15 },
	},
	keep = {
		{ id = "trono",       name = "Trono Real",       desc = "Um trono à altura do reino impõe respeito e aumenta o poder.", startLv = 1, maxLv = 10, baseGold = 40, stepGold = 35, foodPerLv = 0, goldPerLv = 0, powerPerLv = 80 },
		{ id = "mesa_guerra", name = "Mesa de Guerra",   desc = "Com o mapa aberto, o conselho cuida melhor das rotas e da defesa.", startLv = 1, maxLv = 10, baseGold = 35, stepGold = 30, foodPerLv = 0, goldPerLv = 2, powerPerLv = 40 },
		{ id = "cofre",       name = "Cofre Real",       desc = "Guarda os impostos com segurança e faz o ouro render mais.", startLv = 0, maxLv = 10, baseGold = 50, stepGold = 40, foodPerLv = 0, goldPerLv = 6, powerPerLv = 20, worker = true, recommended = true },
		{ id = "banquete",    name = "Mesa de Banquete", desc = "Banquetes organizados aproveitam melhor a comida do reino.", startLv = 0, maxLv = 10, baseGold = 35, stepGold = 30, foodPerLv = 5, goldPerLv = 0, powerPerLv = 20 },
	},
}

local function hasCutawayInterior(kind)
	return kind == "kitchen" or kind == "cottage" or kind == "barracks" or kind == "keep"
end

local function getClientFurnitureLv(kind, st, spec)
	local fMap = st and st.furnitureLevels
	local raw = (typeof(fMap) == "table") and tonumber(fMap[spec.id]) or nil
	if raw then
		return math.clamp(math.floor(raw), spec.startLv, spec.maxLv)
	end
	return spec.startLv
end

local function getClientInteriorPct(kind, st)
	local list = CLIENT_INTERIOR_FURNITURE[kind]
	if not list or #list == 0 then return 0 end
	local total = 0
	for _, spec in ipairs(list) do
		total += getClientFurnitureLv(kind, st, spec)
	end
	return math.min(100, math.floor((total / 8) * 100 + 0.5))
end

local function getClientGold()
	local ls = player:FindFirstChild("leaderstats")
	local o = ls and ls:FindFirstChild("Ouro")
	return (o and tonumber(o.Value)) or 0
end

local selectedFurnByPlot = {}
local interiorTab = "mobilia"
local showOuterUpgradePlotId = nil

local restoreCutawayPlot, applyCutawayRoof
do
	${buildLuaCutawayTables()}

	local function startsWithAny(name, prefixes)
		for _, prefix in ipairs(prefixes) do
			if string.sub(name, 1, #prefix) == prefix then return true end
		end
		return false
	end

	local activeCutawayPlotId = nil
	local cutawayOriginals = {}

	restoreCutawayPlot = function()
		for part, orig in pairs(cutawayOriginals) do
			if part and part.Parent then
				part.Transparency = orig.tr
				part.CanCollide = orig.cc
				part.CastShadow = orig.cs
			end
		end
		cutawayOriginals = {}
		activeCutawayPlotId = nil
	end

	applyCutawayRoof = function(plotId, kind, st)
		restoreCutawayPlot()
		if not plotId or not hasCutawayInterior(kind) then return end
		local folder = localPlotsFolder:FindFirstChild("Plot_" .. plotId)
		if not folder then return end
		local hidden = { table.unpack(CUTAWAY_PART_PREFIXES[kind]) }
		for _, spec in ipairs(CLIENT_INTERIOR_FURNITURE[kind]) do
			local parts = OPTIONAL_FURNITURE_PARTS[kind][spec.id]
			if parts and getClientFurnitureLv(kind, st, spec) <= 0 then
				for _, prefix in ipairs(parts) do
					table.insert(hidden, prefix)
				end
			end
		end
		for _, inst in ipairs(folder:GetDescendants()) do
			if inst:IsA("BasePart") then
				if startsWithAny(inst.Name, hidden) then
					cutawayOriginals[inst] = { tr = inst.Transparency, cc = inst.CanCollide, cs = inst.CastShadow }
					inst.Transparency = 1
					inst.CanCollide = false
					inst.CastShadow = false
				end
			end
		end
		activeCutawayPlotId = plotId
	end
end

-- Clicking "X" closes the modal AND smoothly returns camera straight back to active zone!
local lastModalClosedAt = 0
local function closeModalAndResetCamera()
	if not modalBg.Visible then return end
	modalBg.Visible = false
	restoreCutawayPlot()
	showOuterUpgradePlotId = nil
	clearLocalPreviewGhost()
	modal.Size = UDim2.new(0, 492, 0, 266)
	modal.Position = UDim2.new(0.5, -246, 0, 72)
	modalBg.BackgroundTransparency = 0.84
	activePlotId = nil
	activePlotDef = nil
	lastModalClosedAt = os.clock()
	returnToZone()
end

closeBtn.MouseButton1Click:Connect(closeModalAndResetCamera)

local content = Instance.new("Frame")
content.Size = UDim2.new(1, -28, 1, -56)
content.Position = UDim2.new(0, 14, 0, 48)
content.BackgroundTransparency = 1
content.ZIndex = 12
content.Parent = modal

local function clearContent()
	activeModalCountdownLbl = nil
	activeModalProgressFill = nil
	rescueCachedFurniturePreviews()
	for _, c in ipairs(content:GetChildren()) do
		c:Destroy()
	end
end

local function makeCardBtn(text, xScale, widthScale, bg, fg, onClick, yOffset, height, keepOpen)
	local btn = Instance.new("TextButton")
	btn.Size = UDim2.new(widthScale, -6, 0, height or 120)
	btn.Position = UDim2.new(xScale, 3, 0, yOffset or 6)
	btn.BackgroundColor3 = bg
	btn.TextColor3 = fg
	btn.Font = Enum.Font.GothamBold
	btn.TextSize = 12
	btn.TextWrapped = true
	btn.Text = text
	btn.ZIndex = 13
	btn.BorderSizePixel = 0
	btn.Parent = content
	addCorner(btn, 8)
	stripTextOutline(btn)
	addBorderStroke(btn, Color3.fromRGB(115, 102, 74), 1.3, 0.25)
	local clicked = false
	btn.MouseButton1Click:Connect(function()
		if clicked then return end
		clicked = true
		onClick()
		if keepOpen then
			task.delay(0.25, function()
				if btn.Parent then clicked = false end
			end)
		else
			closeModalAndResetCamera()
		end
	end)
	return btn
end

local getClientSellLockReason
do
	local function isClientCoreBaseResourceDef(def)
		if not def or def.customizableResource then return false end
		if (def.zone or "base") ~= "base" then return false end
		return def.kind == "windmill" or def.kind == "sawmill" or def.kind == "smelter"
	end

	getClientSellLockReason = function(def, st)
		if not def or not st or (st.level or 0) <= 0 then return nil end
		if isClientCoreBaseResourceDef(def) then
			return "Venda bloqueada · Construção essencial de recursos"
		end
		return nil
	end
end

local CLIENT_REQUIRED_BASE_RESOURCES = { "moinho", "serraria", "fundicao" }
local CLIENT_FOUNDATION_DIMS = {
	moinho = { w = 15.6, d = 12.6 },
	serraria = { w = 17.4, d = 15.0 },
	fundicao = { w = 20.6, d = 17.2 },
}

local function getClientOnboardingState()
	local completed = 0
	local activeBuildId = nil
	local nextTargetId = nil
	for _, id in ipairs(CLIENT_REQUIRED_BASE_RESOURCES) do
		local st = localPlotState and localPlotState[id]
		if st and (st.level or 0) >= 1 then
			completed += 1
		elseif st and st.construction then
			if not activeBuildId then activeBuildId = id end
		elseif not nextTargetId then
			nextTargetId = id
		end
	end
	local total = #CLIENT_REQUIRED_BASE_RESOURCES
	local active = completed < total
	local focusId = active and ((not activeBuildId and nextTargetId) or activeBuildId) or nil
	return {
		active = active,
		completed = completed,
		total = total,
		activeBuildId = activeBuildId,
		nextTargetId = active and not activeBuildId and nextTargetId or nil,
		focusId = focusId,
	}
end

local visitingSnapshot = nil

local function getClientOnboardingBlockReason(plotId, action)
	if visitingSnapshot ~= nil then return nil end
	local ob = getClientOnboardingState()
	if not ob.active then return nil end
	local focusDef = ob.focusId and PLOT_DEFS[ob.focusId]
	local focusLabel = focusDef and focusDef.label or "Moinho de Trigo"
	local progTag = tostring(ob.completed) .. "/" .. tostring(ob.total)
	if action == "upgrade" then
		if ob.activeBuildId then
			return "Primeiros passos (" .. progTag .. "): aguarde a conclusão de " .. focusLabel .. " antes de evoluir."
		end
		return "Primeiros passos (" .. progTag .. "): construa primeiro " .. focusLabel .. " na Base antes de evoluir."
	end
	if ob.activeBuildId and plotId ~= ob.activeBuildId then
		return "Primeiros passos (" .. progTag .. "): aguarde a conclusão de " .. focusLabel .. "."
	end
	if ob.nextTargetId and plotId ~= ob.nextTargetId then
		return "Primeiros passos (" .. progTag .. "): siga o quadrado brilhante em " .. focusLabel .. " primeiro."
	end
	return nil
end

-- Glowing/blinking golden hollow square indicator around the mandatory onboarding plot on the ground
local obParts = {}
local obHaloParts = {}
local obCornerParts = {}
local obCurrentPlotId = nil
local syncOnboardingIndicatorAndBanner
do
local onboardingFolder = Instance.new("Folder")
onboardingFolder.Name = "OnboardingIndicator"
onboardingFolder.Parent = Workspace

local function makeObPart(name, color, transp)
	local p = Instance.new("Part")
	p.Name = name
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.CastShadow = false
	p.Material = Enum.Material.Neon
	p.Color = color
	p.Transparency = transp
	p.Parent = onboardingFolder
	return p
end

local function clearOnboardingIndicator()
	obCurrentPlotId = nil
	onboardingFolder:ClearAllChildren()
	table.clear(obParts)
	table.clear(obHaloParts)
	table.clear(obCornerParts)
end

syncOnboardingIndicatorAndBanner = function()
	if visitingSnapshot ~= nil or Tela.ocupada() then
		clearOnboardingIndicator()
		onboardingStrip.Visible = false
		return
	end
	local ob = getClientOnboardingState()
	if not ob.active or not ob.focusId then
		clearOnboardingIndicator()
		onboardingStrip.Visible = false
		return
	end
	local focusDef = PLOT_DEFS[ob.focusId]
	local focusLabel = focusDef and focusDef.label or ob.focusId
	onboardingStrip.Visible = true
	if ob.activeBuildId then
		onboardingLbl.Text = "Primeiros passos (" .. tostring(ob.completed) .. "/" .. tostring(ob.total) .. "): Construindo " .. focusLabel .. "..."
		onboardingFocusBtn.Text = "Ver obra"
	else
		onboardingLbl.Text = "Primeiros passos (" .. tostring(ob.completed) .. "/" .. tostring(ob.total) .. "): Construa " .. focusLabel
		onboardingFocusBtn.Text = "Construir"
	end

	local targetId = ob.nextTargetId
	if not targetId then
		if obCurrentPlotId ~= nil then clearOnboardingIndicator() end
		return
	end
	if obCurrentPlotId == targetId then return end
	clearOnboardingIndicator()
	obCurrentPlotId = targetId
	local tDef = PLOT_DEFS[targetId]
	local dims = CLIENT_FOUNDATION_DIMS[targetId] or { w = 16, d = 14 }
	if not tDef then return end

	local w = dims.w + 1.5
	local d = dims.d + 1.5
	local thick = 0.85
	local yCore = 0.34
	local goldCore = Color3.fromRGB(255, 210, 63)
	local goldHalo = Color3.fromRGB(245, 158, 11)
	local goldCorner = Color3.fromRGB(254, 240, 138)

	local nBar = makeObPart("ObNorth", goldCore, 0.15)
	nBar.Size = Vector3.new(w + thick, 0.16, thick)
	nBar.Position = Vector3.new(tDef.x, yCore, tDef.z - d / 2)
	local sBar = makeObPart("ObSouth", goldCore, 0.15)
	sBar.Size = Vector3.new(w + thick, 0.16, thick)
	sBar.Position = Vector3.new(tDef.x, yCore, tDef.z + d / 2)
	local wBar = makeObPart("ObWest", goldCore, 0.15)
	wBar.Size = Vector3.new(thick, 0.16, d - thick)
	wBar.Position = Vector3.new(tDef.x - w / 2, yCore, tDef.z)
	local eBar = makeObPart("ObEast", goldCore, 0.15)
	eBar.Size = Vector3.new(thick, 0.16, d - thick)
	eBar.Position = Vector3.new(tDef.x + w / 2, yCore, tDef.z)
	obParts = { nBar, sBar, wBar, eBar }

	local hw = dims.w + 3.0
	local hd = dims.d + 3.0
	local hThick = 1.8
	local yHalo = 0.25
	local hn = makeObPart("ObHaloN", goldHalo, 0.62)
	hn.Size = Vector3.new(hw + hThick, 0.08, hThick)
	hn.Position = Vector3.new(tDef.x, yHalo, tDef.z - hd / 2)
	local hs = makeObPart("ObHaloS", goldHalo, 0.62)
	hs.Size = Vector3.new(hw + hThick, 0.08, hThick)
	hs.Position = Vector3.new(tDef.x, yHalo, tDef.z + hd / 2)
	local hwe = makeObPart("ObHaloW", goldHalo, 0.62)
	hwe.Size = Vector3.new(hThick, 0.08, hd - hThick)
	hwe.Position = Vector3.new(tDef.x - hw / 2, yHalo, tDef.z)
	local hea = makeObPart("ObHaloE", goldHalo, 0.62)
	hea.Size = Vector3.new(hThick, 0.08, hd - hThick)
	hea.Position = Vector3.new(tDef.x + hw / 2, yHalo, tDef.z)
	obHaloParts = { hn, hs, hwe, hea }

	local cLen = 3.2
	local cThick = 1.15
	local cH = 0.3
	local yC = 0.42
	local corners = {
		{ -w / 2 + cLen / 2 - thick / 2, -d / 2, cLen, cThick },
		{ -w / 2, -d / 2 + cLen / 2 - thick / 2, cThick, cLen },
		{ w / 2 - cLen / 2 + thick / 2, -d / 2, cLen, cThick },
		{ w / 2, -d / 2 + cLen / 2 - thick / 2, cThick, cLen },
		{ -w / 2 + cLen / 2 - thick / 2, d / 2, cLen, cThick },
		{ -w / 2, d / 2 - cLen / 2 + thick / 2, cThick, cLen },
		{ w / 2 - cLen / 2 + thick / 2, d / 2, cLen, cThick },
		{ w / 2, d / 2 - cLen / 2 + thick / 2, cThick, cLen },
	}
	for i, spec in ipairs(corners) do
		local cp = makeObPart("ObCorner_" .. tostring(i), goldCorner, 0.1)
		cp.Size = Vector3.new(spec[3], cH, spec[4])
		cp.Position = Vector3.new(tDef.x + spec[1], yC, tDef.z + spec[2])
		table.insert(obCornerParts, cp)
	end
end
end

local onOnboardingGoClick = nil

local function renderOnboardingBlockNotice(msg, yPos)
	local ob = getClientOnboardingState()
	local targetId = ob.nextTargetId or ob.focusId
	local targetDef = targetId and PLOT_DEFS[targetId] or nil
	local obBox = Instance.new("Frame")
	obBox.Size = UDim2.new(0.96, 0, 0, 44)
	obBox.Position = UDim2.new(0.02, 0, 0, yPos or 0)
	obBox.BackgroundColor3 = Color3.fromRGB(246, 236, 210)
	obBox.ZIndex = 13
	obBox.BorderSizePixel = 0
	obBox.Parent = content
	addCorner(obBox, 8)
	addBorderStroke(obBox, Color3.fromRGB(196, 139, 34), 1.3, 0.15)

	local obLbl = Instance.new("TextLabel")
	obLbl.Size = UDim2.new(targetDef and 0.69 or 0.94, -8, 1, -6)
	obLbl.Position = UDim2.new(0, 10, 0, 3)
	obLbl.BackgroundTransparency = 1
	obLbl.TextColor3 = Color3.fromRGB(90, 59, 12)
	obLbl.Font = Enum.Font.GothamBold
	obLbl.TextSize = 11
	obLbl.TextXAlignment = Enum.TextXAlignment.Left
	obLbl.TextWrapped = true
	obLbl.Text = msg
	obLbl.ZIndex = 14
	obLbl.Parent = obBox
	stripTextOutline(obLbl)

	if targetDef then
		local goBtn = Instance.new("TextButton")
		goBtn.Size = UDim2.new(0.28, -4, 0, 28)
		goBtn.Position = UDim2.new(0.71, 0, 0.5, -14)
		goBtn.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
		goBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
		goBtn.Font = Enum.Font.GothamBlack
		goBtn.TextSize = 10
		goBtn.Text = "Ir p/ " .. tostring(targetDef.label):match("^%S+")
		goBtn.BorderSizePixel = 0
		goBtn.ZIndex = 14
		goBtn.Parent = obBox
		addCorner(goBtn, 6)
		addBorderStroke(goBtn, Color3.fromRGB(74, 84, 34), 1.2, 0.1)
		stripTextOutline(goBtn)
		goBtn.MouseButton1Click:Connect(function()
			if onOnboardingGoClick then
				onOnboardingGoClick(targetId)
			end
		end)
	end
end

local function renderSellLockedNotice(msg, yPos)
	local lockBox = Instance.new("TextLabel")
	lockBox.Size = UDim2.new(0.84, -6, 0, 34)
	lockBox.Position = UDim2.new(0.08, 3, 0, yPos or 98)
	lockBox.BackgroundColor3 = Color3.fromRGB(232, 224, 202)
	lockBox.TextColor3 = Color3.fromRGB(63, 79, 96)
	lockBox.Font = Enum.Font.GothamBold
	lockBox.TextSize = 11
	lockBox.TextWrapped = true
	lockBox.Text = msg
	lockBox.ZIndex = 13
	lockBox.BorderSizePixel = 0
	lockBox.Parent = content
	addCorner(lockBox, 8)
	addBorderStroke(lockBox, Color3.fromRGB(142, 156, 171), 1, 0.25)
	stripTextOutline(lockBox)
end

local function renderTowerSellControls(plotId, def, st, displayLabel, yPos)
	local baseY = yPos or 136
	local refundGold, refundFood = getTowerSellRefund(def, st)
	local actionPrefix = def.customizableResource and ("Excluir " .. (displayLabel or "Construção")) or "Vender Torre"
	local sellBtn = Instance.new("TextButton")
	sellBtn.Size = UDim2.new(0.92, 0, 0, 36)
	sellBtn.Position = UDim2.new(0.04, 0, 0, baseY)
	sellBtn.BackgroundColor3 = Color3.fromRGB(244, 224, 221)
	sellBtn.TextColor3 = Color3.fromRGB(122, 34, 30)
	sellBtn.Font = Enum.Font.GothamBold
	sellBtn.TextSize = 12
	sellBtn.Text = actionPrefix .. " (50%): +" .. tostring(refundGold) .. " Ouro · +" .. tostring(refundFood) .. " Comida"
	sellBtn.ZIndex = 13
	sellBtn.BorderSizePixel = 0
	sellBtn.Parent = content
	addCorner(sellBtn, 8)
	addBorderStroke(sellBtn, Color3.fromRGB(168, 85, 85), 1.3, 0.25)

	local confirmWrap = Instance.new("Frame")
	confirmWrap.Size = UDim2.new(0.92, 0, 0, 48)
	confirmWrap.Position = UDim2.new(0.04, 0, 0, baseY - 6)
	confirmWrap.BackgroundTransparency = 1
	confirmWrap.Visible = false
	confirmWrap.ZIndex = 13
	confirmWrap.Parent = content

	local askLbl = Instance.new("TextLabel")
	askLbl.Size = UDim2.new(1, 0, 0, 14)
	askLbl.BackgroundTransparency = 1
	askLbl.TextColor3 = Color3.fromRGB(110, 31, 31)
	askLbl.Font = Enum.Font.GothamBold
	askLbl.TextSize = 10
	askLbl.Text = "Tem certeza que deseja excluir " .. tostring(displayLabel or "esta construção") .. "?"
	askLbl.ZIndex = 14
	askLbl.Parent = confirmWrap
	stripTextOutline(askLbl)

	local confirmBtn = Instance.new("TextButton")
	confirmBtn.Size = UDim2.new(0.60, -4, 0, 32)
	confirmBtn.Position = UDim2.new(0, 0, 0, 16)
	confirmBtn.BackgroundColor3 = Color3.fromRGB(156, 58, 58)
	confirmBtn.TextColor3 = Color3.fromRGB(249, 244, 244)
	confirmBtn.Font = Enum.Font.GothamBold
	confirmBtn.TextSize = 11
	confirmBtn.Text = "Confirmar (+" .. tostring(refundGold) .. "O / +" .. tostring(refundFood) .. "C)"
	confirmBtn.ZIndex = 14
	confirmBtn.BorderSizePixel = 0
	confirmBtn.Parent = confirmWrap
	addCorner(confirmBtn, 8)

	local cancelBtn = Instance.new("TextButton")
	cancelBtn.Size = UDim2.new(0.40, -4, 0, 32)
	cancelBtn.Position = UDim2.new(0.60, 4, 0, 16)
	cancelBtn.BackgroundColor3 = Color3.fromRGB(214, 201, 165)
	cancelBtn.TextColor3 = Color3.fromRGB(34, 47, 60)
	cancelBtn.Font = Enum.Font.GothamBold
	cancelBtn.TextSize = 11
	cancelBtn.Text = "Voltar"
	cancelBtn.ZIndex = 14
	cancelBtn.BorderSizePixel = 0
	cancelBtn.Parent = confirmWrap
	addCorner(cancelBtn, 8)

	local confirmed = false
	sellBtn.MouseButton1Click:Connect(function()
		sellBtn.Visible = false
		confirmWrap.Visible = true
	end)
	cancelBtn.MouseButton1Click:Connect(function()
		confirmWrap.Visible = false
		sellBtn.Visible = true
	end)
	confirmBtn.MouseButton1Click:Connect(function()
		if confirmed then return end
		confirmed = true
		remotes.SellTower:FireServer(plotId)
		closeModalAndResetCamera()
	end)
end

-- Top-right "Tropas" button removed: troops are trained directly inside the 2-story Quartel building!
local barracksTab = "detalhes"
local barracksUnit = "shield"
local barracksQty = 1
local barracksShowTable = false
local barracksTablePage = 1

-- Dynamically dock the resource bar right next to Roblox's official topbar buttons
-- and align Tropas cleanly at the far top-right corner across PC, Tablet & Mobile.
-- Uma ScreenGui invisível ocupa só a faixa livre do topo (fora dos botões do Roblox e do
-- recorte da câmera do celular): medir por ela evita a barra entrar atrás dos botões
local topbarFree = Instance.new("Frame")
do
	local ok = pcall(function()
		local probeGui = Instance.new("ScreenGui")
		probeGui.Name = "KingshotAreaLivre"
		probeGui.ResetOnSpawn = false
		probeGui.ScreenInsets = Enum.ScreenInsets.TopbarSafeInsets
		topbarFree.Size = UDim2.fromScale(1, 1)
		topbarFree.BackgroundTransparency = 1
		topbarFree.Parent = probeGui
		probeGui.Parent = player:WaitForChild("PlayerGui")
	end)
	if not ok then
		logWarn("TopbarSafeInsets indisponível: usando TopbarInset")
	end
end

local visitBannerRef = nil
local function layoutTopHud()
	local camObj = Workspace.CurrentCamera
	local vpSize = camObj and camObj.ViewportSize or Vector2.new(1280, 720)
	local vpW = math.max(320, vpSize.X)
	local insetRect = nil
	local okTop, errTop = pcall(function() insetRect = GuiService.TopbarInset end)
	if not okTop then
		logWarn("TopbarInset indisponível: " .. tostring(errTop))
	end
	local topLeftInset = Vector2.new(0, 0)
	local okGi, errGi = pcall(function() topLeftInset = GuiService:GetGuiInset() end)
	if not okGi then
		logWarn("GetGuiInset indisponível: " .. tostring(errGi))
	end

	local topH = 58
	if insetRect and insetRect.Height >= 36 then
		topH = insetRect.Height
	elseif topLeftInset.Y >= 36 then
		topH = topLeftInset.Y
	end

	local leftOccupied = 188
	if insetRect and insetRect.Min.X >= 48 then
		leftOccupied = insetRect.Min.X
	end

	local rightSafe = 12
	if insetRect and insetRect.Max.X > 0 and vpW > insetRect.Max.X then
		rightSafe = math.max(12, math.floor(vpW - insetRect.Max.X) + 8)
	end

	-- A faixa livre medida na mesma tela do HUD manda; o cálculo acima fica de reserva
	if topbarFree.AbsoluteSize.X > 200 then
		local left = topbarFree.AbsolutePosition.X - gui.AbsolutePosition.X
		local right = left + topbarFree.AbsoluteSize.X
		local screenW = gui.AbsoluteSize.X > 0 and gui.AbsoluteSize.X or vpW
		leftOccupied = math.max(0, left)
		rightSafe = math.max(12, math.floor(screenW - right) + 8)
		vpW = screenW
	end

	local pillH = math.clamp(math.floor(topH - 14), 40, 48)
	local barX = math.floor(leftOccupied + 8)
	local barY = math.max(6, math.floor(topH - pillH - 2))
	local availW = math.max(220, vpW - rightSafe - 14 - barX)
	local scale = math.clamp(availW / 560, 0.56, 1)

	bar.Size = UDim2.new(0, 560, 0, pillH)
	barScale.Scale = scale
	bar.Position = UDim2.new(0, barX, 0, barY + math.floor((pillH * (1 - scale)) * 0.5))
	if visitBannerRef then
		local visitW = math.clamp(vpW - rightSafe - barX, 260, 560)
		visitBannerRef.Size = UDim2.new(0, visitW, 0, pillH)
		visitBannerRef.Position = UDim2.new(0, barX, 0, barY)
	end
	activeBuildsBtn.Position = UDim2.new(0, barX, 0, math.max(62, barY + math.ceil(pillH * scale) + 8))
	onboardingStrip.Position = UDim2.new(0.5, -204, 0, math.max(64, topH + 8))
	noticeToast.Position = UDim2.new(0.5, -217, 0, math.max(106, topH + 50))
end

layoutTopHud()
task.defer(layoutTopHud)
-- Os botões do Roblox mudam (voz, chat, girar o celular): a barra se ajusta junto
topbarFree:GetPropertyChangedSignal("AbsolutePosition"):Connect(layoutTopHud)
topbarFree:GetPropertyChangedSignal("AbsoluteSize"):Connect(layoutTopHud)
do
	local okTopSig, errTopSig = pcall(function()
		GuiService:GetPropertyChangedSignal("TopbarInset"):Connect(layoutTopHud)
	end)
	if not okTopSig then
		logWarn("Sinal TopbarInset indisponível: " .. tostring(errTopSig))
	end
end
if Workspace.CurrentCamera then
	Workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(layoutTopHud)
end
Workspace:GetPropertyChangedSignal("CurrentCamera"):Connect(function()
	if Workspace.CurrentCamera then
		Workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(layoutTopHud)
	end
	layoutTopHud()
end)

-- Read-only Visit Mode banner (a transição é a tela do carregamento, em KingshotTela)
-- visitingSnapshot hoisted above onboarding helpers
local ownPlotState = {}
local ownKeepLv = 1
local ownWallTier = 1
local visitNoticeMsg = ""
local visitNoticeIsWarn = false
-- Preenchidos quando a visita começa, para voltar ao mesmo lugar de onde ela saiu
local visitaDoMundo = nil
local visitaDoModal = nil

local visitBanner = Instance.new("Frame")
visitBanner.Name = "VisitModeBanner"
visitBanner.Size = UDim2.new(0, 440, 0, 44)
visitBanner.AnchorPoint = Vector2.new(0, 0)
visitBanner.Position = UDim2.new(0, 196, 0, 12)
visitBanner.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
visitBanner.BackgroundTransparency = 0.02
visitBanner.Visible = false
visitBanner.BorderSizePixel = 0
visitBanner.Parent = gui
visitBannerRef = visitBanner
layoutTopHud()
addCorner(visitBanner, 9)
addBorderStroke(visitBanner, Color3.fromRGB(61, 52, 40), 2, 0)

do
	local visitBadgeDot = Instance.new("Frame")
	visitBadgeDot.Name = "VisitStatusDot"
	visitBadgeDot.Size = UDim2.new(0, 8, 0, 8)
	visitBadgeDot.AnchorPoint = Vector2.new(0, 0.5)
	visitBadgeDot.Position = UDim2.new(0, 12, 0.5, 0)
	visitBadgeDot.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
	visitBadgeDot.BorderSizePixel = 0
	visitBadgeDot.Parent = visitBanner
	addCorner(visitBadgeDot, 4)
end

local visitLabel = Instance.new("TextLabel")
visitLabel.Size = UDim2.new(1, -138, 1, 0)
visitLabel.Position = UDim2.new(0, 26, 0, 0)
visitLabel.BackgroundTransparency = 1
visitLabel.TextColor3 = Color3.fromRGB(47, 39, 27)
visitLabel.Font = Enum.Font.GothamBlack
visitLabel.TextSize = 12
visitLabel.TextXAlignment = Enum.TextXAlignment.Left
visitLabel.TextTruncate = Enum.TextTruncate.AtEnd
visitLabel.Text = "Visitando..."
visitLabel.Parent = visitBanner
stripTextOutline(visitLabel)

local visitBackBtn = Instance.new("TextButton")
visitBackBtn.Size = UDim2.new(0, 102, 0, 28)
visitBackBtn.AnchorPoint = Vector2.new(1, 0.5)
visitBackBtn.Position = UDim2.new(1, -8, 0.5, 0)
visitBackBtn.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
visitBackBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
visitBackBtn.Font = Enum.Font.GothamBlack
visitBackBtn.TextSize = 11
visitBackBtn.Text = "Voltar p/ base"
visitBackBtn.BorderSizePixel = 0
visitBackBtn.Parent = visitBanner
addCorner(visitBackBtn, 6)
addBorderStroke(visitBackBtn, Color3.fromRGB(74, 84, 34), 1.2, 0.1)
stripTextOutline(visitBackBtn)

local function applyRenderedKingdom(plots, keepLv)
	PREFABS._tier = math.clamp(getVisualTier(keepLv or 1), 1, 5)
	if plots then
		for id, st in pairs(plots) do
			rebuildLocalPlot(id, st)
			syncPlotScaffolding(id, PLOT_DEFS[id], st)
		end
	end
	rebuildCastleWall(keepLv or 1)
end

local openPlotModalLocal

visitBackBtn.MouseButton1Click:Connect(function()
	if not visitingSnapshot or Tela.ocupada() then return end
	local viagem = visitaDoMundo
	local modalDeOrigem = visitaDoModal
	local backZone = visitingSnapshot.isBot and "base" or "globais"
	local texto = viagem and "Voltando para o Mundo..." or "Voltando para sua base..."
	Tela.trocar(texto, function()
		visitingSnapshot = nil
		visitaDoMundo = nil
		visitaDoModal = nil
		localPlotState = ownPlotState
		latestKeepLv = ownKeepLv
		latestWallTier = ownWallTier
		applyRenderedKingdom(ownPlotState, ownKeepLv)
		visitBanner.Visible = false
		bar.Visible = true
		syncOnboardingIndicatorAndBanner()
		snapCameraToZone(backZone)
		if viagem then
			viagem.voltarAoMundo()
		elseif modalDeOrigem then
			openPlotModalLocal(modalDeOrigem, true)
		end
	end)
end)

local function renderPlotModal(plotId, st, def)
	clearContent()
	modal.Size = UDim2.new(0, 492, 0, 266)
	modal.Position = UDim2.new(0.5, -246, 0, 68)
	modalBg.BackgroundTransparency = 0.84
	modalTitle.TextXAlignment = Enum.TextXAlignment.Center
	local lv = (st and st.level) or 0
	local tier = getVisualTier(lv)
	local displayLabel = tostring(def.label)
	if def.customizableResource and st and st.resourceKind and RESOURCE_STATS[st.resourceKind] then
		displayLabel = RESOURCE_STATS[st.resourceKind].name
	elseif def.kind == "tower" and st and st.towerType and TOWER_STATS[st.towerType] then
		displayLabel = TOWER_STATS[st.towerType].name
	end

	if def.kind == "leaderboard" then
		clearLocalPreviewGhost()
		if latestKeepLv < GLOBAL_AREA_UNLOCK_LV then
			modalTitle.Text = "Praça dos Líderes · Bloqueado"
			makeCardBtn(
				"Progresso do Castelo: " .. tostring(latestKeepLv) .. "/" .. tostring(GLOBAL_AREA_UNLOCK_LV) .. "\\nEvolua o Centro da Vila até Nv " .. tostring(GLOBAL_AREA_UNLOCK_LV) .. " para liberar o Placar Global.\\nClique para ir ao Castelo!",
				0.08, 0.84, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
				function()
					freeCamApi.focusZone("base")
				end,
				24, 130
			)
		else
			modal.Size = UDim2.new(0, 492, 0, 286)
			modal.Position = UDim2.new(0.5, -246, 0, 72)
			local baseTitle = (latestRankScope == "local") and "Placar do Servidor" or "Placar Global"
			modalTitle.Text = rankLoading and (baseTitle .. " (atualizando...)") or baseTitle
			local function switchRankTab(nextScope, nextCat)
				latestRankScope = nextScope
				latestRankCategory = nextCat
				latestRankPage = 1
				visitNoticeMsg = ""
				visitNoticeIsWarn = false
				local cacheKey = nextScope .. ":" .. nextCat
				local cached = rankCache[cacheKey]
				if cached then
					latestRankRows = cached.rows or {}
					rankLoading = false
				else
					latestRankRows = {}
					rankLoading = true
				end
				-- Render immediately on the same frame (0ms lag on tab switch!)
				renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
				if not cached or (os.clock() - cached.at) > 10 then
					remotes.RequestLeaderboard:FireServer(nextCat, nextScope)
				end
			end
			local scopes = {
				{ id = "global", label = "Global", x = 0 },
				{ id = "local", label = "Servidor (" .. tostring(latestServerPlayerCount) .. ")", x = 0.5 },
			}
			for _, sc in ipairs(scopes) do
				local active = (latestRankScope == sc.id)
				makeCardBtn(
					sc.label,
					sc.x, 0.5,
					active and Color3.fromRGB(42, 59, 76) or Color3.fromRGB(215, 223, 232),
					active and Color3.fromRGB(242, 246, 250) or Color3.fromRGB(34, 47, 60),
					function()
						switchRankTab(sc.id, latestRankCategory)
					end,
					0, 28, true
				)
			end
			local cats = {
				{ id = "poder", label = "Poder", x = 0 },
				{ id = "castelo", label = "Castelo", x = 0.5 },
			}
			for _, c in ipairs(cats) do
				local active = (latestRankCategory == c.id)
				makeCardBtn(
					c.label,
					c.x, 0.5,
					active and Color3.fromRGB(110, 126, 52) or Color3.fromRGB(214, 201, 165),
					active and Color3.fromRGB(255, 255, 255) or Color3.fromRGB(58, 49, 36),
					function()
						switchRankTab(latestRankScope, c.id)
					end,
					32, 28, true
				)
			end
			local perPage = 4
			local totalRows = #latestRankRows
			local totalPages = math.max(1, math.ceil(totalRows / perPage))
			if latestRankPage > totalPages then latestRankPage = totalPages end
			if latestRankPage < 1 then latestRankPage = 1 end
			local startIdx = (latestRankPage - 1) * perPage + 1
			local endIdx = math.min(totalRows, startIdx + perPage - 1)
			if totalRows == 0 then
				local empty = Instance.new("TextLabel")
				empty.Size = UDim2.new(1, -6, 0, 96)
				empty.Position = UDim2.new(0, 3, 0, 68)
				empty.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
				empty.TextColor3 = Color3.fromRGB(30, 39, 48)
				empty.Font = Enum.Font.GothamBold
				empty.TextSize = 12
				empty.Text = rankLoading
					and ((latestRankScope == "local") and "Atualizando jogadores do servidor..." or "Atualizando placar global...")
					or "Nenhum reino encontrado ainda."
				empty.ZIndex = 13
				empty.BorderSizePixel = 0
				empty.Parent = content
				addCorner(empty, 8)
				addBorderStroke(empty, Color3.fromRGB(139, 153, 168), 1, 0.35)
				stripTextOutline(empty)
			else
				for i = startIdx, endIdx do
					local slot = i - startIdx
					local row = latestRankRows[i]
					local marker = row.isSelf and " (Você)" or (row.isOnline and " · Online · Visitar" or " · Visitar")
					local rBtn = Instance.new("TextButton")
					rBtn.Size = UDim2.new(1, -6, 0, 25)
					rBtn.Position = UDim2.new(0, 3, 0, 66 + slot * 28)
					rBtn.BackgroundColor3 = row.isSelf and Color3.fromRGB(234, 224, 194) or Color3.fromRGB(251, 248, 239)
					rBtn.TextColor3 = Color3.fromRGB(30, 39, 48)
					rBtn.Font = Enum.Font.GothamBold
					rBtn.TextSize = 11
					rBtn.TextXAlignment = Enum.TextXAlignment.Left
					rBtn.Text = "  #" .. tostring(i) .. " " .. tostring(row.name) .. marker .. " — " .. tostring(row.value)
					rBtn.ZIndex = 13
					rBtn.BorderSizePixel = 0
					rBtn.Parent = content
					addCorner(rBtn, 6)
					stripTextOutline(rBtn)
					addBorderStroke(rBtn, Color3.fromRGB(139, 153, 168), 1, 0.35)
					rBtn.MouseButton1Click:Connect(function()
						if Tela.ocupada() then return end
						if row.isSelf then
							visitNoticeMsg = "Você já está na sua própria base. Escolha outro jogador para visitar."
							visitNoticeIsWarn = true
							if modalBg.Visible and activePlotDef and activePlotDef.kind == "leaderboard" then
								renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
							end
							return
						end
						if row.userId then
							visitNoticeMsg = "Carregando base de " .. tostring(row.name) .. "..."
							visitNoticeIsWarn = false
							remotes.RequestVisitKingdom:FireServer(row.userId)
						end
					end)
				end
			end
			if visitNoticeMsg ~= "" then
				local warnBox = Instance.new("TextLabel")
				warnBox.Size = UDim2.new(1, -6, 0, 24)
				warnBox.Position = UDim2.new(0, 3, 0, totalPages > 1 and 177 or 178)
				warnBox.BackgroundColor3 = visitNoticeIsWarn and Color3.fromRGB(244, 226, 226) or Color3.fromRGB(225, 232, 240)
				warnBox.TextColor3 = visitNoticeIsWarn and Color3.fromRGB(110, 31, 31) or Color3.fromRGB(30, 39, 48)
				warnBox.Font = Enum.Font.GothamBold
				warnBox.TextSize = 10
				warnBox.TextWrapped = true
				warnBox.Text = visitNoticeMsg
				warnBox.ZIndex = 13
				warnBox.BorderSizePixel = 0
				warnBox.Parent = content
				addCorner(warnBox, 6)
				stripTextOutline(warnBox)
				if visitNoticeIsWarn then
					addBorderStroke(warnBox, Color3.fromRGB(176, 82, 82), 1, 0.4)
				else
					addBorderStroke(warnBox, Color3.fromRGB(127, 143, 158), 1, 0.35)
				end
				if totalPages > 1 then
					modal.Size = UDim2.new(0, 492, 0, 308)
					modal.Position = UDim2.new(0.5, -246, 0, 68)
				else
					modal.Size = UDim2.new(0, 492, 0, 286)
					modal.Position = UDim2.new(0.5, -246, 0, 68)
				end
			end
			if totalPages > 1 then
				local pageY = (visitNoticeMsg ~= "") and 205 or 178
				makeCardBtn("< Anterior", 0, 0.30, Color3.fromRGB(213, 221, 230), Color3.fromRGB(30, 39, 48), function()
					if latestRankPage > 1 then
						latestRankPage -= 1
						renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
					end
				end, pageY, 18, true)
				local pLbl = Instance.new("TextLabel")
				pLbl.Size = UDim2.new(0.40, 0, 0, 18)
				pLbl.Position = UDim2.new(0.30, 0, 0, pageY)
				pLbl.BackgroundTransparency = 1
				pLbl.TextColor3 = Color3.fromRGB(52, 67, 82)
				pLbl.Font = Enum.Font.GothamBold
				pLbl.TextSize = 10
				pLbl.Text = "Pág. " .. tostring(latestRankPage) .. "/" .. tostring(totalPages)
				pLbl.ZIndex = 13
				pLbl.Parent = content
				stripTextOutline(pLbl)
				makeCardBtn("Próximo >", 0.70, 0.30, Color3.fromRGB(213, 221, 230), Color3.fromRGB(30, 39, 48), function()
					if latestRankPage < totalPages then
						latestRankPage += 1
						renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
					end
				end, pageY, 18, true)
			end
		end
	elseif def.kind == "alliance" then
		clearLocalPreviewGhost()
		if latestKeepLv < ALLIANCE_UNLOCK_LV then
			modalTitle.Text = "Sede da Aliança · Bloqueado"
			makeCardBtn(
				"Progresso do Castelo: " .. tostring(latestKeepLv) .. "/" .. tostring(ALLIANCE_UNLOCK_LV) .. "\\nEvolua o Centro da Vila até Nv " .. tostring(ALLIANCE_UNLOCK_LV) .. " para liberar a Aliança.\\nClique para ir ao Castelo!",
				0.08, 0.84, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
				function()
					freeCamApi.focusZone("base")
				end,
				24, 130
			)
		elseif latestAlliance then
			modalTitle.Text = "[" .. tostring(latestAlliance.tag) .. "] " .. tostring(latestAlliance.name)
			local info = Instance.new("TextLabel")
			info.Size = UDim2.new(1, -6, 0, 50)
			info.Position = UDim2.new(0, 3, 0, 4)
			info.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
			info.TextColor3 = Color3.fromRGB(30, 39, 48)
			info.Font = Enum.Font.GothamBold
			info.TextSize = 12
			info.Text = "Nível " .. tostring(latestAlliance.level) .. " · Bônus +" .. tostring(latestAlliance.level * 5) .. "% · " .. tostring(latestAlliance.memberCount) .. " membro(s)\\nXP " .. tostring(latestAlliance.exp) .. "/" .. tostring(latestAlliance.expNeeded)
			info.ZIndex = 13
			info.BorderSizePixel = 0
			info.Parent = content
			addCorner(info, 8)
			stripTextOutline(info)
			addBorderStroke(info, Color3.fromRGB(139, 153, 168), 1, 0.35)

			makeCardBtn("Doar 200 Ouro\\n(+100 XP)", 0, 0.5, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255), function()
				remotes.AllianceAction:FireServer("donate", "gold")
			end, 62, 42, true)
			makeCardBtn("Doar 100 Comida\\n(+80 XP)", 0.5, 0.5, Color3.fromRGB(62, 107, 76), Color3.fromRGB(242, 248, 244), function()
				remotes.AllianceAction:FireServer("donate", "food")
			end, 62, 42, true)
			local leaveAskBtn = Instance.new("TextButton")
			leaveAskBtn.Size = UDim2.new(0.60, -6, 0, 30)
			leaveAskBtn.Position = UDim2.new(0.20, 3, 0, 112)
			leaveAskBtn.BackgroundColor3 = Color3.fromRGB(239, 218, 218)
			leaveAskBtn.TextColor3 = Color3.fromRGB(110, 31, 31)
			leaveAskBtn.Font = Enum.Font.GothamBold
			leaveAskBtn.TextSize = 11
			leaveAskBtn.Text = "Sair da Aliança"
			leaveAskBtn.ZIndex = 13
			leaveAskBtn.BorderSizePixel = 0
			leaveAskBtn.Parent = content
			addCorner(leaveAskBtn, 8)
			addBorderStroke(leaveAskBtn, Color3.fromRGB(168, 85, 85), 1, 0.45)

			local leaveConfirmWrap = Instance.new("Frame")
			leaveConfirmWrap.Size = UDim2.new(0.92, 0, 0, 46)
			leaveConfirmWrap.Position = UDim2.new(0.04, 0, 0, 108)
			leaveConfirmWrap.BackgroundTransparency = 1
			leaveConfirmWrap.Visible = false
			leaveConfirmWrap.ZIndex = 13
			leaveConfirmWrap.Parent = content

			local lcLbl = Instance.new("TextLabel")
			lcLbl.Size = UDim2.new(1, 0, 0, 14)
			lcLbl.BackgroundTransparency = 1
			lcLbl.TextColor3 = Color3.fromRGB(110, 31, 31)
			lcLbl.Font = Enum.Font.GothamBold
			lcLbl.TextSize = 10
			lcLbl.Text = "Tem certeza que deseja sair da Aliança?"
			lcLbl.ZIndex = 14
			lcLbl.Parent = leaveConfirmWrap
			stripTextOutline(lcLbl)

			local lcYes = Instance.new("TextButton")
			lcYes.Size = UDim2.new(0.56, -4, 0, 28)
			lcYes.Position = UDim2.new(0, 0, 0, 16)
			lcYes.BackgroundColor3 = Color3.fromRGB(156, 58, 58)
			lcYes.TextColor3 = Color3.fromRGB(249, 244, 244)
			lcYes.Font = Enum.Font.GothamBold
			lcYes.TextSize = 11
			lcYes.Text = "Confirmar saída"
			lcYes.ZIndex = 14
			lcYes.BorderSizePixel = 0
			lcYes.Parent = leaveConfirmWrap
			addCorner(lcYes, 8)

			local lcNo = Instance.new("TextButton")
			lcNo.Size = UDim2.new(0.44, -4, 0, 28)
			lcNo.Position = UDim2.new(0.56, 4, 0, 16)
			lcNo.BackgroundColor3 = Color3.fromRGB(214, 201, 165)
			lcNo.TextColor3 = Color3.fromRGB(34, 47, 60)
			lcNo.Font = Enum.Font.GothamBold
			lcNo.TextSize = 11
			lcNo.Text = "Voltar"
			lcNo.ZIndex = 14
			lcNo.BorderSizePixel = 0
			lcNo.Parent = leaveConfirmWrap
			addCorner(lcNo, 8)

			leaveAskBtn.MouseButton1Click:Connect(function()
				leaveAskBtn.Visible = false
				leaveConfirmWrap.Visible = true
			end)
			lcNo.MouseButton1Click:Connect(function()
				leaveConfirmWrap.Visible = false
				leaveAskBtn.Visible = true
			end)
			lcYes.MouseButton1Click:Connect(function()
				remotes.AllianceAction:FireServer("leave")
			end)
		else
			modalTitle.Text = "Fundar ou Entrar em Aliança"
			local nameBox = Instance.new("TextBox")
			nameBox.Size = UDim2.new(0.66, -6, 0, 34)
			nameBox.Position = UDim2.new(0, 3, 0, 4)
			nameBox.BackgroundColor3 = Color3.fromRGB(244, 247, 250)
			nameBox.TextColor3 = Color3.fromRGB(30, 39, 48)
			nameBox.PlaceholderText = "Nome da Aliança"
			nameBox.Text = ""
			nameBox.Font = Enum.Font.GothamBold
			nameBox.TextSize = 12
			nameBox.ClearTextOnFocus = false
			nameBox.ZIndex = 13
			nameBox.BorderSizePixel = 0
			nameBox.Parent = content
			addCorner(nameBox, 6)
			addBorderStroke(nameBox, Color3.fromRGB(127, 143, 158), 1, 0.3)

			local tagBox = Instance.new("TextBox")
			tagBox.Size = UDim2.new(0.34, -6, 0, 34)
			tagBox.Position = UDim2.new(0.66, 3, 0, 4)
			tagBox.BackgroundColor3 = Color3.fromRGB(244, 247, 250)
			tagBox.TextColor3 = Color3.fromRGB(30, 39, 48)
			tagBox.PlaceholderText = "Sigla (VALE)"
			tagBox.Text = ""
			tagBox.Font = Enum.Font.GothamBold
			tagBox.TextSize = 12
			tagBox.ClearTextOnFocus = false
			tagBox.ZIndex = 13
			tagBox.BorderSizePixel = 0
			tagBox.Parent = content
			addCorner(tagBox, 6)
			addBorderStroke(tagBox, Color3.fromRGB(127, 143, 158), 1, 0.3)

			makeCardBtn("Fundar Aliança", 0, 1, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255), function()
				remotes.AllianceAction:FireServer("create", nameBox.Text, tagBox.Text)
			end, 44, 34, true)

			if #latestAllianceDir > 0 then
				local firstAl = latestAllianceDir[1]
				makeCardBtn(
					"Entrar: [" .. tostring(firstAl.tag) .. "] " .. tostring(firstAl.name) .. " (Nv " .. tostring(firstAl.level) .. ")",
					0, 1, Color3.fromRGB(214, 201, 165), Color3.fromRGB(58, 49, 36),
					function() remotes.AllianceAction:FireServer("join", firstAl.id) end,
					86, 42, true
				)
			end
		end
	elseif def.zone == "terreno" and latestKeepLv < TERRENO_UNLOCK_LV then
		clearLocalPreviewGhost()
		modalTitle.Text = "Terreno Externo Bloqueado"
		makeCardBtn(
			"Progresso do Castelo: " .. tostring(latestKeepLv) .. "/" .. tostring(TERRENO_UNLOCK_LV) .. "\\nEvolua o Centro da Vila até Nv " .. tostring(TERRENO_UNLOCK_LV) .. " para liberar os 6 lotes.\\nClique para ir ao Castelo!",
			0.08, 0.84, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
			function()
				freeCamApi.focusZone("base")
			end,
			24, 130
		)
	elseif st and st.construction then
		local c = st.construction
		local isNew = lv <= 0
		local targetLv = c.targetLevel or (lv + 1)
		local targetName = displayLabel
		local previewKey = plotId .. ":t" .. tostring(math.max(1, getVisualTier(targetLv)))
		if isNew and def.customizableResource and c.pendingResourceKind and RESOURCE_STATS[c.pendingResourceKind] then
			targetName = RESOURCE_STATS[c.pendingResourceKind].name
			previewKey = plotId .. ":" .. c.pendingResourceKind .. ":t1"
		elseif isNew and def.kind == "tower" and c.pendingTowerType and TOWER_STATS[c.pendingTowerType] then
			targetName = TOWER_STATS[c.pendingTowerType].name
			previewKey = plotId .. ":" .. c.pendingTowerType .. ":t1"
		elseif def.customizableResource and st.resourceKind then
			previewKey = plotId .. ":" .. st.resourceKind .. ":t" .. tostring(math.max(1, getVisualTier(targetLv)))
		elseif def.kind == "tower" and st.towerType then
			previewKey = plotId .. ":" .. st.towerType .. ":t" .. tostring(math.max(1, getVisualTier(targetLv)))
		end
		clearLocalPreviewGhost()
		local nowEpoch = getClientNowEpoch()
		local remSec = math.max(0, (c.endsAt or 0) - nowEpoch)
		local totalSec = math.max(1, c.durationSeconds or ((c.endsAt or 0) - (c.startedAt or 0)))
		local prog = math.clamp((nowEpoch - (c.startedAt or 0)) / totalSec, 0, 1)
		modalTitle.Text = targetName .. (isNew and " · Em construção" or (" · Evoluindo Nv " .. tostring(targetLv)))

		local progCard = Instance.new("Frame")
		progCard.Size = UDim2.new(0.96, 0, 0, 96)
		progCard.Position = UDim2.new(0.02, 0, 0, 2)
		progCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
		progCard.BorderSizePixel = 0
		progCard.ZIndex = 13
		progCard.Parent = content
		addCorner(progCard, 9)
		addBorderStroke(progCard, Color3.fromRGB(168, 155, 126), 1.6, 0.1)

		local thumbBg = Instance.new("Frame")
		thumbBg.Size = UDim2.new(0, 74, 0, 74)
		thumbBg.Position = UDim2.new(0, 10, 0.5, -37)
		thumbBg.BackgroundColor3 = Color3.fromRGB(235, 228, 208)
		thumbBg.BorderSizePixel = 0
		thumbBg.ZIndex = 14
		thumbBg.Parent = progCard
		addCorner(thumbBg, 8)
		addBorderStroke(thumbBg, Color3.fromRGB(184, 170, 138), 1.2, 0.2)
		makePreviewViewport(previewKey, thumbBg, UDim2.new(0, 2, 0, 2), UDim2.new(1, -4, 1, -4), 15)

		local statusLbl = Instance.new("TextLabel")
		statusLbl.Size = UDim2.new(1, -104, 0, 18)
		statusLbl.Position = UDim2.new(0, 94, 0, 12)
		statusLbl.BackgroundTransparency = 1
		statusLbl.TextColor3 = Color3.fromRGB(111, 98, 76)
		statusLbl.Font = Enum.Font.GothamBold
		statusLbl.TextSize = 11
		statusLbl.TextXAlignment = Enum.TextXAlignment.Left
		statusLbl.ZIndex = 14
		statusLbl.Text = (isNew and "Construindo Nível 1" or ("Evolução para Nível " .. tostring(targetLv))) .. " · " .. getBandLabelForTargetLevel(targetLv)
		statusLbl.Parent = progCard
		stripTextOutline(statusLbl)

		local clockLbl = Instance.new("TextLabel")
		clockLbl.Size = UDim2.new(1, -104, 0, 26)
		clockLbl.Position = UDim2.new(0, 94, 0, 32)
		clockLbl.BackgroundTransparency = 1
		clockLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
		clockLbl.Font = Enum.Font.GothamBlack
		clockLbl.TextSize = 19
		clockLbl.TextXAlignment = Enum.TextXAlignment.Left
		clockLbl.ZIndex = 14
		clockLbl.Text = "Tempo restante: " .. formatCountdownClock(remSec)
		clockLbl.Parent = progCard
		stripTextOutline(clockLbl)
		activeModalCountdownLbl = clockLbl

		local pBg = Instance.new("Frame")
		pBg.Size = UDim2.new(1, -104, 0, 11)
		pBg.Position = UDim2.new(0, 94, 1, -22)
		pBg.BackgroundColor3 = Color3.fromRGB(207, 197, 170)
		pBg.BorderSizePixel = 0
		pBg.ZIndex = 14
		pBg.Parent = progCard
		addCorner(pBg, 5)

		local pFill = Instance.new("Frame")
		pFill.Size = UDim2.new(prog, 0, 1, 0)
		pFill.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
		pFill.BorderSizePixel = 0
		pFill.ZIndex = 15
		pFill.Parent = pBg
		addCorner(pFill, 5)
		activeModalProgressFill = pFill

		-- Two-step inline confirmation before cancelling an active construction/upgrade
		local cancelAskBtn = Instance.new("TextButton")
		cancelAskBtn.Size = UDim2.new(0.96, 0, 0, 40)
		cancelAskBtn.Position = UDim2.new(0.02, 0, 0, 110)
		cancelAskBtn.BackgroundColor3 = Color3.fromRGB(244, 224, 221)
		cancelAskBtn.TextColor3 = Color3.fromRGB(122, 34, 30)
		cancelAskBtn.Font = Enum.Font.GothamBold
		cancelAskBtn.TextSize = 11
		cancelAskBtn.Text = "Cancelar obra (reembolso 100%: +" .. tostring(c.costGold or 0) .. " Ouro · +" .. tostring(c.costFood or 0) .. " Comida)"
		cancelAskBtn.ZIndex = 13
		cancelAskBtn.BorderSizePixel = 0
		cancelAskBtn.Parent = content
		addCorner(cancelAskBtn, 8)
		addBorderStroke(cancelAskBtn, Color3.fromRGB(168, 85, 85), 1.4, 0.25)

		local confirmCancelWrap = Instance.new("Frame")
		confirmCancelWrap.Size = UDim2.new(0.96, 0, 0, 52)
		confirmCancelWrap.Position = UDim2.new(0.02, 0, 0, 104)
		confirmCancelWrap.BackgroundTransparency = 1
		confirmCancelWrap.Visible = false
		confirmCancelWrap.ZIndex = 13
		confirmCancelWrap.Parent = content

		local ccLbl = Instance.new("TextLabel")
		ccLbl.Size = UDim2.new(1, 0, 0, 14)
		ccLbl.BackgroundTransparency = 1
		ccLbl.TextColor3 = Color3.fromRGB(122, 34, 30)
		ccLbl.Font = Enum.Font.GothamBold
		ccLbl.TextSize = 10
		ccLbl.Text = "Tem certeza? O progresso será perdido (reembolso 100%)."
		ccLbl.ZIndex = 14
		ccLbl.Parent = confirmCancelWrap
		stripTextOutline(ccLbl)

		local ccYes = Instance.new("TextButton")
		ccYes.Size = UDim2.new(0.60, -4, 0, 34)
		ccYes.Position = UDim2.new(0, 0, 0, 16)
		ccYes.BackgroundColor3 = Color3.fromRGB(156, 58, 58)
		ccYes.TextColor3 = Color3.fromRGB(249, 244, 244)
		ccYes.Font = Enum.Font.GothamBold
		ccYes.TextSize = 11
		ccYes.Text = "Confirmar cancelamento"
		ccYes.ZIndex = 14
		ccYes.BorderSizePixel = 0
		ccYes.Parent = confirmCancelWrap
		addCorner(ccYes, 8)

		local ccNo = Instance.new("TextButton")
		ccNo.Size = UDim2.new(0.40, -4, 0, 34)
		ccNo.Position = UDim2.new(0.60, 4, 0, 16)
		ccNo.BackgroundColor3 = Color3.fromRGB(214, 201, 165)
		ccNo.TextColor3 = Color3.fromRGB(44, 35, 24)
		ccNo.Font = Enum.Font.GothamBold
		ccNo.TextSize = 11
		ccNo.Text = "Voltar"
		ccNo.ZIndex = 14
		ccNo.BorderSizePixel = 0
		ccNo.Parent = confirmCancelWrap
		addCorner(ccNo, 8)

		cancelAskBtn.MouseButton1Click:Connect(function()
			cancelAskBtn.Visible = false
			confirmCancelWrap.Visible = true
		end)
		ccNo.MouseButton1Click:Connect(function()
			confirmCancelWrap.Visible = false
			cancelAskBtn.Visible = true
		end)
		ccYes.MouseButton1Click:Connect(function()
			remotes.CancelConstruction:FireServer(plotId)
		end)
	elseif def.customizableResource and lv == 0 then
		modalTitle.Text = "Escolher Tipo de Construção"
		local obBlock = getClientOnboardingBlockReason(plotId, "build")
		if obBlock then
			clearLocalPreviewGhost()
			renderOnboardingBlockNotice(obBlock, 2)
			return
		end
		local options = {
			{ id = "windmill", name = "Moinho de Trigo", sub = "+65C · +15O/min", cost = "240 Ouro · 40 Comida", time = formatDurationCompact(getConstructionDurationSeconds("windmill", 1)), tag = "Recomendado · Comida" },
			{ id = "sawmill", name = "Serraria", sub = "+78 Ouro/min", cost = "280 Ouro · 60 Comida", time = formatDurationCompact(getConstructionDurationSeconds("sawmill", 1)), tag = "Ouro equilibrado" },
			{ id = "smelter", name = "Fundição Real", sub = "+92O/min · +680 Poder", cost = "360 Ouro · 80 Comida", time = formatDurationCompact(getConstructionDurationSeconds("smelter", 1)), tag = "Maior produção" },
		}
		local selectedId = "windmill"
		local cardRefs = {}
		local summaryLbl = Instance.new("TextLabel")
		summaryLbl.Size = UDim2.new(0.64, -4, 0, 38)
		summaryLbl.Position = UDim2.new(0.01, 0, 1, -40)
		summaryLbl.BackgroundTransparency = 1
		summaryLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
		summaryLbl.Font = Enum.Font.GothamBold
		summaryLbl.TextSize = 11
		summaryLbl.TextXAlignment = Enum.TextXAlignment.Left
		summaryLbl.TextWrapped = true
		summaryLbl.ZIndex = 13
		summaryLbl.Parent = content
		stripTextOutline(summaryLbl)

		local buildBtn = Instance.new("TextButton")
		buildBtn.Size = UDim2.new(0.34, 0, 0, 38)
		buildBtn.Position = UDim2.new(0.65, 0, 1, -40)
		buildBtn.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
		buildBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
		buildBtn.Font = Enum.Font.GothamBlack
		buildBtn.TextSize = 13
		buildBtn.Text = "Construir"
		buildBtn.BorderSizePixel = 0
		buildBtn.ZIndex = 13
		buildBtn.Parent = content
		addCorner(buildBtn, 8)
		addBorderStroke(buildBtn, Color3.fromRGB(74, 84, 34), 1.6, 0)
		stripTextOutline(buildBtn)

		local function refreshCards()
			for _, ref in ipairs(cardRefs) do
				local isSel = ref.opt.id == selectedId
				ref.card.BackgroundColor3 = isSel and Color3.fromRGB(251, 248, 239) or Color3.fromRGB(164, 147, 96)
				ref.stroke.Color = isSel and Color3.fromRGB(61, 52, 40) or Color3.fromRGB(115, 102, 62)
				ref.nameLbl.TextColor3 = isSel and Color3.fromRGB(58, 49, 36) or Color3.fromRGB(47, 39, 27)
				ref.tagLbl.TextColor3 = isSel and Color3.fromRGB(115, 96, 54) or Color3.fromRGB(64, 52, 34)
				ref.brackets.Visible = isSel
				if isSel then
					summaryLbl.Text = ref.opt.name .. " · " .. ref.opt.cost .. "\\n" .. ref.opt.sub .. " · Tempo: " .. ref.opt.time
					setLocalPreviewGhost(plotId .. ":" .. ref.opt.id .. ":t1")
				end
			end
		end

		for i, opt in ipairs(options) do
			local card = Instance.new("TextButton")
			card.Size = UDim2.new(0.326, -2, 0, 148)
			card.Position = UDim2.new((i - 1) * 0.337, 2, 0, 2)
			card.BackgroundColor3 = Color3.fromRGB(164, 147, 96)
			card.Text = ""
			card.AutoButtonColor = false
			card.BorderSizePixel = 0
			card.ZIndex = 13
			card.Parent = content
			addCorner(card, 9)
			local stroke = addBorderStroke(card, Color3.fromRGB(115, 102, 62), 1.6, 0)
			makePreviewViewport(plotId .. ":" .. opt.id .. ":t1", card, UDim2.new(0.5, -48, 0, 6), UDim2.new(0, 96, 0, 92), 14)

			local nameLbl = Instance.new("TextLabel")
			nameLbl.Size = UDim2.new(1, -10, 0, 20)
			nameLbl.Position = UDim2.new(0, 5, 0, 100)
			nameLbl.BackgroundTransparency = 1
			nameLbl.Font = Enum.Font.GothamBlack
			nameLbl.TextSize = 12
			nameLbl.Text = opt.name
			nameLbl.ZIndex = 14
			nameLbl.Parent = card
			stripTextOutline(nameLbl)

			local tagLbl = Instance.new("TextLabel")
			tagLbl.Size = UDim2.new(1, -10, 0, 18)
			tagLbl.Position = UDim2.new(0, 5, 0, 120)
			tagLbl.BackgroundTransparency = 1
			tagLbl.Font = Enum.Font.GothamBold
			tagLbl.TextSize = 10
			tagLbl.Text = opt.tag
			tagLbl.ZIndex = 14
			tagLbl.Parent = card
			stripTextOutline(tagLbl)

			local brackets = addSelectionBrackets(card, 16)
			card.MouseButton1Click:Connect(function()
				selectedId = opt.id
				refreshCards()
			end)
			table.insert(cardRefs, { opt = opt, card = card, stroke = stroke, nameLbl = nameLbl, tagLbl = tagLbl, brackets = brackets })
		end
		refreshCards()
		buildBtn.MouseButton1Click:Connect(function()
			clearLocalPreviewGhost()
			remotes.BuildPlot:FireServer(plotId, selectedId)
		end)
	elseif def.kind == "tower" and lv == 0 then
		modalTitle.Text = "Selecionar o Tipo de Torre de Defesa"
		local obBlock = getClientOnboardingBlockReason(plotId, "build")
		if obBlock then
			clearLocalPreviewGhost()
			renderOnboardingBlockNotice(obBlock, 2)
			return
		end
		local options = {
			{ id = "arrow", name = "Torre de Flecha", sub = "DPS 24 · Rápida", cost = "120 Ouro · 40 Comida", time = formatDurationCompact(getConstructionDurationSeconds("tower", 1, "arrow")), tag = "Recomendada · Rápida" },
			{ id = "ballista", name = "Torre da Besta", sub = "DPS 46 · Média", cost = "220 Ouro · 60 Comida", time = formatDurationCompact(getConstructionDurationSeconds("tower", 1, "ballista")), tag = "Longo alcance" },
			{ id = "cannon", name = "Torre de Canhão", sub = "DPS 72 · Pesada", cost = "380 Ouro · 100 Comida", time = formatDurationCompact(getConstructionDurationSeconds("tower", 1, "cannon")), tag = "Dano em área" },
		}
		local selectedId = "arrow"
		local cardRefs = {}
		local summaryLbl = Instance.new("TextLabel")
		summaryLbl.Size = UDim2.new(0.64, -4, 0, 38)
		summaryLbl.Position = UDim2.new(0.01, 0, 1, -40)
		summaryLbl.BackgroundTransparency = 1
		summaryLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
		summaryLbl.Font = Enum.Font.GothamBold
		summaryLbl.TextSize = 11
		summaryLbl.TextXAlignment = Enum.TextXAlignment.Left
		summaryLbl.TextWrapped = true
		summaryLbl.ZIndex = 13
		summaryLbl.Parent = content
		stripTextOutline(summaryLbl)

		local buildBtn = Instance.new("TextButton")
		buildBtn.Size = UDim2.new(0.34, 0, 0, 38)
		buildBtn.Position = UDim2.new(0.65, 0, 1, -40)
		buildBtn.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
		buildBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
		buildBtn.Font = Enum.Font.GothamBlack
		buildBtn.TextSize = 13
		buildBtn.Text = "Construir"
		buildBtn.BorderSizePixel = 0
		buildBtn.ZIndex = 13
		buildBtn.Parent = content
		addCorner(buildBtn, 8)
		addBorderStroke(buildBtn, Color3.fromRGB(74, 84, 34), 1.6, 0)
		stripTextOutline(buildBtn)

		local function refreshCards()
			for _, ref in ipairs(cardRefs) do
				local isSel = ref.opt.id == selectedId
				ref.card.BackgroundColor3 = isSel and Color3.fromRGB(251, 248, 239) or Color3.fromRGB(164, 147, 96)
				ref.stroke.Color = isSel and Color3.fromRGB(61, 52, 40) or Color3.fromRGB(115, 102, 62)
				ref.nameLbl.TextColor3 = isSel and Color3.fromRGB(58, 49, 36) or Color3.fromRGB(47, 39, 27)
				ref.tagLbl.TextColor3 = isSel and Color3.fromRGB(115, 96, 54) or Color3.fromRGB(64, 52, 34)
				ref.brackets.Visible = isSel
				if isSel then
					summaryLbl.Text = ref.opt.name .. " · " .. ref.opt.cost .. "\\n" .. ref.opt.sub .. " · Tempo: " .. ref.opt.time
					setLocalPreviewGhost(plotId .. ":" .. ref.opt.id .. ":t1")
				end
			end
		end

		for i, opt in ipairs(options) do
			local card = Instance.new("TextButton")
			card.Size = UDim2.new(0.326, -2, 0, 148)
			card.Position = UDim2.new((i - 1) * 0.337, 2, 0, 2)
			card.BackgroundColor3 = Color3.fromRGB(164, 147, 96)
			card.Text = ""
			card.AutoButtonColor = false
			card.BorderSizePixel = 0
			card.ZIndex = 13
			card.Parent = content
			addCorner(card, 9)
			local stroke = addBorderStroke(card, Color3.fromRGB(115, 102, 62), 1.6, 0)
			makePreviewViewport(plotId .. ":" .. opt.id .. ":t1", card, UDim2.new(0.5, -48, 0, 6), UDim2.new(0, 96, 0, 92), 14)

			local nameLbl = Instance.new("TextLabel")
			nameLbl.Size = UDim2.new(1, -10, 0, 20)
			nameLbl.Position = UDim2.new(0, 5, 0, 100)
			nameLbl.BackgroundTransparency = 1
			nameLbl.Font = Enum.Font.GothamBlack
			nameLbl.TextSize = 12
			nameLbl.Text = opt.name
			nameLbl.ZIndex = 14
			nameLbl.Parent = card
			stripTextOutline(nameLbl)

			local tagLbl = Instance.new("TextLabel")
			tagLbl.Size = UDim2.new(1, -10, 0, 18)
			tagLbl.Position = UDim2.new(0, 5, 0, 120)
			tagLbl.BackgroundTransparency = 1
			tagLbl.Font = Enum.Font.GothamBold
			tagLbl.TextSize = 10
			tagLbl.Text = opt.tag
			tagLbl.ZIndex = 14
			tagLbl.Parent = card
			stripTextOutline(tagLbl)

			local brackets = addSelectionBrackets(card, 16)
			card.MouseButton1Click:Connect(function()
				selectedId = opt.id
				refreshCards()
			end)
			table.insert(cardRefs, { opt = opt, card = card, stroke = stroke, nameLbl = nameLbl, tagLbl = tagLbl, brackets = brackets })
		end
		refreshCards()
		buildBtn.MouseButton1Click:Connect(function()
			clearLocalPreviewGhost()
			remotes.BuildPlot:FireServer(plotId, selectedId)
		end)
	elseif lv == 0 then
		modalTitle.Text = "Construir " .. displayLabel
		local obBlock = getClientOnboardingBlockReason(plotId, "build")
		if obBlock then
			clearLocalPreviewGhost()
			renderOnboardingBlockNotice(obBlock, 2)
			return
		end
		local bTime = formatDurationCompact(getConstructionDurationSeconds(def.kind, 1))
		local pKey = plotId .. ":t1"
		setLocalPreviewGhost(pKey)

		local pCard = Instance.new("Frame")
		pCard.Size = UDim2.new(0.46, 0, 0, 148)
		pCard.Position = UDim2.new(0.02, 0, 0, 2)
		pCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
		pCard.BorderSizePixel = 0
		pCard.ZIndex = 13
		pCard.Parent = content
		addCorner(pCard, 9)
		addBorderStroke(pCard, Color3.fromRGB(61, 52, 40), 1.8, 0)
		makePreviewViewport(pKey, pCard, UDim2.new(0.5, -56, 0, 6), UDim2.new(0, 112, 0, 108), 14)
		local nLbl = Instance.new("TextLabel")
		nLbl.Size = UDim2.new(1, -12, 0, 24)
		nLbl.Position = UDim2.new(0, 6, 1, -28)
		nLbl.BackgroundTransparency = 1
		nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
		nLbl.Font = Enum.Font.GothamBlack
		nLbl.TextSize = 12
		nLbl.Text = displayLabel
		nLbl.ZIndex = 14
		nLbl.Parent = pCard
		stripTextOutline(nLbl)
		addSelectionBrackets(pCard, 16)

		local infoLbl = Instance.new("TextLabel")
		infoLbl.Size = UDim2.new(0.48, 0, 0, 94)
		infoLbl.Position = UDim2.new(0.50, 4, 0, 6)
		infoLbl.BackgroundTransparency = 1
		infoLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
		infoLbl.Font = Enum.Font.GothamBold
		infoLbl.TextSize = 12
		infoLbl.TextXAlignment = Enum.TextXAlignment.Left
		infoLbl.TextYAlignment = Enum.TextYAlignment.Top
		infoLbl.TextWrapped = true
		infoLbl.Text = "Prévia no terreno abaixo!\\n\\nCusto: " .. tostring(def.cost) .. " Ouro · " .. tostring(def.food) .. " Comida\\nTempo: " .. bTime .. "\\nEstágio inicial 1/5"
		infoLbl.ZIndex = 13
		infoLbl.Parent = content
		stripTextOutline(infoLbl)

		local buildBtn = Instance.new("TextButton")
		buildBtn.Size = UDim2.new(0.48, 0, 0, 40)
		buildBtn.Position = UDim2.new(0.50, 4, 0, 110)
		buildBtn.BackgroundColor3 = Color3.fromRGB(110, 126, 52)
		buildBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
		buildBtn.Font = Enum.Font.GothamBlack
		buildBtn.TextSize = 13
		buildBtn.Text = "Construir agora"
		buildBtn.BorderSizePixel = 0
		buildBtn.ZIndex = 13
		buildBtn.Parent = content
		addCorner(buildBtn, 8)
		addBorderStroke(buildBtn, Color3.fromRGB(74, 84, 34), 1.6, 0)
		stripTextOutline(buildBtn)
		buildBtn.MouseButton1Click:Connect(function()
			clearLocalPreviewGhost()
			remotes.BuildPlot:FireServer(plotId)
		end)
	elseif def.kind == "tower" or def.customizableResource then
		modalTitle.Text = displayLabel .. " · Nv " .. tostring(lv) .. "/" .. tostring(def.maxLv) .. " (Est. " .. tostring(tier) .. "/5)"
		local obBlock = getClientOnboardingBlockReason(plotId, "upgrade")
		local pPrefix = def.customizableResource and (plotId .. ":" .. (st.resourceKind or "windmill")) or (plotId .. ":" .. (st.towerType or "arrow"))
		local curKey = pPrefix .. ":t" .. tostring(tier)
		if obBlock then
			clearLocalPreviewGhost()
			modal.Size = UDim2.new(0, 492, 0, 356)
			modal.Position = UDim2.new(0.5, -246, 0, 62)
			renderOnboardingBlockNotice(obBlock, 0)
			local pCard = Instance.new("Frame")
			pCard.Size = UDim2.new(0, 212, 0, 148)
			pCard.Position = UDim2.new(0.5, -106, 0, 52)
			pCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
			pCard.ZIndex = 13
			pCard.Parent = content
			addCorner(pCard, 9)
			addBorderStroke(pCard, Color3.fromRGB(61, 52, 40), 1.6, 0)
			makePreviewViewport(curKey, pCard, UDim2.new(0.5, -86, 0, 6), UDim2.new(0, 172, 0, 114), 14)
			local nLbl = Instance.new("TextLabel")
			nLbl.Size = UDim2.new(1, -10, 0, 22)
			nLbl.Position = UDim2.new(0, 5, 1, -25)
			nLbl.BackgroundTransparency = 1
			nLbl.Text = displayLabel .. " · Nv " .. tostring(math.min(def.maxLv, lv + 1))
			nLbl.Font = Enum.Font.GothamBlack
			nLbl.TextSize = 11
			nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
			nLbl.ZIndex = 14
			nLbl.Parent = pCard
			stripTextOutline(nLbl)
			addSelectionBrackets(pCard, 16)

			local statBar = Instance.new("TextLabel")
			statBar.Size = UDim2.new(0.96, 0, 0, 28)
			statBar.Position = UDim2.new(0.02, 0, 0, 208)
			statBar.BackgroundColor3 = Color3.fromRGB(233, 225, 203)
			statBar.TextColor3 = Color3.fromRGB(58, 49, 36)
			statBar.Font = Enum.Font.GothamBold
			statBar.TextSize = 11
			statBar.Text = getClientProductionSummary(def, st, lv)
			statBar.BorderSizePixel = 0
			statBar.ZIndex = 13
			statBar.Parent = content
			addCorner(statBar, 7)
			addBorderStroke(statBar, Color3.fromRGB(168, 154, 118), 1.2, 0.2)
			stripTextOutline(statBar)
			renderTowerSellControls(plotId, def, st, displayLabel, 244)
		elseif lv < def.maxLv then
			local costGold, costFood = getUpgradeCost(def, lv, st)
			local nextTier = getVisualTier(lv + 1)
			local tKind = (def.customizableResource and st.resourceKind) and st.resourceKind or def.kind
			local uTime = formatDurationCompact(getConstructionDurationSeconds(tKind, lv + 1, st.towerType))
			local nextKey = pPrefix .. ":t" .. tostring(nextTier)
			if nextTier > tier then setLocalPreviewGhost(nextKey) else clearLocalPreviewGhost() end

			if nextTier > tier then
				local oldCard = Instance.new("Frame")
				oldCard.Size = UDim2.new(0.26, -2, 0, 122)
				oldCard.Position = UDim2.new(0.02, 0, 0, 2)
				oldCard.BackgroundColor3 = Color3.fromRGB(164, 147, 96)
				oldCard.ZIndex = 13
				oldCard.Parent = content
				addCorner(oldCard, 8)
				makePreviewViewport(curKey, oldCard, UDim2.new(0.5, -46, 0, 4), UDim2.new(0, 92, 0, 88), 14)
				local oLbl = Instance.new("TextLabel")
				oLbl.Size = UDim2.new(1, 0, 0, 18)
				oLbl.Position = UDim2.new(0, 0, 1, -22)
				oLbl.BackgroundTransparency = 1
				oLbl.Text = "Atual · Est. " .. tostring(tier)
				oLbl.Font = Enum.Font.GothamBold
				oLbl.TextSize = 10
				oLbl.TextColor3 = Color3.fromRGB(47, 39, 27)
				oLbl.ZIndex = 14
				oLbl.Parent = oldCard
				stripTextOutline(oLbl)

				local newCard = Instance.new("Frame")
				newCard.Size = UDim2.new(0.26, -2, 0, 122)
				newCard.Position = UDim2.new(0.29, 0, 0, 2)
				newCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
				newCard.ZIndex = 13
				newCard.Parent = content
				addCorner(newCard, 8)
				addBorderStroke(newCard, Color3.fromRGB(61, 52, 40), 1.6, 0)
				makePreviewViewport(nextKey, newCard, UDim2.new(0.5, -46, 0, 4), UDim2.new(0, 92, 0, 88), 14)
				local nLbl = Instance.new("TextLabel")
				nLbl.Size = UDim2.new(1, 0, 0, 18)
				nLbl.Position = UDim2.new(0, 0, 1, -22)
				nLbl.BackgroundTransparency = 1
				nLbl.Text = "Novo · Est. " .. tostring(nextTier)
				nLbl.Font = Enum.Font.GothamBlack
				nLbl.TextSize = 10
				nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
				nLbl.ZIndex = 14
				nLbl.Parent = newCard
				stripTextOutline(nLbl)
				addSelectionBrackets(newCard, 16)

				makeCardBtn(
					"Evoluir p/ Nv " .. tostring(lv + 1) .. "\\n" .. tostring(costGold) .. "O · " .. tostring(costFood) .. "C\\nTempo: " .. uTime,
					0.56, 0.42, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
					function() clearLocalPreviewGhost(); remotes.UpgradePlot:FireServer(plotId) end,
					2, 122, true
				)
				renderTowerSellControls(plotId, def, st, displayLabel, 138)
			else
				-- Exact Web stacked layout: centered drawn card + stat strip + full-width olive CTA + sell bar
				modal.Size = UDim2.new(0, 492, 0, 356)
				modal.Position = UDim2.new(0.5, -246, 0, 62)

				local pCard = Instance.new("Frame")
				pCard.Size = UDim2.new(0, 212, 0, 148)
				pCard.Position = UDim2.new(0.5, -106, 0, 2)
				pCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
				pCard.ZIndex = 13
				pCard.Parent = content
				addCorner(pCard, 9)
				addBorderStroke(pCard, Color3.fromRGB(61, 52, 40), 1.6, 0)
				makePreviewViewport(curKey, pCard, UDim2.new(0.5, -86, 0, 6), UDim2.new(0, 172, 0, 114), 14)
				local nLbl = Instance.new("TextLabel")
				nLbl.Size = UDim2.new(1, -10, 0, 22)
				nLbl.Position = UDim2.new(0, 5, 1, -25)
				nLbl.BackgroundTransparency = 1
				nLbl.Text = displayLabel .. " · Nv " .. tostring(lv + 1)
				nLbl.Font = Enum.Font.GothamBlack
				nLbl.TextSize = 11
				nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
				nLbl.ZIndex = 14
				nLbl.Parent = pCard
				stripTextOutline(nLbl)
				addSelectionBrackets(pCard, 16)

				local statBar = Instance.new("TextLabel")
				statBar.Size = UDim2.new(0.96, 0, 0, 28)
				statBar.Position = UDim2.new(0.02, 0, 0, 158)
				statBar.BackgroundColor3 = Color3.fromRGB(233, 225, 203)
				statBar.TextColor3 = Color3.fromRGB(58, 49, 36)
				statBar.Font = Enum.Font.GothamBold
				statBar.TextSize = 11
				statBar.Text = getClientProductionSummary(def, st, lv)
				statBar.BorderSizePixel = 0
				statBar.ZIndex = 13
				statBar.Parent = content
				addCorner(statBar, 7)
				addBorderStroke(statBar, Color3.fromRGB(168, 154, 118), 1.2, 0.2)
				stripTextOutline(statBar)

				makeCardBtn(
					"Evoluir para Nível " .. tostring(lv + 1) .. "\\n" .. tostring(costGold) .. " Ouro · " .. tostring(costFood) .. " Comida · Tempo: " .. uTime .. " · " .. getBandLabelForTargetLevel(lv + 1),
					0.02, 0.96, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
					function() clearLocalPreviewGhost(); remotes.UpgradePlot:FireServer(plotId) end,
					194, 52, true
				)
				renderTowerSellControls(plotId, def, st, displayLabel, 254)
			end
		else
			clearLocalPreviewGhost()
			makeCardBtn(
				"Nível Máximo · Fechar",
				0.08, 0.84, Color3.fromRGB(214, 201, 165), Color3.fromRGB(44, 35, 24),
				function() end,
				4, 80
			)
			renderTowerSellControls(plotId, def, st, displayLabel, 138)
		end
	elseif hasCutawayInterior(def.kind) and lv > 0 and showOuterUpgradePlotId ~= plotId
		and not (def.kind == "keep" and showOuterUpgradePlotId == "janela") then
		clearLocalPreviewGhost()
		applyCutawayRoof(plotId, def.kind, st)
		modalBg.BackgroundTransparency = 1
		modal.Size = UDim2.new(0, 492, 0, 312)
		modal.Position = UDim2.new(0.5, -246, 1, -322)
		local items = CLIENT_INTERIOR_FURNITURE[def.kind]
		local pct = getClientInteriorPct(def.kind, st)
		modalTitle.Text = displayLabel .. " Nv. " .. tostring(lv)
		modalTitle.TextXAlignment = Enum.TextXAlignment.Left

		local activeFurnId = selectedFurnByPlot[plotId] or items[1].id
		local activeItem = items[1]
		for _, it in ipairs(items) do
			if it.id == activeFurnId then activeItem = it break end
		end
		local activeLv = getClientFurnitureLv(def.kind, st, activeItem)
		local costGold = (activeLv == 0) and activeItem.baseGold or (activeItem.baseGold + activeLv * activeItem.stepGold)
		local curGold = getClientGold()
		local isKitchen = (def.kind == "kitchen")
		local curTab = interiorTab

		-- Green completion bar inside modal header
		local pctBg = Instance.new("Frame")
		pctBg.Size = UDim2.new(0, 128, 0, 18)
		pctBg.Position = UDim2.new(1, -172, 0, 12)
		pctBg.BackgroundColor3 = Color3.fromRGB(102, 91, 72)
		pctBg.ZIndex = 14
		pctBg.Parent = modalHeader
		addCorner(pctBg, 4)
		addBorderStroke(pctBg, Color3.fromRGB(61, 52, 40), 1.2, 0)
		local pctFill = Instance.new("Frame")
		pctFill.Size = UDim2.new(math.max(0.05, pct / 100), 0, 1, 0)
		pctFill.BackgroundColor3 = Color3.fromRGB(69, 194, 103)
		pctFill.BorderSizePixel = 0
		pctFill.ZIndex = 15
		pctFill.Parent = pctBg
		addCorner(pctFill, 4)
		local pctLbl = Instance.new("TextLabel")
		pctLbl.Size = UDim2.new(1, 0, 1, 0)
		pctLbl.BackgroundTransparency = 1
		pctLbl.Text = tostring(pct) .. "%"
		pctLbl.Font = Enum.Font.GothamBlack
		pctLbl.TextSize = 11
		pctLbl.TextColor3 = Color3.fromRGB(22, 41, 27)
		pctLbl.ZIndex = 16
		pctLbl.Parent = pctBg
		stripTextOutline(pctLbl)
		-- Track dynamic bar so clearContent() destroys it cleanly
		local pctCleanup = Instance.new("Frame")
		pctCleanup.Size = UDim2.new(0, 0, 0, 0)
		pctCleanup.BackgroundTransparency = 1
		pctCleanup.Parent = content
		pctCleanup.AncestryChanged:Connect(function()
			if not pctCleanup.Parent and pctBg and pctBg.Parent then
				pctBg:Destroy()
			end
		end)

		if curTab == "mobilia" then
			-- Detail row with real 3D comic-outlined ViewportFrame preview matching building previews 1:1
			local infoIcon = Instance.new("Frame")
			infoIcon.Size = UDim2.new(0, 58, 0, 58)
			infoIcon.Position = UDim2.new(0, 0, 0, 0)
			infoIcon.BackgroundColor3 = Color3.fromRGB(237, 228, 208)
			infoIcon.ZIndex = 13
			infoIcon.Parent = content
			addCorner(infoIcon, 8)
			addBorderStroke(infoIcon, Color3.fromRGB(183, 169, 140), 1.5, 0)
			makeFurniturePreviewViewport(plotId, def, st, activeItem.id, infoIcon, UDim2.new(0, 1, 0, 1), UDim2.new(0, 56, 0, 56), 14, activeLv == 0, "hero")

			local itemTitle = Instance.new("TextLabel")
			itemTitle.Size = UDim2.new(0, 138, 0, 20)
			itemTitle.AutomaticSize = Enum.AutomaticSize.X
			itemTitle.Position = UDim2.new(0, 68, 0, 1)
			itemTitle.BackgroundTransparency = 1
			itemTitle.Text = activeItem.name
			itemTitle.Font = Enum.Font.GothamBlack
			itemTitle.TextSize = 14
			itemTitle.TextXAlignment = Enum.TextXAlignment.Left
			itemTitle.TextColor3 = Color3.fromRGB(47, 39, 27)
			itemTitle.ZIndex = 13
			itemTitle.Parent = content
			stripTextOutline(itemTitle)

			if activeItem.recommended then
				local recTag = Instance.new("TextLabel")
				recTag.Name = "RecommendedTag"
				recTag.Size = UDim2.new(0, 78, 0, 17)
				recTag.Position = UDim2.new(0, 68 + math.min(180, #activeItem.name * 8 + 10), 0, 3)
				recTag.BackgroundColor3 = Color3.fromRGB(232, 223, 203)
				recTag.Text = "Recomendado"
				recTag.Font = Enum.Font.GothamBold
				recTag.TextSize = 9
				recTag.TextColor3 = Color3.fromRGB(61, 52, 40)
				recTag.ZIndex = 14
				recTag.Parent = content
				addCorner(recTag, 4)
				addBorderStroke(recTag, Color3.fromRGB(183, 169, 140), 1, 0)
				stripTextOutline(recTag)
			end

			local itemDesc = Instance.new("TextLabel")
			itemDesc.Size = UDim2.new(1, -188, 0, 36)
			itemDesc.Position = UDim2.new(0, 68, 0, 22)
			itemDesc.BackgroundTransparency = 1
			itemDesc.Text = activeItem.desc
			itemDesc.TextWrapped = true
			itemDesc.Font = Enum.Font.GothamBold
			itemDesc.TextSize = 10
			itemDesc.TextXAlignment = Enum.TextXAlignment.Left
			itemDesc.TextYAlignment = Enum.TextYAlignment.Top
			itemDesc.TextColor3 = Color3.fromRGB(91, 77, 55)
			itemDesc.ZIndex = 13
			itemDesc.Parent = content
			stripTextOutline(itemDesc)

			local ctaBtn = Instance.new("TextButton")
			ctaBtn.Size = UDim2.new(0, 114, 0, 48)
			ctaBtn.Position = UDim2.new(1, -114, 0, 5)
			ctaBtn.BackgroundColor3 = (activeLv < activeItem.maxLv and curGold >= costGold) and Color3.fromRGB(44, 181, 209) or Color3.fromRGB(145, 168, 173)
			ctaBtn.Text = ""
			ctaBtn.ZIndex = 14
			ctaBtn.Parent = content
			addCorner(ctaBtn, 8)
			addBorderStroke(ctaBtn, Color3.fromRGB(19, 91, 107), 2, 0)
			if activeLv >= activeItem.maxLv then
				local maxLbl = Instance.new("TextLabel")
				maxLbl.Size = UDim2.new(1, 0, 1, 0)
				maxLbl.BackgroundTransparency = 1
				maxLbl.Text = "Máx."
				maxLbl.Font = Enum.Font.GothamBlack
				maxLbl.TextSize = 13
				maxLbl.TextColor3 = Color3.fromRGB(255, 255, 255)
				maxLbl.ZIndex = 15
				maxLbl.Parent = ctaBtn
				stripTextOutline(maxLbl)
			else
				local ctaTop = Instance.new("TextLabel")
				ctaTop.Size = UDim2.new(1, 0, 0, 22)
				ctaTop.Position = UDim2.new(0, 0, 0, 5)
				ctaTop.BackgroundTransparency = 1
				ctaTop.Text = (activeLv == 0) and "Construir" or "Aprimorar"
				ctaTop.Font = Enum.Font.GothamBlack
				ctaTop.TextSize = 12
				ctaTop.TextColor3 = Color3.fromRGB(255, 255, 255)
				ctaTop.ZIndex = 15
				ctaTop.Parent = ctaBtn
				stripTextOutline(ctaTop)
				local coin = Instance.new("Frame")
				coin.Size = UDim2.new(0, 11, 0, 11)
				coin.Position = UDim2.new(0, 11, 0, 29)
				coin.BackgroundColor3 = Color3.fromRGB(246, 202, 54)
				coin.BorderSizePixel = 0
				coin.ZIndex = 15
				coin.Parent = ctaBtn
				addCorner(coin, 6)
				addBorderStroke(coin, Color3.fromRGB(92, 65, 6), 1.1, 0)
				local ctaCost = Instance.new("TextLabel")
				ctaCost.Size = UDim2.new(1, -28, 0, 16)
				ctaCost.Position = UDim2.new(0, 25, 0, 26)
				ctaCost.BackgroundTransparency = 1
				ctaCost.Text = formatCompactNum(curGold) .. "/" .. formatCompactNum(costGold)
				ctaCost.Font = Enum.Font.GothamBlack
				ctaCost.TextSize = 10
				ctaCost.TextXAlignment = Enum.TextXAlignment.Left
				ctaCost.TextColor3 = Color3.fromRGB(255, 255, 255)
				ctaCost.ZIndex = 15
				ctaCost.Parent = ctaBtn
				stripTextOutline(ctaCost)
			end
			ctaBtn.MouseButton1Click:Connect(function()
				if activeLv < activeItem.maxLv then
					remotes.UpgradeFurniture:FireServer(plotId, activeItem.id)
				end
			end)

			-- Clean 2x2 stat grid matching the Web panel (Tempo, Atributos, Produção, Moradores)
			local nextLvVal = math.min(activeItem.maxLv, activeLv + 1)
			local statTiles
			if def.kind == "keep" then
				local gained = activeLv - activeItem.startLv
				local nextOk = activeLv < activeItem.maxLv
				statTiles = {}
				for _, info in ipairs({ { "Ouro/min", activeItem.goldPerLv }, { "Comida/min", activeItem.foodPerLv }, { "Poder", activeItem.powerPerLv } }) do
					if info[2] > 0 then
						table.insert(statTiles, { info[1], "+" .. tostring(gained * info[2]), nextOk and ("+" .. tostring(info[2])) or "" })
					end
				end
			elseif def.kind == "barracks" then
				local gained = activeLv - activeItem.startLv
				local nextOk = activeLv < activeItem.maxLv
				statTiles = {}
				if activeItem.capPerLv then
					table.insert(statTiles, { "Vagas no lote", "+" .. tostring(gained * activeItem.capPerLv), nextOk and ("+" .. tostring(activeItem.capPerLv)) or "" })
				end
				table.insert(statTiles, { "Poder", "+" .. tostring(gained * activeItem.powerPerLv), nextOk and ("+" .. tostring(activeItem.powerPerLv)) or "" })
			else
				statTiles = {
				{ "Tempo",     tostring(math.max(12, 60 - activeLv * 3)) .. "s", (activeLv < activeItem.maxLv) and "-3s" or "" },
				{ "Atributos", tostring(10 + activeLv * 5), (activeLv < activeItem.maxLv) and "+5" or "" },
				{ "Produção",  string.format("%.1f", 4.0 + activeLv * 0.2), (activeLv < activeItem.maxLv) and "+0,2" or "" },
				{ "Moradores", tostring(isKitchen and 2 or (activeItem.worker and 2 or 1)), (nextLvVal > activeLv and activeItem.id == "beliche") and "+1" or "" },
				}
			end
			for si, stInfo in ipairs(statTiles) do
				local col = (si - 1) % 2
				local row = math.floor((si - 1) / 2)
				local tile = Instance.new("Frame")
				tile.Size = UDim2.new(0.49, 0, 0, 23)
				tile.Position = UDim2.new(col == 0 and 0 or 0.51, 0, 0, 64 + row * 27)
				tile.BackgroundColor3 = Color3.fromRGB(228, 219, 198)
				tile.BorderSizePixel = 0
				tile.ZIndex = 13
				tile.Parent = content
				addCorner(tile, 5)
				addBorderStroke(tile, Color3.fromRGB(186, 173, 145), 1, 0)
				local kLbl = Instance.new("TextLabel")
				kLbl.Size = UDim2.new(0.48, 0, 1, 0)
				kLbl.Position = UDim2.new(0, 8, 0, 0)
				kLbl.BackgroundTransparency = 1
				kLbl.Text = stInfo[1]
				kLbl.Font = Enum.Font.GothamBold
				kLbl.TextSize = 10
				kLbl.TextXAlignment = Enum.TextXAlignment.Left
				kLbl.TextColor3 = Color3.fromRGB(82, 69, 50)
				kLbl.ZIndex = 14
				kLbl.Parent = tile
				stripTextOutline(kLbl)
				local vLbl = Instance.new("TextLabel")
				vLbl.Size = UDim2.new(0.48, -8, 1, 0)
				vLbl.Position = UDim2.new(0.52, 0, 0, 0)
				vLbl.BackgroundTransparency = 1
				vLbl.Text = stInfo[2] .. (stInfo[3] ~= "" and ("  " .. stInfo[3]) or "")
				vLbl.Font = Enum.Font.GothamBlack
				vLbl.TextSize = 10
				vLbl.TextXAlignment = Enum.TextXAlignment.Right
				vLbl.TextColor3 = Color3.fromRGB(46, 108, 52)
				vLbl.ZIndex = 14
				vLbl.Parent = tile
				stripTextOutline(vLbl)
			end

			-- Selectable cream furniture cards with illustrated drawings & golden-amber L-brackets
			for idx, it in ipairs(items) do
				local iLv = getClientFurnitureLv(def.kind, st, it)
				local isAct = (it.id == activeItem.id)
				local card = Instance.new("TextButton")
				card.Name = "FurnCard_" .. it.id
				card.Size = UDim2.new(0, 80, 0, 66)
				card.Position = UDim2.new(0, (idx - 1) * 89, 0, 122)
				card.BackgroundColor3 = isAct and Color3.fromRGB(252, 247, 236) or (iLv > 0 and Color3.fromRGB(238, 230, 211) or Color3.fromRGB(224, 216, 198))
				card.Text = ""
				card.ZIndex = 13
				card.Parent = content
				addCorner(card, 7)
				addBorderStroke(card, isAct and Color3.fromRGB(168, 134, 62) or Color3.fromRGB(183, 170, 142), 1.5, 0)
				makeFurniturePreviewViewport(plotId, def, st, it.id, card, UDim2.new(0, 12, 0, 5), UDim2.new(0, 56, 0, 56), 14, iLv == 0, "card")
				if isAct then
					addSelectionBrackets(card, 18, Color3.fromRGB(234, 179, 8), Color3.fromRGB(111, 78, 5))
				end
				if it.worker then
					local wk = Instance.new("TextLabel")
					wk.Size = UDim2.new(0, 18, 0, 16)
					wk.Position = UDim2.new(0, 4, 0, 4)
					wk.BackgroundColor3 = Color3.fromRGB(58, 168, 86)
					wk.Text = "A"
					wk.Font = Enum.Font.GothamBlack
					wk.TextSize = 10
					wk.TextColor3 = Color3.fromRGB(255, 255, 255)
					wk.ZIndex = 19
					wk.Parent = card
					addCorner(wk, 4)
					stripTextOutline(wk)
				end
				local badge = Instance.new("TextLabel")
				badge.Size = UDim2.new(0, 20, 0, 17)
				badge.Position = UDim2.new(1, -24, 1, -21)
				badge.BackgroundColor3 = (iLv > 0) and Color3.fromRGB(69, 194, 103) or Color3.fromRGB(141, 130, 110)
				badge.Text = tostring(iLv)
				badge.Font = Enum.Font.GothamBlack
				badge.TextSize = 10
				badge.TextColor3 = (iLv > 0) and Color3.fromRGB(14, 46, 22) or Color3.fromRGB(255, 255, 255)
				badge.ZIndex = 19
				badge.Parent = card
				addCorner(badge, 4)
				stripTextOutline(badge)
				card.MouseButton1Click:Connect(function()
					selectedFurnByPlot[plotId] = it.id
					renderPlotModal(plotId, localPlotState[plotId], def)
				end)
			end

			-- Subtle button to switch to outer building upgrade (Lv 1→25)
			local evoBtn = Instance.new("TextButton")
			evoBtn.Size = UDim2.new(0, 96, 0, 28)
			evoBtn.Position = UDim2.new(1, -96, 0, 160)
			evoBtn.BackgroundColor3 = Color3.fromRGB(146, 98, 58)
			evoBtn.Text = "Evoluir prédio"
			evoBtn.Font = Enum.Font.GothamBlack
			evoBtn.TextSize = 10
			evoBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
			evoBtn.ZIndex = 14
			evoBtn.Parent = content
			addCorner(evoBtn, 6)
			addBorderStroke(evoBtn, Color3.fromRGB(84, 54, 30), 1.2, 0)
			stripTextOutline(evoBtn)
			if def.kind == "barracks" then
				local trainBtn = Instance.new("TextButton")
				trainBtn.Size = UDim2.new(0, 96, 0, 28)
				trainBtn.Position = UDim2.new(1, -96, 0, 128)
				trainBtn.BackgroundColor3 = Color3.fromRGB(141, 156, 72)
				trainBtn.Text = "Treinar"
				trainBtn.Font = Enum.Font.GothamBlack
				trainBtn.TextSize = 12
				trainBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
				trainBtn.ZIndex = 14
				trainBtn.Parent = content
				addCorner(trainBtn, 6)
				addBorderStroke(trainBtn, Color3.fromRGB(79, 88, 39), 1.4, 0)
				stripTextOutline(trainBtn)
				trainBtn.MouseButton1Click:Connect(function()
					barracksTab = "treinar"
					showOuterUpgradePlotId = plotId
					renderPlotModal(plotId, localPlotState[plotId], def)
				end)
			end
			if def.kind == "keep" then
				-- Castelo: o salão é a entrada; a janela de status continua a um toque
				local janelaBtn = Instance.new("TextButton")
				janelaBtn.Size = UDim2.new(0, 96, 0, 28)
				janelaBtn.Position = UDim2.new(1, -96, 0, 128)
				janelaBtn.BackgroundColor3 = Color3.fromRGB(141, 156, 72)
				janelaBtn.Text = "Visão Geral"
				janelaBtn.Font = Enum.Font.GothamBlack
				janelaBtn.TextSize = 11
				janelaBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
				janelaBtn.ZIndex = 14
				janelaBtn.Parent = content
				addCorner(janelaBtn, 6)
				addBorderStroke(janelaBtn, Color3.fromRGB(79, 88, 39), 1.4, 0)
				stripTextOutline(janelaBtn)
				janelaBtn.MouseButton1Click:Connect(function()
					showOuterUpgradePlotId = "janela"
					restoreCutawayPlot()
					setCameraGoal(Vector3.new(-14, 34, 54), Vector3.new(0, 12.5, -6))
					modalTitle.TextXAlignment = Enum.TextXAlignment.Left
					renderPlotModal(plotId, localPlotState[plotId], def)
				end)
			end
			evoBtn.MouseButton1Click:Connect(function()
				if def.kind == "barracks" then barracksTab = "detalhes" end
				showOuterUpgradePlotId = plotId
				restoreCutawayPlot()
				if def.kind == "keep" then
					setCameraGoal(Vector3.new(-14, 34, 54), Vector3.new(0, 12.5, -6))
				else
					setCameraGoal(Vector3.new(def.x - 10, 30, def.z + 36), Vector3.new(def.x, 10.5, def.z - 4))
				end
				modalBg.BackgroundTransparency = 0.84
				modalTitle.TextXAlignment = Enum.TextXAlignment.Center
				renderPlotModal(plotId, localPlotState[plotId], def)
			end)
		else
			local resList = isKitchen
				and { { "Alden · Cozinheiro", "Forno — Preparando refeições" }, { "Marta · Ajudante", "Aparador — Organizando a fila" } }
				or def.kind == "keep"
				and { { "Helena · Conselheira", "Mesa de Guerra — Planejando a defesa" }, { "Otávio · Tesoureiro", "Cofre Real — Contando os impostos" } }
				or def.kind == "barracks"
				and { { "Sargento Nunes · Instrutor", "Boneco de Treino — Treinando recrutas" }, { "Iara · Armeira", "Suporte de Armas — Afiando as lâminas" } }
				or { { "Bento · Morador", "Beliche — Descansando no abrigo" }, { "Lívia · Artesã", "Mesa Comunitária — Organizando suprimentos" } }
			for idx, r in ipairs(resList) do
				local row = Instance.new("Frame")
				row.Size = UDim2.new(1, 0, 0, 52)
				row.Position = UDim2.new(0, 0, 0, (idx - 1) * 60)
				row.BackgroundColor3 = Color3.fromRGB(250, 245, 232)
				row.ZIndex = 13
				row.Parent = content
				addCorner(row, 8)
				addBorderStroke(row, Color3.fromRGB(196, 182, 155), 1.4, 0)
				local lbl = Instance.new("TextLabel")
				lbl.Size = UDim2.new(1, -24, 1, 0)
				lbl.Position = UDim2.new(0, 12, 0, 0)
				lbl.BackgroundTransparency = 1
				lbl.Text = r[1] .. "\\n" .. r[2]
				lbl.Font = Enum.Font.GothamBold
				lbl.TextSize = 12
				lbl.TextXAlignment = Enum.TextXAlignment.Left
				lbl.TextColor3 = Color3.fromRGB(47, 39, 27)
				lbl.ZIndex = 14
				lbl.Parent = row
				stripTextOutline(lbl)
			end
		end

		-- Flush bottom 2-tab bar (Mobília | Residentes) for Cozinha, Abrigo and Quartel
		local mTab = Instance.new("TextButton")
		mTab.Size = UDim2.new(0.5, 0, 0, 36)
		mTab.Position = UDim2.new(0, 0, 1, -36)
		mTab.BackgroundColor3 = (curTab == "mobilia") and Color3.fromRGB(242, 237, 224) or Color3.fromRGB(133, 112, 84)
		mTab.TextColor3 = (curTab == "mobilia") and Color3.fromRGB(47, 39, 27) or Color3.fromRGB(245, 239, 225)
		mTab.Font = Enum.Font.GothamBlack
		mTab.TextSize = 13
		mTab.Text = "Mobília"
		mTab.BorderSizePixel = 0
		mTab.ZIndex = 14
		mTab.Parent = content
		stripTextOutline(mTab)
		mTab.MouseButton1Click:Connect(function()
			interiorTab = "mobilia"
			renderPlotModal(plotId, localPlotState[plotId], def)
		end)
		local rTab = Instance.new("TextButton")
		rTab.Size = UDim2.new(0.5, 0, 0, 36)
		rTab.Position = UDim2.new(0.5, 0, 1, -36)
		rTab.BackgroundColor3 = (curTab == "residentes") and Color3.fromRGB(242, 237, 224) or Color3.fromRGB(133, 112, 84)
		rTab.TextColor3 = (curTab == "residentes") and Color3.fromRGB(47, 39, 27) or Color3.fromRGB(245, 239, 225)
		rTab.Font = Enum.Font.GothamBlack
		rTab.TextSize = 13
		rTab.Text = "Residentes"
		rTab.BorderSizePixel = 0
		rTab.ZIndex = 14
		rTab.Parent = content
		stripTextOutline(rTab)
		rTab.MouseButton1Click:Connect(function()
			interiorTab = "residentes"
			renderPlotModal(plotId, localPlotState[plotId], def)
		end)
	elseif def.kind == "barracks" and lv > 0 then
		clearLocalPreviewGhost()
		restoreCutawayPlot()
		modalBg.BackgroundTransparency = 0.72
		modal.Size = UDim2.new(0, 488, 0, 428)
		modal.Position = UDim2.new(0.5, -244, 0.5, -214)
		modalTitle.Text = barracksShowTable and "Detalhes" or ("Quartel · Nv. " .. tostring(lv))
		modalTitle.TextXAlignment = Enum.TextXAlignment.Center

		do
			local PWR = {
				400, 760, 1300, 2020, 3100, 4720, 7060, 9400, 11740, 15140,
				18540, 22400, 26700, 31400, 36600, 42300, 48500, 55300, 62800, 71000,
				80200, 90400, 101800, 114600, 130000,
			}
			local TIERS = {
				{ t = 1, r = "I", lbl = "Recruta", lv = 1, b = 0 },
				{ t = 2, r = "II", lbl = "Treinada", lv = 4, b = 12 },
				{ t = 3, r = "III", lbl = "Veterana", lv = 7, b = 26 },
				{ t = 4, r = "IV", lbl = "Elite", lv = 10, b = 42 },
				{ t = 5, r = "V", lbl = "Guarda Real", lv = 14, b = 62 },
				{ t = 6, r = "VI", lbl = "Campeã", lv = 18, b = 85 },
				{ t = 7, r = "VII", lbl = "Lendária", lv = 22, b = 112 },
			}
			local function bCap(l) return math.floor(13 + l * 4.4 + 0.5) end
			local function bSpd(l) return math.floor(l * 2.6 + 0.5) / 10 end
			local function bPwr(l) return PWR[math.clamp(l, 1, 25)] or 400 end
			local function fmtNum(n)
				local s = tostring(math.floor(math.max(0, tonumber(n) or 0)))
				return s:reverse():gsub("(%d%d%d)", "%1."):reverse():gsub("^%.", "")
			end
			local function fmtClk(sec)
				local s = math.max(1, math.floor(sec + 0.5))
				return string.format("%02d:%02d:%02d", math.floor(s / 3600), math.floor((s % 3600) / 60), s % 60)
			end
			local curTier = TIERS[1]
			local nextTier = nil
			for _, m in ipairs(TIERS) do
				if lv >= m.lv then curTier = m
				elseif not nextTier then nextTier = m end
			end
			local capBonus = 0
			for _, spec in ipairs(CLIENT_INTERIOR_FURNITURE.barracks) do
				capBonus += (getClientFurnitureLv("barracks", st, spec) - spec.startLv) * (spec.capPerLv or 0)
			end
			local cap = bCap(lv) + capBonus
			local spd = bSpd(lv)
			local pwr = bPwr(lv)
			local statsFolder = player:FindFirstChild("leaderstats")
			local curGold = (statsFolder and statsFolder:FindFirstChild("Ouro") and statsFolder.Ouro.Value) or 0
			local curFood = (statsFolder and statsFolder:FindFirstChild("Comida") and statsFolder.Comida.Value) or 0
			local nArch = latestTroops.archer or 0
			local nShd = latestTroops.shield or 0
			local nKnt = latestTroops.knight or 0
			local totalUnits = nArch + nShd + nKnt
			local smartRec = totalUnits == 0
				and "Comece treinando um lote de Arqueiros e Escudeiros para liberar saques no Mapa do Mundo."
				or (nShd < math.floor(totalUnits * 0.25)
					and "Reforce seus Escudeiros: eles seguram a linha de frente e carregam mais saque."
					or (nextTier and ("Próximo grau: " .. nextTier.lbl .. " (Grau " .. nextTier.r .. ") no Quartel Nv " .. tostring(nextTier.lv) .. ".")
						or "Quartel no grau máximo! Continue treinando lotes para liderar o ranking."))

			if barracksShowTable then
				local sf = Instance.new("Frame")
				sf.Size = UDim2.new(1, -4, 1, -46)
				sf.Position = UDim2.new(0, 2, 0, 2)
				sf.BackgroundColor3 = Color3.fromRGB(250, 247, 238)
				sf.BorderSizePixel = 0
				sf.ZIndex = 13
				sf.Parent = content
				addCorner(sf, 8)
				addBorderStroke(sf, Color3.fromRGB(199, 186, 160), 1.4, 0)

				local hdrRow = Instance.new("Frame")
				hdrRow.Size = UDim2.new(1, 0, 0, 26)
				hdrRow.BackgroundColor3 = Color3.fromRGB(185, 164, 126)
				hdrRow.BorderSizePixel = 0
				hdrRow.ZIndex = 14
				hdrRow.Parent = sf
				local cols = { { "Nível", 0, 0.16 }, { "Capacidade", 0.16, 0.28 }, { "Velocidade", 0.44, 0.28 }, { "Poder", 0.72, 0.28 } }
				for _, c in ipairs(cols) do
					local h = Instance.new("TextLabel")
					h.Size = UDim2.new(c[3], 0, 1, 0)
					h.Position = UDim2.new(c[2], 0, 0, 0)
					h.BackgroundTransparency = 1
					h.TextColor3 = Color3.fromRGB(47, 39, 27)
					h.Font = Enum.Font.GothamBlack
					h.TextSize = 11
					h.Text = c[1]
					h.ZIndex = 15
					h.Parent = hdrRow
				end

				local startLv = barracksTablePage == 2 and 14 or 1
				local endLv = barracksTablePage == 2 and 25 or 13
				for i = startLv, endLv do
					local idx = i - startLv
					local isCur = i == lv
					local row = Instance.new("Frame")
					row.Size = UDim2.new(1, -4, 0, 22)
					row.Position = UDim2.new(0, 2, 0, 27 + idx * 22)
					row.BackgroundColor3 = isCur and Color3.fromRGB(244, 216, 124) or (i % 2 == 0 and Color3.fromRGB(233, 223, 200) or Color3.fromRGB(247, 242, 230))
					row.BorderSizePixel = 0
					row.ZIndex = 14
					row.Parent = sf
					if isCur then
						addBorderStroke(row, Color3.fromRGB(183, 137, 46), 1.5, 0)
					end
					local vals = { tostring(i), tostring(bCap(i)), string.format("%.1f%%", bSpd(i)):gsub("%.", ","), fmtNum(bPwr(i)) }
					for ci, c in ipairs(cols) do
						local cell = Instance.new("TextLabel")
						cell.Size = UDim2.new(c[3], 0, 1, 0)
						cell.Position = UDim2.new(c[2], 0, 0, 0)
						cell.BackgroundTransparency = 1
						cell.TextColor3 = isCur and Color3.fromRGB(58, 40, 5) or Color3.fromRGB(73, 60, 40)
						cell.Font = isCur and Enum.Font.GothamBlack or Enum.Font.GothamBold
						cell.TextSize = 11
						cell.Text = vals[ci]
						cell.ZIndex = 15
						cell.Parent = row
					end
				end

				local pageBtn = Instance.new("TextButton")
				pageBtn.Size = UDim2.new(0.48, -4, 0, 36)
				pageBtn.Position = UDim2.new(0, 2, 1, -38)
				pageBtn.BackgroundColor3 = Color3.fromRGB(217, 164, 46)
				pageBtn.TextColor3 = Color3.fromRGB(58, 39, 4)
				pageBtn.Font = Enum.Font.GothamBlack
				pageBtn.TextSize = 12
				pageBtn.Text = barracksTablePage == 1 and "Ver Nv 14–25" or "Ver Nv 1–13"
				pageBtn.ZIndex = 14
				pageBtn.Parent = content
				addCorner(pageBtn, 7)
				addBorderStroke(pageBtn, Color3.fromRGB(139, 99, 18), 1.5, 0)
				pageBtn.MouseButton1Click:Connect(function()
					barracksTablePage = barracksTablePage == 1 and 2 or 1
					renderPlotModal(plotId, localPlotState[plotId], def)
				end)

				local backBtn = Instance.new("TextButton")
				backBtn.Size = UDim2.new(0.48, -4, 0, 36)
				backBtn.Position = UDim2.new(0.52, 2, 1, -38)
				backBtn.BackgroundColor3 = Color3.fromRGB(110, 96, 67)
				backBtn.TextColor3 = Color3.fromRGB(251, 248, 239)
				backBtn.Font = Enum.Font.GothamBlack
				backBtn.TextSize = 12
				backBtn.Text = "Voltar ao Quartel"
				backBtn.ZIndex = 14
				backBtn.Parent = content
				addCorner(backBtn, 7)
				addBorderStroke(backBtn, Color3.fromRGB(61, 52, 40), 1.5, 0)
				backBtn.MouseButton1Click:Connect(function()
					barracksShowTable = false
					renderPlotModal(plotId, localPlotState[plotId], def)
				end)
			else
				local body = Instance.new("Frame")
				body.Size = UDim2.new(1, 0, 1, -46)
				body.BackgroundTransparency = 1
				body.ZIndex = 13
				body.Parent = content

				if barracksTab == "detalhes" then
					local heroCard = Instance.new("Frame")
					heroCard.Size = UDim2.new(1, -6, 0, 56)
					heroCard.Position = UDim2.new(0, 3, 0, 2)
					heroCard.BackgroundColor3 = Color3.fromRGB(233, 223, 200)
					heroCard.BorderSizePixel = 0
					heroCard.ZIndex = 14
					heroCard.Parent = body
					addCorner(heroCard, 8)
					addBorderStroke(heroCard, Color3.fromRGB(183, 169, 140), 1.4, 0)

					local crest = Instance.new("Frame")
					crest.Size = UDim2.fromOffset(42, 42)
					crest.Position = UDim2.fromOffset(8, 7)
					crest.BackgroundColor3 = Color3.fromRGB(61, 84, 110)
					crest.BorderSizePixel = 0
					crest.ZIndex = 15
					crest.Parent = heroCard
					addCorner(crest, 8)
					addBorderStroke(crest, Color3.fromRGB(217, 164, 46), 1.8, 0)
					local crestTxt = Instance.new("TextLabel")
					crestTxt.Size = UDim2.fromScale(1, 1)
					crestTxt.BackgroundTransparency = 1
					crestTxt.Text = curTier.r
					crestTxt.TextColor3 = Color3.fromRGB(244, 216, 124)
					crestTxt.Font = Enum.Font.GothamBlack
					crestTxt.TextSize = 16
					crestTxt.ZIndex = 16
					crestTxt.Parent = crest

					local hTitle = Instance.new("TextLabel")
					hTitle.Size = UDim2.new(1, -64, 0, 20)
					hTitle.Position = UDim2.fromOffset(58, 7)
					hTitle.BackgroundTransparency = 1
					hTitle.TextXAlignment = Enum.TextXAlignment.Left
					hTitle.Text = "Quartel · Nv. " .. tostring(lv) .. " · Grau " .. curTier.r .. " (" .. curTier.lbl .. ")"
					hTitle.TextColor3 = Color3.fromRGB(47, 39, 27)
					hTitle.Font = Enum.Font.GothamBlack
					hTitle.TextSize = 13
					hTitle.ZIndex = 15
					hTitle.Parent = heroCard

					local hSub = Instance.new("TextLabel")
					hSub.Size = UDim2.new(1, -64, 0, 24)
					hSub.Position = UDim2.fromOffset(58, 26)
					hSub.BackgroundTransparency = 1
					hSub.TextXAlignment = Enum.TextXAlignment.Left
					hSub.TextWrapped = true
					hSub.Text = "Treina Arqueiros, Escudeiros e Cavaleiros em lotes com 2 andares fortificados."
					hSub.TextColor3 = Color3.fromRGB(94, 80, 56)
					hSub.Font = Enum.Font.GothamBold
					hSub.TextSize = 10
					hSub.ZIndex = 15
					hSub.Parent = heroCard

					local bonusCard = Instance.new("Frame")
					bonusCard.Size = UDim2.new(1, -6, 0, 120)
					bonusCard.Position = UDim2.new(0, 3, 0, 66)
					bonusCard.BackgroundColor3 = Color3.fromRGB(250, 247, 238)
					bonusCard.BorderSizePixel = 0
					bonusCard.ZIndex = 14
					bonusCard.Parent = body
					addCorner(bonusCard, 9)
					addBorderStroke(bonusCard, Color3.fromRGB(199, 186, 160), 1.4, 0)

					local bHdr = Instance.new("TextLabel")
					bHdr.Size = UDim2.new(1, 0, 0, 24)
					bHdr.BackgroundColor3 = Color3.fromRGB(223, 211, 184)
					bHdr.Text = "Bônus"
					bHdr.TextColor3 = Color3.fromRGB(58, 49, 36)
					bHdr.Font = Enum.Font.GothamBlack
					bHdr.TextSize = 12
					bHdr.ZIndex = 15
					bHdr.Parent = bonusCard

					local rowsData = {
						{ "Capacidade de Treinamento", tostring(cap) .. " un./lote" },
						{ "Velocidade de Treinamento", string.format("%.1f%%", spd):gsub("%.", ",") .. " (+10,0% base)" },
						{ "Poder da Construção", fmtNum(pwr) },
					}
					for ri, rd in ipairs(rowsData) do
						local y = 26 + (ri - 1) * 30
						local rl = Instance.new("TextLabel")
						rl.Size = UDim2.new(0.62, -10, 0, 28)
						rl.Position = UDim2.new(0, 12, 0, y)
						rl.BackgroundTransparency = 1
						rl.TextXAlignment = Enum.TextXAlignment.Left
						rl.Text = rd[1]
						rl.TextColor3 = Color3.fromRGB(90, 77, 54)
						rl.Font = Enum.Font.GothamBold
						rl.TextSize = 12
						rl.ZIndex = 15
						rl.Parent = bonusCard
						local rv = Instance.new("TextLabel")
						rv.Size = UDim2.new(0.38, -10, 0, 28)
						rv.Position = UDim2.new(0.62, 0, 0, y)
						rv.BackgroundTransparency = 1
						rv.TextXAlignment = Enum.TextXAlignment.Right
						rv.Text = rd[2]
						rv.TextColor3 = Color3.fromRGB(47, 39, 27)
						rv.Font = Enum.Font.GothamBlack
						rv.TextSize = 12
						rv.ZIndex = 15
						rv.Parent = bonusCard
					end

					local moreBtn = Instance.new("TextButton")
					moreBtn.Size = UDim2.new(1, -6, 0, 40)
					moreBtn.Position = UDim2.new(0, 3, 0, 196)
					moreBtn.BackgroundColor3 = Color3.fromRGB(217, 164, 46)
					moreBtn.TextColor3 = Color3.fromRGB(58, 39, 4)
					moreBtn.Font = Enum.Font.GothamBlack
					moreBtn.TextSize = 13
					moreBtn.Text = "Mais Detalhes (Nv 1–25)"
					moreBtn.ZIndex = 14
					moreBtn.Parent = body
					addCorner(moreBtn, 8)
					addBorderStroke(moreBtn, Color3.fromRGB(139, 99, 18), 1.8, 0)
					moreBtn.MouseButton1Click:Connect(function()
						barracksShowTable = true
						barracksTablePage = lv >= 14 and 2 or 1
						renderPlotModal(plotId, localPlotState[plotId], def)
					end)

					local rec = Instance.new("TextLabel")
					rec.Size = UDim2.new(1, -6, 0, 48)
					rec.Position = UDim2.new(0, 3, 0, 246)
					rec.BackgroundColor3 = Color3.fromRGB(237, 242, 220)
					rec.TextColor3 = Color3.fromRGB(58, 49, 36)
					rec.Font = Enum.Font.GothamBold
					rec.TextSize = 11
					rec.TextWrapped = true
					rec.Text = "Dica: " .. smartRec
					rec.ZIndex = 14
					rec.Parent = body
					addCorner(rec, 8)
					addBorderStroke(rec, Color3.fromRGB(150, 171, 84), 1.4, 0)
				elseif barracksTab == "treinar" then
					local units = {
						{ id = "shield", name = "Escudeiro", cost = 90, food = 35, pwr = 140, sec = 12, role = "Alta defesa e linha de frente" },
						{ id = "archer", name = "Arqueiro", cost = 60, food = 25, pwr = 90, sec = 9, role = "Melhor custo-benefício em dano" },
						{ id = "knight", name = "Cavaleiro", cost = 160, food = 60, pwr = 260, sec = 18, role = "Maior impacto ofensivo" },
					}
					local sel = units[1]
					for idx, u in ipairs(units) do
						if u.id == barracksUnit then sel = u end
						local isSel = barracksUnit == u.id
						local ub = Instance.new("TextButton")
						ub.Size = UDim2.new(0.32, -2, 0, 52)
						ub.Position = UDim2.new((idx - 1) * 0.34, 3, 0, 2)
						ub.BackgroundColor3 = isSel and Color3.fromRGB(250, 247, 238) or Color3.fromRGB(223, 211, 184)
						ub.TextColor3 = Color3.fromRGB(47, 39, 27)
						ub.Font = Enum.Font.GothamBlack
						ub.TextSize = 12
						ub.Text = u.name .. "\\n" .. fmtNum(latestTroops[u.id] or 0) .. " un."
						ub.ZIndex = 14
						ub.Parent = body
						addCorner(ub, 8)
						addBorderStroke(ub, isSel and Color3.fromRGB(183, 137, 46) or Color3.fromRGB(169, 152, 120), 2, 0)
						ub.MouseButton1Click:Connect(function()
							barracksUnit = u.id
							barracksQty = 1
							renderPlotModal(plotId, localPlotState[plotId], def)
						end)
					end

					-- Grau I-VII unlock track
					for gi, gm in ipairs(TIERS) do
						local isUn = lv >= gm.lv
						local isCurT = gm.t == curTier.t
						local pill = Instance.new("Frame")
						pill.Size = UDim2.new(1 / 7, -4, 0, 32)
						pill.Position = UDim2.new((gi - 1) / 7, 2, 0, 60)
						pill.BackgroundColor3 = isCurT and Color3.fromRGB(244, 216, 124) or (isUn and Color3.fromRGB(230, 237, 209) or Color3.fromRGB(227, 218, 199))
						pill.BorderSizePixel = 0
						pill.ZIndex = 14
						pill.Parent = body
						addCorner(pill, 6)
						addBorderStroke(pill, isCurT and Color3.fromRGB(168, 124, 31) or (isUn and Color3.fromRGB(124, 140, 66) or Color3.fromRGB(188, 176, 152)), 1.2, 0)
						local pt = Instance.new("TextLabel")
						pt.Size = UDim2.fromScale(1, 1)
						pt.BackgroundTransparency = 1
						pt.Text = gm.r .. "\\nNv " .. tostring(gm.lv)
						pt.TextColor3 = isCurT and Color3.fromRGB(58, 40, 5) or (isUn and Color3.fromRGB(63, 79, 28) or Color3.fromRGB(131, 118, 96))
						pt.Font = Enum.Font.GothamBlack
						pt.TextSize = 9
						pt.ZIndex = 15
						pt.Parent = pill
					end

					local maxByRes = math.min(math.floor(curGold / sel.cost), math.floor(curFood / sel.food))
					local maxBatch = math.max(0, math.min(cap, maxByRes))
					local effQty = maxBatch > 0 and math.clamp(barracksQty, 1, maxBatch) or 1
					barracksQty = effQty
					local tGold = sel.cost * effQty
					local tFood = sel.food * effQty
					local rawSec = sel.sec * effQty
					local boostSec = math.max(1, math.floor(rawSec / (1 + spd / 100 + 0.1) + 0.5))

					local roleLbl = Instance.new("TextLabel")
					roleLbl.Size = UDim2.new(1, -6, 0, 20)
					roleLbl.Position = UDim2.new(0, 3, 0, 97)
					roleLbl.BackgroundTransparency = 1
					roleLbl.TextColor3 = Color3.fromRGB(82, 68, 46)
					roleLbl.Font = Enum.Font.GothamBold
					roleLbl.TextSize = 11
					roleLbl.Text = sel.name .. " · Grau " .. curTier.r .. " · " .. sel.role .. " · +" .. fmtNum(sel.pwr * effQty) .. " poder"
					roleLbl.ZIndex = 14
					roleLbl.Parent = body

					-- Dynamic Gold / Food cost cards
					local okG = curGold >= tGold
					local okF = curFood >= tFood
					local gCard = Instance.new("TextLabel")
					gCard.Size = UDim2.new(0.49, -3, 0, 30)
					gCard.Position = UDim2.new(0, 3, 0, 120)
					gCard.BackgroundColor3 = okG and Color3.fromRGB(244, 233, 203) or Color3.fromRGB(246, 223, 223)
					gCard.TextColor3 = okG and Color3.fromRGB(71, 48, 8) or Color3.fromRGB(124, 38, 29)
					gCard.Font = Enum.Font.GothamBlack
					gCard.TextSize = 11
					gCard.Text = "Ouro: " .. fmtNum(curGold) .. " / " .. fmtNum(tGold)
					gCard.ZIndex = 14
					gCard.Parent = body
					addCorner(gCard, 7)
					addBorderStroke(gCard, okG and Color3.fromRGB(200, 163, 75) or Color3.fromRGB(180, 80, 70), 1.4, 0)

					local fCard = Instance.new("TextLabel")
					fCard.Size = UDim2.new(0.49, -3, 0, 30)
					fCard.Position = UDim2.new(0.51, 0, 0, 120)
					fCard.BackgroundColor3 = okF and Color3.fromRGB(230, 237, 209) or Color3.fromRGB(246, 223, 223)
					fCard.TextColor3 = okF and Color3.fromRGB(53, 70, 20) or Color3.fromRGB(124, 38, 29)
					fCard.Font = Enum.Font.GothamBlack
					fCard.TextSize = 11
					fCard.Text = "Comida: " .. fmtNum(curFood) .. " / " .. fmtNum(tFood)
					fCard.ZIndex = 14
					fCard.Parent = body
					addCorner(fCard, 7)
					addBorderStroke(fCard, okF and Color3.fromRGB(139, 158, 75) or Color3.fromRGB(180, 80, 70), 1.4, 0)

					local qOpts = {
						{ lbl = "1x", val = 1 },
						{ lbl = "-", val = math.max(1, effQty - 1) },
						{ lbl = tostring(effQty), val = effQty, ro = true },
						{ lbl = "+", val = math.min(math.max(1, maxBatch), effQty + 1) },
						{ lbl = "10x", val = 10 },
						{ lbl = "Máx", val = math.max(1, maxBatch) },
					}
					for idx, qo in ipairs(qOpts) do
						local qb = Instance.new("TextButton")
						qb.Size = UDim2.new(1 / 6, -4, 0, 32)
						qb.Position = UDim2.new((idx - 1) / 6, 2, 0, 156)
						qb.BackgroundColor3 = qo.ro and Color3.fromRGB(59, 49, 36) or Color3.fromRGB(223, 211, 184)
						qb.TextColor3 = qo.ro and Color3.fromRGB(251, 248, 239) or Color3.fromRGB(58, 49, 36)
						qb.Font = Enum.Font.GothamBlack
						qb.TextSize = 12
						qb.Text = qo.lbl
						qb.Active = not qo.ro
						qb.ZIndex = 14
						qb.Parent = body
						addCorner(qb, 6)
						addBorderStroke(qb, qo.ro and Color3.fromRGB(61, 52, 40) or Color3.fromRGB(157, 141, 111), 1.2, 0)
						if not qo.ro then
							qb.MouseButton1Click:Connect(function()
								barracksQty = math.max(1, math.min(math.max(1, maxBatch), qo.val))
								renderPlotModal(plotId, localPlotState[plotId], def)
							end)
						end
					end

					local metaLbl = Instance.new("TextLabel")
					metaLbl.Size = UDim2.new(1, -6, 0, 18)
					metaLbl.Position = UDim2.new(0, 3, 0, 191)
					metaLbl.BackgroundTransparency = 1
					metaLbl.TextColor3 = Color3.fromRGB(94, 80, 56)
					metaLbl.Font = Enum.Font.GothamBold
					metaLbl.TextSize = 10
					metaLbl.Text = "Capacidade do lote: " .. tostring(cap) .. "  ·  Tempo estimado: " .. fmtClk(boostSec) .. " (base " .. fmtClk(rawSec) .. ")"
					metaLbl.ZIndex = 14
					metaLbl.Parent = body

					local trainBtn = Instance.new("TextButton")
					trainBtn.Size = UDim2.new(1, -6, 0, 40)
					trainBtn.Position = UDim2.new(0, 3, 0, 212)
					trainBtn.BackgroundColor3 = maxBatch >= 1 and Color3.fromRGB(141, 156, 72) or Color3.fromRGB(155, 148, 132)
					trainBtn.TextColor3 = Color3.new(1, 1, 1)
					trainBtn.Font = Enum.Font.GothamBlack
					trainBtn.TextSize = 14
					trainBtn.Text = maxBatch >= 1 and ("Treinar " .. tostring(effQty) .. "x " .. sel.name) or "Recursos insuficientes"
					trainBtn.Active = maxBatch >= 1
					trainBtn.ZIndex = 14
					trainBtn.Parent = body
					addCorner(trainBtn, 8)
					addBorderStroke(trainBtn, Color3.fromRGB(79, 88, 39), 1.8, 0)
					trainBtn.MouseButton1Click:Connect(function()
						if maxBatch >= 1 then
							remotes.TrainTroop:FireServer(sel.id, effQty)
						end
					end)

					local rec = Instance.new("TextLabel")
					rec.Size = UDim2.new(1, -6, 0, 38)
					rec.Position = UDim2.new(0, 3, 0, 258)
					rec.BackgroundColor3 = Color3.fromRGB(245, 239, 224)
					rec.TextColor3 = Color3.fromRGB(95, 82, 61)
					rec.Font = Enum.Font.GothamBold
					rec.TextSize = 10
					rec.TextWrapped = true
					rec.Text = "Dica: " .. smartRec
					rec.ZIndex = 14
					rec.Parent = body
					addCorner(rec, 7)
					addBorderStroke(rec, Color3.fromRGB(207, 193, 164), 1.2, 0)
				else
					local costG, costF = getUpgradeCost(def, lv, st)
					local canUp = lv < def.maxLv and curGold >= costG and curFood >= costF
					local upCard = Instance.new("Frame")
					upCard.Size = UDim2.new(1, -6, 0, 144)
					upCard.Position = UDim2.new(0, 3, 0, 6)
					upCard.BackgroundColor3 = Color3.fromRGB(250, 247, 238)
					upCard.BorderSizePixel = 0
					upCard.ZIndex = 14
					upCard.Parent = body
					addCorner(upCard, 9)
					addBorderStroke(upCard, Color3.fromRGB(199, 186, 160), 1.4, 0)

					local upHdr = Instance.new("TextLabel")
					upHdr.Size = UDim2.new(1, 0, 0, 28)
					upHdr.BackgroundColor3 = Color3.fromRGB(223, 211, 184)
					upHdr.Text = lv < def.maxLv and ("Aprimorar para Nível " .. tostring(lv + 1)) or "Nível Máximo Alcançado"
					upHdr.TextColor3 = Color3.fromRGB(47, 39, 27)
					upHdr.Font = Enum.Font.GothamBlack
					upHdr.TextSize = 13
					upHdr.ZIndex = 15
					upHdr.Parent = upCard

					if lv < def.maxLv then
						local compRows = {
							{ "Capacidade de Treinamento", tostring(cap) .. "  ->  " .. tostring(bCap(lv + 1)) },
							{ "Velocidade de Treinamento", string.format("%.1f%%", spd):gsub("%.", ",") .. "  ->  " .. string.format("%.1f%%", bSpd(lv + 1)):gsub("%.", ",") },
							{ "Poder da Construção", fmtNum(pwr) .. "  ->  " .. fmtNum(bPwr(lv + 1)) },
						}
						for ci, cr in ipairs(compRows) do
							local cy = 34 + (ci - 1) * 34
							local cl = Instance.new("TextLabel")
							cl.Size = UDim2.new(0.56, -8, 0, 30)
							cl.Position = UDim2.new(0, 12, 0, cy)
							cl.BackgroundTransparency = 1
							cl.TextXAlignment = Enum.TextXAlignment.Left
							cl.Text = cr[1]
							cl.TextColor3 = Color3.fromRGB(90, 77, 54)
							cl.Font = Enum.Font.GothamBold
							cl.TextSize = 12
							cl.ZIndex = 15
							cl.Parent = upCard
							local cv = Instance.new("TextLabel")
							cv.Size = UDim2.new(0.44, -8, 0, 30)
							cv.Position = UDim2.new(0.56, 0, 0, cy)
							cv.BackgroundTransparency = 1
							cv.TextXAlignment = Enum.TextXAlignment.Right
							cv.Text = cr[2]
							cv.TextColor3 = Color3.fromRGB(79, 114, 34)
							cv.Font = Enum.Font.GothamBlack
							cv.TextSize = 12
							cv.ZIndex = 15
							cv.Parent = upCard
						end
					else
						local maxLbl = Instance.new("TextLabel")
						maxLbl.Size = UDim2.new(1, -20, 0, 80)
						maxLbl.Position = UDim2.fromOffset(10, 40)
						maxLbl.BackgroundTransparency = 1
						maxLbl.Text = "Quartel no nível máximo (Nv 25)!"
						maxLbl.TextColor3 = Color3.fromRGB(79, 114, 34)
						maxLbl.Font = Enum.Font.GothamBlack
						maxLbl.TextSize = 14
						maxLbl.ZIndex = 15
						maxLbl.Parent = upCard
					end

					if lv < def.maxLv then
						local okG = curGold >= costG
						local okF = curFood >= costF
						local ug = Instance.new("TextLabel")
						ug.Size = UDim2.new(0.49, -3, 0, 34)
						ug.Position = UDim2.new(0, 3, 0, 160)
						ug.BackgroundColor3 = okG and Color3.fromRGB(244, 233, 203) or Color3.fromRGB(246, 223, 223)
						ug.TextColor3 = okG and Color3.fromRGB(71, 48, 8) or Color3.fromRGB(124, 38, 29)
						ug.Font = Enum.Font.GothamBlack
						ug.TextSize = 11
						ug.Text = "Ouro: " .. fmtNum(curGold) .. " / " .. fmtNum(costG)
						ug.ZIndex = 14
						ug.Parent = body
						addCorner(ug, 7)
						addBorderStroke(ug, okG and Color3.fromRGB(200, 163, 75) or Color3.fromRGB(180, 80, 70), 1.4, 0)

						local uf = Instance.new("TextLabel")
						uf.Size = UDim2.new(0.49, -3, 0, 34)
						uf.Position = UDim2.new(0.51, 0, 0, 160)
						uf.BackgroundColor3 = okF and Color3.fromRGB(230, 237, 209) or Color3.fromRGB(246, 223, 223)
						uf.TextColor3 = okF and Color3.fromRGB(53, 70, 20) or Color3.fromRGB(124, 38, 29)
						uf.Font = Enum.Font.GothamBlack
						uf.TextSize = 11
						uf.Text = "Comida: " .. fmtNum(curFood) .. " / " .. fmtNum(costF)
						uf.ZIndex = 14
						uf.Parent = body
						addCorner(uf, 7)
						addBorderStroke(uf, okF and Color3.fromRGB(139, 158, 75) or Color3.fromRGB(180, 80, 70), 1.4, 0)
					end

					local upBtn = Instance.new("TextButton")
					upBtn.Size = UDim2.new(1, -6, 0, 42)
					upBtn.Position = UDim2.new(0, 3, 0, 204)
					upBtn.BackgroundColor3 = canUp and Color3.fromRGB(141, 156, 72) or Color3.fromRGB(155, 148, 132)
					upBtn.TextColor3 = Color3.new(1, 1, 1)
					upBtn.Font = Enum.Font.GothamBlack
					upBtn.TextSize = 14
					upBtn.Text = lv < def.maxLv and ("Aprimorar Quartel (Nv " .. tostring(lv + 1) .. ")") or "Nível Máximo"
					upBtn.Active = canUp
					upBtn.ZIndex = 14
					upBtn.Parent = body
					addCorner(upBtn, 8)
					addBorderStroke(upBtn, Color3.fromRGB(79, 88, 39), 1.8, 0)
					upBtn.MouseButton1Click:Connect(function()
						if canUp then
							remotes.UpgradePlot:FireServer(plotId)
						end
					end)

					local rec = Instance.new("TextLabel")
					rec.Size = UDim2.new(1, -6, 0, 40)
					rec.Position = UDim2.new(0, 3, 0, 254)
					rec.BackgroundColor3 = Color3.fromRGB(237, 242, 220)
					rec.TextColor3 = Color3.fromRGB(58, 49, 36)
					rec.Font = Enum.Font.GothamBold
					rec.TextSize = 10
					rec.TextWrapped = true
					rec.Text = "Dica: " .. smartRec
					rec.ZIndex = 14
					rec.Parent = body
					addCorner(rec, 7)
					addBorderStroke(rec, Color3.fromRGB(150, 171, 84), 1.2, 0)
				end

				-- Abas de baixo: Detalhes / Aprimorar / Treinar / Interior (fora de obra)
				local tabs = {
					{ id = "detalhes", lbl = "Detalhes" },
					{ id = "aprimorar", lbl = "Aprimorar" },
					{ id = "treinar", lbl = "Treinar" },
				}
				if not st.construction then
					table.insert(tabs, { id = "interior", lbl = "Interior" })
				end
				for idx, tb in ipairs(tabs) do
					local tBtn = Instance.new("TextButton")
					tBtn.Size = UDim2.new(1 / #tabs, -6, 0, 38)
					tBtn.Position = UDim2.new((idx - 1) / #tabs, 3, 1, -40)
					local isA = barracksTab == tb.id
					tBtn.BackgroundColor3 = isA and Color3.fromRGB(110, 96, 67) or Color3.fromRGB(250, 247, 238)
					tBtn.TextColor3 = isA and Color3.fromRGB(251, 248, 239) or Color3.fromRGB(73, 60, 40)
					tBtn.Font = Enum.Font.GothamBlack
					tBtn.TextSize = 12
					tBtn.Text = tb.lbl
					tBtn.ZIndex = 14
					tBtn.Parent = content
					addCorner(tBtn, 8)
					addBorderStroke(tBtn, isA and Color3.fromRGB(61, 52, 40) or Color3.fromRGB(169, 152, 120), 1.6, 0)
					tBtn.MouseButton1Click:Connect(function()
						if tb.id == "interior" then
							showOuterUpgradePlotId = nil
							modalTitle.TextXAlignment = Enum.TextXAlignment.Left
						else
							barracksTab = tb.id
						end
						renderPlotModal(plotId, localPlotState[plotId], def)
					end)
				end
			end
		end
	elseif def.kind == "keep" and lv > 0 and showOuterUpgradePlotId ~= plotId then
		clearLocalPreviewGhost()
		restoreCutawayPlot()
		modalBg.BackgroundTransparency = 0.84
		modal.Size = UDim2.new(0, 492, 0, 290)
		modal.Position = UDim2.new(0.5, -246, 0, 68)
		modalTitle.Text = "Centro da Vila Nv. " .. tostring(lv)
		modalTitle.TextXAlignment = Enum.TextXAlignment.Left

		if lv < def.maxLv then
			local upHeaderBtn = Instance.new("TextButton")
			upHeaderBtn.Size = UDim2.new(0, 88, 0, 28)
			upHeaderBtn.Position = UDim2.new(1, -130, 0, 7)
			upHeaderBtn.BackgroundColor3 = Color3.fromRGB(44, 181, 209)
			upHeaderBtn.Text = "Aprimorar"
			upHeaderBtn.Font = Enum.Font.GothamBlack
			upHeaderBtn.TextSize = 12
			upHeaderBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
			upHeaderBtn.ZIndex = 15
			upHeaderBtn.Parent = modalHeader
			addCorner(upHeaderBtn, 6)
			addBorderStroke(upHeaderBtn, Color3.fromRGB(19, 91, 107), 1.8, 0)
			stripTextOutline(upHeaderBtn)
			upHeaderBtn.MouseButton1Click:Connect(function()
				showOuterUpgradePlotId = plotId
				modalTitle.TextXAlignment = Enum.TextXAlignment.Center
				renderPlotModal(plotId, localPlotState[plotId], def)
			end)
			local hdrCleanup = Instance.new("Frame")
			hdrCleanup.Size = UDim2.new(0, 0, 0, 0)
			hdrCleanup.BackgroundTransparency = 1
			hdrCleanup.Parent = content
			hdrCleanup.AncestryChanged:Connect(function()
				if not hdrCleanup.Parent and upHeaderBtn and upHeaderBtn.Parent then
					upHeaderBtn:Destroy()
				end
			end)
		end

		do
			local salaoBtn = Instance.new("TextButton")
			salaoBtn.Size = UDim2.new(0, 84, 0, 28)
			salaoBtn.Position = UDim2.new(1, -222, 0, 7)
			salaoBtn.BackgroundColor3 = Color3.fromRGB(141, 156, 72)
			salaoBtn.Text = "Interior"
			salaoBtn.Font = Enum.Font.GothamBlack
			salaoBtn.TextSize = 12
			salaoBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
			salaoBtn.ZIndex = 15
			salaoBtn.Parent = modalHeader
			addCorner(salaoBtn, 6)
			addBorderStroke(salaoBtn, Color3.fromRGB(79, 88, 39), 1.8, 0)
			stripTextOutline(salaoBtn)
			salaoBtn.MouseButton1Click:Connect(function()
				showOuterUpgradePlotId = nil
				setCameraGoal(Vector3.new(def.x - 2, 40, def.z + 27), Vector3.new(def.x, 2, def.z + 5))
				renderPlotModal(plotId, localPlotState[plotId], def)
			end)
			local salaoCleanup = Instance.new("Frame")
			salaoCleanup.Size = UDim2.new(0, 0, 0, 0)
			salaoCleanup.BackgroundTransparency = 1
			salaoCleanup.Parent = content
			salaoCleanup.AncestryChanged:Connect(function()
				if not salaoCleanup.Parent and salaoBtn.Parent then
					salaoBtn:Destroy()
				end
			end)
		end

		local sTitle = Instance.new("TextLabel")
		sTitle.Size = UDim2.new(1, 0, 0, 22)
		sTitle.Position = UDim2.new(0, 0, 0, 0)
		sTitle.BackgroundTransparency = 1
		sTitle.Text = "Status do Centro da Vila"
		sTitle.Font = Enum.Font.GothamBlack
		sTitle.TextSize = 13
		sTitle.TextColor3 = Color3.fromRGB(61, 52, 40)
		sTitle.ZIndex = 13
		sTitle.Parent = content
		stripTextOutline(sTitle)

		local kStats = {
			{ "Ataque", tostring(20 + (lv - 1) * 14) },
			{ "Defesa", tostring(50 + (lv - 1) * 28) },
			{ "Vida",   tostring(800 + (lv - 1) * 240) },
		}
		for idx, stPair in ipairs(kStats) do
			local card = Instance.new("Frame")
			card.Size = UDim2.new(0.32, 0, 0, 62)
			card.Position = UDim2.new((idx - 1) * 0.34, 0, 0, 28)
			card.BackgroundColor3 = Color3.fromRGB(166, 152, 128)
			card.ZIndex = 13
			card.Parent = content
			addCorner(card, 7)
			addBorderStroke(card, Color3.fromRGB(122, 109, 86), 1.4, 0)
			local lbl = Instance.new("TextLabel")
			lbl.Size = UDim2.new(1, 0, 0, 20)
			lbl.Position = UDim2.new(0, 0, 0, 8)
			lbl.BackgroundTransparency = 1
			lbl.Text = stPair[1]
			lbl.Font = Enum.Font.GothamBold
			lbl.TextSize = 11
			lbl.TextColor3 = Color3.fromRGB(47, 39, 27)
			lbl.ZIndex = 14
			lbl.Parent = card
			stripTextOutline(lbl)
			local val = Instance.new("TextLabel")
			val.Size = UDim2.new(1, 0, 0, 26)
			val.Position = UDim2.new(0, 0, 0, 28)
			val.BackgroundTransparency = 1
			val.Text = stPair[2]
			val.Font = Enum.Font.GothamBlack
			val.TextSize = 16
			val.TextColor3 = Color3.fromRGB(31, 25, 17)
			val.ZIndex = 14
			val.Parent = card
			stripTextOutline(val)
		end

		local pTitle = Instance.new("TextLabel")
		pTitle.Size = UDim2.new(1, 0, 0, 22)
		pTitle.Position = UDim2.new(0, 0, 0, 102)
		pTitle.BackgroundTransparency = 1
		pTitle.Text = "Vantagens"
		pTitle.Font = Enum.Font.GothamBlack
		pTitle.TextSize = 13
		pTitle.TextColor3 = Color3.fromRGB(61, 52, 40)
		pTitle.ZIndex = 13
		pTitle.Parent = content
		stripTextOutline(pTitle)

		local perks = {
			{ "Rajada de\\nFlechas", 1 },
			{ "Muralha\\nReal", 1 },
			{ "Praça dos\\nLíderes", 5 },
			{ "Área de\\nTerreno", 10 },
		}
		for idx, pk in ipairs(perks) do
			local unlocked = lv >= pk[2]
			local pCard = Instance.new("Frame")
			pCard.Size = UDim2.new(0.235, 0, 0, 82)
			pCard.Position = UDim2.new((idx - 1) * 0.255, 0, 0, 130)
			pCard.BackgroundColor3 = unlocked and Color3.fromRGB(250, 245, 232) or Color3.fromRGB(216, 207, 192)
			pCard.ZIndex = 13
			pCard.Parent = content
			addCorner(pCard, 7)
			addBorderStroke(pCard, unlocked and Color3.fromRGB(196, 182, 155) or Color3.fromRGB(158, 145, 123), 1.4, 0)
			local pLbl = Instance.new("TextLabel")
			pLbl.Size = UDim2.new(1, -8, 1, -24)
			pLbl.Position = UDim2.new(0, 4, 0, 6)
			pLbl.BackgroundTransparency = 1
			pLbl.Text = pk[1]
			pLbl.TextWrapped = true
			pLbl.Font = Enum.Font.GothamBlack
			pLbl.TextSize = 11
			pLbl.TextColor3 = unlocked and Color3.fromRGB(58, 49, 36) or Color3.fromRGB(89, 79, 64)
			pLbl.ZIndex = 14
			pLbl.Parent = pCard
			stripTextOutline(pLbl)
			local stLbl = Instance.new("TextLabel")
			stLbl.Size = UDim2.new(1, 0, 0, 18)
			stLbl.Position = UDim2.new(0, 0, 1, -22)
			stLbl.BackgroundTransparency = 1
			stLbl.Text = unlocked and "Ativo" or ("Bloq. Nv " .. tostring(pk[2]))
			stLbl.Font = Enum.Font.GothamBold
			stLbl.TextSize = 10
			stLbl.TextColor3 = unlocked and Color3.fromRGB(38, 102, 52) or Color3.fromRGB(107, 83, 40)
			stLbl.ZIndex = 14
			stLbl.Parent = pCard
			stripTextOutline(stLbl)
		end
	elseif lv < def.maxLv then
		restoreCutawayPlot()
		modalBg.BackgroundTransparency = 0.84
		modalTitle.TextXAlignment = Enum.TextXAlignment.Center
		local obBlock = getClientOnboardingBlockReason(plotId, "upgrade")
		local coreLock = getClientSellLockReason(def, st)
		modalTitle.Text = displayLabel .. " · Nv " .. tostring(lv) .. "/" .. tostring(def.maxLv) .. " (Est. " .. tostring(tier) .. "/5)"
		local costGold, costFood = getUpgradeCost(def, lv, st)
		local nextTier = getVisualTier(lv + 1)
		local wallNote = def.kind == "keep" and " (Muralha evolui junto!)" or ""
		local unlockNote = (def.kind == "keep" and lv + 1 == TERRENO_UNLOCK_LV) and " · Libera Terreno!" or ""
		local uTime = formatDurationCompact(getConstructionDurationSeconds(def.kind, lv + 1))

		if obBlock then
			clearLocalPreviewGhost()
			-- Match Web onboarding-blocked modal 1:1: warning strip + target button, centered drawn card, stat bar, muted CTA
			modal.Size = UDim2.new(0, 492, 0, 366)
			modal.Position = UDim2.new(0.5, -246, 0, 62)
			renderOnboardingBlockNotice(obBlock, 0)

			local pCard = Instance.new("Frame")
			pCard.Size = UDim2.new(0, 212, 0, 148)
			pCard.Position = UDim2.new(0.5, -106, 0, 54)
			pCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
			pCard.ZIndex = 13
			pCard.Parent = content
			addCorner(pCard, 9)
			addBorderStroke(pCard, Color3.fromRGB(61, 52, 40), 1.6, 0)
			makePreviewViewport(plotId .. ":t" .. tostring(tier), pCard, UDim2.new(0.5, -86, 0, 6), UDim2.new(0, 172, 0, 114), 14)
			local nLbl = Instance.new("TextLabel")
			nLbl.Size = UDim2.new(1, -10, 0, 22)
			nLbl.Position = UDim2.new(0, 5, 1, -25)
			nLbl.BackgroundTransparency = 1
			nLbl.Text = displayLabel .. " · Nv " .. tostring(lv + 1)
			nLbl.Font = Enum.Font.GothamBlack
			nLbl.TextSize = 11
			nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
			nLbl.ZIndex = 14
			nLbl.Parent = pCard
			stripTextOutline(nLbl)
			addSelectionBrackets(pCard, 16)

			local statBar = Instance.new("TextLabel")
			statBar.Size = UDim2.new(0.96, 0, 0, 28)
			statBar.Position = UDim2.new(0.02, 0, 0, 210)
			statBar.BackgroundColor3 = Color3.fromRGB(233, 225, 203)
			statBar.TextColor3 = Color3.fromRGB(58, 49, 36)
			statBar.Font = Enum.Font.GothamBold
			statBar.TextSize = 11
			statBar.Text = getClientProductionSummary(def, st, lv)
			statBar.BorderSizePixel = 0
			statBar.ZIndex = 13
			statBar.Parent = content
			addCorner(statBar, 7)
			addBorderStroke(statBar, Color3.fromRGB(168, 154, 118), 1.2, 0.2)
			stripTextOutline(statBar)

			local mutedCta = Instance.new("TextLabel")
			mutedCta.Size = UDim2.new(0.96, 0, 0, 56)
			mutedCta.Position = UDim2.new(0.02, 0, 0, 246)
			mutedCta.BackgroundColor3 = Color3.fromRGB(190, 198, 146)
			mutedCta.TextColor3 = Color3.fromRGB(255, 255, 255)
			mutedCta.Font = Enum.Font.GothamBlack
			mutedCta.TextSize = 12
			mutedCta.TextWrapped = true
			mutedCta.Text = "Evoluir para Nível " .. tostring(lv + 1) .. wallNote .. unlockNote .. "\\n" .. tostring(costGold) .. " Ouro · " .. tostring(costFood) .. " Comida · Tempo: " .. uTime .. " · " .. getBandLabelForTargetLevel(lv + 1)
			mutedCta.BorderSizePixel = 0
			mutedCta.ZIndex = 13
			mutedCta.Parent = content
			addCorner(mutedCta, 8)
			addBorderStroke(mutedCta, Color3.fromRGB(154, 162, 112), 1.4, 0.15)
			stripTextOutline(mutedCta)
		else
			if nextTier > tier then setLocalPreviewGhost(plotId .. ":t" .. tostring(nextTier)) else clearLocalPreviewGhost() end

			if nextTier > tier then
				local oldCard = Instance.new("Frame")
				oldCard.Size = UDim2.new(0.26, -2, 0, coreLock and 122 or 146)
				oldCard.Position = UDim2.new(0.02, 0, 0, 2)
				oldCard.BackgroundColor3 = Color3.fromRGB(164, 147, 96)
				oldCard.ZIndex = 13
				oldCard.Parent = content
				addCorner(oldCard, 8)
				makePreviewViewport(plotId .. ":t" .. tostring(tier), oldCard, UDim2.new(0.5, -46, 0, 4), UDim2.new(0, 92, 0, coreLock and 88 or 110), 14)
				local oLbl = Instance.new("TextLabel")
				oLbl.Size = UDim2.new(1, 0, 0, 18)
				oLbl.Position = UDim2.new(0, 0, 1, -22)
				oLbl.BackgroundTransparency = 1
				oLbl.Text = "Atual · Est. " .. tostring(tier)
				oLbl.Font = Enum.Font.GothamBold
				oLbl.TextSize = 10
				oLbl.TextColor3 = Color3.fromRGB(47, 39, 27)
				oLbl.ZIndex = 14
				oLbl.Parent = oldCard
				stripTextOutline(oLbl)

				local newCard = Instance.new("Frame")
				newCard.Size = UDim2.new(0.26, -2, 0, coreLock and 122 or 146)
				newCard.Position = UDim2.new(0.29, 0, 0, 2)
				newCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
				newCard.ZIndex = 13
				newCard.Parent = content
				addCorner(newCard, 8)
				addBorderStroke(newCard, Color3.fromRGB(61, 52, 40), 1.6, 0)
				makePreviewViewport(plotId .. ":t" .. tostring(nextTier), newCard, UDim2.new(0.5, -46, 0, 4), UDim2.new(0, 92, 0, coreLock and 88 or 110), 14)
				local nLbl = Instance.new("TextLabel")
				nLbl.Size = UDim2.new(1, 0, 0, 18)
				nLbl.Position = UDim2.new(0, 0, 1, -22)
				nLbl.BackgroundTransparency = 1
				nLbl.Text = "Novo · Est. " .. tostring(nextTier)
				nLbl.Font = Enum.Font.GothamBlack
				nLbl.TextSize = 10
				nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
				nLbl.ZIndex = 14
				nLbl.Parent = newCard
				stripTextOutline(nLbl)
				addSelectionBrackets(newCard, 16)

				makeCardBtn(
					"Evoluir p/ Nv " .. tostring(lv + 1) .. wallNote .. unlockNote .. "\\n" .. tostring(costGold) .. "O · " .. tostring(costFood) .. "C\\nTempo: " .. uTime,
					0.56, 0.42, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
					function() clearLocalPreviewGhost(); remotes.UpgradePlot:FireServer(plotId) end,
					2, coreLock and 122 or 146, true
				)
				if coreLock then
					renderSellLockedNotice(coreLock, 138)
				end
			else
				-- Exact Web stacked vertical layout: centered large drawn card + production bar + full-width olive CTA!
				modal.Size = UDim2.new(0, 492, 0, coreLock and 366 or 322)
				modal.Position = UDim2.new(0.5, -246, 0, 62)

				local pCard = Instance.new("Frame")
				pCard.Size = UDim2.new(0, 212, 0, 148)
				pCard.Position = UDim2.new(0.5, -106, 0, 2)
				pCard.BackgroundColor3 = Color3.fromRGB(251, 248, 239)
				pCard.ZIndex = 13
				pCard.Parent = content
				addCorner(pCard, 9)
				addBorderStroke(pCard, Color3.fromRGB(61, 52, 40), 1.6, 0)
				makePreviewViewport(plotId .. ":t" .. tostring(tier), pCard, UDim2.new(0.5, -86, 0, 6), UDim2.new(0, 172, 0, 114), 14)
				local nLbl = Instance.new("TextLabel")
				nLbl.Size = UDim2.new(1, -10, 0, 22)
				nLbl.Position = UDim2.new(0, 5, 1, -25)
				nLbl.BackgroundTransparency = 1
				nLbl.Text = displayLabel .. " · Nv " .. tostring(lv + 1)
				nLbl.Font = Enum.Font.GothamBlack
				nLbl.TextSize = 11
				nLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
				nLbl.ZIndex = 14
				nLbl.Parent = pCard
				stripTextOutline(nLbl)
				addSelectionBrackets(pCard, 16)

				local statBar = Instance.new("TextLabel")
				statBar.Size = UDim2.new(0.96, 0, 0, 28)
				statBar.Position = UDim2.new(0.02, 0, 0, 158)
				statBar.BackgroundColor3 = Color3.fromRGB(233, 225, 203)
				statBar.TextColor3 = Color3.fromRGB(58, 49, 36)
				statBar.Font = Enum.Font.GothamBold
				statBar.TextSize = 11
				statBar.Text = getClientProductionSummary(def, st, lv)
				statBar.BorderSizePixel = 0
				statBar.ZIndex = 13
				statBar.Parent = content
				addCorner(statBar, 7)
				addBorderStroke(statBar, Color3.fromRGB(168, 154, 118), 1.2, 0.2)
				stripTextOutline(statBar)

				makeCardBtn(
					"Evoluir para Nível " .. tostring(lv + 1) .. wallNote .. unlockNote .. "\\n" .. tostring(costGold) .. " Ouro · " .. tostring(costFood) .. " Comida · Tempo: " .. uTime .. " · " .. getBandLabelForTargetLevel(lv + 1),
					0.02, 0.96, Color3.fromRGB(110, 126, 52), Color3.fromRGB(255, 255, 255),
					function() clearLocalPreviewGhost(); remotes.UpgradePlot:FireServer(plotId) end,
					194, 58, true
				)
				if coreLock then
					renderSellLockedNotice(coreLock, 260)
				end
			end
		end
	else
		clearLocalPreviewGhost()
		local coreLock = getClientSellLockReason(def, st)
		modalTitle.Text = displayLabel .. " · Nv 25/25 (Est. 5/5)"
		makeCardBtn("Nível Máximo · Fechar", 0.2, 0.6, Color3.fromRGB(214, 201, 165), Color3.fromRGB(44, 35, 24), function() end, coreLock and 4 or 6, coreLock and 82 or 120)
		if coreLock then
			renderSellLockedNotice(coreLock, 96)
		end
	end
end

function openPlotModalLocal(plotId, sobATela, peloToque)
	if Tela.ocupada() and not sobATela then return end
	if visitingSnapshot ~= nil then
		showActionNotice("info", "Visitando " .. tostring(visitingSnapshot.name) .. " (somente leitura). Volte para sua base para construir.")
		return
	end
	if modalBg.Visible or (os.clock() - lastModalClosedAt) < 0.18 then return end
	if dragMovedPx > 6 then return end
	local def = PLOT_DEFS[plotId]
	local st = localPlotState[plotId]
	if not def or not st then return end
	visitNoticeMsg = ""
	isModalFocused = true
	if plotId == "centro" or def.kind == "keep" then
		currentZone = "base"
		showOuterUpgradePlotId = (not peloToque) and "janela" or nil
		if peloToque and (st.level or 0) > 0 and not st.construction then
			setCameraGoal(Vector3.new(def.x - 2, 40, def.z + 27), Vector3.new(def.x, 2, def.z + 5))
		else
			setCameraGoal(Vector3.new(-14, 34, 54), Vector3.new(0, 12.5, -6))
		end
	elseif def.zone == "globais" then
		currentZone = "globais"
		if def.kind == "leaderboard" then
			setCameraGoal(Vector3.new(def.x, 22, def.z + 38), Vector3.new(def.x, 10.5, def.z))
			remotes.RequestLeaderboard:FireServer(latestRankCategory, latestRankScope)
		elseif def.kind == "alliance" then
			setCameraGoal(Vector3.new(def.x + 12, 21, def.z + 42), Vector3.new(def.x + 6.5, 5.8, def.z))
			remotes.AllianceAction:FireServer("sync")
		end
	elseif plotId:sub(1, 7) == "terreno" then
		currentZone = "terreno"
		local dz = def.z > 135 and 38 or 34
		setCameraGoal(Vector3.new(def.x - 10, 29, def.z + dz), Vector3.new(def.x, 11, def.z - 6))
	elseif hasCutawayInterior(def.kind) and (st.level or 0) > 0 and showOuterUpgradePlotId ~= plotId then
		-- High overhead cutaway interior focus matching Web sceneSpec.ts so room sits cleanly above the docked modal
		currentZone = "base"
		local isBehindCastle = (def.z < -10 and math.abs(def.x) < 28)
		local flank = isBehindCastle and ((def.x >= 0 and 1 or -1) * 14) or -9
		-- A câmera gira junto com o prédio, para continuar olhando para a frente aberta dele
		local turn = CFrame.new(def.x, 0, def.z) * CFrame.Angles(0, def.yaw or 0, 0)
		if def.kind == "barracks" then
			-- O Quartel é maior: câmera mais alta e quase de frente, por cima da mureta
			setCameraGoal(turn * Vector3.new(-3, 36, 23), turn * Vector3.new(0, 1.5, 3))
		else
			setCameraGoal(
				turn * Vector3.new(flank, isBehindCastle and 40 or 32, 24),
				turn * Vector3.new(0, 1.5, 6.5)
			)
		end
	elseif def.kind == "tower" then
		currentZone = "base"
		setCameraGoal(Vector3.new(def.x - 14, 26, def.z + 36), Vector3.new(def.x, 11.5, def.z - 6))
	elseif def.z < -10 and math.abs(def.x) < 28 then
		currentZone = "base"
		local side = def.x > 0 and 1 or -1
		setCameraGoal(Vector3.new(def.x + side * 14, 42, def.z + 34), Vector3.new(def.x, 11.5, def.z - 6))
	elseif plotId == "serraria" then
		currentZone = "base"
		setCameraGoal(Vector3.new(def.x + 14, 34, def.z + 36), Vector3.new(def.x, 11.5, def.z - 6))
	else
		currentZone = "base"
		setCameraGoal(Vector3.new(def.x - 12, 28, def.z + 42), Vector3.new(def.x, 11.5, def.z - 6))
	end
	activePlotId = plotId
	activePlotDef = def
	local okModal, errModal = xpcall(function()
		renderPlotModal(plotId, st, def)
	end, debug.traceback)
	if not okModal then
		logError("renderPlotModal(" .. tostring(plotId) .. ")", errModal)
		showActionNotice("error", "Erro ao abrir painel de " .. tostring(def.label) .. ". Veja o Console (F9).")
		return
	end
	modalBg.Visible = true
end

-- Client-local ClickDetector hitboxes over ALL plots inside Workspace.LocalKingdom
for id, def in pairs(PLOT_DEFS) do
	local hit = Instance.new("Part")
	hit.Name = "Hit_" .. id
	hit.Size = def.kind == "tower" and Vector3.new(13, 14, 13) or (def.kind == "barracks" and Vector3.new(23, 21, 19) or Vector3.new(18, 14, 16))
	hit.CFrame = CFrame.new(def.x, def.kind == "barracks" and 10 or 7, def.z) * CFrame.Angles(0, def.yaw or 0, 0)
	hit.Anchored = true
	hit.CanCollide = false
	hit.CanTouch = false
	hit.CanQuery = true
	hit.CastShadow = false
	hit.Transparency = 1
	hit.Parent = localHitsFolder

	local cd = Instance.new("ClickDetector")
	cd.MaxActivationDistance = 500
	cd.Parent = hit
	cd.MouseClick:Connect(function()
		openPlotModalLocal(id, false, true)
	end)
end

local hasCompletedInitialLoad = false
remotes.SyncState.OnClientEvent:Connect(function(plots, troops, wallTier, maxBuilders)
	if not hasCompletedInitialLoad then
		logInfo("Primeiro SyncState recebido do servidor.")
		local okAttr1, errAttr1 = pcall(function()
			player:SetAttribute("KingshotLoadStatus", "Construindo Vila")
			player:SetAttribute("KingshotLoadProgress", 0.72)
		end)
		if not okAttr1 then
			logWarn("Falha ao atualizar loading (Construindo Vila): " .. tostring(errAttr1))
		end
	end
	if troops then latestTroops = troops end
	if type(maxBuilders) == "number" then
		localMaxBuilders = math.max(1, math.floor(maxBuilders))
	end
	if plots then
		ownPlotState = plots
		if plots.centro then ownKeepLv = plots.centro.level or 1 end
		if not visitingSnapshot then
			localPlotState = plots
			latestKeepLv = ownKeepLv
			PREFABS._tier = math.clamp(getVisualTier(ownKeepLv or 1), 1, 5)
			for id, st in pairs(plots) do
				local okPlot, errPlot = xpcall(function()
					rebuildLocalPlot(id, st)
					syncPlotScaffolding(id, PLOT_DEFS[id], st)
				end, debug.traceback)
				if not okPlot then
					logError("rebuildLocalPlot(" .. tostring(id) .. ")", errPlot)
				end
			end
		end
	end
	if wallTier then
		ownWallTier = wallTier
		if not visitingSnapshot then
			latestWallTier = wallTier
			local okWall, errWall = xpcall(function()
				rebuildCastleWall(ownKeepLv)
			end, debug.traceback)
			if not okWall then
				logError("rebuildCastleWall", errWall)
			end
		end
	end
	syncOnboardingIndicatorAndBanner()
	if not visitingSnapshot and modalBg.Visible and activePlotId and activePlotDef and plots and plots[activePlotId] then
		local okRerender, errRerender = xpcall(function()
			renderPlotModal(activePlotId, plots[activePlotId], activePlotDef)
		end, debug.traceback)
		if not okRerender then
			logError("SyncState.renderPlotModal(" .. tostring(activePlotId) .. ")", errRerender)
		end
	end
	if not hasCompletedInitialLoad then
		hasCompletedInitialLoad = true
		task.defer(function()
			local okAttr2, errAttr2 = pcall(function()
				player:SetAttribute("KingshotLoadStatus", "Carregando Cenário")
				player:SetAttribute("KingshotLoadProgress", 0.92)
			end)
			if not okAttr2 then
				logWarn("Falha ao atualizar loading (Cenário): " .. tostring(errAttr2))
			end
			task.wait(0.08)
			local okReady, errReady = pcall(function()
				player:SetAttribute("KingshotLoadProgress", 1)
				player:SetAttribute("KingshotLoadStatus", "Pronto!")
				player:SetAttribute("KingshotLoadReady", true)
			end)
			if not okReady then
				logError("KingshotLoadReady", errReady)
			else
				logInfo("Reino local pronto (KingshotLoadReady = true).")
			end
		end)
	end
end)

remotes.ActionNotice.OnClientEvent:Connect(function(kind, message)
	showActionNotice(kind, message)
end)

-- Warm parchment "Bem-vindo(a) de volta!" AFK return modal (zero extra top-level local registers)
do
	local afkOverlay = Instance.new("Frame")
	afkOverlay.Name = "AfkReturnOverlay"
	afkOverlay.Size = UDim2.fromScale(1, 1)
	afkOverlay.BackgroundColor3 = Color3.fromRGB(28, 22, 14)
	afkOverlay.BackgroundTransparency = 0.4
	afkOverlay.Visible = false
	afkOverlay.ZIndex = 40
	afkOverlay.Parent = gui

	local card = Instance.new("Frame")
	card.Size = UDim2.new(0, 408, 0, 344)
	card.Position = UDim2.new(0.5, -204, 0.5, -172)
	card.BackgroundColor3 = Color3.fromRGB(242, 237, 224)
	card.BorderSizePixel = 0
	card.ZIndex = 41
	card.Parent = afkOverlay
	addCorner(card, 12)
	addBorderStroke(card, Color3.fromRGB(61, 52, 40), 2.5, 0)

	local hdr = Instance.new("Frame")
	hdr.Size = UDim2.new(1, 0, 0, 40)
	hdr.BackgroundColor3 = Color3.fromRGB(180, 166, 136)
	hdr.BorderSizePixel = 0
	hdr.ZIndex = 42
	hdr.Parent = card
	addCorner(hdr, 12)

	local title = Instance.new("TextLabel")
	title.Size = UDim2.new(1, -56, 1, 0)
	title.Position = UDim2.new(0, 28, 0, 0)
	title.BackgroundTransparency = 1
	title.Text = "Bem-vindo(a) de volta!"
	title.TextColor3 = Color3.fromRGB(47, 39, 27)
	title.Font = Enum.Font.GothamBlack
	title.TextSize = 16
	title.ZIndex = 43
	title.Parent = hdr

	local closeX = Instance.new("TextButton")
	closeX.Size = UDim2.new(0, 26, 0, 26)
	closeX.Position = UDim2.new(1, -34, 0.5, -13)
	closeX.BackgroundColor3 = Color3.fromRGB(152, 138, 109)
	closeX.Text = "X"
	closeX.TextColor3 = Color3.new(1, 1, 1)
	closeX.Font = Enum.Font.GothamBlack
	closeX.TextSize = 12
	closeX.ZIndex = 44
	closeX.Parent = hdr
	addCorner(closeX, 6)

	local timeSec = Instance.new("Frame")
	timeSec.Size = UDim2.new(1, -24, 0, 68)
	timeSec.Position = UDim2.new(0, 12, 0, 50)
	timeSec.BackgroundColor3 = Color3.fromRGB(250, 247, 238)
	timeSec.ZIndex = 42
	timeSec.Parent = card
	addCorner(timeSec, 8)
	addBorderStroke(timeSec, Color3.fromRGB(199, 186, 160), 1.2, 0)

	local timeHdr = Instance.new("TextLabel")
	timeHdr.Size = UDim2.new(1, 0, 0, 20)
	timeHdr.BackgroundColor3 = Color3.fromRGB(223, 211, 184)
	timeHdr.Text = "Tempo Off-line"
	timeHdr.TextColor3 = Color3.fromRGB(58, 49, 36)
	timeHdr.Font = Enum.Font.GothamBlack
	timeHdr.TextSize = 11
	timeHdr.ZIndex = 43
	timeHdr.Parent = timeSec

	local barBg = Instance.new("Frame")
	barBg.Size = UDim2.new(1, -28, 0, 22)
	barBg.Position = UDim2.new(0, 14, 0, 26)
	barBg.BackgroundColor3 = Color3.fromRGB(125, 112, 92)
	barBg.ZIndex = 43
	barBg.Parent = timeSec
	addCorner(barBg, 11)

	local barFill = Instance.new("Frame")
	barFill.Size = UDim2.new(0.1, 0, 1, 0)
	barFill.BackgroundColor3 = Color3.fromRGB(141, 156, 72)
	barFill.BorderSizePixel = 0
	barFill.ZIndex = 44
	barFill.Parent = barBg
	addCorner(barFill, 11)

	local clockLbl = Instance.new("TextLabel")
	clockLbl.Size = UDim2.fromScale(1, 1)
	clockLbl.BackgroundTransparency = 1
	clockLbl.Text = "00:00:00"
	clockLbl.TextColor3 = Color3.new(1, 1, 1)
	clockLbl.Font = Enum.Font.GothamBlack
	clockLbl.TextSize = 12
	clockLbl.ZIndex = 45
	clockLbl.Parent = barBg

	local capLbl = Instance.new("TextLabel")
	capLbl.Size = UDim2.new(1, 0, 0, 16)
	capLbl.Position = UDim2.new(0, 0, 0, 50)
	capLbl.BackgroundTransparency = 1
	capLbl.Text = "Lucro máx. off-line: 12h"
	capLbl.TextColor3 = Color3.fromRGB(95, 82, 60)
	capLbl.Font = Enum.Font.GothamBold
	capLbl.TextSize = 10
	capLbl.ZIndex = 43
	capLbl.Parent = timeSec

	local lootSec = Instance.new("TextLabel")
	lootSec.Size = UDim2.new(1, -24, 0, 74)
	lootSec.Position = UDim2.new(0, 12, 0, 128)
	lootSec.BackgroundColor3 = Color3.fromRGB(239, 226, 191)
	lootSec.TextColor3 = Color3.fromRGB(71, 48, 8)
	lootSec.Font = Enum.Font.GothamBlack
	lootSec.TextSize = 13
	lootSec.TextWrapped = true
	lootSec.ZIndex = 42
	lootSec.Parent = card
	addCorner(lootSec, 8)
	addBorderStroke(lootSec, Color3.fromRGB(183, 137, 46), 1.5, 0)

	local sumLbl = Instance.new("TextLabel")
	sumLbl.Size = UDim2.new(1, -24, 0, 32)
	sumLbl.Position = UDim2.new(0, 12, 0, 210)
	sumLbl.BackgroundColor3 = Color3.fromRGB(250, 247, 238)
	sumLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
	sumLbl.Font = Enum.Font.GothamBlack
	sumLbl.TextSize = 11
	sumLbl.ZIndex = 42
	sumLbl.Parent = card
	addCorner(sumLbl, 7)
	addBorderStroke(sumLbl, Color3.fromRGB(199, 186, 160), 1.2, 0)

	local recLbl = Instance.new("TextLabel")
	recLbl.Size = UDim2.new(1, -24, 0, 38)
	recLbl.Position = UDim2.new(0, 12, 0, 248)
	recLbl.BackgroundColor3 = Color3.fromRGB(237, 242, 220)
	recLbl.TextColor3 = Color3.fromRGB(58, 49, 36)
	recLbl.Font = Enum.Font.GothamBold
	recLbl.TextSize = 10
	recLbl.TextWrapped = true
	recLbl.ZIndex = 42
	recLbl.Parent = card
	addCorner(recLbl, 7)
	addBorderStroke(recLbl, Color3.fromRGB(150, 171, 84), 1.2, 0)

	local okBtn = Instance.new("TextButton")
	okBtn.Size = UDim2.new(1, -24, 0, 42)
	okBtn.Position = UDim2.new(0, 12, 1, -50)
	okBtn.BackgroundColor3 = Color3.fromRGB(141, 156, 72)
	okBtn.Text = "Confirmar"
	okBtn.TextColor3 = Color3.new(1, 1, 1)
	okBtn.Font = Enum.Font.GothamBlack
	okBtn.TextSize = 15
	okBtn.ZIndex = 43
	okBtn.Parent = card
	addCorner(okBtn, 8)
	addBorderStroke(okBtn, Color3.fromRGB(79, 88, 39), 2, 0)

	local function hideAfk() afkOverlay.Visible = false end
	closeX.MouseButton1Click:Connect(hideAfk)
	okBtn.MouseButton1Click:Connect(hideAfk)

	local afkRemote = remotes:WaitForChild("AfkReturn", 10)
	if afkRemote then
		afkRemote.OnClientEvent:Connect(function(payload)
			if type(payload) ~= "table" then return end
			local el = math.max(0, tonumber(payload.elapsed) or 0)
			local mx = math.max(1, tonumber(payload.maxSeconds) or (12 * 3600))
			local hh = math.floor(el / 3600)
			local mm = math.floor((el % 3600) / 60)
			local ss = math.floor(el % 60)
			clockLbl.Text = string.format("%02d:%02d:%02d", hh, mm, ss)
			barFill.Size = UDim2.new(math.clamp(el / mx, 0.04, 1), 0, 1, 0)
			barFill.BackgroundColor3 = payload.capped and Color3.fromRGB(209, 148, 38) or Color3.fromRGB(141, 156, 72)
			capLbl.Text = payload.capped and "Lucro máx. off-line: 12h · Limite atingido" or "Lucro máx. off-line: 12h"
			lootSec.Text = string.format(
				"LUCRO OFF-LINE\\n+%d Ouro  ·  +%d Comida%s",
				math.floor(tonumber(payload.gold) or 0),
				math.floor(tonumber(payload.food) or 0),
				(tonumber(payload.completed) or 0) > 0 and ("\\n" .. tostring(payload.completed) .. " obra(s) concluída(s)") or ""
			)
			sumLbl.Text = string.format("Resumo  ·  Perdas: 0  ·  Obras: %d  ·  +%s Ouro/h", tonumber(payload.completed) or 0, formatCompactNum(payload.goldPerHour))
			recLbl.Text = payload.capped
				and "Dica: o limite de 12h foi atingido. Evolua seus prédios de recurso e volte antes desse prazo!"
				or "Dica: construa ou aprimore o Quartel de 2 andares para treinar lotes maiores e conquistar o Mundo."
			afkOverlay.Visible = true
		end)
	end
end

remotes.VisitKingdomData.OnClientEvent:Connect(function(res)
	local viagem = Tela.visita
	Tela.visita = nil
	local deBot = res and res.snapshot and res.snapshot.isBot
	if viagem and viagem.cancelada then
		viagem = nil
	end
	-- Base de bot só vem de um pedido feito no Mundo: resposta atrasada é ignorada
	if deBot and not viagem then return end
	local doMundo = viagem and res and res.snapshot and viagem.userId == res.snapshot.userId
	if not deBot and res and res.ok and not doMundo then viagem = nil end
	if not res or not res.ok or not res.snapshot then
		if viagem then
			viagem.falhou()
			Tela.revelar()
			return
		end
		if res and res.reason == "self" then
			visitNoticeMsg = "Você já está na sua própria base. Escolha outro jogador para visitar."
		else
			visitNoticeMsg = "Base ainda indisponível para visita. Tente outro jogador."
		end
		visitNoticeIsWarn = true
		if modalBg.Visible and activePlotDef and activePlotDef.kind == "leaderboard" then
			renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
		end
		return
	end
	visitNoticeMsg = ""
	visitNoticeIsWarn = false
	local snap = res.snapshot
	local modalDeOrigem = (not viagem and modalBg.Visible) and activePlotId or nil
	modalBg.Visible = false
	clearLocalPreviewGhost()
	modal.Size = UDim2.new(0, 492, 0, 266)
	modal.Position = UDim2.new(0.5, -246, 0, 72)
	activePlotId = nil
	activePlotDef = nil
	local function montarVisita()
		if viagem then
			-- A tela já está coberta: sai do Mundo por baixo dela
			viagem.sairDoMundo()
		end
		visitaDoMundo = viagem
		visitaDoModal = modalDeOrigem
		visitBackBtn.Text = viagem and "Voltar p/ Mundo" or "Voltar p/ base"
		visitingSnapshot = snap
		localPlotState = snap.plots or {}
		latestKeepLv = snap.keepLv or 1
		latestWallTier = math.max(1, getVisualTier(snap.wallLevel or latestKeepLv))
		-- Intentionally never touches Lighting.ClockTime: visitor always sees the global server lighting
		applyRenderedKingdom(localPlotState, latestKeepLv)
		visitLabel.Text = string.format(
			"Visitando: %s · Castelo %d · Muralha %d/5 · Somente leitura",
			tostring(snap.name or "Jogador"),
			latestKeepLv,
			latestWallTier
		)
		bar.Visible = false
		activeBuildsBtn.Visible = false
		onboardingStrip.Visible = false
		visitBanner.Visible = true
		snapCameraToZone("base")
	end
	if viagem then
		local ok, err = pcall(montarVisita)
		if not ok then logError("montarVisita", err) end
		Tela.revelar()
	else
		Tela.trocar("Visitando " .. tostring(snap.name) .. "...", montarVisita)
	end
end)

remotes.LeaderboardData.OnClientEvent:Connect(function(category, rows, _, scope, serverCount, isRefreshing)
	if type(serverCount) == "number" then
		latestServerPlayerCount = math.max(1, serverCount)
	end
	if category ~= "locked" then
		local cat = category or "poder"
		local sc = (scope == "local") and "local" or "global"
		local cacheKey = sc .. ":" .. cat
		rankCache[cacheKey] = { rows = rows or {}, at = os.clock() }
		-- Guard against out-of-order responses overwriting the currently selected tab
		if cat == latestRankCategory and sc == latestRankScope then
			latestRankRows = rows or {}
			rankLoading = isRefreshing == true
		else
			return
		end
	end
	if modalBg.Visible and activePlotDef and activePlotDef.kind == "leaderboard" then
		renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
	end
end)

remotes.AllianceState.OnClientEvent:Connect(function(snapshot, directory)
	latestAlliance = snapshot
	latestAllianceDir = directory or {}
	if modalBg.Visible and activePlotDef and activePlotDef.kind == "alliance" then
		renderPlotModal(activePlotId, localPlotState[activePlotId], activePlotDef)
	end
end)

-- Request initial private kingdom state immediately after listeners are wired
remotes.RequestSync:FireServer()

gui.DescendantAdded:Connect(stripTextOutline)
for _, d in ipairs(gui:GetDescendants()) do
	stripTextOutline(d)
end

activeBuildsBtn.MouseButton1Click:Connect(function()
	if activeBuildsTargetPlotId and not visitingSnapshot and not Tela.ocupada() then
		openPlotModalLocal(activeBuildsTargetPlotId)
	end
end)

onboardingFocusBtn.MouseButton1Click:Connect(function()
	if visitingSnapshot or Tela.ocupada() then return end
	local ob = getClientOnboardingState()
	if ob.active and ob.focusId then
		openPlotModalLocal(ob.focusId)
	end
end)

onOnboardingGoClick = function(targetId)
	if visitingSnapshot or Tela.ocupada() then return end
	if modalBg.Visible then
		modalBg.Visible = false
		lastModalClosedAt = 0
	end
	dragMovedPx = 0
	openPlotModalLocal(targetId)
end

-- Smooth 60 FPS construction progress bars via Heartbeat (text updates only when integer second changes)
local function getClientBuildDisplayName(plotId, c)
	local pDef = PLOT_DEFS[plotId]
	if not pDef then return tostring(plotId) end
	if c and c.pendingResourceKind and RESOURCE_STATS[c.pendingResourceKind] then
		return RESOURCE_STATS[c.pendingResourceKind].name
	end
	if c and c.pendingTowerType and TOWER_STATS[c.pendingTowerType] then
		return TOWER_STATS[c.pendingTowerType].name
	end
	return pDef.label
end

local lastStripText = ""
local lastModalText = ""
local lastHudTickAt = 0

RunService.Heartbeat:Connect(function()
	if not gui.Parent then return end
	local nowEpoch = getClientNowEpoch()
	local buildCount = 0
	local soonestPlotId = nil
	local soonestRem = 1e12
	local soonestProg = 0
	local soonestLabel = ""

	for plotId, entry in pairs(activeScaffolds) do
		local c = entry.c
		if c and entry.folder.Parent then
			local rem = math.max(0, (c.endsAt or 0) - nowEpoch)
			local tot = math.max(1, c.durationSeconds or ((c.endsAt or 0) - (c.startedAt or 0)))
			local prog = math.clamp((nowEpoch - (c.startedAt or 0)) / tot, 0, 1)
			if entry.barFill and entry.barFill.Parent then
				entry.barFill.Size = UDim2.new(prog, 0, 1, 0)
			end
			if entry.timerLbl and entry.timerLbl.Parent then
				local txt = rem <= 0 and "Concluindo..." or formatCountdownClock(rem)
				if entry.lastTimerTxt ~= txt then
					entry.lastTimerTxt = txt
					entry.timerLbl.Text = txt
				end
			end
			if not visitingSnapshot then
				buildCount += 1
				if rem < soonestRem then
					soonestRem = rem
					soonestProg = prog
					soonestPlotId = plotId
					soonestLabel = getClientBuildDisplayName(plotId, c)
				end
			end
		end
	end

	if buildCount > 0 and soonestPlotId and not visitingSnapshot then
		activeBuildsTargetPlotId = soonestPlotId
		activeBuildsBtn.Visible = true
		activeBuildsBarFill.Size = UDim2.new(soonestProg, 0, 1, 0)
		local timeStr = soonestRem <= 0 and "Concluindo..." or formatCountdownClock(soonestRem)
		local stripTxt = "  Obras " .. tostring(buildCount) .. "/" .. tostring(localMaxBuilders) .. " · " .. soonestLabel .. " · " .. timeStr
		if stripTxt ~= lastStripText then
			lastStripText = stripTxt
			activeBuildsBtn.Text = stripTxt
		end
	else
		activeBuildsTargetPlotId = nil
		activeBuildsBtn.Visible = false
		lastStripText = ""
	end

	if modalBg.Visible and activePlotId and localPlotState[activePlotId] and localPlotState[activePlotId].construction then
		local c = localPlotState[activePlotId].construction
		local rem = math.max(0, (c.endsAt or 0) - nowEpoch)
		local tot = math.max(1, c.durationSeconds or ((c.endsAt or 0) - (c.startedAt or 0)))
		local prog = math.clamp((nowEpoch - (c.startedAt or 0)) / tot, 0, 1)
		if activeModalProgressFill and activeModalProgressFill.Parent then
			activeModalProgressFill.Size = UDim2.new(prog, 0, 1, 0)
		end
		if activeModalCountdownLbl and activeModalCountdownLbl.Parent then
			local mTxt = rem <= 0 and "Concluindo obra..." or ("Tempo restante: " .. formatCountdownClock(rem))
			if mTxt ~= lastModalText then
				lastModalText = mTxt
				activeModalCountdownLbl.Text = mTxt
			end
		end
	else
		lastModalText = ""
	end

	local tClock = os.clock()
	if obCurrentPlotId ~= nil and #obParts > 0 then
		local pulse = 0.5 + 0.5 * math.sin(tClock * 4.6)
		local coreTransp = 0.62 - pulse * 0.54
		local haloTransp = 0.86 - pulse * 0.44
		local cornerTransp = 0.48 - pulse * 0.44
		for _, p in ipairs(obParts) do
			if p.Parent then p.Transparency = coreTransp end
		end
		for _, p in ipairs(obHaloParts) do
			if p.Parent then p.Transparency = haloTransp end
		end
		for _, p in ipairs(obCornerParts) do
			if p.Parent then p.Transparency = cornerTransp end
		end
	end
	if onboardingStrip.Visible then
		onboardingDot.BackgroundTransparency = 0.1 + 0.55 * (0.5 + 0.5 * math.sin(tClock * 5.0))
	end
	if #localPreviewGhostParts > 0 then
		local gWave = 0.08 * math.sin(tClock * 3.8)
		for _, item in ipairs(localPreviewGhostParts) do
			if item.part and item.part.Parent then
				item.part.Transparency = math.clamp(item.baseT + gWave, 0.25, 0.88)
			end
		end
	end
	if (tClock - lastHudTickAt) >= 0.25 then
		lastHudTickAt = tClock
		if visitingSnapshot ~= nil then
			return
		end
		local stats = player:FindFirstChild("leaderstats")
		if stats then
			local h = Lighting.ClockTime % 24
			local hh = math.floor(h)
			local mm = math.floor((h - hh) * 60)
			local popCap = computeClientPopCap()
			player:SetAttribute("PopulacaoReino", popCap)
			foodHudLbl.Text = formatCompactNum(stats.Comida.Value)
			popHudLbl.Text = tostring(popCap) .. "/" .. tostring(popCap)
			goldHudLbl.Text = formatCompactNum(stats.Ouro.Value)
			powerHudLbl.Text = formatGroupedNum(stats.Poder.Value)
			label.Text = string.format("Castelo %d · Muralha %d/5 · %02d:%02d", latestKeepLv, latestWallTier, hh, mm)
		end
	end
end)
`;
}
