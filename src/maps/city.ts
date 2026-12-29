import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeNormalFromNoise, makeRoadTexture, makeRoughness } from '../render/Textures';
import { addPlanarReflection } from '../render/Reflections';
import { WORLD_HALF, WORLD_SIZE, addNaturalBounds, worldMinimap } from './bounds';
import { makePerson, updateActors, type Actor } from '../world/Actors';
import { ChunkStreamer, streamRadius } from '../world/Chunks';

const FLYOVER_Z = 78;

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
    new THREE.MeshStandardMaterial({ map: makeAlbedo('#2a2c30', 128, 10, 28), roughness: 0.85, metalness: 0.1 }),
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

  const stream = new ChunkStreamer(streamRadius(quality.level));
  const buildingCount = quality.level === 'low' ? 70 : quality.level === 'medium' ? 110 : 150;
  const neonMeshes: THREE.Mesh[] = [];
  const neonColors = [0xff2bd6, 0x2bfff2, 0xffee55, 0x7a5cff];
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x6d7688,
    roughness: 0.58,
    metalness: 0.18,
    emissive: 0x1c2433,
    emissiveIntensity: 0.55,
  });
  let placed = 0;
  for (let gx = -7; gx <= 7 && placed < buildingCount; gx++) {
    for (let gz = -7; gz <= 7 && placed < buildingCount; gz++) {
      if (gx === 0 && gz === 0) continue;
      const x = gx * 26 + ((gz * 13) % 5) - 2;
      const z = gz * 26 + ((gx * 7) % 5) - 2;
      const ring = Math.hypot(x, z);
      if (ring > 28 && ring < 54) continue;
      if (Math.abs(z - FLYOVER_Z) < 14 && Math.abs(x) < 84) continue;
      if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 28) continue;
      const h = 10 + ((gx * 3 + gz * 5 + 20) % 9) * 3.4;
      const w = 7 + ((gx + gz + 8) % 4);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), bodyMat);
      b.position.set(x, h / 2, z);
      b.castShadow = quality.shadows;
      group.add(b);
      stream.add(x, z, b);
      physics.addBox(x, h / 2, z, w / 2, h / 2, w / 2);

      const neon = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.8, 0.4, 0.2),
        new THREE.MeshStandardMaterial({
          color: neonColors[placed % neonColors.length],
          emissive: neonColors[placed % neonColors.length],
          emissiveIntensity: 3.2,
        }),
      );
      neon.position.set(x, h * 0.7, z + w / 2 + 0.12);
      group.add(neon);
      stream.add(x, z, neon);
      neonMeshes.push(neon);
      placed++;
    }
  }

  const lampCount = quality.level === 'low' ? 18 : 32;
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 5, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.3 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampCount; i++) {
    const a = (i / lampCount) * Math.PI * 2;
    const r = 48 + (i % 3) * 36;
    dummy.position.set(Math.cos(a) * r, 2.5, Math.sin(a) * r);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffcc77, emissiveIntensity: 4 }),
    );
    bulb.position.set(Math.cos(a) * r, 5.1, Math.sin(a) * r);
    group.add(bulb);
    neonMeshes.push(bulb);
    if (quality.level !== 'low' && i % 2 === 0) {
      const light = new THREE.PointLight(0xffcc88, 8, 22);
      light.position.copy(bulb.position);
      group.add(light);
    }
  }
  group.add(poles);

  const walkMat = new THREE.MeshStandardMaterial({ color: 0x8a8680, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.RingGeometry(46.2, 49.2, 64), walkMat);
    walk.rotation.x = -Math.PI / 2;
    walk.position.y = 0.04;
    group.add(walk);
    void side;
  }

  const shopMat = new THREE.MeshStandardMaterial({ color: 0x8a4a32, roughness: 0.7, emissive: 0x3a180c, emissiveIntensity: 0.4 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * 56;
    const z = Math.sin(a) * 56;
    const shop = new THREE.Mesh(new THREE.BoxGeometry(6, 3.4, 4.5), shopMat);
    shop.position.set(x, 1.7, z);
    group.add(shop);
    physics.addBox(x, 1.7, z, 3, 1.7, 2.25);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.5, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xffcc66, emissive: 0xffaa33, emissiveIntensity: 2.4 }),
    );
    sign.position.set(x, 3.5, z);
    group.add(sign);
    neonMeshes.push(sign);
  }

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(70, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a4e58, roughness: 0.55, metalness: 0.25 }),
  );
  deck.position.set(0, 5.2, FLYOVER_Z);
  group.add(deck);
  physics.addBox(0, 5.2, FLYOVER_Z, 35, 0.25, 4);
  for (const x of [-28, 28]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.2, 1.4), new THREE.MeshStandardMaterial({ color: 0x555860 }));
    pillar.position.set(x, 2.5, FLYOVER_Z);
    group.add(pillar);
    physics.addBox(x, 2.5, FLYOVER_Z, 0.7, 2.5, 0.7);
  }
  // A ramp at each end, running from the road surface up to the deck.
  const run = 36;
  const rise = 5.45;
  const slope = Math.atan2(rise, run);
  const rampLength = Math.hypot(run, rise) + 0.6;
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x555860, roughness: 0.6 });
  for (const end of [-1, 1]) {
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLength, 0.5, 8), rampMat);
    ramp.position.set(end * (35 + run / 2), rise / 2 - 0.25 / Math.cos(slope), FLYOVER_Z);
    ramp.rotation.z = -end * slope;
    group.add(ramp);
    physics.addBox(ramp.position.x, ramp.position.y, FLYOVER_Z, rampLength / 2, 0.25, 4, ramp.quaternion);
  }

  const signals: { lights: THREE.Mesh[]; t: number }[] = [];
  const signalSpots = [
    [39, 8],
    [-39, -8],
    [8, 39],
    [-8, -39],
  ];
  for (const [x, z] of signalSpots) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.2, 6), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    pole.position.set(x, 2.1, z);
    group.add(pole);
    const lights: THREE.Mesh[] = [];
    const colors = [0xff2222, 0xffcc22, 0x22dd55];
    colors.forEach((color, i) => {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 8, 8),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2 }),
      );
      lamp.position.set(x, 4.3 - i * 0.4, z);
      group.add(lamp);
      lights.push(lamp);
      neonMeshes.push(lamp);
    });
    signals.push({ lights, t: x + z });
  }

  const actors: Actor[] = [];
  const peopleCount = quality.level === 'low' ? 10 : 18;
  for (let i = 0; i < peopleCount; i++) {
    const a = (i / peopleCount) * Math.PI * 2;
    const root = makePerson(i % 2 ? 0x3a5a8a : 0x8a3a3a);
    const x = Math.cos(a) * 48;
    const z = Math.sin(a) * 48;
    root.position.set(x, 0, z);
    group.add(root);
    actors.push({ root, x, z, yaw: a, speed: 1.1, flee: false, phase: i });
  }

  addNaturalBounds(
    group,
    physics,
    new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.86, metalness: 0.08 }),
    16,
  );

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
    spawn: { x: 39, y: 0.2, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [],
    wetRoadMeshes: [road],
    neonMeshes,
    minimapBounds: worldMinimap(),
    stream,
    update: (dt, car, time) => {
      stream.update(car);
      updateActors(actors, dt, car, time);
      for (const signal of signals) {
        signal.t += dt;
        const phase = Math.floor(signal.t / 3) % 3;
        signal.lights.forEach((lamp, i) => {
          const mat = lamp.material as THREE.MeshStandardMaterial;
          mat.emissiveIntensity = i === phase ? 3.4 : 0.15;
        });
      }
    },
  };
}
