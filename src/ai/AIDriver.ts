import * as THREE from 'three';
import type { DriveInput } from '../core/Input';
import type { Vehicle } from '../physics/Vehicle';

export class AIDriver {
  vehicle: Vehicle;
  line: THREE.Vector3[];
  target = 0;
  skill: number;

  constructor(vehicle: Vehicle, line: THREE.Vector3[], skill = 0.85) {
    this.vehicle = vehicle;
    this.line = line;
    this.skill = skill;
  }

  think(): DriveInput {
    const pos = this.vehicle.position();
    let best = this.target;
    let bestD = Infinity;
    for (let i = 0; i < this.line.length; i++) {
      const idx = (this.target + i) % this.line.length;
      const d = pos.distanceTo(this.line[idx]);
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
      if (i > 6) break;
    }
    this.target = best;
    const look = this.line[(this.target + 3) % this.line.length];
    const yaw = this.vehicle.yaw();
    let diff = Math.atan2(look.x - pos.x, look.z - pos.z) - yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = THREE.MathUtils.clamp(diff * 1.6, -1, 1);
    const speed = Math.abs(this.vehicle.speed());
    const top = (this.vehicle.stats.topSpeed / 3.6) * this.skill;
    const corner = Math.abs(steer) > 0.4;
    return {
      throttle: corner && speed > top * 0.55 ? 0.2 : 0.92,
      brake: corner && speed > top * 0.62 ? 0.55 : 0,
      steer,
      handbrake: false,
      nitro: false,
      wheelie: false,
      stoppie: false,
      reverse: false,
      horn: false,
    };
  }
}
