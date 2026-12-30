import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap } from './types';
import { makeAlbedo, makeNormalFromNoise, makeRoughness } from '../render/Textures';
import { WORLD_SIZE, addMeshCollider, addNaturalBounds, edgeRise, worldMinimap } from './bounds';
import { ChunkStreamer, cellKey, streamRadius } from '../world/Chunks';

const CRATERS = [
  { x: 20, z: 10, r: 9 },
  { x: -30, z: 24, r: 12 },
  { x: 48, z: -36, r: 8 },
  { x: -70, z: -20, r: 14 },
  { x: 90, z: 50, r: 11 },
  { x: -110, z: 80, r: 16 },
  { x: 60, z: 110, r: 10 },
  { x: -40, z: -100, r: 13 },
  { x: 180, z: -140, r: 22 },
  { x: -200, z: 160, r: 26 },
  { x: 210, z: 190, r: 18 },
  { x: -160, z: -210, r: 20 },
];

function moonHeight(x: number, z: number): number {
  let y =
    Math.sin(x * 0.03) * 0.35 +
    Math.cos(z * 0.025) * 0.28 +
    Math.sin((x + z) * 0.015) * 0.22 +
    Math.max(0, 7 - Math.hypot(x - 160, z + 80) * 0.045) +
    Math.max(0, 6 - Math.hypot(x + 190, z - 70) * 0.04);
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
  const segs = quality.level === 'low' ? 96 : 140;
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
  addMeshCollider(physics, geo);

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
  const stream = new ChunkStreamer(streamRadius(quality.level === 'low' ? 'medium' : quality.level));
  const rockCount = quality.level === 'low' ? 140 : 260;
  const rockBuckets = new Map<string, { x: number; z: number; i: number }[]>();
  for (let i = 0; i < rockCount; i++) {
    const x = ((i * 47) % 760) - 380;
    const z = ((i * 89) % 760) - 380;
    const key = cellKey(x, z);
    const list = rockBuckets.get(key) ?? [];
    list.push({ x, z, i });
    rockBuckets.set(key, list);
  }
  const dummy = new THREE.Object3D();
  for (const list of rockBuckets.values()) {
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, list.length);
    list.forEach((rock, idx) => {
      dummy.position.set(rock.x, moonHeight(rock.x, rock.z) + 0.4, rock.z);
      dummy.rotation.set(rock.i * 0.3, rock.i * 0.17, rock.i * 0.11);
      dummy.scale.setScalar(0.5 + (rock.i % 5) * 0.22);
      dummy.updateMatrix();
      rocks.setMatrixAt(idx, dummy.matrix);
    });
    rocks.computeBoundingSphere();
    group.add(rocks);
    stream.add(list[0].x, list[0].z, rocks);
  }
  stream.update(new THREE.Vector3(34, 0, 0));

  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(400 * 3);
  for (let i = 0; i < 400; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 900;
    starPos[i * 3 + 1] = 40 + Math.random() * 220;
    starPos[i * 3 + 2] = (Math.random() - 0.5) * 900;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  group.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xf4f7ff, size: 1.4, sizeAttenuation: true })));

  const baseMat = new THREE.MeshStandardMaterial({ color: 0xc5c2ba, roughness: 0.45, metalness: 0.35 });
  const lander = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 2.2, 8), baseMat);
  body.position.y = 2.2;
  const legMat = new THREE.MeshStandardMaterial({ color: 0x8d9096, metalness: 0.6, roughness: 0.35 });
  for (let i = 0; i < 4; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 5), legMat);
    const a = (i / 4) * Math.PI * 2;
    leg.position.set(Math.cos(a) * 1.5, 1.0, Math.sin(a) * 1.5);
    leg.rotation.z = Math.cos(a) * 0.4;
    leg.rotation.x = Math.sin(a) * 0.4;
    lander.add(leg);
  }
  lander.add(body);
  lander.position.set(62, moonHeight(62, -28), -28);
  group.add(lander);
  physics.addBox(62, moonHeight(62, -28) + 1.6, -28, 1.8, 1.6, 1.8);

  const habitat = new THREE.Mesh(new THREE.SphereGeometry(4.2, 16, 12), baseMat);
  habitat.position.set(78, moonHeight(78, -18) + 2.2, -18);
  group.add(habitat);
  physics.addBox(78, moonHeight(78, -18) + 2.2, -18, 4, 2.2, 4);
  const module = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 3.2), baseMat);
  module.position.set(70, moonHeight(70, -12) + 1.2, -12);
  group.add(module);
  physics.addBox(70, moonHeight(70, -12) + 1.2, -12, 3, 1.2, 1.6);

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
    spawn: { x: 34, y: moonHeight(34, 0) + 0.25, z: 0, yaw: 0 },
    checkpoints,
    racingLine,
    waterMeshes: [],
    wetRoadMeshes: [],
    neonMeshes: [],
    minimapBounds: worldMinimap(),
    surfaceAt: () => ({ grip: 0.88, splash: 'dust', kind: 'dust' }),
    stream,
    update: (_dt, car) => stream.update(car),
  };
}
