// All game audio, synthesised with the Web Audio API (no sound files).
// Buses: sfx / ambience / crowd -> "world" (muffled by a low-pass filter + less reverb when your
// head is underwater), body (your own breathing, heartbeat, kicks: heard "inside your head"),
// ui (menus, HUD). World sounds from other players and the puck are positioned in 3D.
import * as THREE from 'three';
import { POOL } from '../config/gameConfig.js';
import { Music } from './music.js';

const _f = new THREE.Vector3(), _u = new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.voices = 0;
    this.underwater = true;
    this.paused = false;
    this.prev = new Map();     // per-player state (status, curl) for change detection
    this.timers = { breath: 0, heart: 0, kick: 0, bubble: 1, ooh: 0, clatter: 0 };
    this.breathPhase = 'in';
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    this.master = gain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    // World chain: sources -> worldIn -> (dry + reverb) -> waterLP -> master
    this.waterLP = ctx.createBiquadFilter();
    this.waterLP.type = 'lowpass'; this.waterLP.frequency.value = 700; this.waterLP.Q.value = 0.7;
    this.waterLP.connect(this.master);
    this.worldIn = gain();
    this.worldIn.connect(this.waterLP);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.4, 2.8);
    this.reverbSend = gain(0.1);
    this.worldIn.connect(this.reverbSend).connect(this.reverb).connect(this.waterLP);

    this.sfx = gain(); this.sfx.connect(this.worldIn);
    this.amb = gain(); this.amb.connect(this.worldIn);
    this.crowd = gain(); this.crowd.connect(this.worldIn);
    this.body = gain(); this.body.connect(this.master);
    this.ui = gain(); this.ui.connect(this.master);

    this.noise = this.makeNoise(3, 'white');
    this.brown = this.makeNoise(4, 'brown');
    this.applause = this.makeApplause(4);
    this.buildAmbience();
    this.setRain(this.rainAmount || 0);
    this.buildLoops();
    this.music = new Music(this);
    this.music.setMood(this.musicMood || 'menu');
    this.applyVolumes();
  }

  /** 'menu' | 'training' | 'match' */
  setMusicMood(m) { this.musicMood = m; this.music?.setMood(m); }

  // ---------------------------------------------------------------- buffers
  makeNoise(sec, kind) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  /** Stereo hall impulse response (decaying noise). */
  makeImpulse(sec, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 400 ? i / 400 : 1);
    }
    return buf;
  }

  /** Applause: thousands of tiny hand-clap bursts baked into one stereo buffer. */
  makeApplause(sec) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * sec);
    const buf = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      const claps = Math.floor(sec * 260);
      for (let k = 0; k < claps; k++) {
        const t0 = Math.floor(Math.random() * (n - 800)), len = 250 + Math.random() * 500, amp = 0.2 + Math.random() * 0.5;
        let lp = 0;
        for (let i = 0; i < len; i++) {
          lp = lp * 0.55 + (Math.random() * 2 - 1) * 0.45;           // take the fizz off
          d[t0 + i] += lp * amp * Math.exp(-i / (len * 0.25));
        }
      }
    }
    return buf;
  }

  // ---------------------------------------------------------------- mix
  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.masterVolume, t, 0.05);
    const world = this.paused ? 0 : 1;
    this.sfx.gain.setTargetAtTime(s.sfxVolume * world, t, 0.05);
    this.body.gain.setTargetAtTime(s.sfxVolume * world, t, 0.05);
    this.amb.gain.setTargetAtTime(s.ambienceVolume * (this.paused ? 0.4 : 1), t, 0.2);
    this.crowd.gain.setTargetAtTime(s.crowdVolume * (this.crowdOn ? 1 : 0) * world, t, 0.3);
    this.ui.gain.setTargetAtTime(s.uiVolume, t, 0.05);
    this.music?.setVolume(s.musicVolume ?? 0.5);
    this.music?.setMuffle(this.paused ? 0.8 : this.underwater && this.inGame ? 0.9 : 0);
  }

  /** Rain loudness 0..1 (set from the venue's weather). */
  setRain(amount) {
    this.rainAmount = amount;
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(amount * 0.2, this.ctx.currentTime, 0.6);
  }

  setPaused(p) { if (this.paused !== p) { this.paused = p; this.applyVolumes(); } }
  setCrowd(on) { if (this.crowdOn !== on) { this.crowdOn = on; this.applyVolumes(); } }

  setUnderwater(u) {
    if (!this.ctx) return;
    this.underwater = u;
    const t = this.ctx.currentTime;
    this.waterLP.frequency.setTargetAtTime(u ? 650 : 18000, t, 0.06);
    this.reverbSend.gain.setTargetAtTime(u ? 0.06 : 0.35, t, 0.1);
    this.uwAmb.gain.setTargetAtTime(u ? 1 : 0, t, 0.15);
    this.airAmb.gain.setTargetAtTime(u ? 0 : 1, t, 0.15);
    this.crowdBed.gain.setTargetAtTime(u ? 0.35 : 1, t, 0.15);
    this.music?.setMuffle(this.paused ? 0.8 : u && this.inGame ? 0.9 : 0);
  }

  // ---------------------------------------------------------------- helpers
  src(buffer = this.noise, loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer; s.loop = loop;
    return s;
  }
  filt(type, f, q = 1) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  /** One-shot: build(ctx, t, out) wires sources into `out` and returns them. */
  shot(bus, pos, dur, build) {
    if (!this.ctx || this.paused && bus !== this.ui) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.005;
    // Voice limit, counted on the audio clock (sounds still playing).
    this.ends = (this.ends || []).filter(e => e > ctx.currentTime);
    this.voices = this.ends.length;
    if (this.voices > 48) return;
    let out = bus, panner = null;
    if (pos) {
      panner = ctx.createPanner();
      panner.panningModel = 'equalpower'; panner.distanceModel = 'inverse';
      panner.refDistance = 1.5; panner.maxDistance = 45; panner.rolloffFactor = 1.1;
      panner.positionX.value = pos.x; panner.positionY.value = pos.y; panner.positionZ.value = pos.z;
      panner.connect(bus); out = panner;
    }
    const sources = build(ctx, t, out) || [];
    for (const s of sources) { try { s.stop(t + dur); } catch { /* already */ } }
    this.ends.push(t + dur);
    if (panner && sources[0]) sources[0].onended = () => panner.disconnect();
  }

  noiseHit(t, out, { type = 'bandpass', f = 1000, q = 1, a = 0.005, peak = 0.3, d = 0.1, sweepTo = null, buffer } = {}) {
    const n = this.src(buffer), fl = this.filt(type, f, q), g = this.ctx.createGain();
    if (sweepTo) fl.frequency.exponentialRampToValueAtTime(sweepTo, t + a + d);
    this.env(g, t, a, peak, d);
    n.connect(fl).connect(g).connect(out);
    n.start(t, Math.random() * 1.5);
    return n;
  }

  tone(t, out, { type = 'sine', f = 440, to = null, a = 0.005, peak = 0.2, d = 0.2 } = {}) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
    this.env(g, t, a, peak, d);
    o.connect(g).connect(out);
    o.start(t);
    return o;
  }

  // ---------------------------------------------------------------- ambience & loops
  buildAmbience() {
    const ctx = this.ctx;
    // Underwater: deep rumble, pump hum, and random bubble plinks (scheduled in update()).
    this.uwAmb = ctx.createGain(); this.uwAmb.connect(this.amb);
    const rumble = this.src(this.brown, true), rl = this.filt('lowpass', 320, 0.5), rg = ctx.createGain();
    rg.gain.value = 0.5; rumble.connect(rl).connect(rg).connect(this.uwAmb); rumble.start();
    for (const [f, v] of [[50, 0.05], [100, 0.025]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = v;
      o.connect(g).connect(this.uwAmb); o.start();
    }
    // Above water: water lapping at the gutter + air of a big room.
    this.airAmb = ctx.createGain(); this.airAmb.gain.value = 0; this.airAmb.connect(this.amb);
    const lap = this.src(this.noise, true), ll = this.filt('lowpass', 700, 0.8);
    this.lapGain = ctx.createGain(); this.lapGain.gain.value = 0.12;
    lap.connect(ll).connect(this.lapGain).connect(this.airAmb); lap.start();
    const air = this.src(this.brown, true), al = this.filt('bandpass', 250, 0.4), ag = ctx.createGain();
    ag.gain.value = 0.18; air.connect(al).connect(ag).connect(this.airAmb); air.start();
    // Rain (outdoor venue): a hiss of drops plus a soft patter on the water. The world bus
    // muffles it underwater like everything else.
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0; this.rainGain.connect(this.amb);
    const rn = this.src(this.noise, true), rh = this.filt('highpass', 700), rlp = this.filt('lowpass', 6500);
    rn.connect(rh).connect(rlp).connect(this.rainGain); rn.start(0, 0.7);
    const rp = this.src(this.brown, true), rb = this.filt('bandpass', 420, 0.7), rpg = ctx.createGain();
    rpg.gain.value = 0.8; rp.connect(rb).connect(rpg).connect(this.rainGain); rp.start(0, 1.3);
    // Crowd murmur (only when there's a crowd, i.e. matches).
    this.crowdBed = ctx.createGain(); this.crowdBed.connect(this.crowd);
    this.murmur = ctx.createGain(); this.murmur.gain.value = 0.18; this.murmur.connect(this.crowdBed);
    for (const [f, q] of [[450, 0.9], [1100, 1.2], [2400, 2]]) {
      const n = this.src(this.noise, true), b = this.filt('bandpass', f, q);
      n.connect(b).connect(this.murmur); n.start(0, Math.random() * 2);
    }
  }

  buildLoops() {
    const ctx = this.ctx;
    // Puck scraping along the tiles (positioned at the puck, volume from its speed).
    this.scrapePan = ctx.createPanner();
    this.scrapePan.panningModel = 'equalpower'; this.scrapePan.refDistance = 1.2; this.scrapePan.rolloffFactor = 1.2;
    this.scrapeGain = ctx.createGain(); this.scrapeGain.gain.value = 0;
    const sn = this.src(this.noise, true), sb = this.filt('bandpass', 1500, 1.6), sh = this.filt('highpass', 500);
    sn.connect(sb).connect(sh).connect(this.scrapeGain).connect(this.scrapePan).connect(this.sfx); sn.start();
    // Shot charge hum (yours).
    this.hum = ctx.createOscillator(); this.hum.type = 'triangle'; this.hum.frequency.value = 180;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0;
    const hl = this.filt('lowpass', 1400);
    this.hum.connect(hl).connect(this.humGain).connect(this.body); this.hum.start();
  }

  // ---------------------------------------------------------------- sound effects
  /** Stick on puck: pass/shot/pick-up. k = 0..1.3 strength. */
  clack(pos, k = 0.5) {
    this.shot(this.sfx, pos, 0.2, (ctx, t, out) => [
      this.noiseHit(t, out, { f: 2000 + k * 900, q: 4, a: 0.002, peak: 0.4 + 0.5 * k, d: 0.06 }),
      this.tone(t, out, { type: 'triangle', f: 620 + k * 260, to: 420, a: 0.001, peak: 0.28 + 0.3 * k, d: 0.05 }),
    ]);
  }
  /** Puck hitting a wall: dull thunk. */
  thunk(pos, speed) {
    const k = Math.min(1, speed / 4);
    this.shot(this.sfx, pos, 0.25, (ctx, t, out) => [
      this.tone(t, out, { f: 160, to: 70, a: 0.002, peak: 0.35 * k + 0.05, d: 0.14 }),
      this.noiseHit(t, out, { type: 'lowpass', f: 1200, a: 0.002, peak: 0.2 * k, d: 0.06 }),
    ]);
  }
  /** Bodies bumping (or the puck deflecting off someone). */
  thud(pos, k = 0.5) {
    k = Math.min(1, k);
    this.shot(this.sfx, pos, 0.25, (ctx, t, out) => [
      this.tone(t, out, { f: 90, to: 48, a: 0.004, peak: 0.3 * k + 0.05, d: 0.16 }),
      this.noiseHit(t, out, { type: 'lowpass', f: 450, a: 0.004, peak: 0.25 * k, d: 0.1 }),
    ]);
  }
  /** Puck hitting the back of the steel goal trough. */
  clang(pos) {
    this.shot(this.sfx, pos, 1.8, (ctx, t, out) => {
      const parts = [[523, 0.22, 1.5], [1187, 0.14, 1.1], [1759, 0.1, 0.8], [2419, 0.07, 0.6], [3310, 0.05, 0.4], [263, 0.12, 1.2]];
      return [...parts.map(([f, p, d]) => this.tone(t, out, { f, a: 0.002, peak: p, d })),
        this.noiseHit(t, out, { type: 'highpass', f: 2500, a: 0.001, peak: 0.25, d: 0.03 })];
    });
  }
  splash(pos, big = false) {
    this.shot(this.sfx, pos, big ? 1.1 : 0.8, (ctx, t, out) => [
      this.noiseHit(t, out, { type: 'lowpass', f: 7000, sweepTo: 700, q: 0.5, a: 0.01, peak: big ? 0.55 : 0.35, d: big ? 0.9 : 0.55 }),
      this.noiseHit(t + 0.03, out, { type: 'highpass', f: 3000, a: 0.01, peak: 0.12, d: 0.35 }),
    ]);
  }
  /** Your head coming out of the water: a soft wash of water off the mask. */
  surfaceBreak() {
    this.shot(this.body, null, 0.6, (ctx, t, out) => [
      this.noiseHit(t, out, { type: 'lowpass', f: 3200, sweepTo: 600, q: 0.5, a: 0.02, peak: 0.1, d: 0.35 }),
      this.noiseHit(t + 0.02, out, { type: 'highpass', f: 4000, a: 0.01, peak: 0.03, d: 0.25 }),
    ]);
  }

  /** Going under: gulp + a bubbly rush (in your head). */
  gulp() {
    this.shot(this.body, null, 0.9, (ctx, t, out) => {
      const n = this.src(), bp = this.filt('bandpass', 700, 1.4), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.type = 'square'; lfo.frequency.value = 16; lg.gain.value = 0.12;
      this.env(g, t, 0.03, 0.2, 0.6);
      lfo.connect(lg).connect(g.gain);
      n.connect(bp).connect(g).connect(out); n.start(t); lfo.start(t);
      return [n, lfo, this.tone(t, out, { f: 260, to: 110, a: 0.01, peak: 0.25, d: 0.18 })];
    });
    for (let i = 0; i < 5; i++) this.bubble(null, 0.05 + Math.random() * 0.4);
  }
  /** Single bubble "plink" (rising pitch). */
  bubble(pos, delay = 0, bus = this.body) {
    this.shot(bus, pos, delay + 0.12, (ctx, t, out) => [
      this.tone(t + delay, out, { f: 350 + Math.random() * 400, to: 1100 + Math.random() * 800, a: 0.003, peak: 0.05 + Math.random() * 0.05, d: 0.05 }),
    ]);
  }
  /** Underwater referee horn. kind: start | restart | foul | goal | half | full */
  buzzer(kind = 'start') {
    const pattern = { start: [0.9], restart: [0.4], foul: [0.16, 0.16, 0.16], goal: [0.35, 0.35], half: [0.7, 0.7], full: [0.6, 0.6, 1.1] }[kind] || [0.5];
    let t0 = 0;
    for (const len of pattern) {
      const start = t0;
      this.shot(this.sfx, null, start + len + 0.1, (ctx, t, out) => {
        const lp = this.filt('lowpass', 1500, 1.2); lp.connect(out);
        const g = ctx.createGain(); g.connect(lp);
        g.gain.setValueAtTime(0.0001, t + start);
        g.gain.linearRampToValueAtTime(0.16, t + start + 0.02);
        g.gain.setValueAtTime(0.16, t + start + len - 0.03);
        g.gain.linearRampToValueAtTime(0.0001, t + start + len);
        const a = ctx.createOscillator(), b = ctx.createOscillator();
        a.type = 'sawtooth'; a.frequency.value = 330; b.type = 'square'; b.frequency.value = 165;
        a.connect(g); b.connect(g); a.start(t + start); b.start(t + start);
        return [a, b];
      });
      t0 += len + 0.13;
    }
  }
  countBeep(high = false) {
    this.shot(this.ui, null, 0.2, (ctx, t, out) => [this.tone(t, out, { f: high ? 1320 : 880, a: 0.005, peak: 0.18, d: 0.14 })]);
  }
  /** Your breathing through the snorkel. inhale/exhale, k = effort 0..1. */
  breath(inhale, k) {
    const dur = lerp(0.9, 0.45, k);
    this.shot(this.body, null, dur + 0.2, (ctx, t, out) => {
      const n = this.src(), bp = this.filt('bandpass', inhale ? 1400 + 500 * k : 800 + 300 * k, 0.9);
      const tube = this.filt('peaking', 460, 3); tube.gain.value = 8; // snorkel tube resonance
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((inhale ? 0.1 : 0.08) + 0.22 * k, t + dur * (inhale ? 0.6 : 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(bp).connect(tube).connect(g).connect(out); n.start(t, Math.random());
      return [n];
    });
  }
  /** Blast clearing the snorkel as you break the surface. */
  snorkelBlast() {
    this.shot(this.body, null, 0.6, (ctx, t, out) => [
      this.noiseHit(t, out, { f: 1000, q: 1, a: 0.015, peak: 0.16, d: 0.28 }),
      this.noiseHit(t + 0.02, out, { type: 'highpass', f: 3500, a: 0.01, peak: 0.05, d: 0.3 }),
    ]);
  }
  gasp() {
    this.shot(this.body, null, 0.9, (ctx, t, out) => [this.noiseHit(t, out, { f: 900, sweepTo: 1800, q: 1.2, a: 0.05, peak: 0.22, d: 0.55 })]);
  }
  /** Straining for air on the forced ascent. */
  strain() {
    this.shot(this.body, null, 1.0, (ctx, t, out) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain(), lp = this.filt('lowpass', 500);
      o.type = 'sawtooth'; o.frequency.value = 130; vib.frequency.value = 7; vg.gain.value = 6;
      vib.connect(vg).connect(o.frequency);
      this.env(g, t, 0.1, 0.1, 0.8);
      o.connect(lp).connect(g).connect(out); o.start(t); vib.start(t);
      return [o, vib];
    });
  }
  heartbeat(v) {
    this.shot(this.body, null, 0.6, (ctx, t, out) => [
      this.tone(t, out, { f: 62, to: 40, a: 0.01, peak: 0.5 * v, d: 0.13 }),
      this.tone(t + 0.26, out, { f: 55, to: 38, a: 0.01, peak: 0.35 * v, d: 0.13 }),
    ]);
  }
  /** Fin kick swish. Yours (no pos) or another player's (positioned). */
  kick(k, pos = null) {
    this.shot(pos ? this.sfx : this.body, pos, 0.35, (ctx, t, out) => [
      this.noiseHit(t, out, { f: 320 + 220 * k, q: 1.3, a: 0.04, peak: 0.05 + 0.1 * k, d: 0.2 }),
    ]);
  }
  whoosh(pos, k = 1) {
    this.shot(pos ? this.sfx : this.body, pos, 0.7, (ctx, t, out) => [
      this.noiseHit(t, out, { f: 300, sweepTo: 1500, q: 1.1, a: 0.12, peak: 0.22 * k, d: 0.4 }),
    ]);
  }

  // ---- crowd ----
  /** A crowd "voice": many detuned saws through vowel formants. */
  crowdVoice(fStart, fPeak, fEnd, f1, f2, dur, peak) {
    this.shot(this.crowd, null, dur + 0.3, (ctx, t, out) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const fa = this.filt('bandpass', f1, 5), fb = this.filt('bandpass', f2, 6);
      fa.connect(g); fb.connect(g); g.connect(out);
      const oscs = [];
      for (let i = 0; i < 10; i++) {
        const o = ctx.createOscillator(), det = 1 + (Math.random() - 0.5) * 0.25;
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(fStart * det, t);
        o.frequency.linearRampToValueAtTime(fPeak * det, t + dur * 0.35);
        o.frequency.linearRampToValueAtTime(fEnd * det, t + dur);
        o.connect(fa); o.connect(fb); o.start(t + Math.random() * 0.12);
        oscs.push(o);
      }
      return oscs;
    });
  }
  cheer() {
    this.crowdVoice(220, 300, 260, 800, 1250, 2.8, 0.2);
    this.shot(this.crowd, null, 3, (ctx, t, out) => [this.noiseHit(t, out, { f: 900, sweepTo: 1600, q: 0.7, a: 0.3, peak: 0.25, d: 2.4 })]);
    this.clap(3.5, 0.5);
  }
  groan() { this.crowdVoice(210, 190, 140, 500, 900, 1.6, 0.18); }
  ooh() { this.crowdVoice(180, 270, 200, 450, 850, 1.3, 0.16); }
  clap(dur = 3, peak = 0.5) {
    this.shot(this.crowd, null, dur + 0.2, (ctx, t, out) => {
      const s = this.src(this.applause), g = ctx.createGain(), hp = this.filt('highpass', 600);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.3);
      g.gain.setValueAtTime(peak, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(hp).connect(g).connect(out); s.start(t);
      return [s];
    });
  }

  // ---- interface ----
  uiClick() { this.shot(this.ui, null, 0.08, (ctx, t, out) => [this.tone(t, out, { f: 1250, to: 900, a: 0.002, peak: 0.12, d: 0.03 })]); }
  uiHover() { this.shot(this.ui, null, 0.05, (ctx, t, out) => [this.tone(t, out, { f: 760, a: 0.002, peak: 0.035, d: 0.02 })]); }
  foulPing() {
    this.shot(this.ui, null, 0.4, (ctx, t, out) => [
      this.tone(t, out, { type: 'triangle', f: 988, a: 0.005, peak: 0.14, d: 0.12 }),
      this.tone(t + 0.13, out, { type: 'triangle', f: 740, a: 0.005, peak: 0.14, d: 0.16 }),
    ]);
  }
  goalSting() {
    this.shot(this.ui, null, 1.2, (ctx, t, out) => [523, 659, 784, 1047].map((f, i) =>
      this.tone(t + i * 0.09, out, { type: 'triangle', f, a: 0.005, peak: 0.12, d: i === 3 ? 0.8 : 0.2 })));
  }

  // ---------------------------------------------------------------- events
  /** Simulation events -> sounds. */
  onEvents(events, sim, human) {
    if (!this.ctx) return;
    const puck = sim.puck;
    for (const e of events) {
      switch (e.type) {
        case 'touch': if (e.player !== e.prev) this.clack(puck.pos, 0.35); break;
        case 'pass': this.clack(puck.pos, 0.75); break;
        case 'shot': this.clack(puck.pos, 0.6 + (e.charge || 0) * 0.6); this.whoosh(puck.pos, 0.4 + (e.charge || 0) * 0.5); break;
        case 'wall':
          if (e.speed > 0.4) this.thunk(e.pos, e.speed);
          // Near miss: hard off the end wall right beside the goal.
          if (this.crowdOn && e.axis === 'x' && e.speed > 1.3 && Math.abs(e.pos.z) < POOL.goalWidth / 2 + 0.8 && this.timers.ooh <= 0) {
            this.ooh(); this.timers.ooh = 4;
          }
          break;
        case 'goal': this.clang(puck.pos); this.goalSting(); break;
        case 'contact': if (e.closing > 0.45) this.thud(e.a.pos.clone().add(e.b.pos).multiplyScalar(0.5), e.closing / 2); break;
        case 'deflect': this.thud(puck.pos, 0.3); break;
        case 'blackout': if (e.player === human) this.strain(); break;
        case 'surfaced':
          if (e.player === human) { this.snorkelBlast(); if (human.breath < 0.35) setTimeout(() => this.gasp(), 250); this.breathPhase = 'in'; this.timers.breath = 0.5; }
          break;
      }
    }
  }

  /** Per-frame: listener, water mix, loops and the "state" sounds (breathing, heartbeat, kicks). */
  update(dt, s) {
    if (!this.ctx) return;
    const ctx = this.ctx, cam = s.camera;
    // Listener = camera.
    const l = ctx.listener;
    cam.getWorldDirection(_f);
    _u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    if (l.positionX) {
      l.positionX.value = cam.position.x; l.positionY.value = cam.position.y; l.positionZ.value = cam.position.z;
      l.forwardX.value = _f.x; l.forwardY.value = _f.y; l.forwardZ.value = _f.z;
      l.upX.value = _u.x; l.upY.value = _u.y; l.upZ.value = _u.z;
    } else { l.setPosition(cam.position.x, cam.position.y, cam.position.z); l.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z); }

    const under = cam.position.y < POOL.depth;
    const h = s.human;
    this.inGame = !!s.sim;
    if (under !== this.underwater) {
      if (h && h.active && s.playing) { if (under) this.gulp(); else this.surfaceBreak(); }
      this.setUnderwater(under);
    }
    for (const k in this.timers) this.timers[k] -= dt;

    // Ambience details.
    this.lapGain.gain.value = 0.1 + 0.06 * Math.sin(ctx.currentTime * 0.9) + 0.04 * Math.sin(ctx.currentTime * 2.3);
    this.murmur.gain.value = 0.16 + 0.05 * Math.sin(ctx.currentTime * 0.37) + 0.03 * Math.sin(ctx.currentTime * 1.1);
    if (under && this.timers.bubble <= 0) {
      this.timers.bubble = 0.3 + Math.random() * 1.5;
      const p = cam.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 8, -0.5, (Math.random() - 0.5) * 8));
      this.bubble(p, 0, this.amb);
    }

    if (!s.sim || !s.playing) { this.scrapeGain.gain.value = 0; this.humGain.gain.value = 0; return; }
    const sim = s.sim, puck = sim.puck;

    // Puck scraping on the tiles.
    const ps = Math.hypot(puck.vel.x, puck.vel.z);
    this.scrapePan.positionX.value = puck.pos.x; this.scrapePan.positionY.value = puck.pos.y; this.scrapePan.positionZ.value = puck.pos.z;
    const scrape = puck.onFloor && !puck.frozen && ps > 0.08 ? Math.min(1, ps / 4) * 0.35 : 0;
    this.scrapeGain.gain.setTargetAtTime(scrape, ctx.currentTime, 0.04);

    // Stick fight clatter.
    if (sim.contest && this.timers.clatter <= 0) { this.timers.clatter = 0.06 + Math.random() * 0.1; this.clack(puck.pos, 0.2 + Math.random() * 0.3); }

    // Other swimmers: curls (whoosh), subs entering (splash), nearby sprint kicks.
    for (const p of sim.players) {
      const prev = this.prev.get(p) || {};
      if (prev.status === 'bench' && p.active && p !== h) this.splash(p.pos, false);
      if (p.curl && !prev.curl) this.whoosh(p === h ? null : p.pos, 1);
      if (p !== h && p.active && p.submerged && p.sprinting && Math.random() < dt * 3 && p.pos.distanceTo(cam.position) < 6) this.kick(0.8, p.pos);
      this.prev.set(p, { status: p.status, curl: !!p.curl });
    }

    if (!h || !h.active) { this.humGain.gain.value = 0; return; }

    // Your shot charge hum.
    this.hum.frequency.setTargetAtTime(180 + h.charge * 420, ctx.currentTime, 0.03);
    this.humGain.gain.setTargetAtTime(h.charge > 0 ? 0.03 + h.charge * 0.05 : 0, ctx.currentTime, 0.03);

    // Your kicks.
    const speed = h.vel.length();
    if (h.submerged && speed > 0.3 && this.timers.kick <= 0) {
      this.timers.kick = 1 / (0.9 + speed * 0.8);
      this.kick(Math.min(1, speed / 2.2) + (h.sprinting ? 0.2 : 0));
    }

    // Heartbeat when running low on air.
    if (h.submerged && !h.infiniteBreath && h.breath < 0.4 && this.timers.heart <= 0) {
      const k = 1 - h.breath / 0.4;
      this.timers.heart = lerp(1.0, 0.42, k);
      this.heartbeat(0.3 + 0.7 * k);
    }

    // Breathing through the snorkel while at the surface (harder when you've been down long).
    if (!h.submerged && this.timers.breath <= 0) {
      const effort = Math.min(1, (1 - h.breath) * 1.6 + (1 - h.stamina) * 0.4);
      if (h.breath < 0.995 || this.breathPhase === 'out') {
        this.breath(this.breathPhase === 'in', effort);
        this.timers.breath = lerp(1.2, 0.55, effort);
        this.breathPhase = this.breathPhase === 'in' ? 'out' : 'in';
      } else {
        // Calm breathing when fully recovered.
        this.breath(this.breathPhase === 'in', 0);
        this.timers.breath = 1.6;
        this.breathPhase = this.breathPhase === 'in' ? 'out' : 'in';
      }
    }
  }
}
