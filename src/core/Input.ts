import { KEYS } from '../config/controls';

export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  wheelie: boolean;
  stoppie: boolean;
  horn: boolean;
  reverse: boolean;
}

export class Input {
  keys = new Set<string>();
  touch: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, wheelie: false, stoppie: false, horn: false, reverse: false };
  tiltSteer = 0;
  useTilt = false;
  cameraPressed = false;
  pausePressed = false;
  resetPressed = false;
  private cameraLatch = false;
  private pauseLatch = false;
  private resetLatch = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ControlLeft', 'ControlRight'].includes(e.code)) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('deviceorientation', (e) => {
      if (!this.useTilt || e.gamma == null) return;
      this.tiltSteer = Math.max(-1, Math.min(1, e.gamma / 28));
    });
  }

  private down(codes: readonly string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  sample(): DriveInput {
    const kbThrottle = this.down(KEYS.throttle) ? 1 : 0;
    const kbBrake = this.down(KEYS.brake) ? 1 : 0;
    let kbSteer = 0;
    if (this.down(KEYS.left)) kbSteer += 1;
    if (this.down(KEYS.right)) kbSteer -= 1;
    const kbHand = this.down(KEYS.handbrake);

    const cam = this.down(KEYS.camera);
    this.cameraPressed = cam && !this.cameraLatch;
    this.cameraLatch = cam;

    const pause = this.down(KEYS.pause);
    this.pausePressed = pause && !this.pauseLatch;
    this.pauseLatch = pause;

    const reset = this.down(KEYS.reset);
    this.resetPressed = reset && !this.resetLatch;
    this.resetLatch = reset;

    const buttonSteer = this.touch.steer !== 0;
    const steerTouch = buttonSteer || !this.useTilt ? this.touch.steer : this.tiltSteer;
    return {
      throttle: Math.max(kbThrottle, this.touch.throttle),
      brake: Math.max(kbBrake, this.touch.brake),
      steer: kbSteer !== 0 ? kbSteer : steerTouch,
      handbrake: kbHand || this.touch.handbrake,
      nitro: this.down(KEYS.nitro) || this.touch.nitro,
      wheelie: this.down(KEYS.wheelie) || this.touch.wheelie,
      stoppie: this.down(KEYS.stoppie) || this.touch.stoppie,
      horn: this.down(KEYS.horn) || this.touch.horn,
      reverse: this.touch.reverse,
    };
  }
}
