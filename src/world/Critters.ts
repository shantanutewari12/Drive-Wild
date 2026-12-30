import * as THREE from 'three';

export interface Critter {
  root: THREE.Group;
  x: number;
  z: number;
  y: number;
  yaw: number;
  speed: number;
  phase: number;
  kind: 'ground' | 'bird' | 'traffic';
  radius: number;
}

const mat = (color: number, roughness = 0.82) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });

function limb(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, color: number): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
}

export function makeDeer(): THREE.Group {
  const root = new THREE.Group();
  limb(root, 0.38, 0.42, 1.05, 0, 0.72, 0, 0x8a5a32);
  limb(root, 0.22, 0.28, 0.38, 0, 1.02, 0.58, 0x8a5a32);
  limb(root, 0.08, 0.42, 0.08, -0.12, 0.28, 0.32, 0x6a4024);
  limb(root, 0.08, 0.42, 0.08, 0.12, 0.28, 0.32, 0x6a4024);
  limb(root, 0.08, 0.42, 0.08, -0.12, 0.28, -0.32, 0x6a4024);
  limb(root, 0.08, 0.42, 0.08, 0.12, 0.28, -0.32, 0x6a4024);
  limb(root, 0.04, 0.28, 0.04, -0.08, 1.28, 0.62, 0xd8c7a2);
  limb(root, 0.04, 0.28, 0.04, 0.08, 1.28, 0.62, 0xd8c7a2);
  return root;
}

export function makeElephant(): THREE.Group {
  const root = new THREE.Group();
  limb(root, 1.3, 1.15, 2.1, 0, 1.25, 0, 0x8d8a84);
  limb(root, 0.7, 0.7, 0.7, 0, 1.45, 1.25, 0x8d8a84);
  limb(root, 0.22, 0.9, 0.22, 0, 0.85, 1.55, 0x7d7a74);
  limb(root, 0.28, 0.9, 0.28, -0.38, 0.45, 0.55, 0x7a7772);
  limb(root, 0.28, 0.9, 0.28, 0.38, 0.45, 0.55, 0x7a7772);
  limb(root, 0.28, 0.9, 0.28, -0.38, 0.45, -0.6, 0x7a7772);
  limb(root, 0.28, 0.9, 0.28, 0.38, 0.45, -0.6, 0x7a7772);
  limb(root, 0.08, 0.7, 0.55, -0.55, 1.55, 1.15, 0x9a9690);
  limb(root, 0.08, 0.7, 0.55, 0.55, 1.55, 1.15, 0x9a9690);
  return root;
}

export function makeMonkey(): THREE.Group {
  const root = new THREE.Group();
  limb(root, 0.28, 0.34, 0.42, 0, 0.42, 0, 0x6a4630);
  limb(root, 0.2, 0.2, 0.2, 0, 0.7, 0.16, 0x7a5338);
  limb(root, 0.08, 0.28, 0.08, -0.16, 0.22, 0.1, 0x5a3a28);
  limb(root, 0.08, 0.28, 0.08, 0.16, 0.22, 0.1, 0x5a3a28);
  return root;
}

export function makeBird(color = 0x2f5f9a): THREE.Group {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(color, 0.6));
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.12), mat(color, 0.55));
  const wingR = wingL.clone();
  wingL.position.set(-0.16, 0.02, 0);
  wingR.position.set(0.16, 0.02, 0);
  wingL.name = 'wingL';
  wingR.name = 'wingR';
  root.add(body, wingL, wingR);
  return root;
}

export function makeTrafficCar(color: number): THREE.Group {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 3.6), mat(color, 0.4));
  body.position.y = 0.55;
  body.castShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 1.6), mat(0x1c2830, 0.2));
  cabin.position.set(0, 1.0, -0.15);
  root.add(body, cabin);
  return root;
}

export function updateCritters(list: Critter[], dt: number, car: THREE.Vector3, time: number, groundY: (x: number, z: number) => number): void {
  for (const item of list) {
    item.phase += dt;
    if (item.kind === 'bird') {
      item.yaw += dt * 0.35;
      item.x = Math.sin(item.yaw) * item.radius + item.x * 0;
      const cx = Math.cos(time * 0.15 + item.phase) * item.radius;
      const cz = Math.sin(time * 0.15 + item.phase) * item.radius;
      item.root.position.set(item.x + cx * 0.02, item.y + Math.sin(time * 2 + item.phase) * 0.4, item.z + cz * 0.02);
      item.root.position.x = item.x + Math.cos(time * item.speed + item.phase) * 6;
      item.root.position.z = item.z + Math.sin(time * item.speed + item.phase) * 6;
      const wing = Math.sin(time * 10 + item.phase) * 0.6;
      const left = item.root.getObjectByName('wingL');
      const right = item.root.getObjectByName('wingR');
      if (left) left.rotation.z = wing;
      if (right) right.rotation.z = -wing;
      continue;
    }
    const dx = item.x - car.x;
    const dz = item.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (item.kind === 'ground' && dist < 16) item.yaw = Math.atan2(dx, dz);
    else if (item.kind === 'ground' && Math.sin(item.phase * 0.4) > 0.98) item.yaw += 0.4;
    const pace = item.kind === 'traffic' ? item.speed : dist < 16 ? item.speed * 1.8 : item.speed;
    item.x += Math.sin(item.yaw) * pace * dt;
    item.z += Math.cos(item.yaw) * pace * dt;
    if (item.kind === 'traffic') {
      if (item.x > item.radius) item.x = -item.radius;
      if (item.x < -item.radius) item.x = item.radius;
      if (item.z > item.radius) item.z = -item.radius;
      if (item.z < -item.radius) item.z = item.radius;
    }
    item.root.position.set(item.x, groundY(item.x, item.z), item.z);
    item.root.rotation.y = item.yaw;
  }
}
