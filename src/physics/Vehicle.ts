import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { CarStats } from '../config/cars';
import type { DriveInput } from '../core/Input';
import type { CarVisual } from '../vehicles/CarVisual';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const WHEELS = [0, 1, 2, 3];
const SUSPENSION_LENGTH = 0.3;

export class Vehicle {
  readonly stats: CarStats;
  readonly visual: CarVisual;
  readonly body: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  steer = 0;
  nitro = 1;
  boosting = false;
  sliding = false;
  riderLocked = false;
  fallen = false;
  stunt = 0;
  airborne = false;

  private readonly spawn: Pose;
  private readonly inertia: THREE.Vector3;
  private readonly wheelbase: number;
  /** Pull per kg that keeps the tyres loaded. Higher than real gravity on the Moon so it stays drivable. */
  private readonly load: number;
  private readonly extraLoad: number;
  private readonly from = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private readonly to = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private readonly rot = new THREE.Quaternion();
  private readonly up = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private spin = [0, 0];
  private handbrake = false;
  private lean = 0;

  constructor(world: RAPIER.World, stats: CarStats, visual: CarVisual, spawn: Pose, gravityY = -9.81) {
    this.stats = stats;
    this.visual = visual;
    this.spawn = spawn;
    const gravity = Math.abs(gravityY);
    this.extraLoad = gravity < 4 ? 0.18 : 0;
    this.load = gravity + this.extraLoad;

    const { mass, width, height, length, com, sag } = stats;
    const anchors = visual.wheelAnchors;
    this.wheelbase = anchors[0].z - anchors[2].z;
    const middle = (anchors[0].z + anchors[2].z) / 2;
    this.inertia = new THREE.Vector3(
      (mass * (height ** 2 + length ** 2)) / 12,
      (mass * (width ** 2 + length ** 2)) / 12,
      (mass * (width ** 2 + height ** 2)) / 8,
    );
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawn.x, spawn.y, spawn.z)
        .setRotation(yawQuat(spawn.yaw))
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setAngularDamping(0.6)
        // The mass sits low and is set by hand, so the body shape cannot make the car top-heavy.
        .setAdditionalMassProperties(mass, { x: 0, y: com, z: middle }, this.inertia, { x: 0, y: 0, z: 0, w: 1 }),
    );
    const bike = stats.kind === 'bike';
    const floor = 0.32;
    const roof = Math.max(floor + 0.4, height * 0.8);
    const edge = 0.1;
    world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(width * (bike ? 0.36 : 0.48) - edge, (roof - floor) / 2 - edge, length * 0.48 - edge, edge)
        .setTranslation(0, (roof + floor) / 2, 0)
        .setDensity(0)
        // Slippery bodywork slides along walls and kerbs instead of digging in and rolling over.
        .setFriction(0.1)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0),
      this.body,
    );

    this.controller = world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;
    // Spring rate follows from how far the car should sink at rest; dampers sit close to critical.
    const stiffness = this.load / (4 * sag);
    const critical = Math.sqrt(stiffness);
    for (const i of WHEELS) {
      const a = anchors[i];
      this.controller.addWheel(
        { x: a.x, y: a.y + SUSPENSION_LENGTH - sag, z: a.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        SUSPENSION_LENGTH,
        visual.wheelRadius,
      );
      this.controller.setWheelSuspensionStiffness(i, stiffness);
      this.controller.setWheelSuspensionCompression(i, critical * 0.7);
      this.controller.setWheelSuspensionRelaxation(i, critical * 0.95);
      this.controller.setWheelMaxSuspensionTravel(i, SUSPENSION_LENGTH);
      this.controller.setWheelMaxSuspensionForce(i, mass * this.load * 1.5);
      this.controller.setWheelSideFrictionStiffness(i, 0.8);
    }
    this.readBody();
    this.snap();
  }

  /** Forward speed in m/s. Negative when reversing. */
  speed(): number {
    const v = this.body.linvel();
    return v.x * this.forward.x + v.y * this.forward.y + v.z * this.forward.z;
  }

  position(): THREE.Vector3 {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  yaw(): number {
    return Math.atan2(this.forward.x, this.forward.z);
  }

  /** 1 when level, 0 on its side, -1 on its roof. */
  upright(): number {
    return this.up.y;
  }

  /** One physics step of driving. `grip` is lower on mud and water. */
  drive(input: DriveInput, dt: number, grip = 1, water = 0): void {
    const s = this.stats;
    this.readBody();
    const v = this.speed();
    const contacts = WHEELS.filter((i) => this.controller.wheelIsInContact(i));
    this.airborne = contacts.length < 2;
    this.fallen = false;

    const canBoost = input.nitro && input.throttle > 0 && this.nitro > (this.boosting ? 0 : 0.1);
    this.boosting = canBoost;
    this.nitro = THREE.MathUtils.clamp(this.nitro + dt * (canBoost ? -0.2 : 0.12), 0, 1);

    const wet = THREE.MathUtils.clamp(water, 0, 1.4);
    const boost = canBoost ? (wet > 0.05 ? 1.06 : 1.15) : 1;
    const top = (s.topSpeed / 3.6) * boost * (1 - wet * 0.48);
    const pace = Math.max(0, v) / Math.max(4, top);
    const drag = (v > 3 ? (1 - grip) * 5 : 0) + wet * (7 + Math.abs(v) * 0.45);
    let push = 0;
    let brake = 0;
    const bike = s.kind === 'bike';
    const throttle = input.throttle > 0 ? input.throttle : bike && input.wheelie ? 0.72 : 0;
    const braking = input.brake > 0 || (bike && input.stoppie);
    if (input.reverse && v < 0.8) push = -s.accel * 0.55 * Math.max(0, 1 + v / 8);
    else if (input.reverse) brake = s.brake;
    else if (braking && v > 0.5) brake = s.brake * Math.max(input.brake, bike && input.stoppie ? 0.85 : 0);
    else if (braking) push = -s.accel * 0.45 * Math.max(input.brake, 0.7) * Math.max(0, 1 + v / 10);
    else if (throttle > 0) push = s.accel * (canBoost ? (wet > 0.05 ? 1.15 : 1.5) : 1) * (1 - wet * 0.55) * throttle * Math.max(0, 1 - pace * pace) - drag;
    else brake = Math.abs(v) < 0.6 ? 3 : 0.5 + Math.abs(v) * 0.03 + drag;

    this.handbrake = input.handbrake;
    const tyre = s.grip * grip * (1 - Math.min(0.55, wet * 0.4));
    for (const i of WHEELS) {
      const locked = input.handbrake && i > 1;
      this.controller.setWheelEngineForce(i, locked ? 0 : (push * s.mass) / 4);
      // Rapier takes braking as an impulse per step, so it has to be scaled by the step length.
      this.controller.setWheelBrake(i, ((locked ? s.brake * 0.9 : brake) * s.mass * dt) / 4);
      this.controller.setWheelFrictionSlip(i, locked ? tyre * 0.6 : tyre);
    }

    // Never steer harder than the tyres can hold at this speed.
    const hold = tyre * this.load * (1 + s.downforce * pace * pace) * 0.9;
    const limit = Math.min(s.steer, Math.atan((this.wheelbase * hold) / Math.max(1, v * v)) * 1.15);
    const target = input.steer * limit;
    this.steer += (target - this.steer) * (1 - Math.exp(-dt * (Math.abs(target) > Math.abs(this.steer) ? 6 : 11)));
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);

    if (contacts.length >= 3) {
      const press = -s.mass * (this.extraLoad + s.downforce * this.load * pace * pace) * dt;
      this.body.applyImpulse({ x: this.up.x * press, y: this.up.y * press, z: this.up.z * press }, true);
    }
    this.balance(contacts, dt);

    const av = this.body.angvel();
    const side = this.sideSpeed();
    this.sliding = contacts.length >= 2 && (Math.abs(side) > 3.5 || (input.handbrake && Math.abs(v) > 4));
    // A bike leans until gravity and cornering force line up with the rider.
    const leanTo = s.kind === 'bike' ? THREE.MathUtils.clamp(Math.atan2(v * av.y, Math.max(6, this.load)), -0.9, 0.9) : 0;
    this.lean += (leanTo - this.lean) * (1 - Math.exp(-dt * 7));

    this.rideStunt(input, contacts, v, dt);
    if (this.airborne && this.extraLoad < 1) this.airControl(input, dt);
    this.controller.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
    const roll = (v / this.visual.wheelRadius) * dt;
    this.spin[0] += roll;
    if (!this.handbrake) this.spin[1] += roll;
  }

  /** Call once after every physics step. */
  afterStep(): void {
    this.calm();
    this.from.p.copy(this.to.p);
    this.from.q.copy(this.to.q);
    this.readBody();
    const t = this.body.translation();
    this.to.p.set(t.x, t.y, t.z);
    this.to.q.copy(this.rot);
  }

  /** Draw the car between the last two physics steps, so motion stays smooth at any frame rate. */
  syncVisual(alpha = 1): void {
    const { root, tilt, wheels, steeringWheel, driver } = this.visual;
    root.position.lerpVectors(this.from.p, this.to.p, alpha);
    root.quaternion.slerpQuaternions(this.from.q, this.to.q, alpha);
    tilt.rotation.z = -this.lean;

    const rest = SUSPENSION_LENGTH - this.stats.sag;
    wheels.forEach((w, i) => {
      const first = wheels.length === 2 ? i * 2 : i;
      const length = this.controller.wheelSuspensionLength(first) ?? rest;
      w.spin.position.y = w.restY - (length - rest);
      w.spin.quaternion.copy(w.base).multiply(turn.setFromAxisAngle(X_AXIS, this.spin[first > 1 ? 1 : 0]));
      if (w.steer) w.steer.quaternion.copy(w.steerBase).multiply(turn.setFromAxisAngle(UP, this.steer));
    });
    if (steeringWheel) {
      const angle = (this.steer / this.stats.steer) * 1.9;
      steeringWheel.node.quaternion.copy(steeringWheel.base).multiply(turn.setFromAxisAngle(steeringWheel.axis, angle));
    }
    if (!this.riderLocked) driver?.update(Math.abs(this.speed()), this.lean);
    this.visual.flames.update(this.boosting);
  }

  reset(pose: Pose = this.spawn): void {
    this.body.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
    this.body.setRotation(yawQuat(pose.yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.resetForces(true);
    this.body.resetTorques(true);
    this.steer = 0;
    this.lean = 0;
    this.boosting = false;
    this.readBody();
    this.snap();
  }

  private snap(): void {
    const t = this.body.translation();
    this.to.p.set(t.x, t.y, t.z);
    this.to.q.copy(this.rot);
    this.from.p.copy(this.to.p);
    this.from.q.copy(this.to.q);
  }

  private readBody(): void {
    const r = this.body.rotation();
    this.rot.set(r.x, r.y, r.z, r.w);
    this.up.copy(UP).applyQuaternion(this.rot);
    this.forward.set(0, 0, 1).applyQuaternion(this.rot);
  }

  private sideSpeed(): number {
    const v = this.body.linvel();
    side.set(1, 0, 0).applyQuaternion(this.rot);
    return v.x * side.x + v.y * side.y + v.z * side.z;
  }

  /** Anti-roll: pulls the body level with the road, or with the horizon while in the air. */
  private balance(contacts: number[], dt: number): void {
    const target = level.set(0, 0, 0);
    const grounded = contacts.length >= 2;
    if (grounded) {
      for (const i of contacts) {
        const n = this.controller.wheelContactNormal(i);
        if (n) target.add(work.set(n.x, n.y, n.z));
      }
    }
    if (target.lengthSq() < 0.01 || this.up.y < 0.3) target.copy(UP);
    target.normalize();
    const inverse = turn.copy(this.rot).invert();
    const error = work.crossVectors(this.up, target);
    // On its roof the two directions are opposite and give no turning direction, so roll it over.
    if (this.up.dot(target) < -0.7) error.copy(this.forward);
    error.applyQuaternion(inverse);
    const av = this.body.angvel();
    const spin = side.set(av.x, av.y, av.z).applyQuaternion(inverse);
    const bike = this.stats.kind === 'bike';
    const moonAir = !grounded && this.extraLoad < 1;
    const [rollPull, rollDamp, pitchPull, pitchDamp] = grounded
      ? bike
        ? [140, 22, this.stunt !== 0 ? 2 : 14, 5]
        : [28, 6, 4, 2]
      : moonAir
        ? [4, 2, 3, 1.5]
        : [14, 5, 9, 4];
    const twist = error.set((error.x * pitchPull - spin.x * pitchDamp) * this.inertia.x, 0, (error.z * rollPull - spin.z * rollDamp) * this.inertia.z);
    twist.multiplyScalar(dt).applyQuaternion(this.rot);
    this.body.applyTorqueImpulse(twist, true);
  }

  /** Cap the spin and upward kick a crash can cause. */
  private calm(): void {
    const av = this.body.angvel();
    const r = this.body.rotation();
    const q = turn.set(r.x, r.y, r.z, r.w);
    const spin = work.set(av.x, av.y, av.z).applyQuaternion(level4.copy(q).invert());
    const { x, y, z } = spin;
    spin.set(THREE.MathUtils.clamp(x, -2.5, 2.5), THREE.MathUtils.clamp(y, -3.5, 3.5), THREE.MathUtils.clamp(z, -2.5, 2.5));
    if (spin.x !== x || spin.y !== y || spin.z !== z) this.body.setAngvel(spin.applyQuaternion(q), true);
    const v = this.body.linvel();
    const lift = this.extraLoad < 1 ? 16 : 9;
    if (v.y > lift) this.body.setLinvel({ x: v.x, y: lift, z: v.z }, true);
    if (this.extraLoad < 1 && v.y < -7) this.body.setLinvel({ x: v.x, y: -7, z: v.z }, true);
  }

  private rideStunt(input: DriveInput, contacts: number[], v: number, dt: number): void {
    if (this.stats.kind !== 'bike') {
      this.stunt = 0;
      return;
    }
    const want = input.wheelie && v > 2.2 ? 1 : input.stoppie && v > 3 ? -1 : 0;
    this.stunt += (want - this.stunt) * (1 - Math.exp(-dt * 6));
    if (Math.abs(this.stunt) < 0.08 || contacts.length < 1) return;
    const pitch = this.forward.y;
    const torque = this.stunt * this.stats.mass * (1.8 + Math.abs(input.steer) * 0.4 - pitch * this.stunt * 1.6);
    const axis = side.set(1, 0, 0).applyQuaternion(this.rot);
    this.body.applyTorqueImpulse({ x: axis.x * torque * dt, y: axis.y * torque * dt, z: axis.z * torque * dt }, true);
    const lost = Math.abs(pitch) > 0.95 || (Math.abs(this.stunt) > 0.55 && v < 2.2);
    if (lost) this.fallen = true;
  }

  private airControl(input: DriveInput, dt: number): void {
    const yaw = input.steer * 0.55 * dt;
    const pitch = (input.throttle - input.brake) * 0.35 * dt;
    const av = this.body.angvel();
    this.body.setAngvel({ x: av.x + pitch, y: av.y + yaw, z: av.z }, true);
  }
}

// Scratch objects, reused every step to avoid garbage.
const turn = new THREE.Quaternion();
const level4 = new THREE.Quaternion();
const work = new THREE.Vector3();
const level = new THREE.Vector3();
const side = new THREE.Vector3();

function yawQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}
