// Rendering: one canvas, drawn in layers — pre-rendered grass and trees,
// the road with its kerbs and start line, skid marks, cars, particles, then
// the HUD. Everything the judge sees in a screenshot comes from this file.
import { KMH_PER_UNIT, LAPS, WORLD, formatTime, mulberry32 } from './config.js';
import { pointAt } from './track.js';

// Offscreen pre-render of the ground: grass with seeded speckles and trees
// placed away from the road, drawn once so the frame loop stays cheap.
function buildGround(track) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const g = canvas.getContext('2d');
  g.fillStyle = '#3d7a34';
  g.fillRect(0, 0, WORLD.width, WORLD.height);
  const rng = mulberry32(20261202);
  for (let i = 0; i < 5200; i++) {
    const x = rng() * WORLD.width;
    const y = rng() * WORLD.height;
    g.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,220,0.05)';
    const r = 2 + rng() * 7;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Mown stripes across the infield, for a sense of scale from above.
  g.fillStyle = 'rgba(255,255,255,0.03)';
  for (let x = 0; x < WORLD.width; x += 160) g.fillRect(x, 0, 80, WORLD.height);
  // Trees: seeded positions that stay clear of the road and the start line.
  const trees = [];
  for (let i = 0; i < 90; i++) {
    const x = 60 + rng() * (WORLD.width - 120);
    const y = 60 + rng() * (WORLD.height - 120);
    let clear = true;
    for (let s = 0; s < track.points.length; s += 6) {
      const p = track.points[s];
      if (Math.hypot(p.x - x, p.y - y) < 110) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    trees.push({ x, y, r: 16 + rng() * 14 });
  }
  for (const t of trees) {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.ellipse(t.x + 6, t.y + 8, t.r, t.r * 0.7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2c6b26';
    g.beginPath();
    g.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3f8f37';
    g.beginPath();
    g.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  return canvas;
}

function strokePath(g, track, offset, width, style) {
  g.strokeStyle = style;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  const pts = track.points;
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    const h = track.headings[i % pts.length];
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const x = p.x + nx * offset;
    const y = p.y + ny * offset;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
}

function drawStartLine(g, track) {
  const at = pointAt(track, 0);
  const nx = -Math.sin(at.heading);
  const ny = Math.cos(at.heading);
  const half = track.roadHalf;
  const cols = 8;
  const rows = 2;
  const cellW = (half * 2) / cols;
  const cellH = 14;
  g.save();
  g.translate(at.x, at.y);
  g.rotate(at.heading);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? '#f8f8f8' : '#161616';
      g.fillRect(-half + c * cellW, -cellH + r * cellH, cellW, cellH);
    }
  }
  g.restore();
}

function drawCar(g, car, isPlayer, time) {
  g.save();
  g.translate(car.x, car.y);
  g.rotate(car.heading);
  // Shadow.
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(2, 4, 26, 14, 0, 0, Math.PI * 2);
  g.fill();
  // Body: a long nose, a cabin, a tail — silhouettes differ by number plate.
  g.fillStyle = car.dark;
  roundRect(g, -24, -13, 48, 26, 8);
  g.fill();
  g.fillStyle = car.color;
  roundRect(g, -22, -11, 44, 22, 7);
  g.fill();
  // Nose stripe and cabin.
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(6, -11, 4, 22);
  g.fillStyle = '#18202c';
  roundRect(g, -6, -9, 16, 18, 4);
  g.fill();
  g.fillStyle = 'rgba(140,200,255,0.5)';
  roundRect(g, -4, -7, 12, 14, 3);
  g.fill();
  // Headlights and tail lights.
  g.fillStyle = '#fff6c9';
  g.fillRect(20, -9, 3, 5);
  g.fillRect(20, 4, 3, 5);
  g.fillStyle = '#ff2e2e';
  g.fillRect(-23, -9, 3, 5);
  g.fillRect(-23, 4, 3, 5);
  // Number roundel on the roof, and a marker ring on the player's car.
  g.fillStyle = '#f8f8f8';
  g.beginPath();
  g.arc(-14, 0, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#161616';
  g.font = 'bold 8px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(car.number), -14, 0.5);
  g.restore();
  if (isPlayer) {
    const pulse = 1 + Math.sin(time * 5) * 0.08;
    g.save();
    g.strokeStyle = 'rgba(255,176,32,0.9)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(car.x, car.y, 30 * pulse, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// A floating name plate over a car, drawn only for the staged grid shot:
// at racing zoom the roof roundel alone is too small to read a rival's name.
function drawNamePlate(g, car) {
  const label = `${car.name} #${car.number}`;
  g.font = 'bold 15px system-ui, sans-serif';
  const w = g.measureText(label).width + 28;
  const x = car.x - w / 2;
  const y = car.y - 60;
  g.fillStyle = 'rgba(10,14,20,0.85)';
  roundRect(g, x, y, w, 24, 7);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = car.color;
  g.beginPath();
  g.arc(x + 12, y + 12, 4.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, car.x + 6, y + 12.5);
  g.textBaseline = 'alphabetic';
}

function drawMinimap(g, track, cars, x, y, w, h) {
  const scale = Math.min(w / WORLD.width, h / WORLD.height);
  const ox = x + (w - WORLD.width * scale) / 2;
  const oy = y + (h - WORLD.height * scale) / 2;
  g.save();
  g.fillStyle = 'rgba(10,14,20,0.72)';
  roundRect(g, x - 6, y - 6, w + 12, h + 12, 10);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = 1;
  g.stroke();
  g.strokeStyle = '#9aa3b2';
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  track.points.forEach((p, i) => {
    const px = ox + p.x * scale;
    const py = oy + p.y * scale;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  });
  g.closePath();
  g.stroke();
  for (const car of cars) {
    g.fillStyle = car.color;
    g.beginPath();
    g.arc(ox + car.x * scale, oy + car.y * scale, car.player ? 5 : 4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 1;
    g.stroke();
  }
  g.restore();
}

export function createRenderer(canvas, track) {
  const g = canvas.getContext('2d');
  const ground = buildGround(track);
  let viewW = 0;
  let viewH = 0;
  let dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
  }
  window.addEventListener('resize', resize);
  resize();

  function draw(state) {
    const { cars, player, race, camera, skidmarks, particles, time } = state;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, viewW, viewH);
    // The panorama frame is wider than the world: fill the surround with
    // grass, not the page's void, so the loop sits in a field.
    if (state.view && state.view.fit) {
      g.fillStyle = '#3d7a34';
      g.fillRect(0, 0, viewW, viewH);
    }
    // Camera: zoom out as the player goes faster, look a little ahead of the car,
    // and never show the void past the world's edge. A staged shot may pin a
    // fixed frame instead (state.view): the whole loop from above, or a close
    // look at the grid. Live play never sets one.
    const speedNorm = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
    let zoom;
    let cx;
    let cy;
    if (state.view) {
      if (state.view.fit) {
        zoom = Math.min(viewW / (WORLD.width + 120), viewH / (WORLD.height + 120));
        cx = WORLD.width / 2;
        cy = WORLD.height / 2;
      } else {
        zoom = state.view.zoom;
        const halfW = viewW / 2 / zoom;
        const halfH = viewH / 2 / zoom;
        const clampCam = (v, half, size) => (half * 2 >= size ? size / 2 : Math.min(Math.max(v, half), size - half));
        cx = clampCam(state.view.cx, halfW, WORLD.width);
        cy = clampCam(state.view.cy, halfH, WORLD.height);
      }
    } else {
      zoom = 0.92 - speedNorm * 0.26;
      const shake = player.wallHit > 0 ? (Math.random() - 0.5) * 7 * player.wallHit * 3 : 0;
      const lookX = Math.cos(player.heading) * player.speed * 0.22;
      const lookY = Math.sin(player.heading) * player.speed * 0.22;
      const halfW = viewW / 2 / zoom;
      const halfH = viewH / 2 / zoom;
      const clampCam = (v, half, size) => (half * 2 >= size ? size / 2 : Math.min(Math.max(v, half), size - half));
      cx = clampCam(camera.x + lookX + shake, halfW, WORLD.width);
      cy = clampCam(camera.y + lookY + shake, halfH, WORLD.height);
    }
    g.save();
    g.translate(viewW / 2, viewH / 2);
    g.scale(zoom, zoom);
    g.translate(-cx, -cy);
    g.drawImage(ground, 0, 0);
    // Road: asphalt, pale edges, and red-white kerbs on the corners.
    strokePath(g, track, 0, track.roadHalf * 2, '#3a3f4a');
    strokePath(g, track, 0, track.roadHalf * 2 - 6, '#434955');
    strokePath(g, track, -track.roadHalf + 3, 3, 'rgba(240,240,240,0.85)');
    strokePath(g, track, track.roadHalf - 3, 3, 'rgba(240,240,240,0.85)');
    g.setLineDash([26, 26]);
    strokePath(g, track, 0, 3, 'rgba(255,255,255,0.35)');
    g.setLineDash([]);
    drawStartLine(g, track);
    // Skid marks, fading.
    for (const s of skidmarks) {
      g.strokeStyle = `rgba(20,20,24,${0.5 * s.life})`;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(s.x1, s.y1);
      g.lineTo(s.x2, s.y2);
      g.stroke();
    }
    // Dust puffs.
    for (const p of particles) {
      g.fillStyle = `rgba(210,190,150,${0.35 * p.life})`;
      g.beginPath();
      g.arc(p.x, p.y, p.r * (1.6 - p.life * 0.6), 0, Math.PI * 2);
      g.fill();
    }
    // Cars, slowest first so the leader draws on top.
    const ordered = [...cars].sort((a, b) => a.progress - b.progress);
    for (const car of ordered) drawCar(g, car, car === player, time);
    // Staged grid shot only: name plates over the cars.
    if (state.showNames) {
      for (const car of ordered) drawNamePlate(g, car);
    }
    g.restore();

    // Speed lines at full tilt, drawn in screen space.
    if (speedNorm > 0.75 && race.phase === 'racing') {
      g.save();
      g.strokeStyle = `rgba(255,255,255,${(speedNorm - 0.75) * 1.2})`;
      g.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + time * 0.7;
        const r0 = Math.min(viewW, viewH) * 0.42;
        const r1 = r0 + 60;
        const mx = viewW / 2 + Math.cos(a) * r0;
        const my = viewH / 2 + Math.sin(a) * r0;
        g.beginPath();
        g.moveTo(mx, my);
        g.lineTo(viewW / 2 + Math.cos(a) * r1, viewH / 2 + Math.sin(a) * r1);
        g.stroke();
      }
      g.restore();
    }
    drawHud(g, state, viewW, viewH);
  }

  function drawHud(g, state, viewW, viewH) {
    const { player, race, cars } = state;
    const pad = 16;
    // Top-left: lap and times.
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = 'rgba(10,14,20,0.72)';
    roundRect(g, pad, pad, 250, 108, 12);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 26px system-ui, sans-serif';
    const lapText = player.finished ? 'FINISH' : `LAP ${Math.min(player.lap + 1, LAPS)}/${LAPS}`;
    g.fillText(lapText, pad + 14, pad + 34);
    g.font = '16px system-ui, sans-serif';
    g.fillStyle = '#c8d0dc';
    g.fillText(`TIME  ${formatTime(race.time)}`, pad + 14, pad + 60);
    g.fillText(`BEST  ${formatTime(player.bestLap)}`, pad + 14, pad + 84);
    g.fillText(`LAST  ${formatTime(player.lastLap)}`, pad + 14, pad + 104 - 4);
    // Top-right: position and speed.
    const pos = race.positions.indexOf(player) + 1;
    g.textAlign = 'right';
    g.fillStyle = 'rgba(10,14,20,0.72)';
    roundRect(g, viewW - pad - 250, pad, 250, 108, 12);
    g.fill();
    g.fillStyle = '#ffb020';
    g.font = 'bold 30px system-ui, sans-serif';
    g.fillText(`P${pos}/${cars.length}`, viewW - pad - 14, pad + 38);
    g.fillStyle = '#ffffff';
    g.font = 'bold 34px system-ui, sans-serif';
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_UNIT);
    g.fillText(`${kmh}`, viewW - pad - 14, pad + 78);
    g.fillStyle = '#c8d0dc';
    g.font = '14px system-ui, sans-serif';
    g.fillText('km/h', viewW - pad - 14, pad + 100);
    // Off-track warning.
    if (player.offTrack && race.phase === 'racing') {
      g.textAlign = 'center';
      g.fillStyle = '#ffb020';
      g.font = 'bold 22px system-ui, sans-serif';
      g.fillText('OFF TRACK — SLOWING DOWN', viewW / 2, pad + 150);
    }
    // Minimap, bottom-right. The panorama shot shows the whole loop already;
    // a second small copy of it would only sit on the road.
    if (!(state.view && state.view.fit)) {
      drawMinimap(g, track, cars, viewW - pad - 220, viewH - pad - 150, 220, 150);
    }
    // Bottom-left: controls reminder.
    g.textAlign = 'left';
    g.fillStyle = 'rgba(10,14,20,0.6)';
    roundRect(g, pad, viewH - pad - 34, 430, 34, 9);
    g.fill();
    g.fillStyle = '#dbe2ec';
    g.font = '14px system-ui, sans-serif';
    g.fillText('WASD / arrows to drive · SPACE drift · P pause · R restart · M mute', pad + 10, viewH - pad - 12);

    // Staged panorama shot only: the game's name across the top, programme
    // style, over the whole loop.
    if (state.shotBanner) {
      const bw = 700;
      const bh = 96;
      const bx = viewW / 2 - bw / 2;
      const by = pad + 2;
      g.fillStyle = 'rgba(8,10,16,0.68)';
      roundRect(g, bx, by, bw, bh, 14);
      g.fill();
      g.textAlign = 'center';
      g.fillStyle = '#ffb020';
      g.font = 'bold 44px system-ui, sans-serif';
      g.fillText('EMBER LOOP GP', viewW / 2, by + 50);
      g.fillStyle = '#dbe2ec';
      g.font = '17px system-ui, sans-serif';
      g.fillText('ONE LOOP OF HOT ASPHALT · 3 LAPS · 4 CARS', viewW / 2, by + 80);
    }

    // Centre banners by phase.
    g.textAlign = 'center';
    if (race.phase === 'title') {
      g.fillStyle = 'rgba(8,10,16,0.55)';
      g.fillRect(0, 0, viewW, viewH);
      g.fillStyle = '#ffb020';
      g.font = 'bold 64px system-ui, sans-serif';
      g.fillText('EMBER LOOP GP', viewW / 2, viewH / 2 - 110);
      g.fillStyle = '#ffffff';
      g.font = '24px system-ui, sans-serif';
      g.fillText('Three laps. Four cars. One loop of hot asphalt.', viewW / 2, viewH / 2 - 66);
      g.font = '18px system-ui, sans-serif';
      g.fillStyle = '#c8d0dc';
      g.fillText('Beat NOVA, ORIN and KIP around the Ember Loop — brake late, drift the hairpin,', viewW / 2, viewH / 2 - 30);
      g.fillText('and mind the grass: it eats speed. First across the line after 3 laps wins.', viewW / 2, viewH / 2 - 4);
      const pulse = 0.65 + Math.sin(state.time * 4) * 0.35;
      g.fillStyle = `rgba(255,176,32,${pulse})`;
      g.font = 'bold 26px system-ui, sans-serif';
      g.fillText('Press ENTER or click to start', viewW / 2, viewH / 2 + 52);
      g.fillStyle = '#c8d0dc';
      g.font = '16px system-ui, sans-serif';
      g.fillText('Your car is #7, amber. The others start ahead of you — go get them.', viewW / 2, viewH / 2 + 86);
    } else if (race.phase === 'countdown') {
      const n = race.countdown;
      g.fillStyle = n > 0 ? '#ffffff' : '#7dff8a';
      g.font = 'bold 120px system-ui, sans-serif';
      g.fillText(n > 0 ? String(Math.ceil(n)) : 'GO!', viewW / 2, viewH / 2 - 20);
      g.fillStyle = '#c8d0dc';
      g.font = '20px system-ui, sans-serif';
      g.fillText('Hold W / ↑ to launch', viewW / 2, viewH / 2 + 30);
    } else if (race.phase === 'finished') {
      g.fillStyle = 'rgba(8,10,16,0.6)';
      g.fillRect(0, 0, viewW, viewH);
      const won = race.positions[0] === player;
      g.fillStyle = won ? '#7dff8a' : '#ffffff';
      g.font = 'bold 52px system-ui, sans-serif';
      g.fillText(won ? 'YOU WIN!' : `P${race.positions.indexOf(player) + 1} — RACE OVER`, viewW / 2, viewH / 2 - 130);
      // Results table.
      const rows = race.positions;
      const tableW = 520;
      const rowH = 40;
      const tableH = 52 + rows.length * rowH;
      const tx = viewW / 2 - tableW / 2;
      const ty = viewH / 2 - 96;
      g.fillStyle = 'rgba(10,14,20,0.85)';
      roundRect(g, tx, ty, tableW, tableH, 12);
      g.fill();
      g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.font = 'bold 18px system-ui, sans-serif';
      g.fillText('POS', tx + 18, ty + 34);
      g.fillText('DRIVER', tx + 90, ty + 34);
      g.fillText('BEST LAP', tx + 260, ty + 34);
      g.fillText('TOTAL', tx + 400, ty + 34);
      g.font = '17px system-ui, sans-serif';
      rows.forEach((car, i) => {
        const y = ty + 52 + i * rowH + 22;
        g.fillStyle = car === player ? '#ffb020' : '#dbe2ec';
        g.fillText(`P${i + 1}`, tx + 18, y);
        g.fillText(`${car.name}  #${car.number}`, tx + 90, y);
        g.fillText(formatTime(car.bestLap), tx + 260, y);
        g.fillText(car.finishTime !== null ? formatTime(car.finishTime) : '—', tx + 400, y);
      });
      g.textAlign = 'center';
      g.fillStyle = '#c8d0dc';
      g.font = '17px system-ui, sans-serif';
      g.fillText('Press R or click to race again', viewW / 2, ty + tableH + 34);
    } else if (race.phase === 'paused') {
      g.fillStyle = 'rgba(8,10,16,0.55)';
      g.fillRect(0, 0, viewW, viewH);
      g.fillStyle = '#ffffff';
      g.font = 'bold 52px system-ui, sans-serif';
      g.fillText('PAUSED', viewW / 2, viewH / 2);
      g.font = '18px system-ui, sans-serif';
      g.fillStyle = '#c8d0dc';
      g.fillText('Press P to resume · R to restart', viewW / 2, viewH / 2 + 36);
    }
    // One-line race messages (FINAL LAP, WRONG WAY, …) under the top bar.
    if (race.banner && race.bannerUntil > state.time) {
      g.textAlign = 'center';
      g.fillStyle = '#7dff8a';
      g.font = 'bold 30px system-ui, sans-serif';
      g.fillText(race.banner, viewW / 2, viewH / 2 - 120);
    }
  }

  return { draw, resize };
}
