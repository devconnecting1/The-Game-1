import React, { useEffect } from 'react';
import {
  ArrowLeft,
  Castle,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Eye,
  Heart,
  Info,
  Lightbulb,
  Palette,
  Search,
  Share2,
  Shield,
  Smile,
  Sparkles,
  Star,
  Swords,
  AlertTriangle,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { CASTLE_THEMES, type CastleTier } from '../game/castleTheme';
import { attackPlan, marchPhase, maxGatherTeams, type GatherMarch } from '../game/gathering';
import {
  CITY_BONUS_LABELS,
  CASTLE_RELATION_STYLES,
  formatShortDuration,
  type CastleEquipmentSlot,
  type CastleProfile,
  type CastleRecommendation,
  type CastleRelation,
  type CastleScoutReport,
  type CityBonusSummary,
} from '../game/worldCastleIntel';
import { getWorldCoords, type WorldPlace } from '../game/worldMapSpec';
import { KingAvatarIcon } from './KingshotIcons';
import { TROOP_SPECS, type TroopType } from '../game/kingdomState';

function fmt(n: number): string {
  return Math.floor(Math.max(0, n)).toLocaleString('pt-BR');
}

function rgbCss([r, g, b]: [number, number, number]): string {
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

function rgb255([r, g, b]: [number, number, number]): string {
  return `rgb(${r}, ${g}, ${b})`;
}

const BOT_AVATAR_THEMES = [
  { bg: '#f2d3c2', coat: '#8e2b25', trim: '#d9a441', hat: '#4a2b20' },
  { bg: '#d9e3c6', coat: '#5b3a29', trim: '#d87a38', hat: '#2f241c' },
  { bg: '#e3d8f0', coat: '#533568', trim: '#e0b84b', hat: '#31203d' },
  { bg: '#cfdce8', coat: '#2c4760', trim: '#c7d2dc', hat: '#1e2f40' },
  { bg: '#e8d7bd', coat: '#703d22', trim: '#e0b248', hat: '#3b2416' },
];

/** Avatar estilizado de governador (seu rei dourado ou comandante inimigo colorido). */
export const GovernorAvatar: React.FC<{
  profile: CastleProfile;
  className?: string;
}> = ({ profile, className = 'w-12 h-12' }) => {
  if (profile.isOwn) {
    return <KingAvatarIcon className={className} />;
  }
  const theme = BOT_AVATAR_THEMES[profile.paletteSeed % BOT_AVATAR_THEMES.length];
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="8" fill={theme.bg} />
      <path d="M0 45 L64 25 L64 64 L0 64 Z" fill="#000000" opacity="0.08" />
      <path
        d="M10 64 C12 48, 52 48, 54 64 Z"
        fill={theme.coat}
        stroke="#241c14"
        strokeWidth="2.4"
      />
      <path d="M22 50 L32 62 L42 50" fill="#e8dfd0" stroke="#241c14" strokeWidth="1.8" />
      <path
        d="M18 28 C18 20, 46 20, 46 28 L46 40 C46 48, 18 48, 18 40 Z"
        fill="#e9bc95"
        stroke="#241c14"
        strokeWidth="2.4"
      />
      <path
        d="M19 36 C21 49, 27 52, 32 52 C37 52, 43 49, 45 36 L40 38 C37 42, 27 42, 24 38 Z"
        fill={theme.hat}
        stroke="#241c14"
        strokeWidth="1.8"
      />
      <path d="M22 28 L29 30" stroke="#241c14" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M42 28 L35 30" stroke="#241c14" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="26" cy="32" r="1.9" fill="#241c14" />
      <circle cx="38" cy="32" r="1.9" fill="#241c14" />
      {/* Chapéu de comandante */}
      <path
        d="M10 24 L20 11 L32 15 L44 11 L54 24 Z"
        fill={theme.hat}
        stroke="#241c14"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <rect
        x="15"
        y="21"
        width="34"
        height="4.5"
        fill={theme.trim}
        stroke="#241c14"
        strokeWidth="1.6"
      />
      <circle cx="32" cy="18" r="2.4" fill="#d8453a" stroke="#241c14" strokeWidth="1.2" />
    </svg>
  );
};

function recToneStyle(tone: CastleRecommendation['tone']): string {
  if (tone === 'ok') return 'bg-[#eaf6e4] border-[#8fbf4f] text-[#284516]';
  if (tone === 'warn') return 'bg-[#fcf0e2] border-[#d88c3a] text-[#5e340c]';
  if (tone === 'info') return 'bg-[#e6f1f8] border-[#4e90b5] text-[#1a435a]';
  return 'bg-[#f4efe1] border-[#b7a582] text-[#473b29]';
}

function RecIcon({ tone }: { tone: CastleRecommendation['tone'] }) {
  if (tone === 'ok') return <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#4c8423]" />;
  if (tone === 'warn') return <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#c9731e]" />;
  if (tone === 'info') return <Info className="w-3.5 h-3.5 shrink-0 text-[#2f749c]" />;
  return <Lightbulb className="w-3.5 h-3.5 shrink-0 text-[#9c7926]" />;
}

function phaseText(march: GatherMarch, nowMs: number): string {
  const phase = marchPhase(march, nowMs);
  if (phase === 'volta') return 'Voltando';
  if (march.kind === 'bot') return phase === 'ida' ? 'Marchando' : 'Atacando';
  return phase === 'ida' ? 'Indo' : 'Coletando';
}

export interface WorldCastleCardProps {
  place: WorldPlace;
  profile: CastleProfile;
  recommendations: CastleRecommendation[];
  isFavorite: boolean;
  isLiked: boolean;
  armyPower: number;
  marches: GatherMarch[];
  restingUntilMs: number;
  teamTotal: number;
  nowMs: number;
  onClose: () => void;
  onToggleFavorite: () => void;
  onToggleLike: () => void;
  onShare: () => void;
  onOpenProfile: () => void;
  onVisit: () => void;
  onScout: () => void;
  onAttack: () => void;
  onOpenBonuses: () => void;
  onOpenVisuals: () => void;
  onReturnToCity: () => void;
  onOpenTroops: () => void;
  onChangeRelation?: (relation: CastleRelation) => void;
}

/**
 * Cartão flutuante exibido ao clicar no seu castelo ou em um castelo/base Bot no Mapa do Mundo,
 * inspirado nos prints de referência (cabeçalho verde-água, estrela/compartilhar, avatar com lupa,
 * curtidas, estatísticas, recomendações contextuais e ações rápidas).
 */
export const WorldCastleCard: React.FC<WorldCastleCardProps> = ({
  place,
  profile,
  recommendations,
  isFavorite,
  isLiked,
  armyPower,
  marches,
  restingUntilMs,
  teamTotal,
  nowMs,
  onClose,
  onToggleFavorite,
  onToggleLike,
  onShare,
  onOpenProfile,
  onVisit,
  onScout,
  onAttack,
  onOpenBonuses,
  onOpenVisuals,
  onReturnToCity,
  onOpenTroops,
  onChangeRelation,
}) => {
  const isOwn = profile.isOwn;
  const relStyle = CASTLE_RELATION_STYLES[profile.relation];
  const coords = getWorldCoords(place.x, place.z);
  const likeCount = profile.baseLikes + (isLiked ? 1 : 0);

  const plan = !isOwn ? attackPlan(place.level, place.x, place.z) : null;
  const march = !isOwn ? marches.find((m) => m.placeId === place.id) : undefined;
  const restMs = Math.max(0, restingUntilMs - nowMs);
  const weak = plan ? armyPower < plan.power : false;
  const attackBlocked = !isOwn
    ? march
      ? `${phaseText(march, nowMs)}: ${formatShortDuration((march.returnAt - nowMs) / 1000)}`
      : restMs > 0
        ? `Se recompondo: ${formatShortDuration(restMs / 1000)}`
        : marches.some((m) => m.kind === 'bot')
          ? 'Exército em outro ataque'
          : marches.length >= teamTotal
            ? 'Todas as equipes fora'
            : weak
              ? 'Treine mais tropas'
              : null
    : null;

  const handleRecAction = (target: CastleRecommendation['actionTarget']) => {
    if (target === 'troops') onOpenTroops();
    else if (target === 'city' || target === 'keep') onReturnToCity();
    else if (target === 'scout') onScout();
    else if (target === 'visuals') onOpenVisuals();
    else if (target === 'bonuses') onOpenBonuses();
  };

  return (
    <aside
      data-testid="world-castle-card"
      aria-label={`Informações de ${profile.castleName}`}
      className="fixed top-[62px] right-3 z-30 w-[304px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-88px)] flex flex-col overflow-visible"
    >
      {/* Botões de canto flutuantes: Favoritar (estrela) e Compartilhar (iguais à referência) */}
      <div className="absolute -top-3 right-2 z-20 flex items-center gap-1.5">
        <button
          type="button"
          data-testid="castle-fav-btn"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? 'Remover dos favoritos' : 'Favoritar castelo'}
          aria-pressed={isFavorite}
          className="w-7 h-7 rounded-[7px] bg-[#f4c038] hover:bg-[#ffcf4f] border-[2px] border-[#3d3428] shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95"
        >
          <Star
            className={`w-4 h-4 ${isFavorite ? 'fill-[#7c4000] text-[#7c4000]' : 'text-[#7c4000]'}`}
          />
        </button>
        <button
          type="button"
          data-testid="castle-share-btn"
          onClick={onShare}
          aria-label="Copiar coordenadas do castelo"
          className="w-7 h-7 rounded-[7px] bg-[#ec8447] hover:bg-[#f5975c] border-[2px] border-[#3d3428] shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95"
        >
          <Share2 className="w-3.5 h-3.5 text-white" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="w-7 h-7 rounded-[7px] bg-[#f2ede0] hover:bg-white border-[2px] border-[#3d3428] shadow-md flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4 text-[#3d3428]" />
        </button>
      </div>

      {/* Corpo do cartão */}
      <div className="overflow-y-auto rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.42)] text-[#3a3124]">
        {/* Cabeçalho de pergaminho/pedra com coordenadas, avatar+lupa e curtidas/status */}
        <header className="relative bg-[#b4a688] px-3 pt-4 pb-3 flex items-center justify-between gap-2 text-[#2f271b] border-b-[2px] border-[#8c7f62]">
          <div className="flex flex-col text-[11px] font-black leading-tight tabular-nums min-w-[74px]">
            <span>
              X:{coords.x} Y:{coords.y}
            </span>
            <span className="text-[10px] font-bold text-[#4e4332] truncate max-w-[90px]">
              {profile.regionName}
            </span>
          </div>

          <button
            type="button"
            data-testid="castle-profile-btn"
            onClick={onOpenProfile}
            aria-label={`Ver Perfil do Governador de ${profile.governorName}`}
            className="relative group shrink-0 w-[60px] h-[60px] rounded-[11px] bg-[#f1ecde] border-[2.5px] border-[#3d3428] shadow-md overflow-hidden cursor-pointer transition-transform hover:scale-105"
          >
            <GovernorAvatar profile={profile} className="w-full h-full" />
            <span className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded-full bg-[#3b3124]/95 border border-[#f2ede0] flex items-center justify-center">
              <Search className="w-3 h-3 text-[#f2ede0]" />
            </span>
          </button>

          <div className="min-w-[66px] flex flex-col items-end">
            {isOwn ? (
              <span
                title="Status do reino: Ativo"
                className="w-8 h-8 rounded-full bg-[#d9a42e] border-[2px] border-[#5c4310] flex items-center justify-center shadow"
              >
                <Smile className="w-5 h-5 text-[#2b200a]" />
              </span>
            ) : (
              <button
                type="button"
                data-testid="castle-like-btn"
                onClick={onToggleLike}
                aria-label={isLiked ? 'Remover curtida' : 'Curtir governador'}
                aria-pressed={isLiked}
                className="flex flex-col items-center cursor-pointer transition-transform active:scale-95"
              >
                <Heart
                  className={`w-6 h-6 drop-shadow ${
                    isLiked ? 'fill-[#a04136] text-[#5c221b]' : 'fill-[#c9563c] text-[#3d3428]'
                  }`}
                />
                <span className="text-[11px] font-black tabular-nums leading-none mt-0.5 text-[#2f271b]">
                  {likeCount}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Nome & Nível */}
        <div className="px-3 pt-2.5 pb-1.5 text-center border-b border-[#dfd7c5]">
          <h2 className="text-[15px] font-black text-[#2a2117] leading-tight">
            {isOwn ? profile.castleName : profile.governorName}
          </h2>
          <p className="text-[11px] font-bold text-[#6e604b] mt-0.5">
            {isOwn ? '' : `${profile.castleName} · `}
            Castelo Nv {profile.level} · {profile.tierName}
          </p>
          {!isOwn && (
            <div className="mt-1.5 flex flex-col items-center gap-1">
              <span
                data-testid="castle-relation-badge"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border text-[10px] font-black"
                style={{
                  backgroundColor: rgb255(relStyle.tagBg),
                  color: rgb255(relStyle.text),
                  borderColor: rgb255(relStyle.border),
                }}
              >
                {relStyle.label}
              </span>
              {onChangeRelation && (
                <div className="flex items-center justify-center gap-1 flex-wrap" aria-label="Alterar relação diplomática">
                  {(['enemy', 'neutral', 'ally', 'friend'] as CastleRelation[]).map((relKey) => {
                    const st = CASTLE_RELATION_STYLES[relKey];
                    const active = profile.relation === relKey;
                    return (
                      <button
                        key={relKey}
                        type="button"
                        data-testid={`castle-rel-${relKey}`}
                        aria-pressed={active}
                        onClick={() => onChangeRelation(relKey)}
                        className={`px-1.5 py-0.5 rounded-[5px] text-[9px] font-black border cursor-pointer transition-opacity ${
                          active ? 'opacity-100 ring-1 ring-[#2a2117]' : 'opacity-65 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: rgb255(st.tagBg),
                          color: rgb255(st.text),
                          borderColor: rgb255(st.border),
                        }}
                      >
                        {st.shortLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Tabela Poder / Aliança / Saque */}
        <div className="mx-3 mt-2 rounded-[9px] bg-white/85 border border-[#dfd7c5] divide-y divide-[#ece5d5] text-[12px]">
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="font-bold text-[#6b5d47]">Poder</span>
            <span className="font-black tabular-nums text-[#241c14]">{fmt(profile.power)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="font-bold text-[#6b5d47]">Aliança</span>
            <span className="font-black text-[#241c14] truncate text-right">
              {profile.allianceName}
            </span>
          </div>
          {!isOwn && plan && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <span className="font-bold text-[#6b5d47]">Saque</span>
              <span className="font-black tabular-nums text-[#7e5410] text-[11px]">
                +{fmt(plan.gold)} Ouro · +{fmt(plan.food)} Comida
              </span>
            </div>
          )}
          {!isOwn && plan && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <span className="font-bold text-[#6b5d47]">Sua força</span>
              <span
                className={`font-black tabular-nums text-[11px] ${
                  weak ? 'text-[#a8322a]' : 'text-[#396e19]'
                }`}
              >
                {fmt(armyPower)} / {fmt(plan.power)}
              </span>
            </div>
          )}
        </div>

        {/* Recomendações contextuais */}
        {recommendations.length > 0 && (
          <section className="mx-3 mt-2" aria-label="Recomendações">
            <h3 className="text-[10px] font-black uppercase tracking-wider text-[#72644e] mb-1">
              Recomendações
            </h3>
            <div className="flex flex-col gap-1.5">
              {recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className={`rounded-[8px] border px-2 py-1.5 text-[11px] leading-snug ${recToneStyle(
                    rec.tone
                  )}`}
                >
                  <div className="flex items-start gap-1.5">
                    <RecIcon tone={rec.tone} />
                    <div className="min-w-0 flex-1">
                      <p className="font-black">{rec.title}</p>
                      <p className="text-[10px] font-semibold opacity-90">{rec.detail}</p>
                      {rec.actionLabel && rec.actionTarget && (
                        <button
                          type="button"
                          onClick={() => handleRecAction(rec.actionTarget)}
                          className="mt-1 px-2 py-0.5 rounded-[5px] bg-[#3b3124] hover:bg-[#524534] text-[#fbf8ef] text-[10px] font-black cursor-pointer"
                        >
                          {rec.actionLabel}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Botões de ação (espelhando o layout dos prints!) */}
        <div className="p-3 flex flex-col gap-2">
          {isOwn ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="castle-bonuses-btn"
                  onClick={onOpenBonuses}
                  className="min-h-[38px] px-2 rounded-[8px] bg-[#a49360] hover:bg-[#948453] border-[2px] border-[#5e5232] text-white text-[11px] font-black shadow-sm cursor-pointer transition-colors"
                >
                  Bônus da Cidade
                </button>
                <button
                  type="button"
                  data-testid="castle-return-btn"
                  onClick={onReturnToCity}
                  className="min-h-[38px] px-2 rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[11px] font-black shadow-sm cursor-pointer transition-colors"
                >
                  Retornar à Cidade
                </button>
              </div>
              <button
                type="button"
                data-testid="castle-visuals-btn"
                onClick={onOpenVisuals}
                className="w-full min-h-[36px] px-2 rounded-[8px] bg-[#6e6043] hover:bg-[#5d5138] border-[2px] border-[#3f3524] text-white text-[11px] font-black shadow-sm cursor-pointer transition-colors"
              >
                Visuais
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="castle-visit-btn"
                  onClick={onVisit}
                  className="min-h-[38px] px-2 rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[11px] font-black shadow-sm cursor-pointer transition-colors"
                >
                  Visitar a Ilha
                </button>
                <button
                  type="button"
                  data-testid="castle-scout-btn"
                  onClick={onScout}
                  className="min-h-[38px] px-2 rounded-[8px] bg-[#6e6043] hover:bg-[#5d5138] border-[2px] border-[#3f3524] text-white text-[11px] font-black shadow-sm cursor-pointer transition-colors"
                >
                  Espionar
                </button>
              </div>
              <button
                type="button"
                data-testid="world-attack-btn"
                disabled={attackBlocked !== null}
                onClick={onAttack}
                className="w-full min-h-[40px] px-3 rounded-[8px] bg-[#a04136] hover:bg-[#89342a] disabled:bg-[#d8d2c2] disabled:text-[#6b6354] border-[2px] border-[#5c221b] disabled:border-[#8c8473] text-white text-[13px] font-black shadow-sm cursor-pointer disabled:cursor-default tabular-nums transition-colors"
              >
                {attackBlocked ?? 'Atacar'}
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
};

// ---------------------------------------------------------------------------
// Modal: Perfil do Governador (fiel ao print 1)
// ---------------------------------------------------------------------------

const GEAR_COLORS: Record<CastleTier, { bg: string; border: string; text: string }> = {
  1: { bg: '#c9e6c7', border: '#558c4f', text: '#244d20' },
  2: { bg: '#c8e0f7', border: '#3e7db8', text: '#1b4770' },
  3: { bg: '#e0cff7', border: '#7b4eb8', text: '#3e1f6b' },
  4: { bg: '#fae0be', border: '#cc7b29', text: '#6e3d0a' },
  5: { bg: '#fff0b3', border: '#cfa017', text: '#694e03' },
};

const GEM_COLORS: Record<CastleEquipmentSlot['accent'], string> = {
  azul: '#39a7df',
  verde: '#4bc15c',
  amarelo: '#e6b731',
};

const GearCard: React.FC<{ slot: CastleEquipmentSlot }> = ({ slot }) => {
  const c = GEAR_COLORS[slot.tier];
  const gemColor = GEM_COLORS[slot.accent];
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="relative w-[66px] h-[64px] rounded-[10px] border-[2.5px] flex flex-col items-center justify-center pt-2 shadow-md"
        style={{ backgroundColor: c.bg, borderColor: c.border, color: c.text }}
      >
        <span className="absolute top-0.5 left-1 text-[9px] font-black leading-none">T{slot.tier}</span>
        <span className="absolute top-0.5 right-1 flex items-center gap-[1px]">
          {Array.from({ length: Math.min(3, slot.stars) }).map((_, i) => (
            <Star key={i} className="w-2.5 h-2.5 fill-[#f4c038] text-[#7a4b00]" />
          ))}
        </span>
        <Shield className="w-5 h-5 opacity-85" />
        <span className="text-[9px] font-black leading-none mt-1 tracking-tight">{slot.label}</span>
      </div>
      <div className="flex items-center gap-1">
        {Array.from({ length: 3 }).map((_, i) => (
          <span
            key={i}
            className="w-2.5 h-2.5 rounded-[3px] border border-[#241c14]/60"
            style={{ backgroundColor: i < slot.gems ? gemColor : '#cbd8dc' }}
          />
        ))}
      </div>
    </div>
  );
};

export interface GovernorProfileModalProps {
  profile: CastleProfile;
  isFavorite: boolean;
  isLiked: boolean;
  onClose: () => void;
  onCopyId: () => void;
  onToggleFavorite: () => void;
  onToggleLike: () => void;
  onVisit: () => void;
  onScout: () => void;
  onOpenBonuses: () => void;
  onReturnToCity: () => void;
}

export const GovernorProfileModal: React.FC<GovernorProfileModalProps> = ({
  profile,
  isFavorite,
  isLiked,
  onClose,
  onCopyId,
  onToggleFavorite,
  onToggleLike,
  onVisit,
  onScout,
  onOpenBonuses,
  onReturnToCity,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const leftSlots = profile.equipment.filter((_, i) => i % 2 === 0);
  const rightSlots = profile.equipment.filter((_, i) => i % 2 === 1);
  const likeCount = profile.baseLikes + (isLiked ? 1 : 0);

  const relStyle = CASTLE_RELATION_STYLES[profile.relation];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Perfil do Governador"
      data-testid="governor-profile-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1710]/55 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[410px] rounded-[12px] overflow-hidden border-[2.5px] border-[#3d3428] shadow-[0_18px_44px_rgba(24,18,12,0.52)] bg-gradient-to-b from-[#efe7d2] via-[#e5d8ba] to-[#d2c3a0] text-[#3a3124]">
        {/* Topo */}
        <header className="flex items-center justify-between px-3 py-2.5 bg-[#b4a688] border-b-[2px] border-[#8c7f62]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Voltar"
            className="w-8 h-8 rounded-md bg-[#988a6d] hover:bg-[#84775c] text-white border border-[#5a4e3c] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h2 className="text-[15px] font-black tracking-tight text-[#2f271b]">
            Perfil do Governador
          </h2>
          <button
            type="button"
            onClick={onToggleLike}
            aria-label={isLiked ? 'Remover curtida' : 'Curtir governador'}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#f2ede0] hover:bg-white border border-[#5a4e3c] text-[#2f271b] text-[11px] font-black cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${isLiked ? 'fill-[#a04136] text-[#5c221b]' : 'fill-[#c9563c] text-[#3d3428]'}`}
            />
            <span className="tabular-nums">{likeCount}</span>
          </button>
        </header>

        {/* Palco: 3 equipamentos à esquerda, retrato no centro, 3 à direita */}
        <div className="px-4 py-5 flex items-center justify-between gap-2">
          <div className="flex flex-col gap-3">
            {leftSlots.map((slot) => (
              <GearCard key={slot.id} slot={slot} />
            ))}
          </div>

          <div className="flex flex-col items-center gap-2">
            <div className="w-[136px] h-[136px] rounded-[16px] border-[3.5px] border-[#3d3428] shadow-[0_10px_24px_rgba(36,28,20,0.32)] overflow-hidden bg-[#f1ecde]">
              <GovernorAvatar profile={profile} className="w-full h-full" />
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[7px] bg-[#3b3124] border border-[#8c7f62] text-[#f2ede0] text-[11px] font-black">
              <Crown className="w-3.5 h-3.5 text-[#d9a42e]" />
              Castelo Nv {profile.level} · {profile.tierName}
            </span>
            {!profile.isOwn && (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-[6px] border text-[10px] font-black"
                style={{
                  backgroundColor: rgb255(relStyle.tagBg),
                  color: rgb255(relStyle.text),
                  borderColor: rgb255(relStyle.border),
                }}
              >
                {relStyle.label}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {rightSlots.map((slot) => (
              <GearCard key={slot.id} slot={slot} />
            ))}
          </div>
        </div>

        {/* Cartão inferior de madeira escura com ID, Poder, Abates, Aliança e Reino */}
        <div className="mx-3 mb-3 rounded-[10px] bg-[#3b3124] border-[2px] border-[#8c7f62] p-3 shadow-inner text-[#f2ede0]">
          <div className="flex items-start gap-3">
            <div className="w-[62px] h-[62px] shrink-0 rounded-[9px] border-[2.5px] border-[#c7baa0] overflow-hidden bg-[#f1ecde]">
              <GovernorAvatar profile={profile} className="w-full h-full" />
            </div>
            <div className="min-w-0 flex-1 text-[12px] leading-snug">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[15px] font-black truncate text-[#fbf8ef]">
                  {profile.allianceTag ? `[${profile.allianceTag}] ` : ''}
                  {profile.governorName}
                </p>
                <button
                  type="button"
                  onClick={onCopyId}
                  aria-label="Copiar ID do governador"
                  className="p-1 rounded bg-[#6e6043] hover:bg-[#847453] border border-[#a49360] text-[#fbf8ef] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-[#d8ccb2] font-bold tabular-nums">
                ID: {profile.governorId}
              </p>
              <p className="font-black text-[#f0c75e] tabular-nums mt-0.5">
                Poder: {fmt(profile.power)}
              </p>
              <p className="text-[11px] text-[#ede3cb] font-bold tabular-nums">
                Abates: {fmt(profile.kills)}
              </p>
              <p className="text-[11px] text-[#ede3cb] font-bold truncate">
                Aliança: {profile.allianceName}
              </p>
              <p className="text-[11px] text-[#d8ccb2] font-bold">
                Reino: #{profile.kingdomNumber} · {profile.regionName}
              </p>
            </div>
          </div>
        </div>

        {/* Barra de ações inferior */}
        <footer className="px-3 pb-3 grid grid-cols-3 gap-2">
          {profile.isOwn ? (
            <>
              <button
                type="button"
                onClick={onReturnToCity}
                className="min-h-[38px] rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[11px] font-black cursor-pointer transition-colors"
              >
                Ir à Cidade
              </button>
              <button
                type="button"
                onClick={onOpenBonuses}
                className="min-h-[38px] rounded-[8px] bg-[#a49360] hover:bg-[#948453] border-[2px] border-[#5e5232] text-white text-[11px] font-black cursor-pointer transition-colors"
              >
                Bônus
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onVisit}
                className="min-h-[38px] rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[11px] font-black cursor-pointer transition-colors"
              >
                Visitar a Ilha
              </button>
              <button
                type="button"
                onClick={onScout}
                className="min-h-[38px] rounded-[8px] bg-[#6e6043] hover:bg-[#5d5138] border-[2px] border-[#3f3524] text-white text-[11px] font-black cursor-pointer transition-colors"
              >
                Espionar
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggleFavorite}
            className="min-h-[38px] rounded-[8px] bg-[#d9a42e] hover:bg-[#c89422] border-[2px] border-[#6e4f10] text-[#2b200a] text-[11px] font-black cursor-pointer transition-colors"
          >
            {isFavorite ? 'Favorito' : 'Favoritar'}
          </button>
        </footer>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modal: Relatório de Espionagem (Bot)
// ---------------------------------------------------------------------------

export interface ScoutReportModalProps {
  report: CastleScoutReport;
  onClose: () => void;
  onAttack: () => void;
  onTrainTroops: () => void;
}

export const ScoutReportModal: React.FC<ScoutReportModalProps> = ({
  report,
  onClose,
  onAttack,
  onTrainTroops,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ratioPct = Math.min(100, Math.round(report.winRatio * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Relatório de Espionagem"
      data-testid="scout-report-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1710]/55 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[420px] max-h-[90vh] overflow-y-auto rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.45)] text-[#3a3124]">
        <header className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#b4a688] text-[#2f271b] border-b-[2px] border-[#8c7f62]">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 shrink-0 text-[#3b3124]" />
            <div className="min-w-0">
              <h2 className="text-[14px] font-black truncate">
                Relatório: {report.castleName}
              </h2>
              <p className="text-[10px] font-bold text-[#4e4332]">
                Castelo Nv {report.level} · Muralha Estágio {report.wallTier}/5
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar relatório"
            className="w-7 h-7 rounded-md bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-3.5 flex flex-col gap-3 text-[12px]">
          {/* Comparativo de força */}
          <div className="rounded-[9px] bg-white border border-[#dfd7c5] p-2.5">
            <div className="flex items-center justify-between font-black mb-1.5">
              <span>Sua força: {fmt(report.playerArmyPower)}</span>
              <span className={report.canWin ? 'text-[#396e19]' : 'text-[#a8322a]'}>
                Inimigo: {fmt(report.enemyPower)}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-[#e4ded0] overflow-hidden border border-[#bfb59e]">
              <div
                className={`h-full transition-all ${report.canWin ? 'bg-[#6eb13c]' : 'bg-[#d96138]'}`}
                style={{ width: `${Math.max(4, ratioPct)}%` }}
              />
            </div>
            <p className="text-[11px] font-bold mt-1.5 text-[#5a4e3d]">
              {report.canWin
                ? 'Vitória prevista sem perdas! Seu exército supera a guarnição.'
                : `Faltam ${fmt(report.powerGap)} de poder para garantir a vitória.`}
            </p>
          </div>

          {/* Tropas & Torres */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[9px] bg-white border border-[#dfd7c5] p-2.5">
              <p className="text-[10px] font-black uppercase text-[#72644e] mb-1">
                Tropas estimadas
              </p>
              <ul className="space-y-0.5 text-[11px] font-bold tabular-nums">
                {(Object.keys(TROOP_SPECS) as TroopType[]).map((type) => (
                  <li key={type} className="flex justify-between">
                    <span>{TROOP_SPECS[type].name}</span>
                    <span>{report.estimatedTroops[type]}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[9px] bg-white border border-[#dfd7c5] p-2.5">
              <p className="text-[10px] font-black uppercase text-[#72644e] mb-1">
                Defesas & saque
              </p>
              <ul className="space-y-0.5 text-[11px] font-bold tabular-nums">
                {report.towerSummary.map((t) => (
                  <li key={t.type} className="flex justify-between gap-1">
                    <span className="truncate">{t.count}× {t.name.replace('Torre de ', '').replace('Torre da ', '')}</span>
                    <span>Nv {t.level}</span>
                  </li>
                ))}
                <li className="pt-1 border-t border-[#ece5d5] text-[#7e5410] flex justify-between">
                  <span>Viagem total</span>
                  <span>{formatShortDuration(report.totalSeconds)}</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Saque */}
          <div className="flex items-center justify-around rounded-[9px] bg-[#fdf4df] border border-[#e3c375] py-2 font-black text-[12px]">
            <span className="inline-flex items-center gap-1 text-[#7e5410]">
              <Coins className="w-4 h-4" /> +{fmt(report.lootGold)} Ouro
            </span>
            <span className="inline-flex items-center gap-1 text-[#46691e]">
              <Utensils className="w-4 h-4" /> +{fmt(report.lootFood)} Comida
            </span>
          </div>

          {/* Como alcançar a força necessária */}
          {report.recommendedTraining.length > 0 && (
            <div className="rounded-[9px] bg-[#fcf0e2] border border-[#d88c3a] p-2.5">
              <p className="text-[11px] font-black text-[#5e340c] mb-1">
                Recomendação de treino (qualquer opção abaixo):
              </p>
              <ul className="space-y-1 text-[11px] font-bold text-[#6e3e12] tabular-nums">
                {report.recommendedTraining.map((opt) => (
                  <li key={opt.type} className="flex justify-between gap-2">
                    <span>
                      +{opt.count} {opt.name}
                    </span>
                    <span className="opacity-85">
                      {fmt(opt.goldCost)} Ouro · {fmt(opt.foodCost)} Comida
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.recommendations.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {report.recommendations.slice(0, 2).map((rec) => (
                <div
                  key={rec.id}
                  className={`rounded-[8px] border px-2.5 py-1.5 text-[11px] leading-snug ${recToneStyle(
                    rec.tone
                  )}`}
                >
                  <div className="flex items-start gap-1.5">
                    <RecIcon tone={rec.tone} />
                    <div className="min-w-0 flex-1">
                      <p className="font-black">{rec.title}</p>
                      <p className="text-[10px] font-semibold opacity-90">{rec.detail}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Ações */}
          <div className="flex gap-2">
            {!report.canWin && (
              <button
                type="button"
                onClick={onTrainTroops}
                className="flex-1 min-h-[38px] rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[12px] font-black cursor-pointer transition-colors"
              >
                Treinar tropas
              </button>
            )}
            <button
              type="button"
              disabled={!report.canWin || report.restingRemainingMs > 0}
              onClick={() => {
                onClose();
                onAttack();
              }}
              className="flex-1 min-h-[38px] rounded-[8px] bg-[#a04136] hover:bg-[#89342a] disabled:bg-[#d8d2c2] disabled:text-[#6b6354] border-[2px] border-[#5c221b] disabled:border-[#8c8473] text-white text-[12px] font-black cursor-pointer disabled:cursor-default transition-colors"
            >
              {report.restingRemainingMs > 0
                ? `Em descanso (${formatShortDuration(report.restingRemainingMs / 1000)})`
                : report.canWin
                  ? 'Atacar agora'
                  : 'Força insuficiente'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modal: Bônus da Cidade (Seu reino)
// ---------------------------------------------------------------------------

export interface CityBonusesModalProps {
  bonuses: CityBonusSummary;
  onClose: () => void;
  onReturnToCity: () => void;
}

export const CityBonusesModal: React.FC<CityBonusesModalProps> = ({
  bonuses,
  onClose,
  onReturnToCity,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows: Array<{ label: string; value: string; icon: React.ReactNode }> = [
    {
      label: CITY_BONUS_LABELS.food,
      value: `+${fmt(bonuses.foodPerMin)}/min`,
      icon: <Utensils className="w-4 h-4 text-[#588a2e]" />,
    },
    {
      label: CITY_BONUS_LABELS.gold,
      value: `+${fmt(bonuses.goldPerMin)}/min`,
      icon: <Coins className="w-4 h-4 text-[#c28e15]" />,
    },
    {
      label: CITY_BONUS_LABELS.population,
      value: `${bonuses.population}/${bonuses.populationCap}`,
      icon: <Users className="w-4 h-4 text-[#3b6a94]" />,
    },
    {
      label: CITY_BONUS_LABELS.army,
      value: `${fmt(bonuses.armyPower)} (${fmt(bonuses.armyDps)} DPS)`,
      icon: <Swords className="w-4 h-4 text-[#a8382c]" />,
    },
    {
      label: CITY_BONUS_LABELS.towers,
      value: `${fmt(bonuses.towerDps)} DPS · Muralha ${bonuses.wallTier}/5`,
      icon: <Shield className="w-4 h-4 text-[#4a6375]" />,
    },
    {
      label: CITY_BONUS_LABELS.teams,
      value: `${bonuses.activeTeams}/${bonuses.maxTeams}`,
      icon: <Castle className="w-4 h-4 text-[#6d5939]" />,
    },
    {
      label: CITY_BONUS_LABELS.builders,
      value: `${bonuses.activeBuilders}/${bonuses.maxBuilders}`,
      icon: <Sparkles className="w-4 h-4 text-[#b38222]" />,
    },
    {
      label: CITY_BONUS_LABELS.alliance,
      value: bonuses.allianceName
        ? `+${bonuses.allianceBonusPct}% ([${bonuses.allianceTag}])`
        : 'Sem aliança (0%)',
      icon: <Crown className="w-4 h-4 text-[#23858a]" />,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bônus da Cidade"
      data-testid="city-bonuses-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1710]/55 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.45)] overflow-hidden text-[#3a3124]">
        <header className="flex items-center justify-between px-3.5 py-2.5 bg-[#b4a688] text-[#2f271b] border-b-[2px] border-[#8c7f62]">
          <div>
            <h2 className="text-[14px] font-black">Bônus da Cidade</h2>
            <p className="text-[10px] font-bold text-[#4e4332]">
              Castelo Nv {bonuses.keepLevel} · {bonuses.tierName} · HP {bonuses.keepHp}/{bonuses.maxKeepHp}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar bônus"
            className="w-7 h-7 rounded-md bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-3 flex flex-col gap-1.5">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] bg-[#faf7ee] border border-[#c7baa0] text-[12px]"
            >
              <span className="inline-flex items-center gap-2 font-bold text-[#5e513e]">
                {r.icon}
                {r.label}
              </span>
              <span className="font-black tabular-nums text-[#241c14]">{r.value}</span>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              onClose();
              onReturnToCity();
            }}
            className="mt-2 w-full min-h-[38px] rounded-[8px] bg-[#8d9c48] hover:bg-[#7b893d] border-[2px] border-[#4f5827] text-white text-[12px] font-black cursor-pointer transition-colors"
          >
            Retornar à Cidade
          </button>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modal: Visuais do Castelo (5 faixas reais de castleTheme.ts)
// ---------------------------------------------------------------------------

export interface CastleVisualsModalProps {
  keepLevel: number;
  currentTier: CastleTier;
  onClose: () => void;
}

const TIER_RANGES: Record<CastleTier, string> = {
  1: 'Nível 1 – 4',
  2: 'Nível 5 – 9',
  3: 'Nível 10 – 14',
  4: 'Nível 15 – 19',
  5: 'Nível 20 – 25',
};

const TIER_UNLOCK_LEVEL: Record<CastleTier, number> = {
  1: 1,
  2: 5,
  3: 10,
  4: 15,
  5: 20,
};

export const CastleVisualsModal: React.FC<CastleVisualsModalProps> = ({
  keepLevel,
  currentTier,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tiers: CastleTier[] = [1, 2, 3, 4, 5];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visuais do Castelo"
      data-testid="castle-visuals-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1710]/55 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] rounded-[12px] bg-[#f2ede0] border-[2.5px] border-[#3d3428] shadow-[0_14px_34px_rgba(24,18,12,0.45)] overflow-hidden text-[#3a3124]">
        <header className="flex items-center justify-between px-3.5 py-2.5 bg-[#b4a688] text-[#2f271b] border-b-[2px] border-[#8c7f62]">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#3b3124]" />
            <div>
              <h2 className="text-[14px] font-black">Visuais do Castelo</h2>
              <p className="text-[10px] font-bold text-[#4e4332]">
                Seu Castelo está no Nível {keepLevel} · {maxGatherTeams(keepLevel)} equipe(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visuais"
            className="w-7 h-7 rounded-md bg-[#988a6d] hover:bg-[#84775c] border border-[#5a4e3c] text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-3 flex flex-col gap-2">
          {tiers.map((tier) => {
            const theme = CASTLE_THEMES[tier];
            const active = tier === currentTier;
            const unlocked = keepLevel >= TIER_UNLOCK_LEVEL[tier];
            return (
              <div
                key={tier}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[9px] border-[2px] ${
                  active
                    ? 'bg-[#e7eed7] border-[#6e7e34]'
                    : unlocked
                      ? 'bg-[#faf7ee] border-[#c7baa0]'
                      : 'bg-[#e5decb] border-[#bfb59c] opacity-75'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex -space-x-1">
                    <span
                      className="w-5 h-5 rounded-full border border-[#241c14]/70"
                      style={{ backgroundColor: rgbCss(theme.light) }}
                      title="Telhado claro"
                    />
                    <span
                      className="w-5 h-5 rounded-full border border-[#241c14]/70"
                      style={{ backgroundColor: rgbCss(theme.flag) }}
                      title="Bandeira"
                    />
                  </div>
                  <div>
                    <p className="text-[12px] font-black">
                      Estágio {tier}: {theme.name}
                    </p>
                    <p className="text-[10px] font-bold text-[#6e604b]">{TIER_RANGES[tier]}</p>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-[6px] text-[10px] font-black ${
                    active
                      ? 'bg-[#8d9c48] text-white'
                      : unlocked
                        ? 'bg-[#d8e0c0] text-[#3a4f1b]'
                        : 'bg-[#cfc6b3] text-[#594f3e]'
                  }`}
                >
                  {active ? 'Ativo' : unlocked ? 'Liberado' : `Nv ${TIER_UNLOCK_LEVEL[tier]}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
