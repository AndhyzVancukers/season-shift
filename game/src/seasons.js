// The twist: the island turns over every minute, and each season rewrites one rule of the sandbox.
// Spring blooms the seed blocks, summer melts the frost and floods the low ground, autumn drops the
// canopy as collectable drift blocks, and winter freezes the water into a floor you can walk on.

import { SEASONS, WORLD } from './config.js';

export function nextSeasonIndex(index) {
  return (index + 1) % SEASONS.length;
}

export function createSeasonClocks() {
  return { grow: 1.5, leaf: 1.2, thawed: 0 };
}

/** Run the change a season arrives with; returns how many blocks it rewrote. */
export function applySeason(world, random, index) {
  const season = SEASONS[index];
  let changed = 0;
  if (season.id === 'spring') {
    changed += world.thaw();
    changed += world.growBlooms(random, 160);
  } else if (season.id === 'summer') {
    changed += world.thaw();
    changed += world.flood(WORLD.sea + 2);
  } else if (season.id === 'autumn') {
    world.waterLevel = WORLD.sea;
    world.listLeaves();
  } else if (season.id === 'winter') {
    changed += world.freeze();
  }
  return changed;
}

/** The slow changes a season keeps making while it lasts. */
export function tickSeason(world, random, index, dt, clocks) {
  const season = SEASONS[index].id;
  if (season === 'spring') {
    clocks.grow -= dt;
    if (clocks.grow <= 0) {
      clocks.grow = 2.4;
      world.growBlooms(random, 4);
    }
  } else if (season === 'autumn') {
    clocks.leaf -= dt;
    if (clocks.leaf <= 0) {
      clocks.leaf = 0.5;
      world.dropLeaf(random);
      world.dropLeaf(random);
    }
  }
}
