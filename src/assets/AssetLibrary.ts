import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { CarId } from '../config/branding';

const BASE = import.meta.env.BASE_URL;
const asset = (path: string) => `${BASE}${path}`;

export const CAR_MODELS: Record<CarId, { high: string; low: string }> = {
  tharRoxx: { high: asset('assets/cars/offroad-4x4-lod0.glb'), low: asset('assets/cars/offroad-4x4-lod1.glb') },
  thar3: { high: asset('assets/cars/hatchback-lod0.glb'), low: asset('assets/cars/hatchback-lod1.glb') },
  scorpioN: { high: asset('assets/cars/military-lod0.glb'), low: asset('assets/cars/military-lod1.glb') },
  xuv700: { high: asset('assets/cars/suv-lod0.glb'), low: asset('assets/cars/suv-lod1.glb') },
  bolero: { high: asset('assets/cars/pickup-lod0.glb'), low: asset('assets/cars/pickup-lod1.glb') },
};

export const JUNGLE_ASSETS = [
  'assets/cars/offroad-4x4-lod0.glb',
  'assets/cars/offroad-4x4-lod1.glb',
  'assets/cars/hatchback-lod0.glb',
  'assets/cars/hatchback-lod1.glb',
  'assets/cars/military-lod0.glb',
  'assets/cars/military-lod1.glb',
  'assets/cars/suv-lod0.glb',
  'assets/cars/suv-lod1.glb',
  'assets/cars/pickup-lod0.glb',
  'assets/cars/pickup-lod1.glb',
  'assets/hdri/rainforest_trail_1k.hdr',
  'assets/textures/mud_diff.jpg',
  'assets/textures/mud_nor.jpg',
  'assets/textures/mud_rough.jpg',
  'assets/textures/forest_diff.jpg',
  'assets/textures/forest_nor.jpg',
  'assets/textures/forest_rough.jpg',
  'assets/nature/CommonTree_1.glb',
  'assets/nature/CommonTree_2.glb',
  'assets/nature/CommonTree_3.glb',
  'assets/nature/CommonTree_5.glb',
  'assets/nature/PineTree_1.glb',
  'assets/nature/PineTree_3.glb',
  'assets/nature/Willow_2.glb',
  'assets/nature/BirchTree_2.glb',
  'assets/nature/Bush_1.glb',
  'assets/nature/Bush_2.glb',
  'assets/nature/BushBerries_1.glb',
  'assets/nature/Grass.glb',
  'assets/nature/Grass_2.glb',
  'assets/nature/Plant_1.glb',
  'assets/nature/Plant_3.glb',
  'assets/nature/Flowers.glb',
  'assets/nature/Rock_1.glb',
  'assets/nature/Rock_3.glb',
  'assets/nature/Rock_5.glb',
  'assets/nature/Rock_Moss_2.glb',
  'assets/nature/Rock_Moss_4.glb',
  'assets/nature/TreeStump_Moss.glb',
  'assets/nature/WoodLog_Moss.glb',
  'assets/buildings/Tent.glb',
  'assets/buildings/House_3.glb',
  'assets/buildings/Fence.glb',
  'assets/buildings/Bonfire.glb',
  'basis/basis_transcoder.js',
  'basis/basis_transcoder.wasm',
].map(asset);

export interface PbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

class AssetLibrary {
  cars = new Map<CarId, { high: THREE.Group; low: THREE.Group }>();
  hdri: THREE.DataTexture | null = null;
  mud: PbrSet | null = null;
  forest: PbrSet | null = null;
  models = new Map<string, THREE.Group>();
  ready = false;

  async load(renderer: THREE.WebGLRenderer, onProgress: (p: number, text: string) => void): Promise<void> {
    if (this.ready) return;
    const ktx2 = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
    const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
    const tex = new THREE.TextureLoader();
    const rgbe = new RGBELoader();
    const total = JUNGLE_ASSETS.length;
    let done = 0;
    const tick = (label: string) => {
      done++;
      onProgress(done / total, label);
    };

    const loadGltf = async (url: string) => {
      const file = await gltf.loadAsync(url);
      tick(`Loaded ${url.split('/').pop()}`);
      return file.scene;
    };
    const loadTex = async (url: string, srgb: boolean) => {
      const map = await tex.loadAsync(url);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      map.anisotropy = 8;
      tick(`Loaded ${url.split('/').pop()}`);
      return map;
    };

    for (const id of Object.keys(CAR_MODELS) as CarId[]) {
      const paths = CAR_MODELS[id];
      this.cars.set(id, {
        high: await loadGltf(paths.high),
        low: await loadGltf(paths.low),
      });
    }
    this.hdri = await rgbe.loadAsync(asset('assets/hdri/rainforest_trail_1k.hdr'));
    this.hdri.mapping = THREE.EquirectangularReflectionMapping;
    tick('Loaded rainforest sky');

    this.mud = {
      map: await loadTex(asset('assets/textures/mud_diff.jpg'), true),
      normalMap: await loadTex(asset('assets/textures/mud_nor.jpg'), false),
      roughnessMap: await loadTex(asset('assets/textures/mud_rough.jpg'), false),
    };
    this.forest = {
      map: await loadTex(asset('assets/textures/forest_diff.jpg'), true),
      normalMap: await loadTex(asset('assets/textures/forest_nor.jpg'), false),
      roughnessMap: await loadTex(asset('assets/textures/forest_rough.jpg'), false),
    };

    const modelUrls = JUNGLE_ASSETS.filter((url) => url.includes('/nature/') || url.includes('/buildings/'));
    for (const url of modelUrls) {
      const scene = await loadGltf(url);
      const key = url.split('/').pop()!.replace('.glb', '');
      this.models.set(key, scene);
    }
    this.ready = true;
  }
}

export const assets = new AssetLibrary();

export function cloneModel(name: string): THREE.Group {
  const src = assets.models.get(name);
  if (!src) throw new Error(`Missing model ${name}`);
  return src.clone(true);
}
