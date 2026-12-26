// The DOM on top of the world: gauges, labels, conversations, panels.
import * as THREE from 'three';
import { clamp } from '../core/math';
import { persist, save, wipe } from '../core/save';
import { HIVES, SPECIES } from '../world/places';
import { LAWS } from './lore';
import type { Bee } from '../bees/brain';
import { pips, rank, RANKS, thought, tier } from './bonds';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const TRI = '<svg viewBox="0 0 64 56" aria-hidden="true"><path d="M32 5 60 52H4z"/><path d="M19 32h26M12 45h40"/></svg>';
export const STRIPES = ['#3a1c0c', '#5a1838', '#123f4a', '#4b2a82', '#6a2a08', '#1d1d2b'];

export interface Mark { key: string; pos: THREE.Vector3; label: string; color: string; far?: boolean }

export class UI {
  readonly hud = $('hud'); readonly panel = $('panel'); readonly talk = $('talk');
  private marks = new Map<string, HTMLElement>(); private labs: HTMLElement[] = [];
  private tut = $('tutor'); private tutTimer = 0; private lawQ: string[] = []; private lawT = 0; private lawMax = 1; private tutMax = 1; private tutTip = false; private tipQ: string[] = []; private last: Record<string, string> = {};
  onChoice: ((i: number) => void) | null = null;
  constructor() {
    // a clicked button must not keep focus, or Space would press it again
    addEventListener('click', () => { if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); });
    // Any open panel can be worked entirely from the keyboard. Capture phase,
    // and nothing else hears the key, so closing a panel never also acts.
    addEventListener('keydown', (e) => {
      if (this.panel.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = $('sheet'), scroll = { KeyS: 80, ArrowDown: 80, KeyW: -80, ArrowUp: -80, PageDown: 400, PageUp: -400 }[e.code];
      if (scroll) { s.scrollBy({ top: scroll }); e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (e.repeat) return;
      const b = [...s.querySelectorAll<HTMLButtonElement>('[data-k]')].find((q) => q.dataset.k!.split(' ').includes(e.code.replace('Numpad', 'Digit')));
      if (!b) return;
      e.preventDefault(); e.stopImmediatePropagation(); b.click();
    }, true);
    const word = (w: string) => w.replace(/o/gi, TRI);
    // Two names, one game. The title tips from one to the other, the way everything here turns.
    const side = (...l: string[]) => `<span class="side" aria-hidden="true">${l.map((w) => `<span>${word(w)}</span>`).join('')}</span>`, h = document.querySelector('#title h1')!;
    h.innerHTML = side('Bee 2:', 'Electric', 'Buzzaloo') + side('Toblee', 'or Not', 'Toblee');
    const flip = setInterval(() => { if ($('title').hidden) clearInterval(flip); else h.classList.toggle('tipped'); }, 6500);
    for (let i = 0; i < 6; i++) { const d = document.createElement('div'); d.className = 'lab'; d.hidden = true; $('labels').append(d); this.labs.push(d); }
  }
  private set(el: HTMLElement, key: string, v: string, f: () => void): void { if (this.last[key] !== v) { this.last[key] = v; void el; f(); } }

  rank(honey: number): void { const r = rank(honey); this.set($('rank'), 'rank', `${r.n}|${r.next.toFixed(2)}`, () => { $('rank').firstElementChild!.textContent = r.name; ($('rank').lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${r.next})`; }); }
  gauges(o: { honey: number; quota: number; time: number; drift: boolean; load: number[]; cap: number; belly: number }): void {
    const h = Math.floor(o.honey), full = clamp(o.honey / o.quota);
    this.set($('qnum'), 'q', `${h}/${o.quota}/${o.drift}`, () => { $('qnum').textContent = String(h); $('qlab').textContent = o.drift ? 'honey today' : h >= o.quota ? 'quota met' : `of ${o.quota} honey`; $('qfill').setAttribute('y', String(53 - 48 * full)); ($('qfill') as unknown as SVGElement).style.setProperty('y', `${53 - 48 * full}px`); });
    const t = clamp(o.time), x = (1 - t) ** 2 * 8 + 2 * (1 - t) * t * 100 + t * t * 192, y = (1 - t) ** 2 * 40 + 2 * (1 - t) * t * -22 + t * t * 40;
    $('sunmark').setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const lab = o.drift ? 'no hurry' : t < 0.25 ? 'morning' : t < 0.62 ? 'midday' : t < 0.8 ? 'late gold' : t < 0.92 ? 'head home' : 'the Fold';
    this.set($('sunlab'), 's', lab, () => { $('sunlab').textContent = lab; $('sun').classList.toggle('low', t >= 0.8 && !o.drift); });
    const pips: string[] = [];
    o.load.forEach((n, s) => { for (let i = 0; i < Math.round(n); i++) pips.push(SPECIES[s].pollen); });
    this.set($('pips'), 'p', `${o.cap}|${pips.join()}`, () => { $('pips').innerHTML = Array.from({ length: o.cap }, (_, i) => `<i style="${pips[i] ? `background:${pips[i]}` : ''}"></i>`).join(''); });
    ($('belly').firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(o.belly).toFixed(3)})`;
    $('belly').classList.toggle('low', o.belly < 0.2);
  }
  action(text: string | null, touch: boolean): void {
    this.set($('bact'), 'a', `${text}${touch}`, () => { const b = $('bact'); b.hidden = !text; b.firstElementChild!.textContent = text ? (touch ? text : `${text}  (E)`) : ''; });
  }
  call(on: boolean): void { this.set($('bcall'), 'c', String(on), () => { $('bcall').hidden = !on; }); }
  /** News, shown right away. A tip it interrupts comes back afterwards if you had not had time to read it. */
  tutor(text: string, secs = 6): void {
    if (this.tutTip && this.tutTimer > this.tutMax * 0.4) this.tipQ.unshift(this.tut.firstElementChild!.textContent ?? '');
    this.tutTip = false; this.show(text, secs);
  }
  /** Advice, which waits its turn. */
  tip(text: string): void { if (this.tutTimer > 0) { if (this.tipQ.length < 3) this.tipQ.push(text); } else { this.tutTip = true; this.show(text, 6); } }
  private show(text: string, secs: number): void { this.tut.firstElementChild!.textContent = text; this.tut.classList.add('on'); this.tutTimer = this.tutMax = Math.max(secs * 1.45, 3 + text.length / 13); }
  hideTutor(): void { this.tutTimer = 0; this.tipQ = []; this.tut.classList.remove('on'); }
  /** Done with this card. */
  dismiss(): void { if (this.lawT > 0.3) this.lawT = 0.3; else if (this.tutTimer > 0.2) this.tutTimer = 0.2; }
  law(id: string): boolean { if (save.laws.includes(id)) return false; save.laws.push(id); persist(); this.lawQ.push(id); return true; }
  fan(on: boolean, v = 0, lo = 0, hi = 1, text = ''): void {
    $('fan').classList.toggle('on', on);
    if (!on) return;
    const clip = (a: number, b: number) => `polygon(0 ${100 - b * 100}%, 100% ${100 - b * 100}%, 100% ${100 - a * 100}%, 0 ${100 - a * 100}%)`;
    const el = (i: string) => document.getElementById(i) as unknown as SVGElement;
    const map = (q: number) => 0.093 + q * 0.833; // triangle inside its viewBox
    el('fanfill').style.clipPath = clip(0, map(v)); el('fanband').style.clipPath = clip(map(lo), map(hi));
    el('fanfill').style.setProperty('transform-box', 'view-box'); el('fanband').style.setProperty('transform-box', 'view-box');
    this.set($('fanlab'), 'f', text, () => { $('fanlab').textContent = text; });
  }
  stick(s: { ox: number; oy: number; px: number; py: number } | null): void {
    const e = $('stick'); e.classList.toggle('on', !!s);
    if (!s) return;
    e.style.transform = `translate(${s.ox}px, ${s.oy}px)`;
    const dx = s.px - s.ox, dy = s.py - s.oy, l = Math.hypot(dx, dy), k = l > 60 ? 60 / l : 1;
    (e.firstElementChild as HTMLElement).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }
  cross(on: boolean): void { $('cross').classList.toggle('on', on); }
  /** Big centred line. left is how much reading time remains, 1 to 0. */
  cine(text: string, left = 0): void { const c = $('cine'); c.classList.toggle('on', !!text); if (!text) return; this.set(c, 'cine', text, () => { c.firstElementChild!.firstElementChild!.textContent = text; }); this.bar(c, left); }
  skipHint(on: boolean): void { $('skip').hidden = !on; }
  /** Every timed message carries the same yellow line, running down to nothing. */
  bar(el: Element, left: number): void { const b = el.querySelector<HTMLElement>('.bar'); if (b) b.style.transform = `scaleX(${clamp(left).toFixed(4)})`; }

  say(who: string, text: string, opts: string[], cb: (i: number) => void, about?: Bee): void {
    const f = $('feels'); f.hidden = !about;
    if (about) f.innerHTML = `${pips(about.bond)}<b>${esc(tier(about.bond).name[0].toUpperCase() + tier(about.bond).name.slice(1))}</b><q>${esc(thought(about))}</q>`;
    this.talk.hidden = false; this.talk.classList.toggle('timed', !opts.length);
    this.talk.querySelector(':scope > b')!.textContent = who; this.talk.querySelector('p')!.textContent = text;
    const d = $('opts'); d.textContent = '';
    this.onChoice = (i) => { if (i < opts.length) cb(i); };
    opts.forEach((o, i) => { const b = document.createElement('button'), k = document.createElement('kbd'); k.textContent = String(i + 1); b.append(k, o); b.onclick = (e) => { e.stopPropagation(); this.onChoice?.(i); }; d.append(b); });
  }
  hush(): void { this.talk.hidden = true; this.onChoice = null; }

  private proj = new THREE.Vector3();
  private toScreen(p: THREE.Vector3, cam: THREE.Camera): { x: number; y: number; behind: boolean } {
    const v = this.proj.copy(p).project(cam);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, behind: v.z > 1 };
  }
  labels(list: { pos: THREE.Vector3; name: string; bond: string; say: string; left: number }[], cam: THREE.Camera): void {
    this.labs.forEach((el, i) => {
      const l = list[i];
      const s = l && this.toScreen(l.pos, cam);
      if (!l || !s || s.behind || s.x < -60 || s.x > innerWidth + 60) { el.hidden = true; return; }
      el.hidden = false;
      this.set(el, `l${i}`, `${l.name}|${l.bond}|${l.say}`, () => { el.innerHTML = `${l.say ? `<p>${esc(l.say)}<i class="bar"></i></p>` : ''}<b>${esc(l.name)}</b>${l.bond}`; });
      el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
      if (l.say) this.bar(el, l.left);
    });
  }
  /** Pointers to places, pinned to the screen edge when off screen. */
  pointers(list: Mark[], cam: THREE.Camera, from: THREE.Vector3): void {
    const seen = new Set<string>(), taken: [number, number][] = [];
    for (const m of list) {
      seen.add(m.key);
      let el = this.marks.get(m.key);
      if (!el) { el = document.createElement('div'); el.className = 'mark'; el.innerHTML = '<i></i><span></span>'; $('labels').append(el); this.marks.set(m.key, el); }
      this.set(el, `c${m.key}`, m.color, () => el!.style.setProperty('--c', m.color));
      const s = this.toScreen(m.pos, cam), mx = 56, top = 92, bot = innerHeight - 150;
      let { x, y } = s;
      const cx = innerWidth / 2, cy = innerHeight / 2;
      if (s.behind) { x = cx - (x - cx) * 20; y = innerHeight; }
      const off = s.behind || x < mx || x > innerWidth - mx || y < top || y > bot;
      if (off) { const dx = x - cx, dy = y - cy, k = Math.min(Math.abs((cx - mx) / (dx || 1e-3)), Math.abs(((dy > 0 ? bot : top) - cy) / (dy || 1e-3))); x = cx + dx * Math.min(1, k); y = cy + dy * Math.min(1, k); }
      for (const o of taken) if (Math.abs(o[0] - x) < 74 && Math.abs(o[1] - y) < 34) y += y > cy ? -36 : 36; // never on top of each other
      taken.push([x, y]);
      const d = Math.round(m.pos.distanceTo(from));
      this.set(el, `m${m.key}`, `${m.label}${m.far === false ? '' : d}`, () => { el!.lastElementChild!.textContent = m.far === false ? m.label : `${m.label} ${d}`; });
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [k, el] of this.marks) if (!seen.has(k)) { el.remove(); this.marks.delete(k); delete this.last[`m${k}`]; delete this.last[`c${k}`]; }
  }
  /** dt is 0 while the messages are covered up, so nothing runs out unread. */
  tick(dt: number): void {
    if (dt <= 0) return;
    if (this.tutTimer > 0) {
      this.bar(this.tut, (this.tutTimer -= dt) / this.tutMax);
      if (this.tutTimer <= 0) this.tut.classList.remove('on');
    } else if ((this.tutTimer -= dt) < -0.6 && this.tipQ.length) { this.tutTip = true; this.show(this.tipQ.shift()!, 6); }
    this.lawT -= dt;
    const card = $('law');
    this.bar(card, (this.lawT - 0.3) / this.lawMax);
    if (this.lawT <= 0) {
      card.classList.remove('on');
      if (this.lawT < -1.5 && this.lawQ.length && this.talk.hidden) {
        const id = this.lawQ.shift(), l = LAWS.find((q) => q.id === id)!;
        card.querySelector('b')!.textContent = l.title; card.querySelector('p')!.textContent = l.text;
        card.classList.add('on'); this.lawMax = 6 + l.text.length / 16; this.lawT = this.lawMax + 0.3;
      }
    }
  }

  open(html: string, wire: (root: HTMLElement) => void): void { $('sheet').innerHTML = html; $('sheet').scrollTop = 0; this.panel.hidden = false; wire($('sheet')); }
  close(): void { this.panel.hidden = true; }
  notebook(done: () => void, bees: Bee[]): void {
    const r = rank(save.honey), known = bees.filter((b) => b.met).sort((a, b) => b.trust - a.trust);
    const laws = LAWS.map((l) => save.laws.includes(l.id) ? `<div class="law"><b>${l.title}</b><p>${l.text}</p></div>` : '').join('');
    const left = LAWS.length - save.laws.length;
    this.open(`<h2>${esc(save.name)}'s notebook</h2><p class="big">Day ${save.day}. ${Math.floor(save.honey)} honey made${save.popped ? `, ${save.popped} Round${save.popped > 1 ? 's' : ''} framed` : ''}.</p>
      <div class="row"><span><b>${r.name}</b><br>${r.left ? `${r.left} honey to ${RANKS[r.n + 1][0]}. Each step up is one more pocket.` : 'There is nothing above this. There is only up.'}</span><span class="meter"><i style="width:${r.next * 100}%"></i></span></div>
      <h3>Bees who know you</h3>${known.map((b) => `<div class="pal"><b>${esc(b.name)}</b> <span>of ${HIVES[b.hive].name}</span>${pips(b.bond)}<p><b>${esc(tier(b.bond).name[0].toUpperCase() + tier(b.bond).name.slice(1))}.</b> ${esc(thought(b))}</p></div>`).join('') || '<p>Nobody yet. Fly up to someone and say hi.</p>'}<p>${known.length} of ${bees.length} on this face have met you.</p>
      <h3>Other hives</h3>${HIVES.slice(1).map((h) => { const f = save.friends[h.id] ?? 0, met = save.places.includes(h.id); return `<div class="row"><span><b>${met ? h.name : 'A hive you have not met'}</b><br>${met ? `${h.line} They love ${SPECIES[h.likes].name}. ${f >= 30 ? `${h.perk}: ${h.perkText}` : ''}` : 'Somewhere past the hills.'}</span><span class="meter"><i style="width:${clamp(f / 30) * 100}%"></i></span></div>`; }).join('')}
      <h3>Things that are true here</h3>${laws || '<p>Nothing yet. Go bump into something.</p>'}${left ? `<p style="margin-top:12px">${left} more to find.</p>` : ''}
      <div class="btns"><button class="go" data-x data-k="Enter Tab KeyN Escape KeyP Space KeyE"><kbd>Enter</kbd>Back to flying</button></div>`, (r) => { r.querySelector<HTMLButtonElement>('[data-x]')!.onclick = done; });
  }
  pause(done: () => void, apply: (k: string) => void): void {
    const s = save.settings, tog = (n: number, k: string, label: string, v: boolean, note = '') => `<div class="row"><span><b><kbd>${n}</kbd>${label}</b>${note ? `<br>${note}` : ''}</span><button data-t="${k}" data-k="Digit${n}" aria-pressed="${v}">${v ? 'On' : 'Off'}</button></div>`;
    this.open(`<h2>Hovering</h2>
      ${tog(1, 'sound', 'Sound', s.sound)}${tog(2, 'drift', 'No hurry', s.drift, 'No quota, no Fold, no Rounds. Just the field.')}${tog(3, 'pov', 'Bee\'s eye view', s.pov, 'First person. V while flying.')}${tog(4, 'invert', 'Invert up and down', s.invert)}${tog(7, 'buzz', 'Realistic buzzing', s.buzz, 'Your wings at the volume they really are.')}
      <div class="row"><b><kbd>-</kbd><kbd>=</kbd>Steering speed</b><button hidden data-n="-0.1" data-k="Minus"></button><button hidden data-n="0.1" data-k="Equal"></button><input type="range" id="sens" min="0.4" max="2" step="0.1" value="${s.sens}" aria-label="Steering speed"></div>
      <div class="row"><span><b><kbd>5</kbd>Graphics</b><br>Changing this reloads the page. Your bee is kept.</span><button data-q data-k="Digit5">${s.quality[0].toUpperCase() + s.quality.slice(1)}</button></div>
      <div class="row"><b><kbd>6</kbd>Your stripes</b><button hidden data-c data-k="Digit6"></button><span>${STRIPES.map((c, i) => `<button class="swatch${i === save.stripe ? ' on' : ''}" style="background:${c}" data-s="${i}" aria-label="Stripe colour ${i + 1}"></button>`).join('')}</span></div>
      <h3>Flying</h3><p>${matchMedia('(pointer: coarse)').matches ? 'Hold anywhere to fly and drag to steer. Let go to hover. Tap a flower, bee or hive to glide to it. Put a second finger down to sprint.' : '<b>W</b> fly, <b>S</b> back up, <b>A</b> and <b>D</b> sidestep, <b>Space</b> and <b>C</b> up and down, <b>Shift</b> sprint. Look with the <b>arrow keys</b> or the mouse.<br><b>G</b> glide to the nearest flower, or the open cell inside a hive. <b>H</b> home, or back out. <b>T</b> the place a bee marked, or the dance floor. <b>Q</b> the queen. <b>R</b> whatever you are facing.<br><b>E</b> interact, <b>F</b> buzz for help, <b>1 to 4</b> answer in conversations, <b>X</b> look closer, <b>Tab</b> notebook, <b>P</b> pause.'}</p>
      <div class="btns"><button class="go" data-x data-k="Enter KeyP Escape Space KeyE"><kbd>Enter</kbd>Fly on</button><button data-w data-k="Digit0"><kbd>0</kbd><span>Start over</span></button></div>`, (r) => {
      r.querySelector<HTMLButtonElement>('[data-x]')!.onclick = done;
      r.querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) => { b.onclick = () => { const k = b.dataset.t as 'sound' | 'drift' | 'pov' | 'invert' | 'buzz'; s[k] = !s[k]; b.textContent = s[k] ? 'On' : 'Off'; b.setAttribute('aria-pressed', String(s[k])); persist(); apply(k); }; });
      r.querySelector<HTMLInputElement>('#sens')!.oninput = (e) => { s.sens = Number((e.target as HTMLInputElement).value); persist(); };
      r.querySelector<HTMLButtonElement>('[data-q]')!.onclick = () => { const o = ['auto', 'low', 'medium', 'high']; s.quality = o[(o.indexOf(s.quality) + 1) % 4]; persist(); location.reload(); };
      r.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => { b.onclick = () => { save.stripe = Number(b.dataset.s); persist(); apply('stripe'); r.querySelectorAll('.swatch').forEach((q) => q.classList.toggle('on', q === b)); }; });
      r.querySelectorAll<HTMLButtonElement>('[data-n]').forEach((b) => { b.onclick = () => { s.sens = Math.round(clamp(s.sens + Number(b.dataset.n), 0.4, 2) * 10) / 10; r.querySelector<HTMLInputElement>('#sens')!.value = String(s.sens); persist(); }; });
      r.querySelector<HTMLButtonElement>('[data-c]')!.onclick = () => r.querySelectorAll<HTMLButtonElement>('[data-s]')[(save.stripe + 1) % STRIPES.length].click();
      let sure = false; const w = r.querySelector<HTMLButtonElement>('[data-w]')!;
      w.onclick = () => { if (!sure) { sure = true; w.lastElementChild!.textContent = 'Really? Once more'; return; } wipe(); location.reload(); };
    });
  }
}
