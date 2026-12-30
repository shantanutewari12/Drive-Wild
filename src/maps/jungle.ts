import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { assets, cloneModel } from '../assets/AssetLibrary';
import { addPlanarReflection } from '../render/Reflections';
import { WORLD_HALF, WORLD_SIZE, addSafetyWalls, edgeRise, worldMinimap } from './bounds';
import { ChunkStreamer, cellKey, streamRadius } from '../world/Chunks';
import { makeBird, makeDeer, makeElephant, makeMonkey, updateCritters, type Critter } from '../world/Critters';
import { makePond, makeRiver, pondMesh, trackWater, waterMaterial } from '../render/Water';

const SIZE = WORLD_SIZE;
const ROAD_HALF = 5.4;

interface TrackSample {
  x: number;
  z: number;
  y: number;
  tx: number;
  tz: number;
  bank: number;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trackPoint(a: number): { x: number; z: number } {
  const r = 40 + Math.sin(a * 2) * 7 + Math.sin(a * 3) * 3.5;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r * 0.92 };
}

function hillHeight(x: number, z: number): number {
  const mountains = Math.max(0, Math.hypot(x + 150, z - 140) < 70 ? 10 - Math.hypot(x + 150, z - 140) * 0.12 : 0);
  return (
    Math.sin(x * 0.035) * 3.4 +
    Math.cos(z * 0.028) * 3.0 +
    Math.sin((x + z) * 0.018) * 2.2 +
    Math.sin(x * 0.09) * Math.cos(z * 0.07) * 0.9 +
    mountains
  );
}

const RIVER_Z = 58;
const MUD_PATCHES = [
  { x: 18, z: 22, r: 7 },
  { x: -36, z: -18, r: 8 },
  { x: 70, z: -40, r: 6.5 },
  { x: -80, z: 30, r: 7.5 },
];
const CLEARINGS = [
  { x: 20, z: -70, r: 22 },
  { x: -90, z: -50, r: 18 },
  { x: 100, z: 20, r: 16 },
];
const PONDS = [
  { x: -90, z: -50, r: 12 },
  { x: 100, z: 20, r: 11 },
];

function inRiver(x: number, z: number): boolean {
  return Math.abs(z - RIVER_Z) < 7.2 && Math.abs(x) < WORLD_HALF - 24;
}

function inMud(x: number, z: number): boolean {
  return MUD_PATCHES.some((p) => Math.hypot(x - p.x, z - p.z) < p.r);
}

function inClearing(x: number, z: number): boolean {
  return CLEARINGS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r);
}

function buildTrack(): TrackSample[] {
  const samples: TrackSample[] = [];
  const count = 96;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const p = trackPoint(a);
    const flat = i < 4 || i > count - 4;
    const y = flat ? 1.6 : 1.6 + Math.sin(a * 2) * 1.7 + Math.sin(a * 5) * 0.45;
    samples.push({ x: p.x, z: p.z, y, tx: 0, tz: 1, bank: 0 });
  }
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    samples[i].tx = tx / len;
    samples[i].tz = tz / len;
    const ax = next.x - samples[i].x;
    const az = next.z - samples[i].z;
    const bx = samples[i].x - prev.x;
    const bz = samples[i].z - prev.z;
    const cross = bx * az - bz * ax;
    samples[i].bank = THREE.MathUtils.clamp(cross * 0.045, -0.28, 0.28);
  }
  return samples;
}

function nearestTrack(samples: TrackSample[], x: number, z: number): { dist: number; sample: TrackSample; side: number; roadY: number } {
  let best = Infinity;
  let sample = samples[0];
  let side = 0;
  let roadY = sample.y;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz || 1;
    const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1);
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < best) {
      best = d;
      sample = t < 0.5 ? a : b;
      const tx = a.tx + (b.tx - a.tx) * t;
      const tz = a.tz + (b.tz - a.tz) * t;
      const n = Math.hypot(tx, tz) || 1;
      side = (x - px) * (-tz / n) + (z - pz) * (tx / n);
      const bank = a.bank + (b.bank - a.bank) * t;
      roadY = a.y + (b.y - a.y) * t + side * Math.tan(bank);
    }
  }
  return { dist: Math.sqrt(best), sample, side, roadY };
}

export function jungleHeight(samples: TrackSample[], x: number, z: number): number {
  const near = nearestTrack(samples, x, z);
  const roadY = near.roadY;
  const hills = hillHeight(x, z) + 0.4;
  let y: number;
  if (near.dist < ROAD_HALF + 1.2) y = roadY;
  else {
    const blend = THREE.MathUtils.smoothstep(near.dist, ROAD_HALF + 1.2, ROAD_HALF + 10);
    y = THREE.MathUtils.lerp(roadY, hills, blend);
  }
  if (near.dist > ROAD_HALF + 2) {
    const across = 1 - THREE.MathUtils.smoothstep(Math.abs(z - RIVER_Z), 3.2, 8);
    const along = 1 - THREE.MathUtils.smoothstep(Math.abs(x), WORLD_HALF - 50, WORLD_HALF - 24);
    y -= 2.6 * across * along;
  }
  for (const pond of PONDS) {
    const d = Math.hypot(x - pond.x, z - pond.z);
    if (d < pond.r + 3) y -= (1 - THREE.MathUtils.smoothstep(d, pond.r * 0.35, pond.r + 3)) * 1.15;
  }
  return y + edgeRise(x, z, 22);
}

function pondDepth(x: number, z: number, samples: TrackSample[]): { depth: number; surface: number } | null {
  for (const pond of PONDS) {
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r) {
      const surface = jungleHeight(samples, pond.x, pond.z) + 0.84;
      return { depth: Math.max(0.2, surface - jungleHeight(samples, x, z)), surface };
    }
  }
  return null;
}

function terrainMesh(samples: TrackSample[], quality: QualitySettings): { mesh: THREE.Mesh; vertices: Float32Array; indices: Uint32Array } {
  const seg = quality.level === 'low' ? 96 : quality.level === 'medium' ? 128 : 160;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, jungleHeight(samples, x, z));
  }
  geo.computeVertexNormals();
  const forest = assets.forest!;
  forest.map.repeat.set(56, 56);
  forest.normalMap.repeat.set(56, 56);
  forest.roughnessMap.repeat.set(56, 56);
  const mat = new THREE.MeshStandardMaterial({
    map: forest.map,
    normalMap: forest.normalMap,
    roughnessMap: forest.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
    normalScale: new THREE.Vector2(1.1, 1.1),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  const vertices = new Float32Array(pos.array as ArrayLike<number>);
  const indices = geo.index ? new Uint32Array(geo.index.array as ArrayLike<number>) : new Uint32Array();
  return { mesh, vertices, indices };
}

function roadMesh(samples: TrackSample[]): THREE.Mesh {
  const mud = assets.mud!;
  mud.map.repeat.set(1, 18);
  mud.normalMap.repeat.set(1, 18);
  mud.roughnessMap.repeat.set(1, 18);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const n = samples.length;
  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const nx = -s.tz;
    const nz = s.tx;
    const bank = Math.tan(s.bank);
    for (const side of [-1, 1]) {
      const x = s.x + nx * side * ROAD_HALF;
      const z = s.z + nz * side * ROAD_HALF;
      const y = s.y + side * ROAD_HALF * bank + 0.03;
      positions.push(x, y, z);
      uvs.push(side < 0 ? 0 : 1, i / 8);
    }
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: mud.map,
      normalMap: mud.normalMap,
      roughnessMap: mud.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
    }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

function preparePrototype(name: string, height: number): THREE.Object3D {
  const root = cloneModel(name);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = height / Math.max(0.001, size.y);
  root.scale.setScalar(scale);
  root.position.y -= box.min.y * scale;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((mat) => {
      const src = mat as THREE.MeshStandardMaterial;
      const std = new THREE.MeshStandardMaterial({
        color: src.color ? src.color.clone().multiplyScalar(0.55) : new THREE.Color(0x3d5a32),
        map: src.map ?? null,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.28,
      });
      return std;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
  return root;
}

function bakePrototype(root: THREE.Object3D): THREE.Mesh {
  root.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geos.push(geo);
    materials.push(Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);
  });
  const merged = geos.length ? mergeGeometries(geos, true) : null;
  const baked = new THREE.Mesh(merged ?? geos[0] ?? new THREE.BoxGeometry(1, 2, 1), merged ? materials : materials[0] ?? new THREE.MeshStandardMaterial({ color: 0x3d5a32 }));
  baked.castShadow = false;
  baked.receiveShadow = true;
  return baked;
}

function instancePrototype(
  proto: THREE.Object3D,
  spots: { x: number; y: number; z: number; rot: number; scale: number }[],
  shadows: boolean,
): THREE.Group {
  const group = new THREE.Group();
  proto.updateMatrixWorld(true);
  proto.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, spots.length);
    inst.castShadow = false;
    void shadows;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    spots.forEach((spot, i) => {
      dummy.position.set(spot.x, spot.y, spot.z);
      dummy.rotation.set(0, spot.rot, 0);
      dummy.scale.setScalar(spot.scale);
      dummy.updateMatrix();
      const matrix = new THREE.Matrix4().multiplyMatrices(dummy.matrix, mesh.matrixWorld);
      inst.setMatrixAt(i, matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });
  return group;
}

export function buildJungle(
  _scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  const samples = buildTrack();
  const terrain = terrainMesh(samples, quality);
  group.add(terrain.mesh);
  physics.addTrimesh(terrain.vertices, terrain.indices);

  const road = roadMesh(samples);
  group.add(road);

  const waterMeshes: THREE.Mesh[] = [];
  const puddleAt = [8, 22, 40, 62, 80];
  for (const idx of puddleAt) {
    const s = samples[idx];
    const side = 3.4;
    const x = s.x + -s.tz * side;
    const z = s.z + s.tx * side;
    const y = s.y + 0.08;
    const geo = new THREE.CircleGeometry(2.1, 18);
    geo.rotateX(-Math.PI / 2);
    const puddle = trackWater(new THREE.Mesh(geo, waterMaterial()));
    puddle.position.set(x, y, z);
    group.add(puddle);
    waterMeshes.push(puddle);
  }

  const rand = rng(42);
  const treeNames = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5', 'PineTree_1', 'PineTree_3', 'Willow_2', 'BirchTree_2'];
  const bushNames = ['Bush_1', 'Bush_2', 'BushBerries_1', 'Plant_1', 'Plant_3'];
  const grassNames = ['Grass', 'Grass_2', 'Flowers'];
  const rockNames = ['Rock_1', 'Rock_3', 'Rock_5', 'Rock_Moss_2', 'Rock_Moss_4', 'TreeStump_Moss', 'WoodLog_Moss'];

  const treeCount = quality.level === 'low' ? 220 : quality.level === 'medium' ? 320 : 400;
  const bushCount = quality.level === 'low' ? 90 : 170;
  const grassCount = quality.level === 'low' ? 120 : quality.level === 'medium' ? 200 : 280;
  const rockCount = quality.level === 'low' ? 48 : 90;

  const scatter = (count: number, minR: number, maxR: number, scaleJitter: number) => {
    const spots: { x: number; y: number; z: number; rot: number; scale: number }[] = [];
    let guard = 0;
    while (spots.length < count && guard < count * 16) {
      guard++;
      const x = (rand() - 0.5) * (SIZE - 28);
      const z = (rand() - 0.5) * (SIZE - 28);
      if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 10) continue;
      const near = nearestTrack(samples, x, z);
      if (near.dist < minR || near.dist > maxR) continue;
      if (inRiver(x, z) || inClearing(x, z)) continue;
      spots.push({
        x,
        y: jungleHeight(samples, x, z),
        z,
        rot: rand() * Math.PI * 2,
        scale: 0.85 + rand() * scaleJitter,
      });
    }
    return spots;
  };

  const stream = new ChunkStreamer(streamRadius(quality.level));
  const addStreamed = (
    spots: { x: number; y: number; z: number; rot: number; scale: number }[],
    proto: THREE.Object3D,
    shadows: boolean,
  ) => {
    const buckets = new Map<string, typeof spots>();
    for (const spot of spots) {
      const key = cellKey(spot.x, spot.z);
      const list = buckets.get(key) ?? [];
      list.push(spot);
      buckets.set(key, list);
    }
    for (const list of buckets.values()) {
      const chunk = instancePrototype(proto, list, shadows);
      group.add(chunk);
      stream.add(list[0].x, list[0].z, chunk);
    }
  };

  const treeSpots = scatter(treeCount, ROAD_HALF + 3.2, WORLD_HALF * 2, 0.45);
  treeNames.forEach((name, i) => {
    const spots = treeSpots.filter((_, idx) => idx % treeNames.length === i);
    if (!spots.length) return;
    addStreamed(spots, bakePrototype(preparePrototype(name, 9.5)), quality.shadows);
  });
  bushNames.forEach((name, i) => {
    const spots = scatter(Math.ceil(bushCount / bushNames.length), ROAD_HALF + 1.6, WORLD_HALF * 2, 0.5).filter((_, idx) => idx % 1 === 0);
    void i;
    addStreamed(spots, bakePrototype(preparePrototype(name, name.startsWith('Plant') ? 1.1 : 1.8)), quality.shadows);
  });
  grassNames.forEach((name) => {
    const spots = scatter(Math.ceil(grassCount / grassNames.length), ROAD_HALF + 0.8, 16, 0.6);
    group.add(instancePrototype(bakePrototype(preparePrototype(name, name === 'Flowers' ? 0.55 : 0.7)), spots, false));
  });
  rockNames.forEach((name, i) => {
    const spots = scatter(Math.ceil(rockCount / rockNames.length), ROAD_HALF + 2.2, WORLD_HALF * 2, 0.7);
    void i;
    const h = name.startsWith('Wood') || name.startsWith('Tree') ? 0.7 : 1.3;
    addStreamed(spots, bakePrototype(preparePrototype(name, h)), quality.shadows);
  });
  stream.update(new THREE.Vector3(samples[0].x, 0, samples[0].z));

  for (const s of treeSpots) {
    if (nearestTrack(samples, s.x, s.z).dist < ROAD_HALF + 16) physics.addPost(s.x, s.y, s.z, 0.38, 3.4);
  }

  addSafetyWalls(physics);

  const placeBuilding = (name: string, x: number, z: number, height: number, rot: number) => {
    const obj = preparePrototype(name, height);
    obj.position.set(x, jungleHeight(samples, x, z), z);
    obj.rotation.y = rot;
    group.add(obj);
  };
  placeBuilding('House_3', 62, 18, 6.2, -0.6);
  placeBuilding('Tent', 58, 28, 2.4, 0.4);
  placeBuilding('Tent', -64, -22, 2.3, 1.2);
  placeBuilding('Bonfire', 56, 24, 0.7, 0);
  for (let i = 0; i < 6; i++) placeBuilding('Fence', 54 + i * 1.6, 12, 1.3, 0.2);

  const riverY = jungleHeight(samples, 24, RIVER_Z) + 0.95;
  const river = makeRiver(760, 16, (x) => jungleHeight(samples, x, RIVER_Z) + 0.95, RIVER_Z);
  group.add(river);
  waterMeshes.push(river);
  if (quality.reflections && quality.level === 'high') addPlanarReflection(group, 14, 6, 0, riverY + 0.03, RIVER_Z, quality, 0x6f8d86);

  const bridgeY = riverY + 1.15;
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.4, 16),
    new THREE.MeshStandardMaterial({ color: 0x6a5136, roughness: 0.8 }),
  );
  bridge.position.set(0, bridgeY, RIVER_Z);
  group.add(bridge);
  physics.addBox(0, bridgeY, RIVER_Z, 4, 0.2, 8);
  const railMat = new THREE.MeshStandardMaterial({ color: 0x4a3824, roughness: 0.75 });
  for (const x of [-3.6, 3.6]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 16), railMat);
    rail.position.set(x, bridgeY + 0.5, RIVER_Z);
    group.add(rail);
  }

  const cliff = new THREE.Mesh(
    new THREE.BoxGeometry(10, 9, 4),
    new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.92 }),
  );
  cliff.position.set(148, riverY + 3.4, RIVER_Z + 7.2);
  group.add(cliff);
  physics.addBox(148, riverY + 3.4, RIVER_Z + 7.2, 5, 4.5, 2);
  const fall = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 9),
    new THREE.MeshPhysicalMaterial({
      color: 0xc5eef8,
      transparent: true,
      opacity: 0.72,
      roughness: 0.08,
      side: THREE.DoubleSide,
    }),
  );
  fall.position.set(148, riverY + 3.6, RIVER_Z + 4.8);
  group.add(fall);

  const mudMat = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.95, metalness: 0.02 });
  for (const patch of MUD_PATCHES) {
    const mud = new THREE.Mesh(new THREE.CircleGeometry(patch.r, 18), mudMat);
    mud.rotation.x = -Math.PI / 2;
    mud.position.set(patch.x, jungleHeight(samples, patch.x, patch.z) + 0.04, patch.z);
    group.add(mud);
  }

  const critters: Critter[] = [];
  const addCritter = (root: THREE.Group, x: number, z: number, kind: Critter['kind'], speed: number, y = 0) => {
    const gy = kind === 'bird' ? jungleHeight(samples, x, z) + 7 + y : jungleHeight(samples, x, z);
    root.position.set(x, gy, z);
    group.add(root);
    critters.push({ root, x, z, y: gy, yaw: x * 0.01, speed, phase: critters.length, kind, radius: 40 });
  };
  for (let i = 0; i < (quality.level === 'low' ? 4 : 8); i++) addCritter(makeDeer(), -40 + i * 18, -90 - (i % 3) * 12, 'ground', 1.3);
  for (let i = 0; i < (quality.level === 'low' ? 2 : 4); i++) addCritter(makeElephant(), 110 + i * 16, 120, 'ground', 0.7);
  for (let i = 0; i < (quality.level === 'low' ? 3 : 6); i++) addCritter(makeMonkey(), -120, 40 + i * 10, 'ground', 1.1);
  for (let i = 0; i < (quality.level === 'low' ? 6 : 12); i++) addCritter(makeBird(i % 2 ? 0xc45c26 : 0x2a6f4e), -20 + i * 8, 10, 'bird', 0.8, i * 0.3);
  for (const spot of PONDS) {
    const pond = makePond(spot.r, spot.x, jungleHeight(samples, spot.x, spot.z) + 0.84, spot.z, 1.05);
    group.add(pond);
    waterMeshes.push(pondMesh(pond));
  }

  const racingLine = samples.map((s) => new THREE.Vector3(s.x, s.y + 0.4, s.z));
  const checkpoints = [0, 24, 48, 72].map((i) => racingLine[i].clone());
  const spawnSample = samples[0];
  const yaw = Math.atan2(spawnSample.tx, spawnSample.tz);

  return {
    group,
    spawn: { x: spawnSample.x, y: spawnSample.y + 0.2, z: spawnSample.z, yaw },
    checkpoints,
    racingLine,
    waterMeshes,
    wetRoadMeshes: [road],
    neonMeshes: [],
    minimapBounds: worldMinimap(),
    surfaceAt: (x, z) => {
      if (inRiver(x, z) || pondDepth(x, z, samples)) return { grip: 0.38, splash: 'water', kind: 'water' };
      if (inMud(x, z)) return { grip: 0.55, splash: 'mud', kind: 'mud' };
      return { grip: 1, splash: 'none', kind: 'dirt' };
    },
    waterAt: (x, z) => {
      const pond = pondDepth(x, z, samples);
      if (pond) return pond;
      if (!inRiver(x, z)) return null;
      const surface = jungleHeight(samples, x, RIVER_Z) + 0.95;
      return { depth: Math.max(0.25, surface - jungleHeight(samples, x, z)), surface };
    },
    stream,
    update: (dt, car, time) => {
      stream.update(car);
      updateCritters(critters, dt, car, time, (x, z) => jungleHeight(samples, x, z));
    },
  };
}
