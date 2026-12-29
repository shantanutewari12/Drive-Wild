import type { Input } from '../core/Input';

export function bindTouchControls(root: HTMLElement, input: Input): void {
  const touch = root.querySelector('#touch') as HTMLElement;
  const mobile = matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
  touch.classList.toggle('hidden', !mobile);

  const set = (act: string, on: boolean) => {
    if (act === 'left') input.touch.steer = on ? 1 : input.touch.steer === 1 ? 0 : input.touch.steer;
    if (act === 'right') input.touch.steer = on ? -1 : input.touch.steer === -1 ? 0 : input.touch.steer;
    if (act === 'gas') input.touch.throttle = on ? 1 : 0;
    if (act === 'brake') input.touch.brake = on ? 1 : 0;
    if (act === 'hand') input.touch.handbrake = on;
    if (act === 'nitro') input.touch.nitro = on;
  };

  touch.querySelectorAll('button').forEach((btn) => {
    const act = (btn as HTMLElement).dataset.act!;
    const start = (e: Event) => {
      e.preventDefault();
      set(act, true);
    };
    const end = (e: Event) => {
      e.preventDefault();
      set(act, false);
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointerleave', end);
    btn.addEventListener('pointercancel', end);
  });

  const rotate = root.querySelector('#rotate')!;
  const updateRotate = () => {
    const portrait = window.innerHeight > window.innerWidth;
    rotate.classList.toggle('hidden', !(mobile && portrait));
  };
  window.addEventListener('resize', updateRotate);
  updateRotate();
}
