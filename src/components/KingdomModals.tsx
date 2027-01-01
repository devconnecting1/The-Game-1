import React, { useEffect, useRef, useState } from 'react';
import { Clock, Flame, Globe, Hammer, Info, Lock, Shield, Trash2, Trophy, User, Users, Utensils, X, AlertTriangle } from 'lucide-react';
import {
  formatCountdownClock,
  formatDurationCompact,
  getBandLabelForTargetLevel,
  getConstructionProgress,
} from '../game/constructionTimers';
import {
  getEffectiveFurnitureLevels,
  getFurnitureUpgradeCostGold,
  getInteriorCompletionPct,
  getInteriorItems,
  getInteriorResidents,
  getKeepOverviewStats,
  hasCutawayInterior,
  type InteriorKind,
  type FurnitureStatRow,
} from '../game/buildingInteriors';
import {
  ALLIANCE_UNLOCK_KEEP_LEVEL,
  computeKingdomTotals,
  getActiveConstructionsList,
  getAllianceBonusPercent,
  getPlotProductionPerMinute,
  getMandatoryResourceOnboarding,
  getMaxBuilders,
  getOnboardingBlockReason,
  getPlotConstructionDurationSeconds,
  getPlotDef,
  getPlotSellLockReason,
  getPlotSellRefund,
  getUpgradeCost,
  getVisualTier,
  GLOBAL_AREA_UNLOCK_KEEP_LEVEL,
  isAllianceUnlocked,
  isGlobaisUnlocked,
  isSellablePlot,
  isTerrenoUnlocked,
  RESOURCE_PLOT_SPECS,
  TERRENO_UNLOCK_KEEP_LEVEL,
  TOWER_SPECS,
  TROOP_SPECS,
  type KingdomState,
  type PlotDefinition,
  type ResourceBuildingKind,
  type TowerType,
  type TroopType,
} from '../game/kingdomState';
import { shouldCloseOnBackdropClick } from '../game/modalInteraction';
import type { PreviewPlacementSpec } from './BaseplateViewport';
import { BuildingPreviewThumb, FurniturePreviewThumb } from './BuildingPreviewThumb';
import {
  FurnitureCornerBrackets,
  KeepPerkIcon,
  StatHeartIcon,
  StatShieldIcon,
  StatSwordIcon,
} from './InteriorIcons';
import { GoldCoinIcon, SelectionCornerBrackets } from './KingshotIcons';

interface ModalShellProps {
  titleId: string;
  title: string;
  onClose: () => void;
  /** Places card slightly higher so the staked plot & 3D ghost preview stay visible below it. */
  liftForPreview?: boolean;
  children: React.ReactNode;
}


/**
 * Kingshot parchment / taupe-olive / dark-umber dialog shell matching the reference
 * screenshot 1:1. Ignores ghost clicks synthesized from a preceding canvas tap.
 */
const ModalShell: React.FC<ModalShellProps> = ({
  titleId,
  title,
  onClose,
  liftForPreview = false,
  children,
}) => {
  const openedAtRef = useRef(0);
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    openedAtRef.current = performance.now();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleBackdropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownOnBackdropRef.current = e.target === e.currentTarget;
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const canClose = shouldCloseOnBackdropClick({
      targetIsBackdrop: e.target === e.currentTarget,
      pointerDownOnBackdrop: pointerDownOnBackdropRef.current,
      elapsedSinceOpenMs: performance.now() - openedAtRef.current,
    });
    pointerDownOnBackdropRef.current = false;
    if (canClose) onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={`fixed inset-0 z-30 flex justify-center bg-[#1c1710]/16 px-4 ${
        liftForPreview ? 'items-start pt-[74px] sm:pt-[86px]' : 'items-center pb-10'
      }`}
      onPointerDown={handleBackdropPointerDown}
      onClick={handleBackdropClick}
    >
      <div
        className="relative w-full max-w-[492px] overflow-hidden rounded-[10px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.42)] text-[#3a3124]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center justify-center bg-[#b4a688] border-b-[2px] border-[#8c7f62] px-11 py-2.5">
          <h2
            id={titleId}
            className="text-[16px] font-black tracking-tight text-[#2f271b] text-center leading-tight"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-[28px] h-[28px] flex items-center justify-center rounded-md bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4 stroke-[2.6]" />
          </button>
        </div>
        <div className="p-3.5">{children}</div>
      </div>
    </div>
  );
};

interface PlotModalProps {
  def: PlotDefinition;
  state: KingdomState;
  nowMs?: number;
  onClose: () => void;
  onBuildTower: (plotId: string, towerType: TowerType) => void;
  onBuildResource: (plotId: string, resourceKind: ResourceBuildingKind) => void;
  onBuildOrUpgrade: (plotId: string) => void;
  onUpgradeFurniture?: (plotId: string, furnitureId: string) => void;
  /** Quartel: abre a janela de tropas a partir do painel do interior. */
  onOpenBarracks?: (tab: 'detalhes' | 'treinar') => void;
  /** Castelo: `true` mostra a janela (status e evoluir) em vez do Salão do Trono. */
  keepWindowOpen?: boolean;
  onKeepWindow?: (open: boolean) => void;
  onCancelConstruction?: (plotId: string) => void;
  onSellPlot: (plotId: string) => void;
  onGoToKeep: () => void;
  onFocusPlot?: (plotId: string) => void;
  onPreviewPlacementChange?: (spec: PreviewPlacementSpec | null) => void;
}

const TOWER_RECO: Record<TowerType, string> = {
  arrow: 'Recomendada · Rápida',
  ballista: 'Longo alcance',
  cannon: 'Dano em área',
};

const RESOURCE_RECO: Record<ResourceBuildingKind, string> = {
  windmill: 'Comida + Ouro',
  sawmill: 'Recomendada · Ouro',
  smelter: 'Maior Ouro + Poder',
};

const StatRowIcon: React.FC<{ kind: FurnitureStatRow['kind'] }> = ({ kind }) => {
  if (kind === 'time') return <Clock className="w-3.5 h-3.5 text-[#7a4b2a] shrink-0" />;
  if (kind === 'attr') return <Flame className="w-3.5 h-3.5 text-[#c9563c] shrink-0" />;
  if (kind === 'prod') return <Utensils className="w-3.5 h-3.5 text-[#b57c1d] shrink-0" />;
  return <GoldCoinIcon className="w-3.5 h-3.5 shrink-0" />;
};

/** Unified Kingshot-style modal matching the Google Play Store & in-game reference screenshots. */
export const PlotModal: React.FC<PlotModalProps> = ({
  def,
  state,
  nowMs,
  onClose,
  onBuildTower,
  onBuildResource,
  onBuildOrUpgrade,
  onUpgradeFurniture,
  onOpenBarracks,
  keepWindowOpen,
  onKeepWindow,
  onCancelConstruction,
  onSellPlot,
  onGoToKeep,
  onFocusPlot,
  onPreviewPlacementChange,
}) => {
  const [confirmSellPlotId, setConfirmSellPlotId] = useState<string | null>(null);
  const [confirmCancelPlotId, setConfirmCancelPlotId] = useState<string | null>(null);
  const [selectedTower, setSelectedTower] = useState<TowerType>('arrow');
  const [selectedResource, setSelectedResource] = useState<ResourceBuildingKind>('windmill');
  const [interiorTab, setInteriorTab] = useState<'mobilia' | 'residentes'>('mobilia');
  const [selectedFurnByPlot, setSelectedFurnByPlot] = useState<Record<string, string>>({});
  const [showOuterUpgradePlotId, setShowOuterUpgradePlotId] = useState<string | null>(null);
  const confirmSell = confirmSellPlotId === def.id;
  const confirmCancel = confirmCancelPlotId === def.id;
  const rt = state.plots[def.id] ?? { level: 0 };
  const isLockedTerreno = def.zone === 'terreno' && !isTerrenoUnlocked(state);
  const keepLv = state.plots.centro?.level ?? 1;
  const activeBuilds = getActiveConstructionsList(state);
  const maxBuilders = getMaxBuilders(state);
  const isBuilderBusy = !rt.construction && activeBuilds.length >= maxBuilders;
  const busyBuild = isBuilderBusy ? activeBuilds[0] : null;
  const busyRemSec = busyBuild
    ? Math.max(0, (busyBuild.endsAt - (nowMs ?? busyBuild.startedAt)) / 1000)
    : 0;

  const onboarding = getMandatoryResourceOnboarding(state);
  const onboardingFocusDef = onboarding.focusPlotId ? getPlotDef(onboarding.focusPlotId) : undefined;
  const onboardingBlockMsg =
    !rt.construction && !isBuilderBusy
      ? getOnboardingBlockReason(state, def.id, rt.level === 0 ? 'build' : 'upgrade')
      : null;
  const isOnboardingBlocked = Boolean(onboardingBlockMsg);
  const isOnboardingTarget =
    onboarding.active && onboarding.nextTargetId === def.id && rt.level === 0 && !rt.construction;

  const isUnbuiltTower = def.kind === 'tower' && rt.level === 0;
  const isUnbuiltResourcePlot = Boolean(def.customizableResource) && rt.level === 0;

  // Broadcast live 3D ghost placement preview directly onto the ground plot below the modal
  useEffect(() => {
    if (!onPreviewPlacementChange) return;
    if (isLockedTerreno || rt.construction) {
      onPreviewPlacementChange(null);
      return;
    }
    // Com o interior aberto não há prévia por cima: ela taparia os móveis
    const showingHall =
      hasCutawayInterior(def.kind) &&
      rt.level > 0 &&
      showOuterUpgradePlotId !== def.id &&
      !(def.kind === 'keep' && keepWindowOpen);
    if (showingHall) {
      onPreviewPlacementChange(null);
      return;
    }
    if (isUnbuiltTower) {
      onPreviewPlacementChange({
        def,
        kind: 'tower',
        level: 1,
        towerType: selectedTower,
      });
      return;
    }
    if (isUnbuiltResourcePlot) {
      onPreviewPlacementChange({
        def,
        kind: selectedResource,
        level: 1,
        resourceKind: selectedResource,
      });
      return;
    }
    if (rt.level === 0) {
      onPreviewPlacementChange({
        def,
        kind: def.kind,
        level: 1,
      });
      return;
    }
    // For upgrades crossing into a new visual tier, show next-tier ghost preview
    const curTier = getVisualTier(rt.level);
    const nextLv = Math.min(def.maxLevel, rt.level + 1);
    if (getVisualTier(nextLv) > curTier) {
      onPreviewPlacementChange({
        def,
        kind: def.customizableResource && rt.resourceKind ? rt.resourceKind : def.kind,
        level: nextLv,
        towerType: rt.towerType,
        resourceKind: rt.resourceKind,
      });
      return;
    }
    onPreviewPlacementChange(null);
  }, [
    def,
    isLockedTerreno,
    isUnbuiltResourcePlot,
    isUnbuiltTower,
    onPreviewPlacementChange,
    rt.construction,
    rt.level,
    rt.resourceKind,
    rt.towerType,
    selectedResource,
    selectedTower,
    showOuterUpgradePlotId,
    keepWindowOpen,
  ]);

  useEffect(() => {
    return () => {
      onPreviewPlacementChange?.(null);
    };
  }, [onPreviewPlacementChange]);

  const onboardingBanner = onboardingBlockMsg ? (
    <div
      data-testid="onboarding-block-warning"
      className="w-full rounded-lg bg-[#efe2bf] border-[1.5px] border-[#b7892e] px-2.5 py-2 mb-2.5 flex items-center justify-between gap-2 text-left"
    >
      <div className="flex items-start gap-2 min-w-0">
        <Lock className="w-4 h-4 text-[#8c5d12] shrink-0 mt-0.5" />
        <div className="leading-tight min-w-0">
          <div className="text-[11px] font-extrabold text-[#4f340a]">
            Primeiros passos obrigatório ({onboarding.completedCount}/{onboarding.totalCount})
          </div>
          <div className="text-[10px] font-semibold text-[#664a1c]">{onboardingBlockMsg}</div>
        </div>
      </div>
      {onFocusPlot && onboarding.focusPlotId && onboarding.focusPlotId !== def.id && (
        <button
          type="button"
          onClick={() => onFocusPlot(onboarding.focusPlotId!)}
          className="h-[26px] px-2.5 rounded-md bg-[#8d9c48] hover:bg-[#7b893d] border border-[#4f5827] text-white text-[10px] font-extrabold shrink-0 cursor-pointer transition-colors"
        >
          Ir para {onboardingFocusDef?.label.split(' ')[0] ?? 'obra'}
        </button>
      )}
    </div>
  ) : isOnboardingTarget ? (
    <div
      data-testid="onboarding-target-notice"
      className="w-full rounded-md bg-[#ece1c1] border border-[#c39a3f] px-2.5 py-1.5 mb-2.5 flex items-center justify-between gap-2 text-left"
    >
      <span className="text-[11px] font-extrabold text-[#543a0c]">
        Passo {onboarding.stepNumber}/{onboarding.totalCount} · Construção obrigatória de recurso
      </span>
      <span className="text-[10px] font-bold text-[#7d5a16] shrink-0">Renda contínua</span>
    </div>
  ) : null;

  const builderBusyBanner = busyBuild ? (
    <div
      data-testid="builder-busy-warning"
      className="w-full rounded-lg bg-[#efe2bf] border-[1.5px] border-[#b7892e] px-2.5 py-2 mb-2.5 flex items-center justify-between gap-2 text-left"
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertTriangle className="w-4 h-4 text-[#8c5d12] shrink-0 mt-0.5" />
        <div className="leading-tight min-w-0">
          <div className="text-[11px] font-extrabold text-[#4f340a]">
            Construtor ocupado ({activeBuilds.length}/{maxBuilders})
          </div>
          <div className="text-[10px] font-semibold text-[#664a1c] truncate">
            {busyBuild.label} · {formatCountdownClock(busyRemSec)} · 1 obra por vez
          </div>
        </div>
      </div>
      {onFocusPlot && (
        <button
          type="button"
          onClick={() => onFocusPlot(busyBuild.plotId)}
          className="h-[26px] px-2.5 rounded-md bg-[#5e6e48] hover:bg-[#4f5d3c] border border-[#323c26] text-white text-[10px] font-bold shrink-0 cursor-pointer transition-colors"
        >
          Ver obra
        </button>
      )}
    </div>
  ) : null;

  // Locked outer plot modal (requires Keep Lv 10)
  if (isLockedTerreno) {
    return (
      <ModalShell
        titleId="locked-terreno-title"
        title={`${def.label} · Bloqueado`}
        onClose={onClose}
      >
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="w-11 h-11 rounded-full bg-[#e3dac2] border-2 border-[#a89977] flex items-center justify-center text-[#524633]">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold text-[#4a3f2f] max-w-[340px]">
            Evolua o Centro da Vila até o <strong>Nível {TERRENO_UNLOCK_KEEP_LEVEL}</strong> para
            liberar os 6 lotes externos (Moinho, Serraria ou Fundição).
          </p>
          <span className="text-[11px] font-extrabold tabular-nums text-[#5c4f38]">
            Progresso do Castelo: {keepLv}/{TERRENO_UNLOCK_KEEP_LEVEL}
          </span>
          <button
            type="button"
            onClick={onGoToKeep}
            className="w-[74%] h-[42px] rounded-lg bg-[#8c9b49] hover:bg-[#7b893e] text-white text-xs font-extrabold border-2 border-[#4d5627] cursor-pointer transition-colors shadow-sm"
          >
            Ir para o Castelo
          </button>
        </div>
      </ModalShell>
    );
  }

  // Active construction / maintenance / upgrade progress card
  if (rt.construction) {
    const c = rt.construction;
    const currentNow = nowMs ?? c.startedAt;
    const remainingSec = Math.max(0, (c.endsAt - currentNow) / 1000);
    const pctFloat = getConstructionProgress(c.startedAt, c.endsAt, currentNow) * 100;
    const pct = Math.round(pctFloat);
    const pendingTowerSpec = c.pendingTowerType ? TOWER_SPECS[c.pendingTowerType] : null;
    const pendingResSpec = c.pendingResourceKind ? RESOURCE_PLOT_SPECS[c.pendingResourceKind] : null;
    const labelName = pendingTowerSpec
      ? pendingTowerSpec.name
      : pendingResSpec
        ? pendingResSpec.name
        : def.label;
    const isInitialBuild = rt.level === 0;
    const bandLabel = getBandLabelForTargetLevel(c.targetLevel);
    const previewKind =
      def.customizableResource && c.pendingResourceKind ? c.pendingResourceKind : def.kind;
    return (
      <ModalShell
        titleId="plot-modal-title"
        title={isInitialBuild ? `Construindo ${labelName}` : `Evoluindo ${labelName}`}
        onClose={onClose}
        liftForPreview
      >
        <div className="flex flex-col items-center gap-3">
          <div
            data-testid="construction-progress-card"
            className="w-full rounded-lg bg-[#faf7ee] border-[1.8px] border-[#b5a788] p-3 flex items-center gap-3 shadow-inner"
          >
            <div className="relative w-[76px] h-[76px] shrink-0 rounded-md bg-[#f1ecde] border border-[#c7baa0] p-1">
              <BuildingPreviewThumb
                kind={previewKind}
                level={c.targetLevel}
                towerType={c.pendingTowerType ?? rt.towerType}
                resourceKind={c.pendingResourceKind ?? rt.resourceKind}
                size={160}
                alt={`Preview de ${labelName}`}
              />
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 rounded bg-[#c8912a] text-white flex items-center justify-center shrink-0">
                    <Hammer className="w-3.5 h-3.5" />
                  </div>
                  <div className="leading-tight min-w-0">
                    <div className="text-xs font-extrabold text-[#3a3124] truncate">
                      {isInitialBuild ? `Nível ${c.targetLevel}` : `Nv ${rt.level} → ${c.targetLevel}`}
                    </div>
                    <div className="text-[10px] font-semibold text-[#6b5d44]">{bandLabel}</div>
                  </div>
                </div>
                <div className="text-right leading-tight shrink-0">
                  <div
                    data-testid="construction-countdown"
                    className="text-sm font-black tabular-nums text-[#3f3424]"
                  >
                    {remainingSec <= 0 ? 'Concluindo...' : formatCountdownClock(remainingSec)}
                  </div>
                  <div className="text-[10px] font-bold text-[#6e5e44] tabular-nums">{pct}%</div>
                </div>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#dad0b8] overflow-hidden border border-[#a89a7a]/70">
                <div
                  className="h-full bg-[#c99124] transition-[width] duration-1000 ease-linear"
                  style={{ width: `${Math.max(2, pctFloat)}%` }}
                />
              </div>
            </div>
          </div>

          {!confirmCancel ? (
            <button
              type="button"
              data-testid="cancel-construction-btn"
              onClick={() => setConfirmCancelPlotId(def.id)}
              className="w-full h-[38px] rounded-lg bg-[#efd9d3] hover:bg-[#e5c6be] border-[1.5px] border-[#a85549]/70 text-[#6e241b] text-xs font-extrabold cursor-pointer transition-colors"
            >
              Cancelar obra (devolve {c.costGold} Ouro · {c.costFood} Comida)
            </button>
          ) : (
            <div data-testid="cancel-construction-confirm" className="w-full flex flex-col gap-1.5">
              <p className="text-[11px] font-bold text-[#6e241b] text-center">
                Tem certeza? O progresso será perdido e 100% dos recursos serão devolvidos.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="confirm-cancel-construction-btn"
                  onClick={() => {
                    setConfirmCancelPlotId(null);
                    onCancelConstruction?.(def.id);
                  }}
                  className="h-[36px] rounded-lg bg-[#a04136] hover:bg-[#89342a] text-white text-xs font-extrabold cursor-pointer transition-colors"
                >
                  Confirmar cancelamento
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancelPlotId(null)}
                  className="h-[36px] rounded-lg bg-[#dfd6be] hover:bg-[#d2c7ab] border border-[#9f9174] text-[#3a3124] text-xs font-bold cursor-pointer transition-colors"
                >
                  Voltar
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalShell>
    );
  }

  // Empty defense tower selector — EXACT match to the Google Play Store reference image!
  if (isUnbuiltTower) {
    const types: TowerType[] = ['arrow', 'ballista', 'cannon'];
    const activeSpec = TOWER_SPECS[selectedTower];
    const affordable = state.gold >= activeSpec.cost.gold && state.food >= activeSpec.cost.food;
    const durationSec = getPlotConstructionDurationSeconds(def, 1, rt, selectedTower);
    return (
      <ModalShell
        titleId="tower-modal-title"
        title="Selecionar o Tipo de Torre de Defesa"
        onClose={onClose}
        liftForPreview
      >
        {builderBusyBanner}
        {onboardingBanner}
        <div className="grid grid-cols-3 gap-2.5">
          {types.map((t) => {
            const spec = TOWER_SPECS[t];
            const isSelected = selectedTower === t;
            return (
              <button
                key={t}
                type="button"
                data-testid={`select-tower-card-${t}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedTower(t)}
                className={`relative flex flex-col items-center justify-between gap-1 h-[168px] px-1.5 pt-2 pb-2.5 rounded-[4px] cursor-pointer transition-transform active:scale-[0.98] ${
                  isSelected
                    ? 'bg-[#fbf8ef] border-[1.5px] border-[#b7aa8e] text-[#3a3124] shadow-sm'
                    : 'bg-[#a49360] hover:bg-[#998957] border-[1.5px] border-[#e7dfca]/80 text-white'
                }`}
              >
                {isSelected && <SelectionCornerBrackets />}
                <div className="w-[116px] h-[116px] flex items-center justify-center">
                  <BuildingPreviewThumb
                    kind="tower"
                    level={1}
                    towerType={t}
                    size={260}
                    alt={spec.name}
                  />
                </div>
                <span
                  className={`text-[12px] font-black leading-tight text-center ${
                    isSelected ? 'text-[#3c3326]' : 'text-[#2f271b]'
                  }`}
                >
                  {spec.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused summary + confirm build CTA */}
        <div className="mt-3 pt-2.5 border-t border-[#d5cab2] flex items-center justify-between gap-3">
          <div className="leading-snug min-w-0">
            <div className="text-[11px] font-extrabold text-[#4b3f2b] truncate">
              {TOWER_RECO[selectedTower]} · DPS {activeSpec.dps} · {activeSpec.fireRate}
            </div>
            <div className="text-[11px] font-bold text-[#6e5d42] tabular-nums flex items-center gap-1.5">
              <span>
                {activeSpec.cost.gold} Ouro · {activeSpec.cost.food} Comida
              </span>
              <span className="text-[#a49576]">·</span>
              <span className="inline-flex items-center gap-0.5">
                <Clock className="w-3 h-3" />
                {formatDurationCompact(durationSec)}
              </span>
            </div>
          </div>
          <button
            type="button"
            data-testid="confirm-build-tower-btn"
            disabled={!affordable || isBuilderBusy || isOnboardingBlocked}
            onClick={() => onBuildTower(def.id, selectedTower)}
            className="h-[40px] px-4 rounded-md bg-[#6e7e34] hover:bg-[#5e6d2b] disabled:opacity-45 border-[2px] border-[#46501f] text-white text-xs font-black shrink-0 cursor-pointer transition-colors shadow-sm"
          >
            Construir
          </button>
        </div>
      </ModalShell>
    );
  }

  // Empty customizable outer "Terreno" plot selector — matching reference image + live 3D ghost preview!
  if (isUnbuiltResourcePlot) {
    const kinds: ResourceBuildingKind[] = ['windmill', 'sawmill', 'smelter'];
    const activeSpec = RESOURCE_PLOT_SPECS[selectedResource];
    const affordable = state.gold >= activeSpec.cost.gold && state.food >= activeSpec.cost.food;
    const durationSec = getPlotConstructionDurationSeconds(def, 1, rt, undefined, selectedResource);
    const prodLine = (k: ResourceBuildingKind) => {
      const p = RESOURCE_PLOT_SPECS[k].baseProduction;
      if (p.food > 0 && p.gold > 0) return `+${p.food} Comida · +${p.gold} Ouro /min`;
      if (p.gold > 0) return `+${p.gold} Ouro/min`;
      return `+${p.food} Comida/min`;
    };
    return (
      <ModalShell
        titleId="resource-modal-title"
        title={`Escolher Construção — ${def.label}`}
        onClose={onClose}
        liftForPreview
      >
        {builderBusyBanner}
        {onboardingBanner}
        <div className="grid grid-cols-3 gap-2.5">
          {kinds.map((k) => {
            const spec = RESOURCE_PLOT_SPECS[k];
            const isSelected = selectedResource === k;
            return (
              <button
                key={k}
                type="button"
                data-testid={`select-resource-card-${k}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedResource(k)}
                className={`relative flex flex-col items-center justify-between gap-1 h-[168px] px-1.5 pt-2 pb-2.5 rounded-[4px] cursor-pointer transition-transform active:scale-[0.98] ${
                  isSelected
                    ? 'bg-[#fbf8ef] border-[1.5px] border-[#b7aa8e] text-[#3a3124] shadow-sm'
                    : 'bg-[#a49360] hover:bg-[#998957] border-[1.5px] border-[#e7dfca]/80 text-white'
                }`}
              >
                {isSelected && <SelectionCornerBrackets />}
                <div className="w-[116px] h-[116px] flex items-center justify-center">
                  <BuildingPreviewThumb
                    kind={k}
                    level={1}
                    resourceKind={k}
                    size={260}
                    alt={spec.name}
                  />
                </div>
                <span
                  className={`text-[12px] font-black leading-tight text-center ${
                    isSelected ? 'text-[#3c3326]' : 'text-[#2f271b]'
                  }`}
                >
                  {spec.name}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#d5cab2] flex items-center justify-between gap-3">
          <div className="leading-snug min-w-0">
            <div className="text-[11px] font-extrabold text-[#3f5829] truncate">
              {RESOURCE_RECO[selectedResource]} · {prodLine(selectedResource)}
            </div>
            <div className="text-[11px] font-bold text-[#6e5d42] tabular-nums flex items-center gap-1.5">
              <span>
                {activeSpec.cost.gold} Ouro · {activeSpec.cost.food} Comida
              </span>
              <span className="text-[#a49576]">·</span>
              <span className="inline-flex items-center gap-0.5">
                <Clock className="w-3 h-3" />
                {formatDurationCompact(durationSec)}
              </span>
            </div>
          </div>
          <button
            type="button"
            data-testid="confirm-build-resource-btn"
            disabled={!affordable || isBuilderBusy || isOnboardingBlocked}
            onClick={() => onBuildResource(def.id, selectedResource)}
            className="h-[40px] px-4 rounded-md bg-[#6e7e34] hover:bg-[#5e6d2b] disabled:opacity-45 border-[2px] border-[#46501f] text-white text-xs font-black shrink-0 cursor-pointer transition-colors shadow-sm"
          >
            Construir
          </button>
        </div>
      </ModalShell>
    );
  }

  // Built cutaway interior panel (Cozinha Real + Abrigo 1–4) matching Kingshot reference screenshots
  const isBuiltInterior =
    hasCutawayInterior(def.kind) &&
    rt.level > 0 &&
    !rt.construction &&
    showOuterUpgradePlotId !== def.id &&
    !(def.kind === 'keep' && keepWindowOpen);

  if (isBuiltInterior) {
    const items = getInteriorItems(def.kind);
    const levels = getEffectiveFurnitureLevels(def.kind, rt);
    const pct = getInteriorCompletionPct(def.kind, rt);
    const defaultFurnId = items[0]?.id ?? '';
    const activeFurnId =
      selectedFurnByPlot[def.id] && items.some((it) => it.id === selectedFurnByPlot[def.id])
        ? selectedFurnByPlot[def.id]
        : defaultFurnId;
    const activeItem = items.find((it) => it.id === activeFurnId) ?? items[0];
    const activeLv = levels[activeItem.id] ?? activeItem.startLevel;
    const isItemMax = activeLv >= activeItem.maxLevel;
    const furnCost = getFurnitureUpgradeCostGold(activeItem, activeLv);
    const canAffordFurn = state.gold >= furnCost;
    const statRows = activeItem.buildStatRows(activeLv, state.gold, furnCost);
    const residents = getInteriorResidents(def.id, def.kind);
    const currentTab = interiorTab;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="interior-modal-title"
        className="fixed inset-0 z-30 flex items-end justify-center pb-0 sm:pb-4 px-2 sm:px-4 pointer-events-none"
      >
        <div
          data-testid="interior-panel"
          className="pointer-events-auto relative w-full max-w-[492px] overflow-hidden rounded-t-[12px] sm:rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.42)] text-[#3a3124]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Taupe header with title, (!) info/upgrade toggle, green % progress bar, close X */}
          <div className="flex items-center justify-between gap-2 bg-[#b4a688] border-b-[2px] border-[#8c7f62] px-3 py-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2
                id="interior-modal-title"
                className="text-[16px] font-black tracking-tight text-[#2f271b] truncate leading-tight"
              >
                {def.label} Nv. {rt.level}
              </h2>
              <button
                type="button"
                data-testid="interior-outer-upgrade-btn"
                onClick={() => {
                  if (def.kind === 'barracks') {
                    onOpenBarracks?.('detalhes');
                    return;
                  }
                  if (def.kind === 'keep') onKeepWindow?.(true);
                  setShowOuterUpgradePlotId(def.id);
                }}
                title="Evoluir prédio"
                aria-label="Evoluir prédio"
                className="w-[22px] h-[22px] shrink-0 rounded-full bg-[#92623a] hover:bg-[#7b502d] border border-[#4c3018] text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <Info className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {def.kind === 'barracks' && (
                <button
                  type="button"
                  data-testid="interior-train-btn"
                  onClick={() => onOpenBarracks?.('treinar')}
                  className="h-[26px] px-3 rounded-[7px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[12px] font-black cursor-pointer transition-colors"
                >
                  Treinar
                </button>
              )}
              {def.kind === 'keep' && (
                <button
                  type="button"
                  data-testid="interior-keep-overview-btn"
                  onClick={() => onKeepWindow?.(true)}
                  className="h-[26px] px-2.5 rounded-[7px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[12px] font-black cursor-pointer transition-colors whitespace-nowrap"
                >
                  Visão Geral
                </button>
              )}
              <div
                data-testid="interior-progress-bar"
                className="relative w-[108px] h-[18px] rounded-[4px] bg-[#665b48] border border-[#3d3428] overflow-hidden"
              >
                <div
                  className="h-full bg-[#45c267] transition-[width] duration-300"
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black tabular-nums text-[#16291b]">
                  {pct}%
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="w-[26px] h-[26px] flex items-center justify-center rounded-md bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white cursor-pointer transition-colors"
              >
                <X className="w-4 h-4 stroke-[2.6]" />
              </button>
            </div>
          </div>

          {currentTab === 'mobilia' ? (
            <div className="p-3.5 flex flex-col gap-3">
              {/* Selected furniture detail row + glossy cyan CTA */}
              <div className="flex items-center gap-3">
                <div className="w-[68px] h-[68px] shrink-0 rounded-[8px] bg-[#e2d8c3] border-[1.5px] border-[#b7a98c] p-1 flex items-center justify-center">
                  <FurniturePreviewThumb
                    kind={def.kind as InteriorKind}
                    level={rt.level}
                    furnId={activeItem.id}
                    alt={activeItem.name}
                    className={
                      activeLv === 0
                        ? 'w-full h-full object-contain opacity-55 grayscale-[35%]'
                        : 'w-full h-full object-contain'
                    }
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="text-[15px] font-black text-[#2f271b] leading-tight truncate">
                      {activeItem.name}
                    </div>
                    {activeItem.recommended && (
                      <span
                        data-testid="interior-recommended-tag"
                        className="shrink-0 px-1.5 py-0.5 rounded-[4px] bg-[#e3ecd4] border border-[#8ba162] text-[#2f4d1a] text-[9px] font-black leading-none"
                      >
                        Recomendado
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-[#5b4d37] leading-snug mt-0.5 line-clamp-2">
                    {activeItem.description}
                  </p>
                </div>
                {!isItemMax ? (
                  <button
                    type="button"
                    data-testid="interior-upgrade-btn"
                    disabled={!canAffordFurn}
                    onClick={() => onUpgradeFurniture?.(def.id, activeItem.id)}
                    className="shrink-0 min-w-[104px] px-3 py-1.5 rounded-[7px] bg-gradient-to-b from-[#3cc6e0] to-[#1f92ab] hover:from-[#47cee8] hover:to-[#1d859c] disabled:opacity-45 border-[2px] border-[#135b6b] text-white cursor-pointer transition-colors flex flex-col items-center justify-center"
                  >
                    <span className="text-[12px] font-black leading-tight">
                      {activeLv === 0 ? 'Construir' : 'Aprimorar'}
                    </span>
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-black tabular-nums leading-none">
                      <GoldCoinIcon className="w-3.5 h-3.5" />
                      {state.gold}/{furnCost}
                    </span>
                  </button>
                ) : (
                  <span className="shrink-0 px-3 py-2 rounded-[7px] bg-[#d4cab2] border border-[#968869] text-[#453a2b] text-[11px] font-black">
                    Máx.
                  </span>
                )}
              </div>

              {/* Stacked taupe stat bars matching Kingshot */}
              <div className="grid grid-cols-2 gap-2">
                {statRows.map((row, idx) => (
                  <div
                    key={`${row.kind}-${idx}`}
                    className="flex items-center justify-between gap-2 h-[30px] rounded-[5px] bg-[#a69880] border border-[#7c6f59] px-2.5 text-[#faf6ea]"
                  >
                    <span className="text-[11px] font-black text-[#2d251b] truncate">
                      {row.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-black tabular-nums text-[#221b13] shrink-0">
                      <StatRowIcon kind={row.kind} />
                      <span>{row.value}</span>
                      {row.delta && (
                        <span className="text-[#165e2d] font-black">{row.delta}</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>

              {/* Selectable cream furniture cards strip with golden-amber L-brackets */}
              <div className="flex items-center gap-2.5 pt-1">
                {items.map((item) => {
                  const lv = levels[item.id] ?? item.startLevel;
                  const isActive = item.id === activeItem.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`interior-card-${item.id}`}
                      aria-label={`${item.name} Nível ${lv}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        setSelectedFurnByPlot((prev) => ({ ...prev, [def.id]: item.id }))
                      }
                      className={`relative w-[68px] h-[68px] shrink-0 rounded-[7px] p-1.5 flex items-center justify-center cursor-pointer transition-transform active:scale-[0.97] ${
                        isActive
                          ? 'bg-[#faf5e8] border-[1.5px] border-[#b7aa8e]'
                          : 'bg-[#e6dec9] hover:bg-[#efe8d6] border-[1.5px] border-[#bfb297]'
                      }`}
                    >
                      {isActive && <FurnitureCornerBrackets />}
                      {item.hasWorkerBadge && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1 left-1 w-[17px] h-[17px] rounded-[4px] bg-[#3aa856] border border-[#1d5e2e] flex items-center justify-center text-white"
                        >
                          <User className="w-2.5 h-2.5 stroke-[2.8]" />
                        </span>
                      )}
                      <div className={lv === 0 ? 'w-full h-full opacity-55 grayscale-[35%]' : 'w-full h-full'}>
                        <FurniturePreviewThumb
                          kind={def.kind as InteriorKind}
                          level={rt.level}
                          furnId={item.id}
                          alt={item.name}
                        />
                      </div>
                      <span
                        data-testid={`interior-card-lv-${item.id}`}
                        className={`absolute bottom-1 right-1 min-w-[18px] h-[17px] px-1 rounded-[4px] border text-[10px] font-black tabular-nums flex items-center justify-center leading-none ${
                          lv > 0
                            ? 'bg-[#45c267] border-[#1d5e2e] text-[#0e2e16]'
                            : 'bg-[#8d826e] border-[#52493b] text-white'
                        }`}
                      >
                        {lv}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div data-testid="interior-residents-tab" className="p-3.5 flex flex-col gap-2">
              {residents.map((res) => (
                <div
                  key={res.id}
                  className="flex items-center gap-3 rounded-[8px] bg-[#faf5e8] border-[1.5px] border-[#c4b69b] p-2.5"
                >
                  <div className="w-10 h-10 rounded-[7px] bg-[#3aa856] border border-[#1d5e2e] flex items-center justify-center text-white shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-black text-[#2f271b] leading-tight">
                      {res.name} · {res.role}
                    </div>
                    <div className="text-[11px] font-semibold text-[#5b4d37] truncate">
                      {res.station} — {res.status}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-[4px] bg-[#dce8d4] border border-[#7ea166] text-[#264d19] text-[10px] font-black shrink-0">
                    Ativo
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Flush bottom tabs */}
          <div className="grid grid-cols-2 border-t-[2px] border-[#9e9073]">
            <button
              type="button"
              data-testid="interior-tab-mobilia"
              onClick={() => setInteriorTab('mobilia')}
              className={`h-[38px] text-[13px] font-black cursor-pointer transition-colors ${
                currentTab === 'mobilia'
                  ? 'bg-[#f2ede0] text-[#2f271b]'
                  : 'bg-[#857054] hover:bg-[#77644b] text-[#f5efe1]'
              }`}
            >
              Mobília
            </button>
            <button
              type="button"
              data-testid="interior-tab-residentes"
              onClick={() => setInteriorTab('residentes')}
              className={`h-[38px] text-[13px] font-black cursor-pointer transition-colors border-l-[1.5px] border-[#9e9073] ${
                currentTab === 'residentes'
                  ? 'bg-[#f2ede0] text-[#2f271b]'
                  : 'bg-[#857054] hover:bg-[#77644b] text-[#f5efe1]'
              }`}
            >
              Residentes
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Built Centro da Vila overview panel matching Kingshot reference screenshot
  const isKeepOverview =
    def.kind === 'keep' &&
    rt.level > 0 &&
    !rt.construction &&
    showOuterUpgradePlotId !== def.id;

  if (isKeepOverview) {
    const keepStats = getKeepOverviewStats(rt.level);
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keep-overview-title"
        className="fixed inset-0 z-30 flex items-center justify-center bg-[#1c1710]/16 px-4 pb-10"
        onClick={onClose}
      >
        <div
          data-testid="keep-overview-panel"
          className="relative w-full max-w-[492px] overflow-hidden rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.42)] text-[#3a3124]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Taupe header with title, cyan Aprimorar CTA, and close X */}
          <div className="flex items-center justify-between gap-2 bg-[#b4a688] border-b-[2px] border-[#8c7f62] px-3 py-2">
            <h2
              id="keep-overview-title"
              className="text-[16px] font-black tracking-tight text-[#2f271b] leading-tight truncate"
            >
              Centro da Vila Nv. {rt.level}
            </h2>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="keep-overview-interior-btn"
                onClick={() => onKeepWindow?.(false)}
                className="h-[30px] px-3 rounded-[7px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[12px] font-black cursor-pointer transition-colors"
              >
                Interior
              </button>
              {rt.level < def.maxLevel && (
                <button
                  type="button"
                  data-testid="keep-overview-upgrade-btn"
                  onClick={() => setShowOuterUpgradePlotId(def.id)}
                  className="h-[30px] px-3 rounded-[7px] bg-gradient-to-b from-[#3cc6e0] to-[#1f92ab] hover:from-[#47cee8] hover:to-[#1d859c] border-[2px] border-[#135b6b] text-white text-[12px] font-black cursor-pointer transition-colors"
                >
                  Aprimorar
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="w-[26px] h-[26px] flex items-center justify-center rounded-md bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white cursor-pointer transition-colors"
              >
                <X className="w-4 h-4 stroke-[2.6]" />
              </button>
            </div>
          </div>

          <div className="p-3.5 flex flex-col gap-3.5">
            {/* Status do Centro da Vila */}
            <div>
              <h3 className="text-[13px] font-black text-[#3d3428] text-center mb-2">
                Status do Centro da Vila
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[7px] bg-[#a69880] border-[1.5px] border-[#7a6d56] px-2.5 py-2 flex flex-col items-center gap-1">
                  <StatSwordIcon className="w-5 h-5" />
                  <span className="text-[10px] font-extrabold text-[#2f271b]">Ataque</span>
                  <span className="text-[15px] font-black tabular-nums text-[#1f1911]">
                    {keepStats.attack}
                  </span>
                </div>
                <div className="rounded-[7px] bg-[#a69880] border-[1.5px] border-[#7a6d56] px-2.5 py-2 flex flex-col items-center gap-1">
                  <StatShieldIcon className="w-5 h-5" />
                  <span className="text-[10px] font-extrabold text-[#2f271b]">Defesa</span>
                  <span className="text-[15px] font-black tabular-nums text-[#1f1911]">
                    {keepStats.defense}
                  </span>
                </div>
                <div className="rounded-[7px] bg-[#a69880] border-[1.5px] border-[#7a6d56] px-2.5 py-2 flex flex-col items-center gap-1">
                  <StatHeartIcon className="w-5 h-5" />
                  <span className="text-[10px] font-extrabold text-[#2f271b]">Vida</span>
                  <span className="text-[15px] font-black tabular-nums text-[#1f1911]">
                    {keepStats.hp}
                  </span>
                </div>
              </div>
            </div>

            {/* Vantagens perk grid */}
            <div>
              <h3 className="text-[13px] font-black text-[#3d3428] text-center mb-2">
                Vantagens
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {keepStats.perks.map((perk) => (
                  <div
                    key={perk.id}
                    data-testid={`keep-perk-${perk.id}`}
                    className={`relative rounded-[7px] border-[1.5px] p-2 flex flex-col items-center justify-between gap-1 text-center min-h-[88px] ${
                      perk.unlocked
                        ? 'bg-[#faf5e8] border-[#c4b69b] text-[#3a3124]'
                        : 'bg-[#d8cfc0] border-[#9e917b] text-[#594f40]'
                    }`}
                  >
                    {!perk.unlocked && (
                      <span className="absolute top-1 right-1 w-[16px] h-[16px] rounded-[4px] bg-[#6e6454] text-white flex items-center justify-center">
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                    <div className={perk.unlocked ? '' : 'opacity-50 grayscale'}>
                      <KeepPerkIcon id={perk.id} className="w-8 h-8" />
                    </div>
                    <span className="text-[10px] font-black leading-tight">{perk.name}</span>
                    {!perk.unlocked && (
                      <span className="text-[9px] font-extrabold text-[#6b5328]">
                        Nv. {perk.unlockKeepLv}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isUnbuilt = rt.level === 0;
  const isMax = rt.level >= def.maxLevel;
  const tier = getVisualTier(rt.level);
  const nextTier = getVisualTier(rt.level + 1);
  const cost = isUnbuilt ? def.buildCost : getUpgradeCost(def, rt.level, rt);
  const canAfford = state.gold >= cost.gold && state.food >= cost.food;
  const sellLockReason = isUnbuilt ? null : getPlotSellLockReason(state, def.id);
  const isSellable = isSellablePlot(def, rt) && !sellLockReason;
  const sellRefund = isSellable ? getPlotSellRefund(def, rt) : { gold: 0, food: 0 };
  const towerSpec = def.kind === 'tower' && rt.towerType ? TOWER_SPECS[rt.towerType] : null;
  const resSpec =
    def.customizableResource && rt.resourceKind ? RESOURCE_PLOT_SPECS[rt.resourceKind] : null;
  const displayName = towerSpec ? towerSpec.name : resSpec ? resSpec.name : def.label;
  const sellBtnLabel = resSpec ? `Excluir ${resSpec.name} (50%)` : 'Vender Torre (50%)';
  const titleText = isUnbuilt
    ? `Construir ${displayName}`
    : `${displayName} · Nv ${rt.level}/${def.maxLevel} (Est. ${tier}/5)`;

  const targetLv = isUnbuilt ? 1 : rt.level + 1;
  const durationSec = getPlotConstructionDurationSeconds(def, targetLv, rt);
  const bandLabel = getBandLabelForTargetLevel(targetLv);
  const previewKind =
    def.customizableResource && rt.resourceKind ? rt.resourceKind : def.kind;

  // Passive automatic production preview for resource buildings
  const { food: autoFood, gold: autoGold } = getPlotProductionPerMinute(def, rt);
  const hasAutoProd = def.kind !== 'tower' && (autoFood > 0 || autoGold > 0);
  const showEvolutionPair = !isUnbuilt && !isMax && nextTier > tier;
  const canBackToOverview =
    showOuterUpgradePlotId === def.id &&
    (hasCutawayInterior(def.kind) || def.kind === 'keep') &&
    rt.level > 0;

  return (
    <ModalShell titleId="plot-modal-title" title={titleText} onClose={onClose} liftForPreview>
      <div className="flex flex-col items-center gap-2.5">
        {canBackToOverview && (
          <div className="w-full flex justify-start">
            <button
              type="button"
              onClick={() => setShowOuterUpgradePlotId(null)}
              className="h-[26px] px-2.5 rounded-md bg-[#dfd6be] hover:bg-[#d2c7ab] border border-[#9f9174] text-[#3a3124] text-[11px] font-black cursor-pointer transition-colors"
            >
              ← Voltar para {def.kind === 'keep' ? 'Visão Geral' : 'Interior'}
            </button>
          </div>
        )}
        {builderBusyBanner}
        {onboardingBanner}

        {/* Iconic Kingshot preview card(s) with steel-blue corner brackets */}
        <div
          className={`w-full ${showEvolutionPair ? 'grid grid-cols-2 gap-3' : 'flex justify-center'}`}
        >
          {showEvolutionPair && (
            <div className="flex flex-col items-center justify-between gap-1 h-[142px] rounded-[4px] bg-[#a49360] border-[1.5px] border-[#e7dfca]/80 p-2 text-white">
              <div className="w-[96px] h-[96px]">
                <BuildingPreviewThumb
                  kind={previewKind}
                  level={rt.level}
                  towerType={rt.towerType}
                  resourceKind={rt.resourceKind}
                  size={200}
                  alt={`Atual ${displayName} Estágio ${tier}`}
                />
              </div>
              <span className="text-[11px] font-black text-[#2f271b]">
                Atual · Est. {tier}/5
              </span>
            </div>
          )}

          <div
            className={`relative flex flex-col items-center justify-between gap-1 h-[168px] rounded-[4px] bg-[#fbf8ef] border-[1.5px] border-[#b7aa8e] p-2 shadow-sm ${
              showEvolutionPair ? '' : 'w-[248px]'
            }`}
          >
            <SelectionCornerBrackets />
            <div className="w-[126px] h-[126px]">
              <BuildingPreviewThumb
                kind={previewKind}
                level={isMax ? rt.level : targetLv}
                towerType={rt.towerType}
                resourceKind={rt.resourceKind}
                size={260}
                alt={`Preview ${displayName}`}
              />
            </div>
            <span className="text-[12px] font-black text-[#3c3326] text-center leading-tight">
              {isUnbuilt
                ? displayName
                : isMax
                  ? `Máximo · Est. ${tier}/5`
                  : showEvolutionPair
                    ? `Novo visual · Est. ${nextTier}/5!`
                    : `${displayName} · Nv ${targetLv}`}
            </span>
          </div>
        </div>

        {hasAutoProd && (
          <div className="w-full rounded-md bg-[#e1e8d3] border border-[#8ca068]/75 px-2.5 py-1.5 flex items-center justify-between text-[11px] font-extrabold text-[#364d20]">
            <span>{isUnbuilt ? 'Produção automática ao concluir:' : 'Produção automática (AFK 12h):'}</span>
            <span className="tabular-nums">
              {autoFood > 0 ? `+${autoFood} Comida/m` : ''}
              {autoFood > 0 && autoGold > 0 ? ' · ' : ''}
              {autoGold > 0 ? `+${autoGold} Ouro/m` : ''}
            </span>
          </div>
        )}

        {!isMax ? (
          <button
            type="button"
            disabled={!canAfford || isBuilderBusy || isOnboardingBlocked}
            onClick={() => onBuildOrUpgrade(def.id)}
            className="w-full py-2.5 px-3 flex flex-col items-center justify-center gap-0.5 rounded-md bg-[#6e7e34] hover:bg-[#5e6d2b] disabled:opacity-45 border-[2px] border-[#46501f] text-white font-black text-[13px] cursor-pointer transition-colors shadow-sm"
          >
            <span>
              {isUnbuilt ? 'Iniciar construção' : `Evoluir para Nível ${rt.level + 1}`}
            </span>
            {!isUnbuilt && def.kind === 'keep' && (
              <span className="text-[11px] font-bold text-[#f6f1dd]">(Muralha evolui junto!)</span>
            )}
            {!isUnbuilt && def.kind === 'keep' && rt.level + 1 === TERRENO_UNLOCK_KEEP_LEVEL && (
              <span className="text-[11px] font-extrabold text-[#fff4b8]">
                Libera o Terreno externo (6 lotes)!
              </span>
            )}
            <span className="text-[11px] font-bold tabular-nums text-[#faf6e6] flex items-center gap-2 mt-0.5">
              <span>
                {cost.gold} Ouro · {cost.food} Comida
              </span>
              <span className="opacity-70">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatDurationCompact(durationSec)} · {bandLabel}
              </span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="w-full h-[44px] flex items-center justify-center rounded-md bg-[#d9d0b8] hover:bg-[#cdc2a6] border-[1.5px] border-[#968869] text-[#3a3124] font-extrabold text-xs cursor-pointer"
          >
            Nível Máximo · Fechar
          </button>
        )}

        {/* Protected resource buildings show an explicit lock notice instead of sell */}
        {sellLockReason && (
          <div
            data-testid="sell-locked-notice"
            className="w-full rounded-md bg-[#e5dcc6] border border-[#b0a282] px-3 py-1.5 flex items-center justify-center gap-1.5 text-[11px] font-bold text-[#524632] text-center"
          >
            <Lock className="w-3.5 h-3.5 shrink-0 text-[#6e5f44]" />
            <span>{sellLockReason}</span>
          </div>
        )}

        {/* Safe 2-step sell/demolish option (50% refund) */}
        {isSellable &&
          (!confirmSell ? (
            <button
              type="button"
              onClick={() => setConfirmSellPlotId(def.id)}
              className="w-full h-[36px] flex items-center justify-center gap-1.5 rounded-md bg-[#efd9d3] hover:bg-[#e5c6be] border-[1.5px] border-[#a85549]/65 text-[#6e241b] text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {sellBtnLabel}: +{sellRefund.gold} Ouro · +{sellRefund.food} Comida
              </span>
            </button>
          ) : (
            <div data-testid="sell-plot-confirm" className="w-full flex flex-col gap-1.5">
              <p className="text-[11px] font-bold text-[#6e241b] text-center">
                Tem certeza que deseja excluir {displayName}?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="confirm-sell-plot-btn"
                  onClick={() => {
                    setConfirmSellPlotId(null);
                    onSellPlot(def.id);
                  }}
                  className="h-[36px] rounded-md bg-[#a04136] hover:bg-[#89342a] text-white text-xs font-extrabold cursor-pointer transition-colors"
                >
                  Confirmar (+{sellRefund.gold}O / +{sellRefund.food}C)
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSellPlotId(null)}
                  className="h-[36px] rounded-md bg-[#dfd6be] hover:bg-[#d2c7ab] border border-[#9f9174] text-[#3a3124] text-xs font-bold cursor-pointer transition-colors"
                >
                  Voltar
                </button>
              </div>
              {resSpec && (
                <p className="text-[10px] font-semibold text-[#66573e] text-center">
                  O lote ficará livre para construir Moinho, Serraria ou Fundição.
                </p>
              )}
            </div>
          ))}
      </div>
    </ModalShell>
  );
};

interface TroopsModalProps {
  state: KingdomState;
  onClose: () => void;
  onTrain: (type: TroopType) => void;
}

/** Matching Kingshot parchment "Preparar Tropas" modal. */
export const TroopsModal: React.FC<TroopsModalProps> = ({ state, onClose, onTrain }) => {
  const [selectedTroop, setSelectedTroop] = useState<TroopType>('archer');
  const types: TroopType[] = ['archer', 'shield', 'knight'];
  const activeSpec = TROOP_SPECS[selectedTroop];
  const affordable = state.gold >= activeSpec.cost.gold && state.food >= activeSpec.cost.food;
  return (
    <ModalShell titleId="troops-modal-title" title="Preparar Tropas" onClose={onClose}>
      <div className="grid grid-cols-3 gap-2.5">
        {types.map((t) => {
          const spec = TROOP_SPECS[t];
          const count = state.troops?.[t] ?? 0;
          const isSelected = selectedTroop === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTroop(t)}
              className={`relative flex flex-col items-center justify-center gap-1.5 h-[116px] px-2 rounded-[4px] font-extrabold text-xs text-center cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#fbf8ef] border-[1.5px] border-[#b7aa8e] text-[#3a3124] shadow-sm'
                  : 'bg-[#a49360] hover:bg-[#998957] border-[1.5px] border-[#e7dfca]/80 text-white'
              }`}
            >
              {isSelected && <SelectionCornerBrackets />}
              <span className="text-[13px] font-black">{spec.name}</span>
              <span className={`text-[11px] font-bold tabular-nums ${isSelected ? 'text-[#6e5d42]' : 'text-[#f8f3e3]'}`}>
                Atuais: {count}
              </span>
              <span className={`text-[10px] font-bold ${isSelected ? 'text-[#4c6b30]' : 'text-[#f5f0d8]'}`}>
                +{spec.power} Poder · +{spec.dps} DPS
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 pt-2.5 border-t border-[#d5cab2] flex items-center justify-between gap-3">
        <div className="text-[11px] font-bold text-[#6e5d42] tabular-nums">
          Custo: {activeSpec.cost.gold} Ouro · {activeSpec.cost.food} Comida
        </div>
        <button
          type="button"
          disabled={!affordable}
          onClick={() => onTrain(selectedTroop)}
          className="h-[38px] px-4 rounded-md bg-[#6e7e34] hover:bg-[#5e6d2b] disabled:opacity-45 border-[2px] border-[#46501f] text-white text-xs font-black cursor-pointer transition-colors"
        >
          Recrutar {activeSpec.name}
        </button>
      </div>
    </ModalShell>
  );
};

interface DemoLeaderboardPlayer {
  id: string;
  name: string;
  state: KingdomState;
}

interface LeaderboardModalProps {
  state: KingdomState;
  onClose: () => void;
  onGoToKeep: () => void;
  onVisitSelf?: () => void;
  demoPlayer?: DemoLeaderboardPlayer;
  onVisitDemoPlayer?: () => void;
}

type RankCategory = 'poder' | 'castelo';
type RankScope = 'global' | 'local';

/** Leaderboards plaza modal (Kingshot parchment theme, unlocked at Keep Lv 5). */
export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  state,
  onClose,
  onGoToKeep,
  demoPlayer,
  onVisitDemoPlayer,
}) => {
  const [scope, setScope] = useState<RankScope>('global');
  const [category, setCategory] = useState<RankCategory>('poder');
  const [selfWarning, setSelfWarning] = useState<string | null>(null);
  const keepLv = state.plots.centro?.level ?? 1;
  const unlocked = isGlobaisUnlocked(state);
  const totals = computeKingdomTotals(state);

  if (!unlocked) {
    return (
      <ModalShell
        titleId="leaderboard-locked-title"
        title="Praça dos Líderes · Bloqueado"
        onClose={onClose}
      >
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="w-11 h-11 rounded-full bg-[#e3dac2] border-2 border-[#a89977] flex items-center justify-center text-[#524633]">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold text-[#4a3f2f] max-w-[340px]">
            Evolua o Centro da Vila até o <strong>Nível {GLOBAL_AREA_UNLOCK_KEEP_LEVEL}</strong>{' '}
            para liberar o Placar Global dos reinos.
          </p>
          <span className="text-[11px] font-extrabold tabular-nums text-[#5c4f38]">
            Progresso do Castelo: {keepLv}/{GLOBAL_AREA_UNLOCK_KEEP_LEVEL}
          </span>
          <button
            type="button"
            onClick={onGoToKeep}
            className="w-[74%] h-[42px] rounded-md bg-[#8c9b49] hover:bg-[#7b893e] text-white text-xs font-extrabold border-2 border-[#4d5627] cursor-pointer transition-colors"
          >
            Ir para o Castelo
          </button>
        </div>
      </ModalShell>
    );
  }

  const statLabel = category === 'poder' ? 'Poder' : 'Castelo';
  const modalTitle = scope === 'local' ? 'Placar do Servidor' : 'Placar Global';

  const getValue = (k: KingdomState, t: ReturnType<typeof computeKingdomTotals>) =>
    category === 'poder' ? t.power : (k.plots.centro?.level ?? 1);

  const rows = [
    {
      id: 'self',
      name: 'Seu Reino',
      state,
      totals,
      value: getValue(state, totals),
      isSelf: true,
    },
    ...(demoPlayer
      ? (() => {
          const demoTotals = computeKingdomTotals(demoPlayer.state);
          return [
            {
              id: demoPlayer.id,
              name: demoPlayer.name,
              state: demoPlayer.state,
              totals: demoTotals,
              value: getValue(demoPlayer.state, demoTotals),
              isSelf: false,
            },
          ];
        })()
      : []),
  ].sort((a, b) => b.value - a.value || (a.isSelf ? -1 : 1));

  return (
    <ModalShell titleId="leaderboard-modal-title" title={modalTitle} onClose={onClose}>
      <div className="flex flex-col gap-2.5">
        <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="Escopo do placar">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'global'}
            onClick={() => {
              setScope('global');
              setSelfWarning(null);
            }}
            className={`h-[32px] inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-extrabold border-[1.5px] cursor-pointer transition-colors ${
              scope === 'global'
                ? 'bg-[#6e6043] text-white border-[#3f3524]'
                : 'bg-[#e3dac2] hover:bg-[#d8ceb2] text-[#4a3e2b] border-[#aa9c7d]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Global
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'local'}
            onClick={() => {
              setScope('local');
              setSelfWarning(null);
            }}
            className={`h-[32px] inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-extrabold border-[1.5px] cursor-pointer transition-colors ${
              scope === 'local'
                ? 'bg-[#6e6043] text-white border-[#3f3524]'
                : 'bg-[#e3dac2] hover:bg-[#d8ceb2] text-[#4a3e2b] border-[#aa9c7d]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Servidor ({rows.length})
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="Categorias do placar">
          {(
            [
              { id: 'poder', label: 'Poder' },
              { id: 'castelo', label: 'Castelo' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={category === tab.id}
              onClick={() => {
                setCategory(tab.id);
                setSelfWarning(null);
              }}
              className={`h-[32px] rounded-md text-xs font-extrabold border-[1.5px] cursor-pointer transition-colors ${
                category === tab.id
                  ? 'bg-[#a49360] text-white border-[#5e5232]'
                  : 'bg-[#e5dcc6] hover:bg-[#d9cfb5] text-[#4a3e2b] border-[#b0a282]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1.5">
          {rows.map((row, idx) => {
            const rowKeepLv = row.state.plots.centro?.level ?? 1;
            const rowWallTier = Math.max(1, getVisualTier(row.state.wallLevel || rowKeepLv));
            const tag = row.state.alliance ? ` [${row.state.alliance.tag}]` : '';
            const badgeRank = idx === 0;

            if (row.isSelf) {
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() =>
                    setSelfWarning(
                      'Você já está na sua própria base. Selecione outro jogador no placar Global ou Servidor para visitar com a transição de nuvens.'
                    )
                  }
                  className="w-full text-left rounded-md bg-[#ede6d3] hover:bg-[#e5dcc5] border-[1.5px] border-[#b0a180] p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded flex items-center justify-center font-black text-xs shrink-0 ${
                        badgeRank ? 'bg-[#d9a42e] text-[#2b200a]' : 'bg-[#b5a788] text-[#2d2417]'
                      }`}
                    >
                      {badgeRank ? <Trophy className="w-4 h-4" /> : `#${idx + 1}`}
                    </div>
                    <div className="leading-tight min-w-0">
                      <div className="text-xs font-extrabold text-[#3a3124] truncate">
                        #{idx + 1} · {row.name}
                        {tag}
                        {scope === 'local' ? ' · Online' : ''}
                      </div>
                      <div className="text-[11px] font-semibold text-[#6b5d44]">
                        Castelo {rowKeepLv} · Muralha {rowWallTier}/5
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right leading-tight">
                      <div className="text-sm font-black tabular-nums text-[#3f3424]">
                        {row.value.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[#75664c]">
                        {statLabel}
                      </div>
                    </div>
                    <span className="text-[10px] font-extrabold text-[#6b5d44]">Você</span>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={row.id}
                data-testid="leaderboard-demo-row"
                className="w-full rounded-md bg-[#faf7ee] border-[1.5px] border-[#b5a686] p-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded flex items-center justify-center font-black text-xs shrink-0 ${
                      badgeRank ? 'bg-[#d9a42e] text-[#2b200a]' : 'bg-[#8d9d49] text-white'
                    }`}
                  >
                    {badgeRank ? <Trophy className="w-4 h-4" /> : `#${idx + 1}`}
                  </div>
                  <div className="leading-tight min-w-0">
                    <div className="text-xs font-extrabold text-[#3a3124] truncate">
                      #{idx + 1} · {row.name}
                      {tag} · <span className="text-[#5e6e31]">Demo Web</span>
                    </div>
                    <div className="text-[11px] font-semibold text-[#6b5d44]">
                      Castelo {rowKeepLv} · Muralha {rowWallTier}/5
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right leading-tight">
                    <div className="text-sm font-black tabular-nums text-[#3f3424]">
                      {row.value.toLocaleString('en-US')}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-[#75664c]">
                      {statLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="visit-demo-player-btn"
                    onClick={() => onVisitDemoPlayer?.()}
                    className="inline-flex items-center h-[28px] px-2.5 rounded bg-[#8d9d49] hover:bg-[#7b8a3d] text-white text-[11px] font-extrabold border border-[#4f5827] cursor-pointer transition-colors"
                  >
                    Visitar
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {selfWarning && (
          <div
            role="alert"
            data-testid="leaderboard-self-warning"
            className="flex items-start gap-2 rounded-md bg-[#efd9d3] border border-[#a85549]/70 px-2.5 py-2 text-[11px] font-semibold text-[#6e241b] leading-snug"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#9c3a3a]" />
            <span>{selfWarning}</span>
          </div>
        )}

        <p className="text-[11px] font-semibold text-[#66573e] text-center leading-snug px-2">
          {demoPlayer
            ? `${demoPlayer.name} aparece apenas na prévia Web para testar o modo visita. No Roblox, o placar exibe somente jogadores reais.`
            : scope === 'local'
              ? 'No Roblox, lista todos os jogadores conectados neste servidor — mesmo fora do Top Global.'
              : 'Ranking global entre servidores (DataStore) com cache instantâneo.'}
        </p>
      </div>
    </ModalShell>
  );
};

interface AllianceModalProps {
  state: KingdomState;
  onClose: () => void;
  onGoToKeep: () => void;
  onCreateAlliance: (name: string, tag: string) => void;
  onLeaveAlliance: () => void;
  onDonateAlliance: (resource: 'gold' | 'food', amount: number) => void;
}

/** Alliance Guild Hall modal (Kingshot parchment theme, unlocked at Keep Lv 10). */
export const AllianceModal: React.FC<AllianceModalProps> = ({
  state,
  onClose,
  onGoToKeep,
  onCreateAlliance,
  onLeaveAlliance,
  onDonateAlliance,
}) => {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const keepLv = state.plots.centro?.level ?? 1;
  const unlocked = isAllianceUnlocked(state);

  if (!unlocked) {
    return (
      <ModalShell
        titleId="alliance-locked-title"
        title="Sede da Aliança · Bloqueado"
        onClose={onClose}
      >
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="w-11 h-11 rounded-full bg-[#e3dac2] border-2 border-[#a89977] flex items-center justify-center text-[#524633]">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold text-[#4a3f2f] max-w-[340px]">
            Evolua o Centro da Vila até o <strong>Nível {ALLIANCE_UNLOCK_KEEP_LEVEL}</strong> para
            liberar a Sede da Aliança.
          </p>
          <span className="text-[11px] font-extrabold tabular-nums text-[#5c4f38]">
            Progresso do Castelo: {keepLv}/{ALLIANCE_UNLOCK_KEEP_LEVEL}
          </span>
          <button
            type="button"
            onClick={onGoToKeep}
            className="w-[74%] h-[42px] rounded-md bg-[#8c9b49] hover:bg-[#7b893e] text-white text-xs font-extrabold border-2 border-[#4d5627] cursor-pointer transition-colors"
          >
            Ir para o Castelo
          </button>
        </div>
      </ModalShell>
    );
  }

  const alliance = state.alliance;
  if (!alliance) {
    const canSubmit = name.trim().length >= 3 && tag.trim().replace(/[^A-Za-z0-9]/g, '').length >= 2;
    return (
      <ModalShell titleId="alliance-create-title" title="Fundar Aliança" onClose={onClose}>
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            onCreateAlliance(name, tag);
          }}
        >
          <p className="text-[11px] font-semibold text-[#66573e]">
            Crie sua própria Aliança para desbloquear bônus coletivos. No Roblox, outros jogadores
            do servidor podem entrar na sua Aliança ao vivo.
          </p>
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 flex flex-col gap-1 text-[11px] font-extrabold text-[#4a3e2b]">
              Nome da Aliança
              <input
                type="text"
                maxLength={24}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Ordem do Vale"
                className="h-[36px] px-2.5 rounded-md bg-[#fbf8ef] border-[1.5px] border-[#b0a180] text-xs font-semibold text-[#3a3124] outline-none focus:border-[#5ba6ca]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-extrabold text-[#4a3e2b]">
              Sigla (2–4)
              <input
                type="text"
                maxLength={4}
                value={tag}
                onChange={(e) => setTag(e.target.value.toUpperCase())}
                placeholder="VALE"
                className="h-[36px] px-2.5 rounded-md bg-[#fbf8ef] border-[1.5px] border-[#b0a180] text-xs font-bold uppercase text-[#3a3124] outline-none focus:border-[#5ba6ca]"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={!canSubmit}
            className="h-[40px] rounded-md bg-[#8d9d49] hover:bg-[#7b8a3d] disabled:opacity-45 text-white text-xs font-black border-[2px] border-[#4f5827] cursor-pointer transition-colors"
          >
            Fundar Aliança
          </button>
        </form>
      </ModalShell>
    );
  }

  const pct = Math.min(100, Math.round((alliance.exp / Math.max(1, alliance.expNeeded)) * 100));
  const bonusPct = getAllianceBonusPercent(alliance);

  return (
    <ModalShell
      titleId="alliance-modal-title"
      title={`[${alliance.tag}] ${alliance.name}`}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-md bg-[#faf7ee] border-[1.5px] border-[#b5a686] p-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded bg-[#8d9d49] text-white flex items-center justify-center border border-[#4f5827]">
              <Shield className="w-4 h-4" />
            </div>
            <div className="leading-tight">
              <div className="text-xs font-extrabold text-[#3a3124]">
                Nível {alliance.level} · Bônus +{bonusPct}%
              </div>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#6b5d44] mt-0.5">
                <Users className="w-3 h-3" />
                <span>{alliance.members} membro</span>
              </div>
            </div>
          </div>
          <div className="w-[120px] flex flex-col gap-1">
            <div className="text-[10px] font-bold text-right tabular-nums text-[#594b34]">
              XP {alliance.exp}/{alliance.expNeeded}
            </div>
            <div className="h-[6px] rounded bg-[#dad0b8] overflow-hidden">
              <div className="h-full bg-[#c99124] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={state.gold < 200}
            onClick={() => onDonateAlliance('gold', 200)}
            className="h-[44px] rounded-md bg-[#a49360] hover:bg-[#948453] disabled:opacity-45 text-white text-xs font-extrabold border-[1.5px] border-[#5e5232] cursor-pointer transition-colors"
          >
            Doar 200 Ouro (+100 XP)
          </button>
          <button
            type="button"
            disabled={state.food < 100}
            onClick={() => onDonateAlliance('food', 100)}
            className="h-[44px] rounded-md bg-[#6b8644] hover:bg-[#5c7439] disabled:opacity-45 text-white text-xs font-extrabold border-[1.5px] border-[#3d4e24] cursor-pointer transition-colors"
          >
            Doar 100 Comida (+80 XP)
          </button>
        </div>

        {!confirmLeave ? (
          <button
            type="button"
            data-testid="leave-alliance-btn"
            onClick={() => setConfirmLeave(true)}
            className="h-[34px] rounded-md bg-[#efd9d3] hover:bg-[#e5c6be] border border-[#a85549]/65 text-[#6e241b] text-xs font-extrabold cursor-pointer transition-colors"
          >
            Sair da Aliança
          </button>
        ) : (
          <div data-testid="leave-alliance-confirm" className="flex flex-col gap-1.5">
            <p className="text-[11px] font-bold text-[#6e241b] text-center">
              Tem certeza que deseja sair de [{alliance.tag}] {alliance.name}?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="confirm-leave-alliance-btn"
                onClick={() => {
                  setConfirmLeave(false);
                  onLeaveAlliance();
                }}
                className="h-[34px] rounded-md bg-[#a04136] hover:bg-[#89342a] text-white text-xs font-extrabold cursor-pointer transition-colors"
              >
                Confirmar saída
              </button>
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="h-[34px] rounded-md bg-[#dfd6be] hover:bg-[#d2c7ab] border border-[#9f9174] text-[#3a3124] text-xs font-bold cursor-pointer transition-colors"
              >
                Voltar
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
