/** Display names and optional logo paths. Change these without touching game code. */
export const BRANDING = {
  gameTitle: 'Drive Wild',
  studio: 'Drive Wild',
  cars: {
    tharRoxx: { name: 'Thar Roxx', logo: '' },
    thar3: { name: 'Thar 3-Door', logo: '' },
    scorpioN: { name: 'Scorpio-N', logo: '' },
    xuv700: { name: 'XUV700', logo: '' },
    bolero: { name: 'Bolero', logo: '' },
  },
} as const;

export type CarId = keyof typeof BRANDING.cars;
