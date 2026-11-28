// The island: a voxel grid generated from one seed, with its hills, beaches, trees and seed blocks,
// and the grid's own operations (read, write, dig, place, and the season passes that melt, flood,
// freeze, bloom and drop leaves). Every write records which 16-wide chunk it touched so the renderer
// can rebuild just that piece of mesh.

import {
  AIR,
  ANCHOR,
  BLOOM,
  BLOCKS,
  CANOPY,
  DRIFT,
  GRIT,
  LOAM,
  PILLAR,
  RIME,
  SEED,
  SLATE,
  TURF,
  WATER,
  WORLD,
} from './config.js';

const S = WORLD.size;
const H = WORLD.height;
const SEA = WORLD.sea;
const CHUNK = WORLD.chunk;
const FLOOR = 0;

/** A small integer hash for the terrain noise, stable for one world seed. */
function hash2(x, z, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smoothstep(x - x0);
  const fz = smoothstep(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}

/** Three octaves of value noise: the shape of the hills. */
function fbm(x, z, seed) {
  return valueNoise(x, z, seed) * 0.55 + valueNoise(x * 2.1, z * 2.1, seed + 77) * 0.28 + valueNoise(x * 4.3, z * 4.3, seed + 131) * 0.17;
}

/** A seeded generator for the places: trees, seeds, leaves. */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWorld(seed = 1) {
  const cells = new Uint8Array(S * H * S);
  const heights = new Int16Array(S * S);
  const dirty = new Set();
  const state = { seed, heights, trees: [], seeds: [], canopy: [], waterLevel: SEA, bloomCount: 0, lake: { x: S / 2, z: S / 2, radius: 10 } };

  const index = (x, y, z) => (y * S + z) * S + x;
  const inside = (x, y, z) => x >= 0 && x < S && y >= 0 && y < H && z >= 0 && z < S;

  function get(x, y, z) {
    return inside(x, y, z) ? cells[index(x, y, z)] : AIR;
  }

  function isOpaque(id) {
    return id !== AIR && id !== WATER;
  }

  /** True for blocks that stop the player; the four edges of the island are walled off. */
  function solidAt(x, y, z) {
    if (x < 0 || x >= S || z < 0 || z >= S || y < 0) return true;
    if (y >= H) return false;
    return BLOCKS[cells[index(x, y, z)]].solid;
  }

  function isWater(x, y, z) {
    return get(x, y, z) === WATER;
  }

  function markDirty(x, z) {
    dirty.add(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`);
    // A block on a chunk seam changes the neighbour's culling too.
    const lx = x % CHUNK;
    const lz = z % CHUNK;
    if (lx === 0) dirty.add(`${Math.floor((x - 1) / CHUNK)},${Math.floor(z / CHUNK)}`);
    if (lx === CHUNK - 1) dirty.add(`${Math.floor((x + 1) / CHUNK)},${Math.floor(z / CHUNK)}`);
    if (lz === 0) dirty.add(`${Math.floor(x / CHUNK)},${Math.floor((z - 1) / CHUNK)}`);
    if (lz === CHUNK - 1) dirty.add(`${Math.floor(x / CHUNK)},${Math.floor((z + 1) / CHUNK)}`);
  }

  function put(x, y, z, id) {
    if (inside(x, y, z)) cells[index(x, y, z)] = id;
  }

  function set(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    const i = index(x, y, z);
    if (cells[i] === id) return false;
    if (cells[i] === BLOOM) state.bloomCount -= 1;
    if (id === BLOOM) state.bloomCount += 1;
    cells[i] = id;
    markDirty(x, z);
    return true;
  }

  /** The topmost solid block of a column, or FLOOR when the column is all air. */
  function heightAt(x, z) {
    if (x < 0 || x >= S || z < 0 || z >= S) return FLOOR;
    for (let y = H - 1; y >= 0; y -= 1) if (BLOCKS[cells[index(x, y, z)]].solid) return y;
    return FLOOR;
  }

  function generate() {
    cells.fill(AIR);
    state.trees.length = 0;
    state.seeds.length = 0;
    state.canopy.length = 0;
    state.waterLevel = SEA;
    state.bloomCount = 0;

    const seed = state.seed;
    const rand = makeRandom(seed ^ 0x9e3779b9);

    for (let z = 0; z < S; z += 1) {
      for (let x = 0; x < S; x += 1) {
        const nx = ((x + 0.5) / S) * 2 - 1;
        const nz = ((z + 0.5) / S) * 2 - 1;
        const warp = (fbm(x * 0.055, z * 0.055, seed + 9) - 0.5) * 0.22;
        const d = Math.min(1, Math.hypot(nx, nz) + warp);
        const island = 1 - smoothstep(Math.min(1, Math.max(0, (d - 0.34) / 0.58)));
        const hills = fbm(x * 0.03, z * 0.03, seed) * 18 + fbm(x * 0.085, z * 0.085, seed + 3) * 6;
        let h = Math.round(SEA - 8 + island * (11 + hills * island));
        h = Math.max(2, Math.min(H - 13, h));
        heights[z * S + x] = h;

        for (let y = FLOOR; y <= h; y += 1) {
          let id;
          if (y === 0) id = ANCHOR;
          else if (y === h) id = h <= SEA + 1 ? GRIT : TURF;
          else if (y >= h - 3) id = LOAM;
          else id = SLATE;
          put(x, y, z, id);
        }
        for (let y = h + 1; y <= SEA; y += 1) put(x, y, z, WATER);
      }
    }

    // A lake near the middle, set in the lowest basin so it always holds water at sea level: the
    // seasons melt, flood and freeze this one body.
    let lakeX = Math.floor(S / 2);
    let lakeZ = Math.floor(S / 2);
    let lowest = Infinity;
    for (let dz = -22; dz <= 22; dz += 2) {
      for (let dx = -22; dx <= 22; dx += 2) {
        const x = Math.floor(S / 2) + dx;
        const z = Math.floor(S / 2) + dz;
        if (x < 16 || x >= S - 16 || z < 16 || z >= S - 16) continue;
        let sum = 0;
        let high = 0;
        for (let oz = -3; oz <= 3; oz += 3) for (let ox = -3; ox <= 3; ox += 3) {
          const height = heightAt(x + ox, z + oz);
          sum += height;
          high = Math.max(high, height);
        }
        // Only low, gentle ground becomes a lake: no crater in the side of a hill.
        if (high > SEA + 3) continue;
        if (sum < lowest) {
          lowest = sum;
          lakeX = x;
          lakeZ = z;
        }
      }
    }
    const lakeRadius = 11 + rand() * 4;
    for (let dz = -Math.ceil(lakeRadius); dz <= Math.ceil(lakeRadius); dz += 1) {
      for (let dx = -Math.ceil(lakeRadius); dx <= Math.ceil(lakeRadius); dx += 1) {
        const x = lakeX + dx;
        const z = lakeZ + dz;
        if (x < 2 || x >= S - 2 || z < 2 || z >= S - 2) continue;
        const distance = Math.hypot(dx, dz) / lakeRadius;
        if (distance >= 1) continue;
        const h = heightAt(x, z);
        const floorY = Math.max(2, SEA - 2 - Math.round((1 - distance) * 2));
        for (let y = floorY + 1; y <= Math.max(h, SEA); y += 1) put(x, y, z, y <= SEA ? WATER : AIR);
        put(x, floorY, z, GRIT);
      }
    }
    // Flatten a meadow terrace around the lake, so the water sits in open ground instead of a pit.
    for (let dz = -Math.ceil(lakeRadius * 1.8); dz <= Math.ceil(lakeRadius * 1.8); dz += 1) {
      for (let dx = -Math.ceil(lakeRadius * 1.8); dx <= Math.ceil(lakeRadius * 1.8); dx += 1) {
        const x = lakeX + dx;
        const z = lakeZ + dz;
        if (x < 2 || x >= S - 2 || z < 2 || z >= S - 2) continue;
        const distance = Math.hypot(dx, dz) / lakeRadius;
        if (distance < 1 || distance > 1.8) continue;
        const h = heightAt(x, z);
        if (h <= SEA + 2) continue;
        for (let y = SEA + 3; y <= h; y += 1) put(x, y, z, AIR);
        put(x, SEA + 2, z, TURF);
      }
    }
    state.lake = { x: lakeX, z: lakeZ, radius: lakeRadius };

    // Trees: a pillar with a lumpy canopy, kept apart and on dry ground.
    for (let attempt = 0; attempt < 1600 && state.trees.length < 40; attempt += 1) {
      const x = 6 + Math.floor(rand() * (S - 12));
      const z = 6 + Math.floor(rand() * (S - 12));
      const h = heightAt(x, z);
      if (h <= SEA + 1 || h >= SEA + 18) continue;
      if (heightAt(x + 1, z) > h + 1 || heightAt(x - 1, z) > h + 1 || heightAt(x, z + 1) > h + 1 || heightAt(x, z - 1) > h + 1) continue;
      if (state.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.6)) continue;
      const trunk = 4 + Math.floor(rand() * 3);
      for (let i = 1; i <= trunk; i += 1) put(x, h + i, z, PILLAR);
      const top = h + trunk + 1;
      for (let dy = -1; dy <= 2; dy += 1) {
        const r = dy === 2 ? 1 : 2;
        for (let dx = -r; dx <= r; dx += 1) {
          for (let dz = -r; dz <= r; dz += 1) {
            if (dx * dx + dz * dz + dy * dy * 2 > r * r + 2) continue;
            if (Math.abs(dx) === r && Math.abs(dz) === r && rand() < 0.5) continue;
            const y = top + dy;
            if (get(x + dx, y, z + dz) === AIR) {
              put(x + dx, y, z + dz, CANOPY);
              state.canopy.push([x + dx, y, z + dz]);
            }
          }
        }
      }
      state.trees.push({ x, z, ground: h, top });
    }

    // Boulders: a few slate outcrops, so the hills are not only grass.
    for (let i = 0; i < 12; i += 1) {
      const x = 6 + Math.floor(rand() * (S - 12));
      const z = 6 + Math.floor(rand() * (S - 12));
      const h = heightAt(x, z);
      if (h <= SEA + 2) continue;
      const size = 1 + Math.floor(rand() * 2);
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          for (let dy = 1; dy <= size; dy += 1) {
            if (rand() < 0.35) continue;
            if (get(x + dx, h + dy, z + dz) === AIR) put(x + dx, h + dy, z + dz, SLATE);
          }
        }
      }
    }

    // Seed blocks: the little yellow cubes spring blooms out of.
    for (let i = 0; i < 30; i += 1) {
      const x = 4 + Math.floor(rand() * (S - 8));
      const z = 4 + Math.floor(rand() * (S - 8));
      const h = heightAt(x, z);
      if (h <= SEA + 1) continue;
      if (get(x, h + 1, z) !== AIR) continue;
      put(x, h + 1, z, SEED);
      state.seeds.push([x, h + 1, z]);
    }

    dirty.clear();
  }

  function reset(nextSeed) {
    state.seed = nextSeed >>> 0;
    generate();
    dirty.clear();
  }

  /** Where a new player stands: the first dry column near the middle of the island. */
  function spawnPoint() {
    for (let ring = 0; ring < S; ring += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (const dz of ring === 0 ? [0] : [-ring, ring]) {
          const x = Math.floor(S / 2) + dx;
          const z = Math.floor(S / 2) + dz;
          const h = heightAt(x, z);
          const top = get(x, h, z);
          if ((top === TURF || top === LOAM || top === GRIT) && h > SEA + 1 && get(x, h + 1, z) === AIR && get(x, h + 2, z) === AIR) {
            return { x: x + 0.5, y: h + 1.02, z: z + 0.5 };
          }
        }
      }
    }
    return { x: S / 2, y: SEA + 6, z: S / 2 };
  }

  /** Dig a block out; returns its id, or AIR when the cell holds nothing worth taking. */
  function dig(x, y, z) {
    const id = get(x, y, z);
    if (!inside(x, y, z) || id === AIR || !BLOCKS[id].breakable) return AIR;
    set(x, y, z, AIR);
    return id;
  }

  function place(x, y, z, id) {
    const here = get(x, y, z);
    if (!inside(x, y, z) || (here !== AIR && here !== WATER)) return false;
    return set(x, y, z, id);
  }

  /** Spring: every seed block that has room blooms into a flower block beside it. */
  function growBlooms(rand, count = 120) {
    let grown = 0;
    for (let i = 0; i < count && state.seeds.length > 0 && state.bloomCount < 240; i += 1) {
      const [sx, sy, sz] = state.seeds[Math.floor(rand() * state.seeds.length)];
      if (get(sx, sy, sz) !== SEED) continue;
      const dx = Math.round((rand() - 0.5) * 6);
      const dz = Math.round((rand() - 0.5) * 6);
      if (Math.hypot(dx, dz) > 3) continue;
      const x = sx + dx;
      const z = sz + dz;
      const h = heightAt(x, z);
      if (h <= SEA) continue;
      const surface = get(x, h, z);
      if (surface !== TURF && surface !== LOAM && surface !== GRIT) continue;
      if (get(x, h + 1, z) !== AIR) continue;
      if (get(x + 1, h + 1, z) === BLOOM || get(x - 1, h + 1, z) === BLOOM) continue;
      if (get(x, h + 1, z + 1) === BLOOM || get(x, h + 1, z - 1) === BLOOM) continue;
      set(x, h + 1, z, BLOOM);
      grown += 1;
    }
    return grown;
  }

  /** Every frost block thaws back into water. */
  function thaw() {
    let changed = 0;
    for (let i = 0; i < cells.length; i += 1) if (cells[i] === RIME) cells[i] = WATER;
    for (let z = 0; z < S; z += 1) for (let x = 0; x < S; x += 1) dirty.add(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`);
    return changed;
  }

  /** Winter: the top block of every water column freezes into a frost block you can walk on. */
  function freeze() {
    let changed = 0;
    for (let z = 0; z < S; z += 1) {
      for (let x = 0; x < S; x += 1) {
        for (let y = H - 1; y >= 0; y -= 1) {
          const id = get(x, y, z);
          if (id === WATER) {
            set(x, y, z, RIME);
            changed += 1;
            break;
          }
          if (id !== AIR) break;
        }
      }
    }
    return changed;
  }

  /** Summer: the sea rises `level`, filling every hollow of the low ground with water. */
  function flood(level) {
    let changed = 0;
    for (let z = 0; z < S; z += 1) {
      for (let x = 0; x < S; x += 1) {
        const ground = heightAt(x, z);
        for (let y = ground + 1; y <= level; y += 1) {
          if (get(x, y, z) === AIR) {
            set(x, y, z, WATER);
            changed += 1;
          }
        }
      }
    }
    state.waterLevel = level;
    return changed;
  }

  /** The canopy blocks still hanging: the leaves autumn has to drop. */
  function listLeaves() {
    state.canopy.length = 0;
    for (let y = H - 1; y >= 0; y -= 1) {
      for (let z = 0; z < S; z += 1) {
        for (let x = 0; x < S; x += 1) {
          if (cells[index(x, y, z)] === CANOPY) state.canopy.push([x, y, z]);
        }
      }
    }
    return state.canopy.length;
  }

  /** Autumn: a hanging leaf lets go and lands on the ground as a drift block to collect. */
  function dropLeaf(rand) {
    while (state.canopy.length > 0) {
      const i = Math.floor(rand() * state.canopy.length);
      const [x, y, z] = state.canopy[i];
      state.canopy[i] = state.canopy[state.canopy.length - 1];
      state.canopy.pop();
      if (get(x, y, z) !== CANOPY) continue;
      set(x, y, z, AIR);
      const ground = heightAt(x, z);
      const spot = ground + 1;
      if (get(x, spot, z) === AIR) set(x, spot, z, DRIFT);
      return true;
    }
    return false;
  }

  /** Hand back the chunks changed since the last call and forget them. */
  function takeDirty() {
    const keys = [...dirty];
    dirty.clear();
    return keys;
  }

  generate();

  return {
    state,
    width: S,
    height: H,
    sea: SEA,
    get,
    set,
    put,
    dig,
    place,
    heightAt,
    isWater,
    solidAt,
    isOpaque,
    spawnPoint,
    reset,
    generate,
    takeDirty,
    growBlooms,
    thaw,
    freeze,
    flood,
    listLeaves,
    dropLeaf,
  };
}
