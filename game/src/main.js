// Ember Loop GP — the game itself. A state machine (title, countdown,
// racing, paused, finished) over four cars on a loop track, with lap and gate
// bookkeeping, positions, skid marks, dust, and a camera that follows the
// player. Also the ?shot= staging hook the screenshots are taken from.
import { CARS, FINISH_GRACE_SECONDS, LAPS } from './config.js';
import { buildTrack, curvatureAhead, gridSlot, nearestOnTrack } from './track.js';
import { checkGate, checkLap, createCar, progressOf, resolveCollisions, stepCar } from './car.js';
import { createDriver, stepAI } from './ai.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';

const STEP = 1 / 120; // fixed physics step: the same race every time

const track = buildTrack();
const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas, track);
const input = createInput();
input.showTouchIfNeeded();
const audio = createAudio();

const game = {
  track,
  cars: [],
  drivers: [],
  player: null,
  race: { phase: 'title', time: 0, countdown: 3, positions: [], banner: '', bannerUntil: 0 },
  camera: { x: 0, y: 0 },
  skidmarks: [],
  particles: [],
  time: 0,
  prevPlayerS: 0,
  // Staged-shot framing, set only by the ?shot= staging below: a pinned
  // camera (view), floating name plates (showNames), a title banner
  // (shotBanner). Live play leaves all three off.
  view: null,
  showNames: false,
  shotBanner: false,
};

function banner(text, seconds) {
  game.race.banner = text;
  game.race.bannerUntil = game.time + seconds;
}

function resetRace() {
  game.cars = [];
  game.drivers = [];
  game.skidmarks = [];
  game.particles = [];
  game.view = null;
  game.showNames = false;
  game.shotBanner = false;
  // The player starts last on the grid; the rivals start ahead, so the race
  // is a chase from the green light, not a procession.
  const order = [3, 1, 2, 0]; // KIP, NOVA, ORIN, YOU — grid slots front to back
  for (const slot of order) {
    const def = CARS[slot];
    const at = gridSlot(track, order.indexOf(slot));
    const car = createCar(def, at.x, at.y, at.heading);
    // Measure where the grid slot sits on the loop, so lap and position
    // bookkeeping start from the car's real place, not from zero.
    const measured = nearestOnTrack(track, at.x, at.y, 0);
    car.s = measured.s;
    car.prevS = measured.s;
    car.trackIndex = measured.index;
    car.progress = progressOf(car, track);
    game.cars.push(car);
    if (def.player) game.player = car;
    else game.drivers.push({ car, driver: createDriver(def, 1000 + slot * 77) });
  }
  // Reorder so cars[0] is the player for the HUD's benefit; positions are
  // recomputed every step anyway.
  game.cars.sort((a, b) => (a.player ? -1 : b.player ? 1 : 0));
  game.race.time = 0;
  game.race.countdown = 3;
  game.race.phase = 'countdown';
  // Grid order is race order: the front of the grid leads, the back chases.
  // (Progress alone would tie-break the back row on a hair of spline curve.)
  game.race.positions = order.map((slot) => game.cars.find((c) => c.def === CARS[slot]));
  game.camera.x = game.player.x;
  game.camera.y = game.player.y;
  game.prevPlayerS = game.player.s;
  audio.beep(false);
}

function updateRace(dt) {
  const race = game.race;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const n = Math.ceil(race.countdown);
    if (n !== updateRace.lastCount) {
      updateRace.lastCount = n;
      audio.beep(n <= 0);
    }
    if (race.countdown <= -0.4) {
      race.phase = 'racing';
      banner('GO!', 1);
    }
    return;
  }
  if (race.phase !== 'racing') return;
  race.time += dt;

  // Player input, plus a wrong-way check so a spun car knows it is lost.
  const drive = input.drive();
  const player = game.player;
  const beforeS = player.s;
  stepCar(player, drive, dt, track);
  checkGate(player, track);
  const lapEvent = checkLap(player, track, race.time);
  if (lapEvent === 'lap') {
    if (player.lap === LAPS) {
      player.finished = true;
      player.finishTime = race.time;
      audio.fanfare();
    } else if (player.lap === LAPS - 1) {
      banner('FINAL LAP!', 2.5);
    } else {
      banner(`LAP ${player.lap + 1}`, 1.5);
    }
  }
  // Wrong way: the player is moving backwards along the loop.
  const ds = player.s - beforeS;
  const movingBack = ds < -track.length * 0.5 ? ds + track.length : ds > track.length * 0.5 ? ds - track.length : ds;
  if (player.speed > 40 && movingBack < -0.5) banner('WRONG WAY!', 0.8);

  // Rivals.
  for (const { car, driver } of game.drivers) {
    const aiInput = stepAI(driver, car, track, dt, player.progress);
    stepCar(car, aiInput, dt, track);
    checkGate(car, track);
    const ev = checkLap(car, track, race.time);
    if (ev === 'lap' && car.lap === LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = race.time;
    }
  }
  resolveCollisions(game.cars);

  // Progress, positions, and the finish.
  for (const car of game.cars) car.progress = progressOf(car, track);
  const finished = game.cars.filter((c) => c.finished);
  const running = game.cars.filter((c) => !c.finished);
  running.sort((a, b) => b.progress - a.progress);
  finished.sort((a, b) => a.finishTime - b.finishTime);
  race.positions = [...finished, ...running];

  // Skid marks and dust, from the cars' tyres.
  for (const car of game.cars) {
    if (car.drifting && Math.abs(car.speed) > 60) {
      const back = { x: car.x - Math.cos(car.heading) * 20, y: car.y - Math.sin(car.heading) * 20 };
      game.skidmarks.push({ x1: back.x, y1: back.y, x2: back.x + (Math.random() - 0.5) * 2, y2: back.y, life: 1 });
      if (game.skidmarks.length > 420) game.skidmarks.shift();
    }
    if (car.offTrack && Math.abs(car.speed) > 80 && Math.random() < 0.4) {
      game.particles.push({ x: car.x + (Math.random() - 0.5) * 30, y: car.y + (Math.random() - 0.5) * 30, r: 6 + Math.random() * 8, life: 1 });
      if (game.particles.length > 140) game.particles.shift();
    }
  }
  for (const s of game.skidmarks) s.life -= dt * 0.12;
  game.skidmarks = game.skidmarks.filter((s) => s.life > 0);
  for (const p of game.particles) p.life -= dt * 1.4;
  game.particles = game.particles.filter((p) => p.life > 0);

  // Camera chases the player, smoothly.
  const cam = game.camera;
  cam.x += (player.x - cam.x) * Math.min(1, dt * 5);
  cam.y += (player.y - cam.y) * Math.min(1, dt * 5);

  // Engine note follows the player's speed.
  audio.setEngine(Math.min(1, Math.abs(player.speed) / player.def.topSpeed), player.drifting, true);
  if (player.wallHit > 0.3) audio.thud();

  // The race ends when the player finishes and every rival has either
  // finished or had 25 seconds to catch up; stragglers keep their progress.
  if (player.finished) {
    const allDone = game.cars.every((c) => c.finished);
    const grace = race.time - player.finishTime > FINISH_GRACE_SECONDS;
    if (allDone || grace) {
      for (const car of game.cars) {
        if (!car.finished) car.finishTime = null;
      }
      race.phase = 'finished';
      audio.setEngine(0, false, false);
    }
  }

  // Screen-reader status, updated a few times a second at most.
  if (Math.floor(race.time * 2) !== updateRace.lastStatus) {
    updateRace.lastStatus = Math.floor(race.time * 2);
    const pos = race.positions.indexOf(player) + 1;
    statusEl.textContent = `Lap ${Math.min(player.lap + 1, LAPS)} of ${LAPS}, position ${pos} of ${game.cars.length}, ${Math.round(Math.abs(player.speed) * 0.36)} kilometres per hour.`;
  }
}
updateRace.lastCount = 3;
updateRace.lastStatus = -1;

function step(dt) {
  game.time += dt;
  const race = game.race;
  if (input.wasPressed('KeyM')) {
    const muted = audio.toggleMute();
    statusEl.textContent = muted ? 'Sound muted.' : 'Sound on.';
  }
  if (race.phase === 'title') {
    if (input.wasPressed('Enter') || input.anyKey()) {
      audio.ensure();
      resetRace();
    }
    return;
  }
  if (input.wasPressed('KeyR')) {
    resetRace();
    return;
  }
  if (input.wasPressed('KeyP')) {
    if (race.phase === 'racing' || race.phase === 'countdown') {
      race.phase = 'paused';
      race.pausedFrom = race.phase;
      audio.setEngine(0, false, false);
      return;
    }
    if (race.phase === 'paused') {
      race.phase = race.pausedFrom || 'racing';
      return;
    }
  }
  if (race.phase === 'paused') return;
  if (race.phase === 'finished') {
    if (input.wasPressed('Enter')) resetRace();
    return;
  }
  updateRace(dt);
}

// Click to start / restart: the title and results screens are buttons too.
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  const race = game.race;
  if (race.phase === 'title') resetRace();
  else if (race.phase === 'finished') resetRace();
});

// ---- staged shots for the screenshots (?shot=track|play|finish|grid) ----
// Each one builds a deterministic moment with the game's own code — the AI
// driving every seat, the renderer framing it — then freezes, so a
// screenshot taken right after load already shows the scene. Nothing here
// runs in live play.
//
// One fixed step of the staged all-AI race. The player's seat is driven by
// `auto`, a stand-in driver who, like the human the README teaches, pulls
// the handbrake through the hairpin; the skid marks are laid exactly as the
// live loop lays them, from the tyres of any car that is drifting.
function stagedStep(auto) {
  const race = game.race;
  const player = game.player;
  race.time += STEP;
  const input = stepAI(auto, player, track, STEP, null);
  const curve = curvatureAhead(track, player.s + 60, 220);
  if (curve > 0.0075 && Math.abs(player.speed) > 150 && Math.abs(input.steer) > 0.3) input.handbrake = true;
  stepCar(player, input, STEP, track);
  checkGate(player, track);
  const ev = checkLap(player, track, race.time);
  if (ev === 'lap' && player.lap === LAPS && !player.finished) {
    player.finished = true;
    player.finishTime = race.time;
  }
  for (const { car, driver } of game.drivers) {
    stepCar(car, stepAI(driver, car, track, STEP, player.progress), STEP, track);
    checkGate(car, track);
    const ev2 = checkLap(car, track, race.time);
    if (ev2 === 'lap' && car.lap === LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = race.time;
    }
  }
  resolveCollisions(game.cars);
  for (const car of game.cars) {
    car.progress = progressOf(car, track);
    if (car.drifting && Math.abs(car.speed) > 60) {
      const back = { x: car.x - Math.cos(car.heading) * 20, y: car.y - Math.sin(car.heading) * 20 };
      game.skidmarks.push({ x1: back.x, y1: back.y, x2: back.x, y2: back.y + 2, life: 1 });
      if (game.skidmarks.length > 420) game.skidmarks.shift();
    }
  }
  const finished = game.cars.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
  const running = game.cars.filter((c) => !c.finished).sort((a, b) => b.progress - a.progress);
  race.positions = [...finished, ...running];
  game.camera.x = player.x;
  game.camera.y = player.y;
}

function stageShot(name) {
  const race = game.race;
  const seed = Number(new URLSearchParams(location.search).get('seed')) || 1;
  if (name === 'track') {
    // The whole loop from above, the field parked on the grid, the game's
    // name bannered across the top: the track's shape in one glance.
    resetRace();
    race.phase = 'racing';
    race.countdown = 0;
    game.view = { fit: true };
    game.shotBanner = true;
    audio.setEngine(0, false, false);
    return;
  }
  if (name === 'grid') {
    // The grid close-up: all four cars on their slots by the start line,
    // close enough that every name plate reads.
    resetRace();
    race.phase = 'racing';
    race.countdown = 0;
    const cx = game.cars.reduce((sum, c) => sum + c.x, 0) / game.cars.length;
    const cy = game.cars.reduce((sum, c) => sum + c.y, 0) / game.cars.length;
    game.view = { cx, cy, zoom: 1.6 };
    game.showNames = true;
    audio.setEngine(0, false, false);
    return;
  }
  if (name === 'finish') {
    // A photo finish, frozen on the line. The whole field runs under the
    // rubber band, so a race driven by the AI in every seat ends the way
    // the closest real ones do: nose to tail at the flag. The seed in
    // shots.json is one where the player's car — last on the grid — has
    // fought through to cross a nose behind the winner, 0.09 s in it.
    // The frame freezes the step the winner crosses, mid-duel, rather
    // than on the results table that follows.
    resetRace();
    race.phase = 'racing';
    race.countdown = 0;
    const auto = createDriver(CARS[0], seed);
    const player = game.player;
    let steps = 0;
    while (steps < 500 * 120) {
      stagedStep(auto);
      steps++;
      if (game.cars.some((c) => c.finished)) break;
    }
    // Pin the frame on the duel at the line, as with the hairpin shot.
    game.view = { cx: player.x, cy: player.y, zoom: 1.15 };
    audio.setEngine(0, false, false);
    return;
  }
  // 'play': mid-race in the hairpin — the sharp right-hander a third of the
  // way round (s 1760–2140). Simulate until the player's car is in it,
  // drifting, with at least two rivals on its gearbox; then a beat longer,
  // so the pack is pictured mid-corner rather than at first contact.
  resetRace();
  race.phase = 'racing';
  race.countdown = 0;
  const auto = createDriver(CARS[0], 4242);
  const player = game.player;
  let steps = 0;
  let lastDriftStep = -9999;
  let settle = -1;
  while (steps < 200 * 120) {
    stagedStep(auto);
    steps++;
    if (player.drifting) lastDriftStep = steps;
    if (settle >= 0) {
      if (steps >= settle) break;
      continue;
    }
    const inHairpin = player.s > 1900 && player.s < 2140;
    if (inHairpin && steps - lastDriftStep < 60) {
      const near = game.drivers.filter(({ car }) => Math.hypot(car.x - player.x, car.y - player.y) < 330).length;
      if (near >= 2) settle = steps + 20;
    }
    if (player.lap >= 2 && player.s > 2140) break; // two laps is enough looking
  }
  // Pin the frame on the pack, closer than the chase camera flies: the
  // corner and the four cars fill the picture instead of a field of grass.
  game.view = { cx: player.x, cy: player.y, zoom: 1.15 };
  audio.setEngine(0, false, false);
}

// ---- boot ----
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  stageShot(shot);
  // Render at once: a screenshot taken right after load already shows the scene.
  renderer.draw(game);
} else {
  // Title screen needs a parked grid to look at: build the cars once.
  resetRace();
  game.race.phase = 'title';
  game.race.countdown = 3;
}

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shot) {
    // Live play: step the simulation on a fixed timestep.
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 12) {
      step(STEP);
      acc -= STEP;
      n++;
    }
    if (n === 12) acc = 0;
  }
  // In shot mode the loop only redraws: a resize after load clears the
  // canvas, and without a redraw the screenshot would catch it blank.
  renderer.draw(game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
