// Input: keyboard plus on-screen touch buttons, merged into one driving
// input. Keys are read as a held set; the buttons are the same inputs for a
// mouse or a finger. Also tracks single presses (Enter, R, P, M) for menus.
const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
};

export function createInput() {
  const held = new Set();
  const pressed = new Set();
  const buttons = new Map();

  function onKeyDown(e) {
    if (KEYMAP[e.code]) {
      held.add(KEYMAP[e.code]);
      e.preventDefault();
    }
    if (e.code === 'Enter' || e.code === 'KeyR' || e.code === 'KeyP' || e.code === 'KeyM') {
      pressed.add(e.code);
    }
  }
  function onKeyUp(e) {
    if (KEYMAP[e.code]) held.delete(KEYMAP[e.code]);
  }

  // Wire one on-screen button (an element id) to a held input name.
  function bindButton(id, name) {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e) => {
      e.preventDefault();
      held.add(name);
      buttons.set(name, true);
      el.classList.add('down');
    };
    const up = (e) => {
      e.preventDefault();
      held.delete(name);
      buttons.delete(name);
      el.classList.remove('down');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  bindButton('btn-left', 'left');
  bindButton('btn-right', 'right');
  bindButton('btn-gas', 'up');
  bindButton('btn-brake', 'down');
  bindButton('btn-drift', 'handbrake');

  return {
    // The driving input for this frame: -1..1 steering, 0..1 pedals.
    drive() {
      const steer = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      return {
        throttle: held.has('up') ? 1 : 0,
        brake: held.has('down') ? 1 : 0,
        steer,
        handbrake: held.has('handbrake'),
      };
    },
    anyKey() {
      return held.size > 0;
    },
    // True once for a key pressed since the last call, then cleared.
    wasPressed(code) {
      const hit = pressed.has(code);
      if (hit) pressed.delete(code);
      return hit;
    },
    clearPressed() {
      pressed.clear();
    },
    // Show the touch buttons only on coarse pointers; keyboard players get
    // a clean screen. Called once at startup.
    showTouchIfNeeded() {
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      const el = document.getElementById('touch');
      if (el) el.style.display = coarse ? 'flex' : 'none';
    },
  };
}
