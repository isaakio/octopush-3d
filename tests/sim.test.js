// Headless checks for the simulation (run with: npm test). No browser needed.
import { Vector3 } from 'three';
import { Simulation } from '../src/sim/simulation.js';
import { Player } from '../src/sim/player.js';
import { speedForDistance } from '../src/sim/puck.js';
import { POOL, PUCK } from '../src/config/gameConfig.js';

let failures = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  -> ' + info : ''}`);
  if (!ok) failures++;
};
const DT = 1 / 60;
const run = (sim, secs, onStep) => { const all = []; for (let t = 0; t < secs; t += DT) { const ev = sim.step(DT); all.push(...ev); onStep?.(ev); } return all; };

// ---- Phase 3: puck physics --------------------------------------------------
{
  const sim = new Simulation();
  sim.puck.reset(0, 0);
  sim.puck.vel.set(4, 0, 0);
  run(sim, 6);
  const d = sim.puck.pos.x;
  check('floor slide: 4 m/s push slides a few metres and stops', d > 3 && d < 9 && sim.puck.vel.length() < 0.01, `${d.toFixed(2)} m`);
}
{
  const target = 6;
  const sim = new Simulation();
  sim.puck.reset(-5, 0);
  sim.puck.vel.set(speedForDistance(target), 0, 0);
  run(sim, 8);
  check('speedForDistance lands a pass at the requested distance', Math.abs(sim.puck.pos.x + 5 - target) < 0.1, `${(sim.puck.pos.x + 5).toFixed(2)} m for ${target} m`);
}
{
  const sim = new Simulation();
  sim.puck.reset(0, 0);
  sim.puck.vel.set(6, 1.4, 0);
  let maxY = 0, landed = null;
  run(sim, 4, () => { maxY = Math.max(maxY, sim.puck.pos.y); if (landed === null && sim.puck.pos.y <= PUCK.thickness / 2 + 0.001 && sim.puck.pos.x > 0.2) landed = sim.puck.pos.x; });
  check('flick lifts the puck off the floor and lands', maxY > 0.08 && maxY < 0.4 && landed > 0.8, `peak ${maxY.toFixed(2)} m, lands at ${landed?.toFixed(2)} m, stops at ${sim.puck.pos.x.toFixed(2)} m`);
}
{
  const sim = new Simulation();
  sim.puck.reset(0, 5);
  sim.puck.vel.set(0, 0, 5);
  const ev = run(sim, 3);
  check('side wall bounce reverses the puck', ev.some(e => e.type === 'wall') && sim.puck.pos.z < POOL.width / 2, `z=${sim.puck.pos.z.toFixed(2)}`);
}
{
  const sim = new Simulation();
  sim.puck.reset(POOL.length / 2 - 4, 0.5);
  sim.puck.vel.set(5, 0, 0);
  const ev = run(sim, 3);
  check('puck sliding into the trough scores at +x end', ev.some(e => e.type === 'goal' && e.end === 1));
}
{
  const sim = new Simulation();
  sim.puck.reset(POOL.length / 2 - 4, 2.2);
  sim.puck.vel.set(5, 0, 0);
  const ev = run(sim, 3);
  check('puck outside the 3 m trough does not score', !ev.some(e => e.type === 'goal'));
}
{
  const sim = new Simulation();
  sim.puck.reset(POOL.length / 2 - 0.6, 0);
  sim.puck.vel.set(5, 2.2, 0);
  const ev = run(sim, 3);
  check('puck flicked high over the goal hits the wall, no goal', !ev.some(e => e.type === 'goal') || sim.puck.pos.y > POOL.goalHeight, ev.some(e => e.type === 'goal') ? 'scored (landed in after bounce)' : 'no goal');
}

// ---- Phase 4: breath and stamina -------------------------------------------
{
  const sim = new Simulation();
  const p = sim.add(new Player({ id: 1, team: 0, name: 'A', number: 1, stats: { breathHold: 1 } }));
  p.pos.set(0, 0.3, 0);
  let t = 0, blackout = null;
  run(sim, 40, ev => { t += DT; if (ev.some(e => e.type === 'blackout') && blackout === null) blackout = t; });
  check('calm breath hold lasts ~28 s then forces surfacing', blackout > 25 && blackout < 31, `${blackout?.toFixed(1)} s`);
  check('forced player ends up at the surface', !p.submerged, `y=${p.pos.y.toFixed(2)}`);
}
{
  const sim = new Simulation();
  const p = sim.add(new Player({ id: 1, team: 0, name: 'A', number: 1, stats: { breathHold: 1 } }));
  p.pos.set(-10, 0.3, 0); p.yaw = -Math.PI / 2;
  p.intent.move.set(1, 0, 0); p.intent.sprint = true;
  let t = 0, blackout = null;
  run(sim, 30, ev => { t += DT; if (ev.some(e => e.type === 'blackout') && blackout === null) blackout = t; if (Math.abs(p.pos.x) > 11) p.intent.move.x *= -1; });
  check('sprinting drains breath much faster', blackout && blackout < 20, `${blackout?.toFixed(1)} s, stamina ${p.stamina.toFixed(2)}`);
  check('sprinting drains stamina', p.stamina < 0.5);
}
{
  const sim = new Simulation();
  const p = sim.add(new Player({ id: 1, team: 0, name: 'A', number: 1 }));
  p.pos.set(0, POOL.depth, 0); p.breath = 0; p.forced = true;
  let t = 0;
  run(sim, 10, () => { t += DT; if (p.breath >= 0.99 && !p.recoveredAt) p.recoveredAt = t; });
  check('surface recovery: 0 -> 100% in ~6 s', p.recoveredAt > 4 && p.recoveredAt < 9, `${p.recoveredAt?.toFixed(1)} s`);
  check('forced flag clears after recovering', !p.forced);
}
{
  const sim = new Simulation();
  const p = sim.add(new Player({ id: 1, team: 0, name: 'A', number: 1 }));
  p.stamina = 0.1;
  check('low stamina reduces performance', p.perf() < 0.8, p.perf().toFixed(2));
}

// ---- Phase 5: possession, passing, shooting, contests ----------------------
function carrier(sim, team = 0, x = 0, stats = {}) {
  const p = sim.add(new Player({ id: sim.players.length, team, name: 'P' + sim.players.length, number: 1, stats }));
  p.pos.set(x, 0.3, 0); p.yaw = -Math.PI / 2; // facing +x
  const tip = p.stickTip(new Vector3());
  sim.puck.reset(tip.x, tip.z);
  return p;
}
{
  const sim = new Simulation();
  const p = carrier(sim);
  run(sim, 0.2);
  check('stick on the puck = possession', p.hasPuck);
  p.intent.move.set(1, 0, 0);
  run(sim, 3);
  const d = sim.puck.pos.distanceTo(p.stickTip(new Vector3()));
  check('dribbling: puck travels with the blade', p.hasPuck && d < 0.25, `gap ${d.toFixed(2)} m, player at x=${p.pos.x.toFixed(2)}`);
}
{
  // Firm control: sprinting while weaving left/right (look turns at up to 4 rad/s) keeps the puck.
  const sim = new Simulation();
  const p = carrier(sim, 0, -8);
  run(sim, 0.2);
  let lost = 0, t = 0;
  run(sim, 4, () => {
    t += DT;
    p.look(Math.sin(t * 3) * 4 * DT);
    p.forward(p.intent.move); p.intent.move.y = 0; p.intent.sprint = true;
    if (!p.hasPuck) lost++;
  });
  check('carrying: weaving at sprint speed keeps the puck on the stick', lost === 0, `${lost} ticks without the puck`);
  // A sudden 180° mouse flick: the body/stick swings round smoothly behind the view, puck kept.
  p.intent.sprint = false; p.intent.move.set(0, 0, 0);
  p.look(Math.PI); run(sim, 0.6);
  check('a sudden look-around keeps the puck (body turns smoothly)', p.hasPuck);
}
{
  // Curl: 180° pivot around the puck, still in possession, now facing the other way.
  for (const dir of [1, -1]) {
    const sim = new Simulation();
    const p = carrier(sim, 0, 0);
    run(sim, 0.2);
    const puckBefore = sim.puck.pos.clone(), yaw0 = p.bodyYaw;
    p.intent.curl = dir;
    let lost = 0;
    run(sim, 0.8, () => { if (!p.hasPuck) lost++; });
    const turned = Math.abs(Math.atan2(Math.sin(p.bodyYaw - yaw0 - dir * Math.PI), Math.cos(p.bodyYaw - yaw0 - dir * Math.PI)));
    check(`curl ${dir > 0 ? 'left' : 'right'}: turns 180° and keeps the puck`, lost === 0 && turned < 0.05 && sim.puck.pos.distanceTo(puckBefore) < 0.25,
      `lost ${lost} ticks, puck moved ${sim.puck.pos.distanceTo(puckBefore).toFixed(2)} m`);
  }
}
{
  const sim = new Simulation();
  const p = carrier(sim, 0, -5, { passing: 1 });
  run(sim, 0.1);
  const target = new Vector3(1, 0, 0);
  const results = [];
  for (let i = 0; i < 20; i++) {
    const tip = p.stickTip(new Vector3());
    p.pos.set(-5, 0.3, 0); p.vel.set(0, 0, 0); p.breath = 1; p.forced = false; sim.puck.reset(tip.x, tip.z); p.cooldown = 0; run(sim, 0.05);
    p.intent.pass = { target };
    let best = 99; run(sim, 7, () => { best = Math.min(best, Math.hypot(sim.puck.pos.x - target.x, sim.puck.pos.z - target.z)); });
    results.push(best);
  }
  const avg = results.reduce((a, b) => a + b, 0) / results.length;
  check('6 m pass by a good passer goes through the target', avg < 1.2, `avg miss ${avg.toFixed(2)} m`);
}
{
  const sim = new Simulation();
  const p = carrier(sim, 0, -5, { passing: 0.3 });
  p.stamina = 0.1;
  run(sim, 0.1);
  const target = new Vector3(4, 0, 0);
  const results = [];
  for (let i = 0; i < 20; i++) {
    const tip = p.stickTip(new Vector3());
    p.pos.set(-5, 0.3, 0); p.vel.set(0, 0, 0); p.breath = 1; p.forced = false; sim.puck.reset(tip.x, tip.z); p.cooldown = 0; p.stamina = 0.1; run(sim, 0.05);
    p.intent.pass = { target };
    let best = 99; run(sim, 8, () => { best = Math.min(best, Math.hypot(sim.puck.pos.x - target.x, sim.puck.pos.z - target.z)); });
    results.push(best);
  }
  const avg = results.reduce((a, b) => a + b, 0) / results.length;
  check('long pass by a tired weak passer is less accurate', avg > 0.8, `avg miss ${avg.toFixed(2)} m`);
}
{
  const powers = [];
  for (const strength of [0.4, 1.0]) {
    const sim = new Simulation();
    const p = carrier(sim, 0, 0, { strength });
    run(sim, 0.1);
    p.charge = 1;
    p.intent.shoot = { dir: new Vector3(1, 0, 0), charge: 1 };
    const ev = run(sim, 0.05);
    powers.push(ev.find(e => e.type === 'shot')?.speed || 0);
  }
  check('stronger players shoot harder', powers[1] > powers[0], powers.map(v => v.toFixed(2)).join(' vs '));
}
{
  const sim = new Simulation();
  const p = carrier(sim, 0, POOL.length / 2 - 4.5, { strength: 1, passing: 1 });
  run(sim, 0.1);
  p.charge = 1;
  p.intent.shoot = { dir: new Vector3(1, 0, 0), charge: 1 };
  const ev = run(sim, 5);
  check('full power shot from 4.5 m reaches the goal', ev.some(e => e.type === 'goal'), `puck x=${sim.puck.pos.x.toFixed(2)}`);
}
{
  // Contest: strong vs weak player on the same puck; the strong one should win most ticks.
  let strongWins = 0;
  for (let i = 0; i < 30; i++) {
    const sim = new Simulation();
    const a = carrier(sim, 0, 0, { strength: 1 });
    const b = sim.add(new Player({ id: 9, team: 1, name: 'B', number: 2, stats: { strength: 0.4 } }));
    const tip = a.stickTip(new Vector3());
    b.pos.set(tip.x + 0.52, 0.3, tip.z - 0.14); b.yaw = Math.PI / 2; // facing -x, blade on the same puck
    run(sim, 0.5);
    if (a.hasPuck) strongWins++;
  }
  check('puck fights favour strength', strongWins > 17, `${strongWins}/30`);
}
{
  // Only players near the floor can play the puck.
  const sim = new Simulation();
  const p = sim.add(new Player({ id: 1, team: 0, name: 'A', number: 1 }));
  p.pos.set(0, 1.5, 0);
  const tip = p.stickTip(new Vector3());
  sim.puck.reset(tip.x, tip.z);
  run(sim, 0.1);
  check('mid-water player cannot reach the puck', !p.hasPuck);
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
