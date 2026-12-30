import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export type AvatarId = 'male' | 'female';

export interface Seat {
  /** Hips position in the vehicle. */
  hips: THREE.Vector3;
  hands: [THREE.Vector3, THREE.Vector3];
  feet: [THREE.Vector3, THREE.Vector3];
  scale: number;
  lean: number;
}

const wheel = new THREE.Vector3();
const grip = new THREE.Vector3();

export class Driver {
  readonly root = new THREE.Group();
  private readonly head: THREE.Object3D;
  private readonly arms: { upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D }[];
  private readonly legs: { upper: THREE.Object3D; lower: THREE.Object3D; ankle: THREE.Object3D; foot: THREE.Object3D }[];
  private seat: Seat | null = null;
  private wheel: THREE.Object3D | null = null;
  private grips: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];

  constructor(source: THREE.Object3D, avatar: AvatarId) {
    const model = cloneSkinned(source);
    const clip = source.animations.find((item) => /Sitting$/i.test(item.name));
    if (clip) {
      const mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(clip).play();
      mixer.update(0.4);
    }
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = mats.map((mat) => {
        const copy = (mat as THREE.MeshStandardMaterial).clone();
        if (copy.name === 'Shirt') copy.color.set(avatar === 'female' ? 0xd46a8c : 0x2f5f9a);
        if (copy.name === 'Pants') copy.color.set(avatar === 'female' ? 0x3a3148 : 0x243044);
        copy.roughness = 0.72;
        return copy;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });
    this.root.add(model);
    const bone = (name: string) => {
      const found = model.getObjectByName(name);
      if (!found) throw new Error(`Avatar bone ${name} missing`);
      return found;
    };
    this.head = bone('Head');
    this.arms = (['L', 'R'] as const).map((side) => ({
      upper: bone(`UpperArm${side}`),
      lower: bone(`LowerArm${side}`),
      hand: bone(`Palm${side}`),
    }));
    // This rig keeps each foot beside the leg, not under the shin, so the ankle is the shin tip.
    this.legs = (['L', 'R'] as const).map((side) => ({
      upper: bone(`UpperLeg${side}`),
      lower: bone(`LowerLeg${side}`),
      ankle: bone(`LowerLeg${side}_end`),
      foot: bone(`Foot${side}`),
    }));
  }

  sit(seat: Seat, wheelNode: THREE.Object3D | null): void {
    this.seat = seat;
    this.wheel = wheelNode;
    this.place(seat);
    this.update();
    if (wheelNode) {
      wheelNode.updateWorldMatrix(true, false);
      this.grips = seat.hands.map((hand) => wheelNode.worldToLocal(this.toWorld(hand))) as [THREE.Vector3, THREE.Vector3];
    } else {
      this.grips = seat.hands;
    }
  }

  setHeadVisible(visible: boolean): void {
    this.head.visible = visible;
  }

  resit(): void {
    if (this.seat) this.sit(this.seat, this.wheel);
  }

  update(speed = 8, lean = 0): void {
    if (!this.seat) return;
    this.root.rotation.z = THREE.MathUtils.clamp(-lean * 0.55, -0.45, 0.45);
    this.root.updateWorldMatrix(true, true);
    const stopped = speed < 1.3;
    this.legs.forEach((leg, i) => {
      const foot = this.seat!.feet[i];
      const target = this.toWorld(
        stopped ? new THREE.Vector3(Math.sign(foot.x || 1) * 0.28, 0.06, foot.z - 0.08) : foot,
      );
      reach(leg.upper, leg.lower, leg.ankle, target, 1);
      place(leg.foot, target);
    });
    this.arms.forEach((arm, i) => {
      const target = this.wheel ? this.wheel.localToWorld(wheel.copy(this.grips[i])) : this.toWorld(grip.copy(this.grips[i]));
      reach(arm.upper, arm.lower, arm.hand, target, -1);
    });
  }

  /** Seat points are stored in the vehicle, not in the rider's own scaled space. */
  private toWorld(local: THREE.Vector3): THREE.Vector3 {
    return this.root.parent!.localToWorld(local.clone());
  }

  private place(seat: Seat): void {
    this.root.scale.setScalar(seat.scale);
    this.root.rotation.set(seat.lean, 0, 0);
    this.root.position.set(0, 0, 0);
    this.alignHips(seat.hips);
    const roof = seat.lean > 0.2 ? 1.7 : seat.scale < 0.65 ? 1.02 : 1.52;
    const head = this.headWorld();
    if (head.y <= roof) return;
    const span = Math.max(0.2, head.y - seat.hips.y);
    this.root.scale.multiplyScalar(THREE.MathUtils.clamp((roof - seat.hips.y) / span, 0.7, 1));
    this.alignHips(seat.hips);
  }

  private alignHips(hipsTarget: THREE.Vector3): void {
    this.root.updateWorldMatrix(true, true);
    const hips = this.root.getObjectByName('Hips')!.getWorldPosition(new THREE.Vector3());
    this.root.parent!.worldToLocal(hips);
    this.root.position.copy(hipsTarget).sub(hips);
    this.root.updateWorldMatrix(true, true);
  }

  private headWorld(): THREE.Vector3 {
    const head = this.head.getWorldPosition(new THREE.Vector3());
    this.root.parent!.worldToLocal(head);
    return head;
  }
}

function place(bone: THREE.Object3D, target: THREE.Vector3): void {
  bone.parent!.updateWorldMatrix(true, false);
  bone.position.copy(bone.parent!.worldToLocal(target.clone()));
  bone.updateWorldMatrix(false, true);
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const pole = new THREE.Vector3();
const axis = new THREE.Vector3();
const quat = new THREE.Quaternion();
const parentQ = new THREE.Quaternion();

/** Two-bone reach. `bend` is +1 when the joint folds backward, like a knee, and -1 like an elbow. */
function reach(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, bend: number): void {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(a);
  lower.getWorldPosition(b);
  end.getWorldPosition(c);
  const len1 = a.distanceTo(b);
  const len2 = b.distanceTo(c);
  const toTarget = target.clone().sub(a);
  const dist = THREE.MathUtils.clamp(toTarget.length(), 0.04, len1 + len2 - 0.01);
  toTarget.normalize();
  const along = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const height = Math.sqrt(Math.max(0, len1 * len1 - along * along));
  pole.set(0, bend, 0).addScaledVector(toTarget, -bend * toTarget.y);
  if (pole.lengthSq() < 1e-4) pole.set(bend, 0, 0);
  pole.normalize();
  const joint = a.clone().addScaledVector(toTarget, along).addScaledVector(pole, height);
  aim(upper, lower, joint);
  lower.updateWorldMatrix(true, true);
  aim(lower, end, target);
}

function aim(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3): void {
  bone.getWorldPosition(a);
  child.getWorldPosition(b);
  axis.copy(b).sub(a).normalize();
  c.copy(target).sub(a).normalize();
  if (axis.lengthSq() < 0.5 || c.lengthSq() < 0.5) return;
  quat.setFromUnitVectors(axis, c);
  bone.getWorldQuaternion(parentQ);
  parentQ.premultiply(quat);
  bone.parent!.getWorldQuaternion(quat);
  bone.quaternion.copy(quat.invert().multiply(parentQ));
  bone.updateWorldMatrix(false, true);
}
