import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { CarStats } from '../config/cars';
import type { DriveInput } from '../core/Input';
import type { CarVisual } from '../vehicles/CarFactory';

export class Vehicle {
  stats: CarStats;
  visual: CarVisual;
  body: RAPIER.RigidBody;
  controller: RAPIER.DynamicRayCastVehicleController;
  steer = 0;
  spawn: { x: number; y: number; z: number; yaw: number };

  constructor(
    world: RAPIER.World,
    stats: CarStats,
    visual: CarVisual,
    spawn: { x: number; y: number; z: number; yaw: number },
  ) {
    this.stats = stats;
    this.visual = visual;
    this.spawn = spawn;

    const hx = stats.width * 0.42;
    const hy = stats.height * 0.28;
    const hz = stats.length * 0.42;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setRotation(yawQuat(spawn.yaw))
      .setCanSleep(false)
      .setLinearDamping(0.15)
      .setAngularDamping(0.6);
    this.body = world.createRigidBody(desc);
    const density = stats.mass / (hx * 2 * hy * 2 * hz * 2);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(density).setFriction(0.6).setTranslation(0, hy + 0.15, 0),
      this.body,
    );

    this.controller = world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;

    const wheelY = 0.12;
    const wx = stats.width * 0.46;
    const wz = stats.length * 0.32;
    const anchors = visual.wheelAnchors;
    const wheels: [number, number, number][] = anchors
      ? anchors.map((a) => [a.x, a.y, a.z])
      : [
          [wx, wheelY, wz],
          [-wx, wheelY, wz],
          [wx, wheelY, -wz],
          [-wx, wheelY, -wz],
        ];
    const radius = visual.wheelRadius ?? stats.wheelRadius;
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = wheels[i];
      this.controller.addWheel(
        { x, y, z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        stats.suspensionRest,
        radius,
      );
      this.controller.setWheelSuspensionStiffness(i, 28);
      this.controller.setWheelSuspensionCompression(i, 4.4);
      this.controller.setWheelSuspensionRelaxation(i, 5.2);
      this.controller.setWheelMaxSuspensionTravel(i, 0.28);
      this.controller.setWheelFrictionSlip(i, stats.grip);
      this.controller.setWheelSideFrictionStiffness(i, 1.0);
    }
  }

  speed(): number {
    return this.controller.currentVehicleSpeed();
  }

  applyInput(input: DriveInput, dt: number): void {
    const speed = this.speed();
    const max = this.stats.maxSpeed;
    let engine = 0;
    if (input.throttle > 0 && speed < max) {
      engine = this.stats.engineForce * input.throttle * (1 - Math.max(0, speed) / max);
    } else if (input.brake > 0) {
      if (speed > 1) {
        engine = 0;
      } else {
        engine = -this.stats.engineForce * 0.45 * input.brake;
      }
    }

    this.controller.setWheelEngineForce(0, engine);
    this.controller.setWheelEngineForce(1, engine);
    this.controller.setWheelEngineForce(2, engine * 0.7);
    this.controller.setWheelEngineForce(3, engine * 0.7);

    const targetSteer = input.steer * this.stats.steerAngle * (1 - Math.min(0.55, Math.abs(speed) / (max * 1.4)));
    this.steer = THREE.MathUtils.lerp(this.steer, targetSteer, 1 - Math.pow(0.001, dt));
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);

    const brake = input.handbrake ? this.stats.brakeForce * 1.4 : input.brake * this.stats.brakeForce;
    const rearBrake = input.handbrake ? this.stats.brakeForce * 2.2 : brake;
    this.controller.setWheelBrake(0, brake * 0.7);
    this.controller.setWheelBrake(1, brake * 0.7);
    this.controller.setWheelBrake(2, rearBrake);
    this.controller.setWheelBrake(3, rearBrake);

    if (input.handbrake) {
      this.controller.setWheelFrictionSlip(2, this.stats.grip * 0.35);
      this.controller.setWheelFrictionSlip(3, this.stats.grip * 0.35);
    } else {
      this.controller.setWheelFrictionSlip(2, this.stats.grip);
      this.controller.setWheelFrictionSlip(3, this.stats.grip);
    }
  }

  updateController(dt: number): void {
    this.controller.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
  }

  syncVisual(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    const lift = this.visual.kind === 'gltf' ? 0 : 0.55;
    this.visual.root.position.set(t.x, t.y + lift, t.z);
    this.visual.root.quaternion.set(r.x, r.y, r.z, r.w);

    if (this.visual.kind === 'gltf' && this.visual.spinNodes && this.visual.steerNodes && this.visual.wheelRestY) {
      for (let i = 0; i < 4; i++) {
        const suspension = this.controller.wheelSuspensionLength(i) ?? this.stats.suspensionRest;
        const steering = this.controller.wheelSteering(i) ?? 0;
        const rotation = this.controller.wheelRotation(i) ?? 0;
        const spin = this.visual.spinNodes[i];
        const steerNode = this.visual.steerNodes[i];
        spin.position.y = this.visual.wheelRestY[i] - (suspension - this.stats.suspensionRest);
        spin.rotation.set(rotation, 0, 0);
        if (i < 2) steerNode.rotation.y = steering;
      }
      if (this.visual.steeringWheel) this.visual.steeringWheel.rotation.z = -this.steer * 1.6;
      return;
    }

    for (let i = 0; i < 4; i++) {
      const wheel = this.visual.wheels[i];
      const connection = this.controller.wheelChassisConnectionPointCs(i);
      const suspension = this.controller.wheelSuspensionLength(i) ?? this.stats.suspensionRest;
      const steering = this.controller.wheelSteering(i) ?? 0;
      const rotation = this.controller.wheelRotation(i) ?? 0;
      if (!connection) continue;
      wheel.position.set(connection.x, connection.y - suspension, connection.z);
      const qSteer = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), steering);
      const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1, 0, 0), rotation);
      wheel.quaternion.copy(qSteer).multiply(qSpin);
    }
  }

  reset(pose?: { x: number; y: number; z: number; yaw: number }): void {
    const p = pose ?? this.spawn;
    this.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    this.body.setRotation(yawQuat(p.yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steer = 0;
  }

  position(): THREE.Vector3 {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  yaw(): number {
    const r = this.body.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return e.y;
  }
}

function yawQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}
