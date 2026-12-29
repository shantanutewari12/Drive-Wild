import type { CarId } from '../config/branding';
import type { MapId } from '../config/maps';
import type { QualityLevel } from '../config/quality';
import { DEFAULT_CAR, DEFAULT_PAINT } from '../config/cars';

const KEY = 'drivewild-save-v1';

export interface SaveData {
  carId: CarId;
  paintId: string;
  quality: QualityLevel | 'auto';
  tilt: boolean;
  bestLaps: Partial<Record<MapId, number>>;
}

const defaults = (): SaveData => ({
  carId: DEFAULT_CAR,
  paintId: DEFAULT_PAINT,
  quality: 'auto',
  tilt: false,
  bestLaps: {},
});

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return { ...defaults(), ...JSON.parse(raw) };
  } catch {
    return defaults();
  }
}

export function writeSave(data: SaveData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function saveBestLap(mapId: MapId, time: number): boolean {
  const data = loadSave();
  const prev = data.bestLaps[mapId];
  if (prev != null && prev <= time) return false;
  data.bestLaps[mapId] = time;
  writeSave(data);
  return true;
}
