import * as THREE from 'three';

export interface Actor {
  root: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  flee: boolean;
  phase: number;
  hitT?: number;
}

export function makePerson(color: number): THREE.Group {
  const root = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.22, 0.7, 3, 6),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
  );
  body.position.y = 0.85;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xc9956c, roughness: 0.7 }),
  );
  head.position.y = 1.42;
  root.add(body, head);
  return root;
}

export function makeCow(): THREE.Group {
  const root = new THREE.Group();
  const hide = new THREE.MeshStandardMaterial({ color: 0xd8d0c4, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 0.6), hide);
  body.position.y = 0.7;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.32), hide);
  head.position.set(0.9, 0.85, 0);
  root.add(body, head);
  return root;
}

export function updateActors(actors: Actor[], dt: number, car: THREE.Vector3, time: number): void {
  for (const actor of actors) {
    const dx = actor.x - car.x;
    const dz = actor.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 14) {
      actor.flee = true;
      actor.yaw = Math.atan2(dx, dz);
      actor.speed = actor.flee ? 3.4 : actor.speed;
    } else if (dist > 22) {
      actor.flee = false;
    }
    const walk = actor.flee ? 3.6 : actor.speed;
    actor.x += Math.sin(actor.yaw) * walk * dt;
    actor.z += Math.cos(actor.yaw) * walk * dt;
    if (!actor.flee && Math.random() < dt * 0.25) actor.yaw += (Math.random() - 0.5) * 1.4;
    actor.root.position.set(actor.x, 0, actor.z);
    actor.root.rotation.y = actor.yaw;
    actor.root.position.y = Math.abs(Math.sin(time * 8 + actor.phase)) * (actor.flee ? 0.08 : 0.04);
    if (actor.hitT && actor.hitT > 0) {
      actor.hitT -= dt;
      actor.root.rotation.z = Math.sin(actor.hitT * 18) * 0.45;
    } else {
      actor.root.rotation.z = 0;
    }
  }
}
