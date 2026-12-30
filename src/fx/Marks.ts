import * as THREE from 'three';

/** Short pooled skid strips and collision sparks. */
export class Marks {
  readonly group = new THREE.Group();
  private skids: THREE.Mesh[] = [];
  private cursor = 0;
  private sparks: THREE.Points;
  private sparkLife: Float32Array;
  private sparkVel: Float32Array;
  private sparkPos: Float32Array;

  constructor(count = 80) {
    const geo = new THREE.PlaneGeometry(0.28, 1.1);
    const mat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.45, depthWrite: false });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.skids.push(mesh);
    }
    this.sparkPos = new Float32Array(48 * 3);
    this.sparkVel = new Float32Array(48 * 3);
    this.sparkLife = new Float32Array(48);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparks = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({ color: 0xffd27a, size: 0.18, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks);
  }

  skid(x: number, y: number, z: number, yaw: number): void {
    const mesh = this.skids[this.cursor++ % this.skids.length];
    mesh.visible = true;
    mesh.position.set(x, y + 0.04, z);
    mesh.rotation.z = yaw;
  }

  burst(origin: THREE.Vector3): void {
    for (let i = 0; i < 18; i++) {
      this.sparkPos[i * 3] = origin.x;
      this.sparkPos[i * 3 + 1] = origin.y + 0.4;
      this.sparkPos[i * 3 + 2] = origin.z;
      this.sparkVel[i * 3] = (Math.random() - 0.5) * 6;
      this.sparkVel[i * 3 + 1] = 1.5 + Math.random() * 3;
      this.sparkVel[i * 3 + 2] = (Math.random() - 0.5) * 6;
      this.sparkLife[i] = 0.35;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.sparkLife.length; i++) {
      if (this.sparkLife[i] <= 0) {
        this.sparkPos[i * 3 + 1] = -30;
        continue;
      }
      this.sparkLife[i] -= dt;
      this.sparkVel[i * 3 + 1] -= 8 * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPos[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
      this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
    }
    (this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
