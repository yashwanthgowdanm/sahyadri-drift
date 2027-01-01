export type QualityId = 'low' | 'medium' | 'high';
export interface Quality { id: QualityId; name: string; note: string; dpr: number; /** most pixels drawn, whatever the window size */ pixels: number; lite: boolean; taps: number; mirror: boolean; shadow: number; range: number; samples: number; steps: number; ao: number; bloom: number; blur: number; trees: number; grass: number; lod: number; grassDist: number; rain: number; puffs: number; sky: number }
export const QUALITY: Record<QualityId, Quality> = {
  low: { id: 'low', name: 'Low', note: 'Built-in graphics and phones', dpr: 0.9, pixels: 0.95e6, lite: true, taps: 2, mirror: false, shadow: 1024, range: 42, samples: 0, steps: 6, ao: 0.8, bloom: 0, blur: 0, trees: 0.55, grass: 0.3, lod: 42, grassDist: 34, rain: 900, puffs: 120, sky: 1024 },
  medium: { id: 'medium', name: 'Medium', note: 'Most desktops', dpr: 1, pixels: 2.1e6, lite: false, taps: 2, mirror: true, shadow: 2048, range: 58, samples: 2, steps: 8, ao: 1, bloom: 0.1, blur: 0.35, trees: 0.85, grass: 0.65, lod: 62, grassDist: 48, rain: 1700, puffs: 220, sky: 2048 },
  high: { id: 'high', name: 'High', note: 'Gaming graphics cards', dpr: 1.75, pixels: 5e6, lite: false, taps: 4, mirror: true, shadow: 3072, range: 72, samples: 4, steps: 16, ao: 1, bloom: 0.12, blur: 0.45, trees: 1.15, grass: 1, lod: 84, grassDist: 62, rain: 2600, puffs: 320, sky: 2048 },
};
