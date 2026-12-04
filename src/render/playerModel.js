// Swimmer model built from sculpted, lofted body parts (see anatomy.js): shaped torso and
// limbs, a head with a face under a water-polo cap, dual-lens mask, snorkel, gloves, stick, fins.
// Model origin = eyes; the body trails behind along +z (forward is -z).
import * as THREE from 'three';
import { TEAMS, CURL, sideColor } from '../config/gameConfig.js';
import { labelTexture } from './textures.js';
import { SKIN_TONES, FIN_COLOURS, SNORKEL_COLOURS } from '../config/teamSetup.js';
import {
  torsoGeo, pelvisGeo, neckGeo, upperArmGeo, forearmGeo, thighGeo, calfGeo, headGeo, capGeo,
  maskGeos, gloveGeo, stickGeo, finGeos, snorkelGeo, vestTexture, capHardwareGeo, maskAndStrapGeo,
} from './anatomy.js';

const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Damped spring step: pulls s[key] towards target with velocity s[key + 'V']. */
function spring(s, key, target, k, c, dt) {
  const v = key + 'V';
  s[v] += (k * (target - s[key]) - c * s[v]) * dt;
  s[key] += s[v] * dt;
}

/** Looks for players without a profile (tests, old code paths): varied by id. */
const defaultLook = p => ({ gender: 'm', skin: (p.id * 7) % SKIN_TONES.length, fins: p.id % 5, snorkel: p.id % 2 });

export class SwimmerModel {
  constructor(player, { outlines = true } = {}) {
    this.player = player;
    const team = TEAMS[player.team];
    const dark = player.team === 1;
    this.root = new THREE.Group();
    this.hulls = [];
    this.hullMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(sideColor(player.team)), side: THREE.BackSide, fog: false, transparent: true, opacity: 0.85 });

    const look = player.appearance || defaultLook(player);
    const female = look.gender === 'f';
    const skin = new THREE.MeshStandardMaterial({ color: SKIN_TONES[look.skin] || SKIN_TONES[1], roughness: 0.6, metalness: 0 });
    const vest = new THREE.MeshStandardMaterial({ map: vestTexture(team.suit, player.number, dark), roughness: 0.75 });
    const trunks = new THREE.MeshStandardMaterial({ color: dark ? 0x101216 : 0x1e3a66, roughness: 0.6 });
    const cap = new THREE.MeshStandardMaterial({ color: team.cap, roughness: 0.55 });
    const capAccent = new THREE.MeshStandardMaterial({ color: dark ? 0x2a2a2a : 0xdadada, roughness: 0.4 });
    const glove = new THREE.MeshStandardMaterial({ color: dark ? 0xc9ccd0 : 0x2c3e55, roughness: 0.85 });
    const stick = new THREE.MeshStandardMaterial({ color: team.stick, roughness: 0.35 });
    const finRubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 });
    const finBlade = new THREE.MeshStandardMaterial({ color: FIN_COLOURS[look.fins] || FIN_COLOURS[0], roughness: 0.35, side: THREE.DoubleSide });
    const silicone = new THREE.MeshStandardMaterial({ color: 0x121416, roughness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b2230, roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.85 });
    const snorkMat = new THREE.MeshStandardMaterial({ color: SNORKEL_COLOURS[look.snorkel] || SNORKEL_COLOURS[0], roughness: 0.45 });

    const add = (parent, geo, mat, pos, rot, hull = true) => {
      const m = new THREE.Mesh(geo, mat);
      if (pos) m.position.copy(pos);
      if (rot) m.rotation.copy(rot);
      m.castShadow = true;
      parent.add(m);
      if (hull && outlines !== null) {
        const h = new THREE.Mesh(geo, this.hullMat);
        h.scale.setScalar(1.06);
        m.add(h);
        this.hulls.push(h);
      }
      return m;
    };
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const E = (x, y, z) => new THREE.Euler(x, y, z);

    // ---- Head: face under a cap with ear guards, dual-lens mask with strap, snorkel ----
    const head = new THREE.Group();
    head.position.set(0, -0.045, 0.07);
    this.root.add(head);
    add(head, headGeo(), skin);
    add(head, capGeo(), cap, V(0, 0.004, 0.004), null, false);
    add(head, capHardwareGeo(), capAccent, null, null, false);   // ear guards + chin strap
    add(head, maskAndStrapGeo(), silicone, null, null, false);   // mask frame + strap
    add(head, maskGeos().glass, glass, V(0, 0.04 + 0.001, -0.094), E(-0.08, 0, 0), false);
    add(head, snorkelGeo(), snorkMat, null, null, false); // on the left, clipped to the strap

    // ---- Neck, torso (rash vest with number on the back), hips in trunks ----
    add(this.root, neckGeo(), skin, V(0, -0.088, 0.02));
    add(this.root, torsoGeo(look.gender), vest, V(0, -0.1, 0));
    this.pelvis = new THREE.Group();
    this.pelvis.position.set(0, -0.1, 0.55);
    this.root.add(this.pelvis);
    add(this.pelvis, pelvisGeo(look.gender), trunks);

    // ---- Arms. Stick arm reaches forward; free arm lies back along the body ----
    const hand = player.hand;
    this.stickShoulder = new THREE.Group();
    const sw = female ? 0.165 : 0.18; // shoulder width
    this.stickShoulder.position.set(hand * sw, -0.088, 0.22);
    this.root.add(this.stickShoulder);
    add(this.stickShoulder, upperArmGeo(-1), skin);
    this.stickElbow = new THREE.Group();
    this.stickElbow.position.set(0, 0, -0.3);
    this.stickShoulder.add(this.stickElbow);
    add(this.stickElbow, forearmGeo(-1), skin);
    const wrist = new THREE.Group();
    wrist.position.set(0, 0, -0.27);
    this.stickElbow.add(wrist);
    add(wrist, gloveGeo(-1), glove);
    add(wrist, stickGeo(), stick, V(0, -0.002, -0.02));

    this.freeShoulder = new THREE.Group();
    this.freeShoulder.position.set(-hand * sw, -0.088, 0.22);
    this.root.add(this.freeShoulder);
    add(this.freeShoulder, upperArmGeo(1), skin);
    const fe = new THREE.Group(); fe.position.set(0, 0, 0.3); this.freeShoulder.add(fe);
    add(fe, forearmGeo(1), skin);
    const fw = new THREE.Group(); fw.position.set(0, 0, 0.27); fe.add(fw);
    add(fw, gloveGeo(1), glove);
    this.freeElbow = fe;

    // ---- Legs with fins (foot pocket + blade with rails) ----
    this.legs = [];
    const fin = finGeos();
    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(s * (female ? 0.092 : 0.085), -0.005, 0.2);
      this.pelvis.add(hip);
      add(hip, thighGeo(), skin);
      const knee = new THREE.Group(); knee.position.set(0, 0, 0.44); hip.add(knee);
      add(knee, calfGeo(), skin);
      const ankle = new THREE.Group(); ankle.position.set(0, 0, 0.42); knee.add(ankle);
      add(ankle, fin.pocket, finRubber);
      add(ankle, fin.blade, finBlade, null, null, false);
      this.legs.push({ hip, knee, ankle, side: s });
    }

    // Name tag: sprite with constant on-screen size (sizeAttenuation off), visible through water.
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('', '', sideColor(player.team)), depthTest: false, fog: false, transparent: true, sizeAttenuation: false }));
    this.tag.renderOrder = 10;
    this.tagKey = '';
    this.head = head;

    this.phase = Math.random() * 10;
    this.bodyPitch = 0;
    this.shotAnim = 0;
    this.time = Math.random() * 10;
    // Animation state: springs give the body inertia so it banks, overshoots and settles.
    this.s = { pitch: 0, pitchV: 0, roll: 0, rollV: 0, yaw: player.bodyYaw, prevYaw: player.bodyYaw, angVel: 0,
      amp: 0.3, dolphin: 0, arm: -0.15, armV: 0 };
    this.setOutlines(outlines);
  }

  setOutlines(on) { this.outlinesOn = !!on; for (const h of this.hulls) h.visible = this.outlinesOn && !this.seated; }

  /** Updates the tag (only redraws when something changed). badge: '' | 'PUCK' | 'FIGHT'. */
  setLabel(role, badge) {
    const p = this.player;
    const key = role + '|' + badge;
    if (key === this.tagKey) return;
    this.tagKey = key;
    this.tag.material.map.dispose();
    this.tag.material.map = labelTexture(role || `#${p.number}`, role ? `#${p.number} ${p.name}` : p.name, sideColor(p.team), badge);
  }

  /** seat = { pos, yaw } when this player is on the substitutes' bench. */
  update(dt, seat = null) {
    const p = this.player;
    const r = this.root;
    if (!p.active) {
      this.tag.visible = false;
      r.visible = !!seat;
      if (seat) this.poseSeated(seat);
      return;
    }
    r.visible = true;
    if (this.seated) {
      this.seated = false; this.setOutlines(this.outlinesOn); this.head.rotation.set(0, 0, 0); this.stickElbow.rotation.x = 0.15;
      this.s.yaw = this.s.prevYaw = p.bodyYaw;
    }
    r.position.copy(p.pos);
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const S = this.s;

    // --- Heading: visual yaw follows the body smoothly; angular velocity drives banking and trailing.
    const dYaw = angleDiff(p.bodyYaw, S.prevYaw);
    S.prevYaw = p.bodyYaw;
    if (Math.abs(dYaw) > 1.5) S.yaw = p.bodyYaw; // teleport (line-up, substitution)
    if (dt > 1e-4) S.angVel += (clamp(dYaw / dt, -8, 8) - S.angVel) * Math.min(1, dt * 8);
    // Never let a bad frame poison the springs.
    for (const k in S) if (!Number.isFinite(S[k])) S[k] = k === 'yaw' || k === 'prevYaw' ? p.bodyYaw : k === 'amp' ? 0.3 : 0;
    S.yaw += angleDiff(p.bodyYaw, S.yaw) * Math.min(1, dt * 14);

    // --- Pitch: follows the swim direction with inertia (head-first dives, pike at the surface).
    const hs = Math.hypot(p.vel.x, p.vel.z);
    const speed = p.vel.length();
    let targetPitch = 0;
    if (speed > 0.25) targetPitch = clamp(Math.atan2(p.vel.y, Math.max(0.2, hs)), -1.3, 1.1);
    if (!p.submerged && p.vel.y > -0.3) targetPitch = Math.max(targetPitch, -0.12);
    if (p.forced) targetPitch = Math.max(targetPitch, 0.6);     // hauling up for air
    if (p.atWall) targetPitch = 1.15;                          // upright, hand on the wall, before the start

    // --- How hard are we turning? And is a curl in progress (a scripted whole-body move)?
    const turnK = clamp(Math.abs(S.angVel) / 4.5, 0, 1);
    const turnDir = Math.sign(S.angVel);                        // + = turning left
    let curlK = 0, curlDir = 0, curlArc = 0;
    if (p.curl) { curlK = clamp(p.curl.t / CURL.duration, 0, 1); curlDir = p.curl.dir; curlArc = Math.sin(curlK * Math.PI); }
    targetPitch -= curlArc * 0.25;                              // tuck/pike into the curl
    spring(S, 'pitch', targetPitch, 26, 8.5, dt);

    // --- Roll: bank into turns (like a fish/diver), drop the inside shoulder and roll onto the
    //     side in a curl, wobble in a stick fight.
    let targetRoll = clamp(-S.angVel * 0.28 * Math.min(1, 0.35 + hs), -0.75, 0.75) * (p.curl ? 0.6 : 1);
    targetRoll -= curlDir * curlArc * 0.45;
    if (p.contesting) targetRoll += Math.sin(this.time * 9) * 0.12;
    if (!p.submerged && !p.atWall) targetRoll += Math.sin(this.time * 1.3 + p.id) * 0.05; // bobbing on the surface
    spring(S, 'roll', clamp(targetRoll, -0.95, 0.95), p.curl ? 40 : 20, p.curl ? 9 : 6, dt);
    r.rotation.set(S.pitch, S.yaw, S.roll, 'YXZ');

    // --- Kick: flutter when cruising, dolphin (legs together, body wave) when sprinting or diving.
    // Turning and curling take effort: the legs drive the body round.
    const effort = clamp(speed / 1.5, 0, 1.3) + (p.sprinting ? 0.3 : 0) + (p.contesting ? 0.2 : 0) + turnK * 0.5 + curlArc;
    let targetAmp = clamp(0.18 + effort * 0.7, 0.18, 1.1);
    if (!p.submerged && speed < 0.3) targetAmp = 0.22; // gentle finning at the surface
    if (p.atWall) targetAmp = 0.3;
    S.amp += (targetAmp - S.amp) * Math.min(1, dt * 3);
    const wantDolphin = p.sprinting || Math.abs(p.vel.y) > 0.7 ? 1 : 0;
    S.dolphin += (wantDolphin - S.dolphin) * Math.min(1, dt * 2.5);
    this.phase += dt * (3.2 + speed * 4) * (1 - 0.15 * S.dolphin) * (1 + curlArc * 0.9 + turnK * 0.3);
    const amp = S.amp;
    // Legs swing out behind a turn; in a curl they sweep wide round the planted stick.
    const trail = clamp(-S.angVel * 0.11, -0.3, 0.3) * (p.curl ? 0.5 : 1) - curlDir * curlArc * 0.35;
    // Knees tuck in the first part of the curl, then the legs whip straight to finish it.
    const tuck = curlK < 0.65 ? curlArc * 0.6 : curlArc * 0.15;
    for (const leg of this.legs) {
      const ph = this.phase + (leg.side > 0 ? Math.PI * (1 - S.dolphin) : 0);
      // The outside leg works harder in a turn (steering kick).
      const legAmp = amp * (1 + 0.35 * turnK * leg.side * turnDir);
      leg.hip.rotation.x = Math.sin(ph) * 0.3 * legAmp - tuck * 0.35;
      leg.hip.rotation.y = trail + leg.side * (0.04 + curlArc * 0.06); // legs part slightly to push water
      leg.knee.rotation.x = Math.max(0, Math.sin(ph - 0.9)) * 0.6 * legAmp + 0.05 + tuck;
      leg.ankle.rotation.x = Math.sin(ph - 1.7) * 0.45 * legAmp; // fin whips after the knee
    }
    // Body wave travels to the hips in a dolphin kick; the waist bends (C-shape) in turns and curls.
    this.pelvis.rotation.x = Math.sin(this.phase + 0.9) * 0.16 * amp * S.dolphin + tuck * 0.2;
    this.pelvis.rotation.y = clamp(-S.angVel * 0.09, -0.25, 0.25) - curlDir * curlArc * 0.45;
    this.pelvis.rotation.z = -curlDir * curlArc * 0.3; // hips twist further than the shoulders

    // --- Head: looks where the player looks, and leads into turns and curls.
    this.head.rotation.y = clamp(angleDiff(p.yaw, p.bodyYaw) + turnDir * turnK * 0.35
      + curlDir * Math.sin(Math.min(1, curlK * 1.3) * Math.PI) * 0.6, -1.1, 1.1);
    this.head.rotation.x = clamp((p.pitch - S.pitch) * 0.5, -0.45, 0.5) - S.dolphin * Math.sin(this.phase) * 0.05;

    // --- Stick arm: reaches down to the floor when low, winds back to charge, snaps through on a shot.
    const shoulderY = p.pos.y - 0.12;
    let armPitch = -0.15;
    if (p.pos.y < 1.1) armPitch = -Math.asin(clamp((shoulderY - 0.02) / 0.82, 0, 1)) - S.pitch;
    if (p.charge > 0) armPitch += p.charge * 0.5;
    if (this.shotAnim > 0) { this.shotAnim -= dt; armPitch -= Math.sin((this.shotAnim / 0.25) * Math.PI) * 0.4; }
    spring(S, 'arm', armPitch, 120, 20, dt);
    this.stickShoulder.rotation.x = S.arm;
    this.stickShoulder.rotation.y = (p.hasPuck ? Math.sin(this.phase * 0.5) * 0.12 : 0)
      + (p.charge > 0 ? -p.hand * 0.4 * p.charge : 0) + (p.curl ? p.curl.dir * 0.5 : 0);
    this.stickElbow.rotation.x = 0.15 + (p.hasPuck ? 0.1 : 0);

    // --- Free arm: sculls gently, tucks along the body when sprinting, counter-swings in turns,
    //     and sweeps out for balance at the surface.
    const scull = Math.sin(this.phase * 0.5) * 0.12 * amp;
    if (p.curl) {
      // Curl: the free arm reaches out wide and pulls a big sculling stroke to swing the body round.
      this.freeShoulder.rotation.x = 0.3 + 0.6 * curlArc * Math.cos(curlK * Math.PI);
      this.freeShoulder.rotation.y = -p.hand * (0.15 + 1.25 * curlArc);
      this.freeElbow.rotation.x = 0.2 + 0.8 * curlArc;
    } else if (!p.submerged && speed < 0.4) {
      this.freeShoulder.rotation.x = 0.2;
      this.freeShoulder.rotation.y = -p.hand * (0.55 + Math.sin(this.time * 2.2) * 0.25);
      this.freeElbow.rotation.x = 0.2 + Math.sin(this.phase * 0.5 + 1) * 0.1 * amp;
    } else {
      // Sculls gently; in a hard turn it sweeps out and pulls to help steer.
      const sweep = turnK * (0.5 + 0.5 * Math.sin(this.phase * 0.8));
      this.freeShoulder.rotation.x = (p.sprinting ? 0.12 : 0.3) + scull + turnK * 0.2;
      this.freeShoulder.rotation.y = -p.hand * (0.15 + sweep * 0.7) + clamp(S.angVel * 0.15, -0.3, 0.3);
      this.freeElbow.rotation.x = 0.2 + Math.sin(this.phase * 0.5 + 1) * 0.1 * amp + sweep * 0.4;
    }

    // Tag above the head.
    this.tag.position.set(p.pos.x, p.pos.y + 0.42, p.pos.z);
  }

  playShot() { this.shotAnim = 0.25; }

  /** A bump from a collision: knocks the body off balance for a moment. */
  jolt(strength) {
    const s = clamp(strength, 0, 2);
    this.s.rollV += (Math.random() - 0.5) * s * 5;
    this.s.pitchV += (Math.random() - 0.5) * s * 2.5;
  }

  /** Sitting on the bench facing the pool: torso upright, thighs forward, fins flat on the deck. */
  poseSeated(seat) {
    if (!this.seated) { this.seated = true; this.setOutlines(this.outlinesOn); } // no outlines on the bench
    this.root.position.copy(seat.pos);
    this.root.rotation.set(Math.PI / 2, seat.yaw, 0, 'YXZ');
    this.head.rotation.set(-Math.PI / 2 + 0.15, 0, 0);
    this.pelvis.rotation.set(0, 0, 0);
    for (const leg of this.legs) leg.hip.rotation.y = 0;
    this.head.rotation.y = 0;
    for (const leg of this.legs) {
      leg.hip.rotation.x = Math.PI / 2;
      leg.knee.rotation.x = -Math.PI / 2;
      leg.ankle.rotation.x = Math.PI / 2;
    }
    this.stickShoulder.rotation.set(Math.PI + 0.45, 0, 0);
    this.stickElbow.rotation.x = 0.7;
    this.freeShoulder.rotation.set(0.35, 0, 0);
    this.bodyPitch = 0;
  }
}
