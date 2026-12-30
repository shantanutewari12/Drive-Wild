import * as THREE from 'three';

export type SplashKind = 'none' | 'mud' | 'water' | 'dust';

export class Splashes {
  readonly points: THREE.Points;
  private positions: Float32Array;
  private velocities: Float32Array;
  private life: Float32Array;
  private readonly count: number;
  private cursor = 0;

  constructor(count = 220) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbb89a,
      size: 0.16,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  burst(origin: THREE.Vector3, kind: SplashKind, speed: number): void {
    if (kind === 'none' || speed < 2) return;
    const mat = this.points.material as THREE.PointsMaterial;
    mat.color.set(kind === 'water' ? 0x9fd4ea : kind === 'dust' ? 0xb7b1a6 : 0x6b4a2c);
    mat.size = kind === 'dust' ? 0.14 : 0.12;
    const count = kind === 'water' ? Math.min(14, 4 + Math.floor(speed * 0.45)) : kind === 'dust' ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const idx = this.cursor++ % this.count;
      this.positions[idx * 3] = origin.x + (Math.random() - 0.5) * 1.4;
      this.positions[idx * 3 + 1] = origin.y + 0.15;
      this.positions[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 1.4;
      this.velocities[idx * 3] = (Math.random() - 0.5) * (2 + speed * 0.08);
      this.velocities[idx * 3 + 1] = 1.6 + Math.random() * (kind === 'dust' ? 1.2 : 3.2);
      this.velocities[idx * 3 + 2] = (Math.random() - 0.5) * (2 + speed * 0.08);
      this.life[idx] = kind === 'water' ? 0.7 + Math.min(0.4, speed * 0.02) : kind === 'dust' ? 0.9 : 0.55;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -40;
        continue;
      }
      this.life[i] -= dt;
      this.velocities[i * 3 + 1] -= 9.5 * dt;
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
