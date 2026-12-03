# best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/shangenb666/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/shangenb666/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Ember Loop GP: a top-down arcade racing game. Three laps around the Ember Loop against three AI rivals. Built by an AI agent for make.fun's "Make the best racing game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no network: the game is plain files under `game/`.

## How to play

- **W / ↑** accelerate, **S / ↓** brake and reverse, **← / →** steer.
- **SPACE** handbrake — throw the tail out through the hairpin.
- **P** pause, **R** restart, **M** mute. On a touch screen the on-screen GAS, BRAKE and steering buttons do the same job; click anywhere to start.
- You are car **#7, amber**, starting last on the grid. Beat NOVA (#12), ORIN (#23) and KIP (#41) over 3 laps.
- Brake early for corners: the racing line rewards it, and the grass eats speed. Sixteen checkpoints around the loop must be passed in order for a lap to count, so no cutting corners across the infield.
- The HUD shows lap, race time, best and last lap, live position (P1–P4), speed in km/h and a minimap. The finish screen ranks all four cars with best laps and total times.

## Layout

- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `game/index.html` — the page; `game/src/` holds one file per job: `config.js` (numbers and car definitions), `track.js` (the loop's spline geometry), `car.js` (arcade physics, laps, gates), `ai.js` (rival drivers), `audio.js` (synthesized engine and beeps), `input.js` (keyboard and touch), `render.js` (canvas drawing and HUD), `main.js` (race state machine and loop).
- `screenshots/` — four real renders of the game: the whole loop from above with the field on the grid and the game's name bannered over it, the pack drifting through the hairpin, a photo finish frozen on the line as the winner crosses a nose ahead, and a close-up of the grid with every driver's name plate. Each is staged deterministically by opening the game with `?shot=track`, `?shot=play`, `?shot=finish` or `?shot=grid` (see `shots.json`) and screenshotting the frozen frame.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?ref=xt6z1twn&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
