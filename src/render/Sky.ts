import * as THREE from 'three';
import type { MapId } from '../config/maps';

const skyVert = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const skyFrag = `
varying vec3 vDir;
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 groundColor;
uniform float stars;
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 col = mix(horizonColor, topColor, smoothstep(0.02, 0.55, h));
  col = mix(groundColor, col, smoothstep(-0.18, 0.04, h));
  if (stars > 0.5 && h > 0.02) {
    vec3 cell = dir * 280.0;
    float n = fract(sin(dot(floor(cell), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float spark = step(0.993, n) * smoothstep(0.22, 0.02, length(fract(cell) - 0.5));
    col += vec3(spark);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export function makeSkyDome(mapId: MapId): THREE.Mesh {
  const colors = {
    jungle: { top: 0x4f8ec8, horizon: 0xd5e4c8, ground: 0x6d7d58 },
    village: { top: 0x79a7d4, horizon: 0xf0d7a4, ground: 0xb7a57a },
    city: { top: 0x0b1430, horizon: 0x243056, ground: 0x12161f },
    moon: { top: 0x010208, horizon: 0x070910, ground: 0x05060a },
  }[mapId];
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      topColor: { value: new THREE.Color(colors.top) },
      horizonColor: { value: new THREE.Color(colors.horizon) },
      groundColor: { value: new THREE.Color(colors.ground) },
      stars: { value: mapId === 'moon' || mapId === 'city' ? 1 : 0 },
    },
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'sky-dome';
  return mesh;
}

export function makeMenuSky(): THREE.Mesh {
  return makeSkyDome('village');
}

function mountain(x: number, z: number, h: number, r: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.ConeGeometry(r, h, 7),
    new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.02, flatShading: true }),
  );
  mesh.position.set(x, h * 0.42, z);
  mesh.rotation.y = x * 0.01;
  return mesh;
}

export function makeHorizon(mapId: MapId): THREE.Group {
  const group = new THREE.Group();
  group.name = 'horizon';
  if (mapId === 'jungle' || mapId === 'village') {
    const color = mapId === 'jungle' ? 0x3d5a3a : 0x8a7a58;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.2;
      const dist = 430 + (i % 4) * 22;
      group.add(mountain(Math.cos(a) * dist, Math.sin(a) * dist, 62 + (i % 5) * 12, 78 + (i % 3) * 16, color));
    }
  } else if (mapId === 'city') {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a2238, roughness: 0.7, metalness: 0.15, emissive: 0x1a2744, emissiveIntensity: 0.35 });
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const dist = 430 + (i % 3) * 18;
      const h = 48 + (i % 6) * 16;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(16 + (i % 3) * 6, h, 16), mat);
      tower.position.set(Math.cos(a) * dist, h / 2, Math.sin(a) * dist);
      group.add(tower);
    }
  } else {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const dist = 430 + (i % 3) * 24;
      group.add(mountain(Math.cos(a) * dist, Math.sin(a) * dist, 55 + (i % 4) * 14, 78, 0x9a9690));
    }
  }
  return group;
}

export function followSky(sky: THREE.Object3D | null, camera: THREE.Camera): void {
  if (sky) sky.position.copy(camera.position);
}
