// Teams & players screen (mixed into Menus): your player's look and stats, every bot's name,
// number, position, gender, looks, stats and personality, and each team's formation.
import { FORMATIONS, PERSONALITIES, formationSlots } from '../config/botConfig.js';
import { TEAM_COLORS } from '../config/gameConfig.js';
import {
  SKIN_TONES, FIN_COLOURS, SNORKEL_COLOURS, GENDERS, STAT_EDIT, toRating, fromRating, overall,
  randomBot, randomSide, defaultProfile, assignSlot,
} from '../config/teamSetup.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const teamName = (settings, side) => ((settings.humanTeam === 1) === (side === 'mine') ? 'Black' : 'White');

export const teamScreens = {
  get setup() { return this.game.setup; },

  /** The player being edited: { def, who, side } (who = 'you' or a bot index). */
  selected() {
    const sideKey = this.teamSide || 'mine';
    const side = this.setup[sideKey];
    let who = this.teamSel ?? (sideKey === 'mine' ? 'you' : side.lineup[0]);
    if (who === 'you' && sideKey !== 'mine') who = side.lineup[0];
    if (who !== 'you' && !side.bots[who]) who = side.lineup[0];
    this.teamSel = who;
    return { side, sideKey, who, def: who === 'you' ? this.setup.profile : side.bots[who] };
  },

  slotIndexOf(side, who) { return side.lineup.indexOf(who); },
  whoLabel(side, who) { return who === 'you' ? `${esc(this.setup.profile.name)} (you)` : esc(side.bots[who].name); },

  /** Top-down pitch: own goal at the bottom, attacking upwards. Click a player to edit. */
  pitchSvg(side, sideKey, sel) {
    const slots = formationSlots(side.formation);
    // Slots are relative to the puck (ahead +2.5 .. -6.5 m): spread them over the diagram.
    const X = lane => 75 + lane * 14, Y = ahead => 40 + (2.5 - ahead) * 22;
    const friend = sideKey === 'mine';
    const dots = slots.map((s, i) => {
      const who = side.lineup[i];
      const name = who === 'you' ? 'YOU' : side.bots[who].name;
      const on = who === sel;
      const x = X(s.lane), y = Y(s.ahead);
      return `<g class="pdot${on ? ' on' : ''}${who === 'you' ? ' you' : ''}" data-act="teamSel" data-arg="${who}" role="button" tabindex="0"
          aria-label="${esc(s.role)}: ${esc(name)}" data-fid="dot-${i}">
        <circle cx="${x}" cy="${y}" r="12"/><text x="${x}" y="${y + 4}" class="ps">${s.short}</text>
        <text x="${x}" y="${y + 21}" class="pn" data-name-of="${who}">${esc(name.slice(0, 9))}</text></g>`;
    }).join('');
    return `<svg class="pitch" style="--tc:${friend ? TEAM_COLORS.friend : TEAM_COLORS.foe}" viewBox="0 0 150 250" aria-label="Formation ${side.formation}">
      <rect x="1" y="1" width="148" height="248" rx="6" class="water"/>
      <line x1="1" y1="125" x2="149" y2="125" class="mark"/><circle cx="75" cy="125" r="3" class="markf"/>
      <path d="M50 1 A25 25 0 0 0 100 1" class="mark"/><path d="M50 249 A25 25 0 0 1 100 249" class="mark"/>
      <rect x="62" y="0" width="26" height="4" class="goal"/><rect x="62" y="246" width="26" height="4" class="goal"/>
      <text x="75" y="16" class="dir">ATTACK ▲</text>
      ${dots}</svg>`;
  },

  swatches(field, colours, value) {
    return `<div class="swatches" role="radiogroup">${colours.map((c, i) =>
      `<button role="radio" aria-checked="${value === i}" aria-label="Colour ${i + 1}" class="swatch${value === i ? ' on' : ''}" style="background:${c}"
        data-fid="sw-${field}-${i}" data-act="pField" data-arg="${field}:${i}"></button>`).join('')}</div>`;
  },

  teams() {
    const { side, sideKey, who, def } = this.selected();
    const slots = formationSlots(side.formation);
    const isYou = who === 'you';
    const slotI = this.slotIndexOf(side, who);
    const bench = side.bots.map((b, i) => i).filter(i => !side.lineup.includes(i));
    const tabs = ['mine', 'opp'].map(k => `<button role="tab" aria-selected="${k === sideKey}" class="${k === sideKey ? 'on' : ''}" data-fid="side-${k}" data-act="teamSide" data-arg="${k}">
        ${k === 'mine' ? 'Your team' : 'Opponents'} <small>${teamName(this.settings, k)}</small></button>`).join('');
    const formationSeg = `<div class="seg grid3" role="radiogroup" aria-label="Formation">${Object.keys(FORMATIONS).map(f =>
      `<button role="radio" aria-checked="${side.formation === f}" class="${side.formation === f ? 'on' : ''}" data-fid="form-${f}" data-act="formation" data-arg="${f}">${f}</button>`).join('')}</div>`;
    const benchList = bench.map(i => `<button class="chip${i === who ? ' on' : ''}" data-fid="bench-${i}" data-act="teamSel" data-arg="${i}">
        <b>#${side.bots[i].number}</b> <span data-name-of="${i}">${esc(side.bots[i].name)}</span> <i>${overall(side.bots[i].stats)}</i></button>`).join('');
    const posOptions = slots.map((s, i) => `<option value="${i}" ${i === slotI ? 'selected' : ''}>${s.role} (${s.short})${side.lineup[i] !== who ? ` — now ${side.lineup[i] === 'you' ? 'you' : esc(side.bots[side.lineup[i]].name)}` : ''}</option>`).join('')
      + (isYou ? '' : `<option value="-1" ${slotI < 0 ? 'selected' : ''}>Bench (substitute)</option>`);
    const stats = Object.entries(STAT_EDIT).map(([k, s]) => {
      const r = toRating(k, def.stats[k]);
      return `<div class="stat"><label for="st-${k}">${s.label}<small>${s.desc}</small></label>
        <input id="st-${k}" type="range" min="0" max="100" step="1" value="${r}" data-stat="${k}" data-fid="st-${k}" aria-valuetext="${r}">
        <output data-stat-out="${k}">${r}</output></div>`;
    }).join('');
    const pers = PERSONALITIES[def.personality] || PERSONALITIES.balanced;
    const personality = isYou ? '' : `
      <div class="ed-row"><span class="ed-l" id="pers-l">Personality</span>
        <div class="chips" role="radiogroup" aria-labelledby="pers-l">${Object.entries(PERSONALITIES).map(([k, p]) =>
          `<button role="radio" aria-checked="${def.personality === k}" class="chip${def.personality === k ? ' on' : ''}" data-fid="pers-${k}" data-act="pField" data-arg="personality:${k}">${p.label}</button>`).join('')}</div>
        <p class="pers-desc">${pers.desc}</p></div>`;
    const hand = isYou ? this.settings.handedness : def.hand;
    return `
      <div class="set-head"><h2>Teams &amp; players</h2>
        <div class="side-tabs" role="tablist" aria-label="Team">${tabs}</div></div>
      <div class="teams">
        <div class="team-col">
          <div class="ed-l">Formation</div>${formationSeg}
          <p class="form-desc">${FORMATIONS[side.formation].desc}</p>
          ${this.pitchSvg(side, sideKey, who)}
          <div class="ed-l">Bench</div><div class="chips">${benchList}</div>
        </div>
        <div class="editor" aria-label="Edit player">
          <div class="ed-head"><span class="cap-no ${teamName(this.settings, sideKey) === 'Black' ? 'black' : 'white'}">#${def.number}</span>
            <div><b data-name-of="${who}">${esc(def.name)}</b>${isYou ? ' <em>(you)</em>' : ''}
            <small>${slotI >= 0 ? slots[slotI].role : 'Bench'}${isYou ? '' : ' · ' + pers.label}</small></div>
            <span class="ovr" title="Overall rating"><b data-ovr>${overall(def.stats)}</b><small>OVR</small></span></div>
          <div class="ed-grid">
            <label class="ed-l" for="pf-name">Name</label>
            <input id="pf-name" class="txt" type="text" maxlength="14" value="${esc(def.name)}" data-pfield="name" data-fid="pf-name" autocomplete="off" spellcheck="false">
            <label class="ed-l" for="pf-number">Cap number</label>
            <input id="pf-number" class="txt num" type="number" min="1" max="99" value="${def.number}" data-pfield="number" data-fid="pf-number">
            <label class="ed-l" for="pf-pos">Position</label>
            <select id="pf-pos" class="txt" data-pfield="position" data-fid="pf-pos">${posOptions}</select>
            <span class="ed-l">Gender</span>
            <div class="seg" role="radiogroup" aria-label="Gender">${GENDERS.map(([g, l]) => `<button role="radio" aria-checked="${def.gender === g}" class="${def.gender === g ? 'on' : ''}" data-fid="g-${g}" data-act="pField" data-arg="gender:${g}">${l}</button>`).join('')}</div>
            <span class="ed-l">Stick hand</span>
            <div class="seg" role="radiogroup" aria-label="Stick hand">${[['right', 'Right'], ['left', 'Left']].map(([h, l]) => `<button role="radio" aria-checked="${hand === h}" class="${hand === h ? 'on' : ''}" data-fid="h-${h}" data-act="pField" data-arg="hand:${h}">${l}</button>`).join('')}</div>
            <span class="ed-l">Skin tone</span>${this.swatches('skin', SKIN_TONES, def.skin)}
            <span class="ed-l">Fins</span>${this.swatches('fins', FIN_COLOURS, def.fins)}
            <span class="ed-l">Snorkel</span>${this.swatches('snorkel', SNORKEL_COLOURS, def.snorkel)}
          </div>
          ${personality}
          <div class="ed-row"><span class="ed-l">${isYou ? 'Your stats' : 'Stats'}</span><div class="stats">${stats}</div></div>
          <div class="ed-actions">
            <button class="btn small" data-fid="p-rand" data-act="playerRandom">${isYou ? 'Reset my player' : 'Randomize this player'}</button>
            <button class="btn small" data-fid="t-rand" data-act="teamRandom">Randomize whole team</button>
          </div>
        </div>
      </div>
      <div class="set-foot"><span class="saved-note">Saved automatically. Changes apply from the next match. Cap colours follow the team (White/Black), as the rules require.</span>
        <button class="btn primary" data-fid="back" data-act="back">Done</button></div>`;
  },

  teamAct(act, arg) {
    const { side, who, def } = this.selected();
    switch (act) {
      case 'teamSide': this.teamSide = arg; this.teamSel = null; break;
      case 'teamSel': this.teamSel = arg === 'you' ? 'you' : Number(arg); break;
      case 'formation': side.formation = arg; break;
      case 'pField': {
        const [k, v] = arg.split(':');
        if (k === 'hand' && who === 'you') { this.settings.handedness = v; this.game.applySettings(); break; }
        def[k] = ['skin', 'fins', 'snorkel'].includes(k) ? Number(v) : v;
        break;
      }
      case 'playerRandom':
        if (who === 'you') this.setup.profile = defaultProfile();
        else side.bots[who] = randomBot(def.number);
        break;
      case 'teamRandom': {
        const fresh = randomSide(side === this.setup.mine);
        side.bots = fresh.bots;
        break;
      }
      case 'yourSlot': assignSlot(this.setup.mine, 'you', Number(arg)); break;
      case 'oppFormation': this.setup.opp.formation = arg; break;
      case 'myFormation': this.setup.mine.formation = arg; break;
    }
    this.game.saveSetup();
    this.show(this.current, this.data);
  },

  bindTeamControls() {
    const root = this.root;
    const refreshName = (who, name) => root.querySelectorAll(`[data-name-of="${who}"]`).forEach(e => { e.textContent = e.tagName === 'text' ? name.slice(0, 9) : name; });
    root.querySelectorAll('[data-pfield]').forEach(inp => {
      const { side, who, def } = this.selected();
      const k = inp.dataset.pfield;
      if (k === 'name') {
        inp.addEventListener('input', () => { def.name = inp.value.trim() || (who === 'you' ? 'You' : 'Player'); refreshName(who, def.name); this.game.saveSetup(); });
        inp.addEventListener('change', () => this.show(this.current, this.data));
      } else if (k === 'number') {
        inp.addEventListener('change', () => { def.number = Math.max(1, Math.min(99, Math.round(Number(inp.value) || def.number))); this.game.saveSetup(); this.show(this.current, this.data); });
      } else if (k === 'position') {
        inp.addEventListener('change', () => { assignSlot(side, who, Number(inp.value)); this.game.saveSetup(); this.show(this.current, this.data); });
      }
    });
    root.querySelectorAll('input[data-stat]').forEach(inp => {
      inp.addEventListener('input', () => {
        const { def } = this.selected();
        const k = inp.dataset.stat;
        def.stats[k] = fromRating(k, Number(inp.value));
        root.querySelector(`[data-stat-out="${k}"]`).textContent = inp.value;
        inp.setAttribute('aria-valuetext', inp.value);
        root.querySelectorAll('[data-ovr]').forEach(o => { o.textContent = overall(def.stats); });
        this.game.saveSetup();
      });
    });
    // Pitch dots are SVG groups: make Enter/Space work like a button click.
    root.querySelectorAll('g[data-act]').forEach(g => g.addEventListener('keydown', e => {
      if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    }));
  },

  /** Match setup: formations for both teams and your position in yours. */
  matchTeamRows() {
    const mine = this.setup.mine, opp = this.setup.opp;
    const seg = (act, cur) => `<div class="seg grid3" role="radiogroup">${Object.keys(FORMATIONS).map(f =>
      `<button role="radio" aria-checked="${cur === f}" class="${cur === f ? 'on' : ''}" data-fid="${act}-${f}" data-act="${act}" data-arg="${f}">${f}</button>`).join('')}</div>`;
    const slots = formationSlots(mine.formation);
    const you = mine.lineup.indexOf('you');
    return `
      <div class="set-row"><div class="set-label"><span>Your formation</span><small>${FORMATIONS[mine.formation].desc}</small></div><div class="set-control">${seg('myFormation', mine.formation)}</div></div>
      <div class="set-row"><div class="set-label"><span>Opponent formation</span><small>${FORMATIONS[opp.formation].desc}</small></div><div class="set-control">${seg('oppFormation', opp.formation)}</div></div>
      <div class="set-label" style="margin-top:12px"><span>Your position</span><small>The bot in that spot swaps to your old one. Edit names, positions, stats and personalities in Teams &amp; players.</small></div>
      <div class="pos-grid" role="radiogroup" aria-label="Your position">${slots.map((s, i) => {
        const on = i === you;
        const holder = mine.lineup[i] === 'you' ? '' : `<small>${esc(mine.bots[mine.lineup[i]].name)}</small>`;
        return `<button role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-fid="pos-${i}" data-act="yourSlot" data-arg="${i}">${s.role}${holder}</button>`;
      }).join('')}</div>`;
  },
};
