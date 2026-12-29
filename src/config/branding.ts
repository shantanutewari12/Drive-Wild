/** Display names and optional logo paths. Change these without touching game code. */
export const BRANDING = {
  gameTitle: 'Drive Wild',
  studio: 'Drive Wild',
  cars: {
    tharRoxx: { name: 'Thar Roxx', logo: '' },
    bolero: { name: 'Land Rover', logo: '' },
    raftaar: { name: 'McLaren', logo: '' },
    vajra: { name: 'Aston Martin', logo: '' },
    agni: { name: 'Jaguar', logo: '' },
    gulabo: { name: 'Mini', logo: '' },
    shikra: { name: 'Triumph', logo: '' },
  },
} as const;

export type CarId = keyof typeof BRANDING.cars;
