// Menu screens: main, match setup, training, settings (tabbed), pause, results.
import {
  KEYBINDINGS, MOUSE_BINDINGS, ACTION_LABELS, MOUSE_LABELS, RESERVED_KEYS,
  keyLabel, rebindKey, clearKey, rebindMouse, resetBindings,
} from '../config/keybindings.js';
import { DEFAULT_SETTINGS } from '../config/settings.js';
import { TEAM_COLORS } from '../config/gameConfig.js';
import { DRILLS } from '../modes/drills.js';
import { TABS, SETTINGS, PALETTE_OPTIONS } from './settingsSchema.js';
import { teamScreens } from './teamsScreen.js';

const TEAM_ACTS = ['teamSide', 'teamSel', 'formation', 'pField', 'playerRandom', 'teamRandom', 'yourSlot', 'oppFormation', 'myFormation'];

export class Menus {
  constructor(root, game) {
    this.game = game;
    this.root = document.createElement('div');
    root.appendChild(this.root);
    this.settingsTab = 'general';
    this.search = '';
    this.capture = null;     // key rebinding in progress: { action, slot } or { action, mouse: true }
    this.bindNote = '';
    // Registered before the game's own listeners, so menu keys (Esc = back) win.
    window.addEventListener('keydown', e => this.onMenuKey(e), true);
    window.addEventListener('mousedown', e => this.onCaptureMouse(e), true);
    window.addEventListener('click', e => {
      if (this.swallowClick) { this.swallowClick = false; e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('contextmenu', e => { if (this.capture?.mouse || this.swallowClick) e.preventDefault(); }, true);
  }

  get settings() { return this.game.settings; }

  hide() { this.root.innerHTML = ''; this.current = null; this.capture = null; }

  show(name, data) {
    // Keep focus, scroll position and search when a screen is redrawn after a change.
    const same = this.current === name;
    const focusId = same ? document.activeElement?.dataset?.fid : null;
    const scroll = same ? this.root.querySelector('.settings-body')?.scrollTop : 0;
    if (!same) { this.capture = null; this.bindNote = ''; }
    this.current = name;
    this.data = data;
    const html = this[name](data);
    const transparent = ['pause', 'drillStats', 'results'].includes(name) ? ' transparent' : '';
    const wide = name === 'settingsScreen' || name === 'teams' ? ' wide' : '';
    this.root.innerHTML = `<div class="screen${transparent}"><div class="panel${wide}" role="dialog" aria-modal="true" aria-label="${name === 'settingsScreen' ? 'Settings' : 'Menu'}">${html}</div></div>`;
    this.root.querySelectorAll('[data-act]').forEach(b => {
      b.addEventListener('click', e => {
        e.stopPropagation();
        this.game.audio?.init();
        this.game.audio?.uiClick();
        this.act(b.dataset.act, b.dataset.arg);
      });
      b.addEventListener('mouseenter', () => this.game.audio?.uiHover());
    });
    this.bindSettingsControls();
    if (name === 'teams') this.bindTeamControls();
    if (name === 'settingsScreen') {
      this.applySearch();
      const body = this.root.querySelector('.settings-body');
      if (body && scroll) body.scrollTop = scroll;
    }
    const f = focusId && this.root.querySelector(`[data-fid="${focusId}"]`);
    if (f) f.focus({ preventScroll: true });
    else if (!same) {
      // Start keyboard focus on the open settings tab (or the first button of other screens).
      const first = this.root.querySelector('.tabs [aria-selected=true]') || this.root.querySelector('.panel [data-act]');
      first?.focus({ preventScroll: true });
      first?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  back() { this.show(this.game.state === 'paused' ? 'pause' : 'main'); }

  act(act, arg) {
    const g = this.game;
    if (TEAM_ACTS.includes(act)) return this.teamAct(act, arg);
    switch (act) {
      case 'go': this.show(arg); break;
      case 'settings': this.settingsTab = arg || this.settingsTab; this.search = ''; this.show('settingsScreen'); break;
      case 'back': this.back(); break;
      case 'startMatch': g.startMatch(); break;
      case 'drill': g.startTraining(arg); break;
      case 'resume': g.resume(); break;
      case 'quit': g.quitToMenu(); break;
      case 'endDrill': g.endDrill(); break;
      case 'retry': g.retry(); break;
      case 'tab': this.selectTab(arg); break;
      case 'resetTab': this.resetTab(arg); break;
      case 'bindKey': { const [a, i] = arg.split(':'); this.startCapture({ action: a, slot: Number(i) }); break; }
      case 'bindMouse': this.startCapture({ action: arg, mouse: true }); break;
      case 'setting': {
        const [key, val] = arg.split(':');
        const cur = this.settings[key];
        this.settings[key] = typeof cur === 'boolean' ? !cur : typeof cur === 'number' ? Number(val) : val;
        g.applySettings();
        this.show(this.current, this.data);
        break;
      }
      case 'nudge': {
        const [key, dir] = arg.split(':');
        const def = SETTINGS.find(d => d.key === key);
        const v = Math.round((this.settings[key] + Number(dir) * def.step) / def.step) * def.step;
        this.settings[key] = Math.min(def.max, Math.max(def.min, Number(v.toFixed(4))));
        g.applySettings();
        this.show(this.current, this.data);
        break;
      }
    }
  }

  bindSettingsControls() {
    this.root.querySelectorAll('input[type=range][data-key]').forEach(inp => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.key, def = SETTINGS.find(d => d.key === key);
        this.settings[key] = Number(inp.value);
        const text = def ? def.fmt(Number(inp.value)) : inp.value;
        // The same setting can appear on two tabs: keep every copy in sync.
        this.root.querySelectorAll(`[data-out="${key}"]`).forEach(o => { o.textContent = text; });
        this.root.querySelectorAll(`input[data-key="${key}"]`).forEach(o => { if (o !== inp) o.value = inp.value; o.setAttribute('aria-valuetext', text); });
        this.game.applySettings();
      });
    });
    const search = this.root.querySelector('input.search');
    search?.addEventListener('input', () => { this.search = search.value; this.applySearch(); });
    search?.addEventListener('keydown', e => { if (e.code === 'Escape' && search.value) { search.value = ''; this.search = ''; this.applySearch(); } });
  }

  // ---- screen templates -----------------------------------------------------
  main() {
    return `
      <h1>OCTO<span>PUSH</span> 3D</h1>
      <p class="sub">First-person underwater hockey. 6 v 6 on the bottom of the pool.</p>
      <div class="menu-buttons">
        <button class="btn primary" data-act="go" data-arg="matchSetup">Match<small>You + 5 bots vs 6 bots, two halves</small></button>
        <button class="btn" data-act="go" data-arg="training">Training<small>Drills alone in the pool</small></button>
        <button class="btn" data-act="go" data-arg="teams">Teams &amp; players<small>Your look, bot names, positions, stats, personalities and formations</small></button>
        <button class="btn" data-act="settings" data-arg="general">Settings<small>General, video, camera, interface, audio, controls, accessibility</small></button>
        <button class="btn" data-act="settings" data-arg="controls">Controls<small>See and change the key bindings</small></button>
      </div>
      <p class="note">Rules follow the CMAS International Rules (simplified). See RULES_AND_DESIGN.md.</p>`;
  }

  seg(key, options) {
    return `<div class="seg" role="radiogroup">${options.map(([v, label]) => {
      const on = String(this.settings[key]) === String(v);
      return `<button role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-fid="seg-${key}-${v}" data-act="setting" data-arg="${key}:${v}">${label}</button>`;
    }).join('')}</div>`;
  }
  row(def) { return this.settingRow(SETTINGS.find(d => d.key === def), 'setup', false); }

  matchSetup() {
    return `
      <h2>Match</h2>
      <div class="set-rows">
        ${this.row('difficulty')}${this.row('halfMinutes')}${this.row('handedness')}
        <div class="set-row"><div class="set-label"><span>Your team</span></div><div class="set-control">${this.seg('humanTeam', [[0, 'White'], [1, 'Black']])}</div></div>
        ${this.row('barging')}
        ${this.row('venue')}${this.row('timeOfDay')}${this.row('weather')}
        ${this.matchTeamRows()}
      </div>
      <p class="note">You play for <b>${this.settings.humanTeam === 1 ? 'Black' : 'White'}</b> against <b>${this.settings.humanTeam === 1 ? 'White' : 'Black'}</b>.
      Your team-mates have <b style="color:${TEAM_COLORS.friend}">${TEAM_COLORS.friendName}</b> tags, opponents <b style="color:${TEAM_COLORS.foe}">${TEAM_COLORS.foeName}</b>.
      Press ${this.keyText('{callPass}')} to call for the puck.
      Start: hold the end wall until the buzzer - leaving early is a false start.
      Fouls give the other team an advantage puck. Press ${this.keyText('{substitute}')} to request a substitution.</p>
      <div class="row-buttons">
        <button class="btn" data-act="back">Back</button>
        <button class="btn" data-act="go" data-arg="teams">Teams &amp; players</button>
        <button class="btn primary" data-act="startMatch">Start match</button>
      </div>`;
  }

  training() {
    return `
      <h2>Training</h2>
      <div class="drill-list">
        ${DRILLS.map(d => `<button class="btn" data-act="drill" data-arg="${d.id}">${d.name}<small>${d.desc}</small></button>`).join('')}
      </div>
      <div class="set-rows" style="margin-top:16px">${this.row('trainingBreath')}</div>
      <div class="row-buttons"><button class="btn" data-act="back">Back</button></div>`;
  }

  // ---- Settings -----------------------------------------------------------------
  /** Text with {action} placeholders replaced by that action's current key. */
  keyText(s) { return (s || '').replace(/\{(\w+)\}/g, (_, a) => `<kbd class="k">${keyLabel(KEYBINDINGS[a]?.[0])}</kbd>`); }

  settingControl(def, tab) {
    const v = this.settings[def.key];
    const id = `set-${def.key}-${tab}`;
    switch (def.type) {
      case 'toggle': {
        const on = def.invert ? !v : !!v;
        return `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-labelledby="${id}-l" data-fid="${id}"
          data-act="setting" data-arg="${def.key}:x"><span class="knob"></span><span class="sw-text">${on ? 'On' : 'Off'}</span></button>`;
      }
      case 'seg':
        return `<div class="seg" role="radiogroup" aria-labelledby="${id}-l">${def.options.map(([val, label]) => {
          const on = String(v) === String(val);
          return `<button role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-fid="${id}-${val}" data-act="setting" data-arg="${def.key}:${val}">${label}</button>`;
        }).join('')}</div>`;
      case 'range':
        return `<div class="range">
          <button class="nudge" aria-label="Decrease ${def.label}" data-fid="${id}-dn" data-act="nudge" data-arg="${def.key}:-1">−</button>
          <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${v}" data-key="${def.key}" data-fid="${id}"
            aria-labelledby="${id}-l" aria-valuetext="${def.fmt(v)}">
          <button class="nudge" aria-label="Increase ${def.label}" data-fid="${id}-up" data-act="nudge" data-arg="${def.key}:1">+</button>
          <output data-out="${def.key}">${def.fmt(v)}</output></div>`;
      case 'palette':
        return `<div class="palettes" role="radiogroup" aria-labelledby="${id}-l">${PALETTE_OPTIONS.map(([name, p]) => {
          const on = v === name;
          return `<button role="radio" aria-checked="${on}" class="palette ${on ? 'on' : ''}" data-fid="${id}-${name}" data-act="setting" data-arg="colorPalette:${name}">
            <span class="sw" style="background:${p.friend}"></span><span class="sw" style="background:${p.foe}"></span>
            <span class="pl">${p.label}<small>${p.note || 'Default'}</small></span></button>`;
        }).join('')}</div>`;
    }
    return '';
  }

  settingRow(def, tab, dup) {
    const id = `set-${def.key}-${tab}`;
    const search = `${def.label} ${def.desc || ''}`.replace(/\{\w+\}/g, '').toLowerCase().replace(/"/g, '');
    return `<div class="set-row${def.type === 'palette' ? ' tall' : ''}" data-search="${search}"${dup ? ' data-dup="1"' : ''}>
      <div class="set-label"><span id="${id}-l">${def.label}</span>${def.desc ? `<small>${this.keyText(def.desc)}</small>` : ''}</div>
      <div class="set-control">${this.settingControl(def, tab)}</div></div>`;
  }

  bindingsTable() {
    const cap = this.capture;
    const slot = (a, i) => {
      const code = KEYBINDINGS[a][i];
      const listening = cap && !cap.mouse && cap.action === a && cap.slot === i;
      const text = listening ? 'Press a key…' : keyLabel(code);
      return `<button class="keycap${listening ? ' listening' : ''}${code ? '' : ' empty'}" data-fid="bind-${a}-${i}" data-act="bindKey" data-arg="${a}:${i}"
        aria-label="${ACTION_LABELS[a]}, ${i ? 'alternate' : 'main'} key: ${listening ? 'press a key' : code ? keyLabel(code) : 'none'}">${text}</button>`;
    };
    const mouseRow = (a, label) => {
      const listening = cap?.mouse && cap.action === a;
      const text = listening ? 'Click a mouse button…' : MOUSE_LABELS[MOUSE_BINDINGS[a]];
      return `<tr><th scope="row">${label}</th><td colspan="2"><button class="keycap wide${listening ? ' listening' : ''}" data-fid="bind-${a}" data-act="bindMouse" data-arg="${a}"
        aria-label="${label}: ${text}">${text}</button></td></tr>`;
    };
    const rows = Object.keys(KEYBINDINGS).map(a => `<tr><th scope="row">${ACTION_LABELS[a] || a}</th><td>${slot(a, 0)}</td><td>${slot(a, 1)}</td></tr>`).join('');
    const search = ('key bindings keys rebind mouse ' + Object.values(ACTION_LABELS).join(' ')).toLowerCase().replace(/"/g, '');
    return `<div class="set-row bindings" data-search="${search}">
      <div class="set-label"><span>Key bindings</span><small>Click a key, then press the new one. <kbd class="k">Esc</kbd> cancels, <kbd class="k">Backspace</kbd> clears.
        A key that is already used swaps over.</small></div>
      <div class="bind-note" role="status" aria-live="polite">${this.bindNote || ''}</div>
      <table class="binds"><thead><tr><th scope="col">Action</th><th scope="col">Main</th><th scope="col">Alternate</th></tr></thead><tbody>
        <tr><th scope="row">Look around and aim</th><td colspan="2"><span class="keycap static wide">Mouse</span></td></tr>
        ${mouseRow('pass', 'Pass along the floor (where you look)')}
        ${mouseRow('shoot', 'Charge and shoot / flick')}
        <tr><th scope="row">Shot height</th><td colspan="2"><span class="keycap static wide">Scroll wheel</span></td></tr>
        ${rows}
      </tbody></table></div>`;
  }

  settingsScreen() {
    const tab = this.settingsTab || 'general';
    const sections = TABS.map(t => {
      // This tab's own settings first, then shortcuts to related ones that live on other tabs.
      const defs = SETTINGS.filter(d => d.tabs.includes(t.id));
      const rows = [...defs.filter(d => d.tabs[0] === t.id), ...defs.filter(d => d.tabs[0] !== t.id)]
        .map(d => this.settingRow(d, t.id, d.tabs[0] !== t.id)).join('');
      return `<section class="set-section" id="tab-${t.id}" role="tabpanel" aria-labelledby="tabbtn-${t.id}" data-tab="${t.id}"${t.id === tab ? '' : ' hidden'}>
        <h3>${t.icon}<span>${t.label}</span></h3><p class="blurb">${t.blurb}</p>
        ${rows}${t.id === 'controls' ? this.bindingsTable() : ''}
        <div class="section-foot"><button class="btn small" data-fid="reset-${t.id}" data-act="resetTab" data-arg="${t.id}">Reset ${t.label} to defaults</button></div>
      </section>`;
    }).join('');
    return `
      <div class="set-head">
        <h2>Settings</h2>
        <input class="search" type="search" placeholder="Search settings…" value="${(this.search || '').replace(/"/g, '')}" data-fid="search" aria-label="Search settings" autocomplete="off" spellcheck="false">
      </div>
      <div class="settings">
        <nav class="tabs" role="tablist" aria-orientation="vertical" aria-label="Settings categories">
          ${TABS.map(t => `<button role="tab" id="tabbtn-${t.id}" aria-controls="tab-${t.id}" aria-selected="${t.id === tab}" tabindex="${t.id === tab ? 0 : -1}"
            class="${t.id === tab ? 'on' : ''}" data-fid="tabbtn-${t.id}" data-act="tab" data-arg="${t.id}">${t.icon}<span>${t.label}</span></button>`).join('')}
        </nav>
        <div class="settings-body">${sections}<p class="no-results" hidden>No settings match your search.</p></div>
      </div>
      <div class="set-foot"><span class="saved-note">Changes save automatically. <kbd class="k">Esc</kbd> goes back.</span>
        <button class="btn primary" data-fid="back" data-act="back">Done</button></div>`;
  }

  /** Search box: shows matching rows from every tab at once. */
  applySearch() {
    const q = (this.search || '').trim().toLowerCase();
    const body = this.root.querySelector('.settings-body');
    if (!body) return;
    let any = false;
    body.querySelectorAll('.set-section').forEach(sec => {
      let n = 0;
      sec.querySelectorAll('.set-row').forEach(r => {
        const show = !q || (!r.dataset.dup && r.dataset.search.includes(q));
        r.hidden = !show; if (show) n++;
      });
      sec.hidden = q ? n === 0 : sec.dataset.tab !== (this.settingsTab || 'general');
      sec.classList.toggle('searching', !!q);
      if (q && n) any = true;
    });
    body.querySelector('.no-results').hidden = !q || any;
    this.root.querySelector('.tabs')?.classList.toggle('dim', !!q);
  }

  selectTab(id, focus = false) {
    this.settingsTab = id;
    this.search = '';
    const inp = this.root.querySelector('input.search'); if (inp) inp.value = '';
    this.root.querySelectorAll('.tabs [role=tab]').forEach(b => {
      const on = b.dataset.arg === id;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    this.applySearch();
    const body = this.root.querySelector('.settings-body'); if (body) body.scrollTop = 0;
  }

  resetTab(tab) {
    for (const d of SETTINGS) if (d.tabs[0] === tab) this.settings[d.key] = DEFAULT_SETTINGS[d.key];
    if (tab === 'controls') { resetBindings(); this.bindNote = 'Key bindings reset to defaults.'; }
    this.game.applySettings();
    this.show(this.current, this.data);
  }

  // Rebinding: the next key press (or mouse button) goes to the chosen slot.
  startCapture(c) { this.capture = c; this.bindNote = c.mouse ? 'Click the mouse button to use… (Esc cancels)' : 'Press the key to use… (Esc cancels, Backspace clears)'; this.show(this.current, this.data); }
  endCapture(note) { this.capture = null; this.bindNote = note; this.show(this.current, this.data); }

  onCaptureKey(e) {
    const c = this.capture;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') return this.endCapture('Cancelled.');
    if (c.mouse) return;
    const label = ACTION_LABELS[c.action];
    if (e.code === 'Backspace' || e.code === 'Delete') {
      if (KEYBINDINGS[c.action][c.slot]) clearKey(c.action, c.slot);
      this.game.applySettings();
      return this.endCapture(`Cleared a key from “${label}”.`);
    }
    if (RESERVED_KEYS.includes(e.code)) return this.endCapture(`${keyLabel(e.code)} can't be used (browser shortcuts). Pick another key.`);
    const swapped = rebindKey(c.action, c.slot, e.code);
    this.game.applySettings();
    this.endCapture(`“${label}” is now ${keyLabel(e.code)}.` + (swapped ? ` “${ACTION_LABELS[swapped]}” took its old key.` : ''));
  }

  onCaptureMouse(e) {
    const c = this.capture;
    if (!c?.mouse) return;
    e.preventDefault(); e.stopImmediatePropagation();
    this.swallowClick = true; // the click that follows must not press a menu button
    setTimeout(() => { this.swallowClick = false; }, 400);
    rebindMouse(c.action, e.button);
    this.game.applySettings();
    this.endCapture(`${c.action === 'pass' ? 'Pass' : 'Shoot'} is now ${MOUSE_LABELS[e.button]}.`);
  }

  /** Menu keyboard: Esc goes back, arrow keys move between settings tabs. */
  onMenuKey(e) {
    if (!this.current) return;
    if (this.capture) return this.onCaptureKey(e);
    const tabBtn = e.target.closest?.('[role=tab]');
    if (tabBtn && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.code)) {
      e.preventDefault();
      const ids = TABS.map(t => t.id);
      let i = ids.indexOf(tabBtn.dataset.arg);
      if (e.code === 'Home') i = 0; else if (e.code === 'End') i = ids.length - 1;
      else i = (i + (e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1) + ids.length) % ids.length;
      this.selectTab(ids[i], true);
      return;
    }
    if (e.code === 'Escape' && !['pause', 'main'].includes(this.current)) {
      if (e.target.matches?.('input.search') && e.target.value) return; // Esc clears the search first
      e.preventDefault(); e.stopImmediatePropagation();
      this.back();
    }
  }

  pause() {
    const training = this.game.mode?.kind === 'training';
    return `
      <h2>Paused</h2>
      <div class="menu-buttons">
        <button class="btn primary" data-act="resume">Resume</button>
        ${training ? '<button class="btn" data-act="endDrill">End drill and see stats</button>' : ''}
        <button class="btn" data-act="settings" data-arg="controls">Controls</button>
        <button class="btn" data-act="settings">Settings</button>
        <button class="btn" data-act="quit">Quit to main menu</button>
      </div>`;
  }

  results(d) {
    return `
      <h2>Full time</h2>
      <div class="result-score">${d.s0} – ${d.s1}</div>
      <p class="sub" style="text-align:center">${d.s0 > d.s1 ? 'White win!' : d.s0 < d.s1 ? 'Black win.' : 'Draw.'}</p>
      <div class="stats-grid">
        ${d.rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}
      </div>
      <div class="row-buttons">
        <button class="btn" data-act="quit">Main menu</button>
        <button class="btn primary" data-act="startMatch">Play again</button>
      </div>`;
  }

  drillStats(d) {
    return `
      <h2>${d.title}</h2>
      <div class="stats-grid">
        ${d.rows.map(([k, v, best]) => `<span>${k}</span><b class="${best ? 'best' : ''}">${v}</b>`).join('')}
      </div>
      ${d.note ? `<p class="note">${d.note}</p>` : ''}
      <div class="row-buttons">
        <button class="btn" data-act="quit">Main menu</button>
        <button class="btn" data-act="go" data-arg="training">Training menu</button>
        <button class="btn primary" data-act="retry">Retry</button>
      </div>`;
  }
}

// Teams & players screen methods (teamsScreen.js), copied with their getters intact.
Object.defineProperties(Menus.prototype, Object.getOwnPropertyDescriptors(teamScreens));
