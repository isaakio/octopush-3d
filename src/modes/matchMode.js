// Match: you + 5 bot team-mates (White) vs 6 bots (Black), 4 substitutes each.
import * as THREE from 'three';
import { Simulation } from '../sim/simulation.js';
import { buildSquads } from '../sim/roster.js';
import { Referee } from '../rules/referee.js';
import { POOL, TEAMS, MATCH, SIDE } from '../config/gameConfig.js';
import { DECK_Y } from '../render/world.js';
import { bannerTexture } from '../render/textures.js';

const W = POOL.width, D = POOL.depth;
const BENCH_Z = W / 2 + 2.4;   // bench seat line on the deck (sub area side)
const TEAM_LOOK = [
  { bg: '#f2f6f8', fg: '#1e5aa8', zone: 0x39c6ff, flag: 0xf2f6f8 },
  { bg: '#15181c', fg: '#ff6a3d', zone: 0xff6a3d, flag: 0x15181c },
];
const clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class MatchMode {
  constructor(game, settings) {
    this.kind = 'match';
    this.game = game;
    this.settings = settings;
    this.sim = new Simulation();
    SIDE.humanTeam = settings.humanTeam === 1 ? 1 : 0;
    const { teams, human, formations } = buildSquads({ handedness: settings.handedness, humanTeam: SIDE.humanTeam, setup: game.setup });
    this.teams = teams;
    this.human = human;
    for (const t of teams) for (const p of t) this.sim.add(p);
    const hud = game.hud;
    this.ref = new Referee(this.sim, teams, human, settings, {
      message: (title, body, type, dur, small) => {
        hud.message(title, body, type, dur, small);
        if (type === 'foul' && title.startsWith('FOUL')) game.audio.foulPing();
      },
      big: (text, color) => {
        if (!this.goFlash || text) hud.setBig(text, color);
        if (/^[1-9]$/.test(text) && text !== this.lastBig) game.audio.countBeep(false); // start countdown
        this.lastBig = text;
      },
      buzzer: (kind) => {
        game.audio.buzzer(kind);
        if (kind === 'start' || kind === 'restart') { this.flashGo(); game.audio.countBeep(true); }
        if (kind === 'full') game.audio.clap(4.5, 0.6);
      },
      goal: (team) => {
        game.audio.buzzer('goal');
        if (team === this.human.team) game.audio.cheer();
        else { game.audio.groan(); game.audio.clap(2, 0.3); } // the other team's fans still clap
      },
      fullTime: () => this.fullTime(),
    }, formations);

    // Floor line showing the 3 m retreat line for advantage pucks.
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, W), new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.85, fog: false }));
    this.line.rotation.x = -Math.PI / 2;
    this.line.position.y = 0.006;
    this.line.visible = false;
    game.scene.add(this.line);

    this.benches = new THREE.Group();
    game.scene.add(this.benches);
    this.ends = [-1, 1].map(e => this.buildBench(e));
    this.paintedDir = null;
    this.paintBenches();
  }

  // ---- substitution benches (CMAS 15.2.1.5: 5-10 m from the end a team defends) ---------
  buildBench(end) {
    const s = POOL.subSide, g = new THREE.Group();
    const x = end * (POOL.length / 2 - (POOL.subZoneFrom + POOL.subZoneTo) / 2);
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a7b55, roughness: 0.7 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa4ab, metalness: 0.7, roughness: 0.35 });
    const box = (w, h, d, mat, px, py, pz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
    box(5, 0.07, 0.48, wood, x, DECK_Y + 0.45, s * BENCH_Z);                       // seat
    box(5, 0.35, 0.05, wood, x, DECK_Y + 0.72, s * (BENCH_Z + 0.27));               // backrest
    for (const dx of [-2.3, 0, 2.3]) for (const dz of [-0.18, 0.18]) box(0.05, 0.45, 0.05, metal, x + dx, DECK_Y + 0.22, s * (BENCH_Z + dz));
    // Banner above the backrest, facing the pool.
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTexture('SUBSTITUTES', '#fff', '#000') });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.62), bannerMat);
    banner.position.set(x, DECK_Y + 1.55, s * (BENCH_Z + 0.32)); banner.rotation.y = s > 0 ? Math.PI : 0;
    g.add(banner);
    // Flag poles at both ends of the sub area (easy to spot from the surface).
    const flagMats = [];
    for (const dx of [-2.6, 2.6]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.8, 8), metal);
      pole.position.set(x + dx, DECK_Y + 1.4, s * (W / 2 + 0.35)); g.add(pole);
      const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.6 });
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), fm);
      flag.position.set(x + dx + (dx > 0 ? -0.42 : 0.42), DECK_Y + 2.55, s * (W / 2 + 0.35)); g.add(flag);
      flagMats.push(fm);
    }
    // Panel on the pool wall below the waterline so you can find the sub area from underwater.
    const wallMat = new THREE.MeshBasicMaterial({ map: bannerTexture('SUBS', '#fff', '#000'), transparent: true, opacity: 0.9 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.7), wallMat);
    wall.position.set(x, D - 0.55, s * (W / 2 - 0.015)); wall.rotation.y = s > 0 ? Math.PI : 0;
    g.add(wall);
    this.benches.add(g);
    const zone = this.game.world.subZoneMeshes[end < 0 ? 0 : 1];
    return { end, bannerMat, flagMats, wallMat, zone };
  }

  /** Colours each bench/zone for the team whose sub area it is (swaps at half-time). */
  paintBenches() {
    const dir = this.ref.tactics[0].attackDir;
    if (dir === this.paintedDir) return;
    this.paintedDir = dir;
    for (const b of this.ends) {
      const t = this.ref.tactics.findIndex(tc => tc.ownGoalX * b.end > 0);
      const look = TEAM_LOOK[t], name = TEAMS[t].name.toUpperCase();
      b.bannerMat.map.dispose(); b.bannerMat.map = bannerTexture(`${name} SUBSTITUTES`, look.bg, look.fg);
      b.wallMat.map.dispose(); b.wallMat.map = bannerTexture(`▲  ${name} SUBS  ▲`, look.bg, look.fg);
      b.bannerMat.needsUpdate = b.wallMat.needsUpdate = true;
      b.flagMats.forEach(m => m.color.setHex(look.flag));
      b.zone.material.color.setHex(look.zone);
      b.zone.material.opacity = 0.75;
    }
  }

  /** Seat on the team's bench for a substitute (and for you when you're resting). */
  benchSeat(p) {
    const spot = this.ref.subSpot(p.team);
    const mates = this.teams[p.team].filter(q => !q.active && !q.isHuman).sort((a, b) => a.id - b.id);
    const i = Math.max(0, mates.indexOf(p));
    const s = POOL.subSide;
    return { pos: new THREE.Vector3(spot.x + (i - (mates.length - 1) / 2) * 1.15, DECK_Y + 1.22, s * (BENCH_Z + 0.12)), yaw: s > 0 ? 0 : Math.PI };
  }

  start() {
    this.ref.lineup();
    this.game.hud.message('Line up at your end wall', 'Hold the wall until the buzzer (leaving early is a false start). Then race for the puck in the centre!', '', 5, 'CMAS 15.1.1');
  }

  flashGo() {
    if (this.ref.phase !== 'play') return;
    this.goFlash = 0.8;
    this.game.hud.setBig('GO!', '#7dffb0');
  }

  step(dt) {
    this.ref.preStep(dt);
    const events = this.sim.step(dt);
    this.ref.postStep(dt, events);
    return events;
  }

  update(dt) {
    this.paintBenches();
    const h = this.human;
    // Going to the bench: stand on the deck in your sub area, facing the pool.
    if (!h.active && (this.humanWasActive || !this.walker)) {
      const spot = this.ref.subSpot(h.team);
      this.walker = new THREE.Vector3(spot.x, DECK_Y + 1.65, POOL.subSide * (W / 2 + 1.0));
      h.yaw = POOL.subSide > 0 ? 0 : Math.PI; h.pitch = -0.3;
    }
    if (!h.active) this.walkOnDeck(dt);
    if (h.active) this.ref.humanAtSubArea = false;
    // Coming back on: slide into the water where you're standing.
    if (h.active && !this.humanWasActive && this.walker) {
      const spot = this.ref.subSpot(h.team);
      h.pos.x = Math.max(spot.x - 2.4, Math.min(spot.x + 2.4, this.walker.x));
      h.pos.z = POOL.subSide * (W / 2 - 0.5);
      this.walker = null;
    }
    this.humanWasActive = h.active;
    if (this.goFlash > 0) { this.goFlash -= dt; if (this.goFlash <= 0) { this.goFlash = 0; this.game.hud.setBig(''); } }
  }

  /** Subbed off: walk anywhere on the deck around the pool (WASD, Shift to hurry), but no jumping in.
   *  To come back on, press T and walk to your team's sub area. */
  walkOnDeck(dt) {
    const h = this.human, w = this.walker;
    const m = h.intent.move;
    const len = Math.hypot(m.x, m.z);
    const speed = h.intent.sprint ? 2.6 : 1.4;
    if (len > 0.05) {
      w.x += (m.x / len) * Math.min(1, len * 1.5) * speed * dt;
      w.z += (m.z / len) * Math.min(1, len * 1.5) * speed * dt;
      this.walkT = (this.walkT || 0) + dt * speed * 5;
    }
    // Stay on the deck (inside the hall walls)...
    const outerX = POOL.length / 2 + POOL.deckWidth - 0.35, outerZ = W / 2 + POOL.deckWidth - 0.35;
    w.x = Math.max(-outerX, Math.min(outerX, w.x));
    w.z = Math.max(-outerZ, Math.min(outerZ, w.z));
    // ...and out of the pool: push back to the nearest edge.
    const ex = POOL.length / 2 + 0.45, ez = W / 2 + 0.45;
    if (Math.abs(w.x) < ex && Math.abs(w.z) < ez) {
      if (ex - Math.abs(w.x) < ez - Math.abs(w.z)) w.x = Math.sign(w.x || 1) * ex;
      else w.z = Math.sign(w.z || 1) * ez;
      this.edgeNag = (this.edgeNag || 0) - dt;
      if (this.edgeNag <= 0) {
        this.game.hud.message('No jumping in', 'You can only go back in through your sub area. Press T, then walk there.', 'foul', 2.5, 'CMAS 15.2.1.7');
        this.edgeNag = 4;
      }
    }
    // Are you standing at your sub area (the painted zone next to your bench)?
    const spot = this.ref.subSpot(h.team);
    this.ref.humanAtSubArea = Math.abs(w.x - spot.x) < 3 && w.z * POOL.subSide > W / 2 && w.z * POOL.subSide < W / 2 + 2.6;
  }

  requestSub() { this.ref.requestSub(); }
  callForPass() { this.ref.callForPass(); }

  hudExtra() {
    const h = this.human;
    return {
      players: this.sim.players,
      sim: this.sim,
      target: h.active && h.wantsSub ? { pos: this.ref.subSpot(h.team), label: 'SUB AREA' }
        : !h.active && h.wantsReturn && !this.ref.humanAtSubArea && this.walker
          ? { pos: this.ref.subSpot(h.team).setY(DECK_Y + 0.2).setZ(POOL.subSide * (W / 2 + 1.0)), label: 'SUB AREA' } : null,
      attackDir: this.ref.tactics[this.human.team].attackDir,
      wantsSub: h.wantsSub,
      calling: h.callingUntil > this.sim.time,
      benchText: !h.wantsReturn ? 'ON DECK (WASD TO WALK) - PRESS T TO RETURN'
        : this.ref.humanAtSubArea ? 'AT SUB AREA - COMING BACK ON...' : 'WALK TO YOUR SUB AREA TO COME BACK ON',
    };
  }

  updateHud(hud) {
    const r = this.ref;
    const half = r.phase === 'halftime' ? 'HALF TIME' : r.phase === 'fulltime' ? 'FULL TIME' : r.half === 1 ? '1ST HALF' : '2ND HALF';
    hud.setScore(r.score[0], r.score[1], clockText(r.clock), r.clockStopped ? 'CLOCK STOPPED' : half, r.clockStopped);
    this.game.world.scoreboard.draw(String(r.score[0]), clockText(r.clock), String(r.score[1]), `WHITE  v  BLACK   ${half}`);
    // Advantage puck line.
    const a = r.advantage;
    this.line.visible = !!a;
    if (a) this.line.position.x = a.lineX;
    if (a && r.phase === 'restart') {
      const you = this.human.team === a.infringer;
      const minLeft = Math.ceil(MATCH.restartSetupSeconds - r.phaseTime);
      const maxLeft = Math.ceil(MATCH.restartMaxWait - r.phaseTime);
      const status = minLeft > 0 ? `${minLeft} s`
        : r.waitingFor === 'you' ? `<span style="color:#ff6b6b">waiting for YOU (${maxLeft} s)</span>`
        : r.waitingFor === 'team' ? `waiting for ${TEAMS[a.infringer].name} (${maxLeft} s)` : 'now';
      hud.setDrillPanel('Advantage puck', [
        ['To', TEAMS[a.team].name],
        [you ? 'You must' : 'They must', 'get behind the red line'],
        ['Restart', status],
      ]);
    } else hud.setDrillPanel(null);
  }

  /** While you're on the bench the camera sits on the deck at your substitution area. */
  benchCamera() {
    if (this.human.active || !this.walker) return null;
    const bob = this.game.settings.motionComfort ? 0 : Math.sin(this.walkT || 0) * 0.025;
    return this.walker.clone().setY(this.walker.y + bob);
  }

  fullTime() {
    const r = this.ref, s = r.stats, h = s.human;
    const poss = s.possession[0] + s.possession[1] || 1;
    this.game.world.scoreboard.draw(String(r.score[0]), 'FT', String(r.score[1]), 'FULL TIME');
    this.game.showResults('results', {
      s0: r.score[0], s1: r.score[1],
      rows: [
        ['Shots (White / Black)', `${s.shots[0]} / ${s.shots[1]}`],
        ['Possession', `${Math.round(s.possession[0] / poss * 100)}% / ${Math.round(s.possession[1] / poss * 100)}%`],
        ['Fouls', `${s.fouls[0]} / ${s.fouls[1]}`],
        ['Your goals', h.goals],
        ['Your shots', h.shots],
        ['Your passes (completed)', `${h.passes} (${h.passesCompleted})`],
        ['Your puck touches', h.touches],
        ['Your fouls', h.fouls],
        ['Your dives / longest', `${h.dives} / ${h.longestDive.toFixed(1)} s`],
        ['Times you subbed off', h.subs],
      ],
    });
  }

  dispose() {
    this.game.scene.remove(this.line, this.benches);
    for (const b of this.ends) { b.zone.material.color.setHex(0x3a8fd0); b.zone.material.opacity = 0.55; }
  }
}
