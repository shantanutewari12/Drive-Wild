const BASE = import.meta.env.BASE_URL;

export async function registerServiceWorker(onProgress: (p: number, text: string) => void): Promise<void> {
  if (!('serviceWorker' in navigator)) {
    onProgress(1, 'Offline cache not supported in this browser');
    return;
  }
  onProgress(0.2, 'Registering offline cache…');
  const reg = await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE });
  await navigator.serviceWorker.ready;
  watchForUpdate(reg);
  onProgress(0.45, 'Downloading game files…');

  const urls = new Set<string>([BASE, `${BASE}index.html`, `${BASE}manifest.webmanifest`, `${BASE}favicon.svg`, `${BASE}sw.js`]);
  const { JUNGLE_ASSETS } = await import('../assets/AssetLibrary');
  for (const asset of JUNGLE_ASSETS) urls.add(asset);
  document.querySelectorAll('script[src], link[href], img[src]').forEach((el) => {
    const src = (el as HTMLScriptElement).src || (el as HTMLLinkElement).href || (el as HTMLImageElement).src;
    if (src && src.startsWith(location.origin)) urls.add(src);
  });
  performance.getEntriesByType('resource').forEach((entry) => {
    if (entry.name.startsWith(location.origin)) urls.add(entry.name);
  });

  const list = [...urls];
  let done = 0;
  for (const url of list) {
    try {
      await fetch(url);
    } catch {
      /* continue */
    }
    done++;
    onProgress(0.45 + (done / list.length) * 0.5, `Caching ${done}/${list.length}`);
  }
  reg.active?.postMessage({ type: 'CACHE_URLS', urls: list });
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
