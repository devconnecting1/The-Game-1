/**
 * Generates exact 1:1 Roblox Luau prefab tables directly from kingdomBuildingsSpec.ts
 * keyed by the 5 visual evolution tiers (t1 = Lv 1–4, t2 = Lv 5–9, t3 = Lv 10–14,
 * t4 = Lv 15–19, t5 = Lv 20–25) so every plot and the Castle-linked wall stay lean
 * while matching the Web 3D preview down to every single brick and interior prop!
 */

import { CASTLE_THEMES, THEME_ROLES, themeRole } from './castleTheme';
import { addFrontierWall, addPlotStructure } from './kingdomBuildingsSpec';
import { PLOT_DEFINITIONS, type ResourceBuildingKind, type TowerType } from './kingdomState';
import { toRobloxGeometry } from './rbxlxBuilder';
import { PartBuilder, type ScenePartSpec } from './sceneTypes';

const SHAPE_CODE = { wedge: 1, cylinder: 2, ball: 3 } as const;

const TIER_SAMPLE_LEVELS = [1, 5, 10, 15, 20] as const;

function n(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const r = Math.round(val * 1000) / 1000;
  return r === 0 ? '0' : String(r);
}

function serializePartsLuau(parts: ScenePartSpec[]): string {
  const rows: string[] = [];
  for (const p of parts) {
    const geo = toRobloxGeometry(p);
    const [sx, sy, sz] = geo.size;
    const [x, y, z] = p.position;
    const [cr, cg, cb] = p.color;
    const neon = p.material === 'neon' ? 1 : 0;
    const col = p.canCollide ? 1 : 0;
    const nameEsc = p.name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const r = geo.rotation;
    const hasRot =
      r && (Math.abs(r[0]) > 0.0005 || Math.abs(r[1]) > 0.0005 || Math.abs(r[2]) > 0.0005);
    const rotStr = hasRot && r ? `,{${n(r[0])},${n(r[1])},${n(r[2])}}` : '';
    // A forma é o 14º campo; sem rotação, o 13º vira 0 para manter a posição.
    const shapeStr = p.shape ? `${rotStr || ',0'},${SHAPE_CODE[p.shape]}` : rotStr;
    const role = themeRole(p.name, p.color);
    const roleStr = role ? `,t=${THEME_ROLES.indexOf(role) + 1}` : '';
    rows.push(
      `{"${nameEsc}",${n(sx)},${n(sy)},${n(sz)},${n(x)},${n(y)},${n(z)},${n(cr)},${n(cg)},${n(cb)},${neon},${col}${shapeStr}${roleStr}}`
    );
  }
  return `{${rows.join(',')}}`;
}

function themesLuau(): string {
  const tiers = Object.values(CASTLE_THEMES).map(
    (theme) => `{${THEME_ROLES.map((r) => `{${theme[r].map(n).join(',')}}`).join(',')}}`
  );
  return `{${tiers.join(',')}}`;
}

export function buildKingshotPrefabsLuau(): string {
  const entries: string[] = [];

  for (const def of PLOT_DEFINITIONS) {
    if (def.kind === 'tower') {
      const emptyB = new PartBuilder();
      addPlotStructure(emptyB, def, 0);
      entries.push(`  ["${def.id}:empty"] = ${serializePartsLuau(emptyB.parts)}`);

      const types: TowerType[] = ['arrow', 'ballista', 'cannon'];
      for (const tt of types) {
        TIER_SAMPLE_LEVELS.forEach((sampleLv, idx) => {
          const tier = idx + 1;
          const b = new PartBuilder();
          addPlotStructure(b, def, sampleLv, tt);
          entries.push(`  ["${def.id}:${tt}:t${tier}"] = ${serializePartsLuau(b.parts)}`);
        });
      }
    } else if (def.customizableResource) {
      const emptyB = new PartBuilder();
      addPlotStructure(emptyB, def, 0, undefined, undefined, { locked: false });
      entries.push(`  ["${def.id}:empty"] = ${serializePartsLuau(emptyB.parts)}`);

      const resourceKinds: ResourceBuildingKind[] = ['windmill', 'sawmill', 'smelter'];
      for (const rk of resourceKinds) {
        TIER_SAMPLE_LEVELS.forEach((sampleLv, idx) => {
          const tier = idx + 1;
          const b = new PartBuilder();
          addPlotStructure(b, def, sampleLv, undefined, rk);
          entries.push(`  ["${def.id}:${rk}:t${tier}"] = ${serializePartsLuau(b.parts)}`);
        });
      }
    } else {
      if (def.kind === 'alliance') {
        const emptyB = new PartBuilder();
        addPlotStructure(emptyB, def, 0, undefined, undefined, { locked: true });
        entries.push(`  ["${def.id}:empty"] = ${serializePartsLuau(emptyB.parts)}`);
      }
      TIER_SAMPLE_LEVELS.forEach((sampleLv, idx) => {
        const tier = idx + 1;
        const b = new PartBuilder();
        addPlotStructure(b, def, sampleLv);
        entries.push(`  ["${def.id}:t${tier}"] = ${serializePartsLuau(b.parts)}`);
      });
    }
  }

  // Exact 5 visual stages of the frontier wall evolving right alongside the Castle!
  TIER_SAMPLE_LEVELS.forEach((sampleLv, idx) => {
    const tier = idx + 1;
    const wallBuilder = new PartBuilder();
    addFrontierWall(wallBuilder, tier >= 2, sampleLv);
    entries.push(`  ["wall:t${tier}"] = ${serializePartsLuau(wallBuilder.parts)}`);
  });

  return `-- Auto-generated 1:1 from kingdomBuildingsSpec.ts (5 visual tiers covering Lv 1–25)
-- Tuple format: {name, sx, sy, sz, x, y, z, r, g, b, isNeon, canCollide, rotXYZ|0, shape}
-- shape: 1 = WedgePart, 2 = cilindro, 3 = esfera (ausente = bloco)
return {
  -- Telhados e bandeiras por nível do Castelo: a linha com t=N usa _themes[_tier][N]
  _tier = 1,
  _themes = ${themesLuau()},
${entries.join(',\n')}
}
`;
}
