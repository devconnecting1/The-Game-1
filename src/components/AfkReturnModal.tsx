import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Compass,
  Hammer,
  Lightbulb,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildAfkRecommendations,
  formatAfkClock,
  getAfkProgressRatio,
  summarizeAfkTotals,
  type AfkRecommendation,
} from '../game/afkRecommendations';
import type { AfkProgressReport, KingdomState } from '../game/kingdomState';
import { FoodIcon, GoldCoinIcon, formatCompactGold, formatGroupedStat } from './KingshotIcons';

export interface AfkReturnModalProps {
  report: AfkProgressReport;
  state: KingdomState;
  onConfirm: () => void;
  onAction: (rec: AfkRecommendation) => void;
}

export const AfkReturnModal: React.FC<AfkReturnModalProps> = ({
  report,
  state,
  onConfirm,
  onAction,
}) => {
  const totals = useMemo(() => summarizeAfkTotals(report, state), [report, state]);
  const recommendations = useMemo(() => buildAfkRecommendations(report, state), [report, state]);
  const clockLabel = formatAfkClock(report.cappedSeconds);
  const progressPct = Math.round(getAfkProgressRatio(report.cappedSeconds) * 1000) / 10;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        onConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onConfirm]);

  const hasAnyLoot =
    totals.totalGold > 0 ||
    totals.totalFood > 0 ||
    totals.completedCount > 0 ||
    totals.gatherCount > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c160e]/60 p-3 backdrop-blur-[2px]"
      onClick={onConfirm}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="afk-return-title"
        data-testid="afk-return-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] max-h-[90vh] flex flex-col overflow-hidden rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] text-[#3a3124] shadow-[0_18px_40px_rgba(18,13,8,0.55)]"
      >
        {/* Warm parchment header matching native game modals */}
        <div className="relative flex items-center justify-center px-11 py-2.5 bg-[#b4a688] border-b-[2px] border-[#8c7f62] shrink-0">
          <h2
            id="afk-return-title"
            className="text-[17px] font-black tracking-tight text-[#2f271b] text-center"
          >
            Bem-vindo(a) de volta!
          </h2>
          <button
            type="button"
            onClick={onConfirm}
            aria-label="Fechar resumo off-line"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-[6px] bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4 stroke-[2.6]" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-3 space-y-2.5 overflow-y-auto">
          {/* Tempo Off-line section */}
          <section className="rounded-[9px] overflow-hidden border border-[#c7baa0] bg-[#faf7ee]">
            <div className="px-3 py-1.5 bg-[#dfd3b8] border-b border-[#c7baa0] text-center">
              <span className="text-[12px] font-black text-[#3a3124]">Tempo Off-line</span>
            </div>
            <div className="px-3.5 py-2.5 flex flex-col items-center gap-1.5">
              <div className="w-full flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#efe2bf] border-[1.8px] border-[#a97824] flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-[#8c4b1c]" />
                </div>
                <div className="relative flex-1 h-7 rounded-full bg-[#7d705c] border-[1.8px] border-[#4b4030] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      report.wasCapped
                        ? 'bg-gradient-to-r from-[#c88d26] to-[#e0aa3a]'
                        : 'bg-gradient-to-r from-[#738732] to-[#98ae4d]'
                    }`}
                    style={{ width: `${Math.max(report.cappedSeconds > 0 ? 3 : 0, progressPct)}%` }}
                  />
                  <span
                    data-testid="afk-elapsed-clock"
                    className="absolute inset-0 flex items-center justify-center text-[13px] font-black tabular-nums text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]"
                  >
                    {clockLabel}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-center">
                <span className="text-[11px] font-extrabold text-[#5f523c]">
                  Lucro máx. off-line: 12h
                </span>
                {report.wasCapped && (
                  <span className="px-2 py-0.5 rounded-[5px] bg-[#f4dec0] border border-[#b77424] text-[#7a4508] text-[10px] font-black">
                    Limite atingido
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Lucro Off-line section */}
          <section className="rounded-[9px] overflow-hidden border border-[#c7baa0] bg-[#faf7ee]">
            <div className="px-3 py-1.5 bg-[#d9b86c] border-b border-[#b7892e] text-center">
              <span className="text-[12px] font-black text-[#473008]">Lucro Off-line</span>
            </div>
            <div className="p-2.5 bg-[#efe2bf]">
              {hasAnyLoot ? (
                <div className="grid grid-cols-2 gap-2">
                  {/* Ouro */}
                  <div
                    data-testid="afk-loot-gold"
                    className="flex items-center gap-2.5 rounded-[8px] bg-[#faf7ee] border-[1.8px] border-[#b7892e] px-2.5 py-2 shadow-xs"
                  >
                    <div className="w-9 h-9 rounded-[7px] bg-[#5c481c] border border-[#3d2f0e] flex items-center justify-center shrink-0">
                      <GoldCoinIcon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#7a6439]">
                        Ouro
                      </div>
                      <div className="text-[15px] font-black tabular-nums text-[#3a3124] leading-tight">
                        +{formatGroupedStat(totals.totalGold)}
                      </div>
                      {totals.gatherGold > 0 && (
                        <div className="text-[9.5px] font-bold text-[#6f5f42] leading-tight truncate">
                          +{formatGroupedStat(totals.gatherGold)} coleta/saque
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Comida */}
                  <div
                    data-testid="afk-loot-food"
                    className="flex items-center gap-2.5 rounded-[8px] bg-[#faf7ee] border-[1.8px] border-[#8b9d48] px-2.5 py-2 shadow-xs"
                  >
                    <div className="w-9 h-9 rounded-[7px] bg-[#56662c] border border-[#39451a] flex items-center justify-center shrink-0">
                      <FoodIcon className="w-5 h-5 text-[#f7f2e4]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#5a6635]">
                        Comida
                      </div>
                      <div className="text-[15px] font-black tabular-nums text-[#3a3124] leading-tight">
                        +{formatGroupedStat(totals.totalFood)}
                      </div>
                      {totals.gatherFood > 0 && (
                        <div className="text-[9.5px] font-bold text-[#5e6a3b] leading-tight truncate">
                          +{formatGroupedStat(totals.gatherFood)} coleta/saque
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Obras concluídas */}
                  {totals.completedCount > 0 && (
                    <div
                      data-testid="afk-loot-builds"
                      className={`flex items-center gap-2.5 rounded-[8px] bg-[#faf7ee] border-[1.8px] border-[#7f9142] px-2.5 py-2 shadow-xs ${
                        totals.gatherCount === 0 ? 'col-span-2' : ''
                      }`}
                    >
                      <div className="w-9 h-9 rounded-[7px] bg-[#e1ebd0] border border-[#677d32] flex items-center justify-center shrink-0">
                        <Hammer className="w-5 h-5 text-[#495c1e]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#4f6224]">
                          Obras
                        </div>
                        <div className="text-[14px] font-black tabular-nums text-[#3a3124] leading-tight">
                          {totals.completedCount}{' '}
                          {totals.completedCount === 1 ? 'concluída' : 'concluídas'}
                        </div>
                        <div className="text-[9.5px] font-bold text-[#5f543f] leading-tight truncate">
                          {totals.completedLabels.join(', ')}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Coletas / Ataques */}
                  {totals.gatherCount > 0 && (
                    <div
                      data-testid="afk-loot-marches"
                      className={`flex items-center gap-2.5 rounded-[8px] bg-[#faf7ee] border-[1.8px] border-[#8b7a5e] px-2.5 py-2 shadow-xs ${
                        totals.completedCount === 0 ? 'col-span-2' : ''
                      }`}
                    >
                      <div className="w-9 h-9 rounded-[7px] bg-[#e8dfcb] border border-[#8e7a58] flex items-center justify-center shrink-0">
                        <Compass className="w-5 h-5 text-[#5c4829]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#6b5a3e]">
                          Expedições
                        </div>
                        <div className="text-[14px] font-black tabular-nums text-[#3a3124] leading-tight">
                          {totals.gatherCount}{' '}
                          {totals.gatherCount === 1 ? 'retorno' : 'retornos'}
                        </div>
                        <div className="text-[9.5px] font-bold text-[#6f5f42] leading-tight truncate">
                          Cargas entregues no retorno
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-[8px] bg-[#faf7ee] border border-[#c7baa0] px-3 py-2.5 text-center text-[12px] font-bold text-[#6a5c44]">
                  Nenhum recurso foi gerado enquanto você estava ausente.
                </div>
              )}
            </div>
          </section>

          {/* Resumo section */}
          <section className="rounded-[9px] overflow-hidden border border-[#c7baa0] bg-[#faf7ee]">
            <div className="px-3 py-1.5 bg-[#dfd3b8] border-b border-[#c7baa0] text-center">
              <span className="text-[12px] font-black text-[#3a3124]">Resumo</span>
            </div>
            <div className="px-3 py-2 flex items-center justify-around gap-2 text-[12px] font-extrabold">
              <div className="flex items-center gap-1.5 text-[#3a3124]">
                <ShieldCheck className="w-4 h-4 text-[#5b7128] shrink-0" />
                <span>Perdas:</span>
                <span className="tabular-nums font-black">0</span>
              </div>
              <span className="h-4 w-[1px] bg-[#c7baa0]" aria-hidden="true" />
              <div className="flex items-center gap-1.5 text-[#3a3124]">
                <Hammer className="w-4 h-4 text-[#7c6131] shrink-0" />
                <span>Obras:</span>
                <span className="tabular-nums font-black">{totals.completedCount}</span>
              </div>
              <span className="h-4 w-[1px] bg-[#c7baa0]" aria-hidden="true" />
              <div className="flex items-center gap-1.5 text-[#3a3124]">
                <Sparkles className="w-4 h-4 text-[#b7892e] shrink-0" />
                <span className="tabular-nums font-black">
                  +{formatCompactGold(totals.goldPerHour)}/h
                </span>
              </div>
            </div>
          </section>

          {/* Recomendações section */}
          <section
            data-testid="afk-recommendations"
            className="rounded-[9px] overflow-hidden border border-[#c7baa0] bg-[#faf7ee]"
          >
            <div className="px-3 py-1.5 bg-[#e6dac0] border-b border-[#c7baa0] flex items-center justify-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-[#9a6b15]" />
              <span className="text-[12px] font-black text-[#473008]">Recomendações</span>
            </div>
            <div className="p-2 space-y-1.5">
              {recommendations.map((rec) => {
                const isWarn = rec.tone === 'warn';
                const isGood = rec.tone === 'good';
                return (
                  <div
                    key={rec.id}
                    className={`flex items-start gap-2 rounded-[7px] px-2.5 py-2 border ${
                      isWarn
                        ? 'bg-[#f8ecda] border-[#c88d3a]'
                        : isGood
                          ? 'bg-[#edf2dc] border-[#96ab54]'
                          : 'bg-[#f5efe0] border-[#cfc1a4]'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {isWarn ? (
                        <AlertTriangle className="w-4 h-4 text-[#a35a14]" />
                      ) : isGood ? (
                        <Sparkles className="w-4 h-4 text-[#556f20]" />
                      ) : (
                        <Lightbulb className="w-4 h-4 text-[#9a6b15]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[11.5px] font-black text-[#3a3124] leading-snug">
                        {rec.title}
                      </div>
                      <div className="text-[10.5px] font-semibold text-[#5f523d] leading-snug mt-0.5">
                        {rec.detail}
                      </div>
                    </div>
                    {rec.actionLabel && rec.actionTarget && (
                      <button
                        type="button"
                        data-testid={`afk-rec-btn-${rec.id}`}
                        onClick={() => onAction(rec)}
                        className="self-center shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] bg-[#6e6043] hover:bg-[#5b4f36] border border-[#3d3428] text-white text-[10px] font-black cursor-pointer transition-colors"
                      >
                        {rec.actionLabel}
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Confirm footer button */}
        <div className="px-3 pb-3 pt-1.5 bg-[#f2ede0] border-t border-[#d8ccb2] shrink-0">
          <button
            type="button"
            data-testid="afk-confirm-btn"
            onClick={onConfirm}
            className="w-full h-11 rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] active:translate-y-[1px] border-[2px] border-[#4f5827] text-white text-[15px] font-black tracking-wide shadow-[0_3px_0_#4f5827] cursor-pointer transition-colors"
          >
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
};
