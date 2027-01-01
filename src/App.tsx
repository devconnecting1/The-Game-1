import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Eye,
  Hammer,
  Lock,
  Map as MapIcon,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  Upload,
} from 'lucide-react';
import {
  formatCountdownClock,
  getBuildingScaffoldBox,
  getConstructionProgress,
} from './game/constructionTimers';
import {
  debugError,
  debugInfo,
  debugWarn,
  installGlobalDebugListeners,
} from './game/debugLog';
import {
  getEffectiveFurnitureLevels,
  hasCutawayInterior,
} from './game/buildingInteriors';
import {
  BaseplateViewport,
  type ConstructionWorldBadge,
  type OnboardingGroundTarget,
  type PreviewPlacementSpec,
} from './components/BaseplateViewport';
import { WorldViewport, type WorldViewState } from './components/WorldViewport';
import { armyPower, finishGathering, startMarch, type GatherSpot } from './game/gathering';
import { buildBotPreviewKingdom } from './game/worldCastleIntel';
import type { WorldPlace } from './game/worldMapSpec';
import {
  FoodIcon,
  formatCompactGold,
  formatGroupedStat,
  GoldCoinIcon,
  KingAvatarIcon,
  PopIcon,
  PowerFistIcon,
} from './components/KingshotIcons';
import { PLOT_FOUNDATIONS } from './game/kingdomTerrainSpec';
import { TransitionScreen } from './components/TransitionScreen';
import { AfkReturnModal } from './components/AfkReturnModal';
import { BarracksModal, type BarracksTab } from './components/BarracksModal';
import type { AfkRecommendation } from './game/afkRecommendations';
import {
  AllianceModal,
  LeaderboardModal,
  PlotModal,
} from './components/KingdomModals';
import {
  formatClockTime,
  getDayNightLighting,
  INITIAL_CLOCK_TIME,
} from './game/dayNightCycle';
import {
  clearKingdomStorage,
  loadKingdomFromStorage,
  saveKingdomToStorage,
} from './game/kingdomSave';
import {
  ALLIANCE_UNLOCK_KEEP_LEVEL,
  applyAutomaticIncome,
  cancelPlotConstruction,
  completeFinishedConstructions,
  computeKingdomTotals,
  computeResourceRatesPerMinute,
  createAlliance,
  createInitialKingdomState,
  donateToAlliance,
  getMandatoryResourceOnboarding,
  getMaxBuilders,
  getPlotDef,
  isWorldUnlocked,
  WORLD_UNLOCK_KEEP_LEVEL,
  getVisualTier,
  leaveAlliance,
  PLOT_DEFINITIONS,
  sellPlot,
  startPlotBuild,
  startPlotUpgrade,
  trainTroopBatch,
  upgradePlotFurniture,
  type AfkProgressReport,
  type KingdomStage,
  type KingdomState,
  type ResourceBuildingKind,
  type TowerType,
  type TroopType,
  type ViewZone,
} from './game/kingdomState';
import { buildKingshotRbxlx } from './game/rbxlxBuilder';
import {
  buildKingdomSceneSpec,
  getPlotFocusCamera,
  GLOBAIS_CAMERA_PRESET,
  TERRENO_CAMERA_PRESET,
  type CameraPreset,
} from './game/sceneSpec';
import {
  WEB_DEMO_PLAYER_ID,
  WEB_DEMO_PLAYER_KINGDOM,
  WEB_DEMO_PLAYER_NAME,
} from './game/webVisitDemo';

interface RobloxStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasValidIds: boolean;
  universeId: string | null;
  placeId: string | null;
}

export default function App() {
  const [initialLoad] = useState(() => loadKingdomFromStorage(createInitialKingdomState('starter')));

  const [kingdom, setKingdom] = useState<KingdomState>(() => initialLoad.state);
  const [afkBanner, setAfkBanner] = useState<AfkProgressReport | null>(() => initialLoad.afkReport);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  const kingdomRef = useRef(kingdom);
  const previewExpandedRef = useRef(previewExpanded);
  useEffect(() => {
    kingdomRef.current = kingdom;
  }, [kingdom]);
  useEffect(() => {
    previewExpandedRef.current = previewExpanded;
  }, [previewExpanded]);

  const spec = useMemo(() => buildKingdomSceneSpec(kingdom), [kingdom]);
  const totals = useMemo(() => computeKingdomTotals(kingdom), [kingdom]);
  const resourceRates = useMemo(() => computeResourceRatesPerMinute(kingdom), [kingdom]);

  const [status, setStatus] = useState<RobloxStatus | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPreset>(spec.cameraPresets[0]);
  const [presetVersion, setPresetVersion] = useState(0);
  const [viewZone, setViewZone] = useState<ViewZone>('base');
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  // null = o toque no Quartel mostra o interior; uma aba = abre a janela de tropas
  const [barracksTab, setBarracksTab] = useState<BarracksTab | null>(null);
  // Castelo: o toque no prédio abre o Salão do Trono; `true` mostra a janela (status e evoluir)
  const [keepWindow, setKeepWindow] = useState(false);
  const [clockTime, setClockTime] = useState<number>(INITIAL_CLOCK_TIME);
  const [timeJump, setTimeJump] = useState<{ clockTime: number; version: number } | null>(null);
  const clockTimeRef = useRef(clockTime);
  useEffect(() => {
    clockTimeRef.current = clockTime;
  }, [clockTime]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [visitingTarget, setVisitingTarget] = useState<{
    id: string;
    name: string;
    state: KingdomState;
    returnToWorld: boolean;
  } | null>(null);
  const visitingMode = Boolean(visitingTarget);
  const [previewPlacement, setPreviewPlacement] = useState<PreviewPlacementSpec | null>(null);

  const activeBuilds = useMemo(() => {
    const list: Array<{ id: string; label: string; targetLevel: number; startedAt: number; endsAt: number }> = [];
    for (const def of PLOT_DEFINITIONS) {
      const c = kingdom.plots[def.id]?.construction;
      if (!c) continue;
      list.push({
        id: def.id,
        label: def.label,
        targetLevel: c.targetLevel,
        startedAt: c.startedAt,
        endsAt: c.endsAt,
      });
    }
    return list;
  }, [kingdom]);

  const onboarding = useMemo(() => getMandatoryResourceOnboarding(kingdom), [kingdom]);
  const onboardingFocusDef = onboarding.focusPlotId ? getPlotDef(onboarding.focusPlotId) : undefined;
  const onboardingTarget = useMemo<OnboardingGroundTarget | null>(() => {
    if (visitingMode || previewExpanded || !onboarding.active || !onboarding.nextTargetId) {
      return null;
    }
    const pf = PLOT_FOUNDATIONS.find((f) => f.id === onboarding.nextTargetId);
    if (!pf) return null;
    return { id: pf.id, x: pf.x, z: pf.z, w: pf.w, d: pf.d, yaw: pf.yaw };
  }, [visitingMode, previewExpanded, onboarding.active, onboarding.nextTargetId]);

  const constructionBadges = useMemo<ConstructionWorldBadge[]>(() => {
    const list: ConstructionWorldBadge[] = [];
    for (const def of PLOT_DEFINITIONS) {
      const rt = kingdom.plots[def.id];
      const c = rt?.construction;
      if (!c) continue;
      const effKind =
        def.customizableResource && (rt.resourceKind ?? c.pendingResourceKind)
          ? (rt.resourceKind ?? c.pendingResourceKind!)
          : def.kind;
      const effLv = rt.level > 0 ? rt.level : c.targetLevel;
      const sb = getBuildingScaffoldBox(effKind, effLv);
      list.push({
        id: def.id,
        targetLevel: c.targetLevel,
        x: def.x,
        y: 0.2 + sb.poleH + 5.6,
        z: def.z,
        startedAt: c.startedAt,
        endsAt: c.endsAt,
      });
    }
    return list;
  }, [kingdom]);

  // Real-time 1s simulation tick: automatic resource income (only from built plots) + build completion
  useEffect(() => {
    if (visitingMode) return;
    let lastTickMs = Date.now();
    const id = window.setInterval(() => {
      const t = Date.now();
      const dtSec = Math.min(30, Math.max(0.1, (t - lastTickMs) / 1000));
      lastTickMs = t;
      setNowMs(t);
      setKingdom((prev) => {
        const fin = completeFinishedConstructions(prev, t);
        if (fin.completed.length > 0) {
          setNotice({ ok: true, text: fin.messages[fin.messages.length - 1] });
        }
        const inc = applyAutomaticIncome(fin.state, dtSec);
        const gathered = finishGathering(inc.state, t);
        if (gathered.messages.length > 0) {
          setNotice({ ok: true, text: gathered.messages.join(' ') });
          return gathered.state;
        }
        if (
          fin.completed.length === 0 &&
          inc.goldEarned === 0 &&
          inc.foodEarned === 0 &&
          inc.state.incomeCarryGold === prev.incomeCarryGold &&
          inc.state.incomeCarryFood === prev.incomeCarryFood
        ) {
          return prev;
        }
        return inc.state;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [visitingMode]);

  // Auto-save player kingdom immediately on mutations (never save preview-expanded or read-only visits)
  useEffect(() => {
    if (visitingMode || previewExpanded) return;
    saveKingdomToStorage(kingdom, Date.now());
  }, [kingdom, visitingMode, previewExpanded]);

  // Flush final timestamp on tab hide / close so AFK 12h calculation is exact
  useEffect(() => {
    const flushSave = () => {
      if (!previewExpandedRef.current) {
        saveKingdomToStorage(kingdomRef.current, Date.now());
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    window.addEventListener('beforeunload', flushSave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushSave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const [screenRun, setScreenRun] = useState<{ id: number; label: string }>({
    id: 0,
    label: '',
  });
  const pendingSwapRef = useRef<(() => void) | null>(null);

  const runTransition = (label: string, onSwap: () => void) => {
    pendingSwapRef.current = onSwap;
    setScreenRun((prev) => ({ id: prev.id + 1, label }));
  };

  const [worldOpen, setWorldOpen] = useState(false);
  // Onde a câmera do Mundo estava antes da visita, para voltar ao mesmo ponto
  const [worldReturn, setWorldReturn] = useState<WorldViewState | null>(null);

  const worldUnlocked = isWorldUnlocked(kingdom);

  const handleOpenWorld = () => {
    if (!worldUnlocked) {
      flashNotice(false, `Evolua o Castelo até o Nv ${WORLD_UNLOCK_KEEP_LEVEL} para abrir o Mundo.`);
      return;
    }
    setSelectedPlotId(null);
    setPreviewPlacement(null);
    runTransition('Saindo para o Mundo...', () => {
      setWorldReturn(null);
      setWorldOpen(true);
    });
  };

  const handleGather = (spot: GatherSpot) => {
    const res = startMarch(kingdom, spot, Date.now());
    if (res.ok) setKingdom(res.state);
    setNotice({ ok: res.ok, text: res.message });
  };

  const handleCloseWorld = () => {
    runTransition('Voltando para o Castelo...', () => {
      setWorldOpen(false);
      setViewZone('base');
      selectPreset(getZonePreset('base'));
      // A vila volta no mesmo horário em que o Mundo estava
      window.setTimeout(() => {
        setTimeJump((prev) => ({ clockTime: clockTimeRef.current, version: (prev?.version ?? 0) + 1 }));
      }, 60);
    });
  };

  const handleVisitFromLeaderboard = () => {
    setSelectedPlotId(null);
    setPreviewPlacement(null);
    runTransition(`Viajando para ${WEB_DEMO_PLAYER_NAME}...`, () => {
      setVisitingTarget({
        id: WEB_DEMO_PLAYER_ID,
        name: WEB_DEMO_PLAYER_NAME,
        state: WEB_DEMO_PLAYER_KINGDOM,
        returnToWorld: false,
      });
      setViewZone('base');
      selectPreset(getZonePreset('base'));
    });
  };

  const handleVisitCastleFromWorld = (place: WorldPlace, view: WorldViewState) => {
    if (place.kind === 'cidade') {
      handleCloseWorld();
      return;
    }
    const targetName = place.name ?? `Base Bot Nv ${place.level}`;
    const previewState = buildBotPreviewKingdom(place);
    setSelectedPlotId(null);
    setPreviewPlacement(null);
    runTransition(`Viajando para ${targetName}...`, () => {
      setWorldReturn(view);
      setWorldOpen(false);
      setVisitingTarget({
        id: place.id,
        name: targetName,
        state: previewState,
        returnToWorld: true,
      });
      setViewZone('base');
      selectPreset(getZonePreset('base'));
    });
  };

  const focusBarracksPlot = (tab: BarracksTab = 'treinar') => {
    const barracksDef = getPlotDef('quartel');
    setViewZone('base');
    setBarracksTab(tab);
    setSelectedPlotId('quartel');
    if (barracksDef) {
      selectPreset(getPlotFocusCamera('quartel', barracksDef.x, barracksDef.z, barracksDef.kind));
    }
  };

  const handleOpenTroopsFromWorld = () => {
    runTransition('Indo para o Quartel...', () => {
      setWorldOpen(false);
      focusBarracksPlot('treinar');
    });
  };

  const handleExitVisitMode = () => {
    const backToWorld = Boolean(visitingTarget?.returnToWorld);
    setSelectedPlotId(null);
    setPreviewPlacement(null);
    runTransition(backToWorld ? 'Voltando para o Mundo...' : 'Voltando para sua base...', () => {
      setVisitingTarget(null);
      if (backToWorld) {
        setWorldOpen(true);
      } else {
        // Visita aberta pelo Placar: volta com o Placar aberto, onde o jogador estava
        setViewZone('globais');
        selectPreset(getZonePreset('globais'));
        setSelectedPlotId('placar');
      }
    });
  };

  const cycleTimePreview = () => {
    const presets = [13.4, 17.5, 23.5, 6.3];
    const currentPhase = getDayNightLighting(clockTime).phase;
    const nextHour =
      currentPhase === 'dia'
        ? presets[1]
        : currentPhase === 'entardecer'
          ? presets[2]
          : currentPhase === 'noite'
            ? presets[3]
            : presets[0];
    setClockTime(nextHour);
    setTimeJump((prev) => ({ clockTime: nextHour, version: (prev?.version ?? 0) + 1 }));
  };

  useEffect(() => {
    const uninstall = installGlobalDebugListeners();
    debugInfo('App', 'Kingshot Web iniciado', {
      keepLv: kingdomRef.current.plots.centro?.level ?? 1,
      gold: Math.floor(kingdomRef.current.gold),
      food: Math.floor(kingdomRef.current.food),
    });
    fetch('/api/roblox/status')
      .then((r) => r.json())
      .then((data: RobloxStatus) => {
        setStatus(data);
        debugInfo('Roblox', 'Status da integração carregado', {
          configured: data.configured,
          hasValidIds: data.hasValidIds,
        });
      })
      .catch((err) => {
        setStatus(null);
        debugWarn('Roblox', 'Falha ao consultar /api/roblox/status', err);
      });
    return uninstall;
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const flashNotice = (ok: boolean, text: string) => {
    if (ok) {
      debugInfo('Action', text);
    } else {
      debugWarn('Action', text);
    }
    setNotice({ ok, text });
  };

  const selectPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    setPresetVersion((v) => v + 1);
  };

  const getZonePreset = (zone: ViewZone): CameraPreset => {
    if (zone === 'terreno') return TERRENO_CAMERA_PRESET;
    if (zone === 'globais') return GLOBAIS_CAMERA_PRESET;
    return spec.cameraPresets[0];
  };

  const closeModalAndReturnToZone = () => {
    setSelectedPlotId(null);
    setPreviewPlacement(null);
    setBarracksTab(null);
  };

  const switchStage = (stage: KingdomStage) => {
    setVisitingTarget(null);
    setAfkBanner(null);
    if (stage === 'expanded') {
      setPreviewExpanded(true);
      setKingdom(createInitialKingdomState('expanded'));
    } else {
      setPreviewExpanded(false);
      clearKingdomStorage();
      const fresh = createInitialKingdomState('starter');
      setKingdom(fresh);
      saveKingdomToStorage(fresh, Date.now());
    }
    setSelectedPlotId(null);
    setPreviewPlacement(null);
    setBarracksTab(null);
    selectPreset(getZonePreset(viewZone));
    flashNotice(
      true,
      stage === 'expanded'
        ? 'Prévia Expandida (Estágio 5). Publicar no Roblox sempre envia o início limpo.'
        : 'Vila Inicial pronta para construir e evoluir até o Nível 25.'
    );
  };

  const handleBuildTower = (plotId: string, towerType: TowerType) => {
    const t = Date.now();
    setNowMs(t);
    const res = startPlotBuild(kingdom, plotId, towerType, undefined, t);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleBuildResource = (plotId: string, resourceKind: ResourceBuildingKind) => {
    const t = Date.now();
    setNowMs(t);
    const res = startPlotBuild(kingdom, plotId, undefined, resourceKind, t);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleSellPlot = (plotId: string) => {
    const res = sellPlot(kingdom, plotId);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
    if (res.ok) closeModalAndReturnToZone();
  };

  const handleBuildOrUpgrade = (plotId: string) => {
    const t = Date.now();
    setNowMs(t);
    const rt = kingdom.plots[plotId] ?? { level: 0 };
    const res =
      rt.level === 0 ? startPlotBuild(kingdom, plotId, undefined, undefined, t) : startPlotUpgrade(kingdom, plotId, t);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleCancelConstruction = (plotId: string) => {
    const res = cancelPlotConstruction(kingdom, plotId);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleUpgradeFurniture = (plotId: string, furnitureId: string) => {
    const res = upgradePlotFurniture(kingdom, plotId, furnitureId);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleGoToKeep = () => {
    setViewZone('base');
    setKeepWindow(true);
    setSelectedPlotId('centro');
    const keepDef = getPlotDef('centro');
    if (keepDef) selectPreset(getPlotFocusCamera('centro', keepDef.x, keepDef.z, keepDef.kind));
  };

  const handleTrainTroopBatch = (troopType: TroopType, qty: number) => {
    const res = trainTroopBatch(kingdom, troopType, qty, { requireBarracks: true });
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleAfkRecommendationAction = (rec: AfkRecommendation) => {
    setAfkBanner(null);
    if (rec.actionTarget === 'world') {
      handleOpenWorld();
      return;
    }
    if (rec.actionTarget === 'troops') {
      focusBarracksPlot('treinar');
      return;
    }
    if (rec.focusPlotId) {
      const def = getPlotDef(rec.focusPlotId);
      if (def) {
        setViewZone(def.zone ?? 'base');
        setBarracksTab(null);
        setKeepWindow(true);
        setSelectedPlotId(def.id);
        selectPreset(getPlotFocusCamera(def.id, def.x, def.z, def.kind));
      }
    }
  };

  const handleCreateAlliance = (name: string, tag: string) => {
    const res = createAlliance(kingdom, name, tag);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleLeaveAlliance = () => {
    const res = leaveAlliance(kingdom);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  const handleDonateAlliance = (resource: 'gold' | 'food', amount: number) => {
    const res = donateToAlliance(kingdom, resource, amount);
    setKingdom(res.state);
    flashNotice(res.ok, res.message);
  };

  // Always publish & export the clean starter kingdom matching KingshotServer!
  const handlePublish = async () => {
    if (publishing) return;
    setPublishing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/roblox/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; status?: number };
      if (!data.ok) {
        debugError('Publish', data.message || 'Falha ao publicar no Roblox.', {
          httpStatus: res.status,
          data,
        });
      }
      flashNotice(
        Boolean(data.ok),
        data.message || (data.ok ? 'Publicado no Roblox!' : 'Falha ao publicar.')
      );
    } catch (err) {
      debugError('Publish', 'Erro de conexão com /api/roblox/publish', err);
      flashNotice(false, 'Erro de conexão com o servidor local.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDownload = () => {
    const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Kingshot_Reino.rbxlx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedDef = selectedPlotId ? getPlotDef(selectedPlotId) : undefined;
  const displayKingdom = visitingTarget ? visitingTarget.state : kingdom;
  const displaySpec = useMemo(
    () => (visitingTarget ? buildKingdomSceneSpec(visitingTarget.state) : spec),
    [visitingTarget, spec]
  );
  const displayTotals = useMemo(
    () => (visitingTarget ? computeKingdomTotals(visitingTarget.state) : totals),
    [visitingTarget, totals]
  );
  const displayRates = visitingTarget ? computeResourceRatesPerMinute(visitingTarget.state) : resourceRates;
  const displayKeepLv = displayKingdom.plots.centro?.level ?? 1;
  const displayWallTier = Math.max(1, getVisualTier(displayKingdom.wallLevel || displayKeepLv));

  const selectedRt = selectedDef ? kingdom.plots[selectedDef.id] : undefined;
  const cutawayPlot =
    selectedDef &&
    !visitingMode &&
    hasCutawayInterior(selectedDef.kind) &&
    // Com a janela do Castelo aberta, ele aparece inteiro (dá para ver o próximo visual)
    !(selectedDef.kind === 'keep' && keepWindow) &&
    (selectedRt?.level ?? 0) > 0 &&
    !selectedRt?.construction
      ? {
          id: selectedDef.id,
          kind: selectedDef.kind,
          levels: getEffectiveFurnitureLevels(selectedDef.kind, selectedRt),
        }
      : null;

  // Em obra, o Quartel não tem interior: a janela é o que mostra o andamento e o cancelar
  const showBarracksWindow =
    selectedDef?.kind === 'barracks' &&
    (selectedRt?.level ?? 0) > 0 &&
    (barracksTab !== null || Boolean(selectedRt?.construction));

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {worldOpen ? (
        <WorldViewport
          initialClockTime={clockTime}
          cityLevel={displayKeepLv}
          armyPower={armyPower(displayKingdom.troops)}
          kingdom={displayKingdom}
          marches={displayKingdom.marches}
          restingNodes={displayKingdom.restingNodes}
          nowMs={nowMs}
          onGather={handleGather}
          onClockUpdate={setClockTime}
          onExit={handleCloseWorld}
          onVisitCastle={handleVisitCastleFromWorld}
          restoreView={worldReturn}
          onOpenTroops={handleOpenTroopsFromWorld}
          onNotice={flashNotice}
        />
      ) : (
        <BaseplateViewport
          spec={displaySpec}
          activePreset={activePreset}
          presetVersion={presetVersion}
          activeZone={viewZone}
          isModalOpen={Boolean(selectedPlotId)}
          timeJump={timeJump}
          constructionBadges={visitingMode ? [] : constructionBadges}
          onboardingTarget={onboardingTarget}
          previewPlacement={selectedPlotId && !visitingMode ? previewPlacement : null}
          cutawayPlot={cutawayPlot}
          nowMs={nowMs}
          onClockUpdate={setClockTime}
          onZoneChange={setViewZone}
          onPickPlot={(id) => {
            if (visitingMode) return;
            setBarracksTab(null);
            setKeepWindow(false);
            setSelectedPlotId(id);
            const def = getPlotDef(id);
            const rt = kingdom.plots[id];
            const opensHall = (rt?.level ?? 0) > 0 && !rt?.construction;
            if (def) selectPreset(getPlotFocusCamera(id, def.x, def.z, def.kind, opensHall));
          }}
        />
      )}

      {/* Kingshot dark-umber top HUD bar matching reference screenshot 1:1 */}
      <header className="fixed top-2 left-3 right-3 z-40 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {!visitingMode ? (
          <div
            data-testid="iron-hud-bar"
            className="pointer-events-auto flex items-center gap-3 h-[48px] pl-1.5 pr-4 rounded-[10px] bg-[#3b3124]/95 border-[2px] border-[#241d15] text-[#fbf8ef] shadow-[0_6px_18px_rgba(18,13,8,0.45)] backdrop-blur-[2px]"
          >
            {/* Square framed medieval King portrait + tiny green HP bar tucked beneath */}
            <div className="relative flex flex-col items-center shrink-0">
              <div className="w-[40px] h-[40px] rounded-[7px] bg-[#f4efe1] border-[2px] border-[#d6c9a5] p-[2px] shadow-md overflow-hidden">
                <KingAvatarIcon className="w-full h-full rounded-[5px]" />
              </div>
              <div className="absolute -bottom-[4px] w-[36px] h-[5px] rounded-full bg-[#241d15] border border-[#5a4e3c] p-[0.5px] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#4dc25b] transition-all"
                  style={{ width: `${Math.max(10, Math.min(100, displayKingdom.keepHp))}%` }}
                />
              </div>
            </div>

            {/* Crisp bold white stats with Kingshot icons */}
            <div className="flex items-center gap-3 sm:gap-4 text-[13px] font-black tabular-nums tracking-tight whitespace-nowrap">
              <span
                className="inline-flex items-center gap-1.5"
                title={`Comida · Produção automática: +${displayRates.foodPerMin}/min`}
              >
                <FoodIcon className="w-[17px] h-[17px] shrink-0" />
                <span>{formatCompactGold(displayKingdom.food)}</span>
                {displayRates.foodPerMin > 0 && (
                  <span className="hidden xl:inline text-[10px] font-bold text-[#9de07c]">
                    +{displayRates.foodPerMin}/m
                  </span>
                )}
              </span>

              <span
                className="inline-flex items-center gap-1.5"
                title="População alocada / Capacidade"
              >
                <PopIcon className="w-[17px] h-[17px] shrink-0" />
                <span>
                  {displayTotals.population}/{displayTotals.populationCap}
                </span>
              </span>

              <span
                className="inline-flex items-center gap-1.5"
                title={`Ouro · Produção automática: +${displayRates.goldPerMin}/min`}
              >
                <GoldCoinIcon className="w-[17px] h-[17px] shrink-0" />
                <span>{formatCompactGold(displayKingdom.gold)}</span>
                {displayRates.goldPerMin > 0 && (
                  <span className="hidden xl:inline text-[10px] font-bold text-[#f4cf6a]">
                    +{displayRates.goldPerMin}/m
                  </span>
                )}
              </span>

              <span
                className="inline-flex items-center gap-1.5"
                title="Poder total do reino"
              >
                <PowerFistIcon className="w-[17px] h-[17px] shrink-0" />
                <span>{formatGroupedStat(displayTotals.power)}</span>
              </span>

              <span className="hidden lg:inline-flex items-center gap-1.5 pl-3 border-l border-[#6b5b43]/70 text-[11px] font-extrabold text-[#e4d9be]">
                <span>Castelo {displayKeepLv}</span>
                <span className="text-[#9e8e70]">·</span>
                <span>Muralha {displayWallTier}/5</span>
              </span>
            </div>
          </div>
        ) : (
          <div
            data-testid="visit-mode-banner"
            className="pointer-events-auto flex items-center gap-3 h-[44px] px-3.5 rounded-[9px] bg-[#f2ede0] border-[2px] border-[#3d3428] text-[#2f261b] shadow-lg"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#6e7e34] shrink-0" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 text-xs font-black whitespace-nowrap">
              <Eye className="w-3.5 h-3.5 text-[#5b7433] shrink-0" />
              Visitando: {visitingTarget?.name ?? WEB_DEMO_PLAYER_NAME} · Castelo {displayKeepLv} · Muralha {displayWallTier}/5 · Somente leitura
            </span>
            <button
              type="button"
              onClick={handleExitVisitMode}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-md bg-[#6e7e34] hover:bg-[#5d6c2b] border border-[#4a5422] text-white text-xs font-extrabold cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {visitingTarget?.returnToWorld ? 'Voltar p/ Mundo' : 'Voltar p/ base'}
            </button>
          </div>
        )}

      </header>

      {/* Active construction/maintenance queue strip */}
      {!visitingMode && !worldOpen && activeBuilds.length > 0 && (
        <aside
          data-testid="active-builds-strip"
          className="fixed top-[66px] left-3 z-10 flex flex-col gap-1.5 pointer-events-auto max-w-[272px]"
        >
          <div className="px-2.5 py-0.5 rounded-md bg-[#3b3124]/92 border border-[#241d15] text-[10px] font-extrabold text-[#f2ede0] inline-flex items-center justify-between gap-2 w-fit shadow-sm">
            <span>Obras ativas</span>
            <span className="tabular-nums text-[#f4cf6a]">
              {activeBuilds.length}/{getMaxBuilders(kingdom)}
            </span>
          </div>
          {activeBuilds.map((b) => {
            const remSec = Math.max(0, (b.endsAt - nowMs) / 1000);
            const pctFloat = getConstructionProgress(b.startedAt, b.endsAt, nowMs) * 100;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  const def = getPlotDef(b.id);
                  if (!def) return;
                  setViewZone(def.zone ?? 'base');
                  setBarracksTab(null);
                  setKeepWindow(true);
                  setSelectedPlotId(b.id);
                  selectPreset(getPlotFocusCamera(b.id, def.x, def.z, def.kind));
                }}
                className="w-full text-left rounded-[8px] bg-[#f2ede0]/96 hover:bg-[#fbf8ef] border-[2px] border-[#3d3428] px-2.5 py-1.5 text-[#3a3124] shadow-md cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Hammer className="w-3 h-3 text-[#8d9d49] shrink-0" />
                    <span className="truncate">
                      {b.label} → Nv {b.targetLevel}
                    </span>
                  </span>
                  <span className="tabular-nums text-[#8a6016] shrink-0">
                    {formatCountdownClock(remSec)}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#cfc5aa] overflow-hidden mt-1">
                  <div
                    className="h-full bg-[#8d9d49] transition-[width] duration-1000 ease-linear"
                    style={{ width: `${Math.max(2, pctFloat)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </aside>
      )}

      {/* Mandatory Base resource onboarding guide strip (parchment + olive + gold accent) */}
      {!visitingMode && !worldOpen && !previewExpanded && !selectedPlotId && !afkBanner && onboarding.active && onboardingFocusDef && (
        <div
          data-testid="onboarding-hud-banner"
          className="fixed top-[64px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3.5 py-2 rounded-[9px] bg-[#f2ede0]/96 border-[2px] border-[#3d3428] text-[#3a3124] shadow-[0_6px_18px_rgba(18,13,8,0.35)] max-w-[92vw]"
        >
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#e3a31e] animate-pulse shrink-0" />
          <div className="text-[11px] font-extrabold leading-snug whitespace-nowrap">
            <span>
              Primeiros passos ({onboarding.completedCount}/{onboarding.totalCount}):
            </span>{' '}
            <span className="text-[#7e5410]">
              {onboarding.activeBuildId
                ? `Construindo ${onboardingFocusDef.label}...`
                : `Construa ${onboardingFocusDef.label}`}
            </span>
          </div>
          <button
            type="button"
            data-testid="onboarding-focus-btn"
            onClick={() => {
              setViewZone('base');
              setBarracksTab(null);
              setKeepWindow(true);
              setSelectedPlotId(onboardingFocusDef.id);
              selectPreset(
                getPlotFocusCamera(
                  onboardingFocusDef.id,
                  onboardingFocusDef.x,
                  onboardingFocusDef.z,
                  onboardingFocusDef.kind
                )
              );
            }}
            className="h-[26px] px-3 rounded-md bg-[#8d9d49] hover:bg-[#7b8a3d] border border-[#4a5422] text-white text-[10px] font-black shrink-0 cursor-pointer transition-colors"
          >
            {onboarding.activeBuildId ? 'Ver obra' : 'Construir'}
          </button>
        </div>
      )}

      {/* Offline / AFK 12h return summary modal */}
      {!visitingMode && !worldOpen && afkBanner && (
        <AfkReturnModal
          report={afkBanner}
          state={kingdom}
          onConfirm={() => setAfkBanner(null)}
          onAction={handleAfkRecommendationAction}
        />
      )}

      {/* Warm parchment & umber bottom-left preview & Roblox publish utilities */}
      {!visitingMode && !worldOpen && !selectedPlotId && (
        <button
          type="button"
          data-testid="world-open-btn"
          onClick={handleOpenWorld}
          aria-disabled={!worldUnlocked}
          className={`fixed bottom-3 right-3 z-20 flex items-center gap-1.5 h-[52px] px-4 rounded-[9px] border-[2px] border-[#3d3428] text-[#2c2318] text-[14px] font-black cursor-pointer shadow-[0_4px_12px_rgba(18,13,8,0.35)] transition-colors ${
            worldUnlocked ? 'bg-[#d6c9a5] hover:bg-[#e5d9b8]' : 'bg-[#aca594]'
          }`}
        >
          {worldUnlocked ? <MapIcon className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          {worldUnlocked ? (
            'Mundo'
          ) : (
            <span className="flex flex-col items-start leading-tight">
              <span>Mundo</span>
              <span className="text-[11px]">Castelo Nv {WORLD_UNLOCK_KEEP_LEVEL}</span>
            </span>
          )}
        </button>
      )}

      <footer className={`fixed bottom-3 left-3 z-10 flex-wrap items-center gap-1.5 max-w-[calc(100vw-140px)] ${worldOpen ? 'hidden' : 'flex'}`}>
        <div className="flex items-center p-0.5 rounded-[7px] bg-[#f2ede0]/95 border-[1.8px] border-[#3d3428] text-[11px] font-extrabold shadow-md">
          <button
            type="button"
            onClick={() => switchStage('starter')}
            aria-pressed={!previewExpanded && kingdom.stage === 'starter'}
            className={`px-2 py-1 rounded-[5px] cursor-pointer transition-colors ${
              !previewExpanded && kingdom.stage === 'starter'
                ? 'bg-[#3b3124] text-[#fbf8ef]'
                : 'text-[#3a3124] hover:bg-[#e1d8c1]'
            }`}
          >
            Inicial
          </button>
          <button
            type="button"
            onClick={() => switchStage('expanded')}
            aria-pressed={previewExpanded}
            className={`px-2 py-1 rounded-[5px] cursor-pointer transition-colors ${
              previewExpanded
                ? 'bg-[#8d9d49] text-white'
                : 'text-[#3a3124] hover:bg-[#e1d8c1]'
            }`}
          >
            Prévia Est. 5
          </button>
        </div>

        <button
          type="button"
          data-testid="time-cycle-btn"
          title="Ciclo real: 10 min dia / 10 min noite. Clique para pré-visualizar."
          onClick={cycleTimePreview}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] bg-[#f2ede0]/95 hover:bg-[#fbf8ef] border-[1.8px] border-[#3d3428] text-[#3a3124] text-[11px] font-extrabold tabular-nums cursor-pointer shadow-md"
        >
          {(() => {
            const p = getDayNightLighting(clockTime).phase;
            if (p === 'noite') return <Moon className="w-3.5 h-3.5 text-[#4f6d8a]" />;
            if (p === 'entardecer') return <Sunset className="w-3.5 h-3.5 text-[#b56424]" />;
            if (p === 'amanhecer') return <Sunrise className="w-3.5 h-3.5 text-[#b57a1c]" />;
            return <Sun className="w-3.5 h-3.5 text-[#b8861e]" />;
          })()}
          <span>{formatClockTime(clockTime)}</span>
          <span className="text-[#6f624c]">{getDayNightLighting(clockTime).phaseLabel}</span>
        </button>

        <button
          type="button"
          onClick={handleDownload}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[#f2ede0]/95 hover:bg-[#fbf8ef] border-[1.8px] border-[#3d3428] text-[#3a3124] text-[11px] font-bold cursor-pointer shadow-md"
        >
          <Download className="w-3.5 h-3.5" />
          <span>.rbxlx</span>
        </button>

        <button
          type="button"
          disabled={publishing || !status?.configured}
          onClick={() => void handlePublish()}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[#8d9d49] hover:bg-[#7b8a3d] disabled:opacity-45 border-[1.8px] border-[#454f1f] text-white text-[11px] font-extrabold cursor-pointer shadow-md"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{publishing ? 'Publicando...' : 'Publicar no Roblox'}</span>
        </button>

        {status?.placeId && (
          <a
            href={`https://www.roblox.com/games/${status.placeId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] bg-[#f2ede0]/95 hover:bg-[#fbf8ef] border-[1.8px] border-[#3d3428] text-[#3a3124] text-[11px] font-extrabold cursor-pointer shadow-md"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir</span>
          </a>
        )}
      </footer>

      {notice && (
        <div
          role="status"
          className={`fixed bottom-[120px] sm:bottom-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-[9px] text-xs font-extrabold shadow-lg border-[2px] ${
            notice.ok
              ? 'bg-[#f2ede0]/96 border-[#3d3428] text-[#3a3124]'
              : 'bg-[#f7e1df]/96 border-[#8b302b] text-[#6a1f1b]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {selectedDef && selectedDef.kind === 'leaderboard' && (
        <LeaderboardModal
          state={kingdom}
          onClose={closeModalAndReturnToZone}
          onGoToKeep={handleGoToKeep}
          demoPlayer={{
            id: WEB_DEMO_PLAYER_ID,
            name: WEB_DEMO_PLAYER_NAME,
            state: WEB_DEMO_PLAYER_KINGDOM,
          }}
          onVisitDemoPlayer={handleVisitFromLeaderboard}
        />
      )}

      {selectedDef && selectedDef.kind === 'alliance' && (
        <AllianceModal
          state={kingdom}
          onClose={closeModalAndReturnToZone}
          onGoToKeep={handleGoToKeep}
          onCreateAlliance={handleCreateAlliance}
          onLeaveAlliance={handleLeaveAlliance}
          onDonateAlliance={handleDonateAlliance}
        />
      )}

      {selectedDef && showBarracksWindow && (
          <BarracksModal
            key={`${selectedDef.id}-${barracksTab}`}
            def={selectedDef}
            state={kingdom}
            nowMs={nowMs}
            initialTab={barracksTab ?? 'detalhes'}
            onBackToInterior={selectedRt?.construction ? undefined : () => setBarracksTab(null)}
            onClose={closeModalAndReturnToZone}
            onTrainBatch={handleTrainTroopBatch}
            onUpgrade={handleBuildOrUpgrade}
            onCancelConstruction={handleCancelConstruction}
            onFocusPlot={(targetId) => {
              const def = getPlotDef(targetId);
              if (!def) return;
              setViewZone(def.zone ?? 'base');
              setBarracksTab(null);
              setKeepWindow(true);
              setSelectedPlotId(targetId);
              selectPreset(getPlotFocusCamera(targetId, def.x, def.z, def.kind));
            }}
          />
        )}

      {selectedDef &&
        selectedDef.kind !== 'leaderboard' &&
        selectedDef.kind !== 'alliance' &&
        !showBarracksWindow && (
          <PlotModal
            def={selectedDef}
            state={kingdom}
            nowMs={nowMs}
            onClose={closeModalAndReturnToZone}
            onBuildTower={handleBuildTower}
            onBuildResource={handleBuildResource}
            onBuildOrUpgrade={handleBuildOrUpgrade}
            onUpgradeFurniture={handleUpgradeFurniture}
            onOpenBarracks={(tab) => setBarracksTab(tab)}
            keepWindowOpen={keepWindow}
            onKeepWindow={(open) => {
              setKeepWindow(open);
              selectPreset(
                getPlotFocusCamera(selectedDef.id, selectedDef.x, selectedDef.z, selectedDef.kind, !open)
              );
            }}
            onCancelConstruction={handleCancelConstruction}
            onSellPlot={handleSellPlot}
            onGoToKeep={handleGoToKeep}
            onFocusPlot={(targetId) => {
              const def = getPlotDef(targetId);
              if (!def) return;
              setViewZone(def.zone ?? 'base');
              setBarracksTab(null);
              setKeepWindow(true);
              setSelectedPlotId(targetId);
              selectPreset(getPlotFocusCamera(targetId, def.x, def.z, def.kind));
            }}
            onPreviewPlacementChange={setPreviewPlacement}
          />
        )}

      <TransitionScreen
        runId={screenRun.id}
        label={screenRun.label}
        onCovered={() => {
          const fn = pendingSwapRef.current;
          pendingSwapRef.current = null;
          fn?.();
        }}
      />

      <div className="rotate-hint" role="alertdialog">
        Gire o aparelho para jogar na horizontal
      </div>
    </div>
  );
}
