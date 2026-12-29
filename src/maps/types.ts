import type * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';

export interface BuiltMap {
  group: THREE.Group;
  spawn: { x: number; y: number; z: number; yaw: number };
  checkpoints: THREE.Vector3[];
  racingLine: THREE.Vector3[];
  waterMeshes: THREE.Mesh[];
  wetRoadMeshes: THREE.Mesh[];
  neonMeshes: THREE.Mesh[];
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export type MapBuilder = (
  scene: THREE.Scene,
  physics: PhysicsWorld,
  cfg: MapConfig,
  quality: QualitySettings,
) => BuiltMap;
