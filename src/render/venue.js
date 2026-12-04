// Venues around the pool and their lighting: the indoor aquatic centre, a dark championship
// arena, and an outdoor pool with time of day (day / evening / night) and weather
// (sunny / cloudy / rain). The pool itself and the deck are the same everywhere (world.js).
import * as THREE from 'three';
import { POOL } from '../config/gameConfig.js';
import { buildIndoorHall, buildStands, canvasTex, box, materials, DECK_Y } from './hall.js';
import { mergeGeos } from './anatomy.js';
import { tileTexture } from './textures.js';

const L = POOL.length, W = POOL.width;
const DW = POOL.deckWidth;

export const VENUES = { indoor: 'Aquatic centre', arena: 'Championship arena', outdoor: 'Outdoor pool' };

// Deterministic "random" so the outdoor scenery is the same every time.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---- Lighting presets ---------------------------------------------------------
// air*: above the water; uw*: underwater. Sun = the main directional light (sun or floodlights).
const BASE = {
  airBg: 0xbfd2da, airFog: 0xbfd2da, airFogDensity: 0.012,
  hemiSky: 0xdff6ff, hemiGround: 0x2a6d7c, hemi: 1.1, sunColor: 0xffffff, sun: 1.5, sunPos: [3, 12, 4],
  uwFog: 0x176a82, uwFogDensity: 0.078, uwHemiSky: 0x86cde6, uwHemiGround: 0x0f4a5c, uwHemi: 0.85, uwSunColor: 0xbfe9f5, uwSun: 0.95,
  exposure: 1, rain: 0, lampsOn: true,
};
function environment(venue, time, weather) {
  if (venue === 'arena') return { ...BASE, airBg: 0x0a0d13, airFog: 0x0a0d13, airFogDensity: 0.014, hemiSky: 0xbfd6ff, hemiGround: 0x101820, hemi: 0.55, sun: 1.75, sunPos: [0, 14, 1], uwHemi: 0.7, uwSun: 1.15 };
  if (venue !== 'outdoor') {
    const t = { day: {}, evening: { hemi: 1.0, sun: 1.35 }, night: { hemi: 0.95, sun: 1.3 } }[time] || {};
    return { ...BASE, ...t };
  }
  // Outdoor.
  const wet = weather === 'rain', grey = weather !== 'sunny';
  if (time === 'night') return {
    ...BASE, airBg: 0x050a14, airFog: 0x0a1422, airFogDensity: wet ? 0.02 : 0.008,
    hemiSky: 0x40527a, hemiGround: 0x121820, hemi: 0.45, sunColor: 0xf2f6ff, sun: 1.55, sunPos: [2, 18, 3],
    uwFog: 0x126a82, uwFogDensity: 0.07, uwHemiSky: 0x5fd0ee, uwHemiGround: 0x0b3a48, uwHemi: 0.95, uwSun: 0.7, // pool lights glow
    rain: wet ? 1 : 0, lampsOn: true,
  };
  if (time === 'evening') return {
    ...BASE, airBg: grey ? 0x6e6a78 : 0xe8a375, airFog: grey ? 0x8a7f86 : 0xeab08a, airFogDensity: wet ? 0.018 : 0.005,
    hemiSky: grey ? 0xb0a8b8 : 0xffd2a8, hemiGround: 0x3e3438, hemi: grey ? 0.85 : 0.8,
    sunColor: 0xffb070, sun: grey ? 0.5 : 1.6, sunPos: [-22, 5, 9],
    uwFog: 0x1d6474, uwHemiSky: 0x9ec7cf, uwHemi: 0.75, uwSunColor: 0xffd4a8, uwSun: grey ? 0.4 : 0.85,
    rain: wet ? 1 : 0, lampsOn: true,
  };
  return {
    ...BASE,
    airBg: wet ? 0x7d868f : grey ? 0xb4bcc4 : 0x9ccaf0, airFog: wet ? 0x8b949c : grey ? 0xc3cad0 : 0xcde4f5,
    airFogDensity: wet ? 0.016 : grey ? 0.006 : 0.004,
    hemiSky: grey ? 0xdfe4ea : 0xcfe8ff, hemiGround: 0x5f6f55, hemi: wet ? 0.95 : grey ? 1.2 : 1.05,
    sunColor: 0xfff4e0, sun: wet ? 0.3 : grey ? 0.6 : 2.3, sunPos: [9, 20, 7],
    uwFog: wet ? 0x245e6b : grey ? 0x236f80 : 0x1d86a1, uwFogDensity: grey ? 0.075 : 0.065,
    uwHemiSky: grey ? 0x86c2d0 : 0x9fe0f2, uwHemi: grey ? 0.8 : 1.0, uwSun: wet ? 0.3 : grey ? 0.5 : 1.3,
    rain: wet ? 1 : 0, lampsOn: false,
  };
}

// ---- Sky dome (canvas texture: gradient, sun glow, clouds, stars) ----------------
function skyTexture(time, weather) {
  const stops = {
    day: { sunny: ['#2f7fd6', '#8cc2f0', '#dcefff'], cloudy: ['#7d8a97', '#aab4be', '#d2d8de'], rain: ['#4d5864', '#6f7a84', '#98a1a9'] },
    evening: { sunny: ['#1f2d63', '#b8697a', '#f7a45a'], cloudy: ['#343850', '#7d6a78', '#c08a70'], rain: ['#262a38', '#4e4d5c', '#7a6d6c'] },
    night: { sunny: ['#01030a', '#061024', '#0f1f3a'], cloudy: ['#05080f', '#0d1522', '#1a2536'], rain: ['#04060b', '#0b111b', '#161e2a'] },
  }[time][weather];
  return canvasTex(1024, 512, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h / 2);
    grd.addColorStop(0, stops[0]); grd.addColorStop(0.65, stops[1]); grd.addColorStop(1, stops[2]);
    c.fillStyle = grd; c.fillRect(0, 0, w, h / 2);
    c.fillStyle = stops[2]; c.fillRect(0, h / 2, w, h / 2);   // below the horizon (hidden by the ground)
    const r = rng(7);
    if (time === 'night' && weather === 'sunny') {             // stars
      for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; c.fillRect(r() * w, r() * h * 0.45, r() < 0.1 ? 2 : 1, r() < 0.1 ? 2 : 1); }
    }
    if (time !== 'night' && weather === 'sunny') {             // sun glow
      const sx = time === 'evening' ? w * 0.12 : w * 0.62, sy = time === 'evening' ? h * 0.45 : h * 0.12;
      const sg = c.createRadialGradient(sx, sy, 2, sx, sy, time === 'evening' ? 120 : 70);
      sg.addColorStop(0, 'rgba(255,250,235,1)'); sg.addColorStop(0.2, 'rgba(255,236,190,0.8)'); sg.addColorStop(1, 'rgba(255,220,160,0)');
      c.fillStyle = sg; c.fillRect(0, 0, w, h / 2);
    }
    const n = weather === 'sunny' ? 14 : weather === 'cloudy' ? 60 : 90;   // clouds
    const tint = time === 'night' ? '40,48,62' : weather === 'rain' ? '120,128,136' : weather === 'cloudy' ? '200,205,212' : time === 'evening' ? '255,200,170' : '255,255,255';
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = h * (0.1 + r() * 0.36), s = 30 + r() * (weather === 'sunny' ? 50 : 110);
      for (let k = 0; k < 5; k++) {
        const cx = x + (r() - 0.5) * s * 1.6, cy = y + (r() - 0.5) * s * 0.3, rr = s * (0.4 + r() * 0.5);
        const cg = c.createRadialGradient(cx, cy, 1, cx, cy, rr);
        cg.addColorStop(0, `rgba(${tint},${weather === 'sunny' ? 0.5 : 0.55})`); cg.addColorStop(1, `rgba(${tint},0)`);
        c.fillStyle = cg; c.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
      }
    }
  });
}

function grassTexture() {
  const t = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#4f7a3a'; c.fillRect(0, 0, w, h);
    const r = rng(3);
    for (let i = 0; i < 5000; i++) { const g = 90 + r() * 60; c.fillStyle = `rgba(${40 + r() * 30},${g},${30 + r() * 20},0.5)`; c.fillRect(r() * w, r() * h, 1, 2 + r() * 3); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Outdoor pool: sky, paved apron, lawn, fence, trees, stand with a canopy, umbrellas,
 *  floodlight towers, a scoreboard on legs and a distant skyline. */
function buildOutdoor(world, { time, weather }) {
  const g = new THREE.Group();
  const add = (geo, mat, cast = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const { steel, white } = materials();
  const night = time === 'night';

  // Sky.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.MeshBasicMaterial({ map: skyTexture(time, weather), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  g.add(sky);

  // Paved apron around the deck, then lawn (the pool and deck stay open in the middle).
  const deckX = L / 2 + DW, deckZ = W / 2 + DW;
  const apron = 7, lawn = 110;
  const pave = tileTexture({ base: '#cfc8bb', grout: '#a79f92', tiles: 2, variation: 14 });
  // UVs are in metres (see ring), so no extra repeat is needed.
  const paveMat = new THREE.MeshStandardMaterial({ map: pave, roughness: 0.9 });
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 });

  const ring = (inX, inZ, outX, outZ, mat, y) => {
    const s = new THREE.Shape();
    s.moveTo(-outX, -outZ); s.lineTo(outX, -outZ); s.lineTo(outX, outZ); s.lineTo(-outX, outZ); s.lineTo(-outX, -outZ);
    const hole = new THREE.Path();
    hole.moveTo(-inX, -inZ); hole.lineTo(-inX, inZ); hole.lineTo(inX, inZ); hole.lineTo(inX, -inZ); hole.lineTo(-inX, -inZ);
    s.holes.push(hole);
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(-Math.PI / 2);
    // Planar UVs in metres / 4 so the textures tile evenly.
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4, p.getZ(i) / 4);
    const m = add(geo, mat); m.position.y = y;
  };
  const apronZ = deckZ + apron + 6; // room for the stand on the -z side
  ring(deckX, deckZ, deckX + apron, apronZ, paveMat, DECK_Y - 0.005);
  ring(deckX + apron, apronZ, lawn, lawn, grassMat, DECK_Y - 0.02);

  // Stand on the -z side (same terraces as indoors) with a cantilevered canopy.
  buildStands(g);
  const standBackZ = -W / 2 - DW - 7 * 0.85 - 0.6;
  const canopy = [box(L + 2, 0.12, 7.4, 0, DECK_Y + 5.6, standBackZ + 3.3)];
  for (let x = -L / 2; x <= L / 2 + 0.1; x += 5) canopy.push(box(0.25, 5.6, 0.25, x, DECK_Y + 2.8, standBackZ + 0.2));
  canopy.push(box(L + 2, 5.6, 0.12, 0, DECK_Y + 2.8, standBackZ - 0.05)); // back wall
  add(mergeGeos(canopy), new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.7 }), true);

  // Fence round the apron: posts + see-through mesh panels.
  const fx = deckX + apron - 0.3, fz = apronZ - 0.3;
  const posts = [];
  for (let x = -fx; x <= fx + 0.01; x += 2.5) posts.push(box(0.06, 1.8, 0.06, x, DECK_Y + 0.9, fz), box(0.06, 1.8, 0.06, x, DECK_Y + 0.9, -fz));
  for (let z = -fz; z <= fz + 0.01; z += 2.5) posts.push(box(0.06, 1.8, 0.06, fx, DECK_Y + 0.9, z), box(0.06, 1.8, 0.06, -fx, DECK_Y + 0.9, z));
  add(mergeGeos(posts), steel);
  const meshTex = canvasTex(64, 64, (c) => {
    c.clearRect(0, 0, 64, 64); c.strokeStyle = 'rgba(70,80,86,0.9)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(64, 64); c.moveTo(64, 0); c.lineTo(0, 64); c.stroke();
  });
  meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping;
  const fenceMat = new THREE.MeshStandardMaterial({ map: meshTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 });
  const panel = (w, x, z, ry) => {
    const t = meshTex.clone(); t.needsUpdate = true; t.repeat.set(w / 0.12, 1.8 / 0.12);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.8), fenceMat.clone()); m.material.map = t;
    m.position.set(x, DECK_Y + 0.9, z); m.rotation.y = ry; g.add(m);
  };
  panel(fx * 2, 0, fz, 0); panel(fx * 2, 0, -fz, 0); panel(fz * 2, fx, 0, Math.PI / 2); panel(fz * 2, -fx, 0, Math.PI / 2);

  // Trees (instanced trunks + canopies) scattered on the lawn outside the fence.
  const r = rng(11), spots = [];
  while (spots.length < 70) {
    const x = (r() - 0.5) * 150, z = (r() - 0.5) * 150;
    if (Math.abs(x) < fx + 4 && Math.abs(z) < fz + 4) continue;
    spots.push([x, z, 0.8 + r() * 0.7]);
  }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 3, 6).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 }), spots.length);
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.2, 1), new THREE.MeshStandardMaterial({ color: 0x3d6b33, roughness: 1, flatShading: true }), spots.length);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  spots.forEach(([x, z, s], i) => {
    trunks.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(x, DECK_Y, z));
    leaves.setMatrixAt(i, m4.makeScale(s, s * (0.9 + r() * 0.4), s).setPosition(x, DECK_Y + 3.6 * s, z));
    leaves.setColorAt(i, col.setHSL(0.26 + r() * 0.06, 0.4, 0.26 + r() * 0.1));
  });
  trunks.castShadow = leaves.castShadow = true;
  g.add(trunks, leaves);

  // Sun umbrellas and loungers along the +z apron.
  const umb = [], lounge = [];
  for (let x = -L / 2 + 2; x <= L / 2 - 2; x += 4.5) {
    const z = deckZ + 3.2;
    umb.push(box(0.05, 2.3, 0.05, x, DECK_Y + 1.15, z));
    lounge.push(box(0.7, 0.3, 1.9, x + 1.1, DECK_Y + 0.15, z), box(0.7, 0.5, 0.1, x + 1.1, DECK_Y + 0.45, z + 0.9, 0));
  }
  add(mergeGeos(umb), steel);
  add(mergeGeos(lounge), white);
  const shades = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 0.5, 8, 1, true), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), umb.length);
  const shadeCols = [0xe8402d, 0xffffff, 0x1d6fd0, 0xf2c200];
  for (let i = 0, x = -L / 2 + 2; x <= L / 2 - 2; x += 4.5, i++) {
    shades.setMatrixAt(i, m4.makeTranslation(x, DECK_Y + 2.35, deckZ + 3.2));
    shades.setColorAt(i, col.setHex(shadeCols[i % shadeCols.length]));
  }
  shades.castShadow = true;
  g.add(shades);

  // Floodlight towers at the four corners (lit in the evening and at night).
  const towers = [], heads = [];
  const tx = deckX + 3, tz = deckZ + 3;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    towers.push(box(0.35, 14, 0.35, sx * tx, DECK_Y + 7, sz * tz));
    heads.push(box(2.2, 1.2, 0.3, sx * tx, DECK_Y + 14.3, sz * tz, Math.atan2(sx, sz)));
  }
  add(mergeGeos(towers), steel);
  add(mergeGeos(heads), steel);
  const lampOn = time !== 'day';
  const glow = new THREE.MeshBasicMaterial({ color: lampOn ? 0xfffbe8 : 0x8b939a, fog: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), glow);
    p.position.set(sx * (tx - 0.2 * sx), DECK_Y + 14.3, sz * (tz - 0.2 * sz));
    p.lookAt(0, 0, 0);
    g.add(p);
  }

  // Scoreboard on legs beyond the +x end.
  const sbX = deckX + 4.5;
  add(mergeGeos([box(0.2, 4, 0.2, sbX, DECK_Y + 2, -1.8), box(0.2, 4, 0.2, sbX, DECK_Y + 2, 1.8), box(0.25, 1.5, 4.3, sbX, DECK_Y + 4.4, 0)]), steel, true);
  const sb = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.25), new THREE.MeshBasicMaterial({ map: world.scoreboard.texture }));
  sb.position.set(sbX - 0.14, DECK_Y + 4.4, 0); sb.rotation.y = -Math.PI / 2; g.add(sb);

  // Distant skyline: blocky buildings in a ring, softened by the fog.
  const bld = [], rb = rng(21);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rb() * 0.05, d = 78 + rb() * 22;
    const h = 6 + rb() * (rb() < 0.2 ? 30 : 12), w = 6 + rb() * 10;
    bld.push(box(w, h, 6 + rb() * 6, Math.cos(a) * d, DECK_Y + h / 2, Math.sin(a) * d, -a));
  }
  add(mergeGeos(bld), new THREE.MeshStandardMaterial({ color: night ? 0x1a2230 : 0x8d99a6, roughness: 1 }));
  if (night) {
    // Lit windows: a few emissive dots on the skyline.
    const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false, side: THREE.DoubleSide }), 220);
    const rw = rng(5);
    for (let i = 0; i < 220; i++) {
      const a = rw() * Math.PI * 2, d = 76 + rw() * 4;
      win.setMatrixAt(i, m4.makeRotationY(-a + Math.PI / 2).setPosition(Math.cos(a) * d, DECK_Y + 2 + rw() * 14, Math.sin(a) * d));
    }
    g.add(win);
  }
  return g;
}

/** Underwater pool lights (small glowing discs in the side walls) for night-time venues. */
function poolLights() {
  const n = 12, mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0xdff8ff, fog: false }), n);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const side = i < n / 2 ? -1 : 1, k = i % (n / 2);
    const x = -L / 2 + 2.5 + k * (L - 5) / (n / 2 - 1);
    m4.makeRotationY(side < 0 ? 0 : Math.PI).setPosition(x, POOL.depth - 0.9, side * (W / 2 - 0.01));
    mesh.setMatrixAt(i, m4);
  }
  return mesh;
}

/** Falling rain (line segments in a box that follows the camera). */
export class Rain {
  constructor(count = 2200) {
    this.count = count;
    this.box = [28, 14, 28];
    const pos = new Float32Array(count * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.drops = new Float32Array(count * 3);
    const r = rng(9);
    for (let i = 0; i < count; i++) { this.drops[i * 3] = (r() - 0.5) * this.box[0]; this.drops[i * 3 + 1] = r() * this.box[1]; this.drops[i * 3 + 2] = (r() - 0.5) * this.box[2]; }
    this.mesh = new THREE.LineSegments(this.geo, new THREE.LineBasicMaterial({ color: 0xc8d6e0, transparent: true, opacity: 0.45, fog: true }));
    this.mesh.frustumCulled = false;
  }
  update(dt, cam) {
    const p = this.geo.attributes.position.array, d = this.drops, [bx, by, bz] = this.box;
    for (let i = 0; i < this.count; i++) {
      let y = d[i * 3 + 1] - dt * 9;
      if (y < 0) y += by;
      d[i * 3 + 1] = y;
      const x = cam.x + ((d[i * 3] - cam.x) % bx + bx * 1.5) % bx - bx / 2;
      const z = cam.z + ((d[i * 3 + 2] - cam.z) % bz + bz * 1.5) % bz - bz / 2;
      const wy = POOL.depth + y; // drops end at the water surface
      p.set([x, wy, z, x + 0.02, wy + 0.32, z], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

/** Builds the venue group and returns { group, env, rain }. */
export function buildVenue(world, { venue = 'indoor', time = 'day', weather = 'sunny' } = {}) {
  const env = environment(venue, time, weather);
  const group = venue === 'outdoor' ? buildOutdoor(world, { time, weather }) : buildIndoorHall(world, { arena: venue === 'arena', time });
  if (venue === 'arena' || (venue === 'outdoor' && time !== 'day')) group.add(poolLights());
  const rain = env.rain ? new Rain() : null;
  if (rain) group.add(rain.mesh);
  return { group, env, rain };
}
