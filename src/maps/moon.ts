import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { BuiltMap, MapMover } from './types';
import { makePerson, updateActors, type Actor } from '../world/Actors';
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
  { x: 8, z: -46, r: 6 },
  { x: -18, z: 52, r: 7 },
  { x: 120, z: -70, r: 15 },
  { x: -90, z: 40, r: 9 },
  { x: 40, z: 80, r: 5 },
  { x: -55, z: -48, r: 11 },
];

function moonHeight(x: number, z: number): number {
  let y =
    Math.sin(x * 0.03) * 0.7 +
    Math.cos(z * 0.025) * 0.55 +
    Math.sin((x + z) * 0.015) * 0.4 +
    Math.max(0, 7 - Math.hypot(x - 160, z + 80) * 0.045) +
    Math.max(0, 6 - Math.hypot(x + 190, z - 70) * 0.04);
  for (const c of CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.r) y -= (1 - d / c.r) * 0.18;
    else if (d < c.r + 2.4) y += 0.62;
  }
  const onTrack = Math.abs(Math.hypot(x, z) - 34) < 10;
  const nearSpawn = Math.hypot(x - 34, z) < 16;
  if (onTrack || nearSpawn) y *= 0.28;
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

  const baseMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.42, metalness: 0.28, emissive: 0x3a3834, emissiveIntensity: 0.18 });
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

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x9a9690, roughness: 0.94, metalness: 0.03, flatShading: true });
  for (const hill of [[140, -60, 18, 42], [-170, 50, 16, 48], [80, 150, 14, 36], [-60, -160, 20, 40]] as const) {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(hill[3], hill[2], 7), hillMat);
    mesh.position.set(hill[0], moonHeight(hill[0], hill[1]) + hill[2] * 0.35, hill[1]);
    group.add(mesh);
  }

  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x86827c, roughness: 0.93, flatShading: true });
  for (const ridge of [[-20, 70, 28, 0.4], [100, 20, 34, 1.1], [-130, -90, 30, 0.7]] as const) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(ridge[2], 3.2, 6), ridgeMat);
    mesh.position.set(ridge[0], moonHeight(ridge[0], ridge[1]) + 1.4, ridge[1]);
    mesh.rotation.y = ridge[3];
    group.add(mesh);
    physics.addBox(ridge[0], moonHeight(ridge[0], ridge[1]) + 1.4, ridge[1], ridge[2] / 2, 1.6, 3);
  }

  const caveRock = new THREE.MeshStandardMaterial({ color: 0x8d8982, roughness: 0.95, flatShading: true });
  const caveDark = new THREE.MeshStandardMaterial({ color: 0x1a1918, roughness: 1 });
  for (const cave of [[46, 36], [-52, 18]] as const) {
    const y = moonHeight(cave[0], cave[1]);
    const mound = new THREE.Mesh(new THREE.SphereGeometry(5.4, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), caveRock);
    mound.position.set(cave[0], y, cave[1]);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.8, 12), caveDark);
    mouth.position.set(cave[0], y + 1.5, cave[1] - 4.6);
    mouth.rotation.y = Math.PI;
    group.add(mound, mouth);
    physics.addBox(cave[0], y + 2.2, cave[1], 4.2, 2.2, 4.2);
  }

  for (const dome of [[92, -8, 5.2], [86, -30, 3.6], [58, -6, 3.2]] as const) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(dome[2], 14, 10), baseMat);
    mesh.position.set(dome[0], moonHeight(dome[0], dome[1]) + dome[2] * 0.45, dome[1]);
    group.add(mesh);
    physics.addBox(dome[0], moonHeight(dome[0], dome[1]) + dome[2] * 0.4, dome[1], dome[2] * 0.8, dome[2] * 0.4, dome[2] * 0.8);
  }

  const panelMat = new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.35, metalness: 0.55 });
  for (const panel of [[66, -40], [74, -42], [82, -40]] as const) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 2.2), panelMat);
    mesh.position.set(panel[0], moonHeight(panel[0], panel[1]) + 1.3, panel[1]);
    mesh.rotation.x = -0.45;
    group.add(mesh);
    physics.addBox(panel[0], moonHeight(panel[0], panel[1]) + 1.1, panel[1], 2.4, 0.4, 1.1);
  }

  const mastMat = new THREE.MeshStandardMaterial({ color: 0xd0d4da, metalness: 0.7, roughness: 0.3 });
  for (const mast of [[54, -22], [96, -24]] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8, 6), mastMat);
    pole.position.set(mast[0], moonHeight(mast[0], mast[1]) + 4, mast[1]);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8, 0, Math.PI), mastMat);
    dish.position.set(mast[0], moonHeight(mast[0], mast[1]) + 8.1, mast[1]);
    group.add(pole, dish);
    physics.addPost(mast[0], moonHeight(mast[0], mast[1]), mast[1], 0.2, 8);
  }

  const flagPole = new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: 0.4, roughness: 0.4 });
  for (const flag of [[50, -16], [88, -34], [40, 20]] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 5), flagPole);
    pole.position.set(flag[0], moonHeight(flag[0], flag[1]) + 1.6, flag[1]);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, side: THREE.DoubleSide }));
    cloth.position.set(flag[0] + 0.7, moonHeight(flag[0], flag[1]) + 2.6, flag[1]);
    group.add(pole, cloth);
  }

  const roverMat = new THREE.MeshStandardMaterial({ color: 0xc8c4bc, roughness: 0.5, metalness: 0.3 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.8 });
  for (const rover of [[44, -8, 0.4], [98, 8, -0.6]] as const) {
    const body = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 1.5), roverMat);
    chassis.position.y = 0.85;
    body.add(chassis);
    for (const wx of [-0.9, 0, 0.9]) {
      for (const wz of [-0.85, 0.85]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8), wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.32, wz);
        body.add(wheel);
      }
    }
    body.position.set(rover[0], moonHeight(rover[0], rover[1]), rover[1]);
    body.rotation.y = rover[2];
    group.add(body);
    physics.addBox(rover[0], moonHeight(rover[0], rover[1]) + 0.8, rover[1], 1.3, 0.7, 0.9);
  }

  const rampMat = new THREE.MeshStandardMaterial({ color: 0xb7b3ab, roughness: 0.8 });
  for (const ramp of [[18, 28, 0.2], [-8, -36, 1.2]] as const) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 3.2), rampMat);
    const y = moonHeight(ramp[0], ramp[1]);
    mesh.position.set(ramp[0], y + 0.7, ramp[1]);
    mesh.rotation.x = -0.38;
    mesh.rotation.y = ramp[2];
    group.add(mesh);
    physics.addBox(ramp[0], y + 0.55, ramp[1], 3, 0.35, 1.6);
  }

  const sat = new THREE.Group();
  const satBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 1.2), mastMat);
  const satWing = new THREE.Mesh(new THREE.BoxGeometry(6, 0.08, 1.6), panelMat);
  sat.add(satBody, satWing);
  sat.scale.setScalar(2.4);
  sat.position.set(-10, 36, 55);
  group.add(sat);

  const actors: Actor[] = [];
  const movers: MapMover[] = [];
  for (let i = 0; i < 4; i++) {
    const x = 68 + i * 3.2;
    const z = -22 - (i % 2) * 2;
    const root = makePerson(0xe8e4dc);
    root.position.set(x, moonHeight(x, z), z);
    group.add(root);
    const actor: Actor = { root, x, z, yaw: i, speed: 0.7, flee: false, phase: i };
    actors.push(actor);
    const body = physics.addKinematic(x, moonHeight(x, z) + 0.9, z, 0.32, 0.85, 0.32);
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

  const earthCanvas = document.createElement('canvas');
  earthCanvas.width = 256;
  earthCanvas.height = 128;
  const earthCtx = earthCanvas.getContext('2d')!;
  earthCtx.fillStyle = '#1d5aa8';
  earthCtx.fillRect(0, 0, 256, 128);
  earthCtx.fillStyle = '#3f8a45';
  for (const [x, y, w, h] of [[28, 30, 46, 28], [110, 22, 38, 34], [168, 58, 52, 30], [70, 78, 34, 22]] as const) {
    earthCtx.beginPath();
    earthCtx.ellipse(x, y, w / 2, h / 2, 0.4, 0, Math.PI * 2);
    earthCtx.fill();
  }
  earthCtx.fillStyle = '#e8f2ff';
  earthCtx.fillRect(0, 0, 256, 10);
  earthCtx.fillRect(0, 118, 256, 10);
  const earthMap = new THREE.CanvasTexture(earthCanvas);
  earthMap.colorSpace = THREE.SRGBColorSpace;
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(18, 28, 28),
    new THREE.MeshStandardMaterial({
      map: earthMap,
      emissive: 0x163a68,
      emissiveIntensity: 0.35,
      roughness: 0.55,
    }),
  );
  earth.position.set(40, 78, 210);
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
    movers,
    update: (dt, car, time) => {
      stream.update(car);
      updateActors(actors, dt, car, time);
      sat.rotation.y += dt * 0.15;
      actors.forEach((actor, i) => {
        const y = moonHeight(actor.x, actor.z);
        actor.root.position.y = y + Math.abs(Math.sin(time * 6 + actor.phase)) * 0.05;
        movers[i].x = actor.x;
        movers[i].z = actor.z;
        physics.moveKinematic(movers[i].body, actor.x, y + 0.9, actor.z, actor.yaw);
      });
    },
  };
}
