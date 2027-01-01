/**
 * Nuvens do Mapa do Mundo no Roblox. As folhas saem das mesmas funções da web (`clouds.ts`),
 * escritas como tabelas no Luau; só o movimento é repetido aqui à mão (`worldCloudAt`).
 */
import {
  borderCloudSprites,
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

/** Bloco `Nuvens` do LocalScript do Mundo. Usa `ORIGIN`, já declarado no script. */
export function buildWorldCloudsLuau(mistStart: number): string {
  const border = borderCloudSprites(mistStart).map((s) => `\t${row(s, s.x, s.y, s.z)},`);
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
local BORDA = {
${border.join('\n')}
}
local SOLTAS = {
${drifting.join('\n')}
}
local bordas, soltas = {}, {}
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

function Nuvens.build(parent)
	for _, f in ipairs(BORDA) do
		local _, texture = folha(parent, f, ORIGIN + Vector3.new(f[1], f[2], f[3]), ${BORDER_CLOUDS.opacity})
		table.insert(bordas, { texture = texture, color = f[8] })
	end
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

local function vezes(a, b)
	return Color3.new(a.R * b.R, a.G * b.G, a.B * b.B)
end

-- Os bancos da borda seguem a cor da névoa e a da hora
local corDaBorda = nil
function Nuvens.paintBorder(nevoa)
	local cor = nevoa:Lerp(corDaHora(), 0.5)
	if cor == corDaBorda then return end
	corDaBorda = cor
	for _, b in ipairs(bordas) do
		b.texture.Color3 = vezes(b.color, cor)
	end
end

-- x, z e dist: para onde a câmera olha e a altura dela. O relógio é o do servidor, então
-- todos os jogadores veem as mesmas nuvens nos mesmos pontos.
function Nuvens.update(x, z, dist)
	local agora = Workspace:GetServerTimeNow()
	local ajustar = os.clock() - ultimoAjuste > 0.15
	if ajustar then ultimoAjuste = os.clock() end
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
