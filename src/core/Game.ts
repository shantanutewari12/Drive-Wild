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
    this.renderer.shadowMap.enabled = q.shadows;
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 600);
    this.weather = new Weather(q);
    this.bindUi();
    this.fillGarage();
    bindTouchControls(ui, this.input);
    window.addEventListener('resize', () => this.onResize());
  }

  async boot(): Promise<void> {
    this.hud.setLoading(0.1, 'Starting physics…');
    await RAPIER.init();
    await registerServiceWorker((p, text) => this.hud.setLoading(p, text));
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
    ui.querySelector('#btn-resume')!.addEventListener('click', () => this.setPaused(false));
    ui.querySelector('#btn-menu')!.addEventListener('click', () => this.toMenu());
    ui.querySelector('#btn-cam')!.addEventListener('click', () => {
      this.camMode = ((this.camMode + 1) % 3) as CamMode;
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
    await this.audio.unlock();
    const mode = (this.hud.root.querySelector('#mode') as HTMLSelectElement).value as Mode;
    const mapId = (this.hud.root.querySelector('#map') as HTMLSelectElement).value as MapId;
    this.mode = mode;
    this.mapId = mapId;
    this.qualityLevel = this.save.quality === 'auto' ? detectQuality() : this.save.quality;
    this.buildWorld();
    this.hud.showMenu(false);
    this.hud.showHud(true);
    this.running = true;
    this.paused = false;
    this.clock.start();
  }

  private buildWorld(): void {
    this.clearWorld();
    const cfg = MAPS[this.mapId];
    const q = QUALITY[this.qualityLevel];
    this.physics = new PhysicsWorld(cfg.gravity);
    this.scene.background = new THREE.Color(cfg.sky);
    this.scene.fog = cfg.fog ? new THREE.FogExp2(cfg.fogColor, cfg.fogDensity) : null;

    this.hemi = new THREE.HemisphereLight(cfg.sky, 0x3a3020, cfg.ambient);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
    this.sun.position.set(40, 60, 20);
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      this.sun.shadow.camera.left = -60;
      this.sun.shadow.camera.right = 60;
      this.sun.shadow.camera.top = 60;
      this.sun.shadow.camera.bottom = -60;
    }
    this.scene.add(this.sun);

    const builder = MAP_BUILDERS[this.mapId] ?? buildTestTrack;
    this.map = builder(this.scene, this.physics, cfg, q);
    this.scene.add(this.map.group);
    if (this.map.wetRoadMeshes[0]) {
      addPlanarReflection(this.map.group, 18, 10, this.map.spawn.x, 0.07, this.map.spawn.z, q, 0x778888);
    }
    this.weather.attach(this.scene, cfg.rain);
    this.post?.dispose();
    this.post = new PostFX(this.renderer, this.scene, this.camera, q);
    this.post.applyMap(cfg, cfg.rain ? 0.4 : 0);

    const stats = CARS[this.save.carId];
    const paint = PAINTS.find((p) => p.id === this.save.paintId)?.color ?? PAINTS[0].color;
    const visual = createCarMesh(stats, paint);
    this.scene.add(visual.root);
    this.vehicle = new Vehicle(this.physics.world, stats, visual, this.map.spawn);
    this.vehicle.syncVisual();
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
        const aiVisual = createCarMesh(aiStats, aiPaint);
        this.scene.add(aiVisual.root);
        const spawn = {
          x: this.map.spawn.x - 4,
          y: this.map.spawn.y,
          z: this.map.spawn.z - 6 - i * 6,
          yaw: this.map.spawn.yaw,
        };
        const aiCar = new Vehicle(this.physics.world, aiStats, aiVisual, spawn);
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
    if (this.sun) this.scene.remove(this.sun);
    if (this.hemi) this.scene.remove(this.hemi);
    this.weather.dispose(this.scene);
    this.post?.dispose();
    this.post = null;
    this.physics = null;
  }

  private toMenu(): void {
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
  }

  private frame(): void {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    const drive = this.input.sample();
    if (this.input.pausePressed) this.setPaused(!this.paused);
    if (this.input.cameraPressed) this.camMode = ((this.camMode + 1) % 3) as CamMode;

    if (this.running && !this.paused && this.physics && this.vehicle) {
      if (this.input.resetPressed) this.vehicle.reset();
      this.acc += dt;
      while (this.acc >= this.step) {
        this.vehicle.applyInput(drive, this.step);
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
      this.updateCamera();
      const kmh = this.vehicle.speed() * 3.6;
      this.hud.setSpeed(kmh, drive.throttle);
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
      this.audio.update(this.vehicle.speed(), drive.throttle, cfg.rain, drive.handbrake, cfg.night ? 0.015 : 0.025);
      this.drawMinimap();
    } else if (!this.running) {
      this.camera.position.set(18, 10, 18);
      this.camera.lookAt(0, 0, 0);
    }

    if (this.post && this.running) this.post.render(this.renderer, this.scene, this.camera, this.time);
    else this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(): void {
    if (!this.vehicle) return;
    const pos = this.vehicle.position();
    const yaw = this.vehicle.yaw();
    const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    if (this.camMode === 1) {
      this.camera.position.copy(pos).add(new THREE.Vector3(0, 1.45, 0)).addScaledVector(back, -0.6);
      this.camera.lookAt(pos.clone().addScaledVector(back, -14).add(new THREE.Vector3(0, 1.2, 0)));
    } else if (this.camMode === 2) {
      const target = pos.clone().addScaledVector(back, 14).add(new THREE.Vector3(0, 8, 0));
      this.camera.position.lerp(target, 0.08);
      this.camera.lookAt(pos);
    } else {
      const target = pos.clone().addScaledVector(back, 8.5).add(new THREE.Vector3(0, 3.4, 0));
      this.camera.position.lerp(target, 0.12);
      this.camera.lookAt(pos.clone().add(new THREE.Vector3(0, 1.2, 0)));
    }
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
