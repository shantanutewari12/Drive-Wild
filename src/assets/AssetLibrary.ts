import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { CarId } from '../config/branding';
import type { AvatarId } from '../vehicles/Driver';

const BASE = import.meta.env.BASE_URL;
const asset = (path: string) => `${BASE}${path}`;

const car = (name: string) => ({
  high: asset(`assets/cars/${name}-lod0.glb`),
  low: asset(`assets/cars/${name}-lod1.glb`),
});

export const CAR_MODELS: Record<CarId, { high: string; low: string }> = {
  tharRoxx: car('offroad-4x4'),
  bolero: car('pickup'),
  raftaar: car('formula'),
  vajra: car('supercar'),
  agni: car('super-v1'),
  gulabo: car('coupe'),
  shikra: car('bike'),
};

const PEOPLE: Record<AvatarId, string> = {
  male: asset('assets/people/man.glb'),
  female: asset('assets/people/woman.glb'),
};

const CITY_MODELS = [
  'building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g',
  'building-h', 'building-i', 'building-j', 'building-k', 'building-l', 'building-m', 'building-n',
  'building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d', 'building-skyscraper-e',
  'detail-awning', 'detail-parasol-a', 'road-straight', 'road-crossroad', 'road-intersection', 'road-bridge',
  'road-bend', 'light-curved', 'traffic-light', 'road-sign-street', 'bridge-pillar',
];

const TREE_MODELS = ['nature/CommonTree_1', 'nature/CommonTree_2', 'nature/PineTree_1', 'nature/Bush_1', 'nature/Rock_1'];

const JUNGLE_MODELS = [
  'nature/CommonTree_1', 'nature/CommonTree_2', 'nature/CommonTree_3', 'nature/CommonTree_5',
  'nature/PineTree_1', 'nature/PineTree_3', 'nature/Willow_2', 'nature/BirchTree_2',
  'nature/Bush_1', 'nature/Bush_2', 'nature/BushBerries_1', 'nature/Grass', 'nature/Grass_2',
  'nature/Plant_1', 'nature/Plant_3', 'nature/Flowers', 'nature/Rock_1', 'nature/Rock_3',
  'nature/Rock_5', 'nature/Rock_Moss_2', 'nature/Rock_Moss_4', 'nature/TreeStump_Moss', 'nature/WoodLog_Moss',
  'buildings/Tent', 'buildings/House_3', 'buildings/Fence', 'buildings/Bonfire',
];

export interface PbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

class AssetLibrary {
  cars = new Map<CarId, { high: THREE.Group; low: THREE.Group }>();
  people: Partial<Record<AvatarId, THREE.Group>> = {};
  hdri: THREE.DataTexture | null = null;
  mud: PbrSet | null = null;
  forest: PbrSet | null = null;
  models = new Map<string, THREE.Group>();
  jungleReady = false;
  cityReady = false;
  treesReady = false;

  private gltf: GLTFLoader | null = null;
  private tex = new THREE.TextureLoader();
  private pending = new Map<string, Promise<unknown>>();

  prepare(renderer: THREE.WebGLRenderer): void {
    if (this.gltf) return;
    const ktx2 = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
    this.gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  }

  /** Load only the rider and the chosen vehicle, so the menu can appear quickly. */
  async loadStart(carId: CarId, hd: boolean, onProgress: (p: number, text: string) => void): Promise<void> {
    const jobs = [
      this.ensurePerson('male', onProgress),
      this.ensurePerson('female', onProgress),
      this.ensureCar(carId, hd, onProgress),
    ];
    await Promise.all(jobs);
  }

  async ensurePerson(id: AvatarId, onProgress?: (p: number, text: string) => void): Promise<void> {
    if (this.people[id]) return;
    this.people[id] = fitPerson(await this.loadGltf(PEOPLE[id], onProgress));
  }

  async ensureCar(id: CarId, hd: boolean, onProgress?: (p: number, text: string) => void): Promise<void> {
    const paths = CAR_MODELS[id];
    const have = this.cars.get(id);
    if (have && (!hd || have.high !== have.low)) return;
    const low = have?.low ?? (await this.loadGltf(paths.low, onProgress));
    const high = hd ? await this.loadGltf(paths.high, onProgress) : low;
    this.cars.set(id, { high, low });
  }

  async ensureJungle(onProgress?: (p: number, text: string) => void): Promise<void> {
    if (this.jungleReady) return;
    const rgbe = new RGBELoader();
    this.hdri = await rgbe.loadAsync(asset('assets/hdri/rainforest_trail_1k.hdr'));
    this.hdri.mapping = THREE.EquirectangularReflectionMapping;
    onProgress?.(0.2, 'Loaded rainforest sky');
    const [mudDiff, mudNor, mudRough, forestDiff, forestNor, forestRough] = await Promise.all([
      this.loadTex(asset('assets/textures/mud_diff.jpg'), true),
      this.loadTex(asset('assets/textures/mud_nor.jpg'), false),
      this.loadTex(asset('assets/textures/mud_rough.jpg'), false),
      this.loadTex(asset('assets/textures/forest_diff.jpg'), true),
      this.loadTex(asset('assets/textures/forest_nor.jpg'), false),
      this.loadTex(asset('assets/textures/forest_rough.jpg'), false),
    ]);
    this.mud = { map: mudDiff, normalMap: mudNor, roughnessMap: mudRough };
    this.forest = { map: forestDiff, normalMap: forestNor, roughnessMap: forestRough };
    onProgress?.(0.45, 'Loaded jungle ground');
    let done = 0;
    await Promise.all(
      JUNGLE_MODELS.map(async (name) => {
        const scene = await this.loadGltf(asset(`assets/${name}.glb`));
        this.models.set(name.split('/').pop()!, scene);
        done++;
        onProgress?.(0.45 + (done / JUNGLE_MODELS.length) * 0.55, 'Loading jungle scenery');
      }),
    );
    this.jungleReady = true;
  }

  async ensureTrees(onProgress?: (p: number, text: string) => void): Promise<void> {
    if (this.treesReady || this.jungleReady) {
      this.treesReady = true;
      return;
    }
    let done = 0;
    await Promise.all(
      TREE_MODELS.map(async (name) => {
        const scene = await this.loadGltf(asset(`assets/${name}.glb`));
        this.models.set(name.split('/').pop()!, scene);
        done++;
        onProgress?.(done / TREE_MODELS.length, 'Loading trees');
      }),
    );
    this.treesReady = true;
  }

  async ensureCity(onProgress?: (p: number, text: string) => void): Promise<void> {
    if (this.cityReady) return;
    await this.ensureTrees();
    let done = 0;
    await Promise.all(
      CITY_MODELS.map(async (name) => {
        const scene = await this.loadGltf(asset(`assets/city/${name}.glb`));
        this.models.set(name, scene);
        done++;
        onProgress?.(done / CITY_MODELS.length, 'Loading city');
      }),
    );
    this.cityReady = true;
  }

  private loadGltf(url: string, onProgress?: (p: number, text: string) => void): Promise<THREE.Group> {
    const existing = this.pending.get(url) as Promise<THREE.Group> | undefined;
    if (existing) return existing;
    const job = this.gltf!.loadAsync(url).then((file) => {
      file.scene.animations = file.animations;
      onProgress?.(1, `Loaded ${url.split('/').pop()}`);
      return file.scene;
    });
    this.pending.set(url, job);
    return job;
  }

  private async loadTex(url: string, srgb: boolean): Promise<THREE.Texture> {
    const map = await this.tex.loadAsync(url);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.anisotropy = 8;
    return map;
  }
}

/** Quaternius riders load about 4.8 m tall. Scale them to a real standing height. */
function fitPerson(scene: THREE.Group): THREE.Group {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const height = Math.max(0.001, box.max.y - box.min.y);
  const scale = 1.72 / height;
  scene.scale.setScalar(scale);
  scene.position.y -= box.min.y * scale;
  scene.updateMatrixWorld(true);
  return scene;
}

export const assets = new AssetLibrary();

export function cloneModel(name: string): THREE.Group {
  const src = assets.models.get(name);
  if (!src) throw new Error(`Missing model ${name}`);
  return src.clone(true);
}
