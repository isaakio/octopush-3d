// Keyboard + mouse state with pointer lock. Uses the bindings in config/keybindings.js.
import { KEYBINDINGS, MOUSE_BINDINGS } from '../config/keybindings.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedOnce = new Set();   // actions pressed since last consume
    this.mouseButtons = new Set();
    this.clicks = new Set();        // mouse buttons clicked since last consume
    this.released = new Set();      // mouse buttons released since last consume
    this.dx = 0; this.dy = 0;
    this.wheelSteps = 0; this.wheelAcc = 0; // scroll wheel notches (+ = scrolled up)
    this.locked = false;
    this.enabled = false;
    this.onPause = null;            // callback when the pause key is hit or pointer lock lost

    this.rebuild();

    window.addEventListener('keydown', e => {
      const actions = this.codeToActions[e.code];
      if (!this.enabled) return;
      if (actions) e.preventDefault();
      if (!this.keys.has(e.code)) actions?.forEach(a => this.pressedOnce.add(a));
      this.keys.add(e.code);
      if (actions?.includes('pause')) this.onPause?.();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseButtons.clear(); });
    canvas.addEventListener('mousedown', e => {
      if (!this.enabled) return;
      if (!this.locked) { this.lock(); return; }
      this.mouseButtons.add(e.button);
      this.clicks.add(e.button);
    });
    window.addEventListener('mouseup', e => {
      if (this.mouseButtons.has(e.button)) this.released.add(e.button);
      this.mouseButtons.delete(e.button);
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    // Scroll wheel: one step per mouse notch; touchpads send many small deltas, so add those up.
    window.addEventListener('wheel', e => {
      if (!this.enabled) return;
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      if (Math.abs(d) >= 50) this.wheelSteps -= Math.sign(d);
      else {
        this.wheelAcc += d;
        if (Math.abs(this.wheelAcc) >= 60) { this.wheelSteps -= Math.sign(this.wheelAcc); this.wheelAcc = 0; }
      }
    }, { passive: false });
    document.addEventListener('mousemove', e => {
      if (!this.locked) return;
      // Ignore absurd spikes some browsers produce on lock.
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked && this.enabled) this.onPause?.();
    });
  }

  /** Reverse lookup code -> action names (call again after rebinding keys). */
  rebuild() {
    this.codeToActions = {};
    for (const [action, codes] of Object.entries(KEYBINDINGS)) {
      for (const c of codes) (this.codeToActions[c] ||= []).push(action);
    }
  }

  lock() {
    // Needs a user gesture; if it fails, the "Click to capture the mouse" prompt covers it.
    const plain = () => { try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* ignore */ } };
    try {
      const r = this.canvas.requestPointerLock?.({ unadjustedMovement: true });
      if (r?.catch) r.catch(plain); // unadjustedMovement isn't supported everywhere
    } catch { plain(); }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  down(action) { return KEYBINDINGS[action].some(c => this.keys.has(c)); }
  mouseDown(action) { return this.mouseButtons.has(MOUSE_BINDINGS[action]); }
  consumePressed(action) { const had = this.pressedOnce.has(action); this.pressedOnce.delete(action); return had; }
  consumeClick(action) { const b = MOUSE_BINDINGS[action]; const had = this.clicks.has(b); this.clicks.delete(b); return had; }
  consumeRelease(action) { const b = MOUSE_BINDINGS[action]; const had = this.released.has(b); this.released.delete(b); return had; }
  consumeWheel() { const s = this.wheelSteps; this.wheelSteps = 0; return s; }
  consumeMouse() { const d = [this.dx, this.dy]; this.dx = this.dy = 0; return d; }
  clearOneShots() { this.pressedOnce.clear(); this.clicks.clear(); this.released.clear(); this.dx = this.dy = 0; this.wheelSteps = 0; }
}
