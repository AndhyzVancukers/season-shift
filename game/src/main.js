// Boot and the one loop: read the mouse and keys, advance the game in fixed 1/60 s steps, rebuild the
// chunks that changed, draw, and keep the HUD in step. Also hosts the ?shot= scenes used for the
// screenshots and for checking a season turn quickly.

import { MODE_DEAD, MODE_PLAY, MODE_TITLE, createGame } from './game.js';
import { STEP } from './config.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const BEST_KEY = 'season-shift-best';
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const testMode = params.has('nolock');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261128;

const canvas = document.getElementById('world');
const game = createGame(seed);
const renderer = createRenderer(canvas, game.world);
const hud = createHud();
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function writeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage may be off; the best score then lasts this visit only.
  }
}

let best = readBest();
let deadShown = false;
let accumulator = 0;
let last = performance.now();
let clock = 0;

const input = createInput(canvas, {
  onKey(code) {
    if (code === 'Space' || code === 'Enter') {
      if (game.run.mode === MODE_TITLE) begin();
      else if (game.run.mode === MODE_DEAD) restart();
    }
    if (code === 'KeyR' && game.run.mode !== MODE_TITLE) restart();
  },
  onWheel(direction) {
    game.run.selected = (game.run.selected + (direction > 0 ? 1 : 3)) % 4;
  },
  onLockChange(locked) {
    if (game.run.mode === MODE_PLAY && !input.state.fallback) hud.setPaused(!locked && !testMode);
  },
});

function handleEvents() {
  for (const event of game.pullEvents()) {
    if (event.type === 'dig') {
      audio.dig(event.id);
      renderer.swing();
    } else if (event.type === 'place') {
      audio.place();
      renderer.swing();
    }
    else if (event.type === 'season') audio.season(event.index);
    else if (event.type === 'hurt') audio.hurt();
    else if (event.type === 'gasp') audio.gasp();
    else if (event.type === 'start') audio.start();
    else if (event.type === 'dead') showDead();
  }
}

function showDead() {
  if (deadShown) return;
  deadShown = true;
  if (game.run.score > best) {
    best = game.run.score;
    writeBest(best);
  }
  hud.showDead(game, best);
}

function mouseFallback() {
  // If the browser (or an embedded frame) refuses pointer lock, look around without it.
  window.setTimeout(() => {
    if (!input.state.locked && game.run.mode === MODE_PLAY && !input.state.fallback) {
      input.useFallback();
      hud.setPaused(false);
    }
  }, 700);
}

function begin() {
  audio.unlock();
  deadShown = false;
  game.start();
  renderer.setSeason(0);
  hud.showPlay();
  input.lock();
  mouseFallback();
}

function restart() {
  audio.unlock();
  deadShown = false;
  game.restart();
  renderer.setSeason(0);
  hud.showPlay();
  input.lock();
  mouseFallback();
}

document.getElementById('start-button').addEventListener('click', begin);
document.getElementById('restart-button').addEventListener('click', restart);
document.getElementById('pause-hint').addEventListener('click', () => input.lock());
canvas.addEventListener('click', () => {
  if (game.run.mode === MODE_PLAY && !input.state.locked) input.lock();
});

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;

  const look = input.takeLook();
  if (look) game.player.look(look.x, look.y);

  const active = game.run.mode === MODE_PLAY && (input.state.locked || input.state.fallback || testMode);
  if (active) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 6) {
      game.update(STEP, {
        moveX: input.axisX(),
        moveZ: input.axisZ(),
        jump: input.jump(),
        sprint: input.sprint(),
        mine: input.state.mine,
        place: input.state.place,
        slot: input.takeSlot(),
      });
      accumulator -= STEP;
      steps += 1;
    }
    if (steps >= 6) accumulator = 0;
  } else {
    accumulator = 0;
    input.takeSlot();
  }

  handleEvents();
  renderer.applyDirty(game.world.takeDirty());
  if (game.run.seasonChanged) {
    renderer.setSeason(game.run.seasonIndex);
    game.run.seasonChanged = false;
  }
  renderer.render(game, clock, dt);
  hud.update(game);
}

window.__seasonShift = { game, renderer, hud, input, audio, begin, restart };

if (shotName) {
  stageShot(shotName, game);
  renderer.setSeason(game.run.seasonIndex);
  renderer.rebuildAll();
  renderer.applyDirty(game.world.takeDirty());
  hud.update(game);
  if (game.run.mode === MODE_TITLE) hud.showTitle(best);
  else if (game.run.mode === MODE_DEAD) hud.showDead(game, best);
  else hud.showPlay();

  let painted = 0;
  const paint = () => {
    renderer.render(game, 3.2, 1 / 60);
    hud.update(game);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  hud.showTitle(best);
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
}
