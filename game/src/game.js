// The run: the world, the visitor, the season clock, the blocks carried and the score and health the
// HUD shows. Mining, placing, falling and drowning all resolve here; the renderer and the DOM only
// read this state and the events it queues.

import { BLOCKS, HOTBAR, PLAYER, SEASON_SECONDS, SEASONS, STARTING_BLOCKS } from './config.js';
import { createWorld, makeRandom } from './world.js';
import { createPlayer } from './player.js';
import { raycastVoxel } from './raycast.js';
import { applySeason, createSeasonClocks, nextSeasonIndex, tickSeason } from './seasons.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_DEAD = 'dead';

export function createGame(seed) {
  const random = makeRandom(seed);
  const world = createWorld(seed);
  const player = createPlayer(world, world.spawnPoint());
  const clocks = createSeasonClocks();
  let events = [];

  const run = {
    mode: MODE_TITLE,
    seed,
    seasonIndex: 0,
    clock: SEASON_SECONDS,
    cycle: 1,
    score: 0,
    health: PLAYER.health,
    maxHealth: PLAYER.health,
    breath: PLAYER.breath,
    selected: 0,
    inventory: { ...STARTING_BLOCKS },
    target: null,
    mineKey: null,
    mineProgress: 0,
    mined: 0,
    placed: 0,
    elapsed: 0,
    cause: '',
    message: '',
    messageTimer: 0,
    placeCooldown: 0,
    seasonChanged: false,
  };

  const emit = (event) => events.push(event);

  function pullEvents() {
    const list = events;
    events = [];
    return list;
  }

  function message(text, seconds = 2.4) {
    run.message = text;
    run.messageTimer = seconds;
  }

  function resetRun() {
    run.seasonIndex = 0;
    run.clock = SEASON_SECONDS;
    run.cycle = 1;
    run.score = 0;
    run.maxHealth = PLAYER.health;
    run.health = PLAYER.health;
    run.breath = PLAYER.breath;
    run.selected = 0;
    run.inventory = { ...STARTING_BLOCKS };
    run.target = null;
    run.mineKey = null;
    run.mineProgress = 0;
    run.mined = 0;
    run.placed = 0;
    run.elapsed = 0;
    run.cause = '';
    run.message = '';
    run.messageTimer = 0;
    run.placeCooldown = 0;
    clocks.grow = 1.5;
    clocks.leaf = 1.2;
    applySeason(world, random, 0);
    run.seasonChanged = true;
    player.teleport({ ...world.spawnPoint(), yaw: -Math.PI * 0.25, pitch: -0.08 });
    message('Spring: seed blocks bloom', 3);
  }

  function start() {
    resetRun();
    run.mode = MODE_PLAY;
    emit({ type: 'start' });
  }

  function restart(newSeed = (Math.random() * 2 ** 31) | 0) {
    run.seed = newSeed >>> 0;
    world.reset(run.seed);
    resetRun();
    run.mode = MODE_PLAY;
    emit({ type: 'start' });
  }

  function goTitle() {
    run.mode = MODE_TITLE;
  }

  function advanceSeason() {
    run.seasonIndex = nextSeasonIndex(run.seasonIndex);
    if (run.seasonIndex === 0) run.cycle += 1;
    run.clock = SEASON_SECONDS;
    applySeason(world, random, run.seasonIndex);
    run.seasonChanged = true;
    const season = SEASONS[run.seasonIndex];
    message(`${season.name}: ${season.note.toLowerCase()}`, 3.4);
    emit({ type: 'season', index: run.seasonIndex });
  }

  function damage(amount, cause) {
    if (run.mode !== MODE_PLAY || amount <= 0) return;
    run.health = Math.max(0, run.health - amount);
    emit({ type: 'hurt', cause });
    if (run.health <= 0) {
      run.mode = MODE_DEAD;
      run.cause = cause;
      emit({ type: 'dead', cause });
    }
  }

  function collect(id) {
    if (!BLOCKS[id] || !BLOCKS[id].breakable) return;
    run.inventory[id] = (run.inventory[id] ?? 0) + 1;
    run.score += BLOCKS[id].score;
    run.mined += 1;
    emit({ type: 'dig', id });
  }

  function tryPlace() {
    const target = run.target;
    const id = HOTBAR[run.selected];
    if (!target) return;
    const bx = target.x + target.nx;
    const by = target.y + target.ny;
    const bz = target.z + target.nz;
    if (!BLOCKS[id] || (run.inventory[id] ?? 0) <= 0) {
      message(`No ${BLOCKS[id].name.toLowerCase()} blocks left — mine some`, 1.6);
      return;
    }
    if (player.overlaps(bx, by, bz)) return;
    if (!world.place(bx, by, bz, id)) return;
    run.inventory[id] -= 1;
    run.placed += 1;
    run.placeCooldown = 0.16;
    emit({ type: 'place', id });
  }

  /** One fixed step of play. */
  function update(dt, controls) {
    if (run.mode !== MODE_PLAY) return;
    run.elapsed += dt;
    if (run.messageTimer > 0) {
      run.messageTimer -= dt;
      if (run.messageTimer <= 0) run.message = '';
    }
    run.placeCooldown = Math.max(0, run.placeCooldown - dt);

    const info = player.update(dt, controls);
    if (info.landed > 3.4) damage(Math.round((info.landed - 3.4) * 9), 'fell');

    if (info.headUnder) {
      run.breath -= dt;
      if (run.breath < 0) damage(22 * dt, 'drowned');
      else if (run.breath < 2.5 && Math.random() < 0.02) emit({ type: 'gasp' });
    } else {
      run.breath = Math.min(PLAYER.breath, run.breath + dt * 2);
      if (SEASONS[run.seasonIndex].id === 'spring') run.health = Math.min(run.maxHealth, run.health + dt * 1.6);
    }

    run.clock -= dt;
    if (run.clock <= 0) advanceSeason();
    else tickSeason(world, random, run.seasonIndex, dt, clocks);

    run.target = raycastVoxel(world, player.eye(), player.direction(), PLAYER.reach);

    if (controls.mine && run.target) {
      const t = run.target;
      const id = world.get(t.x, t.y, t.z);
      const key = `${t.x},${t.y},${t.z}`;
      if (key !== run.mineKey) {
        run.mineKey = key;
        run.mineProgress = 0;
      }
      if (BLOCKS[id].breakable) {
        run.mineProgress += dt;
        if (run.mineProgress >= BLOCKS[id].hardness) {
          world.dig(t.x, t.y, t.z);
          collect(id);
          run.mineKey = null;
          run.mineProgress = 0;
          run.target = null;
        }
      }
    } else {
      run.mineKey = null;
      run.mineProgress = 0;
    }

    if (controls.place && run.placeCooldown <= 0) tryPlace();

    if (controls.slot !== undefined && controls.slot >= 0) run.selected = controls.slot % HOTBAR.length;
  }

  /** Jump straight to a season (used by the screenshot scenes and to test the cycle quickly). */
  function setSeason(index, clock = SEASON_SECONDS * 0.55) {
    run.seasonIndex = ((index % SEASONS.length) + SEASONS.length) % SEASONS.length;
    run.clock = clock;
    applySeason(world, random, run.seasonIndex);
    run.seasonChanged = true;
  }

  function warp(x, y, z, yaw = 0, pitch = -0.1) {
    player.teleport({ x, y, z, yaw, pitch });
  }

  return {
    world,
    player,
    run,
    random,
    start,
    restart,
    goTitle,
    update,
    damage,
    pullEvents,
    message,
    setSeason,
    warp,
    get season() {
      return SEASONS[run.seasonIndex];
    },
  };
}
