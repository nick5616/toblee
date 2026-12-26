// Three tiers, picked once from the device. Shader-shaping choices never
// change mid-session (recompiling froze Lodestone for seconds on Windows), so
// the only live knobs are render scale and how many grass blades are drawn.
export type Tier = 'low' | 'medium' | 'high';
export interface Quality {
  tier: Tier; dpr: number; near: number; far: number; shadow: number;
  msaa: number; rays: boolean; motes: number; fur: number; leaves: number;
}
const TIERS: Record<Tier, Quality> = {
  low: { tier: 'low', dpr: 1.25, near: 15000, far: 9000, shadow: 0, msaa: 0, rays: false, motes: 350, fur: 8, leaves: 170 },
  medium: { tier: 'medium', dpr: 1.5, near: 32000, far: 18000, shadow: 1024, msaa: 2, rays: true, motes: 600, fur: 10, leaves: 260 },
  high: { tier: 'high', dpr: 1.75, near: 80000, far: 42000, shadow: 2048, msaa: 4, rays: true, motes: 1100, fur: 14, leaves: 420 },
};
export const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function pickQuality(setting: string): Quality {
  if (setting === 'low' || setting === 'medium' || setting === 'high') return TIERS[setting];
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (isTouch()) return cores >= 6 && mem >= 4 ? TIERS.medium : TIERS.low;
  return cores >= 8 && mem >= 8 ? TIERS.high : TIERS.medium;
}
