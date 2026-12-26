// One save per device, in localStorage. No accounts, no server.
import type { Bond } from '../game/bonds';

const KEY = 'toblee:v1';
export interface Save {
  name: string; day: number; streak: number; honey: number;
  friends: Record<string, number>; laws: string[]; places: string[];
  /** How each bee feels about you, by bee id. */
  bonds: Record<string, Bond>; popped: number; stripe: number; seenIntro: boolean;
  settings: { quality: string; sound: boolean; invert: boolean; sens: number; drift: boolean; pov: boolean; buzz: boolean };
}
const fresh = (): Save => ({
  name: '', day: 1, streak: 0, honey: 0, friends: {}, laws: [], places: [], bonds: {}, popped: 0, stripe: 0, seenIntro: false,
  settings: { quality: 'auto', sound: true, invert: false, sens: 1, drift: false, pov: false, buzz: false },
});
function load(): Save {
  const f = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    return { ...f, ...raw, settings: { ...f.settings, ...raw.settings } };
  } catch {
    return f;
  }
}
export const save: Save = load();
export function persist(): void {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ }
}
export function wipe(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to remove */ }
}
