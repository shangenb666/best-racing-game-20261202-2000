// AI drivers: each rival chases a point ahead on the racing line and brakes
// for corners it can see coming, with a skill level, a little human wobble,
// and a rubber band that keeps the field close for a whole race.
import { angleDiff, clamp, mulberry32 } from './config.js';
import { curvatureAhead, pointAt } from './track.js';

export function createDriver(def, seed) {
  return {
    def,
    rng: mulberry32(seed),
    // Per-driver quirks, drawn once: how early it brakes, how wide it runs.
    brakeEarly: 0.92 + mulberry32(seed + 7)() * 0.16,
    lineOffset: (mulberry32(seed + 13)() - 0.5) * 36,
    wobble: 0,
    wobbleTimer: 0,
  };
}

// Corner speed from curvature: a car can only pull so much lateral g before
// it has to slow down. v = sqrt(a_lat / curvature), floored so hairpins
// still crawl rather than stop.
function cornerSpeed(curvature, topSpeed) {
  if (curvature < 0.0004) return topSpeed;
  const v = Math.sqrt(950 / curvature);
  return clamp(v, 150, topSpeed);
}

export function stepAI(driver, car, track, dt, playerProgress) {
  const top = car.def.topSpeed * car.def.skill;
  const speed = Math.abs(car.speed);
  // Look further ahead the faster the car goes, and aim a touch off the
  // centre line so rivals do not all queue on the same inch of asphalt.
  const lookAhead = 70 + speed * 0.42;
  const target = pointAt(track, car.s + lookAhead);
  const nx = -Math.sin(target.heading);
  const ny = Math.cos(target.heading);
  const aimX = target.x + nx * driver.lineOffset;
  const aimY = target.y + ny * driver.lineOffset;
  const wantHeading = Math.atan2(aimY - car.y, aimX - car.x);
  const steer = clamp(angleDiff(wantHeading, car.heading) * 2.4, -1, 1);

  // Brake for the sharpest corner in view. Cautious drivers look further
  // ahead, so they brake earlier; confident ones brake later and harder.
  const ahead = (150 + speed * 0.55) * driver.brakeEarly;
  const curve = curvatureAhead(track, car.s, ahead);
  let targetSpeed = cornerSpeed(curve, top);
  // Rubber band: a rival far behind the player finds a little extra pace,
  // one far ahead eases off, so the race stays a race instead of a parade.
  if (playerProgress !== null) {
    const gap = car.progress - playerProgress;
    if (gap < -350) targetSpeed *= 1.07;
    else if (gap > 350) targetSpeed *= 0.94;
  }

  // Wobble: a slow sine wobble in the steering, so rivals look driven rather
  // than drawn with a ruler.
  driver.wobbleTimer -= dt;
  if (driver.wobbleTimer <= 0) {
    driver.wobble = (driver.rng() - 0.5) * 0.1;
    driver.wobbleTimer = 0.6 + driver.rng() * 0.9;
  }
  const steerOut = clamp(steer + driver.wobble, -1, 1);

  // Never reverse on purpose: if it is pointing the wrong way (spun after a
  // shunt), it steers back around instead of backing into the pack.
  const facingWrong = Math.abs(angleDiff(target.heading, car.heading)) > 2.2 && speed < 60;
  return {
    throttle: speed < targetSpeed ? 1 : 0,
    brake: speed > targetSpeed + 25 ? 1 : 0,
    steer: facingWrong ? -steerOut : steerOut,
    handbrake: false,
  };
}
