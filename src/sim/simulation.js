// The physical world: players + puck. Handles body collisions, stick-puck contact,
// possession fights (strength based), dribbling and stick actions. Rendering-free so
// it can also run headless in tests.
import { Vector3 } from 'three';
import { PLAYER, CONTEST, PUCK, BODY_BLOCK } from '../config/gameConfig.js';
import { Puck } from './puck.js';

const _tip = new Vector3();
const _a = new Vector3(), _b = new Vector3(), _n = new Vector3();

export class Simulation {
  constructor() {
    this.players = [];
    this.puck = new Puck();
    this.time = 0;
    this.controller = null;   // player currently in possession
    this.contest = false;     // sticks from both teams on the puck
    this.puckLocked = false;  // referee stoppage: nobody can touch the puck
    this.events = [];
  }

  add(player) { this.players.push(player); return player; }
  active() { return this.players.filter(p => p.active); }

  step(dt) {
    const events = (this.events = []);
    const act = this.active();
    for (const p of this.players) p.step(dt); // bench players recover inside Player.step
    for (const p of act) {
      if (p.justBlackedOut) { events.push({ type: 'blackout', player: p }); p.justBlackedOut = false; }
      if (p.justSurfaced) { events.push({ type: 'surfaced', player: p, duration: p.lastDiveDuration }); p.justSurfaced = false; }
    }
    this.collide(act, events);
    this.possession(act, dt, events);
    this.actions(act, events);
    this.puck.step(dt, events);
    this.bodyBlock(act, events);
    this.time += dt;
    return events;
  }

  // Players are two spheres each (head/shoulders and hips). Overlaps are pushed apart and
  // the approaching velocity is removed. Contacts are reported for foul detection.
  collide(act, events) {
    const r = PLAYER.bodyRadius, minD = r * 2;
    const spheres = act.map(p => [p.pos.clone(), p.hipPos()]);
    for (let i = 0; i < act.length; i++) {
      for (let j = i + 1; j < act.length; j++) {
        const A = act[i], B = act[j];
        if (A.pos.distanceToSquared(B.pos) > 4) continue;
        let contact = null;
        for (const sa of spheres[i]) for (const sb of spheres[j]) {
          _n.subVectors(sb, sa);
          const d = _n.length();
          if (d < minD && d > 1e-4) {
            _n.divideScalar(d);
            const push = (minD - d) / 2;
            A.pos.addScaledVector(_n, -push);
            B.pos.addScaledVector(_n, push);
            const aToward = A.vel.dot(_n), bToward = -B.vel.dot(_n);
            const closing = aToward + bToward;
            if (closing > 0) {
              // Inelastic: remove the closing velocity, split by who was moving in.
              A.vel.addScaledVector(_n, -Math.max(0, aToward) * 0.8);
              B.vel.addScaledVector(_n, Math.max(0, bToward) * 0.8);
            }
            if (!contact || closing > contact.closing) contact = { closing, aToward, bToward };
          }
        }
        if (contact) events.push({ type: 'contact', a: A, b: B, ...contact });
      }
    }
  }

  possession(act, dt, events) {
    const puck = this.puck;
    const prev = this.controller;
    for (const p of act) { p.hasPuck = false; p.contesting = false; }
    this.controller = null;
    this.contestants = null;
    const wasContest = this.contest;
    this.contest = false;
    // Blade velocity for everyone (used to decide if a violent swing loses the puck).
    for (const p of act) {
      p.stickTip(_tip);
      if (!p.tipVel) { p.tipVel = new Vector3(); p._prevTip = _tip.clone(); }
      p.tipVel.subVectors(_tip, p._prevTip).divideScalar(dt);
      p._prevTip.copy(_tip);
    }
    if (this.puckLocked || puck.frozen) return;

    // Who has their blade on the puck?
    const touching = [];
    for (const p of act) {
      if (!p.canPlay || p.noTouch > 0) continue;
      p.stickTip(_tip);
      const dh = Math.hypot(_tip.x - puck.pos.x, _tip.z - puck.pos.z);
      if (dh < PLAYER.stickContactRadius && Math.abs(_tip.y - puck.pos.y) < 0.14) touching.push({ p, dh });
    }
    if (!touching.length) return;
    this.contest = wasContest;

    const teams = [0, 1].map(t => touching.filter(o => o.p.team === t).sort((x, y) => x.dh - y.dh)[0]).filter(Boolean);
    let owner;
    if (teams.length === 2) {
      // Stick fight = tug of war over time. Strength (reduced by fatigue), how close the
      // blade is, a random positional advantage and per-tick noise push the tug one way;
      // the holder keeps the puck until the tug swings past a threshold (no flicker).
      const [A, B] = teams;
      if (!this.contest) { this.tug = 0; this.leverage = (Math.random() - 0.5) * CONTEST.leverage; }
      this.contest = true;
      const hold = o => (0.6 + 0.6 * o.p.stats.strength) * o.p.perf() * (1.2 - o.dh)
        * (1 + (Math.random() - 0.5) * 2 * CONTEST.holdRandomness);
      this.tug = Math.max(-1, Math.min(1, this.tug + (hold(A) - hold(B) + this.leverage) * dt * CONTEST.tugRate));
      owner = prev === A.p || prev === B.p ? prev : (this.tug >= 0 ? A.p : B.p);
      if (owner === A.p && this.tug < -CONTEST.flipAt) { owner = B.p; this.tug = 0; }
      else if (owner === B.p && this.tug > CONTEST.flipAt) { owner = A.p; this.tug = 0; }
      A.p.contesting = B.p.contesting = true;
      this.contestants = [A.p, B.p];
    } else {
      owner = teams[0].p;
      this.contest = false;
    }
    owner.hasPuck = true;
    this.controller = owner;
    if (owner !== puck.lastTouch) events.push({ type: 'touch', player: owner, prev: puck.lastTouch });
    puck.lastTouch = owner;

    // Carrying: the puck sits on the blade and moves with it. Same rule for everyone; it only
    // works within stick contact range, it loosens in a stick fight, and a blade whipped around
    // faster than maxCarrySpeed leaves the puck behind.
    if (puck.onFloor || puck.pos.y < 0.1) {
      owner.stickTip(_tip);
      const bladeSpeed = Math.hypot(owner.tipVel.x, owner.tipVel.z);
      if (bladeSpeed <= CONTEST.maxCarrySpeed) {
        const k = 1 - Math.exp(-(this.contest ? CONTEST.contestStiffness : CONTEST.holdStiffness) * dt);
        puck.pos.x += (_tip.x - puck.pos.x) * k;
        puck.pos.z += (_tip.z - puck.pos.z) * k;
        puck.vel.set(owner.tipVel.x, 0, owner.tipVel.z);
        if (this.contest) puck.vel.x += (Math.random() - 0.5) * 0.6, puck.vel.z += (Math.random() - 0.5) * 0.6;
      }
    } else {
      // Blocking an airborne flick: kill most of its speed.
      puck.vel.multiplyScalar(0.5);
    }
  }

  // Bodies on the bottom block the puck (accidental deflection is legal; only the stick
  // may be used to play it deliberately). The controller's own body is ignored.
  bodyBlock(act, events) {
    const puck = this.puck, pp = puck.pos;
    if (puck.frozen || pp.y > BODY_BLOCK.height) return;
    for (const p of act) {
      if (p === this.controller || p.noTouch > 0 || p.pos.y > BODY_BLOCK.maxEyeHeight) continue;
      // Torso = segment from the shoulders to the hips, on the floor.
      const a = _a.copy(p.pos), b = p.hipPos(_b);
      p.bodyForward(_n).multiplyScalar(0.15); a.sub(_n); // shoulders slightly behind the eyes
      const abx = b.x - a.x, abz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((pp.x - a.x) * abx + (pp.z - a.z) * abz) / (abx * abx + abz * abz)));
      const cx = a.x + abx * t, cz = a.z + abz * t;
      const dx = pp.x - cx, dz = pp.z - cz, d = Math.hypot(dx, dz);
      const minD = BODY_BLOCK.radius + PUCK.radius;
      if (d < minD && d > 1e-4) {
        const nx = dx / d, nz = dz / d;
        pp.x = cx + nx * minD; pp.z = cz + nz * minD;
        const vn = puck.vel.x * nx + puck.vel.z * nz;
        if (vn < 0) {
          puck.vel.x -= (1 + BODY_BLOCK.restitution) * vn * nx;
          puck.vel.z -= (1 + BODY_BLOCK.restitution) * vn * nz;
          if (-vn > 1) events.push({ type: 'deflect', player: p, speed: -vn });
        }
      }
    }
  }

  actions(act, events) {
    const puck = this.puck;
    for (const p of act) {
      const it = p.intent;
      if (it.pass) {
        const r = p.doPass(puck, it.pass.target);
        if (r) events.push({ type: 'pass', player: p, ...r });
        it.pass = null;
      }
      if (it.shoot) {
        const charge = p.charge;
        const r = p.doShoot(puck, it.shoot.dir, it.shoot.charge ?? charge);
        if (r) events.push({ type: 'shot', player: p, ...r });
        it.shoot = null;
        p.charge = 0;
      }
    }
  }
}

export { PUCK };
