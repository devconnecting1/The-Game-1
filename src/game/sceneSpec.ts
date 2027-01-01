import {
  createInitialKingdomState,
  getVisualTier,
  isAllianceUnlocked,
  isTerrenoUnlocked,
  PLOT_DEFINITIONS,
  type KingdomState,
} from './kingdomState';
import { applyCastleTheme, type CastleTier } from './castleTheme';
import { addFrontierWall, addKingFigure, addPlotStructure } from './kingdomBuildingsSpec';
import { buildKingdomTerrain } from './kingdomTerrainSpec';
import {
  hex,
  PartBuilder,
  type CameraPreset,
  type SceneLightingSpec,
  type ScenePartSpec,
  type SceneSpec,
} from './sceneTypes';

export type {
  CameraPreset,
  PartMaterial,
  PartShape,
  RGB,
  SceneLightingSpec,
  ScenePartSpec,
  SceneSpec,
} from './sceneTypes';

export const KINGSHOT_LIGHTING: SceneLightingSpec = {
  clockTime: 13.4,
  brightness: 1.85,
  ambient: hex('#707882'),
  outdoorAmbient: hex('#848c94'),
  skyTop: hex('#569fd4'),
  skyHorizon: hex('#c8e4f0'),
  atmosphereDensity: 0.17,
  atmosphereColor: hex('#cce5f2'),
  atmosphereDecay: hex('#8aaec4'),
  atmosphereOffset: 0.14,
  globalShadows: true,
};

export const TERRENO_CAMERA_PRESET: CameraPreset = {
  id: 'terreno',
  label: 'Terreno',
  position: [54, 98, 224],
  target: [54, 2, 124],
};

export const GLOBAIS_CAMERA_PRESET: CameraPreset = {
  id: 'globais',
  label: 'Globais',
  position: [-75, 96, 222],
  target: [-75, 2, 124],
};

export const KINGSHOT_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'geral',
    label: 'Geral',
    position: [-2, 118, 128],
    target: [2, 2, -16],
  },
  TERRENO_CAMERA_PRESET,
  GLOBAIS_CAMERA_PRESET,
  {
    id: 'centro',
    label: 'Centro',
    position: [-14, 30, 44],
    target: [0, 8, -2],
  },
  {
    id: 'casteloInt',
    label: 'Castelo Int',
    position: [1.3, 5.4, 11.4],
    target: [-0.2, 3.6, -4.0],
  },
  {
    id: 'cozinhaInt',
    label: 'Cozinha Int',
    position: [-37.0, 3.5, -8.4],
    target: [-35.1, 2.5, -21.0],
  },
  {
    id: 'torre',
    label: 'Torre',
    position: [-46, 36, 60],
    target: [-28, 4, 22],
  },
  {
    id: 'rio',
    label: 'Rio',
    position: [-46, 46, -12],
    target: [-8, 2, -84],
  },
  {
    id: 'muralha',
    label: 'Muralha',
    position: [82, 54, 126],
    target: [34, 4, 62],
  },
  {
    id: 'forja',
    label: 'Forja',
    position: [114, 38, 8],
    target: [72, 4, -40],
  },
  {
    id: 'vila',
    label: 'Vila',
    position: [-74, 48, 28],
    target: [-24, 4, -28],
  },
  {
    id: 'mapa',
    label: 'Mapa',
    position: [0, 178, 146],
    target: [0, 0, -24],
  },
];

export function getPlotFocusCamera(
  plotId: string,
  x: number,
  z: number,
  kind: string,
  /** Castelo: `true` enquadra o Salão do Trono aberto; sem ele, o prédio por fora. */
  interior = false
): CameraPreset {
  if ((plotId === 'centro' || kind === 'keep') && interior) {
    return {
      id: 'focus-salao-do-trono',
      label: 'Salão do Trono',
      position: [x - 2, 40, z + 27],
      target: [x, 2, z + 5],
    };
  }
  if (plotId === 'centro' || kind === 'keep') {
    return {
      id: 'focus-centro',
      label: 'Centro',
      position: [-14, 34, 48],
      target: [0, 8, -2],
    };
  }
  if (kind === 'barracks') {
    // O Quartel é maior: câmera mais alta e quase de frente, por cima da mureta do interior.
    // Ela acompanha o giro do prédio, para olhar sempre pela frente aberta.
    const yaw = PLOT_DEFINITIONS.find((d) => d.id === plotId)?.yaw ?? 0;
    const turned = (dx: number, y: number, dz: number): [number, number, number] => [
      x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
      y,
      z - dx * Math.sin(yaw) + dz * Math.cos(yaw),
    ];
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: turned(-3, 36, 23),
      target: turned(0, 1.5, 3),
    };
  }
  if (kind === 'kitchen' || kind === 'cottage') {
    const isBehindCastle = z < -10 && Math.abs(x) < 28;
    const flank = isBehindCastle ? (x >= 0 ? 1 : -1) * 14 : -9;
    // A câmera gira junto com a casa, para continuar olhando para a frente aberta dela
    const yaw = PLOT_DEFINITIONS.find((d) => d.id === plotId)?.yaw ?? 0;
    const turned = (dx: number, y: number, dz: number): [number, number, number] => [
      x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
      y,
      z - dx * Math.sin(yaw) + dz * Math.cos(yaw),
    ];
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: turned(flank, isBehindCastle ? 38 : 30, 24),
      target: turned(0, 1.5, 5.5),
    };
  }
  if (kind === 'tower') {
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: [x - 14, 28, z + 34],
      target: [x, 12, z - 6],
    };
  }
  // North buildings behind the Castle (e.g. Casa Norte, Salão Real): elevate & step to the clear flank
  if (z < -10 && Math.abs(x) < 28) {
    const side = x > 0 ? 1 : -1;
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: [x + side * 14, 42, z + 28],
      target: [x, 12, z - 6],
    };
  }
  // Sawmill sits north of Casa Leste; pull slightly east & higher so the roof never blocks view
  if (plotId === 'serraria') {
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: [x + 14, 34, z + 32],
      target: [x, 11, z - 6],
    };
  }
  // Outer "Terreno" district plots: clear southern-side vantage (even for north-facing south row)
  if (plotId.startsWith('terreno')) {
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: [x - 10, 32, z + 38],
      target: [x, 11, z - 6],
    };
  }
  // Globais landmarks (Leaderboards floating star monument & 2-story Alliance Hall + annex)
  if (kind === 'leaderboard') {
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: [x, 22, z + 38],
      target: [x, 10.5, z],
    };
  }
  if (kind === 'alliance') {
    return {
      id: `focus-${plotId}`,
      label: plotId,
      position: [x + 12, 21, z + 42],
      target: [x + 6.5, 5.8, z],
    };
  }
  return {
    id: `focus-${plotId}`,
    label: plotId,
    position: [x - 12, 30, z + 38],
    target: [x, 11, z - 6],
  };
}

export function buildKingdomSceneSpec(state: KingdomState): SceneSpec {
  const b = new PartBuilder();

  // 1. Valley terrain, winding turquoise river, log bridge, dirt paths, pine forest & horizon mountains
  buildKingdomTerrain(b);

  // 2. Invisible SpawnLocation anchor kept for Roblox Studio compatibility (CharacterAutoLoads = false)
  b.raw({
    name: 'SpawnLocation',
    className: 'SpawnLocation',
    size: [10, 0.35, 10],
    position: [0, 0.35, 18],
    color: hex('#cfc5b4'),
    material: 'smoothPlastic',
    anchored: true,
    canCollide: false,
    transparency: 1,
  });

  // 3. Render every kingdom plot from live state (staked construction plot OR built/upgraded structure)
  const terrenoUnlocked = isTerrenoUnlocked(state);
  const allianceUnlocked = isAllianceUnlocked(state);
  for (const def of PLOT_DEFINITIONS) {
    const rt = state.plots[def.id] ?? { level: 0 };
    addPlotStructure(
      b,
      def,
      rt.level,
      rt.towerType ?? rt.construction?.pendingTowerType,
      rt.resourceKind ?? rt.construction?.pendingResourceKind,
      {
        locked:
          (def.zone === 'terreno' && !terrenoUnlocked) ||
          (def.kind === 'alliance' && !allianceUnlocked),
        constructing: Boolean(rt.construction),
        targetLevel: rt.construction?.targetLevel,
      }
    );
  }

  // 4. Frontier line evolving directly alongside the Castle across all 5 visual tiers (Lv 1–25)
  addFrontierWall(b, state.wallBuilt, state.wallLevel || state.plots.centro?.level || 1);

  // Telhados e bandeiras seguem o nível do Castelo (palha, telha, azul, verde, dourado)
  const themeTier = Math.min(5, Math.max(1, getVisualTier(state.plots.centro?.level || 1)));
  applyCastleTheme(b.parts, themeTier as CastleTier);

  // 5. Miniature King with golden crown & blue cape beside the north promenade
  addKingFigure(b, -8, -44.6);

  return {
    name: state.stage === 'expanded' ? 'Kingshot — Reino Fortificado' : 'Kingshot — Vila Inicial',
    parts: b.parts,
    lighting: KINGSHOT_LIGHTING,
    defaultCamera: {
      position: KINGSHOT_CAMERA_PRESETS[0].position,
      target: KINGSHOT_CAMERA_PRESETS[0].target,
    },
    cameraPresets: KINGSHOT_CAMERA_PRESETS,
  };
}

export function buildSceneSpec(): SceneSpec {
  return buildKingdomSceneSpec(createInitialKingdomState('starter'));
}
