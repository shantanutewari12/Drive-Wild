import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { BRANDING, type CarId } from '../config/branding';
import { CARS, paintFor } from '../config/cars';
import { MAPS, type MapId } from '../config/maps';
import { detectQuality, QUALITY, type QualityLevel } from '../config/quality';
import { Input } from './Input';
import { PhysicsWorld, STEP } from '../physics/PhysicsWorld';
import { Vehicle } from '../physics/Vehicle';
import { createVehicle } from '../vehicles/createVehicle';
import { assets } from '../assets/AssetLibrary';
import { MAP_BUILDERS } from '../maps';
import { buildJungle } from '../maps/jungle';
import type { BuiltMap } from '../maps/types';
import { HUD } from '../ui/HUD';
import { AudioEngine } from '../audio/AudioEngine';
import { loadSave, saveBestLap, writeSave, type SaveData } from '../storage/SaveData';
import { PostFX } from '../render/PostFX';
import { Weather } from '../render/Weather';
import { AIDriver } from '../ai/AIDriver';
import { formatTime, RaceState } from '../modes/RaceState';
import { registerServiceWorker } from '../pwa/registerSW';
import { bindTouchControls, viewportSize } from '../ui/TouchControls';
import { Splashes } from '../fx/Splashes';
import { Marks } from '../fx/Marks';
import { clearWaters, updateWaters } from '../render/Water';
import { followSky, makeHorizon, makeMenuSky, makeSkyDome } from '../render/Sky';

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
  private mapId: MapId = 'jungle';
  private camMode: CamMode = 0;
  private qualityLevel: QualityLevel = 'medium';
  private clock = new THREE.Clock();
  private acc = 0;
  private post: PostFX | null = null;
  private weather: Weather;
  private time = 0;
  private ai: AIDriver[] = [];
  private race: RaceState | null = null;
  private aiRace: RaceState[] = [];
  private stuckTime = 0;
  private resetQueued = false;
  private splashes = new Splashes();
  private marks = new Marks();
  private crashT = -1;
  private lastSpeed = 0;
  private impactSpeed = 0;
  private splashWait = 0;
  private fpsEma = 60;
  private slowFrames = 0;
  private pixelCap = 2;
  private skyEnv: THREE.Texture | null = null;
  private skyDome: THREE.Object3D | null = null;
  private horizon: THREE.Object3D | null = null;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.hud = new HUD(ui);
    this.save = loadSave();
    this.qualityLevel = this.save.quality === 'auto' ? detectQuality() : this.save.quality;
    this.pixelCap = QUALITY[this.qualityLevel].pixelRatio;
    const q = QUALITY[this.qualityLevel];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: q.antialias,
      powerPreference: 'high-performance',
    });
    const view = viewportSize();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio, this.pixelCap));
    this.renderer.setSize(view.w, view.h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(65, view.w / view.h, 0.1, 1600);
    this.scene.background = new THREE.Color(0x79a7d4);
    this.skyDome = makeMenuSky();
    this.scene.add(this.skyDome);
    this.weather = new Weather(q);
    this.bindUi();
    this.fillGarage();
    bindTouchControls(ui, this.input, {
      reset: () => {
        this.resetQueued = true;
      },
      camera: () => {
        this.camMode = ((this.camMode + 1) % 3) as CamMode;
      },
    });
    const relayout = () => this.onResize();
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', () => {
      relayout();
      window.setTimeout(relayout, 250);
    });
    window.visualViewport?.addEventListener('resize', relayout);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.running && !this.paused) {
        this.audio.play();
        void this.audio.unlock();
      }
    });
  }

  async boot(): Promise<void> {
    this.hud.setLoading(0.1, 'Starting physics…');
    await RAPIER.init();
    assets.prepare(this.renderer);
    const hd = this.qualityLevel !== 'low';
    this.hud.setLoading(0.25, 'Loading your vehicle…');
    await assets.loadStart(this.save.carId, false, (p, text) => this.hud.setLoading(0.25 + p * 0.45, text));
    void registerServiceWorker(() => undefined);
    void this.warmGarage(hd);
    this.hud.setLoading(1, 'Ready to play offline');
    await new Promise((r) => setTimeout(r, 400));
    this.hud.hideLoader();
    this.hud.showMenu(true);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private bindUi(): void {
    const ui = this.hud.root;
    ui.querySelector('#btn-start')!.addEventListener('click', () => {
      void this.audio.unlock();
      void this.startFromMenu();
    });
    ui.querySelector('#btn-pause')!.addEventListener('click', () => this.setPaused(true));
    ui.querySelector('#btn-exit')!.addEventListener('click', () => this.toMenu());
    ui.querySelector('#btn-resume')!.addEventListener('click', () => this.setPaused(false));
    ui.querySelector('#btn-menu')!.addEventListener('click', () => this.toMenu());
    ui.querySelector('#btn-cam')!.addEventListener('click', () => {
      this.camMode = ((this.camMode + 1) % 3) as CamMode;
    });
    ui.querySelector('#btn-skip')!.addEventListener('click', () => this.finishCrash());
    ui.querySelector('#btn-reset-desk')!.addEventListener('click', () => {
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
    const car = CARS[this.save.carId];
    const cars = Object.values(CARS)
      .map((c) => `<button type="button" data-car="${c.id}" class="${c.id === this.save.carId ? 'active' : ''}">${BRANDING.cars[c.id].name}<small>${c.type}</small></button>`)
      .join('');
    const paints = car.paints
      .map((p) => `<button type="button" data-paint="${p.id}" title="${p.name}" class="${p.id === this.save.paintId ? 'active' : ''}" style="background:#${p.color.toString(16).padStart(6, '0')}"></button>`)
      .join('');
    const avatar = (id: SaveData['avatar'], label: string) =>
      `<button type="button" data-avatar="${id}" class="${this.save.avatar === id ? 'active' : ''}">${label}</button>`;
    garage.innerHTML = `<div class="car-row">${cars}</div><div class="paint-row">${paints}</div><div class="avatar-row">${avatar('male', 'Male driver')}${avatar('female', 'Female driver')}</div>`;
    garage.querySelectorAll('[data-car]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.carId = (btn as HTMLElement).dataset.car as CarId;
        this.save.paintId = paintFor(CARS[this.save.carId], this.save.paintId).id;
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
    garage.querySelectorAll('[data-avatar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.avatar = (btn as HTMLElement).dataset.avatar as SaveData['avatar'];
        writeSave(this.save);
        this.fillGarage();
      });
    });
  }

  private async warmGarage(hd: boolean): Promise<void> {
    for (const id of Object.keys(CARS) as CarId[]) {
      if (id === this.save.carId) continue;
      try {
        await assets.ensureCar(id, false);
      } catch {
        /* the menu stays usable if one background model fails */
      }
    }
    if (hd) {
      try {
        await assets.ensureCar(this.save.carId, true);
      } catch {
        /* the lighter model is already loaded */
      }
    }
  }

  private async startFromMenu(): Promise<void> {
    this.audio.play();
    await this.audio.unlock();
    document.body.dataset.audio = this.audio.state();
    const mode = (this.hud.root.querySelector('#mode') as HTMLSelectElement).value as Mode;
    const mapId = (this.hud.root.querySelector('#map') as HTMLSelectElement).value as MapId;
    this.input.keys.clear();
    this.mode = mode;
    this.mapId = mapId;
    this.qualityLevel = this.save.quality === 'auto' ? detectQuality() : this.save.quality;
    this.pixelCap = QUALITY[this.qualityLevel].pixelRatio;
    this.onResize();
    this.stuckTime = 0;
    this.camMode = 0;
    this.acc = 0;
    this.hud.showMenu(false);
    this.hud.showLoader('Loading this drive…');
    const hd = this.qualityLevel !== 'low';
    await assets.ensureCar(this.save.carId, hd, (p, text) => this.hud.setLoading(p * 0.4, text));
    if (this.mode === 'race') {
      const ids = Object.keys(CARS) as CarId[];
      for (let i = 0; i < 3; i++) await assets.ensureCar(ids[(ids.indexOf(this.save.carId) + i + 1) % ids.length], false);
    }
    if (mapId === 'jungle') await assets.ensureJungle((p, text) => this.hud.setLoading(0.4 + p * 0.55, text));
    if (mapId === 'city') {
      await assets.ensureCity((p, text) => this.hud.setLoading(0.4 + p * 0.55, text));
      await assets.ensureCar('gulabo', false);
      await assets.ensureCar('bolero', false);
    }
    if (mapId === 'village' || mapId === 'moon') await assets.ensureTrees((p, text) => this.hud.setLoading(0.4 + p * 0.4, text));
    this.hud.hideLoader();
    this.buildWorld();
    this.hud.showMenu(false);
    this.hud.showHud(true, CARS[this.save.carId].kind === 'bike');
    this.running = true;
    this.paused = false;
    document.body.classList.add('is-playing');
    this.clock.start();
  }

  private buildWorld(): void {
    this.clearWorld();
    const cfg = MAPS[this.mapId];
    const q = QUALITY[this.qualityLevel];
    this.physics = new PhysicsWorld(cfg.gravity);
    this.camera.far = q.level === 'low' ? 1200 : 1600;
    this.camera.updateProjectionMatrix();
    this.scene.fog = cfg.fog ? new THREE.FogExp2(cfg.fogColor, cfg.fogDensity) : null;
    if (this.skyDome) this.scene.remove(this.skyDome);
    if (this.horizon) this.scene.remove(this.horizon);
    this.skyDome = makeSkyDome(this.mapId);
    this.horizon = makeHorizon(this.mapId);
    this.scene.add(this.skyDome, this.horizon);
    if (this.mapId === 'jungle' && assets.hdri) this.applyHdri(assets.hdri);
    else {
      this.scene.background = new THREE.Color(cfg.sky);
      this.scene.environment = this.skyEnvironment();
      this.scene.environmentIntensity = 0.55;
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
    }
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const builder = MAP_BUILDERS[this.mapId] ?? buildJungle;
    this.map = builder(this.scene, this.physics, cfg, q);
    this.scene.add(this.map.group);
    this.scene.add(this.splashes.points);
    this.scene.add(this.marks.group);
    this.weather.attach(this.scene, cfg.rain);
    this.post?.dispose();
    this.post = new PostFX(this.renderer, this.scene, this.camera, q);
    this.post.applyMap(cfg, cfg.rain ? 0.4 : 0);

    const stats = CARS[this.save.carId];
    const paint = paintFor(stats, this.save.paintId).color;
    const visual = createVehicle(stats, paint, q.level === 'low', this.save.avatar);
    this.scene.add(visual.root);
    this.vehicle = new Vehicle(this.physics.world, stats, visual, this.map.spawn, cfg.gravity);
    this.vehicle.syncVisual(1);
    this.audio.setCar(stats.sound);
    this.map.stream?.update(this.vehicle.position());
    this.camera.position.copy(this.vehicle.visual.root.position).add(new THREE.Vector3(-8, 4, 0));
    this.camera.lookAt(this.vehicle.visual.root.position);

    this.ai = [];
    this.aiRace = [];
    this.race = this.mode === 'free' ? null : new RaceState(this.map.checkpoints, cfg.laps);
    this.race?.start(performance.now());
    if (this.mode === 'race') {
      const ids = Object.keys(CARS) as CarId[];
      for (let i = 0; i < 3; i++) {
        const aiStats = CARS[ids[(ids.indexOf(this.save.carId) + i + 1) % ids.length]];
        const aiVisual = createVehicle(aiStats, aiStats.paints[i % aiStats.paints.length].color, true, null);
        this.scene.add(aiVisual.root);
        const spawn = {
          x: this.map.spawn.x - 4,
          y: this.map.spawn.y,
          z: this.map.spawn.z - 6 - i * 6,
          yaw: this.map.spawn.yaw,
        };
        const aiCar = new Vehicle(this.physics.world, aiStats, aiVisual, spawn, cfg.gravity);
        aiCar.syncVisual(1);
        this.ai.push(new AIDriver(aiCar, this.map.racingLine, 0.78 + i * 0.06));
        const rs = new RaceState(this.map.checkpoints, cfg.laps);
        rs.start(performance.now());
        this.aiRace.push(rs);
      }
    }
  }

  private clearWorld(): void {
    this.finishCrash();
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
    if (this.horizon) {
      this.scene.remove(this.horizon);
      this.horizon = null;
    }
    if (this.skyDome) this.scene.remove(this.skyDome);
    this.skyDome = makeMenuSky();
    this.scene.add(this.skyDome);
    this.scene.background = new THREE.Color(0x79a7d4);
    this.scene.fog = null;
    this.scene.environment = null;
    clearWaters();
    this.weather.dispose(this.scene);
    this.post?.dispose();
    this.post = null;
    this.physics = null;
  }

  private toMenu(): void {
    this.audio.stop();
    this.running = false;
    this.paused = false;
    document.body.classList.remove('is-playing');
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
    const dt = Math.min(0.05, this.clock.getDelta());
    this.renderer.info.reset();
    this.time += dt;
    const drive = this.crashT >= 0 ? { throttle: 0, brake: 1, steer: 0, handbrake: true, nitro: false, wheelie: false, stoppie: false, horn: false, reverse: false } : this.input.sample();
    if (this.input.pausePressed) this.setPaused(!this.paused);
    if (this.input.cameraPressed) this.camMode = ((this.camMode + 1) % 3) as CamMode;

    if (this.running && !this.paused && this.physics && this.vehicle && this.map) {
      if (this.input.resetPressed || this.resetQueued) {
        this.resetQueued = false;
        this.resetCar();
      }
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 6) {
        const surface = this.map.surfaceAt?.(this.vehicle.position().x, this.vehicle.position().z);
        const wet = this.map.waterAt?.(this.vehicle.position().x, this.vehicle.position().z);
        this.vehicle.drive(drive, STEP, surface?.grip ?? 1, wet ? Math.min(1.4, wet.depth / 0.7) : 0);
        for (const driver of this.ai) driver.vehicle.drive(driver.think(), STEP);
        this.physics.step();
        this.vehicle.afterStep();
        for (const driver of this.ai) driver.vehicle.afterStep();
        this.acc -= STEP;
        steps++;
      }
      if (steps === 6) this.acc = 0;
      const alpha = THREE.MathUtils.clamp(this.acc / STEP, 0, 1);
      this.vehicle.syncVisual(alpha);
      for (const driver of this.ai) driver.vehicle.syncVisual(alpha);
      this.vehicle.visual.driver?.setHeadVisible(this.camMode !== 1);
      const earlyWet = this.map.waterAt?.(this.vehicle.position().x, this.vehicle.position().z);
      if (earlyWet) this.vehicle.visual.root.position.y -= Math.min(0.22, earlyWet.depth * 0.32);

      const carPos = this.vehicle.visual.root.position;
      this.map.stream?.update(carPos);
      this.map.update?.(dt, carPos, this.time);
      updateWaters(this.time);
      const surface = this.map.surfaceAt?.(carPos.x, carPos.z);
      this.splashWait -= dt;
      if (surface && surface.splash !== 'none' && this.splashWait <= 0) {
        const speed = Math.abs(this.vehicle.speed());
        this.splashes.burst(carPos, surface.splash, speed);
        this.splashWait = speed > 12 ? 0.05 : 0.1;
      }
      this.splashes.update(dt);
      this.marks.update(dt);
      this.updateCrash(dt);
      if (this.vehicle.sliding) {
        const p = this.vehicle.visual.root.position;
        this.marks.skid(p.x, p.y, p.z, this.vehicle.yaw());
      }
      const speedNow = Math.abs(this.vehicle.speed());
      if (this.lastSpeed - speedNow > 8) {
        this.marks.burst(this.vehicle.visual.root.position);
        this.splashes.burst(this.vehicle.visual.root.position, 'dust', 12);
      }
      this.impactSpeed = Math.max(speedNow, this.impactSpeed - dt * 8);
      this.hitMovers(speedNow);
      if (this.crashT < 0 && this.vehicle.stats.kind === 'bike' && ((this.impactSpeed > 12 && this.impactSpeed - speedNow > 8) || this.vehicle.fallen)) this.beginCrash();
      if (drive.horn) this.audio.horn(this.vehicle.stats.kind === 'bike');
      this.lastSpeed = speedNow;
      this.adaptQuality(dt);
      this.updateCamera(dt);
      this.updateWaterView(carPos);
      this.followSun();
      const kmh = this.vehicle.speed() * 3.6;
      this.hud.setSpeed(kmh, drive.throttle || drive.wheelie ? 1 : 0);
      this.hud.setNitro(this.vehicle.nitro);
      this.keepOnRoad(dt, drive.throttle);
      const now = performance.now();
      if (this.race) {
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
      this.weather.update(dt, carPos, cfg.rain);
      this.weather.applyWet(this.map.wetRoadMeshes, cfg.rain ? this.weather.wetness : 0);
      this.post?.applyMap(cfg, cfg.rain ? this.weather.wetness : 0);
      const wetNow = this.map.waterAt?.(carPos.x, carPos.z);
      this.audio.update(this.vehicle.speed(), this.vehicle.stats.topSpeed, drive.throttle, cfg.rain, this.vehicle.sliding, cfg.night ? 0.015 : 0.025, this.vehicle.boosting, wetNow ? Math.abs(this.vehicle.speed()) : 0);
      if (wetNow && wetNow.depth > 0.5) this.hud.flashReset();
      this.drawMinimap();
    } else if (!this.running) {
      this.camera.position.set(18, 10, 18);
      this.camera.lookAt(0, 4, 0);
    }
    followSky(this.skyDome, this.camera);

    if (this.post && this.running) this.post.render(this.renderer, this.scene, this.camera, this.time);
    else this.renderer.render(this.scene, this.camera);
    if (location.search.includes('stats=1')) {
      const info = this.renderer.info;
      document.body.dataset.stats = `${Math.round(this.fpsEma)} ${info.render.calls} ${info.render.triangles}`;
    }
  }

  private adaptQuality(dt: number): void {
    const fps = 1 / Math.max(dt, 0.001);
    this.fpsEma += (fps - this.fpsEma) * 0.08;
    if (this.save.quality !== 'auto') return;
    const phone = matchMedia('(pointer: coarse)').matches;
    const target = phone ? 28 : 54;
    if (this.fpsEma < target) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 90) return;
    this.slowFrames = 0;
    this.pixelCap = Math.max(phone ? 0.75 : 1, this.pixelCap - 0.15);
    if (this.sun && this.fpsEma < (phone ? 24 : 40)) this.sun.castShadow = false;
    this.onResize();
  }

  private hitMovers(speed: number): void {
    if (!this.map?.movers || !this.vehicle || this.crashT >= 0) return;
    const pos = this.vehicle.position();
    for (const mover of this.map.movers) {
      const dx = mover.x - pos.x;
      const dz = mover.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > mover.radius + 1.7) continue;
      const away = dist > 0.05 ? 1 / dist : 1;
      mover.react(dx * away, dz * away, speed > 4.5);
      if (this.vehicle.stats.kind === 'bike' && speed > 6.2) this.beginCrash();
    }
  }

  private beginCrash(): void {
    if (this.crashT >= 0 || !this.vehicle?.visual.driver) return;
    this.crashT = 0;
    this.vehicle.riderLocked = true;
    const rider = this.vehicle.visual.driver.root;
    rider.updateWorldMatrix(true, true);
    this.scene.attach(rider);
    this.hud.root.querySelector('#btn-skip')!.classList.remove('hidden');
  }

  private updateCrash(dt: number): void {
    if (this.crashT < 0 || !this.vehicle?.visual.driver) return;
    this.crashT += dt;
    const rider = this.vehicle.visual.driver.root;
    const bike = this.vehicle.visual.root.position;
    const side = new THREE.Vector3(1.1, 0, 0.2);
    if (this.crashT < 0.8) {
      rider.position.lerp(bike.clone().add(side).setY(bike.y + 0.2), 0.12);
      rider.rotation.z = THREE.MathUtils.lerp(rider.rotation.z, 1.2, 0.15);
    } else if (this.crashT < 1.6) {
      rider.position.y = THREE.MathUtils.lerp(rider.position.y, bike.y, 0.12);
      rider.rotation.z = THREE.MathUtils.lerp(rider.rotation.z, 0, 0.12);
    } else if (this.crashT < 3.1) {
      const target = bike.clone().add(new THREE.Vector3(0.7, 0, 0.2));
      rider.position.lerp(target, 1 - Math.exp(-dt * 2.2));
      rider.position.y = bike.y;
      rider.lookAt(bike.x, rider.position.y, bike.z);
    } else if (this.crashT < 4.0) {
      this.vehicle.visual.tilt.rotation.z = THREE.MathUtils.lerp(this.vehicle.visual.tilt.rotation.z, 0, 0.08);
    } else {
      this.finishCrash();
    }
  }

  private finishCrash(): void {
    if (!this.vehicle?.visual.driver || this.crashT < 0) return;
    const driver = this.vehicle.visual.driver;
    this.vehicle.visual.tilt.add(driver.root);
    driver.resit();
    this.vehicle.riderLocked = false;
    this.vehicle.reset({
      x: this.vehicle.visual.root.position.x,
      y: this.vehicle.visual.root.position.y + 0.2,
      z: this.vehicle.visual.root.position.z,
      yaw: this.vehicle.yaw(),
    });
    this.crashT = -1;
    this.impactSpeed = 0;
    this.hud.root.querySelector('#btn-skip')!.classList.add('hidden');
  }

  private updateWaterView(carPos: THREE.Vector3): void {
    const wet = this.map?.waterAt?.(carPos.x, carPos.z);
    if (wet && this.camMode === 1) this.camera.position.y = Math.min(this.camera.position.y, wet.surface - 0.18);
    const under = !!wet && this.camera.position.y < wet.surface + 0.02;
    document.body.classList.toggle('underwater', under);
    if (under) this.scene.fog = new THREE.FogExp2(0x0d4a5c, 0.09);
    else if (this.map) {
      const cfg = MAPS[this.mapId];
      this.scene.fog = cfg.fog ? new THREE.FogExp2(cfg.fogColor, cfg.fogDensity) : new THREE.FogExp2(cfg.sky, 0.0016);
    }
  }

  private updateCamera(dt: number): void {
    if (!this.vehicle) return;
    const pos = this.vehicle.visual.root.position;
    const yaw = this.vehicle.yaw();
    const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const speed = Math.abs(this.vehicle.speed());
    const portrait = this.camera.aspect < 0.85;
    const bike = this.vehicle.stats.kind === 'bike';
    const nitroFov = this.vehicle.boosting ? 8 : 0;
    const chaseFov = (portrait ? 68 : 58) + Math.min(14, speed * 0.28) + nitroFov;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.camMode === 0 ? chaseFov : portrait ? 72 : 65, 1 - Math.pow(0.02, dt));
    this.camera.updateProjectionMatrix();
    if (this.camMode === 1) {
      const eye = bike ? 1.35 : Math.min(1.45, this.vehicle.stats.height * 0.72);
      this.camera.position.copy(pos).add(new THREE.Vector3(0, eye, 0)).addScaledVector(back, bike ? 0.15 : -0.15);
      this.camera.lookAt(pos.clone().addScaledVector(back, -18).add(new THREE.Vector3(0, eye - 0.15, 0)));
    } else if (this.camMode === 2) {
      const target = pos.clone().addScaledVector(back, portrait ? 14 : 12).add(new THREE.Vector3(0, portrait ? 8 : 6.5, 0));
      this.camera.position.lerp(target, 0.08);
      this.camera.lookAt(pos.clone().add(new THREE.Vector3(0, 1.1, 0)));
    } else {
      const dist = bike ? (portrait ? 4.2 : 3.15) : portrait ? 8.6 : 6.8;
      const height = bike ? (portrait ? 1.85 : 1.28) : portrait ? 3.15 : 2.2;
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const target = pos.clone().addScaledVector(back, dist).add(new THREE.Vector3(0, height, 0));
      if (bike) target.addScaledVector(right, portrait ? 0.55 : 1.05);
      if (this.camera.position.distanceTo(target) > 24) this.camera.position.copy(target);
      else this.camera.position.lerp(target, 1 - Math.pow(0.0008, dt));
      const look = bike
        ? pos.clone().addScaledVector(back, -2.4).add(new THREE.Vector3(0, portrait ? 0.88 : 1.35, 0))
        : pos.clone().addScaledVector(back, portrait ? -11 : -7).add(new THREE.Vector3(0, portrait ? 0.7 : 1.15, 0));
      this.camera.lookAt(look);
      if (!bike) {
        const roll = THREE.MathUtils.clamp(-this.vehicle.steer * 0.35 - this.vehicle.body.angvel().y * 0.03, -0.08, 0.08);
        this.camera.rotateZ(roll);
      }
    }
  }

  private followSun(): void {
    if (!this.sun || !this.vehicle) return;
    const p = this.vehicle.visual.root.position;
    this.sun.target.position.set(p.x, p.y, p.z);
    this.sun.position.set(p.x + 28, p.y + 42, p.z + 16);
    this.sun.target.updateMatrixWorld();
  }

  private skyEnvironment(): THREE.Texture {
    if (this.skyEnv) return this.skyEnv;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x8fb4d4);
    envScene.add(new THREE.HemisphereLight(0xf4f7ff, 0x3d4a38, 1.4));
    const sun = new THREE.DirectionalLight(0xfff1d2, 2.2);
    sun.position.set(4, 8, 2);
    envScene.add(sun);
    this.skyEnv = pmrem.fromScene(envScene, 0.06).texture;
    pmrem.dispose();
    return this.skyEnv;
  }

  private applyHdri(hdri: THREE.DataTexture): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromEquirectangular(hdri).texture;
    this.scene.environment = env;
    this.scene.background = new THREE.Color(MAPS.jungle.sky);
    this.scene.backgroundIntensity = 1;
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
    const p = this.vehicle.visual.root.position;
    ctx.fillStyle = '#d4651a';
    ctx.beginPath();
    ctx.arc(((p.x - b.minX) / (b.maxX - b.minX)) * w, ((p.z - b.minZ) / (b.maxZ - b.minZ)) * h, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7ec8ff';
    for (const driver of this.ai) {
      const ap = driver.vehicle.visual.root.position;
      ctx.beginPath();
      ctx.arc(((ap.x - b.minX) / (b.maxX - b.minX)) * w, ((ap.z - b.minZ) / (b.maxZ - b.minZ)) * h, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private keepOnRoad(dt: number, throttle: number): void {
    if (!this.vehicle || !this.physics) return;
    const pos = this.vehicle.position();
    const ground = this.physics.groundBelow(pos.x, pos.y + 2, pos.z);
    const fell = pos.y < -8 || (ground != null && pos.y < ground - 2.5);
    if (fell) {
      this.resetCar();
      return;
    }
    const flipped = this.vehicle.upright() < 0.35;
    const slow = Math.abs(this.vehicle.speed()) < 1.2;
    if ((flipped || (slow && throttle > 0.4)) && this.running) this.stuckTime += dt;
    else this.stuckTime = Math.max(0, this.stuckTime - dt);
    if (flipped && this.stuckTime > 1.2) this.resetCar();
    else if (this.stuckTime > 2.4) this.hud.flashReset();
  }

  private resetCar(): void {
    if (!this.vehicle || !this.map || !this.physics) return;
    this.finishCrash();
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
    const ground = this.physics.groundBelow(best.x, best.y + 8, best.z) ?? best.y;
    this.vehicle.reset({ x: best.x, y: ground + 0.25, z: best.z, yaw });
    this.stuckTime = 0;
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
    const view = viewportSize();
    const q = QUALITY[this.qualityLevel];
    this.camera.aspect = view.w / view.h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio, this.pixelCap));
    this.renderer.setSize(view.w, view.h);
    this.post?.setSize(view.w, view.h);
    this.hud.syncReset(this.running);
    if (this.running) this.hud.showHud(true, this.vehicle?.stats.kind === 'bike');
  }
}
