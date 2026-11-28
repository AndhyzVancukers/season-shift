// The 3D view: one merged mesh per 16-wide chunk, rebuilt only when its blocks change, under a sky
// dome and fog that take the season's colour. Also draws the outlined block the player is aiming at
// and the block held in the corner of the screen.

import * as THREE from '../vendor/three.module.min.js';
import { HOTBAR, SEASONS, WORLD, blockColor } from './config.js';
import { buildChunkGeometry } from './mesh.js';

THREE.ColorManagement.enabled = false;

const CHUNK = WORLD.chunk;
const CHUNKS = Math.ceil(WORLD.size / CHUNK);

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

export function createRenderer(canvas, world) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // The palette is authored in sRGB and baked into vertex colours, so it is written straight out.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, 900);
  camera.rotation.order = 'YXZ';

  // A sky dome with a vertical gradient, so the horizon glows and the zenith stays deep.
  const skyGeometry = new THREE.SphereGeometry(520, 24, 16);
  const skyRamp = [];
  const skyPositions = skyGeometry.attributes.position;
  for (let i = 0; i < skyPositions.count; i += 1) {
    skyRamp.push(Math.max(0, Math.min(1, (skyPositions.getY(i) / 520 + 0.12) / 0.85)));
  }
  const skyColors = new THREE.Float32BufferAttribute(new Float32Array(skyPositions.count * 3), 3);
  skyGeometry.setAttribute('color', skyColors);
  const skyMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.position.set(WORLD.size / 2, 0, WORLD.size / 2);
  scene.add(sky);

  const sunMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false, transparent: true, opacity: 0.85 });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(26, 24), sunMaterial);
  scene.add(sun);
  const sunDirection = new THREE.Vector3(-0.45, 0.42, -0.78).normalize();

  // Flat clouds, far above the island: cheap, and they give the sky a top.
  const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, fog: false });
  for (let i = 0; i < 16; i += 1) {
    const cloud = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p += 1) {
      const puff = new THREE.Mesh(new THREE.BoxGeometry(9 + (p % 3) * 4, 2.4, 7 + (p % 2) * 4), cloudMaterial);
      puff.position.set(p * 5.5 - puffs * 2.75, (p % 2) * 1.4, (p % 3) * 3);
      cloud.add(puff);
    }
    const angle = (i / 16) * Math.PI * 2;
    cloud.position.set(
      WORLD.size / 2 + Math.cos(angle) * (34 + (i % 5) * 8),
      WORLD.sea + 36 + (i % 4) * 7,
      WORLD.size / 2 + Math.sin(angle) * (34 + (i % 3) * 8),
    );
    scene.add(cloud);
  }

  const solidMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const waterMaterial = new THREE.MeshBasicMaterial({
    color: 0x4cb6da,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const chunks = new Map();
  let seasonIndex = 0;
  let swingTime = 0;
  let heldKey = '';

  scene.fog = new THREE.Fog(0xd6f2e0, 34, 165);

  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }),
  );
  highlight.visible = false;
  scene.add(highlight);

  // The block in hand is drawn in its own little scene over the world so nothing can cover it.
  const handScene = new THREE.Scene();
  const handCamera = new THREE.PerspectiveCamera(55, 16 / 9, 0.05, 10);
  const heldGeometry = new THREE.BoxGeometry(1, 1, 1);
  const heldColors = new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3);
  heldGeometry.setAttribute('color', heldColors);
  const held = new THREE.Mesh(heldGeometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  held.position.set(0.72, -0.52, -1.25);
  held.rotation.set(0.22, -0.6, 0.12);
  held.scale.setScalar(0.26);
  handScene.add(held);

  const FACE_KINDS = ['side', 'side', 'top', 'bottom', 'side', 'side'];
  const FACE_SHADES = [0.86, 0.86, 1, 0.55, 0.74, 0.74];

  function paintHeld(id, season) {
    for (let face = 0; face < 6; face += 1) {
      const [r, g, b] = rgbOf(blockColor(id, FACE_KINDS[face], season));
      for (let vertex = 0; vertex < 4; vertex += 1) {
        const index = face * 4 + vertex;
        heldColors.setXYZ(index, r * FACE_SHADES[face], g * FACE_SHADES[face], b * FACE_SHADES[face]);
      }
    }
    heldColors.needsUpdate = true;
  }

  function disposeChunk(entry) {
    for (const mesh of [entry?.solid, entry?.water]) {
      if (!mesh) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
    }
  }

  function rebuild(cx, cz) {
    const key = `${cx},${cz}`;
    disposeChunk(chunks.get(key));
    const { solid, water } = buildChunkGeometry(world, cx, cz, SEASONS[seasonIndex].id);
    const entry = { solid: null, water: null };
    if (solid) {
      entry.solid = new THREE.Mesh(solid, solidMaterial);
      scene.add(entry.solid);
    }
    if (water) {
      entry.water = new THREE.Mesh(water, waterMaterial);
      entry.water.renderOrder = 1;
      scene.add(entry.water);
    }
    chunks.set(key, entry);
  }

  function rebuildAll() {
    for (let cz = 0; cz < CHUNKS; cz += 1) for (let cx = 0; cx < CHUNKS; cx += 1) rebuild(cx, cz);
  }

  function applyDirty(keys) {
    for (const key of keys) {
      const [cx, cz] = key.split(',').map(Number);
      if (cx >= 0 && cz >= 0 && cx < CHUNKS && cz < CHUNKS) rebuild(cx, cz);
    }
  }

  function paintSky(topHex, horizonHex) {
    const top = new THREE.Color(topHex);
    const horizon = new THREE.Color(horizonHex);
    const color = new THREE.Color();
    for (let i = 0; i < skyRamp.length; i += 1) {
      color.copy(horizon).lerp(top, skyRamp[i] ** 2);
      skyColors.setXYZ(i, color.r, color.g, color.b);
    }
    skyColors.needsUpdate = true;
  }

  function setSeason(index) {
    seasonIndex = index;
    const season = SEASONS[index];
    scene.background = new THREE.Color(season.sky);
    scene.fog.color = new THREE.Color(season.fog);
    waterMaterial.color = new THREE.Color(season.water);
    paintSky(season.sky, season.fog);
    heldKey = '';
    rebuildAll();
  }

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    handCamera.aspect = camera.aspect;
    handCamera.updateProjectionMatrix();
  }

  function placeCamera(game) {
    const body = game.player.body;
    camera.position.set(body.x, body.y + 1.62, body.z);
    camera.rotation.set(body.pitch, body.yaw, 0);
  }

  function renderTitle(time) {
    const radius = 50;
    const angle = time * 0.07;
    camera.position.set(WORLD.size / 2 + Math.cos(angle) * radius, WORLD.sea + 24, WORLD.size / 2 + Math.sin(angle) * radius);
    camera.lookAt(WORLD.size / 2, WORLD.sea + 4, WORLD.size / 2);
    highlight.visible = false;
  }

  function renderHand(game) {
    const season = SEASONS[seasonIndex].id;
    const id = HOTBAR[game.run.selected];
    const key = `${id}:${season}`;
    if (key !== heldKey) {
      paintHeld(id, season);
      heldKey = key;
    }
    const swing = Math.max(0, swingTime) / 0.18;
    const lift = Math.sin(swing * Math.PI) * 0.12;
    held.position.set(0.72, -0.52 - lift, -1.25 + Math.sin(swing * Math.PI) * 0.08);
    held.rotation.set(0.22 + lift * 1.6, -0.6, 0.12);
    renderer.render(handScene, handCamera);
  }

  function render(game, time, dt = 1 / 60) {
    swingTime = Math.max(0, swingTime - dt);
    resize();
    if (game.run.mode === 'title') {
      renderTitle(time);
    } else {
      placeCamera(game);
      const target = game.run.target;
      if (target && game.run.mode === 'play') {
        highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
        highlight.visible = true;
        const progress = Math.min(1, game.run.mineProgress / 0.55);
        highlight.material.color.setRGB(1, 1 - progress * 0.65, 1 - progress * 0.85);
      } else {
        highlight.visible = false;
      }
    }

    sun.position.copy(camera.position).addScaledVector(sunDirection, 460);
    sun.lookAt(camera.position);

    renderer.clear();
    renderer.render(scene, camera);
    if (game.run.mode !== 'title') renderHand(game);
  }

  setSeason(0);
  resize();
  return {
    render,
    setSeason,
    applyDirty,
    rebuildAll,
    resize,
    renderer,
    swing() {
      swingTime = 0.18;
    },
  };
}
