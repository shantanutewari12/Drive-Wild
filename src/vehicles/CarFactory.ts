import * as THREE from 'three';
import type { CarStats } from '../config/cars';
import { makeMetalTexture } from '../render/Textures';

export interface CarVisual {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  headlights: THREE.Object3D[];
  taillights: THREE.Object3D[];
  paintMats: THREE.MeshPhysicalMaterial[];
  kind?: 'proc' | 'gltf';
  wheelAnchors?: { x: number; y: number; z: number }[];
  wheelRadius?: number;
  steerNodes?: THREE.Object3D[];
  spinNodes?: THREE.Object3D[];
  steeringWheel?: THREE.Object3D | null;
  wheelRestY?: number[];
}

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function createCarMesh(stats: CarStats, paint: number): CarVisual {
  const root = new THREE.Group();
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paint,
    metalness: 0.25,
    roughness: 0.42,
    clearcoat: 0.55,
    clearcoatRoughness: 0.25,
    emissive: new THREE.Color(paint),
    emissiveIntensity: 0.08,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, metalness: 0.4, roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x9aa0a6,
    metalness: 0.9,
    roughness: 0.28,
    map: makeMetalTexture(),
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x88aacc,
    metalness: 0.1,
    roughness: 0.08,
    transmission: 0.35,
    transparent: true,
    opacity: 0.55,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.92, metalness: 0.05 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xc5c8cc, metalness: 0.85, roughness: 0.25 });
  const lightF = new THREE.MeshStandardMaterial({
    color: 0xfff4cc,
    emissive: 0xffe6a0,
    emissiveIntensity: 2.4,
  });
  const lightR = new THREE.MeshStandardMaterial({
    color: 0x661111,
    emissive: 0xff2200,
    emissiveIntensity: 1.8,
  });

  const L = stats.length;
  const W = stats.width;
  const H = stats.height;
  const style = stats.style;

  const bodyH = style === 'xuv' ? H * 0.38 : H * 0.42;
  const cabinH = H * 0.42;
  const cabinL = style === 'thar3' ? L * 0.42 : style === 'bolero' ? L * 0.5 : L * 0.52;
  const cabinZ = style === 'thar3' ? -L * 0.04 : -L * 0.02;
  const hoodL = style === 'xuv' ? L * 0.28 : L * 0.3;

  root.add(box(W * 0.96, bodyH, L * 0.96, paintMat, 0, bodyH * 0.55, 0));
  root.add(box(W * 0.9, cabinH, cabinL, paintMat, 0, bodyH + cabinH * 0.45, cabinZ));
  root.add(box(W * 0.88, bodyH * 0.55, hoodL, paintMat, 0, bodyH * 0.85, L * 0.32));
  root.add(box(W * 0.92, 0.12, L * 0.2, dark, 0, bodyH * 0.35, L * 0.42));
  root.add(box(W * 0.92, 0.14, 0.18, dark, 0, bodyH * 0.32, -L * 0.46));

  const winY = bodyH + cabinH * 0.5;
  root.add(box(W * 0.78, cabinH * 0.55, 0.06, glass, 0, winY, cabinZ + cabinL * 0.48));
  root.add(box(W * 0.78, cabinH * 0.5, 0.06, glass, 0, winY, cabinZ - cabinL * 0.48));
  root.add(box(0.05, cabinH * 0.5, cabinL * 0.7, glass, W * 0.44, winY, cabinZ));
  root.add(box(0.05, cabinH * 0.5, cabinL * 0.7, glass, -W * 0.44, winY, cabinZ));

  if (style === 'thar5' || style === 'thar3') {
    root.add(box(W * 0.7, 0.08, cabinL * 0.9, dark, 0, bodyH + cabinH + 0.02, cabinZ));
    root.add(box(0.08, 0.55, 0.08, metal, W * 0.38, bodyH + cabinH * 0.2, -L * 0.48));
  }
  if (style === 'scorpio' || style === 'bolero') {
    root.add(box(W * 0.2, 0.22, 0.08, metal, 0, bodyH * 0.7, L * 0.48));
  }
  if (style === 'xuv') {
    root.add(box(W * 0.86, 0.06, cabinL * 0.95, metal, 0, bodyH + cabinH + 0.04, cabinZ));
  }

  const hl1 = box(0.28, 0.16, 0.08, lightF, W * 0.32, bodyH * 0.72, L * 0.48);
  const hl2 = box(0.28, 0.16, 0.08, lightF, -W * 0.32, bodyH * 0.72, L * 0.48);
  const tl1 = box(0.26, 0.12, 0.06, lightR, W * 0.34, bodyH * 0.7, -L * 0.48);
  const tl2 = box(0.26, 0.12, 0.06, lightR, -W * 0.34, bodyH * 0.7, -L * 0.48);
  root.add(hl1, hl2, tl1, tl2);

  const spare = new THREE.Mesh(new THREE.CylinderGeometry(stats.wheelRadius * 0.85, stats.wheelRadius * 0.85, 0.18, 12), rubber);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, bodyH * 0.85, -L * 0.5);
  spare.castShadow = true;
  if (style !== 'xuv') root.add(spare);

  const wheels: THREE.Group[] = [];
  const hx = W * 0.46;
  const hz = L * 0.32;
  const positions: [number, number][] = [
    [hx, hz],
    [-hx, hz],
    [hx, -hz],
    [-hx, -hz],
  ];
  for (const [x, z] of positions) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(stats.wheelRadius, stats.wheelRadius, 0.28, 14), rubber);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(stats.wheelRadius * 0.55, stats.wheelRadius * 0.55, 0.3, 10), rim);
    hub.rotation.z = Math.PI / 2;
    g.add(tire, hub);
    g.position.set(x, stats.wheelRadius, z);
    root.add(g);
    wheels.push(g);
  }

  return {
    root,
    wheels,
    headlights: [hl1, hl2],
    taillights: [tl1, tl2],
    paintMats: [paintMat],
  };
}

export function applyPaint(visual: CarVisual, color: number): void {
  for (const m of visual.paintMats) m.color.setHex(color);
}
