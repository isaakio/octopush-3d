// In-game HUD: breath/stamina, score and clock, puck marker, messages, radar, mask frame.
import * as THREE from 'three';
import { POOL, BREATH, TEAMS, sideColor } from '../config/gameConfig.js';
import { KEYBINDINGS, keyLabel, mouseShort } from '../config/keybindings.js';

const _v = new THREE.Vector3();

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}

export class HUD {
  constructor(root) {
    this.root = el('div', 'hud hidden', root);
    // Screen effects first so they sit under the widgets.
    this.vignette = el('div', 'vignette', this.root);
    this.splash = el('div', 'splash', this.root);
    this.mask = el('div', 'mask-frame', this.root, `
      <svg viewBox="0 0 1600 900" preserveAspectRatio="none">
        <defs>
          <radialGradient id="mf" cx="50%" cy="50%" r="75%">
            <stop offset="80%" stop-color="#050b0e" stop-opacity="0.92"/>
            <stop offset="100%" stop-color="#000" stop-opacity="1"/>
          </radialGradient>
        </defs>
        <path fill="url(#mf)" fill-rule="evenodd" d="
          M0 0 H1600 V900 H0 Z
          M140 60 Q40 60 30 200 L22 640 Q30 820 230 850 L650 860 Q720 860 745 800 L770 740 Q800 700 830 740 L855 800 Q880 860 950 860 L1370 850 Q1570 820 1578 640 L1570 200 Q1560 60 1460 60 Z"/>
        <path fill="none" stroke="#1e2a30" stroke-width="10" d="
          M140 60 Q40 60 30 200 L22 640 Q30 820 230 850 L650 860 Q720 860 745 800 L770 740 Q800 700 830 740 L855 800 Q880 860 950 860 L1370 850 Q1570 820 1578 640 L1570 200 Q1560 60 1460 60 Z"/>
        <rect x="794" y="50" width="12" height="46" rx="5" fill="#0a1216" opacity="0.85"/>
      </svg>`);

    this.score = el('div', 'hud-score', this.root, `
      <div class="team-w"><span class="n">WHITE</span><span class="s0">0</span></div>
      <div class="clock"><span class="t">5:00</span><small class="h">1ST HALF</small></div>
      <div class="team-b"><span class="s1">0</span><span class="n">BLACK</span></div>`);

    this.bars = el('div', 'hud-bars', this.root, `
      <div class="hud-state"></div>
      <div><div class="bar-label"><span>BREATH</span><span class="bv">100%</span></div><div class="bar breath"><i style="width:100%"></i></div></div>
      <div><div class="bar-label"><span>STAMINA</span><span class="sv">100%</span></div><div class="bar stamina"><i style="width:100%"></i></div></div>`);
    this.stateEl = this.bars.querySelector('.hud-state');

    this.crosshair = el('div', 'crosshair', this.root);
    this.charge = el('div', 'charge-ring', this.root, `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" stroke="rgba(255,255,255,.15)"/><circle class="c" cx="32" cy="32" r="26" stroke="#ffb000" stroke-dasharray="163.4" stroke-dashoffset="163.4" transform="rotate(-90 32 32)"/></svg>`);
    this.chargeCircle = this.charge.querySelector('.c');
    this.shotInfo = el('div', 'shot-info', this.root, '');
    this.loftMeter = el('div', 'loft-meter', this.root, '<span>HEIGHT</span><div class="lm-bar"><i></i></div><b></b>');
    this.loftFill = this.loftMeter.querySelector('i');
    this.loftText = this.loftMeter.querySelector('b');
    this.lastLoft = null; this.loftShownUntil = 0;
    this.possession = el('div', 'possession-dot', this.root, '');
    this.callBadge = el('div', 'call-badge', this.root, 'I\'M OPEN!');

    this.puckMarker = el('div', 'puck-marker', this.root, `<div class="arrow"></div><div class="onscreen"></div><div class="dist"></div>`);
    this.puckArrow = this.puckMarker.querySelector('.arrow');
    this.puckRing = this.puckMarker.querySelector('.onscreen');
    this.puckDist = this.puckMarker.querySelector('.dist');

    this.puckOwner = el('div', 'puck-owner', this.root, '');
    this.target = el('div', 'puck-marker target-marker', this.root, `<div class="arrow"></div><div class="onscreen"></div><div class="dist"></div>`);
    this.messages = el('div', 'messages', this.root);
    this.big = el('div', 'big-center', this.root, '');
    this.drillPanel = el('div', 'drill-panel hidden', this.root);
    this.radar = el('canvas', 'radar', this.root);
    this.radar.width = 200; this.radar.height = 124;
    this.radarCtx = this.radar.getContext('2d');
    this.hint = el('div', 'controls-hint', this.root, this.hintHtml());
    this.clickToPlay = el('div', 'click-to-play hidden', this.root, 'Click to capture the mouse');
    this.lastUnder = null;
  }

  hintHtml() {
    const k = a => KEYBINDINGS[a].slice(0, 1).map(c => `<kbd>${keyLabel(c)}</kbd>`).join('') || '<kbd>—</kbd>';
    return `${k('forward')}${k('left')}${k('back')}${k('right')} swim &nbsp; ${k('rise')} rise &nbsp; ${k('dive')} dive &nbsp; ${k('sprint')} sprint<br>
      <kbd>${mouseShort('pass')}</kbd> pass &nbsp; <kbd>${mouseShort('shoot')}</kbd> hold: shoot &nbsp; <kbd>Wheel</kbd>${k('loftDown')}${k('loftUp')} shot height &nbsp; ${k('curlLeft')}${k('curlRight')} curl &nbsp; ${k('surface')} surface &nbsp; ${k('substitute')} sub &nbsp; ${k('pause')} pause &nbsp; ${k('callPass')} call for pass &nbsp; ${k('toggleView')} camera &nbsp; ${k('puckCam')} puck cam &nbsp; ${k('help')} hide`;
  }

  show(on) { this.root.classList.toggle('hidden', !on); }
  setMatchMode(isMatch) { this.score.classList.toggle('hidden', !isMatch); }
  /** Scoreboard underlines: your team blue, opponents orange. */
  setSideColors() {
    this.lastSides = true;
    this.score.querySelector('.team-w').style.borderBottomColor = sideColor(0);
    this.score.querySelector('.team-b').style.borderBottomColor = sideColor(1);
  }
  applySettings(s) {
    const third = s.cameraMode === 'third';
    this.root.classList.toggle('third', third); // moves the charge ring/readout below your swimmer
    this.mask.classList.toggle('hidden', !s.maskFrame || third);
    this.crosshair.classList.toggle('hidden', third);
    this.radar.classList.toggle('hidden', !s.radar);
    this.hint.innerHTML = this.hintHtml(); // key bindings may have changed
    if (this.lastSides) this.setSideColors();
  }
  toggleHint() { this.hint.classList.toggle('hidden'); }
  showHint(on) { this.hint.classList.toggle('hidden', !on); }

  message(title, body = '', type = '', duration = 3.5, small = '') {
    const m = el('div', `msg ${type}`, this.messages, `<b>${title}</b>${body}${small ? `<small>${small}</small>` : ''}`);
    setTimeout(() => m.remove(), duration * 1000);
    while (this.messages.children.length > 3) this.messages.firstChild.remove();
  }
  setBig(text, color = '#fff') { this.big.textContent = text; this.big.style.color = color; }
  clearMessages() { this.messages.innerHTML = ''; this.setBig(''); }

  setScore(s0, s1, clockText, halfText, stopped) {
    this.score.querySelector('.s0').textContent = s0;
    this.score.querySelector('.s1').textContent = s1;
    this.score.querySelector('.t').textContent = clockText;
    this.score.querySelector('.h').textContent = halfText;
    this.score.querySelector('.clock').classList.toggle('stopped', !!stopped);
  }

  setDrillPanel(title, rows) {
    if (!title) { this.drillPanel.classList.add('hidden'); return; }
    this.drillPanel.classList.remove('hidden');
    this.drillPanel.innerHTML = `<h4>${title}</h4>` + rows.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join('');
  }

  splashNow() {
    this.splash.classList.remove('on');
    void this.splash.offsetWidth;
    this.splash.classList.add('on');
  }

  /** Per-frame update from the human player state. */
  update(human, camera, puck, extra = {}) {
    // Bars.
    const b = Math.round(human.breath * 100), s = Math.round(human.stamina * 100);
    const [bb, sb] = this.bars.querySelectorAll('.bar');
    bb.firstElementChild.style.width = b + '%';
    sb.firstElementChild.style.width = s + '%';
    bb.classList.toggle('low', human.breath < BREATH.warningLevel && human.submerged);
    sb.classList.toggle('low', human.stamina < 0.2);
    this.bars.querySelector('.bv').textContent = human.infiniteBreath ? '∞' : b + '%';
    this.bars.querySelector('.sv').textContent = human.infiniteBreath ? '∞' : s + '%';

    this.callBadge.style.display = extra.calling ? 'block' : 'none';
    let state = '', cls = '';
    if (!human.active) { state = extra.benchText || 'ON THE BENCH'; cls = 'good'; }
    else if (human.forced) { state = 'OUT OF AIR - SURFACING'; cls = 'bad'; }
    else if (human.autoSurface) { state = 'SURFACING'; cls = 'warn'; }
    else if (!human.submerged) { state = extra.wantsSub ? 'SWIM TO YOUR SUB AREA' : 'AT SURFACE - BREATHING'; cls = extra.wantsSub ? 'warn' : 'good'; }
    else if (human.breath < BREATH.warningLevel) { state = 'LOW AIR - GO UP!'; cls = 'bad'; }
    else if (!human.nearFloor) { state = extra.wantsSub ? 'SWIM TO YOUR SUB AREA' : 'MID-WATER (STICK CAN\'T REACH)'; cls = 'warn'; }
    else if (extra.wantsSub) { state = 'SUB REQUESTED - SWIM TO YOUR SUB AREA'; cls = 'warn'; }
    this.stateEl.textContent = state;
    this.stateEl.className = 'hud-state ' + cls;

    // Low breath tunnel vision, darker when forced up.
    const tunnel = human.forced ? 0.85 : human.submerged && human.breath < BREATH.warningLevel ? (1 - human.breath / BREATH.warningLevel) * 0.6 : 0;
    this.vignette.style.opacity = tunnel.toFixed(2);

    // Charge ring.
    const c = human.charge;
    this.charge.style.opacity = c > 0 ? 1 : 0;
    this.chargeCircle.setAttribute('stroke-dashoffset', (163.4 * (1 - c)).toFixed(1));
    this.chargeCircle.setAttribute('stroke', c > 0.95 ? '#ff6b6b' : '#ffb000');
    this.possession.textContent = human.hasPuck ? (human.contesting ? 'CONTESTED!' : 'PUCK') : '';
    // Shot height gauge: while you have the puck, and briefly after you change it.
    const now = performance.now();
    if (human.loft !== this.lastLoft) {
      if (this.lastLoft !== null) this.loftShownUntil = now + 1500;
      this.lastLoft = human.loft;
      this.loftFill.style.height = Math.round(human.loft * 100) + '%';
      this.loftText.textContent = Math.round(human.loft * 100) + '%';
    }
    this.loftMeter.style.display = human.active && (human.hasPuck || now < this.loftShownUntil) ? 'flex' : 'none';
    const sp = extra.shotPreview;
    this.shotInfo.style.display = sp ? 'block' : 'none';
    if (sp) {
      const verdict = sp.goal ? '<b class="ok">ON TARGET</b>' : sp.overGoal ? '<b class="bad">OVER THE GOAL</b>' : '';
      this.shotInfo.innerHTML = `Air <b>${sp.airDist.toFixed(1)} m</b> &nbsp; Peak <b>${sp.peak >= 1 ? sp.peak.toFixed(2) + ' m' : Math.round(sp.peak * 100) + ' cm'}</b> &nbsp; Total <b>${sp.totalDist.toFixed(1)} m</b>${verdict ? '<br>' + verdict : ''}`;
    }
    this.possession.style.color = human.contesting ? '#ffe066' : '#7dffb0';

    this.updatePuckMarker(camera, puck, human);
    this.updateOwner(extra.sim, human);
    if (extra.target) this.placeMarker(this.target, camera, extra.target.pos, extra.target.label, false);
    else this.target.style.display = 'none';
    if (!this.radar.classList.contains('hidden')) this.drawRadar(extra.players || [human], human, puck, extra.attackDir);

    // Water line crossing: mask splash when surfacing / diving.
    const under = camera.position.y < POOL.depth;
    if (this.lastUnder !== null && under !== this.lastUnder) this.splashNow();
    this.lastUnder = under;
  }

  /** "PUCK: #3 Chloe (White)" / "FIGHT: You vs #2 Lena" line under the scoreboard. */
  updateOwner(sim, human) {
    const c = sim?.controller;
    const name = p => p === human ? 'YOU' : `${p.role ? p.role + ' ' : ''}#${p.number} ${p.name}`;
    let html = '', col = '#fff';
    if (c && sim.contest && sim.contestants) {
      const [a, b] = sim.contestants;
      html = `<b style="color:#ffe066">FIGHT</b> ${name(a)} <span style="color:${sideColor(a.team)}">●</span> vs <span style="color:${sideColor(b.team)}">●</span> ${name(b)}`;
      col = '#ffe066';
    } else if (c) {
      col = c === human ? '#7dffb0' : sideColor(c.team);
      html = `<b style="color:${col}">PUCK</b> ${name(c)}${c === human ? '' : ` <span style="color:${col}">(${TEAMS[c.team].name})</span>`}`;
    }
    if (this._ownerHtml !== html) { this.puckOwner.innerHTML = html; this._ownerHtml = html; }
    this.puckOwner.style.display = html ? 'block' : 'none';
    this.puckOwner.style.borderColor = col;
  }

  /** Screen marker for a world point: ring when on screen, arrow at the edge when off screen. */
  placeMarker(m, camera, pos, label, hideWhenClose) {
    const w = window.innerWidth, h = window.innerHeight;
    _v.copy(pos);
    const dist = _v.distanceTo(camera.position);
    _v.project(camera);
    const behind = _v.z > 1;
    let x = _v.x, y = _v.y;
    if (behind) { x = -x; y = -y; }
    const onScreen = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;
    const [arrow, ring, txt] = m.children;
    m.style.display = 'block';
    if (onScreen) {
      m.style.left = ((x + 1) / 2 * w) + 'px'; m.style.top = ((1 - y) / 2 * h) + 'px';
      arrow.style.display = 'none'; ring.style.display = 'block';
    } else {
      const ang = Math.atan2(y, x);
      m.style.left = ((Math.cos(ang) * 0.86 + 1) / 2 * w) + 'px';
      m.style.top = ((1 - Math.sin(ang) * 0.8) / 2 * h) + 'px';
      arrow.style.display = 'block'; ring.style.display = 'none';
      arrow.style.transform = `rotate(${(-ang + Math.PI / 2)}rad)`;
    }
    txt.textContent = `${label} ${dist.toFixed(0)} m`;
  }

  updatePuckMarker(camera, puck, human) {
    const w = window.innerWidth, h = window.innerHeight;
    _v.copy(puck.pos);
    const dist = _v.distanceTo(camera.position);
    _v.project(camera);
    const behind = _v.z > 1;
    let x = _v.x, y = _v.y;
    if (behind) { x = -x; y = -y; }
    const onScreen = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;
    const m = this.puckMarker;
    if (human.hasPuck && onScreen) { m.style.display = 'none'; return; }
    m.style.display = 'block';
    if (onScreen) {
      m.style.left = ((x + 1) / 2 * w) + 'px';
      m.style.top = ((1 - y) / 2 * h) + 'px';
      this.puckArrow.style.display = 'none';
      this.puckRing.style.display = 'block';
      const scale = Math.max(0.5, Math.min(1.2, 3 / dist));
      this.puckRing.style.transform = `scale(${scale})`;
    } else {
      // Clamp to an ellipse at the screen edge and point the arrow at the puck.
      const ang = Math.atan2(y, x);
      const ex = Math.cos(ang) * 0.86, ey = Math.sin(ang) * 0.8;
      m.style.left = ((ex + 1) / 2 * w) + 'px';
      m.style.top = ((1 - ey) / 2 * h) + 'px';
      this.puckArrow.style.display = 'block';
      this.puckRing.style.display = 'none';
      this.puckArrow.style.transform = `rotate(${(-ang + Math.PI / 2)}rad)`;
    }
    this.puckDist.textContent = dist.toFixed(1) + ' m';
  }

  drawRadar(players, human, puck, attackDir = 1) {
    const g = this.radarCtx, W = this.radar.width, H = this.radar.height;
    const pad = 6, sx = (W - pad * 2) / POOL.length, sz = (H - pad * 2) / POOL.width;
    // Rotate so the human's attacking goal is always up/right? Keep it simple: attack to the right.
    const X = x => pad + (x * attackDir + POOL.length / 2) * sx;
    const Z = z => pad + (z * attackDir + POOL.width / 2) * sz;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(40,140,170,0.35)'; g.fillRect(pad, pad, W - pad * 2, H - pad * 2);
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1;
    g.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
    g.beginPath(); g.moveTo(W / 2, pad); g.lineTo(W / 2, H - pad); g.stroke();
    // Goals.
    g.fillStyle = '#ffd24d';
    g.fillRect(pad - 3, H / 2 - 1.5 * sz, 3, 3 * sz);
    g.fillRect(W - pad, H / 2 - 1.5 * sz, 3, 3 * sz);
    for (const p of players) {
      if (!p.active) continue;
      const col = sideColor(p.team);
      g.fillStyle = col;
      const r = p.submerged ? 3.2 : 2.2;
      g.globalAlpha = p.submerged ? 1 : 0.55;
      if (p === human) {
        g.save(); g.translate(X(p.pos.x), Z(p.pos.z));
        g.rotate(Math.atan2(-Math.cos(p.yaw) * attackDir, -Math.sin(p.yaw) * attackDir));
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(6, 0); g.lineTo(-4, 4); g.lineTo(-4, -4); g.closePath(); g.fill();
        g.restore();
      } else {
        g.beginPath(); g.arc(X(p.pos.x), Z(p.pos.z), r, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = '#ff2e88';
    g.beginPath(); g.arc(X(puck.pos.x), Z(puck.pos.z), 3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.stroke();
  }
}
