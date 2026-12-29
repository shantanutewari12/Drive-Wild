import type { CarId } from '../config/branding';
import { CARS, DEFAULT_CAR, paintFor } from '../config/cars';
import type { MapId } from '../config/maps';
import type { QualityLevel } from '../config/quality';
import type { AvatarId } from '../vehicles/Driver';

const KEY = 'drivewild-save-v1';

export interface SaveData {
  carId: CarId;
  paintId: string;
  avatar: AvatarId;
  quality: QualityLevel | 'auto';
  tilt: boolean;
  bestLaps: Partial<Record<MapId, number>>;
}

const defaults = (): SaveData => ({
  carId: DEFAULT_CAR,
  paintId: CARS[DEFAULT_CAR].paints[0].id,
  avatar: 'male',
  quality: 'auto',
  tilt: false,
  bestLaps: {},
});

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = { ...defaults(), ...JSON.parse(raw) } as SaveData;
    if (!(data.carId in CARS)) data.carId = DEFAULT_CAR;
    data.paintId = paintFor(CARS[data.carId], data.paintId).id;
    if (data.avatar !== 'female') data.avatar = 'male';
    return data;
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
