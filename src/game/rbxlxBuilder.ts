import {
  buildKingdomSceneSpec,
  type PartMaterial,
  type ScenePartSpec,
  type SceneSpec,
} from './sceneSpec';
import { ROBLOX_CLOUD_TEXTURE } from './clouds';
import { createInitialKingdomState, type KingdomState } from './kingdomState';
import {
  buildKingshotClientLuau,
  buildKingshotLoadingScreenLuau,
  buildKingshotServerLuau,
} from './kingshotLuau';
import { buildKingshotPrefabsLuau } from './kingshotPrefabs';
import {
  buildWorldClientLuau,
  buildWorldDataLuau,
  buildWorldGroundModules,
  buildWorldSceneryModules,
} from './worldLuau';
import { buildGatherServerLuau } from './gatherLuau';
import { buildKingshotScreenLuau } from './screenTransition';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const r = Math.round(n * 10000) / 10000;
  return r === 0 ? '0' : String(r);
}

let _refId = 1;
function nextRef(prefix = 'RBX'): string {
  _refId += 1;
  return `${prefix}_${_refId}`;
}

/** Os dados do Mundo passam do limite de um script: viram ModuleScripts numerados. */
function worldModuleItems(prefix: string, sources: string[]): string {
  return sources
    .map(
      (source, i) => `    <Item class="ModuleScript" referent="${nextRef('MOD')}">
      <Properties>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">${prefix}${i + 1}</string>
        <ProtectedString name="Source">${escapeXml(source)}</ProtectedString>
      </Properties>
    </Item>`
    )
    .join('\n');
}

function buildRotMatrix(rot: [number, number, number] = [0, 0, 0]): number[] {
  const [rx, ry, rz] = rot;
  const cx = Math.cos(rx),
    sx = Math.sin(rx);
  const cy = Math.cos(ry),
    sy = Math.sin(ry);
  const cz = Math.cos(rz),
    sz = Math.sin(rz);

  return [
    cy * cz,
    cz * sx * sy - cx * sz,
    cx * cz * sy + sx * sz,
    cy * sz,
    cx * cz + sx * sy * sz,
    cx * sy * sz - cz * sx,
    -sy,
    cy * sx,
    cx * cy,
  ];
}

function xmlCFrame(
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0]
): string {
  const [px, py, pz] = pos;
  const [r00, r01, r02, r10, r11, r12, r20, r21, r22] = buildRotMatrix(rot);
  return `<CoordinateFrame name="CFrame">
          <X>${fmt(px)}</X><Y>${fmt(py)}</Y><Z>${fmt(pz)}</Z>
          <R00>${fmt(r00)}</R00><R01>${fmt(r01)}</R01><R02>${fmt(r02)}</R02>
          <R10>${fmt(r10)}</R10><R11>${fmt(r11)}</R11><R12>${fmt(r12)}</R12>
          <R20>${fmt(r20)}</R20><R21>${fmt(r21)}</R21><R22>${fmt(r22)}</R22>
        </CoordinateFrame>`;
}

const MATERIAL_TOKEN: Record<PartMaterial, number> = {
  smoothPlastic: 272,
  neon: 288,
  grass: 272,
  leafyGrass: 272,
};

/** Converte a forma da cena para o que o Roblox entende (o cilindro dele deita no eixo X). */
export function toRobloxGeometry(part: ScenePartSpec): {
  size: [number, number, number];
  rotation?: [number, number, number];
} {
  if (part.shape !== 'cylinder') return { size: part.size, rotation: part.rotation };
  const [d, h] = part.size;
  return { size: [h, d, d], rotation: [0, 0, Math.PI / 2] };
}

const SHAPE_TOKEN = { ball: 0, cylinder: 2 } as const;

function serializePart(part: ScenePartSpec): string {
  const geo = toRobloxGeometry(part);
  const [sx, sy, sz] = geo.size;
  const className = part.shape === 'wedge' ? 'WedgePart' : part.className;
  const shapeProp =
    part.shape === 'ball' || part.shape === 'cylinder'
      ? `<token name="shape">${SHAPE_TOKEN[part.shape]}</token>\n        `
      : '';
  const [cr, cg, cb] = part.color;
  const material = MATERIAL_TOKEN[part.material];
  const transparency = part.transparency ?? 0;

  const spawnProps =
    part.className === 'SpawnLocation'
      ? `<bool name="AllowTeamChangeOnTouch">false</bool>
        <int name="Duration">0</int>
        <bool name="Neutral">true</bool>`
      : '';

  // Folha de nuvem: a peça some e quem aparece é a textura na face de cima
  const isCloud = part.cloud !== undefined;
  const maxDim = Math.max(sx, sy, sz);
  const isNoShadowProp =
    isCloud ||
    part.name.startsWith('LampBulb') ||
    part.name.includes('WinGlass') ||
    part.name.includes('WinBack') ||
    part.name.includes('WinMull') ||
    part.name.includes('WinSill') ||
    part.name.startsWith('KitLantern') ||
    part.name.startsWith('MillLampGlow') ||
    part.name.startsWith('SawLampGlow') ||
    part.name.startsWith('GateLantern') ||
    part.name.startsWith('LeaderStar') ||
    part.name.startsWith('Flower') ||
    part.name.startsWith('Shrub') ||
    part.name.startsWith('GrassTuft') ||
    part.name.startsWith('MeadowFern') ||
    part.name.startsWith('CloverMat') ||
    part.name.startsWith('RoadStone') ||
    part.name.startsWith('LampPost') ||
    part.name.startsWith('LampCap') ||
    part.name.startsWith('LogFallen') ||
    part.name.startsWith('LogMoss') ||
    part.name.startsWith('BackRidge') ||
    part.name.startsWith('FarTree') ||
    part.name.startsWith('HighlandShelf') ||
    part.name.startsWith('Farm') ||
    part.name.startsWith('Mist') ||
    maxDim <= 2.4;
  const isFlatGround =
    !part.plotId &&
    (sy <= 0.45 || part.name.startsWith('ValleyFloor') || part.name.startsWith('ValleyHorizon'));
  // Static Workspace parts never need touch physics or click raycasts (Hit_ owns all plot clicks)
  const extraFlags = `${isNoShadowProp || isFlatGround ? '<bool name="CastShadow">false</bool>\n        ' : ''}<bool name="CanQuery">false</bool>\n        <bool name="CanTouch">false</bool>\n        `;

  return `<Item class="${className}" referent="${nextRef(part.className === 'SpawnLocation' ? 'SPAWN' : 'PART')}">
      <Properties>
        <bool name="Anchored">${part.anchored}</bool>
        ${spawnProps}
        <bool name="CanCollide">${part.canCollide}</bool>
        ${extraFlags}${shapeProp}${xmlCFrame(part.position, geo.rotation)}
        <Color3 name="Color">
          <R>${fmt(cr)}</R><G>${fmt(cg)}</G><B>${fmt(cb)}</B>
        </Color3>
        <token name="Material">${material}</token>
        <string name="Name">${escapeXml(part.name)}</string>
        <Vector3 name="size">
          <X>${fmt(sx)}</X><Y>${fmt(sy)}</Y><Z>${fmt(sz)}</Z>
        </Vector3>
        <token name="TopSurface">0</token>
        <token name="BottomSurface">0</token>
        <token name="LeftSurface">0</token>
        <token name="RightSurface">0</token>
        <token name="FrontSurface">0</token>
        <token name="BackSurface">0</token>
        <float name="Transparency">${fmt(isCloud ? 1 : transparency)}</float>
      </Properties>
      ${isCloud ? cloudTextureXml(part, transparency) : ''}
    </Item>`;
}

function cloudTextureXml(part: ScenePartSpec, transparency: number): string {
  const [sx, , sz] = part.size;
  const [r, g, b] = part.color;
  return `<Item class="Texture" referent="${nextRef('TEX')}">
        <Properties>
          <string name="Name">Nuvem</string>
          <Content name="Texture"><url>${ROBLOX_CLOUD_TEXTURE}</url></Content>
          <token name="Face">1</token>
          <float name="StudsPerTileU">${fmt(sx)}</float>
          <float name="StudsPerTileV">${fmt(sz)}</float>
          <Color3 name="Color3">
            <R>${fmt(r)}</R><G>${fmt(g)}</G><B>${fmt(b)}</B>
          </Color3>
          <float name="Transparency">${fmt(transparency)}</float>
        </Properties>
      </Item>`;
}

const MUTABLE_WALL_PREFIXES = [
  'WoodFence',
  'LowWall',
  'CastleWall',
  'GatePost',
  'GateTorch',
  'GateArch',
  'GatePortcullis',
  'GateBanner',
  'GateTower',
  'GateSpire',
  'GateFinial',
  'GateLantern',
  'Bastion',
  'Wagon',
  'Caravan',
  'WallTorch',
];

function isMutableWallPart(name: string): boolean {
  return MUTABLE_WALL_PREFIXES.some((prefix) => name.startsWith(prefix));
}

export function buildRbxlxFromSpec(spec: SceneSpec): string {
  _refId = 1;

  // Shared Workspace contains ONLY static terrain/environment (valley, mountains, trees,
  // roads, foundations, street lamps, clouds). Every player's plots, ClickDetectors, and
  // Castle-linked frontier wall are rendered purely locally from ReplicatedStorage.KingshotPrefabs
  // so no player can ever see or modify another player's Base or Terreno!
  const staticParts = spec.parts.filter((part) => !part.plotId && !isMutableWallPart(part.name));
  // Tudo que tem altura (árvores, roças, cercas, pedras, montanhas, postes) vai num grupo com
  // contorno de desenho; chão, estradas, nuvens e o capim miúdo ficam fora para o traço não virar
  // moldura no terreno nem risco preto.
  const isScenery = (name: string) =>
    /^(Pine|FarTree|Shrub|Rock|LogFallen|HorizonMtn|FlankMtn|Hay|Camp|WoodStack|Sign|Farm(Post|Rail|Crop)|Lamp(Base|Post|Collar|Cap|Finial))/.test(
      name
    );
  const scenery = staticParts.filter((part) => isScenery(part.name));
  const ground = staticParts.filter((part) => !isScenery(part.name));
  const staticXml = `${ground.map(serializePart).join('\n')}
    <Item class="Model" referent="${nextRef('SCN')}">
      <Properties>
        <string name="Name">CenarioDesenho</string>
      </Properties>
      ${scenery.map(serializePart).join('\n')}
      <Item class="Highlight" referent="${nextRef('HL')}">
        <Properties>
          <string name="Name">ContornoDesenho</string>
          <token name="DepthMode">1</token>
          <float name="FillTransparency">1</float>
          <Color3 name="OutlineColor">
            <R>0.19</R><G>0.14</G><B>0.12</B>
          </Color3>
          <float name="OutlineTransparency">0.1</float>
        </Properties>
      </Item>
    </Item>`;

  const l = spec.lighting;

  return `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <External>nil</External>
  <Item class="Workspace" referent="RBX_WORKSPACE">
    <Properties>
      <string name="Name">Workspace</string>
      <bool name="StreamingEnabled">false</bool>
    </Properties>
    ${staticXml}
  </Item>
  <Item class="Lighting" referent="RBX_LIGHTING">
    <Properties>
      <string name="Name">Lighting</string>
      <token name="Technology">4</token>
      <Color3 name="Ambient">
        <R>${fmt(l.ambient[0])}</R><G>${fmt(l.ambient[1])}</G><B>${fmt(l.ambient[2])}</B>
      </Color3>
      <float name="Brightness">${fmt(l.brightness)}</float>
      <float name="ClockTime">${fmt(l.clockTime)}</float>
      <Color3 name="ColorShift_Bottom">
        <R>0.7</R><G>0.78</G><B>0.86</B>
      </Color3>
      <Color3 name="ColorShift_Top">
        <R>0.98</R><G>0.94</G><B>0.86</B>
      </Color3>
      <float name="EnvironmentDiffuseScale">0.6</float>
      <float name="EnvironmentSpecularScale">0.32</float>
      <float name="ExposureCompensation">-0.18</float>
      <bool name="GlobalShadows">${l.globalShadows}</bool>
      <Color3 name="OutdoorAmbient">
        <R>${fmt(l.outdoorAmbient[0])}</R><G>${fmt(l.outdoorAmbient[1])}</G><B>${fmt(l.outdoorAmbient[2])}</B>
      </Color3>
      <float name="ShadowSoftness">0.28</float>
    </Properties>
    <Item class="Atmosphere" referent="${nextRef('ATM')}">
      <Properties>
        <Color3 name="Color">
          <R>${fmt(l.atmosphereColor[0])}</R><G>${fmt(l.atmosphereColor[1])}</G><B>${fmt(l.atmosphereColor[2])}</B>
        </Color3>
        <Color3 name="Decay">
          <R>${fmt(l.atmosphereDecay[0])}</R><G>${fmt(l.atmosphereDecay[1])}</G><B>${fmt(l.atmosphereDecay[2])}</B>
        </Color3>
        <float name="Density">${fmt(l.atmosphereDensity)}</float>
        <float name="Glare">0.08</float>
        <float name="Haze">0.75</float>
        <string name="Name">Atmosphere</string>
        <float name="Offset">${fmt(l.atmosphereOffset)}</float>
      </Properties>
    </Item>
    <Item class="ColorCorrectionEffect" referent="${nextRef('CC')}">
      <Properties>
        <float name="Brightness">0</float>
        <float name="Contrast">0.08</float>
        <bool name="Enabled">true</bool>
        <string name="Name">KingshotColorGrade</string>
        <float name="Saturation">0.1</float>
        <Color3 name="TintColor">
          <R>1</R><G>0.985</G><B>0.955</B>
        </Color3>
      </Properties>
    </Item>
    <Item class="BloomEffect" referent="${nextRef('BLM')}">
      <Properties>
        <bool name="Enabled">true</bool>
        <float name="Intensity">0.08</float>
        <string name="Name">KingshotBloom</string>
        <float name="Size">18</float>
        <float name="Threshold">2.2</float>
      </Properties>
    </Item>
    <Item class="SunRaysEffect" referent="${nextRef('SRY')}">
      <Properties>
        <bool name="Enabled">true</bool>
        <float name="Intensity">0.05</float>
        <string name="Name">KingshotSunRays</string>
        <float name="Spread">0.48</float>
      </Properties>
    </Item>
  </Item>
  <Item class="ReplicatedFirst" referent="RBX_RF">
    <Properties>
      <string name="Name">ReplicatedFirst</string>
    </Properties>
    <Item class="ModuleScript" referent="${nextRef('MOD')}">
      <Properties>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">KingshotTela</string>
        <ProtectedString name="Source">${escapeXml(buildKingshotScreenLuau())}</ProtectedString>
      </Properties>
    </Item>
    <Item class="LocalScript" referent="${nextRef('LSCRIPT')}">
      <Properties>
        <bool name="Disabled">false</bool>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">KingshotLoadingScreen</string>
        <token name="RunContext">0</token>
        <ProtectedString name="Source">${escapeXml(buildKingshotLoadingScreenLuau())}</ProtectedString>
      </Properties>
    </Item>
  </Item>
  <Item class="ReplicatedStorage" referent="RBX_RS">
    <Properties>
      <string name="Name">ReplicatedStorage</string>
    </Properties>
    <Item class="ModuleScript" referent="${nextRef('MOD')}">
      <Properties>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">KingshotPrefabs</string>
        <ProtectedString name="Source">${escapeXml(buildKingshotPrefabsLuau())}</ProtectedString>
      </Properties>
    </Item>
    <Item class="ModuleScript" referent="${nextRef('MOD')}">
      <Properties>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">KingshotMundoDados</string>
        <ProtectedString name="Source">${escapeXml(buildWorldDataLuau())}</ProtectedString>
      </Properties>
    </Item>
${worldModuleItems('KingshotMundoCenario', buildWorldSceneryModules())}
${worldModuleItems('KingshotMundoChao', buildWorldGroundModules())}
  </Item>
  <Item class="ServerScriptService" referent="RBX_SSS">
    <Properties>
      <string name="Name">ServerScriptService</string>
    </Properties>
    <Item class="Script" referent="${nextRef('SCRIPT')}">
      <Properties>
        <bool name="Disabled">false</bool>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">KingshotServer</string>
        <token name="RunContext">0</token>
        <ProtectedString name="Source">${escapeXml(buildKingshotServerLuau())}</ProtectedString>
      </Properties>
    </Item>
    <Item class="Script" referent="${nextRef('SCRIPT')}">
      <Properties>
        <bool name="Disabled">false</bool>
        <Content name="LinkedSource"><null></null></Content>
        <string name="Name">KingshotColeta</string>
        <token name="RunContext">0</token>
        <ProtectedString name="Source">${escapeXml(buildGatherServerLuau())}</ProtectedString>
      </Properties>
    </Item>
  </Item>
  <Item class="ServerStorage" referent="RBX_SS">
    <Properties>
      <string name="Name">ServerStorage</string>
    </Properties>
  </Item>
  <Item class="StarterPlayer" referent="RBX_SP">
    <Properties>
      <string name="Name">StarterPlayer</string>
      <float name="CharacterJumpHeight">0</float>
      <float name="CharacterJumpPower">0</float>
      <float name="CharacterWalkSpeed">0</float>
      <token name="DevComputerMovementMode">1</token>
      <token name="DevTouchMovementMode">1</token>
      <bool name="EnableMouseLockOption">false</bool>
    </Properties>
    <Item class="StarterPlayerScripts" referent="RBX_SPS">
      <Properties>
        <string name="Name">StarterPlayerScripts</string>
      </Properties>
      <Item class="LocalScript" referent="${nextRef('LSCRIPT')}">
        <Properties>
          <bool name="Disabled">false</bool>
          <Content name="LinkedSource"><null></null></Content>
          <string name="Name">KingshotClient</string>
          <token name="RunContext">0</token>
          <ProtectedString name="Source">${escapeXml(buildKingshotClientLuau())}</ProtectedString>
        </Properties>
      </Item>
      <Item class="LocalScript" referent="${nextRef('LSCRIPT')}">
        <Properties>
          <bool name="Disabled">false</bool>
          <Content name="LinkedSource"><null></null></Content>
          <string name="Name">KingshotMundo</string>
          <token name="RunContext">0</token>
          <ProtectedString name="Source">${escapeXml(buildWorldClientLuau())}</ProtectedString>
        </Properties>
      </Item>
    </Item>
  </Item>
  <Item class="StarterGui" referent="RBX_SG">
    <Properties>
      <string name="Name">StarterGui</string>
      <token name="ScreenOrientation">2</token>
    </Properties>
  </Item>
</roblox>`;
}

export function buildKingshotRbxlx(state?: KingdomState): string {
  const effective = state ?? createInitialKingdomState('starter');
  return buildRbxlxFromSpec(buildKingdomSceneSpec(effective));
}
