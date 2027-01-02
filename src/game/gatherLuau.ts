import { WORLD_PLAYERS } from './worldMapSpec';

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

-- Sorteio das bases deste servidor (a mesma regra de drawBases na web): um jogador e cinco
-- Bots em cada pedaço do mapa. O resultado vai para todos em "MundoBases".
do
	local sorteio = DATA.sorteio
	local rng = Random.new()
	local function embaralhar(lista)
		local copia = table.clone(lista)
		for i = #copia, 2, -1 do
			local j = rng:NextInteger(1, i)
			copia[i], copia[j] = copia[j], copia[i]
		end
		return copia
	end
	local saida = {}
	local function por(id, setor)
		local pontos = sorteio.pontos[setor]
		local k = rng:NextInteger(1, #pontos / 2)
		local x, z = pontos[2 * k - 1], pontos[2 * k]
		places[id].x, places[id].z = x, z
		table.insert(saida, string.format("%s=%d,%d", id, x, z))
	end
	local faixas = {}
	for t, faixa in ipairs(sorteio.faixas) do faixas[t] = embaralhar(faixa) end
	for g, grupo in ipairs(embaralhar(sorteio.grupos)) do
		local setores = embaralhar(grupo)
		por("vaga-" .. g, setores[1])
		for t, faixa in ipairs(faixas) do por(faixa[g], setores[t + 1]) end
	end
	Workspace:SetAttribute("MundoBases", table.concat(saida, ";"))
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

-- Vagas dos jogadores no Mundo, em ordem de ocupação (o lugar de cada uma é sorteado)
local SPOTS = { ${Array.from({ length: WORLD_PLAYERS }, (_, i) => `"vaga-${i + 1}"`).join(', ')} }

local function ownerOf(placeId, except)
	for _, other in ipairs(Players:GetPlayers()) do
		if other ~= except and other:GetAttribute("MundoLugar") == placeId then return other end
	end
	return nil
end

local function takeSpot(player, state)
	local spot = state.spot
	if not spot or ownerOf(spot, player) then
		spot = nil
		for _, id in ipairs(SPOTS) do
			if places[id] and not ownerOf(id, player) then
				spot = id
				break
			end
		end
	end
	if not spot then return end
	-- O primeiro lugar fica guardado; se estiver ocupado hoje, o guardado não muda
	state.spot = state.spot or spot
	player:SetAttribute("MundoLugar", spot)
end

local function sanitize(saved)
	local state = { marches = {}, rest = {}, rivals = {}, shield = 0 }
	if typeof(saved) ~= "table" then return state end
	state.shield = tonumber(saved.shield) or 0
	if places[saved.spot] and places[saved.spot].kind == "vaga" then state.spot = saved.spot end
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
		if (places[id] or string.sub(tostring(id), 1, 2) == "u:") and tonumber(untilTime) and untilTime > now() then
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
		local state = sanitize(saved)
		states[player.UserId] = state
		takeSpot(player, state)
		player:SetAttribute("EscudoAte", state.shield)
		publish(player)
		save(player.UserId)
	end)
end

request.OnServerEvent:Connect(function(player, placeId)
	if typeof(placeId) ~= "string" then return end
	if os.clock() - (lastRequest[player.UserId] or 0) < 0.5 then return end
	lastRequest[player.UserId] = os.clock()
	local state = states[player.UserId]
	local place = places[placeId]
	if not state or not place then return end
	-- O Mundo só abre a partir do Castelo 5: o servidor confere, não só o botão
	if (player:GetAttribute("CasteloNivel") or 1) < DATA.nivelMundo then
		notice:FireClient(player, "warn", "Evolua o Castelo até o Nv " .. DATA.nivelMundo .. " para abrir o Mundo.")
		return
	end
	-- Vaga com jogador é um alvo como uma base; vazia, não há o que fazer
	local alvo = place.kind == "vaga" and ownerOf(placeId, player) or nil
	if place.kind == "vaga" and not alvo then
		notice:FireClient(player, "warn", "Este lote está livre.")
		return
	end
	local isBot = place.kind == "bot" or alvo ~= nil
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
	-- Contra jogador, quem decide é o servidor
	local workLevel = place.level
	if isBot then
		local tag = player:GetAttribute("AliancaTag")
		local theirs = place.alianca
		if alvo then theirs = alvo:GetAttribute("AliancaTag") end
		if typeof(tag) == "string" and tag ~= "" and theirs == tag then
			notice:FireClient(player, "warn", "Este reino é da sua aliança. Não dá para atacar um aliado.")
			return
		end
		local power = player:GetAttribute("ForcaTropas") or 0
		local needed = ATTACK.forca[place.level]
		if alvo then
			workLevel = math.clamp(alvo:GetAttribute("CasteloNivel") or 1, 1, #ATTACK.forca)
			if workLevel < ATTACK.iniciante then
				notice:FireClient(player, "warn", "Este jogador ainda é iniciante e está protegido.")
				return
			end
			if (alvo:GetAttribute("EscudoAte") or 0) > time then
				notice:FireClient(player, "warn", "Este reino está com o escudo levantado.")
				return
			end
			needed = math.max(ATTACK.forca[workLevel], alvo:GetAttribute("ForcaTropas") or 0)
		end
		if power < needed then
			notice:FireClient(player, "warn", "Força insuficiente: " .. power .. " de " .. needed .. ". Treine mais tropas.")
			return
		end
	end
	-- A viagem conta a partir da vaga de quem saiu
	local home = places[player:GetAttribute("MundoLugar") or ""]
	local dx, dz = place.x - (home and home.x or 0), place.z - (home and home.z or 0)
	local travel = math.floor(RULES.viagemBase + math.sqrt(dx * dx + dz * dz) / RULES.velocidade + 0.5)
	local arriveAt = time + travel
	local work = isBot and ATTACK.base + workLevel * ATTACK.porNivelSegundos
		or RULES.base + place.level * RULES.porNivelSegundos
	local leaveAt = arriveAt + work
	table.insert(state.marches, {
		placeId = placeId,
		kind = isBot and "bot" or place.kind,
		-- Contra jogador, o saque só é conhecido na hora da batalha
		alvo = alvo and alvo.UserId or nil,
		amount = alvo and 0 or (isBot and ATTACK.ouro * place.level or RULES.porNivel[place.kind] * place.level),
		food = alvo and 0 or (isBot and ATTACK.comida * place.level or nil),
		startedAt = time,
		arriveAt = arriveAt,
		leaveAt = leaveAt,
		returnAt = leaveAt + travel,
	})
	-- Quem você ataca fica inimigo até 24 h depois da batalha
	if isBot then
		state.rivals[alvo and ("u:" .. tostring(alvo.UserId)) or placeId] = leaveAt + ATTACK.rival
		if alvo then
			notice:FireClient(alvo, "warn", player.DisplayName .. " mandou um exército contra o seu reino.")
		end
	end
	publish(player)
	save(player.UserId)
end)

-- Batalha contra jogador: o servidor confere na hora e tira o saque do dono
local function battle(player, march, time)
	march.resolved = true
	local alvo = Players:GetPlayerByUserId(march.alvo)
	local theirs = alvo and states[alvo.UserId]
	local stats = alvo and alvo:FindFirstChild("leaderstats")
	-- Quem saiu do jogo, ou já voltou para casa antes de a batalha ser resolvida, não perde nada
	if not theirs or not stats or not alvo:GetAttribute("DadosCarregados") or time > march.returnAt then return end
	local level = math.clamp(alvo:GetAttribute("CasteloNivel") or 1, 1, #ATTACK.forca)
	local tag = player:GetAttribute("AliancaTag")
	if typeof(tag) == "string" and tag ~= "" and alvo:GetAttribute("AliancaTag") == tag then return end
	if theirs.shield > time then return end
	theirs.rivals["u:" .. tostring(player.UserId)] = time + ATTACK.rival
	local defense = math.max(ATTACK.forca[level], alvo:GetAttribute("ForcaTropas") or 0)
	if (player:GetAttribute("ForcaTropas") or 0) < defense then
		notice:FireClient(alvo, "info", "Seu reino resistiu ao ataque de " .. player.DisplayName .. ".")
	else
		local gold, food = stats:FindFirstChild("Ouro"), stats:FindFirstChild("Comida")
		if gold and food then
			march.amount = math.min(ATTACK.ouro * level, math.floor(gold.Value * ATTACK.fatia))
			march.food = math.min(ATTACK.comida * level, math.floor(food.Value * ATTACK.fatia))
			gold.Value -= march.amount
			food.Value -= march.food
			theirs.shield = time + ATTACK.escudo
			alvo:SetAttribute("EscudoAte", theirs.shield)
			notice:FireClient(alvo, "warn", player.DisplayName .. " saqueou " .. march.amount .. " Ouro e " .. march.food
				.. " Comida. Seu reino fica protegido por 8 horas.")
		end
	end
	publish(alvo)
	save(alvo.UserId)
end

local function finish(player)
	local state = states[player.UserId]
	local stats = player:FindFirstChild("leaderstats")
	-- Só entrega depois que o servidor principal carregou o ouro e a comida salvos
	if not state or not stats or not player:GetAttribute("DadosCarregados") then return end
	local time, changed = now(), false
	for _, march in ipairs(state.marches) do
		if march.alvo and not march.resolved and time >= march.leaveAt then
			battle(player, march, time)
			changed = true
		end
	end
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
				local message = march.alvo and march.amount == 0 and (tonumber(march.food) or 0) == 0
					and "Seu exército voltou sem saque."
					or isBot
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
