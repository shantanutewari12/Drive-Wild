import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeMudTexture, makeNormalFromNoise, makeRoughness } from '../render/Textures';
import { addPlanarReflection } from '../render/Reflections';

export function buildJungle(
  _scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  physics.addGround(220, 0.6, 220, -0.6);

  const mud = new THREE.MeshStandardMaterial({
    map: makeMudTexture(),
    roughnessMap: makeRoughness(0.88, 24),
    normalMap: makeNormalFromNoise(128, 16),
    roughness: 0.9,
    metalness: 0.04,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(440, 440), mud);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const trackMat = new THREE.MeshStandardMaterial({
    map: makeAlbedo('#5a4630', 256, 22, 1),
    roughnessMap: makeRoughness(0.8, 18),
    normalMap: makeNormalFromNoise(),
    roughness: 0.82,
    metalness: 0.05,
  });
  const track = new THREE.Mesh(new THREE.RingGeometry(30, 44, 72), trackMat);
  track.rotation.x = -Math.PI / 2;
  track.position.y = 0.03;
  track.receiveShadow = true;
  group.add(track);

  const waterMeshes: THREE.Mesh[] = [];
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x3a5a62,
    roughness: 0.08,
    metalness: 0.2,
    transmission: 0.2,
    transparent: true,
    opacity: 0.72,
  });
  const puddleSpots = [
    [38, 8],
    [20, 32],
    [-18, 34],
    [-36, -6],
    [8, -38],
  ];
  for (const [x, z] of puddleSpots) {
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(3.2, 16), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(x, 0.05, z);
    group.add(puddle);
    waterMeshes.push(puddle);
    addPlanarReflection(group, 6.2, 6.2, x, 0.06, z, quality, 0x6a8a90);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.4, 4.2, 6);
  const leafGeo = new THREE.ConeGeometry(2.1, 4.4, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9, metalness: 0.02 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1f4a22, roughness: 0.85, metalness: 0.0 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, quality.treeCount);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, quality.treeCount);
  trunks.castShadow = quality.shadows;
  leaves.castShadow = quality.shadows;
  const dummy = new THREE.Object3D();
  let placed = 0;
  let guard = 0;
  while (placed < quality.treeCount && guard < quality.treeCount * 8) {
    guard++;
    const x = (Math.random() - 0.5) * 200;
    const z = (Math.random() - 0.5) * 200;
    const r = Math.hypot(x, z);
    if (r > 26 && r < 50) continue;
    dummy.position.set(x, 2.1, z);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.setScalar(0.8 + Math.random() * 0.7);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.y = 5.4;
    dummy.updateMatrix();
    leaves.setMatrixAt(placed, dummy.matrix);
    if (placed % 7 === 0) physics.addBox(x, 2, z, 0.4, 2, 0.4, 0.6);
    placed++;
  }
  group.add(trunks, leaves);

  const racingLine: THREE.Vector3[] = [];
  const checkpoints: THREE.Vector3[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 37, 0.5, Math.sin(a) * 37);
    racingLine.push(p);
    if (i % 5 === 0) checkpoints.push(p.clone());
  }

  return {
    group,
    spawn: { x: 37, y: 1.6, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes,
    wetRoadMeshes: [track, ground],
    neonMeshes: [],
    minimapBounds: { minX: -55, maxX: 55, minZ: -55, maxZ: 55 },
  };
}
