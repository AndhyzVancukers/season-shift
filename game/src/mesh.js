// Turns a 16-wide column of the voxel grid into one BufferGeometry: only the faces you can see, with
// flat colours baked per season, a little per-block jitter and a shade per direction, so the island
// reads as cubes without any texture. Water is built separately so it can be drawn translucent.

import * as THREE from '../vendor/three.module.min.js';
import { AIR, WATER, WORLD, blockColor } from './config.js';

const CHUNK = WORLD.chunk;

/** The six faces of a cube: its normal, its brightness and the four corners in block space. */
const FACES = [
  { name: 'side', nx: 1, ny: 0, nz: 0, shade: 0.86, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { name: 'side', nx: -1, ny: 0, nz: 0, shade: 0.86, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { name: 'top', nx: 0, ny: 1, nz: 0, shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { name: 'bottom', nx: 0, ny: -1, nz: 0, shade: 0.5, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { name: 'side', nx: 0, ny: 0, nz: 1, shade: 0.74, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { name: 'side', nx: 0, ny: 0, nz: -1, shade: 0.74, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const rgbCache = new Map();

function rgbOf(hex) {
  let value = rgbCache.get(hex);
  if (!value) {
    const n = Number.parseInt(hex.slice(1), 16);
    value = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    rgbCache.set(hex, value);
  }
  return value;
}

/** A stable per-block wobble in brightness, so a flat wall of loam still looks like blocks. */
function jitter(x, y, z) {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return 0.965 + (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 0.07;
}

export function buildChunkGeometry(world, cx, cz, season) {
  const solid = { position: [], color: [], index: [] };
  const water = { position: [], index: [] };
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;

  for (let y = 0; y < WORLD.height; y += 1) {
    for (let z = z0; z < z0 + CHUNK; z += 1) {
      for (let x = x0; x < x0 + CHUNK; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const isWater = id === WATER;
        const target = isWater ? water : solid;
        const light = jitter(x, y, z);

        for (const face of FACES) {
          const neighbour = world.get(x + face.nx, y + face.ny, z + face.nz);
          if (isWater) {
            // Only the surface of the water and the sides above another block are drawn.
            if (neighbour !== AIR) continue;
          } else if (neighbour !== AIR && neighbour !== WATER) {
            continue;
          }

          const start = target.position.length / 3;
          for (const corner of face.corners) {
            target.position.push(x + corner[0], y + corner[1], z + corner[2]);
          }
          target.index.push(start, start + 1, start + 2, start, start + 2, start + 3);

          if (!isWater) {
            const hex = blockColor(id, face.name, season);
            const [r, g, b] = rgbOf(hex);
            const shade = face.shade * light;
            for (let v = 0; v < 4; v += 1) target.color.push(r * shade, g * shade, b * shade);
          }
        }
      }
    }
  }

  const finish = (data, vertexColors) => {
    if (data.position.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
    if (vertexColors) geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
    geometry.setIndex(data.index);
    geometry.computeBoundingSphere();
    return geometry;
  };

  return { solid: finish(solid, true), water: finish(water, false) };
}
