export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  bloomStrength: number;
  bloomRadius: number;
  reflections: boolean;
  reflectionScale: number;
  volumetricFog: boolean;
  fogSteps: number;
  rainCount: number;
  treeCount: number;
  anisotropy: number;
  antialias: boolean;
  ao: boolean;
  aoSamples: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: {
    level: 'low',
    pixelRatio: 1,
    shadows: false,
    shadowMapSize: 512,
    bloom: false,
    bloomStrength: 0.22,
    bloomRadius: 0.2,
    reflections: true,
    reflectionScale: 0.16,
    volumetricFog: true,
    fogSteps: 5,
    rainCount: 180,
    treeCount: 80,
    anisotropy: 1,
    antialias: false,
    ao: false,
    aoSamples: 4,
  },
  medium: {
    level: 'medium',
    pixelRatio: 1.15,
    shadows: true,
    shadowMapSize: 768,
    bloom: true,
    bloomStrength: 0.55,
    bloomRadius: 0.4,
    reflections: true,
    reflectionScale: 0.28,
    volumetricFog: true,
    fogSteps: 8,
    rainCount: 520,
    treeCount: 160,
    anisotropy: 4,
    antialias: true,
    ao: true,
    aoSamples: 6,
  },
  high: {
    level: 'high',
    pixelRatio: 1.2,
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    bloomStrength: 0.75,
    bloomRadius: 0.5,
    reflections: true,
    reflectionScale: 0.38,
    volumetricFog: true,
    fogSteps: 10,
    rainCount: 420,
    treeCount: 280,
    anisotropy: 8,
    antialias: true,
    ao: true,
    aoSamples: 8,
  },
};

export function detectQuality(): QualityLevel {
  const mobileUa = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const mobile = mobileUa || touch;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const renderer = gl ? String(gl.getParameter(gl.RENDERER) || '') : '';
  const weakGpu = /mali-4|adreno 3|intel hd 4|swiftshader/i.test(renderer);

  if (weakGpu || mem <= 2 || cores <= 2) return 'low';
  if (mobile || mem <= 4 || cores <= 4) return 'medium';
  if (mem <= 6 || cores <= 6) return 'medium';
  return 'high';
}
