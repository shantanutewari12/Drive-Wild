import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeNormalFromNoise, makeRoughness } from '../render/Textures';
import { WORLD_HALF, WORLD_SIZE, addNaturalBounds, edgeRise, worldMinimap } from './bounds';

const CRATERS = [
  { x: 20, z: 10, r: 9 },
  { x: -30, z: 24, r: 12 },
  { x: 48, z: -36, r: 8 },
  { x: -70, z: -20, r: 14 },
  { x: 90, z: 50, r: 11 },
  { x: -110, z: 80, r: 16 },
  { x: 60, z: 110, r: 10 },
  { x: -40, z: -100, r: 13 },
];

function moonHeight(x: number, z: number): number {
  let y =
    Math.sin(x * 0.03) * 0.35 +
    Math.cos(z * 0.025) * 0.28 +
    Math.sin((x + z) * 0.015) * 0.22;
  for (const c of CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.r) y -= (1 - d / c.r) * 0.18;
    else if (d < c.r + 2.2) y += 0.22;
  }
  const onTrack = Math.abs(Math.hypot(x, z) - 34) < 10;
  const nearSpawn = Math.hypot(x - 34, z) < 16;
  if (onTrack || nearSpawn) y *= 0.12;
  return y + edgeRise(x, z, 20);
}

export function buildMoon(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  const segs = quality.level === 'low' ? 64 : 96;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, moonHeight(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const dust = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#8d8a84', 256, 16, 28),
      roughnessMap: makeRoughness(0.95, 14),
      normalMap: makeNormalFromNoise(128, 18),
      roughness: 0.96,
      metalness: 0.02,
    }),
  );
  dust.receiveShadow = true;
  group.add(dust);
  physics.addGround(WORLD_HALF + 16, 0.5, WORLD_HALF + 16, -0.5);

  const craterMat = new THREE.MeshStandardMaterial({ color: 0x6e6b66, roughness: 0.95, metalness: 0.03 });
  for (const c of CRATERS) {
    const crater = new THREE.Mesh(new THREE.TorusGeometry(c.r, 0.7, 6, 18), craterMat);
    crater.rotation.x = Math.PI / 2;
    crater.position.set(c.x, moonHeight(c.x, c.z) + 0.2, c.z);
    group.add(crater);
  }

  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7a7772,
    roughness: 0.9,
    metalness: 0.08,
    map: makeAlbedo('#7a7772', 64, 12, 1),
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, quality.level === 'low' ? 80 : 160);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rocks.count; i++) {
    const x = ((i * 47) % 420) - 210;
    const z = ((i * 89) % 420) - 210;
    dummy.position.set(x, moonHeight(x, z) + 0.4, z);
    dummy.rotation.set(i * 0.3, i * 0.17, i * 0.11);
    dummy.scale.setScalar(0.5 + (i % 5) * 0.22);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  group.add(rocks);

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(14, 28, 28),
    new THREE.MeshStandardMaterial({
      color: 0x3a78c2,
      emissive: 0x1a4a88,
      emissiveIntensity: 0.7,
      roughness: 0.55,
    }),
  );
  earth.position.set(18, 62, 150);
  group.add(earth);
  void scene;

  const track = new THREE.Mesh(
    new THREE.RingGeometry(28, 40, 48),
    new THREE.MeshStandardMaterial({ color: 0x6a6762, roughness: 0.88, metalness: 0.05 }),
  );
  track.rotation.x = -Math.PI / 2;
  track.position.y = 0.03;
  group.add(track);

  addNaturalBounds(
    group,
    physics,
    new THREE.MeshStandardMaterial({
      map: makeAlbedo('#7d7a74', 128, 14, 6),
      roughness: 0.96,
      metalness: 0.03,
    }),
    20,
  );

  const racingLine: THREE.Vector3[] = [];
  const checkpoints: THREE.Vector3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 34, moonHeight(Math.cos(a) * 34, Math.sin(a) * 34) + 0.5, Math.sin(a) * 34);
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
    minimapBounds: worldMinimap(),
    surfaceAt: () => ({ grip: 0.88, splash: 'dust', kind: 'dust' }),
  };
}
