export type Action = 'jump' | 'act' | 'sniff' | 'pause' | 'attack';

const STICK_R = 58;

/**
 * Unified input: keyboard + mouse on desktop, floating thumb-stick + drag-to-look on touch.
 * Uses Pointer Events with per-pointer tracking so both thumbs (and HUD buttons) work at once.
 */
export class Input {
  moveX = 0; // right
  moveY = 0; // forward
  lookDX = 0;
  lookDY = 0;
  zoom = 0;
  jumpHeld = false;
  touch = false;
  lastLook = -10;
  onTouchMode: (t: boolean) => void = () => {};

  private keys = new Set<string>();
  private queue = new Set<Action>();
  private btnJump = false;
  private stickId = -1;
  private lookId = -1;
  private downT = 0;
  private moved = 0;
  private sx = 0;
  private sy = 0;
  private lx = 0;
  private ly = 0;
  private jx = 0;
  private jy = 0;
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  private off: Array<() => void> = [];

  constructor(private layer: HTMLElement) {
    const base = (this.base = document.createElement('div'));
    const knob = (this.knob = document.createElement('div'));
    base.style.cssText =
      'position:absolute;width:128px;height:128px;border-radius:50%;pointer-events:none;display:none;' +
      'border:2px solid rgba(255,236,200,.28);background:radial-gradient(circle,rgba(255,236,200,.10) 0%,rgba(0,0,0,.28) 70%);' +
      'box-shadow:0 0 24px rgba(0,0,0,.45) inset;transition:opacity .25s;will-change:transform,opacity;';
    knob.style.cssText =
      'position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;' +
      'background:radial-gradient(circle at 35% 30%,rgba(255,244,220,.95),rgba(255,214,150,.55));' +
      'box-shadow:0 4px 14px rgba(0,0,0,.5);will-change:transform;';
    base.appendChild(knob);
    layer.appendChild(base);
    this.restStick();

    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, ev: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(ev, fn as EventListener, opts);
      this.off.push(() => el.removeEventListener(ev, fn as EventListener, opts));
    };

    on(layer, 'pointerdown', (e: PointerEvent) => this.down(e));
    on(layer, 'pointermove', (e: PointerEvent) => this.move(e));
    on(layer, 'pointerup', (e: PointerEvent) => this.up(e));
    on(layer, 'pointercancel', (e: PointerEvent) => this.up(e));
    on(layer, 'lostpointercapture', (e: PointerEvent) => this.up(e));
    on(layer, 'contextmenu', (e: Event) => e.preventDefault());
    on(layer, 'wheel', (e: WheelEvent) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    // iOS: stop pinch-zoom / double-tap zoom / rubber-banding while playing.
    on(window, 'gesturestart', (e: Event) => e.preventDefault(), { passive: false });
    on(layer, 'touchmove', (e: Event) => e.preventDefault(), { passive: false });
    on(window, 'keydown', (e: KeyboardEvent) => this.key(e, true));
    on(window, 'keyup', (e: KeyboardEvent) => this.key(e, false));
    on(window, 'blur', () => this.reset());

    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) this.setTouch(true);
  }

  private setTouch(t: boolean) {
    if (this.touch === t) return;
    this.touch = t;
    this.base.style.display = t ? 'block' : 'none';
    this.onTouchMode(t);
  }

  private restStick() {
    const b = this.base.style;
    b.left = 'calc(env(safe-area-inset-left, 0px) + 30px)';
    b.top = 'auto';
    b.bottom = 'calc(env(safe-area-inset-bottom, 0px) + 30px)';
    b.opacity = '0.4';
    this.knob.style.transform = 'translate(0px,0px)';
  }

  private down(e: PointerEvent) {
    if (e.pointerType === 'touch') {
      this.setTouch(true);
      const rect = this.layer.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (this.stickId < 0 && x < rect.width * 0.45) {
        this.stickId = e.pointerId;
        this.sx = x;
        this.sy = y;
        const b = this.base.style;
        b.left = `${x - 64}px`;
        b.top = `${y - 64}px`;
        b.bottom = 'auto';
        b.opacity = '1';
      } else if (this.lookId < 0) {
        this.lookId = e.pointerId;
        this.lx = e.clientX;
        this.ly = e.clientY;
      }
    } else if (this.lookId < 0) {
      this.lookId = e.pointerId;
      this.lx = e.clientX;
      this.ly = e.clientY;
      this.downT = performance.now();
      this.moved = 0;
    }
    try {
      this.layer.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable */
    }
    e.preventDefault();
  }

  private move(e: PointerEvent) {
    if (e.pointerId === this.stickId) {
      const rect = this.layer.getBoundingClientRect();
      let dx = e.clientX - rect.left - this.sx;
      let dy = e.clientY - rect.top - this.sy;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) {
        dx *= STICK_R / d;
        dy *= STICK_R / d;
      }
      this.jx = dx / STICK_R;
      this.jy = -dy / STICK_R;
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === this.lookId) {
      this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.lx, e.clientY - this.ly));
      this.lookDX += e.clientX - this.lx;
      this.lookDY += e.clientY - this.ly;
      this.lx = e.clientX;
      this.ly = e.clientY;
    }
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.stickId) {
      this.stickId = -1;
      this.jx = this.jy = 0;
      this.restStick();
    } else if (e.pointerId === this.lookId) {
      this.lookId = -1;
      // a quick click that didn't drag is a shot (desktop only; touch has its own button)
      if (e.type === 'pointerup' && e.pointerType === 'mouse' && this.moved < 6 && performance.now() - this.downT < 260) this.queue.add('attack');
    }
  }

  private key(e: KeyboardEvent, down: boolean) {
    const c = e.code;
    if (down && !e.repeat) {
      if (c === 'Space') this.queue.add('jump');
      else if (c === 'KeyE' || c === 'Enter') this.queue.add('act');
      else if (c === 'KeyQ' || c === 'KeyR') this.queue.add('sniff');
      else if (c === 'Escape' || c === 'KeyP') this.queue.add('pause');
      else if (c === 'KeyJ' || c === 'KeyX' || c === 'KeyF') this.queue.add('attack');
    }
    if (down) this.keys.add(c);
    else this.keys.delete(c);
    if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
  }

  private reset() {
    this.keys.clear();
    this.btnJump = false;
  }

  /** Called by HUD buttons. */
  press(a: Action) {
    this.queue.add(a);
    if (a === 'jump') this.btnJump = true;
  }
  release(a: Action) {
    if (a === 'jump') this.btnJump = false;
  }
  consume(a: Action): boolean {
    return this.queue.delete(a);
  }
  clearQueue() {
    this.queue.clear();
  }

  /** Call once per frame before reading. */
  update(now: number) {
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (this.stickId >= 0) {
      x = this.jx;
      y = this.jy;
      const m = Math.hypot(x, y);
      if (m < 0.14) x = y = 0;
      else {
        // rescale so the dead-zone edge maps to 0
        const s = (m - 0.14) / 0.86 / m;
        x *= s;
        y *= s;
      }
    } else {
      if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
      const m = Math.hypot(x, y);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      if (k.has('ShiftLeft') || k.has('ShiftRight')) {
        x *= 0.45;
        y *= 0.45;
      }
    }
    this.moveX = x;
    this.moveY = y;
    this.jumpHeld = k.has('Space') || this.btnJump;
    if (this.lookDX !== 0 || this.lookDY !== 0 || this.lookId >= 0) this.lastLook = now;
  }

  endFrame() {
    this.lookDX = 0;
    this.lookDY = 0;
    this.zoom = 0;
  }

  dispose() {
    for (const f of this.off) f();
    this.off = [];
    this.base.remove();
  }
}
