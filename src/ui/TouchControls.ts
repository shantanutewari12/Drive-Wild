import type { Input } from '../core/Input';

export function viewportSize(): { w: number; h: number } {
  const view = window.visualViewport;
  return {
    w: Math.max(1, Math.round(view?.width ?? window.innerWidth)),
    h: Math.max(1, Math.round(view?.height ?? window.innerHeight)),
  };
}

export function isTouchPlay(): boolean {
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || viewportSize().w < 900;
}

export function bindTouchControls(root: HTMLElement, input: Input, actions: { reset: () => void; camera: () => void }): void {
  const touch = root.querySelector('#touch') as HTMLElement;

  const set = (act: string, on: boolean) => {
    if (act === 'left') input.touch.steer = on ? 1 : input.touch.steer === 1 ? 0 : input.touch.steer;
    if (act === 'right') input.touch.steer = on ? -1 : input.touch.steer === -1 ? 0 : input.touch.steer;
    if (act === 'gas') input.touch.throttle = on ? 1 : 0;
    if (act === 'brake') input.touch.brake = on ? 1 : 0;
    if (act === 'hand') input.touch.handbrake = on;
    if (act === 'nitro') input.touch.nitro = on;
    if (act === 'wheelie') input.touch.wheelie = on;
    if (act === 'stoppie') input.touch.stoppie = on;
    if (act === 'horn') input.touch.horn = on;
  };

  const held = new Map<number, HTMLButtonElement>();
  const stunts = root.querySelector('#stunts') as HTMLElement;

  const press = (btn: HTMLButtonElement, id: number) => {
    held.set(id, btn);
    btn.classList.add('held');
    const act = btn.dataset.act;
    if (act === 'camera') actions.camera();
    else if (btn.id === 'btn-reset') actions.reset();
    else if (act) set(act, true);
  };
  const release = (id: number) => {
    const btn = held.get(id);
    if (!btn) return;
    held.delete(id);
    if (![...held.values()].includes(btn)) {
      btn.classList.remove('held');
      if (btn.dataset.act && btn.dataset.act !== 'camera') set(btn.dataset.act, false);
    }
  };

  const bindPad = (pad: HTMLElement) => pad.addEventListener('pointerdown', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    e.preventDefault();
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* some synthetic events cannot capture */
    }
    press(btn, e.pointerId);
  });
  bindPad(touch);
  bindPad(stunts);
  const end = (e: PointerEvent) => release(e.pointerId);
  touch.addEventListener('pointerup', end);
  touch.addEventListener('pointercancel', end);
  stunts.addEventListener('pointerup', end);
  stunts.addEventListener('pointercancel', end);

  const block = (e: Event) => e.preventDefault();
  document.addEventListener('gesturestart', block);
  document.addEventListener('gesturechange', block);
  document.addEventListener('dblclick', block);
  document.addEventListener(
    'touchmove',
    (e) => {
      if (document.body.classList.contains('is-playing')) e.preventDefault();
    },
    { passive: false },
  );

  const updateLayout = () => {
    const { w, h } = viewportSize();
    document.body.classList.toggle('is-touch', isTouchPlay());
    document.body.classList.toggle('is-portrait', h > w);
    document.body.classList.toggle('is-landscape', h <= w);
    touch.classList.toggle('hidden', !isTouchPlay());
  };

  window.addEventListener('resize', updateLayout);
  window.addEventListener('orientationchange', () => {
    updateLayout();
    window.setTimeout(updateLayout, 250);
  });
  window.visualViewport?.addEventListener('resize', updateLayout);
  updateLayout();
}
