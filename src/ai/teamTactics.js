// Team-level coordination for one side: formation spots, who "drops" to the puck
// (cycling - most of the team waits at the surface breathing while 1-2 play on the
// bottom), and when tired players go to the bench.
import { Vector3 } from 'three';
import { POOL } from '../config/gameConfig.js';
import { FORMATION, traitsOf } from '../config/botConfig.js';

const L = POOL.length, W = POOL.width;

export class TeamTactics {
  constructor(team, squad, difficulty, formation = FORMATION) {
    this.team = team;
    this.formation = formation;  // six slots (botConfig.FORMATIONS)
    this.squad = squad;          // all 10 players of this team
    this.diff = difficulty;
    this.attackDir = team === 0 ? 1 : -1;
    this.orders = new Map();     // player -> { mode, target }
    this.timer = 0;
    this.droppers = new Set();
  }

  get ownGoalX() { return -this.attackDir * L / 2; }
  get oppGoalX() { return this.attackDir * L / 2; }

  /** The formation slot for a role (fallback: the middle-most slot). */
  slotOf(role) { return this.formation.find(r => r.role === role) || this.formation.find(r => r.line === 'mid') || this.formation[0]; }

  /** Formation spot for a role, relative to where the puck is. */
  homeFor(role, puck) {
    const f = this.slotOf(role);
    const ad = this.attackDir;
    let x = puck.x + ad * f.ahead;
    // Don't get dragged too close to our own goal / beyond the far wall.
    const minX = this.ownGoalX + ad * f.minFromOwnGoal;
    if ((x - minX) * ad < 0) x = minX;
    x = Math.max(-L / 2 + 1, Math.min(L / 2 - 1, x));
    let z = f.lane * (1 - f.laneFollow) + puck.z * f.laneFollow;
    // Lanes are from the team's own view: facing +x, right is +z; facing -x, right is -z.
    if (ad < 0) z = -f.lane * (1 - f.laneFollow) + puck.z * f.laneFollow;
    z = Math.max(-W / 2 + 0.8, Math.min(W / 2 - 0.8, z));
    return new Vector3(x, 0.3, z);
  }

  /** Re-plan every ~0.25 s. `human` is counted as a dropper when they're on the bottom near the puck. */
  update(dt, sim, human, phase) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.25;
    const puck = sim.puck.pos;
    const active = this.squad.filter(p => p.active);
    const bots = active.filter(p => !p.isHuman);
    const ctrl = sim.controller;
    const situation = ctrl ? (ctrl.team === this.team ? 'attack' : 'defend') : 'loose';
    this.situation = situation;

    // ---- choose droppers (cycling) ----
    let max = this.diff.maxDroppers;
    const distToOwnGoal = Math.abs(puck.x - this.ownGoalX);
    if (situation === 'defend' && distToOwnGoal < 8) max += 1; // all hands near our goal
    // Loose puck with nobody of ours near it: send an extra player.
    if (situation === 'loose' && !active.some(p => p.submerged && p.pos.distanceTo(puck) < 3)) max += 1;
    const humanDown = human && human.team === this.team && human.active && human.submerged && human.pos.distanceTo(puck) < 3.5;
    if (humanDown) max -= 1;

    const keep = [...this.droppers].filter(p => p.active && !p.forced && !p.autoSurface && !p.goingToBench && p.breath > this.diff.surfaceAt);
    const scored = bots
      .filter(p => !keep.includes(p) && !p.forced && !p.goingToBench && p.breath >= this.diff.diveAt)
      .map(p => {
        const f = this.slotOf(p.role);
        const dh = Math.hypot(p.pos.x - puck.x, p.pos.z - puck.z);
        // Being goal-side of the puck matters when defending.
        const goalSide = ((this.ownGoalX - p.pos.x) * this.attackDir < (this.ownGoalX - puck.x) * this.attackDir) ? 0 : 2;
        // Personality: greedy/aggressive players go for the puck more, shy/scared/lazy ones less.
        const eager = f.drop * (traitsOf(p.personality).dropMul ?? 1);
        const cost = (dh + p.pos.y * 0.8 + (situation === 'defend' ? goalSide : 0)) / (0.5 + eager) - p.breath;
        return { p, cost };
      })
      .sort((a, b) => a.cost - b.cost);
    // Players who have just been passed to always go (they are the target of the pass).
    const receivers = bots.filter(p => p.expectPass > sim.time && !p.forced);
    // A loose puck sliding at our goal: the best-placed low defender goes to block it.
    const v = sim.puck.vel;
    if (!ctrl && v.x * -this.attackDir > 1 && Math.abs(puck.x - this.ownGoalX) < 9) {
      const blocker = bots.filter(p => !p.forced && p.submerged && p.breath > this.diff.surfaceAt)
        .sort((a, b) => Math.abs(a.pos.x - this.ownGoalX) + Math.abs(a.pos.z - puck.z) - Math.abs(b.pos.x - this.ownGoalX) - Math.abs(b.pos.z - puck.z))[0];
      if (blocker && !receivers.includes(blocker)) receivers.push(blocker);
    }
    const droppers = [...receivers, ...keep.filter(p => !receivers.includes(p)).slice(0, Math.max(0, max - receivers.length))];
    for (const s of scored) { if (droppers.length >= max) break; if (!droppers.includes(s.p)) droppers.push(s.p); }
    this.droppers = new Set(droppers);

    // ---- orders ----
    for (const p of bots) {
      if (p.goingToBench) { this.orders.set(p, { mode: 'sub', target: this.subSpot() }); continue; }
      const home = this.homeFor(p.role, puck);
      // Back guards the goal mouth on the bottom when an opponent carries the puck close to our goal.
      const threat = situation === 'defend' && Math.abs(ctrl.pos.x - this.ownGoalX) < 8;
      if (this.slotOf(p.role).guard && threat && !this.droppers.has(p) && p.breath >= this.diff.diveAt * 0.7) {
        const g = new Vector3(this.ownGoalX + this.attackDir * 1.0, 0.3, Math.max(-1.2, Math.min(1.2, puck.z * 0.4)));
        this.orders.set(p, { mode: 'support', target: g, home: g });
        continue;
      }
      if (this.droppers.has(p)) this.orders.set(p, { mode: 'engage', target: puck.clone(), home });
      else if (situation === 'attack' && this.isSupportRole(p) && p.breath >= this.diff.diveAt && p.stamina > 0.3) {
        // Forwards drop ahead of the carrier to receive a pass.
        this.orders.set(p, { mode: 'support', target: home, home });
      } else this.orders.set(p, { mode: 'hover', target: home, home });
    }
  }

  /** Forwards drop in to receive; team players join from midfield too, shy/lazy ones don't. */
  isSupportRole(p) {
    const m = traitsOf(p.personality).supportMul ?? 1;
    const line = this.slotOf(p.role).line;
    return m >= 0.5 && (line === 'forward' || (line === 'mid' && m > 1.2));
  }

  /** Centre of this team's substitution area on the surface next to the deck (CMAS 15.2.1.5). */
  subSpot() {
    const x = this.ownGoalX + this.attackDir * (POOL.subZoneFrom + POOL.subZoneTo) / 2;
    return new Vector3(x, POOL.depth, POOL.subSide * (W / 2 - 0.5));
  }
  inSubZone(p) {
    const fromEnd = (p.pos.x - this.ownGoalX) * this.attackDir;
    return fromEnd >= POOL.subZoneFrom - 0.5 && fromEnd <= POOL.subZoneTo + 0.5
      && p.pos.z * POOL.subSide > W / 2 - 1.3 && !p.submerged;
  }

  /** Tired bots head for the bench; a rested substitute replaces them on arrival. */
  manageSubs(bench, onSwap, now = 0) {
    const rested = bench.filter(b => !b.isHuman && b.stamina > 0.85);
    let pending = this.squad.filter(p => p.goingToBench).length;
    for (const p of this.squad) {
      if (!p.active || p.isHuman) continue;
      if (p.enteredAt == null) p.enteredAt = now;
      const tired = p.stamina < this.diff.subStamina || now - p.enteredAt > this.diff.subAfterSeconds;
      if (!p.goingToBench && tired && !p.hasPuck && rested.length > pending && !this.droppers.has(p)) {
        p.goingToBench = true; pending++;
      }
      if (p.goingToBench && this.inSubZone(p)) {
        const sub = bench.filter(b => !b.isHuman && b.stamina > 0.6).sort((a, b) => b.stamina - a.stamina)[0];
        // The referee may bring the human on instead, or ask this bot to wait (returns false).
        if (onSwap(p, sub || null) !== false) p.goingToBench = false;
      }
    }
  }
}
