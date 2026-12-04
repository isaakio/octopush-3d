# Octopush 3D: first-person underwater hockey

A 3D browser game of **Underwater Hockey (Octopush)**, built with Three.js and Vite. You play in first person, 6 v 6, against bots on the bottom of a 25 × 15 m pool. Breath, stamina, rolling substitutions and a simplified CMAS referee are all in.

- Rules research and design decisions, with sources: [RULES_AND_DESIGN.md](RULES_AND_DESIGN.md)

![Octopush 3D: a contest for the puck at the outdoor pool in the evening](media/screenshot.jpg)

**Gameplay video (15 s):** [media/octopush-gameplay.mp4](media/octopush-gameplay.mp4)

## How to run

You need [Node.js](https://nodejs.org) 18 or newer. Nothing else is required, and no paid services are used.

```bash
npm install
npm run dev
```

Vite opens the game in your browser at http://localhost:5173. Click to capture the mouse, and use **Esc** to pause.

**Windows:** you can also just double-click **`start.bat`**. If PowerShell says *"npm.ps1 cannot be loaded because running scripts is disabled"*, use `npm.cmd` in place of `npm` (for example `npm.cmd run dev`). That avoids the blocked script without changing any security settings.

Other commands:

```bash
npm test                       # headless physics / breath / passing checks
node tests/match.test.js hard 5  # bot-vs-bot match simulation (difficulty, minutes per half)
npm run build                  # static build in dist/ (serve with `npm run preview`)
```

## Game modes

**Match:** you and 5 bot team-mates against 6 bots. Each team has 4 substitutes, who sit on their team's bench.
- **Choose White or Black** in the Match menu. Your team-mates always have blue tags and outlines, and opponents orange.
- **Barging fouls** can be switched off in the Match menu or Settings.
- **Pick a formation** for each team in the Match menu: 3-2-1, 2-3-1 (default), 2-2-2, 1-3-2, 3-1-2 or 1-2-3. Formations are named front to back, so 3-2-1 means three forwards, two halfbacks and one back. Each one changes where bots wait, who drops for the puck and who guards the goal.
- **Pick your position** in the Match menu from the positions of your formation. The bot in that spot swaps to your old one.
- **Venue:** Aquatic centre (indoor), Championship arena (dark hall with a lit pool) or Outdoor pool. The outdoor pool has **time of day** (day, evening, night with floodlights and underwater pool lights) and **weather** (sunny, cloudy, or rain with falling drops, surface ripples and rain sound). Also in Settings > Video, so it applies to training too.
- **Who has the puck:**
  - a coloured ring under the puck (team colour; flashing yellow in a stick fight)
  - a **PUCK** or **FIGHT** badge on the player's name tag
  - a "PUCK: …" line under the scoreboard
- Two halves (3, 5, 10 or 15 minutes each), a scoreboard, the clock, half-time, and a full-time result screen with stats.
- **Start and after each goal:** hold your end wall at the surface until the buzzer, then race for the puck on the centre spot. Swimming off the wall early is a *false start*.
- **Fouls:** the other team gets an **advantage puck**. The puck is placed at the foul, and the team that fouled must retreat behind a red 3 m line shown on the floor. The foul and the rule number are explained on screen.
  - The referee waits at least 6 s. If you're the one who has to retreat, it waits up to 15 s for you, with "waiting for YOU" shown in the panel.
- **Substitution:**
  1. Press **T**. A blue **SUB AREA** marker points you to your team's bench, which has a banner, flags and a "SUBS" panel on the pool wall.
  2. Swim there on the surface.
  3. You stand on the deck and recover while a bot plays your position. You can walk anywhere on the deck around the pool (WASD, Shift to hurry), but you can't jump in.
  4. To come back on, press **T** and walk to your sub area (a marker guides you). The bot covering you comes off when you get there, and you slide into the water where you're standing.
  - Bots also rotate through the bench during the match.

**Teams & players** (main menu, or the button in the Match menu):
- **Your player:** name, cap number, gender (body shape), skin tone, fin and snorkel colour, stick hand and your stats.
- **Every bot on both teams:** name, cap number, position (or bench), gender, skin tone, fin and snorkel colour, stick hand, **stats** (speed, breath hold, strength, passing, rated 0-100 with an overall rating), and **personality**.
- **Formation** for each team, on a pool diagram. Click a player on the diagram or the bench to edit them.
- *Randomize this player* and *Randomize whole team* buttons.
- Everything is saved in the browser and applies from the next match. Caps and sticks stay the team colour (White/Black), as the rules require.

**Personalities** change how a bot plays on top of the difficulty level:

| Personality | How they play |
|---|---|
| Balanced | No quirks |
| Team player | Looks for the pass first, drops in to support from midfield too |
| Greedy | Dribbles and shoots, hardly ever passes, always goes for the puck |
| Overconfident | Shoots from long range, dribbles into crowds, ignores pressure, stays down too long (may black out) |
| Aggressive | Presses hard, sprints into tackles, avoids contact less (gives away more fouls) |
| Scared | Avoids contact, gets rid of the puck fast, surfaces early, rarely presses |
| Shy | Hangs back, rarely goes for the puck, passes quickly, doesn't join attacks |
| Lazy | Slow to react, rests at the surface a lot, rarely sprints |
| Playmaker | Calm on the puck: curls out of trouble and picks smarter passes |

In test matches, a greedy team made about a third as many passes as a team of team players, and an aggressive team beat a scared one clearly.

**Training:** you are alone in the pool. Breath and stamina can be switched off in the Training menu to practise skills only. Each drill ends with a stats screen, and best scores are saved in the browser.
1. **Free swim:** dribble, pass and flick freely. Pause and choose *End drill* to see stats.
2. **Shooting:** 10 shots at goal from random spots. Shows goals, accuracy and shot power (m/s plus a bar).
3. **Wall passing:** hit the lit target panels at the base of the walls. Scores accuracy, and the wall rebounds the puck back to you.
4. **Puck control slalom:** carry the puck past 6 markers on the arrowed side. It's timed, with +3 s for each wrong side.
5. **Breath hold:** dive, dribble between two floor circles (reps), surface and recover, 5 times. Tracks dive times, reps and recovery time.

## Controls

| Input | Action |
|---|---|
| Mouse | Look (you swim where you look) |
| W / S | Swim forward / back |
| A / D | Strafe |
| Space / C | Rise / dive |
| Shift | Sprint (uses more breath and stamina) |
| Left click | Push-pass along the floor to the green ring (where you look) |
| Right click (hold) | Charge a flick or shot (power); release to shoot |
| Scroll wheel (or Z / X) | Shot **height**, in 10% steps: scroll up for higher, down for lower. It stays set between shots |
| Q / E | **Curl** left / right: pivot 180° around the puck, keeping it on your stick |
| R | Surface to breathe |
| T | Request substitution / come back on |
| Esc or P | Pause |
| H | Hide or show the controls reminder |
| F | Call for the puck ("I'm open! Pass!"): a team-mate with the puck looks to pass to you |
| V | Switch between first person and third person |
| Y | Puck cam on/off (third person camera locked on the puck, like Rocket League's ball cam) |
| M | Sound on/off |

To change a key, go to **Settings > Controls** (or **Controls** in the main or pause menu), click the key and press the new one. A key that is already used swaps over. Changes are saved in the browser. The defaults are in **`src/config/keybindings.js`**.

### Tips
- Your stick only reaches the puck when you're **near the bottom**. The HUD says `MID-WATER` when you're too high.
- Look **down** while at the surface to put your face in the water. You keep breathing through the snorkel and can watch the play below.
- **Curl (Q/E)** when a defender is in front of you: you swing round the puck and come out facing the other way with the puck still on your stick. Bots do this too.
- The puck sits firmly on your stick. Glance around freely: your body and stick follow your view smoothly while you carry. Only a stick fight or a violent spin at full sprint knocks it loose.
- **Shot preview:** while you hold right-click, a dotted arc shows where the shot will go. It marks where the puck lands and where it stops, and shows air distance, peak height and total distance. **ON TARGET** (green) means it will go in; **OVER THE GOAL** (red) means it will hit the wall above. It uses the real puck physics but ignores bodies in the way and the small random aim error. In third person the camera lifts to show the arc.
- **Power and height are separate.** Holding right-click sets power (how far and fast). The **scroll wheel** sets height (0–100%, shown on the HEIGHT gauge next to the charge ring). At full power, 0% height is a fast shot about 23 cm high, 50% about 80 cm, and 100% a lob about **2 m** high. Low power with high height gives a soft chip over a defender. For goal shots keep the height low, because the goal is only 18 cm tall.
- The ring colour shows expected pass accuracy: green is accurate; yellow or red means the pass is long or you're tired.

## Settings

Settings has seven tabs, plus a **search box** that finds any setting across all of them. Every option has a short explanation, and changes are saved in the browser.

- Each tab has a **Reset to defaults** button.
- It works fully with the keyboard: Tab moves between options, the arrow keys switch tabs, and **Esc** goes back.
- Sliders have **−/+** buttons and show their value.
- Switches say **On/Off** in words as well as colour.

| Tab | What's in it |
|---|---|
| **General** | Stick hand, bot difficulty, half length, barging fouls, **unlimited breath & stamina** (Off / You only / Everyone), stamina recovery (0.25x–3x), breath and stamina in training |
| **Video** | Graphics High/Low (Low turns off shadows and caustics, lowers the resolution and reduces bubbles), field of view (65–110°), brightness, dive-mask frame, **venue**, **time of day**, **weather** |
| **Camera** | First or third person, puck cam, third-person distance, **motion comfort** (no head bob, sway or lean) |
| **Interface** | Name tags and tag size, coloured outlines, pool radar, shot trajectory preview, controls reminder, HUD size, crosshair size, puck marker size |
| **Audio** | Sound on/off, master, music, effects, ambience, crowd and interface volumes |
| **Controls** | Mouse sensitivity, invert Y, invert scroll wheel, **tap to sprint**, **click to charge shots**, and the full **key rebinding** table (keys and the pass/shoot mouse buttons) |
| **Accessibility** | **Menu text size**, **high contrast**, **colour palette** for team-mates and opponents, **reduce flashing**, **game speed** (50–100%, slow motion for more reaction time), plus the size, motion and hold/toggle options from the other tabs |

**Accessibility options:**
- **Menu text size** (85–160%) and **HUD size** (75–175%) scale text and buttons without breaking the layout.
- **High contrast** makes panels solid and gives the text, bars, buttons and crosshair stronger outlines.
- **Colour palettes** for tags, outlines and the radar:
  - Blue/Orange (default)
  - Blue/Yellow (red-green colour blindness)
  - Teal/Magenta (blue-yellow colour blindness)
  - White/Red (maximum contrast)
- **Reduce flashing** stops pulsing warnings, the screen splash and animated pop-ups. It starts on if your system asks for reduced motion.
- **Game speed** slows the whole simulation down.
- **Tap to sprint** and **click to charge shots** replace holding a key or button.

### Sound
All sound is generated in the browser with the Web Audio API. There are no sound files, and it works offline.
- **Underwater vs above water:** everything is muffled with less echo when your head is under, and clear with the hall's reverb above.
  - Ambience: a low pool hum and bubbles underwater; lapping water and the hall above.
  - A gulp and bubble rush when you dive, and a splash when you break the surface.
- **You:**
  - snorkel breathing at the surface (harder after long dives), a snorkel-clearing blast when you come up
  - a heartbeat as your air runs low, a strain when you're forced up, a gasp when you get there
  - fin kicks, a curl whoosh, and a rising hum while you charge a shot
- **Puck and sticks:** a stick clack on pickups, passes and shots; the puck scraping on the tiles; a thunk off walls; a thud off bodies; clattering sticks in a stick fight; a metallic clang in the goal trough.
- **Referee and match:** the underwater horn has a different pattern for start, restart, foul, goal, half-time and full-time. There are countdown beeps at the wall.
- **Crowd:** a cheer for your goals, a groan for goals against, "ooh" on near misses, and applause.
- **Other players:** splashes when substitutes jump in, collision bumps, and fin wash from sprinters.
- **Interface:** menu clicks and hovers, a foul chime and a goal sting.
- Other players' sounds and the puck are positioned in 3D.
- **Music:** a generated, deep and subtle laid-back groove in D major at 84 BPM. It uses a warm pad, a mellow low electric piano, sparse nylon-string guitar (a physical string model), a deep round bass and soft brushed drums. The whole mix is low-passed so nothing is bright or high-pitched. It never repeats exactly. There are no drums in the menus, a light groove in training and a relaxed full groove in matches. It is muffled a little more when your head is underwater.
- Settings has volume sliders for Master, Effects, Ambience, Crowd, **Music** and Interface, plus a Sound on/off switch (**M** in game). Sound starts on your first click or key press, because browsers block audio until then.

### Cameras
- **First person** (default): you see through your mask.
- **Third person, follow cam:** the camera sits behind you and faces where you're swimming.
- **Third person, puck cam:** the camera stays behind you on the line from the puck and keeps the puck in view, while the mouse still steers your swimmer.
- The third-person camera stays inside the pool, and stays under the surface while you're underwater.
- On the bench deck the view is always first person.

## Tuning

Everything tunable is in `src/config/`:

| File | What's in it |
|---|---|
| `gameConfig.js` | Pool size and depth, goal and puck (CMAS values marked), puck friction and drag, swim speeds, **breath** (`BREATH.baseHoldSeconds`, drain multipliers, recovery), **stamina** drains and regen, passing error, shot power and lift, stick-fight tuning, body blocking, match timings and foul thresholds |
| `botConfig.js` | **All bot settings.** `BOT_DIFFICULTY.easy / medium / hard` covers reaction time, perception noise, pass error, decision quality, shot power and range, breath management (`surfaceAt`, `diveAt`), how many teammates dive at once, pressing, contact avoidance, sprinting and when to substitute (`subStamina`, `subAfterSeconds`). Also `TEAMMATE_DIFFICULTY` (default `'same'` as the opponents), `FORMATIONS` (every formation's slots: position, lane, eagerness, wall spot, goal guard), `PERSONALITIES` (the modifiers each personality applies) and `BOT_TACTICS` |
| `teamSetup.js` | Default player profile and random rosters, name lists, skin/fin/snorkel colours, the editable stat ranges (`STAT_EDIT`) and `HUMAN_STATS` |
| `keybindings.js` | Keys and mouse buttons |
| `settings.js` | Default player settings |

**Player stats** (edit them on the Teams & players screen; defaults in `src/config/teamSetup.js`):
- Ratings 0-100 map onto these ranges: speed 0.85-1.15, breath hold 0.7-1.4, strength 0.3-1.0, passing 0.3-1.0. Your default stats are `HUMAN_STATS`; random bots are rated 40-90.
  - **strength** affects shot power and how well a player holds the puck in stick fights.
  - **passing** affects pass and shot accuracy.
  - **breathHold** multiplies the base breath time.
  - **speed** multiplies swim acceleration.

**What difficulty changes, and what it doesn't:**
- Bots use exactly the same physics, breath, stamina and stick rules as you. Nothing is infinite and the puck isn't magnetic.
- Difficulty only changes how fast and how well they decide:
  - reactions
  - reading the puck
  - pass and shot choice and accuracy
  - shot power
  - when they come up for air
  - teamwork (how many drop at once, pressing)

## Code layout

```
src/
  main.js              game loop, state machine (menu / playing / paused / results), camera
  audio/audioEngine.js all sound effects (Web Audio synthesis), underwater mix, 3D positioning
  audio/music.js       generative background music
  config/              keybindings, game tuning, bot tuning, saved settings
  sim/                 rendering-free simulation (also runs in Node tests)
    player.js          swimmer physics, breath, stamina, head/body turn, pass & shot
    puck.js            puck sliding / flight / walls / goal detection
    simulation.js      collisions, stick contact, stick fights, dribbling, body blocking
    roster.js          builds the squads from the team setup (looks, stats, lineup)
  ai/
    teamTactics.js     formation, "cycling" (who dives), goal defence, substitutions
    bot.js             individual bot decisions (breath, engage, carry, pass, shoot)
  rules/referee.js     match flow, clock, goals, fouls, advantage puck, false start, subs
  modes/               matchMode.js, trainingMode.js (5 drills), drills.js (menu list)
  render/              pool, deck, venues (hall.js indoor/arena, venue.js outdoor, sky, weather, rain),
                       water, caustics, swimmer models (male/female), first-person arm, effects
  input/               keyboard/mouse with pointer lock, human controller
  ui/                  HUD, menus, settings schema, Teams & players screen, CSS
tests/                 headless tests (npm test) and match simulation
```

## License

[MIT](LICENSE) © 2026 Isaak Campbell
