// Your player profile and both team rosters (names, looks, stats, personalities, formation and
// who plays where). Edited on the Teams screen and saved in the browser.
import { DEFAULT_FORMATION, FORMATIONS, PERSONALITY_KEYS } from './botConfig.js';

const KEY = 'octopush.teams.v1';

// ---- Looks ----------------------------------------------------------------------
export const SKIN_TONES = ['#f0cdb0', '#e3b596', '#cf9b76', '#b07651', '#8a5a3c', '#684230'];
export const FIN_COLOURS = ['#151515', '#1b3b6f', '#7a1f1f', '#0f4d3a', '#3a3a3a', '#d8d8d8', '#e0661c', '#6b2d91'];
export const SNORKEL_COLOURS = ['#1d1d1d', '#f2c200', '#e8402d', '#2a7de1', '#27b36b', '#f4f4f4'];
export const GENDERS = [['m', 'Male'], ['f', 'Female']];

// ---- Stats ----------------------------------------------------------------------
// Editable range of each stat. Ratings in the editor (0-100) map linearly onto these.
export const STAT_EDIT = {
  speed:      { label: 'Speed', desc: 'Swim acceleration and top speed', range: [0.85, 1.15] },
  breathHold: { label: 'Breath hold', desc: 'How long they can stay down', range: [0.7, 1.4] },
  strength:   { label: 'Strength', desc: 'Shot power and winning stick fights', range: [0.3, 1.0] },
  passing:    { label: 'Passing', desc: 'Pass and shot accuracy', range: [0.3, 1.0] },
};
export const toRating = (k, v) => Math.round(100 * (v - STAT_EDIT[k].range[0]) / (STAT_EDIT[k].range[1] - STAT_EDIT[k].range[0]));
export const fromRating = (k, r) => STAT_EDIT[k].range[0] + (STAT_EDIT[k].range[1] - STAT_EDIT[k].range[0]) * Math.max(0, Math.min(100, r)) / 100;
export const overall = stats => Math.round(Object.keys(STAT_EDIT).reduce((s, k) => s + toRating(k, stats[k]), 0) / 4);

// Stats for you, the human player (fixed so play feels consistent unless you edit them).
export const HUMAN_STATS = { strength: 0.8, passing: 0.8, breathHold: 1.0, speed: 1.0 };

// Random bots: ratings spread around 40-90 so team-mates feel different.
const RANDOM_RATING = [40, 90];
export function randomStats() {
  const r = () => RANDOM_RATING[0] + Math.random() * (RANDOM_RATING[1] - RANDOM_RATING[0]);
  return Object.fromEntries(Object.keys(STAT_EDIT).map(k => [k, fromRating(k, r())]));
}

const NAMES = {
  f: ['Aroha', 'Chloe', 'Eva', 'Hana', 'Isla', 'Lena', 'Nia', 'Pia', 'Tess', 'Maya', 'Zoe', 'Ines', 'Freya', 'Keira', 'Yuki', 'Amara', 'Rosa', 'Leilani', 'Sofia', 'Ada'],
  m: ['Ben', 'Dan', 'Finn', 'Gus', 'Jonah', 'Kai', 'Marco', 'Oscar', 'Rafa', 'Sione', 'Tane', 'Luca', 'Arjun', 'Noah', 'Mateo', 'Ivan', 'Theo', 'Hugo', 'Ravi', 'Sam'],
};
const pick = a => a[Math.floor(Math.random() * a.length)];
// Mostly balanced players, with a few characters in every squad.
const PERSONALITY_MIX = ['balanced', 'balanced', 'balanced', 'teamPlayer', 'playmaker', 'greedy', 'aggressive', 'shy', 'scared', 'overconfident', 'lazy'];

export function randomBot(number, usedNames = new Set()) {
  const gender = Math.random() < 0.5 ? 'f' : 'm';
  let name = pick(NAMES[gender]);
  for (let i = 0; i < 20 && usedNames.has(name); i++) name = pick(NAMES[gender]);
  usedNames.add(name);
  return {
    name, number, gender,
    skin: Math.floor(Math.random() * SKIN_TONES.length),
    fins: Math.floor(Math.random() * 5),
    snorkel: Math.floor(Math.random() * SNORKEL_COLOURS.length),
    hand: Math.random() < 0.15 ? 'left' : 'right',
    personality: pick(PERSONALITY_MIX),
    stats: randomStats(),
  };
}

/** A squad: formation, 9 or 10 bots and the lineup (slot index -> 'you' | bot index). */
export function randomSide(withYou) {
  const used = new Set();
  const n = withYou ? 9 : 10;
  const bots = Array.from({ length: n }, (_, i) => randomBot(i + (withYou ? 2 : 1), used));
  const lineup = withYou ? [0, 1, 2, 3, 'you', 4] : [0, 1, 2, 3, 4, 5]; // you start at Center (2-3-1)
  return { formation: DEFAULT_FORMATION, lineup, bots };
}

export function defaultProfile() {
  return { name: 'You', number: 1, gender: 'm', skin: 1, fins: 1, snorkel: 1, stats: { ...HUMAN_STATS } };
}

export function defaultSetup() {
  return { v: 1, profile: defaultProfile(), mine: randomSide(true), opp: randomSide(false) };
}

/** Repairs anything missing or out of range (old saves, hand-edited storage). */
function sanitize(s) {
  const d = defaultSetup();
  if (!s || s.v !== 1) return d;
  s.profile = { ...d.profile, ...s.profile, stats: { ...HUMAN_STATS, ...s.profile?.stats } };
  for (const side of ['mine', 'opp']) {
    const withYou = side === 'mine';
    const x = s[side];
    if (!x || !Array.isArray(x.bots) || x.bots.length !== (withYou ? 9 : 10)) { s[side] = d[side]; continue; }
    if (!FORMATIONS[x.formation]) x.formation = DEFAULT_FORMATION;
    x.bots = x.bots.map((b, i) => ({ ...d[side].bots[i], ...b, stats: { ...d[side].bots[i].stats, ...b.stats },
      personality: PERSONALITY_KEYS.includes(b.personality) ? b.personality : 'balanced' }));
    const ok = Array.isArray(x.lineup) && x.lineup.length === 6 && new Set(x.lineup).size === 6
      && x.lineup.every(v => v === 'you' ? withYou : Number.isInteger(v) && v >= 0 && v < x.bots.length)
      && (!withYou || x.lineup.includes('you'));
    if (!ok) x.lineup = d[side].lineup;
  }
  return s;
}

export function loadSetup() {
  try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch { return defaultSetup(); }
}
export function saveSetup(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}

/** Puts `who` ('you' or a bot index) into formation slot `slotIndex` (or -1 = bench), swapping. */
export function assignSlot(side, who, slotIndex) {
  const cur = side.lineup.indexOf(who);
  if (slotIndex < 0) {
    if (cur < 0 || who === 'you') return;             // you can't bench yourself here
    // Replace with the best-rated bench bot.
    const bench = side.bots.map((b, i) => i).filter(i => !side.lineup.includes(i) && i !== who);
    bench.sort((a, b) => overall(side.bots[b].stats) - overall(side.bots[a].stats));
    if (bench.length) side.lineup[cur] = bench[0];
    return;
  }
  const other = side.lineup[slotIndex];
  side.lineup[slotIndex] = who;
  if (cur >= 0) side.lineup[cur] = other;             // swap positions
}
