import React from 'react';

/** Compact Kingshot-style gold number formatting (e.g. 900, 12,5K, 213,76K, 1,24M). */
export function formatCompactGold(n: number): string {
  const v = Math.floor(Math.max(0, n));
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace('.', ',')}M`;
  if (v >= 10_000) return `${(v / 1_000).toFixed(2).replace('.', ',')}K`;
  return v.toLocaleString('en-US');
}

/** Comma-grouped integer formatting matching the reference screenshot (`12,490,736`). */
export function formatGroupedStat(n: number): string {
  return Math.floor(Math.max(0, n)).toLocaleString('en-US');
}

/** Stylized medieval King avatar portrait badge matching the reference HUD. */
export const KingAvatarIcon: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="8" fill="#bfe0f7" />
    {/* Soft sky glint */}
    <path d="M0 44 L64 26 L64 64 L0 64 Z" fill="#9fd0f0" opacity="0.55" />
    {/* Shoulders / royal tunic */}
    <path d="M10 64 C12 49, 52 49, 54 64 Z" fill="#2c4e74" stroke="#241c14" strokeWidth="2.5" />
    <path d="M22 50 L32 62 L42 50" fill="#e5d7b8" stroke="#241c14" strokeWidth="2" />
    {/* Face */}
    <path d="M18 27 C18 19, 46 19, 46 27 L46 39 C46 47, 18 47, 18 39 Z" fill="#eec09a" stroke="#241c14" strokeWidth="2.5" />
    {/* Hair sides */}
    <path d="M17 24 L16 37 L21 35 L20 25 Z" fill="#6b442a" stroke="#241c14" strokeWidth="2" />
    <path d="M47 24 L48 37 L43 35 L44 25 Z" fill="#6b442a" stroke="#241c14" strokeWidth="2" />
    {/* Royal Beard & Mustache */}
    <path d="M18 35 C18 50, 28 53, 32 53 C36 53, 46 50, 46 35 L41 37 C38 41, 26 41, 23 37 Z" fill="#70472c" stroke="#241c14" strokeWidth="2.2" />
    <path d="M22 36 Q27 32 32 36 Q37 32 42 36 Q37 40 32 38 Q27 40 22 36 Z" fill="#825434" stroke="#241c14" strokeWidth="1.8" />
    {/* Eyes & stern brows */}
    <path d="M22 27 L29 29" stroke="#241c14" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M42 27 L35 29" stroke="#241c14" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="26" cy="31" r="1.9" fill="#241c14" />
    <circle cx="38" cy="31" r="1.9" fill="#241c14" />
    {/* Nose */}
    <path d="M32 30 L30 34.5 L34 34.5" fill="none" stroke="#b5835f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    {/* Golden Crown with Blue Gems */}
    <path
      d="M16 24 L15 11 L25 18 L32 8 L39 18 L49 11 L48 24 Z"
      fill="#f4c438"
      stroke="#241c14"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <rect x="17" y="21" width="30" height="4.5" fill="#dfa824" stroke="#241c14" strokeWidth="1.8" />
    <circle cx="32" cy="18.5" r="2.6" fill="#46a3db" stroke="#241c14" strokeWidth="1.2" />
    <circle cx="22.5" cy="19.5" r="1.8" fill="#46a3db" stroke="#241c14" strokeWidth="1.1" />
    <circle cx="41.5" cy="19.5" r="1.8" fill="#46a3db" stroke="#241c14" strokeWidth="1.1" />
  </svg>
);

export const FoodIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {/* Fork */}
    <path d="M6 3v7c0 1.4 1 2.5 2.5 2.5V21" fill="none" stroke="#efe6c9" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M8.5 3v6M11 3v7c0 1.4-1 2.5-2.5 2.5" fill="none" stroke="#efe6c9" strokeWidth="2.1" strokeLinecap="round" />
    {/* Knife */}
    <path d="M17.2 3c-1.8 1.2-2.6 4.4-2.6 8.2h2.6V21" fill="#efe6c9" stroke="#efe6c9" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PopIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="9" r="5.2" fill="#e5b38c" stroke="#2b2117" strokeWidth="1.4" />
    <path d="M6.8 9.2C7 14 9.5 16.5 12 16.5s5-2.5 5.2-7.3c-1.5 1.3-3.2 2-5.2 2s-3.7-.7-5.2-2z" fill="#70492f" stroke="#2b2117" strokeWidth="1.2" />
    <path d="M5 20.5c1-4 13-4 14 0" fill="#6b5139" stroke="#2b2117" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="10.2" cy="8.4" r="0.9" fill="#2b2117" />
    <circle cx="13.8" cy="8.4" r="0.9" fill="#2b2117" />
  </svg>
);

export const GoldCoinIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <ellipse cx="12" cy="12" rx="8.5" ry="9" transform="rotate(-18 12 12)" fill="#e0a422" stroke="#2b2117" strokeWidth="1.8" />
    <ellipse cx="11.4" cy="11.6" rx="6.4" ry="7.2" transform="rotate(-18 11.4 11.6)" fill="#f7cf48" stroke="#c88c14" strokeWidth="1.1" />
    <ellipse cx="9.6" cy="9.4" rx="2.1" ry="1.2" transform="rotate(-35 9.6 9.4)" fill="#fff4bd" opacity="0.85" />
  </svg>
);

export const PowerFistIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M7 11V7.5a1.6 1.6 0 0 1 3.2 0V10m0-3.2a1.6 1.6 0 0 1 3.2 0V10m0-2.7a1.6 1.6 0 0 1 3.2 0V11m0-1.6a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-2.5A5.5 5.5 0 0 1 6 14.5v-2A1.8 1.8 0 0 1 7.8 10.7H12"
      fill="#efe6c9"
      stroke="#2b2117"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Iconic 4 steel-blue L-shaped corner brackets from the Kingshot reference card. */
export const SelectionCornerBrackets: React.FC = () => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-[4px] -left-[4px] w-3.5 h-3.5 border-t-[4px] border-l-[4px] border-[#5ba6ca] rounded-tl-[2px] shadow-[0_0_0_1px_#263844]"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-[4px] -right-[4px] w-3.5 h-3.5 border-t-[4px] border-r-[4px] border-[#5ba6ca] rounded-tr-[2px] shadow-[0_0_0_1px_#263844]"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-[4px] -left-[4px] w-3.5 h-3.5 border-b-[4px] border-l-[4px] border-[#5ba6ca] rounded-bl-[2px] shadow-[0_0_0_1px_#263844]"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-[4px] -right-[4px] w-3.5 h-3.5 border-b-[4px] border-r-[4px] border-[#5ba6ca] rounded-br-[2px] shadow-[0_0_0_1px_#263844]"
    />
  </>
);
