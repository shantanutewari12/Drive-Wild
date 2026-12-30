import type * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';
import type { ChunkStreamer } from '../world/Chunks';

export type SurfaceKind = 'road' | 'mud' | 'water' | 'dust' | 'dirt';

export interface SurfaceSample {
  grip: number;
  splash: 'none' | 'mud' | 'water' | 'dust';
  kind: SurfaceKind;
}

export interface MapMover {
  kind: 'person' | 'vehicle';
  radius: number;
  x: number;
  z: number;
  body: import('@dimforge/rapier3d-compat').RigidBody;
  react: (awayX: number, awayZ: number, hard: boolean) => void;
}

export interface BuiltMap {
  movers?: MapMover[];
  group: THREE.Group;
  spawn: { x: number; y: number; z: number; yaw: number };
  checkpoints: THREE.Vector3[];
  racingLine: THREE.Vector3[];
  waterMeshes: THREE.Mesh[];
  wetRoadMeshes: THREE.Mesh[];
  neonMeshes: THREE.Mesh[];
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  surfaceAt?: (x: number, z: number) => SurfaceSample;
  waterAt?: (x: number, z: number) => { depth: number; surface: number } | null;
  update?: (dt: number, car: THREE.Vector3, time: number) => void;
  stream?: ChunkStreamer;
}

export type MapBuilder = (
  scene: THREE.Scene,
  physics: PhysicsWorld,
  cfg: MapConfig,
  quality: QualitySettings,
) => BuiltMap;
