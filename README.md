# Drive Wild

Realistic 3D SUV racing game for desktop and mobile browsers.

## Setup

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Production

```bash
npm run build
npm run preview
```

## Defaults chosen during development

These are recorded here so later changes stay easy to find.

- Car names live in `src/config/branding.ts`. Official logos are not used.
- Cars and maps are original procedural low-poly meshes, not third-party models.
- Textures are generated at runtime (canvas PBR-style maps).
- Sounds are generated with the Web Audio API.
- Quality starts on Auto and can be overridden in the menu.
- Best laps and garage choices are stored in `localStorage`.

## Controls

- Desktop: WASD or arrows, Space handbrake, C camera, R reset, Esc pause
- Mobile: on-screen steer, gas, brake, handbrake; optional tilt steering
