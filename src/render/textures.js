// Procedural canvas textures (no image assets needed).
import * as THREE from 'three';

function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Square ceramic tiles with grout and slight colour variation. `tiles` per texture edge. */
export function tileTexture({ base = '#cfe6ee', grout = '#9fbcc6', tiles = 8, variation = 10, size = 512 } = {}) {
  return canvasTex(size, size, (g, w) => {
    const s = w / tiles;
    g.fillStyle = grout; g.fillRect(0, 0, w, w);
    const col = new THREE.Color(base);
    for (let i = 0; i < tiles; i++) for (let j = 0; j < tiles; j++) {
      const c = col.clone().offsetHSL(0, 0, (Math.random() - 0.5) * variation / 255);
      g.fillStyle = `#${c.getHexString()}`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      // soft glaze highlight
      const grd = g.createLinearGradient(i * s, j * s, i * s + s, j * s + s);
      grd.addColorStop(0, 'rgba(255,255,255,0.08)');
      grd.addColorStop(1, 'rgba(0,0,0,0.04)');
      g.fillStyle = grd; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  });
}

/** Scoreboard canvas used on the hall wall. Returns { texture, draw(text lines) }. */
export function scoreboardTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let last = '';
  function draw(left, mid, right, sub = '') {
    const key = left + mid + right + sub;
    if (key === last) return; // only re-upload the texture when the text changes
    last = key;
    g.fillStyle = '#0b0d10'; g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#333'; g.lineWidth = 6; g.strokeRect(3, 3, 506, 154);
    g.font = 'bold 64px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f5f5f5'; g.fillText(left, 110, 72);
    g.fillStyle = '#ffb000'; g.fillText(mid, 256, 72);
    g.fillStyle = '#f5f5f5'; g.fillText(right, 402, 72);
    g.font = 'bold 28px monospace'; g.fillStyle = '#7fdcff'; g.fillText(sub, 256, 132);
    tex.needsUpdate = true;
  }
  draw('0', '5:00', '0', 'WHITE  v  BLACK');
  return { texture: tex, draw };
}

/** Name tag: position as the title, "#number name" underneath, optional PUCK / FIGHT badge. */
export function labelTexture(title, sub, color, badge = '') {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 128;
  const g = c.getContext('2d');
  const hot = badge === 'PUCK' ? '#7dffb0' : badge === 'FIGHT' ? '#ffe066' : null;
  g.fillStyle = hot ? 'rgba(0,0,0,0.7)' : 'rgba(0,0,0,0.55)';
  roundRect(g, 6, 6, 372, 116, 20); g.fill();
  g.strokeStyle = hot || color; g.lineWidth = hot ? 10 : 6; roundRect(g, 6, 6, 372, 116, 20); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.font = 'bold 50px system-ui, sans-serif';
  g.fillText(title, 192, 48, 350);
  g.fillStyle = '#fff'; g.font = '30px system-ui, sans-serif';
  g.fillText(sub, 192, 96, 340);
  if (hot) {
    g.fillStyle = hot; roundRect(g, 282, 76, 92, 40, 12); g.fill();
    g.fillStyle = '#111'; g.font = 'bold 24px system-ui, sans-serif'; g.fillText(badge, 328, 97);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Banner for the substitution bench, e.g. "WHITE SUBSTITUTES". */
export function bannerTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(6, 6, 1012, 116);
  g.fillStyle = fg; g.font = 'bold 72px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
