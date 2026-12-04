// All key bindings live here. Values are KeyboardEvent.code strings
// (see https://developer.mozilla.org/docs/Web/API/UI_Events/Keyboard_event_code_values).
// Each action can have several keys. These are the defaults: players can rebind them in Settings > Controls (saved in the browser).

export const KEYBINDINGS = {
  forward:    ['KeyW', 'ArrowUp'],
  back:       ['KeyS', 'ArrowDown'],
  left:       ['KeyA', 'ArrowLeft'],
  right:      ['KeyD', 'ArrowRight'],
  rise:       ['Space'],
  dive:       ['KeyC'],            // (don't bind Ctrl: Ctrl+W closes the browser tab)
  sprint:     ['ShiftLeft', 'ShiftRight'],
  surface:    ['KeyR'],            // swim straight up to breathe
  curlLeft:   ['KeyQ'],            // curl: pivot 180° left around the puck, keeping it on the stick
  curlRight:  ['KeyE'],            // curl right
  substitute: ['KeyT'],            // request substitution / come back on
  pause:      ['Escape', 'KeyP'],
  help:       ['KeyH'],            // toggle the in-game controls reminder
  callPass:   ['KeyF'],            // "I'm open! Pass to me!"
  toggleView: ['KeyV'],            // first person <-> third person
  mute:       ['KeyM'],            // sound on/off
  puckCam:    ['KeyY'],            // third person: lock the camera on the puck (like Rocket League's ball cam)
  loftUp:     ['KeyX'],            // shot height up (same as scrolling up)
  loftDown:   ['KeyZ'],            // shot height down (same as scrolling down)
};

// Mouse buttons: 0 = left, 1 = middle, 2 = right.
export const MOUSE_BINDINGS = {
  pass: 0,   // click: push-pass along the floor towards where you look
  shoot: 2,  // hold to charge, release to flick/shoot
};

// Human-readable descriptions for the Controls screen.
export const ACTION_LABELS = {
  forward: 'Swim forward (in the direction you look)',
  back: 'Swim backward',
  left: 'Strafe left',
  right: 'Strafe right',
  rise: 'Rise',
  dive: 'Dive',
  sprint: 'Sprint (uses more breath and stamina)',
  surface: 'Surface to breathe',
  curlLeft: 'Curl left (pivot around the puck, keep it)',
  curlRight: 'Curl right',
  substitute: 'Request substitution / return to play',
  pause: 'Pause',
  help: 'Show / hide controls reminder',
  callPass: 'Call for the puck ("I\'m open! Pass!")',
  toggleView: 'Switch first / third person camera',
  mute: 'Sound on / off',
  puckCam: 'Puck cam on/off (third person camera looks at the puck)',
  loftUp: 'Shot height up (or scroll up)',
  loftDown: 'Shot height down (or scroll down)',
};

export const MOUSE_LABELS = ['Left click', 'Middle click', 'Right click', 'Mouse 4', 'Mouse 5'];

// ---- rebinding (Settings > Controls) -----------------------------------------
const STORE = 'octopush.keys.v1';
export const DEFAULT_KEYBINDINGS = JSON.parse(JSON.stringify(KEYBINDINGS));
export const DEFAULT_MOUSE_BINDINGS = { ...MOUSE_BINDINGS };
// Keys that can't be bound: browser shortcuts (Ctrl+W closes the tab) and menu navigation.
export const RESERVED_KEYS = ['ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight', 'AltLeft', 'AltRight', 'Tab', 'F5', 'F11', 'F12'];

(function loadBindings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (!saved) return;
    for (const a of Object.keys(KEYBINDINGS)) if (Array.isArray(saved.keys?.[a])) KEYBINDINGS[a] = saved.keys[a].filter(Boolean);
    for (const a of Object.keys(MOUSE_BINDINGS)) if (Number.isInteger(saved.mouse?.[a])) MOUSE_BINDINGS[a] = saved.mouse[a];
  } catch { /* storage unavailable */ }
})();

export function saveBindings() {
  try { localStorage.setItem(STORE, JSON.stringify({ keys: KEYBINDINGS, mouse: MOUSE_BINDINGS })); } catch { /* ignore */ }
}
export function resetBindings() {
  for (const a of Object.keys(KEYBINDINGS)) KEYBINDINGS[a] = [...DEFAULT_KEYBINDINGS[a]];
  Object.assign(MOUSE_BINDINGS, DEFAULT_MOUSE_BINDINGS);
  saveBindings();
}
/** Binds code to action's slot (0 = main, 1 = alternate). A key already used by another action
 *  is swapped over to it, so no key does two things. Returns that other action's name, if any. */
export function rebindKey(action, slot, code) {
  const list = KEYBINDINGS[action];
  const old = list[slot];
  let swapped = null;
  for (const [a, codes] of Object.entries(KEYBINDINGS)) {
    const i = codes.indexOf(code);
    if (i < 0 || (a === action && i === slot)) continue;
    if (a === action) { codes.splice(i, 1); if (i < slot) slot--; } // was in this action's other slot
    else { swapped = a; if (old) codes[i] = old; else codes.splice(i, 1); }
  }
  if (slot < list.length) list[slot] = code; else list.push(code);
  saveBindings();
  return swapped;
}
export function clearKey(action, slot) {
  KEYBINDINGS[action].splice(slot, 1);
  saveBindings();
}
/** Mouse button for pass/shoot; if the other action used that button, they swap. */
export function rebindMouse(action, button) {
  for (const a of Object.keys(MOUSE_BINDINGS)) if (a !== action && MOUSE_BINDINGS[a] === button) MOUSE_BINDINGS[a] = MOUSE_BINDINGS[action];
  MOUSE_BINDINGS[action] = button;
  saveBindings();
}

const KEY_NAMES = {
  ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt',
  Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps Lock',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\', IntlBackslash: '\\',
};
export function keyLabel(code) {
  if (!code) return '—';
  return KEY_NAMES[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
}
/** Short label of the mouse button bound to an action ('LMB', 'RMB', ...). */
export function mouseShort(action) { return ['LMB', 'MMB', 'RMB', 'M4', 'M5'][MOUSE_BINDINGS[action]] || '?'; }
