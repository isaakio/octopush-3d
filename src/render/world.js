// The pool: tiled tank, CMAS markings, steel goals, water surface, deck, lighting, underwater
// fog and animated caustics. The surroundings (indoor hall, arena, outdoor pool) and their
// lighting come from venue.js and can be swapped at any time (setEnvironment).
import * as THREE from 'three';
import { POOL } from '../config/gameConfig.js';
import { tileTexture, scoreboardTexture } from './textures.js';
import { buildDeck } from './hall.js';
import { buildVenue } from './venue.js';

const L = POOL.length, W = POOL.width, D = POOL.depth;
const DECK_Y = D + 0.3; // deck is 30 cm above the water line

// Shared uniforms so every patched material animates together.
export const waterUniforms = {
  uTime: { value: 0 },
  uCaustics: { value: 1 },
  uRain: { value: 0 },   // raindrop ripples on the surface
};

// Classic iterative water-caustic pattern (cheap, no textures).
const CAUSTIC_GLSL = /* glsl */`
uniform float uTime;
uniform float uCaustics;
varying vec3 vWorldPosC;
float causticPattern(vec2 p, float t) {
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
`;

/** Adds animated caustic light to a standard material (used for underwater tiles). */
function addCaustics(material, strength = 0.35) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uCaustics = waterUniforms.uCaustics;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosC;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldPosC = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CAUSTIC_GLSL)
      .replace('#include <fog_fragment>', `
        if (uCaustics > 0.5 && vWorldPosC.y < ${D.toFixed(2)}) {
          vec2 cp = vec2(vWorldPosC.x + vWorldPosC.y * 0.4, vWorldPosC.z + vWorldPosC.y * 0.4) * 0.9 - 250.0;
          float ca = causticPattern(cp, uTime * 0.55);
          gl_FragColor.rgb += vec3(0.75, 0.95, 1.0) * clamp(ca, 0.0, 1.2) * ${strength.toFixed(2)};
        }
        #include <fog_fragment>`);
  };
  material.customProgramCacheKey = () => 'caustics' + strength;
  return material;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.underwaterFog = new THREE.FogExp2(0x176a82, 0.078);
    this.airFog = new THREE.FogExp2(0xbfd2da, 0.012);
    this.underwaterBg = new THREE.Color(0x176a82);
    this.airBg = new THREE.Color(0xbfd2da);
    this.scoreboard = scoreboardTexture(); // shared by every venue (the match draws on it)
    this.build();
    this.setEnvironment({});
  }

  /** Venue + time of day + weather. Rebuilds the surroundings only when something changed. */
  setEnvironment({ venue = 'indoor', time = 'day', weather = 'sunny' }) {
    const key = [venue, time, weather].join('|');
    if (key === this.envKey) return;
    this.envKey = key;
    if (this.venue) {
      this.group.remove(this.venue.group);
      this.venue.group.traverse(o => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material || [])) { if (m.map && m.map !== this.scoreboard.texture) m.map.dispose(); m.dispose(); }
      });
    }
    this.venue = buildVenue(this, { venue, time, weather });
    this.group.add(this.venue.group);
    const e = this.env = this.venue.env;
    this.airBg.setHex(e.airBg);
    this.airFog.color.setHex(e.airFog); this.airFog.density = e.airFogDensity;
    this.underwaterBg.setHex(e.uwFog);
    this.underwaterFog.color.setHex(e.uwFog); this.underwaterFog.density = e.uwFogDensity;
    // Directional light: 15 m from the pool centre along the preset direction.
    const d = new THREE.Vector3(...e.sunPos).normalize();
    this.sun.position.copy(d.multiplyScalar(18));
    waterUniforms.uRain.value = e.rain;
    if (this.quality) this.setQuality(this.quality); // new meshes need the shadow settings
  }

  build() {
    const g = this.group;

    // ---- Pool tank --------------------------------------------------------
    const floorTex = tileTexture({ base: '#c4e2ec', grout: '#8fb3be', tiles: 8 });
    floorTex.repeat.set(L / 2, W / 2); // 25 cm tiles
    const floorMat = addCaustics(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0 }), 0.28);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);

    const wallTex = tileTexture({ base: '#c8e2ea', grout: '#9dbcc5', tiles: 8 });
    const wallMat = addCaustics(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.5 }), 0.25);
    const wallH = DECK_Y;
    const mkWall = (w, x, z, ry) => {
      const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set(w / 2, wallH / 2);
      const m = wallMat.clone(); m.map = t; addCaustics(m, 0.25);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), m);
      mesh.position.set(x, wallH / 2, z); mesh.rotation.y = ry; mesh.receiveShadow = true;
      g.add(mesh);
    };
    mkWall(L, 0, -W / 2, 0);
    mkWall(L, 0, W / 2, Math.PI);
    mkWall(W, -L / 2, 0, Math.PI / 2);
    mkWall(W, L / 2, 0, -Math.PI / 2);

    // Dark tile band at the waterline (common in real pools, helps judge depth).
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x1d4f73, roughness: 0.4 });
    const band = (w, x, z, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.15), bandMat);
      m.position.set(x, D - 0.05, z); m.rotation.y = ry; g.add(m);
    };
    band(L, 0, -W / 2 + 0.002, 0); band(L, 0, W / 2 - 0.002, Math.PI);
    band(W, -L / 2 + 0.002, 0, Math.PI / 2); band(W, L / 2 - 0.002, 0, -Math.PI / 2);

    this.buildMarkings();
    this.buildGoals();
    this.buildSurface();
    this.buildHall();
    this.buildLights();
  }

  // CMAS markings: centre spot, 3 m goal arcs (solid), 6 m penalty arcs (dotted),
  // penalty spots, 1 m corner arcs. Plus dark lane stripes typical of a real pool.
  buildMarkings() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x14233a, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    const laneMat = new THREE.MeshStandardMaterial({ color: 0x21406a, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 });
    const add = (geom, x, z, m = mat, rot = 0) => {
      const mesh = new THREE.Mesh(geom, m);
      mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = rot;
      mesh.position.set(x, 0.002, z); mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    // Lane stripes (along the length, stopping 2 m from each end with a T).
    for (const z of [-5, -2.5, 0, 2.5, 5]) {
      add(new THREE.PlaneGeometry(L - 4, 0.25), 0, z, laneMat);
      for (const e of [-1, 1]) add(new THREE.PlaneGeometry(0.25, 1.0), e * (L / 2 - 2), z, laneMat);
    }
    add(new THREE.CircleGeometry(0.2, 24), 0, 0);
    for (const e of [-1, 1]) {
      const cx = e * L / 2;
      // Arc facing into the pool: thetaStart so the half-ring opens away from the wall.
      const start = e > 0 ? Math.PI / 2 : -Math.PI / 2;
      add(new THREE.RingGeometry(POOL.goalAreaRadius - 0.05, POOL.goalAreaRadius + 0.05, 48, 1, start, Math.PI), cx, 0);
      // Dotted 6 m arc.
      const dots = 28;
      for (let i = 0; i <= dots; i += 1) {
        if (i % 2) continue;
        const a0 = start + (i / dots) * Math.PI;
        add(new THREE.RingGeometry(POOL.penaltyAreaRadius - 0.05, POOL.penaltyAreaRadius + 0.05, 3, 1, a0, Math.PI / dots), cx, 0);
      }
      add(new THREE.CircleGeometry(0.12, 16), cx - e * POOL.goalAreaRadius, 0); // penalty spot
      // Corner arcs (1 m).
      for (const s of [-1, 1]) {
        const cz = s * W / 2;
        // Ring angle θ maps to world (cos θ, -sin θ) after the -90° X rotation; point inwards.
        const a = Math.atan2(s, -e);
        add(new THREE.RingGeometry(POOL.cornerRadius - 0.04, POOL.cornerRadius + 0.04, 16, 1, a - Math.PI / 4, Math.PI / 2), cx, cz);
      }
    }
  }

  // Steel goal troughs (CMAS: 3.36 m frame, 3 m trough, 120 mm deep, 180 mm high, 1:9 ramp).
  buildGoals() {
    const steel = new THREE.MeshStandardMaterial({ color: 0xaeb8bf, metalness: 0.85, roughness: 0.32 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111111 });
    const len = POOL.goalFrameLength, h = POOL.goalHeight, dep = POOL.goalDepth;
    for (const e of [-1, 1]) {
      const goal = new THREE.Group();
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.02, h + 0.02, len), steel);
      back.position.set(-0.01, (h + 0.02) / 2, 0);
      const bottom = new THREE.Mesh(new THREE.BoxGeometry(dep + 0.02, 0.012, len), steel);
      bottom.position.set(-(dep + 0.02) / 2, 0.006, 0);
      // Front lip and ramp (1:9 slope rising 20 mm).
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, len), steel);
      lip.position.set(-dep - 0.006, 0.015, 0);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.006, len), steel);
      ramp.position.set(-dep - 0.012 - 0.09, 0.011, 0);
      ramp.rotation.z = -Math.atan(1 / 9);
      const top = new THREE.Mesh(new THREE.BoxGeometry(dep + 0.04, 0.012, len), steel);
      top.position.set(-(dep + 0.04) / 2, h + 0.02, 0);
      goal.add(back, bottom, lip, ramp, top);
      // End brackets and the two vertical lines marking the 3 m limits.
      for (const s of [-1, 1]) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(dep + 0.03, h + 0.03, 0.012), steel);
        plate.position.set(-(dep + 0.03) / 2, (h + 0.03) / 2, s * len / 2);
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.004, h, 0.03), dark);
        line.position.set(-0.022, h / 2, s * POOL.goalWidth / 2);
        goal.add(plate, line);
      }
      goal.traverse(o => { o.castShadow = false; o.receiveShadow = true; });
      goal.position.set(e * L / 2, 0, 0);
      goal.rotation.y = e > 0 ? 0 : Math.PI;
      this.group.add(goal);
    }
  }

  buildSurface() {
    const geo = new THREE.PlaneGeometry(L, W, 50, 30);
    geo.rotateX(-Math.PI / 2);
    const waveVertex = (shader) => {
      shader.uniforms.uTime = waterUniforms.uTime;
      shader.uniforms.uRain = waterUniforms.uRain;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uRain;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.y += sin(position.x * 1.7 + uTime * 1.3) * 0.018 + cos(position.z * 2.1 + uTime * 1.1) * 0.014;
          transformed.y += uRain * 0.008 * sin(position.x * 23.0 + uTime * 9.0) * cos(position.z * 19.0 - uTime * 8.0);`);
    };
    // Seen from above: glassy, partly see-through.
    const topMat = new THREE.MeshStandardMaterial({
      color: 0x2f9fb9, transparent: true, opacity: 0.55, roughness: 0.08, metalness: 0.3, depthWrite: false,
    });
    topMat.onBeforeCompile = waveVertex;
    // Seen from below: bright, shimmering underside (the "mirror" ceiling of the pool).
    const botMat = new THREE.MeshBasicMaterial({ color: 0x9fe6f2, transparent: true, opacity: 0.8, side: THREE.BackSide, depthWrite: false });
    botMat.onBeforeCompile = (shader) => {
      waveVertex(shader);
      shader.uniforms.uCaustics = waterUniforms.uCaustics;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosC;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldPosC = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + CAUSTIC_GLSL)
        .replace('#include <fog_fragment>', `
          float sh = causticPattern(vWorldPosC.xz * 0.7 - 250.0, uTime * 0.7);
          gl_FragColor.rgb += vec3(0.5, 0.7, 0.75) * clamp(sh, 0.0, 1.0) * 0.5;
          #include <fog_fragment>`);
    };
    botMat.customProgramCacheKey = () => 'surface-bottom';
    this.surfaceTop = new THREE.Mesh(geo, topMat);
    this.surfaceBottom = new THREE.Mesh(geo, botMat);
    this.surfaceTop.position.y = this.surfaceBottom.position.y = D;
    this.surfaceTop.renderOrder = 2;
    this.surfaceBottom.renderOrder = 2;
    this.group.add(this.surfaceTop, this.surfaceBottom);
  }

  // Deck, gutters, sub areas, flags, ladders (the same in every venue): see hall.js.
  buildHall() { buildDeck(this); }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xdff6ff, 0x2a6d7c, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.5);
    this.sun.position.set(3, 12, 4);
    this.sun.target.position.set(0, 0, 0);
    const sc = this.sun.shadow.camera;
    sc.left = -L / 2 - 1; sc.right = L / 2 + 1; sc.top = W / 2 + 1; sc.bottom = -W / 2 - 1;
    sc.near = 1; sc.far = 40;
    this.sun.shadow.mapSize.set(2048, 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
  }

  setQuality(q) {
    this.quality = q;
    const high = q === 'high';
    this.sun.castShadow = high;
    this.renderer.shadowMap.enabled = high;
    waterUniforms.uCaustics.value = high ? 1 : 0;
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 1) * 0.75);
    // Materials need recompiling when shadows toggle.
    this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }

  /** Switches between underwater and above-water look depending on the camera height. */
  update(dt, cameraY, cameraPos = null) {
    waterUniforms.uTime.value += dt;
    const e = this.env;
    if (this.venue.rain && cameraPos) this.venue.rain.update(dt, cameraPos);
    const under = cameraY < D;
    this.scene.fog = under ? this.underwaterFog : this.airFog;
    this.scene.background = under ? this.underwaterBg : this.airBg;
    this.surfaceTop.visible = !under;
    this.surfaceBottom.visible = under;
    // Underwater: light is filtered blue-green and dimmer (red is absorbed first).
    this.hemi.intensity = under ? e.uwHemi : e.hemi;
    this.hemi.color.setHex(under ? e.uwHemiSky : e.hemiSky);
    this.hemi.groundColor.setHex(under ? e.uwHemiGround : e.hemiGround);
    this.sun.intensity = under ? e.uwSun : e.sun;
    this.sun.color.setHex(under ? e.uwSunColor : e.sunColor);
    this.isUnderwater = under;
  }
}

export { DECK_Y };
