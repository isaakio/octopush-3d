// Turns keyboard/mouse input into the human player's intent (same intent bots produce).
import { Vector3 } from 'three';
import { PASSING, SHOOTING } from '../config/gameConfig.js';

const _f = new Vector3(), _r = new Vector3();

export class HumanController {
  constructor(player, input, settings) {
    this.player = player;
    this.input = input;
    this.settings = settings;
    this.aimPoint = new Vector3();
    this.aimQuality = 1;
    this.onPass = null;   // view callbacks
    this.onShoot = null;
  }

  /** Called every frame (before the simulation step). */
  update() {
    const p = this.player, inp = this.input, it = p.intent;
    const [dx, dy] = inp.consumeMouse();
    const sens = 0.0022 * this.settings.mouseSensitivity;
    if (!p.curl) p.look(-dx * sens); // during a curl the pivot controls your facing
    p.pitch -= dy * sens * (this.settings.invertY ? -1 : 1);
    p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));

    // Swim in the look direction (true 3D), strafe sideways.
    const fwd = (inp.down('forward') ? 1 : 0) - (inp.down('back') ? 1 : 0);
    const side = (inp.down('right') ? 1 : 0) - (inp.down('left') ? 1 : 0);
    p.forward(_f); p.right(_r);
    it.move.set(0, 0, 0).addScaledVector(_f, fwd).addScaledVector(_r, side);
    if (it.move.lengthSq() > 1) it.move.normalize();
    // At the surface, swimming "forward" while looking down should dive; looking level stays on top.
    it.rise = inp.down('rise');
    it.dive = inp.down('dive');
    // Sprint: hold, or tap to switch on/off (Settings > Controls). Stops when you stop swimming.
    if (this.settings.toggleSprint) {
      if (inp.consumePressed('sprint')) this.sprintOn = !this.sprintOn;
      if (fwd === 0 && side === 0) this.sprintOn = false;
      it.sprint = !!this.sprintOn;
    } else it.sprint = inp.down('sprint');
    it.surface = inp.consumePressed('surface');
    if (inp.consumePressed('curlLeft')) it.curl = 1;
    if (inp.consumePressed('curlRight')) it.curl = -1;

    // Shot height: scroll wheel (or keys), in 10% steps. Kept between shots.
    const steps = inp.consumeWheel() * (this.settings.invertWheel ? -1 : 1)
      + (inp.consumePressed('loftUp') ? 1 : 0) - (inp.consumePressed('loftDown') ? 1 : 0);
    if (steps) p.loft = Math.max(0, Math.min(1, Math.round((p.loft + steps * SHOOTING.loftStep) * 10) / 10));

    this.computeAim();

    if (inp.consumeClick('pass') && p.hasPuck) {
      it.pass = { target: this.aimPoint.clone() };
      this.onPass?.();
    }
    // Shot: hold to charge and release to shoot, or (toggle mode) click to start, click again to shoot.
    let release;
    if (this.settings.toggleCharge) {
      inp.consumeRelease('shoot');
      if (inp.consumeClick('shoot')) { if (this.chargeOn) release = true; else this.chargeOn = p.hasPuck; }
      if (!p.hasPuck) this.chargeOn = false;
      it.charging = !!this.chargeOn;
      if (release) this.chargeOn = false;
    } else {
      it.charging = inp.mouseDown('shoot');
      release = inp.consumeRelease('shoot');
    }
    if (release) {
      if (p.hasPuck) {
        it.shoot = { dir: p.flatForward(new Vector3()) };
        this.onShoot?.(p.charge);
      }
      it.charging = false;
    }
  }

  /** Where the look ray meets the floor (clamped to pass range). */
  computeAim() {
    const p = this.player;
    p.forward(_f);
    const maxD = PASSING.maxDistance;
    let dist = maxD;
    if (_f.y < -0.03) dist = Math.min(maxD, p.pos.y / -_f.y * Math.hypot(_f.x, _f.z));
    dist = Math.max(PASSING.minDistance, dist);
    p.flatForward(_r);
    this.aimPoint.set(p.pos.x + _r.x * dist, 0, p.pos.z + _r.z * dist);
    // Expected aim error (same formula as Player.doPass) -> 0..1 quality for the marker colour.
    const err = PASSING.baseErrorDeg * (1 - 0.75 * p.stats.passing) + PASSING.errorPerMetre * dist + PASSING.lowStaminaErrorDeg * (1 - p.stamina);
    this.aimQuality = Math.max(0, 1 - (err - 3) / 10);
  }
}
