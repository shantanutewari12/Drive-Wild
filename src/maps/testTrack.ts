import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeRoadTexture, makeRoughness, makeNormalFromNoise } from '../render/Textures';
import { WORLD_HALF, WORLD_SIZE, addNaturalBounds, worldMinimap } from './bounds';

export function buildTestTrack(
  _scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  physics.addGround(WORLD_HALF + 16);

  const grass = new THREE.MeshStandardMaterial({
    map: makeAlbedo('#4d6b3a', 256, 20, 28),
    roughnessMap: makeRoughness(0.9, 20),
    normalMap: makeNormalFromNoise(128, 10),
    roughness: 0.92,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_SIZE + 32, WORLD_SIZE + 32), grass);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const roadMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(),
    roughnessMap: makeRoughness(0.7, 16),
    normalMap: makeNormalFromNoise(128, 8),
    roughness: 0.68,
    metalness: 0.08,
  });
  const road = new THREE.Mesh(new THREE.RingGeometry(28, 42, 64), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.02;
  road.receiveShadow = true;
  group.add(road);

  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(28, 48),
    new THREE.MeshStandardMaterial({ map: makeAlbedo('#3f5a30', 128, 16, 8), roughness: 0.95 }),
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.03;
  group.add(inner);

  const markerMat = new THREE.MeshStandardMaterial({ color: 0xc45a1a, roughness: 0.6, metalness: 0.1 });
  const posts = quality.level === 'low' ? 10 : 16;
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    const r = 70 + (i % 3) * 40;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 3.2), markerMat);
    wall.position.set(x, 0.55, z);
    wall.lookAt(0, 0.55, 0);
    wall.castShadow = quality.shadows;
    group.add(wall);
    physics.addBox(x, 0.55, z, 0.6, 0.55, 1.6, wall.quaternion);
  }

  const ramp = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.4, 10),
    new THREE.MeshStandardMaterial({ color: 0x6a6e74, roughness: 0.5, metalness: 0.3 }),
  );
  // Beside the track, not across it. The collider uses the same tilt as the ramp you see.
  ramp.position.set(56, 0.72, 0);
  ramp.rotation.x = -0.18;
  ramp.castShadow = true;
  ramp.receiveShadow = true;
  group.add(ramp);
  physics.addBox(56, 0.72, 0, 4, 0.2, 5, ramp.quaternion);

  const start = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
  );
  start.rotation.x = -Math.PI / 2;
  start.position.set(35, 0.04, 0);
  group.add(start);

  addNaturalBounds(
    group,
    physics,
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#3f5a30', 128, 16, 8),
      roughness: 0.94,
      metalness: 0.02,
    }),
    16,
  );

  const checkpoints: THREE.Vector3[] = [];
  const racingLine: THREE.Vector3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 35, 0.5, Math.sin(a) * 35);
    racingLine.push(p);
    if (i % 4 === 0) checkpoints.push(p.clone());
  }

  return {
    group,
    spawn: { x: 35, y: 0.2, z: 4, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [],
    wetRoadMeshes: [road],
    neonMeshes: [],
    minimapBounds: worldMinimap(),
  };
}
