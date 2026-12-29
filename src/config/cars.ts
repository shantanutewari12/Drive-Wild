import type { CarId } from './branding';

export type BodyStyle = 'thar5' | 'thar3' | 'scorpio' | 'xuv' | 'bolero';

export interface CarStats {
  id: CarId;
  style: BodyStyle;
  maxSpeed: number;
  engineForce: number;
  brakeForce: number;
  grip: number;
  mass: number;
  steerAngle: number;
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  suspensionRest: number;
  rideHeight: number;
}

export const CARS: Record<CarId, CarStats> = {
  tharRoxx: {
    id: 'tharRoxx',
    style: 'thar5',
    maxSpeed: 58,
    engineForce: 4100,
    brakeForce: 150,
    grip: 10.6,
    mass: 1750,
    steerAngle: 0.36,
    length: 4.42,
    width: 1.87,
    height: 1.92,
    wheelRadius: 0.4,
    suspensionRest: 0.38,
    rideHeight: 0.52,
  },
  thar3: {
    id: 'thar3',
    style: 'thar3',
    maxSpeed: 54,
    engineForce: 3800,
    brakeForce: 140,
    grip: 10.2,
    mass: 1620,
    steerAngle: 0.38,
    length: 4.1,
    width: 1.8,
    height: 1.47,
    wheelRadius: 0.32,
    suspensionRest: 0.4,
    rideHeight: 0.54,
  },
  scorpioN: {
    id: 'scorpioN',
    style: 'scorpio',
    maxSpeed: 62,
    engineForce: 4500,
    brakeForce: 165,
    grip: 11.2,
    mass: 1900,
    steerAngle: 0.32,
    length: 4.9,
    width: 2.3,
    height: 2.05,
    wheelRadius: 0.47,
    suspensionRest: 0.34,
    rideHeight: 0.48,
  },
  xuv700: {
    id: 'xuv700',
    style: 'xuv',
    maxSpeed: 68,
    engineForce: 4900,
    brakeForce: 175,
    grip: 11.6,
    mass: 1820,
    steerAngle: 0.30,
    length: 4.65,
    width: 1.88,
    height: 1.7,
    wheelRadius: 0.36,
    suspensionRest: 0.3,
    rideHeight: 0.42,
  },
  bolero: {
    id: 'bolero',
    style: 'bolero',
    maxSpeed: 50,
    engineForce: 3500,
    brakeForce: 130,
    grip: 9.8,
    mass: 1680,
    steerAngle: 0.34,
    length: 5.3,
    width: 1.9,
    height: 1.82,
    wheelRadius: 0.39,
    suspensionRest: 0.36,
    rideHeight: 0.5,
  },
};

export const PAINTS = [
  { id: 'olive', name: 'Jungle Olive', color: 0x3d5a32 },
  { id: 'red', name: 'Trail Red', color: 0xa32020 },
  { id: 'white', name: 'Pearl White', color: 0xe8e4dc },
  { id: 'black', name: 'Night Black', color: 0x1a1c1e },
  { id: 'sand', name: 'Desert Sand', color: 0xc2a36b },
  { id: 'blue', name: 'Monsoon Blue', color: 0x1f4f8a },
  { id: 'orange', name: 'Sunset Orange', color: 0xd4651a },
  { id: 'silver', name: 'Steel Silver', color: 0x9aa3ad },
] as const;

export const DEFAULT_CAR: CarId = 'tharRoxx';
export const DEFAULT_PAINT = 'olive';
