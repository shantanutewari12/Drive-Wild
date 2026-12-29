# Drive Wild

3D SUV racing game for desktop and mobile browsers.

Repository: https://github.com/shantanutewari12/Drive-Wild.git

## Setup

```bash
npm install
npm run dev
```

Open the URL Vite prints, usually `http://localhost:5173`.

## Production build

```bash
npm run build
npm run preview
```

Preview is usually `http://localhost:4173`. The service worker needs `localhost` or HTTPS.

## Deploy

1. Run `npm run build`.
2. Upload the contents of `dist/` to any static host (GitHub Pages, Netlify, Cloudflare Pages, nginx, etc.).
3. Serve the site over HTTPS. Service workers do not run on plain HTTP except localhost.
4. If the host uses a subpath, set `base` in `vite.config.ts` to that path and rebuild.
5. After the first online visit, reload once so the service worker can control the page. Later visits work offline.

GitHub Pages example:

```bash
npm run build
# publish the dist folder
```

## Controls

Desktop:

- WASD or arrow keys: drive
- Space: handbrake
- C: switch camera
- R: reset car
- Esc or P: pause

Mobile:

- On-screen steer, gas, brake, and handbrake
- Optional tilt steering in the menu
- Landscape is recommended; a rotate prompt appears in portrait

## Modes and maps

- Free Drive, Race vs AI, Time Trial
- Maps: Test Track, Jungle, City, Village, Moon
- Garage: five SUVs and paint colours
- Best time-trial laps are stored in `localStorage`

## Defaults chosen during development

- Car display names live in `src/config/branding.ts`. Official logos are not used.
- Jungle and the Thar Roxx stand-in use local CC0 models, HDRI, and PBR textures listed in `ASSETS.md`.
- Other maps still use the earlier procedural layout.
- Sounds are generated with the Web Audio API, so there are no audio files to download.
- Quality starts on Auto (`src/config/quality.ts`) and can be overridden in the menu.
- Race length is 3 laps.
- Three AI opponents spawn in Race mode.
- Touch controls appear on coarse pointers or viewports under 900px wide.
- The first download is the JS/CSS bundle plus Rapier WASM inlined by `@dimforge/rapier3d-compat`.

## Offline PWA

On first load the game shows a progress bar, caches same-origin files, then shows **Ready to play offline**. There are no runtime CDN calls.

## Test checklist

1. `npm install && npm run dev`
2. Start Free Drive on Jungle with the Thar Roxx and drive with WASD.
3. Confirm the car, hills, trees, rain, fog, and wet-road reflections are visible.
4. Start Race vs AI and confirm lap, position, and timer.
5. Start Time Trial, finish a lap, reload, and confirm the best lap remains.
6. `npm run build && npm run preview`, wait for **Ready to play offline**, then reload with the network disabled.
7. On a phone, use the touch buttons in landscape.
