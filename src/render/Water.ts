import * as THREE from 'three';

const waters: THREE.Mesh[] = [];

export function waterMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x147a96,
    roughness: 0.12,
    metalness: 0.02,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    envMapIntensity: 1.1,
  });
}

function volumeMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0x0d5d72,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

export function trackWater(mesh: THREE.Mesh): THREE.Mesh {
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  const pos = mesh.geometry.attributes.position;
  mesh.userData.base = Float32Array.from(pos.array as ArrayLike<number>);
  mesh.userData.waveAxis = 'y';
  waters.push(mesh);
  return mesh;
}

/** Circle and plane are laid flat in the geometry, so waves move local Y. */
export function makePond(radius: number, x: number, y: number, z: number, depth = 0.7): THREE.Group {
  const group = new THREE.Group();
  const geo = new THREE.CircleGeometry(radius, 36);
  geo.rotateX(-Math.PI / 2);
  const surface = trackWater(new THREE.Mesh(geo, waterMaterial()));
  surface.position.set(x, y, z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.98, radius * 0.92, depth, 24, 1, true), volumeMaterial());
  body.position.set(x, y - depth * 0.5, z);
  body.renderOrder = 2;
  body.frustumCulled = false;
  group.add(surface, body);
  group.userData.surface = surface;
  return group;
}

export function pondMesh(group: THREE.Group): THREE.Mesh {
  return group.userData.surface as THREE.Mesh;
}

export function makeRiver(length: number, width: number, yAt: (x: number) => number, z: number): THREE.Mesh {
  const cols = 64;
  const rows = 6;
  const geo = new THREE.PlaneGeometry(length, width, cols, rows);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, yAt(pos.getX(i)));
  geo.computeVertexNormals();
  const mesh = trackWater(new THREE.Mesh(geo, waterMaterial()));
  mesh.position.z = z;
  return mesh;
}

export function updateWaters(time: number): void {
  for (const mesh of waters) {
    const pos = mesh.geometry.attributes.position;
    const base = mesh.userData.base as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const along = base[i * 3 + 2];
      const wave = Math.sin(time * 1.7 + x * 0.35 + along * 0.28) * 0.05 + Math.sin(time * 2.6 + x * 0.9) * 0.022;
      pos.setY(i, base[i * 3 + 1] + wave);
    }
    pos.needsUpdate = true;
  }
}

export function clearWaters(): void {
  waters.length = 0;
}
