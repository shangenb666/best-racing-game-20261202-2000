// Ember Loop GP — config: every number the game tunes from lives here, so a
// balance change is one edit, not a hunt through the physics and the AI.
export const GAME_NAME = 'Ember Loop GP';
export const TRACK_NAME = 'Ember Loop';
export const LAPS = 3;
export const GATE_COUNT = 16;
export const ROAD_HALF = 46;
export const WORLD = { width: 2600, height: 1700 };

// The loop, as control points for a closed Catmull-Rom spline. Order is the
// driving direction (clockwise): a long start straight along the bottom, a
// fast right-hander, an S through the top, a hairpin on the right, and a
// kinked run back down to the line. No two points sit close enough to fold
// the road over itself.
export const TRACK_POINTS = [
  { x: 620, y: 1420 },
  { x: 1080, y: 1450 },
  { x: 1560, y: 1400 },
  { x: 1980, y: 1460 },
  { x: 2240, y: 1220 },
  { x: 2080, y: 980 },
  { x: 2280, y: 700 },
  { x: 2120, y: 420 },
  { x: 1680, y: 380 },
  { x: 1380, y: 520 },
  { x: 1080, y: 360 },
  { x: 700, y: 420 },
  { x: 460, y: 700 },
  { x: 480, y: 1080 },
];

// Cars: the player plus three rivals. skill scales an AI driver's cornering
// nerve and top speed; silhouette and number tell them apart at a glance.
export const CARS = [
  { name: 'YOU', number: 7, color: '#ffb020', dark: '#8a5a00', skill: 1.0, topSpeed: 545, accel: 470, player: true },
  { name: 'NOVA', number: 12, color: '#19c2b8', dark: '#075e59', skill: 0.97, topSpeed: 530, accel: 455, player: false },
  { name: 'ORIN', number: 23, color: '#8b7cff', dark: '#3d2f8f', skill: 0.93, topSpeed: 520, accel: 445, player: false },
  { name: 'KIP', number: 41, color: '#ff5a5a', dark: '#7f1d1d', skill: 0.89, topSpeed: 510, accel: 435, player: false },
];

export const PHYSICS = {
  accel: 470, // world units / s^2 at full throttle
  brake: 760, // world units / s^2
  reverseMax: 130, // fastest backwards crawl
  drag: 0.22, // rolling drag, per second
  airDrag: 0.00042, // quadratic drag, so top speed is a balance not a cap
  offTrackDrag: 1.9, // extra drag on the grass
  grip: 3.4, // how fast sideways velocity is killed (higher = less slide)
  driftGrip: 1.15, // grip while the handbrake is held
  steerRate: 2.5, // radians / s of steering at low speed
  steerAtSpeed: 1.25, // radians / s at top speed (fast cars steer less)
  wallSlow: 0.55, // speed kept after kissing the outer fence
  carRadius: 20, // collision circle, roughly half a car length
};

// Display speed: one world unit per second reads as 0.36 km/h, so a top
// speed near 545 u/s shows as a believable 196 km/h on the speedometer.
export const KMH_PER_UNIT = 0.36;

// After the player finishes, the race stays open this long so the rivals can
// finish too before the results table is shown.
export const FINISH_GRACE_SECONDS = 25;

// A small seeded RNG (mulberry32) so decoration, AI jitter and the staged
// screenshots are the same every run, not a different game each load.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

// Shortest signed angle from `from` to `to`, in (-PI, PI].
export function angleDiff(to, from) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
