import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeNormalFromNoise, makeRoughness } from '../render/Textures';

export function buildMoon(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  physics.addGround(200, 0.5, 200, -0.5);

  const dust = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400, 32, 32),
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#8d8a84', 256, 16, 16),
      roughnessMap: makeRoughness(0.95, 14),
      normalMap: makeNormalFromNoise(128, 18),
      roughness: 0.96,
      metalness: 0.02,
    }),
  );
  dust.rotation.x = -Math.PI / 2;
  dust.receiveShadow = true;
  group.add(dust);

  const craterMat = new THREE.MeshStandardMaterial({ color: 0x6e6b66, roughness: 0.95, metalness: 0.03 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 18 + (i % 5) * 8;
    const crater = new THREE.Mesh(new THREE.TorusGeometry(3 + (i % 3), 0.7, 6, 16), craterMat);
    crater.rotation.x = Math.PI / 2;
    crater.position.set(Math.cos(a) * r, 0.15, Math.sin(a) * r);
    group.add(crater);
  }

  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7a7772,
    roughness: 0.9,
    metalness: 0.08,
    map: makeAlbedo('#7a7772', 64, 12, 1),
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, quality.level === 'low' ? 40 : 80);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rocks.count; i++) {
    const x = (Math.random() - 0.5) * 160;
    const z = (Math.random() - 0.5) * 160;
    dummy.position.set(x, 0.4, z);
    dummy.rotation.set(Math.random(), Math.random(), Math.random());
    dummy.scale.setScalar(0.5 + Math.random());
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  group.add(rocks);

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(8, 24, 24),
    new THREE.MeshStandardMaterial({
      color: 0x3a78c2,
      emissive: 0x1a3a66,
      emissiveIntensity: 0.4,
      roughness: 0.6,
    }),
  );
  earth.position.set(-40, 55, -80);
  group.add(earth);
  void scene;

  const track = new THREE.Mesh(
    new THREE.RingGeometry(28, 40, 48),
    new THREE.MeshStandardMaterial({ color: 0x6a6762, roughness: 0.88, metalness: 0.05 }),
  );
  track.rotation.x = -Math.PI / 2;
  track.position.y = 0.03;
  group.add(track);

  const racingLine: THREE.Vector3[] = [];
  const checkpoints: THREE.Vector3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 34, 0.5, Math.sin(a) * 34);
    racingLine.push(p);
    if (i % 4 === 0) checkpoints.push(p.clone());
  }

  return {
    group,
    spawn: { x: 34, y: 1.8, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [],
    wetRoadMeshes: [],
    neonMeshes: [],
    minimapBounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
  };
}
