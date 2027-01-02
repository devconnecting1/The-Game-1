/**
 * Nuvens do Mapa do Mundo no Roblox. As folhas saem das mesmas funções da web (`clouds.ts`),
 * escritas como tabelas no Luau; o movimento (`worldCloudAt`) e o lugar dos bancos da borda
 * (`borderBankAt`) são repetidos aqui à mão.
 */
import {
  borderBankSprites,
  BORDER_CLOUDS,
  CLOUD_SHADOW,
  CLOUD_SHADOW_ALPHA,
  CLOUD_SHADOW_OFFSET,
  cumulusSprites,
  ROBLOX_CLOUD_TEXTURE,
  WORLD_CLOUDS,
  WORLD_CLOUDS_TOUCH,
  worldCloudBase,
  type CloudSprite,
} from './clouds';
import type { RGB } from './sceneTypes';

const n = (v: number) => String(Math.round(v * 100) / 100);
const color = (c: RGB) => `Color3.fromRGB(${c.map((v) => Math.round(v * 255)).join(',')})`;
/** {x, y, z, largura, fundo, giro, opacidade, cor} */
const row = (s: CloudSprite, x: number, y: number, z: number) =>
  `{${[x, y, z, s.w, s.d, s.yaw, s.alpha].map(n).join(',')},${color(s.color)}}`;

/** Bloco `Nuvens` do LocalScript do Mundo. Usa `ORIGIN` e `DATA`, já declarados no script. */
export function buildWorldCloudsLuau(): string {
  const bank = borderBankSprites().map((s) => `\t${row(s, s.dx, s.dy, s.dz)},`);
  const b = BORDER_CLOUDS;
  const drifting = Array.from({ length: WORLD_CLOUDS.count }, (_, i) => {
    const puffs = cumulusSprites(i + 11, WORLD_CLOUDS.width, WORLD_CLOUDS.depth);
    const [bx, bz] = worldCloudBase(i);
    const rows = puffs.map((s) => row(s, s.dx, WORLD_CLOUDS.height + s.dy, s.dz));
    return `\t{x=${n(bx)}, z=${n(bz)}, folhas={${rows.join(',')}}},`;
  });
  const c = WORLD_CLOUDS;
  return `-- Nuvens: placas invisíveis com textura macia (as mesmas folhas da web)
local Nuvens = {}
do
local TEXTURA = "${ROBLOX_CLOUD_TEXTURE}"
local BANCO = {
${bank.join('\n')}
}
local SOLTAS = {
${drifting.join('\n')}
}
local bancos, livres, soltas = {}, {}, {}
local pastaBorda = nil
local corDaBorda = Color3.new(1, 1, 1)
local ultimoAjuste = 0

local function folha(parent, f, posicao, opacidade)
	local part = Instance.new("Part")
	part.Anchored = true
	part.CanCollide = false
	part.CanTouch = false
	part.CanQuery = false
	part.CastShadow = false
	part.Size = Vector3.new(f[4], 0.2, f[5])
	part.CFrame = CFrame.new(posicao) * CFrame.Angles(0, f[6], 0)
	part.Transparency = 1
	local texture = Instance.new("Texture")
	texture.Texture = TEXTURA
	texture.Face = Enum.NormalId.Top
	texture.StudsPerTileU = f[4]
	texture.StudsPerTileV = f[5]
	texture.Color3 = f[8]
	texture.Transparency = 1 - f[7] * opacidade
	texture.Parent = part
	part.Parent = parent
	return part, texture
end

local function vezes(a, b)
	return Color3.new(a.R * b.R, a.G * b.G, a.B * b.B)
end

local function sorteio(k, n)
	local v = math.sin(k * 12.9898 + n * 78.233) * 43758.5453
	return v - math.floor(v)
end

-- Põe as folhas de um banco (novo ou reaproveitado) no lugar dele, como borderBankAt
local function montarBanco(i, lado, borda, vaos)
	local k = i * 4 + lado
	local ao = -borda + (2 * borda * i) / vaos
	local e = borda + (sorteio(k, 1) - 0.5) * ${b.jitter} + (i % 2) * ${b.stagger}
	local virado = lado > 2
	local bx = virado and (lado == 3 and -e or e) or ao
	local bz = virado and ao or (lado == 1 and -e or e)
	local by = ${b.height} + sorteio(k, 2) * ${b.heightJitter}
	local escala = 0.7 + sorteio(k, 3) * 0.75
	local banco = table.remove(livres) or {}
	for n, f in ipairs(BANCO) do
		local medidas = { f[1], f[2], f[3], f[4] * escala, f[5] * escala, f[6] + (virado and math.pi / 2 or 0), f[7], f[8] }
		local posicao = ORIGIN + Vector3.new(
			bx + (virado and f[3] or f[1]) * escala, by + f[2], bz + (virado and f[1] or f[3]) * escala)
		local peca = banco[n]
		if peca then
			peca.part.Size = Vector3.new(medidas[4], 0.2, medidas[5])
			peca.part.CFrame = CFrame.new(posicao) * CFrame.Angles(0, medidas[6], 0)
			peca.texture.StudsPerTileU = medidas[4]
			peca.texture.StudsPerTileV = medidas[5]
			peca.part.Parent = pastaBorda
		else
			local part, texture = folha(pastaBorda, medidas, posicao, ${b.opacity})
			peca = { part = part, texture = texture }
			banco[n] = peca
		end
		peca.color = f[8]
		peca.texture.Color3 = vezes(f[8], corDaBorda)
	end
	return banco
end

-- Só existem os bancos perto de onde a câmera olha; os que ficam longe são reaproveitados
local function bancosPerto(x, z)
	local borda = DATA.mistStart + ${b.out}
	local vaos = math.floor(2 * borda / ${b.spacing})
	local passo = 2 * borda / vaos
	local quero = {}
	for lado = 1, 4 do
		local longe = lado == 1 and math.abs(z + borda) or lado == 2 and math.abs(z - borda)
			or lado == 3 and math.abs(x + borda) or math.abs(x - borda)
		if longe < 700 then
			local ao = lado <= 2 and x or z
			for i = math.max(0, math.floor((ao - 700 + borda) / passo)), math.min(vaos, math.ceil((ao + 700 + borda) / passo)) do
				quero[i * 4 + lado] = { i, lado }
			end
		end
	end
	for chave, banco in pairs(bancos) do
		if not quero[chave] then
			for _, peca in ipairs(banco) do
				peca.part.Parent = nil
			end
			table.insert(livres, banco)
			bancos[chave] = nil
		end
	end
	for chave, onde in pairs(quero) do
		if not bancos[chave] then
			bancos[chave] = montarBanco(onde[1], onde[2], borda, vaos)
		end
	end
end

function Nuvens.build(parent)
	pastaBorda = parent
	local toque = UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled
	local quantas = toque and ${WORLD_CLOUDS_TOUCH} or #SOLTAS
	for i = 1, quantas do
		local dados = SOLTAS[i]
		local nuvem = { x = dados.x, z = dados.z, folhas = {}, opacidade = -1 }
		local function junta(f, offset, peso)
			local part, texture = folha(parent, f, ORIGIN + offset, 0)
			table.insert(nuvem.folhas, {
				part = part, texture = texture, offset = offset, giro = CFrame.Angles(0, f[6], 0), peso = peso, cor = f[8],
			})
		end
		for _, f in ipairs(dados.folhas) do
			junta(f, Vector3.new(f[1], f[2], f[3]), f[7])
		end
		-- A sombra no chão é o que faz a nuvem parecer no alto
		local barriga = dados.folhas[1]
		junta({ 0, 0, 0, barriga[4], barriga[5], 0, 0, ${color(CLOUD_SHADOW)} },
			Vector3.new(${CLOUD_SHADOW_OFFSET.x}, 1.6, ${CLOUD_SHADOW_OFFSET.z}), ${CLOUD_SHADOW_ALPHA})
		table.insert(soltas, nuvem)
	end
end

local function rampa(a, b, v)
	local t = math.clamp((v - a) / (b - a), 0, 1)
	return t * t * (3 - 2 * t)
end

local function corDaHora()
	local h = Lighting.ClockTime
	if h >= 19.2 or h < 5.0 then return Color3.fromRGB(112, 132, 174) end
	if h >= 16.5 then return Color3.fromRGB(255, 200, 166) end
	if h < 7.2 then return Color3.fromRGB(246, 214, 192) end
	return Color3.fromRGB(248, 251, 255)
end

-- Os bancos da borda seguem a cor da névoa e a da hora
function Nuvens.paintBorder(nevoa)
	local cor = nevoa:Lerp(corDaHora(), 0.5)
	if cor == corDaBorda then return end
	corDaBorda = cor
	for _, banco in pairs(bancos) do
		for _, peca in ipairs(banco) do
			peca.texture.Color3 = vezes(peca.color, cor)
		end
	end
end

-- x, z e dist: para onde a câmera olha e a altura dela. O relógio é o do servidor, então
-- todos os jogadores veem as mesmas nuvens nos mesmos pontos.
function Nuvens.update(x, z, dist)
	local agora = Workspace:GetServerTimeNow()
	local ajustar = os.clock() - ultimoAjuste > 0.15
	if ajustar then
		ultimoAjuste = os.clock()
		bancosPerto(x, z)
	end
	local tom = ajustar and corDaHora() or nil
	local esquerda = x - ${c.windowX} / 2
	local topo = z + (${c.offsetZ}) - ${c.windowZ} / 2
	local parts, cframes = {}, {}
	for _, nuvem in ipairs(soltas) do
		local nx = esquerda + (nuvem.x + agora * ${c.speed} - esquerda) % ${c.windowX}
		local nz = topo + (nuvem.z - topo) % ${c.windowZ}
		local base = ORIGIN + Vector3.new(nx, 0, nz)
		for _, f in ipairs(nuvem.folhas) do
			table.insert(parts, f.part)
			table.insert(cframes, CFrame.new(base + f.offset) * f.giro)
		end
		if ajustar then
			local borda = math.min(
				rampa(0, ${c.edge}, math.min(nx - esquerda, esquerda + ${c.windowX} - nx)),
				rampa(0, ${c.edge}, math.min(nz - topo, topo + ${c.windowZ} - nz)))
			local limpo = ${c.clearMin} + (1 - ${c.clearMin}) * rampa(${c.clearNear}, ${c.clearFar}, math.sqrt((nx - x) ^ 2 + (nz - z) ^ 2))
			local zoom = ${c.zoomMin} + (1 - ${c.zoomMin}) * rampa(${c.zoomNear}, ${c.zoomFar}, dist)
			local opacidade = ${c.opacity} * borda * limpo * zoom
			for _, f in ipairs(nuvem.folhas) do
				f.texture.Transparency = 1 - f.peso * opacidade
				f.texture.Color3 = vezes(f.cor, tom)
			end
		end
	end
	Workspace:BulkMoveTo(parts, cframes, Enum.BulkMoveMode.FireCFrameChanged)
end
end
`;
}
