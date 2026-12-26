# Bee 2: Electric Buzzaloo

Also known as *Toblee or Not Toblee*. Both names are correct. There is no Bee 1.

An acute bee simulator. You are a small plush triangular bee on a planet where nothing is round. Fly out, gather pollen, ripen it into honey, dance about where you have been, and be inside a hive before the planet tips onto its next side.

Single player, desktop and phone, no accounts. Your bee lives in `localStorage` (`toblee:v1`) on each device.

## Run it

```
npm install
npm run dev
npm run build          # dist/, what Netlify serves
npm run build:single   # dist-single/index.html, the whole game in one file
```

## Deploy

Push to `main`. Netlify builds the project `trianglebees` from this repo using `netlify.toml` and serves it at tobleronebees.saucedog.art. GitHub Actions (`.github/workflows/ci.yml`) typechecks and builds every push and pull request.

To ship from this machine without a push: `npm run deploy`.

## Controls

Nothing on desktop needs the mouse. It is only an optional way to look around, so the pointer can stay locked the whole time. Every button on screen shows its key.

| | Desktop | Phone |
| --- | --- | --- |
| Fly | W, S, A, D | Hold anywhere, drag to steer |
| Look | Arrow keys or mouse | Drag |
| Up, down | Space, C | Drag |
| Sprint | Shift | Second finger |
| Glide to the nearest flower, or the open cell in a hive | G | Tap it |
| Glide home, or back out of a hive | H | Tap it |
| Glide to the place a bee marked, or the dance floor | T | Tap it |
| Glide to the queen | Q | Tap her |
| Glide to whatever you are facing | R | Tap it |
| Interact, fan | E | The amber button |
| Answer in a conversation | 1 to 4 | Tap |
| Buzz for help | F | The red button, when a Round is near |
| Look closer (your own atoms) | X | The pyramid button |
| Put a card away early | Z | Got it |
| Skip a scene | E, or any key | Tap |
| Notebook, pause | Tab, P | Corner buttons |
| Bee's eye view | V | Pause menu |

New buttons need a key: give panel buttons a `data-k` (see `UI` in `src/game/ui.ts`), and conversation options get their number automatically.

## The rules of the place

Our universe is stingy with surface, so small things end up round. This one is stingy with corners, so everything is a pyramid. The whole thought experiment, and which parts of it are real maths, is in [WORLD.md](WORLD.md). Players find it in pieces (`src/game/lore.ts`) and can see it happen by looking closer.

## Where things are

- `src/render/shared.ts`: the lighting, sky colour, fog and shadows that every material shares. Change the look here.
- `src/world/sky.ts`: the hours of the day (`HOURS`).
- `src/world/places.ts`: regions, hives, flower species. Mostly data.
- `src/bees/model.ts`: the Toblee, built from the sketches (body, shell fur, wings, legs on top).
- `src/bees/brain.ts`: the other bees. Each has a temperament and its own memory of patches. News travels only by dancing or by meeting in the air.
- `src/bees/round.ts`: the predator.
- `src/hive/`: the inside of a hive (combs, brood, pollen, honey, house bees), the queen, the bank tubes. The outside is `createHives` in `src/world/scenery.ts`; both use `HIVE_R`.
- `src/game/director.ts`: the camera during conversations.
- `src/game/closer.ts`: the look-closer scenes.
- `src/game/planet.ts`: the planet from outside, for the Fold, the morning and the opening.
- `src/game/bonds.ts`: friendships (what each bee has been through with you, and what it thinks) and your rank.
- `src/game/game.ts`: the day loop, flying, camera, interactions.
- `src/core/input.ts`: controls. `src/core/audio.ts`: all sound, made with oscillators.

It is plain Three.js and TypeScript with no React. Taken from the earlier projects: quality tiers that never recompile shaders during play and the shader warm-up (Lodestone), pooled effects (Wizard Wars), and one draw call per kind of thing, with animation in shaders (the 3D portfolio's forest).
