// Generative background music (Web Audio, no files): a deep, subtle, laid-back sports groove
// in D major. Everything sits low and soft so it stays in the background:
//   - warm pad (detuned saws through a slowly breathing low-pass filter)
//   - mellow electric piano (soft FM "Rhodes", no bell ping, low register)
//   - nylon guitar (Karplus-Strong plucked string, low register, sparse)
//   - deep round bass (sine + a touch of octave, low-passed)
//   - soft brushed drums (low kick, brush snare, quiet hat) in training/match only
// The whole mix goes through a gentle low-pass ("tone") so nothing is bright or piercing.
// Moods: 'menu' (no drums), 'training' (light groove), 'match' (full, still relaxed groove).
// Notes are scheduled slightly ahead on the audio clock (setInterval, so it keeps time in background tabs).

const BPM = 84;
const STEP = 60 / BPM / 4;              // 16th note
const BAR = STEP * 16;
const SWING = 0.56;                     // laid-back swing on the off-16ths
const TONE = 2400;                      // master low-pass (Hz): keeps the music dark and soft
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// Chord progressions: deep bass root + a close, low voicing (MIDI). Switched every 8 bars.
const PROGRESSIONS = [
  [{ root: 38, v: [50, 54, 57, 61] }, { root: 33, v: [49, 52, 57, 59] }, { root: 35, v: [50, 54, 57, 59] }, { root: 31, v: [50, 54, 55, 59] }], // Dmaj7  Aadd9  Bm7  Gmaj7
  [{ root: 31, v: [50, 54, 55, 59] }, { root: 42, v: [50, 54, 57, 62] }, { root: 40, v: [50, 52, 55, 59] }, { root: 33, v: [50, 52, 55, 57] }], // Gmaj7  D/F#  Em7  A7sus
  [{ root: 35, v: [50, 54, 57, 59] }, { root: 31, v: [47, 50, 54, 55] }, { root: 38, v: [50, 54, 57, 61] }, { root: 33, v: [49, 52, 57, 59] }], // Bm7  Gmaj7  Dmaj7  Aadd9
];

const MOODS = {
  menu:     { pad: 1,    ep: 0.8, guitar: 0.7, bass: 0.8, drums: 0,    hat: 0,   busy: 0 },
  training: { pad: 0.9,  ep: 0.8, guitar: 0.6, bass: 0.9, drums: 0.6,  hat: 0.5, busy: 0.5 },
  match:    { pad: 0.8,  ep: 0.9, guitar: 0.5, bass: 1,   drums: 0.85, hat: 0.8, busy: 1 },
};

export class Music {
  constructor(engine) {
    this.e = engine;
    const ctx = this.ctx = engine.ctx;
    this.out = ctx.createGain();
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = TONE; this.lp.Q.value = 0.5;
    this.out.connect(this.lp).connect(engine.master);
    // Small warm room for the instruments.
    this.room = ctx.createConvolver();
    this.room.buffer = this.roomImpulse(1.8);
    this.roomSend = ctx.createGain(); this.roomSend.gain.value = 0.28;
    this.roomSend.connect(this.room).connect(this.out);
    // Pad bus: low-pass that slowly opens and closes (the "breathing" of the pad).
    this.padBus = ctx.createBiquadFilter(); this.padBus.type = 'lowpass'; this.padBus.frequency.value = 620; this.padBus.Q.value = 0.4;
    const padLfo = ctx.createOscillator(), padDepth = ctx.createGain();
    padLfo.frequency.value = 0.06; padDepth.gain.value = 180;
    padLfo.connect(padDepth).connect(this.padBus.frequency); padLfo.start();
    this.padBus.connect(this.out); this.padBus.connect(this.roomSend);
    // Electric piano bus: dark, with a slow gentle tremolo.
    this.epBus = ctx.createGain();
    this.epTone = ctx.createBiquadFilter(); this.epTone.type = 'lowpass'; this.epTone.frequency.value = 1300;
    const trem = ctx.createOscillator(), tremDepth = ctx.createGain();
    trem.frequency.value = 3.2; tremDepth.gain.value = 0.08;
    trem.connect(tremDepth).connect(this.epBus.gain); trem.start();
    this.epTone.connect(this.epBus);
    this.epBus.connect(this.out); this.epBus.connect(this.roomSend);
    // Guitar tone: rounded off like a nylon string played with the thumb.
    this.gtr = ctx.createBiquadFilter(); this.gtr.type = 'lowpass'; this.gtr.frequency.value = 1500;
    this.gtr.connect(this.out); this.gtr.connect(this.roomSend);
    this.strings = new Map();   // Karplus-Strong buffers per note
    this.mood = MOODS.menu; this.moodName = 'menu';
    this.step = 0; this.bar = 0; this.prog = 0;
    this.next = ctx.currentTime + 0.2;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  setMood(name) { if (MOODS[name] && name !== this.moodName) { this.moodName = name; this.mood = MOODS[name]; } }
  setVolume(v) { this.out.gain.setTargetAtTime(v * 0.75, this.ctx.currentTime, 0.2); this.volume = v; }
  /** Muffle the music a little more underwater (and when paused). */
  setMuffle(amount) { this.lp.frequency.setTargetAtTime(TONE * (1 - 0.7 * amount), this.ctx.currentTime, 0.15); }

  roomImpulse(sec) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) { lp = lp * 0.8 + (Math.random() * 2 - 1) * 0.2; d[i] = lp * Math.pow(1 - i / n, 3); } // dark tail
    }
    return buf;
  }

  schedule() {
    const ctx = this.ctx;
    if (ctx.state !== 'running' || !(this.volume > 0)) { this.next = ctx.currentTime + 0.1; return; }
    while (this.next < ctx.currentTime + 0.2) {
      const swing = this.step % 2 ? (SWING - 0.5) * 2 * STEP : 0;
      this.playStep(this.step, this.next + swing);
      this.next += STEP;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) {
        this.bar++;
        if (this.bar % 8 === 0) this.prog = Math.floor(Math.random() * PROGRESSIONS.length);
      }
    }
  }

  playStep(s, t) {
    const m = this.mood;
    const chord = PROGRESSIONS[this.prog][this.bar % 4];
    // Pad: one long chord per bar, overlapping the next one.
    if (s === 0) chord.v.forEach(n => this.pad(n, t, BAR + 0.6, 0.018 * m.pad));
    // Electric piano: soft chord on the downbeat every other bar, and a few low melody notes.
    if (s === 0 && this.bar % 2 === 0) this.epChord(chord.v, t, 0.045 * m.ep, 2.8);
    if ((s === 6 || s === 10 || s === 14) && Math.random() < 0.25 + 0.2 * m.busy) {
      const n = chord.v[Math.floor(Math.random() * chord.v.length)];
      this.epNote(n, t, 0.035 * m.ep, 1.2);
    }
    // Guitar: sparse low fingerpicking on the 8ths.
    if (s % 4 === 2 && Math.random() < 0.55) {
      const order = [1, 3, 2, 0];
      this.pluck(chord.v[order[(s >> 2) % 4]], t, 0.1 * m.guitar, 1.6);
    }
    // Bass: long root on 1; with a groove add the fifth on 3 and an occasional pickup.
    if (s === 0) this.bass(chord.root, t, m.drums ? STEP * 7 : BAR * 0.95, 0.19 * m.bass);
    if (m.drums && s === 8) this.bass(chord.root + 7, t, STEP * 5, 0.15 * m.bass);
    if (m.drums && s === 14 && Math.random() < 0.35) this.bass(chord.root + 12, t, STEP * 1.5, 0.1 * m.bass);
    // Drums: soft and low.
    if (m.drums) {
      const d = m.drums;
      if (s === 0 || (s === 10 && Math.random() < 0.7) || (s === 7 && Math.random() < 0.2)) this.kick(t, 0.24 * d);
      if (s === 4 || s === 12) this.brush(t, 0.07 * d);
      if (s === 15 && Math.random() < 0.2) this.brush(t, 0.025 * d);
    }
    if (m.hat && s % 4 === 2) this.hat(t, 0.012 * m.hat);
  }

  // ---- instruments ----------------------------------------------------------
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  /** Warm pad voice: two slightly detuned saws, slow swell, slow fade. */
  pad(n, t, dur, level) {
    const ctx = this.ctx, f = midi(n), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 1.1);
    g.gain.setValueAtTime(level, t + dur - 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
    g.connect(this.padBus);
    for (const cents of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
      o.connect(g); o.start(t); o.stop(t + dur + 0.7);
    }
  }

  /** Soft FM electric piano note: a little warmth on the attack, then a pure mellow tone. */
  epNote(n, t, level, dur) {
    const ctx = this.ctx, f = midi(n);
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), modGain = ctx.createGain(), g = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f;
    modGain.gain.setValueAtTime(f * 0.9, t);
    modGain.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.5);
    mod.connect(modGain).connect(car.frequency);
    this.env(g, t, 0.012, level, dur);
    car.connect(g).connect(this.epTone);
    for (const o of [car, mod]) { o.start(t); o.stop(t + dur + 0.1); }
  }
  epChord(notes, t, level, dur) { notes.forEach((n, i) => this.epNote(n, t + i * 0.018, level, dur)); }

  /** Karplus-Strong plucked string, cached per note. */
  stringBuffer(n) {
    if (this.strings.has(n)) return this.strings.get(n);
    const ctx = this.ctx, sr = ctx.sampleRate, len = Math.floor(sr * 2);
    const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    const period = Math.max(2, Math.round(sr / midi(n)));
    let lp = 0;
    for (let i = 0; i < period; i++) { lp = lp * 0.7 + (Math.random() * 2 - 1) * 0.3; d[i] = lp; } // soft thumb, not a pick
    for (let i = period; i < len; i++) d[i] = 0.996 * 0.5 * (d[i - period] + d[i - period - 1 >= 0 ? i - period - 1 : i - period]);
    this.strings.set(n, buf);
    return buf;
  }
  pluck(n, t, level, dur) {
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = this.stringBuffer(n);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(g).connect(this.gtr);
    s.start(t); s.stop(t + dur + 0.05);
  }

  /** Deep bass: sine with a soft octave for small speakers, low-passed. */
  bass(n, t, len, level) {
    const ctx = this.ctx, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
    o.frequency.value = midi(n); o2.frequency.value = midi(n + 12); g2.gain.value = 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.02);
    g.gain.setTargetAtTime(level * 0.7, t + 0.05, 0.4);
    g.gain.setTargetAtTime(0.0001, t + len, 0.08);
    o.connect(lp); o2.connect(g2).connect(lp);
    lp.connect(g).connect(this.out);
    o.start(t); o2.start(t); o.stop(t + len + 0.5); o2.stop(t + len + 0.5);
  }

  noise(t, dur, type, f, level, q = 1, dest = this.out) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.e.noise;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(); this.env(g, t, 0.004, level, dur);
    s.connect(fl).connect(g).connect(dest); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  kick(t, level) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    this.env(g, t, 0.004, level, 0.3);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.4);
  }
  /** Brushed snare: a soft, low swish instead of a crack. */
  brush(t, level) {
    this.noise(t, 0.2, 'bandpass', 900, level, 0.6, this.out);
    this.noise(t, 0.2, 'bandpass', 900, level * 0.6, 0.6, this.roomSend);
  }
  hat(t, level) { this.noise(t, 0.04, 'bandpass', 3200, level, 1.2); }

  dispose() { clearInterval(this.timer); this.out.disconnect(); }
}
