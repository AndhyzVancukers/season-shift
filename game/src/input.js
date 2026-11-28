// Keyboard and mouse: pointer lock for looking around, WASD for walking, space for jumping, left and
// right mouse for mining and placing, digits and the wheel for the hotbar.

const LOOK_SPEED = 0.0022;

export function createInput(canvas, handlers = {}) {
  const held = new Set();
  const state = { mine: false, place: false, locked: false, fallback: false };
  let lookX = 0;
  let lookY = 0;
  let slot = -1;

  document.addEventListener('pointerlockerror', () => {
    // A page embedded in an iframe may not be allowed to capture the pointer: keep playing with
    // mouse movement instead of freezing on the pause card.
    state.fallback = true;
    handlers.onLockChange?.(false);
  });

  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
    if (!state.locked) {
      state.mine = false;
      state.place = false;
      held.clear();
    }
    handlers.onLockChange?.(state.locked);
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat) return;
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) slot = Number(digit[1]) - 1;
    held.add(event.code);
    handlers.onKey?.(event.code, event);
  });

  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => {
    held.clear();
    state.mine = false;
    state.place = false;
  });

  window.addEventListener('mousemove', (event) => {
    if (!state.locked && !state.fallback) return;
    lookX += event.movementX * LOOK_SPEED;
    lookY += event.movementY * LOOK_SPEED;
  });

  canvas.addEventListener('mousedown', (event) => {
    if (!state.locked && !state.fallback) {
      canvas.requestPointerLock?.();
      return;
    }
    if (event.button === 0) state.mine = true;
    if (event.button === 2) state.place = true;
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) state.mine = false;
    if (event.button === 2) state.place = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener(
    'wheel',
    (event) => {
      if (!state.locked) return;
      event.preventDefault();
      handlers.onWheel?.(Math.sign(event.deltaY));
    },
    { passive: false },
  );

  return {
    state,
    axisX() {
      return (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
    },
    axisZ() {
      return (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
    },
    jump() {
      return held.has('Space');
    },
    sprint() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },
    takeLook() {
      if (lookX === 0 && lookY === 0) return null;
      const delta = { x: lookX, y: lookY };
      lookX = 0;
      lookY = 0;
      return delta;
    },
    takeSlot() {
      const taken = slot;
      slot = -1;
      return taken;
    },
    lock() {
      canvas.requestPointerLock?.();
    },
    useFallback() {
      state.fallback = true;
    },
    unlock() {
      document.exitPointerLock?.();
    },
  };
}
