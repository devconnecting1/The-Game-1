import { type KingdomState } from './kingdomState';

export const WEB_DEMO_PLAYER_ID = 'web-demo-solaris';
export const WEB_DEMO_PLAYER_NAME = 'Reino de Solaris';

/**
 * Web-only test kingdom used exclusively in the browser preview so the player
 * can test visiting another player's base with the cloud transition.
 * Never imported or exported by the Roblox .rbxlx generator.
 */
export const WEB_DEMO_PLAYER_KINGDOM: KingdomState = {
  stage: 'expanded',
  gold: 1840,
  food: 960,
  keepHp: 100,
  maxKeepHp: 100,
  wallBuilt: true,
  wallLevel: 14,
  troops: {
    archer: 8,
    shield: 6,
    knight: 4,
  },
  plots: {
    centro: { level: 14 },
    cozinha: { level: 11 },
    casa1: { level: 9 },
    casa2: { level: 8 },
    moinho: { level: 12 },
    salao: { level: 10 },
    serraria: { level: 10 },
    fundicao: { level: 11 },
    quartel: { level: 10 },
    casa3: { level: 7 },
    casa4: { level: 6 },
    torre1: { level: 10, towerType: 'cannon' },
    torre2: { level: 8, towerType: 'ballista' },
    torre3: { level: 9, towerType: 'arrow' },
    torre4: { level: 6, towerType: 'ballista' },
    torre5: { level: 5, towerType: 'arrow' },
    terreno1: { level: 8, resourceKind: 'windmill' },
    terreno2: { level: 7, resourceKind: 'smelter' },
    terreno3: { level: 6, resourceKind: 'sawmill' },
    terreno4: { level: 5, resourceKind: 'windmill' },
    terreno5: { level: 0 },
    terreno6: { level: 0 },
    placar: { level: 1 },
    alianca: { level: 1 },
  },
  alliance: {
    name: 'Ordem do Sol',
    tag: 'SOL',
    level: 3,
    exp: 140,
    expNeeded: 300,
    members: 7,
  },
  lastLog: 'Base de demonstração Web carregada (somente leitura).',
};
