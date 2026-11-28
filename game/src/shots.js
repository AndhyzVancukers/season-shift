// The scenes behind ?shot=title|spring|summer|autumn|winter|dead. Each one starts a real run, turns
// the real season, and stages the player where that season reads best: on the lake shore in spring
// and summer, in the falling wood in autumn, out on the ice in winter. Every screenshot is a frame
// of the game's own code, never a mock-up.

import { AIR, BLOOM, DRIFT, GRIT, LOAM, RIME, SLATE, TURF, WATER, WORLD } from './config.js';
import { MODE_PLAY } from './game.js';

const S = WORLD.size;
const SEA = WORLD.sea;

function angleGap(a, b) {
  const tau = Math.PI * 2;
  return Math.abs(((a - b + Math.PI * 3) % tau) - Math.PI);
}

/** The blocks worth pointing a camera at this season, with how much each is worth. */
function features(world, weights) {
  const list = [];
  for (const tree of world.state.trees) list.push({ x: tree.x + 0.5, z: tree.z + 0.5, w: weights.tree ?? 1 });

  const level = world.state.waterLevel;
  for (let z = 4; z < S; z += 4) {
    for (let x = 4; x < S; x += 4) {
      const h = world.heightAt(x, z);
      const top = world.get(x, h, z);
      if (top === DRIFT && weights.drift) list.push({ x: x + 0.5, z: z + 0.5, w: weights.drift });
      if (top === RIME && weights.rime) list.push({ x: x + 0.5, z: z + 0.5, w: weights.rime });
      if (weights.water && world.get(x, level, z) === WATER) {
        let shore = 0;
        for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) if (world.heightAt(x + dx, z + dz) > level + 1) shore += 1;
        // Inland water is the story; the open sea around the island is not.
        if (shore >= 2) list.push({ x: x + 0.5, z: z + 0.5, w: weights.water });
      }
    }
  }
  return list;
}

/** A dry, open, tree-free spot facing the most of the season's subject. */
function scenicSpot(world, weights, requireDry = true) {
  const list = features(world, weights);
  const trees = world.state.trees;
  let best = null;
  for (let z = 8; z < S - 8; z += 3) {
    for (let x = 8; x < S - 8; x += 3) {
      const h = world.heightAt(x, z);
      const top = world.get(x, h, z);
      if (requireDry && world.get(x, h + 1, z) === WATER) continue;
      if (top !== TURF && top !== LOAM && top !== GRIT && top !== SLATE && top !== RIME) continue;
      if (top === RIME ? h < SEA - 1 : h < SEA + 2) continue;
      if (trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 7)) continue;
      for (let step = 0; step < 16; step += 1) {
        const yaw = (step / 16) * Math.PI * 2;
        let score = (h - SEA) * 0.16;
        for (const feature of list) {
          const dx = feature.x - (x + 0.5);
          const dz = feature.z - (z + 0.5);
          const dist = Math.hypot(dx, dz);
          if (dist < 8 || dist > 46) continue;
          const gap = angleGap(Math.atan2(-dx, -dz), yaw);
          if (gap > Math.PI / 3.4) continue;
          score += feature.w * (1 - dist / 46) * (1 - gap / (Math.PI / 3.4));
        }
        if (!best || score > best.score) best = { x: x + 0.5, y: h + 1.02, z: z + 0.5, yaw, score };
      }
    }
  }
  return best;
}

/**
 * A low, open bank of the lake: two to six blocks above the water, clear of trees, so the camera can
 * look level across the water at the far shore instead of down a hillside.
 */
function lakeShore(world) {
  const lake = world.state.lake;
  let best = null;
  for (let ring = 1.0; ring <= 1.3; ring += 0.04) {
    for (let step = 0; step < 64; step += 1) {
      const angle = (step / 64) * Math.PI * 2;
      const x = Math.round(lake.x + Math.cos(angle) * lake.radius * ring);
      const z = Math.round(lake.z + Math.sin(angle) * lake.radius * ring);
      if (x < 5 || z < 5 || x >= S - 5 || z >= S - 5) continue;
      const h = world.heightAt(x, z);
      const top = world.get(x, h, z);
      const water = world.state.waterLevel;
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
  lookAt(game, lake.x + (dx / span) * lake.radius * 0.9 + 0.5, WORLD.sea + 0.9, lake.z + (dz / span) * lake.radius * 0.9 + 0.5);
}

function pose(game, spot, pitch = -0.1) {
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
          const h = world.heightAt(Math.round(x + Math.cos(angle) * d), Math.round(z + Math.sin(angle) * d));
          score += Math.max(0, h - SEA);
        }
      }
      if (!best || score > best.score) best = { x, z, score };
    }
  }
  return best ?? { x: 10, z: 10, score: 0 };
}

/** The heading from the lake ice that looks at the most land. */
function shorewardYaw(world) {
  const lake = world.state.lake;
  let best = { yaw: 0, score: -Infinity };
  for (let step = 0; step < 32; step += 1) {
    const angle = (step / 32) * Math.PI * 2;
    let score = 0;
    for (let d = 5; d < 34; d += 2) {
      const x = Math.round(lake.x + Math.cos(angle) * d);
      const z = Math.round(lake.z + Math.sin(angle) * d);
      score += world.heightAt(x, z) - SEA;
    }
    if (score > best.score) best = { yaw: Math.atan2(-Math.cos(angle), -Math.sin(angle)), score };
  }
  return best.yaw;
}

export function stageShot(name, game) {
  game.start();
  const world = game.world;
  const lake = world.state.lake;

  if (name === 'title') {
    game.goTitle();
    return;
  }

  if (name === 'spring') {
    game.setSeason(0, 41);
    const shore = lakeShore(world) ?? scenicSpot(world, { tree: 1, bloom: 2 });
    if (shore) {
      pose(game, shore, -0.06);
      acrossLake(game, lake);
    }
    game.run.score = 48;
    game.run.inventory[SLATE] = 21;
    game.run.inventory[LOAM] = 37;
    game.run.inventory[BLOOM] = 3;
    game.run.message = 'Spring: the seed blocks are opening';
    return;
  }

  if (name === 'summer') {
    game.setSeason(1, 37);
    const shore = lakeShore(world) ?? scenicSpot(world, { tree: 1, water: 2 });
    if (shore) {
      pose(game, shore, -0.06);
      acrossLake(game, lake);
    }
    game.run.score = 132;
    game.run.health = 76;
    game.run.inventory[BLOOM] = 4;
    game.run.inventory[RIME] = 2;
    game.run.message = 'Summer: the low ground is flooding';
    return;
  }

  if (name === 'autumn') {
    game.setSeason(2, 52);
    for (let i = 0; i < 130; i += 1) world.dropLeaf(game.random);
    const spot = scenicSpot(world, { tree: 2, drift: 3, water: 0.4 });
    if (spot) pose(game, spot, -0.12);
    game.run.score = 214;
    game.run.message = 'Autumn: the canopy is coming down';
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

  if (name === 'dead') {
    game.setSeason(1, 14);
    const shore = lakeShore(world) ?? scenicSpot(world, { water: 2, tree: 1 });
    if (shore) {
      pose(game, shore, -0.05);
      acrossLake(game, lake);
    }
    game.run.score = 168;
    game.run.mode = MODE_PLAY;
    game.damage(1000, 'drowned');
    return;
  }

  game.run.mode = MODE_PLAY;
}
