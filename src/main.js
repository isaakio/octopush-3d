// Entry point: renderer, camera, game state machine (menu / playing / paused / results).
import * as THREE from 'three';
import { loadSettings, saveSettings } from './config/settings.js';
import { loadSetup, saveSetup } from './config/teamSetup.js';
import { POOL, STAMINA, CAMERA, CURL, setPalette } from './config/gameConfig.js';
import { World } from './render/world.js';
import { SessionView } from './render/sessionView.js';
import { Input } from './input/input.js';
import { HumanController } from './input/humanController.js';
import { HUD } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { MatchMode } from './modes/matchMode.js';
import { TrainingMode } from './modes/trainingMode.js';
import { AudioEngine } from './audio/audioEngine.js';

const FIXED_DT = 1 / 60;

class Game {
  constructor() {
    this.settings = loadSettings();
    this.setup = loadSetup();   // your player profile + both team rosters (Teams screen)
    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.03, 150);
    this.scene.add(this.camera);
    this.world = new World(this.scene, this.renderer);
    // Sound: browsers only allow audio after a click/key press, so start it on the first one.
    this.audio = new AudioEngine(this.settings);
    const unlock = () => this.audio.init();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    const root = document.getElementById('overlay-root');
    this.input = new Input(this.canvas);
    this.input.onPause = () => this.pause();
    this.hud = new HUD(root);
    this.menus = new Menus(root, this);

    this.state = 'menu';
    this.mode = null;
    this.view = null;
    this.humanCtrl = null;
    this.menuTime = 0;
    this.bobTime = 0;
    this.accumulator = 0;
    this.appliedQuality = null;

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', e => {
      if (e.code === 'Escape' && this.state === 'paused' && this.menus.current === 'pause') this.resume();
    });
    this.resize();
    this.applySettings();
    this.menus.show('main');

    this.debug = new URLSearchParams(location.search).has('debug');
    if (this.debug) {
      this.fpsEl = Object.assign(document.createElement('div'), { style: 'position:fixed;left:8px;top:8px;font:12px monospace;color:#0f0;z-index:9' });
      document.body.appendChild(this.fpsEl);
    }
    this.frames = 0; this.fpsTime = 0;
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
    window.__game = this; // handy for debugging from the console
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  saveSetup() { saveSetup(this.setup); }

  applySettings() {
    const s = this.settings;
    saveSettings(s);
    STAMINA.recoveryMultiplier = s.staminaRecovery;
    setPalette(s.colorPalette);
    this.renderer.toneMappingExposure = 1.05 * s.brightness;
    // Accessibility: sizes and display modes are CSS variables / classes on the page.
    const root = document.documentElement;
    root.style.setProperty('--ui-scale', s.uiScale);
    root.style.setProperty('--hud-scale', s.hudScale);
    root.style.setProperty('--xh-scale', s.crosshairScale);
    root.style.setProperty('--marker-scale', s.markerScale);
    root.classList.toggle('high-contrast', !!s.highContrast);
    root.classList.toggle('reduce-flashing', !!s.reduceFlashing);
    this.input.rebuild();
    this.applyBreathRules();
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.world.setEnvironment({ venue: s.venue, time: s.timeOfDay, weather: s.weather });
    this.audio?.setRain?.(this.world.env.rain);
    if (this.appliedQuality !== s.graphics) {
      this.world.setQuality(s.graphics);
      this.appliedQuality = s.graphics;
      this.resize();
    }
    this.hud.applySettings(s);
    this.view?.applySettings(s);
    this.audio?.applyVolumes();
  }

  /** Unlimited breath & stamina: off / you only / everyone (training's own switch still applies). */
  applyBreathRules() {
    if (!this.mode) return;
    const s = this.settings;
    for (const p of this.mode.sim.players) {
      const trainingOff = this.mode.kind === 'training' && p.isHuman && !s.trainingBreath;
      p.infiniteBreath = trainingOff || s.unlimitedBreath === 'all' || (p.isHuman && s.unlimitedBreath === 'you');
      if (p.infiniteBreath) p.forced = false;
    }
  }

  // ---- session lifecycle ------------------------------------------------------
  startMatch() {
    this.teardown();
    this.lastStart = () => this.startMatch();
    this.beginSession(new MatchMode(this, this.settings));
  }

  startTraining(drillId) {
    this.teardown();
    this.lastStart = () => this.startTraining(drillId);
    this.beginSession(new TrainingMode(this, drillId, this.settings));
  }

  beginSession(mode) {
    this.mode = mode;
    this.view = new SessionView(this, mode.sim, mode.human);
    this.humanCtrl = new HumanController(mode.human, this.input, this.settings);
    this.hud.clearMessages();
    this.hud.show(true);
    this.hud.setMatchMode(mode.kind === 'match');
    this.hud.setSideColors();
    this.hud.showHint(this.settings.controlsHint);
    this.menus.hide();
    this.accumulator = 0;
    this.state = 'playing';
    this.input.enabled = true;
    this.input.clearOneShots();
    this.input.lock();
    this.audio.setCrowd(mode.kind === 'match');
    this.audio.setMusicMood(mode.kind === 'match' ? 'match' : 'training');
    this.audio.setPaused(false);
    this.applyBreathRules();
    mode.start();
  }

  teardown() {
    this.view?.dispose();
    this.mode?.dispose?.();
    this.view = null; this.mode = null; this.humanCtrl = null;
    this.hud.setDrillPanel(null);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.audio.setPaused(true);
    this.input.enabled = false;
    this.input.unlock();
    this.menus.show('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.menus.hide();
    this.state = 'playing';
    this.audio.setPaused(false);
    this.input.enabled = true;
    this.input.clearOneShots();
    this.input.lock();
  }

  quitToMenu() {
    this.teardown();
    this.hud.show(false);
    this.audio.setCrowd(false);
    this.audio.setMusicMood('menu');
    this.audio.setPaused(false);
    this.state = 'menu';
    this.input.enabled = false;
    this.input.unlock();
    this.menus.show('main');
  }

  endDrill() { this.mode?.finish?.(); }
  retry() { this.lastStart?.(); }

  /** Called by modes when a session ends (match full time or drill complete). */
  showResults(screen, data) {
    this.state = 'results';
    this.audio.setMusicMood('menu');
    this.input.enabled = false;
    this.input.unlock();
    this.menus.show(screen, data);
  }

  // ---- main loop --------------------------------------------------------------
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.fpsCounter(dt);
    this.tick(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Debug/testing helper: run the game loop for `seconds` without rendering. */
  advance(seconds, dt = 1 / 60) {
    for (let t = 0; t < seconds; t += dt) this.tick(dt);
    this.renderer.render(this.scene, this.camera);
  }

  tick(dt) {
    if (this.state === 'playing' && this.mode) {
      this.humanCtrl.update();
      if (this.mode.human.loft !== this.lastLoft) { if (this.lastLoft != null) this.audio.uiHover(); this.lastLoft = this.mode.human.loft; }
      if (this.input.consumePressed('help')) this.hud.toggleHint();
      if (this.input.consumePressed('substitute')) this.mode.requestSub?.();
      if (this.input.consumePressed('callPass')) this.mode.callForPass?.();
      if (this.input.consumePressed('mute')) {
        this.settings.muted = !this.settings.muted;
        this.applySettings();
        this.hud.message(this.settings.muted ? 'Sound off' : 'Sound on', '', '', 1);
      }
      if (this.input.consumePressed('toggleView')) {
        this.settings.cameraMode = this.settings.cameraMode === 'third' ? 'first' : 'third';
        this.applySettings();
        this.hud.message(this.settings.cameraMode === 'third' ? 'Third person' : 'First person', '', '', 1.2);
      }
      if (this.input.consumePressed('puckCam')) {
        this.settings.puckCam = !this.settings.puckCam;
        if (this.settings.puckCam) this.settings.cameraMode = 'third'; // puck cam is a third-person camera
        this.applySettings();
        this.hud.message(this.settings.puckCam ? 'Puck cam ON' : 'Puck cam OFF', this.settings.puckCam ? 'Camera stays locked on the puck' : 'Camera faces where you swim', '', 1.5);
      }
      this.accumulator += dt * this.settings.gameSpeed; // < 1 = slow motion (accessibility)
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 4) {
        const events = this.mode.step(FIXED_DT);
        this.view.onEvents(events);
        this.audio.onEvents(events, this.mode.sim, this.mode.human);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps === 4) this.accumulator = 0;
      this.mode.update?.(dt);
    }

    if (this.mode && this.state !== 'menu') {
      if (this.state === 'playing') this.view.update(dt, this.humanCtrl);
      this.updateCamera(dt);
      this.hud.update(this.mode.human, this.camera, this.mode.sim.puck, { ...(this.mode.hudExtra?.() || {}), shotPreview: this.view.shotPreview });
      this.mode.updateHud?.(this.hud);
      this.hud.clickToPlay.classList.toggle('hidden', this.state !== 'playing' || this.input.locked);
      this.audio.update(dt, { camera: this.camera, human: this.mode.human, sim: this.mode.sim, playing: this.state === 'playing' });
    } else {
      this.menuCamera(dt);
      this.audio.update(dt, { camera: this.camera, playing: false });
    }
    this.world.update(dt, this.camera.position.y, this.camera.position);
  }

  updateCamera(dt) {
    const h = this.mode.human;
    const cam = this.camera;
    const bench = this.mode.benchCamera?.();
    let roll = 0;
    if (!bench && this.settings.cameraMode === 'third') { this.thirdPersonCamera(dt, h); return; }
    this.tp = null; // re-snap next time third person starts
    if (bench) {
      cam.position.copy(bench);
    } else {
      cam.position.copy(h.pos);
      if (!this.settings.motionComfort && this.state === 'playing') {
        // Gentle kick rhythm underwater, wave bob at the surface.
        const speed = h.vel.length();
        this.bobTime += dt * (2.2 + speed * 3);
        if (h.submerged) {
          cam.position.y += Math.sin(this.bobTime * 2) * 0.012 * Math.min(1, speed);
          roll = Math.sin(this.bobTime) * 0.012 * Math.min(1, speed + 0.3);
        } else {
          cam.position.y += Math.sin(performance.now() * 0.0014) * 0.02;
          roll = Math.sin(performance.now() * 0.0009) * 0.015;
        }
      }
    }
    // Feel the curl: the view leans into the turn a little.
    if (h.curl && !this.settings.motionComfort) roll += Math.sin(Math.min(1, h.curl.t / CURL.duration) * Math.PI) * 0.12 * h.curl.dir;
    cam.rotation.set(h.pitch, h.yaw, roll, 'YXZ');
  }

  /** Rocket League-style camera: follow cam (behind you, facing where you swim) or puck cam. */
  thirdPersonCamera(dt, h) {
    const cam = this.camera, s = this.settings, puck = this.mode.sim.puck.pos;
    const dist = s.cameraDistance;
    const desired = new THREE.Vector3(), look = new THREE.Vector3();
    const fwd = h.forward(new THREE.Vector3());
    // Measure from the hips: the body and fins trail ~1.8 m behind the head.
    const anchor = h.pos.clone().addScaledVector(h.bodyForward(new THREE.Vector3()), -CAMERA.bodyOffset);
    const toPlayer = new THREE.Vector3(h.pos.x - puck.x, 0, h.pos.z - puck.z);
    if (s.puckCam && toPlayer.length() > CAMERA.puckCamMinDist) {
      // Behind you on the line from the puck, looking at the puck.
      toPlayer.normalize();
      desired.copy(anchor).addScaledVector(toPlayer, dist);
      desired.y += CAMERA.height + 0.25;
      look.copy(puck); look.y += 0.1;
    } else {
      // Behind you along your heading (dives tilt the camera up behind you).
      desired.copy(anchor).addScaledVector(fwd, -dist);
      desired.y += CAMERA.height;
      look.copy(h.pos).addScaledVector(fwd, CAMERA.lookAhead);
    }
    // Charging a shot: lift the camera and look down the arc so the trajectory reads clearly.
    const charging = h.hasPuck && h.charge > 0.02 ? Math.min(1, h.charge * 2) : 0;
    if (charging) {
      desired.y += 0.9 * charging;
      look.lerp(puck.clone().addScaledVector(h.flatForward(new THREE.Vector3()), 2), 0.6 * charging);
    }
    // Stay inside the pool: not through walls/floor, not out of the water while you're under.
    const pad = CAMERA.wallPadding;
    desired.x = Math.max(-POOL.length / 2 + pad, Math.min(POOL.length / 2 - pad, desired.x));
    desired.z = Math.max(-POOL.width / 2 + pad, Math.min(POOL.width / 2 - pad, desired.z));
    desired.y = Math.max(0.15, Math.min(h.submerged ? POOL.depth - 0.08 : POOL.depth + 1.2, desired.y));
    const k = 1 - Math.exp(-dt * (s.motionComfort ? CAMERA.comfortSmoothing : CAMERA.smoothing));
    if (!this.tp) this.tp = { pos: desired.clone(), look: look.clone() };
    this.tp.pos.lerp(desired, k);
    this.tp.look.lerp(look, k);
    cam.position.copy(this.tp.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.tp.look);
  }

  menuCamera(dt) {
    this.menuTime += dt * 0.06;
    const r = 9;
    this.camera.position.set(Math.cos(this.menuTime) * r, 1.3, Math.sin(this.menuTime) * r * 0.55);
    this.camera.lookAt(0, 0.3, 0);
  }

  fpsCounter(dt) {
    if (!this.debug) return;
    this.frames++; this.fpsTime += dt;
    if (this.fpsTime > 0.5) {
      this.fpsEl.textContent = `${Math.round(this.frames / this.fpsTime)} fps  ${this.renderer.info.render.calls} calls  ${this.renderer.info.render.triangles} tris`;
      this.frames = 0; this.fpsTime = 0;
    }
  }
}

new Game();
export { POOL };
