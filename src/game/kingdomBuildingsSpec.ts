import { KPAL, PartBuilder, type RGB } from './sceneTypes';
import { addValleyMountains } from './kingdomMountains';
import { isMountainRock, SolidGrid, toSolid } from './overlap';
import { getBuildingScaffoldBox } from './constructionTimers';
import {
  getVisualTier,
  type PlotDefinition,
  type ResourceBuildingKind,
  type TowerType,
} from './kingdomState';

/** Stepped pitched roof helper (zero clipping, crisp stylized Kingshot overhang). */
function addPitchedRoof(
  b: PartBuilder,
  prefix: string,
  cx: number,
  baseY: number,
  cz: number,
  widthX: number,
  depthZ: number,
  layers: number,
  stepH: number,
  colA: RGB,
  colB: RGB,
  ridgeCol: RGB,
  yaw = 0
): void {
  // Duas rampas formam o telhado de duas águas, da mesma altura do antigo em degraus
  const height = layers * stepH;
  const half = depthZ / 2;
  [colA, colB].forEach((col, i) => {
    const turn = yaw + i * Math.PI;
    b.boxOn(
      `${prefix}_${i}`,
      cx - Math.sin(turn) * (half / 2),
      baseY,
      cz - Math.cos(turn) * (half / 2),
      widthX,
      height,
      half,
      col,
      'smoothPlastic',
      { rotation: [0, turn, 0], shape: 'wedge' }
    );
  });
  b.boxOn(
    `${prefix}Ridge`,
    cx,
    baseY + layers * stepH,
    cz,
    widthX + 0.6,
    0.72,
    1.35,
    ridgeCol,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
    }
  );
}

/** Staked empty construction plot with 4 corner stakes, rope rails & center wooden sign facing def.yaw. */
export function addStakedPlot(
  b: PartBuilder,
  def: PlotDefinition,
  isTower: boolean,
  opts?: { locked?: boolean }
): void {
  const locked = Boolean(opts?.locked);
  const isTerreno = def.zone === 'terreno';
  const { x, z } = def;
  const yaw = def.yaw ?? 0;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const local = (lx: number, lz: number): [number, number] => [
    x + lx * c + lz * s,
    z - lx * s + lz * c,
  ];
  const hw = isTower ? 4.8 : 7.0;
  const hd = isTower ? 4.8 : 6.0;
  const baseY = 0.2;

  b.boxOn('PlotPad', x, baseY, z, hw * 2 - 1.0, 0.08, hd * 2 - 1.0, KPAL.pathBase, 'smoothPlastic', {
    rotation: [0, yaw, 0],
    canCollide: false,
  });

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [px, pz] = local(sx * hw, sz * hd);
      b.boxOn('PlotStake', px, baseY, pz, 0.62, 2.5, 0.62, KPAL.oakDark, 'smoothPlastic', {
        rotation: [0, yaw, 0],
      });
      b.boxOn(
        'PlotStakeTop',
        px,
        baseY + 2.5,
        pz,
        0.72,
        0.34,
        0.72,
        KPAL.thatchMid,
        'smoothPlastic',
        { rotation: [0, yaw, 0] }
      );
    }
  }

  let [rx, rz] = local(0, -hd);
  b.boxOn(
    'PlotRopeN',
    rx,
    baseY + 1.55,
    rz,
    hw * 2 - 0.6,
    0.34,
    0.34,
    KPAL.ropeTan,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
    }
  );
  [rx, rz] = local(-hw, 0);
  b.boxOn(
    'PlotRopeW',
    rx,
    baseY + 1.55,
    rz,
    0.34,
    0.34,
    hd * 2 - 0.6,
    KPAL.ropeTan,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
    }
  );
  [rx, rz] = local(hw, 0);
  b.boxOn(
    'PlotRopeE',
    rx,
    baseY + 1.55,
    rz,
    0.34,
    0.34,
    hd * 2 - 0.6,
    KPAL.ropeTan,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
    }
  );
  [rx, rz] = local(-hw * 0.56, hd);
  b.boxOn(
    'PlotRopeSL',
    rx,
    baseY + 1.55,
    rz,
    hw * 0.75,
    0.34,
    0.34,
    KPAL.ropeTan,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
    }
  );
  [rx, rz] = local(hw * 0.56, hd);
  b.boxOn(
    'PlotRopeSR',
    rx,
    baseY + 1.55,
    rz,
    hw * 0.75,
    0.34,
    0.34,
    KPAL.ropeTan,
    'smoothPlastic',
    {
      rotation: [0, yaw, 0],
    }
  );

  b.boxOn('PlotSignPost', x, baseY, z, 0.48, 3.0, 0.48, KPAL.oakDark, 'smoothPlastic', {
    rotation: [0, yaw, 0],
  });
  [rx, rz] = local(0, 0.25);
  const signColor = locked
    ? KPAL.stoneDark
    : isTower
      ? KPAL.royalBlue
      : isTerreno
        ? KPAL.canvasGreen
        : KPAL.signWood;
  const markColor = locked ? KPAL.stoneLight : KPAL.goldBright;
  b.boxOn(
    'PlotSignBoard',
    rx,
    baseY + 2.5,
    rz,
    isTower ? 3.2 : 3.8,
    1.85,
    0.42,
    signColor,
    'smoothPlastic',
    { rotation: [0, yaw, 0] }
  );
  [rx, rz] = local(0, 0.48);
  b.boxOn(
    'PlotSignMark',
    rx,
    baseY + 2.95,
    rz,
    isTower ? 1.8 : 2.2,
    0.45,
    0.14,
    markColor,
    'smoothPlastic',
    { rotation: [0, yaw, 0], canCollide: false }
  );
  if (locked) {
    // Simple cross-bar lock emblem on locked outer Terreno plots
    b.boxOn('PlotSignLock', rx, baseY + 2.5, rz, 1.0, 0.85, 0.16, KPAL.iron, 'smoothPlastic', {
      rotation: [0, yaw, 0],
      canCollide: false,
    });
  }
}

/**
 * Central Town Hall / Castle ("Centro da Vila") — 5 distinct visual evolution tiers (Lv 1–25):
 *   T1 (1–4):  Walnut timber keep, reed-thatch roof, open Throne Room doorway
 *   T2 (5–9):  Limestone foundation & corner quoins, cedar shingle roof, porch columns
 *   T3 (10–14): Dressed limestone walls, slate-grey pitched roof, parapet trim, brass crest
 *   T4 (15–19): Dark granite buttresses, taller upper keep, mullion windows, flanking banners
 *   T5 (20–25): Imperial citadel spire, corner pilasters, gold cornice, charcoal slate & brass accents
 */
export function addTownHall(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.26;
  const wallCol =
    tier >= 3
      ? KPAL.stoneLight
      : tier === 2
        ? KPAL.plasterShade
        : KPAL.plaster;
  const trimCol = tier >= 4 ? KPAL.stoneDeep : tier >= 2 ? KPAL.stoneDark : KPAL.oakDark;
  const wt = 0.85;

  // Stone podium foundation (grounded flush onto KeepPlazaOct top y = 0.20)
  const plazaTopY = 0.2;
  const plinthH = 1.5 + (tier >= 4 ? 0.3 : 0);
  b.boxOn(
    'KeepBase',
    x,
    plazaTopY,
    z,
    19.6 + (tier >= 4 ? 1.2 : 0),
    plinthH + (baseY - plazaTopY),
    16.8 + (tier >= 4 ? 0.8 : 0),
    trimCol
  );
  const y1 = baseY + plinthH;

  // === HOLLOW THRONE ROOM INTERIOR (strictly disjoint coordinates, zero Z-fighting!) ===
  b.boxOn('KeepFloor', x, y1, z, 14.0, 0.22, 11.4, tier >= 3 ? KPAL.apronStone : KPAL.oakLight);
  // Shortened carpet stops cleanly before the Throne Dais; trim sits directly below carpet
  b.boxOn('KeepCarpetTrim', x, y1 + 0.22, z + 1.65, 4.8, 0.06, 8.2, KPAL.gold, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn(
    'KeepCarpet',
    x,
    y1 + 0.28,
    z + 1.65,
    4.1,
    0.08,
    8.0,
    KPAL.raiderRed,
    'smoothPlastic',
    {
      canCollide: false,
    }
  );

  // Corner buttresses placed cleanly at all four corners; walls fit strictly flush between them
  const buttressW = tier >= 4 ? 1.8 : 1.6;
  const cxOff = 7.95;
  const czOff = 6.65;
  const cHalf = buttressW / 2;
  const innerX = cxOff - cHalf; // 7.05 (T4+) or 7.15 (T1-3)
  const innerZ = czOff - cHalf; // 5.75 (T4+) or 5.85 (T1-3)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn(
        'KeepCorner',
        x + sx * cxOff,
        y1,
        z + sz * czOff,
        buttressW,
        8.2,
        buttressW,
        trimCol
      );
      if (tier >= 2) {
        b.boxOn(
          'KeepQuoin',
          x + sx * cxOff,
          y1 + 7.6,
          z + sz * czOff,
          buttressW + 0.28,
          0.54,
          buttressW + 0.28,
          KPAL.stoneLight
        );
      }
    }
  }

  // North back wall (fits strictly between NW and NE corner buttresses)
  b.boxOn('KeepWallN', x, y1, z - 6.28, innerX * 2, 8.2, wt, wallCol);
  // West wall with daylight window cutout (fits strictly between NW and SW corner buttresses)
  const sideSpan = innerZ - 1.2;
  const sideMidZ = 1.2 + sideSpan / 2;
  b.boxOn('KeepWallWS', x - 7.58, y1, z + sideMidZ, wt, 8.2, sideSpan, wallCol);
  b.boxOn('KeepWallWN', x - 7.58, y1, z - sideMidZ, wt, 8.2, sideSpan, wallCol);
  b.boxOn('KeepWallWLow', x - 7.58, y1, z, wt, 2.8, 2.4, wallCol);
  b.boxOn('KeepWallWTop', x - 7.58, y1 + 5.8, z, wt, 2.4, 2.4, wallCol);
  // East wall with daylight window cutout (fits strictly between NE and SE corner buttresses)
  b.boxOn('KeepWallES', x + 7.58, y1, z + sideMidZ, wt, 8.2, sideSpan, wallCol);
  b.boxOn('KeepWallEN', x + 7.58, y1, z - sideMidZ, wt, 8.2, sideSpan, wallCol);
  b.boxOn('KeepWallELow', x + 7.58, y1, z, wt, 2.8, 2.4, wallCol);
  b.boxOn('KeepWallETop', x + 7.58, y1 + 5.8, z, wt, 2.4, 2.4, wallCol);
  // South front wall with grand open 6.2 x 6.0 doorway (fits strictly between SW and SE corner buttresses)
  const frontSideW = innerX - 3.1;
  const frontSideX = 3.1 + frontSideW / 2;
  // Dividida em duas: a mureta fica e a parte alta some quando o salão abre
  const lowH = 1.8;
  for (const [side, sx] of [['L', -1], ['R', 1]] as const) {
    b.boxOn(`KeepLowWall${side}`, x + sx * frontSideX, y1, z + 6.28, frontSideW, lowH, wt, wallCol);
    b.boxOn(`KeepFrontWall${side}`, x + sx * frontSideX, y1 + lowH, z + 6.28, frontSideW, 8.2 - lowH, wt, wallCol);
  }
  b.boxOn('KeepFrontTop', x, y1 + 6.0, z + 6.28, 6.2, 2.2, wt, wallCol);

  // Throne dais & antique-brass Throne on North wall (seat seated cleanly in front of backrest)
  b.boxOn('KeepDais', x, y1 + 0.22, z - 4.1, 6.4, 0.72, 3.2, KPAL.stoneDark);
  b.boxOn('KeepThroneBack', x, y1 + 0.94, z - 5.05, 2.8, 4.2, 0.55, KPAL.goldBright);
  b.boxOn('KeepThroneSeat', x, y1 + 0.94, z - 3.92, 2.5, 1.35, 1.7, KPAL.gold);
  b.boxOn('KeepThroneCush', x, y1 + 2.29, z - 3.92, 2.1, 0.35, 1.45, KPAL.raiderRed);
  // Central War-Map Strategy Table
  b.boxOn('KeepMapLegs', x, y1 + 0.36, z + 0.2, 4.0, 1.65, 2.4, KPAL.oakDark);
  b.boxOn('KeepMapTop', x, y1 + 2.01, z + 0.2, 4.8, 0.42, 3.2, KPAL.canvasCream);
  b.boxOn('KeepMapRiver', x, y1 + 2.43, z - 0.5, 3.8, 0.14, 0.65, KPAL.waterMid, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn(
    'KeepMapPin',
    x - 0.8,
    y1 + 2.43,
    z + 0.5,
    0.5,
    0.48,
    0.5,
    KPAL.royalBlue,
    'smoothPlastic',
    { canCollide: false }
  );
  b.boxOn(
    'KeepMapPinR',
    x + 1.0,
    y1 + 2.43,
    z + 0.6,
    0.45,
    0.4,
    0.45,
    KPAL.raiderRed,
    'smoothPlastic',
    { canCollide: false }
  );

  // === MÓVEIS DO SALÃO DO TRONO (aparecem no corte; ficam dentro das paredes) ===
  const fy = y1 + 0.22;
  const flat = { canCollide: false };
  // Trono: braços e brasão no encosto
  for (const sx of [-1, 1]) {
    b.boxOn('KeepThroneArm', x + sx * 1.45, y1 + 0.94, z - 3.92, 0.4, 2.0, 1.7, KPAL.goldBright);
  }
  b.boxOn('KeepThroneCrest', x, y1 + 5.14, z - 5.05, 1.5, 0.8, 0.55, KPAL.gold);
  // Estandartes na parede do fundo, ao lado do trono
  for (const sx of [-1, 1]) {
    b.boxOn('KeepInBanner', x + sx * 3.5, y1 + 3.6, z - 5.74, 1.5, 3.6, 0.22, KPAL.royalBlue);
    b.boxOn('KeepInEmblem', x + sx * 3.5, y1 + 5.0, z - 5.58, 0.6, 0.8, 0.1, KPAL.goldBright, 'smoothPlastic', flat);
  }
  // Cofre Real (direita): baú, moedas e sacas
  b.boxOn('KeepVaultChest', x + 5.0, fy, z + 1.4, 2.6, 1.3, 1.7, KPAL.oakDark);
  b.boxOn('KeepVaultLid', x + 5.0, fy + 1.3, z + 1.4, 2.8, 0.55, 1.9, KPAL.oakMid);
  b.boxOn('KeepVaultBand', x + 5.0, fy + 1.85, z + 1.4, 0.5, 0.16, 2.0, KPAL.goldBright, 'smoothPlastic', flat);
  b.boxOn('KeepVaultLock', x + 5.0, fy + 0.75, z + 2.33, 0.55, 0.6, 0.16, KPAL.goldBright, 'smoothPlastic', flat);
  for (const [dx, dz, h] of [[-1.0, 1.7, 0.7], [-0.3, 2.0, 0.45], [0.4, 1.75, 0.95], [1.1, 2.05, 0.35]] as const) {
    b.boxOn('KeepVaultCoins', x + 5.0 + dx, fy, z + 1.4 + dz, 0.6, h, 0.6, KPAL.goldBright);
  }
  for (const [dx, dz] of [[-0.8, -1.9], [0.7, -1.8]] as const) {
    b.boxOn('KeepVaultSack', x + 5.0 + dx, fy, z + 1.4 + dz, 1.2, 1.2, 1.2, KPAL.canvasCream);
    b.boxOn('KeepVaultSackTie', x + 5.0 + dx, fy + 1.2, z + 1.4 + dz, 0.5, 0.35, 0.5, KPAL.oakDark);
  }
  // Mesa de Banquete (esquerda): mesa comprida, bancos e comida
  const tx = x - 5.0;
  const tz = z + 1.0;
  for (const dz of [-2.0, 2.0]) {
    b.boxOn('KeepFeastLeg', tx, fy, tz + dz, 1.4, 1.35, 0.4, KPAL.oakDark);
  }
  b.boxOn('KeepFeastTop', tx, fy + 1.35, tz, 2.0, 0.3, 5.2, KPAL.oakLight);
  for (const sx of [-1, 1]) {
    b.boxOn('KeepFeastBench', tx + sx * 1.5, fy, tz, 0.6, 0.85, 4.6, KPAL.oakMid);
  }
  b.boxOn('KeepFeastBread', tx, fy + 1.65, tz - 1.7, 1.0, 0.45, 0.7, KPAL.thatchBright, 'smoothPlastic', flat);
  b.boxOn('KeepFeastRoast', tx, fy + 1.65, tz, 1.3, 0.6, 1.1, KPAL.clayLight, 'smoothPlastic', flat);
  b.boxOn('KeepFeastJug', tx - 0.4, fy + 1.65, tz + 1.6, 0.5, 0.85, 0.5, KPAL.bellBronze, 'smoothPlastic', flat);
  b.boxOn('KeepFeastCup', tx + 0.45, fy + 1.65, tz + 1.85, 0.35, 0.45, 0.35, KPAL.gold, 'smoothPlastic', flat);

  // Open entry portal frame & porch step (strictly flush outside south wall & foundation!)
  b.boxOn(
    'KeepDoorPostL',
    x - 3.3,
    y1,
    z + 7.255,
    0.85,
    6.0,
    1.1,
    tier >= 3 ? KPAL.stoneDeep : KPAL.oakDark
  );
  b.boxOn(
    'KeepDoorPostR',
    x + 3.3,
    y1,
    z + 7.255,
    0.85,
    6.0,
    1.1,
    tier >= 3 ? KPAL.stoneDeep : KPAL.oakDark
  );
  b.boxOn(
    'KeepDoorLintel',
    x,
    y1 + 6.0,
    z + 7.33,
    7.6,
    0.95,
    1.25,
    tier >= 3 ? KPAL.stoneDeep : KPAL.oakDark
  );
  const baseHalfZ = (16.8 + (tier >= 4 ? 0.8 : 0)) / 2;
  b.boxOn(
    'KeepPorchStep',
    x,
    plazaTopY,
    z + baseHalfZ + 1.2,
    8.4 + (tier >= 3 ? 1.4 : 0),
    0.72 + (baseY - plazaTopY),
    2.4,
    KPAL.stoneLight
  );

  if (tier >= 2) {
    // Tier 2+: subtle window sills & banners strictly flush outside south wall face (z + 6.705)
    for (const sx of [-1, 1]) {
      b.boxOn('KeepSideSill', x + sx * 5.2, y1 + 3.2, z + 6.96, 2.0, 0.4, 0.5, KPAL.stoneLight);
      if (tier >= 4) {
        b.boxOn('KeepBanner', x + sx * 5.2, y1 + 3.6, z + 6.84, 1.5, 3.2, 0.22, KPAL.royalBlue);
        b.boxOn(
          'KeepBannerTrim',
          x + sx * 5.2,
          y1 + 4.4,
          z + 7.03,
          0.6,
          0.8,
          0.14,
          KPAL.gold,
          'smoothPlastic',
          { canCollide: false }
        );
      }
    }
  }

  // Flanking braziers & interior torches (non-neon warm ember finish — zero Neon on the Castle!)
  for (const sx of [-1, 1]) {
    b.boxOn('KeepBrazierBase', x + sx * 5.2, y1, z + 7.9, 1.4, 2.6, 1.4, KPAL.stoneDark);
    b.boxOn(
      'KeepBrazierGlow',
      x + sx * 5.2,
      y1 + 2.6,
      z + 7.9,
      1.0,
      1.15,
      1.0,
      [0.88, 0.52, 0.2],
      'smoothPlastic',
      {
        canCollide: false,
      }
    );
    b.boxOn('KeepInTorch', x + sx * 5.2, y1 + 0.22, z - 4.2, 0.7, 3.0, 0.7, KPAL.oakDark);
    b.boxOn(
      'KeepInGlow',
      x + sx * 5.2,
      y1 + 3.22,
      z - 4.2,
      0.65,
      0.75,
      0.65,
      [0.9, 0.58, 0.22],
      'smoothPlastic',
      {
        canCollide: false,
      }
    );
  }

  // Deck / battlement terrace (seated cleanly on top of walls & corner buttresses)
  const y2 = y1 + 8.2;
  b.boxOn('KeepDeck', x, y2, z, 18.2, 1.2, 15.2, tier >= 3 ? KPAL.stoneMid : KPAL.oakDark);
  // Tier 3+: parapet merlons along the terrace rim
  if (tier >= 3) {
    for (const mx of [-7.8, -3.9, 0, 3.9, 7.8]) {
      b.boxOn('KeepMerlonF', x + mx, y2 + 1.2, z + 7.2, 1.6, 1.1, 0.85, KPAL.stoneLight);
      b.boxOn('KeepMerlonB', x + mx, y2 + 1.2, z - 7.2, 1.6, 1.1, 0.85, KPAL.stoneLight);
    }
  }

  // Upper keep tower (grows taller per tier)
  const towerH = 5.8 + (tier - 1) * 1.1;
  const upperCol =
    tier >= 5
      ? KPAL.stoneLight
      : tier >= 3
        ? KPAL.plaster
        : KPAL.plasterShade;
  b.boxOn('KeepUpper', x, y2 + 1.2, z - 0.6, 11.4, towerH, 10.2, upperCol);
  // Two symmetric architectural framed glass windows (NO neon!) on KeepUpper south face (z + 4.5)
  const winGlassCol: RGB = [0.62, 0.75, 0.86];
  const winBackCol: RGB = [0.16, 0.21, 0.28];
  for (const wxOff of [-2.4, 2.4]) {
    const wx = x + wxOff;
    b.boxOn('KeepWinBack', wx, y2 + 3.0, z + 4.52, 1.9, 2.3, 0.08, winBackCol, 'smoothPlastic', {
      canCollide: false,
    });
    b.boxOn('KeepWinGlass', wx, y2 + 3.0, z + 4.62, 1.65, 2.0, 0.06, winGlassCol, 'smoothPlastic', {
      canCollide: false,
      transparency: 0.56,
    });
    b.boxOn('KeepWinSill', wx, y2 + 2.86, z + 4.66, 2.15, 0.16, 0.28, trimCol, 'smoothPlastic', {
      canCollide: false,
    });
    b.boxOn('KeepWinMullV', wx, y2 + 3.02, z + 4.66, 0.12, 2.24, 0.1, trimCol, 'smoothPlastic', {
      canCollide: false,
    });
    b.boxOn('KeepWinMullH', wx, y2 + 4.08, z + 4.66, 1.85, 0.12, 0.1, trimCol, 'smoothPlastic', {
      canCollide: false,
    });
  }

  // Tier 5: sem torres nos cantos. Pilastras rentes e uma cornija dourada dão o acabamento
  if (tier >= 5) {
    const upperBase = y2 + 1.2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.boxOn('KeepPilaster', x + sx * 5.5, upperBase, z - 0.6 + sz * 4.9, 0.9, towerH - 0.5, 0.9, KPAL.stoneMid);
      }
    }
    b.boxOn('KeepCornice', x, upperBase + towerH - 0.5, z - 0.6, 12.2, 0.5, 11.0, KPAL.gold, 'smoothPlastic', {
      canCollide: false,
    });
  }

  // Roof color & profile evolve cleanly across all 5 tiers
  const roofY = y2 + 1.2 + towerH;
  const roofA =
    tier >= 5
      ? KPAL.citadelRoofMid
      : tier >= 3
        ? KPAL.citadelRoofLight
        : tier === 2
          ? KPAL.shingleLight
          : KPAL.thatchBright;
  const roofB =
    tier >= 5
      ? KPAL.citadelRoofDark
      : tier >= 3
        ? KPAL.citadelRoofMid
        : tier === 2
          ? KPAL.shingleDark
          : KPAL.thatchDark;
  const ridgeC = tier >= 3 ? KPAL.gold : tier === 2 ? KPAL.oakDark : KPAL.thatchShade;
  const layers = tier >= 5 ? 5 : 4;
  addPitchedRoof(b, 'KeepRoof', x, roofY, z - 0.6, 14.4, 13.6, layers, 1.32, roofA, roofB, ridgeC);

  if (tier >= 3) {
    b.boxOn('KeepCrownBase', x, roofY + 0.5, z + 6.4, 5.2, 1.0, 0.9, KPAL.gold);
    for (const cxOff of [-1.8, 0, 1.8]) {
      b.boxOn('KeepCrownTip', x + cxOff, roofY + 1.5, z + 6.4, 0.95, 1.1, 0.85, KPAL.goldBright);
    }
  }
  if (tier >= 4) {
    for (const fx of [-6.8, 6.8]) {
      b.boxOn('KeepFinial', x + fx, roofY + 0.8, z - 0.6, 0.65, 2.5, 0.65, KPAL.goldBright);
    }
  }

  // Properly seated Flagpole + brass finial + crisp disjoint pennant banner (zero pole/tail clipping!)
  const poleY = roofY + layers * 1.32 + 0.72;
  const poleZ = z - 0.6;
  b.boxOn('KeepFlagPole', x, poleY, poleZ, 0.42, 6.8, 0.42, tier >= 4 ? KPAL.iron : KPAL.oakDark);
  b.boxOn('KeepFlagFinial', x, poleY + 6.8, poleZ, 0.72, 0.68, 0.72, KPAL.goldBright);
  // Main banner cloth attached flush to the right (+X) face of the pole (x + 0.21)
  b.boxOn('KeepFlagA', x + 2.06, poleY + 4.45, poleZ, 3.7, 2.05, 0.22, KPAL.royalBlue);
  // Subtle gold heraldic cross-band flush on front (+Z) face of KeepFlagA
  b.boxOn(
    'KeepFlagTrim',
    x + 2.06,
    poleY + 5.22,
    poleZ + 0.17,
    2.6,
    0.42,
    0.1,
    KPAL.goldBright,
    'smoothPlastic',
    { canCollide: false }
  );
  // Tapered pennant tail extending cleanly right AFTER KeepFlagA (x + 3.91 .. x + 5.91)
  b.boxOn(
    'KeepFlagB',
    x + 4.91,
    poleY + 4.75,
    poleZ,
    2.0,
    1.45,
    0.2,
    tier >= 5 ? KPAL.gold : KPAL.royalBlueLight
  );

  // Town Alarm Bell stand east of the Keep (beam seated strictly on top of posts!)
  const bx = x + 15.2;
  const bz = z + 4.2;
  b.boxOn(
    'BellPostL',
    bx - 1.6,
    0.16,
    bz,
    0.65,
    5.44,
    0.65,
    tier >= 4 ? KPAL.stoneDeep : KPAL.oakDark
  );
  b.boxOn(
    'BellPostR',
    bx + 1.6,
    0.16,
    bz,
    0.65,
    5.44,
    0.65,
    tier >= 4 ? KPAL.stoneDeep : KPAL.oakDark
  );
  b.boxOn('BellBeam', bx, 5.6, bz, 4.6, 0.72, 0.82, tier >= 4 ? KPAL.stoneDark : KPAL.oakMid);
  b.boxOn('AlarmBellTop', bx, 4.1, bz, 1.6, 1.5, 1.6, tier >= 4 ? KPAL.gold : KPAL.bellBronze);
  b.boxOn('AlarmBellRim', bx, 3.2, bz, 2.4, 0.9, 2.4, KPAL.steelLight);
}

/** Kitchen ("Cozinha Real") — hollow bakery interior, oven, counter & fork emblem across 5 tiers! */
export function addKitchen(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const fy = baseY + 0.9;
  b.boxOn(
    'KitPad',
    x,
    baseY,
    z,
    15.2 + (tier >= 4 ? 0.8 : 0),
    0.9,
    12.2 + (tier >= 4 ? 0.6 : 0),
    tier >= 3 ? KPAL.stoneDark : KPAL.stoneMid
  );
  b.boxOn('KitFloor', x, fy, z, 11.6, 0.18, 8.6, KPAL.oakLight);

  const wallCol = tier >= 5 ? KPAL.stoneLight : KPAL.plaster;
  b.boxOn('KitWallN', x, fy, z - 4.65, 13.0, 5.8, 0.7, wallCol);
  // E/W walls sit strictly between N and S walls (z - 4.30 to z + 4.30 = 8.60)
  b.boxOn('KitWallW', x - 6.15, fy, z, 0.7, 5.8, 8.6, wallCol);
  b.boxOn('KitWallE', x + 6.15, fy, z, 0.7, 5.8, 8.6, wallCol);
  // Real open window cutout in south-left wall showing the bakery interior through translucent glass!
  b.boxOn('KitWallSL_L', x - 5.9, fy, z + 4.65, 1.2, 5.8, 0.7, wallCol);
  b.boxOn('KitWallSL_R', x - 2.8, fy, z + 4.65, 1.2, 5.8, 0.7, wallCol);
  b.boxOn('KitWallSL_Low', x - 4.35, fy, z + 4.65, 1.9, 2.4, 0.7, wallCol);
  b.boxOn('KitWallSL_Top', x - 4.35, fy + 4.3, z + 4.65, 1.9, 1.5, 0.7, wallCol);
  b.boxOn('KitWallSR', x + 4.35, fy, z + 4.65, 4.3, 5.8, 0.7, wallCol);
  b.boxOn('KitWallSTop', x, fy + 4.4, z + 4.65, 4.4, 1.4, 0.7, wallCol);

  const trimCol = tier >= 4 ? KPAL.stoneDeep : KPAL.oakDark;
  b.boxOn('KitTrimN', x, fy, z - 5.14, 13.4, 1.0, 0.28, trimCol);
  b.boxOn('KitDoorPostL', x - 2.25, fy, z + 5.23, 0.45, 4.5, 0.45, trimCol);
  b.boxOn('KitDoorPostR', x + 2.25, fy, z + 5.23, 0.45, 4.5, 0.45, trimCol);
  if (tier >= 3) {
    // Timber corner pilasters strictly flush outside the front corners
    for (const sx of [-1, 1]) {
      b.boxOn('KitCorner', x + sx * 6.825, fy, z + 5.325, 0.65, 5.8, 0.65, trimCol);
    }
  }
  b.boxOn('KitWinSill', x - 4.35, fy + 2.26, z + 4.68, 2.15, 0.16, 0.88, trimCol, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KitWinMullV', x - 4.35, fy + 2.42, z + 4.66, 0.12, 1.88, 0.14, trimCol, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KitWinMullH', x - 4.35, fy + 3.32, z + 4.66, 1.9, 0.12, 0.14, trimCol, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KitWinGlass', x - 4.35, fy + 2.42, z + 4.65, 1.86, 1.84, 0.06, [0.66, 0.79, 0.88], 'smoothPlastic', {
    canCollide: false,
    transparency: 0.68,
  });

  // Interior stone bread oven + hearth fire
  b.boxOn('KitOven', x + 3.9, fy + 0.18, z - 1.8, 3.0, 3.2, 3.4, KPAL.stoneDark);
  b.boxOn('KitOvenFire', x + 2.35, fy + 0.6, z - 1.8, 0.35, 1.35, 1.6, KPAL.lavaOrange, 'neon', {
    canCollide: false,
  });
  b.boxOn('KitCounter', x - 1.2, fy + 0.18, z - 2.6, 5.2, 1.85, 1.8, KPAL.oakMid);
  b.boxOn('KitBreadA', x - 2.4, fy + 2.03, z - 2.6, 1.1, 0.55, 0.75, KPAL.thatchMid);
  b.boxOn('KitBreadB', x - 0.8, fy + 2.03, z - 2.6, 1.0, 0.5, 0.7, KPAL.thatchBright);
  b.boxOn('KitTable', x - 3.8, fy + 0.18, z + 1.2, 2.6, 1.5, 2.2, KPAL.oakDark);
  b.boxOn('KitTableTop', x - 3.8, fy + 1.68, z + 1.2, 3.1, 0.28, 2.6, KPAL.oakLight);
  // Despensa (pantry shelf unit) + doorway terracotta rug matching Kingshot cutaway reference
  b.boxOn('KitPantry', x - 4.7, fy + 0.18, z - 3.25, 2.2, 3.4, 1.15, KPAL.oakMid);
  b.boxOn('KitPantryJarA', x - 5.15, fy + 2.05, z - 3.15, 0.55, 0.72, 0.55, KPAL.thatchBright, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KitPantryJarB', x - 4.25, fy + 2.05, z - 3.15, 0.55, 0.62, 0.55, KPAL.clayLight, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('KitRug', x, fy + 0.19, z + 3.65, 2.6, 0.08, 1.25, KPAL.clayLight, 'smoothPlastic', {
    canCollide: false,
  });

  // Chimney grows taller & capped with stone at higher tiers
  const chimH = 10.6 + tier * 0.9;
  b.boxOn('KitChimney', x + 5.2, fy, z - 2.6, 2.8, chimH, 2.8, KPAL.stoneDark);
  if (tier >= 2) {
    b.boxOn('KitChimCap', x + 5.2, fy + chimH, z - 2.6, 3.5, 0.7, 3.5, KPAL.stoneDeep);
  }
  b.boxOn(
    'KitSmoke',
    x + 5.2,
    fy + chimH + 1.6,
    z - 2.6,
    1.7,
    1.4,
    1.7,
    KPAL.smoke,
    'smoothPlastic',
    { canCollide: false }
  );

  // Tier 5: glowing entry lantern awning
  if (tier >= 5) {
    b.boxOn('KitAwningRoof', x, fy + 4.9, z + 5.75, 5.8, 0.35, 1.5, KPAL.clayDark);
    for (const sx of [-2.4, 2.4]) {
      b.boxOn('KitLantern', x + sx, fy + 3.8, z + 5.65, 0.55, 0.65, 0.55, [0.82, 0.78, 0.68], 'smoothPlastic', {
        canCollide: false,
        transparency: 0.2,
      });
    }
  }

  // Grounded hearth roof palette progression (straw -> clay -> cedar -> slate -> dark slate/brass)
  const rA =
    tier >= 4
      ? KPAL.clayLight
      : tier === 3
        ? KPAL.shingleLight
        : tier === 2
          ? KPAL.clayLight
          : KPAL.thatchBright;
  const rB =
    tier >= 4
      ? KPAL.clayDark
      : tier === 3
        ? KPAL.shingleDark
        : tier === 2
          ? KPAL.clayDark
          : KPAL.thatchDark;
  const ridge = tier >= 5 ? KPAL.gold : trimCol;
  addPitchedRoof(b, 'KitRoof', x, baseY + 6.7, z, 15.0, 12.4, 4, 1.18, rA, rB, ridge);

  // Hanging wooden bakery signboard mounted cleanly beside the doorway (zero roof clipping!)
  const signX = x + 4.15;
  const signZ = z + 5.0;
  b.boxOn('KitSignBracket', signX, fy + 3.55, signZ + 0.55, 0.28, 0.28, 1.15, KPAL.iron);
  b.boxOn(
    'KitSignChainL',
    signX - 0.55,
    fy + 3.15,
    signZ + 0.88,
    0.14,
    0.45,
    0.14,
    KPAL.iron,
    'smoothPlastic',
    {
      canCollide: false,
    }
  );
  b.boxOn(
    'KitSignChainR',
    signX + 0.55,
    fy + 3.15,
    signZ + 0.88,
    0.14,
    0.45,
    0.14,
    KPAL.iron,
    'smoothPlastic',
    {
      canCollide: false,
    }
  );
  b.boxOn('KitSignBoard', signX, fy + 1.85, signZ + 0.88, 1.75, 1.35, 0.26, KPAL.signWood);
  b.boxOn(
    'KitSignCrest',
    signX,
    fy + 2.2,
    signZ + 1.07,
    0.96,
    0.56,
    0.12,
    KPAL.thatchBright,
    'smoothPlastic',
    {
      canCollide: false,
    }
  );
}

/** Spacious villager shelter ("Abrigo") matching Kingshot cutaway interior scale across 5 neutral tiers! */
export function addCottage(b: PartBuilder, x: number, z: number, level: number, yaw = 0): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const fy = baseY + 0.75;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const local = (lx: number, lz: number): [number, number] => [
    x + lx * c + lz * s,
    z - lx * s + lz * c,
  ];
  const rOpt = { rotation: [0, yaw, 0] as [number, number, number] };

  // Enlarged stepped stone plinth strictly inside all 4 PLOT_FOUNDATIONS (smallest: casa1 15.6 x 12.2)
  b.boxOn(
    'CotPad',
    x,
    baseY,
    z,
    14.8,
    0.75,
    11.4,
    tier >= 3 ? KPAL.stoneDark : KPAL.stoneMid,
    'smoothPlastic',
    rOpt
  );

  // Warm flagstone interior floor (12.08 x 8.68) matching the spacious Kingshot reference
  b.boxOn('CotFloor', x, fy, z, 12.08, 0.16, 8.68, KPAL.stoneLight, 'smoothPlastic', rOpt);
  for (const lz of [-2.85, 0, 2.85]) {
    const [tx, tz] = local(0, lz);
    b.boxOn('CotFloorSeam', tx, fy + 0.165, tz, 11.9, 0.02, 0.09, KPAL.stoneMid, 'smoothPlastic', {
      ...rOpt,
      canCollide: false,
    });
  }
  for (const lx of [-3.9, 0, 3.9]) {
    const [tx, tz] = local(lx, 0);
    b.boxOn('CotFloorSeam', tx, fy + 0.165, tz, 0.09, 0.02, 8.5, KPAL.stoneMid, 'smoothPlastic', {
      ...rOpt,
      canCollide: false,
    });
  }

  // Thick framed plaster walls (outer 13.4 x 10.0, height 5.0)
  const wallCol = tier >= 4 ? KPAL.stoneLight : KPAL.plaster;
  const wallH = 5.0;
  let [wx, wz] = local(0, -4.67);
  b.boxOn('CotWallN', wx, fy, wz, 13.4, wallH, 0.66, wallCol, 'smoothPlastic', rOpt);

  // West & East walls sit strictly between North & South walls (-4.34 .. +4.34 = 8.68)
  [wx, wz] = local(-6.37, 0);
  b.boxOn('CotWallW', wx, fy, wz, 0.66, wallH, 8.68, wallCol, 'smoothPlastic', rOpt);

  // East wall split around a framed side window opening (z: -1.1 .. +1.1)
  [wx, wz] = local(6.37, -2.72);
  b.boxOn('CotWallE_N', wx, fy, wz, 0.66, wallH, 3.24, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(6.37, 2.72);
  b.boxOn('CotWallE_S', wx, fy, wz, 0.66, wallH, 3.24, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(6.37, 0);
  b.boxOn('CotWallE_Low', wx, fy, wz, 0.66, 1.9, 2.2, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(6.37, 0);
  b.boxOn('CotWallE_Top', wx, fy + 3.65, wz, 0.66, 1.35, 2.2, wallCol, 'smoothPlastic', rOpt);

  // South front wall with wide central doorway (opening x: -1.85 .. +1.85) + left front window
  [wx, wz] = local(-5.82, 4.67);
  b.boxOn('CotWallSL_L', wx, fy, wz, 1.76, wallH, 0.66, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(-2.5, 4.67);
  b.boxOn('CotWallSL_R', wx, fy, wz, 1.3, wallH, 0.66, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(-4.05, 4.67);
  b.boxOn('CotWallSL_Low', wx, fy, wz, 1.8, 1.9, 0.66, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(-4.05, 4.67);
  b.boxOn('CotWallSL_Top', wx, fy + 3.65, wz, 1.8, 1.35, 0.66, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(4.28, 4.67);
  b.boxOn('CotWallSR', wx, fy, wz, 4.84, wallH, 0.66, wallCol, 'smoothPlastic', rOpt);
  [wx, wz] = local(0, 4.67);
  b.boxOn('CotWallSTop', wx, fy + 3.7, wz, 3.7, 1.3, 0.66, wallCol, 'smoothPlastic', rOpt);

  // 4 chunky wooden corner posts framing the cutaway silhouette (Kingshot style)
  for (const [px, pz] of [
    [-6.37, -4.67],
    [6.37, -4.67],
    [-6.37, 4.67],
    [6.37, 4.67],
  ]) {
    [wx, wz] = local(px, pz);
    b.boxOn('CotCornerPost', wx, fy, wz, 0.92, wallH + 0.25, 0.92, KPAL.oakDark, 'smoothPlastic', rOpt);
  }
  // Timber door frame jambs + terracotta welcome rug + exterior stepping stones
  for (const dx of [-1.95, 1.95]) {
    [wx, wz] = local(dx, 4.67);
    b.boxOn('CotDoorJamb', wx, fy, wz, 0.36, 3.85, 0.88, KPAL.oakDark, 'smoothPlastic', rOpt);
  }
  [wx, wz] = local(0, 3.55);
  b.boxOn('CotRug', wx, fy + 0.17, wz, 2.8, 0.08, 1.35, KPAL.clayLight, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  for (const [sx, sz, sw, sd] of [
    [-0.9, 5.45, 1.15, 0.55],
    [0.85, 5.55, 1.05, 0.55],
  ]) {
    [wx, wz] = local(sx, sz);
    b.boxOn('CotStepStone', wx, baseY + 0.68, wz, sw, 0.12, sd, KPAL.stoneLight, 'smoothPlastic', {
      ...rOpt,
      canCollide: false,
    });
  }

  // Front-left window sill, mullions & glass
  [wx, wz] = local(-4.05, 4.69);
  b.boxOn('CotWinSill', wx, fy + 1.82, wz, 1.96, 0.14, 0.86, KPAL.oakDark, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(-4.05, 4.67);
  b.boxOn('CotWinMullV', wx, fy + 1.96, wz, 0.12, 1.7, 0.14, KPAL.oakDark, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(-4.05, 4.67);
  b.boxOn('CotWinGlass', wx, fy + 1.96, wz, 1.72, 1.66, 0.06, [0.66, 0.79, 0.88], 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
    transparency: 0.65,
  });
  // East wall window sill, mullions & glass
  [wx, wz] = local(6.39, 0);
  b.boxOn('CotWinESill', wx, fy + 1.82, wz, 0.86, 0.14, 2.36, KPAL.oakDark, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(6.37, 0);
  b.boxOn('CotWinEMull', wx, fy + 1.96, wz, 0.14, 1.7, 0.12, KPAL.oakDark, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(6.37, 0);
  b.boxOn('CotWinEGlass', wx, fy + 1.96, wz, 0.06, 1.66, 2.1, [0.66, 0.79, 0.88], 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
    transparency: 0.65,
  });

  // ── STATION 1: Beliche (double bunk bed w/ pillows & ladder) — back-left corner ──
  [wx, wz] = local(-4.15, -2.1);
  b.boxOn('CotBedFrame', wx, fy + 0.16, wz, 2.9, 0.82, 3.6, KPAL.oakDark, 'smoothPlastic', rOpt);
  [wx, wz] = local(-4.15, -1.72);
  b.boxOn('CotBedBlanket', wx, fy + 0.98, wz, 2.55, 0.36, 2.5, KPAL.royalBlue, 'smoothPlastic', rOpt);
  [wx, wz] = local(-4.15, -3.35);
  b.boxOn('CotPillowLow', wx, fy + 0.98, wz, 1.75, 0.28, 0.72, KPAL.plaster, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(-4.15, -2.1);
  b.boxOn('CotBunkTop', wx, fy + 2.38, wz, 2.9, 0.4, 3.6, KPAL.oakMid, 'smoothPlastic', rOpt);
  [wx, wz] = local(-4.15, -1.72);
  b.boxOn('CotBunkBlanket', wx, fy + 2.78, wz, 2.5, 0.34, 2.45, KPAL.royalBlueLight, 'smoothPlastic', rOpt);
  [wx, wz] = local(-4.15, -3.35);
  b.boxOn('CotPillowTop', wx, fy + 2.78, wz, 1.75, 0.28, 0.72, KPAL.plaster, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  for (const [px, pz] of [
    [-5.45, -3.75],
    [-2.85, -3.75],
    [-5.45, -0.45],
    [-2.85, -0.45],
  ]) {
    [wx, wz] = local(px, pz);
    b.boxOn('CotBunkPost', wx, fy + 0.16, wz, 0.28, 3.25, 0.28, KPAL.oakDark, 'smoothPlastic', rOpt);
  }
  // Side bunk ladder rails
  for (const lz of [-1.25, -0.65]) {
    [wx, wz] = local(-2.62, lz);
    b.boxOn('CotBunkLadder', wx, fy + 0.16, wz, 0.14, 2.75, 0.14, KPAL.oakLight, 'smoothPlastic', {
      ...rOpt,
      canCollide: false,
    });
  }

  // ── STATION 2: Mesa Comunitária (long dining/gathering table + 4 wooden stools) — center ──
  [wx, wz] = local(0.0, 0.65);
  b.boxOn('CotTable', wx, fy + 0.16, wz, 4.0, 1.38, 1.55, KPAL.oakDark, 'smoothPlastic', rOpt);
  [wx, wz] = local(0.0, 0.65);
  b.boxOn('CotTableTop', wx, fy + 1.54, wz, 4.5, 0.24, 1.95, KPAL.oakLight, 'smoothPlastic', rOpt);
  [wx, wz] = local(-0.8, 0.65);
  b.boxOn('CotTablePlate', wx, fy + 1.78, wz, 0.68, 0.1, 0.68, KPAL.plaster, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  for (const [sx, sz] of [
    [-1.15, -0.95],
    [1.15, -0.95],
    [-1.15, 2.25],
    [1.15, 2.25],
  ]) {
    [wx, wz] = local(sx, sz);
    b.boxOn('CotStool', wx, fy + 0.16, wz, 0.72, 0.88, 0.72, KPAL.oakMid, 'smoothPlastic', rOpt);
  }

  // ── STATION 3: Suporte de exposição (tall shelving unit + jars & produce, hidden until built) ──
  [wx, wz] = local(0.35, -3.55);
  b.boxOn('CotDisplayStand', wx, fy + 0.16, wz, 3.2, 3.45, 1.05, KPAL.oakMid, 'smoothPlastic', rOpt);
  [wx, wz] = local(0.35, -3.45);
  b.boxOn('CotShelfBarA', wx, fy + 1.35, wz, 3.35, 0.18, 1.15, KPAL.oakLight, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(0.35, -3.45);
  b.boxOn('CotShelfBarB', wx, fy + 2.65, wz, 3.35, 0.18, 1.15, KPAL.oakLight, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(-0.55, -3.35);
  b.boxOn('CotDisplayBowl', wx, fy + 1.53, wz, 0.85, 0.55, 0.75, KPAL.plaster, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(0.55, -3.35);
  b.boxOn('CotDisplayJarA', wx, fy + 2.83, wz, 0.62, 0.72, 0.62, [0.42, 0.68, 0.79], 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(1.35, -3.35);
  b.boxOn('CotDisplayJarB', wx, fy + 2.83, wz, 0.58, 0.62, 0.58, KPAL.clayLight, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });

  // ── STATION 4: Baú & Despensa (chest + water bucket + broom, hidden until built) ──
  [wx, wz] = local(4.45, -3.0);
  b.boxOn('CotChest', wx, fy + 0.16, wz, 2.2, 1.35, 1.45, KPAL.oakDark, 'smoothPlastic', rOpt);
  [wx, wz] = local(4.45, -3.0);
  b.boxOn('CotChestLid', wx, fy + 1.51, wz, 2.32, 0.28, 1.56, KPAL.oakMid, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(4.45, -2.23);
  b.boxOn('CotChestLatch', wx, fy + 1.15, wz, 0.36, 0.36, 0.14, KPAL.gold, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(4.65, -1.15);
  b.boxOn('CotBucket', wx, fy + 0.16, wz, 0.85, 0.82, 0.85, KPAL.oakMid, 'smoothPlastic', rOpt);
  [wx, wz] = local(4.65, -1.15);
  b.boxOn('CotBucketWater', wx, fy + 0.92, wz, 0.68, 0.08, 0.68, [0.35, 0.66, 0.92], 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(5.55, -1.85);
  b.boxOn('CotBroomHandle', wx, fy + 0.65, wz, 0.12, 2.85, 0.12, KPAL.oakLight, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });
  [wx, wz] = local(5.55, -1.85);
  b.boxOn('CotBroomBristle', wx, fy + 0.16, wz, 0.42, 0.55, 0.28, KPAL.thatchMid, 'smoothPlastic', {
    ...rOpt,
    canCollide: false,
  });

  if (tier >= 5) {
    [wx, wz] = local(0, 5.45);
    b.boxOn('CotStep', wx, baseY, wz, 4.2, 0.55, 1.3, KPAL.stoneLight, 'smoothPlastic', rOpt);
  }

  // Chimney outside back-left roof slope (hidden cleanly during cutaway!)
  [wx, wz] = local(-5.05, -2.85);
  b.boxOn(
    'CotChim',
    wx,
    baseY + 5.0,
    wz,
    2.1,
    5.4 + (tier >= 4 ? 1.2 : 0),
    2.1,
    KPAL.stoneDark,
    'smoothPlastic',
    rOpt
  );
  if (tier >= 4) {
    b.boxOn('CotChimCap', wx, baseY + 11.6, wz, 2.6, 0.55, 2.6, KPAL.stoneDeep, 'smoothPlastic', rOpt);
  }

  // Casas sempre em palha, barro ou madeira: o azul-petróleo fica para o castelo e o comando
  const rA = tier >= 4 ? KPAL.clayLight : tier >= 2 ? KPAL.shingleLight : KPAL.thatchBright;
  const rB = tier >= 4 ? KPAL.clayMid : tier >= 2 ? KPAL.shingleDark : KPAL.thatchDark;
  const ridge = tier >= 5 ? KPAL.gold : KPAL.oakDark;
  addPitchedRoof(b, 'CotRoof', x, baseY + 5.75, z, 14.6, 11.2, 4, 1.08, rA, rB, ridge, yaw);
}

/** Windmill ("Moinho de Trigo") + muted ochre wheat beds across 5 tiers! */
export function addWindmill(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  b.boxOn('MillPad', x, baseY, z, 11.2, 0.9, 11.2, tier >= 3 ? KPAL.stoneDark : KPAL.stoneMid);
  const baseH = 6.2 + (tier >= 4 ? 1.2 : 0);
  const topH = 5.6 + (tier >= 5 ? 1.2 : 0);
  b.boxOn(
    'MillBase',
    x,
    baseY + 0.9,
    z,
    8.8,
    baseH,
    8.8,
    tier >= 3 ? KPAL.stoneLight : KPAL.plaster
  );
  b.boxOn(
    'MillTop',
    x,
    baseY + 0.9 + baseH,
    z,
    7.6,
    topH,
    7.6,
    tier >= 4 ? KPAL.stoneMid : KPAL.oakLight
  );

  if (tier >= 3) {
    for (const sx of [-1, 1]) {
      b.boxOn('MillButt', x + sx * 4.8, baseY + 0.9, z, 0.8, baseH * 0.72, 2.2, KPAL.stoneDark);
    }
  }

  const rA = tier >= 4 ? KPAL.citadelRoofLight : tier >= 2 ? KPAL.shingleLight : KPAL.thatchBright;
  const rB = tier >= 4 ? KPAL.citadelRoofMid : tier >= 2 ? KPAL.shingleDark : KPAL.thatchDark;
  const roofY = baseY + 0.9 + baseH + topH;
  addPitchedRoof(
    b,
    'MillRoof',
    x,
    roofY,
    z,
    9.2,
    9.2,
    3,
    1.1,
    rA,
    rB,
    tier >= 5 ? KPAL.gold : KPAL.oakDark
  );
  if (tier >= 5) {
    b.boxOn('MillVane', x, roofY + 4.02, z, 0.45, 2.2, 0.45, KPAL.goldBright);
  }

  // 4-blade wooden windmill sails facing South (strictly clear of MillTop & hub!)
  const sx = x;
  const sy = baseY + 0.9 + baseH + topH * 0.62;
  const sz = z + 4.25;
  b.box('MillHub', sx, sy, sz, 1.5, 1.5, 0.9, tier >= 3 ? KPAL.iron : KPAL.oakDark);
  for (const ang of [0.35, 0.35 + Math.PI / 2, 0.35 + Math.PI, 0.35 + (Math.PI * 3) / 2]) {
    const lx = Math.cos(ang) * 4.5;
    const ly = Math.sin(ang) * 4.5;
    b.box(
      'MillSailArm',
      sx + lx * 0.55,
      sy + ly * 0.55,
      sz + 0.65,
      0.45,
      5.2,
      0.32,
      KPAL.oakMid,
      'smoothPlastic',
      {
        rotation: [0, 0, ang - Math.PI / 2],
        canCollide: false,
      }
    );
    b.box(
      'MillSailCloth',
      sx + lx * 0.72,
      sy + ly * 0.72,
      sz + 0.94,
      1.9,
      4.4,
      0.2,
      KPAL.canvasCream,
      'smoothPlastic',
      {
        rotation: [0, 0, ang - Math.PI / 2],
        canCollide: false,
      }
    );
  }

  // === 5-TIER MEGA FARM EXPANSION (zero overlap with MillPad/MillBase/silos or foundation!) ===
  // Tier 1+: compact West wheat bed (2 rows at T1, 3 rows at T2+)
  const westRows = tier >= 2 ? 3 : 2;
  for (let row = 0; row < westRows; row++) {
    const gz = z - 2.6 + row * 2.7;
    b.boxOn('WheatSoil', x - 8.2, baseY, gz, 4.4, 0.32, 2.0, KPAL.soilFarm);
    for (let col = 0; col < 3; col++) {
      b.boxOn(
        'WheatStalk',
        x - 9.5 + col * 1.3,
        baseY + 0.32,
        gz,
        1.05,
        1.05 + tier * 0.14,
        1.35,
        (row + col) % 2 === 0 ? KPAL.thatchBright : KPAL.wheatLight
      );
    }
  }

  // Tier 2+: golden hay bales resting cleanly east of MillPad
  if (tier >= 2) {
    b.boxOn('MillHayA', x + 7.2, baseY, z + 3.4, 1.8, 1.3, 1.3, KPAL.wheatLight);
    b.boxOn('MillHayB', x + 7.2, baseY + 1.3, z + 3.4, 1.5, 1.1, 1.1, KPAL.thatchBright);
  }

  // Tier 3+: Rear wheat terrace & stone-timber grain silo cleanly clear behind MillPad
  if (tier >= 3) {
    for (let row = 0; row < 2; row++) {
      const gz = z - 7.0 - row * 2.5;
      b.boxOn('WheatSoilN', x, baseY, gz, 9.6, 0.32, 1.8, KPAL.soilFarm);
      for (let col = 0; col < 5; col++) {
        b.boxOn(
          'WheatStalkN',
          x - 3.6 + col * 1.8,
          baseY + 0.32,
          gz,
          1.35,
          1.45,
          1.25,
          (row + col) % 2 === 0 ? KPAL.thatchBright : KPAL.thatchMid
        );
      }
    }
    b.boxOn('MillSiloBase', x + 7.8, baseY, z - 8.2, 3.4, 6.2, 3.4, KPAL.stoneMid);
    b.boxOn('MillSiloRoof', x + 7.8, baseY + 6.2, z - 8.2, 4.0, 1.5, 4.0, KPAL.shingleDark);
  }

  // Tier 4+: East wheat patch, grain sacks & low wooden farm fence framing the yard
  if (tier >= 4) {
    for (let row = 0; row < 2; row++) {
      const gz = z - 2.6 + row * 2.7;
      b.boxOn('WheatSoilE', x + 8.2, baseY, gz, 4.4, 0.32, 2.0, KPAL.soilFarm);
      for (let col = 0; col < 3; col++) {
        b.boxOn(
          'WheatStalkE',
          x + 6.9 + col * 1.3,
          baseY + 0.32,
          gz,
          1.05,
          1.55,
          1.35,
          (row + col) % 2 === 0 ? KPAL.wheatLight : KPAL.thatchBright
        );
      }
    }
    b.boxOn('MillSackA', x - 7.2, baseY, z + 5.0, 1.4, 1.45, 1.4, KPAL.canvasCream);
    b.boxOn('MillSackB', x - 9.0, baseY, z + 5.0, 1.2, 1.2, 1.2, KPAL.ropeTan);
    b.boxOn('MillFenceW', x - 10.7, baseY, z - 5.2, 0.32, 1.45, 15.6, KPAL.oakMid);
    b.boxOn('MillFenceE', x + 10.7, baseY, z - 5.2, 0.32, 1.45, 15.6, KPAL.oakMid);
  }

  // Tier 5: Mega Fazenda Real — second tall grain silo, deeper golden field & warm yard lantern
  if (tier >= 5) {
    b.boxOn('MillSilo2Base', x - 7.8, baseY, z - 8.2, 3.4, 7.2, 3.4, KPAL.stoneLight);
    b.boxOn('MillSilo2Roof', x - 7.8, baseY + 7.2, z - 8.2, 4.0, 1.7, 4.0, KPAL.citadelRoofMid);
    b.boxOn('MillSilo2Cap', x - 7.8, baseY + 8.9, z - 8.2, 1.1, 1.4, 1.1, KPAL.goldBright);
    b.boxOn('MillSoilMega', x, baseY, z - 12.0, 18.6, 0.32, 1.9, KPAL.soilFarm);
    for (let col = 0; col < 10; col++) {
      b.boxOn(
        'WheatMega',
        x - 8.1 + col * 1.8,
        baseY + 0.32,
        z - 12.0,
        1.4,
        1.75,
        1.4,
        col % 2 === 0 ? KPAL.wheatLight : KPAL.thatchBright
      );
    }
    b.boxOn('MillFenceN', x, baseY, z - 13.35, 21.7, 1.45, 0.32, KPAL.oakDark);
    b.boxOn('MillLampPost', x - 4.4, baseY, z + 6.4, 0.42, 4.2, 0.42, KPAL.iron);
    b.boxOn('MillLampGlow', x - 4.4, baseY + 4.2, z + 6.4, 0.72, 0.72, 0.72, [0.82, 0.78, 0.68], 'smoothPlastic', {
      canCollide: false,
      transparency: 0.2,
    });
  }
}

/** Northern Great Hall ("Salão Real") — hollow feast hall across 5 tiers! */
export function addGreatHall(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const fy = baseY + 1.1;
  b.boxOn('HallPad', x, baseY, z, 22.8, 1.1, 15.6, tier >= 3 ? KPAL.stoneDark : KPAL.stoneMid);
  b.boxOn('HallFloor', x, fy, z, 18.0, 0.2, 11.0, KPAL.oakLight);
  b.boxOn('HallCarpet', x, fy + 0.2, z + 0.4, 4.4, 0.1, 10.2, KPAL.royalBlue, 'smoothPlastic', {
    canCollide: false,
  });

  const wallCol = tier >= 4 ? KPAL.stoneLight : KPAL.plaster;
  b.boxOn('HallWallN', x, fy, z - 5.9, 19.6, 6.4, 0.8, wallCol);
  // E/W walls sit strictly between N and S walls (-5.50 .. +5.50 = 11.00)
  b.boxOn('HallWallW', x - 9.4, fy, z, 0.8, 6.4, 11.0, wallCol);
  b.boxOn('HallWallE', x + 9.4, fy, z, 0.8, 6.4, 11.0, wallCol);
  b.boxOn('HallWallSL', x - 6.3, fy, z + 5.9, 7.0, 6.4, 0.8, wallCol);
  b.boxOn('HallWallSR', x + 6.3, fy, z + 5.9, 7.0, 6.4, 0.8, wallCol);
  b.boxOn('HallWallSTop', x, fy + 4.8, z + 5.9, 5.6, 1.6, 0.8, wallCol);

  for (const side of [-1, 1]) {
    b.boxOn('HallTable', x + side * 5.2, fy + 0.2, z - 0.2, 3.0, 1.7, 6.4, KPAL.oakDark);
    b.boxOn('HallTableTop', x + side * 5.2, fy + 1.9, z - 0.2, 3.4, 0.3, 6.8, KPAL.oakLight);
  }
  b.boxOn('HallChair', x, fy + 0.3, z - 4.3, 2.6, 2.6, 1.6, KPAL.gold);

  for (const bx of [-5.2, 5.2]) {
    b.boxOn('HallBanner', x + bx, fy + 1.1, z + 6.45, 2.1, 4.2, 0.25, KPAL.royalBlue);
    if (tier >= 3) {
      b.boxOn('HallPillar', x + bx * 1.45, fy, z + 6.86, 1.1, 6.4, 1.1, KPAL.stoneLight);
    }
    if (tier >= 5) {
      b.boxOn('HallBrazier', x + bx * 0.72, fy, z + 7.2, 1.2, 2.2, 1.2, KPAL.stoneDeep);
      b.boxOn(
        'HallGlow',
        x + bx * 0.72,
        fy + 2.2,
        z + 7.2,
        0.85,
        0.95,
        0.85,
        KPAL.flameCore,
        'neon',
        { canCollide: false }
      );
    }
  }

  const rA = tier >= 4 ? KPAL.citadelRoofMid : tier >= 2 ? KPAL.shingleLight : KPAL.thatchBright;
  const rB = tier >= 4 ? KPAL.citadelRoofDark : tier >= 2 ? KPAL.shingleDark : KPAL.thatchDark;
  addPitchedRoof(
    b,
    'HallRoof',
    x,
    baseY + 7.5,
    z,
    22.2,
    15.0,
    5,
    1.18,
    rA,
    rB,
    tier >= 3 ? KPAL.gold : KPAL.oakDark
  );
  for (const ex of [-10.2, 10.2]) {
    b.boxOn(
      'HallFinial',
      x + ex,
      baseY + 13.4,
      z,
      0.7,
      tier >= 4 ? 3.0 : 2.2,
      0.7,
      KPAL.goldBright
    );
  }
}

/** Forest Sawmill ("Serraria da Floresta") — expanding timber mill & lumberyard across 5 tiers! */
export function addSawmill(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  b.boxOn('SawPad', x, baseY, z, 14.8, 1.0, 11.4, tier >= 3 ? KPAL.stoneDark : KPAL.stoneMid);
  b.boxOn('SawBody', x, baseY + 1.0, z, 13.6, 6.0, 10.2, KPAL.plasterShade);
  const rA = tier >= 4 ? KPAL.citadelRoofLight : tier >= 2 ? KPAL.shingleLight : KPAL.thatchBright;
  const rB = tier >= 4 ? KPAL.citadelRoofDark : tier >= 2 ? KPAL.shingleDark : KPAL.thatchDark;
  addPitchedRoof(
    b,
    'SawRoof',
    x,
    baseY + 7.0,
    z,
    16.2,
    12.6,
    4,
    1.1,
    rA,
    rB,
    tier >= 5 ? KPAL.gold : KPAL.oakDark
  );

  // Front entrance (+Z) flush to SawBody (+5.10) with zero clipping or Z-fighting
  b.boxOn('SawStep', x, baseY + 0.02, z + 6.5, 3.6, 0.36, 1.3, KPAL.stoneMid);
  b.boxOn('SawDoorFrame', x, baseY + 1.0, z + 5.26, 3.1, 4.1, 0.3, KPAL.oakDark);
  b.boxOn('SawDoor', x, baseY + 1.0, z + 5.49, 2.3, 3.55, 0.14, KPAL.trunkDark);
  b.boxOn('SawAwning', x, baseY + 5.1, z + 5.75, 3.9, 0.38, 1.2, KPAL.oakMid);
  b.boxOn('SawWinFrame', x + 4.0, baseY + 2.6, z + 5.25, 2.4, 2.1, 0.28, KPAL.oakDark);
  b.boxOn('SawWinBack', x + 4.0, baseY + 2.88, z + 5.42, 1.8, 1.5, 0.06, [0.2, 0.17, 0.14], 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('SawWinGlass', x + 4.0, baseY + 2.88, z + 5.475, 1.76, 1.46, 0.05, [0.64, 0.77, 0.87], 'smoothPlastic', {
    canCollide: false,
    transparency: 0.56,
  });
  b.boxOn('SawWinMull', x + 4.0, baseY + 2.88, z + 5.53, 0.1, 1.48, 0.06, KPAL.oakDark, 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('SawWinFrameW', x - 4.0, baseY + 2.6, z + 5.25, 2.4, 2.1, 0.28, KPAL.oakDark);
  b.boxOn('SawWinBackW', x - 4.0, baseY + 2.88, z + 5.42, 1.8, 1.5, 0.06, [0.2, 0.17, 0.14], 'smoothPlastic', {
    canCollide: false,
  });
  b.boxOn('SawWinGlassW', x - 4.0, baseY + 2.88, z + 5.475, 1.76, 1.46, 0.05, [0.64, 0.77, 0.87], 'smoothPlastic', {
    canCollide: false,
    transparency: 0.56,
  });
  b.boxOn('SawWinMullW', x - 4.0, baseY + 2.88, z + 5.53, 0.1, 1.48, 0.06, KPAL.oakDark, 'smoothPlastic', {
    canCollide: false,
  });

  // === 5-TIER MEGA LUMBERYARD EXPANSION (zero overlap with SawPad/SawBody/SawRoof!) ===
  // Tier 1+: west stacked log pile cleanly outside SawPad (-7.4)
  const stackCount = tier >= 4 ? 4 : tier >= 2 ? 3 : 2;
  for (let i = 0; i < stackCount; i++) {
    b.boxOn('LogStackA', x - 9.4, baseY + i * 1.12, z + 1.8, 3.2, 1.02, 1.2, KPAL.trunkMid);
    if (tier >= 2) {
      b.boxOn('LogStackB', x - 9.4, baseY + i * 1.12, z + 3.2, 3.2, 1.02, 1.2, KPAL.trunkLight);
    }
  }

  // Tier 2+: East cut plank stack cleanly outside SawPad (+7.4)
  if (tier >= 2) {
    for (let i = 0; i < Math.min(4, tier); i++) {
      b.boxOn('SawPlanks', x + 9.4, baseY + i * 0.65, z + 2.4, 3.2, 0.5, 2.8, KPAL.oakLight);
    }
  }

  // Tier 3+: Rear covered timber-cutting deck & clear-mounted sawing bench (zero blade clipping!)
  if (tier >= 3) {
    b.boxOn('SawYardDeck', x, baseY, z - 9.0, 18.0, 0.72, 6.2, KPAL.stoneMid);
    b.boxOn('SawLumberRack', x - 4.8, baseY + 0.72, z - 8.6, 6.4, 2.4, 3.0, KPAL.trunkMid);
    b.boxOn('SawLumberTop', x - 4.8, baseY + 3.12, z - 8.6, 5.8, 1.2, 2.4, KPAL.trunkLight);
    b.boxOn('SawBench', x + 4.4, baseY + 0.72, z - 7.8, 4.8, 1.8, 2.4, KPAL.oakDark);
    b.boxOn('SawBenchTop', x + 4.4, baseY + 2.52, z - 7.8, 5.2, 0.3, 2.8, KPAL.oakMid);
    b.boxOn('SawBenchLog', x + 3.2, baseY + 2.82, z - 7.8, 2.4, 1.05, 1.2, KPAL.trunkLight);
    b.boxOn('SawBlade', x + 4.85, baseY + 2.82, z - 7.8, 0.18, 1.65, 1.65, KPAL.steel);
  }

  // Tier 4+: Rear shed awning & timber stack clear behind the saw bench
  if (tier >= 4) {
    b.boxOn('SawShedPostW', x - 8.4, baseY + 0.72, z - 11.4, 0.8, 5.2, 0.8, KPAL.oakDark);
    b.boxOn('SawShedPostE', x + 8.4, baseY + 0.72, z - 11.4, 0.8, 5.2, 0.8, KPAL.oakDark);
    b.boxOn('SawShedRoof', x, baseY + 5.92, z - 9.2, 18.4, 0.8, 5.2, rB);
    b.boxOn('SawBigLogsE', x + 4.4, baseY + 0.72, z - 10.9, 5.4, 1.2, 1.3, KPAL.trunkDark);
    b.boxOn('SawBigLogsE2', x + 4.4, baseY + 1.92, z - 10.9, 4.6, 1.1, 1.2, KPAL.trunkMid);
  }

  // Tier 5: Mega Serraria — side gantry crane clear of all roofs, rear stack & front lantern
  if (tier >= 5) {
    b.boxOn('SawCranePost', x - 10.0, baseY, z - 8.6, 0.95, 10.2, 0.95, KPAL.iron);
    b.boxOn('SawCraneArm', x - 6.72, 9.5, z - 8.6, 5.6, 0.78, 0.78, KPAL.steel);
    b.boxOn('SawCraneHook', x - 4.4, 7.3, z - 8.6, 0.35, 2.2, 0.35, KPAL.gold);
    b.boxOn('SawMegaStack', x, baseY, z - 13.5, 8.6, 2.4, 2.0, KPAL.oakLight);
    b.boxOn('SawLampPost', x + 6.8, baseY, z + 6.8, 0.42, 4.2, 0.42, KPAL.iron);
    b.boxOn('SawLampGlow', x + 6.8, baseY + 4.2, z + 6.8, 0.72, 0.72, 0.72, [0.82, 0.78, 0.68], 'smoothPlastic', {
      canCollide: false,
      transparency: 0.2,
    });
  }
}

/** Royal Foundry ("Fundição Real") — expanding anvil forge & twin blast furnaces across 5 tiers! */
export function addSmelter(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const fy = baseY + 1.1;
  b.boxOn('SmeltPad', x, baseY, z, 18.2, 1.1, 14.8, KPAL.stoneDark);
  b.boxOn('SmeltWallW', x - 7.0, fy, z, 0.8, 5.8, 10.2, KPAL.stoneLight);
  b.boxOn('SmeltWallN', x - 2.4, fy, z - 4.7, 8.4, 5.8, 0.8, KPAL.stoneLight);
  b.boxOn('SmeltPostE', x + 0.6, fy, z + 4.4, 0.9, 5.8, 0.9, KPAL.iron);

  b.boxOn('SmeltAnvilBase', x - 3.2, fy, z + 0.6, 1.8, 1.5, 1.8, KPAL.oakDark);
  b.boxOn('SmeltAnvilTop', x - 3.2, fy + 1.5, z + 0.6, 2.6, 1.1, 1.4, KPAL.iron);
  b.boxOn('SmeltTrough', x - 0.8, fy, z - 1.8, 2.8, 1.1, 1.6, KPAL.oakDark);
  b.boxOn(
    'SmeltWater',
    x - 0.8,
    fy + 1.1,
    z - 1.8,
    2.2,
    0.16,
    1.1,
    KPAL.waterMid,
    'smoothPlastic',
    { canCollide: false }
  );

  const chimH = 10.8 + tier * 1.15;
  b.boxOn(
    'SmeltChimney',
    x + 4.4,
    fy,
    z - 1.6,
    5.2,
    chimH,
    5.2,
    tier >= 3 ? KPAL.iron : KPAL.stoneDeep
  );
  b.boxOn('SmeltCap', x + 4.4, fy + chimH, z - 1.6, 6.0, 1.1, 6.0, KPAL.stoneDeep);
  b.boxOn(
    'SmeltSmoke1',
    x + 4.4,
    fy + chimH + 2.2,
    z - 1.6,
    2.6,
    1.9,
    2.6,
    KPAL.smoke,
    'smoothPlastic',
    { canCollide: false }
  );

  // === 5-TIER MEGA FOUNDRY EXPANSION (zero overlap between walls, roof, chimneys & lava!) ===
  // Tier 2+: ore heap cleanly outside the west edge of SmeltPad
  if (tier >= 2) {
    b.boxOn('SmeltOrePile', x - 10.6, baseY, z + 3.0, 2.6, 1.8, 2.8, KPAL.rockDark);
    b.boxOn('SmeltOreGlow', x - 10.6, baseY + 1.8, z + 3.0, 1.4, 0.85, 1.4, KPAL.iron);
  }

  // Tier 3+: Rear furnace terrace & second basalt blast furnace
  if (tier >= 3) {
    b.boxOn('SmeltYardN', x, baseY, z - 10.7, 18.6, 0.9, 6.0, KPAL.stoneDeep);
    b.boxOn('SmeltFurnace2', x - 5.2, baseY + 0.9, z - 10.6, 4.6, 8.8, 4.6, KPAL.stoneMid);
    b.boxOn('SmeltFurnace2Cap', x - 5.2, baseY + 9.7, z - 10.6, 5.2, 1.0, 5.2, KPAL.iron);
    b.boxOn(
      'SmeltFurnace2Glow',
      x - 5.2,
      baseY + 2.0,
      z - 8.12,
      2.6,
      1.8,
      0.34,
      KPAL.lavaOrange,
      'neon',
      { canCollide: false }
    );
  }

  // Tier 4+: Twin industrial smokestack, ore cart & steel ingot rack
  if (tier >= 4) {
    b.boxOn('SmeltChimney2', x + 5.2, baseY + 0.9, z - 10.6, 4.6, 12.6, 4.6, KPAL.iron);
    b.boxOn('SmeltChimney2Cap', x + 5.2, baseY + 13.5, z - 10.6, 5.2, 1.0, 5.2, KPAL.stoneDeep);
    b.boxOn('SmeltIngotRack', x - 5.2, fy, z + 3.4, 2.8, 0.9, 1.6, KPAL.steel);
    b.boxOn('SmeltOreCart', x, baseY + 0.9, z - 10.2, 2.8, 1.8, 3.2, KPAL.oakDark);
    b.boxOn('SmeltOreCartLoad', x, baseY + 2.7, z - 10.2, 2.2, 0.9, 2.6, KPAL.iron);
  }

  // Tier 5: Mega Fundição Real — gantry spanning between twin stacks, brass ingots & rear slag channel
  if (tier >= 5) {
    b.boxOn('SmeltGantryBeam', x, baseY + 8.6, z - 10.6, 5.8, 0.85, 0.85, KPAL.steel);
    b.boxOn('SmeltIngots', x - 5.2, fy + 0.9, z + 3.4, 2.4, 1.0, 1.3, KPAL.goldBright);
    b.boxOn('SmeltLavaPool', x, 0.08, z - 15.1, 6.4, 0.45, 2.2, KPAL.lavaOrange, 'neon', {
      canCollide: false,
    });
    b.boxOn(
      'SmeltSmoke2',
      x + 5.2,
      baseY + 15.6,
      z - 10.6,
      2.4,
      1.7,
      2.4,
      KPAL.smoke,
      'smoothPlastic',
      {
        canCollide: false,
      }
    );
  }

  // Tiered molten channel (zero interpenetration!)
  b.boxOn('SmeltRim', x + 4.2, fy, z + 4.2, 4.4, 0.35, 5.6, KPAL.stoneDeep);
  b.boxOn('SmeltLava', x + 4.2, fy + 0.35, z + 4.2, 3.6, 0.28, 4.8, KPAL.lavaOrange, 'neon', {
    canCollide: false,
  });
  b.boxOn('SmeltLavaCore', x + 4.2, fy + 0.63, z + 4.2, 1.8, 0.14, 3.8, KPAL.lavaGold, 'neon', {
    canCollide: false,
  });
  b.boxOn(
    'SmeltRoof',
    x - 3.2,
    baseY + 6.9,
    z,
    8.4,
    0.95,
    10.4,
    tier >= 3 ? KPAL.citadelRoofMid : KPAL.shingleMid
  );
}

/** Barracks ("Quartel") — grand 2-story fortified garrison, larger than cottages/kitchen/towers,
 *  featuring a raised stone courtyard deck, golden front shield emblem, recessed arched oak gate,
 *  sloped slate side wings, crenellated 2nd floor with glowing windows, central watchtower & range. */
export function addBarracks(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;

  const stoneMain = tier >= 4 ? KPAL.stoneLight : tier >= 2 ? KPAL.stoneMid : KPAL.plasterShade;
  const stoneTrim = tier >= 3 ? KPAL.stoneDeep : KPAL.stoneDark;
  const wallFloor1 = tier >= 4 ? KPAL.stoneLight : KPAL.plaster;
  const wallFloor2 = tier >= 3 ? KPAL.stoneLight : KPAL.plaster;
  // Cores de telhado do KPAL em todos os estágios: só assim o tema do Castelo pinta o Quartel
  const roofA =
    tier >= 4 ? KPAL.citadelRoofMid : tier >= 2 ? KPAL.citadelRoofLight : KPAL.thatchBright;
  const roofB =
    tier >= 4 ? KPAL.citadelRoofDark : tier >= 2 ? KPAL.citadelRoofMid : KPAL.thatchDark;
  const accentMetal = tier >= 5 ? KPAL.goldBright : tier >= 3 ? KPAL.gold : KPAL.steelLight;

  // === RAISED FORTIFIED FOUNDATION & FRONT TRAINING YARD (21.6 x 17.6 footprint) ===
  const padY = baseY;
  b.boxOn('BarPad', x, padY, z, 21.6, 1.1, 17.6, KPAL.stoneDark);
  b.boxOn('BarPadTrim', x, padY + 0.9, z, 22.1, 0.28, 18.1, stoneTrim);

  // Front sparring terrace (south side, z+)
  const fy1 = padY + 1.18;
  b.boxOn('BarYardFloor', x, fy1, z + 5.1, 15.2, 0.22, 6.2, KPAL.stoneLight);
  b.boxOn('BarSparRing', x, fy1 + 0.22, z + 5.1, 10.6, 0.16, 4.6, KPAL.pathLight);
  b.boxOn('BarSparBorder', x, fy1 + 0.22, z + 7.5, 11.2, 0.22, 0.45, KPAL.oakDark);
  b.boxOn('BarStep1', x, padY, z + 9.2, 7.6, 0.55, 1.2, KPAL.stoneMid);
  b.boxOn('BarStep2', x, padY + 0.55, z + 8.65, 6.6, 0.55, 0.9, KPAL.stoneLight);

  // Low courtyard walls with front corner pillars & glowing braziers
  for (const sx of [-1, 1]) {
    b.boxOn('BarYardWall', x + sx * 8.1, fy1, z + 5.4, 1.1, 1.6, 6.2, stoneMain);
    b.boxOn('BarYardCap', x + sx * 8.1, fy1 + 1.6, z + 5.4, 1.35, 0.3, 6.4, stoneTrim);
    // Front bastion pier
    b.boxOn('BarPier', x + sx * 8.1, fy1, z + 8.2, 2.0, 2.8, 2.0, stoneMain);
    b.boxOn('BarPierCap', x + sx * 8.1, fy1 + 2.8, z + 8.2, 2.3, 0.35, 2.3, stoneTrim);
    // Corner iron brazier
    b.boxOn('BarBrazier', x + sx * 8.1, fy1 + 3.15, z + 8.2, 1.1, 0.65, 1.1, KPAL.iron);
    b.boxOn('BarFlame', x + sx * 8.1, fy1 + 3.8, z + 8.2, 0.72, 0.72, 0.72, KPAL.flameCore, 'neon');
  }

  // Iconic golden round buckler emblem mounted on the front courtyard face (right side)
  b.boxOn('BarFrontEmblemRim', x + 5.2, padY + 0.1, z + 8.92, 3.1, 3.1, 0.42, KPAL.iron);
  b.boxOn('BarFrontEmblem', x + 5.2, padY + 0.45, z + 9.18, 2.4, 2.4, 0.32, KPAL.goldBright);
  b.boxOn('BarFrontEmblemBoss', x + 5.2, padY + 1.15, z + 9.38, 0.9, 0.9, 0.28, KPAL.oakDark);

  // === FLOOR 1 (TÉRREO) — Wide Fortified Garrison Hall (h = 5.4) ===
  // Salão oco: ao tocar no Quartel, o andar de cima e a fachada somem e o interior aparece.
  // Peças com os prefixos de CUTAWAY_PART_PREFIXES.barracks (buildingInteriors.ts) são as que saem.
  const h1 = 5.4;
  const zHall = z - 1.7;
  const lowH = 1.15; // mesma altura do rodapé de pedra, para a emenda não aparecer por fora
  b.boxOn('BarF1CoreBack', x, fy1, zHall - 4.9, 17.0, h1, 0.8, wallFloor1);
  for (const sx of [-1, 1]) {
    b.boxOn('BarF1CoreSide', x + sx * 8.1, fy1, zHall, 0.8, h1, 9.0, wallFloor1);
    // Fachada em duas partes: mureta que fica e parede alta que sai no corte
    b.boxOn('BarF1CoreLow', x + sx * 5.6, fy1, zHall + 4.9, 5.8, lowH, 0.8, wallFloor1);
    b.boxOn('BarF1Front', x + sx * 5.6, fy1 + lowH, zHall + 4.9, 5.8, h1 - lowH, 0.8, wallFloor1);
  }
  b.boxOn('BarF1Front', x, fy1 + 4.4, zHall + 4.9, 5.4, h1 - 4.4, 0.8, wallFloor1);

  // Dark stone dado plinth band around floor 1
  b.boxOn('BarF1Dado', x, fy1, zHall - 5.1, 17.3, lowH, 0.7, stoneTrim);
  for (const sx of [-1, 1]) {
    b.boxOn('BarF1Dado', x + sx * 8.3, fy1, zHall, 0.7, lowH, 9.5, stoneTrim);
    b.boxOn('BarF1Dado', x + sx * 5.675, fy1, zHall + 5.1, 5.95, lowH, 0.7, stoneTrim);
  }

  // Heavy structural stone corner buttresses on floor 1
  for (const sx of [-1, 1]) {
    b.boxOn('BarF1Buttress', x + sx * 8.55, fy1, zHall - 5.3, 1.7, h1 + 0.2, 1.7, stoneTrim);
    b.boxOn('BarF1ButtLow', x + sx * 8.55, fy1, zHall + 5.3, 1.7, lowH, 1.7, stoneTrim);
    b.boxOn('BarF1Front', x + sx * 8.55, fy1 + lowH, zHall + 5.3, 1.7, h1 + 0.2 - lowH, 1.7, stoneTrim);
  }

  addBarracksInterior(b, x, zHall, fy1, stoneMain);

  // Front arched garrison doorway facing the sparring yard
  b.boxOn('BarGateFrame', x, fy1, zHall + 5.35, 5.4, 4.4, 0.95, stoneTrim);
  b.boxOn('BarGateDoor', x, fy1, zHall + 5.55, 3.8, 3.55, 0.65, KPAL.oakDark);
  b.boxOn('BarGateSeam', x, fy1, zHall + 5.88, 0.22, 3.55, 0.14, KPAL.iron);
  b.boxOn('BarGateBand1', x, fy1 + 1.0, zHall + 5.88, 3.8, 0.26, 0.16, KPAL.iron);
  b.boxOn('BarGateBand2', x, fy1 + 2.45, zHall + 5.88, 3.8, 0.26, 0.16, KPAL.iron);
  b.boxOn('BarGateKey', x, fy1 + 3.8, zHall + 5.82, 1.1, 0.72, 0.25, accentMetal);

  // Floor 1 glowing arched windows flanking gate + side walls
  for (const sx of [-1, 1]) {
    b.boxOn('BarF1WinFrame', x + sx * 5.3, fy1 + 2.0, zHall + 5.32, 1.9, 2.2, 0.35, stoneTrim);
    b.boxOn('BarF1WinGlow', x + sx * 5.3, fy1 + 2.25, zHall + 5.48, 1.3, 1.7, 0.18, KPAL.windowWarm);
    b.boxOn('BarF1WinBar', x + sx * 5.3, fy1 + 2.25, zHall + 5.58, 0.16, 1.7, 0.12, KPAL.iron);

    // Side pitched-roof armory wings (east/west flanks)
    b.boxOn('BarWing', x + sx * 9.3, fy1, zHall - 0.1, 2.6, 4.1, 8.6, wallFloor1);
    addPitchedRoof(
      b,
      'BarWingRoof',
      x + sx * 9.4,
      fy1 + 4.1,
      zHall - 0.1,
      3.5,
      9.4,
      2,
      0.8,
      roofA,
      roofB,
      accentMetal
    );
    b.boxOn('BarWingWin', x + sx * 10.62, fy1 + 1.9, zHall - 0.1, 0.22, 1.5, 1.5, KPAL.windowWarm);
  }

  // Side weapon rack & supply crates right on the sparring terrace
  b.boxOn('BarRack', x - 5.9, fy1 + 0.22, z + 3.55, 3.6, 2.2, 0.65, KPAL.oakDark);
  for (const sx of [-7.0, -5.9, -4.8]) {
    b.boxOn('BarSword', x + sx, fy1 + 0.75, z + 3.92, 0.26, 1.9, 0.18, KPAL.steelLight);
  }
  b.boxOn('BarCrate1', x + 5.8, fy1 + 0.22, z + 3.6, 1.8, 1.5, 1.6, KPAL.oakMid);
  b.boxOn('BarCrate2', x + 4.1, fy1 + 0.22, z + 3.8, 1.4, 1.2, 1.4, KPAL.gold);

  // Heavy horizontal stone cornice slab separating 1st floor from 2nd floor
  const fy2 = fy1 + h1;
  b.boxOn('BarCornice', x, fy2, zHall, 18.2, 0.68, 11.8, stoneTrim);
  b.boxOn('BarCorniceTop', x, fy2 + 0.68, zHall, 17.6, 0.25, 11.2, stoneMain);

  // Front parapet battlements along the front edge of the 2nd floor balcony deck
  const balY = fy2 + 0.93;
  for (const sx of [-1, 1]) {
    b.boxOn('BarBalWall', x + sx * 6.4, balY, zHall + 5.2, 4.4, 1.15, 0.58, stoneMain);
    b.boxOn('BarBalMerlon', x + sx * 7.6, balY + 1.15, zHall + 5.2, 1.15, 0.65, 0.62, stoneTrim);
    b.boxOn('BarBalMerlon', x + sx * 5.2, balY + 1.15, zHall + 5.2, 1.15, 0.65, 0.62, stoneTrim);
  }

  // === FLOOR 2 (2º ANDAR) — Upper Dormitory & Command Hall (h = 4.9) ===
  const h2 = 4.9 + (tier >= 3 ? 0.55 : 0);
  const zFloor2 = zHall - 0.55;
  b.boxOn('BarF2Core', x, balY, zFloor2, 14.0, h2, 8.6, wallFloor2);

  // Timber frame verticals & upper stone corner pilasters on 2nd floor
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn('BarF2Corner', x + sx * 7.05, balY, zFloor2 + sz * 4.3, 1.2, h2, 1.2, stoneTrim);
    }
    b.boxOn('BarF2Beam', x + sx * 3.6, balY, zFloor2 + 4.35, 0.45, h2, 0.28, KPAL.oakDark);
  }

  // 2nd floor upper windows (front & back & sides)
  for (const sx of [-4.9, 0, 4.9]) {
    b.boxOn('BarF2WinFrame', x + sx, balY + 1.65, zFloor2 + 4.32, 1.8, 2.0, 0.34, stoneTrim);
    b.boxOn('BarF2WinGlow', x + sx, balY + 1.9, zFloor2 + 4.46, 1.25, 1.5, 0.16, KPAL.windowWarm);
  }
  for (const sx of [-1, 1]) {
    b.boxOn('BarF2SideWin', x + sx * 7.06, balY + 1.75, zFloor2, 0.28, 1.9, 1.9, KPAL.windowWarm);
  }

  // Prominent heraldic royal blue & gold shield crest hung between floors 1 & 2 on the front face
  b.boxOn('BarBannerBacking', x, fy2 - 0.6, zHall + 5.75, 2.8, 3.6, 0.35, stoneTrim);
  b.boxOn('BarBanner', x, fy2 - 0.25, zHall + 5.98, 2.1, 2.9, 0.24, KPAL.royalBlue);
  b.boxOn('BarBannerEmblem', x, fy2 + 0.5, zHall + 6.14, 1.1, 1.5, 0.18, KPAL.goldBright);

  // Steep pitched roof capping the 2nd floor
  const r2Y = balY + h2;
  addPitchedRoof(
    b,
    'BarF2Roof',
    x,
    r2Y,
    zFloor2,
    16.0,
    10.4,
    3 + (tier >= 4 ? 1 : 0),
    1.15,
    roofA,
    roofB,
    accentMetal
  );

  // === CENTRAL WATCHTOWER rising above the 2nd floor ===
  const towH = 4.6 + (tier - 1) * 0.72;
  const towY = r2Y + 0.2;
  const towZ = zFloor2 - 0.8;
  const towW = 5.4 + (tier >= 4 ? 0.6 : 0);
  b.boxOn('BarTowBody', x, towY, towZ, towW, towH, towW, stoneMain);
  b.boxOn('BarTowBand', x, towY + towH - 0.3, towZ, towW + 0.65, 0.55, towW + 0.65, stoneTrim);
  b.boxOn('BarTowSlitF', x, towY + towH * 0.45, towZ + towW * 0.5 + 0.08, 0.8, 1.6, 0.2, KPAL.windowWarm);
  // Crenellated crown merlons around watchtower top
  const merY = towY + towH + 0.25;
  for (const sx of [-1, 0, 1]) {
    b.boxOn('BarMerlonN', x + sx * (towW * 0.38), merY, towZ - towW * 0.48, 1.15, 0.9, 0.7, stoneTrim);
    b.boxOn('BarMerlonS', x + sx * (towW * 0.38), merY, towZ + towW * 0.48, 1.15, 0.9, 0.7, stoneTrim);
  }
  for (const sz of [-1, 1]) {
    b.boxOn('BarMerlonW', x - towW * 0.48, merY, towZ + sz * (towW * 0.36), 0.7, 0.9, 1.15, stoneTrim);
    b.boxOn('BarMerlonE', x + towW * 0.48, merY, towZ + sz * (towW * 0.36), 0.7, 0.9, 1.15, stoneTrim);
  }
  // Royal flagpole & banner atop watchtower
  b.boxOn('BarPole', x, merY + 0.2, towZ, 0.32, 3.6, 0.32, KPAL.oakDark);
  b.boxOn('BarFlagA', x + 1.15, merY + 2.35, towZ, 2.2, 1.25, 0.16, KPAL.royalBlueLight);
  if (tier >= 5) {
    b.boxOn('BarFinial', x, merY + 3.8, towZ, 0.85, 0.85, 0.85, KPAL.goldBright);
  }

  // Archery target(s) placed neatly outside the east sparring yard
  b.boxOn('TargetPost', x + 11.4, baseY, z + 5.8, 0.5, 2.6, 0.5, KPAL.oakDark);
  b.boxOn('TargetBoard', x + 11.4, baseY + 1.6, z + 6.05, 2.4, 2.4, 0.45, KPAL.canvasCream);
  b.boxOn('TargetBull', x + 11.4, baseY + 2.3, z + 6.32, 1.0, 1.0, 0.2, KPAL.raiderRed);
  if (tier >= 3) {
    b.boxOn('TargetPost2', x + 11.4, baseY, z + 2.6, 0.5, 2.6, 0.5, KPAL.oakDark);
    b.boxOn('TargetBoard2', x + 11.4, baseY + 1.6, z + 2.85, 2.4, 2.4, 0.45, KPAL.canvasCream);
    b.boxOn('TargetBull2', x + 11.4, baseY + 2.3, z + 3.12, 1.0, 1.0, 0.2, KPAL.raiderRed);
  }
}

/** Interior do Quartel (17 x 10.6 por fora, 15.4 x 9.0 livres): quatro postos, um por canto.
 *  Os prefixos BarBunk, BarArm, BarDummy e BarMesa ligam cada peça ao seu móvel.
 *  Nomes terminados em "Banner" seguem a cor do reino (castleTheme.ts). */
function addBarracksInterior(
  b: PartBuilder,
  x: number,
  zHall: number,
  fy1: number,
  stoneMain: RGB
): void {
  const fy = fy1 + 0.14;
  const soft = { canCollide: false };
  b.boxOn('BarHallFloor', x, fy1, zHall, 15.4, 0.14, 9.0, KPAL.stoneLight);
  for (const lx of [-5.1, -1.7, 1.7, 5.1]) {
    b.boxOn('BarHallSeam', x + lx, fy, zHall, 0.09, 0.02, 8.9, KPAL.stoneMid, 'smoothPlastic', soft);
  }
  b.boxOn('BarRugTrim', x, fy, zHall + 1.5, 2.9, 0.06, 5.6, KPAL.oakDark, 'smoothPlastic', soft);
  b.boxOn('BarRugBanner', x, fy + 0.02, zHall + 1.5, 2.5, 0.06, 5.2, KPAL.royalBlue, 'smoothPlastic', soft);
  // Estandarte e tochas na parede do fundo
  b.boxOn('BarWallRod', x, fy + 4.3, zHall - 4.4, 3.0, 0.2, 0.2, KPAL.iron, 'smoothPlastic', soft);
  b.boxOn('BarWallBanner', x, fy + 2.0, zHall - 4.42, 2.4, 2.3, 0.14, KPAL.royalBlue, 'smoothPlastic', soft);
  b.boxOn('BarWallCrest', x, fy + 2.6, zHall - 4.33, 0.9, 1.0, 0.08, KPAL.goldBright, 'smoothPlastic', soft);
  for (const sx of [-1, 1]) {
    b.boxOn('BarTorch', x + sx * 2.2, fy + 2.6, zHall - 4.36, 0.28, 1.0, 0.28, KPAL.oakDark, 'smoothPlastic', soft);
    b.boxOn('BarTorchFire', x + sx * 2.2, fy + 3.6, zHall - 4.36, 0.42, 0.5, 0.42, KPAL.flameCore, 'smoothPlastic', soft);
  }

  // ── Posto 1: Beliche da Tropa — canto do fundo à esquerda, dois beliches ──
  for (const bx of [-6.25, -3.75]) {
    const cx = x + bx;
    const cz = zHall - 2.65;
    b.boxOn('BarBunkFrame', cx, fy, cz, 2.1, 0.7, 3.4, KPAL.oakDark);
    b.boxOn('BarBunkBanner', cx, fy + 0.7, cz + 0.35, 1.85, 0.34, 2.5, KPAL.royalBlue);
    b.boxOn('BarBunkPillow', cx, fy + 0.7, cz - 1.25, 1.4, 0.28, 0.7, KPAL.plaster, 'smoothPlastic', soft);
    b.boxOn('BarBunkTop', cx, fy + 2.2, cz, 2.1, 0.36, 3.4, KPAL.oakMid);
    b.boxOn('BarBunkBanner', cx, fy + 2.56, cz + 0.35, 1.85, 0.3, 2.45, KPAL.royalBlue);
    b.boxOn('BarBunkPillow', cx, fy + 2.56, cz - 1.25, 1.4, 0.26, 0.7, KPAL.plaster, 'smoothPlastic', soft);
    for (const px of [-1.0, 1.0]) {
      for (const pz of [-1.65, 1.65]) {
        b.boxOn('BarBunkPost', cx + px, fy, cz + pz, 0.24, 3.2, 0.24, KPAL.oakDark);
      }
    }
    b.boxOn('BarBunkChest', cx, fy, cz + 2.15, 1.5, 0.75, 0.75, KPAL.oakMid);
    b.boxOn('BarBunkLatch', cx, fy + 0.35, cz + 2.55, 0.28, 0.28, 0.08, KPAL.goldBright, 'smoothPlastic', soft);
  }

  // ── Posto 2: Suporte de Armas — parede do fundo à direita ──
  const ax = x + 5.0;
  const az = zHall - 3.9;
  b.boxOn('BarArmBase', ax, fy, az, 4.6, 0.4, 1.0, KPAL.oakDark);
  for (const px of [-2.15, 2.15]) {
    b.boxOn('BarArmPost', ax + px, fy + 0.4, az, 0.3, 2.6, 0.3, KPAL.oakDark);
  }
  b.boxOn('BarArmRail', ax, fy + 2.4, az, 4.6, 0.26, 0.36, KPAL.oakMid);
  for (const px of [-1.5, -0.75, 0, 0.75, 1.5]) {
    b.boxOn('BarArmBlade', ax + px, fy + 0.7, az + 0.2, 0.22, 2.4, 0.14, KPAL.steelLight);
    b.boxOn('BarArmGrip', ax + px, fy + 0.4, az + 0.2, 0.3, 0.5, 0.3, KPAL.trunkDark);
    b.boxOn('BarArmGuard', ax + px, fy + 0.9, az + 0.22, 0.6, 0.16, 0.22, KPAL.goldBright);
  }
  for (const pz of [-2.0, -0.6]) {
    // Escudos pendurados na parede direita
    b.boxOn('BarArmShield', x + 7.55, fy + 1.4, zHall + pz, 0.22, 1.4, 1.1, KPAL.iron);
    b.boxOn('BarArmBoss', x + 7.4, fy + 1.85, zHall + pz, 0.14, 0.5, 0.45, KPAL.goldBright);
  }

  // ── Posto 3: Boneco de Treino — canto da frente à esquerda ──
  b.boxOn('BarDummyMat', x - 4.9, fy, zHall + 1.9, 4.6, 0.08, 3.8, KPAL.pathLight, 'smoothPlastic', soft);
  const tx = x - 4.9;
  const tz = zHall + 1.8;
  b.boxOn('BarDummyBase', tx, fy + 0.08, tz, 1.8, 0.35, 1.8, KPAL.oakDark);
  b.boxOn('BarDummyPost', tx, fy + 0.43, tz, 0.45, 1.1, 0.45, KPAL.oakDark);
  b.boxOn('BarDummyBody', tx, fy + 1.53, tz, 1.7, 1.6, 0.9, KPAL.thatchBright);
  b.boxOn('BarDummyMark', tx, fy + 1.9, tz + 0.48, 0.8, 0.8, 0.1, KPAL.raiderRed, 'smoothPlastic', soft);
  b.boxOn('BarDummyArm', tx, fy + 2.6, tz, 3.4, 0.4, 0.4, KPAL.oakMid);
  b.boxOn('BarDummyHead', tx, fy + 3.13, tz, 1.05, 0.95, 0.95, KPAL.canvasCream);
  // Barril com espadas de madeira ao lado
  b.boxOn('BarDummyBarrel', x - 7.0, fy, zHall + 0.9, 1.0, 1.2, 1.0, KPAL.trunkMid);
  for (const dx of [-0.25, 0.25]) {
    b.boxOn('BarDummySword', x - 7.0 + dx, fy + 1.2, zHall + 0.9, 0.18, 1.3, 0.18, KPAL.oakLight);
  }

  // ── Posto 4: Mesa de Comando — canto da frente à direita, com o mapa ──
  const mx = x + 4.8;
  const mz = zHall + 1.7;
  for (const px of [-1.6, 1.6]) {
    for (const pz of [-0.8, 0.8]) {
      b.boxOn('BarMesaLeg', mx + px, fy, mz + pz, 0.34, 1.1, 0.34, KPAL.oakDark);
    }
  }
  b.boxOn('BarMesaTop', mx, fy + 1.1, mz, 4.0, 0.26, 2.3, KPAL.oakMid);
  b.boxOn('BarMesaMap', mx, fy + 1.36, mz, 3.2, 0.05, 1.7, KPAL.canvasCream, 'smoothPlastic', soft);
  b.boxOn('BarMesaRoad', mx - 0.2, fy + 1.41, mz + 0.15, 2.2, 0.02, 0.14, KPAL.pathMid, 'smoothPlastic', soft);
  b.boxOn('BarMesaPin', mx - 1.0, fy + 1.41, mz - 0.4, 0.26, 0.5, 0.26, KPAL.raiderRed, 'smoothPlastic', soft);
  b.boxOn('BarMesaPin', mx + 0.9, fy + 1.41, mz + 0.45, 0.26, 0.5, 0.26, KPAL.goldBright, 'smoothPlastic', soft);
  for (const px of [-1.1, 1.1]) {
    b.boxOn('BarMesaStool', mx + px, fy, mz + 1.85, 0.8, 0.8, 0.8, stoneMain);
  }
}

/** Defense Tower 1: "Torre de Flecha" — 5 visual tiers! */
export function addArrowTower(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const h = 8.0 + (tier - 1) * 1.1;
  b.boxOn(
    'ArrPad',
    x,
    baseY,
    z,
    7.4 + (tier >= 4 ? 0.6 : 0),
    0.75,
    7.4 + (tier >= 4 ? 0.6 : 0),
    tier >= 3 ? KPAL.stoneDark : KPAL.stoneMid
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn(
        'ArrLeg',
        x + sx * 2.25,
        baseY + 0.75,
        z + sz * 2.25,
        tier >= 4 ? 1.15 : 0.95,
        h,
        tier >= 4 ? 1.15 : 0.95,
        tier >= 4 ? KPAL.stoneDeep : KPAL.oakDark
      );
    }
  }
  b.boxOn(
    'ArrBraceN',
    x,
    baseY + h * 0.45,
    z - 2.25,
    4.5,
    0.65,
    0.55,
    tier >= 4 ? KPAL.iron : KPAL.oakMid
  );
  b.boxOn(
    'ArrBraceS',
    x,
    baseY + h * 0.45,
    z + 2.25,
    4.5,
    0.65,
    0.55,
    tier >= 4 ? KPAL.iron : KPAL.oakMid
  );

  const dy = baseY + 0.75 + h;
  b.boxOn('ArrDeck', x, dy, z, 6.8, 0.75, 6.8, tier >= 3 ? KPAL.stoneMid : KPAL.oakLight);
  for (const sz of [-2.95, 2.95]) {
    b.boxOn(
      'ArrRail',
      x,
      dy + 0.75,
      z + sz,
      6.2,
      1.35,
      0.52,
      tier >= 3 ? KPAL.stoneLight : KPAL.oakMid
    );
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn(
        'ArrPost',
        x + sx * 2.6,
        dy + 0.75,
        z + sz * 2.6,
        0.55,
        4.4,
        0.55,
        tier >= 4 ? KPAL.iron : KPAL.oakDark
      );
    }
  }
  const rA = tier >= 4 ? KPAL.citadelRoofMid : tier >= 2 ? KPAL.shingleLight : KPAL.thatchBright;
  const rB = tier >= 4 ? KPAL.citadelRoofDark : tier >= 2 ? KPAL.shingleDark : KPAL.thatchDark;
  addPitchedRoof(
    b,
    'ArrRoof',
    x,
    dy + 5.15,
    z,
    7.8,
    7.8,
    3,
    0.95,
    rA,
    rB,
    tier >= 5 ? KPAL.gold : KPAL.oakDark
  );
}

/** Defense Tower 2: "Torre da Besta" — 5 visual tiers! */
export function addBallistaTower(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const h = 7.6 + (tier - 1) * 1.1;
  b.boxOn('BalPad', x, baseY, z, 7.8, 0.8, 7.8, KPAL.stoneDark);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn(
        'BalLeg',
        x + sx * 2.4,
        baseY + 0.8,
        z + sz * 2.4,
        tier >= 4 ? 1.35 : 1.15,
        h,
        tier >= 4 ? 1.35 : 1.15,
        tier >= 3 ? KPAL.stoneDeep : KPAL.oakDark
      );
    }
  }
  const dy = baseY + 0.8 + h;
  b.boxOn('BalDeck', x, dy, z, 7.4, 0.95, 7.4, tier >= 3 ? KPAL.stoneMid : KPAL.oakMid);
  b.boxOn('BalMount', x, dy + 0.95, z, 2.2, 1.8, 2.2, tier >= 4 ? KPAL.iron : KPAL.oakDark);
  b.boxOn('BalStock', x, dy + 2.4, z + 0.4, 1.15, 0.95, 6.2, tier >= 5 ? KPAL.iron : KPAL.oakLight);
  const bowCol = tier >= 4 ? KPAL.iron : KPAL.steel;
  const bowLen = 3.8 + (tier >= 5 ? 0.5 : 0);
  // Left & right arms start cleanly outside the central stock (no center Z-fighting!)
  b.box('BalBowL', x - 2.65, dy + 2.85, z + 2.1, bowLen, 0.65, 0.72, bowCol, 'smoothPlastic', {
    rotation: [0, -0.36, 0],
  });
  b.box('BalBowR', x + 2.65, dy + 2.85, z + 2.1, bowLen, 0.65, 0.72, bowCol, 'smoothPlastic', {
    rotation: [0, 0.36, 0],
  });
  b.boxOn('BalBolt', x, dy + 3.3, z + 1.4, 0.38, 0.38, 6.8, KPAL.steelLight);
  b.boxOn(
    'BalTip',
    x,
    dy + 3.16,
    z + 4.9,
    0.85,
    0.68,
    1.1,
    tier >= 5 ? KPAL.goldBright : KPAL.royalBlueLight
  );
}

/** Defense Tower 3: "Torre de Canhão" — 5 visual tiers! */
export function addCannonTower(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = Math.max(1, getVisualTier(level));
  const baseY = 0.2;
  const h = 7.2 + (tier - 1) * 1.1;
  b.boxOn('CanPad', x, baseY, z, 8.4, 0.95, 8.4, KPAL.stoneDark);
  b.boxOn(
    'CanShaft',
    x,
    baseY + 0.95,
    z,
    6.4 + (tier >= 4 ? 0.6 : 0),
    h,
    6.4 + (tier >= 4 ? 0.6 : 0),
    tier >= 4 ? KPAL.stoneDeep : KPAL.stoneMid
  );
  const dy = baseY + 0.95 + h;
  b.boxOn(
    'CanDeck',
    x,
    dy,
    z,
    7.8 + (tier >= 4 ? 0.6 : 0),
    1.1,
    7.8 + (tier >= 4 ? 0.6 : 0),
    KPAL.stoneLight
  );
  if (tier >= 3) {
    for (const sx of [-3.3, 3.3]) {
      b.boxOn('CanMerlon', x + sx, dy + 1.1, z + 3.2, 1.1, 1.2, 0.9, KPAL.stoneLight);
    }
  }
  b.boxOn('CanCarriage', x, dy + 1.1, z, 3.2, 1.5, 3.8, tier >= 4 ? KPAL.iron : KPAL.oakDark);
  const barrelDiam = 2.0 + (tier >= 5 ? 0.28 : 0);
  const barrelY = dy + 2.6 + barrelDiam / 2;
  b.box(
    'CanBarrel',
    x,
    barrelY,
    z + 1.6,
    barrelDiam,
    barrelDiam,
    6.0 + (tier >= 5 ? 0.8 : 0),
    KPAL.iron,
    'smoothPlastic',
    {
      rotation: [-0.08, 0, 0],
    }
  );
  b.box(
    'CanBandA',
    x,
    barrelY - 0.11,
    z + 0.2,
    barrelDiam + 0.42,
    barrelDiam + 0.42,
    0.55,
    KPAL.gold,
    'smoothPlastic',
    {
      rotation: [-0.08, 0, 0],
    }
  );
  b.box(
    'CanBandB',
    x,
    barrelY + 0.18,
    z + 3.9,
    barrelDiam + 0.44,
    barrelDiam + 0.44,
    0.6,
    tier >= 5 ? KPAL.goldBright : KPAL.steel,
    'smoothPlastic',
    {
      rotation: [-0.08, 0, 0],
    }
  );
  for (const bx of [-2.95, -2.0]) {
    b.boxOn('CanBall', x + bx, dy + 1.1, z - 2.35, 0.85, 0.85, 0.85, KPAL.iron);
  }
}

export function addTowerByType(
  b: PartBuilder,
  x: number,
  z: number,
  towerType: TowerType,
  level: number
): void {
  if (towerType === 'ballista') addBallistaTower(b, x, z, level);
  else if (towerType === 'cannon') addCannonTower(b, x, z, level);
  else addArrowTower(b, x, z, level);
}

let valleyRocks: SolidGrid | undefined;

/** Anda da ponta de fora para dentro até o pilar (ou o mourão) não entrar mais na rocha. */
function stopAtRock(from: [number, number], toward: [number, number], size: number, yaw: number): [number, number] {
  if (!valleyRocks) {
    const mountains = new PartBuilder();
    addValleyMountains(mountains);
    valleyRocks = new SolidGrid();
    for (const part of mountains.parts) if (isMountainRock(part.name)) valleyRocks.add(toSolid(part));
  }
  const len = Math.hypot(toward[0] - from[0], toward[1] - from[1]);
  const [ux, uz] = [(toward[0] - from[0]) / len, (toward[1] - from[1]) / len];
  for (let d = 0; d < len; d += 0.25) {
    const [x, z] = [from[0] + ux * d, from[1] + uz * d];
    const probe = new PartBuilder();
    probe.boxOn('Probe', x, 0.1, z, size, 14, size, [0, 0, 0], 'smoothPlastic', { rotation: [0, yaw, 0] });
    if (!valleyRocks.hit(toSolid(probe.parts[0]))) return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
  }
  return from;
}

/**
 * Frontier Defense Line ("Muralha") — evolves directly alongside the Castle across 5 visual tiers:
 *   T1 (Castle Lv 1–4):  Continuous wooden frontier fence anchored into both flanking mountains
 *   T2 (Castle Lv 5–9):  Low cobblestone & timber palisade wall with wooden gate posts & torches
 *   T3 (Castle Lv 10–14): Fortified limestone castle wall, merlons, corner bastions & arched gatehouse
 *   T4 (Castle Lv 15–19): Tall dressed-granite fortress wall, slate bastions, iron portcullis & banners
 *   T5 (Castle Lv 20–25): Grand imperial citadel ramparts, double-tier bastion towers, brass finials & torches
 *
 * Connected seamlessly mountain-to-mountain:
 *   West Mountain Cliff (-100, -10) -> (-82, 34) -> (-54, 70) -> (-18, 98)
 *   -> Main Royal Gatehouse (29.7, 63.8) -> (88, 22) -> East Mountain Cliff (109.2, 6.8)
 */
export function addFrontierWall(b: PartBuilder, wallBuilt: boolean, wallLevel = 1): void {
  const tier = wallBuilt
    ? Math.max(2, getVisualTier(Math.max(5, wallLevel)))
    : Math.max(1, getVisualTier(wallLevel));

  // Main south-east gatehouse line (keeps Gatehouse centered at exact RoyalRoad crossing 29.7, 63.8)
  const mainStartX = -18;
  const mainStartZ = 98;
  const mainEndX = 88;
  const mainEndZ = 22;

  // Complete wing spans extending into the West & East mountain massifs
  const wingRuns: Array<[number, number, number, number, number]> = [
    [-100, -10, -82, 34, 4], // West mountain anchor -> NW corner
    [-82, 34, -54, 70, 4], // West curtain
    [-54, 70, -18, 98, 4], // South-west curtain -> SW corner
    [88, 22, 109.2, 6.8, 2], // East extension straight into East mountain cliff
  ];

  // As duas pontas param encostadas na rocha: nada de muralha entrando na montanha
  const pillar = tier <= 1 ? 0.8 : tier === 2 ? 5.4 : 8.6;
  const west = stopAtRock([-100, -10], [-82, 34], pillar, 0.35);
  const east = stopAtRock([109.2, 6.8], [88, 22], pillar, 0.62);
  wingRuns[0] = [west[0], west[1], -82, 34, 4];
  wingRuns[3] = [88, 22, east[0], east[1], 2];

  // Shared corner & mountain-anchor bastion positions
  const bastionPts: Array<[number, number, number]> = [
    [west[0], west[1], 0.35],
    [-82, 34, 0.65],
    [-54, 70, 0.72],
    [-18, 98, 0.62],
    [88, 22, 0.62],
    [east[0], east[1], 0.62],
  ];

  const addWoodFenceRun = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    posts: number,
    skipGateIndex?: number
  ) => {
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      b.boxOn('WoodFencePost', px, 0.12, pz, 0.68, 2.7, 0.68, KPAL.oakDark);
      if (i < posts - 1 && i !== skipGateIndex) {
        const nx = x1 + (x2 - x1) * ((i + 1) / (posts - 1));
        const nz = z1 + (z2 - z1) * ((i + 1) / (posts - 1));
        const len = Math.hypot(nx - px, nz - pz);
        const yaw = -Math.atan2(nz - pz, nx - px);
        b.box(
          'WoodFenceRail',
          (px + nx) / 2,
          1.95,
          (pz + nz) / 2,
          len,
          0.34,
          0.34,
          KPAL.oakMid,
          'smoothPlastic',
          { rotation: [0, yaw, 0] }
        );
        b.box(
          'WoodFenceRail',
          (px + nx) / 2,
          1.05,
          (pz + nz) / 2,
          len,
          0.26,
          0.26,
          KPAL.oakLight,
          'smoothPlastic',
          { rotation: [0, yaw, 0] }
        );
      }
    }
  };

  if (tier <= 1) {
    addWoodFenceRun(mainStartX, mainStartZ, mainEndX, mainEndZ, 11, 4);
    for (const [x1, z1, x2, z2, segs] of wingRuns) {
      addWoodFenceRun(x1, z1, x2, z2, segs + 1);
    }
    return;
  }

  const addLowWallRun = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    segments: number,
    gateIndex?: number
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const yaw = -Math.atan2(dz, dx);
    for (let i = 0; i < segments; i++) {
      const mx = x1 + dx * ((i + 0.5) / segments);
      const mz = z1 + dz * ((i + 0.5) / segments);
      const segLen = Math.hypot(dx / segments, dz / segments);
      if (i === gateIndex) {
        for (const side of [-1, 1]) {
          const tx = mx + side * (segLen * 0.52) * Math.cos(yaw);
          const tz = mz - side * (segLen * 0.52) * Math.sin(yaw);
          b.boxOn('GatePost', tx, 0.14, tz, 3.2, 6.2, 3.2, KPAL.oakDark, 'smoothPlastic', {
            rotation: [0, yaw, 0],
          });
          b.boxOn('GateTorch', tx, 6.34, tz, 1.0, 1.0, 1.0, KPAL.flameCore, 'neon', {
            canCollide: false,
          });
        }
        continue;
      }
      b.boxOn(
        'LowWallBase',
        mx,
        0.14,
        mz,
        segLen + 0.8,
        2.2,
        3.2,
        KPAL.stoneDark,
        'smoothPlastic',
        { rotation: [0, yaw, 0] }
      );
      b.boxOn('LowWallTimber', mx, 2.34, mz, segLen + 0.8, 2.0, 1.4, KPAL.stoneLight, 'smoothPlastic', {
        rotation: [0, yaw, 0],
      });
      b.boxOn('LowWallCap', mx, 4.34, mz, segLen + 0.8, 0.5, 1.9, KPAL.oakDark, 'smoothPlastic', {
        rotation: [0, yaw, 0],
      });
    }
  };

  // Tier 2: low cobblestone & timber palisade wall running mountain to mountain
  if (tier === 2) {
    addLowWallRun(mainStartX, mainStartZ, mainEndX, mainEndZ, 10, 4);
    for (const [x1, z1, x2, z2, segs] of wingRuns) {
      addLowWallRun(x1, z1, x2, z2, segs);
    }
    // Timber-and-stone anchor pillars at bends & cliff joints
    for (const [bx, bz, byaw] of bastionPts) {
      b.boxOn('Bastion', bx, 0.14, bz, 4.8, 5.8, 4.8, KPAL.stoneDark, 'smoothPlastic', {
        rotation: [0, byaw, 0],
      });
      b.boxOn('BastionTop', bx, 5.94, bz, 5.4, 0.8, 5.4, KPAL.oakDark, 'smoothPlastic', {
        rotation: [0, byaw, 0],
      });
    }
    return;
  }

  // Tiers 3, 4 & 5: full fortified castle wall progressing into imperial granite ramparts
  const wallH = tier === 3 ? 5.8 : tier === 4 ? 7.2 : 8.6;
  const wallCol = tier >= 5 ? KPAL.stoneMid : KPAL.stoneLight;
  const trimCol = tier >= 5 ? KPAL.stoneDark : KPAL.stoneMid;
  const capCol =
    tier >= 5 ? KPAL.citadelRoofDark : tier === 4 ? KPAL.citadelRoofMid : KPAL.citadelRoofLight;
  const depth = tier >= 5 ? 5.4 : tier === 4 ? 4.9 : 4.4;

  const addStoneWallRun = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    segments: number,
    gateIndex?: number
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const runLen = Math.hypot(dx, dz);
    const yaw = -Math.atan2(dz, dx);
    const nx = -dz / runLen;
    const nz = dx / runLen;

    for (let i = 0; i < segments; i++) {
      const mx = x1 + dx * ((i + 0.5) / segments);
      const mz = z1 + dz * ((i + 0.5) / segments);
      const segLen = Math.hypot(dx / segments, dz / segments);

      if (i === gateIndex) {
        b.boxOn(
          'GateArchTop',
          mx,
          wallH + 0.4,
          mz,
          segLen + 2.0,
          tier >= 5 ? 4.4 : 3.8,
          depth + 1.0,
          trimCol,
          'smoothPlastic',
          { rotation: [0, yaw, 0] }
        );
        b.boxOn(
          'GatePortcullis',
          mx,
          wallH - 0.6,
          mz,
          segLen * 0.72,
          tier >= 4 ? 1.8 : 1.0,
          1.1,
          tier >= 4 ? KPAL.iron : KPAL.oakDark,
          'smoothPlastic',
          { rotation: [0, yaw, 0] }
        );
        b.boxOn(
          'GateBanner',
          mx + nx * (depth * 0.5 + 0.65),
          wallH + 1.0,
          mz + nz * (depth * 0.5 + 0.65),
          2.8,
          3.0,
          0.28,
          KPAL.royalBlue,
          'smoothPlastic',
          { rotation: [0, yaw, 0] }
        );
        b.boxOn(
          'GateBannerTrim',
          mx + nx * (depth * 0.5 + 0.8),
          wallH + 1.75,
          mz + nz * (depth * 0.5 + 0.8),
          1.1,
          1.1,
          0.2,
          KPAL.goldBright,
          'smoothPlastic',
          { rotation: [0, yaw, 0], canCollide: false }
        );
        for (const side of [-1, 1]) {
          const tx = mx + side * (segLen * 0.56) * Math.cos(yaw);
          const tz = mz - side * (segLen * 0.56) * Math.sin(yaw);
          b.boxOn('GateTowerBase', tx, 0.14, tz, 7.4, 2.0, 7.4, KPAL.stoneDeep, 'smoothPlastic', {
            rotation: [0, yaw, 0],
          });
          b.boxOn('GateTower', tx, 2.14, tz, 6.8, wallH + 4.4, 6.8, wallCol, 'smoothPlastic', {
            rotation: [0, yaw, 0],
          });
          b.boxOn('GateTowerCap', tx, wallH + 6.54, tz, 7.8, 1.4, 7.8, capCol, 'smoothPlastic', {
            rotation: [0, yaw, 0],
          });
          if (tier >= 5) {
            b.boxOn(
              'GateSpire',
              tx,
              wallH + 7.94,
              tz,
              3.4,
              2.6,
              3.4,
              KPAL.citadelRoofDark,
              'smoothPlastic',
              { rotation: [0, yaw, 0] }
            );
            b.boxOn(
              'GateFinial',
              tx,
              wallH + 10.54,
              tz,
              0.9,
              1.8,
              0.9,
              KPAL.goldBright,
              'smoothPlastic',
              { rotation: [0, yaw, 0] }
            );
          }
          if (tier >= 4) {
            b.boxOn(
              'GateLantern',
              tx + nx * 3.8,
              wallH + 2.2,
              tz + nz * 3.8,
              0.7,
              0.85,
              0.7,
              [0.82, 0.78, 0.68],
              'smoothPlastic',
              { canCollide: false, transparency: 0.2 }
            );
          }
        }
        continue;
      }

      b.boxOn(
        'CastleWallPlinth',
        mx,
        0.14,
        mz,
        segLen + 1.0,
        1.4,
        depth + 0.7,
        KPAL.stoneDeep,
        'smoothPlastic',
        { rotation: [0, yaw, 0] }
      );
      b.boxOn('CastleWall', mx, 1.54, mz, segLen + 1.0, wallH, depth, wallCol, 'smoothPlastic', {
        rotation: [0, yaw, 0],
      });
      b.boxOn(
        'CastleWallTrim',
        mx,
        1.54 + wallH,
        mz,
        segLen + 1.0,
        0.85,
        depth + 0.6,
        trimCol,
        'smoothPlastic',
        { rotation: [0, yaw, 0] }
      );

      for (const o of [-segLen * 0.3, 0, segLen * 0.3]) {
        const mxx = mx + o * Math.cos(yaw);
        const mzz = mz - o * Math.sin(yaw);
        b.boxOn('CastleMerlon', mxx, 2.39 + wallH, mzz, 1.9, 1.45, 1.5, trimCol, 'smoothPlastic', {
          rotation: [0, yaw, 0],
        });
      }
      if (i % 2 === 1) {
        b.boxOn(
          'CastleButtress',
          mx + nx * (depth * 0.5 + 0.1),
          1.54,
          mz + nz * (depth * 0.5 + 0.1),
          1.35,
          wallH - 0.2,
          0.95,
          KPAL.stoneDeep,
          'smoothPlastic',
          { rotation: [0, yaw, 0] }
        );
        if (tier >= 5) {
          b.boxOn(
            'WallTorch',
            mx + nx * (depth * 0.5 + 0.5),
            wallH + 1.4,
            mz + nz * (depth * 0.5 + 0.5),
            0.75,
            0.85,
            0.75,
            KPAL.flameCore,
            'neon',
            { canCollide: false }
          );
        }
      }
    }
  };

  addStoneWallRun(mainStartX, mainStartZ, mainEndX, mainEndZ, 10, 4);
  for (const [x1, z1, x2, z2, segs] of wingRuns) {
    addStoneWallRun(x1, z1, x2, z2, segs);
  }

  // Heavy fortified corner & mountain-anchor bastions tying every wall turn solidly together
  for (const [bx, bz, byaw] of bastionPts) {
    b.boxOn('Bastion', bx, 0.14, bz, 7.8, wallH + 4.8, 7.8, KPAL.stoneDeep, 'smoothPlastic', {
      rotation: [0, byaw, 0],
    });
    b.boxOn('BastionTop', bx, wallH + 4.94, bz, 8.6, 1.3, 8.6, capCol, 'smoothPlastic', {
      rotation: [0, byaw, 0],
    });
    if (tier >= 5) {
      b.boxOn(
        'BastionFinial',
        bx,
        wallH + 6.24,
        bz,
        1.3,
        2.2,
        1.3,
        KPAL.goldBright,
        'smoothPlastic',
        { rotation: [0, byaw, 0] }
      );
    }
  }

  // Merchant Supply Caravan parked outside the south-east gate along the road shoulder
  const cx = 66;
  const cz = 84;
  const wYaw = 0.52;
  b.boxOn('WagonBed', cx, 1.0, cz, 8.6, 1.2, 5.2, KPAL.oakMid, 'smoothPlastic', {
    rotation: [0, wYaw, 0],
  });
  b.boxOn('WagonCover', cx, 2.2, cz, 7.8, 3.6, 4.8, KPAL.canvasCream, 'smoothPlastic', {
    rotation: [0, wYaw, 0],
  });
  b.boxOn('WagonStripe', cx, 2.2, cz, 8.0, 1.0, 5.0, KPAL.canvasGreen, 'smoothPlastic', {
    rotation: [0, wYaw, 0],
  });
  const cosW = Math.cos(wYaw);
  const sinW = Math.sin(wYaw);
  for (const lx of [-2.8, 2.8]) {
    for (const lz of [-2.8, 2.8]) {
      const wx = cx + lx * cosW + lz * sinW;
      const wz = cz - lx * sinW + lz * cosW;
      b.boxOn('WagonWheel', wx, 0.16, wz, 1.7, 1.7, 0.55, KPAL.oakDark, 'smoothPlastic', {
        rotation: [0, wYaw, 0],
      });
    }
  }
  b.boxOn('CaravanCrateA', cx - 6.8, 0.16, cz + 2.0, 2.4, 2.0, 2.4, KPAL.oakLight);
  b.boxOn('CaravanCrateB', cx - 6.2, 0.16, cz - 1.2, 1.9, 1.7, 1.9, KPAL.oakMid);
}

/** Miniature King standing north of the Keep. */
export function addKingFigure(b: PartBuilder, x: number, z: number): void {
  const baseY = 0.22;
  b.boxOn('KingBoots', x, baseY, z, 1.35, 0.8, 0.9, KPAL.oakDark);
  b.boxOn('KingTunic', x, baseY + 0.8, z, 1.6, 1.85, 1.05, KPAL.royalBlue);
  b.boxOn('KingCape', x, baseY + 0.65, z - 0.72, 1.9, 2.1, 0.45, KPAL.royalBlueDark);
  b.boxOn('KingHead', x, baseY + 2.65, z, 1.25, 1.25, 1.15, KPAL.canvasCream);
  b.boxOn('KingCrown', x, baseY + 3.88, z, 1.38, 0.65, 1.28, KPAL.goldBright);
}

/**
 * Gira a construção inteira por fora dos giros de cada peça (ordem Rz·Ry·Rx, a da web e do
 * .rbxlx). Sem inclinação para o lado é só somar no Y; com ela (pás do moinho, estrela) os
 * ângulos precisam ser recalculados.
 */
function turnRotation(
  [rx, ry, rz]: [number, number, number],
  yaw: number
): [number, number, number] {
  if (Math.abs(rz) < 1e-6) return [rx, ry + yaw, 0];
  const [ca, sa] = [Math.cos(rx), Math.sin(rx)];
  const [cb, sb] = [Math.cos(ry), Math.sin(ry)];
  const [cc, sc] = [Math.cos(rz), Math.sin(rz)];
  // Rz · Ry · Rx, linha a linha
  const m = [
    [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa],
    [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa],
    [-sb, cb * sa, cb * ca],
  ];
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
  const row0 = m[0].map((v, i) => cy * v + sy * m[2][i]);
  const row2 = m[0].map((v, i) => -sy * v + cy * m[2][i]);
  const b = Math.asin(Math.max(-1, Math.min(1, -row2[0])));
  if (Math.abs(row2[0]) > 0.99999) return [Math.atan2(-m[1][2], m[1][1]), b, 0];
  return [Math.atan2(row2[1], row2[2]), b, Math.atan2(m[1][0], row0[0])];
}

/** Helper to rotate emitted plot parts cleanly around (cx, cz) by yaw around +Y. */
function pushRotatedPlotParts(
  target: PartBuilder,
  cx: number,
  cz: number,
  yaw: number,
  plotId: string,
  fn: (temp: PartBuilder) => void
): void {
  const temp = new PartBuilder();
  fn(temp);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const hasYaw = Math.abs(yaw) > 0.0005;
  for (const p of temp.parts) {
    if (!hasYaw) {
      target.raw({ ...p, plotId });
      continue;
    }
    const dx = p.position[0] - cx;
    const dz = p.position[2] - cz;
    const rx = p.rotation ? p.rotation[0] : 0;
    const ry = p.rotation ? p.rotation[1] : 0;
    const rz = p.rotation ? p.rotation[2] : 0;
    target.raw({
      ...p,
      plotId,
      position: [cx + dx * c + dz * s, p.position[1], cz - dx * s + dz * c],
      rotation: turnRotation([rx, ry, rz], yaw),
    });
  }
}

/** Sculpted royal Leaderboards plaza monument (zero neon, grounded at y=0.20, south-facing steps). */
function addLeaderboardMonument(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = getVisualTier(level);
  const baseY = 0.2;
  const accentCol = tier >= 4 ? KPAL.goldBright : KPAL.gold;
  const roofCol = tier >= 5 ? KPAL.citadelRoofDark : tier >= 3 ? KPAL.citadelRoofMid : KPAL.citadelRoofLight;

  // Grounded stone plinth matching foundation deck y = 0.20
  b.boxOn('LeaderPad', x, baseY, z, 17.2, 0.36, 14.8, KPAL.stoneLight);
  b.boxOn('LeaderStepA', x, baseY + 0.36, z + 5.8, 7.6, 0.34, 2.2, KPAL.stoneDark);
  b.boxOn('LeaderStepB', x, baseY + 0.7, z + 4.9, 6.2, 0.32, 1.4, KPAL.stoneMid);

  // Raised circular-feeling central dais
  b.boxOn('LeaderDais', x, baseY + 0.36, z - 0.6, 12.6, 0.66, 9.8, KPAL.stoneMid);
  // Largo o bastante para os postes de fora das duas placas não ficarem no ar
  b.boxOn('LeaderDaisTop', x, baseY + 1.02, z - 0.6, 12.5, 0.32, 8.2, KPAL.stoneLight);

  // Central sculpted royal obelisk & pedestal
  const spireH = 6.2 + Math.min(tier, 5) * 0.9;
  b.boxOn('LeaderPedestalBase', x, baseY + 1.34, z - 1.2, 4.4, 1.4, 4.0, KPAL.stoneDeep);
  b.boxOn('LeaderPedestalTrim', x, baseY + 2.74, z - 1.2, 4.8, 0.42, 4.4, accentCol);
  b.boxOn('LeaderObelisk', x, baseY + 3.16, z - 1.2, 2.6, spireH, 2.6, KPAL.stoneLight);
  b.boxOn('LeaderObeliskRoofBand', x, baseY + 3.16 + spireH * 0.48, z - 1.2, 2.9, 0.48, 2.9, roofCol);
  b.boxOn('LeaderObeliskCap', x, baseY + 3.16 + spireH, z - 1.2, 3.0, 0.6, 3.0, accentCol);
  b.boxOn('LeaderFinial', x, baseY + 3.76 + spireH, z - 1.2, 1.15, 1.8, 1.15, KPAL.goldBright);

  // Sculpted floating 8-point 3D star hovering cleanly above the obelisk apex
  // (matte satin gold in daylight, zero static neon; dynamically floats & glows at night in Viewport & Luau)
  // Perto da ponta, para a estrela ler como parte do monumento (o sobe e desce é de 0,65)
  const starY = baseY + 3.76 + spireH + 1.8 + 2.2;
  const starZ = z - 1.2;
  b.box('LeaderStarMain', x, starY, starZ, 1.85, 1.85, 0.62, KPAL.goldBright, 'smoothPlastic', {
    canCollide: false,
  });
  b.box('LeaderStarDiag', x, starY, starZ, 1.85, 1.85, 0.62, KPAL.goldBright, 'smoothPlastic', {
    canCollide: false,
    rotation: [0, 0, Math.PI / 4],
  });
  b.box('LeaderStarAxisZ', x, starY, starZ, 0.62, 1.85, 1.85, KPAL.goldBright, 'smoothPlastic', {
    canCollide: false,
    rotation: [Math.PI / 4, 0, 0],
  });

  // Twin flanking Leaderboard stone plaque tablets (Poder / Castelo / Ouro rows carved in stone & gold)
  for (const side of [-1, 1]) {
    const px = x + side * 4.4;
    const pz = z + 1.1;
    b.boxOn('LeaderPostL', px - 1.55, baseY + 1.34, pz, 0.55, 5.2, 0.72, KPAL.stoneDeep);
    b.boxOn('LeaderPostR', px + 1.55, baseY + 1.34, pz, 0.55, 5.2, 0.72, KPAL.stoneDeep);
    b.boxOn('LeaderBoardFrame', px, baseY + 2.0, pz, 3.3, 4.1, 0.58, KPAL.oakDark);
    b.boxOn('LeaderBoardSlate', px, baseY + 2.35, pz + 0.08, 2.7, 3.4, 0.52, KPAL.stoneDeep);
    b.boxOn('LeaderBoardRoof', px, baseY + 6.1, pz, 4.1, 0.55, 1.05, roofCol);
    // Gold/silver/bronze carved ranking strips
    b.boxOn('LeaderRow1', px, baseY + 4.8, pz + 0.36, 2.2, 0.42, 0.14, KPAL.goldBright);
    b.boxOn('LeaderRow2', px, baseY + 4.05, pz + 0.36, 1.95, 0.38, 0.14, KPAL.stoneLight);
    b.boxOn('LeaderRow3', px, baseY + 3.3, pz + 0.36, 1.75, 0.36, 0.14, KPAL.oakLight);
    b.boxOn('LeaderRow4', px, baseY + 2.65, pz + 0.36, 1.5, 0.3, 0.14, KPAL.stoneMid);
  }

  // Twin royal blue heraldic banners framing the south steps
  for (const side of [-1, 1]) {
    const bx = x + side * 6.8;
    const bz = z + 5.2;
    b.boxOn('LeaderFlagPole', bx, baseY + 0.36, bz, 0.4, 6.4, 0.4, KPAL.oakDark);
    b.boxOn('LeaderFlagArm', bx, baseY + 6.1, bz + 0.05, 1.7, 0.25, 0.25, accentCol);
    b.boxOn('LeaderBanner', bx, baseY + 3.4, bz + 0.22, 1.45, 2.65, 0.16, KPAL.royalBlue);
    b.boxOn('LeaderBannerTrim', bx, baseY + 3.15, bz + 0.31, 0.8, 0.8, 0.08, KPAL.goldBright);
    b.boxOn('LeaderPoleCap', bx, baseY + 6.76, bz, 0.58, 0.58, 0.58, accentCol);
  }
}

/**
 * Grand 2-story Alliance Guild Hall with readable ground-floor council interior,
 * wooden staircase, 2nd-floor mezzanine + front balcony, covered stone walkway,
 * and connected East Annex ("Cofre e Depósito da Aliança") tied to donations.
 * (Zero neon, grounded at y=0.20, south-facing porch.)
 */
function addAllianceHall(b: PartBuilder, x: number, z: number, level: number): void {
  const tier = getVisualTier(level);
  const baseY = 0.2;
  const cz = z - 1.0; // hall center Z (117.0)
  const y1 = baseY + 0.74; // 0.94: ground-floor interior top
  const h1 = 4.5; // ground-floor clear height
  const y2 = y1 + h1; // 5.44: 2nd-floor slab bottom
  const slabH = 0.42;
  const y2top = y2 + slabH; // 5.86: 2nd-floor interior top
  const h2 = 3.7 + Math.min(tier, 5) * 0.14; // 3.84..4.40: 2nd-floor wall height
  const roofBaseY = y2top + h2;
  const roofCol = tier >= 5 ? KPAL.citadelRoofDark : tier >= 3 ? KPAL.citadelRoofMid : KPAL.citadelRoofLight;
  const trimCol = tier >= 3 ? KPAL.goldBright : KPAL.gold;

  // === MAIN HALL PLINTH & GROUND FLOOR (1º ANDAR) ===
  b.boxOn('AliancaPad', x, baseY, z, 19.2, 0.36, 14.8, KPAL.stoneLight);
  b.boxOn('AliancaFloor', x, baseY + 0.36, cz, 16.4, 0.38, 10.6, KPAL.oakDark);
  // Royal blue guild runner carpet leading from entrance to council table
  b.boxOn('AliancaCarpet', x + 0.8, y1, cz + 1.3, 2.8, 0.06, 6.2, KPAL.royalBlue);
  b.boxOn('AliancaCarpetTrim', x + 0.8, y1 + 0.04, cz + 1.3, 2.2, 0.03, 5.6, trimCol);

  // Ground-floor masonry walls
  b.boxOn('AliancaWallBack', x, y1, cz - 4.85, 16.2, h1, 0.9, KPAL.stoneMid);
  b.boxOn('AliancaWallL', x - 7.65, y1, cz, 0.9, h1, 9.8, KPAL.stoneMid);
  // East ground wall split around doorway opening toward covered bridge (+X)
  b.boxOn('AliancaWallRN', x + 7.65, y1, cz - 3.3, 0.9, h1, 3.2, KPAL.stoneMid);
  b.boxOn('AliancaWallRS', x + 7.65, y1, cz + 3.3, 0.9, h1, 3.2, KPAL.stoneMid);
  b.boxOn('AliancaWallRHead', x + 7.65, y1 + 3.4, cz, 0.92, h1 - 3.4, 3.4, KPAL.stoneMid);
  // Front ground wall split around wide 5.4-stud double entrance so interior is clearly readable
  b.boxOn('AliancaWallFL', x - 5.4, y1, cz + 4.85, 5.4, h1, 0.9, KPAL.stoneLight);
  b.boxOn('AliancaWallFR', x + 5.4, y1, cz + 4.85, 5.4, h1, 0.9, KPAL.stoneLight);
  b.boxOn('AliancaWallHead', x, y1 + 3.65, cz + 4.85, 5.6, h1 - 3.65, 0.96, KPAL.stoneLight);

  // Ground-floor framed dark-glass windows flanking the doorway
  for (const side of [-1, 1]) {
    const wx = x + side * 5.3;
    b.boxOn('AliancaWinFrame', wx, y1 + 1.15, cz + 5.34, 2.3, 2.15, 0.24, KPAL.oakDark);
    b.boxOn('AliancaWinGlass', wx, y1 + 1.35, cz + 5.46, 1.75, 1.72, 0.14, KPAL.windowDark, 'smoothPlastic', {
      transparency: 0.22,
    });
  }

  // Ground-floor interior: Council War Table, map & benches
  b.boxOn('AliancaTableBase', x + 1.0, y1, cz - 0.8, 4.6, 1.25, 2.4, KPAL.oakDark);
  b.boxOn('AliancaTableTop', x + 1.0, y1 + 1.25, cz - 0.8, 5.4, 0.28, 3.0, KPAL.oakMid);
  b.boxOn('AliancaMap', x + 1.0, y1 + 1.53, cz - 0.8, 3.4, 0.08, 1.8, KPAL.canvasCream);
  b.boxOn('AliancaBenchN', x + 1.0, y1, cz - 2.9, 4.2, 0.76, 0.85, KPAL.oakDark);
  b.boxOn('AliancaBenchS', x + 1.0, y1, cz + 1.25, 4.2, 0.76, 0.85, KPAL.oakDark);
  // Subtle interior side supply rack
  b.boxOn('AliancaRack', x + 5.4, y1, cz - 3.4, 2.2, 2.6, 0.9, KPAL.oakDark);
  b.boxOn('AliancaRackGold', x + 5.4, y1 + 1.3, cz - 3.2, 1.6, 0.45, 0.5, trimCol);

  // Ground-floor interior wooden staircase rising along the West side to the 2nd floor
  const steps = 8;
  const stepH = (h1 + slabH) / steps;
  for (let i = 0; i < steps; i++) {
    const sy = y1 + i * stepH;
    const sz = cz + 2.5 - i * 0.78;
    b.boxOn('AliancaStair', x - 4.7, sy, sz, 2.6, stepH + 0.04, 0.88, i % 2 === 0 ? KPAL.oakMid : KPAL.oakLight);
  }
  b.boxOn('AliancaStairRailPost', x - 3.35, y1, cz + 2.6, 0.22, 1.6, 0.22, KPAL.oakDark);
  b.boxOn('AliancaStairRailTop', x - 3.35, y1 + 3.0, cz - 0.2, 0.24, 0.22, 6.2, KPAL.oakDark, 'smoothPlastic', {
    rotation: [0.68, 0, 0],
  });

  // === SECOND FLOOR (2º ANDAR) & MEZZANINE ===
  // Exterior stone/timber floor belt clearly separating 1º and 2º andar
  b.boxOn('AliancaFloorTrim', x, y2, cz, 17.6, 0.54, 11.4, KPAL.oakDark);
  // U-shaped mezzanine floor slab leaving open stairwell above the West-back stairs
  b.boxOn('AliancaFloor2Main', x + 2.5, y2, cz, 10.2, slabH, 9.8, KPAL.oakMid);
  b.boxOn('AliancaFloor2South', x - 4.8, y2, cz + 3.4, 4.4, slabH, 3.0, KPAL.oakMid);

  // Interior wooden balustrade guarding the stairwell opening on 2nd floor
  b.boxOn('AliancaMezzRailE', x - 2.6, y2top + 1.05, cz - 1.2, 0.22, 0.22, 5.2, KPAL.oakDark);
  b.boxOn('AliancaMezzRailS', x - 4.8, y2top + 1.05, cz + 1.9, 4.2, 0.22, 0.22, KPAL.oakDark);
  for (let i = 0; i < 4; i++) {
    b.boxOn('AliancaMezzPost', x - 2.6, y2top, cz - 3.4 + i * 1.75, 0.2, 1.1, 0.2, KPAL.oakDark);
  }

  // Second-floor masonry walls with wide balcony opening (+Z) so upper war room is visible
  b.boxOn('AliancaUpWallBack', x, y2top, cz - 4.85, 16.2, h2, 0.85, KPAL.stoneLight);
  b.boxOn('AliancaUpWallL', x - 7.65, y2top, cz, 0.85, h2, 9.8, KPAL.stoneLight);
  b.boxOn('AliancaUpWallR', x + 7.65, y2top, cz, 0.85, h2, 9.8, KPAL.stoneLight);
  b.boxOn('AliancaUpWallFL', x - 5.4, y2top, cz + 4.85, 5.4, h2, 0.85, KPAL.stoneLight);
  b.boxOn('AliancaUpWallFR', x + 5.4, y2top, cz + 4.85, 5.4, h2, 0.85, KPAL.stoneLight);
  b.boxOn('AliancaUpWallHead', x, y2top + 2.95, cz + 4.85, 5.6, Math.max(0.8, h2 - 2.95), 0.9, KPAL.stoneLight);

  // Upper floor dark-glass windows (front flanks + east gable side overlooking annex)
  for (const side of [-1, 1]) {
    const wx = x + side * 5.25;
    b.boxOn('AliancaUpWinFrame', wx, y2top + 0.95, cz + 5.32, 2.25, 2.0, 0.22, KPAL.oakDark);
    b.boxOn('AliancaUpWinGlass', wx, y2top + 1.15, cz + 5.44, 1.7, 1.6, 0.14, KPAL.windowDark, 'smoothPlastic', {
      transparency: 0.2,
    });
  }
  b.boxOn('AliancaUpSideWin', x + 8.12, y2top + 1.0, cz, 0.22, 1.9, 2.3, KPAL.oakDark);
  b.boxOn('AliancaUpSideGlass', x + 8.22, y2top + 1.2, cz, 0.14, 1.5, 1.7, KPAL.windowDark, 'smoothPlastic', {
    transparency: 0.2,
  });

  // Second-floor interior: Leader Desk, High-Back Chair, Scroll Shelf, Chest & Wall Banner
  b.boxOn('AliancaUpDesk', x + 1.6, y2top, cz - 1.1, 3.8, 1.2, 1.8, KPAL.oakDark);
  b.boxOn('AliancaUpDeskTop', x + 1.6, y2top + 1.2, cz - 1.1, 4.2, 0.22, 2.1, KPAL.oakMid);
  b.boxOn('AliancaUpDeskScroll', x + 1.2, y2top + 1.42, cz - 1.1, 1.4, 0.08, 1.0, KPAL.canvasCream);
  b.boxOn('AliancaUpChairSeat', x + 1.6, y2top, cz - 2.6, 1.4, 0.85, 1.1, KPAL.royalBlue);
  b.boxOn('AliancaUpChairBack', x + 1.6, y2top + 0.85, cz - 3.0, 1.4, 1.45, 0.28, KPAL.oakDark);
  b.boxOn('AliancaUpShelf', x - 0.8, y2top, cz - 4.05, 3.4, 2.8, 0.65, KPAL.oakDark);
  b.boxOn('AliancaUpScrolls', x - 0.8, y2top + 1.45, cz - 3.85, 2.8, 0.42, 0.36, KPAL.canvasCream);
  b.boxOn('AliancaUpChest', x + 5.6, y2top, cz - 2.8, 2.1, 1.15, 1.35, KPAL.oakDark);
  b.boxOn('AliancaUpChestGold', x + 5.6, y2top + 0.55, cz - 2.1, 0.55, 0.42, 0.14, KPAL.goldBright);
  b.boxOn('AliancaUpBanner', x + 2.5, y2top + 0.85, cz - 4.35, 1.5, 2.25, 0.12, KPAL.royalBlue);

  // === FRONT STONE PORCH (1º ANDAR) & SUPPORTED BALCONY (2º ANDAR) ===
  b.boxOn('AliancaPorch', x, baseY + 0.36, cz + 6.5, 10.2, 0.38, 2.8, KPAL.stoneDark);
  b.boxOn('AliancaStep', x, baseY + 0.36, cz + 8.1, 6.0, 0.24, 0.95, KPAL.stoneMid);
  for (const side of [-1, 1]) {
    const px = x + side * 3.8;
    b.boxOn('AliancaColBase', px, y1 - 0.2, cz + 7.1, 1.05, 0.65, 1.05, KPAL.stoneDeep);
    b.boxOn('AliancaCol', px, y1 + 0.45, cz + 7.1, 0.72, h1 - 0.45, 0.72, KPAL.stoneLight);
    // Exterior heraldic banners flanking ground doorway
    b.boxOn('AliancaBanner', x + side * 6.95, y1 + 1.4, cz + 5.5, 1.25, 2.9, 0.16, KPAL.royalBlue);
    b.boxOn('AliancaBannerGold', x + side * 6.95, y1 + 2.35, cz + 5.6, 0.6, 0.9, 0.08, trimCol);
  }

  // Open-sky 2nd-floor front balcony deck & wooden/stone balustrade railing
  b.boxOn('AliancaBalconyDeck', x, y2, cz + 6.45, 10.2, slabH, 2.8, KPAL.stoneLight);
  b.boxOn('AliancaBalconyTrim', x, y2 - 0.22, cz + 6.45, 10.5, 0.22, 3.05, KPAL.stoneDeep);
  for (const side of [-1, 1]) {
    b.boxOn('AliancaBalcPostF', x + side * 4.75, y2top, cz + 7.55, 0.56, 1.22, 0.56, KPAL.stoneDeep);
    b.boxOn('AliancaBalcRailS', x + side * 4.75, y2top + 0.9, cz + 6.25, 0.26, 0.22, 2.6, KPAL.oakDark);
    // Hang banners off the outer balcony corners so the stone porch columns stay fully visible
    b.boxOn('AliancaBalcBanner', x + side * 4.65, y2 - 1.95, cz + 7.92, 0.95, 1.9, 0.14, KPAL.royalBlue);
  }
  b.boxOn('AliancaBalcRailF', x, y2top + 0.92, cz + 7.55, 9.5, 0.26, 0.26, KPAL.oakDark);
  for (let i = -3; i <= 3; i++) {
    b.boxOn('AliancaBaluster', x + i * 1.25, y2top, cz + 7.55, 0.2, 0.96, 0.2, KPAL.stoneLight);
  }
  // Upper balcony cornice awning (high enough so interior war room stays bright & open)
  b.boxOn('AliancaBalcRoof', x, roofBaseY - 0.25, cz + 6.25, 7.2, 0.45, 2.1, roofCol);

  // Corner stone buttresses rising cleanly across both floors to roof eaves
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn(
        'AliancaButtress',
        x + sx * 8.1,
        baseY + 0.36,
        cz + sz * 5.2,
        1.25,
        h1 + slabH + h2 + 0.5,
        1.25,
        KPAL.stoneDeep
      );
    }
  }

  // Stepped navy slate gabled roof + golden alliance emblem crest
  b.boxOn('AliancaEave', x, roofBaseY, cz, 18.6, 0.72, 12.6, KPAL.oakDark);
  addPitchedRoof(b, 'AliancaRoof', x, roofBaseY + 0.72, cz, 17.6, 11.2, 3, 1.5, roofCol, roofCol, trimCol);
  b.boxOn('AliancaRidge', x, roofBaseY + 5.22, cz, 14.8, 0.68, 1.4, trimCol);

  // Sculpted shield emblem over the front gable
  b.boxOn('AliancaShieldBack', x, roofBaseY + 1.45, cz + 5.05, 2.8, 2.8, 0.42, trimCol);
  b.boxOn('AliancaShieldCore', x, roofBaseY + 1.75, cz + 5.3, 2.0, 2.1, 0.24, KPAL.royalBlue);
  b.boxOn('AliancaShieldCrossH', x, roofBaseY + 2.65, cz + 5.45, 1.35, 0.34, 0.14, KPAL.goldBright);
  b.boxOn('AliancaShieldCrossV', x, roofBaseY + 2.05, cz + 5.45, 0.34, 1.45, 0.14, KPAL.goldBright);

  // Upgraded flanking spires at Tier 3+
  if (tier >= 3) {
    for (const side of [-1, 1]) {
      const tx = x + side * 7.2;
      b.boxOn('AliancaTurret', tx, roofBaseY + 0.72, cz - 4.4, 2.6, 5.2, 2.6, KPAL.stoneLight);
      b.boxOn('AliancaTurretRoof', tx, roofBaseY + 5.92, cz - 4.4, 3.2, 1.15, 3.2, roofCol);
      b.boxOn('AliancaTurretFinial', tx, roofBaseY + 7.07, cz - 4.4, 0.7, 1.4, 0.7, KPAL.goldBright);
    }
  }

  // === CONNECTED COVERED WALKWAY BRIDGE ===
  b.boxOn('AliancaBridgeSub', x + 9.95, 0.05, cz, 4.1, 0.15, 4.8, KPAL.stoneDeep);
  b.boxOn('AliancaBridgeFloor', x + 9.95, baseY, cz, 4.1, 0.36, 4.4, KPAL.stoneLight);
  b.boxOn('AliancaBridgeBeamN', x + 9.95, y1 + 3.25, cz - 1.9, 4.2, 0.32, 0.32, KPAL.oakDark);
  b.boxOn('AliancaBridgeBeamS', x + 9.95, y1 + 3.25, cz + 1.9, 4.2, 0.32, 0.32, KPAL.oakDark);
  b.boxOn('AliancaBridgePostN', x + 10.0, baseY + 0.36, cz - 1.9, 0.36, 3.85, 0.36, KPAL.oakDark);
  b.boxOn('AliancaBridgePostS', x + 10.0, baseY + 0.36, cz + 1.9, 0.36, 3.85, 0.36, KPAL.oakDark);
  b.boxOn('AliancaBridgeRoof', x + 9.95, y1 + 3.55, cz, 4.3, 0.52, 4.8, roofCol);

  // === CONNECTED EAST ANNEX: COFRE E DEPÓSITO DA ALIANÇA (Gold & Food Donations) ===
  const ax = x + 15.8; // world x = -38.2 (pad spans -42.2 .. -34.2)
  const az = cz;
  const ah = 4.35;
  b.boxOn('AliancaAnexoSubCurb', ax, 0.0, az, 8.6, 0.2, 10.8, KPAL.stoneDeep);
  b.boxOn('AliancaAnexoPad', ax, baseY, az, 8.0, 0.36, 10.2, KPAL.stoneLight);
  b.boxOn('AliancaAnexoFloor', ax, baseY + 0.36, az, 7.2, 0.36, 8.8, KPAL.oakDark);

  // Stone walls with wide open-front vault (+Z) and west archway facing the bridge
  b.boxOn('AliancaAnexoWallBack', ax, y1, az - 4.0, 7.2, ah, 0.8, KPAL.stoneMid);
  b.boxOn('AliancaAnexoWallE', ax + 3.2, y1, az, 0.8, ah, 8.2, KPAL.stoneMid);
  // West wall split for bridge entry
  b.boxOn('AliancaAnexoWallWN', ax - 3.2, y1, az - 2.9, 0.8, ah, 2.5, KPAL.stoneMid);
  b.boxOn('AliancaAnexoWallWS', ax - 3.2, y1, az + 2.9, 0.8, ah, 2.5, KPAL.stoneMid);
  b.boxOn('AliancaAnexoWallWHead', ax - 3.2, y1 + 3.3, az, 0.82, ah - 3.3, 3.4, KPAL.stoneMid);
  // Open-front pillars & header so gold chest & grain sacks are clearly visible from outside
  b.boxOn('AliancaAnexoPillarL', ax - 2.7, y1, az + 3.9, 1.4, ah, 0.82, KPAL.stoneLight);
  b.boxOn('AliancaAnexoPillarR', ax + 2.7, y1, az + 3.9, 1.4, ah, 0.82, KPAL.stoneLight);
  b.boxOn('AliancaAnexoHead', ax, y1 + 3.25, az + 3.9, 4.4, ah - 3.25, 0.88, KPAL.stoneLight);
  // Annex entry step
  b.boxOn('AliancaAnexoStep', ax, baseY + 0.36, az + 4.85, 4.2, 0.24, 0.85, KPAL.stoneMid);

  // Annex corner buttresses
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.boxOn('AliancaAnexoButtress', ax + sx * 3.55, baseY + 0.36, az + sz * 4.25, 0.95, ah + 0.55, 0.95, KPAL.stoneDeep);
    }
  }

  // Annex interior: Golden Treasury Chest, Coin Pile, Grain Sacks, Food Crates & Ledger Desk
  // Positioned cleanly in sightline of the open south vault doorway
  b.boxOn('AliancaAnexoChest', ax + 0.35, y1, az + 0.55, 2.75, 1.25, 1.55, KPAL.oakDark);
  b.boxOn('AliancaAnexoChestBand', ax + 0.35, y1 + 0.58, az + 1.35, 2.75, 0.24, 0.14, KPAL.goldBright);
  b.boxOn('AliancaAnexoGold', ax + 0.35, y1 + 1.25, az + 0.55, 2.15, 0.48, 1.05, KPAL.goldBright);
  // Donation grain sacks & crates framing the treasury
  b.boxOn('AliancaAnexoSackA', ax - 1.4, y1, az + 1.5, 1.25, 1.15, 1.15, KPAL.canvasCream);
  b.boxOn('AliancaAnexoSackB', ax - 1.3, y1, az - 0.9, 1.15, 1.05, 1.1, KPAL.oakLight);
  b.boxOn('AliancaAnexoCrate', ax + 1.65, y1, az - 2.0, 1.55, 1.35, 1.55, KPAL.oakMid);
  b.boxOn('AliancaAnexoCrateTop', ax + 1.65, y1 + 1.35, az - 2.0, 1.3, 0.95, 1.3, KPAL.oakLight);
  // Donation ledger counter
  b.boxOn('AliancaAnexoDesk', ax + 1.45, y1, az + 2.6, 1.45, 1.05, 1.1, KPAL.oakDark);
  b.boxOn('AliancaAnexoScroll', ax + 1.45, y1 + 1.05, az + 2.6, 0.95, 0.08, 0.72, KPAL.canvasCream);

  // Annex pitched slate roof + golden treasury coin emblem
  const annexRoofY = y1 + ah;
  b.boxOn('AliancaAnexoEave', ax, annexRoofY, az, 8.8, 0.58, 10.0, KPAL.oakDark);
  b.boxOn('AliancaAnexoRoofA', ax, annexRoofY + 0.58, az, 8.0, 1.3, 8.8, roofCol);
  b.boxOn('AliancaAnexoRoofB', ax, annexRoofY + 1.88, az, 6.2, 1.2, 6.2, roofCol);
  b.boxOn('AliancaAnexoRidge', ax, annexRoofY + 3.08, az, 1.2, 0.55, 6.6, trimCol);
  b.boxOn('AliancaAnexoCrest', ax, annexRoofY + 0.95, az + 4.45, 1.55, 1.55, 0.28, trimCol);
  b.boxOn('AliancaAnexoCrestCore', ax, annexRoofY + 1.18, az + 4.6, 0.95, 1.05, 0.16, KPAL.royalBlue);

  // Upgraded cargo hoist & finials on annex at Tier 3+
  if (tier >= 3) {
    b.boxOn('AliancaAnexoHoistMast', ax + 3.0, annexRoofY + 0.58, az + 3.1, 0.48, 3.2, 0.48, KPAL.oakDark);
    b.boxOn('AliancaAnexoHoistArm', ax + 3.0, annexRoofY + 3.4, az + 4.0, 0.36, 0.34, 2.2, KPAL.goldBright);
    b.boxOn('AliancaAnexoFinialN', ax, annexRoofY + 3.63, az - 2.6, 0.52, 1.05, 0.52, KPAL.goldBright);
    b.boxOn('AliancaAnexoFinialS', ax, annexRoofY + 3.63, az + 2.6, 0.52, 1.05, 0.52, KPAL.goldBright);
  }
}

/**
 * Renders grounded low-poly timber scaffolding, amber/slate safety barrier,
 * stacked material crate, and small hoist crane around any building under
 * construction or maintenance/upgrade, guaranteed to clear actual building walls.
 */
function addConstructionOverlay(
  b: PartBuilder,
  def: PlotDefinition,
  existingLevel: number,
  targetLevel: number,
  effectiveKind: string
): void {
  const sb = getBuildingScaffoldBox(effectiveKind, Math.max(1, targetLevel));
  const x = def.x;
  const z = def.z;
  const cx = x + (sb.minX + sb.maxX) / 2;
  const cz = z + (sb.minZ + sb.maxZ) / 2;
  const spanW = sb.maxX - sb.minX;
  const spanD = sb.maxZ - sb.minZ;
  const baseY = 0.2;
  const amber: RGB = [0.89, 0.65, 0.23];
  const darkSlate: RGB = [0.21, 0.25, 0.3];
  const woodLight: RGB = [0.68, 0.52, 0.34];
  const woodDark: RGB = [0.43, 0.31, 0.19];

  // Fresh foundation pad + timber frame when constructing from an empty staked plot
  if (existingLevel <= 0) {
    b.boxOn(
      'ConstrPad',
      cx,
      baseY,
      cz,
      spanW * 0.84,
      0.65,
      spanD * 0.84,
      KPAL.stoneMid,
      'smoothPlastic'
    );
    b.boxOn(
      'ConstrFrameCore',
      cx,
      baseY + 0.65,
      cz,
      spanW * 0.58,
      Math.max(2.6, sb.poleH * 0.42),
      spanD * 0.54,
      woodLight,
      'smoothPlastic'
    );
    b.boxOn(
      'ConstrStoneBlock',
      cx - spanW * 0.18,
      baseY + 0.65,
      cz + spanD * 0.12,
      2.2,
      1.6,
      1.8,
      KPAL.stoneLight
    );
  }

  // 4 corner vertical scaffold poles strictly outside building walls & eaves
  const poleH = sb.poleH;
  const corners: Array<[number, number]> = [
    [sb.minX, sb.minZ],
    [sb.maxX, sb.minZ],
    [sb.minX, sb.maxZ],
    [sb.maxX, sb.maxZ],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [ox, oz] = corners[i];
    b.boxOn(`ConstrPole_${i}`, x + ox, baseY, z + oz, 0.54, poleH, 0.54, woodDark);
  }

  // Two levels of horizontal perimeter scaffold rails (open on south front for entrance)
  const railHeights = [Math.min(poleH - 1.2, 3.8), Math.max(4.8, poleH * 0.72)];
  for (let r = 0; r < railHeights.length; r++) {
    const ry = baseY + railHeights[r];
    b.boxOn(`ConstrRailN_${r}`, cx, ry, z + sb.minZ, spanW, 0.34, 0.36, woodLight, 'smoothPlastic', { canCollide: false });
    b.boxOn(`ConstrRailW_${r}`, x + sb.minX, ry, cz, 0.36, 0.34, spanD, woodLight, 'smoothPlastic', { canCollide: false });
    b.boxOn(`ConstrRailE_${r}`, x + sb.maxX, ry, cz, 0.36, 0.34, spanD, woodLight, 'smoothPlastic', { canCollide: false });
    // Catwalk plank strip on upper west/east sides (outside building walls)
    if (r === 1) {
      b.boxOn(`ConstrDeckW`, x + sb.minX - 0.55, ry + 0.22, cz, 1.15, 0.2, spanD * 0.94, amber, 'smoothPlastic', { canCollide: false });
      b.boxOn(`ConstrDeckE`, x + sb.maxX + 0.55, ry + 0.22, cz, 1.15, 0.2, spanD * 0.94, amber, 'smoothPlastic', { canCollide: false });
    }
  }

  // Front safety sawhorse barrier with unmistakable amber/dark-slate construction stripes
  const bz = z + sb.maxZ + 0.9;
  const bw = Math.min(8.6, spanW * 0.62);
  b.boxOn('ConstrBarrierLegL', cx - bw * 0.36, baseY, bz, 0.44, 1.65, 0.44, woodDark);
  b.boxOn('ConstrBarrierLegR', cx + bw * 0.36, baseY, bz, 0.44, 1.65, 0.44, woodDark);
  b.boxOn('ConstrBarrierBar', cx, baseY + 1.15, bz, bw, 0.74, 0.3, amber);
  for (let s = -1; s <= 1; s++) {
    b.boxOn(`ConstrStripe_${s + 1}`, cx + s * (bw * 0.26), baseY + 1.15, bz + 0.17, bw * 0.12, 0.74, 0.08, darkSlate, 'smoothPlastic', { canCollide: false });
  }

  // Side crate & timber stack beside front corners
  b.boxOn('ConstrCrate', x + sb.minX + 1.1, baseY, bz - 0.2, 1.65, 1.3, 1.5, woodLight);
  b.boxOn('ConstrBeamA', x + sb.maxX - 1.4, baseY, bz - 0.15, 2.5, 0.46, 0.7, woodDark);
  b.boxOn('ConstrBeamB', x + sb.maxX - 1.4, baseY + 0.46, bz - 0.15, 2.1, 0.42, 0.6, amber);

  // Small wooden hoist crane jib rising cleanly above the roof/right pole
  const craneH = poleH + 3.2;
  const craneZ = z + sb.minZ + spanD * 0.4;
  b.boxOn('ConstrCraneMast', x + sb.maxX, baseY + poleH * 0.6, craneZ, 0.58, craneH - poleH * 0.6, 0.58, woodDark);
  b.boxOn('ConstrCraneArm', x + sb.maxX - 2.3, baseY + craneH - 0.38, craneZ, 5.2, 0.48, 0.48, amber);
  b.boxOn('ConstrCraneHook', x + sb.maxX - 4.45, baseY + craneH - 2.4, craneZ, 0.26, 2.15, 0.26, darkSlate, 'smoothPlastic', { canCollide: false });
}

/** Dispatch helper rendering a plot's current level, empty staked plot, or construction scaffolding. */
export function addPlotStructure(
  b: PartBuilder,
  def: PlotDefinition,
  level: number,
  towerType?: TowerType,
  resourceKind?: ResourceBuildingKind,
  opts?: { locked?: boolean; constructing?: boolean; targetLevel?: number }
): void {
  b.withPlot(def.id, () => {
    const effectiveKind = def.customizableResource && resourceKind ? resourceKind : def.kind;
    if (level <= 0 && !opts?.constructing) {
      addStakedPlot(b, def, def.kind === 'tower', { locked: opts?.locked });
      return;
    }
    if (level > 0) {
      // Todo prédio olha para a rua dele (`def.yaw`). O abrigo já nasce girado.
      const turned = (fn: (t: PartBuilder) => void) =>
        pushRotatedPlotParts(b, def.x, def.z, def.yaw ?? 0, def.id, fn);
      switch (effectiveKind) {
        case 'keep':
          addTownHall(b, def.x, def.z, level);
          break;
        case 'kitchen':
          turned((t) => addKitchen(t, def.x, def.z, level));
          break;
        case 'cottage':
          addCottage(b, def.x, def.z, level, def.yaw ?? 0);
          break;
        case 'windmill':
          turned((t) => addWindmill(t, def.x, def.z, level));
          break;
        case 'greathall':
          turned((t) => addGreatHall(t, def.x, def.z, level));
          break;
        case 'sawmill':
          turned((t) => addSawmill(t, def.x, def.z, level));
          break;
        case 'smelter':
          turned((t) => addSmelter(t, def.x, def.z, level));
          break;
        case 'barracks':
          turned((t) => addBarracks(t, def.x, def.z, level));
          break;
        case 'tower':
          turned((t) => addTowerByType(t, def.x, def.z, towerType ?? 'arrow', level));
          break;
        case 'leaderboard':
          turned((t) => addLeaderboardMonument(t, def.x, def.z, level));
          break;
        case 'alliance':
          turned((t) => addAllianceHall(t, def.x, def.z, level));
          break;
      }
    }
    if (opts?.constructing) {
      pushRotatedPlotParts(b, def.x, def.z, def.yaw ?? 0, def.id, (t) =>
        addConstructionOverlay(t, def, level, opts.targetLevel ?? level + 1, effectiveKind)
      );
    }
  });
}

