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
    bloom: true,
    bloomStrength: 0.35,
    bloomRadius: 0.3,
    reflections: true,
    reflectionScale: 0.25,
    volumetricFog: true,
    fogSteps: 8,
    rainCount: 400,
    treeCount: 80,
    anisotropy: 1,
    antialias: false,
    ao: true,
    aoSamples: 6,
  },
  medium: {
    level: 'medium',
    pixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    bloomStrength: 0.55,
    bloomRadius: 0.4,
    reflections: true,
    reflectionScale: 0.45,
    volumetricFog: true,
    fogSteps: 14,
    rainCount: 900,
    treeCount: 160,
    anisotropy: 4,
    antialias: true,
    ao: true,
    aoSamples: 10,
  },
  high: {
    level: 'high',
    pixelRatio: 1.75,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.75,
    bloomRadius: 0.5,
    reflections: true,
    reflectionScale: 0.7,
    volumetricFog: true,
    fogSteps: 22,
    rainCount: 1600,
    treeCount: 280,
    anisotropy: 8,
    antialias: true,
    ao: true,
    aoSamples: 16,
  },
};

export function detectQuality(): QualityLevel {
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const renderer = gl ? String(gl.getParameter(gl.RENDERER) || '') : '';
  const weakGpu = /mali-4|adreno 3|intel hd 4|swiftshader/i.test(renderer);

  if (mobile || weakGpu || mem <= 3 || cores <= 4) return 'low';
  if (mem <= 6 || cores <= 6) return 'medium';
  return 'high';
}
