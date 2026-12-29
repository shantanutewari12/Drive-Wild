export type MapId = 'test' | 'jungle' | 'city' | 'village' | 'moon';

export interface MapConfig {
  id: MapId;
  name: string;
  gravity: number;
  rain: boolean;
  fog: boolean;
  night: boolean;
  sky: number;
  fogColor: number;
  fogDensity: number;
  ambient: number;
  sunColor: number;
  sunIntensity: number;
  grade: { lift: [number, number, number]; gamma: [number, number, number]; gain: [number, number, number]; saturation: number };
  laps: number;
}

export const MAPS: Record<MapId, MapConfig> = {
  test: {
    id: 'test',
    name: 'Test Track',
    gravity: -9.81,
    rain: false,
    fog: true,
    night: false,
    sky: 0x8fb4d4,
    fogColor: 0xb7c9d6,
    fogDensity: 0.008,
    ambient: 0.7,
    sunColor: 0xfff2d6,
    sunIntensity: 2.2,
    grade: { lift: [0.0, 0.0, 0.02], gamma: [1, 1, 1], gain: [1.02, 1.0, 0.98], saturation: 1.05 },
    laps: 3,
  },
  jungle: {
    id: 'jungle',
    name: 'Jungle',
    gravity: -9.81,
    rain: true,
    fog: true,
    night: false,
    sky: 0x6d8a62,
    fogColor: 0x7a9170,
    fogDensity: 0.011,
    ambient: 0.45,
    sunColor: 0xfff1d2,
    sunIntensity: 2.1,
    grade: { lift: [0.01, 0.025, 0.0], gamma: [0.96, 1.0, 0.94], gain: [1.02, 1.06, 0.94], saturation: 1.18 },
    laps: 3,
  },
  city: {
    id: 'city',
    name: 'City Night',
    gravity: -9.81,
    rain: true,
    fog: true,
    night: true,
    sky: 0x070814,
    fogColor: 0x14182a,
    fogDensity: 0.006,
    ambient: 0.62,
    sunColor: 0xb7c4ee,
    sunIntensity: 1.15,
    grade: { lift: [0.02, 0.0, 0.05], gamma: [1.05, 0.98, 1.1], gain: [1.1, 0.95, 1.2], saturation: 1.25 },
    laps: 3,
  },
  village: {
    id: 'village',
    name: 'Village',
    gravity: -9.81,
    rain: true,
    fog: true,
    night: false,
    sky: 0xc9b48a,
    fogColor: 0xd2c2a0,
    fogDensity: 0.012,
    ambient: 0.65,
    sunColor: 0xffe0a8,
    sunIntensity: 2.0,
    grade: { lift: [0.03, 0.02, 0.0], gamma: [1.02, 1.0, 0.94], gain: [1.08, 1.02, 0.9], saturation: 1.1 },
    laps: 3,
  },
  moon: {
    id: 'moon',
    name: 'Moon',
    gravity: -1.62,
    rain: false,
    fog: false,
    night: true,
    sky: 0x020208,
    fogColor: 0x020208,
    fogDensity: 0.0,
    ambient: 0.28,
    sunColor: 0xfff6e8,
    sunIntensity: 2.6,
    grade: { lift: [0.0, 0.0, 0.02], gamma: [1.0, 1.0, 1.05], gain: [1.05, 1.04, 1.1], saturation: 0.85 },
    laps: 3,
  },
};
