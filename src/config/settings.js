// Player-facing settings (changed in the Settings menu, saved in the browser).
import { MATCH } from './gameConfig.js';

const KEY = 'octopush.settings.v1';

export const DEFAULT_SETTINGS = {
  fov: 88,               // degrees (vertical). Wide by default to help find the puck.
  maskFrame: true,       // dive-mask frame overlay
  motionComfort: false,  // true = no head bob / camera sway
  graphics: 'high',      // 'high' | 'low'
  handedness: 'right',
  mouseSensitivity: 1.0,
  invertY: false,
  nameTags: true,
  outlines: true,
  radar: true,
  difficulty: 'medium',
  halfMinutes: MATCH.defaultHalfMinutes,
  trainingBreath: true,  // breath & stamina active in training
  humanTeam: 0,          // 0 = White, 1 = Black
  barging: true,         // barging fouls on/off
  tagSize: 1.0,          // name tag size multiplier
  staminaRecovery: 1.0,  // stamina recovery speed multiplier (all players)
  cameraMode: 'first',   // 'first' | 'third' (V in game)
  masterVolume: 0.8,     // sound (0..1)
  sfxVolume: 1.0,
  ambienceVolume: 0.7,
  crowdVolume: 0.7,
  uiVolume: 0.6,
  musicVolume: 0.5,
  muted: false,          // M in game
  puckCam: false,        // third person: camera locked on the puck (Y in game)
  cameraDistance: 2.6,   // third person distance behind you (m)
  brightness: 1.0,       // exposure multiplier
  shotPreview: true,     // dotted trajectory while charging a shot
  controlsHint: true,    // controls reminder in the corner (H in game)
  // Accessibility
  uiScale: 1.0,          // menu text/button size
  hudScale: 1.0,         // HUD widget size
  crosshairScale: 1.0,
  markerScale: 1.0,      // puck / target marker size
  highContrast: false,   // opaque panels, stronger outlines, brighter text
  reduceFlashing: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, // no pulsing/flashing warnings or screen splashes (follows the OS setting by default)
  colorPalette: 'default', // team-mate / opponent colours (see PALETTES)
  gameSpeed: 1.0,        // simulation speed (slower = more time to react)
  toggleSprint: false,   // tap to sprint instead of hold
  toggleCharge: false,   // click to start charging, click again to shoot
  invertWheel: false,    // scroll down = higher shots
  unlimitedBreath: 'off', // 'off' | 'you' | 'all': never run out of breath or stamina
  venue: 'indoor',       // 'indoor' | 'arena' | 'outdoor'
  timeOfDay: 'day',      // 'day' | 'evening' | 'night'
  weather: 'sunny',      // 'sunny' | 'cloudy' | 'rain' (outdoor pool only)
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* storage unavailable */ }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

// Best scores for training drills.
const BEST_KEY = 'octopush.best.v1';
export function loadBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch { return {}; }
}
export function saveBest(b) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* ignore */ }
}
