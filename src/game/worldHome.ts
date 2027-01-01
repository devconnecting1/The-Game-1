/**
 * O Mundo como o seu reino o vê: a web não tem servidor, então o sorteio das bases é um só
 * por aparelho e fica guardado, para o seu Castelo não mudar de lugar a cada visita.
 */
import { setWorldHome } from './gathering';
import { applyBases, clearAroundBases, drawBases, getWorldMap, type WorldMap } from './worldMapSpec';

const SEED_KEY = 'kingshot-mundo-semente';

function savedSeed(): number {
  try {
    let seed = Number(localStorage.getItem(SEED_KEY));
    if (!Number.isInteger(seed) || seed < 1) {
      seed = 1 + Math.floor(Math.random() * 999_999);
      localStorage.setItem(SEED_KEY, String(seed));
    }
    return seed;
  } catch {
    return 1;
  }
}

let cached: WorldMap | null = null;

/** O mapa com as bases sorteadas: o lugar 0 (o seu reino) fica no ponto da vaga 1. */
export function getWebWorld(): WorldMap {
  if (cached) return cached;
  const map = getWorldMap();
  const layout = drawBases(map, savedSeed());
  const [x, z] = layout['vaga-1'];
  const places = applyBases(map.places, { ...layout, cidade: [x, z] });
  setWorldHome(x, z);
  cached = { ...map, places, props: clearAroundBases(map.props, places) };
  return cached;
}
