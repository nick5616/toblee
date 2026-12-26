import './style.css';
import { persist, save } from './core/save';
import { isTouch } from './core/quality';
import { clamp } from './core/math';
import { Game } from './game/game';
import { randomName } from './game/lore';

const $ = (id: string) => document.getElementById(id)!;
const load = $('load');

async function boot(): Promise<void> {
  document.body.classList.toggle('touch', isTouch());
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); // let the title paint first
  let game: Game;
  try { game = new Game($('view') as HTMLCanvasElement); }
  catch (e) { load.textContent = 'This game needs WebGL 2, and this browser would not start it.'; console.error(e); return; }
  load.textContent = 'Warming the light';
  await game.warm();
  load.textContent = '';
  if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;

  const name = $('name') as HTMLInputElement;
  name.value = save.name || randomName();
  $('dice').onclick = () => { name.value = randomName(); };
  $('go').lastElementChild!.textContent = save.name ? `Day ${save.day}` : 'Hatch';
  name.onkeydown = (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); name.value = randomName(); } };
  $('who').classList.add('on');
  if (!isTouch()) { name.focus(); name.select(); }
  ($('who') as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    save.name = name.value.trim().slice(0, 14) || randomName();
    persist(); name.blur();
    $('title').classList.add('off');
    setTimeout(() => { $('title').hidden = true; }, 900);
    if (isTouch()) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
    game.begin();
  };
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => game.skipIntro());

  // Frame loop with a gentle governor: when frames run long it lowers render
  // scale, then grass. It never touches shaders, so it never hitches.
  let last = performance.now(), avg = 16, hold = 3, scale = 1, dens = 1;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if ((window as unknown as { __hold?: boolean }).__hold) return;
    const raw = now - last; last = now;
    const dt = Math.min(raw / 1000, 0.05);
    game.dtr = dt;
    game.update(dt);
    game.render();
    if (raw < 200) avg += (raw - avg) * 0.05;
    hold -= dt;
    if (hold <= 0) {
      if (avg > 24 && scale > 0.6) { scale = clamp(scale - 0.12, 0.6, 1); game.pipe.scale = scale; game.pipe.resize(); hold = 2.5; }
      else if (avg > 24 && dens > 0.45) { dens -= 0.18; game.setLoad(dens); hold = 2.5; }
      else if (avg < 14.5 && dens < 1) { dens = Math.min(1, dens + 0.1); game.setLoad(dens); hold = 5; }
      else hold = 1;
    }
  };
  requestAnimationFrame(frame);
}
void boot();
