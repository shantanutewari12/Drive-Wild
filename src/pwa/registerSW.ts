const BASE = import.meta.env.BASE_URL;

export async function registerServiceWorker(onProgress: (p: number, text: string) => void): Promise<void> {
  if (!('serviceWorker' in navigator)) {
    onProgress(1, 'Offline cache not supported in this browser');
    return;
  }
  onProgress(0.4, 'Registering offline cache…');
  const reg = await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE });
  watchForUpdate(reg);
  onProgress(1, 'Ready to play offline');
}

function watchForUpdate(reg: ServiceWorkerRegistration): void {
  const show = () => {
    const button = document.querySelector<HTMLButtonElement>('#btn-update');
    if (button) button.classList.remove('hidden');
  };
  if (reg.waiting) show();
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) show();
    });
  });
  document.querySelector('#btn-update')?.addEventListener('click', () => {
    const waiting = reg.waiting;
    if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    if (!waiting) location.reload();
  });
  setInterval(() => void reg.update(), 60_000);
}
