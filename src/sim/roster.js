// Builds the two squads (6 in the water + 4 substitutes each) from the team setup
// (config/teamSetup.js): names, numbers, looks, stats, personalities, formation and lineup.
import { Player } from './player.js';
import { formationSlots } from '../config/botConfig.js';
import { defaultSetup, HUMAN_STATS, randomStats } from '../config/teamSetup.js';

export { HUMAN_STATS, randomStats };

/** Makes a Player from a profile/bot entry. */
export function makePlayer(id, team, def, isHuman, handedness) {
  const p = new Player({
    id, team, isHuman,
    name: def.name, number: def.number,
    stats: { ...(def.stats || HUMAN_STATS) },
    handedness: isHuman ? handedness : (def.hand || 'right'),
  });
  p.appearance = { gender: def.gender || 'm', skin: def.skin ?? 1, fins: def.fins ?? 0, snorkel: def.snorkel ?? 0 };
  p.personality = isHuman ? null : (def.personality || 'balanced');
  return p;
}

/**
 * Returns { teams: [[Player x10], [Player x10]], human, formations: [slots, slots] }.
 * `setup` defaults to a fresh random one (tests). Your side is `setup.mine`, on team humanTeam.
 */
export function buildSquads({ humanTeam = 0, handedness = 'right', setup = defaultSetup() } = {}) {
  let id = 0;
  const teams = [[], []];
  const formations = [];
  let human = null;
  for (const t of [0, 1]) {
    const side = t === humanTeam ? setup.mine : setup.opp;
    const slots = formationSlots(side.formation);
    formations[t] = slots;
    const members = [];
    if (t === humanTeam) { human = makePlayer(id++, t, setup.profile, true, handedness); members.push(['you', human]); }
    side.bots.forEach((b, i) => members.push([i, makePlayer(id++, t, b, false)]));
    for (const [key, p] of members) {
      const s = side.lineup.indexOf(key);
      p.status = s >= 0 ? 'active' : 'bench';
      p.role = s >= 0 ? slots[s].role : null;
      teams[t].push(p);
    }
    // Starters first (the order other code expects), then the bench.
    teams[t].sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1));
  }
  return { teams, human, formations };
}
