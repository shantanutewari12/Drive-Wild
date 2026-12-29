import * as THREE from 'three';

const CELL = 80;

export class ChunkStreamer {
  private chunks = new Map<string, THREE.Object3D[]>();
  radius: number;

  constructor(radius: number) {
    this.radius = radius;
  }

  add(x: number, z: number, object: THREE.Object3D): void {
    const key = cellKey(x, z);
    const list = this.chunks.get(key) ?? [];
    list.push(object);
    this.chunks.set(key, list);
    object.visible = false;
  }

  update(car: THREE.Vector3): void {
    const r2 = this.radius * this.radius;
    for (const [key, objects] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      const x = cx * CELL - 240 + CELL * 0.5;
      const z = cz * CELL - 240 + CELL * 0.5;
      const visible = (x - car.x) ** 2 + (z - car.z) ** 2 <= r2;
      for (const object of objects) object.visible = visible;
    }
  }
}

export function cellKey(x: number, z: number): string {
  return `${Math.floor((x + 240) / CELL)},${Math.floor((z + 240) / CELL)}`;
}

export function streamRadius(level: 'low' | 'medium' | 'high'): number {
  if (level === 'low') return 130;
  if (level === 'medium') return 170;
  return 210;
}
