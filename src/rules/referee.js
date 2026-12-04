// Match referee and flow (simplified CMAS rules, see RULES_AND_DESIGN.md).
// Phases: lineup -> play -> (goal | restart) -> ... -> halftime -> ... -> fulltime.
// Pure logic (no DOM): the match mode passes callbacks for messages.
import { Vector3 } from 'three';
import { POOL, MATCH, FOULS, TEAMS } from '../config/gameConfig.js';
import { TeamTactics } from '../ai/teamTactics.js';
import { BotController } from '../ai/bot.js';
import { BOT_DIFFICULTY, TEAMMATE_DIFFICULTY, FORMATION, applyPersonality } from '../config/botConfig.js';

const L = POOL.length, W = POOL.width, D = POOL.depth;

export const FOUL_INFO = {
  obstruction: { name: 'Obstruction', rule: 'CMAS 16.3.8', text: 'Body contact with an opponent while not in possession of the puck, away from the play.' },
  barging: { name: 'Barging', rule: 'CMAS 16.3.8', text: 'Charging into the player who has the puck. Play the puck with your stick, not your body.' },
  corner: { name: 'Delay of game (corner)', rule: 'CMAS 16.2.2.1', text: 'Holding the puck in a 1 m corner without trying to get it out.' },
  falseStart: { name: 'False start', rule: 'CMAS 16.3.1 / 17.2.3', text: 'Left the end wall before the start signal.' },
  encroach: { name: 'Encroachment', rule: 'CMAS 17.6.3.2', text: 'Crossed the 3 m line before the other team took the advantage puck.' },
};

export class Referee {
  constructor(sim, squads, human, settings, cb = {}, formations = null) {
    this.sim = sim;
    this.squads = squads;
    this.human = human;
    this.cb = cb; // { message(title, body, type, small), big(text, color), buzzer() }
    this.settings = settings;
    this.halfSeconds = settings.halfMinutes * 60;
    this.clock = this.halfSeconds;
    this.half = 1;
    this.score = [0, 0];
    this.phase = 'lineup';
    this.phaseTime = 0;
    const oppDiff = BOT_DIFFICULTY[settings.difficulty] || BOT_DIFFICULTY.medium;
    const mateDiff = TEAMMATE_DIFFICULTY === 'same' ? oppDiff : BOT_DIFFICULTY[TEAMMATE_DIFFICULTY];
    const ht = human.team;
    this.tactics = [0, 1].map(t => new TeamTactics(t, squads[t], t === ht ? mateDiff : oppDiff, formations?.[t] || FORMATION));
    // Roles come from the lineup (roster.js). Fill any gaps so every starter has a slot.
    for (const t of [0, 1]) {
      const slots = this.tactics[t].formation;
      const actives = squads[t].filter(p => p.active);
      const taken = new Set(actives.map(p => p.role).filter(r => slots.some(s => s.role === r)));
      const free = slots.map(s => s.role).filter(r => !taken.has(r));
      for (const p of actives) if (!slots.some(s => s.role === p.role) || actives.filter(o => o.role === p.role)[0] !== p) p.role = free.shift();
      squads[t].filter(p => !p.active).forEach(p => { p.role = null; });
    }
    this.bots = new Map();
    // Each bot plays at the team's level, shaped by its own personality.
    for (const t of [0, 1]) for (const p of squads[t]) if (!p.isHuman) this.bots.set(p, new BotController(p, this.tactics[t], applyPersonality(this.tactics[t].diff, p.personality)));
    this.foulCooldown = new Map();
    this.cornerTime = [0, 0];
    this.advantage = null; // { team (offended), lineX, infringer, time }
    this.stats = {
      shots: [0, 0], fouls: [0, 0], possession: [0, 0],
      human: { goals: 0, shots: 0, passes: 0, passesCompleted: 0, touches: 0, fouls: 0, dives: 0, longestDive: 0, subs: 0 },
    };
    this.lastPasser = null;
    this.human.wantsSub = false;
    this.human.wantsReturn = false;
  }

  // ---- helpers ----------------------------------------------------------------
  msg(...a) { this.cb.message?.(...a); }
  get lastTwoMinutes() { return this.half === 2 && this.clock <= MATCH.stopClockFinalSeconds; }
  get clockStopped() { return this.phase === 'restart' && this.lastTwoMinutes; }
  playerLabel(p) { return p.isHuman ? 'You' : `${TEAMS[p.team].name} #${p.number} ${p.name}`; }
  all() { return [...this.squads[0], ...this.squads[1]]; }

  setPhase(ph) { this.phase = ph; this.phaseTime = 0; }

  // ---- line-up at the end walls (start, after goals, after half-time) ------
  lineup() {
    this.setPhase('lineup');
    const sim = this.sim;
    sim.puck.reset(0, 0);
    sim.puck.frozen = true;
    sim.puckLocked = true;
    this.advantage = null;
    this.cornerTime = [0, 0];
    for (const t of [0, 1]) {
      const tac = this.tactics[t];
      const wallX = tac.ownGoalX + tac.attackDir * (0.4);
      const actives = this.squads[t].filter(p => p.active);
      actives.forEach((p, i) => {
        // Shoulder to shoulder near the middle of the wall, each at their position's spot
        // (left/right from the team's own view).
        const slot = tac.slotOf(p.role)?.wall ?? (i - 2.5);
        const z = slot * tac.attackDir;
        p.pos.set(wallX, D + 0.1, z);
        p.vel.set(0, 0, 0);
        p.yaw = tac.attackDir > 0 ? -Math.PI / 2 : Math.PI / 2;
        p.pitch = p.isHuman ? -0.15 : -0.3;
        p.forced = false; p.autoSurface = false; p.charge = 0; p.hasPuck = false;
        p.goingToBench = false;
        p.atWall = true;
        const bot = this.bots.get(p);
        if (bot) bot.override = { target: p.pos.clone(), face: new Vector3(0, 0, z) };
      });
    }
    this.humanWallX = this.human.pos.x;
    this.cb.lineup?.();
  }

  startPlay() {
    for (const p of this.all()) p.atWall = false;
    this.setPhase('play');
    this.sim.puck.frozen = false;
    this.sim.puckLocked = false;
    for (const b of this.bots.values()) b.override = null;
    this.cb.buzzer?.('start');
  }

  // ---- main update (called every fixed step, before sim.step) ---------------
  preStep(dt) {
    this.phaseTime += dt;
    const human = this.human;

    // Clock: continuous, except it stops at breaks in the final 2 minutes (CMAS 14.2.3.1).
    const running = ['play', 'goal', 'restart'].includes(this.phase) && !this.clockStopped;
    if (running) this.clock = Math.max(0, this.clock - dt);

    switch (this.phase) {
      case 'lineup': {
        const left = MATCH.startCountdownSeconds - this.phaseTime;
        this.cb.big?.(left > 0 ? String(Math.ceil(left)) : '', '#fff');
        // False start: you let go of the wall before the buzzer (CMAS 16.3.1).
        if (human.active && Math.abs(human.pos.x - this.humanWallX) > MATCH.falseStartDistance) {
          this.cb.big?.('');
          this.startPlay();
          this.foul('falseStart', human, new Vector3(0, 0, 0));
          return;
        }
        if (left <= 0) { this.cb.big?.(''); this.startPlay(); }
        break;
      }
      case 'goal':
        if (this.phaseTime > MATCH.goalCelebrationSeconds) { this.cb.big?.(''); this.lineup(); }
        break;
      case 'restart':
        this.updateRestartSetup();
        break;
      case 'halftime':
        if (this.phaseTime > MATCH.halfTimeBreakSeconds) { this.cb.big?.(''); this.half = 2; this.clock = this.halfSeconds; this.lineup(); }
        break;
      case 'fulltime':
        return;
    }

    // End of a half (only once the whistle has gone).
    if (this.clock <= 0 && ['play', 'restart', 'goal'].includes(this.phase)) {
      if (this.half === 1) this.halfTime(); else this.fullTime();
      return;
    }

    // Team tactics + bots.
    for (const tac of this.tactics) tac.update(dt, this.sim, human, this.phase);
    for (const [p, bot] of this.bots) bot.update(dt, this.sim, this.phase);
    this.manageSubs();

    if (this.phase === 'play') this.updateAdvantageWindow(dt);
  }

  /** Called with the events of each simulation step. */
  postStep(dt, events) {
    const sim = this.sim, h = this.human;
    // Stats.
    if (this.phase === 'play' && sim.controller) this.stats.possession[sim.controller.team] += dt;
    for (const e of events) {
      if (e.type === 'shot') this.stats.shots[e.player.team]++;
      if (e.type === 'pass' && h.callingUntil > sim.time && e.player.team === h.team && e.player !== h) {
        this.msg(`${e.player.name}: "On its way!"`, '', 'goal', 1.5);
        h.callingUntil = 0; this.pendingCall = null;
      }
      if (e.player === h) {
        if (e.type === 'shot') this.stats.human.shots++;
        if (e.type === 'pass') { this.stats.human.passes++; this.lastPasser = h; }
        if (e.type === 'touch') this.stats.human.touches++;
      }
      if (e.type === 'touch') {
        if (this.lastPasser === h && e.player !== h) {
          if (e.player.team === h.team) this.stats.human.passesCompleted++;
          this.lastPasser = null;
        }
      }
      if (e.type === 'surfaced' && e.player === h && e.duration > 2) {
        this.stats.human.dives++;
        this.stats.human.longestDive = Math.max(this.stats.human.longestDive, e.duration);
      }
      if (e.type === 'blackout' && e.player === h) this.msg('Out of air!', 'You are forced to the surface and out of play until you get back down.', 'bad', 3);
    }
    // Called for the puck but nobody could get it to you.
    if (this.pendingCall && h.callingUntil && sim.time > h.callingUntil) {
      this.msg(`${this.pendingCall.name}: "Can't see a lane!"`, 'Find open water and stay low.', '', 1.8);
      this.pendingCall = null; h.callingUntil = 0;
    }
    if (this.phase !== 'play') return;

    for (const e of events) {
      if (e.type === 'goal') { this.goal(e); return; }
    }
    this.detectFouls(dt, events);
  }

  goal(e) {
    const scoringTeam = this.tactics.findIndex(t => t.attackDir === e.end);
    this.score[scoringTeam]++;
    const by = e.by;
    if (by === this.human && by.team === scoringTeam) this.stats.human.goals++;
    this.setPhase('goal');
    this.sim.puckLocked = true;
    const who = by && by.team === scoringTeam ? this.playerLabel(by) : 'own goal';
    this.cb.big?.('GOAL!', scoringTeam === 0 ? '#39c6ff' : '#ff6a3d');
    this.msg(`${TEAMS[scoringTeam].name} score!`, `${who}. ${this.score[0]} - ${this.score[1]}`, 'goal', 3.5, 'Restart from the end walls (CMAS 15.1.1)');
    this.cb.goal?.(scoringTeam);
  }

  halfTime() {
    this.setPhase('halftime');
    this.sim.puckLocked = true;
    this.cb.big?.('HALF TIME', '#ffe066');
    this.msg('Half time', 'Teams change ends (CMAS 14.2.2).', '', 4);
    for (const t of this.tactics) t.attackDir *= -1;
    for (const p of this.all()) if (p.active) { p.breath = 1; p.stamina = Math.min(1, p.stamina + 0.4); }
    this.cb.buzzer?.('half');
  }

  fullTime() {
    this.setPhase('fulltime');
    this.sim.puckLocked = true;
    this.cb.buzzer?.('full');
    this.cb.fullTime?.();
  }

  // ---- fouls --------------------------------------------------------------------
  detectFouls(dt, events) {
    const sim = this.sim, puck = sim.puck.pos;
    for (const [p, t] of this.foulCooldown) if (t > 0) this.foulCooldown.set(p, t - dt);
    for (const e of events) {
      if (e.type !== 'contact' || e.a.team === e.b.team) continue;
      const [agg, vic, speed] = e.aToward >= e.bToward ? [e.a, e.b, e.aToward] : [e.b, e.a, e.bToward];
      if (speed < FOULS.obstructionMinSpeed || agg.hasPuck) continue;
      // Jostling on the surface while breathing isn't called; play happens underwater.
      if (!agg.submerged || !vic.submerged) continue;
      if ((this.foulCooldown.get(agg) || 0) > 0) continue;
      let kind = null;
      // Is the offender actually swimming for the puck? Two players racing side by side for a
      // loose puck is incidental contact, not obstruction.
      const toPuck = puck.clone().sub(agg.pos).normalize();
      const headingForPuck = agg.vel.length() > 0.2 && agg.vel.clone().normalize().dot(toPuck) > 0.4;
      if (vic.hasPuck && speed > FOULS.bargeSpeed) kind = this.settings.barging === false ? null : 'barging';
      else if (!headingForPuck && agg.pos.distanceTo(puck) > FOULS.obstructionMinDistFromPuck && vic.pos.distanceTo(puck) > FOULS.obstructionMinDistFromPuck) kind = 'obstruction';
      if (!kind) continue;
      this.foulCooldown.set(agg, FOULS.cooldown);
      // Advantage rule (CMAS 16.1): don't stop play if the fouled team has the puck.
      if (sim.controller && sim.controller.team === vic.team && kind !== 'barging') {
        this.msg('Advantage - play on', `${FOUL_INFO[kind].name} by ${this.playerLabel(agg)}`, 'foul', 2.5, FOUL_INFO[kind].rule + ' / 16.1');
        continue;
      }
      this.foul(kind, agg, puck.clone());
      return;
    }
    // Corner rule (CMAS 16.2.2.1).
    const c = sim.controller;
    const inCorner = Math.abs(Math.abs(puck.x) - L / 2) < 1 && Math.abs(Math.abs(puck.z) - W / 2) < 1
      && Math.hypot(L / 2 - Math.abs(puck.x), W / 2 - Math.abs(puck.z)) < POOL.cornerRadius;
    for (const t of [0, 1]) {
      if (inCorner && c && c.team === t) this.cornerTime[t] += dt;
      else if (!inCorner || (c && c.team !== t)) this.cornerTime[t] = 0;
      if (this.cornerTime[t] > MATCH.cornerHoldSeconds) {
        this.cornerTime[t] = 0;
        this.foul('corner', c, puck.clone());
        return;
      }
    }
  }

  foul(kind, offender, spot) {
    const info = FOUL_INFO[kind];
    const offTeam = offender.team, offended = 1 - offTeam;
    this.stats.fouls[offTeam]++;
    if (offender === this.human) this.stats.human.fouls++;
    const who = this.playerLabel(offender);
    this.msg(`FOUL: ${info.name}`, `${who} - ${info.text}`, 'foul', 5,
      `${info.rule}. Advantage puck to ${TEAMS[offended].name}: ${TEAMS[offTeam].name} retreat 3 m.`);
    this.cb.buzzer?.('foul');
    this.beginAdvantagePuck(offended, spot);
  }

  // ---- advantage puck (CMAS 17.6) ------------------------------------------------
  beginAdvantagePuck(offended, spot) {
    const sim = this.sim;
    // Placement limits: never within 2 m of a side or 5 m of an end.
    const x = Math.max(-L / 2 + MATCH.restartMinFromEnd, Math.min(L / 2 - MATCH.restartMinFromEnd, spot.x));
    const z = Math.max(-W / 2 + MATCH.restartMinFromSide, Math.min(W / 2 - MATCH.restartMinFromSide, spot.z));
    sim.puck.reset(x, z);
    sim.puck.frozen = true;
    sim.puckLocked = true;
    const infr = 1 - offended;
    const back = this.tactics[infr].attackDir * -1; // infringing team retreats towards its own goal
    this.advantage = { team: offended, infringer: infr, lineX: x + back * MATCH.advantageRetreat, back, time: 0, taken: false };
    this.setPhase('restart');
    this.assignRestartSpots();
  }

  /** Bots walk to legal restart positions. */
  assignRestartSpots() {
    const a = this.advantage, puck = this.sim.puck.pos;
    for (const [p, bot] of this.bots) {
      if (!p.active) continue;
      let target;
      if (p.team === a.infringer) {
        const home = this.tactics[p.team].homeFor(p.role, puck);
        // Behind the line (own-goal side) by at least half a metre.
        const x = (home.x - a.lineX) * a.back > 0.5 ? home.x : a.lineX + a.back * (0.8 + Math.random() * 1.5);
        target = new Vector3(x, D + 0.1, home.z);
      } else {
        const tac = this.tactics[p.team];
        const home = tac.homeFor(p.role, puck);
        target = new Vector3(home.x, D + 0.1, home.z);
      }
      bot.override = { target, face: puck.clone() };
    }
    // Two offended players hover right above the puck ready to take it.
    const takers = this.squads[a.team].filter(p => p.active && !p.isHuman)
      .sort((p, q) => p.pos.distanceTo(puck) - q.pos.distanceTo(puck)).slice(0, 2);
    takers.forEach((p, i) => {
      this.bots.get(p).override = { target: new Vector3(puck.x - this.tactics[p.team].attackDir * (0.9 + i * 0.6), D + 0.1, puck.z + (i ? 0.8 : -0.3)), face: puck.clone() };
    });
  }

  updateRestartSetup() {
    // Referees wait until everyone on the infringing team (you included) is behind the line,
    // at least restartSetupSeconds and at most restartMaxWait.
    const a0 = this.advantage;
    const behind = p => !p.active || (p.pos.x - a0.lineX) * a0.back >= 0;
    const team = this.squads[a0.infringer];
    const humanOk = !team.includes(this.human) || behind(this.human);
    const botsOk = team.every(p => p.isHuman || behind(p));
    this.waitingFor = !humanOk ? 'you' : !botsOk ? 'team' : null;
    if (this.phaseTime < MATCH.restartSetupSeconds || (this.waitingFor && this.phaseTime < MATCH.restartMaxWait)) {
      const left = Math.ceil(MATCH.restartSetupSeconds - this.phaseTime);
      this.cb.big?.('', '#fff');
      this.cb.restartInfo?.(this.advantage, left);
      return;
    }
    const a = this.advantage, h = this.human;
    // If the infringing team hasn't retreated, move the puck 3 m further (CMAS 17.6.2.2.1).
    const offside = this.squads[a.infringer].some(p => p.active && (p.pos.x - a.lineX) * a.back < 0);
    if (offside) {
      const puck = this.sim.puck;
      const nx = Math.max(-L / 2 + MATCH.restartMinFromEnd, Math.min(L / 2 - MATCH.restartMinFromEnd, puck.pos.x + a.back * MATCH.advancePenalty));
      puck.reset(nx, puck.pos.z);
      a.lineX += nx - puck.pos.x;
      this.msg('Not retreated: puck advanced 3 m', `${TEAMS[a.infringer].name} did not get behind the line.`, 'foul', 3, 'CMAS 17.6.2.2.1');
    }
    this.cb.restartInfo?.(null);
    this.setPhase('play');
    this.sim.puck.frozen = false;
    this.sim.puckLocked = false;
    // Infringing bots stay behind the line until the puck is taken (overrides kept, see window).
    for (const [p, bot] of this.bots) {
      if (p.team === a.team) bot.override = null;
      else bot.override = { target: new Vector3(a.lineX + a.back * 0.6, 0.6, p.pos.z), face: this.sim.puck.pos.clone(), line: true };
    }
    a.time = 0;
    this.cb.buzzer?.('restart');
  }

  /** After an advantage restart: offended team has 5 s to take possession (CMAS 17.6.3). */
  updateAdvantageWindow(dt) {
    const a = this.advantage;
    if (!a || a.taken) return;
    a.time += dt;
    const c = this.sim.controller;
    if (c && c.team === a.team) return this.endAdvantage();
    if (a.time > MATCH.advantagePossessionTime) {
      this.msg('Advantage puck not taken in 5 s', 'Play continues as an equal puck.', '', 2.5, 'CMAS 17.6.3.1');
      return this.endAdvantage();
    }
    // Encroachment by the human (bots obey the line).
    const h = this.human;
    if (h.active && h.team === a.infringer && (h.pos.x - a.lineX) * a.back < -0.3 && h.submerged) {
      this.endAdvantage();
      this.foul('encroach', h, this.sim.puck.pos.clone());
    }
  }

  endAdvantage() {
    if (!this.advantage) return;
    this.advantage.taken = true;
    for (const bot of this.bots.values()) if (bot.override?.line) bot.override = null;
    this.advantage = null;
  }

  // ---- substitutions ------------------------------------------------------------
  subSpot(team) { return this.tactics[team].subSpot(); }

  /** You shout "I'm open!": a team-mate with the puck looks to pass to you straight away. */
  callForPass() {
    const h = this.human, sim = this.sim;
    if (!h.active || this.phase !== 'play') return;
    h.callingUntil = sim.time + 3;
    this.msg('You: "I\'m open! Pass!"', '', '', 1.5);
    const c = sim.controller;
    if (!c || c.team !== h.team || c === h) { this.pendingCall = null; return; }
    this.pendingCall = c;
    const bot = this.bots.get(c);
    if (bot) { bot.timer = 0; bot.plan = null; } // re-think now
    if (!h.nearFloor && h.submerged === false) this.msg('Get down to the bottom', 'You need to be low to receive a pass.', 'foul', 2);
  }

  requestSub() {
    const h = this.human;
    if (h.active) {
      h.wantsSub = !h.wantsSub;
      if (h.wantsSub) this.msg('Substitution requested', 'Swim on the surface to your substitution area (blue zone on the deck side, 5-10 m from your goal).', '', 4, 'CMAS 15.2.1.5');
      else this.msg('Substitution cancelled', '', '', 1.5);
    } else if (!h.wantsReturn) {
      // The bot covering your position comes off once you're standing at your sub area.
      h.wantsReturn = true;
      this.msg('Coming back on', this.humanAtSubArea ? 'Your team-mate is coming off - get ready.' : 'Walk to your sub area on the deck. Your team-mate comes off when you get there.', '', 3.5);
    }
  }

  manageSubs() {
    const h = this.human;
    // You're back at the sub area and want to come on: call the covering bot off.
    if (!h.active && h.wantsReturn && this.humanAtSubArea) {
      const cover = this.squads[h.team].find(p => p.active && p.coveringFor === h)
        || this.squads[h.team].filter(p => p.active && !p.isHuman).sort((a, b) => a.stamina - b.stamina)[0];
      if (cover && !cover.goingToBench) { cover.goingToBench = true; cover.coveringFor = h; }
    }
    // Human coming off: must be at the surface in the team's sub area.
    if (h.active && h.wantsSub && this.tactics[h.team].inSubZone(h)) {
      const bench = this.squads[h.team].filter(p => !p.active && !p.isHuman).sort((a, b) => b.stamina - a.stamina)[0];
      if (bench) {
        this.swap(h, bench);
        bench.coveringFor = h;
        h.wantsSub = false;
        this.stats.human.subs++;
        this.msg('You are on the bench', `${bench.name} (#${bench.number}) covers your position. Press T to come back on.`, 'goal', 4);
      }
    }
    for (const t of [0, 1]) {
      const bench = this.squads[t].filter(p => !p.active);
      this.tactics[t].manageSubs(bench.filter(b => !b.isHuman), (out, inn) => {
        // A covering bot coming off lets the human back in, if they asked.
        if (out.coveringFor === h && h.wantsReturn) {
          if (!this.humanAtSubArea) return false; // wait in the sub area until you're there
          inn = h;
        }
        if (!inn) return;
        this.swap(out, inn);
        if (inn === h) { h.wantsReturn = false; out.coveringFor = null; this.msg('Back in the water', 'You are back in play.', 'goal', 2.5); }
      }, this.sim.time);
    }
  }

  /** Player `out` leaves at the sub area, `inn` enters there (CMAS 15.2). */
  swap(out, inn) {
    const spot = this.subSpot(out.team);
    out.status = 'bench';
    out.hasPuck = false;
    out.goingToBench = false;
    inn.status = 'active';
    inn.enteredAt = this.sim.time;
    inn.role = out.role;
    inn.pos.set(spot.x, D + 0.1, spot.z);
    inn.vel.set(0, 0, 0);
    inn.yaw = out.yaw; inn.pitch = -0.4;
    inn.forced = false; inn.autoSurface = false;
    inn.intent.move.set(0, 0, 0);
    if (out.coveringFor && inn !== this.human) { inn.coveringFor = out.coveringFor; out.coveringFor = null; }
    const bot = this.bots.get(inn);
    if (bot) bot.override = null;
  }
}
