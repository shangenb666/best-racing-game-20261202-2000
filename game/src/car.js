// Car physics: one arcade model for the player and the AI alike. A car has a
// heading and a forward speed; steering turns the heading, grip kills the
// sideways slide, and the track answers back with grass drag and a soft fence.
import { PHYSICS, clamp } from './config.js';
import { nearestOnTrack, wrapDistance } from './track.js';

export function createCar(def, x, y, heading) {
  return {
    def,
    name: def.name,
    number: def.number,
    color: def.color,
    dark: def.dark,
    player: !!def.player,
    x,
    y,
    heading,
    speed: 0,
    steer: 0,
    // Sideways velocity kept implicitly: the car slides when grip is low.
    slideX: 0,
    slideY: 0,
    offTrack: false,
    drifting: false,
    lap: 0,
    // Distance along the loop the last time the car was measured.
    s: 0,
    prevS: 0,
    // Highest gate index passed in order this lap (anti-cutting).
    gatesPassed: -1,
    progress: 0,
    finished: false,
    finishTime: null,
    bestLap: null,
    lastLap: null,
    lapStart: 0,
    trackIndex: 0,
    wallHit: 0,
  };
}

// One fixed step of driving. input: { throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool }. Returns track info for the HUD and the race logic.
export function stepCar(car, input, dt, track) {
  const top = car.def.topSpeed;
  const p = PHYSICS;
  // Forward force: throttle pushes, brake stops, rolling drag always pulls.
  if (input.throttle > 0) car.speed += car.def.accel * input.throttle * dt;
  if (input.brake > 0) {
    if (car.speed > 12) car.speed -= p.brake * input.brake * dt;
    else car.speed -= car.def.accel * 0.45 * input.brake * dt; // reverse
  }
  car.speed -= car.speed * p.drag * dt;
  car.speed -= car.speed * Math.abs(car.speed) * p.airDrag * dt;
  if (car.speed < -p.reverseMax) car.speed = -p.reverseMax;
  if (car.speed > top * 1.12) car.speed = top * 1.12;
  if (Math.abs(car.speed) < 2 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // Steering: less bite at speed, none at a standstill, and a handbrake that
  // loosens the rear so the car rotates instead of gripping.
  const speedNorm = clamp(Math.abs(car.speed) / top, 0, 1);
  const steerAuthority = p.steerRate + (p.steerAtSpeed - p.steerRate) * speedNorm;
  const steerTarget = clamp(input.steer, -1, 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 9);
  const moving = Math.abs(car.speed) > 8;
  car.drifting = !!input.handbrake && moving && Math.abs(car.steer) > 0.25;
  if (moving) {
    const turn = car.steer * steerAuthority * (car.speed >= 0 ? 1 : -1) * (car.drifting ? 1.35 : 1);
    car.heading += turn * dt * clamp(Math.abs(car.speed) / 90, 0.25, 1);
  }

  // Move: forward along the heading plus whatever slide is left over.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  car.x += fx * car.speed * dt + car.slideX * dt;
  car.y += fy * car.speed * dt + car.slideY * dt;

  // Grip: the slide decays toward the heading direction. On grass the car
  // also loses speed to the extra drag below.
  const grip = car.drifting ? p.driftGrip : p.grip;
  const decay = Math.exp(-grip * dt);
  car.slideX *= decay;
  car.slideY *= decay;
  // A little of the forward motion leaks sideways in a drift, which is what
  // makes the tail step out instead of just slowing down.
  if (car.drifting) {
    const leak = car.speed * 0.22 * dt;
    car.slideX += -fy * car.steer * leak * 8;
    car.slideY += fx * car.steer * leak * 8;
  }

  // Where the car is on the track, and what the track does about it.
  const at = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = at.index;
  car.prevS = car.s;
  car.s = at.s;
  car.offTrack = Math.abs(at.lateral) > track.roadHalf;
  if (car.offTrack) {
    car.speed -= car.speed * p.offTrackDrag * dt;
  }
  // Soft fence: past the grass verge the car is pushed back onto the verge
  // and loses speed, with a jolt the camera and the sound can feel.
  const fence = track.roadHalf + 58;
  if (Math.abs(at.lateral) > fence) {
    const push = Math.abs(at.lateral) - fence;
    const nx = -Math.sin(at.index >= 0 ? track.headings[at.index] : 0);
    const ny = Math.cos(at.index >= 0 ? track.headings[at.index] : 0);
    const side = at.lateral > 0 ? 1 : -1;
    car.x -= nx * side * push;
    car.y -= ny * side * push;
    car.speed *= 1 - (1 - p.wallSlow) * Math.min(1, dt * 14);
    car.wallHit = 0.35;
  }
  if (car.wallHit > 0) car.wallHit -= dt;
  return at;
}

// Continuous progress for ranking: laps completed plus distance along the
// loop, so a car half a lap ahead always outranks one behind it.
export function progressOf(car, track) {
  return car.lap * track.length + car.s;
}

// Two cars that overlap are pushed apart along the line between them and
// trade a little speed, so bumping a rival costs both of you momentum.
export function resolveCollisions(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PHYSICS.carRadius * 2 - 4;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed += (avg - a.speed) * 0.25;
        b.speed += (avg - b.speed) * 0.25;
        a.wallHit = Math.max(a.wallHit, 0.12);
        b.wallHit = Math.max(b.wallHit, 0.12);
      }
    }
  }
}

// Lap bookkeeping for one car. Call after stepCar each step; returns the
// string 'lap' when a lap is completed, 'invalid' when the car crossed the
// line without passing the gates (a shortcut), else null.
export function checkLap(car, track, raceTime) {
  const l = track.length;
  const crossed = car.prevS > l * 0.75 && car.s < l * 0.25;
  if (!crossed) return null;
  if (car.gatesPassed < track.gates.length - 2) {
    // Crossed the line without touring the loop: no lap, gates reset so the
    // car has to go around properly next time.
    car.gatesPassed = -1;
    return 'invalid';
  }
  const lapTime = raceTime - car.lapStart;
  car.lastLap = lapTime;
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  car.lap += 1;
  car.lapStart = raceTime;
  car.gatesPassed = -1;
  return 'lap';
}

// Gate passing: gates must be met in order; a gate is met when the car's
// distance along the loop passes the gate's distance.
export function checkGate(car, track) {
  const next = car.gatesPassed + 1;
  if (next >= track.gates.length) return;
  const gateS = track.gates[next];
  const l = track.length;
  const prev = car.prevS;
  const now = car.s;
  const passed = prev <= now ? prev < gateS && now >= gateS : now >= gateS || prev < gateS;
  if (passed) car.gatesPassed = next;
}
