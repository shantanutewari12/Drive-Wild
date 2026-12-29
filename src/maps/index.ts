import type { MapId } from '../config/maps';
import type { MapBuilder } from './types';
import { buildTestTrack } from './testTrack';
import { buildJungle } from './jungle';
import { buildCity } from './city';
import { buildVillage } from './village';
import { buildMoon } from './moon';

export const MAP_BUILDERS: Record<MapId, MapBuilder> = {
  test: buildTestTrack,
  jungle: buildJungle,
  city: buildCity,
  village: buildVillage,
  moon: buildMoon,
};
