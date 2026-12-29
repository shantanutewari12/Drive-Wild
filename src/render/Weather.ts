import * as THREE from 'three';
import type { QualitySettings } from '../config/quality';

export class Weather {
  rain: THREE.Points | null = null;
  raining = false;
  wetness = 0;
  private count: number;
  private velocities: Float32Array | null = null;

  constructor(quality: QualitySettings) {
    this.count = quality.rainCount;
  }

  attach(scene: THREE.Scene, enabled: boolean): void {
    this.dispose(scene);
    this.raining = enabled;
    this.wetness = enabled ? 0.35 : 0;
    if (!enabled) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.count * 3);
    this.velocities = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 80;
      pos[i * 3 + 1] = Math.random() * 30;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 80;
      this.velocities[i] = 18 + Math.random() * 10;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xaaccee,
      size: 0.12,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.rain = new THREE.Points(geo, mat);
    scene.add(this.rain);
  }

  update(dt: number, car: THREE.Vector3, allowRain: boolean): void {
    if (!allowRain) {
      this.wetness = Math.max(0, this.wetness - dt * 0.2);
      return;
    }
    this.raining = true;
    this.wetness = Math.min(1, this.wetness + dt * 0.08);
    if (!this.rain || !this.velocities) return;
    this.rain.position.set(car.x, 0, car.z);
    const attr = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < this.count; i++) {
      arr[i * 3 + 1] -= this.velocities[i] * dt;
      if (arr[i * 3 + 1] < 0) {
        arr[i * 3] = (Math.random() - 0.5) * 80;
        arr[i * 3 + 1] = 22 + Math.random() * 10;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 80;
      }
    }
    attr.needsUpdate = true;
  }

  applyWet(meshes: THREE.Mesh[], wet: number): void {
    for (const mesh of meshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat || !('roughness' in mat)) continue;
      mat.userData.dryRough ??= mat.roughness;
      mat.userData.dryMetal ??= mat.metalness;
      mat.roughness = THREE.MathUtils.lerp(mat.userData.dryRough, 0.18, wet);
      mat.metalness = THREE.MathUtils.lerp(mat.userData.dryMetal, 0.35, wet);
    }
  }

  dispose(scene: THREE.Scene): void {
    if (this.rain) {
      scene.remove(this.rain);
      this.rain.geometry.dispose();
      (this.rain.material as THREE.Material).dispose();
      this.rain = null;
    }
  }
}
