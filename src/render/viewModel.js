// First-person arm, glove and stick, attached to the camera. When the stick can reach
// the floor, the blade is drawn at the exact world point the simulation uses for puck
// contact, so what you see is what the physics does.
import * as THREE from 'three';
import { TEAMS } from '../config/gameConfig.js';
import { forearmGeo, gloveGeo, stickGeo } from './anatomy.js';
import { SKIN_TONES } from '../config/teamSetup.js';

const _local = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Z_NEG = new THREE.Vector3(0, 0, -1);

export class ViewModel {
  constructor(camera, player) {
    this.camera = camera;
    this.player = player;
    this.group = new THREE.Group();
    camera.add(this.group);
    const team = TEAMS[player.team];
    const skin = new THREE.MeshStandardMaterial({ color: SKIN_TONES[player.appearance?.skin ?? 1] || SKIN_TONES[1], roughness: 0.6, fog: false }); // your profile's skin tone
    const glove = new THREE.MeshStandardMaterial({ color: 0x2c3e55, roughness: 0.85, fog: false });
    const stickMat = new THREE.MeshStandardMaterial({ color: team.stick, roughness: 0.35, fog: false });

    // Forearm (sculpted, same as the swimmer models), pivot at the elbow, reaching along -z.
    this.forearm = new THREE.Mesh(forearmGeo(-1), skin);
    this.forearm.scale.setScalar(1.05);
    this.group.add(this.forearm);

    // Gloved hand + stick, pivot at the grip.
    this.hand = new THREE.Group();
    this.group.add(this.hand);
    const gl = new THREE.Mesh(gloveGeo(-1), glove);
    gl.position.z = 0.03;
    this.hand.add(gl);
    this.stick = new THREE.Mesh(stickGeo(), stickMat);
    this.stick.position.set(0, -0.002, 0.0);
    if (player.hand < 0) this.stick.rotation.z = Math.PI; // hook on the other side for left-handers
    this.hand.add(this.stick);

    this.group.traverse(o => { if (o.isMesh) { o.renderOrder = 5; o.frustumCulled = false; } });
    this.idleTip = new THREE.Vector3(0.16 * player.hand, -0.24, -0.62);
    this.curTip = this.idleTip.clone();
    this.passAnim = 0;
    this.time = 0;
  }

  firePass() { this.passAnim = 0.28; }

  update(dt, comfort) {
    const p = this.player;
    this.group.visible = p.active;
    this.time += dt;
    // Desired blade tip in camera space.
    let target = this.idleTip;
    if (p.canPlay) {
      p.stickTip(_tip);
      _local.copy(_tip);
      this.camera.worldToLocal(_local);
      // Only use it when it's in a comfortable reach of the shoulder.
      if (_local.z < -0.25 && _local.length() < 1.1) target = _local;
    }
    this.curTip.lerp(target, Math.min(1, dt * 14));

    const tip = _tip.copy(this.curTip);
    // Charge: pull the stick back and across; pass: jab forward.
    if (p.charge > 0) tip.add(_dir.set(-0.08 * p.hand * p.charge, 0.05 * p.charge, 0.18 * p.charge));
    if (this.passAnim > 0) {
      this.passAnim -= dt;
      const k = Math.sin((this.passAnim / 0.28) * Math.PI);
      tip.z -= 0.12 * k;
    }
    if (!comfort) tip.y += Math.sin(this.time * 3.1) * 0.006;

    // Grip sits 0.28 m behind the blade tip, slightly outward.
    const shoulder = _dir.set(0.3 * p.hand, -0.42, 0.15);
    const stickDir = new THREE.Vector3().subVectors(tip, shoulder).normalize();
    const grip = tip.clone().addScaledVector(stickDir, -0.28);
    this.hand.position.copy(grip);
    _q.setFromUnitVectors(Z_NEG, stickDir);
    this.hand.quaternion.copy(_q);

    // Forearm from a point behind the grip towards the grip.
    const elbow = grip.clone().addScaledVector(stickDir, -0.3);
    elbow.y -= 0.05;
    this.forearm.position.copy(elbow);
    _q.setFromUnitVectors(Z_NEG, grip.clone().sub(elbow).normalize());
    this.forearm.quaternion.copy(_q);
  }
}
