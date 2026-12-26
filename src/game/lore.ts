// Everything anyone says, and the rules of this universe. Laws unlock when
// you bump into them, never as a lecture up front.
import { pick } from '../core/math';
import type { HiveDef } from '../world/places';

export interface Law { id: string; title: string; text: string }
export const LAWS: Law[] = [
  { id: 'atoms', title: 'An inside costs four corners', text: 'Where you come from, nature is stingy with skin, so drops and stars come out round. Here it is stingy with corners. Four is the fewest that can have an inside. So the atoms are pyramids, and so is the sun, more or less, and so are you.' },
  { id: 'upside', title: 'Legs go on top', text: 'Rain falls as small sharp pyramids, so flowers learned to hang face down. You visit them from underneath, holding on with all six legs. Whoever put legs on the bottom was not thinking about flowers.' },
  { id: 'charge', title: 'Flowers want you back', text: 'Flying strips charge out of the air, so you arrive positive. Flowers are negative. The pollen jumps across before you even touch it. (Where you come from, bees and flowers really do this too.)' },
  { id: 'hinge', title: 'Three hold, four fold', text: 'Atoms only touch at their corners, so every joint is a hinge. Three in a ring hold still. Four lie down flat. A comb cell with three walls stands up by itself. One with six would need somebody to hold it.' },
  { id: 'muscle', title: 'Moving is falling over', text: 'The firm parts of you are threes. The soft parts are fours, folding and being caught. A wingbeat is a square you are allowed to have for a moment.' },
  { id: 'float', title: 'Heavy air', text: 'The shell leaks, because everything here leaks a little. So the queen keeps pumping until the air weighs exactly as much as a Toblee. Then nobody falls and nobody rises, and you could sleep anywhere.' },
  { id: 'gap', title: 'The Gap', text: 'Five pyramids around one edge almost close the circle. They miss by 7.36 degrees. Every solid thing here has that sliver running through it, and charge settles in it like water in a crack. You feel it as direction.' },
  { id: 'pinch', title: 'How she makes lightning', text: 'Reach all the way around the Gap, squeeze it shut, and the charge has nowhere left to be. You are too small to get your legs around one. She is the only one here with the reach. That is the whole of what being queen is.' },
  { id: 'bowl', title: 'Down comes in four kinds', text: 'The planet is a pyramid, and so is its pull. All over this face, down is exactly the same way. Then you step across the edge and down is somewhere else, all at once. The mountains are there so nobody does it by accident.' },
  { id: 'air', title: 'The sky has four sides', text: 'Where you come from, air is wrapped around a planet like a ball, because the pull is the same from every side. Here the pull has corners, so the air does too: one big thin pyramid, sitting on a slightly smaller one. Even the giants made of nothing but gas have four corners.' },
  { id: 'fold', title: 'The Fold', text: 'A pyramid cannot spin. Spinning is a round thing to do. So the planet leans, a little further every hour, and the sun seems to cross the sky. When it has leaned as far as it can it tips onto its next face, all at once. Hold on to something.' },
  { id: 'round', title: 'The Round', text: 'A ball has to pay for infinitely many corners, and it never has enough, so it comes for yours. Its charge is spread so thin across all of them that there is nothing to feel. You only notice that everything else has gone quiet.' },
  { id: 'frame', title: 'Three make a frame', text: 'One bee is a point. Two are a line. Three are the smallest thing that cannot be bent. Put a frame around something smooth and it has to be somewhere, exactly. Then she can hit it.' },
  { id: 'square', title: 'Someone built a square once', text: 'It is still lying there. Nobody knows who, or what they thought would happen. The Rights hold a small service here every year.' },
  { id: 'pi', title: 'Where Pi leaks in', text: 'A perfect ring in the grass, and nothing grows inside it. In your universe pi is a number. Here it is an animal, and this is the hole it comes through.' },
  { id: 'sun', title: 'Too big to bow', text: 'Every flower hangs its head to hide from the rain except this one, which is too heavy and too proud. It meets the weather halfway, face tipped down, and every seed in it has three sides. They all agree about where the sun is.' },
  { id: 'word', title: 'Toblerone', text: 'Every Toblee hatches already knowing one word, and the word is Toblerone. Nobody has ever seen one. They agree that it is long, that it has a great many corners, that it comes from somewhere with mountains, and that it is sweet. They get a little quiet when they say it.' },
  { id: 'dance', title: 'Walking is talking', text: 'Lean into the angle, waggle for the distance, and everyone watching knows where you have been. A good dance moves more pollen than a good pair of wings.' },
  { id: 'fifth', title: 'The next one up', text: 'One corner is a point. Two make a line. Three hold still. Four have an inside. The queen says there is a fifth, in a direction she cannot point to, and that over there six hundred pyramids fit together perfectly, five to every edge, and nothing leaks at all.' },
  { id: 'thread', title: 'What she sees', text: 'Queen Trine says everything in this world is made of triangles: the honey, the hills, the light on your face. She says she counted. She says she can see the glass, and there is someone round-eyed on the other side of it.' },
];

export const BEE_NAMES = ['Trina', 'Cosina', 'Hypot', 'Delta', 'Apexa', 'Wedge', 'Euclid', 'Tessa', 'Prisma', 'Tangie', 'Sine', 'Acutie', 'Corner', 'Vertie', 'Nacho', 'Pyra', 'Gable', 'Samosa', 'Trill', 'Doric', 'Ramp', 'Peak', 'Tripod', 'Giza', 'Slice', 'Yield', 'Bermuda', 'Tepee', 'Rafter', 'Quill', 'Sierpa', 'Fern', 'Ridge', 'Scoot', 'Tilde', 'Theta', 'Pico', 'Lamina', 'Bevel', 'Zig', 'Zag', 'Cleat', 'Spire', 'Nib', 'Arrow', 'Facet', 'Chevy', 'Pitch', 'Dart', 'Vee'];
export const randomName = () => pick(BEE_NAMES);

export const REGION_LINES: Record<string, string> = {
  gilt: 'home grass, warm all day', ruby: 'red steps, rubywicks', hush: 'soft violet, hushbells', hollow: 'moonwicks, and quiet you should not trust', salt: 'white pyramids, saltlilies',
};

export const QUEEN: Record<string, { hello: string[]; quota: string[]; done: string[]; deep: string[] }> = {
  equila: {
    hello: ['There you are, {n}. I felt you in the tube.', '{n}. You smell like outside.', 'Come closer. The lightning is friendly. Mostly.'],
    quota: ['{q} drops today, {n}. You have {h}. I am not worried. I am a pyramid, I do not know how.', 'We need {q} from you before the Fold. You are at {h}.', '{h} of {q}. The comb is listening.'],
    done: ['{h} drops. You are done, and it is still light. Go be curious.', 'Enough honey. Go see who lives past the hills. Tell them I was here first.'],
    deep: [
      'You feel charge but you cannot make it. I can. It is only a matter of reach. I put four corners around the Gap and squeeze, and what was in it has to go somewhere. Usually it goes somewhere loud.',
      'I count things when I cannot sleep. Just now I counted {t} triangles. Not in the hive, {n}. In everything. Everything you can see from where you are.',
      'One corner is a point, two a line, three hold still, four have an inside. I think about five. There is a place where six hundred of us close up perfectly and nothing leaks. I can feel which way it is. I cannot turn that way.',
      'Do you know why I have one eye? Two eyes tell you how far away a thing is. One eye tells you that it is there. I find that is usually enough.',
      'You are not one thing, {n}. You are a great many small things that found a way of holding on. So is this hive. So, I suspect, is whoever is holding you.',
      'The Rounds are not wicked. They want to be finished, and there is no such thing. I would be hungry too.',
      'You want to know about Toblerone. Everybody does. I am the oldest thing on this face and I hatched knowing it too. I think it is what we would be if we were finished.',
      'You may have heard this is the second one. Nobody will tell me what happened in the first.',
      'There is someone behind the glass. They think they are being you. Wave with a wing. It is only polite.',
    ],
  },
  isosce: {
    hello: ['Oh. A short one. How charming.', 'Do stand up straight, {n}. As far as you can.'], quota: ['Bring us rubywick and we will like you quickly.', 'Our friendship is at {f}. It has excellent posture.'],
    done: ['You may call me Lengthe. The e is silent. So am I, usually.'], deep: ['Two sides the same, one side different. That is not a flaw, it is a base.', 'We bloom late here. The violet ones wait until they are sure.'],
  },
  scalene: {
    hello: ['HA. An Equilateral. Look at you, all the same on every side.', '{n}! Sit anywhere. Nothing is level.'], quota: ['Hushbell. We are mad for hushbell. Bring some, stay late.', 'You are {f} friendly with us. We made that number up, but it is accurate.'],
    done: ['You are crooked in here now. Taps thorax. Welcome.'], deep: ['No two of my sides agree and I have never once been bored.', 'Trine thinks in thirds. I think in whatever is left over.'],
  },
  right: {
    hello: ['Correct entrance. Well done.', 'You are {n}. That is correct.'], quota: ['We require moonwick. We know where it grows. We are not going there. Those two facts are related.', 'Friendship stands at {f}. We rounded nothing. We never round.'],
    done: ['You were right to come. It is the nicest thing we know how to say.'], deep: ['The square on my longest side equals the squares on the other two. We do not know what a square is. We just know it is true.', 'We measured the Gap. 7.36 degrees. Then we measured it again and cried a little.'],
  },
};
export const QUEEN_NEW = (d: HiveDef) => `${d.queen} has decided you are family. ${d.perk}: ${d.perkText}`;

/** They all know about it. They could not tell you how. */
export const TOBLERONE = [
  'Do you ever just think about Toblerone?',
  'My egg-mother used to say, be good and you will see Toblerone. I have been very good.',
  'Toblerone. Sorry. It just comes out sometimes.',
  'I heard it is twelve of us standing in a row, and nobody is in charge.',
  'They say the mountains at the edge are only one Toblerone, seen from the side.',
  'I have never tasted Toblerone. I miss it, though.',
  'You break it by pushing, not pulling. I do not know what that means. I have always known it.',
  'I dreamed about Toblerone again. It was wearing a little coat.',
];
export const CHAT = {
  bold: ['I looked straight at a Round once. It looked like me but calmer.', 'If you call, I am coming. I do not even need a reason.', 'I licked the lightning. Do not lick the lightning.'],
  shy: ['Is it quiet? It feels quiet. Is it?', 'I like the middle of the hive. It has the most hive around it.', 'I only fly near tall things.'],
  curious: ['Have you been to the Salt? The flowers there blush.', 'What if the sun is only facing us?', 'There is a square out east. Lying down. You should see it.'],
  social: ['You have very good corners today.', 'I told everyone about you. Only true things.', 'We should fly somewhere for no reason.'],
  sleepy: ['Mm. Floaty.', 'Five more degrees.', 'I was not asleep, I was being furniture.'],
  dusk: ['The light is leaning. Go home soon?', 'Can you feel it tipping?'],
  loaded: ['Heavy! Good heavy.', 'I am mostly pollen now.'],
};
export const DAY_END = {
  met: ['The comb hums all night.', 'Somebody hums your name while they work.', 'She keeps one eye on you, which is all of them.'],
  missed: ['A few cells stay dark. Nobody says anything. They do not have to.', 'Everyone eats a little less, and pretends they were not hungry.'],
};
