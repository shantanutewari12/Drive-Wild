import * as THREE from 'three';
import { assets } from '../assets/AssetLibrary';
import type { CarStats } from '../config/cars';
import { Flames } from '../fx/Flames';
import type { CarVisual, WheelVisual } from './CarVisual';
import { Driver, type AvatarId, type Seat } from './Driver';

const ORDER = ['FL', 'FR', 'RL', 'RR'] as const;
const PAINT = /^(paint|stripe)/;

export function createVehicle(stats: CarStats, paint: number, lowDetail: boolean, avatar: AvatarId | null): CarVisual {
  const pack = assets.cars.get(stats.id);
  const source = pack ? (lowDetail ? pack.low : pack.high) : null;
  if (!source) throw new Error('Vehicle model is not loaded');

  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const model = source.clone(true);
  root.add(tilt);
  tilt.add(model);
  paintModel(model, paint, stats.kind === 'bike');
  model.getObjectByName('kickstand')?.removeFromParent();
  model.updateMatrixWorld(true);

  const bike = stats.kind === 'bike';
  const wheels = bike ? bikeWheels(model) : carWheels(model);
  const anchors = bike
    ? bikeAnchors(wheels, root)
    : wheels.map((w) => {
        const p = w.spin.getWorldPosition(new THREE.Vector3());
        root.worldToLocal(p);
        return { x: p.x, y: p.y, z: p.z };
      });
  const radius = wheelRadius(wheels[0].spin);

  let steering: CarVisual['steeringWheel'] = null;
  const wheelNode = model.getObjectByName('steering_wheel') ?? model.getObjectByName('fork');
  if (wheelNode) {
    steering = {
      node: wheelNode,
      base: wheelNode.quaternion.clone(),
      axis: bike ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1),
    };
  } else if (!bike) {
    steering = addWheelMesh(tilt, stats);
  }

  const rear = Math.min(...anchors.map((p) => p.z)) - 0.15;
  const flames = new Flames(tilt, bike ? [[0, 0.38, rear]] : [[-0.42, 0.32, rear], [0.42, 0.32, rear]]);

  let driver: Driver | null = null;
  if (avatar && assets.people[avatar]) {
    driver = new Driver(assets.people[avatar]!, avatar);
    tilt.add(driver.root);
    driver.sit(seatFor(stats, anchors, radius, steering?.node ?? null, tilt), steering?.node ?? null);
  }

  return { root, tilt, wheels, wheelAnchors: anchors, wheelRadius: radius, steeringWheel: steering, driver, flames };
}

function paintModel(model: THREE.Object3D, paint: number, bike: boolean): void {
  const tint = new THREE.Color(paint);
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((mat) => {
      const std = mat as THREE.MeshStandardMaterial;
      const name = std.name ?? '';
      if (name.includes('helmet') || name.includes('visor') || name.includes('suit') || name === 'glove') {
        const hidden = std.clone();
        hidden.visible = false;
        return hidden;
      }
      const windscreen = name === 'glass' || name === 'glass_clear' || (bike && name === 'screen');
      if (windscreen) {
        return new THREE.MeshStandardMaterial({
          name,
          color: 0x8eabc0,
          metalness: 0.15,
          roughness: 0.06,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          envMapIntensity: 1.2,
        });
      }
      if (bike && name.includes('body')) {
        return new THREE.MeshPhysicalMaterial({
          name,
          map: std.map,
          normalMap: std.normalMap,
          roughnessMap: std.roughnessMap,
          metalnessMap: std.metalnessMap,
          color: tint.clone(),
          metalness: 0.48,
          roughness: 0.34,
          clearcoat: 0.85,
          clearcoatRoughness: 0.16,
          envMapIntensity: 1.45,
        });
      }
      const painted = PAINT.test(name);
      if (!painted) {
        std.envMapIntensity = 1.05;
        return std;
      }
      return new THREE.MeshPhysicalMaterial({
        name,
        map: null,
        color: tint.clone(),
        metalness: 0.42,
        roughness: 0.28,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.35,
      });
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}

function carWheels(model: THREE.Object3D): WheelVisual[] {
  return ORDER.map((id) => {
    const spin = model.getObjectByName(`wheel_${id}`);
    if (!spin) throw new Error(`Wheel ${id} missing`);
    const steer = model.getObjectByName(`steer_${id}`) ?? null;
    return {
      spin,
      base: spin.quaternion.clone(),
      restY: spin.position.y,
      steer,
      steerBase: steer?.quaternion.clone() ?? new THREE.Quaternion(),
    };
  });
}

function bikeWheels(model: THREE.Object3D): WheelVisual[] {
  return ['F', 'R'].map((id) => {
    const spin = model.getObjectByName(`wheel_${id}`);
    if (!spin) throw new Error(`Bike wheel ${id} missing`);
    return { spin, base: spin.quaternion.clone(), restY: spin.position.y, steer: null, steerBase: new THREE.Quaternion() };
  });
}

function bikeAnchors(wheels: WheelVisual[], root: THREE.Object3D): { x: number; y: number; z: number }[] {
  const points = wheels.map((w) => root.worldToLocal(w.spin.getWorldPosition(new THREE.Vector3())));
  const front = points[0];
  const rear = points[1];
  const half = 0.16;
  return [
    { x: half, y: front.y, z: front.z },
    { x: -half, y: front.y, z: front.z },
    { x: half, y: rear.y, z: rear.z },
    { x: -half, y: rear.y, z: rear.z },
  ];
}

function wheelRadius(spin: THREE.Object3D): number {
  const size = new THREE.Box3().setFromObject(spin).getSize(new THREE.Vector3());
  return Math.max(0.2, Math.max(size.y, size.z) * 0.5);
}

function addWheelMesh(parent: THREE.Object3D, stats: CarStats): NonNullable<CarVisual['steeringWheel']> {
  const node = new THREE.Group();
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.018, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.45 }),
  );
  node.add(rim);
  node.position.set(stats.id === 'bolero' || stats.id === 'tharRoxx' ? 0.36 : 0.34, stats.height * 0.62, stats.length * 0.08);
  node.rotation.x = -0.45;
  parent.add(node);
  return { node, base: node.quaternion.clone(), axis: new THREE.Vector3(0, 0, 1) };
}

function seatFor(stats: CarStats, anchors: { x: number; y: number; z: number }[], radius: number, wheel: THREE.Object3D | null, tilt: THREE.Object3D): Seat {
  if (stats.kind === 'bike') {
    const front = anchors[0];
    return {
      hips: new THREE.Vector3(0, 0.7, -0.02),
      hands: [new THREE.Vector3(0.24, 0.92, front.z - 0.08), new THREE.Vector3(-0.24, 0.92, front.z - 0.08)],
      feet: [new THREE.Vector3(0.18, 0.32, -0.02), new THREE.Vector3(-0.18, 0.32, -0.02)],
      scale: 0.9,
      lean: 0.28,
    };
  }
  const wheelPos = new THREE.Vector3(0.34, radius + 0.42, anchors[0].z - 0.55);
  if (wheel) {
    wheel.updateWorldMatrix(true, false);
    wheel.getWorldPosition(wheelPos);
    tilt.worldToLocal(wheelPos);
  }
  const side = Math.sign(wheelPos.x || 0.34) || 1;
  return {
    hips: new THREE.Vector3(wheelPos.x, Math.max(0.22, wheelPos.y - 0.46), wheelPos.z - 0.38),
    hands: [
      new THREE.Vector3(wheelPos.x - side * 0.02 + 0.15, wheelPos.y + 0.02, wheelPos.z + 0.02),
      new THREE.Vector3(wheelPos.x - side * 0.02 - 0.15, wheelPos.y + 0.02, wheelPos.z + 0.02),
    ],
    feet: [
      new THREE.Vector3(wheelPos.x + 0.1, Math.max(0.12, radius * 0.45), wheelPos.z + 0.32),
      new THREE.Vector3(wheelPos.x - 0.1, Math.max(0.12, radius * 0.45), wheelPos.z + 0.36),
    ],
      scale: stats.height > 1.6 ? 0.9 : stats.height > 1.25 ? 0.78 : 0.7,
    lean: stats.height < 1.25 ? -0.42 : -0.16,
  };
}
