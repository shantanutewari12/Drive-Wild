import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap, MapMover } from './types';
import { makeAlbedo, makeNormalFromNoise, makeRoadTexture, makeRoughness } from '../render/Textures';
import { WORLD_HALF, WORLD_SIZE, addNaturalBounds, worldMinimap } from './bounds';
import { updateActors, type Actor } from '../world/Actors';
import { updateCritters, type Critter } from '../world/Critters';
import { ChunkStreamer, cellKey, streamRadius } from '../world/Chunks';
import { makePond, pondMesh } from '../render/Water';
import { assets, cloneModel } from '../assets/AssetLibrary';

const FLYOVER_Z = 78;
const CANAL = { x: 86, z: 36, r: 12, surface: 0.48 };

const BUILDINGS = [
  'building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g',
  'building-h', 'building-i', 'building-j', 'building-k', 'building-l', 'building-m', 'building-n',
];
const TOWERS = ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d', 'building-skyscraper-e'];

function fit(name: string, height: number): THREE.Group {
  const root = cloneModel(name);
  root.updateMatrixWorld(true);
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
    mesh.frustumCulled = true;
  });
  return root;
}

function onRoad(x: number, z: number): boolean {
  const ring = Math.hypot(x, z);
  if (ring > 30 && ring < 52) return true;
  if (Math.abs(x) < 8 || Math.abs(z) < 8) return true;
  if (Math.abs(z - 120) < 7 || Math.abs(x + 120) < 7) return true;
  if (Math.abs(z - FLYOVER_Z) < 12 && Math.abs(x) < 90) return true;
  if (Math.hypot(x - CANAL.x, z - CANAL.z) < CANAL.r + 4) return true;
  return false;
}

function walker(index: number): { root: THREE.Group; mixer: THREE.AnimationMixer | null } {
  const id = index % 2 ? 'female' : 'male';
  const source = assets.people[id];
  if (!source) {
    const root = new THREE.Group();
    return { root, mixer: null };
  }
  const root = cloneSkinned(source) as THREE.Group;
  const clip = source.animations.find((item) => /Walk$/i.test(item.name));
  let mixer: THREE.AnimationMixer | null = null;
  if (clip) {
    mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixer.update(index * 0.17);
  }
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = false;
  });
  return { root, mixer };
}

function parkedCar(color: number): THREE.Group {
  const ids = [...assets.cars.keys()];
  const pack = ids.length ? assets.cars.get(ids[color % ids.length]) : null;
  if (pack) {
    const root = pack.low.clone(true);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = false;
    });
    return root;
  }
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 3.8), new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 }));
  body.position.y = 0.55;
  root.add(body);
  return root;
}

export function buildCity(
  _scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  physics.addGround(WORLD_HALF + 16);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE + 32, WORLD_SIZE + 32),
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#3a4038', 256, 16, 36),
      roughnessMap: makeRoughness(0.9, 12),
      normalMap: makeNormalFromNoise(128, 8),
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const roadMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(),
    roughnessMap: makeRoughness(0.55, 12),
    normalMap: makeNormalFromNoise(128, 6),
    roughness: 0.48,
    metalness: 0.12,
  });
  const road = new THREE.Mesh(new THREE.RingGeometry(32, 46, 80), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.03;
  road.receiveShadow = true;
  roadMat.map!.repeat.set(8, 8);
  group.add(road);

  const streetMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(),
    roughness: 0.5,
    metalness: 0.1,
    normalMap: makeNormalFromNoise(64, 4),
  });
  const streets = [
    { x: 0, z: 0, w: 12, d: 720 },
    { x: 0, z: 0, w: 720, d: 12 },
    { x: 0, z: 120, w: 640, d: 9 },
    { x: -120, z: 0, w: 9, d: 640 },
    { x: 62, z: 36, w: 48, d: 8 },
  ];
  for (const street of streets) {
    const laneMat = streetMat.clone();
    laneMat.map = makeRoadTexture();
    laneMat.map.repeat.set(Math.max(1, street.w / 8), Math.max(1, street.d / 8));
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(street.w, street.d), laneMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(street.x, 0.028, street.z);
    lane.receiveShadow = true;
    group.add(lane);
  }

  const dashMat = new THREE.MeshStandardMaterial({ color: 0xe6d27a, roughness: 0.55 });
  for (let i = -18; i <= 18; i++) {
    if (Math.abs(i) < 2) continue;
    const along = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.4), dashMat);
    along.rotation.x = -Math.PI / 2;
    along.position.set(0, 0.048, i * 8);
    group.add(along);
    const across = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.18), dashMat);
    across.rotation.x = -Math.PI / 2;
    across.position.set(i * 8, 0.048, 0);
    group.add(across);
  }

  const crossMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7 });
  for (const cross of [
    { x: 0, z: 14, w: 10, d: 2.2 },
    { x: 0, z: -14, w: 10, d: 2.2 },
    { x: 14, z: 0, w: 2.2, d: 10 },
    { x: -14, z: 0, w: 2.2, d: 10 },
  ]) {
    for (let i = -2; i <= 2; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(cross.w > 4 ? 0.7 : cross.w, cross.d > 4 ? 0.7 : cross.d), crossMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(cross.x + (cross.w > 4 ? i * 1.5 : 0), 0.05, cross.z + (cross.d > 4 ? i * 1.5 : 0));
      group.add(stripe);
    }
  }

  const walkMat = new THREE.MeshStandardMaterial({
    map: makeAlbedo('#9a958c', 128, 10, 18),
    roughness: 0.88,
    metalness: 0.02,
  });
  for (const walk of [
    { x: 7.4, z: 0, w: 2.4, d: 700 },
    { x: -7.4, z: 0, w: 2.4, d: 700 },
    { x: 0, z: 7.4, w: 700, d: 2.4 },
    { x: 0, z: -7.4, w: 700, d: 2.4 },
  ]) {
    const path = new THREE.Mesh(new THREE.PlaneGeometry(walk.w, walk.d), walkMat);
    path.rotation.x = -Math.PI / 2;
    path.position.set(walk.x, 0.045, walk.z);
    group.add(path);
  }
  const ringWalk = new THREE.Mesh(new THREE.RingGeometry(46.2, 50.4, 80), walkMat);
  ringWalk.rotation.x = -Math.PI / 2;
  ringWalk.position.y = 0.046;
  group.add(ringWalk);

  const stream = new ChunkStreamer(streamRadius(quality.level));
  const buildingCount = quality.level === 'low' ? 70 : quality.level === 'medium' ? 100 : 120;
  const spots: { x: number; z: number; h: number; rot: number; tower: boolean; name: string }[] = [];
  for (let gx = -14; gx <= 14 && spots.length < buildingCount; gx++) {
    for (let gz = -14; gz <= 14 && spots.length < buildingCount; gz++) {
      if (gx === 0 && gz === 0) continue;
      const x = gx * 26 + ((gz * 13) % 5) - 2;
      const z = gz * 26 + ((gx * 7) % 5) - 2;
      if (onRoad(x, z)) continue;
      if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 28) continue;
      const tower = (gx + gz + 28) % 6 === 0;
      const pick = (list: string[], n: number) => list[((n % list.length) + list.length) % list.length];
      const name = tower ? pick(TOWERS, gx + gz) : pick(BUILDINGS, gx * 3 + gz);
      const h = tower ? 34 + ((gx * 5 + gz) % 5) * 7 : 11 + ((gx * 3 + gz * 5 + 20) % 7) * 2.4;
      spots.push({ x, z, h, rot: ((gx + gz) % 4) * (Math.PI / 2), tower, name });
      physics.addBox(x, h / 2, z, tower ? 6 : 5.2, h / 2, tower ? 6 : 5.2);
    }
  }

  const buckets = new Map<string, typeof spots>();
  for (const spot of spots) {
    const key = `${spot.name}:${cellKey(spot.x, spot.z)}`;
    const list = buckets.get(key) ?? [];
    list.push(spot);
    buckets.set(key, list);
  }
  for (const list of buckets.values()) {
    const proto = fit(list[0].name, list[0].h);
    proto.updateMatrixWorld(true);
    const chunk = new THREE.Group();
    proto.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = true;
      const dummy = new THREE.Object3D();
      list.forEach((spot, i) => {
        dummy.position.set(spot.x, 0, spot.z);
        dummy.rotation.set(0, spot.rot, 0);
        dummy.scale.setScalar(spot.h / list[0].h);
        dummy.updateMatrix();
        inst.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(dummy.matrix, mesh.matrixWorld));
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      chunk.add(inst);
    });
    group.add(chunk);
    stream.add(list[0].x, list[0].z, chunk);
  }

  const lampCount = quality.level === 'low' ? 16 : 24;
  for (let i = 0; i < lampCount; i++) {
    const along = i >= lampCount / 2;
    const t = ((i % (lampCount / 2)) / (lampCount / 2)) * 560 - 280;
    const x = along ? (i % 2 === 0 ? 8.6 : -8.6) : t;
    const z = along ? t : i % 2 === 0 ? 8.6 : -8.6;
    if (Math.hypot(x, z) < 28) continue;
    const lamp = fit('light-curved', 6.2);
    lamp.position.set(x, 0, z);
    lamp.rotation.y = along ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : z > 0 ? Math.PI : 0;
    group.add(lamp);
    stream.add(x, z, lamp);
    if (quality.level === 'high' && i % 10 === 0) {
      const light = new THREE.PointLight(0xffd2a0, 4, 16);
      light.position.set(x, 5.6, z);
      group.add(light);
    }
  }

  for (const [x, z, name] of [[72, 64, 'building-skyscraper-d'], [-74, 66, 'building-skyscraper-b'], [70, -68, 'building-skyscraper-c'], [-68, -72, 'building-skyscraper-e']] as const) {
    const tower = fit(name, 48);
    tower.position.set(x, 0, z);
    group.add(tower);
    physics.addBox(x, 24, z, 7, 24, 7);
  }

  const shopNames = ['building-c', 'building-e', 'building-a', 'building-d'];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.18;
    const x = Math.cos(a) * 58;
    const z = Math.sin(a) * 58;
    if (onRoad(x, z)) continue;
    const shop = fit(shopNames[i % shopNames.length], 8.5);
    shop.position.set(x, 0, z);
    shop.lookAt(0, 0, 0);
    group.add(shop);
    physics.addBox(x, 4, z, 4, 4, 4);
    const awning = fit('detail-awning', 1.4);
    awning.position.set(x * 0.92, 2.6, z * 0.92);
    group.add(awning);
    if (i % 2 === 0) {
      const parasol = fit('detail-parasol-a', 2.2);
      parasol.position.set(x * 0.86, 0, z * 0.86);
      group.add(parasol);
    }
  }

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(74, 0.55, 10),
    new THREE.MeshStandardMaterial({ map: makeRoadTexture(), roughness: 0.55, metalness: 0.18 }),
  );
  deck.position.set(0, 5.2, FLYOVER_Z);
  group.add(deck);
  physics.addBox(0, 5.2, FLYOVER_Z, 37, 0.28, 5);
  for (const x of [-30, 0, 30]) {
    const pillar = fit('bridge-pillar', 5.2);
    pillar.position.set(x, 0, FLYOVER_Z);
    group.add(pillar);
    physics.addBox(x, 2.5, FLYOVER_Z, 0.7, 2.5, 0.7);
  }
  const run = 36;
  const rise = 5.45;
  const slope = Math.atan2(rise, run);
  const rampLength = Math.hypot(run, rise) + 0.6;
  const rampMat = new THREE.MeshStandardMaterial({ map: makeRoadTexture(), roughness: 0.58 });
  for (const end of [-1, 1]) {
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLength, 0.5, 10), rampMat);
    ramp.position.set(end * (37 + run / 2), rise / 2 - 0.25 / Math.cos(slope), FLYOVER_Z);
    ramp.rotation.z = -end * slope;
    group.add(ramp);
    physics.addBox(ramp.position.x, ramp.position.y, FLYOVER_Z, rampLength / 2, 0.25, 5, ramp.quaternion);
  }

  const signals: { lamps: THREE.Object3D[]; t: number }[] = [];
  for (const [x, z] of [[39, 8], [-39, -8], [8, 39], [-8, -39], [18, 120], [-18, -120]] as const) {
    const light = fit('traffic-light', 4.4);
    light.position.set(x, 0, z);
    group.add(light);
    const sign = fit('road-sign-street', 2.6);
    sign.position.set(x + 1.4, 0, z);
    group.add(sign);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.8 }),
    );
    lamp.position.set(x, 3.4, z);
    group.add(lamp);
    signals.push({ lamps: [lamp], t: x + z });
  }

  const treeCount = quality.level === 'low' ? 28 : 48;
  for (let i = 0; i < treeCount; i++) {
    const x = ((i * 53) % 640) - 320;
    const z = ((i * 97) % 640) - 320;
    if (onRoad(x, z) || Math.hypot(x, z) < 54) continue;
    const name = i % 3 === 0 ? 'PineTree_1' : i % 2 ? 'CommonTree_1' : 'CommonTree_2';
    if (!assets.models.has(name)) continue;
    const tree = fit(name, 7 + (i % 4));
    tree.position.set(x, 0, z);
    group.add(tree);
    stream.add(x, z, tree);
  }

  const actors: Actor[] = [];
  const mixers: THREE.AnimationMixer[] = [];
  const movers: MapMover[] = [];
  const peopleCount = quality.level === 'low' ? 6 : 8;
  for (let i = 0; i < peopleCount; i++) {
    const a = (i / peopleCount) * Math.PI * 2;
    const made = walker(i);
    const x = Math.cos(a) * 48.4;
    const z = Math.sin(a) * 48.4;
    made.root.position.set(x, 0, z);
    group.add(made.root);
    if (made.mixer) mixers.push(made.mixer);
    const actor: Actor = { root: made.root, x, z, yaw: a + Math.PI / 2, speed: 1.15, flee: false, phase: i };
    actors.push(actor);
    const body = physics.addKinematic(x, 0.9, z, 0.32, 0.85, 0.32);
    movers.push({
      kind: 'person',
      radius: 0.55,
      x,
      z,
      body,
      react: (awayX, awayZ, hard) => {
        actor.flee = true;
        actor.hitT = hard ? 0.8 : 0.35;
        actor.yaw = Math.atan2(awayX, awayZ);
        actor.speed = hard ? 3.2 : 1.8;
      },
    });
  }

  const basin = new THREE.Mesh(
    new THREE.CircleGeometry(CANAL.r + 1.2, 28),
    new THREE.MeshStandardMaterial({ color: 0x1c3a32, roughness: 0.9 }),
  );
  basin.rotation.x = -Math.PI / 2;
  basin.position.set(CANAL.x, 0.02, CANAL.z);
  group.add(basin);
  const canal = makePond(CANAL.r, CANAL.x, CANAL.surface, CANAL.z, 0.7);
  group.add(canal);

  const park = new THREE.Mesh(
    new THREE.CircleGeometry(18, 24),
    new THREE.MeshStandardMaterial({ map: makeAlbedo('#2f6a3a', 128, 14, 6), roughness: 0.92 }),
  );
  park.rotation.x = -Math.PI / 2;
  park.position.set(-78, 0.04, 72);
  group.add(park);

  const bridge = fit('road-bridge', 1.15);
  bridge.position.set(CANAL.x, 0.04, CANAL.z + CANAL.r + 1.5);
  bridge.rotation.y = Math.PI / 2;
  group.add(bridge);

  const traffic: Critter[] = [];
  const carCount = quality.level === 'low' ? 4 : 6;
  const paints = [0xcfd6de, 0x8a2a2a, 0x1e3f78, 0xd8c36a, 0x2f2f2f];
  for (let i = 0; i < carCount; i++) {
    const root = parkedCar(paints[i % paints.length]);
    const x = -180 + i * 32;
    const z = i % 2 === 0 ? 16 : -16;
    root.position.set(x, 0, z);
    root.rotation.y = i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(root);
    const car = { root, x, z, y: 0, yaw: root.rotation.y, speed: 7.5, phase: i, kind: 'traffic' as const, radius: 200 };
    traffic.push(car);
    const body = physics.addKinematic(x, 0.7, z, 0.95, 0.65, 1.9);
    movers.push({
      kind: 'vehicle',
      radius: 1.8,
      x,
      z,
      body,
      react: (_ax, _az, hard) => {
        car.speed = hard ? 0 : Math.min(car.speed, 2.2);
      },
    });
  }
  for (let i = 0; i < (quality.level === 'low' ? 3 : 5); i++) {
    const root = parkedCar(paints[(i + 2) % paints.length]);
    const side = i % 2 === 0 ? 1 : -1;
    const x = -160 + i * 26;
    const z = side * 9.2;
    root.position.set(x, 0, z);
    root.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(root);
    physics.addBox(x, 0.7, z, 1.0, 0.7, 2.0);
  }

  addNaturalBounds(group, physics, new THREE.MeshStandardMaterial({ color: 0x2c3330, roughness: 0.9 }), 16);

  const racingLine: THREE.Vector3[] = [];
  const checkpoints: THREE.Vector3[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 39, 0.5, Math.sin(a) * 39);
    racingLine.push(p);
    if (i % 5 === 0) checkpoints.push(p.clone());
  }

  stream.update(new THREE.Vector3(39, 0, 0));

  return {
    group,
    spawn: { x: 39, y: 0.2, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [pondMesh(canal)],
    waterAt: (x, z) => (Math.hypot(x - CANAL.x, z - CANAL.z) < CANAL.r ? { depth: 0.62, surface: CANAL.surface } : null),
    wetRoadMeshes: [road],
    surfaceAt: (x, z) =>
      Math.hypot(x - CANAL.x, z - CANAL.z) < CANAL.r
        ? { grip: 0.38, splash: 'water' as const, kind: 'water' as const }
        : { grip: 1, splash: 'none' as const, kind: 'road' as const },
    neonMeshes: [],
    minimapBounds: worldMinimap(),
    stream,
    movers,
    update: (dt, car, time) => {
      stream.update(car);
      updateActors(actors, dt, car, time);
      for (const mixer of mixers) mixer.update(dt);
      updateCritters(traffic, dt, car, time, () => 0);
      for (const signal of signals) {
        signal.t += dt;
        const lamp = signal.lamps[0] as THREE.Mesh;
        const mat = lamp.material as THREE.MeshStandardMaterial;
        const green = Math.floor(signal.t / 4) % 2 === 0;
        mat.color.setHex(green ? 0x22c55e : 0xef4444);
        mat.emissive.setHex(green ? 0x22c55e : 0xef4444);
      }
      actors.forEach((actor, i) => {
        const mover = movers[i];
        mover.x = actor.x;
        mover.z = actor.z;
        physics.moveKinematic(mover.body, actor.x, 0.9, actor.z, actor.yaw);
      });
      traffic.forEach((item, i) => {
        const mover = movers[actors.length + i];
        mover.x = item.x;
        mover.z = item.z;
        physics.moveKinematic(mover.body, item.x, 0.7, item.z, item.yaw);
        if (item.speed < 7.5) item.speed = Math.min(7.5, item.speed + dt * 1.4);
      });
      void time;
    },
  };
}
