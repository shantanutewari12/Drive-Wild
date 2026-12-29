import * as THREE from 'three';

export class RaceState {
  checkpoints: THREE.Vector3[];
  lapsNeeded: number;
  nextCp = 0;
  lap = 1;
  lapStart = 0;
  raceStart = 0;
  lastLap = 0;
  bestLap = 0;
  finished = false;
  radius = 10;

  constructor(checkpoints: THREE.Vector3[], lapsNeeded: number) {
    this.checkpoints = checkpoints;
    this.lapsNeeded = lapsNeeded;
  }

  start(now: number): void {
    this.raceStart = now;
    this.lapStart = now;
    this.nextCp = 0;
    this.lap = 1;
    this.finished = false;
    this.lastLap = 0;
  }

  update(pos: THREE.Vector3, now: number): void {
    if (this.finished || this.checkpoints.length === 0) return;
    const cp = this.checkpoints[this.nextCp];
    if (pos.distanceTo(cp) > this.radius) return;
    this.nextCp++;
    if (this.nextCp >= this.checkpoints.length) {
      this.nextCp = 0;
      this.lastLap = (now - this.lapStart) / 1000;
      if (this.bestLap === 0 || this.lastLap < this.bestLap) this.bestLap = this.lastLap;
      this.lapStart = now;
      if (this.lap >= this.lapsNeeded) this.finished = true;
      else this.lap++;
    }
  }

  progress(pos: THREE.Vector3): number {
    return (this.lap - 1) * this.checkpoints.length + this.nextCp + 1 / (1 + pos.distanceTo(this.checkpoints[this.nextCp] ?? pos));
  }

  elapsed(now: number): number {
    return (now - this.raceStart) / 1000;
  }
}

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
