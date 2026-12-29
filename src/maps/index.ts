import type { MapId } from '../config/maps';
import type { MapBuilder } from './types';
import { buildTestTrack } from './testTrack';
import { buildJungle } from './jungle';

export const MAP_BUILDERS: Partial<Record<MapId, MapBuilder>> = {
  test: buildTestTrack,
  jungle: buildJungle,
};
