/**
 * Equipes no Roblox (coleta e ataque às bases Bot): o servidor decide tempos, forças e
 * cargas; o cliente só pede e desenha.
 * As regras vêm do módulo de dados do mundo (as mesmas de gathering.ts na web).
 * É um Script à parte: não mexe nas variáveis do servidor principal.
 */
export function buildGatherServerLuau(): string {
  return `-- Coleta e ataque no Mapa do Mundo (servidor)
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")
local HttpService = game:GetService("HttpService")
local Workspace = game:GetService("Workspace")

local DATA = require(ReplicatedStorage:WaitForChild("KingshotMundoDados"))
local RULES = DATA.coleta
local ATTACK = DATA.ataque
local remotes = ReplicatedStorage:WaitForChild("KingshotRemotes")
local notice = remotes:WaitForChild("ActionNotice")

local request = Instance.new("RemoteEvent")
request.Name = "ColetaPedido"
request.Parent = remotes

local places = {}
for _, place in ipairs(DATA.places) do
	places[place.id] = place
end

local states = {}
local lastRequest = {}

local function now()
	return Workspace:GetServerTimeNow()
end

local function store()
	local ok, result = pcall(function()
		return DataStoreService:GetDataStore("KingshotColeta_v1")
	end)
	if ok then return result end
	return nil
end

local function publish(player)
	local state = states[player.UserId]
	if state then
		player:SetAttribute("Coleta", HttpService:JSONEncode(state))
	end
end

local function save(userId)
	local state, data = states[userId], store()
	if not state or not data then return end
	local ok, err = pcall(function()
		data:SetAsync("u_" .. tostring(userId), state)
	end)
	if not ok then warn("[Kingshot][Coleta] não salvou: " .. tostring(err)) end
end

local function sanitize(saved)
	local state = { marches = {}, rest = {}, rivals = {} }
	if typeof(saved) ~= "table" then return state end
	for _, march in ipairs(typeof(saved.marches) == "table" and saved.marches or {}) do
		if typeof(march) == "table" and places[march.placeId] and tonumber(march.returnAt) and tonumber(march.amount)
			and tonumber(march.startedAt) and tonumber(march.arriveAt) and tonumber(march.leaveAt)
			and (RULES.porNivel[march.kind] or march.kind == "bot") and #state.marches < 3 then
			table.insert(state.marches, march)
		end
	end
	for id, untilTime in pairs(typeof(saved.rest) == "table" and saved.rest or {}) do
		if places[id] and tonumber(untilTime) and untilTime > now() then
			state.rest[id] = untilTime
		end
	end
	for id, untilTime in pairs(typeof(saved.rivals) == "table" and saved.rivals or {}) do
		if places[id] and tonumber(untilTime) and untilTime > now() then
			state.rivals[id] = untilTime
		end
	end
	return state
end

local function setup(player)
	task.spawn(function()
		local saved = nil
		local data = store()
		if data then
			local ok, result = pcall(function()
				return data:GetAsync("u_" .. tostring(player.UserId))
			end)
			if not ok then
				-- Sem o arquivo não há coleta nesta sessão: melhor que apagar o que está salvo
				warn("[Kingshot][Coleta] não carregou: " .. tostring(result))
				return
			end
			saved = result
		end
		if not player.Parent then return end
		states[player.UserId] = sanitize(saved)
		publish(player)
	end)
end

request.OnServerEvent:Connect(function(player, placeId)
	if typeof(placeId) ~= "string" then return end
	if os.clock() - (lastRequest[player.UserId] or 0) < 0.5 then return end
	lastRequest[player.UserId] = os.clock()
	local state = states[player.UserId]
	local place = places[placeId]
	if not state or not place then return end
	local isBot = place.kind == "bot"
	if not isBot and not RULES.porNivel[place.kind] then return end
	local level = math.clamp(player:GetAttribute("CasteloNivel") or 1, 1, #RULES.equipes)
	for _, march in ipairs(state.marches) do
		if march.placeId == placeId then return end
		if isBot and march.kind == "bot" then
			notice:FireClient(player, "warn", "Seu exército já está em um ataque.")
			return
		end
	end
	if #state.marches >= RULES.equipes[level] then
		notice:FireClient(player, "warn", "Todas as equipes estão fora. Espere uma voltar.")
		return
	end
	local time = now()
	if (state.rest[placeId] or 0) > time then
		notice:FireClient(player, "warn", isBot and "Esta base ainda está se recompondo." or "Este lugar ainda está se recuperando.")
		return
	end
	if isBot then
		local tag = player:GetAttribute("AliancaTag")
		if typeof(tag) == "string" and tag ~= "" and place.alianca == tag then
			notice:FireClient(player, "warn", "Este reino é da sua aliança. Não dá para atacar um aliado.")
			return
		end
		local power = player:GetAttribute("ForcaTropas") or 0
		local needed = ATTACK.forca[place.level]
		if power < needed then
			notice:FireClient(player, "warn", "Força insuficiente: " .. power .. " de " .. needed .. ". Treine mais tropas.")
			return
		end
	end
	local travel = math.floor(RULES.viagemBase + math.sqrt(place.x * place.x + place.z * place.z) / RULES.velocidade + 0.5)
	local arriveAt = time + travel
	local work = isBot and ATTACK.base + place.level * ATTACK.porNivelSegundos
		or RULES.base + place.level * RULES.porNivelSegundos
	local leaveAt = arriveAt + work
	table.insert(state.marches, {
		placeId = placeId,
		kind = place.kind,
		amount = isBot and ATTACK.ouro * place.level or RULES.porNivel[place.kind] * place.level,
		food = isBot and ATTACK.comida * place.level or nil,
		startedAt = time,
		arriveAt = arriveAt,
		leaveAt = leaveAt,
		returnAt = leaveAt + travel,
	})
	-- Quem você ataca fica inimigo até 24 h depois da batalha
	if isBot then state.rivals[placeId] = leaveAt + ATTACK.rival end
	publish(player)
	save(player.UserId)
end)

local function finish(player)
	local state = states[player.UserId]
	local stats = player:FindFirstChild("leaderstats")
	-- Só entrega depois que o servidor principal carregou o ouro e a comida salvos
	if not state or not stats or not player:GetAttribute("DadosCarregados") then return end
	local time, changed = now(), false
	for i = #state.marches, 1, -1 do
		local march = state.marches[i]
		if march.returnAt <= time then
			local isBot = march.kind == "bot"
			local isFood = march.kind == "roca"
			local value = stats:FindFirstChild(isFood and "Comida" or "Ouro")
			local food = stats:FindFirstChild("Comida")
			if value and food then
				value.Value += march.amount
				if isBot then food.Value += tonumber(march.food) or 0 end
				table.remove(state.marches, i)
				local restUntil = march.returnAt + (isBot and ATTACK.descanso or RULES.descanso)
				if restUntil > time then state.rest[march.placeId] = restUntil end
				changed = true
				local message = isBot
					and ("Vitória! Saque: +" .. march.amount .. " Ouro e +" .. (tonumber(march.food) or 0) .. " Comida.")
					or ("Equipe de volta: +" .. march.amount .. (isFood and " Comida." or " Ouro."))
				notice:FireClient(player, "info", message)
			end
		end
	end
	for _, list in ipairs({ state.rest, state.rivals }) do
		for id, untilTime in pairs(list) do
			if untilTime <= time then
				list[id] = nil
				changed = true
			end
		end
	end
	if changed then
		publish(player)
		save(player.UserId)
	end
end

Players.PlayerAdded:Connect(setup)
for _, player in ipairs(Players:GetPlayers()) do
	setup(player)
end

Players.PlayerRemoving:Connect(function(player)
	save(player.UserId)
	states[player.UserId] = nil
	lastRequest[player.UserId] = nil
end)

game:BindToClose(function()
	for userId in pairs(states) do
		save(userId)
	end
end)

while true do
	task.wait(1)
	for _, player in ipairs(Players:GetPlayers()) do
		local ok, err = pcall(finish, player)
		if not ok then warn("[Kingshot][Coleta] " .. tostring(err)) end
	end
end
`;
}
