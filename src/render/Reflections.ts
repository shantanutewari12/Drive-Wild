import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { QualitySettings } from '../config/quality';

export function addPlanarReflection(
  parent: THREE.Object3D,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  quality: QualitySettings,
  tint = 0x8899aa,
): Reflector {
  const geo = new THREE.PlaneGeometry(width, height);
  const reflector = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: Math.max(64, Math.floor(window.innerWidth * quality.reflectionScale)),
    textureHeight: Math.max(64, Math.floor(window.innerHeight * quality.reflectionScale)),
    color: tint,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(x, y, z);
  const draw = reflector.onBeforeRender;
  const skip = quality.level === 'low' ? 6 : quality.level === 'medium' ? 4 : 2;
  let frame = 0;
  reflector.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    frame++;
    if (frame % skip !== 0) return;
    draw.call(this, renderer, scene, camera, geometry, material, group);
  };
  parent.add(reflector);
  return reflector;
}
