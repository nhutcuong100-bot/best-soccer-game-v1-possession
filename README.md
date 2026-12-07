# Lantern Quay Soccer

A 5-a-side possession football game: Lantern Rovers vs Tidebreakers, two
minutes at the Lantern Quay stadium. Built for the make.fun "best soccer
game" bounty (`best-soccer-game-20261207-1600`).

## Play

Serve `game/` with any static server and open `game/index.html` in desktop
Chrome (or run `node serve.ts` and open http://localhost:8080). No network
requests: every file the game loads lives under `game/`.

- **WASD / arrows** — move the player you steer (white ring, name above)
- **Shift** — sprint (drains stamina; an empty tank cannot chase the next ball)
- **X** — short pass to the best teammate in your direction
- **Z** — through ball ahead of the furthest forward teammate
- **Hold C** — charge a shot, release to strike (steer up/down to aim a corner)
- **Click** — pass toward the clicked spot
- **P** — pause, **Space** — kick off / play again

## The game

- **Possession first:** teammates spread into passing triangles, the furthest
  forward makes a run in behind when you cross halfway, and a pass settles at
  its receiver instead of running on into the goal.
- **Pressing:** the nearest defender presses the carrier, a second cuts the
  passing lane, the rest drop into a compact shape.
- **Stamina:** sprinting drains it, jogging restores it; under 25 you slow down.
- **Goalkeeper:** holds his line, tracks the ball, and dives at a shot after a
  beat of reaction — central shots get saved, corners go in.
- **A match that ends:** two minutes on the clock, a GOAL! banner and a
  celebrating crowd when the ball crosses the line, then a full-time panel
  with the score, passes, shots and a restart.

## Layout

- `game/index.html` + `game/src/` — the game, one file per job:
  `config.js` (tuning, teams, names), `random.js` (seeded RNG),
  `input.js` (keyboard + mouse), `teams.js` (squads, formations),
  `ai.js` (support runs, pressing, goalkeeper), `match.js` (rules, ball,
  passing, shooting, tackling, clock), `render.js` (pitch, players, crowd,
  HUD), `sound.js` (synthesised effects, no audio files), `shots.js`
  (staged screenshot scenes), `main.js` (boot and loop).
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `main.ts` — the entry program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json`.
- `screenshots/` — four real renders of the game: cover, a pass, a goal,
  full time (`shots.json` records how each was staged).

## Screenshots

The scenes are staged by the game's own code: `?shot=cover|pass|goal|end`
with `&seed=N` plays the real rules forward with the demo pilot and freezes
the frame (`window.__shotReady` when painted).
