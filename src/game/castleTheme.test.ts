import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeRole } from './castleTheme';
import { addPlotStructure } from './kingdomBuildingsSpec';
import { PLOT_DEFINITIONS, type ResourceBuildingKind, type TowerType } from './kingdomState';
import { PartBuilder } from './sceneTypes';

/** Mastro, ponteira e friso da bandeira são madeira, ferro e ouro: não mudam de cor. */
const FIXED = /(FlagPole|FlagFinial|FlagTrim|FlagArm|BannerTrim|BannerGold|BannerBacking|BannerEmblem)$/;

test('telhado e bandeira de toda obra seguem a cor do Castelo em todos os níveis', () => {
  const missing = new Set<string>();
  for (const def of PLOT_DEFINITIONS) {
    const variants: Array<[TowerType | undefined, ResourceBuildingKind | undefined]> =
      def.kind === 'tower'
        ? [['arrow', undefined], ['ballista', undefined], ['cannon', undefined]]
        : def.customizableResource
          ? [[undefined, 'windmill'], [undefined, 'sawmill'], [undefined, 'smelter']]
          : [[undefined, undefined]];
    for (const [tower, resource] of variants) {
      for (const level of [1, 5, 10, 15, 20]) {
        const b = new PartBuilder();
        addPlotStructure(b, def, level, tower, resource);
        for (const part of b.parts) {
          const name = part.name.replace(/_\d+$/, '');
          if (!/Roof|Flag|Banner/.test(name) || FIXED.test(name)) continue;
          if (!themeRole(part.name, part.color)) missing.add(`${def.id} Nv ${level}: ${part.name}`);
        }
      }
    }
  }
  assert.deepEqual([...missing], []);
});
