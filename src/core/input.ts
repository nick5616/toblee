// Controls. Desktop: everything has a key, and nothing ever needs a click, so
// the pointer can stay locked from hatching to the Fold. The mouse is only an
// optional way to look around (arrow keys do the same). Phone: one thumb. Press anywhere
// and you fly, drag to steer, let go to hover; tap a thing to glide to it; a
// second finger anywhere is a sprint. No sticks to find, because a Toblee
// only ever does one thing at a time and the button says which.
import { clamp, damp } from './math';
import { isTouch } from './quality';
import { save } from './save';

export class Input {
  touch = isTouch();
  /** Radians to turn this frame. */
  dx = 0; dy = 0;
  thrust = 0; strafe = 0; lift = 0; boost = false;
  /** Touch steering, -1..1 each axis, while a thumb is down. */
  stick: { x: number; y: number; ox: number; oy: number; px: number; py: number } | null = null;
  tap: { x: number; y: number } | null = null;
  act = false; actHeld = false; call = false; view = false; note = false; choose = 0;
  /** Glide keys: G flower or basin, H home or out, T marked spot or dance floor, Q queen, R whatever you face. */
  glide = '';
  /** X: look closer. */
  closer = false;
  /** Z: put the current card away. */
  dismiss = false;
  /** Arrow keys were used to look this frame. */
  keyLook = false; keyPitch = false;
  onUnlock: (() => void) | null = null;
  enabled = false;
  locked = false;
  private keys = new Set<string>();
  private btnHeld = false;
  private ax = 0; private ay = 0;
  private main = -1; private t0 = 0; private moved = 0; private extra = new Set<number>();
  private mouseLook = false; private mt0 = 0; private mm = 0; private lockFailed = false;

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.repeat) return;
      this.keys.add(e.code);
      this.device(false);
      if (!this.enabled) return;
      if (this.want && !this.locked) this.lock(); // quietly take the pointer back after Esc or alt-tab
      if (e.code === 'KeyE' || e.code === 'Enter') { this.act = true; }
      if (e.code === 'KeyF') this.call = true;
      if (e.code === 'KeyV') this.view = true;
      if (e.code === 'KeyX') this.closer = true;
      if (e.code === 'KeyZ') this.dismiss = true;
      if (e.code === 'Tab' || e.code === 'KeyN') { this.note = true; e.preventDefault(); }
      if (/^(Digit|Numpad)[1-4]$/.test(e.code)) this.choose = Number(e.code.slice(-1));
      if (/^Key[GHTQR]$/.test(e.code) && !e.ctrlKey && !e.metaKey) this.glide = e.code[3];
      if (['Space', 'Enter', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.stick = null; this.extra.clear(); this.main = -1; this.btnHeld = false; });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (this.locked) this.want = true; else if (was) this.onUnlock?.(); });
    document.addEventListener('pointerlockerror', () => this.refused());
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') {
        this.device(false);
        if (!this.locked && !this.lockFailed) this.lock();
        this.mouseLook = true; this.mt0 = performance.now(); this.mm = 0;
        if (!this.locked) try { el.setPointerCapture(e.pointerId); } catch { /* already gone */ }
        return;
      }
      this.device(true);
      e.preventDefault();
      if (this.main < 0) {
        this.main = e.pointerId; this.t0 = performance.now(); this.moved = 0;
        this.stick = { x: 0, y: 0, ox: e.clientX, oy: e.clientY, px: e.clientX, py: e.clientY };
      } else this.extra.add(e.pointerId);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        if (!this.enabled || !(this.locked || this.mouseLook)) return;
        this.mm += Math.abs(e.movementX) + Math.abs(e.movementY);
        const k = 0.0023 * save.settings.sens;
        this.dx -= e.movementX * k; this.dy -= e.movementY * k * (save.settings.invert ? -1 : 1);
        return;
      }
      if (e.pointerId !== this.main || !this.stick) return;
      const s = this.stick;
      s.px = e.clientX; s.py = e.clientY;
      let vx = s.px - s.ox, vy = s.py - s.oy;
      const l = Math.hypot(vx, vy), R = 78;
      this.moved = Math.max(this.moved, l);
      if (l > R * 1.25) { const f = (l - R * 1.25) / l; s.ox += vx * f; s.oy += vy * f; vx = s.px - s.ox; vy = s.py - s.oy; } // the origin trails your thumb
      const curve = (v: number) => { const a = clamp((Math.abs(v) - 6) / R); return Math.sign(v) * a * (0.45 + 0.55 * a); };
      s.x = curve(vx); s.y = curve(vy) * (save.settings.invert ? -1 : 1);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        if (this.mouseLook && this.enabled && performance.now() - this.mt0 < 260 && this.mm < 8) this.tap = this.locked ? { x: innerWidth / 2, y: innerHeight / 2 } : { x: e.clientX, y: e.clientY };
        this.mouseLook = false;
        return;
      }
      this.extra.delete(e.pointerId);
      if (e.pointerId !== this.main) return;
      if (this.enabled && performance.now() - this.t0 < 240 && this.moved < 14 && e.type === 'pointerup') this.tap = { x: e.clientX, y: e.clientY };
      this.main = -1; this.stick = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  /** Has the pointer ever been locked here? If so, keep it that way. */
  private want = false;
  private refused(): void { if (!this.want) this.lockFailed = true; } // sandboxed page: drag to look, or arrows
  /** Must be called from a key press or click. */
  lock(): void {
    if (this.touch || this.locked || this.lockFailed) return;
    try { const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => this.refused()); } catch { this.refused(); }
  }
  private device(touch: boolean): void { this.touch = touch; document.body.classList.toggle('touch', touch); }
  /** Wire an on-screen button that acts like the E key, including holding. */
  bindAct(b: HTMLElement): void {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.act = true; this.btnHeld = true; try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { this.btnHeld = false; });
  }
  /** True if the player is steering by hand (cancels the autopilot). */
  get steering(): boolean { return this.thrust > 0 || this.strafe !== 0 || this.lift !== 0; }
  read(dt: number): void {
    const k = (...c: string[]) => c.some((q) => this.keys.has(q));
    const on = this.enabled;
    this.thrust = on ? (k('KeyW') ? 1 : 0) - (k('KeyS') ? 0.6 : 0) : 0;
    this.strafe = on ? (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) : 0;
    this.lift = on ? (k('Space') ? 1 : 0) - (k('KeyC') ? 1 : 0) : 0;
    this.boost = on && (k('ShiftLeft', 'ShiftRight') || this.extra.size > 0);
    // arrows ramp up, so a tap is a nudge and a hold is a proper turn
    const ax = on ? (k('ArrowLeft') ? 1 : 0) - (k('ArrowRight') ? 1 : 0) : 0, ay = on ? (k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0) : 0;
    this.ax += (ax - this.ax) * damp(ax ? 5 : 14, dt); this.ay += (ay - this.ay) * damp(ay ? 5 : 14, dt);
    this.keyLook = !!(ax || ay); this.keyPitch = !!ay;
    this.dx += this.ax * 2.3 * dt * save.settings.sens; this.dy += this.ay * 1.5 * dt * save.settings.sens * (save.settings.invert ? -1 : 1);
    this.actHeld = on && (k('KeyE', 'Enter') || this.btnHeld);
    if (this.stick && on && (performance.now() - this.t0 > 170 || this.moved > 14)) {
      this.thrust = 1;
      this.dx -= this.stick.x * 2.5 * dt * save.settings.sens;
      this.dy -= this.stick.y * 1.7 * dt * save.settings.sens;
    }
  }
  /** Clear one-frame signals. */
  flush(): void { this.dx = this.dy = 0; this.tap = null; this.act = this.call = this.view = this.note = false; this.choose = 0; this.glide = ''; this.closer = false; this.dismiss = false; }
}
