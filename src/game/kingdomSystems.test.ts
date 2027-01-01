import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FURNITURE_PART_MATCHERS,
  getFurniturePreviewParts,
} from './buildingPreviewRenderer';
import { DEFAULT_MAX_BUILDERS, GAMEPASS_MAX_BUILDERS } from './constructionTimers';
import {
  applyAutomaticIncome,
  applyOfflineAfkProgress,
  cancelPlotConstruction,
  completeFinishedConstructions,
  computeResourceRatesPerMinute,
  createAlliance,
  createInitialKingdomState,
  deserializeKingdomSave,
  getActiveConstructionCount,
  getActiveConstructionsList,
  getMandatoryResourceOnboarding,
  getMaxBuilders,
  getOnboardingBlockReason,
  getPlotSellLockReason,
  MAX_AFK_SECONDS,
  PLOT_DEFINITIONS,
  REQUIRED_BASE_RESOURCE_PLOTS,
  sellPlot,
  serializeKingdomSave,
  startPlotBuild,
  startPlotUpgrade,
  type KingdomState,
} from './kingdomState';
import { buildGatherServerLuau } from './gatherLuau';
import { buildWorldClientLuau } from './worldLuau';
import { clearDebugLogs, debugError, debugInfo, debugWarn, getDebugLogs } from './debugLog';
import { buildKingshotRbxlx } from './rbxlxBuilder';
import {
  buildKingshotClientLuau,
  buildKingshotLoadingScreenLuau,
  buildKingshotServerLuau,
} from './kingshotLuau';
import { buildKingshotScreenLuau } from './screenTransition';

test('Single-builder limit blocks concurrent builds with warning and supports future 2-builder Gamepass', () => {
  const t0 = 1_750_000_000_000;
  const starterBase = createInitialKingdomState('starter');
  // Post-onboarding state (all 3 Base resource buildings already built) so this test isolates builder limits
  const postOnboardingPlots = {
    ...starterBase.plots,
    moinho: { level: 1 },
    serraria: { level: 1 },
    fundicao: { level: 1 },
  };
  let state: KingdomState = { ...starterBase, gold: 5000, food: 5000, plots: postOnboardingPlots };

  // Default is strictly 1 builder
  assert.equal(getMaxBuilders(state), DEFAULT_MAX_BUILDERS);
  assert.equal(getMaxBuilders(state), 1);
  assert.equal(getActiveConstructionCount(state), 0);

  // Start first build (casa3)
  const first = startPlotBuild(state, 'casa3', undefined, undefined, t0);
  assert.equal(first.ok, true);
  state = first.state;
  assert.equal(getActiveConstructionCount(state), 1);
  assert.equal(getActiveConstructionsList(state)[0].plotId, 'casa3');

  // Second build on a different plot must fail with a clear busy warning
  const secondBuild = startPlotBuild(state, 'salao', undefined, undefined, t0 + 1000);
  assert.equal(secondBuild.ok, false);
  assert.match(secondBuild.message, /Construtor ocupado \(1\/1\)/);
  assert.match(secondBuild.message, /Abrigo 3/);
  assert.equal(getActiveConstructionCount(secondBuild.state), 1);

  // Second upgrade on an existing plot must also fail while builder is busy
  const secondUpgrade = startPlotUpgrade(state, 'cozinha', t0 + 1000);
  assert.equal(secondUpgrade.ok, false);
  assert.match(secondUpgrade.message, /Construtor ocupado \(1\/1\)/);
  assert.equal(getActiveConstructionCount(secondUpgrade.state), 1);

  // Cancelling frees the single builder immediately and refunds 100%
  const cancelled = cancelPlotConstruction(state, 'casa3');
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state.gold, 5000);
  assert.equal(cancelled.state.food, 5000);
  assert.equal(getActiveConstructionCount(cancelled.state), 0);

  const afterCancel = startPlotBuild(cancelled.state, 'salao', undefined, undefined, t0 + 2000);
  assert.equal(afterCancel.ok, true);
  assert.equal(getActiveConstructionCount(afterCancel.state), 1);

  // Future Gamepass unlocks 2 concurrent builders, and blocks a 3rd
  let gamepassState: KingdomState = {
    ...starterBase,
    gold: 5000,
    food: 5000,
    plots: postOnboardingPlots,
    maxBuilders: GAMEPASS_MAX_BUILDERS,
  };
  assert.equal(getMaxBuilders(gamepassState), 2);
  const gp1 = startPlotBuild(gamepassState, 'casa3', undefined, undefined, t0);
  assert.equal(gp1.ok, true);
  gamepassState = gp1.state;
  const gp2 = startPlotUpgrade(gamepassState, 'cozinha', t0 + 500);
  assert.equal(gp2.ok, true);
  gamepassState = gp2.state;
  assert.equal(getActiveConstructionCount(gamepassState), 2);
  const gp3 = startPlotBuild(gamepassState, 'salao', undefined, undefined, t0 + 1000);
  assert.equal(gp3.ok, false);
  assert.match(gp3.message, /Construtor ocupado \(2\/2\)/);
});

test('Automatic passive income uses fractional carry and yields zero without built resource buildings', () => {
  // Strip all built plots so nothing produces resources
  const emptyPlots = Object.fromEntries(PLOT_DEFINITIONS.map((d) => [d.id, { level: 0 }]));
  const barrenState = {
    ...createInitialKingdomState('starter'),
    gold: 100,
    food: 50,
    plots: emptyPlots,
  };
  assert.deepEqual(computeResourceRatesPerMinute(barrenState), { foodPerMin: 0, goldPerMin: 0 });
  const barrenInc = applyAutomaticIncome(barrenState, 3600);
  assert.equal(barrenInc.goldEarned, 0);
  assert.equal(barrenInc.foodEarned, 0);
  assert.equal(barrenInc.state.gold, 100);
  assert.equal(barrenInc.state.food, 50);

  // Starter kingdom has Keep (12F/45G), Kitchen (38F/10G), Casa1 (0F/18G), Casa2 (0F/18G) -> 50F/91G per min
  const starter = createInitialKingdomState('starter');
  const rates = computeResourceRatesPerMinute(starter);
  assert.equal(rates.foodPerMin, 50);
  assert.equal(rates.goldPerMin, 91);

  // Accumulate 60 ticks of 1s and ensure exact match with 1 minute rate (zero rounding loss)
  let ticked = starter;
  let totalGold = 0;
  let totalFood = 0;
  for (let i = 0; i < 60; i++) {
    const res = applyAutomaticIncome(ticked, 1);
    totalGold += res.goldEarned;
    totalFood += res.foodEarned;
    ticked = res.state;
  }
  assert.equal(totalGold, 91);
  assert.equal(totalFood, 50);
  assert.equal(ticked.gold, starter.gold + 91);
  assert.equal(ticked.food, starter.food + 50);
});

test('Offline AFK progression caps cleanly at 12 hours and completes expired builds', () => {
  assert.equal(MAX_AFK_SECONDS, 12 * 3600);
  const t0 = 1_750_000_000_000;
  let state = { ...createInitialKingdomState('starter'), gold: 1000, food: 500 };

  // Start building moinho (7s) and go offline for 18 hours
  const started = startPlotBuild(state, 'moinho', undefined, undefined, t0);
  assert.equal(started.ok, true);
  state = started.state;

  const eighteenHoursLater = t0 + 18 * 3600 * 1000;
  const report = applyOfflineAfkProgress(state, t0, eighteenHoursLater);

  // Must cap at 12h exactly and flag wasCapped
  assert.equal(report.wasCapped, true);
  assert.equal(report.cappedSeconds, 12 * 3600);
  assert.deepEqual(report.completedPlots, ['moinho']);
  assert.equal(report.state.plots.moinho.level, 1);
  assert.equal(report.state.plots.moinho.construction, undefined);

  // Income is computed after completion over the 12h capped window (720 minutes)
  const expectedRates = computeResourceRatesPerMinute(report.state);
  assert.equal(report.goldEarned, Math.floor(expectedRates.goldPerMin * 720));
  assert.equal(report.foodEarned, Math.floor(expectedRates.foodPerMin * 720));
  assert.equal(report.state.gold, started.state.gold + report.goldEarned);
  assert.equal(report.state.food, started.state.food + report.foodEarned);

  // Short AFK (2 minutes) must not be capped
  const shortReport = applyOfflineAfkProgress(
    createInitialKingdomState('starter'),
    t0,
    t0 + 120 * 1000
  );
  assert.equal(shortReport.wasCapped, false);
  assert.equal(shortReport.cappedSeconds, 120);
  assert.equal(shortReport.goldEarned, 91 * 2);
  assert.equal(shortReport.foodEarned, 50 * 2);
});

test('Save serialization/deserialization round-trips full state and resists malformed input', () => {
  const t0 = 1_750_000_000_000;
  let state = createInitialKingdomState('expanded');
  const al = createAlliance(state, 'Ordem Real', 'REAL');
  assert.equal(al.ok, true);
  state = {
    ...al.state,
    maxBuilders: 2,
    incomeCarryGold: 0.75,
    incomeCarryFood: 0.4,
  };
  const started = startPlotUpgrade(state, 'centro', t0);
  assert.equal(started.ok, true);
  state = started.state;

  const saved = serializeKingdomSave(state, t0 + 5000);
  const loaded = deserializeKingdomSave(JSON.parse(JSON.stringify(saved)));
  assert.ok(loaded);
  assert.equal(loaded.version, 1);
  assert.equal(loaded.savedAt, t0 + 5000);
  assert.equal(loaded.state.gold, Math.floor(state.gold));
  assert.equal(loaded.state.food, Math.floor(state.food));
  assert.equal(loaded.state.maxBuilders, 2);
  assert.equal(loaded.state.incomeCarryGold, 0.75);
  assert.equal(loaded.state.incomeCarryFood, 0.4);
  assert.equal(loaded.state.alliance?.name, 'Ordem Real');
  assert.equal(loaded.state.alliance?.tag, 'REAL');
  assert.equal(loaded.state.plots.centro.construction?.targetLevel, 23);

  // Confirm malformed payloads fail safely without throwing
  assert.equal(deserializeKingdomSave(null), null);
  assert.equal(deserializeKingdomSave({}), null);
  assert.equal(deserializeKingdomSave({ version: 2, savedAt: t0, state: { plots: {} } }), null);
  assert.equal(deserializeKingdomSave({ version: 1, savedAt: Number.NaN, state: { plots: {} } }), null);

  // Confirm completed constructions still promote wall cleanly when loaded later
  const fin = completeFinishedConstructions(
    loaded.state,
    loaded.state.plots.centro.construction!.endsAt + 1000
  );
  assert.deepEqual(fin.completed, ['centro']);
  assert.equal(fin.state.plots.centro.level, 23);
  assert.equal(fin.state.wallLevel, 23);
});

test('Roblox export includes instant cached Leaderboard, single-builder limit, 2-step confirms, auto-income/AFK 12h & Light Iron UI', () => {
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));

  // 1. Instant Leaderboard switching (non-blocking ranking save + server/client caches + stale-response guard)
  assert.ok(xml.includes('GLOBAL_RANK_CACHE_TTL = 45'));
  assert.ok(xml.includes('RANK_SAVE_COOLDOWN_SECONDS = 30'));
  assert.ok(xml.includes('savePlayerRankingsAsync'));
  assert.ok(xml.includes('globalRankCache'));
  assert.ok(xml.includes('refreshGlobalRankingAsync'));
  assert.ok(xml.includes('rankCache[cacheKey]'));
  assert.ok(xml.includes('Guard against out-of-order responses'));

  // 2. Single-builder enforcement prepared for future 2-builder Gamepass + warning toast
  assert.ok(xml.includes('DEFAULT_MAX_BUILDERS = 1'));
  assert.ok(xml.includes('GAMEPASS_MAX_BUILDERS = 2'));
  assert.ok(xml.includes('Construtor ocupado ('));
  assert.ok(xml.includes('Obras '));

  // 3. 2-step confirmations for sell, cancel construction, and leaving alliance
  assert.ok(xml.includes('confirmCancelWrap'));
  assert.ok(xml.includes('Confirmar cancelamento'));
  assert.ok(xml.includes('Tem certeza que deseja excluir '));
  assert.ok(xml.includes('leaveConfirmWrap'));
  assert.ok(xml.includes('Tem certeza que deseja sair da Aliança?'));
  assert.ok(xml.includes('Confirmar saída'));

  // 4. Automatic income (no Colher button), auto-save & 12h AFK
  assert.ok(xml.includes('MAX_AFK_SECONDS = 12 * 3600'));
  assert.ok(xml.includes('AUTOSAVE_INTERVAL_SECONDS = 60'));
  assert.ok(xml.includes('applyPassiveIncome'));
  assert.ok(xml.includes('applyLoadedSaveAndAfk'));
  assert.ok(xml.includes('CollectIncomeRE.OnServerEvent:Connect(function() end)'));
  assert.ok(!xml.includes('makeActionBtn(&quot;Colher&quot;'));
  assert.ok(!xml.includes('Text = &quot;Colher&quot;'));

  // 5. Kingshot reference parchment/umber palette, layered King portrait & live 3D preview helpers
  assert.ok(xml.includes('Color3.fromRGB(59, 49, 36)'));
  assert.ok(xml.includes('Color3.fromRGB(242, 237, 224)'));
  assert.ok(xml.includes('Color3.fromRGB(180, 166, 136)'));
  assert.ok(xml.includes('KingProfileAvatar'));
  assert.ok(xml.includes('computeClientPopCap'));
  assert.ok(xml.includes('isPreviewStructuralPart'));
  assert.ok(xml.includes('ViewportFrame'));
  assert.ok(xml.includes('DrawnPreviewWrap'));
  assert.ok(xml.includes('ComicInkEdges'));
  assert.ok(xml.includes('PreviewShadowOval'));
  assert.ok(xml.includes('local needX = dz + rx / (tanH * pad)'));
  assert.ok(xml.includes('local needY = dz + ry / (tanV * pad)'));
  assert.ok(xml.includes('local fovDeg = 26'));
  assert.ok(xml.includes('getClientProductionSummary'));
  assert.ok(xml.includes('ModalFullscreenBackdrop'));
  assert.ok(xml.includes('addCorner(modalHeader, 11)'));
  assert.ok(xml.includes('HeaderFlatBottom'));
  assert.ok(xml.includes('Visitando: %s · Castelo %d · Muralha %d/5 · Somente leitura'));
  assert.ok(!xml.includes('visitingSnapshot.food'));
  assert.ok(!xml.includes('visitingSnapshot.gold'));
  assert.ok(!xml.includes('KingshotRank_ouro'));
  assert.ok(xml.includes('gui.IgnoreGuiInset = true'));
  assert.ok(xml.includes('Enum.ScreenInsets.None'));
  assert.ok(xml.includes('layoutTopHud'));
  assert.ok(xml.includes('TopbarInset'));
  assert.ok(xml.includes('LocalPreviewGhost'));
  assert.ok(xml.includes('addSelectionBrackets'));
  assert.ok(!xml.includes('Color3.fromRGB(216, 206, 188)'));
  assert.ok(!xml.includes('Color3.fromRGB(243, 223, 212)'));
  assert.ok(!xml.includes('Color3.fromRGB(232, 226, 214)'));
  assert.ok(!xml.includes('Color3.fromRGB(59, 85, 110)'));
  assert.ok(!xml.includes('UDim2.new(0.5, -234, 1, -228)'));
  assert.ok(!xml.includes('KeepOutline'));
  assert.ok(!xml.includes('TextStrokeTransparency = 0.25'));

  // 5b. Fullscreen pixel-art ReplicatedFirst loading screen matching reference screenshot
  assert.ok(xml.includes('<Item class="ReplicatedFirst"'));
  assert.ok(xml.includes('KingshotLoadingScreen'));
  assert.ok(xml.includes('ReplicatedFirst:RemoveDefaultLoadingScreen()'));
  assert.ok(xml.includes('KingshotLoadingScreenGui'));
  assert.ok(xml.includes('PixelSpinner'));
  assert.ok(xml.includes('Inicializando Dados'));
  assert.ok(xml.includes('Sincronizando Reino'));
  assert.ok(xml.includes('Construindo Vila'));
  assert.ok(xml.includes('ProgressFill'));
  assert.ok(xml.includes('KingshotLoadReady'));
  assert.ok(xml.includes('local MIN_LOAD_DURATION = 5.0'));
  assert.ok(xml.includes('local MAX_LOAD_WAIT = 18.0'));
  assert.ok(xml.includes('[Kingshot][Load]'));
  assert.ok(xml.includes('[Kingshot][Client]'));
  assert.ok(xml.includes('[Kingshot][Server]'));
  assert.ok(xml.includes('debug.traceback'));

  // 6. Resilient server completion loop, smooth Heartbeat bars & distant BillboardGui visibility
  assert.ok(xml.includes('pcall(processExpiredConstructions)'));
  assert.ok(xml.includes('task.wait(0.5)'));
  assert.ok(xml.includes('markPlayerDirty(player)'));
  assert.ok(xml.includes('ActionNoticeRE:FireClient(player, &quot;info&quot;, lastMsg)'));
  assert.ok(xml.includes('RunService.Heartbeat:Connect(function()'));
  assert.ok(xml.includes('pFill.Size = UDim2.new(progInit, 0, 1, 0)'));
  assert.ok(!xml.includes('pFill.Size = UDim2.new(0, 0, 1, 0)'));
  assert.ok(xml.includes('getClientBuildDisplayName'));
  assert.ok(xml.includes('Concluindo...'));
  assert.ok(xml.includes('Concluindo obra...'));
  assert.ok(xml.includes('bb.MaxDistance = math.huge'));
  assert.ok(xml.includes('bb.AlwaysOnTop = true'));
  assert.ok(xml.includes('bb.Active = false'));
  assert.ok(xml.includes('bb.ResetOnSpawn = false'));
  assert.ok(!xml.includes('bb.MaxDistance = 195'));
});

test('Roblox server Luau has zero lexical forward references to top-level locals', () => {
  const server = buildKingshotServerLuau();
  const lines = server.split('\n');

  // Verify construction completion helpers are declared strictly AFTER their dependencies
  const idxPlotDefs = lines.findIndex((l) => /^local PLOT_DEFS\b/.test(l));
  const idxPlayerStates = lines.findIndex((l) => /^local playerStates\b/.test(l));
  const idxSendState = lines.findIndex((l) => /^local function sendPlayerState\b/.test(l));
  const idxApplyCompleted = lines.findIndex((l) => /^local function applyCompletedConstruction\b/.test(l));
  const idxProcessExpired = lines.findIndex((l) => /^local function processExpiredConstructions\b/.test(l));
  assert.ok(idxPlotDefs >= 0 && idxPlayerStates >= 0 && idxSendState >= 0);
  assert.ok(idxApplyCompleted > idxPlotDefs && idxApplyCompleted > idxPlayerStates && idxApplyCompleted > idxSendState);
  assert.ok(idxProcessExpired > idxApplyCompleted);

  // Collect all top-level `local <name>` / `local function <name>` declarations
  const topLocals = new Map<string, number>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fnMatch = line.match(/^local function ([A-Za-z_][A-Za-z0-9_]*)\b/);
    if (fnMatch) {
      topLocals.set(fnMatch[1], i);
      continue;
    }
    const varMatch = line.match(/^local ([A-Za-z_][A-Za-z0-9_]*)\b/);
    if (varMatch && !topLocals.has(varMatch[1])) {
      topLocals.set(varMatch[1], i);
    }
  }

  // Flag any identifier referencing a top-level local on an earlier line (excluding comments, strings, member access, and table keys)
  const forwardRefs: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let cleaned = lines[i].replace(/--.*$/, '');
    cleaned = cleaned.replace(/"(?:\\.|[^"\\])*"/g, '""');
    for (const [name, declLine] of topLocals.entries()) {
      if (i >= declLine) continue;
      const re = new RegExp(`(?<![.:\\w])${name}(?![\\w])`, 'g');
      let m: RegExpExecArray | null;
      while ((m = re.exec(cleaned)) !== null) {
        const after = cleaned.slice(m.index + name.length).trimStart();
        const before = cleaned.slice(0, m.index).trimEnd();
        // Skip table literal field keys like `{ label = ... }` or parameter names in `function(...)`
        if (after.startsWith('=') && !after.startsWith('==') && (before.endsWith('{') || before.endsWith(',') || before === '')) {
          continue;
        }
        if (/function\s*[A-Za-z0-9_.:]*\s*\([^)]*$/.test(before)) {
          continue;
        }
        forwardRefs.push(`Line ${i + 1} references '${name}' (declared at line ${declLine + 1}): ${lines[i].trim()}`);
      }
    }
  }
  assert.deepEqual(forwardRefs, []);
});

test('Only the 3 Base resource buildings are locked from selling; Terreno plots remain freely sellable', () => {
  const expanded = createInitialKingdomState('expanded');

  // All 3 Base resource buildings (moinho, serraria, fundicao) are strictly locked
  for (const id of ['moinho', 'serraria', 'fundicao'] as const) {
    const reason = getPlotSellLockReason(expanded, id);
    assert.ok(reason && reason.includes('Venda bloqueada'), `Expected lock reason for Base plot ${id}`);
    const res = sellPlot(expanded, id);
    assert.equal(res.ok, false);
    assert.match(res.message, /excluídas|Venda bloqueada/);
  }

  // Terreno customizable resource plots stay freely sellable (even if replacing)
  const withTerreno = {
    ...expanded,
    plots: {
      ...expanded.plots,
      moinho: { level: 0 },
      serraria: { level: 0 },
      fundicao: { level: 0 },
      terreno1: { level: 2, resourceKind: 'windmill' as const },
      terreno2: { level: 2, resourceKind: 'sawmill' as const },
      terreno3: { level: 2, resourceKind: 'smelter' as const },
    },
  };
  for (const id of ['terreno1', 'terreno2', 'terreno3'] as const) {
    assert.equal(getPlotSellLockReason(withTerreno, id), null, `Terreno plot ${id} must remain sellable`);
    const res = sellPlot(withTerreno, id);
    assert.equal(res.ok, true, `Expected Terreno plot ${id} to be sellable`);
  }

  // Roblox export contains Base-only lock helper, client lock notice, and server rejection notice
  const xml = buildKingshotRbxlx(expanded);
  assert.ok(xml.includes('isCoreBaseResourceDef'));
  assert.ok(xml.includes('isClientCoreBaseResourceDef'));
  assert.ok(xml.includes('Venda bloqueada · Construção essencial de recursos'));
  assert.ok(xml.includes('Venda bloqueada: construção essencial de recursos da Base.'));
});

test('Mandatory Base resource onboarding blocks other builds/upgrades sequentially with zero softlock', () => {
  const t0 = 1_750_000_000_000;
  let state = createInitialKingdomState('starter');

  // Starter resources must cover all 3 mandatory builds (240+280+360=880 gold, 40+60+80=180 food)
  assert.ok(state.gold >= 880, `Starter gold (${state.gold}) must cover all 3 resource buildings`);
  assert.ok(state.food >= 180, `Starter food (${state.food}) must cover all 3 resource buildings`);
  assert.deepEqual(REQUIRED_BASE_RESOURCE_PLOTS, ['moinho', 'serraria', 'fundicao']);

  const ob0 = getMandatoryResourceOnboarding(state);
  assert.equal(ob0.active, true);
  assert.equal(ob0.completedCount, 0);
  assert.equal(ob0.nextTargetId, 'moinho');
  assert.equal(ob0.focusPlotId, 'moinho');

  // Blocks other builds, out-of-order resource builds, AND upgrades (including Centro/Cozinha)
  assert.equal(startPlotBuild(state, 'salao', undefined, undefined, t0).ok, false);
  assert.equal(startPlotBuild(state, 'casa3', undefined, undefined, t0).ok, false);
  assert.equal(startPlotBuild(state, 'torre2', 'arrow', undefined, t0).ok, false);
  assert.equal(startPlotBuild(state, 'serraria', undefined, undefined, t0).ok, false);
  assert.equal(startPlotBuild(state, 'fundicao', undefined, undefined, t0).ok, false);
  assert.equal(startPlotUpgrade(state, 'centro', t0).ok, false);
  assert.equal(startPlotUpgrade(state, 'cozinha', t0).ok, false);
  assert.match(getOnboardingBlockReason(state, 'salao', 'build') ?? '', /Moinho de Trigo/);

  // Step 1: Build Moinho
  const b1 = startPlotBuild(state, 'moinho', undefined, undefined, t0);
  assert.equal(b1.ok, true);
  state = b1.state;
  assert.equal(getMandatoryResourceOnboarding(state).activeBuildId, 'moinho');
  assert.equal(getMandatoryResourceOnboarding(state).nextTargetId, null);

  // Even with 2-builder Gamepass, onboarding prevents starting unrelated plots while Moinho builds
  const gpCheck = { ...state, maxBuilders: GAMEPASS_MAX_BUILDERS };
  assert.equal(startPlotBuild(gpCheck, 'salao', undefined, undefined, t0 + 1000).ok, false);
  assert.equal(startPlotUpgrade(gpCheck, 'cozinha', t0 + 1000).ok, false);

  // Complete Moinho -> nextTarget advances to Serraria, upgrading Moinho early is still blocked
  state = completeFinishedConstructions(state, state.plots.moinho.construction!.endsAt + 100).state;
  assert.equal(state.plots.moinho.level, 1);
  assert.equal(getMandatoryResourceOnboarding(state).completedCount, 1);
  assert.equal(getMandatoryResourceOnboarding(state).nextTargetId, 'serraria');
  assert.equal(startPlotUpgrade(state, 'moinho', t0 + 60_000).ok, false);
  assert.equal(startPlotBuild(state, 'fundicao', undefined, undefined, t0 + 60_000).ok, false);

  // Step 2: Build Serraria
  const b2 = startPlotBuild(state, 'serraria', undefined, undefined, t0 + 60_000);
  assert.equal(b2.ok, true);
  state = completeFinishedConstructions(b2.state, b2.state.plots.serraria.construction!.endsAt + 100).state;
  assert.equal(getMandatoryResourceOnboarding(state).completedCount, 2);
  assert.equal(getMandatoryResourceOnboarding(state).nextTargetId, 'fundicao');

  // Step 3: Build Fundição
  const b3 = startPlotBuild(state, 'fundicao', undefined, undefined, t0 + 120_000);
  assert.equal(b3.ok, true);
  state = completeFinishedConstructions(b3.state, b3.state.plots.fundicao.construction!.endsAt + 100).state;

  // All 3 complete -> onboarding deactivates & normal building/upgrading unlocks!
  const obDone = getMandatoryResourceOnboarding(state);
  assert.equal(obDone.active, false);
  assert.equal(obDone.completedCount, 3);
  assert.equal(obDone.nextTargetId, null);
  assert.equal(obDone.focusPlotId, null);
  assert.equal(getOnboardingBlockReason(state, 'salao', 'build'), null);
  assert.equal(getOnboardingBlockReason(state, 'centro', 'upgrade'), null);

  state = { ...state, gold: 2000, food: 2000 };
  assert.equal(startPlotBuild(state, 'salao', undefined, undefined, t0 + 180_000).ok, true);

  // Roblox export parity checks
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
  assert.ok(xml.includes('getOnboardingBlockReason'), 'Roblox server & client must enforce mandatory onboarding');
  assert.ok(xml.includes('OnboardingIndicator'), 'Roblox client must create pulsing Neon ground square indicator');
  assert.ok(xml.includes('OnboardingBanner'), 'Roblox client must display Light Iron onboarding banner');
  assert.ok(xml.includes('tonumber(saved.gold) or 900'), 'Roblox default starter gold must be 900 to avoid softlock');
});

test('Web debugLog records info/warn/error entries with bounded buffer', () => {
  clearDebugLogs();
  debugInfo('Test', 'boot');
  debugWarn('Test', 'aviso');
  debugError('Test', 'falha', { code: 500 });
  const logs = getDebugLogs();
  assert.equal(logs.length, 3);
  assert.equal(logs[0].level, 'info');
  assert.equal(logs[1].level, 'warn');
  assert.equal(logs[2].level, 'error');
  assert.deepEqual(logs[2].detail, { code: 500 });
  clearDebugLogs();
  assert.equal(getDebugLogs().length, 0);
});

test('Roblox export renames Casa to Abrigo 1–4 and includes cutaway interiors, UpgradeFurniture, and Keep overview', () => {
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));

  for (const label of ['Abrigo 1', 'Abrigo 2', 'Abrigo 3', 'Abrigo 4']) {
    assert.ok(xml.includes(label), `Exported .rbxlx must include ${label}`);
  }
  for (const oldLabel of ['Casa Norte', 'Casa Leste', 'Casa Oeste', 'Casa Sul']) {
    assert.ok(!xml.includes(oldLabel), `Exported .rbxlx must not contain legacy label ${oldLabel}`);
  }

  assert.ok(xml.includes('UpgradeFurniture'), 'Must define UpgradeFurniture remote');
  assert.ok(xml.includes('applyCutawayRoof'), 'Must implement cutaway roof toggling');
  assert.ok(xml.includes('Status do Centro da Vila'), 'Must include Keep overview stats panel');
  assert.ok(xml.includes('Beliche'), 'Must include Beliche furniture');
  assert.ok(xml.includes('Mesa Comunitária'), 'Must include Mesa Comunitária furniture');
  assert.ok(xml.includes('Suporte de exposição'), 'Must include Suporte de exposição furniture');
  assert.ok(xml.includes('Baú &amp; Despensa'), 'Must include Baú & Despensa furniture');
  assert.ok(xml.includes('CotChest'), 'Must toggle unbuilt CotChest parts during cutaway');
  assert.ok(xml.includes('Forno'), 'Must include Forno furniture');
  assert.ok(xml.includes('Despensa'), 'Must include Despensa furniture');
});

function analyzeLuauScopes(src: string) {
  type Tok = { t: string; v: string; line: number };
  const toks: Tok[] = [];
  const brokenStrings: string[] = [];
  let i = 0;
  let line = 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\n') { line++; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '-' && src[i + 1] === '-') {
      if (src[i + 2] === '[' && (src[i + 3] === '[' || src[i + 3] === '=')) {
        let eq = 0;
        let j = i + 3;
        while (src[j] === '=') { eq++; j++; }
        if (src[j] === '[') {
          const close = `]${'='.repeat(eq)}]`;
          const end = src.indexOf(close, j + 1);
          const stop = end === -1 ? src.length : end + close.length;
          for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
          i = stop;
          continue;
        }
      }
      const nl = src.indexOf('\n', i);
      i = nl === -1 ? src.length : nl;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      while (i < src.length) {
        if (src[i] === '\\') { if (src[i + 1] === '\n') line++; i += 2; continue; }
        // Quebra de linha crua dentro de aspas é "Malformed string" no Roblox
        if (src[i] === '\n') {
          brokenStrings.push(`Malformed string at L${line}`);
          line++;
        }
        if (src[i] === q) { i++; break; }
        i++;
      }
      toks.push({ t: 'str', v: '', line });
      continue;
    }
    if (ch === '[' && (src[i + 1] === '[' || src[i + 1] === '=')) {
      let eq = 0;
      let j = i + 1;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = `]${'='.repeat(eq)}]`;
        const end = src.indexOf(close, j + 1);
        const stop = end === -1 ? src.length : end + close.length;
        for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
        i = stop;
        toks.push({ t: 'str', v: '', line });
        continue;
      }
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j), line });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[0-9A-Za-z_.]/.test(src[j])) j++;
      toks.push({ t: 'num', v: src.slice(i, j), line });
      i = j;
      continue;
    }
    toks.push({ t: 'sym', v: ch, line });
    i++;
  }

  const KEYWORDS = new Set([
    'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in',
    'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while',
    'continue', 'type', 'export',
  ]);
  const ROBLOX_GLOBALS = new Set([
    'game', 'workspace', 'Workspace', 'script', 'Instance', 'Vector3', 'Vector2', 'CFrame',
    'Color3', 'UDim2', 'UDim', 'Enum', 'TweenInfo', 'NumberSequence', 'ColorSequence', 'Ray',
    'RaycastParams', 'Rect', 'Font', 'BrickColor', 'Random', 'task', 'os', 'math', 'string', 'table',
    'pairs', 'ipairs', 'next', 'type', 'typeof', 'tonumber', 'tostring', 'pcall', 'xpcall',
    'error', 'warn', 'print', 'assert', 'select', 'unpack', 'rawget', 'rawset', 'rawequal',
    'setmetatable', 'getmetatable', 'require', 'debug', '_G', 'shared', 'tick', 'time',
    'wait', 'spawn', 'delay', 'utf8', 'buffer', 'bit32', 'coroutine',
  ]);

  const isIfExpr = (k: number) => {
    const prev = toks[k - 1];
    return !!prev && ['=', '(', '{', '[', ',', ';', 'return', 'and', 'or', 'not'].includes(prev.v) && prev.line === toks[k].line;
  };
  const isMember = (p?: Tok) => p?.t === 'sym' && (p.v === '.' || p.v === ':');

  type Frame = { kind: string; locals: Set<string> };
  type FnScope = { name: string; line: number; cur: number; max: number; peakLine: number; peakVar: string; frames: Frame[] };
  const fns: FnScope[] = [{ name: '<chunk>', line: 1, cur: 0, max: 0, peakLine: 1, peakVar: '', frames: [{ kind: 'chunk', locals: new Set() }] }];
  const completed: FnScope[] = [];
  const errors: string[] = [...brokenStrings];
  const undefs: string[] = [];
  const seenUndefs = new Set<string>();

  const curFn = () => fns[fns.length - 1];
  const inScope = (nm: string) => fns.some((fn) => fn.frames.some((fr) => fr.locals.has(nm)));
  const pushVars = (vars: string[], ln: number) => {
    const fn = curFn();
    const top = fn.frames[fn.frames.length - 1];
    for (const v of vars) top.locals.add(v);
    fn.cur += vars.length;
    if (fn.cur > fn.max) {
      fn.max = fn.cur;
      fn.peakLine = ln;
      fn.peakVar = vars[vars.length - 1] ?? '';
    }
  };
  const checkIdent = (nm: string, k: number) => {
    if (KEYWORDS.has(nm) || ROBLOX_GLOBALS.has(nm)) return;
    if (isMember(toks[k - 1])) return;
    if (toks[k + 1]?.t === 'sym' && toks[k + 1].v === '=' && toks[k - 1]?.t === 'sym' && ['{', ',', ';'].includes(toks[k - 1].v)) return;
    if (!inScope(nm)) {
      const key = `${nm}@${toks[k].line}`;
      if (!seenUndefs.has(key)) {
        seenUndefs.add(key);
        undefs.push(key);
      }
    }
  };
  const popBlock = (ln: number, expectingUntil: boolean) => {
    const fn = curFn();
    if (fn.frames.length > 1) {
      const fr = fn.frames.pop()!;
      fn.cur -= fr.locals.size;
      if (expectingUntil && fr.kind !== 'repeat') errors.push(`Mismatched until at L${ln}`);
    } else if (fns.length > 1) {
      completed.push(fns.pop()!);
    } else {
      errors.push(`Extra end at L${ln}`);
    }
  };

  for (let k = 0; k < toks.length; k++) {
    const tok = toks[k];
    const prev = toks[k - 1];
    if (isMember(prev)) continue;
    if (toks[k + 1]?.t === 'sym' && toks[k + 1].v === '=' && prev?.t === 'sym' && (prev.v === '{' || prev.v === ',')) continue;
    if (tok.t === 'id' && tok.v === 'local') {
      if (toks[k + 1]?.t === 'id' && toks[k + 1].v === 'function') {
        const fname = toks[k + 2]?.v ?? '?';
        pushVars([fname], tok.line);
        let j = k + 3;
        while (j < toks.length && toks[j].v !== '(') j++;
        const params: string[] = [];
        j++;
        while (j < toks.length && toks[j].v !== ')') {
          if (toks[j].t === 'id') params.push(toks[j].v);
          j++;
        }
        fns.push({ name: fname, line: tok.line, cur: 0, max: 0, peakLine: tok.line, peakVar: '', frames: [{ kind: 'fn', locals: new Set() }] });
        if (params.length) pushVars(params, tok.line);
        k = j;
      } else {
        const names: string[] = [];
        let j = k + 1;
        while (j < toks.length && toks[j].t === 'id') {
          names.push(toks[j].v);
          j++;
          if (toks[j]?.t === 'sym' && toks[j].v === ',') j++;
          else break;
        }
        if (names.length) pushVars(names, tok.line);
        k = j - 1;
      }
    } else if (tok.t === 'id' && tok.v === 'function') {
      let j = k + 1;
      let fname = 'anon';
      if (toks[j]?.t === 'id') {
        fname = toks[j].v;
        checkIdent(toks[j].v, j);
        while (toks[j + 1]?.v === '.' || toks[j + 1]?.v === ':') {
          fname += toks[j + 1].v + (toks[j + 2]?.v ?? '');
          j += 2;
        }
      }
      while (j < toks.length && toks[j].v !== '(') j++;
      const params: string[] = [];
      j++;
      while (j < toks.length && toks[j].v !== ')') {
        if (toks[j].t === 'id') params.push(toks[j].v);
        j++;
      }
      fns.push({ name: fname, line: tok.line, cur: 0, max: 0, peakLine: tok.line, peakVar: '', frames: [{ kind: 'fn', locals: new Set() }] });
      if (params.length) pushVars(params, tok.line);
      k = j;
    } else if (tok.t === 'id' && tok.v === 'if') {
      if (!isIfExpr(k)) curFn().frames.push({ kind: 'if', locals: new Set() });
    } else if (tok.t === 'id' && (tok.v === 'elseif' || tok.v === 'else')) {
      const fn = curFn();
      const top = fn.frames[fn.frames.length - 1];
      if (top && (top.kind === 'if' || top.kind === 'elseif')) {
        fn.cur -= top.locals.size;
        top.locals = new Set();
        top.kind = tok.v;
      }
    } else if (tok.t === 'id' && tok.v === 'for') {
      curFn().frames.push({ kind: 'for', locals: new Set() });
      const vars: string[] = [];
      let j = k + 1;
      while (j < toks.length && toks[j].t === 'id' && toks[j].v !== 'in' && toks[j].v !== 'do') {
        vars.push(toks[j].v);
        j++;
        if (toks[j]?.v === ',') j++;
        else break;
      }
      if (vars.length) pushVars(vars, tok.line);
      k = j - 1;
    } else if (tok.t === 'id' && tok.v === 'while') {
      curFn().frames.push({ kind: 'while', locals: new Set() });
    } else if (tok.t === 'id' && tok.v === 'do') {
      const top = curFn().frames[curFn().frames.length - 1];
      if (top && (top.kind === 'for' || top.kind === 'while')) top.kind += ':body';
      else curFn().frames.push({ kind: 'do', locals: new Set() });
    } else if (tok.t === 'id' && tok.v === 'repeat') {
      curFn().frames.push({ kind: 'repeat', locals: new Set() });
    } else if (tok.t === 'id' && tok.v === 'until') {
      popBlock(tok.line, true);
    } else if (tok.t === 'id' && tok.v === 'end') {
      popBlock(tok.line, false);
    } else if (tok.t === 'id') {
      checkIdent(tok.v, k);
    }
  }

  completed.push(fns[0]);
  completed.sort((a, b) => b.max - a.max);
  return {
    peak: completed[0],
    unclosedFns: fns.length - 1,
    unclosedFrames: fns[0].frames.length - 1,
    errors,
    undefs,
  };
}

test('All generated Luau scripts stay strictly below the 200 local register limit with balanced scopes and zero undefined identifiers', () => {
  const scripts = [
    { name: 'KingshotServer', src: buildKingshotServerLuau() },
    { name: 'KingshotLoadingScreen', src: buildKingshotLoadingScreenLuau() },
    { name: 'KingshotTela', src: buildKingshotScreenLuau() },
    { name: 'KingshotClient', src: buildKingshotClientLuau() },
    { name: 'KingshotMundo', src: buildWorldClientLuau() },
    { name: 'KingshotColeta', src: buildGatherServerLuau() },
  ];

  for (const { name, src } of scripts) {
    const res = analyzeLuauScopes(src);
    assert.deepEqual(res.errors, [], `${name} must have zero block-balance errors`);
    assert.equal(res.unclosedFns, 0, `${name} must have zero unclosed functions`);
    assert.equal(res.unclosedFrames, 0, `${name} must have zero unclosed blocks`);
    assert.deepEqual(res.undefs, [], `${name} must have zero undefined lexical identifiers`);
    assert.ok(
      res.peak.max < 180,
      `${name} peak local registers (${res.peak.max} in ${res.peak.name} at line ${res.peak.peakLine} '${res.peak.peakVar}') must stay safely below Luau's 200 limit`,
    );
  }
});

test('Roblox export disables Reset Character (Regenerar), unused avatar CoreGui, and prevents Pronto! flicker before ready', () => {
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
  const loadingSrc = buildKingshotLoadingScreenLuau();
  const clientSrc = buildKingshotClientLuau();

  assert.ok(xml.includes('Players.CharacterAutoLoads = false'));
  assert.ok(xml.includes('SetCore(&quot;ResetButtonCallback&quot;, false)'), 'Exported .rbxlx must disable Regenerar button');
  assert.ok(loadingSrc.includes('SetCore("ResetButtonCallback", false)'), 'LoadingScreen must disable Regenerar immediately');
  assert.ok(clientSrc.includes('SetCore("ResetButtonCallback", false)'), 'Client must disable Regenerar with retries');
  for (const coreType of ['Health', 'Backpack', 'EmotesMenu', 'SelfView']) {
    assert.ok(
      clientSrc.includes(`SetCoreGuiEnabled(Enum.CoreGuiType.${coreType}, false)`),
      `Client must disable unused avatar CoreGuiType.${coreType}`,
    );
  }
  assert.ok(loadingSrc.includes('if readyAt == nil then'), 'LoadingScreen must hold before showing Pronto! if client is not ready yet');
});

test('Roblox and Web cutaway interior modals share real 3D furniture previews with zero-flicker caching, overhead camera, and Abrigo parity', () => {
  const clientSrc = buildKingshotClientLuau();

  assert.ok(clientSrc.includes('local renderComicPreviewFromRows, makePreviewViewport, makeFurniturePreviewViewport, rescueCachedFurniturePreviews'), 'Building and furniture previews must share the real 3D comic ViewportFrame renderer with cache rescue');
  assert.ok(clientSrc.includes('furnCacheStore.Name = "FurnPreviewCache"'), 'Client must persist cached furniture ViewportFrames in a hidden store');
  assert.ok(clientSrc.includes('rescueCachedFurniturePreviews()'), 'clearContent must rescue cached furniture previews before destroying modal children');
  assert.ok(clientSrc.includes('local canonicalPlot = (kind == "cottage" and "casa1") or (kind == "barracks" and "quartel") or (kind == "keep" and "centro") or "cozinha"'), 'All 4 Abrigos must share one cached prefab, and the Quartel and the Castle must preview their own furniture');
  assert.ok(clientSrc.includes('wrapName = "FurnPreview_"'), 'Client must build named FurnPreview_ 3D ViewportFrame previews');
  assert.ok(clientSrc.includes('card.Name = "FurnCard_"'), 'Client must build named FurnCard_ selector cards');
  assert.ok(clientSrc.includes('recTag.Name = "RecommendedTag"'), 'Client must display Recomendado badge on recommended stations');
  assert.ok(!clientSrc.includes('activeItem.name:sub(1, 1)'), 'Interior hero preview must not fall back to a single letter');
  assert.ok(!clientSrc.includes('drawInteriorFurnitureIcon'), 'Client must not use fake 2D rectangle drawings instead of real 3D furniture previews');

  const kitchenIds = ['forno', 'aparador', 'mesa', 'despensa'];
  const cottageIds = ['beliche', 'mesa_abrigo', 'suporte', 'armario'];
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));

  for (const [kind, ids] of [['kitchen', kitchenIds], ['cottage', cottageIds]] as const) {
    for (const furnId of ids) {
      const prefixes = FURNITURE_PART_MATCHERS[furnId];
      assert.ok(prefixes && prefixes.length > 0, `FURNITURE_PART_MATCHERS must define matcher for ${furnId}`);
      for (const lv of [1, 20]) {
        const parts = getFurniturePreviewParts(kind, lv, furnId);
        assert.ok(parts.length > 0, `Web getFurniturePreviewParts(${kind}, Lv ${lv}, ${furnId}) must return real 3D voxel parts`);
      }
      for (const pref of prefixes) {
        assert.ok(
          clientSrc.includes(`"${pref}"`) && xml.includes(`&quot;${pref}`),
          `Furniture ${furnId} prefix ${pref} must exist in both Luau matcher and exported KingshotPrefabs`,
        );
      }
    }
  }

  assert.ok(
    clientSrc.includes('Vector3.new(def.x, 1.5, def.z + 6.5)'),
    'openPlotModalLocal must focus cutaway interiors steeply overhead above the docked bottom modal',
  );
  assert.ok(
    clientSrc.includes('inst.CastShadow = false'),
    'Cutaway roof hiding must disable CastShadow so opened interiors stay brightly lit',
  );
  assert.ok(
    clientSrc.includes('rTab.Text = "Residentes"'),
    'Both Cozinha and Abrigo cutaway modals must include the Residentes tab',
  );
  assert.ok(
    !clientSrc.includes('if isKitchen then\n\t\t\tlocal rTab'),
    'Residentes tab must not be restricted only to Cozinha',
  );
});

