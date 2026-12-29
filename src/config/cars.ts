import type { CarId } from './branding';

export interface EngineSound {
  /** Engine note at idle and at the red line, in Hz. */
  idle: number;
  max: number;
  gears: number;
  wave: OscillatorType;
  /** Level of the note one octave below (the rumble). */
  sub: number;
  /** Tone filter at idle and at full throttle, in Hz. */
  bright: [number, number];
  /** Diesel-style knock, 0 to 1. */
  knock: number;
  /** Electric or turbo whine, 0 to 1. */
  whine: number;
}

export interface Paint {
  id: string;
  name: string;
  color: number;
}

export interface CarStats {
  id: CarId;
  type: string;
  kind: 'car' | 'bike';
  /** km/h without nitro */
  topSpeed: number;
  /** m/s² from standstill */
  accel: number;
  /** m/s² */
  brake: number;
  /** Tyre friction. A road tyre is about 1, a racing slick about 2. */
  grip: number;
  /** Largest front wheel angle in radians, used at parking speed. */
  steer: number;
  mass: number;
  /** Height of the centre of mass above the road, in metres. Keep it low. */
  com: number;
  /** How far the springs sink under the car's own weight, in metres. Bigger is softer. */
  sag: number;
  /** Extra load at top speed, as a multiple of the car's weight. */
  downforce: number;
  length: number;
  width: number;
  height: number;
  sound: EngineSound;
  paints: Paint[];
}

const paint = (id: string, name: string, color: number): Paint => ({ id, name, color });

export const CARS: Record<CarId, CarStats> = {
  tharRoxx: {
    id: 'tharRoxx', type: 'Off-road SUV', kind: 'car',
    topSpeed: 160, accel: 5.2, brake: 11, grip: 1.55, steer: 0.55, mass: 1950, com: 0.42, sag: 0.1, downforce: 0.15,
    length: 4.42, width: 1.87, height: 1.92,
    sound: { idle: 27, max: 105, gears: 5, wave: 'sawtooth', sub: 0.8, bright: [260, 900], knock: 0.25, whine: 0.04 },
    paints: [
      paint('olive', 'Jungle Olive', 0x3d5a32), paint('red', 'Trail Red', 0xa32020), paint('black', 'Night Black', 0x1a1c1e),
      paint('sand', 'Desert Sand', 0xc2a36b), paint('white', 'Pearl White', 0xe8e4dc),
    ],
  },
  bolero: {
    id: 'bolero', type: 'Pickup', kind: 'car',
    topSpeed: 140, accel: 4.3, brake: 10, grip: 1.45, steer: 0.52, mass: 1750, com: 0.42, sag: 0.11, downforce: 0.1,
    length: 5.3, width: 1.9, height: 1.82,
    sound: { idle: 22, max: 82, gears: 5, wave: 'square', sub: 0.9, bright: [220, 700], knock: 0.6, whine: 0 },
    paints: [
      paint('silver', 'Steel Silver', 0x9aa3ad), paint('white', 'Pearl White', 0xe8e4dc), paint('blue', 'Monsoon Blue', 0x1f4f8a),
      paint('brown', 'Mitti Brown', 0x6b4a32), paint('green', 'Farm Green', 0x2f6b45),
    ],
  },
  raftaar: {
    id: 'raftaar', type: 'Racing car', kind: 'car',
    topSpeed: 340, accel: 17, brake: 24, grip: 2.6, steer: 0.34, mass: 780, com: 0.26, sag: 0.03, downforce: 0.8,
    length: 5.5, width: 2.0, height: 0.95,
    sound: { idle: 78, max: 430, gears: 7, wave: 'sawtooth', sub: 0.25, bright: [900, 5200], knock: 0, whine: 0.08 },
    paints: [
      paint('redline', 'Redline', 0xc4121a), paint('electric', 'Electric Blue', 0x1646c8), paint('volt', 'Volt Yellow', 0xf2c500),
      paint('racegreen', 'Racing Green', 0x0c5a34), paint('stealth', 'Stealth Grey', 0x33383f),
    ],
  },
  vajra: {
    id: 'vajra', type: 'Supercar V12', kind: 'car',
    topSpeed: 305, accel: 12.5, brake: 17, grip: 2.05, steer: 0.42, mass: 1420, com: 0.32, sag: 0.045, downforce: 0.45,
    length: 4.6, width: 2.04, height: 1.14,
    sound: { idle: 48, max: 340, gears: 7, wave: 'sawtooth', sub: 0.35, bright: [700, 4200], knock: 0, whine: 0.12 },
    paints: [
      paint('thunder', 'Thunder Purple', 0x4b1d8f), paint('lime', 'Acid Lime', 0x86c20a), paint('pearl', 'Ice Pearl', 0xe6ecf2),
      paint('cyan', 'Bolt Cyan', 0x0aa5c4), paint('onyx', 'Onyx', 0x15171b),
    ],
  },
  agni: {
    id: 'agni', type: 'Supercar V8', kind: 'car',
    topSpeed: 290, accel: 11.5, brake: 16, grip: 1.95, steer: 0.45, mass: 1520, com: 0.34, sag: 0.05, downforce: 0.35,
    length: 4.72, width: 2.0, height: 1.26,
    sound: { idle: 31, max: 205, gears: 6, wave: 'sawtooth', sub: 1, bright: [420, 2400], knock: 0.12, whine: 0 },
    paints: [
      paint('ember', 'Ember Orange', 0xe0480c), paint('lava', 'Lava Red', 0xb00f16), paint('gold', 'Molten Gold', 0xc8932a),
      paint('ash', 'Ash Grey', 0x7c828a), paint('midnight', 'Midnight Blue', 0x122a5c),
    ],
  },
  gulabo: {
    id: 'gulabo', type: 'Pastel coupe', kind: 'car',
    topSpeed: 195, accel: 6.8, brake: 12, grip: 1.65, steer: 0.56, mass: 1150, com: 0.36, sag: 0.075, downforce: 0.15,
    length: 4.62, width: 1.72, height: 1.3,
    sound: { idle: 36, max: 175, gears: 5, wave: 'triangle', sub: 0.5, bright: [450, 1700], knock: 0, whine: 0.02 },
    paints: [
      paint('blush', 'Blush Pink', 0xf29bbb), paint('lavender', 'Lavender', 0xc3a6ea), paint('mint', 'Mint', 0x9fdcc2),
      paint('peach', 'Peach', 0xf8b99a), paint('sky', 'Baby Blue', 0xa3cdf0),
    ],
  },
  shikra: {
    id: 'shikra', type: 'Sports bike', kind: 'bike',
    topSpeed: 250, accel: 10.5, brake: 13, grip: 1.7, steer: 0.5, mass: 270, com: 0.34, sag: 0.05, downforce: 0.2,
    length: 2.05, width: 0.7, height: 1.1,
    sound: { idle: 52, max: 350, gears: 6, wave: 'square', sub: 0.3, bright: [700, 3400], knock: 0, whine: 0.03 },
    paints: [
      paint('white', 'Pearl White', 0xf2efe8), paint('red', 'Racing Red', 0xc01820), paint('blue', 'Hyper Blue', 0x1556c4),
      paint('green', 'Neon Green', 0x52c41a), paint('black', 'Night Black', 0x1c1e22),
    ],
  },
};

export const DEFAULT_CAR: CarId = 'tharRoxx';

export function paintFor(car: CarStats, paintId: string): Paint {
  return car.paints.find((p) => p.id === paintId) ?? car.paints[0];
}
