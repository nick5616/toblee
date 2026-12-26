# Toblee or Not Toblee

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

Push to `main`. Netlify builds the project `trianglebees` from this repo using `netlify.toml` and serves it at trianglebees.saucedog.art. GitHub Actions (`.github/workflows/ci.yml`) typechecks and builds every push and pull request.

To ship from this machine without a push: `npm run deploy`.

## Controls

Nothing on desktop needs the mouse. It is only an optional way to look around, so the pointer can stay locked the whole time. Every button on screen shows its key.

| | Desktop | Phone |
| --- | --- | --- |
| Fly | W, S, A, D | Hold anywhere, drag to steer |
| Look | Arrow keys or mouse | Drag |
| Up, down | Space, C | Drag |
| Sprint | Shift | Second finger |
| Glide to the nearest flower, or the basin in a hive | G | Tap it |
| Glide home, or back out of a hive | H | Tap it |
| Glide to the place a bee marked, or the dance floor | T | Tap it |
| Glide to the queen | Q | Tap her |
| Glide to whatever you are facing | R | Tap it |
| Interact, fan | E | The amber button |
| Answer in a conversation | 1 to 4 | Tap |
| Buzz for help | F | The red button, when a Round is near |
| Notebook, pause | Tab, P | Corner buttons |
| Bee's eye view | V | Pause menu |

New buttons need a key: give panel buttons a `data-k` (see `UI` in `src/game/ui.ts`), and conversation options get their number automatically.

## The rules of the place

Atoms are pyramids joined loosely at the corners, so any wall with more than three sides folds flat. That is why honey is kept in triangles. Five pyramids around an edge miss closing by 7.36 degrees (true in our geometry as well), and charge seeps through that gap. Rain falls as sharp little pyramids, so flowers hang face down, so Toblees have their legs on top. Charge gathers at corners, so a sphere cannot be felt. All of it is written in `src/game/lore.ts` and unlocks as you bump into it.

## Where things are

- `src/render/shared.ts`: the lighting, sky colour, fog and shadows that every material shares. Change the look here.
- `src/world/sky.ts`: the hours of the day (`HOURS`).
- `src/world/places.ts`: regions, hives, flower species. Mostly data.
- `src/bees/model.ts`: the Toblee, built from the sketches (body, shell fur, wings, legs on top).
- `src/bees/brain.ts`: the other bees. Each has a temperament and its own memory of patches. News travels only by dancing or by meeting in the air.
- `src/bees/round.ts`: the predator.
- `src/hive/`: the hall, the queen, the bank tubes.
- `src/game/game.ts`: the day loop, flying, camera, interactions.
- `src/core/input.ts`: controls. `src/core/audio.ts`: all sound, made with oscillators.

It is plain Three.js and TypeScript with no React. Taken from the earlier projects: quality tiers that never recompile shaders during play and the shader warm-up (Lodestone), pooled effects (Wizard Wars), and one draw call per kind of thing, with animation in shaders (the 3D portfolio's forest).
