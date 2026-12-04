// Procedural "sculpted" body parts for the swimmers: lofted torso/limbs with anatomical
// cross-sections, a shaped head, cap, dive mask, glove, stick and fins. No image or model files.
// Conventions: parts are built along +z (the body trails behind the head, forward is -z),
// +y is the swimmer's back (up when swimming face-down), +x is the swimmer's right.
import * as THREE from 'three';

const cache = new Map();
const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

/**
 * Loft: a smooth tube through elliptical cross-sections.
 * sections: [z, rx, ry, cx = 0, cy = 0]. Ends are closed. UVs: u = around, v = along.
 */
export function loft(sections, seg = 20) {
  const pos = [], uv = [], idx = [];
  const n = sections.length;
  const zMin = sections[0][0], zMax = sections[n - 1][0];
  for (const [z, rx, ry, cx = 0, cy = 0] of sections) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z);
      uv.push(i / seg, (z - zMin) / (zMax - zMin || 1));
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < seg; i++) {
      const a = r * seg + i, b = r * seg + ((i + 1) % seg);
      const c = a + seg, d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  }
  // End caps (fans to the centre).
  const capAt = (r, flip) => {
    const [z, , , cx = 0, cy = 0] = sections[r];
    const centre = pos.length / 3;
    pos.push(cx, cy, z); uv.push(0.5, r ? 1 : 0);
    for (let i = 0; i < seg; i++) {
      const a = r * seg + i, b = r * seg + ((i + 1) % seg);
      if (flip) idx.push(centre, b, a); else idx.push(centre, a, b);
    }
  };
  capAt(0, false);
  capAt(n - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  fixWinding(g, sections);
  return g;
}

/** Make sure normals point outwards (depends on z direction of the sections). */
function fixWinding(g, sections) {
  const n = g.attributes.normal;
  const [, rx, , cx = 0] = sections[Math.min(1, sections.length - 1)];
  // Vertex 0 of ring 1 sits at +x of its centre: its normal should point +x.
  const seg = (g.attributes.position.count - 2) / sections.length;
  const i = seg; // ring 1, vertex 0
  if (n.getX(i) < 0) {
    const index = g.index.array;
    for (let k = 0; k < index.length; k += 3) { const t = index[k + 1]; index[k + 1] = index[k + 2]; index[k + 2] = t; }
    g.index.needsUpdate = true;
    g.computeVertexNormals();
  }
  return rx + cx;
}

/** Same sections mirrored along -z (for the arm that reaches forward). */
function along(sections, dir) { return sections.map(([z, ...r]) => [z * dir, ...r]); }

// ---------------------------------------------------------------------------------------------
// Body (sizes for an adult ~1.75 m). Origin of each part = its joint.

/** Rash vest / upper body from the base of the neck to the waist (root space, z from 0.10).
 *  gender 'f': narrower shoulders and waist, bust, hips flaring into the pelvis. */
export const torsoGeo = (gender = 'm') => gender === 'f' ? cached('torso-f', () => loft([
  [0.09, 0.047, 0.047, 0, 0.0],
  [0.12, 0.083, 0.065, 0, 0.0],
  [0.16, 0.152, 0.084, 0, -0.004],
  [0.21, 0.18, 0.098, 0, -0.01],  // shoulders
  [0.27, 0.172, 0.118, 0, -0.026],// bust
  [0.33, 0.16, 0.106, 0, -0.016],
  [0.42, 0.134, 0.09, 0, -0.002], // waist
  [0.5, 0.128, 0.088, 0, 0.0],
  [0.58, 0.152, 0.097, 0, 0.002], // hips
  [0.63, 0.13, 0.085, 0, 0.0],
], 24)) : cached('torso', () => loft([
  [0.09, 0.05, 0.05, 0, 0.0],
  [0.12, 0.09, 0.07, 0, 0.0],     // trapezius slope
  [0.16, 0.17, 0.09, 0, -0.005],
  [0.21, 0.205, 0.105, 0, -0.01], // shoulders / armpits
  [0.28, 0.195, 0.118, 0, -0.018],// chest (pecs bulge to the front = -y)
  [0.36, 0.178, 0.112, 0, -0.012],
  [0.44, 0.155, 0.1, 0, -0.004],  // ribs to waist
  [0.52, 0.142, 0.094, 0, 0.0],   // waist
  [0.6, 0.15, 0.096, 0, 0.0],
  [0.63, 0.12, 0.08, 0, 0.0],
], 24));

/** Hips and seat, in swim trunks (pelvis joint space, z from -0.04). Wider for 'f'. */
export const pelvisGeo = (gender = 'm') => cached('pelvis' + gender, () => loft(gender === 'f' ? [
  [-0.05, 0.13, 0.087, 0, 0],
  [0.0, 0.166, 0.099, 0, 0.002],
  [0.08, 0.184, 0.107, 0, 0.01],
  [0.15, 0.185, 0.112, 0, 0.016],
  [0.21, 0.166, 0.102, 0, 0.012],
  [0.26, 0.13, 0.083, 0, 0.004],
  [0.29, 0.082, 0.05, 0, 0],
] : [
  [-0.05, 0.12, 0.085, 0, 0],
  [0.0, 0.152, 0.097, 0, 0.002],
  [0.08, 0.168, 0.104, 0, 0.008],  // iliac crest
  [0.15, 0.172, 0.108, 0, 0.012],  // widest, glutes (+y)
  [0.21, 0.158, 0.1, 0, 0.01],
  [0.26, 0.125, 0.082, 0, 0.004],
  [0.29, 0.08, 0.05, 0, 0],
], 24));

export const neckGeo = () => cached('neck', () => loft([
  [0.0, 0.045, 0.048, 0, -0.005], [0.05, 0.05, 0.05, 0, -0.005], [0.1, 0.058, 0.055, 0, 0], [0.14, 0.07, 0.06, 0, 0.005],
], 16));

/** Upper arm: shoulder (deltoid) to elbow. dir = +1 along +z, -1 along -z. */
export const upperArmGeo = (dir) => cached('uarm' + dir, () => loft(along([
  [-0.02, 0.04, 0.04], [0.02, 0.056, 0.054], [0.07, 0.052, 0.05],  // deltoid
  [0.13, 0.047, 0.045, 0, -0.004], [0.19, 0.043, 0.041, 0, -0.004], // biceps
  [0.26, 0.038, 0.037], [0.31, 0.034, 0.034],                       // elbow
], dir), 16));

/** Forearm: elbow to wrist, flattening towards the wrist. */
export const forearmGeo = (dir) => cached('farm' + dir, () => loft(along([
  [-0.015, 0.033, 0.033], [0.03, 0.04, 0.038], [0.08, 0.042, 0.036],
  [0.15, 0.036, 0.031], [0.22, 0.029, 0.024], [0.27, 0.026, 0.02],
], dir), 16));

export const thighGeo = () => cached('thigh', () => loft([
  [-0.03, 0.07, 0.07], [0.02, 0.088, 0.085, 0, 0.004], [0.1, 0.083, 0.08, 0, 0.002],
  [0.2, 0.074, 0.07], [0.3, 0.063, 0.06], [0.38, 0.053, 0.052], [0.45, 0.048, 0.047],
], 18));

export const calfGeo = () => cached('calf', () => loft([
  [-0.02, 0.047, 0.047], [0.04, 0.05, 0.053, 0, 0.008], [0.11, 0.053, 0.058, 0, 0.012], // calf muscle (+y)
  [0.2, 0.045, 0.047, 0, 0.006], [0.3, 0.035, 0.035], [0.38, 0.027, 0.029], [0.43, 0.027, 0.03],
], 16));

// ---------------------------------------------------------------------------------------------
// Head, cap, mask

/** Head: ellipsoid sculpted with jaw, chin, cheekbones, nose and brow. Face looks -z. */
export const headGeo = () => cached('head', () => {
  const g = new THREE.SphereGeometry(1, 32, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let X = x * 0.074, Y = y * 0.112, Z = z * 0.096;
    if (y < 0) {                              // jaw narrows, chin comes forward
      const t = -y;
      X *= 1 - 0.3 * t * t;
      if (z < 0) Z *= 1 + 0.1 * t; else Z *= 1 - 0.35 * t;
    } else if (z > 0) Z *= 1 + 0.08 * y;      // fuller back of the skull
    if (z < -0.4) Z *= 0.94;                  // flatter face
    const front = Math.max(0, -z);
    const nose = Math.exp(-((x / 0.11) ** 2 + ((y + 0.1) / 0.2) ** 2)) * front;
    const brow = Math.exp(-(((y - 0.22) / 0.07) ** 2)) * front * (1 - x * x);
    const cheek = Math.exp(-(((Math.abs(x) - 0.55) / 0.18) ** 2 + ((y + 0.05) / 0.2) ** 2)) * front;
    Z -= nose * 0.024 + brow * 0.006;
    X += Math.sign(x) * cheek * 0.004;
    p.setXYZ(i, X, Y, Z);
  }
  g.computeVertexNormals();
  return g;
});

/** Water-polo style cap: covers the crown, back of the head and the ears, not the face. */
export const capGeo = () => cached('cap', () => {
  const g = new THREE.SphereGeometry(1, 32, 24);
  const p = g.attributes.position;
  const keep = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * 0.08, y * 0.118, z * (z > 0 ? 0.106 : 0.1));
    keep.push(y > 0.35 - 0.45 * (z + 1));   // cap edge: forehead in front, nape at the back
  }
  const src = g.index.array, idx = [];
  for (let k = 0; k < src.length; k += 3) {
    const a = src[k], b = src[k + 1], c = src[k + 2];
    if (keep[a] && keep[b] && keep[c]) idx.push(a, b, c);
  }
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
});

/** Ear guard: shallow moulded dome with a rim. */
export const earGuardGeo = () => cached('ear', () => {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(0.04 * Math.sin(t * Math.PI / 2) + 0.003, 0.018 * Math.cos(t * Math.PI / 2)));
  }
  pts.push(new THREE.Vector2(0.046, 0.002), new THREE.Vector2(0.044, -0.004));
  const g = new THREE.LatheGeometry(pts, 20);
  g.rotateZ(Math.PI / 2); // dome points sideways (+x)
  return g;
});

/** Dual-lens dive mask: bevelled frame with two lens openings and a nose pocket. */
export const maskGeos = () => cached('mask', () => {
  const outline = new THREE.Shape();
  outline.moveTo(-0.08, 0.018);
  outline.quadraticCurveTo(-0.085, 0.04, -0.06, 0.042);
  outline.lineTo(0.06, 0.042);
  outline.quadraticCurveTo(0.085, 0.04, 0.08, 0.018);
  outline.quadraticCurveTo(0.078, -0.03, 0.045, -0.033);
  outline.quadraticCurveTo(0.018, -0.03, 0.014, -0.045);   // nose pocket
  outline.quadraticCurveTo(0, -0.06, -0.014, -0.045);
  outline.quadraticCurveTo(-0.018, -0.03, -0.045, -0.033);
  outline.quadraticCurveTo(-0.078, -0.03, -0.08, 0.018);
  const lens = (s) => {
    const h = new THREE.Path();
    h.moveTo(s * 0.012, 0.03);
    h.lineTo(s * 0.06, 0.03);
    h.quadraticCurveTo(s * 0.072, 0.028, s * 0.07, 0.012);
    h.quadraticCurveTo(s * 0.066, -0.02, s * 0.042, -0.022);
    h.quadraticCurveTo(s * 0.02, -0.02, s * 0.012, -0.004);
    h.lineTo(s * 0.012, 0.03);
    return h;
  };
  outline.holes.push(lens(1), lens(-1));
  const frame = new THREE.ExtrudeGeometry(outline, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 3, curveSegments: 10 });
  frame.translate(0, 0, -0.022); // front face at z = 0 (towards -z after placement flip)
  const lensShapes = [1, -1].map(s => new THREE.Shape(lens(s).getPoints(12)));
  const glass = new THREE.ShapeGeometry(lensShapes);
  return { frame, glass };
});

/** Mask strap going round the back of the head over the cap. */
export const strapGeo = () => cached('strap', () => {
  const g = new THREE.TorusGeometry(1, 0.08, 6, 32, Math.PI * 1.25);
  g.rotateX(Math.PI / 2);
  g.rotateY(-Math.PI / 2 - Math.PI * 0.125); // open side at the front (face)
  g.scale(0.083, 0.12, 0.106);
  return g;
});

// ---------------------------------------------------------------------------------------------
// Hand, stick, fins

/** Gloved hand wrapped around the stick handle (a mitten-like shape plus a thumb). */
export const gloveGeo = (dir) => cached('glove' + dir, () => {
  const palm = loft(along([
    [-0.012, 0.024, 0.02], [0.015, 0.036, 0.024], [0.045, 0.043, 0.026],
    [0.075, 0.042, 0.025], [0.095, 0.036, 0.022], [0.105, 0.025, 0.016],
  ], dir), 14);
  const thumb = loft([[0, 0.012, 0.012], [0.02, 0.014, 0.013], [0.045, 0.011, 0.01], [0.055, 0.007, 0.006]], 10);
  thumb.rotateY(0.6 * dir);
  thumb.translate(0.028, -0.012, 0.03 * dir);
  return mergeGeos([palm, thumb]);
});

/** Underwater hockey stick (fits the CMAS 350 x 100 x 50 mm box): handle, curved head, hook. */
export const stickGeo = () => cached('stick', () => {
  const s = new THREE.Shape();  // X = across, Y = forward
  s.moveTo(-0.016, -0.05);
  s.lineTo(0.016, -0.05);
  s.lineTo(0.017, 0.12);
  s.quadraticCurveTo(0.02, 0.15, 0.036, 0.17);      // shoulder into the head
  s.quadraticCurveTo(0.045, 0.2, 0.034, 0.245);    // curved playing edge
  s.quadraticCurveTo(0.018, 0.27, -0.01, 0.262);
  s.quadraticCurveTo(-0.034, 0.25, -0.038, 0.225); // hook
  s.quadraticCurveTo(-0.03, 0.205, -0.018, 0.2);
  s.quadraticCurveTo(-0.022, 0.16, -0.017, 0.13);
  s.lineTo(-0.016, -0.05);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 12 });
  g.translate(0, 0, -0.007);
  g.rotateX(-Math.PI / 2); // forward -> -z, thickness -> y
  return g;
});

/** Fin: rubber foot pocket, tapered blade with side rails. Starts at the ankle, runs along +z. */
export const finGeos = () => cached('fins', () => {
  const pocket = loft([
    [-0.03, 0.035, 0.03], [0.0, 0.048, 0.042, 0, -0.01], [0.06, 0.05, 0.036, 0, -0.018],
    [0.13, 0.046, 0.026, 0, -0.022], [0.19, 0.036, 0.016, 0, -0.024], [0.22, 0.02, 0.01, 0, -0.024],
  ], 16);
  const b = new THREE.Shape();
  b.moveTo(-0.045, 0.1); b.lineTo(0.045, 0.1);
  b.quadraticCurveTo(0.09, 0.35, 0.105, 0.68);
  b.quadraticCurveTo(0.0, 0.64, -0.105, 0.68);
  b.quadraticCurveTo(-0.09, 0.35, -0.045, 0.1);
  const blade = new THREE.ExtrudeGeometry(b, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 1, curveSegments: 12 });
  blade.rotateX(Math.PI / 2); // lay flat, extend along +z
  blade.translate(0, -0.02, 0);
  const rails = [-1, 1].map(sd => {
    const r = loft([[0.12, 0.006, 0.009], [0.4, 0.006, 0.008], [0.66, 0.004, 0.005]], 8);
    const pos = r.attributes.position;
    for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); pos.setX(i, pos.getX(i) + sd * (0.045 + (0.105 - 0.045) * Math.min(1, Math.max(0, (z - 0.1) / 0.58)) ** 0.8)); }
    r.translate(0, -0.016, 0); r.computeVertexNormals();
    return r;
  });
  return { pocket, blade: mergeGeos([blade, ...rails]) };
});

/** Chin strap from ear guard to ear guard under the jaw. */
export const chinStrapGeo = () => cached('chin', () => {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.078, -0.03, 0.01), new THREE.Vector3(-0.06, -0.1, -0.02),
    new THREE.Vector3(0, -0.125, -0.045), new THREE.Vector3(0.06, -0.1, -0.02), new THREE.Vector3(0.078, -0.03, 0.01),
  ]);
  return new THREE.TubeGeometry(curve, 20, 0.004, 5, false);
});

/** Snorkel: soft tube from the mouthpiece up the side of the head, clipped to the strap. */
export const snorkelGeo = () => cached('snorkel', () => {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, -0.075, -0.1), new THREE.Vector3(-0.05, -0.078, -0.08),
    new THREE.Vector3(-0.088, -0.03, -0.03), new THREE.Vector3(-0.094, 0.05, 0.02),
    new THREE.Vector3(-0.09, 0.16, 0.06), new THREE.Vector3(-0.085, 0.27, 0.08),
  ]);
  const tube = new THREE.TubeGeometry(curve, 24, 0.0115, 8, false);
  const mouth = loft([[0, 0.016, 0.01], [0.02, 0.018, 0.012], [0.03, 0.012, 0.008]], 10);
  mouth.rotateY(Math.PI / 2 - 0.3);
  mouth.translate(-0.012, -0.075, -0.1);
  return mergeGeos([tube, mouth]);
});

/** Cap hardware in one mesh: both ear guards and the chin strap (head space). */
export const capHardwareGeo = () => cached('capHW', () => {
  const r = earGuardGeo().clone(); r.translate(0.079, -0.008, 0.014);
  const l = earGuardGeo().clone(); l.rotateY(Math.PI); l.translate(-0.079, -0.008, 0.014);
  return mergeGeos([r, l, chinStrapGeo()]);
});

/** Mask frame + strap in one mesh (head space). */
export const maskAndStrapGeo = () => cached('maskStrap', () => {
  const f = maskGeos().frame.clone();
  f.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.08).setPosition(0, 0.04, -0.082));
  const s = strapGeo().clone(); s.translate(0, 0.04, 0.006);
  return mergeGeos([f, s]);
});

/** Merge simple non-indexed/indexed geometries (position + normal only). */
export function mergeGeos(geos) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g0 of geos) {
    const g = g0.index ? g0 : g0; // indexed or not
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (const i of g.index.array) idx.push(i + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

/** Rash vest texture with the player's number on the back (CMAS 3.2.3 asks for numbers). */
export function vestTexture(colorHex, number, dark) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const col = '#' + new THREE.Color(colorHex).getHexString();
  g.fillStyle = col; g.fillRect(0, 0, 256, 128);
  // Side panels / seams.
  g.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  g.fillRect(0, 0, 256, 6); g.fillRect(0, 122, 256, 6);
  g.fillRect(118, 0, 20, 128); g.fillRect(246, 0, 10, 128);
  // Number on the back: loft u = 0.25 is +y (the back).
  g.fillStyle = dark ? '#f2f2f2' : '#1e5aa8';
  g.font = 'bold 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(64, 60); g.scale(1, 1); g.fillText(String(number), 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
