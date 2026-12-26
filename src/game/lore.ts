// Everything anyone says, and the rules of this universe. Laws unlock when
// you bump into them, never as a lecture up front.
import { pick } from '../core/math';
import type { HiveDef } from '../world/places';

export interface Law { id: string; title: string; text: string }
export const LAWS: Law[] = [
  { id: 'atoms', title: 'Nothing here is round', text: 'Atoms in this place are little pyramids: four corners, four hands to hold. Nothing ever got the idea to be a circle. Water has facets. The sun has three corners. So do you.' },
  { id: 'upside', title: 'Legs go on top', text: 'Rain falls as small sharp pyramids, so flowers learned to hang face down. You visit them from underneath, holding on with all six legs. Whoever put legs on the bottom was not thinking about flowers.' },
  { id: 'charge', title: 'Flowers want you back', text: 'Flying strips charge out of the air, so you arrive positive. Flowers are negative. The pollen jumps the gap before you even touch it. (Where you come from, bees and flowers really do this too.)' },
  { id: 'hinge', title: 'Four sides fall over', text: 'Pin three sticks at the corners and they hold. Pin four and they fold flat. Atoms here meet at loose corners, so a wall with four sides lies down, and one with six lies down faster. Honey only stays up in triangles.' },
  { id: 'float', title: 'Heavy air', text: 'The queen pumps the hive until the air weighs exactly as much as a Toblee. Then nobody falls and nobody rises. You could sleep anywhere in here. Most of them do.' },
  { id: 'gap', title: 'The Gap', text: 'Five pyramids around one edge almost close the circle. They miss by 7.36 degrees. Every solid thing here has that sliver running through it, and charge seeps along it. You feel it as direction. She plays it like a harp.' },
  { id: 'fold', title: 'The Fold', text: 'The planet is a pyramid too. It rests on one face, and at the end of each day it tips onto the next. Anything not holding on slides off the edge of the evening.' },
  { id: 'round', title: 'The Round', text: 'Charge gathers at corners. A sphere has none, so there is nothing to feel. You do not sense a Round coming. You notice that everything else has gone quiet.' },
  { id: 'frame', title: 'Three make a frame', text: 'One bee is a point. Two are a line. Three are the smallest thing in the universe that cannot be bent. Put a frame around something smooth and it has to be somewhere, exactly. Then she can hit it.' },
  { id: 'square', title: 'Someone built a square once', text: 'It is still lying there. Nobody knows who, or what they thought would happen. The Rights hold a small service here every year.' },
  { id: 'pi', title: 'Where Pi leaks in', text: 'A perfect ring in the grass, and nothing grows inside it. In your universe pi is a number. Here it is an animal, and this is the hole it comes through.' },
  { id: 'dance', title: 'Walking is talking', text: 'Lean into the angle, waggle for the distance, and everyone watching knows where you have been. A good dance moves more pollen than a good pair of wings.' },
  { id: 'thread', title: 'What she sees', text: 'Queen Trine says every thing in this world is made of triangles: the honey, the hills, the light on your face. She says she counted. She says she can see the glass, and there is someone round-eyed on the other side of it.' },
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
      'You respond to charge but you cannot make it. I can. That is the whole difference between us, and it took me nine hundred corners of comb to stop being smug about it.',
      'Do you know why I have one eye? Two eyes tell you how far away a thing is. One eye tells you that it is there. I find that is usually enough.',
      'I used to think the sky was the outside. Then one evening I looked up and saw it had a surface.',
      'I count things when I cannot sleep. Just now I counted {t} triangles. Not in the hive, {n}. In everything. Everything you can see from where you are.',
      'There is someone behind the glass. They think they are being you. Wave with a wing. It is only polite.',
      'The Rounds are not wicked. They are lost. They come from a place where nothing has an edge, and they roll toward whatever does.',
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
