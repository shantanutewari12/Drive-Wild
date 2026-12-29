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
  nitro = 1;
  boosting = false;
  spawn: { x: number; y: number; z: number; yaw: number };
  private gravityY: number;
  private flames: THREE.Mesh[] = [];
  private flameLight: THREE.PointLight | null = null;

  constructor(
    world: RAPIER.World,
    stats: CarStats,
    visual: CarVisual,
    spawn: { x: number; y: number; z: number; yaw: number },
    gravityY = -9.81,
  ) {
    this.stats = stats;
    this.visual = visual;
    this.spawn = spawn;
    this.gravityY = gravityY;

    const hx = stats.width * 0.38;
    const hy = stats.height * 0.22;
    const hz = stats.length * 0.38;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setRotation(yawQuat(spawn.yaw))
      .setCanSleep(false)
      .setLinearDamping(0.04)
      .setAngularDamping(Math.abs(gravityY) < 4 ? 5.5 : 2.4)
      .setCcdEnabled(true);
    this.body = world.createRigidBody(desc);
    const density = stats.mass / (hx * 2 * hy * 2 * hz * 2);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setDensity(density)
        .setFriction(0.25)
        .setRestitution(0.02)
        .setTranslation(0, hy + 0.28, 0),
      this.body,
    );

    this.controller = world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;

    const wheelY = 0.18;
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
    const rest = Math.max(0.28, stats.suspensionRest);
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = wheels[i];
      this.controller.addWheel(
        { x, y, z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        rest,
        radius,
      );
      this.controller.setWheelSuspensionStiffness(i, 46);
      this.controller.setWheelSuspensionCompression(i, 4.6);
      this.controller.setWheelSuspensionRelaxation(i, 5.4);
      this.controller.setWheelMaxSuspensionTravel(i, 0.32);
      this.controller.setWheelFrictionSlip(i, stats.grip);
      this.controller.setWheelSideFrictionStiffness(i, 0.7);
    }

    this.attachFlames();
  }

  speed(): number {
    return this.controller.currentVehicleSpeed();
  }

  applyInput(input: DriveInput, dt: number, gripScale = 1): void {
    const speed = this.speed();
    const wantsBoost = input.nitro && input.throttle > 0 && this.nitro > 0.02 && speed > -1;
    this.boosting = wantsBoost;
    if (wantsBoost) this.nitro = Math.max(0, this.nitro - dt * 0.22);
    else this.nitro = Math.min(1, this.nitro + dt * 0.18);

    const boost = this.boosting ? 1.28 : 1;
    const max = this.stats.maxSpeed * (this.boosting ? 1.12 : 1);
    let engine = 0;
    const grounded = [0, 1, 2, 3].filter((i) => this.controller.wheelIsInContact(i)).length;
    if (input.throttle > 0 && speed < max && grounded >= 2) {
      const curve = 1 - Math.pow(Math.max(0, speed) / max, 1.35);
      const moonScale = Math.abs(this.gravityY) < 4 ? 0.62 : 1;
      engine = this.stats.engineForce * input.throttle * boost * Math.max(0.18, curve) * moonScale;
    } else if (input.brake > 0) {
      if (speed > 0.35) engine = 0;
      else engine = -this.stats.engineForce * 0.18 * input.brake;
    }

    for (let i = 0; i < 4; i++) this.controller.setWheelEngineForce(i, engine);

    const steerLimit = this.stats.steerAngle * (1 - Math.min(0.72, Math.abs(speed) / (max * 0.5)));
    const targetSteer = input.steer * steerLimit;
    this.steer = THREE.MathUtils.lerp(this.steer, targetSteer, 1 - Math.pow(0.004, dt));
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);

    const brake = input.handbrake ? this.stats.brakeForce * 2.1 : input.brake * this.stats.brakeForce * 2.4;
    const rearBrake = input.handbrake ? this.stats.brakeForce * 3.2 : brake;
    this.controller.setWheelBrake(0, brake * 0.75);
    this.controller.setWheelBrake(1, brake * 0.75);
    this.controller.setWheelBrake(2, rearBrake);
    this.controller.setWheelBrake(3, rearBrake);

    const grip = this.stats.grip * gripScale;
    const slip = input.handbrake ? grip * 0.32 : grip;
    this.controller.setWheelFrictionSlip(2, slip);
    this.controller.setWheelFrictionSlip(3, slip);
    this.controller.setWheelFrictionSlip(0, grip);
    this.controller.setWheelFrictionSlip(1, grip);
    if (gripScale < 0.85) {
      const v = this.body.linvel();
      this.body.setLinvel({ x: v.x * (1 - (1 - gripScale) * 0.35 * dt), y: v.y, z: v.z * (1 - (1 - gripScale) * 0.35 * dt) }, true);
    }

    this.applyStability(speed, dt);
    this.updateFlames();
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
        const rest = Math.max(0.28, this.stats.suspensionRest);
        spin.position.y = this.visual.wheelRestY[i] - (suspension - rest);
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
    this.boosting = false;
  }

  upright(): number {
    const r = this.body.rotation();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    return up.y;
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

  private applyStability(speed: number, dt: number): void {
    const contacts = [0, 1, 2, 3].filter((i) => this.controller.wheelIsInContact(i)).length;
    if (contacts < 2) return;
    const yaw = this.body.angvel().y;
    this.body.addTorque({ x: 0, y: -yaw * this.stats.mass * 0.08, z: 0 }, true);
    if (Math.abs(this.gravityY) < 4) {
      const av = this.body.angvel();
      this.body.setAngvel({ x: av.x * 0.55, y: av.y, z: av.z * 0.55 }, true);
      const r = this.body.rotation();
      const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      if (up.y < 0.98) {
        const yawNow = this.yaw();
        const blended = new THREE.Quaternion().slerpQuaternions(
          q,
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawNow),
          0.18,
        );
        this.body.setRotation({ x: blended.x, y: blended.y, z: blended.z, w: blended.w }, true);
      }
    }
    void speed;
    void dt;
  }

  private attachFlames(): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
    });
    const anchors = this.visual.wheelAnchors;
    const rear = anchors ? Math.min(...anchors.map((a) => a.z)) - 0.85 : -this.stats.length * 0.52;
    for (const x of [-0.55, 0.55]) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95, 8), mat.clone());
      flame.rotation.x = Math.PI / 2;
      flame.position.set(x, 0.38, rear);
      flame.visible = false;
      flame.renderOrder = 4;
      this.visual.root.add(flame);
      this.flames.push(flame);
    }
    this.flameLight = new THREE.PointLight(0xff7a22, 0, 8, 2);
    this.flameLight.position.set(0, 0.5, rear);
    this.visual.root.add(this.flameLight);
  }

  private updateFlames(): void {
    for (const flame of this.flames) {
      flame.visible = this.boosting;
      const mat = flame.material as THREE.MeshBasicMaterial;
      mat.opacity = this.boosting ? 0.95 : 0;
      const pulse = 0.9 + Math.random() * 0.35;
      flame.scale.set(pulse, pulse * (this.boosting ? 1.45 : 1), pulse);
      mat.color.setHSL(0.06 + Math.random() * 0.05, 1, 0.58);
    }
    if (this.flameLight) this.flameLight.intensity = this.boosting ? 6 : 0;
  }
}

function yawQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}
