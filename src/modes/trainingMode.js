// Training: you alone in the pool with a puck and drill props. Breath/stamina work as in a
// match unless switched off in the Training menu. Each drill reports stats at the end.
import * as THREE from 'three';
import { Simulation } from '../sim/simulation.js';
import { Player } from '../sim/player.js';
import { makePlayer } from '../sim/roster.js';
import { speedForDistance } from '../sim/puck.js';
import { POOL, SHOOTING, SIDE } from '../config/gameConfig.js';
import { loadBest, saveBest } from '../config/settings.js';
import { DRILLS } from './drills.js';

const L = POOL.length, W = POOL.width;
const fmt = s => s.toFixed(1) + ' s';

export class TrainingMode {
  constructor(game, drillId, settings) {
    this.kind = 'training';
    this.game = game;
    this.settings = settings;
    this.drillId = drillId;
    SIDE.humanTeam = 0;
    this.sim = new Simulation();
    this.human = this.sim.add(makePlayer(0, 0, game.setup.profile, true, settings.handedness)); // your profile: looks + stats
    this.human.infiniteBreath = !settings.trainingBreath;
    this.meta = DRILLS.find(d => d.id === drillId);
    this.props = new THREE.Group();
    game.scene.add(this.props);
    this.time = 0;
    this.done = false;
    this.timers = [];
    const Drill = { free: FreeSwim, shooting: Shooting, passing: Passing, slalom: Slalom, breath: BreathHold }[drillId];
    this.drill = new Drill(this);
  }

  start() {
    const h = this.human;
    h.pos.set(-4, POOL.depth + 0.1, 0);
    h.yaw = -Math.PI / 2; // face +x (towards the goal you attack)
    h.pitch = -0.35;
    this.sim.puck.reset(-2, 0);
    this.drill.setup();
    this.game.hud.message(this.meta.name, this.drill.intro || this.meta.desc, '', 5,
      this.human.infiniteBreath ? 'Breath & stamina OFF (skills only)' : 'Breath & stamina ON');
  }

  step(dt) {
    this.time += dt;
    for (const t of this.timers) if ((t.t -= dt) <= 0 && !t.fired) { t.fired = true; t.fn(); }
    this.timers = this.timers.filter(t => !t.fired);
    const events = this.sim.step(dt);
    if (!this.done) this.drill.step(dt, events);
    return events;
  }

  hudExtra() { return { sim: this.sim }; }
  callForPass() { this.msg('Nobody to pass to in training', '', '', 1.2); }

  updateHud(hud) { hud.setDrillPanel(this.meta.name, this.drill.hudRows()); }

  msg(title, body = '', type = '', dur = 2.5) { this.game.hud.message(title, body, type, dur); }

  /** Ends the drill and shows the stats screen (with best scores). */
  finish() {
    if (this.done) return;
    this.done = true;
    const r = this.drill.results();
    const best = loadBest();
    let isBest = false;
    if (r.score != null) {
      const prev = best[this.drillId];
      isBest = prev == null || (r.lowerIsBetter ? r.score < prev : r.score > prev);
      if (isBest) { best[this.drillId] = r.score; saveBest(best); }
    }
    const rows = [...r.rows];
    if (r.score != null) rows.push(['Best score', `${r.format ? r.format(best[this.drillId]) : best[this.drillId]}${isBest ? '  NEW!' : ''}`, isBest]);
    this.game.showResults('drillStats', { title: `${this.meta.name} - results`, rows, note: r.note });
  }

  /** Runs fn after `sec` seconds of game time (pauses with the game). */
  later(sec, fn) { this.timers.push({ t: sec, fn }); }

  addProp(o) { this.props.add(o); return o; }
  dispose() { this.game.scene.remove(this.props); }
}

// ---------------------------------------------------------------------------
class FreeSwim {
  constructor(m) { this.m = m; this.touches = 0; this.passes = 0; this.shots = 0; this.dives = []; }
  setup() { this.intro = 'Swim, dribble, pass and flick. Pause (Esc) and choose "End drill" for stats.'; }
  step(dt, events) {
    for (const e of events) {
      if (e.type === 'touch' && e.player.isHuman) this.touches++;
      if (e.type === 'pass') this.passes++;
      if (e.type === 'shot') this.shots++;
      if (e.type === 'goal') { this.m.msg('GOAL!', '', 'goal', 2); this.m.later(1.5, () => this.m.sim.puck.reset(0, 0)); }
      if (e.type === 'surfaced' && e.duration > 2) this.dives.push(e.duration);
    }
  }
  hudRows() {
    const h = this.m.human;
    return [['Time', Math.floor(this.m.time) + ' s'], ['Puck touches', this.touches], ['Dive', h.submerged ? fmt(h.diveTime) : '-']];
  }
  results() {
    return {
      rows: [['Time in pool', fmt(this.m.time)], ['Puck touches', this.touches], ['Passes', this.passes], ['Shots', this.shots],
        ['Dives', this.dives.length], ['Longest dive', this.dives.length ? fmt(Math.max(...this.dives)) : '-']],
    };
  }
}

// ---------------------------------------------------------------------------
class Shooting {
  constructor(m) { this.m = m; this.total = 10; this.taken = 0; this.goals = 0; this.powers = []; this.pending = null; this.wait = 0; }
  setup() {
    this.intro = 'Score in the far goal. Hold right-click to charge, release to shoot. 10 shots.';
    this.spawn();
  }
  spawn() {
    const x = L / 2 - 4 - Math.random() * 5, z = (Math.random() - 0.5) * 7;
    this.m.sim.puck.reset(x, z);
    this.spotStart = this.m.time;
  }
  step(dt, events) {
    const puck = this.m.sim.puck;
    for (const e of events) {
      if ((e.type === 'shot' || e.type === 'pass') && e.player.isHuman && !this.pending) {
        this.taken++;
        const pct = e.type === 'shot' ? Math.round(e.speed / (SHOOTING.maxSpeed) * 100) : 0;
        if (e.type === 'shot') this.powers.push(e.speed);
        this.pending = { t: 0 };
        this.m.msg(e.type === 'shot' ? `Shot power ${e.speed.toFixed(1)} m/s` : 'Push shot', e.type === 'shot' ? powerBar(pct) : '', '', 1.8);
      }
      if (e.type === 'goal' && this.pending && !this.pending.result) {
        this.goals++;
        this.pending.result = 'goal';
        this.m.msg('GOAL!', `${this.goals} / ${this.taken}`, 'goal', 1.8);
      }
    }
    if (this.pending) {
      this.pending.t += dt;
      const stopped = this.pending.t > 0.6 && puck.vel.length() < 0.05;
      if (!this.pending.result && (stopped || this.pending.t > 5)) {
        this.pending.result = 'miss';
        this.m.msg('Miss', `${this.goals} / ${this.taken}`, 'bad', 1.5);
      }
      if (this.pending.result) {
        this.wait += dt;
        if (this.wait > 1.3) {
          this.pending = null; this.wait = 0;
          if (this.taken >= this.total) this.m.finish(); else this.spawn();
        }
      }
    }
  }
  hudRows() {
    const last = this.powers.length ? this.powers[this.powers.length - 1].toFixed(1) + ' m/s' : '-';
    return [['Shots', `${this.taken} / ${this.total}`], ['Goals', this.goals], ['Last power', last]];
  }
  results() {
    const avg = this.powers.length ? this.powers.reduce((a, b) => a + b, 0) / this.powers.length : 0;
    return {
      rows: [['Goals', `${this.goals} / ${this.taken}`], ['Accuracy', this.taken ? Math.round(this.goals / this.taken * 100) + '%' : '-'],
        ['Average shot power', avg ? avg.toFixed(1) + ' m/s' : '-'], ['Hardest shot', this.powers.length ? Math.max(...this.powers).toFixed(1) + ' m/s' : '-']],
      score: this.goals, format: v => `${v} goals`,
      note: 'Tip: lifted shots that are too high hit the wall above the goal. Longer charges hit harder but lift more.',
    };
  }
}

function powerBar(pct) {
  const col = pct > 85 ? '#ff6b6b' : pct > 55 ? '#ffe066' : '#7dffb0';
  return `<div style="height:8px;background:rgba(255,255,255,.15);border-radius:4px;margin-top:4px"><div style="width:${Math.min(100, pct)}%;height:100%;background:${col};border-radius:4px"></div></div>`;
}

// ---------------------------------------------------------------------------
// Targets are painted panels at the bottom of the walls. Any wall hit rebounds the puck to you.
class Passing {
  constructor(m) {
    this.m = m; this.total = 10; this.taken = 0; this.hits = 0; this.scores = [];
    this.targets = [
      { axis: 'z', side: 1, c: -4 }, { axis: 'z', side: 1, c: 3 },
      { axis: 'z', side: -1, c: -2 }, { axis: 'z', side: -1, c: 5 },
      { axis: 'x', side: 1, c: -4.5 }, { axis: 'x', side: 1, c: 4.5 },
    ];
    this.halfW = 0.7;
    this.active = 0;
    this.pending = null;
  }
  setup() {
    this.intro = 'Pass (left-click) or flick into the lit target. The wall rebounds the puck back to you. 10 passes.';
    const h = this.m.human;
    h.pos.set(0, POOL.depth + 0.1, 0);
    this.m.sim.puck.reset(0.8, 0);
    for (const t of this.targets) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x000000, roughness: 0.5 });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(this.halfW * 2, 0.35), mat);
      const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.35), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }));
      inner.position.z = 0.002;
      panel.add(inner);
      if (t.axis === 'z') { panel.position.set(t.c, 0.175, t.side * (W / 2 - 0.01)); panel.rotation.y = t.side > 0 ? Math.PI : 0; }
      else { panel.position.set(t.side * (L / 2 - 0.01), 0.175, t.c); panel.rotation.y = -t.side * Math.PI / 2; }
      t.mesh = this.m.addProp(panel);
    }
    this.pick();
  }
  pick() {
    let n;
    do { n = Math.floor(Math.random() * this.targets.length); } while (n === this.active && this.targets.length > 1);
    this.active = n;
    this.targets.forEach((t, i) => {
      t.mesh.material.color.setHex(i === n ? 0x1fae5b : 0x333333);
      t.mesh.material.emissive.setHex(i === n ? 0x1fae5b : 0x000000);
      t.mesh.material.emissiveIntensity = i === n ? 0.8 : 0;
    });
  }
  rebound() {
    // Send the puck back towards the player (like a rebound board), stopping just short.
    const puck = this.m.sim.puck, h = this.m.human;
    const to = new THREE.Vector3(h.pos.x - puck.pos.x, 0, h.pos.z - puck.pos.z);
    const d = Math.max(0.5, to.length() - 0.7);
    to.normalize().multiplyScalar(speedForDistance(Math.min(9, d)));
    puck.vel.set(to.x, 0, to.z);
  }
  step(dt, events) {
    const puck = this.m.sim.puck;
    for (const e of events) {
      if ((e.type === 'pass' || e.type === 'shot') && e.player.isHuman && !this.pending) {
        this.taken++;
        this.pending = { t: 0 };
      }
      if (e.type === 'wall' && this.pending && !this.pending.resolved) {
        const t = this.targets[this.active];
        const onWall = t.axis === e.axis && t.side === e.end;
        const along = t.axis === 'z' ? e.pos.x : e.pos.z;
        const off = Math.abs(along - t.c);
        if (onWall && off <= this.halfW && e.pos.y < 0.4) {
          const score = Math.round(100 - (off / this.halfW) * 70);
          this.hits++; this.scores.push(score);
          this.m.msg(`Hit! ${score} pts`, off < 0.15 ? 'Dead centre' : '', 'goal', 1.5);
        } else {
          this.scores.push(0);
          this.m.msg('Missed the target', '', 'bad', 1.5);
        }
        this.pending.resolved = true;
        this.rebound();
      }
    }
    if (this.pending) {
      this.pending.t += dt;
      // Pass died before reaching a wall.
      if (!this.pending.resolved && this.pending.t > 0.8 && puck.vel.length() < 0.05) {
        this.scores.push(0); this.pending.resolved = true;
        this.m.msg('Too short', '', 'bad', 1.5);
        this.rebound();
      }
      if (this.pending.resolved && this.pending.t > 1.2) {
        this.pending = null;
        if (this.taken >= this.total) this.m.later(1.2, () => this.m.finish()); else this.pick();
      }
    }
  }
  hudRows() {
    return [['Passes', `${this.taken} / ${this.total}`], ['Hits', this.hits], ['Points', this.scores.reduce((a, b) => a + b, 0)]];
  }
  results() {
    const pts = this.scores.reduce((a, b) => a + b, 0);
    return {
      rows: [['Targets hit', `${this.hits} / ${this.taken}`], ['Accuracy', this.taken ? Math.round(this.hits / this.taken * 100) + '%' : '-'],
        ['Average points per pass', this.taken ? Math.round(pts / this.taken) : '-'], ['Total points', pts]],
      score: pts, format: v => `${v} pts`,
      note: 'Long passes and low stamina add aim error. The ring colour shows expected accuracy.',
    };
  }
}

// ---------------------------------------------------------------------------
class Slalom {
  constructor(m) {
    this.m = m;
    this.markers = [-7, -4, -1, 2, 5, 8].map((x, i) => ({ x, z: 0, side: i % 2 ? 1 : -1, state: 'todo' }));
    this.startX = -9.5; this.finishX = 10.5;
    this.started = false; this.finished = false; this.penalty = 0; this.clock = 0;
  }
  setup() {
    this.intro = 'Carry the puck past each marker on the side of its arrow. Clock starts at the first line. Missed marker = +3 s.';
    const h = this.m.human;
    h.pos.set(-11.3, 0.3, 0); h.yaw = -Math.PI / 2; h.pitch = -0.2;
    const tip = h.stickTip(new THREE.Vector3());
    this.m.sim.puck.reset(tip.x, tip.z);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.5 });
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    for (const mk of this.markers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.45, 16), coneMat.clone());
      cone.position.set(mk.x, 0.225, mk.z); cone.castShadow = true;
      mk.mesh = this.m.addProp(cone);
      // Chevron on the floor pointing the way, on the side you must pass.
      const shape = new THREE.Shape();
      shape.moveTo(-0.25, -0.18); shape.lineTo(0.25, 0); shape.lineTo(-0.25, 0.18); shape.lineTo(-0.1, 0);
      const ch = new THREE.Mesh(new THREE.ShapeGeometry(shape), arrowMat);
      ch.rotation.x = -Math.PI / 2; ch.position.set(mk.x, 0.005, mk.side * 0.8);
      this.m.addProp(ch);
    }
    for (const [x, col] of [[this.startX, 0x39c6ff], [this.finishX, 0x7dffb0]]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 4), new THREE.MeshBasicMaterial({ color: col }));
      line.rotation.x = -Math.PI / 2; line.position.set(x, 0.004, 0);
      this.m.addProp(line);
    }
    this.prevX = this.m.sim.puck.pos.x;
  }
  step(dt, events) {
    const px = this.m.sim.puck.pos.x, pz = this.m.sim.puck.pos.z;
    if (!this.started && px > this.startX) { this.started = true; this.m.msg('GO!', '', 'goal', 1); }
    if (this.started && !this.finished) {
      this.clock += dt;
      for (const mk of this.markers) {
        if (mk.state === 'todo' && this.prevX < mk.x && px >= mk.x) {
          const ok = Math.sign(pz - mk.z) === mk.side;
          mk.state = ok ? 'ok' : 'miss';
          mk.mesh.material.color.setHex(ok ? 0x2ecc71 : 0xe74c3c);
          if (!ok) { this.penalty += 3; this.m.msg('Wrong side! +3 s', '', 'bad', 1.2); }
        }
      }
      if (px > this.finishX) {
        this.finished = true;
        for (const mk of this.markers) if (mk.state === 'todo') { mk.state = 'miss'; this.penalty += 3; }
        this.m.msg('FINISH', fmt(this.clock + this.penalty), 'goal', 2);
        this.m.later(1.5, () => this.m.finish());
      }
    }
    this.prevX = px;
  }
  hudRows() {
    const ok = this.markers.filter(m => m.state === 'ok').length;
    return [['Time', fmt(this.clock)], ['Penalty', `+${this.penalty} s`], ['Markers', `${ok} / ${this.markers.length}`]];
  }
  results() {
    const total = this.clock + this.penalty;
    const ok = this.markers.filter(m => m.state === 'ok').length;
    return {
      rows: [['Course time', fmt(this.clock)], ['Penalties', `+${this.penalty} s`], ['Total time', fmt(total)], ['Clean markers', `${ok} / ${this.markers.length}`]],
      score: this.finished ? +total.toFixed(1) : null, lowerIsBetter: true, format: v => fmt(v),
      note: this.finished ? 'Keep the puck close: sharp turns at speed leave it behind.' : 'Course not finished.',
    };
  }
}

// ---------------------------------------------------------------------------
// Dive, do work (dribble the puck between two floor circles), surface, recover. 5 dives.
class BreathHold {
  constructor(m) {
    this.m = m; this.total = 5; this.dives = []; this.recoveries = []; this.forced = 0;
    this.current = null; this.surfacedAt = null; this.reps = 0; this.target = 0;
    this.circles = [new THREE.Vector3(-2, 0, 0), new THREE.Vector3(2, 0, 0)];
  }
  setup() {
    this.intro = 'Dive and dribble the puck between the two circles (1 rep each). Surface when you need air. 5 dives.';
    const h = this.m.human;
    h.pos.set(-3.5, POOL.depth + 0.1, 0);
    this.m.sim.puck.reset(-2, 0);
    this.ringMeshes = this.circles.map(c => {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), new THREE.MeshBasicMaterial({ color: 0x39c6ff, transparent: true, opacity: 0.8 }));
      r.rotation.x = -Math.PI / 2; r.position.set(c.x, 0.005, c.z);
      return this.m.addProp(r);
    });
    this.target = 1;
    this.paint();
    if (this.m.human.infiniteBreath) this.m.msg('Breath is OFF', 'Dive times are still tracked, but you will never run out.', 'foul', 5);
  }
  paint() { this.ringMeshes.forEach((r, i) => r.material.color.setHex(i === this.target ? 0x7dffb0 : 0x39c6ff)); }
  step(dt, events) {
    const h = this.m.human, puck = this.m.sim.puck;
    for (const e of events) {
      if (e.type === 'blackout' && e.player.isHuman) { this.forced++; this.m.msg('Out of air!', 'Forced to the surface. Come up earlier next time.', 'bad', 3); }
    }
    // Dive start.
    if (h.submerged && !this.current) {
      this.current = { t: 0, reps: 0 };
      if (this.surfacedAt != null) { this.recoveries.push(this.m.time - this.surfacedAt); this.surfacedAt = null; }
    }
    if (this.current) {
      this.current.t = h.diveTime;
      const c = this.circles[this.target];
      if (h.hasPuck && Math.hypot(puck.pos.x - c.x, puck.pos.z - c.z) < 0.6) {
        this.current.reps++; this.reps++;
        this.target = 1 - this.target; this.paint();
      }
      if (!h.submerged) {
        const d = this.current;
        d.t = h.lastDiveDuration; // diveTime has already been reset by the surfacing step
        this.current = null;
        if (d.t > 2.5) {
          this.dives.push(d);
          this.surfacedAt = this.m.time;
          this.m.msg(`Dive ${this.dives.length}: ${fmt(d.t)}`, `${d.reps} reps. Breathe and recover.`, 'goal', 2.5);
          if (this.dives.length >= this.total) this.m.later(2.5, () => this.m.finish());
        }
      }
    }
    // Recovery tracked until breath is back to 95% (or you dive again).
    if (this.surfacedAt != null && h.breath >= 0.95) {
      this.recoveries.push(this.m.time - this.surfacedAt);
      this.surfacedAt = null;
    }
  }
  hudRows() {
    const h = this.m.human;
    const longest = this.dives.length ? Math.max(...this.dives.map(d => d.t)) : 0;
    return [['Dive', `${Math.min(this.total, this.dives.length + (this.current ? 1 : 0))} / ${this.total}`],
      ['Down for', this.current ? fmt(this.current.t) : '-'], ['Reps', this.reps], ['Longest', longest ? fmt(longest) : '-'],
      ['Air', h.infiniteBreath ? '∞' : Math.round(h.breath * 100) + '%']];
  }
  results() {
    const times = this.dives.map(d => d.t);
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const longest = times.length ? Math.max(...times) : 0;
    return {
      rows: [['Dives', this.dives.length], ['Longest dive', times.length ? fmt(longest) : '-'], ['Average dive', times.length ? fmt(avg(times)) : '-'],
        ['Average recovery (to 95% air)', this.recoveries.length ? fmt(avg(this.recoveries)) : '-'], ['Total reps', this.reps],
        ['Reps per dive', this.dives.length ? (this.reps / this.dives.length).toFixed(1) : '-'], ['Forced surfacings', this.forced]],
      score: this.dives.length ? +longest.toFixed(1) : null, format: v => fmt(v),
      note: 'Real players average about 11 s per dive (4-27 s range) and recover quickly at the surface. Working hard underwater costs more air.',
    };
  }
}
