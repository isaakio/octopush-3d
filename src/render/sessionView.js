// Keeps the 3D scene in sync with a Simulation: swimmer models, puck, bubbles,
// aim marker and the first-person arm/stick.
import * as THREE from 'three';
import { POOL, sideColor } from '../config/gameConfig.js';
import { SwimmerModel } from './playerModel.js';
import { PuckView, Bubbles, AimMarker, TrajectoryView } from './effects.js';
import { predictPath } from '../sim/puck.js';
import { ViewModel } from './viewModel.js';

export class SessionView {
  constructor(game, sim, human) {
    this.game = game;
    this.sim = sim;
    this.human = human;
    this.scene = game.scene;
    this.objects = [];
    this.models = new Map();
    const s = game.settings;
    for (const p of sim.players) {
      const m = new SwimmerModel(p, { outlines: s.outlines });
      this.models.set(p, m);
      this.add(m.root);
      this.add(m.tag);
    }
    this.puck = new PuckView(this.scene); this.objects.push(this.puck.mesh, this.puck.halo);
    this.bubbles = new Bubbles(this.scene); this.objects.push(this.bubbles.mesh);
    this.aim = new AimMarker(this.scene); this.objects.push(this.aim.ring, this.aim.line);
    this.traj = new TrajectoryView(this.scene); this.objects.push(...this.traj.objects());
    this.shotPreview = null;
    this.viewModel = new ViewModel(game.camera, human);
    this.applySettings(s);
    this.prevSub = new Map();
  }

  add(o) { this.scene.add(o); this.objects.push(o); }

  applySettings(s) {
    for (const m of this.models.values()) {
      m.setOutlines(s.outlines);
      if (this.palette !== s.colorPalette) { m.hullMat.color.set(sideColor(m.player.team)); m.tagKey = ''; } // recolour tags/outlines
    }
    this.palette = s.colorPalette;
    this.shotPreviewOn = s.shotPreview;
    this.bubbles.density = s.graphics === 'high' ? 1 : 0.4;
    this.showTags = s.nameTags;
    this.tagSize = s.tagSize;
    if (this.viewModel) {
      this.viewModel.player.hand = s.handedness === 'left' ? -1 : 1;
      this.viewModel.idleTip.x = Math.abs(this.viewModel.idleTip.x) * this.viewModel.player.hand;
    }
  }

  onEvents(events) {
    for (const e of events) {
      if (e.type === 'shot' || e.type === 'pass') {
        this.models.get(e.player)?.playShot();
        if (e.player === this.human) this.viewModel.firePass();
        this.bubbles.emit(this.sim.puck.pos, 5, 0.1, 0.008);
      }
      if (e.type === 'wall' && e.speed > 1) this.bubbles.emit(e.pos, 3, 0.06, 0.008);
      if (e.type === 'contact' && e.closing > 0.3) {
        this.models.get(e.a)?.jolt(e.closing);
        this.models.get(e.b)?.jolt(e.closing);
      }
    }
  }

  update(dt, humanCtrl) {
    const cam = this.game.camera;
    const third = this.game.settings.cameraMode === 'third';
    for (const [p, m] of this.models) {
      if (p === this.human) {
        // Your own body: only drawn in third person (and not while you stand on the deck).
        m.update(dt, null);
        m.root.visible = third && p.active;
        m.tag.visible = false;
        continue;
      }
      m.update(dt, p.active ? null : this.game.mode?.benchSeat?.(p));
      const sim = this.sim;
      const badge = sim.controller === p ? (sim.contest ? 'FIGHT' : 'PUCK') : sim.contestants?.includes(p) ? 'FIGHT' : '';
      m.setLabel(p.role || '', badge);
      const d = p.pos.distanceTo(cam.position);
      // Tags: constant screen size (Settings > Name tag size), hidden when very close, fade far away.
      m.tag.visible = this.showTags && p.active && d < 24 && d > 1.4;
      if (m.tag.visible) {
        m.tag.material.opacity = Math.min(1, (24 - d) / 6, (d - 1.4) / 1.2) * (p.submerged || badge ? 1 : 0.8);
        const s = 0.085 * this.tagSize * (badge ? 1.15 : 1);
        m.tag.scale.set(s * 3, s, 1);
      }
      // Outlines matter at a distance; up close they'd just be clutter.
      m.hullMat.opacity = Math.max(0.12, Math.min(0.8, (d - 1.5) / 5));
      this.emitBubbles(p, dt);
    }
    if (this.human.active) this.emitBubbles(this.human, dt, true);
    this.puck.update(this.sim.puck, dt, this.sim.controller, this.sim.contest);
    this.bubbles.update(dt);
    this.viewModel.update(dt, this.game.settings.motionComfort);
    this.viewModel.group.visible = !third && this.human.active;

    // Charging a shot: dotted arc of where it will go (distance, height, goal / over the goal).
    const h = this.human;
    if (this.shotPreviewOn && h.hasPuck && h.charge > 0.02 && h.active) {
      const start = this.sim.puck.pos.clone(); start.y += 0.005;
      const vel = h.shotVelocity(h.flatForward(new THREE.Vector3()), h.charge);
      this.shotPreview = predictPath(start, vel);
      this.traj.show(this.shotPreview, this.game.camera.position);
    } else { this.shotPreview = null; this.traj.hide(); }

    // Pass aim marker only while you have the puck (hidden while charging a shot).
    if (humanCtrl && h.hasPuck && !this.shotPreview) this.aim.show(this.sim.puck.pos, humanCtrl.aimPoint, humanCtrl.aimQuality);
    else this.aim.hide();
  }

  emitBubbles(p, dt, isHuman = false) {
    if (!p.active) return;
    const wasSub = this.prevSub.get(p);
    this.prevSub.set(p, p.submerged);
    // Duck-dive: air trapped around the body escapes.
    if (wasSub === false && p.submerged) {
      const at = isHuman ? p.pos.clone().add(p.forward(new THREE.Vector3()).multiplyScalar(0.9)) : p.pos;
      this.bubbles.emit(at, isHuman ? 14 : 8, 0.6, isHuman ? 0.009 : 0.015);
    }
    // Clearing the snorkel on the way up (displacement method: blowing out before the surface).
    if (p.submerged && p.vel.y > 0.4 && p.pos.y > POOL.depth - 0.9 && Math.random() < dt * 25) {
      const at = p.pos.clone(); at.y += 0.2;
      if (isHuman) at.add(p.forward(new THREE.Vector3()).multiplyScalar(0.4));
      this.bubbles.emit(at, 2, 0.08, 0.012);
    }
    // Fin wash when curling hard or sprinting.
    if (p.curl && p.submerged && Math.random() < dt * 18) {
      this.bubbles.emit(p.hipPos(new THREE.Vector3()).addScaledVector(p.bodyForward(new THREE.Vector3()), -0.8), 3, 0.3, 0.01);
    }
    if (!isHuman && p.submerged && p.sprinting && Math.random() < dt * 6) {
      this.bubbles.emit(p.hipPos(new THREE.Vector3()).addScaledVector(p.flatForward(new THREE.Vector3()), -0.9), 2, 0.2, 0.01);
    }
  }

  dispose() {
    for (const o of this.objects) this.scene.remove(o);
    this.game.camera.remove(this.viewModel.group);
  }
}
