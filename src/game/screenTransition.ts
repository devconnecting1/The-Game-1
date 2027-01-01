/**
 * A tela do carregamento de entrada, usada como transição em toda troca de cena
 * (visitar uma base, ir ao Mundo e voltar). A web usa os tempos e o desenho daqui;
 * no Roblox o ModuleScript `KingshotTela` é gerado deste mesmo arquivo.
 */

export const SCREEN_TIMINGS = {
  /** Cobrir: curto, para a cena antiga sumir logo */
  enterMs: 180,
  /** Tempo mínimo totalmente coberta */
  minCoveredMs: 500,
  /** Revelar a cena nova */
  exitMs: 280,
  /** Se a cena nova nunca ficar pronta (ex.: servidor sem resposta), libera assim mesmo */
  maxCoveredMs: 8000,
} as const;

export const SCREEN_BACKGROUND = '#161616';
export const SCREEN_BAR_TRACK = '#242424';

/** Anel em pixel-art (11 x 11, blocos de 2 px), o mesmo do carregamento de entrada */
export const PIXEL_RING = [
  '00001111000',
  '00111111000',
  '01110000000',
  '11100000000',
  '11000000000',
  '11000000011',
  '11000000011',
  '11100000111',
  '01110001110',
  '00111111100',
  '00011111000',
] as const;

export type ScreenPhase = 'entering' | 'covered' | 'exiting' | 'done';

export interface ScreenFrame {
  phase: ScreenPhase;
  /** 0 = invisível, 1 = cobre tudo */
  opacity: number;
  /** Largura da barra de baixo, de 0 a 1 */
  progress: number;
  /** A partir daqui a cena pode ser trocada sem ninguém ver */
  shouldSwap: boolean;
}

/**
 * Quadro da transição.
 * @param elapsedMs tempo desde o começo
 * @param readyMs momento em que a cena nova ficou pronta; `null` enquanto não ficou
 */
export function getScreenFrame(elapsedMs: number, readyMs: number | null): ScreenFrame {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const { enterMs, minCoveredMs, exitMs, maxCoveredMs } = SCREEN_TIMINGS;

  if (t < enterMs) {
    return { phase: 'entering', opacity: t / enterMs, progress: 0.06, shouldSwap: false };
  }

  const ready = readyMs ?? (t >= enterMs + maxCoveredMs ? enterMs + maxCoveredMs : null);
  const exitStart = ready === null ? null : Math.max(enterMs + minCoveredMs, ready);

  if (exitStart === null || t < exitStart) {
    // Avança até 94% e espera ali, como no carregamento de entrada
    const progress = Math.min(0.94, 0.06 + ((t - enterMs) / minCoveredMs) * 0.88);
    return { phase: 'covered', opacity: 1, progress, shouldSwap: true };
  }

  if (t < exitStart + exitMs) {
    return { phase: 'exiting', opacity: 1 - (t - exitStart) / exitMs, progress: 1, shouldSwap: true };
  }

  return { phase: 'done', opacity: 0, progress: 1, shouldSwap: true };
}

/** ModuleScript `KingshotTela` (ReplicatedFirst) */
export function buildKingshotScreenLuau(): string {
  const { enterMs, minCoveredMs, exitMs, maxCoveredMs } = SCREEN_TIMINGS;
  const rgb = (hex: string) =>
    `Color3.fromRGB(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  const ring = PIXEL_RING.map((row) => `\t"${row}",`).join('\n');

  return `-- KingshotTela (ReplicatedFirst): a tela do carregamento de entrada, usada também em toda troca de cena
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")

local FADE_IN = ${enterMs / 1000}
local MIN_COVERED = ${minCoveredMs / 1000}
local FADE_OUT = ${exitMs / 1000}
local MAX_COVERED = ${maxCoveredMs / 1000}

local PIXEL_RING = {
${ring}
}

local Tela = {}

-- Monta o desenho da tela (fundo escuro, anel em pixel-art, texto e barra)
function Tela.montar(nome, ordem)
	local player = Players.LocalPlayer
	local tela = Instance.new("ScreenGui")
	tela.Name = nome
	tela.DisplayOrder = ordem
	tela.ResetOnSpawn = false
	tela.IgnoreGuiInset = true
	local okInset, errInset = pcall(function() tela.ScreenInsets = Enum.ScreenInsets.None end)
	if not okInset then
		warn("[Kingshot][Tela] ScreenInsets não aplicado: " .. tostring(errInset))
	end
	local okSafe, errSafe = pcall(function() tela.ClipToDeviceSafeArea = false end)
	if not okSafe then
		warn("[Kingshot][Tela] ClipToDeviceSafeArea não aplicado: " .. tostring(errSafe))
	end
	tela.Parent = player:WaitForChild("PlayerGui")

	local bg = Instance.new("Frame")
	bg.Name = "Backdrop"
	bg.Position = UDim2.new(0, 0, 0, 0)
	bg.Size = UDim2.new(1, 0, 1, 0)
	bg.BackgroundColor3 = ${rgb(SCREEN_BACKGROUND)}
	bg.BackgroundTransparency = 0
	bg.BorderSizePixel = 0
	bg.Active = true
	bg.ZIndex = 1
	bg.Parent = tela

	local statusRow = Instance.new("Frame")
	statusRow.Name = "StatusRow"
	statusRow.Size = UDim2.new(0, 420, 0, 28)
	statusRow.AnchorPoint = Vector2.new(0, 1)
	statusRow.Position = UDim2.new(0, 16, 1, -12)
	statusRow.BackgroundTransparency = 1
	statusRow.ZIndex = 2
	statusRow.Parent = bg

	local spinner = Instance.new("Frame")
	spinner.Name = "PixelSpinner"
	spinner.Size = UDim2.new(0, 22, 0, 22)
	spinner.AnchorPoint = Vector2.new(0.5, 0.5)
	spinner.Position = UDim2.new(0, 11, 0.5, 0)
	spinner.BackgroundTransparency = 1
	spinner.ZIndex = 3
	spinner.Parent = statusRow

	local pixels = {}
	for rowIdx, rowStr in ipairs(PIXEL_RING) do
		for colIdx = 1, #rowStr do
			if rowStr:sub(colIdx, colIdx) == "1" then
				local px = Instance.new("Frame")
				px.Size = UDim2.new(0, 2, 0, 2)
				px.Position = UDim2.new(0, (colIdx - 1) * 2, 0, (rowIdx - 1) * 2)
				px.BackgroundColor3 = Color3.fromRGB(245, 245, 245)
				px.BorderSizePixel = 0
				px.ZIndex = 4
				px.Parent = spinner
				table.insert(pixels, px)
			end
		end
	end

	local statusLbl = Instance.new("TextLabel")
	statusLbl.Name = "StatusText"
	statusLbl.Size = UDim2.new(1, -34, 1, 0)
	statusLbl.Position = UDim2.new(0, 32, 0, 0)
	statusLbl.BackgroundTransparency = 1
	statusLbl.TextColor3 = Color3.fromRGB(248, 248, 248)
	statusLbl.TextStrokeTransparency = 1
	statusLbl.Font = Enum.Font.GothamBlack
	statusLbl.TextSize = 15
	statusLbl.TextXAlignment = Enum.TextXAlignment.Left
	statusLbl.TextYAlignment = Enum.TextYAlignment.Center
	statusLbl.Text = ""
	statusLbl.ZIndex = 3
	statusLbl.Parent = statusRow

	local barTrack = Instance.new("Frame")
	barTrack.Name = "ProgressTrack"
	barTrack.Size = UDim2.new(1, 0, 0, 4)
	barTrack.AnchorPoint = Vector2.new(0, 1)
	barTrack.Position = UDim2.new(0, 0, 1, 0)
	barTrack.BackgroundColor3 = ${rgb(SCREEN_BAR_TRACK)}
	barTrack.BorderSizePixel = 0
	barTrack.ZIndex = 3
	barTrack.Parent = bg

	local barFill = Instance.new("Frame")
	barFill.Name = "ProgressFill"
	barFill.Size = UDim2.new(0.06, 0, 1, 0)
	barFill.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
	barFill.BorderSizePixel = 0
	barFill.ZIndex = 4
	barFill.Parent = barTrack

	local view = { gui = tela, status = statusLbl, fill = barFill }
	local spinAccum, spinAngle = 0, 0

	-- Giro retrô em passos (12 por volta)
	function view.girar(dt)
		spinAccum += dt
		if spinAccum >= 0.075 then
			spinAccum -= 0.075
			spinAngle = (spinAngle + 30) % 360
			spinner.Rotation = spinAngle
		end
	end

	function view.esmaecer(visivel, segundos)
		local alvo = visivel and 0 or 1
		local info = TweenInfo.new(segundos, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
		TweenService:Create(bg, info, { BackgroundTransparency = alvo }):Play()
		TweenService:Create(statusLbl, info, { TextTransparency = alvo }):Play()
		TweenService:Create(barTrack, info, { BackgroundTransparency = alvo }):Play()
		TweenService:Create(barFill, info, { BackgroundTransparency = alvo }):Play()
		for _, px in ipairs(pixels) do
			TweenService:Create(px, info, { BackgroundTransparency = alvo }):Play()
		end
	end

	return view
end

-- ---------------------------------------------------------------- Transição entre cenas
-- Os dois scripts do jogador (vila e Mundo) usam este mesmo módulo, então há uma tela só.

local view = nil
local ocupada = false
local revelando = false
local vez = 0
local coberturaEm = 0
local giro = nil
local barra = nil

-- Pedido de visita feito no Mundo e ainda sem resposta do servidor
Tela.visita = nil

function Tela.ocupada()
	return ocupada
end

function Tela.revelar()
	if not ocupada or revelando then return end
	revelando = true
	task.spawn(function()
		local falta = MIN_COVERED - (os.clock() - coberturaEm)
		if falta > 0 then task.wait(falta) end
		if barra then barra:Cancel() end
		view.fill.Size = UDim2.new(1, 0, 1, 0)
		-- Dois quadros para a cena nova aparecer montada
		RunService.RenderStepped:Wait()
		RunService.RenderStepped:Wait()
		view.esmaecer(false, FADE_OUT)
		task.wait(FADE_OUT)
		view.gui.Enabled = false
		if giro then giro:Disconnect() end
		ocupada = false
		revelando = false
	end)
end

-- Cobre a tela e só então chama quandoCobrir; quem chamou decide quando revelar
function Tela.cobrir(texto, quandoCobrir)
	if ocupada then return false end
	ocupada = true
	vez += 1
	local minha = vez
	if not view then
		view = Tela.montar("KingshotTransitionGui", 100)
		view.esmaecer(false, 0)
	end
	view.status.Text = texto
	view.fill.Size = UDim2.new(0.06, 0, 1, 0)
	view.gui.Enabled = true
	view.esmaecer(true, FADE_IN)
	barra = TweenService:Create(view.fill, TweenInfo.new(MIN_COVERED, Enum.EasingStyle.Quad), { Size = UDim2.new(0.94, 0, 1, 0) })
	barra:Play()
	giro = RunService.Heartbeat:Connect(view.girar)
	task.delay(FADE_IN + 0.03, function()
		coberturaEm = os.clock()
		local ok, err = pcall(quandoCobrir)
		if not ok then
			warn("[Kingshot][Tela] " .. tostring(err))
			Tela.revelar()
		end
	end)
	task.delay(MAX_COVERED, function()
		if not ocupada or vez ~= minha then return end
		warn("[Kingshot][Tela] Cena nova não ficou pronta, liberando a tela.")
		local visita = Tela.visita
		if visita then
			visita.cancelada = true
			pcall(visita.falhou)
		end
		Tela.revelar()
	end)
	return true
end

-- Troca simples: cobre, monta a cena por baixo e revela
function Tela.trocar(texto, montarCena)
	return Tela.cobrir(texto, function()
		montarCena()
		Tela.revelar()
	end)
end

return Tela
`;
}
