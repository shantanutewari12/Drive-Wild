import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap, MapMover } from './types';
import { makeAlbedo, makeMudTexture, makeNormalFromNoise, makeRoughness } from '../render/Textures';
import { addPlanarReflection } from '../render/Reflections';
import { WORLD_HALF, WORLD_SIZE, addNaturalBounds, worldMinimap } from './bounds';
import { makeCow, makePerson, updateActors, type Actor } from '../world/Actors';
import { ChunkStreamer, streamRadius } from '../world/Chunks';
import { assets, cloneModel } from '../assets/AssetLibrary';
import { makePond, pondMesh, trackWater, waterMaterial } from '../render/Water';

export function buildVillage(
  _scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  physics.addGround(WORLD_HALF + 16);

  const field = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE + 32, WORLD_SIZE + 32),
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#7a8a3a', 256, 18, 28),
      roughnessMap: makeRoughness(0.92, 16),
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  field.rotation.x = -Math.PI / 2;
  field.receiveShadow = true;
  group.add(field);

  const dirt = new THREE.Mesh(
    new THREE.RingGeometry(26, 38, 56),
    new THREE.MeshStandardMaterial({
      map: makeMudTexture(),
      roughnessMap: makeRoughness(0.9, 20),
      normalMap: makeNormalFromNoise(),
      roughness: 0.9,
      metalness: 0.03,
    }),
  );
  dirt.rotation.x = -Math.PI / 2;
  dirt.position.y = 0.03;
  group.add(dirt);

  const hutMat = new THREE.MeshStandardMaterial({ color: 0xb08958, roughness: 0.85, metalness: 0.04 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.8 });
  const stream = new ChunkStreamer(streamRadius(quality.level));
  const hutCount = quality.level === 'low' ? 28 : 42;
  for (let i = 0; i < hutCount; i++) {
    const a = (i / hutCount) * Math.PI * 2 + 0.2;
    const r = 58 + (i % 6) * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 0.92;
    if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 30) continue;
    if (Math.abs(x) < 8 || Math.abs(z) < 8) continue;
    const hut = new THREE.Mesh(new THREE.BoxGeometry(5, 3.2, 4.5), hutMat);
    hut.position.set(x, 1.6, z);
    hut.castShadow = quality.shadows;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.2, 4), roofMat);
    roof.position.set(x, 4.2, z);
    roof.rotation.y = Math.PI / 4;
    group.add(hut, roof);
    stream.add(x, z, hut);
    stream.add(x, z, roof);
    physics.addBox(x, 1.6, z, 2.5, 1.6, 2.25);
  }

  const well = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.6, 1.4, 12),
    new THREE.MeshStandardMaterial({ color: 0x8a8680, roughness: 0.7, metalness: 0.15 }),
  );
  // Beside the crossroads, not in the middle of it.
  const wellAt = 12;
  well.position.set(wellAt, 0.7, wellAt);
  group.add(well);
  physics.addPost(wellAt, 0, wellAt, 1.6, 1.4);
  const wellGeo = new THREE.CircleGeometry(1.1, 16);
  wellGeo.rotateX(-Math.PI / 2);
  const water = trackWater(new THREE.Mesh(wellGeo, waterMaterial()));
  water.position.set(wellAt, 1.41, wellAt);
  group.add(water);
  addPlanarReflection(group, 2.2, 2.2, wellAt, 1.42, wellAt, quality, 0x6a9098);

  const cropGeo = new THREE.BoxGeometry(0.3, 0.8, 0.3);
  const cropMat = new THREE.MeshStandardMaterial({ color: 0xc2b14a, roughness: 0.9 });
  const cropCount = quality.level === 'low' ? 180 : 360;
  const dummy = new THREE.Object3D();
  for (let patch = 0; patch < 6; patch++) {
    const ox = -150 + (patch % 3) * 120;
    const oz = -140 + Math.floor(patch / 3) * 150;
    const crops = new THREE.InstancedMesh(cropGeo, cropMat, Math.ceil(cropCount / 6));
    for (let i = 0; i < crops.count; i++) {
      dummy.position.set(ox + (i % 20) * 1.4, 0.4, oz + Math.floor(i / 20) * 1.4);
      dummy.updateMatrix();
      crops.setMatrixAt(i, dummy.matrix);
    }
    crops.computeBoundingSphere();
    group.add(crops);
    stream.add(ox, oz, crops);
  }

  const dirtMat = new THREE.MeshStandardMaterial({ map: makeMudTexture(), roughness: 0.92 });
  for (const roadDef of [
    { x: 0, z: 0, w: 8, d: 680 },
    { x: 0, z: 0, w: 680, d: 8 },
  ]) {
    const path = new THREE.Mesh(new THREE.PlaneGeometry(roadDef.w, roadDef.d), dirtMat);
    path.rotation.x = -Math.PI / 2;
    path.position.set(roadDef.x, 0.035, roadDef.z);
    group.add(path);
  }

  const ponds = [
    { x: 70, z: -40, r: 9 },
    { x: -64, z: 58, r: 8 },
    { x: 140, z: 96, r: 10 },
    { x: -150, z: -88, r: 9 },
  ];
  const pondMeshes: THREE.Mesh[] = [];
  for (const pond of ponds) {
    const pondGroup = makePond(pond.r, pond.x, 0.46, pond.z, 0.7);
    group.add(pondGroup);
    pondMeshes.push(pondMesh(pondGroup));
  }
  const well2 = well.clone();
  well2.position.set(48, 0.7, 36);
  group.add(well2);
  physics.addPost(48, 0, 36, 1.6, 1.4);
  for (const spot of [{ x: -90, z: 70 }, { x: 120, z: -110 }, { x: -130, z: -40 }]) {
    const extra = well.clone();
    extra.position.set(spot.x, 0.7, spot.z);
    group.add(extra);
    physics.addPost(spot.x, 0, spot.z, 1.6, 1.4);
  }

  const actors: Actor[] = [];
  const movers: MapMover[] = [];
  for (let i = 0; i < 14; i++) {
    const root = makePerson(0x6a4a2a);
    const x = 18 + (i % 4) * 6;
    const z = 22 + Math.floor(i / 4) * 8;
    root.position.set(x, 0, z);
    group.add(root);
    const actor: Actor = { root, x, z, yaw: i, speed: 0.9, flee: false, phase: i };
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
      },
    });
  }
  for (let i = 0; i < 12; i++) {
    const root = makeCow();
    const x = -30 - i * 4;
    const z = 40 + (i % 3) * 5;
    root.position.set(x, 0, z);
    group.add(root);
    const cow: Actor = { root, x, z, yaw: 0.4, speed: 0.45, flee: false, phase: i + 3 };
    actors.push(cow);
    const body = physics.addKinematic(x, 0.7, z, 0.85, 0.6, 0.45);
    movers.push({
      kind: 'vehicle',
      radius: 1.1,
      x,
      z,
      body,
      react: (awayX, awayZ, hard) => {
        cow.flee = true;
        cow.hitT = hard ? 0.7 : 0.3;
        cow.yaw = Math.atan2(awayX, awayZ);
      },
    });
  }

  const treeNames = ['CommonTree_1', 'CommonTree_2', 'PineTree_1'];
  for (let i = 0; i < (quality.level === 'low' ? 18 : 32); i++) {
    const name = treeNames[i % treeNames.length];
    if (!assets.models.has(name)) continue;
    const x = ((i * 67) % 620) - 310;
    const z = ((i * 91) % 620) - 310;
    if (Math.abs(x) < 10 || Math.abs(z) < 10 || Math.hypot(x, z) < 44) continue;
    if (ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 4)) continue;
    const tree = cloneModel(name);
    tree.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(tree);
    const scale = (6.5 + (i % 4)) / Math.max(0.001, box.max.y - box.min.y);
    tree.scale.setScalar(scale);
    tree.position.set(x, -box.min.y * scale, z);
    tree.rotation.y = i * 0.7;
    tree.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = false;
    });
    group.add(tree);
    stream.add(x, z, tree);
  }

  addNaturalBounds(
    group,
    physics,
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#5d6b32', 128, 16, 8),
      roughness: 0.94,
      metalness: 0.02,
    }),
    18,
  );

  const racingLine: THREE.Vector3[] = [];
  const checkpoints: THREE.Vector3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 32, 0.5, Math.sin(a) * 32);
    racingLine.push(p);
    if (i % 4 === 0) checkpoints.push(p.clone());
  }

  return {
    group,
    spawn: { x: 32, y: 0.2, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [water, ...pondMeshes],
    wetRoadMeshes: [dirt],
    neonMeshes: [],
    minimapBounds: worldMinimap(),
    waterAt: (x, z) => {
      const pond = ponds.find((p) => Math.hypot(x - p.x, z - p.z) < p.r);
      return pond ? { depth: 0.62, surface: 0.46 } : null;
    },
    surfaceAt: (x, z) => {
      if (ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) return { grip: 0.4, splash: 'water', kind: 'water' };
      if (Math.abs(x) < 4 || Math.abs(z) < 4) return { grip: 0.82, splash: 'mud', kind: 'dirt' };
      return { grip: 1, splash: 'none', kind: 'dirt' };
    },
    stream,
    movers,
    update: (dt, car, time) => {
      stream.update(car);
      updateActors(actors, dt, car, time);
      actors.forEach((actor, i) => {
        const mover = movers[i];
        mover.x = actor.x;
        mover.z = actor.z;
        const cow = i >= 14;
        physics.moveKinematic(mover.body, actor.x, cow ? 0.7 : 0.9, actor.z, actor.yaw);
      });
    },
  };
}
