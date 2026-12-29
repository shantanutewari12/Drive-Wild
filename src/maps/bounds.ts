import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

export const WORLD_HALF = 240;
export const PLAY_HALF = 208;
export const WORLD_SIZE = WORLD_HALF * 2;

export function edgeRise(x: number, z: number, peak = 18): number {
  const d = Math.max(Math.abs(x), Math.abs(z));
  if (d <= PLAY_HALF) return 0;
  const t = Math.min(1, (d - PLAY_HALF) / (WORLD_HALF - PLAY_HALF));
  return t * t * peak;
}

export function addSafetyWalls(physics: PhysicsWorld, groundY = 0): void {
  const half = WORLD_HALF + 1;
  const thick = 3.2;
  const hy = 16;
  const y = groundY + hy;
  physics.addBox(0, y, half, WORLD_HALF + 10, hy, thick);
  physics.addBox(0, y, -half, WORLD_HALF + 10, hy, thick);
  physics.addBox(half, y, 0, thick, hy, WORLD_HALF + 10);
  physics.addBox(-half, y, 0, thick, hy, WORLD_HALF + 10);
}

function ridgeGeometry(peak: number, segs: number): THREE.PlaneGeometry {
  const size = WORLD_SIZE + 20;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const rise = edgeRise(pos.getX(i), pos.getZ(i), peak);
    pos.setY(i, rise > 0.02 ? rise : -2.4);
  }
  // Keep only the hills themselves, so there is no hidden floor under the map.
  const index = Array.from(geo.index!.array);
  const hills: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const tri = index.slice(i, i + 3);
    if (tri.some((v) => pos.getY(v) > 0)) hills.push(...tri);
  }
  geo.setIndex(hills);
  geo.computeVertexNormals();
  return geo;
}

export function addNaturalBounds(
  group: THREE.Group,
  physics: PhysicsWorld,
  material: THREE.Material,
  peak = 18,
): void {
  const geo = ridgeGeometry(peak, 56);
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  group.add(mesh);
  addMeshCollider(physics, geo);
  addSafetyWalls(physics);
}

/** Collide with exactly the triangles that are drawn. */
export function addMeshCollider(physics: PhysicsWorld, geo: THREE.BufferGeometry): void {
  physics.addTrimesh(new Float32Array(geo.attributes.position.array), new Uint32Array(geo.index!.array));
}

export function worldMinimap(): { minX: number; maxX: number; minZ: number; maxZ: number } {
  return { minX: -WORLD_HALF, maxX: WORLD_HALF, minZ: -WORLD_HALF, maxZ: WORLD_HALF };
}
