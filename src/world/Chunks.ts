import * as THREE from 'three';
import { WORLD_HALF } from '../maps/bounds';

const CELL = 210;

export class ChunkStreamer {
  private chunks = new Map<string, THREE.Object3D[]>();
  private shown = new Map<string, boolean>();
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
    this.shown.set(key, false);
  }

  update(car: THREE.Vector3): void {
    const showR = this.radius;
    const hideR = this.radius + 48;
    for (const [key, objects] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      const x = cx * CELL - WORLD_HALF + CELL * 0.5;
      const z = cz * CELL - WORLD_HALF + CELL * 0.5;
      const d2 = (x - car.x) ** 2 + (z - car.z) ** 2;
      const was = this.shown.get(key) ?? false;
      const visible = was ? d2 <= hideR * hideR : d2 <= showR * showR;
      if (visible === was) continue;
      this.shown.set(key, visible);
      for (const object of objects) object.visible = visible;
    }
  }
}

export function cellKey(x: number, z: number): string {
  return `${Math.floor((x + WORLD_HALF) / CELL)},${Math.floor((z + WORLD_HALF) / CELL)}`;
}

export function streamRadius(level: 'low' | 'medium' | 'high'): number {
  if (level === 'low') return 220;
  if (level === 'medium') return 300;
  return 300;
}
