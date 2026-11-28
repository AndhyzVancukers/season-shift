// The visitor: a box that walks, wades, swims and jumps through the block grid. Movement is resolved
// one axis at a time against the voxels it overlaps, with a one-block step-up so hills are walkable.

import { PLAYER } from './config.js';

export function createPlayer(world, spawn) {
  const body = {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: -0.12,
    onGround: false,
    inWater: false,
    highest: spawn.y,
  };

  const HALF = PLAYER.half;
  const HEIGHT = PLAYER.height;

  function collides(x, y, z) {
    const x0 = Math.floor(x - HALF + 1e-4);
    const x1 = Math.floor(x + HALF - 1e-4);
    const y0 = Math.floor(y + 1e-4);
    const y1 = Math.floor(y + HEIGHT - 1e-4);
    const z0 = Math.floor(z - HALF + 1e-4);
    const z1 = Math.floor(z + HALF - 1e-4);
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cz = z0; cz <= z1; cz += 1) {
        for (let cx = x0; cx <= x1; cx += 1) {
          if (world.solidAt(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  function slideX(delta) {
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    for (let i = 0; i < steps; i += 1) {
      const nx = body.x + delta / steps;
      if (!collides(nx, body.y, body.z)) {
        body.x = nx;
        continue;
      }
      if (body.onGround && !collides(nx, body.y + 1.02, body.z) && !collides(body.x, body.y + 1.02, body.z)) {
        body.y += 1.02;
        body.x = nx;
        continue;
      }
      body.vx = 0;
      break;
    }
  }

  function slideZ(delta) {
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    for (let i = 0; i < steps; i += 1) {
      const nz = body.z + delta / steps;
      if (!collides(body.x, body.y, nz)) {
        body.z = nz;
        continue;
      }
      if (body.onGround && !collides(body.x, body.y + 1.02, nz) && !collides(body.x, body.y + 1.02, body.z)) {
        body.y += 1.02;
        body.z = nz;
        continue;
      }
      body.vz = 0;
      break;
    }
  }

  function fall(delta) {
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    for (let i = 0; i < steps; i += 1) {
      const ny = body.y + delta / steps;
      if (!collides(body.x, ny, body.z)) {
        body.y = ny;
        body.onGround = false;
        continue;
      }
      if (delta < 0) {
        body.y = Math.floor(ny) + 1;
        body.onGround = true;
      } else {
        body.y = Math.ceil(ny + HEIGHT) - HEIGHT - 1e-4;
      }
      body.vy = 0;
      break;
    }
  }

  /** Advance one step; returns what happened, for the game's damage and breath rules. */
  function update(dt, controls) {
    const airborne = !body.onGround;
    body.inWater = world.isWater(Math.floor(body.x), Math.floor(body.y + 0.5), Math.floor(body.z));

    let targetX = -Math.sin(body.yaw) * controls.moveZ + Math.cos(body.yaw) * controls.moveX;
    let targetZ = -Math.cos(body.yaw) * controls.moveZ - Math.sin(body.yaw) * controls.moveX;
    const length = Math.hypot(targetX, targetZ);
    if (length > 1e-4) {
      targetX /= length;
      targetZ /= length;
    }
    const speed = (controls.sprint ? PLAYER.sprint : PLAYER.walk) * (body.inWater ? 0.62 : 1);
    const accel = body.onGround ? 16 : 6;
    body.vx += (targetX * speed - body.vx) * Math.min(1, accel * dt);
    body.vz += (targetZ * speed - body.vz) * Math.min(1, accel * dt);

    if (body.inWater) {
      body.vy -= PLAYER.gravity * 0.3 * dt;
      if (controls.jump) body.vy = 3.4;
      body.vy = Math.max(body.vy, -3.4);
    } else {
      body.vy = Math.max(body.vy - PLAYER.gravity * dt, -30);
      if (controls.jump && body.onGround) {
        body.vy = PLAYER.jump;
        body.onGround = false;
      }
    }

    slideX(body.vx * dt);
    slideZ(body.vz * dt);
    fall(body.vy * dt);

    const headUnder = world.isWater(Math.floor(body.x), Math.floor(body.y + PLAYER.eye), Math.floor(body.z));

    let landed = 0;
    if (body.onGround) {
      if (airborne) landed = Math.max(0, body.highest - body.y);
      body.highest = body.y;
    } else {
      body.highest = Math.max(body.highest, body.y);
    }

    return { landed, headUnder, inWater: body.inWater, onGround: body.onGround };
  }

  function look(dx, dy) {
    body.yaw -= dx;
    body.pitch = Math.max(-1.5, Math.min(1.5, body.pitch - dy));
  }

  /** True when a block cell would overlap the body (no placing blocks inside yourself). */
  function overlaps(bx, by, bz) {
    return bx + 1 > body.x - HALF && bx < body.x + HALF && by + 1 > body.y && by < body.y + HEIGHT && bz + 1 > body.z - HALF && bz < body.z + HALF;
  }

  function teleport(to) {
    body.x = to.x;
    body.y = to.y;
    body.z = to.z;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.onGround = false;
    body.highest = to.y;
    if (to.yaw !== undefined) body.yaw = to.yaw;
    if (to.pitch !== undefined) body.pitch = to.pitch;
  }

  function eye() {
    return { x: body.x, y: body.y + PLAYER.eye, z: body.z };
  }

  function direction() {
    const cos = Math.cos(body.pitch);
    return { x: -Math.sin(body.yaw) * cos, y: Math.sin(body.pitch), z: -Math.cos(body.yaw) * cos };
  }

  return { body, update, look, overlaps, teleport, eye, direction };
}
