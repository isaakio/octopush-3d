// Declarative list of everything on the Settings screen: which tab it lives in, how it's shown,
// and the help text. The Menus class renders these; adding a setting = one entry here plus a
// default in config/settings.js.
import { MATCH, PALETTES } from '../config/gameConfig.js';
import { BOT_DIFFICULTY } from '../config/botConfig.js';

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const TABS = [
  { id: 'general', label: 'General', blurb: 'Match rules, stamina and your stick hand.',
    icon: svg('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>') },
  { id: 'video', label: 'Video', blurb: 'Graphics quality, field of view, brightness, venue, time of day and weather.',
    icon: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>') },
  { id: 'camera', label: 'Camera', blurb: 'First or third person, puck cam and camera motion.',
    icon: svg('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>') },
  { id: 'interface', label: 'Interface', blurb: 'Name tags, outlines, radar and on-screen helpers.',
    icon: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 13h5M8 16h8"/>') },
  { id: 'audio', label: 'Audio', blurb: 'Volume of each kind of sound.',
    icon: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>') },
  { id: 'controls', label: 'Controls', blurb: 'Mouse, hold/toggle options and key bindings.',
    icon: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>') },
  { id: 'accessibility', label: 'Accessibility', blurb: 'Text size, contrast, colours, flashing, motion and game speed.',
    icon: svg('<circle cx="12" cy="4.5" r="2"/><path d="M4 8.5l8 1.8 8-1.8M12 10.3v4.2M12 14.5l-3.5 6M12 14.5l3.5 6"/>') },
];

const pct = v => `${Math.round(v * 100)}%`;
const times = v => `${Number(v).toFixed(2).replace(/0$/, '')}×`;

// type: toggle | seg | range | palette.  tabs: first one is the "home" tab, the rest show a copy.
export const SETTINGS = [
  // ---- General ----
  { key: 'handedness', tabs: ['general'], type: 'seg', label: 'Stick hand', desc: 'Which hand holds your stick.', options: [['right', 'Right'], ['left', 'Left']] },
  { key: 'difficulty', tabs: ['general'], type: 'seg', label: 'Bot difficulty', desc: 'Bot reactions, passing, decisions, shot power and breath management.',
    options: Object.entries(BOT_DIFFICULTY).map(([k, v]) => [k, v.label]) },
  { key: 'halfMinutes', tabs: ['general'], type: 'seg', label: 'Half length', desc: 'Official CMAS halves are 15 minutes.', options: MATCH.halfMinuteOptions.map(m => [m, `${m} min`]) },
  { key: 'barging', tabs: ['general'], type: 'toggle', label: 'Barging fouls', desc: 'Charging into the puck carrier is a foul (CMAS 16.3.8).' },
  { key: 'unlimitedBreath', tabs: ['general', 'accessibility'], type: 'seg', label: 'Unlimited breath & stamina',
    desc: 'Never run out of air or get tired. "Everyone" includes the bots, who then stay on the bottom.', options: [['off', 'Off'], ['you', 'You only'], ['all', 'Everyone']] },
  { key: 'staminaRecovery', tabs: ['general', 'accessibility'], type: 'range', min: 0.25, max: 3, step: 0.25, fmt: times, label: 'Stamina recovery', desc: 'How fast stamina comes back, for every player.' },
  { key: 'trainingBreath', tabs: ['general'], type: 'toggle', label: 'Breath & stamina in training', desc: 'Turn off to practise skills without surfacing.' },

  // ---- Video ----
  { key: 'graphics', tabs: ['video'], type: 'seg', label: 'Graphics quality', desc: 'Low turns off shadows and caustics and lowers the resolution, for slower computers.', options: [['high', 'High'], ['low', 'Low']] },
  { key: 'fov', tabs: ['video'], type: 'range', min: 65, max: 110, step: 1, fmt: v => `${v}°`, label: 'Field of view', desc: 'Wider shows more of the pool around you.' },
  { key: 'brightness', tabs: ['video', 'accessibility'], type: 'range', min: 0.6, max: 1.6, step: 0.05, fmt: pct, label: 'Brightness', desc: 'Makes the pool and players lighter or darker.' },
  { key: 'venue', tabs: ['video'], type: 'seg', label: 'Venue', desc: 'Where you play. The pool is the same size everywhere.', options: [['indoor', 'Aquatic centre'], ['arena', 'Championship arena'], ['outdoor', 'Outdoor pool']] },
  { key: 'timeOfDay', tabs: ['video'], type: 'seg', label: 'Time of day', desc: 'Outdoors this changes the sky and lighting; indoors, the view through the windows.', options: [['day', 'Day'], ['evening', 'Evening'], ['night', 'Night']] },
  { key: 'weather', tabs: ['video'], type: 'seg', label: 'Weather', desc: 'Outdoor pool only. Rain adds falling drops, ripples and the sound of rain.', options: [['sunny', 'Sunny'], ['cloudy', 'Cloudy'], ['rain', 'Rain']] },
  { key: 'maskFrame', tabs: ['video'], type: 'toggle', label: 'Dive mask frame', desc: 'Mask edges around the first-person view.' },

  // ---- Camera ----
  { key: 'cameraMode', tabs: ['camera'], type: 'seg', label: 'Camera', desc: 'Switch in game with {toggleView}.', options: [['first', 'First person'], ['third', 'Third person']] },
  { key: 'puckCam', tabs: ['camera'], type: 'toggle', label: 'Puck cam', desc: 'Third-person camera stays on the puck. Switch in game with {puckCam}.' },
  { key: 'cameraDistance', tabs: ['camera'], type: 'range', min: 1.5, max: 4.5, step: 0.1, fmt: v => `${Number(v).toFixed(1)} m`, label: 'Camera distance', desc: 'How far behind you the third-person camera sits.' },
  { key: 'motionComfort', tabs: ['camera', 'accessibility'], type: 'toggle', label: 'Motion comfort', desc: 'Removes head bob, camera sway and lean. Smoother camera. Helps with motion sickness.' },

  // ---- Interface ----
  { key: 'nameTags', tabs: ['interface'], type: 'toggle', label: 'Name tags', desc: 'Position and name above each player.' },
  { key: 'tagSize', tabs: ['interface', 'accessibility'], type: 'range', min: 0.5, max: 2.5, step: 0.1, fmt: times, label: 'Name tag size' },
  { key: 'outlines', tabs: ['interface'], type: 'toggle', label: 'Coloured outlines', desc: 'Outline players in team colours (see Colour palette).' },
  { key: 'radar', tabs: ['interface'], type: 'toggle', label: 'Pool radar', desc: 'Mini-map of the pool in the top-right corner.' },
  { key: 'shotPreview', tabs: ['interface'], type: 'toggle', label: 'Shot trajectory preview', desc: 'Dotted arc with distance and height while charging a shot.' },
  { key: 'controlsHint', tabs: ['interface'], type: 'toggle', label: 'Controls reminder', desc: 'Key list in the bottom-right corner. Show or hide in game with {help}.' },
  { key: 'hudScale', tabs: ['interface', 'accessibility'], type: 'range', min: 0.75, max: 1.75, step: 0.05, fmt: pct, label: 'HUD size', desc: 'Scoreboard, breath and stamina bars, messages, radar.' },
  { key: 'crosshairScale', tabs: ['interface', 'accessibility'], type: 'range', min: 0.5, max: 2.5, step: 0.1, fmt: times, label: 'Crosshair size' },
  { key: 'markerScale', tabs: ['interface', 'accessibility'], type: 'range', min: 0.75, max: 2, step: 0.05, fmt: times, label: 'Puck marker size', desc: 'The pink ring or arrow that points to the puck.' },

  // ---- Audio ----
  { key: 'muted', tabs: ['audio'], type: 'toggle', invert: true, label: 'Sound', desc: 'Mute or unmute everything. {mute} in game.' },
  { key: 'masterVolume', tabs: ['audio'], type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, label: 'Master volume' },
  { key: 'musicVolume', tabs: ['audio'], type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, label: 'Music' },
  { key: 'sfxVolume', tabs: ['audio'], type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, label: 'Effects', desc: 'Puck, sticks, splashes, buzzer, breathing.' },
  { key: 'ambienceVolume', tabs: ['audio'], type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, label: 'Ambience', desc: 'Underwater hum and the hall.' },
  { key: 'crowdVolume', tabs: ['audio'], type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, label: 'Crowd' },
  { key: 'uiVolume', tabs: ['audio'], type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, label: 'Interface', desc: 'Menu clicks.' },

  // ---- Controls ----
  { key: 'mouseSensitivity', tabs: ['controls'], type: 'range', min: 0.2, max: 3, step: 0.1, fmt: times, label: 'Mouse sensitivity' },
  { key: 'invertY', tabs: ['controls'], type: 'toggle', label: 'Invert mouse Y', desc: 'Move the mouse up to look down.' },
  { key: 'invertWheel', tabs: ['controls'], type: 'toggle', label: 'Invert scroll wheel', desc: 'Scroll down to raise your shot height instead of up.' },
  { key: 'toggleSprint', tabs: ['controls', 'accessibility'], type: 'toggle', label: 'Tap to sprint', desc: 'Press {sprint} once to sprint, again to stop, instead of holding it.' },
  { key: 'toggleCharge', tabs: ['controls', 'accessibility'], type: 'toggle', label: 'Click to charge shots', desc: 'Click the shoot button to start charging, click again to shoot, instead of holding it.' },

  // ---- Accessibility ----
  { key: 'uiScale', tabs: ['accessibility'], type: 'range', min: 0.85, max: 1.6, step: 0.05, fmt: pct, label: 'Menu text size', desc: 'Size of text and buttons in the menus.' },
  { key: 'highContrast', tabs: ['accessibility'], type: 'toggle', label: 'High contrast', desc: 'Solid panels, brighter text, thicker outlines on bars and buttons.' },
  { key: 'colorPalette', tabs: ['accessibility'], type: 'palette', label: 'Colour palette', desc: 'Colours for team-mates and opponents (tags, outlines, radar).' },
  { key: 'reduceFlashing', tabs: ['accessibility'], type: 'toggle', label: 'Reduce flashing', desc: 'No pulsing warnings, screen splashes or animated pop-ups.' },
  { key: 'gameSpeed', tabs: ['accessibility'], type: 'range', min: 0.5, max: 1, step: 0.05, fmt: pct, label: 'Game speed', desc: 'Slows the whole game down to give you more time to react.' },
];

export const PALETTE_OPTIONS = Object.entries(PALETTES);
