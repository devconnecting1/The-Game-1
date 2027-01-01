/**
 * Nuvens na web. Cada grupo de folhas vira UMA geometria (um só desenho na placa de vídeo), com
 * as texturas de `clouds.ts` juntas num atlas e a cor/opacidade de cada folha nos vértices.
 */
import * as THREE from 'three';
import {
  borderCloudSprites,
  BORDER_CLOUDS,
  CLOUD_SHADOW,
  CLOUD_SHADOW_ALPHA,
  CLOUD_SHADOW_OFFSET,
  CLOUD_VARIANTS,
  cloudTextureData,
  cumulusSprites,
  WORLD_CLOUDS,
  worldCloudAt,
  type CloudSprite,
} from '../game/clouds';
import type { RGB } from '../game/sceneTypes';

const CELL = 128;

/** Uma folha já posicionada: centro, medidas, giro, textura, cor e opacidade. */
export type CloudSheet = Pick<CloudSprite, 'w' | 'd' | 'yaw' | 'alpha' | 'variant' | 'color'> & {
  x: number;
  y: number;
  z: number;
};

export function createCloudAtlas(): THREE.DataTexture {
  const data = new Uint8Array(CELL * 2 * CELL * 2 * 4);
  for (let variant = 0; variant < CLOUD_VARIANTS; variant++) {
    const cell = cloudTextureData(variant, CELL);
    const ox = (variant % 2) * CELL;
    const oy = Math.floor(variant / 2) * CELL;
    for (let y = 0; y < CELL; y++) {
      data.set(cell.subarray(y * CELL * 4, (y + 1) * CELL * 4), ((oy + y) * CELL * 2 + ox) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, CELL * 2, CELL * 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function buildCloudGeometry(sheets: CloudSheet[]): THREE.BufferGeometry {
  // De baixo para cima: visto do alto, a folha de cima é desenhada por último
  const ordered = [...sheets].sort((a, b) => a.y - b.y);
  const position = new Float32Array(ordered.length * 12);
  const uv = new Float32Array(ordered.length * 8);
  const color = new Float32Array(ordered.length * 16);
  const index: number[] = [];
  const tint = new THREE.Color();
  ordered.forEach((s, i) => {
    const cos = Math.cos(s.yaw);
    const sin = Math.sin(s.yaw);
    const corners: Array<[number, number]> = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ];
    tint.setRGB(s.color[0], s.color[1], s.color[2], THREE.SRGBColorSpace);
    corners.forEach(([cx, cz], j) => {
      const lx = cx * s.w;
      const lz = cz * s.d;
      position.set([s.x + lx * cos + lz * sin, s.y, s.z - lx * sin + lz * cos], i * 12 + j * 3);
      uv.set([((s.variant % 2) + cx + 0.5) / 2, (Math.floor(s.variant / 2) + cz + 0.5) / 2], i * 8 + j * 2);
      color.set([tint.r, tint.g, tint.b, s.alpha], i * 16 + j * 4);
    });
    const b = i * 4;
    index.push(b, b + 2, b + 1, b, b + 3, b + 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 4));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function createCloudMaterial(atlas: THREE.Texture, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: atlas,
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

/** Uma nuvem solta e a sombra dela, centradas na origem do grupo (o grupo anda). */
export function createDriftingCloud(
  atlas: THREE.Texture,
  puffs: CloudSprite[],
  height: number,
  groundY: number
): { group: THREE.Group; body: THREE.MeshBasicMaterial; shade: THREE.MeshBasicMaterial; dispose: () => void } {
  const group = new THREE.Group();
  const bodyGeo = buildCloudGeometry(puffs.map((p) => ({ ...p, x: p.dx, y: height + p.dy, z: p.dz })));
  const shadeGeo = buildCloudGeometry([
    {
      ...puffs[0],
      x: CLOUD_SHADOW_OFFSET.x,
      y: groundY,
      z: CLOUD_SHADOW_OFFSET.z,
      alpha: CLOUD_SHADOW_ALPHA,
      color: CLOUD_SHADOW,
    },
  ]);
  const body = createCloudMaterial(atlas, 1);
  const shade = createCloudMaterial(atlas, 1);
  const cloud = new THREE.Mesh(bodyGeo, body);
  const shadow = new THREE.Mesh(shadeGeo, shade);
  cloud.renderOrder = 4;
  shadow.renderOrder = 1;
  group.add(shadow, cloud);
  const dispose = () => [bodyGeo, shadeGeo, body, shade].forEach((d) => d.dispose());
  return { group, body, shade, dispose };
}

const WORLD_SHADOW_Y = 1.6;

/** Mapa do Mundo: poucas nuvens que acompanham a câmera e os bancos que escondem a borda. */
export function createWorldClouds(scene: THREE.Scene, mistStart: number, count: number = WORLD_CLOUDS.count) {
  const atlas = createCloudAtlas();
  const borderGeo = buildCloudGeometry(borderCloudSprites(mistStart));
  const borderMat = createCloudMaterial(atlas, BORDER_CLOUDS.opacity);
  const border = new THREE.Mesh(borderGeo, borderMat);
  border.renderOrder = 3;
  scene.add(border);

  const drifting = Array.from({ length: count }, (_, i) => {
    const cloud = createDriftingCloud(
      atlas,
      cumulusSprites(i + 11, WORLD_CLOUDS.width, WORLD_CLOUDS.depth),
      WORLD_CLOUDS.height,
      WORLD_SHADOW_Y
    );
    scene.add(cloud.group);
    return cloud;
  });

  return {
    update(seconds: number, center: THREE.Vector3, dist: number): void {
      drifting.forEach((cloud, i) => {
        const at = worldCloudAt(i, seconds, center.x, center.z, dist);
        cloud.group.position.set(at.x, 0, at.z);
        cloud.group.visible = at.opacity > 0.01;
        cloud.body.opacity = at.opacity;
        cloud.shade.opacity = at.opacity;
      });
    },
    /** Cores da hora do dia: as nuvens soltas seguem o céu; as da borda, a névoa. */
    tint(cloudTint: RGB, mist: RGB): void {
      for (const cloud of drifting) {
        cloud.body.color.setRGB(cloudTint[0], cloudTint[1], cloudTint[2], THREE.SRGBColorSpace);
        cloud.shade.color.copy(cloud.body.color);
      }
      borderMat.color.setRGB(
        (mist[0] + cloudTint[0]) / 2,
        (mist[1] + cloudTint[1]) / 2,
        (mist[2] + cloudTint[2]) / 2,
        THREE.SRGBColorSpace
      );
    },
    dispose(): void {
      scene.remove(border, ...drifting.map((c) => c.group));
      drifting.forEach((c) => c.dispose());
      [borderGeo, borderMat, atlas].forEach((d) => d.dispose());
    },
  };
}
