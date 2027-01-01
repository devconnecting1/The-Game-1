/* eslint-disable react-refresh/only-export-components -- o Mapa do Mundo reusa o desenho (toon e contorno) */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  formatCountdownClock,
  getConstructionProgress,
} from '../game/constructionTimers';
import {
  isCutawayRoofPartName,
  isHiddenUnbuiltFurniturePart,
} from '../game/buildingInteriors';
import { debugInfo, debugWarn } from '../game/debugLog';
import { isMountainRock } from '../game/overlap';
import {
  canUseFreeCamera,
  clampCameraTarget,
  FREE_CAM_BOUNDS,
  FREE_CAM_KEY_SPEED,
  FREE_CAM_MAX_DIST,
  FREE_CAM_MAX_POLAR_RAD,
  FREE_CAM_MAX_YAW_RAD,
  FREE_CAM_MIN_DIST,
  FREE_CAM_MIN_POLAR_RAD,
  FREE_CAM_SMOOTH_RATE,
  getAzimuthFromVectors,
  getPolarFromVectors,
  getZoneFromCameraTarget,
  type CameraZoneId,
} from '../game/cameraLimits';
import {
  advanceClockTime,
  advanceCloudX,
  CLOUD_CLUSTERS,
  cloudPuffs,
  computeCloudOpacity,
  formatClockTime,
  getDayNightLighting,
  getLampFactor,
  getLeaderboardStarGlow,
  getLeaderboardStarTransform,
  INITIAL_CLOCK_TIME,
  REGION_LIGHT_ANCHORS,
  REGION_STREET_LAMPS,
} from '../game/dayNightCycle';
import { addPlotStructure } from '../game/kingdomBuildingsSpec';
import type {
  BuildingKind,
  PlotDefinition,
  ResourceBuildingKind,
  TowerType,
} from '../game/kingdomState';
import { isPlotClick, PLOT_CLICK_DRAG_THRESHOLD_PX } from '../game/modalInteraction';
import type { CameraPreset, ScenePartSpec, SceneSpec } from '../game/sceneSpec';
import { PartBuilder } from '../game/sceneTypes';
import { buildCloudGeometry, createCloudAtlas, createDriftingCloud } from './cloudMeshes';

export interface ConstructionWorldBadge {
  id: string;
  targetLevel: number;
  x: number;
  y: number;
  z: number;
  startedAt: number;
  endsAt: number;
}

export interface OnboardingGroundTarget {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  /** Giro do terreno, para o aviso acompanhar a construção. */
  yaw: number;
}

export interface PreviewPlacementSpec {
  def: PlotDefinition;
  kind: BuildingKind;
  level: number;
  towerType?: TowerType;
  resourceKind?: ResourceBuildingKind;
}

interface BaseplateViewportProps {
  spec: SceneSpec;
  activePreset: CameraPreset;
  presetVersion: number;
  activeZone?: 'base' | 'terreno' | 'globais';
  isModalOpen?: boolean;
  timeJump?: { clockTime: number; version: number } | null;
  constructionBadges?: ConstructionWorldBadge[];
  onboardingTarget?: OnboardingGroundTarget | null;
  previewPlacement?: PreviewPlacementSpec | null;
  cutawayPlot?: { id: string; kind: BuildingKind; levels?: Record<string, number> } | null;
  nowMs?: number;
  onClockUpdate?: (clockTime: number) => void;
  onPickPlot?: (plotId: string) => void;
  onZoneChange?: (zone: CameraZoneId) => void;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _color = new THREE.Color();
const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _tmpSunDir = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function srgb(rgb: [number, number, number]): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

function setColorSrgb(target: THREE.Color, rgb: [number, number, number]): void {
  target.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

/** Generates a seamlessly tileable multi-octave value-noise grass texture (zero strokes, zero seams, near-white multiplier). */
function createSeamlessGrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const h = (x: number, y: number, s: number) => {
      let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const pNoise = (px: number, py: number, freq: number, seed: number) => {
      const fx = (px / size) * freq;
      const fy = (py / size) * freq;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const ux = tx * tx * (3 - 2 * tx);
      const uy = ty * ty * (3 - 2 * ty);
      const ix0 = ((x0 % freq) + freq) % freq;
      const ix1 = (ix0 + 1) % freq;
      const iy0 = ((y0 % freq) + freq) % freq;
      const iy1 = (iy0 + 1) % freq;
      const a = h(ix0, iy0, seed);
      const b = h(ix1, iy0, seed);
      const c = h(ix0, iy1, seed);
      const d = h(ix1, iy1, seed);
      return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Strictly periodic multi-octave organic meadow mottling
        const n1 = pNoise(x, y, 4, 11);
        const n2 = pNoise(x, y, 8, 29);
        const n3 = pNoise(x, y, 16, 47);
        const n4 = pNoise(x, y, 32, 71);
        const val = n1 * 0.42 + n2 * 0.28 + n3 * 0.18 + n4 * 0.12;
        const mul = 0.88 + val * 0.16; // gentle 16% organic tone variation
        const idx = (y * size + x) * 4;
        data[idx] = Math.round(250 * mul);
        data[idx + 1] = Math.round(255 * mul);
        data[idx + 2] = Math.round(244 * mul);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

/** Nuvens que andam (e a sombra delas) têm camada própria; a neblina da borda fica parada. */
function isCloudPartName(name: string): boolean {
  return name.startsWith('SkyCloud_') || name.startsWith('SkyCloudTop_') || name.startsWith('SkyShade_');
}

function isAutoLampPartName(name: string): boolean {
  return (
    name.startsWith('LampBulb_') ||
    name.startsWith('MillLampGlow') ||
    name.startsWith('SawLampGlow') ||
    name.startsWith('KitLantern') ||
    name.startsWith('GateLantern')
  );
}

function isLeaderStarPartName(name: string): boolean {
  return name.startsWith('LeaderStar');
}

function makeSkyDome(
  topRgb: [number, number, number],
  horizonRgb: [number, number, number]
): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const geo = new THREE.SphereGeometry(950, 28, 18);
  const uniforms: Record<string, THREE.IUniform> = {
    topColor: { value: srgb(topRgb) },
    horizonColor: { value: srgb(horizonRgb) },
    starOpacity: { value: 0.0 },
    sunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
    sunDiscOpacity: { value: 1.0 },
    moonDiscOpacity: { value: 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform float starOpacity;
      uniform vec3 sunDir;
      uniform float sunDiscOpacity;
      uniform float moonDiscOpacity;
      varying vec3 vWorldPos;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        float t = clamp(pow(max(h, 0.0), 0.55), 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, t);

        if (starOpacity > 0.01 && h > 0.04) {
          vec3 grid = floor(dir * 130.0);
          float rnd = hash31(grid);
          if (rnd > 0.992) {
            float fade = smoothstep(0.04, 0.28, h);
            float twinkle = 0.72 + 0.28 * fract(rnd * 17.3);
            col += vec3(0.88, 0.92, 1.0) * starOpacity * fade * twinkle * 0.95;
          }
        }

        float dotLight = max(dot(dir, normalize(sunDir)), 0.0);
        if (sunDiscOpacity > 0.01) {
          float halo = pow(dotLight, 24.0) * 0.35 + pow(dotLight, 260.0) * 0.9;
          col += vec3(1.0, 0.92, 0.74) * halo * sunDiscOpacity;
        }
        if (moonDiscOpacity > 0.01) {
          float mHalo = pow(dotLight, 36.0) * 0.2 + smoothstep(0.9985, 0.9994, dotLight) * 0.95;
          col += vec3(0.82, 0.89, 1.0) * mHalo * moonDiscOpacity;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

/** Rampa unitária igual à WedgePart do Roblox: alta em +Z, descendo para -Z. */
function createWedgeGeometry(): THREE.BufferGeometry {
  const a = [-0.5, -0.5, -0.5];
  const b = [0.5, -0.5, -0.5];
  const c = [0.5, -0.5, 0.5];
  const d = [-0.5, -0.5, 0.5];
  const e = [-0.5, 0.5, 0.5];
  const f = [0.5, 0.5, 0.5];
  const tris = [
    a, b, c, a, c, d, // base
    d, c, f, d, f, e, // fundo (+Z)
    a, e, f, a, f, b, // rampa
    a, d, e, // lado -X
    b, f, c, // lado +X
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

type ShapeGeometries = Record<'box' | 'wedge' | 'cylinder' | 'ball', THREE.BufferGeometry>;

export function createShapeGeometries(): ShapeGeometries {
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    wedge: createWedgeGeometry(),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    ball: new THREE.SphereGeometry(0.5, 16, 12),
  };
}

/** Três degraus de luz: é o que dá o sombreado chapado de desenho. */
export function createToonRamp(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([180, 222, 255]), 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export const INK_COLOR = 0x35271f;
export const TOON_SUN = 0.9;
export const TOON_FILL = 1.55;

/** Espessura do traço em studs; 0 = peça sem contorno (detalhe miúdo ou chão). */
function inkThickness(p: ScenePartSpec): number {
  const [sx, sy, sz] = p.size;
  const maxDim = Math.max(sx, sy, sz);
  if (maxDim < 1.1 || sy <= 0.45) return 0;
  // Montanhas sem traço: cada rocha é montada com várias peças e as emendas apareceriam
  if (isMountainRock(p.name)) return 0;
  if (p.name.startsWith('Valley') || p.name.startsWith('Foothill')) return 0;
  // Capim, samambaia e trevo são miúdos demais: o traço viraria risco preto
  if (/^(GrassTuft|MeadowFern|CloverMat)/.test(p.name)) return 0;
  // Pinheiro: traço fino, senão as emendas das rampas escurecem a árvore de longe
  if (/^(PineT|FarTree)/.test(p.name)) return 0.05;
  return Math.min(0.13, Math.max(0.05, Math.min(sx, sy, sz) * 0.1));
}

/** Contorno por casco invertido: a mesma peça um pouco maior, vista só por trás. */
export function buildInkOutline(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  parts: ScenePartSpec[]
): THREE.InstancedMesh {
  const grown = parts.map((p): ScenePartSpec => {
    const t = inkThickness(p) * 2;
    return { ...p, size: [p.size[0] + t, p.size[1] + t, p.size[2] + t] };
  });
  return buildInstancedBucket(geo, mat, grown, false, false);
}

export function buildInstancedBucket(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  parts: ScenePartSpec[],
  castShadow: boolean,
  receiveShadow: boolean
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, parts.length);
  im.castShadow = castShadow;
  im.receiveShadow = receiveShadow;
  const plotIds: Array<string | undefined> = new Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    plotIds[i] = p.plotId;
    _pos.set(p.position[0], p.position[1], p.position[2]);
    _scale.set(p.size[0], p.size[1], p.size[2]);
    if (p.rotation) {
      _euler.set(p.rotation[0], p.rotation[1], p.rotation[2], 'ZYX');
      _quat.setFromEuler(_euler);
    } else {
      _quat.identity();
    }
    _mat4.compose(_pos, _quat, _scale);
    im.setMatrixAt(i, _mat4);
    _color.setRGB(p.color[0], p.color[1], p.color[2], THREE.SRGBColorSpace);
    im.setColorAt(i, _color);
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  im.userData.plotIds = plotIds;
  return im;
}

interface CloudClusterRuntime {
  group: THREE.Group;
  body: THREE.MeshBasicMaterial;
  shade: THREE.MeshBasicMaterial;
  dispose: () => void;
  x: number;
  z: number;
  speed: number;
}

export const BaseplateViewport: React.FC<BaseplateViewportProps> = ({
  spec,
  activePreset,
  presetVersion,
  activeZone = 'base',
  isModalOpen = false,
  timeJump = null,
  onClockUpdate,
  onPickPlot,
  onZoneChange,
  constructionBadges = [],
  onboardingTarget = null,
  previewPlacement = null,
  cutawayPlot = null,
  nowMs = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const specRef = useRef<SceneSpec>(spec);
  const presetRef = useRef<CameraPreset>(activePreset);
  const onPickRef = useRef(onPickPlot);
  const onZoneChangeRef = useRef(onZoneChange);
  const onClockUpdateRef = useRef(onClockUpdate);
  const activeZoneRef = useRef<CameraZoneId>(activeZone);
  const isModalOpenRef = useRef(isModalOpen);
  const badgesRef = useRef<ConstructionWorldBadge[]>(constructionBadges);
  const onboardingTargetRef = useRef<OnboardingGroundTarget | null>(onboardingTarget);
  const previewPlacementRef = useRef<PreviewPlacementSpec | null>(previewPlacement);
  const cutawayPlotRef = useRef<{ id: string; kind: BuildingKind; levels?: Record<string, number> } | null>(
    cutawayPlot
  );
  const badgeElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const projectBadgesFnRef = useRef<(() => void) | null>(null);
  const syncOnboardingFnRef = useRef<(() => void) | null>(null);
  const syncPreviewGhostFnRef = useRef<(() => void) | null>(null);
  const transitionFnRef = useRef<((preset: CameraPreset) => void) | null>(null);
  const syncConstraintsFnRef = useRef<(() => void) | null>(null);
  const rebuildFnRef = useRef<((nextSpec: SceneSpec) => void) | null>(null);
  const setClockFnRef = useRef<((clockTime: number) => void) | null>(null);
  const firstPresetRef = useRef(true);
  const firstSpecRef = useRef(true);
  const prevCutKeyRef = useRef<string>('');

  useEffect(() => {
    badgesRef.current = constructionBadges;
    projectBadgesFnRef.current?.();
  }, [constructionBadges]);

  useEffect(() => {
    onboardingTargetRef.current = onboardingTarget;
    syncOnboardingFnRef.current?.();
  }, [onboardingTarget]);

  useEffect(() => {
    previewPlacementRef.current = previewPlacement;
    syncPreviewGhostFnRef.current?.();
  }, [previewPlacement]);

  useEffect(() => {
    cutawayPlotRef.current = cutawayPlot;
    const nextKey = cutawayPlot
      ? `${cutawayPlot.id}:${cutawayPlot.kind}:${JSON.stringify(cutawayPlot.levels ?? {})}`
      : '';
    if (prevCutKeyRef.current !== nextKey) {
      prevCutKeyRef.current = nextKey;
      rebuildFnRef.current?.(specRef.current);
    }
  }, [cutawayPlot]);

  useEffect(() => {
    onPickRef.current = onPickPlot;
  }, [onPickPlot]);

  useEffect(() => {
    onZoneChangeRef.current = onZoneChange;
  }, [onZoneChange]);

  useEffect(() => {
    onClockUpdateRef.current = onClockUpdate;
  }, [onClockUpdate]);

  useEffect(() => {
    activeZoneRef.current = activeZone;
    syncConstraintsFnRef.current?.();
  }, [activeZone]);

  useEffect(() => {
    isModalOpenRef.current = isModalOpen;
    syncConstraintsFnRef.current?.();
  }, [isModalOpen]);

  useEffect(() => {
    specRef.current = spec;
    if (firstSpecRef.current) {
      firstSpecRef.current = false;
      return;
    }
    rebuildFnRef.current?.(spec);
  }, [spec]);

  useEffect(() => {
    presetRef.current = activePreset;
    if (firstPresetRef.current) {
      firstPresetRef.current = false;
      return;
    }
    transitionFnRef.current?.(activePreset);
  }, [activePreset, presetVersion]);

  useEffect(() => {
    if (!timeJump) return;
    setClockFnRef.current?.(timeJump.clockTime);
  }, [timeJump]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const host = container;
    const initialSpec = specRef.current;

    const isSw = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Celular e tablet: menos pixels e sombra menor para não travar
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.shadowMap.enabled = initialSpec.lighting.globalShadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Sem curva de filme: as cores chapadas saem como foram escolhidas (visual de desenho)
    renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(renderer.domElement);
    const onWebglLost = (e: Event) => {
      e.preventDefault();
      debugWarn('WebGL', 'Contexto WebGL perdido (webglcontextlost). Aguardando restauração.');
    };
    const onWebglRestored = () => {
      debugInfo('WebGL', 'Contexto WebGL restaurado.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onWebglLost);
    renderer.domElement.addEventListener('webglcontextrestored', onWebglRestored);

    const scene = new THREE.Scene();
    const initCycle = getDayNightLighting(INITIAL_CLOCK_TIME);
    const horizon = srgb(initCycle.skyHorizon);
    scene.background = horizon.clone();
    const fog = new THREE.FogExp2(horizon.getHex(), initCycle.fogDensity);
    scene.fog = fog;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.25;
    pmrem.dispose();

    const { mesh: sky, uniforms: skyUniforms } = makeSkyDome(
      initCycle.skyTop,
      initCycle.skyHorizon
    );
    scene.add(sky);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      2.0,
      1800
    );
    camera.position.set(...presetRef.current.position);

    const geralPreset = initialSpec.cameraPresets[0];
    const baseAzimuth = getAzimuthFromVectors(geralPreset.position, geralPreset.target);
    const savedFreePos = new THREE.Vector3(...presetRef.current.position);
    const savedFreeTarget = new THREE.Vector3(...presetRef.current.target);
    let wasModalOpen = isModalOpenRef.current;
    let isFocusedOnModal = false;
    let lastReportedZone: CameraZoneId = getZoneFromCameraTarget(
      presetRef.current.target[0],
      presetRef.current.target[2]
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...presetRef.current.target);
    controls.enableDamping = !isSw;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.48;
    controls.panSpeed = 1.05;
    controls.zoomSpeed = 1.05;
    controls.screenSpacePanning = false;
    // Zoom no ponto entre os dedos (ou sob o mouse), como no Roblox e no Mundo
    controls.zoomToCursor = true;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    const relaxOrbitConstraints = () => {
      controls.minAzimuthAngle = -Infinity;
      controls.maxAzimuthAngle = Infinity;
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = Math.PI;
      controls.minDistance = 12;
      controls.maxDistance = 360;
    };

    const applyOrbitConstraints = () => {
      const freeAllowed = canUseFreeCamera(isModalOpenRef.current);
      if (freeAllowed) {
        controls.enablePan = true;
        controls.enableZoom = true;
        controls.enableRotate = true;
        controls.minAzimuthAngle = -FREE_CAM_MAX_YAW_RAD;
        controls.maxAzimuthAngle = FREE_CAM_MAX_YAW_RAD;
        controls.minPolarAngle = FREE_CAM_MIN_POLAR_RAD;
        controls.maxPolarAngle = FREE_CAM_MAX_POLAR_RAD;
        controls.minDistance = FREE_CAM_MIN_DIST;
        controls.maxDistance = FREE_CAM_MAX_DIST;
      } else {
        controls.enablePan = false;
        controls.enableZoom = false;
        controls.enableRotate = false;
        relaxOrbitConstraints();
      }
    };

    const clampFreeCamTargetAndShift = () => {
      if (isModalOpenRef.current || transitioning) return;
      const clamped = clampCameraTarget(controls.target.x, controls.target.z);
      const dx = clamped.x - controls.target.x;
      const dz = clamped.z - controls.target.z;
      const dy = FREE_CAM_BOUNDS.targetY - controls.target.y;
      if (dx !== 0 || dz !== 0 || Math.abs(dy) > 1e-4) {
        controls.target.x = clamped.x;
        controls.target.y = FREE_CAM_BOUNDS.targetY;
        controls.target.z = clamped.z;
        camera.position.x += dx;
        camera.position.y += dy;
        camera.position.z += dz;
      }
    };

    const syncDetectedZone = () => {
      if (isModalOpenRef.current || isFocusedOnModal) return;
      const detected = getZoneFromCameraTarget(controls.target.x, controls.target.z);
      if (detected !== lastReportedZone) {
        lastReportedZone = detected;
        activeZoneRef.current = detected;
        onZoneChangeRef.current?.(detected);
      }
    };

    applyOrbitConstraints();
    controls.update();

    // Dynamic 20-minute Day/Night lighting rig (10 min day + 10 min readable moonlit night)
    const hemi = new THREE.HemisphereLight(
      srgb(initCycle.hemiSkyColor),
      srgb(initCycle.hemiGroundColor),
      initCycle.hemiIntensity * TOON_FILL
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      srgb(initCycle.sunColor),
      initCycle.sunIntensity * TOON_SUN
    );
    sun.position.set(...initCycle.sunPosition);
    sun.castShadow = initialSpec.lighting.globalShadows;
    const mapSz = isSw || isTouch ? 1024 : 2048;
    sun.shadow.mapSize.set(mapSz, mapSz);
    sun.shadow.camera.left = -195;
    sun.shadow.camera.right = 195;
    sun.shadow.camera.top = 195;
    sun.shadow.camera.bottom = -195;
    sun.shadow.camera.near = 25;
    sun.shadow.camera.far = 520;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.5;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(srgb(initCycle.rimColor), initCycle.rimIntensity);
    rim.position.set(-100, 70, -120);
    scene.add(rim);

    const shapeGeos = createShapeGeometries();
    const unitBoxGeo = shapeGeos.box;
    const toonRamp = createToonRamp();
    const inkMat = new THREE.MeshBasicMaterial({ color: INK_COLOR, side: THREE.BackSide });
    const partsGroup = new THREE.Group();
    scene.add(partsGroup);
    let bucketDisposables: Array<{ dispose: () => void }> = [];
    let pickableMeshes: THREE.InstancedMesh[] = [];
    let neonMat: THREE.MeshBasicMaterial | null = null;
    let lampBulbMat: THREE.MeshStandardMaterial | null = null;
    // Dedicated animated group for the floating Global Leaderboard star
    const starHaloGeo = new THREE.SphereGeometry(1.52, 18, 12);
    let starGroup: THREE.Group | null = null;
    let starBaseY = 0;
    let starMat: THREE.MeshStandardMaterial | null = null;
    let starHaloMat: THREE.MeshBasicMaterial | null = null;
    let starHaloMesh: THREE.Mesh | null = null;
    let starLight: THREE.PointLight | null = null;
    let starElapsed = 0;

    // Small curated pool of weak, wide-radius warm PointLights (globalized night wash, zero harsh hotspots)
    const regionLights: THREE.PointLight[] = REGION_LIGHT_ANCHORS.map(([lx, ly, lz]) => {
      const pl = new THREE.PointLight(0xffcf8f, 0, 76, 1.15);
      pl.position.set(lx, ly, lz);
      pl.castShadow = false;
      scene.add(pl);
      return pl;
    });

    // Poça de luz quente no chão sob cada poste: barata (um só desenho) e sem luz extra
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 64;
    const glowCtx = glowCanvas.getContext('2d');
    if (glowCtx) {
      const g = glowCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255, 150, 50, 1)');
      g.addColorStop(0.45, 'rgba(255, 125, 35, 0.45)');
      g.addColorStop(1, 'rgba(255, 115, 30, 0)');
      glowCtx.fillStyle = g;
      glowCtx.fillRect(0, 0, 64, 64);
    }
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const glowGeo = new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2);
    const glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, REGION_STREET_LAMPS.length);
    REGION_STREET_LAMPS.forEach((lamp, i) => {
      glowMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(lamp.x, 0.42, lamp.z));
    });
    glowMesh.renderOrder = 2;
    scene.add(glowMesh);
    let windowMat: THREE.MeshToonMaterial | null = null;

    // Dedicated lower drifting cloud layer (excluded from picking & shadows; auto-fades over buildings)
    const cloudLayer = new THREE.Group();
    scene.add(cloudLayer);
    const cloudAtlas = createCloudAtlas();
    const clouds: CloudClusterRuntime[] = CLOUD_CLUSTERS.map((c) => {
      // Alturas do grupo: a nuvem a c.y e a sombra logo acima do gramado
      const cloud = createDriftingCloud(cloudAtlas, cloudPuffs(c), c.y, 0.7);
      cloud.group.position.set(c.x, 0, c.z);
      cloud.body.opacity = cloud.shade.opacity = computeCloudOpacity(c.x, c.z);
      cloudLayer.add(cloud.group);
      return { ...cloud, x: c.x, z: c.z, speed: c.speed };
    });

    const addShapeBuckets = (
      parts: ScenePartSpec[],
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow: boolean
    ): THREE.InstancedMesh[] => {
      const byShape = new Map<keyof ShapeGeometries, ScenePartSpec[]>();
      for (const p of parts) {
        const key = p.shape ?? 'box';
        const list = byShape.get(key) ?? [];
        list.push(p);
        byShape.set(key, list);
      }
      return Array.from(byShape, ([key, list]) => {
        const im = buildInstancedBucket(shapeGeos[key], mat, list, castShadow, receiveShadow);
        partsGroup.add(im);
        const inked = list.filter((p) => inkThickness(p) > 0 && (p.transparency ?? 0) === 0);
        if (castShadow && inked.length > 0) {
          partsGroup.add(buildInkOutline(shapeGeos[key], inkMat, inked));
        }
        return im;
      });
    };

    const populateScene = (activeSpec: SceneSpec) => {
      while (partsGroup.children.length > 0) {
        partsGroup.remove(partsGroup.children[0]);
      }
      for (const m of bucketDisposables) m.dispose();
      bucketDisposables = [];
      pickableMeshes = [];
      neonMat = null;
      windowMat = null;
      lampBulbMat = null;
      if (starGroup) {
        if (starLight) starLight.dispose();
        starGroup.parent?.remove(starGroup);
        starGroup = null;
      }
      starMat = null;
      starHaloMat = null;
      starHaloMesh = null;
      starLight = null;

      const solidTall: ScenePartSpec[] = [];
      const solidFlat: ScenePartSpec[] = [];
      const grassParts: ScenePartSpec[] = [];
      const neonParts: ScenePartSpec[] = [];
      const lampBulbParts: ScenePartSpec[] = [];
      const windowParts: ScenePartSpec[] = [];
      const mistParts: ScenePartSpec[] = [];
      const sheetParts: ScenePartSpec[] = [];
      const starParts: ScenePartSpec[] = [];
      const transparentBuckets = new Map<string, ScenePartSpec[]>();

      const cut = cutawayPlotRef.current;
      for (const p of activeSpec.parts) {
        if (isCloudPartName(p.name)) continue;
        if (cut && p.plotId === cut.id) {
          if (isCutawayRoofPartName(cut.kind, p.name)) continue;
          if (isHiddenUnbuiltFurniturePart(cut.kind, p.name, cut.levels ?? {})) continue;
        }
        // Tufos de nuvem da borda (parados): textura própria
        if (p.cloud !== undefined) {
          sheetParts.push(p);
          continue;
        }
        if (p.name.startsWith('Mist')) {
          mistParts.push(p);
          continue;
        }
        if (isLeaderStarPartName(p.name)) {
          starParts.push(p);
          continue;
        }
        if (isAutoLampPartName(p.name)) {
          lampBulbParts.push(p);
          continue;
        }
        const tr = p.transparency ?? 0;
        if ((p.name.includes('WinBack') || p.name.includes('WinGlass')) && tr <= 0.001 && p.material !== 'neon') {
          windowParts.push(p);
          continue;
        }
        if (tr > 0.001) {
          const key = String(Math.round(tr * 100) / 100);
          const list = transparentBuckets.get(key) ?? [];
          list.push(p);
          transparentBuckets.set(key, list);
        } else if (p.material === 'neon') {
          neonParts.push(p);
        } else if (p.material === 'grass' || p.material === 'leafyGrass') {
          grassParts.push(p);
        } else if (p.size[1] > 0.45 && p.name !== 'ValleyFloor' && p.name !== 'ValleyHorizon') {
          solidTall.push(p);
        } else {
          solidFlat.push(p);
        }
      }

      if (grassParts.length > 0) {
        const baseGrassTex = createSeamlessGrassTexture();
        baseGrassTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        bucketDisposables.push(baseGrassTex);
        for (const p of grassParts) {
          const geo = new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]);
          const uv = geo.getAttribute('uv');
          const tileSize = p.material === 'leafyGrass' ? 68 : 48;
          const repX = Math.max(1, p.size[0] / tileSize);
          const repZ = Math.max(1, p.size[2] / tileSize);
          // Scale top/bottom faces (+Y/-Y) in world studs so grass grain stays consistent everywhere
          for (let i = 0; i < uv.count; i++) {
            const u = uv.getX(i);
            const v = uv.getY(i);
            uv.setXY(i, u * repX, v * repZ);
          }
          uv.needsUpdate = true;
          const mat = new THREE.MeshToonMaterial({
            color: srgb(p.color),
            map: baseGrassTex,
            gradientMap: toonRamp,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(p.position[0], p.position[1], p.position[2]);
          if (p.rotation) {
            mesh.rotation.set(p.rotation[0], p.rotation[1], p.rotation[2], 'ZYX');
          }
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          partsGroup.add(mesh);
          bucketDisposables.push(geo, mat);
        }
      }

      if (solidTall.length > 0) {
        const matTall = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp });
        bucketDisposables.push(matTall);
        pickableMeshes.push(...addShapeBuckets(solidTall, matTall, true, true));
      }

      if (solidFlat.length > 0) {
        const matFlat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp });
        bucketDisposables.push(matFlat);
        pickableMeshes.push(...addShapeBuckets(solidFlat, matFlat, false, true));
      }

      if (neonParts.length > 0) {
        neonMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          toneMapped: false,
        });
        bucketDisposables.push(neonMat);
        addShapeBuckets(neonParts, neonMat, false, false);
      }

      if (windowParts.length > 0) {
        windowMat = new THREE.MeshToonMaterial({
          color: 0xffffff,
          gradientMap: toonRamp,
          emissive: 0xffa84a,
          emissiveIntensity: 0,
        });
        bucketDisposables.push(windowMat);
        pickableMeshes.push(...addShapeBuckets(windowParts, windowMat, false, false));
      }

      if (lampBulbParts.length > 0) {
        lampBulbMat = new THREE.MeshStandardMaterial({
          color: 0xd8cdb4,
          emissive: 0xffc878,
          emissiveIntensity: 0,
          roughness: 0.35,
          metalness: 0.0,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        });
        bucketDisposables.push(lampBulbMat);
        const im = buildInstancedBucket(unitBoxGeo, lampBulbMat, lampBulbParts, false, false);
        im.renderOrder = 3;
        partsGroup.add(im);
      }

      // Neblina: só a face de cima, sem lados nem sombra, para não aparecerem riscos
      const mistLayers = new Map<string, ScenePartSpec[]>();
      for (const p of mistParts) {
        const key = `${p.shape ?? 'box'}:${p.transparency ?? 0}`;
        mistLayers.set(key, [...(mistLayers.get(key) ?? []), p]);
      }
      for (const list of mistLayers.values()) {
        const flat = list[0].shape === 'cylinder' ? new THREE.CircleGeometry(0.5, 40) : new THREE.PlaneGeometry(1, 1);
        flat.rotateX(-Math.PI / 2);
        const matMist = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 1,
          metalness: 0,
          transparent: true,
          opacity: 1 - (list[0].transparency ?? 0),
          depthWrite: false,
        });
        bucketDisposables.push(flat, matMist);
        const im = buildInstancedBucket(flat, matMist, list, false, false);
        im.renderOrder = 2;
        partsGroup.add(im);
      }

      if (sheetParts.length > 0) {
        const sheetGeo = buildCloudGeometry(
          sheetParts.map((p) => ({
            x: p.position[0],
            y: p.position[1],
            z: p.position[2],
            w: p.size[0],
            d: p.size[2],
            yaw: p.rotation?.[1] ?? 0,
            alpha: 1 - (p.transparency ?? 0),
            variant: p.cloud ?? 0,
            color: p.color,
          }))
        );
        const sheetMat = new THREE.MeshLambertMaterial({
          map: cloudAtlas,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
        });
        bucketDisposables.push(sheetGeo, sheetMat);
        const sheets = new THREE.Mesh(sheetGeo, sheetMat);
        sheets.renderOrder = 3;
        partsGroup.add(sheets);
      }

      for (const [trKey, list] of transparentBuckets.entries()) {
        const tr = Number(trKey);
        const matTr = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.18,
          metalness: 0.05,
          transparent: true,
          opacity: 1 - tr,
          depthWrite: false,
        });
        bucketDisposables.push(matTr);
        for (const im of addShapeBuckets(list, matTr, false, true)) im.renderOrder = 2;
      }

      if (starParts.length > 0) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (const sp of starParts) {
          sx += sp.position[0];
          sy += sp.position[1];
          sz += sp.position[2];
        }
        sx /= starParts.length;
        sy /= starParts.length;
        sz /= starParts.length;
        starBaseY = sy;

        const grp = new THREE.Group();
        grp.position.set(sx, sy, sz);

        // Matte/satin brushed gold in daytime (zero glow); softly warm only at dusk/night
        starMat = new THREE.MeshStandardMaterial({
          color: 0xeec258,
          emissive: 0xd8b470,
          emissiveIntensity: 0,
          roughness: 0.34,
          metalness: 0.48,
        });
        bucketDisposables.push(starMat);

        for (const sp of starParts) {
          const m = new THREE.Mesh(unitBoxGeo, starMat);
          m.position.set(sp.position[0] - sx, sp.position[1] - sy, sp.position[2] - sz);
          m.scale.set(sp.size[0], sp.size[1], sp.size[2]);
          if (sp.rotation) {
            m.rotation.set(sp.rotation[0], sp.rotation[1], sp.rotation[2], 'ZYX');
          }
          m.castShadow = false;
          m.receiveShadow = false;
          grp.add(m);
        }

        // Subtle night-only additive halo around the floating star
        starHaloMat = new THREE.MeshBasicMaterial({
          color: 0xffe28a,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        });
        bucketDisposables.push(starHaloMat);
        starHaloMesh = new THREE.Mesh(starHaloGeo, starHaloMat);
        starHaloMesh.visible = false;
        starHaloMesh.renderOrder = 3;
        grp.add(starHaloMesh);

        // Single unshadowed soft warm PointLight active strictly at dusk/night (balanced with other lamps)
        starLight = new THREE.PointLight(0xffd69a, 0, 18, 1.8);
        starLight.castShadow = false;
        starLight.visible = false;
        grp.add(starLight);

        const tr = getLeaderboardStarTransform(starElapsed);
        grp.position.y = starBaseY + tr.offsetY;
        grp.rotation.y = tr.yawRad;

        partsGroup.add(grp);
        starGroup = grp;
      }
    };

    populateScene(initialSpec);

    // === Glowing/blinking golden hollow square indicator around mandatory onboarding plot ===
    const onboardingGroup = new THREE.Group();
    onboardingGroup.name = 'OnboardingGroundIndicator';
    onboardingGroup.visible = false;
    const obCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffd23f,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const obHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const obCornerMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    });
    const obEdges = {
      north: new THREE.Mesh(unitBoxGeo, obCoreMat),
      south: new THREE.Mesh(unitBoxGeo, obCoreMat),
      west: new THREE.Mesh(unitBoxGeo, obCoreMat),
      east: new THREE.Mesh(unitBoxGeo, obCoreMat),
      haloNorth: new THREE.Mesh(unitBoxGeo, obHaloMat),
      haloSouth: new THREE.Mesh(unitBoxGeo, obHaloMat),
      haloWest: new THREE.Mesh(unitBoxGeo, obHaloMat),
      haloEast: new THREE.Mesh(unitBoxGeo, obHaloMat),
      corners: Array.from({ length: 8 }, () => new THREE.Mesh(unitBoxGeo, obCornerMat)),
    };
    Object.values(obEdges).forEach((entry) => {
      if (Array.isArray(entry)) {
        entry.forEach((m) => onboardingGroup.add(m));
      } else {
        onboardingGroup.add(entry);
      }
    });
    scene.add(onboardingGroup);

    const layoutOnboardingIndicator = () => {
      const target = onboardingTargetRef.current;
      if (!target) {
        onboardingGroup.visible = false;
        host.dataset.onboardingTarget = '';
        return;
      }
      onboardingGroup.visible = true;
      onboardingGroup.position.set(target.x, 0, target.z);
      onboardingGroup.rotation.y = target.yaw;
      host.dataset.onboardingTarget = target.id;
      const w = target.w + 1.5;
      const d = target.d + 1.5;
      const thick = 0.85;
      const hCore = 0.16;
      const yCore = 0.32;

      obEdges.north.position.set(0, yCore, -d / 2);
      obEdges.north.scale.set(w + thick, hCore, thick);
      obEdges.south.position.set(0, yCore, d / 2);
      obEdges.south.scale.set(w + thick, hCore, thick);
      obEdges.west.position.set(-w / 2, yCore, 0);
      obEdges.west.scale.set(thick, hCore, d - thick);
      obEdges.east.position.set(w / 2, yCore, 0);
      obEdges.east.scale.set(thick, hCore, d - thick);

      const hw = target.w + 3.0;
      const hd = target.d + 3.0;
      const hThick = 1.85;
      const yHalo = 0.25;
      obEdges.haloNorth.position.set(0, yHalo, -hd / 2);
      obEdges.haloNorth.scale.set(hw + hThick, 0.08, hThick);
      obEdges.haloSouth.position.set(0, yHalo, hd / 2);
      obEdges.haloSouth.scale.set(hw + hThick, 0.08, hThick);
      obEdges.haloWest.position.set(-hw / 2, yHalo, 0);
      obEdges.haloWest.scale.set(hThick, 0.08, hd - hThick);
      obEdges.haloEast.position.set(hw / 2, yHalo, 0);
      obEdges.haloEast.scale.set(hThick, 0.08, hd - hThick);

      const cLen = 3.2;
      const cThick = 1.15;
      const cH = 0.32;
      const yC = 0.4;
      const cornersMeta: Array<[number, number, number, number]> = [
        [-w / 2 + cLen / 2 - thick / 2, -d / 2, cLen, cThick],
        [-w / 2, -d / 2 + cLen / 2 - thick / 2, cThick, cLen],
        [w / 2 - cLen / 2 + thick / 2, -d / 2, cLen, cThick],
        [w / 2, -d / 2 + cLen / 2 - thick / 2, cThick, cLen],
        [-w / 2 + cLen / 2 - thick / 2, d / 2, cLen, cThick],
        [-w / 2, d / 2 - cLen / 2 + thick / 2, cThick, cLen],
        [w / 2 - cLen / 2 + thick / 2, d / 2, cLen, cThick],
        [w / 2, d / 2 - cLen / 2 + thick / 2, cThick, cLen],
      ];
      cornersMeta.forEach(([cx, cz, sx, sz], i) => {
        const m = obEdges.corners[i];
        m.position.set(cx, yC, cz);
        m.scale.set(sx, cH, sz);
      });
    };
    layoutOnboardingIndicator();
    syncOnboardingFnRef.current = () => {
      layoutOnboardingIndicator();
      renderDirty = true;
    };

    // === Live translucent 3D ghost preview on the ground plot when choosing/constructing ===
    const previewGhostGroup = new THREE.Group();
    previewGhostGroup.name = 'BuildPreviewGhost';
    previewGhostGroup.visible = false;
    const ghostMats: THREE.MeshStandardMaterial[] = [];
    scene.add(previewGhostGroup);

    const clearPreviewGhost = () => {
      while (previewGhostGroup.children.length > 0) {
        previewGhostGroup.remove(previewGhostGroup.children[0]);
      }
      while (ghostMats.length > 0) {
        ghostMats.pop()?.dispose();
      }
      previewGhostGroup.visible = false;
      host.dataset.previewGhost = '';
    };

    const rebuildPreviewGhost = () => {
      clearPreviewGhost();
      const specReq = previewPlacementRef.current;
      if (!specReq) return;
      const pb = new PartBuilder();
      const synthDef: PlotDefinition = {
        ...specReq.def,
        kind: specReq.resourceKind ?? specReq.kind,
        customizableResource: false,
      };
      addPlotStructure(
        pb,
        synthDef,
        Math.max(1, specReq.level),
        specReq.towerType,
        specReq.resourceKind
      );
      const filtered = pb.parts.filter(
        (p) =>
          p.className !== 'SpawnLocation' &&
          !/(FoundCurb|FoundBase|FoundTop|Shadow|LightAnchor)/i.test(p.name) &&
          (p.transparency ?? 0) < 0.85
      );
      if (filtered.length === 0) return;

      for (const p of filtered) {
        const col = new THREE.Color().setRGB(p.color[0], p.color[1], p.color[2], THREE.SRGBColorSpace);
        const emCol = col.clone().lerp(new THREE.Color(0x9fc962), 0.25);
        const mat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: emCol,
          emissiveIntensity: 0.12,
          roughness: 0.62,
          metalness: 0.05,
          transparent: true,
          opacity: 0.72,
          depthWrite: true,
        });
        ghostMats.push(mat);
        const mesh = new THREE.Mesh(shapeGeos[p.shape ?? 'box'], mat);
        mesh.position.set(p.position[0], p.position[1], p.position[2]);
        mesh.scale.set(p.size[0], p.size[1], p.size[2]);
        if (p.rotation) {
          mesh.rotation.set(p.rotation[0], p.rotation[1], p.rotation[2], 'ZYX');
        }
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        previewGhostGroup.add(mesh);
      }
      previewGhostGroup.visible = true;
      host.dataset.previewGhost = `${specReq.def.id}:${specReq.towerType ?? specReq.resourceKind ?? specReq.kind}:lv${specReq.level}`;
    };
    rebuildPreviewGhost();
    syncPreviewGhostFnRef.current = () => {
      rebuildPreviewGhost();
      renderDirty = true;
    };

    let clockTime = INITIAL_CLOCK_TIME;
    let lastReportedAt = 0;

    const applyEnvironment = (notifyNow = false) => {
      const st = getDayNightLighting(clockTime);
      setColorSrgb(sun.color, st.sunColor);
      sun.intensity = st.sunIntensity * TOON_SUN;
      sun.position.set(st.sunPosition[0], st.sunPosition[1], st.sunPosition[2]);

      setColorSrgb(hemi.color, st.hemiSkyColor);
      setColorSrgb(hemi.groundColor, st.hemiGroundColor);
      hemi.intensity = st.hemiIntensity * TOON_FILL;

      setColorSrgb(rim.color, st.rimColor);
      rim.intensity = st.rimIntensity;

      setColorSrgb(skyUniforms.topColor.value as THREE.Color, st.skyTop);
      setColorSrgb(skyUniforms.horizonColor.value as THREE.Color, st.skyHorizon);
      skyUniforms.starOpacity.value = st.starOpacity;
      _tmpSunDir.set(st.sunPosition[0], st.sunPosition[1], st.sunPosition[2]).normalize();
      (skyUniforms.sunDir.value as THREE.Vector3).copy(_tmpSunDir);
      skyUniforms.sunDiscOpacity.value = st.sunDiscOpacity;
      skyUniforms.moonDiscOpacity.value = st.moonDiscOpacity;

      setColorSrgb(scene.background as THREE.Color, st.fogColor);
      setColorSrgb(fog.color, st.fogColor);
      fog.density = st.fogDensity;

      scene.environmentIntensity = 0.16 + 0.09 * (1 - st.nightGlowFactor);

      for (const c of clouds) {
        setColorSrgb(c.body.color, st.cloudTint);
        c.shade.color.copy(c.body.color);
        c.body.opacity = c.shade.opacity = computeCloudOpacity(c.x, c.z);
      }

      const lampFactor = getLampFactor(clockTime);
      for (const pl of regionLights) {
        // Gentle, weak, wide-radius warm illumination across all regions
        pl.intensity = lampFactor * 2.2;
        pl.visible = lampFactor > 0.02;
      }
      glowMat.opacity = lampFactor * 0.7;
      glowMesh.visible = lampFactor > 0.02;
      if (windowMat) windowMat.emissiveIntensity = lampFactor * 1.1;
      if (lampBulbMat) {
        lampBulbMat.emissiveIntensity = lampFactor * 1.8;
        lampBulbMat.opacity = 0.78 + lampFactor * 0.18;
      }

      const starGlow = getLeaderboardStarGlow(clockTime);
      if (starMat) {
        // Strictly zero glow in daylight; soft balanced warm gold at dusk/night matching other lamps
        starMat.emissiveIntensity = starGlow * 0.58;
      }
      if (starHaloMat && starHaloMesh) {
        starHaloMat.opacity = starGlow * 0.09;
        starHaloMesh.visible = starGlow > 0.02;
      }
      if (starLight) {
        starLight.intensity = starGlow * 0.42;
        starLight.visible = starGlow > 0.02;
      }

      if (neonMat) {
        const boost = 1.0 + st.nightGlowFactor * 0.32;
        neonMat.color.setRGB(boost, boost * 0.95, boost * 0.86);
      }

      host.dataset.clockTime = st.formattedTime;
      host.dataset.dayPhase = st.phase;
      host.dataset.lampFactor = lampFactor.toFixed(2);
      host.dataset.starGlow = starGlow.toFixed(2);

      const now = performance.now();
      if (notifyNow || now - lastReportedAt >= 950) {
        lastReportedAt = now;
        onClockUpdateRef.current?.(clockTime);
      }
    };

    const advanceWorld = (dt: number) => {
      if (dt <= 0) return;
      clockTime = advanceClockTime(clockTime, dt);
      starElapsed += dt;
      if (starGroup) {
        const tr = getLeaderboardStarTransform(starElapsed);
        starGroup.position.y = starBaseY + tr.offsetY;
        starGroup.rotation.y = tr.yawRad;
        host.dataset.starOffsetY = tr.offsetY.toFixed(3);
      }
      for (const c of clouds) {
        c.x = advanceCloudX(c.x, c.speed, dt);
        c.group.position.x = c.x;
        c.body.opacity = c.shade.opacity = computeCloudOpacity(c.x, c.z);
      }
      if (onboardingGroup.visible) {
        const pulse = 0.5 + 0.5 * Math.sin(starElapsed * 4.6);
        const s = 0.99 + pulse * 0.045;
        onboardingGroup.scale.set(s, 1, s);
        obCoreMat.opacity = 0.34 + pulse * 0.64;
        obHaloMat.opacity = 0.14 + pulse * 0.42;
        obCornerMat.opacity = 0.48 + pulse * 0.52;
      }
      if (previewGhostGroup.visible && ghostMats.length > 0) {
        const gp = 0.5 + 0.5 * Math.sin(starElapsed * 3.0);
        const op = 0.64 + gp * 0.18;
        const em = 0.04 + gp * 0.12;
        for (const gm of ghostMats) {
          gm.opacity = op;
          gm.emissiveIntensity = em;
        }
      }
      applyEnvironment(false);
    };

    applyEnvironment(true);

    if (!isSw) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let swTimerId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let transitioning = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const pressedKeys = new Set<string>();
    const _keyForward = new THREE.Vector3();
    const _keyRight = new THREE.Vector3();
    const _keyDelta = new THREE.Vector3();
    const _upAxis = new THREE.Vector3(0, 1, 0);

    const stepKeyboardPan = (dt: number) => {
      if (pressedKeys.size === 0 || !canUseFreeCamera(isModalOpenRef.current)) return false;
      let moveForward = 0;
      let moveRight = 0;
      if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveForward += 1;
      if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveForward -= 1;
      if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveRight += 1;
      if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveRight -= 1;
      if (moveForward === 0 && moveRight === 0) return false;
      transitioning = false;
      camera.getWorldDirection(_keyForward);
      _keyForward.y = 0;
      if (_keyForward.lengthSq() < 1e-6) _keyForward.set(0, 0, -1);
      _keyForward.normalize();
      _keyRight.crossVectors(_keyForward, _upAxis).normalize();
      const distScale = Math.max(0.55, Math.min(1.4, camera.position.distanceTo(controls.target) / 140));
      const step = FREE_CAM_KEY_SPEED * distScale * dt;
      _keyDelta
        .set(0, 0, 0)
        .addScaledVector(_keyForward, moveForward)
        .addScaledVector(_keyRight, moveRight)
        .normalize()
        .multiplyScalar(step);
      controls.target.add(_keyDelta);
      camera.position.add(_keyDelta);
      clampFreeCamTargetAndShift();
      return true;
    };

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;

        // Smooth real-time cloud drift & 20-min day/night progression
        advanceWorld(dt);

        if (transitioning) {
          relaxOrbitConstraints();
          if (isSw) {
            camera.position.copy(_goalPos);
            controls.target.copy(_goalTarget);
            transitioning = false;
            applyOrbitConstraints();
          } else {
            const k = FREE_CAM_SMOOTH_RATE;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, _goalPos.x, k, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, _goalPos.y, k, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, _goalPos.z, k, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, _goalTarget.x, k, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, _goalTarget.y, k, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, _goalTarget.z, k, dt);
            const dist =
              camera.position.distanceTo(_goalPos) + controls.target.distanceTo(_goalTarget);
            if (dist < 0.08) {
              camera.position.copy(_goalPos);
              controls.target.copy(_goalTarget);
              transitioning = false;
              applyOrbitConstraints();
            }
          }
        } else {
          stepKeyboardPan(dt);
        }

        controls.update();
        clampFreeCamTargetAndShift();
        syncDetectedZone();
        renderer.render(scene, camera);
        projectBadges();
        const curPos: [number, number, number] = [
          camera.position.x,
          camera.position.y,
          camera.position.z,
        ];
        const curTgt: [number, number, number] = [
          controls.target.x,
          controls.target.y,
          controls.target.z,
        ];
        const curAz = getAzimuthFromVectors(curPos, curTgt);
        const curPolar = getPolarFromVectors(curPos, curTgt);
        const curDist = camera.position.distanceTo(controls.target);
        host.dataset.camPos = `${Math.round(curPos[0])},${Math.round(curPos[1])},${Math.round(curPos[2])}`;
        host.dataset.camTarget = `${Math.round(curTgt[0])},${Math.round(curTgt[1])},${Math.round(curTgt[2])}`;
        host.dataset.activeZone = lastReportedZone;
        host.dataset.camDist = curDist.toFixed(1);
        host.dataset.camPolarDeg = ((curPolar * 180) / Math.PI).toFixed(1);
        host.dataset.baseYawDeg = (((curAz - baseAzimuth) * 180) / Math.PI).toFixed(1);

        const done = () => {
          renderBusy = false;
          if (!isSw || renderDirty) {
            requestRender();
          }
        };
        if (isSw) afterDraw(done);
        else done();
      });
    }

    const projectBadges = () => {
      const list = badgesRef.current;
      if (!list || list.length === 0) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w <= 0 || h <= 0) return;
      for (const b of list) {
        const el = badgeElsRef.current[b.id];
        if (!el) continue;
        _projVec.set(b.x, b.y, b.z).project(camera);
        if (_projVec.z < -1 || _projVec.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        const inView = sx >= -80 && sx <= w + 80 && sy >= -40 && sy <= h + 40;
        el.style.opacity = inView ? '1' : '0';
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    };
    projectBadgesFnRef.current = projectBadges;

    // On software WebGL (headless verification), gently tick clouds & clock without saturating CPU
    if (isSw) {
      swTimerId = window.setInterval(() => {
        if (disposed || renderBusy) return;
        advanceWorld(1.2);
        requestRender();
      }, 1200);
    }

    // Raycast click picking on kingdom plots:
    // - Fires on `click` (not `pointerup`) so touch browsers never emit a
    //   synthesized click onto a freshly mounted modal backdrop overlay.
    // - Ignores drags > 6px, right/middle buttons, multi-touch pinches, and
    //   clicks while a modal is already open.
    const activePointers = new Set<number>();
    let downState: {
      pointerId: number;
      x: number;
      y: number;
      button: number;
      pointerType: string;
      multiTouch: boolean;
      dragged: boolean;
    } | null = null;
    let pendingPick: { x: number; y: number; fired: boolean } | null = null;
    let touchFallbackTimer = 0;

    const clearTouchFallback = () => {
      if (touchFallbackTimer) {
        window.clearTimeout(touchFallbackTimer);
        touchFallbackTimer = 0;
      }
    };

    const raycastAt = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      return _raycaster.intersectObjects(pickableMeshes, false);
    };

    const pickPlotAt = (clientX: number, clientY: number) => {
      if (isModalOpenRef.current) return;
      const hits = raycastAt(clientX, clientY);
      for (const hit of hits) {
        if (hit.object.parent && !hit.object.parent.visible) continue;
        const id = hit.instanceId;
        if (id === undefined) continue;
        const plotIds = hit.object.userData.plotIds as Array<string | undefined> | undefined;
        const plotId = plotIds?.[id];
        if (plotId && onPickRef.current) {
          onPickRef.current(plotId);
          return;
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      clearTouchFallback();
      pendingPick = null;
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        if (downState) downState.multiTouch = true;
        return;
      }
      downState = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        button: e.button,
        pointerType: e.pointerType,
        multiTouch: false,
        dragged: false,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (downState && e.pointerId === downState.pointerId) {
        if (
          Math.hypot(e.clientX - downState.x, e.clientY - downState.y) > PLOT_CLICK_DRAG_THRESHOLD_PX
        ) {
          downState.dragged = true;
        }
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      clearTouchFallback();
      pendingPick = null;
      if (downState && e.pointerId === downState.pointerId) {
        downState = null;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (!downState || e.pointerId !== downState.pointerId) return;
      const valid =
        !downState.dragged &&
        isPlotClick({
          dx: e.clientX - downState.x,
          dy: e.clientY - downState.y,
          button: downState.button,
          isMultiTouch: downState.multiTouch,
          isModalOpen: isModalOpenRef.current,
        });
      const isTouch = downState.pointerType === 'touch';
      downState = null;

      if (!valid || !onPickRef.current) return;

      const pick = { x: e.clientX, y: e.clientY, fired: false };
      pendingPick = pick;

      if (isTouch) {
        clearTouchFallback();
        touchFallbackTimer = window.setTimeout(() => {
          touchFallbackTimer = 0;
          if (pendingPick === pick && !pick.fired) {
            pick.fired = true;
            pendingPick = null;
            pickPlotAt(pick.x, pick.y);
          }
        }, 60);
      }
    };

    const onCanvasClick = (e: MouseEvent) => {
      if (!pendingPick || pendingPick.fired) return;
      clearTouchFallback();
      const pick = pendingPick;
      pick.fired = true;
      pendingPick = null;
      pickPlotAt(e.clientX, e.clientY);
    };

    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || !canUseFreeCamera(isModalOpenRef.current)) return;
      const key = e.key.toLowerCase();
      if (
        key === 'w' ||
        key === 'a' ||
        key === 's' ||
        key === 'd' ||
        key === 'arrowup' ||
        key === 'arrowdown' ||
        key === 'arrowleft' ||
        key === 'arrowright'
      ) {
        e.preventDefault();
        pressedKeys.add(key);
        if (isSw) {
          stepKeyboardPan(0.22);
        }
        requestRender();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    };

    const onWindowBlur = () => {
      pressedKeys.clear();
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('click', onCanvasClick);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    rebuildFnRef.current = (nextSpec: SceneSpec) => {
      populateScene(nextSpec);
      applyEnvironment(false);
      requestRender();
    };

    setClockFnRef.current = (nextClock: number) => {
      clockTime = nextClock;
      lastTime = performance.now();
      applyEnvironment(true);
      requestRender();
    };

    syncConstraintsFnRef.current = () => {
      const nowModalOpen = isModalOpenRef.current;
      if (wasModalOpen && !nowModalOpen && isFocusedOnModal) {
        isFocusedOnModal = false;
        _goalPos.copy(savedFreePos);
        _goalTarget.copy(savedFreeTarget);
        transitioning = true;
        relaxOrbitConstraints();
        lastTime = performance.now();
      }
      wasModalOpen = nowModalOpen;
      if (nowModalOpen) pressedKeys.clear();
      if (!transitioning) applyOrbitConstraints();
      requestRender();
    };

    transitionFnRef.current = (preset: CameraPreset) => {
      const isFocus = preset.id.startsWith('focus-');
      if (isFocus) {
        if (!isFocusedOnModal) {
          savedFreePos.copy(camera.position);
          savedFreeTarget.copy(controls.target);
        }
        isFocusedOnModal = true;
      } else {
        isFocusedOnModal = false;
        savedFreePos.set(...preset.position);
        savedFreeTarget.set(...preset.target);
        lastReportedZone = getZoneFromCameraTarget(preset.target[0], preset.target[2]);
        activeZoneRef.current = lastReportedZone;
      }
      _goalPos.set(...preset.position);
      _goalTarget.set(...preset.target);
      transitioning = true;
      relaxOrbitConstraints();
      lastTime = performance.now();
      requestRender();
    };

    const onControlsStart = () => {
      if (canUseFreeCamera(isModalOpenRef.current)) {
        transitioning = false;
        applyOrbitConstraints();
      }
    };
    const onControlsChange = () => {
      clampFreeCamTargetAndShift();
      requestRender();
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);

    const resize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    requestRender();

    return () => {
      disposed = true;
      transitionFnRef.current = null;
      syncConstraintsFnRef.current = null;
      rebuildFnRef.current = null;
      setClockFnRef.current = null;
      projectBadgesFnRef.current = null;
      syncOnboardingFnRef.current = null;
      syncPreviewGhostFnRef.current = null;
      clearPreviewGhost();
      clearTouchFallback();
      if (swTimerId) window.clearInterval(swTimerId);
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('webglcontextlost', onWebglLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onWebglRestored);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      ro.disconnect();
      controls.dispose();
      for (const m of bucketDisposables) m.dispose();
      for (const c of clouds) c.dispose();
      cloudAtlas.dispose();
      for (const pl of regionLights) {
        scene.remove(pl);
        pl.dispose();
      }
      if (starLight) starLight.dispose();
      obCoreMat.dispose();
      obHaloMat.dispose();
      obCornerMat.dispose();
      envTex.dispose();
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      starHaloGeo.dispose();
      for (const g of Object.values(shapeGeos)) g.dispose();
      toonRamp.dispose();
      glowTex.dispose();
      glowMat.dispose();
      glowGeo.dispose();
      inkMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="scene-viewport"
        data-preset={activePreset.id}
        data-clock-time={formatClockTime(INITIAL_CLOCK_TIME)}
        data-day-phase={getDayNightLighting(INITIAL_CLOCK_TIME).phase}
        data-lamp-factor={getLampFactor(INITIAL_CLOCK_TIME).toFixed(2)}
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />
      {constructionBadges.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-[5] overflow-hidden">
          {constructionBadges.map((b) => {
            const remSec = Math.max(0, (b.endsAt - nowMs) / 1000);
            const pctFloat = getConstructionProgress(b.startedAt, b.endsAt, nowMs) * 100;
            return (
              <div
                key={b.id}
                ref={(el) => {
                  badgeElsRef.current[b.id] = el;
                }}
                data-testid={`world-build-timer-${b.id}`}
                style={{ opacity: 0, left: 0, top: 0 }}
                className="absolute w-[110px] rounded-[7px] bg-[#e9eef3]/95 border border-[#6c7a89]/80 px-2 py-1 text-center shadow-lg transition-opacity duration-150"
              >
                <div className="text-[9px] font-bold leading-tight text-[#8f6012]">
                  Em obra · Nv {b.targetLevel}
                </div>
                <div className="text-[11px] font-extrabold leading-tight tabular-nums text-[#1e2730]">
                  {remSec <= 0 ? 'Concluindo...' : formatCountdownClock(remSec)}
                </div>
                <div className="mt-1 h-[3.5px] w-full overflow-hidden rounded-full bg-[#c6d0db]">
                  <div
                    className="h-full bg-[#c48b22] transition-[width] duration-1000 ease-linear"
                    style={{ width: `${Math.max(2, pctFloat)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
