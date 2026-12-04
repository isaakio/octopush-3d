// The natatorium around the pool: deck with overflow gutter, spectator stands, glass curtain
// wall, tiled lower walls with columns, steel roof trusses with hanging lights, backstroke
// flags, ladders, a lifeguard chair, banners, flags and the scoreboards.
// Static geometry is merged / instanced per material to keep draw calls low.
import * as THREE from 'three';
import { POOL } from '../config/gameConfig.js';
import { tileTexture } from './textures.js';
import { mergeGeos } from './anatomy.js';

const L = POOL.length, W = POOL.width, D = POOL.depth;
export const DECK_Y = D + 0.3;
const DW = POOL.deckWidth;
const STAND_ROWS = 7, ROW_D = 0.85, ROW_H = 0.42;
const HALL = {
  x0: -L / 2 - DW, x1: L / 2 + DW,
  z0: -W / 2 - DW - STAND_ROWS * ROW_D - 0.6,   // stands behind the -z deck
  z1: W / 2 + DW,
  h: 9,
};

/** Box geometry positioned in world space (for merging). */
function box(w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}


// Window colours through the glass wall / clerestory by time of day (top, middle, bottom).
const WINDOW_SKY = {
  day: ['#8fc4ef', '#d7ecfb', '#f2f7f2'],
  evening: ['#35457e', '#e9926a', '#f6c48a'],
  night: ['#03060d', '#0b1426', '#14213a'],
};

function materials(arena = false) {
  return {
    concrete: new THREE.MeshStandardMaterial({ color: arena ? 0x2a2f37 : 0xb9bcbf, roughness: 0.95 }),
    paint: new THREE.MeshStandardMaterial({ color: arena ? 0x1b2130 : 0xe4e8ea, roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: arena ? 0x2d333b : 0x5d6873, roughness: 0.5, metalness: 0.6 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6ebef, roughness: 0.25, metalness: 0.55 }), // no env map, so not fully metallic
    white: new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.6 }),
  };
}
const adder = g => (geo, mat, cast = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };

/** Deck, gutters, sub areas, backstroke flags, ladders and the lifeguard chair (every venue). */
export function buildDeck(world) {
  const g = new THREE.Group();
  world.group.add(g);
  const add = adder(g);
  const { steel, chrome, white } = materials();
  // ---- Deck: anti-slip tiles, overflow gutter grating round the pool, coping ----
  const deckTex = tileTexture({ base: '#d6d3cb', grout: '#aaa59b', tiles: 4, variation: 10 });
  deckTex.repeat.set((HALL.x1 - HALL.x0) / 1.2, (HALL.z1 - HALL.z0) / 1.2);
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.85 });
  const strip = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), deckMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, DECK_Y, z); m.receiveShadow = true; g.add(m);
  };
  strip(L + DW * 2, DW, 0, -W / 2 - DW / 2);
  strip(L + DW * 2, DW, 0, W / 2 + DW / 2);
  strip(DW, W, -L / 2 - DW / 2, 0);
  strip(DW, W, L / 2 + DW / 2, 0);
  const gutterTex = canvasTex(64, 64, (c) => {
    c.fillStyle = '#e8ecee'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#34414b'; for (let i = 0; i < 64; i += 8) c.fillRect(i, 0, 4, 64);
  });
  gutterTex.wrapS = gutterTex.wrapT = THREE.RepeatWrapping;
  const gutterMat = new THREE.MeshStandardMaterial({ map: gutterTex, roughness: 0.6 });
  const gut = (len, x, z, rot) => {
    const t = gutterTex.clone(); t.needsUpdate = true; t.repeat.set(len / 0.1, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.28), gutterMat.clone());
    m.material.map = t; m.rotation.set(-Math.PI / 2, 0, rot); m.position.set(x, DECK_Y + 0.004, z); g.add(m);
  };
  gut(L + 0.56, 0, -W / 2 - 0.34, 0); gut(L + 0.56, 0, W / 2 + 0.34, 0);
  gut(W + 0.56, -L / 2 - 0.34, 0, Math.PI / 2); gut(W + 0.56, L / 2 + 0.34, 0, Math.PI / 2);
  add(mergeGeos([
    box(L + 0.4, 0.05, 0.2, 0, DECK_Y + 0.02, -W / 2 - 0.1), box(L + 0.4, 0.05, 0.2, 0, DECK_Y + 0.02, W / 2 + 0.1),
    box(0.2, 0.05, W, -L / 2 - 0.1, DECK_Y + 0.02, 0), box(0.2, 0.05, W, L / 2 + 0.1, DECK_Y + 0.02, 0),
  ]), white);

  // Substitution areas painted on the deck (CMAS 15.2.1.5): 5-10 m from each defended end.
  world.subZoneMeshes = [];
  for (const e of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x3a8fd0, transparent: true, opacity: 0.55, roughness: 0.7 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(e * (L / 2 - 7.5), DECK_Y + 0.006, POOL.subSide * (W / 2 + 1.0));
    g.add(m); world.subZoneMeshes.push(m);
  }

  // ---- Backstroke flags 5 m from each end (standard in competition pools) ----
  const flagSpots = [];
  const flagGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.1, 0, 0), new THREE.Vector3(0.1, 0, 0), new THREE.Vector3(0, -0.28, 0)]);
  flagGeo.computeVertexNormals();
  const ropes = [];
  for (const e of [-1, 1]) {
    const x = e * (L / 2 - 5);
    ropes.push(box(0.012, 0.012, W + 1.4, x, DECK_Y + 1.9, 0));
    for (const s of [-1, 1]) ropes.push(box(0.05, 1.9, 0.05, x, DECK_Y + 0.95, s * (W / 2 + 0.7)));
    for (let z = -W / 2 + 0.2; z <= W / 2 - 0.2; z += 0.28) flagSpots.push([x, DECK_Y + 1.9, z]);
  }
  add(mergeGeos(ropes), white);
  const flags = new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), flagSpots.length);
  const fc = [new THREE.Color(0xd62828), new THREE.Color(0xffffff), new THREE.Color(0x1d4fa0)];
  flagSpots.forEach(([x, y, z], i) => {
    flags.setMatrixAt(i, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, y, z));
    flags.setColorAt(i, fc[i % 3]);
  });
  g.add(flags);

  // ---- Pool ladders (chrome handrails into the water) at the four long-side corners ----
  const rails = [];
  for (const xs of [-1, 1]) for (const zs of [-1, 1]) {
    const x0 = xs * (L / 2 - 1.5), zEdge = zs * (W / 2);
    for (const dx of [-0.25, 0.25]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x0 + dx, DECK_Y, zEdge + zs * 0.45), new THREE.Vector3(x0 + dx, DECK_Y + 0.75, zEdge + zs * 0.35),
        new THREE.Vector3(x0 + dx, DECK_Y + 0.8, zEdge + zs * 0.05), new THREE.Vector3(x0 + dx, DECK_Y + 0.2, zEdge - zs * 0.12),
        new THREE.Vector3(x0 + dx, D - 1.1, zEdge - zs * 0.15),
      ]);
      rails.push(new THREE.TubeGeometry(curve, 24, 0.022, 8, false));
    }
    for (const y of [D - 0.3, D - 0.65, D - 0.95]) rails.push(box(0.5, 0.03, 0.12, x0, y, zEdge - zs * 0.08));
  }
  add(mergeGeos(rails), chrome);

  // ---- Lifeguard chair at a corner of the deck ----
  const lg = [];
  const lx = L / 2 + 1.2, lz = -W / 2 - 1.3;
  for (const dx of [-0.35, 0.35]) for (const dz of [-0.35, 0.35]) lg.push(box(0.06, 1.8, 0.06, lx + dx, DECK_Y + 0.9, lz + dz));
  lg.push(box(0.8, 0.06, 0.8, lx, DECK_Y + 1.8, lz), box(0.8, 0.6, 0.06, lx + 0.0, DECK_Y + 2.1, lz - 0.37));
  for (let y = 0.35; y < 1.8; y += 0.35) lg.push(box(0.7, 0.04, 0.05, lx, DECK_Y + y, lz + 0.38));
  add(mergeGeos(lg), white);
  const buoy = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 10, 24), new THREE.MeshStandardMaterial({ color: 0xe8402d, roughness: 0.6 }));
  buoy.position.set(lx, DECK_Y + 1.3, lz - 0.45); g.add(buoy);

  return g;
}

/** Spectator stands along the -z side (instanced seats, merged terraces, glass balustrade). */
export function buildStands(g, { arena = false } = {}) {
  const add = adder(g);
  const { concrete, chrome } = materials(arena);
  // ---- Spectator stands on the -z side (instanced seats, merged terraces) ----
  const standX = L / 2 + DW - 2.5;
  const risers = [];
  for (let r = 0; r < STAND_ROWS; r++) {
    const z = -W / 2 - DW - (r + 0.5) * ROW_D;
    const h = (r + 1) * ROW_H;
    risers.push(box(standX * 2, h, ROW_D, 0, DECK_Y + h / 2, z));
  }
  // Stairs at both ends and in the middle.
  for (const sx of [-standX - 0.6, 0, standX + 0.6]) for (let r = 0; r < STAND_ROWS * 2; r++) {
    const h = (r + 1) * ROW_H / 2;
    risers.push(box(1.1, h, ROW_D / 2, sx, DECK_Y + h / 2, -W / 2 - DW - (r + 0.5) * ROW_D / 2));
  }
  add(mergeGeos(risers), concrete);
  const seatGeo = mergeGeos([box(0.42, 0.06, 0.38, 0, 0.42, 0.02), box(0.42, 0.34, 0.05, 0, 0.62, 0.2), box(0.08, 0.4, 0.08, 0, 0.2, 0)]);
  const seatSpots = [];
  for (let r = 0; r < STAND_ROWS; r++) {
    for (let x = -standX + 0.4; x <= standX - 0.4; x += 0.55) {
      if (Math.abs(x) < 0.8) continue; // middle aisle
      seatSpots.push([x, DECK_Y + r * ROW_H + ROW_H, -W / 2 - DW - (r + 0.5) * ROW_D - 0.1]);
    }
  }
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const seats = new THREE.InstancedMesh(seatGeo, seatMat, seatSpots.length);
  const cBlue = new THREE.Color(0x1f5fa6), cSky = new THREE.Color(0x39a0d8), cWhite = new THREE.Color(0xe9eef2);
  seatSpots.forEach(([x, y, z], i) => {
    const m = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, y - ROW_H + 0.0, z);
    seats.setMatrixAt(i, m);
    // A wave pattern of colours across the stand.
    const k = Math.sin(x * 0.35 + y * 1.5);
    seats.setColorAt(i, k > 0.55 ? cWhite : k > -0.2 ? cSky : cBlue);
  });
  g.add(seats);
  // Glass balustrade with a steel rail in front of the stand.
  const balGlass = new THREE.Mesh(new THREE.PlaneGeometry(standX * 2, 1.0),
    new THREE.MeshStandardMaterial({ color: 0xbfe6f5, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide }));
  balGlass.position.set(0, DECK_Y + 0.5, -W / 2 - DW + 0.02); g.add(balGlass);
  add(box(standX * 2, 0.06, 0.08, 0, DECK_Y + 1.02, -W / 2 - DW + 0.02), chrome);

  return g;
}

/** Indoor hall: walls, glass wall, roof and lights, stands, banners, scoreboards.
 *  arena = dark championship hall; time = day | evening | night (seen through the windows). */
export function buildIndoorHall(world, { arena = false, time = 'day' } = {}) {
  const g = new THREE.Group();
  const add = adder(g);
  const { concrete, paint, steel, chrome, white } = materials(arena);
  // ---- Walls: tiled dado up to 2.2 m, painted above, columns every 4 m ----
  const hallW = HALL.x1 - HALL.x0, hallD = HALL.z1 - HALL.z0, zc = (HALL.z0 + HALL.z1) / 2;
  const dadoTex = arena ? tileTexture({ base: '#27303d', grout: '#1b222c', tiles: 8, variation: 8 }) : tileTexture({ base: '#9fb7c4', grout: '#7f98a6', tiles: 8, variation: 12 });
  const dado = (w, x, z, ry) => {
    const t = dadoTex.clone(); t.needsUpdate = true; t.repeat.set(w / 2, 1.1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
    m.position.set(x, DECK_Y + 1.1, z); m.rotation.y = ry; g.add(m);
  };
  const upper = (w, x, z, ry, y0 = 2.2, h = HALL.h - 2.2) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paint);
    m.position.set(x, DECK_Y + y0 + h / 2, z); m.rotation.y = ry; g.add(m);
  };
  // End walls (x).
  for (const s of [-1, 1]) { dado(hallD, s * HALL.x1, zc, -s * Math.PI / 2); upper(hallD, s * HALL.x1, zc, -s * Math.PI / 2); }
  // Back wall behind the stands (-z): plain concrete, clerestory windows high up.
  upper(hallW, 0, HALL.z0, 0, 0, HALL.h);
  // Long +z wall: tiled dado, then a glass curtain wall.
  dado(hallW, 0, HALL.z1, Math.PI);
  const skyTex = canvasTex(8, 256, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    const stops = arena ? ['#07090d', '#0b0f15', '#10151c'] : WINDOW_SKY[time] || WINDOW_SKY.day;
    grd.addColorStop(0, stops[0]); grd.addColorStop(0.7, stops[1]); grd.addColorStop(1, stops[2]);
    c.fillStyle = grd; c.fillRect(0, 0, w, h);
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(hallW, HALL.h - 2.2), new THREE.MeshBasicMaterial({ map: skyTex }));
  glass.position.set(0, DECK_Y + 2.2 + (HALL.h - 2.2) / 2, HALL.z1 + 0.01); glass.rotation.y = Math.PI; g.add(glass);
  const mullions = [];
  for (let x = HALL.x0; x <= HALL.x1 + 0.01; x += 2) mullions.push(box(0.08, HALL.h - 2.2, 0.12, x, DECK_Y + 2.2 + (HALL.h - 2.2) / 2, HALL.z1 - 0.05));
  for (const y of [2.25, 4.6, 6.9]) mullions.push(box(hallW, 0.1, 0.12, 0, DECK_Y + y, HALL.z1 - 0.05));
  add(mergeGeos(mullions), steel);
  // Clerestory windows on the back wall.
  const clere = new THREE.Mesh(new THREE.PlaneGeometry(hallW - 2, 1.4), new THREE.MeshBasicMaterial({ map: skyTex }));
  clere.position.set(0, DECK_Y + HALL.h - 1.2, HALL.z0 + 0.02); g.add(clere);
  // Columns.
  const cols = [];
  for (let x = HALL.x0 + 0.2; x <= HALL.x1 - 0.1; x += 4) {
    cols.push(box(0.45, HALL.h, 0.45, x, DECK_Y + HALL.h / 2, HALL.z0 + 0.22));
    cols.push(box(0.45, HALL.h, 0.45, x, DECK_Y + HALL.h / 2, HALL.z1 - 0.22));
  }
  add(mergeGeos(cols), concrete);

  // ---- Roof: acoustic ceiling, steel trusses (instanced), hanging LED light fittings ----
  const ceilTex = canvasTex(128, 128, (c) => {
    c.fillStyle = arena ? '#14171c' : '#c9cdd0'; c.fillRect(0, 0, 128, 128);
    c.fillStyle = arena ? '#1d2127' : '#b3b8bc'; for (let i = 0; i < 128; i += 16) c.fillRect(i, 0, 2, 128);
  });
  ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping; ceilTex.repeat.set(hallW / 2, hallD / 2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallD), new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, DECK_Y + HALL.h, zc); g.add(ceil);
  const top = HALL.h - 0.15, bottom = HALL.h - 1.5;
  const truss = [box(0.12, 0.14, hallD, 0, top, 0), box(0.12, 0.14, hallD, 0, bottom, 0)];
  const panels = 12, pw = hallD / panels;
  for (let i = 0; i <= panels; i++) {
    const z = -hallD / 2 + i * pw;
    truss.push(box(0.07, top - bottom, 0.07, 0, (top + bottom) / 2, z));
    if (i < panels) {
      const diag = new THREE.BoxGeometry(0.06, Math.hypot(pw, top - bottom), 0.06);
      diag.rotateX((i % 2 ? 1 : -1) * Math.atan2(pw, top - bottom));
      diag.translate(0, (top + bottom) / 2, z + pw / 2);
      truss.push(diag);
    }
  }
  const trussGeo = mergeGeos(truss);
  const trussXs = [];
  for (let x = HALL.x0 + 2; x < HALL.x1 - 1; x += 4) trussXs.push(x);
  const trussMesh = new THREE.InstancedMesh(trussGeo, steel, trussXs.length);
  trussXs.forEach((x, i) => trussMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, DECK_Y, zc)));
  g.add(trussMesh);
  // LED fittings hanging under the trusses, over the pool.
  const lampGeo = mergeGeos([box(1.6, 0.08, 0.5, 0, 0, 0), box(0.02, 0.9, 0.02, -0.6, 0.45, 0), box(0.02, 0.9, 0.02, 0.6, 0.45, 0)]);
  const lamps = new THREE.InstancedMesh(lampGeo, steel, trussXs.length * 3);
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 0.42).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfffdf4 }), trussXs.length * 3);
  let li = 0;
  for (const x of trussXs) for (const z of [-4, 0, 4]) {
    const m = new THREE.Matrix4().makeTranslation(x, DECK_Y + bottom - 0.95, z);
    lamps.setMatrixAt(li, m);
    glow.setMatrixAt(li, new THREE.Matrix4().makeTranslation(x, DECK_Y + bottom - 1.0, z));
    li++;
  }
  g.add(lamps, glow);

  buildStands(g, { arena });

  // ---- Banners, flags and exit signs ----
  const banner = (text, sub, w, h, x, y, z, ry, bg = '#0f3b66', fg = '#ffffff') => {
    const tex = canvasTex(1024, 256, (c, cw, ch) => {
      c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#ff2e88'; c.fillRect(0, ch - 18, cw, 18);
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 96px system-ui, sans-serif'; c.fillText(text, cw / 2, sub ? ch * 0.4 : ch / 2, cw - 40);
      if (sub) { c.font = '48px system-ui, sans-serif'; c.fillStyle = '#9fd8ff'; c.fillText(sub, cw / 2, ch * 0.78, cw - 40); }
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x, y, z); m.rotation.y = ry; g.add(m);
  };
  banner('UNDERWATER HOCKEY', 'OCTOPUSH CHAMPIONSHIPS', 10, 2.5, 0, DECK_Y + 6.8, HALL.z0 + 0.05, 0);
  banner('AQUATIC CENTRE', '', 6, 1.2, -HALL.x1 + 0.03, DECK_Y + 6.4, zc, Math.PI / 2, '#123a52');
  banner('NO RUNNING ON DECK', '', 3.2, 0.6, HALL.x1 - 0.03, DECK_Y + 2.7, W / 2 + 1.5, -Math.PI / 2, '#ffffff', '#0f3b66');
  // Row of national-style flags along the back wall above the stands.
  const flagCols = [['#d62828', '#ffffff'], ['#1d4fa0', '#ffffff', '#d62828'], ['#008751', '#ffffff'], ['#000000', '#dd0000', '#ffce00'], ['#0055a4', '#ffffff', '#ef4135'], ['#00247d', '#cf142b'], ['#ffcd00', '#003f87']];
  flagCols.forEach((cols, i) => {
    const tex = canvasTex(96, 64, (c, w, h) => cols.forEach((col, k) => { c.fillStyle = col; c.fillRect(0, (k * h) / cols.length, w, h / cols.length + 1); }));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    m.position.set(-9 + i * 3, DECK_Y + 5.0, HALL.z0 + 0.06); g.add(m);
  });
  const exitTex = canvasTex(128, 48, (c) => { c.fillStyle = '#0a8a3a'; c.fillRect(0, 0, 128, 48); c.fillStyle = '#fff'; c.font = 'bold 30px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', 64, 25); });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ map: exitTex }));
    m.position.set(s * (HALL.x1 - 0.03), DECK_Y + 2.6, -W / 2 - 1.5); m.rotation.y = -s * Math.PI / 2; g.add(m);
  }

  // ---- Scoreboards on both end walls ----
  const sbFrame = mergeGeos([box(4.3, 1.5, 0.15, 0, 0, 0)]);
  for (const s of [-1, 1]) {
    const frame = new THREE.Mesh(sbFrame, steel);
    frame.position.set(s * (HALL.x1 - 0.1), DECK_Y + 3.6, zc * 0.3); frame.rotation.y = Math.PI / 2; g.add(frame);
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.25), new THREE.MeshBasicMaterial({ map: world.scoreboard.texture }));
    sb.position.set(s * (HALL.x1 - 0.19), DECK_Y + 3.6, zc * 0.3); sb.rotation.y = -s * Math.PI / 2; g.add(sb);
  }
  return g;
}

export { HALL, canvasTex, box, materials };
