import * as THREE from 'three';
import { assets } from '../assets/AssetLibrary';
import type { CarId } from '../config/branding';
import type { CarVisual } from './CarFactory';

const WHEEL_ORDER = ['FL', 'FR', 'RL', 'RR'] as const;

function upgradeMaterials(root: THREE.Object3D, paint: number): THREE.MeshPhysicalMaterial[] {
  const paintMats: THREE.MeshPhysicalMaterial[] = [];
  const tint = new THREE.Color(paint);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const src = mesh.material;
    const list = Array.isArray(src) ? src : [src];
    const next = list.map((mat) => {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.name === 'glass' || std.name === 'screen') {
        return new THREE.MeshPhysicalMaterial({
          name: std.name,
          color: std.name === 'glass' ? 0x9eb7b4 : std.color,
          metalness: 0.05,
          roughness: 0.06,
          transmission: std.name === 'glass' ? 0.72 : 0,
          transparent: true,
          opacity: std.name === 'glass' ? 0.38 : 0.9,
          thickness: 0.2,
          envMapIntensity: 1.4,
        });
      }
      if (isPaintMaterial(std.name)) {
        const physical = new THREE.MeshPhysicalMaterial({
          name: std.name,
          map: null,
          metalnessMap: std.metalnessMap,
          roughnessMap: std.roughnessMap,
          color: tint.clone(),
          metalness: 0.35,
          roughness: 0.38,
          clearcoat: 1,
          clearcoatRoughness: 0.12,
          envMapIntensity: 1.25,
        });
        paintMats.push(physical);
        return physical;
      }
      if (std.name === 'lamp' || std.name === 'red' || std.name === 'beacon') {
        std.emissiveIntensity = std.name === 'lamp' ? 3.2 : 2.2;
        std.toneMapped = false;
      }
      std.envMapIntensity = 1.1;
      return std;
    });
    mesh.material = Array.isArray(src) ? next : next[0];
  });
  return paintMats;
}

function isPaintMaterial(name: string | undefined): boolean {
  if (!name) return false;
  return name === 'paint' || name.startsWith('paint_body') || name.endsWith('_body0');
}

export function createGltfCar(carId: CarId, paint: number, lowDetail: boolean): CarVisual {
  const pack = assets.cars.get(carId);
  const source = pack ? (lowDetail ? pack.low : pack.high) : null;
  if (!source) throw new Error('Car model is not loaded');
  const root = new THREE.Group();
  const model = source.clone(true);
  root.add(model);
  const paintMats = upgradeMaterials(model, paint);

  const spinNodes: THREE.Object3D[] = [];
  const steerNodes: THREE.Object3D[] = [];
  const wheelAnchors: { x: number; y: number; z: number }[] = [];
  const wheelRestY: number[] = [];
  const wheels: THREE.Object3D[] = [];

  model.updateMatrixWorld(true);
  for (const id of WHEEL_ORDER) {
    const spin = model.getObjectByName(`wheel_${id}`);
    const steer = model.getObjectByName(`steer_${id}`) ?? spin;
    if (!spin || !steer) throw new Error(`Car wheel ${id} missing`);
    const world = new THREE.Vector3();
    spin.getWorldPosition(world);
    root.worldToLocal(world);
    spinNodes.push(spin);
    steerNodes.push(steer);
    wheels.push(spin);
    wheelAnchors.push({ x: world.x, y: world.y, z: world.z });
    wheelRestY.push(spin.position.y);
  }

  const box = new THREE.Box3().setFromObject(spinNodes[0]);
  const size = box.getSize(new THREE.Vector3());
  const wheelRadius = Math.max(size.y, size.z) * 0.5;

  return {
    root,
    wheels,
    headlights: [],
    taillights: [],
    paintMats,
    kind: 'gltf',
    wheelAnchors,
    wheelRadius,
    steerNodes,
    spinNodes,
    steeringWheel: model.getObjectByName('steering_wheel') ?? null,
    wheelRestY,
  };
}
