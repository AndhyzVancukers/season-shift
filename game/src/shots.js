// The scenes behind ?shot=title|spring|summer|autumn|winter|dead. Each one starts a real run, turns
// the real season, and stages the player where that season reads best: on the lake shore in spring,
// on a rise over the flooded bowl in summer, in the falling wood in autumn, out on the ice in winter.
// Every screenshot is a frame of the game's own code, never a mock-up.

import { AIR, BLOOM, DRIFT, GRIT, LOAM, RIME, SLATE, TURF, WATER, WORLD } from './config.js';
import { MODE_PLAY } from './game.js';

const S = WORLD.size;
const SEA = WORLD.sea;
const VIEW = Math.PI / 3.4;

function angleGap(a, b) {
  return Math.abs((((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI));
}

function pose(game, spot, pitch = -0.06) {
  game.warp(spot.x, spot.y, spot.z, spot.yaw, pitch);
}

function lookAt(game, x, y, z) {
  const eye = game.player.eye();
  const dx = x - eye.x;
  const dy = y - eye.y;
  const dz = z - eye.z;
  game.player.body.yaw = Math.atan2(-dx, -dz);
  game.player.body.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

/**
 * A low, open bank of the lake: one to four blocks above the water, clear of trees, so the camera can
 * look level across the water at the far shore instead of down a hillside.
 */
function lakeShore(world) {
  const lake = world.state.lake;
  const water = world.state.waterLevel;
  let best = null;
  for (let ring = 1.0; ring <= 1.3; ring += 0.04) {
    for (let step = 0; step < 64; step += 1) {
      const angle = (step / 64) * Math.PI * 2;
      const x = Math.round(lake.x + Math.cos(angle) * lake.radius * ring);
      const z = Math.round(lake.z + Math.sin(angle) * lake.radius * ring);
      if (x < 5 || z < 5 || x >= S - 5 || z >= S - 5) continue;
      const h = world.heightAt(x, z);
      const top = world.get(x, h, z);
      if (h < water + 1 || h > water + 4) continue;
      if (world.get(x, h + 1, z) !== AIR) continue;
      if (top !== TURF && top !== LOAM && top !== GRIT && top !== SLATE) continue;
      if (world.state.trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 4)) continue;
      let across = 0;
      for (let d = 1; d < lake.radius * 2; d += 2) {
        const tx = Math.round(x + (lake.x - x) * (d / lake.radius));
        const tz = Math.round(z + (lake.z - z) * (d / lake.radius));
        if (world.heightAt(tx, tz) > water) across += 1;
      }
      const score = across + (h - water) * 0.4;
      if (!best || score > best.score) {
        best = { x: x + 0.5, y: h + 1.02, z: z + 0.5, yaw: Math.atan2(-(lake.x - x), -(lake.z - z)), score };
      }
    }
  }
  return best;
}

/** Aim at the far shore of the lake from wherever the player stands. */
function acrossLake(game, lake) {
  const body = game.player.body;
  const dx = lake.x - body.x;
  const dz = lake.z - body.z;
  const span = Math.hypot(dx, dz) || 1;
  lookAt(game, lake.x + (dx / span) * lake.radius * 0.9 + 0.5, SEA + 0.9, lake.z + (dz / span) * lake.radius * 0.9 + 0.5);
}

/** Stand where `spot` says and aim across the lake; a no-op when no spot was found. */
function poseAcrossLake(game, spot) {
  if (!spot) return;
  pose(game, spot);
  acrossLake(game, game.world.state.lake);
}

/**
 * A dry, tree-free rise with the season's subject in view, for the scenes the lake shore cannot show:
 * summer (the low shore is underwater), autumn (canopy and fallen drift) and the end screen.
 * `weights` says how much each kind of block in frame is worth.
 */
function lookout(world, weights) {
  const sights = [];
  if (weights.trees) for (const tree of world.state.trees) sights.push({ x: tree.x + 0.5, z: tree.z + 0.5, w: weights.trees });
  const level = world.state.waterLevel;
  for (let z = 4; z < S; z += 4) {
    for (let x = 4; x < S; x += 4) {
      if (weights.drift && world.get(x, world.heightAt(x, z), z) === DRIFT) sights.push({ x: x + 0.5, z: z + 0.5, w: weights.drift });
      if (weights.water && world.get(x, level, z) === WATER) {
        let shore = 0;
        for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) if (world.heightAt(x + dx, z + dz) > level + 1) shore += 1;
        // Inland water is the story; the open sea around the island is not.
        if (shore >= 2) sights.push({ x: x + 0.5, z: z + 0.5, w: weights.water });
      }
    }
  }

  const trees = world.state.trees;
  let best = null;
  for (let z = 8; z < S - 8; z += 3) {
    for (let x = 8; x < S - 8; x += 3) {
      const h = world.heightAt(x, z);
      const top = world.get(x, h, z);
      if (world.get(x, h + 1, z) === WATER) continue;
      if (top !== TURF && top !== LOAM && top !== GRIT && top !== SLATE) continue;
      if (h < SEA + 2) continue;
      if (trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 7)) continue;
      for (let step = 0; step < 16; step += 1) {
        const yaw = (step / 16) * Math.PI * 2;
        let score = (h - SEA) * 0.16;
        for (const sight of sights) {
          const dx = sight.x - (x + 0.5);
          const dz = sight.z - (z + 0.5);
          const dist = Math.hypot(dx, dz);
          if (dist < 8 || dist > 46) continue;
          const gap = angleGap(Math.atan2(-dx, -dz), yaw);
          if (gap > VIEW) continue;
          score += sight.w * (1 - dist / 46) * (1 - gap / VIEW);
        }
        if (!best || score > best.score) best = { x: x + 0.5, y: h + 1.02, z: z + 0.5, yaw, score };
      }
    }
  }
  return best;
}

/** A stretch of open sea near the island, so winter can stand on the ice and look back at it. */
function seaIce(world) {
  let best = null;
  for (let z = 8; z < S - 8; z += 2) {
    for (let x = 8; x < S - 8; x += 2) {
      if (world.get(x, SEA, z) !== WATER) continue;
      if (world.heightAt(x, z) > SEA - 2) continue;
      let score = 0;
      for (let step = 0; step < 16; step += 1) {
        const angle = (step / 16) * Math.PI * 2;
        for (let d = 5; d <= 22; d += 3) {
          score += Math.max(0, world.heightAt(Math.round(x + Math.cos(angle) * d), Math.round(z + Math.sin(angle) * d)) - SEA);
        }
      }
      if (!best || score > best.score) best = { x, z, score };
    }
  }
  return best ?? { x: 10, z: 10 };
}

export function stageShot(name, game) {
  game.start();
  const world = game.world;

  if (name === 'title') {
    game.goTitle();
    return;
  }

  if (name === 'winter') {
    const coast = seaIce(world);
    game.setSeason(3, 23);
    game.warp(coast.x + 0.5, world.state.waterLevel + 1.02, coast.z + 0.5, 0, 0);
    lookAt(game, S / 2, SEA + 1.5, S / 2);
    game.run.score = 286;
    game.run.health = 88;
    game.run.message = 'Winter: the sea is a floor now';
    return;
  }

  if (name === 'autumn') {
    game.setSeason(2, 52);
    for (let i = 0; i < 130; i += 1) world.dropLeaf(game.random);
    const spot = lookout(world, { trees: 2, drift: 3, water: 0.4 });
    if (spot) pose(game, spot, -0.12);
    game.run.score = 214;
    game.run.message = 'Autumn: the canopy is coming down';
    return;
  }

  if (name === 'dead') {
    game.setSeason(1, 14);
    poseAcrossLake(game, lakeShore(world) ?? lookout(world, { trees: 1, water: 2 }));
    game.run.score = 168;
    game.run.mode = MODE_PLAY;
    game.damage(1000, 'drowned');
    return;
  }

  if (name === 'summer') {
    game.setSeason(1, 37);
    poseAcrossLake(game, lookout(world, { trees: 1, water: 2 }));
    game.run.score = 132;
    game.run.health = 76;
    game.run.inventory[BLOOM] = 4;
    game.run.inventory[RIME] = 2;
    game.run.message = 'Summer: the low ground is flooding';
    return;
  }

  // Anything else (spring) is the opening shot.
  game.setSeason(0, 41);
  poseAcrossLake(game, lakeShore(world));
  game.run.score = 48;
  game.run.inventory[SLATE] = 21;
  game.run.inventory[LOAM] = 37;
  game.run.inventory[BLOOM] = 3;
  game.run.message = 'Spring: the seed blocks are opening';
}
