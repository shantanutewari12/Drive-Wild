import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { BRANDING, type CarId } from '../config/branding';
import { CARS, PAINTS } from '../config/cars';
import { MAPS, type MapId } from '../config/maps';
import { detectQuality, QUALITY, type QualityLevel } from '../config/quality';
import { Input } from './Input';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { Vehicle } from '../physics/Vehicle';
import { createCarMesh } from '../vehicles/CarFactory';
import { createGltfCar } from '../vehicles/GltfCar';
import { assets } from '../assets/AssetLibrary';
import { MAP_BUILDERS } from '../maps';
import { buildTestTrack } from '../maps/testTrack';
import type { BuiltMap } from '../maps/types';
import { HUD } from '../ui/HUD';
import { AudioEngine } from '../audio/AudioEngine';
import { loadSave, saveBestLap, writeSave, type SaveData } from '../storage/SaveData';
import { PostFX } from '../render/PostFX';
import { Weather } from '../render/Weather';
import { addPlanarReflection } from '../render/Reflections';
import { AIDriver } from '../ai/AIDriver';
import { formatTime, RaceState } from '../modes/RaceState';
import { registerServiceWorker } from '../pwa/registerSW';
import { bindTouchControls } from '../ui/TouchControls';
import { Splashes } from '../fx/Splashes';

type Mode = 'free' | 'race' | 'trial';
type CamMode = 0 | 1 | 2;

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private input = new Input();
  private hud: HUD;
  private audio = new AudioEngine();
  private save: SaveData;
  private physics: PhysicsWorld | null = null;
  private vehicle: Vehicle | null = null;
  private map: BuiltMap | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private running = false;
  private paused = false;
  private mode: Mode = 'free';
  private mapId: MapId = 'test';
  private camMode: CamMode = 0;
  private qualityLevel: QualityLevel = 'medium';
  private clock = new THREE.Clock();
  private acc = 0;
  private readonly step = 1 / 60;
  private post: PostFX | null = null;
  private weather: Weather;
  private time = 0;
  private ai: AIDriver[] = [];
  private race: RaceState | null = null;
  private aiRace: RaceState[] = [];
  private stuckTime = 0;
  private resetQueued = false;
  private splashes = new Splashes();

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.hud = new HUD(ui);
    this.save = loadSave();
    this.qualityLevel = this.save.quality === 'auto' ? detectQuality() : this.save.quality;
    const q = QUALITY[this.qualityLevel];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: q.antialias,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 1100);
    this.weather = new Weather(q);
    this.bindUi();
    this.fillGarage();
    bindTouchControls(ui, this.input);
    window.addEventListener('resize', () => this.onResize());
  }

  async boot(): Promise<void> {
    this.hud.setLoading(0.1, 'Starting physics…');
    await RAPIER.init();
    this.hud.setLoading(0.2, 'Loading jungle assets…');
    await assets.load(this.renderer, (p, text) => this.hud.setLoading(0.2 + p * 0.45, text));
    await registerServiceWorker((p, text) => this.hud.setLoading(0.65 + p * 0.3, text));
    this.hud.setLoading(1, 'Ready to play offline');
    await new Promise((r) => setTimeout(r, 700));
    this.hud.hideLoader();
    this.hud.showMenu(true);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private bindUi(): void {
    const ui = this.hud.root;
    ui.querySelector('#btn-start')!.addEventListener('click', () => this.startFromMenu());
    ui.querySelector('#btn-pause')!.addEventListener('click', () => this.setPaused(true));
    ui.querySelector('#btn-exit')!.addEventListener('click', () => this.toMenu());
    ui.querySelector('#btn-resume')!.addEventListener('click', () => this.setPaused(false));
    ui.querySelector('#btn-menu')!.addEventListener('click', () => this.toMenu());
    ui.querySelector('#btn-cam')!.addEventListener('click', () => {
      this.camMode = ((this.camMode + 1) % 3) as CamMode;
    });
    ui.querySelector('#btn-reset')!.addEventListener('click', () => {
      this.resetQueued = true;
    });
    const quality = ui.querySelector('#quality') as HTMLSelectElement;
    quality.value = this.save.quality;
    quality.addEventListener('change', () => {
      this.save.quality = quality.value as SaveData['quality'];
      writeSave(this.save);
    });
    const tilt = ui.querySelector('#tilt') as HTMLInputElement;
    tilt.checked = this.save.tilt;
    tilt.addEventListener('change', () => {
      this.save.tilt = tilt.checked;
      this.input.useTilt = tilt.checked;
      writeSave(this.save);
    });
    this.input.useTilt = this.save.tilt;
  }

  private fillGarage(): void {
    const garage = this.hud.root.querySelector('#garage')!;
    const cars = Object.values(CARS)
      .map((c) => `<button type="button" data-car="${c.id}" class="${c.id === this.save.carId ? 'active' : ''}">${BRANDING.cars[c.id].name}</button>`)
      .join('');
    const paints = PAINTS.map(
      (p) =>
        `<button type="button" data-paint="${p.id}" title="${p.name}" class="${p.id === this.save.paintId ? 'active' : ''}" style="background:#${p.color.toString(16).padStart(6, '0')}"></button>`,
    ).join('');
    garage.innerHTML = `<div class="car-row">${cars}</div><div class="paint-row">${paints}</div>`;
    garage.querySelectorAll('[data-car]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.carId = (btn as HTMLElement).dataset.car as CarId;
        writeSave(this.save);
        this.fillGarage();
      });
    });
    garage.querySelectorAll('[data-paint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.paintId = (btn as HTMLElement).dataset.paint!;
        writeSave(this.save);
        this.fillGarage();
      });
    });
  }

  private async startFromMenu(): Promise<void> {
    this.audio.play();
    await this.audio.unlock();
    const mode = (this.hud.root.querySelector('#mode') as HTMLSelectElement).value as Mode;
    const mapId = (this.hud.root.querySelector('#map') as HTMLSelectElement).value as MapId;
    this.input.keys.clear();
    this.mode = mode;
    this.mapId = mapId;
    this.qualityLevel = this.save.quality === 'auto' ? detectQuality() : this.save.quality;
    this.stuckTime = 0;
    this.camMode = 0;
    this.buildWorld();
    this.hud.showMenu(false);
    this.hud.showHud(true);
    this.hud.showReset(false);
    this.running = true;
    this.paused = false;
    this.clock.start();
  }

  private buildWorld(): void {
    this.clearWorld();
    const cfg = MAPS[this.mapId];
    const q = QUALITY[this.qualityLevel];
    this.physics = new PhysicsWorld(cfg.gravity);
    this.scene.fog = cfg.fog ? new THREE.FogExp2(cfg.fogColor, this.mapId === 'jungle' ? 0.007 : cfg.fogDensity) : null;
    if (this.mapId === 'jungle' && assets.hdri) {
      this.applyHdri(assets.hdri);
    } else {
      this.scene.background = new THREE.Color(cfg.sky);
      this.scene.environment = null;
    }

    this.hemi = new THREE.HemisphereLight(0xb7c9a4, 0x2a2418, this.mapId === 'jungle' ? 0.22 : cfg.ambient);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(cfg.sunColor, this.mapId === 'jungle' ? 2.8 : cfg.sunIntensity);
    this.sun.position.set(40, 60, 20);
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      this.sun.shadow.camera.left = -42;
      this.sun.shadow.camera.right = 42;
      this.sun.shadow.camera.top = 42;
      this.sun.shadow.camera.bottom = -42;
      this.sun.shadow.camera.near = 2;
      this.sun.shadow.camera.far = 140;
      this.sun.shadow.bias = -0.00025;
      this.sun.shadow.normalBias = 0.03;
      this.sun.shadow.radius = 3;
    }
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const builder = MAP_BUILDERS[this.mapId] ?? buildTestTrack;
    this.map = builder(this.scene, this.physics, cfg, q);
    this.scene.add(this.map.group);
    this.scene.add(this.splashes.points);
    if (this.mapId !== 'jungle' && this.map.wetRoadMeshes[0]) {
      addPlanarReflection(this.map.group, 18, 10, this.map.spawn.x, 0.07, this.map.spawn.z, q, 0x778888);
    }
    this.weather.attach(this.scene, cfg.rain);
    this.post?.dispose();
    this.post = new PostFX(this.renderer, this.scene, this.camera, q);
    this.post.applyMap(cfg, cfg.rain ? 0.4 : 0);

    const stats = CARS[this.save.carId];
    const paint = PAINTS.find((p) => p.id === this.save.paintId)?.color ?? PAINTS[0].color;
    const visual = assets.ready ? createGltfCar(stats.id, paint, q.level === 'low') : createCarMesh(stats, paint);
    this.scene.add(visual.root);
    this.vehicle = new Vehicle(this.physics.world, stats, visual, this.map.spawn, cfg.gravity);
    this.vehicle.syncVisual();
    this.map.stream?.update(this.vehicle.position());
    this.camera.position.copy(this.vehicle.position()).add(new THREE.Vector3(-8, 4, 0));
    this.camera.lookAt(this.vehicle.position());

    this.ai = [];
    this.aiRace = [];
    this.race = this.mode === 'free' ? null : new RaceState(this.map.checkpoints, cfg.laps);
    this.race?.start(performance.now());
    if (this.mode === 'race') {
      const ids = Object.keys(CARS) as CarId[];
      for (let i = 0; i < 3; i++) {
        const aiStats = CARS[ids[(ids.indexOf(this.save.carId) + i + 1) % ids.length]];
        const aiPaint = PAINTS[(i + 2) % PAINTS.length].color;
        const aiVisual = assets.ready ? createGltfCar(aiStats.id, aiPaint, true) : createCarMesh(aiStats, aiPaint);
        this.scene.add(aiVisual.root);
        const spawn = {
          x: this.map.spawn.x - 4,
          y: this.map.spawn.y,
          z: this.map.spawn.z - 6 - i * 6,
          yaw: this.map.spawn.yaw,
        };
        const aiCar = new Vehicle(this.physics.world, aiStats, aiVisual, spawn, cfg.gravity);
        aiCar.syncVisual();
        this.ai.push(new AIDriver(aiCar, this.map.racingLine, 0.78 + i * 0.06));
        const rs = new RaceState(this.map.checkpoints, cfg.laps);
        rs.start(performance.now());
        this.aiRace.push(rs);
      }
    }
  }

  private clearWorld(): void {
    if (this.vehicle) {
      this.scene.remove(this.vehicle.visual.root);
      this.vehicle = null;
    }
    for (const driver of this.ai) this.scene.remove(driver.vehicle.visual.root);
    this.ai = [];
    this.aiRace = [];
    this.race = null;
    if (this.map) {
      this.scene.remove(this.map.group);
      this.map = null;
    }
    if (this.sun) {
      this.scene.remove(this.sun);
      this.scene.remove(this.sun.target);
    }
    if (this.hemi) this.scene.remove(this.hemi);
    this.scene.environment = null;
    this.weather.dispose(this.scene);
    this.post?.dispose();
    this.post = null;
    this.physics = null;
  }

  private toMenu(): void {
    this.audio.stop();
    this.running = false;
    this.paused = false;
    this.hud.showPause(false);
    this.hud.showHud(false);
    this.hud.showMenu(true);
    this.clearWorld();
  }

  private setPaused(v: boolean): void {
    if (!this.running) return;
    this.paused = v;
    this.hud.showPause(v);
    if (v) this.audio.stop();
    else this.audio.play();
  }

  private frame(): void {
    const dt = Math.min(0.08, this.clock.getDelta());
    this.time += dt;
    const drive = this.input.sample();
    if (this.input.pausePressed) this.setPaused(!this.paused);
    if (this.input.cameraPressed) this.camMode = ((this.camMode + 1) % 3) as CamMode;

    if (this.running && !this.paused && this.physics && this.vehicle) {
      if (this.input.resetPressed || this.resetQueued) {
        this.resetQueued = false;
        this.resetCar();
      }
      this.acc += dt;
      while (this.acc >= this.step) {
        const surface = this.map?.surfaceAt?.(this.vehicle.position().x, this.vehicle.position().z);
        this.vehicle.applyInput(drive, this.step, surface?.grip ?? 1);
        this.vehicle.updateController(this.step);
        for (const driver of this.ai) {
          driver.vehicle.applyInput(driver.think(), this.step);
          driver.vehicle.updateController(this.step);
        }
        this.physics.step();
        this.acc -= this.step;
      }
      this.vehicle.syncVisual();
      for (const driver of this.ai) driver.vehicle.syncVisual();
      const carPos = this.vehicle.position();
      this.map?.stream?.update(carPos);
      this.map?.update?.(dt, carPos, this.time);
      const surface = this.map?.surfaceAt?.(carPos.x, carPos.z);
      if (surface && surface.splash !== 'none') this.splashes.burst(carPos, surface.splash, Math.abs(this.vehicle.speed()));
      this.splashes.update(dt);
      this.updateCamera(dt);
      this.followSun();
      const kmh = this.vehicle.speed() * 3.6;
      this.hud.setSpeed(kmh, drive.throttle);
      this.hud.setNitro(this.vehicle.nitro);
      this.updateRecovery(dt, drive.throttle);
      const now = performance.now();
      if (this.race && this.vehicle) {
        const before = this.race.bestLap;
        this.race.update(this.vehicle.position(), now);
        if (this.mode === 'trial' && this.race.bestLap > 0 && this.race.bestLap !== before) {
          saveBestLap(this.mapId, this.race.bestLap);
          this.save = loadSave();
        }
        this.aiRace.forEach((rs, i) => rs.update(this.ai[i].vehicle.position(), now));
      }
      this.hud.setInfo(this.raceHud());
      const cfg = MAPS[this.mapId];
      this.weather.update(dt, this.vehicle.position(), cfg.rain);
      if (this.map) this.weather.applyWet(this.map.wetRoadMeshes, cfg.rain ? this.weather.wetness : 0);
      this.post?.applyMap(cfg, cfg.rain ? this.weather.wetness : 0);
      this.audio.update(this.vehicle.speed(), drive.throttle, cfg.rain, drive.handbrake, cfg.night ? 0.015 : 0.025, this.vehicle.boosting);
      this.drawMinimap();
    } else if (!this.running) {
      this.camera.position.set(18, 10, 18);
      this.camera.lookAt(0, 0, 0);
    }

    if (this.post && this.running) this.post.render(this.renderer, this.scene, this.camera, this.time);
    else this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(dt: number): void {
    if (!this.vehicle) return;
    const pos = this.vehicle.position();
    const yaw = this.vehicle.yaw();
    const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const speed = Math.abs(this.vehicle.speed());
    const nitroFov = this.vehicle.boosting ? 8 : 0;
    const targetFov = 58 + Math.min(16, speed * 0.42) + nitroFov;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.camMode === 0 ? targetFov : 65, 1 - Math.pow(0.02, dt));
    this.camera.updateProjectionMatrix();
    if (this.camMode === 1) {
      this.camera.position.copy(pos).add(new THREE.Vector3(0, 1.55, 0)).addScaledVector(back, -0.4);
      this.camera.lookAt(pos.clone().addScaledVector(back, -16).add(new THREE.Vector3(0, 1.25, 0)));
    } else if (this.camMode === 2) {
      const target = pos.clone().addScaledVector(back, 12).add(new THREE.Vector3(0, 6.5, 0));
      this.camera.position.lerp(target, 0.08);
      this.camera.lookAt(pos.clone().add(new THREE.Vector3(0, 1.1, 0)));
    } else {
      const target = pos.clone().addScaledVector(back, 6.8).add(new THREE.Vector3(0, 2.15, 0));
      if (this.camera.position.distanceTo(target) > 22) this.camera.position.copy(target);
      else this.camera.position.lerp(target, 1 - Math.pow(0.0008, dt));
      const look = pos.clone().addScaledVector(back, -7).add(new THREE.Vector3(0, 1.15, 0));
      this.camera.lookAt(look);
      const roll = THREE.MathUtils.clamp(-this.vehicle.steer * 0.55 - this.vehicle.body.angvel().y * 0.04, -0.12, 0.12);
      this.camera.rotateZ(roll);
    }
  }

  private followSun(): void {
    if (!this.sun || !this.vehicle) return;
    const p = this.vehicle.position();
    this.sun.target.position.set(p.x, p.y, p.z);
    this.sun.position.set(p.x + 28, p.y + 42, p.z + 16);
    this.sun.target.updateMatrixWorld();
  }

  private applyHdri(hdri: THREE.DataTexture): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromEquirectangular(hdri).texture;
    this.scene.environment = env;
    this.scene.background = hdri;
    this.scene.backgroundIntensity = 0.28;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();
  }

  private drawMinimap(): void {
    if (!this.map || !this.vehicle) return;
    const ctx = this.hud.minimap.getContext('2d')!;
    const w = this.hud.minimap.width;
    const h = this.hud.minimap.height;
    const b = this.map.minimapBounds;
    ctx.fillStyle = '#102016';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6f8f62';
    ctx.lineWidth = 6;
    ctx.beginPath();
    this.map.racingLine.forEach((p, i) => {
      const x = ((p.x - b.minX) / (b.maxX - b.minX)) * w;
      const y = ((p.z - b.minZ) / (b.maxZ - b.minZ)) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    const p = this.vehicle.position();
    const x = ((p.x - b.minX) / (b.maxX - b.minX)) * w;
    const y = ((p.z - b.minZ) / (b.maxZ - b.minZ)) * h;
    ctx.fillStyle = '#d4651a';
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7ec8ff';
    for (const driver of this.ai) {
      const ap = driver.vehicle.position();
      const ax = ((ap.x - b.minX) / (b.maxX - b.minX)) * w;
      const ay = ((ap.z - b.minZ) / (b.maxZ - b.minZ)) * h;
      ctx.beginPath();
      ctx.arc(ax, ay, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private updateRecovery(dt: number, throttle: number): void {
    if (!this.vehicle) return;
    const flipped = this.vehicle.upright() < 0.45;
    const pos = this.vehicle.position();
    const fallen = pos.y < -3;
    const slow = Math.abs(this.vehicle.speed()) < 1.4;
    if ((flipped || fallen || (slow && throttle > 0.4)) && this.running) this.stuckTime += dt;
    else this.stuckTime = Math.max(0, this.stuckTime - dt * 1.5);
    this.hud.showReset(flipped || fallen || this.stuckTime > 1.6);
  }

  private resetCar(): void {
    if (!this.vehicle || !this.map) return;
    const pos = this.vehicle.position();
    let best = this.map.racingLine[0];
    let bestD = Infinity;
    let bestI = 0;
    this.map.racingLine.forEach((point, i) => {
      const d = (point.x - pos.x) ** 2 + (point.z - pos.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = point;
        bestI = i;
      }
    });
    const next = this.map.racingLine[(bestI + 1) % this.map.racingLine.length];
    const yaw = Math.atan2(next.x - best.x, next.z - best.z);
    this.vehicle.reset({ x: best.x, y: best.y + 1.35, z: best.z, yaw });
    this.stuckTime = 0;
    this.hud.showReset(false);
  }

  private raceHud(): string {
    const modeLabel = this.mode === 'race' ? 'Race' : this.mode === 'trial' ? 'Time Trial' : 'Free Drive';
    const base = `${BRANDING.cars[this.save.carId].name} · ${MAPS[this.mapId].name} · ${modeLabel}`;
    if (!this.race || !this.vehicle) return base;
    const now = performance.now();
    let pos = 1;
    if (this.mode === 'race') {
      const mine = this.race.progress(this.vehicle.position());
      pos = 1 + this.aiRace.filter((rs, i) => rs.progress(this.ai[i].vehicle.position()) > mine).length;
    }
    const best = this.save.bestLaps[this.mapId];
    const bestText = best ? ` · Best ${formatTime(best)}` : '';
    const done = this.race.finished ? ' · Finished' : '';
    return `${base} · Lap ${Math.min(this.race.lap, this.race.lapsNeeded)}/${this.race.lapsNeeded} · P${pos} · ${formatTime(this.race.elapsed(now))}${bestText}${done}`;
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.post?.setSize(window.innerWidth, window.innerHeight);
  }
}
