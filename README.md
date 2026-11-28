# Season Shift

A first-person voxel sandbox on one small island where the **season turns every 60 seconds**, and each
turn rewrites one rule of the world. Built for make.fun's *Make Minecraft (with a twist!)* bounty.
Original name, blocks, art and synthesised sounds; nothing taken from Minecraft.

![Autumn on the island](screenshots/1-cover-autumn.jpg)

## The twist

| Season | What changes |
| --- | --- |
| **Spring** | Seed blocks open: bloom blocks sprout around every seed and keep spreading while the season lasts. |
| **Summer** | Frost thaws and the water rises two blocks, flooding every hollow of the low ground. |
| **Autumn** | The canopy lets go, a leaf at a time, and each one lands as a collectable drift block. |
| **Winter** | The surface of every water column freezes into frost you can walk on. |

The clock never stops: what you build in spring may be underwater by the second minute, and the road
you took across the lake in winter is open water again in spring. Score comes from what you mine, with
the seasonal blocks — blooms, drift, frost — worth the most.

## Play

The game is plain static files in `game/`: no build step, no network requests.

```bash
node serve.ts          # http://localhost:8080
```

Open it in desktop Chrome and click **Enter the island**.

- **WASD** walk, **Space** jump, **Shift** sprint
- **Mouse** look, **left mouse** mine (hold), **right mouse** place
- **1–4** or the wheel to choose a block
- **R** restart, **Esc** releases the mouse

Health drains from falls and from drowning; the run ends at zero health and the restart button starts a
fresh island.

## Layout

```
main.ts              hands the entry in: copies game/ + screenshots/, writes dossier.json
serve.ts             tiny static server for game/
game/index.html      the canvas, HUD and screens
game/style.css       the HUD and screen styling
game/src/config.js   tuning numbers, block palette per season, the four seasons
game/src/world.js    terrain, lake, trees, block reads and writes, season passes
game/src/mesh.js     visible-face chunk meshing with baked colours
game/src/render.js   three.js scene, sky, clouds, held block, chunk rebuilds
game/src/raycast.js  voxel ray for mining and placing
game/src/player.js   walking, swimming, jumping, collision
game/src/seasons.js  what each season does on arrival and while it lasts
game/src/game.js     the run: score, health, breath, mining, placing, the clock
game/src/hud.js      DOM HUD and the title and end screens
game/src/input.js    pointer lock, keys, mouse
game/src/audio.js    Web Audio sounds, synthesised at play time
game/src/shots.js    the ?shot= scenes used for the screenshots
game/vendor/         three.js r160, MIT, unmodified minified build
```

`?seed=N` fixes the island; `?shot=spring|summer|autumn|winter|title|dead` stages a frame for a
screenshot and sets `window.__shotReady`.

## Screenshots

`screenshots/` holds four untouched frames of the game itself, taken with `?shot=` at 1280×720:
autumn leaves, the summer flood, the frozen sea, and spring blooms around the lake.
