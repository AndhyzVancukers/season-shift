// A grid walk (Amanatides and Woo): follows the view ray block by block and reports the first solid
// block it meets, with the face it was entered through, for mining and placing.

export function raycastVoxel(world, origin, direction, maxDistance) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  const stepZ = Math.sign(direction.z);

  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);

  let maxX = stepX > 0 ? (x + 1 - origin.x) / direction.x : stepX < 0 ? (x - origin.x) / direction.x : Infinity;
  let maxY = stepY > 0 ? (y + 1 - origin.y) / direction.y : stepY < 0 ? (y - origin.y) / direction.y : Infinity;
  let maxZ = stepZ > 0 ? (z + 1 - origin.z) / direction.z : stepZ < 0 ? (z - origin.z) / direction.z : Infinity;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let travelled = 0;

  for (let guard = 0; guard < 256; guard += 1) {
    if (world.solidAt(x, y, z)) return { x, y, z, nx, ny, nz };

    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      travelled = maxX;
      maxX += deltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (maxY < maxZ) {
      y += stepY;
      travelled = maxY;
      maxY += deltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      travelled = maxZ;
      maxZ += deltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }

    if (travelled > maxDistance) return null;
  }
  return null;
}
