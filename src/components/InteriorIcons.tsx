import React from 'react';

/** Four golden-amber L-shaped corner brackets matching Kingshot's furniture card selector. */
export const FurnitureCornerBrackets: React.FC = () => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-[4px] -left-[4px] w-3.5 h-3.5 border-t-[4px] border-l-[4px] border-[#eab308] rounded-tl-[2px] shadow-[0_0_0_1px_#6f4e05]"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-[4px] -right-[4px] w-3.5 h-3.5 border-t-[4px] border-r-[4px] border-[#eab308] rounded-tr-[2px] shadow-[0_0_0_1px_#6f4e05]"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-[4px] -left-[4px] w-3.5 h-3.5 border-b-[4px] border-l-[4px] border-[#eab308] rounded-bl-[2px] shadow-[0_0_0_1px_#6f4e05]"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-[4px] -right-[4px] w-3.5 h-3.5 border-b-[4px] border-r-[4px] border-[#eab308] rounded-br-[2px] shadow-[0_0_0_1px_#6f4e05]"
    />
  </>
);

/** Crisp isometric illustrated icons for Cozinha & Abrigo interior furniture. */
export const FurnitureIllustration: React.FC<{ id: string; className?: string }> = ({
  id,
  className = 'w-full h-full',
}) => {
  switch (id) {
    case 'forno':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          {/* Stone shadow */}
          <polygon points="10,44 34,56 54,44 30,32" fill="#8b7d65" opacity="0.28" />
          {/* Main stone oven body */}
          <polygon points="12,26 36,38 36,52 12,40" fill="#8a96ad" stroke="#36323a" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="36,38 52,29 52,43 36,52" fill="#6b7790" stroke="#36323a" strokeWidth="2" strokeLinejoin="round" />
          {/* Hearth glow door */}
          <path d="M18,34 C18,30 27,34 27,39 L27,45 L18,41 Z" fill="#46281c" stroke="#2c1d18" strokeWidth="1.5" />
          <path d="M20,41 C20,37 25,38 25,42 Z" fill="#f97316" />
          <circle cx="22.5" cy="40.5" r="2" fill="#fde047" />
          {/* Brick rim top */}
          <polygon points="10,25 36,38 54,28 28,15" fill="#d97b54" stroke="#36323a" strokeWidth="2" strokeLinejoin="round" />
          {/* Recessed soup cauldron */}
          <polygon points="20,24 34,31 44,25 30,18" fill="#5e3a29" stroke="#36323a" strokeWidth="1.5" />
          <ellipse cx="32" cy="24.5" rx="8" ry="4.2" fill="#f59e0b" />
          <ellipse cx="30" cy="24" rx="4" ry="1.8" fill="#fef08a" opacity="0.7" />
          {/* Chimney flue */}
          <rect x="37" y="10" width="9" height="14" rx="1.5" fill="#7c879d" stroke="#36323a" strokeWidth="1.8" />
          <rect x="35.5" y="9" width="12" height="3.5" rx="1" fill="#9ea8bd" stroke="#36323a" strokeWidth="1.5" />
        </svg>
      );
    case 'aparador':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="8,44 36,57 56,45 28,32" fill="#8b7d65" opacity="0.26" />
          {/* Wooden counter legs */}
          <polygon points="12,31 16,33 16,47 12,45" fill="#7c502d" stroke="#3a2515" strokeWidth="1.6" />
          <polygon points="34,42 38,44 38,54 34,52" fill="#633e22" stroke="#3a2515" strokeWidth="1.6" />
          <polygon points="48,34 52,32 52,44 48,46" fill="#58361d" stroke="#3a2515" strokeWidth="1.6" />
          {/* Counter cabinet */}
          <polygon points="11,26 37,39 37,48 11,35" fill="#a86f3e" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="37,39 54,29 54,38 37,48" fill="#85562e" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Counter top */}
          <polygon points="9,25 37,39 56,28 28,15" fill="#d9a86c" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Serving cloth */}
          <polygon points="22,25 34,31 44,25 32,19" fill="#5da9d6" stroke="#2c536b" strokeWidth="1.4" />
          {/* Stacked ceramic plates */}
          <ellipse cx="37" cy="20" rx="6.5" ry="3.2" fill="#e2e8f0" stroke="#475569" strokeWidth="1.3" />
          <ellipse cx="37" cy="17" rx="6.5" ry="3.2" fill="#f1f5f9" stroke="#475569" strokeWidth="1.3" />
          <ellipse cx="37" cy="14" rx="6.5" ry="3.2" fill="#ffffff" stroke="#475569" strokeWidth="1.3" />
          {/* Bread loaf */}
          <ellipse cx="22" cy="25" rx="5.5" ry="3" fill="#d98a36" stroke="#5b3412" strokeWidth="1.3" />
        </svg>
      );
    case 'mesa':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="6,40 34,54 58,38 30,24" fill="#8b7d65" opacity="0.25" />
          {/* Back stools */}
          <circle cx="24" cy="21" r="4" fill="#b8844c" stroke="#3a2515" strokeWidth="1.5" />
          <circle cx="34" cy="16" r="4" fill="#b8844c" stroke="#3a2515" strokeWidth="1.5" />
          <circle cx="44" cy="21" r="4" fill="#b8844c" stroke="#3a2515" strokeWidth="1.5" />
          {/* Legs */}
          <rect x="17" y="34" width="4" height="12" rx="1" fill="#6d4323" stroke="#3a2515" strokeWidth="1.3" />
          <rect x="33" y="42" width="4" height="12" rx="1" fill="#6d4323" stroke="#3a2515" strokeWidth="1.3" />
          <rect x="46" y="34" width="4" height="12" rx="1" fill="#5b371c" stroke="#3a2515" strokeWidth="1.3" />
          {/* Long wooden plank top */}
          <polygon points="10,29 36,43 56,30 30,17" fill="#d7a568" stroke="#3a2515" strokeWidth="2" strokeLinejoin="round" />
          <line x1="17" y1="25.5" x2="43" y2="39" stroke="#a6723e" strokeWidth="1.2" />
          <line x1="23.5" y1="21.5" x2="49.5" y2="35" stroke="#a6723e" strokeWidth="1.2" />
          {/* Front stools */}
          <circle cx="17" cy="43" r="4.2" fill="#c69155" stroke="#3a2515" strokeWidth="1.5" />
          <circle cx="28" cy="49" r="4.2" fill="#c69155" stroke="#3a2515" strokeWidth="1.5" />
          <circle cx="43" cy="46" r="4.2" fill="#c69155" stroke="#3a2515" strokeWidth="1.5" />
        </svg>
      );
    case 'despensa':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="14,50 38,58 54,48 30,40" fill="#8b7d65" opacity="0.24" />
          {/* Back shelf posts */}
          <polygon points="18,16 40,8 40,46 18,54" fill="#a8703f" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="40,8 49,13 49,51 40,46" fill="#7d512b" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Shelves */}
          <polygon points="16,24 41,15 50,20 25,29" fill="#d9aa70" stroke="#3a2515" strokeWidth="1.5" />
          <polygon points="16,36 41,27 50,32 25,41" fill="#d9aa70" stroke="#3a2515" strokeWidth="1.5" />
          {/* Jars & flour sacks */}
          <rect x="23" y="13" width="6" height="9" rx="2" fill="#67b4d9" stroke="#2c4e66" strokeWidth="1.3" />
          <rect x="32" y="10" width="5.5" height="9" rx="2" fill="#f59e0b" stroke="#6d3d08" strokeWidth="1.3" />
          <ellipse cx="26" cy="30" rx="5.5" ry="4" fill="#f3ebd8" stroke="#5c5240" strokeWidth="1.3" />
          <rect x="33" y="21" width="6" height="8" rx="1.8" fill="#84cc16" stroke="#355309" strokeWidth="1.3" />
          <ellipse cx="29" cy="43" rx="6.5" ry="5" fill="#ede4ce" stroke="#5c5240" strokeWidth="1.4" />
          <ellipse cx="40" cy="40" rx="5.5" ry="4.5" fill="#dfd5bd" stroke="#5c5240" strokeWidth="1.4" />
        </svg>
      );
    case 'beliche':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="8,44 36,58 56,45 28,31" fill="#8b7d65" opacity="0.26" />
          {/* Wooden bed posts */}
          <rect x="13" y="14" width="4.5" height="33" rx="1" fill="#8c5a30" stroke="#3a2515" strokeWidth="1.5" />
          <rect x="29" y="6" width="4.5" height="33" rx="1" fill="#734824" stroke="#3a2515" strokeWidth="1.5" />
          <rect x="34" y="24" width="4.5" height="32" rx="1" fill="#8c5a30" stroke="#3a2515" strokeWidth="1.5" />
          <rect x="49" y="16" width="4.5" height="31" rx="1" fill="#734824" stroke="#3a2515" strokeWidth="1.5" />
          {/* Bottom bunk mattress + blanket */}
          <polygon points="16,38 35,48 50,39 31,29" fill="#efe6d2" stroke="#3a2515" strokeWidth="1.5" strokeLinejoin="round" />
          <polygon points="24,42 35,48 50,39 39,33" fill="#4f9b6f" stroke="#234731" strokeWidth="1.5" strokeLinejoin="round" />
          <ellipse cx="22" cy="36" rx="4.5" ry="2.6" fill="#ffffff" stroke="#64748b" strokeWidth="1.2" />
          {/* Top bunk frame + mattress + blanket */}
          <polygon points="14,22 36,33 52,23 30,12" fill="#b47a43" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="16,20 35,30 50,21 31,11" fill="#f7f1e3" stroke="#3a2515" strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="24,24 35,30 50,21 39,15" fill="#4aa0b5" stroke="#1e4954" strokeWidth="1.4" strokeLinejoin="round" />
          <ellipse cx="22" cy="18" rx="4.8" ry="2.8" fill="#ffffff" stroke="#64748b" strokeWidth="1.2" />
          {/* Side ladder */}
          <line x1="42" y1="25" x2="42" y2="48" stroke="#c89253" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="48" y1="22" x2="48" y2="45" stroke="#c89253" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="42" y1="30" x2="48" y2="27" stroke="#8a5a2d" strokeWidth="2" />
          <line x1="42" y1="37" x2="48" y2="34" stroke="#8a5a2d" strokeWidth="2" />
          <line x1="42" y1="44" x2="48" y2="41" stroke="#8a5a2d" strokeWidth="2" />
        </svg>
      );
    case 'suporte':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="14,48 34,58 52,48 32,38" fill="#8b7d65" opacity="0.26" />
          {/* Wooden display pedestal base */}
          <polygon points="20,40 34,48 48,40 34,32" fill="#8b5a30" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="22,28 34,35 34,46 22,39" fill="#b47a43" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="34,35 46,28 46,39 34,46" fill="#8e5c2e" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Top platform */}
          <polygon points="18,26 34,35 50,26 34,17" fill="#d9aa70" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Ceramic decorative bowl */}
          <ellipse cx="34" cy="24" rx="8.5" ry="4.4" fill="#d4e6ef" stroke="#335366" strokeWidth="1.6" />
          <ellipse cx="34" cy="22.8" rx="6" ry="2.6" fill="#9bc2d4" />
          <circle cx="32" cy="22" r="2.2" fill="#f59e0b" />
          <circle cx="36" cy="21.5" r="2" fill="#ef4444" />
        </svg>
      );
    case 'mesa_abrigo':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="6,40 34,54 58,38 30,24" fill="#8b7d65" opacity="0.25" />
          <circle cx="24" cy="21" r="4" fill="#b8844c" stroke="#3a2515" strokeWidth="1.5" />
          <circle cx="44" cy="21" r="4" fill="#b8844c" stroke="#3a2515" strokeWidth="1.5" />
          <rect x="17" y="34" width="4" height="12" rx="1" fill="#6d4323" stroke="#3a2515" strokeWidth="1.3" />
          <rect x="33" y="42" width="4" height="12" rx="1" fill="#6d4323" stroke="#3a2515" strokeWidth="1.3" />
          <rect x="46" y="34" width="4" height="12" rx="1" fill="#5b371c" stroke="#3a2515" strokeWidth="1.3" />
          <polygon points="10,29 36,43 56,30 30,17" fill="#d7a568" stroke="#3a2515" strokeWidth="2" strokeLinejoin="round" />
          <line x1="17" y1="25.5" x2="43" y2="39" stroke="#a6723e" strokeWidth="1.2" />
          <line x1="23.5" y1="21.5" x2="49.5" y2="35" stroke="#a6723e" strokeWidth="1.2" />
          <ellipse cx="34" cy="28" rx="5.5" ry="2.8" fill="#efe6d2" stroke="#5b432c" strokeWidth="1.2" />
          <circle cx="17" cy="43" r="4.2" fill="#c69155" stroke="#3a2515" strokeWidth="1.5" />
          <circle cx="43" cy="46" r="4.2" fill="#c69155" stroke="#3a2515" strokeWidth="1.5" />
        </svg>
      );
    case 'armario':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="10,46 36,57 55,44 29,33" fill="#8b7d65" opacity="0.25" />
          {/* Wooden storage chest */}
          <polygon points="12,30 32,40 32,51 12,41" fill="#a86f3e" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="32,40 44,32 44,43 32,51" fill="#7d512b" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="11,25 32,35 45,27 24,17" fill="#c88d52" stroke="#3a2515" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="20" y="34" width="5" height="5" rx="1" fill="#eab308" stroke="#5c4106" strokeWidth="1.2" />
          {/* Water bucket */}
          <ellipse cx="47" cy="41" rx="6.5" ry="3.2" fill="#8c5a30" stroke="#3a2515" strokeWidth="1.4" />
          <path d="M40.5,41 L42,49 C42,51.5 52,51.5 52,49 L53.5,41" fill="#a8703f" stroke="#3a2515" strokeWidth="1.4" />
          <ellipse cx="47" cy="41" rx="4.8" ry="2" fill="#60a5fa" />
          {/* Broom handle leaning beside chest */}
          <line x1="49" y1="12" x2="55" y2="38" stroke="#b47a43" strokeWidth="2.4" strokeLinecap="round" />
          <polygon points="52,37 58,36 59,43 51,44" fill="#d9b36c" stroke="#5c4119" strokeWidth="1.2" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect x="14" y="18" width="36" height="28" rx="4" fill="#c7b593" stroke="#4a3c2a" strokeWidth="2" />
        </svg>
      );
  }
};

/** Keep overview stat badge icons (Ataque, Defesa, Vida). */
export const StatSwordIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M18.5 3.5L20.5 5.5L9.5 16.5L7.5 14.5L18.5 3.5Z" fill="#e2e8f0" stroke="#2c3540" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M5.5 13L11 18.5" stroke="#c8922c" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M8.5 16L4.5 20" stroke="#7c502d" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const StatShieldIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2.5L4.5 5.5V11.5C4.5 16.3 7.7 20.1 12 21.5C16.3 20.1 19.5 16.3 19.5 11.5V5.5L12 2.5Z" fill="#70b3d4" stroke="#243a47" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M12 5.2L7 7.2V11.4C7 14.8 9.1 17.6 12 18.8V5.2Z" fill="#9fd0e8" />
  </svg>
);

export const StatHeartIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 20.5S4 15.2 4 9.5C4 6.5 6.4 4.2 9.1 4.2C10.7 4.2 12 5.1 12 5.1S13.3 4.2 14.9 4.2C17.6 4.2 20 6.5 20 9.5C20 15.2 12 20.5 12 20.5Z" fill="#e15249" stroke="#5e1b17" strokeWidth="1.7" strokeLinejoin="round" />
    <ellipse cx="8.6" cy="8.2" rx="1.6" ry="1" transform="rotate(-30 8.6 8.2)" fill="#fca5a5" opacity="0.85" />
  </svg>
);

/** Miniature emblem for each Keep perk tile. */
export const KeepPerkIcon: React.FC<{ id: string; className?: string }> = ({
  id,
  className = 'w-8 h-8',
}) => {
  if (id === 'arrows') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <path d="M6 12L28 24M6 18L30 18M6 24L28 12" stroke="#5c4028" strokeWidth="2.4" strokeLinecap="round" />
        <polygon points="30,18 24,15 24,21" fill="#94a3b8" stroke="#2f3b4a" strokeWidth="1.2" />
        <polygon points="29,12 23,11 25,16" fill="#94a3b8" stroke="#2f3b4a" strokeWidth="1.1" />
        <polygon points="29,24 25,20 23,25" fill="#94a3b8" stroke="#2f3b4a" strokeWidth="1.1" />
      </svg>
    );
  }
  if (id === 'wall') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <rect x="6" y="13" width="24" height="16" rx="2" fill="#b7ad9a" stroke="#473c2e" strokeWidth="1.8" />
        <rect x="6" y="9" width="6" height="6" fill="#c9bfa9" stroke="#473c2e" strokeWidth="1.5" />
        <rect x="15" y="9" width="6" height="6" fill="#c9bfa9" stroke="#473c2e" strokeWidth="1.5" />
        <rect x="24" y="9" width="6" height="6" fill="#c9bfa9" stroke="#473c2e" strokeWidth="1.5" />
        <path d="M14 29V22C14 19.8 22 19.8 22 22V29Z" fill="#5b3d24" />
      </svg>
    );
  }
  if (id === 'globais') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <path d="M11 8H25V15C25 19.5 21.8 22 18 22C14.2 22 11 19.5 11 15V8Z" fill="#eab308" stroke="#5c4106" strokeWidth="1.8" />
        <rect x="15.5" y="22" width="5" height="4" fill="#d97706" stroke="#5c4106" strokeWidth="1.3" />
        <rect x="11" y="26" width="14" height="3.5" rx="1" fill="#7c502d" stroke="#3a2515" strokeWidth="1.4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <polygon points="6,24 18,14 30,24 18,30" fill="#7da157" stroke="#344a1f" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M14 18L18 9L22 18Z" fill="#d97742" stroke="#4e2612" strokeWidth="1.4" />
    </svg>
  );
};
