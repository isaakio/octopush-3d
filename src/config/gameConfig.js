// Core game tuning: pool, puck, player physics, breath, stamina, passing, match rules.
// Units: metres, seconds, kilograms. World axes: x = pool length, z = pool width, y = up.
// The pool floor is y = 0 and the water surface is y = POOL.depth.
// Values marked (CMAS) come from the official rules; everything else is tuned by feel.

export const POOL = {
  length: 25,          // (CMAS 21-25 m) end wall to end wall
  width: 15,           // (CMAS 12-15 m) side wall to side wall
  depth: 2.5,          // (CMAS 2-3.65 m) chosen value
  goalWidth: 3.0,      // (CMAS) scoring trough length
  goalFrameLength: 3.36, // (CMAS) whole metal frame length
  goalDepth: 0.12,     // (CMAS) goal volume, end line to front edge of trough
  goalHeight: 0.18,    // (CMAS) goal volume height
  goalAreaRadius: 3,   // (CMAS) solid arc
  penaltyAreaRadius: 6,// (CMAS) dotted arc
  cornerRadius: 1,     // (CMAS) corner rule arc
  subZoneFrom: 5,      // (CMAS) substitution area starts 5 m from own end line ...
  subZoneTo: 10,       // ... and ends 10 m from it
  subSide: 1,          // +1 = both sub areas on the +z side of the pool (deck side)
  deckWidth: 3.5,      // visual only
};

export const PUCK = {
  radius: 0.04,        // (CMAS) 80 mm diameter
  thickness: 0.03,     // (CMAS) 30 mm
  mass: 1.3,           // (CMAS) 1.3 kg
  // Effective gravity after buoyancy: density ~8600 kg/m3 so g * (1 - 1000/8600).
  gravity: 8.67,
  floorFriction: 0.12,  // sliding friction coefficient on tiles (assumed; raised so shots don't skate)
  floorDrag: 0.55,      // extra linear water drag while sliding (1/s, assumed)
  waterDrag: 0.35,      // quadratic drag while in the water column (1/m, assumed)
  wallRestitution: 0.45,
  floorRestitution: 0.25,
  maxSpeed: 9,          // horizontal cap (vertical lift is not capped, so full flicks can lob)
};

export const PLAYER = {
  eyeFloorHeight: 0.3,  // eye height when lying flat on the floor
  bodyRadius: 0.24,     // collision sphere radius (head/shoulders and hips)
  bodyLength: 0.75,     // distance from the head sphere to the hip sphere
  wallMargin: 0.35,
  swimAccel: 3.0,       // m/s^2 from finning
  sprintAccel: 4.6,
  drag: 2.0,            // linear drag (1/s). Terminal speed = accel / drag -> 1.5 m/s cruise, 2.3 sprint
  verticalAccel: 2.6,   // Space / C
  buoyancy: 0.12,       // slight upward drift with full lungs (m/s^2)
  // At the surface the head floats. Looking down = face in water with snorkel up.
  surfaceEyeUp: 0.1,    // eye above surface when looking level/up
  surfaceEyeDown: -0.07,// eye below surface when looking down (still breathing via snorkel)
  snorkelBreathDepth: 0.14, // snorkel tip is above water while eye is within this of the surface
  autoSurfaceSpeed: 1.6,
  turnRateBot: 5.5,     // rad/s max turn rate for bots (the human turns with the mouse)
  turnRateCarrying: 3.5,// bots look/turn slower with the puck
  bodyTurnRateCarrying: 6.5, // rad/s: how fast your body (and stick) follows your view while carrying
  // Stick reach: the stick blade can touch the floor only when the eye is low.
  reachHeight: 0.75,    // max eye height above floor to play the puck
  stickForward: 0.52,   // blade distance ahead of the eye (horizontal)
  stickSide: 0.14,      // blade offset to the stick-hand side
  stickContactRadius: 0.22, // puck within this horizontal distance of the blade = contact
};

export const BREATH = {
  // Seconds of calm underwater work for a player with breathHold stat = 1.0.
  // Each player's stat scales this (roster stats range ~0.8-1.2 -> ~22-34 s).
  baseHoldSeconds: 28,
  sprintMultiplier: 1.8,   // drain multiplier while sprinting
  contestMultiplier: 1.6,  // drain multiplier while fighting for the puck
  shotCost: 0.03,          // breath fraction used by a full-power shot
  fullRecoverySeconds: 6,  // 0 -> 100% at the surface with full stamina
  lowStaminaRecoveryFactor: 0.55, // recovery speed at 0 stamina
  forcedResumeLevel: 0.5,  // after blacking out to 0, cannot dive until this level
  warningLevel: 0.25,
};

export const STAMINA = {
  sprintDrainPerSec: 0.06,
  contestDrainPerSec: 0.03,
  shotCost: 0.05,
  passCost: 0.01,
  swimDrainPerSec: 0.006,  // working underwater (not sprinting) slowly tires you
  regenPerSec: 0.01,       // resting underwater
  surfaceRegenPerSec: 0.035,
  benchRegenPerSec: 0.12,
  // Multiplies all stamina recovery. Set from the Settings slider "Stamina recovery".
  recoveryMultiplier: 1,
  lowThreshold: 0.35,      // below this, speed and strength start to fall
  minFactor: 0.6,          // performance multiplier at 0 stamina
};

export const PASSING = {
  minDistance: 1.5,
  maxDistance: 10,
  carry: 1.2,               // passes are hit to roll this far past the aim point (arrive with pace)
  // Base aim error in degrees for passing stat 0 (stat 1 = error * 0.25).
  baseErrorDeg: 9,
  errorPerMetre: 0.6,       // extra degrees per metre of pass distance
  lowStaminaErrorDeg: 6,    // extra degrees at 0 stamina
  speedErrorFrac: 0.12,     // +/- fraction of pass speed error at passing stat 0
  cooldown: 0.35,
};

export const SHOOTING = {
  chargeTime: 0.9,          // seconds to full charge
  minSpeed: 2.2,            // flick speed at zero charge (m/s)
  maxSpeed: 7.5,            // at full charge, strength 1, full stamina
  minLift: 0.4,             // vertical speed added by a flick (m/s)
  maxLift: 2.4,             // linear part of the lift (low/medium flicks stay low and fast)
  // Shot height ("loft", 0..1) is chosen separately from power (scroll wheel for you).
  // Extra lift = loftLift * loft^1.5 * charge: loft 0 keeps a flick low and fast,
  // full loft at full charge lobs the puck ~2 m high; low charge + high loft is a soft chip.
  loftLift: 8,
  loftStep: 0.1,            // one scroll-wheel notch
  defaultLoft: 0.2,
  baseErrorDeg: 6,
  cooldown: 0.5,
};

// Curl (CMAS 16.3.12.1 note: curling while in possession is legal): the player pivots around
// the puck, keeping the blade on it, and ends up facing the other way.
export const CURL = {
  duration: 0.55,           // seconds for the full pivot
  angle: Math.PI,           // 180 degrees
  staminaCost: 0.02,
  breathCost: 0.01,
  cooldown: 0.3,
};

export const BODY_BLOCK = {
  // Swimmers low in the water are obstacles: a sliding/low puck deflects off them.
  maxEyeHeight: 0.7,        // only players this close to the floor block
  radius: 0.17,             // torso half-width
  height: 0.34,             // top of the body above the floor
  restitution: 0.25,
};

export const CONTEST = {
  // When sticks from both teams touch the puck, holding strength decides who keeps it.
  holdRandomness: 0.35,     // random swing in the tug-of-war each tick
  tugRate: 4,               // how fast a stick fight swings (per second per unit of strength difference)
  flipAt: 0.5,              // tug needed to take the puck off the current holder
  leverage: 0.5,            // random positional advantage drawn at the start of each fight
  // Carrying: the puck sits firmly on the blade and follows it.
  holdStiffness: 40,        // how tightly an uncontested puck follows the blade (1/s)
  contestStiffness: 10,     // looser while two sticks are fighting over it
  maxCarrySpeed: 5.5,       // blade faster than this (m/s, e.g. a violent spin while sprinting) = puck slips off
};

export const MATCH = {
  halfMinuteOptions: [3, 5, 10, 15], // CMAS: 15
  defaultHalfMinutes: 5,
  halfTimeBreakSeconds: 8,           // CMAS: 3 minutes (shortened for play)
  startCountdownSeconds: 3,
  goalCelebrationSeconds: 3,
  stopClockFinalSeconds: 120,        // (CMAS 14.2.3.1) clock stops at breaks in last 2 min
  restartSetupSeconds: 6,            // minimum time for teams to position for an advantage puck
  restartMaxWait: 15,                // ...the referee waits up to this long for everyone to retreat
  advantageRetreat: 3,               // (CMAS) infringing team retreats 3 m
  advantagePossessionTime: 5,        // (CMAS) offended team must take possession within 5 s
  advancePenalty: 3,                 // (CMAS) puck advanced 3 m if infringers do not retreat
  restartMinFromSide: 2,             // (CMAS)
  restartMinFromEnd: 5,              // (CMAS)
  cornerHoldSeconds: 5,              // corner rule threshold (simplified)
  falseStartDistance: 1.0,           // metres from the wall before the buzzer = false start
  teamSize: 6,
  substitutes: 4,
};

export const FOULS = {
  obstructionMinDistFromPuck: 1.8, // contact further than this from the puck = obstruction
  obstructionMinSpeed: 1.0,        // approach speed needed (m/s) so brushing is not a foul
  bargeSpeed: 1.7,                 // charging the puck carrier faster than this = barging
  cooldown: 1.5,
};

// Third-person camera.
export const CAMERA = {
  height: 0.75,          // above the swimmer
  bodyOffset: 0.9,       // distance is measured from the hips (this far behind the head)
  lookAhead: 1.6,        // follow cam looks this far ahead of you
  smoothing: 9,          // higher = snappier follow (1/s)
  comfortSmoothing: 5,   // with Motion comfort on (smoother, less jerky)
  puckCamMinDist: 1.3,   // closer than this to the puck, puck cam behaves like the follow cam
  wallPadding: 0.2,
};

// Which team you play for (set by the match). Tags/outlines are coloured by side, not by team:
// your team-mates always get the 'friend' colour, the opponents the 'foe' colour.
export const SIDE = { humanTeam: 0 };
// Colour palettes (Settings > Accessibility). All pairs differ in brightness as well as hue.
export const PALETTES = {
  default:     { label: 'Blue / Orange',  friend: '#39c6ff', foe: '#ff6a3d', friendName: 'blue', foeName: 'orange' },
  blueYellow:  { label: 'Blue / Yellow',  friend: '#4d7dff', foe: '#ffd23f', friendName: 'blue', foeName: 'yellow', note: 'Red-green colour blindness' },
  tealMagenta: { label: 'Teal / Magenta', friend: '#2fe0c0', foe: '#ff4fb8', friendName: 'teal', foeName: 'magenta', note: 'Blue-yellow colour blindness' },
  whiteRed:    { label: 'White / Red',    friend: '#f4f8ff', foe: '#ff2a2a', friendName: 'white', foeName: 'red', note: 'Maximum contrast' },
};
export const TEAM_COLORS = { ...PALETTES.default };
export function setPalette(name) { Object.assign(TEAM_COLORS, PALETTES[name] || PALETTES.default); }
export const FRIEND_COLOR = PALETTES.default.friend;
export const FOE_COLOR = PALETTES.default.foe;
export function sideColor(team) { return team === SIDE.humanTeam ? TEAM_COLORS.friend : TEAM_COLORS.foe; }

export const TEAMS = [
  { name: 'White', short: 'WHT', cap: 0xf2f2f2, suit: 0xe9eef2, stick: 0xf5f5f5, tag: '#39c6ff', outline: 0x39c6ff },
  { name: 'Black', short: 'BLK', cap: 0x1a1a1a, suit: 0x222831, stick: 0x111111, tag: '#ff6a3d', outline: 0xff6a3d },
];
