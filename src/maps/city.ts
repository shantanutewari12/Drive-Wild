import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeNormalFromNoise, makeRoadTexture, makeRoughness } from '../render/Textures';
import { addPlanarReflection } from '../render/Reflections';

export function buildCity(
  _scene: THREE.Scene,
  physics: PhysicsWorld,
  _cfg: MapConfig,
  quality: QualitySettings,
): BuiltMap {
  const group = new THREE.Group();
  physics.addGround(200, 0.5, 200, -0.5);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ map: makeAlbedo('#2a2c30', 128, 10, 20), roughness: 0.85, metalness: 0.1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const roadMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(),
    roughnessMap: makeRoughness(0.55, 12),
    normalMap: makeNormalFromNoise(128, 6),
    roughness: 0.5,
    metalness: 0.15,
  });
  const road = new THREE.Mesh(new THREE.RingGeometry(32, 46, 64), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.03;
  road.receiveShadow = true;
  group.add(road);
  addPlanarReflection(group, 20, 12, 39, 0.06, 0, quality, 0x334455);

  const buildingCount = quality.level === 'low' ? 28 : 48;
  const neonMeshes: THREE.Mesh[] = [];
  const neonColors = [0xff2bd6, 0x2bfff2, 0xffee55, 0x7a5cff];
  for (let i = 0; i < buildingCount; i++) {
    const a = (i / buildingCount) * Math.PI * 2;
    const r = 62 + (i % 3) * 10;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 8 + (i % 7) * 3;
    const w = 6 + (i % 4);
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.7, metalness: 0.25 }),
    );
    b.position.set(x, h / 2, z);
    b.castShadow = quality.shadows;
    group.add(b);
    physics.addBox(x, h / 2, z, w / 2, h / 2, w / 2);

    const neon = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.8, 0.4, 0.2),
      new THREE.MeshStandardMaterial({
        color: neonColors[i % neonColors.length],
        emissive: neonColors[i % neonColors.length],
        emissiveIntensity: 3.2,
      }),
    );
    neon.position.set(x, h * 0.7, z + w / 2 + 0.12);
    group.add(neon);
    neonMeshes.push(neon);
  }

  const lampCount = quality.level === 'low' ? 10 : 18;
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 5, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.3 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampCount; i++) {
    const a = (i / lampCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 48, 2.5, Math.sin(a) * 48);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffcc77, emissiveIntensity: 4 }),
    );
    bulb.position.set(Math.cos(a) * 48, 5.1, Math.sin(a) * 48);
    group.add(bulb);
    neonMeshes.push(bulb);
    if (quality.level !== 'low') {
      const light = new THREE.PointLight(0xffcc88, 8, 22);
      light.position.copy(bulb.position);
      group.add(light);
    }
  }
  group.add(poles);

  const racingLine: THREE.Vector3[] = [];
  const checkpoints: THREE.Vector3[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 39, 0.5, Math.sin(a) * 39);
    racingLine.push(p);
    if (i % 5 === 0) checkpoints.push(p.clone());
  }

  return {
    group,
    spawn: { x: 39, y: 1.6, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [],
    wetRoadMeshes: [road],
    neonMeshes,
    minimapBounds: { minX: -55, maxX: 55, minZ: -55, maxZ: 55 },
  };
}
