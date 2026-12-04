// Small visual helpers: the puck mesh, bubbles, and the floor aim marker.
import * as THREE from 'three';
import { POOL, PUCK, sideColor } from '../config/gameConfig.js';

export class PuckView {
  constructor(scene) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xff2e88, roughness: 0.45, emissive: 0xff2e88, emissiveIntensity: 0.28 });
    const geo = new THREE.CylinderGeometry(PUCK.radius, PUCK.radius, PUCK.thickness, 28);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    // Thin darker rim (the rubber/plastic coating).
    const rim = new THREE.Mesh(new THREE.TorusGeometry(PUCK.radius - 0.002, 0.006, 6, 28), new THREE.MeshStandardMaterial({ color: 0xc2185b, roughness: 0.6 }));
    rim.rotation.x = Math.PI / 2;
    this.mesh.add(rim);
    scene.add(this.mesh);
    this.spin = 0;
    // Possession ring on the floor: team colour of the carrier, flashing yellow in a stick fight.
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.17, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false, depthWrite: false }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.renderOrder = 3;
    scene.add(this.halo);
    this.t = 0;
  }
  update(puck, dt, controller = null, contest = false) {
    this.t += dt;
    this.halo.visible = !!controller;
    if (controller) {
      this.halo.position.set(puck.pos.x, 0.008, puck.pos.z);
      if (contest) {
        this.halo.material.color.setHex(0xffe066);
        this.halo.material.opacity = 0.5 + 0.5 * Math.abs(Math.sin(this.t * 10));
        this.halo.scale.setScalar(1.25);
      } else {
        this.halo.material.color.set(controller.isHuman ? '#7dffb0' : sideColor(controller.team));
        this.halo.material.opacity = 0.9;
        this.halo.scale.setScalar(1);
      }
    }
    this.mesh.position.copy(puck.pos);
    const hs = Math.hypot(puck.vel.x, puck.vel.z);
    this.spin += hs * dt * 8;
    this.mesh.rotation.y = this.spin;
    // Tumble slightly while flying.
    this.mesh.rotation.x = puck.onFloor ? 0 : Math.sin(this.spin) * 0.3;
  }
}

export class Bubbles {
  constructor(scene, max = 400) {
    this.max = max;
    const geo = new THREE.SphereGeometry(1, 8, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.35, depthWrite: false, roughness: 0.1, metalness: 0.5, emissive: 0x2a6d80, emissiveIntensity: 0.4 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.list = [];
    this.m = new THREE.Matrix4();
    scene.add(this.mesh);
    this.density = 1;
  }
  emit(pos, count = 4, spread = 0.08, size = 0.012) {
    count = Math.round(count * this.density);
    for (let i = 0; i < count && this.list.length < this.max; i++) {
      this.list.push({
        p: new THREE.Vector3(pos.x + (Math.random() - 0.5) * spread, pos.y + (Math.random() - 0.5) * spread, pos.z + (Math.random() - 0.5) * spread),
        r: size * (0.5 + Math.random()),
        v: 0.4 + Math.random() * 0.5,
        ph: Math.random() * 6,
      });
    }
  }
  update(dt) {
    const surf = POOL.depth - 0.01;
    this.list = this.list.filter(b => b.p.y < surf);
    for (const b of this.list) {
      b.ph += dt * 6;
      b.p.y += b.v * dt;
      b.p.x += Math.sin(b.ph) * 0.05 * dt;
      b.p.z += Math.cos(b.ph * 0.8) * 0.05 * dt;
    }
    for (let i = 0; i < this.max; i++) {
      const b = this.list[i];
      if (b) this.m.makeScale(b.r, b.r * 0.8, b.r).setPosition(b.p);
      else this.m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Dotted shot arc (like a slingshot preview), landing ring and stop ring. */
export class TrajectoryView {
  constructor(scene, max = 90) {
    this.max = max;
    const geo = new THREE.SphereGeometry(1, 8, 6);
    this.dots = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }), max); // always on top, like a slingshot guide
    this.dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 6;
    scene.add(this.dots);
    const ring = (inner, outer) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 6; scene.add(m); return m;
    };
    this.landRing = ring(0.1, 0.15);
    this.stopRing = ring(0.16, 0.22);
    // Peak marker: thin vertical line from the floor to the top of the arc.
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]);
    this.peakLine = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.03, gapSize: 0.03, transparent: true, opacity: 0.7, fog: false }));
    this.peakLine.renderOrder = 6;
    scene.add(this.peakLine);
    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    this.hide();
  }
  objects() { return [this.dots, this.landRing, this.stopRing, this.peakLine]; }
  show(path, camPos = null) {
    const colour = path.goal ? 0x7dffb0 : path.overGoal ? 0xff6b6b : 0xffe066;
    const pts = path.points;
    const n = Math.min(this.max, pts.length);
    for (let i = 0; i < this.max; i++) {
      if (i < n) {
        const k = i / Math.max(1, n - 1);
        let r = (pts[i].air ? 0.028 : 0.018) * (1 - 0.45 * k);   // dots shrink along the path
        if (camPos) r = Math.max(r, pts[i].pos.distanceTo(camPos) * (pts[i].air ? 0.006 : 0.0042) * (1 - 0.4 * k)); // stay visible far away
        this.m.makeScale(r, r, r).setPosition(pts[i].pos);
        this.c.setHex(colour).multiplyScalar(pts[i].air ? 1 : 0.75);
        this.dots.setColorAt(i, this.c);
      } else this.m.makeScale(0, 0, 0);
      this.dots.setMatrixAt(i, this.m);
    }
    this.dots.instanceMatrix.needsUpdate = true;
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
    this.dots.visible = true;
    this.landRing.visible = !!path.landing;
    if (path.landing) { this.landRing.position.set(path.landing.x, 0.012, path.landing.z); this.landRing.material.color.setHex(colour); }
    this.stopRing.visible = true;
    this.stopRing.position.set(path.stop.x, 0.013, path.stop.z);
    this.stopRing.material.color.setHex(colour);
    // Peak line under the highest dot.
    let top = pts[0];
    for (const p of pts) if (p.pos.y > top.pos.y) top = p;
    this.peakLine.visible = path.peak > 0.03;
    this.peakLine.position.set(top.pos.x, 0.01, top.pos.z);
    this.peakLine.scale.set(1, Math.max(0.01, top.pos.y - 0.01), 1);
    this.peakLine.computeLineDistances();
    this.peakLine.material.color.setHex(colour);
  }
  hide() { this.dots.visible = this.landRing.visible = this.stopRing.visible = this.peakLine.visible = false; }
}

/** Ring on the pool floor showing where a pass is aimed. */
export class AimMarker {
  constructor(scene) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.8, depthWrite: false, fog: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), mat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 4;
    scene.add(this.ring);
    // Dashed guide line from puck to the aim point.
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0x7dffb0, dashSize: 0.2, gapSize: 0.15, transparent: true, opacity: 0.6, fog: false }));
    this.line.renderOrder = 4;
    scene.add(this.line);
    this.hide();
  }
  show(from, to, quality) {
    this.ring.visible = this.line.visible = true;
    this.ring.position.set(to.x, 0.01, to.z);
    // Colour: green = likely accurate, yellow/red = long or tired.
    const c = quality > 0.66 ? 0x7dffb0 : quality > 0.33 ? 0xffe066 : 0xff6b6b;
    this.ring.material.color.setHex(c);
    this.line.material.color.setHex(c);
    const pos = this.line.geometry.attributes.position;
    pos.setXYZ(0, from.x, 0.02, from.z);
    pos.setXYZ(1, to.x, 0.02, to.z);
    pos.needsUpdate = true;
    this.line.computeLineDistances();
  }
  hide() { this.ring.visible = this.line.visible = false; }
}
