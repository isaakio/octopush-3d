// ============================================================================
//  BOT TUNING
//  Everything that controls how bots think lives here. Bots use exactly the same
//  physics, breath, stamina and stick rules as the human player.
// ============================================================================

export const BOT_DIFFICULTY = {
  easy: {
    label: 'Easy',
    reactionTime: 0.6,       // seconds between decisions (plus jitter)
    reactionJitter: 0.25,
    perceptionNoise: 0.6,    // metres of error when judging where the puck is
    passErrorMultiplier: 1.8,// multiplies the normal pass aim error
    decisionQuality: 0.45,   // chance of picking the best option (else a random reasonable one)
    shotPower: 0.6,          // fraction of max charge used when shooting
    shotRange: 4.5,          // shoots from this close to the goal
    // Breath management: surface when breath falls below this ...
    surfaceAt: 0.1,
    surfaceAtJitter: 0.1,    // ... +/- random, so easy bots sometimes run out
    diveAt: 0.55,            // ... and go back down once breath is at least this
    maxDroppers: 1,          // how many teammates can be on the bottom chasing at once
    pressDistance: 4,        // engage the puck carrier when this close
    avoidContact: 0.3,       // how hard they steer away from illegal body contact (0-1)
    sprintWillingness: 0.4,
    subStamina: 0.15,        // go to the bench below this stamina ...
    subAfterSeconds: 400,    // ... or after this long in the water (rolling subs, like real teams)
  },
  medium: {
    label: 'Medium',
    reactionTime: 0.35,
    reactionJitter: 0.15,
    perceptionNoise: 0.3,
    passErrorMultiplier: 1.2,
    decisionQuality: 0.72,
    shotPower: 0.8,
    shotRange: 5,
    surfaceAt: 0.2,
    surfaceAtJitter: 0.06,
    diveAt: 0.75,
    maxDroppers: 2,
    pressDistance: 6,
    avoidContact: 0.6,
    sprintWillingness: 0.65,
    subStamina: 0.25,
    subAfterSeconds: 180,
  },
  hard: {
    label: 'Hard',
    reactionTime: 0.18,
    reactionJitter: 0.06,
    perceptionNoise: 0.1,
    passErrorMultiplier: 0.8,
    decisionQuality: 0.93,
    shotPower: 0.95,
    shotRange: 5.5,
    surfaceAt: 0.28,         // comes up early with air to spare, like real players
    surfaceAtJitter: 0.03,
    diveAt: 0.9,
    maxDroppers: 2,
    pressDistance: 8,
    avoidContact: 0.9,
    sprintWillingness: 0.85,
    subStamina: 0.25,
    subAfterSeconds: 150,
  },
};

// Level for YOUR bot team-mates: 'same' = same as the opponents (picked in the menu),
// or force one of 'easy' | 'medium' | 'hard'.
export const TEAMMATE_DIFFICULTY = 'same';

// ---- Formations ---------------------------------------------------------------
// Named front to back, like real teams: "3-2-1" = 3 forwards, 2 halfbacks, 1 back.
// Each slot is relative to the puck, measured along the attack direction (ahead = +) and across
// the pool (lane, metres from centre, + = right). `laneFollow` = how much it slides with the puck,
// `minFromOwnGoal` keeps defenders from being dragged out, `drop` = eagerness to dive for the
// puck, `wall` = spot along the end wall at kick-off (+ = right), `line` = forward | mid | back,
// `guard` = the player who guards the goal mouth when the other team attacks.
const S = {
  LF: { role: 'Left Forward',   short: 'LF', line: 'forward', ahead: 1.5,  lane: -1.8, laneFollow: 0.7,  minFromOwnGoal: 6,   drop: 1.0 },
  CF: { role: 'Center Forward', short: 'CF', line: 'forward', ahead: 2.0,  lane: 0,    laneFollow: 0.75, minFromOwnGoal: 7,   drop: 1.0 },
  RF: { role: 'Right Forward',  short: 'RF', line: 'forward', ahead: 1.5,  lane: 1.8,  laneFollow: 0.7,  minFromOwnGoal: 6,   drop: 1.0 },
  LH: { role: 'Left Halfback',  short: 'LH', line: 'mid',     ahead: -0.8, lane: -4.8, laneFollow: 0.3,  minFromOwnGoal: 4,   drop: 0.8 },
  RH: { role: 'Right Halfback', short: 'RH', line: 'mid',     ahead: -0.8, lane: 4.8,  laneFollow: 0.3,  minFromOwnGoal: 4,   drop: 0.8 },
  C:  { role: 'Center',         short: 'C',  line: 'mid',     ahead: -2.8, lane: 0,    laneFollow: 0.5,  minFromOwnGoal: 3,   drop: 0.6 },
  LB: { role: 'Left Back',      short: 'LB', line: 'back',    ahead: -5.2, lane: -2.2, laneFollow: 0.35, minFromOwnGoal: 2.2, drop: 0.45 },
  RB: { role: 'Right Back',     short: 'RB', line: 'back',    ahead: -5.2, lane: 2.2,  laneFollow: 0.35, minFromOwnGoal: 2.2, drop: 0.45 },
  FB: { role: 'Fullback',       short: 'FB', line: 'back',    ahead: -6.0, lane: 0,    laneFollow: 0.35, minFromOwnGoal: 2.2, drop: 0.4 },
};
const slot = (k, wall, extra = {}) => ({ ...S[k], wall, ...extra });

export const FORMATIONS = {
  '3-2-1': { label: '3-2-1', desc: 'Classic attacking shape: three forwards, two halfbacks, one fullback.',
    slots: [slot('LF', -1.5), slot('CF', -0.5), slot('RF', 1.5), slot('LH', -2.5, { ahead: -1.6, lane: -4.2 }), slot('RH', 2.5, { ahead: -1.6, lane: 4.2 }), slot('FB', 0.5, { guard: true })] },
  '2-3-1': { label: '2-3-1', desc: 'Balanced: two forwards, two halfbacks and a centre, one fullback.',
    slots: [slot('LF', -1.5), slot('RF', 1.5), slot('LH', -2.5), slot('RH', 2.5), slot('C', -0.5), slot('FB', 0.5, { guard: true })] },
  '2-2-2': { label: '2-2-2', desc: 'Solid: two forwards, two halfbacks, two backs.',
    slots: [slot('LF', -1.5), slot('RF', 1.5), slot('LH', -2.5, { ahead: -1.5, lane: -4.0 }), slot('RH', 2.5, { ahead: -1.5, lane: 4.0 }), slot('LB', -0.5, { guard: true }), slot('RB', 0.5)] },
  '1-3-2': { label: '1-3-2', desc: 'Defensive: one striker, a midfield of three, two backs.',
    slots: [slot('CF', -0.5, { ahead: 2.2 }), slot('LH', -2.5, { ahead: -0.5 }), slot('C', 0.5, { ahead: -1.8 }), slot('RH', 2.5, { ahead: -0.5 }), slot('LB', -1.5, { guard: true }), slot('RB', 1.5)] },
  '3-1-2': { label: '3-1-2', desc: 'Front-heavy with a safe back line: three forwards, a centre, two backs.',
    slots: [slot('LF', -1.5, { lane: -2.4 }), slot('CF', -0.5), slot('RF', 1.5, { lane: 2.4 }), slot('C', 0.5, { ahead: -2.2 }), slot('LB', -2.5, { guard: true }), slot('RB', 2.5)] },
  '1-2-3': { label: '1-2-3', desc: 'Park the bus: one forward, two halfbacks, three at the back.',
    slots: [slot('CF', 0.5, { ahead: 1.8 }), slot('LH', -1.5, { ahead: -1.2, lane: -4 }), slot('RH', 1.5, { ahead: -1.2, lane: 4 }), slot('LB', -2.5, { lane: -3 }), slot('FB', -0.5, { guard: true }), slot('RB', 2.5, { lane: 3 })] },
};
export const DEFAULT_FORMATION = '2-3-1';
export const formationSlots = name => (FORMATIONS[name] || FORMATIONS[DEFAULT_FORMATION]).slots;
// Back-compat: the default formation's slots and role names.
export const FORMATION = formationSlots(DEFAULT_FORMATION);
export const POSITION_CHOICES = FORMATION.map(s => s.role);

// ---- Personalities ---------------------------------------------------------------
// Modifiers on top of the difficulty level. Bias values are added to the score of each
// carrier option (shoot / pass / dribble / curl); Mul values multiply difficulty values;
// Add values are added (breath thresholds are fractions of a full breath).
export const PERSONALITIES = {
  balanced:      { label: 'Balanced', desc: 'Plays the percentages. No quirks.' },
  teamPlayer:    { label: 'Team player', desc: 'Looks for the pass first and drops in to support.', passBias: 1.2, shootBias: -0.4, dribbleBias: -0.3, supportMul: 1.5 },
  greedy:        { label: 'Greedy', desc: 'Hogs the puck: dribbles and shoots, hardly ever passes.', passBias: -1.6, shootBias: 1.0, dribbleBias: 0.9, shotRangeAdd: 1.0, dropMul: 1.3 },
  overconfident: { label: 'Overconfident', desc: 'Shoots from anywhere, dribbles into crowds and stays down too long.', shootBias: 1.2, shotRangeAdd: 2.5, dribbleBias: 0.6, pressureMul: 0.35, curlBias: 0.6, surfaceAtAdd: -0.1 },
  aggressive:    { label: 'Aggressive', desc: 'Presses hard and sprints into tackles. Gives away more fouls.', pressMul: 1.6, sprintMul: 1.5, avoidContactAdd: -0.45, dropMul: 1.4 },
  scared:        { label: 'Scared', desc: 'Avoids contact, gets rid of the puck fast and surfaces early.', passBias: 0.8, dribbleBias: -0.6, shootBias: -0.5, pressureMul: 1.8, pressMul: 0.5, dropMul: 0.6, avoidContactAdd: 0.35, surfaceAtAdd: 0.12, sprintMul: 0.6 },
  shy:           { label: 'Shy', desc: 'Hangs back, rarely goes for the puck, passes it on quickly.', passBias: 0.6, shootBias: -0.8, dropMul: 0.5, supportMul: 0.3 },
  lazy:          { label: 'Lazy', desc: 'Slow to join in and rests at the surface a lot.', reactionMul: 1.5, dropMul: 0.6, diveAtAdd: 0.12, sprintMul: 0.4, supportMul: 0.4 },
  playmaker:     { label: 'Playmaker', desc: 'Calm on the puck: curls out of trouble and picks the smart pass.', passBias: 0.5, curlBias: 0.8, pressureMul: 0.7, decisionAdd: 0.12 },
};
export const PERSONALITY_KEYS = Object.keys(PERSONALITIES);
export const traitsOf = key => PERSONALITIES[key] || PERSONALITIES.balanced;

/** A bot's difficulty values adjusted by its personality (returns a new object). */
export function applyPersonality(diff, key) {
  const t = traitsOf(key);
  const clamp01 = v => Math.max(0, Math.min(1, v));
  return {
    ...diff,
    reactionTime: diff.reactionTime * (t.reactionMul ?? 1),
    decisionQuality: clamp01(diff.decisionQuality + (t.decisionAdd ?? 0)),
    surfaceAt: Math.max(0.04, diff.surfaceAt + (t.surfaceAtAdd ?? 0)),
    diveAt: Math.min(0.98, diff.diveAt + (t.diveAtAdd ?? 0)),
    pressDistance: diff.pressDistance * (t.pressMul ?? 1),
    avoidContact: clamp01(diff.avoidContact + (t.avoidContactAdd ?? 0)),
    sprintWillingness: clamp01(diff.sprintWillingness * (t.sprintMul ?? 1)),
    shotRange: diff.shotRange + (t.shotRangeAdd ?? 0),
  };
}

export const BOT_TACTICS = {
  passLookahead: 0.6,       // lead a moving receiver by this many seconds
  openSpaceRadius: 1.6,     // a receiver is "open" if no opponent is this close to the lane
  pressureRadius: 1.3,      // opponent this close in front = under pressure
  hoverDepth: 0.0,          // bots waiting their turn float at the surface
  carryTowardGoalBias: 0.8, // how much a carrier prefers dribbling forward vs sideways
};
