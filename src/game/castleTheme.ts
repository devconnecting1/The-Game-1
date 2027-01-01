/**
 * Cor do reino a cada 5 níveis do Castelo: telhados e bandeiras mudam juntos
 * (palha, telha, azul, verde, dourado), sobre paredes claras e neutras.
 * A mesma tabela vale para a web, o arquivo do Roblox e o jogo no Roblox.
 */
import { hex, KPAL, type RGB } from './sceneTypes';

export type CastleTier = 1 | 2 | 3 | 4 | 5;

export interface CastleTheme {
  name: string;
  light: RGB;
  mid: RGB;
  dark: RGB;
  ridge: RGB;
  flag: RGB;
  flagAlt: RGB;
}

export const CASTLE_THEMES: Record<CastleTier, CastleTheme> = {
  1: { name: 'Palha', light: hex('#d9bf7a'), mid: hex('#c4a862'), dark: hex('#ab8f4e'), ridge: hex('#7d6434'), flag: hex('#b8892f'), flagAlt: hex('#d9bf7a') },
  2: { name: 'Telha', light: hex('#d8673f'), mid: hex('#c25234'), dark: hex('#a3422b'), ridge: hex('#6b2f20'), flag: hex('#c4472f'), flagAlt: hex('#e07a55') },
  3: { name: 'Azul', light: hex('#3f8fc0'), mid: hex('#3179a8'), dark: hex('#25618a'), ridge: hex('#e3c172'), flag: hex('#2f74b5'), flagAlt: hex('#5aa3d4') },
  4: { name: 'Verde', light: hex('#2f8a6c'), mid: hex('#267258'), dark: hex('#1e5b47'), ridge: hex('#e3c172'), flag: hex('#1f7a5a'), flagAlt: hex('#49a684') },
  5: { name: 'Dourado', light: hex('#f2bd2c'), mid: hex('#dda51c'), dark: hex('#bd8a10'), ridge: hex('#fbf1cf'), flag: hex('#e8ad18'), flagAlt: hex('#fbf1cf') },
};

const key = (c: RGB) => c.join(',');
const ROLES = new Map<string, 'light' | 'mid' | 'dark'>([
  ...[KPAL.thatchBright, KPAL.clayLight, KPAL.shingleLight, KPAL.citadelRoofLight].map((c) => [key(c), 'light'] as const),
  ...[KPAL.thatchMid, KPAL.clayMid, KPAL.shingleMid, KPAL.citadelRoofMid].map((c) => [key(c), 'mid'] as const),
  ...[KPAL.thatchDark, KPAL.thatchShade, KPAL.clayDark, KPAL.shingleDark, KPAL.citadelRoofDark].map((c) => [key(c), 'dark'] as const),
]);
const FLAG_COLORS = new Set([KPAL.royalBlue, KPAL.royalBlueLight].map(key));

export type ThemeRole = 'light' | 'mid' | 'dark' | 'ridge' | 'flag' | 'flagAlt';
/** A ordem é o código da peça no Roblox (1..6). */
export const THEME_ROLES: ThemeRole[] = ['light', 'mid', 'dark', 'ridge', 'flag', 'flagAlt'];

/** Que parte do tema a peça usa; nenhuma quando não é telhado nem bandeira. */
export function themeRole(partName: string, color: RGB): ThemeRole | undefined {
  const name = partName.replace(/_\d+$/, '');
  // As fileiras de montanhas do fundo se chamam BackRidge: não são cumeeira de telhado
  if (name.startsWith('BackRidge')) return undefined;
  // Os nomes em português são os dos castelos do Mapa do Mundo
  if (/Roof|Ridge|Eave|^GateTowerCap|^GateSpire|^BastionTop|^Telhado|^Toldo/.test(name)) {
    return /Ridge$/.test(name) ? 'ridge' : ROLES.get(key(color));
  }
  if (/FlagB$/.test(name)) return 'flagAlt';
  if (/(FlagA|Banner|^Bandeira|^Estandarte)$/.test(name) && FLAG_COLORS.has(key(color))) return 'flag';
  return undefined;
}

/** Pinta telhados e bandeiras com o tema do nível do Castelo. */
export function applyCastleTheme(parts: Array<{ name: string; color: RGB }>, tier: CastleTier): void {
  for (const part of parts) {
    const role = themeRole(part.name, part.color);
    if (role) part.color = CASTLE_THEMES[tier][role];
  }
}
