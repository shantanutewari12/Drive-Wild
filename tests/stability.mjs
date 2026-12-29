// Drives every vehicle through rough handling without a browser and fails if one flips or falls.
// Run with: npm run test:stability
import { createServer } from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
await RAPIER.init();
const { Vehicle } = await server.ssrLoadModule('/src/physics/Vehicle.ts');
const { PhysicsWorld, STEP } = await server.ssrLoadModule('/src/physics/PhysicsWorld.ts');
const { CARS } = await server.ssrLoadModule('/src/config/cars.ts');

const RADIUS = { tharRoxx: 0.4, bolero: 0.39, raftaar: 0.36, vajra: 0.35, agni: 0.35, tarang: 0.35, gulabo: 0.31, shikra: 0.32 };
const stand = (s) => {
  const r = RADIUS[s.id];
  const half = s.kind === 'bike' ? 0.2 : s.width * 0.43;
  const base = s.kind === 'bike' ? 0.7 : s.length * 0.31;
  return { wheelAnchors: [[half, base], [-half, base], [half, -base], [-half, -base]].map(([x, z]) => ({ x, y: r, z })), wheelRadius: r };
};

const TESTS = {
  'full throttle, hard left': [9, (t) => ({ throttle: 1, steer: t > 2 ? 1 : 0 })],
  'fast slalom': [12, (t) => ({ throttle: 1, steer: t > 4 ? Math.sign(Math.sin(t * 3)) : 0 })],
  'brake from top speed': [14, (t) => (t < 9 ? { throttle: 1 } : { brake: 1 })],
  'brake while turning': [10, (t) => (t < 6 ? { throttle: 1 } : { brake: 1, steer: 1 })],
  'handbrake turn': [9, (t) => (t < 5 ? { throttle: 1 } : { handbrake: true, steer: 1 })],
  'nitro slalom': [10, (t) => ({ throttle: 1, nitro: true, steer: t > 3 ? Math.sign(Math.sin(t * 2.5)) : 0 })],
  '15 cm kerb': [8, () => ({ throttle: 1 }), (p) => p.addBox(0, 0.075, 70, 10, 0.075, 0.5)],
  'bump under one side': [8, () => ({ throttle: 1 }), (p) => p.addBox(1.2, 0.1, 70, 0.9, 0.1, 0.6)],
  '10 degree ramp jump': [9, () => ({ throttle: 1 }), (p) => p.addBox(0, 0.2, 60, 5, 0.25, 6, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.18))],
  'clip a wall corner': [8, () => ({ throttle: 1 }), (p) => p.addBox(2.3, 1, 70, 1.6, 1, 1.6)],
  'glance along a wall': [8, (t) => ({ throttle: 1, steer: t > 2 ? 0.4 : 0 }), (p) => p.addBox(7, 2, 200, 1, 2, 220)],
  'head-on into a wall': [9, () => ({ throttle: 1 }), (p) => p.addBox(0, 3, 90, 20, 3, 2)],
};

let failed = 0;
for (const [gravity, place] of [[-9.81, 'Earth'], [-1.62, 'Moon']]) {
  for (const s of Object.values(CARS)) {
    const notes = [];
    let top = 0;
    let worst = 1;
    for (const [name, [seconds, input, setup]] of Object.entries(TESTS)) {
      const p = new PhysicsWorld(gravity);
      p.addGround(3000);
      setup?.(p);
      const car = new Vehicle(p.world, s, stand(s), { x: 0, y: 0.1, z: 0, yaw: 0 }, gravity);
      let low = 1;
      let deep = 0;
      for (let i = 0; i < seconds / STEP; i++) {
        car.drive({ throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, ...input(i * STEP) }, STEP);
        p.step();
        car.afterStep();
        low = Math.min(low, car.upright());
        deep = Math.min(deep, car.position().y);
        if (!input(i * STEP).nitro) top = Math.max(top, car.speed() * 3.6);
      }
      worst = Math.min(worst, low);
      const end = car.upright();
      if (low < 0.6 || end < 0.95 || deep < -0.4) notes.push(`${name}: lowest upright ${low.toFixed(2)}, end ${end.toFixed(2)}, depth ${deep.toFixed(2)}`);
      p.world.free();
    }
    failed += notes.length;
    console.log(`${place.padEnd(5)} ${s.id.padEnd(9)} top ${top.toFixed(0).padStart(3)} km/h  most tilt ${((Math.acos(Math.min(1, worst)) * 180) / Math.PI).toFixed(0).padStart(2)} deg  ${notes.length ? 'FAIL\n   ' + notes.join('\n   ') : 'ok'}`);
  }
}
await server.close();
console.log(failed ? `${failed} problems` : 'All vehicles stayed on their wheels.');
process.exit(failed ? 1 : 0);
