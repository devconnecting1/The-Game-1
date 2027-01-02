import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Castle, LocateFixed, X } from 'lucide-react';
import {
  buildInkOutline,
  buildInstancedBucket,
  createShapeGeometries,
  createToonRamp,
  INK_COLOR,
  TOON_FILL,
  TOON_SUN,
} from './BaseplateViewport';
import { createWorldClouds } from './cloudMeshes';
import { WORLD_CLOUDS, WORLD_CLOUDS_TOUCH } from '../game/clouds';
import { advanceClockTime, getDayNightLighting } from '../game/dayNightCycle';
import { debugWarn } from '../game/debugLog';
import type { RGB, ScenePartSpec } from '../game/sceneTypes';
import {
  gatherPlan,
  isGatherKind,
  marchPhase,
  marchProgress,
  maxGatherTeams,
  resourceLabel,
  type GatherMarch,
  type GatherSpot,
} from '../game/gathering';
import {
  cityTier,
  getRegion,
  getWorldCoords,
  PLACE_INFO,
  placeInstance,
  placeLabelHeight,
  placePrefab,
  REGION_NAMES,
  WORLD_CAMERA_LIMIT,
  WORLD_MIST_FULL,
  WORLD_MIST_START,
  WORLD_TILE,
  WORLD_HALF,
  WORLD_TOUCH_SKIP,
  type WorldPart,
  type WorldPlace,
  type PropInstance,
} from '../game/worldMapSpec';
import { getWebWorld } from '../game/worldHome';

import {
  buildBotCastleProfile,
  buildBotRecommendations,
  buildBotScoutReport,
  buildOwnCastleProfile,
  buildOwnCastleRecommendations,
  buildOwnCityBonuses,
  CASTLE_RELATION_STYLES,
  getBotUsername,
  loadWorldSocialPrefs,
  resolveCastleRelation,
  saveWorldSocialPrefs,
  toggleFavoriteId,
} from '../game/worldCastleIntel';
import type { KingdomState } from '../game/kingdomState';
import {
  CastleVisualsModal,
  CityBonusesModal,
  GovernorProfileModal,
  ScoutReportModal,
  WorldCastleCard,
} from './WorldCastlePanels';

/** Onde o jogador estava no Mundo: centro da câmera, altura e o lugar aberto */
export interface WorldViewState {
  target: [number, number, number];
  position: [number, number, number];
  selectedId: string | null;
}

interface WorldViewportProps {
  initialClockTime: number;
  cityLevel: number;
  /** Força das tropas, para os ataques às bases Bot. */
  armyPower: number;
  kingdom: KingdomState;
  marches?: GatherMarch[];
  restingNodes?: Record<string, number>;
  nowMs: number;
  onGather: (spot: GatherSpot) => void;
  onClockUpdate: (clockTime: number) => void;
  onExit: () => void;
  onVisitCastle: (place: WorldPlace, view: WorldViewState) => void;
  /** Ponto de onde o jogador saiu para visitar uma base; o Mundo reabre nele */
  restoreView?: WorldViewState | null;
  onOpenTroops: () => void;
  onNotice: (ok: boolean, text: string) => void;
}

/** Inclinação da câmera em relação à vertical: a mesma vista de cima dos jogos do gênero. */
const CAMERA_POLAR = THREE.MathUtils.degToRad(38);
const CAMERA_START_DIST = 205;
const CAMERA_MIN_DIST = 110;
const CAMERA_MAX_DIST = 300;
/** O mapa é dividido em quadrados para a placa de vídeo só desenhar o que aparece. */
const RENDER_CELL = 256;
/** Quadrados a até esta distância do centro da câmera ficam montados. */
const VIEW_RANGE = 520;
/** Placas de nível só dos lugares a até esta distância: o mapa tem centenas. */
const LABEL_RANGE = 700;
/** Quadrados que saíram da tela e ficam prontos para voltar (menos no toque, por memória). */
const KEPT_CELLS = { touch: 4, mouse: 10 };
/** Na web o jogador é sempre o da vaga 1 (o centro), então o lote dela não aparece. */
const OWN_SLOT_ID = 'vaga-1';

/** 75 → "1:15". */
function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** O que a equipe está fazendo, para a placa e para o botão. */
function phaseText(march: GatherMarch, nowMs: number): string {
  const phase = marchPhase(march, nowMs);
  if (phase === 'volta') return 'Voltando';
  if (march.kind === 'bot') return phase === 'ida' ? 'Marchando' : 'Atacando';
  return phase === 'ida' ? 'Indo' : 'Coletando';
}

function srgb(rgb: RGB): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

function glowKind(part: ScenePartSpec): 'fogo' | 'janela' | 'comum' {
  if (part.name.startsWith('Fogo')) return 'fogo';
  if (part.name.startsWith('Janela')) return 'janela';
  return 'comum';
}

/** Canto inclinado igual à CornerWedgePart do Roblox: ponta em +X, +Y, -Z. */
function createCornerGeometry(): THREE.BufferGeometry {
  const a = [-0.5, -0.5, -0.5];
  const b = [0.5, -0.5, -0.5];
  const c = [0.5, -0.5, 0.5];
  const d = [-0.5, -0.5, 0.5];
  const p = [0.5, 0.5, -0.5];
  const tris = [a, b, c, a, c, d, b, p, c, a, p, b, a, d, p, d, c, p];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Neblina da borda direto no material: o que passa do limite some na cor da névoa,
 * a mesma do fundo, então não existe "fora do mapa" para ver.
 */
function addEdgeMist(material: THREE.Material, mistColor: { value: THREE.Vector3 }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.mistColor = mistColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMist;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 mistPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mistPos = instanceMatrix * mistPos;
        #endif
        vMist = (modelMatrix * mistPos).xz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 mistColor;\nvarying vec2 vMist;')
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        float mistEdge = max(abs(vMist.x), abs(vMist.y))
          + sin(vMist.x * 0.031 + vMist.y * 0.012) * 18.0
          + sin(vMist.y * 0.023 - vMist.x * 0.017) * 14.0;
        float mist = smoothstep(${WORLD_MIST_START.toFixed(1)}, ${WORLD_MIST_FULL.toFixed(1)}, mistEdge);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mistColor, mist);`
      );
  };
}

export const WorldViewport: React.FC<WorldViewportProps> = ({
  initialClockTime,
  cityLevel,
  armyPower,
  kingdom,
  marches = [],
  restingNodes = {},
  nowMs,
  onGather,
  onClockUpdate,
  onExit,
  onVisitCastle,
  restoreView,
  onOpenTroops,
  onNotice,
}) => {
  const marchesRef = useRef(marches);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const clockRef = useRef(initialClockTime);
  const onClockUpdateRef = useRef(onClockUpdate);
  const tier = cityTier(cityLevel);
  const tierRef = useRef(tier);
  const buildCityRef = useRef<((nextTier: number) => void) | null>(null);
  const centerCityRef = useRef<(() => void) | null>(null);
  const map = getWebWorld();
  // O seu Castelo: a câmera começa nele e as equipes saem dele
  const home = map.places[0];
  const restoreRef = useRef(restoreView);
  const viewRef = useRef<(() => Omit<WorldViewState, 'selectedId'>) | null>(null);
  const [selected, setSelected] = useState<WorldPlace | null>(
    () => map.places.find((p) => p.id === restoreView?.selectedId) ?? null
  );
  const [activeModal, setActiveModal] = useState<'profile' | 'scout' | 'bonuses' | 'visuals' | null>(null);
  const [social, setSocial] = useState(() => loadWorldSocialPrefs());
  const [view, setView] = useState({
    ...getWorldCoords(home.x, home.z),
    region: REGION_NAMES[getRegion(home.x, home.z)],
  });

  useEffect(() => {
    onClockUpdateRef.current = onClockUpdate;
  }, [onClockUpdate]);

  useEffect(() => {
    marchesRef.current = marches;
  }, [marches]);

  useEffect(() => {
    tierRef.current = tier;
    buildCityRef.current?.(tier);
  }, [tier]);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    host.appendChild(renderer.domElement);
    const onLost = (e: Event) => {
      e.preventDefault();
      debugWarn('WebGL', 'Contexto WebGL perdido no Mapa do Mundo.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color();
    const fog = new THREE.FogExp2(0xffffff, 0.001);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      4,
      2400
    );
    camera.position.set(
      home.x,
      Math.cos(CAMERA_POLAR) * CAMERA_START_DIST,
      home.z + Math.sin(CAMERA_POLAR) * CAMERA_START_DIST
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(home.x, 0, home.z);
    controls.enableRotate = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.screenSpacePanning = false;
    controls.minDistance = CAMERA_MIN_DIST;
    controls.maxDistance = CAMERA_MAX_DIST;
    // Zoom no ponto entre os dedos (ou sob o mouse), como no Roblox
    controls.zoomToCursor = true;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    const restore = restoreRef.current;
    if (restore) {
      camera.position.set(...restore.position);
      controls.target.set(...restore.target);
    }
    controls.update();
    viewRef.current = () => ({
      target: controls.target.toArray(),
      position: camera.position.toArray(),
    });

    const hemi = new THREE.HemisphereLight();
    scene.add(hemi);
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const shadowSize = coarse ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.left = -300;
    sun.shadow.camera.right = 300;
    sun.shadow.camera.top = 260;
    sun.shadow.camera.bottom = -260;
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 800;
    sun.shadow.bias = -0.0006;
    // Sem isto os blocos altos das montanhas ganham listras de sombra
    sun.shadow.normalBias = 1.2;
    scene.add(sun, sun.target);

    // Peças do mundo inteiro, agrupadas por quadrado, forma e tipo de brilho
    const geos = createShapeGeometries();
    // Esferas mais leves: o mapa tem milhares de copas e moitas
    geos.ball.dispose();
    geos.ball = new THREE.SphereGeometry(0.5, 10, 8);
    // Discos grandes (manchas de chão, morros) precisam de borda lisa
    const disc = new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
    const shapes = { ...geos, disc, corner: createCornerGeometry() };
    const ramp = createToonRamp();
    const toonMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: ramp });
    const windowMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: ramp,
      emissive: new THREE.Color(0xffc45e),
      emissiveIntensity: 0,
    });
    const fireMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: ramp,
      emissive: new THREE.Color(0xff8a2a),
      emissiveIntensity: 0.5,
    });
    const inkMat = new THREE.MeshBasicMaterial({ color: INK_COLOR, side: THREE.BackSide });
    const materials = { comum: toonMat, janela: windowMat, fogo: fireMat };
    const mistColor = { value: new THREE.Vector3(1, 1, 1) };
    [toonMat, windowMat, fireMat, inkMat].forEach((m) => addEdgeMist(m, mistColor));
    // No toque, menos nuvens soltas para o desenho continuar leve
    const worldClouds = createWorldClouds(scene, WORLD_MIST_START, coarse ? WORLD_CLOUDS_TOUCH : WORLD_CLOUDS.count);

    const buildMeshes = (parts: WorldPart[]): THREE.InstancedMesh[] => {
      const buckets = new Map<string, ScenePartSpec[]>();
      for (const part of parts) {
        const flat = part.name.startsWith('ValleyFloor');
        // O chão fica à parte: não faz sombra nem leva contorno
        const cell = flat
          ? 'chao'
          : `${Math.floor(part.position[0] / RENDER_CELL)},${Math.floor(part.position[2] / RENDER_CELL)}`;
        const shape = part.corner
          ? 'corner'
          : part.shape === 'cylinder' && part.size[0] > 14
            ? 'disc'
            : (part.shape ?? 'box');
        const key = `${cell}|${shape}|${glowKind(part)}|${part.miudeza ? 'miudo' : ''}`;
        let list = buckets.get(key);
        if (!list) {
          list = [];
          buckets.set(key, list);
        }
        list.push(part);
      }
      const built: THREE.InstancedMesh[] = [];
      for (const [key, list] of buckets) {
        const [cell, shape, glow, small] = key.split('|') as [string, keyof typeof shapes, keyof typeof materials, string];
        const isGround = cell === 'chao';
        // Chão e detalhes miúdos: sem sombra própria e sem contorno
        const flatish = isGround || small === 'miudo';
        built.push(buildInstancedBucket(shapes[shape], materials[glow], list, !flatish, true));
        if (!flatish) {
          const outlined = list.filter(
            (p) =>
              p.size[1] > 0.9 &&
              Math.max(...p.size) >= 1.1 &&
              !p.name.startsWith('MtnPe')
          );
          if (outlined.length > 0) built.push(buildInkOutline(shapes[shape], inkMat, outlined));
        }
      }
      scene.add(...built);
      return built;
    };
    // Só o que está perto da câmera é montado: o mapa inteiro pesaria demais no celular
    interface Cell {
      ground: ScenePartSpec[];
      props: PropInstance[];
      places: WorldPlace[];
    }
    const cells = new Map<string, Cell>();
    const cellAt = (x: number, z: number) => {
      const key = `${Math.floor(x / RENDER_CELL)},${Math.floor(z / RENDER_CELL)}`;
      let cell = cells.get(key);
      if (!cell) {
        cell = { ground: [], props: [], places: [] };
        cells.set(key, cell);
      }
      return cell;
    };
    const isBase = (p: ScenePartSpec) => p.name.startsWith('ValleyFloorMundo');
    for (const part of map.ground) if (!isBase(part)) cellAt(part.position[0], part.position[2]).ground.push(part);
    for (const prop of map.landmarks) cellAt(prop.x, prop.z).props.push(prop);
    // Celular e tablet não montam o chão miúdo, como no Roblox
    for (const prop of map.props) {
      if (!coarse || !WORLD_TOUCH_SKIP.includes(prop.prefab)) cellAt(prop.x, prop.z).props.push(prop);
    }
    // O seu reino (lugar 0) fica à parte: muda quando o nível do Castelo sobe
    for (const place of map.places.slice(1)) {
      if (place.id !== OWN_SLOT_ID) cellAt(place.x, place.z).places.push(place);
    }
    const baseMeshes = buildMeshes(map.ground.filter(isBase));
    const shown = new Map<string, THREE.InstancedMesh[]>();
    // Saiu da tela: fica escondido um tempo, para não montar de novo ao voltar
    const kept = new Map<string, THREE.InstancedMesh[]>();
    const keptLimit = coarse ? KEPT_CELLS.touch : KEPT_CELLS.mouse;
    const setVisible = (list: THREE.InstancedMesh[], visible: boolean) => {
      for (const mesh of list) mesh.visible = visible;
    };
    const drop = (list: THREE.InstancedMesh[]) => {
      scene.remove(...list);
      list.forEach((m) => m.dispose());
    };
    /** Monta os quadrados que faltam (até `budget`) e solta os que ficaram longe. */
    const streamCells = (x: number, z: number, budget: number) => {
      const distance = (key: string) => {
        const [cx, cz] = key.split(',').map(Number);
        return Math.max(Math.abs((cx + 0.5) * RENDER_CELL - x), Math.abs((cz + 0.5) * RENDER_CELL - z));
      };
      const missing = [...cells.keys()]
        .filter((key) => !shown.has(key) && distance(key) < VIEW_RANGE)
        .sort((a, b) => distance(a) - distance(b));
      for (const key of missing.slice(0, budget)) {
        const saved = kept.get(key);
        if (saved) {
          kept.delete(key);
          setVisible(saved, true);
          shown.set(key, saved);
          continue;
        }
        const cell = cells.get(key)!;
        shown.set(
          key,
          buildMeshes([
            ...cell.ground,
            ...cell.props.flatMap(placePrefab),
            ...cell.places.flatMap((p) => placePrefab(placeInstance(p, 1))),
          ])
        );
      }
      for (const [key, list] of shown) {
        if (distance(key) < VIEW_RANGE + RENDER_CELL) continue;
        setVisible(list, false);
        kept.set(key, list);
        shown.delete(key);
      }
      for (const [key, list] of kept) {
        if (kept.size <= keptLimit) break;
        drop(list);
        kept.delete(key);
      }
    };
    streamCells(controls.target.x, controls.target.z, Infinity);
    let cityMeshes: THREE.InstancedMesh[] = [];
    buildCityRef.current = (nextTier: number) => {
      scene.remove(...cityMeshes);
      cityMeshes.forEach((m) => m.dispose());
      // Qualquer nível da faixa serve para escolher o modelo
      cityMeshes = buildMeshes(placePrefab(placeInstance(map.places[0], (nextTier - 1) * 5 || 1)));
    };
    buildCityRef.current(tierRef.current);

    // Equipes de coleta: uma carroça e o caminho tracejado até o lugar
    interface Team {
      group: THREE.Group;
      meshes: THREE.InstancedMesh[];
      path: THREE.Line;
      from: THREE.Vector3;
      to: THREE.Vector3;
    }
    const teams = new Map<string, Team>();
    const pathMat = new THREE.LineDashedMaterial({ color: 0xfff2c4, dashSize: 4, gapSize: 3 });
    const removeTeam = (key: string) => {
      const team = teams.get(key);
      if (!team) return;
      scene.remove(team.group, team.path);
      team.meshes.forEach((m) => m.dispose());
      team.path.geometry.dispose();
      teams.delete(key);
    };
    const stepTeams = () => {
      const now = Date.now();
      const active = new Set<string>();
      for (const march of marchesRef.current) {
        const place = map.places.find((p) => p.id === march.placeId);
        if (!place) continue;
        const key = `${march.placeId}:${march.startedAt}`;
        active.add(key);
        let team = teams.get(key);
        if (!team) {
          const start = new THREE.Vector3(home.x, 0, home.z);
          const dir = new THREE.Vector3(place.x, 0, place.z).sub(start).normalize();
          const from = start.clone().addScaledVector(dir, 13);
          // Na base Bot o exército para antes das muralhas
          const to = new THREE.Vector3(place.x, 0, place.z).addScaledVector(
            dir,
            march.kind === 'bot' ? -20 : -9
          );
          const meshList = buildMeshes(
            placePrefab({
              prefab: march.kind === 'bot' ? 'tropa' : 'equipe',
              x: 0,
              z: 0,
              yaw: 0,
              scale: 1.5,
            })
          );
          const group = new THREE.Group();
          group.add(...meshList);
          const geo = new THREE.BufferGeometry().setFromPoints([
            from.clone().setY(0.6),
            to.clone().setY(0.6),
          ]);
          const path = new THREE.Line(geo, pathMat);
          path.computeLineDistances();
          scene.add(group, path);
          team = { group, meshes: meshList, path, from, to };
          teams.set(key, team);
        }
        team.group.position.lerpVectors(team.from, team.to, marchProgress(march, now));
        const heading = Math.atan2(team.to.x - team.from.x, team.to.z - team.from.z);
        team.group.rotation.y = marchPhase(march, now) === 'volta' ? heading + Math.PI : heading;
      }
      for (const key of [...teams.keys()]) if (!active.has(key)) removeTeam(key);
    };

    let lastClockReport = 0;
    const applyLighting = () => {
      const st = getDayNightLighting(clockRef.current);
      // A névoa é o horizonte clareado de dia e escuro de noite; o fundo usa a mesma cor
      const lift = 0.35 * (1 - st.nightGlowFactor);
      const [mr, mg, mb] = st.skyHorizon.map((c) => c + (1 - c) * lift);
      mistColor.value.set(mr, mg, mb);
      worldClouds.tint(st.cloudTint, [mr, mg, mb]);
      (scene.background as THREE.Color).setRGB(mr, mg, mb, THREE.SRGBColorSpace);
      fog.color.copy(srgb(st.fogColor));
      // A câmera do mundo fica mais longe que a da vila: menos névoa
      fog.density = st.fogDensity * 0.45;
      hemi.color.copy(srgb(st.hemiSkyColor));
      hemi.groundColor.copy(srgb(st.hemiGroundColor));
      hemi.intensity = st.hemiIntensity * TOON_FILL;
      sun.color.copy(srgb(st.sunColor));
      sun.intensity = st.sunIntensity * TOON_SUN;
      windowMat.emissiveIntensity = st.nightGlowFactor * 0.9;
      fireMat.emissiveIntensity = 0.45 + st.nightGlowFactor * 0.55;
      return st;
    };
    let lighting = applyLighting();

    const projected = new THREE.Vector3();
    const updateLabels = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      for (const place of map.places) {
        const el = labelsRef.current[place.id];
        if (!el) continue;
        // Qualquer nível da faixa dá a mesma altura
        const height = placeLabelHeight(place, (tierRef.current - 1) * 5 || 1);
        projected.set(place.x, height, place.z).project(camera);
        const visible =
          projected.z < 1 && Math.abs(projected.x) < 1.05 && Math.abs(projected.y) < 1.05;
        el.style.display = visible ? 'flex' : 'none';
        if (!visible) continue;
        const sx = (projected.x * 0.5 + 0.5) * w;
        const sy = (-projected.y * 0.5 + 0.5) * h;
        el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      }
    };

    const move = new THREE.Vector3();
    const clampTarget = () => {
      const x = THREE.MathUtils.clamp(controls.target.x, -WORLD_CAMERA_LIMIT, WORLD_CAMERA_LIMIT);
      const z = THREE.MathUtils.clamp(controls.target.z, -WORLD_CAMERA_LIMIT, WORLD_CAMERA_LIMIT);
      move.set(x - controls.target.x, -controls.target.y, z - controls.target.z);
      controls.target.add(move);
      camera.position.add(move);
    };

    centerCityRef.current = () => {
      move.set(home.x, 0, home.z).sub(controls.target);
      controls.target.add(move);
      camera.position.add(move);
    };

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onBlur = () => keys.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    const stepKeys = (dt: number) => {
      const right =
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const down =
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
      if (right === 0 && down === 0) return;
      move.set(right, 0, down).normalize().multiplyScalar(160 * dt);
      controls.target.add(move);
      camera.position.add(move);
    };

    // Toque ou clique curto escolhe o lugar mais perto; arrastar só move o mapa
    const raycaster = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -3);
    const hit = new THREE.Vector3();
    const pointer = new THREE.Vector2();
    const down = new Map<number, { x: number; y: number }>();
    let multiTouch = false;
    const onPointerDown = (e: PointerEvent) => {
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size > 1) multiTouch = true;
    };
    const onPointerUp = (e: PointerEvent) => {
      const start = down.get(e.pointerId);
      down.delete(e.pointerId);
      const wasMulti = multiTouch;
      if (down.size === 0) multiTouch = false;
      if (!start || wasMulti || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(ground, hit)) return;
      let best: WorldPlace | null = null;
      let bestDist = Infinity;
      for (const place of map.places) {
        if (place.id === OWN_SLOT_ID) continue;
        const dist = Math.hypot(place.x - hit.x, place.z - hit.z);
        const reach = place.kind === 'cidade' || place.kind === 'bot' ? 24 : 15;
        if (dist < reach && dist < bestDist) {
          best = place;
          bestDist = dist;
        }
      }
      setSelected(best);
    };
    const onPointerCancel = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (down.size === 0) multiTouch = false;
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    const resize = new ResizeObserver(() => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resize.observe(host);

    let frame = 0;
    let last = performance.now();
    let lastView = '';
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clockRef.current = advanceClockTime(clockRef.current, dt);
      if (now - lastClockReport > 500) {
        lastClockReport = now;
        lighting = applyLighting();
        onClockUpdateRef.current(clockRef.current);
        const coords = getWorldCoords(controls.target.x, controls.target.z);
        const region = REGION_NAMES[getRegion(controls.target.x, controls.target.z)];
        const key = `${coords.x},${coords.y},${region}`;
        if (key !== lastView) {
          lastView = key;
          setView({ ...coords, region });
        }
      }
      stepKeys(dt);
      controls.update();
      clampTarget();
      streamCells(controls.target.x, controls.target.z, 1);
      // A sombra acompanha a câmera em passos, para não tremer
      const sx = Math.round(controls.target.x / 16) * 16;
      const sz = Math.round(controls.target.z / 16) * 16;
      const [lx, ly, lz] = lighting.sunPosition;
      const len = Math.hypot(lx, ly, lz) || 1;
      sun.position.set(sx + (lx / len) * 360, (ly / len) * 360, sz + (lz / len) * 360);
      sun.target.position.set(sx, 0, sz);
      stepTeams();
      // Relógio de verdade: no Roblox é o do servidor, então as nuvens batem
      worldClouds.update(Date.now() / 1000, controls.target, camera.position.distanceTo(controls.target));
      camera.updateMatrixWorld();
      updateLabels();
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      centerCityRef.current = null;
      buildCityRef.current = null;
      controls.dispose();
      for (const key of [...teams.keys()]) removeTeam(key);
      pathMat.dispose();
      [...baseMeshes, ...[...shown.values(), ...kept.values()].flat(), ...cityMeshes].forEach((m) => m.dispose());
      Object.values(shapes).forEach((g) => g.dispose());
      [toonMat, windowMat, fireMat, inkMat, ramp].forEach((d) => d.dispose());
      worldClouds.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [map, home]);

  const teamTotal = maxGatherTeams(cityLevel);
  const renderGather = (place: WorldPlace, kind: 'roca' | 'garimpo') => {
    const plan = gatherPlan(kind, place.level, place.x, place.z);
    const march = marches.find((m) => m.placeId === place.id);
    const rest = (restingNodes[place.id] ?? 0) - nowMs;
    const blocked = march
      ? `${phaseText(march, nowMs)}: volta em ${clockText(march.returnAt - nowMs)}`
      : rest > 0
        ? `Se recuperando: ${clockText(rest)}`
        : marches.length >= teamTotal
          ? 'Todas as equipes estão fora'
          : null;
    return (
      <div className="mt-1">
        <p className="text-[#7e5410]">
          Carga de {plan.amount} {resourceLabel(kind)} · {clockText(plan.totalSeconds * 1000)}
        </p>
        <button
          type="button"
          data-testid="world-gather-btn"
          disabled={blocked !== null}
          onClick={() => onGather(place)}
          className="mt-1.5 w-full min-h-[36px] rounded-[8px] border-[2px] border-[#3d3428] bg-[#8fbf4f] text-[#22301a] text-[12px] font-black cursor-pointer disabled:cursor-default disabled:bg-[#d8d2c2] disabled:text-[#6b6354] tabular-nums"
        >
          {blocked ?? 'Enviar equipe'}
        </button>
      </div>
    );
  };

  const info = selected ? PLACE_INFO[selected.kind] : null;
  const coords = selected ? getWorldCoords(selected.x, selected.z) : null;
  const isSelectedCastle = selected?.kind === 'cidade' || selected?.kind === 'bot';
  // Guarda onde o jogador está antes de sair para a base visitada
  const visitPlace = (place: WorldPlace) => {
    const view = viewRef.current?.();
    if (view) onVisitCastle(place, { ...view, selectedId: place.id });
  };

  const botPlaces = map.places.filter((p) => p.kind === 'bot');
  const viewX = view.x * WORLD_TILE - WORLD_HALF;
  const viewZ = view.y * WORLD_TILE - WORLD_HALF;
  const labelPlaces = map.places.filter(
    (p) =>
      p.id !== OWN_SLOT_ID &&
      (p.kind === 'cidade' || (Math.abs(p.x - viewX) < LABEL_RANGE && Math.abs(p.z - viewZ) < LABEL_RANGE))
  );

  const selectedRelation =
    selected?.kind === 'bot'
      ? resolveCastleRelation(selected, kingdom, nowMs)
      : 'ally';
  const selectedProfile =
    selected?.kind === 'cidade'
      ? buildOwnCastleProfile(kingdom)
      : selected?.kind === 'bot'
        ? buildBotCastleProfile(selected, selectedRelation)
        : null;
  const selectedRecs =
    selected?.kind === 'cidade'
      ? buildOwnCastleRecommendations(kingdom, botPlaces, nowMs)
      : selected?.kind === 'bot'
        ? buildBotRecommendations(selected, kingdom, nowMs, selectedRelation)
        : [];
  const selectedScout =
    selected?.kind === 'bot'
      ? buildBotScoutReport(selected, kingdom, nowMs, selectedRelation)
      : null;
  const ownBonuses = selected?.kind === 'cidade' ? buildOwnCityBonuses(kingdom) : null;

  const isFavorite = selected ? social.favorites.includes(selected.id) : false;
  const isLiked = selected ? Boolean(social.likes[selected.id]) : false;

  const handleToggleFavorite = () => {
    if (!selected || !selectedProfile) return;
    const adding = !social.favorites.includes(selected.id);
    const next = { ...social, favorites: toggleFavoriteId(social.favorites, selected.id) };
    setSocial(next);
    saveWorldSocialPrefs(next);
    onNotice(true, adding ? `${selectedProfile.castleName} adicionado aos favoritos.` : 'Removido dos favoritos.');
  };

  const handleToggleLike = () => {
    if (!selected) return;
    const nextLiked = !social.likes[selected.id];
    const next = { ...social, likes: { ...social.likes, [selected.id]: nextLiked } };
    setSocial(next);
    saveWorldSocialPrefs(next);
    if (nextLiked) onNotice(true, 'Curtida registrada!');
  };

  const handleShare = () => {
    if (!selected || !coords || !selectedProfile) return;
    const text = `${selectedProfile.castleName} (Nv ${selectedProfile.level}) · X:${coords.x} Y:${coords.y}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => onNotice(true, `Coordenadas copiadas: X:${coords.x} Y:${coords.y}`),
        () => onNotice(true, text)
      );
    } else {
      onNotice(true, text);
    }
  };

  const handleCopyId = () => {
    if (!selectedProfile) return;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(selectedProfile.governorId).then(
        () => onNotice(true, `ID copiado: ${selectedProfile.governorId}`),
        () => onNotice(true, `ID: ${selectedProfile.governorId}`)
      );
    } else {
      onNotice(true, `ID: ${selectedProfile.governorId}`);
    }
  };

  const buttonBase =
    'flex items-center gap-1.5 rounded-[9px] border-[2px] border-[#3d3428] font-black cursor-pointer shadow-[0_4px_12px_rgba(18,13,8,0.35)] transition-colors';

  return (
    <div className="absolute inset-0" data-testid="world-map">
      <div ref={mountRef} className="absolute inset-0 touch-none" />

      {/* Placas de nível de cada lugar */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {labelPlaces.map((place) => {
          const isBot = place.kind === 'bot';
          const botName = isBot ? getBotUsername(place) : null;
          const rel = isBot
            ? resolveCastleRelation(place, kingdom, nowMs)
            : null;
          const relStyle = rel ? CASTLE_RELATION_STYLES[rel] : null;
          const rgb = ([r, g, b]: [number, number, number]) => `rgb(${r}, ${g}, ${b})`;
          return (
            <button
              key={place.id}
              type="button"
              ref={(el) => {
                labelsRef.current[place.id] = el;
              }}
              onClick={() => {
                setActiveModal(null);
                setSelected(place);
              }}
              aria-label={`${botName ?? place.name ?? PLACE_INFO[place.kind].name}${place.kind === 'vaga' ? '' : `, nível ${place.kind === 'cidade' ? cityLevel : place.level}`}${relStyle ? `, ${relStyle.label}` : ''}`}
              style={{ display: 'none' }}
              className="absolute left-0 top-0 items-center gap-1 pointer-events-auto cursor-pointer"
            >
              <span
                className={`min-w-[20px] h-[20px] px-1 rounded-full border-[1.5px] text-[#fbf8ef] text-[11px] font-black tabular-nums flex items-center justify-center ${
                  !isBot && (restingNodes[place.id] ?? 0) > nowMs
                    ? 'bg-[#8a8578]/90 border-[#e4d9be]'
                    : !isBot
                      ? 'bg-[#3b3124]/92 border-[#e4d9be]'
                      : ''
                }`}
                style={
                  isBot && relStyle
                    ? {
                        backgroundColor: rgb(relStyle.badgeBg),
                        borderColor: rgb(relStyle.border),
                      }
                    : undefined
                }
              >
                {place.kind === 'cidade' ? cityLevel : place.kind === 'vaga' ? 'Livre' : place.level}
              </span>
              {social.favorites.includes(place.id) && (
                <span
                  aria-hidden="true"
                  className="w-[16px] h-[16px] rounded-full bg-[#f4c038] border border-[#3d3428] text-[#5e3400] text-[10px] font-black flex items-center justify-center leading-none"
                >
                  ★
                </span>
              )}
              {marches.map(
                (march) =>
                  march.placeId === place.id && (
                    <span
                      key={march.startedAt}
                      className="px-1.5 py-0.5 rounded-md bg-[#2f63b8]/95 text-white text-[10px] font-black tabular-nums whitespace-nowrap"
                    >
                      {phaseText(march, nowMs)} {clockText(march.returnAt - nowMs)}
                    </span>
                  )
              )}
              {place.kind === 'cidade' && (
                <span className="px-2 py-0.5 rounded-md bg-[#2b3c50]/92 text-[#c9f0a8] text-[11px] font-black whitespace-nowrap">
                  Seu reino
                </span>
              )}
              {isBot && botName && relStyle && (
                <span
                  className="px-1.5 py-0.5 rounded-md border text-[10px] font-black whitespace-nowrap shadow-sm"
                  style={{
                    backgroundColor: rgb(relStyle.tagBg),
                    color: rgb(relStyle.text),
                    borderColor: rgb(relStyle.border),
                  }}
                >
                  {botName}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {selected && isSelectedCastle && selectedProfile && (
        <WorldCastleCard
          place={selected}
          profile={selectedProfile}
          recommendations={selectedRecs}
          isFavorite={isFavorite}
          isLiked={isLiked}
          armyPower={armyPower}
          marches={marches}
          restingUntilMs={restingNodes[selected.id] ?? 0}
          teamTotal={teamTotal}
          nowMs={nowMs}
          onClose={() => {
            setActiveModal(null);
            setSelected(null);
          }}
          onToggleFavorite={handleToggleFavorite}
          onToggleLike={handleToggleLike}
          onShare={handleShare}
          onOpenProfile={() => setActiveModal('profile')}
          onVisit={() => visitPlace(selected)}
          onScout={() => setActiveModal('scout')}
          onAttack={() => onGather(selected)}
          onOpenBonuses={() => setActiveModal('bonuses')}
          onOpenVisuals={() => setActiveModal('visuals')}
          onReturnToCity={onExit}
          onOpenTroops={onOpenTroops}
        />
      )}

      {selected && !isSelectedCastle && info && coords && (
        <aside
          data-testid="world-place-card"
          className="absolute top-[64px] right-3 z-30 w-[220px] rounded-[11px] bg-[#f2ede0]/97 border-[2px] border-[#3d3428] text-[#3a3124] shadow-xl overflow-hidden"
        >
          <header className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#b4a688]">
            <span className="text-[12px] font-black truncate">{selected.name ?? info.name}</span>
            <button
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Fechar"
              className="w-6 h-6 shrink-0 rounded-md bg-[#f2ede0] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </header>
          <div className="px-3 py-2 text-[11px] font-bold leading-snug">
            <p className="font-black">
              {selected.kind === 'vaga' ? '' : `Nível ${selected.level} · `}X:{coords.x} Y:{coords.y}
            </p>
            <p>{info.description}</p>
            {isGatherKind(selected.kind) ? (
              renderGather(selected, selected.kind)
            ) : selected.kind === 'vaga' ? null : (
              <p className="mt-1 text-[#7e5410]">Aqui ainda não dá para atacar.</p>
            )}
          </div>
        </aside>
      )}

      {activeModal === 'profile' && selectedProfile && selected && (
        <GovernorProfileModal
          profile={selectedProfile}
          isFavorite={isFavorite}
          isLiked={isLiked}
          onClose={() => setActiveModal(null)}
          onCopyId={handleCopyId}
          onToggleFavorite={handleToggleFavorite}
          onToggleLike={handleToggleLike}
          onVisit={() => {
            setActiveModal(null);
            visitPlace(selected);
          }}
          onScout={() => setActiveModal('scout')}
          onOpenBonuses={() => setActiveModal('bonuses')}
          onReturnToCity={() => {
            setActiveModal(null);
            onExit();
          }}
        />
      )}

      {activeModal === 'scout' && selectedScout && selected && (
        <ScoutReportModal
          report={selectedScout}
          onClose={() => setActiveModal(null)}
          allied={selectedRelation === 'ally'}
          onAttack={() => onGather(selected)}
          onTrainTroops={() => {
            setActiveModal(null);
            onOpenTroops();
          }}
        />
      )}

      {activeModal === 'bonuses' && ownBonuses && (
        <CityBonusesModal
          bonuses={ownBonuses}
          onClose={() => setActiveModal(null)}
          onReturnToCity={onExit}
        />
      )}

      {activeModal === 'visuals' && selected?.kind === 'cidade' && (
        <CastleVisualsModal
          keepLevel={cityLevel}
          currentTier={tier}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Equipes de coleta, logo abaixo da barra de recursos do reino */}
      <div
        data-testid="world-teams"
        className="absolute top-[58px] left-3 z-20 px-3 py-1 rounded-full bg-[#3b3124]/90 text-[#fbf8ef] text-[11px] font-black tabular-nums whitespace-nowrap pointer-events-none"
      >
        <span className="text-[#9fc3f0]">Equipes</span> {marches.length}/{teamTotal}
      </div>

      <button
        type="button"
        onClick={() => centerCityRef.current?.()}
        title="Levar a câmera até o seu Castelo"
        className={`${buttonBase} absolute bottom-3 left-3 z-20 h-[40px] px-3 text-[12px] bg-[#f2ede0]/96 hover:bg-[#fbf8ef] text-[#3a3124]`}
      >
        <LocateFixed className="w-4 h-4" />
        Meu reino
      </button>

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 rounded-full bg-[#3b3124]/90 text-[#fbf8ef] text-[11px] font-black tabular-nums whitespace-nowrap pointer-events-none">
        X:{view.x} Y:{view.y}
        <span className="text-[#e4d9be]"> · {view.region}</span>
      </div>

      <button
        type="button"
        data-testid="world-exit-btn"
        onClick={onExit}
        className={`${buttonBase} absolute bottom-3 right-3 z-20 h-[52px] px-4 text-[14px] bg-[#d6c9a5] hover:bg-[#e5d9b8] text-[#2c2318]`}
      >
        <Castle className="w-5 h-5" />
        Castelo
      </button>
    </div>
  );
};
