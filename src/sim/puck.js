// Puck physics: slides on the floor with friction, flies briefly through the water
// when flicked (reduced gravity + quadratic drag), bounces off walls, and detects goals.
import { Vector3 } from 'three';
import { POOL, PUCK } from '../config/gameConfig.js';

const FLOOR_Y = PUCK.thickness / 2; // puck centre height when lying on the floor

export class Puck {
  constructor() {
    this.pos = new Vector3(0, FLOOR_Y, 0);
    this.vel = new Vector3();
    this.frozen = false;        // held still by the referee before a restart
    this.lastTouch = null;      // player who last played it
    this.goalScored = 0;        // +1 / -1 once it has scored at that end (until reset)
  }

  get onFloor() { return this.pos.y <= FLOOR_Y + 0.003; }

  reset(x = 0, z = 0) {
    this.pos.set(x, FLOOR_Y, z);
    this.vel.set(0, 0, 0);
    this.goalScored = 0;
    this.lastTouch = null;
  }

  /** Advances the puck. Pushes {type:'goal', end} and {type:'wall', ...} into events. */
  step(dt, events) {
    if (this.frozen) { this.vel.set(0, 0, 0); return; }
    const p = this.pos, v = this.vel;

    if (p.y > FLOOR_Y + 0.002 || v.y > 0.01) {
      // In the water column: effective gravity + quadratic drag.
      v.y -= PUCK.gravity * dt;
      const s = v.length();
      if (s > 0) v.multiplyScalar(Math.max(0, 1 - PUCK.waterDrag * s * dt));
    } else {
      // Sliding: Coulomb friction (normal force from effective weight) + linear water drag.
      p.y = FLOOR_Y;
      if (v.y < 0) v.y = 0;
      const hs = Math.hypot(v.x, v.z);
      if (hs > 0) {
        const dec = (PUCK.floorFriction * PUCK.gravity + PUCK.floorDrag * hs) * dt;
        const ns = Math.max(0, hs - dec);
        v.x *= ns / hs; v.z *= ns / hs;
      }
    }

    // Cap the horizontal speed only, so a full flick can still lob high.
    const hsp = Math.hypot(v.x, v.z);
    if (hsp > PUCK.maxSpeed) { v.x *= PUCK.maxSpeed / hsp; v.z *= PUCK.maxSpeed / hsp; }
    p.addScaledVector(v, dt);

    // Floor bounce (flicks landing).
    if (p.y < FLOOR_Y) {
      p.y = FLOOR_Y;
      v.y = v.y < -0.5 ? -v.y * PUCK.floorRestitution : 0;
    }
    // The puck cannot leave the water.
    const top = POOL.depth - 0.05;
    if (p.y > top) { p.y = top; if (v.y > 0) v.y = 0; }

    // End walls, with goal troughs.
    const halfL = POOL.length / 2;
    for (const end of [1, -1]) {
      const inTroughX = p.x * end >= halfL - POOL.goalDepth + PUCK.radius; // wholly inside the goal volume
      const inMouth = Math.abs(p.z) <= POOL.goalWidth / 2 - PUCK.radius;
      const lowEnough = p.y + PUCK.thickness / 2 <= POOL.goalHeight;
      if (inTroughX && inMouth && lowEnough && !this.goalScored) {
        // (CMAS 15.4.1) wholly inside and touching bottom/back of the trough.
        this.goalScored = end;
        events.push({ type: 'goal', end, by: this.lastTouch });
      }
      if (p.x * end > halfL - PUCK.radius) {
        p.x = end * (halfL - PUCK.radius);
        if (v.x * end > 0) {
          events.push({ type: 'wall', axis: 'x', end, speed: Math.abs(v.x), pos: p.clone() });
          v.x = -v.x * PUCK.wallRestitution;
          v.z *= 0.85;
        }
      }
    }
    // Side walls.
    const halfW = POOL.width / 2 - PUCK.radius;
    if (Math.abs(p.z) > halfW) {
      const side = Math.sign(p.z);
      p.z = side * halfW;
      if (v.z * side > 0) {
        events.push({ type: 'wall', axis: 'z', end: side, speed: Math.abs(v.z), pos: p.clone() });
        v.z = -v.z * PUCK.wallRestitution;
        v.x *= 0.85;
      }
    }
  }
}

/**
 * Predicts a puck's path with the same physics as Puck.step (players/bodies are ignored).
 * Returns { points: [{pos, air}], landing, stop, peak, airDist, totalDist, goal, overGoal }.
 */
export function predictPath(start, vel, maxT = 4) {
  const p = new Puck();
  p.pos.copy(start); p.vel.copy(vel);
  const points = [];
  const events = [];
  let landing = null, peak = start.y, t = 0, overGoal = false, goal = false, step = 0;
  const dt = 1 / 60;
  while (t < maxT) {
    events.length = 0;
    const wasAir = !p.onFloor;
    p.step(dt, events);
    t += dt; step++;
    peak = Math.max(peak, p.pos.y);
    const air = !p.onFloor;
    if (wasAir && !air && !landing) landing = p.pos.clone();
    if (step % (air ? 2 : 4) === 0) points.push({ pos: p.pos.clone(), air });
    for (const e of events) {
      if (e.type === 'goal') goal = true;
      // Hitting the end wall above the goal mouth: "over the bar".
      if (e.type === 'wall' && e.axis === 'x' && Math.abs(e.pos.z) < POOL.goalWidth / 2 && e.pos.y + PUCK.thickness / 2 > POOL.goalHeight) overGoal = true;
    }
    if (goal) break;
    if (!air && p.vel.length() < 0.05) break;
  }
  points.push({ pos: p.pos.clone(), air: !p.onFloor });
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  return {
    points, landing, stop: p.pos.clone(), peak: peak - FLOOR_Y,
    airDist: landing ? flat(landing, start) : 0, totalDist: flat(p.pos, start), goal, overGoal,
  };
}

// Table of "launch speed -> sliding distance" so passes can be aimed at a distance.
// Built by running the same friction model the puck uses.
const SPEED_TABLE = (() => {
  const rows = [];
  for (let v0 = 0; v0 <= PUCK.maxSpeed; v0 += 0.05) {
    let v = v0, d = 0;
    const dt = 1 / 240;
    while (v > 0.001 && d < 60) {
      v = Math.max(0, v - (PUCK.floorFriction * PUCK.gravity + PUCK.floorDrag * v) * dt);
      d += v * dt;
    }
    rows.push([v0, d]);
  }
  return rows;
})();

/** Launch speed needed for a floor pass to slide `dist` metres (then stop). */
export function speedForDistance(dist) {
  for (let i = 1; i < SPEED_TABLE.length; i++) {
    if (SPEED_TABLE[i][1] >= dist) {
      const [v0, d0] = SPEED_TABLE[i - 1], [v1, d1] = SPEED_TABLE[i];
      return v0 + (v1 - v0) * ((dist - d0) / Math.max(1e-6, d1 - d0));
    }
  }
  return PUCK.maxSpeed;
}

export { FLOOR_Y as PUCK_FLOOR_Y };
