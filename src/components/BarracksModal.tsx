import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpCircle,
  Clock,
  FileText,
  Footprints,
  Heart,
  Lightbulb,
  List,
  Lock,
  Minus,
  Package,
  Plus,
  Shield,
  Sparkles,
  Swords,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  BARRACKS_TIER_MILESTONES,
  formatTrainingClock,
  getBarracksBatchCapacity,
  getBarracksLevelTable,
  getBarracksRecommendations,
  getBarracksStats,
  getBarracksUnlockedTroopTier,
  getBatchTrainingSeconds,
  getBonusTrainingSpeedPct,
  getMaxTrainableBatch,
  getTroopAttributes,
  getUnitRoleSummary,
} from '../game/barracksSystem';
import { formatDurationCompact, getConstructionDurationSeconds } from '../game/constructionTimers';
import {
  MAX_BUILDING_LEVEL,
  TROOP_SPECS,
  getActiveConstructionsList,
  getMaxBuilders,
  getOnboardingBlockReason,
  getPlotDef,
  getUpgradeCost,
  type KingdomState,
  type PlotDefinition,
  type TroopType,
} from '../game/kingdomState';
import { FoodIcon, GoldCoinIcon, PowerFistIcon, formatCompactGold, formatGroupedStat } from './KingshotIcons';

export type BarracksTab = 'detalhes' | 'aprimorar' | 'treinar';

export interface BarracksModalProps {
  def: PlotDefinition;
  state: KingdomState;
  nowMs: number;
  initialTab?: BarracksTab;
  onClose: () => void;
  onTrainBatch: (type: TroopType, qty: number) => void;
  onUpgrade: (plotId: string) => void;
  onCancelConstruction: (plotId: string) => void;
  onFocusPlot?: (plotId: string) => void;
  /** Volta para o painel do interior (ausente enquanto o Quartel está em obra). */
  onBackToInterior?: () => void;
}

const TROOP_ORDER: TroopType[] = ['shield', 'archer', 'knight'];

/** Warm parchment emblem SVG matching the voxel Quartel (2-story fortified garrison). */
const BarracksEmblem: React.FC = () => (
  <svg viewBox="0 0 96 84" className="w-[88px] h-[78px]" aria-hidden="true">
    <ellipse cx="48" cy="70" rx="34" ry="10" fill="#cbbda0" opacity="0.55" />
    {/* Stone base */}
    <polygon points="14,56 48,72 82,56 82,46 48,62 14,46" fill="#7d776d" stroke="#3a3124" strokeWidth="2.4" strokeLinejoin="round" />
    {/* Floor 1 garrison */}
    <rect x="20" y="34" width="56" height="22" rx="2" fill="#e8e2d2" stroke="#3a3124" strokeWidth="2.4" />
    <rect x="20" y="50" width="56" height="6" fill="#9a9386" stroke="#3a3124" strokeWidth="1.5" />
    {/* Side pitched wings */}
    <polygon points="12,38 22,30 22,52 12,48" fill="#3a6882" stroke="#3a3124" strokeWidth="2" strokeLinejoin="round" />
    <polygon points="84,38 74,30 74,52 84,48" fill="#3a6882" stroke="#3a3124" strokeWidth="2" strokeLinejoin="round" />
    {/* Arched wooden gate */}
    <path d="M41 56 V45 A7 7 0 0 1 55 45 V56 Z" fill="#6d4323" stroke="#3a3124" strokeWidth="2" />
    {/* Golden shield emblem on front yard */}
    <circle cx="67" cy="59" r="6.5" fill="#e3b64f" stroke="#3a3124" strokeWidth="2" />
    <circle cx="67" cy="59" r="2.2" fill="#6d4323" />
    {/* Floor 2 upper hall */}
    <rect x="28" y="20" width="40" height="15" rx="1.5" fill="#f0ebe0" stroke="#3a3124" strokeWidth="2.2" />
    <rect x="26" y="33" width="44" height="3.5" fill="#8b8478" stroke="#3a3124" strokeWidth="1.5" />
    {/* Glowing windows */}
    <rect x="33" y="24" width="5" height="6" rx="1" fill="#f0c869" stroke="#3a3124" strokeWidth="1.3" />
    <rect x="58" y="24" width="5" height="6" rx="1" fill="#f0c869" stroke="#3a3124" strokeWidth="1.3" />
    {/* Blue-gold banner */}
    <path d="M43 26 H53 V37 L48 41 L43 37 Z" fill="#3d546e" stroke="#3a3124" strokeWidth="1.6" />
    <path d="M46 29 H50 V35 L48 37 L46 35 Z" fill="#e3b64f" />
    {/* Watchtower crown */}
    <rect x="38" y="6" width="20" height="15" rx="1.5" fill="#bcb5a7" stroke="#3a3124" strokeWidth="2.2" />
    <rect x="36" y="3" width="5" height="5" fill="#9a9386" stroke="#3a3124" strokeWidth="1.6" />
    <rect x="45.5" y="3" width="5" height="5" fill="#9a9386" stroke="#3a3124" strokeWidth="1.6" />
    <rect x="55" y="3" width="5" height="5" fill="#9a9386" stroke="#3a3124" strokeWidth="1.6" />
    <rect x="46" y="11" width="4" height="6" rx="1" fill="#f0c869" stroke="#3a3124" strokeWidth="1.2" />
  </svg>
);

/** Clean icon representing each real troop unit (warm palette, crisp silhouettes). */
const TroopSilhouette: React.FC<{ type: TroopType; className?: string }> = ({
  type,
  className = 'w-14 h-14',
}) => {
  if (type === 'shield') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M32 7 L51 14 V31 C51 43 42 52 32 57 C22 52 13 43 13 31 V14 Z"
          fill="#8c5a32"
          stroke="#2f271b"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M32 13 L45 18 V30 C45 39 39 46 32 50 C25 46 19 39 19 30 V18 Z"
          fill="#b47b47"
          stroke="#5c3a1f"
          strokeWidth="1.8"
        />
        <circle cx="32" cy="31" r="7" fill="#c7ced6" stroke="#2f271b" strokeWidth="2.4" />
        <circle cx="32" cy="31" r="2.6" fill="#707880" />
      </svg>
    );
  }
  if (type === 'archer') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M22 10 C42 18 42 46 22 54"
          fill="none"
          stroke="#6d4323"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line x1="22" y1="11" x2="22" y2="53" stroke="#dfd3b8" strokeWidth="2.2" />
        <line x1="14" y1="32" x2="49" y2="32" stroke="#3a3124" strokeWidth="3.5" strokeLinecap="round" />
        <polygon points="55,32 45,25 45,39" fill="#c7ced6" stroke="#2f271b" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12 27 L19 32 L12 37 Z" fill="#a04136" stroke="#2f271b" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path
        d="M21 15 L36 11 L47 22 L43 32 L49 52 H18 L24 36 L17 29 Z"
        fill="#d9b970"
        stroke="#2f271b"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path d="M27 19 L35 17 L39 24 L30 27 Z" fill="#3d546e" stroke="#2f271b" strokeWidth="1.8" />
      <circle cx="37" cy="21" r="2" fill="#2f271b" />
      <path d="M18 49 H49 V55 H18 Z" fill="#6d4323" stroke="#2f271b" strokeWidth="2" />
      <polygon points="32,4 38,14 26,14" fill="#a04136" stroke="#2f271b" strokeWidth="2" />
    </svg>
  );
};

export const BarracksModal: React.FC<BarracksModalProps> = ({
  def,
  state,
  nowMs,
  initialTab = 'detalhes',
  onClose,
  onTrainBatch,
  onUpgrade,
  onCancelConstruction,
  onFocusPlot,
  onBackToInterior,
}) => {
  const rt = state.plots[def.id] ?? { level: 1 };
  const lv = Math.max(1, rt.level);
  const stats = useMemo(() => getBarracksStats(lv), [lv]);
  const capacity = getBarracksBatchCapacity(lv, state.plots[def.id]);
  const nextStats = lv < MAX_BUILDING_LEVEL ? getBarracksStats(lv + 1) : null;
  const levelTable = useMemo(() => getBarracksLevelTable(), []);
  const bonusSpeedPct = useMemo(() => getBonusTrainingSpeedPct(state), [state]);
  const unlockedTier = getBarracksUnlockedTroopTier(lv);

  const [tab, setTab] = useState<BarracksTab>(initialTab);
  const [showLevelTable, setShowLevelTable] = useState(false);
  const [showAttributes, setShowAttributes] = useState(false);
  const [selectedTroop, setSelectedTroop] = useState<TroopType>('shield');
  const [qty, setQty] = useState<number>(1);

  const batchLimits = useMemo(
    () => getMaxTrainableBatch(state, selectedTroop),
    [state, selectedTroop]
  );

  // effectiveQty is derived/clamped cleanly below without a synchronous effect

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showLevelTable) setShowLevelTable(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, showLevelTable]);

  const activeSpec = TROOP_SPECS[selectedTroop];
  const effectiveQty = batchLimits.maxBatch > 0 ? Math.min(batchLimits.maxBatch, Math.max(1, qty)) : 1;
  const totalGoldCost = activeSpec.cost.gold * effectiveQty;
  const totalFoodCost = activeSpec.cost.food * effectiveQty;
  const canAffordBatch = state.gold >= totalGoldCost && state.food >= totalFoodCost && batchLimits.maxBatch >= 1;
  const trainingTimes = useMemo(
    () => getBatchTrainingSeconds(selectedTroop, effectiveQty, lv, bonusSpeedPct),
    [selectedTroop, effectiveQty, lv, bonusSpeedPct]
  );
  const attrs = useMemo(() => getTroopAttributes(selectedTroop, lv), [selectedTroop, lv]);
  const recommendations = useMemo(
    () => getBarracksRecommendations(state, selectedTroop),
    [state, selectedTroop]
  );

  const activeBuilds = getActiveConstructionsList(state);
  const maxBuilders = getMaxBuilders(state);
  const isBuilderBusy = !rt.construction && activeBuilds.length >= maxBuilders;
  const onboardingBlockMsg =
    !rt.construction && !isBuilderBusy ? getOnboardingBlockReason(state, def.id, 'upgrade') : null;
  const upgradeCost = lv < MAX_BUILDING_LEVEL ? getUpgradeCost(def, lv, rt) : null;
  const upgradeDurationSec =
    lv < MAX_BUILDING_LEVEL ? getConstructionDurationSeconds('barracks', lv + 1) : 0;
  const canAffordUpgrade =
    upgradeCost != null && state.gold >= upgradeCost.gold && state.food >= upgradeCost.food;
  const constructionRemSec = rt.construction
    ? Math.max(0, (rt.construction.endsAt - nowMs) / 1000)
    : 0;

  const currentMilestone =
    BARRACKS_TIER_MILESTONES.find((m) => m.tier === unlockedTier) ?? BARRACKS_TIER_MILESTONES[0];

  const handleTrainSubmit = () => {
    if (!canAffordBatch) return;
    onTrainBatch(selectedTroop, effectiveQty);
  };

  // === SUB-VIEW: Full Level Table (Níveis 1–25) matching screenshot ===
  if (showLevelTable) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c160e]/60 p-3 backdrop-blur-[2px]"
        onClick={() => setShowLevelTable(false)}
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="barracks-table-title"
          data-testid="barracks-level-table"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[460px] max-h-[86vh] flex flex-col overflow-hidden rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] text-[#3a3124] shadow-[0_18px_40px_rgba(18,13,8,0.55)]"
        >
          <div className="relative flex items-center justify-center px-11 py-2.5 bg-[#b4a688] border-b-[2px] border-[#8c7f62] shrink-0">
            <button
              type="button"
              onClick={() => setShowLevelTable(false)}
              aria-label="Voltar ao Quartel"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-[6px] bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.6]" />
            </button>
            <h2 id="barracks-table-title" className="text-[17px] font-black text-[#2f271b]">
              Detalhes
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Quartel"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-[6px] bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2.6]" />
            </button>
          </div>

          <div className="p-3 overflow-y-auto space-y-2.5">
            <div className="rounded-[8px] bg-[#e5dac2] border border-[#c7baa0] px-3 py-2 text-center text-[12px] font-bold text-[#493c28]">
              Treina tropas em lotes. Aprimore o Quartel para liberar maior capacidade, velocidade e graus mais altos.
            </div>
            <div className="rounded-[8px] overflow-hidden border border-[#c7baa0]">
              <div className="grid grid-cols-4 bg-[#b9a47e] text-[#2f271b] text-[10.5px] font-black text-center px-2 py-2 border-b border-[#8c7f62]">
                <span>Nível</span>
                <span>Capacidade</span>
                <span>Velocidade</span>
                <span>Poder</span>
              </div>
              <div className="divide-y divide-[#dfd3b8]">
                {levelTable.map((row) => {
                  const isCurrent = row.level === lv;
                  return (
                    <div
                      key={row.level}
                      className={`grid grid-cols-4 items-center text-center px-2 py-1.5 text-[12px] tabular-nums ${
                        isCurrent
                          ? 'bg-[#f4d87c] font-black text-[#3a2805] border-y-[1.8px] border-[#b7892e]'
                          : row.level % 2 === 0
                            ? 'bg-[#e9dfc8] font-bold text-[#493c28]'
                            : 'bg-[#f7f2e6] font-bold text-[#493c28]'
                      }`}
                    >
                      <span>{row.level}</span>
                      <span>{row.trainingCapacity}</span>
                      <span>{row.trainingSpeedPct.toFixed(1).replace('.', ',')}%</span>
                      <span>{formatGroupedStat(row.power)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#1c160e]/55 p-3 backdrop-blur-[1.5px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="barracks-modal-title"
        data-testid="barracks-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[468px] max-h-[90vh] flex flex-col overflow-hidden rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] text-[#3a3124] shadow-[0_18px_40px_rgba(18,13,8,0.55)]"
      >
        {/* Header */}
        <div className="relative flex items-center justify-center px-11 py-2.5 bg-[#b4a688] border-b-[2px] border-[#8c7f62] shrink-0">
          <h2 id="barracks-modal-title" className="text-[17px] font-black text-[#2f271b]">
            Quartel · Nv. {lv}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Quartel"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-[6px] bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4 stroke-[2.6]" />
          </button>
        </div>

        {/* Construction in progress notice */}
        {rt.construction && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#efe2bf] border-b border-[#c5a14c] text-[11px] font-extrabold text-[#4f340a] shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#a06a14]" />
              Em obra para Nv {rt.construction.targetLevel} · {formatDurationCompact(constructionRemSec)}
            </span>
            <button
              type="button"
              onClick={() => onCancelConstruction(def.id)}
              className="px-2 py-1 rounded-[5px] bg-[#a04136] hover:bg-[#8a352c] text-white text-[10px] font-black cursor-pointer"
            >
              Cancelar (100%)
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-3 overflow-y-auto space-y-2.5">
          {/* === TAB 1: DETALHES === */}
          {tab === 'detalhes' && (
            <>
              <div className="flex flex-col items-center pt-1 pb-0.5">
                <BarracksEmblem />
                <div className="text-[14px] font-black text-[#3a3124] -mt-1">
                  Nv. {lv} · Grau {currentMilestone.roman} ({currentMilestone.label})
                </div>
              </div>

              <section className="rounded-[9px] overflow-hidden border border-[#c7baa0] bg-[#faf7ee]">
                <div className="px-3 py-1.5 bg-[#dfd3b8] border-b border-[#c7baa0] text-center">
                  <span className="text-[12px] font-black text-[#3a3124]">Resumo da Construção</span>
                </div>
                <p className="px-3 py-2 text-[12px] font-bold text-[#4f422e] text-center leading-snug">
                  Treina Arqueiros, Escudeiros e Cavaleiros em lotes. Aprimore o Quartel para liberar mais capacidade, velocidade e graus superiores.
                </p>
              </section>

              <section className="rounded-[9px] overflow-hidden border border-[#c7baa0] bg-[#faf7ee]">
                <div className="px-3 py-1.5 bg-[#dfd3b8] border-b border-[#c7baa0] text-center">
                  <span className="text-[12px] font-black text-[#3a3124]">Bônus</span>
                </div>
                <div className="divide-y divide-[#e3d8c0] text-[12.5px]">
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="font-bold text-[#5a4d36]">Capacidade de Treinamento</span>
                    <span className="font-black tabular-nums text-[#3a3124]">
                      {capacity}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="font-bold text-[#5a4d36]">Velocidade de Treinamento</span>
                    <span className="font-black tabular-nums text-[#3a3124]">
                      {stats.trainingSpeedPct.toFixed(1).replace('.', ',')}%
                      {bonusSpeedPct > 0 && (
                        <span className="text-[#4f7222] ml-1">
                          +{bonusSpeedPct.toFixed(1).replace('.', ',')}%
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="font-bold text-[#5a4d36]">Poder</span>
                    <span className="font-black tabular-nums text-[#3a3124]">
                      {formatGroupedStat(stats.power)}
                    </span>
                  </div>
                </div>
              </section>

              <button
                type="button"
                data-testid="barracks-more-details-btn"
                onClick={() => setShowLevelTable(true)}
                className="w-full h-10 rounded-[8px] bg-[#d9a42e] hover:bg-[#c89422] border-[2px] border-[#8b6312] text-[#3a2704] text-[13.5px] font-black shadow-[0_2px_0_#8b6312] cursor-pointer transition-colors"
              >
                Mais Detalhes
              </button>
            </>
          )}

          {/* === TAB 2: TREINAR === */}
          {tab === 'treinar' && (
            <>
              {/* Hero showcase card */}
              <div className="rounded-[9px] border border-[#c7baa0] bg-[#e9e0ca] p-2.5 flex items-center gap-3 relative">
                <div className="w-[74px] h-[74px] rounded-[9px] bg-[#faf7ee] border-[2px] border-[#b7aa8e] flex items-center justify-center shrink-0">
                  <TroopSilhouette type={selectedTroop} className="w-14 h-14" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[14px] font-black text-[#2f271b]">
                      {activeSpec.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[4px] bg-[#efe2bf] border border-[#b7892e] text-[#5e3d0a] text-[10px] font-black">
                      Grau {currentMilestone.roman}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-[#5e513b] leading-snug mt-0.5">
                    {getUnitRoleSummary(selectedTroop)}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-2 text-[10.5px] font-extrabold text-[#493c28]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3 text-[#6e5d42]" />
                      Atuais: {formatGroupedStat(state.troops?.[selectedTroop] ?? 0)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <PowerFistIcon className="w-3.5 h-3.5" />
                      +{attrs.power}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="barracks-toggle-attrs-btn"
                  onClick={() => setShowAttributes((v) => !v)}
                  title="Ver atributos"
                  className={`self-start p-1.5 rounded-[6px] border cursor-pointer transition-colors ${
                    showAttributes
                      ? 'bg-[#6e6043] border-[#3d3428] text-white'
                      : 'bg-[#faf7ee] border-[#b7aa8e] text-[#493c28] hover:bg-[#f2ede0]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>

              {/* Unit selector (Escudeiro / Arqueiro / Cavaleiro) */}
              <div className="grid grid-cols-3 gap-2">
                {TROOP_ORDER.map((t) => {
                  const spec = TROOP_SPECS[t];
                  const isSel = selectedTroop === t;
                  const owned = state.troops?.[t] ?? 0;
                  return (
                    <button
                      key={t}
                      type="button"
                      data-testid={`barracks-unit-${t}`}
                      onClick={() => setSelectedTroop(t)}
                      className={`rounded-[8px] px-2 py-2 border-[2px] text-center cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-[#faf7ee] border-[#b7892e] text-[#2f271b] shadow-xs'
                          : 'bg-[#dfd3b8] hover:bg-[#d5c7a7] border-[#a99878] text-[#4a3e2b]'
                      }`}
                    >
                      <div className="text-[12px] font-black">{spec.name}</div>
                      <div className="text-[10px] font-extrabold text-[#6e5d42] tabular-nums">
                        {formatGroupedStat(owned)} un.
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Grau I–VII unlock track */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {BARRACKS_TIER_MILESTONES.map((m) => {
                  const isUnlocked = lv >= m.unlockLevel;
                  const isCurrent = m.tier === unlockedTier;
                  return (
                    <div
                      key={m.tier}
                      title={`${m.label} — libera no Quartel Nv ${m.unlockLevel} (+${m.powerBonusPct}% atributos)`}
                      className={`flex-1 min-w-[46px] rounded-[6px] py-1 px-1 text-center border ${
                        isCurrent
                          ? 'bg-[#f4d87c] border-[#a87c1f] text-[#3a2805]'
                          : isUnlocked
                            ? 'bg-[#e6edd1] border-[#7c8c42] text-[#3f4f1c]'
                            : 'bg-[#e3dac7] border-[#bcb098] text-[#837660]'
                      }`}
                    >
                      <div className="text-[11px] font-black flex items-center justify-center gap-0.5">
                        {!isUnlocked && <Lock className="w-2.5 h-2.5" />}
                        {m.roman}
                      </div>
                      <div className="text-[9px] font-bold">Nv {m.unlockLevel}</div>
                    </div>
                  );
                })}
              </div>

              {/* Attributes drawer OR Batch training controls */}
              {showAttributes ? (
                <section
                  data-testid="barracks-attributes-panel"
                  className="rounded-[9px] border border-[#c7baa0] bg-[#faf7ee] p-2.5"
                >
                  <div className="text-[11.5px] font-black text-[#493c28] text-center mb-2">
                    Atributos · {activeSpec.name} (Grau {currentMilestone.roman})
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                    {[
                      { icon: PowerFistIcon, label: 'Poder', val: attrs.power, max: 350 },
                      { icon: Swords, label: 'Ataque', val: attrs.attack, max: 36 },
                      { icon: Shield, label: 'Defesa', val: attrs.defense, max: 26 },
                      { icon: Heart, label: 'Vida', val: attrs.hp, max: 32 },
                      { icon: Zap, label: 'Letalidade', val: attrs.lethality, max: 30 },
                      { icon: Footprints, label: 'Velocidade', val: attrs.speed, max: 20 },
                      { icon: Package, label: 'Carga', val: attrs.carry, max: 260 },
                    ].map(({ icon: Icon, label, val, max }) => (
                      <div key={label}>
                        <div className="flex items-center justify-between font-extrabold text-[#493c28]">
                          <span className="inline-flex items-center gap-1">
                            <Icon className="w-3.5 h-3.5 text-[#6e5d42]" />
                            {label}
                          </span>
                          <span className="tabular-nums">{val}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#dfd3b8] overflow-hidden mt-0.5">
                          <div
                            className="h-full bg-[#8d9c48]"
                            style={{ width: `${Math.min(100, Math.round((val / max) * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : (
                <section className="rounded-[9px] border border-[#c7baa0] bg-[#faf7ee] p-2.5 space-y-2.5">
                  {/* Resource cost rows */}
                  <div className="grid grid-cols-2 gap-2 text-[11.5px] font-black tabular-nums">
                    <div
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-[7px] border ${
                        state.gold >= totalGoldCost
                          ? 'bg-[#f4e9cb] border-[#c8a34b] text-[#473008]'
                          : 'bg-[#f6dfdf] border-[#b45046] text-[#7c261d]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-[4px] bg-[#5c481c] border border-[#3d2f0e] flex items-center justify-center shrink-0">
                          <GoldCoinIcon className="w-3.5 h-3.5" />
                        </span>
                        Ouro
                      </span>
                      <span>
                        {formatCompactGold(state.gold)}/{formatCompactGold(totalGoldCost)}
                      </span>
                    </div>
                    <div
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-[7px] border ${
                        state.food >= totalFoodCost
                          ? 'bg-[#e6edd1] border-[#8b9e4b] text-[#354614]'
                          : 'bg-[#f6dfdf] border-[#b45046] text-[#7c261d]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-[4px] bg-[#56662c] border border-[#39451a] flex items-center justify-center shrink-0">
                          <FoodIcon className="w-3.5 h-3.5" />
                        </span>
                        Comida
                      </span>
                      <span>
                        {formatCompactGold(state.food)}/{formatCompactGold(totalFoodCost)}
                      </span>
                    </div>
                  </div>

                  {/* Quantity slider matching reference */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      disabled={effectiveQty <= 1}
                      aria-label="Diminuir quantidade"
                      className="w-7 h-7 rounded-[6px] bg-[#b4a688] hover:bg-[#a29374] disabled:opacity-40 border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Minus className="w-4 h-4 stroke-[2.6]" />
                    </button>
                    <input
                      type="range"
                      data-testid="barracks-qty-slider"
                      min={1}
                      max={Math.max(1, batchLimits.maxBatch)}
                      value={effectiveQty}
                      disabled={batchLimits.maxBatch <= 1}
                      onChange={(e) => setQty(Number(e.target.value))}
                      className="flex-1 accent-[#8d9c48] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.min(Math.max(1, batchLimits.maxBatch), q + 1))}
                      disabled={effectiveQty >= Math.max(1, batchLimits.maxBatch)}
                      aria-label="Aumentar quantidade"
                      className="w-7 h-7 rounded-[6px] bg-[#b4a688] hover:bg-[#a29374] disabled:opacity-40 border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4 stroke-[2.6]" />
                    </button>
                    <span
                      data-testid="barracks-qty-value"
                      className="min-w-[38px] text-center px-1.5 py-1 rounded-[6px] bg-[#3b3124] text-[#fbf8ef] text-[12px] font-black tabular-nums"
                    >
                      {effectiveQty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQty(Math.max(1, batchLimits.maxBatch))}
                      disabled={batchLimits.maxBatch <= 1}
                      className="px-2 py-1 rounded-[6px] bg-[#dfd3b8] hover:bg-[#d1c3a3] disabled:opacity-40 border border-[#9d8d6f] text-[#3a3124] text-[10.5px] font-black cursor-pointer"
                    >
                      Máx
                    </button>
                  </div>

                  {/* Original vs boosted duration preview */}
                  <div className="flex items-center justify-between text-[10.5px] font-extrabold text-[#5e5038]">
                    <span>
                      Capacidade do lote: <strong className="tabular-nums">{capacity}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <span className="line-through text-[#8c7e65]">
                        {formatTrainingClock(trainingTimes.rawSeconds)}
                      </span>
                      <span className="text-[#49691f]">
                        {formatTrainingClock(trainingTimes.boostedSeconds)}
                      </span>
                    </span>
                  </div>

                  {/* Train button */}
                  <button
                    type="button"
                    data-testid="barracks-train-btn"
                    disabled={!canAffordBatch}
                    onClick={handleTrainSubmit}
                    className="w-full h-11 rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] disabled:opacity-45 border-[2px] border-[#4f5827] text-white text-[14px] font-black shadow-[0_3px_0_#4f5827] cursor-pointer transition-colors"
                  >
                    Treinar {effectiveQty}x {activeSpec.name}
                  </button>
                </section>
              )}
            </>
          )}

          {/* === TAB 3: APRIMORAR === */}
          {tab === 'aprimorar' && (
            <section className="rounded-[9px] border border-[#c7baa0] bg-[#faf7ee] p-3 space-y-2.5">
              {nextStats && upgradeCost ? (
                <>
                  <div className="text-center">
                    <div className="text-[14px] font-black text-[#2f271b]">
                      Aprimorar para Nível {lv + 1}
                    </div>
                    <div className="text-[11px] font-bold text-[#6a5c44]">
                      Duração: {formatDurationCompact(upgradeDurationSec)}
                    </div>
                  </div>
                  <div className="divide-y divide-[#e3d8c0] rounded-[8px] border border-[#d6c9b0] bg-[#f5efe0] text-[12px]">
                    <div className="flex items-center justify-between px-3 py-2">
                      <span className="font-bold text-[#5a4d36]">Capacidade de Treinamento</span>
                      <span className="font-black tabular-nums">
                        {capacity}{' '}
                        <span className="text-[#4f7222]">
                          → {getBarracksBatchCapacity(lv + 1, state.plots[def.id])}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2">
                      <span className="font-bold text-[#5a4d36]">Velocidade de Treinamento</span>
                      <span className="font-black tabular-nums">
                        {stats.trainingSpeedPct.toFixed(1).replace('.', ',')}%{' '}
                        <span className="text-[#4f7222]">
                          → {nextStats.trainingSpeedPct.toFixed(1).replace('.', ',')}%
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2">
                      <span className="font-bold text-[#5a4d36]">Poder</span>
                      <span className="font-black tabular-nums">
                        {formatGroupedStat(stats.power)}{' '}
                        <span className="text-[#4f7222]">→ {formatGroupedStat(nextStats.power)}</span>
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11.5px] font-black tabular-nums">
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-[7px] bg-[#f4e9cb] border border-[#c8a34b] text-[#473008]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-[4px] bg-[#5c481c] border border-[#3d2f0e] flex items-center justify-center shrink-0">
                          <GoldCoinIcon className="w-3.5 h-3.5" />
                        </span>
                        Ouro
                      </span>
                      <span>
                        {formatCompactGold(state.gold)}/{formatCompactGold(upgradeCost.gold)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-[7px] bg-[#e6edd1] border border-[#8b9e4b] text-[#354614]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-[4px] bg-[#56662c] border border-[#39451a] flex items-center justify-center shrink-0">
                          <FoodIcon className="w-3.5 h-3.5" />
                        </span>
                        Comida
                      </span>
                      <span>
                        {formatCompactGold(state.food)}/{formatCompactGold(upgradeCost.food)}
                      </span>
                    </div>
                  </div>
                  {(onboardingBlockMsg || isBuilderBusy) && (
                    <div className="flex items-center gap-2 rounded-[7px] bg-[#f8ecda] border border-[#c88d3a] px-2.5 py-1.5 text-[11px] font-bold text-[#7a4508]">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span className="flex-1">
                        {onboardingBlockMsg ?? 'Construtor ocupado no momento.'}
                      </span>
                      {onboardingBlockMsg && onFocusPlot && getPlotDef('moinho') && (
                        <button
                          type="button"
                          onClick={() => onFocusPlot(activeBuilds[0]?.plotId ?? 'moinho')}
                          className="underline font-black cursor-pointer shrink-0"
                        >
                          Ir
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="barracks-upgrade-btn"
                    disabled={Boolean(rt.construction) || isBuilderBusy || Boolean(onboardingBlockMsg) || !canAffordUpgrade}
                    onClick={() => onUpgrade(def.id)}
                    className="w-full h-11 rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] disabled:opacity-45 border-[2px] border-[#4f5827] text-white text-[14px] font-black shadow-[0_3px_0_#4f5827] cursor-pointer transition-colors"
                  >
                    {rt.construction ? 'Melhoria em andamento...' : `Aprimorar Quartel (Nv ${lv + 1})`}
                  </button>
                </>
              ) : (
                <div className="text-center py-4 text-[13px] font-black text-[#4f6d24]">
                  Quartel no nível máximo (Nv {MAX_BUILDING_LEVEL})!
                </div>
              )}
            </section>
          )}

          {/* Contextual recommendations footer inside Quartel */}
          {recommendations.length > 0 && (
            <div className="space-y-1.5 pt-0.5">
              {recommendations.map((rec) => {
                const isWarn = rec.tone === 'warn';
                const isGood = rec.tone === 'good';
                return (
                  <div
                    key={rec.id}
                    className={`flex items-start gap-2 rounded-[7px] px-2.5 py-1.5 border ${
                      isWarn
                        ? 'bg-[#f8ecda] border-[#c88d3a]'
                        : isGood
                          ? 'bg-[#edf2dc] border-[#96ab54]'
                          : 'bg-[#f5efe0] border-[#cfc1a4]'
                    }`}
                  >
                    {isWarn ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#a35a14] mt-0.5 shrink-0" />
                    ) : isGood ? (
                      <Sparkles className="w-3.5 h-3.5 text-[#556f20] mt-0.5 shrink-0" />
                    ) : (
                      <Lightbulb className="w-3.5 h-3.5 text-[#9a6b15] mt-0.5 shrink-0" />
                    )}
                    <div className="text-[10.5px] leading-snug">
                      <span className="font-black text-[#3a3124]">{rec.title}: </span>
                      <span className="font-semibold text-[#5f523d]">{rec.detail}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Abas de baixo: Detalhes / Aprimorar / Treinar / Interior (fora de obra) */}
        <div
          className={`grid ${onBackToInterior ? 'grid-cols-4' : 'grid-cols-3'} gap-2 p-2.5 bg-[#dfd3b8] border-t-[2px] border-[#b4a688] shrink-0`}
        >
          {[
            { id: 'detalhes' as const, label: 'Detalhes', icon: FileText },
            { id: 'aprimorar' as const, label: 'Aprimorar', icon: ArrowUpCircle },
            { id: 'treinar' as const, label: 'Treinar', icon: Shield },
          ].map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`barracks-tab-${id}`}
                onClick={() => setTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-[8px] border-[2px] text-[11.5px] font-black cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#6e6043] border-[#3d3428] text-[#fbf8ef] shadow-inner'
                    : 'bg-[#faf7ee] hover:bg-[#f2ede0] border-[#a99878] text-[#493c28]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
          {onBackToInterior && (
            <button
              type="button"
              data-testid="barracks-tab-interior"
              onClick={onBackToInterior}
              className="flex flex-col items-center justify-center gap-0.5 py-2 rounded-[8px] border-[2px] text-[11.5px] font-black cursor-pointer transition-colors bg-[#faf7ee] hover:bg-[#f2ede0] border-[#a99878] text-[#493c28]"
            >
              <Users className="w-4 h-4" />
              Interior
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
