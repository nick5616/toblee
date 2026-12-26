// The map. Hives, regions and the handful of things worth flying to.
import * as THREE from 'three';
import { smooth } from '../core/math';

export const WORLD = 960; // the wind turns you back past this
export const WATER = -15;
/** Centre to corner of a hive. The outside and the inside use the same number, so they are the same building. */
export const HIVE_R = 78;

export interface Region { id: string; name: string; x: number; z: number; r: number; tint: string; grass: number; species: number }
export const REGIONS: Region[] = [
  { id: 'gilt', name: 'The Gilt', x: 0, z: 0, r: 420, tint: '#e0992f', grass: 1, species: 0 },
  { id: 'ruby', name: 'Ruby Shelf', x: 560, z: -330, r: 330, tint: '#d9592c', grass: 0.8, species: 1 },
  { id: 'hush', name: 'Hush Valley', x: -540, z: -430, r: 350, tint: '#a57bcb', grass: 0.95, species: 2 },
  { id: 'hollow', name: 'Moonwick Hollow', x: -590, z: 440, r: 320, tint: '#33868f', grass: 0.7, species: 3 },
  { id: 'salt', name: 'The Salt', x: 500, z: 540, r: 330, tint: '#ecc9a8', grass: 0.3, species: 4 },
];
export const LAKE = { x: 90, z: -600, r: 190, name: 'Lake Cosine' };

export interface Species { name: string; value: number; petal: string; deep: string; pollen: string; size: number; tips: number; holds: number }
export const SPECIES: Species[] = [
  { name: 'gildbell', value: 1, petal: '#ffc52e', deep: '#f0721c', pollen: '#ffd23f', size: 11, tips: 6, holds: 4 },
  { name: 'rubywick', value: 2, petal: '#ff5a3c', deep: '#a3123a', pollen: '#ff7a45', size: 13, tips: 3, holds: 4 },
  { name: 'hushbell', value: 3, petal: '#b79bff', deep: '#5b2fae', pollen: '#d9b8ff', size: 14, tips: 6, holds: 4 },
  { name: 'moonwick', value: 5, petal: '#7ff0e2', deep: '#1a6f9c', pollen: '#a8fff2', size: 12, tips: 3, holds: 4 },
  { name: 'saltlily', value: 4, petal: '#fff1e2', deep: '#ff9fb0', pollen: '#ffffff', size: 15, tips: 3, holds: 4 },
  { name: 'sunflower', value: 1.5, petal: '#ffb400', deep: '#d4560c', pollen: '#ffcf4a', size: 21, tips: 0, holds: 9 },
];

export interface HiveDef {
  id: string; name: string; folk: string; x: number; z: number; r: number;
  wax: string; honey: string; base: string; stripe: string;
  /** Body shape of everyone born here: apex shift, height, length. */
  shape: [number, number, number];
  /** The hive's own triangle, as a 3x3 stretch of the regular one. */
  skew: [number, number, number, number]; // sx, sy, sz, shear
  queen: string; likes: number; perk: string; perkText: string; line: string;
}
export const HIVES: HiveDef[] = [
  { id: 'equila', name: 'Equila', folk: 'Equilaterals', x: 0, z: -70, r: HIVE_R, wax: '#c97a1e', honey: '#ffb01f', base: '#ffbf2b', stripe: '#3a1c0c',
    shape: [0, 1, 1], skew: [1, 1, 1, 0], queen: 'Queen Trine', likes: 0, perk: '', perkText: '', line: 'Home. Three equal sides and strong opinions about breakfast.' },
  { id: 'isosce', name: 'Isosce', folk: 'Isosceles', x: -600, z: -500, r: 70, wax: '#7d5bb5', honey: '#c9a2ff', base: '#d9b6ff', stripe: '#3b2468',
    shape: [0, 1.38, 0.9], skew: [0.78, 1.5, 0.78, 0], queen: 'Queen Lengthe', likes: 1, perk: 'Long Glide', perkText: 'You fly 18% faster.', line: 'Tall, elegant, two sides the same. They will mention it.' },
  { id: 'scalene', name: 'Scalene', folk: 'Scalenes', x: 640, z: -400, r: 70, wax: '#c2452d', honey: '#ff8a4c', base: '#ff9d6b', stripe: '#6b1230',
    shape: [0.42, 0.94, 1.05], skew: [1.2, 0.9, 0.85, 0.5], queen: 'Queen Askew', likes: 2, perk: 'Crooked Pockets', perkText: 'You carry 8 more pollen.', line: 'No two sides alike. Best parties on this face.' },
  { id: 'right', name: 'Rightangle', folk: 'Rights', x: 590, z: 610, r: 70, wax: '#c9a58a', honey: '#ffe3c2', base: '#fff0dc', stripe: '#8a5a52',
    shape: [-0.55, 1.05, 0.95], skew: [1, 1.05, 1, -0.75], queen: 'Queen Hypotenuse', likes: 3, perk: 'The Shortest Path', perkText: 'Flying costs you half the nectar.', line: 'Ninety degrees, and never once wrong.' },
];
export const HOME = HIVES[0];

export interface Site { id: string; name: string; x: number; z: number; law: string }
export const SITES: Site[] = [
  { id: 'square', name: 'The Square', x: 250, z: 250, law: 'square' },
  { id: 'pi', name: 'Where Pi Leaks In', x: -640, z: 500, law: 'pi' },
];

/** Weight 0..1 of a region at a point. */
export const regionWeight = (r: Region, x: number, z: number) => 1 - smooth(r.r * 0.45, r.r * 1.05, Math.hypot(x - r.x, z - r.z));
export function regionAt(x: number, z: number): Region {
  let best = REGIONS[0], w = 0.4;
  for (let i = 1; i < REGIONS.length; i++) {
    const k = regionWeight(REGIONS[i], x, z);
    if (k > w) { w = k; best = REGIONS[i]; }
  }
  return best;
}
export const col = (hex: string) => new THREE.Color(hex);
