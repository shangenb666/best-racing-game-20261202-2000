// Track geometry: a closed Catmull-Rom spline sampled into a dense polyline,
// plus the queries the cars and the renderer need — where am I on the loop,
// how far along it, and how sharp the road ahead is.
import { GATE_COUNT, ROAD_HALF, TRACK_POINTS } from './config.js';

const SAMPLES_PER_SPAN = 48;

// Catmull-Rom through p1, with p0 before it and p2/p3 after it.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export function buildTrack() {
  const points = [];
  const n = TRACK_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SPAN; k++) {
      points.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SPAN));
    }
  }
  // Cumulative distance along the loop, and the heading of each sample.
  const cumulative = [0];
  for (let i = 1; i <= points.length; i++) {
    const a = points[i - 1];
    const b = points[i % points.length];
    cumulative.push(cumulative[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cumulative[points.length];
  const headings = points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return Math.atan2(q.y - p.y, q.x - p.x);
  });
  // Gate distances: evenly spaced checkpoints a lap must pass in order.
  // They sit half a segment past the start line and the segment boundaries,
  // so no gate coincides with the line itself: a car crossing the line and a
  // gate on the same step would otherwise have the lap check undo the gate.
  const gates = [];
  for (let g = 0; g < GATE_COUNT; g++) gates.push((length * (g + 0.5)) / GATE_COUNT);
  return { points, cumulative, headings, length, gates, roadHalf: ROAD_HALF };
}

// Wrap a distance into [0, length).
export function wrapDistance(track, s) {
  const l = track.length;
  return ((s % l) + l) % l;
}

// Point and heading at distance s along the loop, interpolated.
export function pointAt(track, s) {
  const l = track.length;
  const d = wrapDistance(track, s);
  const cum = track.cumulative;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const i = lo % track.points.length;
  const j = (i + 1) % track.points.length;
  const span = cum[i + 1] - cum[i] || 1;
  const t = (d - cum[i]) / span;
  const a = track.points[i];
  const b = track.points[j];
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    heading: track.headings[i],
    index: i,
  };
}

// Nearest sample to (x, y). The hint is the car's last known sample, so the
// search walks a window around it instead of the whole loop every frame; a
// hint far from the truth falls back to a full scan.
export function nearestOnTrack(track, x, y, hint) {
  const pts = track.points;
  const n = pts.length;
  const search = (start, count) => {
    let best = -1;
    let bestD2 = Infinity;
    for (let k = 0; k < count; k++) {
      const i = (((start + k) % n) + n) % n;
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return { index: best, dist2: bestD2 };
  };
  let found = search((hint ?? 0) - 40, 81);
  if (found.dist2 > 120 * 120) found = search(0, n);
  const i = found.index;
  const j = (i + 1) % n;
  // Project onto the segment i -> j for a smooth lateral offset.
  const ax = pts[i].x;
  const ay = pts[i].y;
  const bx = pts[j].x - ax;
  const by = pts[j].y - ay;
  const segLen2 = bx * bx + by * by || 1;
  let t = ((x - ax) * bx + (y - ay) * by) / segLen2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = ax + bx * t;
  const py = ay + by * t;
  const s = track.cumulative[i] + Math.hypot(px - ax, py - ay);
  // Lateral offset: positive when the car sits left of the driving direction.
  const heading = track.headings[i];
  const lateral = (x - px) * -Math.sin(heading) + (y - py) * Math.cos(heading);
  return { index: i, s: wrapDistance(track, s), lateral, dist: Math.hypot(x - px, y - py) };
}

// Sharpest curvature (1 / radius) over the stretch [s, s + ahead].
export function curvatureAhead(track, s, ahead) {
  const step = 24;
  let worst = 0;
  let prev = pointAt(track, s).heading;
  for (let d = step; d <= ahead; d += step) {
    const h = pointAt(track, s + d).heading;
    let dh = h - prev;
    if (dh > Math.PI) dh -= Math.PI * 2;
    if (dh < -Math.PI) dh += Math.PI * 2;
    const k = Math.abs(dh) / step;
    if (k > worst) worst = k;
    prev = h;
  }
  return worst;
}

// Grid slots: two columns just behind the start line, in race order.
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 34 + row * 52;
  const side = col === 0 ? -24 : 24;
  const at = pointAt(track, -back);
  const nx = -Math.sin(at.heading);
  const ny = Math.cos(at.heading);
  return { x: at.x + nx * side, y: at.y + ny * side, heading: at.heading };
}
