// One bot's brain. It only writes to player.intent / yaw / pitch, exactly like the human
// controller - movement, breath, stamina and stick physics are the shared Player/Simulation code.
// Difficulty changes how fast and how well it decides, not how fast it swims.
import { Vector3 } from 'three';
import { POOL, PLAYER, PASSING, SHOOTING } from '../config/gameConfig.js';
import { BOT_TACTICS, traitsOf } from '../config/botConfig.js';

const _d = new Vector3(), _t = new Vector3(), _f = new Vector3(), _r = new Vector3();
const L = POOL.length, W = POOL.width, D = POOL.depth;

function angleDiff(a, b) { let d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); }
function yawTo(from, to) { return Math.atan2(-(to.x - from.x), -(to.z - from.z)); }

export class BotController {
  constructor(player, tactics, difficulty) {
    this.p = player;
    this.tactics = tactics;
    this.diff = difficulty;                 // already adjusted for personality (applyPersonality)
    this.traits = traitsOf(player.personality);
    player.passErrorMul = difficulty.passErrorMultiplier;
    this.timer = Math.random() * difficulty.reactionTime;
    this.target = new Vector3().copy(player.pos);
    this.faceYaw = player.yaw;
    this.facePitch = -0.4;
    this.sprint = false;
    this.plan = null;          // { kind: 'pass'|'shoot'|'dribble', ... }
    this.noise = new Vector3();
    this.surfaceAt = difficulty.surfaceAt;
    this.override = null;      // restart positioning from the referee: { target, face }
  }

  /** Called every simulation step. */
  update(dt, sim, phase) {
    const p = this.p;
    if (!p.active) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.diff.reactionTime + (Math.random() - 0.5) * 2 * this.diff.reactionJitter;
      this.decide(sim, phase);
    }
    this.execute(dt, sim);
  }

  perceivedPuck(sim) {
    return _t.copy(sim.puck.pos).add(this.noise);
  }

  decide(sim, phase) {
    const p = this.p, puck = sim.puck;
    const d = this.diff;
    const dist = p.pos.distanceTo(puck.pos);
    this.noise.set((Math.random() - 0.5), 0, (Math.random() - 0.5)).multiplyScalar(2 * d.perceptionNoise * Math.min(1, dist / 8));
    this.sprint = false;
    this.mode = 'hover';
    this.plan = p.hasPuck ? this.plan : null;
    p.intent.surface = false;

    // ---- referee stoppage: go to the assigned spot ----
    if (this.override) {
      this.mode = 'override';
      this.target.copy(this.override.target);
      this.faceYaw = yawTo(p.pos, this.override.face || puck.pos);
      this.facePitch = this.override.target.y > 1.5 ? -0.5 : -0.1;
      this.plan = null;
      return;
    }

    // ---- breath management (the thing that separates good players) ----
    if (p.submerged && !p.forced) {
      // Needs enough air left to get back up (≈ depth / 1.4 m/s of ascent).
      const ascent = (D - p.pos.y) / 1.4;
      const drainRate = 1 / (28 * p.stats.breathHold) * (p.sprinting ? 1.8 : 1);
      const reserve = this.surfaceAt + ascent * drainRate * (this.diff.decisionQuality > 0.8 ? 1 : 0);
      if (p.breath < reserve) {
        // Good bots get rid of the puck before going up.
        if (p.hasPuck && Math.random() < d.decisionQuality) {
          const pass = this.bestPass(sim, true);
          if (pass) { this.plan = pass; this.goUp = true; return; }
        }
        this.goUp = true;
      }
    }
    if (p.forced || this.goUp) {
      if (!p.submerged) { this.goUp = false; this.surfaceAt = d.surfaceAt + (Math.random() - 0.5) * 2 * d.surfaceAtJitter; }
      else {
        p.intent.surface = true;
        this.target.set(p.pos.x, D + 0.1, p.pos.z);
        this.faceYaw = yawTo(p.pos, puck.pos);
        return;
      }
    }

    const order = this.tactics.orders.get(p) || { mode: 'hover', target: p.pos.clone() };
    const atSurfaceBreathing = !p.submerged && p.breath < d.diveAt;

    if (p.hasPuck) { this.mode = 'carry'; this.decideCarrier(sim); return; }

    if (order.mode === 'sub') {
      this.target.copy(order.target);
      this.faceYaw = yawTo(p.pos, order.target);
      this.facePitch = 0;
      return;
    }

    if (order.mode === 'engage' && !atSurfaceBreathing) {
      this.mode = 'engage';
      // Go for the puck: aim the eyes so the stick blade lands on the puck.
      const pk = this.interceptPoint(sim);
      const hd = Math.hypot(pk.x - p.pos.x, pk.z - p.pos.z);
      // Approach from the side facing the goal we attack when possible (so we can carry on).
      const approachYaw = hd > 1.2 ? yawTo(p.pos, pk) : yawTo(pk, _f.set(this.tactics.oppGoalX, 0, 0)) * 0.3 + yawTo(p.pos, pk) * 0.7;
      this.faceYaw = approachYaw;
      _f.set(-Math.sin(approachYaw), 0, -Math.cos(approachYaw));
      _r.set(Math.cos(approachYaw), 0, -Math.sin(approachYaw));
      this.target.copy(pk).addScaledVector(_f, -PLAYER.stickForward).addScaledVector(_r, -PLAYER.stickSide * p.hand);
      // Duck-dive: swim along the surface until nearly above the puck, then drop.
      const onTop = !p.submerged;
      this.target.y = onTop && hd > 3.2 ? D + 0.1 : PLAYER.eyeFloorHeight;
      this.facePitch = onTop && hd > 3.2 ? -0.6 : -0.25;
      // Sprint for loose pucks / to tackle when there's air and legs.
      const contested = !sim.controller || sim.controller.team !== p.team;
      this.sprint = contested && hd < d.pressDistance && p.stamina > 0.35 && Math.random() < d.sprintWillingness;
      return;
    }

    if (order.mode === 'support' && !atSurfaceBreathing && p.breath > d.diveAt * 0.8) {
      this.mode = 'support';
      // Drop into space ahead of the carrier, ready for a pass.
      this.target.copy(order.target);
      this.target.y = PLAYER.eyeFloorHeight + 0.1;
      this.avoidOpponents(sim, this.target);
      this.faceYaw = yawTo(p.pos, puck.pos);
      this.facePitch = -0.2;
      return;
    }

    // Hover: wait on the surface above your spot, face down watching the puck, breathing.
    this.target.copy(order.target || order.home);
    this.target.y = D + 0.1;
    this.faceYaw = yawTo(p.pos, puck.pos);
    this.facePitch = -0.7;
  }

  /** Where to meet a moving puck. Good bots predict the slide; weaker ones just lead it a little. */
  interceptPoint(sim) {
    const p = this.p, puck = sim.puck;
    const base = this.perceivedPuck(sim).clone();
    const v = puck.vel;
    const sp = Math.hypot(v.x, v.z);
    if (sp < 0.3) return base;
    if (this.diff.decisionQuality < 0.6) return base.addScaledVector(v, 0.35).setY(0.015);
    // Step the puck forward (friction + drag) until we could get there first.
    const mySpeed = 1.6;
    let px = base.x, pz = base.z, vx = v.x, vz = v.z;
    for (let t = 0; t < 3; t += 0.1) {
      const reach = Math.hypot(px - p.pos.x, pz - p.pos.z) / mySpeed + (p.submerged ? 0 : 1.2);
      if (reach <= t) break;
      const s = Math.hypot(vx, vz);
      if (s < 0.05) break;
      const ns = Math.max(0, s - (0.52 + 0.35 * s) * 0.1);
      vx *= ns / s; vz *= ns / s;
      px += vx * 0.1; pz += vz * 0.1;
    }
    return base.set(Math.max(-L / 2 + 0.3, Math.min(L / 2 - 0.3, px)), 0.015, Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, pz)));
  }

  // Keep away from opponents when not playing the puck (avoids obstruction fouls).
  avoidOpponents(sim, target) {
    const p = this.p;
    for (const o of sim.players) {
      if (o.team === p.team || !o.active) continue;
      _d.subVectors(target, o.pos); _d.y = 0;
      const dd = _d.length();
      if (dd < 1.2 && dd > 0.01) target.addScaledVector(_d.normalize(), (1.2 - dd) * this.diff.avoidContact);
    }
  }

  decideCarrier(sim) {
    const p = this.p, d = this.diff;
    const ad = this.tactics.attackDir;
    const goalX = this.tactics.oppGoalX;
    const distGoal = Math.abs(goalX - p.pos.x);
    if (this.plan && (this.plan.kind === 'shoot' || this.plan.kind === 'pass')) return; // already executing

    const tr = this.traits;
    // How much pressure this player *feels* (overconfident ignores it, scared panics).
    const pressure = Math.min(1, this.pressure(sim) * (tr.pressureMul ?? 1));
    const options = [];
    const threat = this.nearestOpponent(sim);
    // Shoot?
    if (distGoal < d.shotRange && Math.abs(p.pos.z) < 3.5) {
      const aimZ = Math.max(-1.1, Math.min(1.1, p.pos.z * 0.3 + (Math.random() - 0.5) * 1.6));
      options.push({ kind: 'shoot', target: new Vector3(goalX, 0, aimZ), score: 3 + (d.shotRange - distGoal) * 0.4 - pressure + (tr.shootBias ?? 0) });
    }
    // Pass?
    const pass = this.bestPass(sim, pressure > 0.5);
    if (pass) { pass.score += tr.passBias ?? 0; options.push(pass); }
    // Curl away from a defender coming at you from the front (keeps the puck, turns you round).
    if (threat && threat.d < 1.8 && pressure > 0.4) {
      const toThreat = yawTo(p.pos, threat.o.pos);
      const off = angleDiff(toThreat, p.bodyYaw);
      if (Math.abs(off) < 0.9) options.push({ kind: 'curl', dir: off > 0 ? -1 : 1, score: 1.1 + pressure + (tr.curlBias ?? 0) });
    }
    // Flick it past the defender into space ahead (a common real tactic under pressure).
    if (pressure > 0.6 && !pass) {
      const ahead = new Vector3(p.pos.x + ad * 4, 0, p.pos.z * 0.6);
      options.push({ kind: 'shoot', flick: true, target: ahead, score: 0.4 + pressure * 1.2 });
    }
    // Dribble forward (curl away from pressure).
    const dir = new Vector3(ad, 0, 0);
    if (threat && threat.d < 2.2) {
      _d.subVectors(p.pos, threat.o.pos); _d.y = 0; _d.normalize();
      dir.addScaledVector(_d, 0.9).normalize();
    }
    // Stay off the walls a bit and away from corners (corner rule).
    if (Math.abs(p.pos.z) > W / 2 - 1.5) dir.z -= Math.sign(p.pos.z) * 0.5;
    options.push({ kind: 'dribble', dir: dir.normalize(), score: 1.5 - pressure * 1.2 + BOT_TACTICS.carryTowardGoalBias + (tr.dribbleBias ?? 0) });

    options.sort((a, b) => b.score - a.score);
    const choice = Math.random() < d.decisionQuality ? options[0] : options[Math.floor(Math.random() * options.length)];
    this.plan = choice;
    this.sprint = choice.kind === 'dribble' && pressure < 0.5 && p.stamina > 0.4 && Math.random() < d.sprintWillingness;
    // Shot power by distance: a full flick from close in sails over the 18 cm goal.
    if (choice.kind === 'shoot') {
      this.plan.charge = choice.flick ? 0.35 + Math.random() * 0.2
        : Math.min(d.shotPower, Math.max(0.3, distGoal / 5.5)) * (0.9 + Math.random() * 0.2);
      // Height: goal shots stay low (the goal is 18 cm high); flicks lift over a defender.
      this.plan.loft = choice.flick ? 0.3 + Math.random() * 0.2 : 0.05 + Math.random() * 0.1;
    }
  }

  pressure(sim) {
    const n = this.nearestOpponent(sim);
    if (!n) return 0;
    return Math.max(0, 1 - n.d / (BOT_TACTICS.pressureRadius * 2));
  }

  nearestOpponent(sim) {
    let best = null;
    for (const o of sim.players) {
      if (o.team === this.p.team || !o.active || !o.submerged) continue;
      const d = o.pos.distanceTo(this.p.pos);
      if (!best || d < best.d) best = { o, d };
    }
    return best;
  }

  /** Scores pass options to teammates who are low enough to receive and not marked. */
  bestPass(sim, urgent) {
    const p = this.p, ad = this.tactics.attackDir;
    let best = null;
    for (const m of sim.players) {
      if (m === p || m.team !== p.team || !m.active || m.forced || m.autoSurface) continue;
      // Receivers already low, or rested team-mates at the surface who can drop onto the pass.
      const low = m.pos.y < 1.3 || (m.vel.y < -0.3 && m.pos.y < 2);
      const canDrop = !m.submerged && m.breath >= this.diff.diveAt * 0.9 && !m.goingToBench;
      if (!low && !canDrop) continue;
      const tgt = m.stickTip(new Vector3()).addScaledVector(m.vel, BOT_TACTICS.passLookahead);
      tgt.y = 0;
      const dist = Math.hypot(tgt.x - p.pos.x, tgt.z - p.pos.z);
      if (dist < 1.8 || dist > PASSING.maxDistance || (!low && dist < 3.5)) continue;
      // Is the lane clear of opponents?
      let open = 3;
      for (const o of sim.players) {
        if (o.team === p.team || !o.active || o.pos.y > 1.2) continue;
        open = Math.min(open, distToSegment(o.pos, p.pos, tgt));
      }
      if (open < BOT_TACTICS.openSpaceRadius * 0.6) continue;
      // Passing backwards means turning with the puck first - avoid unless there's no pressure.
      const off = Math.abs(angleDiff(yawTo(p.pos, tgt), p.yaw));
      if (off > 1.65 && urgent) continue;
      const gain = (tgt.x - p.pos.x) * ad;
      let score = 1.2 + gain * 0.35 + open * 0.5 - dist * 0.08 + (urgent ? 1.2 : 0) + m.breath * 0.5;
      if (m.isHuman && m.callingUntil > sim.time) score += 4; // you called for it
      if (!best || score > best.score) best = { kind: 'pass', target: tgt, receiver: m, score };
    }
    return best;
  }

  execute(dt, sim) {
    const p = this.p, it = p.intent;
    it.pass = null; it.shoot = null;
    it.rise = false; it.dive = false;

    // Carrier plans: turn to face, then pass / charge + shoot / dribble.
    if (p.hasPuck && this.plan && !this.override) {
      const plan = this.plan;
      if (plan.kind === 'curl') {
        it.curl = plan.dir;
        this.faceYaw = p.bodyYaw + plan.dir * Math.PI; // keep facing the new way afterwards
        this.plan = null;
      } else if (plan.kind === 'dribble') {
        this.faceYaw = Math.atan2(-plan.dir.x, -plan.dir.z);
        this.target.copy(p.pos).addScaledVector(plan.dir, 2);
        this.target.y = PLAYER.eyeFloorHeight;
        it.charging = false;
      } else {
        this.faceYaw = yawTo(p.stickTip(_t), plan.target);
        this.target.copy(p.pos); this.target.y = PLAYER.eyeFloorHeight;
        const err = Math.abs(angleDiff(this.faceYaw, p.yaw));
        // Push passes can go sideways off the stick without turning (up to ~95 degrees).
        if (plan.kind === 'pass' && err < 1.65) {
          it.pass = { target: plan.target.clone() };
          // Tell the receiver to drop onto it.
          if (plan.receiver) plan.receiver.expectPass = sim.time + 3;
          this.plan = null;
        }
        if (plan.kind === 'shoot') {
          if (err < 0.35) it.charging = true;
          if (p.charge >= plan.charge) { it.charging = false; p.loft = plan.loft ?? 0.1; it.shoot = { dir: p.flatForward(new Vector3()) }; this.plan = null; }
        }
      }
    } else if (!p.hasPuck) {
      it.charging = false;
      if (this.plan && this.plan.kind !== 'pass') this.plan = null;
    }

    // Turn (limited rate, same for everyone). A curl in progress controls the facing.
    if (p.curl) { it.move.set(0, 0, 0); it.sprint = false; return; }
    // With the puck on the stick, turn gently or the blade leaves it behind (same physics as you).
    const maxTurn = (p.hasPuck ? PLAYER.turnRateCarrying : PLAYER.turnRateBot) * dt;
    p.yaw += Math.max(-maxTurn, Math.min(maxTurn, angleDiff(this.faceYaw, p.yaw)));
    p.pitch += (this.facePitch - p.pitch) * Math.min(1, dt * 4);

    // Steering towards the target with arrival slowdown.
    _d.subVectors(this.target, p.pos);
    const dist = _d.length();
    if (dist > 0.05) {
      _d.divideScalar(dist).multiplyScalar(Math.min(1, dist / 0.8));
      it.move.copy(_d);
    } else it.move.set(0, 0, 0);
    // Not playing the puck: steer around other swimmers (avoids obstruction and pile-ups).
    const puckFar = p.pos.distanceTo(sim.puck.pos) > 2;
    if ((this.mode !== 'engage' || puckFar) && this.mode !== 'carry') {
      for (const o of sim.players) {
        if (o === p || !o.active) continue;
        _d.subVectors(p.pos, o.pos);
        const dd = _d.length();
        if (dd < 1.3 && dd > 0.01) {
          const w = (o.team === p.team ? 0.6 : 0.4 + this.diff.avoidContact) * (1.3 - dd) / 1.3 * (this.mode === 'engage' ? 0.4 : 1);
          it.move.addScaledVector(_d.normalize(), w * 1.5);
        }
      }
      it.move.clampLength(0, 1);
    }

    it.sprint = this.sprint && dist > 1;
    if (this.target.y < p.pos.y - 0.4 && p.pos.y > D - 0.3) it.dive = true;
  }
}

function distToSegment(pt, a, b) {
  const abx = b.x - a.x, abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * abx + (pt.z - a.z) * abz) / (abx * abx + abz * abz || 1)));
  return Math.hypot(pt.x - (a.x + abx * t), pt.z - (a.z + abz * t));
}

export { SHOOTING };
