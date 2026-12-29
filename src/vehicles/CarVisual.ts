import type * as THREE from 'three';
import type { Driver } from './Driver';
import type { Flames } from '../fx/Flames';

export interface WheelVisual {
  spin: THREE.Object3D;
  base: THREE.Quaternion;
  restY: number;
  steer: THREE.Object3D | null;
  steerBase: THREE.Quaternion;
}

/** Everything the physics needs to move a vehicle model. */
export interface CarVisual {
  root: THREE.Group;
  /** Holds the model. Bikes lean this group; cars keep it level. */
  tilt: THREE.Group;
  /** Four wheels for a car (FL, FR, RL, RR), two for a bike (front, rear). */
  wheels: WheelVisual[];
  /** Always four contact points: FL, FR, RL, RR. */
  wheelAnchors: { x: number; y: number; z: number }[];
  wheelRadius: number;
  steeringWheel: { node: THREE.Object3D; base: THREE.Quaternion; axis: THREE.Vector3 } | null;
  driver: Driver | null;
  flames: Flames;
}
