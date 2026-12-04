// A swimmer in the pool. The same class is used for the human and for bots:
// controllers only fill in `intent`, the physics/breath/stamina rules are shared (no bot cheats).
import { Vector3 } from 'three';
import { POOL, PLAYER, BREATH, STAMINA, PASSING, SHOOTING, CURL } from '../config/gameConfig.js';
import { speedForDistance } from './puck.js';

const DEG = Math.PI / 180;
const _v = new Vector3();

export function gauss() {
  // Approximate standard normal (sum of uniforms).
  return (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73;
}

export class Player {
  constructor({ id, team, name, number, stats, isHuman = false, handedness = 'right' }) {
    this.id = id;
    this.team = team;            // 0 or 1
    this.name = name;
    this.number = number;
    this.isHuman = isHuman;
    this.hand = handedness === 'left' ? -1 : 1;
    // Stats around 1.0 = average. strength/passing in 0..1, breathHold/speed ~0.8..1.2.
    this.stats = { strength: 0.75, passing: 0.7, breathHold: 1, speed: 1, ...stats };
    this.role = null;            // formation slot (bots) - see botConfig.FORMATION

    this.pos = new Vector3(0, POOL.depth, 0);  // eye position
    this.vel = new Vector3();
    this._yaw = 0;               // look direction (radians, 0 = towards -z)
    this.bodyYaw = 0;            // body/stick direction: follows the look at a limited rate
    this.pitch = 0;              // radians, + = looking up

    this.breath = 1;
    this.stamina = 1;
    this.infiniteBreath = false; // training option
    this.status = 'active';      // 'active' | 'bench'
    this.forced = false;         // ran out of breath: forced to the surface
    this.autoSurface = false;    // swimming up to breathe (surface key)

    this.tipVel = null;          // blade velocity (set by the simulation)
    this.intent = {
      move: new Vector3(),       // desired swim direction (world space, length <= 1)
      rise: false, dive: false, sprint: false,
      surface: false,
      charging: false,           // holding shot charge
      pass: null,                // { target: Vector3 } one-shot
      shoot: null,               // { dir: Vector3 } one-shot, uses this.charge
      curl: 0,                   // +1 = curl left, -1 = curl right (one-shot)
    };
    this.curl = null;            // active curl: { dir, t, start, pivot }
    this.curlCooldown = 0;
    this.charge = 0;
    this.loft = SHOOTING.defaultLoft; // shot height 0..1 (scroll wheel / bot choice)
    this.cooldown = 0;
    this.noTouch = 0;            // after releasing the puck, briefly cannot re-grab it

    // Filled in by the simulation each step.
    this.hasPuck = false;
    this.contesting = false;
    this.sprinting = false;
    this.diveTime = 0;           // seconds since the snorkel went under
    this.lastDiveDuration = 0;
  }

  // Setting yaw directly (teleports, bots) turns head and body together.
  get yaw() { return this._yaw; }
  set yaw(v) { this._yaw = v; this.bodyYaw = v; }
  /** Turn only the head (the human's mouse); the body catches up in step(). */
  look(dYaw) { this._yaw += dYaw; }

  // ---- derived state -------------------------------------------------------
  get submerged() { return this.pos.y < POOL.depth - PLAYER.snorkelBreathDepth; }
  get nearFloor() { return this.pos.y <= PLAYER.reachHeight; }
  get active() { return this.status === 'active'; }
  /** Can the stick reach the puck? Forced/surfacing players are out of play until back down. */
  get canPlay() { return this.active && !this.forced && !this.autoSurface && this.nearFloor; }

  /** Speed/strength multiplier from stamina. */
  perf() {
    if (this.stamina >= STAMINA.lowThreshold) return 1;
    return STAMINA.minFactor + (1 - STAMINA.minFactor) * (this.stamina / STAMINA.lowThreshold);
  }

  forward(out = new Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
  flatForward(out = new Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out = new Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  bodyForward(out = new Vector3()) { return out.set(-Math.sin(this.bodyYaw), 0, -Math.cos(this.bodyYaw)); }
  bodyRight(out = new Vector3()) { return out.set(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw)); }

  /** World position of the stick blade. It hangs ~0.7 m below the eye and stops at the floor. */
  stickTip(out = new Vector3()) {
    this.bodyForward(out).multiplyScalar(PLAYER.stickForward);
    out.addScaledVector(this.bodyRight(_v), PLAYER.stickSide * this.hand);
    out.add(this.pos);
    out.y = Math.max(0.015, this.pos.y - 0.7);
    return out;
  }

  /** Hip sphere centre for body collisions (the body trails behind the head). */
  hipPos(out = new Vector3()) {
    this.bodyForward(out).multiplyScalar(-PLAYER.bodyLength).add(this.pos);
    out.y = Math.max(PLAYER.eyeFloorHeight - 0.05, this.pos.y - 0.05);
    return out;
  }

  // ---- physics -------------------------------------------------------------
  step(dt) {
    if (!this.active) {
      this.breath = Math.min(1, this.breath + dt / 3);
      this.stamina = Math.min(1, this.stamina + STAMINA.benchRegenPerSec * STAMINA.recoveryMultiplier * dt);
      this.vel.set(0, 0, 0);
      return;
    }
    const it = this.intent;
    const perf = this.perf();
    // Body follows the look direction; slower with the puck so a quick glance doesn't lose it.
    const dBody = Math.atan2(Math.sin(this._yaw - this.bodyYaw), Math.cos(this._yaw - this.bodyYaw));
    const bodyRate = (this.hasPuck ? PLAYER.bodyTurnRateCarrying : 12) * dt;
    this.bodyYaw += Math.max(-bodyRate, Math.min(bodyRate, dBody));
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.noTouch = Math.max(0, this.noTouch - dt);
    this.curlCooldown = Math.max(0, this.curlCooldown - dt);

    // Start a curl: only with the puck on the stick. A press during a curl/cooldown is queued.
    if (it.curl && !this.curl && this.hasPuck && !this.forced && this.curlCooldown <= 0) {
      this.curl = { dir: Math.sign(it.curl), t: 0, start: this.bodyYaw, pivot: this.stickTip(new Vector3()) };
      if (!this.infiniteBreath) {
        this.stamina = Math.max(0, this.stamina - CURL.staminaCost);
        this.breath = Math.max(0, this.breath - CURL.breathCost);
      }
      it.curl = 0;
    } else if (!this.hasPuck) it.curl = 0;

    if (it.surface && !this.forced) this.autoSurface = true;
    if (this.autoSurface && (it.dive || !this.submerged)) this.autoSurface = false;

    const moving = it.move.lengthSq() > 0.01;
    this.sprinting = it.sprint && moving && this.stamina > 0.05 && !this.forced;
    const accelMag = (this.sprinting ? PLAYER.sprintAccel : PLAYER.swimAccel) * perf * this.stats.speed;

    const acc = _v.copy(it.move).clampLength(0, 1).multiplyScalar(accelMag);
    if (it.rise) acc.y += PLAYER.verticalAccel * perf;
    if (it.dive) acc.y -= PLAYER.verticalAccel * perf;

    const surfaceY = POOL.depth;
    if (this.forced || this.autoSurface) {
      // Head straight up; limited steering.
      acc.multiplyScalar(this.forced ? 0.15 : 0.5);
      acc.y = (PLAYER.autoSurfaceSpeed - this.vel.y) * 4;
    }
    // Cannot dive again until breath has recovered after a blackout.
    if (this.forced && !this.submerged) acc.y = Math.max(acc.y, 0);

    // Slight positive buoyancy with air in the lungs.
    if (this.submerged) acc.y += PLAYER.buoyancy;

    this.vel.addScaledVector(acc, dt);
    this.vel.multiplyScalar(Math.max(0, 1 - PLAYER.drag * dt));
    this.pos.addScaledVector(this.vel, dt);

    // Floating at the surface: head up when looking level, face in the water when looking down.
    const floatY = surfaceY + (this.pitch < -0.3 ? PLAYER.surfaceEyeDown : PLAYER.surfaceEyeUp);
    const tryingDown = it.dive || it.move.y < -0.25;
    if (this.pos.y > surfaceY - 0.25 && !tryingDown && !this.forced) {
      this.pos.y += (floatY - this.pos.y) * Math.min(1, dt * 5);
      this.vel.y *= 0.9;
    }
    if (this.forced && this.pos.y > surfaceY - 0.25) {
      this.pos.y += (surfaceY + PLAYER.surfaceEyeUp - this.pos.y) * Math.min(1, dt * 5);
    }
    // Curl: swing the body round the puck so the blade stays on it (the pivot point).
    if (this.curl) {
      const c = this.curl;
      c.t += dt;
      const k = Math.min(1, c.t / CURL.duration);
      const ease = k * k * (3 - 2 * k);
      this._yaw = this.bodyYaw = c.start + c.dir * CURL.angle * ease;
      const fx = -Math.sin(this.bodyYaw), fz = -Math.cos(this.bodyYaw);
      const rx = Math.cos(this.bodyYaw), rz = -Math.sin(this.bodyYaw);
      this.pos.x = c.pivot.x - fx * PLAYER.stickForward - rx * PLAYER.stickSide * this.hand;
      this.pos.z = c.pivot.z - fz * PLAYER.stickForward - rz * PLAYER.stickSide * this.hand;
      this.vel.x *= 0.5; this.vel.z *= 0.5;
      if (k >= 1 || (!this.hasPuck && c.t > 0.1)) { this.curl = null; this.curlCooldown = CURL.cooldown; }
    }
    // Hard limits: surface, floor, walls.
    const top = surfaceY + PLAYER.surfaceEyeUp;
    if (this.pos.y > top) { this.pos.y = top; if (this.vel.y > 0) this.vel.y = 0; }
    if (this.pos.y < PLAYER.eyeFloorHeight) { this.pos.y = PLAYER.eyeFloorHeight; if (this.vel.y < 0) this.vel.y = 0; }
    const hx = POOL.length / 2 - PLAYER.wallMargin, hz = POOL.width / 2 - PLAYER.wallMargin;
    if (Math.abs(this.pos.x) > hx) { this.pos.x = Math.sign(this.pos.x) * hx; this.vel.x = 0; }
    if (Math.abs(this.pos.z) > hz) { this.pos.z = Math.sign(this.pos.z) * hz; this.vel.z = 0; }

    this.updateBreath(dt);

    // Shot charge.
    if (it.charging && !this.forced) this.charge = Math.min(1, this.charge + dt / SHOOTING.chargeTime);
    else if (!it.shoot) this.charge = 0;
  }

  updateBreath(dt) {
    const wasSubmerged = this._wasSubmerged;
    if (this.submerged) {
      this.diveTime += dt;
      if (!this.infiniteBreath) {
        let drain = 1 / (BREATH.baseHoldSeconds * this.stats.breathHold);
        if (this.sprinting) drain *= BREATH.sprintMultiplier;
        if (this.contesting) drain *= BREATH.contestMultiplier;
        this.breath = Math.max(0, this.breath - drain * dt);
        if (this.breath <= 0 && !this.forced) {
          this.forced = true;
          this.autoSurface = false;
          this.justBlackedOut = true;
        }
      }
    } else {
      if (wasSubmerged) { this.lastDiveDuration = this.diveTime; this.justSurfaced = true; }
      this.diveTime = 0;
      const staminaFactor = BREATH.lowStaminaRecoveryFactor + (1 - BREATH.lowStaminaRecoveryFactor) * this.stamina;
      this.breath = Math.min(1, this.breath + (staminaFactor / BREATH.fullRecoverySeconds) * dt);
      if (this.forced && this.breath >= BREATH.forcedResumeLevel) this.forced = false;
    }
    this._wasSubmerged = this.submerged;

    if (!this.infiniteBreath) {
      const working = this.intent.move.lengthSq() > 0.04;
      if (this.sprinting) this.stamina -= STAMINA.sprintDrainPerSec * dt;
      else if (this.submerged) this.stamina += (working ? -STAMINA.swimDrainPerSec : STAMINA.regenPerSec * STAMINA.recoveryMultiplier) * dt;
      else this.stamina += STAMINA.surfaceRegenPerSec * STAMINA.recoveryMultiplier * dt;
      if (this.contesting) this.stamina -= STAMINA.contestDrainPerSec * dt;
      this.stamina = Math.min(1, Math.max(0, this.stamina));
    } else {
      this.breath = Math.max(this.breath, this.submerged ? 1 : this.breath);
      this.stamina = 1;
    }
  }

  // ---- stick actions (called by the simulation) ---------------------------
  /** Push-pass along the floor towards `target`. Error grows with distance and fatigue. */
  doPass(puck, target) {
    if (!this.hasPuck || this.cooldown > 0) return null;
    const dx = target.x - puck.pos.x, dz = target.z - puck.pos.z;
    const dist = Math.min(PASSING.maxDistance, Math.max(PASSING.minDistance, Math.hypot(dx, dz)));
    const errDeg = (PASSING.baseErrorDeg * (1 - 0.75 * this.stats.passing)
      + PASSING.errorPerMetre * dist
      + PASSING.lowStaminaErrorDeg * (1 - this.stamina)) * (this.passErrorMul || 1);
    const ang = Math.atan2(dz, dx) + gauss() * 0.5 * errDeg * DEG;
    const speed = speedForDistance(dist + PASSING.carry) * (1 + gauss() * 0.5 * PASSING.speedErrorFrac * (1 - this.stats.passing));
    puck.vel.set(Math.cos(ang) * speed, 0, Math.sin(ang) * speed);
    this.releasePuck(puck);
    this.cooldown = PASSING.cooldown;
    if (!this.infiniteBreath) this.stamina = Math.max(0, this.stamina - STAMINA.passCost);
    return { dist, errDeg, speed };
  }

  /** Launch velocity of a flick/shot along dir (horizontal) with this charge, before aim error.
   *  Also used for the trajectory preview so the arc matches the real shot. */
  shotVelocity(dir, charge, out = new Vector3(), loft = this.loft) {
    const strength = (0.7 + 0.3 * this.stats.strength) * this.perf();
    const speed = (SHOOTING.minSpeed + (SHOOTING.maxSpeed - SHOOTING.minSpeed) * charge) * strength;
    const lift = SHOOTING.minLift + (SHOOTING.maxLift - SHOOTING.minLift) * charge + SHOOTING.loftLift * Math.pow(loft, 1.5) * charge;
    const ang = Math.atan2(dir.z, dir.x);
    return out.set(Math.cos(ang) * speed, lift, Math.sin(ang) * speed);
  }

  doShoot(puck, dir, charge = this.charge) {
    if (!this.hasPuck || this.cooldown > 0) return null;
    const v = this.shotVelocity(dir, charge, new Vector3()); // uses this.loft
    const speed = Math.hypot(v.x, v.z), lift = v.y;
    const errDeg = SHOOTING.baseErrorDeg * (1.2 - 0.6 * this.stats.passing) * (1 + (1 - this.stamina)) * (this.passErrorMul || 1);
    const ang = Math.atan2(v.z, v.x) + gauss() * 0.5 * errDeg * DEG;
    puck.vel.set(Math.cos(ang) * speed, lift, Math.sin(ang) * speed);
    puck.pos.y += 0.005;
    this.releasePuck(puck);
    this.cooldown = SHOOTING.cooldown;
    if (!this.infiniteBreath) {
      this.stamina = Math.max(0, this.stamina - STAMINA.shotCost * charge);
      this.breath = Math.max(0, this.breath - BREATH.shotCost * charge);
    }
    this.charge = 0;
    this.loft = SHOOTING.defaultLoft; // shot height 0..1 (scroll wheel / bot choice)
    return { speed, charge };
  }

  releasePuck(puck) {
    puck.lastTouch = this;
    this.hasPuck = false;
    this.noTouch = 0.3;
  }
}
