import * as THREE from 'three';

/** Nitro exhaust flames with a small glow. */
export class Flames {
  private cones: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>[] = [];
  private glow = new THREE.PointLight(0xff7a22, 0, 8, 2);

  constructor(parent: THREE.Object3D, exhausts: [number, number, number][]) {
    for (const [x, y, z] of exhausts) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.9, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.45),
        new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      cone.position.set(x, y, z);
      cone.visible = false;
      parent.add(cone);
      this.cones.push(cone);
    }
    this.glow.position.set(0, exhausts[0][1] + 0.1, exhausts[0][2] - 0.4);
    parent.add(this.glow);
  }

  update(on: boolean): void {
    for (const cone of this.cones) {
      cone.visible = on;
      if (!on) continue;
      const pulse = 0.85 + Math.random() * 0.45;
      cone.scale.set(pulse, pulse, pulse * 1.3);
      cone.material.color.setHSL(0.05 + Math.random() * 0.06, 1, 0.58);
    }
    this.glow.intensity = on ? 6 : 0;
  }
}
