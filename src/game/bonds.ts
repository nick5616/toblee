// What the other bees make of you. Every bee keeps its own tally of things
// that really happened between you, and both the friendship level and the
// thought it has about you come out of that tally. Saved per device.
import type { Bee } from '../bees/brain';
import { clamp } from '../core/math';

export interface Bond { t: number; talks: number; flew: number; framed: number; good: number; bad: number; day: number; today: number }
export const newBond = (): Bond => ({ t: 0.25, talks: 0, flew: 0, framed: 0, good: 0, bad: 0, day: 0, today: 0 });

const STEPS = [0.25, 0.36, 0.55, 0.78, 1];
export const TIERS = ['has not met you', 'knows your name', 'a friend', 'a good friend', 'would hold a corner for you'];
/** 0 stranger to 4, and how far along to the next. */
export function tier(b: Bond): { n: number; name: string; next: number } {
  if (!b.talks && !b.framed) return { n: 0, name: TIERS[0], next: 0 };
  const n = b.t >= STEPS[3] ? 4 : b.t >= STEPS[2] ? 3 : b.t >= STEPS[1] ? 2 : 1;
  return { n, name: TIERS[n], next: n === 4 ? 1 : clamp((b.t - STEPS[n - 1]) / (STEPS[n] - STEPS[n - 1])) };
}
/** What this bee would say about you if you were not there. */
export function thought(b: Bee): string {
  const o = b.bond, shy = b.trait.bold < 0.35, warm = b.trait.social > 0.6;
  if (!o.talks && !o.framed) return 'Has seen you around. Has not said anything about it.';
  if (o.framed) return shy ? 'You held a corner next to me and I was not even scared. I was a bit scared.' : 'You held a corner with me. I do not forget corners.';
  if (o.bad > o.good) return 'Your dance sent me to flowers with nothing in them. I am sure you meant well.';
  if (o.good >= 2) return 'When you say there are flowers, there are flowers. That is rarer than you would think.';
  if (o.good) return 'You were right about that patch. I told people it was my idea.';
  if (o.flew >= 2) return warm ? 'My favourite way to go anywhere is next to you.' : 'You fly at a sensible speed. I notice these things.';
  if (o.flew) return 'We flew together and nothing bad happened. I would do it again.';
  if (o.talks >= 5) return warm ? 'You always stop to say hi. I have started taking the long way in case.' : 'You stop and say hi every time. I pretend to be busy. I am not busy.';
  if (o.talks >= 2) return shy ? 'You are quiet to be near. Good quiet, not the other kind.' : 'You came back to talk again. Most bees only do that by accident.';
  return shy ? 'You came right up to me. I am still thinking about it.' : warm ? 'New friend. Good corners. I have decided.' : 'Seems all right. Three sides, two eyes, no complaints.';
}

export const RANKS: [string, number][] = [['Hatchling', 0], ['House bee', 25], ['Fanner', 70], ['Forager', 140], ['Scout', 250], ['Dancer', 400], ['Keeper', 600], ['Elder', 900]];
export function rank(honey: number): { n: number; name: string; next: number; left: number } {
  let n = 0; while (n < RANKS.length - 1 && honey >= RANKS[n + 1][1]) n++;
  const top = n === RANKS.length - 1, a = RANKS[n][1], b = top ? a + 1 : RANKS[n + 1][1];
  return { n, name: RANKS[n][0], next: top ? 1 : clamp((honey - a) / (b - a)), left: top ? 0 : Math.ceil(b - honey) };
}
/** Four little pyramids, filled as far as the friendship goes. */
export function pips(b: Bond): string {
  const t = tier(b);
  return `<span class="pips" aria-label="${t.name}">${[1, 2, 3, 4].map((i) => `<i style="--f:${i <= t.n ? 100 : i === t.n + 1 && t.n ? Math.round(t.next * 100) : 0}%"></i>`).join('')}</span>`;
}
