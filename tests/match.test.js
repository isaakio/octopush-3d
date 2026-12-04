// Headless bot-vs-bot match (the human slot is also played by a bot) to sanity check AI + rules.
// Usage: node tests/match.test.js [difficulty] [halfMinutes]
import { Simulation } from '../src/sim/simulation.js';
import { buildSquads } from '../src/sim/roster.js';
import { defaultSetup } from '../src/config/teamSetup.js';
import { Referee } from '../src/rules/referee.js';
import { BotController } from '../src/ai/bot.js';

const difficulty = process.argv[2] || 'medium';
const halfMinutes = Number(process.argv[3] || 3);
const DT = 1 / 60;

const sim = new Simulation();
// Optional: node tests/match.test.js <difficulty> <halfMinutes> <humanTeam> <yourFormation> <theirFormation>
const setup = defaultSetup();
if (process.argv[5]) setup.mine.formation = process.argv[5];
if (process.argv[6]) setup.opp.formation = process.argv[6];
const { teams, human, formations } = buildSquads({ humanTeam: Number(process.argv[4] || 0), setup });
for (const t of teams) for (const p of t) sim.add(p);
const log = { fouls: [], goals: [], msgs: 0 };
const ref = new Referee(sim, teams, human, { halfMinutes, difficulty }, {
  message: (title) => { log.msgs++; if (title.startsWith('FOUL')) log.fouls.push(title); },
}, formations);
ref.bots.set(human, new BotController(human, ref.tactics[human.team], ref.tactics[human.team].diff));
ref.lineup();

const dives = [[], []], blackouts = [0, 0];
let subs = 0, nan = false, t = 0, onBottom = [0, 0], samples = 0;
const origSwap = ref.swap.bind(ref);
ref.swap = (o, i) => { subs++; origSwap(o, i); };
while (ref.phase !== 'fulltime' && t < halfMinutes * 120 + 120) {
  ref.preStep(DT);
  const ev = sim.step(DT);
  ref.postStep(DT, ev);
  for (const e of ev) {
    if (e.type === 'surfaced' && e.duration > 1.5) dives[e.player.team].push(e.duration);
    if (e.type === 'blackout') blackouts[e.player.team]++;
    if (e.type === 'goal') log.goals.push(`${(t / 60).toFixed(1)}min end ${e.end}`);
  }
  if (sim.players.some(p => !Number.isFinite(p.pos.x + p.pos.y + p.pos.z)) || !Number.isFinite(sim.puck.pos.x)) nan = true;
  if (ref.phase === 'play' && Math.round(t * 60) % 30 === 0) {
    samples++;
    for (const tm of [0, 1]) onBottom[tm] += teams[tm].filter(p => p.active && p.pos.y < 1).length;
  }
  t += DT;
}
const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-';
const poss = ref.stats.possession;
console.log(`Difficulty (Black): ${difficulty}, ${halfMinutes} min halves, sim time ${(t / 60).toFixed(1)} min`);
console.log(`Score  White ${ref.score[0]} - ${ref.score[1]} Black   goals at: ${log.goals.join(', ')}`);
console.log(`Shots  ${ref.stats.shots.join(' / ')}   Fouls ${ref.stats.fouls.join(' / ')}   Possession ${Math.round(poss[0] / (poss[0] + poss[1] || 1) * 100)}% / ${Math.round(poss[1] / (poss[0] + poss[1] || 1) * 100)}%`);
console.log(`Dives  White avg ${avg(dives[0])} s (n=${dives[0].length}, max ${Math.max(0, ...dives[0]).toFixed(1)})   Black avg ${avg(dives[1])} s (n=${dives[1].length}, max ${Math.max(0, ...dives[1]).toFixed(1)})`);
console.log(`Blackouts (forced surfacing) White ${blackouts[0]}  Black ${blackouts[1]}   Substitutions ${subs}`);
console.log(`Avg players on the bottom: White ${(onBottom[0] / samples).toFixed(1)}  Black ${(onBottom[1] / samples).toFixed(1)}`);
console.log(`Foul types: ${[...new Set(log.fouls)].map(f => `${f} x${log.fouls.filter(x => x === f).length}`).join(', ') || 'none'}`);
console.log(`NaN detected: ${nan}   ended in phase: ${ref.phase}`);
